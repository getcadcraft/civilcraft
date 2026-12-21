#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-match-copy.mjs — MW.244 in the real page, /lab, headless: Match properties (a wall to another wall, Undo, an unticked
 * height, a door skipped, a window drag) and Copy to levels (walls, doors and a column of level 1 to levels 2 to 4, one Undo; a door
 * alone onto a level with no wall there).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1040 --lab --timeout 600 -- tools/bimcraft-test/browser-match-copy.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { launch, labCookie } = await import('../gpu-remote/browser.mjs');   // MW.1040: runs on the workstation through tools/gpu-remote/run.sh --lab
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// the anonymous hardware report is throttled per network (30 an hour): after many runs from this machine it answers 429; not this test's
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };   // a Redo's rebuild starts a moment after the click
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); };

// Undo / Redo rebuild the model from bimcraft.js (not the plan's own queue): wait until the 3D view has the model back
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const setField = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); await settled(); };
const status = () => page.textContent('[data-status]');
const S = (f, a) => page.evaluate(f, a);
const data = () => S(() => { const d = window.bimcraftPlan.state.data; return { levels: d.levels.map((l) => ({ id: l.id, name: l.name, elevation: l.elevation })), walls: d.walls.map((w) => ({ id: w.id, storey: w.storey, a: w.a, b: w.b, typeKey: w.typeKey, h: w.height, fixed: w.fixedHeight, top: w.topLevel, just: w.justification, z: w.z })), openings: d.openings.map((o) => ({ id: o.id, storey: o.storey, kind: o.kind, offset: o.offset, width: o.width })) }; });
const opts = (sel) => page.$$eval(sel + ' option', (o) => o.map((x) => x.value));
const pick = async (x, y, mods) => { await page.click('[data-mtool="select"]'); await settled(); await planClick(x, y, mods); await settled(); };
const selectIds = async (list) => { await page.click('[data-mtool="select"]'); await settled(); await page.evaluate((ids) => { const api = window.bimcraftGrids.api; api.host.select(ids.map((id) => api.kb() + id)); }, list); await page.waitForTimeout(400); };
const drawWall = async (y, type, ref, top, h) => {
  await page.click('[data-mtool="wall"]'); await settled();
  await page.selectOption('[data-model-walltype]', type); await page.selectOption('[data-model-wallref]', ref); await page.selectOption('[data-model-walltop]', top);
  if (h) await setField('[data-model-wallh]', h);
  await planClick(0, y); await planClick(6000, y); await page.keyboard.press('Enter'); await settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
};
const wallNear = (D, y, st) => D.walls.find((w) => Math.abs(w.a[1] - y) < 300 && Math.abs(w.b[1] - y) < 300 && (st === undefined || w.storey === st));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'MatchCopy'); await page.fill('[data-new-levels]', '4'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="wall"]'); await settled();
  const wt = await opts('[data-model-walltype]');
  const A = wt[Math.min(2, wt.length - 1)], B = wt[0];
  await page.keyboard.press('Escape');
  await drawWall(0, A, 'inside', 'fixed', '2700');
  await drawWall(2500, B, 'center', 'level');
  await drawWall(5000, B, 'center', 'level');
  let D = await data();
  const L1 = D.levels[0].id;
  ok(D.walls.length === 3, 'three walls drawn on level 1', D.walls.length);

  console.log('== 1 Match properties: the second wall takes the first one\'s type, height and location line');
  await pick(3000, 0);
  await page.waitForSelector('[data-model-match-btn]', { timeout: 20000 });
  await shot('1a-picked');
  await page.click('[data-model-match-btn]'); await page.waitForTimeout(300);
  ok(await S(() => window.bimcraftPlan.state.tool) === 'matchprops' && await page.isVisible('[data-match-panel]'), 'the brush and the tick list are there');
  const ticks = await page.$$eval('[data-match-field]', (b) => b.map((x) => x.dataset.matchField + ':' + x.checked));
  ok(ticks.join() === 'type:true,height:true,location:true,base:true', 'wall ticks', ticks);
  ok(/matching/.test(await page.getAttribute('[data-plan-canvas]', 'class')), 'brush cursor on the plan');
  await planClick(3000, 2500); await settled();
  D = await data();
  let w = wallNear(D, 2500);
  ok(w && w.typeKey === A && Math.abs(w.h - 2700) < 1 && !w.top && w.just === 'interior' && Math.abs(w.a[1] - 2500) < 100, 'second wall: type, 2700, inside location line', w);
  ok(/1 element changed/.test(await status()), 'status says it', await status());
  await shot('1b-matched');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await S(() => window.bimcraftPlan.state.tool) === 'select' && !(await page.$('[data-match-panel]')), 'Esc ends it');
  await undo();
  D = await data(); w = wallNear(D, 2500);
  ok(w.typeKey === B && w.just === 'center' && !!w.top, 'one Undo puts it back', w);

  console.log('== 2 Height unticked (Shift+P)');
  await pick(3000, 0);
  await page.keyboard.press('Shift+P'); await page.waitForTimeout(300);
  ok(await S(() => window.bimcraftPlan.state.tool) === 'matchprops', 'Shift+P starts it');
  await page.uncheck('[data-match-field="height"]');
  await planClick(3000, 5000); await settled();
  D = await data(); w = wallNear(D, 5000);
  ok(w.typeKey === A && !!w.top && Math.abs(w.h - 3000) < 1, 'third wall: the type changed, the height did not', w);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await pick(3000, 0); await page.keyboard.press('Shift+P'); await page.waitForTimeout(300);
  ok(await page.isChecked('[data-match-field="height"]') === false, 'the tick is kept for the session');
  await page.check('[data-match-field="height"]');
  await page.keyboard.press('Escape');

  console.log('== 3 A door with a wall as the source');
  await page.click('[data-mtool="door"]'); await settled();
  await planClick(1500, 2500); await settled(); await planClick(4000, 0); await settled();
  await page.keyboard.press('Escape');
  D = await data();
  ok(D.openings.length === 2, 'two doors placed', D.openings);
  await pick(5600, 0); await page.keyboard.press('Shift+P'); await page.waitForTimeout(300);
  ok(await S(() => window.bimcraftPlan.state.tool) === 'matchprops', 'brush out');
  await planClick(1900, 2500); await page.waitForTimeout(400);
  ok(/1 skipped: another kind/.test(await status()), 'the door is skipped and counted', await status());
  const box = async (a, b) => { const p = await at(...a), q = await at(...b); await page.mouse.move(p[0], p[1]); await page.mouse.down(); await page.mouse.move(q[0], q[1], { steps: 6 }); await page.mouse.up(); await settled(); };
  await box([-600, 3300], [6600, 1800]);   // left to right round the second wall and its door
  D = await data(); w = wallNear(D, 2500);
  ok(w.typeKey === A && Math.abs(w.h - 2700) < 1, 'a window drag matches the wall inside it', w);
  ok(/1 element changed/.test(await status()) && /1 skipped/.test(await status()), 'and counts the door in it', await status());
  await page.keyboard.press('Escape'); await undo();
  ok(wallNear(await data(), 2500).typeKey === B, 'one Undo takes the window drag back');

  console.log('== 4 Copy to levels 2 to 4');
  if (!(await page.isVisible('[data-mtool="column"]'))) await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="column"]'); await settled();
  await planClick(7500, 1000); await settled(); await page.keyboard.press('Escape');
  const col = await S(() => window.bimcraftGrids.state.cols.map((c) => ({ id: c.id, at: c.at, storey: c.storey })));
  ok(col.length === 1, 'a column on level 1', col);
  D = await data();
  const picks = [...D.walls.map((x) => x.id), ...D.openings.map((x) => x.id), col[0].id];
  await selectIds(picks);
  await page.click('[data-edit-menu] > summary'); await page.click('[data-edit-menu] [data-act="copy-levels"]');
  await page.waitForSelector('[data-ctl-dialog]');
  ok(await page.isDisabled('[data-ctl-level="Level 1"]'), 'the source level is not offered');
  await page.click('[data-ctl-above]');
  const ticked = await page.$$eval('[data-ctl-dialog] input:checked', (b) => b.map((x) => x.dataset.ctlLevel));
  ok(ticked.sort().join() === 'Level 2,Level 3,Level 4', 'All above ticks 2 to 4', ticked);
  await shot('4a-dialog');
  await page.click('[data-ctl-ok]'); await page.waitForTimeout(500); await settled();
  D = await data();
  const ids = D.levels.map((l) => l.id);
  ok(ids.every((id) => D.walls.filter((x) => x.storey === id).length === 3 && D.openings.filter((x) => x.storey === id).length === 2), 'each level has three walls and two doors', ids.map((id) => D.walls.filter((x) => x.storey === id).length));
  const cols = await S(() => window.bimcraftGrids.api.ed() && window.bimcraftGrids.state.cols.map((c) => ({ storey: c.storey, at: c.at })));
  const zs = await S(async () => { const api = window.bimcraftGrids.api; return window.bimcraftPlan.state.data.levels.map((l) => api.storeyMatrix(l.id)?.[14]); });
  ok(zs.join() === '0,3000,6000,9000', 'the levels stand at their own heights', zs);
  const st = await status();
  ok(/Level 2: 3 walls, 2 doors and windows, 1 column/.test(st) && /Level 4: 3 walls/.test(st) && /keeps? (its|their) height/.test(st) && /Rooms, tags and dimensions are not copied/.test(st), 'the result line gives counts per level', st);
  for (const [name, id] of [['2', ids[1]], ['4', ids[3]]]) {
    await page.selectOption('[data-model-level]', String(id)); await settled(); await page.waitForTimeout(400);
    const sc = await S(() => ({ walls: window.bimcraftPlan.view.scene.walls.length, cut: window.bimcraftPlan.view.scene.cut.length }));
    ok(sc.walls >= 3, 'level ' + name + ' plan shows the copies', sc);
    await shot('4b-level' + name);
  }
  await page.selectOption('[data-model-level]', String(L1)); await settled();
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(900);
  await S(() => window.bimcraftGrids.api.host.viewer().view('iso')); await page.waitForTimeout(900);
  const high = await S(() => { const v = window.bimcraftGrids.api.host.viewer(); return v.allKeys().size; });
  await shot('4c-3d');
  console.log('     elements in 3D:', high);
  await undo();
  D = await data();
  ok(D.walls.length === 3 && D.openings.length === 2, 'one Undo removes every copy', { w: D.walls.length, o: D.openings.length });
  const high2 = await S(() => window.bimcraftGrids.api.host.viewer().allKeys().size);
  ok(high - high2 >= 18, 'the 3D view had the copies and no longer does', { high, high2 });
  await shot('4d-undone');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400);

  console.log('== 5 A door alone onto a level with no wall there');
  D = await data();
  await selectIds([D.openings[0].id]);
  await page.click('[data-edit-menu] > summary'); await page.click('[data-edit-menu] [data-act="copy-levels"]');
  await page.waitForSelector('[data-ctl-dialog]');
  await page.check('[data-ctl-level="Level 3"]');
  await page.click('[data-ctl-ok]'); await page.waitForTimeout(600); await settled();
  const s5 = await status();
  ok(/Skipped on Level 3: .*no wall at that place/.test(s5), 'skipped and named', s5);
  ok((await data()).openings.length === 2, 'nothing was added');

  console.log('== Right-click menu');
  await page.click('[data-mtool="select"]'); await settled();
  const [px, py] = await at(5600, 0);
  await page.mouse.click(px, py, { button: 'right' }); await page.waitForTimeout(400);
  const cmds = await page.$$eval('[data-bc-rclick] [role="menuitem"]', (b) => b.map((x) => x.dataset.cmd));
  ok(cmds.includes('edit.match-props') && cmds.includes('edit.copy-levels'), 'both are in the right-click menu', cmds);
  await shot('6-rclick');
  await page.keyboard.press('Escape');

  console.log('== Column and floor');
  const viaMenu = async (name) => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click('[data-res-tools] > summary'); await page.click(`[data-mtool="${name}"]`); await settled(); };
  const cols2 = () => S(() => window.bimcraftGrids.state.cols.map((c) => ({ id: c.id, shape: c.shape, width: c.width, at: c.at })));
  await viaMenu('column'); await page.selectOption('[data-col-shape]', 'round'); await setField('[data-col-width]', '500');
  await planClick(7500, 3500); await settled(); await page.keyboard.press('Escape');
  const c2 = (await cols2()).find((c) => c.shape === 'round');
  await selectIds([c2.id]); await page.keyboard.press('Shift+P'); await page.waitForTimeout(300);
  await planClick(7500, 1000); await settled();
  ok((await cols2()).every((c) => c.shape === 'round' && Math.abs(c.width - 500) < 1), 'a column takes shape and size', await cols2());
  await shot('7-panel');
  await page.keyboard.press('Escape');
  await page.click('[data-mtool="wall"]'); await settled();
  await page.selectOption('[data-model-wallref]', 'center'); await page.selectOption('[data-model-walltop]', 'level');
  for (const x of [0, 4000]) { for (const p of [[x, 6500], [x + 3000, 6500], [x + 3000, 9000], [x, 9000], [x, 6500]]) await planClick(p[0], p[1]); await page.keyboard.press('Enter'); await settled(); }
  await page.click('[data-mtool="floor"]'); await settled();
  const fk = await opts('[data-model-flkind]');
  await page.selectOption('[data-model-flkind]', fk[1]); await planClick(1500, 7700); await settled();
  await page.selectOption('[data-model-flkind]', fk[0]); await planClick(5500, 7700); await settled();
  await page.keyboard.press('Escape');
  const floors = () => S(() => window.bimcraftPlan.state.data.derived.floors.map((f) => ({ id: f.id, kind: f.kind, x: f.seed[0] })).sort((a, b) => a.x - b.x));
  let F = await floors();
  ok(F.length === 2 && F[0].kind !== F[1].kind, 'two floors of two kinds', F);
  await selectIds([F[0].id]); await page.keyboard.press('Shift+P'); await page.waitForTimeout(300);
  await planClick(5500, 7700); await settled();
  F = await floors();
  ok(F[0].kind === F[1].kind, 'clicking the other room gives its floor the type', { F, status: await status() });
  await page.keyboard.press('Escape');

  console.log('== 8 Pipe and duct runs go along (MW.1040)');
  await page.selectOption('[data-model-level]', String(L1)); await settled();
  // a fresh model of four levels: runs alone, then walls and runs together
  await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), A = window.bimcraftMep.api, lv = A.S.data.levels[0].guid;
    const cw = M.runDefaults('pipe', 'cw', '1/2');
    const put = (spec) => window.bimcraftMep.commit(M.placeRun({ storey: lv, ...spec }), { label: 'run', verb: 'drew' });
    put({ ...cw, points: [[0, 12000, 2400], [6000, 12000, 2400]], valves: [{ s: 3000, kind: 'ball' }] });
    put({ ...cw, points: [[1500, 15000, 2400], [1500, 12000, 2400]] });
    put({ ...cw, points: [[4500, 15000, 2400], [4500, 12000, 2400]] });
    put({ kind: 'duct', system: 'supply', shape: 'rect', w: 300, h: 200, points: [[0, 18000, 2700], [3000, 18000, 2700], [3000, 21000, 2700]] });
  });
  await settled(); await page.waitForTimeout(800); await settled();
  const mepRuns = () => S(() => window.bimcraftMep.state.runs.map((r) => ({ guid: r.guid, storey: r.storey, kind: r.kind, system: r.system, size: r.size, points: r.points, parts: r.parts.length, valves: r.valves.length })));
  let RS = await mepRuns();
  const L1id = (await data()).levels[0].id;
  const r1 = RS.filter((x) => x.storey === L1id);
  ok(r1.length === 4 && r1.every((x) => x.parts), 'four runs with parts on level 1', r1.length);
  const parts1 = r1.reduce((a, x) => a + x.parts, 0), valves1 = r1.reduce((a, x) => a + x.valves, 0);
  const sysBefore = await S(() => new Set(window.bimcraftMep.state.runs.map((r) => r.kind + ':' + r.system)).size);
  const pickRuns = (list) => S((guids) => { const A = window.bimcraftMep.api, k = A.kb(); A.host.select(window.bimcraftMep.state.runs.filter((r) => guids.includes(r.guid)).flatMap((r) => r.parts.map((p) => k + p))); }, list);
  await page.click('[data-mtool="select"]'); await settled();
  await pickRuns(r1.map((x) => x.guid)); await page.waitForTimeout(500);
  await shot('8a-picked');
  await page.click('[data-edit-menu] > summary'); await page.click('[data-edit-menu] [data-act="copy-levels"]');
  await page.waitForSelector('[data-ctl-dialog]');
  ok(await page.isVisible('[data-ctl-runs-note]'), 'the dialog notes what is not copied');
  ok(await page.isDisabled('[data-ctl-level="Level 1"]'), 'the runs\' own level is not offered');
  await page.click('[data-ctl-above]');
  await shot('8b-dialog');
  await page.click('[data-ctl-ok]'); await page.waitForTimeout(600); await settled(); await page.waitForTimeout(600); await settled();
  const st8 = await status();
  ok(/Level 2: 4 runs; Level 3: 4 runs; Level 4: 4 runs/.test(st8), 'the status line gives the runs per level', st8);
  RS = await mepRuns();
  const lv8 = (await data()).levels;
  for (const l of lv8.slice(1)) {
    const c = RS.filter((x) => x.storey === l.id);
    ok(c.length === 4 && c.reduce((a, x) => a + x.parts, 0) === parts1 && c.reduce((a, x) => a + x.valves, 0) === valves1, l.name + ': four runs, the same parts and valves as level 1', { n: c.length, parts: c.reduce((a, x) => a + x.parts, 0), parts1 });
    ok(c.every((x) => r1.some((o) => o.kind === x.kind && o.size === x.size && JSON.stringify(o.points) === JSON.stringify(x.points))), l.name + ': same points, same height above the level');
  }
  ok(await S(() => new Set(window.bimcraftMep.state.runs.map((r) => r.kind + ':' + r.system)).size) === sysBefore, 'the same systems, not new ones');
  await page.selectOption('[data-model-level]', String(lv8[1].id)); await settled(); await page.waitForTimeout(500);
  await shot('8c-level2');
  await page.selectOption('[data-model-level]', String(L1id)); await settled();
  await undo();
  RS = await mepRuns();
  ok(RS.length === 4 && RS.every((x) => x.storey === L1id), 'one Undo removes every copy', RS.length);
  await page.click('[data-act="redo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); await page.waitForTimeout(500); await settled();
  RS = await mepRuns();
  ok(RS.length === 16, 'Redo brings them back', RS.length);
  await undo();
  // walls and runs together, one step
  D = await data();
  const wallIds = D.walls.map((x) => x.id);
  await S(([guids, ids]) => { const A = window.bimcraftMep.api, k = A.kb(); A.host.select([...window.bimcraftMep.state.runs.filter((r) => guids.includes(r.guid)).flatMap((r) => r.parts.map((p) => k + p)), ...ids.map((id) => k + id)]); }, [r1.map((x) => x.guid), wallIds]);
  await page.waitForTimeout(400);
  await page.click('[data-edit-menu] > summary'); await page.click('[data-edit-menu] [data-act="copy-levels"]');
  await page.waitForSelector('[data-ctl-dialog]');
  await page.check('[data-ctl-level="Level 2"]');
  await page.click('[data-ctl-ok]'); await page.waitForTimeout(600); await settled(); await page.waitForTimeout(600); await settled();
  const st9 = await status();
  ok(/Level 2: \d+ walls.*4 runs/.test(st9), 'walls and runs in one step; the line counts both', st9);
  await shot('8d-both');
  await undo();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('error'); }
const real = problems.filter((p) => !(throttled.size && /429/.test(p)));
ok(!real.length, 'no console or page errors', real.slice(0, 6));
await browser.close();
console.log(`match-copy browser: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
