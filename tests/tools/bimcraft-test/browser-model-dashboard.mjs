/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-model-dashboard.mjs: the Model dashboard on the real /lab page (market watch row MW.576). Run as root:
 * node tools/bimcraft-test/browser-model-dashboard.mjs [--shots <dir>]. Built on bk-page.mjs; the model is the small house.
 * Acceptance: figures agree with the schedules; a snapshot, two doors deleted and a room named show -2 and -1; a target is not met, then
 * met; the downloaded page opens from disk with no network and its trend has two points; snapshots and targets survive save and reopen.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';

const FIXTURE = path.join(REPO, 'fixtures/bimcraft/small-house.ifc');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-dash-'));
const L = await openLab({ tag: 'bimdash576', units: 'mm', viewport: { width: 1600, height: 1400 } });
const { page, ok } = L;
const val = (id) => page.evaluate((i) => { const r = document.querySelector(`[data-dash-fig="${CSS.escape(i)}"]`); return r ? { v: r.querySelector('[data-dash-value]').dataset.dashValue, d: r.querySelector('[data-dash-delta]').dataset.dashDelta, text: r.querySelector('[data-dash-value]').textContent } : null; }, id);
const refresh = async () => { await page.evaluate(() => document.querySelector('[data-dash-refresh]').click()); await page.waitForTimeout(300); };
const edit = (fn, ...a) => page.evaluate(async ([src, args]) => {
  const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
  const A = window.bimcraftRes.api, S = window.bimcraftPlan.state;
  return new Function('OPS', 'A', 'S', 'args', 'return (async () => {' + src + '})()')(OPS, A, S, args);
}, [fn, a]);

try {
  await page.setInputFiles('[data-file]', FIXTURE);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length === 5, null, { timeout: 120000 });
  await L.settled();

  console.log('== 1: the figures against the schedules');
  await page.evaluate(() => document.querySelector('[data-dash-open]').click());
  await page.waitForSelector('[data-dash-fig]', { state: 'attached' });
  ok(await page.evaluate(() => !!document.querySelector('[data-dash-details]')?.open), 'the Model dashboard opens from its link under Audit');
  const walls = await val('el.kind.IFCWALLSTANDARDCASE'), walls2 = await val('el.kind.IFCWALL');
  ok(Number(walls?.v || 0) + Number(walls2?.v || 0) === 5, 'five walls', JSON.stringify([walls, walls2]));
  const doors = await val('el.kind.IFCDOOR');
  ok(doors?.v === '2', 'two doors', JSON.stringify(doors));
  const sched = await page.evaluate(async () => { const S = window.bimcraftPlan.state.data; return { walls: S.walls.length, doors: S.openings.filter((o) => o.kind === 'door').length }; });
  ok(sched.walls === 5 && sched.doors === 2, 'the same counts as the model the schedules read', JSON.stringify(sched));
  const rooms = await page.evaluate(() => [...document.querySelectorAll('[data-dash-fig^="area.level."] [data-dash-value]')].map((x) => x.textContent));
  ok(rooms.length === 1 && /^64\.32 m²$/.test(rooms[0]), 'floor area on the level: 2 x 32.16 = 64.32 m²', JSON.stringify(rooms));
  const sch = await page.evaluate(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'); const ed = window.bimcraftRes.api.ed(); const SD = await import('/assets/apps/bimcraft/dev/schedule-data.js'); const r = SD.modelSchedules(ed, { units: 'mm', t: (k) => k }); const rs = r.all.rooms; return rs ? rs.nums.reduce((s, n) => s + n[0], 0) / 1e6 : null; });
  ok(sch !== null && Math.abs(sch - 64.32) < 0.01, 'the Rooms schedule adds up to the same area', String(sch));
  ok((await val('audit.open.rooms'))?.v === '', 'no audit run: findings show a dash (no value)');
  ok(await page.evaluate(() => (document.querySelector('[data-dash-fig="audit.open.rooms"] [data-dash-value]').textContent === '–')), 'the dash is shown');
  ok(await page.locator('[data-dash-runaudit]').count() === 1, 'Run the audit is offered');
  await L.shot?.('dash-1');

  console.log('== 2: snapshot Monday, delete two doors, name a room');
  await page.fill('[data-dash-name]', 'Monday');
  await page.click('[data-dash-snap]'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.querySelector('[data-dash-snaps]').dataset.dashSnaps) === '1', 'one snapshot is kept');
  await edit("const sn = OPS.snapshotModel(A.ed()); const doors = sn.openings.filter((o) => o.kind === 'door').map((o) => o.guid); A.commit(OPS.removeElements({ walls: [], openings: doors, derived: [] }), { label: 'x', verb: 'Deleted', select: [] });");
  await edit("const sn = OPS.snapshotModel(A.ed()); const r = sn.derived.spaces[0]; A.commit(OPS.changeDerived(r.guid, { name: 'Room 1' }), { label: 'x', verb: 'Changed', select: [] });");
  await L.settled(); await refresh();
  let d = await val('el.kind.IFCDOOR'), u = await val('rooms.unnamed');
  ok(d.v === '0' && d.d === '-2', 'doors: 0 now, change −2', JSON.stringify(d));
  ok(u.v === '1' && u.d === '1', 'unnamed rooms: 1 (the program\'s own name counts as unnamed), +1 since Monday', JSON.stringify(u));
  await edit("const sn = OPS.snapshotModel(A.ed()); const r = sn.derived.spaces[0]; A.commit(OPS.changeDerived(r.guid, { name: 'Living room' }), { label: 'x', verb: 'Changed', select: [] });");
  await L.settled(); await refresh();
  u = await val('rooms.unnamed');
  ok(u.v === '0' && u.d === '0', 'a name given again: unnamed rooms back to 0');
  await edit("const sn = OPS.snapshotModel(A.ed()); const r = sn.derived.spaces[1]; A.commit(OPS.changeDerived(r.guid, { name: 'Room 2' }), { label: 'x', verb: 'Changed', select: [] });");
  await L.settled(); await refresh();
  u = await val('rooms.unnamed');
  ok(u.v === '1', 'one room left unnamed');

  console.log('== 3: target unnamed rooms at most 0');
  await page.evaluate(() => { document.querySelector('[data-dash-targets] > summary').click(); });
  await page.selectOption('[data-dash-tfig]', 'rooms.unnamed'); await page.selectOption('[data-dash-top]', 'max'); await page.fill('[data-dash-tval]', '0');
  await page.click('[data-dash-tset]'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.querySelector('[data-dash-fig="rooms.unnamed"] [data-dash-met]')?.dataset.dashMet) === 'false', 'not met');
  await edit("const sn = OPS.snapshotModel(A.ed()); const r = sn.derived.spaces[1]; A.commit(OPS.changeDerived(r.guid, { name: 'Bedroom' }), { label: 'x', verb: 'Changed', select: [] });");
  await L.settled(); await refresh();
  ok(await page.evaluate(() => document.querySelector('[data-dash-fig="rooms.unnamed"] [data-dash-met]')?.dataset.dashMet) === 'true', 'met after naming the last one');

  console.log('== 4: a second snapshot and the downloaded page, opened from disk without a network');
  await page.fill('[data-dash-name]', 'Tuesday'); await page.click('[data-dash-snap]'); await page.waitForTimeout(500);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-dash-html]')]);
  const hp = path.join(TMP, 'dash.html'); await dl.saveAs(hp);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-dash-csv]')]);
  const cp = path.join(TMP, 'dash.csv'); await dl2.saveAs(cp);
  const { chromium } = await import('playwright-core');
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((x) => /^chromium-\d+$/.test(x)).sort().pop();
  const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
  const br = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const ctx2 = await br.newContext({ offline: true, javaScriptEnabled: false });
  const p2 = await ctx2.newPage(); const reqs = [];
  p2.on('request', (r) => reqs.push(r.url()));
  await p2.goto('file://' + hp);
  const info = await p2.evaluate(() => ({ title: document.title, rows: document.querySelectorAll('tbody tr').length, svgs: document.querySelectorAll('svg').length, dots: [...document.querySelectorAll('tr')].find((r) => /Unnamed rooms/.test(r.textContent))?.querySelectorAll('circle').length, text: document.body.innerText.slice(0, 200) }));
  ok(info.rows > 10 && info.svgs === info.rows, 'the page opens from disk with no network: figures with a trend each', JSON.stringify(info));
  ok(info.dots === 3, 'the trend of unnamed rooms has a point for each of two snapshots and now', String(info.dots));
  ok(reqs.every((u) => u.startsWith('file:')), 'it asked for nothing outside the file', JSON.stringify(reqs));
  if (process.argv.includes('--shots')) await p2.screenshot({ path: path.join(process.argv[process.argv.indexOf('--shots') + 1], 'dash-page.png'), fullPage: true });
  await br.close();
  const csv = fs.readFileSync(cp, 'utf8');
  ok(/^﻿?"?Figure/.test(csv) && /Monday/.test(csv) && /Tuesday/.test(csv) && csv.split('\r\n').length > 20, 'the CSV has the figures and a column for each snapshot', csv.split('\r\n')[0]);

  console.log('== 5: save and reopen');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  await page.setInputFiles('[data-file]', { name: 'dash-saved.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.getByText('Discard changes', { exact: true }).click({ timeout: 20000 });   // the other model is replaced: the page asks first
  await page.waitForFunction(() => /dash-saved/.test(document.querySelector('[data-status]')?.textContent || '') || /dash-saved/.test(document.title + document.body.innerText.slice(0, 3000)), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);
  ok(await page.evaluate(() => /dash-saved/.test(document.body.innerText)), 'the saved file is the open model (its name is on the page)');
  await L.settled();
  await page.evaluate(() => document.querySelector('[data-dash-open]').click()); await page.waitForSelector('[data-dash-fig]', { state: 'attached' });
  ok(await page.evaluate(() => document.querySelector('[data-dash-snaps]').dataset.dashSnaps) === '2', 'both snapshots are there after reopening');
  ok(await page.evaluate(() => document.querySelector('[data-dash-target="rooms.unnamed"]') !== null && document.querySelector('[data-dash-fig="rooms.unnamed"] [data-dash-met]')?.dataset.dashMet === 'true'), 'the target is there and met');
  await L.shot?.('dash-5');
} catch (e) { ok(false, 'the run stopped: ' + String(e.message || e).slice(0, 500)); }
const bad = L.problems.filter((x) => !/favicon|ERR_|403|429/.test(x));
ok(bad.length === 0, 'no page errors', bad.slice(0, 3).join(' | '));
const code = L.done();
await L.close();
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(code);
