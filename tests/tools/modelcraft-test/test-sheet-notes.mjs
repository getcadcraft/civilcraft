#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheet-notes.mjs: what is drawn over a view on a sheet (sheet-notes.js): chains of dimensions tied to the model, detail
 * callouts, notes, section marks and the sheet they point at, and that the file keeps them.
 *   node tools/modelcraft-test/test-sheet-notes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js'), S = await imp('sheet-model.js'), N = await imp('sheet-notes.js'), { formatLength } = await imp('units.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// four walls pieces in a row along red: 1, 2, 1.5 and 0.5 m long, 0.2 thick, 3 high
const m = new M.Model();
const lens = [1, 2, 1.5, 0.5], ids = [];
m.change('build', (x) => {
  let at = 0;
  for (const len of lens) {
    const d = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Wall');
    const id = x.place(x.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    x.root.insts.get(id).m = [len, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, at + len / 2, 0, 0, 1];
    ids.push(id); at += len;
  }
});
let secId;
m.change('section', (x) => { secId = x.addSection([2, 0, 1.2], [0, 0, 1], 'P'); });
const top = { eye: [2.5, 0, 30], target: [2.5, 0, 0], fov: 35, persp: false, up: [0, 1, 0] };
const front = { eye: [2.5, -30, 1.5], target: [2.5, 0, 1.5], fov: 35, persp: false };
m.scenes = [M.cleanScene({ name: 'Plan', cam: top, style: {}, vis: m.captureVis(), pid: 'pplan' })];
let cut;
m.change('section 2', (x) => { cut = x.addSection([2, 0, 0], [1, 0, 0], 'A'); });
m.scenes.push(M.cleanScene({ name: 'Cross', cam: { eye: [30, 0, 1.5], target: [0, 0, 1.5], fov: 35, persp: false }, style: {}, vis: m.captureVis(), pid: 'pcross' }));
m.scenes.push(M.cleanScene({ name: 'Front', cam: front, style: {}, pid: 'pfront' }));

let sh = S.emptySheets(), r = S.addSheet(sh, { size: 'A3' }); sh = r.sheets; const one = r.id;
sh = S.addView(sh, one, { src: { name: 'Plan', pid: 'pplan' }, style: 'hidden', scale: 50, x: 150, y: 100 }).sheets;
const sheet = () => sh.list[0], view = () => sheet().views[0];
let map = N.viewMap(m, sh, sheet(), view());
ok(map && near(map.k, 20) && near(map.w, 5 * 20 + 1, 1e-6), 'a plan view at 1:50 maps 1 m to 20 mm', map && map.w);
const origin = map.toPage([0, -0.1, 0]);
ok(near(origin[0], 100) && near(origin[1], 102), 'a model corner lands where the drawing has it', origin.join());

// snap the four lengths: corners at x = 0, 1, 3, 4.5, 5 on the near face
const xs = [0, 1, 3, 4.5, 5];
const pts = xs.map((x) => N.snapPoint(m, map, map.toPage([x, -0.1, 0]).map((v, i) => v + (i ? 0.6 : 0.4))));
ok(pts.every((p, i) => p.tied && near(p.anchor.p[0], xs[i]) && near(p.anchor.p[1], -0.1)), 'clicks snap to the corners', JSON.stringify(pts.map((p) => p.anchor.p)));
ok(pts.every((p) => p.anchor.p[2] <= 1.2 + 1e-9), 'a corner above the cut is not taken');
ok(!N.snapPoint(m, map, [20, 20]).tied, 'empty paper gives a free point');
const chain = { id: 'n1', view: view().id, kind: 'chain', pts: pts.map((p) => p.anchor), axis: 'x', off: N.chainOffset(map, pts.map((p) => p.anchor), 'x', m) };
let g = N.chainGeometry(m, map, chain);
ok(chain.off > 0, 'the line goes outside, below a near face', chain.off);
ok(g.lengths.length === 4 && g.lengths.every((v, i) => near(v, [1, 2, 1.5, 0.5][i])), 'a chain of four reads the lengths', g.lengths.join());
const fmt = (v) => formatLength(v, 'm');
let svg = N.chainSvg(m, map, chain, N.defaultStyle(), fmt);
ok(['1 m', '2 m', '1.5 m', '0.5 m'].every((t) => svg.includes('>' + t + '<')) && !/NaN|undefined/.test(svg), 'the lengths are written');

// move the last piece 0.75 m along red: the last length becomes 1.25
m.change('move', (x) => { x.root.insts.get(ids[3]).m = [0.5, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, 5.5, 0, 0, 1]; });
map = N.viewMap(m, sh, sheet(), view());
g = N.chainGeometry(m, map, chain);
ok(g.lengths.length === 4 && near(g.lengths[2], 1.5) && near(g.lengths[3], 1.25), 'the chain follows the model', g.lengths.join());
// section marks: the plane A stands edge on in the plan; it is on no sheet, then on sheet 2
let marks = N.sectionMarks(m, sh, map);
ok(marks.length === 1 && marks[0].code === 'A' && marks[0].place === null, 'the mark A, on no sheet yet', JSON.stringify(marks));
ok(near(marks[0].a[0], marks[0].b[0]) && near(marks[0].look[0], -1) && near(marks[0].look[1], 0), 'a line up the paper, looking at what is kept', JSON.stringify(marks[0]));
r = S.addSheet(sh, { size: 'A3' }); sh = r.sheets; const two = r.id;
sh = S.addView(sh, two, { src: { name: 'Cross', pid: 'pcross' }, style: 'hidden', scale: 50 }).sheets;
const draw = () => N.notesSvg(m, sh, sheet(), view(), { style: N.defaultStyle(), fmt, numberOf: (s) => S.sheetNumber(sh, s) });
svg = draw();
ok(/data-section="\d+"/.test(svg) && />A<\/text>/.test(svg) && />S-02<\/text>/.test(svg), 'the mark names the sheet of the section view');
ok(N.viewSection(m, sh.list[1].views[0]) === cut, 'the section view cuts with that plane');
m.change('rename', (x) => { x.sections.get(cut).name = 'B'; });
ok(N.sectionMarks(m, sh, N.viewMap(m, sh, sheet(), view()))[0].code === 'B', 'renamed: the mark follows');
ok(N.sectionCode('Section 1') === '1' && N.sectionCode('A') === 'A' && N.sectionCode('Stairwell') === 'Stairwell', 'the letter of a section');

// a detail callout and its 1:10 view
let dv = S.addView(sh, one, { src: view().src, style: 'hidden', scale: 10, detail: true, x: 300, y: 200 }); sh = dv.sheets;
sheet().notes = N.cleanNotes([chain, { id: 'n2', view: 'v1', kind: 'callout', at: pts[1].anchor, r: 0.4, target: dv.id }, { id: 'n3', view: 'v1', kind: 'note', at: pts[0].anchor, dx: -12, dy: 9, text: 'Brick <a>' }], new Set(sheet().views.map((v) => v.id)));
sh = S.cleanSheets(sh);
ok(sheet().notes.length === 3 && sheet().views[1].detail === true, 'the file keeps notes and the detail view');
const dmap = N.viewMap(m, sh, sheet(), sheet().views[1]);
ok(dmap && near(dmap.k, 100) && near(dmap.w, 80) && near(dmap.toPage(pts[1].anchor.p)[0], 300) && near(dmap.toPage(pts[1].anchor.p)[1], 200), 'the detail view is 1:10 about the point', JSON.stringify(dmap && [dmap.k, dmap.w]));
ok(N.calloutOf(sh, sheet(), dv.id).n === 1, 'the detail view knows its number');
svg = draw();
ok(/data-kind="callout"/.test(svg) && />1<\/text>/.test(svg) && />S-01<\/text>/.test(svg) && svg.includes('Brick &lt;a&gt;') && !/NaN|undefined/.test(svg), 'callout and note are drawn');
ok(N.cleanNotes([{ kind: 'callout', view: 'v1', target: 'nope', at: { p: [0, 0, 0] } }, { kind: 'chain', view: 'v9', pts: [] }, { kind: 'chain', view: 'v1', pts: [{ p: [0, 0, NaN] }] }], new Set(['v1'])).length === 0, 'bad notes are left out');
const st = S.cleanSheets({ ...sh, style: { text: 99, end: 'x', size: -1 } }).style;
ok(st.text === 10 && st.end === 'tick' && st.size === 0.5, 'the style is bounded', JSON.stringify(st));
m.change('sheets', (x) => { x.sheets = sh; }, []);
const back = new M.Model(); back.load(JSON.parse(JSON.stringify(m.toJSON())));
ok(JSON.stringify(back.sheets) === JSON.stringify(m.sheets) && back.sheets.list[0].notes.length === 3, 'saved, reopened: the notes are back');

console.log('test-sheet-notes: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
