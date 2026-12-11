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
 *   opts.parent    where the card stack goes (default: document.body; the stack is fixed in the middle of the window, a third of the way down)
 *   opts.doc       the document (default: document)
 *   opts.sound     false = no tone when this job ends (for jobs that already tell the person some other way)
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
const FALLBACK = { 'shell.busy.stop': 'Stop', 'shell.busy.stopping': 'Stopping…', 'shell.busy.time': '{s} s so far', 'shell.busy.esc': 'Esc' };   // a page without shell strings (tests)
const STACK_ID = 'shell-busy-stack';

// Esc (MW.489): while a card is up, Esc does what its Stop button does. One capture listener per document, added with the
// first card and removed with the last; the newest card whose Stop is available takes the key. A card not yet shown is not in the list.
const shown = new Map();   // doc → [{ card, stopNow() → true if it stopped something }]
function escTarget(card, t) {
  if (!t || !t.closest || card.contains(t)) return true;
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
export function busy(opts, work) {
  const o = opts || {};
  if (typeof work !== 'function') throw new Error('busy: work must be a function');
  const title = String(o.title || '').trim();
  if (!title) throw new Error('busy: title');
  const doc = o.doc || (typeof document !== 'undefined' ? document : null);
  const ctl = new AbortController();
  const state = { stage: '', count: '', f: null, canStop: o.stop !== false };
  let escEntry = null, escDoc = null, card = null, parts = null, tick = null, opened = false, done = false;
  const t0 = Date.now();

  const draw = () => {
    if (!parts) return;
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
    const stopNow = () => { if (ctl.signal.aborted) return false; ctl.abort(); stop.disabled = true; stop.textContent = T('shell.busy.stopping'); hint.hidden = true; return true; };   // the button and Esc do this one thing
    stop.addEventListener('click', stopNow);
    const act = mk('span', 'shell-busy-act');
    const hint = mk('kbd', 'shell-busy-esc', { 'aria-hidden': 'true' }); hint.textContent = T('shell.busy.esc');
    act.append(stop, hint);
    bar.append(fill); meta.append(count, time); text.append(h, stage, meta, bar); card.append(spin, text, act);
    parts = { stage, count, bar, fill, stop, time, hint };
    escEntry = { card, canNow: () => !done && !ctl.signal.aborted && !stop.hidden && !stop.disabled, stopNow };
    escDoc = doc; escAdd(doc, escEntry);
    const showTime = () => { time.textContent = T('shell.busy.time', { s: Math.floor((Date.now() - t0) / 1000) }); };
    showTime(); tick = setInterval(showTime, 1000);
    draw();
    stackIn(doc, o.parent).append(card);
  };
  const close = () => {
    done = true;
    if (tick) clearInterval(tick);
    if (escEntry) escRemove(escDoc, escEntry);
    if (card) { const s = card.parentElement; card.remove(); if (s && !s.children.length) s.remove(); }
  };
  const job = {
    signal: ctl.signal,
    get stopped() { return ctl.signal.aborted; },
    stage(text) { state.stage = text == null ? '' : String(text); draw(); return job; },
    count(text) { state.count = text == null ? '' : String(text); draw(); return job; },
    progress(f) { state.f = f == null || !Number.isFinite(+f) ? null : +f; draw(); return job; },
    canStop(on) { state.canStop = on !== false; draw(); return job; },
    /** Open the card now (before delayMs), e.g. just before work that holds the page. */
    show() { open(); return job; },
  };
  if (o.sound !== false && soundSettings().on) wakeAudio();
  const delay = Math.max(0, Number.isFinite(+o.delayMs) ? +o.delayMs : 300);
  const timer = delay === 0 ? (open(), null) : setTimeout(open, delay);
  let p;
  try { p = Promise.resolve(work(job)); } catch (e) { p = Promise.reject(e); }
  const end = (outcome) => {
    if (timer) clearTimeout(timer);
    close();
    try {
      const kind = soundFor(ctl.signal.aborted ? 'stopped' : outcome, Date.now() - t0, soundSettings(), o);
      if (kind) playTone(kind);
    } catch { /* the tone never changes what the job gives back */ }
  };
  return p.then((v) => { end('done'); return v; }, (e) => { end('thrown'); throw e; });
}

/** Wait until the browser has drawn (so a card opened just now shows before work that holds the page). */
export const painted = () => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => requestAnimationFrame(() => r())) : setTimeout(r, 0)));

export default busy;
