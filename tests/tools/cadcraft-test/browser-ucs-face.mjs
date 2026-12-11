#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ucs-face.mjs — UCS Face (MW.280) at /lab/cadcraft with real clicks and keys: a box, the face under the pointer,
 * the frame on its corner with the axis mark and grid, a circle typed on the top, Next / Xflip, Previous, World, a name, the
 * slope of a wedge with a polyline clicked on it, and DXF out and open again with what was drawn.
 *
 *   tools/gpu-remote/run.sh --session mw280 --lab -- tools/cadcraft-test/browser-ucs-face.mjs      (or node … on the server)
 *
 * Screenshots in tmp/shots/ucs-face.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/ucs-face');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const nv = (a, b, t = 1e-6) => !!a && a.every((x, i) => Math.abs(x - b[i]) <= t);

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
// the library's own sign-in is rate-limited when test runs follow each other; nothing here uses it
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/library\/connect-auto/.test(m.location()?.url || '')) problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(150); };
const at3 = (x, y, z) => page.evaluate(([x, y, z]) => { const w = window.cadcraft.host.ws3d, k = w.k, r = document.querySelector('.cc-3d-over').getBoundingClientRect(); const p = w.cam.project([x * k, y * k, z * k]); return { x: r.left + p[0], y: r.top + p[1] }; }, [x, y, z]);
const move3 = async (x, y, z) => { const p = await at3(x, y, z); await page.mouse.move(p.x, p.y, { steps: 3 }); await page.waitForTimeout(150); return p; };
const click3 = async (x, y, z) => { const p = await move3(x, y, z); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(200); };
const ucs = () => page.evaluate(() => window.cadcraft.doc.ucs);
const preview = () => page.evaluate(() => window.cadcraft.host.ws3d.facePreview?.frame || null);
const history = () => page.evaluate(() => document.querySelector('.cc-history, [data-history]')?.innerText || document.body.innerText);
const marks = () => page.evaluate(() => { const v = window.cadcraft.host.ws3d.view3d; return { n: v.ucsGroup.children.length, at: v.ucsGroup.position.toArray().map((m) => m / window.cadcraft.host.ws3d.k) }; });
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });

try {
  const res = await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  if (res.status() !== 200 || !(await page.evaluate(() => !!window.cadcraft))) throw new Error('the app did not start: ' + res.status() + ' ' + page.url());
  console.log('machine: ' + await machine(page));
  // the first-visit tour and its offer lie over the view: closed, as a person would
  const no = page.getByRole('button', { name: 'No thanks', exact: true });
  if (await no.isVisible().catch(() => false)) await no.click();
  await page.evaluate(() => { for (const el of document.querySelectorAll('div, section, aside')) if (/^Step 1 of/.test(el.innerText || '')) { el.querySelector('button')?.click(); break; } });
  await typeCmd('UCS'); await typeCmd('F');
  ok(/UCS Face works on the 3D tab/.test(await history()), 'on the Model tab UCS F says where it works');

  await page.click('[data-tabs] [role="tab"]:has-text("3D")');
  await page.waitForFunction(() => window.cadcraft.host.ws3d?.active === true, null, { timeout: 30000 });
  await typeCmd('BOX'); await typeCmd('0,0'); await typeCmd('@100,60'); await typeCmd('40');
  await typeCmd('ZOOM'); await typeCmd('E');
  await page.waitForTimeout(500);

  console.log('\n== the top of the box');
  await typeCmd('UCS'); await typeCmd('F');
  await move3(10, 8, 40);
  const hov = await page.evaluate(() => window.cadcraft.host.ws3d.th.overlayState);
  ok(hov?.lines.length === 4 && hov.tip === 'Flat face', 'the face under the pointer is outlined', JSON.stringify(hov?.tip));
  await shot('1-hover');
  await click3(10, 8, 40);
  ok(nv((await preview())?.o, [0, 0, 40]), 'the click offers the system on the corner nearest it', JSON.stringify(await preview()));
  ok(/\[Next\/Xflip\/Yflip\] <Accept>/.test(await page.evaluate(() => document.body.innerText)), 'the prompt: Next / Xflip / Yflip / <Accept>');
  await typeCmd('');
  let u = await ucs();
  ok(nv(u?.frame?.o, [0, 0, 40]) && nv(u.frame.x, [1, 0, 0]) && nv(u.frame.y, [0, 1, 0]) && nv(u.frame.z, [0, 0, 1]), 'Enter accepts: Z up, X and Y along the top', JSON.stringify(u));
  let m = await marks();
  ok(m.n >= 4 && nv(m.at, [0, 0, 40], 1e-4), 'the axis mark and grid sit on that corner', JSON.stringify(m));
  ok(/What you draw now lies on the face/.test(await history()), 'it says what is drawn now lies on the face');
  await shot('2-top');
  console.log('\n== a circle on the top');
  await typeCmd('CIRCLE'); await typeCmd('20,20'); await typeCmd('10');
  const circ = await page.evaluate(() => { const d = window.cadcraft.doc; const e = [...d.model.values()].pop(); return e && { ...e }; });
  ok(circ?.type === 'circle' && Math.abs(circ.cx - 20) < 1e-9 && Math.abs(circ.cy - 20) < 1e-9 && Math.abs(circ.r - 10) < 1e-9 && Math.abs(circ.z - 40) < 1e-9 && !circ.ext, 'circle 20,20 radius 10 typed: it lies on the top, 20 in from the corner', JSON.stringify(circ));
  const gl = await page.evaluate(() => { const w = window.cadcraft.host.ws3d, b = w.lines().batches3d, v = w.view3d; const a = [...(b?.values() || [])].flat(); return { n: a.length / 6, zs: [...new Set(a.filter((_, i) => i % 3 === 2).map((x) => +(x / w.k).toFixed(6)))], groups: v.lineGroup.children.length }; });
  ok(gl.n === 64 && gl.zs.length === 1 && gl.zs[0] === 40 && gl.groups >= 1, 'the 3D view draws it as 64 pieces at height 40', JSON.stringify(gl));
  await page.evaluate(() => window.cadcraft.host.ws3d.view('iso'));
  await page.waitForTimeout(400);
  await shot('2b-circle-on-top');
  await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('@50,0'); await typeCmd('');
  const lin = await page.evaluate(() => { const e = [...window.cadcraft.doc.model.values()].pop(); return e && { ...e }; });
  ok(lin?.type === 'line' && lin.z1 === 40 && lin.z2 === 40 && Math.abs(lin.x2 - 50) < 1e-9, 'a typed line lies on the top too', JSON.stringify(lin));
  await typeCmd('UCS'); await typeCmd('NA'); await typeCmd('S'); await typeCmd('Top');

  console.log('\n== Next, Xflip, Previous, World, the name');
  await typeCmd('UCS'); await typeCmd('F'); await click3(10, 8, 40);
  await typeCmd('N');
  const next = await preview();
  ok(next && Math.abs(next.z[2]) < 1e-9, 'Next: a side face beside the top', JSON.stringify(next));
  await typeCmd('X');
  const flipped = await preview();
  ok(flipped && nv(flipped.x, next.x) && nv(flipped.z, next.z.map((v) => -v)), 'Xflip turns it about X');
  await typeCmd('X');
  await shot('3-next');
  await typeCmd('');
  ok(Math.abs((await ucs()).frame.z[2]) < 1e-9, 'accepted on the side');
  await typeCmd('UCS'); await typeCmd('P');
  ok(nv((await ucs()).frame.z, [0, 0, 1]), 'UCS Previous goes back to the top');
  await typeCmd('UCS'); await typeCmd('W');
  m = await marks();
  ok((await ucs()) === null && m.n === 0, 'UCS World: no system, no grid', JSON.stringify(m));
  await typeCmd('UCS'); await typeCmd('NA'); await typeCmd('R'); await typeCmd('Top');
  ok(nv((await ucs())?.frame?.o, [0, 0, 40]), 'the saved name brings the top system back');

  console.log('\n== the slope of a wedge');
  await typeCmd('UCS'); await typeCmd('W');
  await typeCmd('WEDGE'); await typeCmd('200,0'); await typeCmd('@100,60'); await typeCmd('40');
  await typeCmd('ZOOM'); await typeCmd('E');
  await page.waitForTimeout(500);
  await typeCmd('UCS'); await typeCmd('F');
  await click3(210, 5, 36);
  await typeCmd('');
  u = await ucs();
  const h = Math.hypot(40, 100);
  ok(nv(u?.frame?.z, [40 / h, 0, 100 / h]) && nv(u.frame.o, [200, 0, 40]), 'on the slope: Z out of the slope, origin on its corner', JSON.stringify(u));
  await shot('4-slope');
  await page.evaluate(() => window.cadcraft.host.ws3d.view('iso'));
  await page.waitForTimeout(300);
  const slopeAt = [[220, 10, 40 - 0.4 * 20], [260, 30, 40 - 0.4 * 60], [260, 10, 40 - 0.4 * 60]];
  await typeCmd('PLINE');
  for (const q of slopeAt) await click3(...q);
  await typeCmd('');
  const pl = await page.evaluate(() => { const e = [...window.cadcraft.doc.model.values()].pop(); return e && { ...e }; });
  ok(pl?.type === 'poly' && Array.isArray(pl.ext) && nv(pl.ext, [40 / h, 0, 100 / h], 1e-9), 'a polyline clicked on the slope keeps the slope\'s plane', JSON.stringify(pl));
  const seg = await page.evaluate(() => { const w = window.cadcraft.host.ws3d, b = [...w.lines().batches3d.values()].flat(), out = []; for (let i = 0; i < b.length; i += 3) out.push([b[i] / w.k, b[i + 1] / w.k, b[i + 2] / w.k]); return out; });
  const onSlope = (p) => Math.abs((p[0] - 200) * 40 / h + (p[2] - 40) * 100 / h) < 1e-4;
  const poly = seg.filter((p) => !(p[2] === 40 && p[0] < 150));   // (the circle and the line of the top are at x < 150)
  const wantPts = slopeAt.every((q) => seg.some((p) => nv(p, q, 1e-3)));
  ok(wantPts && poly.filter(onSlope).length >= 4, 'the 3D view draws it through the clicked places, in the slope plane', JSON.stringify(seg.slice(-6)));
  await page.evaluate(() => window.cadcraft.host.ws3d.view('right'));
  await page.waitForTimeout(400);
  await shot('4b-polyline-on-slope-side');
  await page.evaluate(() => window.cadcraft.host.ws3d.view('top'));
  await page.waitForTimeout(400);
  await shot('4c-polyline-on-slope-top');
  await page.evaluate(() => window.cadcraft.host.ws3d.view('iso'));

  console.log('\n== DXF out and open again');
  const solids = () => page.evaluate(() => { const m3 = window.cadcraft.doc.model3d, k = m3.k; return [...m3.root.insts.values()].map((i) => { const bb = m3.bbox(m3.def(i.def), i.m); return [...bb.min, ...bb.max].map((v) => +(v / k).toFixed(6)); }); });
  const before = await solids(), was = await ucs();
  const dl = page.waitForEvent('download');
  await typeCmd('DXFOUT');
  const file = path.join(OUT, 'ucs-face.dxf');
  await (await dl).saveAs(file);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => window.cadcraft.doc.meta.source === 'ucs-face.dxf', null, { timeout: 20000 });
  const after = await solids(), now = await ucs();
  ok(before.length === 2 && JSON.stringify(after) === JSON.stringify(before), 'the solids are where they were', JSON.stringify(after));
  ok(nv(now?.frame?.o, was.frame.o) && nv(now.frame.x, was.frame.x) && nv(now.frame.y, was.frame.y), 'the face system is back', JSON.stringify(now));
  const named = await page.evaluate(() => window.cadcraft.doc.ucsNamed);
  ok(named.length === 1 && nv(named[0].frame?.o, [0, 0, 40]), 'and the saved name with it', JSON.stringify(named));
  const back = await page.evaluate(() => [...window.cadcraft.doc.model.values()].map((e) => ({ type: e.type, ext: e.ext, z: e.z, z1: e.z1, cx: e.cx, cy: e.cy, r: e.r })));
  const bc = back.find((e) => e.type === 'circle'), bp = back.find((e) => e.type === 'poly');
  ok(bc && Math.abs(bc.cx - 20) < 1e-6 && Math.abs(bc.cy - 20) < 1e-6 && bc.z === 40 && bp && nv(bp.ext, [40 / h, 0, 100 / h], 1e-9) && back.some((e) => e.type === 'line' && e.z1 === 40), 'the circle, the line and the slope polyline come back from the DXF where they were', JSON.stringify(back));
  await page.click('[data-tabs] [role="tab"]:has-text("3D")');
  await page.waitForFunction(() => window.cadcraft.host.ws3d?.active === true, null, { timeout: 30000 });
  await page.waitForTimeout(700);
  const n3 = await page.evaluate(() => [...window.cadcraft.host.ws3d.lines().batches3d.values()].flat().length / 6);
  ok(n3 >= 64 + 3, 'the 3D tab draws them again for the reopened drawing', String(n3));
  ok((await marks()).n >= 4, 'the 3D tab shows the mark and grid for the reopened drawing');
  await shot('5-reopened');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'ran to the end', (err.stack || err.message) + ' / ' + problems.join(' | '));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
