/* SPDX-License-Identifier: Apache-2.0 */
/**
 * patterns.js — the spec packs' wind and snow patterns offered to the analysis (0.12 DOME.11, lane forces-axi). Host-free.
 *
 * A pack's `patterns` (spec.js: `wind.dome.pattern`, `snow.uneven.curved`) are sentences with their figures. Nothing here holds a norm value (rule 66): every number below is READ
 * FROM THE PACK'S OWN SENTENCE by the patterns of words each code uses, and when the words are not there the pattern is "not usable" and the panel offers nothing. The only
 * numbers in this file are mathematics (4/π) and the starting tolerance of the wind fit, labelled as ours.
 *
 * UNEVEN SNOW. The solver takes the load as  p (1 + share cos θ)  on the plan: the first Fourier term of whatever the pattern is. A code's pattern for a cylindrical roof puts a
 * LOWER load on one side of the roof than on the other: a ratio r = (load on the light side) / (load on the heavy side). A step of ratio r along the wind (one half of the plan
 * at r, the other at 1) has the mean (1 + r) / 2 and a cos θ term of amplitude (1 − r) / 2 × 4/π (the Fourier series of a square wave: (4/π) cos θ − …), so
 *     share = (1 − r) / (1 + r) × 4/π ,   limited to 1 (the box takes 0 to 1).
 * Read from the pack: the EN 1991-1-3 5.3.5 sentence "0,5 mu3 on one side and mu3 on the other" gives r = 0.5, share 0.424; the UK National Annex's "one side of the roof carries
 * zero" gives r = 0, share 4/π, which the box limits to 1 (all the snow's difference moved to one side), and its thresholds "alpha up to 15 degrees: all zero", "alpha of 60 degrees or
 * more: all zero" are compared with the dome's own angle from crown to springline (no uneven load: share 0 and the pattern says so). EVERY one of these is a pattern written for a
 * CYLINDRICAL roof: applied to a dome it is an ASSUMPTION, and the result says so. The pack's own magnitudes (mu1, mu2, mu3: they set how much heavier the heavy side is than
 * the even load, and where along the roof) are NOT used: the person's snow load stays the person's, and the zone widths of the code's figure are not in the pack's sentence.
 * The US pack's sentence has a slope threshold and no load shape: not usable.
 *
 * WIND. A general wind pressure pattern for a round dome as harmonics 0 and 1 of a table of pressure coefficient against the angle θ round the dome from the windward point,
 *     cp(θ) ≈ c0 + c1 cos θ ,
 * fitted by least squares to the table; the pressure on the shell is then p × sin φ × cp(θ) (sin φ = the part of the surface normal that is horizontal: the same sin φ cos θ the
 * simple pattern has, so a table of cos θ gives c0 = 0, c1 = 1 and today's result). Harmonic 1 is solved by harmonic.js and membrane.js (c1 scales the pressure) and harmonic 0
 * (c0, the same all the way round: a net push or suck on the whole dome) by bending.js as the case `windMean`. Higher harmonics are NOT solved, so the fit's error is shown
 * and a table the two harmonics do not follow is REFUSED: its largest miss, as a share of the table's own range (max − min), must be at most `windFitTol`. The starting
 * tolerance 0.15 is OURS, not from any standard; the person can type another. No pack holds such a table (the packs' wind pattern is three coefficients read off curves,
 * with no printed values), so the table is the person's own.
 */

export const FIT_TOL_START = 0.15;
const num = (s) => Number(String(s).replace(',', '.'));

/**
 * What a pack's snow pattern says that the analysis can use. spec = a cleaned pack (spec.js cleanSpec), d = the design (for the dome's own angle). → null (no spec, no pattern read) or
 * { usable (bool), share (0 to 1; 0 = the pattern puts no uneven load here), ratio, clause, source, text, assumption: true, why: 'step' | 'zero' | 'none' | 'noShape' | 'angle', alphaDeg?, read }.
 * `why` says which sentence gave it; `noShape` = the pattern is read but has no load shape to use.
 */
export function snowPatternShare(spec, d = null) {
  const p = spec && spec.patterns && spec.patterns['snow.uneven.curved'];
  if (!p || p.read === 'none' || !p.value) return null;
  const base = { clause: p.clause, source: p.source, text: p.value, read: p.read, assumption: true };
  const text = p.value;
  // the dome's angle from the crown to the springline, as the UK sentence defines alpha (the line from crown to eaves)
  const alpha = d ? (Math.atan2(d.height, d.diameter / 2) * 180) / Math.PI : null;
  // (1) a ratio between the two sides: "<a> mu3 on one side and mu3 on the other"
  let m = /(\d+(?:[.,]\d+)?)\s*mu\d\s+on\s+one\s+side\s+and\s+mu\d\s+on\s+the\s+other/i.exec(text);
  if (m) { const r = num(m[1]); if (r >= 0 && r < 1) return { ...base, usable: true, why: 'step', ratio: r, share: Math.min(1, ((1 - r) / (1 + r)) * (4 / Math.PI)) }; }
  // (2) one side carries zero, with thresholds on the roof's angle ("alpha up to 15 degrees: all zero", "alpha of 60 degrees or more: all zero")
  if (/one\s+side\s+of\s+the\s+roof\s+carries\s+zero/i.test(text)) {
    const lo = /alpha\s+up\s+to\s+(\d+(?:[.,]\d+)?)\s+degrees\s*:\s*all\s+zero/i.exec(text), hi = /alpha\s+of\s+(\d+(?:[.,]\d+)?)\s+degrees\s+or\s+more\s*:\s*all\s+zero/i.exec(text);
    const a0 = lo ? num(lo[1]) : null, a1 = hi ? num(hi[1]) : null;
    if (alpha !== null && ((a0 !== null && alpha <= a0) || (a1 !== null && alpha >= a1))) return { ...base, usable: true, why: 'angle', ratio: null, share: 0, alphaDeg: alpha, limits: [a0, a1] };
    return { ...base, usable: true, why: 'zero', ratio: 0, share: 1, alphaDeg: alpha, limits: [a0, a1] };
  }
  return { ...base, usable: false, why: 'noShape', share: 0, ratio: null };
}

/**
 * Harmonics 0 and 1 of a wind pressure table by least squares. table = [{ angle (degrees from the windward point, 0 to 360), cp }]. → null (fewer than 3 usable points or a degenerate
 * table) | { c0, c1, rms, maxMiss, range, tol, ok, n, points: [{ angle, cp, fit }] } with maxMiss and rms as shares of the table's own range (max − min of the cp); `ok` = maxMiss <= tol.
 * A table of c0 + c1 cos θ is reproduced exactly (to rounding).
 */
export function windFit(table, tol = FIT_TOL_START) {
  const pts = (Array.isArray(table) ? table : []).map((x) => ({ angle: Number(x && x.angle), cp: Number(x && x.cp) })).filter((x) => Number.isFinite(x.angle) && Number.isFinite(x.cp));
  if (pts.length < 3) return null;
  // normal equations for the basis [1, cos θ]: [n Σc; Σc Σc²] [c0; c1] = [Σy; Σc y]
  let n = 0, sc = 0, scc = 0, sy = 0, scy = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const c = Math.cos((pts[i].angle * Math.PI) / 180), y = pts[i].cp;
    n++; sc += c; scc += c * c; sy += y; scy += c * y; lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  const det = n * scc - sc * sc;
  if (!(Math.abs(det) > 1e-12)) return null;   // every point on the same cos θ: the two harmonics cannot be told apart
  const c0 = (scc * sy - sc * scy) / det, c1 = (n * scy - sc * sy) / det, range = hi - lo;
  let worst = 0, sq = 0;
  const points = pts.map((x) => { const fit = c0 + c1 * Math.cos((x.angle * Math.PI) / 180), miss = Math.abs(x.cp - fit); worst = Math.max(worst, miss); sq += miss * miss; return { angle: x.angle, cp: x.cp, fit }; });
  const scale = range > 1e-12 ? range : Math.max(Math.abs(c0), Math.abs(c1), 1e-12);
  const maxMiss = worst / scale, rms = Math.sqrt(sq / n) / scale;
  return { c0, c1, rms, maxMiss, range, tol, ok: maxMiss <= tol, n, points };
}

/** The person's table from the text of a box: one "angle, cp" pair a line (commas, semicolons, spaces or tabs between). → [{ angle, cp }] (lines that are not two numbers are skipped). */
export function parseWindTable(text) {
  return String(text || '').split(/\r?\n/).map((ln) => ln.trim().split(/[\s,;]+/).filter((x) => x !== '')).filter((p) => p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
    .map((p) => ({ angle: Number(p[0]), cp: Number(p[1]) }));
}

/**
 * The wind pattern of a design's raw input. → null (no table typed) | the windFit() result (or { refused: 'few' } when the table has too few points), with
 * `use` = true only when the fit is good enough: { c0, c1 } then scale the first-harmonic pressure (c1) and give the mean case (c0).
 */
export function windPattern(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const table = Array.isArray(src.windTable) ? src.windTable : typeof src.windTable === 'string' ? parseWindTable(src.windTable) : null;
  if (!table || !table.length) return null;
  const tol = Number(src.windFitTol) > 0 ? Number(src.windFitTol) : FIT_TOL_START;
  const f = windFit(table, tol);
  if (!f) return { refused: 'few', use: false, n: table.length, tol };
  return { ...f, use: f.ok, tolFrom: Number(src.windFitTol) > 0 ? 'yours' : 'start' };
}
