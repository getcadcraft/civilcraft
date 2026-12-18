/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sldprt is a standalone library. */
/**
 * sketch.js — cc-sldprt: the flat geometry of the sketches in a part's "ResolvedFeatures" stream. Worked out from the
 * bytes of real files; what was found is written down in NOTES-sketch.md beside this file. No other reader's code.
 *
 *   readSketches(bytes, names, sketchNames) → [{ name, curves: [curve], points: [[x, y]], unread: n, frame: { o, x, y, n } }]
 *     names: every feature name of the tree; sketchNames: those that are sketches.
 *     curve = { kind: 'line', a: [x, y], b: [x, y], construction } | { kind: 'circle', c, r, construction }
 *           | { kind: 'arc', c, a, b, ccw, construction }           lengths in millimeters, in the sketch's own axes
 *           | { kind: 'spline', deg, knots, poles, a, b, construction }   a clamped B-spline; a and b are its end poles
 *     splinesLeft: spline records of the sketch that were not read.
 *   A sketch whose records do not add up (an end that names no point, an arc whose ends differ in radius) has those
 *   curves left out and counted in `unread`: nothing is guessed. The bytes are untrusted: counts are capped.
 */
export const MAX_SKETCHES = 500, MAX_RECORDS = 20000;

/** Kinds of sketch geometry the files hold that are not read here, by the class name the stream declares once. */
const UNREAD_KINDS = [['spline', 'sgSplineHandle'], ['ellipse', 'sgEllipseHandle'], ['parabola', 'sgParabolaHandle'], ['text', 'sgTextHandle']];

function find(d, needle, from = 0) {
  for (let i = d.indexOf(needle[0], from); i >= 0 && i + needle.length <= d.length; i = d.indexOf(needle[0], i + 1)) {
    let k = 1;
    while (k < needle.length && d[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}

/** Every entity's header ends with the number 1.0 as a double; newer files put a double zero after it. */
const SIGNATURE = new Uint8Array([0, 0, 0, 0, 0, 0, 0xf0, 0x3f]);
const zero8 = (d, p) => p + 8 <= d.length && !d.subarray(p, p + 8).some((x) => x);

const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/** The "curve" codes of a spline: 54 with its B-spline after it; 2 a spline through points (not read); 62 the whole curve a
 *  trimmed one was cut from (not drawn). */
const BSPLINE = 54, THROUGH = 2, WHOLE = 62;

/** The first B-spline written after `from`: u32 K, K knots, u32 n, n poles of three doubles (meters, z 0); degree K - n - 1.
 *  It counts only when it is clamped and its two end poles are the record's two points. */
function splineAfter(d, v, from, a, b) {
  const meets = (p, q) => Math.abs(p[0] - q[0]) < 1e-5 && Math.abs(p[1] - q[1]) < 1e-5;
  for (let q = from; q < from + 20000 && q + 8 <= d.length; q++) {
    const K = v.getUint32(q, true);
    if (K < 4 || K > 3000 || q + 8 + 8 * K > d.length) continue;
    const knot = (i) => v.getFloat64(q + 4 + 8 * i, true);
    if (knot(1) !== knot(0)) continue;                                       // clamped at the start
    const at = q + 4 + 8 * K, n = v.getUint32(at, true), deg = K - n - 1;
    if (n < 2 || deg < 1 || deg > 9 || n <= deg || at + 4 + 24 * n > d.length) continue;
    const knots = Array.from({ length: K }, (_, i) => knot(i));
    if (!knots.every((u, i) => Number.isFinite(u) && Math.abs(u) < 1e9 && (!i || u >= knots[i - 1])) || !(knots[K - 1] > knots[0])) continue;
    if (!knots.slice(0, deg + 1).every((u) => u === knots[0]) || !knots.slice(-deg - 1).every((u) => u === knots[K - 1])) continue;
    const poles = [];
    for (let i = 0; i < n; i++) {
      const x = v.getFloat64(at + 4 + 24 * i, true), y = v.getFloat64(at + 12 + 24 * i, true);
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) >= 1e4 || Math.abs(y) >= 1e4 || v.getFloat64(at + 20 + 24 * i, true) !== 0) break;
      poles.push([x * 1000, y * 1000]);
    }
    if (poles.length !== n) continue;
    if (!(meets(poles[0], a) && meets(poles[n - 1], b)) && !(meets(poles[0], b) && meets(poles[n - 1], a))) continue;
    return { deg, knots, poles };
  }
  return null;
}

function readSegment(all, v, from, to) {
  const d = all.subarray(0, Math.min(all.length, to + 64));
  const points = [], records = [];
  let unread = 0, splinesLeft = 0, splines = 0;
  for (let at = find(d, SIGNATURE, from), seen = 0; at >= 0 && at < to && seen < MAX_RECORDS; at = find(d, SIGNATURE, at + 8), seen++) {
    const p = zero8(d, at + 8) ? at + 16 : at + 8;
    if (p + 22 > d.length) break;
    if (d[p] === 0x1e && d[p + 1] === 0 && p + 18 <= d.length) {
      // a point: two doubles, meters
      const x = v.getFloat64(p + 2, true), y = v.getFloat64(p + 10, true);
      points.push(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e4 && Math.abs(y) < 1e4 ? [x * 1000, y * 1000] : null);
      continue;
    }
    // a curve: start point, end point, 1 or 0 (construction), two zero bytes, the double -1.0, the sense as int16 (0 line, ±1 arc,
    // or a spline code), 2 bytes, an arc's center
    const solid = v.getUint16(p + 4, true);                               // 1 drawn geometry, 0 construction
    if (solid > 1 || v.getFloat64(p + 8, true) !== -1) continue;
    const sense = v.getInt16(p + 16, true);
    if (sense === WHOLE) continue;
    if (sense === BSPLINE && splines++ < 500) {
      records.push({ a: v.getUint16(p, true), b: v.getUint16(p + 2, true), spline: p + 18, construction: solid === 0 });
      continue;
    }
    if (sense === THROUGH) splinesLeft++;
    if (sense < -1 || sense > 1) { if (solid) unread++; continue; }
    records.push({ a: v.getUint16(p, true), b: v.getUint16(p + 2, true), sense, center: v.getUint16(p + 20, true), construction: solid === 0 });
  }
  const curves = [];
  for (const r of records) {
    // a construction record that does not add up is only left out: many of them end on things outside the sketch
    const fail = () => { if (!r.construction) unread++; };
    const a = points[r.a], b = points[r.b];
    if (!a || !b) { fail(); continue; }
    if (r.spline !== undefined) {
      const s = splineAfter(all, v, r.spline, a, b);
      if (!s) { splinesLeft++; fail(); continue; }
      const first = s.poles[0], last = s.poles[s.poles.length - 1];
      if (s.poles.length === 2) curves.push({ kind: 'line', a: [...first], b: [...last], construction: r.construction });   // a straight edge
      else curves.push({ kind: 'spline', ...s, a: [...first], b: [...last], construction: r.construction });
      continue;
    }
    if (!r.sense) {
      if (r.a === r.b || (near(a[0], b[0]) && near(a[1], b[1]))) { fail(); continue; }
      curves.push({ kind: 'line', a: [...a], b: [...b], construction: r.construction });
      continue;
    }
    const c = points[r.center];
    if (!c) { fail(); continue; }
    const radius = Math.hypot(a[0] - c[0], a[1] - c[1]);
    if (!(radius > 1e-9) || !near(radius, Math.hypot(b[0] - c[0], b[1] - c[1]))) { fail(); continue; }
    if (r.a === r.b) curves.push({ kind: 'circle', c: [...c], r: radius, construction: r.construction });
    else curves.push({ kind: 'arc', c: [...c], a: [...a], b: [...b], ccw: r.sense === 1, construction: r.construction });
  }
  // one record that does not add up means a point may be missing from the numbering: then none of the sketch is trusted
  return { curves: unread ? [] : curves, points: points.filter(Boolean), unread: unread ? Math.max(records.length, unread) : 0, splinesLeft };
}

/**
 * A sketch's place in the model: the last transform its part of the stream holds (nine numbers of a rotation, three of a
 * move, then 1.0), with sketch = point · R + t; a sketch with none lies on the plane of the model's x and y axes.
 */
function frameIn(d, v, from, to) {
  const flat = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
  const one = new Uint8Array([0, 0, 0, 0, 0, 0, 0xf0, 0x3f]);
  let found = flat;
  const part = d.subarray(0, to);
  for (let at = find(part, one, from + 96); at >= 0 && at + 8 <= to; at = find(part, one, at + 1)) {
    const m = [];
    for (let i = 0; i < 12; i++) m.push(v.getFloat64(at - 96 + 8 * i, true));
    if (!m.every((q) => Number.isFinite(q) && Math.abs(q) <= 1e3)) continue;
    const row = (i) => [m[3 * i], m[3 * i + 1], m[3 * i + 2]];
    const unit = [0, 1, 2].every((i) => [0, 1, 2].every((j) => Math.abs(row(i).reduce((s, q, k) => s + q * row(j)[k], 0) - (i === j ? 1 : 0)) < 1e-6));
    if (!unit) continue;
    const x = [m[0], m[3], m[6]], y = [m[1], m[4], m[7]], z = [m[2], m[5], m[8]];
    const o = [0, 1, 2].map((k) => -(m[9] * x[k] + m[10] * y[k] + m[11] * z[k]) * 1000);
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    found = { o, x, y, n };
  }
  return found;
}

/** The kinds of sketch geometry present that are not read (codes: 'spline', 'ellipse', 'parabola', 'text'). */
export function unreadKinds(bytes) {
  const d = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return UNREAD_KINDS.filter(([, name]) => find(d, new TextEncoder().encode(name)) >= 0).map(([k]) => k);
}

export function readSketches(bytes, names, sketchNames) {
  const d = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  // where each feature of the tree first starts in the stream: one pass over every written name
  const asked = new Set(names), starts = [];
  for (let i = d.indexOf(0xff); i >= 0 && i + 4 <= d.length && asked.size; i = d.indexOf(0xff, i + 1)) {
    if (d[i + 1] !== 0xfe || d[i + 2] !== 0xff) continue;
    const n = d[i + 3];
    if (!n || i + 4 + 2 * n > d.length) continue;
    let name = '';
    for (let k = 0; k < n; k++) name += String.fromCharCode(v.getUint16(i + 4 + 2 * k, true));
    if (asked.delete(name)) starts.push({ name, at: i });
  }
  const wanted = new Set(sketchNames);
  const out = [];
  for (let i = 0; i < starts.length && out.length < MAX_SKETCHES; i++) {
    if (!wanted.has(starts[i].name)) continue;
    const from = starts[i].at, to = starts[i + 1]?.at ?? d.length;
    out.push({ name: starts[i].name, ...readSegment(d, v, from, to), frame: frameIn(d, v, from, to) });
  }
  return out;
}
