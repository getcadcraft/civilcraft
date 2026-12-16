#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-picture-params.mjs — 0.15 MW.690: the picture parameter (picture-params.js), in Node with manifold-3d. An emboss and a cut
 * from a parameter holding two drawings (volumes against the drawings' areas fitted into the sketch's box), the choice, a Follows
 * formula, a sweep over the pictures, sketch insert and swap, save and open (file version), damaged files, and a picture name in a
 * formula refused in words.
 *   node tools/partcraft-test/test-picture-params.mjs [--verbose]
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
const rel = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const PIC = await import(DEV + 'picture-params.js');
const PP = await import(DEV + 'params-part.js');
const PR = await import(DEV + 'params.js');
const SW = await import(DEV + 'param-sweep.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const rm = (part) => K.regenerate(part, M);
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const said = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message).join(' ');

// two drawings in a 10 x 10 canvas: a square (area 100 of its 10 x 10 box), a right triangle (half of it)
const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" viewBox="0 0 10 10"><rect x="0" y="0" width="10" height="10"/></svg>';
const TRIANGLE = '<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" viewBox="0 0 10 10"><path d="M0 10 L10 10 L0 0 Z"/></svg>';
const WIDE = '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="10mm" viewBox="0 0 40 10"><rect x="0" y="0" width="40" height="10"/></svg>';
const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" viewBox="0 0 10 10"><path fill="#000" d="M0 0 L10 0 L10 10"/></svg>';

const front = { kind: 'base', name: 'front' };
const make = () => {
  const part = P.newPart('Plate');
  const a = S.newSketch(); S.addRect(a, [-40, -20], [40, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 6 });
  const b = S.newSketch(); S.addRect(b, [-30, -8], [-10, 8]);   // the box: 20 x 16 → a square drawing is 16 x 16
  const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
  const d1 = PIC.makeDrawing(part, [], 'square', SQUARE), d2 = PIC.makeDrawing(part, [d1.item], 'tri', TRIANGLE);
  ok(d1.ok && d2.ok && !d1.open && !d2.open, 'two drawings read, both closed');
  part.picParams = [{ name: 'logo', items: [d1.item, d2.item], chosen: 0 }];
  return { part, sketch: s2.id };
};

console.log('== picture parameter: emboss');
const { part, sketch } = make();
const base = rm({ ...part, picParams: undefined }).stats.volume;
ok(rel(base, 80 * 40 * 6), 'the plate alone ' + base);
const face = rm(part).faces.find((f) => f.type === 'plane' && f.name.endsWith('.end'))?.name || rm(part).faces.find((f) => /end/.test(f.name))?.name;
const e = P.addFeature(part, 'emboss', { sketch, faces: [{ name: face }], depth: 1, picture: 'logo' });
let r = rm(part);
ok(good(r), 'emboss builds ' + said(r));
ok(rel(r.stats.volume, base + 16 * 16), `square fitted to the 20 x 16 box, proportions kept: +256 (got ${r.stats.volume - base})`);
part.picParams[0].chosen = 1;
r = rm(part);
ok(good(r) && rel(r.stats.volume, base + 128), `choosing the triangle swaps the artwork: +128 (got ${r.stats.volume - base})`);
part.picParams[0].chosen = 0;
ok(rel(rm(part).stats.volume, base + 256), 'and back (the checkpoints follow the drawing)');

console.log('== cut');
{
  const c = make(); const q = c.part;
  P.addFeature(q, 'extrude', { sketch: c.sketch, op: 'cut', end: 'blind', depth: 2, reverse: false, picture: 'logo' });
  const sk = P.featureById(q, c.sketch); sk.plane = front;
  let x = rm(q);
  if (x.stats.volume >= base - 1) { q.features.at(-1).reverse = true; x = rm(q); }
  ok(good(x) && rel(base - x.stats.volume, 512), `the cut takes the square: 256 x 2 (got ${base - x.stats.volume}) ${said(x)}`);
  q.picParams[0].chosen = 1;
  x = rm(q);
  ok(good(x) && rel(base - x.stats.volume, 256), `and the triangle: 128 x 2 (got ${base - x.stats.volume})`);
}

console.log('== follows a condition, sweep');
PR.setVar(PP.paramsOf(part), 'wide', '40');
part.picParams[0].follow = 'if(wide > 50, 2, 1)';
ok(PIC.choiceOf(part, part.picParams[0]).index === 0, 'wide 40: the first drawing');
ok(rel(rm(part).stats.volume, base + 256), 'built with it');
PR.setVar(part.params, 'wide', '60');
ok(PIC.choiceOf(part, part.picParams[0]).index === 1 && rel(rm(part).stats.volume, base + 128), 'wide 60: the second, and the part rebuilds');
part.picParams[0].follow = 'wide';
ok(!!PIC.choiceOf(part, part.picParams[0]).why && /1 to 2/.test(said(rm(part))), 'a formula out of range says so: ' + said(rm(part)));
delete part.picParams[0].follow;
{
  const plan = SW.sweepPlan(part.params, [{ name: 'logo', mode: 'range' }], SW.SWEEP_MAX, part);
  ok(plan.ok && plan.rows.map((x) => x.logo).join() === 'square,tri', 'a sweep over logo has one row per picture: ' + JSON.stringify(plan.rows));
  const run = await SW.runSweep(part, plan.rows, { build: async (p) => K.regenerate(p, M, { checkpoints: false }) });
  ok(run.results.every((x) => x.ok) && rel(run.results[0].volume, base + 256) && rel(run.results[1].volume, base + 128), 'one result per picture: ' + run.results.map((x) => x.volume - base).join(', ') + ' ' + run.results.map((x) => x.message).join(' '));
  ok(/tri/.test(SW.sweepCsv(plan.names, run.results)), 'the CSV names the drawing');
  ok(part.picParams[0].chosen === 0, 'the open part is not changed by a sweep');
  const two = SW.sweepPlan(part.params, [{ name: 'logo' }, { name: 'wide', mode: 'list', list: '40 60' }], SW.SWEEP_MAX, part);
  ok(two.ok && two.rows.length === 4, 'with a number too: 4 rows');
}

console.log('== not a number');
ok(/picture parameter/.test(PIC.picUseProblem(part, 'logo * 2') || ''), 'a formula naming it is refused in words');
ok(!!PIC.picUseInParams(part, { vars: [{ name: 'n', expr: 'logo' }], links: [] }) && !!PIC.picUseInParams(part, { vars: [{ name: 'logo', expr: '1' }], links: [] }), 'in a table, and as a variable name');
ok(!!PIC.picNameProblem(part, 'wide') && !!PIC.picNameProblem(part, 'sin') && !PIC.picNameProblem(part, 'badge'), 'names');

console.log('== save and open');
const text = P.toJSON(part), j = JSON.parse(text);
ok(j.version >= 76 && j.version <= P.VERSION, 'file version ' + j.version);
const back = P.readPart(text);
ok(back.picParams[0].items.length === 2 && back.picParams[0].items[1].svg === TRIANGLE && back.features.at(-1).picture === 'logo', 'both drawings and the source kept');
ok(rel(rm(back).stats.volume, base + 256), 'the opened part builds the same');
for (const bad of [{ picParams: 3 }, { picParams: [{ name: 'x', items: [] }] }, { picParams: [{ name: 'x', items: [{ name: 'a', svg: 'no' }] }] }]) {
  let threw = false; try { P.readPart(JSON.stringify({ ...j, ...bad })); } catch { threw = true; }
  ok(threw, 'damaged: ' + JSON.stringify(bad).slice(0, 60));
}

console.log('== refusals');
ok(PIC.removePicture(part, 'logo').ok === false, 'a used parameter is not deleted');
ok(!PIC.makeDrawing(part, [], 'x', '<svg xmlns="http://www.w3.org/2000/svg"/>').ok, 'a drawing with no shapes is refused');
{
  const d = PIC.makeDrawing(part, [], 'open', OPEN);
  ok(d.ok && d.open, 'open lines are reported');
  part.picParams[0].items.push(d.item); part.picParams[0].chosen = 2;
  ok(/do not close/.test(said(rm(part))), 'and an emboss of them says so: ' + said(rm(part)));
  PIC.removeDrawing(part, 'logo', 2);
  ok(part.picParams[0].items.length === 2, 'drawing removed');
}

console.log('== sketch insert');
{
  const q = P.newPart('S');
  const d1 = PIC.makeDrawing(q, [], 'square', SQUARE).item, d2 = PIC.makeDrawing(q, [d1], 'wide', WIDE).item;
  q.picParams = [{ name: 'art', items: [d1, d2], chosen: 0 }];
  const sk = S.newSketch(); S.addRect(sk, [100, 100], [110, 110]);
  const f = P.addFeature(q, 'sketch', { plane: front, sketch: sk });
  const data = PIC.readDrawingSvg(SQUARE).data;
  PIC.insertPicture(f.sketch, q, 'art', data, [0, 0], 20);
  const box = () => PIC.sketchBox({ ...f.sketch, entities: f.sketch.entities.filter((x) => x.type === 'point' ? true : f.sketch.pictures[0].ids.includes(x.id)), constraints: [] }, 64);
  ok(JSON.stringify(box()) === JSON.stringify({ x0: 0, y0: 0, x1: 20, y1: 20 }), 'placed 20 x 20: ' + JSON.stringify(box()));
  const others = f.sketch.entities.length;
  q.picParams[0].chosen = 1;
  PP.applyPartParams(q);
  const b = box();
  ok(rel(b.x1 - b.x0, 20) && rel(b.y1 - b.y0, 5) && rel((b.x0 + b.x1) / 2, 10) && rel((b.y0 + b.y1) / 2, 10), 'swapped to the wide drawing in the same box, centred: ' + JSON.stringify(b));
  ok(f.sketch.entities.length === others, 'no curves left over');
  const n = JSON.stringify(f.sketch); PP.applyPartParams(q);
  ok(JSON.stringify(f.sketch) === n, 'applying again changes nothing');
  const o = P.readPart(P.toJSON(q));
  ok(o.features[0].sketch.pictures?.[0].param === 'art', 'the link is saved');
  q.picParams[0].chosen = 0; PP.applyPartParams(q);
  ok(rel(box().y1 - box().y0, 20), 'and back to the square at its first size');
  PIC.renamePicture(q, 'art', 'badge');
  ok(f.sketch.pictures[0].param === 'badge', 'rename follows');
}

console.log(`\ntest-picture-params: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
