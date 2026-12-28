#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
// gpu-with: public_html/assets/apps/modelcraft/dev docs/results/0.16
/**
 * browser-view-lines-mw975.mjs: line drawings with section fills (0.16) at /lab/modelcraft. The sample house with a section box through
 * it, front view at 1:50 (0.16 MW.1815: also the line that says how long a view took, the 100,000-face model and Stop on the 500,000-face one): the dialog's pens, then SVG, PDF and DXF saved; the PDF measured (page size, the cut walls filled and as wide
 * as the model at 1:50); the DXF opened at /lab/cadcraft with its layers; a pen kept with the model and undone.
 *   tools/gpu-remote/run.sh --session mw975 --lab -- tools/modelcraft-test/browser-view-lines-mw975.mjs [ip=<server>] [spki=<hash>] [only=large]
 * (CC_LAB_COOKIE_FIXED = an own test account's session, so other runs do not sign this one out)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { SIZES, benchModel, benchViews } from './view-lines-models.mjs';

const MC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js');
const BENCH = path.join(MC, '../../../../../docs/results/0.16/view-lines.json');

const OUT = path.join(process.cwd(), 'tmp/shots/mw975');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
// ip=<server>: a workstation may resolve the public name to another server than the one that holds this lab
const ip = (process.argv.find((x) => x.startsWith('ip=')) || '').slice(3);
const spki = (process.argv.find((x) => x.startsWith('spki=')) || '').slice(5);   // that server's own certificate
const browser = await launch({ webgl: true, args: [...(ip ? [`--host-resolver-rules=MAP getcadcraft.com ${ip}`] : []), ...(spki ? [`--ignore-certificate-errors-spki-list=${spki}`] : [])] });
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

  const openDialog = async () => {
    await page.click('.mc-tools [data-export-menu] > summary');
    await page.click('.mc-tools [data-export="view-svg"]');
    await page.waitForSelector('dialog[data-dialog="view-svg"][open]', { timeout: 30000 });
  };
  if (!process.argv.includes('only=large')) {   // the sample house, a section box through it, a parallel front view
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
  const tookLine = await page.textContent('[data-vs="took"]');   // 0.16 MW.1815
  ok(/^Made in \d+\.\d+ s: [\d,]+ faces, [\d,]+ lines$/.test(tookLine) && await page.isVisible('[data-vs="took"]'), 'the line under the buttons gives time, faces and lines', tookLine);
  await shot('2-took');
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
  await cc.close();
  }
  // ---- 0.16 MW.1815: large models ----
  await page.bringToFront();
  if (await page.$('dialog[data-dialog="view-svg"]')) await page.click('dialog[data-dialog="view-svg"] [data-key="cancel"]');
  let downloads = 0; page.on('download', () => { downloads++; });
  const openModel = async (size) => {
    const m = benchModel(M, P, SIZES[size]), file = path.join(OUT, `view-lines-${size}.modelcraft`);
    fs.writeFileSync(file, JSON.stringify(m.toJSON()));
    const cam = benchViews(m).iso;
    const t0 = Date.now();
    await ev(async ({ j, cam }) => {
      const mc = window.modelcraft;
      mc.model.load(j); mc.afterHistory(); mc.host.setSel([]);
      mc.cam.persp = false; mc.cam.target = cam.target.slice(); mc.cam.eye = cam.eye.slice(); mc.cam.fov = cam.fov; mc.host.changed(); mc.view.invalidate();
    }, { j: JSON.parse(fs.readFileSync(file, 'utf8')), cam });
    await frame();
    console.log(`  ${size} model opened in ${Date.now() - t0} ms (${(fs.statSync(file).size / 1e6).toFixed(1)} MB)`);
  };
  /** Press "Save the SVG" with hidden edges dashed, noting the progress line's texts and the longest time the page was held. */
  const start = async () => {
    await openDialog();
    await page.fill('#mc-vs-scale', '100');
    await page.selectOption('#mc-vs-hidden', 'dashed');
    await ev(() => {
      window.__vs = { texts: new Set(), gap: 0, last: performance.now() };
      const el = document.querySelector('[data-vs="took"]');
      const beat = () => { const w = window.__vs, now = performance.now(); w.gap = Math.max(w.gap, now - w.last); w.last = now; if (el.textContent) w.texts.add(el.textContent); if (el.isConnected) setTimeout(beat, 10); };
      beat();
    });
    await page.click('[data-vs="save"]');
  };
  const closeDialog = async () => { await page.click('dialog[data-dialog="view-svg"] [data-key="cancel"]'); await page.waitForSelector('dialog[data-dialog="view-svg"]', { state: 'detached' }); };

  await openModel('medium');
  await start();
  for (let i = 0; ; i++) {
    const now = await ev(() => ({ line: document.querySelector('[data-vs="took"]')?.textContent, status: document.querySelector('[data-vs="status"]')?.textContent, hidden: document.visibilityState, gap: window.__vs.gap }));
    if (/^Made in/.test(now.line)) break;
    if (i % 5 === 0) console.log('  ' + i * 2 + ' s: ' + JSON.stringify(now) + ' ' + errors.slice(0, 2).join(' | '));
    if (i > 75) throw new Error('the 100,000-face view did not finish: ' + JSON.stringify(now));
    await page.waitForTimeout(2000);
  }
  const med = await ev(() => ({ line: document.querySelector('[data-vs="took"]').textContent, ms: Number(document.querySelector('dialog[data-dialog="view-svg"]').dataset.vsMs), texts: [...window.__vs.texts], gap: window.__vs.gap }));
  await shot('5-medium');
  console.log('  100,000 faces: ' + med.line + ' | ' + med.texts.slice(0, -1).join(' / ') + ' | longest hold ' + med.gap.toFixed(0) + ' ms');
  ok(med.texts.some((x) => /^(Gathering|Joining|Working out|Tracing|Writing).*… \d+ %$/.test(x)), '100,000 faces: a progress line names the step', med.texts.length + ' texts');
  if (fs.existsSync(BENCH)) {
    const b = JSON.parse(fs.readFileSync(BENCH, 'utf8')).rows.find((r) => r.key === 'medium iso dashed');
    ok(med.ms < b.ms * 2 && med.ms > b.ms / 2, '100,000 faces: the time shown agrees with the benchmark within a factor of two', `${med.ms} ms shown, ${Math.round(b.ms)} ms benchmark`);
  } else ok(false, 'no benchmark file', BENCH);
  await closeDialog();

  await openModel('large');
  let saved = 0, stopped = 0;
  for (const wait of [300, 1500, 2800]) {
    const before = downloads;
    await start();
    await page.waitForTimeout(wait);
    const mid = await ev(() => ({ line: document.querySelector('[data-vs="took"]').textContent, stop: document.querySelector('dialog[data-dialog="view-svg"] [data-key="cancel"]').textContent }));
    if (/^Made in/.test(mid.line)) { console.log(`  500,000 faces: already finished after ${wait} ms (${mid.line})`); await closeDialog(); continue; }
    await ev(() => {   // in the page: from the press to the buttons being free again
      const stop = document.querySelector('dialog[data-dialog="view-svg"] [data-key="cancel"]'), save = document.querySelector('[data-vs="save"]');
      stop.addEventListener('pointerdown', (e) => { window.__vs.pressed = e.timeStamp; }, { capture: true, once: true });
      new MutationObserver((l, o) => { if (!save.disabled) { window.__vs.free = performance.now(); o.disconnect(); } }).observe(save, { attributes: true });
    });
    const t0 = Date.now();
    await page.click('dialog[data-dialog="view-svg"] [data-key="cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-vs="save"]').disabled, null, { timeout: 60000, polling: 20 });
    const ms = Date.now() - t0;
    const after = await ev(() => ({ status: document.querySelector('[data-vs="status"]').textContent, gap: window.__vs.gap, inPage: Math.round(window.__vs.free - window.__vs.pressed) }));
    await shot('6-stopped-' + wait);
    await page.waitForTimeout(1500);
    stopped++; saved += downloads - before;
    ok(mid.stop === 'Stop' && ms < 1000, `500,000 faces: Stop after ${wait / 1000} s frees the window in under a second`, `${ms} ms with the click, ${after.inPage} ms in the page from press to free; was "${mid.line}"; now "${after.status}"; longest hold ${after.gap.toFixed(0)} ms`);
    await closeDialog();
  }
  ok(stopped >= 2 && saved === 0, '500,000 faces: nothing is saved after Stop', `${stopped} stopped, ${saved} files`);
  ok(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + e.message);
  console.log(errors.slice(0, 5).join('\n'));
} finally {
  await browser.close();
}
console.log(`mw975: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
