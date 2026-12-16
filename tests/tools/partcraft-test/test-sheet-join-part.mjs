#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-sheet-join-part.mjs — Join by bend as a feature on the mesh kernel (0.15 MW.484): two base flanges → one solid, one flat,
 *  one bend; exact figures worked by hand. Light (a few boxes).  node tools/partcraft-test/test-sheet-join-part.mjs [--verbose] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), U = await import(DEV + 'sheet-unfold.js'), V = await import(DEV + 'vec.js');
const { default: Module } = await import(path.resolve(DEV, '../../../vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const BA = (deg, r = 2, t = 2) => deg * Math.PI / 180 * (r + 0.44 * t);
const build = (part) => K.regenerate(part, M, { checkpoints: false });
const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([, x]) => x.message).join('; ');
const edgeNear = (r, at) => { const e = r.edges.filter((x) => x.type === 'line').sort((a, b) => V.len(V.sub(a.at, at)) - V.len(V.sub(b.at, at)))[0]; return { faces: [...e.faces], at: [...e.at] }; };

/** A base flange over the box lo…hi (one of its sizes is the thickness): the sketch lies on the XY or YZ plane. */
function wallOn(part, plane, pts, t = 2, extra = {}) {
  const sk = S.newSketch();
  S.addRect(sk, pts[0], pts[1]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk });
  return P.addFeature(part, 'sheetbase', { sketch: s.id, t, r: 2, k: 0.44, ...extra });
}
/** Two walls: a flat one z 0…2 from x = x0 to 30, and an upright one x 0…2 from z = 10 to 40 (both 50 along y). */
function pair({ x0 = 10, t2 = 2, up = null } = {}) {
  const part = P.newPart('Join');
  const a = wallOn(part, 'front', [[x0, 0], [30, 50]]);
  const b = wallOn(part, 'right', [[-40, 0], [-10, 50]], t2);
  if (up) up(part, a, b);
  return { part, a, b };
}
const r0 = build(pair().part);
ok(!why(r0), 'two walls build: ' + why(r0));
if (process.argv.includes('--verbose')) console.log(r0.stats.bbox, r0.stats.bodies);
const picks = (r) => [edgeNear(r, [10, 25, 2]), edgeNear(r, [2, 25, 10])];

console.log('== 90°, both walls extend 6');
let { part, a, b } = pair();
const j = P.addFeature(part, 'sheetjoin', { edges: picks(r0), r: null });
let r = build(part);
ok(!why(r), '90° join builds: ' + why(r));
let info = r.results.get(j.id).info?.join;
ok(info && near(info.angle, 90) && near(info.changes[0], 6) && near(info.changes[1], 6), 'card: 90°, +6 and +6 ' + JSON.stringify(info));
ok(r.stats.bodies === 1, 'one body: ' + r.stats.bodies);
ok(near(r.stats.bbox.min[0], 0, 1e-6) && near(r.stats.bbox.min[2], 0, 1e-6) && near(r.stats.bbox.max[2], 40, 1e-6) && near(r.stats.bbox.max[0], 30, 1e-6), 'box 0…30 × 0…40');
let vol = 26 * 50 * 2 + 36 * 50 * 2 + Math.PI / 4 * 12 * 50;
ok(Math.abs(r.stats.volume - vol) < 4, `volume ${r.stats.volume} ≈ ${vol}`);
let fl = U.flatFromRegen(part, r);
const size = (f) => [f.box.x1 - f.box.x0, f.box.y1 - f.box.y0].sort((x, y) => x - y);
const loops = (f) => f.segs.filter((s) => s.type === 'line').length;
ok(near(size(fl)[0], 50) && near(size(fl)[1], 62 + BA(90)) && near(fl.area, 50 * (62 + BA(90)), 1e-6), `flat 50 × ${62 + BA(90)}: ${size(fl)} area ${fl.area}`);
ok(loops(fl) === 4 && !fl.notes.length && !fl.overlap, 'one outline, no notes: ' + fl.segs.length + ' ' + fl.notes.join(' '));
ok(fl.bends.length === 1 && near(fl.bends[0].ba, BA(90), 1e-12) && near(fl.bends[0].angle, 90) && fl.bends[0].r === 2 && fl.bends[0].name === j.name, 'one bend line, named, 90° R2');
ok(near(Math.hypot(fl.bends[0].a[0] - fl.bends[0].b[0], fl.bends[0].a[1] - fl.bends[0].b[1]), 50), 'bend line 50 long');

console.log('== radius edited, own radius');
j.r = 5; r = build(part);
ok(!why(r) && near(r.results.get(j.id).info.join.changes[0], 3), 'R5: extend 3 ' + why(r));
fl = U.flatFromRegen(part, r);
ok(near(size(fl)[1], 23 + 33 + BA(90, 5)), 'R5 flat ' + size(fl));
j.r = null; a.r = 3; r = build(part);
ok(!why(r) && near(r.results.get(j.id).info.join.changes[0], 5), 'the sheet radius 3 is followed');
a.r = 2;

console.log('== a trim, and a wall changed afterwards');
({ part, a, b } = pair({ x0: 1 }));
let rp = build(part);
const j2 = P.addFeature(part, 'sheetjoin', { edges: [edgeNear(rp, [1, 25, 2]), edgeNear(rp, [2, 25, 10])], r: null });
r = build(part);
ok(!why(r) && near(r.results.get(j2.id).info.join.changes[0], -3), 'trim 3 ' + why(r));
fl = U.flatFromRegen(part, r);
ok(r.stats.bodies === 1 && near(size(fl)[1], 62 + BA(90)) && loops(fl) === 4 && near(fl.area, 50 * (62 + BA(90)), 1e-6), `trimmed flat ${size(fl)} ${fl.area} ${loops(fl)}`);
ok(near(r.stats.bbox.min[0], 0, 1e-6), 'nothing of wall one past the outer face');

console.log('== order of the picks, and a feature after the join on the second wall');
({ part } = pair());
const j3 = P.addFeature(part, 'sheetjoin', { edges: picks(r0).reverse(), r: null });
r = build(part);
ok(!why(r), 'picks reversed build: ' + why(r));
const top = edgeNear(r, [2, 25, 40]);
P.addFeature(part, 'sheetflange', { edge: top, angle: 90, length: 15 });
r = build(part);
ok(!why(r), 'a flange on wall two after the join: ' + why(r));
fl = U.flatFromRegen(part, r);
ok(r.stats.bodies === 1 && fl.bends.length === 2 && near(size(fl)[1], 62 + BA(90) + BA(90) + 15) && near(fl.area, 50 * (77 + 2 * BA(90)), 1e-6) && !fl.overlap, `flat with flange ${size(fl)} ${fl.area}`);

console.log('== 45° and 135°');
for (const deg of [45, 135]) {
  const part2 = P.newPart('A'), a1 = wallOn(part2, 'front', [[10, 0], [30, 50]]);
  // wall two: an open profile's single line is a flat wall in a tilted direction (the sketch on XZ)
  const sk = S.newSketch(), rad = deg * Math.PI / 180;
  const p0 = [-6 * Math.cos(rad), 6 * Math.sin(rad) + 3], p1 = [p0[0] - 25 * Math.cos(rad), p0[1] + 25 * Math.sin(rad)];
  S.addLine(sk, p0, p1);
  const s = P.addFeature(part2, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  let got = null;
  for (const reverse of [false, true]) {
    const b2 = P.addFeature(part2, 'sheetbase', { sketch: s.id, t: 2, r: 2, k: 0.44, depth: 50, reverse });
    let rr = build(part2);
    // the end face of wall two nearest the flat wall, and its long edges
    const ends = rr.edges.filter((e) => e.type === 'line' && e.faces.every((n) => n.startsWith(b2.id)) && near(Math.abs(e.b[1] - e.a[1]), 50, 1e-6));
    const low = ends.sort((x, y) => Math.hypot(x.at[0], x.at[2]) - Math.hypot(y.at[0], y.at[2]))[0];
    const yc = low.at[1];
    const jn = P.addFeature(part2, 'sheetjoin', { edges: [edgeNear(rr, [10, 25, 2]), { faces: [...low.faces], at: [...low.at] }], r: null });
    rr = build(part2);
    if (!why(rr)) { got = { rr, jn, fl: U.flatFromRegen(part2, rr), yc }; break; }
    if (process.argv.includes('--verbose')) console.log(deg, reverse, why(rr), low.at);
    P.removeFeature(part2, jn.id); P.removeFeature(part2, b2.id);
  }
  ok(!!got, deg + '°: builds');
  if (!got) continue;
  const g = got.rr.results.get(got.jn.id).info.join;
  ok(near(g.angle, deg, 1e-6) || near(g.angle, 180 - deg, 1e-6), `${deg}°: the angle found ${g.angle}`);
  ok(got.fl.bends.length === 1 && near(got.fl.bends[0].ba, BA(g.angle), 1e-9), 'bend allowance ' + got.fl.bends[0].ba);
  const want = 20 + g.changes[0] + 25 + g.changes[1] + BA(g.angle);
  ok(got.fl.area && near(got.fl.area, 50 * want, 1e-4), `${deg}°: flat area ${got.fl.area} = 50 × ${want}; bodies ${got.rr.stats.bodies}`);
}

console.log('== refusals');
const refused = (part, edges, re, m) => { const f = P.addFeature(part, 'sheetjoin', { edges, r: null }); const x = build(part).results.get(f.id); ok(x.status === 'error' && re.test(x.message), `${m}: ${x.status} ${x.message}`); };
({ part } = pair({ t2: 3 }));
rp = build(part);
refused(part, [edgeNear(rp, [10, 25, 2]), edgeNear(rp, [3, 25, 10])], /3 mm thick|2 mm and 3 mm/, 'thickness');
({ part } = pair());
rp = build(part);
refused(part, [edgeNear(rp, [10, 25, 2]), edgeNear(rp, [2, 0, 25])], /parallel/, 'not parallel');
({ part } = pair());
refused(part, [edgeNear(r0, [10, 25, 2]), edgeNear(r0, [30, 25, 2])], /same sheet/, 'same sheet');
({ part } = pair());
refused(part, [], /pick the end edge/, 'nothing picked');
const single = P.newPart('S'); wallOn(single, 'front', [[0, 0], [30, 50]]);
refused(single, [], /two separate walls/, 'one wall');

console.log('== the file: saved and read again');
({ part } = pair());
P.addFeature(part, 'sheetjoin', { edges: picks(r0), r: 3 });
const text = P.toJSON(part);
ok(JSON.parse(text).version === 120, "file version " + JSON.parse(text).version);
const back = P.readPart(text);
const f2 = (back.part || back).features.at(-1);
ok(f2.type === 'sheetjoin' && f2.r === 3 && f2.edges.length === 2, 'sheetjoin survives the file');
ok(!why(build(back.part || back)), 'and rebuilds');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
