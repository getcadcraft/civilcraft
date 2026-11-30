/* SPDX-License-Identifier: Apache-2.0 */
/**
 * drawing.js — a block diagram as neutral drawing entities (0.12 EC.14; DOM-free), for a host that can draw: boxes, their names, the wires.
 *   LAYERS · sheetEnts(diagram, label(block) → text) → [{ type: 'poly' | 'line' | 'text', layer, … }]   (units: the editor's, y up; a block is 76 × 40)
 *   wirePath(diagram, wire) → [[x, y], …] in the editor's coordinates (y down): the same route the panel draws.
 */
import { blocks as B } from '../sys/index.js';

export const BW = 76, BH = 40;
export const LAYERS = { 'BLOCKDIAGRAM-BLOCKS': { color: 7 }, 'BLOCKDIAGRAM-WIRES': { color: 5 }, 'BLOCKDIAGRAM-TEXT': { color: 7 } };
export const inPort = (b, i) => [b.pos[0], b.pos[1] + BH * (i + 1) / (B.inputCount(b.type, b.params) + 1)];
export const outPort = (b) => [b.pos[0] + BW, b.pos[1] + BH / 2];

export function wirePath(d, w) {
  const a = d.blocks.find((b) => b.id === w.from), b = d.blocks.find((x) => x.id === w.to); if (!a || !b) return [];
  const [x1, y1] = outPort(a), [x2, y2] = inPort(b, w.port);
  if (x2 >= x1 + 16) { const mid = Math.round((x1 + x2) / 2); return [[x1, y1], [mid, y1], [mid, y2], [x2, y2]]; }
  const below = Math.max(a.pos[1], b.pos[1]) + BH + 14 + 6 * (w.port || 0);
  return [[x1, y1], [x1 + 12, y1], [x1 + 12, below], [x2 - 12, below], [x2 - 12, y2], [x2, y2]];
}
export function sheetEnts(d, label = (b) => b.type) {
  const out = [], f = (p) => [p[0], -p[1]];
  for (const b of d.blocks) {
    const [x, y] = b.pos;
    out.push({ type: 'poly', layer: 'BLOCKDIAGRAM-BLOCKS', closed: true, pts: [[x, y], [x + BW, y], [x + BW, y + BH], [x, y + BH]].map(f) });
    out.push({ type: 'text', layer: 'BLOCKDIAGRAM-TEXT', at: f([x + BW / 2, y + BH / 2 - 5]), h: 7, s: String(label(b)).slice(0, 40) });
    out.push({ type: 'text', layer: 'BLOCKDIAGRAM-TEXT', at: f([x + BW / 2, y + BH / 2 + 9]), h: 5, s: b.id });
  }
  for (const w of d.wires) { const p = wirePath(d, w); if (p.length) out.push({ type: 'poly', layer: 'BLOCKDIAGRAM-WIRES', closed: false, pts: p.map(f) }); }
  return out;
}
