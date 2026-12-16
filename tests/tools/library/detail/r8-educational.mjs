/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, educational: more classroom fixtures, school laboratory apparatus, teaching models and play equipment. Original geometry; generic by type and size class. */
import { fam, cab, tbl, pull } from './r4-kit.mjs';

const IN = 25.4, m = Math, PI = m.PI;

// ------------------------------------------------------------------------------------------ helpers (copied from earlier rounds)
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
const trun = (a, pts, r, seg = 8) => a.tube(pts, pts.map(() => r), seg);
function ring(a, cx, cy, z, R, r, n = 18, seg = 5) { const pts = []; for (let i = 0; i <= n; i++) { const t = (2 * PI * i) / n; pts.push([cx + R * m.cos(t), cy + R * m.sin(t), z]); } trun(a, pts, r, seg); }
function ringXZ(a, cx, cz, y, R, r, n = 18, seg = 5) { const pts = []; for (let i = 0; i <= n; i++) { const t = (2 * PI * i) / n; pts.push([cx + R * m.cos(t), y, cz + R * m.sin(t)]); } trun(a, pts, r, seg); }
function ringYZ(a, x, cy, cz, Ry, Rz, r, n = 18, seg = 5) { const pts = []; for (let i = 0; i <= n; i++) { const t = (2 * PI * i) / n; pts.push([x, cy + Ry * m.cos(t), cz + Rz * m.sin(t)]); } trun(a, pts, r, seg); }
function sph(a, x, y, z, r, nu = 12, nv = 7) { a.ell(x, y, z, r, r, r, nu, nv); }
/** a drawer or door front panel with a bar pull */
function drw(a, x0, x1, z0, z1, yf) { a.box(x0, yf, z0, x1, yf + 18, z1); pull(a, 'bar', (x0 + x1) / 2, (z0 + z1) / 2, yf); }
const rnd = (i) => { const s = m.sin(i * 12.9898 + 4.1414) * 43758.5453; return s - m.floor(s); };
const rot = (pts, cx, cz, ang) => pts.map(([x, z]) => [cx + (x - cx) * m.cos(ang) - (z - cz) * m.sin(ang), cz + (x - cx) * m.sin(ang) + (z - cz) * m.cos(ang)]);
/** a gear outline in the x-z plane */
function gearPoly(cx, cz, ro, rr, N) { const s = (2 * PI) / N, pts = []; for (let t = 0; t < N; t++) { const a0 = s * t; for (const [r, k] of [[rr, 0], [ro, 0.15], [ro, 0.45], [rr, 0.6]]) pts.push([cx + r * m.cos(a0 + k * s), cz + r * m.sin(a0 + k * s)]); } return pts; }
/** a cabinet carcass with toe and door fronts */
function carcass(a, x0, x1, yf, z0, z1, toe, nd) {
  a.box(x0, yf + 20, z0 + toe, x1, 0, z1); a.box(x0, yf + 95, z0, x1, 0, z0 + toe); a.line(x0, yf + 95, x1, yf + 95, 'EQUIP-HIDDEN');
  const dw = (x1 - x0) / nd;
  for (let i = 0; i < nd; i++) { drw(a, x0 + i * dw + 4, x0 + (i + 1) * dw - 4, z0 + toe + 10, z1 - 40, yf); if (i) a.line(x0 + i * dw, yf, x0 + i * dw, yf + 20, 'EQUIP-DETAIL'); }
}

// ------------------------------------------------------------------------------------------ classroom
const classroom = [
  fam({ cat: 'educational/classroom', title: 'Generic height-adjustable student desk',
    desc: (v) => `Student desk with a ${v.w} x ${v.d} in top${v.groove ? ' and a raised pen lip along the back edge' : ''}, an open book box under the top (base, back and two ends) and two tube side frames with floor runners, glides and a clamp collar on each leg for the height adjustment.`,
    vs: [['24 x 18 in, 22 in high', 24, 18, 22, 0, {}], ['24 x 18 in, 26 in high', 24, 18, 26, 0, {}], ['28 x 20 in, 29 in high', 28, 20, 29, 0, {}], ['28 x 20 in, 30 in high, pen lip', 28, 20, 30, 0, { groove: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1 } = a, tT = 24, topZ = Z1 - tT, mid = Z0 + (topZ - Z0) * 0.45;
      a.outline();
      a.box(X0, YF, topZ, X1, 0, v.groove ? Z1 - 8 : Z1); a.rect(X0 + 12, YF + 12, X1 - 12, -12, 'EQUIP-DETAIL');
      if (v.groove) { a.box(X0, -26, Z1 - 8, X1, 0, Z1); a.line(X0, -60, X1, -60, 'EQUIP-DETAIL'); }
      for (const sx of [X0 + 70, X1 - 70]) {
        trun(a, [[sx, YF + 90, Z0 + 14], [sx, YF + 90, mid]], 17, 8); trun(a, [[sx, -90, Z0 + 14], [sx, -90, mid]], 17, 8);
        trun(a, [[sx, YF + 90, mid], [sx, YF + 90, topZ]], 13, 8); trun(a, [[sx, -90, mid], [sx, -90, topZ]], 13, 8);
        a.cyl(sx, YF + 90, mid - 20, mid + 20, 22, 10); a.cyl(sx, -90, mid - 20, mid + 20, 22, 10);
        trun(a, [[sx, YF + 90, Z0 + 14], [sx, -90, Z0 + 14]], 15, 8); a.box(sx - 24, YF + 66, Z0, sx + 24, YF + 114, Z0 + 14); a.box(sx - 24, -114, Z0, sx + 24, -66, Z0 + 14);
        a.rect(sx - 24, YF + 66, sx + 24, YF + 114, 'EQUIP-HIDDEN'); a.rect(sx - 24, -114, sx + 24, -66, 'EQUIP-HIDDEN');
      }
      const bz = topZ - 110;
      a.box(X0 + 120, YF + 130, bz, X1 - 120, -40, bz + 14); a.box(X0 + 120, -54, bz, X1 - 120, -40, topZ); a.box(X0 + 120, YF + 130, bz, X0 + 134, -40, topZ); a.box(X1 - 134, YF + 130, bz, X1 - 120, -40, topZ);
      a.rect(X0 + 120, YF + 130, X1 - 120, -40, 'EQUIP-HIDDEN');
      a.log('Added the top, the book box, two tube side frames with clamp collars, runners and glides (plan and 3D).');
    } }),
  fam({ cat: 'educational/classroom', title: 'Generic wall pinboard with notices',
    desc: (v) => `Wall-mounted cork pinboard ${v.w} x ${v.h} in with an aluminium-style frame, a recessed cork face and ${v.n} paper notices held by pins.`,
    vs: [['36 x 24 in', 36, 1.5, 24, 42, { n: 4 }], ['48 x 36 in', 48, 1.5, 36, 36, { n: 7 }], ['72 x 36 in', 72, 1.5, 36, 36, { n: 11 }], ['96 x 48 in', 96, 1.5, 48, 30, { n: 15 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1 } = a, fT = 28;
      a.outline(); a.rect(X0 + fT, YF + 4, X1 - fT, -4, 'EQUIP-DETAIL');
      a.box(X0, YF, Z0, X1, 0, Z0 + fT); a.box(X0, YF, Z1 - fT, X1, 0, Z1); a.box(X0, YF, Z0, X0 + fT, 0, Z1); a.box(X1 - fT, YF, Z0, X1, 0, Z1);
      a.box(X0 + fT, YF + 8, Z0 + fT, X1 - fT, 0, Z1 - fT);
      const iw = X1 - X0 - 2 * fT, ih = Z1 - Z0 - 2 * fT;
      for (let i = 0; i < v.n; i++) {
        const sw = 150 + rnd(i * 3 + 1) * 120, sh = 190 + rnd(i * 3 + 2) * 130, x = X0 + fT + 40 + rnd(i * 5) * (iw - sw - 80), z = Z0 + fT + 30 + rnd(i * 7 + 2) * (ih - sh - 60);
        a.box(x, YF + 2, z, x + sw, YF + 8, z + sh); a.ycyl(YF, YF + 3, x + sw / 2, z + sh - 22, 7, 8); a.ycyl(YF, YF + 3, x + 20, z + 20, 5, 6);
      }
      a.log('Added the frame, the recessed cork face, ' + v.n + ' notices and their pins (plan and 3D).');
    } }),
  fam({ cat: 'educational/classroom', title: 'Generic wall chalkboard with chalk tray',
    desc: (v) => `Wall chalkboard ${v.w} x ${v.h} in with a slim frame${v.split ? ', a centre joint between two panels' : ''}, and a deep chalk tray along the bottom edge holding chalk sticks and a felt eraser.`,
    vs: [['48 x 36 in', 48, 3, 36, 36, {}], ['72 x 36 in, two panels', 72, 3, 36, 36, { split: true }], ['96 x 48 in, two panels', 96, 3, 48, 30, { split: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, fT = 30;
      a.outline(); a.box(X0, -30, Z0, X1, 0, Z1);
      a.box(X0, -34, Z0 + 70, X1, -30, Z1); a.box(X0, -34, Z1 - fT, X1, 0, Z1); a.box(X0, -34, Z0 + 70, X0 + fT, 0, Z1); a.box(X1 - fT, -34, Z0 + 70, X1, 0, Z1);
      a.rect(X0 + fT, -34, X1 - fT, 0, 'EQUIP-DETAIL');
      if (v.split) { a.box(cx - 10, -36, Z0 + 70, cx + 10, -30, Z1 - fT); a.line(cx, YF, cx, 0, 'EQUIP-DETAIL'); }
      a.box(X0 + fT, YF + 10, Z0, X1 - fT, -30, Z0 + 28); a.box(X0 + fT, YF, Z0, X1 - fT, YF + 10, Z0 + 52);
      for (let i = 0; i < 4; i++) a.xcyl(X0 + 140 + i * 40, X0 + 140 + i * 40 + 70 + (i % 2) * 20, YF + 60 + i * 12, Z0 + 40, 7, 6);
      a.box(X1 - 330, YF + 40, Z0 + 28, X1 - 130, YF + 100, Z0 + 70);
      a.log('Added the framed slate, ' + (v.split ? 'the centre joint, ' : '') + 'the deep chalk tray with chalk and the eraser (plan and 3D).');
    } }),
  fam({ cat: 'educational/classroom', title: 'Generic classroom supply cabinet',
    desc: (v) => `Floor cabinet ${v.w} x ${v.d} x ${v.h} in with ${v.doors} ${v.glass ? 'glazed ' : ''}doors, ${v.sh} adjustable shelves, a recessed toe kick, bar pulls and a lock cylinder.`,
    vs: [['30 x 18 x 42 in, 2 doors', 30, 18, 42, 0, { doors: 2, sh: 1 }], ['36 x 18 x 72 in, 2 doors', 36, 18, 72, 0, { doors: 2, sh: 4 }], ['48 x 18 x 72 in, 4 doors', 48, 18, 72, 0, { doors: 4, sh: 4 }], ['36 x 24 x 84 in, glazed doors', 36, 24, 84, 0, { doors: 2, sh: 5, glass: true }]],
    build: (a, v) => {
      cab(a, { doors: v.doors, shelves: v.sh, toe: 70, pull: 'bar', lock: true, glass: !!v.glass });
      a.log('Added the carcass, ' + v.doors + ' doors with pulls and lock, the shelves and the toe kick (plan and 3D).');
    } }),
  fam({ cat: 'educational/classroom', title: 'Generic school computer workstation',
    desc: (v) => `Computer desk ${v.w} in wide on two panel ends with a modesty panel, ${v.n} flat monitor${v.n > 1 ? 's' : ''} on round-foot stands, a keyboard and mouse, and a tower case standing under the top.`,
    vs: [['48 in, one monitor', 48, 24, 46, 0, { n: 1 }], ['60 in, two monitors', 60, 24, 46, 0, { n: 2 }], ['72 in, two monitors, 30 in deep', 72, 30, 46, 0, { n: 2 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, deskZ = Z0 + 29 * IN;
      const t = new Proxy(a, { get: (o, k) => k === 'Z1' ? deskZ : o[k] });
      tbl(t, { base: 'panels', topT: 32 });
      a.box(X1 - 60 - 19 - 220, -520, Z0 + 20, X1 - 60 - 19 - 20, -90, Z0 + 440); a.rect(X1 - 60 - 19 - 220, -520, X1 - 60 - 19 - 20, -90, 'EQUIP-HIDDEN');
      for (let i = 0; i < v.n; i++) {
        const x = v.n === 1 ? cx : cx + (i - 0.5) * 560, y = YF + (-YF) * 0.28;
        a.cyl(x, y, deskZ, deskZ + 14, 90, 14); trun(a, [[x, y, deskZ + 14], [x, y, deskZ + 150]], 16, 8);
        a.box(x - 260, y - 14, deskZ + 150, x + 260, y + 14, deskZ + 150 + 330); a.box(x - 245, y - 18, deskZ + 163, x + 245, y - 14, deskZ + 317 + 163); a.rect(x - 260, y - 14, x + 260, y + 14, 'EQUIP-DETAIL');
      }
      a.box(cx - 220, YF + 80, deskZ, cx + 160, YF + 250, deskZ + 22); a.box(cx + 220, YF + 120, deskZ, cx + 270, YF + 190, deskZ + 28);
      a.log('Added the desk, the modesty panel, the tower case, ' + v.n + ' monitor(s) on stands, the keyboard and the mouse (plan and 3D).');
    } }),
  fam({ cat: 'educational/classroom', title: 'Generic round activity table with child stools',
    desc: (v) => `Round activity table ${v.td} in across at ${v.th} in high on a single pedestal, with ${v.n} round-seat stools standing around it on three tube legs each.`,
    vs: [['36 in table, 4 stools', 56, 56, 22, 0, { td: 36, th: 22, n: 4, sh: 12 }], ['42 in table, 5 stools', 62, 62, 22, 0, { td: 42, th: 22, n: 5, sh: 12 }], ['48 in table, 6 stools', 68, 68, 22, 0, { td: 48, th: 22, n: 6, sh: 12 }], ['48 in table, 26 in high, 6 tall stools', 68, 68, 26, 0, { td: 48, th: 26, n: 6, sh: 15 }]],
    build: (a, v) => {
      const { Z0, cx, cy } = a, R = (v.td * IN) / 2, zT = Z0 + v.th * IN;
      a.ell(cx, cy, zT - 17, R, R, 17, 28, 4); a.cone(cx, cy, Z0 + 30, zT - 34, 85, 60, 14); a.ell(cx, cy, Z0 + 15, R * 0.4, R * 0.4, 15, 18, 4);
      a.circ(cx, cy, R); a.circ(cx, cy, R - 25, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.4, 'EQUIP-HIDDEN');
      for (let i = 0; i < v.n; i++) {
        const t = (2 * PI * i) / v.n + 0.3, sx = cx + (R + 100) * m.cos(t), sy = cy + (R + 100) * m.sin(t), sz = Z0 + v.sh * IN;
        a.ell(sx, sy, sz - 15, 150, 150, 15, 16, 4); a.circ(sx, sy, 150);
        for (let k = 0; k < 3; k++) { const q = t + (2 * PI * k) / 3 + 0.5; trun(a, [[sx + 100 * m.cos(q), sy + 100 * m.sin(q), Z0], [sx + 70 * m.cos(q), sy + 70 * m.sin(q), sz - 30]], 11, 6); }
        ring(a, sx, sy, Z0 + (sz - Z0) * 0.4, 88, 6, 14, 4);
      }
      a.log('Added the round top on its pedestal and ' + v.n + ' round-seat stools with ring braces (plan and 3D).');
    } }),
  fam({ cat: 'educational/classroom', title: 'Generic wall coat hook rail',
    desc: (v) => `Wall rail ${v.w} in long with ${v.n} double-bend hooks tipped with round knobs${v.shelf ? ', and a hat shelf above on two brackets' : ''}.`,
    vs: [['24 in, 4 hooks', 24, 4, 8, 44, { n: 4 }], ['36 in, 6 hooks', 36, 4, 8, 44, { n: 6 }], ['48 in, 8 hooks', 48, 4, 8, 44, { n: 8 }], ['48 in, 8 hooks with hat shelf', 48, 8, 18, 44, { n: 8, shelf: true }], ['72 in, 12 hooks with hat shelf', 72, 8, 18, 44, { n: 12, shelf: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1 } = a;
      a.outline(); a.box(X0, -20, Z0, X1, 0, Z0 + 90); a.rect(X0, -20, X1, 0, 'EQUIP-DETAIL');
      for (let i = 0; i < v.n; i++) {
        const x = X0 + (a.W * (i + 0.5)) / v.n, z = Z0 + 50;
        trun(a, [[x, -20, z], [x, -90, z], [x, -110, z + 20], [x, -112, z + 50]], 7, 6); sph(a, x, -112, z + 56, 14, 8, 5); a.circ(x, -100, 14, 'EQUIP-DETAIL');
      }
      if (v.shelf) {
        const zs = Z1 - 18; a.box(X0, YF, zs, X1, 0, Z1); a.rect(X0, YF, X1, 0, 'EQUIP-DETAIL');
        for (const x of [X0 + 80, X1 - 80]) { a.box(x - 8, -20, Z0 + 150, x + 8, 0, zs); a.box(x - 8, -170, Z0 + 150, x + 8, -20, Z0 + 166); trun(a, [[x, -20, zs], [x, -170, Z0 + 158]], 7, 6); }
      }
      a.log('Added the rail, ' + v.n + ' knobbed hooks' + (v.shelf ? ' and the hat shelf on brackets' : '') + ' (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ laboratory
const laboratory = [
  fam({ cat: 'educational/laboratory', title: 'Generic lab bench sink unit with gooseneck tap',
    desc: (v) => `Sink bench ${v.w} in wide at 36 in counter height: a base cabinet with ${v.dn} doors on a toe kick, a counter with ${v.s} rimmed basin${v.s > 1 ? 's' : ''} and drains, a back splash and a gooseneck tap${v.s > 1 ? ' at each basin' : ''}.`,
    vs: [['36 in, one basin', 36, 24, 54, 0, { s: 1, dn: 2 }], ['48 in, one basin', 48, 24, 54, 0, { s: 1, dn: 3 }], ['60 in, two basins', 60, 24, 54, 0, { s: 2, dn: 4 }], ['72 in, two basins', 72, 24, 54, 0, { s: 2, dn: 4 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1 } = a, ch = 36 * IN, sl = 35;
      a.outline(); carcass(a, X0, X1, YF, Z0, Z0 + ch - sl, 70, v.dn);
      a.box(X0, YF, Z0 + ch - sl, X1, 0, Z0 + ch); a.box(X0, -30, Z0 + ch, X1, 0, Z0 + ch + 150);
      for (let i = 0; i < v.s; i++) {
        const xs = X0 + (a.W * (i + 0.5)) / v.s, bw = 190, bd = 220;
        a.box(xs - bw, -bd - 270, Z0 + ch, xs + bw, -bd - 250, Z0 + ch + 14); a.box(xs - bw, -bd - 270, Z0 + ch, xs - bw + 20, -90, Z0 + ch + 14); a.box(xs + bw - 20, -bd - 270, Z0 + ch, xs + bw, -90, Z0 + ch + 14); a.box(xs - bw, -110, Z0 + ch, xs + bw, -90, Z0 + ch + 14);
        a.rect(xs - bw, -bd - 270, xs + bw, -90, 'EQUIP-DETAIL'); a.circ(xs, -bd - 100, 28, 'EQUIP-DETAIL'); a.cyl(xs, -bd - 100, Z0 + ch, Z0 + ch + 6, 28, 12);
        const zc = Z0 + ch;
        a.cyl(xs, -70, zc, zc + 30, 28, 10); a.tube([[xs, -70, zc + 30], [xs, -70, zc + 320], [xs, -110, zc + 395], [xs, -230, zc + 405], [xs, -290, zc + 340]], [14, 14, 13, 13, 12], 8); a.circ(xs, -70, 28, 'EQUIP-DETAIL');
        a.box(xs - 4, -70, zc + 60, xs + 4, -30, zc + 70); a.xcyl(xs + 40, xs + 110, -50, zc + 80, 8, 6);
      }
      a.log('Added the base cabinet with doors, the counter, ' + v.s + ' rimmed basin(s), the back splash and the gooseneck tap(s) (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic micropipette stand with pipettes',
    desc: (v) => v.lin ? `Linear micropipette rack: a base bar, two upright end plates, a slotted rail and ${v.n} micropipettes hung by their shoulders, each with a grip, a push button and a tip.` : `Carousel micropipette stand: a round base, a centre post, a round plate with ${v.n} holes and ${v.n} micropipettes hung by their shoulders, each with a grip, a push button and a tip.`,
    vs: [['carousel for 6', 11, 11, 21, 0, { n: 6 }], ['carousel for 12', 11, 11, 21, 0, { n: 12 }], ['linear rack for 6', 16, 6, 21, 0, { n: 6, lin: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, cx, cy } = a, zp = Z0 + 305;
      const pip = (x, y) => { trun(a, [[x, y, zp - 110], [x, y, zp - 30]], 3.5, 6); a.cone(x, y, zp - 30, zp + 90, 7, 11, 8); a.cyl(x, y, zp + 90, zp + 190, 15, 10); a.cyl(x, y, zp + 190, zp + 205, 8, 8); };
      if (v.lin) {
        a.outline('EQUIP-DETAIL'); a.box(X0, YF, Z0, X1, 0, Z0 + 18); a.box(X0 + 10, YF + 20, Z0 + 18, X0 + 30, -20, zp + 20); a.box(X1 - 30, YF + 20, Z0 + 18, X1 - 10, -20, zp + 20);
        a.box(X0 + 30, cy - 30, zp - 12, X1 - 30, cy + 30, zp); a.rect(X0 + 30, cy - 30, X1 - 30, cy + 30);
        for (let i = 0; i < v.n; i++) { const x = X0 + 70 + ((a.W - 140) * (i + 0.5)) / v.n; pip(x, cy); a.circ(x, cy, 15, 'EQUIP-DETAIL'); }
      } else {
        a.cyl(cx, cy, Z0, Z0 + 14, 125, 24); a.cyl(cx, cy, Z0 + 14, zp + 190, 9, 10); sph(a, cx, cy, zp + 200, 14, 8, 5); a.cyl(cx, cy, zp - 15, zp, 125, 28);
        a.circ(cx, cy, 125); a.circ(cx, cy, 9, 'EQUIP-DETAIL');
        for (let i = 0; i < v.n; i++) { const t = (2 * PI * i) / v.n, x = cx + 98 * m.cos(t), y = cy + 98 * m.sin(t); pip(x, y); a.circ(x, y, 15, 'EQUIP-DETAIL'); }
      }
      a.log('Added the stand, the ' + (v.lin ? 'slotted rail' : 'carousel plate') + ' and ' + v.n + ' micropipettes with grips, buttons and tips (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic titration burette stand',
    desc: (v) => `Burette stand: a flat base plate, an upright rod, a boss head and clamp arm, ${v.n} graduated burette${v.n > 1 ? 's' : ''} with a funnel top, a stopcock and a tip${v.fl ? ', a white tile and a conical flask under the tip' : ''}.`,
    vs: [['single burette', 12, 8, 37, 0, { n: 1 }], ['twin burettes', 16, 8, 37, 0, { n: 2 }], ['single burette with tile and flask', 12, 8, 37, 0, { n: 1, fl: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx, cy } = a, rx = X0 + 60;
      a.outline('EQUIP-DETAIL'); a.box(X0, YF, Z0, X1, 0, Z0 + 20); a.rect(X0, YF, X1, 0);
      a.cyl(rx, cy, Z0 + 20, Z1 - 20, 8, 10); a.circ(rx, cy, 8, 'EQUIP-DETAIL');
      const arm = (z) => { a.box(rx - 16, cy - 16, z - 16, rx + 16, cy + 16, z + 16); a.xcyl(rx, rx + 70 + v.n * 100, cy, z, 6, 8); };
      arm(Z0 + 640); arm(Z0 + 400);
      for (let i = 0; i < v.n; i++) {
        const bx = rx + 100 + i * 100;
        a.tube([[bx, cy, Z0 + 235], [bx, cy, Z0 + 860]], [9, 9], 10); a.cone(bx, cy, Z0 + 860, Z0 + 905, 9, 24, 10); a.box(bx - 24, cy - 3, Z0 + 905, bx + 24, cy + 3, Z0 + 909);
        a.cone(bx, cy, Z0 + 235, Z0 + 190, 9, 3, 8); a.xcyl(bx - 22, bx + 22, cy, Z0 + 250, 6, 6); a.box(bx + 22, cy - 8, Z0 + 242, bx + 52, cy + 8, Z0 + 258);
        a.cone(bx, cy, Z0 + 190, Z0 + 150, 3, 1.5, 6); a.circ(bx, cy, 9, 'EQUIP-DETAIL');
        if (v.fl || v.n === 2) { const f = bx; a.cone(f, cy, Z0 + 20, Z0 + 55, 70, 62, 14); a.cone(f, cy, Z0 + 55, Z0 + 125, 62, 14, 14); a.cyl(f, cy, Z0 + 125, Z0 + 150, 14, 10); a.circ(f, cy, 70, 'EQUIP-DETAIL'); }
      }
      if (v.fl) { a.box(rx + 40, cy - 60, Z0 + 20, rx + 230, cy + 60, Z0 + 24); }
      a.log('Added the base, the rod and clamp arms, ' + v.n + ' burette(s) with stopcocks' + (v.fl ? ', the tile and the flask' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic school oscilloscope',
    desc: (v) => `Bench oscilloscope with a ${v.crt ? 'deep tube-style' : 'shallow flat-panel'} body, a carry handle, a screen with a raised bezel, a column of control knobs, ${v.ch} channel input connectors, a power switch and four feet.`,
    vs: [['2-channel, 12 x 14 x 6 in', 12, 14, 6, 0, { ch: 2 }], ['4-channel, 14 x 16 x 7 in', 14, 16, 7, 0, { ch: 4 }], ['2-channel, tube style, 12 x 20 x 9 in', 12, 20, 9, 0, { ch: 2, crt: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W } = a, hz = Z1 - 28;
      a.outline(); a.box(X0, YF + 50, Z0 + 14, X1, 0, hz); a.box(X0, YF + 12, Z0 + 14, X1, YF + 50, hz);
      for (const x of [X0 + 30, X1 - 60]) for (const y of [YF + 30, -60]) a.box(x, y, Z0, x + 30, y + 30, Z0 + 14);
      trun(a, [[X0 + 70, YF + 70, hz], [X0 + 70, YF + 70, Z1 - 8], [X1 - 70, YF + 70, Z1 - 8], [X1 - 70, YF + 70, hz]], 10, 8);
      const sx0 = X0 + 40, sx1 = X0 + W * 0.62, sz0 = Z0 + 55, sz1 = hz - 20;
      a.box(sx0 - 10, YF, sz0 - 10, sx1 + 10, YF + 12, sz0); a.box(sx0 - 10, YF, sz1, sx1 + 10, YF + 12, sz1 + 10); a.box(sx0 - 10, YF, sz0, sx0, YF + 12, sz1); a.box(sx1, YF, sz0, sx1 + 10, YF + 12, sz1); a.box(sx0, YF + 4, sz0, sx1, YF + 12, sz1);
      a.rect(sx0, YF, sx1, YF + 12, 'EQUIP-DETAIL');
      const kx = [X0 + W * 0.72, X0 + W * 0.88];
      const kp = (hz - Z0 - 70) / 3, kr = m.min(14, kp * 0.35); for (let r = 0; r < 4; r++) for (const x of kx) { a.ycyl(YF, YF + 12, x, hz - 28 - r * kp, kr, 10); a.circ(x, YF + 6, kr, 'EQUIP-DETAIL'); }
      for (let i = 0; i < v.ch; i++) { const x = sx0 + 40 + i * ((sx1 - sx0 - 80) / m.max(1, v.ch - 1)); a.ycyl(YF, YF + 12, x, Z0 + 30, 10, 8); }
      a.log('Added the body, bezel and screen, knobs, ' + v.ch + ' input connectors, the handle and feet (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic Van de Graaff demonstration generator',
    desc: (v) => `Static electricity demonstrator: a motor housing on a flat base plate, an insulating column, a ${v.dome} in diameter top dome and, beside it, a discharger sphere on a thin rod and a small foot.`,
    vs: [['8 in dome', 21, 8, 30, 0, { R: 102 }], ['12 in dome', 25, 12, 36, 0, { R: 152 }], ['18 in dome', 31, 19, 48, 0, { R: 229 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cy } = a, R = v.R, gx = X0 + R + 10, dome = Math.round((2 * R) / IN);
      v.dome = dome;
      a.outline('EQUIP-DETAIL'); a.box(gx - 130, cy - 110, Z0, gx + 130, cy + 110, Z0 + 90); a.cyl(gx, cy, Z0 + 90, Z1 - 2 * R, 55, 16); a.cone(gx, cy, Z1 - 2 * R, Z1 - 2 * R + 40, 55, 70, 14);
      a.ell(gx, cy, Z1 - R, R, R, R, 22, 12); a.circ(gx, cy, R); a.rect(gx - 130, cy - 110, gx + 130, cy + 110, 'EQUIP-DETAIL');
      const dx = X1 - 70, dz = Z0 + 90 + 250;
      a.cyl(dx, cy, Z0, Z0 + 14, 55, 14); a.cyl(dx, cy, Z0 + 14, dz, 6, 8); sph(a, dx, cy, dz + 40, 40, 12, 7); a.circ(dx, cy, 40);
      a.xcyl(gx + 130, dx, cy, Z0 + 40, 4, 6);
      a.log('Added the base and motor housing, the column, the ' + dome + ' in dome and the discharger sphere (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic bench power supply',
    desc: (v) => `Bench power supply with a vented case, a handle, ${v.n} output channel${v.n > 1 ? 's' : ''} each with a round meter, a voltage knob, a current knob and two terminal posts, a power switch and four feet.`,
    vs: [['single output, 8 x 12 x 5 in', 8, 12, 5, 0, { n: 1 }], ['dual output, 12 x 14 x 6 in', 12, 14, 6, 0, { n: 2 }], ['triple output, 16 x 14 x 6 in', 16, 14, 6, 0, { n: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W } = a, bz = Z1 - 14;
      a.outline(); a.box(X0, YF + 40, Z0 + 14, X1, 0, bz); a.box(X0, YF + 10, Z0 + 14, X1, YF + 40, bz);
      for (const x of [X0 + 25, X1 - 55]) for (const y of [YF + 20, -50]) a.box(x, y, Z0, x + 30, y + 30, Z0 + 14);
      trun(a, [[X0 + 60, YF + 60, bz], [X0 + 60, YF + 60, Z1], [X1 - 60, YF + 60, Z1], [X1 - 60, YF + 60, bz]], 8, 6);
      for (let i = 0; i < 4; i++) a.box(X0 + 30 + i * 18, -2, Z0 + 40, X0 + 36 + i * 18, 0, bz - 20);
      const pw = (W - 90) / v.n;
      for (let i = 0; i < v.n; i++) {
        const x0 = X0 + 45 + i * pw, xc = x0 + pw / 2;
        const H = a.H, mz = Z0 + H * 0.64, mr = H * 0.2, kz = Z0 + H * 0.33, kr = H * 0.08, tz = Z0 + H * 0.14, tr = H * 0.04;
        a.ycyl(YF, YF + 10, xc, mz, mr, 16); a.ycyl(YF, YF + 14, xc, mz, mr * 0.7, 16); a.circ(xc, YF + 5, mr, 'EQUIP-DETAIL');
        a.ycyl(YF, YF + 10, xc - pw * 0.22, kz, kr, 10); a.ycyl(YF, YF + 10, xc + pw * 0.22, kz, kr, 10);
        a.ycyl(YF, YF + 12, xc - pw * 0.12, tz, tr, 8); a.ycyl(YF, YF + 12, xc + pw * 0.12, tz, tr, 8); a.circ(xc - pw * 0.12, YF + 6, tr, 'EQUIP-DETAIL'); a.circ(xc + pw * 0.12, YF + 6, tr, 'EQUIP-DETAIL');
      }
      a.box(X1 - 60, YF, Z0 + a.H * 0.8, X1 - 30, YF + 10, Z0 + a.H * 0.8 + a.H * 0.12);
      a.log('Added the case, handle, vents, ' + v.n + ' meter/knob/terminal group(s), the switch and feet (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic petri dish rack',
    desc: (v) => `Rack for upright petri dishes: a base tray, two end frames, slot dividers and ${v.n} dishes with lids standing on edge${v.tier ? ', in two tiers' : ''}.`,
    vs: [['holds 12 dishes', 10, 5, 4, 0, { n: 12 }], ['holds 24 dishes', 16, 5, 4, 0, { n: 24 }], ['holds 36 dishes, two tiers', 16, 5, 8, 0, { n: 36, tier: true }], ['holds 48 dishes, two tiers', 20, 5, 8, 0, { n: 48, tier: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cy } = a, tiers = v.tier ? 2 : 1, per = v.n / tiers, pitch = (a.W - 80) / per, th = (Z1 - Z0 - 20) / tiers;
      a.outline();
      for (let t = 0; t < tiers; t++) {
        const z0 = Z0 + t * th; a.box(X0, YF, z0, X1, 0, z0 + 12);
        a.box(X0, YF, z0 + 12, X0 + 14, 0, z0 + th * 0.6); a.box(X1 - 14, YF, z0 + 12, X1, 0, z0 + th * 0.6);
        for (let i = 0; i <= per; i++) { const x = X0 + 40 + i * pitch; a.box(x - 1.5, YF + 10, z0 + 12, x + 1.5, -10, z0 + th * 0.35); }
        for (let i = 0; i < per; i++) { const x = X0 + 40 + (i + 0.5) * pitch; a.xcyl(x - 5, x + 5, cy, z0 + 12 + 45, 45, 14); }
      }
      for (let i = 0; i <= per; i++) a.line(X0 + 40 + i * pitch, YF + 10, X0 + 40 + i * pitch, -10, 'EQUIP-DETAIL');
      if (v.tier) a.box(X0, YF, Z0 + th - 10, X1, 0, Z0 + th + 2);
      a.log('Added the tray, end frames, slot dividers and ' + v.n + ' dishes on edge (plan and 3D).');
    } }),
  fam({ cat: 'educational/laboratory', title: 'Generic wet lab island bench',
    desc: (v) => `Island bench ${v.w} x ${v.d} in with door fronts and bar pulls on the front side and flat door panels on the back side, a toe kick, a counter with two rimmed basins, a centre service spine with ${v.taps} gas taps and a power strip on each side${v.sh ? ' and a reagent shelf above' : ''}.`,
    vs: [['72 x 36 in, 4 stations', 72, 36, 60, 0, { taps: 4 }], ['96 x 42 in, 6 stations', 96, 42, 60, 0, { taps: 6 }], ['120 x 48 in, 8 stations, reagent shelf', 120, 48, 66, 0, { taps: 8, sh: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cy } = a, ch = 36 * IN, sl = 38, nd = m.round(a.W / 480);
      a.outline(); a.box(X0, YF + 56, Z0 + 70, X1, -20, Z0 + ch - sl); a.box(X0 + 40, YF + 95, Z0, X1 - 40, -95, Z0 + 70); a.box(X0, YF, Z0 + ch - sl, X1, 0, Z0 + ch);
      const dw = a.W / nd;
      for (let i = 0; i < nd; i++) { drw(a, X0 + i * dw + 4, X0 + (i + 1) * dw - 4, Z0 + 80, Z0 + ch - sl - 10, YF + 36); a.box(X0 + i * dw + 4, -20, Z0 + 80, X0 + (i + 1) * dw - 4, -4, Z0 + ch - sl - 10); a.line(X0 + i * dw, YF + 36, X0 + i * dw, YF + 56, 'EQUIP-DETAIL'); }
      const sh = v.sh ? 1 : 0, spineTop = Z0 + ch + (sh ? 750 : 560);
      a.box(X0, cy - 90, Z0 + ch, X1, cy + 90, Z0 + ch + 40);
      a.box(X0 + 20, cy - 25, Z0 + ch + 40, X0 + 50, cy + 25, spineTop); a.box(X1 - 50, cy - 25, Z0 + ch + 40, X1 - 20, cy + 25, spineTop); a.box(X0 + 20, cy - 25, spineTop - 30, X1 - 20, cy + 25, spineTop);
      if (sh) { a.box(X0 + 20, cy - 110, Z0 + ch + 450, X1 - 20, cy + 110, Z0 + ch + 470); }
      for (let i = 0; i < v.taps; i++) { const x = X0 + 150 + ((a.W - 300) * i) / (v.taps - 1); for (const s of [-1, 1]) { a.cyl(x, cy + s * 38, Z0 + ch + 40, Z0 + ch + 150, 9, 8); a.xcyl(x - 24, x + 24, cy + s * 38, Z0 + ch + 150, 7, 6); } }
      for (let i = 0; i < 2; i++) { const x = X0 + a.W * (i ? 0.78 : 0.22); a.box(x - 170, cy - 150, Z0 + ch, x + 170, cy - 90, Z0 + ch + 14); a.box(x - 170, cy + 90, Z0 + ch, x + 170, cy + 150, Z0 + ch + 14); a.tube([[x, cy - 40, Z0 + ch + 40], [x, cy - 40, Z0 + ch + 280], [x, cy - 110, Z0 + ch + 330]], [12, 12, 10], 8); a.rect(x - 170, cy - 150, x + 170, cy - 90, 'EQUIP-DETAIL'); }
      a.rect(X0, cy - 90, X1, cy + 90, 'EQUIP-DETAIL');
      a.log('Added the two-sided base, the counter, basins and taps, the service spine with ' + v.taps + ' gas taps' + (v.sh ? ' and the reagent shelf' : '') + ' (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ models
const models = [
  fam({ cat: 'educational/models', title: 'Generic torso teaching model on stand',
    desc: (v) => `Human torso model on a round base and post: a torso, shoulders, neck and head, with the chest and belly organs (two lungs, a heart, a liver, a stomach and a ring of intestines) standing proud of the front. A scale model, ${v.h} in high.`,
    vs: [['small, 12 in high', 7, 7, 12, 0, {}], ['medium, 17 in high', 10, 10, 17, 0, {}], ['large, 24 in high', 14, 14, 24, 0, {}]],
    build: (a, v) => {
      const { Z0, cx, cy } = a, u = a.H / 108, Z = (k) => Z0 + k * u;
      a.cyl(cx, cy, Z0, Z(4), 30 * u, 24); a.cyl(cx, cy, Z(4), Z(30), 3 * u, 10); a.circ(cx, cy, 30 * u);
      a.ell(cx, cy, Z(58), 20 * u, 12 * u, 28 * u, 18, 10); a.ell(cx - 17 * u, cy, Z(80), 8 * u, 9 * u, 8 * u, 10, 6); a.ell(cx + 17 * u, cy, Z(80), 8 * u, 9 * u, 8 * u, 10, 6);
      a.cyl(cx, cy, Z(86), Z(91), 4 * u, 10); a.ell(cx, cy, Z(99), 8 * u, 9 * u, 10 * u, 14, 8);
      a.ell(cx - 9 * u, cy - 7 * u, Z(68), 6 * u, 5 * u, 11 * u, 10, 6); a.ell(cx + 9 * u, cy - 7 * u, Z(68), 6 * u, 5 * u, 11 * u, 10, 6); a.ell(cx + 2 * u, cy - 9 * u, Z(63), 5 * u, 4 * u, 6 * u, 10, 6);
      a.ell(cx - 8 * u, cy - 8 * u, Z(50), 9 * u, 4 * u, 5 * u, 10, 6); a.ell(cx + 8 * u, cy - 8 * u, Z(51), 6 * u, 4 * u, 6 * u, 10, 6);
      for (let i = 0; i < 6; i++) { const t = (2 * PI * i) / 6; a.ell(cx + 5 * u * m.cos(t), cy - 8 * u, Z(40) + 4 * u * m.sin(t), 4 * u, 3 * u, 4 * u, 8, 5); }
      a.ellp(cx, cy, 20 * u, 12 * u, 'EQUIP-DETAIL');
      a.log('Added the base, the torso with shoulders and head, and the chest and belly organs (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic heart anatomy teaching model',
    desc: (v) => `Heart model ${v.h} in high on a round base and short post: two ventricles, two atria, an aortic arch, a pulmonary trunk and a vena cava.`,
    vs: [['small, 6 in high', 8, 6, 6, 0, {}], ['medium, 10 in high', 13, 10, 10, 0, {}], ['large, 14 in high', 18, 14, 14, 0, {}]],
    build: (a, v) => {
      const { Z0, cx, cy } = a, u = a.H / 104, Z = (k) => Z0 + k * u;
      a.cyl(cx, cy, Z0, Z(6), 32 * u, 24); a.cyl(cx, cy, Z(6), Z(22), 5 * u, 10); a.circ(cx, cy, 32 * u);
      a.ell(cx + 8 * u, cy, Z(50), 26 * u, 22 * u, 32 * u, 16, 10); a.ell(cx - 14 * u, cy - 8 * u, Z(48), 22 * u, 20 * u, 28 * u, 16, 10);
      a.ell(cx + 14 * u, cy + 16 * u, Z(78), 14 * u, 12 * u, 12 * u, 12, 7); a.ell(cx - 22 * u, cy + 6 * u, Z(76), 13 * u, 12 * u, 13 * u, 12, 7);
      a.tube([[cx - 2 * u, cy + 2 * u, Z(80)], [cx - 2 * u, cy + 2 * u, Z(92)], [cx + 8 * u, cy + 2 * u, Z(96)], [cx + 20 * u, cy + 2 * u, Z(90)], [cx + 22 * u, cy + 2 * u, Z(76)]], [7 * u, 7 * u, 7 * u, 6 * u, 6 * u], 10);
      trun(a, [[cx - 8 * u, cy - 10 * u, Z(70)], [cx - 8 * u, cy - 6 * u, Z(90)]], 5 * u, 8); trun(a, [[cx - 30 * u, cy + 8 * u, Z(60)], [cx - 30 * u, cy + 8 * u, Z(96)]], 5 * u, 8);
      a.ellp(cx, cy, 30 * u, 22 * u, 'EQUIP-DETAIL');
      a.log('Added the base, the ventricles and atria, the aortic arch, pulmonary trunk and vena cava (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic eye anatomy teaching model',
    desc: (v) => `Eyeball model ${v.h} in high on a round base and post: a sclera sphere, a bulging cornea, an iris disc with a pupil and an optic nerve at the back${v.mus ? ', with four eye muscles running along the sphere' : ''}.`,
    vs: [['small, 8 in high', 7, 10, 8, 0, {}], ['medium, 12 in high', 10.5, 15, 12, 0, {}], ['large with muscles, 16 in high', 14, 20, 16, 0, { mus: true }]],
    build: (a, v) => {
      const { Z0, cx, cy } = a, u = a.H / 102, Z = (k) => Z0 + k * u, cz = Z(60);
      a.cyl(cx, cy, Z0, Z(6), 30 * u, 24); a.cyl(cx, cy, Z(6), Z(22), 5 * u, 10); a.circ(cx, cy, 30 * u);
      a.ell(cx, cy, cz, 38 * u, 38 * u, 38 * u, 20, 12); a.ell(cx, cy - 32 * u, cz, 20 * u, 14 * u, 20 * u, 14, 8);
      a.ycyl(cy - 50 * u, cy - 44 * u, cx, cz, 12 * u, 14); a.ycyl(cy - 52 * u, cy - 49 * u, cx, cz, 5 * u, 10);
      a.tube([[cx + 8 * u, cy + 34 * u, cz - 4 * u], [cx + 10 * u, cy + 50 * u, cz - 6 * u], [cx + 12 * u, cy + 62 * u, cz - 8 * u]], [7 * u, 6 * u, 6 * u], 8);
      if (v.mus) for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) trun(a, [[cx + dx * 34 * u, cy + 22 * u, cz + dz * 34 * u], [cx + dx * 38 * u, cy - 8 * u, cz + dz * 38 * u]], 3.5 * u, 6);
      a.circ(cx, cy, 38 * u, 'EQUIP-DETAIL'); a.circ(cx, cy, 30 * u);
      a.log('Added the base, the sclera, cornea, iris and pupil, the optic nerve' + (v.mus ? ' and the muscles' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic cell structure teaching model',
    desc: (v) => v.kind === 'plant' ? `Plant cell model: a rectangular wall frame on a base plate with a large central vacuole, a nucleus with a nucleolus, four chloroplasts and a few mitochondria.` : v.kind === 'bact' ? `Bacterium model: a capsule-shaped wall drawn as rings on a base plate, with a nucleoid loop, a plasmid ring and a wavy flagellum.` : `Animal cell model: a round membrane drawn as rings on a base plate, with a nucleus and nucleolus, four mitochondria, a vacuole and folded endoplasmic reticulum tubes.`,
    vs: [['animal cell, 10 in', 10, 10, 10, 0, { kind: 'animal' }], ['plant cell, 12 x 12 x 10 in', 12, 12, 10, 0, { kind: 'plant' }], ['bacterium, 14 x 8 x 8 in', 14, 8, 8, 0, { kind: 'bact' }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx, cy, W, D } = a, bz = 18, cz = Z0 + bz + (Z1 - Z0 - bz) / 2, Rx = W / 2 - 15, Ry = D / 2 - 15, Rz = (Z1 - Z0 - bz) / 2 - 8;
      a.outline('EQUIP-DETAIL'); a.box(X0, YF, Z0, X1, 0, Z0 + bz);
      if (v.kind === 'plant') {
        const E = (x0, y0, z0, x1, y1, z1) => a.box(x0, y0, z0, x1, y1, z1), t = 7, x0 = cx - Rx, x1 = cx + Rx, y0 = cy - Ry, y1 = cy + Ry, z0 = cz - Rz, z1 = cz + Rz;
        for (const y of [y0, y1 - t]) for (const z of [z0, z1 - t]) E(x0, y, z, x1, y + t, z + t);
        for (const x of [x0, x1 - t]) for (const z of [z0, z1 - t]) E(x, y0, z, x + t, y1, z + t);
        for (const x of [x0, x1 - t]) for (const y of [y0, y1 - t]) E(x, y, z0, x + t, y + t, z1);
        a.rect(x0, y0, x1, y1, 'EQUIP');
        a.ell(cx + Rx * 0.2, cy, cz + Rz * 0.1, Rx * 0.5, Ry * 0.6, Rz * 0.65, 16, 10);
        sph(a, cx - Rx * 0.6, cy - Ry * 0.3, cz + Rz * 0.2, Rx * 0.22, 14, 8); sph(a, cx - Rx * 0.6, cy - Ry * 0.3 - Rx * 0.12, cz + Rz * 0.2, Rx * 0.08, 8, 5);
        for (const [dx, dz] of [[-0.7, -0.5], [0.8, 0.6], [-0.2, 0.7], [0.6, -0.65]]) a.ell(cx + Rx * dx, cy - Ry * 0.5, cz + Rz * dz, Rx * 0.14, Ry * 0.1, Rz * 0.1, 10, 6);
        for (const [dx, dz] of [[-0.75, 0.55], [0.1, -0.7]]) a.ell(cx + Rx * dx, cy + Ry * 0.4, cz + Rz * dz, Rx * 0.13, Ry * 0.08, Rz * 0.08, 10, 6);
      } else if (v.kind === 'bact') {
        const xe = Rx - Ry;
        for (let i = 0; i <= 6; i++) ringYZ(a, cx - xe + (2 * xe * i) / 6, cy, cz, Ry, Rz, 4, 16, 4);
        a.ell(cx - xe, cy, cz, Ry, Ry, Rz, 14, 8); a.ell(cx + xe, cy, cz, Ry, Ry, Rz, 14, 8);
        a.tube(Array.from({ length: 14 }, (_, i) => { const t = (2 * PI * i) / 13; return [cx - xe * 0.4 + 30 * m.cos(t * 2) , cy + Ry * 0.3 * m.sin(t * 3), cz + Rz * 0.4 * m.sin(t)]; }), Array(14).fill(5), 6);
        ring(a, cx + xe * 0.4, cy, cz - Rz * 0.2, Ry * 0.35, 4, 14, 5);
        a.tube([[cx + xe + Ry, cy, cz], [cx + xe + Ry + 20, cy + 30, cz + 20], [cx + xe + Ry + 55, cy - 20, cz - 10], [cx + xe + Ry + 90, cy + 25, cz + 18]].map(([x, y, z]) => [m.min(x, X1 - 6), y, z]), [5, 5, 4, 3], 6);
        a.circ(cx, cy, Ry, 'EQUIP-DETAIL');
      } else {
        for (let i = 1; i <= 4; i++) ring(a, cx, cy, cz + Rz * (-1 + (2 * i) / 5), m.sqrt(1 - m.pow(-1 + (2 * i) / 5, 2)) * Rx, 4, 20, 4);
        for (let i = 0; i < 3; i++) { ringXZ(a, cx, cz, cy, Rx * m.cos((PI * i) / 3 / 1.0) + 0, 4, 20, 4); }
        for (let i = 0; i < 3; i++) ringYZ(a, cx + Rx * (-0.6 + i * 0.6), cy, cz, Ry * m.sqrt(1 - m.pow(-0.6 + i * 0.6, 2)), Rz * m.sqrt(1 - m.pow(-0.6 + i * 0.6, 2)), 4, 18, 4);
        a.ell(cx + 10, cy, cz + Rz * 0.1, Rx * 0.32, Ry * 0.32, Rz * 0.32, 14, 8); sph(a, cx + 10, cy - Ry * 0.2, cz + Rz * 0.12, Rx * 0.1, 8, 5);
        for (const [dx, dz] of [[-0.55, -0.4], [0.55, 0.45], [0.5, -0.5], [-0.5, 0.5]]) a.ell(cx + Rx * dx, cy + Ry * 0.1, cz + Rz * dz, Rx * 0.14, Ry * 0.1, Rz * 0.09, 10, 6);
        sph(a, cx - Rx * 0.3, cy + Ry * 0.4, cz - Rz * 0.5, Rx * 0.15, 10, 6);
        a.tube([[cx + Rx * 0.35, cy - Ry * 0.2, cz - Rz * 0.2], [cx + Rx * 0.5, cy - Ry * 0.3, cz - Rz * 0.35], [cx + Rx * 0.4, cy - Ry * 0.4, cz - Rz * 0.5], [cx + Rx * 0.55, cy - Ry * 0.45, cz - Rz * 0.6]], [9, 9, 9, 9], 6);
        a.circ(cx, cy, Rx, 'EQUIP-DETAIL');
      }
      a.log('Added the base plate and the ' + v.kind + ' cell structures (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic fraction wall',
    desc: (v) => `Tabletop fraction wall on a rear leg: a board with ${v.dens.length} rows of bars, from one whole to ${v.dens[v.dens.length - 1]} equal parts, each bar a separate raised piece.`,
    vs: [['wholes to quarters, 18 x 8 in', 18, 6, 8, 0, { dens: [1, 2, 3, 4] }], ['wholes to eighths, 18 x 12 in', 18, 6, 12, 0, { dens: [1, 2, 3, 4, 6, 8] }], ['wholes to twelfths, 24 x 16 in', 24, 6, 16, 0, { dens: [1, 2, 3, 4, 5, 6, 8, 10, 12] }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, bm = 10, r = v.dens.length, rh = (Z1 - Z0 - 2 * bm) / r;
      a.outline(); a.box(X0, YF + 28, Z0 + 20, X1, YF + 52, Z1); a.box(X0 - 0, YF + 20, Z0, X1, YF + 60, Z0 + 20);
      v.dens.forEach((d, k) => { const z0 = Z0 + bm + k * rh + 3, z1 = Z0 + bm + (k + 1) * rh - 3, pw = (a.W - 2 * bm) / d; for (let i = 0; i < d; i++) { a.box(X0 + bm + i * pw + 2, YF, z0, X0 + bm + (i + 1) * pw - 2, YF + 28, z1); if (k === 0) a.line(X0 + bm + i * pw, YF, X0 + bm + i * pw, YF + 28, 'EQUIP-DETAIL'); } });
      trun(a, [[cx, YF + 52, Z0 + (Z1 - Z0) * 0.8], [cx, -12, Z0 + 14]], 9, 8); a.line(cx, YF + 52, cx, -12, 'EQUIP-HIDDEN');
      a.log('Added the board, the base ledge, ' + r + ' rows of fraction bars and the rear leg (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic moon phases model',
    desc: (v) => `Moon phases demonstrator: a round base and centre post carrying an Earth sphere, eight moon spheres on thin arms around it${v.sun ? ' and a separate lamp post with a sun sphere to one side' : ''}.`,
    vs: [['8 moons on a 16 in ring', 19, 19, 11, 0, { R: 8 * IN }], ['8 moons on a 24 in ring', 27, 27, 13, 0, { R: 12 * IN }], ['8 moons on a 24 in ring with sun lamp', 40, 27, 18, 0, { R: 12 * IN, sun: true }]],
    build: (a, v) => {
      const { X0, X1, Z0, Z1, cx, cy } = a, gx = v.sun ? X0 + a.D / 2 : cx, R = v.R, zc = Z0 + 5 * IN, mr = 28;
      a.cyl(gx, cy, Z0, Z0 + 14, R + 45, 28); a.cyl(gx, cy, Z0 + 14, zc, 10, 10); sph(a, gx, cy, zc + 45, 55, 14, 8); a.circ(gx, cy, R + 45); a.circ(gx, cy, 55, 'EQUIP-DETAIL');
      for (let i = 0; i < 8; i++) { const t = (2 * PI * i) / 8, x = gx + R * m.cos(t), y = cy + R * m.sin(t); a.tube([[gx, cy, zc], [x, y, zc]], [4, 4], 5); sph(a, x, y, zc + 0, mr, 10, 6); a.circ(x, y, mr, 'EQUIP-DETAIL'); }
      if (v.sun) { const sx = X1 - 130; a.cyl(sx, cy, Z0, Z0 + 14, 110, 20); a.cyl(sx, cy, Z0 + 14, Z1 - 100, 8, 8); sph(a, sx, cy, Z1 - 100, 100, 16, 10); a.circ(sx, cy, 110); a.rect(X0, cy - R - 45, X1, cy + R + 45, 'EQUIP-HIDDEN'); }
      a.log('Added the base, the Earth sphere, eight moons on arms' + (v.sun ? ' and the sun lamp post' : '') + ' (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic water cycle diorama',
    desc: (v) => `Tabletop diorama on a base slab: a mountain with a snow cap, a sea basin, a river channel running down to it, a sun disc on a post and ${v.n} cloud${v.n > 1 ? 's' : ''} on posts.`,
    vs: [['24 x 16 in, one cloud', 24, 16, 14, 0, { n: 1 }], ['36 x 24 in, two clouds', 36, 24, 18, 0, { n: 2 }], ['48 x 24 in, three clouds', 48, 24, 20, 0, { n: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, D } = a, bz = 30;
      a.outline(); a.box(X0, YF, Z0, X1, 0, Z0 + bz); a.rect(X0 + 15, YF + 15, X1 - 15, -15, 'EQUIP-DETAIL');
      const mx = X0 + W * 0.28, my = YF + D * 0.55;
      a.cone(mx, my, Z0 + bz, Z0 + bz + 0.5 * (Z1 - Z0), W * 0.2, W * 0.07, 16); a.cone(mx, my, Z0 + bz + 0.5 * (Z1 - Z0), Z0 + bz + 0.62 * (Z1 - Z0), W * 0.07, 0.5, 16);
      a.circ(mx, my, W * 0.2, 'EQUIP-DETAIL');
      a.box(X0 + W * 0.52, YF + 20, Z0 + bz, X1 - 20, YF + D * 0.45, Z0 + bz + 14); a.rect(X0 + W * 0.52, YF + 20, X1 - 20, YF + D * 0.45, 'EQUIP-DETAIL');
      a.box(mx + W * 0.1, my - 60, Z0 + bz, X0 + W * 0.52, my + 60, Z0 + bz + 8); a.box(X0 + W * 0.52 - 120, YF + D * 0.45, Z0 + bz, X0 + W * 0.52, my + 60, Z0 + bz + 8);
      const sx = X1 - W * 0.12; a.cyl(sx, -D * 0.2, Z0 + bz, Z1 - 70, 6, 8); a.ycyl(-D * 0.2 - 6, -D * 0.2 + 6, sx, Z1 - 70, 70, 20);
      for (let i = 0; i < v.n; i++) { const x = X0 + W * (0.22 + 0.3 * i), y = YF + D * 0.3, z = Z1 - 150 - (i % 2) * 60; a.cyl(x, y, Z0 + bz, z - 30, 4, 6); for (const [dx, dr] of [[-50, 55], [0, 75], [55, 55]]) a.ell(x + dx, y, z + (dx ? 0 : 25), dr, dr * 0.7, dr * 0.55, 12, 7); a.circ(x, y, 70, 'EQUIP-DETAIL'); }
      a.log('Added the base, the mountain, sea, river, sun and ' + v.n + ' cloud(s) (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic gear train teaching board',
    desc: (v) => `Teaching board with ${v.teeth.length} toothed gears meshing in a row on pegs (${v.teeth.join(', ')} teeth), each with a hub and a turning handle on the first gear.`,
    vs: [['3 gears', 16, 3, 8, 0, { teeth: [12, 24, 12] }], ['4 gears', 22, 3, 8, 0, { teeth: [12, 24, 16, 8] }], ['5 gears, tall board', 28, 3, 12, 0, { teeth: [8, 16, 24, 16, 8] }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, W, H } = a, tot = v.teeth.reduce((s, n) => s + n, 0) + 0, mod = (W - 80) / tot * 1.0 * 1 / 1 * 1, cz = Z0 + H / 2;
      a.outline(); a.box(X0, -30, Z0, X1, 0, Z1);
      let x = X0 + 40; const mdl = (W - 80) / tot * 1;
      v.teeth.forEach((n, i) => { const r = (n * mdl) / 2 * 1; x += i === 0 ? r : (v.teeth[i - 1] * mdl) / 2 + r; const ro = r + mdl * 0.45, rr = r - mdl * 0.45; prismY(a, gearPoly(x, cz, ro, rr, n), -60, -34); a.ycyl(-34, -30, x, cz, 14, 8); a.cyl(x, -45, cz - 0.01, cz + 0.01, 0.01, 3); a.ycyl(-76 + 16, -60, x, cz, 14, 10); a.circ(x, -45, ro, 'EQUIP-DETAIL'); });
      const x0 = X0 + 40 + (v.teeth[0] * mdl) / 2; trun(a, [[x0, -60, cz], [x0, -78, cz], [x0 + 50, -78, cz + 50]], 6, 6); sph(a, x0 + 50, -78, cz + 50, 12, 8, 5);
      a.log('Added the board, ' + v.teeth.length + ' meshing gears with hubs and the crank handle (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic pulley system teaching rig',
    desc: (v) => `Pulley demonstration frame ${v.w} in wide: two upright posts on base bars, a top beam, ${v.mov ? 'a fixed and a movable pulley block' : 'one fixed pulley'}, a rope, a load hanger with ${v.wt} slotted weights and an effort hanger.`,
    vs: [['one fixed pulley, 30 in high', 24, 14, 30, 0, { mov: 0, wt: 2 }], ['one movable pulley, 40 in high', 30, 14, 40, 0, { mov: 1, wt: 3 }], ['one movable pulley, 60 in high, 5 weights', 36, 16, 60, 0, { mov: 1, wt: 5 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx, cy } = a, pr = 55, zb = Z1 - 28, py = cy;
      a.outline('EQUIP-DETAIL');
      for (const x of [X0 + 40, X1 - 40]) { a.box(x - 25, YF, Z0, x + 25, 0, Z0 + 28); trun(a, [[x, cy, Z0 + 28], [x, cy, Z1 - 20]], 14, 8); a.rect(x - 25, YF, x + 25, 0, 'EQUIP'); }
      a.xcyl(X0 + 40, X1 - 40, cy, zb, 14, 8);
      const pul = (px, pz) => { a.ycyl(py - 11, py + 11, px, pz, pr, 22); a.ycyl(py - 15, py + 15, px, pz, pr * 0.25, 10); };
      const xf = v.mov ? cx + pr : cx, zf = zb - pr - 20; pul(xf, zf); a.cyl(xf, py, zf + pr, zb, 3, 6);
      const wts = (x, ztop, n) => { a.box(x - 30, py - 30, ztop - 40, x + 30, py + 30, ztop); trun(a, [[x, py, ztop - 40], [x, py, ztop - 90]], 5, 6); for (let i = 0; i < n; i++) a.cyl(x, py, ztop - 100 - (i + 1) * 28, ztop - 100 - i * 28 - 2, 50, 14); };
      if (v.mov) {
        const xm = cx - pr, zm = Z0 + (zf - Z0) * 0.55; pul(xm, zm); trun(a, [[xm - pr, py, zb], [xm - pr, py, zm]], 3, 6); trun(a, [[xm + pr, py, zm], [xm + pr, py, zf]], 3, 6);
        trun(a, [[xm, py, zm - pr], [xm, py, zm - pr - 30]], 6, 6); wts(xm, zm - pr - 30, v.wt); a.cyl(xm - pr, py, zb - 10, zb, 7, 8);
        const ze = Z0 + (zf - Z0) * 0.6; trun(a, [[xf + pr, py, zf], [xf + pr, py, ze]], 3, 6); wts(xf + pr, ze, 1);
      } else { const zl = Z0 + (zf - Z0) * 0.55; trun(a, [[xf - pr, py, zf], [xf - pr, py, zl]], 3, 6); wts(xf - pr, zl, v.wt); const ze = Z0 + (zf - Z0) * 0.5; trun(a, [[xf + pr, py, zf], [xf + pr, py, ze]], 3, 6); wts(xf + pr, ze, 1); }
      a.log('Added the frame, the beam, the pulley block(s), the rope and the hangers with slotted weights (plan and 3D).');
    } }),
  fam({ cat: 'educational/models', title: 'Generic teaching clock',
    desc: (v) => `Learning clock with a ${v.dia} in round face, twelve numeral blocks and minute ticks, an hour hand and a longer minute hand${v.wall ? ' on a flat wall mounting' : ' on a foot with a short support leg'}.`,
    vs: [['desk clock, 8 in face', 10, 5, 10, 0, { dia: 8 }], ['desk clock, 14 in face', 16, 7, 16, 0, { dia: 14 }], ['wall clock, 24 in face', 25, 2, 25, 40, { dia: 24, wall: true }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, R = (v.dia * IN) / 2, cz = v.wall ? Z0 + a.H / 2 : Z0 + 50 + R, fy = YF + 12;
      a.outline('EQUIP-DETAIL');
      const y0 = YF + 24, k = m.min(1, R / 300);
      a.ycyl(y0, m.min(YF + 60, -2), cx, cz, R + 8, 36); ringXZ(a, cx, cz, YF + 16, R + 4, 8, 36, 6);
      for (let i = 0; i < 60; i++) { const t = (2 * PI * i) / 60, big = i % 5 === 0, rr = R - (big ? 40 : 22), h = (big ? 6 : 2) * k; a.box(cx + rr * m.sin(t) - h, y0 - 6, cz + rr * m.cos(t) - h, cx + rr * m.sin(t) + h, y0, cz + rr * m.cos(t) + h); }
      for (let i = 0; i < 12; i++) { const t = (2 * PI * i) / 12, rr = R * 0.72, nh = 11 * k; a.box(cx + rr * m.sin(t) - nh, y0 - 10, cz + rr * m.cos(t) - nh, cx + rr * m.sin(t) + nh, y0, cz + rr * m.cos(t) + nh); }
      const hand = (len, w, ang, y) => prismY(a, rot([[cx - w * 2, cz - w * 3], [cx + w, cz - w * 3], [cx + w * 0.4, cz + len], [cx - w * 0.4, cz + len]], cx, cz, ang), y, y + 6);
      hand(R * 0.5, 14 * k, PI * 2 * 2 / 12, y0 - 16); hand(R * 0.78, 9 * k, -PI * 2 * 2 / 12, y0 - 22); a.ycyl(YF, y0 - 10, cx, cz, 13 * k, 10);
      if (!v.wall) { a.box(X0 + 20, YF + 10, Z0, X1 - 20, -20, Z0 + 28); trun(a, [[cx, YF + 80, Z0 + 28], [cx, -20, cz - R * 0.2]], 12, 6); a.rect(X0 + 20, YF + 10, X1 - 20, -20, 'EQUIP-DETAIL'); }
      a.circ(cx, YF + 30, R, 'EQUIP-DETAIL');
      a.log('Added the round face, ticks and numeral blocks, the two hands and the ' + (v.wall ? 'wall plate' : 'foot and support leg') + ' (plan and 3D).');
    } }),
];

// ------------------------------------------------------------------------------------------ playground
const playground = [
  fam({ cat: 'educational/playground', title: 'Generic plank seesaw',
    desc: (v) => `Seesaw with a ${v.L}-in plank tilted on a centre fulcrum made of two triangular supports, a foam seat pad and a looped hand grip at each end.`,
    vs: [['toddler, 48 in plank', 52, 18, 28, 0, { L: 48 }], ['child, 72 in plank', 76, 18, 34, 0, { L: 72 }], ['large, 96 in plank', 100, 20, 38, 0, { L: 96 }]],
    build: (a, v) => {
      const { X0, X1, Z0, Z1, cx, cy } = a, L = v.L * IN, ang = 0.14, t = 45, zc = Z1 - 400 - (L / 2) * m.sin(ang) - t, w = 140;
      a.outline('EQUIP-DETAIL');
      for (const s of [-1, 1]) { prismY(a, [[cx - 250, Z0], [cx + 250, Z0], [cx, zc - 20]], cy + s * (w + 40) - 15, cy + s * (w + 40) + 15); a.rect(cx - 250, cy + s * (w + 40) - 15, cx + 250, cy + s * (w + 40) + 15); }
      a.ycyl(cy - w - 40, cy + w + 40, cx, zc - 10, 12, 10);
      prismY(a, rot([[cx - L / 2, zc], [cx + L / 2, zc], [cx + L / 2, zc + t], [cx - L / 2, zc + t]], cx, zc, ang), cy - w, cy + w); a.rect(cx - L / 2, cy - w, cx + L / 2, cy + w, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) {
        const ex = cx + s * (L / 2 - 120), ez = zc + (ex - cx) * m.sin(ang) + t;
        prismY(a, rot([[cx + s * (L / 2 - 340), zc + t], [cx + s * (L / 2 - 140), zc + t], [cx + s * (L / 2 - 140), zc + t + 28], [cx + s * (L / 2 - 340), zc + t + 28]], cx, zc, ang), cy - w + 10, cy + w - 10);
        const gx = cx + s * (L / 2 - 80) * m.cos(ang), gz = zc + s * (L / 2 - 80) * m.sin(ang) + t;
        a.tube([[gx, cy - 100, gz], [gx, cy - 100, gz + 330], [gx, cy + 100, gz + 330], [gx, cy + 100, gz]], [11, 11, 11, 11], 8);
      }
      a.log('Added the two fulcrum supports, the tilted plank, the seat pads and the hand grips (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic A-frame swing set',
    desc: (v) => `Swing frame with a top beam on two splayed A-frame leg pairs, ${v.n} ${v.bucket ? 'bucket-seat' : 'flat belt-seat'} swings on twin chains, and round foot plates.`,
    vs: [['2 belt swings', 96, 60, 84, 0, { n: 2 }], ['2 bucket swings, toddler', 96, 56, 72, 0, { n: 2, bucket: true }], ['3 belt swings', 144, 60, 84, 0, { n: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx, cy } = a, zb = Z1 - 40, off = a.D / 2 - 70;
      a.outline('EQUIP-DETAIL');
      for (const xe of [X0 + 110, X1 - 110]) for (const s of [-1, 1]) { trun(a, [[xe, cy + s * off, Z0 + 12], [xe, cy, zb]], 38, 8); a.cyl(xe, cy + s * off, Z0, Z0 + 12, 90, 14); a.circ(xe, cy + s * off, 90, 'EQUIP-HIDDEN'); }
      a.xcyl(X0 + 110, X1 - 110, cy, zb, 40, 12); a.line(X0 + 110, cy, X1 - 110, cy, 'EQUIP');
      const span = (X1 - X0 - 220) / v.n, sz = Z0 + (v.bucket ? 380 : 450);
      for (let i = 0; i < v.n; i++) {
        const x = X0 + 110 + span * (i + 0.5), sw = v.bucket ? 140 : 200;
        trun(a, [[x - sw + 30, cy, zb], [x - sw + 30, cy, sz + (v.bucket ? 130 : 20)]], 6, 5); trun(a, [[x + sw - 30, cy, zb], [x + sw - 30, cy, sz + (v.bucket ? 130 : 20)]], 6, 5);
        if (v.bucket) { a.box(x - sw, cy - 130, sz, x + sw, cy + 130, sz + 25); a.box(x - sw, cy - 130, sz, x - sw + 22, cy + 130, sz + 150); a.box(x + sw - 22, cy - 130, sz, x + sw, cy + 130, sz + 150); a.box(x - sw, cy + 108, sz, x + sw, cy + 130, sz + 150); }
        else a.box(x - sw, cy - 90, sz, x + sw, cy + 90, sz + 28);
        a.rect(x - sw, cy - (v.bucket ? 130 : 90), x + sw, cy + (v.bucket ? 130 : 90), 'EQUIP-DETAIL');
      }
      a.log('Added the A-frame legs and top beam, ' + v.n + ' swing seats with chains, and the foot plates (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic freestanding playground slide',
    desc: (v) => `Straight slide: a ladder with rungs and side rails, a guarded platform on four posts and a sloped chute with raised side walls ending in a low exit; the platform is ${v.pz} in above the ground.`,
    vs: [['24 in platform', 30, 96, 51.6, 0, { pz: 24 }], ['36 in platform', 32, 120, 63.5, 0, { pz: 36 }], ['48 in platform', 34, 144, 75.6, 0, { pz: 48 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, Zp = Z0 + v.pz * IN, P = 640, Ld = Zp * 0.55, ys = -Ld, ye = -(Ld + P), hw = (a.W - 80) / 2;
      a.outline('EQUIP-DETAIL');
      a.box(cx - hw, ye, Zp - 40, cx + hw, ys, Zp);
      for (const x of [cx - hw + 25, cx + hw - 25]) for (const y of [ys - 25, ye + 25]) { trun(a, [[x, y, Z0], [x, y, Zp + 560]], 22, 8); a.circ(x, y, 22, 'EQUIP'); }
      for (const s of [-1, 1]) trun(a, [[cx + s * (hw - 25), 0 - 5, Z0 + 4], [cx + s * (hw - 25), ys, Zp + 40]], 18, 8);
      for (let i = 1; i < 6; i++) { const t = i / 6; a.xcyl(cx - hw + 25, cx + hw - 25, -5 + (ys + 5) * t, Z0 + 4 + (Zp + 40 - Z0 - 4) * t, 14, 8); }
      for (const z of [Zp + 300, Zp + 560]) { a.xcyl(cx - hw + 25, cx + hw - 25, ye + 25, z, 12, 8); for (const s of [-1, 1]) a.ycyl(ye + 25, ys - 25, cx + s * (hw - 25), z, 12, 8); }
      const y1 = ye, y2 = -a.D + 40, z2 = Z0 + 190, thick = 34;
      prismX(a, [[y1, Zp], [y2, z2], [y2, z2 - thick], [y1, Zp - thick]], cx - hw + 60, cx + hw - 60);
      for (const s of [-1, 1]) prismX(a, [[y1, Zp], [y2, z2], [y2, z2 + 90], [y1, Zp + 90]], s < 0 ? cx - hw + 60 : cx + hw - 80, s < 0 ? cx - hw + 80 : cx + hw - 60);
      a.rect(cx - hw + 60, y2, cx + hw - 60, y1, 'EQUIP-DETAIL');
      a.log('Added the ladder, the guarded platform on posts and the sloped chute with side walls (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic portable basketball hoop',
    desc: (v) => `Portable hoop on a ${v.bw}-in wide backboard: a ballast base with wheels, a pole, a backboard with a target square, a rim ring with a short net of ${v.net} cords and a padded pole wrap.`,
    vs: [['mini, 6 ft rim height', 32, 36, 84, 0, { bw: 30, bh: 18, net: 12 }], ['junior, 8 ft rim height', 42, 48, 120, 0, { bw: 36, bh: 24, net: 12 }], ['full size, 10 ft rim height', 52, 60, 144, 0, { bw: 44, bh: 30, net: 16 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, bw = v.bw * IN, bh = v.bh * IN, bx0 = cx - bw / 2, bx1 = cx + bw / 2, py = -230, rimR = 115, rimY = py - 150 - rimR, rimZ = Z0 + (v.bh > 24 ? 3048 : v.bh > 18 ? 2438 : 1829) - (Z0 * 0);
      const top = Z1 - 25, rz = m.min(rimZ, top - bh * 0.55 - 20), bz1 = rz + bh * 0.55 + 20, bz0 = bz1 - bh;
      a.outline('EQUIP-DETAIL');
      a.box(cx - 330, -720, Z0 + 50, cx + 330, 0, Z0 + 240); a.rect(cx - 330, -720, cx + 330, 0, 'EQUIP'); for (const x of [cx - 280, cx + 280]) { a.ycyl(-120, -60, x, Z0 + 50, 50, 12); a.ycyl(-660, -600, x, Z0 + 50, 50, 12); }
      trun(a, [[cx, py + 70, Z0 + 240], [cx, py + 70, top - bh * 0.4]], 50, 10); a.cyl(cx, py + 70, Z0 + 240, Z0 + 1100, 62, 12);
      a.box(bx0, py - 45, bz0, bx1, py - 20, bz1); a.rect(bx0, py - 45, bx1, py - 20, 'EQUIP-DETAIL');
      a.box(cx - bw * 0.2, py - 50, bz0 + bh * 0.12, cx + bw * 0.2, py - 45, bz0 + bh * 0.12 + 20); a.box(cx - bw * 0.2, py - 50, bz0 + bh * 0.12 + bh * 0.3, cx + bw * 0.2, py - 45, bz0 + bh * 0.12 + bh * 0.3 + 20);
      a.box(cx - 40, py - 45, rz - 30, cx + 40, py - 20, rz + 10); trun(a, [[cx, py - 45, rz], [cx, py - 150, rz]], 14, 8);
      ring(a, cx, rimY, rz, rimR, 9, 20, 6);
      for (let i = 0; i < v.net; i++) { const t = (2 * PI * i) / v.net; trun(a, [[cx + rimR * m.cos(t), rimY + rimR * m.sin(t), rz], [cx + rimR * 0.65 * m.cos(t + 0.3), rimY + rimR * 0.65 * m.sin(t + 0.3), rz - 350]], 3, 4); }
      a.circ(cx, rimY, rimR, 'EQUIP-DETAIL');
      a.log('Added the ballast base on wheels, the pole, the backboard, the rim and the net (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic rope climbing net frame',
    desc: (v) => `Climbing frame: two splayed A-frame post pairs joined by a top beam, with a ${v.w} in wide rope net of vertical and horizontal cords hung from the beam to a low foot bar.`,
    vs: [['5 ft wide, 6 ft high', 66, 40, 72, 0, {}], ['8 ft wide, 7 ft high', 102, 48, 84, 0, {}], ['10 ft wide, 8 ft high', 126, 54, 96, 0, {}]],
    build: (a, v) => {
      const { X0, X1, Z0, Z1, cx, cy } = a, zb = Z1 - 30, off = a.D / 2 - 40, nx0 = X0 + 130, nx1 = X1 - 130;
      a.outline('EQUIP-DETAIL');
      for (const xe of [X0 + 70, X1 - 70]) for (const s of [-1, 1]) { trun(a, [[xe, cy + s * off, Z0 + 10], [xe, cy, zb]], 30, 8); a.cyl(xe, cy + s * off, Z0, Z0 + 10, 70, 12); a.circ(xe, cy + s * off, 70, 'EQUIP-HIDDEN'); }
      a.xcyl(X0 + 70, X1 - 70, cy, zb, 32, 12); a.line(X0 + 70, cy, X1 - 70, cy, 'EQUIP');
      const nv = m.round((nx1 - nx0) / 160), nh = m.round((zb - Z0 - 120) / 170);
      for (let i = 0; i <= nv; i++) { const x = nx0 + ((nx1 - nx0) * i) / nv; trun(a, [[x, cy, zb], [x, cy, Z0 + 90]], 5, 5); }
      for (let j = 0; j <= nh; j++) { const z = Z0 + 90 + ((zb - 120 - Z0 - 90) * j) / nh; trun(a, [[nx0, cy, z], [nx1, cy, z]], 5, 5); }
      a.xcyl(nx0, nx1, cy, Z0 + 90, 14, 8);
      a.log('Added the A-frame posts and beam, the rope net with ' + (nv + 1) + ' vertical and ' + (nh + 1) + ' horizontal cords, and the foot bar (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic puppet theatre',
    desc: (v) => `Puppet theatre ${v.w} in wide with a stage opening ${v.ow} x ${v.oh} in, a top valance, side pillars, a front sill, gathered curtains at each side of the opening, side wings and a back panel${v.tab ? ', for a table top' : ', standing on the floor'}.`,
    vs: [['tabletop, 30 in wide', 30, 14, 30, 0, { ow: 18, oh: 12, tab: true, oz: 6, folds: 4 }], ['floor, 48 in wide', 48, 20, 66, 0, { ow: 28, oh: 22, oz: 26, folds: 5 }], ['floor, 60 in wide', 60, 22, 66, 0, { ow: 38, oh: 22, oz: 26, folds: 7 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx } = a, ow = v.ow * IN, oh = v.oh * IN, oz = Z0 + v.oz * IN, ft = 22, fy = YF + 0;
      a.outline();
      a.box(X0, YF, Z0 + (v.tab ? 0 : 150), X1, YF + ft, oz); if (!v.tab) a.box(X0, YF, Z0, X1, YF + ft, Z0 + 150);
      a.box(X0, YF, oz + oh, X1, YF + ft, Z1); a.box(X0, YF, oz, cx - ow / 2, YF + ft, oz + oh); a.box(cx + ow / 2, YF, oz, X1, YF + ft, oz + oh);
      a.box(cx - ow / 2 - 8, YF - 0, oz - 6, cx + ow / 2 + 8, YF + 60, oz + 18);
      a.box(X0, -22, Z0, X1, 0, Z1);
      a.box(X0, YF + ft, Z0, X0 + 20, 0, Z1); a.box(X1 - 20, YF + ft, Z0, X1, 0, Z1);
      const cw = (a.W - ow) / 2 - 20;
      for (const s of [-1, 1]) for (let i = 0; i < v.folds; i++) { const x0 = s < 0 ? cx - ow / 2 + 10 - i * 30 - 30 : cx + ow / 2 - 10 + i * 30, d = i % 2 ? 30 : 8; if (m.abs(x0 - cx) < ow / 2 + cw + 30) a.box(x0, YF + ft, oz + 10, x0 + 30, YF + ft + 18 + d, oz + oh - 6); }
      a.box(cx - ow / 2 - 8, YF - 0, oz + oh - 40, cx + ow / 2 + 8, YF + 60, oz + oh + 4);
      a.rect(cx - ow / 2, YF, cx + ow / 2, 0, 'EQUIP-DETAIL');
      a.log('Added the frame around the stage opening, the valance, sill, curtains, wings and the back panel (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic sports ball trolley',
    desc: (v) => `Mobile ball trolley: a base tray on four casters, vertical wire bars around a ${v.nx} x ${v.ny} floor plan, two rim rails, a push handle and ${v.nx * v.ny * v.nz} balls stacked inside.`,
    vs: [['holds 8 balls', 22, 22, 31, 0, { nx: 2, ny: 2, nz: 2 }], ['holds 18 balls', 31, 31, 31, 0, { nx: 3, ny: 3, nz: 2 }], ['holds 24 balls, tall', 31, 22, 49, 0, { nx: 3, ny: 2, nz: 4 }]],
    build: (a, v) => {
      const { X0, X1, YF, Z0, Z1, cx, cy } = a, ch = 100, tz = Z0 + ch, r = 115, bx0 = X0 + 35, bx1 = X1 - 35, by0 = YF + 35, by1 = -35;
      a.outline(); a.box(X0, YF, tz, X1, 0, tz + 22);
      for (const [x, y] of [[X0 + 45, YF + 45], [X1 - 45, YF + 45], [X0 + 45, -45], [X1 - 45, -45]]) { a.caster(x, y, ch); a.circ(x, y, 22, 'EQUIP-HIDDEN'); }
      const topz = Z1 - 60, nb = 3;
      for (let i = 0; i <= nb * 2; i++) { const t = i / (nb * 2); for (const y of [by0, by1]) trun(a, [[bx0 + (bx1 - bx0) * t, y, tz + 22], [bx0 + (bx1 - bx0) * t, y, topz]], 4, 4); if (i > 0 && i < nb * 2) for (const x of [bx0, bx1]) trun(a, [[x, by0 + (by1 - by0) * t, tz + 22], [x, by0 + (by1 - by0) * t, topz]], 4, 4); }
      for (const z of [tz + 22 + (topz - tz - 22) * 0.45, topz]) { trun(a, [[bx0, by0, z], [bx1, by0, z], [bx1, by1, z], [bx0, by1, z], [bx0, by0, z]], 6, 5); }
      trun(a, [[bx0 + 20, by1, topz], [bx0 + 20, by1 + 60, Z1 - 5], [bx1 - 20, by1 + 60, Z1 - 5], [bx1 - 20, by1, topz]], 8, 6);
      for (let k = 0; k < v.nz; k++) for (let i = 0; i < v.nx; i++) for (let j = 0; j < v.ny; j++) sph(a, bx0 + 8 + r + i * (2 * r), by0 + 8 + r + j * (2 * r) + 0, tz + 22 + r + k * 2 * r - 0, r - 3, 10, 6);
      a.rect(bx0, by0, bx1, by1, 'EQUIP-DETAIL');
      a.log('Added the base on casters, the wire bar sides, rim rails, handle and ' + v.nx * v.ny * v.nz + ' balls (plan and 3D).');
    } }),
  fam({ cat: 'educational/playground', title: 'Generic playground roundabout',
    desc: (v) => `Push roundabout ${v.dia} in across: a low pedestal and bearing hub, a round deck with a raised rim, ${v.bars} grab bars on posts linked by a top ring, and a centre post with spokes.`,
    vs: [['toddler, 36 in', 36, 36, 22, 0, { dia: 36, bars: 4 }], ['child, 48 in', 48, 48, 28, 0, { dia: 48, bars: 6 }], ['large, 60 in', 60, 60, 32, 0, { dia: 60, bars: 8 }]],
    build: (a, v) => {
      const { Z0, Z1, cx, cy } = a, R = a.W / 2 - 5, dz = Z0 + a.H * 0.28;
      a.cone(cx, cy, Z0, dz - 40, R * 0.3, R * 0.22, 16); a.cyl(cx, cy, dz - 40, dz, R * 0.34, 20); a.cyl(cx, cy, dz, dz + 28, R, 28); ring(a, cx, cy, dz + 28, R - 12, 14, 28, 6);
      a.circ(cx, cy, R); a.circ(cx, cy, R * 0.34, 'EQUIP-HIDDEN'); a.circ(cx, cy, R - 40, 'EQUIP-DETAIL');
      a.cyl(cx, cy, dz + 28, Z1 - 20, 22, 10); a.cyl(cx, cy, Z1 - 20, Z1, 55, 14);
      const rr = R - 90, rz = Z1 - 20;
      for (let i = 0; i < v.bars; i++) { const t = (2 * PI * i) / v.bars, x = cx + rr * m.cos(t), y = cy + rr * m.sin(t); trun(a, [[x, y, dz + 28], [x, y, rz]], 16, 8); trun(a, [[cx, cy, rz], [x, y, rz]], 11, 6); a.line(cx, cy, x, y, 'EQUIP-DETAIL'); }
      ring(a, cx, cy, rz, rr, 14, 28, 6);
      a.log('Added the pedestal and hub, the round deck with rim, ' + v.bars + ' grab-bar posts, the top ring and the centre post with spokes (plan and 3D).');
    } }),
];

export default [...classroom, ...laboratory, ...models, ...playground];
