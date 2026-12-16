#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * section-hatch.mjs: known answers for the hatch of a section cut by material (0.15 MW.417; section-hatch.js and the kernel's file form).
 * Hand-worked: a 2 x 1 face of triangles has area 2; the pattern of a diagonal hatch is ink where x + y is a whole number of spacings
 * (spacing 0.05 m times the scale), so at (0, 0) and (0.05, 0) it is ink and at (0.025, 0) it is paper.
 *
 *   node tools/modelcraft-test/section-hatch.mjs      on its own
 *   run({ok, close, section, APP})                    from bin/test-modelcraft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const I18N = await imp('i18n.js');
  if (!I18N.t('app.gmod.bad').includes(' ')) I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const M = await imp('model.js'), H = await imp('section-hatch.js'), MAT = await imp('render/materials.js');
  section('section hatch by material (0.15 MW.417)');

  // the default hatch by the material's kind
  const kind = (id) => H.defaultKind(MAT.material(id));
  ok(kind('concrete') === 'concrete' && kind('brick-red') === 'brick' && kind('block-gray') === 'brick' && kind('wood-oak') === 'wood' && kind('grass') === 'earth', 'Library materials take the hatch of their kind: concrete, brick, wood, earth');
  ok(kind('tile-white') === null && kind('glass-clear') === null && H.defaultKind(null) === null, 'a kind with no hatch of its own (tile, glass) and no material give the dark fill (null)');
  ok(H.defaultKind({ id: 'my-rockwool', cat: 'mine' }) === 'insulation', 'a file-own material named for insulation takes the insulation hatch');

  // the material of a solid: most face area wins
  ok(H.dominantMaterial([{ id: null, area: 1 }, { id: 'mat:wood-oak', area: 5 }, { id: 'mat:concrete', area: 3 }]) === 'mat:wood-oak', 'the solid takes the material with the most face area');
  ok(H.dominantMaterial([{ id: null, area: 6 }, { id: 'mat:concrete', area: 3 }]) === null, 'plainly colored faces covering most: no material (dark fill)');
  ok(H.dominantMaterial([{ id: 'img:abc', area: 9 }, { id: 'mat:concrete', area: 3 }]) === null, 'a picture material is not a hatch material');
  const pos = new Float32Array([0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 0, 0, 2, 1, 0, 0, 1, 0]);
  ok(close(H.trianglesArea(pos), 2, 1e-12) && close(H.trianglesArea(new Float32Array([0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 1, 0]), [0, 1, 2, 0, 2, 3]), 2, 1e-12), 'triangle area of a 2 x 1 face is 2, plain and indexed');

  // modes
  const lk = MAT.material;
  const sh = H.newSectionHatch();
  ok(sh.mode === 'material' && H.newSectionHatch(true).mode === 'color', 'a model made now is By material; an older file is One color');
  let h = H.hatchFor(sh, 'mat:concrete', lk);
  ok(h && h.kind === 'concrete' && h.scale === 1 && h.color === H.HATCH_INK, 'By material: concrete takes its kind, ink and scale 1');
  ok(H.hatchFor(sh, 'mat:tile-white', lk) === null && H.hatchFor(sh, null, lk) === null, 'By material: a kind with none, or no material, keeps the dark fill');
  sh.mode = 'color';
  ok(H.hatchFor(sh, 'mat:concrete', lk) === null, 'One color: always the dark fill, as before this row');
  sh.mode = 'one';
  ok(H.hatchFor(sh, 'mat:wood-oak', lk).kind === 'diagonal' && H.hatchFor(sh, null, lk).kind === 'diagonal', 'One hatch: every solid, whatever its material, gets the one hatch');

  // the table in a model: editing, scale held, a row beats the kind, clear goes back
  const m = new M.Model();
  ok(m.sectionHatch.mode === 'material', 'a new model is By material');
  m.change('hatch', (mm) => H.setMaterial(mm, 'mat:wood-oak', { kind: 'diagonal', scale: 99 }, lk));
  let row = m.sectionHatch.table['mat:wood-oak'];
  ok(row.kind === 'diagonal' && row.scale === H.SCALE_MAX, 'wood set to diagonal; scale held to the largest value');
  ok(H.hatchFor(m.sectionHatch, 'mat:wood-oak', lk).kind === 'diagonal' && H.hatchFor(m.sectionHatch, 'mat:concrete', lk).kind === 'concrete', 'the file\'s row beats the kind for wood only; the Library material is not changed');
  ok(MAT.material('wood-oak').cat === 'wood' && !('hatch' in MAT.material('wood-oak')), 'the Library entry has no hatch field');
  ok(H.hatchKey(H.hatchFor(m.sectionHatch, 'mat:wood-oak', lk)) !== H.hatchKey(H.hatchFor(m.sectionHatch, 'mat:concrete', lk)), 'different hatches are different cap groups');
  ok(H.setMaterial(m.sectionHatch && m, 'bad id', {}, lk) === null, 'a bad material id is refused');

  // file round trip, undo, older file
  m.change('mode', (mm) => H.setMode(mm, 'one'));
  m.change('one', (mm) => H.setOne(mm, { kind: 'brick', color: '#112233', scale: 2 }));
  const json = JSON.parse(JSON.stringify(m.toJSON()));
  ok(json.sectionHatch.mode === 'one' && json.sectionHatch.table['mat:wood-oak'].kind === 'diagonal' && json.sectionHatch.one.color === '#112233', 'the file holds the mode, the one hatch and the table');
  const m2 = new M.Model(); m2.load(json);
  ok(JSON.stringify(m2.toJSON().sectionHatch) === JSON.stringify(json.sectionHatch) && m2.sectionHatch.one.scale === 2, 'round trip is exact');
  m.undo();
  ok(m.sectionHatch.one.kind !== 'brick' || m.sectionHatch.one.scale !== 2, 'undo takes the one-hatch change back (one step)');
  const old = JSON.parse(JSON.stringify(json)); delete old.sectionHatch;
  const m3 = new M.Model(); m3.load(old);
  ok(m3.sectionHatch.mode === 'color' && !('sectionHatch' in m3.toJSON()), 'a file saved before this row opens as One color and writes no hatch key');
  const bad = H.cleanSectionHatch({ mode: 'x', one: { kind: 'zig', color: 'red', scale: -4 }, table: { 'mat:ok': { kind: 'wood', scale: 2 }, 'BAD': { kind: 'wood' }, 'mat:ugly': { kind: 'nope' } } });
  ok(bad.mode === 'color' && bad.one.kind === 'diagonal' && bad.one.color === null && bad.one.scale === H.SCALE_MIN && bad.table['mat:ok'].kind === 'wood' && !bad.table.BAD && bad.table['mat:ugly'].kind === 'none', 'a damaged hatch block is made right');

  // the pattern, in doubles: the same rule the shader uses
  const s = H.SPACING_M;
  ok(H.inkAt('diagonal', 0, 0) === 1 && H.inkAt('diagonal', s, 0) === 1 && H.inkAt('diagonal', s / 2, 0) === 0, 'diagonal: ink on the lines, paper half way between');
  ok(H.inkAt('diagonal', 2 * s, 0, 2) === 1 && H.inkAt('diagonal', s, 0, 2) === 0, 'scale 2 doubles the spacing');
  ok(H.inkAt('brick', 0.3, 0) === 1 && H.inkAt('solid', 1, 1) === 1 && H.inkAt('none', 0, 0) === 0, 'brick course line at y = 0; solid is all ink; none is paper');
  let ink = 0; for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) ink += H.inkAt('concrete', i * s * 0.37, j * s * 0.41);
  ok(ink > 300 && ink < 4000, 'concrete is speckle, neither empty nor full (' + ink + ' of 10000 points)');
  const ax = H.planeAxes([0, 1, 0]);
  ok(close(Math.abs(ax.ex[0]), 1, 1e-12) && close(ax.ey[2], 1, 1e-12), 'a wall plane facing y: level along x, up along z');
  const az = H.planeAxes([0, 0, 1]);
  ok(Math.abs(az.ex[0] * az.ey[0] + az.ex[1] * az.ey[1] + az.ex[2] * az.ey[2]) < 1e-12, 'the axes of a level plane are square');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  await run({ ok, close, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
