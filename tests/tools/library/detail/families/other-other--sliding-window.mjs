/* SPDX-License-Identifier: Apache-2.0 */
/**
 * other-other--sliding-window: a two-sash horizontal sliding window. Own code, own numbers (first principles).
 * -Y is the room side, +Y the exterior. Seen from the room the left sash slides (inner track), the right one is fixed (outer track),
 * and a half screen covers the sliding side outside. Parts list: docs/library-objects/families/other-other--sliding-window.md
 */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

export const changelog = () => 'Detailed model: a mitred main frame with interior lips, separate sash tracks and a screen channel; sill track rails; a sliding sash and a fixed sash with insulating glass, glazing gaskets and interlock fins; a cam sash lock and finger pull; an exterior half screen with pull tabs; sill weep covers, head stops and jamb screw caps. Plan shows jambs, both sashes, screen and slide direction.';
export const basic = null;
export const overCap = null;

const FRAME = '#eceeef', SASH = '#dde1e4', GLASS = '#a6cbdc', SEAL = '#3b3f45', ALU = '#aab0b7', CLOTH = '#7d848b', HW = '#c3c7cc', DARK = '#7f868e';

/** Round every corner of a closed 2D profile (convex or concave) with n steps of a quadratic curve. */
function soften(poly, r, n) {
  const out = [];
  poly.forEach((p, i) => {
    const a = poly[(i + poly.length - 1) % poly.length], b = poly[(i + 1) % poly.length];
    const toward = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.min(r, l * 0.4) / (l || 1); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    const s = toward(a), e = toward(b);
    for (let k = 0; k <= n; k++) { const t = k / n; out.push([0, 1].map((j) => (1 - t) ** 2 * s[j] + 2 * t * (1 - t) * p[j] + t * t * e[j])); }
  });
  return out;
}

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const X0 = v.x0, X1 = v.x1, Z0 = v.z0, Z1 = v.z0 + v.h, YF = v.y0, YB = v.y1, W = X1 - X0, H = v.h, cx = (X0 + X1) / 2;
  const F = Math.min(46, H * 0.07);                 // frame face
  const S = Math.min(50, H * 0.075);                // sash member face
  const P = F * 0.28;                               // depth of the sash pocket in the frame
  const Y = (f) => YF + (YB - YF) * f;              // depth as a fraction, room side 0, exterior 1
  const IN = [Y(0.17), Y(0.47)], OUT = [Y(0.53), Y(0.83)];   // sash planes
  const SC = [Y(0.875), Y(0.945)];                  // screen plane
  const round = seg(3, 2);
  const open = { x0: X0 + F, x1: X1 - F, z0: Z0 + F, z1: Z1 - F };

  /* ---- main frame: one mitred profile [out from the opening, y] ---- */
  const profile = [
    [F, YF], [F * 0.5, YF], [F * 0.44, YF + 2], [F * 0.36, YF + 2], [F * 0.3, YF], [0, YF],
    [0, Y(0.15)], [P, Y(0.15)], [P, Y(0.48)], [0, Y(0.48)], [0, Y(0.52)], [P, Y(0.52)],
    [P, Y(0.845)], [1, Y(0.845)], [1, Y(0.865)], [P, Y(0.865)], [P, Y(0.955)], [0, Y(0.955)],
    [0, YB - 3], [F - 9, YB - 3], [F - 8, YB], [F, YB],
  ];
  mesh.part('main frame', FRAME).frame(soften(profile, 1.4, round), open);

  /* ---- sill track rails the sashes ride on ---- */
  const floor = open.z0 - P, railH = P * 0.45;
  const rails = mesh.part('sill track rails', ALU);
  for (const [a, b] of [IN, OUT]) {
    const m = (a + b) / 2;
    rails.extrude([[m - 3, floor - 0.5], [m + 3, floor - 0.5], [m + 1.8, floor + railH - 1], [m + 0.8, floor + railH], [m - 0.8, floor + railH], [m - 1.8, floor + railH - 1]], 'x', open.x0 - P + 1, open.x1 + P - 1);
  }

  /* ---- two sashes with glass and gaskets ---- */
  const zl = floor + railH - 0.3, zh = open.z1 + P - 2;
  const sashes = [
    { name: 'sliding sash', x0: open.x0 - P + 2, x1: cx + S / 2, y: IN },
    { name: 'fixed sash', x0: cx - S / 2, x1: open.x1 + P - 2, y: OUT },
  ];
  const glass = mesh.part('insulating glass', GLASS), seal = mesh.part('glazing gaskets', SEAL);
  for (const s of sashes) {
    const [a, b] = s.y, mid = (a + b) / 2, T = b - a;
    const g = { x0: s.x0 + S, x1: s.x1 - S, z0: zl + S, z1: zh - S };
    const prof = [[0, a + T * 0.2], [S * 0.2, a], [S * 0.62, a], [S * 0.68, a + 1.8], [S * 0.76, a], [S, a], [S, b], [S * 0.2, b], [0, b - T * 0.2]];
    mesh.part(s.name, SASH).frame(soften(prof, 1.6, round), g);
    glass.rbox(g.x0 - 7, mid - T * 0.3, g.z0 - 7, g.x1 + 7, mid + T * 0.3, g.z1 + 7, 1.2, 1);
    for (const [face, d] of [[mid - T * 0.3, -1], [mid + T * 0.3, 1]]) {
      seal.frame(soften([[0.6, face - d * 0.5], [-3.5, face - d * 0.5], [-3.5, face + d * 0.8], [-1.5, face + d * 2.2], [0.6, face + d * 2.2]], 0.7, seg(2, 1)), g);
    }
  }

  /* ---- interlock fins where the meeting stiles pass ---- */
  const fins = mesh.part('interlock fins', DARK);
  fins.rbox(cx + S / 2 - 6, IN[1] - 0.5, zl + 6, cx + S / 2 - 2, Y(0.505), zh - P, 1.2, 1);
  fins.rbox(cx - S / 2 + 2, Y(0.495), zl + 6, cx - S / 2 + 6, OUT[0] + 0.5, zh - P, 1.2, 1);

  /* ---- cam sash lock on the sliding meeting stile, room side ---- */
  const zm = (zl + zh) / 2, lx = cx, face = IN[0];
  const reach = face - YF;                          // room between the sash face and the frame face
  const base = mesh.part('lock base', HW);
  base.rbox(lx - S * 0.28, face - reach * 0.32, zm - 36, lx + S * 0.28, face + 0.5, zm + 36, 4, seg(3, 1));
  base.cyl([lx, face - reach * 0.3, zm + 6], [lx, face - reach * 0.62, zm + 6], 11, 10, seg(16, 8), 2);
  const lever = mesh.part('lock lever', HW);
  lever.rbox(lx - 6, face - reach * 0.88, zm - 42, lx + 6, face - reach * 0.58, zm + 13, 4.5, seg(3, 1));
  lever.cyl([lx, face - reach * 0.7, zm + 6], [lx, face - reach * 0.94, zm + 6], 7.5, 7, seg(12, 8), 1.8);
  const screws = mesh.part('lock screws', DARK);
  for (const z of [zm + 27, zm - 27]) screws.cyl([lx, face - reach * 0.3, z], [lx, face - reach * 0.4, z], 3.8, 3.4, seg(10, 6), 1);

  /* ---- finger pull on the sliding sash jamb stile ---- */
  const px = sashes[0].x0 + S * 0.55, ph = H * 0.15;
  const pull = mesh.part('finger pull', FRAME);
  pull.extrude(soften([[px, face + 0.5], [px + 11, face + 0.5], [px + 11, face - reach * 0.7], [px + 7, face - reach * 0.7], [px + 6, face - reach * 0.3], [px, face - reach * 0.22]], 1.5, round), 'z', zm - ph, zm + ph);

  /* ---- exterior half screen over the sliding side ---- */
  const sw = Math.min(20, S * 0.42);
  const sc = { x0: open.x0 - P + 2 + sw, x1: cx + S / 2 - sw, z0: floor + 1 + sw, z1: open.z1 + P - 2 - sw };
  const [sa, sb] = SC, sm = (sa + sb) / 2;
  mesh.part('screen frame', ALU).frame(soften([[0, sa + 1.2], [2, sa], [sw, sa], [sw, sb], [2, sb], [0, sb - 1.2]], 1, round), sc);
  mesh.part('screen cloth', CLOTH).box(sc.x0 - 2, sm - 0.4, sc.z0 - 2, sc.x1 + 2, sm + 0.4, sc.z1 + 2);
  const tabs = mesh.part('screen pull tabs', SEAL);
  for (const x of [sc.x0 - sw * 0.5, sc.x1 + sw * 0.5]) tabs.rbox(x - 5, sb - 0.5, zm - 18, x + 5, Math.min(YB - 0.2, sb + 4), zm + 18, 1.8, seg(2, 1));

  /* ---- weep hole covers on the exterior sill face ---- */
  const weep = mesh.part('weep covers', DARK), slot = mesh.part('weep slots', SEAL);
  const wz = Z0 + F * 0.22, wh = F * 0.3;
  for (const x of [X0 + W * 0.2, X1 - W * 0.2]) {
    weep.extrude(soften([[YB - 3.4, wz], [YB, wz + wh * 0.25], [YB - 0.6, wz + wh * 0.8], [YB - 3.4, wz + wh]], 0.8, round), 'x', x - 22, x + 22);
    slot.rbox(x - 17, YB - 3.4, wz - 3, x + 17, YB - 1.8, wz + 0.8, 0.6, 1);
  }

  /* ---- screw caps in the right jamb (room-side track) and anti-lift stops in the head track ---- */
  const ty = (IN[0] + IN[1]) / 2, jx = open.x1 + P;
  const caps = mesh.part('jamb screw caps', HW);
  for (const f of [0.15, 0.85]) caps.cyl([jx + 0.5, ty, Z0 + H * f], [jx - 2, ty, Z0 + H * f], 6, 5.5, seg(12, 8), 1);
  const stops = mesh.part('head stops', DARK);
  for (const x of [cx + W * 0.14, cx + W * 0.3]) stops.rbox(x - 20, IN[0] + 5, open.z1 + P - 7, x + 20, IN[1] - 5, open.z1 + P + 0.5, 2, seg(2, 1));

  /* ---- plan ---- */
  plan.rect(X0, YF, X1, YB);
  for (const [a, b] of [[X0, open.x0], [open.x1, X1]]) plan.rect(a, YF, b, YB, 'EQUIP-DETAIL');
  plan.line(open.x0, YF, open.x1, YF, 'EQUIP-DETAIL');
  for (const s of sashes) {
    const [a, b] = s.y, mid = (a + b) / 2;
    for (const [p, q] of [[s.x0, s.x0 + S], [s.x1 - S, s.x1]]) plan.rect(p, a, q, b, 'EQUIP');
    for (const y of [mid - 5, mid + 5]) plan.line(s.x0 + S, y, s.x1 - S, y, 'EQUIP-DETAIL');
  }
  plan.line(sc.x0 - sw, sm, sc.x1 + sw, sm, 'EQUIP-HIDDEN');
  plan.rect(lx - S * 0.28, face - reach * 0.32, lx + S * 0.28, face, 'EQUIP-DETAIL');
  const ax = (sashes[0].x0 + cx) / 2, ay = Y(0.075), al = W * 0.09;
  plan.line(ax - al, ay, ax + al, ay, 'EQUIP-SWING').poly([[ax + al - 30, ay + 10], [ax + al, ay], [ax + al - 30, ay - 10]], 'EQUIP-SWING', false);
  plan.line(cx, YF, cx, YB, 'EQUIP-CENTER');

  return finish(v, { mesh, plan, description: 'Horizontal sliding window with two sashes: one slides, one is fixed, with an exterior half screen.' });
}
