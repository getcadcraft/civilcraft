/* SPDX-License-Identifier: Apache-2.0 */
/**
 * draw.js — a closure's splice diagram as plain entities (0.12 EC.3). DOM-free, millimetres, y up, origin at the lower left corner.
 * One line per splice: the fiber of the first cable on the left, the fiber of the second on the right, a mark in the middle (a circle for a
 * fusion splice, a square for a mechanical one, nothing for a fiber that passes through uncut), grouped by tray.
 *   planEnts(matrix, words) → { ents: [{ type, layer, …, ink? }], w, h }     layers FIBER-PLAN (lines), FIBER-TEXT
 *   words = { title, tray, fusion, mechanical, express, colors: { key: word }, tube, fiber }
 */
import { INK } from './data.js';

const L = (x1, y1, x2, y2, ink) => ({ type: 'line', layer: 'FIBER-PLAN', x1, y1, x2, y2, ink });
const T = (x, y, h, s, ha = 'left') => ({ type: 'text', layer: 'FIBER-TEXT', x, y, h, s: String(s), ha });
export const LAYERS = { 'FIBER-PLAN': { color: 4, lineweight: 0.25 }, 'FIBER-TEXT': { color: 7, lineweight: 0.18 } };

export function planEnts(m, words = {}) {
  const th = 2.5, pitch = 5, colW = 78, mid = 44, W = colW * 2 + mid;
  const col = (k) => (words.colors && words.colors[k]) || k;
  const label = (f) => f.name + '  ' + (words.tube || 'T') + f.tube + ' ' + col(f.tubeColor) + (f.tubeTracer ? '*' : '') + '  ' + (words.fiber || 'F') + f.place + ' ' + col(f.color) + (f.tracer ? '*' : '');
  const trays = [...new Set(m.rows.map((r) => r.tray))];
  const H = 14 + trays.length * 7 + m.rows.length * pitch + 6;
  const ents = [];
  let y = H - 6;
  ents.push(T(0, y, th * 1.4, words.title || ''));
  y -= 8;
  for (const tray of trays) {
    ents.push(T(0, y, th, (words.tray || 'Tray') + ' ' + tray));
    ents.push(L(0, y - 2, W, y - 2));
    y -= 7;
    for (const r of m.rows.filter((x) => x.tray === tray)) {
      ents.push(T(colW - 2, y, th, label(r.a), 'right'));
      ents.push(L(colW, y, colW + mid / 2 - 1.5, y, INK[r.a.color]));
      ents.push(L(colW + mid / 2 + 1.5, y, colW + mid, y, INK[r.b.color]));
      const cx = colW + mid / 2;
      if (r.type === 'fusion') ents.push({ type: 'circle', layer: 'FIBER-PLAN', cx, cy: y, r: 1.5 });
      else if (r.type === 'mechanical') ents.push({ type: 'poly', layer: 'FIBER-PLAN', closed: true, pts: [[cx - 1.5, y - 1.5], [cx + 1.5, y - 1.5], [cx + 1.5, y + 1.5], [cx - 1.5, y + 1.5]].map(([px, py]) => ({ x: px, y: py })) });
      else ents.push(L(cx - 1.5, y, cx + 1.5, y));
      ents.push(T(colW + mid + 2, y, th, label(r.b)));
      y -= pitch;
    }
  }
  const c = m.counts;
  ents.push(T(0, 1, th * 0.9, [c.fusion + ' ' + (words.fusion || 'fusion'), c.mechanical + ' ' + (words.mechanical || 'mechanical'), c.express + ' ' + (words.express || 'express')].join('  ·  ')));
  return { ents, w: W, h: H };
}
