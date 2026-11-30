/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stepwindow.js — the generator as a step-by-step window (0.12.1 DOME.17). There is NO second copy of a box and no second engine: the window MOVES the
 * panel's own section nodes (the same <details>, the same inputs, the same status line, the same preview) into a large dialog and moves them back when it
 * is closed. What is typed is the same saved input as in the side tab, because it is the same box.
 *
 *   STEPS, stepPlan(sectionIds), stepOfField(field), windowLayout(width, height)     pure (tested in Node: bin/test-dome-window.mjs)
 *   mountStepWindow(o) → { node, adopt(), detach(), go(stepId), update(result), close(), shows3d(), mode, stage }   DOM
 *
 * o = { t, el, parts() → { box, sections: Map id → <details>, actions, status, pic, bigRow, view3d, resultSection }, preview (preview3d.js),
 *       onStep?(id), onEscapeTool?(), result() → the current design, primary: { id, label } | null, runPrimary() → Promise<{ ok, message }>, picture(result) (nothing: the panel
 *       redraws `pic` itself), title?, onClosed(), step? }
 */

/** The steps, in order: each takes the panel's sections by id. A section a step does not know (added later) goes to the first step that is not the last. */
export const STEPS = [
  { id: 'shape', sections: ['shape', 'join'] },
  { id: 'shell', sections: ['shell', 'skin', 'base'] },
  { id: 'openings', sections: ['openings'] },
  { id: 'floors', sections: ['floors', 'ramps'] },
  { id: 'bars', sections: ['bars', 'spray'] },
  { id: 'loads', sections: ['loads', 'factors', 'long', 'thermal'] },
  { id: 'norms', sections: ['spec', 'ownspec'] },
  { id: 'check', sections: ['checks', 'result', 'analysis'] },
  { id: 'place', sections: ['place'] },
];
/** Sections that stay folded when their step opens (for the person who wants them); every other one is open. The person's folds in the window are then their own. */
/** 0.12 DOME.25: sections that are not a step. Pipes and vents are the same in every building, so the building steps do not ask for them; the section stays in the side tab and
 *  the Design checks say when none is marked (with a button that opens it). */
export const SIDE_ONLY = new Set(['services']);
export const FOLDED = new Set(['factors', 'long', 'thermal', 'ownspec', 'analysis']);
/** The 3D preview's own section is not a step: its canvas is the window's preview. */
export const PREVIEW_SECTION = 'view3d';

/** The steps for the sections a panel really has: [{ id, sections: [ids present] }]. A step with nothing in it is left out, except the last (it holds the actions). */
export function stepPlan(ids) {
  const have = new Set(ids), known = new Set(STEPS.flatMap((s) => s.sections));
  const strays = [...have].filter((x) => !known.has(x) && x !== PREVIEW_SECTION && !SIDE_ONLY.has(x));
  const out = STEPS.map((s) => ({ id: s.id, sections: s.sections.filter((x) => have.has(x)) }));
  out[out.length - 2].sections.push(...strays);
  return out.filter((s, i) => s.sections.length || i === out.length - 1);
}

/** The step whose boxes hold an input problem's field (model.js problem.field). */
export function stepOfField(field) {
  const f = String(field || '');
  if (/^openings|^frame/.test(f)) return 'openings';
  if (/^floor|^floors|^ramp|^platform|^perimeter/.test(f)) return 'floors';
  if (/^service|^zone|^penetration/.test(f)) return 'services';
  if (/^bar|^spray/.test(f)) return 'bars';
  if (/^(density|finishLoad|snow|wind|seismic|modulus|poisson|knockdown|steelStress|headroom|baseFix|gamma|creep|tensile|steelModulus|temp|shrink|alpha)/.test(f)) return 'loads';
  if (/^(shell|thicken|concreteMPa|cover|rebarRatio|waste|foam|membrane|footing|slab)/.test(f)) return 'shell';
  if (/^at[XY]$/.test(f)) return 'place';
  return 'shape';
}

/** Where the preview goes: beside the boxes on a wide screen, above them on a narrow or tall one. */
export const windowLayout = (width, height) => (width >= 1000 && width > height * 1.05 ? 'side' : 'top');

const CSS = `
dialog.dome-steps{width:min(97vw,4200px);height:96vh;height:96dvh;max-width:97vw;max-height:96dvh;padding:0;border:1px solid var(--line,#7a8796);border-radius:8px;overflow:hidden;background:var(--bg,Canvas);color:var(--ink,CanvasText)}
dialog.dome-steps[open]{display:grid;grid-template-rows:auto auto minmax(0,1fr) auto}
dialog.dome-steps::backdrop{background:rgba(0,0,0,.45)}
.dome-steps-head{display:flex;gap:.6rem;align-items:center;padding:.4rem .75rem;border-bottom:1px solid rgba(128,128,128,.3)}
.dome-steps-head h2{margin:0;font-size:1.1rem;flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.dome-steps-head .dome-undobar{flex:0 0 auto;margin:0}
.dome-steps-head .dome-undobar button{padding:.15rem .5rem;min-width:0}
@media (max-width:760px){.dome-steps-head h2{font-size:1rem}}
.dome-steps-x{border:0;background:none;color:inherit;font-size:1.1rem;padding:.2rem .45rem;cursor:pointer}
.dome-steps-nav{padding:.35rem .75rem;border-bottom:1px solid rgba(128,128,128,.3);min-width:0}
.dome-steps-nav ol{display:flex;flex-wrap:wrap;gap:.3rem;list-style:none;margin:0;padding:0}
.dome-steps-nav button{border:1px solid rgba(128,128,128,.45);background:none;color:inherit;border-radius:999px;padding:.2rem .75rem;cursor:pointer;font-size:.9rem;white-space:nowrap}
.dome-steps-nav button[aria-current=step]{background:var(--action,#1d5fd1);border-color:var(--action,#1d5fd1);color:#fff;font-weight:600}
.dome-steps-nav button[data-bad]{border-color:#b91c1c;box-shadow:inset 0 0 0 1px #b91c1c}
.dome-steps-nav select{display:none;width:100%;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.3rem .4rem;font-size:1rem}
.dome-steps-body{display:grid;min-height:0;min-width:0}
.dome-steps[data-layout=side] .dome-steps-body{grid-template-columns:minmax(0,1fr) clamp(27rem,32%,46rem)}
.dome-steps[data-layout=top] .dome-steps-body{grid-template-rows:minmax(11rem,40%) minmax(0,1fr);grid-template-columns:minmax(0,1fr)}
.dome-steps-view{display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0;min-width:0;gap:.3rem;padding:.4rem .6rem}
.dome-steps[data-layout=side] .dome-steps-view{border-right:1px solid rgba(128,128,128,.3)}
.dome-steps[data-layout=top] .dome-steps-view{border-bottom:1px solid rgba(128,128,128,.3)}
.dome-steps-tools{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.dome-steps-tools[hidden]{display:none}
.dome-steps-view[data-dome-tooled]{grid-template-rows:minmax(0,1fr)}
.dome-steps-tools .dome-steps-switch{display:inline-flex}
.dome-steps-tools .dome-steps-switch button{border:1px solid rgba(128,128,128,.5);background:none;color:inherit;padding:.2rem .8rem;cursor:pointer}
.dome-steps-tools .dome-steps-switch button:first-child{border-radius:4px 0 0 4px}.dome-steps-tools .dome-steps-switch button:last-child{border-radius:0 4px 4px 0;border-left:0}
.dome-steps-tools .dome-steps-switch button[aria-pressed=true]{background:var(--action,#1d5fd1);color:#fff}
.dome-steps-tools button[data-dome-steps]{font-size:.9rem;line-height:1.3;min-height:0;min-width:0;width:auto;margin:0;padding:.25rem .7rem}
.dome-steps-hint{font-size:.8rem;opacity:.8;flex:1 1 8rem;min-width:0}
.dome-steps-stage{position:relative;min-height:0;min-width:0;border:1px solid rgba(128,128,128,.35);border-radius:6px;overflow:hidden;background:rgba(128,128,128,.07)}
.dome-steps-stage>div{position:absolute;inset:0;overflow:auto}
.dome-steps-stage>div[hidden]{display:none}
.dome-steps-3d{display:grid;grid-template-rows:minmax(0,1fr) auto;overflow:hidden!important}
.dome-steps-3d>.dome-3d-wrap{display:contents}
.dome-steps-3d>.dome-3d-wrap>p{display:none}
.dome-steps-3d>.dome-3d-wrap>canvas{grid-row:1;border:0!important;border-radius:0!important;background:none!important;max-width:100%!important;width:100%!important;height:100%!important;aspect-ratio:auto!important;min-height:0}
.dome-steps-3d>.dome-3d-wrap>label{grid-row:2;margin:.2rem .5rem}
.dome-steps-draw{cursor:grab;touch-action:none}
.dome-steps-draw>.dome-steps-sheet{width:100%;height:100%}
.dome-steps-draw .dome-steps-sheet>div{width:100%;height:100%}
.dome-steps-draw .dome-pic{width:100%;height:100%;max-height:none;background:none;border-radius:0}
.dome-steps-boxes{overflow-y:auto;overflow-x:hidden;min-height:0;min-width:0;padding:.5rem .25rem 1rem;align-content:start;grid-auto-rows:max-content}
.dome-steps-boxes>[data-dome-page]{display:grid;grid-template-columns:minmax(0,1fr);gap:.6rem;min-width:0}
.dome-steps-boxes>[data-dome-page][hidden]{display:none}
.dome-steps-boxes details{min-width:0}
.dome-steps-boxes .dome-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,11rem),1fr))}
.dome-steps-foot{display:flex;flex-wrap:wrap;gap:.4rem .6rem;align-items:center;padding:.45rem .75rem;border-top:1px solid rgba(128,128,128,.3)}
.dome-steps-foot [role=status]{flex:1 1 14rem;min-width:0;margin:0;max-height:4.5em;overflow-y:auto}
.dome-steps-foot [data-dome-steps-why]{flex:1 1 100%;margin:0}
.dome-steps-count{font-size:.85rem;opacity:.8;white-space:nowrap}
@media (max-width:760px){
  dialog.dome-steps{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0;margin:auto;inset:0}
  .dome-steps-nav ol{display:none}.dome-steps-nav select{display:block}
  .dome-steps[data-layout=top] .dome-steps-body{grid-template-rows:minmax(13rem,39%) minmax(0,1fr)}
  .dome-steps-hint,.dome-steps-count{display:none}
  .dome-steps[data-layout=top][data-dome-tooled] .dome-steps-body{grid-template-rows:minmax(16rem,56%) minmax(0,1fr)}
}
`;

export function mountStepWindow(o) {
  const { t, el } = o;
  const doc = document;
  if (!doc.getElementById('dome-steps-css')) doc.head.append(el('style', { id: 'dome-steps-css' }, CSS));
  let plan = [], at = o.step || 'shape', mode = '3d', zoom = 1, closed = false, home = null;
  try { if (o.storage && o.storage.get('stepsview') === 'drawing') mode = 'drawing'; } catch { /* storage is a convenience */ }
  const tips = new Set();

  const title = el('h2', { id: 'dome-steps-title' }, o.title || t('dome.steps.title'));
  const x = el('button', { type: 'button', className: 'dome-steps-x', 'data-dome-steps': 'close', 'aria-label': t('dome.steps.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
  const list = el('ol', {}), pick = el('select', { 'data-dome-steps-pick': '', 'aria-label': t('dome.steps.pick') });
  const nav = el('nav', { className: 'dome-steps-nav', 'aria-label': t('dome.steps.pick') }, list, pick);

  const btn = (id, label, extra = {}) => el('button', { type: 'button', 'data-dome-steps': id, ...extra }, label);
  const b3d = btn('3d', t('dome.steps.3d')), bDraw = btn('drawing', t('dome.steps.drawing'));
  // i18n-ignore: CSS class prefix
  const zoomBtn = (id, icon) => el('button', { type: 'button', className: 'btn-line', 'data-dome-steps': id, 'aria-label': t('dome.big.' + id), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('dome.big.' + id) }, el('i', { className: 'bi bi-' + icon, 'aria-hidden': 'true' }));
  const zOut = zoomBtn('out', 'zoom-out'), zIn = zoomBtn('in', 'zoom-in'), zFit = zoomBtn('fit', 'aspect-ratio');
  const hint = el('span', { className: 'dome-steps-hint' });
  const extra = el('span', { 'data-dome-steps-extra': '' });
  const tools = el('div', { className: 'dome-steps-tools' }, el('span', { className: 'dome-steps-switch', role: 'group', 'aria-label': t('dome.steps.view') }, b3d, bDraw), zOut, zIn, zFit, extra, hint);
  const pane3d = el('div', { className: 'dome-steps-3d', 'data-dome-steps-3d': '' });
  const sheet = el('div', { className: 'dome-steps-sheet' });
  const paneDraw = el('div', { className: 'dome-steps-draw', 'data-dome-steps-drawing': '' }, sheet);
  const paneTool = el('div', { 'data-dome-steps-tool': '', hidden: true });   // a tool that wants the whole preview (placetool.js)
  const stage = el('div', { className: 'dome-steps-stage' }, pane3d, paneDraw, paneTool);
  const view = el('section', { className: 'dome-steps-view', 'aria-label': t('dome.steps.view') }, tools, stage);
  const boxes = el('div', { className: 'dome-panel dome-steps-boxes', 'data-dome-steps-boxes': '' });
  const body = el('div', { className: 'dome-steps-body' }, view, boxes);

  const back = btn('back', t('dome.steps.back'), { className: 'btn-line' }), next = btn('next', t('dome.steps.next'), { className: 'btn-plot' });
  const count = el('span', { className: 'dome-steps-count' });
  const place = o.primary ? btn('place', o.primary.label, { className: 'btn-line' }) : null;
  const why = el('p', { className: 'dome-note dome-err', 'data-dome-steps-why': '', hidden: true });
  const statusHome = el('div', { style: 'display:contents' });
  const foot = el('div', { className: 'dome-steps-foot dome-panel-foot' }, back, next, count, statusHome, place, why);

  const node = el('dialog', { className: 'dome-steps', 'data-dome-stepwindow': '', 'aria-labelledby': 'dome-steps-title' },
    el('div', { className: 'dome-steps-head' }, title, o.undoBar || null, x), nav, body, foot);   // 0.12 FX.575: Undo and Redo of the input sit in the header

  const pages = new Map();   // step id → its <div>

  function setZoom(z) {
    const nz = Math.min(8, Math.max(1, z)), cx = (paneDraw.scrollLeft + paneDraw.clientWidth / 2) / zoom, cy = (paneDraw.scrollTop + paneDraw.clientHeight / 2) / zoom;
    zoom = nz;
    if (mode === '3d') { o.preview.view.zoom = zoom; o.preview.draw(); return; }
    sheet.style.width = sheet.style.height = zoom * 100 + '%';
    paneDraw.scrollLeft = cx * zoom - paneDraw.clientWidth / 2; paneDraw.scrollTop = cy * zoom - paneDraw.clientHeight / 2;
    node.setAttribute('data-dome-zoom', String(Math.round(zoom * 100)));
  }
  function fitPreview() {
    if (closed || mode !== '3d') return;
    const c = pane3d.querySelector('canvas');
    if (c && c.clientWidth > 10 && c.clientHeight > 10) o.preview.fit(c.clientWidth, c.clientHeight);
  }
  function setMode(m, remember = true) {
    mode = m === 'drawing' ? 'drawing' : '3d';
    zoom = 1; sheet.style.width = sheet.style.height = '100%'; paneDraw.scrollTo(0, 0);
    o.preview.view.zoom = 1;
    node.setAttribute('data-dome-view', mode); node.setAttribute('data-dome-zoom', '100');
    pane3d.hidden = mode !== '3d' || !paneTool.hidden; paneDraw.hidden = mode !== 'drawing' || !paneTool.hidden;
    b3d.setAttribute('aria-pressed', String(mode === '3d')); bDraw.setAttribute('aria-pressed', String(mode === 'drawing'));
    hint.textContent = t(mode === '3d' ? 'dome.steps.hint3d' : 'dome.steps.hintdraw');
    if (remember) { try { o.storage && o.storage.set('stepsview', mode); } catch { /* storage is a convenience */ } }
    if (mode === '3d') { fitPreview(); const r = o.result(); if (r) o.preview.now(r); }
  }
  /** A tool takes the preview's place while it runs (null: the preview comes back). */
  function toolView(n) {
    paneTool.replaceChildren(...(n ? [n] : [])); paneTool.hidden = !n;
    for (const k of [b3d, bDraw, zOut, zIn, zFit]) k.disabled = !!n;
    // the tool brings its own switch: the preview's row goes, and on a narrow screen the tool takes more of the height
    tools.hidden = !!n; view.toggleAttribute('data-dome-tooled', !!n); node.toggleAttribute('data-dome-tooled', !!n);
    setMode(mode, false);
  }
  b3d.onclick = () => setMode('3d'); bDraw.onclick = () => setMode('drawing');
  zIn.onclick = () => setZoom(zoom * 1.5); zOut.onclick = () => setZoom(zoom / 1.5); zFit.onclick = () => { setZoom(1); if (mode === '3d') { o.preview.view.zoom = 1; o.preview.draw(); } };
  // drag the drawing to move over it; the wheel zooms in both views
  let pan = null;
  paneDraw.addEventListener('pointerdown', (e) => { if (e.button !== 0 || e.pointerType === 'touch') return; pan = { x: e.clientX, y: e.clientY, l: paneDraw.scrollLeft, t: paneDraw.scrollTop }; try { paneDraw.setPointerCapture(e.pointerId); } catch { /* synthetic */ } paneDraw.style.cursor = 'grabbing'; });
  paneDraw.addEventListener('pointermove', (e) => { if (!pan) return; paneDraw.scrollLeft = pan.l - (e.clientX - pan.x); paneDraw.scrollTop = pan.t - (e.clientY - pan.y); });
  for (const k of ['pointerup', 'pointercancel']) paneDraw.addEventListener(k, () => { pan = null; paneDraw.style.cursor = ''; });
  paneDraw.style.touchAction = 'pan-x pan-y';
  stage.addEventListener('wheel', (e) => { if (!paneTool.hidden) return; e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); }, { passive: false });

  const index = () => Math.max(0, plan.findIndex((s) => s.id === at));
  function go(id, focus = false) {
    if (!plan.some((s) => s.id === id)) id = plan[0].id;
    const moved = at !== id;
    at = id;
    for (const [k, p] of pages) p.hidden = k !== at;
    for (const b of list.querySelectorAll('button')) { if (b.getAttribute('data-dome-step') === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }
    pick.value = at;
    const i = index();
    back.disabled = i === 0; next.disabled = i === plan.length - 1;
    count.textContent = t('dome.steps.count', { n: i + 1, total: plan.length });
    node.setAttribute('data-dome-at', at);
    if (moved) boxes.scrollTop = 0;
    if (focus) { const b = list.querySelector('button[data-dome-step="' + at + '"]'); if (b && b.offsetParent) b.focus(); }
    if (moved && o.onStep) o.onStep(at);
  }
  back.onclick = () => go(plan[Math.max(0, index() - 1)].id);
  next.onclick = () => go(plan[Math.min(plan.length - 1, index() + 1)].id);
  pick.onchange = () => go(pick.value);

  function tooltips(on) {
    const B = window.bootstrap;
    if (!B || !B.Tooltip) return;
    if (!on) { for (const n of tips) { try { B.Tooltip.getInstance(n)?.dispose(); } catch { /* gone */ } } tips.clear(); return; }
    // a tooltip put on the page's body would be under the dialog (the top layer): the window's own are made inside it
    for (const n of node.querySelectorAll('[data-bs-toggle="tooltip"]')) { if (tips.has(n)) continue; try { B.Tooltip.getInstance(n)?.dispose(); new B.Tooltip(n, { container: node }); tips.add(n); } catch { /* a host without Bootstrap's tooltips */ } }
  }

  /** Take the panel's nodes (again after every redraw of the panel). */
  function adopt() {
    const P = o.parts();
    const first = !home;
    // the folds as the person had them in the side tab, to give back on closing (after a redraw of the panel, its new sections already carry the window's folds)
    home = { P, order: [...P.box.childNodes], states: new Map([...P.sections].map(([id, d]) => [id, d.open])) };
    plan = stepPlan([...P.sections.keys()]);
    const scroll = boxes.scrollTop;
    tooltips(false);
    pages.clear();
    boxes.replaceChildren(...plan.map((s, i) => {
      const page = el('div', { 'data-dome-page': s.id }, el('h3', { style: 'margin:0;font-size:1rem' }, t('dome.steps.n.' + s.id)));
      for (const id of s.sections) { const d = P.sections.get(id); if (first) d.open = !FOLDED.has(id); page.append(d); }
      if (i === plan.length - 1) page.append(el('p', { className: 'dome-note' }, t('dome.steps.placehelp')), P.actions);
      page.hidden = true; pages.set(s.id, page);
      return page;
    }));
    list.replaceChildren(...plan.map((s, i) => el('li', {}, el('button', { type: 'button', 'data-dome-step': s.id, onclick: () => go(s.id) }, (i + 1) + '. ' + t('dome.steps.n.' + s.id)))));
    pick.replaceChildren(...plan.map((s, i) => el('option', { value: s.id }, (i + 1) + '. ' + t('dome.steps.n.' + s.id))));
    // the preview: the panel's own canvas and its own drawing
    pane3d.replaceChildren(o.preview.node);
    sheet.replaceChildren(P.pic);
    if (P.bigRow) P.bigRow.hidden = true;
    statusHome.replaceChildren(P.status);
    go(at);
    boxes.scrollTop = scroll;
    tooltips(true);
  }

  /** Give every node back to the side tab, as it was. */
  function release() {
    if (!home) return;
    const { P, order, states } = home;
    tooltips(false);
    o.preview.view.zoom = 1; o.preview.fit(0, 0);
    P.view3d.append(o.preview.node);
    if (P.bigRow) { P.bigRow.hidden = false; P.bigRow.after(P.pic); }
    for (const [id, d] of P.sections) if (states.has(id)) d.open = states.get(id);
    P.box.replaceChildren(...order);
    o.preview.draw();
    home = null;
  }

  /** Mark the steps that hold a refused figure, and say whether placing is possible from here. */
  function update(r) {
    if (!r || closed) return;
    const bad = new Set(r.inputProblems.map((p) => stepOfField(p.field)));
    for (const b of list.querySelectorAll('button')) { if (bad.has(b.getAttribute('data-dome-step'))) b.setAttribute('data-bad', ''); else b.removeAttribute('data-bad'); }
    const names = plan.filter((s) => bad.has(s.id)).map((s) => t('dome.steps.n.' + s.id));
    if (bad.has('services')) names.push(t('dome.steps.sideonly', { name: t('dome.steps.n.services') }));   // not a step now (DOME.25): it is in the side tab
    const ok = !names.length && r.built.elements.length > 0;
    if (place) { place.disabled = !ok || place.hasAttribute('data-busy'); why.hidden = ok; why.textContent = ok ? '' : t('dome.steps.fix', { steps: names.join(', ') || t('dome.steps.n.shape') }); }
    if (mode === 'drawing') node.setAttribute('data-dome-zoom', String(Math.round(zoom * 100)));
  }

  if (place) place.onclick = async () => {
    place.setAttribute('data-busy', ''); place.disabled = true;
    let r = null;
    try { r = await o.runPrimary(); } finally { place.removeAttribute('data-busy'); }
    if (r && r.ok) close(r.message); else update(o.result());
  };

  let ro = null;
  const relayout = () => { if (closed) return; node.setAttribute('data-layout', windowLayout(window.innerWidth, window.innerHeight)); fitPreview(); };
  function close(message) {
    if (closed) return;
    // a figure typed but not yet left is kept: leaving the box is what saves it
    const a = doc.activeElement; if (a && node.contains(a) && typeof a.blur === 'function') a.blur();
    closed = true;
    toolView(null);
    try { ro && ro.disconnect(); } catch { /* gone */ }
    window.removeEventListener('resize', relayout);
    release();
    if (node.open) node.close();
    node.remove();
    if (o.onClosed) o.onClosed(message);
  }
  x.onclick = () => close();
  node.addEventListener('close', () => close());
  node.addEventListener('cancel', (e) => { e.preventDefault(); if (!paneTool.hidden && o.onEscapeTool) { o.onEscapeTool(); return; } close(); });
  node.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); else { e.preventDefault(); e.stopPropagation(); if (!paneTool.hidden && o.onEscapeTool) o.onEscapeTool(); else close(); } });   // the app's one-letter commands stay out while the window is open

  doc.body.append(node);
  node.setAttribute('data-layout', windowLayout(window.innerWidth, window.innerHeight));
  adopt();
  node.showModal();
  window.addEventListener('resize', relayout);
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => fitPreview()); ro.observe(stage); }
  setMode(mode, false);
  update(o.result());

  return { node, extra, adopt: () => { adopt(); setMode(mode, false); }, go, update, close, toolView, setMode, shows3d: () => !closed && mode === '3d' && paneTool.hidden, get step() { return at; }, get closed() { return closed; }, sheetEl: sheet, stage };
}
