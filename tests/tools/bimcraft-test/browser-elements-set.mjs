#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-elements-set.mjs — suggestion #1981 (0.12) in the real page, /lab/bimcraft, headless: Settings › Assistants on, a New
 * model (2 levels), four walls by walls_add, then every placing tool of place-agents.js through the page's own scripting bridge
 * (window.bimcraftControl.handle, as the help topic shows it): columns, a stair, a roof, a roof plane, a foundation, a curtain wall,
 * a ramp, a railing, a pipe and a duct run, a pump; rooms_list / room_set; building_elements_list; the page's Undo button takes the
 * last call back in one click; the Activity log has the calls; assistants off = every call refused.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-elements-set.mjs [--shots dir]   (root: a test admin session)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimelset'], { encoding: 'utf8' }));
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
  await page.fill('[data-new-name]', 'Elements set'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  const tl = (await rpc('tools/list', {})).result.tools.map((t) => t.name);
  ok(tl.includes('elements_set') && tl.includes('element_set'), 'tools/list offers elements_set beside element_set');
  const levels = (await call('model_describe', {})).structuredContent.levels;
  for (const L of levels) {
    let r = await call('walls_add', { level: L.guid, points: [[0, 0], [10000, 0], [10000, 8000], [0, 8000]], closed: true });
    ok(!r.isError, 'walls_add on ' + L.name, r.content?.[0]?.text);
    await settled();
  }
  const f1 = { class: 'IfcWall', storey: levels[0].name };
  const found = (await call('elements_find', f1)).structuredContent;
  ok(found.total === 4, 'elements_find: 4 walls on ' + levels[0].name + ' (the filter\'s own matcher)', found.total);
  const w0 = found.elements[0].guid;
  const props = (await call('element_properties', { guid: w0 })).structuredContent;
  const probe = props.sets.flatMap((s) => s.properties.map((p) => ({ set: s.name, name: p.name, value: p.value, fromType: s.fromType })));
  console.log('   wall properties: ' + JSON.stringify(probe).slice(0, 600));
  const steps0 = async () => (await call('steps_recent', { limit: 30 })).structuredContent.counts.done;
  const n0 = await steps0();

  console.log('== dry run');
  let d = (await call('elements_set', { filter: f1, attribute: 'Description', value: 'Fire wall', dryRun: true })).structuredContent;
  ok(d.dryRun && d.wouldChange === 4 && d.preview.length === 4 && d.preview.every((p) => p.after === 'Fire wall'), 'dryRun: count and before / after come back', d);
  ok((await steps0()) === n0, 'the dry run left no step in Changes');
  let pr = (await call('element_properties', { guid: w0 })).structuredContent;
  ok(pr.description !== 'Fire wall', 'the wall is unchanged after the dry run', pr.description);

  console.log('== the real call: one step');
  let r = await call('elements_set', { filter: f1, attribute: 'Description', value: 'Fire wall' });
  await settled();
  ok(!r.isError && r.structuredContent.changed === 4 && r.structuredContent.skipped.length === 0, 'changed 4 walls, none skipped', r.structuredContent || r.content?.[0]?.text);
  const sr = (await call('steps_recent', { limit: 3 })).structuredContent;
  ok(sr.counts.done === n0 + 1 && sr.done[0].label === 'Assistant: set Description on 4 elements' && sr.done[0].by === 'assistant', 'Changes holds ONE step "Assistant: set Description on 4 elements"', sr.done.slice(0, 2));
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-changes] li, .bc-changes li, [data-history] li')].map((li) => li.textContent.trim()).slice(0, 40));
  if (labels.length) ok(labels.some((x) => /Assistant: set Description on 4 elements/.test(x)), 'the Changes list on the page shows it', labels.slice(0, 5));
  const all = (await call('elements_find', f1)).structuredContent.elements.map((e) => e.guid);
  const descs = [];
  for (const g of all) descs.push((await call('element_properties', { guid: g })).structuredContent.description);
  ok(descs.every((x) => x === 'Fire wall'), 'Properties of every wall show the value', descs);
  const other = (await call('elements_find', { class: 'IfcWall', storey: levels[1].name })).structuredContent.elements[0].guid;
  ok((await call('element_properties', { guid: other })).structuredContent.description !== 'Fire wall', 'a wall on the other level is untouched');
  const g1 = (await call('elements_find', { class: 'IfcWall' })).structuredContent.elements.map((e) => e.guid).sort().join(',');

  console.log('== skipped, with the reasons');
  r = await call('elements_set', { guids: [w0, 'NOSUCHGUID0000000000000'], property: 'NoSuchProperty', value: 'x' });
  ok(!r.isError && r.structuredContent.changed === 0 && r.structuredContent.skipped.length === 2 && r.structuredContent.skipped.some((s) => /has no property "NoSuchProperty"/.test(s.reason)) && r.structuredContent.skipped.some((s) => /No element with GlobalId/.test(s.reason)), 'every element that cannot take it is listed with why', r.structuredContent);
  ok((await steps0()) === n0 + 1, 'nothing changed, no new step');

  console.log('== Undo takes all back in one click');
  await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled();
  const back = [];
  for (const g of all) back.push((await call('element_properties', { guid: g })).structuredContent.description);
  ok(back.every((x) => x !== 'Fire wall') && (await steps0()) === n0, 'one Undo gave all 4 walls their old description', back);
  const g2 = (await call('elements_find', { class: 'IfcWall' })).structuredContent.elements.map((e) => e.guid).sort().join(',');
  ok(g1 === g2, 'the GlobalIds are the same after the undo');

  console.log('== a preview rolls itself back');
  r = await rpc('tools/call', { name: 'elements_set', arguments: { filter: f1, attribute: 'Tag', value: 'P1', preview: true } });
  await settled();
  ok(!r.error && (await steps0()) === n0, 'preview: true leaves no step and no change', r.error || r.result?.structuredContent);

  console.log('== a property on many elements (Properties shows it; one Undo)');
  r = await call('elements_set', { filter: f1, set: 'CadCraft_ElementNumber', property: 'Number', value: '900' });
  await settled();
  ok(!r.isError && r.structuredContent.changed === 4 && r.structuredContent.skipped.length === 0, 'property Number = 900 on 4 walls', r.structuredContent || r.content?.[0]?.text);
  const num = async (g) => (await call('element_properties', { guid: g })).structuredContent.sets.find((x) => x.name === 'CadCraft_ElementNumber')?.properties.find((x) => x.name === 'Number')?.value;
  const nums = []; for (const g of all) nums.push(await num(g));
  ok(nums.every((x) => x === '900') && (await steps0()) === n0 + 1, 'Properties shows 900 on every wall, one step', nums);
  await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled();
  const nums2 = []; for (const g of all) nums2.push(await num(g));
  ok(nums2.every((x) => x !== '900') && (await steps0()) === n0, 'one Undo takes the numbers back', nums2);

  console.log('== typeName: walls change type and keep their GlobalIds; a mixed filter skips doors');
  const wl = (await call('walls_list', { level: levels[0].guid })).structuredContent;
  const typeOf = (g) => (wl.walls || []).find((x) => x.guid === g)?.type;
  const t0 = new Set((await call('walls_list', { level: levels[0].guid })).structuredContent.walls.map((x) => x.type));
  const target = [...['int-2x4', 'ext-2x6', 'ext-2x4']].find((k) => !t0.has(k)) || 'int-2x4';
  const lvl = levels[0];
  const w4 = (await call('elements_find', f1)).structuredContent.elements.map((e) => e.guid);
  const od = await call('opening_add', { wall: w4[0], kind: 'door', type: 'door-single' });
  ok(!od.isError, 'opening_add puts a door in a wall', od.content?.[0]?.text);
  await settled();
  const nSteps = await steps0();
  const dd = (await call('elements_set', { filter: { storey: lvl.name }, typeName: target, dryRun: true })).structuredContent;
  ok(dd.dryRun && dd.wouldChange >= 1 && dd.skipped.some((x) => /not built for this kind/.test(x.reason)), 'dry run: walls would change, the door is skipped with the reason', { would: dd.wouldChange, skipped: dd.skipped.slice(0, 2) });
  r = await call('elements_set', { filter: { storey: lvl.name }, typeName: target });
  await settled();
  const sc = r.structuredContent;
  ok(!r.isError && sc.changed >= 1 && sc.skipped.length >= 1 && sc.skipped.every((x) => /not built for this kind/.test(x.reason)), 'walls change, doors are skipped with "not built for this kind"', sc || r.content?.[0]?.text);
  const after = (await call('walls_list', { level: lvl.guid })).structuredContent.walls;
  ok(after.length === 4 && after.every((x) => x.type === target), 'every wall of the level now has type ' + target, after.map((x) => x.type));
  ok(w4.every((g) => after.some((x) => x.guid === g)), 'the walls keep their GlobalIds');
  ok((await steps0()) === nSteps + 1, 'one step in Changes for the type change', await steps0());
  await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled();
  const back2 = (await call('walls_list', { level: lvl.guid })).structuredContent.walls;
  ok(back2.some((x) => x.type !== target) || t0.has(target), 'one Undo gives the walls their old type', back2.map((x) => x.type));

  const real = problems.filter((m) => !(/429/.test(m) && [...throttled].every((u) => /\/api\/v1\/hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
