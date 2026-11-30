/* SPDX-License-Identifier: Apache-2.0 */
/**
 * placepanel.js — the "Place on the shell" tool's page part (0.12.1 DOME.19). The logic is placetool.js; this draws the surfaces a person points at
 * and the boxes for every figure. Three surfaces: the DRAWING (the plan), the 3D picture, and, where the host has one, the HOST'S OWN PLAN of the placed
 * dome (host.planPlace). In the step window the picking surface takes the preview's place.
 *
 *   mountPlaceTool(o) → { node (goes in the Openings section), start(kind), startEdit(index), attachPlan(svg), cancel(), update(result), active, editing }
 *   (0.12.1 FX.576: startEdit picks an opening of the list up again: the same card, the same surfaces, the same checks; the pointer moves it, its two grips change its width.
 *    attachPlan(svg) makes the openings of the panel's own plan picture clickable.  o.onSelect(index | null) says which one is being edited.)
 *   o = { t, el, sys(), result(), spec(), raw(), apply(patch, index) (adds to the design's own list and redraws), window() → the step window or null, closeWindow(),
 *         planSvg(result) → the plan as an <svg> in drawing coordinates (y down), units: { fieldUnit, toShown, fromShown, tidy }, tooltip(node),
 *         host? = { ready(result) → '' | why it cannot be used now, start(controller) → { redraw(), stop() }, update() → Promise<message> } }
 *   controller = { result(), title(), move(p), click(p), typed(text) → bool, cancel(), outline() → { plan, at, hud } }   (p and the outline in the DOME'S axes, mm)
 */
import * as P from './placetool.js';
import { arrange, LABEL_PX } from './picturelabels.js';
import { OPENING_HEADS } from './model.js';
import { tessElements } from './tess.js';
import { projectItems, rasterize, projectPoint, planePoint, surfacePoint } from './preview3d.js';

const NS = 'http://www.w3.org/2000/svg';
const CSS = `
.dome-place{display:grid;grid-template-columns:minmax(0,1fr);gap:.35rem;min-width:0}
.dome-place-card{border:1px solid var(--action,#1d5fd1);border-radius:6px;padding:.4rem .5rem;display:grid;grid-template-columns:minmax(0,1fr);gap:.35rem;min-width:0}
.dome-place-card[hidden],.dome-place-view[hidden]{display:none}
.dome-place-card h4{margin:0;font-size:.95em}
.dome-place-how{margin:0;font-weight:600}
.dome-place-view{display:grid;grid-template-rows:auto minmax(0,1fr);gap:.3rem;min-width:0;min-height:0}
.dome-steps-stage .dome-place-view{height:100%;padding:.3rem;box-sizing:border-box}
.dome-place-modes{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center;font-size:.9em}
.dome-place-modes .dome-place-switch button{border:1px solid rgba(128,128,128,.5);background:none;color:inherit;padding:.15rem .7rem;cursor:pointer;margin-right:-1px}
.dome-place-modes .dome-place-switch button[aria-pressed=true]{background:var(--action,#1d5fd1);color:#fff}
.dome-place-modes .dome-place-switch button:disabled{opacity:.45;cursor:default}
.dome-place-surface{position:relative;height:20rem;min-height:0;border:1px solid rgba(128,128,128,.4);border-radius:4px;background:rgba(128,128,128,.07);overflow:hidden;cursor:crosshair;touch-action:none}
.dome-steps-stage .dome-place-surface{height:100%}
.dome-place-surface svg,.dome-place-surface canvas{position:absolute;inset:0;width:100%;height:100%;max-height:none;background:none}
.dome-place-surface [data-dome-place-overlay] *{fill:none;stroke:#1d5fd1;stroke-width:2.5px;vector-effect:non-scaling-stroke}
.dome-place-surface [data-dome-place-overlay] [data-dashed]{stroke-dasharray:6 4}
.dome-place-hud{position:absolute;left:.4rem;bottom:.4rem;background:rgba(20,24,32,.85);color:#fff;border-radius:4px;padding:.15rem .5rem;font-size:.85em;pointer-events:none;white-space:pre-line}
.dome-place-hud:empty{display:none}
.dome-place-boxes{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,8.5rem),1fr));gap:.3rem .5rem}
.dome-place-boxes label[data-now] span{font-weight:700;color:var(--action,#1d5fd1);opacity:1}
.dome-place-boxes label[hidden]{display:none}
.dome-place-boxes select{width:100%;box-sizing:border-box;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.2rem .3rem}
.dome-place-sure{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;border:1px solid #b45309;border-radius:4px;padding:.3rem .5rem}
.dome-place-sure[hidden]{display:none}
.dome-place-surface [data-dome-place-grips] circle{fill:#fff;stroke:#1d5fd1;stroke-width:2.5px;vector-effect:non-scaling-stroke}
.dome-pic [data-dome-edit-overlay] *{fill:none;stroke:#1d5fd1;stroke-width:3px;vector-effect:non-scaling-stroke}
.dome-pic [data-dome-edit-overlay] [data-dashed]{stroke-dasharray:6 4}
.dome-pic [data-dome-edit-overlay] circle{fill:#fff}
`;

export function mountPlaceTool(o) {
  const { t, el, units: U } = o;
  if (!document.getElementById('dome-place-css')) document.head.append(el('style', { id: 'dome-place-css' }, CSS));
  let st = null, mode = 'drawing', link = null, said = null, askedRemove = false;
  const surface = el('div', { className: 'dome-place-surface', 'data-dome-place-surface': '' }), hud = el('div', { className: 'dome-place-hud', 'data-dome-place-hud': '' });
  const modes = {}, modeBtn = (id) => { const b = el('button', { type: 'button', 'data-dome-place-mode': id, onclick: () => setMode(id) }, t('dome.place.on.' + id)); modes[id] = b; return b; };
  const modeWhy = el('span', { className: 'dome-note', 'data-dome-place-modewhy': '' });
  const viewNode = el('div', { className: 'dome-panel dome-place-view', 'data-dome-place-view': '', hidden: true },
    el('div', { className: 'dome-place-modes' }, el('span', {}, t('dome.place.pickon')), el('span', { className: 'dome-place-switch', role: 'group', 'aria-label': t('dome.place.pickon') }, modeBtn('drawing'), modeBtn('3d'), o.host ? modeBtn('model') : null), modeWhy), surface);

  const title = el('h4', {}), how = el('p', { className: 'dome-place-how', 'data-dome-place-how': '', 'aria-live': 'polite' }), warn = el('p', { className: 'dome-note dome-err', 'data-dome-place-warn': '', 'aria-live': 'polite' });
  const boxes = new Map(), labels = new Map(), box = el('div', { className: 'dome-place-boxes' });
  for (const k of ['az', 'width', 'out', 'height', 'sill', 'head', 'level']) {
    const input = k === 'head' ? el('select', { 'data-dome-place': k }, OPENING_HEADS.map((c) => el('option', { value: c }, t('dome.opt.head.' + c)))) : k === 'level' ? el('select', { 'data-dome-place': k }) : el('input', { type: 'number', step: 'any', 'data-dome-place': k });
    input.onchange = () => (k === 'level' ? typedLevel(Number(input.value)) : typed(k, input.value));
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (k === 'level') { typedLevel(Number(input.value)); return; } typed(k, input.value); if (st && st.edit) return; if (P.stepOf(st) === 3) add(); else focusPick(); } };
    const span = el('span', {}), lab = el('label', { className: 'dome-field' }, span, input);
    boxes.set(k, input); labels.set(k, { lab, span }); box.append(lab);
  }
  const addBtn = el('button', { type: 'button', className: 'btn-plot', 'data-dome-place-act': 'add', onclick: () => add() }, t('dome.place.add'));
  const againBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-place-act': 'again', onclick: () => { if (st) { st = P.newPlacement(st.kind, o.result()); warn.textContent = ''; paint(); } } }, t('dome.place.again'));
  const cancelBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-place-act': 'cancel', onclick: () => cancel() }, t('dome.place.cancel'));
  // FX.576: an opening picked up: Done ends the tool, Remove asks first
  const doneBtn = el('button', { type: 'button', className: 'btn-plot', 'data-dome-place-act': 'done', hidden: true, onclick: () => cancel() }, t('dome.edit.done'));
  const removeBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-place-act': 'remove', hidden: true, onclick: () => { askedRemove = true; paint(); sureYes.focus(); } }, t('dome.edit.remove'));
  const sureText = el('span', { 'aria-live': 'polite' });
  const sureYes = el('button', { type: 'button', className: 'btn-plot', 'data-dome-place-act': 'remove-yes', onclick: () => removeNow() }, t('dome.edit.remove.yes'));
  const sureNo = el('button', { type: 'button', className: 'btn-line', 'data-dome-place-act': 'remove-no', onclick: () => { askedRemove = false; paint(); } }, t('dome.edit.remove.no'));
  const sure = el('div', { className: 'dome-place-sure', 'data-dome-place-sure': '', role: 'alertdialog', hidden: true }, sureText, sureYes, sureNo);
  const heightsNote = el('p', { className: 'dome-note dome-warn' }, t('dome.place.starts'));
  const levelWhy = el('p', { className: 'dome-note', 'data-dome-place-levelwhy': '', 'aria-live': 'polite' });
  const viewHome = el('div', {});
  const card = el('div', { className: 'dome-place-card', 'data-dome-place-card': '', hidden: true }, title, how, viewHome, box, levelWhy, heightsNote, warn, sure, el('div', { className: 'dome-row' }, addBtn, againBtn, doneBtn, removeBtn, cancelBtn));
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (askedRemove) { askedRemove = false; paint(); } else cancel(); }
    else if (e.key === 'Delete' && st && st.edit && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) { e.preventDefault(); askedRemove = true; paint(); sureYes.focus(); }
  });
  // i18n-ignore: CSS class prefix
  const startBtns = P.PLACE_KINDS.map((k) => el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'place-' + k, onclick: () => start(k) }, el('i', { className: 'bi bi-' + (k === 'entry' ? 'door-open' : 'umbrella'), 'aria-hidden': 'true' }), ' ' + t('dome.place.start.' + k)));
  const note = el('p', { className: 'dome-note', 'data-dome-place-said': '', 'aria-live': 'polite' });
  const node = el('div', { className: 'dome-place', 'data-dome-placetool': '' }, el('p', { className: 'dome-note' }, t('dome.place.help')), el('div', { className: 'dome-row' }, ...startBtns), card, note);

  const system = () => o.sys();
  const unitField = (k) => (k === 'out' ? 'width' : k);
  const shownValue = (k, v) => (v === null || v === undefined ? '' : k === 'az' ? String(Math.round(v * 10) / 10) : U.tidy(U.toShown(unitField(k), v, system())));
  const lengthText = (mm) => shownValue('width', mm) + ' ' + U.fieldUnit('width', system(), 'mm');
  const problemText = (p) => (p ? (p.code === 'input' ? t('dome.place.badfigure') : t('dome.problem.' + p.code, p.vars)) : t('dome.place.refused'));

  function typed(k, text) {
    if (!st) return;
    const s = String(text).trim();
    st = P.typeFigure(o.result(), st, k, k === 'head' ? s : s === '' ? null : k === 'az' ? Number(s) : U.fromShown(unitField(k), Number(s), system()));
    warn.textContent = ''; paint(true);
    if (st.edit) commitEdit();   // FX.576: a figure typed for an opening picked up is taken (and checked) at once, as in its row
  }
  /** 0.12 DOME.26: the Floor box. */
  function typedLevel(n) {
    if (!st) return;
    st = P.setLevel(o.result(), st, Number.isFinite(n) ? n : 0);
    warn.textContent = ''; paint(true);
    if (st.edit) commitEdit();
  }
  const focusPick = () => { const k = P.PICKS[P.stepOf(st)]; if (k) boxes.get(k).focus(); else addBtn.focus(); };

  /** The boxes, the words and every surface, from the state. */
  function paint(all = false) {
    if (!st) return;
    const v = P.liveValues(st), step = P.stepOf(st), edit = !!st.edit, nFloors = (o.result().design.floors || []).length;
    title.textContent = edit ? t('dome.edit.title', { n: st.edit.index + 1 }) : t('dome.place.title.' + st.kind) + (st.level > 0 ? ' ' + t('dome.o.level.n', { n: st.level }) : '');
    how.textContent = edit ? t(st.carry ? 'dome.edit.how.carry' : 'dome.edit.how') : step < 3 ? t('dome.place.how.' + (step === 2 ? 'out.' + st.kind : P.PICKS[step]), { n: step + 1 }) : t('dome.place.how.done');
    for (const [k, input] of boxes) {
      const { lab, span } = labels.get(k);
      lab.hidden = (k === 'sill' && (st.kind === 'entry' || (edit && st.edit.kind === 'door'))) || (k === 'out' && st.kind === 'plain') || (k === 'level' && !nFloors && !(st.level > 0));
      const unit = k === 'head' || k === 'level' ? '' : k === 'az' ? '°' : U.fieldUnit(unitField(k), system(), 'mm');
      span.textContent = k === 'level' ? t('dome.o.level') : t('dome.place.f.' + (k === 'out' ? 'out.' + (st.kind === 'plain' ? 'awning' : st.kind) : k)) + (unit ? ' (' + unit + ')' : '');
      if (k === 'level') {
        const want = Array.from({ length: Math.max(nFloors, st.level || 0) + 1 }, (_, n) => String(n));
        if (input.options.length !== want.length) input.replaceChildren(...want.map((n) => el('option', { value: n }, n === '0' ? t('dome.o.level.0') : t('dome.o.level.n', { n }))));
        if (all || document.activeElement !== input) input.value = String(st.level || 0);
      } else if (all || document.activeElement !== input) input.value = k === 'head' ? v.head : shownValue(k, v[k]);
      if (!edit && P.PICKS.indexOf(k) === step && step < 3) lab.setAttribute('data-now', ''); else lab.removeAttribute('data-now');
    }
    addBtn.hidden = againBtn.hidden = edit; doneBtn.hidden = removeBtn.hidden = !edit; cancelBtn.hidden = edit;
    sure.hidden = !(edit && askedRemove); if (edit && askedRemove) sureText.textContent = t('dome.edit.remove.ask', { n: st.edit.index + 1 });
    addBtn.disabled = step < 3;
    const ready = o.host ? o.host.ready(o.result()) : '';
    if (modes.model) { modes.model.disabled = !!ready; modeWhy.textContent = ready || ''; }
    const line = [v.az !== null ? t('dome.place.f.az') + ' ' + shownValue('az', v.az) + '°' : '', v.width !== null ? t('dome.place.f.width') + ' ' + lengthText(v.width) : '', v.out !== null && st.kind !== 'plain' ? t('dome.place.f.out.' + st.kind) + ' ' + lengthText(v.out) : ''].filter(Boolean).join('\n');
    const why = st.hover && !st.hover.ok && st.hover.why ? t('dome.place.why.' + st.hover.why) : '';
    hud.textContent = why ? (line ? line + '\n' : '') + why : line;
    if (mode === 'drawing') overlayDrawing(); else if (mode === '3d') draw3d(); else if (link) link.redraw();
    overlayPlan();
  }

  // ---- the drawing
  let svg = null, layer = null;
  function buildDrawing() {
    const r = o.result();
    svg = o.planSvg(r);
    const u = P.mainUnit(r), R = (P.radiusOn(r, 0, 0) || r.design.diameter / 2) * 1.0 + 3500;
    const vb = svg.getAttribute('viewBox').split(/\s+/).map(Number), half = Math.max(R, Math.min(Math.max(vb[2], vb[3]) / 2, R * 1.5));
    svg.setAttribute('viewBox', [u.cx - half, -u.cy - half, 2 * half, 2 * half].join(' '));
    layer = document.createElementNS(NS, 'g'); layer.setAttribute('data-dome-place-overlay', ''); svg.append(layer);
    surface.replaceChildren(svg, hud);
    const at = (e) => { const m = svg.getScreenCTM(); if (!m) return null; const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return [q.x, -q.y]; };
    let down = null, drag = null;
    /** How far (mm) a pointer may be from a line and still mean it: about 14 screen pixels. */
    const tol = () => { const vbw = svg.viewBox.baseVal.width, px = svg.getBoundingClientRect().width || 1; return Math.max(60, (vbw * 14) / px); };
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = [e.clientX, e.clientY]; e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      const p = at(e);
      if (st && st.edit) {   // FX.576: a grip changes the width; the opening (or another one) is picked up and carried
        drag = null;
        if (!p) return;
        const r = o.result(), g = P.gripAt(r, st, p, Math.min(tol() * 0.6, st.width / 4));   // a grip is hit nearer than the opening's own body
        if (g) { drag = { kind: 'grip' }; return; }
        const hits = P.openingHits(r, o.raw(), p, tol() * 0.6);
        if (hits.length) { if (hits[0] !== st.edit.index && !hits.includes(st.edit.index)) selectEdit(hits[0]); else if (!hits.includes(st.edit.index)) selectEdit(hits[0]); drag = { kind: 'move' }; }
        return;
      }
      if (p && e.pointerType === 'touch') move(p);
    });
    svg.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (!p) return;
      if (st && st.edit) {
        if (drag && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) >= 4) {
          drag.moved = true;
          if (drag.kind === 'move') { st = P.editMove(o.result(), st, p); paint(); }
          else { const f = P.widthFigure(o.result(), st, p); st = { ...st, width: f.value, hover: null }; paint(); }
        } else if (!drag) svg.style.cursor = P.gripAt(o.result(), st, p, Math.min(tol() * 0.6, st.width / 4)) ? 'ew-resize' : P.openingHits(o.result(), o.raw(), p, tol() * 0.6).length ? 'grab' : 'crosshair';
        return;
      }
      move(p);
    });
    svg.addEventListener('pointerup', (e) => {
      if (!down) return;
      const d = drag, moved = d && d.moved; down = null; drag = null;
      const p = at(e);
      if (st && st.edit) {
        if (!d || !moved) { st = { ...st, hover: null }; paint(); return; }   // a click only picks it
        if (d.kind === 'move') { const f = p ? P.editFigure(o.result(), st, p) : null; if (f && f.ok) st = { ...st, az: f.value, hover: null }; else { st = { ...st, hover: null }; paint(); return; } }
        commitEdit(); return;
      }
      if (p) click(p);
    });
    svg.addEventListener('pointercancel', () => { down = null; drag = null; if (st && st.edit) { st = { ...st, hover: null }; paint(); } });
  }
  function overlayDrawing() {
    if (!layer || !st) return;
    layer.replaceChildren(...P.placeOutline(o.result(), st).plan.map((l) => {
      const n = document.createElementNS(NS, l.closed ? 'polygon' : 'polyline');
      n.setAttribute('points', l.pts.map((q) => q[0].toFixed(1) + ',' + (-q[1]).toFixed(1)).join(' '));
      if (l.dashed) n.setAttribute('data-dashed', '');
      return n;
    }));
    if (st.edit) layer.append(gripsGroup(svg));
  }
  /** The two grips of an opening picked up (circles at the two sides on the shell face; the figures are in the dome's axes, y drawn down). */
  function gripsGroup(svgNode, attr = 'data-dome-place-grips') {
    const g = document.createElementNS(NS, 'g'); g.setAttribute(attr, '');
    const vb = svgNode && svgNode.viewBox.baseVal, r = vb ? Math.max(vb.width, vb.height) / 90 : 60;
    for (const q of P.gripPoints(o.result(), P.liveValues(st))) {
      const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', q[0].toFixed(1)); c.setAttribute('cy', (-q[1]).toFixed(1)); c.setAttribute('r', r.toFixed(1)); g.append(c);
    }
    return g;
  }

  // ---- the 3D picture
  let canvas = null, items = null, tris = [], frame = {}, ro = null;
  const view = { yaw: -0.6, pitch: 0.75, zoom: 0.78, cut: false };
  function build3d() {
    canvas = el('canvas', { 'data-dome-place-3d': '', role: 'img', 'aria-label': t('dome.view3d.label') });
    items = tessElements(o.result().built.elements.filter((e) => e.key !== 'membrane' && e.material !== 'membrane'), { maxTriangles: 9000, segments: 64 }).items;
    surface.replaceChildren(canvas, hud);
    let drag = null;
    const at = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * (frame.w / b.width), (e.clientY - b.top) * (frame.h / b.height)]; };
    /** The plan point a screen point means for the pick being asked: on the shell for the first, on the level the figure is measured at for the others. */
    const meant = (e) => {
      const [x, y] = at(e), step = st.edit ? 0 : P.stepOf(st);
      if (step === 0) { const q = surfacePoint(tris, x, y); return q ? [q[0], q[1]] : null; }
      const q = planePoint(frame, x, y, step === 1 ? P.zSill(st) : P.outHeight(st));
      return q ? [q[0], q[1]] : null;
    };
    canvas.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false }; e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic */ } });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        drag.moved = true; view.yaw = drag.yaw + (e.clientX - drag.x) * 0.01; view.pitch = Math.max(0.2, Math.min(1.5, drag.pitch + (e.clientY - drag.y) * 0.01)); draw3d(); return;
      }
      if (!st || (!st.edit && P.stepOf(st) > 2)) return;
      const p = meant(e);
      if (p) move(p); else if (st.hover) { st = { ...st, hover: null }; paint(); }
    });
    canvas.addEventListener('pointerup', (e) => { const d = drag; drag = null; if (!d || d.moved || !st || (!st.edit && P.stepOf(st) > 2)) return; const p = meant(e); if (p) click(p); else { warn.textContent = t('dome.place.why.miss'); } });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    if (typeof ResizeObserver !== 'undefined') { ro?.disconnect(); ro = new ResizeObserver(() => draw3d()); ro.observe(surface); }
    draw3d();
  }
  function draw3d() {
    if (!canvas || !items || !st || mode !== '3d') return;
    const w = Math.round(surface.clientWidth), h = Math.round(surface.clientHeight);
    if (w < 10 || h < 10) return;
    const dpr = Math.max(1, Math.min(1.5, Math.sqrt(4e6 / (w * h))));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(canvas.width, canvas.height);
    frame = {}; tris = projectItems(items, view, w, h, frame);
    rasterize(tris, img.data, canvas.width, canvas.height, canvas.width / w);
    ctx.putImageData(img, 0, 0);
    ctx.save(); ctx.scale(canvas.width / w, canvas.height / h); ctx.strokeStyle = '#1d5fd1'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    for (const l of P.placeOutline(o.result(), st).space) {
      ctx.beginPath(); l.pts.forEach((q, i) => { const s = projectPoint(frame, q); if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); if (l.closed) ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
    // for the tests and a lab pass: where a point of the model shows on this picture
    canvas.domeProject = (q) => { const s = projectPoint(frame, q), b = canvas.getBoundingClientRect(); return [b.left + s[0] * (b.width / frame.w), b.top + s[1] * (b.height / frame.h)]; };
  }

  // ---- the host's own plan
  const controller = {
    result: () => o.result(), title: () => (st ? t('dome.place.title.' + st.kind) : ''),
    move: (p) => move(p), click: (p) => click(p),
    typed(text) {   // a figure typed in the host's own box is the pick being asked
      if (!st) return false;
      if (st.edit) { const n = Number(String(text).replace(',', '.')); if (!Number.isFinite(n)) return false; typed('az', String(n)); return true; }
      const k = P.PICKS[P.stepOf(st)];
      if (!k) { add(); return true; }
      const n = Number(String(text).replace(',', '.'));
      if (!Number.isFinite(n)) return false;
      typed(k, String(n));
      if (P.stepOf(st) === 3) add();
      return true;
    },
    cancel: () => cancel(),
    outline: () => (st ? { ...P.placeOutline(o.result(), st), hud: hud.textContent, how: how.textContent } : { plan: [], at: null, hud: '', how: '' }),
  };

  function setMode(m) {
    if (!st) return;
    if (m === 'model') {
      const why = o.host ? o.host.ready(o.result()) : 'none';
      if (why) { modeWhy.textContent = why; return; }
    }
    if (link && m !== 'model') { const l = link; link = null; l.stop(); }
    mode = m;
    for (const [k, b] of Object.entries(modes)) b.setAttribute('aria-pressed', String(k === m));
    surface.hidden = m === 'model';
    ro?.disconnect(); canvas = null; svg = null; layer = null;
    if (m === 'model') {
      o.closeWindow();   // the host's plan is behind the step window
      host();
      surface.replaceChildren();
      link = o.host.start(controller);
      followLevel(true);
    } else if (m === '3d') build3d(); else buildDrawing();
    paint();
  }
  /** Put the picking surface where it belongs: the step window's preview place, else in the card. */
  function host() {
    const w = o.window();
    if (w && !w.closed) { w.go('openings'); w.toolView(viewNode); }
    else viewHome.replaceChildren(viewNode);
    viewNode.hidden = false;
  }

  function move(p) {
    if (!st) return;
    followLevel();
    st = st.edit ? (st.carry ? P.editMove(o.result(), st, p) : st) : P.movePointer(o.result(), st, p); paint();
  }
  function click(p) {
    if (st && st.edit) {   // FX.576, on a plan with no dragging (the host's own): the first click picks an opening up, the next puts it down
      const r = o.result();
      if (!st.carry) { const hits = P.openingHits(r, o.raw(), p, 300); if (hits.length) selectEdit(hits.includes(st.edit.index) ? st.edit.index : hits[0], true); else warn.textContent = t('dome.edit.nohit'); return; }
      const f = P.editFigure(r, st, p);
      if (!f.ok) { warn.textContent = t('dome.place.why.' + f.why); return; }
      st = { ...st, az: f.value, hover: null }; commitEdit(); return;
    }
    if (!st || P.stepOf(st) > 2) return;
    const before = P.stepOf(st);
    st = P.clickPoint(o.result(), st, p);
    warn.textContent = '';
    paint(true);
    if (before === 2 && P.stepOf(st) === 3) add();
  }

  function add() {
    if (!st || P.stepOf(st) < 3) return;
    const v = P.verifyPlacement(o.raw(), o.spec(), st);
    if (!v.ok) { warn.textContent = problemText(v.problem) + ' ' + t('dome.place.tryagain'); st = { ...st, out: null, hover: null }; paint(true); return; }
    const kind = st.kind, onModel = mode === 'model', remark = v.problem ? ' ' + problemText(v.problem) : '';
    stop();
    o.apply(v.patch, v.n - 1);
    const done = t('dome.place.done.' + kind, { n: v.n }) + remark;
    note.textContent = done + (onModel ? '' : ' ' + t('dome.place.thenplace'));
    said = note.textContent;
    if (onModel && o.host) o.host.update(done);
  }

  // ---- FX.576: an opening of the list picked up again
  /** The opening is taken (and checked) as its figures stand now: one change to the design's own list. The design is built again and the card follows it. */
  function commitEdit() {
    if (!st || !st.edit) return;
    const idx = st.edit.index, v = P.verifyEdit(o.raw(), o.spec(), st);
    if (!v.ok) { warn.textContent = problemText(v.problem) + ' ' + t('dome.edit.reverted'); resync(idx); return; }
    warn.textContent = ''; askedRemove = false;
    const onModel = mode === 'model';
    o.apply(v.patch, idx);
    resync(idx);
    const done = t('dome.edit.said', { n: idx + 1 }) + (v.problem ? ' ' + problemText(v.problem) : '');
    note.className = 'dome-note'; note.textContent = done; said = done;
    if (onModel && o.host) o.host.update(done);
  }
  /** The card's figures again from the design's own list (after a change, a refusal, or the design being built again). */
  function resync(idx) {
    const n = st ? P.placementFrom(o.result(), o.raw(), idx) : null;
    if (!n) { stop(); return; }
    st = { ...n, carry: false }; paint(true); select(idx);
  }
  function select(i) { if (typeof o.onSelect === 'function') { try { o.onSelect(i); } catch (e) { console.error(e); } } }
  /** Pick opening i up (another one while one is picked). carry: on a plan with no dragging the next click puts it down. */
  function selectEdit(i, carry = false) {
    const n = P.placementFrom(o.result(), o.raw(), i);
    if (!n) return;
    st = { ...n, carry }; askedRemove = false; warn.textContent = '';
    paint(true); select(i);
  }
  function removeNow() {
    if (!st || !st.edit) return;
    const idx = st.edit.index, list = P.listOf(o.raw()).filter((_, j) => j !== idx).map((x) => ({ ...x }));
    askedRemove = false; stop();
    o.apply({ openings: list }, Math.max(0, idx - 1));
    note.className = 'dome-note'; note.textContent = t('dome.edit.removed', { n: idx + 1 }); said = note.textContent;
  }
  function startEdit(i) {
    const r = o.result();
    if (r.design.shape === 'torus') { note.className = 'dome-note dome-warn'; note.textContent = t('dome.edit.noring'); return; }
    const n = P.placementFrom(r, o.raw(), i);
    if (!n) return;
    if (st && !st.edit) stop();
    const had = !!st;
    note.className = 'dome-note'; note.textContent = ''; said = null; askedRemove = false;
    st = { ...n, carry: mode === 'model' };
    if (!had || !card.isConnected || card.hidden) {
      card.hidden = false;
      for (const b of startBtns) b.disabled = true;
      host();
      setMode(mode === 'model' ? (o.host && !o.host.ready(r) ? 'model' : 'drawing') : mode);
    } else paint(true);
    const det = node.closest('details'); if (det && !det.open) det.open = true;
    card.scrollIntoView({ block: 'nearest' });
    select(i);
  }
  /** In a model whose plan is being worked on, the floor of the plan latches: an opening placed there is on that floor (DOME.26). */
  function followLevel(force = false) {
    if (!st || st.edit || !o.host || typeof o.host.level !== 'function' || (mode !== 'model' && !force)) return;
    let L = null; try { L = o.host.level(o.result()); } catch { L = null; }
    if (!L || typeof L.level !== 'number') return;
    if (L.level !== (st.level || 0)) { st = P.setLevel(o.result(), st, L.level); warn.textContent = ''; }
    levelWhy.textContent = L.why ? t('dome.place.level.' + L.why) : L.level > 0 ? t('dome.place.level.model') : '';
  }
  // the panel's own plan picture: an opening in it is clickable (the card then comes up with it picked)
  let planNode = null, planDown = null;
  const planTol = (node) => { const vb = node.viewBox.baseVal.width, px = node.getBoundingClientRect().width || 1; return Math.max(60, (vb * 14) / px); };
  function attachPlan(svgNode) {
    planNode = svgNode || null;
    if (!planNode) return;
    const at = (e) => { const m = planNode.getScreenCTM(); if (!m) return null; const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return [q.x, -q.y]; };
    const over = (p) => { const r = o.result(); if (!r || r.design.shape === 'torus') return []; try { return P.openingHits(r, o.raw(), p, planTol(planNode) * 0.6); } catch { return []; } };
    planNode.addEventListener('pointerdown', (e) => { if (e.button === 0) planDown = [e.clientX, e.clientY]; });
    planNode.addEventListener('pointermove', (e) => { const p = at(e); planNode.style.cursor = p && over(p).length ? 'pointer' : ''; });
    planNode.addEventListener('pointerup', (e) => {
      if (!planDown) return;
      const moved = Math.hypot(e.clientX - planDown[0], e.clientY - planDown[1]) >= 6; planDown = null;
      if (moved || (st && !st.edit)) return;   // a placing in progress owns the clicks
      const p = at(e); if (!p) return;
      const hits = over(p); if (!hits.length) return;
      const cur = st && st.edit ? st.edit.index : -1;
      startEdit(hits.includes(cur) ? hits[(hits.indexOf(cur) + 1) % hits.length] : hits[0]);
    });
    overlayPlan();
  }
  function overlayPlan() {
    if (!planNode) return;
    planNode.querySelector('[data-dome-edit-overlay]')?.remove();
    if (!st || !st.edit) return;
    const g = document.createElementNS(NS, 'g'); g.setAttribute('data-dome-edit-overlay', '');
    for (const l of P.placeOutline(o.result(), st).plan) {
      const n = document.createElementNS(NS, l.closed ? 'polygon' : 'polyline');
      n.setAttribute('points', l.pts.map((q) => q[0].toFixed(1) + ',' + (-q[1]).toFixed(1)).join(' '));
      if (l.dashed) n.setAttribute('data-dashed', '');
      g.append(n);
    }
    g.append(gripsGroup(planNode, 'data-dome-edit-grips'));
    planNode.append(g);
  }

  function stop() {
    const l = link; link = null; if (l) l.stop();
    ro?.disconnect(); canvas = null; svg = null; layer = null; items = null;
    const wasEdit = !!(st && st.edit);
    st = null; askedRemove = false; card.hidden = true; viewNode.hidden = true; surface.replaceChildren(); warn.textContent = ''; levelWhy.textContent = '';
    overlayPlan(); if (wasEdit) select(null);
    const w = o.window();
    if (w && !w.closed) w.toolView(null);
    for (const b of startBtns) b.disabled = false;
  }
  function cancel() { if (!st) return; stop(); note.textContent = ''; }
  function start(kind) {
    const r = o.result(), no = P.placeRefusal(r);
    if (st) stop();
    if (no) { note.className = 'dome-note dome-warn'; note.textContent = t('dome.place.no.' + no); return; }
    note.className = 'dome-note'; note.textContent = ''; said = null;
    st = P.newPlacement(kind, r);
    askedRemove = false;
    card.hidden = false;
    for (const b of startBtns) b.disabled = true;
    host();
    setMode(mode === 'model' ? 'drawing' : mode);
    card.scrollIntoView({ block: 'nearest' });
  }

  return {
    node, start, startEdit, attachPlan, cancel, controller,
    get active() { return !!st; }, get state() { return st; }, get editing() { return st && st.edit ? st.edit.index : null; },
    /** The design was built again (a box elsewhere, the units): the surfaces follow it. */
    update() { if (!st) return; if (st.edit) { if (o.result().design.shape === 'torus') { stop(); note.textContent = t('dome.edit.noring'); return; } const n = P.placementFrom(o.result(), o.raw(), st.edit.index); if (!n) { stop(); return; } st = { ...n, carry: st.carry }; if (mode === 'drawing') buildDrawing(); else if (mode === '3d') build3d(); paint(true); return; } const no = P.placeRefusal(o.result()); if (no) { stop(); note.textContent = t('dome.place.no.' + no); return; } if (mode === 'drawing') buildDrawing(); else if (mode === '3d') build3d(); paint(); },
    /** After a redraw of the panel the last line said stays. */
    keep() { if (said) note.textContent = said; },
  };
}

// ---- 0.12.1 FX.577: the words on the dome's drawing, in screen pixels (the pure parts are picturelabels.js)
const mk = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

export function mountLabels(svg, labels, hits = [], { px = LABEL_PX } = {}) {
  const g = mk('g', { 'data-dome-labels': '' });
  const items = labels.map((l) => {
    const text = mk('text', { 'text-anchor': l.ha === 'left' || l.ha === 'start' ? 'start' : l.ha === 'right' || l.ha === 'end' ? 'end' : 'middle', 'data-dome-label': '', 'data-layer': l.layer || '' });
    text.textContent = l.text;
    if (l.ink) text.setAttribute('fill', l.ink);
    const lead = mk('line', { 'data-dome-leader': '', stroke: 'currentColor', opacity: '.55' }), dot = mk('circle', { 'data-dome-dot': '', fill: 'currentColor', opacity: '.6' });
    const tip = l.tip || l.text;
    for (const n of [text, dot]) { n.setAttribute('data-tip', tip); }
    g.append(lead, dot, text);
    return { l, text, lead, dot };
  });
  const hitNodes = hits.map((h) => {
    const n = mk('polyline', { points: h.pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' '), fill: 'none', stroke: 'transparent', 'data-tip': h.tip, 'data-dome-hit': '' });
    g.append(n);
    return n;
  });
  const tipG = mk('g', { 'data-dome-tip': '', 'pointer-events': 'none', hidden: '' }), tipBox = mk('rect', { rx: 3 }), tipText = mk('text', { 'text-anchor': 'start' });
  tipBox.setAttribute('style', 'fill:var(--bg,Canvas);stroke:currentColor;opacity:.96'); tipText.setAttribute('fill', 'currentColor');
  tipG.append(tipBox, tipText); tipG.style.display = 'none';
  svg.append(g, tipG);
  let scale = 1;
  const unit = (n) => n / scale;

  function layout() {
    const vb = svg.viewBox.baseVal, cw = svg.clientWidth, ch = svg.clientHeight;
    if (!vb || !vb.width || !cw || !ch) return;
    scale = Math.min(cw / vb.width, ch / vb.height);
    const fs = unit(px), halo = unit(3);
    const boxes = [];
    for (const it of items) {
      it.text.setAttribute('font-size', fs.toFixed(2)); it.text.setAttribute('x', it.l.x); it.text.setAttribute('y', it.l.y);
      it.text.setAttribute('style', 'paint-order:stroke;stroke:var(--bg,Canvas);stroke-width:' + halo.toFixed(2) + 'px;stroke-linejoin:round');
      it.text.removeAttribute('display');
      const b = it.text.getBBox();
      // a label never runs out of the picture: moved in sideways when it would
      let dx = 0;
      if (b.x < vb.x) dx = vb.x - b.x; else if (b.x + b.width > vb.x + vb.width) dx = vb.x + vb.width - (b.x + b.width);
      if (dx) it.text.setAttribute('x', it.l.x + dx);
      it.dx = dx;
      boxes.push({ x: b.x + dx, y: b.y, w: b.width, h: b.height });
    }
    const where = arrange(boxes, { gap: unit(2) });
    items.forEach((it, i) => {
      const w = where[i], b = boxes[i], r = unit(3);
      it.dot.setAttribute('r', r.toFixed(2)); it.dot.setAttribute('cx', it.l.x); it.dot.setAttribute('cy', it.l.y);
      if (w.shift === null) { it.text.setAttribute('display', 'none'); it.lead.setAttribute('display', 'none'); it.dot.removeAttribute('display'); return; }   // no room: a dot, the tip is on it
      const dy = w.shift * b.h;
      it.text.setAttribute('y', it.l.y + dy);
      if (w.shift !== 0) { it.lead.setAttribute('x1', it.l.x); it.lead.setAttribute('y1', it.l.y); it.lead.setAttribute('x2', it.l.x + (it.dx || 0) * 0.5); it.lead.setAttribute('y2', it.l.y + dy - b.h * 0.3); it.lead.setAttribute('stroke-width', unit(1).toFixed(3)); it.lead.removeAttribute('display'); it.dot.removeAttribute('display'); }
      else { it.lead.setAttribute('display', 'none'); it.dot.setAttribute('display', 'none'); }
    });
    for (const n of hitNodes) n.setAttribute('stroke-width', unit(16).toFixed(2));
  }

  function at(e) {
    const m = svg.getScreenCTM();
    if (!m) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [q.x, q.y];
  }
  function showTip(text, p) {
    const vb = svg.viewBox.baseVal, fs = unit(px);
    tipText.setAttribute('font-size', fs.toFixed(2)); tipText.textContent = text;
    tipG.style.display = '';
    const pad = unit(5);
    tipText.setAttribute('x', 0); tipText.setAttribute('y', 0);
    const b = tipText.getBBox(), w = b.width + 2 * pad, h = b.height + 2 * pad;
    let x = p[0] + unit(12), y = p[1] - unit(12) - h;
    if (x + w > vb.x + vb.width) x = p[0] - unit(12) - w;
    x = Math.max(vb.x + unit(2), x); y = Math.max(vb.y + unit(2), Math.min(y, vb.y + vb.height - h - unit(2)));
    tipBox.setAttribute('x', x); tipBox.setAttribute('y', y); tipBox.setAttribute('width', w); tipBox.setAttribute('height', h); tipBox.setAttribute('stroke-width', unit(1).toFixed(3));
    tipText.setAttribute('x', x + pad - b.x); tipText.setAttribute('y', y + pad - b.y);
  }
  const hideTip = () => { tipG.style.display = 'none'; };
  const tipOf = (e) => { const n = e.target && e.target.closest ? e.target.closest('[data-tip]') : null; return n ? n.getAttribute('data-tip') : null; };
  svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const t = tipOf(e), p = at(e); if (t && p) showTip(t, p); else hideTip(); });
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') hideTip(); });   // a touch ends with a leave: the tip stays until the next tap elsewhere
  svg.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; const t = tipOf(e), p = at(e); if (t && p) showTip(t, p); else hideTip(); });   // a tap shows it, a tap elsewhere hides it
  let ro = null;
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(() => layout()); ro.observe(svg); }
  layout();
  return { layout, destroy() { ro?.disconnect(); g.remove(); tipG.remove(); } };
}

