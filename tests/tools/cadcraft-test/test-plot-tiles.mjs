#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plot-tiles.mjs (MW.61): plot at full size over several pages (dev/plot-tiles.js).
 *   node tools/cadcraft-test/test-plot-tiles.mjs      Node only, a second or two.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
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

const { Doc } = await load('doc.js'), Pl = await load('plot.js'), T = await load('plot-tiles.js');
Pl.setPdfFont(async () => new Uint8Array(fs.readFileSync(path.join(ROOT, 'public_html/assets/vendor/liberation-sans/current/LiberationSans-Regular.ttf'))));

// ---- the grid: a table of sizes (A4 landscape 297 x 210, margins 10 -> printable 277 x 190, overlap 10 -> step 267 x 180)
const A4 = T.paperBox('iso-a4');
ok(A4.pw === 277 && A4.ph === 190, 'A4 landscape less 10 mm margins is 277 x 190');
const table = [[900, 250, 4, 2], [277, 190, 1, 1], [100, 100, 1, 1], [278, 190, 2, 1], [287, 200, 2, 2], [544, 190, 2, 1], [545, 190, 3, 1], [1000, 1000, 4, 6]];
for (const [w, h, c, r] of table) { const g = T.tileGrid({ w, h }, A4); ok(g.cols === c && g.rows === r && g.pages.length === c * r, `${w} x ${h}: ${c} x ${r} pages`, `${g.cols} x ${g.rows}`); }
// by hand: 1000 wide: ceil((1000-10)/267) = ceil(3.708) = 4; 1000 high: ceil((1000-10)/180) = ceil(5.5) = 6
const g = T.tileGrid({ w: 900, h: 250 }, A4);
ok(g.pages.map((p) => p.label).join() === 'A1,A2,A3,A4,B1,B2,B3,B4', 'labels: row letter, column number, A on top', g.pages.map((p) => p.label).join());
const a1 = g.pages[0].box, a2 = g.pages[1].box;
ok(near(a1.x1 - a2.x0, 10) && near(a1.x1 - a1.x0, 277) && near(a1.y1, 250) && near(a1.y1 - a1.y0, 190), 'neighbours overlap by 10 mm; a box is the printable area, top row from the top', JSON.stringify([a1, a2]));
ok(near(g.pages[3].box.x1, 900) && near(g.pages[4].box.y0, 0), 'the last column and row stop at the area edge');
ok(T.tileGrid({ w: 900, h: 250 }, A4, { overlap: 0 }).cols === 4 && T.tileGrid({ w: 900, h: 250 }, A4, { overlap: 40 }).cols === 4 && T.tileGrid({ w: 900, h: 250 }, A4, { overlap: 100 }).cols === 5, 'the overlap changes the count (100 is held to half the page: 95, step 182, ceil(805/182) = 5)', '');
ok(T.rowLetter(0) === 'A' && T.rowLetter(25) === 'Z' && T.rowLetter(26) === 'AA' && T.rowLetter(27) === 'AB', 'row letters go on past Z');
const big = T.tileGrid({ w: 1e6, h: 1e6 }, A4);
ok(big.tooMany && big.count > 200 && !big.pages.length, 'a huge area: the count, no page list, too many');
ok(T.tileGrid({ w: 5000, h: 1000 }, A4).tooMany === false && T.tileGrid({ w: 6000, h: 3000 }, A4).tooMany === true, '200 pages is the limit');
ok(T.tileGrid({ w: 600, h: 300 }, A4, { items: [{ x1: 0, y1: 0, x2: 100, y2: 50 }] }).pages.filter((p) => p.empty).length === 5, 'empty pages are flagged (3 x 2 pages, the item is in B1 only)');

// ---- a drawing: 900 x 250 rectangle with a diagonal, millimetres
const rect = new Doc();
rect.change('t', () => {
  rect.setMeta({ units: 'millimeters', name: 'Foam' });
  for (const [x1, y1, x2, y2] of [[0, 0, 900, 0], [900, 0, 900, 250], [900, 250, 0, 250], [0, 250, 0, 0], [0, 0, 900, 250]]) rect.add({ type: 'line', layer: '0', x1, y1, x2, y2 });
});
const area = Pl.extentsOf(rect);
ok(area.maxX === 900 && area.maxY === 250, 'extents of the rectangle');
const opts = { area, paper: 'iso-a4', n: 1, overlap: 10 };
const tl = T.tileLists(rect, opts);
ok(tl.lists.length === 8 && tl.names.join() === 'A1,A2,A3,A4,B1,B2,B3,B4', 'tileLists: 8 pages named by their labels', tl.lists.length);
const diag = (i) => { const v = tl.lists[i].views[0]; const s = v.strokes.flatMap((x) => x.prims).filter((q) => Math.abs(q.y2 - q.y1) > 1e-6 && Math.abs(q.x2 - q.x1) > 1e-6); return s; };
const d1 = diag(0)[0], d2 = diag(1)[0];
// where the diagonal (y = x * 250/900) is at the shared model x on both pages: page A1 shows x 0..277 from x=10 on paper, A2 shows 267..544
const yAt = (q, x) => q.y1 + (q.y2 - q.y1) * (x - q.x1) / (q.x2 - q.x1);
const xm = 270;   // inside the overlap (267..277)
ok(near(yAt(d1, 10 + xm), yAt(d2, 10 + xm - 267)), 'the diagonal crosses from A1 to A2 at the same height on both', JSON.stringify([yAt(d1, 10 + xm), yAt(d2, 3 + 10)]));
// the marks: the same crossing prints on both neighbours (model x 267 and 277, y 250 and 60)
const markOf = (i) => tl.lists[i].views.at(-1);
const circles = (i) => markOf(i).strokes.find((s) => s.lw === 0.2).prims.filter((q) => q.k === 'A' && q.a0 === 0);
const c1 = circles(0), c2 = circles(1);
// page A1: top-left anchored; paper y of model y = (210 - 10) - (250 - y)
const has = (cs, x, y, ox = 0) => cs.some((q) => near(q.cx, 10 + x - ox) && near(q.cy, 200 - (250 - y)));
ok(has(c1, 267, 250) && has(c1, 0, 250) && has(c1, 277, 250) && has(c1, 277, 60), 'A1: marks at its corners and at its neighbour\'s trim lines inside the overlap', c1.map((q) => [q.cx, q.cy].join(':')).join(' '));
ok(has(c2, 267, 250, 267) && has(c2, 277, 250, 267) && has(c2, 544, 250, 267), 'A2: the same crossings carry the same marks', '');
ok(markOf(0).texts.some((t) => /A1/.test(t.e.s) && /page 1 of 8/.test(t.e.s)) && markOf(5).texts.some((t) => /B2/.test(t.e.s) && /page 6 of 8/.test(t.e.s)), 'label and "page k of n"');
const ruler = markOf(0).strokes.find((s) => s.lw === 0.25).prims;
ok(near(ruler[0].x2 - ruler[0].x1, 100) && ruler.length === 12 && markOf(1).strokes.every((s) => s.lw !== 0.25), 'the ruler on page 1 only: 100 mm with 11 ticks 10 mm apart');
ok(markOf(0).fills.length === 1 && markOf(1).fills.length === 0, 'the map is on page 1');

// ---- the PDF: pages, bookmarks, and the content measured
const pdf = await Pl.toPdfPages(tl.lists, { title: 'Foam', names: tl.names });
ok(pdf.report.pages === 8, 'the PDF has 8 pages', pdf.report.pages);
const raw = Buffer.from(pdf.bytes);
const streams = [];
for (const m of raw.toString('latin1').matchAll(/stream\r?\n/g)) {
  const s = m.index + m[0].length, e = raw.indexOf('endstream', s);
  try { streams.push(zlib.inflateSync(raw.subarray(s, e)).toString('latin1')); } catch { /* a font or a map */ }
}
const pages = streams.filter((s) => /0\.2834/.test(s) || / cm\n/.test(s));
ok(pages.length === 8, 'eight page contents read back', pages.length);
const p1 = pages[0];
const nums = (s) => s.trim().split(/\s+/).map(Number);
const lines = [...p1.matchAll(/^([\d.\-]+) ([\d.\-]+) m\n([\d.\-]+) ([\d.\-]+) l$/gm)].map((m) => nums(m.slice(1).join(' ')));
const ruler100 = lines.find((l) => near(l[1], l[3]) && near(l[2] - l[0], 100, 1e-3));
ok(!!ruler100, 'page 1 content: a 100 mm line (the ruler) in paper millimetres', lines.length);

// ---- With Tile off nothing changes: the same plot gives the same bytes
const fit = Pl.displayList(rect, Pl.modelSheet(rect, { area, paper: 'iso-a3', n: null }));
const b1 = (await Pl.toPdf(fit)).bytes, b2 = (await Pl.toPdf(Pl.displayList(rect, Pl.modelSheet(rect, { area, paper: 'iso-a3', n: null })))).bytes;
ok(Buffer.compare(Buffer.from(b1), Buffer.from(b2)) === 0 && b1.length > 500, 'an untiled plot twice: byte-identical (plot.js is untouched by tiling)');

// ---- an L-shaped drawing: the empty corner page is left out
const el = new Doc();
el.change('t', () => {
  el.setMeta({ units: 'millimeters', name: 'L' });
  const pts = [[0, 0], [600, 0], [600, 200], [200, 200], [200, 600], [0, 600]];
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; el.add({ type: 'line', layer: '0', x1: p[0], y1: p[1], x2: q[0], y2: q[1] }); });
});
const aL = Pl.extentsOf(el);
const keepAll = T.tilePlan(el, { area: aL, paper: 'iso-a4', n: 1, overlap: 10 });
const keepSome = T.tilePlan(el, { area: aL, paper: 'iso-a4', n: 1, overlap: 10, skipEmpty: true });
const emptyOnes = keepAll.grid.pages.filter((p) => p.empty).map((p) => p.label);
ok(keepAll.grid.cols === 3 && keepAll.grid.rows === 4 && keepAll.grid.kept.length === 12, 'the L: 3 x 4 pages with every page kept', JSON.stringify([keepAll.grid.cols, keepAll.grid.rows]));
ok(emptyOnes.join() === 'A2,A3,B2,B3' && keepSome.grid.kept.length === 12 - emptyOnes.length && !keepSome.grid.kept.some((p) => p.label === 'A3'), 'Leave out empty pages: the empty corner is missing', emptyOnes.join());
const mk = T.tileLists(el, { area: aL, paper: 'iso-a4', n: 1, overlap: 10, skipEmpty: true });
ok(mk.lists.length === keepSome.grid.kept.length && markOfL(mk, 0).strokes.some((s) => s.prims.length > 20), 'the first page carries the map with hatching');
function markOfL(r, i) { return r.lists[i].views.at(-1); }

// ---- scale 1:2 halves the grid; a scale 1:1000 gives one page; too many pages is refused with the number
const half = T.tilePlan(rect, { area, paper: 'iso-a4', n: 2 });
ok(half.grid.cols === 2 && half.grid.rows === 1, '1:2 halves the grid: 2 x 1', JSON.stringify([half.grid.cols, half.grid.rows]));
const tiny = T.tilePlan(rect, { area, paper: 'iso-a4', n: 1000 });
ok(tiny.grid.kept.length === 1 && T.tileLists(rect, { area, paper: 'iso-a4', n: 1000 }).lists.length === 1, 'a small result is one page, still with its marks');
const huge = T.tileLists(rect, { area, paper: 'iso-a4', n: 0.05 });
ok(huge.plan.grid.tooMany && huge.plan.grid.count > 200 && huge.lists.length === 0, 'over 200 pages: refused, with the count', huge.plan.grid.count);

// ---- plot style and font on every page
const colourDoc = new Doc();
colourDoc.change('t', () => { colourDoc.setMeta({ units: 'millimeters' }); colourDoc.add({ type: 'line', layer: '0', color: '#ff0000', x1: 0, y1: 0, x2: 500, y2: 100 }); colourDoc.add({ type: 'text', layer: '0', x: 10, y: 10, h: 10, rot: 0, ha: 'left', va: 'baseline', wf: 1, s: 'Łazienka' }); });
const cm = T.tileLists(colourDoc, { area: Pl.extentsOf(colourDoc), paper: 'iso-a4', n: 1 }, { mono: true });
ok(cm.lists.length === 2 && cm.lists.every((l) => l.views[0].strokes.every((s) => s.color === '#000000')), 'black and white: every page plots black');
const cc = T.tileLists(colourDoc, { area: Pl.extentsOf(colourDoc), paper: 'iso-a4', n: 1 }, { mono: false });
ok(cc.lists.every((l) => l.views[0].strokes.some((s) => s.color !== '#000000')), 'colour plot style: the line keeps its colour on both pages');
const fp = await Pl.toPdfPages(cm.lists, { names: cm.names });
ok(/Liberation|F2/.test(Buffer.from(fp.bytes).toString('latin1')) && fp.report.pages === 2, 'the embedded font is in the file for the Polish text', fp.report.font);

console.log(`plot tiles: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
