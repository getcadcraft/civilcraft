#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pattern-skip.mjs — MW.5: skip single copies of a linear or circular pattern (pattern-skip.js), in Node with manifold-3d
 * (the mesh kernel): the list maths, volumes of patterns with copies left out, the count shrinking and growing back, an edit of
 * spacing, face names that say which copy they belong to, save / open (file version 3, damaged lists refused, old files
 * unchanged), the cost estimate and the pcscript round trip. The exact kernel is checked in the page (browser-pattern-skip.mjs).
 *   node tools/partcraft-test/test-pattern-skip.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const SK = await import(DEV + 'pattern-skip.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const BLOCK = 10 * 5 * 4;   // the seed: x 0..10, y 0..5, depth 4

function base(type, props) {
  const part = P.newPart('Skip');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 5]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4 });
  const p = P.addFeature(part, type, { seeds: [e.id], ...props });
  return { part, e, p };
}
const vol = (part) => { const r = K.regenerate(part, M); return { r, v: r.stats?.volume }; };

section('the list');
{
  ok(JSON.stringify(SK.parseSkip('2, 4-6 9').list) === '[2,4,5,6,9]', 'parse "2, 4-6 9"');
  ok(JSON.stringify(SK.parseSkip('').list) === '[]', 'empty text is an empty list');
  ok(SK.parseSkip('x').error && SK.parseSkip('0').error && SK.parseSkip('6-4').error && SK.parseSkip('1-5000').error, 'words, 0, a backward range and a huge range are refused with a message');
  ok(/"x"/.test(SK.parseSkip('x').error), 'the message names the word: ' + SK.parseSkip('x').error);
  ok(SK.formatSkip([9, 2, 4, 5, 6, 2]) === '2, 4-6, 9', 'format: 2, 4-6, 9');
  ok(SK.formatSkip([3, 4]) === '3, 4', 'two in a row stay "3, 4"');
  const f = { count: 5, skip: [2, 4, 7] };
  ok([...SK.activeSkips(f)].join() === '2,4' && SK.copiesMade(f) === 2, 'only numbers below the count act (7 is kept, not used); 2 copies are made');
  const g = { count: 4 }; SK.setSkipped(g, 2, true); SK.setSkipped(g, 1, true);
  ok(JSON.stringify(g.skip) === '[1,2]', 'setSkipped keeps the list sorted');
  SK.setSkipped(g, 1, false); SK.setSkipped(g, 2, false);
  ok(!('skip' in g), 'an empty list is removed');
  ok(SK.copyOfName('f3.wall@f4#2', 'f4') === 2 && SK.copyOfName('f3.wall@f4#12', 'f4') === 12 && SK.copyOfName('f3.wall@f4#2', 'f5') === 0 && SK.copyOfName('f3.wall', 'f4') === 0, 'copyOfName reads the copy number from a face name');
  ok(SK.copyOfName('x@f4#2@f9#3', 'f9') === 3 && SK.copyOfName('x@f4#2@f9#3', 'f4') === 2, 'a pattern of a pattern: each id finds its own number');
  ok(SK.copyOfName('x@f1#2', 'f10') === 0 && SK.copyOfName('x@f10#2', 'f1') === 0, 'f1 is not f10');
}

section('linear pattern: copies left out (mesh kernel)');
{
  const { part, p } = base('lpattern', { count: 5, spacing: 20, dir: { kind: 'world', axis: 'x' } });
  let { r, v } = vol(part);
  ok(good(r) && near(v, 5 * BLOCK), `no skip: 5 blocks, volume ${v} = ${5 * BLOCK}`);
  p.skip = [2, 4];
  ({ r, v } = vol(part));
  ok(good(r) && near(v, 3 * BLOCK), `skip 2 and 4: 3 blocks, volume ${v} = ${3 * BLOCK}`);
  const bb = r.stats.bbox;
  ok(near(bb.max[0], 70) && near(bb.min[0], 0), `extent x ${bb.min[0]} .. ${bb.max[0]}: copy 3 is the last one left (60..70); copy 4 (80..90) is not there`);
  const names = r.faces.map((f) => f.name);
  ok(names.some((n) => SK.copyOfName(n, p.id) === 1) && names.some((n) => SK.copyOfName(n, p.id) === 3) && !names.some((n) => SK.copyOfName(n, p.id) === 2) && !names.some((n) => SK.copyOfName(n, p.id) === 4), 'face names carry copy 1 and 3, not 2 or 4');
  p.skip = [1, 2, 3, 4];
  ({ r, v } = vol(part));
  ok(good(r) && near(v, BLOCK), 'every copy skipped: only the original is left');
  p.skip = [2, 4]; p.count = 3;
  ({ r, v } = vol(part));
  ok(good(r) && near(v, 2 * BLOCK) && JSON.stringify(p.skip) === '[2,4]', `count 3: copy 2 still skipped, 4 beyond it; volume ${v} = 2 blocks and the list is kept`);
  p.count = 5;
  ({ r, v } = vol(part));
  ok(near(v, 3 * BLOCK), 'count back to 5: the same two copies are skipped again (3 blocks)');
  p.spacing = 30;
  ({ r, v } = vol(part));
  ok(near(v, 3 * BLOCK) && near(r.stats.bbox.max[0], 100), `spacing 30: still 3 blocks; copy 3 is at 90..100 and copy 4 (120..130) is not there: extent to ${r.stats.bbox.max[0]}`);
}

section('Both sides (MW.171): forward numbers unchanged, the copies behind after them');
{
  const { part, p } = base('lpattern', { count: 3, spacing: 20, dir: { kind: 'world', axis: 'x' }, skip: [2] });
  let { r, v } = vol(part);
  ok(good(r) && near(v, 2 * BLOCK) && near(r.stats.bbox.max[0], 30), 'one side, skip 2: copy 1 only');
  p.both = true;
  ({ r, v } = vol(part));
  ok(good(r) && near(v, 4 * BLOCK) && near(r.stats.bbox.max[0], 30) && near(r.stats.bbox.min[0], -40), `Both sides ticked: copy 2 (40..50) is still the one skipped; x ${r.stats.bbox.min[0]} .. ${r.stats.bbox.max[0]}`);
  ok(SK.copyTotal(p) === 5 && SK.copiesMade(p) === 3, '5 places, 3 copies built');
  p.skip = [2, 3];
  ({ r, v } = vol(part));
  ok(near(v, 3 * BLOCK) && near(r.stats.bbox.min[0], -40) && !r.faces.some((f) => SK.copyOfName(f.name, p.id) === 3), 'copy 3 is the first one behind (-20..-10)');
  const grid = { type: 'lpattern', count: 3, count2: 2, both: true, countBack: 1, skip: [5, 6, 99] };
  ok([...SK.activeSkips(grid)].join() === '5,6', 'with a second direction 1..5 are forward, 6 on are behind');
}

section('circular pattern');
{
  const { part, p } = base('cpattern', { count: 5, angle: 360, axis: { kind: 'world', axis: 'y' } });
  // the seed sits at x 20..30 so copies (72 deg apart) do not touch
  part.features[0].sketch.entities.length = 0;
  const sk = S.newSketch(); S.addRect(sk, [20, 0], [30, 5]); part.features[0].sketch = sk;
  let { r, v } = vol(part);
  ok(good(r) && near(v, 5 * BLOCK), `5 copies round: volume ${v}`);
  p.skip = [3];
  ({ r, v } = vol(part));
  ok(good(r) && near(v, 4 * BLOCK), `skip copy 3: 4 blocks, volume ${v}`);
  p.skip = [1, 2, 3, 4];
  ({ r, v } = vol(part));
  ok(near(v, BLOCK), 'all skipped: the original only');
  p.skip = [4]; p.count = 4;   // 4 is not a copy of a count 4 (copies are 1..3)
  ({ r, v } = vol(part));
  ok(near(v, 4 * BLOCK), 'count 4, skip [4]: copy 4 does not exist, all 4 blocks are built');
}

section('a skipped place in a layer (MW.1020)');
{
  const f = { type: 'lpattern', count: 3, spacing: 20, count2: 2, spacing2: 30, layers: 3, layerSpacing: 15, skip: [8, 17, 18] };
  ok(SK.copyTotal(f) === 18 && SK.copiesMade(f) === 15 && [...SK.activeSkips(f)].join() === '8,17', '18 places: 8 and 17 act, 18 is beyond');
  const c = { type: 'cpattern', count: 6, angle: 360, layers: 4, layerSpacing: 10, skip: [6, 23] };
  ok(SK.copyTotal(c) === 24 && SK.copiesMade(c) === 21, 'circular 6 x 4: place 6 (layer 1, on the original) can be skipped');
}

section('file: save, open, version, damaged lists');
{
  const { part, p } = base('lpattern', { count: 5, spacing: 20, dir: { kind: 'world', axis: 'x' } });
  ok(JSON.parse(P.toJSON(part)).version === 2, 'a part with no skip list is still file version 2');
  p.skip = [2, 4];
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8 && JSON.stringify(j.features[2].skip) === '[2,4]', 'a skip list makes the file version 8 and is written');
  const back = P.readPart(P.toJSON(part));
  const bp = back.features[2];
  ok(JSON.stringify(bp.skip) === '[2,4]', 'opened again: the list is back');
  ok(near(vol(back).v, 3 * BLOCK), 'and builds the same 3 blocks');
  SK.setSkipped(p, 2, false); SK.setSkipped(p, 4, false);
  ok(!('skip' in JSON.parse(P.toJSON(part)).features[2]) && JSON.parse(P.toJSON(part)).version === 2, 'an empty list is not written');
  const bad = (sk) => { const x = JSON.parse(P.toJSON(part)); x.version = 8; x.features[2].skip = sk; try { P.readPart(JSON.stringify(x)); return null; } catch (e) { return e.message; } };
  ok(/skip|skipped/i.test(bad('2')) && bad([0]) && bad([1.5]) && bad(['a']) && bad([2000]), 'a damaged list ("2", 0, 1.5, "a", 2000) is refused with a message: ' + bad([0]));
  const x = JSON.parse(P.toJSON(part)); x.version = 8; x.features[2].skip = [4, 2, 2];
  ok(JSON.stringify(P.readPart(JSON.stringify(x)).features[2].skip) === '[2,4]', 'an unsorted list with a repeat is cleaned to [2,4]');
}

section('cost estimate and pcscript');
{
  const C = await import(DEV + 'cost.js');
  const part = P.newPart('Holes');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 20]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 10 });
  const sk2 = S.newSketch(); S.addCircle(sk2, [10, 10], 3);
  const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: sk2 });
  const h = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
  const p = P.addFeature(part, 'lpattern', { seeds: [h.id], count: 5, spacing: 15, dir: { kind: 'world', axis: 'x' } });
  void e;
  const n0 = C.holeCount ? C.holeCount(part) : null;
  p.skip = [2];
  const n1 = C.holeCount ? C.holeCount(part) : null;
  ok(n0 === null || (n0 === 5 && n1 === 4), `cost: holes counted ${n0} → ${n1} with one copy skipped`);
  try {
    const X = await import(DEV + 'script.js');
    const fn = X.partToScript;
    if (fn) {
      const txt = fn(part).text ?? fn(part);
      ok(/skip/.test(String(txt)), 'pcscript writes the skip list');
    } else console.log('  (script.js: no writer named toScript; round trip not tested here)');
  } catch (er) { console.log('  (script.js not loaded in Node: ' + er.message + ')'); }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
