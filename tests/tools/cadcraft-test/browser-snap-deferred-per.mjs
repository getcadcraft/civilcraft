#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-snap-deferred-per.mjs — CadCraft in the lab, headless (0.14 MW.200): a line that starts perpendicular to a line
 * (then tangent to a circle, or a plain click), a temporary tracking point (TT), the point filter .X and TRACKING (TK).
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/cadcraft-test/browser-snap-deferred-per.mjs [--shots <dir>]   (root)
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
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'caddefper'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); } catch {} });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const all = () => page.evaluate(() => window.cadcraft.doc.all().map((e) => ({ ...e })));
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(80); };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
// typed with the pointer left where it is (clicking the command line would move it): the command line keeps the keyboard
const keys = async (s) => { await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(80); };
const move = async (x, y, rest = 80) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y, { steps: 4 }); await page.waitForTimeout(rest); };
const pressed = (k) => page.getAttribute(`[data-toggle="${k}"]`, 'aria-pressed');
const label = () => page.evaluate(() => window.cadcraft.view.state.track?.label || '');
const t0 = Date.now();
const snap = () => page.evaluate(() => { const s = window.cadcraft.view.state.snap; return s ? { kind: s.kind, defer: !!s.defer, x: s.x, y: s.y } : null; });
const prompt = () => page.evaluate(() => window.cadcraft.engine.promptText());
const click = async (x, y) => { await move(x, y); const p = await screen(x, y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(80); };
const last = async (type) => (await all()).filter((e) => e.type === type).pop();
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const onBase = (x, y) => Math.abs(100 * y - 20 * x) / Math.hypot(100, 20);   // distance from the first line (0,0)-(100,20)
const along = (l) => ((l.x2 - l.x1) * 100 + (l.y2 - l.y1) * 20) / Math.hypot(100, 20) / Math.hypot(l.x2 - l.x1, l.y2 - l.y1);   // 0 = square to it
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  for (const s of ['L', '0,0', '#100,20', '', 'C', '70,60', '15', 'L', '10,45', '#10,80', '', 'REC', '120,0', '#150,30', '', 'ZOOM', 'E']) if (s !== '' || (await page.evaluate(() => window.cadcraft.engine.busy))) await typeCmd(s);
  if ((await pressed('osnap')) !== 'true') await page.click('[data-toggle="osnap"]');
  for (const k of ['polar', 'ortho', 'otrack', 'gsnap', 'dyn']) if ((await page.$(`[data-toggle="${k}"]`)) && (await pressed(k)) === 'true') await page.click(`[data-toggle="${k}"]`);
  ok((await all()).length === 4, 'the drawing to work on: two lines, a circle, a rectangle', (await all()).map((e) => e.type));

  console.log('== 1. LINE, PER on the line, TAN on the circle');
  await typeCmd('L'); await keys('PER');
  await move(30, 6.2);
  let s = await snap();
  ok(s && s.kind === 'perp' && s.defer, 'resting on the line: a deferred perpendicular snap', s);
  await shot('mw200-1-deferred');
  await click(30, 6.2);
  ok((await all()).length === 4, 'nothing drawn yet', (await all()).length);
  await keys('TAN');
  await click(85, 60.2);
  await keys('');
  let l = await last('line');
  const toCentre = Math.abs((l.x2 - l.x1) * (60 - l.y1) - (l.y2 - l.y1) * (70 - l.x1)) / Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
  ok((await all()).length === 5 && Math.abs(along(l)) < 1e-9 && onBase(l.x1, l.y1) < 1e-9, 'the line starts on the first line and is square to it', l);
  ok(near(toCentre, 15, 1e-9) && near(Math.hypot(l.x2 - 70, l.y2 - 60), 15, 1e-9), 'and ends touching the circle', { toCentre, l });
  await shot('mw200-2-per-tan');

  console.log('== 2. LINE, PER on the line, then a plain click');
  await typeCmd('L'); await keys('PER'); await click(20, 4.2);
  await click(40, 35);
  await keys('');
  l = await last('line');
  ok(Math.abs(along(l)) < 1e-9 && onBase(l.x1, l.y1) < 1e-9 && near(l.x2, 40, 1) && near(l.y2, 35, 1), 'the line starts at the foot of the perpendicular from the click', l);

  console.log('== running Perpendicular: offered to LINE, not to CIRCLE');
  await typeCmd('L'); await move(80, 16.2); s = await snap();
  ok(s && s.kind === 'perp' && s.defer, 'with the Perpendicular snap on, LINE\'s first point shows it deferred', s);
  await move(0.3, 0.2); s = await snap();
  ok(s && s.kind === 'end', 'an endpoint still wins over it', s);
  await page.keyboard.press('Escape');
  await typeCmd('C'); await move(80, 16.2); s = await snap();
  ok(!s || !s.defer, 'at CIRCLE\'s center prompt there is no deferred snap', s);
  await page.keyboard.press('Escape');

  console.log('== 3. CIRCLE, TT, a corner, move right, 25');
  const before = (await all()).length;
  ok((await pressed('otrack')) === 'false', 'OTRACK is off for this');
  await typeCmd('C'); await keys('TT');
  ok(/Temporary tracking point/.test(await prompt()), 'the prompt asks for the temporary tracking point', await prompt());
  await click(150.2, 30.2);
  ok((await all()).length === before && /center/i.test(await prompt()), 'nothing is made at the corner and the center prompt is back', await prompt());
  await move(162, 30.3);
  ok(/^Track: /.test(await label()), 'moving right shows a tracking line', await label());
  await shot('mw200-3-tt');
  await keys('25'); await keys('5');
  let c = await last('circle');
  ok((await all()).length === before + 1 && near(c.cx, 175, 1e-9) && near(c.cy, 30, 1e-9) && near(c.r, 5), 'the center is 25 to the right of the corner', c);
  ok(await page.evaluate(() => !(window.cadcraft.view.state.track?.acquired || []).length), 'the tracking mark is gone');

  console.log('== 4. LINE, .X, the end of one line, the midpoint of another');
  await typeCmd('L'); await keys('.x');
  ok(/^\.X of/.test(await prompt()), 'the prompt says "of"', await prompt());
  await click(10.2, 79.8);
  ok(/need Y/.test(await prompt()), 'then "(need Y)"', await prompt());
  await click(50.2, 10.1);
  let fp = await page.evaluate(() => window.cadcraft.engine.lastPoint);
  ok(fp && near(fp.x, 10, 1e-9) && near(fp.y, 10, 1e-9), 'the first point has the X of the end and the Y of the midpoint', fp);
  await keys('#25,30'); await keys('');
  l = await last('line');
  ok(near(l.x1, 10, 1e-9) && near(l.y1, 10, 1e-9), 'and the line starts there', l);

  console.log('== 5. LINE, TK: a point, up 10, right 20');
  await typeCmd('L'); await keys('TK');
  await click(105, 45);
  const p0 = await page.evaluate(() => window.cadcraft.engine.lastPoint);
  await move(105.8, 55);
  await shot('mw200-4-tk');
  await keys('10');
  await move(118, 55.9);
  await keys('20');
  ok(/Next point/.test(await prompt()), 'TRACKING goes on asking', await prompt());
  await keys('');
  fp = await page.evaluate(() => window.cadcraft.engine.lastPoint);
  ok(fp && near(fp.x, p0.x + 20, 1e-9) && near(fp.y, p0.y + 10, 1e-9), 'the line starts 20 right and 10 up from the first point', { p0, fp });
  await keys('#140,75'); await keys('');
  await shot('mw200-5-after');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
const real = problems.filter((p) => !/favicon|ERR_|net::/.test(p));
ok(!real.length, 'no page errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
