/* SPDX-License-Identifier: Apache-2.0 */
/**
 * viewports-civilcraft.js — four views of the plan at once (0.12 FX.306; the Multi-view interface style, map
 * docs/apps/app-workspace.md § Rhino). Same idea as modelcraft/dev/viewports-mc.js, for the flat plan.
 *
 * The plan area (the canvases' parent) splits 2 × 2. ONE pane is active and is the app's real view: the two canvases (BASE + OVER) are moved
 * over its quadrant with inline `!important` styles, so every tool, pick, snap, grip and key works as in a single view (PlanView.resize reads
 * the BASE canvas's box, see PlanView.sizeEl). The other three are plain canvases painted by the plan's own painter: PlanView.paintBase is
 * run into the pane's canvas with that pane's centre / zoom (and its own scene + Path2D cache, so a pane at another zoom does not rebuild the
 * active one's) swapped in for the call. So every pane shows the same bands, map layers, surfaces, alignments, labels and points, crisp at its
 * own zoom. They are painted one frame after the active pane (coalesced) so panning stays responsive; the cursor, selection and grips are the
 * active pane's only. A click or Enter on a pane makes it active: the active pane's view is saved, the clicked pane's becomes the plan's.
 *
 * Start: pane 1 (top left, active) = the whole drawing fitted (the app's own Fit); panes 2–4 = the top-right, bottom-left and bottom-right of
 * the drawing at twice the fitted zoom. Why not four copies of the fit: identical views show nothing. A new or opened drawing reseeds the three.
 * The drawing growing in place (an import, the first points on an empty plan) refits the panes still at their starting view (seededAt: the
 * extents they were seeded from); a pane that has been the active one keeps the view it was left at. The extents are read once per scene
 * change (sceneChanged), not on every paint: they walk every point.
 * Four plan panes: the 3D site view stays its own view (the "3D" tab covers the panes while it shows).
 *
 *   createViewports({ stage, base, over, view, bounds, doc, t })
 *     .set('four' | 'single')   the layout's way in and out; leaving gives back the view the plan had before
 *     .activate(i)  .layout  .active  .count (views on screen: 1 or 4)
 *   bounds() → { minX, minY, maxX, maxY } | null (the drawing's extents); doc() → the open project (a change reseeds).
 *   The PlanView calls `view.panes.draw()` after each paint and `view.sizeEl` is the BASE canvas while split.
 */
const GAP = 4;
const PRESET = [null, [0.75, 0.25, 2], [0.25, 0.75, 2], [0.75, 0.75, 2]];   // [fx, fy of the drawing (fy down), zoom × fitted]; pane 0 = whole drawing

export function createViewports({ stage, base, over, view, bounds = () => null, doc = () => null, t = (k) => k }) {
  let layout = 'single', active = 0, home = null, docRef = null, soon = 0;
  const saved = [null, null, null, null];   // each pane's { cx, cy, zoom } (the active pane's lives in the view)
  const caches = [null, null, null, null];  // each inactive pane's { mm, scene } + paths
  const seededAt = [null, null, null, null];   // the extents (key) a pane was seeded from; null = it holds a view someone worked in
  let boundsDirty = false;
  const extKey = (b) => (b && Number.isFinite(b.minX) ? [b.minX, b.minY, b.maxX, b.maxY].map((v) => v.toPrecision(7)).join(',') : '');
  let panes = [], frame = null, labels = [], ro = null;
  const SIDES = ['left', 'top', 'width', 'height', 'right', 'bottom', 'inset'];

  const size = () => {
    const A = stage.getBoundingClientRect();
    const w = Math.max(1, Math.floor((Math.max(2, A.width) - GAP) / 2)), h = Math.max(1, Math.floor((Math.max(2, A.height) - GAP) / 2));
    return { R: [0, 1, 2, 3].map((i) => ({ x: (i % 2) * (w + GAP), y: Math.floor(i / 2) * (h + GAP), w, h })), w, h };
  };
  const place = (n, r) => { n.style.setProperty('inset', 'auto', 'important'); for (const [k, v] of [['left', r.x], ['top', r.y], ['width', r.w], ['height', r.h]]) n.style.setProperty(k, v + 'px', 'important'); };

  /** Where pane i starts: 0 = the drawing fitted, others a close-up of one corner. No drawing: the plan's own view, as it is. */
  function seed(i, w, h) {
    const b = bounds();
    if (!b || !Number.isFinite(b.minX)) return { cx: view.cx, cy: view.cy, zoom: view.zoom };
    const bw = Math.max(b.maxX - b.minX, 1e-6), bh = Math.max(b.maxY - b.minY, 1e-6), fz = Math.min(w / bw, h / bh) * 0.88, p = PRESET[i];
    if (!p) return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, zoom: fz };
    return { cx: b.minX + p[0] * bw, cy: b.maxY - p[1] * bh, zoom: fz * p[2] };
  }
  function reseed() {
    const { w, h } = size();
    docRef = doc(); boundsDirty = false;
    const k = extKey(bounds());
    for (let i = 0; i < 4; i++) if (i !== active) { saved[i] = seed(i, w, h); caches[i] = null; seededAt[i] = k; }
  }

  function layoutAll() {
    if (layout !== 'four') return;
    const { R } = size();
    place(base, R[active]); place(over, R[active]);
    for (const p of panes) place(p.box, R[p.i]);
    place(frame, R[active]);
    labels.forEach((l, i) => { l.style.left = R[i].x + 8 + 'px'; l.style.top = R[i].y + 6 + 'px'; });
    // the plan's corner widgets (view cube, axis icon: .cc-vc / .cc-axes) sit in the active pane's corners, not the whole area's (civilcraft.css .cv-mv)
    const A = stage.getBoundingClientRect(), r = R[active];
    for (const [k, v] of [['--mv-t', r.y], ['--mv-l', r.x], ['--mv-r', A.width - r.x - r.w], ['--mv-b', A.height - r.y - r.h]]) stage.style.setProperty(k, Math.max(0, v) + 'px');
    view.resize();
    schedule();
  }

  function build() {
    teardown();
    frame = document.createElement('div'); frame.className = 'cv-mv-frame'; stage.append(frame);
    for (let i = 0; i < 4; i++) {
      const l = document.createElement('div'); l.className = 'cv-mv-label'; l.textContent = t('ui.vp.view', { n: i + 1 }); l.dataset.pane = String(i); stage.append(l); labels.push(l);
    }
    for (let i = 0; i < 4; i++) {
      const box = document.createElement('div'); box.className = 'cv-mv-pane'; box.dataset.pane = String(i); box.setAttribute('role', 'button'); box.tabIndex = 0;
      box.setAttribute('aria-label', t('ui.vp.activate', { view: t('ui.vp.view', { n: i + 1 }) }));
      const canvas = document.createElement('canvas'); box.append(canvas);
      box.addEventListener('pointerdown', (e) => { e.preventDefault(); activate(i); });
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(i); } });
      stage.append(box);
      panes.push({ i, box, canvas });
    }
    syncActive();
  }
  function teardown() {
    for (const p of panes) p.box.remove();
    for (const l of labels) l.remove();
    frame?.remove(); frame = null; panes = []; labels = [];
  }
  function syncActive() {
    for (const p of panes) p.box.hidden = p.i === active;
    labels.forEach((l, i) => l.classList.toggle('is-active', i === active));
    layoutAll();
  }

  function schedule() { if (layout === 'four' && !soon) soon = requestAnimationFrame(() => { soon = 0; paintOthers(); }); }

  /** The inactive panes: the plan's own base painter, run into each pane's canvas at the pane's view. */
  function paintOthers() {
    if (layout !== 'four') return;
    if (doc() !== docRef) reseed();
    const { w, h } = size();
    if (boundsDirty) {
      boundsDirty = false;
      const k = extKey(bounds());
      for (let i = 0; i < 4; i++) if (i !== active && seededAt[i] !== null && seededAt[i] !== k) { saved[i] = seed(i, w, h); caches[i] = null; seededAt[i] = k; }
    }
    const keep = { base: view.base, bctx: view.bctx, w: view.w, h: view.h, cx: view.cx, cy: view.cy, zoom: view.zoom, sceneCache: view.sceneCache, paths: view.paths, dirty: view.dirtyBase };
    try {
      for (const p of panes) {
        if (p.i === active) continue;
        const c = p.canvas, W = Math.round(w * view.dpr), H = Math.round(h * view.dpr);
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        const s = saved[p.i]; if (!s) continue;
        view.base = c; view.bctx = c.getContext('2d'); view.w = w; view.h = h; view.cx = s.cx; view.cy = s.cy; view.zoom = s.zoom;
        view.sceneCache = caches[p.i]?.sceneCache || null; view.paths = caches[p.i]?.paths || null;
        view.paintBase();
        caches[p.i] = { sceneCache: view.sceneCache, paths: view.paths };
      }
    } finally {
      Object.assign(view, { base: keep.base, bctx: keep.bctx, w: keep.w, h: keep.h, cx: keep.cx, cy: keep.cy, zoom: keep.zoom, sceneCache: keep.sceneCache, paths: keep.paths, dirtyBase: keep.dirty });
    }
  }
  /** A new scene (the drawing changed): every pane's own cache is stale. */
  function sceneChanged() { for (let i = 0; i < 4; i++) caches[i] = null; boundsDirty = true; }

  function activate(i) {
    if (layout !== 'four' || i === active || i < 0 || i > 3) return;
    saved[active] = { cx: view.cx, cy: view.cy, zoom: view.zoom }; caches[active] = null; seededAt[active] = null;
    const s = saved[i]; active = i;
    if (s) { view.cx = s.cx; view.cy = s.cy; view.zoom = s.zoom; }
    caches[i] = null;
    syncActive();
    view.invalidateScene();
  }

  function set(next) {
    if (next === layout) return;
    if (next === 'four') {
      home = { cx: view.cx, cy: view.cy, zoom: view.zoom, doc: doc() };
      layout = 'four'; active = 0;
      stage.classList.add('cv-mv');
      view.panes = { draw: schedule, sceneChanged }; view.sizeEl = base;
      build();
      const { w, h } = size(); const s = seed(0, w, h);
      view.cx = s.cx; view.cy = s.cy; view.zoom = s.zoom; reseed();
      ro = new ResizeObserver(layoutAll); ro.observe(stage);
      view.invalidateScene();
    } else {
      layout = 'single'; active = 0;
      ro?.disconnect(); ro = null; cancelAnimationFrame(soon); soon = 0;
      view.panes = null; view.sizeEl = null;
      teardown();
      stage.classList.remove('cv-mv'); for (const k of ['--mv-t', '--mv-l', '--mv-r', '--mv-b']) stage.style.removeProperty(k);
      for (const n of [base, over]) for (const k of SIDES) n.style.removeProperty(k);
      view.resize();
      if (home && home.doc === doc()) { view.cx = home.cx; view.cy = home.cy; view.zoom = home.zoom; } else if (bounds()) view.fit(bounds());
      home = null;
      view.invalidateScene();
    }
  }

  return { set, activate, get layout() { return layout; }, get active() { return active; }, get count() { return layout === 'four' ? 4 : 1; } };
}
