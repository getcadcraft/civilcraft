#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
// time-limit: 400
// gpu-with: fixtures/showcase/civilcraft-hillside.civilcraft.json
/**
 * browser-site3d-design.mjs: FX.1021 (0.15) in /lab/civilcraft: the 3D view's Show list gains "Proposed surface" and "Existing ground clipped".
 * The showcase hillside (existing ground, pads and a corridor graded in) is opened, the 3D view opened; each item is ticked with a real click:
 * its mesh is in the scene with its own name, the triangles of the proposed surface are fewer than the whole graded surface, the clipped
 * ground has fewer triangles than the existing ground, both go away when unticked, the choice is remembered, and the page has no error.
 * Then (0.15, part 2) a georeferenced picture is loaded as a map layer, Surface color > Map layers is chosen, and Show's two aerial items
 * (Aerial image on Existing ground / on Existing ground clipped) decide per ground whether it carries the picture (meshes with uvs);
 * Show also names the corridor bodies "Corridor components".
 *   flock /var/www/CADCRAFT/getcadcraft.com/tmp/pf11-browser.lock nice -n 10 node tools/civilcraft-test/browser-site3d-design.mjs
 */
import path from 'node:path';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { launch, labCookie, BASE } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FILE = path.join(REPO, 'fixtures/showcase/civilcraft-hillside.civilcraft.json');
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-site3d-design'); fs.mkdirSync(SHOTS, { recursive: true });

function png(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const c = px(x, y), o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = 255; } }
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' - ' + x : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-fit', 'never'); } catch (e) { /* none */ } });
const page = await ctx.newPage(); page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
try {
  await page.goto(`${BASE}/lab/civilcraft?shot=1&workspace=pro-cad1`, { waitUntil: 'load', timeout: 180000 });
  await sleep(3000);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await sleep(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.openText);
  await page.evaluate(([t, n]) => window.civilcraft.openText(t, n), [fs.readFileSync(FILE, 'utf8'), path.basename(FILE)]);
  await page.waitForFunction(() => window.civilcraft.project.points.length > 0);
  await sleep(2000);
  await page.evaluate(() => window.civilcraft.command('view3d')); await sleep(5000);
  const meshes = () => page.evaluate(() => (window.civilcraft.view3d.scene?.meshes || []).map((m) => ({ key: m.key, name: m.name, tris: m.indices.length / 3 })));
  const tick = async (k) => { if (!(await page.evaluate(() => !!document.querySelector('[data-3d-show-menu]').open))) await page.click('[data-3d-show-menu] > summary'); await sleep(250); await page.click(`[data-3d-show="${k}"]`); await sleep(2500); };
  let m = await meshes();
  ok(m.some((x) => x.key === 'eg') && m.some((x) => x.key === 'fg'), 'the ground and the graded surface are drawn: ' + m.map((x) => x.key).join(', '));
  ok(!m.some((x) => x.key === 'proposed' || x.key === 'egclip'), 'the two new items are off to start with');
  const labels = await page.evaluate(() => { document.querySelector('[data-3d-show-menu]').open = true; return [...document.querySelectorAll('[data-3d-show]')].map((e) => e.parentElement.textContent.trim()); });
  ok(labels.includes('Proposed surface') && labels.includes('Existing ground clipped'), 'the Show list has both items: ' + labels.slice(0, 5).join(' | ') + ' ...');
  const egT = m.find((x) => x.key === 'eg')?.tris, fgT = m.find((x) => x.key === 'fg')?.tris;
  await tick('proposed');
  m = await meshes();
  const pr = m.find((x) => x.key === 'proposed');
  ok(!!pr && pr.name === 'Proposed surface' && pr.tris > 0, 'Proposed surface is drawn: ' + (pr && pr.tris) + ' triangles');
  ok(pr && fgT && pr.tris < fgT, 'it is only part of the graded surface (' + (pr && pr.tris) + ' of ' + fgT + ')');
  await page.screenshot({ path: path.join(SHOTS, 'proposed.png') });
  await tick('egclip');
  m = await meshes();
  const cl = m.find((x) => x.key === 'egclip');
  ok(!!cl && cl.name === 'Existing ground clipped' && cl.tris > 0, 'Existing ground clipped is drawn: ' + (cl && cl.tris) + ' triangles');
  ok(cl && egT && cl.tris < egT, 'it has holes where the design lies (' + (cl && cl.tris) + ' of ' + egT + ')');
  await page.screenshot({ path: path.join(SHOTS, 'both.png') });
  ok(await page.evaluate(() => { try { const v = JSON.parse(localStorage.getItem('civilcraft.view3d') || '{}'); return v.show?.proposed === true && v.show?.egclip === true; } catch { return false; } }), 'the choice is remembered');
  await tick('proposed'); await tick('egclip');
  m = await meshes();
  ok(!m.some((x) => x.key === 'proposed' || x.key === 'egclip'), 'both go away when unticked');
  ok(errs.length === 0, 'no page error ' + errs.join(' | '));
  ok(labels.includes('Corridor components (courses, slopes, ends)'), 'the corridor bodies are listed as Corridor components');
  ok(labels.includes('Aerial image on Existing ground') && labels.includes('Aerial image on Existing ground clipped'), 'Show has the per-ground aerial choices');
  // aerial image per ground
  const sb = await page.evaluate(() => window.civilcraft.project.eg().surface.bounds);
  const PW = 200, PH = Math.max(2, Math.round(200 * (sb.maxY - sb.minY) / (sb.maxX - sb.minX))), px = (sb.maxX - sb.minX) / PW;
  const OUT = path.join(REPO, 'tmp/shots/civilcraft-site3d-design'); 
  fs.writeFileSync(path.join(OUT, 'aerial.png'), png(PW, PH, (x) => (x < PW / 2 ? [230, 0, 230] : [0, 170, 0])));
  fs.writeFileSync(path.join(OUT, 'aerial.pgw'), [px, 0, 0, -px, sb.minX + px / 2, sb.maxY - px / 2].join('\n') + '\n');
  await page.evaluate(() => { document.querySelector('[data-3d-show-menu]').open = false; });
  await page.evaluate(() => window.civilcraft.command('basemap')); await page.waitForSelector('[data-map-dialog]');
  await page.setInputFiles('[data-map-file]', [path.join(OUT, 'aerial.png'), path.join(OUT, 'aerial.pgw')]);
  await sleep(1500);
  if (await page.$('.cv-ask')) await page.click('.cv-ask button[data-key="same"]');
  await page.waitForFunction(() => window.civilcraft.project.state.gis.maps.some((m) => m.kind === 'image'));
  await page.keyboard.press('Escape'); await sleep(500);
  if (await page.evaluate(() => document.querySelector('[data-view3d]').hidden)) { await page.evaluate(() => window.civilcraft.command('view3d')); await sleep(3000); }
  await page.selectOption('[data-3d-color]', 'map');
  await page.waitForFunction(() => window.civilcraft.view3d.drape.texture && window.civilcraft.view3d.scene.meshes.some((x) => x.uvs), null, { timeout: 30000 });
  const uv = () => page.evaluate(() => Object.fromEntries(window.civilcraft.view3d.scene.meshes.map((x) => [x.key, !!x.uvs])));
  await tick('egclip');
  let u = await uv();
  ok(u.eg === true && u.egclip === true, 'both grounds carry the aerial image by default: ' + JSON.stringify(u));
  await tick('mapeg');
  u = await uv();
  ok(u.eg === false && u.egclip === true, 'Existing ground off the aerial image, the clipped ground keeps it: ' + JSON.stringify(u));
  await tick('mapeg'); await tick('mapclip');
  u = await uv();
  ok(u.eg === true && u.egclip === false, 'the choice is per ground (the other way round): ' + JSON.stringify(u));
  await page.screenshot({ path: path.join(SHOTS, 'aerial-per-ground.png') });
  ok(await page.evaluate(() => { try { const v = JSON.parse(localStorage.getItem('civilcraft.view3d') || '{}'); return v.show?.mapclip === false && v.show?.mapeg === true; } catch { return false; } }), 'the aerial choices are remembered');
  ok(errs.length === 0, 'no page error after the aerial image ' + errs.join(' | '));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
await browser.close();
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
