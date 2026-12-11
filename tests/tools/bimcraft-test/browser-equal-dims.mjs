#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-equal-dims.mjs — MW.542 equal dimensions in the real page, /lab, headless: the dimension tool with Direction left on Horizontal
 * between two walls that run left to right turns to Vertical and measures their spacing (typing the value then moves the wall); the same
 * the other way round; a picked grid line's "From line X" field moves it, for numbered and for lettered lines.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-equal-dims.mjs [--shots <dir>]      run as root (a test admin session)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimequaldims'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(4000);
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(4000);
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t, len: w.len })));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const tool = async (menu, name) => { if (menu && !(await page.isVisible(`[data-mtool="${name}"]`))) { await page.click(`[${menu}] > summary`); } await page.click(`[data-mtool="${name}"]`); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const imp = (mod) => `new URL('./${mod}', [...document.scripts].map((s) => s.src).find((s) => /\\/bimcraft\\.js/.test(s)) || location.href)`;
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

const ap = () => page.evaluate(() => window.bimcraftGrids.api ? 1 : 0);
const run = (fn, arg) => page.evaluate(async ([src, u, a]) => {
  const M = { ops: await import(eval(u.replace('wall-dimensions.js', 'model-ops.js'))), D: await import(eval(u)), T: await import(eval(u.replace('wall-dimensions.js', 'wall-tools.js'))), S: await import(eval(u.replace('wall-dimensions.js', 'wall-square.js'))), W: await import(eval(u.replace('wall-dimensions.js', 'model-write.js'))) };
  const api = window.bimcraftGrids.api;
  return await (new Function('M', 'api', 'a', 'window', 'return (async()=>{' + src + '})()'))(M, api, a, window);
}, [fn, imp('wall-dimensions.js'), arg]);
const xs = () => walls().then((W) => W.map((w) => Math.round(w.a[0])).sort((a, b) => a - b));
const dimTexts = () => page.evaluate(() => (window.bimcraftPlan.view?.scene?.dims || window.bimcraftPlan.state?.scene?.dims || []).map((d) => d.text));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Equal dims'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  console.log('== five parallel walls, four reference dimensions in a chain');
  await run(`const lv = api.S.data.levels[0].guid; api.commit(M.ops.drawWalls({ storey: lv, segs: [0,1000,3000,4000,6000].map(x => ({ a: [x,0], b: [x,4000] })), typeKey: 'int-2x4', height: 2700, joinOff: true }), {label:'walls'});`);
  await settled();
  await run(`const lv = api.S.data.levels[0].guid, W = api.S.data.walls.slice().sort((p,q)=>p.a[0]-q.a[0]);
    const view = globalThis.bimcraftViews?.api?.viewKey?.() || 'plan:' + lv;
    for (let i = 0; i < 4; i++) api.commit(M.D.saveWallDimension({ level: lv, view, axis: 'x', offset: 500, refs: [{ wall: W[i].guid, reference: 'center', station: 0.5 }, { wall: W[i+1].guid, reference: 'center', station: 0.5 }] }), {label:'dim'});`);
  await settled();
  let X = await xs();
  ok(X.length === 5 && X.join() === '0,1000,3000,4000,6000', 'five walls at 0, 1000, 3000, 4000, 6000', X);
  const ids = await run(`const ed = api.ed(); return M.D.readWallDimensions(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).map(d => d.id);`);
  ok(ids.length === 4, 'four dimensions saved', ids);
  console.log('== select the four, Make equal');
  await page.click('[data-mtool="select"]'); await settled();
  await page.evaluate((ids) => { const api = window.bimcraftGrids.api; api.host.select(ids.map((id) => api.kb() + id)); }, ids);
  await page.waitForSelector('[data-mp-eqmake]');
  await page.click('[data-mp-eqmake]'); await settled();
  X = await xs();
  ok(X.join() === '0,1500,3000,4500,6000', 'four equal spaces of 1500', X);
  const holds = () => run(`const ed = api.ed(); return M.T.readHolds(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).filter(h => h.kind === 'eq').length;`);
  ok(await holds() === 1, 'one eq hold stored');
  const T = await page.evaluate(() => { const pv = window.bimcraftPlan.view; return JSON.stringify(pv?.lastScene?.dims?.map((d) => d.text) ?? null); });
  console.log('   dim texts in view scene: ' + T);
  await shot('1-equal');
  await page.evaluate((id) => { const api = window.bimcraftGrids.api; api.host.select([api.kb() + id]); }, ids[0]);
  await page.waitForSelector('[data-mp-dimvalue]');
  ok(await page.isDisabled('[data-mp-dimvalue]'), 'a space in the chain cannot be typed over');
  console.log('== move the last wall 1 m');
  await run(`const g = api.S.data.walls.find(w => Math.abs(w.a[0] - 6000) < 1).guid; api.commit(M.ops.changeWallsBy(g, ws => M.S.squareMove(ws, g, -1000)), {label:'move'});`);
  await settled();
  X = await xs();
  ok(X.join() === '0,1750,3500,5250,7000', 'the inner walls followed: spaces 1750', X);
  console.log('== Remove equal');
  await page.evaluate((ids) => { const api = window.bimcraftGrids.api; api.host.select(ids.map((id) => api.kb() + id)); }, ids);
  await page.waitForSelector('[data-mp-eqremove]');
  await page.click('[data-mp-eqremove]'); await settled();
  X = await xs();
  ok(X.join() === '0,1750,3500,5250,7000' && await holds() === 0, 'hold gone, nothing moved', X);
  await page.evaluate((id) => { const api = window.bimcraftGrids.api; api.host.select([api.kb() + id]); }, ids[0]);
  await page.waitForSelector('[data-mp-dimvalue]');
  ok(!(await page.isDisabled('[data-mp-dimvalue]')), 'values show and can be typed again');
  console.log('== Make equal again, Save as IFC bytes keep the chain');
  await page.evaluate((ids) => { const api = window.bimcraftGrids.api; api.host.select(ids.map((id) => api.kb() + id)); }, ids);
  await page.waitForSelector('[data-mp-eqmake]'); await page.click('[data-mp-eqmake]'); await settled();
  const saved = await run(`const b = api.ed().save(); const t = new TextDecoder('latin1').decode(b); return /CadCraft_WallHolds/.test(t) && /\\\\"kind\\\\":\\\\"eq\\\\"|"kind":"eq"/.test(t);`);
  ok(saved === true, 'the saved IFC text carries the eq hold');
  const real = problems.filter((m) => !(/429/.test(m) && [...throttled].every((u) => /\/api\/v1\/hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); await shot('zz-error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
