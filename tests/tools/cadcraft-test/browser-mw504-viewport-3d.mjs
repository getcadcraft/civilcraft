#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw504-viewport-3d.mjs — 0.14 MW.504 in the real page (/lab/cadcraft): a sheet viewport shows the 3D solids.
 *
 *   tools/gpu-remote/run.sh --session mw504 --lab -- tools/cadcraft-test/browser-mw504-viewport-3d.mjs        (the workstation; or here:)
 *   node tools/cadcraft-test/browser-mw504-viewport-3d.mjs [--shots <dir>]
 *
 * Steps (the brief's acceptance 1 to 6): a box with a hole and a cylinder as 3D solids and a sheet with a viewport at 1:10; View = Front
 * in Properties → hidden lines, a box edge measures its length / 10 on paper; a second viewport, VP3D → isometric corner, shaded with
 * edges (pixels on screen); a taller box shows in both; plot to PDF (lines as vectors, one picture, inside the viewport, at scale);
 * DWG saved and read again, the views and styles are kept, a plan viewport is as before.
 */
import fs from 'node:fs';
import { launch, labCookie, BASE, machine, remote } from '../gpu-remote/browser.mjs';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : (remote ? 'tmp' : null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const T = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); } catch {} });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.doc, null, { timeout: 60000 });
console.log('machine:', await machine(page).catch(() => 'unknown'));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/mw504-${name}.png` }); };
/** Import one of the app's own modules from the URL the page loaded it from (so it is the same instance, with the same kept pictures). */
await page.evaluate(async () => {
  const urls = performance.getEntriesByType('resource').map((r) => r.name);
  const base = urls.find((u) => /\/doc\.js(\?|$)/.test(u));
  if (!base) throw new Error('doc.js not among ' + urls.filter((u) => /\.js/.test(u)).slice(0, 5).join(' '));
  const dir = base.replace(/doc\.js.*$/, ''), q = (base.match(/\?.*$/) || [''])[0];
  window.__imp = (f) => import(dir + f + q);
});
const A = (f) => `window.__imp(${JSON.stringify(f)})`;

// ---- 1. solids and a sheet at 1:10
const made = await page.evaluate(async () => {
  const M = await window.__imp('m3d/model.js'), MV = await window.__imp('makeviewport.js');
  const doc = window.cadcraft.doc, m3 = doc.model3d;
  m3.change('Test solids', (m) => {
    M.addPolygon(m.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 0.8, 0.5));
    M.pushPull(m.root, [...m.root.faces.keys()][0], 0.4);
    M.addPolygon(m.root, M.rectPts([0.3, 0.15, 0.4], [1, 0, 0], [0, 1, 0], 0.2, 0.2));   // the hole: its square on the top, pushed through
    const inner = [...m.root.faces.entries()].find(([, f]) => f.loops.length === 1 && f.loops[0].length === 4 && f.loops[0].every((v) => Math.abs(m.root.verts.get(v)[2] - 0.4) < 1e-9) && f.loops[0].every((v) => m.root.verts.get(v)[0] > 0.29 && m.root.verts.get(v)[0] < 0.51));
    if (inner) M.pushPull(m.root, inner[0], -0.4);
    window.__hole = !!inner;
    const pts = []; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; pts.push([1.2 + 0.15 * Math.cos(a), 0.25 + 0.15 * Math.sin(a), 0]); }
    M.addPolygon(m.root, pts);
    const cyl = [...m.root.faces.entries()].find(([, f]) => f.loops[0].length === 24);
    if (cyl) M.pushPull(m.root, cyl[0], 0.3);
  });
  const r = MV.makeViewport(doc, { win: { minX: 0, minY: 0, maxX: 1500, maxY: 600 }, sheet: null, n: 10 });
  doc.setSpace(r.layout);
  const lay = doc.layout;
  return { hole: window.__hole, ok: r.ok, n: r.n, faces: m3.root.faces.size, empty: m3.empty, sheet: lay?.name, vps: lay ? [...lay.entities.values()].filter((e) => e.type === 'viewport').map((e) => ({ id: e.id, s: e.s, w: e.w, h: e.h })) : [] };
});
ok(made.hole, 'the box has its hole (its square on the top was found and pushed through)');
ok(made.ok && made.n === 10 && !made.empty && made.faces > 10, 'solids made, sheet made at 1:10', JSON.stringify(made));
const vp1 = made.vps.find((v) => Math.abs(v.s - 0.1) < 1e-9 && v.w < 400);
ok(!!vp1, 'a viewport at 1:10 (s = 0.1 paper mm per drawing mm)', JSON.stringify(made.vps));
await page.evaluate((id) => { const d = window.cadcraft.doc, e = d.get(id); d.change('Aim', () => d.update(id, { ...e, cx: 650, cy: 250, cz: 200 })); }, vp1.id);
await page.evaluate(() => window.cadcraft.view.fit?.()); await T(500);
await shot('1-plan');

// ---- 2. View = Front in Properties; hidden lines; measure a box edge
await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), vp1.id); await T(600);
const rowsNow = () => page.evaluate(() => [...document.querySelectorAll('.pg-row')].map((x) => x.getAttribute('data-pg-id')));
let rows = await rowsNow();
if (!rows.some((r) => /view3d/.test(r))) {   // the section that holds it is folded: open the folded ones
  await page.evaluate(() => { for (const h of document.querySelectorAll('.pg-sec-head, .pg-head, [class*=pg-sec] [class*=head], [aria-expanded="false"]')) h.click?.(); }); await T(600); rows = await rowsNow();
}
ok(rows.some((r) => /view3d/.test(r)), 'Properties has a View row for a viewport', JSON.stringify(rows));
const sel = page.locator('.pg-row[data-pg-id*="view3d"] select').first();
await sel.selectOption({ label: 'Front' }); await T(800);
const front = await page.evaluate(async (id) => {
  const D = await window.__imp('viewport3d-draw.js'), doc = window.cadcraft.doc, vp = doc.get(id);
  const L = D.viewLines(doc.model3d, vp, doc.model3d.k, {});
  const horiz = L.visible.filter((l) => Math.abs(l[1] - l[3]) < 1e-6).map((l) => Math.abs(l[0] - l[2]));
  const xs = L.visible.flatMap((l) => [l[0], l[2]]), ys = L.visible.flatMap((l) => [l[1], l[3]]);
  return { view: vp.view, style: vp.style || 'hidden', n: L.visible.length, hidden: L.hidden.length, horiz: horiz.map((x) => Math.round(x * 1e4) / 1e4), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}, vp1.id);
ok(front.view === 'front' && front.n > 4, 'the viewport is Front, hidden line, with lines', JSON.stringify(front));
ok(front.horiz.some((x) => Math.abs(x - 80) < 1e-3), 'a box edge of 800 mm measures 80 mm on paper (1:10)', JSON.stringify(front.horiz));
ok(Math.abs(front.h - 40) < 1e-3, 'the box is 400 mm tall = 40 mm on paper', String(front.h));
await shot('2-front');
const ink = async (name) => page.evaluate(async () => {   // dark pixels inside the first viewport on screen
  const v = window.cadcraft.view, doc = window.cadcraft.doc, vps = [...doc.layout.entities.values()].filter((e) => e.type === 'viewport');
  return vps.length;
});

// ---- 3. a second viewport, VP3D: iso corner, shaded with edges
const vp2id = await page.evaluate(async (a) => {
  const doc = window.cadcraft.doc, lay = doc.layout, src = doc.get(a);
  doc.change('Add viewport', () => { doc.add({ ...src, id: undefined, x: src.x + src.w * 0.0, y: src.y - src.h * 1.2, cx: 650, cy: 250, cz: 200, view: undefined, style: undefined }); });
  const all = [...lay.entities.values()].filter((e) => e.type === 'viewport');
  return all[all.length - 1].id;
}, vp1.id);
await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), vp2id); await T(300);
await page.evaluate(() => { window.cadcraft.engine.text('VP3D'); }); await T(300);
await page.evaluate(() => { window.cadcraft.engine.text('SE'); }); await T(300);
await page.evaluate(() => { window.cadcraft.engine.text('E'); }); await T(1200);
const vp2 = await page.evaluate((id) => { const e = window.cadcraft.doc.get(id); return { view: e.view, style: e.style, x: e.x, y: e.y, w: e.w, h: e.h }; }, vp2id);
ok(vp2.view === 'iso-se' && vp2.style === 'shaded-edges', 'VP3D set an isometric corner, shaded with edges', JSON.stringify(vp2));
await page.evaluate(() => window.cadcraft.view.fit?.()); await T(1200);
await shot('3-iso');
await page.evaluate((v) => { const w = window.cadcraft.view, c = w.toScreen(v.x, v.y); w.zoomAt(c.x, c.y, 3.2); }, vp2); await T(1500);
await shot('3b-iso-zoomed');
await page.evaluate(() => window.cadcraft.view.fit?.()); await T(800);
const px = await page.evaluate((v) => {   // the shaded picture is on the canvas: count non-paper, non-line pixels (greys of the shading) inside the viewport
  const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const a = window.cadcraft.view.toScreen(v.x - v.w / 2, v.y + v.h / 2), b = window.cadcraft.view.toScreen(v.x + v.w / 2, v.y - v.h / 2), d = cv.width / cv.getBoundingClientRect().width;
  const g = cv.getContext('2d'); if (!g) return { err: 'webgl canvas' };
  const x0 = Math.round(a.x * d), y0 = Math.round(a.y * d), w = Math.round((b.x - a.x) * d), h = Math.round((b.y - a.y) * d);
  const data = g.getImageData(x0, y0, w, h).data; let shaded = 0, n = w * h;
  for (let i = 0; i < data.length; i += 4) { const r = data[i], gg = data[i + 1], bb = data[i + 2]; if (r > 60 && r < 215 && Math.abs(r - gg) < 25 && bb - r > 4 && bb - r < 40) shaded++; }
  return { shaded, n, frac: shaded / n };
}, vp2);
ok(px.shaded > 200, 'the isometric viewport shows a shaded picture on screen', JSON.stringify(px));

// ---- 4. a taller box on the model; both viewports follow
const before = await page.evaluate(async (ids) => {
  const D = await window.__imp('viewport3d-draw.js'), doc = window.cadcraft.doc;
  const hOf = (id) => { const L = D.viewLines(doc.model3d, doc.get(id), doc.model3d.k, {}); const ys = L.visible.flatMap((l) => [l[1], l[3]]); return Math.max(...ys) - Math.min(...ys); };
  return ids.map(hOf);
}, [vp1.id, vp2id]);
await page.evaluate(async () => {
  const M = await window.__imp('m3d/model.js'), doc = window.cadcraft.doc;
  doc.setSpace(null);
  doc.model3d.change('Taller', (m) => { const top = [...m.root.faces.entries()].filter(([, f]) => { const n = M.faceNormal(m.root, f); return n[2] > 0.9 && f.loops[0].every((v) => Math.abs(m.root.verts.get(v)[2] - 0.4) < 1e-9) && f.loops.length === 2; })[0]; if (top) M.pushPull(m.root, top[0], 0.2); });
  doc.setSpace(doc.layouts[doc.layouts.length - 1]);
}); await T(1200);
const after = await page.evaluate(async (ids) => {
  const D = await window.__imp('viewport3d-draw.js'), doc = window.cadcraft.doc;
  const hOf = (id) => { const L = D.viewLines(doc.model3d, doc.get(id), doc.model3d.k, {}); const ys = L.visible.flatMap((l) => [l[1], l[3]]); return Math.max(...ys) - Math.min(...ys); };
  return ids.map(hOf);
}, [vp1.id, vp2id]);
ok(after[0] > before[0] + 15 && after[1] > before[1] + 5, 'both viewports show the taller box', JSON.stringify({ before, after }));
await shot('4-taller');

// ---- 5. plot to PDF
const pdf = await page.evaluate(async (ids) => {
  const PL = await window.__imp('plot.js'), doc = window.cadcraft.doc, lay = doc.layout;
  const sheet = PL.layoutSheet(doc, lay), list = PL.displayList(doc, sheet), res = await PL.toPdf(list);
    const pics = list.views.flatMap((v) => v.pictures || []).map((p) => ({ w: p.place.w, h: p.place.h, x: p.place.x, y: p.place.y, file: p.file, px: list.pictureFiles?.get(p.file)?.raster?.w }));
  const txt = new TextDecoder('latin1').decode(res.bytes);
  const vps = ids.map((id) => doc.get(id)).map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h }));
  const strokesIn = (box) => list.views.flatMap((v) => v.strokes.flatMap((s) => s.prims || [])).filter((q) => q && q.k === 'L' && q.x1 >= box.x - box.w / 2 - 1e-6 && q.x1 <= box.x + box.w / 2 + 1e-6 && q.y1 >= box.y - box.h / 2 - 1e-6 && q.y1 <= box.y + box.h / 2 + 1e-6).length;
  return { size: res.bytes.length, report: { pictures: res.report.pictures, picturesDropped: res.report.picturesDropped }, images: (txt.match(/\/Subtype\s*\/Image/g) || []).length, pics, vps, linesVp1: strokesIn(vps[0]), linesVp2: strokesIn(vps[1]), unit: lay.paper.unit };
}, [vp1.id, vp2id]);
ok(pdf.size > 2000 && pdf.report.pictures === 1 && pdf.images >= 1 && !pdf.report.picturesDropped, 'the PDF has one picture (the shaded viewport)', JSON.stringify({ size: pdf.size, report: pdf.report, images: pdf.images }));
ok(pdf.linesVp1 >= 8, 'the front viewport is vector lines in the PDF list', String(pdf.linesVp1));
ok(pdf.pics.length === 1 && Math.abs(pdf.pics[0].w - pdf.vps[1].w) < 1e-6 && Math.abs(pdf.pics[0].px - Math.min(4096, Math.ceil(pdf.vps[1].w / 25.4 * 300))) <= 1, 'the picture is the viewport\'s size at 300 dpi', JSON.stringify(pdf.pics));
ok(pdf.linesVp2 >= 8, 'the shaded-with-edges viewport also has its edges as lines', String(pdf.linesVp2));

// ---- 5b. leftovers: flat objects at their elevation, a frozen layer, the 3D tab's view, SVG and PNG carry the picture
const left = await page.evaluate(async ([id1, id2]) => {
  const PL = await window.__imp('plot.js'), doc = window.cadcraft.doc, lay = doc.layout, host = window.cadcraft.host;
  const out = {};
  const nLines = (frozen) => { const sheet = PL.layoutSheet(doc, lay), list = PL.displayList(doc, sheet); return list.views.flatMap((v) => v.strokes.flatMap((s) => s.prims || [])).length; };
  const base = nLines();
  const space = doc.layout; doc.setSpace(null);
  doc.change('flat', () => { doc.add({ type: 'line', layer: 'FLATTEST', x1: 100, y1: 100, x2: 1300, y2: 100, z: 300 }); doc.add({ type: 'circle', layer: 'FLATTEST', cx: 650, cy: 300, r: 80 }); });
  doc.setSpace(space);
  const withFlat = nLines(); out.base = base; out.withFlat = withFlat;
  const e1 = doc.get(id1); doc.change('freeze', () => doc.update(id1, { ...e1, frz: ['FLATTEST'] }));
  out.frozenFlat = nLines();
  const e1b = doc.get(id1); doc.change('freeze3d', () => doc.update(id1, { ...e1b, frz: ['FLATTEST', 'CC-3D'] }));
  out.frozenSolids = nLines();
  const e1c = doc.get(id1); doc.change('thaw', () => doc.update(id1, { ...e1c, frz: [] }));
  // the 3D tab's view
  host.setSelection(new Set([id2])); await new Promise((r) => setTimeout(r, 300));
  host.ws3d = { cam: { axes: () => ({ x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }) } };
  window.cadcraft.engine?.run?.('VP3DTAB'); await new Promise((r) => setTimeout(r, 500));
  out.tabView = doc.get(id2)?.view; delete host.ws3d;
  const e2 = doc.get(id2); doc.change('restore', () => doc.update(id2, { ...e2, view: 'iso-se', style: 'shaded-edges' }));
  const list = PL.displayList(doc, PL.layoutSheet(doc, doc.layout));
  const svg = PL.toSvg(list); out.svgImage = /data:image\/png;base64/.test(svg.text);
  try { const png = await PL.toPngBlob(list, { dpi: 72 }); out.png = png && png.blob ? png.blob.size : 0; } catch (err) { out.png = 'error: ' + err.message; }
  return out;
}, [vp1.id, vp2id]);
ok(left.withFlat > left.base, 'flat objects show in the 3D viewport (more lines on the sheet)', JSON.stringify(left));
ok(left.frozenFlat < left.withFlat, 'a layer frozen in one viewport hides its flat objects there', JSON.stringify(left));
ok(left.frozenSolids < left.frozenFlat, 'CC-3D frozen in the viewport hides the solids too', JSON.stringify(left));
ok(left.tabView === 'right', 'Use the 3D tab\'s view sets the viewport to the tab\'s direction', String(left.tabView));
ok(left.svgImage, 'SVG carries the shaded picture');
ok(typeof left.png === 'number' && left.png > 1000, 'PNG plot is made with the shaded picture', String(left.png));
// on screen: the button is in Properties of a viewport
await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), vp1.id); await T(600);
ok(await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /3D tab/i.test(b.textContent || ''))), 'the button "Use the 3D tab\'s view" is in Properties');
await shot('5b-flat');

// ---- 6. DWG: save, read again
const dwg = await page.evaluate(async (ids) => {
  const [{ saveDwg }, { readDwg }, { importDwg }] = await Promise.all([window.__imp('dwg-save.js'), window.__imp('dwg/read.js'), window.__imp('dwg-import.js')]);
  const doc = window.cadcraft.doc;
  const r = saveDwg(doc, {}), bytes = r.bytes || r;
  const back = importDwg(readDwg(bytes));
  const vps = back.layouts.flatMap((l) => [...l.entities.values()]).filter((e) => e.type === 'viewport' && e.s > 0).map((e) => ({ view: e.view || 'plan', style: e.style || null, cz: e.cz || 0, s: Math.round(e.s * 1e6) / 1e6 }));
  return { n: bytes.length, vps };
}, [vp1.id, vp2id]);
ok(dwg.vps.some((v) => v.view === 'front' && v.style === null) && dwg.vps.some((v) => v.view === 'iso-se' && v.style === 'shaded-edges'), 'DWG: the views and styles are kept', JSON.stringify(dwg));
ok(dwg.vps.every((v) => Math.abs(v.s - 0.1) < 1e-6), 'DWG: the scale is kept', JSON.stringify(dwg.vps));
ok(dwg.vps.filter((v) => v.view !== 'plan').every((v) => v.cz === 200), 'DWG: the height of the view target is kept', JSON.stringify(dwg.vps));
// a plan viewport is as before
const plan = await page.evaluate(async () => {
  const MV = await window.__imp('makeviewport.js'), D2 = await window.__imp('dxf2000.js'), doc = window.cadcraft.doc;
  doc.setSpace(null);
  const r = MV.makeViewport(doc, { win: { minX: 0, minY: 0, maxX: 1500, maxY: 600 }, sheet: null, n: 10 });
  doc.setSpace(r.layout);
  const vp = [...doc.layout.entities.values()].find((e) => e.type === 'viewport' && e.s > 0 && e.w < 400);
  const o = D2.writeDxf2000(doc), t = typeof o === 'string' ? o : o.text;
  return { view: vp?.view || null, style: vp?.style || null, ok: r.ok };
});
ok(plan.ok && !plan.view && !plan.style, 'a new viewport is a plan viewport as before (no view, no style)', JSON.stringify(plan));

console.log('problems:', problems.length ? problems.slice(0, 5) : 'none');
ok(!problems.some((p) => !/favicon|manifest|Failed to load resource: the server responded with a status of 40[34]/.test(p)), 'no console errors');
console.log(`\nbrowser-mw504-viewport-3d: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
