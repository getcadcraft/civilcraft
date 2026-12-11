/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic slide-in electric range: smooth glass cooktop with four radiant zones, sloped front control panel, drop-down oven door
 * with window, storage drawer. Parts and formulas: docs/library-objects/families/appliances-residential--slide-in-range.md
 * y0 = front of the door handle, y1 = back, h = top of the rear vent trim. Own code, own numbers.
 */
import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const C = { steel: '#c4c9ce', door: '#d2d7db', trim: '#9aa1a8', side: '#4b4f54', back: '#7d848a', glass: '#1b1e22', window: '#2b3138', ring: '#80868d', mark: '#e8ecee', lit: '#6fd0e8', dark: '#111214', knob: '#d9dde0', cap: '#aeb4ba', foot: '#33363a' };

export const changelog = () => 'Detailed model of an electric slide-in range: glass cooktop with four radiant zones (one dual ring), hot-surface lights and a lipped steel edge, slotted rear vent trim, sloped front control panel with four knobs and a touch display, drop-down oven door with framed window and bar handle, storage drawer with grip lip, toe panel, side and rear panels, wiring cover and four leveling feet. New plan symbol with zones, knobs and the open door.';
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0: X0, x1: X1, y0: Y0, y1: Y1, z0: Z0 } = v;
  const W = X1 - X0, D = Y1 - Y0, H = Z0 + v.h, cx = (X0 + X1) / 2;
  const soft = level >= 2 ? 3 : 2;
  const zTop = H - 22;                       // cooktop glass surface (about counter height)
  const yF = Y0 + 48;                        // face of oven door and drawer
  const bx0 = X0 + 4, bx1 = X1 - 4;          // cabinet; the cooktop edge overlaps the counters by this much
  const yBack = Y1 - 16;                     // rear panel face
  const yVent = Y1 - 72;                     // front of the rear vent trim

  /* ---------------------------------------------------------------- feet, toe panel */
  const stem = mesh.part('leveling screws', C.trim), foot = mesh.part('leveling feet', C.foot);
  for (const x of [bx0 + 45, bx1 - 45]) for (const y of [yF + 60, yBack - 50]) {
    foot.cyl([x, y, Z0], [x, y, Z0 + 12], 22, 19, seg(12), 3, 1);
    stem.cyl([x, y, Z0 + 11], [x, y, Z0 + 41], 8, 8, seg(8));
  }
  mesh.part('toe panel', C.dark).rbox(bx0 + 8, yF + 34, Z0 + 16, bx1 - 8, yF + 46, Z0 + 46, 2, 1);

  /* ---------------------------------------------------------------- cabinet */
  const sides = mesh.part('side panels', C.side);
  for (const [a, b] of [[bx0, bx0 + 18], [bx1 - 18, bx1]]) sides.rbox(a, yF + 24, Z0 + 38, b, yBack, zTop - 9, 4, soft);
  mesh.part('inner body', C.dark).box(bx0 + 17, yF + 30, Z0 + 44, bx1 - 17, yBack - 6, zTop - 10);
  mesh.part('rear panel', C.back).rbox(bx0 + 16, yBack - 8, Z0 + 52, bx1 - 16, yBack, zTop - 12, 3, 1);
  const cover = mesh.part('rear service cover', C.trim);
  cover.rbox(cx - W * 0.3, yBack - 1, Z0 + v.h * 0.36, cx + W * 0.3, yBack + 4, Z0 + v.h * 0.78, 2, 1);
  const wiring = mesh.part('wiring cover', C.side);
  wiring.rbox(cx - 95, yBack - 1, Z0 + 90, cx + 95, yBack + 12, Z0 + 210, 5, 1);
  const screws = mesh.part('rear screws', C.dark);
  for (const x of [cx - W * 0.3 + 14, cx + W * 0.3 - 14]) for (const z of [Z0 + v.h * 0.36 + 14, Z0 + v.h * 0.78 - 14]) screws.cyl([x, yBack + 3, z], [x, yBack + 6, z], 5, 5, seg(8));
  for (const x of [cx - 76, cx + 76]) screws.cyl([x, yBack + 11, Z0 + 150], [x, yBack + 14, Z0 + 150], 5, 5, seg(8));

  /* ---------------------------------------------------------------- storage drawer */
  const fx0 = bx0 + 1, fx1 = bx1 - 1;
  const wz0 = Z0 + 44, wz1 = Z0 + 192;
  mesh.part('storage drawer front', C.door).rbox(fx0, yF, wz0, fx1, yF + 30, wz1, 7, soft);
  mesh.part('drawer grip recess', C.dark).box(fx0 + 8, yF + 8, wz1 - 2, fx1 - 8, yF + 28, wz1 + 7);
  mesh.part('drawer grip lip', C.steel).rbox(cx - W * 0.3, yF - 9, wz1 - 17, cx + W * 0.3, yF + 5, wz1 - 4, 5, soft);

  /* ---------------------------------------------------------------- oven door, window, handle */
  const dz0 = Z0 + 200, dz1 = zTop - 176;
  mesh.part('oven door', C.door).rbox(fx0, yF, dz0, fx1, yF + 40, dz1, 8, soft);
  const win = { x0: fx0 + W * 0.12, x1: fx1 - W * 0.12, z0: dz0 + 95, z1: dz1 - 105 };
  mesh.part('window glass', C.glass).rbox(win.x0 - 26, yF - 4, win.z0 - 26, win.x1 + 26, yF + 2, win.z1 + 26, 2.5, 1);
  mesh.part('window opening', C.window).rbox(win.x0, yF - 5, win.z0, win.x1, yF - 3, win.z1, 0.9, 1);
  mesh.part('window bezel', C.trim).frame([[24, yF - 2], [26, yF - 6], [31, yF - 6], [33, yF + 1], [24, yF + 1]], win);
  const hz = dz1 - 42, hy = Y0 + 15, hx0 = fx0 + 38, hx1 = fx1 - 38;
  mesh.part('door handle bar', C.steel).cyl([hx0, hy, hz], [hx1, hy, hz], 15, 15, seg(18), 5, seg(2));
  const post = mesh.part('handle brackets', C.trim);
  for (const x of [hx0 + 34, hx1 - 34]) {
    post.rbox(x - 11, hy, hz - 10, x + 11, yF + 2, hz + 10, 6, soft);
    post.rbox(x - 15, yF - 5, hz - 15, x + 15, yF + 1, hz + 15, 2.5, 1);
  }
  mesh.part('door vent gap', C.dark).box(fx0 + 10, yF + 14, dz1 - 2, fx1 - 10, yF + 36, dz1 + 12);

  /* ---------------------------------------------------------------- sloped control panel */
  const P0 = [Y0 + 24, dz1 + 10], P1 = [Y0 + 58, zTop - 8];   // (y, z) of the sloped face
  const L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), t = [(P1[0] - P0[0]) / L, (P1[1] - P0[1]) / L], n = [-t[1], t[0]];
  const at = (s, o = 0) => [P0[0] + t[0] * s + n[0] * o, P0[1] + t[1] * s + n[1] * o];   // s mm up the face, o mm out of it
  mesh.part('control panel', C.steel).extrude([[P0[0] + 5, P0[1] - 1], [yF + 44, P0[1] - 1], [yF + 44, P1[1]], [P1[0] + 4, P1[1]], at(L - 4), at(4)], 'x', bx0 - 1, bx1 + 1);
  const plate = (part, xa, xb, s0, s1, o0, o1) => part.extrude([at(s0, o0), at(s0, o1), at(s1, o1), at(s1, o0)], 'x', xa, xb);
  const mid = L / 2, dw = W * 0.17;
  plate(mesh.part('touch display glass', C.glass), cx - dw, cx + dw, mid - 40, mid + 40, -1, 2);
  plate(mesh.part('clock readout', C.lit), cx - 34, cx + 34, mid + 8, mid + 26, 1.5, 2.6);
  const keys = mesh.part('touch keys', C.mark);
  for (let i = 0; i < 6; i++) { const x = cx - dw + 18 + ((2 * dw - 36) * i) / 5; plate(keys, x - 9, x + 9, mid - 24, mid - 18, 1.5, 2.6); }
  const bez = mesh.part('knob bezels', C.trim), knob = mesh.part('control knobs', C.knob), grip = mesh.part('knob grips', C.cap), tick = mesh.part('knob markers', C.dark);
  const kx = [bx0 + W * 0.09, bx0 + W * 0.22, bx1 - W * 0.22, bx1 - W * 0.09];
  const p3 = (x, s, o) => [x, ...at(s, o)];
  for (const x of kx) {
    bez.cyl(p3(x, mid, -1), p3(x, mid, 5), 31, 29, seg(20), 1.5, 1);
    knob.cyl(p3(x, mid, 4), p3(x, mid, 23), 24, 22, seg(20), 4, seg(2));
    plate(grip, x - 6, x + 6, mid - 20, mid + 20, 21, 27);
    plate(tick, x - 1.8, x + 1.8, mid + 5, mid + 18, 26, 27.8);
    plate(tick, x - 2, x + 2, mid + 36, mid + 44, -0.5, 0.8);
  }

  /* ---------------------------------------------------------------- cooktop */
  const ty0 = P1[0] - 10, gy0 = ty0 + 16, gy1 = yVent - 4, gx0 = X0 + 16, gx1 = X1 - 16;
  const lip = mesh.part('cooktop edge trim', C.steel);
  lip.rbox(X0, ty0, zTop - 9, X1, gy0 + 3, zTop + 1.5, 4.5, soft);                         // front
  for (const [a, b] of [[X0, gx0 + 2], [gx1 - 2, X1]]) lip.rbox(a, gy0 - 2, zTop - 9, b, yVent + 2, zTop + 1.5, 4, soft);
  mesh.part('glass cooktop', C.glass).rbox(gx0, gy0, zTop - 10, gx1, gy1 + 4, zTop, 2, 1);

  const yf = gy0 + (gy1 - gy0) * 0.29, yr = gy0 + (gy1 - gy0) * 0.76, ex = W * 0.245;
  const zones = [
    { x: cx - ex, y: yf, r: 112, dual: true }, { x: cx - ex, y: yr, r: 78 },
    { x: cx + ex, y: yf, r: 94 }, { x: cx + ex, y: yr, r: 92 },
  ];
  const ring = mesh.part('radiant zone rings', C.ring);
  const annulus = (x, y, r, w) => {
    const ns = seg(36);
    const loop = (rr, z) => Array.from({ length: ns }, (_, i) => { const a = (2 * Math.PI * i) / ns; return [x + rr * Math.cos(a), y + rr * Math.sin(a), z]; });
    ring.loft([loop(r - w, zTop - 0.5), loop(r, zTop - 0.5), loop(r, zTop + 0.7), loop(r - w, zTop + 0.7)], { closeLoop: true });
  };
  const cross = mesh.part('zone center marks', C.ring);
  for (const z of zones) {
    annulus(z.x, z.y, z.r, 3.5);
    if (z.dual) annulus(z.x, z.y, z.r * 0.62, 2.5);
    cross.box(z.x - 10, z.y - 1.2, zTop - 0.5, z.x + 10, z.y + 1.2, zTop + 0.6);
    cross.box(z.x - 1.2, z.y - 10, zTop - 0.5, z.x + 1.2, z.y + 10, zTop + 0.6);
  }
  const hot = mesh.part('hot surface lights', '#b4483c');
  for (let i = 0; i < 4; i++) hot.cyl([cx - 33 + i * 22, gy0 + 24, zTop - 0.5], [cx - 33 + i * 22, gy0 + 24, zTop + 0.7], 5, 5, seg(10));

  /* ---------------------------------------------------------------- rear vent trim */
  const trim = mesh.part('rear vent trim', C.steel);
  trim.rbox(X0, yVent, zTop - 9, X1, Y1, zTop + 6, 4, soft);
  const vx0 = cx - W * 0.36, vx1 = cx + W * 0.36, vy0 = yVent + 18, vy1 = Y1 - 20;
  trim.rbox(X0, yVent + 4, zTop + 3, X1, vy0, H, 5, soft);
  trim.rbox(X0, vy1, zTop + 3, X1, Y1, H, 5, soft);
  for (const [a, b] of [[X0, vx0], [vx1, X1]]) trim.rbox(a, vy0 - 5, zTop + 3, b, vy1 + 5, H - 0.4, 4, soft);
  mesh.part('vent opening', C.dark).box(vx0 - 4, vy0 - 4, zTop + 5, vx1 + 4, vy1 + 4, zTop + 7);
  const slat = mesh.part('vent slats', C.trim), ns = Math.max(6, Math.round((vx1 - vx0) / 34));
  for (let i = 1; i < ns; i++) { const x = vx0 + ((vx1 - vx0) * i) / ns; slat.rbox(x - 6, vy0 - 3, zTop + 6, x + 6, vy1 + 3, H - 3, 2.5, 1); }

  /* ---------------------------------------------------------------- plan */
  plan.rect(X0, Y0, X1, Y1);
  plan.line(X0, ty0, X1, ty0);
  plan.line(X0, yVent, X1, yVent);
  plan.rrect(gx0, gy0, gx1, gy1, 6, 'EQUIP-DETAIL');
  for (const z of zones) {
    plan.circle(z.x, z.y, z.r, 'EQUIP-DETAIL');
    if (z.dual) plan.circle(z.x, z.y, z.r * 0.62, 'EQUIP-DETAIL');
    plan.line(z.x - 12, z.y, z.x + 12, z.y, 'EQUIP-DETAIL'); plan.line(z.x, z.y - 12, z.x, z.y + 12, 'EQUIP-DETAIL');
  }
  plan.rect(vx0, vy0, vx1, vy1, 'EQUIP-DETAIL');
  for (let i = 1; i < ns; i++) { const x = vx0 + ((vx1 - vx0) * i) / ns; plan.line(x, vy0, x, vy1, 'EQUIP-DETAIL'); }
  for (const x of kx) plan.rect(x - 24, at(mid, 27)[0], x + 24, ty0, 'EQUIP-DETAIL');
  plan.line(hx0, hy, hx1, hy, 'EQUIP-HIDDEN');
  plan.line(X0, yF, X1, yF, 'EQUIP-HIDDEN');
  const open = Math.round(dz1 - dz0);
  plan.rect(fx0, yF - open, fx1, yF, 'EQUIP-SWING');
  plan.line(hx0, yF - open + 42, hx1, yF - open + 42, 'EQUIP-SWING');

  const r1 = (a) => Math.round(a * 10) / 10;
  const clearances = [
    { name: 'oven door', x: r1(fx0), y: r1(yF - open), z: Z0, w: r1(fx1 - fx0), d: open, h: v.h },
    { name: 'service', x: X0, y: r1(Y0 - 914.4), z: Z0, w: r1(W), d: 914.4, h: 2032 },
  ];
  return finish(v, { mesh, plan, clearances, description: 'Slide-in electric range with the controls on the front: glass cooktop with four radiant zones, rear vent trim, drop-down oven door with window, and a storage drawer.' });
}
