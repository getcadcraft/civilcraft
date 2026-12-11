/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cue.js — the one on-screen cue while the conversion engine works (CVT.1 / CVT.2; owner 2026-12-07: "provide visual cue that it is having
 * to adjust reading capabilities for accuracy so the extended time isn't misunderstood"). The same panel in every app that uses the engine:
 * what is happening and why it can take a while, the step now running (only steps that really happen, MB while a module downloads), the
 * time so far, and Cancel while a worker is doing the work. It sits at the top of the drawing area and does not cover it; screen readers
 * hear it politely (once at the start, then each new step, never every MB or second).
 *
 *   const cue = openCue({ t, kind: 'open' | 'export' | 'tekla', module: 'creo' });
 *   toStep(file, { onProgress: cue.progress, signal: cue.signal });
 *   await cue.paint();     // before work that holds the page, so the step is on screen
 *   cue.close();           // on success and on failure
 *
 * The words are the app's (lang/en.json `convert.cue.*`, the same in every app); the colors are the site's tokens, so light and dark follow.
 */
import { engineClient, labelOf } from './host.js';

const CSS = `
.cc-cvt-stack { position: absolute; z-index: 30; left: 0; right: 0; top: calc(var(--ws-st, 0px) + var(--ws-vt, 0px) + var(--bc-tb-h, 0px) + .75rem);
  display: flex; flex-direction: column; align-items: center; gap: .5rem; padding: 0 .75rem; pointer-events: none; }
body > .cc-cvt-stack { position: fixed; }
.cc-cvt-cue { box-sizing: border-box; width: min(26rem, 100%); padding: .65rem .85rem; pointer-events: auto; text-align: start; font-size: .8125rem;
  line-height: 1.4; font-weight: 400; color: var(--ink); background: var(--sheet-2); border: var(--pen-2) solid var(--ink); border-radius: var(--radius);
  box-shadow: 0 .35rem 1rem rgba(0, 0, 0, .18); }
.cc-cvt-cue p { margin: .35rem 0 0; }
.cc-cvt-head { display: flex; align-items: center; gap: .5rem; font-weight: 700; font-size: .875rem; }
.cc-cvt-spin { flex: none; width: .9rem; height: .9rem; border: 2px solid var(--line); border-top-color: var(--action); border-radius: 50%;
  animation: cc-cvt-turn 1s linear infinite; }
.cc-cvt-cue .cc-cvt-step { font-weight: 700; font-variant-numeric: tabular-nums; }
.cc-cvt-foot { display: flex; align-items: center; justify-content: space-between; gap: .5rem; margin-top: .4rem; min-height: 1.9rem; font-variant-numeric: tabular-nums; }
.cc-cvt-cue .cc-cvt-foot button { margin: 0; min-height: 0; padding: .2rem .7rem; font-size: .8125rem; line-height: 1.3; }
.cc-cvt-live { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@keyframes cc-cvt-turn { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .cc-cvt-spin { animation: none; } }
`;

let styled = false, live = null;

function style() {
  if (styled) return;
  styled = true;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/** One polite live region for the page, there before anything is written into it. */
function say(text) {
  if (!live) {
    live = document.createElement('div');
    live.className = 'cc-cvt-live';
    live.setAttribute('role', 'status');
    live.dataset.convertLive = '';
    document.body.append(live);
  }
  setTimeout(() => { live.textContent = text; }, 60);
}

const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };
const mb = (n) => (n / 1e6).toFixed(1);
const short = (module) => labelOf(module).replace(/ \(.*\)$/, '');   // "STEP (AP203, ...)" is "STEP" here
const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

/**
 * @param {{t: Function, kind?: 'open'|'export'|'tekla', module?: string, name?: string, why?: string, onCancel?: Function|null, host?: Element}} o
 *   onCancel: what really stops the work. Left out for open / export, it is the engine's worker (no Cancel where there is no worker).
 */
export function openCue({ t, kind = 'open', module = '', name = '', why: reason = '', onCancel, host } = {}) {
  style();
  const abort = new AbortController();
  const stopper = onCancel !== undefined ? onCancel : (engineClient().cancel ? () => engineClient().cancel() : null);
  const target = module;
  let reader = name || (module ? short(module) : '');
  const title = () => (kind === 'export' ? t('convert.cue.title_export', { name: reader }) : kind === 'tekla' ? t('convert.cue.title_tekla') : t('convert.cue.title_open', { name: reader }));
  const why = reason || (kind === 'export' ? t('convert.cue.why_export') : kind === 'tekla' ? t('convert.cue.why_tekla') : t('convert.cue.why_open'));

  const at = host || document.querySelector('.pc-stage, .mc-stage, .bc-stage') || document.body;
  let stack = at.querySelector(':scope > .cc-cvt-stack');
  if (!stack) { stack = make('div', 'cc-cvt-stack'); at.append(stack); }
  const head = make('span', '', title());
  const spin = make('span', 'cc-cvt-spin');
  spin.setAttribute('aria-hidden', 'true');
  const line = make('p', 'cc-cvt-step');
  line.dataset.convertStep = '';
  const time = make('span');
  time.dataset.convertTime = '';
  const button = make('button', 'btn-line btn-sm-cc', t('convert.cue.cancel'));
  button.type = 'button';
  button.dataset.convertCancel = '';
  button.hidden = !stopper;
  const h = make('div', 'cc-cvt-head');
  h.append(spin, head);
  const foot = make('div', 'cc-cvt-foot');
  foot.append(time, button);
  const card = make('section', 'cc-cvt-cue');
  card.dataset.convertCue = kind;
  card.setAttribute('aria-label', title());
  card.append(h, make('p', '', why), line, foot);
  stack.append(card);

  const t0 = Date.now();
  const tick = () => { time.textContent = t('convert.cue.elapsed', { time: clock(Math.floor((Date.now() - t0) / 1000)) }); };
  const timer = setInterval(tick, 500);
  tick();

  let step = '', open = true;
  /** `id` names the step for the screen reader: it is told once per step, however often the words (MB, files) change. */
  function show(id, text) {
    if (!open) return;
    line.textContent = text;
    line.dataset.convertStep = id;
    if (id !== step) { step = id; say(text); }
  }
  show('start', t('convert.cue.starting'));
  say(title() + '. ' + why);

  /** Work from here on holds the page or cannot be stopped: Cancel goes away rather than pretend. */
  const noCancel = () => { button.hidden = true; };

  function progress(p) {
    if (!open || !p) return;
    const what = p.phase || p.stage;
    if (p.module && what !== 'write') {
      const n = short(p.module);
      if (p.role !== 'writer' && kind === 'open' && n !== reader && what !== 'convert') { reader = n; head.textContent = title(); card.setAttribute('aria-label', title()); }
    }
    const writer = p.role === 'writer' || (kind === 'export' && p.module === target);
    // a writer is named for what it writes: `name` when an export gives one (IFC is written by the STEP module)
    const wrote = kind === 'export' && name ? name : p.module && short(p.module);
    if (what === 'download') {
      const vars = { name: kind === 'tekla' ? '' : writer ? wrote : short(p.module), got: mb(p.bytes), total: mb(p.total || p.bytes) };
      show('download:' + (p.module || 'tekla'), kind === 'tekla' ? t('convert.cue.download_tekla', vars) : writer ? t('convert.cue.download_writer', vars) : t('convert.cue.download_reader', vars));
    } else if (what === 'compile' || what === 'setup') {
      show('setup:' + (p.module || 'tekla'), kind === 'tekla' ? t('convert.cue.setup_tekla') : writer ? t('convert.cue.setup_writer', { name: wrote }) : t('convert.cue.setup_reader', { name: short(p.module) }));
    } else if (what === 'open') show('reading', t('convert.cue.reading'));
    else if (what === 'measure') show('checking', t('convert.cue.checking'));
    else if (what === 'write') {
      if (kind === 'export') show('writing', t('convert.cue.writing', { name: wrote }));
      else show('building', t('convert.cue.building'));
    } else if (what === 'readback') show('readback', t('convert.cue.readback'));
    else if (what === 'read') show('files', t('convert.cue.files', { done: p.done, total: p.total }));
    else if (what === 'convert' && kind === 'tekla') show('making', t(p.to === 'ifc' ? 'convert.cue.make_ifc' : 'convert.cue.make_step'));
    else if (what === 'convert' || what === 'build') { noCancel(); show('building', t('convert.cue.building')); }
  }

  function close() {
    if (!open) return;
    open = false;
    clearInterval(timer);
    card.remove();
    if (!stack.childElementCount) stack.remove();
  }

  button.addEventListener('click', () => {
    abort.abort();
    stopper && stopper();
    close();
    say(t('convert.cue.stopped'));
  });

  /** Lets the panel be drawn before work that holds the page (a hidden tab draws no frames: the timeout covers it). */
  const paint = () => new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 120); });

  return { progress, close, paint, noCancel, signal: abort.signal, get open() { return open; } };
}
