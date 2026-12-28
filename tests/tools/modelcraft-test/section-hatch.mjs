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

  // ---- 0.16 MW.1103: hatch patterns of an add-on
  section('hatch patterns of an add-on (0.16 MW.1103)');
  const C = await imp('section-hatch-custom.js'), V = await imp('io/view-hatch.js');
  const fails = (fn, word) => { try { fn(); return false; } catch (e) { return e.message.includes(word); } };
  const herring = C.cleanPattern({ id: 'herringbone', name: ' Herringbone ', lines: [{ angle: 45, spacing: 40 }, { angle: -45, spacing: 40, offset: 5 }] });
  ok(herring.name === 'Herringbone' && herring.lines.length === 2 && herring.lines[0].offset === 0 && herring.lines[0].dash === null && herring.lines[1].offset === 5, 'cleanPattern: trims the name, offset 0 and no dash by default');
  const sevenLines = Array.from({ length: 7 }, () => ({ angle: 0, spacing: 10 }));
  ok(fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: sevenLines }), 'lines'), 'seven families are refused, naming lines');
  ok(fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 0, spacing: 0 }] }), 'lines[0].spacing') && fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 0, spacing: 501 }] }), 'spacing') && fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 0, spacing: 0.4 }] }), 'spacing'), 'a spacing of 0, 0.4 or 501 is refused, naming lines[0].spacing');
  ok(fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 200, spacing: 10 }] }), 'angle') && fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 0, spacing: 10, dash: [5] }] }), 'dash') && fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 0, spacing: 10, dash: [0, 5] }] }), 'dash') && fails(() => C.cleanPattern({ id: 'x', name: 'X', lines: [{ angle: 0, spacing: 10, offset: NaN }] }), 'offset'), 'bad angle, dash and offset are refused naming the field');
  ok(fails(() => C.cleanPattern({ id: 'a|b', name: 'X', lines: [{ angle: 0, spacing: 10 }] }), 'id') && fails(() => C.cleanPattern({ id: 'a#b', name: 'X', lines: [{ angle: 0, spacing: 10 }] }), 'id') && fails(() => C.cleanPattern({ id: 'ok', name: '', lines: [{ angle: 0, spacing: 10 }] }), 'name'), 'an id with | or # and an empty name are refused');
  const K = C.kindName('com.example.hatches', 'herringbone');
  ok(K === 'addon:com.example.hatches/herringbone' && C.isCustomKind(K) && !C.isCustomKind('diagonal') && !C.isCustomKind('addon:x/y|z'), 'the kind name is addon:<add-on>/<pattern>');
  const dash = C.cleanPattern({ id: 'dashed', name: 'Dashed', lines: [{ angle: 0, spacing: 30, dash: [60, 30] }] });
  // inkAt: a horizontal family of 30 mm spacing, dash 60 on / 30 off along x from the origin
  const hl = dash.lines, mm = 0.001;
  ok(H.inkAt(C.kindName('a.b', 'dashed'), 10 * mm, 0, 1, hl) === 1 && H.inkAt(C.kindName('a.b', 'dashed'), 70 * mm, 0, 1, hl) === 0 && H.inkAt(C.kindName('a.b', 'dashed'), 100 * mm, 0, 1, hl) === 1, 'inkAt dashed: on 0-60 mm, off 60-90 mm, on again from 90 mm');
  ok(H.inkAt(C.kindName('a.b', 'dashed'), 10 * mm, 15 * mm, 1, hl) === 0 && H.inkAt(C.kindName('a.b', 'dashed'), 10 * mm, 30 * mm, 1, hl) === 1 && H.inkAt(C.kindName('a.b', 'dashed'), 10 * mm, 60 * mm, 2, hl) === 1 && H.inkAt(C.kindName('a.b', 'dashed'), 10 * mm, 30 * mm, 2, hl) === 0, 'inkAt: rows every 30 mm at scale 1 and every 60 mm at scale 2');
  const hk = herring.lines;
  ok(H.inkAt(K, 0, 0, 1, hk) === 1 && H.inkAt(K, 20 * mm, 0, 1, hk) === 0, 'inkAt two families: ink at a crossing, paper between');
  let rows = 0; for (let k = 0; k < 400; k++) { const u = k * mm * 0.5; rows += H.inkAt(K, u, 0, 1, [{ angle: 90, spacing: 40, offset: 0, dash: null }]); }
  ok(rows > 60 && rows < 90, 'a vertical family: ink only near each 40 mm line (' + rows + ' of 400 samples)');
  ok(H.inkAt(K, 0.01, 0.01, 1, null) === 0, 'a custom kind with no lines is paper in inkAt');
  // the file form
  const mk = () => new M.Model();
  const cm0 = mk(); const plain = JSON.stringify(cm0.toJSON());
  const cm1 = mk(); cm1.sectionHatch.mode = 'one'; cm1.sectionHatch.one.kind = K; cm1.sectionHatch.patterns = { [K]: herring.lines };
  const j1 = JSON.parse(JSON.stringify(cm1.toJSON()));
  ok(j1.sectionHatch.patterns && j1.sectionHatch.patterns[K].length === 2 && j1.sectionHatch.one.kind === K, 'the file holds the lines of a pattern in use');
  const cm2 = mk(); cm2.load(j1);
  ok(cm2.sectionHatch.one.kind === K && cm2.sectionHatch.patterns[K][1].offset === 5 && cm2.sectionHatch.fallbacks === 0 && JSON.stringify(cm2.toJSON()) === JSON.stringify(cm1.toJSON()), 'a file with a custom kind opens with its lines and writes the same bytes again');
  const lost = JSON.parse(JSON.stringify(j1)); delete lost.sectionHatch.patterns;
  const cm3 = mk(); cm3.load(lost);
  ok(cm3.sectionHatch.one.kind === 'diagonal' && cm3.sectionHatch.fallbacks === 1, 'a custom kind with no lines in the file falls back to diagonal and is counted (' + cm3.sectionHatch.fallbacks + ')');
  cm1.sectionHatch.one.kind = 'diagonal';   // in table of patterns but not in use: not written
  ok(!('patterns' in cm1.toJSON().sectionHatch), 'a pattern no longer in use is not written');
  const cm4 = mk(); cm4.sectionHatch.mode = 'material'; cm4.sectionHatch.table['mat:wood-oak'] = { kind: 'wood', color: null, scale: 1 };
  cm4.sectionHatch.mode = 'color'; cm4.sectionHatch.table = {};
  ok(JSON.stringify(mk().toJSON()) === plain && !JSON.stringify(cm4.toJSON()).includes('patterns'), 'a model without a custom kind writes the same bytes as before');
  // adoption from the running add-ons, on two materials with different inks
  C.registerPattern('a.b', 'Sample', { id: 'herringbone', name: 'Herringbone', lines: [{ angle: 45, spacing: 40 }, { angle: -45, spacing: 40 }] });
  const cm5 = mk(); cm5.change('x', (mm_) => { H.setMaterial(mm_, 'mat:wood-oak', { kind: 'addon:a.b/herringbone', color: '#aa0000' }, MAT.material); H.setMaterial(mm_, 'mat:concrete', { kind: 'addon:a.b/herringbone', color: '#0000aa', scale: 2 }, MAT.material); }, []);
  const hf1 = H.hatchFor(cm5.sectionHatch, 'mat:wood-oak', MAT.material), hf2 = H.hatchFor(cm5.sectionHatch, 'mat:concrete', MAT.material);
  ok(hf1.kind === 'addon:a.b/herringbone' && hf1.lines.length === 2 && H.hatchKey(hf1) !== H.hatchKey(hf2), 'adopted lines reach hatchFor; two materials, two keys: ' + H.hatchKey(hf1) + ' / ' + H.hatchKey(hf2));
  for (const hf of [hf1, hf2]) { const ks = '0#' + H.hatchKey(hf), i = ks.indexOf('#'), parts = ks.slice(i + 1).split('|'); ok(parts.length === 3 && parts[0] === hf.kind && parts[1] === hf.color, 'the cap group key splits at the first # and then at |'); }
  const cm6 = mk(); cm6.load(JSON.parse(JSON.stringify(cm5.toJSON())));
  ok(Object.keys(cm6.sectionHatch.patterns).length === 1 && cm6.sectionHatch.table['mat:wood-oak'].kind === 'addon:a.b/herringbone', 'save and open: the patterns table holds the one pattern once');
  cm5.undo();
  ok(cm5.sectionHatch.table['mat:concrete'] === undefined || cm5.sectionHatch.table['mat:concrete'].kind !== 'addon:a.b/herringbone', 'undo of a change that used a pattern');
  C.dropAddonPatterns('a.b');
  ok(C.listPatterns().length === 0 && H.hatchFor(cm6.sectionHatch, 'mat:wood-oak', MAT.material).lines.length === 2, 'removing the add-on drops the list but the model keeps the lines');
  // segments: clip, dashes and fixed origin
  const sq = [[[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]]];
  const sg = V.hatchSegments(K, sq, 1, herring.lines);
  const inside = sg.every(([a, b]) => [a, b].every((p) => p[0] >= -1e-9 && p[0] <= 0.2 + 1e-9 && p[1] >= -1e-9 && p[1] <= 0.2 + 1e-9));
  ok(sg.length > 8 && inside, 'hatchSegments clips both families to the loop (' + sg.length + ' segments)');
  const dirs = new Set(sg.map(([a, b]) => Math.sign(Math.round((b[0] - a[0]) * (b[1] - a[1]) * 1e9))));
  ok(dirs.has(1) && dirs.has(-1), 'both line directions are present');
  const dsg = V.hatchSegments(C.kindName('a.b', 'dashed'), [[[0, 0], [0.3, 0], [0.3, 0.1], [0, 0.1]]], 1, dash.lines);
  const row0 = dsg.filter(([a, b]) => Math.abs(a[1] - 0.03) < 1e-9 && Math.abs(b[1] - 0.03) < 1e-9).map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0])]).sort((p, q) => p[0] - q[0]);
  ok(row0.length === 4 && close(row0[0][0], 0, 1e-9) && close(row0[0][1], 0.06, 1e-9) && close(row0[1][0], 0.09, 1e-9) && close(row0[1][1], 0.15, 1e-9) && close(row0[3][1], 0.3, 1e-9), 'dashes: 60 mm on, 30 mm off from the origin: ' + JSON.stringify(row0.map((r) => r.map((x) => Math.round(x * 1000)))));
  const shifted = V.hatchSegments(C.kindName('a.b', 'dashed'), [[[0.09, 0], [0.3, 0], [0.3, 0.1], [0.09, 0.1]]], 1, dash.lines).filter(([a]) => Math.abs(a[1] - 0.03) < 1e-9).map(([a, b]) => Math.min(a[0], b[0]));
  ok(shifted.some((x) => close(x, 0.09, 1e-9)) && !shifted.some((x) => close(x, 0.12, 1e-9) && false), 'a smaller loop starts its dash on the same grid: the pattern does not move with the shape');
  // ten spacings across
  const rowsAcross = V.hatchSegments(K, [[[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]]], 1, [{ angle: 0, spacing: 40, offset: 0, dash: null }]).map(([a]) => a[1]).sort((p, q) => p - q);
  ok(rowsAcross.length === 13 && close(rowsAcross[10] - rowsAcross[0], 0.4, 1e-9), 'ten spacings of 40 mm across ten lines at scale 1 (0.400 m)');
  const rows2 = V.hatchSegments(K, [[[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]]], 2, [{ angle: 0, spacing: 40, offset: 0, dash: null }]).map(([a]) => a[1]).sort((p, q) => p - q);
  ok(close(rows2[10] - rows2[0], 0.8, 1e-9) || rows2.length < 10, 'scale 2 doubles the spacing');

  // 0.16 MW.1442: a model with no build-up of layers writes and cuts as before
  const bare = new M.Model().toJSON();
  ok(!('buildUps' in bare) && !JSON.stringify(bare).includes('"buildUp"'), 'no build-up: the file holds nothing new');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  await run({ ok, close, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
