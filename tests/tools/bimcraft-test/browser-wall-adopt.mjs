#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wall-adopt.mjs — MW.767 and MW.807 in the lab: imported walls made editable (7 and on: sloped, stepped and gable tops).
 *   tools/gpu-remote/run.sh --session mw767 --lab --timeout 500 -- tools/bimcraft-test/browser-wall-adopt.mjs --shots tmp/shots
 * Here or on the workstation (tools/gpu-remote/browser.mjs). Headless, real clicks, with wall-adopt-fixture.mjs (our own file).
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
import { adoptFixture, GUID } from './wall-adopt-fixture.mjs';

const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
// the shared test account is rate limited on the library sign-in calls when many checks run: not this page's fault
const LIMITED = /\/api\/(library\/connect-auto|account\/library-session)$/;
page.on('console', (m) => { if (m.type() === 'error' && !(/status of 429/.test(m.text()) && LIMITED.test(m.location().url))) problems.push('console: ' + m.text() + ' ' + m.location().url); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const status = () => page.textContent('[data-status]');
const settled = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 }); await page.waitForTimeout(700); };
const opened = (name) => page.waitForFunction((n) => (document.querySelector('[data-status]')?.textContent || '').startsWith('Opened ' + n), name, { timeout: 180000 });
const counts = async () => { await page.evaluate(() => window.bimcraftReceipt.open()); const g = await page.evaluate(() => { const r = window.bimcraftReceipt.state().r; return { editable: r.walls.groups.editable.length, shape: r.walls.groups.shape.length, filled: r.openings.groups.filled.length }; }); await page.evaluate(() => window.bimcraftReceipt.close()); return g; };
const download = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-save]')]); return fs.readFileSync(await d.path(), 'utf8'); };
// Save as IFC is off while nothing is unsaved (a file just opened, or an Undo back to it): the editor's own bytes are read instead
const bytes = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftRes.api.ed().save()));
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, len: Math.round(w.len), t: Math.round(w.t), a: w.a.map(Math.round), b: w.b.map(Math.round), name: w.name })));
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); await page.waitForTimeout(700); };
/** Where the door and window stand in a saved file (world origin of each, mm), and the walls' psets. */
const read = (text) => {
  const lines = new Map([...text.matchAll(/^#(\d+)\s*=\s*([A-Z0-9]+)\((.*)\);\s*$/gm)].map((m) => [m[1], { cls: m[2], body: m[3] }]));
  const byGuid = (g) => [...lines.values()].find((l) => l.body.startsWith("'" + g + "'"));
  const args = (b) => { const out = []; let d = 0, q = false, s = ''; for (const c of b) { if (c === "'") q = !q; if (!q) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { out.push(s); s = ''; continue; } } s += c; } out.push(s); return out.map((x) => x.trim()); };
  const L = (r) => lines.get(r.slice(1));
  const nums = (r) => args(L(r).body)[0].slice(1, -1).split(',').map(Number);
  const matrix = (lp) => {
    if (!lp || lp === '$') return { o: [0, 0, 0], x: [1, 0] };
    const [rel, ax] = args(L(lp).body), [loc, , rd] = args(L(ax).body);
    const P = matrix(rel), o = nums(loc), x = rd && rd !== '$' ? nums(rd) : [1, 0];
    const turn = (v) => [P.x[0] * v[0] - P.x[1] * v[1], P.x[1] * v[0] + P.x[0] * v[1]];
    const t = turn(o);
    return { o: [P.o[0] + t[0], P.o[1] + t[1], P.o[2] + o[2]], x: turn(x) };
  };
  return { has: (g) => !!byGuid(g), at: (g) => matrix(args(byGuid(g).body)[5]).o.map(Math.round), fills: (text.match(/IFCRELFILLSELEMENT/g) || []).length, voids: (text.match(/IFCRELVOIDSELEMENT/g) || []).length };
};
const source = adoptFixture(), first = read(source);

const t0 = Date.now();
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });

  console.log('  (' + await machine(page) + ')');
  console.log('== 1. the file opens: three fixed walls');
  await page.setInputFiles('[data-file]', { name: 'adopt.ifc', mimeType: 'application/x-step', buffer: Buffer.from(source) });
  await opened('adopt.ifc');
  await page.waitForSelector('[data-rcpt]:not([hidden])', { timeout: 30000 });
  ok(await page.textContent('[data-rcpt-n="walls.editable"]') === '0' && await page.textContent('[data-rcpt-n="walls.shape"]') === '3', 'receipt: 0 editable, 3 fixed shape');
  await page.click('[data-rcpt-n="walls.shape"]');
  await page.waitForTimeout(900);
  await page.click('[data-rcpt-close]');
  await page.waitForSelector('[data-adopt-block]', { timeout: 15000 });
  ok(/3 of these walls are fixed shapes/.test(await page.textContent('[data-adopt-block]')), 'Properties says they are fixed shapes', await page.textContent('[data-adopt-block]'));
  await shot('mw767-1-fixed');

  console.log('== 2. Make editable, all on this level');
  await page.click('[data-adopt="level"]');
  await settled();
  ok(/Walls made editable: 2\. Left as they were: 1\./.test(await status()), 'status: 2 made editable, 1 left', await status());
  const why = await page.$$eval('[data-adopt-why]', (l) => l.map((x) => x.textContent));
  ok(why.length === 1 && /W-C: its body is cut by a solid/.test(why[0]), 'the wall cut by a solid is listed with its reason', why);
  await shot('mw767-2-converted');
  let c = await counts();
  ok(c.editable === 2 && c.shape === 1 && c.filled === 2, 'the receipt counts follow: 2 editable, 1 fixed, 2 filled openings', c);
  await page.click('[data-adopt-close]');

  console.log('== 3. one Undo puts all back, Redo');
  await page.click('[data-toolbar] [data-act="undo"]');
  await settled();
  c = await counts();
  ok(c.editable === 0 && c.shape === 3, 'one Undo: 0 editable again', c);
  await page.click('[data-toolbar] [data-act="redo"]');
  await settled();
  c = await counts();
  ok(c.editable === 2, 'Redo: 2 editable', c);

  console.log('== 4. length and thickness from Properties; door and window stay and move');
  await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 });
  await settled();
  let W = await walls();
  ok(W.length === 2 && W[0].len === 6000 && W[0].t === 200 && W[0].name === 'W-A', 'the plan has two walls of the drawing tools', W);
  await page.keyboard.press('Escape');
  await planClick(2500, 0);
  await page.waitForSelector('[data-mp-len]', { timeout: 15000 });
  await shot('mw767-3-properties');
  await page.fill('[data-mp-len]', '7000'); await page.press('[data-mp-len]', 'Enter');
  await settled();
  W = await walls();
  ok(W[0].len === 7000 && W[1].a[0] === 7000, 'length 7000: the wall joined at the corner follows', W);
  let f = read(await download());
  ok(String(f.at(GUID(11))) === String(first.at(GUID(11))) && String(f.at(GUID(12))) === String(first.at(GUID(12))) && f.fills === 2, 'door and window are still there, in place', [f.at(GUID(11)), f.at(GUID(12))]);
  await planClick(2500, 0);
  await page.waitForSelector('[data-mp-thick]', { timeout: 15000 });
  await page.fill('[data-mp-thick]', '300'); await page.press('[data-mp-thick]', 'Enter');
  await settled();
  W = await walls();
  ok(W[0].t === 300 && W[0].name === 'W-A', 'thickness 300, the name stays', W[0]);
  await planClick(2500, 0);
  await page.waitForSelector('[data-mp-move]', { timeout: 15000 });
  await page.fill('[data-mp-move]', '1000'); await page.press('[data-mp-move]', 'Enter');
  await settled();
  W = await walls();
  const dy = W[0].a[1];
  const saved = await download();
  f = read(saved);
  ok(Math.abs(Math.abs(dy) - 1000) < 1 && Math.abs(f.at(GUID(11))[1] - first.at(GUID(11))[1] - dy) <= 1 && Math.abs(f.at(GUID(12))[1] - first.at(GUID(12))[1] - dy) <= 1, 'moved ' + dy + ': the door and window go with it', [dy, f.at(GUID(11)), f.at(GUID(12))]);
  ok([1, 2, 3, 11, 12].every((n) => f.has(GUID(n))) && f.fills === 2 && f.voids === 2 && saved.includes("'Maker_Data'") && saved.includes("IFCIDENTIFIER('Shared')"), 'saved IFC: same GlobalIds, property sets, openings');
  await shot('mw767-4-changed');

  console.log('== 5. right-click on the fixed wall');
  await page.keyboard.press('Escape');
  await planClick(2500, 8000, { button: 'right' });
  const item = page.locator('[data-bc-rclick] [data-cmd="modify.make-editable"]');
  ok(await item.count() === 1, 'the menu offers Make editable');
  if (await item.count()) {
    await item.click();
    await settled();
    ok(/made editable: 0\. Left as they were: 1\./.test(await status()) && await page.locator('[data-adopt-why="clipSolid"]').count() === 1, 'it is refused with its reason', await status());
    await page.click('[data-adopt-close]');
  }

  console.log('== 6. the saved file opens again');
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });
  await page.setInputFiles('[data-file]', { name: 'adopt-saved.ifc', mimeType: 'application/x-step', buffer: Buffer.from(saved) });
  await opened('adopt-saved.ifc');
  c = await counts();
  ok(c.editable === 2 && c.shape === 1 && c.filled === 2, 'reopened: 2 editable, 1 fixed, 2 filled openings', c);
  await page.waitForTimeout(1200);
  await shot('mw767-5-reopened');
  console.log('== 7. MW.807: sloped, stepped and gable tops');
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });
  await page.setInputFiles('[data-file]', { name: 'tops.ifc', mimeType: 'application/x-step', buffer: Buffer.from(adoptFixture({ tops: true })) });
  await opened('tops.ifc');
  await page.waitForSelector('[data-rcpt]:not([hidden])', { timeout: 30000 });
  await page.click('[data-rcpt-n="walls.shape"]');
  await page.waitForTimeout(900);
  await page.click('[data-rcpt-close]');
  await page.waitForSelector('[data-adopt-block]', { timeout: 15000 });
  const data = (t) => t.split('DATA;')[1].split('\n').filter((l) => /^#/.test(l)).sort().join('\n');
  const was = data(await bytes());
  await shot('mw807-1-fixed');
  await page.click('[data-adopt="level"]');
  await settled();
  ok(/Walls made editable: 7\. Left as they were: 4\./.test(await status()), '7 made editable, 4 left', await status());
  const why7 = (await page.$$eval('[data-adopt-why]', (l) => l.map((x) => x.textContent))).sort();
  ok(why7.length === 4 && /AC: its top slopes or steps across/.test(why7[0]) && /CU: its centre line is not straight/.test(why7[1]) && /VP: a cut changes its outline on the plan/.test(why7[2]) && /W-C: its body is cut by a solid/.test(why7[3]), 'the refused walls and their reasons', why7);
  await page.click('[data-adopt-close]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await shot('mw807-2-3d');
  await page.click('[data-toolbar] [data-act="undo"]');
  await settled();
  const back = data(await bytes());
  ok(back === was, 'Undo restores the file text', [back.length, was.length]);
  await page.click('[data-toolbar] [data-act="redo"]');
  await settled();
  await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 30000 });
  await settled();
  const EDIT = [['G1', 21, 16000, 4500, [[0, 2500], [3000, 4000], [6000, 2500]]], ['G2', 22, 24000, 1500, [[0, 2500], [3000, 4000], [6100, 2450]]],
    ['ST', 24, 32000, 3000, [[0, 2500], [2000, 2500], [2001, 3200], [4000, 3200], [4001, 4000], [6000, 4000]]], ['EL', 25, 40000, 4500, [[0, 2400], [3000, 3800], [4000, 3000], [4001, 2400], [6000, 2400]]]];
  const shapeOf = (guid) => page.evaluate((g) => { const w = window.bimcraftPlan.state.data.walls.find((x) => x.guid === g); return JSON.stringify(window.bimcraftWallShape.readShape(w)); }, guid);
  for (const [name, no, y, x, want] of EDIT) {
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.bimcraftPlan.view.fit());
    await page.waitForTimeout(400);
    await planClick(x, y);
    await page.waitForSelector('[data-ws-profile]', { timeout: 15000 });
    const before_ = await shapeOf(GUID(no));
    await page.click('[data-ws-profile]');
    await page.waitForSelector('[data-ws-pdialog]', { timeout: 15000 });
    const rows = await page.$$eval('[data-ws-prow="top"]', (l) => l.map((r) => [...r.querySelectorAll('input')].map((i) => i.value)));
    const num = rows.map((r) => r.map((v) => Number(v.replace(/[^0-9.\-]/g, ''))));
    ok(num.length === want.length && want.every((q, i) => Math.abs(q[0] - num[i][0]) <= 1 && Math.abs(q[1] - num[i][1]) <= 1), name + ': Edit profile shows its top points', rows);
    await shot('mw807-3-' + name);
    await page.click('[data-ws-psave]');
    await settled();
    const after_ = await shapeOf(GUID(no));
    ok(after_ === before_, name + ': "Use this profile" with nothing changed keeps every point exactly', [before_, after_]);
  }
  const saved7 = await download(), f7 = read(saved7);
  ok(f7.fills === 5 && f7.voids === 5 && [31, 32, 33].every((n) => f7.has(GUID(n))) && (saved7.match(/IFCFACETEDBREP\(/g) || []).length === 4, 'saved IFC: doors and window in their openings, four shaped bodies', [f7.fills, f7.voids]);
  await page.click('[data-model-toggle]');
  await page.waitForTimeout(1500);
  await shot('mw807-4-3d-after');
  ok(!problems.length, 'no console errors', problems.slice(0, 4));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('zz-error');
  if (problems.length) console.log('  console: ' + problems.slice(0, 6).join('\n  '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(fail ? 1 : 0);
