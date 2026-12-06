/* SPDX-License-Identifier: Apache-2.0 */
/**
 * refpic.js: reference pictures on a plane to draw over (0.13 ORS4.40, session model-13). Canonical copy in lib/refpic/;
 * tools/refpic/sync.mjs copies it byte for byte next to each app's other files. DOM-free, no dependencies, plain 64-bit numbers
 * (rule: numerical accuracy). The app draws the picture (a textured plane) and keeps the list in the file; nothing here touches either.
 *
 * A picture is  { id, name, data (a data: URL of a png, jpeg or webp), iw, ih (its pixels), plane { o, x, y, n } (an orthonormal frame
 * in the model's units: o a point of the plane, x and y in it, n square to it), cx, cy (the picture's centre in the plane's x, y),
 * width (the picture's width in model units: its height follows from the pixels), angle (degrees, counter-clockwise seen from n),
 * flipH, flipV, opacity (0.05 to 1), locked, hidden }.
 *
 *   planeFrame(origin, normal, xHint?)      -> { o, x, y, n } orthonormal and right-handed (x cross y = n). Without a hint: a floor or ceiling gets x = the red
 *                                            axis; any other plane gets y as near up as it allows and x to the right of someone facing it (on the n side)
 *   newPic({ id, name, data, iw, ih, plane, width?, center? })
 *   heightOf(p)                              width * ih / iw
 *   picToWorld(p, px, py) / worldToPic(p, w) a pixel of the picture <-> a point of space (worldToPic projects onto the plane first)
 *   corners(p)                               the four corners in space: top-left, top-right, bottom-right, bottom-left of the unflipped picture
 *   moveBy(p, from, to)                      the picture moves by the plane part of (to - from)
 *   turnBy(p, deg) / flip(p, 'h' | 'v') / setOpacity(p, x) / setWidth(p, w)   (setWidth scales about the picture's centre)
 *   scaleBy2(p, A, B, real)                  the picture scaled about A so that the distance A to B (both points of space, on the picture) becomes `real`
 *   homography(from4, to4)                   -> 3x3 (row-major, 9 numbers) taking the four points `from` to the four points `to`
 *   rectify(img, corners4, realW, realH, { maxPx })   a photo taken at a slant straightened: img { w, h, data RGBA }, corners4 = the four
 *                                            clicked corners (top-left, top-right, bottom-right, bottom-left, in pixels) of something that is
 *                                            realW x realH in reality -> { w, h, data, width: realW, height: realH } (outside the photo: transparent)
 *   cleanPics(raw)                           a file's list (untrusted) -> { pics, dropped: [{ id, why }] }
 *
 * Errors are thrown as { code, vars } with a key of the app's words (refpic.err.*).
 */
export const MAX_PICS = 24;
export const MAX_PIC_BYTES = 3 * 1024 * 1024;       // one picture's data URL
export const MAX_TOTAL_BYTES = 7 * 1024 * 1024;     // all of them: the file's add-on data stops at 8 MB
export const MAX_SIDE = 8192;
const DATA_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const err = (code, vars = {}) => Object.assign(new Error(code), { code, vars });
const fin = (...v) => v.every((x) => Number.isFinite(x));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a); if (!(l > 0)) throw err('refpic.err.plane'); return mul(a, 1 / l); };
const arr3 = (a) => Array.isArray(a) && a.length === 3 && fin(...a);

export function planeFrame(origin, normal, xHint = null) {
  if (!arr3(origin) || !arr3(normal)) throw err('refpic.err.plane');
  const n = unit(normal);
  const hint = xHint && arr3(xHint) ? xHint : null;
  if (!hint && Math.abs(n[2]) < 0.999999) {
    // a wall or a slanted plane: y is as near "up" as the plane allows, x runs to the right of someone facing the front (the n side)
    const y = unit(sub([0, 0, 1], mul(n, n[2])));
    return { o: origin.slice(), x: cross(y, n), y, n };
  }
  const h = hint || [1, 0, 0];   // a floor or ceiling (or a given x): x as near the hint (the red axis) as the plane allows
  let x = sub(h, mul(n, dot(h, n)));
  if (!(len(x) > 1e-12)) { const alt = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; x = sub(alt, mul(n, dot(alt, n))); }
  x = unit(x);
  return { o: origin.slice(), x, y: cross(n, x), n };
}

export function newPic({ id, name = '', data, iw, ih, plane, width = null, center = [0, 0] }) {
  if (!Number.isInteger(iw) || !Number.isInteger(ih) || iw < 1 || ih < 1 || iw > MAX_SIDE || ih > MAX_SIDE) throw err('refpic.err.size', { max: MAX_SIDE });
  return { id, name, data, iw, ih, plane, cx: center[0], cy: center[1], width: width ?? 1, angle: 0, flipH: false, flipV: false, opacity: 0.6, locked: false, hidden: false };
}
export const heightOf = (p) => (p.width * p.ih) / p.iw;

export function picToWorld(p, px, py) {
  let sx = px / p.iw - 0.5, sy = 0.5 - py / p.ih;
  if (p.flipH) sx = -sx;
  if (p.flipV) sy = -sy;
  const lx = sx * p.width, ly = sy * heightOf(p), a = (p.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const u = p.cx + lx * c - ly * s, v = p.cy + lx * s + ly * c;
  return add(add(p.plane.o, mul(p.plane.x, u)), mul(p.plane.y, v));
}
export function worldToPic(p, w) {
  const d = sub(w, p.plane.o), u = dot(d, p.plane.x) - p.cx, v = dot(d, p.plane.y) - p.cy;
  const a = (-p.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const lx = u * c - v * s, ly = u * s + v * c;
  let sx = lx / p.width, sy = ly / heightOf(p);
  if (p.flipH) sx = -sx;
  if (p.flipV) sy = -sy;
  return [(sx + 0.5) * p.iw, (0.5 - sy) * p.ih];
}
export const corners = (p) => [[0, 0], [p.iw, 0], [p.iw, p.ih], [0, p.ih]].map(([x, y]) => picToWorld(p, x, y));

export function moveBy(p, from, to) {
  const d = sub(to, from);
  return { ...p, cx: p.cx + dot(d, p.plane.x), cy: p.cy + dot(d, p.plane.y) };
}
export const turnBy = (p, deg) => { if (!fin(deg)) throw err('refpic.err.number'); const a = (((p.angle + deg) % 360) + 360) % 360; return { ...p, angle: a > 180 ? a - 360 : a }; };
export const flip = (p, axis) => (axis === 'v' ? { ...p, flipV: !p.flipV } : { ...p, flipH: !p.flipH });
export const setOpacity = (p, x) => ({ ...p, opacity: Math.max(0.05, Math.min(1, fin(x) ? x : p.opacity)) });
export function setWidth(p, w) { if (!(w > 0) || !fin(w)) throw err('refpic.err.number'); return { ...p, width: w }; }

export function scaleBy2(p, A, B, real) {
  if (!(real > 0) || !fin(real)) throw err('refpic.err.distance');
  const a = sub(A, p.plane.o), b = sub(B, p.plane.o);
  const au = dot(a, p.plane.x), av = dot(a, p.plane.y), bu = dot(b, p.plane.x), bv = dot(b, p.plane.y);
  const d = Math.hypot(bu - au, bv - av);
  if (!(d > 1e-12)) throw err('refpic.err.same_point');
  const k = real / d;
  return { pic: { ...p, width: p.width * k, cx: au + (p.cx - au) * k, cy: av + (p.cy - av) * k }, factor: k };
}

/** Solve the 8 unknowns of the projective map taking from[i] to to[i] (Gaussian elimination with partial pivoting). */
export function homography(from, to) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i], [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let m = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    if (Math.abs(A[m][c]) < 1e-12) throw err('refpic.err.quad');
    [A[c], A[m]] = [A[m], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...Array.from({ length: 8 }, (_, i) => A[i][8] / A[i][i]), 1];
}
export const applyH = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };

/** A convex quadrilateral with some area, corners in order (either way round). */
function checkQuad(q) {
  let sign = 0, area = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) throw err('refpic.err.quad');
    if (sign && Math.sign(z) !== sign) throw err('refpic.err.quad');
    sign = Math.sign(z);
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (Math.abs(area) / 2 < 4) throw err('refpic.err.quad');
}

export function rectify(img, q, realW, realH, { maxPx = 2048 } = {}) {
  if (!(realW > 0 && realH > 0) || !fin(realW, realH)) throw err('refpic.err.distance');
  if (!Array.isArray(q) || q.length !== 4 || !q.every((p) => Array.isArray(p) && fin(p[0], p[1]))) throw err('refpic.err.quad');
  checkQuad(q);
  const scale = maxPx / Math.max(realW, realH);   // pixels per unit: the longer side gets maxPx
  const w = Math.max(1, Math.round(realW * scale)), h = Math.max(1, Math.round(realH * scale));
  const H = homography([[0, 0], [w, 0], [w, h], [0, h]], q);   // output pixel -> photo pixel
  const out = new Uint8ClampedArray(w * h * 4), src = img.data, sw = img.w, sh = img.h;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [x, y] = applyH(H, i + 0.5, j + 0.5), o = (j * w + i) * 4;
    const fx = x - 0.5, fy = y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy);
    if (x < 0 || y < 0 || x > sw || y > sh) { out[o + 3] = 0; continue; }
    const tx = fx - x0, ty = fy - y0;
    const px = (xx, yy) => { const cx = Math.max(0, Math.min(sw - 1, xx)), cy = Math.max(0, Math.min(sh - 1, yy)); return (cy * sw + cx) * 4; };
    const p00 = px(x0, y0), p10 = px(x0 + 1, y0), p01 = px(x0, y0 + 1), p11 = px(x0 + 1, y0 + 1);
    for (let c = 0; c < 4; c++) out[o + c] = src[p00 + c] * (1 - tx) * (1 - ty) + src[p10 + c] * tx * (1 - ty) + src[p01 + c] * (1 - tx) * ty + src[p11 + c] * tx * ty;
  }
  return { w, h, data: out, width: realW, height: realH };
}

/** A file's pictures (untrusted): what is not a well-formed picture is left out and listed. */
export function cleanPics(raw) {
  const pics = [], dropped = [];
  if (!Array.isArray(raw)) return { pics, dropped };
  let total = 0;
  for (const r of raw) {
    const id = r && typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(r.id) ? r.id : null;
    const why = (w) => dropped.push({ id: id || '?', why: w });
    if (!r || typeof r !== 'object' || !id) { why('shape'); continue; }
    if (pics.length >= MAX_PICS) { why('count'); continue; }
    if (typeof r.data !== 'string' || !DATA_RE.test(r.data)) { why('data'); continue; }
    if (r.data.length > MAX_PIC_BYTES || total + r.data.length > MAX_TOTAL_BYTES) { why('size'); continue; }
    if (!Number.isInteger(r.iw) || !Number.isInteger(r.ih) || r.iw < 1 || r.ih < 1 || r.iw > MAX_SIDE || r.ih > MAX_SIDE) { why('pixels'); continue; }
    const pl = r.plane;
    if (!pl || !arr3(pl.o) || !arr3(pl.n) || !arr3(pl.x)) { why('plane'); continue; }
    let plane;
    try { plane = planeFrame(pl.o, pl.n, pl.x); } catch { why('plane'); continue; }
    if (!fin(r.cx, r.cy, r.width, r.angle) || !(r.width > 0) || r.width > 1e7) { why('numbers'); continue; }
    total += r.data.length;
    pics.push({ id, name: typeof r.name === 'string' ? r.name.slice(0, 80) : '', data: r.data, iw: r.iw, ih: r.ih, plane, cx: r.cx, cy: r.cy, width: r.width, angle: r.angle, flipH: r.flipH === true, flipV: r.flipV === true, opacity: Math.max(0.05, Math.min(1, fin(r.opacity) ? r.opacity : 0.6)), locked: r.locked === true, hidden: r.hidden === true });
  }
  return { pics, dropped };
}
