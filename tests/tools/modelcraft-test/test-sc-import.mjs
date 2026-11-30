#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sc-import.mjs — ModelCraft opens a SolidCraft design (.sc / .solidcraft) as shapes (0.12, owner 2026-11-28):
 * io/sc-import.js over cc-sc (io/sc/, the copy of lib/sc that PartCraft also reads). Fixtures from PartCraft's tests
 * (tools/partcraft-test/sc-fixtures.mjs): a 30 x 20 x 10 mm box, a 10 mm radius 25 mm tall cylinder (colored), a hidden box.
 * Checks: the copy is the library, body count, names, closed solids, known size in metres, the colour as a material, the
 * undo step, files with no solids or damaged, and (when it is on this machine, never committed) the owner's rocket engine.
 *   node tools/modelcraft-test/test-sc-import.mjs [--quick]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as FX from '../partcraft-test/sc-fixtures.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(REPO, 'public_html/assets/apps/modelcraft/dev/');
const QUICK = process.argv.includes('--quick');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const t0 = Date.now();

const I18N = await import(MC + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(MC + 'lang/en.json', 'utf8')) });
const { Model } = await import(MC + 'model.js');
const SC = await import(MC + 'io/sc-import.js');

console.log('== the copy is the library');
{
  const r = spawnSync(process.execPath, [path.join(REPO, 'tools/sc/sync.mjs'), '--check', 'modelcraft'], { encoding: 'utf8' });
  ok(r.status === 0, 'tools/sc/sync.mjs --check modelcraft: ' + r.stdout.trim());
  const en = JSON.parse(fs.readFileSync(MC + 'lang/en.json', 'utf8'));
  ok(/SolidCraft \(\.sc/.test(en['app.import.kind']), 'app.import.kind lists SolidCraft');
  const src = fs.readFileSync(MC + 'import-ui.js', 'utf8') + fs.readFileSync(MC + 'file-save-ui.js', 'utf8') + fs.readFileSync(MC + 'ui.inc', 'utf8');
  ok(/'sc', 'solidcraft'\]\.includes/.test(src) && /'\.sc', '\.solidcraft'/.test(src) && /\.3dm,\.sc,\.solidcraft"/.test(src), 'the allow-list, the picker types and the file input accept .sc and .solidcraft');
}

const bytes = FX.makeDesign({ name: 'Bracket', bodies: [
  { name: 'Block', bytes: FX.encodeBody(FX.box(30, 20, 10).solid) },
  { name: 'Pin', bytes: FX.encodeBody(FX.cylinder(10, 25).solid, { color: [1, 0, 0] }), modelBody: { color: [255, 0, 0] } },
  { name: 'Hidden', bytes: FX.encodeBody(FX.box(5, 5, 5).solid), },
], document: { visibility: { hidden_bodies: ['Hidden'] } } });

console.log('== import');
{
  const model = new Model();
  const design = await SC.readScFile(new Uint8Array(bytes));
  ok(design.bodies.length === 3, `the reader finds ${design.bodies.length} bodies in the file`);
  const results = await SC.buildBodies(design);
  const before = model.undoStack.length;
  const r = model.change('Import SolidCraft design', (m) => { const x = SC.importSc(m, design, results, 'Bracket'); m.place(m.context([]).def, x.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return x; });
  const R = r.report;
  console.log('  report', JSON.stringify({ ...R, notes: R.notes.length }));
  const meshes = [...model.defs.values()].filter((d) => d.mesh);
  ok(R.bodies === meshes.length && meshes.length === 2, `2 bodies in, ${R.bodies} reported, ${meshes.length} mesh definitions`);
  ok(R.closed === 2 && R.open === 0 && meshes.every((d) => d.mesh.info().closed), 'both closed solids');
  ok(R.skipped && Object.values(R.skipped).reduce((a, b) => a + b, 0) === 1, 'the hidden body is counted as left out: ' + JSON.stringify(R.skipped));
  ok(model.undoStack.length === before + 1, 'one undo step');
  const names = meshes.map((d) => d.name).sort();
  ok(names.join('|') === 'Block|Pin', 'bodies named as in the design: ' + names);
  const block = meshes.find((d) => d.name === 'Block').mesh, bb = block.bounds(), info = block.info();
  const dim = bb.max.map((v, i) => v - bb.min[i]);
  ok(dim.every((v, i) => Math.abs(v - [0.030, 0.020, 0.010][i]) < 1e-9), `known size: 30 x 20 x 10 mm is ${dim.map((v) => (v * 1000).toFixed(6)).join(' x ')} mm in the model's metres`);
  ok(Math.abs(info.volume - 6e-6) / 6e-6 < 1e-9, `box volume ${(info.volume * 1e9).toFixed(3)} mm3 (6000)`);
  const pin = meshes.find((d) => d.name === 'Pin').mesh, pv = pin.info().volume, want = Math.PI * 100 * 25 * 1e-9;
  ok(Math.abs(pv - want) / want < 6e-3, `cylinder volume ${(pv * 1e9).toFixed(1)} mm3 (${(want * 1e9).toFixed(1)} exact)`);
  ok(R.colours === 1, 'one colour came in as a material (' + R.colours + ')');
  const painted = new Set(); for (let f = 0; f < pin.nf; f++) painted.add(pin.facePaint(f));
  ok(painted.size === 1 && [...painted][0] === '#ff0000', 'every face of the Pin is ' + [...painted].join(','));
  ok(meshes.find((d) => d.name === 'Block').mesh.facePaint(0) === null, 'a body with no colour stays unpainted');
  model.undo();
  ok([...model.defs.values()].filter((d) => d.mesh).length === 0, 'undo takes it all away');
}

console.log('== files with no shapes, damaged files');
{
  const plain = await SC.readScFile(new TextEncoder().encode(JSON.stringify({ format: 'solidcraft/20', name: 'Plain', units: 'mm', features: [] })));
  ok(plain.bodies.length === 0 && plain.cache.why, 'plain .solidcraft: no bodies, a reason is given');
  let err = null; try { await SC.readScFile(new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5, 6])); } catch (e) { err = e; }
  ok(err && /^ccsc\.err\./.test(err.code || ''), 'a cut zip is refused with a code: ' + err?.code);
  err = null; try { await SC.readScFile(new TextEncoder().encode('{"a":1}')); } catch (e) { err = e; }
  ok(err && err.code === 'ccsc.err.not_design', 'not a design: ' + err?.code);
  const en = JSON.parse(fs.readFileSync(MC + 'lang/en.json', 'utf8'));
  ok(['ccsc.err.bad_zip', 'ccsc.err.not_design', 'ccsc.err.too_big', 'ccsc.err.truncated'].every((k) => en[k]), 'the error texts are in ModelCraft\'s English');
}

const rocket = path.join(REPO, 'tmp/ors4-sc/browser/Realistic-Rocket-Engine.sc');
if (!QUICK && fs.existsSync(rocket)) {
  console.log('== the owner\'s example (not committed)');
  const t1 = Date.now();
  const design = await SC.readScFile(new Uint8Array(fs.readFileSync(rocket)));
  const results = await SC.buildBodies(design);
  const model = new Model();
  const r = model.change('x', (m) => SC.importSc(m, design, results, 'Rocket'));
  const n = design.bodies.filter((b) => !b.hidden).length;
  ok(r.report.bodies + Object.values(r.report.skipped).reduce((a, b) => a + b, 0) >= n, `${design.bodies.length} bodies in the file -> ${r.report.bodies} shapes, ${r.report.closed} closed, ${r.report.open} not (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  const wantClosed = results.filter((x, i) => x && !x.error && x.closed && !design.bodies[i].hidden).length;
  ok(r.report.closed === wantClosed, `closed in the model (${r.report.closed}) = closed in the reader (${wantClosed})`);
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
