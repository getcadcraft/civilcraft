/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — DOM-free engine: results carry codes, the words are the UI's t() keys (in.*). */
/**
 * inlet.js — street gutter flow and storm inlets (0.14, MW.430). Our own build from the equations of the public-domain federal
 * urban drainage manual (Hydraulic Engineering Circular 22, 3rd edition, 2009, chapters 4 and 5): the gutter by the integrated Manning form for a
 * uniform cross slope and for a composite (depressed) gutter, inlets on grade (grate by frontal and side flow with the splash-over velocity,
 * curb opening by its length for total interception, slotted, combined) and in a sag (weir and orifice forms). No DOM; the Node test drives it
 * (tools/civilcraft-test/test-inlet.mjs).
 *
 * Units 'm' (m, m³/s, m/s) or 'ft' (ft, cfs, ft/s). Cross slopes and the longitudinal slope are fractions (0.02 = 2 %).
 *   gutter(Q, Sx, SL, n, { W, a, Sw, units }) → { T spread, d depth at the kerb, A, V, Eo (share of the flow in the depression), Sw }
 *       Q = (Kc/n)·SL^½·∫ d^(5/3) dx across the wet width: for a uniform slope this is Q = (Kc/n)·Sx^(5/3)·SL^½·T^(8/3), Kc 0.376 (m) or 0.56 (ft).
 *       A composite gutter has a depression of width W (a deep at the kerb below the pavement edge; Sw = Sx + a/W); the water is
 *       followed section by section, so the spread comes out for any Q (inside the depression or beyond it).
 *   gutterFlow(T, Sx, SL, n, g) → Q for a given spread
 *   frontalFlow(Wf, T, Sx, SL, n, g) → the flow within Wf of the kerb at spread T
 *   inletOnGrade(kind, sizes, g, Q, { units }) → { Q, T, d, captured, bypass, E, form, Eo, Rf, Rs, V, LT }
 *       kind 'grate' | 'curb' | 'slotted' | 'combined'; sizes { L, W (grate), Vo (splash-over velocity), Lc (curb length of a combined inlet), clog (0–1) }
 *       g = { Sx, SL, n, W, a }
 *   inletInSag(kind, sizes, g, Q, { units }) → { Q, T, d (ponded depth), captured (= Q), bypass 0, form 'weir'|'orifice', E 1 }
 *       sizes also { open (clear area ratio of the grate), h (curb opening height) }
 *   bypassLoop(structures) → the id of a structure on a loop of bypass links, or null
 * Placeholders the person replaces: the grate's splash-over velocity (the manual gives curves per grate kind; not reproduced here) and the clear opening ratio.
 */

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const U = (units) => (units === 'm' ? 'm' : 'ft');
const KC = { m: 0.376, ft: 0.56 };
export const KINDS = ['grate', 'curb', 'slotted', 'combined'];
export const LOCATIONS = ['grade', 'sag'];
export const INLET_DEFAULTS = (units = 'ft') => (U(units) === 'm'
  ? { kind: 'grate', location: 'grade', L: 0.6, W: 0.6, Vo: 0.8, open: 0.5, h: 0.15, Lc: 0.6, clog: 0, gutter: { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 } }
  : { kind: 'grate', location: 'grade', L: 2, W: 2, Vo: 2.5, open: 0.5, h: 0.5, Lc: 2, clog: 0, gutter: { Sx: 0.02, SL: 0.02, n: 0.016, W: 0, a: 0 } });

/** Depth at distance x from the kerb for kerb depth d0 (the water ends where this reaches 0). */
function profile(d0, Sx, g) {
  const W = g.W > 0 && g.a > 0 ? g.W : 0, Sw = W ? Sx + g.a / W : Sx;
  return { W, Sw, depthAt: (x) => (x <= W ? d0 - Sw * x : d0 - Sw * W - Sx * (x - W)), dWedge: d0 - Sw * W };
}
const p83 = (x) => Math.pow(Math.max(x, 0), 8 / 3);
/** Flow between kerb distances x1 < x2 (within the wet width) for kerb depth d0. */
function stripFlow(d0, x1, x2, Sx, SL, n, g, units) {
  const pr = profile(d0, Sx, g), k = (KC[U(units)] / n) * Math.sqrt(SL);
  let q = 0;
  const seg = (a, b, S) => { if (b > a) q += (k * (p83(Math.max(pr.depthAt(a), 0)) - p83(Math.max(pr.depthAt(b), 0)))) / S; };
  if (pr.W) seg(x1, Math.min(x2, pr.W), pr.Sw);
  seg(Math.max(x1, pr.W), x2, Sx);
  return q;
}
const spreadOfDepth = (d0, Sx, g) => { const pr = profile(d0, Sx, g); if (pr.W && pr.dWedge <= 0) return d0 / pr.Sw; return pr.W + pr.dWedge / Sx; };
export function gutterFlow(T, Sx, SL, n, g = {}, units = 'ft') {
  const gg = { W: g.W || 0, a: g.a || 0 }, pr = { ...gg };
  if (pr.W > 0 && pr.a > 0) { const Sw = Sx + pr.a / pr.W; if (T <= pr.W) return stripFlow(T * Sw, 0, T, Sx, SL, n, gg, units); return stripFlow(T * Sx + pr.a, 0, T, Sx, SL, n, gg, units); }
  return (KC[U(units)] / n) * Math.pow(Sx, 5 / 3) * Math.sqrt(SL) * Math.pow(T, 8 / 3);
}
const kerbDepth = (T, Sx, g) => (g.W > 0 && g.a > 0 ? (T <= g.W ? T * (Sx + g.a / g.W) : T * Sx + g.a) : T * Sx);

export function gutter(Q, Sx, SL, n, g = {}, units = 'ft') {
  if (g && g.units) units = g.units;
  const W = fin(g.W) && g.W > 0 ? g.W : 0;
  let a = fin(g.a) && g.a > 0 ? g.a : 0;
  if (!a && W && fin(g.Sw) && g.Sw > Sx) a = W * (g.Sw - Sx);
  const gg = { W: a ? W : 0, a };
  if (!(Q > 0)) return { T: 0, d: 0, A: 0, V: 0, Eo: 0, Sw: gg.W ? Sx + a / W : Sx, Q: 0 };
  if (!(Sx > 0) || !(SL > 0) || !(n > 0)) return null;
  let lo = 0, hi = 1;
  while (gutterFlow(hi, Sx, SL, n, gg, units) < Q && hi < 1e5) hi *= 2;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (gutterFlow(m, Sx, SL, n, gg, units) < Q) lo = m; else hi = m; }
  const T = (lo + hi) / 2, d = kerbDepth(T, Sx, gg), A = areaOf(T, d, Sx, gg);
  return { T, d, A, V: A > 0 ? Q / A : 0, Eo: gg.W ? stripFlow(d, 0, Math.min(T, gg.W), Sx, SL, n, gg, units) / Q : 0, Sw: gg.W ? Sx + a / W : Sx, Q };
}
function areaOf(T, d0, Sx, g) {
  const pr = profile(d0, Sx, g);
  const tri = (x1, x2) => { const a = Math.max(pr.depthAt(x1), 0), b = Math.max(pr.depthAt(x2), 0); return ((a + b) / 2) * (x2 - x1); };
  return pr.W ? tri(0, Math.min(T, pr.W)) + (T > pr.W ? tri(pr.W, T) : 0) : (d0 * T) / 2;
}
export function frontalFlow(Wf, T, Sx, SL, n, g = {}, units = 'ft') {
  const gg = { W: g.W > 0 && g.a > 0 ? g.W : 0, a: gg0(g) };
  const d0 = kerbDepth(T, Sx, gg);
  return stripFlow(d0, 0, Math.min(Wf, T), Sx, SL, n, gg, units);
}
const gg0 = (g) => (g.W > 0 && g.a > 0 ? g.a : 0);

const cap = (v) => Math.max(0, v);
/** Curb-opening length for total interception (HEC-22 eq. 4-?: LT = Kc·Q^0.42·SL^0.3·(1/(n·Se))^0.6; Kc 0.817 m, 0.6 ft). */
function curbLT(Q, SL, n, Se, units) { return (U(units) === 'm' ? 0.817 : 0.6) * Math.pow(Q, 0.42) * Math.pow(SL, 0.3) * Math.pow(1 / (n * Se), 0.6); }

export function inletOnGrade(kind, sizes, g, Q, { units = 'ft' } = {}) {
  const u = U(units), s = { ...INLET_DEFAULTS(u), ...sizes }, clog = fin(s.clog) ? Math.min(Math.max(s.clog, 0), 1) : 0;
  const gt = gutter(Q, g.Sx, g.SL, g.n, g, u);
  if (!gt) return null;
  if (!(Q > 0)) return { Q: 0, T: 0, d: 0, captured: 0, bypass: 0, E: 1, form: kind, V: 0 };
  const gg = { W: g.W > 0 && g.a > 0 ? g.W : 0, a: g.W > 0 && g.a > 0 ? g.a : 0 };
  const grate = (q, gtq) => {
    // frontal flow ratio over the grate width, side flow ratio by velocity and length
    const Eo = Math.min(1, frontalFlow(s.W, gtq.T, g.Sx, g.SL, g.n, gg, u) / q);
    // HEC-22's constants carry units: 0.295 per m/s is 0.09 per ft/s, and 0.0828 in meters is 0.15 in feet (0.0828 · 3.2808^(2.3 − 1.8))
    const Rf = gtq.V > s.Vo ? Math.max(0, 1 - (u === 'm' ? 0.295 : 0.09) * (gtq.V - s.Vo)) : 1;
    const Rs = 1 / (1 + ((u === 'm' ? 0.0828 : 0.15) * Math.pow(gtq.V, 1.8)) / (g.Sx * Math.pow(s.L, 2.3)));
    const E = Rf * Eo + Rs * (1 - Eo);
    return { E, Eo, Rf, Rs, captured: q * E };
  };
  const curb = (q, gtq, L, depressed) => {
    const Se = g.Sx + (gg.W && depressed ? (gg.a / gg.W) * gtq.Eo : 0);
    const LT = curbLT(q, g.SL, g.n, Se, u);
    const E = L >= LT ? 1 : 1 - Math.pow(1 - L / LT, 1.8);
    return { E, LT, Se, captured: q * E };
  };
  let r;
  if (kind === 'grate') { const x = grate(Q, gt); r = { ...x, form: 'grate' }; }
  else if (kind === 'curb' || kind === 'slotted') { const x = curb(Q, gt, s.L, kind === 'curb'); r = { ...x, form: kind }; }
  else if (kind === 'combined') {
    const Lg = s.L, Lc = s.Lc;
    if (!(Lc > Lg + 1e-9)) { const x = grate(Q, gt); r = { ...x, form: 'combined-grate' }; }   // equal length: no more than the grate alone
    else {   // curb opening upstream of the grate (a sweeper): it takes what it can, the grate takes from the rest
      const c = curb(Q, gt, Lc - Lg, true), left = Q - c.captured, g2 = left > 0 ? gutter(left, g.Sx, g.SL, g.n, g, u) : null;
      const x = g2 ? grate(left, g2) : { captured: 0, Eo: 0, Rf: 1, Rs: 1 };
      r = { captured: c.captured + x.captured, E: (c.captured + x.captured) / Q, Eo: x.Eo, Rf: x.Rf, Rs: x.Rs, LT: c.LT, form: 'combined-sweeper' };
    }
  } else return null;
  const captured = Math.min(Q, cap(r.captured) * (1 - clog));
  return { Q, T: gt.T, d: gt.d, V: gt.V, captured, bypass: Q - captured, E: captured / Q, form: r.form, Eo: r.Eo, Rf: r.Rf, Rs: r.Rs, LT: r.LT };
}

// ---------------------------------------------------------------------------- sag
const CW = { gm: { m: 1.66, ft: 3.0 }, cm: { m: 1.6, ft: 3.0 }, cmd: { m: 1.25, ft: 2.3 } };
const GR = (units) => (U(units) === 'm' ? 9.81 : 32.174);
/** The flow an inlet takes at ponded depth d (a weir and an orifice form; the smaller rules): → { Q, form } */
function sagCapacity(kind, s, g, d, units) {
  const u = U(units), gr = GR(u), depressed = g.W > 0 && g.a > 0;
  const grate = () => {
    const P = 2 * s.W + s.L, Qw = CW.gm[u] * P * Math.pow(d, 1.5), Qo = 0.67 * s.open * s.W * s.L * Math.sqrt(2 * gr * d);
    return Qw <= Qo ? { Q: Qw, form: 'weir' } : { Q: Qo, form: 'orifice' };
  };
  const curb = (L) => {
    const Qw = depressed ? CW.cmd[u] * (L + 1.8 * (g.W || 0)) * Math.pow(d, 1.5) : CW.cm[u] * L * Math.pow(d, 1.5);
    const Qo = d > s.h / 2 ? 0.67 * s.h * L * Math.sqrt(2 * gr * (d - s.h / 2)) : 0;
    return d <= s.h / 2 || Qw <= Qo ? { Q: Qw, form: 'weir' } : { Q: Qo, form: 'orifice' };
  };
  if (kind === 'grate') return grate();
  if (kind === 'curb' || kind === 'slotted') return curb(s.L);
  const a = grate(), c = curb(Math.max(s.Lc, s.L));
  return { Q: a.Q + c.Q, form: a.form === c.form ? a.form : 'weir+orifice' };
}
export function inletInSag(kind, sizes, g, Q, { units = 'ft' } = {}) {
  const u = U(units), s = { ...INLET_DEFAULTS(u), ...sizes }, clog = fin(s.clog) ? Math.min(Math.max(s.clog, 0), 1) : 0;
  if (!KINDS.includes(kind) || !(g.Sx > 0)) return null;
  if (!(Q > 0)) return { Q: 0, T: 0, d: 0, captured: 0, bypass: 0, E: 1, form: 'weir' };
  const f = (d) => sagCapacity(kind, s, g, d, u).Q * (1 - clog);
  if (!(f(1e-3) >= 0) || clog >= 1) return null;
  let lo = 0, hi = 0.01;
  while (f(hi) < Q && hi < 1e4) hi *= 2;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (f(m) < Q) lo = m; else hi = m; }
  const d = (lo + hi) / 2, gg = { W: g.W > 0 && g.a > 0 ? g.W : 0, a: g.W > 0 && g.a > 0 ? g.a : 0 };
  return { Q, T: spreadOfDepth(d, g.Sx, gg), d, captured: Q, bypass: 0, E: 1, form: sagCapacity(kind, s, g, d, u).form };
}

/** One inlet at the flow Q arriving: → { Q, T, d, captured, bypass, E, form } or null (the gutter values cannot be worked with) */
export function runInlet(inlet, Q, units = 'ft') {
  const g = inlet.gutter || {};
  if (!(g.Sx > 0) || !(g.n > 0)) return null;
  const sag = inlet.location === 'sag' || !(g.SL > 0);
  return sag ? inletInSag(inlet.kind, inlet, g, Q, { units }) : inletOnGrade(inlet.kind, inlet, g, Q, { units });
}

/** A structure on a loop of bypass links (each inlet's `to`), else null. */
export function bypassLoop(structures) {
  const to = new Map((structures || []).filter((s) => s.inlet?.to).map((s) => [s.id, s.inlet.to]));
  for (const id of to.keys()) { const seen = new Set([id]); let c = to.get(id); while (c) { if (seen.has(c)) return c; seen.add(c); c = to.get(c); } }
  return null;
}

const num = (v, lo, hi, d) => (fin(v) && v >= lo && v <= hi ? v : d);
/** An inlet from the project file or the UI (untrusted): every field checked, else defaults; null when it is not an inlet. */
export function cleanInlet(o, units = 'ft') {
  if (!o || typeof o !== 'object' || !KINDS.includes(o.kind)) return null;
  const d = INLET_DEFAULTS(units), g = o.gutter && typeof o.gutter === 'object' ? o.gutter : {}, big = U(units) === 'm' ? 50 : 160;
  const W = num(g.W, 0, big, 0), a = num(g.a, 0, big, 0);
  return {
    kind: o.kind, location: LOCATIONS.includes(o.location) ? o.location : 'grade',
    L: num(o.L, 0.01, big, d.L), W: num(o.W, 0.01, big, d.W), Vo: num(o.Vo, 0, 100, d.Vo), open: num(o.open, 0.01, 1, d.open), h: num(o.h, 0.001, big, d.h), Lc: num(o.Lc, 0.01, big, d.Lc),
    clog: num(o.clog, 0, 0.99, 0), to: typeof o.to === 'string' && o.to.length < 40 ? o.to : null,
    gutter: { Sx: num(g.Sx, 0.0001, 1, d.gutter.Sx), SL: num(g.SL, 0, 1, d.gutter.SL), n: num(g.n, 0.001, 0.5, d.gutter.n), W: a ? W : 0, a: W ? a : 0 },
  };
}
