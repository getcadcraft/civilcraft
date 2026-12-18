#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-view-lines-mw975.mjs: line drawings with section fills (0.16) at /lab/modelcraft. The sample house with a section box through
 * it, front view at 1:50: the dialog's pens, then SVG, PDF and DXF saved; the PDF measured (page size, the cut walls filled and as wide
 * as the model at 1:50); the DXF opened at /lab/cadcraft with its layers; a pen kept with the model and undone.
 *   tools/gpu-remote/run.sh --session mw975 --lab -- tools/modelcraft-test/browser-view-lines-mw975.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw975');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const watch = (page) => {
    const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
    page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
  };
  const page = await ctx.newPage(); watch(page);
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });

  // the sample house, a section box through it, a parallel front view
  const bb = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js';
    const j = await (await fetch(url.replace(/model\.js.*$/, 'samples/modelcraft-house.modelcraft'))).json();
    const mc = window.modelcraft;
    mc.model.load(j);
    const b = mc.model.bbox();
    mc.model.setSectionBox({ on: true, turn: 0, min: [b.min[0] - 1, 2.0, b.min[2] - 1], max: [b.max[0] + 1, b.max[1] + 1, b.max[2] + 1] });
    mc.afterHistory(); mc.host.setSel([]);
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    mc.cam.persp = false; mc.cam.target = [cx, 2, cz]; mc.cam.eye = [cx, -40, cz]; mc.cam.fov = 35; mc.host.changed(); mc.view.invalidate();
    return b;
  });
  await frame(); await shot('0-view');
  const openDialog = async () => {
    await page.click('.mc-tools [data-export-menu] > summary');
    await page.click('.mc-tools [data-export="view-svg"]');
    await page.waitForSelector('dialog[data-dialog="view-svg"][open]', { timeout: 30000 });
  };
  const save = async (btn) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(`[data-vs="${btn}"]`)]);
    const f = path.join(OUT, d.suggestedFilename());
    await d.saveAs(f);
    await page.waitForSelector('dialog[data-vs-done]', { timeout: 30000 });
    return { file: f, bytes: fs.readFileSync(f), status: await page.textContent('[data-vs="status"]') };
  };
  await openDialog();
  await page.fill('#mc-vs-scale', '50');
  ok(await page.$('[data-vs="cut"]') !== null, 'the dialog says the view is cut');
  ok(await ev(() => ['cut', 'outline', 'crease', 'hidden'].every((k) => document.querySelector('#mc-vs-style-' + k) && document.querySelector('#mc-vs-color-' + k))), 'a pen row for each kind of line');
  await shot('1-dialog');
  const fits = await ev(() => { const d = document.querySelector('dialog[data-dialog="view-svg"]'), r = d.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: r.width, vw: innerWidth, vh: innerHeight, sw: d.scrollWidth }; });
  ok(fits.top >= 0 && fits.bottom <= fits.vh && fits.sw <= fits.w + 2, 'the dialog fits the window with no sideways scroll', JSON.stringify(fits));

  const svg = await save('save'), text = svg.bytes.toString('utf8');
  const layers = [...text.matchAll(/<g id="([a-z-]+)"[^>]*inkscape:groupmode="layer"/g)].map((a) => a[1]);
  ok(layers.includes('fill') && layers.includes('cut') && layers.includes('faces'), 'SVG: fill and cut layers', layers.join());
  const vp = await ctx.newPage();
  await vp.setContent('<body style="margin:0;background:#fff">' + text.replace(/^<\?xml[^>]*>/, '')); await vp.screenshot({ path: path.join(OUT, '2-svg.png') }); await vp.close();

  const pdf = await save('save-pdf'), ps = pdf.bytes.toString('latin1');
  const mb = ps.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/), pageMm = [mb[1] * 25.4 / 72, mb[2] * 25.4 / 72];
  console.log('  PDF page ' + pageMm.map((v) => v.toFixed(2)).join(' x ') + ' mm; ' + pdf.status);
  ok(!ps.includes('/Image') && ps.includes('scale 1 : 50'), 'PDF: vectors only, captioned 1 : 50');
  // the cut fills: the paths painted in the plain cut fill color (107 112 120)
  const fillRg = [107, 112, 120].map((v) => String(Math.round(v / 255 * 1000) / 1000)).join(' ');
  const widths = ps.split(fillRg + ' rg ').slice(1).map((chunk) => { const xs = [...chunk.slice(0, chunk.indexOf('B*')).matchAll(/([\d.]+) ([\d.]+) [ml]\b/g)].map((a) => Number(a[1]) * 25.4 / 72); return Math.max(...xs) - Math.min(...xs); });
  const wallW = await ev(() => { const m = window.modelcraft.model; const i = [...m.root.insts.values()].find((x) => m.def(x.def).name === 'Walls'); const b = m.bbox(m.def(i.def), i.m); return b.max[0] - b.min[0]; });
  ok(widths.length >= 2, 'PDF: cut solids are filled', widths.map((w) => w.toFixed(2)).join(', ') + ' mm wide');
  ok(widths.some((w) => Math.abs(w - wallW * 20) < 0.05), 'PDF: the cut wall measures 1 : 50 on the page', 'wall ' + wallW + ' m = ' + (wallW * 20).toFixed(2) + ' mm');
  const lw = [...ps.matchAll(/q [\d. ]+ RG ([\d.]+) w/g)].map((a) => Number(a[1]) * 25.4 / 72);
  ok(Math.max(...lw) > 0.95 && Math.min(...lw) < 0.3, 'PDF: heavy cut lines and thin edges', lw.map((v) => v.toFixed(2)).join(', ') + ' mm');

  // a pen changed: kept with the model, one Undo step
  await page.fill('#mc-vs-w-cut', '0.9');
  const dxf = await save('save-dxf'), ds = dxf.bytes.toString('latin1');
  ok(['OUTLINE', 'CREASE', 'HIDDEN', 'CUT', 'FILL'].every((l) => ds.includes('\r\n2\r\n' + l + '\r\n70')), 'DXF: the five layers');
  ok(await ev(() => window.modelcraft.model.drawingPens.cut.w === 0.9 && window.modelcraft.model.toJSON().drawingPens?.cut.w === 0.9), 'the pen is kept with the model');
  await page.click('dialog[data-dialog="view-svg"] [data-key="cancel"]');
  await page.waitForSelector('dialog[data-dialog="view-svg"]', { state: 'detached' });
  ok(await ev(() => { const m = window.modelcraft.model; m.undo(); const v = m.drawingPens.cut.w; const boxed = !!m.activeBox(); return v === 1 && boxed; }), 'one Undo step takes the pen back');

  // section hatch by material, drawn as lines
  await ev(() => { const mc = window.modelcraft; mc.model.change('hatch', (m) => { m.sectionHatch = { mode: 'one', one: { kind: 'diagonal', color: null, scale: 2 }, table: {} }; }, []); mc.afterHistory(); });
  await openDialog();
  await page.fill('#mc-vs-scale', '50');
  const h = await save('save');
  ok(/data-hatch="diagonal"/.test(h.bytes.toString('utf8')), 'a hatched cut is written as lines');
  const vp2 = await ctx.newPage();
  await vp2.setContent('<body style="margin:0;background:#fff">' + h.bytes.toString('utf8').replace(/^<\?xml[^>]*>/, '')); await vp2.screenshot({ path: path.join(OUT, '3-hatched.png') }); await vp2.close();

  // the DXF in CadCraft
  const cc = await ctx.newPage(); watch(cc);
  await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await cc.waitForFunction(() => window.cadcraft?.doc && document.querySelector('[data-file]'), null, { timeout: 90000 });
  await cc.setInputFiles('[data-file]', dxf.file);
  await cc.waitForFunction((n) => window.cadcraft.doc.meta.source === n && window.cadcraft.doc.model.size > 0, path.basename(dxf.file), { timeout: 60000 });
  await cc.waitForTimeout(800);
  const got = await cc.evaluate(() => {
    const d = window.cadcraft.doc, by = {};
    for (const e of d.model.values()) by[e.layer + ' ' + e.type] = (by[e.layer + ' ' + e.type] || 0) + 1;
    const xs = [...d.model.values()].filter((e) => e.layer === 'CUT').flatMap((e) => [e.x1 ?? e.a?.x ?? e.a?.[0], e.x2 ?? e.b?.x ?? e.b?.[0]]).filter(Number.isFinite);
    return { layers: [...d.layers.values()].map((l) => [l.name, l.linetype, l.lineweight ?? l.lw]), by, cutW: xs.length ? Math.max(...xs) - Math.min(...xs) : null };
  });
  console.log('  CadCraft: ' + JSON.stringify(got));
  const names = got.layers.map((l) => l[0]);
  ok(['OUTLINE', 'CREASE', 'HIDDEN', 'CUT', 'FILL'].every((n) => names.includes(n)), 'CadCraft: the DXF opens with outline, crease, hidden, cut and fill layers', names.join());
  ok(Object.keys(got.by).some((k) => k.startsWith('CUT ')) && Object.keys(got.by).some((k) => k.startsWith('FILL ')), 'CadCraft: cut lines and fill are there', JSON.stringify(got.by));
  await cc.keyboard.press('Escape');
  await cc.evaluate(() => window.cadcraft.host.zoomExtents?.());
  await cc.waitForTimeout(800);
  await cc.screenshot({ path: path.join(OUT, '4-cadcraft.png') });
  ok(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + e.message);
  console.log(errors.slice(0, 5).join('\n'));
} finally {
  await browser.close();
}
console.log(`mw975: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
