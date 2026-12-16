#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cloud-crop-sheets.mjs — 0.15 MW.627 (rest) in /lab/bimcraft: (1) two scans with the SAME file name keep their own boxes (a stable scan id in the file), (2) the plan slice of the
 * open scan is drawn on the plan sheet and in the PDF, cut by the box, (3) a saved 3D view placed on a sheet is drawn with the box it kept.
 *   tools/gpu-remote/run.sh --session mw627s --lab --with fixtures/f01 -- tools/bimcraft-test/browser-cloud-crop-sheets.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw627s');
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw627s-'));
fs.mkdirSync(path.join(TMP, 'a')); fs.mkdirSync(path.join(TMP, 'b'));
const room = (file, W, D, s) => {   // a room W x D x 2.7 m (floor and four walls), points every s metres
  const L = [], put = (x, y, z) => L.push(x.toFixed(3) + ' ' + y.toFixed(3) + ' ' + z.toFixed(3) + ' 190 190 190');
  for (let z = 0; z <= 2.7; z += s) { for (let x = 0; x <= W; x += s) { put(x, 0, z); put(x, D, z); } for (let y = 0; y <= D; y += s) { put(0, y, z); put(W, y, z); } }
  for (let x = 0; x <= W; x += s * 1.5) for (let y = 0; y <= D; y += s * 1.5) put(x, y, 0);
  fs.writeFileSync(file, L.join('\n') + '\n');
};
const SCAN_A = path.join(TMP, 'a/room.xyz'), SCAN_B = path.join(TMP, 'b/room.xyz');
room(SCAN_A, 8, 5, 0.08);
room(SCAN_B, 6, 4, 0.1);   // another scan, the same file name
const IFC = path.join(REPO, 'fixtures/f01/house.ifc');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.cloudcrop'); localStorage.removeItem('cadcraft.cloudturn'); } catch { /* */ } });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
  console.log(await machine(page));
  await page.setInputFiles('[data-file]', IFC);
  await page.waitForTimeout(6000);
  await page.waitForFunction(() => { const c = document.querySelector('[data-canvas]'); return c && c.viewer && !c.viewer.box.isEmpty(); }, null, { timeout: 120000 });
  await page.evaluate(() => { if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm', text: '' }); });
  const st = () => page.evaluate(() => window.bimcraftCloud.state());
  const openScan = async (f) => { await page.setInputFiles('[data-cloud-input]', f); await page.waitForFunction((n) => window.bimcraftCloud?.state?.()?.kept > 0 && window.bimcraftCloud.state().read > 0, null, { timeout: 120000 }); await page.waitForTimeout(1200); };
  const rows = () => page.evaluate(async () => { const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const ed = window.bimcraftLive.editor, w = new ModelWriter(ed.W, ed.api, ed.mid), pj = w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName ? w.api.GetTypeCodeFromName('IFCPROJECT') : 0); return Object.keys(w.readPset(pj.get(0), 'CadCraft_CloudCrop') || {}); });
  const size = async () => (await st()).crop?.size?.[0] ?? null;
  const setWidth = async (v) => { await page.evaluate((x) => { const i = document.querySelector('[data-crop-size-x]'); i.value = x; i.dispatchEvent(new Event('change', { bubbles: true })); }, v); await page.waitForTimeout(700); };
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso'));

  console.log('== 1. two scans with the same file name');
  await openScan(SCAN_A);
  await page.click('[data-cloudbar] [data-crop-toggle]'); await page.waitForTimeout(800);
  await setWidth('3 m');
  ok(Math.abs(await size() - 3) < 1e-6, 'scan A (room.xyz, 8 x 5 m): box 3 m wide');
  await openScan(SCAN_B);
  const bBox = (await st()).crop;
  ok(!bBox || !bBox.on, 'scan B (another file, the same name room.xyz): it does NOT take A\'s box', bBox);
  await page.click('[data-cloudbar] [data-crop-toggle]'); await page.waitForTimeout(800);
  await setWidth('2 m');
  ok(Math.abs(await size() - 2) < 1e-6, 'scan B: box 2 m wide');
  await openScan(SCAN_A);
  ok(Math.abs(await size() - 3) < 1e-6, 'scan A again: its own 3 m box is back', await size());
  await openScan(SCAN_B);
  ok(Math.abs(await size() - 2) < 1e-6, 'scan B again: its own 2 m box', await size());
  const names = await rows();
  console.log('   rows: ' + JSON.stringify(names));
  ok(names.filter((n) => /^Crop: room#[0-9a-f]{8}$/.test(n)).length === 2, 'the file holds two rows, one for each scan id', names);
  await openScan(SCAN_A);

  console.log('== 2. the plan slice on the plan sheet and in the PDF');
  await page.evaluate(() => document.querySelector('[data-model-layout="split"]')?.click()); await page.waitForTimeout(1500);
  await page.evaluate(() => { const b = document.querySelector('[data-scan-slice]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await page.waitForTimeout(1200);
  // the box round the whole scan, so the slice has dots on the ground floor plan
  await setWidth('9 m');   // wider than the 8 m scan: the box holds all of it
  const sheetRun = async (tag) => {
    await page.click('[data-res-sheetsopen]', { force: true }).catch(() => page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click()));
    await page.waitForSelector('[data-res-shlist] button', { timeout: 180000 });
    await page.waitForTimeout(800);
    const res = await page.evaluate(async () => {
      const dlg = document.querySelector('[data-res-sheets-dlg]'), btn = dlg.querySelector('[data-res-shlist] button'); btn.click();
      await new Promise((r) => setTimeout(r, 900));
      const svg = dlg.querySelector('[data-res-shview] svg');
      const n = svg ? svg.querySelectorAll('polyline, line, path').length : -1;
      return { name: btn.textContent, n, width03: svg ? [...svg.querySelectorAll('polyline, line, path')].filter((e) => Math.abs(parseFloat(e.getAttribute('stroke-width') || '0') - 0.3) < 0.01).length : -1 };
    });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-res-shpdf]').click())]);
    const f = path.join(TMP, tag + '.pdf'); await dl.saveAs(f);
    res.pdf = fs.statSync(f).size;
    await shot('sheet-' + tag);
    await page.evaluate(() => document.querySelector('[data-res-shclose]')?.click()); await page.waitForTimeout(500);
    return res;
  };
  const full = await sheetRun('whole');
  console.log('   box round the scan: ' + JSON.stringify(full));
  await setWidth('1 m');
  const narrow = await sheetRun('narrow');
  console.log('   1 m box: ' + JSON.stringify(narrow));
  ok(full.width03 > 20, 'the plan sheet has the slice as dots (' + full.width03 + ' marks)', full);
  ok(narrow.width03 < full.width03 && narrow.pdf < full.pdf, 'a 1 m box leaves fewer dots on the sheet (' + narrow.width03 + ' against ' + full.width03 + ') and a smaller PDF (' + narrow.pdf + ' against ' + full.pdf + ' bytes)', [narrow, full]);

  console.log('== 3. a saved 3D view on a sheet is drawn with its own box');
  await setWidth('9 m');
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso')); await page.waitForTimeout(500);
  await page.click('[data-saved-views]'); await page.waitForTimeout(500);
  await page.fill('[data-view-name]', 'wide'); await page.click('[data-view-save]'); await page.waitForTimeout(600);
  await setWidth('1 m');
  await page.fill('[data-view-name]', 'narrow'); await page.click('[data-view-save]'); await page.waitForTimeout(600);
  const before = await st();
  const px = await page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/sheet-3d.js'), V = await import('/assets/apps/bimcraft/dev/views-bim.js');
    const cv = [...document.querySelectorAll('canvas')].find((c) => c.viewer), ed = window.bimcraftLive.editor;
    const list = S.views3dSheet({ viewer: cv.viewer, views: V.readViews(ed.api, ed.mid).views, C: cv.frameC(), crop: window.bimcraftCloudPreview });
    const dark = async (v) => { const p = v.picture(180, 120); if (!p) return -1; const img = new Image(); img.src = p.href; await img.decode(); const c = document.createElement('canvas'); c.width = p.w; c.height = p.h; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, p.w, p.h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) n++; return n; };
    const out = {}; for (const v of list) out[v.ref] = await dark(v);
    return out;
  });
  const after = await st();
  console.log('   non-white pixels per view: ' + JSON.stringify(px));
  ok(px.wide > 0 && px.narrow > 0 && px.narrow < px.wide, 'the view that kept a 1 m box draws fewer points than the one that kept the whole scan', px);
  ok(JSON.stringify(after.crop) === JSON.stringify(before.crop), 'the working box is as it was after the pictures were drawn', [before.crop, after.crop]);
  await shot('view-after');
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (problems.length) { console.log('  page problems:'); for (const p of [...new Set(problems)].slice(0, 8)) console.log('    ' + p); }
ok(problems.length === 0, 'no page errors');
console.log(`browser-cloud-crop-sheets: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
