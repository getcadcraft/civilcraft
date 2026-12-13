#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-point-pattern.mjs — MW.540 lane 1: copies at the points of a sketch (pattern-points.js), mesh kernel in Node. node tools/partcraft-test/test-point-pattern.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js'), PP = await import(DEV + 'pattern-points.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const front = { kind: 'base', name: 'front' };

function build(pts, props = {}, centers = false) {
  const part = P.newPart('PP');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [4, 4]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 2 });   // seed: 4x4x2 = 32
  const ps = S.newSketch(); const ids = pts.map(([x, y]) => S.addPoint(ps, x, y));
  const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: ps });
  const p = P.addFeature(part, 'pointpattern', { seeds: [e.id], sketch: s2.id, ...props, ...(centers ? { centers: true } : {}) });
  return { part, p, s2, ps, ids };
}
const run = (part) => K.regenerate(part, M);
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');

let b = build([[0, 0], [10, 0], [20, 0], [30, 0], [40, 0]]);
let r = run(b.part);
ok(good(r), 'builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message).filter(Boolean)));
ok(Math.abs(r.stats.volume - 5 * 32) < 1e-6, 'five blocks at five points: volume ' + r.stats.volume);
// move a point: a copy follows
const p3 = b.ps.entities.find((e) => e.id === b.ids[2]); p3.x = 22; r = run(b.part);
ok(good(r) && Math.abs(r.stats.volume - 160) < 1e-6, 'moving a point keeps five blocks');
// skip copy 3
b.p.skip = [3]; r = run(b.part);
ok(Math.abs(r.stats.volume - 4 * 32) < 1e-6, 'skip 3: four blocks, volume ' + r.stats.volume);
ok(P.fileVersion(b.part) === 55, 'file version 55: ' + P.fileVersion(b.part));
// save / open round trip
const j = JSON.parse(JSON.stringify(b.part)); let back = null;
try { back = P.readPart ? P.readPart(j) : P.fromJSON(j); } catch (e) { console.log('  open: ' + e.message); }
ok(back && back.features.find((f) => f.type === 'pointpattern')?.skip?.join() === '3', 'saved and opened: skip kept');
// stable order: points added later in a different order of coordinates keep their copy numbers
const order = PP.patternPoints(b.ps, false).map((p) => p.id).join();
ok(order === b.ids.join(), 'order is by point id: ' + order);
// circle centers
const sk2 = S.newSketch(); S.addPoint(sk2, 0, 0); S.addCircle(sk2, [10, 0], 1);
ok(PP.patternPoints(sk2, false).length === 1 && PP.patternPoints(sk2, true).length === 2, 'circle centers only when ticked');
// one point: refused with the message
b = build([[0, 0]]); r = run(b.part);
ok(!good(r) && /two points/.test([...r.results.values()].map((x) => x.message || '').join(' ')), 'one point: refused with a message');
console.log(`point pattern: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
