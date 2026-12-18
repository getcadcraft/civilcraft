#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-panel-space.mjs — the space around an electrical panel (elec-panel-space.js) in the real page, /lab/bimcraft.
 * The panel is put on the wall with a real click; the things around it are made with the app's own operations; findings, fields and
 * settings are read and typed in the page's own panes; the file is saved and opened again.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1000 --lab -- tools/bimcraft-test/browser-panel-space.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1000');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const issues = [];
const browser = await launch({ webgl: true });
let page;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const settled = async () => { await quiet(); await page.waitForTimeout(300); await quiet(); };
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });

/** Run one of the app's own operations: body is the source of a function (M, A, level) → op. */
async function commit(body, label = 'test') {
  await page.evaluate(async ([src, label]) => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /bimcraft\/dev\/res-ui\.js/.test(n));
    const dir = url.slice(0, url.lastIndexOf('/') + 1);
    const load = (f) => import(dir + f);
    const M = { EL: await load('res-elec.js'), COL: await load('model-columns.js'), MEP: await load('mep-model.js'), FL: await load('model-floors.js'), WT: await load('wall-tools.js'), D: await load('walls/draw.js'), MW: await load('model-walls.js'), W: await load('model-write.js'), C: await load('elec-circuits.js') };
    const A = window.bimcraftRes.api;
    const op = (0, eval)('(' + src + ')')(M, A, A.level().guid);
    await A.commit(op, { label, verb: 'test' });
  }, [body, label]);
  await settled();
}
const undo = async () => { await page.keyboard.press('Control+z'); await settled(); };
const state = () => page.evaluate(() => ({ spaces: window.bimcraftRes.state.spaces, devs: window.bimcraftRes.state.devs.map((d) => ({ id: d.id, guid: d.guid, tag: d.tag, kind: d.kind, height: d.height, workDepth: d.workDepth, spaceOff: d.spaceOff, at: d.at })) }));
/** The findings as the Circuits tab lists them, read fresh. */
async function listed() {
  await page.click('[data-rtab="calc"]');
  await page.click('[data-mepc-tab="circuits"]');
  await page.evaluate(() => window.bimcraftMepCalc.redraw());
  await page.waitForSelector('[data-elc]');
  return page.$$eval('[data-elc-space]', (l) => l.map((x) => ({ code: x.getAttribute('data-elc-space'), text: x.textContent.replace(/^\S+\s/u, '') })));
}
const span = (poly, dir) => { const v = poly.map((p) => p[0] * dir[0] + p[1] * dir[1]); return Math.max(...v) - Math.min(...v); };
const depthOf = (s) => span(s.work.poly, s.face.n);

async function fresh(units = 'mm', ctx) {
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate((u) => localStorage.setItem('bimcraft.model.units', u), units);
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Panel'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
}
const room = () => commit("(M, A, L) => M.WT.drawPath({ storey: L, path: M.D.rectangle([0, 0], [4000, 3000]), typeKey: 'int-2x4', reference: 'center', height: 2700 })", 'room');
const panelAt = (x, kind = 'board') => commit(`(M, A, L) => { const w = A.wallsHere().map((q) => ({ guid: q.guid, a: q.a, b: q.b, t: q.t })); return M.EL.placeDevice({ level: L, kind: '${kind}', units: 'mm', ...M.EL.wallSpot(w, [${x}, 200], 600) }); }`, 'panel');
const column = (x, y) => commit(`(M, A, L) => M.COL.placeColumns({ storey: L, points: [[${x}, ${y}]], width: 300, depth: 300, height: 2700 })`, 'column');
const pipe = (x0, x1, z) => commit(`(M, A, L) => M.MEP.placeRun({ storey: L, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[${x0}, 107, ${z}], [${x1}, 107, ${z}]] })`, 'pipe');
const select = async (guid) => { await page.evaluate((g) => { const A = window.bimcraftRes.api, d = window.bimcraftRes.state.devs.find((x) => x.guid === g); A.host.select([A.kb() + d.id]); }, guid); await page.click('[data-rtab="props"]'); await page.waitForSelector('[data-mp-elbottom]'); };
const type = async (sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'change'); await settled(); };
const notNow = () => page.locator('button:has-text("Not now")').first().click({ timeout: 800 }).catch(() => {});   // the shell's own hint can lie over the pane
const openSettings = async () => { await listed(); await notNow(); await page.evaluate(() => { document.querySelector('[data-elc-settings]').open = true; }); };

try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());

  console.log('== 1: a room 4 x 3 m, one panel put on the wall with a click');
  await fresh('mm', ctx);
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await room();
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  await page.click('[data-mtool="electrical"]');
  await page.selectOption('[data-res-elkind]', 'board');
  const at = await page.evaluate(() => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([1500, 200]); return { x: r.left + s.x, y: r.top + s.y }; });
  await page.mouse.move(at.x, at.y, { steps: 3 }); await page.mouse.click(at.x, at.y); await settled();
  await page.keyboard.press('Escape'); await settled();
  let S = await state();
  ok(S.devs.length === 1 && S.devs[0].kind === 'board' && S.spaces.length === 1, 'a panel is on the wall', S.devs);
  const P = S.devs[0].guid;
  let s = S.spaces[0];
  ok(near(span(s.work.poly, s.face.u), 762) && near(depthOf(s), 914), 'working space 762 wide x 914 deep', [span(s.work.poly, s.face.u), depthOf(s)]);
  ok(near(span(s.dedicated.poly, s.face.u), 360) && near(span(s.dedicated.poly, s.face.n), 100), 'dedicated space: the panel\'s own 360 x 100');
  const centre = (poly) => poly.reduce((a, p) => a + p[0] / 4, 0);
  ok(near(centre(s.work.poly), S.devs[0].at[0]) && near(centre(s.dedicated.poly), S.devs[0].at[0]), 'both centred on the panel');
  await shot('1-plan-outlines');
  const drawn = await page.evaluate(() => { const A = window.bimcraftRes.api; return A.sceneFor(A.level().id).symbols.filter((y) => !y.key && y.dashed?.length === 9).length; });
  ok(drawn === 1, 'the scene sheets, PDF and CAD files are written from carries the outlines (two rectangles and the diagonal)', drawn);
  ok((await listed()).length === 0, 'nothing listed');

  console.log('== 2: a column in front');
  const x = S.devs[0].at[0], f = S.devs[0].at[1];
  await column(x, f + 500);
  let l = await listed();
  ok(l.length === 1 && l[0].code === 'elec.space.work' && /^P1: a column stands in the working space$/.test(l[0].text), 'listed once, working space, with the tag', l);
  await shot('2-column-listed');
  await page.click('[data-elc-check]'); await page.waitForTimeout(600);
  const prob = await page.evaluate(() => JSON.stringify(window.ccProblems?.store?.list?.() || []));
  ok(prob.includes('P1: a column stands in the working space'), 'Check puts it in the Problems list too', prob.slice(0, 100));
  await page.click('[data-elc-space] button'); await page.waitForTimeout(800);
  const said = await page.textContent('[data-status]');
  ok(/\b2\b/.test(said), 'a click picks the panel and the column and frames them (' + said + ')', said);
  await shot('2b-after-click');
  await undo(); await column(x, f + 1200 + 150);
  ok((await listed()).length === 0, 'at 1.2 m in front the finding is gone');
  await undo();

  console.log('== 3: a pipe and a tray above');
  const top = S.devs[0].height + 380;
  await pipe(300, 3700, top + 300);
  l = await listed();
  ok(l.length === 1 && l[0].code === 'elec.space.dedicated' && /a pipe runs through the dedicated space/.test(l[0].text), 'a water pipe 300 above the panel: dedicated space', l);
  await undo(); await pipe(x + 180 + 300, 3700, top + 300);
  ok((await listed()).length === 0, 'the same pipe 300 to the side: not listed');
  await undo();
  await commit(`(M, A, L) => M.MEP.placeRun({ storey: L, kind: 'duct', system: 'tray', shape: 'rect', w: 100, h: 50, points: [[300, 107, ${top + 300}], [3700, 107, ${top + 300}]] })`, 'tray');
  ok((await listed()).length === 0, 'a cable tray through the same place: not listed');
  await undo();

  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(1500);
  await page.click('[data-mtool="electrical"]'); await page.waitForTimeout(800);
  await shot('3b-3d-boxes-open-room');
  await page.keyboard.press('Escape'); await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  console.log('== 4: a floor 1.0 m above the panel');
  await commit(`(M, A, L) => M.FL.placeDrawnFloor({ storey: L, points: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], kind: 'wood', thickness: 100, offset: ${top + 1100}, use: 'floor' })`, 'floor');
  await pipe(300, 3700, top + 1400);
  ok((await listed()).length === 0, 'a pipe above that floor is not listed');
  await page.click('[data-model-layout="split"]'); await page.waitForTimeout(1500);
  await page.click('[data-mtool="electrical"]'); await page.waitForTimeout(800);
  const box = await page.evaluate(() => { const v = window.bimcraftViewer || null; return v ? v.spaceBoxes?.children.length : null; });
  const boxes = await page.evaluate(() => { const v3 = window.bimcraftRes.api.host.view3d?.(); if (!v3) return null; const g = v3.scene.children.find((c) => c.isGroup && c.children.length === 4 && c.children[0].isMesh && c.children[1].isLineSegments && c.children[0].material.opacity < 0.2); if (!g) return null; return g.children.filter((c) => c.isMesh).map((m) => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return b.max.y - b.min.y; }); });
  ok(!!boxes && boxes.length === 2, '3D: two faint boxes while the Electrical tool is in the hand', [box, boxes]);
  ok(!!boxes && near(boxes[0] * 1000, 1981, 15) && near(boxes[1] * 1000, top + 1000, 15), 'the dedicated box stops under the floor, ' + (top + 1000) + ' mm high', boxes);
  await shot('4-3d-boxes');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => !window.bimcraftRes.api.host.view3d().scene.children.some((c) => c.isGroup && c.children.length === 4 && c.children[0].material?.opacity < 0.2)), 'the boxes go when the tool is put down');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await undo(); await undo();

  console.log('== 5 and 6: two panels; depths');
  await panelAt(2300);
  ok((await listed()).length === 0, 'two panels side by side: neither is listed');
  S = await state();
  const Q = S.devs.find((d) => d.guid !== P).guid;
  await select(P);
  await type('[data-mp-elworkdepth]', '1067 mm');
  S = await state();
  const dq = () => [depthOf(S.spaces.find((a) => a.guid === P)), depthOf(S.spaces.find((a) => a.guid === Q))];
  ok(near(dq()[0], 1067) && near(dq()[1], 914), '1067 typed on one panel: only its rectangle grows', dq());
  await shot('6-depths');
  await openSettings();
  await page.fill('[data-elc-set="workDepth"]', '1000 mm'); await page.dispatchEvent('[data-elc-set="workDepth"]', 'change');
  await page.click('[data-elc-set-save]'); await settled();
  S = await state();
  ok(near(dq()[0], 1067) && near(dq()[1], 1000), 'the project figure 1000 changes the other', dq());

  console.log('== 7: bottom edge, save, reopen');
  await select(P);
  await type('[data-mp-elbottom]', '1200 mm');
  S = await state();
  const dp = () => S.devs.find((d) => d.guid === P);
  const shown = await page.inputValue('[data-mp-elheight]');
  ok(near(dp().height, 1580) && /1,?580/.test(shown), 'bottom 1200: the mounting height reads ' + shown, [dp().height, shown]);
  ok(near(S.spaces.find((a) => a.guid === P).dedicated.z1, 1960 + 1829), 'the spaces follow');
  await select(P);
  await type('[data-mp-elspaceoff]', 'Agreed with the inspector');
  l = await listed();
  ok(l.length === 1 && l[0].code === 'elec.space.off' && /P1.*Agreed with the inspector/.test(l[0].text), 'listed once as skipped with its reason', l);
  await shot('7-skipped');
  const before = (await state()).devs.find((d) => d.guid === P);
  const b64 = await page.evaluate(() => { const b = window.bimcraftRes.api.ed().save(); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  const saved = path.join(OUT, 'panel.ifc');
  fs.writeFileSync(saved, Buffer.from(b64, 'base64'));
  await page.close();
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-model-layout="plan"]');
  await page.waitForFunction(() => window.bimcraftRes?.state.devs.length === 2, null, { timeout: 40000 }); await settled();
  S = await state();
  ok(near(dp().height, before.height) && near(dp().at[0], before.at[0]) && near(dp().workDepth, 1067) && dp().spaceOff === 'Agreed with the inspector', 'reopened: same place, depth and reason are back', dp());
  ok(near(depthOf(S.spaces.find((a) => a.guid === Q)), 1000), 'and the project figure');

  console.log('== 8: Panel spaces off');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await openSettings();
  await page.uncheck('[data-elc-set="panelSpaces"]');
  await page.click('[data-elc-set-save]'); await settled();
  S = await state();
  ok(S.spaces.length === 0 && (await listed()).length === 0, 'outlines and findings are gone', S.spaces.length);
  await openSettings();
  await page.check('[data-elc-set="panelSpaces"]');
  await page.click('[data-elc-set-spacereset]'); await page.click('[data-elc-set-save]'); await settled();
  S = await state();
  ok(S.spaces.length === 2 && near(depthOf(S.spaces.find((a) => a.guid === Q)), 914), 'on again, with the starting figures', S.spaces.length);
  await page.close();

  console.log('== 9: a panel on a wall at 30 degrees');
  await fresh('mm', ctx);
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const c = Math.cos(Math.PI / 6), R = (px, py) => [px * c - py * 0.5, px * 0.5 + py * c];
  await commit(`(M, A, L) => (ed) => new M.W.ModelWriter(ed.W, ed.api, ed.mid).run((w) => { const st = w.byGuid(L); const g = M.MW.addWall(w, { storey: st, a: ${JSON.stringify(R(0, 0))}, b: ${JSON.stringify(R(4000, 0))}, typeKey: 'int-2x4', height: 2700 }); return { id: g.id, ids: [g.id] }; })`, 'wall');
  await commit(`(M, A, L) => { const w = A.wallsHere().map((q) => ({ guid: q.guid, a: q.a, b: q.b, t: q.t })); return M.EL.placeDevice({ level: L, kind: 'board', units: 'mm', ...M.EL.wallSpot(w, ${JSON.stringify(R(1500, 200))}, 600) }); }`, 'panel');
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  s = (await state()).spaces[0];
  ok(!!s && near(span(s.work.poly, [c, 0.5]), 762) && near(span(s.work.poly, [-0.5, c]), 914), 'the rectangles are square to the wall', s && [span(s.work.poly, [c, 0.5]), span(s.work.poly, [-0.5, c])]);
  const col30 = async (d) => { const p = R(1500, 57.15 + d); await column(p[0], p[1]); };
  await col30(500);
  l = await listed();
  ok(l.length === 1 && l[0].code === 'elec.space.work', 'a column 500 in front is listed', l);
  await shot('9-thirty-degrees');
  await undo(); await col30(1400);
  ok((await listed()).length === 0, '1.2 m and more in front: gone');
  await undo();
  await commit(`(M, A, L) => M.MEP.placeRun({ storey: L, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [${JSON.stringify([...R(300, 107), 2180])}, ${JSON.stringify([...R(3700, 107), 2180])}] })`, 'pipe');
  l = await listed();
  ok(l.length === 1 && l[0].code === 'elec.space.dedicated', 'a pipe above: dedicated space', l);
  await page.close();

  console.log('== 10: an inch project');
  await fresh('ftin', ctx);
  await room(); await panelAt(1500);
  S = await state();
  await openSettings();
  const vals = await page.evaluate(() => ['workDepth', 'workWidthMin', 'workHeight', 'dedicatedAbove'].map((k) => document.querySelector('[data-elc-set="' + k + '"]').value));
  ok(vals[0] === '3\'-0"' && vals[1] === '2\'-6"' && vals[2] === '6\'-6"' && vals[3] === '6\'-0"', 'the figures read ' + vals.join(', '), vals);
  await select(S.devs[0].guid);
  ok((await page.getAttribute('[data-mp-elworkdepth]', 'placeholder')) === '3\'-0"', 'the panel\'s empty depth shows the project\'s 3\'-0"');
  await shot('10-inch');

  ok(issues.length === 0, 'no console or page errors', issues.slice(0, 8));
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.stack.split('\n').slice(0, 4).join(' | '));
  console.log('  issues:', JSON.stringify(issues.slice(0, 8)));
  try { await shot('stopped'); } catch (x) { /* no page */ }
} finally {
  await browser.close();
}
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
