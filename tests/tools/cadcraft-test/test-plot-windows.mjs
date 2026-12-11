#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plot-windows.mjs (MW.202): several windows of model space in one PDF (dev/plot-windows.js).
 *   node tools/cadcraft-test/test-plot-windows.mjs      Node only, a second or two.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) pass++; else { fail++; console.log('FAIL', name, extra ?? ''); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const { Doc } = await load('doc.js'), Pl = await load('plot.js'), W = await load('plot-windows.js'), PS = await load('plotstyle.js');
Pl.setPdfFont(async () => new Uint8Array(fs.readFileSync(path.join(ROOT, 'public_html/assets/vendor/liberation-sans/current/LiberationSans-Regular.ttf'))));

const poly = (pts, closed = true, layer = 'FRAME') => ({ type: 'poly', layer, closed, pts: pts.map(([x, y, b = 0]) => ({ x, y, b })) });
const rect = (x, y, w, h, layer) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, layer);
const turned = (cx, cy, r, a) => poly([0, 1, 2, 3].map((i) => [cx + r * Math.cos(a + i * Math.PI / 2), cy + r * Math.sin(a + i * Math.PI / 2)]));

// ---- frames from polylines
const doc = new Doc();
doc.change('t', () => {
  doc.setMeta({ units: 'millimeters', name: 'Details' });
  for (const x of [500, 0, 250]) { doc.add(rect(x, 0, 200, 150)); doc.add({ type: 'line', layer: '0', x1: x + 20, y1: 20, x2: x + 180, y2: 130 }); }
  doc.add(poly([[0, 300], [100, 300], [100, 400], [0, 400]], false));                  // open
  doc.add(poly([[0, 500], [100, 500], [100, 600], [50, 650], [0, 600]]));              // five corners
  doc.add(poly([[0, 700], [100, 700], [150, 800], [50, 800]]));                        // a parallelogram
  doc.add(poly([[0, 900, 0.5], [100, 900], [100, 1000], [0, 1000]]));                  // a curved side
  doc.add(turned(1000, 1000, 100, 0.3));
  doc.add(rect(0, 2000, 10, 10, 'other'));
});
const r = W.framesOnLayer(doc, 'frame');
ok(r.windows.length === 3 && r.turned === 1 && r.other === 4, 'three upright rectangles; one turned and four others counted', JSON.stringify([r.windows.length, r.turned, r.other]));
ok(W.framesOnLayer(doc, 'nothing').windows.length === 0, 'an empty layer');
const diamond = new Doc(); diamond.change('t', () => diamond.add(turned(0, 0, 10, 0)));
ok(W.framesOnLayer(diamond, 'FRAME').turned === 1, 'a square standing on a corner is turned');
const cw = new Doc(); cw.change('t', () => cw.add(poly([[1e7, 1e7], [1e7, 1e7 + 5], [1e7 + 8, 1e7 + 5], [1e7 + 8, 1e7]])));
ok(W.framesOnLayer(cw, 'FRAME').windows.length === 1, 'clockwise and far from the origin');
const ordered = W.orderWindows(r.windows, 'rows');
ok(ordered.map((w) => w.minX).join() === '0,250,500', 'rows: left to right', ordered.map((w) => w.minX).join());
ok(W.orderWindows(r.windows, 'picked').map((w) => w.minX).join() === r.windows.map((w) => w.minX).join(), 'picked: as they were');

// ---- rows: a row a little uneven, a second row under it
const box = (x, y, w = 100, h = 100) => ({ minX: x, minY: y, maxX: x + w, maxY: y + h });
const grid = W.orderWindows([box(220, 0), box(0, -20), box(110, 240), box(0, 200), box(110, 30), box(220, 210, 100, 130)], 'rows');
ok(grid.map((w) => w.minX + ':' + w.minY).join(' ') === '0:200 110:240 220:210 0:-20 110:30 220:0', 'rows grouped by half the smallest height, top row first', grid.map((w) => w.minX + ':' + w.minY).join(' '));

// ---- frames from inserts
const bd = new Doc();
bd.change('t', () => { bd.add({ type: 'insert', layer: '0', block: 'TITLE', x: 100, y: 50, sx: 2, sy: 2, rot: 0 }); bd.add({ type: 'insert', layer: '0', block: 'TITLE', x: 0, y: 0, sx: 1, sy: 1, rot: 0 }); });
bd.blocks.set('TITLE', { name: 'TITLE', base: { x: 0, y: 0 }, entities: [rect(0, 0, 40, 30, '0')] });
const bi = W.framesOfBlock(bd, 'title');
ok(bi.windows.length === 2 && bi.windows.some((w) => near(w.minX, 100) && near(w.minY, 50) && near(w.maxX, 180) && near(w.maxY, 110)), 'the extents of each insert, scaled', JSON.stringify(bi));
ok(W.framesOfBlock(bd, 'none').windows.length === 0, 'a block that is not inserted');
ok(W.frameSources(bd).blocks.join() === 'TITLE' && W.frameSources(doc).layers.join() === 'FRAME,other', 'what the pickers offer', JSON.stringify(W.frameSources(doc)));

// ---- the limit and what is saved
ok(W.MAX_WINDOWS === 200, 'the limit is the tiled plot\'s');
ok(W.cleanWindows(Array.from({ length: 250 }, (_, i) => box(i, 0))).length === 200, 'no more than 200 are kept');
ok(W.cleanWindows([box(0, 0), { minX: 1, minY: 1, maxX: 1, maxY: 2 }, { minX: 0 }, null, { minX: 0, minY: 0, maxX: Infinity, maxY: 1 }, { ...box(5, 5), extra: 'x' }]).length === 2 && W.cleanWindows('x').length === 0, 'bad entries are dropped');
ok(!('extra' in W.cleanWindows([{ ...box(5, 5), extra: 'x' }])[0]), 'only the four numbers');

// ---- pages
const style = PS.builtinTable('monochrome');
const sheets = W.windowSheets(doc, ordered, { paper: 'iso-a4', portrait: false, n: null });
ok(sheets.length === 3 && sheets.every((s) => s.scale.fits && near(s.w, 297) && near(s.h, 210)), 'a sheet per window, fitted');
// fit: 200 x 150 into 287 x 200 -> s = min(1.435, 4/3) = 4/3; centred, so the window spans x 148.5 -+ 133.33
const c = sheets[0].views[0].clip;
ok(near(c[0].x, 148.5 - 400 / 3 - 0.5) && near(c[2].x, 148.5 + 400 / 3 + 0.5) && near(c[0].y, 5) && near(c[2].y, 205), 'clipped to the window, 0.5 mm past it, never past the margin', JSON.stringify(c));
const one = Pl.modelSheet(doc, { area: ordered[0], paper: 'iso-a4', n: null });
ok(JSON.stringify(one.views[0].m) === JSON.stringify(sheets[0].views[0].m), 'placed as a single window is');
const at1 = W.windowSheets(doc, [ordered[0], box(0, 0, 400, 300)], { paper: 'iso-a4', n: 1 });
ok(at1[0].scale.fits && !at1[1].scale.fits, '1:1 on A4: the 400 x 300 window does not fit, the 200 x 150 one does');
const pages = async (n) => {
  const list = W.windowSheets(doc, Array.from({ length: n }, (_, i) => ordered[i % 3]), { paper: 'iso-a4' }).map((s) => Pl.displayList(doc, s, { style, shareBlocks: true }));
  const made = await Pl.toPdfPages(list, { title: 'Details' });
  return (Buffer.from(made.bytes).toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;
};
for (const n of [1, 3, 12]) { const got = await pages(n); ok(got === n, n + ' windows: a PDF of ' + n + ' pages', got); }

// ---- kept with the drawing
const kept = new Doc();
kept.change('t', () => kept.setMeta({ plotWindows: ordered }));
const strings = PS.payloadStrings(kept);
ok(!!strings, 'a drawing with only a window list has something to keep');
const back = PS.payloadFrom(strings.map((p) => ({ cc: p })));
ok(JSON.stringify(back.windows) === JSON.stringify(ordered), 'and reads it back', JSON.stringify(back?.windows));
const { readDxf, writeDxf } = await load('dxf.js'), { writeDxf2000 } = await load('dxf2000.js');
const { saveDwg } = await load('dwg-save.js'), { readDwg } = await load('dwg/read.js'), { importDwg } = await load('dwg-import.js');
doc.change('t', () => doc.setMeta({ plotWindows: ordered }));
const loaded = (model) => { const d = new Doc(); d.load(model); return d; };
const files = { 'DXF R12': () => loaded(readDxf(writeDxf(doc).text)), 'DXF 2000': () => { return loaded(readDxf(writeDxf2000(doc).text)); },
  'DWG 2018': () => { const b = saveDwg(doc, { version: '2018' }).bytes; return loaded(importDwg(readDwg(b), { versionTag: new TextDecoder().decode(b.subarray(0, 6)) })); } };
for (const [kind, open] of Object.entries(files)) {
  let got; try { got = open().meta.plotWindows; } catch (e) { got = e.message; }
  ok(JSON.stringify(got) === JSON.stringify(ordered), kind + ': the list is saved and opened again', JSON.stringify(got));
}
ok(!('windows' in PS.cleanPlotStyles({})) && PS.payloadStrings(new Doc()) === null, 'no list: nothing added to a drawing');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
