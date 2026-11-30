/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-fcstd is a standalone library; its errors are codes (the app words them). */
/**
 * brep.js — the text form of an OpenCascade boundary representation ("CASCADE Topology V1/V2/V3", the .brp entries of an
 * .FCStd file), read into plain tables (0.12 ORS4.5). Written from the published "BRep Format" specification (the format
 * description in the Open CASCADE documentation) and from what real files hold; no CAD program's source was read.
 *
 *   parseBrep(text) → { version, locations: [m|null…], curves, surfaces, shapes: [record…] (file order), root: ref | null }
 *     m is a 3×4 matrix, row major [r00 r01 r02 tx, r10 …]; null = identity.
 *     a curve is { t: 'line'|'circle'|'ellipse'|'parabola'|'hyperbola'|'bspline'|'trimmed'|'offset', … };
 *     a surface is { t: 'plane'|'cylinder'|'cone'|'sphere'|'torus'|'extrusion'|'revolution'|'bspline'|'trimmed'|'offset', … };
 *     a Bezier curve or surface is read as the B-spline it equals.
 *     shape record: { type: 'Ve'|'Ed'|'Wi'|'Fa'|'Sh'|'So'|'CS'|'Co', subs: [ref…], … }; ref = { i (index into shapes),
 *     o: '+'|'-'|'i'|'e', loc: location number (0 = identity) }.
 *
 * Only the geometry in space and the topology are kept. The curves on surfaces (2D curves), 3D polygons and stored
 * triangulations are read over (the tessellator projects the 3D edge points onto each surface).
 * The text is untrusted: every count is limited by the length of the text, and anything unreadable throws FcError.
 */

export class FcError extends Error { constructor(key, vars = {}) { super(key); this.code = key; this.vars = vars; this.name = 'FcError'; } }
const bad = (what) => { throw new FcError('ccfc.err.shape_bad', { what }); };

export const MAX_TOKENS = 20e6;
const CONT = /^(-?\d+)(C0|C1|C2|C3|CN|G1|G2)$/;

function tokens(text) {
  const raw = text.split(/\s+/);
  if (raw.length > MAX_TOKENS) bad('size');
  let i = 0;
  const pushed = [];
  return {
    count: raw.length,
    peek() { if (pushed.length) return pushed[pushed.length - 1]; while (i < raw.length && raw[i] === '') i++; return raw[i]; },
    next() {
      if (pushed.length) return pushed.pop();
      while (i < raw.length && raw[i] === '') i++;
      if (i >= raw.length) bad('cut short');
      const t = raw[i++];
      const m = CONT.exec(t);   // "170CN": a continuity order written against the number before it
      if (m) { pushed.push(m[2]); return m[1]; }
      return t;
    },
  };
}

export function parseBrep(text) {
  const vm = /CASCADE Topology V([123])/.exec(text.slice(0, 400));
  if (!vm) bad('not a shape file');
  const version = +vm[1];
  const start = text.indexOf('Locations', vm.index);
  if (start < 0) bad('no locations');
  const tk = tokens(text.slice(start));
  const word = (w) => { const t = tk.next(); if (t !== w) bad('expected ' + w); };
  const real = () => { const v = Number(tk.next()); if (!Number.isFinite(v)) bad('number'); return v; };
  const int = () => { const v = real(); if (!Number.isInteger(v)) bad('integer'); return v; };
  const count = () => { const n = int(); if (n < 0 || n > tk.count) bad('count'); return n; };
  const p3 = () => [real(), real(), real()];
  const p2 = () => [real(), real()];
  const reals = (n) => { for (let k = 0; k < n; k++) real(); };

  // ---- locations
  word('Locations');
  const locations = [null];
  const nl = count();
  for (let n = 1; n <= nl; n++) {
    const kind = int();
    if (kind === 1) { const m = []; for (let k = 0; k < 12; k++) m.push(real()); locations.push(m); }
    else if (kind === 2) {
      let m = null;
      for (let guard = 0; ; guard++) {
        const j = int();
        if (j === 0) break;
        const pw = int();
        if (j < 1 || j >= n || guard > 1000 || Math.abs(pw) > 64) bad('location');
        let b = locations[j];
        if (pw < 0) b = invert(b);
        // each pair listed is applied outside the ones before it: the only order in which a face's, its wire's and an
        // edge's locations in real files cancel to the edge's place (the specification's formula is a picture)
        for (let k = 0; k < Math.abs(pw); k++) m = mulM(b, m);
      }
      locations.push(m);
    } else bad('location kind');
  }

  // ---- 2D curves (read over)
  const poles = (n, dim, rational) => { const P = [], W = rational ? [] : null; for (let k = 0; k < n; k++) { const q = []; for (let d = 0; d < dim; d++) q.push(real()); P.push(q); if (rational) W.push(real()); } return { P, W }; };
  const knots = (n) => { const K = [], M = []; for (let k = 0; k < n; k++) { K.push(real()); const m = int(); if (m < 1 || m > 100) bad('multiplicity'); M.push(m); } return { K, M }; };
  const curve = (dim, depth = 0) => {
    if (depth > 8) bad('nesting');
    const kind = int(), pt = dim === 3 ? p3 : p2;
    const axes = () => (dim === 3 ? { o: p3(), n: p3(), x: p3(), y: p3() } : { o: p2(), x: p2(), y: p2() });
    switch (kind) {
      case 1: return { t: 'line', o: pt(), d: pt() };
      case 2: return { t: 'circle', ...axes(), r: real() };
      case 3: return { t: 'ellipse', ...axes(), a: real(), b: real() };
      case 4: return { t: 'parabola', ...axes(), f: real() };
      case 5: return { t: 'hyperbola', ...axes(), a: real(), b: real() };
      case 6: {   // Bezier: rational flag, degree, degree + 1 poles
        const rat = int(), p = count();
        const q = poles(p + 1, dim, rat);
        return { t: 'bspline', p, ...q, U: [...Array(p + 1).fill(0), ...Array(p + 1).fill(1)] };
      }
      case 7: {
        const rat = int(), periodic = int(), p = count(), np = count(), nk = count();
        const q = poles(np, dim, rat), k = knots(nk);
        return { t: 'bspline', p, ...unwrap(q.P, q.W, k.K, k.M, p, periodic) };
      }
      case 8: { const a = real(), b = real(); return { t: 'trimmed', a, b, base: curve(dim, depth + 1) }; }
      case 9: { const d = real(); const dir = dim === 3 ? p3() : null; return { t: 'offset', d, dir, base: curve(dim, depth + 1) }; }
      default: return bad('curve kind ' + kind);
    }
  };
  word('Curve2ds');
  for (let n = count(); n > 0; n--) curve(2);

  word('Curves');
  const curves = [null];
  for (let n = count(); n > 0; n--) curves.push(curve(3));

  word('Polygon3D');
  for (let n = count(); n > 0; n--) { const nn = count(), par = int(); real(); reals(3 * nn); if (par) reals(nn); }

  word('PolygonOnTriangulations');
  for (let n = count(); n > 0; n--) { const nn = count(); reals(nn); word('p'); real(); if (int()) reals(nn); }

  const surface = (depth = 0) => {
    if (depth > 8) bad('nesting');
    const kind = int();
    const ax = () => ({ o: p3(), z: p3(), x: p3(), y: p3() });
    switch (kind) {
      case 1: { const a = ax(); return { t: 'plane', ...a }; }
      case 2: return { t: 'cylinder', ...ax(), r: real() };
      case 3: return { t: 'cone', ...ax(), r: real(), angle: real() };
      case 4: return { t: 'sphere', ...ax(), r: real() };
      case 5: return { t: 'torus', ...ax(), R: real(), r: real() };
      case 6: return { t: 'extrusion', d: p3(), base: curve(3) };
      case 7: return { t: 'revolution', o: p3(), d: p3(), base: curve(3) };
      case 8: {   // Bezier: u and v rational flags, u and v degrees, (u + 1) × (v + 1) poles
        const ur = int(), vr = int(), pu = count(), pv = count();
        if ((pu + 1) * (pv + 1) > 10000) bad('poles');
        const P = [], W = ur || vr ? [] : null;
        for (let a = 0; a <= pu; a++) { const q = poles(pv + 1, 3, ur || vr); P.push(q.P); if (W) W.push(q.W); }
        const U = (p) => [...Array(p + 1).fill(0), ...Array(p + 1).fill(1)];
        return { t: 'bspline', pu, pv, P, W, U: U(pu), V: U(pv) };
      }
      case 9: {
        const ur = int(), vr = int(), uper = int(), vper = int(), pu = count(), pv = count(), nu = count(), nv = count(), nku = count(), nkv = count();
        if (nu * nv > 250000) bad('poles');
        let P = [], W = ur || vr ? [] : null;
        for (let a = 0; a < nu; a++) { const q = poles(nv, 3, ur || vr); P.push(q.P); if (W) W.push(q.W); }
        const ku = knots(nku), kv = knots(nkv);
        // periodic directions unwrapped: u over the rows, then v over each row
        const u = unwrap(P, W, ku.K, ku.M, pu, uper);
        P = u.P; W = u.W;
        let Vk = null;
        const P2 = [], W2 = W ? [] : null;
        for (let a = 0; a < P.length; a++) { const v = unwrap(P[a], W ? W[a] : null, kv.K, kv.M, pv, vper); P2.push(v.P); if (W2) W2.push(v.W); Vk = v.U; }
        return { t: 'bspline', pu, pv, P: P2, W: W2, U: u.U, V: Vk };
      }
      case 10: { const r = [real(), real(), real(), real()]; return { t: 'trimmed', r, base: surface(depth + 1) }; }
      case 11: { const d = real(); return { t: 'offset', d, base: surface(depth + 1) }; }
      default: return bad('surface kind ' + kind);
    }
  };
  word('Surfaces');
  const surfaces = [null];
  for (let n = count(); n > 0; n--) surfaces.push(surface());

  word('Triangulations');
  const triangulations = count();
  for (let n = 0; n < triangulations; n++) {
    const nn = count(), nt = count(), par = int(), normals = version >= 3 ? int() : 0;
    real();
    reals(3 * nn); if (par) reals(2 * nn); reals(3 * nt); if (normals) reals(3 * nn);
  }

  // ---- shapes: numbered backwards from the end, so a sub-shape is always already read
  word('TShapes');
  const ns = count();
  const shapes = [];
  const ref = (tok, at) => {
    const o = tok[0];
    if (o !== '+' && o !== '-' && o !== 'i' && o !== 'e') bad('orientation');
    const num = Number(tok.slice(1));
    const i = ns - num;
    const loc = int();
    if (!Number.isInteger(num) || i < 0 || i >= at || loc < 0 || loc >= locations.length) bad('shape reference');
    return { i, o, loc };
  };
  const locNo = () => { const l = int(); if (l < 0 || l >= locations.length) bad('location reference'); return l; };
  for (let n = 0; n < ns; n++) {
    const type = tk.next();
    const rec = { type, subs: [] };
    if (type === 'Ve') {
      rec.tol = real(); rec.p = p3();
      for (let guard = 0; ; guard++) {
        if (guard > 10000) bad('vertex');
        real();
        const k = int();
        if (k === 0) break;
        if (k === 1) { int(); int(); } else if (k === 2) { int(); int(); int(); } else if (k === 3) { real(); int(); int(); } else bad('vertex data');
      }
    } else if (type === 'Ed') {
      rec.tol = real(); int(); int(); rec.degenerate = int() === 1;
      for (let guard = 0; ; guard++) {
        if (guard > 10000) bad('edge');
        const k = int();
        if (k === 0) break;
        if (k === 1) { const c = int(), loc = locNo(), a = real(), b = real(); if (c > 0 && c < curves.length) rec.curve = { c, loc, a, b }; }
        else if (k === 2) { int(); int(); int(); real(); real(); if (version >= 2) reals(4); }
        else if (k === 3) { int(); int(); tk.next(); int(); int(); real(); real(); if (version >= 2) reals(4); }
        else if (k === 4) { tk.next(); reals(4); }
        else if (k === 5) reals(2);
        else if (k === 6) reals(3);
        else if (k === 7) reals(4);
        else bad('edge data');
      }
    } else if (type === 'Fa') {
      int(); rec.tol = real(); rec.surface = int(); rec.loc = locNo();
      if (rec.surface < 0 || rec.surface >= surfaces.length) bad('surface reference');
      if (tk.peek() === '2') { tk.next(); int(); }   // a stored triangulation (the flag word that follows is seven digits)
    } else if (!['Wi', 'Sh', 'So', 'CS', 'Co'].includes(type)) bad('shape type ' + String(type).slice(0, 12));
    const flags = tk.next();
    if (!/^[01]{7}$/.test(flags)) bad('shape flags');
    rec.closed = flags[4] === '1';
    for (let guard = 0; ; guard++) {
      const t = tk.next();
      if (t === '*') break;
      if (guard > 200000) bad('sub-shapes');
      rec.subs.push(ref(t, n));
    }
    shapes.push(rec);
  }
  // the last record: the whole shape's orientation and place ("*" or nothing for an empty one)
  let root = null;
  if (ns) { const t = tk.next(); if (t !== '*') root = ref(t, ns); }
  return { version, locations, curves, surfaces, shapes, root, triangulations };
}

/** A periodic B-spline as the equal unperiodic one: flat knots carried one period past each end, the first poles again at
 *  the end. P is a list (points, or rows of points). → { P, W, U (flat) }. */
export function unwrap(P, W, K, M, p, periodic) {
  const flat = [];
  K.forEach((k, i) => { for (let m = 0; m < M[i]; m++) flat.push(k); });
  if (!periodic) return { P, W, U: flat };
  const T = K[K.length - 1] - K[0], first = M[0], n = flat.length - M[M.length - 1];   // poles in one period
  const extra = p + 1 - first;
  if (n !== P.length || extra < 0 || !(T > 0)) bad('periodic spline');
  const base = flat.slice(0, n);   // one period of flat knots (the last knot belongs to the next period)
  const U = [];
  for (let k = extra; k >= 1; k--) U.push(base[(((n - k) % n) + n) % n] - T * Math.ceil(k / n));
  U.push(...flat);
  // after the last knot (written with its own multiplicity, equal to the first's): the following knots of the next period
  for (let k = 0; k < extra; k++) U.push(base[(first + k) % n] + T * (1 + Math.floor((first + k) / n)));
  const P2 = P.slice(), W2 = W ? W.slice() : null;
  for (let k = 0; k < extra; k++) { P2.push(P[k % n]); if (W2) W2.push(W[k % n]); }
  return { P: P2, W: W2, U };
}

// ---- 3×4 matrices (row major; null = identity) ------------------------------------------------------------------------

export function mulM(a, b) {
  if (!a) return b;
  if (!b) return a;
  const r = new Array(12);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
  return r;
}
export function invert(m) {
  if (!m) return null;
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 1e-30)) bad('location has no inverse');
  const r = [A / det, (c * h - b * i) / det, (b * f - c * e) / det, 0, B / det, (a * i - c * g) / det, (c * d - a * f) / det, 0, C / det, (b * g - a * h) / det, (a * e - b * d) / det, 0];
  r[3] = -(r[0] * x + r[1] * y + r[2] * z); r[7] = -(r[4] * x + r[5] * y + r[6] * z); r[11] = -(r[8] * x + r[9] * y + r[10] * z);
  return r;
}
export const movePoint = (m, p) => (m ? [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]] : [p[0], p[1], p[2]]);
export const moveDir = (m, d) => (m ? [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[4] * d[0] + m[5] * d[1] + m[6] * d[2], m[8] * d[0] + m[9] * d[1] + m[10] * d[2]] : [d[0], d[1], d[2]]);
export const scaleOf = (m) => (m ? Math.cbrt(Math.abs(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]))) : 1);
