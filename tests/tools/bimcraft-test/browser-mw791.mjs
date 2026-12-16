#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw791.mjs (MW.791, acceptance 1 to 6): in the real page, /lab/bimcraft. Project A makes the set Handover and saves it to a file; a new project B brings
 * it in, puts it on a wall, brings it again (skip), removes a field and brings it back (one Undo), refuses a foreign file, saves IFC and reopens. Then a project
 * shown in feet and inches, a clash of kinds and Replace.   flock /var/lock/cmp-browser.lock timeout 600 node tools/bimcraft-test/browser-mw791.mjs [--shots dir]
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie } from '../gpu-remote/browser.mjs';
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw791-'));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ')));
page.on('response', (r) => { if (r.status() === 404) problems.push('404 ' + r.url()); });
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const say = () => page.textContent('[data-ops-say]');
async function newProject(name, units) {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.evaluate((u) => { localStorage.setItem('bimcraft.model.units', u); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); }, units);
  await page.reload({ waitUntil: 'load', timeout: 90000 }); await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  const L0 = (await call('model_describe', {})).structuredContent.levels[0];
  const r = await call('walls_add', { level: L0.guid, points: [[0, 0], [8000, 0]] }); ok(!r.isError, 'project ' + name + ': a new building with a wall', r.content?.[0]?.text); await settled();
  await page.click('[data-rtab="props"]');
  return (await call('walls_list', { level: L0.guid })).structuredContent.walls[0].guid;
}
const setOf = async (g, name) => (await call('element_properties', { guid: g })).structuredContent.sets.find((s) => s.name === name);
const names = (s) => (s?.properties || []).map((p) => p.name).join();
const select = async (g) => { await call('selection_set', { guids: [g] }); await page.waitForSelector('[data-ops-block]', { state: 'attached' }); await page.waitForTimeout(400); await page.evaluate(() => { document.querySelector('[data-ops-block]').open = true; }); };
const openEditor = async () => { await page.evaluate(() => document.querySelector('[data-ops-open]').click()); await page.waitForSelector('[data-ops-dialog]'); };
const closeEditor = async () => { await page.click('[data-ops-close]'); await page.waitForSelector('[data-ops-dialog]', { state: 'detached' }); };
const rows = () => page.$$eval('[data-ops-frow]', (r) => r.map((x) => [...x.querySelectorAll('td')].map((td) => td.querySelector('input')?.value ?? td.textContent).slice(0, 3).join(' | ')));
const bring = async (file) => { await page.setInputFiles('[data-ops-filein]', file); await page.waitForTimeout(500); };
const go = async () => { await page.click('[data-ops-filego]'); await page.waitForTimeout(800); await settled(); };
const addF = async (name, kind, start = '', list = '') => { await page.fill('[data-ops-fname]', name); await page.selectOption('[data-ops-fkind]', kind); await page.fill('[data-ops-flist]', list); await page.fill('[data-ops-fstart]', start); await page.click('[data-ops-addfield]'); await page.waitForTimeout(350); };
try {
  console.log('== 1: project A makes Handover and saves it');
  await newProject('A', 'mm');
  await openEditor();
  await page.click('[data-ops-savefile]');
  ok(/no sets/i.test(await say()), 'with no sets, saving says so', await say());
  await page.fill('[data-ops-name]', 'Handover'); await page.click('[data-ops-addset]'); await page.waitForTimeout(350);
  await addF('Installer', 'text', 'Ana'); await addF('Warranty years', 'number', '2'); await addF('Clearance', 'length', '1200'); await addF('State', 'choice', 'closed', 'open, closed');
  await page.fill('[data-ops-name]', 'Spare'); await page.click('[data-ops-addset]'); await page.waitForTimeout(350);
  await page.selectOption('[data-ops-set]', 'Handover'); await page.waitForTimeout(250);
  const rowsA = await rows();
  ok(rowsA.length === 4, 'Handover has a text, a number, a length and a choice field', rowsA);
  await page.click('[data-ops-savefile]');
  ok((await page.locator('[data-ops-tick]').count()) === 2 && (await page.locator('[data-ops-tick]:checked').count()) === 2, 'Save sets lists the sets, all ticked');
  await page.uncheck('[data-ops-tick="Spare"]'); await shot('save');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-ops-filego]')]);
  const file = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(file);
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(dl.suggestedFilename() === 'property-sets.ccsets.json' && doc.kind === 'bimcraft-property-sets' && doc.version === 1 && doc.sets.length === 1 && doc.sets[0].fields.length === 4 && doc.sets[0].fields[2].start === 1200, 'the file holds the one ticked set, the length in millimetres', doc);
  ok(/Saved 1 set/.test(await say()), 'and says so', await say());
  await closeEditor();

  console.log('== 2: project B brings it in and puts it on a wall');
  const wall = await newProject('B', 'mm');
  await openEditor();
  ok((await page.locator('[data-ops-set] option').count()) === 0, 'project B has no sets of its own');
  await bring(file);
  ok((await page.locator('[data-ops-in="Handover"] [data-ops-tick]:checked').count()) === 1 && (await page.locator('[data-ops-there]').count()) === 0, 'the file\'s set is listed with a tick');
  await shot('bring-new');
  await go();
  const rowsB = await rows();
  ok(JSON.stringify(rowsB) === JSON.stringify(rowsA), 'same fields, kinds, choices and starting values', { rowsA, rowsB });
  await closeEditor();
  await select(wall);
  await page.click('[data-ops-put]'); await page.waitForTimeout(800);
  const s2 = await setOf(wall, 'Handover');
  ok(names(s2) === 'Installer,Warranty years,Clearance,State' && s2.properties.map((p) => String(p.value)).join() === 'Ana,2,1200,closed', 'the set is on the wall with its starting values', s2);

  console.log('== 3: the same file again: skip changes nothing');
  await openEditor(); await bring(file);
  ok((await page.locator('[data-ops-in="Handover"] [data-ops-there]').count()) === 1 && (await page.inputValue('[data-ops-mode="Handover"]')) === 'skip', 'Handover is marked as already there, skip is chosen');
  await shot('bring-there');
  await go();
  ok(/Nothing changed/.test(await say()) && JSON.stringify(await rows()) === JSON.stringify(rowsA), 'nothing changed', await say());

  console.log('== 4: remove a field, add the missing fields, one Undo');
  await page.click('[data-ops-fremove="Clearance"]'); await page.waitForTimeout(700); await settled();
  await closeEditor();
  ok(names(await setOf(wall, 'Handover')) === 'Installer,Warranty years,State', 'the field is gone from the wall');
  await openEditor(); await bring(file);
  await page.selectOption('[data-ops-mode="Handover"]', 'missing'); await go();
  ok((await rows()).length === 4 && /Sets changed: 1/.test(await say()), 'the field is back in the set', { r: await rows(), say: await say() });
  await closeEditor();
  const s4 = await setOf(wall, 'Handover');
  ok(Number(s4.properties.find((p) => p.name === 'Clearance')?.value) === 1200, 'and on the wall', s4);
  await page.click('[data-act="undo"]'); await page.waitForTimeout(800); await settled();
  ok(names(await setOf(wall, 'Handover')) === 'Installer,Warranty years,State', 'one Undo takes it away from the wall');
  await openEditor(); await page.selectOption('[data-ops-set]', 'Handover'); await page.waitForTimeout(200);
  ok((await rows()).length === 3, 'and from the set', await rows());

  console.log('== 5: files that are refused');
  const bad = async (name, text, re) => { const f = path.join(TMP, name); fs.writeFileSync(f, text); await bring(f); const m = await say(); ok(re.test(m) && (await page.locator('[data-ops-in]').count()) === 0 && (await rows()).length === 3, name + ': refused with words, nothing changed', m); };
  await bad('other.json', '{"name":"package","version":"1.0.0"}', /not a BimCraft property sets file/);
  await bad('newer.ccsets.json', JSON.stringify({ ...doc, version: 2 }), /newer version/);
  await bad('standard.ccsets.json', JSON.stringify({ ...doc, sets: [{ name: 'Pset_Mine', fields: [] }] }), /Pset_Mine/);
  await shot('refused');

  console.log('== 6: save the IFC and reopen');
  await bring(file); await page.selectOption('[data-ops-mode="Handover"]', 'missing'); await go();
  await closeEditor();
  const [ifcDl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const saved = path.join(TMP, 'b.ifc'); await ifcDl.saveAs(saved);
  const txt = fs.readFileSync(saved, 'utf8');
  ok(/IFCPROPERTYSET\([^;]*'Handover'/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Installer',\$,IFCTEXT\('Ana'\)/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Clearance',\$,IFCLENGTHMEASURE\(1200\.?\)/.test(txt) && !/bimcraft-property-sets|ccsets/.test(txt), 'the IFC holds an ordinary property set and nothing of the sets file');
  await page.setInputFiles('#bc-file', saved); await page.waitForTimeout(2500); await settled();
  ok(names(await setOf(wall, 'Handover')) === 'Installer,Warranty years,State,Clearance', 'reopened: the set is on the wall', names(await setOf(wall, 'Handover')));

  console.log('== 7: a project shown in feet and inches; a clash; replace');
  const wall3 = await newProject('C', 'ftin');
  await openEditor(); await bring(file); await go();
  const shown = (await rows()).find((r) => r.startsWith('Clearance'));
  ok(/3'[ -]*11/.test(shown || ''), 'the length shows as the same real length (1200 mm = 3\' 11 1/4")', shown);
  await addF('Gap', 'length', "4'");
  ok(/4'/.test((await rows()).find((r) => r.startsWith('Gap')) || ''), 'a starting length typed in feet is kept as that length', await rows());
  await page.click('[data-ops-savefile]');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('[data-ops-filego]')]);
  const file3 = path.join(TMP, 'c.ccsets.json'); await dl3.saveAs(file3);
  const lens = JSON.parse(fs.readFileSync(file3, 'utf8')).sets[0].fields.filter((f) => f.kind === 'length').map((f) => f.start);
  ok(Math.abs(lens[0] - 1200) < 1e-9 && Math.abs(lens[1] - 1219.2) < 1e-9, 'and saved in millimetres', lens);
  const clash = path.join(TMP, 'clash.ccsets.json'); fs.writeFileSync(clash, JSON.stringify({ ...doc, sets: [{ name: 'Handover', fields: [{ name: 'Installer', kind: 'number', start: 1 }] }] }));
  await bring(clash);
  ok((await page.locator('[data-ops-mode="Handover"][disabled]').count()) === 1 && /Installer/.test(await page.textContent('[data-ops-clash]')), 'a field of another kind is named and the set cannot be changed', await page.textContent('[data-ops-panel]'));
  await shot('clash');
  await go();
  ok(/Nothing changed/.test(await say()) && /Installer/.test(await say()) && (await rows()).length === 5, 'bringing it skips the set and names the field', await say());
  await closeEditor(); await select(wall3); await page.click('[data-ops-put]'); await page.waitForTimeout(800);
  await openEditor(); await bring(file); await page.selectOption('[data-ops-mode="Handover"]', 'replace'); await go();
  ok((await rows()).length === 4, 'Replace: the set has the file\'s fields', await rows());
  await closeEditor();
  ok(names(await setOf(wall3, 'Handover')) === 'Installer,Warranty years,Clearance,State', 'and the wall follows (Gap is gone)', names(await setOf(wall3, 'Handover')));
  await page.click('[data-act="undo"]'); await page.waitForTimeout(800); await settled();
  ok(names(await setOf(wall3, 'Handover')) === 'Installer,Warranty years,Clearance,State,Gap', 'one Undo brings Gap back', names(await setOf(wall3, 'Handover')));
  ok(problems.filter((m) => !/status of 429/.test(m)).length === 0, 'no console errors', problems.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); await shot('failed').catch(() => {}); }
await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
