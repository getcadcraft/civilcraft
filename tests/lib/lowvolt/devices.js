/* SPDX-License-Identifier: Apache-2.0 */
/**
 * devices.js — protective devices as time-current curves (0.12 EC.12; DOM-free). No maker's data is in here.
 *
 *   mcb     a miniature circuit breaker, type B, C or D. Only what the product standard's test gates GUARANTEE is used, as a band:
 *             must not trip within the conventional time at 1.13 In, must trip within it at 1.45 In (1 h up to 63 A, 2 h above);
 *             at 2.55 In it trips in 1 s to 60 s (up to 32 A) or 1 s to 120 s (above);
 *             instantaneous: no trip within 0.1 s at the lower multiple, trip within 0.1 s at the upper one (B 3 to 5, C 5 to 10, D 10 to 20 times In)
 *           IEC 60898-1, time-current zone table (values typed from general knowledge of that table; NOT checked against the standard).
 *           slow(I) = the latest it may trip, fast(I) = the earliest: a real breaker lies between; its maker's curve is tighter.
 *           BETWEEN two gates the standard says nothing; each line is drawn straight between its gates on log-log paper (an assumption: a
 *           thermal trip falls smoothly with current). From 2.55 In up to the upper instantaneous multiple the latest-trip line is held flat at
 *           the 2.55 In gate's time, because nothing shorter is guaranteed there: that is what the disconnection check uses.
 *   relay   an inverse-time curve of IEC 60255-151 with an optional instantaneous step (lib/network/protection.js relayTime): fast = slow
 *   table   the maker's curve as the person typed it, "amperes, seconds" per line (a fuse, a moulded-case breaker): read log-log; fast = slow
 *
 *   curves(dev) → { ok, slow(I), fast(I), pickup (A: below it the device never trips in this model), i2 (A: the current that surely trips it in
 *                   the conventional time), kind, band (true when fast and slow differ) }
 *   parsePoints(text) → { ok, points: [[A, s]], errors }
 */
import { relayTime, tableCurve, IEC_CURVES } from '../network/protection.js';

export const MCB_TYPES = { B: [3, 5], C: [5, 10], D: [10, 20] };
export const MCB_GATES = { nonTrip: 1.13, trip: 1.45, mid: 2.55, midFast: 1, midSlowSmall: 60, midSlowLarge: 120, inst: 0.1 };
export const RELAY_CURVES = Object.keys(IEC_CURVES);
/** The earliest "instantaneous" time drawn and used (s): a breaker is not faster than about half a cycle. */
export const T_INST_FAST = 0.01;

export function parsePoints(text) {
  const points = [], errors = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) return;
    const p = line.split(/[,;\t\s]+/).map(Number);
    if (p.length < 2 || !(p[0] > 0) || !(p[1] > 0)) { if (i === 0 && Number.isNaN(p[0])) return; errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    points.push([p[0], p[1]]);
  });
  points.sort((a, b) => a[0] - b[0]);
  return { ok: points.length >= 2 && errors.length === 0, points, errors };
}

export function curves(dev) {
  const d = dev || {}, In = Number(d.ratingA);
  if (d.kind === 'table') {
    const p = Array.isArray(d.points) ? { ok: d.points.length >= 2, points: d.points } : parsePoints(d.points);
    if (!p.ok) return { ok: false, why: 'points', kind: 'table' };
    const f = tableCurve(p.points);
    // 0.12 EC.12.2: the maker's fastest curve (minimum melting or the lower tolerance edge), when the person has one: the band's early side
    const m = d.pointsMin ? (Array.isArray(d.pointsMin) ? { ok: d.pointsMin.length >= 2, points: d.pointsMin } : parsePoints(d.pointsMin)) : null;
    const g = m && m.ok ? tableCurve(m.points) : f;
    return { ok: true, kind: 'table', slow: f, fast: g, pickup: p.points[0][0], i2: p.points[0][0], band: g !== f };
  }
  if (!(In > 0)) return { ok: false, why: 'rating', kind: d.kind || 'mcb' };
  if (d.kind === 'relay') {
    const pickup = In * (Number(d.pickupX) > 0 ? Number(d.pickupX) : 1);
    const r = { pickup, curve: IEC_CURVES[d.curve] ? d.curve : 'NI', tms: Number(d.tms) > 0 ? Number(d.tms) : 0.1 };
    if (Number(d.instX) > 0) r.inst = { pickup: In * Number(d.instX), time: Number(d.instS) > 0 ? Number(d.instS) : 0.05 };
    const f = (I) => relayTime(r, I);
    return { ok: true, kind: 'relay', slow: f, fast: f, pickup, i2: pickup * 1.3, band: false };   // 1.3: a trip surely happens well inside the conventional time a little over pickup (the curve itself says when)
  }
  const [lo, hi] = MCB_TYPES[d.curve] || MCB_TYPES.B, G = MCB_GATES;
  const conv = In <= 63 ? 3600 : 7200, mid = In <= 32 ? G.midSlowSmall : G.midSlowLarge;
  // between two gates the band is drawn straight on log-log paper (see the header); the latest-trip curve never goes under a gate's guarantee
  const ll = (I, i0, t0, i1, t1) => Math.exp(Math.log(t0) + (Math.log(I) - Math.log(i0)) / (Math.log(i1) - Math.log(i0)) * (Math.log(t1) - Math.log(t0)));
  const slow = (I) => (I >= hi * In ? G.inst : I >= G.mid * In ? mid : I >= G.trip * In ? ll(I, G.trip * In, conv, G.mid * In, mid) : Infinity);
  const fast = (I) => (I >= lo * In ? T_INST_FAST : I > G.mid * In ? ll(I, G.mid * In, G.midFast, lo * In, G.inst) : I > G.nonTrip * In ? ll(I, G.nonTrip * In, conv, G.mid * In, G.midFast) : Infinity);
  return { ok: true, kind: 'mcb', slow, fast, pickup: G.nonTrip * In, i2: G.trip * In, band: true, instLo: lo * In, instHi: hi * In };
}
