#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw497-own-psets.mjs (MW.497, cases 1 to 7): in the real page, /lab/bimcraft. New model, a wall, ten doors. Make the set Handover in the editor of
 * sets (Installer text, Warranty years number, Checked yes/no), put it on the ten, fill Installer for all (one undo takes it back), add Serial and rename a field,
 * Select by set, split Checked and merge it back, Save, reopen: sets, fields and values are there and the IFC text holds ordinary property sets.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-mw497-own-psets.mjs [--shots dir]   (ws11a; here it also runs with flock + timeout)
 * Cases 8 and 9 (2026-12-12): put a set on every element of a category or a type in one undo step; the spreadsheet round trip with own-set fields.
 */
import os from 'node:os';
import { launch, labCookie } from '../gpu-remote/browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
// --shim-jog: serve rsu-sheets.js with the jog menu's labels read late (a stand-in while another row's unfinished edit throws at load); the file on disk is not touched
if (process.argv.includes('--shim-jog')) {   // stand-ins while another row's unfinished edit throws at load; the files on disk are not touched
  await page.route('**/rsu-sheets.js*', async (route) => { const r = await route.fetch(); const body0 = await r.text(); console.log('  info  shim', route.request().url().slice(-40)); const body = body0.replace("t('input.cmd.section.' + k + 'jog')", "''").replace('mc.A.root?.append(jogBar)', 'mc.A?.root?.append(jogBar)'); { const h = { ...r.headers() }; delete h['content-length']; delete h['content-encoding']; await route.fulfill({ status: r.status(), headers: h, body }); } });
  await page.route('**/bimcraft/dev/m3d/viewcube-three.js*', async (route) => { const r = await route.fetch(); if (r.status() !== 404) { await route.fulfill({ response: r }); return; } await route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(REPO, 'public_html/assets/apps/modelcraft/dev/viewcube-three.js'), 'utf8') }); });   // the lab copy is not synced yet (another row); a stand-in from ModelCraft's file
  await page.route('**/res-ui.js*', async (route) => { const r = await route.fetch(); console.log('  info  shim res-ui'); const body = (await r.text()).replace('const t = (k, v) => A.t(k, v);', 'const t = (k, v) => (A ? A.t(k, v) : k);'); { const h = { ...r.headers() }; delete h['content-length']; delete h['content-encoding']; await route.fulfill({ status: r.status(), headers: h, body }); } });
}
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ')));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); if (r.status() === 404) problems.push('404 ' + r.url()); });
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
  await page.fill('[data-new-name]', 'Own sets'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  console.log('  info  describe:', JSON.stringify(await rpc('tools/call', { name: 'model_describe', arguments: {} })).slice(0, 300));
  const L0 = (await call('model_describe', {})).structuredContent.levels[0];
  let r = await call('walls_add', { level: L0.guid, points: [[0, 0], [14000, 0]] }); ok(!r.isError, 'a wall', r.content?.[0]?.text); await settled();
  const wall = (await call('walls_list', { level: L0.guid })).structuredContent.walls[0].guid;
  const doors = [];
  for (let i = 0; i < 10; i++) { r = await call('opening_add', { wall, kind: 'door', offset: 400 + i * 1300 }); const g = r.structuredContent?.door; if (g) doors.push(g); else console.log(JSON.stringify(r).slice(0, 200)); await settled(); }
  ok(doors.length === 10, 'ten doors', doors.length);
  const setOf = async (g, name) => (await call('element_properties', { guid: g })).structuredContent.sets.find((s) => s.name === name);
  const prop = (s, n) => s?.properties.find((x) => x.name === n)?.value;
  const select = async (guids) => { await call('selection_set', { guids }); await page.waitForTimeout(500); await page.evaluate(() => { const d = document.querySelector('[data-ops-block]'); if (d) d.open = true; }); };
  await page.click('[data-rtab="props"]');

  console.log('== 1: make the set, put it on ten doors');
  await select(doors);
  await page.waitForSelector('[data-ops-block]'); await page.evaluate(() => { document.querySelector('[data-ops-block]').open = true; });
  await page.click('[data-ops-edit]'); await page.waitForSelector('[data-ops-dialog]');
  await page.fill('[data-ops-name]', 'Pset_Mine'); await page.click('[data-ops-addset]');
  ok(/Pset_/.test(await page.textContent('[data-ops-say]')), 'a name that starts with Pset_ is refused with the reason', await page.textContent('[data-ops-say]'));
  await page.fill('[data-ops-name]', 'Handover'); await page.click('[data-ops-addset]'); await page.waitForTimeout(300);
  const addF = async (name, kind, start = '') => { await page.fill('[data-ops-fname]', name); await page.selectOption('[data-ops-fkind]', kind); await page.fill('[data-ops-fstart]', start); await page.click('[data-ops-addfield]'); await page.waitForTimeout(250); };
  await addF('Installer', 'text'); await addF('Warranty years', 'number', '2'); await addF('Checked', 'yesno');
  ok((await page.locator('[data-ops-frow]').count()) === 3, 'the set has three fields', await page.locator('[data-ops-frow]').count());
  await shot('editor');
  await page.click('[data-ops-close]'); await page.waitForTimeout(300);
  await select(doors);
  await page.click('[data-ops-put]'); await page.waitForTimeout(600);
  let bad = 0; for (const g of doors) { const s = await setOf(g, 'Handover'); if (!s || prop(s, 'Installer') !== '' || Number(prop(s, 'Warranty years')) !== 2) bad++; }
  ok(bad === 0, 'each of the ten doors shows the set with start values', bad);

  console.log('== 2: one fill for ten, one undo');
  await select(doors);
  await page.fill('[data-ops-set-of="Handover"] [data-ops-input="Installer"]', 'Ana'); await page.press('[data-ops-set-of="Handover"] [data-ops-input="Installer"]', 'Tab'); await page.waitForTimeout(700);
  let n = 0; for (const g of doors) if (prop(await setOf(g, 'Handover'), 'Installer') === 'Ana') n++;
  ok(n === 10, 'all ten have Installer Ana', n);
  await shot('filled');
  await page.click('[data-act="undo"]'); await page.waitForTimeout(700);
  n = 0; for (const g of doors) if (prop(await setOf(g, 'Handover'), 'Installer') === '') n++;
  ok(n === 10, 'one Undo takes it back on all ten', n);
  await select(doors);
  await page.fill('[data-ops-set-of="Handover"] [data-ops-input="Installer"]', 'Ana'); await page.press('[data-ops-set-of="Handover"] [data-ops-input="Installer"]', 'Tab'); await page.waitForTimeout(700);

  console.log('== 3: add a field, rename a field');
  await page.click('[data-ops-edit]'); await page.waitForSelector('[data-ops-dialog]');
  await addF('Serial', 'text', 'n/a');
  await page.fill('[data-ops-frow="Serial"] [data-ops-frename]', 'Serial no'); await page.press('[data-ops-frow="Serial"] [data-ops-frename]', 'Tab'); await page.waitForTimeout(500);
  console.log('  info  rows', JSON.stringify(await page.$$eval('[data-ops-frow]', (r) => r.map((x) => x.getAttribute('data-ops-frow') + ':' + x.querySelector('input')?.value))), await page.textContent('[data-ops-say]'));
  await page.click('[data-ops-close]'); await page.waitForTimeout(300);
  console.log('  info  door0 Handover:', JSON.stringify((await setOf(doors[0], 'Handover'))?.properties.map((x) => x.name + '=' + x.value)), await page.textContent('[data-status]').catch(() => ''));
  n = 0; for (const g of doors) { const s = await setOf(g, 'Handover'); if (prop(s, 'Serial no') === 'n/a' && prop(s, 'Serial') === undefined && prop(s, 'Installer') === 'Ana') n++; }
  ok(n === 10, 'all ten show Serial no (added, then renamed), values kept', n);

  console.log('== 4: select by set');
  await select([wall]);
  await page.waitForSelector('[data-ops-block]'); await page.click('[data-ops-select]'); await page.waitForTimeout(700);
  const sel = (await call('selection_get', {})).structuredContent.selected.map((x) => x.guid);
  ok(sel.length === 10 && doors.every((g) => sel.includes(g)), 'Select by set picks the ten doors', sel.length);

  console.log('== 5: split Checked, merge back');
  await page.click('[data-ops-edit]'); await page.waitForSelector('[data-ops-dialog]');
  await page.fill('[data-ops-move]', 'Checked'); await page.fill('[data-ops-name]', 'Check'); await page.click('[data-ops-split]'); await page.waitForTimeout(600);
  let s0 = await setOf(doors[3], 'Check');
  ok(s0 && prop(s0, 'Checked') !== undefined && prop(await setOf(doors[3], 'Handover'), 'Checked') === undefined, 'Checked is in the set Check, no longer in Handover');
  await page.selectOption('[data-ops-set]', 'Handover'); await page.waitForTimeout(200);
  await page.selectOption('[data-ops-other]', 'Check'); await page.click('[data-ops-merge]'); await page.waitForTimeout(600);
  s0 = await setOf(doors[3], 'Handover');
  ok(prop(s0, 'Checked') !== undefined && !(await setOf(doors[3], 'Check')), 'merged back: Checked is in Handover again');
  await page.click('[data-ops-close]'); await page.waitForTimeout(300);

  console.log('== 6: the schedule and color by property list the fields');
  await page.evaluate(() => { const d = document.querySelector('[data-sx-tags-details]'); if (d) d.open = true; });
  await page.waitForSelector('[data-sx-sch-col="p:Handover.Installer"]', { state: 'attached', timeout: 10000 }).catch(() => {});
  const colBox = await page.locator('[data-sx-sch-col="p:Handover.Installer"]').count();
  ok(colBox === 1, 'the tag schedule offers the Installer column', colBox);
  if (colBox) {
    await page.evaluate(() => window.bimcraftTags?.set?.({ cols: ['name', 'p:Handover.Installer'] }));
    await page.waitForTimeout(500);
    const cells = await page.evaluate(() => [...document.querySelectorAll('[data-sx-sch-table] tbody tr')].map((r) => r.textContent));
    ok(cells.filter((c) => /Ana/.test(c)).length === 10, 'the schedule shows Installer Ana on ten rows', cells.slice(0, 3));
  }
  const listed = await page.evaluate(() => (window.bimcraftColor.index()?.fields || []).map((f) => f.id).filter((f) => /Handover/.test(f)));
  ok(listed.includes('p:Handover.Warranty years') && listed.includes('p:Handover.Checked'), 'Color by property lists Checked and Warranty years (a text field with one value for every element is not a color field)', listed);
  await page.evaluate(() => window.bimcraftColor.apply('p:Handover.Checked', true)); await page.waitForTimeout(600);
  const leg = await page.evaluate(() => window.bimcraftColor.legend());
  ok(!!leg && JSON.stringify(leg).length > 10, 'color by Checked draws a legend', JSON.stringify(leg || null).slice(0, 160));
  await shot('before-save');

  console.log('== 7: save, reopen');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const saved = '/tmp/mw497-saved.ifc'; await dl.saveAs(saved);
  const txt = fs.readFileSync(saved, 'utf8');
  ok(/IFCPROPERTYSET\([^;]*'Handover'/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Installer',\$,IFCTEXT\('Ana'\)/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Serial no'/.test(txt), 'the IFC text holds ordinary property sets with the fields and values');
  await page.setInputFiles('#bc-file', saved); await page.waitForTimeout(2500); await settled();
  const ds = (await call('model_describe', {})).structuredContent;
  const g2 = (await call('selection_get', {})).structuredContent;
  const doors2 = (await call('walls_list', { level: (ds.levels[0]).guid })).structuredContent.walls[0].guid;
  n = 0; for (const g of doors) { const s = await setOf(g, 'Handover'); if (prop(s, 'Installer') === 'Ana' && prop(s, 'Serial no') === 'n/a') n++; }
  ok(n === 10, 'reopened: the ten doors have the set, fields and values', n);
  await select(doors); await page.waitForSelector('[data-ops-block]');
  const opts = await page.$$eval('[data-ops-pick] option', (o) => o.map((x) => x.value));
  ok(opts.includes('Handover'), 'reopened: the list of sets is known (Handover is offered)', opts);
  await shot('reopened');
  console.log('== 8: put a set on every element of a category or a type, one undo step');
  await call('selection_set', { guids: [wall] }); await page.waitForTimeout(500);
  await page.waitForSelector('[data-ops-scope]', { state: 'attached' }); await page.evaluate(() => { document.querySelector('[data-ops-block]').open = true; });
  const scopes = await page.$$eval('[data-ops-scope] option', (o) => o.map((x) => x.value + '|' + x.textContent));
  console.log('  info  scopes', JSON.stringify(scopes));
  const doorOpt = scopes.find((x) => /^c:IFCDOOR\|/.test(x));
  ok(!!doorOpt && /\(10\)$/.test(doorOpt), 'the list of categories offers Door with 10 elements', scopes);
  await page.evaluate(() => { const p = document.querySelector('[data-ops-pick]'); p.value = 'Handover'; p.dispatchEvent(new Event('change')); });
  await page.click('[data-ops-block] [data-ops-edit]'); await page.waitForSelector('[data-ops-dialog]');
  await page.fill('[data-ops-name]', 'Site'); await page.click('[data-ops-addset]'); await page.waitForTimeout(300);
  await page.fill('[data-ops-fname]', 'Zone'); await page.selectOption('[data-ops-fkind]', 'text'); await page.fill('[data-ops-fstart]', 'A'); await page.click('[data-ops-addfield]'); await page.waitForTimeout(300);
  await page.click('[data-ops-close]'); await page.waitForTimeout(300);
  await call('selection_set', { guids: [wall] }); await page.waitForTimeout(500);
  await page.evaluate(() => { const d = document.querySelector('[data-ops-block]'); d.open = true; const p = d.querySelector('[data-ops-pick]'); p.value = 'Site'; p.dispatchEvent(new Event('change')); });
  await page.evaluate(() => { const d = document.querySelector('[data-ops-block]'); d.open = true; const sc = d.querySelector('[data-ops-scope]'); sc.value = 'c:IFCDOOR'; });
  await page.click('[data-ops-putall]'); await page.waitForTimeout(800);
  n = 0; for (const g of doors) if (prop(await setOf(g, 'Site'), 'Zone') === 'A') n++;
  ok(n === 10, 'every door of the category has the set Site with its start value', n);
  ok(!(await setOf(wall, 'Site')), 'the wall (another category) does not');
  await page.click('[data-act="undo"]'); await page.waitForTimeout(800);
  n = 0; for (const g of doors) if (await setOf(g, 'Site')) n++;
  ok(n === 0, 'one Undo takes the set off all ten', n);
  const typeOpt = scopes.find((x) => /^t:.*door/i.test(x));
  ok(!!typeOpt && /\(10\)$/.test(typeOpt), 'the list of types offers the door type with 10 elements', scopes);
  await call('selection_set', { guids: [wall] }); await page.waitForTimeout(500);
  await page.evaluate((v) => { const d = document.querySelector('[data-ops-block]'); d.open = true; d.querySelector('[data-ops-pick]').value = 'Site'; d.querySelector('[data-ops-scope]').value = v; }, typeOpt.split('|')[0]);
  await page.click('[data-ops-putall]'); await page.waitForTimeout(800);
  n = 0; for (const g of doors) if (prop(await setOf(g, 'Site'), 'Zone') === 'A') n++;
  ok(n === 10 && !(await setOf(wall, 'Site')), 'every door of the type has the set Site, the wall does not', n);
  await page.click('[data-act="undo"]'); await page.waitForTimeout(800);
  n = 0; for (const g of doors) if (await setOf(g, 'Site')) n++;
  ok(n === 0, 'one Undo takes the set of the type off all ten', n);
  await select([wall]); await shot('scopes');

  console.log('== 9: the spreadsheet round trip keeps the own-set fields');
  await page.evaluate((k) => window.bimcraftVis.pick(k), []).catch(() => {});
  await call('selection_set', { guids: doors }); await page.waitForTimeout(500);
  await page.click('[data-propsheet-out]'); await page.waitForSelector('dialog.bc-propsheet');
  await page.selectOption('[data-propsheet-format]', 'csv');
  let dl2 = page.waitForEvent('download', { timeout: 30000 }); await page.click('[data-propsheet-download]');
  const csvFile = path.join(os.tmpdir(), 'mw497-doors.csv'); await (await dl2).saveAs(csvFile);
  const csvText = fs.readFileSync(csvFile, 'utf8').replace(/^\uFEFF/, '');
  const parse = (txt) => { const rows = []; let row = [], cell = '', q = false; for (let i = 0; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; } else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; } if (cell || row.length) { row.push(cell); rows.push(row); } return rows; };
  const grid = parse(csvText);
  const head = grid[0];
  ok(head.includes('Handover.Installer') && head.includes('Handover.Warranty years'), 'the file has a column for each own-set field', head.slice(0, 20));
  const ci = head.indexOf('Handover.Installer');
  grid.slice(2).forEach((c, i) => { if (i < 4) c[ci] = 'Bo'; });
  const edited = grid.map((r) => r.map((c) => (/[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join(','));
  const editedFile = path.join(os.tmpdir(), 'mw497-doors-edited.csv'); fs.writeFileSync(editedFile, '\uFEFF' + edited.join('\r\n') + '\r\n');
  await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(300);
  if (!(await page.locator('[data-propsheet-file]').count())) { await page.click('[data-propsheet-out]'); await page.waitForSelector('dialog.bc-propsheet'); }
  await page.setInputFiles('[data-propsheet-file]', editedFile);
  await page.waitForSelector('dialog.bc-propsheet [data-propsheet-counts]', { timeout: 30000 });
  console.log('  info  file', JSON.stringify(edited.slice(0, 4)).slice(0, 700), 'report:', (await page.evaluate(() => document.querySelector('dialog.bc-propsheet')?.innerText || '')).slice(0, 500).replace(/\n/g, ' | '));
  const will = await page.evaluate(() => Number(document.querySelector('dialog.bc-propsheet [data-will]').getAttribute('data-will')));
  ok(will === 4, 'bringing it back: 4 values will change', will);
  await page.click('[data-propsheet-apply]'); await page.waitForSelector('dialog.bc-propsheet', { state: 'detached' }); await settled(); await page.waitForTimeout(500);
  n = 0; for (const g of doors) if (prop(await setOf(g, 'Handover'), 'Installer') === 'Bo') n++;
  ok(n === 4, 'four doors have Installer Bo, the other six keep Ana', n);
  n = 0; for (const g of doors) if (prop(await setOf(g, 'Handover'), 'Installer') === 'Ana') n++;
  ok(n === 6, 'six doors still read Ana', n);
  await page.click('[data-act="undo"]'); await page.waitForTimeout(800);
  n = 0; for (const g of doors) if (prop(await setOf(g, 'Handover'), 'Installer') === 'Ana') n++;
  ok(n === 10, 'one Undo brings the ten back to Ana', n);
  console.log('  info  throttled (429):', [...throttled].map((u) => u.replace(BASE, '')).join(' '));
  const real = problems.filter((m) => !/status of 429/.test(m));   // a throttled request from the shared test address is not this row's
  ok(real.length === 0, 'no console errors', real.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); await shot('failed').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
