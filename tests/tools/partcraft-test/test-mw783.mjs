#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mw783.mjs — 0.15 MW.783: Sizes per copy of a Point pattern, mesh kernel volumes in Node. node tools/partcraft-test/test-mw783.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js'), PV = await import(DEV + 'pattern-values.js'), V = await import(DEV + 'vec.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

// a 40 x 20 x 10 plate, a 4 mm blind hole 6 deep on its top face, a sketch with three points on that face
const front = { kind: 'base', name: 'front' };
const part = P.newPart('MW783');
const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
let r = K.regenerate(part, M);
const top = { kind: 'face', feature: 'f2', face: 'end' };   // the top of the extrude
const hs = S.newSketch(); S.addPoint(hs, 5, 10);
const s2 = P.addFeature(part, 'sketch', { plane: top, sketch: hs });
const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 4, depth: 6, through: false });
const ps = S.newSketch(); for (const x of [5, 18, 32]) S.addPoint(ps, x, 10);
const s3 = P.addFeature(part, 'sketch', { plane: top, sketch: ps });
const pat = P.addFeature(part, 'pointpattern', { seeds: [hole.id], sketch: s3.id });
const PLATE = 8000;
const run = () => { r = K.regenerate(part, M); return r; };
const msg = () => [...r.results.values()].map((x) => x.message || '').join(' ');
const removed = () => PLATE - r.stats.volume;
// one blind hole with its 118 degree point, measured from a part with only that hole
const one = (d, depth) => {
  const keep = { d: hole.d, depth: hole.depth, on: pat.suppressed };
  hole.d = d; hole.depth = depth; pat.suppressed = true; run();
  const v = removed(); hole.d = keep.d; hole.depth = keep.depth; pat.suppressed = keep.on; return v;
};
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const want4 = one(4, 6), want6 = one(6, 6), want8 = one(8, 3), want5 = one(5, 6), want45 = one(4.5, 6);
run();
ok(msg().trim() === '' && near(removed(), 3 * want4), 'three equal holes: ' + removed() + ' want ' + 3 * want4 + ' ' + msg());
ok(P.fileVersion(part) === 55, 'no sizes: file version 55, got ' + P.fileVersion(part));
const plain = P.toJSON(part);
ok(!plain.includes('"values"'), 'no sizes: nothing extra is written');

ok(PV.valueColumns(part, pat).map((c) => c.field).join() === 'd,depth', 'columns of a blind simple hole: ' + PV.valueColumns(part, pat).map((c) => c.field));
const K1 = hole.id + '.d', K2 = hole.id + '.depth';
pat.values = { 1: { [K1]: '6' }, 2: { [K1]: '8', [K2]: '3' } };
run();
ok(msg().trim() === '' && near(removed(), want4 + want6 + want8), 'row 1 d 6, row 2 d 8 depth 3: ' + removed() + ' want ' + (want4 + want6 + want8) + ' ' + msg());
ok(hole.d === 4 && hole.depth === 6, 'the original stays as it was');
delete pat.values[2];
run();
ok(near(removed(), 2 * want4 + want6), 'cleared row follows the seed: ' + removed());
hole.d = 5; run();
ok(near(removed(), 2 * want5 + want6), 'blank cells follow a changed seed: ' + removed());
hole.d = 4;
pat.values[2] = { [K2]: '6' }; hole.d = 4.5; run();   // a typed depth, a blank diameter
ok(near(removed(), 2 * want45 + want6), 'one typed cell, the other follows: ' + removed());
hole.d = 4;

// names and formulas
part.params = { vars: [{ name: 'big', expr: '3' }], links: [] };
pat.values = { 1: { [K1]: 'big*2' } };
run();
ok(near(removed(), 2 * want4 + want6), 'a formula of a parameter: ' + removed() + ' ' + msg());
ok(PV.namesInValues(pat).join() === 'big', 'names in the cells');
const key1 = PV.valuesKey(part, pat);
part.params.vars[0].expr = '4'; run();
ok(PV.valuesKey(part, pat) !== key1 && near(removed(), 2 * want4 + one(8, 6)), 'a changed parameter changes the copy: ' + removed());
run();
PV.renameInValues(part.features, 'big', 'wide'); part.params.vars[0].name = 'wide';
ok(pat.values[1][K1] === 'wide*2', 'a renamed parameter is renamed in the cell: ' + pat.values[1][K1]);

// a copy that fails is named by number; nothing is dropped in silence
pat.values = { 2: { [K1]: '-1' } }; run();
ok(r.results.get(pat.id).status === 'error' && /[Cc]opy 2\b/.test(r.results.get(pat.id).message), 'a bad size names copy 2: ' + r.results.get(pat.id).message);
pat.values = { 1: { [K1]: 'nothing' } }; run();
ok(r.results.get(pat.id).status === 'error' && /[Cc]opy 1\b/.test(r.results.get(pat.id).message), 'an unknown name names copy 1: ' + r.results.get(pat.id).message);

// a size the seed no longer uses is warned about, not lost
pat.values = { 1: { [K2]: '3' } }; hole.through = true; run();
ok(r.results.get(pat.id).status !== 'error' && /not used/i.test(r.results.get(pat.id).warning || r.results.get(pat.id).message || ''), 'Through all: the depth cell is warned as unused: ' + JSON.stringify(r.results.get(pat.id).message));
hole.through = false;

// a skipped copy keeps its row
pat.values = { 2: { [K1]: '6' } }; pat.skip = [1]; run();
ok(near(removed(), want4 + want6), 'copy 1 skipped, copy 2 keeps its row: ' + removed());
delete pat.skip;

// save and open
pat.values = { 1: { [K1]: '6' }, 2: { [K1]: ' 8 ', [K2]: '', 'bad key': '1' } };
ok(P.fileVersion(part) === 105, 'with sizes: file version 105, got ' + P.fileVersion(part));
const back = P.readPart(JSON.parse(P.toJSON(part))).features.find((f) => f.id === pat.id);
ok(JSON.stringify(back.values) === JSON.stringify({ 1: { [K1]: '6' }, 2: { [K1]: '8' } }), 'saved and opened, blanks left out: ' + JSON.stringify(back.values));

// paste from a spreadsheet
ok(JSON.stringify(PV.parseBlock('Diameter\tDepth\n6\t\n8\t3\n')) === JSON.stringify([['6', ''], ['8', '3']]), 'paste: tabs, heading left out, blank kept');
ok(JSON.stringify(PV.parseBlock('6;2,5\r\n8;3')) === JSON.stringify([['6', '2,5'], ['8', '3']]), 'paste: semicolons');
// an extruded boss: its depth per copy
{
  const q = P.newPart('boss');
  const bs = S.newSketch(); S.addCircle(bs, [5, 10], 2);
  const a = P.addFeature(q, 'sketch', { plane: front, sketch: bs });
  const boss = P.addFeature(q, 'extrude', { sketch: a.id, op: 'add', end: 'blind', depth: 5 });
  const v1 = K.regenerate(q, M).stats.volume;
  const at = S.newSketch(); for (const x of [5, 18, 32]) S.addPoint(at, x, 10);
  const b = P.addFeature(q, 'sketch', { plane: front, sketch: at });
  const pp = P.addFeature(q, 'pointpattern', { seeds: [boss.id], sketch: b.id });
  pp.values = { 1: { [boss.id + '.depth']: '8' } };
  const res = K.regenerate(q, M);
  ok(res.results.get(pp.id).status !== 'error' && near(res.stats.volume, v1 * (5 + 8 + 5) / 5), 'extrude depth per copy: ' + res.stats.volume + ' want ' + v1 * 18 / 5 + ' ' + res.results.get(pp.id).message);
}
// a revolve: its angle per copy
{
  const q = P.newPart('turn');
  const rs = S.newSketch(); S.addRect(rs, [2, 0], [4, 3]); S.addLine(rs, [0, 0], [0, 5], { construction: true });
  const a = P.addFeature(q, 'sketch', { plane: front, sketch: rs });
  const turn = P.addFeature(q, 'revolve', { sketch: a.id, op: 'add', angle: 90 });
  const v1 = K.regenerate(q, M).stats.volume;
  const at = S.newSketch(); for (const x of [0, 20, 40]) S.addPoint(at, x, 0);
  const b = P.addFeature(q, 'sketch', { plane: front, sketch: at });
  const pp = P.addFeature(q, 'pointpattern', { seeds: [turn.id], sketch: b.id });
  pp.values = { 1: { [turn.id + '.angle']: '180' } };
  const res = K.regenerate(q, M);
  ok(v1 > 0 && res.results.get(pp.id).status !== 'error' && Math.abs(res.stats.volume - 4 * v1) < 0.005 * 4 * v1, 'revolve angle per copy: ' + res.stats.volume + ' want ' + 4 * v1 + ' ' + res.results.get(pp.id).message);
}
console.log(`partcraft mw783: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
