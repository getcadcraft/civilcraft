/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model.js — the Lightning, earthing and busbars add-on's data (0.12 EC.13; DOM-free): the state the panel keeps, its cleaning, the worked
 * examples used as tests and as "load an example" buttons, and the run functions that turn the state into engine calls. The panel's units are
 * the ones an engineer writes (kA, cm3, N/mm2, mm2); the engines are SI. Every example names where its numbers were read.
 */
import * as L from './lightning.js';
import * as E from './earthing.js';
import * as B from './busbar.js';
import { CLASSES, SOURCES, UNREAD, CLASS_SOURCE } from './standards.js';

const num = (v, d = null) => { if (v === '' || v === null || v === undefined) return d; const n = Number(v); return Number.isFinite(n) ? n : d; };

export const EXAMPLES = {
  /** IEEE Std 80 Annex B example B.1 as recomputed unrounded in a public Mathcad worksheet (Bogha, PTC community); NOT the standard's printed figures. */
  earthingB1: () => ({ rho: 400, rhoS: 2500, hS: 0.102, ts: 0.5, weight: 70, Lx: 70, Ly: 70, D: 7, h: 0.5, d: 0.01, I0x3: 3180, Sf: 0.6, Df: 1, IG: 1907.854, nRods: 0, rodLength: 0 }),
  /** Baleva, "Substation Grounding", MSc project, CSU Sacramento 2012, chapter 4 (own example, cites IEEE 80-2000). */
  earthingBaleva: () => ({ rho: 64.84, rhoS: 3000, hS: 0.1016, ts: 0.5, weight: 50, Lx: 144, Ly: 120, D: 24, h: 0.4572, d: 0.01168, I0x3: '', Sf: 1, Df: 1, IG: 9400.21, nRods: 22, rodLength: 3.05, LC: 1704 }),
  /** ABB Switchgear Manual section 4.2, rigid example (cites IEC 60865-1:1993): 3 x (3 x 80x10 mm) E-AlMgSi0.5. */
  rigidAbb: () => ({ phases: 3, ip: 90, l: 0.8, a: 0.12, am: 0.124, n: 3, as: 0.023, ls: 0.4, Z: 15.84, Zs: 1.333, support: 'continuous3', Rp02: 120, RpPrime02: 180, q: 1.5, autoReclose: false, E: 70000, J: 0.67, mPrime: 2.16 }),
  /** ABB Switchgear Manual section 4.2, flexible example: 2 x Al 1000 mm2 span 42.5 m. S and N are as the manual's table gives them (see the test). */
  flexibleAbb: () => ({ Ik3: 50, Tk1: 1, a: 5, l: 42.5, lc: 32.5, mPrime: 8.396, Fst: 12126.4, S: 320.3, N: 70, E: 55000, A: 2000, cth: 0.27, bundle: true, psi: 0.845, deltaM: 79 }),
};

export function defaults() {
  return {
    lightning: { cls: 'III', source: 'box', box: { w: 30, l: 20, h: 12 }, rods: [], conductors: [], step: '', sep: { n: 2, material: 'air', l: 10 }, angleCheck: true },
    earthing: EXAMPLES.earthingB1(),
    rigid: EXAMPLES.rigidAbb(),
    flexible: EXAMPLES.flexibleAbb(),
    busbarKind: 'rigid',
  };
}
export function clean(s) {
  const d = defaults(), o = { ...d, ...(s || {}) };
  o.lightning = { ...d.lightning, ...(o.lightning || {}) };
  o.lightning.box = { ...d.lightning.box, ...(o.lightning.box || {}) };
  o.lightning.sep = { ...d.lightning.sep, ...(o.lightning.sep || {}) };
  o.lightning.rods = Array.isArray(o.lightning.rods) ? o.lightning.rods.slice(0, 500) : [];
  o.lightning.conductors = Array.isArray(o.lightning.conductors) ? o.lightning.conductors.slice(0, 500) : [];
  if (!CLASSES[o.lightning.cls]) o.lightning.cls = 'III';
  o.earthing = { ...d.earthing, ...(o.earthing || {}) };
  o.rigid = { ...d.rigid, ...(o.rigid || {}) };
  o.flexible = { ...d.flexible, ...(o.flexible || {}) };
  if (o.busbarKind !== 'flexible') o.busbarKind = 'rigid';
  return o;
}

// ------------------------------------------------------------------------------------------------ lightning
/** The structure the sphere is rolled over: a typed box, or the model a host read. */
export function structureOf(lightning, hostModel) {
  if (lightning.source === 'model' && hostModel) return hostModel;
  const b = lightning.box, w = num(b.w), l = num(b.l), h = num(b.h);
  if (!(w > 0 && l > 0 && h > 0)) return null;
  return L.boxModel(-w / 2, -l / 2, 0, w / 2, l / 2, h);
}
export function terminationsOf(lightning) {
  const out = [];
  for (const r of lightning.rods) { const x = num(r.x), y = num(r.y), z = num(r.z, 0), len = num(r.len); if (x !== null && y !== null && len > 0) out.push({ x0: x, y0: y, z0: z, x1: x, y1: y, z1: z + len }); }
  for (const c of lightning.conductors) { const v = ['x0', 'y0', 'z0', 'x1', 'y1', 'z1'].map((k) => num(c[k])); if (v.every((q) => q !== null)) out.push({ x0: v[0], y0: v[1], z0: v[2], x1: v[3], y1: v[4], z1: v[5] }); }
  return out;
}
/** Rods at the four corners of the typed box roof and, with `every` > 0, along the edges at that spacing (m). Rods stand on the roof; len = their height. */
export function cornerRods(box, len, every = 0) {
  const w = num(box.w), l = num(box.l), h = num(box.h), pts = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]], out = pts.map(([x, y]) => ({ x, y, z: h, len }));
  if (every > 0) for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(d / every); for (let k = 1; k < m; k++) out.push({ x: a[0] + (b[0] - a[0]) * k / m, y: a[1] + (b[1] - a[1]) * k / m, z: h, len }); }
  return out;
}
/** A mesh of conductors on the typed box roof (z = roof height) with meshes no larger than the class' mesh width. */
export function roofMesh(box, cls, raise = 0.1) {
  const w = num(box.w), l = num(box.l), h = num(box.h) + raise, m = CLASSES[cls].mesh, nw = Math.ceil(w / m), nl = Math.ceil(l / m), out = [];
  for (let i = 0; i <= nw; i++) { const x = -w / 2 + w * i / nw; out.push({ x0: x, y0: -l / 2, z0: h, x1: x, y1: l / 2, z1: h }); }
  for (let j = 0; j <= nl; j++) { const y = -l / 2 + l * j / nl; out.push({ x0: -w / 2, y0: y, z0: h, x1: w / 2, y1: y, z1: h }); }
  return out;
}
/** drawn = { model, terms } (MW.278): the structure as read for the drawing, with the drawn air terminals in place of the typed list. */
export function runLightning(state, hostModel, drawn = null) {
  const lg = state.lightning, model = drawn ? drawn.model : structureOf(lg, hostModel);
  if (!model) return { ok: false, bad: ['structure'] };
  const terms = drawn ? drawn.terms : terminationsOf(lg);
  // a drawn roof is small beside the sphere: a 1 m grid unless the person typed a step or the building is too large for it
  const h = num(lg.step) || (drawn && fineEnough(model, CLASSES[lg.cls].r) ? 1 : undefined);
  const res = L.checkStructure({ model, terminations: terms, cls: lg.cls, h });
  if (!res.ok) return res;
  let zTop = -Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < model.positions.length; i += 3) { zTop = Math.max(zTop, model.positions[i + 2]); x0 = Math.min(x0, model.positions[i]); x1 = Math.max(x1, model.positions[i]); y0 = Math.min(y0, model.positions[i + 1]); y1 = Math.max(y1, model.positions[i + 1]); }
  const perimeter = 2 * ((x1 - x0) + (y1 - y0));
  const c = CLASSES[lg.cls];
  const sep = L.separation({ cls: lg.cls, n: num(lg.sep.n, 1), material: lg.sep.material, l: num(lg.sep.l, 0) });
  const rodAngles = terms.filter((s) => s.x0 === s.x1 && s.y0 === s.y1).map((s) => ({ x: s.x0, y: s.y0, h: s.z1 - s.z0, a: L.protectionAngle(lg.cls, s.z1 - s.z0) }));
  return { ...res, class: c, bounds: [x0, y0, x1, y1], zTop, perimeter, down: L.downConductors(lg.cls, perimeter), mesh: L.meshConductors(lg.cls, x1 - x0, y1 - y0), sep, rodAngles, terms: terms.length, termList: terms, drawn: !!drawn, triangles: model.indices.length / 3 };
}
function fineEnough(model, r) {
  const P = model.positions, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity, 0];
  for (let i = 0; i < P.length; i += 3) { for (let k = 0; k < 2; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } hi[2] = Math.max(hi[2], P[i + 2]); }
  return (hi[0] - lo[0] + 2 * r + 6) * (hi[1] - lo[1] + 2 * r + 6) * (hi[2] + r + 3) <= 4e6;
}
export function runSeparation(lg) { return L.separation({ cls: lg.cls, n: num(lg.sep.n, 1), material: lg.sep.material, l: num(lg.sep.l, 0) }); }

// ------------------------------------------------------------------------------------------------ earthing
export function earthingInput(e) {
  const IG = num(e.IG) ?? E.gridCurrent({ I0x3: num(e.I0x3, 0), Sf: num(e.Sf, 1), Df: num(e.Df, 1) });
  return { rho: num(e.rho), rhoS: num(e.rhoS), hS: num(e.hS), ts: num(e.ts), weight: num(e.weight, 70), Lx: num(e.Lx), Ly: num(e.Ly), D: num(e.D), h: num(e.h), d: num(e.d), IG, nRods: num(e.nRods, 0), rodLength: num(e.rodLength, 0), LC: num(e.LC) ?? undefined };
}
export function runEarthing(state) {
  const g = earthingInput(state.earthing), r = E.analyze(g);
  if (!r.ok) return r;
  const advice = r.passes ? null : E.suggestSpacing(g);
  return { ...r, input: g, advice };
}

// ------------------------------------------------------------------------------------------------ busbars
export function rigidInput(u) {
  return { phases: num(u.phases, 3), ip: num(u.ip) * 1e3, l: num(u.l), a: num(u.a), am: num(u.am) ?? undefined, n: num(u.n, 1), as: num(u.as) ?? undefined, ls: num(u.ls) ?? undefined, Z: num(u.Z) * 1e-6, Zs: num(u.Zs) === null ? undefined : num(u.Zs) * 1e-6,
    support: u.support, Rp02: num(u.Rp02) * 1e6, RpPrime02: num(u.RpPrime02) === null ? undefined : num(u.RpPrime02) * 1e6, q: num(u.q), autoReclose: !!u.autoReclose,
    E: num(u.E) === null ? undefined : num(u.E) * 1e6, J: num(u.J) === null ? undefined : num(u.J) * 1e-8, mPrime: num(u.mPrime) ?? undefined };
}
export function runRigid(state) { return B.rigid(rigidInput(state.rigid)); }
export function flexibleInput(u) {
  return { Ik3: num(u.Ik3) * 1e3, Tk1: num(u.Tk1), a: num(u.a), l: num(u.l), lc: num(u.lc), mPrime: num(u.mPrime), Fst: num(u.Fst), S: num(u.S) === null ? undefined : num(u.S) * 1e3, N: num(u.N) === null ? undefined : num(u.N) * 1e-9,
    E: num(u.E) * 1e6, A: num(u.A) * 1e-6, cth: num(u.cth) * 1e-18, bundle: !!u.bundle, psi: num(u.psi) ?? undefined, deltaM: num(u.deltaM) ?? undefined };
}
export function runFlexible(state) { return B.flexible(flexibleInput(state.flexible)); }

export const MARK_KEYS = { vsVrRule: 1, vsVrGiven: 1, vfVrRule: 1, vfVrGiven: 1, rpPrimeAssumed: 1, psiAssumed: 1, psiGiven: 1, deltaMFormula: 1, deltaMGiven: 1, nGiven: 1, bhNotBuilt: 1 };
export { SOURCES, UNREAD, CLASS_SOURCE, CLASSES };
