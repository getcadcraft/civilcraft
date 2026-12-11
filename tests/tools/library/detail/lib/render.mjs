#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render.mjs: the ONE shared review renderer (no dependencies). Orthographic, depth-buffered, per-part colors, dark edges.
 * A sheet is 3 x 2 panels: front, back, high three-quarter / low three-quarter, side, plan symbol.
 *
 *   node tools/library/detail/lib/render.mjs <item.json> <out.png> [--parts parts.json]
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TBL = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TBL[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

/** An RGB image. */
export class Img {
  constructor(w, h, fill = 255) { this.w = w; this.h = h; this.d = Buffer.alloc(w * h * 3, fill); }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) { const o = (y * this.w + x) * 3; this.d[o] = c[0]; this.d[o + 1] = c[1]; this.d[o + 2] = c[2]; } }
  blit(src, x, y) { for (let j = 0; j < src.h && y + j < this.h; j++) src.d.copy(this.d, ((y + j) * this.w + x) * 3, j * src.w * 3, (j * src.w + Math.min(src.w, this.w - x)) * 3); }
  png() {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) this.d.copy(raw, y * (this.w * 3 + 1) + 1, y * this.w * 3, (y + 1) * this.w * 3);
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(this.w, 0); ihdr.writeUInt32BE(this.h, 4); ihdr[8] = 8; ihdr[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
  }
}
const hex = (s) => { const m = /^#([0-9a-f]{6})$/i.exec(s || ''); const n = m ? parseInt(m[1], 16) : 0xc8ccd0; return [n >> 16, (n >> 8) & 255, n & 255]; };
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** One view of a mesh or box body. az turns around z from the front, el looks down (positive) or up. */
export function view(item, parts, az, el, W = 480, H = 480) {
  let b = item.body;
  if (b?.type === 'box') {
    const { x, y, z, w, d, h } = b, p = [];
    for (const k of [0, h]) p.push(x, y, z + k, x + w, y, z + k, x + w, y + d, z + k, x, y + d, z + k);
    b = { positions: p, indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
  }
  const out = new Img(W, H);
  if (!b?.positions?.length) return out;
  const S = 2, w = W * S, h = H * S, P = b.positions, I = b.indices, a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const f = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), -Math.sin(e)], r = unit(cross(f, [0, 0, 1])), u = cross(r, f);
  const n = P.length / 3, X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n);
  let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18;
  for (let i = 0; i < n; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    X[i] = p[0] * r[0] + p[1] * r[1] + p[2] * r[2]; Y[i] = p[0] * u[0] + p[1] * u[1] + p[2] * u[2]; Z[i] = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
    x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]);
  }
  const sc = Math.min((w * 0.9) / (x1 - x0 || 1), (h * 0.9) / (y1 - y0 || 1));
  for (let i = 0; i < n; i++) { X[i] = (X[i] - (x0 + x1) / 2) * sc + w / 2; Y[i] = h / 2 - (Y[i] - (y0 + y1) / 2) * sc; Z[i] *= sc; }
  const depth = new Float64Array(w * h).fill(1e30), tid = new Int32Array(w * h).fill(-1);
  const colorOf = new Array(I.length / 3).fill(null).map(() => hex(null)), partOf = new Int32Array(I.length / 3);
  (parts || []).forEach((p, k) => { const c = hex(p.color); for (let t = p.tri0; t < p.tri1; t++) { colorOf[t] = c; partOf[t] = k; } });
  const normals = new Array(I.length / 3);
  const light = unit([-0.45 * r[0] + 0.6 * u[0] - f[0], -0.45 * r[1] + 0.6 * u[1] - f[1], -0.45 * r[2] + 0.6 * u[2] - f[2]]);
  for (let t = 0; t < I.length / 3; t++) {
    const [i, j, k] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
    const v = (q) => [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]], A = v(i), B = v(j), C = v(k);
    normals[t] = unit(cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]));
    const area = (X[j] - X[i]) * (Y[k] - Y[i]) - (X[k] - X[i]) * (Y[j] - Y[i]);
    if (Math.abs(area) < 1e-9) continue;
    for (let py = Math.max(0, Math.floor(Math.min(Y[i], Y[j], Y[k]))); py <= Math.min(h - 1, Math.ceil(Math.max(Y[i], Y[j], Y[k]))); py++) {
      for (let px = Math.max(0, Math.floor(Math.min(X[i], X[j], X[k]))); px <= Math.min(w - 1, Math.ceil(Math.max(X[i], X[j], X[k]))); px++) {
        const qx = px + 0.5, qy = py + 0.5;
        const w0 = ((X[j] - qx) * (Y[k] - qy) - (X[k] - qx) * (Y[j] - qy)) / area, w1 = ((X[k] - qx) * (Y[i] - qy) - (X[i] - qx) * (Y[k] - qy)) / area, w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const d = w0 * Z[i] + w1 * Z[j] + w2 * Z[k], o = py * w + px;
        if (d < depth[o]) { depth[o] = d; tid[o] = t; }
      }
    }
  }
  const col = new Uint8Array(w * h * 3).fill(255);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const o = py * w + px, t = tid[o];
    if (t < 0) continue;
    const nm = normals[t], lit = 0.45 + 0.55 * Math.abs(nm[0] * light[0] + nm[1] * light[1] + nm[2] * light[2]);
    let edge = false;
    for (const q of [px + 1 < w ? o + 1 : -1, py + 1 < h ? o + w : -1]) {
      if (q < 0) continue;
      const t2 = tid[q];
      if (t2 === t) continue;
      if (t2 < 0 || partOf[t2] !== partOf[t] || Math.abs(depth[q] - depth[o]) > 6 || Math.abs(nm[0] * normals[t2][0] + nm[1] * normals[t2][1] + nm[2] * normals[t2][2]) < 0.75) edge = true;
    }
    for (let c = 0; c < 3; c++) col[o * 3 + c] = edge ? 40 : Math.min(255, colorOf[t][c] * lit);
  }
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const s = [0, 0, 0];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = ((py * S + j) * w + px * S + i) * 3; for (let c = 0; c < 3; c++) s[c] += col[o + c]; }
    out.set(px, py, s.map((v) => v / (S * S)));
  }
  return out;
}

/** The plan symbol as drawn (hidden layers light, swings blue). */
export function planView(item, W = 480, H = 480) {
  const img = new Img(W, H), lines = [];
  const arc = (x, y, r, a0, a1, layer, ry = r) => { const n = 48; let a = a1; while (a <= a0) a += 360; let prev = null; for (let i = 0; i <= n; i++) { const t = ((a0 + ((a - a0) * i) / n) * Math.PI) / 180, p = [x + r * Math.cos(t), y + ry * Math.sin(t)]; if (prev) lines.push([...prev, ...p, layer]); prev = p; } };
  for (const e of item.plan?.entities || []) {
    if (e.type === 'line') lines.push([e.x1, e.y1, e.x2, e.y2, e.layer]);
    else if (e.type === 'circle') arc(e.x, e.y, e.r, 0, 360, e.layer);
    else if (e.type === 'arc') arc(e.x, e.y, e.r, e.a0, e.a1, e.layer);
    else if (e.type === 'poly') {
      const m = e.closed ? e.pts.length : e.pts.length - 1;
      for (let i = 0; i < m; i++) {
        const [ax, ay, bulge] = e.pts[i], [bx, by] = e.pts[(i + 1) % e.pts.length];
        if (!bulge) { lines.push([ax, ay, bx, by, e.layer]); continue; }
        const th = 4 * Math.atan(bulge), d = Math.hypot(bx - ax, by - ay), k = d / 2 / Math.tan(th / 2);
        const cx = (ax + bx) / 2 - ((by - ay) / d) * k, cy = (ay + by) / 2 + ((bx - ax) / d) * k, rad = Math.hypot(ax - cx, ay - cy);
        const s = (Math.atan2(ay - cy, ax - cx) * 180) / Math.PI, t = (Math.atan2(by - cy, bx - cx) * 180) / Math.PI;
        if (bulge > 0) arc(cx, cy, rad, s, t, e.layer); else arc(cx, cy, rad, t, s, e.layer);
      }
    } else if (e.type === 'hatch') for (const L of e.loops || []) for (let i = 0; i < L.length; i += 2) lines.push([L[i], L[i + 1], L[(i + 2) % L.length], L[(i + 3) % L.length], e.layer]);
  }
  if (!lines.length) return img;
  const xs = lines.flatMap((l) => [l[0], l[2]]), ys = lines.flatMap((l) => [l[1], l[3]]);
  const mn = (a) => a.reduce((s, v) => Math.min(s, v), 1e18), mx = (a) => a.reduce((s, v) => Math.max(s, v), -1e18);
  const x0 = mn(xs), x1 = mx(xs), y0 = mn(ys), y1 = mx(ys), sc = Math.min((W * 0.9) / (x1 - x0 || 1), (H * 0.9) / (y1 - y0 || 1));
  for (const [ax, ay, bx, by, layer] of lines) {
    const c = /HIDDEN|ABOVE/.test(layer) ? [175, 175, 175] : /SWING/.test(layer) ? [60, 100, 190] : /DETAIL/.test(layer) ? [90, 90, 90] : [0, 0, 0];
    const p = (x, y) => [W / 2 + (x - (x0 + x1) / 2) * sc, H / 2 - (y - (y0 + y1) / 2) * sc], A = p(ax, ay), B = p(bx, by);
    const steps = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1])));
    for (let i = 0; i <= steps; i++) img.set(Math.round(A[0] + ((B[0] - A[0]) * i) / steps), Math.round(A[1] + ((B[1] - A[1]) * i) / steps), c);
  }
  return img;
}

/** Panels left to right, top to bottom, with a gray rule between them. */
export function grid(panels, cols) {
  const w = panels[0].w, h = panels[0].h, rows = Math.ceil(panels.length / cols), img = new Img(cols * (w + 2), rows * (h + 2), 150);
  panels.forEach((p, i) => img.blit(p, (i % cols) * (w + 2), Math.floor(i / cols) * (h + 2)));
  return img;
}
export function sheet(item, parts = item._parts) {
  return grid([view(item, parts, 0, 0), view(item, parts, 180, 0), view(item, parts, 35, 28), view(item, parts, -40, -18), view(item, parts, 90, 0), planView(item)], 3);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, out] = process.argv.slice(2);
  const pi = process.argv.indexOf('--parts');
  if (!file || !out) { console.error('usage: render.mjs <item.json> <out.png> [--parts parts.json]'); process.exit(2); }
  const parts = pi > 0 ? JSON.parse(fs.readFileSync(process.argv[pi + 1], 'utf8')) : null;
  fs.writeFileSync(out, sheet(JSON.parse(fs.readFileSync(file, 'utf8')), parts).png());
  console.log(out);
}
