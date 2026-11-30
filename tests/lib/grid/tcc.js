/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tcc.js — protection coordination on time-current curves for the Grid study add-on (0.12 EC.11; DOM-free), on cc-network's protection.js
 * (IEC 60255-151 and IEEE C37.112 inverse-time curves, a maker's curve as a table of points, the cable's damage line).
 *
 *   devices: [{ id, name, kind: 'relay' | 'table' | 'cable', … }] listed from the load towards the source
 *     relay: { standard: 'iec' | 'ieee', curve, pickup (A), tms | td, inst?: { pickup, time }, definite?: { pickup, time }, kV? }
 *     table: { points: [[I (A), t (s)], …] }  (a fuse or breaker as its maker printed it)      cable: { k, S (mm²) }  (t = (k S / I)², IEC 60364-4-43)
 *   Currents of devices at other voltages are referred to refKV by the voltage ratio before they are compared.
 *   curves(devices, { Imin, Imax, refKV }) → [{ id, name, kind, pts: [[I, t]] }]
 *   grade(devices, { currents: { deviceId: [A …] } | [A …], cti = 0.3, refKV }) → { pairs: [{ down, up, rows: [{ I, down, up, margin, ok }] }], problems }
 *   plotEnts(curveList, { Imin, Imax, tmin, tmax, w, h }) → neutral entities of a log-log chart (frame, decade lines, labels, curves)
 */
import { relayTime, tableCurve, cableDamageTime, curveSamples, coordinate } from '../network/protection.js';

const P = (code, severity, vars = {}) => ({ code, severity, key: 'gridstudy.' + code, vars });
export function timeFn(dev, refKV) {
  const k = dev.kV > 0 && refKV > 0 ? refKV / dev.kV : 1;   // a current I at refKV is I·k at the device's own voltage
  if (dev.kind === 'table') { const f = tableCurve(dev.points || []); return (I) => f(I * k); }
  if (dev.kind === 'cable') return (I) => cableDamageTime(dev.k * dev.S, I * k);
  const r = { ...dev, standard: dev.standard === 'ieee' ? 'ieee' : 'iec' };
  return (I) => relayTime(r, I * k);
}
export function checkDevice(dev) {
  if (dev.kind === 'table') return Array.isArray(dev.points) && dev.points.length >= 2 && dev.points.every((p) => p[0] > 0 && p[1] > 0) ? null : P('tcc.table', 'error', { id: dev.id });
  if (dev.kind === 'cable') return dev.k > 0 && dev.S > 0 ? null : P('tcc.cable', 'error', { id: dev.id });
  if (!(dev.pickup > 0)) return P('tcc.pickup', 'error', { id: dev.id });
  try { relayTime({ ...dev, standard: dev.standard === 'ieee' ? 'ieee' : 'iec' }, dev.pickup * 2); } catch { return P('tcc.curve', 'error', { id: dev.id, curve: String(dev.curve) }); }
  return null;
}
export function curves(devices, { Imin = 10, Imax = 1e5, refKV = 0, n = 90 } = {}) {
  return devices.filter((d) => !checkDevice(d)).map((d) => ({ id: d.id, name: d.name || d.id, kind: d.kind || 'relay', pts: curveSamples(timeFn(d, refKV), Imin, Imax, n).map((p) => [p.I, p.t]) }));
}
export function grade(devices, { currents = [], cti = 0.3, refKV = 0 } = {}) {
  const problems = devices.map(checkDevice).filter(Boolean), chain = devices.filter((d) => (d.kind || 'relay') !== 'cable' && !checkDevice(d)), pairs = [];
  for (let i = 0; i + 1 < chain.length; i++) {
    const down = chain[i], up = chain[i + 1], list = Array.isArray(currents) ? currents : currents[down.id] || [];
    const r = coordinate(timeFn(up, refKV), timeFn(down, refKV), list.filter((I) => I > 0), { cti, upId: up.id, downId: down.id });
    pairs.push({ down: down.id, up: up.id, rows: r.rows });
    for (const row of r.rows) {
      if (!Number.isFinite(row.down)) problems.push(P('tcc.nopickup', 'warning', { id: down.id, I: row.I.toFixed(0) }));
      else if (Number.isFinite(row.up) && row.margin < cti) problems.push(P(row.margin < 0 ? 'tcc.cross' : 'tcc.margin', row.margin < 0 ? 'error' : 'warning', { up: up.id, down: down.id, I: row.I.toFixed(0), margin: row.margin.toFixed(2), cti }));
    }
  }
  // every protective device must clear before the cable is damaged
  for (const c of devices.filter((d) => d.kind === 'cable' && !checkDevice(d))) for (const d of chain) { const list = Array.isArray(currents) ? currents : currents[d.id] || []; for (const I of list) { const t = timeFn(d, refKV)(I), tc = timeFn(c, refKV)(I); if (Number.isFinite(t) && t > tc && d.protects === c.id) problems.push(P('tcc.cabledamage', 'error', { id: d.id, cable: c.id, I: I.toFixed(0), t: t.toFixed(2), limit: tc.toFixed(2) })); } }
  return { pairs, problems };
}

export function plotEnts(list, { Imin = 10, Imax = 1e5, tmin = 0.01, tmax = 1000, w = 160, h = 120 } = {}) {
  const lx = (I) => (Math.log10(I) - Math.log10(Imin)) / (Math.log10(Imax) - Math.log10(Imin)) * w, ly = (t) => (Math.log10(t) - Math.log10(tmin)) / (Math.log10(tmax) - Math.log10(tmin)) * h;
  const ents = [{ type: 'poly', layer: 'GRID-TEXT', pts: [[0, 0], [w, 0], [w, h], [0, h]], closed: true }];
  const lab = (v) => (v >= 1000 ? v / 1000 + 'k' : String(v));
  for (let e = Math.ceil(Math.log10(Imin) - 1e-9); e <= Math.log10(Imax) + 1e-9; e++) { const x = lx(10 ** e); ents.push({ type: 'line', layer: 'GRID-RESULT', a: [x, 0], b: [x, h], grid: true }); ents.push({ type: 'text', layer: 'GRID-TEXT', at: [x, -4], h: 2.5, s: lab(10 ** e), ha: 'center' }); }
  for (let e = Math.ceil(Math.log10(tmin) - 1e-9); e <= Math.log10(tmax) + 1e-9; e++) { const y = ly(10 ** e); ents.push({ type: 'line', layer: 'GRID-RESULT', a: [0, y], b: [w, y], grid: true }); ents.push({ type: 'text', layer: 'GRID-TEXT', at: [-2, y], h: 2.5, s: String(Number((10 ** e).toPrecision(1))), ha: 'right' }); }
  list.forEach((c, i) => {
    const pts = c.pts.filter((p) => p[1] >= tmin && p[1] <= tmax && p[0] >= Imin && p[0] <= Imax).map((p) => [lx(p[0]), ly(p[1])]);
    if (pts.length > 1) { ents.push({ type: 'poly', layer: c.kind === 'cable' ? 'GRID-LOAD' : ['GRID-LINE', 'GRID-TRAFO', 'GRID-GEN', 'GRID-FAULT'][i % 4], pts, closed: false, curve: c.id }); ents.push({ type: 'text', layer: 'GRID-TEXT', at: [pts[0][0] + 1, Math.min(h - 3, pts[0][1] + 1)], h: 2.5, s: String(c.name), ha: 'left' }); }
  });
  return ents;
}
