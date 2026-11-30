#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-place-agents.mjs — suggestion #1981 (0.12) in the real page, /lab/bimcraft, headless: Settings › Assistants on, a New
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimplace'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Place agents'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== the tools are offered on the page\'s bridge');
  const tl = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
  const NEW = ['columns_add', 'beams_add', 'footings_add', 'piles_add', 'stair_add', 'roof_add', 'roof_plane_add', 'foundation_add', 'curtain_wall_add', 'ramp_add', 'railing_add', 'mep_run_add', 'equipment_add', 'equipment_kinds_list', 'rooms_list', 'room_set', 'building_elements_list'];
  ok(NEW.every((n) => tl.includes(n)), 'tools/list has all ' + NEW.length + ' placing tools (' + tl.length + ' tools)', NEW.filter((n) => !tl.includes(n)));
  const level = (await call('model_describe', {})).structuredContent.levels[0];
  let r = await call('walls_add', { level: level.guid, points: [[0, 0], [10000, 0], [10000, 8000], [0, 8000]], closed: true });
  ok(!r.isError, 'walls_add draws the outside walls', r.content?.[0]?.text);
  r = await call('walls_add', { level: level.guid, points: [[6000, 0], [6000, 8000]], type: 'int-2x4' });
  await settled();

  const before = (await call('app_info', {})).structuredContent.elements;
  console.log('== each placing tool (the model had ' + before + ' elements)');
  const steps = [
    ['columns_add', { points: [[2000, 2000], [4000, 2000]], width: 300 }, (s) => s.columns.length === 2],
    ['beams_add', { segments: [{ a: [2000, 2000], b: [4000, 2000] }], material: 'steel', section: 'W12X26' }, (s) => s.beams.length === 1],
    ['footings_add', { points: [[2000, 2000], [4000, 2000]], kind: 'pad' }, (s) => s.footings.length === 2],
    ['piles_add', { points: [[3000, 5000]] }, (s) => s.piles.length === 1],
    ['stair_add', { start: [7000, 1000], angle: 90, kind: 'l' }, (s) => !!s.stair],
    ['roof_add', { style: 'gable-short', pitch: 30 }, (s) => !!s.roof],
    ['roof_plane_add', { points: [[0, -2000], [4000, -2000], [4000, 0], [0, 0]], pitch: 15, base: 2400 }, (s) => !!s.roofPlane],
    ['foundation_add', { kind: 'stemslab' }, (s) => !!s.foundation],
    ['curtain_wall_add', { a: [0, 9000], b: [6000, 9000], height: 2800 }, (s) => !!s.curtainWall && s.panels === 4],
    ['ramp_add', { start: [11000, 0], angle: 90, rise: 600 }, (s) => !!s.ramp],
    ['railing_add', { points: [[11000, 0], [11000, 7200]] }, (s) => !!s.railing],
    ['mep_run_add', { kind: 'pipe', system: 'cw', points: [[500, 500, 2600], [5000, 500, 2600], [5000, 4000, 2600]] }, (s) => !!s.run && s.parts >= 3],
    ['mep_run_add', { kind: 'duct', system: 'supply', shape: 'round', w: 250, points: [[500, 7000, 2700], [5000, 7000, 2700]] }, (s) => !!s.run],
    ['equipment_add', { kind: 'pump', at: [8000, 6000], tag: 'P-1' }, (s) => !!s.equipment && s.ports.length >= 2],
  ];
  for (const [name, args, check] of steps) {
    r = await call(name, { level: level.guid, ...args });
    await settled();
    ok(!r.isError && check(r.structuredContent), name + ' ' + JSON.stringify(args).slice(0, 90), r.isError ? r.content?.[0]?.text : r.structuredContent);
  }
  await shot('placed-plan');
  const list = (await call('building_elements_list', {})).structuredContent;
  const counts = Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.length]));
  ok(counts.columns === 2 && counts.beams === 1 && counts.footings === 2 && counts.piles === 1 && counts.stairs === 1 && counts.roofs === 1 && counts.roofPlanes === 1 && counts.foundations === 1 && counts.curtainWalls === 1 && counts.ramps === 1 && counts.railings === 1 && counts.runs === 2 && counts.equipment === 1, 'building_elements_list has them all', counts);
  // the page's own 3D model was rebuilt with them (app_info counts the elements the viewer loaded)
  const info = (await call('app_info', {})).structuredContent;
  ok(info.elements >= before + 25 && info.unsaved, 'the window\'s model holds them (' + info.elements + ' elements, unsaved changes)', info);

  console.log('== rooms');
  const rooms = (await call('rooms_list', {})).structuredContent;
  ok(rooms.total === 2 && rooms.rooms.every((x) => x.area_m2 > 10), 'rooms_list: two rooms with areas', rooms.rooms);
  r = await call('room_set', { guid: rooms.rooms[0].guid, name: 'Kitchen', number: '101' });
  await settled();
  const k = (await call('rooms_list', {})).structuredContent.rooms.find((x) => x.guid === rooms.rooms[0].guid);
  ok(!r.isError && k.name === 'Kitchen' && k.number === '101', 'room_set names and numbers it', k);

  console.log('== Undo, Activity, turning it off');
  await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled();
  const k2 = (await call('rooms_list', {})).structuredContent.rooms.find((x) => x.guid === rooms.rooms[0].guid);
  ok(k2.name !== 'Kitchen', 'the page\'s Undo button takes the room name back in one click', k2);
  await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled();
  const eq = (await call('building_elements_list', { kinds: ['equipment'] })).structuredContent.equipment.length;
  ok(eq === 0, 'one more click takes the pump away (one call = one step)', eq);
  const log = await page.evaluate(() => window.bimcraftControl.log.map((e) => e.tool + ':' + e.outcome));
  ok(['columns_add:ok', 'stair_add:ok', 'roof_add:ok', 'equipment_add:ok', 'room_set:ok'].every((x) => log.includes(x)), 'the Activity log has the calls', log.slice(-6));
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-changes] li, .bc-changes li, [data-history] li')].map((li) => li.textContent.trim()).slice(0, 40));
  if (labels.length) ok(labels.some((x) => /Assistant: add a stair/.test(x)), 'Changes lists "Assistant: add a stair"', labels.slice(0, 8));
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: false }));
  const off = await rpc('tools/call', { name: 'columns_add', arguments: { points: [[0, 0]] } });
  ok(off.error && /turned off in its Settings/.test(off.error.message), 'assistants off: the bridge refuses every call', off.error?.message);
  const real = problems.filter((m) => !(/429/.test(m) && [...throttled].every((u) => /\/api\/v1\/hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
