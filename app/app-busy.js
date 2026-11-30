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
 *     job.canStop(false);                           // hide Stop while a step cannot be stopped
 *     return result;
 *   });
 *
 * busy(opts, work) → work(job)'s own promise: its value, or what it throws (Stop does not throw by itself: the work decides).
 *   opts.title     the card's heading (required)
 *   opts.delayMs   the card opens only if the work is still running after this long (default 300), so quick work never flashes
 *   opts.stop      false = no Stop button at all (default true)
 *   opts.parent    where the card stack goes (default: document.body; the stack is fixed in the middle of the window, a third of the way down)
 *   opts.doc       the document (default: document)
 * Several at once stack, newest last. The card is a role="status" region; the bar a role="progressbar". The ring and the moving
 * stripe are transform / opacity animations, which the browser runs off the page's thread, so they keep moving while the page is busy.
 * Without a DOM (Node tests) the work runs with a job whose calls do nothing.
 */

const T = (k, v) => (typeof window !== 'undefined' && window.ccShellT ? window.ccShellT(k, v) : FALLBACK[k] ? FALLBACK[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)) : k);
const FALLBACK = { 'shell.busy.stop': 'Stop', 'shell.busy.stopping': 'Stopping…', 'shell.busy.time': '{s} s so far' };   // a page without shell strings (tests)
const STACK_ID = 'shell-busy-stack';

function stackIn(doc, parent) {
  let s = doc.getElementById(STACK_ID);
  if (!s) {
    s = doc.createElement('div');
    s.id = STACK_ID; s.className = 'shell-busy-stack';
    (parent || doc.body).append(s);
  }
  return s;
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
  let card = null, parts = null, tick = null, opened = false, done = false;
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
    stop.addEventListener('click', () => { if (ctl.signal.aborted) return; ctl.abort(); stop.disabled = true; stop.textContent = T('shell.busy.stopping'); });
    bar.append(fill); meta.append(count, time); text.append(h, stage, meta, bar); card.append(spin, text, stop);
    parts = { stage, count, bar, fill, stop, time };
    const showTime = () => { time.textContent = T('shell.busy.time', { s: Math.floor((Date.now() - t0) / 1000) }); };
    showTime(); tick = setInterval(showTime, 1000);
    draw();
    stackIn(doc, o.parent).append(card);
  };
  const close = () => {
    done = true;
    if (tick) clearInterval(tick);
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
  const delay = Math.max(0, Number.isFinite(+o.delayMs) ? +o.delayMs : 300);
  const timer = delay === 0 ? (open(), null) : setTimeout(open, delay);
  let p;
  try { p = Promise.resolve(work(job)); } catch (e) { p = Promise.reject(e); }
  return p.finally(() => { if (timer) clearTimeout(timer); close(); });
}

/** Wait until the browser has drawn (so a card opened just now shows before work that holds the page). */
export const painted = () => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => requestAnimationFrame(() => r())) : setTimeout(r, 0)));

export default busy;
