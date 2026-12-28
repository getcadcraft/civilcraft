#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1324.mjs: MW.1324 on the real page (/lab/civilcraft): a feature code library (made up, written by hand) read
 * through the description keys dialog and by drag and drop; broken and non-library files refused; one Undo; a 12da file
 * saved from Machine control export and read back; LandXML and DXF from the same dialog. Run as root:
 *   tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/civilcraft-test/browser-mw1324.mjs
 * Shots in tmp/shots/mw-1324/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { read12da, levelAt } from './read-12da.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw-1324'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' : ' + JSON.stringify(x).slice(0, 600) : '')); } };

const pt = (c, n) => `<PointFeatureDefinition Code="${c}" Name="${n}" Layer="S-${c}"><Symbol Name="x"/></PointFeatureDefinition>`;
const ln = (c, n) => `<LineFeatureDefinition Code="${c}" Name="${n}" Layer="L-${c}" LineStyle="Dashed"/>`;
const LIB = `<?xml version="1.0"?><FeatureCodeLibrary><FeatureDefinitions>${['ZMH', 'ZTR', 'ZPL', 'ZHY', 'ZSG', 'ZCP'].map((c) => pt(c, 'Point ' + c)).join('')}${['ZEP', 'ZTC', 'ZFL'].map((c) => ln(c, 'Line ' + c)).join('')}</FeatureDefinitions>
<ControlCodes><ControlCodeDefinition Code="B" Action="Start line"/><ControlCodeDefinition Code="E" Action="End line"/><ControlCodeDefinition Code="C" Action="Close"/></ControlCodes></FeatureCodeLibrary>`;

const pts = []; let n = 1;
for (let x = 0; x <= 240; x += 20) for (let y = 0; y <= 200; y += 20) pts.push([String(n++), 500000 + x, 4000000 + y, 100 + x * 0.01 + Math.sin(y / 30), 'GRD']);
for (const [x, y, d] of [[30, 30, 'ZEP B'], [60, 30, 'ZEP'], [90, 30, 'ZEP E'], [30, 90, 'ZTC B'], [60, 90, 'ZTC E'], [50, 50, 'ZMH'], [70, 70, 'ZTR']]) pts.push([String(n++), 500000 + x, 4000000 + y, 101, d]);
const proj = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mw1324', units: 'm', points: pts, seq: 900, parcels: [], pads: [],
  surface: { groups: {}, breaklines: [
    { id: 'b1', name: 'Bank top', pts: [{ x: 500010, y: 4000010, z: 101 }, { x: 500010, y: 4000150, z: 102 }] },
    { id: 'b2', name: 'Ditch', pts: [{ x: 500200, y: 4000020, z: 99 }, { x: 500210, y: 4000100, z: 99.5 }, { x: 500220, y: 4000180, z: 99 }] }] },
  alignments: [{ id: 'a1', name: 'Haul road', start: 1000, pis: [{ x: 500020, y: 4000030 }, { x: 500120, y: 4000160, r: 60 }, { x: 500230, y: 4000060 }],
    pvis: [{ sta: 1000, z: 101 }, { sta: 1120, z: 106, L: 60 }, { sta: 1250, z: 102 }] }] });

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (s) => page.screenshot({ path: path.join(SHOTS, s) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'mw1324.civilcraft.json'); }, proj);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 100); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => { window.civilcraft.setTool('select'); window.civilcraft.command('fit'); });
  const state = () => E(() => { const p = window.civilcraft.project; return { keys: p.state.surface.descKeys || [], groups: Object.keys(p.state.surface.groups), lines: p.figures(null, { coded: true }).length, undo: p.undoStack.length }; });
  const status = () => E(() => [...document.querySelectorAll('[data-status], [role="status"]')].map((x) => x.textContent).join(' | '));
  const file = (name, text) => ({ name, mimeType: 'text/xml', buffer: Buffer.from(text) });

  console.log('\nThe feature code library');
  await E(() => document.querySelector('[data-codes-open]').click());
  await page.waitForSelector('[data-codes-dialog][open]');
  ok(await page.locator('[data-codes-fxl]').isVisible(), 'the button is in the dialog');
  const before = await state();
  for (const [name, text] of [['broken.fxl', '<FeatureCodeLibrary><PointFeatureDefinition Code="A">'], ['other.fxl', '<note><to>you</to></note>']]) {
    await page.setInputFiles('[data-codes-fxl-file]', file(name, text)); await page.waitForTimeout(500);
    const said = await status();
    ok(!(await page.$('[data-fxl-dialog]')) && said.includes('nothing was changed'), name + ' is refused in words', said.slice(0, 200));
  }
  ok(JSON.stringify(await state()) === JSON.stringify(before), 'and nothing changed');
  await page.setInputFiles('[data-codes-fxl-file]', file('site.fxl', LIB));
  await page.waitForSelector('[data-fxl-dialog][open]');
  ok(await page.locator('[data-fxl-added] li').count() === 9 && await page.locator('[data-fxl-skipped] li').count() >= 2, 'the preview lists 9 keys and what is left out', await page.locator('[data-fxl-preview]').innerText());
  await shot('01-preview.png');
  await page.click('[data-fxl-go]'); await page.waitForTimeout(600);
  let s = await state();
  ok(s.keys.length === 9 && s.undo === before.undo + 1, '9 keys in one undo step', [s.keys.length, s.undo, before.undo]);
  ok(s.lines === 2 && s.groups.includes('ZMH') && s.groups.includes('ZEP'), 'the points make the groups and two lines', s);
  ok(await page.locator('[data-codes-rows] tr').count() === 9, 'the keys show in the dialog');
  await shot('02-keys.png');
  await page.click('[data-codes-dialog] .cv-dlg-head .cv-x'); await page.waitForTimeout(300);
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400); await shot('03-plan.png');
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(500);
  s = await state();
  ok(s.keys.length === 0, 'one Undo takes the whole import back', s.keys.length);

  console.log('\nDrag and drop, and a key of the same code');
  await E(() => window.civilcraft.project.setCoding([{ code: 'ZEP', group: 'MINE', use: 'points', label: 'mine' }], window.civilcraft.project.state.surface.lineCodes));
  await E(() => document.querySelector('[data-codes-open]').click());
  await page.waitForSelector('[data-codes-dialog][open]');
  await E((t) => { const dt = new DataTransfer(); dt.items.add(new File([t], 'drop.fxl', { type: 'text/xml' })); document.querySelector('[data-codes-dialog]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, LIB);
  await page.waitForSelector('[data-fxl-dialog][open]');
  ok(await page.locator('[data-fxl-over] li').count() === 1, 'a dropped file is read; one code is already a key');
  await page.selectOption('#cv-fxl-take', 'mine');
  await page.click('[data-fxl-go]'); await page.waitForTimeout(500);
  s = await state();
  ok(s.keys.length === 9 && s.keys.find((k) => k.code === 'ZEP').label === 'mine', 'keep mine', s.keys.find((k) => k.code === 'ZEP'));
  await page.click('[data-codes-dialog] .cv-dlg-head .cv-x'); await page.waitForTimeout(300);
  ok(await E(() => window.civilcraft.project.points.length) === pts.length, 'the drop did not open the file as a drawing');

  console.log('\nMachine control export');
  const count = await E(() => window.civilcraft.project.eg().surface.toFaces().faces.length);
  ok(count >= 200, 'a surface of ' + count + ' triangles');
  ok(await page.locator('[data-cmd="machine"]').count() >= 2, 'the toolbar button and the Save as entry are in the page');
  const save = async (format) => {
    await E(() => window.civilcraft.command('machine'));
    await page.waitForSelector('[data-machine-dialog][open]');
    await page.selectOption('#cv-mc-format', format);
    if (format === '12da') await shot('04-machine.png');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mc-go]')]);
    return { name: dl.suggestedFilename(), text: fs.readFileSync(await dl.path(), 'utf8') };
  };
  const da = await save('12da');
  ok(da.name === 'mw1324.12da', 'the file name', da.name);
  const back = read12da(da.text), want = await E(() => { const p = window.civilcraft.project, f = p.eg().surface.toFaces(), a = p.state.alignments[0], pr = p.designProfile(a), al = p.alignment(a);
    const tri = (i) => f.faces[i].map((v) => f.pts[v]); const stas = [1037.3, 1118.7, al.end - 11.1];
    return { n: f.faces.length, v: f.pts.length, first: tri(0), last: tri(f.faces.length - 1), stas, z: stas.map((x) => pr.elevationAt(x)) }; });
  const tin = back.tins[0];
  ok(back.tins.length === 1 && tin.triangles.length === want.n && tin.points.length === want.v, 'the same counts of triangles and points');
  for (const [k, w, label] of [[0, want.first, 'first'], [want.n - 1, want.last, 'last']]) ok(tin.triangles[k].every((v, j) => Math.hypot(tin.points[v - 1][0] - w[j].x, tin.points[v - 1][1] - w[j].y, tin.points[v - 1][2] - w[j].z) < 0.001), label + ' triangle is the same');
  const road = back.strings.find((x) => x.name === 'Haul road');
  want.stas.forEach((sta, i) => ok(Math.abs(levelAt(road, sta) - want.z[i]) <= 0.001, `level at ${sta.toFixed(1)}`, [levelAt(road, sta), want.z[i]]));
  const bls = back.strings.filter((x) => x.model.startsWith('Breaklines')).map((x) => x.name), egb = await E(() => window.civilcraft.project.egBreaklines().map((b) => b.name));
  ok(bls.length === egb.length && bls.includes('Bank top') && bls.includes('Ditch'), 'the breaklines: the two drawn ones and those of breakline point groups', [bls, egb]);
  console.log('  breaklines: ' + bls.join(', '));
  ok(back.strings.find((x) => x.model === 'Points').data.length === pts.length, 'every point');
  const said = await status();
  ok(said.includes('mw1324.12da') && said.includes(want.n + ' triangles'), 'the result line counts what was written', said.slice(0, 300));
  await shot('05-saved.png');
  const xml = await save('landxml');
  ok(xml.name === 'mw1324.xml' && xml.text.includes('<LandXML') && (xml.text.match(/<F>/g) || []).length === want.n && xml.text.includes('Haul road'), 'LandXML from the same dialog', xml.name);
  const dxf = await save('dxf');
  ok(dxf.name === 'mw1324.dxf' && (dxf.text.match(/\r?\n3DFACE\r?\n/g) || []).length === want.n, 'DXF from the same dialog', dxf.name);
  await E(() => window.civilcraft.command('save-as')); await page.waitForTimeout(400);
  await shot('06-saveas.png');
  ok(await page.locator('[data-saveas] [data-cmd="machine"]').isVisible(), 'Save as lists Machine control');
  ok(!problems.length, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
