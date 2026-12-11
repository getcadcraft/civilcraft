#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw362.mjs — MW.362 Keep the copy up to date in BimCraft (USD file, written again on save; Resume offered, nothing written until clicked); the Render dialog is browser-render.mjs: Render a picture in BimCraft (0.5 RC.11 (a), session `render`; render-bim.js + the shared render/)
 * in the lab, headless. Opens the generated IFC fixture (tools/bimcraft-test/ifc-fixture.mjs, georef 'site': Sydney), clicks
 * Render on the toolbar: the renderer loads only then; the dialog names the site's latitude; a draft picture at the view's
 * size has sky above and is not flat; a hidden storey leaves the picture; the section plane clips it; a see-through IFC
 * colour starts as Glass (AC20-FZK-Haus from testfiles/samples when present); Save PNG; every menu style reaches the
 * command; no console errors.    node tools/bimcraft-test/browser-render.mjs [--shots <dir>]
 * Run as root: a session minted for the shared test admin (tools/cadcraft-test/admin.php session bimmodel), as
 * browser-input.mjs does. SwiftShader draws on the CPU.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureIfc } from './ifc-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/mw362-bim');
fs.mkdirSync(SHOTS, { recursive: true });
const SAMPLE = '/var/www/CADCRAFT/testfiles/samples/AC20-FZK-Haus.ifc';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimmodel'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const problems = [];
const page = await ctx.newPage();
// BimCraft loads more than the browser's default 250 resource-timing entries before Render is clicked: keep them all, or the
// later entries (render-core.js, render-bim.js) are dropped and the checks below can't see them
await page.addInitScript(() => { try { performance.setResourceTimingBufferSize(10000); } catch { /* old browser */ } });
page.on('console', (m) => { if (/MW362dbg/.test(m.text())) console.log(m.text()); if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });

await page.addInitScript(() => {
  window.showSaveFilePicker = async (o) => { const r = await navigator.storage.getDirectory(); window.__picks = (window.__picks || []).concat(o.suggestedName); return r.getFileHandle(o.suggestedName, { create: true }); };
});
const info = (n) => page.evaluate(async (x) => { const r = await navigator.storage.getDirectory(); try { const f = await (await r.getFileHandle(x)).getFile(); return { size: f.size, mod: f.lastModified }; } catch { return null; } }, n);
try {
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('bimcraft.render'); } catch { /* none */ } });
  await page.setInputFiles('[data-file]', { name: 'render-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await waitStatus(/^Opened /, 90000);
  await page.click('[data-toolbar] [data-render-open]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.waitForSelector('[data-render-engine] option[value="open.usd"]', { state: 'attached', timeout: 30000 });
  await page.selectOption('[data-render-engine]', 'open.usd');
  await page.waitForSelector('[data-render-keep-copy]:not([hidden])');
  await page.check('[data-render-keep-on]');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^Saved /.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 120000 });
  const name = (await page.evaluate(() => window.__picks))[0];
  const f1 = await info(name);
  ok(f1 && f1.size > 100 && /\.usd/.test(name), '1: the USD file is saved through the picker', name + ' ' + (f1 && f1.size));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-render-dialog]'));
  // an edit: paint the four walls, then Save
  const keys = [];
  for (const n of ['W-101', 'W-102', 'W-103', 'W-104']) keys.push(await page.evaluate((x) => window.bimcraftKeys(x)?.[0] ?? window.bimcraftKeys(x), n));
  await page.evaluate((ks) => document.querySelector('[data-canvas]').viewer.select(ks), keys);
  await page.click('[data-toolbar] [data-paint-open]');
  await page.waitForSelector('[data-paint-panel]');
  await page.click('[data-paint-panel] [data-paint-mat="brick-red"]');
  await waitStatus(/^Painted 4 elements/, 60000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 30000 });
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => /Copy for .* written \d\d:\d\d:\d\d/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 }).catch(() => {});
  const said = await page.textContent('[data-status]');
  const ks = await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /render\/keep-copy\.js/.test(n)); const m = await import(u[0]); return JSON.stringify({ urls: u.length, forBase: m.keeper.forBase, mid: String(document.querySelector('[data-canvas]').viewer && window.bimcraftIfc ? 'x' : ''), st: m.keeper.state() }); });
  console.log('  keeper:', ks);
  const f2 = await info(name);
  ok(f2 && f2.mod > f1.mod, '2: the USD file was written again on save', f1.mod + ' -> ' + (f2 && f2.mod));
  ok(/Copy for .* written \d\d:\d\d:\d\d/.test(said), '2: the status line shows the copy time', said.slice(0, 120));
  // 5: the setting is in the model's render settings; a fresh dialog on a reloaded page offers Resume and writes nothing
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.render') || '{}').keepCopy || null);
  ok(kept && kept.file === name && kept.when === 'save', '5: file, format and when are remembered', JSON.stringify(kept));
  const before = (await info(name)).mod;
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'render-fixture.ifc', mimeType: 'application/x-step', buffer: Buffer.from(fixtureIfc({ georef: 'site' })) });
  await waitStatus(/^Opened /, 90000);
  await page.click('[data-toolbar] [data-render-open]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.waitForSelector('[data-render-engine] option[value="open.usd"]', { state: 'attached', timeout: 30000 });
  await page.selectOption('[data-render-engine]', 'open.usd');
  await page.waitForTimeout(800);
  const rs = await page.textContent('[data-render-keep-resume]');
  ok(/^Resume keeping .* up to date/.test(rs) && await page.isVisible('[data-render-keep-resume]'), '5: "Resume…" is offered after reopening', rs);
  ok((await info(name)).mod === before, '5: nothing was written before clicking it');
  await page.screenshot({ path: path.join(SHOTS, 'mw362-resume.png') });
  await page.click('[data-render-keep-resume]');
  await page.waitForTimeout(8000);
  ok((await info(name)).mod > before, '5: Resume picks the file and writes it');
  ok(problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors', problems.join(' | ').slice(0, 300));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch { /* none */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
