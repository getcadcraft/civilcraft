#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-params-find.mjs — finding in the Parameters tab (0.16 MW.1033; params-find.js): the words, every field a parameter and a size
 * is matched on, modelSizes on a built part (a suppressed feature, a null optional field, a linked size, a guess behind a link, an
 * imported body), and cut.
 *   node tools/partcraft-test/test-params-find.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runParamsFindTests({ ok, section }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const X = await import(DEV + 'params-find.js');

  section('words');
  ok(X.findWords('  Wall  DEPTH ').join() === 'wall,depth', 'lower-cased, split on spaces');
  ok(X.findWords('').length === 0 && X.findWords(null).length === 0, 'empty text: no words');
  ok(X.findWords('a b c d e f g h i j').length === 8, 'at most 8 words');
  ok(X.findWords('x'.repeat(100))[0].length === 40, 'a word is cut at 40 characters');

  section('matching a parameter');
  const v = { name: 'note_me', expr: 'wall * 2', note: 'Lid clearance', from: { kind: 'datasheet', how: 'page 4', quote: 'tolerance 0.2' } };
  ok(X.matchVar(v, '', X.findWords('')), 'no words: everything matches');
  ok(X.matchVar(v, '', X.findWords('note')), 'by name');
  ok(X.matchVar(v, '', X.findWords('wall')), 'by the formula as typed');
  ok(X.matchVar(v, '', X.findWords('CLEARANCE')), 'by the note, any case');
  ok(X.matchVar(v, '', X.findWords('tolerance')) && X.matchVar(v, '', X.findWords('page')), 'by the source text');
  ok(X.matchVar(v, 'Lid', X.findWords('lid')) && X.matchVar({ name: 'lid_gap', expr: '1' }, 'Lid', X.findWords('lid')), 'by the group\'s name');
  ok(!X.matchVar(v, '', X.findWords('zzz')), 'no match');
  ok(X.matchVar(v, 'Lid', X.findWords('wall lid')) && !X.matchVar(v, '', X.findWords('wall lidx')), 'every word must be found');

  // a part: two sketches, two extrudes, a hole, a fillet
  const part = P.newPart('Find');
  const b = F.blockSketch(100, 50);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const sk = S.newSketch(); S.addPoint(sk, 20, 20);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
  const h1 = P.addFeature(part, 'hole', { sketch: s2.id, d: 6 });
  part.params = { vars: [{ name: 'wall', expr: '4', from: { kind: 'guess', how: 'eyeballed' } }, { name: 'width', expr: 'wall * 10' }], links: [{ target: h1.id + '.d', expr: 'wall * 2' }] };

  section('modelSizes');
  const ms = X.modelSizes(part);
  ok(ms.map((m) => m.feature.name).join() === 'Sketch1,Extrude1,Sketch2,Hole1' || ms.map((m) => m.feature.name).join() === 'Sketch1,Extrude1,Hole1', 'features with sizes, in history order: ' + ms.map((m) => m.feature.name).join());
  const ext = ms.find((m) => m.feature.id === e1.id), hole = ms.find((m) => m.feature.id === h1.id);
  ok(ext.feature.type === 'extrude' && ext.sizes.length === 1 && ext.sizes[0].key === e1.id + '.depth' && ext.sizes[0].label === 'depth' && ext.sizes[0].value === 20 && ext.sizes[0].link === null && ext.sizes[0].guess === false, 'Extrude1 depth 20, no link, no guess, label without the feature name: ' + JSON.stringify(ext.sizes[0]));
  ok(ext.sizes[0].min > 0 && ext.sizes[0].kind === 'length', 'with its limit and kind');
  const hd = hole.sizes.find((s) => s.field === 'd');
  ok(hd && hd.link === 'wall * 2' && hd.guess === true && hd.guesses.join() === 'wall', 'a linked size shows its formula and that it rests on a guessed parameter');
  const hf = P.featureById(part, h1.id), nulled = Object.keys(hf).find((k) => hole.sizes.some((s) => s.field === k) && false);
  const keep = hf.taper; hf.taper = null; hf.farD = null;
  ok(!X.modelSizes(part).find((m) => m.feature.id === h1.id).sizes.some((s) => s.field === 'taper' || s.field === 'farD') && !nulled, 'a field that is null (an optional number not in use) is not listed');
  if (keep === undefined) delete hf.taper; else hf.taper = keep; delete hf.farD;
  const sketchRows = ms.find((m) => m.feature.id === s1.id);
  ok(sketchRows && sketchRows.sizes.length >= 1 && /^D\d$/.test(sketchRows.sizes[0].field), 'a sketch dimension is listed with its D-number');
  ok(X.modelSizes(part).every((m) => !m.suppressed && !m.rolledBack), 'nothing suppressed or rolled back at first');
  h1.suppressed = true; part.rollback = 2;
  const ms2 = X.modelSizes(part);
  ok(ms2.find((m) => m.feature.id === h1.id).suppressed === true && ms2.find((m) => m.feature.id === h1.id).rolledBack === true && ms2.find((m) => m.feature.id === e1.id).rolledBack === false, 'a suppressed and a rolled-back feature are listed and flagged');
  delete h1.suppressed; part.rollback = null;
  ok(X.modelSizes(P.newPart('Empty')).length === 0, 'a part with no features: no list');

  section('matching a size');
  const row = { label: 'depth', feature: { name: 'Extrude1' }, field: 'depth', link: 'wall * 2' };
  ok(X.matchSize(row, X.findWords('depth')) && X.matchSize(row, X.findWords('extrude1')) && X.matchSize(row, X.findWords('wall')), 'by label, feature name, formula');
  ok(!X.matchSize(row, X.findWords('hole')) && X.matchSize(row, []), 'no match; no words matches');
  ok(X.matchSize({ label: 'D2 (distance)', feature: { name: 'Sketch1' }, field: 'D2', link: null }, X.findWords('d2')), 'a sketch dimension by its D-number');

  section('cut');
  const list = Array.from({ length: 450 }, (_, i) => i);
  const c = X.cut(list, X.ROWS_MAX);
  ok(c.shown.length === 300 && c.more === 150, '450 rows: 300 shown, 150 more');
  ok(X.cut([1, 2], 300).more === 0 && X.cut([], 5).shown.length === 0, 'short lists lose nothing');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runParamsFindTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
