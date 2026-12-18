/* SPDX-License-Identifier: Apache-2.0 */
/**
 * beam-bearing-test.mjs — how far each beam end sits on its support (beam-bearing.js, plain data):
 *   node tools/bimcraft-test/beam-bearing-test.mjs
 * The model reader, the saved figures and reopening are in design-test.mjs (node bin/test-bimcraft.mjs --design).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const B = await import(path.join(APP, 'beam-bearing.js'));
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) { good++; console.log('  ok   ' + m); } else { bad++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 600) + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;

let turn = 0;
const R = (p) => { const c = Math.cos(turn), s = Math.sin(turn); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
/** A rectangle round a center line. */
const rect = (a, b, t) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l * t / 2, d[0] / l * t / 2]; return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]; };
const beam = (guid, a, b, extra = {}) => ({ guid, name: guid, storey: 1, material: 'concrete', path: [R(a), R(b)], z0: 2500, z1: 3000, ...extra });
const wall = (guid, x, extra = {}, t = 200) => ({ guid, kind: 'wall', storey: 1, poly: rect([x, -3000], [x, 3000], t).map(R), z0: 0, z1: 2500, ...extra });
const girder = (guid, x, extra = {}) => ({ guid, kind: 'beam', storey: 1, poly: rect([x, -2000], [x, 2000], 300).map(R), a: R([x, -2000]), b: R([x, 2000]), z0: 2500, z1: 3000, ...extra });
const run = (beams, supports, fig = {}, imperial = false) => B.bearingFindings({ beams, supports }, B.cleanBearing(fig, imperial));
const seats = (beams, supports) => B.beamSeats(beams, supports);

for (const deg of [0, 30]) {
  turn = deg * Math.PI / 180;
  console.log('== walls turned ' + deg + ' degrees');
  const W = [wall('w', 0), wall('e', 6200)];   // inner faces 6000 apart
  let r = run([beam('B1', [-50, 0], [6140, 0])], W);
  let f = r.findings;
  ok(f.length === 1 && f[0].kind === 'bearing-short' && f[0].level === 'act' && near(f[0].vars.seat, 40) && near(f[0].vars.need, 75) && f[0].guids.includes('e') && f[0].vars.on === 'wall', '1. 150 mm and 40 mm: only the 40 mm end, need 75', f);
  const s = seats([beam('B1', [-50, 0], [6140, 0])], W);
  ok(near(s[0].seat, 150) && near(s[1].seat, 40) && near(s[0].span, 6000), '1. seats 150 and 40, clear span 6000', s);
  ok(run([beam('B1', [-50, 0], [6180, 0])], W).findings.length === 0, '1. lengthened to 80 mm: no finding');
  f = run([beam('B1', [-50, 0], [16180, 0])], [wall('w', 0), wall('e', 16200)]).findings;
  ok(f.length === 1 && near(f[0].vars.need, 88.9, 0.1) && near(f[0].vars.seat, 80), '2. 16 m: need 89, the 80 mm end is listed', f);
  f = run([beam('B1', [-50, 0], [6000, 0])], W).findings;
  ok(f.length === 1 && f[0].kind === 'bearing-none' && f[0].level === 'look' && f[0].guids.join() === 'B1', '3. an end 100 mm short rests on nothing', f);
}
turn = 0;

console.log('== column, girder, continuous, cantilever');
const col = { guid: 'c', kind: 'column', storey: 1, poly: rect([-200, 0], [200, 0], 400), z0: 0, z1: 2500 };
let s = seats([beam('B', [0, 0], [6140, 0])], [col, wall('e', 6200)]);
ok(near(s[0].seat, 200) && s[0].supportKind === 'column', '3. to the center of a 400 column: seat 200', s);
s = seats([beam('B2', [6250, 0], [0, 0])], [wall('e', 6200), girder('g', 0)]);
ok(near(s[1].seat, 150) && s[1].supportKind === 'beam', '4. framing into a 300 girder, stopping at its center line: seat 150, kind beam', s);
let r = run([beam('B2', [6250, 0], [0, 0]), beam('G', [0, -2000], [0, 2000], { path: [[0, -2000], [0, 2000]] })], [wall('e', 6200), girder('G', 0), { ...girder('B2', 0), poly: rect([6250, 0], [0, 0], 300), a: [6250, 0], b: [0, 0] }]);
ok(r.findings.filter((f) => f.guids[0] === 'G' && f.kind === 'bearing-none').length === 2, '4. the secondary does not carry the girder; the girder\'s own ends are on nothing here', r.findings);
ok(run([beam('B', [-50, 0], [12350, 0])], [wall('w', 0), wall('m', 6200), wall('e', 12400, {}, 300)]).findings.length === 0 && seats([beam('B', [-50, 0], [12350, 0])], [wall('w', 0), wall('m', 6200), wall('e', 12400, {}, 300)]).every((x) => x.support !== 'm'), '5. continuous over a middle wall: only the two ends, nothing for the middle one');
r = run([beam('B', [-100, 0], [7800, 0])], [wall('w', 0), wall('e', 6200)]);
ok(r.findings.length === 0 && r.free.length === 1 && r.free[0].end === 'b', '5. a cantilever past its last wall: no finding, a free end', r);

console.log('== skew, steel, timber, heights');
s = seats([beam('B', [-100, -100], [3000, 3000])], [wall('w', 0)]);
ok(near(s[0].seat, 282.84, 0.5), '6. skewed 45 degrees over a 200 wall to the far face: seat 283', s[0]);
const steel = beam('S', [-50, 0], [6160, 0], { material: 'steel' });
const W = [wall('w', 0), wall('e', 6200)];
r = run([steel], W);
ok(r.findings.length === 1 && r.findings[0].vars.need === 100 && near(r.findings[0].vars.seat, 60) && r.findings[0].basis.kind === 'ours' && !r.findings[0].basis.yours, '7. steel 60 mm in: need 100', r.findings);
ok(run([steel], W, { steelMin: 50 }).findings.length === 0, '7. typed 50: it goes');
ok(run([steel], W, { steelMin: 0 }).findings.length === 1, '7. reset (0): it is back');
ok(run([beam('T', [-50, 0], [6135, 0], { material: 'timber' })], W).findings[0].vars.need === 40, 'timber needs 40');
r = run([beam('B', [-50, 0], [6250, 0])], [wall('w', 0, { z1: 2200 }), wall('e', 6200)]);
ok(r.findings.length === 1 && r.findings[0].kind === 'bearing-none' && r.findings[0].out[0] === -1, '8. a wall topped 300 under the beam carries nothing', r.findings);
ok(run([beam('B', [-50, 0], [6250, 0])], [wall('w', 0, { z1: 6000 }), wall('e', 6200, { z1: 2520 })]).findings.length === 0, 'built into a taller wall, or a top 20 over the underside: carried');

console.log('== figures, turned off, odd beams');
const c = B.cleanBearing({ concreteDiv: 20, concreteMin: 'abc', steelMin: 2000, timberMin: 60 });
ok(c.values.concreteDiv === 180 && c.values.concreteMin === 75 && c.values.steelMin === 100 && c.values.timberMin === 60 && c.from.timberMin === 'yours' && c.problems.length === 3, 'a bad figure reads as the start and is said', c);
const inch = B.cleanBearing({}, true).values;
ok(inch.concreteMin === 76.2 && inch.steelMin === 101.6, 'a feet and inches project starts at 3 in and 4 in');
ok(run([steel], W, { off: true }).findings.length === 0, '10. turned off: no findings');
ok(run([beam('Z', [0, 0], [0, 0])], W).findings.length === 0, 'a beam with no length is skipped');
ok(seats([beam('B', [-50, 0], [6140, 0], { storey: null })], W).length === 2, 'a beam with no storey is still measured');
const curved = beam('C', [0, 0], [0, 0], { path: [[-50, 0], [3000, 600], [6140, 0]] });
s = seats([curved], W);
ok(s[0].support === 'w' && s[1].support === 'e' && s[1].seat > 40 && s[1].seat < 41, 'a curved beam is measured along its end tangent', s);
s = seats([beam('B', [-100, 0], [6300, 0], { cutFrom: 250, cutTo: 6240 })], W);
ok(near(s[0].seat, 0) && s[0].support === null && near(s[1].seat, 40), 'a cut beam is measured at its cut ends', s);
r = run([beam('X', [0, 0], [5000, 0]), beam('Y', [0, 1000], [5000, 1000])], []);
ok(r.findings.length === 1 && r.findings[0].kind === 'bearing-level' && r.findings[0].vars.n === 2 && r.findings[0].level === 'look', 'a level with no wall, column or carrying beam: one note, not a line an end', r.findings);

console.log('\nbeam bearing: ' + good + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
