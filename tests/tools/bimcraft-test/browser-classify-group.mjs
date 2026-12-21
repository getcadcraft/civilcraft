#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-classify-group.mjs — MW.1147 in the lab, headless, real clicks: a schedule grouped by a classification system in one choice.
 * A room of four walls and a door; the project uses Uniclass (and later UniFormat) with "codes as schedule columns" OFF; one wall carries its own code and
 * the other three their type's. Walls schedule → Group by "Classification: Uniclass": headings "<code> <title>", the wall type under both codes with its
 * own walls' figures, subtotals, the same grand total; the CSV; saved as a set-up, the file saved and reopened still grouped; two systems; No grouping.
 *   node tools/bimcraft-test/browser-classify-group.mjs [--shots <dir>]
 * Run: tools/gpu-remote/run.sh --session mw1147 --lab -- tools/bimcraft-test/browser-classify-group.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 700) + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* private window */ } });   // the shell folds all but one section otherwise, and the layout section's controls are hidden
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') { if (/status of 429/.test(m.text())) console.log('  note: ' + m.text()); else problems.push('console: ' + m.text()); } });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(sel)]); return fs.readFileSync(await dl.path()); };
const kind = async (k) => { await page.evaluate((k) => { const s = document.querySelector('[data-msched-kind]'); s.value = k; s.dispatchEvent(new Event('change', { bubbles: true })); }, k); await page.waitForTimeout(500); };
const group = async (v) => {
  try { await page.selectOption('[data-sched-group]', v, { timeout: 8000 }); }
  catch (e) {
    console.log('   Group by could not be set: ' + e.message.split('\n').slice(1, 6).join(' | '));
    console.log('   ' + JSON.stringify(await page.evaluate(() => { const s = document.querySelector('[data-sched-group]'); if (!s) return 'no select'; const r = s.getBoundingClientRect(), anc = []; for (let n = s; n; n = n.parentElement) if (n.hidden || getComputedStyle(n).display === 'none') anc.push(n.tagName + '.' + n.className + (n.hidden ? ' [hidden]' : ' [display none]')); return { disabled: s.disabled, size: [r.width, r.height], hiddenAncestors: anc, opts: [...s.options].map((o) => o.value), value: s.value }; })));
    throw e;
  }
  await page.waitForTimeout(500);
};
const table = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] table thead th')].map((x) => x.textContent), groups: [...document.querySelectorAll('[data-msched] tr[data-sched-group-row]')].map((x) => x.textContent), rows: [...document.querySelectorAll('[data-msched] table tbody tr, [data-msched] table tfoot tr')].map((r) => [...r.querySelectorAll('td, th')].map((x) => x.textContent)) }));
const groupOptions = () => page.evaluate(() => [...document.querySelectorAll('[data-sched-group] option')].map((o) => o.value + '=' + o.textContent));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  console.log('== a house with codes, the setting for code columns off');
  await page.click('[data-empty] [data-new], [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Group by code'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const step = async (fn, arg) => { await page.evaluate(fn, arg); await settled(); };
  await step(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api, L1 = A.S.data.levels[0], room = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
    A.commit(OPS.drawWalls({ storey: L1.guid, segs: room.map((a, i) => ({ a, b: room[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls', verb: 'Drew' });
  });
  await step(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api; A.commit(OPS.placeOpening({ wall: A.S.data.walls[0].guid, typeKey: 'door-single', offset: 1000, sill: 0 }), { label: 'Door', verb: 'Placed' }); });
  await step(async () => { const CO = await import('/assets/apps/bimcraft/dev/classify-ops.js'), A = window.bimcraftRes.api; A.commit(CO.setProjectClassification({ version: 1, systems: ['uniclass'], defaults: false, schedules: false }), { label: 'Classification', verb: 'Changed' }); });
  await step(async () => { const CO = await import('/assets/apps/bimcraft/dev/classify-ops.js'), A = window.bimcraftRes.api; A.commit(CO.setClassification([A.S.data.walls[0].guid], { system: 'uniclass', code: 'EF_25_10', title: 'Walls' }), { label: 'Code', verb: 'Set' }); });
  await step(async () => { const CO = await import('/assets/apps/bimcraft/dev/classify-ops.js'), A = window.bimcraftRes.api; A.commit(CO.setClassification([A.S.data.walls[1].guid], { system: 'uniclass', code: 'Ss_25_10_32', title: 'Framed wall structure systems', target: 'type' }), { label: 'Code', verb: 'Set' }); });
  await step(async () => { const CO = await import('/assets/apps/bimcraft/dev/classify-ops.js'), A = window.bimcraftRes.api; A.commit(CO.setClassification([A.S.data.openings[0].guid], { system: 'uniclass', code: 'EF_25_30', title: 'Doors and windows' }), { label: 'Code', verb: 'Set' }); });
  await settled();
  await kind('walls');
  let t0 = await table();
  ok(t0.head.length >= 7 && !t0.head.includes('Uniclass') && t0.groups.length === 0 && t0.rows.length === 2 && t0.rows[0][2] === '4' && /^Total/.test(t0.rows[1][0]), 'Walls: one row for the wall type, no code column (setting off)', { head: t0.head, groups: t0.groups, rows: t0.rows });
  const opts = await groupOptions();
  ok(/^cls:uniclass=Classification: Uniclass/.test(opts.at(-1) || ''), 'Group by lists, after the columns, "Classification: Uniclass"', opts);
  const plainRows = t0.rows.filter((r) => !/^Total/.test(r[0]));
  const totalPlain = t0.rows.find((r) => /^Total/.test(r[0]) || r[0] === '');
  await group('cls:uniclass');
  const t1 = await table();
  await shot('group-1-walls');
  ok(t1.groups.length === 2 && /^EF_25_10 Walls$/.test(t1.groups[0]) && /^Ss_25_10_32 Framed wall structure systems$/.test(t1.groups[1]), 'one choice: grouped at once, headings read "<code> <title>"', t1.groups);
  const body = t1.rows.filter((r) => /Exterior/.test(r[0]));
  ok(body.length === 2 && body[0][2] === '1' && body[1][2] === '3' && t1.rows.filter((r) => /^Subtotal/.test(r[0])).length === 2, 'the wall type appears under both codes with 1 wall and 3 walls, and a subtotal under each', t1.rows);
  const tot1 = t1.rows.find((r) => /^Total/.test(r[0]));
  ok(tot1 && tot1[2] === '4', 'the grand total counts the four walls, once each', { tot1, rows: t1.rows, head: t1.head });
  ok(!JSON.stringify(t1.rows).includes('varies'), 'no "varies" group exists');
  // the CSV
  const csv = (await download('[data-msched-csv]')).toString('utf8');
  ok(/EF_25_10 Walls/.test(csv) && /Ss_25_10_32 Framed wall structure systems/.test(csv) && /Subtotal/.test(csv), 'the CSV has the same headings and subtotals', csv.slice(0, 300));
  // the workbook
  const xl = await download('[data-sched-xlsx]');
  ok(xl.length > 1000 && xl.subarray(0, 2).toString() === 'PK', 'the workbook downloads (a zip of ' + xl.length + ' bytes)');
  // doors
  await kind('doors');
  await group('cls:uniclass');
  const td = await table();
  ok(td.groups.length === 1 && /^EF_25_30 Doors and windows$/.test(td.groups[0]), 'Doors group the same way', td.groups);
  await kind('rooms'); await group('cls:uniclass');
  const tr = await table();
  ok(tr.groups.length === 1 && tr.groups[0] === 'No code', 'Rooms: no element has a code, so one group "No code"', tr.groups);
  // saved as a set-up, file saved and reopened
  await kind('walls');
  await page.fill('[data-sched-name]', 'Walls by code'); await page.click('[data-sched-save]'); await settled();
  console.log('   after Save: status "' + (await page.textContent('[data-status]')).slice(0, 120) + '", kinds ' + JSON.stringify(await page.evaluate(() => [...document.querySelector('[data-msched-kind]').options].filter((o) => /setup/.test(o.value)).map((o) => o.value + '=' + o.textContent))));
  await page.waitForTimeout(500);
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  console.log('   file bytes mention the set-up: ' + Buffer.from(bytes).toString('latin1').includes('walls-by-code'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', { name: 'group.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 }); await page.waitForTimeout(2500);
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(1500);   // the reopened page starts in the 3D layout: the schedules list is drawn in the plan layout
  const setupsIn = (when) => page.evaluate(async (when) => { try { const SL = await import('/assets/apps/bimcraft/dev/schedule-layouts.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'), ed = window.bimcraftRes.api.ed(); return when + ': ' + JSON.stringify(SL.readSetups(new ModelWriter(ed.W, ed.api, ed.mid)).map((x) => [x.id, x.layout && x.layout.groupBy])); } catch (e) { return when + ': ' + e.message; } }, when);
  console.log('   set-ups in the file after reopen: ' + await setupsIn('read'));
  console.log('   layout shown: ' + await page.evaluate(() => JSON.stringify({ plan: !!document.querySelector('[data-plan-wrap]:not([hidden])'), msched: !!document.querySelector('[data-msched]'), schedVisible: !!document.querySelector('[data-msched]')?.offsetParent })));
  await kind('doors'); await kind('walls');   // the Schedules list follows the file when a schedule is drawn
  console.log('   kinds after the reopen: ' + JSON.stringify(await page.evaluate(() => [...document.querySelector('[data-msched-kind]').options].map((o) => o.value + '=' + o.textContent))));
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); const o = [...s.options].find((x) => x.textContent === 'Walls by code'); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(700);
  const t2 = await table();
  ok(t2.groups.length === 2 && /^EF_25_10 Walls$/.test(t2.groups[0]), 'the set-up saved in the file, reopened: still grouped by code', t2.groups);
  await shot('group-2-reopened');
  // two systems
  await step(async () => { const CO = await import('/assets/apps/bimcraft/dev/classify-ops.js'), A = window.bimcraftRes.api; A.commit(CO.setProjectClassification({ version: 1, systems: ['uniclass', 'uniformat'], defaults: false, schedules: false }), { label: 'Classification', verb: 'Changed' }); });
  await step(async () => { const CO = await import('/assets/apps/bimcraft/dev/classify-ops.js'), A = window.bimcraftRes.api; A.commit(CO.setClassification(A.S.data.walls.map((w) => w.guid), { system: 'uniformat', code: 'B2010' }), { label: 'Code', verb: 'Set' }); });
  await kind('walls'); await page.waitForTimeout(300);
  const o2 = await groupOptions();
  ok(o2.filter((x) => x.startsWith('cls:')).length === 2, 'two systems: both are listed', o2);
  await group('cls:uniformat');
  const t3 = await table();
  ok(t3.groups.length === 1 && t3.groups[0] === 'B2010', 'the second system groups by its own codes', t3.groups);
  await group('none');
  const t4 = await table();
  ok(t4.groups.length === 0 && t4.rows.length === t0.rows.length, 'No grouping: the schedule as it was', t4.rows.length);
  const real = problems.filter((p) => !/429|hardware|favicon/i.test(p));
  ok(real.length === 0, 'no page errors', real.slice(0, 4));
} catch (e) {
  fail++; console.log('  FAIL the run stopped: ' + e.message.split('\n')[0]);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
  console.log(problems.slice(0, 6).join('\n'));
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
