/* SPDX-License-Identifier: Apache-2.0 */
/**
 * barcommon.js — what the round, the general and the ring bar layouts share (0.12 DOME.11, lane rebar). Host-free; millimetres.
 *
 *  - the constants and the stock-length splitting (moved here from rebar.js, which re-exports them);
 *  - `Poly`: a 3D polyline with normals and arc length, cut into pieces and thinned to a drawable polyline;
 *  - BENDS AND HOOKS. Every length in the schedule is a centre-line length. When the person types a bend (mandrel) diameter D = m × the bar
 *    diameter d, the centre line of a bend turns on the radius  R = (D + d) / 2  (the mandrel's radius plus half the bar). That is geometry, not a
 *    code table. Two things follow, both exact:
 *      a corner of a bar that turns through the angle δ (a tie's corner, a dowel's bend): the two straight legs meet at a sharp corner; the real
 *      bar leaves each leg a tangent length T = R tan(δ/2) before the corner and follows the arc R δ, so the developed length is
 *            sharp-corner length − 2 R tan(δ/2) + R δ        (a right angle: − R (2 − π/2) = −0.4292 R)
 *      a HOOK of angle θ (90, 135 or 180 degrees) at the end of a bar: from the bar's end the centre line turns on the arc R θ and then runs a
 *      straight extension of e = (typed multiple) × d. Added to the length of the bar: R θ + e.
 *    A hook lies in the surface of the mat (it turns sideways, to the left of the bar's direction), so that it stays inside the shell; the
 *    detailer may turn it elsewhere. Empty boxes mean no hooks and sharp-corner lengths, with a line saying so.
 *  - the sideways offset of lapped pieces (one bar diameter within the mat's surface, alternating) and the schedule.
 *
 * Steel's density, 7850 kg/m³, is a physical constant (handbook value for carbon steel), not a code value.
 */
import { lookup } from './model.js';
import { citation } from './spec.js';

export const STEEL_DENSITY = 7850;
export const TAU = 2 * Math.PI, DEG = Math.PI / 180;
export const SET_ORDER = ['hoops', 'meridians', 'crown', 'trim', 'stem', 'wall', 'ringbeam', 'ties', 'dowels'];   // 0.12 DOME.34 (ring2): 'wall' = the mats of a ring's flat end walls
export const CODE = { hoops: 'H', meridians: 'M', crown: 'C', trim: 'T', stem: 'S', wall: 'W', ringbeam: 'R', ties: 'L', dowels: 'D' };
export const PREDEFINED = { hoops: 'RING', meridians: 'MAIN', crown: 'RING', trim: 'EDGE', stem: 'MAIN', wall: 'MAIN', ringbeam: 'MAIN', ties: 'LIGATURE', dowels: 'ANCHORING' };
export const COLOR = { hoops: '#c0392b', meridians: '#2471a3', crown: '#d68910', trim: '#8e44ad', stem: '#17a589', wall: '#148f77', ringbeam: '#6e2c00', ties: '#7d6608', dowels: '#1e8449' };
export const HOOK_TYPES = [0, 90, 135, 180];

/** n equal pieces of an open run of length l: l + (n - 1) lap ≤ n stock. */
export function splitOpen(l, stock, lap) {
  if (l <= stock + 1e-9) return { n: 1, e: l };
  const n = Math.ceil((l - lap) / (stock - lap) - 1e-9);
  return { n, e: (l + (n - 1) * lap) / n };
}
/** n equal pieces of a closed ring of circumference c, each overlapping the next by the lap: c + n lap. */
export function splitClosed(c, stock, lap) {
  const n = Math.max(1, Math.ceil(c / (stock - lap) - 1e-9));
  return { n, e: (c + n * lap) / n };
}

// ---- small vectors
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The length of a polyline of points (closed: back to the first). */
export function pathLength(p, closed = false) {
  let s = 0;
  for (let i = 1; i < p.length; i++) s += dist3(p[i - 1], p[i]);
  if (closed && p.length > 2) s += dist3(p[p.length - 1], p[0]);
  return s;
}

/**
 * A fine 3D polyline with a unit normal at every point and its arc length. `closed` = the last point joins the first.
 * at(a) → { p, n }; slice(a0, a1) → { p: [...], n: [...] } the fine points from arc a0 to a1 (a1 may pass the length of a closed curve: it wraps).
 */
export class Poly {
  constructor(p, n, closed = false) {
    this.p = p; this.n = n; this.closed = closed;
    const m = p.length, cum = [0];
    for (let i = 1; i < m; i++) cum.push(cum[i - 1] + dist3(p[i - 1], p[i]));
    if (closed) cum.push(cum[m - 1] + dist3(p[m - 1], p[0]));
    this.cum = cum; this.L = cum[cum.length - 1]; this.m = m;
  }
  seg(a) {   // the segment index with cum[i] <= a <= cum[i + 1]
    const c = this.cum; let lo = 0, hi = c.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c[mid] <= a) lo = mid; else hi = mid - 1; }
    return lo;
  }
  at(a) {
    const L = this.L;
    if (this.closed) a = ((a % L) + L) % L; else a = Math.min(L, Math.max(0, a));
    const i = this.seg(a), j = (i + 1) % this.m, w = (a - this.cum[i]) / ((this.cum[i + 1] - this.cum[i]) || 1);
    const P = this.p[i], Q = this.p[j], N = this.n[i], M = this.n[j];
    return { p: [P[0] + w * (Q[0] - P[0]), P[1] + w * (Q[1] - P[1]), P[2] + w * (Q[2] - P[2])], n: unit3([N[0] + w * (M[0] - N[0]), N[1] + w * (M[1] - N[1]), N[2] + w * (M[2] - N[2])]) };
  }
  slice(a0, a1) {
    const p = [], n = [], first = this.at(a0);
    p.push(first.p); n.push(first.n);
    if (!this.closed) {
      for (let i = this.seg(a0) + 1; i < this.m && this.cum[i] < a1 - 1e-9; i++) { if (this.cum[i] > a0 + 1e-9) { p.push(this.p[i]); n.push(this.n[i]); } }
    } else {
      const L = this.L, start = Math.floor(a0 / L);
      for (let k = start; k * L < a1; k++) for (let i = 0; i < this.m; i++) { const a = k * L + this.cum[i]; if (a > a0 + 1e-9 && a < a1 - 1e-9) { p.push(this.p[i]); n.push(this.n[i]); } }
    }
    const last = this.at(a1);
    p.push(last.p); n.push(last.n);
    return { p, n };
  }
}

/** Move every point of a fine slice sideways within the mat's surface by `d` (to the left of the direction of travel, for a positive d). */
export function lapShift(sl, d) {
  if (!d) return sl;
  const { p, n } = sl, m = p.length, out = [];
  for (let i = 0; i < m; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(m - 1, i + 1)], t = unit3(sub3(b, a)), l = unit3(cross3(n[i], t));
    out.push([p[i][0] + d * l[0], p[i][1] + d * l[1], p[i][2] + d * l[2]]);
  }
  return { p: out, n };
}

/** Thin a fine polyline: keep the first, the last and every point where the direction has turned by `turn` degrees since the last kept one, or `maxSeg` mm have passed. */
export function decimate(p, turn = 4, maxSeg = 2500) {
  const m = p.length;
  if (m <= 2) return p.slice();
  const out = [p[0]], dir = (a, b) => unit3(sub3(b, a)), lim = Math.cos(turn * DEG);
  let lastDir = dir(p[0], p[1]), lastI = 0, acc = 0;
  for (let i = 1; i < m - 1; i++) {
    acc += dist3(p[i - 1], p[i]);
    const dnext = dir(p[i], p[i + 1]);
    if (dot3(lastDir, dnext) < lim || acc >= maxSeg) { out.push(p[i]); lastDir = dnext; lastI = i; acc = 0; }
  }
  void lastI;
  out.push(p[m - 1]);
  return out;
}

// ---- bends and hooks
/** The centre-line radius of a bend on a mandrel of diameter `mandrel` for a bar of diameter `dia`: (mandrel + dia) / 2. */
export const bendRadius = (dia, mult) => ((mult + 1) * dia) / 2;
/** The length a hook adds at the end of a bar: the arc R θ and the straight extension. θ in degrees. */
export const hookExtra = (R, theta, ext) => R * theta * DEG + ext;
/** What a corner of deflection δ (degrees) takes off the sharp-corner length: 2 R tan(δ/2) − R δ. */
export const cornerSaving = (R, deltaDeg) => 2 * R * Math.tan((deltaDeg * DEG) / 2) - R * deltaDeg * DEG;

/** The points of a hook from the end E of a bar, leaving along `Tout` in the surface with normal `n`, turning toward `side` × (n × Tout); the first point after E first. */
export function hookPoints(E, Tout, n, side, R, theta, ext) {
  let L = unit3(cross3(n, Tout)); L = unit3(sub3(L, mul3(Tout, dot3(L, Tout)))); if (side < 0) L = mul3(L, -1);
  const pts = [], steps = Math.max(2, Math.ceil(theta / 6)), th = theta * DEG;
  for (let k = 1; k <= steps; k++) {
    const f = (th * k) / steps, c = Math.cos(f), s = Math.sin(f);
    pts.push(add3(E, add3(mul3(Tout, R * s), mul3(L, R * (1 - c)))));
  }
  if (ext > 0) { const d = add3(mul3(Tout, Math.cos(th)), mul3(L, Math.sin(th))); pts.push(add3(pts[pts.length - 1], mul3(d, ext))); }
  return pts;
}
/** A polyline with a hook at either end: hA, hB = { theta, ext, R } or null; nA, nB the surface normals there. */
export function withHooks(p, nA, nB, hA, hB) {
  let out = p.slice();
  if (hB) { const T = unit3(sub3(p[p.length - 1], p[p.length - 2])); out = out.concat(hookPoints(p[p.length - 1], T, nB, 1, hB.R, hB.theta, hB.ext)); }
  if (hA) { const T = unit3(sub3(p[0], p[1])); out = hookPoints(p[0], T, nA, -1, hA.R, hA.theta, hA.ext).reverse().concat(out); }
  return out;
}

/**
 * Round the corners of a polyline with arcs of centre-line radius R (closed = the last point joins the first). The tangent length is limited to half
 * of the shorter leg. → { pts, length (developed: the sum of the legs minus 2 R tan(δ/2) + R δ at each corner), corners }.
 */
export function filletPath(P, R, closed = false) {
  const m = P.length, out = [], from = closed ? 0 : 1, to = closed ? m : m - 1;
  let developed = 0, corners = 0;
  if (!closed) out.push(P[0]);
  for (let i = from; i < to; i++) {
    const a = P[(i + m - 1) % m], b = P[i], c = P[(i + 1) % m], u1 = unit3(sub3(a, b)), u2 = unit3(sub3(c, b));
    const cosg = Math.max(-1, Math.min(1, dot3(u1, u2))), gam = Math.acos(cosg), delta = Math.PI - gam;   // the angle between the legs; the turn
    if (delta < 1e-6) { out.push(b); continue; }
    let T = R * Math.tan(delta / 2); const lim = Math.min(dist3(a, b) / (closed || i > 1 ? 2 : 1), dist3(b, c) / (closed || i < m - 2 ? 2 : 1));   // a leg shared with the next corner gives half of it to each
    let r = R; if (T > lim) { T = lim; r = T / Math.tan(delta / 2); }
    const A = add3(b, mul3(u1, T)), B = add3(b, mul3(u2, T)), bis = unit3(add3(u1, u2)), cen = add3(b, mul3(bis, r / Math.sin(gam / 2)));
    const va = unit3(sub3(A, cen)), vb = unit3(sub3(B, cen)), steps = Math.max(2, Math.ceil((delta / DEG) / 6));
    const ax = unit3(cross3(va, vb)), ang = Math.acos(Math.max(-1, Math.min(1, dot3(va, vb))));
    for (let k = 0; k <= steps; k++) {
      const f = (ang * k) / steps, cf = Math.cos(f), sf = Math.sin(f);
      const rot = add3(add3(mul3(va, cf), mul3(cross3(ax, va), sf)), mul3(ax, dot3(ax, va) * (1 - cf)));
      out.push(add3(cen, mul3(rot, r)));
    }
    developed -= 2 * T - r * delta; corners++;
  }
  if (!closed) out.push(P[m - 1]);
  for (let i = 1; i < m; i++) developed += dist3(P[i - 1], P[i]);
  if (closed) developed += dist3(P[m - 1], P[0]);
  return { pts: out, length: developed, corners };
}

// ---- the bar input beyond today's boxes
export const BAR_FIELDS2 = ['barBend', 'barHookExt', 'barHookHoops', 'barHookMeridians', 'barHookStem', 'barHookTrim', 'barHookRingbeam', 'barHookTies'];
export const HOOK_FIELDS = { barHookHoops: 'hoops', barHookMeridians: 'meridians', barHookStem: 'stem', barHookTrim: 'trim', barHookRingbeam: 'ringbeam', barHookTies: 'ties' };
export const HOOK_CHOICES = ['none', '90', '135', '180'];
export const HOOK_SELECT_FIELDS = Object.keys(HOOK_FIELDS);
export const LIMITS2 = { barBend: [1, 40], barHookExt: [0, 40] };

/** Read the new boxes of the raw input into `values` / `problems` / `typed` (cleanBarInput of rebar.js calls it). */
export function cleanBarInput2(src, values, problems, typed) {
  values.hook = { hoops: 0, meridians: 0, stem: 0, trim: 0, ringbeam: 0, ties: 0 };
  values.bend = 0; values.hookExt = 0;
  for (const k of BAR_FIELDS2) {
    const v = src[k], empty = v === undefined || v === null || v === '' || v === 'none';
    if (empty) continue;
    if (HOOK_FIELDS[k]) {
      const n = Number(v);
      if (HOOK_TYPES.includes(n) && n > 0) { values.hook[HOOK_FIELDS[k]] = n; typed.push(k); } else problems.push({ field: k, why: 'choice' });
      continue;
    }
    const [lo, hi] = LIMITS2[k], n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) { problems.push({ field: k, why: 'range', lo, hi }); continue; }
    values[k === 'barBend' ? 'bend' : 'hookExt'] = n; typed.push(k);
  }
}

/**
 * The bend diameter, the hooks and the extension in force. A person's own figure always stands; an empty box is filled from a spec pack's rule when the
 * pack holds a number (`bars.bend.min`: a multiple of the bar diameter; `bars.hook`: the extension in bar diameters), with its clause shown; no pack,
 * no code default: no bends, no hooks.
 * → { bend (multiple, 0 = none), bendFrom ('yours' | 'pack' | 'none'), bendCite, ext, extFrom, extCite, hook: { set: degrees } (zero where no bend), typedHooks (any hook typed) }.
 */
export function resolveBends(inp, spec, remarks) {
  const v = inp.values, out = { bend: 0, bendFrom: 'none', bendCite: '', ext: 0, extFrom: 'none', extCite: '', hook: { ...v.hook }, typedHooks: Object.values(v.hook).some((x) => x > 0) };
  if (v.bend > 0) { out.bend = v.bend; out.bendFrom = 'yours'; } else {
    const rec = lookup(spec, ['bars.bend.min']);
    if (rec && rec.number > 0) { out.bend = rec.number; out.bendFrom = 'pack'; out.bendCite = citation(spec, rec); remarks.push({ code: 'bend.pack', vars: { mult: rec.number, cite: out.bendCite } }); }
  }
  if (inp.typed.includes('barHookExt')) { out.ext = v.hookExt; out.extFrom = 'yours'; } else {
    const rec = lookup(spec, ['bars.hook']);
    if (rec && rec.number > 0 && out.typedHooks && out.bend > 0) { out.ext = rec.number; out.extFrom = 'pack'; out.extCite = citation(spec, rec); remarks.push({ code: 'hook.pack', vars: { mult: rec.number, cite: out.extCite } }); }
  }
  if (!(out.bend > 0)) {
    for (const k of Object.keys(out.hook)) out.hook[k] = 0;
    remarks.push({ code: out.typedHooks ? 'hook.nobend' : 'bend.none', vars: {} });
  } else if (out.typedHooks && !(out.ext > 0)) remarks.push({ code: 'hook.noext', vars: {} });
  return out;
}

/**
 * The lap length in force. A person's own multiple of the bar diameter stands; an empty box is filled from the pack's `bars.lap.min` when the pack
 * holds a number (a multiple of the bar diameter), clause shown; a pack that holds only a sentence is listed under Checks (spec.js) and the box stays
 * empty; no pack: no laps. → { mult, from ('yours' | 'pack' | 'none'), cite }.
 */
export function resolveLap(inp, spec, remarks) {
  if (inp.values.lapDia > 0) return { mult: inp.values.lapDia, from: 'yours', cite: '' };
  const rec = lookup(spec, ['bars.lap.min']);
  if (rec && rec.number > 0 && rec.number < 100) { const cite = citation(spec, rec); remarks.push({ code: 'lap.pack', vars: { mult: rec.number, cite } }); return { mult: rec.number, from: 'pack', cite }; }
  const sentence = spec && ((spec.values && spec.values['bars.lap.min']) || (spec.more && spec.more['bars.lap.min']));
  remarks.push({ code: sentence && sentence.read !== 'none' && typeof sentence.value === 'string' ? 'lap.sentence' : 'lap.none', vars: {} });
  return { mult: 0, from: 'none', cite: '' };
}

/**
 * Give every piece its hooks and its real bends. ctx = { bends (resolveBends), normalAt(point, piece) → unit normal }. A piece may carry `ends: [bool, bool]`
 * (an end of a whole bar, where a hook goes; the joints of a lapped bar are not ends), `nrm: [nA, nB]` (the normals there), `path()`, `len`.
 * Ties and dowels (`shape` 'tie' / 'dowel', `legs`) get fillet arcs at their corners. Returns the number of hooks and bends made.
 */
export function finishBends(pieces, ctx) {
  const b = ctx.bends;
  let hooks = 0, bends = 0;
  if (!b || !(b.bend > 0)) return { hooks, bends };
  for (const p of pieces) {
    const R = bendRadius(p.dia, b.bend), theta = b.hook[p.set] || 0, ext = b.ext * p.dia, path0 = p.path;
    if (p.shape === 'tie' || p.shape === 'dowel') {
      const base = path0(), isTie = p.shape === 'tie';
      let pts = base, closed = !!p.closed, extra = 0;
      if (isTie && theta > 0) {   // a hooked tie: open at the middle of its top side, a hook at each end (turned into the core)
        const a = base[0], c = base[1], mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
        pts = [mid, base[1], base[2], base[3], base[0], mid]; closed = false; extra = 2 * hookExtra(R, theta, ext);
      }
      const f = filletPath(pts, R, closed);
      bends += f.corners;
      let drawn = f.pts, nrm = null;
      if (isTie && theta > 0) {
        const cen = [(base[0][0] + base[2][0]) / 2, (base[0][1] + base[2][1]) / 2, (base[0][2] + base[2][2]) / 2];
        // the hooks turn toward the core: the tie's plane normal is chosen so that (n x T) points inward
        const T0 = unit3(sub3(f.pts[0], f.pts[1])), Tn = unit3(sub3(f.pts[f.pts.length - 1], f.pts[f.pts.length - 2]));
        const inward = unit3(sub3(cen, f.pts[0])), pn = unit3(cross3(unit3(sub3(base[1], base[0])), unit3(sub3(base[2], base[1]))));
        const nn = dot3(cross3(pn, Tn), inward) >= 0 ? pn : mul3(pn, -1);
        nrm = [nn, nn];
        drawn = withHooks(f.pts, nrm[0], nrm[1], { theta, ext, R }, { theta, ext, R });
        void T0;
        hooks += 2;
      }
      p.len = f.length + extra; p.sharp = pathLength(base, !!p.closed); p.bentFrom = p.sharp;
      p.path = () => drawn; p.closed = closed;
      continue;
    }
    if (theta > 0 && p.ends && (p.ends[0] || p.ends[1]) && !p.closed) {
      const base = path0(), nA = p.nrm ? p.nrm[0] : ctx.normalAt(base[0], p), nB = p.nrm ? p.nrm[1] : ctx.normalAt(base[base.length - 1], p);
      const hA = p.ends[0] ? { theta, ext, R } : null, hB = p.ends[1] ? { theta, ext, R } : null;
      const drawn = withHooks(base, nA, nB, hA, hB), n = (hA ? 1 : 0) + (hB ? 1 : 0);
      p.len += n * hookExtra(R, theta, ext); p.hooks = n; hooks += n;
      p.path = () => drawn;
    }
  }
  return { hooks, bends };
}

/**
 * The schedule from the pieces: one row (mark) for each set, face, size, shape and length. `exact`: a row's total is the sum of its pieces' lengths (the
 * general layouts, whose bars all differ a little) instead of number × the first one's.
 */
export function makeSchedule(pieces, faceMark, exact = false) {
  const groups = new Map();
  for (const p of pieces) {
    const key = [p.set, p.face, p.dia, p.shape, Math.round(p.len), p.radius === null || p.radius === undefined ? '' : Math.round(p.radius / 10), p.legs ? p.legs.map(Math.round).join('/') : '', p.hooks || 0].join('|');
    let g = groups.get(key); if (!g) { g = { set: p.set, face: p.face, dia: p.dia, shape: p.shape, len: p.len, radius: p.radius ?? null, legs: p.legs || null, hooks: p.hooks || 0, list: [], lap: 0 }; groups.set(key, g); }
    g.list.push(p); g.lap += p.lap || 0;
  }
  const seq = {}, rows = [];
  const ordered = [...groups.values()].sort((x, y) => SET_ORDER.indexOf(x.set) - SET_ORDER.indexOf(y.set) || (x.face < y.face ? -1 : x.face > y.face ? 1 : 0) || x.dia - y.dia || (x.radius || 0) - (y.radius || 0) || x.len - y.len);
  for (const g of ordered) {
    const pre = CODE[g.set] + faceMark(g.face), n = (seq[pre] = (seq[pre] || 0) + 1);
    const number = g.list.length, sum = exact ? g.list.reduce((s, p) => s + p.len, 0) : number * g.len, total = sum / 1000, mass = total * ((Math.PI * g.dia * g.dia) / 4 / 1e6) * STEEL_DENSITY;
    rows.push({ mark: pre + n, set: g.set, face: g.face, size: g.dia, shape: g.shape, number, length: exact ? sum / number : g.len, total, mass, radius: g.radius, legs: g.legs, hooks: g.hooks, lap: g.lap / 1000, group: g });
  }
  const totals = { pieces: pieces.length, length: rows.reduce((s, r) => s + r.total, 0), lap: pieces.reduce((s, p) => s + (p.lap || 0), 0) / 1000, mass: rows.reduce((s, r) => s + r.mass, 0) };
  const sets = SET_ORDER.map((id) => { const rs = rows.filter((r) => r.set === id); return { set: id, marks: rs.length, pieces: rs.reduce((s, r) => s + r.number, 0), length: rs.reduce((s, r) => s + r.total, 0), mass: rs.reduce((s, r) => s + r.mass, 0) }; }).filter((x) => x.pieces > 0);
  return { rows, totals, sets };
}

/**
 * OURS, chosen for responsiveness and for what a person can place and spray by hand: NOT from any standard, code or manufacturer. (0.12.1, owner 2026-11-26.)
 *  MIN_BAR_SPACING  75 mm (3 in): below it a typed spacing (shell bars, ties, dowels) is WARNED about with its effect in numbers; it is never refused.
 *  SOFT_CAP_BARS    20,000 bars: above it the bars are not laid out on every change: the page shows the estimate and asks ("Lay the bars out anyway").
 *  HARD_STOP_BARS   200,000 bars: far above anything real (a typing slip such as 2 mm): not laid out at all, and it says why.
 * (The bar count is an estimate from the mat's surface and the spacings, made BEFORE the layout.)
 *  SOFT_CAP_MS      5,000 ms: a fourth number, added by lane rebar2 and open to the owner's veto: the estimated time to lay the bars out above which the page asks too. The general layout takes
 *                   about 24 s for 5,000 bars (a 30 m oval at 20 mm) and over ten minutes for 20,000, so a cap on the count alone would leave long waits on every change below it.
 */
export const MIN_BAR_SPACING = 75, SOFT_CAP_BARS = 20000, HARD_STOP_BARS = 200000, SOFT_CAP_MS = 5000;
/** Kept for older callers: the hard stop. The most bar pieces drawn, the most elements (past it one element for each set and size). */
export const MAX_BARS = HARD_STOP_BARS, MAX_DRAWN = 40000, MAX_ELEMENTS = 300;

/** The schedule's rows as elements: one IfcReinforcingBar element for each mark holding every piece of it (a set and size when there are too many marks). */
export function barElements(rows, d, v = {}) {
  const make = (key, set, name, list, mark, size) => {
    const e = { key, group: 'bars', ifc: 'IFCREINFORCINGBAR', predefined: PREDEFINED[set], objectType: set, name, material: 'steel', color: COLOR[set], alpha: 1, pieces: [], props: { Mark: mark, BarDiameterMm: size }, qty: {} };
    let len = 0;
    for (const g of list) for (const p of g.list) {
      const path = p.path(); if (path.length < 2) continue;
      const pc = { bar: true, path, dia: p.dia }; if (p.closed) pc.closed = true;
      e.pieces.push(pc); len += p.len;
    }
    e.props.Pieces = e.pieces.length; e.qty.length = len;
    return e;
  };
  const els = [];
  if (rows.length <= MAX_ELEMENTS) for (const r of rows) els.push(make('bar.' + r.mark, r.set, 'Bar ' + r.mark + ' ' + r.size + ' mm', [r.group], r.mark, r.size));
  else {
    const by = new Map();
    for (const r of rows) { const k = r.set + '|' + r.face + '|' + r.size; if (!by.has(k)) by.set(k, { set: r.set, face: r.face, size: r.size, rows: [] }); by.get(k).rows.push(r); }
    let n = 0;
    for (const g of by.values()) { n++; els.push(make('bar.set' + n, g.set, 'Bars ' + g.set + ' ' + g.size + ' mm', g.rows.map((r) => r.group), g.rows[0].mark + '+', g.size)); }
  }
  return els.filter((e) => e.pieces.length);
}
