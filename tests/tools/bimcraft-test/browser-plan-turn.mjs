#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plan-turn.mjs — MW.246 turned plan views on the real /lab/bimcraft page, with the mouse.
 *   1 a building drawn at 30°: View settings › Square to a wall, pick the long wall: it runs level, the text reads upright,
 *     the other level's plan and the 3D view are unchanged
 *   2 a new wall with ortho (Shift) in the turned view runs parallel to the picked wall; the typed length is its real length
 *   3 true north 20°, North up: the north mark points up the screen
 *   4 a crop, the view on a sheet, the sheet's PDF: turned as on screen, cropped
 *   5 Duplicate: the copy is turned; As modeled puts it back; save, reload, open: kept
 *   node tools/bimcraft-test/browser-plan-turn.mjs [--shots <dir>]     run as root, one browser at a time
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab } from './bk-page.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-turn-'));
const L = await openLab({ tag: 'bimplanturn', units: 'mm', viewport: { width: 1600, height: 1100 } });
const { page, ok, tool, mouseClick, settled, shot, inPage, walls } = L;
const T0 = Date.now(), step = (s) => console.log('== ' + s + '  (' + ((Date.now() - T0) / 1000).toFixed(0) + ' s)');
const wait = (ms) => page.waitForTimeout(ms);
const status = () => page.textContent('[data-status]');
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const openGroups = () => inPage(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
const download = async (act) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), act()]); const p = path.join(TMP, dl.suggestedFilename().replace(/[^\w. -]/g, '_')); await dl.saveAs(p); return { name: dl.suggestedFilename(), path: p, bytes: fs.readFileSync(p) }; };
const done = async () => { await wait(900); await settled(); };
const scene = () => inPage(() => { const pv = window.bimcraftPlan.view, s = pv.scene; return { turn: pv.turn, st: s.turn, crop: s.crop || null, north: s.north || null, rooms: s.rooms.map((r) => r.label.join(' ')) }; });
/** The direction on screen of a plan segment, degrees counterclockwise, folded into (-90, 90]. */
const screenAngle = (a, b) => inPage(([a, b]) => { const pv = window.bimcraftPlan.view, p = pv.toScreen(a), q = pv.toScreen(b); let d = Math.atan2(p.y - q.y, q.x - p.x) * 180 / Math.PI; if (d > 90) d -= 180; if (d <= -90) d += 180; return d; }, [a, b]);
const planAngle = (w) => Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]) * 180 / Math.PI;
const openView = async (guid) => { await openGroups(); await click(`[data-pb-range="${guid}"]`); await page.waitForSelector('[data-pv-dialog]'); };
const fit = async () => { await click('[data-model-fit]').catch(() => {}); await wait(400); };
const rot = (x, y, a = 30) => { const r = a * Math.PI / 180; return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]; };
const type = async (s) => { await page.keyboard.type(s); await page.keyboard.press('Enter'); await done(); };

try {
  await L.newBuilding({ name: 'Turned wing', levels: 2, height: '3000 mm' });
  const levels = await inPage(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
  const g1 = await inPage(() => { const S = window.bimcraftPlan.state; return S.data.levels.find((l) => l.id === S.level).guid; });
  const g2 = levels.find((l) => l.guid !== g1).guid;
  await click('[data-model-layout="plan"]'); await wait(500);
  // the whole building in the middle of the plan's canvas
  await inPage(() => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / 20000, Math.min(r.height, innerHeight - r.top) / 17000); pv.cx = -1000; pv.cy = 7500; pv.userMoved = true; pv.render(); });

  step('the building, drawn at 30°');
  await tool('wall'); await wait(300);
  const corners = [[0, 0], rot(8000, 0), rot(8000, 6000), rot(0, 6000), [0, 0]];
  for (const p of corners) { await mouseClick(...p); await wait(350); await settled(); }
  await page.keyboard.press('Escape'); await tool('select'); await done();
  let W = await walls();
  const long = W.find((w) => Math.abs(w.len - 8000) < 120 || Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 7800);
  ok(W.length === 4 && long && Math.abs(((planAngle(long) % 180) + 180) % 180 - 30) < 0.8, 'four walls, the long ones at 30°', W.length + ' walls, ' + W.map((w) => planAngle(w).toFixed(2)).join(' '));
  const wallAngle = planAngle(long);
  await tool('dimPts'); await wait(250);
  for (const p of [rot(0, 0), rot(8000, 0), rot(4000, -1200)]) { await mouseClick(...p); await wait(250); }
  await done(); await page.keyboard.press('Escape'); await tool('select'); await done();
  const camera3d = () => inPage(() => { const v = document.querySelector('[data-canvas]').viewer; const c = v?.camera?.position || v?.cam; return JSON.stringify(c || null) + ':' + v.allKeys().size; });
  const cam0 = await camera3d();
  await shot('pt-01-drawn');

  step('1 Square to a wall');
  await openView(g1);
  await page.selectOption('[data-pv-turn]', 'wall');
  await shot('pt-02-dialog');
  await page.click('[data-pv-turn-pick]');
  await page.waitForFunction(() => window.bimcraftPlan.state.tool === 'turnline', null, { timeout: 30000 });
  await done();
  await mouseClick((long.a[0] + long.b[0]) / 2, (long.a[1] + long.b[1]) / 2);
  await done(); await wait(900);
  let s = await scene();
  const level = await screenAngle(long.a, long.b);
  ok(Math.abs(s.turn + 30) < 0.8 && Math.abs(level) < 0.01, 'the long wall runs level on screen', 'turn ' + s.turn + ', on screen ' + level + '°; ' + await status());
  ok(s.rooms.some((r) => /^Room 1 /.test(r)), 'the room is there with its name', s.rooms.join('|'));
  await shot('pt-03-squared');
  await click(`[data-pb-plan="${g2}"]`); await done();
  ok((await scene()).turn === 0, 'the other level\'s plan is as modeled');
  await click(`[data-pb-plan="${g1}"]`); await done();
  ok(Math.abs((await scene()).turn - s.turn) < 1e-9, 'back on the turned plan, still turned');
  ok((await camera3d()) === cam0, 'the 3D view is unchanged', cam0);
  const W1 = await walls();
  ok(JSON.stringify(W1.map((w) => [w.a, w.b])) === JSON.stringify(W.map((w) => [w.a, w.b])), 'no wall moved');

  step('2 a wall with ortho in the turned view');
  await fit();
  await tool('wall'); await wait(300);
  const start = rot(2000, 2000), aim = rot(5000, 2500);
  await mouseClick(...start); await wait(300); await settled();
  await page.keyboard.down('Shift');
  const [px, py] = await L.at(...aim); await page.mouse.move(px, py, { steps: 4 }); await wait(200);
  await page.keyboard.up('Shift');
  await page.keyboard.down('Shift'); await page.mouse.move(px + 1, py, { steps: 2 }); await page.keyboard.up('Shift');
  await page.keyboard.type('2000');
  await shot('pt-04-ortho');
  await page.keyboard.press('Enter'); await done();
  await page.keyboard.press('Escape'); await tool('select'); await done();
  W = await walls();
  const added = W.filter((w) => !W1.some((o) => o.guid === w.guid));
  const len = added[0] ? Math.hypot(added[0].b[0] - added[0].a[0], added[0].b[1] - added[0].a[1]) : 0;
  ok(added.length === 1 && Math.abs(planAngle(added[0]) - wallAngle) < 0.05, 'the new wall is parallel to the picked wall', added.length + ' new, ' + (added[0] ? planAngle(added[0]).toFixed(3) : '') + ' vs ' + wallAngle.toFixed(3));
  ok(Math.abs(len - 2000) < 0.6, 'typed 2000: the wall is 2000 long', String(len));
  await click('[data-undo]'); await done();

  step('by hand in the turned view: drag a wall, a dimension, a text');
  await fit();
  const before = await walls();
  const top = before.find((w) => Math.abs(w.a[1] * Math.cos(Math.PI / 6) - w.a[0] * 0.5 - 6000) < 50 && Math.abs(w.b[1] * Math.cos(Math.PI / 6) - w.b[0] * 0.5 - 6000) < 50);
  const off = (w) => (-(w.a[0] + w.b[0]) * 0.5 + (w.a[1] + w.b[1]) * Math.cos(Math.PI / 6)) / 2;   // distance from the picked wall's line
  await mouseClick(...rot(4000, 6000)); await done();
  const [fx, fy] = await L.at(...rot(4000, 6000)), [tx, ty] = await L.at(...rot(4000, 7000));
  ok(Math.abs(tx - fx) < 0.5 && ty < fy, 'the drag goes straight up the screen', JSON.stringify([tx - fx, ty - fy]));
  await page.mouse.move(fx, fy); await page.mouse.down(); await page.mouse.move(tx, ty, { steps: 8 }); await page.mouse.up(); await done();
  const moved = (await walls()).find((w) => w.guid === top?.guid);
  ok(top && moved && Math.abs(off(moved) - 7000) < 110, 'the far wall dragged up the page is 1000 further from the picked one', (moved ? off(moved).toFixed(1) : 'none') + ' ' + await status());
  await shot('pt-10-dragged');
  await click('[data-undo]'); await done();
  await page.keyboard.press('Escape'); await tool('noteText'); await wait(250); await mouseClick(...rot(2000, 1500));
  await page.waitForSelector('[data-anno-text]'); await page.fill('[data-anno-text]', 'WING NOTE'); await page.click('[data-anno-text-ok]'); await done();
  await tool('dimPts'); await wait(250);
  for (const p of [rot(0, 0), rot(0, 6000), rot(-2200, 3000)]) { await mouseClick(...p); await wait(250); }
  await done(); await page.keyboard.press('Escape'); await tool('select'); await done();
  const texts = await inPage(() => { const s = window.bimcraftPlan.view.scene, T = s.turn * Math.PI / 180; return (s.annos || []).flatMap((a) => (a.prims || [a]).filter((x) => x.s != null || typeof x.text === 'string').map((x) => ({ s: String(x.s ?? x.text), page: Math.atan2(Math.sin((x.rot || 0) + T), Math.cos((x.rot || 0) + T)) * 180 / Math.PI }))); });
  ok(texts.some((x) => x.s === 'WING NOTE') && texts.every((x) => x.page > -90.01 && x.page <= 90.01), 'a text and a dimension placed by hand read from the bottom or the right', JSON.stringify(texts));
  await shot('pt-11-byhand');
  await click('[data-undo]'); await done(); await click('[data-undo]'); await done();

  await tool('drect'); await wait(250);
  for (const p of [rot(1000, 1000), rot(3000, 2000)]) { await mouseClick(...p); await wait(300); }
  await done(); await page.keyboard.press('Escape'); await tool('select'); await done();
  const rl = await inPage(() => (window.bimcraftPlan.view.scene.drafting || []).flatMap((d) => d.lines || []));
  const angles = []; for (const l of rl) for (let i = 0; i + 1 < l.length; i++) angles.push(Math.abs((await screenAngle(l[i], l[i + 1]))));
  ok(angles.length >= 3 && angles.every((a) => a < 0.01 || Math.abs(a - 90) < 0.01), 'a rectangle drawn by hand is square with the page', angles.map((a) => a.toFixed(2)).join(' '));
  await click('[data-undo]'); await done();

  step('3 true north 20°, North up');
  await openView(g1);
  await page.selectOption('[data-pv-turn]', 'north');
  await shot('pt-05-north-unset');
  await page.fill('[data-pv-turn-truenorth]', '20');
  await page.click('[data-pv-ok]'); await done(); await wait(600);
  s = await scene();
  const nv = s.north && await inPage((n) => { const pv = window.bimcraftPlan.view, a = pv.toScreen([0, 0]), b = pv.toScreen([n[0] * 1000, n[1] * 1000]); return [b.x - a.x, b.y - a.y]; }, s.north);
  ok(Math.abs(Math.abs(s.turn) - 20) < 1e-6 && nv && Math.abs(nv[0]) < 1e-6 && nv[1] < 0, 'North up: real north points up the screen', JSON.stringify([s.turn, s.north, nv]) + ' ' + await status());
  await shot('pt-06-northup');
  await click('[data-undo]'); await done();
  ok(Math.abs((await scene()).turn + 30) < 0.8, 'one Undo: squared to the wall again, true north as before', String((await scene()).turn));

  step('4 a crop, a sheet and its PDF');
  await fit();
  await openView(g1);
  await click('[data-pv-cropdraw]');
  await page.waitForFunction(() => window.bimcraftPlan.state.tool === 'crop', null, { timeout: 30000 });
  await done();
  // corners given on the page: a box round the left two thirds of the squared building
  await mouseClick(...rot(-1000, -2000)); await wait(300);
  await mouseClick(...rot(6000, 7000)); await done(); await wait(600);
  s = await scene();
  const crop = s.crop;
  ok(crop && Math.abs(crop[2] - crop[0] - 7000) < 150 && Math.abs(crop[3] - crop[1] - 9000) < 150, 'the crop is a box square with the page', JSON.stringify(crop) + ' ' + await status());
  await fit(); await shot('pt-07-cropped');
  await openGroups();
  await click('[data-pb-newsheet]');
  await page.waitForSelector('[data-sh-dialog]');
  await click(`[data-sh-add="plan:${g1}"]`); await wait(1200);
  await shot('pt-08-sheet');
  const pdf = await download(() => page.click('[data-sh-pdf]'));
  ok(pdf.bytes.toString('latin1').startsWith('%PDF'), 'the sheet\'s PDF', pdf.name + ' ' + pdf.bytes.length);
  if (process.argv.includes('--shots')) fs.copyFileSync(pdf.path, path.join(process.argv[process.argv.indexOf('--shots') + 1], 'pt-sheet.pdf'));
  if (await page.$('[data-sh-save]')) await click('[data-sh-save]');
  await done();

  step('5 Duplicate, As modeled, save and reload');
  await openGroups();
  await click(`[data-pb-dup="plan:${g1}"]`);
  await page.waitForSelector('[data-dup-dialog]');
  await click('[data-dup-mode="own"]');
  await page.fill('[data-dup-name]', 'Wing copy');
  await page.click('[data-dup-ok]'); await done();
  await openGroups();
  const copyId = await inPage(() => document.querySelector('[data-pb-copy]')?.getAttribute('data-pb-copy'));
  await click(`[data-pb-copy="${copyId}"]`); await done();
  ok(Math.abs((await scene()).turn + 30) < 0.8, 'the copy is turned too', String((await scene()).turn));
  await openGroups(); await click(`[data-pb-cpedit="${copyId}"]`);
  await page.waitForSelector('[data-cp-dialog]');
  await click('[data-cp-range]').catch(async () => { await page.click('[data-cp-dialog] button[value="range"]'); });
  await page.waitForSelector('[data-pv-dialog]');
  await page.selectOption('[data-pv-turn]', '');
  await page.click('[data-pv-ok]'); await done(); await wait(600);
  ok((await scene()).turn === 0, 'As modeled puts the copy back', String((await scene()).turn));
  await click(`[data-pb-plan="${g1}"]`); await done();
  if (await inPage(() => !!window.bimcraftPlan.state.callout)) { await openGroups(); await click(`[data-pb-plan="${g1}"]`); await done(); }
  const kept = (await scene()).turn;
  ok(Math.abs(kept + 30) < 0.8, 'the plan itself stays turned', String(kept));
  const saved = await download(() => click('[data-save]'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', saved.path);
  await L.waitStatus(/^Opened /, 120000);
  if (!(await inPage(() => !!window.bimcraftPlan?.state?.on))) await click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
  await done(); await openGroups();
  await click(`[data-pb-plan="${g1}"]`); await done(); await wait(900);
  ok(Math.abs((await scene()).turn - kept) < 1e-6, 'saved and opened again: the turn is kept', String((await scene()).turn));
  await shot('pt-09-reopened');
} catch (e) { ok(false, 'ran to the end', e.stack || e); await shot('pt-error'); }
L.problems.splice(0, L.problems.length, ...L.problems.filter((p) => !/status of 429 .*\/api\/v1\/hardware/.test(p)));   // the test machine's own throttle
const code = L.done();
await L.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log('took ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s');
process.exit(code);
