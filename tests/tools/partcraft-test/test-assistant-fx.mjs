#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-assistant-fx.mjs — 0.14 FX.1024 / FX.1025 / FX.1027 / FX.1029 (PartCraft assistant and export):
 *   FX.1024 part_export STEP is the exact writer (planes + cylinders, AP242 and AP214, the faces counted; the facets only as a stated fallback);
 *   FX.1025 a structural member's rounded corners and round tubes are true cylinders in the exact STEP (sectionArcs; not a 90 degree corner);
 *   FX.1027 drawing_describe / view_add / view_edit / view_delete / dimension_add / dimension_delete / sheet_set on a part's drawing;
 *   FX.1029 "origin" in sketch dimensions and relations; a member's segs[].line by the name given in sketch_add, a refusal that names the line.
 *   node tools/partcraft-test/test-assistant-fx.mjs
 */
import { partModules, PartSession } from '../cli/headless/part.mjs';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/partcraft/dev/');
const m = await partModules();
const imp = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await imp('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const FE = await imp('feature-edit.js'), DT = await imp('drawing-tools.js'), SE = await imp('step-exact.js'), W = await imp('weldment.js'), SEC = await imp('shapes/sections.js');
const { checkSchema } = await import(pathToFileURL(path.join(ROOT, 'lib/pyhost/schema.js')).href);
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const section = (s) => console.log('\n== ' + s);
const TOOLS = [...FE.TOOL_DEFS, ...DT.DRAWING_TOOL_DEFS];
const fresh = () => {
  const s = new PartSession(m.P.newPart('T'), m);
  const ctx = { prefix: 'Assistant: ', part: () => s.part, regen: () => s.regen(), built: async () => {},
    commit: (label, fn) => { s.hist.push(s.part, label); return fn(); }, change: (label, fn) => { s.hist.push(s.part, label); return fn(); },
    revert: async () => { s.undo(1, { any: true }); s.hist.redoStack.length = 0; } };
  const call = async (name, a = {}) => { const d = TOOLS.find((x) => x.name === name); if (!d) throw new Error('no tool ' + name); const p = checkSchema(d.inputSchema, a); if (p.length) throw new Error('schema: ' + p.join(' ')); return d.exec(ctx, a); };
  const fails = async (name, a, re, msg) => { let e = null; try { await call(name, a); } catch (x) { e = x; } ok(e && re.test(e.message), msg + ' refused (' + (e ? e.message : 'no error') + ')'); };
  return { s, ctx, call, fails };
};

section('FX.1024: part_export STEP is exact');
{
  const T = fresh();
  await T.call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [40, 20], name: 'r' }, { type: 'circle', center: [20, 10], radius: 5, name: 'c' }] });
  await T.call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 10 } });
  const A = m.A;
  const x = await A.exportBytes(T.s.regen(), 'step', 'Plate', T.s.part);
  const txt = new TextDecoder().decode(x.bytes);
  ok(/CYLINDRICAL_SURFACE/.test(txt) && /AP242/.test(txt) && !/Faceted/.test(x.note), 'a plate with a hole: a true cylinder, AP242, not facets', x.note);
  ok(x.faces.exact === x.faces.total && x.faces.cylinders >= 1 && x.faces.total < 20, 'the faces are counted: ' + JSON.stringify(x.faces));
  const y = await A.exportBytes(T.s.regen(), 'step', 'Plate', T.s.part, { schema: 'AP214' });
  ok(/AUTOMOTIVE_DESIGN/.test(new TextDecoder().decode(y.bytes)) && y.schema === 'AP214', 'AP214 on request');
  const z = await A.exportBytes({ mesh: { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) } }, 'step', 'Bad', null);
  ok(/Faceted STEP/.test(z.note) && z.faces.exact === 0, 'when the exact writer cannot, the facets are the stated fallback: ' + z.note);
}

section('FX.1029: origin, names kept, member lines by name');
{
  const T = fresh();
  const r = await T.call('sketch_add', { plane: 'top', name: 'Frame', entities: [{ type: 'line', from: [0, 0], to: [500, 0], name: 'a' }, { type: 'line', from: [500, 0], to: [500, 300], name: 'b' }],
    dimensions: [{ type: 'distance', refs: ['origin', 'a.end'], value: 500 }, { type: 'hdistance', refs: ['origin', 'b.end'], value: 500 }], constraints: [{ type: 'horizontal', refs: ['a'] }] });
  ok(r.feature.id, 'a dimension from "origin" is accepted');
  const sk = (await T.call('sketch_get', { sketch: 'Frame' }));
  ok(JSON.stringify(sk).includes('"O"') || sk.dimensions?.some((d) => (d.refs || []).includes('O')), 'it is stored against the sketch origin');
  const raw = JSON.parse(JSON.stringify(T.s.part));
  ok(m.P.readPart(raw).features[0].sketch.names?.a, 'the names survive a file read');
  const mem = await T.call('feature_add', { kind: 'member', inputs: { segs: [{ sketch: 'Frame', line: 'a' }, { sketch: 'Frame', line: 'b' }], section: 'HSS2X2X1/4' } });
  ok(mem.feature.type === 'member' && !mem.failing.length, 'a member with segs[].line = "a", "b" (names from sketch_add) builds', mem.failing);
  const sg = T.s.part.features.find((f) => f.type === 'member').segs;
  ok(/^l\d+$/.test(sg[0].line), 'the names became ids: ' + sg.map((q) => q.line).join(','));
  await T.fails('feature_add', { kind: 'member', inputs: { segs: [{ sketch: 'Frame', line: 'zzz' }], section: 'HSS2X2X1/4' } }, /no line "zzz".*lines: a, b/, 'a line that is not there is named');
  await T.fails('sketch_add', { plane: 'top', entities: [{ type: 'line', from: [0, 0], to: [5, 0] }], dimensions: [{ type: 'distance', refs: ['nope', 'origin'], value: 5 }] }, /"nope" is not an entity/, 'an unknown ref still');
}

section('FX.1025: a structural member\'s corners are true cylinders');
{
  const arcs = (n) => W.sectionArcs(SEC.outline(SEC.findSection(n), 4));
  ok(arcs('HSS2X2X1/4').length === 8, 'HSS2X2X1/4: 4 outer + 4 inner corner arcs', arcs('HSS2X2X1/4').length);
  ok(arcs('W8X31').length === 4, 'W8X31: the four web fillets');
  ok(W.sectionArcs([[[0, 0], [10, 0], [10, 10], [0, 10]]]).length === 0, 'a square corner is no arc');
  const chs = SEC.findSection('PIPE2') || SEC.findSection('CHS60.3X3.2');
  if (chs) ok(W.sectionArcs(SEC.outline(chs, 4)).length === 2, 'a round tube: two circles'); else console.log('  skip round tube');
  const T = fresh();
  await T.call('sketch_add', { plane: 'top', entities: [{ type: 'rect', corner: [0, 0], opposite: [500, 300], name: 'q' }] });
  await T.call('feature_add', { kind: 'member', inputs: { segs: ['bottom', 'right', 'top', 'left'].map((l) => ({ sketch: 'Sketch1', line: 'q.' + l })), section: 'HSS2X2X1/4', corner: 'butt' } });
  const out = SE.stepExact(T.s.regen(), 'Frame');
  ok(out.counts.cylinder >= 32 && out.counts.faceted === 0, 'butt frame: ' + out.counts.cylinder + ' cylinders, ' + out.counts.faceted + ' faceted', out.counts);
  const reg = T.s.regen();
  ok(reg.faces.filter((f) => f.type === 'cylinder').length >= 32, 'the kernel names the corner faces (round:k)');
  ok(reg.stats.volume > 0, 'volume unchanged in kind: ' + Math.round(reg.stats.volume));
}

section('FX.1027: the drawing tools');
{
  const T = fresh();
  const d0 = await T.call('drawing_describe');
  ok(d0.drawing === false, 'no drawing yet: said so');
  await T.call('sketch_add', { plane: 'front', entities: [{ type: 'rect', corner: [0, 0], opposite: [60, 30] }] });
  await T.call('feature_add', { kind: 'extrude', inputs: { sketch: 'Sketch1', depth: 20 } });
  await T.fails('drawing_view_add', { kind: 'standard', std: 'back' }, /no drawing yet/, 'a view without a drawing');
  T.s.part.drawing = { section: null, detail: null, notes: [], rings: true };
  let d = await T.call('drawing_describe');
  ok(d.drawing && d.sheets.length === 1 && d.views.some((v) => v.id === 'front'), 'describe lists sheet s1 and the standard views');
  const v = await T.call('drawing_view_add', { kind: 'standard', std: 'back', at: [100, 100] });
  ok(/^v\d+$/.test(v.view.id) && v.view.at?.[0] === 100, 'a back view added at 100,100', v);
  const sec = await T.call('drawing_view_add', { kind: 'section', look: 'front' });
  ok(sec.view.type === 'section' && sec.view.letter, 'a section view with a letter');
  const det = await T.call('drawing_view_add', { kind: 'detail', of: 'front', center: [0, 0], radius: 5, times: 2 });
  ok(det.view.type === 'detail', 'a detail view');
  await T.fails('drawing_view_add', { kind: 'detail', of: 'nope', center: [0, 0], radius: 5 }, /needs "of"/, 'a detail of a view that is not there');
  const mv = await T.call('drawing_view_edit', { view: v.view.id, at: [50, 60], scale: 2 });
  ok(mv.view.at[0] === 50 && mv.view.scale === 2, 'moved and re-scaled');
  const ed = (await T.call('edges_list', { type: 'line' })).edges;
  const dim = await T.call('drawing_dimension_add', { view: 'front', type: 'aligned', edges: [ed[0].handle] });
  ok(dim.dimension.id, 'a length dimension from an edge handle');
  const dim2 = await T.call('drawing_dimension_add', { view: 'front', type: 'model', feature: 'Extrude1', field: 'depth' });
  ok(dim2.dimension.id, 'a model dimension (the extrude\'s depth)');
  await T.fails('drawing_dimension_add', { view: 'front', type: 'aligned', edges: ['E99999'] }, /not an edge/, 'an edge that is not there');
  d = await T.call('drawing_describe');
  ok(d.dimensions.length === 2 && d.views.length >= 7, 'describe: 2 dimensions, ' + d.views.length + ' views');
  const back = JSON.parse(JSON.stringify(T.s.part));
  ok(m.P.readPart(back).drawing.dims.length === 2, 'the file reader keeps the drawing');
  await T.call('drawing_dimension_delete', { dimension: dim.dimension.id });
  ok((await T.call('drawing_describe')).dimensions.length === 1, 'a dimension deleted');
  const sh = await T.call('drawing_sheet_set', { size: 'a2', scale: 0.5 });
  ok(sh.sheet.size === 'a2' && sh.sheet.scale === 0.5, 'sheet 1 set to A2, 1:2');
  const ns = await T.call('drawing_sheet_set', { add: true, size: 'a4', name: 'Details' });
  ok(ns.sheet.id !== 's1' && ns.sheet.name === 'Details', 'a second sheet');
  await T.call('drawing_view_edit', { view: det.view.id, sheet: ns.sheet.id });
  ok((await T.call('drawing_describe')).views.find((q) => q.id === det.view.id).sheet === ns.sheet.id, 'a view moved to the new sheet');
  await T.call('drawing_view_delete', { view: sec.view.id });
  ok(!(await T.call('drawing_describe')).views.some((q) => q.id === sec.view.id), 'a view deleted');
  const n = T.s.hist.undoStack.length;
  T.s.undo(1, { any: true });
  ok(T.s.hist.undoStack.length === n - 1, 'each change is one undo step');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
