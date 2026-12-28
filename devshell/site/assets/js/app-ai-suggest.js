/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-ai-suggest.js — Suggest mode in every app (round 2, session ai-trust_PART_2, AC.12; map docs/AI-TRUST-SPEC.md § 1): the page side of ai-suggest.js. Loaded by app-shell.inc for a
 * build whose manifest says "ai-suggest": true (AppBuilds::extras; dev builds only). Reads #cc-ai-suggest {app, appName}.
 *
 * An assistant allowed to Suggest (not Edit) leaves its changes here as a change set. The panel lists each set — who, what, how much — and
 * lets the person look at it on the drawing (the app's ghost adapter draws it, or highlights the objects), then accept or reject it whole or
 * item by item. Accepting is ONE undo step labelled "Assistant: …". "This project" narrows what assistants may do in the open file.
 *
 *   window.ccSuggest = {
 *     attach({ control, ghost, rev, step, document, perms }) → store
 *        control   the app's host.control (configure, apply, tool, step) — the same call each app makes for the shell's other tools
 *        ghost     optional { show(items, {focus}), clear(), focus(item) }: draws pending items over the drawing or model
 *        rev()     optional: a number that changes whenever the document does (the undo stack length)
 *        serial()  optional (MW.1546): identifies the model state, so an undo followed by another edit is seen as a change
 *        step      optional (label, fn): the app's ONE undo step (defaults to control.step)
 *        document  optional () → { docId, path, name, fresh? }: the open file, for the project key; fresh = never saved, nothing is kept for it
 *        perms     optional { get() → the stored record, set(record) }: the app's assistants record (cadcraft.assistants.<app>)
 *     reset(why)   the app opened another file: pending suggestions close instead of applying to it (what was kept for the old file stays)
 *
 * Waiting suggestions are kept in this browser (localStorage cadcraft.suggest.kept.<app>.<file key>) and offered when the file is open again:
 * Bring back lists them as waiting, Discard removes them. Nothing kept is applied without the person's Accept. Nothing is sent anywhere.
 *     store · open() · close() · toggle() · counts()
 *     registerTools(control)   suggestions_list for an assistant
 *   }
 * Apps that load before this module wait for it: `window.ccSuggest ? go() : addEventListener('cc-suggest-ready', go, { once: true })`.
 */
import { createSuggestions, cleanSnapshot, registerTools as suggestTools, summarize } from './ai-suggest.js';
import { effective, setProject, projectKey, editMode, askMode, holds, judge, askOverValue, ASK_OVER_DEFAULT } from './assist-perms.js';
import { T, h, readCfg, makePanel, palette } from './app-tools-ui.js';
import { aiStyles } from './app-ai-ui.js';

const KEEP = 'cadcraft.suggest.kept.';
const KEEP_CHARS = 300000, KEEP_FILES = 20, KEEP_MS = 30 * 86400000;

const cfg = readCfg('cc-ai-suggest');
if (cfg && cfg.app && !window.ccSuggest) boot();

function boot() {
  aiStyles();
  let adapter = { control: null, ghost: null, rev: null, serial: null, step: null, document: null, perms: null };
  let sug = null, offStore = () => {};
  let open = new Set();   // set ids shown expanded
  const P = makePanel({ key: 'suggest', icon: 'lightbulb', titleKey: 'shell.suggest.title', buttonKey: 'shell.suggest.button', hidden: true, onOpen: () => render() });
  P.btn.title = T('shell.suggest.button.title');

  const stepOf = (label, fn) => (adapter.step ? adapter.step(label, fn) : adapter.control && adapter.control.step ? adapter.control.step(label, fn) : fn());
  const say = (e) => (window.ccActivity && window.ccActivity.add ? window.ccActivity.add({ app: cfg.app, ...e, undoIndex: adapter.rev ? adapter.rev() : undefined, document: docName() }) : null);
  const docName = () => { try { const d = adapter.document ? adapter.document() : null; return d && d.name ? d.name : null; } catch (e) { return null; } };

  function make() {
    sug = createSuggestions({
      app: cfg.app,
      rev: () => (adapter.rev ? adapter.rev() : null),
      serial: () => (adapter.serial ? adapter.serial() : null),
      step: (label, fn) => stepOf(label, fn),
      log: say,
      ghost: adapter.ghost,
      apply: async (item, set) => {
        const c = adapter.control;
        if (!c || typeof c.apply !== 'function') { const e = new Error(T('shell.suggest.noapply')); throw e; }
        const r = await c.apply(item.tool, item.args, { client: { name: set.client || T('shell.assistants.someone') } });
        if (r && r.isError) throw new Error(r.structuredContent && r.structuredContent.error ? r.structuredContent.error.message : T('shell.suggest.failed'));
        return r && r.structuredContent !== undefined ? r.structuredContent : r;
      },
    });
    offStore = sug.on((why) => { if (why !== 'focus' && why !== 'reset') keepLater(); badge(); render(); });
  }

  // ---- kept suggestions -------------------------------------------------------------------------------------------------------------------
  const prefix = KEEP + cfg.app + '.';
  const setKey = new Map();     // set id → the file key it was recorded under (null: not kept)
  const since = new Map();      // set id → when it was first written
  const wrote = new Set();      // file keys this tab has written or brought back: only these are ever removed
  let held = null;              // { key, snap }: what is kept for the open file and not brought back yet
  let curKey = null, restoring = null, keepTimer = 0, watch = 0;

  function keyNow() {
    try {
      const d = adapter.document ? adapter.document() : null;
      if (!d || d.fresh) return null;
      const rec = adapter.perms ? adapter.perms.get() : null;
      // several apps give the file name as the id: hash it, so names that differ only in other letters or signs stay apart
      return projectKey(d.docId === d.name ? { path: d.path, name: d.name } : d, rec && rec.folders);
    } catch (e) { return null; }
  }
  function assignKeys() {
    if (!sug) return;
    let k;
    for (const s of sug.list()) if (!setKey.has(s.id)) setKey.set(s.id, s.kept && restoring ? restoring : k === undefined ? (k = keyNow()) : k);
  }
  function read(key) {
    try {
      const t = localStorage.getItem(prefix + key);
      return t && t.length <= KEEP_CHARS * 2 ? cleanSnapshot(JSON.parse(t), { app: cfg.app, now: Date.now(), maxAgeMs: KEEP_MS }) : null;
    } catch (e) { return null; }
  }
  /** Write what waits under one file key, or remove the key when nothing does. */
  function keep(key) {
    try {
      const now = Date.now();
      const own = sug.snapshot((id) => setKey.get(id) === key).sets;
      for (const s of own) { if (!since.has(s.id)) since.set(s.id, s.kept || now); s.kept = since.get(s.id); }
      const waiting = held && held.key === key ? held.snap.sets.map((s) => ({ ...s, items: s.items.slice() })) : [];
      const sets = [...waiting, ...own];
      if (!sets.length) { if (wrote.has(key)) localStorage.removeItem(prefix + key); return; }
      const data = { format: sug.format, v: 1, app: cfg.app, savedAt: now, sets };
      let dropped = (held && held.key === key && held.snap.dropped) || 0;
      let text = JSON.stringify(data);
      while (text.length > KEEP_CHARS && sets.length) {   // the oldest go first
        if (sets.length > 1) dropped += sets.shift().items.length;
        else { sets[0].items.shift(); dropped++; if (!sets[0].items.length) sets.shift(); }
        text = JSON.stringify(dropped ? { ...data, dropped } : data);
      }
      if (!sets.length) { localStorage.removeItem(prefix + key); return; }
      if (dropped) text = JSON.stringify({ ...data, dropped });
      wrote.add(key);
      localStorage.setItem(prefix + key, text);
      prune(key);
    } catch (e) { /* blocked or full storage keeps nothing */ }
  }
  /** At most KEEP_FILES files per app: the one written longest ago goes. */
  function prune(current) {
    const all = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix) || k === prefix + current) continue;
      let at = 0;
      try { at = Number(JSON.parse(localStorage.getItem(k)).savedAt) || 0; } catch (e) { /* unreadable: goes first */ }
      all.push([at, k]);
    }
    all.sort((a, b) => b[0] - a[0]).slice(KEEP_FILES - 1).forEach(([, k]) => localStorage.removeItem(k));
  }
  function flush() {
    clearTimeout(keepTimer); keepTimer = 0;
    if (!sug) return;
    for (const key of new Set(setKey.values())) if (key) keep(key);
  }
  function keepLater() { assignKeys(); clearTimeout(keepTimer); keepTimer = setTimeout(flush, 300); }
  /** Look for suggestions kept for the file that is open now (those this tab already lists as waiting are not offered). */
  function offer() {
    curKey = keyNow();
    const snap = curKey && sug ? read(curKey) : null;
    held = null;
    if (snap) {
      const here = new Set(sug.pending().map((i) => i.id));
      snap.sets = snap.sets.map((s) => ({ ...s, items: s.items.filter((i) => !here.has(i.id)) })).filter((s) => s.items.length);
      if (snap.sets.length) held = { key: curKey, snap };
    }
    badge(); render();
  }
  function bringBack() {
    if (!held) return;
    const { key, snap } = held;
    held = null; restoring = key; wrote.add(key);
    sug.restore(snap);
    restoring = null;
    flush();
    P.body.querySelector('[data-k="accept"]')?.focus();
  }
  function discard() {
    if (!held) return;
    const { key, snap } = held;
    const n = snap.sets.reduce((t, s) => t + s.items.length, 0);
    held = null; wrote.add(key);
    keep(key);
    say({ time: new Date().toISOString(), client: snap.sets[0].client, tool: snap.sets[0].items[0].tool, group: 'edit', outcome: 'discarded', message: n + ' kept' });
    badge(); render();
    P.panel.querySelector('button')?.focus();
  }
  const day = (t) => new Date(t).toLocaleDateString([], { month: 'long', day: 'numeric' });
  function keptLine() {
    if (!held) return null;
    const sets = held.snap.sets;
    const n = sets.reduce((t, s) => t + s.items.length, 0);
    const names = [...new Set(sets.map((s) => s.client || T('shell.assistants.someone')))];
    const who = names.slice(0, 3).join(', ') + (names.length > 3 ? ', …' : '');
    const date = day(Math.max(...sets.map((s) => s.kept)));
    return h('div', { class: 'cct-sg-kept' },
      h('p', { class: 'cct-note', role: 'status', text: T(n === 1 ? 'shell.suggest.kept.line.one' : 'shell.suggest.kept.line', { n, who, date }) }),
      held.snap.dropped ? h('p', { class: 'cct-note', text: T('shell.suggest.kept.dropped', { n: held.snap.dropped }) }) : null,
      h('div', { class: 'cct-bar' },
        h('button', { type: 'button', class: 'cct-btn cct-primary btn-plot btn-xs-cc', 'data-k': 'kept-back', onclick: bringBack }, T('shell.suggest.kept.back')),
        h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'kept-discard', onclick: discard }, T('shell.suggest.kept.discard'))));
  }

  function badge() {
    const n = sug ? sug.counts().items : 0;
    P.btn.dataset.count = n ? String(n) : '';
    P.btn.querySelector('.app-bar-btn-label').textContent = n ? T('shell.suggest.button.n', { n }) : T('shell.suggest.button');
    P.show(!!(adapter.control && (n || held || P.isOpen || adapter.control.groups.includes('suggest'))));
  }

  const when = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  function words(item) {
    const s = item.summary || {};
    const parts = [];
    if (s.added) parts.push(T('shell.suggest.n.added', { n: s.added }));
    if (s.changed) parts.push(T('shell.suggest.n.changed', { n: s.changed }));
    if (s.removed) parts.push(T('shell.suggest.n.removed', { n: s.removed }));
    return item.title + (parts.length ? ' — ' + parts.join(', ') : '');
  }

  const notes = new Map();   // item id → the note being typed (kept over a redraw)
  function sendBack(set, it) {
    const why = (notes.get(it.id) || '').trim();
    if (!why) { P.body.querySelector('[data-note="' + it.id + '"]')?.focus(); return; }
    notes.delete(it.id);
    sug.reject(set.id, [it.id], 'person', why);
  }
  const noteRow = (set, it) => h('span', { class: 'cct-sg-note' },
    h('input', { type: 'text', class: 'cct-sg-input', 'data-note': it.id, maxlength: 500, value: notes.get(it.id) || '', placeholder: T('shell.suggest.note.hint'), 'aria-label': T('shell.suggest.note.label'),
      oninput: (e) => notes.set(it.id, e.target.value), onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendBack(set, it); } } }),
    h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'send-back', onclick: () => sendBack(set, it) }, T('shell.suggest.sendback')));
  const diffList = (it) => (it.diff && it.diff.length ? h('ul', { class: 'cct-sg-diff' }, it.diff.map((d) => h('li', {},
    h('strong', { text: d.element }), ' · ', d.property + ': ', h('del', { text: d.old || T('shell.suggest.value.empty') }), ' → ', h('ins', { text: d.value || T('shell.suggest.value.empty') })))) : null);

  function itemRow(set, it) {
    const done = it.state !== 'pending';
    return h('li', { class: 'cct-sg-item is-' + it.state + (it.stale ? ' is-stale' : ''), 'data-item': it.id },
      h('button', { type: 'button', class: 'cct-link btn-link-cc', 'data-k': 'show', onclick: () => sug.focus(it.id), title: T('shell.suggest.show.title') }, words(it)),
      it.kept ? h('small', { class: 'cct-snip cct-sg-kept-tag', text: ' ' + T('shell.suggest.kept.tag') }) : null,
      it.kept && !done ? h('small', { class: 'cct-note', text: ' ' + T('shell.suggest.kept.since', { date: day(set.kept) }) }) : null,
      it.stale ? h('small', { class: 'cct-note', text: ' ' + T('shell.suggest.stale') }) : null,
      done ? h('small', { class: it.state === 'failed' ? 'cct-err' : 'cct-snip', text: ' ' + (it.note ? T('shell.suggest.sentback', { note: it.note }) : T('shell.suggest.state.' + it.state) + (it.error ? ': ' + it.error : '')) }) : h('span', { class: 'cct-act' },
        h('button', { type: 'button', class: 'cct-ib btn-icon-cc', 'data-k': 'accept-item', title: T('shell.suggest.accept.item'), 'aria-label': T('shell.suggest.accept.item'), onclick: () => run(() => sug.accept(set.id, [it.id])) }, h('i', { class: 'bi bi-check-lg', 'aria-hidden': 'true' })),
        h('button', { type: 'button', class: 'cct-ib btn-icon-cc', 'data-k': 'reject-item', title: T('shell.suggest.reject.item'), 'aria-label': T('shell.suggest.reject.item'), onclick: () => sug.reject(set.id, [it.id]) }, h('i', { class: 'bi bi-x-lg', 'aria-hidden': 'true' }))),
      diffList(it),
      done ? null : noteRow(set, it));
  }

  let busy = false, msg = '';
  async function run(fn) { if (busy) return; busy = true; msg = ''; render(); try { const r = await fn(); if (r && r.failed) msg = T('shell.suggest.some.failed', { n: r.failed }); } catch (e) { msg = e.message; } busy = false; render(); }

  function projectBox() {
    const p = adapter.perms; if (!p) return null;
    let rec = null, key = null;
    try { rec = p.get(); const d = adapter.document ? adapter.document() : null; key = d ? projectKey(d, rec && rec.folders) : null; } catch (e) { return null; }
    if (!key) return h('p', { class: 'cct-note', text: T('shell.suggest.project.none') });
    const eff = effective(rec, key), app = effective(rec, null);
    const ent = rec.projects && rec.projects[key] ? rec.projects[key] : null;
    const mode = !ent ? 'same' : eff.groups.length === app.groups.length ? 'same' : editMode(eff) === 'suggest' ? 'suggest' : 'read';
    const askNow = ent && ['always', 'balanced', 'never'].includes(ent.ask) ? ent.ask : 'same';
    const save = (gm, am) => {
      let r2;
      if (gm === 'same' && am === 'same') r2 = setProject(rec, key, null);
      else r2 = setProject(rec, key, { groups: gm === 'same' ? app.groups : gm === 'suggest' ? ['read', 'suggest'] : ['read'], folders: ent ? ent.folders : [], note: ent ? ent.note : '', ...(am !== 'same' ? { ask: am, askOver: ent && ent.askOver } : {}) });
      p.set(r2); render();
    };
    const opts = [['same', T('shell.suggest.project.same', { groups: app.groups.join(', ') })], ['suggest', T('shell.suggest.project.suggest')], ['read', T('shell.suggest.project.read')]];
    const rank = { never: 0, balanced: 1, always: 2 };
    const appAsk = askMode(rec, null).mode || 'never';
    const askOpts = [['same', T('shell.suggest.ask.same')], ['always', T('shell.suggest.ask.always')], ['balanced', T('shell.suggest.ask.balanced')], ['never', T('shell.suggest.ask.never')]];
    return h('fieldset', { class: 'cct-f cct-sg-project' }, h('legend', { text: T('shell.suggest.project') }),
      ...opts.map(([v, l]) => h('label', { class: 'cct-check' }, h('input', { type: 'radio', name: 'cct-sg-project', value: v, checked: mode === v, 'data-k': 'project-' + v, onchange: () => save(v, askNow) }), ' ' + l)),
      app.groups.includes('edit') ? h('div', { class: 'cct-sg-project-ask' }, h('p', { class: 'cct-note', text: T('shell.suggest.ask.project') }),
        ...askOpts.map(([v, l]) => { const off = v !== 'same' && rank[v] < rank[appAsk]; return h('label', { class: 'cct-check' }, h('input', { type: 'radio', name: 'cct-sg-project-ask', value: v, checked: askNow === v, disabled: off, 'data-k': 'project-ask-' + v, onchange: () => save(mode, v) }), ' ' + l); })) : null,
      h('small', { class: 'cct-note', text: T('shell.suggest.project.hint') }));
  }

  /** How often the assistant asks (Balanced level): three radios and, for Balanced, how many elements a change may touch before it waits. */
  function askBox() {
    const p = adapter.perms; if (!p) return null;
    let rec = null;
    try { rec = p.get(); } catch (e) { return null; }
    if (!rec || !rec.enabled) return null;
    const app = effective(rec, null);
    if (!app.groups.includes('edit')) return app.groups.includes('suggest') ? h('p', { class: 'cct-note cct-sg-ask-note', text: T('shell.suggest.ask.suggestonly') }) : null;
    const cur = askMode(rec, null);
    const mode = cur.mode || 'never';
    const set = (m, over) => { p.set({ ...rec, ask: m, askOver: over }); render(); };
    const opts = [['always', T('shell.suggest.ask.always')], ['balanced', T('shell.suggest.ask.balanced')], ['never', T('shell.suggest.ask.never')]];
    return h('fieldset', { class: 'cct-f cct-sg-ask' }, h('legend', { text: T('shell.suggest.ask') }),
      ...opts.map(([v, l]) => h('label', { class: 'cct-check' }, h('input', { type: 'radio', name: 'cct-sg-ask', value: v, checked: mode === v, 'data-k': 'ask-' + v, onchange: () => set(v, cur.over) }), ' ' + l)),
      mode === 'balanced' ? h('label', { class: 'cct-check' }, T('shell.suggest.ask.over.before') + ' ', h('input', { type: 'number', min: '1', max: '1000', step: '1', value: String(cur.over), 'data-k': 'ask-over', style: 'width:5em', 'aria-label': T('shell.suggest.ask.over.label'), onchange: (e) => set('balanced', askOverValue(e.target.value) ?? ASK_OVER_DEFAULT) }), ' ' + T('shell.suggest.ask.over.after')) : null,
      h('small', { class: 'cct-note', text: T('shell.suggest.ask.hint') }));
  }

  function render() {
    badge();
    if (P.panel.hidden || !sug) return;
    const sets = sug.list().slice().reverse();
    const c = sug.counts();
    P.sum.textContent = c.items ? T('shell.suggest.sum', { n: c.items }) : '';
    const kids = [];
    const kl = keptLine(); if (kl) kids.push(kl);
    if (!adapter.control) kids.push(h('p', { class: 'cct-note', text: T('shell.suggest.unattached') }));
    if (!sets.length) kids.push(h('p', { class: 'cct-empty', text: T('shell.suggest.empty') }));
    if (c.stale) kids.push(h('p', { class: 'cct-note', text: T('shell.suggest.stale.some', { n: c.stale }) }));
    for (const s of sets) {
      const pending = s.items.filter((i) => i.state === 'pending').length;
      kids.push(h('section', { class: 'cct-sg-set is-' + s.state, 'data-set': s.id },
        h('h3', { class: 'cct-sub' }, h('strong', { text: s.client || T('shell.assistants.someone') }), ' ', h('small', { class: 'cct-snip', text: when(s.createdAt) }), ' ', h('small', { text: T('shell.suggest.state.' + s.state) })),
        h('p', { class: 'cct-el', text: s.title }),
        h('ul', { class: 'cct-list' }, s.items.map((i) => itemRow(s, i))),
        pending ? h('div', { class: 'cct-bar' },
          h('button', { type: 'button', class: 'cct-btn cct-primary btn-plot btn-xs-cc', 'data-k': 'accept', disabled: busy, onclick: () => run(() => sug.accept(s.id)) }, pending === s.items.length ? T('shell.suggest.accept.all') : T('shell.suggest.accept.rest', { n: pending })),
          h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'reject', disabled: busy, onclick: () => sug.reject(s.id) }, T('shell.suggest.reject.all'))) : null));
    }
    if (msg) kids.push(h('p', { class: 'cct-err', role: 'alert', text: msg }));
    if (sets.some((s) => s.state !== 'pending' && s.state !== 'partial')) kids.push(h('div', { class: 'cct-bar' }, h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'clear', onclick: () => sug.clearDone() }, T('shell.suggest.clear'))));
    const ab = askBox(); if (ab) kids.push(ab);
    const pb = projectBox(); if (pb) kids.push(pb);
    // the note being typed keeps its caret when another suggestion redraws the panel
    const was = P.body.contains(document.activeElement) && document.activeElement.dataset.note ? document.activeElement : null;
    const at = was ? [was.dataset.note, was.selectionStart, was.selectionEnd] : null;
    P.body.replaceChildren(...kids);
    const back = at && P.body.querySelector('[data-note="' + at[0] + '"]');
    if (back) { back.focus(); back.setSelectionRange(at[1], at[2]); }
  }

  const api = {
    attach(a = {}) {
      flush(); setKey.clear(); since.clear(); wrote.clear(); held = null;
      offStore(); adapter = { control: a.control || null, ghost: a.ghost || null, rev: a.rev || null, serial: a.serial || null, step: a.step || null, document: a.document || null, perms: a.perms || null };
      make();
      if (adapter.control && typeof adapter.control.configure === 'function') {
        adapter.control.configure({ suggest: sug.suggest });
        // Balanced level: the dispatcher asks at call time how often the person wants to be asked for this file (askMode) and judges a change by its preview's counts (holds)
        if (adapter.perms) adapter.control.configure({ ask: () => {
          const rec = adapter.perms.get(), d = adapter.document ? adapter.document() : null;
          const a = askMode(rec, d ? projectKey(d, rec && rec.folders) : null);
          return a.mode ? { mode: a.mode, over: a.over, holds: (tool, would) => holds(a.mode, a.over, would === undefined || would === null ? null : judge(summarize(tool, would), tool, would)) } : null;
        } });
        // the per-file rule is enforced by the dispatcher itself (host.js ruleOf), not only shown here (ai_PART_3)
        if (adapter.perms) adapter.control.configure({ rules: () => {
          const rec = adapter.perms.get(), d = adapter.document ? adapter.document() : null;
          const e = effective(rec, d ? projectKey(d, rec && rec.folders) : null);
          return e.enabled ? { groups: e.groups, folders: e.folders } : null;   // a record that is off is not a project rule: the dispatcher's own switch decides (a script's configure() that never saved prefs stays enabled)
        } });
      }
      if (adapter.control && typeof adapter.control.on === 'function') adapter.control.on('change', () => badge());
      clearInterval(watch);
      watch = setInterval(() => { if (keyNow() !== curKey) offer(); }, 1500);   // a never-saved file got a name
      offer(); return sug;
    },
    reset(why) {
      if (!sug) return 0;
      flush();   // the old file's waiting items go under the old key, which nothing below touches
      for (const id of setKey.keys()) setKey.set(id, null);
      wrote.clear(); held = null;
      const n = sug.reset(why);
      offer();
      return n;
    },
    get store() { return sug; },
    counts: () => (sug ? sug.counts() : { sets: 0, items: 0, stale: 0 }),
    open() { P.open(); }, close() { P.close(); }, toggle() { P.toggle(); },
    registerTools(control) { return suggestTools(control, sug); },
    state: () => ({ attached: !!adapter.control, open: P.isOpen, pending: api.counts().items }),
  };
  window.ccSuggest = api;
  window.addEventListener('pagehide', flush);
  palette({ id: 'cc-suggest-open', label: T('shell.suggest.palette'), group: T('shell.suggest.title'), keywords: 'suggestions assistant ai change set accept reject', run: () => P.toggle() });
  document.dispatchEvent(new CustomEvent('cc-suggest-ready'));
}
