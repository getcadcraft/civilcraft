#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-htmlpage.mjs (MW.49): the drawing saved as one web page (dev/htmlpage.js, dev/htmlpage-viewer.js, plot.js toSvg byLayer).
 *   node tools/cadcraft-test/test-htmlpage.mjs
 * Node only, a second or two.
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

const { Doc } = await load('doc.js'), Pl = await load('plot.js'), H = await load('htmlpage.js'), V = await load('htmlpage-viewer.js');

const EVIL = '</script><img src=x onerror=alert(1)>';
const doc = new Doc();
doc.change('t', () => {
  doc.setMeta({ units: 'millimeters', name: 'Plan' });
  doc.addLayer({ name: 'Walls', color: 1 }); doc.addLayer({ name: 'Furniture', color: 3 }); doc.addLayer({ name: EVIL, color: 5 });
  doc.add({ type: 'line', x1: 0, y1: 0, x2: 2500, y2: 0, layer: 'Walls' });
  doc.add({ type: 'line', x1: 2500, y1: 0, x2: 2500, y2: 1500, layer: 'Walls' });
  doc.add({ type: 'circle', cx: 800, cy: 700, r: 300, layer: 'Furniture' });
  doc.add({ type: 'text', x: 100, y: 100, h: 100, rot: 0, s: 'Room <b>A</b> & "B"', ha: 'left', va: 'baseline', wf: 1, layer: 'Furniture' });
  doc.add({ type: 'line', x1: 0, y1: 1500, x2: 1000, y2: 1500, layer: EVIL });
});
const area = Pl.extentsOf(doc);
const sheet = Pl.modelSheet(doc, { area, paper: 'iso-a3', n: 50 });
const list = Pl.displayList(doc, sheet, { cloud: null });

// ---- the SVG writer: the default is untouched, byLayer groups
const plain = Pl.toSvg(list), again = Pl.toSvg(list, { byLayer: false });
ok(plain.text === again.text && !plain.text.includes('data-layer'), 'toSvg default: no layer groups, same text');
const grouped = Pl.toSvg(list, { byLayer: true });
for (const n of ['Walls', 'Furniture']) ok(grouped.text.includes(`<g data-layer="${n}">`), 'byLayer: group for ' + n);
ok(grouped.text.includes('data-layer="&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;"'), 'byLayer: hostile layer name is escaped');
ok(!grouped.text.includes('<img'), 'byLayer: no tag from a layer name');

// ---- the page
const sc = H.drawingScale(doc, sheet);
ok(Math.abs(sc.mmPerUnit - 1 / 50) < 1e-12 && sc.label === '1:50', 'scale of a model plot', JSON.stringify(sc));
const page = H.toHtmlPage(list, { name: 'C:\\Users\\bob\\Plan.dxf', date: '2026-12-04', units: 'Millimeters', mmPerUnit: sc.mmPerUnit, scale: sc.label });
const html = page.text;
ok(html.startsWith('<!DOCTYPE html>') && (html.match(/<\/html>/g) || []).length === 1, 'one document');
const head = html.slice(html.indexOf('<head>') + 6).trimStart();
ok(head.startsWith('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:">'), 'CSP tag is first in the head');
ok(!/https?:|\/\/[a-z]/i.test(html.replace(/Made with CadCraft/g, '')), 'no URL in the page', (html.match(/https?:[^"' ]*|\/\/[a-z][^"' ]*/i) || [])[0]);
ok(!/<[a-z][^>]*\s(src|href|xlink:href)=/i.test(html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, '').replace(/"[^"]*"/g, '""')), 'no tag has a src or href attribute');
ok(!html.includes('bob') && !html.includes('C:\\') && html.includes('"name":"Plan.dxf"'), 'only the file name of the drawing, no path');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
ok(scripts.length === 2, 'exactly two scripts (data, viewer)', scripts.length);
ok(!html.includes(EVIL) && !/<img/i.test(html), 'hostile layer name never appears raw');
const data = JSON.parse(scripts[0][1]);
ok(data.layers.includes(EVIL), 'JSON block keeps the layer name as text');
ok(data.layers.length === 3 && ['Walls', 'Furniture'].every((n) => data.layers.includes(n)), 'every layer listed');
ok(!/<\//.test(scripts[0][1]) && !scripts[0][1].includes('<'), 'no "<" inside the JSON block');
ok(!/<\/script/i.test(scripts[1][1]), 'viewer text cannot end its script');
ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(scripts[1][1]), 'viewer never uses innerHTML or eval');
ok(data.units === 'Millimeters' && data.scale === '1:50' && Math.abs(data.mmPerUnit - 0.02) < 1e-12, 'units and scale in the data');
ok(html.includes('&lt;b&gt;A&lt;/b&gt;'), 'text with <b> is escaped text');
ok(!/token|session|bearer/i.test(html), 'nothing of the session');
// every layer's objects sit in a group of their own
for (const n of ['Walls', 'Furniture']) ok(new RegExp(`<g data-layer="${n}">\\s*<path`).test(html) || new RegExp(`<g data-layer="${n}">[\\s\\S]*?<(path|text)`).test(html), 'group of ' + n + ' holds objects');

// ---- the snap points: ends, centre, in sheet units; the two ends of the 2500 line are 50 mm apart on the sheet
const sp = H.snapPoints(list);
ok(sp.pts.every((v) => typeof v === 'number'), 'snap points are numbers');
const P = []; for (let i = 0; i < sp.pts.length; i += 3) P.push({ x: sp.pts[i], y: sp.pts[i + 1], l: sp.layers[sp.pts[i + 2]] });
const walls = P.filter((p) => p.l === 'Walls');
ok(walls.length === 3, 'wall corner points are shared: 3 points for 2 lines', walls.length);
const yb = Math.max(...walls.map((p) => p.y)), row = walls.filter((p) => Math.abs(p.y - yb) < 1e-6);
const m = V.viewerKit().measure(row.reduce((s, p) => (p.x < s.x ? p : s)), row.reduce((s, p) => (p.x > s.x ? p : s)), sc.mmPerUnit);
ok(row.length === 2 && Math.abs(m.d - 2500) < 1e-3 && Math.abs(m.dx - 2500) < 1e-3, 'measure along the 2500 line reads 2500', JSON.stringify(m));
ok(P.some((p) => p.l === 'Furniture'), 'circle centre / quadrant points exist');
const capped = H.snapPoints(list, 2);
ok(capped.capped && capped.pts.length === 6 && capped.total > 2, 'the cap is hit and said', JSON.stringify([capped.capped, capped.total]));
const capPage = H.toHtmlPage(list, { cap: 2 });
ok(JSON.parse([...capPage.text.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)][0][1]).snapCap === true, 'the page says the cap was hit');

// ---- a layout at 1:50 reads the same distances
const doc2 = new Doc();
doc2.change('t', () => { doc2.setMeta({ units: 'millimeters' }); doc2.add({ type: 'line', x1: 0, y1: 0, x2: 2500, y2: 0 }); });
const sc2 = H.drawingScale(doc2, { views: [{ clip: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], m: [0.02, 0, 0, 0.02, 10, 10] }, { clip: null, m: [1, 0, 0, 1, 0, 0] }] });
ok(Math.abs(sc2.mmPerUnit - 0.02) < 1e-12 && sc2.label === '1:50' && !sc2.mixed, 'layout at 1:50 scale', JSON.stringify(sc2));
ok(H.drawingScale(doc2, { views: [{ clip: [{}, {}, {}], m: [0.02, 0, 0, 0.02, 0, 0] }, { clip: [{}, {}, {}], m: [0.01, 0, 0, 0.01, 0, 0] }] }).mixed, 'mixed viewport scales are flagged');

// ---- pictures are left out and counted
const fake = { ...list, views: list.views.map((v) => ({ ...v, pictures: [{ file: 'x', place: { x: 0, y: 0, w: 1, h: 1, ux: 1, uy: 0, vx: 0, vy: 1 }, layer: 'Walls' }] })) };
const pg = H.toHtmlPage(fake, {});
ok(pg.report.pictures === 1 && JSON.parse([...pg.text.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)][0][1]).leftOut.pictures === 1, 'a picture is left out and counted');
ok(!pg.text.includes('<image'), 'no image in the page');

// ---- the viewer's pure functions
const K = V.viewerKit();
const v0 = { x: 0, y: 0, w: 400, h: 300 };
const z = K.zoomAt(v0, 800, 600, 200, 100, 2, 0.01, 1e6);
const before = K.toWorld(v0, 800, 600, 200, 100), after = K.toWorld(z, 800, 600, 200, 100);
ok(Math.abs(before.x - after.x) < 1e-9 && Math.abs(before.y - after.y) < 1e-9 && Math.abs(z.w - 200) < 1e-9 && Math.abs(z.h - 150) < 1e-9, 'zoom keeps the point under the pointer');
ok(K.zoomAt(v0, 800, 600, 0, 0, 1e9, 1, 1e6).w === 1, 'zoom is limited');
const fv = K.fitView(420, 297, 1000, 500);
ok(Math.abs(fv.w / fv.h - 2) < 1e-9 && fv.w >= 420 && fv.h >= 297, 'fit shows the whole sheet');
const pv = K.panBy(v0, 800, 600, 80, 0);
ok(Math.abs(pv.x + 40) < 1e-9 && pv.w === 400, 'drag pans');
const pts = [10, 10, 0, 50, 50, 1, 12, 11, 0];
ok(K.nearestSnap(pts, [true, true], 11.9, 11, 1) === 2, 'nearest snap point');
ok(K.nearestSnap(pts, [true, true], 30, 30, 5) === -1, 'none within the radius');
ok(K.nearestSnap(pts, [false, true], 10, 10, 1) === -1, 'a layer that is off does not snap');
const d = K.measure({ x: 0, y: 100 }, { x: 50, y: 100 }, 0.02);
ok(Math.abs(d.d - 2500) < 1e-9 && Math.abs(d.dx - 2500) < 1e-9 && d.dy === 0, 'distance in drawing units');
ok(Math.abs(K.measure({ x: 0, y: 10 }, { x: 0, y: 0 }, 1).dy - 10) < 1e-12, 'dy is up, as in the drawing');
ok(K.fmtNum(2500.00001) === '2500' && K.fmtNum(-0.00001) === '0' && K.fmtNum(12.34567) === '12.3457', 'numbers read cleanly');

if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, html);
console.log(`htmlpage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
