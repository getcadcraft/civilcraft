/* SPDX-License-Identifier: Apache-2.0 */
/**
 * safe-gfx.js (lib/safegfx; canonical, copied into apps by tools/safegfx/sync.mjs — edit HERE): safe graphics, a plain start for a computer
 * whose graphics driver draws the 3D view black, flickering or not at all. MW.1058 made it for BimCraft; MW.1278 gave it a storage key per app
 * and the unfinished-start rule. The logic takes what it reads as arguments, so Node tests run it; the small page pieces take their document.
 *
 *   readSwitch({ search, stored }) → { on, source: 'address' | 'stored' | 'off', forcedOff }
 *       on when the address has `safe-graphics` (bare or =1), or the stored value is exactly '1'. `safe-graphics=0` forces it off for this load.
 *   safeParams(params) → context attributes with antialias off and powerPreference 'default'; never failIfMajorPerformanceCaveat (a view drawn
 *       by software must still start). stencil and preserveDrawingBuffer stay as they were (cut faces and pictures of a view need them).
 *   createSafeGfx({ key, search, storage, target, autoStart }) → one app's switch:
 *       safe()           what this load decided, fixed at load: readSwitch's answer, or source 'unfinished' (below)
 *       contextParams(p) safeParams(p) when on, p as it is when off
 *       storedOn(), setStored(on)
 *       begin()          call just before a 3D renderer is made: leaves a mark under key + '.starting'
 *       drawn()          call after its first drawn frame (or when the start failed with a message): the mark goes
 *       noteLoss(), lostCount()
 *
 * MW.1785: LIGHT GRAPHICS, a speed choice beside the steps (not a step: the step-down order is as it was). createSafeGfx({ light: '<app>.
 *   lightGraphics' }) adds light() (on for this load; safe graphics and the processor win), lightStored(), setLight(on), offered(), setOffered();
 *   settingsSwitch lists it between the normal choices and safe graphics; watchLightOffer offers it once when the chip is a modest one or
 *   frames stay slow while the view is turned or walked (slowFrames). An app that passes no `light` key shows nothing new.
 *
 * MW.1618: THE STEPS, top to bottom: 'webgpu' (only an app that passes it), 'webgl2', 'safe' (safe graphics), 'cpu' (cpu-view.js, no graphics
 * card). createSafeGfx({ steps }) also gives: step(), renderer(params, make), refused(), reset(), choice(), setChoice(step | 'auto').
 *   (a) a start mark found at load (the last start never finished: the tab hung or died; a page closed or left in the ordinary way takes its
 *       mark with it) → the step below the marked one, stored;  (b) the interface refused when asked for → down within the same load until one
 *       starts;  (c) a first frame drawn → that step is stored for the next starts;  (d) the drawing lost twice in one session → the next start
 *       one step down;  (e) below 'cpu' there is nothing: the app's own message shows.
 *   Address: graphics=webgpu|webgl2|safe|cpu forces a step for one load, graphics=auto clears what is stored; safe-graphics means 'safe'.
 *   Stored: key (the Settings choice; '1' is the older safe switch), key + '.step' and '.why' (what this computer settled on), key + '.starting'.
 */
import { createCpuView } from './cpu-view.js';
export const PARAM = 'safe-graphics';
export const PIXEL_RATIO = 1;
export const STEPS = ['webgpu', 'webgl2', 'safe', 'cpu'];
export const DEFAULT_STEPS = ['webgl2', 'safe', 'cpu'];

export function readSwitch({ search = '', stored = null } = {}) {
  let word = null;
  try { const p = new URLSearchParams(String(search || '')); if (p.has(PARAM)) word = String(p.get(PARAM)); } catch { word = null; }
  if (word === '' || word === '1') return { on: true, source: 'address', forcedOff: false };
  if (word === '0') return { on: false, source: 'off', forcedOff: true };
  if (stored === '1') return { on: true, source: 'stored', forcedOff: false };
  return { on: false, source: 'off', forcedOff: false };
}

export function safeParams(params = {}) {
  const o = { ...(params && typeof params === 'object' ? params : {}), antialias: false, powerPreference: 'default' };
  delete o.failIfMajorPerformanceCaveat;
  return o;
}

export function readStored(storage, key) { try { return storage ? storage.getItem(key) : null; } catch { return null; } }
/** Keep (or clear) the choice; false when the browser refuses storage. */
export function storeSwitch(storage, on, key) {
  try { if (!storage) return false; if (on) storage.setItem(key, '1'); else storage.removeItem(key); return true; } catch { return false; }
}
/** The address with the graphics words taken out (a reload that must not override the stored choice). */
export function withoutWord(href) {
  try { const u = new URL(href); u.searchParams.delete(PARAM); u.searchParams.delete('graphics'); return u.href; } catch { return String(href || ''); }
}

const env = typeof globalThis !== 'undefined' ? globalThis : {};
const pageStore = () => { try { return env.localStorage || null; } catch { return null; } };

export const SLOW_MS = 50, SLOW_FOR = 3000, SLOW_CAP = 500;
/**
 * MW.1785: whether frames stay slow. frame(ms) takes one frame drawn while the person turned or walked (idle gaps are never given to it);
 * true once the frames over SLOW_MS add up to SLOW_FOR ms of drawing with no quick one between. One stall counts SLOW_CAP at the most.
 */
export function slowFrames({ ms = SLOW_MS, need = SLOW_FOR, cap = SLOW_CAP } = {}) {
  let sum = 0;
  return {
    frame(t) { if (Number.isFinite(t) && t >= 0) sum = t > ms ? sum + Math.min(t, cap) : 0; return sum >= need; },
    slow: () => sum,
    reset() { sum = 0; },
  };
}

export function createSafeGfx({ key, light = null, steps = DEFAULT_STEPS, search = env.location ? env.location.search : '', storage = pageStore(), target = env, autoStart = true } = {}) {
  if (!key) throw new Error('createSafeGfx: a storage key is needed');
  const mark = key + '.starting', stepKey = key + '.step', whyKey = key + '.why';
  const list = STEPS.filter((s) => steps.includes(s)), top = list[0], last = list[list.length - 1];
  const put = (k, v) => { try { if (!storage) return false; if (v == null) storage.removeItem(k); else storage.setItem(k, v); return true; } catch { return false; } };
  const get = (k) => readStored(storage, k);
  /** A step this app has: the one asked for, else the nearest below it. */
  const have = (s) => (list.includes(s) ? s : list.find((x) => STEPS.indexOf(x) > STEPS.indexOf(s)) || last);
  const below = (s) => list[list.indexOf(have(s)) + 1] || null;
  const readChoice = () => { const v = get(key); return v === '1' ? 'safe' : STEPS.includes(v) ? have(v) : 'auto'; };

  let word = null;
  try { word = new URLSearchParams(String(search || '')).get('graphics'); } catch { word = null; }
  if (word === 'auto') for (const k of [key, stepKey, whyKey, mark]) put(k, null);
  const sw = readSwitch({ search, stored: null });
  let now = null;   // { step, source, why, forced }
  const set = (step, source, why, forced = false) => { now = { step, source, why, forced }; };
  if (STEPS.includes(word)) set(have(word), 'address', 'asked', true);
  else if (sw.on) set(have('safe'), 'address', 'asked', true);
  else if (sw.forcedOff) set(top, 'off', '', true);
  const left = autoStart ? get(mark) : null;
  if (left) {
    put(mark, null);
    if (!now) {
      const marked = have(STEPS.includes(left) ? left : top), next = below(marked) || marked;
      put(key, null); put(stepKey, next); put(whyKey, 'unfinished');
      set(next, 'unfinished', 'unfinished');
    }
  }
  if (!now && readChoice() !== 'auto') set(readChoice(), 'stored', 'asked');
  if (!now && STEPS.includes(get(stepKey))) set(have(get(stepKey)), 'stored', get(whyKey) || 'refused');
  if (!now) set(top, 'off', '');

  const refusedSteps = new Set();
  let pending = false, listening = false, lost = 0;
  const lightAtLoad = !!light && get(light) === '1';
  const clearMark = () => { if (!pending) return; pending = false; put(mark, null); };
  const plain = () => now.step === 'safe' || now.step === 'cpu';
  const view = () => ({ on: plain(), source: now.source, forcedOff: sw.forcedOff, step: now.step, why: now.why });

  const api = {
    key, steps: list, top,
    step: () => now.step,
    safe: view,
    contextParams: (params) => (plain() ? safeParams(params) : api.light() ? { ...params, antialias: false } : params),
    hasLight: !!light,
    light: () => lightAtLoad && !plain(),
    lightStored: () => !!light && get(light) === '1',
    setLight: (on) => !!light && put(light, on ? '1' : null),
    offered: () => !!light && get(light + '.offered') === '1',
    setOffered: () => !!light && put(light + '.offered', '1'),
    storedStep: () => (STEPS.includes(get(stepKey)) ? have(get(stepKey)) : top),
    choice: readChoice,
    /** Settings > Drawn with: 'auto' (for this computer) or a step; false when the browser refuses storage. */
    setChoice: (s) => put(key, s === 'auto' ? null : s === 'safe' ? '1' : s),
    storedOn: () => { const c = readChoice(); return c === 'safe' || c === 'cpu'; },
    setStored: (on) => put(key, on ? '1' : null),
    /** Try full graphics again: nothing kept, the next start begins at the top. */
    reset() { let ok = true; for (const k of [key, stepKey, whyKey, mark]) ok = put(k, null) && ok; pending = false; return ok; },
    begin() {
      if (!autoStart) return;
      pending = put(mark, now.step);
      if (!listening && target && typeof target.addEventListener === 'function') { listening = true; target.addEventListener('pagehide', clearMark); }
    },
    drawn() {
      if (!pending) return;
      clearMark();
      if (now.forced || readChoice() !== 'auto') return;
      if (now.step === top) { put(stepKey, null); put(whyKey, null); } else { put(stepKey, now.step); put(whyKey, now.why || 'refused'); }
    },
    /** The interface of the step in use was refused: one step down, within this load; the new step, or null when there is none. */
    refused() {
      const next = below(now.step);
      if (!next) return null;
      refusedSteps.add(now.step);
      set(next, now.source === 'off' ? 'refused' : now.source, 'refused', now.forced);
      if (pending) put(mark, next);
      return next;
    },
    wasRefused: (s) => refusedSteps.has(s),
    /** The renderer for the step in use: `make(params)` makes the app's own three.js one; at 'cpu' ours. Goes down when refused. */
    renderer(params, make, cpu = createCpuView) {
      for (;;) {
        if (now.step === 'cpu') return cpu({ canvas: params.canvas, alpha: !!params.alpha });
        try { return make(api.contextParams(params)); } catch (e) {
          const from = now.step, to = api.refused();
          if (!to) throw e;
          logLine('The 3D view did not start at ' + stepName(from) + ' (' + String((e && e.message) || e).slice(0, 120) + '): trying ' + stepName(to), 'warn');
        }
      }
    },
    noteLoss() {
      if (++lost === 2) { const next = below(now.step); if (next && !now.forced) { put(key, null); put(stepKey, next); put(whyKey, 'lost'); } }
      return lost;
    },
    lostCount: () => lost,
  };
  return api;
}

// ---------------------------------------------------------------- the page pieces (words: the shell's language files, else the English here)
export const WORDS = {
  'shell.safegfx.on': 'Safe graphics is on',
  'shell.safegfx.on.cpu': 'Drawn by the processor',
  'shell.safegfx.on.other': 'Drawn with WebGL 2',
  'shell.safegfx.again': 'Try full graphics again',
  'shell.safegfx.why.unfinished': 'The 3D view did not finish starting last time, so it started one step down.',
  'shell.safegfx.why.refused': 'This computer or browser refused the faster way of drawing.',
  'shell.safegfx.why.lost': 'The 3D drawing was lost twice last time, so it started one step down.',
  'shell.safegfx.cpu.leaves': 'No textures, shadows or effects.',
  'shell.safegfx.start': 'Start with safe graphics',
  'shell.safegfx.lost': 'The 3D drawing was lost twice.',
  'shell.safegfx.reload': 'Reload one step down',
  'shell.safegfx.nostore': 'This browser did not keep the choice. Add ?safe-graphics to the address instead.',
  'shell.safegfx.set.title': '3D graphics',
  'shell.safegfx.set.label': 'Drawn with',
  'shell.safegfx.set.auto': 'For this computer',
  'shell.safegfx.set.none': 'not available in this browser',
  'shell.safegfx.set.hint': 'If the 3D view stays black, flickers or does not start, choose a step further down. Safe graphics turns off smoothed edges, shadows and sharp high-density drawing. The processor needs no graphics card and draws no textures, shadows or effects.',
  'shell.safegfx.set.reload': 'Takes effect when the page is loaded again.',
  'shell.safegfx.step.webgpu': 'WebGPU',
  'shell.safegfx.step.webgl2': 'Graphics card (full)',
  'shell.safegfx.step.safe': 'Safe graphics (plainest settings)',
  'shell.safegfx.step.cpu': 'Processor (no graphics card)',
  'shell.safegfx.set.light': 'Light graphics',
  'shell.safegfx.set.light.hint': 'Light graphics is for speed: it turns off smoothed edges, shadows and sharp high-density drawing, and draws plain surfaces. Looks, moods and the render stay. Safe graphics is for trouble with the 3D view.',
  'shell.safegfx.set.restart': 'The 3D view starts again to use this.',
  'shell.safegfx.set.restart.unsaved': 'The 3D view starts again to use this, and the open file closes. Save your work first, then start it again.',
  'shell.safegfx.set.restart.now': 'Start again now',
  'shell.safegfx.offer.slow': 'The 3D view is slow on this computer.',
  'shell.safegfx.offer.chip': 'This computer has a modest graphics chip.',
  'shell.safegfx.offer.use': 'Use Light graphics',
  'shell.safegfx.offer.dismiss': 'Dismiss',
  'shell.safegfx.needs': 'This needs the graphics card. Choose another step in Settings, Drawn with.',
};
export function word(key) {
  let s = env.ccShellT ? env.ccShellT(key) : null;
  return s && s !== key ? s : WORDS[key] || key;
}
const mk = (doc, tag, attrs = {}, ...kids) => {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'text') n.textContent = v; else n.setAttribute(k, v); }
  n.append(...kids.filter(Boolean));
  return n;
};
export const stepName = (step) => word('shell.safegfx.step.' + step);
const reload = () => { try { env.location.replace(withoutWord(env.location.href)); } catch { env.location.reload(); } };

const WHY_LOG = { asked: 'asked for', unfinished: 'unfinished start', refused: 'refused', lost: 'lost' };
const title = (step) => word(step === 'cpu' ? 'shell.safegfx.on.cpu' : step === 'safe' ? 'shell.safegfx.on' : 'shell.safegfx.on.other');
/** A line in the activity log that names the step in use and why, and which plain settings this app's renderer took. */
export function logOn(sg, settings) {
  const s = sg.safe();
  if (s.step === sg.top) return;
  logLine(title(s.step) + ' (' + (WHY_LOG[s.why] || s.source) + ')' + (s.step === 'cpu' ? ': no textures, shadows or effects' : ': ' + settings), 'warn');
}
/** A line for the activity log, also from an app that starts before the log's script has run (it has by DOMContentLoaded). */
export function logLine(text, kind) {
  if (env.ccAboutLog) env.ccAboutLog.note(text, kind);
  else env.document?.addEventListener('DOMContentLoaded', () => env.ccAboutLog?.note(text, kind), { once: true });
}

/** Controls of tools that draw with the graphics card itself (render, live view, several views at once, red and cyan, headset). */
export const CARD_TOOLS = '[data-export="render"], [data-export="live"], [data-export="live-window"], [data-export="four-views"], [data-stereo], [data-render-open], [data-live-open], [data-xr-open]';
function guardTools(doc, sg, chip) {
  doc.addEventListener('click', (e) => {
    if (sg.step() !== 'cpu' || !e.target?.closest?.(CARD_TOOLS)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    let line = chip.querySelector('[data-safe-needs]');
    if (!line) { line = mk(doc, 'span', { role: 'alert', 'data-safe-needs': '' }); chip.append(line); }
    line.textContent = word('shell.safegfx.needs');
    logLine(word('shell.safegfx.needs'), 'warn');
  }, true);
}

/** The note on the 3D view while a step below the top is in use: the step, why it came by itself, and Try full graphics again. */
export function showChip(host, sg) {
  if (!host || sg.safe().step === sg.top || host.querySelector(':scope > [data-safe-chip]')) return null;
  const doc = host.ownerDocument, s = sg.safe();
  const off = mk(doc, 'button', { type: 'button', class: 'btn-line btn-xs-cc', 'data-safe-off': '', text: word('shell.safegfx.again') });
  off.addEventListener('click', () => { sg.reset(); reload(); });
  const chip = mk(doc, 'div', { class: 'cc-safe-chip', role: 'status', 'data-safe-chip': '', 'data-safe-step': s.step }, mk(doc, 'strong', { text: title(s.step) }),
    s.why && s.why !== 'asked' ? mk(doc, 'span', { 'data-safe-why': '', text: word('shell.safegfx.why.' + s.why) }) : null,
    s.step === 'cpu' ? mk(doc, 'span', { text: word('shell.safegfx.cpu.leaves') }) : null, off);
  chip.addEventListener('pointerdown', (e) => e.stopPropagation());
  host.append(chip);
  if (s.step === 'cpu') guardTools(doc, sg, chip);
  return chip;
}

/** The button beside a "3D will not start" message; nothing when safe graphics is already on (it did not help). */
export function offerButton(doc, sg, onRefused) {
  if (sg.safe().on) return null;
  const b = mk(doc, 'button', { type: 'button', class: 'btn-line btn-xs-cc', 'data-safe-start': '', text: word('shell.safegfx.start') });
  b.addEventListener('click', () => { if (!sg.setStored(true)) { if (onRefused) onRefused(word('shell.safegfx.nostore')); return; } reload(); });
  return b;
}

/** A 3D canvas whose drawing surface is lost a second time: a note in `host`; the next start is one step down. */
export function watchLoss(host, canvas, sg, count = true) {   // count: false where the app's own listener already calls noteLoss
  if (!host || !canvas) return;
  canvas.addEventListener('webglcontextlost', () => {
    if ((count ? sg.noteLoss() : sg.lostCount()) !== 2 || sg.safe().step === sg.steps.at(-1)) return;
    const doc = host.ownerDocument, words = mk(doc, 'span', { text: word('shell.safegfx.lost') });
    env.ccAboutLog?.note(word('shell.safegfx.lost'), 'error');
    const again = mk(doc, 'button', { type: 'button', class: 'btn-line btn-xs-cc', 'data-safe-start': '', text: word('shell.safegfx.reload') });
    again.addEventListener('click', reload);
    host.append(mk(doc, 'div', { class: 'cc-safe-chip', role: 'alert', 'data-safe-lost': '' }, words, again));
  });
}

/** Whether this browser has the interface a step needs. */
function available(sg, step) {
  if (step === 'cpu') return true;
  if (sg.wasRefused(step) || (step !== 'webgpu' && (sg.wasRefused('webgl2') || sg.wasRefused('safe')))) return false;
  return step === 'webgpu' ? !!env.navigator?.gpu : typeof env.WebGL2RenderingContext === 'function';
}

/**
 * MW.1785: whether a reload loses nothing: the app's own leave-the-page guard is asked (it holds the event when work is unsaved).
 */
export function nothingUnsaved(win = env) {
  try { const e = new win.Event('beforeunload', { cancelable: true }); win.dispatchEvent(e); return !e.defaultPrevented; } catch { return false; }
}
/** The view starts again: at once when no file is open (sg.holds, set by the app) and nothing is unsaved, else a line in `box` with the button. */
function restart(box, sg) {
  const doc = box.ownerDocument;
  box.textContent = '';
  let holds = false;
  try { holds = !!sg.holds?.(); } catch { holds = true; }
  const clean = !holds && nothingUnsaved();
  const now = mk(doc, 'button', { type: 'button', class: 'btn-line btn-xs-cc', 'data-light-restart': '', text: word('shell.safegfx.set.restart.now') });
  now.addEventListener('click', reload);
  box.append(mk(doc, 'span', { text: word(clean ? 'shell.safegfx.set.restart' : 'shell.safegfx.set.restart.unsaved') }), ' ', now);
  if (clean) setTimeout(reload, 250);
}

/**
 * MW.1785: whether the person is turning, zooming or walking the view now (a button or finger down on the canvas, a wheel or walking key
 * just used or held). Only frames drawn then are timed.
 */
export function inputWatch(canvas, win = env) {
  const doc = canvas.ownerDocument, down = new Set(), keys = new Set();
  let until = 0;
  const WALK = /^(Arrow|Key[WASDQE]$)/, typing = (t) => !!t?.closest?.('input, textarea, select, [contenteditable]');
  const soon = () => { until = win.performance.now() + 400; };
  canvas.addEventListener('pointerdown', (e) => down.add(e.pointerId), true);
  for (const n of ['pointerup', 'pointercancel']) win.addEventListener(n, (e) => { down.delete(e.pointerId); }, true);
  canvas.addEventListener('wheel', soon, { capture: true, passive: true });
  doc.addEventListener('keydown', (e) => { if (WALK.test(e.code) && !typing(e.target)) keys.add(e.code); }, true);
  doc.addEventListener('keyup', (e) => { if (keys.delete(e.code)) soon(); }, true);
  win.addEventListener('blur', () => { down.clear(); keys.clear(); });
  return () => down.size > 0 || keys.size > 0 || win.performance.now() < until;
}

/**
 * MW.1785: the offer of Light graphics, once per computer. `chip()` → the graphics renderer's name; `modest` → the pattern of a modest chip.
 * Returns { frame() } for the view to call just after each draw, or null where there is nothing to offer. A frame's time runs from the draw
 * to the next one the browser gives, so a slow graphics chip shows up too. Tests set globalThis.ccGfxTest = { renderer, frameMs }.
 */
export function watchLightOffer({ sg, host, canvas, chip, modest, win = env }) {
  if (!sg.hasLight || !host || !canvas || sg.safe().on || sg.lightStored() || sg.offered()) return null;
  const doc = host.ownerDocument, timer = slowFrames(), busy = inputWatch(canvas, win);
  let shown = null, waiting = false;
  const show = (why) => {
    if (shown || sg.lightStored() || sg.offered()) return;
    const use = mk(doc, 'button', { type: 'button', class: 'btn-line btn-xs-cc', 'data-light-use': '', text: word('shell.safegfx.offer.use') });
    const no = mk(doc, 'button', { type: 'button', class: 'btn-line btn-xs-cc', 'data-light-dismiss': '', text: word('shell.safegfx.offer.dismiss') });
    const line = mk(doc, 'span', { text: word('shell.safegfx.offer.' + why) });
    shown = mk(doc, 'div', { class: 'cc-safe-chip', role: 'status', 'data-light-offer': why }, line, use, no);
    shown.addEventListener('pointerdown', (e) => e.stopPropagation());
    no.addEventListener('click', () => { sg.setOffered(); shown.remove(); });
    use.addEventListener('click', () => {
      sg.setOffered();
      if (!sg.setLight(true)) { line.textContent = word('shell.safegfx.nostore'); return; }
      sg.setChoice('auto');
      restart(shown, sg);
    });
    host.append(shown);
    logLine(word('shell.safegfx.offer.' + why), 'info');
  };
  let name = '';
  try { name = String(win.ccGfxTest?.renderer ?? chip?.() ?? ''); } catch { name = ''; }
  if (modest && name && modest.test(name)) show('chip');
  return {
    frame() {
      if (shown || waiting || !busy() || doc.visibilityState === 'hidden') return;
      waiting = true;
      const t0 = win.performance.now();
      win.requestAnimationFrame(() => {
        waiting = false;
        if (timer.frame(win.ccGfxTest?.frameMs ?? win.performance.now() - t0)) show('slow');
      });
    },
  };
}
/** The renderer's name as the drawing context gives it ('' when it gives none). */
export function rendererName(renderer) {
  try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { return ''; }
}

/** Drawn with, in the app's Settings dialog. */
export function settingsSwitch(dlg, sg, near) {   // near: a selector inside the app's own settings; the choice joins that section group
  if (!dlg || dlg.querySelector('[data-safe-set]')) return null;
  const doc = dlg.ownerDocument;
  const sel = mk(doc, 'select', { name: 'ccSafeGraphics3d', 'data-safe-choice': '' });
  // MW.1785: Light graphics shows as the choice while it is kept and safe graphics or the processor is not asked for
  const chosen = () => { const c = sg.choice(); return c !== 'safe' && c !== 'cpu' && sg.lightStored?.() ? 'light' : c; };
  const fill = () => {
    sel.textContent = '';
    sel.append(mk(doc, 'option', { value: 'auto', text: word('shell.safegfx.set.auto') + ': ' + stepName(sg.storedStep()) }));
    for (const s of sg.steps) {
      const ok = available(sg, s), o = mk(doc, 'option', { value: s, text: stepName(s) + (ok ? '' : ' (' + word('shell.safegfx.set.none') + ')') });
      o.disabled = !ok; sel.append(o);
    }
    if (sg.hasLight) sel.insertBefore(mk(doc, 'option', { value: 'light', text: word('shell.safegfx.set.light') }), sel.querySelector('option[value="safe"]'));
    sel.value = chosen();
  };
  const later = mk(doc, 'p', { class: 'shell-hint-text', 'data-safe-reload': '', text: word('shell.safegfx.set.reload') });
  later.hidden = true;
  const fs = mk(doc, 'fieldset', { class: 'shell-set', 'data-safe-set': '' }, mk(doc, 'legend', { text: word('shell.safegfx.set.title') }),
    mk(doc, 'label', {}, mk(doc, 'span', { text: word('shell.safegfx.set.label') }), ' ', sel),
    mk(doc, 'p', { class: 'shell-hint-text', text: word('shell.safegfx.set.hint') }),
    sg.hasLight ? mk(doc, 'p', { class: 'shell-hint-text', 'data-light-hint': '', text: word('shell.safegfx.set.light.hint') }) : null, later);
  fill();
  sel.addEventListener('change', (e) => {
    e.stopPropagation();
    const want = sel.value, isLight = want === 'light';
    // Light over a computer that had stepped down to safe graphics by itself: the card's full choice, or Light would not show
    const choice = isLight ? (['safe', 'cpu'].includes(sg.storedStep()) ? sg.top : 'auto') : want;
    const ok = sg.setChoice(choice) && (!sg.hasLight || sg.setLight(isLight));
    if (!ok) sel.value = chosen();
    const nextStep = choice === 'auto' ? sg.storedStep() : choice, nextLight = isLight && !['safe', 'cpu'].includes(nextStep);
    if (ok && sg.hasLight && nextLight !== sg.light()) { later.hidden = false; restart(later, sg); return; }
    later.textContent = word(ok ? 'shell.safegfx.set.reload' : 'shell.safegfx.nostore');
    later.hidden = ok && (sg.choice() === 'auto' ? sg.storedStep() : sg.choice()) === sg.step();
  });
  // the Settings window shows fieldsets by section: stand after the app's own 3D or view settings and take their group
  const same = [...dlg.querySelectorAll('fieldset[data-sec-group="view"]')];
  const anchor = (near && dlg.querySelector(near)?.closest('fieldset')) || same[same.length - 1] || dlg.querySelector('fieldset');
  if (anchor) { const g = anchor.getAttribute('data-sec-group'); if (g) fs.setAttribute('data-sec-group', g); anchor.after(fs); } else dlg.append(fs);
  // another tab or the note's own button may have changed it
  new (doc.defaultView.MutationObserver)(fill).observe(dlg, { attributes: true, attributeFilter: ['open'] });
  return fs;
}
