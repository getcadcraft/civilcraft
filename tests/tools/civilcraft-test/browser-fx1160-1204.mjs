#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 300
/**
 * browser-fx1160-1204.mjs — CivilCraft FX.1160 (Save as words), FX.1202 (Profile view says why it is off), FX.1203 (Export DXF not greyed
 * with work loaded), FX.1204 (Best fit points table shows its rows). Headless Chromium at https://getcadcraft.com/lab/civilcraft (tag civfx1160).
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-fx1160-1204.mjs [shots dir]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = process.argv[2] ? path.resolve(process.argv[2]) : path.join(REPO, 'tmp/shots/fx1160'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civfx1160'], { encoding: 'utf8' }) || '{}');

const pts = []; for (let k = 0; k < 14; k++) pts.push([String(k + 1), 100 + 10 * k, 100 + (k % 3), 100, 'TP']);
const text = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civfx1160', units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [], parcels: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.ccInput);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  for (const sel of ['.nh-offer [data-k="no"]', '[data-nh] [data-close]']) if (await page.$(sel)) { await page.click(sel).catch(() => {}); await page.waitForTimeout(200); }

  console.log('\nFX.1160 Save as has words');
  const txt = await E(() => (window.ccShellT ? '' : '') + document.body.innerText.includes('input.cmd.file.save-as'));
  ok(txt === 'false' || txt === false, 'no raw key on the page');
  // the File menu, as a person opens it
  const sty = await E(() => Object.keys(window.ccInput.styles));
  console.log('styles', JSON.stringify(sty));
  for (const id of sty) { await E((i) => window.ccInput.setStyle(i), id); await page.waitForTimeout(300);
    const sm = page.locator('summary.cc-in-mtitle', { hasText: /File/ }).first();
    if (await sm.count()) { await sm.click(); break; } }
  await page.waitForTimeout(300);
  const items = await E(() => [...document.querySelectorAll('[data-cmd="file.save-as"], [role="menuitem"]')].filter((n) => /save as|input\.cmd/i.test(n.textContent)).map((n) => n.textContent.trim()));
  console.log('menu items', JSON.stringify(items));
  ok(items.length > 0 && items.every((s) => !/input\.cmd/.test(s)), 'FX.1160 Save as shows words, not the key', JSON.stringify(items));
  await shot('01-file-menu.png');
  await page.keyboard.press('Escape');

  console.log('\nFX.1202 Profile view without an alignment');
  const w1 = await E(() => window.ccInput.why('design.profile'));
  console.log('why profile', JSON.stringify(w1));
  ok(!!w1 && !/^Profile/.test(w1) && /alignment/i.test(w1), 'FX.1202 the reason names the alignment', w1);

  console.log('\nFX.1203 Export DXF with work loaded');
  const w0 = await E(() => window.ccInput.why('export.dxf'));
  ok(!!w0 && /nothing to export/i.test(w0), 'empty project: DXF says there is nothing to export', w0);
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'fx1160.civilcraft.json'); }, text);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 14); await page.waitForTimeout(500);
  await E(() => window.civilcraft.setTool('select')); await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  const w2 = await E(() => window.ccInput.why('export.dxf'));
  ok(w2 === '', 'FX.1203 with points loaded Export DXF is not greyed', w2);
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  const ran = await E(() => window.ccInput.run('export.dxf'));
  const d = await dl;
  ok(ran !== false && !!d, 'FX.1203 running it downloads a DXF', String(d && d.suggestedFilename()));
  if (d) ok(/\.dxf$/i.test(d.suggestedFilename()), 'the file is a .dxf: ' + d.suggestedFilename());
  await page.waitForTimeout(300);

  console.log('\nFX.1204 Best fit table');
  const run = async (cmd) => {
    const b = await page.$('.cv-tools [data-cmd="' + cmd + '"]'), group = await b.evaluateHandle((x) => x.closest('details'));
    await group.evaluate((x) => { x.open = true; }); await b.evaluate((x) => x.click()); await page.waitForTimeout(300); await group.evaluate((x) => { x.open = false; });
  };
  await run('best-fit');
  await page.waitForSelector('[data-sy-fit]');
  await page.fill('[data-sy-list]', '1-14'); await page.press('[data-sy-list]', 'Enter'); await page.waitForTimeout(400);
  const m = await E(() => { const w = document.querySelector('[data-sy-fit] .cv-table-wrap'); const rows = [...document.querySelectorAll('[data-sy-row]')]; const wr = w.getBoundingClientRect(); const vis = rows.filter((r) => { const q = r.getBoundingClientRect(); return q.top >= wr.top - 1 && q.bottom <= wr.bottom + 1; }).length; return { h: Math.round(wr.height), rows: rows.length, vis, rowH: Math.round(rows[0].getBoundingClientRect().height), panelB: Math.round(document.querySelector('[data-sy-fit]').getBoundingClientRect().bottom), vh: innerHeight }; });
  console.log('fit table', JSON.stringify(m));
  ok(m.vis >= 6, 'FX.1204 at least six point rows are visible without scrolling', JSON.stringify(m));
  ok(m.panelB <= m.vh, 'the panel stays inside the window', JSON.stringify(m));
  const sc = await E(() => { const b = document.querySelector('[data-sy-fit] .cv-dlg-body'); const f = document.querySelector('[data-sy-fit] [data-sy-draw]'); b.scrollTop = b.scrollHeight; const r = f.getBoundingClientRect(), pr = document.querySelector('[data-sy-fit]').getBoundingClientRect(); return { oy: getComputedStyle(b).overflowY, canScroll: b.scrollHeight > b.clientHeight, drawIn: r.bottom <= pr.bottom + 1 && r.bottom <= innerHeight }; });
  ok(sc.drawIn || sc.oy !== 'visible', 'the panel scrolls or keeps its buttons in reach', JSON.stringify(sc));
  await shot('02-best-fit.png');
  await page.click('[data-sy-fit] [data-sy-close]').catch(() => {});
  const real = problems.filter((p) => !/favicon|ERR_|Failed to load resource/.test(p));
  ok(real.length === 0, 'no page errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
