/* SPDX-License-Identifier: Apache-2.0 */
/**
 * temprise.js — the temperature rise of the air inside an enclosure from the power loss in it, by the calculation method of IEC TR 60890
 * (the method IEC 61439-1 allows for assemblies up to 1600 A). 0.12 EC.2. DOM-free, 64-bit numbers.
 *
 * The method (as the public sources in data.js give it; we do not hold the standard):
 *   effective cooling surface   Ae = Σ A0 · b                      each outside face's area times its surface factor b (floor: not counted)
 *   mid-height temperature rise Δt0.5 = k · d · P^x                P = power loss inside (W); k enclosure constant; d partitions; x exponent
 *   rise at the top             Δt1.0 = c · Δt0.5                  c temperature distribution factor
 *   Ae > 1.25 m²: c from f = h^1.35 / Ab (h height in m, Ab base area in m²); the air temperature rises in a straight line from mid-height to the top
 *   Ae ≤ 1.25 m²: no factor d; c from g = h / w; the rise at three quarters of the height already equals the rise at the top
 * k and c are curves in the standard. The points in data.js are the ones a public handbook tabulates (marked: not checked against the
 * standard); between points we interpolate in a straight line and we never read beyond the last point. YOUR OWN k, c, d and x, read by you in
 * the standard, always win over ours.
 *
 * Power: Σ of each device's loss; a device given with its rated current In and load current Ib counts as loss · (Ib / In)².
 *
 *   powerLoss(rows) → { total, rows: [{ name, qty, each, factor, watts }] }
 *   effectiveSurface({ h, w, d (mm), faces }) → { ae, faces: [{ face, a0, b, area }] }
 *   interp(points, x) · interp2(table, row, col) → value | null (outside the table)
 *   temperatureRise(input) → { ok, errors, warnings, p, ae, faces, small, f, g, k, d, x, c, from: { k, d, x, c: 'own' | 'table' }, dt05, dt075, dt10, t05, t10, curve, limit, margin, pass, cites }
 */
import { TR } from './data.js';

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const pos = (v) => Number.isFinite(num(v)) && num(v) > 0;

export function powerLoss(rows = []) {
  const out = [];
  let total = 0;
  for (const r of rows) {
    const each = num(r.loss), qty = pos(r.qty) ? num(r.qty) : 1;
    if (!(each >= 0)) continue;
    const factor = pos(r.inA) && num(r.ibA) >= 0 && Number.isFinite(num(r.ibA)) ? (num(r.ibA) / num(r.inA)) ** 2 : 1;
    const watts = each * qty * factor;
    total += watts;
    out.push({ name: String(r.name || ''), qty, each, factor, watts });
  }
  return { total, rows: out };
}

/** faces = { top: 'exposed' | 'covered', rear / left / right / front: 'exposed' | 'covered' | 'central' } (front defaults to exposed). */
export function effectiveSurface({ h, w, d, faces = {} }) {
  const H = num(h) / 1000, W = num(w) / 1000, D = num(d) / 1000;
  const bSide = (s) => (s === 'covered' ? TR.B.sideCovered : s === 'central' ? TR.B.sideCentral : TR.B.sideExposed);
  const list = [
    { face: 'top', a0: W * D, b: faces.top === 'covered' ? TR.B.topCovered : TR.B.topExposed },
    { face: 'front', a0: W * H, b: bSide(faces.front) },
    { face: 'rear', a0: W * H, b: bSide(faces.rear) },
    { face: 'left', a0: D * H, b: bSide(faces.left) },
    { face: 'right', a0: D * H, b: bSide(faces.right) },
  ].map((x) => ({ ...x, area: x.a0 * x.b }));
  return { ae: list.reduce((s, x) => s + x.area, 0), faces: list, base: W * D, h: H, w: W };
}

/** Straight-line interpolation in [[x, y], …] (x rising). Outside the points → null. */
export function interp(points, x) {
  if (!(x >= points[0][0] - 1e-12) || !(x <= points[points.length - 1][0] + 1e-12)) return null;
  for (let i = 0; i + 1 < points.length; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1];
    if (x <= x1 + 1e-12) return y0 + ((y1 - y0) * (Math.min(Math.max(x, x0), x1) - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}
/** Bilinear interpolation: rows = row keys (rising), cols = column keys (rising), v[row][col]. Outside → null. */
export function interp2(rows, cols, v, r, c) {
  const line = (i) => interp(cols.map((x, j) => [x, v[i][j]]), c);
  if (!(r >= rows[0] - 1e-12) || !(r <= rows[rows.length - 1] + 1e-12)) return null;
  for (let i = 0; i + 1 < rows.length; i++) {
    if (r <= rows[i + 1] + 1e-12) {
      const a = line(i), b = line(i + 1);
      if (a === null || b === null) return null;
      return a + ((b - a) * (Math.min(Math.max(r, rows[i]), rows[i + 1]) - rows[i])) / (rows[i + 1] - rows[i]);
    }
  }
  return line(rows.length - 1);
}

/**
 * input = { h, w, d (mm), install (a key of TR.INSTALL) or faces + curve, vented (bool), inlet (cm²), partitions (0…3), losses: [rows] or p (W),
 *           ambient (°C), limit (°C, the highest air temperature your devices allow, at the top), own: { k, c, d, x } }
 */
export function temperatureRise(input = {}) {
  const errors = [], warnings = [], cites = new Set();
  const inst = TR.INSTALL[input.install] || null;
  const faces = input.faces || inst || TR.INSTALL.detached;
  const curve = Number(input.curve) >= 1 && Number(input.curve) <= 5 ? Number(input.curve) : (inst ? inst.curve : 1);
  for (const k of ['h', 'w', 'd']) if (!pos(input[k])) errors.push({ code: 'size', field: k });
  const P = pos(input.p) ? { total: num(input.p), rows: [] } : powerLoss(input.losses);
  if (!(P.total > 0)) errors.push({ code: 'power' });
  if (errors.length) return { ok: false, errors, warnings, p: P.total, losses: P.rows, cites: [] };
  if (P.rows.some((r) => r.factor !== 1)) cites.add('part');
  const S = effectiveSurface({ h: input.h, w: input.w, d: input.d, faces });
  cites.add('b');
  const vented = !!input.vented, small = S.ae <= TR.LIMITS.small;
  const own = input.own || {};
  const from = {};
  const n = Math.max(0, Math.round(num(input.partitions) || 0));
  if (n > TR.LIMITS.partitions) errors.push({ code: 'partitions', max: TR.LIMITS.partitions });
  if (S.ae > TR.LIMITS.aeSplit) warnings.push({ code: 'split.ae', ae: S.ae, max: TR.LIMITS.aeSplit });
  if (num(input.w) > TR.LIMITS.widthSplit) warnings.push({ code: 'split.width', max: TR.LIMITS.widthSplit });
  const inlet = num(input.inlet);
  if (vented && !pos(inlet) && !(pos(own.k) && pos(own.c))) errors.push({ code: 'inlet' });
  // x
  let x = TR.X[vented ? 'vented' : 'closed']; from.x = 'table';
  if (pos(own.x)) { x = num(own.x); from.x = 'own'; } else cites.add('x');
  // d
  let d = 1; from.d = small ? 'none' : 'table';
  if (pos(own.d)) { d = num(own.d); from.d = 'own'; }
  else if (!small) { d = TR.D[vented ? 'vented' : 'closed'][Math.min(n, 3)]; cites.add('d'); }
  // k
  let k = null; from.k = 'table';
  if (pos(own.k)) { k = num(own.k); from.k = 'own'; }
  else {
    if (vented) k = small ? null : interp2(TR.K_VENT.inlet, TR.K_VENT.ae, TR.K_VENT.v, inlet, S.ae);
    else k = small ? interp(TR.K_SMALL, S.ae) : interp(TR.K_CLOSED, S.ae);
    if (k === null) errors.push({ code: vented && small ? 'own.small.vented' : 'range.k', ae: S.ae }); else cites.add('k');
  }
  // c
  const f = S.h ** 1.35 / S.base, g = S.h / S.w;
  let c = null; from.c = 'table';
  if (pos(own.c)) { c = num(own.c); from.c = 'own'; }
  else {
    if (small) c = vented ? null : interp(TR.C_SMALL, g);
    else if (vented) c = interp2(TR.C_VENT.inlet, TR.C_VENT.f, TR.C_VENT.v, inlet, f);
    else c = interp(TR.C_CLOSED.f.map((ff, i) => [ff, TR.C_CLOSED.v[i][curve - 1]]), f);
    if (c === null) { if (!errors.some((e) => e.code === 'own.small.vented')) errors.push({ code: 'range.c', f, g, small }); } else cites.add('c');
  }
  const base = { p: P.total, losses: P.rows, ae: S.ae, faces: S.faces, small, vented, f, g, curve, partitions: n, from };
  if (errors.length) return { ok: false, errors, warnings, ...base, k, d, x, c, cites: [...cites].map((id) => TR.cites[id]) };
  const dt05 = k * d * P.total ** x, dt10 = c * dt05;
  const dt075 = small ? dt10 : dt05 + (dt10 - dt05) * 0.5;
  const amb = Number.isFinite(num(input.ambient)) ? num(input.ambient) : null;
  // the characteristic: [share of the height, rise]. Below mid-height the standard's curve bends to zero at the floor; we give the two (three) points it defines.
  const curvePts = small ? [[0.5, dt05], [0.75, dt10], [1, dt10]] : [[0.5, dt05], [1, dt10]];
  const limit = Number.isFinite(num(input.limit)) ? num(input.limit) : null;
  const t10 = amb === null ? null : amb + dt10, t05 = amb === null ? null : amb + dt05;
  const margin = limit !== null && t10 !== null ? limit - t10 : null;
  cites.add('limits');
  return { ok: true, errors, warnings, ...base, k, d, x, c, dt05, dt075, dt10, ambient: amb, t05, t10, curve: curvePts, curveNo: curve, limit, margin, pass: margin === null ? null : margin >= 0, cites: [...cites].map((id) => TR.cites[id]) };
}
