/* SPDX-License-Identifier: Apache-2.0 */
/**
 * control.js — linear control design on cc-sys (0.12 EC.14; DOM-free, no imports). Single-input single-output, 64-bit numbers throughout.
 *
 * Polynomials are coefficient arrays, highest power first ([1, 3, 2] is s² + 3s + 2). Complex numbers are [re, im].
 *   tf(num, den, Ts = 0, delay = 0)      a transfer function; Ts = 0 continuous (s), Ts > 0 discrete (z); delay in seconds (continuous only)
 *   series · parallel · feedback         block algebra (Ogata, Modern Control Engineering 5th ed., § 2-3)
 *   poles · zeros · dcGain · evalTf · freqResp
 *   bode · nyquist · margins             frequency response, gain and phase margins (Ogata § 7-7; Franklin, Powell, Emami-Naeini § 6.4)
 *   rootLocus                            roots of den + K num, breakaway points and imaginary-axis crossings (Ogata § 6-2)
 *   tf2ss · ss2tf · eig · ctrb · obsv · rank · acker · expm · c2d
 *   stepResponse · stepInfo
 *   znUltimate · znReaction · simc · ultimate · pidTf      PID tuning rules, each with its source at the function
 * Every function returns plain data; nothing is thrown for a person's bad input except by `tf` (a zero denominator), which the callers catch.
 */

// ---------------------------------------------------------------- complex numbers
import { msg as say } from './messages.js';
export const cx = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  div: (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
  abs: (a) => Math.hypot(a[0], a[1]),
  arg: (a) => Math.atan2(a[1], a[0]),
  exp: (a) => { const e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; },
};

// ---------------------------------------------------------------- polynomials
export function polyTrim(p) { let i = 0; while (i < p.length - 1 && p[i] === 0) i++; return p.slice(i); }
export function polyAdd(a, b) { const n = Math.max(a.length, b.length), out = new Array(n).fill(0); for (let i = 0; i < a.length; i++) out[n - a.length + i] += a[i]; for (let i = 0; i < b.length; i++) out[n - b.length + i] += b[i]; return out; }
export function polyScale(a, k) { return a.map((v) => v * k); }
export function polyMul(a, b) { const out = new Array(a.length + b.length - 1).fill(0); for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j]; return out; }
export function polyDer(a) { const n = a.length - 1; return n < 1 ? [0] : a.slice(0, n).map((v, i) => v * (n - i)); }
/** Horner, complex argument. */
export function polyVal(p, z) { let r = [0, 0]; for (const c of p) { r = cx.mul(r, z); r = [r[0] + c, r[1]]; } return r; }
/** The monic real polynomial with these roots (complex roots must come with their conjugates). */
export function polyFromRoots(roots) {
  let p = [[1, 0]];
  for (const r of roots) { const z = Array.isArray(r) ? r : [r, 0], q = new Array(p.length + 1).fill(null).map(() => [0, 0]); for (let i = 0; i < p.length; i++) { q[i] = cx.add(q[i], p[i]); q[i + 1] = cx.sub(q[i + 1], cx.mul(p[i], z)); } p = q; }
  return p.map((c) => c[0]);
}
/**
 * All roots of a real polynomial: the Aberth–Ehrlich simultaneous iteration (O. Aberth, Math. Comp. 27 (1973) 339–344), started on a circle
 * inside the Cauchy bound. Roots at zero are taken out first. Roots come back as [re, im], conjugate pairs made exact, sorted by real part.
 */
export function polyRoots(pIn) {
  let p = polyTrim(pIn.slice()); const out = [];
  while (p.length > 1 && p[p.length - 1] === 0) { p.pop(); out.push([0, 0]); }
  const n = p.length - 1; if (n < 1) return out;
  const a = p.map((v) => v / p[0]), d = polyDer(a);
  const R = 1 + Math.max(...a.slice(1).map(Math.abs));
  let z = Array.from({ length: n }, (_, k) => { const th = 2 * Math.PI * k / n + 0.4; return [0.6 * R * Math.cos(th) / Math.max(1, R / 4), 0.6 * R * Math.sin(th) / Math.max(1, R / 4)]; });
  for (let it = 0; it < 600; it++) {
    let big = 0; const zn = z.map((x) => x.slice());
    for (let i = 0; i < n; i++) {
      const pv = polyVal(a, z[i]), dv = polyVal(d, z[i]);
      if (cx.abs(pv) === 0) continue;
      const w = cx.abs(dv) === 0 ? [1e-6, 1e-6] : cx.div(pv, dv);
      let s = [0, 0]; for (let j = 0; j < n; j++) if (j !== i) { const df = cx.sub(z[i], z[j]); if (cx.abs(df) > 0) s = cx.add(s, cx.div([1, 0], df)); }
      const den = cx.sub([1, 0], cx.mul(w, s)), step = cx.abs(den) === 0 ? w : cx.div(w, den);
      zn[i] = cx.sub(z[i], step); big = Math.max(big, cx.abs(step) / Math.max(1, cx.abs(z[i])));
    }
    z = zn; if (big < 1e-15) break;
  }
  // a real polynomial: make near-real roots real and conjugate pairs exact
  const used = new Array(n).fill(false), fin = [];
  for (let i = 0; i < n; i++) {
    if (used[i]) continue; used[i] = true;
    const tol = 1e-9 * Math.max(1, cx.abs(z[i]));
    if (Math.abs(z[i][1]) < tol) { fin.push([z[i][0], 0]); continue; }
    let best = -1, bd = Infinity; for (let j = 0; j < n; j++) if (!used[j]) { const dd = Math.hypot(z[j][0] - z[i][0], z[j][1] + z[i][1]); if (dd < bd) { bd = dd; best = j; } }
    if (best >= 0 && bd < 1e-6 * Math.max(1, cx.abs(z[i]))) { used[best] = true; const re = (z[i][0] + z[best][0]) / 2, im = (Math.abs(z[i][1]) + Math.abs(z[best][1])) / 2; fin.push([re, im], [re, -im]); } else fin.push(z[i]);
  }
  return [...out, ...fin].sort((x, y) => x[0] - y[0] || y[1] - x[1]);
}

// ---------------------------------------------------------------- transfer functions
export function tf(num, den, Ts = 0, delay = 0) {
  const n = polyTrim((Array.isArray(num) ? num : [num]).map(Number)), d = polyTrim((Array.isArray(den) ? den : [den]).map(Number));
  if (!n.every(Number.isFinite) || !d.every(Number.isFinite) || d.every((v) => v === 0)) throw new Error(say('blockdiagram.m.control.tf_the_denominator_is_zero'));
  return { num: n, den: d, Ts: Ts > 0 ? Ts : 0, delay: delay > 0 ? delay : 0 };
}
const sameTs = (a, b) => { if (a.Ts !== b.Ts) throw new Error(say('blockdiagram.m.control.tf_the_two_systems_have')); return a.Ts; };
export const series = (a, b) => tf(polyMul(a.num, b.num), polyMul(a.den, b.den), sameTs(a, b), a.delay + b.delay);
export const parallel = (a, b) => { if (a.delay || b.delay) throw new Error('tf: a delay cannot be added in parallel'); return tf(polyAdd(polyMul(a.num, b.den), polyMul(b.num, a.den)), polyMul(a.den, b.den), sameTs(a, b)); };
/** Closed loop G/(1 ∓ GH) (sign −1 = negative feedback, the usual case). A delay cannot be closed in a rational form: it is refused. */
export function feedback(g, h = tf([1], [1], g.Ts), sign = -1) {
  if (g.delay || h.delay) throw new Error(say('blockdiagram.m.control.tf_a_loop_with_a'));
  return tf(polyMul(g.num, h.den), polyAdd(polyMul(g.den, h.den), polyScale(polyMul(g.num, h.num), -sign)), sameTs(g, h));
}
export const poles = (s) => polyRoots(s.den);
export const zeros = (s) => (s.num.every((v) => v === 0) ? [] : polyRoots(s.num));
export const order = (s) => s.den.length - 1;
export const isProper = (s) => s.num.length <= s.den.length;
export function evalTf(s, z) { let v = cx.div(polyVal(s.num, z), polyVal(s.den, z)); if (s.delay) v = cx.mul(v, cx.exp([-s.delay * z[0], -s.delay * z[1]])); return v; }
/** H(jω) for a continuous system, H(e^{jωTs}) for a discrete one. */
export const freqResp = (s, w) => evalTf(s, s.Ts ? [Math.cos(w * s.Ts), Math.sin(w * s.Ts)] : [0, w]);
/** Gain at s = 0 (continuous) or z = 1 (discrete); ±Infinity with an integrator. */
export function dcGain(s) { const p = s.Ts ? [1, 0] : [0, 0], n = polyVal(s.num, p)[0], d = polyVal(s.den, p)[0]; return d === 0 ? (n === 0 ? NaN : Math.sign(n) * Infinity) : n / d; }
export function isStable(s) { return poles(s).every((p) => (s.Ts ? cx.abs(p) < 1 - 1e-12 : p[0] < -1e-12)); }

/** A frequency range that shows every pole and zero: a decade and a half either side of the slowest and the fastest. */
export function autoRange(s) {
  const mags = [...poles(s), ...zeros(s)].map((r) => (s.Ts ? Math.abs(Math.log(Math.max(cx.abs(r), 1e-12))) / s.Ts + Math.abs(cx.arg(r)) / s.Ts : cx.abs(r))).filter((m) => m > 1e-9 && Number.isFinite(m));
  let lo = mags.length ? Math.min(...mags) / 30 : 0.01, hi = mags.length ? Math.max(...mags) * 30 : 100;
  if (s.delay) hi = Math.max(hi, 20 / s.delay);
  if (s.Ts) { hi = Math.PI / s.Ts; lo = Math.min(lo, hi / 1000); }
  return { wMin: lo, wMax: hi };
}
const logspace = (a, b, n) => Array.from({ length: n }, (_, i) => a * Math.pow(b / a, i / (n - 1)));

/**
 * Bode data: magnitude in dB and phase in degrees, unwrapped so it is continuous. The low-frequency phase is fixed by the count of
 * integrators (each −90°) and the sign of the gain, so 1/s³ starts at −270°, not +90° (Ogata § 7-2).
 */
export function bode(s, o = {}) {
  const r = autoRange(s), wMin = o.wMin || r.wMin, wMax = o.wMax || r.wMax, n = o.n || 400;
  const w = o.w || logspace(wMin, wMax, n), magDb = [], phaseDeg = [], mag = [];
  // low-frequency asymptote
  const at = s.Ts ? 1 : 0; let nInt = 0, num = s.num.slice(), den = s.den.slice();
  const stripRoot = (p) => { let k = 0; for (;;) { const v = polyVal(p, [at, 0])[0]; if (p.length < 2 || Math.abs(v) > 1e-12 * Math.max(...p.map(Math.abs))) break; const q = []; let c = 0; for (let i = 0; i < p.length - 1; i++) { c = p[i] + c * at; q.push(c); } p = q; k++; } return [p, k]; };
  let kd, kn; [den, kd] = stripRoot(den); [num, kn] = stripRoot(num); nInt = kd - kn;
  const k0 = polyVal(num, [at, 0])[0] / polyVal(den, [at, 0])[0];
  const asym = -90 * nInt - (k0 < 0 ? 180 : 0);
  let prev = null;
  for (const wi of w) {
    const h = freqResp(s, wi), m = cx.abs(h); let ph = cx.arg(h) * 180 / Math.PI;
    const ref = prev === null ? asym : prev; ph += 360 * Math.round((ref - ph) / 360);
    prev = ph; mag.push(m); magDb.push(20 * Math.log10(m)); phaseDeg.push(ph);
  }
  return { w, mag, magDb, phaseDeg };
}
/** The Nyquist curve for ω > 0 (mirror it in the real axis for ω < 0). */
export function nyquist(s, o = {}) { const r = autoRange(s), w = o.w || logspace(o.wMin || r.wMin / 10, o.wMax || r.wMax * 10, o.n || 600), re = [], im = []; for (const wi of w) { const h = freqResp(s, wi); re.push(h[0]); im.push(h[1]); } return { w, re, im }; }

function bisect(f, a, b, fa, n = 80) { for (let i = 0; i < n; i++) { const m = Math.sqrt(a * b), fm = f(m); if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m; } return Math.sqrt(a * b); }
/**
 * Gain and phase margins of the open loop L (unity negative feedback around it):
 *   gain margin  = 1/|L(jω180)| at a phase crossover (phase = −180° − k·360°), phase margin = 180° + ∠L(jωc) at a gain crossover (|L| = 1)
 * (Ogata § 7-7; Franklin, Powell, Emami-Naeini § 6.4). Every crossover in the range is returned; `gm`/`pm` are the smallest in size.
 */
export function margins(s, o = {}) {
  const r = autoRange(s), b = bode(s, { wMin: o.wMin || r.wMin / 100, wMax: o.wMax || (s.Ts ? r.wMax : r.wMax * 100), n: o.n || 4000 });
  const gains = [], phases = [];
  const phaseAt = (w, ref) => { let ph = cx.arg(freqResp(s, w)) * 180 / Math.PI; return ph + 360 * Math.round((ref - ph) / 360); };
  for (let i = 1; i < b.w.length; i++) {
    const g0 = b.magDb[i - 1], g1 = b.magDb[i];
    if (Number.isFinite(g0) && Number.isFinite(g1) && (g0 < 0) !== (g1 < 0)) {
      const wc = bisect((w) => Math.log(cx.abs(freqResp(s, w))), b.w[i - 1], b.w[i], g0);
      let pm = phaseAt(wc, b.phaseDeg[i - 1]) + 180; pm -= 360 * Math.round(pm / 360);
      gains.push({ w: wc, pm });
    }
    const p0 = b.phaseDeg[i - 1], p1 = b.phaseDeg[i], k0 = Math.floor((p0 + 180) / 360), k1 = Math.floor((p1 + 180) / 360);
    if (k0 !== k1 && Math.abs(p1 - p0) < 90) {
      const target = -180 + 360 * Math.max(k0, k1);
      const wp = bisect((w) => phaseAt(w, p0) - target, b.w[i - 1], b.w[i], p0 - target), m = cx.abs(freqResp(s, wp));
      phases.push({ w: wp, gm: 1 / m, gmDb: -20 * Math.log10(m) });
    }
  }
  const gm = phases.slice().sort((x, y) => Math.abs(x.gmDb) - Math.abs(y.gmDb))[0] || null, pm = gains.slice().sort((x, y) => Math.abs(x.pm) - Math.abs(y.pm))[0] || null;
  return { gm: gm ? gm.gm : Infinity, gmDb: gm ? gm.gmDb : Infinity, wPhase: gm ? gm.w : NaN, pm: pm ? pm.pm : Infinity, wGain: pm ? pm.w : NaN, gainCrossovers: gains, phaseCrossovers: phases };
}

/**
 * Root locus of 1 + K·num/den = 0 for K ≥ 0 (Ogata § 6-2). → { k[], branches[i][j] = [re, im] of branch i at k[j], breakaway: [{ s, k }],
 * crossings: [{ k, w }], centroid, asymptoteAngles }. Breakaway points are the real roots of N′D − N D′ with a positive real K = −D/N there;
 * the asymptote centroid is (Σ poles − Σ zeros)/(n − m).
 */
export function rootLocus(s, o = {}) {
  const P = poles(s), Z = zeros(s), n = P.length, m = Z.length;
  const s0 = [1 + Math.max(1, ...P.map(cx.abs), ...Z.map(cx.abs)), 0];
  const kMax = o.kMax || 100 * Math.abs(polyVal(s.den, s0)[0] / (polyVal(s.num, s0)[0] || 1));
  const N = o.n || 400, k = o.k || [0, ...logspace(kMax * 1e-5, kMax, N - 1)];
  const branches = Array.from({ length: n }, () => []); let prev = null;
  const rootsAt = (K) => polyRoots(polyAdd(s.den, polyScale(s.num, K)));
  for (const K of k) {
    let r = rootsAt(K);
    if (prev && r.length === n) { const left = r.slice(), ord = []; for (const p of prev) { let bi = 0, bd = Infinity; left.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = i; } }); ord.push(left.splice(bi, 1)[0]); } r = ord; }
    if (r.length === n) { r.forEach((q, i) => branches[i].push(q)); prev = r; } else branches.forEach((b2) => b2.push(b2[b2.length - 1] || [NaN, NaN]));
  }
  const breakaway = [];
  for (const q of polyRoots(polyAdd(polyMul(polyDer(s.num), s.den), polyScale(polyMul(s.num, polyDer(s.den)), -1)))) {
    if (Math.abs(q[1]) > 1e-7 * Math.max(1, Math.abs(q[0]))) continue;
    const nv = polyVal(s.num, [q[0], 0])[0], K = nv === 0 ? NaN : -polyVal(s.den, [q[0], 0])[0] / nv;
    if (K > 0 && Number.isFinite(K)) breakaway.push({ s: q[0], k: K });
  }
  // imaginary-axis (or unit-circle) crossings: the stability edge of one branch between two gains
  const edge = (q) => (s.Ts ? cx.abs(q) - 1 : q[0]);
  const crossings = [];
  for (let i = 0; i < n; i++) for (let j = 1; j < k.length; j++) {
    const a = edge(branches[i][j - 1]), b = edge(branches[i][j]);
    if (!(Number.isFinite(a) && Number.isFinite(b)) || (a < 0) === (b < 0) || a === 0) continue;
    let lo = k[j - 1], hi = k[j]; const near = branches[i][j];
    const pick = (K) => rootsAt(K).reduce((best, q) => (Math.hypot(q[0] - near[0], q[1] - near[1]) < Math.hypot(best[0] - near[0], best[1] - near[1]) ? q : best));
    for (let it = 0; it < 70; it++) { const mid = (lo + hi) / 2; if ((edge(pick(mid)) < 0) === (a < 0)) lo = mid; else hi = mid; }
    const K = (lo + hi) / 2, q = pick(K), w = s.Ts ? Math.abs(cx.arg(q)) / s.Ts : Math.abs(q[1]);
    if (!crossings.some((c) => Math.abs(c.k - K) < 1e-6 * Math.max(1, K) && Math.abs(c.w - w) < 1e-6 * Math.max(1, w))) crossings.push({ k: K, w });
  }
  const centroid = n > m ? (P.reduce((a, q) => a + q[0], 0) - Z.reduce((a, q) => a + q[0], 0)) / (n - m) : NaN;
  const asymptoteAngles = Array.from({ length: Math.max(0, n - m) }, (_, q) => (180 * (2 * q + 1)) / (n - m));
  return { k, branches, breakaway, crossings, centroid, asymptoteAngles, poles: P, zeros: Z };
}

// ---------------------------------------------------------------- matrices and state space
export const eye = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
export const matMul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
export const matAdd = (A, B, kb = 1) => A.map((r, i) => r.map((v, j) => v + kb * B[i][j]));
export const matScale = (A, k) => A.map((r) => r.map((v) => v * k));
export const transpose = (A) => A[0].map((_, j) => A.map((r) => r[j]));
/** Gauss–Jordan inverse with partial pivoting; null when singular. */
export function matInv(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...eye(n)[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) return null;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c]; for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r) => r.slice(n));
}
export function rank(A, tol = 1e-10) {
  const M = A.map((r) => r.slice()), rows = M.length, cols = M[0].length; let rk = 0;
  const scale = Math.max(1e-300, ...M.flat().map(Math.abs));
  for (let c = 0; c < cols && rk < rows; c++) {
    let p = rk; for (let r = rk + 1; r < rows; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) <= tol * scale) continue;
    [M[rk], M[p]] = [M[p], M[rk]];
    for (let r = rk + 1; r < rows; r++) { const f = M[r][c] / M[rk][c]; for (let k = c; k < cols; k++) M[r][k] -= f * M[rk][k]; }
    rk++;
  }
  return rk;
}
/**
 * Controllable canonical form of a proper transfer function (Ogata § 9-2, eqs. for the controllable canonical form):
 *   ẋ₁ = x₂ … ẋₙ = −aₙx₁ − … − a₁xₙ + u,   y = [bₙ − aₙb₀ … b₁ − a₁b₀] x + b₀ u      (den monic: sⁿ + a₁sⁿ⁻¹ + … + aₙ)
 */
export function tf2ss(s) {
  if (!isProper(s)) throw new Error(say('blockdiagram.m.control.tf2ss_the_numerator_has_a'));
  const n = s.den.length - 1, a = s.den.map((v) => v / s.den[0]), b = new Array(n + 1 - s.num.length).fill(0).concat(s.num.map((v) => v / s.den[0]));
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i < n - 1 ? (j === i + 1 ? 1 : 0) : -a[n - j])));
  const B = Array.from({ length: n }, (_, i) => [i === n - 1 ? 1 : 0]);
  const C = [Array.from({ length: n }, (_, j) => b[n - j] - a[n - j] * b[0])];
  return { A, B, C, D: [[b[0]]], Ts: s.Ts };
}
/** Characteristic polynomial and the matrices of adj(sI − A) by the Faddeev–LeVerrier recursion (Gantmacher, The Theory of Matrices, ch. IV § 5). */
export function charPoly(A) {
  const n = A.length, c = [1], M = [eye(n)];
  for (let k = 1; k <= n; k++) {
    const AM = matMul(A, M[k - 1]); let tr = 0; for (let i = 0; i < n; i++) tr += AM[i][i];
    c.push(-tr / k); if (k < n) M.push(matAdd(AM, eye(n), c[k]));
  }
  return { poly: c, adj: M };
}
/** G(s) = C (sI − A)⁻¹ B + D. */
export function ss2tf(ss) {
  const n = ss.A.length; if (!n) return tf([ss.D[0][0]], [1], ss.Ts);
  const { poly, adj } = charPoly(ss.A), num = polyScale(poly, ss.D[0][0]);
  adj.forEach((M, k) => { num[k + 1] += matMul(matMul(ss.C, M), ss.B)[0][0]; });
  return tf(num, poly, ss.Ts);
}
export const eig = (A) => polyRoots(charPoly(A).poly);
export function ctrb(A, B) { const cols = [B]; for (let i = 1; i < A.length; i++) cols.push(matMul(A, cols[i - 1])); return A.map((_, r) => cols.map((c) => c[r][0])); }
export function obsv(A, C) { const rows = [C]; for (let i = 1; i < A.length; i++) rows.push(matMul(rows[i - 1], A)); return rows.map((r) => r[0]); }
/**
 * State feedback gain by Ackermann's formula, K = [0 … 0 1] [B AB … Aⁿ⁻¹B]⁻¹ φ(A), φ the desired characteristic polynomial
 * (Ogata § 10-2, eq. 10-18; J. Ackermann 1972). → { ok, K } or { ok: false, why: 'uncontrollable' | 'count' }.
 */
export function acker(A, B, desired) {
  const n = A.length; if (desired.length !== n) return { ok: false, why: 'count' };
  const phi = polyFromRoots(desired), Ci = matInv(ctrb(A, B)); if (!Ci || rank(ctrb(A, B)) < n) return { ok: false, why: 'uncontrollable' };
  let P = matScale(eye(n), phi[0]); for (let k = 1; k <= n; k++) P = matAdd(matMul(P, A), eye(n), phi[k]);
  return { ok: true, K: matMul([Ci[n - 1]], P)[0], poly: phi };
}
/** Matrix exponential: scaling and squaring around a Taylor series (Moler and Van Loan, "Nineteen dubious ways…", SIAM Review 45 (2003), method 3). */
export function expm(A) {
  const n = A.length; if (!n) return [];
  const norm = Math.max(...A.map((r) => r.reduce((s, v) => s + Math.abs(v), 0))), sq = Math.max(0, Math.ceil(Math.log2(Math.max(norm, 1e-300))) + 2);
  const As = matScale(A, 1 / Math.pow(2, sq)); let E = eye(n), T = eye(n);
  for (let k = 1; k <= 20; k++) { T = matScale(matMul(T, As), 1 / k); E = matAdd(E, T); }
  for (let i = 0; i < sq; i++) E = matMul(E, E);
  return E;
}
/** Zero-order-hold discretisation of a state-space model: [Ad Bd; 0 I] = exp([A B; 0 0] T) (Franklin, Powell, Workman, Digital Control of Dynamic Systems, § 4.3). */
export function c2dSs(ss, Ts) {
  const n = ss.A.length, M = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i < n ? (j < n ? ss.A[i][j] * Ts : ss.B[i][0] * Ts) : 0)));
  const E = expm(M);
  return { A: E.slice(0, n).map((r) => r.slice(0, n)), B: E.slice(0, n).map((r) => [r[n]]), C: ss.C.map((r) => r.slice()), D: ss.D.map((r) => r.slice()), Ts };
}
/**
 * Continuous to discrete. 'zoh': exact for inputs held between samples (above). 'tustin': s = (2/T)(z − 1)/(z + 1), the bilinear rule
 * (Franklin, Powell, Workman § 6.1; Oppenheim and Schafer, Discrete-Time Signal Processing, § 7.2.2), optional pre-warp frequency in rad/s.
 */
export function c2d(s, Ts, method = 'zoh', prewarp = 0) {
  if (s.Ts) throw new Error(say('blockdiagram.m.control.c2d_the_system_is_already'));
  if (s.delay) throw new Error(say('blockdiagram.m.control.c2d_a_delay_is_not'));
  if (method === 'zoh') return ss2tf(c2dSs(tf2ss(s), Ts));
  const c = prewarp > 0 ? prewarp / Math.tan(prewarp * Ts / 2) : 2 / Ts, N = Math.max(s.num.length, s.den.length) - 1;
  const sub = (p) => { let out = [0]; const d = p.length - 1; for (let i = 0; i < p.length; i++) { const k = d - i; let term = [p[i] * Math.pow(c, k)]; for (let q = 0; q < k; q++) term = polyMul(term, [1, -1]); for (let q = 0; q < N - k; q++) term = polyMul(term, [1, 1]); out = polyAdd(out, term); } return out; };
  const num = sub(s.num), den = sub(s.den);
  return tf(polyScale(num, 1 / den[0]), polyScale(den, 1 / den[0]), Ts);
}

/**
 * Unit step response. Continuous: the zero-order-hold model at the plot step is exact for a step input, so the points are exact up to
 * the matrix exponential. Discrete: the difference equation. A delay shifts the answer.
 */
export function stepResponse(s, o = {}) {
  if (!isProper(s)) throw new Error(say('blockdiagram.m.control.stepresponse_the_numerator_has_a'));
  let tEnd = o.tEnd; const P = poles(s);
  if (!(tEnd > 0)) {
    if (s.Ts) { const r = Math.max(0, ...P.map(cx.abs).filter((m) => m < 1 - 1e-9)); tEnd = s.Ts * Math.min(2000, Math.max(20, r > 0 ? Math.ceil(-7 / Math.log(r)) : 20)); }
    else { const re = P.map((p) => Math.abs(p[0])).filter((v) => v > 1e-9), im = P.map((p) => Math.abs(p[1])).filter((v) => v > 1e-9); tEnd = re.length ? 7 / Math.min(...re) : im.length ? 6 * Math.PI / Math.min(...im) : 10; tEnd += s.delay; }
  }
  const n = s.Ts ? Math.round(tEnd / s.Ts) : (o.n || 500), dt = s.Ts || tEnd / n;
  const ss = tf2ss(s), d = s.Ts ? ss : c2dSs(ss, dt), N = d.A.length;
  let x = new Array(N).fill(0); const t = [], y = [];
  for (let k = 0; k <= n; k++) {
    t.push(k * dt); y.push(d.C[0].reduce((a, v, i) => a + v * x[i], 0) + d.D[0][0]);
    x = x.map((_, i) => d.A[i].reduce((a, v, j) => a + v * x[j], 0) + d.B[i][0]);
  }
  if (s.delay) { const y0 = y.slice(); for (let k = 0; k <= n; k++) { const tt = t[k] - s.delay; if (tt <= 0) y[k] = 0; else { const f = tt / dt, i = Math.min(n - 1, Math.floor(f)); y[k] = y0[i] + (y0[i + 1] - y0[i]) * (f - i); } } }
  return { t, y };
}
/** Rise time (10 to 90 %), peak, overshoot in percent, settling time (inside ±band of the final value). `final` defaults to the last value. */
export function stepInfo(t, y, o = {}) {
  const fin = o.final ?? y[y.length - 1], band = o.band ?? 0.02, cross = (lvl) => { for (let i = 1; i < y.length; i++) if ((y[i - 1] - lvl) * (y[i] - lvl) <= 0 && y[i] !== y[i - 1]) return t[i - 1] + (t[i] - t[i - 1]) * (lvl - y[i - 1]) / (y[i] - y[i - 1]); return NaN; };
  let pk = 0; for (let i = 1; i < y.length; i++) if ((y[i] - y[pk]) * Math.sign(fin || 1) > 0) pk = i;
  let ts = 0; for (let i = y.length - 1; i >= 0; i--) if (Math.abs(y[i] - fin) > band * Math.abs(fin)) { ts = i < y.length - 1 ? t[i + 1] : NaN; break; }
  return { final: fin, riseTime: cross(0.9 * fin) - cross(0.1 * fin), peak: y[pk], peakTime: t[pk], overshoot: fin ? Math.max(0, (y[pk] - fin) / fin * 100) : NaN, settlingTime: ts };
}

// ---------------------------------------------------------------- PID tuning
/**
 * Ziegler–Nichols, ultimate-gain (closed-loop) rule: from the gain Ku at which the loop just oscillates and the period Tu of that oscillation
 * (J. G. Ziegler and N. B. Nichols, "Optimum settings for automatic controllers", Trans. ASME 64 (1942) 759–768; the table as in Ogata § 8-2, Table 8-2):
 *   P: Kp = 0.5 Ku ·  PI: Kp = 0.45 Ku, Ti = Tu/1.2 ·  PID: Kp = 0.6 Ku, Ti = Tu/2, Td = Tu/8
 */
export function znUltimate(Ku, Tu, kind = 'PID') {
  if (kind === 'P') return { Kp: 0.5 * Ku, Ti: Infinity, Td: 0 };
  if (kind === 'PI') return { Kp: 0.45 * Ku, Ti: Tu / 1.2, Td: 0 };
  return { Kp: 0.6 * Ku, Ti: Tu / 2, Td: Tu / 8 };
}
/**
 * Ziegler–Nichols, reaction-curve (open-loop) rule for a plant read as K e^{−Ls}/(Ts + 1) (same paper; Ogata § 8-2, Table 8-1, written there for
 * unit gain: here the gain K divides):   P: Kp = T/(K L) ·  PI: Kp = 0.9 T/(K L), Ti = L/0.3 ·  PID: Kp = 1.2 T/(K L), Ti = 2 L, Td = 0.5 L
 */
export function znReaction(K, T, L, kind = 'PID') {
  const a = T / (K * L);
  if (kind === 'P') return { Kp: a, Ti: Infinity, Td: 0 };
  if (kind === 'PI') return { Kp: 0.9 * a, Ti: L / 0.3, Td: 0 };
  return { Kp: 1.2 * a, Ti: 2 * L, Td: 0.5 * L };
}
/**
 * SIMC PI rule for K e^{−θs}/(τs + 1) with the closed-loop time constant τc (default θ):  Kp = τ / (K (τc + θ)),  Ti = min(τ, 4 (τc + θ))
 * (S. Skogestad, "Simple analytic rules for model reduction and PID controller tuning", J. Process Control 13 (2003) 291–309, eqs. 23–24).
 */
export function simc(K, tau, theta, tauC = theta) { return { Kp: tau / (K * (tauC + theta)), Ti: Math.min(tau, 4 * (tauC + theta)), Td: 0 }; }
/** The ultimate gain and period of a plant from its phase crossover: Ku = gain margin, Tu = 2π/ω180. null when the phase never reaches −180°. */
export function ultimate(s) { const m = margins(s); return Number.isFinite(m.gm) && m.gm > 0 ? { Ku: m.gm, Tu: 2 * Math.PI / m.wPhase, w: m.wPhase } : null; }
/** Kp (1 + 1/(Ti s) + Td s/(Td s/N + 1)); N = 0 is the ideal derivative (an improper function, fine inside a loop with a strictly proper plant). */
export function pidTf({ Kp, Ti = Infinity, Td = 0, N = 0 }) {
  let c = tf([Kp], [1]);
  if (Number.isFinite(Ti) && Ti > 0) c = parallel(c, tf([Kp], [Ti, 0]));
  if (Td > 0) c = parallel(c, N > 0 ? tf([Kp * Td, 0], [Td / N, 1]) : tf([Kp * Td, 0], [1]));
  return c;
}
