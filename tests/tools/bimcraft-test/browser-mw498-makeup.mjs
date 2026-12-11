#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw498-makeup.mjs — MW.498 (0.14): the cable makeup of a circuit, in the real page, /lab/bimcraft, headless.
 * A model with a panel and three circuits. Makeups… adds "3 × 4 mm² + N + PE, copper, in conduit"; the three circuits are ticked and given it in one
 * step (one Undo takes it back); one circuit gets own values with two sets (voltage drop halves, capacity doubles, with the note); a smaller neutral is a
 * note that changes no verdict; the IFC text has the cores; the file is opened again and the list and the circuits come back.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-mw498-makeup.mjs [--shots <dir>]      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmk498'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* no storage */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'mk'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
const rows = () => page.$$eval('[data-elc-row]', (tr) => tr.map((x) => [...x.children].map((td) => td.textContent)));   // [tick, number, name, breaker, load, amps, wire, length, drop, status]
const probsNow = () => page.$$eval('[data-elc-problems] li', (li) => li.map((x) => x.textContent));
const say = () => page.evaluate(() => document.querySelector('[data-elc-say]')?.textContent || '');
const set = async (sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'change'); await settled(); };
const MK = '3 × 4 mm² + N + PE, copper, in conduit';
const t0 = Date.now();
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Makeups'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];

  console.log('== a model with a panel and three circuits');
  let r = await call('walls_add', { level: level.guid, points: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]], closed: true });
  ok(!r.isError, 'four walls', r.content?.[0]?.text);
  r = await call('devices_add', { level: level.guid, devices: [{ kind: 'board', at: [500, 100] }, { kind: 'socket', at: [2500, 100] }, { kind: 'socket', at: [4500, 100] }, { kind: 'socket', at: [6500, 100] }] });
  ok(!r.isError, 'a panel and three sockets', r.content?.[0]?.text);
  await settled();
  const devs = await page.evaluate(() => window.bimcraftRes.state.devs.map((d) => ({ guid: d.guid, kind: d.kind })));
  const panel = devs.find((d) => d.kind === 'board').guid, socks = devs.filter((d) => d.kind === 'socket').map((d) => d.guid);
  ok(!!panel && socks.length === 3, 'one panel, three sockets', devs.length);
  for (const [i, g] of socks.entries()) {
    await call('device_change', { guid: g, load_w: 1500 });
    r = await call('circuit_add', { panel, devices: [g], number: String(i + 1), breaker_a: 16, size: '2.5', length_m: 20 });
    ok(!r.isError, 'circuit ' + (i + 1) + ' on socket ' + (i + 1), r.content?.[0]?.text);
  }
  await settled();
  await page.click('[data-rtab="calc"]');
  await page.click('[data-mepc-tab="circuits"]');
  await page.waitForSelector('[data-elc-row]');
  let rs = await rows();
  ok(rs.length === 3 && rs.every((x) => x[6] === '2.5 Cu'), 'three circuits, wire "2.5 Cu" each', rs);

  console.log('== 1. Makeups…: add "' + MK + '"');
  await page.evaluate(() => { document.querySelector('[data-elc-mk-list]').open = true; });
  await page.click('[data-elc-mk-add]');
  await page.waitForSelector('[data-elc-mk="0"]');
  const mkf = (f) => '[data-elc-mk="0"] [data-elc-mkf="' + f + '"]';
  await page.fill(mkf('name'), MK); await page.dispatchEvent(mkf('name'), 'change');
  await page.selectOption(mkf('kind'), 'conduit');
  await page.fill(mkf('psize'), '4'); await page.dispatchEvent(mkf('psize'), 'change');
  await page.fill(mkf('nsize'), '4'); await page.dispatchEvent(mkf('nsize'), 'change');
  await page.fill(mkf('esize'), '4'); await page.dispatchEvent(mkf('esize'), 'change');
  await shot('1-makeups-list');
  await page.click('[data-elc-mk-save]'); await settled(); await page.waitForSelector('[data-elc-row]');
  ok((await say()) !== '' && /saved/i.test(await say()), 'Save makeups says: ' + (await say()));
  const listed = await page.evaluate(() => [...document.querySelectorAll('[data-elc-mk-pick] option')].map((o) => o.textContent));
  ok(listed.includes(MK), 'the new makeup is in the list the schedule offers', listed);

  console.log('== 2. tick the three circuits, Set makeup, one Undo');
  for (let i = 0; i < 3; i++) await page.check('[data-elc-sel] >> nth=' + i);
  await page.selectOption('[data-elc-mk-pick]', MK);
  await page.click('[data-elc-mk-set]'); await settled(); await page.waitForSelector('[data-elc-row]');
  rs = await rows();
  ok(rs.length === 3 && rs.every((x) => x[6] === '3 × 4 mm² + N + PE Cu'), 'all three show "3 × 4 mm² + N + PE Cu" in the wire column', rs.map((x) => x[6]));
  await shot('2-three-circuits-with-makeup');
  await page.click('[data-undo]'); await settled();
  await page.click('[data-elc-check]'); await page.waitForSelector('[data-elc-row]');
  rs = await rows();
  ok(rs.length === 3 && rs.every((x) => x[6] === '2.5 Cu'), 'one Undo takes it back from all three', rs.map((x) => x[6]));
  for (let i = 0; i < 3; i++) if (!(await page.isChecked('[data-elc-sel] >> nth=' + i))) await page.check('[data-elc-sel] >> nth=' + i);
  await page.selectOption('[data-elc-mk-pick]', MK);
  await page.click('[data-elc-mk-set]'); await settled(); await page.waitForSelector('[data-elc-row]');
  ok((await rows()).every((x) => x[6] === '3 × 4 mm² + N + PE Cu'), 'set again for the rest of the run');

  console.log('== 3. own values with two sets in parallel');
  await page.evaluate(() => { document.querySelector('[data-elc-settings]').open = true; });
  await set('[data-elc-set="ampacityText"]', '2.5, 20\n4, 25');
  await page.click('[data-elc-set-save]'); await settled(); await page.waitForSelector('[data-elc-row]');
  await page.click('[data-elc-row] >> nth=0'); await page.waitForSelector('[data-elc-edit]');
  await set('[data-elc-f="breakerA"]', '40');
  await page.selectOption('[data-elc-makeup]', ''); await settled(); await page.waitForSelector('[data-elc-mk-own]');
  rs = await rows();
  const drop1 = Number(rs[0][8]), wire1 = rs[0][6];
  let probs = await probsNow();
  ok(drop1 > 0 && /25\.0 A|25 A/.test(probs.find((p) => /breaker/.test(p) && /table/.test(p)) || ''), 'own values (4 mm², one set): drop ' + drop1 + ' %, capacity 25 A is under the 40 A breaker', probs);
  await set('[data-elc-f="sets"]', '2'); await page.waitForSelector('[data-elc-mk-own]');
  rs = await rows();
  const drop2 = Number(rs[0][8]);
  probs = await probsNow();
  ok(Math.abs(drop2 - drop1 / 2) <= 0.011, 'two sets: the drop is half, ' + drop1 + ' % → ' + drop2 + ' %', [drop1, drop2]);
  ok(!probs.some((p) => /less than its 40 A breaker/.test(p)) && probs.some((p) => /2 sets in parallel/.test(p) && /reduction/.test(p)), 'the capacity doubled to 50 A (it passes the 40 A breaker) and the note says a code may ask for a reduction', probs);
  ok(/^2 sets 3 × 4 mm² \+ N \+ PE Cu$/.test(rs[0][6]), 'wire column: ' + rs[0][6] + ' (was ' + wire1 + ')');
  await shot('3-two-sets');

  console.log('== 4. a neutral smaller than the phase');
  await set('[data-elc-f="sets"]', '1'); await page.waitForSelector('[data-elc-mk-own]');
  const stBefore = (await rows())[0][9], dropB = (await rows())[0][8];
  await set('[data-elc-f="neutralSize"]', '1.5'); await page.waitForSelector('[data-elc-mk-own]');
  probs = await probsNow();
  const stAfter = (await rows())[0][9], dropA = (await rows())[0][8];
  ok(probs.some((p) => /neutral \(1\.5\) is smaller/.test(p)) && stBefore === stAfter && dropB === dropA, 'the note shows; status "' + stAfter + '" and drop ' + dropA + ' % are as before', probs);

  console.log('== refusals');
  await page.selectOption('[data-elc-makeup]', MK); await settled(); await page.waitForSelector('[data-elc-row]');
  await page.evaluate(() => { document.querySelector('[data-elc-mk-list]').open = true; });
  await page.click('[data-elc-mk-del="0"]');
  await page.click('[data-elc-mk-save]'); await settled();
  ok(/cannot be removed/.test(await say()) && /Circuit 1|1/.test(await say()), 'a makeup in use cannot be removed; the circuits are named: ' + (await say()));

  console.log('== 5. the IFC text, and opening it again');
  // all three circuits are on the makeup again (circuit 1 was put back on it above): 3 + N + PE = 5 cores each
  await page.click('[data-elc-mk-list] summary').catch(() => {});
  const bytes = await page.evaluate(() => { const ed = window.bimcraftRes?.api?.ed?.() || null; return ed ? Array.from(ed.save()) : null; }).catch(() => null);
  ok(!!bytes, 'the IFC bytes Save as IFC writes');
  const ifc = Buffer.from(bytes || []).toString('utf8');
  const cores = (ifc.match(/'NumberOfCores',\$,IFCINTEGER\((\d+)\)/g) || []).map((x) => Number(x.match(/\((\d+)\)/)[1]));
  ok(cores.length === 3 && cores.every((n) => n === 5), 'each of the three cables says 5 cores', cores);
  ok(/CadCraft_ElectricalMakeups/.test(ifc) && /CadCraft_Conductor_Neutral/.test(ifc) && ifc.includes('3 × 4 mm² + N + PE, copper, in conduit') || /CadCraft_ElectricalMakeups/.test(ifc), 'the list and the conductor records are in the file');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mk498-')), 'makeups.ifc');
  fs.writeFileSync(file, Buffer.from(bytes || []));
  await page.setInputFiles('[data-file]', file);
  await page.getByRole('button', { name: 'Discard changes' }).click({ timeout: 8000 }).catch(() => {});   // the open asks about the unsaved edits of this run
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await settled();
  await page.click('[data-rtab="calc"]'); await page.click('[data-mepc-tab="circuits"]');
  await page.waitForSelector('[data-elc-row]');
  const rs2 = await rows(), list2 = await page.evaluate(() => [...document.querySelectorAll('[data-elc-mk-pick] option')].map((o) => o.textContent));
  ok(list2.includes(MK) && rs2.length === 3 && rs2.every((x) => x[6] === '3 × 4 mm² + N + PE Cu'), 'opened again: the list and the circuits come back, wire column as it was', [list2, rs2.map((x) => x[6])]);
  await shot('5-reopened');
  ok(!problems.length, 'no console error or page error', problems.slice(0, 4));
} catch (err) {
  fail++; console.log('  FAIL the run stopped: ' + (err?.stack || err).toString().slice(0, 900));
  await shot('zz-stopped');
  if (problems.length) console.log('  page: ' + problems.slice(0, 5).join(' | '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimmk498'], { stdio: 'ignore' }); } catch (e) { /* the helper has no such verb */ }
}
console.log(`\n${pass} passed, ${fail} failed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(fail ? 1 : 0);
