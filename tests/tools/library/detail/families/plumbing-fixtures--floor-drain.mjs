/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Floor drain, round or square: strainer head with a slotted grate and screws, threaded adjustable barrel, clamping collar with bolts and
 * weep holes, membrane flange, sump bowl and outlet spigot. Notes: docs/library-objects/families/plumbing-fixtures--floor-drain.md
 */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const isSquare = (v) => /square/i.test(v.name);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const changelog = (v) => `Detailed model: ${isSquare(v) ? 'square strainer head with a grid of slots and four grate screws' : 'round strainer head with a ring of radial slots and two grate screws'}, ${v.h >= 60 ? 'threaded ' : ''}adjustable barrel, clamping collar with four bolts and weep holes, membrane flange, sump bowl and hollow outlet spigot. New plan symbol with the slots and the hidden outlet.`;
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { w, h, z0 } = v, square = isSquare(v);
  const cx = (v.x0 + v.x1) / 2, cy = -v.d / 2, R = w / 2, top = z0 + h;
  const Z = (f) => z0 + f * h;
  const N = seg(32, 16);               // multiple of 4: the round outline reaches the full width and depth

  const iron = mesh.part('outlet and sump body', '#4b5057');
  const flange = mesh.part('membrane flange', '#5a6068');
  const collar = mesh.part('clamping collar', '#70767e');
  const bolts = mesh.part('clamping bolts', '#b9bec5');
  const barrel = mesh.part('adjustable barrel', '#8d8a80');
  const head = mesh.part('strainer head rim', '#b3aa94');
  const grate = mesh.part('slotted grate', '#d3cdbd');
  const screws = mesh.part('grate screws', '#e8e6df');
  const dark = mesh.part('sump floor, screw recesses, weep holes', '#202327');

  /* closed turned ring from a section [[r, z]...] */
  const turned = (part, section, n = N) => part.loft(section.map(([r, z]) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a), z]; })), { closeLoop: true });
  /* plain ring with eased edges */
  const ring = (part, ri, ro, za, zb, e = 0.8, n = N) => {
    const c = Math.min(e, (zb - za) / 3, (ro - ri) / 3);
    turned(part, [[ri, za + c], [ri + c, za], [ro - c, za], [ro, za + c], [ro, zb - c], [ro - c, zb], [ri + c, zb], [ri, zb - c]], n);
  };

  /* ------------------------------------------------ outlet spigot, bowl */
  const ro = 0.27 * w, wall = clamp(0.035 * w, 3, 8), bead = Math.min(0.016 * w, 3);
  turned(iron, [[ro - wall, z0], [ro + bead * 0.4, z0], [ro + bead, Z(0.025)], [ro + bead, Z(0.055)], [ro, Z(0.08)], [ro, Z(0.30)], [ro - wall, Z(0.30)]]);
  const rb = 0.40 * w;
  turned(iron, [[ro - wall, Z(0.28)], [ro + 0.03 * w, Z(0.28)], [ro + 0.08 * w, Z(0.32)], [rb - 0.02 * w, Z(0.40)], [rb, Z(0.49)], [rb - wall, Z(0.49)], [rb - wall - 0.03 * w, Z(0.40)], [ro - wall, Z(0.31)]]);
  dark.cyl([cx, cy, Z(0.30)], [cx, cy, Z(0.34)], ro - wall + 0.4, ro - wall + 0.4, N);

  /* ------------------------------------------------ flange, collar, bolts */
  const ri = 0.30 * w;
  ring(flange, ri, 0.48 * w, Z(0.48), Z(0.575), 1.2);
  ring(collar, 0.345 * w, 0.465 * w, Z(0.585), Z(0.67), 1.2);
  ring(flange, 0.35 * w, 0.44 * w, Z(0.57), Z(0.59), 0.3);      // clamped membrane seat
  const rBolt = 0.425 * w, br = clamp(0.028 * w, 2.6, 7), bh = clamp(0.05 * h, 1.4, 7);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, x = cx + rBolt * Math.cos(a), y = cy + rBolt * Math.sin(a), zt = Z(0.67);
    bolts.cyl([x, y, zt - 0.2], [x, y, zt + bh * 0.3], br * 1.3, br * 1.3, seg(12, 6));
    bolts.cyl([x, y, zt + bh * 0.2], [x, y, zt + bh], br, br, 6, br * 0.15, 1);
    if (level >= 1) bolts.cyl([x, y, zt + bh - 0.2], [x, y, zt + bh * 1.35], br * 0.45, br * 0.4, seg(8, 5));
    const b = (i * Math.PI) / 2, c = Math.cos(b), s = Math.sin(b), wr = clamp(0.014 * w, 1.4, 3.5), wz = Z(0.627);
    dark.cyl([cx + 0.455 * w * c, cy + 0.455 * w * s, wz], [cx + 0.468 * w * c, cy + 0.468 * w * s, wz], Math.min(wr, h * 0.03), Math.min(wr, h * 0.03), seg(8, 5));
  }

  /* ------------------------------------------------ barrel */
  const hh = clamp(0.2 * h, 7, 26), zh = top - hh, rn = 0.34 * w;
  ring(barrel, rn - wall, rn, Z(0.50), zh + 1, 0.8);
  if (h >= 60) {
    const from = Z(0.67) + bh * 1.5, pitch = clamp(0.05 * h, 5, 9), count = Math.floor((zh - from - 2) / pitch);
    for (let i = 0; i < count; i++) {
      const z = from + i * pitch;
      turned(barrel, [[rn - 0.3, z], [rn + 1.4, z + pitch * 0.3], [rn + 1.4, z + pitch * 0.45], [rn - 0.3, z + pitch * 0.75]]);
    }
  }

  /* ------------------------------------------------ strainer head, grate, screws */
  const rim = clamp(0.06 * w, 6, 14), gt = clamp(0.035 * w, 3, 6), drop = 0.8;
  const zg1 = top - drop, zg0 = zg1 - gt, zs = zg0;     // zs: seat ledge under the grate
  const screwR = clamp(0.022 * w, 2.4, 5);
  const screw = (x, y, turn) => {
    screws.cyl([x, y, zg1 - 1.5], [x, y, zg1 + 0.4], screwR, screwR, seg(12, 8), 0.4, 1);
    for (const a of level >= 1 ? [turn, turn + Math.PI / 2] : [turn]) {
      const c = Math.cos(a), s = Math.sin(a), L = screwR * 0.68, t = screwR * 0.14, z = zg1 + (a === turn ? 0.6 : 0.7);
      dark.extrude([[x - c * L + s * t, y - s * L - c * t], [x + c * L + s * t, y + s * L - c * t], [x + c * L - s * t, y + s * L + c * t], [x - c * L - s * t, y - s * L + c * t]], 'z', zg1, z);
    }
  };
  /* one plate tile with a rounded slot: tile (u0..u1, v0..v1), hole inset (iu, iv), mapped to plan by f(u, v) */
  const tile = (f, u0, u1, v0, v1, iu, iv, za, zb, ru, rv) => {
    const n = seg(2, 2), a0 = u0 + iu, a1 = u1 - iu, b0 = v0 + iv, b1 = v1 - iv;
    const hole = (g) => {
      const o = [];
      for (const [px, py, st] of [[a1 - ru, b0 + rv, -90], [a1 - ru, b1 - rv, 0], [a0 + ru, b1 - rv, 90], [a0 + ru, b0 + rv, 180]]) {
        for (let s = 0; s <= n; s++) { const a = ((st + (90 * s) / n) * Math.PI) / 180; o.push([px + (ru + g) * Math.cos(a), py + (rv + g) * Math.sin(a)]); }
      }
      return o;
    };
    const outer = [[u1, v0], [u1, v1], [u0, v1], [u0, v0]].flatMap((p) => Array.from({ length: n + 1 }, () => p));
    const at = (loop, z) => loop.map(([u, t]) => [...f(u, t), z]);
    const ease = Math.min(0.9, iu * 0.45, iv * 0.45);
    grate.loft([at(outer, zb), at(hole(ease), zb), at(hole(0), zb - ease), at(hole(0), za), at(outer, za)], { closeLoop: true });
  };

  if (!square) {
    /* head: flared round rim with a seat ledge for the grate */
    const gr = R - rim;
    turned(head, [[rn - wall, zh], [rn + 1, zh], [R - 2.5, top - hh * 0.4], [R, top - hh * 0.3], [R, top - 1.2], [R - 1.2, top], [gr + 1, top], [gr + 0.3, top - 0.8], [gr + 0.3, zs], [gr - 3, zs], [rn - wall, zh + (zs - zh) * 0.4]]);
    const band = clamp(0.07 * w, 7, 12), g1 = gr - band, hub = 0.17 * w;
    ring(grate, g1, gr, zg0, zg1, 0.5);
    grate.cyl([cx, cy, zg0], [cx, cy, zg1 + 0.1], hub, hub, N, 0.6, 1);
    ring(grate, hub * 0.4, hub * 0.55, zg1 - 0.5, zg1 + 0.35, 0.3, seg(24, 12));   // raised boss ring on the hub
    const bar = clamp(0.028 * w, 3, 5), r0 = hub - 0.6, r1 = g1 + 0.8, rm = (r0 + r1) / 2;
    const count = Math.max(8, 4 * Math.round((2 * Math.PI * rm) / (bar * 2.6) / 4)), step = (2 * Math.PI) / count;
    const wSlot = rm * step - bar, iv = clamp(0.016 * w, 1.5, 3) + 0.4, rr = Math.min(wSlot / 2, (r1 - r0) / 2 - iv) * 0.9;
    const f = (u, t) => { const a = u / rm; return [cx + t * Math.cos(a), cy + t * Math.sin(a)]; };
    plan.circle(cx, cy, R).circle(cx, cy, gr).circle(cx, cy, g1, 'EQUIP-DETAIL').circle(cx, cy, hub, 'EQUIP-DETAIL');
    for (let i = 0; i < count; i++) {
      tile(f, i * step * rm, (i + 1) * step * rm, r0, r1, bar / 2, iv, zg0 + 0.2, zg1 - 0.3, rr, rr);
      const a = (i + 0.5) * step, half = wSlot / 2 / rm, p = (r, d) => [cx + r * Math.cos(a + d), cy + r * Math.sin(a + d)];
      plan.poly([p(r0 + iv, -half), p(r1 - iv, -half), p(r1 - iv, half), p(r0 + iv, half)], 'EQUIP-DETAIL');
    }
    for (const s of [-1, 1]) {
      const x = cx + s * (gr - band / 2);
      screw(x, cy, Math.PI / 4);
      plan.circle(x, cy, screwR, 'EQUIP-DETAIL');
    }
  } else {
    /* head: square frame, tapering down to the round neck */
    const gh = R - rim, n = seg(5, 3), rc = clamp(0.035 * w, 4, 9);
    const sq = (half, r, z) => rrect(cx - half, cy - half, cx + half, cy + half, r, n).map(([x, y]) => [x, y, z]);
    const neck = (r, z) => sq(r, r, z);     // same point count, a circle
    head.loft([neck(rn + 1, zh), sq(R - 2.5, rc, top - hh * 0.45), sq(R, rc + 1, top - hh * 0.35), sq(R, rc + 1, top - 1.2), sq(R - 1.2, rc, top), sq(gh + 1, 3, top), sq(gh + 0.3, 2.5, top - 0.8), sq(gh + 0.3, 2.5, zs), sq(gh - 3, 2, zs), neck(rn - wall, zh)], { closeLoop: true });
    /* grate: border with the screws, then a grid of slots */
    const edge = clamp(0.08 * w, 11, 18), fi = gh - edge;
    grate.loft([sq(gh, 2.5, zg0), sq(gh, 2.5, zg1 - 0.5), sq(gh - 0.5, 2, zg1), sq(fi, 1, zg1), sq(fi, 1, zg0)], { closeLoop: true });
    const cols = w > 200 ? 8 : 5, rows = w > 200 ? 4 : 3, du = (2 * fi) / cols, dv = (2 * fi) / rows;
    const iu = clamp(du * 0.2, 2, 6), iv = clamp(dv * 0.1, 1.8, 6), rr = (du - 2 * iu) / 2 * 0.95;
    plan.rrect(cx - R, cy - R, cx + R, cy + R, rc).rect(cx - gh, cy - gh, cx + gh, cy + gh).rect(cx - fi, cy - fi, cx + fi, cy + fi, 'EQUIP-DETAIL');
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const u = cx - fi + i * du, t = cy - fi + j * dv;
      tile((a, b) => [a, b], u, u + du, t, t + dv, iu, iv, zg0, zg1, rr, rr);
      plan.rrect(u + iu, t + iv, u + du - iu, t + dv - iv, rr, 'EQUIP-DETAIL');
    }
    const at = gh - edge / 2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      screw(cx + sx * at, cy + sy * at, (sx * sy * Math.PI) / 4);
      plan.circle(cx + sx * at, cy + sy * at, screwR, 'EQUIP-DETAIL');
    }
  }

  plan.circle(cx, cy, ro, 'EQUIP-HIDDEN').circle(cx, cy, 0.465 * w, 'EQUIP-HIDDEN');

  const description = `${square ? 'Square' : 'Round'} floor drain, ${Math.round(w / 25.4)} in strainer with ${square ? 'a grid of slots' : 'radial slots'}, adjustable barrel, clamping collar with weep holes, sump body and bottom outlet.`;
  return finish(v, { mesh, plan, description });
}
