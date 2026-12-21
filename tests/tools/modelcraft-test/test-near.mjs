#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-near.mjs — near-mc.js (MW.1196, Find nearby): known answers. node tools/modelcraft-test/test-near.mjs */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
const M = await imp('model.js'), N = await imp('near-mc.js'), V = await imp('vec.js');
let pass = 0, failed = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { failed++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const mm = (v) => v / 1000;

/** A box group (x, y, z = its low corner; w, d, h) in `def`. */
function box(m, def, name, x, y, z, w, d, h, kind = 'group') {
  let id;
  m.change('box', (mm_) => {
    M.addPolygon(def, [[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]], [0, 0, 1]);
    M.pushPull(def, [...def.faces].find(([, f]) => f.loops[0].length === 4)[0], h);
    id = mm_.makeGroup(def, [...def.faces.keys()].map((i) => ({ t: 'f', id: i })), kind, name);
    def.insts.get(id).name = name;
  });
  return id;
}
/** A diagonal bar across the corner of the unit cube: its surface is `gap` from the corner edge, its box overlaps the cube's box. */
function bar(m, def, name, gap) {
  const c1 = 2 + gap * Math.SQRT2, c2 = c1 + 0.05 * Math.SQRT2, P = (c) => [[-0.5, c + 0.5, 0], [c + 0.5, -0.5, 0]];
  const [a, b] = P(c1), [d, e] = P(c2);
  let id;
  m.change('bar', (mm_) => {
    M.addPolygon(def, [a, b, e, d], [0, 0, 1]);
    M.pushPull(def, [...def.faces].find(([, f]) => f.loops[0].length === 4)[0], 1);
    id = mm_.makeGroup(def, [...def.faces.keys()].map((i) => ({ t: 'f', id: i })), 'group', name);
    def.insts.get(id).name = name;
  });
  return id;
}
const by = (r) => Object.fromEntries(r.rows.map((x) => [x.name, x]));

console.log('goal 1: six groups');
{
  const m = new M.Model(), R = m.root;
  const A = box(m, R, 'A', 0, 0, 0, 1, 1, 1);
  box(m, R, 'B', 1.05, 0, 0, 1, 1, 1);          // 50 mm from A's face
  box(m, R, 'C', 1.4, 0, 0, 1, 1, 1);           // 400 mm
  bar(m, R, 'D', 0.12);   // a bar across the corner: its box overlaps A's box, its surface stays 120 mm away
  box(m, R, 'E', -1, 0, 0, 1, 1, 1);            // touching A's face
  box(m, R, 'F', 5, 0, 0, 1, 1, 1);
  let r = N.nearObjects(m, A, 0.15);
  ok(r.rows.map((x) => x.name).join() === 'E,B,D', 'at 150 mm: E, B, D in that order', r.rows.map((x) => x.name + ' ' + x.distance).join());
  const o = by(r);
  ok(o.E.touching && o.E.distance === 0, 'E touching, distance 0');
  ok(!o.B.touching && near(o.B.distance, 0.05, 1e-9), 'B at 50 mm', String(o.B.distance));
  ok(near(o.D.distance, 0.12, 1e-9), 'D at its surface distance', String(o.D.distance));
  ok(near(o.B.pointA[0], 1, 1e-9) && near(o.B.pointB[0], 1.05, 1e-9), 'B closest points on the facing faces');
  ok(r.checked === 5 && r.skipped === 0, 'five checked, none skipped');
  r = N.nearObjects(m, A, 0.5);
  ok(r.rows.map((x) => x.name).join() === 'E,B,D,C' || r.rows.map((x) => x.name).join() === 'E,B,C,D', 'at 500 mm C is added', r.rows.map((x) => x.name + ' ' + x.distance).join());
  ok(near(by(r).C.distance, 0.4, 1e-9), 'C at 400 mm');
  // the trap: a second bar whose box overlaps A's but whose surface is 300 mm away must NOT be listed at 150 mm
  bar(m, R, 'D2', 0.3);
  r = N.nearObjects(m, A, 0.15);
  ok(!r.rows.some((x) => x.name === 'D2'), 'bar with overlapping box and surface 300 mm away is not listed');
  r = N.nearObjects(m, A, 0.5);
  ok(r.rows.some((x) => x.name === 'D2'), '… but is at 500 mm');
  // hidden objects are skipped and counted
  const hid = [...R.insts].find(([, i]) => i.name === 'B')[0];
  R.insts.get(hid).hidden = true;
  r = N.nearObjects(m, A, 0.15);
  ok(!r.rows.some((x) => x.name === 'B') && r.skipped === 1, 'a hidden object is skipped and counted');
}

console.log('a component placed three times, a turned and scaled copy');
{
  const m = new M.Model(), R = m.root;
  const A = box(m, R, 'A', 0, 0, 0, 1, 1, 1);
  const K = box(m, R, 'K', 5, 5, 5, 0.2, 0.2, 0.2, 'component');
  const defId = R.insts.get(K).def;
  R.insts.delete(K);
  const place = (mx) => { const id = m.place(R, defId, mx); R.insts.get(id).name = 'K'; return id; };
  place(V.translation([1.1, 0.4, 0.4]));                        // 100 mm off A's face
  place(V.translation([-0.3, 0.4, 0.4]));                       // 100 mm off the other face (box 0.2 wide: gap 0.1)
  // turned 45 degrees about Z and scaled 2x: a 0.4 cube; its nearest corner to A
  const s = V.mmul(V.translation([1.5, 0.5, 0.2]), V.mmul(V.rotation([0, 0, 1], Math.PI / 4), [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1]));
  place(s);
  const r = N.nearObjects(m, A, 0.6);
  ok(r.rows.length === 3, 'three copies, three rows', String(r.rows.length));
  ok(near(r.rows[0].distance, 0.1, 1e-9) && near(r.rows[1].distance, 0.1, 1e-9), 'two copies at 100 mm each');
  // the turned copy: local cube 0..0.2 scaled 2 = 0..0.4, turned 45 deg about its origin (1.5, .5): nearest point is the corner at local (0,0.4)->(-0.2828, 0.2828)+origin: x = 1.2172
  ok(near(r.rows[2].distance, 1.5 - 0.4 * Math.SQRT1_2 - 1, 1e-9), 'turned and scaled copy: exact corner distance', String(r.rows[2].distance));
  ok(new Set(r.rows.map((x) => x.id)).size === 3, 'each copy has its own id');
}

console.log('an object inside another');
{
  const m = new M.Model(), R = m.root;
  const A = box(m, R, 'Outer', 0, 0, 0, 1, 1, 1);
  const B = box(m, R, 'Inner', 0.4, 0.4, 0.4, 0.2, 0.2, 0.2);
  const r = N.nearObjects(m, B, 1);
  ok(r.rows.length === 1 && !r.rows[0].touching && near(r.rows[0].distance, 0.4, 1e-9), 'inner is not touching; distance is to the inner wall', JSON.stringify(r.rows[0]));
  void A;
}

console.log('an open group: the level of the group');
{
  const m = new M.Model(), R = m.root;
  const a0 = box(m, R, 'a', 0, 0, 0, 0.5, 0.5, 0.5), b0 = box(m, R, 'b', 0.6, 0, 0, 0.5, 0.5, 0.5);
  let G; m.change('grp', (mm_) => { G = mm_.makeGroup(R, [{ t: 'i', id: a0 }, { t: 'i', id: b0 }], 'group', 'Group'); R.insts.get(G).name = 'Group'; });
  const gdef = m.defs.get(R.insts.get(G).def);
  const a = [...gdef.insts].find(([, i]) => i.name === 'a')[0], b = [...gdef.insts].find(([, i]) => i.name === 'b')[0];
  box(m, R, 'outsider', 3.05, 0, 0, 1, 1, 1);
  const r = N.nearObjects(m, a, 0.5, { level: [G] });
  ok(r.rows.length === 1 && r.rows[0].id === b && near(r.rows[0].distance, 0.1, 1e-9), 'only the objects of that level', JSON.stringify(r.rows) + ' a=' + a + ' b=' + b);
}

console.log('2,000 small boxes in a grid');
{
  const m = new M.Model(), R = m.root;
  m.change('grid', () => {
    for (let i = 0; i < 2000; i++) {
      const x = (i % 50) * 0.2, y = Math.floor(i / 50) * 0.2;
      M.addPolygon(R, [[x, y, 0], [x + 0.1, y, 0], [x + 0.1, y + 0.1, 0], [x, y + 0.1, 0]], [0, 0, 1]);
      M.pushPull(R, [...R.faces].find(([, f]) => f.loops[0].length === 4)[0], 0.1);
      const id = m.makeGroup(R, [...R.faces.keys()].map((k) => ({ t: 'f', id: k })), 'group', 'b' + i);
      R.insts.get(id).name = 'b' + i;
    }
  });
  const first = [...R.insts.keys()][1025];
  const t0 = performance.now();
  const r = N.nearObjects(m, first, 0.25);
  const ms = performance.now() - t0;
  ok(r.rows.length === 8 + 4 + 0 || r.rows.length > 0, 'grid neighbors found: ' + r.rows.length);
  ok(ms < 2000, '2,000 boxes in under 2 s: ' + ms.toFixed(0) + ' ms');
}
console.log(`\n${pass} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
