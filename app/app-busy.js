/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word a person reads goes through window.ccShellT (shell language files) or is the caller's own. */
/**
 * app-busy.js — the one "working on it" card every app and every add-on uses (FX.647, owner 2026-11-28: "we need to make that a
 * standard interface for any add-on that might take a moment to process something"). The look is the 3D print check's (FX.641).
 *
 * Canonical copy: public_html/assets/js/app-busy.js (owner: session shell). Every app build carries a byte-identical copy as
 * dev/app-busy.js (`node tools/shell/sync.mjs` copies, `--check` compares). Styles: app-shell.css § Busy card (.shell-busy).
 *
 *   import { busy } from './app-busy.js';
 *   const value = await busy({ title: 'Checking for 3D printing', delayMs: 0 }, async (job) => {
 *     job.stage('Collecting the triangles…');      // the line under the title
 *     job.count('785,242 triangles');               // a small fact beside the time
 *     job.progress(0.42);                           // 0..1 fills the bar; null = a moving stripe (how long is not known)
 *     if (job.signal.aborted) …                     // Stop was pressed (also job.stopped); pass job.signal on to fetch / workers
 *     job.canStop(false);                           // hide Stop while a step cannot be stopped (Esc then does nothing for this card)
 *     return result;
 *   });
 *
 * busy(opts, work) → work(job)'s own promise: its value, or what it throws (Stop does not throw by itself: the work decides).
 *   opts.title     the card's heading (required)
 *   opts.delayMs   the card opens only if the work is still running after this long (default 300), so quick work never flashes
 *   opts.stop      false = no Stop button at all (default true)
 *   opts.detail    a short fact shown at the far right of the time line (e.g. the file's size, "47.3 MB"; owner 2026-12-14)
 *   opts.parent    where the card stack goes (default: document.body; the stack is fixed in the middle of the window, a third of the way down)
 *   opts.doc       the document (default: document)
 *   opts.sound     false = no tone when this job ends (for jobs that already tell the person some other way)
 *   opts.hide      true = the card gets a Hide button (default false: a job that must hold the window keeps its card). Only for work that runs
 *                  off the page's thread and leaves the person free to go on; job.canHide(on) says so later (e.g. once a worker has started).
 *   opts.onHide    called when the person hides the job: a caller that holds a lock while it waits lets go of it here
 * Background jobs (MW.867): a hidden job leaves the middle of the window for one pill at the bottom right (how many run, the newest one's
 * title and progress). Pressing it lists them, each with Stop and Show. When a hidden job ends, a short note says how (done, stopped, or the
 * failure's own message) and the tone plays by the same rule. A hidden job takes no Esc. job.canHide(false) brings a hidden card back.
 * The document hears 'cc-busy-hidden' when a job is hidden, so an app can put its own "Reading…" cover away.
 * Esc (MW.489): while a card with an available Stop is shown, Esc does what Stop does (the newest such card; Esc is left to the app when
 * no card can stop, when the person is typing in a field outside the card, or when a dialog has the focus). A card not yet shown takes no Esc.
 * Several at once stack, newest last. The card is a role="status" region; the bar a role="progressbar". The ring and the moving
 * stripe are transform / opacity animations, which the browser runs off the page's thread, so they keep moving while the page is busy.
 * Without a DOM (Node tests) the work runs with a job whose calls do nothing.
 *
 * The tone (MW.182): off at the start; Settings › Sound when a long job ends turns it on for every app in this browser (localStorage
 * cc-job-sound {on, min}). A job that ran at least `min` seconds ends with two rising notes; one that was stopped or threw, with one
 * low note. The rule is soundFor() (no audio, so Node can test it); the notes are made with Web Audio, and a browser that refuses
 * sound only means silence: nothing here can change a job's value or error.
 */

const T = (k, v) => (typeof window !== 'undefined' && window.ccShellT ? window.ccShellT(k, v) : FALLBACK[k] ? FALLBACK[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)) : k);
const FALLBACK = { 'shell.busy.stop': 'Stop', 'shell.busy.stopping': 'Stopping…', 'shell.busy.time': '{s} s so far', 'shell.busy.esc': 'Esc',
  'shell.busy.hide': 'Hide', 'shell.busy.hide.title': 'Keep working: this goes on in the background', 'shell.busy.show': 'Show', 'shell.busy.running': '{n} running', 'shell.busy.list': 'Work running in the background',
  'shell.busy.done': '{title}: done', 'shell.busy.stopped': '{title}: stopped', 'shell.busy.failed': '{title}: did not finish. {why}' };   // a page without shell strings (tests)
const STACK_ID = 'shell-busy-stack';

// Esc (MW.489): while a card is up, Esc does what its Stop button does. One capture listener per document, added with the
// first card and removed with the last; the newest card whose Stop is available takes the key. A card not yet shown is not in the list.
const shown = new Map();   // doc → [{ card, stopNow() → true if it stopped something }]
function escTarget(card, t) {
  if (!t || !t.closest || card.contains(t)) return true;
  if (t.closest('#' + BG_ID)) return false;   // MW.867: the pill and its list: Esc there closes the list and never stops a job
  if (t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;   // the person is typing: Esc is theirs
  return !t.closest('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');            // a dialog above the card has the focus
}
function onEsc(doc, ev) {
  if (ev.key !== 'Escape') return;
  const list = shown.get(doc) || [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (!list[i].canNow()) continue;
    if (!escTarget(list[i].card, ev.target)) return;
    list[i].stopNow(); ev.preventDefault(); ev.stopPropagation();
    return;
  }
}
function escAdd(doc, entry) {
  let l = shown.get(doc);
  if (!l) { l = []; shown.set(doc, l); l.fn = (ev) => onEsc(doc, ev); doc.addEventListener('keydown', l.fn, true); }
  l.push(entry);
}
function escRemove(doc, entry) {
  const l = shown.get(doc);
  if (!l) return;
  const i = l.indexOf(entry);
  if (i >= 0) l.splice(i, 1);
  if (!l.length) { doc.removeEventListener('keydown', l.fn, true); shown.delete(doc); }
}

function stackIn(doc, parent) {
  let s = doc.getElementById(STACK_ID);
  if (!s) {
    s = doc.createElement('div');
    s.id = STACK_ID; s.className = 'shell-busy-stack';
    (parent || doc.body).append(s);
  }
  return s;
}

// ---- the background pill (MW.867) ----
// One per document: hidden jobs (in the order they started), the pill, its list, the end notes and a screen-reader line that speaks only when the count changes.
const BG_ID = 'shell-busy-bg';
const NOTE_MS = { done: 5000, stopped: 4000, failed: 12000 };
const backgrounds = new WeakMap();

function background(doc) {
  let bg = backgrounds.get(doc);
  if (bg && bg.root.isConnected) return bg;
  const mk = (tag, cls, attrs = {}) => { const n = doc.createElement(tag); if (cls) n.className = cls; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const root = mk('div', 'shell-busy-bg'); root.id = BG_ID;
  const pill = mk('button', 'shell-busy-pill', { type: 'button', 'data-shell-busy-pill': '', 'aria-expanded': 'false', 'aria-controls': BG_ID + '-list' });
  const spin = mk('span', 'shell-busy-spin', { 'aria-hidden': 'true' });
  const count = mk('strong', 'shell-busy-pill-count', { 'data-shell-busy-running': '' });
  const title = mk('span', 'shell-busy-pill-title', { 'data-shell-busy-newest': '' });
  const amount = mk('span', 'shell-busy-pill-amount', { 'data-shell-busy-amount': '' });
  const bar = mk('span', 'shell-busy-bar', { 'aria-hidden': 'true' }); const fill = mk('span', 'shell-busy-fill'); bar.append(fill);
  pill.append(spin, count, title, amount, bar);
  const list = mk('div', 'shell-busy-list', { id: BG_ID + '-list', role: 'group', 'aria-label': T('shell.busy.list'), 'data-shell-busy-list': '' });
  list.hidden = true;
  const notes = mk('div', 'shell-busy-notes', { role: 'status', 'aria-live': 'polite', 'data-shell-busy-notes': '' });
  const say = mk('span', 'shell-busy-say', { role: 'status', 'aria-live': 'polite' });
  pill.hidden = true;
  root.append(pill, list, notes, say);   // the list follows the pill in Tab order; the style sheet puts it above
  const jobs = [];
  const openList = (on) => { list.hidden = !on; pill.setAttribute('aria-expanded', String(!!on)); };
  pill.addEventListener('click', () => { openList(list.hidden); draw(); });
  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !list.hidden) { openList(false); pill.focus(); ev.preventDefault(); ev.stopPropagation(); return; }
    if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation();   // the key presses the button; an app's command line must not take it too
  });
  const set = (n, text) => { if (n.textContent !== text) n.textContent = text; };
  const fillBar = (b, f, v) => {
    if (v == null) { b.setAttribute('data-indeterminate', ''); f.style.width = ''; } else { b.removeAttribute('data-indeterminate'); f.style.width = v + '%'; }
  };
  const rowFor = (j) => {
    const row = mk('div', 'shell-busy-row', { 'data-shell-busy-row': '' });
    const text = mk('span', 'shell-busy-text');
    const h = mk('strong', 'shell-busy-title'); h.textContent = j.title;
    const stage = mk('span', 'shell-busy-stage');
    const meta = mk('span', 'shell-busy-meta');
    const b = mk('span', 'shell-busy-bar', { role: 'progressbar', 'aria-label': j.title, 'aria-valuemin': '0', 'aria-valuemax': '100' }); const f = mk('span', 'shell-busy-fill'); b.append(f);
    text.append(h, stage, meta, b);
    const act = mk('span', 'shell-busy-act');
    const stop = mk('button', 'btn-line btn-sm-cc shell-busy-stop', { type: 'button', 'data-shell-busy-stop': '' });
    const show = mk('button', 'btn-line btn-sm-cc', { type: 'button', 'data-shell-busy-show': '' });
    stop.addEventListener('click', () => { j.stopNow(); draw(); });
    show.textContent = T('shell.busy.show');
    show.addEventListener('click', () => j.show());
    act.append(stop, show); row.append(text, act);
    return { row, stage, meta, bar: b, fill: f, stop, show };
  };
  const draw = () => {
    pill.hidden = !jobs.length;
    if (!jobs.length) { openList(false); list.textContent = ''; return; }
    const newest = jobs.reduce((a, j) => (j.order > a.order ? j : a));
    set(count, T('shell.busy.running', { n: jobs.length }));
    set(title, newest.title);
    const v = newest.percent();
    set(amount, v == null ? newest.time() : v + '%');
    fillBar(bar, fill, v);
    for (const j of jobs) {
      if (!j.ui) { j.ui = rowFor(j); }
      if (j.ui.row.parentElement !== list) list.append(j.ui.row);   // rows stay as they are while they run, so focus stays on a button
      const u = j.ui, pct = j.percent();
      set(u.stage, j.stage()); u.stage.hidden = !j.stage();
      set(u.meta, (pct == null ? '' : pct + '% · ') + j.time());
      fillBar(u.bar, u.fill, pct);
      if (pct == null) u.bar.removeAttribute('aria-valuenow'); else u.bar.setAttribute('aria-valuenow', String(pct));
      u.stop.hidden = !j.canStop();
      u.stop.disabled = j.stopped();
      set(u.stop, j.stopped() ? T('shell.busy.stopping') : T('shell.busy.stop'));
    }
  };
  bg = {
    root, pill, draw,
    add(j) { jobs.push(j); draw(); set(say, T('shell.busy.running', { n: jobs.length })); },
    remove(j) {
      const i = jobs.indexOf(j);
      if (i < 0) return;
      const had = !!j.ui && j.ui.row.contains(doc.activeElement);
      jobs.splice(i, 1);
      if (j.ui) { j.ui.row.remove(); j.ui = null; }
      draw();
      set(say, jobs.length ? T('shell.busy.running', { n: jobs.length }) : '');
      if (had && jobs.length) pill.focus();
    },
    note(kind, text) {
      const n = mk('div', 'shell-busy-note', { 'data-shell-busy-note': kind }); n.textContent = text;
      notes.append(n);
      (doc.defaultView || globalThis).setTimeout(() => n.remove(), NOTE_MS[kind]);
    },
  };
  backgrounds.set(doc, bg);
  doc.body.append(root);
  return bg;
}

let jobOrder = 0;

export const SOUND_KEY = 'cc-job-sound';
export const SOUND_LIMITS = Object.freeze({ def: 20, min: 5, max: 600 });   // seconds a job must have run
const NOTES = { done: [[660, 0.12], [880, 0.12]], stopped: [[330, 0.2]] };   // [Hz, seconds]
const PEAK = 0.08;
let audioCtx = null;

const seconds = (v) => { const n = Math.round(Number(v)); return v === '' || v == null || !Number.isFinite(n) ? SOUND_LIMITS.def : Math.max(SOUND_LIMITS.min, Math.min(SOUND_LIMITS.max, n)); };

/** The person's choice: {on, min}. Off when there is no browser or nothing was chosen. */
export function soundSettings() {
  let v = null;
  try { if (typeof window !== 'undefined') v = JSON.parse(window.localStorage.getItem(SOUND_KEY) || 'null'); } catch { /* no storage: off */ }
  return { on: !!v && v.on === true, min: seconds(v && v.min) };
}

/** Keep a changed part of the choice; returns what is now kept. */
export function setSoundSettings(patch) {
  const next = { ...soundSettings(), ...(patch || {}) };
  next.on = next.on === true; next.min = seconds(next.min);
  try { window.localStorage.setItem(SOUND_KEY, JSON.stringify(next)); } catch { /* private window: not kept */ }
  return next;
}

/** Which tone a finished job gets: 'done', 'stopped' or null. outcome is 'done', 'stopped' or 'thrown'. */
export function soundFor(outcome, ranMs, settings, opts) {
  if (!settings || settings.on !== true || (opts && opts.sound === false)) return null;
  if (!(ranMs >= seconds(settings.min) * 1000)) return null;
  return outcome === 'done' ? 'done' : 'stopped';
}

function audio() {
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  if (!AC) return null;
  if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AC();
  return audioCtx;
}

/** Wake the audio while the person's own click is still fresh (a job's start), so the tone at its end is allowed. */
function wakeAudio() {
  try { const c = audio(); if (c && c.state !== 'running') c.resume().catch(() => {}); } catch { /* no sound */ }
}

/** Play the 'done' or 'stopped' tone now (also Settings › Try it). Never throws. */
export function playTone(kind) {
  try {
    const notes = NOTES[kind], c = notes ? audio() : null;
    if (!c) return;
    const play = () => {
      try {
        const osc = c.createOscillator(), gain = c.createGain(), start = c.currentTime + 0.02;
        let t = start;
        gain.gain.setValueAtTime(0, t);
        for (const [hz, s] of notes) {   // each note fades in and out, so there is no click
          osc.frequency.setValueAtTime(hz, t);
          gain.gain.linearRampToValueAtTime(PEAK, t + 0.015);
          gain.gain.setValueAtTime(PEAK, t + s - 0.03);
          gain.gain.linearRampToValueAtTime(0, t + s);
          t += s;
        }
        osc.connect(gain); gain.connect(c.destination);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
        osc.start(start); osc.stop(t + 0.02);
      } catch { /* no sound */ }
    };
    if (c.state === 'running') return play();
    // not allowed yet: ask, and drop the tone if the answer comes late (it would otherwise sound at some later click)
    const asked = Date.now();
    c.resume().then(() => { if (Date.now() - asked < 1000) play(); }).catch(() => {});
  } catch { /* no sound */ }
}

/** For jobs that show their own progress (not the card): `const snd = soundJob(); ... snd.end('done'|'stopped'|'thrown')`.
 *  Wakes the audio now (call it inside the person's click), and at the end plays the same tone by the same rule. One call per job. */
export function soundJob(opts) {
  const t0 = Date.now();
  let over = false;
  try { if (!(opts && opts.sound === false) && soundSettings().on) wakeAudio(); } catch { /* no sound */ }
  return {
    end(outcome) {
      if (over) return null;
      over = true;
      try {
        const kind = soundFor(outcome, Date.now() - t0, soundSettings(), opts);
        if (kind) playTone(kind);
        return kind;
      } catch { return null; }
    },
  };
}

/** Run `work(job)` with the busy card shown while it runs. See the header. */
/** MW.1481: a long job's start and end (or stop) in Help > Activity log; a job over in 100 ms is no long job. → (outcome, error) once. */
function jobLog(title) {
  const L = typeof window !== 'undefined' ? window.ccAboutLog : null;
  if (!L || !L.step) return () => {};
  const t0 = performance.now();
  let started = false;
  const start = () => { started = true; L.step(L.word('shell.actlog.step.job', { name: title }), '', { since: performance.now() }).end(); };
  const timer = setTimeout(start, 100);
  return (outcome, error) => {
    clearTimeout(timer);
    if (!started && performance.now() - t0 < 100 && outcome !== 'thrown') return;
    const done = L.step(L.word(outcome === 'stopped' ? 'shell.actlog.step.job.stopped' : 'shell.actlog.step.job.done', { name: title }), '', { since: t0 });
    if (outcome === 'thrown') done.fail(error); else done.end();
  };
}
export function busy(opts, work) {
  const o = opts || {};
  if (typeof work !== 'function') throw new Error('busy: work must be a function');
  const title = String(o.title || '').trim();
  if (!title) throw new Error('busy: title');
  const doc = o.doc || (typeof document !== 'undefined' ? document : null);
  const ctl = new AbortController();
  const state = { stage: '', count: '', f: null, canStop: o.stop !== false, canHide: o.hide === true };
  let escEntry = null, escDoc = null, card = null, parts = null, tick = null, opened = false, done = false;
  let hidden = null, stopNow = () => false;   // hidden: this job's entry in the background pill
  const t0 = Date.now(), order = ++jobOrder;
  const clock = (ms) => { const d = Math.floor(ms / 100), m = Math.floor(d / 600), sec = Math.floor(d / 10) % 60; return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + '.' + (d % 10); };
  const percent = () => (state.f == null ? null : Math.round(Math.max(0, Math.min(1, state.f)) * 100));

  /** The card leaves the middle of the window; the job goes on in the pill. */
  const hide = () => {
    if (hidden || done || !card || !state.canHide) return;
    const hadFocus = card.contains(doc.activeElement);
    escRemove(escDoc, escEntry);
    const s = card.parentElement; card.remove(); if (s && !s.children.length) s.remove();
    hidden = { title, order, percent, stage: () => state.stage, time: () => clock(Date.now() - t0), canStop: () => state.canStop && o.stop !== false, stopped: () => ctl.signal.aborted, stopNow: () => stopNow(), show: () => unhide() };
    const bg = background(doc);
    bg.add(hidden);
    if (hadFocus) bg.pill.focus();
    try { doc.dispatchEvent(new doc.defaultView.CustomEvent('cc-busy-hidden', { detail: { title } })); } catch { /* no events here */ }
    if (typeof o.onHide === 'function') { try { o.onHide(); } catch (e) { console.error(e); } }
  };
  /** Back from the pill to the card. */
  function unhide() {
    if (!hidden || done) return;
    const bg = background(doc), had = bg.root.contains(doc.activeElement);
    bg.remove(hidden); hidden = null;
    stackIn(doc, o.parent).append(card);
    escAdd(escDoc, escEntry);
    draw();
    if (had) (parts.hide.hidden ? parts.stop : parts.hide).focus();
  }

  const draw = () => {
    if (!parts) return;
    if (hidden && !state.canHide) { unhide(); return; }   // the work is about to hold the page: the card comes back
    parts.hide.hidden = !state.canHide;
    parts.stage.textContent = state.stage;
    parts.stage.hidden = !state.stage;
    parts.count.textContent = state.count;
    parts.count.hidden = !state.count;
    if (state.f == null) { parts.bar.setAttribute('data-indeterminate', ''); parts.bar.removeAttribute('aria-valuenow'); parts.fill.style.width = ''; }
    else {
      const pct = Math.round(Math.max(0, Math.min(1, state.f)) * 100);
      parts.bar.removeAttribute('data-indeterminate'); parts.fill.style.width = pct + '%'; parts.bar.setAttribute('aria-valuenow', String(pct));
    }
    parts.stop.hidden = !state.canStop || o.stop === false;
    parts.hint.hidden = parts.stop.hidden || parts.stop.disabled;
    parts.act.hidden = parts.stop.hidden && parts.hide.hidden;
    if (hidden) background(doc).draw();
  };
  const open = () => {
    if (opened || done || !doc || !doc.body) return;
    opened = true;
    const mk = (tag, cls, attrs = {}) => { const n = doc.createElement(tag); if (cls) n.className = cls; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
    card = mk('div', 'shell-busy', { role: 'status', 'aria-live': 'polite', 'data-shell-busy': '' });
    const spin = mk('span', 'shell-busy-spin', { 'aria-hidden': 'true' });
    const text = mk('span', 'shell-busy-text');
    const h = mk('strong', 'shell-busy-title'); h.textContent = title;
    const stage = mk('span', 'shell-busy-stage', { 'data-shell-busy-stage': '' });
    const meta = mk('span', 'shell-busy-meta');
    const count = mk('span', 'shell-busy-count', { 'data-shell-busy-count': '' });
    const time = mk('span', 'shell-busy-time');
    const bar = mk('span', 'shell-busy-bar', { role: 'progressbar', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': '100' });
    const fill = mk('span', 'shell-busy-fill');
    const stop = mk('button', 'btn-line btn-sm-cc shell-busy-stop', { type: 'button', 'data-shell-busy-stop': '' });
    stop.textContent = T('shell.busy.stop');
    stop.setAttribute('aria-keyshortcuts', 'Escape');
    stopNow = () => { if (ctl.signal.aborted) return false; ctl.abort(); stop.disabled = true; stop.textContent = T('shell.busy.stopping'); hint.hidden = true; return true; };   // the button and Esc do this one thing
    stop.addEventListener('click', stopNow);
    const act = mk('span', 'shell-busy-act');
    const hint = mk('kbd', 'shell-busy-esc', { 'aria-hidden': 'true' }); hint.textContent = T('shell.busy.esc');
    const hideBtn = mk('button', 'btn-line btn-sm-cc shell-busy-hide', { type: 'button', 'data-shell-busy-hide': '', title: T('shell.busy.hide.title') });
    hideBtn.textContent = T('shell.busy.hide');
    hideBtn.addEventListener('click', hide);
    hideBtn.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation(); });
    act.append(hideBtn, stop, hint);
    const detail = o.detail ? mk('span', 'shell-busy-detail') : null;   // owner 2026-12-14: "put file size far right of timing"
    if (detail) detail.textContent = String(o.detail);
    bar.append(fill); meta.append(count, time, ...(detail ? [detail] : [])); text.append(h, stage, meta, bar); card.append(spin, text, act);
    parts = { stage, count, bar, fill, stop, time, hint, hide: hideBtn, act };
    escEntry = { card, canNow: () => !done && !ctl.signal.aborted && !stop.hidden && !stop.disabled, stopNow };
    escDoc = doc; escAdd(doc, escEntry);
    // Owner 2026-12-14 ("is this '2 seconds so far'??? ... use '00:00.0 so far'"): a running clock, minutes:seconds.tenths. The words stay the shell's
    // "{s} s so far" in every language; its short unit after the number (s, с, …) is dropped, the clock says it. Lab tree: the string itself changes with a release.
    const showTime = () => {
      if (hidden) { background(doc).draw(); return; }
      const c = clock(Date.now() - t0), w = T('shell.busy.time', { s: '\u0001' });
      time.textContent = w.includes('\u0001') ? w.replace(/\u0001(\s*\S{1,2}(?=\s|$))?/, c) : c;
    };
    showTime(); tick = setInterval(showTime, 100);
    // Owner 2026-12-14 ("still not seeing the animation"): where the browser leaves the CSS stripes still (they moved in every browser we
    // tested), the card moves them itself: after half a second, a pole animation that has not advanced hands over to a frame loop that sets
    // --pole-x in the same rhythm (app-shell.css .shell-busy-bar.js-pole).
    const win = doc.defaultView;
    win.setTimeout(() => {
      if (done || !parts || !card.isConnected) return;
      const fill = parts.fill, anim = typeof fill.getAnimations === 'function' ? fill.getAnimations({ subtree: true }).find((a) => (a.animationName === 'shell-busy-burst' || a.animationName === 'shell-busy-pole')) : null;
      const t1 = anim ? Number(anim.currentTime) : NaN;
      win.setTimeout(() => {
        if (done || !parts || !card.isConnected) return;
        const moving = anim && anim.playState === 'running' && Number(anim.currentTime) > t1;
        if (moving) return;
        parts.bar.classList.add('js-pole');
        const rem = parseFloat(win.getComputedStyle(doc.documentElement).fontSize) || 16, start = win.performance.now();
        const cs = win.getComputedStyle(parts.fill), len = (v, d) => { v = String(v || '').trim(); return v.endsWith('rem') ? parseFloat(v) * rem : v.endsWith('px') ? parseFloat(v) : d; };
        const sec = (v, d) => { v = String(v || '').trim(); return v.endsWith('ms') ? parseFloat(v) / 1000 : v.endsWith('s') ? parseFloat(v) : d; };
        const w = len(cs.getPropertyValue('--pole-w'), rem);   // the same stripe and rhythm as the CSS (shell-busy-burst: 3, 13, 3, 20 stripes a second over 9.5 s)
        const pos = (ms) => { const t = (ms % 9500) / 1000; return t < 2 ? t * 3 : t < 3 ? 6 + (t - 2) * 13 : t < 4.5 ? 19 + (t - 3) * 3 : 23.5 + (t - 4.5) * 20.1; };
        const step = (now) => { if (done || !parts) return; parts.fill.style.setProperty('--pole-x', (pos(now - start) % 1) * w + 'px'); win.requestAnimationFrame(step); };
        win.requestAnimationFrame(step);
      }, 250);
    }, 500);
    draw();
    stackIn(doc, o.parent).append(card);
  };
  const close = () => {
    done = true;
    if (tick) clearInterval(tick);
    if (escEntry) escRemove(escDoc, escEntry);
    if (hidden) { background(doc).remove(hidden); }
    if (card) { const s = card.parentElement; card.remove(); if (s && !s.children.length) s.remove(); }
  };
  const job = {
    signal: ctl.signal,
    get stopped() { return ctl.signal.aborted; },
    stage(text) { state.stage = text == null ? '' : String(text); draw(); return job; },
    count(text) { state.count = text == null ? '' : String(text); draw(); return job; },
    progress(f) { state.f = f == null || !Number.isFinite(+f) ? null : +f; draw(); return job; },
    canStop(on) { state.canStop = on !== false; draw(); return job; },
    /** Offer Hide (the work now runs off the page), or take it back: a hidden card comes back. */
    canHide(on) { state.canHide = on !== false; draw(); return job; },
    /** Open the card now (before delayMs), e.g. just before work that holds the page. */
    show() { open(); return job; },
  };
  if (o.sound !== false && soundSettings().on) wakeAudio();
  const delay = Math.max(0, Number.isFinite(+o.delayMs) ? +o.delayMs : 300);
  const timer = delay === 0 ? (open(), null) : setTimeout(open, delay);
  const logged = jobLog(title);   // MW.1481: Help > Activity log
  let p;
  try { p = Promise.resolve(work(job)); } catch (e) { p = Promise.reject(e); }
  const end = (outcome, why) => {
    if (timer) clearTimeout(timer);
    const wasHidden = !!hidden;
    close();
    if (wasHidden) {
      const kind = ctl.signal.aborted ? 'stopped' : outcome === 'done' ? 'done' : 'failed';
      const vars = { title, why };
      background(doc).note(kind, (kind === 'done' ? T('shell.busy.done', vars) : kind === 'stopped' ? T('shell.busy.stopped', vars) : T('shell.busy.failed', vars)).trim());
    }
    try {
      const kind = soundFor(ctl.signal.aborted ? 'stopped' : outcome, Date.now() - t0, soundSettings(), o);
      if (kind) playTone(kind);
    } catch { /* the tone never changes what the job gives back */ }
  };
  return p.then((v) => { logged(ctl.signal.aborted ? 'stopped' : 'done'); end('done'); return v; }, (e) => { logged(ctl.signal.aborted ? 'stopped' : 'thrown', e); end('thrown', String((e && e.message) || e || '')); throw e; });
}

/** Wait until the browser has drawn (so a card opened just now shows before work that holds the page). */
export const painted = () => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => requestAnimationFrame(() => r())) : setTimeout(r, 0)));

export default busy;
