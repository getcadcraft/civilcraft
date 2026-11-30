#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-track.mjs — object snap tracking on BimCraft's plan in the lab (0.12, suggestion #1976), headless: the model bar's
 * Tracking button, a wall corner acquired by resting on it, a wall started on its tracking line by a typed length, a wall ended
 * where a line down from the last point crosses another acquired point's line, F11, and a drafting line placed the same way.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-track.mjs [--shots <dir>]   (root)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimtrack'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.otrack'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ a: w.a, b: w.b })));
const acquired = () => page.evaluate(() => window.bimcraftTrack.tracker.acquired.map((p) => p.slice()));
const hit = () => page.evaluate(() => { const h = window.bimcraftTrack.tracker.hit; return h ? { kind: h.kind, p: h.p, from: h.from } : null; });
const near = (p, x, y, e = 0.5) => p && Math.abs(p[0] - x) <= e && Math.abs(p[1] - y) <= e;
const hasWall = (W, a, b) => W.some((w) => (near(w.a, ...a) && near(w.b, ...b)) || (near(w.a, ...b) && near(w.b, ...a)));
const typeLen = async (s) => { for (const ch of s) await page.keyboard.press(ch); await page.keyboard.press('Enter'); await settled(); };
const t0 = Date.now();
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Track'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="wall"]');
  for (const [x, y] of [[0, 0], [5000, 0], [5000, 3000], [0, 3000], [0, 0]]) { await planClick(x, y); await settled(); }
  await page.keyboard.press('Escape'); await settled();
  ok((await walls()).length === 4, 'a room of four walls to track from');

  console.log('== the switch');
  ok(await page.getAttribute('[data-model-otrack]', 'aria-pressed') === 'false', 'Tracking is off at first (as CadCraft\'s F11)');
  await page.click('[data-model-otrack]');
  ok(await page.getAttribute('[data-model-otrack]', 'aria-pressed') === 'true', 'the Tracking button turns it on');
  ok(await page.evaluate(() => localStorage.getItem('bimcraft.otrack')) === '1', 'and it is remembered');

  console.log('== Wall: acquire a corner, start a wall 2000 along its tracking line (typed)');
  await page.click('[data-mtool="wall"]'); await settled();
  await hover(5000, 3000); await page.waitForTimeout(700);
  let A = await acquired();
  ok(A.length === 1 && near(A[0], 5000, 3000), 'resting on the corner acquires it', A);
  await hover(6500, 3000 + 25);
  let H = await hit();
  ok(H && H.kind === 'one' && near(H.p, 6500, 3000) && near(H.from, 5000, 3000), 'the pointer is pulled onto the dotted line level with the corner', H);
  await shot('1-wall-tracking-line');
  await typeLen('2000');
  let S = await page.evaluate(() => window.bimcraftPlan.state.chain?.points.map((p) => p.slice()));
  ok(S && near(S[0], 7000, 3000), 'the typed 2000 starts the wall 2000 from the corner along the line', S);

  console.log('== Wall: end where the line down from the last point crosses another corner\'s line');
  await hover(5000, 0); await page.waitForTimeout(700);
  A = await acquired();
  ok(A.length === 2 && A.some((p) => near(p, 5000, 0)), 'a second corner acquired', A);
  await hover(7000 - 20, 0 + 25);
  H = await hit();
  ok(H && H.kind === 'two' && near(H.p, 7000, 0), 'two dotted lines cross under the pointer: (7000, 0)', H);
  await shot('2-wall-two-lines');
  const [cx, cy] = await at(7000 - 20, 0 + 25);
  await page.mouse.click(cx, cy); await settled();
  await page.keyboard.press('Escape'); await settled();
  let W = await walls();
  ok(W.length === 5 && hasWall(W, [7000, 3000], [7000, 0]), 'the new wall runs from (7000, 3000) to (7000, 0) exactly', W.slice(4));

  console.log('== another tool forgets the points; F11 over the plan switches tracking');
  await page.click('[data-mtool="select"]'); await settled();
  ok((await acquired()).length === 0, 'changing the tool drops the acquired points');
  await hover(2500, 1500);
  await page.keyboard.press('F11');
  ok(await page.getAttribute('[data-model-otrack]', 'aria-pressed') === 'false', 'F11 over the plan turns it off');
  await page.keyboard.press('F11');
  ok(await page.getAttribute('[data-model-otrack]', 'aria-pressed') === 'true', 'and on again');

  console.log('== drafting Line: a typed length along the tracking line, then a crossing');
  await page.evaluate(() => { const d = document.querySelector('[data-annot-tools]'); if (d) d.open = true; });
  await page.click('[data-mtool="dline"]'); await settled();
  await hover(0, 3000); await page.waitForTimeout(700);
  await hover(0 - 25, 4200);
  H = await hit();
  ok(H && H.kind === 'one' && near(H.p, 0, 4200), 'Line: the pointer on the vertical line through the acquired corner', H);
  await typeLen('1000');
  const D = await page.evaluate(() => window.bimcraftDrafting.state.pts.map((p) => p.slice()));
  ok(D.length === 1 && near(D[0], 0, 4000), 'the line starts 1000 above the corner', D);
  await hover(5000, 3000); await page.waitForTimeout(700);
  await hover(5000 + 20, 4000 - 25);
  H = await hit();
  ok(H && near(H.p, 5000, 4000), 'its end: above (5000, 3000), level with the start', H);
  await shot('3-line-tracking');
  const [lx, ly] = await at(5000 + 20, 4000 - 25);
  await page.mouse.click(lx, ly); await settled();
  const items = await page.evaluate(() => window.bimcraftDrafting.api.items().map((d) => d.pts));
  ok(items.some((pts) => pts.length === 2 && near(pts[0], 0, 4000) && near(pts[1], 5000, 4000)), 'a drafting line from (0, 4000) to (5000, 4000)', items);

  console.log('== off: nothing changes');
  await page.keyboard.press('Escape');
  await page.click('[data-model-otrack]');
  await page.click('[data-mtool="wall"]'); await settled();
  await hover(5000, 3000); await page.waitForTimeout(700);
  await hover(6500, 3000 + 25);
  ok((await acquired()).length === 0 && (await hit()) === null, 'with Tracking off nothing is acquired or tracked');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
const real = problems.filter((p) => !/favicon|ERR_|net::/.test(p));
ok(!real.length, 'no page errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
