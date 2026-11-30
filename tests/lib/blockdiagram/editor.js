/* SPDX-License-Identifier: Apache-2.0 */
/**
 * editor.js — the diagram canvas of the Block diagram panel (0.12 EC.14): blocks as boxes, wires as right-angled lines, in SVG.
 * Drag a block to move it (10-unit grid). Click an output port (right side), then an input port (left side) to draw a wire; a new wire to a
 * taken input replaces the old one. Click a block or a wire to select it. Everything it changes goes through the engine's own calls.
 *   mountEditor(host, { t, diagram() → d, label(block) → text, changed(kind), selected(sel) }) → { draw(), select(sel), selection(), pending() }
 *   sel = null | { block: id } | { wire: { to, port } }
 */
import { blocks as B } from '../sys/index.js';
import { BW, BH, inPort, outPort, wirePath } from './drawing.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (name, attrs = {}, text = null) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== null) n.textContent = text; return n; };
const GROUP_INK = { source: '#2e9e5b', math: '#7a8796', continuous: '#2f7ed8', discrete: '#b0489b', sink: '#c58a00' };

export function mountEditor(host, o) {
  const svg = sv('svg', { class: 'bd-canvas', role: 'application', 'aria-label': o.t('blockdiagram.canvas.label'), tabindex: 0 });
  host.append(svg);
  let sel = null, from = null, drag = null;
  const point = (ev) => { const m = svg.getScreenCTM(); if (!m) return [0, 0]; const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()); return [p.x, p.y]; };
  const pick = (s) => { sel = s; o.selected(sel); draw(); };

  function draw() {
    const d = o.diagram(); svg.replaceChildren();
    let x0 = 0, y0 = 0, x1 = 300, y1 = 150;
    for (const b of d.blocks) { x0 = Math.min(x0, b.pos[0] - 20); y0 = Math.min(y0, b.pos[1] - 20); x1 = Math.max(x1, b.pos[0] + BW + 30); y1 = Math.max(y1, b.pos[1] + BH + 50); }
    svg.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    // natural size (1 unit = 1 px) inside a scrolling frame: squeezed to the width of a narrow side panel the labels were 4 px tall
    svg.style.width = (x1 - x0) + 'px'; svg.style.height = (y1 - y0) + 'px'; host.style.overflow = 'auto'; host.style.maxHeight = '24rem';
    const defs = sv('defs'), mk = sv('marker', { id: 'bd-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto' }); mk.append(sv('path', { d: 'M0 0L8 4L0 8z', fill: 'currentColor' })); defs.append(mk); svg.append(defs);
    for (const w of d.wires) {
      const p = wirePath(d, w); if (!p.length) continue;
      const pts = p.map((q) => q.join(',')).join(' '), on = sel && sel.wire && sel.wire.to === w.to && sel.wire.port === w.port;
      svg.append(sv('polyline', { points: pts, fill: 'none', stroke: on ? '#d9534f' : 'currentColor', 'stroke-width': on ? 2.2 : 1.2, 'marker-end': 'url(#bd-arrow)', 'data-bd-wire': w.from + '>' + w.to + ':' + w.port }));
      const hit = sv('polyline', { points: pts, fill: 'none', stroke: 'transparent', 'stroke-width': 9, style: 'cursor:pointer' });
      hit.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); pick({ wire: { to: w.to, port: w.port, from: w.from } }); });
      svg.append(hit);
    }
    for (const b of d.blocks) {
      const T = B.BLOCKS[b.type] || { group: 'math' }, on = sel && sel.block === b.id, g = sv('g', { 'data-bd-block': b.id, style: 'cursor:move' });
      g.append(sv('rect', { x: b.pos[0], y: b.pos[1], width: BW, height: BH, rx: 4, fill: on ? 'rgba(47,126,216,.18)' : 'rgba(128,128,128,.10)', stroke: on ? '#2f7ed8' : GROUP_INK[T.group], 'stroke-width': on ? 2.2 : 1.4 }));
      g.append(sv('text', { x: b.pos[0] + BW / 2, y: b.pos[1] + 17, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: 'currentColor', 'pointer-events': 'none' }, String(o.label(b)).slice(0, 15)));
      g.append(sv('text', { x: b.pos[0] + BW / 2, y: b.pos[1] + 31, 'text-anchor': 'middle', 'font-size': 8.5, fill: 'currentColor', 'fill-opacity': 0.75, 'pointer-events': 'none' }, b.id));
      g.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); const p = point(ev); drag = { id: b.id, dx: p[0] - b.pos[0], dy: p[1] - b.pos[1], moved: false }; try { svg.setPointerCapture(ev.pointerId); } catch { /* a synthetic event */ } if (!(sel && sel.block === b.id)) { sel = { block: b.id }; o.selected(sel); draw(); } });
      svg.append(g);
      const n = B.inputCount(b.type, b.params);
      for (let i = 0; i < n; i++) {
        const [px, py] = inPort(b, i), c = sv('circle', { cx: px, cy: py, r: 5, fill: from ? '#2e9e5b' : 'var(--bs-body-bg,#fff)', stroke: 'currentColor', 'stroke-width': 1.2, 'data-bd-in': b.id + ':' + i, style: 'cursor:crosshair' });
        c.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); if (!from) { const w = d.wires.find((x) => x.to === b.id && x.port === i); if (w) pick({ wire: { to: b.id, port: i, from: w.from } }); return; } try { B.connect(d, from, b.id, i); o.changed('wire'); } catch { /* the engine refused: nothing changes */ } from = null; draw(); });
        svg.append(c);
        if (n > 1 && (b.type === 'sum' || b.type === 'product')) svg.append(sv('text', { x: px + 8, y: py + 3, 'font-size': 8, fill: 'currentColor', 'pointer-events': 'none' }, String(b.params[b.type === 'sum' ? 'signs' : 'ops'] || '')[i] || ''));
      }
      if (T.group !== 'sink') {
        const [px, py] = outPort(b), c = sv('circle', { cx: px, cy: py, r: 5, fill: from === b.id ? '#2e9e5b' : 'currentColor', stroke: 'currentColor', 'stroke-width': 1.2, 'data-bd-out': b.id, style: 'cursor:crosshair' });
        c.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); from = from === b.id ? null : b.id; o.pending && o.pending(from); draw(); });
        svg.append(c);
      }
    }
  }
  svg.addEventListener('pointermove', (ev) => {
    if (!drag) return; const d = o.diagram(), b = d.blocks.find((x) => x.id === drag.id); if (!b) return;
    const p = point(ev), nx = Math.round((p[0] - drag.dx) / 10) * 10, ny = Math.round((p[1] - drag.dy) / 10) * 10;
    if (nx !== b.pos[0] || ny !== b.pos[1]) { b.pos = [nx, ny]; drag.moved = true; draw(); }
  });
  const drop = () => { if (drag && drag.moved) o.changed('move'); drag = null; };
  svg.addEventListener('pointerup', drop); svg.addEventListener('pointercancel', drop);
  svg.addEventListener('pointerdown', () => { if (from) { from = null; o.pending && o.pending(null); } pick(null); });
  svg.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && from) { from = null; o.pending && o.pending(null); draw(); } });
  draw();
  return { draw, select: (s) => { sel = s; draw(); }, selection: () => sel, pending: () => from, startWire: (id) => { from = id; draw(); } };
}
