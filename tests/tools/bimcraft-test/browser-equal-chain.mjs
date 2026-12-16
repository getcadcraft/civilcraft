#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-equal-chain.mjs: MW.323 Equal on a chain of dimensions from a wall end through three window centers to the other wall end, in the
 * real page (/lab/bimcraft, headless): Make equal slides the windows, the plan shows EQ, lengthening the wall spreads them again, a window
 * moved by hand is refused in words, a pinned window is named, "Value and EQ" reads like 1200 EQ, Remove equal frees them; then four grid lines.
 *   flock /var/lock/cadcraft-lab-browser.lock timeout 900 node tools/bimcraft-test/browser-equal-chain.mjs [--shots <dir>]
 */
import os from 'node:os';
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
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, locale: 'en-US' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) problems.push('console: ' + m.text()); });
// a 404 on an add-on's language or help file for the site's language (zh has no print3d / electrical file) is a gap of that add-on, not of this page: any other 404 still fails
page.on('response', (r) => { if (r.status() === 404 && !/\/(lang\/[\w-]+\.json|help\/help\.[\w-]+\.js)(\?|$)/.test(r.url())) problems.push('404: ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
const missing = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); if (r.status() === 404) missing.add(new URL(r.url()).pathname); });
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
  await page.fill('[data-new-name]', 'Equal chain'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]').click()); await page.waitForTimeout(600);
  const U = `const u = (f) => new URL('./' + f, [...document.scripts].map(s=>s.src).find(s=>s.includes('/bimcraft.js'))).href; const MO = await import(u('model-openings.js')); const PIN = await import(u('pin.js')); const G = await import(u('model-grids.js'));`;
  console.log('== a wall 8000 long, three windows at uneven places, a chain of four dimensions');
  await run(U + `const lv = api.S.data.levels[0].guid;
    api.commit(M.ops.drawWalls({ storey: lv, segs: [{ a: [0,0], b: [8000,0] }], typeKey: 'int-2x4', height: 2700, joinOff: true }), {label:'wall'});`);
  await settled();
  await run(U + `const w = api.S.data.walls[0];
    for (const off of [700, 3000, 5200]) api.commit(M.ops.placeOpening({ wall: w.guid, typeKey: MO.WINDOW_TYPES[0].key, offset: off, width: 1000, height: 1200 }), {label:'window'});`);
  await settled();
  const offs = () => run(U + `const ed = api.ed(); return MO.readOpenings(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).map(o => Math.round(o.offset)).sort((a,b)=>a-b);`);
  await run(U + `const ed = api.ed(), wr = new M.W.ModelWriter(ed.W, ed.api, ed.mid), lv = api.S.data.levels[0].guid, w = api.S.data.walls[0];
    const os = MO.readOpenings(wr).sort((a,b)=>a.offset-b.offset), view = globalThis.bimcraftViews?.api?.viewKey?.() || 'plan:' + lv;
    const e = (st) => ({ wall: w.guid, reference: 'center', station: st, end: true }), refs = [e(0), ...os.map(o => ({ opening: o.guid, at: 'c' })), e(1)];
    for (let i = 0; i < 4; i++) api.commit(M.D.saveWallDimension({ level: lv, view, axis: 'aligned', offset: 600, refs: [refs[i], refs[i+1]] }), {label:'dim'});`);
  await settled();
  const ids = await run(`const ed = api.ed(); return M.D.readWallDimensions(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).map(d => d.id);`);
  ok(ids.length === 4 && (await offs()).join() === '700,3000,5200', 'four dimensions: wall end, three window centers, wall end; windows at 700, 3000, 5200', await offs());
  const select = async (list) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((l) => { const api = window.bimcraftGrids.api; api.host.select(l.map((id) => api.kb() + id)); }, list); };
  console.log('== 1. select the chain, Make equal');
  await select(ids);
  await page.waitForSelector('[data-mp-eqmake]');
  await page.click('[data-mp-eqmake]'); await settled();
  const o1 = await offs();
  ok(o1.join() === '1500,3500,5500', 'the windows slid to even spacing (centers 2000, 4000, 6000)', o1);
  let texts = await dimTexts();
  ok(texts.filter((x) => x === 'EQ').length === 4, 'the four segments read EQ', texts);
  await shot('1-equal');
  console.log('== display: Value and EQ');
  await select(ids);
  await page.waitForSelector('[data-mp-eqshow]');
  await page.selectOption('[data-mp-eqshow]', 'value-eq'); await settled();
  texts = await dimTexts();
  ok(texts.length === 4 && texts.every((x) => /2\s?000.*EQ|EQ/.test(x) && /\d/.test(x)), 'the texts read the number with EQ', texts);
  await shot('2-value-eq');
  await select(ids); await page.selectOption('[data-mp-eqshow]', 'eq'); await settled();
  console.log('== 2. lengthen the wall: the windows spread again');
  await run(`const w = api.S.data.walls[0]; api.commit(M.ops.changeWall(w.guid, { b: [10000, 0] }), {label:'longer'});`);
  await settled();
  const o2 = await offs();
  ok(o2.join() === '2000,4500,7000', 'the windows follow the end (centers 2500, 5000, 7500)', o2);
  console.log('== 3. drag the middle window: refused in words');
  const say0 = await page.textContent('[data-status]');
  await run(U + `const ed = api.ed(); const o = MO.readOpenings(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).sort((a,b)=>a.offset-b.offset)[1]; api.commit(M.ops.changeOpening(o.guid, { offset: 4000 }), {label:'drag'});`);
  await page.waitForTimeout(900);
  const say = await page.textContent('[data-status]');
  ok((await offs()).join() === '2000,4500,7000' && /Window/.test(say) && /equal/i.test(say) && /Remove equal/.test(say), 'refused, naming the window and the rule, offering Remove equal: ' + say.trim(), say);
  console.log('== 4. a pinned window');
  await run(U + `const ed = api.ed(); const o = MO.readOpenings(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).sort((a,b)=>a.offset-b.offset)[0]; api.commit(PIN.setPinned([o.guid], true), {label:'pin'}); globalThis.__pin = o.guid;`);
  await run(`const w = api.S.data.walls[0]; api.commit(M.ops.changeWall(w.guid, { b: [11000, 0] }), {label:'longer'});`);
  await page.waitForTimeout(900);
  const say2 = await page.textContent('[data-status]');
  ok((await offs()).join() === '2000,4500,7000' && /pinned/i.test(say2) && /Window/.test(say2), 'lengthening is refused and the pinned window is named: ' + say2.trim(), say2);
  await run(U + `api.commit(PIN.setPinned([globalThis.__pin], false), {label:'unpin'});`);
  await run(`const w = api.S.data.walls[0]; api.commit(M.ops.changeWall(w.guid, { b: [11000, 0] }), {label:'longer'});`);
  await settled();
  ok((await offs()).join() === '2250,5000,7750', 'unpinned, it works', await offs());
  console.log('== Save and reopen keeps the rule');
  const saved = await run(`const b = api.ed().save(); const t = new TextDecoder('latin1').decode(b); return /CadCraft_WallHolds/.test(t) && /mixed/.test(t);`);
  ok(saved === true, 'the saved IFC text carries the equal chain (mixed)');
  console.log('== Remove equal: nothing moves');
  await select(ids);
  await page.waitForSelector('[data-mp-eqremove]'); await page.click('[data-mp-eqremove]'); await settled();
  texts = await dimTexts();
  ok((await offs()).join() === '2250,5000,7750' && texts.every((x) => x !== 'EQ'), 'Remove equal: windows stay, the numbers return', texts);
  console.log('== 5. four grid lines');
  await run(U + `const lv = api.S.data.levels[0].guid; api.commit(G.placeGrid({ storey: lv, axes: [0, 3000, 4000, 9000].map((x, i) => ({ tag: String(i + 1), a: [x + 20000, -1000], b: [x + 20000, 5000] })) }), {label:'grid'});`);
  await settled();
  await run(U + `const lv = api.S.data.levels[0].guid, view = globalThis.bimcraftViews?.api?.viewKey?.() || 'plan:' + lv;
    const gl = (t) => ({ grid: t, near: [20000 + [0,3000,4000,9000][Number(t)-1], 2000] });
    for (const [a,b] of [['1','2'],['2','3'],['3','4']]) api.commit(M.D.saveWallDimension({ level: lv, view, axis: 'aligned', offset: 400, refs: [gl(a), gl(b)] }), {label:'dim'});`);
  await settled();
  const ids2 = (await run(`const ed = api.ed(); return M.D.readWallDimensions(new M.W.ModelWriter(ed.W, ed.api, ed.mid)).map(d => d.id);`)).slice(-3);
  const gxs = () => axes().then((l) => l.filter((x) => Number(x.tag) >= 1 && Number(x.tag) <= 4).sort((p, q) => Number(p.tag) - Number(q.tag)).map((x) => Math.round(x.a[0]) - 20000));
  await select(ids2);
  await page.waitForSelector('[data-mp-eqmake]'); await page.click('[data-mp-eqmake]'); await settled();
  ok((await gxs()).join() === '0,3000,6000,9000', 'grid lines 1 to 4: the two inner lines are spaced equally', await gxs());
  await run(U + `api.commit(G.changeGridAxis('4', { a: [32000, -1000], b: [32000, 5000], storey: api.S.data.levels[0].guid }), {label:'grid move'});`);
  await settled();
  ok((await gxs()).join() === '0,4000,8000,12000', 'last line moved to 12000: the inner lines follow', await gxs());
  await shot('3-grid');
  console.log('errors: ' + JSON.stringify(problems.slice(0, 5)));
  const real = problems.filter((p) => !/status of 429/.test(p)); ok(real.length === 0, 'no page errors (a 429 from the shared server is not counted)', real.slice(0, 3));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
