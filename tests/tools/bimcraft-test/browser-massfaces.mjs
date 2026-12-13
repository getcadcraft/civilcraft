#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-massfaces.mjs: MW.594 push and pull the faces of a mass (typed distances) -- header of browser-massoptions.mjs: massing option sets in the real page, /lab, headless (session bk-r3-stages-10):
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-massoptions.mjs [--shots <dir>]      run as root (a test admin session)
 * A new one-level building on a 20 000 x 30 000 mm site. The room program's options are found in a 40 x 30 m outline, so they
 * can stand outside the 20 m wide site: the current option over the boundary is warned about in Problems, another is not.
 * Then ModelCraft's massing file (made here by ModelCraft's own massing-mc.js from tools/modelcraft-test/massing-model.mjs:
 * Bar 600 m2, Stepped 500 m2, L 600 m2 gross) is added through "Add massing options from a file".
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmassopt'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu && !(await page.evaluate((m) => document.querySelector(`[${m}]`)?.open, menu))) await page.click(`[${menu}] > summary`); await page.click(`[data-mtool="${name}"]`); await settled(); };
const waitProblems = (n) => page.waitForFunction((n) => window.ccProblems.store.list({ source: 'bimcraft.site' }).length >= n, n, { timeout: 15000 }).catch(() => {});
const siteProblems = () => page.evaluate(() => window.ccProblems.store.list({ source: 'bimcraft.site' }).map((p) => ({ code: p.code, severity: p.severity, text: p.text, about: p.about.map((a) => a.id) })));
const sets = () => page.evaluate(() => window.bimcraftMassOptions.sets().map((s) => ({ set: s.set, options: s.options.map((o) => ({ guid: o.guid, id: o.id, option: o.option, current: o.current, floors: o.floors, foot: o.footprint_m2, gross: o.gross_m2, vol: o.volume_m3, spaces: o.spaces, simplified: o.simplified, x0: Math.min(...o.pts.map((p) => p[0])), x1: Math.max(...o.pts.map((p) => p[0])) })) })));
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-massopt-row]')].map((r) => ({ guid: r.dataset.massoptRow, name: r.querySelector('[data-massopt-option]')?.textContent, current: !!r.querySelector('[data-massopt-current]'), floors: r.querySelector('[data-massopt-floors]').textContent, gross: r.querySelector('[data-massopt-gross]').textContent, make: !!r.querySelector('[data-massopt-make]') })));
const changes = () => page.evaluate(() => window.bimcraftPlan.state && document.querySelectorAll('[data-change-list] li, [data-changes] li').length);
const frame = async () => { await page.evaluate(() => window.bimcraftPlan.view.fit({ x0: -2500, y0: -2500, x1: 22500, y1: 32500 })); };

try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Faces'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.waitForFunction(() => window.ccProblems && window.bimcraftSiteConstraints && window.bimcraftMassOptions);
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="site"]'); await settled(); await frame();
  await planClick(0, 0); await planClick(40000, 0); await planClick(40000, 30000); await planClick(0, 30000);
  await page.keyboard.press('Enter'); await settled(); await page.keyboard.press('Escape');
  await page.evaluate(() => { const d = document.querySelector('[data-eg58-details]'); d.open = true; d.scrollIntoView(); });
  await page.waitForSelector('[data-massopt-keep]');
  await page.fill('[data-eg58-field="width"]', '30'); await page.fill('[data-eg58-field="depth"]', '20');
  await page.click('[data-eg58-find]'); await page.waitForSelector('[data-eg58-options] li');
  await page.click('[data-massopt-keep]'); await rebuilt(); await settled();
  const get = () => page.evaluate(() => { const o = window.bimcraftMassOptions.sets()[0].options[0]; return { height: o.height, floors: o.floors, foot: o.footprint_m2, gross: o.gross_m2, volume: o.volume_m3, bodies: o.solid ? o.solid.length : 1 }; });
  const start = await get();   // (from the page's own numbers)
  console.log('start', JSON.stringify({ h: start.height, f: start.floors, foot: start.foot, gross: start.gross, vol: start.volume }));
  await page.click('[data-massopt-faces]'); await page.waitForSelector('[data-massopt-facespanel]');
  await shot('panel');
  const run = async (face, dist, sel) => { await page.selectOption('[data-massface-face]', face); await page.fill('[data-massface-dist] input, input[data-massface-dist]', dist); await page.click(sel); await rebuilt(); await settled(); };
  console.log('== 1. roof up 3 m');
  await run('top', '3000', '[data-massface-move]');
  let a = await get();
  ok(near(a.height, start.height + 3000, 1) && a.gross > start.gross, 'height grew by 3000 and the gross area changed', [start.height, a.height, start.gross, a.gross]);
  console.log('== 2. side out 2 m');
  await page.evaluate(() => { document.querySelector('[data-massopt-facespanel]') || document.querySelector('[data-massopt-faces]').click(); });
  await run('1', '2000', '[data-massface-move]');
  let b = await get();
  ok(b.foot > a.foot, 'the footprint grew', [a.foot, b.foot]);
  console.log('== 3. a bay');
  await page.fill('[data-massface-u0] input, input[data-massface-u0]', '2000'); await page.fill('[data-massface-w] input, input[data-massface-w]', '5000'); await page.fill('[data-massface-h] input, input[data-massface-h]', '6000');
  await run('2', '4000', '[data-massface-pull]');
  let c = await get();
  ok(near(c.volume, b.volume + 5 * 4 * 6, 0.5), 'volume adds 120 m3', [b.volume, c.volume]);
  await shot('bay');
  console.log('== 4. undo x3');
  for (let k = 0; k < 3; k++) await undo();
  const z = await get();
  ok(near(z.height, start.height, 1) && near(z.foot, start.foot, 0.01) && near(z.volume, start.volume, 0.01), 'the mass is as it was', [start, z]);
  const real = problems.filter((m) => !/429/.test(m));
  ok(real.length === 0, 'no console errors (a 429 throttle answer is not one)', real);
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
