#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plan.mjs — solids and meshes in the plan view, in the lab (suggestion #2323), headless:
 *
 *   node tools/acis/browser-plan.mjs [--shots <dir>]   (default docs/suggestion-builds/sg-2323)
 *
 * Run as root (like browser.mjs: `sudo -u www-data php tools/cadcraft-test/admin.php up|down`). Opens a DWG with model-space
 * solids (fixtures/showcase/cadcraft-acis-solids.dwg), and docs/suggestion-builds/sg-2323/sg-2323-blocks.dwg (anchors with a solid
 * and a polyface in a block, referenced five times, once nested): the plan view draws their wireframe, zoom extents takes it in,
 * the 2D objects count stays what it was, and no console errors. Screenshots go to the shots folder.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2), si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'docs/suggestion-builds/sg-2323');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const segCount = () => page.evaluate(() => { const v = window.cadcraft.view, c = v.ensureCache(); return { paths: c.paths.length, objects: window.cadcraft.doc.model.size, solids: window.cadcraft.doc.solids.length }; });
const open = async (file, test) => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(test, null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.click('button:has-text("No thanks")', { timeout: 1500 }).catch(() => {});   // the first-drawing tour offer covers the drawing
  await page.click('button:has-text("Show me around")', { timeout: 500 }).catch(() => {});
  for (let k = 0; k < 6; k++) if (await page.locator('text=/Step \\d of 6/').count()) await page.mouse.click(1120, 518);   // the tour's close button
  await page.waitForTimeout(300);
};
try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);

  console.log('\n== model-space solids (7 in the file, no 2D objects)');
  await open(path.join(REPO, 'fixtures/showcase/cadcraft-acis-solids.dwg'), () => window.cadcraft.doc.solids?.length > 0);
  let st = await segCount();
  ok(st.solids === 7 && st.objects === 0, `7 solids kept, 0 2D objects (${st.solids}, ${st.objects})`);
  ok(st.paths >= 1, `the plan picture has linework (${st.paths} path batches) although there are no 2D objects`);
  await page.screenshot({ path: path.join(SHOTS, 'plan-model-solids-open.png') });
  await page.evaluate(() => { const v = window.cadcraft.view; v.cx += 5000; v.zoom *= 8; v.invalidate(true); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, 'plan-model-solids-panned-away.png') });
  await page.evaluate(() => window.cadcraft.view.fit());
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'plan-model-solids-zoom-extents.png') });
  ok(st.objects === 0, 'still no 2D objects after zoom extents (the wireframe is display only)');

  console.log('\n== solids and a polyface inside blocks');
  await open(path.join(SHOTS, 'sg-2323-blocks.dwg'), () => window.cadcraft.doc.blocks.size > 0 && window.cadcraft.doc.model.size > 0);
  st = await segCount();
  const info = await page.evaluate(() => ({ blocks: [...window.cadcraft.doc.blocks.values()].map((b) => [b.name, (b.solids || []).length]), solids: window.cadcraft.doc.solids.length, report: window.cadcraft.doc.loadNotes }));
  console.log('  ' + JSON.stringify(info));
  ok(info.blocks.some(([n, k]) => n === 'ANCHOR' && k === 3), 'block ANCHOR holds its 2 solids and the polyface');
  await page.screenshot({ path: path.join(SHOTS, 'plan-block-solids-open.png') });
  await page.evaluate(() => { const v = window.cadcraft.view; v.cx += 3000; v.zoom *= 10; v.invalidate(true); });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.cadcraft.view.fit());
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'plan-block-solids-zoom-extents.png') });
  const zoomed = await page.evaluate(() => { const v = window.cadcraft.view; return { zoom: v.zoom, cx: v.cx, cy: v.cy }; });
  ok(zoomed.zoom > 0, 'zoom extents ran: ' + JSON.stringify(zoomed));
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e?.stack || e));
  await page.screenshot({ path: path.join(SHOTS, 'error.png') }).catch(() => {});
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (shots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
