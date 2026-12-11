#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-responsibilities.mjs: MW.406 responsibilities table on the REAL /lab/bimcraft page, headless (2026-12-09).
 *   1  File › Responsibilities: empty table with the line that says how to start; Load starter list
 *   2  parties Architect, Structural engineer, Contractor; cells by mouse (the choice) and by the keys R, A, C, I; arrows move
 *   3  a task with no "Does it" is marked; two "Approves" on one task is marked; the count follows
 *   4  Show: Contractor
 *   5  drag a task to another heading; rename a party; one Ctrl+Z each takes it back
 *   6  Save as CSV, clear cells, Read CSV: they are back; a column with an unknown party is named as not read
 *   7  Save the IFC, reload, open it: the table is there, the file has CadCraft_Responsibilities
 *   8  Print: the page the browser prints holds the table and a key and nothing else
 *   9  keyboard only: every cell reached, each reads task, party and value
 *   node tools/bimcraft-test/browser-responsibilities.mjs      run as root (a staff session, one browser)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const tmp = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..'), 'tmp/rs-shots'); fs.mkdirSync(tmp, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { if (sessionStorage.getItem('rs-set')) return; sessionStorage.setItem('rs-set', '1'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private mode */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(500)).catch(() => {});
const D = '[data-rs-dialog]';
const tb = () => page.evaluate(() => window.bimcraftResponsibilities?.read?.() || null);
const openForm = async () => { await page.click('[data-rs-open]'); await page.waitForSelector(D, { state: 'visible' }); };
const closeForm = async () => { if (await page.isVisible(D)) { await page.click('[data-rs-close]'); await page.waitForSelector(D, { state: 'detached' }); } };
const cell = (task, party) => D + ' [data-rs-cell][data-task="' + task + '"][data-party="' + party + '"]';
const taskId = async (name) => (await tb()).groups.flatMap((g) => g.tasks).find((k) => k.name === name)?.id;
const partyId = async (name) => (await tb()).parties.find((p) => p.name === name)?.id;
const count = () => page.textContent(D + ' [data-rs-count]');
const undo = async () => { await page.keyboard.press('Control+z'); await page.waitForTimeout(300); };
const cellVal = async (task, party) => (await tb()).groups.flatMap((g) => g.tasks).find((k) => k.id === task)?.cells[party] || '';
const addParty = async (n) => { await page.fill(D + ' [data-rs-newparty]', n); await page.press(D + ' [data-rs-newparty]', 'Enter'); await page.waitForTimeout(300); };
try {
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Sample house'); await page.fill('[data-new-levels]', '2'); await page.click('[data-new-ok]');
  await settled();

  console.log('== 1 empty table, starter list');
  await openForm();
  ok(await page.isVisible(D + ' [data-rs-empty]') && (await page.textContent(D + ' [data-rs-empty]')).includes('starter list'), 'an empty table says how to start');
  ok((await count()).includes('No task is marked'), 'count: none marked', await count());
  await page.click(D + ' [data-rs-starter]'); await page.waitForTimeout(500);
  let t0 = await tb();
  ok(t0.groups.length === 5 && t0.groups.reduce((n, g) => n + g.tasks.length, 0) === 30, 'five headings and 30 tasks appear', t0.groups.length);
  ok((await page.$$eval(D + ' [data-rs-gname]', (n) => n.map((x) => x.value))).includes('Design'), 'the headings are on the page');
  ok((await count()).includes('30 tasks are marked'), 'every task is marked (nobody does it yet)', await count());

  console.log('== 2 parties, cells by mouse and keys');
  await addParty('Architect'); await addParty('Structural engineer'); await addParty('Contractor');
  ok((await tb()).parties.map((p) => p.name).join() === 'Architect,Structural engineer,Contractor', 'three parties added');
  const A = await partyId('Architect'), S = await partyId('Structural engineer'), C = await partyId('Contractor');
  const fire = await taskId('Fire strategy drawings');
  await page.selectOption(cell(fire, S), 'R');   // mouse: the choice
  await page.waitForTimeout(300);
  ok((await cellVal(fire, S)) === 'R', 'a cell set with the choice (mouse)');
  await page.focus(cell(fire, A)); await page.keyboard.press('a'); await page.waitForTimeout(300);
  ok((await cellVal(fire, A)) === 'A', 'key A sets Approves');
  await page.keyboard.press('ArrowRight');
  ok(await page.evaluate((s) => document.activeElement?.matches(s), cell(fire, S)), 'arrow right moves to the next cell');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('i'); await page.waitForTimeout(300);
  ok((await cellVal(fire, C)) === 'I', 'key I sets Is told');
  await page.keyboard.press('c'); await page.waitForTimeout(300);
  ok((await cellVal(fire, C)) === 'C', 'key C sets Is asked');
  await page.keyboard.press('Delete'); await page.waitForTimeout(300);
  ok((await cellVal(fire, C)) === '', 'Delete empties the cell');
  await page.keyboard.press('r'); await page.waitForTimeout(300);
  ok((await cellVal(fire, C)) === 'R', 'key R sets Does it');
  await page.keyboard.press('ArrowDown');
  const next = (await tb()).groups.flatMap((g) => g.tasks)[(await tb()).groups.flatMap((g) => g.tasks).findIndex((k) => k.id === fire) + 1].id;
  ok(await page.evaluate((s) => document.activeElement?.matches(s), cell(next, C)), 'arrow down moves to the next task, same party');
  // fire: Contractor R now; make the Contractor the one asked again so the count says what the brief says
  await page.focus(cell(fire, C)); await page.keyboard.press('i'); await page.waitForTimeout(300);

  console.log('== 3 marked tasks and the count');
  const marked = async () => page.$$eval(D + ' [data-rs-task].is-marked', (n) => n.length);
  ok((await marked()) === 30 - 1 + 0 && (await count()).includes('29 tasks are marked'), 'Fire strategy drawings (Structural engineer does it) is no longer marked: 29', await count());
  await page.focus(cell(fire, A)); await page.keyboard.press('a');
  await page.focus(cell(fire, C)); await page.keyboard.press('a'); await page.waitForTimeout(300);
  ok((await count()).includes('30 tasks are marked') && await page.isVisible(D + ' [data-rs-task="' + fire + '"] [data-rs-mark]'), 'two Approves on one task: marked again, count 30', await count());
  ok((await page.textContent(D + ' [data-rs-task="' + fire + '"] [data-rs-mark]')).includes('More than one approves'), 'the mark says why');
  await undo();
  ok((await cellVal(fire, C)) === 'I' && (await count()).includes('29 tasks'), 'one Ctrl+Z takes back one cell', await count());

  console.log('== 4 Show: Contractor');
  const other = await taskId('Structural scheme');
  await page.focus(cell(other, C)); await page.keyboard.press('r'); await page.waitForTimeout(300);
  await page.selectOption(D + ' [data-rs-show]', C); await page.waitForTimeout(300);
  const shown = await page.$$eval(D + ' [data-rs-tname]', (n) => n.map((x) => x.value));
  ok(shown.length === 2 && shown.includes('Fire strategy drawings') && shown.includes('Structural scheme'), 'only the tasks with a letter for the Contractor', shown);
  await page.selectOption(D + ' [data-rs-show]', '');
  ok((await page.$$eval(D + ' [data-rs-tname]', (n) => n.length)) === 30, 'Show all brings every task back');

  console.log('== 5 drag, rename, undo');
  const design = (await tb()).groups.find((g) => g.name === 'Design').id;
  const before = (await tb()).groups.find((g) => g.tasks.some((k) => k.id === fire)).id;
  const target = '[data-rs-group="' + (await tb()).groups.find((g) => g.name === 'Coordination').id + '"]';
  const grip = D + ' [data-rs-task="' + fire + '"] [data-rs-grip]';
  await page.dragAndDrop(grip, target + ' th'); await page.waitForTimeout(500);
  const after = (await tb()).groups.find((g) => g.tasks.some((k) => k.id === fire));
  ok(after.name === 'Coordination' && after.tasks[0].id === fire && before === design, 'a task dragged onto another heading moved there', after.name);
  await undo();
  ok((await tb()).groups.find((g) => g.tasks.some((k) => k.id === fire)).id === design, 'one Ctrl+Z takes the move back');
  await page.fill(D + ' [data-rs-party="' + C + '"] [data-rs-pname]', 'Main contractor'); await page.press(D + ' [data-rs-party="' + C + '"] [data-rs-pname]', 'Enter'); await page.waitForTimeout(400);
  ok((await partyId('Main contractor')) === C && (await cellVal(fire, C)) === 'I', 'a party renamed keeps its letters');
  await undo();
  ok((await partyId('Contractor')) === C, 'one Ctrl+Z takes the rename back');
  await page.fill(D + ' [data-rs-newparty]', 'architect'); await page.press(D + ' [data-rs-newparty]', 'Enter');
  ok((await page.textContent(D + ' [data-rs-say]')).includes('already a party'), 'the same party name twice is refused and said');

  console.log('== 6 CSV out and in');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(D + ' [data-rs-csv]')]);
  const csvPath = path.join(tmp, await dl.suggestedFilename()); await dl.saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  ok(csv.startsWith('Heading,Task,Note,Architect,Structural engineer,Contractor') && csv.split('\r\n').length === 32, 'CSV out: a row a task, a column a party', csv.slice(0, 70));
  const snap = JSON.stringify((await tb()).groups.flatMap((g) => g.tasks.map((k) => [k.id, k.cells])));
  for (const [tk, p] of [[fire, A], [fire, S], [other, C]]) { await page.focus(cell(tk, p)); await page.keyboard.press('Delete'); await page.waitForTimeout(250); }
  ok(JSON.stringify((await tb()).groups.flatMap((g) => g.tasks.map((k) => [k.id, k.cells]))) !== snap, 'cells cleared');
  await page.setInputFiles(D + ' [data-rs-csvfile]', csvPath); await page.waitForTimeout(700);
  ok(JSON.stringify((await tb()).groups.flatMap((g) => g.tasks.map((k) => [k.id, k.cells]))).length === snap.length && (await cellVal(fire, A)) === 'A' && (await cellVal(fire, S)) === 'R' && (await cellVal(other, C)) === 'R', 'Read CSV: the cleared cells are back');
  ok((await page.textContent(D + ' [data-rs-say]')).includes('3 changes'), 'and it says how many', await page.textContent(D + ' [data-rs-say]'));
  const lines = csv.split('\r\n');
  lines[0] += ',Surveyor'; for (let i = 1; i < lines.length - 1; i++) lines[i] += ',R';
  lines.splice(lines.length - 1, 0, 'Nowhere,No such task,,R,R,R,');
  const badPath = path.join(tmp, 'bad.csv'); fs.writeFileSync(badPath, lines.join('\r\n'));
  await page.setInputFiles(D + ' [data-rs-csvfile]', badPath); await page.waitForTimeout(700);
  const said = await page.textContent(D + ' [data-rs-say]');
  ok(said.includes('Not read') && said.includes('Surveyor') && said.includes('No such task'), 'a party and a task that are not there are named as not read', said);
  await closeForm();

  console.log('== 8 print: the page and the key');
  await openForm();
  await page.evaluate(() => { window.__printed = null; window.bimcraftResponsibilities.setPrintHook((h) => { window.__printed = h; }); });
  await page.click(D + ' [data-rs-print]');
  const html = await page.evaluate(() => window.__printed);
  ok(html && html.includes('<table>') && html.includes('Fire strategy drawings') && html.includes('Structural engineer') && html.includes('Key') && html.includes('Does it') && html.includes('Is told'), 'the printed page has the table and the key');
  ok(html && !/bimcraft|<script|data-rs|\[data-/.test(html.replace(/<title>[^<]*<\/title>/, '')), 'and nothing of the app around it');
  const pp = await page.context().newPage();
  await pp.setContent(html);
  await pp.pdf({ path: path.join(tmp, 'print.pdf'), format: 'A4' }); await pp.screenshot({ path: path.join(tmp, 'print.png'), fullPage: true }); await pp.close();
  ok(fs.statSync(path.join(tmp, 'print.pdf')).size > 2000, 'it prints to a PDF (' + fs.statSync(path.join(tmp, 'print.pdf')).size + ' bytes)');
  await page.evaluate(() => window.bimcraftResponsibilities.setPrintHook(null));
  await page.evaluate(() => { window.__frames = 0; new MutationObserver(() => { if (document.querySelector('iframe.bc-rs-printframe')) window.__frames++; }).observe(document.body, { childList: true }); });
  await page.click(D + ' [data-rs-print]'); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => window.__frames) > 0, 'the real Print makes a hidden frame for the browser to print');
  await page.screenshot({ path: path.join(tmp, 'dialog.png') });
  await page.selectOption(D + ' [data-rs-show]', C); await page.screenshot({ path: path.join(tmp, 'dialog-contractor.png') }); await page.selectOption(D + ' [data-rs-show]', '');

  console.log('== 9 keyboard only and the screen reader');
  const names = await page.$$eval(D + ' [data-rs-cell]', (n) => n.map((x) => x.getAttribute('aria-label')));
  ok(names.length === 90 && names.every((x) => /.+, .+: .+/.test(x)), 'every cell reads task, party and value (' + names.length + ')', names[0]);
  ok(names.includes('Fire strategy drawings, Structural engineer: Does it'), 'the label of a set cell', names.find((x) => x.startsWith('Fire')));
  await page.focus(D + ' [data-rs-newparty]');
  let reached = new Set();
  await page.focus(cell(await taskId('Detail drawings'), A));
  for (let i = 0; i < 12; i++) { reached.add(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))); await page.keyboard.press(i < 2 ? 'ArrowRight' : 'ArrowDown'); }
  ok(reached.size >= 10, 'arrow keys reach cell after cell', reached.size);
  await closeForm();

  console.log('== 7 save, reload, open');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
  const ifcPath = path.join(tmp, 'saved.ifc'); await dl2.saveAs(ifcPath);
  const ifc = fs.readFileSync(ifcPath, 'utf8');
  ok(/IFCPROPERTYSET\([^;]*'CadCraft_Responsibilities'/.test(ifc) && /cadcraft-responsibilities 1/.test(ifc), 'the project has the property set CadCraft_Responsibilities');
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', ifcPath);
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 3000 }).catch(() => null);
  if (asked) await asked.click();
  await page.waitForTimeout(4000); await settled();
  await openForm();
  const t7 = await tb();
  ok(t7.parties.length === 3 && t7.groups.length === 5 && (await page.$$eval(D + ' [data-rs-tname]', (n) => n.length)) === 30 && (await cellVal(fire, S)) === 'R', 'reloaded and opened: the table is there', t7.parties.length);
  await closeForm();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
console.log('page errors: ' + (errors.length ? errors.join(' | ') : 'none'));
if (errors.length) fail++;
console.log('files: ' + tmp);
await browser.close();
console.log(fail ? `FAIL: ${fail} (passed ${pass})` : `responsibilities browser: all ${pass} ok`);
process.exit(fail ? 1 : 0);
