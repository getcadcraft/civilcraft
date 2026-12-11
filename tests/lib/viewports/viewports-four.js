/* SPDX-License-Identifier: Apache-2.0 */
/**
 * viewports-four.js — the pane code of the Multi-view interface style's four views (0.12 FX.306), for the apps with one 3D canvas:
 * BimCraft, DetailCraft, PartCraft. Canonical file: lib/viewports/viewports-four.js; the copies in each app's dev/ are written by
 * `node tools/copies/sync.mjs viewports-four` and are never edited. Each app's viewports-<app>.js says what is its own and calls this.
 * It imports nothing: three.js is passed in.
 *
 * Four panes in a 2 x 2 grid. ONE is active and is the app's real view: getCanvas() is moved into its quadrant. The other three are plain
 * 2D canvases: the scene is drawn into an off-screen render target through that pane's camera, read back and put on the canvas. They redraw
 * when the view renders (view.onRender, chained), at most five times a second.
 *
 *   createPanes({ THREE, label, stage, getView, getCanvas, t, … })  -> { set, activate, sync, get layout/wanted/views/active, names }
 *     label                      the app's name in the console warning
 *     snap(v)                    the view's camera as data
 *     apply(v, data)             give the view that camera
 *     fitted(v, pane, home)      the data of a Top, Front or Right pane; home = the camera the view had
 *     paneCamera(data, aspect)   a three.js camera to draw a pane with
 *     is3d(v)                    is the 3D view what is on screen?
 *     wrap                       a method of the view that moves the camera itself (the area is one view again before it runs), or null
 *     onBegin(v) / onEnd(v)      when the area splits / is one view again, or nothing
 */
export const PANES = ['top', 'persp', 'front', 'right'];
const GAP = 4, EVERY = 200;

export function createPanes({ THREE, label, stage, getView, getCanvas, t = (k) => k, snap, apply, fitted, paneCamera, is3d, wrap = null, onBegin = null, onEnd = null }) {
  const name = (k) => t('ui.vp.' + k);
  let wanted = 'single', shown = false, view = null, watched = null, hook = null, prevHook = null;
  let active = 1, home = null;
  const saved = new Array(4).fill(null);
  let panes = [], frame = null, labels = [], ro = null, obs = null, obsHidden = null, timer = 0, poll = 0;
  let rt = null, rtW = 0, rtH = 0, last = 0, trail = 0;

  // ---- the drawing area ----
  function area() {
    const cs = getComputedStyle(stage), px = (n) => parseFloat(cs.getPropertyValue(n)) || 0;
    const l = px('--ws-sl'), r = px('--ws-sr'), tp = px('--ws-st') + px('--ws-vt'), b = px('--ws-sb') + px('--ws-vb');
    return { x: l, y: tp, w: Math.max(1, (stage.clientWidth || 1) - l - r), h: Math.max(1, (stage.clientHeight || 1) - tp - b) };
  }
  function rects() {
    const A = area(), w = Math.max(1, Math.floor((A.w - GAP) / 2)), h = Math.max(1, Math.floor((A.h - GAP) / 2));
    return PANES.map((_, i) => ({ x: A.x + (i % 2) * (w + GAP), y: A.y + Math.floor(i / 2) * (h + GAP), w, h }));
  }
  // !important: a layout pins the canvases with !important too (.ws-stage > .ws-fill)
  const place = (n, r) => { n.style.setProperty('inset', 'auto', 'important'); for (const [k, v] of [['left', r.x], ['top', r.y], ['width', r.w], ['height', r.h]]) n.style.setProperty(k, v + 'px', 'important'); };
  const unplace = (n) => { for (const k of ['left', 'top', 'width', 'height', 'right', 'bottom', 'inset']) n.style.removeProperty(k); };

  function layoutAll() {
    if (!shown) return;
    const R = rects(), gl = getCanvas();
    place(gl, R[active]);
    for (const p of panes) place(p.box, R[p.i]);
    place(frame, R[active]);
    labels.forEach((l, i) => { l.style.left = R[i].x + 8 + 'px'; l.style.top = R[i].y + 6 + 'px'; });
  }
  function build() {
    teardown();
    frame = document.createElement('div'); frame.className = 'vp3-frame'; stage.append(frame);
    for (let i = 0; i < 4; i++) { const l = document.createElement('div'); l.className = 'vp3-label'; l.textContent = name(PANES[i]); l.dataset.pane = PANES[i]; stage.append(l); labels.push(l); }
    for (let i = 0; i < 4; i++) {
      const box = document.createElement('div'); box.className = 'vp3-pane'; box.dataset.pane = PANES[i]; box.setAttribute('role', 'button'); box.tabIndex = 0;
      box.setAttribute('aria-label', t('ui.vp.activate', { view: name(PANES[i]) }));
      const canvas = document.createElement('canvas'); box.append(canvas);
      box.addEventListener('pointerdown', (e) => { e.preventDefault(); activate(i); });
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(i); } });
      stage.append(box);
      panes.push({ i, box, canvas, ctx: canvas.getContext('2d') });
    }
    syncActive();
  }
  function teardown() { for (const p of panes) p.box.remove(); for (const l of labels) l.remove(); frame?.remove(); frame = null; panes = []; labels = []; }
  function syncActive() {
    for (const p of panes) p.box.hidden = p.i === active;
    labels.forEach((l, i) => l.classList.toggle('is-active', i === active));
    layoutAll();
  }

  // ---- the three other panes ----
  function paint(p) {
    const w = Math.max(1, Math.round(p.box.clientWidth)), h = Math.max(1, Math.round(p.box.clientHeight)), r = view.renderer;
    if (!rt || rtW !== w || rtH !== h) {
      rt?.dispose(); rtW = w; rtH = h;
      rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthBuffer: true, stencilBuffer: true });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
    }
    if (p.canvas.width !== w || p.canvas.height !== h) { p.canvas.width = w; p.canvas.height = h; }
    const buf = new Uint8Array(w * h * 4), was = r.getRenderTarget();
    r.setRenderTarget(rt); r.render(view.scene, paneCamera(saved[p.i], w / h)); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); r.setRenderTarget(was);
    const img = p.ctx.createImageData(w, h), row = w * 4;
    for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row);   // the target is upside down
    p.ctx.putImageData(img, 0, 0);
  }
  function drawOthers(force) {
    if (!shown || !view) return;
    const now = performance.now();
    if (!force && now - last < EVERY) { if (!trail) trail = setTimeout(() => { trail = 0; drawOthers(true); }, EVERY - (now - last) + 10); return; }
    last = now;
    for (const p of panes) { if (p.i === active || !saved[p.i]) continue; try { paint(p); } catch (e) { console.warn(label + ' views:', e?.message || e); } }
  }

  // ---- begin / end ----
  function begin(v) {
    view = v; home = snap(v); saved[1] = home;
    for (const i of [0, 2, 3]) saved[i] = fitted(v, PANES[i], home);
    active = 1; shown = true;
    stage.classList.add('vp3-four');
    build();
    ro = new ResizeObserver(() => { layoutAll(); view.resize(); }); ro.observe(stage);
    obs = new MutationObserver(layoutAll); obs.observe(stage, { attributes: true, attributeFilter: ['style', 'class'] });
    onBegin?.(v);
    prevHook = v.onRender;
    hook = () => { prevHook?.(); if (shown && view === v) drawOthers(); };
    v.onRender = hook;
    v.resize(); v.render(); setTimeout(() => drawOthers(true), 0);
  }
  /** restore: give the view the camera it had before (a mode change does its own camera, so it passes false). */
  function end(restore = true) {
    if (!shown) return;
    shown = false;
    clearTimeout(trail); trail = 0;
    ro?.disconnect(); ro = null; obs?.disconnect(); obs = null;
    if (view && view.onRender === hook) view.onRender = prevHook;
    if (view) onEnd?.(view);
    teardown();
    stage.classList.remove('vp3-four');
    const gl = getCanvas(); if (gl) unplace(gl);
    rt?.dispose(); rt = null;
    if (restore && view && home && active !== 1) apply(view, home);
    active = 1;
    view?.resize(); view?.render();
  }
  function activate(i) {
    if (!shown || i === active || i < 0 || i > 3) return;
    saved[active] = snap(view);
    active = i; apply(view, saved[i]);
    syncActive(); view.resize(); view.render(); drawOthers(true);
  }

  // the wrapped method changes the camera itself: collapse first (camera back), let it work, then see if the model is on screen again
  function watch(v) {
    if (watched?.v === v) return;
    unwatch();
    const orig = v[wrap];
    v[wrap] = function (...a) { end(true); const r = orig.apply(this, a); sync(); return r; };
    watched = { v, orig };
  }
  function unwatch() { if (watched?.v) delete watched.v[wrap]; watched = null; }

  function sync() {
    if (wanted !== 'four') return;
    const v = getView();
    if (wrap && v && watched?.v !== v) watch(v);
    const want = !!v && is3d(v);
    if (shown && (!want || v !== view)) end(true);
    if (want && !shown) begin(v);
  }
  function set(next) {
    wanted = next === 'four' ? 'four' : 'single';
    if (wanted === 'four') {
      obsHidden ||= new MutationObserver(sync);
      obsHidden.observe(stage, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
      poll ||= setInterval(sync, 500);
      sync();
    } else {
      end(true); unwatch(); obsHidden?.disconnect(); clearInterval(poll); poll = 0;
    }
  }

  const api = { set, activate, sync, get layout() { return shown ? 'four' : 'single'; }, get wanted() { return wanted; }, get views() { return shown ? 4 : 1; }, get active() { return active; }, names: PANES };
  return api;
}
