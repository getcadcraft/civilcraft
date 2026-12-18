#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-section-sheet.mjs — MW.911 (0.16): a saved 3D view keeps its section plane or box, and a sheet draws the model cut that way, in
 * the real /lab page. Sample house; a box with its top face dragged down ("Cutaway"), no cut ("Whole"), a flipped front plane ("Front cut"), a
 * tilted two-box volume ("Shape"); Go; sheet; PDF; change the view; save the IFC and reopen; no console errors.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw911 --lab -- tools/bimcraft-test/browser-view-section-sheet.mjs
 */
// gpu-with: public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const IFC = path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/bimcraft-view-section-sheet');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + JSON.stringify(d).slice(0, 600) : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of Object.entries({ 'cc-autofocus': 'off', 'bimcraft.sheets.paper': 'a3', 'cc-newhere': 'skipped', 'cc-tours': 'off' })) localStorage.setItem(k, v); } catch (e) { /* private mode */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) errors.push('console ' + m.text()); });
const D = '[data-sh-dialog]';
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const cut = () => page.evaluate(() => structuredClone(window.bimcraftSection.get()));
/** Everything of the live 3D view a sheet must leave alone. */
const live = () => page.evaluate(() => {
  const v = document.querySelector('[data-canvas]').viewer;
  return { cut: window.bimcraftSection.get(), clip: v.clip.map((p) => [...p.normal.toArray(), p.constant].map((x) => x.toFixed(5)).join()), grips: (v.grips || []).length, gripShown: !!v.gripObj, frame: v.sectionFrame ? v.sectionFrame.visible : null,
    bar: document.querySelector('[data-sectionbar]').hidden, look: v.look, cam: v.camera.position.toArray().map((x) => x.toFixed(3)).join(), size: v.renderer.domElement.width + 'x' + v.renderer.domElement.height };
});
const open = async (file) => {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.waitForSelector('[data-look-set]', { state: 'visible' });
  await page.waitForTimeout(1500);
};
const modelOn = async () => {
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading && !(s.queue || []).length && window.bimcraftViews; }, null, { timeout: 120000 });
  await page.waitForTimeout(1000);
};
const viewsOpen = async () => { if (!await page.isVisible('[data-view-name]')) await page.click('[data-saved-views]'); await page.waitForSelector('[data-view-name]'); };
const save = async (name) => { await viewsOpen(); await page.fill('[data-view-name]', name); await page.click('[data-view-save]'); await page.waitForTimeout(700); };
const go = async (name) => { await viewsOpen(); await page.locator('[data-view-go]', { hasText: new RegExp('^' + name + '$') }).click(); await page.waitForTimeout(1500); };
const sectionButton = () => page.click('[data-toggle="section"]');
const pictures = () => page.evaluate((d) => Object.fromEntries([...document.querySelectorAll(d + ' [data-sh-stage] > svg:first-child image')].map((i, k) => [k, i.getAttribute('href')])), D);
const openSheet = async () => { await page.evaluate(() => window.bimcraftViews.api.openSheet(window.bimcraftViews.state.sheets.find((x) => x.number === 'A-501').id)); await page.waitForSelector(D + '[open]'); await page.waitForTimeout(2000); };
const close = async () => { await page.click(D + ' button[value="cancel"]'); await page.waitForSelector(D, { state: 'detached' }); };
const keep = (href, name) => { if (href) fs.writeFileSync(path.join(SHOTS, name + '.jpg'), Buffer.from(href.split(',')[1], 'base64')); };
/** Non-white and cut-colour pixels of a picture; with a row, the non-white pixels above it. */
const pixels = (href, row = 0) => page.evaluate(async ({ href, row }) => {
  const img = new Image(); img.src = href; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, cap = document.querySelector('[data-canvas]').viewer.colors.cap.getHex(), C = [(cap >> 16) & 255, (cap >> 8) & 255, cap & 255];
  let ink = 0, above = 0, caps = 0;
  for (let i = 0; i < d.length; i += 4) {
    const inked = d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240;
    if (inked) { ink++; if (i / 4 < row * c.width) above++; }
    if (Math.abs(d[i] - C[0]) < 10 && Math.abs(d[i + 1] - C[1]) < 10 && Math.abs(d[i + 2] - C[2]) < 10) caps++;
  }
  return { ink, above, caps, w: c.width, h: c.height };
}, { href, row });

try {
  await open(IFC);
  await modelOn();
  // close in on the house: the sample's terrain is 100 m across and the house a small part of it
  const house = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    v.root.updateMatrixWorld(true);
    for (const m of v.meshes) {
      m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      if (b.max.x - b.min.x > 40 || b.max.z - b.min.z > 40) continue;   // the terrain
      b.min.toArray().forEach((x, i) => { lo[i] = Math.min(lo[i], x); }); b.max.toArray().forEach((x, i) => { hi[i] = Math.max(hi[i], x); });
    }
    const c = lo.map((x, i) => (x + hi[i]) / 2);
    return { lo, hi, cut: v.relPoint([c[0], hi[1] - 2.6, c[2]])[2], centre: v.relPoint(c) };
  });
  console.log('  note: house ' + house.lo.map((x) => x.toFixed(1)) + ' to ' + house.hi.map((x) => x.toFixed(1)) + ', cut at ' + house.cut.toFixed(2) + ' m');
  console.log('== 1 a box with its top face dragged down: Cutaway; then no cut: Whole');
  await sectionButton();
  await page.click('[data-sec-axis="box"]'); await page.waitForTimeout(600);
  // drag the middle grip of the top face with the pointer
  const grip = await page.evaluate((cutZ) => {
    const v = document.querySelector('[data-canvas]').viewer, r = v.renderer.domElement.getBoundingClientRect();
    const g = v.grips.find((x) => x.id === 'z1'), size = v.sizeIfc();
    const at = (p) => { const q = v.ifcPoint(p).project(v.camera); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; };
    return { from: at(g.p), to: at([g.p[0], g.p[1], cutZ]), size };
  }, house.cut);
  await page.mouse.move(grip.from.x, grip.from.y); await page.mouse.down(); await page.mouse.move(grip.to.x, grip.to.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(600);
  let cutaway = await cut();
  if (!(cutaway.box.max[2] < house.cut + 0.6)) {   // the drag missed: the same face with its slider
    console.log('  note: the grip drag did not move the face; using the Z slider');
    await page.$eval('[data-box-axis="z"] [data-box-to]', (e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, house.cut);
    cutaway = await cut();
  } else console.log('  note: the top face was dragged by its grip to ' + cutaway.box.max[2].toFixed(2) + ' of ' + grip.size[2].toFixed(2) + ' m');
  ok(cutaway.axis === 'box' && cutaway.box.max[2] < house.cut + 0.6, 'the top face is down', cutaway.box);
  await page.evaluate((house) => {
    const v = document.querySelector('[data-canvas]').viewer, c = house.lo.map((x, i) => (x + house.hi[i]) / 2);
    v.camera.position.set(c[0] + 16, c[1] + 20, c[2] + 20); v.controls.target.set(c[0], c[1], c[2]); v.controls.update(); v.render();
  }, house);
  await save('Cutaway');
  await shot('1-cutaway-3d');
  await page.click('[data-sec-off]'); await page.waitForTimeout(500);
  await save('Whole');
  console.log('== 2 Go');
  await go('Cutaway');
  let now = await cut();
  ok(now && now.axis === 'box' && JSON.stringify(now.box.max.map((x) => x.toFixed(4))) === JSON.stringify(cutaway.box.max.map((x) => x.toFixed(4))), 'Go to Cutaway: the box is back with the same faces', { now, cutaway });
  ok(await page.isVisible('[data-sec-box]') && Math.abs(Number(await page.inputValue('[data-box-axis="z"] [data-box-to]')) - cutaway.box.max[2]) < 0.02 && await page.getAttribute('[data-toggle="section"]', 'aria-pressed') === 'true', 'the section panel shows it');
  await go('Whole');
  ok(await cut() === null && await page.isHidden('[data-sectionbar]'), 'Go to Whole: the cut is off');
  ok(/Cut off: this view was saved without one/.test(await status()), 'the status line says why', await status());
  await go('Whole');
  ok(!/Cut off/.test(await status()), 'not said again when no cut was on');
  console.log('== 3 a front plane, moved and flipped: Front cut');
  await sectionButton();
  await page.click('[data-sec-axis="front"]'); await page.fill('[data-sec-offset]', '3000'); await page.press('[data-sec-offset]', 'Enter'); await page.click('[data-sec-flip]'); await page.waitForTimeout(600);
  const front = await cut();
  await save('Front cut');
  await page.click('[data-sec-off]');
  await go('Front cut');
  now = await cut();
  ok(front.axis === 'front' && front.flip === true && Math.abs(front.offset - 3) < 0.01 && now.axis === 'front' && now.flip === true && Math.abs(now.offset - front.offset) < 1e-5 && await page.getAttribute('[data-sec-axis="front"]', 'aria-pressed') === 'true' && await page.getAttribute('[data-sec-flip]', 'aria-pressed') === 'true', 'Go restores axis, place and side', { front, now });
  console.log('== 4 the two views on one sheet, with a cut still on in the 3D view');
  await page.click('[data-sec-axis="box"]'); await page.waitForTimeout(600);   // a live box with grips: the sheet must leave it
  const before = await live();
  await page.evaluate(() => window.bimcraftViews.api.openSheet(null)); await page.waitForSelector(D + '[open]');
  await page.fill(D + ' [data-sh-number]', 'A-501');
  await page.click(D + ' [data-sh-add="view3d:Cutaway"]'); await page.waitForTimeout(1500);
  await page.click(D + ' [data-sh-add="view3d:Whole"]'); await page.waitForTimeout(1500);
  let pics = await pictures();
  keep(pics[0], 'sheet-cutaway'); keep(pics[1], 'sheet-whole');
  const after = await live();
  ok(JSON.stringify(after) === JSON.stringify(before) && before.grips > 0, 'the live view, its cut, grips and panel are as they were (cut on)', { before, after });
  await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await page.waitForTimeout(1500);
  await page.click('[data-sec-off]');
  await go('Cutaway');
  // points on the roof (above the cut), seen by the Cutaway camera: where they are in the two pictures
  const roof = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, b = window.bimcraftSection.get().box, cam = v.camera.clone(), pts = [];
    cam.aspect = 945 / 650; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const p = v.camera.position.clone();
    for (const m of v.meshes) {
      const bb = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
      if (bb.max.x - bb.min.x > 40 || bb.max.z - bb.min.z > 40) continue;
      const pos = m.geometry.getAttribute('position'), idx = m.geometry.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const c = [0, 1, 2].map((k) => p.clone().fromBufferAttribute(pos, idx[i + k]).applyMatrix4(m.matrixWorld)), mid = c[0].clone().add(c[1]).add(c[2]).divideScalar(3);
        if (v.relPoint(mid.toArray())[2] < b.max[2] + 0.8) continue;
        const q = mid.project(cam), x = Math.round((q.x + 1) / 2 * 945), y = Math.round((1 - q.y) / 2 * 650);
        if (x >= 0 && x < 945 && y >= 0 && y < 650) pts.push([x, y]);
      }
    }
    return pts;
  });
  const differ = (a, b) => page.evaluate(async ({ a, b, roof }) => {
    const data = async (href) => { const img = new Image(); img.src = href; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const A = await data(a), B = await data(b);
    return roof.filter(([x, y]) => [0, 1, 2].some((k) => Math.abs(A[(y * 945 + x) * 4 + k] - B[(y * 945 + x) * 4 + k]) > 24)).length / Math.max(1, roof.length);
  }, { a, b, roof });
  const pc = await pixels(pics[0]), pw = await pixels(pics[1]), gone = await differ(pics[0], pics[1]);
  ok(pc.w === 945 && pics[0] !== pics[1], 'two different pictures');
  ok(roof.length > 20 && gone > 0.7, 'where Whole has the roof, Cutaway shows something else: the roof is cut off', { points: roof.length, differ: gone });
  ok(pc.caps > pw.caps + 300, 'Cutaway has filled cut faces', { cutaway: pc.caps, whole: pw.caps });
  await go('Whole');
  const off = await live();
  await openSheet();
  pics = await pictures();
  ok((await differ(pics[0], pics[1])) > 0.7 && JSON.stringify(await live()) === JSON.stringify(off) && off.clip.length === 0, 'with the cut off the sheet is still cut, and the 3D view stays uncut');
  ok(await page.isHidden(D + ' [data-sh-fitnote]'), 'no problems line');
  await shot('4-sheet');
  console.log('== 5 PDF');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(D + ' [data-sh-pdf]')]);
  const pdfFile = path.join(SHOTS, 'sheet.pdf'); await dl.saveAs(pdfFile);
  const pdf = fs.readFileSync(pdfFile);
  ok(Object.values(pics).every((h) => pdf.includes(Buffer.from(h.split(',')[1], 'base64'))) && Object.keys(pics).length === 2, 'the PDF carries the same two pictures, byte for byte');
  await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await page.waitForTimeout(1500);
  console.log('== 6 change Cutaway');
  const first = pics[0];
  await go('Cutaway');
  await page.$eval('[data-box-axis="x"] [data-box-to]', (e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, house.centre[0]);
  await save('Cutaway');
  await openSheet();
  pics = await pictures(); keep(pics[0], 'sheet-cutaway-moved');
  ok(pics[0] !== first && (await pixels(pics[0])).ink < (await pixels(first)).ink, 'the sheet shows the new cut');
  await close();
  console.log('== 8 a tilted face and a second box: Shape');
  await go('Cutaway');
  await page.click('[data-sec-cell-add]'); await page.waitForTimeout(400);
  await page.click('[data-sec-shape] summary');
  await page.selectOption('[data-sec-tilt-face]', 'z1');
  await page.fill('[data-sec-tilt-a]', '20'); await page.waitForTimeout(600);
  const shape = await cut();
  ok(shape.cells.length === 2 && Object.keys(shape.cells[1].tilt).length === 1, 'two boxes, one face tilted', shape.cells);
  await save('Shape');
  await sectionButton(); await page.waitForTimeout(400);
  await go('Shape');
  now = await cut();
  const round = (c) => JSON.stringify(c.cells, (k, x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x));
  ok(now && round(now) === round(shape), 'Go restores both boxes and the tilt', { now: now?.cells, shape: shape.cells });
  await openSheet();
  await page.click(D + ' [data-sh-add="view3d:Shape"]'); await page.waitForTimeout(2000);
  pics = await pictures(); keep(pics[2], 'sheet-shape'); keep(pics[0], 'sheet-cutaway-2');
  ok(pics[2] && pics[2] !== pics[1] && pics[2] !== pics[0], 'the sheet shows the volume');
  await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await page.waitForTimeout(1500);
  console.log('== 7 save the IFC and reopen');
  const [ifcDl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save], [data-model-save], [data-file-save]').click())]);
  const ifc = path.join(SHOTS, 'sample-section.ifc'); await ifcDl.saveAs(ifc);
  await open(ifc);
  await modelOn();
  await page.waitForFunction(() => (window.bimcraftViews.state.sheets || []).some((s) => s.number === 'A-501'), null, { timeout: 60000 });
  await openSheet();
  const again = await pictures();
  ok(Object.keys(again).length === 3 && (await differ(again[0], again[1])) > 0.7 && await cut() === null, 'reopened: the sheet shows the cut and the whole house as before');
  await shot('7-reopened');
  await close();
  await go('Front cut');
  now = await cut();
  ok(now?.axis === 'front' && now.flip && Math.abs(now.offset - 3) < 0.01, 'reopened: Go restores the plane', now);
  // a cut that cannot be applied: the sheet names the view
  await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer, f = v.setSection; v.setSection = function (s) { if (s?.axis === 'box') throw new Error('test'); return f.call(this, s); }; });
  await openSheet();
  ok(/3D view Cutaway is drawn without its section cut/.test(await page.textContent(D + ' [data-sh-fitnote]')) && Object.keys(await pictures()).length === 3, 'a cut that cannot be applied: drawn uncut, and the sheet says which view', await page.textContent(D + ' [data-sh-fitnote]'));
  await close();
  console.log('== 7b a file without the rows (as saved before this)');
  const oldFile = path.join(SHOTS, 'sample-old.ifc');
  fs.writeFileSync(oldFile, fs.readFileSync(ifc, 'latin1').replaceAll("'Section: ", "'Sektion: "), 'latin1');
  await open(oldFile);
  await modelOn();
  await go('Cutaway');
  ok(await cut() === null && /Showing Cutaway/.test(await status()), 'the views work, with no cut', await status());
  ok(!errors.filter((e) => !/sheet-3d/.test(e)).length, 'no page or console errors', errors.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message).split('\n').slice(0, 5).join(' | '));
  try { await shot('fail'); } catch (e2) { /* the page is gone */ }
} finally {
  console.log(`\nSection cuts kept with saved views: ${pass} passed, ${fail} failed (shots in ${SHOTS})`);
  await browser.close();
}
process.exit(fail ? 1 : 0);
