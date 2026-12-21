#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. The finishes take-off, the pieces: skirting corners, end caps and joiners, screed in bags, a wet room,
 * lintels in the wall take-off, Best start of the floor tiles, in the real page, /lab (two rooms of brick walls: a 4000 x 3000 rectangle with
 * a door, an L with a door and a window).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mwpieces --lab --timeout 600 -- tools/bimcraft-test/browser-mw-finish-pieces.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const SHOTS = path.join(process.cwd(), 'tmp/shots/mwpieces'); fs.mkdirSync(SHOTS, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: 1900, height: 1300 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') }).catch(() => {});
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const read = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((x) => x.textContent), rows: [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)), total: [...document.querySelectorAll('[data-msched] tfoot td')].map((c) => c.textContent), note: document.querySelector('[data-msched-sec]')?.textContent || '' }));
const sched = async (kind) => { await page.selectOption('[data-msched-kind]', kind); await page.waitForTimeout(500); return read(); };
const open = async () => { await page.click('[data-sched-finishes]'); await page.waitForSelector('[data-fin-dialog]'); await page.waitForTimeout(500); };
const save = async () => { await page.click('[data-fin-save]'); await page.waitForTimeout(300); const a = await page.locator('[data-fin-alert]:not([hidden])').allTextContents(); if (a.length) throw new Error('dialog: ' + a.join()); await settled(); await page.waitForTimeout(300); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(100); };
const lineCount = () => page.evaluate(() => (window.bimcraftPlan.view.scene.below || []).filter((b) => b.key === -2).reduce((n, b) => n + b.segs.length / 4, 0));
const undo = async () => { await page.locator('[data-undo]').first().click(); await settled(); };
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Pieces'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '2700 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== a brick wall type with takeoff data, and the two rooms');
  await page.click('[data-wall-assemblies-menu]');
  await page.waitForSelector('[data-assembly-editor]', { timeout: 15000 });
  await page.fill('[data-assembly-name]', 'Brick pieces');
  await page.fill('[data-takeoff="unitName"]', 'Clay brick');
  await page.fill('[data-takeoff="length"]', '222'); await page.fill('[data-takeoff="height"]', '73'); await page.fill('[data-takeoff="width"]', '106');
  await page.fill('[data-takeoff="mortarName"]', 'Class II'); await page.fill('[data-takeoff="joint"]', '10');
  await page.click('[data-assembly-save]'); await page.waitForSelector('[data-assembly-editor]', { state: 'detached' }); await settled();
  await page.click('[data-mtool="wall"]'); await settled();
  await planClick(1000, 6000); await planClick(3000, 6000); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="select"]'); await settled();
  const typeKey = await page.evaluate(() => window.bimcraftPlan.state.data.walls.find((w) => w.assembly?.name === 'Brick pieces')?.typeKey);
  ok(!!typeKey, 'the Wall tool draws the saved brick type', typeKey);
  // room A: inside 4000 x 3000; room B: an L, inside (6000,0) (10000,0) (10000,2000) (8000,2000) (8000,3000) (6000,3000); walls drawn on their centre lines
  await page.evaluate(async (typeKey) => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api, T = A.S.data.walls.find((w) => w.typeKey === typeKey).t, h = T / 2;
    const level = A.S.data.levels[0].guid;
    const ring = (inner) => {   // the inner outline, counter-clockwise, offset outward by half a wall
      const n = inner.length;
      return inner.map((p, i) => {
        const a = inner[(i + n - 1) % n], b = inner[(i + 1) % n];
        const nrm = (u, v) => { const dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy); return [dy / l, -dx / l]; };
        const n1 = nrm(a, p), n2 = nrm(p, b);
        return [p[0] + (n1[0] + n2[0]) * h, p[1] + (n1[1] + n2[1]) * h];
      });
    };
    for (const inner of [[[0, 0], [4000, 0], [4000, 3000], [0, 3000]], [[6000, 0], [10000, 0], [10000, 2000], [8000, 2000], [8000, 3000], [6000, 3000]]]) {
      const c = ring(inner), segs = c.map((p, i) => ({ a: p, b: c[(i + 1) % c.length] }));
      await A.commit(OPS.drawWalls({ storey: level, segs, typeKey, height: 2700 }), { label: 'walls' });
    }
  }, typeKey);
  await settled();
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api;
    const bottom = (x0, x1) => A.S.data.walls.find((w) => Math.abs(w.a[1] - w.b[1]) < 1 && w.a[1] < 0 && Math.min(w.a[0], w.b[0]) < x0 + 100 && Math.max(w.a[0], w.b[0]) > x1 - 100 && w.len > x1 - x0 - 100 && w.len < x1 - x0 + 300);
    const right = A.S.data.walls.find((w) => Math.abs(w.a[0] - w.b[0]) < 1 && w.a[0] > 10000 && Math.min(w.a[1], w.b[1]) < 0 && w.len > 1500 && w.len < 2400);
    await A.commit(OPS.placeOpening({ wall: bottom(0, 4000).guid, typeKey: 'door-single', offset: 1000, width: 900, height: 2100, sill: 0, hand: 'a', face: 'left' }), { label: 'door' });
    await A.commit(OPS.placeOpening({ wall: bottom(6000, 10000).guid, typeKey: 'door-single', offset: 1000, width: 900, height: 2100, sill: 0, hand: 'a', face: 'left' }), { label: 'door' });
    await A.commit(OPS.placeOpening({ wall: right.guid, typeKey: 'win-fixed', offset: 500, width: 1000, height: 1200, sill: 900 }), { label: 'window' });
  });
  await settled();
  const M = await page.evaluate(() => { const S = window.bimcraftPlan.state; return { doors: S.data.openings.filter((o) => o.kind === 'door').length, windows: S.data.openings.filter((o) => o.kind === 'window').length, rooms: S.data.derived.spaces.map((s) => ({ guid: s.guid, number: s.number, name: s.name, x: s.seed[0] })) }; });
  ok(M.doors === 2 && M.windows === 1 && M.rooms.length === 2, 'two rooms, two doors, one window', M);
  const RA = M.rooms.find((r) => r.x < 5000), RB = M.rooms.find((r) => r.x > 5000);
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });
  await page.waitForTimeout(300);
  await shot('1-model');

  console.log('== the Room finishes dialog: skirting pieces, screed bags, wet room');
  await open();
  await page.click('[data-fin-add-type]');
  const tid = await page.locator('[data-fin-type]').first().getAttribute('data-fin-type');
  await page.fill(`[data-fin-name="${tid}"]`, 'Floor tile'); await page.fill(`[data-fin-th="${tid}"]`, '10');
  await page.fill(`[data-fin-tl="${tid}"]`, '600'); await page.fill(`[data-fin-tw="${tid}"]`, '600'); await page.fill(`[data-fin-tj="${tid}"]`, '0');
  await page.fill(`[data-fin-sub="${tid}"]`, 'Screed'); await page.fill(`[data-fin-subth="${tid}"]`, '50');
  ok(await page.getAttribute(`[data-fin-bagyield="${tid}"]`, 'placeholder') === '12.5' && await page.inputValue(`[data-fin-bagyield="${tid}"]`) === '', 'the bag yield field hints 12.5 and starts empty');
  await page.check(`[data-fin-offcuts="${tid}"]`);
  await page.selectOption(`[data-fin-room-floor="${RA.guid}"]`, tid);
  for (const r of [RA, RB]) {
    await page.fill(`[data-fin-room-skirting="${r.guid}"]`, 'Oak 70'); await page.fill(`[data-fin-room-skh="${r.guid}"]`, '70');
    await page.check(`[data-fin-sk-count="${r.guid}"]`);
    await page.fill(`[data-fin-sk-stock="${r.guid}"]`, '2400');
  }
  ok(await page.isChecked(`[data-fin-sk-caps="${RA.guid}"]`), 'end caps at doors start ticked');
  await page.check(`[data-fin-wet="${RA.guid}"]`);
  ok(/^2000/.test(await page.inputValue(`[data-fin-wet-height="${RA.guid}"]`)) && /^120/.test(await page.inputValue(`[data-fin-wet-band="${RA.guid}"]`)), 'wet room starts at height 2000, band 120 (ours, labeled)');
  await shot('2-dialog');
  await save();
  // no bag figure while no yield is typed
  let S = await sched('finishmaterials');
  const num = (s) => Number(String(s).replace(/[^0-9.\-]/g, ''));
  const row = (item, room) => S.rows.find((r) => r[0] === item && r[1].startsWith(room.number));
  ok(!S.rows.some((r) => r[0] === 'Bags'), 'no bag yield typed: no bags row', S.rows.map((r) => r[0]));
  ok(row('Skirting inside corners', RB) && row('Skirting inside corners', RB)[7] === '5' && row('Skirting outside corners', RB)[7] === '1' && row('Skirting end caps', RB)[7] === '2', 'room B (an L): 5 inside corners, 1 outside corner, 2 end caps', S.rows.filter((r) => /Skirting/.test(r[0])));
  ok(row('Skirting inside corners', RA)[7] === '4' && row('Skirting outside corners', RA)[7] === '0' && row('Skirting end caps', RA)[7] === '2', 'room A: 4 inside, 0 outside, 2 end caps');
  const jb = row('Skirting joiners', RB);
  ok(jb && /Lengths of .*2400.*: \d+/.test(jb[8]) && Number(jb[7]) >= 1, 'joiners with the stock lengths to buy', jb);
  // wet room A: floor 12 m2 + (14 m - 0.9 m) x 2 m = 38.2 m2, liters 76.4 at coverage 1 and 2 coats; band 14 - 0.9 + 4 x 2 = 21.1 m
  const wp = row('Waterproofing', RA), wb = row('Waterproofing band', RA);
  ok(wp && Math.abs(num(wp[3]) - 38.2) < 0.01 && Math.abs(num(wp[5]) - 76.4) < 0.01 && wb && Math.abs(num(wb[4]) - 21100) < 1, 'wet room A: 38.2 m2, 76.4 liters, band 21100 mm', [wp, wb]);
  await shot('3-materials');

  console.log('== bags: type the yield, clear it');
  await open();
  await page.fill(`[data-fin-bagyield="${tid}"]`, '12.5');
  await save();
  S = await sched('finishmaterials');
  const bags = row('Bags', RA);
  ok(bags && bags[7] === '48' && Math.abs(num(bags[5]) - 600) < 0.01 && /0\.60/.test(bags[8]), 'screed 50 thick on 12 m2: 0.60 m3, 48 bags', bags);
  await open();
  await page.fill(`[data-fin-bagyield="${tid}"]`, '');
  await save();
  S = await sched('finishmaterials');
  ok(!S.rows.some((r) => r[0] === 'Bags'), 'clear the yield: no bags figure');
  await open();
  await page.fill(`[data-fin-bagyield="${tid}"]`, '12.5');
  await save();

  console.log('== lintels in the wall take-off');
  S = await sched('walltakeoff');
  const brick = S.rows.find((r) => r[0] === 'Brick pieces');
  const li = S.head.indexOf('Lintels'), ll = S.head.findIndex((h) => /^Lintel length/.test(h));
  // two doors 900 and one window 1000, bearing 150: 3 lintels of 1200, 1200 and 1300 = 3700
  ok(li > 0 && ll > 0 && brick && brick[li] === '3' && Math.abs(num(brick[ll]) - 3700) < 1, 'Lintels column: 3 lintels, 3700 mm in all', [S.head, brick]);
  ok(/bearing/.test(S.note), 'the note says how a lintel is counted');
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-msched-csv]');
  const f = await dl, p = path.join(fs.mkdtempSync('/tmp/mwpieces-'), 'w.csv'); await f.saveAs(p);
  ok(/Lintels/.test(fs.readFileSync(p, 'utf8')), 'the CSV carries the Lintels columns', f.suggestedFilename());
  S = await sched('finishmaterials');
  const dl2 = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-msched-csv]');
  const f2 = await dl2, p2 = path.join(fs.mkdtempSync('/tmp/mwpieces-'), 'm.csv'); await f2.saveAs(p2);
  const csv = fs.readFileSync(p2, 'utf8');
  ok(/Skirting inside corners/.test(csv) && /Bags/.test(csv) && /Waterproofing band/.test(csv), 'the materials CSV carries the new rows');

  console.log('== Best start');
  let T = await sched('finishtotals');
  const orderCol = T.head.indexOf('Tiles to order') >= 0 ? T.head.indexOf('Tiles to order') : 5;
  const before = Number(T.rows.find((r) => r[0] === 'Floor tile')[orderCol]);
  const lines0 = await lineCount();
  await open();
  await page.click(`[data-fin-best="${RA.guid}"]`);
  await page.waitForTimeout(600);
  const msg = await page.textContent(`[data-fin-best-msg="${RA.guid}"]`);
  const m = /^(.+): (\d+) tiles to order instead of (\d+)\.$/.exec(msg);
  ok(m && Number(m[2]) < Number(m[3]) && Number(m[3]) === before, 'the message names the start and the saving: ' + msg, [msg, before]);
  await page.click('[data-fin-cancel]'); await settled();
  T = await sched('finishtotals');
  ok(m && Number(T.rows.find((r) => r[0] === 'Floor tile')[orderCol]) === Number(m[2]), 'the schedule follows: ' + (m && m[2]) + ' tiles to order');
  const lines1 = await lineCount();
  ok(lines0 === 0 && lines1 > 20, 'the plan draws the tiles of the new start (' + lines0 + ' to ' + lines1 + ' lines)', [lines0, lines1]);
  await shot('4-best-start');
  await undo();
  T = await sched('finishtotals');
  ok(Number(T.rows.find((r) => r[0] === 'Floor tile')[orderCol]) === before && (await lineCount()) === 0, 'one Undo puts the corner start back');

  console.log('== offcuts on wall faces: the tick is on the tiled wall finish type');
  const wf = await page.evaluate(() => { const b = document.querySelector('[data-wall-finishes]'); if (b) b.click(); return !!b; });
  await page.waitForTimeout(500);
  if (wf && await page.locator('[data-wallfinishes] [data-wf-tab="types"]').count()) {
    await page.click('[data-wallfinishes] [data-wf-tab="types"]');
    await page.selectOption('[data-wallfinishes] [data-wf-tkind]', 'tile');
    ok(await page.locator('[data-wallfinishes] [data-wf-offcuts]').count() === 1, 'a tiled wall finish type has Use offcuts');
  } else ok(false, 'the Wall finishes panel did not open');
  const real = problems.filter((x) => !/429/.test(x));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  console.log(problems.slice(0, 6));
  await shot('stopped');
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
