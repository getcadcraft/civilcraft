/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Generic inline exhaust fan: a square-cased, direct-drive, backward-inclined centrifugal inline fan.
 * Air runs along +Y: inlet duct flange at the front (-Y), discharge flange at the back. Parts list: docs/library-objects/families.
 */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

export const changelog = () => 'Detailed model: hollow sheet-metal casing with corner seams and top ribs, inlet and discharge duct flanges with bolt holes, inlet cone, backward-curved centrifugal wheel, ribbed direct-drive motor on its support rails, side and bottom access panels with fasteners, wiring box with cover and conduit gland, four hanger brackets, rating plate and airflow arrows. New plan symbol.';
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { w, d, h, z0 } = v, cx = (v.x0 + v.x1) / 2;
  const xa = cx - w / 2, xb = cx + w / 2, yb = v.y1, ya = yb - d, zb = z0 + h, cz = z0 + h / 2;
  const side = h * 0.085, lip = side;                             // casing set back evenly from the flange edge
  const X0 = xa + side, X1 = xb - side, Z0 = z0 + lip, Z1 = zb - lip, t = 3;
  const fl = side + 3, ft = d * 0.03;                            // flange face (laps the casing walls) and depth
  const Y0 = ya + ft * 0.8, Y1 = yb - ft * 0.8;                  // casing ends
  const H = Z1 - Z0 - 2 * t;

  const casing = mesh.part('casing', '#b9c1c8');
  const seam = mesh.part('corner seams and ribs', '#a3acb4');
  const flange = mesh.part('duct flanges', '#8f9aa3');
  const dark = mesh.part('holes and slots', '#23272b');
  const screw = mesh.part('fasteners', '#d9dde0');
  const panel = mesh.part('access panels', '#c9d0d6');
  const cone = mesh.part('inlet cone', '#9aa4ad');
  const wheel = mesh.part('wheel shroud and back plate', '#6f7b85');
  const blade = mesh.part('wheel blades', '#c3c9ce');
  const motor = mesh.part('motor', '#2f4a66');
  const rail = mesh.part('motor supports', '#7d8790');
  const jbox = mesh.part('wiring box', '#5d666e');
  const jlid = mesh.part('wiring box cover', '#767f87');
  const gland = mesh.part('conduit gland', '#2b2f33');
  const hang = mesh.part('hanger brackets', '#5f6a73');
  const plate = mesh.part('rating plate', '#eef0f2');
  const arrow = mesh.part('airflow arrows', '#c8372d');

  /* ---- casing: four walls (hollow) */
  casing.rbox(X0, Y0, Z0, X1, Y1, Z0 + t, 1.2, 1).rbox(X0, Y0, Z1 - t, X1, Y1, Z1, 1.2, 1);
  casing.rbox(X0, Y0, Z0 + t, X0 + t, Y1, Z1 - t, 1.2, 1).rbox(X1 - t, Y0, Z0 + t, X1, Y1, Z1 - t, 1.2, 1);
  const c = h * 0.04;
  for (const x of [X0 - 1.5, X1 - c + 1.5]) for (const z of [Z0 - 1.5, Z1 - c + 1.5]) seam.rbox(x, Y0 + 1, z, x + c, Y1 - 1, z + c, 3, seg(2, 1));
  for (const k of [0.36, 0.64]) seam.rbox(X0 + c * 1.6, Y0 + d * k - 7, Z1 - 1, X1 - c * 1.6, Y0 + d * k + 7, Z1 + 4, 4, seg(2, 1));

  /* ---- duct flanges: folded angle frame, bolt holes at corners and mid sides */
  for (const [face, dir] of [[ya + 1.2, 1], [yb - 1.2, -1]]) {
    const o = { x0: xa + fl, x1: xb - fl, z0: z0 + fl, z1: zb - fl }, back = face + dir * ft;
    flange.frame([[fl - 1.5, face], [fl, face + dir * 1.5], [fl, face + dir * 4], [fl * 0.45, face + dir * 4], [fl * 0.45, back], [1, back], [1, face + dir * 1.5], [2.5, face]], o);
    const m = fl * 0.5, xs = [xa + m, cx, xb - m], zs = [z0 + m, cz, zb - m];
    for (const x of xs) for (const z of zs) {
      if (x === cx && z === cz) continue;
      dark.cyl([x, face + dir * 0.5, z], [x, face - dir * 1.2, z], fl * 0.17, fl * 0.17, seg(10, 6));
    }
  }

  /* ---- rings about the airflow axis (y) */
  const circ = (y, r, n) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [cx + r * Math.cos(a), y, cz + r * Math.sin(a)]; });
  const ring = (part, prof, n) => part.loft(prof.map(([y, r]) => circ(y, r, n)), { closeLoop: true });
  const Rw = H * 0.41, Re = H * 0.32, N = seg(28, 12);

  /* inlet panel: square plate with a round opening (outer loop sampled at the same angles as the circle) */
  const square = (y) => Array.from({ length: N }, (_, i) => {
    const a = (2 * Math.PI * i) / N, ux = Math.cos(a), uz = Math.sin(a);
    const k = Math.min((X1 - X0 - 2 * t) / 2 / Math.abs(ux || 1e-9), H / 2 / Math.abs(uz || 1e-9));
    return [cx + ux * k, y, cz + uz * k];
  });
  // the exact corners: move the nearest sample onto each corner
  const cornered = (y) => {
    const L = square(y), hw = (X1 - X0 - 2 * t) / 2 + 0.5, hz = H / 2 + 0.5;
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const a = (Math.atan2(sz * hz, sx * hw) + 2 * Math.PI) % (2 * Math.PI), i = Math.round((a / (2 * Math.PI)) * N) % N;
      L[i] = [cx + sx * hw, y, cz + sz * hz];
    }
    return L;
  };
  const yp = Y0 + 2;
  casing.loft([cornered(yp), cornered(yp + t), circ(yp + t, Re + 8, N), circ(yp, Re + 8, N)], { closeLoop: true });

  /* inlet venturi cone */
  const yw = ya + d * 0.17, yw1 = ya + d * 0.40;
  ring(cone, [[yp - 1.5, Re + 14], [yp + 1, Re + 4], [yp + d * 0.035, Re - 8], [yw + 6, Re - 15], [yw + 6, Re - 12], [yp + d * 0.035, Re - 4], [yp + t + 1, Re + 9], [yp + t + 1, Re + 14]], N);

  /* wheel: front shroud, back plate, backward-curved blades, hub */
  ring(wheel, [[yw, Re - 10], [yw + 4, Re - 10], [yw + d * 0.04, Rw], [yw + d * 0.04 - 4, Rw]], N);
  wheel.loft([circ(yw1 - 5, Rw - 1.5, N), circ(yw1 - 3.5, Rw, N), circ(yw1, Rw, N)]);
  const nb = level >= 2 ? 11 : 9, steps = seg(6, 3), bt = Math.max(2.5, Rw * 0.025);
  for (let k = 0; k < nb; k++) {
    const a0 = (2 * Math.PI * k) / nb, one = [], two = [];
    for (let s = 0; s <= steps; s++) {
      const u = s / steps, r = Rw * (0.5 + 0.47 * u), a = a0 + 0.85 * u - 0.2 * u * u;
      const px = cx + r * Math.cos(a), pz = cz + r * Math.sin(a), nx = -Math.sin(a), nz = Math.cos(a);
      one.push([px + nx * bt / 2, pz + nz * bt / 2]); two.push([px - nx * bt / 2, pz - nz * bt / 2]);
    }
    blade.extrude([...one, ...two.reverse()], 'y', yw + d * 0.022, yw1 - 3);
  }
  wheel.cyl([cx, yw1 - d * 0.09, cz], [cx, yw1 - 3, cz], Rw * 0.2, Rw * 0.24, seg(18, 8), 5);
  screw.cyl([cx, yw1 - d * 0.09 - 7, cz], [cx, yw1 - d * 0.09 + 1, cz], Rw * 0.07, Rw * 0.07, 6);

  /* direct-drive motor on two rails */
  const rm = H * 0.2, m0 = ya + d * 0.50, m1 = ya + d * 0.78;
  motor.cyl([cx, yw1 - 1, cz], [cx, m0 + 4, cz], rm * 0.14, rm * 0.14, seg(10, 6));
  motor.cyl([cx, m0, cz], [cx, m0 + d * 0.045, cz], rm * 0.92, rm * 0.92, seg(20, 8), 7);
  motor.cyl([cx, m0 + d * 0.04, cz], [cx, m1 - d * 0.04, cz], rm * 0.88, rm * 0.88, seg(20, 8));
  motor.cyl([cx, m1 - d * 0.045, cz], [cx, m1, cz], rm * 0.92, rm * 0.92, seg(20, 8), 9);
  const fins = level >= 2 ? 24 : 18;
  for (let k = 0; k < fins; k++) {
    const a = (2 * Math.PI * (k + 0.5)) / fins, ux = Math.cos(a), uz = Math.sin(a), nx = -uz * 1.6, nz = ux * 1.6;
    const p = (r, s) => [cx + ux * r + nx * s, cz + uz * r + nz * s];
    motor.extrude([p(rm * 0.86, -1), p(rm, -1), p(rm, 1), p(rm * 0.86, 1)], 'y', m0 + d * 0.05, m1 - d * 0.05);
  }
  const ym = (m0 + m1) / 2;
  for (const s of [-1, 1]) {
    const z = cz + s * rm * 0.55;
    for (const [a, b] of [[X0 + t - 1, cx - rm * 0.7], [cx + rm * 0.7, X1 - t + 1]]) rail.rbox(a, ym - d * 0.055, z - 4, b, ym + d * 0.055, z + 4, 2, 1);
    for (const x of [X0 + t - 1, X1 - t - 11]) rail.rbox(x, ym - d * 0.055, z - 16, x + 12, ym + d * 0.055, z + 16, 2, 1);
  }

  /* ---- access panels: left side (-X) and bottom, with quarter-turn fasteners */
  const pa = Y0 + d * 0.13, pb = Y1 - d * 0.13, za = Z0 + h * 0.12, zc = Z1 - h * 0.12;
  panel.rbox(X0 - 4, pa, za, X0 + 1, pb, zc, 2.4, seg(2, 1));
  panel.rbox(X0 - 6, pa + 22, za + 22, X0 - 3, pb - 22, zc - 22, 1.4, 1);
  const knob = (p, n, r) => {
    screw.cyl(p, p.map((q, i) => q + n[i] * 4), r, r * 0.85, seg(10, 6), 1.2, 1);
    const e = p.map((q, i) => q + n[i] * 4), s = n[0] ? [0, r * 0.7, 1] : [r * 0.7, 1, 0];
    dark.box(e[0] - (n[0] ? 0.8 : s[0]), e[1] - s[1], e[2] - (n[2] ? 0.8 : s[2]), e[0] + (n[0] ? 0.8 : s[0]), e[1] + s[1], e[2] + (n[2] ? 0.8 : s[2]));
  };
  for (const y of [pa + 11, pb - 11]) for (const z of [za + 11, zc - 11]) knob([X0 - 3.5, y, z], [-1, 0, 0], 7);
  const bx = (X1 - X0) * 0.16;
  panel.rbox(X0 + bx, pa, Z0 - 4, X1 - bx, pb, Z0 + 1, 2.4, seg(2, 1));
  for (const x of [X0 + bx + 12, X1 - bx - 12]) for (const y of [pa + 12, pb - 12]) knob([x, y, Z0 - 3.5], [0, 0, -1], 7);

  /* ---- wiring box on the right side, reaching the flange width */
  const ja = ya + d * 0.50, jb = ya + d * 0.80, jz0 = cz - h * 0.17, jz1 = cz + h * 0.17;
  jbox.rbox(X1 - 1, ja, jz0, xb - 8, jb, jz1, 5, seg(2, 1));
  jlid.rbox(xb - 9, ja + 5, jz0 + 5, xb - 3, jb - 5, jz1 - 5, 2.5, seg(2, 1));
  for (const y of [ja + 15, jb - 15]) for (const z of [jz0 + 15, jz1 - 15]) knob([xb - 4, y, z], [1, 0, 0], 4.5);
  const gx = (X1 + xb - 8) / 2, gy = (ja + jb) / 2;
  gland.cyl([gx, gy, jz0 + 1], [gx, gy, jz0 - 8], 11, 11, 6);
  gland.cyl([gx, gy, jz0 - 7], [gx, gy, jz0 - 22], 9, 8, seg(12, 8), 2, 1);

  /* ---- four hanger brackets with slotted holes */
  const bl = d * 0.1, bz = Z1 - h * 0.075;
  for (const y of [Y0 + d * 0.035, Y1 - d * 0.035 - bl]) for (const s of [-1, 1]) {
    const wall = s < 0 ? X0 : X1, edge = s < 0 ? xa + 1 : xb - 1;
    const xr = (a, b) => [Math.min(a, b), Math.max(a, b)];
    const [a0, a1] = xr(wall - s, wall + s * 4), [f0, f1] = xr(wall + s * 2, edge);
    hang.rbox(a0, y, bz - h * 0.12, a1, y + bl, bz + 5, 1.5, 1);
    hang.rbox(f0, y, bz, f1, y + bl, bz + 5, 2, 1);
    const hx = (wall + edge) / 2 + s * 3;
    dark.extrude(rrect(hx - 5, y + bl * 0.28, hx + 5, y + bl * 0.72, 4.6, seg(4, 2)), 'z', bz + 4, bz + 5.8);
    for (const dy of [0.25, 0.75]) knob([wall + s * 3.5, y + bl * dy, bz - h * 0.07], [s, 0, 0], 4.5);
  }

  /* ---- rating plate and airflow arrows (discharge toward +Y) */
  plate.rbox(X1 - 1, ya + d * 0.17, cz - h * 0.13, X1 + 1.6, ya + d * 0.40, cz + h * 0.04, 0.8, 1);
  if (level >= 1) for (let i = 0; i < 3; i++) dark.box(X1 + 1, ya + d * 0.19, cz - h * 0.09 + i * h * 0.035, X1 + 2, ya + d * (0.36 - 0.03 * i), cz - h * 0.082 + i * h * 0.035);
  const shape = (u0, u1, v, a) => { const n = u1 - (u1 - u0) * 0.38; return [[u0, v - a * 0.4], [n, v - a * 0.4], [n, v - a], [u1, v], [n, v + a], [n, v + a * 0.4], [u0, v + a * 0.4]]; };
  arrow.extrude(shape(ya + d * 0.17, ya + d * 0.40, cz + h * 0.14, h * 0.055), 'x', X1 - 0.5, X1 + 1.5);
  arrow.extrude(shape(ya + d * 0.42, ya + d * 0.58, cx, w * 0.06).map(([a, b]) => [b, a]), 'z', Z1 - 0.5, Z1 + 1.5);

  /* ---- plan */
  plan.rect(xa, ya, xb, ya + ft).rect(xa, yb - ft, xb, yb);
  plan.rect(X0, ya + ft, X1, yb - ft);
  plan.rrect(X1, ja, xb - 3, jb, 5);
  for (const y of [Y0 + d * 0.035, Y1 - d * 0.035 - bl]) for (const [a, b] of [[xa + 1, X0], [X1, xb - 1]]) {
    plan.rect(a, y, b, y + bl, 'EQUIP-DETAIL').circle((a + b) / 2, y + bl / 2, 5, 'EQUIP-DETAIL');
  }
  for (const k of [0.36, 0.64]) plan.line(X0 + c * 1.6, Y0 + d * k, X1 - c * 1.6, Y0 + d * k, 'EQUIP-DETAIL');
  plan.poly(shape(ya + d * 0.42, ya + d * 0.58, cx, w * 0.06).map(([a, b]) => [b, a]), 'EQUIP-DETAIL');
  plan.rect(cx - Rw, yw, cx + Rw, yw1, 'EQUIP-HIDDEN').rect(cx - rm, m0, cx + rm, m1, 'EQUIP-HIDDEN');
  plan.line(cx - Re, yp, cx - Re + 15, yw, 'EQUIP-HIDDEN').line(cx + Re, yp, cx + Re - 15, yw, 'EQUIP-HIDDEN');

  return finish(v, { mesh, plan, description: 'Duct-mounted inline exhaust fan: square casing with duct flanges, centrifugal wheel, direct-drive motor, access panels, wiring box and hanger brackets. Air flows front to back.' });
}
