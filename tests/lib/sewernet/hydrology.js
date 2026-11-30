/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hydrology.js — rain and runoff for sewer and storm design (WaterWorks sewer, WN.18). DOM-free, no imports.
 *
 * Series helpers: interp(series, t) (linear, held at the ends), stepValue(series, t) (the value of the last point at or before t).
 *   A series is [[t, v], ...] with t in seconds and sorted.
 *
 * Time of concentration (minutes), the textbook formulas, units 'ft' (L ft, i in/h) or 'm' (L m, i mm/h):
 *   tcFAA(L, S%, C)          FAA 1965: 1.8 (1.1 − C) L^0.5 / S^(1/3)  (ft) · 3.26 … (m)
 *   tcKerby(L, S, r)         Kerby 1959: 0.828 (L r / √S)^0.467 (ft)   · 1.44 … (m), r the retardance coefficient, S in m/m
 *   tcKirpich(L, S)          Kirpich 1940: 0.0078 L^0.77 S^−0.385 (ft)  · 0.0195 … (m)
 *   tcKinematic(L, S, n, i)  Morgali & Linsley 1965 (HEC-22): 0.93 L^0.6 n^0.6 / (i^0.4 S^0.3) (ft, in/h) · 6.99 … (m, mm/h)
 *
 * Design storms (a list of [minutes, intensity] steps, intensity in/h or mm/h, each held until the next point):
 *   constantStorm(i, minutes) · chicagoStorm({ a, b, c }, minutes, step, r)   Keifer and Chu 1957 on the IDF i = a / (t + b)^c, peak at r of the duration
 *   stormDepth(steps, minutes)
 *
 * Subcatchment runoff (the nonlinear-reservoir form of the surface runoff in EPA SWMM's Reference Manual, Vol. I, ch. 3, written from the equations):
 *   dd/dt = i − f − α (d − ds)^(5/3),   α = k √S W / (n A),   k 1.49 (ft) or 1 (m)
 *   in three parts (impervious without storage, impervious with storage, pervious) that all drain to the outlet; Horton infiltration on the pervious part
 *   (f = fmin + (f0 − fmin) e^(−k t), advanced by the water actually taken in, regrown while it is dry over the drying time).
 *   runoff(sc, rain, { units, step, end }) → { t: [s], q: [flow] , rainIn, infil, vol }   q in ft³/s | m³/s at the end of each step (the flow at that instant); vol = the runoff volume
 */
export const interp = (s, t) => {
  if (!s || !s.length) return 0;
  if (t <= s[0][0]) return s[0][1];
  if (t >= s[s.length - 1][0]) return s[s.length - 1][1];
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  const f = (t - s[lo][0]) / (s[hi][0] - s[lo][0] || 1);
  return s[lo][1] + f * (s[hi][1] - s[lo][1]);
};
export const stepValue = (s, t) => {
  if (!s || !s.length || t < s[0][0]) return 0;
  let lo = 0, hi = s.length - 1;
  if (t >= s[hi][0]) return s[hi][1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  return s[lo][1];
};

const U = (u) => (u === 'm' ? 'm' : 'ft');
export const tcFAA = (L, Spct, C, units = 'ft') => (U(units) === 'm' ? 3.26 : 1.8) * (1.1 - C) * Math.sqrt(L) / Math.cbrt(Spct);
export const tcKerby = (L, S, r, units = 'ft') => (U(units) === 'm' ? 1.44 : 0.828) * Math.pow((L * r) / Math.sqrt(S), 0.467);
export const tcKirpich = (L, S, units = 'ft') => (U(units) === 'm' ? 0.0195 : 0.0078) * Math.pow(L, 0.77) * Math.pow(S, -0.385);
export const tcKinematic = (L, S, n, i, units = 'ft') => (U(units) === 'm' ? 6.99 : 0.93) * Math.pow(L * n, 0.6) / (Math.pow(i, 0.4) * Math.pow(S, 0.3));
/** The kinematic formula needs the intensity of the storm whose duration is Tc: iterate on the IDF (a, b, c) until Tc stops changing. */
export function tcKinematicIdf(L, S, n, idf, units = 'ft') {
  let tc = 10;
  for (let k = 0; k < 60; k++) { const i = idf.a / Math.pow(tc + idf.b, idf.c), nt = tcKinematic(L, S, n, i, units); if (Math.abs(nt - tc) < 1e-6) return nt; tc = 0.5 * (tc + nt); }
  return tc;
}

export const constantStorm = (i, minutes) => [[0, i], [minutes, 0]];
export function chicagoStorm(idf, minutes, step = 5, r = 0.4) {
  const { a, b, c } = idf, out = [], n = Math.max(1, Math.round(minutes / step));
  // intensity of the Chicago storm at time t from the peak: before the peak td = (tp − t)/r, after: td = (t − tp)/(1 − r); i = a[(1−c) td/…]: Keifer and Chu, for i = a/(td + b)^c
  const tp = r * minutes;
  const at = (t) => { const td = t <= tp ? (tp - t) / r : (t - tp) / (1 - r); return (a * ((1 - c) * td + b)) / Math.pow(td + b, 1 + c); };
  for (let k = 0; k < n; k++) out.push([k * step, at((k + 0.5) * step)]);
  out.push([n * step, 0]);
  return out;
}
export function stormDepth(steps, minutes) {
  let d = 0;
  for (let k = 0; k < steps.length - 1; k++) { const a = steps[k][0], b = Math.min(steps[k + 1][0], minutes); if (b > a) d += (steps[k][1] * (b - a)) / 60; }
  return d;
}

/** Horton time on the curve from the cumulative infiltration F (per hour units) — Newton on F = fmin t + (f0 − fmin)/k (1 − e^(−k t)). */
function hortonTimeFromF(F, f0, fmin, k) {
  if (F <= 0) return 0;
  let t = F / Math.max(fmin, 1e-12);
  if (f0 - fmin < 1e-12) return t;
  t = Math.min(t, 50 / k);
  const g = (x) => fmin * x + ((f0 - fmin) / k) * (1 - Math.exp(-k * x)) - F;
  let lo = 0, hi = Math.max(t * 2, 1 / k), iter = 0;
  while (g(hi) < 0 && iter++ < 60) hi *= 2;
  for (let it = 0; it < 70; it++) { const m = (lo + hi) / 2; if (g(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/**
 * sc = { area (ac | ha), imperv (%), width (ft | m), slope (m/m), nImp, nPerv, sImp, sPerv (in | mm), pctZero (%), infil: { f0, fmin, decay (1/h), dry (days) } | null }
 * rain = [[seconds, intensity in/h | mm/h]] (each held until the next point); opts { units, step (s), end (s) }
 */
export function runoff(sc, rain, { units = 'ft', step = 900, end = 86400 } = {}) {
  const ft = U(units) === 'ft';
  const toLen = ft ? 1 / 12 : 1 / 1000;                 // rain depth units → project length (ft | m)
  const A = sc.area * (ft ? 43560 : 1e4);               // ft² | m²
  const fi = Math.min(1, Math.max(0, (sc.imperv ?? 0) / 100)), pz = Math.min(1, Math.max(0, (sc.pctZero ?? 25) / 100));
  const k = ft ? 1.49 : 1;
  const S = Math.max(sc.slope ?? 0.01, 1e-6), W = sc.width > 0 ? sc.width : Math.sqrt(A);
  const parts = [
    { frac: fi * pz, n: sc.nImp ?? 0.01, ds: 0, perv: false },
    { frac: fi * (1 - pz), n: sc.nImp ?? 0.01, ds: (sc.sImp ?? 0.05) * toLen, perv: false },
    { frac: 1 - fi, n: sc.nPerv ?? 0.1, ds: (sc.sPerv ?? 0.05) * toLen, perv: true },
  ].filter((p) => p.frac > 0).map((p) => ({ ...p, d: 0, alpha: (k * Math.sqrt(S) * W) / (p.n * p.frac * A) }));   // every part has the full flow-path width W over its own (smaller) area, as in SWMM
  const inf = sc.infil && sc.infil.f0 > 0 ? sc.infil : null;
  const hort = inf && { f0: inf.f0 * toLen / 3600, fmin: (inf.fmin ?? 0) * toLen / 3600, k: (inf.decay ?? 4) / 3600, dryS: Math.max(1, (inf.dry ?? 7) * 86400) };
  let F = 0, tpS = 0;
  const times = [0], q = [0];
  let rainV = 0, infV = 0, outV = 0;
  const fcap = () => { if (!hort) return Infinity; return hort.fmin + (hort.f0 - hort.fmin) * Math.exp(-hort.k * tpS); };
  const sub = 5;
  // the runoff step is cut at every change of the rain, so each piece has one intensity
  const cuts = new Set(rain.map((p) => p[0]).filter((x) => x > 0 && x < end));
  let t = 0;
  while (t < end - 1e-9) {
    let t2 = Math.min(end, t + step);
    for (const c of cuts) if (c > t + 1e-9 && c < t2) t2 = c;
    const dt = t2 - t, i = stepValue(rain, t) * toLen / 3600;       // length per second
    let vol = 0;
    const n = Math.max(1, Math.ceil(dt / sub)), h = dt / n;
    for (let s = 0; s < n; s++) {
      for (const p of parts) {
        let f = 0;
        if (p.perv && hort) {
          const avail = i + p.d / h;                                  // the rate the surface could give
          const cap = fcap();
          if (avail > 0) {
            f = Math.min(cap, avail);
            F += f * h; tpS = hortonTimeFromF(F, hort.f0, hort.fmin, hort.k);
          } else { // dry: the soil dries and its capacity grows back toward f0
            const kr = 4 / hort.dryS, c0 = fcap(), c1 = hort.f0 - (hort.f0 - c0) * Math.exp(-kr * h);
            tpS = c1 >= hort.f0 ? 0 : Math.max(0, -Math.log(Math.max(1e-12, (c1 - hort.fmin) / (hort.f0 - hort.fmin))) / hort.k);
            F = hort.fmin * tpS + ((hort.f0 - hort.fmin) / hort.k) * (1 - Math.exp(-hort.k * tpS));
          }
        }
        // d' = i − f − α (d − ds)^(5/3), RK4 with f held for the sub-step
        const fn = (d) => i - f - (d > p.ds ? p.alpha * Math.pow(d - p.ds, 5 / 3) : 0);
        const d0 = p.d, k1 = fn(d0), k2 = fn(d0 + 0.5 * h * k1), k3 = fn(d0 + 0.5 * h * k2), k4 = fn(d0 + h * k3);
        let d1 = d0 + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
        if (d1 < 0) d1 = 0;
        const out = i - f - (d1 - d0) / h;                            // mean outflow rate over the sub-step by continuity (length/s)
        p.d = d1;
        vol += Math.max(0, out) * h * p.frac * A; rainV += i * h * p.frac * A; infV += f * h * p.frac * A;
      }
    }
    outV += vol;
    // the flow at the end of the step, from the depths then (EPA SWMM's runoff at a time is the instantaneous outflow, not the step's mean)
    let qEnd = 0;
    for (const p of parts) qEnd += p.d > p.ds ? p.alpha * Math.pow(p.d - p.ds, 5 / 3) * p.frac * A : 0;
    times.push(t2); q.push(qEnd);
    t = t2;
  }
  return { t: times, q, rainIn: rainV, infil: infV, vol: outV };
}
