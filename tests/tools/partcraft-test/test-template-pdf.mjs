#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-template-pdf.mjs (MW.61): PartCraft's template at full size over several pages (dev/template-pdf.js): page counts, the
 * 100 mm ruler and the outline's 1:1 lengths read back from the PDF's own content, one page for a small part, bend lines dash-dot,
 * what a sketch and a face give. Node only, a second or two.
 *   node tools/partcraft-test/test-template-pdf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev');
const load = (f) => import(pathToFileURL(path.join(DEV, f)).href);
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra ?? ''); } };
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;

(await load('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const T = await load('template-pdf.js'), { toPdf } = await load('drawing.js'), S = await load('sketch.js');

/** The PDF's pages: [{ box (mm), lines [[x1,y1,x2,y2] mm], text }] read from the content streams. */
function read(bytes) {
  const raw = Buffer.from(bytes), str = raw.toString('latin1');
  const boxes = [...str.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [+m[1] * 25.4 / 72, +m[2] * 25.4 / 72]);
  const pages = [];
  for (const m of str.matchAll(/stream\r?\n/g)) {
    const s = m.index + m[0].length, e = raw.indexOf('endstream', s);
    let c; try { c = zlib.inflateSync(raw.subarray(s, e)).toString('latin1'); } catch { c = raw.subarray(s, e).toString('latin1'); }
    if (!/ cm\n/.test(c)) continue;
    const k = +c.match(/^([\d.]+) 0 0 [\d.]+ 0 0 cm/)[1] * 25.4 / 72;   // 1 = the content is in true millimetres
    const lines = [...c.matchAll(/^([\d.\-]+) ([\d.\-]+) m ([\d.\-]+) ([\d.\-]+) l$/gm)].map((x) => x.slice(1).map((v) => +v * k));
    pages.push({ box: boxes[pages.length], k, lines, text: [...c.matchAll(/\((.*?)\) Tj/g)].map((x) => x[1]).join(' | ') });
  }
  return pages;
}
const len = (l) => Math.hypot(l[2] - l[0], l[3] - l[1]);
const has = (page, x1, y1, x2, y2) => page.lines.some((l) => [[x1, y1, x2, y2], [x2, y2, x1, y1]].some((w) => w.every((v, i) => near(l[i], v))));   // either direction

// ---- 900 x 250 on A4 landscape, margins 10, overlap 10: by hand ceil(890/267) = 4 columns, ceil(240/180) = 2 rows
const rect = T.outlineOfLoops([[[0, 0], [900, 0], [900, 250], [0, 250]]]);
const plan = T.templatePlan(rect, { paper: 'a4' });
ok(plan.grid.cols === 4 && plan.grid.rows === 2 && plan.grid.kept.length === 8, '900 x 250: 4 x 2 = 8 pages', [plan.grid.cols, plan.grid.rows]);
const sheets = T.templateSheets(rect, plan, { name: 'Foam' });
const pages = read((await toPdf(sheets)).bytes);
ok(pages.length === 8 && pages.every((p) => near(p.box[0], 297, 0.01) && near(p.box[1], 210, 0.01) && near(p.k, 1, 1e-8)), 'the PDF has 8 A4 landscape pages, its content in true millimetres', pages.length);
const ruler = pages[0].lines.find((l) => near(l[1], 6) && near(l[3], 6) && near(len(l), 100));
ok(!!ruler && pages.slice(1).every((p) => !p.lines.some((l) => near(l[1], 6) && near(len(l), 100))), 'page 1 carries the 100 mm ruler, measured in the PDF', ruler);
ok(ruler && Array.from({ length: 11 }, (_, i) => i).every((i) => pages[0].lines.some((l) => near(l[0], ruler[0] + i * 10) && near(l[1], 6) && near(l[2], ruler[0] + i * 10))), 'with ticks every 10 mm');
// the top edge: A1 shows x 0..277 from paper x 10, at paper y 200; A4 shows 801..900
ok(has(pages[0], 10, 200, 287, 200), 'A1: the top edge 277 mm long at 1:1');
ok(has(pages[3], 109, 200, 10, 200), 'A4: the last 99 mm of the top edge (900 - 801)', pages[3].lines.filter((l) => near(l[1], 200) && near(l[3], 200)).map(len));
// row B: y 0..70 of the part stands at the top of the page, so its bottom edge is 70 below 200
ok(has(pages[4], 10, 130, 287, 130), 'B1: the bottom edge 250 mm below the top edge of row A (200 - 70)');
ok(pages.every((p, i) => p.text.includes(`page ${i + 1} of 8`)) && pages[0].text.includes('A1') && pages[7].text.includes('B4') && pages[0].text.includes('100 mm'), 'each page is named by row and column, page k of n', pages[7].text);

// ---- the same line meets at the same place on neighbouring pages
const diag = T.outlineOfLoops([[[0, 0], [900, 0], [900, 250]]]);
const dp = T.templateSheets(diag, T.templatePlan(diag, { paper: 'a4' }), { name: 'D' });
const slanted = (i) => dp[i].strokes[0].segs.find((s) => Math.abs(s[2] - s[0]) > 1 && Math.abs(s[3] - s[1]) > 1);
const yAt = (s, x) => s[1] + (s[3] - s[1]) * (x - s[0]) / (s[2] - s[0]);
const a = slanted(0), b = slanted(1);
ok(a && b && near(yAt(a, 10 + 270), yAt(b, 10 + 270 - 267), 1e-6), 'the diagonal crosses from A1 to A2 at the same height on both', [a, b]);

// ---- a part that fits one page: one page with trim box, marks, label and ruler
const small = T.outlineOfLoops([[[0, 0], [100, 0], [100, 60], [0, 60]]]);
const one = T.templatePlan(small, { paper: 'a4' });
const op = read((await toPdf(T.templateSheets(small, one, { name: 'Small' }))).bytes);
ok(op.length === 1 && has(op[0], 10, 200, 110, 200) && has(op[0], 110, 200, 110, 140), 'a 100 x 60 part: one page, at 1:1', op.length);
ok(op[0].text.includes('A1') && op[0].text.includes('page 1 of 1') && op[0].text.includes('100 mm') && op[0].lines.some((l) => near(len(l), 100) && near(l[1], 6)), 'with its label and ruler');
const crosses = op[0].lines.filter((l) => near(len(l), 7)).length;
ok(crosses === 8, 'and a registration cross at each of the four corners', crosses);

// ---- a flat pattern: arcs and holes as chords on the curve, bend lines dash-dot
const flat = { segs: [{ type: 'line', a: [0, 0], b: [100, 0] }, { type: 'circle', c: [50, 20], r: 8 }, { type: 'arc', c: [100, 10], r: 10, a0: 270, a1: 90 }], bends: [{ a: [0, 30], b: [100, 30] }] };
const fo = T.outlineOfFlat(flat);
const hole = fo.cut[1], arc = fo.cut[2];
const sag = (l, c, r) => Math.max(...l.slice(1).map((p, i) => r - Math.hypot((p[0] + l[i][0]) / 2 - c[0], (p[1] + l[i][1]) / 2 - c[1])));
ok(sag(hole, [50, 20], 8) <= T.CHORD_TOL + 1e-12 && sag(arc, [100, 10], 10) <= T.CHORD_TOL + 1e-12 && near(arc.at(-1)[1], 20, 1e-9) && near(fo.box.x1, 110, 1e-9), 'round edges stay within 0.005 mm of the curve', [sag(hole, [50, 20], 8), fo.box]);
const dashes = T.templatePlan(fo, { paper: 'a4' }).lines.bends.map(len);
ok(near(dashes[0], 8, 1e-9) && near(dashes[1], 1, 1e-9) && near(dashes[2], 8, 1e-9) && near(dashes[3], 1, 1e-9), 'a bend line is dash-dot: 8, 1, 8, 1 mm', dashes.slice(0, 4));

// ---- a sketch: what the DXF takes, without construction geometry and points
const sk = S.newSketch();
S.addRect(sk, [0, 0], [600, 100]); S.addCircle(sk, [50, 50], 20); S.addLine(sk, [-500, 50], [900, 50], { construction: true });
const so = T.outlineOfSketch(sk);
ok(so.cut.length === 5 && near(so.box.x1 - so.box.x0, 600, 1e-9) && near(so.box.y1 - so.box.y0, 100, 1e-9) && !so.bends.length, 'a sketch: four lines and a circle; construction geometry is not printed', [so.cut.length, so.box]);
const sp = T.templatePlan(so, { paper: 'a4' });
ok(sp.grid.cols === 3 && sp.grid.rows === 1, 'a 600 mm sketch outline: 3 x 1 pages (ceil(590/267) = 3)', [sp.grid.cols, sp.grid.rows]);
ok(T.templatePlan(so, { paper: 'a4', portrait: true }).grid.cols === 4, 'portrait: 4 columns (ceil(590/180) = 4)');

// ---- empty pages, too many pages, nothing to print
const ell = T.outlineOfLoops([[[0, 0], [600, 0], [600, 200], [200, 200], [200, 600], [0, 600]]]);
const el = T.templatePlan(ell, { paper: 'a4', skipEmpty: true });
ok(el.grid.count === 12 && el.grid.kept.length === 8 && T.templateSheets(ell, el, { name: 'L' }).length === 8, 'Leave out empty pages drops the empty corner', el.grid.kept.length);
ok(T.templatePlan(T.outlineOfLoops([[[0, 0], [9000, 0], [9000, 9000]]]), { paper: 'a4' }).grid.tooMany, 'over 200 pages is flagged');
let threw = ''; try { T.templatePlan(T.outlineOfSketch(S.newSketch()), {}); } catch (e) { threw = e.message; }
ok(/sketch/.test(threw), 'an empty sketch says what to select', threw);

// ---- the copy of CadCraft's grid module is in step
let sync = true; try { execFileSync(process.execPath, [path.join(REPO, 'tools/plottiles/sync.mjs'), '--check'], { stdio: 'pipe' }); } catch { sync = false; }
ok(sync, 'plot-tile-grid.js is the same as CadCraft\'s (tools/plottiles/sync.mjs --check)');

console.log(`template pdf: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
