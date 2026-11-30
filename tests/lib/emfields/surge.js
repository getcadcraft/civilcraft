/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surge.js — standard impulse waveforms and their coupling into a loop (0.12 EC.9.2): lightning and surge pulses (double exponential), the electrostatic
 * discharge current (two Heidler terms fitted to the four numbers of the specification), the voltage a changing current induces in a loop beside a wire,
 * and the stress on a clamp. DOM-free, 64-bit numbers.
 *
 * Every named waveform and its numbers below are written from memory of the standards and are NOT CHECKED AGAINST THE STANDARD (data field `checked: false`):
 *   voltage impulse 1.2/50 us      IEC 60060-1 (front time 1.67 (t90 - t30), time to half value on the tail)
 *   surge current 8/20 us          IEC 61000-4-5 and IEC 62475 (front time 1.25 (t90 - t10), time to half value)
 *   lightning current 10/350 us    IEC 62305-1 (front time 1.25 (t90 - t10), time to half value)
 *   contact discharge              IEC 61000-4-2: first peak 3.75 A per kV, rise time (10 to 90 %) 0.8 ns, 2 A per kV at 30 ns, 1 A per kV at 60 ns
 * Standards' text is copyrighted: only numbers and clause names are used. The shape of an ESD current between those four numbers is OUR fit, not the standard's.
 * Closed forms: double exponential i = I0 (exp(-t/ta) - exp(-t/tb)) / peak; Heidler function i = (I/eta) (t/t1)^n / (1 + (t/t1)^n) exp(-t/t2),
 * eta = exp(-(t1/t2) (n t2 / t1)^(1/(n+1))) (Heidler 1985; Cigre Technical Brochure 63); mutual inductance of a long straight wire and a rectangular loop with one
 * side of length l parallel to the wire, near side d, far side d + w:  M = mu0 l / (2 pi) ln((d + w) / d) (Neumann formula; Grover, Inductance Calculations).
 */
export const MU0 = 4e-7 * Math.PI;

export const PRESETS = [
  { id: 'voltage12', unit: 'V', front: 1.2e-6, half: 50e-6, rule: 'p30' },
  { id: 'current820', unit: 'A', front: 8e-6, half: 20e-6, rule: 'p10', heidler: 4 },
  { id: 'current10350', unit: 'A', front: 10e-6, half: 350e-6, rule: 'p10' },
  { id: 'esd', unit: 'A', esd: true },
];
export const STANDARDS = {
  voltage12: { standard: 'IEC 60060-1', checked: false }, current820: { standard: 'IEC 61000-4-5, IEC 62475', checked: false },
  current10350: { standard: 'IEC 62305-1', checked: false }, esd: { standard: 'IEC 61000-4-2', checked: false },
};
export const ESD_TARGET = { ipk: 3.75, tr: 0.8e-9, i30: 2, i60: 1 };   // per kV; not checked against the standard

const dexp = (ta, tb) => { const tp = ta * tb / (ta - tb) * Math.log(ta / tb); const pk = Math.exp(-tp / ta) - Math.exp(-tp / tb); return { f: (t) => (t <= 0 ? 0 : (Math.exp(-t / ta) - Math.exp(-t / tb)) / pk), tp }; };
const heidler = (A, t1, t2, n = 2) => { const eta = Math.exp(-(t1 / t2) * Math.pow(n * t2 / t1, 1 / (n + 1))); return (t) => (t <= 0 ? 0 : A / eta * Math.pow(t / t1, n) / (1 + Math.pow(t / t1, n)) * Math.exp(-t / t2)); };

/** Times where a rising waveform on [0, tp] crosses a fraction of its peak (linear interpolation on a fine grid). */
function crossing(f, tp, frac, N = 4000) {
  let prev = 0; for (let k = 1; k <= N; k++) { const t = tp * k / N, v = f(t); if (v >= frac) { const p = f(prev); return prev + (t - prev) * (frac - p) / (v - p); } prev = t; }
  return tp;
}
/** Measure front time (by the rule), time to half value, peak time of a normalised waveform f with its time of peak tp and a search span. */
export function measure(f, tp, span, rule = 'p10') {
  const lo = rule === 'p30' ? 0.3 : 0.1, t1 = crossing(f, tp, lo), t2 = crossing(f, tp, 0.9), T1 = (rule === 'p30' ? 1.67 : 1.25) * (t2 - t1);
  let t = tp; const dt = span / 20000; let pv = f(t); while (t < span && f(t) > 0.5) { pv = f(t); t += dt; }
  { const v = f(t); if (v < 0.5 && pv > v) t = t - dt + dt * (pv - 0.5) / (pv - v); }
  // virtual origin: the double-exponential's t = 0 is its true start; the half-value time is measured from the virtual origin, t01 = t1 - lo * (t2 - t1) / (0.9 - lo)
  const t0v = t1 - lo * (t2 - t1) / (0.9 - lo);
  return { front: T1, half: t - t0v, tpeak: tp, t0v };
}
/** Double-exponential shape that has the given front and half-value times by the IEC definitions. Newton on the two time constants (log scale). */
export function fitDouble(front, half, rule = 'p10', heidlerN = 0) {
  let ta = half * 1.4427, tb = front / 2.2;   // first guesses: tail ~ half / ln 2, rise ~ front / 2.2
  if (heidlerN) { ta = half * 1.6; tb = front * 0.55; }
  const span = half * 12;
  const shape = (a, b) => {
    if (!heidlerN) return dexp(Math.exp(a), Math.exp(b));
    // Heidler: a = ln t2 (decay), b = ln t1 (rise); normalised to its peak found on a fine grid
    const t2 = Math.exp(a), t1 = Math.exp(b), h = heidler(1, t1, t2, heidlerN); let pk = 0, tp = 0;
    for (let k = 1; k <= 6000; k++) { const t = span * k / 6000 * 0.5, v = h(t); if (v > pk) { pk = v; tp = t; } else if (v < pk * 0.999 && k > 10) break; }
    // refine the peak by golden section around tp
    let lo = tp - span / 6000, hi = tp + span / 6000; for (let i = 0; i < 40; i++) { const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618; if (h(m1) < h(m2)) lo = m1; else hi = m2; }
    tp = (lo + hi) / 2; pk = h(tp); return { f: (t) => h(t) / pk, tp, t1, t2, n: heidlerN };
  };
  const err = (a, b) => { const e = shape(a, b), m = measure(e.f, e.tp, span, rule); return [Math.log(m.front / front), Math.log(m.half / half)]; };
  let x = [Math.log(ta), Math.log(tb)];
  for (let it = 0; it < 40; it++) {
    const e0 = err(x[0], x[1]); if (Math.hypot(e0[0], e0[1]) < 1e-9) break;
    const h = 1e-5, ea = err(x[0] + h, x[1]), eb = err(x[0], x[1] + h);
    const J = [[(ea[0] - e0[0]) / h, (eb[0] - e0[0]) / h], [(ea[1] - e0[1]) / h, (eb[1] - e0[1]) / h]], det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
    if (!Number.isFinite(det) || Math.abs(det) < 1e-14) break;
    const dx0 = (J[1][1] * e0[0] - J[0][1] * e0[1]) / det, dx1 = (-J[1][0] * e0[0] + J[0][0] * e0[1]) / det;
    x = [x[0] - Math.max(-0.5, Math.min(0.5, dx0)), x[1] - Math.max(-0.5, Math.min(0.5, dx1))];
    if (!heidlerN && x[1] > x[0] - 0.01) x[1] = x[0] - 0.01;
  }
  ta = Math.exp(x[0]); tb = Math.exp(x[1]);
  return { ta, tb, ...shape(x[0], x[1]) };
}

/** Nelder-Mead minimiser (the textbook simplex method), enough for six parameters. */
function nelderMead(fn, x0, step, iters = 1500) {
  const n = x0.length; let S = [x0.slice()]; for (let i = 0; i < n; i++) { const p = x0.slice(); p[i] += step; S.push(p); }
  let F = S.map(fn);
  for (let it = 0; it < iters; it++) {
    const idx = F.map((_, i) => i).sort((a, b) => F[a] - F[b]); S = idx.map((i) => S[i]); F = idx.map((i) => F[i]);
    if (F[n] - F[0] < 1e-18) break;
    const c = Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
    const pt = (k) => c.map((v, j) => v + k * (S[n][j] - v)), r = pt(-1), fr = fn(r);
    if (fr < F[0]) { const e = pt(-2), fe = fn(e); if (fe < fr) { S[n] = e; F[n] = fe; } else { S[n] = r; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = r; F[n] = fr; }
    else { const k = fr < F[n] ? -0.5 : 0.5, q = pt(k), fq = fn(q); if (fq < Math.min(fr, F[n])) { S[n] = q; F[n] = fq; } else for (let i = 1; i <= n; i++) { S[i] = S[0].map((v, j) => v + 0.5 * (S[i][j] - v)); F[i] = fn(S[i]); } }
  }
  const b = F.indexOf(Math.min(...F)); return { x: S[b], f: F[b] };
}
let esdCache = null;
/** The ESD current per kV of charge voltage: two Heidler terms fitted to first peak, 10-90 % rise time, value at 30 ns and at 60 ns (ESD_TARGET). */
export function esdShape() {
  if (esdCache) return esdCache;
  const build = (p) => { const [a1, t1, t2, a2, t3, t4] = p.map(Math.exp); const h1 = heidler(a1, t1, t2, 2), h2 = heidler(a2, t3, t4, 2); return (t) => h1(t) + h2(t); };
  const stats = (f) => {
    let pk = 0, tp = 0; for (let t = 0; t <= 10e-9; t += 2e-12) { const v = f(t); if (v > pk) { pk = v; tp = t; } }
    const g = (fr) => { let prev = 0; for (let t = 1e-12; t <= tp; t += 1e-12) { if (f(t) >= fr * pk) return prev + (t - prev) * 0; prev = t; } return tp; };
    return { pk, tr: g(0.9) - g(0.1), i30: f(30e-9), i60: f(60e-9) };
  };
  const cost = (p) => { const s = stats(build(p)); return (s.pk / ESD_TARGET.ipk - 1) ** 2 + (s.tr / ESD_TARGET.tr - 1) ** 2 + (s.i30 / ESD_TARGET.i30 - 1) ** 2 + (s.i60 / ESD_TARGET.i60 - 1) ** 2; };
  const x0 = [16.6, 1.1e-9, 2e-9, 9.3, 12e-9, 37e-9].map(Math.log);
  const r = nelderMead(cost, x0, 0.15, 900), f = build(r.x);
  esdCache = { f, params: r.x.map(Math.exp), stats: stats(f), cost: r.f }; return esdCache;
}

/** One named waveform scaled to the peak: { f(t), span, front, half, unit } and measured numbers. */
export function waveform(id, peak, kv = 0) {
  const pre = PRESETS.find((p) => p.id === id); if (!pre) throw new Error('surge: unknown waveform ' + id); // i18n-ignore: developer assertion, the id comes from the fixed list of presets
  if (pre.esd) {
    const s = esdShape(), k = kv > 0 ? kv : 1, f = (t) => s.f(t) * k, pk = s.stats.pk * k;
    return { id, f, peak: pk, span: 200e-9, unit: 'A', front: s.stats.tr, half: null, measured: { ...s.stats, pk, i30: s.stats.i30 * k, i60: s.stats.i60 * k } };
  }
  const d = fitDouble(pre.front, pre.half, pre.rule, pre.heidler || 0), m = measure(d.f, d.tp, pre.half * 12, pre.rule);
  return { id, f: (t) => peak * d.f(t), peak, span: pre.half * 8, unit: pre.unit, front: pre.front, half: pre.half, ta: d.ta, tb: d.tb, measured: m };
}

/** Numbers of a sampled waveform: max slope, charge (integral of i), action integral (integral of i squared), by the trapezoid rule on N points over [0, span]. */
export function integrals(f, span, N = 20000) {
  let q = 0, a = 0, dmax = 0, prev = f(0); const h = span / N;
  for (let k = 1; k <= N; k++) { const v = f(k * h); q += 0.5 * (prev + v) * h; a += 0.5 * (prev * prev + v * v) * h; dmax = Math.max(dmax, Math.abs(v - prev) / h); prev = v; }
  return { charge: q, action: a, didt: dmax };
}
/** Mutual inductance of a long straight wire and a rectangular loop (side l along the wire, near side d from the wire, depth w away from it): henries. */
export function mutualLoopWire({ l, d, w }) { return MU0 * l / (2 * Math.PI) * Math.log((d + w) / d); }
/** Peak voltage induced in the loop by the waveform in the wire: max |M di/dt|. */
export function inducedPeak({ l, d, w }, f, span) { return mutualLoopWire({ l, d, w }) * integrals(f, span).didt; }
/** A clamp modelled as a threshold voltage plus a dynamic resistance: peak voltage and energy for the waveform current. */
export function clamp({ vc, rd }, f, span, N = 20000) {
  let e = 0, pk = 0, prev = f(0) * rd + vc * (f(0) > 0 ? 1 : 0), pi = f(0); const h = span / N;
  for (let k = 1; k <= N; k++) { const i = f(k * h), v = i > 0 ? vc + rd * i : 0; e += 0.5 * (prev * pi + v * i) * h; pk = Math.max(pk, v); prev = v; pi = i; }
  return { vpeak: pk, energy: e };
}
