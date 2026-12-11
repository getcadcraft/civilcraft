#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw500-cloud-crop.mjs — the crop box of a point cloud in /lab/bimcraft (0.14): a box round the cloud, a face grip dragged in, the ring
 * turned 30°, Fit to selection, Hide inside, Measure never snapping to a hidden point, and a box saved with each 3D view (and in the IFC).
 *   node tools/bimcraft-test/browser-mw500-cloud-crop.mjs                      (VPS: SwiftShader, slow)
 *   tools/gpu-remote/run.sh --session mw500 --lab --with fixtures/f01 -- tools/bimcraft-test/browser-mw500-cloud-crop.mjs
 * The scan is made here: a room of 8 × 5 × 2.7 m (floor and four walls, Z up, metres) in the model's own coordinates.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw500');
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw500-'));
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

  console.log('== 1. a box round the cloud, a face grip dragged in');
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso'));
  await page.click('[data-cloudbar] [data-crop-toggle]');
  await page.waitForTimeout(600);
  let c0 = await crop();
  ok(c0 && c0.on && c0.angle === 0, 'Crop box makes a box and turns it on', c0);
  const sz0 = c0.size.slice();
  ok(Math.abs(sz0[0] - 8.1) < 0.3 && Math.abs(sz0[1] - 5.1) < 0.3 && Math.abs(sz0[2] - 2.8) < 0.3, 'it wraps the cloud (' + sz0.map((x) => x.toFixed(2)).join(' × ') + ' m)', sz0);
  const mf = await page.evaluate(() => window.bimcraftCloud.cropTest.frameForTest());
  const toModel = (p) => { const q = [p[0] - mf[12], p[1] - mf[13], p[2] - mf[14]]; return [q[0], -q[2], q[1]]; };   // the frame is a plain placement (no turn)
  ok(Math.abs(mf[0] - 1) < 1e-9 && Math.abs(mf[10] - 1) < 1e-9, 'the model sits in the view with no turn (a shift only)', mf);
  await shot('01-box');
  const before = (await hits()).map(toModel);
  ok(before.length > 40, 'Measure snaps to ' + before.length + ' points before the cut');
  const hs = await page.evaluate(() => window.bimcraftCloud.cropTest.handles());
  // a grip in the open part of the view (the bar covers the top of it)
  const gx = hs.filter((h) => h.type === 'face' && h.axis < 2 && h.at[1] > 540 && h.at[0] > 300 && h.at[0] < 1080).sort((p, q) => q.at[1] - p.at[1])[0];
  ok(!!gx && hs.length === 7, 'six face grips and one ring knob; one is in the open part of the view', hs);
  const ax = gx.axis, sd = gx.side;
  const tgt = await page.evaluate(([a, sdv, len]) => { const l = [0, 0, 0]; l[a] = sdv * len * 0.1; return window.bimcraftCloud.cropTest.project(l); }, [ax, sd, sz0[ax]]);   // the face moves to 0.1 of the length from the middle
  await page.mouse.move(gx.at[0], gx.at[1]); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(gx.at[0] + (tgt[0] - gx.at[0]) * k / 8, gx.at[1] + (tgt[1] - gx.at[1]) * k / 8);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const c1 = await crop();
  const want = sz0[ax] * 0.6;
  ok(Math.abs(c1.size[ax] - want) < sz0[ax] * 0.08 && Math.abs(c1.size[1 - ax] - sz0[1 - ax]) < 1e-6, 'the face grip drags the face in: ' + 'XY'[ax] + ' length ' + sz0[ax].toFixed(2) + ' → ' + c1.size[ax].toFixed(2), c1);
  const far0 = c0.center[ax] - sd * c0.size[ax] / 2, far1 = c1.center[ax] - sd * c1.size[ax] / 2;
  ok(Math.abs(far0 - far1) < 1e-6, 'the face on the far side stayed put');
  const after = (await hits()).map(toModel);
  const grown = { ...c1, size: c1.size.map((x) => x + 0.12) };
  ok(after.length > 20 && after.every((p) => keeps(grown, p)), 'every point Measure can find is inside the box (' + after.length + ' of ' + before.length + ')', after.filter((p) => !keeps(grown, p)).slice(0, 3));
  const edge = c1.center[ax] + sd * c1.size[ax] / 2;
  ok(before.some((p) => sd * (p[ax] - edge) > 0.2) && !after.some((p) => sd * (p[ax] - edge) > 0.12), 'points that were there on the cut side are gone');
  await shot('02-face-in');

  console.log('== 2. turn the ring 30°');
  const knob = (await page.evaluate(() => window.bimcraftCloud.cropTest.handles())).find((h) => h.type === 'ring');
  const rr = Math.hypot(c1.size[0] / 2, c1.size[1] / 2) * 1.12 + Math.max(0.05, Math.min(0.5, Math.max(...c1.size) * 0.025));
  const kt = await page.evaluate(([r, hz]) => window.bimcraftCloud.cropTest.project([r * Math.cos(Math.PI / 6), r * Math.sin(Math.PI / 6), -hz]), [rr, c1.size[2] / 2]);
  await page.mouse.move(knob.at[0], knob.at[1]); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(knob.at[0] + (kt[0] - knob.at[0]) * k / 10, knob.at[1] + (kt[1] - knob.at[1]) * k / 10);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const c2 = await crop();
  ok(Math.abs(c2.angle - 30) < 2.5, 'the ring turned the box to ' + c2.angle.toFixed(1) + '° (asked 30°)', c2.angle);
  ok(c2.size.every((x, k) => Math.abs(x - c1.size[k]) < 1e-6) && Math.hypot(c2.center[0] - c1.center[0], c2.center[1] - c1.center[1]) < 1e-6, 'turning leaves the size and the middle alone');
  const turned = (await hits()).map(toModel);
  const wide = { ...c2, size: c2.size.map((x) => x + 0.12) };
  ok(turned.length > 10 && turned.every((p) => keeps(wide, p)), 'the cut follows the turn: all ' + turned.length + ' findable points are inside the turned box');
  await shot('03-turned');

  console.log('== 3. Fit to selection');
  const keys = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const ks = v.shownKeys ? [...v.shownKeys()].slice(0, 2) : []; v.select(ks); return ks; });
  ok(keys.length === 2, 'two elements selected', keys);
  const bb = await page.evaluate((ks) => document.querySelector('[data-canvas]').viewer.keyBounds(ks), keys);
  await page.click('[data-cloudbar] [data-crop-fitsel]');
  await page.waitForTimeout(300);
  const c3 = await crop();
  const bm = [toModel([bb.min[0], bb.min[1], bb.min[2]]), toModel([bb.max[0], bb.max[1], bb.max[2]])];
  const lo3 = [0, 1, 2].map((k) => Math.min(bm[0][k], bm[1][k])), hi3 = [0, 1, 2].map((k) => Math.max(bm[0][k], bm[1][k]));
  ok(c3.angle === 0 && [0, 1, 2].every((k) => Math.abs(c3.size[k] - (hi3[k] - lo3[k] + 0.6)) < 0.02 && Math.abs(c3.center[k] - (hi3[k] + lo3[k]) / 2) < 0.02), 'the box wraps the two elements with a 0.3 m margin: ' + c3.size.map((x) => x.toFixed(2)).join(' × '), { c3, lo3, hi3 });
  await shot('04-fit-selection');

  console.log('== 4. Hide inside, and Measure');
  const inBefore = (await hits()).map(toModel);
  await page.check('[data-cloudbar] [data-crop-hide]');
  await page.waitForTimeout(400);
  const c4 = await crop();
  const out = (await hits()).map(toModel);
  ok(c4.hideInside && out.length > 10 && out.every((p) => !keeps({ ...c4, hideInside: false, size: c4.size.map((x) => x - 0.12) }, p)), 'Hide inside shows the opposite: none of ' + out.length + ' findable points is inside the box');
  ok(inBefore.every((p) => keeps({ ...c4, hideInside: false, size: c4.size.map((x) => x + 0.12) }, p)), 'and before it only the points inside could be found (' + inBefore.length + ')');
  await page.uncheck('[data-cloudbar] [data-crop-hide]');
  await shot('05-hide-inside');
  // a slice and a box together keep what is in both
  await page.click('[data-cloud-slice="front"]');
  await page.waitForTimeout(500);
  const both = (await hits()).map(toModel);
  ok(both.length > 0 && both.every((p) => keeps({ ...c4, hideInside: false, size: c4.size.map((x) => x + 0.12) }, p)), 'a slice with the box on keeps what is in both (' + both.length + ' findable points, all inside the box)');
  await page.click('[data-cloud-slice="off"]');

  console.log('== 5. a box with each saved view; Undo');
  // Plant room = the box of the two elements; Level 1 = another box (the whole cloud, then narrowed by typing)
  await page.click('[data-toolbar] [data-saved-views]');
  await page.waitForSelector('[data-views-panel]');
  await page.fill('[data-view-name]', 'Plant room'); await page.press('[data-view-name]', 'Enter');
  await waitStatus(/^Saved the view Plant room\./);
  const plant = await crop();
  await page.click('[data-cloudbar] [data-crop-fitcloud]');
  await page.click('[data-cloudbar] [data-crop-more] summary');
  await page.fill('[data-cloudbar] [data-crop-size-z]', '1.5 m'); await page.dispatchEvent('[data-cloudbar] [data-crop-size-z]', 'change');
  await page.waitForTimeout(300);
  const level = await crop();
  ok(Math.abs(level.size[2] - 1.5) < 0.01 && Math.abs(level.size[0] - plant.size[0]) > 1, 'a second box: whole cloud, 1.5 m high');
  await page.fill('[data-view-name]', 'Level 1'); await page.press('[data-view-name]', 'Enter');
  await waitStatus(/^Saved the view Level 1\./);
  const same = (a, b) => a && b && a.on === b.on && a.hideInside === b.hideInside && Math.abs(a.angle - b.angle) < 1e-3 && a.size.every((x, k) => Math.abs(x - b.size[k]) < 1e-3) && a.center.every((x, k) => Math.abs(x - b.center[k]) < 1e-3);
  await page.$eval('[data-view-go=\"0\"]', (b) => b.click()); await page.waitForTimeout(1300);
  ok(same(await crop(), plant), 'going to Plant room sets its box', [await crop(), plant]);
  await page.$eval('[data-view-go=\"1\"]', (b) => b.click()); await page.waitForTimeout(1300);
  ok(same(await crop(), level), 'going to Level 1 sets its box', [await crop(), level]);
  await page.$eval('[data-view-go=\"0\"]', (b) => b.click()); await page.waitForTimeout(1300);
  ok(same(await crop(), plant), 'and back: the box changes each time');
  await shot('06-views');
  // undo: one step per change
  const preUndo = await crop();
  await page.fill('[data-cloudbar] [data-crop-size-x]', '3 m'); await page.dispatchEvent('[data-cloudbar] [data-crop-size-x]', 'change');
  ok(Math.abs((await crop()).size[0] - 3) < 0.01, 'a typed length changes the box');
  await page.$eval('[data-cloudbar] [data-crop-undo]', (b) => b.click());
  ok(same(await crop(), preUndo), 'Undo gives the box before the typed length back');
  // the IFC carries the boxes
  await page.click('[data-views-close]');
  await page.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 30000 });
  const [sv] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.$eval('[data-save]', (b) => b.click())]).catch(async (e) => { await shot('99-save'); console.log('  info after Save: ' + (await page.evaluate(() => document.querySelector('[data-status]')?.textContent + ' | dialogs: ' + [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent.slice(0, 160)).join(' / '))).slice(0, 500)); throw e; });
  const ifcText = fs.readFileSync(await sv.path(), 'utf8');
  ok(/'Crop: Plant room'/.test(ifcText) && /'Crop: Level 1'/.test(ifcText), 'Save as IFC keeps a Crop row for each view');
  const SAVED = path.join(TMP, 'saved.ifc'); fs.writeFileSync(SAVED, ifcText);

  console.log('== 6. reopen: the boxes are back');
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(2500);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
  await page.setInputFiles('[data-file]', SAVED);
  await page.waitForTimeout(6000);
  console.log('  info status: ' + (await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '(none)')).slice(0, 200));
  await shot('98-reopen');
  await page.waitForFunction(() => { const c = document.querySelector('[data-canvas]'); return c && c.viewer && !c.viewer.box.isEmpty(); }, null, { timeout: 120000 });
  await page.evaluate(() => { if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm', text: '' }); });
  await page.setInputFiles('[data-cloud-input]', SCAN);
  await page.waitForFunction(() => window.bimcraftCloud?.state?.()?.kept > 0, null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const remembered = await crop();
  ok(remembered && remembered.on, 'the scan opens with the box it had (kept for this file name)', remembered);
  await page.click('[data-toolbar] [data-saved-views]');
  await page.waitForSelector('[data-views-panel]');
  ok(await page.$$eval('[data-view-row]', (r) => r.length) === 2, 'both views are in the reopened file');
  await page.$eval('[data-view-go=\"1\"]', (b) => b.click()); await page.waitForTimeout(1300);
  ok(same(await crop(), level), 'Level 1 brings its box back after reopening', [await crop(), level]);
  await page.$eval('[data-view-go=\"0\"]', (b) => b.click()); await page.waitForTimeout(1300);
  ok(same(await crop(), plant), 'Plant room brings its box back after reopening');
  await page.$eval('[data-cloudbar] [data-crop-reset]', (b) => b.click());
  ok((await crop()) === null && (await hits()).length > before.length * 0.5, 'Reset takes the box away: the whole cloud is findable again');
  await shot('07-reopened');
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (problems.length) { console.log('  page problems:'); for (const p of [...new Set(problems)].slice(0, 8)) console.log('    ' + p); }
ok(problems.length === 0, 'no page errors');
console.log(`browser-mw500-cloud-crop: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
