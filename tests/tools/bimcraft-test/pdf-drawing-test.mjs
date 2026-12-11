#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** pdf-drawing-test.mjs — MW.450 lane 1 and the maths of lane 3: a vector PDF page as line work, the segment limit, the store round trip,
 *  the fit from point pairs, the misfit and the list of model lines with no drawing line. node tools/bimcraft-test/pdf-drawing-test.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = '/var/www/CADCRAFT/getcadcraft.com', APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

const D = await imp('pdf-drawing.js');
const { extractPage } = await imp('pdf-vector.js');
const pdfjs = await import(pathToFileURL(path.join(ROOT, 'tools/markupcraft-test/node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/raster/plan-vector.pdf'))), isEvalSupported: false, verbosity: 0 }).promise;
const raster = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/raster/plan-raster.pdf'))), isEvalSupported: false, verbosity: 0 }).promise;

console.log('== page to line work');
const page = await extractPage(pdfjs, await doc.getPage(1));
const d = D.drawingFromPage(page);
ok(!d.over && d.n > 100 && d.layers.length >= 1, 'page 1: ' + d.n + ' segments in ' + d.layers.length + ' layer groups');
ok(d.layers.every((l) => l.segs.length % 4 === 0 && /^#[0-9a-f]{6}$/.test(l.color) && ['fine', 'medium', 'heavy'].includes(l.pen)), 'every group has a colour and a pen class');
let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
for (const l of d.layers) for (let i = 0; i < l.segs.length; i += 2) { x0 = Math.min(x0, l.segs[i]); x1 = Math.max(x1, l.segs[i]); y0 = Math.min(y0, l.segs[i + 1]); y1 = Math.max(y1, l.segs[i + 1]); }
ok(x0 >= -1 && y0 >= -1 && x1 <= page.w + 1 && y1 <= page.h + 1, 'bounds lie inside the page (' + page.w.toFixed(0) + ' × ' + page.h.toFixed(0) + ' pt)');
// a known line: a one-shape page
const known = D.drawingFromPage({ w: 100, h: 50, shapes: [{ stroke: '#ff0000', fill: null, lw: 0.5, subs: [{ closed: false, ops: [['M', 10, 10], ['L', 90, 10]] }] }] });
ok(known.n === 1 && known.layers[0].color === '#ff0000' && known.layers[0].pen === 'medium' && known.layers[0].segs.join() === '10,10,90,10', 'a known line comes out as it went in, red, medium pen');
const arc = D.drawingFromPage({ w: 10, h: 10, shapes: [{ stroke: '#000000', fill: null, lw: 2, subs: [{ closed: false, ops: [['M', 0, 0], ['C', 0, 5, 5, 10, 10, 10]] }] }] }, { flat: 8 });
ok(arc.n === 8 && arc.layers[0].pen === 'heavy', 'a curve is flattened to 8 chords');
const lim = D.drawingFromPage(page, { maxSegs: 50 });
ok(lim.over && lim.code === 'pdfd.err.limit' && lim.layers.length === 0, 'over the segment limit: refused with a code (the app offers "as a picture")');
const rp = await extractPage(pdfjs, await raster.getPage(1));
ok(D.drawingFromPage(rp).n === 0 && rp.images >= 1, 'a scanned page has no line work (and pictures): the picture route');

console.log('== scale typed as on the page');
ok(near(D.scaleFromRatio(100), 100 * 25.4 / 72), '1:100 → mm per point');
let thrown = ''; try { D.scaleFromRatio(0); } catch (e) { thrown = e.key; }
ok(thrown === 'pdfd.err.scale', 'a zero ratio is refused');

console.log('== store round trip');
const back = D.unpackDrawing(D.packDrawing(d));
ok(back && back.n === d.n && back.layers.length === d.layers.length && back.layers[0].segs.join() === d.layers[0].segs.join(), 'pack then unpack gives the same line work');
ok(D.unpackDrawing(new TextEncoder().encode('{"v":1,"w":1,"h":1,"layers":[{"k":"a","c":"#000","p":"fine","s":[1,2,3]}]}')) === null && D.unpackDrawing(new Uint8Array([1, 2, 3])) === null, 'cut or foreign bytes read as missing');
ok(D.segmentsFlat(d, [d.layers[0].key]).length === (d.n * 4 - d.layers[0].segs.length), 'a layer switched off leaves the snap segments');

console.log('== fit from point pairs');
const mk = (s, deg, dx, dy, pts) => { const c = Math.cos(deg * Math.PI / 180) * s, sn = Math.sin(deg * Math.PI / 180) * s; return pts.map((p) => ({ from: p, to: [c * p[0] - sn * p[1] + dx, sn * p[0] + c * p[1] + dy] })); };
const f = D.fitFromPairs(mk(1.25, 3, 400, -250, [[0, 0], [6000, 0], [6000, 4000]]));
ok(f.ok && near(f.scale, 1.25, 1e-9) && near(f.turn, 3, 1e-7) && near(f.dx, 400, 1e-6) && near(f.dy, -250, 1e-6), 'known scale 1.25, turn 3°, move (400, −250) found (' + f.scale.toFixed(6) + ', ' + f.turn.toFixed(5) + '°)');
ok(f.max < 1e-6, 'the misfit left after Fit is zero (' + f.max.toExponential(1) + ' mm)');
const noisy = mk(1, 0, 0, 0, [[0, 0], [5000, 0], [5000, 5000]]); noisy[2].to[1] += 30;
const fn = D.fitFromPairs(noisy);
ok(fn.ok && fn.max > 5 && fn.max < 30 && fn.residuals.length === 3, 'a pair 30 mm off shows as misfit (worst ' + fn.max.toFixed(1) + ' mm)');
ok(D.fitFromPairs([{ from: [0, 0], to: [1, 1] }]).code === 'pdfd.err.pairs' && D.fitFromPairs([{ from: [1, 1], to: [0, 0] }, { from: [1, 1], to: [5, 5] }]).code === 'pdfd.err.same', 'one pair, or two equal points: refused with a code');

console.log('== model lines with no drawing line');
const segs = new Float64Array([0, 0, 6000, 0, 0, 4000, 6000, 4000, 0, 0, 0, 4000, 6005, 0, 6005, 4000]);
const lines = [{ a: [0, 0], b: [6000, 0] }, { a: [0, 4000], b: [6000, 4000] }, { a: [0, 0], b: [0, 4000] }, { a: [6000, 0], b: [6000, 4000] }];
ok(D.unmatched(lines, segs, 20).length === 0, 'all four lines match (one drawing line 5 mm off is within 20 mm)');
const moved = lines.map((l, i) => (i === 3 ? { a: [6200, 0], b: [6200, 4000] } : l));
const um = D.unmatched(moved, segs, 20);
ok(um.length === 1 && um[0] === 3, 'the line moved by 200 mm is the only one listed');
ok(D.unmatched([{ a: [0, 1000], b: [6000, 1000] }], segs, 20).length === 1, 'a line with no parallel drawing line is listed');

console.log('== MW.450 UI maths: y down, pixels to plan, placement after Fit, a wall matched by a face');
const dn = D.drawingFromPage({ w: 100, h: 50, shapes: [{ stroke: '#000000', fill: null, lw: 0.2, subs: [{ closed: false, ops: [['M', 10, 10], ['L', 90, 10]] }] }] }, { down: true });
ok(dn.layers[0].segs.join() === '10,40,90,40', 'down: a line 10 pt above the page bottom sits 40 pt below its top');
const P0 = { x: 1000, y: 500, mmPerPx: 2, angle: 0, w: 100, h: 50 };
const m0 = [2, 0, 0, -2, 1000 - 100, 500 + 50];   // picture.js matrix for angle 0: pixel (u, v) to plan mm
const pl = D.toPlan(new Float64Array([0, 0, 100, 50]), m0);
ok(near(pl[0], 900) && near(pl[1], 550) && near(pl[2], 1100) && near(pl[3], 450), 'pixels to plan mm through a picture matrix (corners of a 100 x 50 px picture)');
const turned = D.fitFromPairs([{ from: [0, 0], to: [100, 0] }, { from: [1000, 0], to: [100 + 1000 * Math.cos(Math.PI / 90), 1000 * Math.sin(Math.PI / 90)] }]);
const after = D.placementAfter({ ...P0 }, turned);
ok(near(after.angle, 2, 1e-6) && near(after.mmPerPx, 2, 1e-6) && after.scaled, 'placement after a fit: turned 2 degrees, scale kept');
const scaled = D.fitFromPairs([{ from: [0, 0], to: [0, 0] }, { from: [1000, 0], to: [1010, 0] }]);
ok(near(D.placementAfter(P0, scaled).mmPerPx, 2.02, 1e-6), 'a 1 % scale difference changes mmPerPx 2 → 2.02');
const wall = (x) => ({ lines: [{ a: [x, 0], b: [x, 4000] }], both: [{ a: [x - 100, 0], b: [x - 100, 4000] }, { a: [x + 100, 0], b: [x + 100, 4000] }] });
const faces = new Float64Array([-100, 0, -100, 4000, 100, 0, 100, 4000]);
ok(D.unmatchedItems([wall(0), wall(5000)], faces, 20).join() === '1', 'a wall counts as matched by its centre line or by both faces; the wall with no line near it is listed');
ok(D.unmatchedItems([wall(200)], faces, 20).join() === '0', 'a wall moved by its own thickness: one face lands on a drawing line by chance, the other does not, so it is listed');
ok(D.unmatchedItems([{ lines: [{ a: [0, 0], b: [0, 4000] }] }], faces, 20).join() === '0' && D.unmatchedItems([{ lines: [{ a: [100, 0], b: [100, 4000] }] }], faces, 20).length === 0, 'a plain line item (a grid line) is matched by any parallel line near it');
console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
