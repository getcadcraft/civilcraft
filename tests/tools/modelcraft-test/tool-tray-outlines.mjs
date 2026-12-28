#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** tool-tray-outlines.mjs — the outline tracer, the straightened photo and SVG loops (0.16 MW.1532). node tools/modelcraft-test/tool-tray-outlines.mjs */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { photo, TOOLS, CORNERS, PAGE } from './tool-tray-photo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
const O = await imp('tool-tray-outlines.js'), P = await imp('photosketch/photosketch.js'), R = await import(pathToFileURL(path.join(ROOT, 'lib/raster/index.js')));
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };

// the tracer: pixel squares
const bm = { w: 40, h: 30, data: new Uint8Array(1200) };
const fill = (x0, y0, x1, y1, v = 1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) bm.data[y * 40 + x] = v; };
fill(2, 2, 14, 12); fill(5, 5, 11, 9, 0); fill(7, 6, 9, 8);          // a ring with a dot inside
fill(20, 2, 24, 6); fill(24, 6, 28, 10);                              // two squares touching at a corner
fill(36, 20, 40, 30); fill(1, 20, 3, 22);                             // a piece on the edge, and a small one
const found = R.outlines(bm, { minArea: 10 });
ok(found.length === 3, '3 pieces (ring with its dot, the diagonal pair, the edge piece): ' + found.length);
const ring = found.find((f) => f.box[0] === 2);
ok(ring && ring.points.length === 4 && ring.points.every(([x, y]) => (x === 2 || x === 14) && (y === 2 || y === 12)), 'the ring gives its outer rectangle only');
ok(found.find((f) => f.box[0] === 20)?.points.length >= 7, 'squares touching at a corner are one outline');
ok(found.find((f) => f.box[0] === 36)?.edge === true && !ring.edge, 'a piece on the border is marked');

// simplified outward only
const disc = { w: 200, h: 200, data: new Uint8Array(40000) };
for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (Math.hypot(x + 0.5 - 100, y + 0.5 - 100) <= 70 || (x > 100 && x < 190 && Math.abs(y - 100) < 6 + (x % 7 === 0))) disc.data[y * 200 + x] = 1;
const inside = (p, Q) => { let c = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i][1] > p[1]) !== (Q[j][1] > p[1]) && p[0] < (Q[j][0] - Q[i][0]) * (p[1] - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) c = !c; return c; };
const raw = R.outlines(disc, {})[0], thin = R.outlines(disc, { tol: 2 })[0];
let outside = 0;
for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (disc.data[y * 200 + x] && !inside([x + 0.5, y + 0.5], thin.points)) outside++;
ok(thin.points.length < raw.points.length / 4, 'fewer points ' + raw.points.length + ' -> ' + thin.points.length);
ok(outside === 0, 'no ink pixel outside the simplified outline: ' + outside);
const area = (Q) => Math.abs(Q.reduce((a, p, i) => a + p[0] * Q[(i + 1) % Q.length][1] - Q[(i + 1) % Q.length][0] * p[1], 0) / 2);
ok(area(thin.points) >= disc.data.reduce((a, v) => a + v, 0) && area(thin.points) < 1.06 * area(raw.points), 'area not smaller, not much bigger');

// the made-up photo
const img = photo(P);
const c = O.paperCorners(img);
ok(c.found, 'the sheet is found');
ok(c.found && c.corners.every((q, i) => Math.hypot(q.x - CORNERS[i].x, q.y - CORNERS[i].y) < 2.5), 'corners within 2.5 px: ' + JSON.stringify(c.corners?.map((q) => [Math.round(q.x), Math.round(q.y)])));
const judge = (corners, label) => {
  const sheet = O.straighten(img, corners, PAGE);
  const list = O.sheetOutlines(sheet, {});
  ok(list.length === 3, label + ': three outlines, got ' + list.length);
  for (const t of TOOLS) {
    const it = list.find((l) => Math.hypot(l.x - t.at[0], l.y - t.at[1]) < 4);
    if (!it) { ok(false, label + ': no outline at ' + t.name); continue; }
    const xs = it.pts.map((p) => p[0]), ys = it.pts.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    ok(Math.abs(w - t.w) <= 0.5 && Math.abs(h - t.h) <= 0.5 && w >= t.w - 0.15 && h >= t.h - 0.15, label + ': ' + t.name + ' ' + w.toFixed(2) + ' x ' + h.toFixed(2) + ' for ' + t.w + ' x ' + t.h);
    ok(!it.cut, label + ': ' + t.name + ' is not marked cut off');
  }
};
judge(c.corners, 'found sheet');
judge(O.orderCorners([CORNERS[2], CORNERS[0], CORNERS[3], CORNERS[1]]), 'clicked corners');
ok(O.paperCorners({ w: 300, h: 300, channels: 1, data: new Uint8Array(90000).fill(40) }).found === false, 'a dark picture has no sheet');

// a tool over the paper's edge is marked as cut off; a threshold shift redoes the tracing
const over = { w: 900, h: 1200, channels: 1, data: new Uint8Array(900 * 1200).fill(110) };
const paint = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) over.data[y * 900 + x] = v; };
paint(100, 100, 737, 1001, 240); paint(100, 400, 300, 460, 30); paint(400, 700, 500, 800, 30); paint(400, 200, 500, 300, 190);
const sh = O.straighten(over, [{ x: 100, y: 100 }, { x: 737, y: 100 }, { x: 737, y: 1001 }, { x: 100, y: 1001 }], PAGE);
const l1 = O.sheetOutlines(sh, {});
ok(l1.length === 2 && l1.filter((i) => i.cut).length === 1, 'the piece touching the paper edge is marked: ' + l1.map((i) => i.cut));
ok(O.sheetOutlines(sh, { shift: 80 }).length === 3, 'the slider picks up the pale piece: ' + O.sheetOutlines(sh, { shift: 80 }).length);
const lt = O.straighten(over, [{ x: 100, y: 100 }, { x: 737, y: 100 }, { x: 737, y: 1001 }, { x: 100, y: 1001 }], { w: 420, h: 594 });
const big = O.sheetOutlines(lt, {}).find((i) => !i.cut);
ok(Math.abs(Math.max(...big.pts.map((p) => p[0])) - Math.min(...big.pts.map((p) => p[0])) - 100 * 420 / 637) < 0.6, 'a typed paper size gives the scale');

// drawings
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="100mm" viewBox="0 0 200 100"><rect x="10" y="10" width="80" height="20"/><path d="M 120 20 L 170 20 L 170 60 Z"/><path d="M 10 60 L 40 80 L 60 70"/></svg>';
const s = O.svgOutlines(svg);
ok(s.unit === 'file' && s.loops.length === 2 && s.open.length === 1, 'two loops, one open path: ' + s.loops.length + '/' + s.open.length);
const rw = s.loops.map((l) => Math.max(...l.pts.map((p) => p[0])) - Math.min(...l.pts.map((p) => p[0]))).sort((a, b) => b - a);
ok(Math.abs(rw[0] - 80) < 0.01 && Math.abs(rw[1] - 50) < 0.01, 'sizes in the file\'s millimetres ' + rw);
const lines = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><line x1="0" y1="0" x2="30" y2="0"/><line x1="30" y1="30" x2="30" y2="0"/><line x1="30" y1="30" x2="0" y2="30"/><line x1="0" y1="30" x2="0" y2="0"/></svg>';
const s2 = O.svgOutlines(lines, { unitMm: 1 });
ok(s2.unit === 'px' && s2.loops.length === 1 && !s2.open.length && Math.abs(Math.max(...s2.loops[0].pts.map((p) => p[0])) - 15) < 0.01, 'four separate lines make one outline, no units: one unit = 1 mm');
ok(Math.abs(Math.max(...O.svgOutlines(lines, { unitMm: 25.4 }).loops[0].pts.map((p) => p[0])) - 381) < 0.1, 'units as inches');
console.log('tool-tray-outlines: ' + (n - bad) + ' ok, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
