#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw492-element-numbers.mjs (MW.492, cases 1 to 5 and the wall schedule): in the real page, /lab/bimcraft. New model, three walls: 100001..3 in Properties;
 * the second deleted, another drawn: 100004; Find by number (with and without #) selects and the Properties block shows it; Save, reopen: same numbers,
 * the property set is in the file text; a file whose numbers are removed (a stand-in for another program's) is numbered on open, not marked changed;
 * the walls schedule has the Element number column.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-mw492-element-numbers.mjs [--shots dir]
 * was browser-elements-set.mjs — suggestion #1981 (0.12) in the real page, /lab/bimcraft, headless: Settings › Assistants on, a New
 * model (2 levels), four walls by walls_add, then every placing tool of place-agents.js through the page's own scripting bridge
 * (window.bimcraftControl.handle, as the help topic shows it): columns, a stair, a roof, a roof plane, a foundation, a curtain wall,
 * a ramp, a railing, a pipe and a duct run, a pump; rooms_list / room_set; building_elements_list; the page's Undo button takes the
 * last call back in one click; the Activity log has the calls; assistants off = every call refused.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-elements-set.mjs [--shots dir]   (root: a test admin session)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); } };
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
// --shim-jog: serve rsu-sheets.js with the jog menu's labels read late (a stand-in while another row's unfinished edit throws at load); the file on disk is not touched
if (process.argv.includes('--shim-jog')) await page.route('**/rsu-sheets.js*', async (route) => {
  const r = await route.fetch(); const body = (await r.text()).replace("t('input.cmd.section.' + k + 'jog')", "''");
  await route.fulfill({ response: r, body });
});
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ')));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'load', timeout: 90000 }); await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Numbers'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const levels = (await call('model_describe', {})).structuredContent.levels;
  const L0 = levels[0];
  const walls = async () => (await call('walls_list', { level: L0.guid })).structuredContent.walls;
  const numberOfGuid = async (g) => { const p = (await call('element_properties', { guid: g })).structuredContent; return p.sets.find((s) => s.name === 'CadCraft_ElementNumber')?.properties.find((x) => x.name === 'Number')?.value; };
  const panelNumber = () => page.evaluate(() => document.querySelector('[data-element-number]')?.getAttribute('data-element-number') || null);

  console.log('== 1: three walls');
  for (const y of [0, 4000, 8000]) { const r = await call('walls_add', { level: L0.guid, points: [[0, y], [5000, y]] }); ok(!r.isError, 'wall at y=' + y, r.content?.[0]?.text); await settled(); }
  let ws = await walls();
  ok(ws.length === 3, 'three walls', ws.length);
  const nums = [];
  for (const w of ws) nums.push(await numberOfGuid(w.guid));
  ok(nums.slice().sort().join() === '100001,100002,100003', 'numbers 100001, 100002, 100003', nums);
  await page.click('[data-rtab="props"]');
  await page.evaluate(() => window.bimcraftFind.number('100002')); await page.waitForSelector('[data-element-number]'); 
  ok((await panelNumber()) === '100002', 'Properties top block shows Element number 100002', await panelNumber());
  ok(await page.locator('[data-element-number] button[title], [data-element-number] [data-copy], [data-element-number] .bc-copy').count() > 0 || (await page.locator('[data-element-number] button').count()) > 0, 'the block has a copy button');
  await shot('props-number');

  console.log('== 2: delete the second, draw another');
  const second = ws.find((w, i) => nums[i] === '100002');
  let r = await call('elements_delete', { guids: [second.guid] }); ok(!r.isError, 'deleted the second', r.content?.[0]?.text); await settled();
  r = await call('walls_add', { level: L0.guid, points: [[0, 12000], [5000, 12000]] }); ok(!r.isError, 'drew another'); await settled();
  ws = await walls();
  const n2 = []; for (const w of ws) n2.push(await numberOfGuid(w.guid));
  ok(n2.slice().sort().join() === '100001,100003,100004', 'the new wall is 100004, 100002 is not reused', n2);

  console.log('== 4: find by number');
  for (const q of ['100003', '#100004']) {
    const k = await page.evaluate((x) => window.bimcraftFind.number(x), q);
    await page.waitForTimeout(400);
    ok(k === 1 && (await panelNumber()) === q.replace('#', ''), 'typing ' + q + ' selects that element', { k, shown: await panelNumber() });
  }
  ok((await page.evaluate(() => window.bimcraftFind.number('999999'))) === 0, 'an unknown number selects nothing');
  await page.click('[data-find-details] summary'); await page.waitForSelector('[data-find-number]');
  await page.fill('[data-find-number]', '#100001'); await page.press('[data-find-number]', 'Enter'); await page.waitForTimeout(500);
  ok((await panelNumber()) === '100001', 'the Find box: #100001 + Enter selects it and Properties shows it', await panelNumber());
  await shot('find-number');

  console.log('== wall schedule');
  const secHidden = await page.evaluate(() => document.querySelector('[data-msched-sec]')?.hidden);
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); if (s) { s.value = 'walls'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await page.waitForTimeout(500);
  const heads = await page.evaluate(() => [...document.querySelectorAll('[data-msched-sec] table th')].map((x) => x.textContent.trim()));
  const cells = await page.evaluate(() => [...document.querySelectorAll('[data-msched-sec] table tbody tr')].map((r) => [...r.children].pop().textContent.trim()));
  ok(heads.includes('Element number'), 'the walls schedule has the Element number column', { secHidden, heads });
  ok(cells.join(',').split(/,\s*/).sort().join() === '100001,100003,100004', 'its cells list the numbers', cells);
  await shot('schedule');

  console.log('== 5: save, reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const saved = '/tmp/mw492-saved.ifc'; await dl.saveAs(saved);
  const txt = fs.readFileSync(saved, 'utf8');
  ok(/CadCraft_ElementNumber/.test(txt) && /'100001'|100001/.test(txt), 'the IFC text has the property set and the numbers');
  await page.setInputFiles('#bc-file', saved); await page.waitForFunction(() => /Opened/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 }).catch(() => {}); await settled();
  ws = await walls();
  const n3 = []; for (const w of ws) n3.push(await numberOfGuid(w.guid));
  ok(n3.slice().sort().join() === '100001,100003,100004', 'reopened: the same numbers', n3);

  console.log('== 6: a file with no numbers (stand-in for another program)');
  const foreign = '/tmp/mw492-foreign.ifc';
  fs.writeFileSync(foreign, txt.replace(/CadCraft_ElementNumbers?/g, 'Foreign_Set'));
  await page.setInputFiles('#bc-file', foreign); await page.waitForTimeout(1500); await settled();
  ws = await walls();
  const n4 = []; for (const w of ws) n4.push(await numberOfGuid(w.guid));
  ok(n4.length === 3 && n4.every((v) => /^\d{6}$/.test(v || '')) && new Set(n4).size === 3, 'every element has a number after opening', n4);
  const st = await page.evaluate(() => { const b = document.querySelector('[data-save]'); return { saveDisabled: b ? b.disabled : null, label: b?.textContent.trim() }; });
  ok(st.saveDisabled === true, 'opening alone did not mark the file changed (Save stays off)', st);
  const L1 = (await call('model_describe', {})).structuredContent.levels[0];
  const rr = await call('walls_add', { level: L1.guid, points: [[0, 16000], [5000, 16000]] }); ok(!rr.isError, 'one edit after opening'); await settled();
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  await dl2.saveAs('/tmp/mw492-foreign-saved.ifc');
  await page.setInputFiles('#bc-file', '/tmp/mw492-foreign-saved.ifc'); await page.waitForTimeout(1500); await settled();
  ws = await walls();
  const n5 = []; for (const w of ws) n5.push(await numberOfGuid(w.guid));
  ok(n5.length === 4 && n4.every((v) => n5.includes(v)) && new Set(n5).size === 4, 'saved and reopened: the numbers given on open are kept, the new wall has its own', { n4, n5 });

  const real = problems.filter((m) => !(/429/.test(m) && [...throttled].every((u) => /\/api\/v1\/hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
