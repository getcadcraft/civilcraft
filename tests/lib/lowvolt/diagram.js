/* SPDX-License-Identifier: Apache-2.0 */
/**
 * diagram.js — the tree as a single-line diagram in neutral entities (0.12 EC.12; DOM-free), drawn by the panel as a picture and by a host as
 * real drawing entities. Units are millimetres on paper; y up. A board is a horizontal bar; each circuit hangs from it; a feeder runs down to
 * the bar of the board it feeds.
 *   diagram(result, words, fmt) → [{ type: 'line', layer, a, b } | { type: 'poly', layer, pts, closed } | { type: 'text', layer, at, h, s, ha }]
 *   extent(ents) → [minx, miny, maxx, maxy]        LAYERS → { name: { color } }
 */
import { msg } from './words.js';
export const LAYERS = { 'LV-SOURCE': { color: 5 }, 'LV-BUS': { color: 1 }, 'LV-CIRCUIT': { color: 7 }, 'LV-DEVICE': { color: 3 }, 'LV-TEXT': { color: 7 } };
const DX = 46, DROP = 14, ROW = 4.2, H = 2.5, LEVEL = 74;

export function diagram(result, words = {}, fmt = {}) {
  const ents = [], f1 = fmt.n1 || ((v) => (Math.round(v * 10) / 10).toString()), kA = (a) => (a === null || a === undefined ? '–' : f1(a / 1000) + ' kA');
  const boards = new Map(result.boards.map((b) => [b.id, b])), rows = new Map(result.circuits.map((r) => [r.id, r]));
  const line = (a, b, layer) => ents.push({ type: 'line', layer, a, b });
  const text = (at, s, ha = 'left', h = H) => { if (s !== '' && s !== null && s !== undefined) ents.push({ type: 'text', layer: 'LV-TEXT', at, h, s: String(s), ha }); };
  const width = (b) => Math.max(DX, b.circuits.reduce((s, id) => { const r = rows.get(id); return s + (r && r.feeds && boards.has(r.feeds) ? Math.max(DX, width(boards.get(r.feeds))) : DX); }, 0));
  const devText = (r) => (r.deviceKind === 'mcb' ? (r.curve || '') + (r.in ?? '?') + ' A' : (r.in ? f1(r.in) + ' A' : '?'));
  function board(b, x0, y) {
    const w = width(b);
    line([x0, y], [x0 + w, y], 'LV-BUS');
    text([x0, y + 1.6], (b.tag ? b.tag + '  ' : '') + b.name, 'left', 3);
    text([x0 + w, y + 1.6], (words.ik || 'Ik') + ' ' + kA(b.ikMax), 'right');
    let x = x0;
    for (const id of b.circuits) {
      const r = rows.get(id); if (!r) continue;
      const sub = r.feeds ? boards.get(r.feeds) : null, cw = sub ? Math.max(DX, width(sub)) : DX, cx = x + 6;
      line([cx, y], [cx, y - 4], 'LV-CIRCUIT');
      ents.push({ type: 'poly', layer: 'LV-DEVICE', pts: [[cx - 1.5, y - 4], [cx + 1.5, y - 4], [cx + 1.5, y - 8], [cx - 1.5, y - 8]], closed: true });   // the device
      line([cx, y - 8], [cx, sub ? y - LEVEL : y - DROP], 'LV-CIRCUIT');
      const tx = cx + 3; let ty = y - 6;
      for (const s of [(r.number ? r.number + '  ' : '') + (r.name || '').slice(0, 26), devText(r), (r.mm2 ? r.mm2 + ' mm²' : '?') + '  ' + f1(r.lengthM) + ' m', 'Ib ' + f1(r.ib) + ' A   ΔU ' + f1(r.dropTotalPct) + ' %', (words.ikmin || msg('lowvolt.lib.ikmin')) + ' ' + (r.ik1Min ? f1(r.ik1Min) + ' A' : '–')]) { text([tx, ty], s); ty -= ROW; }
      if (sub) board(sub, x, y - LEVEL);
      else ents.push({ type: 'poly', layer: 'LV-CIRCUIT', pts: [[cx - 2, y - DROP], [cx + 2, y - DROP], [cx, y - DROP - 3.5]], closed: true });   // a load
      x += cw;
    }
    return w;
  }
  let x = 0;
  const tops = result.boards.filter((b) => !b.feeder), src = result.source;
  for (const b of tops) {
    const w = width(b), cx = x + 6;
    ents.push({ type: 'poly', layer: 'LV-SOURCE', pts: Array.from({ length: 24 }, (_, i) => [cx + 5 * Math.cos(i * Math.PI / 12), 20 + 5 * Math.sin(i * Math.PI / 12)]), closed: true });
    line([cx, 15], [cx, 0], 'LV-SOURCE');
    text([cx + 8, 21], src.name, 'left', 3);
    text([cx + 8, 16.5], f1(src.volts) + ' V  ' + (src.phases === 3 ? '3~' : '1~') + '  ' + src.earthing + (src.kind === 'transformer' ? '  ' + f1(src.kva) + ' kVA  uk ' + f1(src.ukPct) + ' %' : ''));
    board(b, x, 0); x += w + DX / 2;
  }
  return ents;
}
export function extent(ents) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  const put = (p) => { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); };
  for (const e of ents) { if (e.type === 'line') { put(e.a); put(e.b); } else if (e.type === 'poly') e.pts.forEach(put); else if (e.type === 'text') { const w = e.s.length * e.h * 0.62; put(e.ha === 'right' ? [e.at[0] - w, e.at[1]] : e.at); put(e.ha === 'right' ? e.at : [e.at[0] + w, e.at[1] + e.h]); } }
  return Number.isFinite(a) ? [a, b, c, d] : [0, 0, 1, 1];
}
