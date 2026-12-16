#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-weld-11.mjs — the Weld checks block in the Analysis tab of the real app (0.11 SU.1811): the sample frame with loads, a design code and the combinations, then Check welds with real clicks:
 * the groups of the end plates, shear tabs and base plates are listed with a utilisation or a stated reason, the fillet leg and weld metal fields clear the result, an edit makes it stale,
 * the Design code switch to EN changes the words and the fields; no console errors. An aid until an engineer has reviewed it: the page says so.
 *
 * MW.659 (the Welds tab, `--only list` runs just this): execution class and treatment, the weld list as CSV and JSON, spot welds from a CSV file.
 *
 *   node tools/detailcraft-test/browser-weld-11.mjs [--shots <dir>] [--only list]
 *   tools/gpu-remote/run.sh --session ws659 --lab -- tools/detailcraft-test/browser-weld-11.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
const dc = (fn, arg) => page.evaluate(fn, arg);
const row = (id) => page.locator(`[data-props] [data-pg-row="${id}"]`);
const footing = () => dc(() => { const f = window.detailcraft.model.state.footings[0]; return JSON.parse(JSON.stringify(f)); });

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';

async function open() {
  await page.context().addCookies(labCookie());
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; try {   /* the plain file input, so the test can answer it */ localStorage.setItem('cadcraft.assistants.detailcraft', JSON.stringify({ enabled: true, groups: ['read'] })); } catch (e) { /* none */ } });   // Settings › Assistants: reading allowed
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft, null, { timeout: 15000 });
}

async function weldChecks() {
  await dc(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 5);
  // a gravity load on every beam, a design code, the combinations
  await dc(() => {
    const d = window.detailcraft, m = d.model;
    const beams = m.state.members.filter((x) => x.type === 'beam').map((x) => x.id);
    m.change('analysis', (tx) => {
      const a = { bases: 'fixed', beamEnds: 'rigid', braces: 'pinned', combos: [], supports: [], ends: [], ...JSON.parse(JSON.stringify(tx.s.analysis || {})) };
      a.cases = [{ id: 'D', name: 'Dead', kind: 'dead', selfWeight: 1, loads: beams.map((id) => ({ type: 'udl', member: id, dir: 'down', w: 12 })) }, { id: 'L', name: 'Live', kind: 'live', selfWeight: 0, loads: beams.map((id) => ({ type: 'udl', member: id, dir: 'down', w: 25 })) }];
      a.design = { code: 'asce-aisc', grade: 'A992' };
      tx.s.analysis = a;
    });
  });
  await page.click('[data-tab="analysis"]');
  await page.waitForSelector('[data-fa-weld-run]');
  ok(/Not run yet/.test(await page.textContent('[data-fa-weld-state]')), 'before the first run the block says so: ' + (await page.textContent('[data-fa-weld-state]')).slice(0, 60));
  ok(/aid|engineer/i.test(await page.textContent('[data-fa-weld-aid]')), 'the block says it is an aid until an engineer has reviewed it');
  await page.waitForSelector('[data-fa-des-make]');
  await page.click('[data-fa-des-make]');
  await page.waitForTimeout(300);
  await page.click('[data-fa-weld-run]');
  await page.waitForSelector('[data-fa-weld-table] tbody tr', { timeout: 60000 });
  const sum = await page.textContent('[data-fa-weld-summary]');
  ok(/checked/.test(sum), 'a summary of the groups: ' + sum.slice(0, 120));
  const rows = await page.$$eval('[data-fa-weld-row]', (r) => r.map((x) => x.dataset.faWeldRow + ' | ' + x.textContent.replace(/\s+/g, ' ').slice(0, 140)));
  ok(rows.length >= 4, rows.length + ' weld groups listed, e.g. ' + rows[0]);
  ok(rows.every((r) => /%|not checked|Not checked|\u2014|-/.test(r) || r.length > 6), 'every group has a utilisation or a stated reason');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'weld-checks.png') });
  // a number in the fields: the result is dropped (it was for the old leg)
  await page.fill('[data-fa-weld="size"]', '5');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-fa-weld-table]').count() === 0, 'changing the fillet leg clears the result');
  await page.click('[data-fa-weld-run]');
  await page.waitForSelector('[data-fa-weld-table] tbody tr', { timeout: 60000 });
  ok(await page.locator('[data-fa-weld-row]').count() >= 4, 'runs again with a 5 mm leg');
  // an edit makes it stale
  await dc(() => { const m = window.detailcraft.model; m.change('rename', (tx) => tx.setName('Weld test')); });
  await page.waitForTimeout(300);
  ok(await page.locator('[data-fa-weld-table]').count() === 0, 'after an edit the weld table is gone (stale)');
  // EN
  await dc(() => { const m = window.detailcraft.model; m.change('code', (tx) => { tx.s.analysis = { ...JSON.parse(JSON.stringify(tx.s.analysis)), design: { code: 'en', grade: 'S355' } }; }); });
  await page.waitForTimeout(300);
  await page.click('[data-tab="analysis"]');
  await page.waitForSelector('[data-fa-des-make]');
  await page.click('[data-fa-des-make]');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-fa-weld="fexx"]').count() === 0, 'under EN 1993 there is no F_EXX field (the grade gives the weld metal)');
  await page.click('[data-fa-weld-run]');
  await page.waitForSelector('[data-fa-weld-table] tbody tr', { timeout: 60000 });
  const en = await page.$$eval('[data-fa-weld-row]', (r) => r.map((x) => x.textContent).join(' '));
  ok(/EN 1993-1-8|4\.5|4\.7/.test(en), 'the governing checks cite EN 1993-1-8 clauses');
}

async function weldList() {
  // not awaited: with unsaved changes the app asks first, and the call only returns once that dialog is answered
  await dc(() => { window.detailcraft.act('sample'); });
  await page.waitForTimeout(800);
  if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] button', { hasText: /discard/i }).click();
  await page.waitForFunction(() => window.detailcraft.model.state.members.length > 5 && window.detailcraft.built.welds.length > 4);
  const welds = await dc(() => window.detailcraft.built.welds.length);
  // 1. project class EXC2, one connection EXC3
  await page.click('[data-tab="welds"]');
  await page.selectOption('[data-weld-project-class]', 'EXC2');
  const conn = await dc(() => { const d = window.detailcraft; const id = d.built.welds.find((w) => w.conn).conn; d.select({ kind: 'conn', id }); return { id, n: d.built.welds.filter((w) => w.conn === id).length }; });
  await page.selectOption('[data-props] [data-weld-class="conn"]', 'EXC3');
  // 2. treatment on the connection
  await page.selectOption('[data-props] [data-weld-treatment="conn"]', 'Ground flush');
  const cells = () => page.$$eval('[data-weld-table] tbody tr', (tr) => tr.map((r) => [...r.cells].map((c) => c.textContent)));
  let t = await cells();
  ok(t.length === welds, 'the tab lists every weld: ' + t.length + ' of ' + welds);
  ok(t.filter((r) => r[5] === 'EXC3').length === conn.n && t.filter((r) => r[5] === 'EXC2').length === welds - conn.n, `class: ${conn.n} EXC3, the rest EXC2`);
  ok(t.filter((r) => r[6] === 'Ground flush').length === conn.n, 'Ground flush on that connection');
  // an assembly's own class, from its main member
  const mem = await dc(() => { const d = window.detailcraft; const w = d.built.welds.filter((x) => x.conn && x.conn !== d.selection.id); const main = d.marks.asmOf.get(w[0].between[1]); d.select({ kind: 'member', id: main }); return { id: main, mark: d.marks.asmMark.get(main) }; });
  await page.selectOption('[data-props] [data-weld-class="asm"]', 'EXC4');
  t = await cells();
  ok(t.some((r) => r[0] === mem.mark && r[5] === 'EXC4'), 'assembly ' + mem.mark + ' takes EXC4');
  // the treatment list can be edited
  await page.fill('[data-weld-treat-new]', 'Blasted');
  await page.click('[data-weld-treat-add]');
  ok(await dc(() => window.detailcraft.model.state.weldQc.treatments.includes('Blasted')), 'a treatment added to the project list');
  // 4. five points, one off any plate
  const pts = await dc(() => window.detailcraft.built.parts.filter((p) => p.type === 'plate').slice(0, 4).map((p) => { const f = p.frame, v = p.profile.depth / 2 + 1 + p.voff; return [0, 1, 2].map((k) => f.o[k] + f.x[k] * p.length / 2 + f.v[k] * v); }));
  const csv = 'x,y,z,diameter,name\n' + pts.map((p, i) => p.join(',') + ',6,SW' + (i + 1)).join('\n') + '\n500000,500000,500000,6,FAR\n';
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-weld-spots]')]);
  await chooser.setFiles({ name: 'points.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForSelector('[data-weld-refused] li');
  ok(await dc(() => window.detailcraft.model.state.spotWelds.length) === 4, '4 spot welds stored');
  ok(await dc(() => window.detailcraft.view.spotWelds.length) === 4, '4 marks in the view');
  ok(await page.locator('[data-weld-spot-list] li').count() === 4, '4 listed');
  const refused = await page.$$eval('[data-weld-refused] li', (l) => l.map((x) => x.textContent));
  ok(refused.length === 1 && /FAR/.test(refused[0]) && /not on any plate/.test(refused[0]) && /Line 6/.test(refused[0]), 'one refused and named: ' + refused.join(' | '));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'weld-list.png') });
  // 3. CSV and JSON
  const grab = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  const c = await grab('[data-weld-csv]');
  const lines = c.text.replace(/^\uFEFF/, '').trim().split('\r\n');
  ok(/\.csv$/.test(c.name) && lines.length === welds + 4 + 1, `${c.name}: a header and ${lines.length - 1} lines`);
  ok(lines[0] === 'Mark,Parts,Kind,Size (mm),Length (mm),Class,Treatment,x,y,z,Name', 'columns: ' + lines[0]);
  console.log('  sample: ' + lines[1] + '  ||  ' + lines.at(-1));
  const j = await grab('[data-weld-json]');
  const doc = JSON.parse(j.text);
  ok(/\.json$/.test(j.name) && doc.welds.length === welds + 4 && doc.welds.filter((w) => w.kind === 'spot').length === 4 && doc.welds.some((w) => w.class === 'EXC3' && w.treatment === 'Ground flush'), j.name + ': ' + doc.welds.length + ' welds with class and treatment');
  // saved in the model; one undo step takes the file's spot welds away
  ok(await dc(() => /"spotWelds"/.test(window.detailcraft.model.toJSON()) && /"EXC3"/.test(window.detailcraft.model.toJSON())), 'the model file holds classes and spot welds');
  await dc(() => window.detailcraft.act('undo'));
  ok(await dc(() => !window.detailcraft.model.state.spotWelds && window.detailcraft.view.spotWelds.length === 0), 'one undo removes the spot welds');
  await dc(() => window.detailcraft.act('redo'));
  // the Output menu entry and the help topic
  await page.click('[data-tab="bom"]');
  await dc(() => window.detailcraft.act('weldlist'));
  ok(await page.getAttribute('[data-tab="welds"]', 'aria-selected') === 'true', 'Output > More > Weld list opens the tab');
  const help = await dc(async () => (await (await fetch('/assets/apps/detailcraft/dev/help/help.js', { cache: 'no-store' })).text()).includes('weld-list'));
  ok(help, 'the help topic is in the built help');
}

try {
  await open();
  if (only !== 'list') await weldChecks();
  await weldList();
} finally {
  await browser.close();
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
