/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render.js — Blueprint Racer's pictures, all drawn as vectors on any 2D canvas context (no DOM; bin/test-racer.mjs draws on a recording stand-in):
 *   drawFrame  the road ahead in perspective from behind the car (chase) or from the hood: road, kerbs, barriers, the start gantry,
 *              wireframe towers with lit windows and a skyline, the cars as hidden-line wireframe models, tail-light glow, the ghost of
 *              your best lap, and the heads-up display (speed dial, gear, laps, position, times, delta, minimap, lights)
 *   drawPlan   top-down over the REAL drawing (the caller hands it the drawing's own metres-to-screen function)
 * Two looks: 'neon' (a night scene, glowing lines) and 'blueprint' (white lines on blueprint blue).
 */
import { edges, BARRIER } from './track.js';
import { fmt } from './race.js';

const NEAR = 0.4, AHEAD = 78, BEHIND = 10;
export const THEMES = {
  neon: { sky0: '#04030c', sky1: '#1a0a3a', ground: '#03020a', road: '#06060f', edge: '#19f0ff', edgeSoft: 'rgba(25,240,255,0.25)', kerbA: '#ff2d8a', kerbB: '#19f0ff', dash: 'rgba(255,255,255,0.55)', grid: 'rgba(25,240,255,0.07)',
    barrier: 'rgba(255,45,138,0.8)', bFill: 'rgba(40,6,40,0.55)', bld: '#04040e', bldLine: 'rgba(25,240,255,0.55)', win: '#ffffff', skyline: '#0a0620', skyLine: '#19f0ff', ink: '#d6faff', dim: 'rgba(214,250,255,', accent: '#ff2d8a', panel: 'rgba(4,2,16,0.72)', carFill: '#0b0420', tail: 'rgba(255,40,40,', ghost: '#19f0ff' },
  blueprint: { sky0: '#041a3d', sky1: '#0d3a73', ground: '#072b5a', road: '#0f407f', edge: '#ffffff', edgeSoft: 'rgba(255,255,255,0.2)', kerbA: '#ff6b57', kerbB: '#ffffff', dash: 'rgba(255,255,255,0.7)', grid: 'rgba(166,227,255,0.12)',
    barrier: 'rgba(166,227,255,0.9)', bFill: 'rgba(8,40,90,0.6)', bld: '#08275a', bldLine: 'rgba(166,227,255,0.6)', win: '#cfe9ff', skyline: '#0a2f66', skyLine: '#a6e3ff', ink: '#e6f4ff', dim: 'rgba(166,227,255,', accent: '#ffcf4a', panel: 'rgba(4,22,52,0.7)', carFill: '#0a2a5c', tail: 'rgba(255,107,87,', ghost: '#a6e3ff' },
};
const hash = (n) => { let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b; x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x ^= x >>> 12; return ((x >>> 0) % 10000) / 10000; };
const wrapA = (a) => { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; };

/** The camera for a frame. mode 'chase' | 'cockpit' (the driver's eye, behind the helmet). */
export function makeCamera(race, mode, W, H) {
  const p = race.player, c = race.cam;
  let yaw, cx, cy, cz, hz;
  const pz = p.z || 0;
  if (mode === 'cockpit') { yaw = p.a; cx = p.x - Math.cos(p.a) * 0.55; cy = p.y - Math.sin(p.a) * 0.55; cz = pz + 1.18; hz = H * 0.44; }
  else { yaw = c.yaw; cx = p.x - Math.cos(yaw) * 7.2; cy = p.y - Math.sin(yaw) * 7.2; cz = pz + 2.7; hz = H * 0.40; }
  const fov = ((68 + Math.min(16, Math.abs(p.speed) * 0.28)) * Math.PI) / 180, F = W / 2 / Math.tan(fov / 2);
  const co = Math.cos(yaw), si = Math.sin(yaw);
  const cam = { yaw, cx, cy, cz, hz, F, W, H, fov, mode, gz: pz };
  cam.to = (x, y, z) => { const dx = x - cx, dy = y - cy; return [dx * si - dy * co, z - cz, dx * co + dy * si]; };   // right, up, depth
  cam.pt = (x, y, z) => { const q = cam.to(x, y, z); return q[2] < NEAR ? null : { x: W / 2 + (q[0] / q[2]) * F, y: hz - (q[1] / q[2]) * F, d: q[2] }; };
  return cam;
}

function clipNear(q) {
  const out = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
  }
  return out;
}
const scr = (cam, q) => ({ x: cam.W / 2 + (q[0] / q[2]) * cam.F, y: cam.hz - (q[1] / q[2]) * cam.F });

/** Fill and/or outline a polygon given in world points [x, y, z]. Returns the nearest depth, or 0 when nothing of it is in front. */
function poly3(ctx, cam, pts, fill, stroke, lw = 1) {
  const q = clipNear(pts.map((p) => cam.to(p[0], p[1], p[2])));
  if (q.length < 3) return 0;
  ctx.beginPath();
  let d = Infinity;
  q.forEach((v, i) => { const s = scr(cam, v); d = Math.min(d, v[2]); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); });
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  return d;
}
function line3(ctx, cam, a, b, stroke, lw = 1) {
  let p = cam.to(a[0], a[1], a[2]), q = cam.to(b[0], b[1], b[2]);
  if (p[2] < NEAR && q[2] < NEAR) return;
  if (p[2] < NEAR) { const t = (NEAR - p[2]) / (q[2] - p[2]); p = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, NEAR]; }
  else if (q[2] < NEAR) { const t = (NEAR - q[2]) / (p[2] - q[2]); q = [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t, NEAR]; }
  const s = scr(cam, p), e = scr(cam, q);
  ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke();
}

// ---- the cars as models ---------------------------------------------------------------------------------------------------------------

const box = (x0, x1, y0, y1, z0, z1) => ({ v: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], f: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] });
function cabin() {   // a wedge: the windshield and the rear window slope in
  const v = [[-1.35, -0.8, 0.6], [0.85, -0.8, 0.6], [0.85, 0.8, 0.6], [-1.35, 0.8, 0.6], [-0.95, -0.6, 1.12], [0.15, -0.6, 1.12], [0.15, 0.6, 1.12], [-0.95, 0.6, 1.12]];
  return { v, f: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] };
}
function hood() {    // the nose slopes down to the front
  const v = [[0.8, -0.92, 0.5], [2.15, -0.92, 0.5], [2.15, 0.92, 0.5], [0.8, 0.92, 0.5], [0.8, -0.9, 0.62], [2.15, -0.9, 0.38], [2.15, 0.9, 0.38], [0.8, 0.9, 0.62]];
  return { v, f: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] };
}
const wedge = (x0, x1, w0, w1, z0, h0, h1) => ({ v: [[x0, -w0, z0], [x1, -w1, z0], [x1, w1, z0], [x0, w0, z0], [x0, -w0, h0], [x1, -w1, h1], [x1, w1, h1], [x0, w0, h0]], f: [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] });
// an open-wheel racer, built from rounded lofts and round tyres (x forward, y left, z up)
const N8 = 8;
/** A rounded (chamfered) body lofted through sections {x, w, z0, z1}, centered on y = oy: a tub, a nose, a pod. */
function loft(secs, oy = 0) {
  const v = [], f = [];
  for (const [x, w, z0, z1] of secs) {
    const c = Math.min(w, (z1 - z0) / 2) * 0.55;
    for (const [y, z] of [[-w + c, z0], [w - c, z0], [w, z0 + c], [w, z1 - c], [w - c, z1], [-w + c, z1], [-w, z1 - c], [-w, z0 + c]]) v.push([x, y + oy, z]);
  }
  for (let k = 0; k < secs.length - 1; k++) for (let i = 0; i < N8; i++) f.push([k * N8 + i, k * N8 + (i + 1) % N8, (k + 1) * N8 + (i + 1) % N8, (k + 1) * N8 + i]);
  f.push([0, 1, 2, 3, 4, 5, 6, 7]); const L = (secs.length - 1) * N8; f.push([L, L + 1, L + 2, L + 3, L + 4, L + 5, L + 6, L + 7]);
  return { v, f };
}
/** A round tyre (a prism of n sides) whose axle runs along y, centered at x = 0, standing on z = 0. */
function tyre(r, hw, n = 16, yo = 0) {
  const v = [], f = [];
  for (const y of [-hw + yo, hw + yo]) for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; v.push([r * Math.cos(t), y, r + r * Math.sin(t)]); }
  for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + (i + 1) % n, n + i]);
  f.push([...Array(n).keys()]); f.push([...Array(n).keys()].map((i) => n + i));
  return { v, f };
}
const BODY = [
  loft([[-1.7, 0.26, 0.22, 0.62], [-1.0, 0.34, 0.2, 0.64], [0.1, 0.35, 0.2, 0.62], [0.9, 0.3, 0.2, 0.52], [1.7, 0.2, 0.2, 0.4], [2.5, 0.09, 0.2, 0.3]]),
  loft([[-0.9, 0.2, 0.2, 0.5], [-0.2, 0.3, 0.2, 0.56], [0.6, 0.26, 0.22, 0.5]], 0.64), loft([[-0.9, 0.2, 0.2, 0.5], [-0.2, 0.3, 0.2, 0.56], [0.6, 0.26, 0.22, 0.5]], -0.64),
  loft([[-1.0, 0.08, 0.6, 0.8], [-0.62, 0.15, 0.6, 0.96], [-0.2, 0.1, 0.6, 0.74]]),
  box(2.15, 2.5, -1.05, 1.05, 0.08, 0.14), box(2.1, 2.55, 1.0, 1.08, 0.08, 0.3), box(2.1, 2.55, -1.08, -1.0, 0.08, 0.3),
  box(-2.2, -1.8, -0.9, 0.9, 1.0, 1.06), box(-2.22, -1.78, 0.86, 0.94, 0.5, 1.12), box(-2.22, -1.78, -0.94, -0.86, 0.5, 1.12), box(-2.05, -1.95, -0.1, 0.1, 0.55, 1.0),
  loft([[-0.5, 0.11, 0.62, 0.78], [-0.3, 0.15, 0.62, 0.92], [-0.1, 0.12, 0.62, 0.82]]),   // the helmet
];
// wheels: x, y, front?, tyre half-width, radius
const WHEELS = [[1.45, 1.02, true, 0.2, 0.36], [1.45, -1.02, true, 0.2, 0.36], [-1.2, 1.02, false, 0.27, 0.4], [-1.2, -1.02, false, 0.27, 0.4]];

function carFaces(car, ghost) {
  const out = [], co = Math.cos(car.a), si = Math.sin(car.a);
  const cz0 = car.z || 0, W = (x, y, z) => [car.x + x * co - y * si, car.y + x * si + y * co, z + cz0];
  const shapes = BODY.map((b) => ({ v: b.v, f: b.f, c: car.color }));
  for (const [wx, wy, front, hwid, rad] of WHEELS) {
    const t = front ? car.steer || 0 : 0, c = Math.cos(t), s = Math.sin(t), out = Math.sign(wy);
    const place = (b) => b.v.map(([x, y, z]) => [wx + x * c - y * s, wy + x * s + y * c, z]);
    const tb = tyre(rad, hwid);
    shapes.push({ v: place(tb), f: tb.f, c: '#222', wheel: true });
    const hb = tyre(rad * 0.55, 0.03, 12, out * (hwid + 0.02)); const hv = hb.v.map(([x, y, z]) => [x, y, z + rad * 0.45]);   // the hub, on the outside face
    shapes.push({ v: place({ v: hv }), f: hb.f, c: '#ccc', wheel: true, hub: true });
  }
  for (const sh of shapes) {
    const wv = sh.v.map((p) => W(p[0], p[1], p[2]));
    const cen = wv.reduce((a, p) => [a[0] + p[0] / wv.length, a[1] + p[1] / wv.length, a[2] + p[2] / wv.length], [0, 0, 0]);
    for (const f of sh.f) {
      const pts = f.map((i) => wv[i]);
      const a = pts[0], b = pts[1], c = pts[2];
      let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const fc = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
      if (nx * (fc[0] - cen[0]) + ny * (fc[1] - cen[1]) + nz * (fc[2] - cen[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1;
      out.push({ pts, n: [nx / l, ny / l, nz / l], c: sh.c, wheel: !!sh.wheel, hub: !!sh.hub, fc });
    }
  }
  return out;
}

function drawCar(ctx, cam, T, car, opts = {}) {
  const faces = carFaces(car, opts.ghost), cx = cam.cx, cy = cam.cy, cz = cam.cz;
  const vis = faces.filter((f) => f.n[0] * (cx - f.fc[0]) + f.n[1] * (cy - f.fc[1]) + f.n[2] * (cz - f.fc[2]) > 0);
  vis.sort((a, b) => Math.hypot(b.fc[0] - cx, b.fc[1] - cy, b.fc[2] - cz) - Math.hypot(a.fc[0] - cx, a.fc[1] - cy, a.fc[2] - cz));
  const alpha = opts.ghost ? 0.45 : 1;
  ctx.globalAlpha = alpha;
  // the shadow
  const co = Math.cos(car.a), si = Math.sin(car.a);
  poly3(ctx, cam, [[-2.3, -1.1], [2.3, -1.1], [2.3, 1.1], [-2.3, 1.1]].map(([x, y]) => [car.x + x * co - y * si, car.y + x * si + y * co, (car.z || 0) + 0.02]), opts.ghost ? null : 'rgba(0,0,0,0.45)');
  for (const f of vis) {
    const shade = 0.55 + 0.45 * Math.max(0, f.n[2] * 0.6 + (f.n[0] * 0.3 + f.n[1] * 0.2));
    const stroke = opts.ghost ? T.ghost : f.hub ? 'rgba(255,255,255,0.8)' : f.wheel ? 'rgba(255,255,255,0.35)' : car.color;
    // a taillight band on the back face: it lights up on the brakes
    const back = f.n[0] * co + f.n[1] * si < -0.9 && f.fc[2] - (car.z || 0) > 0.5 && f.fc[2] - (car.z || 0) < 0.8 && Math.abs(f.n[2]) < 0.3 && f.pts.every((q) => Math.abs((q[0] - car.x) * si - (q[1] - car.y) * co) < 0.25);
    const fill = opts.ghost ? 'rgba(25,240,255,0.05)' : back ? (car.braking ? '#ff2020' : '#8a0f1f') : f.wheel ? '#05050a' : T.carFill;
    poly3(ctx, cam, f.pts, fill, stroke, opts.ghost ? 1 : 1.5);
    void shade;
  }
  ctx.globalAlpha = 1;
}

// ---- the world ------------------------------------------------------------------------------------------------------------------------

function building(ctx, cam, T, tr, i, side, seed) {
  const h = hash(i * 31 + side * 7 + seed), h2 = hash(i * 17 + side * 3 + seed), h3 = hash(i * 13 + side + seed);
  const off = tr.hw + BARRIER + 9 + h * 22, wd = 9 + h2 * 9, ln = 9 + h3 * 8, ht = 14 + h * h2 * 70 + 10;
  const c = Math.cos(tr.a[i]), s = Math.sin(tr.a[i]);
  const cx = tr.x[i] - s * side * off, cy = tr.y[i] + c * side * off;
  const P = (u, v, z) => [cx + c * u - s * v, cy + s * u + c * v, z + tr.z[i] - 2];
  const hu = ln / 2, hv = wd / 2;
  const corners = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]];
  // the faces whose outward normal faces the camera
  for (let k = 0; k < 4; k++) {
    const a = corners[k], b = corners[(k + 1) % 4];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = b[1] - a[1], ny = -(b[0] - a[0]);
    const wp = P(mx, my, 0), wn = [c * nx - s * ny, s * nx + c * ny];
    if (wn[0] * (cam.cx - wp[0]) + wn[1] * (cam.cy - wp[1]) <= 0) continue;
    const p0 = P(a[0], a[1], 0), p1 = P(b[0], b[1], 0), p2 = P(b[0], b[1], ht), p3 = P(a[0], a[1], ht);
    if (poly3(ctx, cam, [p0, p1, p2, p3], T.bld, T.bldLine, 1.2) === 0) continue;
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]), cols = Math.max(2, Math.round(w / 2.6)), rows = Math.max(3, Math.round(ht / 3.2));
    for (let r = 1; r < rows; r++) { const z = (ht * r) / rows; const q0 = P(a[0], a[1], z), q1 = P(b[0], b[1], z); line3(ctx, cam, q0, q1, T.bldLine, 0.6); }
    ctx.fillStyle = T.win;
    for (let cI = 0; cI < cols; cI++) for (let r = 0; r < rows - 1; r++) {
      if (hash(i * 977 + k * 131 + cI * 17 + r * 7 + seed) < 0.62) continue;
      const u0 = (cI + 0.2) / cols, u1 = (cI + 0.8) / cols, z0 = (ht * (r + 0.25)) / rows, z1 = (ht * (r + 0.75)) / rows;
      const L = (u, z) => P(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, z);
      poly3(ctx, cam, [L(u0, z0), L(u1, z0), L(u1, z1), L(u0, z1)], T.win);
    }
  }
}

/** A grandstand beside the start straight: rising rows with a crowd of lit dots, behind the barrier. */
function stand(ctx, cam, T, tr, i, sg, seed) {
  const a = tr.a[i], c = Math.cos(a), s = Math.sin(a), base = tr.hw + BARRIER + 2.5, ln = tr.ds * 2, rows = 6;
  const P = (u, lat, z) => [tr.x[i] + c * u - s * sg * lat, tr.y[i] + s * u + c * sg * lat, z + tr.z[i]];
  for (let r = 0; r < rows; r++) {
    const l0 = base + r * 2.2, l1 = l0 + 2.2, z0 = r * 1.3, z1 = z0 + 1.3;
    poly3(ctx, cam, [P(0, l0, z0), P(ln, l0, z0), P(ln, l0, z1), P(0, l0, z1)], T.bld, T.bldLine, 1);
    poly3(ctx, cam, [P(0, l0, z1), P(ln, l0, z1), P(ln, l1, z1), P(0, l1, z1)], T.bld, T.bldLine, 1);
    for (let k = 0; k < 8; k++) {
      const h = hash(i * 131 + r * 17 + k * 7 + seed);
      const q = cam.pt(...P(ln * (k + 0.5) / 8, l0 + 1.1, z1 + 0.5));
      if (!q || q.d > 160) continue;
      ctx.fillStyle = h < 0.33 ? '#ff2d8a' : h < 0.66 ? '#19f0ff' : '#ffffff'; ctx.globalAlpha = 0.85; ctx.fillRect(q.x, q.y, Math.max(1.5, 5 / q.d * cam.F / 40), Math.max(1.5, 5 / q.d * cam.F / 40)); ctx.globalAlpha = 1;
    }
  }
  poly3(ctx, cam, [P(0, base + rows * 2.2, 0), P(ln, base + rows * 2.2, 0), P(ln, base + rows * 2.2, rows * 1.3 + 3), P(0, base + rows * 2.2, rows * 1.3 + 3)], null, T.bldLine, 1);
}

function skyline(ctx, cam, T) {
  const W = cam.W, N = 120;
  ctx.fillStyle = T.skyline; ctx.strokeStyle = T.skyLine; ctx.lineWidth = 1.2;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2, rel = wrapA(th - cam.yaw);
    if (Math.abs(rel) > cam.fov * 0.75) continue;
    const x = W / 2 - Math.tan(rel) * cam.F, w = Math.max(3, cam.F * 0.03), h = (10 + hash(i * 5 + 3) * 70 + (i % 7 === 0 ? 60 : 0)) * (cam.H / 800);
    ctx.fillRect(x - w / 2, cam.hz - h, w, h); ctx.beginPath(); ctx.moveTo(x - w / 2, cam.hz); ctx.lineTo(x - w / 2, cam.hz - h); ctx.lineTo(x + w / 2, cam.hz - h); ctx.lineTo(x + w / 2, cam.hz); ctx.stroke();
  }
}

function world(ctx, cam, race, T) {
  const tr = race.track, p = race.player, W = cam.W, H = cam.H;
  const g = ctx.createLinearGradient(0, 0, 0, cam.hz); g.addColorStop(0, T.sky0); g.addColorStop(1, T.sky1);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, cam.hz + 1);
  ctx.fillStyle = T.ground; ctx.fillRect(0, cam.hz, W, H - cam.hz);
  skyline(ctx, cam, T);
  // the ground grid, for the sense of speed
  const gs = 24, gx0 = Math.floor((cam.cx - 240) / gs) * gs, gy0 = Math.floor((cam.cy - 240) / gs) * gs;
  for (let x = gx0; x < cam.cx + 240; x += gs) line3(ctx, cam, [x, cam.cy - 240, cam.gz - 0.1], [x, cam.cy + 240, cam.gz - 0.1], T.grid, 1);
  for (let y = gy0; y < cam.cy + 240; y += gs) line3(ctx, cam, [cam.cx - 240, y, cam.gz - 0.1], [cam.cx + 240, y, cam.gz - 0.1], T.grid, 1);
  const n = tr.n, i0 = p.idx < 0 ? 0 : p.idx, hw = tr.hw, bw = hw + BARRIER, u = H / 800;
  const E = (i, lat, z = 0) => { i = ((i % n) + n) % n; return [tr.x[i] - Math.sin(tr.a[i]) * lat, tr.y[i] + Math.cos(tr.a[i]) * lat, z + tr.z[i]]; };
  // towers first (far to near, both sides)
  for (let j = Math.min(AHEAD, 50); j >= -4; j -= 1) {
    const i = (((i0 + j) % n) + n) % n;
    const near0 = i < 34 || i > n - 34;   // the start straight has stands instead of towers
    if (near0) { if (i % 2 === 0) { stand(ctx, cam, T, tr, i, 1, race.seed); stand(ctx, cam, T, tr, i, -1, race.seed); } }
    else if (i % 4 === 0) { building(ctx, cam, T, tr, i, 1, race.seed); building(ctx, cam, T, tr, i, -1, race.seed); }
  }
  for (let j = AHEAD; j >= -BEHIND; j--) {
    const i = i0 + j, i1 = i + 1, fade = Math.max(0.2, 1 - Math.pow(Math.max(0, j) / AHEAD, 1.6));
    ctx.globalAlpha = fade;
    const bend = Math.abs(tr.k[((i % n) + n) % n]) > 0.004;
    poly3(ctx, cam, [E(i, hw), E(i1, hw), E(i1, -hw), E(i, -hw)], T.road);
    if (i % 4 < 2) poly3(ctx, cam, [E(i, 0.14), E(i1, 0.14), E(i1, -0.14), E(i, -0.14)], T.dash);
    for (const sg of [1, -1]) {
      if (bend || i % 2 === 0) poly3(ctx, cam, [E(i, sg * hw), E(i1, sg * hw), E(i1, sg * (hw + 1.1)), E(i, sg * (hw + 1.1))], i % 2 ? T.kerbA : T.kerbB);
      line3(ctx, cam, E(i, sg * hw), E(i1, sg * hw), T.edgeSoft, 5 * u);
      line3(ctx, cam, E(i, sg * hw), E(i1, sg * hw), T.edge, 1.8 * u);
      // the barrier: a wall with a top line, and posts
      poly3(ctx, cam, [E(i, sg * bw), E(i1, sg * bw), E(i1, sg * bw, 1.1), E(i, sg * bw, 1.1)], T.bFill, null);
      line3(ctx, cam, E(i, sg * bw, 1.1), E(i1, sg * bw, 1.1), T.barrier, 1.6 * u);
      line3(ctx, cam, E(i, sg * bw), E(i1, sg * bw), T.barrier, 1 * u);
      if (i % 2 === 0) line3(ctx, cam, E(i, sg * bw), E(i, sg * bw, 1.1), T.barrier, 1 * u);
    }
    // the start line: a checkered strip across the road, and a gantry over it
    if (((i % n) + n) % n === 0) {
      const cells = 12;
      for (let c = 0; c < cells; c++) for (let r = 0; r < 2; r++) {
        const l0 = hw - (2 * hw * c) / cells, l1 = hw - (2 * hw * (c + 1)) / cells, s0 = r * 0.5, s1 = (r + 1) * 0.5, a = tr.a[0];
        const base = (lat, ds) => [tr.x[0] - Math.sin(a) * lat + Math.cos(a) * ds, tr.y[0] + Math.cos(a) * lat + Math.sin(a) * ds, tr.z[0] + 0.03];
        poly3(ctx, cam, [base(l0, s0), base(l0, s1), base(l1, s1), base(l1, s0)], (c + r) % 2 ? '#ffffff' : '#101018');
      }
      for (const sg of [1, -1]) line3(ctx, cam, E(0, sg * (hw + 1.5)), E(0, sg * (hw + 1.5), 7), T.accent, 3 * u);
      line3(ctx, cam, E(0, hw + 1.5, 7), E(0, -(hw + 1.5), 7), T.accent, 4 * u);
      line3(ctx, cam, E(0, hw + 1.5, 6.2), E(0, -(hw + 1.5), 6.2), T.edge, 1.5 * u);
    }
    ctx.globalAlpha = 1;
  }
  // tail-light glow on the road behind the cars
  for (const c of race.cars) {
    if (Math.abs(c.speed) < 4) continue;
    const co = Math.cos(c.a), si = Math.sin(c.a), L = Math.min(14, 3 + Math.abs(c.speed) * 0.25);
    for (const sg of [-0.62, 0.62]) {
      const q = (x, y) => [c.x + x * co - y * si, c.y + x * si + y * co, (c.z || 0) + 0.04];
      poly3(ctx, cam, [q(-2.1, sg - 0.22), q(-2.1, sg + 0.22), q(-2.1 - L, sg + 0.1), q(-2.1 - L, sg - 0.1)], T.tail + (c.braking ? '0.55)' : '0.28)'), null);
    }
  }
  // the cars, far to near
  const list = race.cars.filter((c) => c !== p || cam.mode !== 'cockpit').slice();
  list.sort((a, b) => Math.hypot(b.x - cam.cx, b.y - cam.cy) - Math.hypot(a.x - cam.cx, a.y - cam.cy));
  if (race.ghost) drawCar(ctx, cam, T, { ...race.ghost, color: T.ghost, steer: 0, braking: false }, { ghost: true });
  for (const c of list) {
    const d = Math.hypot(c.x - cam.cx, c.y - cam.cy);
    if (d > 260) continue;
    drawCar(ctx, cam, T, c);
    if ((c.bot || c.remote) && d < 90) { const q = cam.pt(c.x, c.y, (c.z || 0) + 2.1); if (q) { ctx.font = `600 ${Math.max(10, 15 * u * (1 - d / 120))}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = c.color; ctx.fillText(c.name, q.x, q.y); } }
  }
}

// ---- the heads-up display -------------------------------------------------------------------------------------------------------------

function minimap(ctx, race, T, x, y, w, h) {
  const tr = race.track, sc = Math.min((w - 12) / tr.width, (h - 12) / tr.height), ox = x + (w - tr.width * sc) / 2, oy = y + (h + tr.height * sc) / 2;
  const P = (px, py) => [ox + px * sc, oy - py * sc];
  ctx.fillStyle = T.panel; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = T.edge; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i <= tr.n; i += 2) { const q = P(tr.x[i % tr.n], tr.y[i % tr.n]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
  ctx.closePath(); ctx.stroke();
  for (const c of race.cars) { const q = P(c.x, c.y); ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(q[0], q[1], c === race.player ? 5 : 3.5, 0, Math.PI * 2); ctx.fill(); }
}

function dial(ctx, T, cx, cy, r, kmh, max, rpm, gear, tr) {
  const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = T.dim + '0.25)'; ctx.lineWidth = r * 0.09; ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
  const f = Math.max(0, Math.min(1, kmh / max));
  ctx.strokeStyle = f > 0.85 ? T.accent : T.edge; ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + (a1 - a0) * f); ctx.stroke();
  ctx.lineCap = 'butt'; ctx.strokeStyle = T.dim + '0.6)'; ctx.lineWidth = 1.5;
  for (let v = 0; v <= max; v += 20) { const a = a0 + (a1 - a0) * (v / max), r0 = r * 0.84, r1 = r * (v % 100 === 0 ? 0.74 : 0.8); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke(); }
  // the revs, a short arc inside
  ctx.strokeStyle = T.accent; ctx.lineWidth = r * 0.04; ctx.beginPath(); ctx.arc(cx, cy, r * 0.66, a0, a0 + (a1 - a0) * Math.min(1, rpm)); ctx.stroke();
  ctx.fillStyle = T.ink; ctx.textAlign = 'center'; ctx.font = `700 ${r * 0.62}px ui-monospace, Menlo, monospace`; ctx.fillText(String(Math.round(Math.abs(kmh))), cx, cy + r * 0.2);
  ctx.font = `600 ${r * 0.18}px system-ui, sans-serif`; ctx.fillStyle = T.dim + '0.75)'; ctx.fillText(tr('hud.kmh'), cx, cy + r * 0.42);
  ctx.font = `700 ${r * 0.3}px system-ui, sans-serif`; ctx.fillStyle = T.accent; ctx.fillText(gear < 0 ? 'R' : String(gear), cx, cy - r * 0.45);
}
let tr = (k) => k;

function hud(ctx, race, T, view, W, H) {
  const u = H / 800, p = race.player, S = (n) => n * u;
  tr = view.t || ((k) => k);
  ctx.textBaseline = 'alphabetic';
  if (!view.cockpit) dial(ctx, T, S(120), H - S(120), S(92), Math.abs(p.speed) * 3.6, 300, p.rpm, p.gear, tr);
  // top left: lap and times
  ctx.fillStyle = T.panel; ctx.fillRect(S(14), S(14), S(250), S(124));
  ctx.textAlign = 'left'; ctx.fillStyle = T.ink; ctx.font = `700 ${S(22)}px system-ui, sans-serif`;
  const lap = Math.min(race.laps, Math.max(1, p.lapIdx + 1));
  ctx.fillText(tr('hud.lap', { n: lap, of: race.laps }), S(26), S(44));
  ctx.font = `600 ${S(15)}px ui-monospace, Menlo, monospace`;
  const cur = p.lapIdx >= 0 && !p.finished ? race.t - p.lapStart : p.lapIdx < 0 ? 0 : p.last || 0;
  ctx.fillStyle = T.dim + '0.7)'; ctx.fillText(tr('hud.time'), S(26), S(70)); ctx.fillStyle = T.ink; ctx.fillText(fmt(cur), S(110), S(70));
  ctx.fillStyle = T.dim + '0.7)'; ctx.fillText(tr('hud.last'), S(26), S(92)); ctx.fillStyle = T.ink; ctx.fillText(fmt(p.last), S(110), S(92));
  ctx.fillStyle = T.dim + '0.7)'; ctx.fillText(tr('hud.best'), S(26), S(114)); ctx.fillStyle = T.accent; ctx.fillText(fmt(p.best), S(110), S(114));
  if (p.delta !== null && p.delta !== undefined && race.t > 0) { ctx.font = `700 ${S(18)}px ui-monospace, Menlo, monospace`; ctx.fillStyle = p.delta <= 0 ? '#6fe0a0' : '#ff6b57'; ctx.fillText((p.delta > 0 ? '+' : '') + p.delta.toFixed(2), S(196), S(114)); }
  // position
  if (race.mode === 'race') { ctx.textAlign = 'center'; ctx.font = `800 ${S(40)}px system-ui, sans-serif`; ctx.fillStyle = T.ink; ctx.fillText(`${p.place}`, W / 2 - S(12), S(52)); ctx.font = `600 ${S(18)}px system-ui, sans-serif`; ctx.fillStyle = T.dim + '0.75)'; ctx.fillText(`/ ${race.cars.length}`, W / 2 + S(26), S(52)); }
  if (view.minimap) minimap(ctx, race, T, W - S(184), S(14), S(170), S(130));
  // standings under the minimap
  if (race.mode === 'race' && race.order) { ctx.textAlign = 'left'; ctx.font = `600 ${S(13)}px system-ui, sans-serif`; race.order.slice(0, 8).forEach((c, i) => { ctx.fillStyle = c === p ? T.accent : c.color; ctx.fillText(`${i + 1}  ${c === p ? tr('hud.you') : c.name}`, W - S(176), S(166 + i * 18)); }); }
  // the lights, the banners
  if (race.t < 0) {
    const n = Math.ceil(-race.t), cx = W / 2, cy = H * 0.3;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(cx + (i - 1) * S(56), cy, S(22), 0, Math.PI * 2); ctx.fillStyle = i < 4 - n ? '#ff2030' : 'rgba(80,20,30,0.6)'; ctx.fill(); ctx.strokeStyle = T.ink; ctx.lineWidth = S(2); ctx.stroke(); }
  } else if (race.t < 1.2) { ctx.textAlign = 'center'; ctx.font = `800 ${S(64)}px system-ui, sans-serif`; ctx.fillStyle = '#6fe0a0'; ctx.fillText(tr('hud.go'), W / 2, H * 0.3 + S(20)); }
  const msg = view.message || (race.wrongWay ? tr('hud.wrong') : '');
  if (msg) { ctx.textAlign = 'center'; ctx.font = `700 ${S(30)}px system-ui, sans-serif`; ctx.fillStyle = race.wrongWay && !view.message ? '#ff6b57' : T.ink; ctx.fillText(msg, W / 2, H * 0.22); }
  ctx.textAlign = 'center'; ctx.font = `600 ${S(12)}px system-ui, sans-serif`; ctx.fillStyle = T.dim + '0.55)'; ctx.fillText(tr('hud.keys'), W / 2, H - S(10));
  if (view.paused) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, H); }
}

/** The driver's seat: the nose and front wheels ahead, the dash with two screens, the wheel that turns with you, shift lights and the helmet. */
function cockpit(ctx, race, T, W, H) {
  const p = race.player, u = H / 800, cx = W / 2, steer = -(p.steer || 0) * 3.2, kmh = Math.abs(p.speed) * 3.6;
  tr = tr || ((k) => k);
  ctx.save();
  // the nose cone and front wing, running away from you to the horizon
  ctx.fillStyle = T.carFill; ctx.strokeStyle = p.color; ctx.lineWidth = 2 * u;
  ctx.beginPath(); ctx.moveTo(cx - W * 0.17, H); ctx.lineTo(cx - W * 0.045, H * 0.7); ctx.lineTo(cx + W * 0.045, H * 0.7); ctx.lineTo(cx + W * 0.17, H); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - W * 0.2, H * 0.715); ctx.lineTo(cx + W * 0.2, H * 0.715); ctx.lineTo(cx + W * 0.19, H * 0.735); ctx.lineTo(cx - W * 0.19, H * 0.735); ctx.closePath(); ctx.fill(); ctx.stroke();
  // the front wheels: round tyres seen from above, turning with the steering
  for (const sg of [-1, 1]) {
    const x = cx + sg * W * 0.3, y = H * 0.625, w = W * 0.075, h = H * 0.15, sk = (p.steer || 0) * 40 * u * sg;
    ctx.save(); ctx.translate(x + sk * 0.5, y + h / 2); ctx.rotate((p.steer || 0) * 0.5);
    ctx.fillStyle = '#05050a'; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2 * u;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.45); else ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1.2 * u; ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(-w * 0.42, k * h * 0.16); ctx.lineTo(w * 0.42, k * h * 0.16); ctx.stroke(); }
    ctx.restore();
  }
  // the cockpit rim, the dash and its two screens
  ctx.fillStyle = T.carFill; ctx.strokeStyle = p.color;
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H * 0.8); ctx.lineTo(W * 0.3, H * 0.76); ctx.lineTo(W * 0.7, H * 0.76); ctx.lineTo(W, H * 0.8); ctx.lineTo(W, H); ctx.closePath(); ctx.fill(); ctx.stroke();
  const screen = (x, y, w, h, lines) => {
    ctx.fillStyle = 'rgba(2,10,20,0.92)'; ctx.strokeStyle = T.edge; ctx.lineWidth = 2 * u; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    ctx.textAlign = 'center'; lines.forEach(([txt, size, color], i) => { ctx.font = `700 ${size * u}px ui-monospace, Menlo, monospace`; ctx.fillStyle = color; ctx.fillText(txt, x + w / 2, y + (22 + i * 34) * u + (size * u) / 3); });
  };
  const gear = p.gear < 0 ? 'R' : String(p.gear);
  screen(W * 0.06, H * 0.8, W * 0.17, H * 0.17, [[String(Math.round(kmh)), 40, T.ink], ['km/h', 14, T.edge], ['G' + gear, 24, T.accent]]);
  const lap = Math.min(race.laps, Math.max(1, p.lapIdx + 1)), dl = p.delta;
  screen(W * 0.77, H * 0.8, W * 0.17, H * 0.17, [[race.mode === 'race' ? `P${p.place}/${race.cars.length}` : `L${lap}/${race.laps}`, 30, T.ink], [fmt(p.lapIdx >= 0 && !p.finished ? race.t - p.lapStart : p.last), 16, T.edge], [dl === null || dl === undefined ? ' ' : (dl > 0 ? '+' : '') + dl.toFixed(2), 24, dl > 0 ? '#ff6b57' : '#6fe0a0']]);
  // the helmet, behind the wheel
  const hx = cx + (p.steer || 0) * -30 * u, hy = H * 1.0, hr = H * 0.16;
  ctx.fillStyle = '#10101c'; ctx.strokeStyle = p.color; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.ellipse(hx, hy, hr * 0.8, hr, 0, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = p.color; ctx.fillRect(hx - hr * 0.62, hy - hr * 0.6, hr * 1.24, hr * 0.16);
  // the wheel, with shift lights on top
  const wx = cx, wy = H * 0.925, ww = W * 0.17, wh = H * 0.1;
  ctx.translate(wx, wy); ctx.rotate(steer);
  ctx.fillStyle = '#0b0b14'; ctx.strokeStyle = T.ink; ctx.lineWidth = 4 * u;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-ww / 2, -wh / 2, ww, wh, 22 * u) : ctx.rect(-ww / 2, -wh / 2, ww, wh); ctx.fill(); ctx.stroke();
  ctx.lineWidth = 12 * u; ctx.beginPath(); ctx.moveTo(-ww / 2 - 6 * u, -wh * 0.5); ctx.lineTo(-ww / 2 - 6 * u, wh * 0.5); ctx.moveTo(ww / 2 + 6 * u, -wh * 0.5); ctx.lineTo(ww / 2 + 6 * u, wh * 0.5); ctx.stroke();
  for (let i = 0; i < 9; i++) { const on = p.rpm > 0.55 + i * 0.045; ctx.fillStyle = on ? (i < 3 ? '#6fe0a0' : i < 6 ? '#ff2d2d' : '#8ab4ff') : 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc((i - 4) * 14 * u, -wh / 2 + 9 * u, 4.5 * u, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = p.color; ctx.fillRect(-14 * u, -4 * u, 28 * u, 10 * u);
  ctx.rotate(-steer); ctx.translate(-wx, -wy);
  ctx.restore();
}

/** One frame in perspective. view = { t, theme, camera: 'cockpit'|'chase', minimap, message, paused }. */
export function drawFrame(ctx, race, view) {
  const W = view.width, H = view.height, T = THEMES[view.theme] || THEMES.neon;
  const cam = makeCamera(race, view.camera === 'chase' ? 'chase' : 'cockpit', W, H);
  ctx.save();
  world(ctx, cam, race, T);
  if (cam.mode === 'cockpit') cockpit(ctx, race, T, W, H);
  hud(ctx, race, T, { ...view, cockpit: cam.mode === 'cockpit' }, W, H);
  ctx.restore();
}

/**
 * The top-down view. toScreen(x, y) takes metres of the track and gives canvas pixels. view = { t, theme, width, height, paused, message, mini }.
 */
export function drawPlan(ctx, race, view, toScreen) {
  const T = THEMES[view.theme] || THEMES.neon, tr0 = race.track, u = view.height / 800;
  tr = view.t || ((k) => k);
  const o = toScreen(0, 0), one = toScreen(1, 0), ppm = Math.hypot(one.x - o.x, one.y - o.y) || 1;
  ctx.save(); ctx.clearRect(0, 0, view.width, view.height);
  const ring = (arr) => { ctx.beginPath(); arr.forEach((p, i) => { const q = toScreen(p.x, p.y); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); };
  const e = edges(tr0), b = edges(tr0, BARRIER);
  // the road: a band between the two edges
  ctx.beginPath();
  for (const arr of [e.left, e.right.slice().reverse()]) arr.forEach((p, i) => { const q = toScreen(p.x, p.y); if (i === 0 && arr === e.left) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y); });
  ctx.closePath(); ctx.fillStyle = 'rgba(6,6,20,0.78)'; ctx.fill('evenodd');
  ctx.lineWidth = Math.max(1.5, ppm * 0.4); ctx.strokeStyle = T.edge; ring(e.left); ctx.stroke(); ring(e.right); ctx.stroke();
  ctx.lineWidth = 1; ctx.strokeStyle = T.barrier; ring(b.left); ctx.stroke(); ring(b.right); ctx.stroke();
  // the start line
  const a = toScreen(e.left[0].x, e.left[0].y), c = toScreen(e.right[0].x, e.right[0].y);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, ppm * 1.2); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
  // the line you have driven, in the colour of your speed
  const lg = race.log.paths[race.player.id] || [];
  ctx.lineWidth = Math.max(1.5, ppm * 0.35);
  for (let i = Math.max(1, lg.length - 400); i < lg.length; i++) { const f = Math.min(1, lg[i].v / 45), p0 = toScreen(lg[i - 1].x, lg[i - 1].y), p1 = toScreen(lg[i].x, lg[i].y); ctx.strokeStyle = `hsl(${Math.round(f * 120)} 90% 55%)`; ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke(); }
  const carRect = (car, color, alpha = 1) => {
    const co = Math.cos(car.a), si = Math.sin(car.a), pts = [[-2.15, -0.92], [2.15, -0.92], [2.15, 0.92], [-2.15, 0.92]].map(([x, y]) => toScreen(car.x + x * co - y * si, car.y + x * si + y * co));
    ctx.globalAlpha = alpha; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
  };
  if (race.ghost) carRect({ ...race.ghost }, T.ghost, 0.45);
  for (const car of race.cars) { carRect(car, car.color); if (car.bot || car.remote) { const q = toScreen(car.x, car.y); ctx.font = `600 ${Math.max(10, 12 * u)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = car.color; ctx.fillText(car.name, q.x, q.y - ppm * 3); } }
  hud(ctx, race, T, { ...view, minimap: false }, view.width, view.height);
  ctx.restore();
}
