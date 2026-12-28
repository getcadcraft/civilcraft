#!/usr/bin/env node
// lane: browser
// time-limit: 300
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gh-cuts.mjs — GH.10, GH.11, GH.12, GH.31 in the real /lab/detailcraft page: a cope cut at an angle in 3D and on its
 * drawing, holes in an angle and a round tube, a tube saddle cut with its full-size template sheet, a curve by radius and through a
 * point, and a bent plate's drawing.
 *   tools/gpu-remote/run.sh --session gh-D4b --lab -- tools/detailcraft-test/browser-gh-cuts.mjs
 * Prints "N passed, M failed".
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/detailcraft-gh-cuts');
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-ghcuts-'));

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(150000);
const problems = [];
page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 429) problems.push(r.status() + ' ' + r.url()); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); });

const dc = (fn, a) => page.evaluate(fn, a);
const settle = () => page.waitForTimeout(350);
const status = () => page.textContent('[data-status]');
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const state = () => dc(() => JSON.parse(JSON.stringify(window.detailcraft.model.state)));
async function act(a) {
  const b = page.locator('.dc-tools [data-act="' + a + '"]').first();
  if (!(await b.isVisible())) await page.locator('.dc-tools details:has([data-act="' + a + '"]) > summary').click();
  await b.click();
}
async function at(p) {
  const s = await dc((pt) => window.detailcraft.nodeScreen(pt), p);
  const box = await page.locator('[data-canvas]').boundingBox();
  return [box.x + s.x, box.y + s.y];
}
// the point is read only when the view has stopped moving (a tool change redraws the panels, which resizes the canvas)
async function still(p) { let a = await at(p); for (let n = 0; n < 12; n++) { await settle(); const b = await at(p); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) return b; a = b; } return a; }
async function clickModel(p) { const [x, y] = await still(p); await page.mouse.move(x, y); await settle(); await page.mouse.click(x, y); await settle(); }
async function drag(from, to) {
  const a = await at(from), b = await at(to);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 });
  await page.mouse.move(...b, { steps: 5 }); await page.mouse.up(); await settle();
}
const near = (a, b, e = 1) => !!a && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);
const sel = async (id) => { await dc((i) => { window.detailcraft.setTool('select'); window.detailcraft.select({ kind: 'member', id: i }); }, id); await settle(); await settle(); };
const member = async (id) => (await state()).members.find((m) => m.id === id);
const open3d = async () => { await dc(() => { window.detailcraft.setView('3d'); window.detailcraft.view.fit(); }); await page.waitForTimeout(1200); };
async function shopSheetsOf(id) {
  await sel(id); await dc(() => window.detailcraft.act('shop')); await page.waitForTimeout(1500);
  return page.$$eval('[data-shop-sheet] option', (o) => o.map((x) => x.textContent));
}
const closeShop = async () => { await page.click('[data-shop-close]'); await settle(); };

try {
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 240000 });
  const id = await dc(() => {
    const m = window.detailcraft.model, o = {};
    m.change('set', (tx) => {
      o.post = tx.addMember({ type: 'column', profile: 'HSS8.625x0.322', start: [0, 0, 0], end: [0, 0, 3000] });
      o.brace = tx.addMember({ type: 'brace', profile: 'HSS4.500x0.237', start: [0, 0, 1000], end: [1500, 0, 2500] });
      o.beam = tx.addMember({ type: 'beam', profile: 'W16x26', start: [3000, 0, 3000], end: [5000, 0, 3000] });
      o.angle = tx.addMember({ type: 'member', profile: 'L4x4x3/8', start: [3000, 1500, 3000], end: [4200, 1500, 3000] });
      o.curve = tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 3000, 3000], end: [6000, 3000, 3000] });
      o.plate = tx.addMember({ type: 'plate', profile: 'PL10x200', material: 'A36', position: 'middle', start: [6000, 0, 0], end: [6500, 0, 0], bends: [{ at: 200, angle: 90, r: 10 }] });
    });
    return o;
  });
  await settle();

  // ---- a cope cut at an angle, typed in the panel ----
  await sel(id.beam);
  await page.fill('#dc-cope-more', '80');
  await page.locator('#dc-cope-more').locator('xpath=ancestor::form[1]').locator('button[type="submit"]').click();
  await settle();
  let c = (await member(id.beam)).cuts[0];
  ok(c && c.kind === 'cope' && c.depthIn - c.depth === 80, 'the Copes form makes a cope deeper at its inside corner', JSON.stringify(c) + ' ' + await status());
  await open3d(); await sel(id.beam); await shot('01-angled-cope-3d');
  let names = await shopSheetsOf(id.beam);
  await shot('02-angled-cope-drawing'); await closeShop();

  // ---- a saddle cut, chosen in the End cuts box ----
  await sel(id.brace);
  const ends = page.locator('[data-end-cuts] select').first();
  await ends.selectOption('saddle'); await settle();
  c = (await member(id.brace)).cuts.find((x) => x.kind === 'saddle');
  ok(c && c.angle === 45 && Math.abs(c.d - 219.075) < 0.2, 'Saddle on a round tube is fitted to the post the brace is drawn to', JSON.stringify(c) + ' ' + await status());
  ok(await page.locator('[data-saddle-fit="start"]').count() === 1, 'with its numbers and the Fit button');
  await open3d();
  await dc(() => window.detailcraft.select(null));
  await shot('03-saddle-3d'); await sel(id.brace); await shot('04-saddle-panel');
  names = await shopSheetsOf(id.brace);
  ok(names.some((n) => /template/i.test(n)), 'the part drawings have full-size template sheets', names.join(' | '));
  const own = await page.$eval('[data-shop-sheet]', (s) => s.value);
  await shot('05-saddle-drawing');
  const tpl = names.findIndex((n, i) => i >= Number(own) && /template/i.test(n));
  await page.selectOption('[data-shop-sheet]', String(tpl)); await page.waitForTimeout(800);
  await shot('06-saddle-template'); await closeShop();

  // ---- holes in an angle's two legs and in a round tube ----
  const faces = [];
  for (const k of ['angle', 'post']) { await sel(id[k]); faces.push(await page.$$eval('select option', (o) => o.map((x) => x.textContent).filter((s) => /leg|flange|^Web$/i.test(s)))); }
  ok(faces[0].some((s) => /Leg of the elevation/.test(s)) && faces[1].some((s) => /Web/.test(s)), 'the Holes box offers an angle\'s legs and a tube\'s faces', JSON.stringify(faces));
  await dc((i) => window.detailcraft.model.change('h', (tx) => { tx.addHole(i.angle, { face: 'web', x: 100, y: 10, d: 22 }); tx.addHole(i.angle, { face: 'bottom', x: 300, y: -10, d: 22 }); }), id);
  await settle(); await shopSheetsOf(id.angle); await shot('07-angle-holes-drawing'); await closeShop();

  // ---- a curve by its radius and through a point ----
  await sel(id.curve);
  await page.fill('#dc-curve-radius', '15150'); await page.press('#dc-curve-radius', 'Tab'); await settle();
  let cv = (await member(id.curve)).curve;
  ok(cv && Math.abs(cv.rise - 300) < 0.5, 'a radius of 15150 on a 6000 chord is a rise of 300', JSON.stringify(cv) + ' ' + await status());
  await page.fill('#dc-curve-point', '3000, 3000, 3500'); await page.click('#dc-curve-through'); await settle();
  cv = (await member(id.curve)).curve;
  ok(cv && Math.abs(Math.abs(cv.rise) - 500) < 0.5, 'the curve through a third point has that point\'s rise', JSON.stringify(cv) + ' ' + await status());
  await open3d(); await shot('08-curve-3d');
  await shopSheetsOf(id.curve); await shot('09-curve-drawing'); await closeShop();

  // ---- a bent plate: drawing and cutting file ----
  await shopSheetsOf(id.plate); await shot('10-bent-plate-drawing'); await closeShop();
  const dxf = await dc(async () => { const m = await import('/assets/apps/detailcraft/dev/cutfile.js'), D = window.detailcraft; return m.plateDxf(D.built.parts.find((p) => p.bends)); });
  ok(/BEND/.test(dxf) && /B1 UP 90 DEG R10/.test(dxf), 'the plate\'s cutting file has its bend line');

  // ---- close views: the saddle on its post, and the cope cut at an angle ----
  await dc(() => { window.detailcraft.setTool('select'); window.detailcraft.select(null); });
  for (const [name, keep] of [['11-saddle-close', [id.post, id.brace]], ['12-angled-cope-close', [id.beam]]]) {
    await dc((k) => window.detailcraft.model.change('only', (tx) => tx.removeMembers(tx.s.members.map((m) => m.id).filter((i) => !k.includes(i)))), keep);
    await open3d();
    // the camera put close on the joint, or on the coped end (the view draws in meters)
    await dc(([p, far]) => { const v = window.detailcraft.view, c = v.camera, t = v.controls.target; t.set(p[0] / 1000, p[1] / 1000, p[2] / 1000); c.position.set(t.x - 0.35 * far, t.y - 0.9 * far, t.z + 0.45 * far); c.near = 0.01; c.updateProjectionMatrix(); v.controls.update(); v.invalidate?.(); v.render?.(); }, keep.length > 1 ? [[100, 0, 1100], 1.1] : [[3200, 0, 2850], 1.3]);
    await page.waitForTimeout(900); await shot(name);
    await dc(() => window.detailcraft.model.undo()); await settle();
  }
} catch (err) {
  fail++;
  console.log('  FAIL ' + (err.stack || err.message));
  await shot('error').catch(() => {});
} finally {
  ok(problems.length === 0, 'no console errors, no native dialogs', problems.slice(0, 6).join(' | '));
  await browser.close();
  fs.rmSync(DL, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed (screenshots in ' + OUT + ')');
process.exit(fail ? 1 : 0);
