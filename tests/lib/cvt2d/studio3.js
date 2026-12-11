/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * studio3.js — Silhouette Studio cut files (.studio3 / .studio) drawn as the cut paths. The format is not published: this reader comes from the
 * bytes of sample files alone. What the samples show: the file starts with "silhouette05;" and a 1024-byte header; the drawing follows as records
 * ("silhouette05;" again, the page size as two float32 in mm, named style blocks such as "line_style" / "corner", then the shapes), and a PNG
 * preview closes the file. A shape is `01`, a point count n (u32, little-endian) and n + 1 points, in one of two layouts:
 *   (the byte is 1 for a closed contour, 0 for an open line; the u32 before it is the record length, 5 + 10 * (n + 1), give or take 4 or 5, for straight shapes)
 *   - straight: x, y (float32 mm) and 2 flag bytes, 10 bytes a point;
 *   - curved: x, y, `01`, an in-handle (dx, dy), `01`, an out-handle (dx, dy), 26 bytes a node; segments are cubic Beziers between the nodes.
 * Shapes are found by checking those layouts against the bytes, so what does not fit is skipped and counted.
 * Drawn: every straight and curved shape found, as one layer of cut paths. Not drawn: text objects kept as text, fills, colors, line styles, bitmaps,
 * registration marks, and any record layout not yet seen in a sample (the note says how many shapes were found).
 *   readStudio3(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const R = (v) => Math.round(v * 1e4) / 1e4;
const ok = (v) => Number.isFinite(v) && Math.abs(v) < 5000;

export function readStudio3(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const head = String.fromCharCode(...u.subarray(0, 12));
  if (!/^silhouette/.test(head)) throw new Error('Not a Silhouette Studio file (no "silhouette" signature)');
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  // the PNG preview closes the file
  let end = u.length;
  for (let i = u.length - 8; i > 1024; i--) if (u[i] === 0x89 && u[i + 1] === 0x50 && u[i + 2] === 0x4e && u[i + 3] === 0x47) { end = i; break; }
  const f32 = (o) => dv.getFloat32(o, true);
  const page = u.length > 1056 ? [f32(1040), f32(1044)] : [0, 0];
  const shapes = [];
  const bezAt = (o) => o + 18 <= end && u[o + 8] === 1 && u[o + 17] === 1 && ok(f32(o)) && ok(f32(o + 4)) && ok(f32(o + 9)) && ok(f32(o + 13)) && ok(f32(o + 18)) && ok(f32(o + 22));
  const strAt = (o) => o + 10 <= end && ok(f32(o)) && ok(f32(o + 4)) && (f32(o) !== 0 || f32(o + 4) !== 0 || true);
  let i = 1024 + 13;
  let skipped = 0;
  while (i + 10 < end) {
    if (u[i] > 1 || i < 1028) { i++; continue; }
    const closedFlag = u[i] === 1;
    const n = dv.getUint32(i + 1, true);
    if (n > 20000) { i++; continue; }
    const cnt = n + 1, p = i + 5;
    // curved layout
    if (bezAt(p)) {
      let good = true;
      for (let k = 0; k < cnt; k++) if (!bezAt(p + k * 26)) { good = false; break; }
      if (good && p + cnt * 26 <= end) {
        const nodes = [];
        for (let k = 0; k < cnt; k++) { const o = p + k * 26; nodes.push({ x: f32(o), y: f32(o + 4), ix: f32(o + 9), iy: f32(o + 13), ox: f32(o + 18), oy: f32(o + 22) }); }
        shapes.push({ kind: 'bez', nodes, closed: closedFlag }); i = p + cnt * 26; continue;
      }
    }
    // straight layout: 10 bytes a point, flag bytes small
    if (cnt >= 2 && p + cnt * 10 <= end && [-5, 0, 4].includes(dv.getUint32(i - 4, true) - (5 + cnt * 10))) {
      let good = true;
      for (let k = 0; k < cnt; k++) { const o = p + k * 10; if (!(ok(f32(o)) && ok(f32(o + 4)) && Math.abs(f32(o)) > 1e-9 || false) && !(ok(f32(o)) && ok(f32(o + 4)))) { good = false; break; } if (u[o + 8] > 3 || u[o + 9] > 3) { good = false; break; } }
      // a page-sized coordinate range keeps stray bytes out
      if (good) for (let k = 0; k < cnt; k++) { const o = p + k * 10, x = f32(o), y = f32(o + 4); if (x < -50 || y < -50 || x > 2000 || y > 2000) { good = false; break; } }
      if (good) {
        const pts = []; for (let k = 0; k < cnt; k++) { const o = p + k * 10; pts.push([f32(o), f32(o + 4)]); }
        shapes.push({ kind: 'poly', pts, closed: closedFlag }); i = p + cnt * 10; continue;
      }
    }
    skipped++; i++;
  }
  const cv = new Canvas({ mm: 1 });
  const notes = [];
  for (const s of shapes) {
    if (s.kind === 'poly') {
      const pts = s.pts; const same = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-3, closed = s.closed || (same && pts.length > 2);
      cv.poly('Cut lines', (closed && same ? pts.slice(0, -1) : pts).map(([x, y]) => [x, -y]), { closed, stroke: '#000000' });   // the file's y runs down the page
    } else {
      const N = s.nodes; let d = 'M' + R(N[0].x) + ' ' + R(N[0].y);
      const seg = (a, b) => 'C' + R(a.x + a.ox) + ' ' + R(a.y + a.oy) + ' ' + R(b.x + b.ix) + ' ' + R(b.y + b.iy) + ' ' + R(b.x) + ' ' + R(b.y);
      for (let k = 0; k + 1 < N.length; k++) d += seg(N[k], N[k + 1]);
      const firstLast = Math.hypot(N[0].x - N[N.length - 1].x, N[0].y - N[N.length - 1].y) < 1e-3;
      if (s.closed) { if (!firstLast) d += seg(N[N.length - 1], N[0]); d += 'Z'; }
      cv.rawPath('Cut lines', d, { stroke: '#000000' });
    }
  }
  const nb = shapes.filter((s) => s.kind === 'bez').length;
  notes.push('Format read from sample files only (not published): ' + shapes.length + ' shapes found (' + nb + ' curved, ' + (shapes.length - nb) + ' straight).');
  notes.push('Fills, colors, line styles, text kept as text, bitmaps and registration marks are not carried over.');
  return { svg: cv.toSvg(), notes, stats: { shapes: shapes.length, curved: nb, page }, empty: cv.empty };
}
