#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sc-import.mjs — a .sc design imported in the real /lab/modelcraft page through [data-file-import]: the workers read it,
 * every body is a shape, the status line says what came in, a .solidcraft text file and a damaged file say why nothing came, undo.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/modelcraft-test/browser-sc-import.mjs [shots-dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import * as FX from '../partcraft-test/sc-fixtures.mjs';

const SHOTS = process.argv[2] || null;
const TMP = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../tmp/mc-sc'); fs.mkdirSync(TMP, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const two = path.join(TMP, 'Bracket.sc');
fs.writeFileSync(two, FX.makeDesign({ name: 'Bracket', bodies: [{ name: 'Block', bytes: FX.encodeBody(FX.box(30, 20, 10).solid) }, { name: 'Pin', bytes: FX.encodeBody(FX.cylinder(10, 25, {}).solid, { color: [1, 0, 0] }) }] }));
const plain = path.join(TMP, 'plain.solidcraft'); fs.writeFileSync(plain, JSON.stringify({ format: 'solidcraft/20', name: 'Plain', units: 'mm', features: [] }));
const broken = path.join(TMP, 'broken.sc'); fs.writeFileSync(broken, Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5, 6]));
const rocket = path.resolve(TMP, '../ors4-sc/browser/Realistic-Rocket-Engine.sc');

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.modelcraft?.view?.renderer, null, { timeout: 60000 });
const status = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
const meshes = () => page.evaluate(() => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).map((d) => { const i = d.mesh.info(), b = d.mesh.bounds(); return { name: d.name, closed: i.closed, size: b.max.map((v, k) => +((v - b.min[k]) * 1000).toFixed(4)) }; }));
const go = async (file, until) => { await page.setInputFiles('[data-file-import]', file); await page.waitForFunction(until, null, { timeout: 120000 }); await page.waitForTimeout(500); };

let t = Date.now();
await go(two, () => /Imported Bracket/.test(document.querySelector('[data-msg]')?.textContent || ''));
let m = await meshes();
console.log('  status: ' + await status());
ok(m.length === 2 && m.every((x) => x.closed), `2 closed shapes (${JSON.stringify(m)}) in ${Date.now() - t} ms`);
ok(m.some((x) => x.name === 'Block' && x.size.join() === '30,20,10'), 'Block is 30 x 20 x 10 mm');
ok(/PartCraft/.test(await status()), 'the status line says the dimensions stay in the file');
await page.evaluate(() => window.modelcraft.zoomExtents?.());
await page.waitForTimeout(800);
if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'bracket.png') }); }
await page.evaluate(() => { const M = window.modelcraft.model; M.undo(); });
ok((await meshes()).length === 0, 'undo removes it');

await go(plain, () => /no saved solids/.test(document.querySelector('[data-msg]')?.textContent || ''));
ok((await meshes()).length === 0, 'plain .solidcraft: says it holds no solids, imports nothing: ' + (await status()).slice(0, 120));
await go(broken, () => /Import failed|damaged|zip|cannot|could not/i.test(document.querySelector('[data-msg]')?.textContent || ''));
ok((await meshes()).length === 0, 'a damaged .sc: ' + (await status()).slice(0, 120));

if (fs.existsSync(rocket)) {
  t = Date.now();
  await go(rocket, () => /Imported Realistic/.test(document.querySelector('[data-msg]')?.textContent || ''));
  m = await meshes();
  console.log('  status: ' + (await status()).slice(0, 300));
  ok(m.length > 100 && m.every((x) => x.closed), `rocket engine: ${m.length} closed shapes in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  await page.evaluate(() => window.modelcraft.zoomExtents?.());
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'rocket.png') });
}
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
