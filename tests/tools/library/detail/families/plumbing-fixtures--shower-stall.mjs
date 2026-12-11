/* SPDX-License-Identifier: Apache-2.0 */
/** Corner shower stall: receptor, two wall panels, glazed front with hinged door, glazed right side, valve, arm and head. */
import { Mesh, Plan, rrect } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

export const changelog = () => 'Detailed model: receptor with curb, sloped floor and slotted drain; two wall panels with corner cove and two corner shelves; framed glass enclosure with corner post, tracks and wall jambs; hinged glass door with hinges, seal, drip rail and handle; shower arm and head; single-lever mixing valve. New plan symbol with door swing.';
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const { x0, x1, y0, y1, z0, w, d, h } = v;
  const top = z0 + h, c = z0 + 110, T = 20, set = 45;

  const pan = mesh.part('receptor', '#eef0ee');
  const wall = mesh.part('wall panels', '#f7f7f3');
  const shelf = mesh.part('corner shelves', '#e4e7e4');
  const alu = mesh.part('enclosure frame', '#aab2b9');
  const glass = mesh.part('fixed glass', '#bfdde6');
  const door = mesh.part('door frame', '#8f99a2');
  const dglass = mesh.part('door glass', '#cde8ef');
  const seal = mesh.part('seals', '#59616a');
  const chrome = mesh.part('chrome fittings', '#7f8b96');
  const face = mesh.part('nozzle face and strainer slots', '#3d444b');

  /* receptor: one closed loft from the underside over the curb down to the drain */
  const n = seg(5);
  const ring = (a, b, e, f, r, z) => rrect(a, b, e, f, r, n).map(([x, y]) => [x, y, z]);
  const ix0 = x0 + 30, ix1 = x1 - 90, iy0 = y0 + 90, iy1 = y1 - 30;
  const cx = (ix0 + ix1) / 2, cy = (iy0 + iy1) / 2;
  const inner = (i, r, z) => ring(ix0 + i, iy0 + i, ix1 - i, iy1 - i, r, z);
  pan.loft([
    ring(x0 + 6, y0 + 6, x1 - 6, y1 - 6, 12, z0), ring(x0, y0, x1, y1, 18, z0 + 8),
    ring(x0, y0, x1, y1, 18, c - 12), ring(x0 + 4, y0 + 4, x1 - 4, y1 - 4, 15, c - 3.5), ring(x0 + 12, y0 + 12, x1 - 12, y1 - 12, 10, c),
    inner(-10, 60, c), inner(-3, 54, c - 3.5), inner(0, 50, c - 12),
    inner(14, 55, z0 + 62), inner(24, 60, z0 + 52), inner(42, 70, z0 + 48),
    ring(cx - 70, cy - 70, cx + 70, cy + 70, 70, z0 + 36),
  ]);

  /* drain */
  chrome.revolve([[z0 + 34, 60], [z0 + 38, 62], [z0 + 40, 58], [z0 + 40, 48], [z0 + 43, 40], [z0 + 45, 20], [z0 + 45.5, 5]], cx, cy, seg(24));
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8, u = Math.cos(a), s = Math.sin(a);
    face.cyl([cx + 18 * u, cy + 18 * s, z0 + 43.6], [cx + 36 * u, cy + 36 * s, z0 + 42.4], 3.5, 3.5, seg(8), 1);
  }

  /* wall panels (back and left), top bead, corner cove */
  wall.rbox(x0, y1 - T, c, x1 - 12, y1, top, 6);
  wall.rbox(x0, y0 + 14, c, x0 + T, y1 - T + 1, top, 6);
  const wx = x0 + T, wy = y1 - T;
  const cove = [[wx - 1, wy + 1], [wx - 1, wy - 30]];
  for (let i = 0; i <= seg(6); i++) { const a = Math.PI - (Math.PI / 2) * (i / seg(6)); cove.push([wx + 30 + 30 * Math.cos(a), wy - 30 + 30 * Math.sin(a)]); }
  cove.push([wx + 30, wy + 1]);
  wall.extrude(cove, 'z', c, top - 2);

  /* corner shelves with a raised lip */
  const R = 0.2 * w;
  const arc = (r) => Array.from({ length: seg(12) + 1 }, (_, i) => { const a = -(Math.PI / 2) * (i / seg(12)); return [wx + r * Math.cos(a), wy + r * Math.sin(a)]; });
  for (const z of [z0 + 0.52 * h, z0 + 0.70 * h]) {
    shelf.extrude([[wx - 2, wy + 2], ...arc(R).reverse()], 'z', z, z + 14);
    shelf.sweep(arc(R - 6).map(([x, y]) => [x, y, z + 17]), 7, seg(8));
  }

  /* enclosure: front plane at yg, right plane at xg */
  const yg = y0 + set, xg = x1 - set, P = 17, zs = c + 28, zh = top - 36;
  const jx = x0 + T;                                   // left wall face
  const mx = x1 - set - 0.2 * w;                       // mullion between door and fixed panel
  const post = (a, b, e, f) => alu.rbox(a, b, c, e, f, top, 4);
  post(xg - P, yg - P, xg + P, yg + P);                // corner post
  post(jx - 1, yg - 14, jx + 22, yg + 14);             // front wall jamb
  post(xg - 14, wy - 22, xg + 14, wy + 1);             // back wall jamb
  post(mx - 13, yg - 15, mx + 13, yg + 15);            // mullion
  alu.rbox(jx, yg - 20, c - 1, xg, yg + 20, c + 10, 3);          // front threshold
  alu.rbox(mx, yg - 14, c + 8, xg - P + 2, yg + 14, zs, 3);      // sill under the fixed panel
  alu.rbox(xg - 14, yg + P - 2, c - 1, xg + 14, wy - 20, zs, 3); // right sill
  alu.rbox(jx, yg - 16, zh, xg - P + 2, yg + 16, top - 1, 5);    // front header
  alu.rbox(xg - 16, yg + P - 2, zh, xg + 16, wy, top - 1, 5);    // right header
  glass.box(mx + 11, yg - 3, zs - 5, xg - P + 3, yg + 3, zh + 5);
  glass.box(xg - 3, yg + P - 3, zs - 5, xg + 3, wy - 20, zh + 5);

  /* door leaf between the left jamb and the mullion */
  const a = jx + 27, b = mx - 17, za = c + 20, zb = zh - 8, S = 24;
  door.rbox(a, yg - 11, za, a + S, yg + 11, zb, 4);
  door.rbox(b - S, yg - 11, za, b, yg + 11, zb, 4);
  door.rbox(a + S - 3, yg - 10, za, b - S + 3, yg + 10, za + 34, 4);
  door.rbox(a + S - 3, yg - 10, zb - S, b - S + 3, yg + 10, zb, 4);
  dglass.box(a + S - 4, yg - 3, za + 30, b - S + 4, yg + 3, zb - S + 4);
  seal.rbox(b - 1, yg - 7, za + 4, b + 5, yg + 7, zb - 4, 2, 1);            // magnetic latch strip
  seal.rbox(a + 4, yg - 6, c + 9, b - 4, yg + 6, za + 2, 2, 1);             // bottom sweep
  door.rbox(a + 6, yg - 21, za + 4, b - 6, yg - 9, za + 15, 3);             // drip rail
  for (const z of [za + 0.14 * (zb - za), za + 0.86 * (zb - za)]) {
    const hx = a - 3, hy = yg - 17;
    chrome.cyl([hx, hy, z - 38], [hx, hy, z + 38], 8, 8, seg(10), 2);
    chrome.rbox(hx - 20, yg - 16, z - 32, hx - 2, yg - 10, z + 32, 2, 1);   // jamb leaf
    chrome.rbox(hx + 2, yg - 16, z - 32, hx + 24, yg - 10, z + 32, 2, 1);   // door leaf
    if (level >= 2) for (const dz of [-20, 20]) for (const dx of [-13, 14]) face.cyl([hx + dx, yg - 17, z + dz], [hx + dx, yg - 15, z + dz], 3, 3, seg(8));
  }
  /* handle: outside bar on two standoffs, inside knob */
  const kx = b - S / 2, kz = z0 + 1050;
  chrome.cyl([kx, y0 + 12, kz - 140], [kx, y0 + 12, kz + 140], 10, 10, seg(14), 4);
  for (const z of [kz - 105, kz + 105]) chrome.cyl([kx, y0 + 12, z], [kx, yg - 9, z], 7, 7, seg(10));
  chrome.cyl([kx, yg + 9, kz], [kx, yg + 24, kz], 8, 8, seg(10));
  chrome.cyl([kx, yg + 22, kz], [kx, yg + 40, kz], 17, 17, seg(14), 6);

  /* mixing valve on the left wall */
  const vy = (y0 + y1) / 2, vz = z0 + 1120;
  chrome.cyl([wx - 1, vy, vz], [wx + 10, vy, vz], 78, 74, seg(24), 4);
  chrome.cyl([wx + 8, vy, vz], [wx + 48, vy, vz], 30, 26, seg(18), 5);
  chrome.cyl([wx + 46, vy, vz], [wx + 66, vy, vz], 22, 20, seg(16), 6);
  chrome.cyl([wx + 56, vy, vz - 8], [wx + 70, vy, vz - 105], 11, 7, seg(12), 4);   // lever
  face.cyl([wx + 65, vy, vz], [wx + 67.5, vy, vz], 7, 7, seg(10));                 // index cap

  /* shower arm and head */
  const az = top - 130;
  chrome.cyl([wx - 1, vy, az], [wx + 9, vy, az], 34, 28, seg(18), 3);
  const path = [[wx + 4, vy, az], [wx + 45, vy, az]];
  for (let i = 1; i <= seg(6); i++) { const t = (Math.PI / 4) * (i / seg(6)); path.push([wx + 45 + 90 * Math.sin(t), vy, az - 90 * (1 - Math.cos(t))]); }
  const end = path[path.length - 1], k = Math.SQRT1_2;
  const at = (s) => [end[0] + s * k, vy, end[2] - s * k];
  path.push(at(45));
  chrome.sweep(path, 11, seg(10));
  chrome.cyl(at(40), at(66), 17, 17, seg(14), 6);       // swivel
  chrome.cyl(at(62), at(88), 15, 24, seg(16));          // neck
  chrome.cyl(at(86), at(118), 28, 56, seg(22));         // bell
  chrome.cyl(at(116), at(130), 58, 58, seg(22), 3);     // rim
  face.cyl(at(129), at(133), 48, 47, seg(22), 1);
  const down = [k, 0, -k], side = [k, 0, k];
  for (const [rad, count] of [[16, 6], [34, 12]]) for (let i = 0; i < count; i++) {
    const t = (Math.PI * 2 * i) / count, p = at(132.5);
    const q = [p[0] + rad * Math.sin(t) * side[0], p[1] + rad * Math.cos(t), p[2] + rad * Math.sin(t) * side[2]];
    chrome.cyl(q, [q[0] + 4 * down[0], q[1], q[2] + 4 * down[2]], 3, 2, seg(6, 4));
  }

  /* plan */
  plan.rrect(x0, y0, x1, y1, 18);
  plan.line(wx, y0 + 14, wx, wy); plan.line(wx, wy, x1 - 12, wy);
  plan.rrect(ix0, iy0, ix1, iy1, 50, 'EQUIP-DETAIL');
  plan.circle(cx, cy, 62, 'EQUIP-DETAIL'); plan.circle(cx, cy, 36, 'EQUIP-DETAIL');
  for (const [i, j] of [[ix0, iy0], [ix1, iy0], [ix1, iy1], [ix0, iy1]]) {
    const dx = i - cx, dy = j - cy, l = Math.hypot(dx, dy);
    plan.line(cx + (70 * dx) / l, cy + (70 * dy) / l, i - (45 * dx) / l, j - (45 * dy) / l, 'EQUIP-DETAIL');
  }
  plan.rect(xg - P, yg - P, xg + P, yg + P);
  plan.rect(mx - 13, yg - 15, mx + 13, yg + 15);
  plan.rect(jx, yg - 14, jx + 22, yg + 14);
  plan.rect(xg - 14, wy - 22, xg + 14, wy);
  plan.rect(mx + 13, yg - 3, xg - P, yg + 3);
  plan.rect(xg - 3, yg + P, xg + 3, wy - 22);
  plan.swing(a, yg, b - a, 22, 'left');
  plan.rect(kx - 10, y0 + 2, kx + 10, y0 + 22, 'EQUIP-DETAIL'); plan.line(kx, y0 + 22, kx, yg - 3, 'EQUIP-DETAIL');
  plan.rect(a, yg - 3, b, yg + 3);
  plan.arc(wx, wy, R, 270, 360, 'EQUIP-DETAIL');
  plan.rect(wx, vy - 22, wx + 66, vy + 22, 'EQUIP-DETAIL');
  plan.line(wx, vy, at(90)[0], vy, 'EQUIP-HIDDEN');
  plan.circle(at(122)[0], vy, 58, 'EQUIP-HIDDEN');

  return finish(v, { mesh, plan, description: 'Corner shower stall: receptor with drain, two wall panels with corner shelves, glass enclosure with a hinged door, shower head and mixing valve.' });
}
