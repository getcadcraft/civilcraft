#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw441-clash-record.mjs: the record of what a clash run covered (MW.441), in /lab/bimcraft, real clicks.
 *   tools/gpu-remote/run.sh --session mw441 --lab -- tools/bimcraft-test/browser-mw441-clash-record.mjs
 * The model is made here and is our own: two levels, two ducts and one beam on each (every duct crosses its level's beam = 4
 * clashes), one wall in neither set and one duct with no shape.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw441');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' -- ' + JSON.stringify(x).slice(0, 500) : '')); } };

/** STEP text; returns the express ids of the elements too (the first model's viewer keys are those ids). */
function model() {
  const L = []; let n = 0;
  const line = (s) => { n++; L.push('#' + n + '=' + s + ';'); return '#' + n; };
  const num = (v) => (Number.isInteger(v) ? v + '.' : String(v));
  const list = (a) => '(' + a.join(',') + ')';
  let gk = 0; const g = () => "'" + ('2mw441' + String(++gk).padStart(16, '0')).slice(0, 22) + "'";
  const pt = (...c) => line('IFCCARTESIANPOINT(' + list(c.map(num)) + ')');
  const dir = (...c) => line('IFCDIRECTION(' + list(c.map(num)) + ')');
  const ax3 = (x = 0, y = 0, z = 0) => line('IFCAXIS2PLACEMENT3D(' + pt(x, y, z) + ',' + dir(0, 0, 1) + ',' + dir(1, 0, 0) + ')');
  const place = (rel, x = 0, y = 0, z = 0) => line('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + ax3(x, y, z) + ')');
  const oh = line('IFCOWNERHISTORY($,$,$,.NOCHANGE.,$,$,$,0)');
  const units = line('IFCUNITASSIGNMENT(' + list([line('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'), line('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    line('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), line('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')]) + ')');
  const ctx = line("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax3() + ',$)');
  const body = line("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ',$,.MODEL_VIEW.,$)');
  const project = line('IFCPROJECT(' + g() + ',' + oh + ",'Record sample',$,$,$,$," + list([ctx]) + ',' + units + ')');
  const sitePl = place(null);
  const site = line('IFCSITE(' + g() + ',' + oh + ",'Site',$,$," + sitePl + ',$,$,.ELEMENT.,$,$,$,$,$)');
  const bldPl = place(sitePl);
  const building = line('IFCBUILDING(' + g() + ',' + oh + ",'Building',$,$," + bldPl + ',$,$,.ELEMENT.,$,$,$)');
  line('IFCRELAGGREGATES(' + g() + ',' + oh + ',$,$,' + project + ',' + list([site]) + ')');
  line('IFCRELAGGREGATES(' + g() + ',' + oh + ',$,$,' + site + ',' + list([building]) + ')');
  const storeys = [], ids = {};
  const solid = (dx, dy, dz) => {
    const prof = line('IFCRECTANGLEPROFILEDEF(.AREA.,$,' + line('IFCAXIS2PLACEMENT2D(' + pt(dx / 2, dy / 2) + ',' + dir(1, 0) + ')') + ',' + num(dx) + ',' + num(dy) + ')');
    const s = line('IFCEXTRUDEDAREASOLID(' + prof + ',' + ax3() + ',' + dir(0, 0, 1) + ',' + num(dz) + ')');
    return line('IFCPRODUCTDEFINITIONSHAPE($,$,' + list([line('IFCSHAPEREPRESENTATION(' + body + ",'Body','SweptSolid'," + list([s]) + ')')]) + ')');
  };
  for (const [li, elev] of [[1, 0], [2, 3000]]) {
    const stPl = place(bldPl, 0, 0, elev);
    const st = line('IFCBUILDINGSTOREY(' + g() + ',' + oh + ",'Level " + li + "',$,$," + stPl + ',$,$,.ELEMENT.,' + num(elev) + ')');
    storeys.push(st);
    const items = [];
    const add = (name, cls, x, y, z, dx, dy, dz, tail = ',$') => { const id = line(cls + '(' + g() + ',' + oh + ",'" + name + "',$,$," + place(stPl, x, y, z) + ',' + (dx ? solid(dx, dy, dz) : '$') + ",'" + name + "'" + tail + ')'); items.push(id); ids[name] = Number(id.slice(1)); };
    add('Beam ' + li, 'IFCBEAM', 3000, -500, 2500, 300, 4000, 400);
    add('Duct ' + li + 'a', 'IFCDUCTSEGMENT', 0, 0, 2600, 6000, 300, 300);
    add('Duct ' + li + 'b', 'IFCDUCTSEGMENT', 0, 2000, 2600, 6000, 300, 300);
    if (li === 1) { add('Wall 1', 'IFCWALL', 0, 5000, 0, 6000, 200, 2400); add('Duct with no shape', 'IFCDUCTSEGMENT', 0, 0, 0, 0, 0, 0); }
    line('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + g() + ',' + oh + ',$,$,' + list(items) + ',' + st + ')');
  }
  line('IFCRELAGGREGATES(' + g() + ',' + oh + ',$,$,' + building + ',' + list(storeys) + ')');
  const text = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('record.ifc','2026-12-14T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + L.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n';
  return { text, ids };
}

const M = model();
const FILE = path.join(os.tmpdir(), 'mw441-record.ifc');
fs.writeFileSync(FILE, M.text);
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ')));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const clearStatus = () => page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; });
const status = () => page.textContent('[data-status]');
const waitStatus = (re, ms = 90000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: ms });
const dismiss = async () => { while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); } };
const openPage = async () => { await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 180000 }); await page.waitForTimeout(3000); await dismiss(); };
const openFile = async (f) => { await clearStatus(); await page.setInputFiles('[data-file]', f); await waitStatus(/^Opened /); };
const openClash = async () => { await page.$eval('[data-clash-details]', (d) => { d.open = true; }); await page.waitForSelector('[data-clash-rules]'); };
const run = async () => { await clearStatus(); await page.click('[data-clash-run]'); await waitStatus(/Against the last run/, 120000); await page.waitForSelector('[data-cr-counts]'); };
const summary = () => page.textContent('[data-rec-summary]');
const isOpen = () => page.getAttribute('[data-rec]', 'data-rec-open');
const section = (id) => page.$$eval('[data-rec-section="' + id + '"] li', (l) => l.map((x) => x.textContent));
const diffs = () => page.$$eval('[data-rec-diff] li', (l) => l.map((x) => x.textContent));
const selected = () => page.evaluate(() => [...document.querySelector('[data-canvas]').viewer.selection].sort((a, b) => a - b));
const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(sel)]); return { name: dl.suggestedFilename(), path: await dl.path() }; };

try {
  await openPage();
  console.log(await machine(page));
  await openFile(FILE);
  await page.click('[data-view="iso"]');
  await openClash();

  console.log('== 1: run ducts against beams, the strip and the full record');
  ok(await page.$('[data-rec]') === null, 'before any run there is no strip');
  await page.selectOption('[data-clash-a]', 'cls:IfcDuctSegment');
  await page.selectOption('[data-clash-b]', 'cls:IfcBeam');
  await run();
  ok(await page.$$eval('[data-clash-row]', (l) => l.length) === 4, '4 clashes, as the model has');
  const s1 = await summary();
  ok(/4/.test(s1) && /2/.test(s1) && /2 rules/.test(s1) && /2 elements left out|2 left out/.test(s1), 'the strip: 4 against 2, 2 rules, 2 left out: ' + s1, s1);
  ok(await isOpen() === '0' && await page.$('[data-rec-body]') === null, 'the strip starts closed');
  await page.click('[data-rec-toggle]');
  const all = await page.textContent('[data-rec-body]');
  for (const [re, what] of [[/UTC/, 'date and time'], [/mw441-record\.ifc/, 'the model file name'], [/bytes|B\b|\d{3,}/, 'its size'], [/DuctSegment/, 'set A as defined'], [/Beam/, 'set B as defined'], [/joined at a port/i, 'the rules'], [/Level 1/, 'level 1'], [/Level 2/, 'level 2'], [/In neither set: 1 elements/, 'left out: in neither set'], [/No shape to check: 1 elements: Duct with no shape/, 'left out: no shape, by name'], [/Clashes found: 4/, 'clashes found'], [/compared: [1-9]/, 'pairs compared']]) ok(re.test(all), 'the record has ' + what, all);
  await shot('1-record');

  console.log('== 2: Pin, click through clashes and tabs');
  await page.click('[data-clash-row="0"]');
  ok(await isOpen() === '0', 'not pinned: picking a clash closes the strip');
  await page.click('[data-rec-toggle]');
  await page.click('[data-rec-pin]');
  ok(await page.getAttribute('[data-rec-pin]', 'aria-pressed') === 'true', 'Pin is on');
  await page.click('[data-clash-row="1"]');
  await page.click('[data-clash-row="2"]');
  ok(await isOpen() === '1' && await page.$('[data-rec-body]') !== null, 'pinned: the record stays while clashes are picked');
  await page.click('[data-rtab="issues"]');
  await page.click('[data-rtab]:not([data-rtab="issues"])');
  await openClash();
  ok(await isOpen() === '1', 'pinned: it is still open after changing tabs');
  await shot('2-pinned');

  console.log('== 3: narrow set A to the ducts of one level and run again');
  await page.evaluate((k) => window.bimcraftVis.pick(k), [M.ids['Duct 1a'], M.ids['Duct 1b']]);
  await openClash();
  await page.selectOption('[data-clash-a]', 'pick');
  await run();
  const s3 = await summary();
  ok(await page.$$eval('[data-clash-row]', (l) => l.length) === 2 && /^2 /.test(s3.trim()), 'the strip shows the smaller count: ' + s3, s3);
  const d3 = await diffs();
  ok(d3.some((x) => /Set A has fewer elements: 4 before, 2 now|Set A has fewer elements: 3 before, 2 now/.test(x)) && d3.some((x) => /Set A is defined differently/.test(x)), 'the difference lines against the last run', d3);
  ok(await isOpen() === '1', 'still pinned after the run');
  const out = await section('out');
  ok(out.some((x) => /In neither set: 3 elements/.test(x)), 'the other level and the wall are listed under Left out', out);
  await clearStatus();
  await page.click('[data-rec-out="neither"]');
  await waitStatus(/elements? (that were )?left out|selected/i);
  const want = [M.ids['Duct 2a'], M.ids['Duct 2b'], M.ids['Wall 1']].sort((a, b) => a - b);
  ok(JSON.stringify(await selected()) === JSON.stringify(want), 'clicking the reason selects exactly those elements', { got: await selected(), want, status: await status() });
  await shot('3-narrowed');
  await clearStatus();
  await page.click('[data-rec-out="nogeom"]');
  await page.waitForTimeout(500);
  ok((await status()).length > 0, 'an element with no shape cannot be selected, and the app says so: ' + await status());

  console.log('== 4: save as IFC, reload, open: the record is with the result');
  const before = { s: await summary(), body: await page.textContent('[data-rec-body]') };
  await clearStatus();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const saved = path.join(os.tmpdir(), 'mw441-record.ifc');
  fs.copyFileSync(await dl.path(), saved);
  await page.evaluate(() => { window.onbeforeunload = null; sessionStorage.clear(); });
  await openPage();
  await openFile(saved);
  await page.click('[data-view="iso"]');
  await openClash();
  await page.waitForSelector('[data-rec]');
  ok(await summary() === before.s && await isOpen() === '0', 'the summary is back, closed (the pin lasts the session)', await summary());
  await page.click('[data-rec-toggle]');
  ok(await page.textContent('[data-rec-body]') === before.body && (await diffs()).length === d3.length, 'the full record and its difference lines are the same', await page.textContent('[data-rec-body]'));
  await clearStatus();
  await page.click('[data-rec-out="neither"]');
  await page.waitForTimeout(500);
  ok(JSON.stringify(await selected()) === JSON.stringify(want), 'after reopening, the reason still selects the elements (by their ids in the file)', await selected());

  console.log('== 5: the record file, and the issues');
  const csv = await download('[data-rec-save]');
  const text = fs.readFileSync(csv.path, 'utf8');
  ok(/clash record\.csv$/.test(csv.name) && /Clash check record/.test(text.split('\r\n')[0]) && /Set A: Picked elements/.test(text) && /Duct with no shape/.test(text), 'Save record writes a CSV: ' + csv.name, text.slice(0, 600));
  await page.click('[data-clash-row="0"]').catch(() => {});
  if (!(await page.$('[data-clash-issue]'))) await page.click('[data-clash-row="0"]');
  await page.click('[data-clash-issue]');
  const comment = await page.inputValue('[data-bcf-f-comment]');
  ok(/^Check run \d{4}-\d\d-\d\d \d\d:\d\d UTC/.test(comment), 'the issue form for a clash names the run: ' + comment, comment);
  await openClash();
  await page.click('[data-cr-make]');
  await page.waitForTimeout(800);
  const issues = await page.evaluate(() => window.bimcraftIssues.list().map((x) => x.description));
  ok(issues.length >= 1 && issues.every((x) => /^Check run /.test(x)), 'every made issue names the run (' + issues.length + ')', issues.slice(0, 2));
  await shot('5-issues');

  console.log('== 6: a rule set run has its name and rules in the record');
  await openClash();
  await page.click('[data-rs-details] > summary');
  await page.click('[data-rs-new]');
  await page.fill('[data-rs-name]', 'Ducts to beams');
  await page.click('[data-rs-addpair]');
  await page.selectOption('[data-rs-a]', 'cls:IfcDuctSegment');
  await page.selectOption('[data-rs-b]', 'cls:IfcBeam');
  await page.fill('[data-rs-tol]', '0.02');
  await page.fill('[data-rs-clear]', '0');
  await page.click('[data-rs-save]');
  await page.waitForSelector('[data-rs-row="Ducts to beams"]');
  await run();
  if (!(await page.$('[data-rec-body]'))) await page.click('[data-rec-toggle]');
  const rules = await section('rules'), res = await section('result'), d6 = await diffs();
  ok(rules.some((x) => /Rule set: Ducts to beams/.test(x)) && rules.some((x) => /0\.02 m/.test(x)), 'the record names the rule set and its tolerance', rules);
  ok(res.some((x) => /compared: [1-9]/.test(x)) && res.some((x) => /found: 4/.test(x)), 'pairs compared and clashes found', res);
  ok(d6.some((x) => /Changed tolerance/.test(x)), 'the changed tolerance is marked', d6);
  await shot('6-rule-set');
  fs.rmSync(saved, { force: true });
} catch (e) { fail++; console.log('  FAIL ' + String(e.stack || e).slice(0, 900)); await shot('failed').catch(() => {}); console.log('  status: ' + await status().catch(() => '?')); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 4));
await browser.close();
fs.rmSync(FILE, { force: true });
console.log(`mw441: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
