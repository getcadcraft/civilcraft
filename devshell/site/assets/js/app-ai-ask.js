/* SPDX-License-Identifier: Apache-2.0 */
/**
 * app-ai-ask.js — the Ask box (round 2, session ai-trust_PART_2, AC.8; map docs/AI-TRUST-SPEC.md § 3): the page side of ai-ask.js. Loaded by app-shell.inc for a build whose manifest says
 * "ai-ask": true (AppBuilds::extras; dev builds only). Reads #cc-ai-ask {app, appName}.
 *
 * A box in the app where the person types a question for the AI they connected. It answers by using this app's tools: through an AI app
 * connected over MCP (the question waits there until the AI picks it up), or through the person's own key / a local model: in CadCraft Studio
 * and SuperCad Studio the engine is Studio's and is passed down to the app (nothing to add); in one app without Studio the "Your own AI key"
 * add-on brings the same engine (owner 2026-11-20). The shell holds no engine; app-ai-ownkey.js is the seam. Plain text only; the box shows which tools were used. Nothing in an answer or a tool result is run or opened.
 *
 *   window.ccAsk = {
 *     attach({ control, context, system, engine, openSettings, selectionLine, onSelection, selectionTools }) → ask   selectionLine() → the line under the
 *                                                              question box (what is selected; '' = none), onSelection(fn) says when to read it again;   control = the app's host.control; context() → { document, selection };
 *                                                              system(ctx) → the app's skill-pack text (AC.5); engine = { name, kind, ask | run } (AC.11/AC.7:
 *                                                              ai-ask.js says which shapes); openSettings(path) shows the setting a refused limit names ('caps.dayAmount')
 *     setEngine(engine) · registerTools(control) · ask(text) · open() · close() · toggle() · state()
 *   }
 * Apps that load before this module wait for it: `window.ccAsk ? go() : addEventListener('cc-ask-ready', go, { once: true })`.
 */
import { createAsk, registerTools as askTools, WAIT_SENTENCE, DEPTHS, depthOf } from './ai-ask.js';
import { splitTool } from './ai-activity.js';
import { T, h, readCfg, makePanel, palette, store } from './app-tools-ui.js';
import { aiStyles } from './app-ai-ui.js';
import { ownEngine, ownState, watchOwn, ownSetup } from './app-ai-ownkey.js';
import { createDictation, insertAtCaret } from './app-ai-dictate.js';   // MW.580: speak the question
import { mountAssist } from './app-ai-assist.js';   // bk-r3-assistant-10: model data only, the history ("Why did this happen?"), Report a problem, the step card, the knowledge pack   // the seam for the "Your own AI key" add-on: no provider code in the shell

// MW.1201: the words of the depth choice and of the check by sight. Lab only: they go into the shell's language file with the release (the shell's file takes no lab-only key),
// so until then the box falls back to these when the language system has no entry. {x} = a value.
const DEPTH_WORDS = {
  'shell.ask.depth': 'How carefully',
  'shell.ask.depth.auto': 'Auto',
  'shell.ask.depth.auto.title': 'Auto: your model decides how much it thinks. Nothing about thinking is asked of it, and there is no picture check.',
  'shell.ask.depth.auto.cost': 'Auto: no extra thinking is asked for, so a call costs what your model normally uses.',
  'shell.ask.depth.low': 'Low',
  'shell.ask.depth.low.title': 'Low: a short run of steps and a little thinking where your model has levels. No picture check.',
  'shell.ask.depth.low.cost': 'Low: up to about 2,000 extra tokens a call for thinking, which your provider may charge. At most 6 tool steps.',
  'shell.ask.depth.medium': 'Medium',
  'shell.ask.depth.medium.title': 'Medium: more steps and a middle amount of thinking where your model has levels. No picture check.',
  'shell.ask.depth.medium.cost': 'Medium: up to about 8,000 extra tokens a call for thinking, which your provider may charge. At most 10 tool steps.',
  'shell.ask.depth.high': 'High',
  'shell.ask.depth.high.title': 'High: the most thinking your model offers here, your full step limit and up to five minutes. After a change, one picture of the view goes to your own model to check the result.',
  'shell.ask.depth.high.cost': 'High: up to about 24,000 extra tokens a call for thinking, which your provider may charge, and the check by sight after a change adds calls.',
  'shell.ask.verify.checked': 'Checked by sight: the result looks like what you asked.',
  'shell.ask.verify.corrected': 'Corrected and checked by sight.',
  'shell.ask.verify.unsettled': 'The check by sight did not settle: look at the drawing yourself.',
  'shell.ask.verify.skipped.suggest': 'Check by sight skipped: the changes are suggestions, so the view has not changed yet.',
  'shell.ask.verify.skipped.off': 'Check by sight skipped: this model is set not to read pictures.',
  'shell.ask.verify.skipped.refused': 'Check by sight skipped: the model did not take the picture.',
  'shell.ask.verify.skipped.unseen': 'The result was not checked by sight: no picture of the view could be taken.',
  'shell.ask.verify.stopped': 'The check by sight stopped: {message}',
};
const TD = (k, v) => { const w = T(k, v); return w && w !== k ? w : String(DEPTH_WORDS[k] || k).replace(/\{(\w+)\}/g, (m, n) => (v && v[n] !== undefined ? String(v[n]) : m)); };
const DEPTH_KEY = 'cadcraft.ask.depth';
/** The kept depth of this app. MW.1792: an earlier 'quick' or 'thorough' is rewritten once to 'low' or 'high'; nothing kept, or anything else, is Auto. */
function storedDepth(app) {
  const kept = store.get(DEPTH_KEY + '.' + app);
  const d = depthOf(kept);
  if (kept === 'quick' || kept === 'thorough') store.set(DEPTH_KEY + '.' + app, d);
  return d;
}
// The state of a question for people who use a screen reader: the word that goes with each state (keys shell.ask.state.<word>) and its small mark.
const STATE_WORD = { working: 'working', waiting: 'waiting', answered: 'answered', cancelled: 'stopped', failed: 'failed', no_route: 'failed' };
const STATE_ICON = { working: 'hourglass-split', waiting: 'clock', answered: 'check-circle', stopped: 'stop-circle', failed: 'x-circle' };
const SAID_ANSWER = 300;   // characters of an answer that are spoken; the whole answer is in the list
const TOOL_GAP = 1000;     // ms: tool steps closer together than this are said as one sentence

const cfg = readCfg('cc-ai-ask');
if (cfg && cfg.app && !window.ccAsk) boot();

function boot() {
  aiStyles();
  let ask = null, control = null, off = () => {}, draft = '', toSettings = null, starters = [], offOwn = () => {}, selLine = null, selTools = null, offSel = () => {};
  const assist = mountAssist({ app: cfg.app, appName: cfg.appName });
  let depth = storedDepth(cfg.app);   // MW.1201, MW.1792: remembered per app, Auto to start
  let why = null;   // BK.147: the steps shown under "Why did this happen?" (null = not asked)
  assist.on(() => render());
  // AC.5: the tested prompt starters of this app's skill packs, as a gallery under the box (a click fills the box; the person edits and sends). Absent where the packs file is not reachable.
  import('./skill-packs.js').then((m) => { starters = (m.PACKS || []).filter((x) => x.app === cfg.app).flatMap((x) => x.prompts || []); render(); }, () => {});
  // MW.580: the microphone. voiceMode says if the browser can; the phrases land in the question at the caret and nothing is sent.
  let micMode = 'none', micNote = '', micErr = '', micLive = false;
  const dictate = createDictation({ lang: document.documentElement.lang || 'en-US', store,
    onText: (phrase) => putPhrase(phrase),
    onState: (s, d) => {
      micErr = ''; micNote = '';
      if (s === 'listening') { micLive = true; micNote = 'listening'; }
      else if (s === 'stopped') micLive = false;
      else if (s === 'ask-online') micNote = 'ask';
      else if (s === 'online-refused') micNote = 'refused';
      else if (s === 'error') { micLive = false; micErr = d; }
      renderMic();
    } });
  dictate.mode().then((m) => { micMode = m; render(); }, () => {});
  function putPhrase(phrase) {
    const ta = P.body.querySelector('textarea');
    const s = ta ? ta.selectionStart : draft.length, e = ta ? ta.selectionEnd : draft.length;
    const r = insertAtCaret(draft, phrase, ta ? s : draft.length, ta ? e : draft.length);
    draft = r.text;
    if (ta) { ta.value = draft; try { ta.setSelectionRange(r.caret, r.caret); } catch (x) { /* not focusable */ } }
  }
  function renderMic() {
    const live = P.body.querySelector('[data-k="mic-live"]'); if (!live) return;
    const b = P.body.querySelector('[data-k="mic"]');
    if (b) { b.setAttribute('aria-pressed', micLive ? 'true' : 'false'); b.classList.toggle('is-live', micLive); }
    live.textContent = micLive ? T('shell.ask.mic.listening') : '';
    const note = P.body.querySelector('[data-k="mic-note"]'); if (!note) return;
    note.replaceChildren();
    note.hidden = !(micNote === 'ask' || micNote === 'refused' || micErr);
    if (micErr) { note.className = 'cct-err'; note.setAttribute('role', 'alert'); note.textContent = T(micErr === 'not-allowed' ? 'shell.ask.mic.err.not-allowed' : micErr === 'no-microphone' ? 'shell.ask.mic.err.no-microphone' : 'shell.ask.mic.err.failed'); return; }
    note.className = 'cct-note'; note.removeAttribute('role');
    if (micNote === 'ask') note.append(h('span', { text: T('shell.ask.mic.ask') + ' ' }),
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'mic-allow', onclick: () => { dictate.setAllowed(true); dictate.start(); } }, T('shell.ask.mic.allow')), ' ',
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'mic-deny', onclick: () => { dictate.setAllowed(false); micNote = ''; renderMic(); } }, T('shell.ask.mic.deny')));
    else if (micNote === 'refused') note.textContent = T('shell.ask.mic.refused');
  }
  function micEl() {
    if (micMode === 'none') return null;
    const kids = [h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'mic', 'aria-pressed': micLive ? 'true' : 'false', title: T('shell.ask.mic.title'), onclick: () => { dictate.toggle(); } },
      h('i', { class: 'bi bi-mic', 'aria-hidden': 'true' }), ' ', T('shell.ask.mic'))];
    if (micMode === 'online' && dictate.asked()) kids.push(h('label', { class: 'cct-note' }, h('input', { type: 'checkbox', 'data-k': 'mic-online', checked: dictate.allowed(), onchange: (e) => { dictate.setAllowed(e.target.checked); micNote = ''; renderMic(); } }), ' ', T('shell.ask.mic.online')));
    kids.push(h('span', { class: 'cct-note', 'data-k': 'mic-live', 'aria-live': 'polite' }));
    return h('span', { class: 'cct-ask-mic' }, ...kids);
  }
  const P = makePanel({ key: 'ask', icon: 'chat-dots', titleKey: 'shell.ask.title', buttonKey: 'shell.ask.button', hidden: true, onClose: () => dictate.stop(), onOpen: () => { render(); const t = P.body.querySelector('textarea'); if (t) t.focus(); } });
  P.btn.title = T('shell.ask.button.title');

  // What a screen reader is told as a question changes. One live region, made once and outside P.body (which every redraw replaces).
  const srLive = h('p', { class: 'visually-hidden', 'data-k': 'sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  P.panel.append(srLive);
  const said = new Map(), saidSteps = new WeakSet(), alerting = new Set(), alerted = new Set();   // question id → state said; tool steps said; failures being / already raised as an alert
  let heldSteps = [], toolTimer = 0, toolAt = 0;
  const tell = (text) => { srLive.textContent = P.panel.hidden ? '' : text; };   // a closed box says nothing and keeps no old sentence
  const toolSentence = (s) => T(s.ok ? 'shell.ask.sr.tool' : 'shell.ask.sr.tool_bad', { tool: toolWords(s.tool) });
  function flushTools() {
    toolTimer = 0;
    if (!heldSteps.length) return;
    const bad = heldSteps.filter((s) => !s.ok).pop();
    const text = heldSteps.length === 1 ? toolSentence(heldSteps[0]) : T('shell.ask.sr.tools', { n: heldSteps.length }) + (bad ? ' ' + toolSentence(bad) : '');
    heldSteps = []; toolAt = Date.now(); tell(text);
  }
  function dropTools() { clearTimeout(toolTimer); toolTimer = 0; heldSteps = []; }
  function stateSentence(q) {
    if (q.state === 'answered') {
      const c = Array.from(String(q.answer || ''));
      return T('shell.ask.sr.answered', { answer: c.slice(0, SAID_ANSWER).join('') + (c.length > SAID_ANSWER ? '…' : '') });
    }
    // failed / no_route: the reason is in the question's role="alert" line, so only the outcome is said here
    if (q.state === 'cancelled' && q.stopNote) return q.stopNote;
    return T('shell.ask.sr.' + (q.state === 'cancelled' ? 'stopped' : q.state));
  }
  /** Say what is new: the newest question's state and tool steps; an older one only says how it ended. Each thing once. */
  function speak() {
    if (!ask) return;
    const qs = ask.questions();
    qs.forEach((q, i) => {
      const newest = i === qs.length - 1, open = q.state === 'working' || q.state === 'waiting';
      const now = q.state + (q.stopNote ? '|note' : '');   // MW.1803: what Stop put back is said when it is known
      const changed = said.get(q.id) !== now;
      const steps = q.steps.filter((s) => s.kind === 'tool' && !saidSteps.has(s));
      for (const s of steps) saidSteps.add(s);
      said.set(q.id, now);
      if (!newest && (open || !changed)) return;
      if (changed) { if (newest && !open) dropTools(); tell(stateSentence(q)); }
      if (newest && open && steps.length) {
        heldSteps.push(...steps);
        const wait = toolAt + TOOL_GAP - Date.now();
        if (wait <= 0) flushTools(); else if (!toolTimer) toolTimer = setTimeout(flushTools, wait);
      }
    });
  }
  /** A failure is an alert the first time it is drawn; later redraws keep the line without the role, so it is not read out again. */
  function alertRole(id) {
    if (alerted.has(id)) return null;
    // redraws before the screen is next painted keep the role (only the last one is ever exposed); after that it has been raised
    if (!alerting.has(id)) { alerting.add(id); requestAnimationFrame(() => setTimeout(() => alerted.add(id))); }
    return 'alert';
  }

  const toolWords = (name) => { const s = splitTool(name); return (s.verb ? s.verb + ' ' : '') + s.area; };
  /** MW.1402: the card a tool answered with (already checked by ai-card.js). Text only; the picture is a PNG or JPEG the check let through. */
  function cardEl(c) {
    const cells = (tag, list) => h('tr', {}, list.map((x) => h(tag, { text: x })));
    return h('div', { class: 'cct-ask-card', 'data-k': 'card', role: 'group', 'aria-label': c.title },
      h('strong', { class: 'cct-ask-card-title', 'data-k': 'card-title', text: c.title }),
      h('small', { class: 'cct-ask-card-from', 'data-k': 'card-from', text: T('shell.ask.card.from', { name: c.from || cfg.appName || cfg.app }) }),
      c.rows.length ? h('dl', { 'data-k': 'card-rows' }, c.rows.map((r) => h('div', {}, h('dt', { text: r[0] }), h('dd', { text: r[1] })))) : null,
      c.table ? h('div', { class: 'cct-ask-card-scroll' }, h('table', { 'data-k': 'card-table' }, c.table.head.length ? h('thead', {}, cells('th', c.table.head)) : null, h('tbody', {}, c.table.body.map((l) => cells('td', l))))) : null,
      c.picture ? h('img', { 'data-k': 'card-picture', src: 'data:' + c.picture.mime + ';base64,' + c.picture.data, alt: T('shell.ask.card.picture', { title: c.title }) }) : null,
      c.cut ? h('small', { class: 'cct-ask-card-cut', 'data-k': 'card-cut', text: T('shell.ask.card.cut') }) : null);
  }
  function stepEl(s) {
    if (s.kind === 'tool') return h('li', { class: 'cct-ask-step ' + (s.ok ? 'is-ok' : 'is-bad') }, h('i', { class: 'bi bi-' + (s.ok ? 'wrench' : 'exclamation-triangle'), 'aria-hidden': 'true' }), ' ', T(s.ok ? 'shell.ask.step.tool' : 'shell.ask.step.tool.bad', { tool: toolWords(s.tool) }), s.text ? h('small', { class: 'cct-err', text: ' ' + s.text }) : null, s.card ? cardEl(s.card) : null);
    if (s.kind === 'say' || s.kind === 'reply') return h('li', { class: 'cct-ask-step is-say', text: s.text });
    return h('li', { class: 'cct-ask-step is-wait', text: s.kind === 'waiting' ? T('shell.ask.waiting', { who: s.text.replace(/^Waiting for | to pick it up\.$/g, '') }) : s.text });
  }

  function qEl(q) {
    const open = q.state === 'working' || q.state === 'waiting';
    const word = STATE_WORD[q.state] || 'working';
    const mark = h('span', { class: 'cct-ask-mark', 'data-k': 'mark' }, h('i', { class: 'bi bi-' + STATE_ICON[word], 'aria-hidden': 'true' }), h('span', { class: 'visually-hidden', text: T('shell.ask.state.' + word) }));
    const kids = [h('p', { class: 'cct-ask-q' }, mark, ' ', h('strong', { text: T('shell.ask.you') }), ' ', q.text)];
    const steps = q.steps.filter((s) => !(q.state === 'answered' && s.kind === 'reply' && s.text === q.answer));
    if (steps.length) kids.push(h('ul', { class: 'cct-list cct-ask-steps' }, steps.map(stepEl)));
    if (q.state === 'waiting') kids.push(h('p', { class: 'cct-note', 'data-k': 'wait' }, T('shell.ask.wait.hint', { sentence: WAIT_SENTENCE }), ' ',
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'copy', onclick: () => { try { navigator.clipboard.writeText(WAIT_SENTENCE); } catch (e) { /* no clipboard */ } } }, T('shell.ask.copy'))));
    if (q.state === 'answered' && q.answer) kids.push(h('p', { class: 'cct-ask-a', 'data-k': 'answer' }, h('strong', { text: (q.client || T('shell.assistants.someone')) + ': ' }), q.answer));
    if (q.state === 'answered' && q.verify) kids.push(h('p', { class: 'cct-snip ' + (['checked', 'corrected'].includes(q.verify.state) ? 'is-ok' : 'is-warn'), 'data-k': 'verify', 'data-state': q.verify.state, role: 'note',
      text: q.verify.state === 'skipped' ? TD('shell.ask.verify.skipped.' + q.verify.why) : q.verify.state === 'stopped' ? TD('shell.ask.verify.stopped', { message: q.verify.message }) : TD('shell.ask.verify.' + q.verify.state) }));   // MW.1201
    if (q.state === 'answered' && q.check && q.check.figures && q.check.figures.length) kids.push(h('p', { class: 'cct-snip ' + (q.check.ok ? 'is-ok' : 'is-warn'), 'data-k': 'figures', role: q.check.ok ? null : 'note',
      text: q.check.ok ? T('shell.ask.figures.ok') : T('shell.ask.figures.bad', { figures: q.check.untraced.slice(0, 8).map((x) => x.text).join(', ') }) }));   // BK.141
    if (q.state === 'failed' || q.state === 'no_route') kids.push(h('p', { class: 'cct-err', role: alertRole(q.id), text: q.error }));
    if (q.state === 'failed' && q.partial) kids.push(h('p', { class: 'cct-ask-a', 'data-k': 'partial' }, h('strong', { text: T('shell.ask.partial') + ' ' }), q.partial));
    if (q.state === 'failed' && q.raise && toSettings) kids.push(h('div', { class: 'cct-bar' }, h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'raise', onclick: () => { try { toSettings(q.raise); } catch (e) { /* the app's own settings */ } } }, T('shell.ask.raise'))));
    if (q.state === 'cancelled') kids.push(h('p', { class: 'cct-snip', 'data-k': 'stopped', text: q.stopNote || T('shell.ask.cancelled') }));
    if (open) kids.push(h('div', { class: 'cct-bar' }, h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'cancel', onclick: () => ask.cancel(q.id) }, T('shell.ask.cancel'))));
    return h('li', { class: 'cct-ask-item is-' + q.state, 'data-q': q.id, 'data-state': q.state, 'aria-busy': open ? 'true' : null }, ...kids);
  }

  function render() {
    if (!ask) return;
    const routes = ask.routes();
    const ready = routes.filter((r) => r.ready);
    P.show(!!control && (control.enabled || P.isOpen));
    for (const b of document.querySelectorAll('[data-ask-open]')) b.hidden = !control;   // BK.124: the Help panel's and Help menu's "Ask the assistant"
    if (P.panel.hidden) return;
    const qs = ask.questions();
    P.sum.textContent = ready.length ? (routes[0].ready ? T('shell.ask.via.engine', { name: routes[0].name }) : T('shell.ask.via.queue', { name: routes[1].name })) : '';
    const kids = [];
    if (control && !control.enabled) kids.push(h('p', { class: 'cct-note', 'data-k': 'off', text: T('shell.ask.off', { app: cfg.appName || cfg.app }) }));
    if (!ready.length) kids.push(h('p', { class: 'cct-note', 'data-k': 'noroute', text: T('shell.ask.noroute') }));
    const ownNote = ownKeyNote(); if (ownNote) kids.push(ownNote);
    const kn = assist.knowledge();   // BK.57 / BK.146: the knowledge pack an add-on connected, and whether it is for this app's version (said plainly when not)
    if (kn) kids.push(h('p', { class: 'cct-note' + (kn.match.ok ? '' : ' cct-err'), 'data-k': 'knowledge', 'data-state': kn.match.state, ...(kn.match.ok ? {} : { role: 'alert' }), text: T('shell.assist.knowledge', { version: kn.pack.version }) + ' ' + kn.match.message }));
    const ta = h('textarea', { class: 'cct-in field-cc', rows: '3', maxlength: '2000', 'data-k': 'input', placeholder: T('shell.ask.placeholder'), 'aria-label': T('shell.ask.title'), oninput: (e) => { draft = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Escape' && dictate.listening) { e.stopPropagation(); dictate.stop(); return; } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } } });
    ta.value = draft;
    const fill = (p) => String(p.template || '').replace(/\{\{(\w+)\}\}/g, (m, k) => { const a = (p.arguments || []).find((x) => x.name === k); return a && a.example ? a.example : m; });
    if (starters.length) kids.push(h('details', { class: 'cct-ask-starters', 'data-k': 'starters' }, h('summary', { text: T('shell.ask.starters') }),
      h('ul', { class: 'cct-list' }, starters.map((p) => h('li', {}, h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'starter', title: p.description || '', onclick: () => { draft = fill(p); render(); const t = P.body.querySelector('textarea'); if (t) t.focus(); } }, p.title))))));
    const withIt = h('p', { class: 'cct-snip', 'data-k': 'selection', 'aria-live': 'polite' }); fillSel(withIt);   // 0.14 MW.214: what goes with the question
    ta.addEventListener('focus', () => fillSel(withIt));
    const selBar = h('div', { class: 'cct-bar cct-seltools', 'data-k': 'seltools', hidden: true }); fillTools(selBar);   // 0.15 MW.604
    kids.push(h('div', { class: 'cct-f' }, ta), withIt, selBar, h('p', { 'data-k': 'mic-note', hidden: true }), h('div', { class: 'cct-bar' }, h('button', { type: 'button', class: 'cct-btn cct-primary btn-plot btn-xs-cc', 'data-k': 'send', onclick: send }, T('shell.ask.send')), depthEl(), micEl(), qs.some((q) => !['working', 'waiting'].includes(q.state)) ? h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'clear', onclick: () => ask.clear() }, T('shell.ask.clear')) : null));
    if (routes[0].ready) kids.push(h('p', { class: 'cct-snip', 'data-k': 'depth-cost', text: TD('shell.ask.depth.' + depth + '.cost') }));   // MW.1792: what the chosen level may cost
    // BK.147 "Why did this happen?" and BK.124 / BK.148 "Report a problem": both work with no assistant connected
    kids.push(h('div', { class: 'cct-bar cct-ask-more' },
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'why', title: T('shell.assist.why.title'), onclick: () => { why = assist.why(12); render(); } }, h('i', { class: 'bi bi-clock-history', 'aria-hidden': 'true' }), ' ', T('shell.assist.why')),
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'how', title: T('shell.ask.how.title'), onclick: () => showHow() }, h('i', { class: 'bi bi-signpost-split', 'aria-hidden': 'true' }), ' ', T('shell.ask.how')),
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'report', title: T('shell.assist.report.title'), onclick: () => { assist.report(draft.trim()); } }, h('i', { class: 'bi bi-bug', 'aria-hidden': 'true' }), ' ', T('shell.assist.report'))));
    if (why) kids.push(h('div', { class: 'cct-ask-why', 'data-k': 'why-steps' },
      h('p', { class: 'cct-ask-q' }, h('strong', { text: T('shell.assist.why.h') }), ' ', why.counts.earlier ? T('shell.assist.why.earlier', { n: why.counts.earlier }) : ''),
      why.steps.length ? h('ol', { class: 'cct-list cct-ask-steps' }, why.steps.map((s) => h('li', { class: 'cct-ask-step is-' + s.kind, text: s.text }))) : h('p', { class: 'cct-empty', text: T('shell.assist.why.none') }),
      h('div', { class: 'cct-bar' },
        ready.length ? h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'why-ask', onclick: () => { draft = T('shell.assist.why.question'); send(); } }, T('shell.assist.why.ask')) : null,
        h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'why-close', onclick: () => { why = null; render(); } }, T('shell.assist.why.close')))));
    if (how) kids.push(h('div', { class: 'cct-ask-how', 'data-k': 'how-topics' },
      h('p', { class: 'cct-ask-q', text: how.list.length ? T('shell.ask.how.pick') : T('shell.ask.how.none') }),
      how.list.length ? h('ul', { class: 'cct-list' }, how.list.map((t) => h('li', {}, h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'how-topic', 'data-slug': t.slug, title: t.summary || '', onclick: () => startHow(t) }, t.title)))) : null,
      how.error ? h('p', { class: 'cct-err', role: 'alert', text: how.error }) : null));
    if (qs.length) kids.push(h('ol', { class: 'cct-list cct-ask-list', reversed: true }, qs.slice().reverse().map(qEl)));
    kids.push(h('details', { class: 'cct-ask-rules', 'data-k': 'rules' }, h('summary', { text: T('shell.principles.title') }),   // BK.56: the four rules, in plain words
      h('ul', { class: 'cct-list' }, assist.principles.map((p) => h('li', { 'data-rule': p.id, text: T('shell.principles.' + p.id) })))));
    kids.push(h('p', { class: 'cct-note', text: T('shell.ask.note') }));
    P.body.replaceChildren(...kids);
    renderMic();
  }

  /** 0.14 MW.214: the app's own words for what is selected (attach's selectionLine); empty = no line. Updated in place, so the box keeps what is typed. */
  function fillSel(el) {
    let text = '';
    try { text = selLine ? String(selLine() || '') : ''; } catch (e) { text = ''; }
    el.textContent = text; el.hidden = !text;
    const bar = (P.body && P.body.querySelector('[data-k="seltools"]')) || null; if (bar) fillTools(bar);
  }
  /** 0.15 MW.604: the app's own buttons beside that line (attach's selectionTools() → { chip, actions: [{ key, label, title, disabled, danger, run }] }), e.g. PartCraft's Pin / Add to pinned / Unpin. */
  function fillTools(bar) {
    if (!bar) return;
    let r = null;
    try { r = selTools ? selTools() : null; } catch (e) { r = null; }
    const acts = (r && r.actions) || [];
    const kids = [];
    if (r && r.chip) kids.push(h('span', { class: 'cct-chip', 'data-k': 'seltools-chip', text: r.chip }));
    for (const a of acts) kids.push(h('button', { type: 'button', class: 'cct-btn btn-xs-cc ' + (a.danger ? 'btn-danger' : 'btn-line'), 'data-k': 'seltool-' + a.key, title: a.title || '', disabled: !!a.disabled, onclick: () => { try { a.run(); } catch (e) { /* the app's own trouble */ } fillTools(bar); } }, a.label));
    bar.replaceChildren(...kids); bar.hidden = !kids.length;
  }

  /**
   * A model the person brings (owner 2026-11-20: AI belongs to the Studios and is passed down to the apps). Inside Studio the engine is
   * Studio's and is already on the page: the only thing left to say is where to set a model up. In one app without Studio the
   * "Your own AI key" add-on brings the same engine and its own set-up. Nothing here calls a provider; with an engine ready there is no note.
   */
  function ownKeyNote() {
    const s = ownState();
    if (s.ready) return null;
    if (s.host) return h('p', { class: 'cct-note', 'data-k': 'ownkey', 'data-state': 'studio' }, h('span', { text: T('shell.ask.studio.setup') }), ' ',
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'ownkey-studio', onclick: () => { try { window.cadcraftStudio.hub(); } catch (e) { /* no hub window */ } } }, T('shell.ask.studio.open')));
    if (!s.inStudio && s.standalone) return h('p', { class: 'cct-note', 'data-k': 'ownkey', 'data-state': 'addon' }, h('span', { text: T('shell.ask.ownkey.setup') }), ' ',
      h('button', { type: 'button', class: 'cct-btn btn-line btn-xs-cc', 'data-k': 'ownkey-setup', onclick: () => { ownSetup(); } }, T('shell.ask.ownkey.setup.open')));
    return null;
  }

  // BK.60 the teacher: no assistant needed. What was typed is searched in the app's own help, ranked with the layout, tool and stage in use.
  let how = null;
  async function showHow() {
    const t = draft.trim();
    how = { list: t ? await assist.how(t) : [], error: '' };
    render();
  }
  function startHow(t) {
    const r = assist.teach(t.scope, t.slug);
    how = r.started ? null : { list: how ? how.list : [], error: r.error ? T('shell.ask.how.nosteps') : '' };
    render();
  }

  /** MW.1201, MW.1792: Auto / Low / Medium / High beside the send button; two buttons with aria-pressed, the choice kept in this browser for this app. */
  function depthEl() {
    const b = (d) => h('button', { type: 'button', class: 'cct-btn btn-xs-cc ' + (depth === d ? 'cct-primary' : 'btn-line'), 'data-k': 'depth-' + d, 'aria-pressed': depth === d ? 'true' : 'false', title: TD('shell.ask.depth.' + d + '.title'),
      onclick: () => { depth = d; store.set(DEPTH_KEY + '.' + cfg.app, d); render(); } }, TD('shell.ask.depth.' + d));
    return h('span', { class: 'cct-depth', 'data-k': 'depth', role: 'group', 'aria-label': TD('shell.ask.depth') }, Object.keys(DEPTHS).flatMap((d) => [b(d), ' ']).slice(0, -1));
  }

  async function send() {
    dictate.stop();
    const t = draft.trim(); if (!t || !ask) return;
    draft = '';
    try { await ask.submit(t, { depth }); } catch (e) { draft = t; }
    render();
  }

  const api = {
    attach(a = {}) {
      off(); control = a.control || null; toSettings = typeof a.openSettings === 'function' ? a.openSettings : null;
      assist.attach({ control, context: a.context });   // the filter is on the control before a question can be asked
      offSel(); selLine = typeof a.selectionLine === 'function' ? a.selectionLine : null; selTools = typeof a.selectionTools === 'function' ? a.selectionTools : null; offSel = () => {};
      if ((selLine || selTools) && typeof a.onSelection === 'function') offSel = a.onSelection(() => { const el = P.body.querySelector('[data-k="selection"]'); if (el && !P.panel.hidden) fillSel(el); }) || offSel;
      ask = createAsk({ control, engine: a.engine || null, context: () => assist.context(), system: a.system, check: (text, q) => assist.check(text, q) });
      said.clear(); dropTools();
      off = ask.on(() => { render(); queueMicrotask(speak); });   // a microtask later: a queued question is "waiting" by then, not "working"
      // AC.11: the person's own model answers the box. Inside Studio the engine is Studio's, passed down to this page (the key stays in the hub);
      // in one app without Studio it is the "Your own AI key" add-on's. app-ai-ownkey.js reads whichever is registered; when it goes, the box drops the engine.
      offOwn();
      if (!a.engine) {
        const useOwn = () => {
          if (!ask) return;
          const e = ownEngine(), mine = !!(ask.engine && ask.engine.kind === 'byok');
          if (e && !mine) ask.setEngine(e); else if (!e && mine) ask.setEngine(null);
          render();
        };
        useOwn(); offOwn = watchOwn(useOwn);
      }
      if (control && typeof control.on === 'function') control.on('change', () => render());
      render(); return ask;
    },
    setEngine(e) { if (ask) ask.setEngine(e); },
    registerTools(c) { return askTools(c, ask); },
    ask(text) { return ask ? ask.submit(text) : Promise.reject(new Error('The Ask box is not attached.')); },
    get box() { return ask; },
    open() { P.open(); }, close() { P.close(); }, toggle() { P.toggle(); },
    state: () => ({ attached: !!ask, open: P.isOpen, questions: ask ? ask.questions().length : 0, routes: ask ? ask.routes() : [] }),
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dictate.listening) dictate.stop(); });
  window.ccAsk = api;
  // BK.124: a Help button opens the assistant. Any [data-ask-open] button (the Help panel carries one) opens this box, with the layout and the tool in the context.
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-ask-open]'); if (b) { e.preventDefault(); P.open(); } });
  window.addEventListener('cc-ask-open', () => P.open());
  palette({ id: 'cc-ask-why', label: T('shell.assist.why'), group: T('shell.ask.title'), keywords: 'why happened history steps undo explain teacher', run: () => { P.open(); why = assist.why(12); render(); } });   // i18n-ignore: search words
  palette({ id: 'cc-ask-open', label: T('shell.ask.palette'), group: T('shell.ask.title'), keywords: 'ask question assistant ai chat', run: () => P.toggle() });
  document.dispatchEvent(new CustomEvent('cc-ask-ready'));
}
