/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Family builder: Generic wall sconce (electrical/fixtures). Six forms picked by the variant's name: half-round diffuser (6, 8, 10 in),
 * drum-shade arm lamps (single, double), swan-neck arm lamps (curved arm, twin arm), swing arm, half-bowl up-light and picture light.
 * Back on the wall at y = 0, front at -Y; the body fills the item's w x d x h from the live bottom z0.
 */
import { Mesh, Plan, loft } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';

const METAL = '#8d8168', DARK = '#5f5746', PLATE = '#a2957a', FABRIC = '#efe6d2', GLASS = '#e9eef0', LAMP = '#fff1b8', PORCELAIN = '#f4f2ec';

const kindOf = (name) => (/picture light/i.test(name) ? 'picture' : /up-light/i.test(name) ? 'up' : /swing arm/i.test(name) ? 'swing'
  : /twin arm/i.test(name) ? 'twin' : /curved arm/i.test(name) ? 'curved' : /double/i.test(name) ? 'double' : /single/i.test(name) ? 'single' : 'diffuser');
const twoLamps = (name) => /10 in/.test(name);

const TEXT = {
  diffuser: (v) => `Wall sconce with a back plate and a half-round glass diffuser, open top and bottom, between two metal bands, with ${twoLamps(v.name) ? 'an up lamp and a down lamp' : 'one lamp'} inside.`,
  single: () => 'Single-lamp wall sconce with a back plate, an elbow arm, a lamp socket and a tapered drum shade on a harp with a finial.',
  double: () => 'Double-lamp wall sconce with a shared back plate, two elbow arms and two tapered drum shades on harps with finials.',
  curved: () => 'Wall sconce with a round back plate, a swan-neck arm, a lamp socket and a conical shade.',
  twin: () => 'Wall sconce with a round back plate and two swan-neck arms, each with a lamp socket and a conical shade.',
  swing: () => 'Wall sconce with a back plate, a pivoting two-joint swing arm, a lamp socket with a switch knob and a conical shade.',
  up: () => 'Wall sconce with a half-round bowl, closed below and open above, that throws light at the ceiling.',
  picture: () => 'Picture light with a switch plate, two curved arms and a long open hood over a tube lamp.',
};
export const changelog = (v) => 'Detailed model: ' + {
  diffuser: `back plate with screws, half-round glass diffuser, top and bottom metal bands with cap nuts, lamp bridge, ${twoLamps(v.name) ? 'two sockets and lamps (up and down)' : 'socket and lamp'}; new plan symbol.`,
  single: 'rounded back plate with screws, arm boss, elbow arm, socket cup and collar, lamp, harp, tapered drum shade with rims, spider and finial; new plan symbol.',
  double: 'wide back plate with screws, two elbow arms with bosses, sockets, lamps, harps, tapered drum shades with rims, spiders and finials; new plan symbol.',
  curved: 'stepped round back plate with screws, swan-neck arm, drip dish, socket and collar, lamp, spider fitter and conical shade with rims; new plan symbol.',
  twin: 'stepped round back plate with screws and drop finial, two swan-neck arms, drip dishes, sockets, lamps, spider fitters and conical shades with rims; new plan symbol.',
  swing: 'tall back plate, pivot lugs and pin, upper arm, brace, elbow joint, forearm, socket with switch knob, lamp, spider fitter and conical shade; plan with swing arc.',
  up: 'half-round bowl with wall thickness, rim band, bottom boss, back plate with screws, lamp holder and lamp; new plan symbol.',
  picture: 'switch plate with screws and knob, two curved arms with swivel joints, long hood shell with end caps, lamp holders and tube lamp; new plan symbol.',
}[kindOf(v.name)];
export const basic = null;
export const overCap = null;

export function build(v) {
  const mesh = new Mesh(), plan = new Plan(), { seg, level } = v.detail;
  const kind = kindOf(v.name);
  const { w, d, h, z0 } = v, z1 = z0 + h;
  const cx = kind === 'swing' || kind === 'picture' ? 0 : Math.round((v.x0 + v.x1) * 5) / 10;
  const parts = {};
  const P = (name, color) => (parts[name] ||= mesh.part(name, color));
  const N = seg(24, 10);

  /* closed ring solid about a vertical axis: profile [[z, r]] going round the wall section */
  const ring = (part, profile, x, y, n = N) => part.loft(profile.map(([z, r]) => Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [x + r * Math.cos(a), y + r * Math.sin(a), z]; })), { closeLoop: true });
  const torus = (part, x, y, z, R, r, n = N) => part.sweep(Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [x + R * Math.cos(a), y + R * Math.sin(a), z]; }), r, seg(5, 4), true);
  /* smooth path through control points (Catmull-Rom) */
  const spline = (pts, per = seg(5, 3)) => {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(pts.length - 1, i + 2)];
      for (let s = 0; s < per; s++) {
        const t = s / per, t2 = t * t, t3 = t2 * t;
        out.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - e[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + e[q]) * t3)));
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  /* half-round shell about the wall line y = yb: prof [[f, z]] (f = fraction of the semi-axes a, b), wall thickness t */
  const halfShell = (part, prof, a, b, t, yb, n = seg(24, 10)) => {
    const secs = Array.from({ length: n + 1 }, (_, k) => {
      const th = Math.PI * (1 + k / n), c = Math.cos(th), s = Math.sin(th);
      const at = (f, z, off) => [cx + Math.max(a * f - off, 0) * c, yb + Math.max(b * f - off, 0) * s, z];
      return [...prof.map(([f, z]) => at(f, z, 0)), ...prof.map(([f, z, zi]) => at(f, zi ?? z, t)).reverse()];
    });
    const solid = loft(secs, { caps: false }), m = prof.length, last = n * 2 * m;
    for (let i = 0; i < m - 1; i++) for (const [p, q, r] of [[i, i + 1, 2 * m - 2 - i], [i, 2 * m - 2 - i, 2 * m - 1 - i]]) solid.F.push([p, r, q], [last + p, last + q, last + r]);
    part.add(solid);
  };
  /* screw head on the face of a plate (faces -Y) */
  const screw = (x, y, z, r = 4.5) => {
    P('screws', '#cfc9ba').cyl([x, y, z], [x, y - 2.5, z], r, r, seg(10, 6), 1.2);
    if (level >= 2) P('screw slots', '#3c382f').box(x - r * 0.7, y - 2.9, z - 0.6, x + r * 0.7, y - 2.4, z + 0.6);
  };
  const bulb = (x, y, z, r, dir = 1) => {
    const prof = [[0, 0.42], [0.35, 0.45], [0.75, 0.8], [1.25, 1], [1.75, 0.82], [2.05, 0.5], [2.18, 0.12]].map(([k, f]) => [z + dir * k * r, f * r]);
    P('lamps', LAMP).revolve(dir > 0 ? prof : prof.reverse(), x, y, seg(14, 8));
    P('lamp bases', '#b9b4a6').cyl([x, y, z - dir * 8], [x, y, z + dir * 2], r * 0.46, r * 0.46, seg(10, 6));
  };
  /* lamp socket standing on z, with drip dish; returns the top of the socket */
  const socket = (x, y, z) => {
    P('drip dishes', METAL).revolve([[z - 6, 8], [z - 2, 20], [z + 2, 24], [z + 5, 23]], x, y, seg(16, 8));
    P('sockets', PORCELAIN).cyl([x, y, z + 3], [x, y, z + 34], 15, 15, seg(14, 8), 2);
    P('socket collars', METAL).cyl([x, y, z + 14], [x, y, z + 20], 17.5, 17.5, seg(14, 8), 1.5);
    return z + 34;
  };
  /* thin-walled tapered shade with bound rims */
  const shade = (x, y, za, zb, ra, rb) => {
    ring(P('shades', FABRIC), [[za, ra - 0.5], [zb, rb - 0.5], [zb, rb - 2.5], [za, ra - 2.5]], x, y, seg(32, 12));
    torus(P('shade rims', DARK), x, y, za + 2, ra - 1.8, 2, seg(32, 12));
    torus(P('shade rims', DARK), x, y, zb - 2, rb - 1.4, 2, seg(32, 12));
    plan.circle(x, y, ra);
    plan.circle(x, y, rb, 'EQUIP-DETAIL');
    plan.circle(x, y, 15, 'EQUIP-HIDDEN');
  };
  const spider = (x, y, z, R) => {
    for (let i = 0; i < 3; i++) { const a = (2 * Math.PI * i) / 3 + Math.PI / 2; P('shade spiders', DARK).cyl([x, y, z], [x + R * Math.cos(a), y + R * Math.sin(a), z], 1.8, 1.8, seg(6, 5)); }
    torus(P('shade spiders', DARK), x, y, z, 17, 2);
  };

  if (kind === 'diffuser') {
    const a = w / 2, yb = -10, b = d + yb, pw = w - 8;
    P('back plate', PLATE).rbox(cx - pw / 2, yb, z0 + 12, cx + pw / 2, 0, z1 - 12, 4);
    halfShell(P('diffuser', GLASS), [[1, z0 + 12], [1, z1 - 12]], a - 3, b - 3, 4, yb, seg(32, 12));
    for (const [za, zb] of [[z0, z0 + 16], [z1 - 16, z1]]) halfShell(P('bands', METAL), [[0.985, za], [1, za + 2.5], [1, zb - 2.5], [0.985, zb]], a, b, 7, yb, seg(32, 12));
    for (const z of [z0 + 8, z1 - 8]) P('cap nuts', DARK).cyl([cx, -d + 4, z], [cx, -d, z], 5, 3.5, seg(10, 6), 1);
    const two = twoLamps(v.name), zm = two ? z0 + h / 2 : z0 + h * 0.34, ly = yb - b * 0.48, r = Math.min(30, h * 0.095);
    P('lamp bridge', DARK).rbox(cx - 22, yb - 5, zm - 30, cx + 22, yb + 0.5, zm + 30, 2);
    P('lamp bridge', DARK).rbox(cx - 9, ly - 10, zm - 6, cx + 9, yb - 3, zm + 6, 2);
    for (const dir of two ? [1, -1] : [1]) {
      P('sockets', PORCELAIN).cyl([cx, ly, zm + dir * 2], [cx, ly, zm + dir * 38], 15, 15, seg(14, 8), 2);
      bulb(cx, ly, zm + dir * 45, r, dir);
    }
    for (const z of [z0 + 34, z1 - 34]) screw(cx - pw / 2 + 9, yb, z, 3.5), screw(cx + pw / 2 - 9, yb, z, 3.5);
    const arc = (ra, rb) => Array.from({ length: 25 }, (_, k) => { const t = Math.PI * (1 + k / 24); return [cx + ra * Math.cos(t), yb + rb * Math.sin(t)]; });
    plan.poly(arc(a, b));
    plan.poly(arc(a - 7, b - 7), 'EQUIP-DETAIL', false);
    plan.rect(cx - pw / 2, yb, cx + pw / 2, 0);
    plan.circle(cx, ly, r, 'EQUIP-HIDDEN');
  } else if (kind === 'single' || kind === 'double') {
    const n = kind === 'double' ? 2 : 1;
    const R = Math.min(w / (2 * n) - (n > 1 ? 3 : 0), 77), sy = -(d - R);
    const xs = n > 1 ? [cx - w / 2 + R, cx + w / 2 - R] : [cx];
    const pw = n > 1 ? w * 0.62 : w * 0.66, ph = h * (n > 1 ? 0.4 : 0.52);
    P('back plate', PLATE).rbox(cx - pw / 2, -9, z0, cx + pw / 2, 0, z0 + ph, 4);
    P('back plate boss', METAL).rbox(cx - pw / 2 + 12, -17, z0 + 12, cx + pw / 2 - 12, -8, z0 + ph - 12, 4);
    for (const z of [z0 + 6.5, z0 + ph - 6.5]) screw(cx, -9, z, 4);
    const za = z0 + h * 0.5, zb = z0 + h - 24, zs = z0 + h * 0.43;
    for (const x of xs) {
      const xp = n > 1 ? cx + Math.sign(x - cx) * pw * 0.28 : cx, zp = z0 + ph * 0.45;
      P('arm bosses', DARK).cyl([xp, -16, zp], [xp, -25, zp], 17, 13, seg(16, 8), 2);
      P('arms', METAL).sweep(spline([[xp, -22, zp], [(xp + x) / 2, (sy - 22) / 2, zp], [x + (xp - x) * 0.08, sy + 22, zp + 2], [x, sy + 3, zp + 14], [x, sy, zs - 2]]), 6.5, seg(10, 6));
      const top = socket(x, sy, zs);
      bulb(x, sy, top + 8, 27);
      const harp = P('harps', DARK);
      harp.sweep(spline([[x - 15, sy, top - 10], [x - 36, sy, top + 24], [x - 34, sy, top + 58], [x - 14, sy, top + 78], [x, sy, top + 81], [x + 14, sy, top + 78], [x + 34, sy, top + 58], [x + 36, sy, top + 24], [x + 15, sy, top - 10]], seg(3, 2)), 2, seg(6, 5));
      harp.cyl([x, sy, top + 79], [x, sy, zb + 8], 2.5, 2.5, seg(8, 5));
      const rt = R * 0.72;
      shade(x, sy, za, zb, R, rt);
      spider(x, sy, zb - 2.5, rt - 2);
      P('finials', METAL).revolve([[zb - 2, 5], [zb + 4, 9], [zb + 9, 4], [zb + 15, 8], [zb + 20, 6.5], [z1, 1]], x, sy, seg(12, 8));
      plan.line(xp, -17, x, sy, 'EQUIP-DETAIL');
    }
    plan.rect(cx - pw / 2, -17, cx + pw / 2, 0);
  } else if (kind === 'curved' || kind === 'twin') {
    const twin = kind === 'twin';
    const R = twin ? 70 : w / 2, sy = -(d - R);
    const pr = twin ? 70 : w * 0.4, zp = z0 + (twin ? 95 : pr);
    P('back plate', PLATE).cyl([cx, 0, zp], [cx, -10, zp], pr, pr, seg(32, 12), 4);
    P('back plate boss', METAL).cyl([cx, -9, zp], [cx, -19, zp], pr * 0.62, pr * 0.52, seg(28, 12), 4);
    P('arm bosses', DARK).cyl([cx, -18, zp], [cx, -32, zp], 18, 13, seg(16, 8), 3);
    for (const s of [-1, 1]) screw(cx + s * pr * 0.78, -10, zp, 4);
    const hs = twin ? 130 : 135, za = z1 - hs, zs = za - 18;
    const xs = twin ? [cx - w / 2 + R, cx + w / 2 - R] : [cx];
    for (const x of xs) {
      const s = Math.sign(x - cx);
      const path = twin
        ? [[cx + s * 6, -25, zp], [cx + s * 55, -70, zp - 52], [cx + s * 125, -130, zp - 62], [x - s * 8, sy + 8, zp - 20], [x, sy, zs - 4]]
        : [[cx, -28, zp], [cx, -62, zp - 34], [cx, -118, zp - 40], [cx, sy + 8, zp - 4], [x, sy, zs - 4]];
      P('arms', METAL).sweep(spline(path, seg(7, 4)), 7, seg(10, 6));
      P('arm knuckles', DARK).revolve([[zs - 20, 5], [zs - 15, 11], [zs - 9, 7], [zs - 4, 10]], x, sy, seg(12, 8));
      const top = socket(x, sy, zs);
      bulb(x, sy, top + 8, 25);
      shade(x, sy, za, z1, R, R * 0.6);
      spider(x, sy, za + 6, R - 5);
      plan.poly(spline(path, 4).map(([px, py]) => [px, py]), 'EQUIP-DETAIL', false);
    }
    if (twin) P('drop finial', METAL).revolve([[z0, 1], [z0 + 5, 11], [z0 + 12, 7], [z0 + 18, 12], [zp - pr + 3, 6]], cx, -9, seg(14, 8));
    plan.rect(cx - pr, -10, cx + pr, 0);
    plan.rect(cx - pr * 0.62, -19, cx + pr * 0.62, -10, 'EQUIP-DETAIL');
  } else if (kind === 'swing') {
    const R = w / 2, sy = -(d - R), pw = 76, ph = h * 0.68;
    const za = z0 + h * 0.46, zu = z0 + h * 0.44, zl = z0 + h * 0.2, py = -42, ex = 52, ey = -d * 0.5;
    P('back plate', PLATE).rbox(cx - pw / 2, -10, z0, cx + pw / 2, 0, z0 + ph, 4);
    P('back plate boss', METAL).rbox(cx - pw / 2 + 9, -16, z0 + 22, cx + pw / 2 - 9, -9, z0 + ph - 22, 3);
    for (const z of [z0 + 11, z0 + ph - 11]) screw(cx, -10, z, 4.5);
    for (const z of [zl - 18, zu + 18]) {
      P('pivot lugs', DARK).rbox(cx - 13, py, z - 6, cx + 13, -14, z + 6, 3);
      P('pivot lugs', DARK).cyl([cx, py, z - 7], [cx, py, z + 7], 13, 13, seg(14, 8), 2);
    }
    P('pivot pin', METAL).cyl([cx, py, zl - 30], [cx, py, zu + 30], 6.5, 6.5, seg(12, 8), 2);
    for (const z of [zl, zu]) P('pivot sleeves', METAL).cyl([cx, py, z - 11], [cx, py, z + 11], 11, 11, seg(14, 8), 2);
    P('swing arm', METAL).cyl([cx, py, zu], [cx + ex, ey, zu], 7, 7, seg(12, 8));
    P('arm brace', METAL).cyl([cx, py, zl], [cx + ex * 0.84, py + (ey - py) * 0.84, zu - 3], 5, 5, seg(10, 6));
    P('elbow joint', DARK).cyl([cx + ex, ey, zu - 20], [cx + ex, ey, zu + 20], 14, 14, seg(18, 8), 3);
    P('elbow joint', DARK).cyl([cx + ex, ey, zu + 19], [cx + ex, ey, zu + 27], 6, 6, seg(10, 6), 2);
    P('forearm', METAL).sweep(spline([[cx + ex, ey, zu - 8], [cx + ex * 0.6, ey + (sy - ey) * 0.4, zu - 8], [cx + 5, sy + 24, zu - 8], [cx, sy + 3, zu + 2], [cx, sy, za - 6]]), 7, seg(10, 6));
    const top = socket(cx, sy, za);
    P('switch knob', DARK).cyl([cx + 14, sy, za + 10], [cx + 34, sy, za + 10], 3, 3, seg(8, 5));
    P('switch knob', DARK).cyl([cx + 32, sy, za + 10], [cx + 42, sy, za + 10], 7, 7, seg(12, 8), 2);
    bulb(cx, sy, top + 8, 27);
    shade(cx, sy, za + 6, z1, R, R * 0.62);
    spider(cx, sy, za + 12, R - 5);
    plan.rect(cx - pw / 2, -16, cx + pw / 2, 0);
    plan.circle(cx, py, 13);
    plan.line(cx, py, cx + ex, ey, 'EQUIP-DETAIL');
    plan.line(cx + ex, ey, cx, sy, 'EQUIP-DETAIL');
    plan.circle(cx + ex, ey, 14, 'EQUIP-DETAIL');
    plan.arc(cx, py, py - sy, 180, 360, 'EQUIP-SWING');
  } else if (kind === 'up') {
    const yb = -8, a = w / 2 - 3, b = d + yb - 3, H = h - 8, n = seg(10, 5);
    const prof = [[0, z0 + 8, z0 + 14], [0.24, z0 + 9, z0 + 15]];
    for (let k = 1; k <= n; k++) { const t = (k / n) * Math.PI / 2; prof.push([0.24 + 0.76 * Math.sin(t), z0 + 9 + (H - 9) * (1 - Math.cos(t))]); }
    prof[prof.length - 1] = [1, z0 + H];
    halfShell(P('bowl', '#e4ded0'), prof, a, b, 5, yb, seg(32, 12));
    halfShell(P('rim band', METAL), [[0.985, z0 + H - 3], [1, z0 + H], [1, z1 - 2], [0.985, z1]], w / 2, d + yb, 9, yb, seg(32, 12));
    halfShell(P('bottom boss', METAL), [[0.05, z0], [0.8, z0 + 2], [1, z0 + 8], [0.7, z0 + 13]], a * 0.27, b * 0.27, 6, yb, seg(16, 8));
    /* the back plate follows the bowl's back edge, so the shell seats on it */
    const edge = prof.filter(([, z]) => z > z0 + 20 && z < z1 - 16).map(([f, z]) => [a * f - 2, z]);
    const back = [...edge, [a - 3, z1 - 14]];
    P('back plate', PLATE).extrude([...back.map(([x, z]) => [cx + x, z]), ...back.map(([x, z]) => [cx - x, z]).reverse()], 'y', yb, 0);
    const bw = a - 2;
    for (const s of [-1, 1]) screw(cx + s * w * 0.24, yb, z1 - 36, 4);
    const zl = z0 + h * 0.56, ly = yb - b * 0.4;
    P('lamp bracket', DARK).rbox(cx - 52, ly - 12, zl - 22, cx - 30, yb + 0.5, zl - 12, 2);
    P('sockets', PORCELAIN).rbox(cx - 52, ly - 16, zl - 18, cx - 26, ly + 16, zl + 16, 4);
    P('lamp bases', '#b9b4a6').cyl([cx - 28, ly, zl], [cx - 14, ly, zl], 13, 13, seg(12, 8), 1);
    P('lamps', LAMP).cyl([cx - 15, ly, zl], [cx + 55, ly, zl], 18, 18, seg(16, 8), 14, seg(4, 2));
    const half = (ra, rb) => Array.from({ length: 25 }, (_, k) => { const t = Math.PI * (1 + k / 24); return [cx + ra * Math.cos(t), yb + rb * Math.sin(t)]; });
    plan.poly(half(w / 2, d + yb));
    plan.poly(half(w / 2 - 9, d + yb - 9), 'EQUIP-DETAIL', false);
    plan.rect(cx - bw, yb, cx + bw, 0);
    plan.rect(cx - 52, ly - 18, cx + 55, ly + 18, 'EQUIP-DETAIL');
  } else {
    const R = 31, hy = -(d - R), hz = z1 - R, L = w / 2, pw = 140, ph = Math.min(90, h * 0.6);
    P('back plate', PLATE).rbox(cx - pw / 2, -12, z0, cx + pw / 2, 0, z0 + ph, 5);
    P('back plate boss', METAL).rbox(cx - pw / 2 + 18, -19, z0 + 14, cx + pw / 2 - 18, -11, z0 + ph - 14, 3.5);
    for (const s of [-1, 1]) screw(cx + s * (pw / 2 - 9), -12, z0 + ph / 2, 4);
    P('switch knob', DARK).cyl([cx, -18, z0 + ph * 0.36], [cx, -32, z0 + ph * 0.36], 8, 8, seg(14, 8), 2);
    /* hood: a curved shell open toward the picture (down and back); section in (y, z), angles from +y */
    const n = seg(22, 10), a0 = -5, a1 = 232;
    const arc = (r) => Array.from({ length: n + 1 }, (_, k) => { const t = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180; return [hy + r * Math.cos(t), hz + r * Math.sin(t)]; });
    P('hood', METAL).extrude([...arc(R), ...arc(R - 2.5).reverse()], 'x', cx - L + 7, cx + L - 7);
    for (const s of [-1, 1]) {
      P('hood end caps', DARK).cyl([cx + s * (L - 8), hy, hz], [cx + s * L, hy, hz], R, R, seg(24, 10), 2.5);
      P('lamp holders', PORCELAIN).cyl([cx + s * (L - 7), hy, hz], [cx + s * (L - 28), hy, hz], 12, 12, seg(12, 8), 1.5);
      const x = cx + s * 45, jy = hy + R + 5;
      P('arm bosses', DARK).cyl([x, -18, z0 + ph * 0.66], [x, -27, z0 + ph * 0.66], 10, 8, seg(12, 8), 1.5);
      P('arms', METAL).sweep(spline([[x, -24, z0 + ph * 0.66], [x, -d * 0.3, z0 + ph * 0.72], [x, -d * 0.45, hz - 4], [x, -d * 0.56, hz + 6], [x, jy, hz]], seg(7, 4)), 5.5, seg(10, 6));
      P('swivel joints', DARK).cyl([x - 11, jy, hz], [x + 11, jy, hz], 8, 8, seg(12, 8), 2);
      P('swivel joints', DARK).rbox(x - 7, hy + R - 4, hz - 6, x + 7, jy, hz + 6, 2);
      plan.line(x, -19, x, hy + R, 'EQUIP-DETAIL');
    }
    P('lamps', LAMP).cyl([cx - L + 28, hy, hz], [cx + L - 28, hy, hz], 10, 10, seg(14, 8), 3);
    plan.rect(cx - pw / 2, -19, cx + pw / 2, 0);
    plan.rect(cx - L, -d, cx + L, hy + R);
    for (const s of [-1, 1]) plan.line(cx + s * (L - 8), -d, cx + s * (L - 8), hy + R, 'EQUIP-DETAIL');
    plan.rect(cx - L + 28, hy - 10, cx + L - 28, hy + 10, 'EQUIP-HIDDEN');
  }
  return finish(v, { mesh, plan, description: TEXT[kind](v) });
}
