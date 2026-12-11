#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-data.mjs — MW.389: the import choices for text, dimensions and hatches of a DWG / DXF, the layer / block / attribute data
 * kept on the groups, and the three ways faces are written (3D faces, polyface mesh, edges only), each read back with our own readers.
 * The drawings are made here (a DXF text, and a DWG written by our own writer); no sample file is used.
 *   node tools/modelcraft-test/test-drawing-data.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BUILD = process.argv.includes('--build') ? process.argv[process.argv.indexOf('--build') + 1] : 'dev';
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft', BUILD);
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

const I18N = await imp('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const IO = await imp('io.js'), M = await imp('model.js'), DD = await imp('drawing-data.js');
const { Model, addPolygon, rectPts, pushPull } = M;

// ---- a small DXF: two texts on two layers, one linear dimension (with its block), a hatched rectangle, a block with an attribute
const g = (...p) => p.join('\n') + '\n';
const dxf = [
  g(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC'),
  g(0, 'SECTION', 2, 'BLOCKS'),
  g(0, 'BLOCK', 8, '0', 2, '*D1', 70, 1, 10, 0, 20, 0, 30, 0),
  g(0, 'LINE', 8, 'DIM', 10, 0, 20, 0, 30, 0, 11, 4, 21, 0, 31, 0),
  g(0, 'ENDBLK', 8, '0'),
  g(0, 'BLOCK', 8, '0', 2, 'DOOR', 70, 0, 10, 0, 20, 0, 30, 0),
  g(0, 'LINE', 8, '0', 10, 0, 20, 0, 30, 0, 11, 1, 21, 0, 31, 0),
  g(0, 'ENDBLK', 8, '0'),
  g(0, 'ENDSEC'),
  g(0, 'SECTION', 2, 'ENTITIES'),
  g(0, 'TEXT', 5, 'A1', 8, 'NOTES', 10, 1, 20, 1, 30, 0, 40, 0.5, 1, 'KITCHEN', 50, 0),
  g(0, 'TEXT', 5, 'A2', 8, 'ROOMS', 10, 5, 20, 5, 30, 0, 40, 0.5, 1, 'HALL', 50, 0),
  g(0, 'DIMENSION', 5, 'B1', 8, 'DIM', 2, '*D1', 70, 0, 10, 4, 20, 2, 30, 0, 13, 0, 23, 0, 33, 0, 14, 4, 24, 0, 34, 0, 50, 0),
  g(0, 'HATCH', 5, 'C1', 8, 'FILL', 2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 7, 72, 0, 73, 1, 93, 4, 10, 10, 20, 0, 10, 12, 20, 0, 10, 12, 20, 2, 10, 10, 20, 2, 97, 0, 75, 1, 76, 1),
  g(0, 'INSERT', 5, 'D1', 8, 'DOORS', 66, 1, 2, 'DOOR', 10, 20, 20, 0, 30, 0),
  g(0, 'ATTRIB', 8, 'DOORS', 10, 20, 20, 1, 30, 0, 40, 0.3, 1, 'D-17', 2, 'MARK', 70, 0),
  g(0, 'SEQEND', 8, 'DOORS'),
  g(0, 'ENDSEC'), g(0, 'EOF'),
].join('');
const run = (drawing) => { const m = new Model(); const r = IO.importDXF(m, dxf, 'T', { drawing }); return { m, r, R: r.report }; };
const edges = (r) => { let n = r.def.edges.size, f = r.def.faces.size; for (const i of r.def.insts.values()) { const d = r.def.id && null; } return n; };
const total = (r) => ({ e: r.report.edges, f: r.report.faces });

// default (no choice) = as before
{
  const a = run(undefined), b = run({ text: 'outlines', dims: 'lines', hatch: 'face', data: false });
  ok('default: same as outlines / lines / face', a.R.edges === b.R.edges && a.R.faces === b.R.faces && a.R.edges > 20 && a.R.faces === 1, JSON.stringify([a.R.edges, a.R.faces, b.R.edges, b.R.faces]));
  ok('default: no labels, no dimensions made', !a.r.extras.labels.length && !a.r.extras.dims.length);
}
// 1. labels / dimensions / one face
{
  const x = run({ text: 'labels', dims: 'dimensions', hatch: 'face', data: false });
  ok('labels: the texts (and the attribute) read the same words', x.r.extras.labels.map((l) => l.text).join('|') === 'KITCHEN|HALL|D-17', JSON.stringify(x.r.extras.labels));
  ok('labels: placed at the texts', x.r.extras.labels[0].p[0] === 1 && x.r.extras.labels[0].p[1] === 1 && x.r.extras.labels[1].p[0] === 5);
  ok('dimension made: 4 m, line 2 m off', x.r.extras.dims.length === 1 && Math.abs(Math.hypot(...x.r.extras.dims[0].b.map((v, i) => v - x.r.extras.dims[0].a[i])) - 4) < 1e-12 && Math.abs(x.r.extras.dims[0].off[1] - 2) < 1e-12, JSON.stringify(x.r.extras.dims));
  ok('hatch: one face', x.R.faces === 1);
  ok('no stroke edges for text or the dimension block', x.R.edges < run(undefined).R.edges && x.R.edges <= 5, String(x.R.edges));
  // into a model
  const m = new Model();
  const r = IO.importDXF(m, dxf, 'T', { drawing: { text: 'labels', dims: 'dimensions', hatch: 'face', data: false } });
  m.change('t', (mm) => { mm.place(mm.root, r.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); IO.addDrawingExtras(mm, r.extras); }, []);
  const dims = [...m.dims.values()];
  ok('model holds 3 leader labels and 1 dimension', dims.filter((d) => d.kind === 'lead').length === 3 && dims.filter((d) => !d.kind).length === 1, dims.length + '');
  ok('the label words are in the model', dims.filter((d) => d.kind === 'lead').map((d) => d.text).join('|') === 'KITCHEN|HALL|D-17');
}
// 2. outlines / lines / lines: edges only
{
  const x = run({ text: 'outlines', dims: 'lines', hatch: 'lines', data: false });
  ok('hatch as lines: no face, 4 more edges', x.R.faces === 0 && x.R.hatchLines === 1);
  ok('text outlines still strokes', x.R.edges > 20);
}
// leave out, flat faces
{
  const x = run({ text: 'leave', dims: 'leave', hatch: 'leave', data: false });
  ok('left out: counted', x.R.textsLeft === 3 && x.R.dimsLeft === 1 && x.R.hatchesLeft === 1 && x.R.faces === 0, JSON.stringify([x.R.textsLeft, x.R.dimsLeft, x.R.hatchesLeft, x.R.faces]));
  const p = run({ text: 'faces', dims: 'lines', hatch: 'face', data: false });
  ok('text as flat faces: a plate per text', p.R.textPlates === 3 && p.R.faces === 4, JSON.stringify([p.R.textPlates, p.R.faces]));
}
// 3. data kept
{
  const x = run({ text: 'outlines', dims: 'lines', hatch: 'face', data: true });
  ok('block insert is its own group', x.R.groups === 1 && x.r.def.insts.size === 1);
  const gd = M ? [...x.r.def.insts.values()].map((i) => x.m.def(i.def))[0] : null;
  ok('group carries layer, block, handle, attribute', gd && gd.drawing.layer === 'DOORS' && gd.drawing.block === 'DOOR' && gd.drawing.handle === 'D1' && JSON.stringify(gd.drawing.attribs) === '[["MARK","D-17"]]', JSON.stringify(gd && gd.drawing));
  ok('top group lists the loose layers', x.r.def.drawing && ['NOTES', 'ROOMS', 'FILL', 'DIM'].every((l) => x.r.def.drawing.layers.includes(l)), JSON.stringify(x.r.def.drawing));
  ok('totals count the groups', x.R.edges === run(undefined).R.edges, JSON.stringify([x.R.edges, run(undefined).R.edges]));
  // file round trip
  const j = JSON.parse(JSON.stringify(x.m.toJSON()));
  const m2 = new Model(); x.m.change('p', (mm) => mm.place(mm.root, x.r.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), []);
  const m3 = new Model(); m3.load(JSON.parse(JSON.stringify(x.m.toJSON())));
  const kept = [...m3.defs.values()].find((d) => d.drawing && d.drawing.block === 'DOOR');
  ok('written to the model file and read back', kept && kept.drawing.attribs[0][1] === 'D-17');
  ok('a bad entry is cleaned', DD.cleanDrawing({ layer: 5, attribs: 'x' }) === null && DD.cleanDrawing({ layer: 'A\u0000B' }).layer === 'A B');
}
// choices
{
  const c = DD.cleanImportChoice({ text: 'zzz', dims: 'leave' });
  ok('choices cleaned', c.text === 'outlines' && c.dims === 'leave' && c.hatch === 'face' && c.data === true);
}

// ---- the same drawing as a DWG written by our own writer, read by our reader
{
  const W = await imp('dwg/write.js'), R = await import(pathToFileURL(path.join(APP, 'dwg/read.js')));
  const P = (x,y)=>({x,y,z:0});
const dwg={version:'AC1015',codepage:'ANSI_1252',header:{INSUNITS:6},tables:{layers:[{name:'0',color:{index:7}},{name:'NOTES',color:{index:1}},{name:'ROOMS',color:{index:2}},{name:'FILL',color:{index:3}},{name:'DOORS',color:{index:4}},{name:'DIM',color:{index:5}}]},
blocks:[{name:'*Model_Space',entities:[
 {type:'TEXT',layer:'NOTES',color:{index:256},insert:P(1,1),align:P(1,1),height:0.5,value:'KITCHEN',rotation:0,widthFactor:1,oblique:0},
 {type:'TEXT',layer:'ROOMS',color:{index:256},insert:P(5,5),align:P(5,5),height:0.5,value:'HALL',rotation:0,widthFactor:1,oblique:0},
 {type:'DIMENSION_LINEAR',layer:'DIM',color:{index:256},block:'*D1',dimType:0,defPoint:P(4,2),textMid:P(2,2),insert:P(0,0),xline1:P(0,0),xline2:P(4,0),angle:0,text:'',measurement:4,extrusion:{x:0,y:0,z:1},elevation:0},
 {type:'HATCH',layer:'FILL',color:{index:256},pattern:'SOLID',solid:true,loops:[{flags:7,polyline:{closed:true,vertices:[P(10,0),P(12,0),P(12,2),P(10,2)]}}],elevation:0,extrusion:{x:0,y:0,z:1}},
 {type:'INSERT',layer:'DOORS',color:{index:256},block:'DOOR',insert:P(20,0),scale:{x:1,y:1,z:1},rotation:0,extrusion:{x:0,y:0,z:1},attribs:[{type:'ATTRIB',layer:'DOORS',color:{index:256},insert:P(20,1),align:P(20,1),height:0.3,value:'D-17',tag:'MARK',rotation:0,widthFactor:1,oblique:0}]},
]},{name:'*Paper_Space',entities:[]},
{name:'*D1',base:P(0,0),entities:[{type:'LINE',layer:'DIM',color:{index:256},start:P(0,0),end:P(4,0)}]},
{name:'DOOR',base:P(0,0),entities:[{type:'LINE',layer:'0',color:{index:256},start:P(0,0),end:P(1,0)}]}],layouts:[],objects:[]};
  const db = await R.readDwg(W.writeDwg(dwg, { version: 'AC1018' }).bytes);
  const go = (drawing) => { const m = new Model(); const r = IO.importDWG(m, db, 'T', { drawing }); return { m, r, R: r.report }; };
  const base = go(undefined);
  ok('DWG default: strokes and one face', base.R.edges > 20 && base.R.faces === 1);
  const x = go({ text: 'labels', dims: 'dimensions', hatch: 'face', data: true });
  ok('DWG labels read the same words', x.r.extras.labels.map((l) => l.text).join('|') === 'KITCHEN|HALL|D-17', JSON.stringify(x.r.extras.labels));
  ok('DWG dimension made, 4 m', x.r.extras.dims.length === 1 && Math.abs(x.r.extras.dims[0].b[0] - x.r.extras.dims[0].a[0] - 4) < 1e-12 && Math.abs(x.r.extras.dims[0].off[1] - 2) < 1e-12, JSON.stringify(x.r.extras.dims));
  ok('DWG hatch is one face', x.R.faces === 1);
  const gd = [...x.r.def.insts.values()].map((i) => x.m.def(i.def))[0];
  ok('DWG group keeps layer, block, handle, attribute', gd && gd.drawing.layer === 'DOORS' && gd.drawing.block === 'DOOR' && gd.drawing.handle && gd.drawing.attribs[0][0] === 'MARK' && gd.drawing.attribs[0][1] === 'D-17', JSON.stringify(gd && gd.drawing));
  const y = go({ text: 'outlines', dims: 'lines', hatch: 'lines', data: false });
  ok('DWG outlines / lines / lines: edges only', y.R.faces === 0 && y.R.edges >= base.R.edges);
}

// ---- export: a cube and a subdivided sphere in the three forms
{
  const m = new Model();
  addPolygon(m.root, rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 2));
  pushPull(m.root, [...m.root.faces.keys()][0], 2);
  const nTri = (() => { let n = 0; for (const f of m.root.faces.values()) n += M.faceTris(m.root, f).length; return n; })();
  const info = IO.cadExportInfo(m);
  ok('no subdivided object here', info.subdivided === 0);
  const a = IO.exportDXF(m, { faces: 'faces' }), b = IO.exportDXF(m, { faces: 'mesh' }), c = IO.exportDXF(m, { faces: 'edges' });
  ok('3D faces: one per triangle', (a.text.match(/\n3DFACE\r?\n/g) || []).length === nTri && a.report.triangles === nTri);
  ok('mesh: one polyface, no loose 3D faces', (b.text.match(/\nPOLYLINE\r?\n/g) || []).length === 1 && !/\n3DFACE\r?\n/.test(b.text) && /\n70\r?\n64\r?\n/.test(b.text) && b.report.meshes === 1);
  ok('edges: lines only', (c.text.match(/\nLINE\r?\n/g) || []).length === 12 && !/3DFACE|POLYLINE/.test(c.text), String((c.text.match(/\nLINE\r?\n/g) || []).length));
  // our reader reads the DXF mesh back as faces (importDXF skips it as a mesh: count what we wrote)
  const W = await imp('dwg/write.js'), R = await import(pathToFileURL(path.join(APP, 'dwg/read.js')));
  const readBack = async (opts) => { const r = IO.toDwgModel(m, opts); const bytes = W.writeDwg(r.dwg, { version: 'AC1018' }).bytes; return await R.readDwg(bytes); };
  const types = (db) => { const o = {}; for (const e of db.blocks.find((x) => /model_space/i.test(x.name)).entities) o[e.type] = (o[e.type] || 0) + 1; return o; };
  const dA = types(await readBack({ faces: 'faces' })), dB = await readBack({ faces: 'mesh' }), dC = types(await readBack({ faces: 'edges' }));
  ok('DWG 3D faces read back', dA['3DFACE'] === nTri, JSON.stringify(dA));
  const tB = types(dB);
  ok('DWG polyface mesh read back', tB.POLYLINE_PFACE === 1 && !tB['3DFACE'], JSON.stringify(tB));
  const pf = dB.blocks.find((x) => /model_space/i.test(x.name)).entities.find((e) => e.type === 'POLYLINE_PFACE');
  ok('mesh: 8 points, one face record per triangle', pf && pf.vertices.length === 8 && pf.faces.length === nTri, pf && JSON.stringify([pf.vertices.length, pf.faces.length]));
  ok('DWG edges read back', dC.LINE === 12 && !dC['3DFACE'] && !dC.POLYLINE_PFACE, JSON.stringify(dC));
}
console.log(`drawing-data: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
