#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cutters.mjs — the Cutting solid (MW.375) in the lab, real clicks: place a box, sleeves and a cylinder, drag grips,
 * Properties, show / hide, delete and undo, plan and elevation drawings, a mass in its three modes, schedule, save and reopen.
 *   tools/gpu-remote/run.sh --session mw375 --lab -- tools/bimcraft-test/browser-cutters.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = 'tmp/mw375';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const rel = (a, b, e = 0.015) => Math.abs(a - b) <= e * Math.abs(b);
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1700, height: 1300 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (x) => { if (x.status() >= 400) problems.push(x.status() + ' ' + x.url().replace(BASE, '').split('?')[0]); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(400); await quiet(); };
const screenOf = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await screenOf(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled(); };
const drag = async (a, b) => { const [x0, y0] = await screenOf(...a), [x1, y1] = await screenOf(...b); await page.mouse.move(x0, y0, { steps: 2 }); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 8 }); await page.mouse.up(); await settled(); };
/** Zoom the plan about a point (px per mm), so a click lands on what it means. */
const look = async (x, y, scale = 0.11) => { await page.evaluate(([x, y, s]) => { const pv = window.bimcraftPlan.view; pv.scale = s; pv.cx = x; pv.cy = y; pv.userMoved = true; pv.render(); }, [x, y, scale]); await page.waitForTimeout(200); };
const tool = async (name) => { await page.evaluate((n) => document.querySelector('[data-mtool="' + n + '"]').click(), name); await page.waitForTimeout(200); };
const field = async (sel, value) => { await page.fill(sel, value); await page.press(sel, 'Enter'); await settled(); };
/** Cutters, element volumes (m³, the engine's mesh) and what is drawn. */
const read = () => page.evaluate(async () => {
  const CM = await import('/assets/apps/bimcraft/dev/cutters-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
  const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), pv = window.bimcraftPlan.view;
  const vol = {};
  for (const e of CM.candidatesOf(w)) vol[e.kind] = (vol[e.kind] || 0) + CM.volumeOf(w, e.id);
  const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const v = window.bimcraftPicture.ext.host.viewer();
  return { vol, list: CM.readCutters(w).map((c) => ({ ...c })), wallArea: (pv.scene.walls || []).reduce((s, x) => s + (x.pieces || []).reduce((t, p) => t + area(p), 0), 0) / 1e6,
    ghosts: (pv.scene.symbols || []).filter((s) => s.ghost).length, overlay: ['cutters', 'cutters-picked'].filter((n) => v.overlays?.has(n)).length, selected: [...(v.selection || [])] };
});
const commit = (src) => page.evaluate(async (src) => {
  const M = {};
  for (const [k, f] of [['OPS', 'model-ops'], ['MW', 'model-walls'], ['MF', 'model-floors'], ['RP', 'res-roofplane'], ['MO', 'mass-options']]) M[k] = await import('/assets/apps/bimcraft/dev/' + f + '.js');
  const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
  A.commit(new Function('M', 'lv', 'return ' + src)(M, lv), { label: 'Test', verb: 'Drew' });
}, src);
const clickCutter = async (guid) => { const p = await page.evaluate(async (guid) => {
  const CM = await import('/assets/apps/bimcraft/dev/cutters-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
  const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), c = CM.readCutters(w).find((x) => x.guid === guid);
  return { key: window.bimcraftPicture.ext.kb() + c.id };
}, guid); await page.evaluate((k) => { const A = window.bimcraftPicture.ext; A.host.select([k]); A.renderProps(); A.drawOverlay(); }, p.key); await page.waitForTimeout(300); return p.key; };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.cutters.hide'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  console.log(await machine(page));
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Cutters'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(800);
  // the building under test: a 200 mm wall 8 m long, a floor under it, a flat roof on it
  await commit(`M.OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [8000, 0] }], typeKey: M.MW.typeAt('int-2x4', 200), height: 3000 })`); await settled();
  await commit(`M.MF.placeDrawnFloor({ storey: lv[0].guid, points: [[-200, -3000], [8200, -3000], [8200, 3000], [-200, 3000]], kind: 'concrete', thickness: 200 })`); await settled();
  await commit(`M.RP.placeRoofPlane({ level: lv[0].guid, points: [[-200, -3000], [8200, -3000], [8200, 3000], [-200, 3000]], pitch: 0, base: 3000, thickness: 150 })`); await settled();
  await look(1500, 0, 0.09); await settled();
  const R0 = await read();
  ok(rel(R0.vol.wall, 4.8) && R0.vol.drawnfloor > 9 && R0.vol.roof > 7, 'wall 4.8 m³, a floor and a roof', R0.vol);

  console.log('== 1. a box 600 × 300 × 400, half into the wall at 1 m');
  await tool('cutter');
  ok(await page.isVisible('[data-mopts="cutter"]'), 'the options row shows');
  ok(await page.inputValue('[data-cutter-width]') === '600 mm' || /600/.test(await page.inputValue('[data-cutter-width]')), 'sizes typed: 600 / 300 / 400');
  await planClick(2000, -90);
  let r = await read();
  const g1 = r.list[0]?.guid;
  ok(r.list.length === 1 && rel(R0.vol.wall - r.vol.wall, 0.6 * 0.4 * 0.15), 'a recess, not a through hole: 0.036 m³ (' + (R0.vol.wall - r.vol.wall).toFixed(5) + ')', r.list);
  ok(rel(R0.wallArea - r.wallArea, 0.6 * 0.15, 0.03), 'the plan shows the recess: 0.09 m² less wall (' + (R0.wallArea - r.wallArea).toFixed(4) + ')');
  ok(r.ghosts === 1 && r.overlay >= 1, 'the ghost: dashed in plan, see-through in 3D', [r.ghosts, r.overlay]);
  await shot('1-recess');

  console.log('== 2. drag it along the wall, turn it 30°');
  await tool('select');
  await planClick(2000, -230);
  r = await read();
  ok(await page.isVisible('[data-mp-cwidth]'), 'a click on the ghost picks it: Properties show its sizes');
  await drag([2000, -100], [3000, -100]);
  r = await read();
  ok(rel(r.list[0].origin[0], 3000, 0.02) && rel(R0.vol.wall - r.vol.wall, 0.036), 'the recess follows (x ' + Math.round(r.list[0].origin[0]) + ')', r.list[0].origin);
  await field('[data-mp-cturn]', '30');
  r = await read();
  ok(rel(r.list[0].angles[2], 30) && Math.abs((R0.vol.wall - r.vol.wall) - 0.036) > 0.001 && R0.vol.wall - r.vol.wall > 0.02, 'turned 30°: the cut is tilted (' + (R0.vol.wall - r.vol.wall).toFixed(5) + ')');
  ok(/takes out 0\.0\d+ m³/.test(await page.textContent('[data-mp-ccut]')), 'Properties state the volume it takes out of the wall', await page.textContent('[data-mp-ccut]'));
  await field('[data-mp-ctiltx]', '15');
  r = await read();
  ok(rel(r.list[0].angles[0], 15), 'tilted 15° about X');
  await field('[data-mp-ctiltx]', '0'); await field('[data-mp-cturn]', '0');
  await shot('2-moved');

  console.log('== sleeves: 150 round through the wall, 400 × 300 through the floor');
  await tool('cutter');
  await page.selectOption('[data-cutter-preset]', 'round');
  await page.fill('[data-cutter-diameter]', '150'); await page.press('[data-cutter-diameter]', 'Tab');
  r = await read(); const before = r;
  await planClick(5000, 0);
  r = await read();
  const g2 = r.list.find((c) => c.shape === 'cylinder')?.guid;
  ok(!!g2 && rel(before.vol.wall - r.vol.wall, Math.PI * 0.075 ** 2 * 0.2), 'round sleeve: π × 0.075² × 0.2 = 0.003534 m³ through (' + (before.vol.wall - r.vol.wall).toFixed(6) + ')', r.list);
  ok(before.wallArea - r.wallArea < 0.001, 'at 1 m base the plan cut (1.2 m) passes above the sleeve: wall whole in plan', before.wallArea - r.wallArea);
  await tool('select'); await clickCutter(g2);
  ok(/Axis height/.test(await page.evaluate(() => (document.querySelector('[data-mp-cz]')?.closest('dl') || document.body).innerText)), 'a lying sleeve reads "Axis height"');
  await field('[data-mp-cz]', '1200');
  r = await read();
  ok(rel(before.wallArea - r.wallArea, 0.15 * 0.2, 0.06), 'raised to the plan cut: the hole shows in plan (' + (before.wallArea - r.wallArea).toFixed(4) + ' m²)');
  const c2 = r.list.find((c) => c.guid === g2);
  await drag([5000, 0], [5500, 0]);
  r = await read();
  ok(rel(r.list.find((c) => c.guid === g2).origin[0] - c2.origin[0], 500, 0.05), 'grip dragged 500 mm along the wall: the hole follows', r.list.find((c) => c.guid === g2).origin);
  await clickCutter(g2);
  await field('[data-mp-cdiameter]', '200');
  r = await read();
  ok(rel(before.vol.wall - r.vol.wall, Math.PI * 0.1 ** 2 * 0.2), 'diameter 200: the hole grows to 0.006283 m³ (' + (before.vol.wall - r.vol.wall).toFixed(6) + ')');
  await shot('3-sleeve');
  await tool('cutter');
  await page.selectOption('[data-cutter-preset]', 'rect');
  const b2 = await read();
  await planClick(2000, 1500);
  r = await read();
  const g3 = r.list.find((c) => c.guid !== g1 && c.guid !== g2)?.guid;
  ok(!!g3 && rel(b2.vol.drawnfloor - r.vol.drawnfloor, 0.4 * 0.3 * 0.2), 'rectangular sleeve 400 × 300 through the floor: 0.024 m³ (' + (b2.vol.drawnfloor - r.vol.drawnfloor).toFixed(5) + ')', r.list);
  const edges = await page.evaluate(() => (window.bimcraftPlan.view.scene.symbols || []).filter((x) => x.cutEdge).map((x) => x.lines.length));
  ok(edges.length === 1 && edges[0] === 4, 'the floor plan draws the edge of the hole (4 lines)', edges);
  await shot('4-floor');

  console.log('== 3. a cylinder through floor and wall together; hide the ghosts');
  await tool('cutter');
  await page.selectOption('[data-cutter-preset]', 'free'); await page.selectOption('[data-cutter-shape]', 'cylinder');
  await page.fill('[data-cutter-diameter]', '400'); await page.press('[data-cutter-diameter]', 'Tab');
  await page.fill('[data-cutter-length]', '1000'); await page.press('[data-cutter-length]', 'Tab');
  await page.fill('[data-cutter-base]', '-500'); await page.press('[data-cutter-base]', 'Tab');
  const b3 = await read();
  await planClick(6800, 280);
  r = await read();
  const c4 = r.list.find((c) => c.diameter === 400);
  ok(!!c4 && c4.openings.length === 2 && b3.vol.drawnfloor - r.vol.drawnfloor > 0.02 && b3.vol.wall - r.vol.wall > 0.001, 'floor and wall both cut', c4);
  await shot('5-cylinder');
  const shown = await read();
  await page.click('[data-cutter-show]'); await page.waitForTimeout(400);
  r = await read();
  ok(r.ghosts === 0 && r.overlay === 0 && rel(r.vol.wall, shown.vol.wall, 1e-6) && rel(r.wallArea, shown.wallArea, 1e-6), 'hidden: no ghost in plan or 3D, the cuts stay', [r.ghosts, r.overlay]);
  await shot('6-hidden');
  await page.click('[data-cutter-show]'); await page.waitForTimeout(400);
  r = await read();
  ok(r.ghosts === 4 && r.overlay >= 1, 'shown again', [r.ghosts, r.overlay]);

  console.log('== elevation and section');
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south')); await page.waitForTimeout(1200);
  ok(await page.locator('[data-ev-cutter]').count() >= 4, 'the elevation draws the dashed outlines', await page.locator('[data-ev-cutter]').count());
  await shot('7-elevation');
  await page.evaluate(() => window.bimcraftElevEdit.open(null)).catch(() => {});
  await page.keyboard.press('Escape');
  const sec = await page.evaluate(async () => {
    const WS = await import('/assets/apps/bimcraft/dev/wall-section-graphics.js'), CS = await import('/assets/apps/bimcraft/dev/cutters-shape.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), D = WS.sectionModel(w, window.bimcraftPicture.ext.S.data.levels[0].id, 0);
    const wall = D.walls[0], dir = [-1, 0], cut = { o: [3000, 0] };
    const area = (l) => Math.abs(l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2e6;
    const run = (cutters) => { const v = CS.cutSectionFaces(WS.wallSectionGraphics({ cuts: [{ key: wall.id, loops: [] }], bounds: null }, D.walls, [], [], { dir, cut }), cutters, cut, dir); return v.cuts.filter((c) => c.key === wall.id).flatMap((c) => c.loops).reduce((s, l) => s + area(l), 0); };
    return { whole: run(new Map()), cut: run(D.cutters) };
  });
  ok(rel(sec.whole, 0.6) && rel(sec.whole - sec.cut, 0.15 * 0.4, 0.03), 'a section through the recess loses 0.15 × 0.4 = 0.06 m² (' + (sec.whole - sec.cut).toFixed(4) + ')', sec);

  console.log('== 5. delete the first, undo');
  await tool('select'); await clickCutter(g1);
  const b5 = await read();
  await page.keyboard.press('Delete'); await settled();
  r = await read();
  ok(r.list.length === 3 && rel(r.vol.wall - b5.vol.wall, 0.036), 'delete: the wall heals', [r.list.length, r.vol.wall - b5.vol.wall]);
  await page.keyboard.press('Control+z'); await settled();
  r = await read();
  ok(r.list.length === 4 && rel(r.vol.wall, b5.vol.wall, 1e-4), 'undo brings it back', r.list.length);

  console.log('== schedule');
  const sch = await page.evaluate(async () => {
    const sel = document.querySelector('[data-msched-kind]'), dlg = sel?.closest('[hidden]');
    if (sel) { sel.value = 'walls'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    const s = window.bimcraftPicture.ext.schedules().walls;
    void dlg;
    return { head: s.head, rows: s.rows, total: s.total };
  });
  const R = await read(), shownCut = parseFloat(String(sch.total[sch.head.indexOf('Cut by cutting solids')]));
  ok(sch.head.includes('Net volume') && rel(shownCut, R0.vol.wall - R.vol.wall, 0.01), 'the walls schedule: cut ' + shownCut + ' m³ = what the mesh lost (' + (R0.vol.wall - R.vol.wall).toFixed(4) + ')', sch);

  console.log('== 4. a mass: Keep inside, then Add');
  await commit(`M.MO.addMassOption({ name: 'M', pts: [[12000, 0], [22000, 0], [22000, 10000], [12000, 10000]], floors: 2, floorHeight: 3000 })`); await settled();
  await look(10000, 0, 0.045); await settled();
  await tool('cutter');
  await page.selectOption('[data-cutter-preset]', 'free'); await page.selectOption('[data-cutter-shape]', 'box');
  for (const [a, v] of [['width', '4000'], ['depth', '4000'], ['height', '8000'], ['base', '-1000']]) { await page.fill('[data-cutter-' + a + ']', v); await page.press('[data-cutter-' + a + ']', 'Tab'); }
  await planClick(12000, 0);
  r = await read();
  const gm = r.list.find((c) => c.width === 4000)?.guid;
  ok(rel(r.vol.mass, 576, 0.002), 'Cut (default): 600 − 24 = 576 m³ (' + r.vol.mass + ')');
  await tool('select'); await clickCutter(gm);
  await page.selectOption('[data-mp-cmode]', 'keep'); await settled();
  r = await read();
  ok(rel(r.vol.mass, 24, 0.002), 'Keep inside: 24 m³ (' + r.vol.mass + ')');
  await shot('8-keep');
  await clickCutter(gm);
  await page.selectOption('[data-mp-cmode]', 'add'); await settled();
  r = await read();
  ok(rel(r.vol.mass, 704, 0.002), 'Add: 704 m³ (' + r.vol.mass + ')');
  await shot('9-add');

  console.log('== save, reopen');
  const was = await read();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join(SHOTS, 'cutters.ifc');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  ok(/IFCOPENINGELEMENT/.test(text) && /IFCRELVOIDSELEMENT/.test(text) && /IFCBOOLEANRESULT\(\.UNION\./.test(text) && /CadCraft_Cutter/.test(text), 'the IFC holds opening elements, void relations, the mass union and our property set');
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => window.bimcraftPicture?.ext?.ed(), null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  r = await read();
  ok(r.list.length === was.list.length && ['wall', 'drawnfloor', 'roof', 'mass'].every((k) => rel(r.vol[k], was.vol[k], 1e-3)), 'reopened: the same solids, the same cuts', [r.list.length, r.vol, was.vol]);
  ok(r.ghosts >= 1, 'and the ghosts', r.ghosts);
  await shot('10-reopened');
} catch (e) { fail++; console.log('  FAIL script: ' + (e.stack || e.message)); await shot('error').catch(() => {}); }
console.log('problems: ' + (problems.length ? '\n' + [...new Set(problems)].slice(0, 20).join('\n') : 'none'));
console.log(pass + ' ok, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);
