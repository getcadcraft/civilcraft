#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stair-check.mjs — Check stairs (0.14 MW.219) in the lab, headless, with real clicks.
 *   flock /var/lock/cadcraft-browser.lock node tools/bimcraft-test/browser-stair-check.mjs [--shots <dir>]
 * Run as root: a session minted for the test admin (tools/cadcraft-test/admin.php session bimstairs). Fails on any console error.
 * A two-storey house with a straight, an L and a spiral stair (built here through BimCraft's own ops), the England pack ticked:
 * the list, a stair made too steep in Properties, Problems, Select failing, Fit to the rules and one Undo, a stair with a wall at its
 * top, the button in the Stair tool's options, and the built-in limits with no pack ticked.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

// ---- the two models, made in Node with the app's own ops
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; } };
const N = await import(path.join(APP, 'new-model.js'));
const OPS = await import(path.join(APP, 'model-ops.js'));
const ST = await import(path.join(APP, 'res-stair.js'));
const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
const { IfcModel } = await import(path.join(APP, 'ifc-model.js'));
const WebIFC = await import(path.join(APP, 'ifc/api.js'));
const FL = await import(path.join(APP, 'model-floors.js'));
(await import(path.join(APP, 'i18n.js'))).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });   // the stairs are named in words

async function model(name, build) {
  const text = N.newBuilding({ name, levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: name + '.ifc', now: new Date('2026-12-07T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng), levels = OPS.snapshotModel(ed).levels;
  build(ed, levels);
  return Buffer.from(ed.api.SaveModel(ed.mid));
}
const ring = (pts) => pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] }));
const stair = (ed, lv, o) => ed.modelChange(ST.placeStair({ level: lv.guid, angle: 0, width: 950, tread: 250, riserMax: 200, ...o }));
const house = await model('stair-house', (ed, [l1, l2]) => {
  ed.modelChange(OPS.drawWalls({ storey: l1.guid, segs: ring([[-1500, -2000], [10500, -2000], [10500, 9500], [-1500, 9500]]), typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  stair(ed, l1, { kind: 'straight', start: [0, 0] });
  stair(ed, l1, { kind: 'l', start: [0, 3500], well: false });
  ed.modelChange(FL.placeDrawnFloor({ storey: l2.guid, points: [[1500, 3000], [1750, 3000], [1750, 4000], [1500, 4000]] }));   // a strip of the floor above, over its seventh step
  stair(ed, l1, { kind: 'spiral', start: [8000, 2000], width: 900 });
});
const shortRun = await model('stair-short', (ed, [l1]) => {
  stair(ed, l1, { kind: 'straight', start: [0, 0], riserMax: 300 });
  ed.modelChange(OPS.drawWalls({ storey: l1.guid, segs: [{ a: [2350, -1500], b: [2350, 1500] }], typeKey: 'int-2x4', height: 3000 }));
});

const narrow = await model('stair-narrow', (ed, [l1]) => stair(ed, l1, { kind: 'straight', start: [0, 0], width: 700, tread: 254, riserMax: 196 }));   // MW.560: free on both sides
const boxed = await model('stair-boxed', (ed, [l1]) => {
  stair(ed, l1, { kind: 'straight', start: [0, 0], width: 700, tread: 254, riserMax: 196 });
  ed.modelChange(OPS.drawWalls({ storey: l1.guid, segs: [{ a: [-1000, 470], b: [9000, 470] }, { a: [-1000, -470], b: [9000, -470] }], typeKey: 'int-2x4', height: 3000 }));
});

// ---- the browser
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimstairs'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  page.on('response', (r) => { if (r.status() >= 400) console.log('       HTTP ' + r.status() + ' ' + r.url()); });
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout }).catch(async (e) => { console.log('       status text was: ' + JSON.stringify(await page.evaluate(() => document.querySelector('[data-status]')?.textContent || ''))); throw e; });
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const openModel = async (name, buffer) => {
    await page.setInputFiles('[data-file]', { name: name + '.ifc', mimeType: 'application/x-step', buffer });
    const ask = await page.waitForSelector('dialog[open] button[value="discard"]', { timeout: 4000 }).catch(() => null);   // a model with unsaved edits asks first
    if (ask) await ask.click();
    await waitStatus(new RegExp('^Opened ' + name), 120000);
    if (!(await page.isVisible('[data-plan-wrap]'))) await page.click('[data-model-toggle]');
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await settled();
  };
  const openSettings = async () => {
    await page.click('[data-settings-open]'); await page.waitForSelector('dialog[data-app-settings][open]');
    const tab = await page.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (tab) await tab.click();
    await page.click('dialog[data-app-settings] .shell-sec-nav button:text-is("Building regulations")');
    await page.waitForSelector('[data-regs-tree]');
  };
  const pickPack = async (...ids) => {
    await openSettings();
    for (const b of await page.$$('[data-regs-set] > .rg-row > .rg-twisty[aria-expanded="false"]')) await b.click();
    for (const id of await page.$$eval('[data-regs-on]', (bs) => bs.map((b) => b.dataset.regsOn))) {
      const box = page.locator(`[data-regs-on="${id}"]`);
      if ((await box.isChecked()) !== ids.includes(id)) await box.click();
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog[data-app-settings][open]', { state: 'detached', timeout: 5000 }).catch(() => {});
  };
  const table = () => page.$$eval('[data-stairs-check] tbody tr[data-stair]', (trs) => trs.map((tr) => ({ fails: tr.dataset.fails === 'true', selected: tr.getAttribute('aria-selected') === 'true', text: tr.textContent.replace(/\s+/g, ' '),
    cells: Object.fromEntries([...tr.querySelectorAll('td[data-col]')].map((td) => [td.dataset.col, { mark: td.dataset.mark, text: td.innerText.replace(/\s+/g, ' ') }])) })));
  const waitRows = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 });
  const status = () => page.textContent('[data-stairs-status]');
  const stairProblems = () => page.evaluate(() => (window.ccProblems?.store?.list({ accepted: 'show' }) || []).filter((p) => String(p.code).startsWith('stair.') && p.severity === 'warning').map((p) => p.code).sort());
  const picked = () => page.evaluate(() => window.bimcraftPlan?.view?.sel?.size ?? window.bimcraftPlan?.view?.selection?.size ?? null);
  const openFromTab = async () => { await page.click('[role="tab"]:has-text("Regulations")'); await page.click('[data-regs-stairs-open]'); await page.waitForSelector('[data-stairs-check][open] tbody tr'); };
  const closeList = () => page.click('[data-stairs-close]');

  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('cc-addons:bimcraft'); ['pack', 'on', 'mode', 'own'].forEach((k) => localStorage.removeItem('cc-addon:bimcraft:regs:' + k)); localStorage.removeItem('cc-regs:library'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('regs', true));
  await page.waitForFunction(() => window.ccAddons.list().find((x) => x.id === 'regs')?.state === 'active');
  await openModel('stair-house', house);
  await pickPack('gb-eng-building-regs');

  console.log('== 1, 6: the list');
  await openFromTab();
  await waitRows(() => document.querySelectorAll('[data-stairs-check] tr[data-stair]').length === 3);
  let rows = await table();
  const packLine = await page.textContent('[data-stairs-pack]');
  ok(rows.length === 3 && rows.every((r) => !r.fails), 'three rows, none failing', JSON.stringify(rows.map((r) => r.text)));
  ok(/Checked against .*England.*edition AD K/.test(packLine), 'the pack and its edition are named: ' + packLine);
  ok(rows[0].cells.riser.mark === 'meets' && /at most 220/.test(rows[0].cells.riser.text) && rows[0].cells.rg.mark === 'meets' && rows[0].cells.width.mark === 'none' && /not in this pack/.test(rows[0].cells.width.text), 'values, limits and marks: ' + JSON.stringify([rows[0].cells.riser.text, rows[0].cells.rg.text, rows[0].cells.width.text]));
  const spiral = rows.find((r) => /Spiral/.test(r.text));
  ok(spiral && /measured on the walking line/.test(spiral.text) && spiral.cells.going.mark === 'meets', 'the spiral row says its going is measured on the walking line');
  console.log('       headroom cells: ' + rows.map((r) => r.cells.headroom?.text).join(' | '));
  await shot('1-list');

  console.log('== 2: the straight stair made too steep in Properties');
  await page.click('[data-stairs-check] tr[data-stair] >> nth=0');
  await page.waitForTimeout(600);
  console.log('       after a row click: ' + JSON.stringify({ row: (await table())[0].selected, risermax: await page.$('[data-mp-strisermax]') !== null }));
  await shot('2a-row-click');
  ok((await table())[0].selected, 'a row click selects the stair');
  await closeList();
  await page.click('[role="tab"]:has-text("Properties")').catch(() => {});
  const field = page.locator('[data-mp-strisermax]');
  ok(await field.count() === 1, 'the selected stair shows its Properties');
  await field.fill('300');
  await field.press('Enter');
  await settled();
  await openFromTab();
  await waitRows(() => document.querySelector('[data-stairs-check] tr[data-stair]')?.dataset.fails === 'true');
  rows = await table();
  ok(rows[0].cells.riser.mark === 'fails' && rows[0].cells.rg.mark === 'fails' && rows.filter((r) => r.fails).length === 1, 'its riser and 2R + G cells fail, the others do not: ' + JSON.stringify([rows[0].cells.riser.text, rows[0].cells.rg.text]));
  await page.waitForFunction(() => (window.ccProblems?.store?.list({ accepted: 'show' }) || []).some((p) => p.code === 'stair.rise2going.range'), null, { timeout: 20000 });
  const probs = await stairProblems();
  ok(probs.includes('stair.riser.max') && probs.includes('stair.rise2going.range'), 'Problems has the same failures: ' + probs.join());

  console.log('== 3: Select failing');
  await page.click('[data-stairs-check] tr[data-stair] >> nth=1');
  await page.click('[data-stairs-failing]');
  await page.waitForTimeout(800);
  rows = await table();
  ok(rows[0].selected && !rows[1].selected && !rows[2].selected && /1 failing stair selected/.test(await status()), 'only the steep stair is selected: ' + await status());
  ok(await picked() === 1, 'one object is selected on the plan', String(await picked()));
  await shot('3-select-failing');

  console.log('== 4: Fit to the rules, then one Undo');
  await page.click('[data-stairs-fit]');
  await waitRows(() => /refitted/.test(document.querySelector('[data-stairs-status]')?.textContent || ''));
  await settled();
  await waitRows(() => document.querySelector('[data-stairs-check] tr[data-stair]')?.dataset.fails === 'false');
  rows = await table();
  ok(/^1 stair refitted\./.test(await status()) && rows[0].cells.riser.mark === 'meets' && rows[0].cells.rg.mark === 'meets' && rows[0].cells.pitch.mark === 'meets', 'refitted: ' + await status() + ' | ' + rows[0].cells.riser.text);
  ok(/214/.test(rows[0].cells.riser.text), 'fourteen risers of 214 mm (the fewest under 220)');
  await shot('4-fitted');
  await closeList();
  await page.click('[data-undo]').catch(async () => { await page.keyboard.press('Control+z'); });
  await settled();
  await openFromTab();
  await waitRows(() => document.querySelector('[data-stairs-check] tr[data-stair]')?.dataset.fails === 'true');
  rows = await table();
  ok(rows[0].cells.riser.mark === 'fails' && /300/.test(rows[0].cells.riser.text) && !rows[1].fails && !rows[2].fails, 'one Undo brings the steep stair back: ' + rows[0].cells.riser.text);
  await closeList();

  console.log('== the Stair tool\'s options');
  await page.click('[role="tab"]:has-text("Properties")');
  await shot('4b-before-stair-tool');
  if (!(await page.isVisible('[data-mtool="stair"]'))) await page.click('[data-stair-ramp-tools] > summary');
  await shot('4c-menu');
  await page.click('[data-mtool="stair"]');
  await page.waitForSelector('[data-mopts="stair"]:not([hidden])');
  await shot('5-stair-options');
  await page.click('[data-res-checkstairs]');
  await page.waitForSelector('[data-stairs-check][open] tr[data-stair]');
  ok((await table()).length === 3, 'its Check stairs button opens the same list');
  await closeList();
  await page.keyboard.press('Escape');

  console.log('== 5: a wall at the top of a steep stair');
  await openModel('stair-short', shortRun);
  await pickPack('gb-eng-building-regs');
  await openFromTab();
  await waitRows(() => document.querySelectorAll('[data-stairs-check] tr[data-stair]').length === 1);
  await page.click('[data-stairs-failing]');
  const before = (await table())[0].cells.riser.text;
  await page.click('[data-stairs-fit]');
  await waitRows(() => /could not be/.test(document.querySelector('[data-stairs-status]')?.textContent || ''));
  const why = await status();
  ok(/0 stairs refitted, 1 could not be \(.*the run is too short for 14 risers\)/.test(why), 'the summary says why: ' + why);
  ok((await table())[0].cells.riser.text === before, 'the stair is unchanged');
  await shot('6-short-run');

  console.log('== no pack ticked');
  await closeList();
  await pickPack();
  await openFromTab();
  await waitRows(() => /built-in/.test(document.querySelector('[data-stairs-pack]')?.textContent || ''));
  rows = await table();
  ok(rows[0].cells.riser.mark === 'fails' && rows[0].cells.headroom, 'the built-in limits, said so: ' + await page.textContent('[data-stairs-pack]'));

  console.log('== the United States pack: width, headroom and handrail');
  await closeList();
  await openModel('stair-house', house);
  await pickPack('us-irc-2021');
  await openFromTab();
  await waitRows(() => /IRC 2021/.test(document.querySelector('[data-stairs-pack]')?.textContent || '') && document.querySelectorAll('[data-stairs-check] tr[data-stair]').length === 3);
  rows = await table();
  ok(rows[0].cells.rail && rows[0].cells.headroom.mark === 'meets' && rows[1].cells.headroom.mark === 'fails' && /at least 2,?032/.test(rows[1].cells.headroom.text), 'headroom under the floor above fails, handrail column there: ' + JSON.stringify(rows.map((r) => r.cells.headroom.text)));
  await page.waitForFunction(() => (window.ccProblems?.store?.list({ accepted: 'show' }) || []).some((p) => p.code === 'stair.headroom.min' && p.severity === 'warning'), null, { timeout: 20000 });
  ok(true, 'Problems has the headroom failure too');
  await shot('7-us');
  console.log('== MW.560: Fit to the rules also widens a stair');
  await closeList();
  const widthOf = async () => (await table())[0].cells.width;
  await openModel('stair-narrow', narrow);
  await pickPack('us-irc-2021');
  await openFromTab();
  await waitRows(() => document.querySelectorAll('[data-stairs-check] tr[data-stair]').length === 1);
  let wc = await widthOf();
  ok(wc.mark === 'fails' && /700|27/.test(wc.text), 'a 700 mm stair: its width fails: ' + wc.text);
  await page.click('[data-stairs-failing]');
  await page.click('[data-stairs-fit]');
  await waitRows(() => /refitted/.test(document.querySelector('[data-stairs-status]')?.textContent || ''));
  await settled();
  await waitRows(() => document.querySelector('[data-stairs-check] tr[data-stair]')?.dataset.fails === 'false');
  wc = await widthOf();
  ok(wc.mark === 'meets' && /^1 stair refitted\./.test(await status()), 'Fit: the width meets, ' + await status() + ' | ' + wc.text);
  await shot('8-widened');
  await closeList();
  await page.click('[data-undo]').catch(async () => { await page.keyboard.press('Control+z'); });
  await settled();
  await openFromTab();
  await waitRows(() => document.querySelector('[data-stairs-check] tr[data-stair]')?.dataset.fails === 'true');
  wc = await widthOf();
  ok(wc.mark === 'fails' && /700|27/.test(wc.text), 'one Undo puts the width back: ' + wc.text);
  await closeList();
  await openModel('stair-boxed', boxed);
  await openFromTab();
  await waitRows(() => document.querySelectorAll('[data-stairs-check] tr[data-stair]').length === 1);
  await page.click('[data-stairs-failing]');
  await page.click('[data-stairs-fit]');
  await waitRows(() => /could not be/.test(document.querySelector('[data-stairs-status]')?.textContent || ''));
  ok(/0 stairs refitted, 1 could not be \(.*no room to widen it/.test(await status()), 'between two walls: ' + await status());
  ok((await widthOf()).mark === 'fails', 'the stair is unchanged');
  await shot('9-no-room');
  await page.evaluate(() => window.ccAddons.loader.setEnabled('regs', false));
  await page.waitForFunction(() => window.ccAddons.list().find((x) => x.id === 'regs')?.state === 'off');
  ok(!(await page.$('[data-stairs-check]')) && !(await page.$('[data-res-checkstairs]')), 'the add-on off: the list and the button are gone');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e.message).split('\n').slice(0, 4).join(' / '));
} finally {
  await browser.close();
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
