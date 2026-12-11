#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.329 export review in the lab: node tools/bimcraft-test/browser-export-review.mjs [--shots dir]. Fixture model; hides one element; glb, gltf, usd, dae, fbx reviews; checksum + size; review off. */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/export-review');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmodel'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const review = async () => { await page.waitForSelector('[data-xrev][open]', { timeout: 120000 }); await page.waitForSelector('[data-xrev-sha]'); };
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'review-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  // hide the first element of the first batch
  const hid = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; const m = [...v.layers.values()][0].meshes.find((x) => x.userData.batch); const k = m.userData.batch.elems.ids[0]; v.vis.hide([k]); v.applyVisibility(); return k; });
  ok(hid > 0, 'one element hidden (key ' + hid + ')');
  // 1-2: glb
  await click('[data-glb-export]');
  await review();
  const t = (s) => page.textContent(s);
  const sizeShown = Number(await page.getAttribute('[data-xrev-size]', 'data-xrev-size'));
  const sha = await t('[data-xrev-sha]');
  ok(/^[0-9a-f]{64}$/.test(sha) && sizeShown > 100, 'glb review: size and a 64-hex SHA-256', sizeShown + ' bytes');
  ok(await page.getAttribute('[data-xrev-preview]', 'data-xrev-preview') === 'read' && /Preview of what was written/.test(await t('[data-xrev-preview]')), 'glb: "Preview of what was written"');
  const left = await t('[data-xrev-leftlist]');
  ok(/hidden: 1 element left out/.test(left), 'left out names the hidden category and count', left.trim().slice(0, 160));
  const trisShown = Number(await t('[data-xrev-count="triangles"]').then((s) => s.replace(/,/g, '')));
  ok(trisShown > 0, 'triangle count shown', String(trisShown));
  const lit = await page.evaluate(() => { const c = document.querySelector('[data-xrev-canvas]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 235 || d[i + 1] < 235) n++; return n; });
  ok(lit > 500, 'the picture shows the model (' + lit + ' drawn pixels)');
  await page.screenshot({ path: path.join(SHOTS, '01-glb-review.png') });
  await page.click('[data-xrev-copy]');
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  ok(clip === null || clip === sha, 'Copy puts the checksum on the clipboard', clip === null ? 'clipboard not readable here' : '');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-xrev-download]')]);
  const out = path.join(SHOTS, 'saved.glb'); await dl.saveAs(out);
  const buf = fs.readFileSync(out);
  ok(buf.length === sizeShown, 'saved file size equals the size shown', buf.length + ' vs ' + sizeShown);
  ok(crypto.createHash('sha256').update(buf).digest('hex') === sha, 'sha256 of the saved file equals the checksum shown');
  // 3: Change settings / Cancel save nothing
  let saved = 0; page.on('download', () => { saved++; });
  await click('[data-glb-export]'); await review(); await page.click('[data-xrev-change]');
  await page.waitForFunction(() => !document.querySelector('[data-xrev]'));
  await click('[data-glb-export]'); await review(); await page.click('[data-xrev-cancel]');
  await page.waitForFunction(() => !document.querySelector('[data-xrev]'));
  await page.waitForTimeout(500);
  ok(saved === 0, 'Change settings and Cancel save nothing');
  // 4: the other four
  for (const [sel, kind, name] of [['[data-gltf-export]', 'read', 'gltf'], ['[data-fbx-export]', 'writer', 'fbx']]) {
    await click(sel); await review();
    const p = await page.getAttribute('[data-xrev-preview]', 'data-xrev-preview');
    ok(p === kind, name + ' review: preview wording is "' + kind + '"', await t('[data-xrev-preview]'));
    const sz = Number(await page.getAttribute('[data-xrev-size]', 'data-xrev-size')), h = await t('[data-xrev-sha]');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.click('[data-xrev-download]')]);
    const f2 = path.join(SHOTS, 'saved-' + name); await d2.saveAs(f2); const b2 = fs.readFileSync(f2);
    ok(b2.length === sz && crypto.createHash('sha256').update(b2).digest('hex') === h, name + ': saved bytes match size and checksum', d2.suggestedFilename());
    await page.screenshot({ path: path.join(SHOTS, '02-' + name + '.png') });
  }
  await click('[data-usd-export]');
  await page.waitForSelector('[data-usd-usda]'); await click('[data-usd-usda]'); await review();
  ok(await page.getAttribute('[data-xrev-preview]', 'data-xrev-preview') === 'writer' && /hidden elements? (are|is) written anyway/.test(await t('[data-xrev-leftlist]')), 'usd review: writer wording and hidden elements are written', (await t('[data-xrev-leftlist]')).trim().slice(0, 120));
  await page.click('[data-xrev-cancel]');
  await click('[data-dae-export]');
  await page.waitForSelector('dialog[open]'); await page.evaluate(() => document.querySelector('dialog[open] button[value="ok"]').click());
  await review();
  ok(await page.getAttribute('[data-xrev-preview]', 'data-xrev-preview') === 'writer', 'collada review: writer wording');
  await page.screenshot({ path: path.join(SHOTS, '03-dae.png') });
  await page.click('[data-xrev-cancel]');
  // 5: review off
  await page.evaluate(() => { document.querySelector('[data-glb-export]'); });
  await click('[data-glb-export]'); await review();
  await page.check('[data-xrev-off]');
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click('[data-xrev-download]')]);
  ok(d3.suggestedFilename().endsWith('.glb'), 'download with "do not show again" ticked');
  await click('[data-glb-export]');
  const d4 = await page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  ok(!!d4 && !(await page.$('[data-xrev]')), 'review off: the next export downloads at once', d4 && d4.suggestedFilename());
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 600)); await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {}); }
await browser.close();
console.log(`\nbrowser-export-review: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
