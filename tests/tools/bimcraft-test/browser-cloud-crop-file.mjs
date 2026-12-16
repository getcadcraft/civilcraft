#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cloud-crop-file.mjs — 0.15 MW.627 in /lab/bimcraft: the crop box of a point cloud is kept in the project file (not in the browser), the main Undo moves it, the plan slice is cut by it,
 * and a fresh browser profile that opens the saved file and the same scan gets the box.
 *   node tools/bimcraft-test/browser-cloud-crop-file.mjs                      (VPS: SwiftShader, slow)
 *   tools/gpu-remote/run.sh --session mw627 --lab --with fixtures/f01 -- tools/bimcraft-test/browser-cloud-crop-file.mjs
 * The scan is made here: a room of 8 × 5 × 2.7 m (floor and four walls, Z up, metres) in the model's own coordinates.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw627');
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw627-'));
const SCAN = path.join(TMP, 'room.xyz');
{
  const L = [], s = 0.08, put = (x, y, z) => L.push(x.toFixed(3) + ' ' + y.toFixed(3) + ' ' + z.toFixed(3) + ' 190 190 190');
  for (let z = 0; z <= 2.7; z += s) { for (let x = 0; x <= 8; x += s) { put(x, 0, z); put(x, 5, z); } for (let y = 0; y <= 5; y += s) { put(0, y, z); put(8, y, z); } }
  for (let x = 0; x <= 8; x += s * 1.5) for (let y = 0; y <= 5; y += s * 1.5) put(x, y, 0);
  fs.writeFileSync(SCAN, L.join('\n') + '\n');
}
/** An independent check of the box (the app's own is cloud-crop.js, tested in Node): is this model point kept? */
const keeps = (c, p) => {
  if (!c.on) return true;
  const a = -c.angle * Math.PI / 180, dx = p[0] - c.center[0], dy = p[1] - c.center[1], dz = p[2] - c.center[2];
  const lx = Math.cos(a) * dx - Math.sin(a) * dy, ly = Math.sin(a) * dx + Math.cos(a) * dy;
  const inside = Math.abs(lx) <= c.size[0] / 2 && Math.abs(ly) <= c.size[1] / 2 && Math.abs(dz) <= c.size[2] / 2;
  return c.hideInside ? !inside : inside;
};
const IFC = path.join(REPO, 'fixtures/f01/house.ifc');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitStatus = (re, ms = 20000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: ms });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.cloudcrop'); localStorage.removeItem('cadcraft.cloudturn'); } catch { /* */ } });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
  console.log(await machine(page));
  await page.setInputFiles('[data-file]', IFC);
  await page.waitForTimeout(6000);
  console.log('  info status: ' + (await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '(none)')).slice(0, 200) + ' | ifc exists: ' + fs.existsSync(IFC));
  await shot('00-opened');
  await page.waitForFunction(() => { const c = document.querySelector('[data-canvas]'); return c && c.viewer && !c.viewer.box.isEmpty(); }, null, { timeout: 120000 });
  await page.evaluate(() => { if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm', text: '' }); });
  await page.setInputFiles('[data-cloud-input]', SCAN);
  await page.waitForFunction(() => window.bimcraftCloud?.state?.()?.kept > 0, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => window.bimcraftCloud.state());
  /** The drawn cloud points the pointer can find on a grid of the view (what Measure snaps to), in viewer space. */
  const hits = () => page.evaluate(() => {
    const c = document.querySelector('[data-canvas]'), r = c.getBoundingClientRect(), pc = window.bimcraftCloud, out = [];
    for (let j = 0.08; j < 0.95; j += 0.03) for (let i = 0.05; i < 0.97; i += 0.03) { const h = pc.snap(r.left + r.width * i, r.top + r.height * j); if (h) out.push(h.point); }
    return out;
  });
  const crop = async () => (await st()).crop;
  const filebox = () => page.evaluate(async () => { const CC = await import('/assets/apps/bimcraft/dev/cloud-crop.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const ed = window.bimcraftLive.editor; const w = new ModelWriter(ed.W, ed.api, ed.mid), pj = w.api.GetLineIDsWithType(w.mid, w.api.GetTypeCodeFromName('IFCPROJECT')).get(0), ps = w.readPset(pj, 'CadCraft_CloudCrop') || {}, k = Object.keys(ps).find((n) => /^Crop: room#[0-9a-f]{8}$/.test(n)); if (!k) return undefined; return ps[k] === 'none' ? null : CC.decodeCrop(ps[k]); });   // 0.15: the row is per scan id (name#id)
  const same = (a, b) => !!a && !!b && a.size.every((x, k) => Math.abs(x - b.size[k]) < 1e-5) && a.center.every((x, k) => Math.abs(x - b.center[k]) < 1e-5) && a.angle === b.angle && a.on === b.on;
  console.log('== 1. the box is in the project file, not the browser');
  ok((await filebox()) === undefined, 'before any box the file has no row for the scan');
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso'));
  await page.click('[data-cloudbar] [data-crop-toggle]');
  await page.waitForTimeout(800);
  const c0 = await crop();
  ok(c0 && c0.on && same(await filebox(), c0), 'Crop box: the file holds the box', [c0, await filebox()]);
  console.log('   raw set: ' + JSON.stringify(await page.evaluate(async () => { const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const ed = window.bimcraftLive.editor, w = new ModelWriter(ed.W, ed.api, ed.mid); const pj = w.api.GetLineIDsWithType(w.mid, ed.W.IFCPROJECT).get(0); return w.readPset(pj, 'CadCraft_CloudCrop'); })));
  console.log('   dbg: ' + JSON.stringify(await page.evaluate(() => window.__cropDbg)) + ' status: ' + (await page.textContent('[data-status]')));
  const ls = await page.evaluate(() => localStorage.getItem('cadcraft.cloudcrop'));
  ok(!ls || !/room/.test(ls), 'nothing is kept in the browser any more');
  console.log('== 2. a change goes through the main Undo');
  await page.evaluate(() => { const i = document.querySelector('[data-crop-size-x]'); i.value = '3 m'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(600);
  const c1 = await crop();
  ok(Math.abs(c1.size[0] - 3) < 1e-6 && same(await filebox(), c1), 'a typed width: the box is 3 m wide and the file has it', c1.size);
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await page.waitForTimeout(900);
  const c2 = await crop();
  console.log('   after Undo: view ' + JSON.stringify(c2.size) + ' file ' + JSON.stringify((await filebox())?.size) + ' undo buttons ' + await page.evaluate(() => document.querySelectorAll('[data-undo]').length + ' disabled ' + document.querySelector('[data-undo]').disabled + ' title ' + document.querySelector('[data-undo]').title));
  ok(same(c2, c0) && same(await filebox(), c0), 'the main Undo (not the panel\'s) takes the box back to the first one', [c2.size, c0.size]);
  await page.evaluate(() => document.querySelector('[data-act="redo"]')?.click()); await page.waitForTimeout(900);
  const c3 = await crop();
  ok(Math.abs(c3.size[0] - 3) < 1e-6, 'Redo brings the narrow box again', c3.size);
  await shot('01-box');
  console.log('== 3. the plan slice is cut by the box');
  await page.evaluate(() => document.querySelector('[data-model-layout="split"]')?.click()); await page.waitForTimeout(1500);
  await page.evaluate(() => { const b = document.querySelector('[data-scan-slice]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await page.waitForTimeout(1200);
  const sliceN = () => page.evaluate(() => window.bimcraftScan?.state?.slice?.n ?? -1);
  const nBox = await sliceN();
  await page.click('[data-cloudbar] [data-crop-reset]'); await page.waitForTimeout(1500);
  const nAll = await sliceN();
  console.log('  slice points: with the box ' + nBox + ', without ' + nAll);
  ok(nAll > 0 && nBox >= 0 && nBox < nAll, 'the slice has fewer points with the box (' + nBox + ') than without (' + nAll + ')');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await page.waitForTimeout(1500);
  const nBack = await sliceN();
  ok(nBack === nBox, 'Undo of the reset: the box and its slice are back (' + nBack + ')');
  await shot('02-slice');
  console.log('== 4. saved, and opened in a fresh browser profile with the same scan');
  await page.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 30000 });
  const [sv] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.$eval('[data-save]', (b) => b.click())]);
  const SAVED = path.join(TMP, 'saved.ifc'); await sv.saveAs(SAVED);
  const text = fs.readFileSync(SAVED, 'latin1');
  ok(/CadCraft_CloudCrop/.test(text) && /Crop: room/.test(text), 'the saved IFC holds the set CadCraft_CloudCrop with the row for room');
  const want = await crop();
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx2.addCookies(labCookie());
  await ctx2.addInitScript(() => { window.showOpenFilePicker = undefined; });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror2: ' + e.message));
  await p2.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 }); await p2.waitForTimeout(2500);
  while (await p2.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await p2.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await p2.waitForTimeout(200); }
  await p2.setInputFiles('[data-file]', SAVED); await p2.waitForTimeout(6000);
  await p2.waitForFunction(() => { const c = document.querySelector('[data-canvas]'); return c && c.viewer && !c.viewer.box.isEmpty(); }, null, { timeout: 120000 });
  await p2.evaluate(() => { if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm', text: '' }); });
  await p2.setInputFiles('[data-cloud-input]', SCAN);
  await p2.waitForFunction(() => window.bimcraftCloud?.state?.()?.kept > 0, null, { timeout: 120000 }); await p2.waitForTimeout(1000);
  const got = await p2.evaluate(() => window.bimcraftCloud.state().crop);
  ok(same(got, want), 'a fresh profile (no browser memory) opens the scan with the box from the file', [got, want]);
  await ctx2.close();
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (problems.length) { console.log('  page problems:'); for (const p of [...new Set(problems)].slice(0, 8)) console.log('    ' + p); }
ok(problems.length === 0, 'no page errors');
console.log(`browser-cloud-crop-file: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
