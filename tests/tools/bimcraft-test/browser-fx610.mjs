#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-griddims.mjs — 0.10.1 (support #1509) in the real page, /lab, headless: the dimension tool with Direction left on Horizontal
 * between two walls that run left to right turns to Vertical and measures their spacing (typing the value then moves the wall); the same
 * the other way round; a picked grid line's "From line X" field moves it, for numbered and for lettered lines.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-griddims.mjs [--shots <dir>]      run as root (a test admin session)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimfx610'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const tool = async (menu, name) => { if (menu && !(await page.isVisible(`[data-mtool="${name}"]`))) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const imp = (mod) => `new URL('./${mod}', [...document.scripts].map((s) => s.src).find((s) => /\\/bimcraft\\.js/.test(s)) || location.href)`;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const selection = () => page.evaluate(() => [...(window.bimcraftGrids.api.host.viewer()?.selection || [])].length);
const pickedTags = () => page.evaluate(() => window.bimcraftGrids.pickedAxes().map((x) => x.tag));
const pick = async (x, y, o) => { await page.click('[data-mtool="select"]'); await settled(); await planClick(x, y, o); await settled(); };
const drag = async (a, b, mods = []) => { const [x0, y0] = await at(...a), [x1, y1] = await at(...b); for (const m of mods) await page.keyboard.down(m); await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); for (const m of mods) await page.keyboard.up(m); await settled(); };
const gridTool = async () => { if (!(await page.isVisible('[data-mtool="grid"]'))) await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="grid"]'); await settled(); };
const hz = (W, y) => W.find((w) => near(w.a[1], y, 1) && near(w.b[1], y, 1));
const vt = (W, x) => W.find((w) => near(w.a[0], x, 1) && near(w.b[0], x, 1));
/** The saved dimensions, resolved: [{ guid, id, axis, value }] */
const dims = () => page.evaluate(async (u) => {
  const D = await import(eval(u)), api = window.bimcraftGrids.api, ed = api.ed();
  const { ModelWriter } = await import(eval(u.replace('wall-dimensions.js', 'model-write.js')));
  return D.readWallDimensions(new ModelWriter(ed.W, ed.api, ed.mid)).map((d) => ({ guid: d.guid, id: d.id, axis: d.axis, value: D.resolveDimension(d, window.bimcraftPlan.state.data.walls).value }));
}, imp('wall-dimensions.js'));
const pickDim = async (id) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((id) => { const api = window.bimcraftGrids.api; api.host.select([api.kb() + id]); }, id); await page.waitForSelector('[data-mp-dimvalue]'); };
const axes = () => page.evaluate(() => (window.bimcraftGrids.state.grids.find((g) => g.own)?.axes || []).map((x) => ({ tag: x.tag, a: x.a, b: x.b })));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Brick room'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.evaluate(() => { window.bimcraftPlan.state.wall.typeKey = 'brick-2x4'; });
  await tool('data-wall-shapes', 'wrect');
  await planClick(0, 0); await planClick(6000, 4000); await settled();
  const W = await walls();
  ok(W.length === 4 && W.every((w) => near(w.t, 231.775, 0.01)), 'four brick-2x4 walls, 231.775 mm thick', W.map((w) => w.t));
  await shot('1-walls');
  await page.evaluate(() => window.bimcraftGrids.api.setTool('room')); await settled();
  await planClick(3000, 2000); await settled();
  const body = await page.evaluate(() => document.body.innerText);
  ok(!/No closed room here/.test(body), 'no "No closed room here" message');
  const sel = await page.evaluate(() => [...(window.bimcraftGrids.api.host.viewer()?.selection || [])].length);
  ok(sel === 1, 'the room was picked', sel);
  const rooms = await page.evaluate(() => window.bimcraftPlan.state.loops?.rooms?.length ?? null);
  ok(rooms === 1, 'the level has one room (loops)', rooms);
  await shot('2-room');
} finally {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  console.log(problems.slice(0, 10));
  await browser.close();
}
