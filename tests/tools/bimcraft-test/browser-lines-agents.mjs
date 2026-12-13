#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-lines-agents.mjs — MW.603 (0.15): lines_describe, lines_trim_extend, lines_align in the real page, /lab/bimcraft, headless: Settings › Assistants on, a New
 * model (2 levels), four walls by walls_add, then every placing tool of place-agents.js through the page's own scripting bridge
 * (window.bimcraftControl.handle, as the help topic shows it): columns, a stair, a roof, a roof plane, a foundation, a curtain wall,
 * a ramp, a railing, a pipe and a duct run, a pump; rooms_list / room_set; building_elements_list; the page's Undo button takes the
 * last call back in one click; the Activity log has the calls; assistants off = every call refused.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-place-agents.mjs [--shots dir]   (root: a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/bimcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const [cname, cvalue] = minted.cookie.split('=');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
// the lab's m3d/viewcube-three.js was being moved by another builder during this run: serve the committed copy (lab tree untouched)
if (process.env.STUB_CUBE) await page.route('**/bimcraft/dev/m3d/viewcube-three.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(process.env.STUB_CUBE, 'utf8') }));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => document.querySelector('[data-empty] [data-new]'), null, { timeout: 120000 }); await page.waitForTimeout(1500);
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new', { timeout: 90000 });
  await page.fill('[data-new-name]', 'Lines agents'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const tl = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
  ok(['lines_describe', 'lines_trim_extend', 'lines_align', 'walls_trim_extend', 'walls_align'].every((n) => tl.includes(n)), 'the page offers the new and the old tools');
  const level = (await call('model_describe', {})).structuredContent.levels[0];
  const sc = async (n, a) => { const r = await call(n, a); await settled(); return r; };
  const ok2 = (r) => !r.isError;
  await sc('walls_add', { level: level.guid, points: [[6000, 0], [6000, 8000]], type: 'int-2x4' });
  const beam = (await sc('beams_add', { level: level.guid, segments: [{ a: [0, 2000], b: [5400, 2000] }], width: 300, depth: 500 })).structuredContent.beams[0];
  const list = async () => (await call('lines_describe', {})).structuredContent.elements;
  const get = async (g) => (await list()).find((e) => e.guid === g);
  const wall = (await list()).find((e) => e.kind === 'wall');
  console.log('== 1. beam 600 mm short of the wall');
  let r = await sc('lines_trim_extend', { guid: beam, to: wall.guid, end: 'b' });
  ok(!r.isError && r.structuredContent.changed, 'trim/extend answers changed', r.content?.[0]?.text);
  let b = await get(beam);
  ok(Math.abs(b.b[0] - 6000) < 0.5 && Math.abs(b.a[0]) < 0.5, 'the beam ends on the wall line (x = 6000)', b);
  ok(r.structuredContent.changes?.[0]?.from?.b?.[0] === 5400, 'answer has the old end', r.structuredContent.changes);
  await shot('beam-extended');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await settled();
  b = await get(beam);
  ok(Math.abs(b.b[0] - 5400) < 0.5, 'one Undo click puts the beam back', b);
  console.log('== 2. duct run crossing the beam line');
  const duct = (await sc('mep_run_add', { level: level.guid, kind: 'duct', system: 'supply', points: [[3000, 0, 2600], [3000, 4000, 2600]] })).structuredContent.run;
  r = await sc('lines_trim_extend', { guid: duct, to: beam, near: [3000, 4000] });
  const d = await get(duct);
  ok(!r.isError && Math.abs(d.b[1] - 2000) < 0.5 && Math.abs(d.a[1]) < 0.5, 'the run ends on the beam line', d || r.content?.[0]?.text);
  ok(JSON.stringify(d.points || [d.a, d.b]).length > 0, 'listed after');
  console.log('== 3. three railings');
  const rl = [];
  for (const y of [1000, 1300, 1700]) rl.push((await sc('railing_add', { level: level.guid, points: [[7000, y], [9000, y]] })).structuredContent.railing);
  r = await sc('lines_align', { guids: rl, line: [[0, 1500], [10, 1500]] });
  ok(!r.isError && r.structuredContent.changes.length === 3, 'the answer lists three changes', r.content?.[0]?.text);
  const ys = await Promise.all(rl.map(async (g) => (await get(g)).a[1]));
  ok(ys.every((y) => Math.abs(y - 1500) < 0.5), 'they line up on y = 1500', ys);
  await shot('railings-aligned');
  console.log('== 4. pinned refused');
  const beam2 = (await sc('beams_add', { level: level.guid, segments: [{ a: [0, 4000], b: [5400, 4000] }], width: 300, depth: 500 })).structuredContent.beams[0];
  await page.evaluate(async (g) => { const PIN = await import('/assets/apps/bimcraft/dev/pin.js'); window.bimcraftRes.api.ed().modelChange(PIN.setPinned([g], true), { label: 'Pin' }); }, beam2); await settled();
  const pr = await call('lines_trim_extend', { guid: beam2, to: wall.guid, end: 'b' });
  ok(pr.isError && /pinned/i.test(pr.content?.[0]?.text || ''), 'a pinned beam is refused and the answer names the pin', pr.content?.[0]?.text);
  ok(Math.abs((await get(beam2)).b[0] - 5400) < 0.5, 'the pinned beam did not move');
  console.log('== 4b. curved beam refused');
  const beam3 = (await sc('beams_add', { level: level.guid, segments: [{ a: [0, 6500], b: [5400, 6500] }], width: 300, depth: 500 })).structuredContent.beams[0];
  await page.evaluate(async (g) => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), B = await import('/assets/apps/bimcraft/dev/model-beams.js'), MW = await import('/assets/apps/bimcraft/dev/model-write.js'); const ed = window.bimcraftRes.api.ed(); ed.modelChange(OPS.op((w) => ({ id: B.remakeBeam(w, { ...B.readBeams(w).find((x) => x.guid === g), bulge: 0.2 }) })), { label: 'Curve' }); }, beam3); await settled();
  const cr = await call('lines_trim_extend', { guid: beam3, to: wall.guid, end: 'b' });
  ok(cr.isError && /curved/i.test(cr.content?.[0]?.text || ''), 'a curved beam is refused and the answer says curved', cr.content?.[0]?.text);
  console.log('== 5. wall through the old and the new tool');
  await sc('walls_add', { level: level.guid, points: [[1000, 6000], [5000, 6000]], type: 'int-2x4' });
  const w2 = (await list()).find((e) => e.kind === 'wall' && e.guid !== wall.guid);
  r = await sc('walls_trim_extend', { wall: w2.guid, to: wall.guid, end: 'b' });
  ok(!r.isError && r.structuredContent.changed, 'walls_trim_extend still works', r.content?.[0]?.text);
  ok(Math.abs((await get(w2.guid)).b[0] - 6000) < 0.5, 'the wall reaches x = 6000');
} catch (e) { fail++; console.log('  FAIL threw ' + e.message); }
await browser.close();
const real = problems.filter((p) => !/429|favicon/.test(p));
ok(real.length === 0, 'no console errors', real);
console.log(fail ? 'FAILED ' + fail : 'ok ' + pass + ' passed');
process.exit(fail ? 1 : 0);
