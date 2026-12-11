#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gas.mjs — MW.452 in the real /lab/bimcraft page: fuel-gas pipes sized from appliance loads, zone by zone behind a regulator.
 * Heavy browser run: on ws11a through  tools/gpu-remote/run.sh --session mw452 --lab -- tools/bimcraft-test/browser-gas.mjs
 * (here it runs the same with SwiftShader). Steps 1–5 of the brief's acceptance:
 *   0 a new building; Build › Equipment places a gas meter and four gas appliances; gas pipe is drawn to each (steel); the Valve tool puts a regulator on the trunk
 *   1 Calculations › Gas: inputs on the appliances, the source 14 kPa, the regulator outlet 1.75 kPa: two zones, coloured
 *   2 Size gas pipes: both zones are listed, the trunk is larger than the branches, the pressure at each appliance is shown
 *   3 an appliance's input doubled: its branch and the trunk grow, or a warning says the pressure is too low
 *   4 Write sizes: the pipes change diameter; ONE Undo takes them back
 *   5 CSV, the table on a sheet, save and reopen: loads, zones and sizes are kept
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/shots/gas');
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gas-'));
let pass = 0, fail = 0;
let lastOk = '';
const ok = (c, m, extra = '') => { lastOk = m; if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + String(extra).slice(0, 400) : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  let modelUrl = '';   // the page's own mep-model.js (same module instance as the app)
  let writeUrl = '';
  page.on('request', (r) => { if (/\/mep-model\.js(\?|$)/.test(r.url())) modelUrl = r.url(); if (/\/model-write\.js(\?|$)/.test(r.url())) writeUrl = r.url(); });
  page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon/.test(m.text())) problems.push('console (after "' + lastOk.slice(0, 50) + '"): ' + m.text().slice(0, 120)); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  console.log(await machine(page).catch(() => 'machine ?'));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
  const runs = () => page.evaluate(() => window.bimcraftMep.state.runs.map((r) => ({ guid: r.guid, size: r.size, system: r.system, points: r.points, valves: r.valves, parts: r.parts })));
  // the runs as the file has them now (the panel's own list is refreshed lazily)
  const fresh = () => page.evaluate(async ([mu, wu]) => { const M = await import(mu), { ModelWriter } = await import(wu), e = window.bimcraftLive.editor; return M.readRuns(new ModelWriter(e.W, e.api, e.mid)).map((r) => ({ guid: r.guid, size: r.size, valves: r.valves })); }, [modelUrl, writeUrl]);
  const changes = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const calcPane = '[data-mepcalc]';
  const settle = (ms = 700) => page.waitForTimeout(ms);

  // ---- 0: the model
  await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Gas');
  await page.fill('[data-new-levels]', '1');
  await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Gas/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  console.log('\nThe model: a meter, four appliances, gas pipe, a regulator');
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="equip"]');
  const kinds = await page.$eval('[data-eq-kind]', (s) => [...s.options].map((o) => o.value));
  ok(kinds.includes('gas_meter'), 'Build › Equipment lists the gas meter', kinds.join());
  const place = async (kind, tag, x, y) => { await page.selectOption('[data-eq-kind]', kind); await page.fill('[data-eq-tag]', tag); await page.press('[data-eq-tag]', 'Enter'); await planClick(x, y); await settled(); };
  await place('gas_meter', 'M-1', 0, 0);
  await place('boiler', 'B-1', 2000, 3000);
  await place('heater', 'H-1', 4300, 3000);
  await place('boiler', 'B-2', 6600, 3000);
  await place('heater', 'H-2', 9000, 3000);
  const eqs = await page.evaluate(() => window.bimcraftMepEq.state.eqs.map((e) => ({ id: e.id, guid: e.guid, kind: e.kind, tag: e.tag, ports: e.ports.map((p) => ({ name: p.name, system: p.system, at: p.at })) })));
  ok(eqs.length === 5, 'five pieces of equipment placed', JSON.stringify(eqs.map((e) => e.tag)));
  const gasPort = (tag) => eqs.find((e) => e.tag === tag)?.ports.find((p) => p.system === 'gas' || p.name === 'gas' || p.name === 'outlet');
  const out = gasPort('M-1').at, tz = out[2], ty = out[1];
  const apps = ['B-1', 'H-1', 'B-2', 'H-2'].map((tag) => ({ tag, at: gasPort(tag)?.at }));
  ok(apps.every((a) => !!a.at), 'every appliance has a gas connector', JSON.stringify(apps));
  // pipe: the trunk along x from the meter, and a branch to each appliance (a tee on the trunk, over, down to the connector)
  const made = await page.evaluate(async ({ out, apps, tz, ty, url }) => {
    const M = await import(url);
    const lvl = window.bimcraftMep.api.S.data.levels[0].guid || window.bimcraftMep.api.S.data.levels[0].id;
    const spec = (points) => ({ storey: lvl, kind: 'pipe', system: 'gas', mat: 'steel', cls: '40', size: '1/2', points, slope: 0 });
    const maxX = Math.max(...apps.map((a) => a.at[0])) + 500;
    const ops = [[[out[0], out[1], tz], [maxX, ty, tz]]];
    for (const a of apps) ops.push([[a.at[0], ty, tz], [a.at[0], a.at[1], tz], [a.at[0], a.at[1], a.at[2]]]);
    for (const pts of ops) await window.bimcraftMep.commit(M.placeRun(spec(pts)), { label: 'gas pipe' });
    return ops.length;
  }, { out, apps, tz, ty, url: modelUrl });
  await settled();
  const r0 = await runs();
  ok(r0.length === 5 && r0.every((r) => r.system === 'gas'), 'five gas runs of steel pipe drawn: the trunk and four branches', JSON.stringify(r0.map((r) => r.size)));
  // the Valve tool: a regulator on the trunk, 2 m from the meter
  await page.click('[data-res-tools] summary');
  await page.click('[data-mtool="valve"]');
  const vopts = await page.$eval('[data-mep-valve]', (s) => [...s.options].map((o) => o.value));
  ok(vopts.includes('regulator'), 'the Valve tool offers a gas pressure regulator', vopts.join());
  await page.selectOption('[data-mep-valve]', 'regulator');
  await planClick(out[0] + 2000, ty);
  await settled();
  const r1 = await runs();
  const trunk = r1.find((r) => r.valves.some((v) => v.kind === 'regulator'));
  ok(!!trunk && trunk.valves.find((v) => v.kind === 'regulator').kpa > 0, 'the regulator sits on the trunk and starts with a typical outlet pressure (set in Calculations)', JSON.stringify(r1.map((r) => r.valves)));
  await shot('0-model');

  // ---- 1: Calculations › Gas
  console.log('\nCalculations › Gas');
  await page.click('[data-rtab="calc"]');
  await page.click('[data-mepc-tab="gas"]');
  await page.waitForSelector(calcPane + ' [data-mepc-gas-inv]');
  const rows = await page.$$eval(calcPane + ' [data-mepc-gas-inv] tbody tr', (t) => t.map((r) => r.textContent.trim().replace(/\s+/g, ' ').slice(0, 60)));
  ok(rows.length === 6, 'the list shows the meter, the regulator and four appliances', rows.join(' | '));
  const setBox = async (rowSel, which, value) => { const box = page.locator(`${calcPane} ${rowSel} input[data-mepc-gas="${which}"]`); await box.fill(String(value)); await box.press('Tab'); await settle(); };
  const appRows = await page.$$eval(calcPane + ' [data-mepc-gas-app]', (t) => t.map((r) => r.getAttribute('data-mepc-gas-app')));
  const kw = [25, 18, 30, 12];
  for (let i = 0; i < 4; i++) { await setBox(`[data-mepc-gas-app="${appRows[i]}"]`, 'input', kw[i]); await setBox(`[data-mepc-gas-app="${appRows[i]}"]`, 'least', 1); }
  await setBox('[data-mepc-gas-source]', 'delivery', 14);
  await setBox('[data-mepc-gas-reg]', 'outlet', 1.75);
  await page.click(calcPane + ' [data-mepc-check="gas"]');
  await page.waitForSelector(calcPane + ' [data-mepc-gas-zone]');
  const zones = await page.$$eval(calcPane + ' [data-mepc-gas-zone]', (z) => z.map((x) => x.textContent.trim()));
  ok(zones.length === 2 && /14/.test(zones[0]) && /1\.75/.test(zones[1]), 'two zones are listed: the source at 14 kPa and the regulator at 1.75 kPa', zones.join(' | '));
  await page.click(calcPane + ' [data-mepc-gas-color]');
  await settle(1500);
  const painted = await page.evaluate(() => !!window.bimcraftMep.api.host.viewer?.()?.colorMap && window.bimcraftMep.api.host.viewer().colorMap.size);
  ok(painted > 0, 'Color pipes by zone paints the pipes in the 3D view (' + painted + ' parts)');
  const colors = await page.evaluate(() => [...new Set(window.bimcraftMep.api.host.viewer().colorMap.values())]);
  ok(colors.length === 2, 'two zone colours are in use', colors.join());
  await shot('1-zones-colored');

  // ---- 2: the sizes
  console.log('\nSize gas pipes');
  const pipeRows = await page.$$eval(calcPane + ' [data-mepc-table="gas"] tbody tr', (t) => t.map((r) => [...r.cells].map((c) => c.textContent.trim())));
  ok(pipeRows.length >= 5 && new Set(pipeRows.map((r) => r[0])).size === 2, 'the table lists pipes of both zones', JSON.stringify(pipeRows.slice(0, 3)));
  const appTable = await page.$$eval(calcPane + ' [data-mepc-table="gas-apps"] tbody tr', (t) => t.map((r) => [...r.cells].map((c) => c.textContent.trim())));
  ok(appTable.length === 4 && appTable.every((r) => /kPa/.test(r[4])), 'the pressure left at each of the four appliances is shown', JSON.stringify(appTable));
  const proposals = () => page.evaluate(() => window.bimcraftMepCalc.state.last?.proposals || []);
  const prop1 = await proposals();
  const trunkP = prop1.find((p) => p.guid === trunk.guid);
  const branchP = prop1.filter((p) => p.guid !== trunk.guid);
  const SZ = (s) => { const m = String(s).match(/^(\d+)(?:-(\d+)\/(\d+))?(?:\/(\d+))?$/); if (!m) return NaN; if (m[4]) return Number(m[1]) / Number(m[4]); return Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0); };
  const sizeNow = (guid) => (prop1.find((p) => p.guid === guid)?.size) || r1.find((r) => r.guid === guid).size;
  ok(trunkP && SZ(sizeNow(trunk.guid)) > Math.max(...r1.filter((r) => r.guid !== trunk.guid).map((r) => SZ(sizeNow(r.guid)))), 'the trunk (' + sizeNow(trunk.guid) + ') is larger than every branch (' + r1.filter((r) => r.guid !== trunk.guid).map((r) => sizeNow(r.guid)).join(', ') + ')');
  await shot('2-sizes');

  // ---- 3: double an input
  console.log('\nDouble an appliance input');
  const before = JSON.stringify(prop1.map((p) => [p.guid, p.size]));
  await setBox(`[data-mepc-gas-app="${appRows[2]}"]`, 'input', kw[2] * 3);
  await page.click(calcPane + ' [data-mepc-check="gas"]');
  await page.waitForSelector(calcPane + ' [data-mepc-gas-zone]');
  const prop2 = await proposals();
  const warn = await page.$$eval(calcPane + ' [data-mepc-problems] li', (l) => l.map((x) => x.textContent));
  const grew = SZ(prop2.find((p) => p.guid === trunk.guid)?.size) > SZ(trunkP.size) || JSON.stringify(prop2.map((p) => [p.guid, p.size])) !== before;
  ok(grew || warn.some((w) => /below|too low|left/i.test(w)), 'a bigger input grows a branch or the trunk, or a warning says the pressure is too low', before + ' → ' + JSON.stringify(prop2.map((p) => p.size)) + ' ' + warn.join(' / '));
  await setBox(`[data-mepc-gas-app="${appRows[2]}"]`, 'input', kw[2]);
  await page.click(calcPane + ' [data-mepc-check="gas"]');
  await page.waitForSelector(calcPane + ' [data-mepc-gas-zone]');

  // ---- 4: write sizes, one undo step
  console.log('\nWrite sizes');
  await page.keyboard.press('Escape'); await page.evaluate(() => { try { window.bimcraftMep.api.host.select([]); } catch (e) { /* none */ } });   // nothing selected: the Properties panel has nothing stale to show after the undo
  const n0 = await changes();
  const before4 = (await fresh()).map((r) => r.size).join();
  await page.click(calcPane + ' [data-mepc-apply]');
  await settle(1500); await settled();
  const n1 = await changes();
  await page.evaluate(() => { const b = document.querySelector('[data-mtool="pipe"]'); return b && 0; });
  const after4 = (await fresh()).map((r) => r.size).join();
  ok(before4 !== after4 && n1 === n0 + 1, 'Write sizes changes the pipes in ONE change (' + before4 + ' → ' + after4 + ')', 'changes ' + n0 + ' → ' + n1 + '; said: ' + (await page.$eval(calcPane + ' [data-mepc-say]', (x) => x.textContent).catch(() => '?')));
  const dia = await page.evaluate(() => { const v = window.bimcraftMep.api.host.viewer(); return v && v.meshes ? v.meshes.length : 0; });
  ok(dia > 0, '3D view rebuilt with the new pipes');
  await shot('4-written');
  await page.locator('[data-undo]').first().dispatchEvent('click');
  await settle(1500); await settled();
  ok((await fresh()).map((r) => r.size).join() === before4 && (await changes()) === n0, 'ONE Undo takes all the sizes back');
  await page.click('[data-redo]').catch(() => {}); await settle(1200); await settled();
  if ((await fresh()).map((r) => r.size).join() !== after4) { await page.click(calcPane + ' [data-mepc-check="gas"]').catch(() => {}); await page.click(calcPane + ' [data-mepc-apply]').catch(() => {}); await settle(1500); }

  // ---- 5: CSV, sheet, save and reopen
  console.log('\nCSV, sheet, save and reopen');
  await page.click('[data-rtab="calc"]');
  await page.click(calcPane + ' [data-mepc-check="gas"]');
  await page.waitForSelector(calcPane + ' [data-mepc-report]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click(calcPane + ' [data-mepc-report]')]);
  const csvText = dl ? fs.readFileSync(await dl.path(), 'utf8') : '';
  ok(/gas-report/.test(dl?.suggestedFilename() || '') && /Zone/i.test(csvText) && csvText.split('\n').length > 10, 'Save report (CSV) downloads the settings, the pipe table and the appliance table', csvText.slice(0, 200));
  await page.locator('[data-pb-newsheet]').first().dispatchEvent('click');
  await page.waitForSelector('[data-sh-dialog][open]');
  const adds = await page.$$eval('[data-sh-add^="schedule:"]', (b) => b.map((x) => ({ ref: x.getAttribute('data-sh-add'), title: x.parentElement.textContent.trim() })));
  const gasAdd = adds.find((a) => /gas/i.test(a.title));
  ok(!!gasAdd, 'the sheet dialog lists the gas pipe sizes table', JSON.stringify(adds));
  if (gasAdd) { await page.click(`[data-sh-add="${gasAdd.ref}"]`); await page.waitForSelector('[data-sh-view="0"]'); ok(await page.$eval('[data-sh-stage]', (x) => /P1/.test(x.innerHTML) && /Zone|zone/.test(x.innerHTML)), 'the table is on the sheet with its pipes and zones'); await shot('5-sheet'); }
  await page.click('[data-sh-dialog] button[value="cancel"]');
  const sizesBefore = (await fresh()).map((r) => r.size).join();
  const [sv] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('[data-save]').first().dispatchEvent('click')]);
  const savedPath = path.join(TMP, 'gas.ifc');
  fs.copyFileSync(await sv.path(), savedPath);
  await page.reload({ waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.setInputFiles('[data-file]', savedPath);
  await waitStatus(/^Opened /);
  await settled().catch(() => {});
  await page.click('[data-rtab="calc"]');
  await page.click('[data-mepc-tab="gas"]');
  await page.waitForSelector(calcPane + ' [data-mepc-gas-inv]');
  const reopened = (await fresh()).map((r) => r.size).join();
  ok(reopened === sizesBefore, 'reopened: the pipe sizes are kept (' + reopened + ')');
  const inputs = await page.$$eval(calcPane + ' [data-mepc-gas-app] input[data-mepc-gas="input"]', (i) => i.map((x) => x.value));
  const src = await page.$eval(calcPane + ' [data-mepc-gas-source] input', (x) => x.value);
  const reg = await page.$eval(calcPane + ' [data-mepc-gas-reg] input', (x) => x.value);
  ok(inputs.join() === kw.join() && src === '14' && reg === '1.75', 'reopened: appliance inputs, the 14 kPa source and the 1.75 kPa regulator are kept', inputs.join() + ' / ' + src + ' / ' + reg);
  await page.locator('.tour-toast [data-k="no"]').click({ timeout: 3000 }).catch(() => {});
  const hasBtn = await page.waitForSelector(calcPane + ' [data-mepc-check="gas"]', { timeout: 15000 }).then(() => true).catch(() => false);
  if (!hasBtn) console.log('  pane: ' + (await page.$eval(calcPane, (x) => x.innerText.slice(0, 300)).catch(() => '?')));
  await page.locator(calcPane + ' [data-mepc-check="gas"]').dispatchEvent('click');
  await page.waitForSelector(calcPane + ' [data-mepc-gas-zone]');
  ok((await page.$$(calcPane + ' [data-mepc-gas-zone]')).length === 2, 'reopened: the check still finds the two zones');
  await shot('5-reopened');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
