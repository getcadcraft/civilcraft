/* SPDX-License-Identifier: Apache-2.0 */
/**
 * equipment.js — building-services equipment in plan, with the points runs connect to (lib/mep2d). DOM-free.
 *
 * Plain plan outlines of our own drawing, at real size: the dimensions are what the person types (the defaults are round
 * starting figures, not any maker's product). Each has connection points; a pipe or duct run started or ended near one
 * snaps onto it.
 *
 *   EQUIPMENT[key] = { key, prefix, params [[name, default mm]…], use ('pipe' | 'duct' | 'both') }
 *   parseEquipSize(key, text) → { a, b } (mm) | null         "1000", "1000x100"
 *   equipSizeLabel(key, p)    → "1000x100"
 *   buildEquipment(key, p, k) → { ents, ports: [{ x, y, dx, dy, use, name }], box: { minX, maxX, minY, maxY } }   k = drawing units per mm
 *   equipBlockName(key, p)
 *   equipParams(key, p)  → { width: 400, depth: 300 } the same figures under their own names (what a 3D reader wants)
 *   equipMount(key)      → default height of the item's underside above the floor, mm (0 = on the floor)
 */
import { L, poly, circle, rect } from './geom.js';
import { extentOf } from './symbols.js';

const STUB = 60;   // mm: the length of a pipe connection stub
const pipePort = (x, y, dx, dy, name) => ({ x: x + dx * STUB, y: y + dy * STUB, dx, dy, use: 'pipe', name, stub: [x, y] });
const ductPort = (x, y, dx, dy, name) => ({ x, y, dx, dy, use: 'duct', name });

const defs = {
  radiator: { prefix: 'RAD', params: [['length', 1000], ['depth', 100]], use: 'pipe', draw: (a, b) => {
    const n = Math.max(2, Math.min(60, Math.round(a / 100))), fins = [];
    for (let i = 1; i < n; i++) fins.push(L(-a / 2 + (a * i) / n, 0, -a / 2 + (a * i) / n, b));
    return { ents: [rect(-a / 2, 0, a / 2, b), ...fins], ports: [pipePort(-a / 2, b / 2, -1, 0, 'flow'), pipePort(a / 2, b / 2, 1, 0, 'return')] };
  } },
  fancoil: { prefix: 'FCU', params: [['length', 1000], ['depth', 500]], use: 'both', draw: (a, b) => {
    const r = Math.min(a, b) * 0.28;
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), circle(a * 0.18, 0, r), L(a * 0.18 - r * 0.7, -r * 0.7, a * 0.18 + r * 0.7, r * 0.7), L(a * 0.18 - r * 0.7, r * 0.7, a * 0.18 + r * 0.7, -r * 0.7),
      poly([[-a * 0.38, -b * 0.35], [-a * 0.28, b * 0.35], [-a * 0.18, -b * 0.35], [-a * 0.08, b * 0.35]])],
      ports: [pipePort(-a / 2, b * 0.25, -1, 0, 'flow'), pipePort(-a / 2, -b * 0.25, -1, 0, 'return'), ductPort(a / 2, 0, 1, 0, 'air')] };
  } },
  ahu: { prefix: 'AHU', params: [['length', 3000], ['width', 1200]], use: 'both', draw: (a, b) => {
    const x1 = -a / 2 + a / 3, x2 = -a / 2 + (2 * a) / 3, r = Math.min(a / 3, b) * 0.36, fx = (x2 + a / 2) / 2;
    const filter = [];   // filter: a zigzag across the first section
    const zz = [[-a / 2 + a * 0.08, -b / 2]];
    for (let i = 1; i <= 6; i++) zz.push([-a / 2 + (i % 2 ? a * 0.25 : a * 0.08), -b / 2 + (b * i) / 6]);
    filter.push(poly(zz));
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), L(x1, -b / 2, x1, b / 2), L(x2, -b / 2, x2, b / 2), ...filter,
      // coil: a box with a diagonal, the usual mark of a heating or cooling coil
      rect(x1 + a * 0.08, -b * 0.4, x2 - a * 0.08, b * 0.4), L(x1 + a * 0.08, -b * 0.4, x2 - a * 0.08, b * 0.4),
      // fan: a circle with the discharge triangle
      circle(fx, 0, r), L(fx, r, fx + r * 1.2, r), L(fx + r * 0.94, r * 0.34, fx + r * 1.2, r), L(fx + r * 1.2, r, fx + r * 1.2, r * 0.2)],
      // i18n-ignore: port names are ids stored in the drawing's connection records (matched by name), not displayed words
      ports: [ductPort(-a / 2, 0, -1, 0, 'air in'), ductPort(a / 2, 0, 1, 0, 'air out'), pipePort(x1 + a * 0.12, b / 2, 0, 1, 'coil flow'), pipePort(x2 - a * 0.12, b / 2, 0, 1, 'coil return')] };
  } },
  boiler: { prefix: 'B', params: [['width', 600], ['depth', 600]], use: 'pipe', draw: (a, b) => {
    const s = Math.min(a, b);
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), circle(0, 0, s * 0.3),
      // a flame: the mark of a fired heat generator
      poly([[-s * 0.11, -s * 0.16], [0, s * 0.2], [s * 0.11, -s * 0.16], [0, -s * 0.06]], true)],
      ports: [pipePort(-a * 0.25, b / 2, 0, 1, 'flow'), pipePort(a * 0.25, b / 2, 0, 1, 'return')] };
  } },
  chiller: { prefix: 'CH', params: [['length', 2400], ['width', 1100]], use: 'pipe', draw: (a, b) => {
    const r = Math.min(a / 4, b / 2) * 0.6, star = [];
    for (let i = 0; i < 3; i++) { const t = (Math.PI * i) / 3; star.push(L(-r * 0.6 * Math.cos(t), -r * 0.6 * Math.sin(t), r * 0.6 * Math.cos(t), r * 0.6 * Math.sin(t))); }
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), circle(-a / 4, 0, r), circle(a / 4, 0, r), ...star],
      ports: [pipePort(-a / 2, b * 0.25, -1, 0, 'flow'), pipePort(-a / 2, -b * 0.25, -1, 0, 'return')] };
  } },
  tank: { prefix: 'T', params: [['diameter', 600], ['', 0]], use: 'pipe', draw: (a) => {
    const r = a / 2;
    return { ents: [circle(0, 0, r), circle(0, 0, r * 0.82), L(-r * 0.2, 0, r * 0.2, 0), L(0, -r * 0.2, 0, r * 0.2)],
      ports: [pipePort(-r, 0, -1, 0, 'a'), pipePort(r, 0, 1, 0, 'b'), pipePort(0, r, 0, 1, 'c'), pipePort(0, -r, 0, -1, 'd')] };
  } },
  exchanger: { prefix: 'HX', params: [['length', 600], ['depth', 300]], use: 'pipe', draw: (a, b) => ({
    ents: [rect(-a / 2, -b / 2, a / 2, b / 2), poly([[-a / 2, 0], [-a * 0.25, b * 0.3], [0, -b * 0.3], [a * 0.25, b * 0.3], [a / 2, 0]])],
    // i18n-ignore: port names are ids stored in the drawing's connection records (matched by name), not displayed words
    ports: [pipePort(-a / 2, b * 0.3, -1, 0, 'primary in'), pipePort(-a / 2, -b * 0.3, -1, 0, 'primary out'), pipePort(a / 2, b * 0.3, 1, 0, 'secondary out'), pipePort(a / 2, -b * 0.3, 1, 0, 'secondary in')],
  }) },
  diffuser: { prefix: 'SD', params: [['size', 600], ['', 0]], use: 'duct', draw: (a) => {
    const h = a / 2;
    return { ents: [rect(-h, -h, h, h), rect(-h * 0.66, -h * 0.66, h * 0.66, h * 0.66), rect(-h * 0.33, -h * 0.33, h * 0.33, h * 0.33), L(-h, -h, -h * 0.33, -h * 0.33), L(h, -h, h * 0.33, -h * 0.33), L(h, h, h * 0.33, h * 0.33), L(-h, h, -h * 0.33, h * 0.33)],
      ports: [ductPort(0, 0, 0, 0, 'neck'), ductPort(-h, 0, -1, 0, 'side'), ductPort(h, 0, 1, 0, 'side'), ductPort(0, h, 0, 1, 'side'), ductPort(0, -h, 0, -1, 'side')] };
  } },
  linear: { prefix: 'LD', params: [['length', 1200], ['width', 100]], use: 'duct', draw: (a, b) => ({
    ents: [rect(-a / 2, -b / 2, a / 2, b / 2), L(-a / 2, 0, a / 2, 0)],
    ports: [ductPort(0, 0, 0, 0, 'neck'), ductPort(0, b / 2, 0, 1, 'side')],
  }) },
  grille: { prefix: 'RG', params: [['length', 600], ['width', 300]], use: 'duct', draw: (a, b) => {
    const bars = [], n = Math.max(2, Math.min(12, Math.round(b / 75)));
    for (let i = 1; i < n; i++) bars.push(L(-a / 2, -b / 2 + (b * i) / n, a / 2, -b / 2 + (b * i) / n));
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), ...bars, L(-a / 2, -b / 2, a / 2, b / 2)],
      ports: [ductPort(0, 0, 0, 0, 'neck'), ductPort(0, b / 2, 0, 1, 'side')] };
  } },
  // ---- 0.9.3: wall-hung boiler, manifold, round diffuser, register
  boiler_wall: { prefix: 'WB', params: [['width', 400], ['depth', 300]], use: 'pipe', draw: (a, b) => {
    const s = Math.min(a, b), xs = [-0.4, -0.2, 0, 0.2, 0.4], names = ['flow', 'return', 'gas', 'cold', 'hot'];
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), rect(-a * 0.42, -b * 0.08, a * 0.42, b * 0.42), circle(-a * 0.2, b * 0.17, s * 0.12),
      poly([[a * 0.05, b * 0.05], [a * 0.12, b * 0.32], [a * 0.19, b * 0.05], [a * 0.12, b * 0.12]], true), L(-a / 2, b / 2 - b * 0.06, a / 2, b / 2 - b * 0.06)],
      // the pipes leave the bottom edge (the wall side is the top edge of the outline)
      ports: xs.map((x, i) => pipePort(x * a, -b / 2, 0, -1, names[i])) };
  } },
  manifold: { prefix: 'MF', params: [['outlets', 4], ['', 0]], use: 'pipe', draw: (n) => {
    const N = Math.max(2, Math.min(12, Math.round(n))), pitch = 100, W = N * pitch + 140, ents = [], ports = [];
    ents.push(rect(-W / 2, 20, W / 2, 60), rect(-W / 2, -60, W / 2, -20));   // flow bar above, return bar below
    // i18n-ignore: port names are ids stored in the drawing's connection records (matched by name), not displayed words
    ports.push(pipePort(-W / 2, 40, -1, 0, 'flow in'), pipePort(-W / 2, -40, -1, 0, 'return out'));
    for (let i = 0; i < N; i++) {
      const x = -W / 2 + 70 + pitch * (i + 0.5);
      ents.push(L(x - 20, 20, x - 20, -60), L(x + 20, -60, x + 20, -80));   // the flow outlet passes the return bar, the return outlet leaves it
      ports.push(pipePort(x - 20, -60, 0, -1, 'flow ' + (i + 1)), pipePort(x + 20, -60, 0, -1, 'return ' + (i + 1)));
    }
    return { ents, ports };
  } },
  diffuser_round: { prefix: 'SD', params: [['diameter', 300], ['', 0]], use: 'duct', draw: (a) => {
    const r = a / 2;
    return { ents: [circle(0, 0, r), circle(0, 0, r * 0.68), circle(0, 0, r * 0.36), L(-r, 0, -r * 0.36, 0), L(r, 0, r * 0.36, 0), L(0, r, 0, r * 0.36), L(0, -r, 0, -r * 0.36)],
      ports: [ductPort(0, 0, 0, 0, 'neck'), ductPort(-r, 0, -1, 0, 'side'), ductPort(r, 0, 1, 0, 'side'), ductPort(0, r, 0, 1, 'side'), ductPort(0, -r, 0, -1, 'side')] };
  } },
  register: { prefix: 'REG', params: [['width', 400], ['depth', 200]], use: 'duct', draw: (a, b) => {
    const bars = [], n = Math.max(2, Math.min(10, Math.round(b / 50)));
    for (let i = 1; i < n; i++) { const y = -b / 2 + (b * i) / n; bars.push(L(-a / 2 + a * 0.04, y - b * 0.03, a / 2 - a * 0.04, y + b * 0.03)); }
    return { ents: [rect(-a / 2, -b / 2, a / 2, b / 2), rect(-a / 2 + a * 0.04, -b / 2 + b * 0.08, a / 2 - a * 0.04, b / 2 - b * 0.08), ...bars],
      ports: [ductPort(0, 0, 0, 0, 'neck'), ductPort(0, b / 2, 0, 1, 'side')] };
  } },
};

export const EQUIPMENT = Object.freeze(Object.fromEntries(Object.entries(defs).map(([key, d]) => [key, Object.freeze({ key, prefix: d.prefix, params: d.params, use: d.use })])));
export const EQUIPMENT_KEYS = Object.freeze(Object.keys(defs));
const fmt = (v) => String(Math.round(v * 100) / 100);
const two = (key) => defs[key].params[1][0] !== '';

export function parseEquipSize(key, textIn) {
  const d = defs[key];
  if (!d) return null;
  const s = String(textIn ?? '').trim();
  if (!s) return { a: d.params[0][1], b: d.params[1][1] };
  const m = /^(\d+(?:\.\d+)?)(?:\s*[x×*]\s*(\d+(?:\.\d+)?))?$/i.exec(s.replace(/\s*mm$/i, ''));
  if (!m) return null;
  const a = Number(m[1]), b = m[2] !== undefined ? Number(m[2]) : d.params[1][1];
  if (!(a > 0) || a > 100000 || (two(key) && !(b > 0)) || b > 100000) return null;
  if (key === 'manifold') return Number.isInteger(a) && a >= 2 && a <= 12 ? { a, b: 0 } : null;   // outlets: whole numbers 2 to 12
  return { a, b: two(key) ? b : 0 };
}
export const equipSizeLabel = (key, p) => (two(key) ? fmt(p.a) + 'x' + fmt(p.b) : fmt(p.a));
/** The sizes under their own names: { width: 400, depth: 300 }, { outlets: 4 }. */
export function equipParams(key, p) {
  const d = defs[key], out = {};
  if (!d || !p) return out;
  d.params.forEach(([name], i) => { if (name) out[name] = i === 0 ? p.a : p.b; });
  return out;
}
/** Default height of the underside above the finished floor, mm: the wall-hung boiler 1200, a radiator 150, a manifold 1200, ceiling terminals 2700; 0 = stands on the floor. */
const MOUNT = { boiler_wall: 1200, radiator: 150, manifold: 1200, diffuser: 2700, diffuser_round: 2700, linear: 2700, register: 2100, grille: 2100, fancoil: 2400 };
export const equipMount = (key) => MOUNT[key] ?? 0;
export const equipBlockName = (key, p) => 'MEP_EQ_' + String(key).toUpperCase() + '_' + equipSizeLabel(key, p).replace(/\./g, '_').toUpperCase();

export function buildEquipment(key, p, k = 1) {
  const d = defs[key];
  if (!d) return null;
  const got = d.draw(p.a, p.b);
  const ents = [...got.ents];
  for (const pt of got.ports) if (pt.stub) ents.push(L(pt.stub[0], pt.stub[1], pt.x, pt.y));
  const sc = (e) => {
    if (e.type === 'line') return { ...e, x1: e.x1 * k, y1: e.y1 * k, x2: e.x2 * k, y2: e.y2 * k };
    if (e.type === 'circle' || e.type === 'arc') return { ...e, cx: e.cx * k, cy: e.cy * k, r: e.r * k };
    if (e.type === 'poly') return { ...e, pts: e.pts.map((q) => ({ x: q.x * k, y: q.y * k, b: q.b || 0 })) };
    return e;
  };
  const out = ents.map(sc);
  return { ents: out, ports: got.ports.map((q) => ({ x: q.x * k, y: q.y * k, dx: q.dx, dy: q.dy, use: q.use, name: q.name })), box: extentOf(out) };
}
