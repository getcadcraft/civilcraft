#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** viewport-3d-file-test.mjs — MW.504: a viewport's 3D view and style through DXF (R12 and 2000) and the PDF (node tools/cadcraft-test/viewport-3d-file-test.mjs). */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const A = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev', f)).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const { Doc } = await A('doc.js'), MV = await A('makeviewport.js'), DX = await A('dxf.js'), D2 = await A('dxf2000.js'), DM = await A('dxf-model.js'), DI = await A('dwg-import.js');
const M = await A('m3d/model.js'), PL = await A('plot.js'), V = await A('viewport3d.js');

const doc = new Doc();
doc.change('line', () => { doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 5000, y2: 0 }); });
const r = MV.makeViewport(doc, { win: { minX: 0, minY: 0, maxX: 5000, maxY: 3000 }, sheet: null, n: 10 });
ok(r.ok, 'a sheet with a viewport: ' + (r.error || ''));
const lay = doc.layouts[doc.layouts.length - 1], vp = [...lay.entities.values()].find((e) => e.type === 'viewport' && e.s > 0);
// a box 4 x 3 x 2 m in the 3D model (the drawing is in mm by default)
const m3 = doc.model3d;
m3.change('box', (m) => { M.addPolygon(m.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(m.root, [...m.root.faces.keys()][0], 2); });
ok(!m3.empty, 'the 3D model has a box');
V.setViewFields(vp, { view: 'front' });

// DXF R12
{ const t = DX.writeDxf(doc).text, back = DX.readDxf(t).doc || null;
  const d2 = back || (DX.readDxf(t)); const lay2 = (d2.layouts || [])[d2.layouts.length - 1];
  const v2 = lay2 && [...lay2.entities.values()].find((e) => e.type === 'viewport' && e.s > 0);
  ok(v2 && v2.view === 'front', 'R12 DXF keeps the front view'); }
// a plan viewport is as before
{ const d = new Doc(); MV.makeViewport(d, { win: { minX: 0, minY: 0, maxX: 5000, maxY: 3000 }, sheet: null, n: 10 });
  const t = DX.writeDxf(d).text; ok(!/CCVP3D/.test(t), 'a plan viewport writes no 3D record'); }
// DXF 2000: direction + render mode in the standard group codes, and read back
{ V.setViewFields(vp, { view: 'iso-se', style: 'shaded-edges' });
  const out = D2.writeDxf2000(doc), t = (typeof out === 'string' ? out : out.text).replace(/\r/g, '').replace(/^ +/gm, '');
  ok(/\n281\n5\n/.test(t), 'DXF 2000 writes render mode 5');
  ok(/\n16\n0\.57735\d*\n26\n-0\.57735\d*\n36\n0\.57735/.test(t), 'DXF 2000 writes the view direction');
  const db = DM.readDxfModel(t); const all = JSON.stringify(Object.keys(db)); const vps = []; const walk = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 6) return; if (o.type === 'VIEWPORT') vps.push(o); for (const k of Object.keys(o)) walk(o[k], d + 1); }; walk(db);
  ok(vps.some((e) => e.viewDirection && Math.abs(e.viewDirection.x - 0.57735) < 1e-4 && e.renderMode === 5), 'the model reader gets direction and mode'); }
// read back into a drawing (the DWG and DXF 2000 import path), with CadCraft's record and then as another program wrote it (direction and mode only)
{ const out = D2.writeDxf2000(doc), t = typeof out === 'string' ? out : out.text;
  const vpsOf = (txt) => { const d = DI.importDwg(DM.readDxfModel(txt)); return d.layouts.flatMap((l) => [...l.entities.values()]).filter((e) => e.type === 'viewport' && e.s > 0); };
  ok(vpsOf(t).some((e) => e.view === 'iso-se' && e.style === 'shaded-edges' && Math.abs(e.s - 0.1) < 1e-9), 'import: view, style and scale kept');
  const foreign = t.replace(/\r/g, '').replace(/^ +/gm, '').replace(/^1000\nCCVP3D:[^\n]*\n/gm, '').replace(/\n *1001\nCADCRAFT\n(?= *0\n)/g, '\n');
  ok(!/CCVP3D/.test(foreign), 'the record is taken out for the foreign case');
  const f2 = foreign.replace(/\n16\n0\.57735[^\n]*\n26\n[^\n]*\n36\n[^\n]*\n/, '\n16\n0.0\n26\n-1.0\n36\n0.0\n').replace(/\n281\n5\n/, '\n281\n2\n');
  const got = vpsOf(f2); ok(got.some((e) => e.view === 'front' && !e.style), 'a viewport from another program with a turned view direction opens as that view: ' + JSON.stringify(got.map((e) => [e.view, e.style]))); }
V.setViewFields(vp, { view: 'front', style: 'hidden' });
// the plot: lines and the shaded picture, to scale, inside the viewport
{ V.setViewFields(vp, { view: 'front', style: 'hidden' });
  let sheet = PL.layoutSheet(doc, lay), list = PL.displayList(doc, sheet);
  const v3 = list.views.filter((v) => v.strokes.some((s) => s.length || s.items?.length));
  const segs = list.views.flatMap((v) => v.strokes.flatMap((s) => (s.segs || s.items || s.list || s)));
  ok(list.views.length >= 2, 'views in the sheet');
  const pdf = await PL.toPdf(list); ok(pdf.bytes.length > 500 && !pdf.report.pictures, 'hidden-line PDF has no picture');
  V.setViewFields(vp, { view: 'iso-se', style: 'shaded-edges' });
  sheet = PL.layoutSheet(doc, lay); list = PL.displayList(doc, sheet);
  const pics = list.views.flatMap((v) => v.pictures || []); ok(pics.length === 1, 'one shaded picture: ' + pics.length);
  const p = pics[0]; ok(p && Math.abs(p.place.w - vp.w * (lay.paper.unit === 'in' ? 25.4 : 1)) < 1e-6, 'the picture is as wide as the viewport');
  const pdf2 = await PL.toPdf(list); ok(pdf2.report.pictures === 1, 'the PDF holds the picture: ' + pdf2.report.pictures); }
// MW.504 leftovers: flat objects at their elevation, a layer frozen in the viewport, the tab's view, SVG and PNG carry the picture
{ const FL = await A('viewport3d-flat.js'), VD = await A('viewport3d-draw.js'), VC = await A('vp3d-cmd.js'), PI = await A('pictures.js');
  const d = new Doc(); d.change('flat', () => { d.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 1000, y2: 0, z: 500 }); d.add({ type: 'circle', layer: '0', cx: 500, cy: 500, r: 100 }); d.add({ type: 'line', layer: 'HIDE', x1: 0, y1: 0, x2: 10, y2: 10 }); });
  d.layers.set('HIDE', { ...(d.layers.get('0') || {}), name: 'HIDE' });
  const f = FL.flatOf(d, {}); ok(f.segs.length >= 6 * 3, 'flat objects come as segments: ' + f.segs.length);
  ok(f.segs[2] === 500 || f.segs[5] === 500, 'a line keeps its elevation (z 500)');
  ok(FL.flatOf(d, {}) === f, 'kept until the drawing changes');
  const fz = FL.flatOf(d, { frz: ['HIDE'] }); ok(fz.segs.length < f.segs.length, 'a layer frozen in the viewport leaves its objects out: ' + f.segs.length + ' → ' + fz.segs.length);
  const P = VD.flatPaper({ view: 'front', s: 0.1, x: 0, y: 0, cx: 0, cy: 0 }, 0.001, { segs: Float64Array.from([0, 0, 500, 1000, 0, 500]), texts: [] });
  ok(P.lines.length === 1 && Math.abs(P.lines[0][1] - 0.1 * 500) < 1e-9 && Math.abs(P.lines[0][2] - 100) < 1e-9, 'front view: elevation is up the paper, x along: ' + JSON.stringify(P.lines));
  ok(FL.solidsShown({}) && FL.solidsShown({ frz: ['A'] }) && !FL.solidsShown({ frz: ['cc-3d'] }), 'CC-3D frozen = no solids');
  ok(VD.viewLines(doc.model3d, vp, 0.001, { solids: false }).visible.length === 0, 'no solid lines when frozen');
  const tv = VC.tabView({ ws3d: { cam: { axes: () => ({ x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] }) } } }, doc);
  ok(tv && tv.vdir[1] === -1, 'the tab view direction is read');
  doc.setSpace(lay);
  ok(VC.useTabView(doc, { ws3d: { cam: { axes: () => ({ x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }) } } }, vp.id) && doc.get(vp.id).view === 'right', 'use the tab view: a side direction becomes that view');
  V.setViewFields(vp, { view: 'iso-se', style: 'shaded' });
  const lst = PL.displayList(doc, PL.layoutSheet(doc, lay));
  const svg = PL.toSvg ? PL.toSvg(lst) : null; const txt = svg && (svg.text ?? svg);
  ok(!txt || /data:image\/png;base64/.test(txt), 'SVG carries the shaded picture');
  const rec = [...lst.pictureFiles.values()][0]; ok(rec && PI.decodeRaster(rec) && PI.decodeRaster(rec).w > 0, 'the picture decodes for PNG');
  V.setViewFields(vp, { view: 'front', style: 'hidden' }); }
console.log(`viewport-3d-file-test: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
