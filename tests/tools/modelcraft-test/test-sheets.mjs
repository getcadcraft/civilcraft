#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheets.mjs: the sheet model (sheet-model.js) and what a sheet's view shows (sheet-views.js): numbering, title blocks, the file,
 * true scale of the hidden-line drawing, a scene's own visibility without changing the model.
 *   node tools/modelcraft-test/test-sheets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js'), S = await imp('sheet-model.js'), V = await imp('sheet-views.js'), { saveVersion } = await imp('model-info.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };

// ---- the model of the sheets ----
let sh = S.emptySheets();
ok(S.writeSheets(sh) === null, 'no sheets: nothing written');
let r = S.addSheet(sh, { size: 'A3' }); sh = r.sheets; const one = r.id;
r = S.addSheet(sh, { size: 'ANSI B' }); sh = r.sheets; const two = r.id;
ok(sh.list[0].block === 'a' && sh.list[1].block === 'us', 'the title block follows the size series');
ok(S.sheetNumber(sh, sh.list[0]) === 'S-01' && S.sheetNumber(sh, sh.list[1]) === 'S-02', 'sheets number themselves');
ok(S.sheetNumber(S.removeSheet(sh, one), sh.list[1]) === 'S-01', 'numbers close up when a sheet goes');
ok(S.sheetNumber(S.setSheet(sh, two, { number: 'A-101' }), { ...sh.list[1], number: 'A-101' }) === 'A-101', 'a typed number stays');
ok(S.pageMm(sh.list[0]).join() === '420,297', 'A3 landscape', S.pageMm(sh.list[0]).join());
ok(S.pageMm({ size: 'A3', orient: 'portrait' }).join() === '297,420', 'A3 portrait');
ok(S.setSheet(sh, one, { size: 'ANSI A' }).list[0].block === 'us' && S.setSheet(S.setSheet(sh, one, { block: 'none' }), one, { size: 'ANSI A' }).list[0].block === 'none', 'a new size takes its block, unless switched off');
r = S.addView(sh, one, { src: { name: 'Front' }, style: 'hidden', scale: 100 }); sh = r.sheets;
ok(r.id === 'v1' && sh.list[0].views[0].x === 210 && sh.list[0].views[0].y === 148.5, 'a view lands in the middle');
sh = S.setView(sh, one, 'v1', { scale: -3, style: 'nope', x: 1e9 });
ok(sh.list[0].views[0].scale === 100 && sh.list[0].views[0].style === 'hidden' && sh.list[0].views[0].x === 5000, 'bad values are refused or bounded');
ok(S.cleanSheets({ list: [{ id: '<x>', size: 'Z9', views: [{ src: {} }, { src: { std: 'front' }, caption: 'a\u0000b' }] }] }).list[0].views.length === 1, 'a view with no source is left out');
ok(S.commonScale([100, 100, null]) === '1:100' && S.commonScale([50, 100]) === 'mixed' && S.commonScale([null]) === '', 'the title block scale');
const svg = S.sheetSvg(sh.list[0], [{ id: 'v1', x: 100, y: 100, w: 50, h: 30, viewBox: [0, 0, 50, 30], body: '', caption: 'A <b> & "c"' }], { words: { project: 'Project' }, values: { project: 'House <1>', number: 'S-01' } });
ok(svg.includes('House &lt;1&gt;') && svg.includes('A &lt;b&gt; &amp; &quot;c&quot;') && !/NaN|undefined/.test(svg), 'words on the page are escaped');
ok(/width="420mm" height="297mm" viewBox="0 0 420 297"/.test(svg) && /data-block="a"/.test(svg) && /data-field="number">/.test(svg), 'the page in millimeters with its block');

// ---- the file ----
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const m = new M.Model();
let wallId, boxId;
m.change('build', (x) => {
  const wall = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Wall');
  wallId = x.place(x.root, wall.id, T(0, 0, 0)); x.root.insts.get(wallId).m = [4, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1];
  const box = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Box');
  boxId = x.place(x.root, box.id, T(5, 0, 0));
});
ok(m.toJSON().version === 2 && !('sheets' in m.toJSON()), 'a file without sheets is written as before');
const camFront = { eye: [0, -20, 1.5], target: [0, 0, 1.5], fov: 35, persp: false };
m.scenes = [M.cleanScene({ name: 'Front', cam: camFront, style: {}, vis: m.captureVis(), pid: 'pabc' }), M.cleanScene({ name: 'Perspective', cam: { eye: [9, -12, 8], target: [0, 0, 1], fov: 35, persp: true }, style: {} })];
m.change('sheets', (x) => { x.sheets = S.setProject(sh, { project: 'House' }); }, []);
const j = JSON.parse(JSON.stringify(m.toJSON()));
ok(j.version === 4 && saveVersion(m) === 4 && j.sheets.list.length === 2, 'a file with sheets is version 4');
const back = new M.Model(); back.load(j);
ok(JSON.stringify(back.sheets) === JSON.stringify(m.sheets), 'saved, reopened: the sheets are back');
m.undo(); ok(m.sheets.list.length === 0, 'one undo step');
m.redo(); ok(m.sheets.list.length === 2, 'and redo');
const old = JSON.parse(JSON.stringify(j)); delete old.sheets; old.version = 2;
const o = new M.Model(); o.load(old); ok(o.sheets.list.length === 0, 'an older file opens with no sheets');

// ---- the views ----
ok(V.resolveSource(m, { name: 'gone' }) === null, 'a scene that is gone');
ok(V.resolveSource(m, { name: 'renamed', pid: 'pabc' }).name === 'Front', 'a renamed scene is found by its id');
ok(V.resolveSource(m, { std: 'top' }).cam.persp === false, 'a standard view is parallel');
const near = (a, b, e = 0.01) => Math.abs(a - b) < e;
let ext = V.extent(m, { name: 'Front' });
ok(near(ext.w, 7.5) && near(ext.h, 3), 'front extent: 7.5 × 3 m', JSON.stringify(ext));
let d = await V.vectorView(m, { name: 'Front' }, { scale: 100 });
ok(near(d.w, 76) && near(d.h, 31) && d.ratio === 100 && near(d.viewBox[2], d.w), 'front at 1:100: 75 × 30 mm and the half millimeter round it', d.w + ' ' + d.h);
ok(d.body.includes('#ffffff') && !/ id="/.test(d.body) && !/<image/.test(d.body), 'hidden line: white faces, vectors, no repeated ids');
const pd = await V.vectorView(m, { name: 'Perspective' }, { box: { w: 120, h: 80 } });
ok(pd.ratio === null && pd.w === 120 && pd.h === 80, 'a perspective is fitted to its box, with no scale');
m.change('move the wall', (x) => { x.root.insts.get(wallId).m[14] = 1.5; });
const d2 = await V.vectorView(m, { std: 'front' }, { scale: 100 });
ok(d2.h > d.h + 10, 'the wall moved up: the drawing follows', d2.h);
const hid = M.cleanScene({ name: 'NoBox', cam: camFront, style: {}, vis: { insts: [[boxId]], tags: [], section: null, cuts: true } });
m.scenes = [...m.scenes, hid];
const before = JSON.stringify(m.toJSON()), ver = m.version;
ok(near(V.extent(m, { name: 'NoBox' }).w, 4), 'a scene\'s hidden object is left out');
await V.vectorView(m, { name: 'NoBox' });
ok(JSON.stringify(m.toJSON()) === before && m.version === ver, 'drawing a scene does not change the model');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
