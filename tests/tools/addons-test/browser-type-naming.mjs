#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-type-naming.mjs — Type naming rules (MW.33) in the real /lab/bimcraft page. Run as root, alone, nice, with a timeout:
 *   nice timeout 600 node tools/addons-test/browser-type-naming.mjs [--shots dir]
 * A new building with a room, two doors and a second door size; three layered wall types written through the add-on's own model.write
 * (two with the same layers); the add-on is switched on; the panel's preview shows the right names and flags the duplicate; Apply renames
 * the checked types in one undo step (the project browser's types follow); Undo restores them; Redo again; export / import round trip;
 * the PIN lock; run on open.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/type-naming');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + String(typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'typenaming'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location().url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (n, focus) => { await page.evaluate((f) => { const t = (f && document.querySelector(f)) || document.querySelector('[data-tn-table]') || document.querySelector('[data-type-naming]'); t?.scrollIntoView({ block: 'start' }); }, focus).catch(() => {}); await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 60000 });
const tn = (sel) => page.locator('[data-type-naming] ' + sel);
const read = () => page.evaluate(async () => {   // every type's name, as the add-on reads the model
  const M = await import('/assets/apps/bimcraft/dev/addons/type-naming/lib/model.js');
  return window.__typeNaming.api.model.read((w) => M.readTypes(w).records.map((r) => ({ id: r.id, cat: r.category, name: r.name, number: r.number, fam: r.family })));
});
const untilModel = async (re, ms = 120000) => {   // the opened model is readable and has a type whose name matches
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const r = await read().catch(() => null); if (r && r.some((x) => re.test(x.name))) return true; await page.waitForTimeout(1000); }
  return false;
};
const names = async (cat) => (await read()).filter((r) => r.cat === cat).map((r) => r.name).sort();
const panelReady = () => page.waitForSelector('[data-type-naming]', { state: 'attached', timeout: 20000 });
const showTab = async () => {
  await page.evaluate(() => { const b = document.querySelector('[data-rtab="addon-type-naming-type-naming"]'); if (b) b.click(); });
  await panelReady();
};
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:type-naming:')) localStorage.removeItem(k); } catch (e) { /* none */ } });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'type-naming' && a.state !== 'loading'), null, { timeout: 30000 });
  const e0 = await page.evaluate(() => window.ccAddons.list().find((a) => a.id === 'type-naming'));
  ok(e0 && e0.state === 'off' && e0.manifest.apps.join() === 'bimcraft', 'the add-on is in the lab list, off, for BimCraft only', e0 && { state: e0.state, reason: e0.reason });

  // a building: a room, two doors, one more door size
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Naming house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Naming house/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-mtool="wall"]');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="door"]');
  await planClick(1500, 0); await settled(); await planClick(4000, 0); await settled();
  await page.keyboard.press('Escape');
  // switch the add-on on (Settings, Add-ons; else the loader)
  let how = 'settings';
  try {
    await page.keyboard.press('Control+Comma');
    if (!(await page.$('dialog[open]')) && (await page.$('[data-settings-open]'))) await page.click('[data-settings-open]', { timeout: 4000 });
    if (await page.$('dialog[open] [data-settings-tab="general"]')) await page.evaluate(() => document.querySelector('dialog[open] [data-settings-tab="general"]').click());
    const nav = page.locator('dialog[open] .shell-sec-nav button', { hasText: /^\s*Add-ons\s*$/ });
    if (await nav.count()) await nav.first().click();
    await page.waitForSelector('[data-addon-toggle="type-naming"]', { state: 'visible', timeout: 8000 });
    await page.click('[data-addon-toggle="type-naming"]', { timeout: 8000 });
  } catch { how = 'loader'; await page.evaluate(() => window.ccAddons.loader.setEnabled('type-naming', true)); }
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'type-naming')?.state === 'active', null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('[data-settings-close]')?.click());
  ok(true, 'switched on (' + how + ')');
  await page.waitForFunction(() => !!window.__typeNaming, null, { timeout: 10000 });

  // second door size, then layered types, through the add-on's own write (one undo step each)
  await page.evaluate(async () => {
    const FO = await import('/assets/apps/bimcraft/dev/family-ops.js');
    const FM = await import('/assets/apps/bimcraft/dev/family-model.js');
    window.__tn = { FO, FM };
  });
  await page.evaluate(async () => {
    const WA = await import('/assets/apps/bimcraft/dev/wall-assemblies.js');
    const L = (mat, t, fn = 'finish', core = false) => ({ mat, t, function: fn, core });
    await window.__typeNaming.api.model.write('seed layered types', (w) => {
      const base = { version: 1, exterior: false };
      WA.writeAssembly(w, { ...base, key: 'wall-part-a', name: 'Partition A', layers: [L('gypsum', 12.5), L('gypsum', 12.5), L('studs', 100, 'structure', true), L('gypsum', 12.5)] });
      WA.writeAssembly(w, { ...base, key: 'wall-part-b', name: 'Partition B', layers: [L('gypsum', 12.5), L('gypsum', 12.5), L('studs', 100, 'structure', true), L('gypsum', 12.5)] });
      WA.writeAssembly(w, { ...base, key: 'wall-brick', name: 'Brick cavity', layers: [L('brick', 102.5), L('insulation', 50, 'insulation'), L('concrete', 150, 'structure', true), L('gypsum', 12.5)] });
      WA.writeAssembly(w, { ...base, key: 'floor-slab', name: 'Slab 1', layers: [L('flooring', 15), L('concrete', 150, 'structure', true)] });
    });
  });
  const before = await read();
  const bWalls = before.filter((r) => r.cat === 'wall').map((r) => r.name).sort();
  ok(['Brick cavity', 'Partition A', 'Partition B'].every((n) => bWalls.includes(n)) && before.some((r) => r.cat === 'door'), 'the model has layered wall types and a door type', before.map((r) => r.cat + ':' + r.name));
  await showTab();
  await shot0();
  await tn('[data-tn-starter="metric"]').click();
  await tn('[data-tn-preview]').click();
  await page.waitForSelector('[data-tn-table]');
  const rowsOf = () => page.evaluate(() => [...document.querySelectorAll('[data-tn-row]')].map((tr) => ({ old: tr.querySelector('[data-tn-old]').textContent, nw: tr.querySelector('[data-tn-new]').textContent, status: tr.dataset.tnStatus, on: tr.querySelector('input').checked, dim: tr.className })));
  let rows = await rowsOf();
  const row = (n) => rows.find((r) => r.old === n);
  ok(row('Partition A')?.nw === 'Wall 137.5 - 2x12.5 Gypsum board + 100 Wood framing + 12.5 Gypsum board' && row('Partition B')?.nw === row('Partition A')?.nw, 'two identical partitions get the same merged-layer name', rows.map((r) => r.nw));
  ok(row('Partition A').status === 'dup' && row('Partition B').status === 'dup' && !row('Partition A').on, 'both are flagged as duplicates and start unticked');
  ok(/^Wall 315 - 102\.5 Brick veneer \+ 50 Insulation/.test(row('Brick cavity')?.nw || '') && row('Brick cavity').status === 'change' && row('Brick cavity').on, 'the brick wall is named from its layers, outside to inside', row('Brick cavity'));
  ok(/^Floor 165 - 15 /.test(row('Slab 1')?.nw || ''), 'a floor type is named too', row('Slab 1'));
  ok(rows.some((r) => /^Single swing door [\d.]+x[\d.]+$/.test(r.nw)), 'a door type is named from family and size', rows.filter((r) => /door/i.test(r.old)));
  await shot('mw33-01-preview');

  // tick one of the duplicate pair, Apply = one undo step
  const histBefore = await page.evaluate(() => (window.ccAddons && 1));
  await page.locator('[data-tn-row] input').nth(rows.findIndex((r) => r.old === 'Partition A')).check();
  await page.waitForFunction(() => document.querySelector('[data-tn-count]')?.textContent.startsWith('3 of'), null, { timeout: 5000 }).catch(() => {});
  await shot('mw33-02-ticked');
  const apply = tn('[data-tn-apply]');
  const label = await apply.textContent();
  await apply.click();
  await page.waitForSelector('[data-tn-notice]');
  await settled();
  const after = await names('wall');
  ok(after.includes('Wall 137.5 - 2x12.5 Gypsum board + 100 Wood framing + 12.5 Gypsum board') && after.includes('Partition B') && !after.includes('Partition A'), 'Apply renamed the ticked types; the unticked duplicate kept its name', { label, after });
  ok(after.some((n) => /^Wall 315 - /.test(n)), 'the brick wall type was renamed', after);
  ok((await names('floor')).some((n) => /^Floor 165/.test(n)), 'the floor type was renamed');
  // the app's own wall type list follows (the browser refresh after the write)
  await page.click('[data-mtool="wall"]');
  const inUi = await page.evaluate(() => [...document.querySelectorAll('option, [data-pb-type], .bc-pb-row, summary')].some((e) => /Wall 315 - 102\.5 Brick veneer/.test(e.textContent)) || /Wall 315 - 102\.5 Brick veneer/.test(document.body.innerText));
  await page.keyboard.press('Escape');
  ok(inUi, 'the app\'s own wall type list shows the new name');
  await shot('mw33-03-applied');
  // one undo step
  await page.keyboard.press('Control+z'); await settled();
  const undone = await names('wall');
  ok(undone.includes('Partition A') && undone.includes('Brick cavity') && !undone.some((n) => /^Wall \d/.test(n)), 'Undo restores every old name in one step', undone);
  ok((await names('floor')).includes('Slab 1'), 'and the floor type');
  await page.keyboard.press('Control+Shift+z'); await settled();
  ok((await names('wall')).some((n) => /^Wall 137\.5/.test(n)), 'Redo renames again');
  await page.keyboard.press('Control+z'); await settled();


  // ===================================================================================== groups, views, section lines, elevation markers, sheets (0.13.1)
  console.log('== groups, views, sheets');
  await page.evaluate(async () => {
    const A = window.bimcraftRes.api, say = (x) => x;
    const SO = await import('/assets/apps/bimcraft/dev/spaces-ops.js');
    const RS = await import('/assets/apps/bimcraft/dev/res-sheets.js');
    const VM = await import('/assets/apps/bimcraft/dev/views-model.js');
    const VC = await import('/assets/apps/bimcraft/dev/view-copies.js');
    const ML = await import('/assets/apps/bimcraft/dev/model-levels.js');
    const lvl = window.__typeNaming.api.model.read((w) => ML.readLevels(w).map((l) => l.guid))[0];
    const walls = window.bimcraftPlan.state.data.walls.map((x) => x.guid).slice(0, 2);
    const go = async (opf, label) => { await A.commit(opf, { label, verb: 'Made' }); await new Promise((r) => setTimeout(r, 400)); };
    await go(SO.groupOp({ name: 'Living walls', members: walls }), 'group');
    await go(VM.saveCallout({ name: 'Entry detail', parent: 'plan:' + lvl, crop: [0, 0, 3000, 2000], scale: 50 }), 'callout');
    await go(VC.duplicateView({ of: 'plan:' + lvl, mode: 'own', name: 'Level 1 copy' }), 'copy');
    await go(RS.placeSectionLine({ level: lvl, a: [1000, -1000], b: [1000, 5000], look: 'left', name: 'Q' }), 'sec Q');
    await go(RS.placeSectionLine({ level: lvl, a: [4000, -1000], b: [4000, 5000], look: 'right', name: 'Z' }), 'sec Z');
    await go(RS.placeElevationMarker({ level: lvl, at: [3000, -3000], toward: [3000, 0], name: '9' }), 'elev');
    const secs = window.__typeNaming.api.model.read((w) => RS.readSectionLines(w).filter((x) => x.kind !== 'elevation').map((x) => x.guid));
    await go(VM.saveSheet({ number: 'Z7', title: 'First sheet', paper: 'A1', views: [{ kind: 'plan', ref: lvl, x: 300, y: 250, ratio: 50 }] }), 'sheet 1');
    await go(VM.saveSheet({ number: 'Z9', title: 'Second sheet', paper: 'A3', views: [{ kind: 'section', ref: secs[0], x: 300, y: 250, ratio: 50 }] }), 'sheet 2');
  });
  await settled();
  const struct = async () => (await read()).filter((r) => ['group', 'view', 'section', 'elevation', 'sheet'].includes(r.cat)).map((r) => r.cat + ':' + (r.cat === 'sheet' ? r.number + '|' : '') + r.name).sort();
  const sBefore = await struct();
  console.log('  info  before', JSON.stringify(sBefore));
  ok(sBefore.includes('group:Living walls') && sBefore.includes('view:Entry detail') && sBefore.includes('section:Q') && sBefore.includes('elevation:9') && sBefore.includes('sheet:Z7|First sheet'), 'the add-on reads the model\'s group, callout, view copy, section lines, elevation marker and sheets', sBefore);
  await showTab();
  await tn('[data-tn-starter="metric"]').click();
  await tn('[data-tn-preview]').click();
  await page.waitForSelector('[data-tn-table]');
  rows = await rowsOf();
  const nameOf = (re) => rows.find((r) => re.test(r.old));
  console.log('  info  preview', JSON.stringify(rows.filter((r) => !/^(Partition|Brick|Slab|Exterior|Interior|Single)/.test(r.old)).map((r) => r.old + ' => ' + r.nw + ' [' + r.status + ']')));
  ok(/^Group - Level 1 - 2 elements$/.test(nameOf(/^Living walls$/)?.nw || ''), 'group: new name from level and member count', nameOf(/^Living walls$/));
  ok(nameOf(/^Entry detail$/)?.nw === 'Callout - Level 1 - 1:50 - 1' && /^Copy of plan - Level 1 - 2$/.test(nameOf(/^Level 1 copy$/)?.nw || ''), 'views: callout and plan copy named from kind, level, scale and a running number', [nameOf(/^Entry detail$/), nameOf(/^Level 1 copy$/)]);
  ok(nameOf(/^Q$/)?.nw === 'S1' && nameOf(/^Z$/)?.nw === 'S2' && nameOf(/^9$/)?.nw === 'E1', 'section lines S1, S2 and the elevation marker E1');
  ok(nameOf(/^Z7 First sheet$/)?.nw === 'A102 Level 1' && /^A103 Section Q$/.test(nameOf(/^Z9 Second sheet$/)?.nw || '') && nameOf(/^A-101 /)?.nw === 'A101 Level 1', 'sheets: numbers A101, A102, A103 in the order of the old numbers, titles from the main view', [nameOf(/^Z7 /), nameOf(/^Z9 /)]);
  await shot('mw33-b-01-preview', '[data-tn-row^="group:"], [data-tn-row^="view:"]');
  // Select all, Apply: ONE undo step for all of it
  await tn('[data-tn-all]').click();
  await page.waitForFunction(() => /^\d+ of \d+ selected/.test(document.querySelector('[data-tn-count]')?.textContent || ''), null, { timeout: 5000 });
  const wallsBefore = await names('wall');
  await tn('[data-tn-apply]').click();
  await page.waitForSelector('[data-tn-notice]'); await settled();
  const sAfter = await struct();
  console.log('  info  after', JSON.stringify(sAfter));
  ok(sAfter.includes('group:Group - Level 1 - 2 elements') && sAfter.includes('view:Callout - Level 1 - 1:50 - 1') && sAfter.includes('section:S1') && sAfter.includes('section:S2') && sAfter.includes('elevation:E1') && sAfter.includes('sheet:A101|Level 1') && sAfter.includes('sheet:A102|Level 1') && sAfter.some((x) => /^sheet:A103\|Section/.test(x)), 'Apply renamed the group, the views, the section lines, the elevation marker and both sheets (name and number)', sAfter);
  ok((await names('wall')).some((n) => /^Wall \d/.test(n)), 'and the types in the same step');
  await shot('mw33-b-02-applied', '[data-tn-row^="view:"]');
  const inApp = await page.evaluate(async () => {   // the app's own readers see the renamed sheets, callout and group (what the browser and sheets read)
    const VM = await import('/assets/apps/bimcraft/dev/views-model.js');
    const MG = await import('/assets/apps/bimcraft/dev/model-groups.js');
    return window.__typeNaming.api.model.read((w) => ({ sheets: VM.readSheets(w).map((x) => x.number + '|' + x.title + '|' + x.views.length), callouts: VM.readCallouts(w).map((x) => x.name), groups: MG.readGroups(w).map((x) => x.name) }));
  });
  ok(inApp.sheets.some((x) => /^A102\|Level 1\|1$/.test(x)) && inApp.sheets.every((x) => /\|1$/.test(x)) && inApp.callouts.includes('Callout - Level 1 - 1:50 - 1') && inApp.groups.includes('Group - Level 1 - 2 elements'), 'the app\'s own readers show them, and each sheet keeps its view', inApp);
  await page.keyboard.press('Control+z'); await settled();
  const sUndone = await struct();
  ok(JSON.stringify(sUndone) === JSON.stringify(sBefore) && JSON.stringify(await names('wall')) === JSON.stringify(wallsBefore), 'Undo restores every group, view, section, elevation and sheet name and number, and the types, in one step', { sUndone });
  await page.keyboard.press('Control+Shift+z'); await settled();
  ok(JSON.stringify(await struct()) === JSON.stringify(sAfter), 'Redo renames them all again');
  await page.keyboard.press('Control+z'); await settled();
  // duplicate sheet numbers are flagged: a number rule that gives every sheet the same number
  await showTab();
  await page.evaluate(() => window.__typeNaming.state.open.add('sheet'));
  await tn('[data-tn-starter="metric"]').click();
  await page.waitForSelector('[data-type-naming] [data-tn-cat="sheet"][open] [data-tn-addnumtok]');
  console.log('  info  sheet rule', await page.evaluate(() => JSON.stringify(window.__typeNaming.state.set.rules.sheet).slice(0, 300)), await page.evaluate(() => document.querySelector('[data-tn-cat="sheet"]')?.outerHTML.slice(0, 300)));
  console.log('  info  sheet block', await page.evaluate(() => [...document.querySelectorAll('[data-tn-cat="sheet"] [data-tn-token]')].map((e) => e.dataset.tnToken + ':' + !!e.querySelector('[data-tn-tokdel]')).join(',')));
  await page.locator('[data-type-naming] [data-tn-cat="sheet"] [data-tn-token="number"] [data-tn-tokdel]').first().click();
  await page.waitForSelector('[data-type-naming] [data-tn-cat="sheet"] [data-tn-addnumtok]');
  await tn('[data-tn-preview]').click(); await page.waitForSelector('[data-tn-table]');
  rows = await rowsOf();
  const dupSheets = rows.filter((r) => /^Z[79] /.test(r.old));
  ok(dupSheets.length === 2 && dupSheets.every((r) => r.status === 'dup'), 'two sheets that would get the same number are both flagged as duplicates', dupSheets);
  await shot('mw33-b-03-dup-sheet-number', '[data-tn-row^="sheet:"]');
  const dupRow = page.locator('[data-tn-row][data-tn-status="dup"]').filter({ hasText: 'Z7' });
  await dupRow.locator('input').check();
  ok(await page.evaluate(() => window.__typeNaming.state.rows.filter((r) => r.category === 'sheet' && r.checked && !r.blocked).length) === 1, 'tick one of the pair: it can take the number, the other stays blocked');
  await tn('[data-tn-starter="metric"]').click();
  // the lock covers the new categories
  await tn('[data-tn-pin]').fill('2468'); await tn('[data-tn-lockset]').click();
  await page.waitForSelector('[data-tn-lockagain]'); await tn('[data-tn-lockagain]').click();
  await page.waitForSelector('[data-tn-unlock]');
  await page.evaluate(() => { const o = window.__typeNaming.state.open; for (const c of ['group', 'view', 'section', 'elevation', 'sheet']) o.add(c); });
  await tn('[data-tn-unlock]').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('[data-tn-unlock]').click());
  await page.waitForSelector('[data-tn-error]');
  ok(await page.evaluate(() => ['group', 'view', 'section', 'elevation', 'sheet'].every((c) => document.querySelector('[data-tn-enabled="' + c + '"]').disabled && [...document.querySelectorAll('[data-tn-cat="' + c + '"] input, [data-tn-cat="' + c + '"] select, [data-tn-cat="' + c + '"] button')].every((e) => e.disabled))), 'the PIN lock disables the group, view, section, elevation and sheet rules too');
  await tn('[data-tn-pin]').fill('2468'); await tn('[data-tn-unlock]').click();
  await page.waitForSelector('[data-tn-unlockall]'); await tn('[data-tn-unlockall]').click();
  // export / import round trip carries the new categories; an old file without them still imports
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), tn('[data-tn-export]').click()]);
  const ej2 = JSON.parse(fs.readFileSync(await dl2.path(), 'utf8'));
  ok(ej2.rules.sheet?.numberTokens?.length === 2 && ej2.rules.group?.enabled && ej2.rules.view?.tokens.length === 4 && ej2.rules.section && ej2.rules.elevation, 'Export carries the group, view, section, elevation and sheet rules (sheet number parts too)');
  const tmp2 = path.join(SHOTS, 'exported-set-b.json'); fs.writeFileSync(tmp2, JSON.stringify(ej2));
  await tn('[data-tn-starter="imperial"]').click();
  await tn('[data-tn-file]').setInputFiles(tmp2);
  await page.waitForFunction(() => window.__typeNaming.state.set.units === 'metric' && !!window.__typeNaming.state.set.rules.sheet?.numberTokens?.length, null, { timeout: 5000 });
  ok(true, 'Import brings the new categories back');
  const oldFile = { format: 'cadcraft-type-naming', version: 1, name: 'Old file', units: 'metric', round: 1, rules: { wall: { enabled: true, tokens: [{ type: 'text', text: 'W' }] } } };
  fs.writeFileSync(tmp2, JSON.stringify(oldFile));
  await tn('[data-tn-file]').setInputFiles(tmp2);
  await page.waitForFunction(() => window.__typeNaming.state.set.name === 'Old file', null, { timeout: 5000 });
  ok(await page.evaluate(() => !window.__typeNaming.state.set.rules.sheet?.enabled), 'a file from before groups, views and sheets still imports');
  await showTab();
  await page.evaluate(() => { const d = document.querySelector('[data-type-naming] [data-tn-cat="sheet"]'); if (d) d.open = true; });
  ok(await page.evaluate(() => { const c = document.querySelector('[data-tn-enabled="sheet"]'); return !!c && !c.checked; }), 'its sheet rule is there, switched off');
  await tn('[data-tn-starter="metric"]').click();

  // export / import round trip
  await showTab();
  await tn('[data-tn-repl]').fill('Gypsum -> GWB'); await tn('[data-tn-repl]').dispatchEvent('change');
  await page.waitForSelector('[data-type-naming]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), tn('[data-tn-export]').click()]);
  const exported = fs.readFileSync(await dl.path(), 'utf8');
  const ej = JSON.parse(exported);
  ok(ej.format === 'cadcraft-type-naming' && ej.replacements[0]?.replace === 'GWB' && ej.rules.wall.enabled, 'Export gives a JSON rule set with the rules and the replacement pair', dl.suggestedFilename());
  await tn('[data-tn-starter="imperial"]').click();
  ok((await page.evaluate(() => window.__typeNaming.state.set.units)) === 'imperial', 'the starter swapped the rules to imperial');
  const tmp = path.join(SHOTS, 'exported-set.json'); fs.writeFileSync(tmp, exported);
  await tn('[data-tn-file]').setInputFiles(tmp);
  await page.waitForFunction(() => window.__typeNaming.state.set.units === 'metric' && window.__typeNaming.state.set.replacements.length === 1, null, { timeout: 5000 });
  ok(true, 'Import brings the same rule set back (metric, one replacement)');
  await tn('[data-tn-preview]').click(); await page.waitForSelector('[data-tn-table]');
  rows = await rowsOf();
  ok(rows.some((r) => /2x12\.5 GWB board/.test(r.nw)), 'the replacement pair shows in the new names', rows.map((r) => r.nw));
  await shot('mw33-04-import-replace');
  // bad file
  fs.writeFileSync(tmp, '{"format":"nope"}');
  await tn('[data-tn-file]').setInputFiles(tmp);
  await page.waitForSelector('[data-tn-error]');
  ok(/not a type naming rule set/.test(await tn('[data-tn-error]').textContent()), 'a wrong file is refused with a plain message');

  // admin lock
  await tn('[data-tn-pin]').fill('4321'); await tn('[data-tn-lockset]').click();
  await page.waitForSelector('[data-tn-lockagain]');
  await tn('[data-tn-lockagain]').click();
  await page.waitForSelector('[data-tn-unlock]');
  ok(await tn('[data-tn-enabled="wall"]').isDisabled() && /not security/.test(await tn('[data-tn-locknote]').textContent()), 'locked: the rule controls are disabled and the UI says it is a convenience lock, not security');
  const stored = await page.evaluate(() => JSON.stringify(window.__typeNaming.state.set.lock));
  ok(!stored.includes('4321') && /"hash":"[0-9a-f]{64}"/.test(stored), 'the PIN is stored hashed');
  await tn('[data-tn-pin]').fill('0000'); await tn('[data-tn-unlock]').click();
  await page.waitForSelector('[data-tn-error]');
  ok(await tn('[data-tn-enabled="wall"]').isDisabled(), 'a wrong PIN leaves it locked');
  await tn('[data-tn-pin]').fill('4321'); await tn('[data-tn-unlock]').click();
  await page.waitForSelector('[data-tn-lockagain]');
  ok(!(await tn('[data-tn-enabled="wall"]').isDisabled()), 'the right PIN unlocks for the session');
  await tn('[data-tn-unlockall]').click();
  await shot('mw33-05-lock');

  // run on open, silent: a model that opens with types the rules would rename is renamed in one undo step
  await tn('[data-tn-runonopen]').selectOption('apply');
  ok(await page.evaluate(() => window.__typeNaming.state.runOnOpen) === 'apply', 'run on open is a setting (off by default, now silent apply)');
  const def = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => /type-naming:runOnOpen/.test(x)); return k && localStorage.getItem(k); });
  ok(def === '"apply"', 'saved with the add-on storage', def);
  const house = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
  await page.setInputFiles('[data-file]', house);
  await page.getByRole('button', { name: 'Discard changes' }).click({ timeout: 8000 }).catch(() => {});
  await untilModel(/Picture window/);
  await page.waitForFunction(() => /on open/.test(window.__typeNaming.state.notice), null, { timeout: 120000 }).catch(() => {});   // the settle wait, then the silent rename
  await page.waitForTimeout(1500);
  const st = await page.evaluate(() => ({ notice: window.__typeNaming.state.notice, cur: window.__typeNaming.api.model.current() }));
  const hs = await read();
  console.log('  info  error', await page.evaluate(() => window.__typeNaming.state.error + ' mode=' + window.__typeNaming.state.runOnOpen + ' rows=' + (window.__typeNaming.state.rows || []).length + ' locked=' + !!window.__typeNaming.state.set.lock));
  console.log('  info  after opening the house:', JSON.stringify(st), hs.filter((r) => r.cat !== 'door').map((r) => r.cat + ':' + r.name).join(' | '));
  console.log('  info  house rows', await page.evaluate(async () => { const E = await import('/assets/apps/bimcraft/dev/addons/type-naming/lib/engine.js'); const M = await import('/assets/apps/bimcraft/dev/addons/type-naming/lib/model.js'); const r = window.__typeNaming.api.model.read((w) => M.readTypes(w).records); return JSON.stringify(E.previewRows(r, window.__typeNaming.state.set).map((x) => x.category + ':' + x.oldName + '=>' + x.newName + ':' + x.status)); }));
  ok(st.cur && /house/i.test(st.cur.name), 'a second model opened', st);
  ok(/renamed \d+ types on open/.test(st.notice) && hs.some((r) => /^Wall \d/.test(r.name)), 'run on open, silent: the types of the model that opened were renamed', st.notice);
  await shot('mw33-06-run-on-open');
  await page.keyboard.press('Control+z'); await settled();
  const hu = await read();
  ok(!hu.some((r) => /^Wall \d/.test(r.name)) && hu.some((r) => /Exterior 2/.test(r.name)), 'one undo step takes the silent rename back');
  // preview mode: a model with types to rename keeps a preview ready and changes nothing; a model with nothing to change is left alone
  await page.evaluate(() => { const S = window.__typeNaming.state; S.runOnOpen = 'preview'; S.notice = ''; S.rows = null; });
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/showcase/bimcraft-house-ops.ifc'));
  await page.getByRole('button', { name: 'Discard changes' }).click({ timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => /ops/i.test(window.__typeNaming.api.model.current()?.name || ''), null, { timeout: 120000 }).catch(() => {});
  await untilModel(/./);
  await page.waitForTimeout(4000);
  const pv = await page.evaluate(() => ({ notice: window.__typeNaming.state.notice, rows: (window.__typeNaming.state.rows || []).length, cur: window.__typeNaming.api.model.current()?.name }));
  const pn = await read();
  console.log('  info  preview mode on', JSON.stringify(pv));
  ok(/types to rename/.test(pv.notice) && pv.rows > 0 && !pn.some((r) => /^Wall \d/.test(r.name)), 'run on open, preview: a preview is ready and no name was changed', pv);
  await showTab();
  await page.waitForSelector('[data-tn-table]', { timeout: 5000 });
  await shot('mw33-07-open-preview');
  // rules that touch no type of the next model (every rule off): nothing to change, so nothing is offered or done
  await page.evaluate(() => { const S = window.__typeNaming.state; S.notice = ''; S.rows = null; for (const r of Object.values(S.set.rules)) r.enabled = false; });
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/showcase/bimcraft-clash.ifc'));
  await page.getByRole('button', { name: 'Discard changes' }).click({ timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => /clash/i.test(window.__typeNaming.api.model.current()?.name || ''), null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const nn = await page.evaluate(() => ({ notice: window.__typeNaming.state.notice, rows: (window.__typeNaming.state.rows || []).length, cur: window.__typeNaming.api.model.current()?.name }));
  ok(/clash/i.test(nn.cur) && nn.notice === '' && nn.rows === 0, 'a model with nothing to change: nothing is offered or done', nn);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message || e));
  await shot('zz-failure').catch(() => {});
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down', 'typenaming']); } catch (e) { /* the session ends anyway */ }
}
async function shot0() { await shot('mw33-00-panel'); }
const real = problems.filter((p) => !/favicon|ResizeObserver loop|\/api\/v1\/hardware|\/api\/library\//.test(p));
ok(!real.length, 'no console errors', real.slice(0, 4).join(' | '));
console.log(`\ntype-naming browser: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
