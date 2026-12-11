#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw255.mjs: the assistant's redo, recent steps, trim / extend, align and the regulations check in the real page, /lab, headless
 * (0.14 MW.255), and the person's own Align and lock (it shares the tool's function now):
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw255.mjs [--shots <dir>]
 * Run as root (a test admin session).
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw255'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'mw255'), [method, params, ++id]);
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };
const call = async (name, args = {}) => { const r = (await rpc('tools/call', { name, arguments: args })).result; await settled(); return { r, v: r?.structuredContent, text: r?.content?.[0]?.text || '' }; };
const toolNames = async () => ((await rpc('tools/list', {})).result?.tools || []).map((t) => t.name);
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t })));
const wall = async (g) => (await walls()).find((w) => w.guid === g);
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const frame = async (x0, y0, x1, y1) => { await page.evaluate((b) => window.bimcraftPlan.view.fit(b), { x0, y0, x1, y1 }); await page.waitForTimeout(300); };
const undoButton = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled(); };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Assistant steps'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== 5. the add-on is off');
  let names = await toolNames();
  ok(['redo', 'undo', 'steps_recent', 'walls_trim_extend', 'walls_align'].every((n) => names.includes(n)), 'tools/list has redo, steps_recent, walls_trim_extend, walls_align', names.filter((n) => /redo|steps|walls_/.test(n)));
  ok(!names.some((n) => /regulations/.test(n)), 'no regulations tool is listed with the add-on off');
  let x = await call('app_info');
  ok(x.v.regulations?.addon === 'off' && /add-on is off/.test(x.v.regulations.note), 'app_info says the add-on is off', x.v.regulations);

  console.log('== 1. walls_add, undo, redo, steps_recent');
  x = await call('walls_add', { points: [[0, 0], [6000, 0]] });
  const south = x.v.walls[0];
  await call('undo');
  ok(!(await wall(south)), 'undo took the wall');
  x = await call('steps_recent');
  ok(x.v.redo[0]?.label === 'Assistant: add 1 wall', 'steps_recent lists it as one redo can put back', x.v);
  x = await call('redo');
  ok(!x.r.isError && x.v.redone[0] === 'Assistant: add 1 wall' && !!(await wall(south)), 'redo: the wall is back', x.text);
  x = await call('steps_recent');
  ok(x.v.done[0]?.label === 'Assistant: add 1 wall' && x.v.done[0].by === 'assistant' && !x.v.redo.length, 'steps_recent lists the step', x.v);

  console.log('== 2. a T that stops short');
  x = await call('walls_add', { points: [[3000, 3000], [3000, 600]] });
  const stem = x.v.walls[0];
  await frame(-1500, -1500, 7500, 4500); await shot('mw255-1-short');
  x = await call('walls_trim_extend', { wall: stem, to: south, preview: true });
  ok(near((await wall(stem)).b[1], 600), 'a preview changes nothing', x.text.slice(0, 300));
  x = await call('steps_recent');
  ok(!x.v.redo.length, 'and leaves nothing for redo to apply', x.v);
  x = await call('walls_trim_extend', { wall: stem, to: south });
  ok(!x.r.isError && x.v.action === 'extended' && x.v.end === 'b' && x.v.by_mm === 600 && near((await wall(stem)).b[1], 0), 'walls_trim_extend: extended 600 mm to meet', x.text);
  await shot('mw255-2-met');
  await undoButton();
  ok(near((await wall(stem)).b[1], 600), 'the person\'s Undo once restores it', await wall(stem));

  console.log('== 3. a wall 50 mm off a grid line');
  x = await call('grid_add', { origin: [0, 8000], v: { count: 1 } });
  const t = (await wall(south)).t;
  x = await call('walls_add', { points: [[0, 8000 - 50 - t / 2], [4000, 8000 - 50 - t / 2]] });
  const top = x.v.walls[0];
  x = await call('walls_align', { wall: top, face: 'near', grid: 'A', lock: true });
  ok(!x.r.isError && x.v.moved_mm === 50 && x.v.locked && near((await wall(top)).a[1] + t / 2, 8000, 0.05), 'walls_align: the face is on the line, moved 50 mm, locked', x.text);
  await frame(-2500, 6000, 6500, 10000);
  await shot('mw255-3-locked');
  await planClick(2000, (await wall(top)).a[1]); await page.waitForTimeout(600);
  const props = await page.evaluate(() => document.querySelector('[data-mp-holds]')?.textContent || '');
  ok(/A/.test(props) && props.length > 5, 'Properties of that wall lists the lock to grid line A', props);
  await shot('mw255-4-lock-properties');
  await page.keyboard.press('Escape');
  await undoButton();
  ok(near((await wall(top)).a[1] + t / 2, 7950, 0.05), 'Undo once restores the wall and the lock', await wall(top));

  console.log('== the person\'s Align and lock still works (same function)');
  await frame(-2500, 6000, 6500, 10000);
  await page.click('[data-wall-tools] > summary'); await page.click('[data-mtool="walign"]'); await settled();
  await page.check('[data-wall-lock]');
  await planClick(-1000, 8000); await planClick(2000, (await wall(top)).a[1] + t / 2 - 10); await settled();
  ok(near((await wall(top)).a[1] + t / 2, 8000, 0.5), 'clicked grid line then wall face: the face is on the line', await wall(top));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  console.log('== 4. the add-on on, a pack ticked, a narrow exit door');
  x = await call('walls_add', { points: [[12000, 0], [16000, 0], [16000, 4000], [12000, 4000]], closed: true });
  const exit = (await walls()).find((w) => near(w.a[1], 0) && near(w.b[1], 0) && Math.min(w.a[0], w.b[0]) >= 11999);
  x = await call('opening_add', { wall: exit.guid, kind: 'door', width: 600 });
  const door = x.v.door;
  ok(!!door, 'a 600 mm door in a room\'s outside wall', x.text);
  await page.waitForFunction(() => window.ccAddons?.list().some((a) => a.id === 'regs'));
  await page.evaluate(() => window.ccAddons.loader.setEnabled('regs', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'regs')?.state === 'active');
  await page.waitForTimeout(1500);
  ok(!(await toolNames()).includes('addon_regs_regulations_check'), 'on but not yet allowed: not listed');
  x = await call('app_info');
  ok(x.v.regulations?.addon === 'on' && x.v.regulations.tool === null && /not allowed yet/.test(x.v.regulations.note), 'app_info says where the person allows it', x.v.regulations);
  await page.click('[data-settings-open]');
  if (await page.isVisible('[data-settings-tab="general"]')) await page.click('[data-settings-tab="general"]');
  await page.waitForSelector('[data-bc-addon-grant="regs"]', { state: 'attached' });
  // Settings shows one section at a time: pick sections in its list until the add-on tools are on screen (as a person does)
  const sections = await page.$$('.shell-sec-nav button');
  for (const b of sections) { if (await page.isVisible('[data-bc-addon-grant="regs"]')) break; if (await b.isVisible()) await b.click(); }
  await page.check('[data-bc-addon-grant="regs"]');
  await shot('mw255-5-grant');
  await page.evaluate(() => document.querySelector('[data-settings-close]')?.click());
  ok((await toolNames()).includes('addon_regs_regulations_check'), 'allowed in Settings: the tool is listed');
  x = await call('app_info');
  ok(x.v.regulations?.tool === 'addon_regs_regulations_check', 'and app_info names it', x.v.regulations);
  x = await call('addon_regs_regulations_check', {});
  const f = x.v?.findings?.find((q) => q.rule === 'door.egress.width.min' && q.elements.length === 1);
  ok(!x.r.isError && x.v.packs.some((p) => p.id === 'us-irc-2021') && !!f, 'it finds the egress door rule not met', x.text.slice(0, 600));
  ok(f && !!f.name && !!f.clause && f.source.pack && near(f.found.value, 549.2, 0.01) && near(f.limit.value, 812.8, 0.01) && f.elements[0] === door, 'with rule name, clause, pack, width found, limit and the door\'s GlobalId', f);
  x = await call('addon_regs_regulations_check', { elements: [door] });
  ok(x.v.findings.length >= 1 && x.v.findings.every((q) => q.elements.includes(door)), 'elements narrows it to the door', x.v?.findings?.length);
  x = await call('addon_regs_regulations_check', { storey: 'Nowhere' });
  ok(x.r.isError && /No level/.test(x.text), 'a level that is not there: refused', x.text);
  await frame(10000, -1500, 18000, 5500); await shot('mw255-6-door');

  console.log('== 5 again. switched off');
  await page.evaluate(() => window.ccAddons.loader.setEnabled('regs', false));
  await page.waitForTimeout(1000);
  ok(!(await toolNames()).includes('addon_regs_regulations_check'), 'the tool is gone');
  x = await call('app_info');
  ok(x.v.regulations?.addon === 'off', 'app_info says off again', x.v.regulations);

  const real = problems.filter((m) => !(/429/.test(m) && [...throttled].every((u) => /\/api\/v1\/hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); await shot('mw255-error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
