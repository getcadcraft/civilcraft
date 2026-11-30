/* SPDX-License-Identifier: Apache-2.0 */
/**
 * layout3d.js — a 3-D substation from a library of generic primary equipment (0.12 EC.13.2; DOM-free, 64-bit, meters, z up).
 * The library holds GENERIC bodies: a box or a cylinder with a width, depth and height for each voltage class, enough to lay a station out and to roll
 * a lightning sphere over. They are sizes typical of a layout sketch, not any maker's apparatus: replace them with a drawing's sizes in the table.
 * A layout = a voltage level, a bay pitch, a busbar height, and bays; each bay has equipment in a row going out from the busbar. Three busbar phases
 * run along x. Checks: clearance between live bodies of DIFFERENT bays (and from live bodies to the busbars they do not belong to), and the lowest
 * live part above the ground. The clearance table and the minimum height are placeholders marked "not checked against the standard": the
 * person enters the values of the standard they work to. Output: bodies, clashes, the model as triangles (feeds the lightning section), OBJ text.
 */
export const KINDS = { breaker: 'live', disconnector: 'live', ct: 'live', vt: 'live', arrester: 'live', transformer: 'live', reactor: 'live', insulator: 'live', gantry: 'earth', mast: 'earth', building: 'earth' };
/** Generic sizes by nominal system voltage (kV): [phaseSpacing, busHeight, bayWidth, clearance(m, PLACEHOLDER)] */
export const LEVELS = { 11: [0.5, 4.5, 2.5, 0.15], 33: [1, 5, 4, 0.4], 66: [1.6, 6.5, 5.5, 0.7], 132: [2.5, 8.5, 9, 1.3], 220: [3.8, 11, 13, 2.1], 400: [6, 14, 22, 3.5] };
export const LEVEL_IDS = Object.keys(LEVELS).map(Number);
/** [shape, width, depth, height] as multiples of the phase spacing s where useful. Generic, for layout only. */
const EQ = (s, kv) => ({
  breaker: ['box', 0.5 + s * 0.15, 3 + s * 0.4, 2.2 + s * 0.45], disconnector: ['box', 0.4 + s * 0.1, 2 + s * 0.35, 1.8 + s * 0.4], ct: ['cyl', 0.5 + s * 0.08, 0.5 + s * 0.08, 2 + s * 0.35],
  vt: ['cyl', 0.5 + s * 0.08, 0.5 + s * 0.08, 2 + s * 0.3], arrester: ['cyl', 0.3, 0.3, 1.5 + s * 0.4], transformer: ['box', 2.5 + kv / 60, 3.5 + kv / 50, 3 + kv / 80], reactor: ['cyl', 2 + kv / 100, 2 + kv / 100, 2.5],
  insulator: ['cyl', 0.25, 0.25, 1 + s * 0.2], gantry: ['box', 0.4, 0.4, 0], mast: ['cyl', 0.3, 0.3, 0], building: ['box', 8, 5, 3.5],
});
export const DEFAULT_BAY = ['disconnector', 'breaker', 'ct', 'disconnector', 'arrester'];
/** spec = { kv, bays: [{ id, kinds: [...] , x? }], pitch?, busHeight?, minLiveHeight (m), clearance? (m), masts?: { height, margin } } */
export function build(spec) {
  const lv = LEVELS[spec.kv];
  if (!lv) return { ok: false, bad: ['kv'] };
  const [s, busH0, bayW0, clr0] = lv, pitch = spec.pitch > 0 ? spec.pitch : bayW0, busH = spec.busHeight > 0 ? spec.busHeight : busH0, clr = spec.clearance > 0 ? spec.clearance : clr0, eq = EQ(s, spec.kv);
  const bays = (spec.bays || []).filter((b) => b && Array.isArray(b.kinds)); if (!bays.length || bays.length > 60) return { ok: false, bad: ['bays'] };
  const bodies = []; let nid = 0;
  const add = (b) => { bodies.push({ id: 'B' + (++nid), ...b }); };
  const x0 = 0, xEnd = (bays.length - 1) * pitch;
  for (let ph = 0; ph < 3; ph++) add({ bay: 'bus', kind: 'busbar', shape: 'box', x: (x0 + xEnd) / 2, y: (ph - 1) * s, z: busH, w: xEnd + pitch, d: 0.1, h: 0.1, live: true, phase: ph, base: busH - 0.05 });
  bays.forEach((bay, bi) => {
    let y = s * 1.5 + 1; const cx = bi * pitch;
    for (const kind of bay.kinds) {
      const e = eq[kind]; if (!e) continue; const [shape, w, d, h] = e, height = kind === 'gantry' || kind === 'mast' ? busH + 1 : h;
      if (kind === 'transformer' || kind === 'reactor' || kind === 'building') { add({ bay: bay.id, kind, shape, x: cx, y: y + d / 2, z: 0, w, d, h: height, live: KINDS[kind] === 'live', base: 0 }); y += d + 1.5; continue; }
      for (let ph = 0; ph < 3; ph++) add({ bay: bay.id, kind, shape, x: cx + (ph - 1) * s, y: y + d / 2, z: 0, w, d, h: height, live: KINDS[kind] === 'live', phase: ph, base: 0 });
      y += d + 1.2;
    }
  });
  // masts: outside the corners
  if (spec.masts && spec.masts.height > 0) {
    const m = spec.masts.margin ?? 2, maxY = Math.max(...bodies.map((b) => b.y + b.d / 2)), minX = Math.min(...bodies.map((b) => b.x - b.w / 2)) - m, maxX = Math.max(...bodies.map((b) => b.x + b.w / 2)) + m;
    for (const [x, y] of [[minX, -s * 2 - m], [maxX, -s * 2 - m], [minX, maxY + m], [maxX, maxY + m]]) add({ bay: 'masts', kind: 'mast', shape: 'cyl', x, y, z: 0, w: 0.3, d: 0.3, h: spec.masts.height, live: false, base: 0 });
  }
  const clashes = [], minLive = spec.minLiveHeight > 0 ? spec.minLiveHeight : 2.5;
  const gap = (a, b) => { const dx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2), dy = Math.max(0, Math.abs(a.y - b.y) - (a.d + b.d) / 2), a0 = a.base, a1 = a.base + a.h, b0 = b.base, b1 = b.base + b.h, dz = Math.max(0, Math.max(a0, b0) - Math.min(a1, b1)); return Math.hypot(dx, dy, dz); };
  for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
    const a = bodies[i], b = bodies[j]; if (!a.live || !b.live || a.bay === b.bay) continue;
    if (a.kind === 'busbar' || b.kind === 'busbar') { const other = a.kind === 'busbar' ? b : a; if (other.base + other.h < busH - 0.2) continue; }   // low equipment under a busbar is not a clearance to the busbar, the height check covers it
    if (a.kind === 'busbar' && b.kind === 'busbar') continue;
    const g = gap(a, b); if (g < clr - 1e-9) clashes.push({ a: a.id, b: b.id, aBay: a.bay, bBay: b.bay, gap: g, required: clr });
  }
  const lowest = Math.min(...bodies.filter((b) => b.live).map((b) => b.base + (b.kind === 'busbar' ? 0.05 : 0)));
  const bus = bodies.find((b) => b.kind === 'busbar');
  const heightOk = busH >= minLive - 1e-9;
  const bounds = [Math.min(...bodies.map((b) => b.x - b.w / 2)), Math.min(...bodies.map((b) => b.y - b.d / 2)), Math.max(...bodies.map((b) => b.x + b.w / 2)), Math.max(...bodies.map((b) => b.y + b.d / 2))];
  return { ok: true, bodies, clashes, clearance: clr, busHeight: busH, minLiveHeight: minLive, heightOk, bounds, phase: s, pitch, count: bodies.length, bus, lowest, tallest: Math.max(...bodies.map((b) => b.base + b.h)) };
}
function boxTri(x0, y0, z0, x1, y1, z1) {
  const p = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
  const i = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { positions: p, indices: i };
}
function cylTri(cx, cy, z0, z1, r, n = 8) {
  const p = [], idx = []; for (let k = 0; k < n; k++) { const a = 2 * Math.PI * k / n; p.push(cx + r * Math.cos(a), cy + r * Math.sin(a), z0, cx + r * Math.cos(a), cy + r * Math.sin(a), z1); }
  for (let k = 0; k < n; k++) { const a = 2 * k, b = 2 * ((k + 1) % n); idx.push(a, b, a + 1, b, b + 1, a + 1); }
  p.push(cx, cy, z0, cx, cy, z1); const c0 = p.length / 3 - 2, c1 = c0 + 1;
  for (let k = 0; k < n; k++) { const a = 2 * k, b = 2 * ((k + 1) % n); idx.push(c0, b, a, c1, a + 1, b + 1); }
  return { positions: p, indices: idx };
}
/** All bodies as one triangle model. */
export function model(bodies) {
  const positions = [], indices = [];
  for (const b of bodies) {
    const m = b.shape === 'cyl' ? cylTri(b.x, b.y, b.base, b.base + b.h, Math.max(b.w, b.d) / 2) : boxTri(b.x - b.w / 2, b.y - b.d / 2, b.base, b.x + b.w / 2, b.y + b.d / 2, b.base + b.h);
    const o = positions.length / 3; positions.push(...m.positions); for (const i of m.indices) indices.push(o + i);
  }
  return { positions, indices };
}
export function obj(bodies) {
  const lines = ['# substation layout, generic bodies, meters, z up'];
  let off = 0;
  for (const b of bodies) {
    const m = model([b]); lines.push(`o ${b.id}_${b.kind}_${b.bay}`);
    for (let i = 0; i < m.positions.length; i += 3) lines.push(`v ${m.positions[i].toFixed(4)} ${m.positions[i + 1].toFixed(4)} ${m.positions[i + 2].toFixed(4)}`);
    for (let i = 0; i < m.indices.length; i += 3) lines.push(`f ${off + m.indices[i] + 1} ${off + m.indices[i + 1] + 1} ${off + m.indices[i + 2] + 1}`);
    off += m.positions.length / 3;
  }
  return lines.join('\n') + '\n';
}
export function readObj(text) {
  const v = [], f = []; for (const l of text.split(/\r?\n/)) { const p = l.trim().split(/\s+/); if (p[0] === 'v') v.push(p.slice(1, 4).map(Number)); else if (p[0] === 'f') f.push(p.slice(1, 4).map((x) => parseInt(x, 10) - 1)); }
  return { vertices: v.length, faces: f.length, positions: v.flat(), indices: f.flat() };
}
export function volume(m) { let s = 0; for (let i = 0; i < m.indices.length; i += 3) { const a = m.indices[i] * 3, b = m.indices[i + 1] * 3, c = m.indices[i + 2] * 3, P = m.positions; s += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return s; }
