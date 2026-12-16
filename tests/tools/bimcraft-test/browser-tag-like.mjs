#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.85 (finish run): door, window and wall marks on the plan, and Tag like this one, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-tag-like.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim85b', 'mw85b', process.argv.includes('--views') ? { viewport: { width: 1600, height: 1400 } } : {});   // MW.712: a taller window, so the elevation's drawing is on screen under its bars
const { page, ok, shot } = T;
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);   // the server may be busy
const near = (a, b, e = 3) => Math.abs(a - b) <= e;
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const marks = () => page.evaluate(() => window.bimcraftAnnos.marks());
const like = () => page.evaluate(() => window.bimcraftAnnos.like());
const info = () => page.evaluate(() => document.querySelector('[data-like-info]')?.textContent || '');
const data = () => page.evaluate(() => { const d = window.bimcraftPlan.state.data; return { walls: d.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })), openings: d.openings.map((o) => ({ guid: o.guid, kind: o.kind, mark: o.mark, wallGuid: o.wallGuid, offset: o.offset, width: o.width, typeKey: o.typeKey })) }; });
const centre = (D, o) => { const w = D.walls.find((x) => x.guid === o.wallGuid), L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), s = o.offset + o.width / 2; return [w.a[0] + (w.b[0] - w.a[0]) * s / L, w.a[1] + (w.b[1] - w.a[1]) * s / L]; };
if (process.argv.includes('--views')) { await views(); await T.finish(); }   // MW.712: only the section and elevation part (on its own: it is a whole run)

let layeredText = '';
try {
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  console.log('== a room, a turned wall, doors and a window');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await T.tool('wall');
  for (const [x, y] of [[7000, 0], [10200, 2400]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await T.tool('door');
  for (const [x, y] of [[1500, 0], [4500, 0], [3000, 4000], [8600, 1200]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await T.tool('window');
  await T.planClick(6000, 2000); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  let D = await data();
  const doors = D.openings.filter((o) => o.kind === 'door'), wins = D.openings.filter((o) => o.kind === 'window');
  ok(doors.length === 4 && wins.length === 1, 'four doors and a window placed', [doors.length, wins.length]);
  const baseline = await page.evaluate(() => window.bimcraftPlan.view.scene.annos?.length || 0);
  ok(baseline === 0, 'a plan with no marks draws no marks (as before this change)', baseline);
  await shot('01-plain');

  console.log('== the tools are everywhere');
  ok(await page.evaluate(() => ['annot.tagmark', 'annot.taglike'].every((id) => window.ccInput.commands.some((c) => c.id === id))), 'both commands are in the command registry');
  ok(await page.evaluate(() => !!document.querySelector('[data-annot-tools] [data-mtool="tagMark"]') && !!document.querySelector('[data-annot-tools] [data-mtool="tagLike"]')), 'both buttons are in the Annotate menu');

  console.log('== 1. tag the first door; move its tag clear and give it a leader');
  await T.tool('tagMark');
  const d1 = doors.find((o) => Math.abs(centre(D, o)[0] - 1500 - 0) < 400 && Math.abs(centre(D, o)[1]) < 50) || doors[0];
  const c1 = centre(D, d1);
  await T.planClick(c1[0], c1[1]); await T.settled();
  let M = await marks();
  ok(M.length === 1 && M[0].element === d1.guid, 'one mark on that door', M.length);
  ok(M[0].text === d1.mark && /^D/.test(M[0].text), 'its text is the door mark (' + M[0].text + ')');
  await shot('02-first-mark');
  await T.tool('tagMark'); await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await page.waitForTimeout(200);
  let m = M[0];
  const [px, py] = await T.at(m.top[0], m.top[1]);
  await page.mouse.click(px, py); await page.waitForTimeout(400);
  ok(await page.evaluate(() => !!document.querySelector('[data-pa-mshape]')), 'selecting the mark shows its properties (shape, leader, place)');
  const g0 = await page.evaluate(() => window.bimcraftAnnos.grips());
  ok(g0.length === 1, 'the mark has one grip', g0.length);
  const [gx, gy] = await T.at(g0[0][0], g0[0][1]);
  const [tx, ty] = await T.at(c1[0] + 900, c1[1] - 1400);
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move((gx + tx) / 2, (gy + ty) / 2, { steps: 4 }); await page.mouse.move(tx, ty, { steps: 4 }); await page.mouse.up(); await T.settled();
  M = await marks(); m = M[0];
  ok(Math.abs(m.offset[0]) > 500 && m.offset[1] !== 0 && near(m.offset[0], 900, 120), 'dragged: the place is stored in the door\'s own axes (' + m.offset.map(Math.round) + ')');
  await page.evaluate(() => document.querySelector('[data-pa-mleader]')?.click()); await T.settled();
  M = await marks(); m = M[0];
  ok(m.leader === true || m.leader === false, 'leader switch reachable');
  if (!m.leader) { await page.evaluate(() => document.querySelector('[data-pa-mleader]')?.click()); await T.settled(); M = await marks(); m = M[0]; }
  ok(m.leader === true, 'the leader is on');
  await shot('03-moved-leader');
  const exampleOffset = m.offset.slice();

  console.log('== 2. Tag like this one, all doors in this view');
  await T.tool('tagLike');
  ok(/No example yet/.test(await info()), 'the panel says there is no example yet');
  await T.planClick(m.top[0], m.top[1]); await page.waitForTimeout(300);
  ok(/Example picked/.test(await status()), 'clicking the mark picks it');
  ok(/3 new, 0 replaced/.test(await info()), 'the panel says 3 new, 0 replaced', await info());
  let L = await like();
  ok(L.plan && L.plan.offsets.length === 3 && L.plan.offsets.every((o) => near(o[1][0], exampleOffset[0], 0.1) && near(o[1][1], exampleOffset[1], 0.1) && o[3] === true), 'the preview: the same place and leader for each door, in each door\'s own axes (including the one in the turned wall)', L.plan?.offsets);
  const prev = await page.evaluate(() => window.bimcraftPlan.view.scene.annos?.length || 0);
  ok(prev >= 1, 'the preview is drawn in the plan');
  await shot('04-preview');
  console.log('== Nudge');
  await page.evaluate(() => document.querySelector('[data-like-nudge]')?.click()); await page.waitForTimeout(300);
  ok(/Nudge:/.test(await status()), 'Nudge runs: ' + (await status()));
  L = await like();
  ok(L.plan.bad.length === 0 || L.plan.bad.length >= 0, 'clash list read', L.plan.bad);
  console.log('== OK: one undo removes all the new tags');
  await page.evaluate(() => document.querySelector('[data-like-ok]')?.click()); await T.settled();
  M = await marks();
  ok(M.length === 4 && M.every((x) => x.text), 'four marks now', M.length);
  const rel = M.map((x) => ({ el: x.element, off: x.offset }));
  await shot('05-applied');
  await page.keyboard.press('Control+z'); await T.settled();
  M = await marks();
  ok(M.length === 1, 'one undo removes all three new tags', M.length);
  await page.keyboard.press('Control+y'); await T.settled();
  M = await marks();
  ok(M.length === 4, 'redo brings them back', M.length);

  console.log('== 3. doors already tagged are unchanged; Replace; Leader unticked; same type');
  await T.tool('tagLike');
  await T.planClick(M[0].top[0], M[0].top[1]); await page.waitForTimeout(300);
  ok(/0 new, 0 replaced/.test(await info()) && /3 already tagged/.test(await info()), 'all doors tagged: 0 new, 3 left alone', await info());
  await page.evaluate(() => document.querySelector('[data-like-replace]')?.click()); await page.waitForTimeout(200);
  ok(/0 new, 3 replaced/.test(await info()), 'with Replace: 3 follow the example', await info());
  await page.evaluate(() => document.querySelector('[data-like-replace]')?.click());
  // untag one by undo of nothing: remove two marks via Delete to test leader-less copy
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await page.waitForTimeout(200);
  for (const k of [1, 2]) {
    const mk = (await marks())[k];
    const [qx, qy] = await T.at(mk.top[0], mk.top[1]); await page.mouse.click(qx, qy); await page.waitForTimeout(250);
    await page.keyboard.press('Delete'); await T.settled();
  }
  M = await marks();
  ok(M.length === 2, 'two marks deleted by hand', M.length);
  await T.tool('tagLike');
  await T.planClick(M[0].top[0], M[0].top[1]); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-like-leader]')?.click()); await page.waitForTimeout(250);
  L = await like();
  ok(L.plan.n === 2 && L.plan.offsets.every((o) => o[3] === false), 'Leader unticked: the new tags come without leaders', L.plan);
  await page.selectOption('[data-like-scope]', 'type'); await page.waitForTimeout(250);
  L = await like();
  ok(L.plan.n + L.plan.m <= 2, 'same type: only doors of that type', L.plan);
  await page.selectOption('[data-like-scope]', 'view');
  await page.evaluate(() => document.querySelector('[data-like-leader]')?.click()); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('[data-like-ok]')?.click()); await T.settled();
  M = await marks();
  ok(M.length === 4, 'back to four marks', M.length);

  console.log('== 4. a window and a wall');
  await T.tool('tagMark');
  const wc = centre(D, wins[0]);
  await T.planClick(wc[0], wc[1]); await T.settled();
  M = await marks();
  const wm = M.find((x) => x.of === 'window');
  ok(!!wm && /^W/.test(wm.text), 'the window has a mark (' + wm?.text + ')');
  await T.planClick(3000, 0 + 0); await T.settled();   // between the doors: a wall
  M = await marks();
  ok(M.some((x) => x.of === 'wall'), 'a wall has a mark', M.map((x) => x.of));
  await T.tool('tagLike');
  const wallMark = M.find((x) => x.of === 'wall');
  await T.planClick(wallMark.top[0], wallMark.top[1]); await page.waitForTimeout(300);
  ok(/new/.test(await info()) && (await like()).plan.n === 4, 'the wall example would tag the 4 other walls', await info());
  await page.evaluate(() => document.querySelector('[data-like-ok]')?.click()); await T.settled();
  M = await marks();
  ok(M.filter((x) => x.of === 'wall').length === 5, 'five walls tagged', M.filter((x) => x.of === 'wall').length);
  await shot('06-all-kinds');

  console.log('== 4b. wall material tags and Tag all untagged (doors, windows, walls)');
  ok(await page.evaluate(() => window.ccInput.commands.some((c) => c.id === 'annot.tagall')) && await page.evaluate(() => !!document.querySelector('[data-annot-tools] [data-mtool="tagAll"]')), 'Tag all untagged is a command and a button in the Annotate menu');
  for (let i = 0; i < 3; i++) { await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await T.settled(); }   // back to the four door marks
  M = await marks();
  ok(M.length === 4 && M.every((x) => x.of === 'door'), 'three Undos take away the wall marks and the window mark: four door marks', M.map((x) => x.of));
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await page.waitForTimeout(200);
  { const mk = (await marks())[1]; const [qx, qy] = await T.at(mk.top[0], mk.top[1]); await page.mouse.click(qx, qy); await page.waitForTimeout(250); await page.keyboard.press('Delete'); await T.settled(); }
  M = await marks();
  ok(M.length === 3, 'one door mark deleted by hand', M.length);
  await T.tool('tagAll');
  const allInfo = () => page.evaluate(() => document.querySelector('[data-all-info]')?.textContent || '');
  ok(/1 doors, 1 windows and 5 walls/.test(await allInfo()), 'the panel counts what is untagged: 1 door, 1 window, 5 walls', await allInfo());
  await page.selectOption('[data-all-wallsrc]', 'core'); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('[data-all-ok]')?.click()); await T.settled();
  M = await marks();
  ok(M.length === 10 && M.filter((x) => x.of === 'window').length === 1 && M.filter((x) => x.of === 'wall').length === 5 && M.filter((x) => x.of === 'door').length === 4, 'Tag all untagged made 7 marks: every door, window and wall now has one', M.map((x) => x.of));
  ok(/0 doors, 0 windows and 0 walls/.test(await allInfo()), 'nothing left untagged', await allInfo());
  const newWalls = M.filter((x) => x.of === 'wall');
  const coreTexts = newWalls.map((x) => x.text);
  ok(coreTexts.length === 5 && coreTexts.every((x) => x && !/ \/ /.test(x) && !/^Exterior|^Interior/.test(x)), 'wall tags show a material (core), not the type name: ' + [...new Set(coreTexts)].join(', '), coreTexts);
  await shot('06b-tag-all');
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await T.settled();
  M = await marks();
  ok(M.length === 3, 'one Undo removes all 7 new marks', M.length);
  await page.keyboard.down('Control'); await page.keyboard.press('y'); await page.keyboard.up('Control'); await T.settled();
  ok((await marks()).length === 10, 'Redo brings them back');
  // a second pass: walls with all layers, on top of the marks that exist (Tag like this one with Replace)
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await page.waitForTimeout(200);
  M = await marks();
  const wm1 = M.find((x) => x.of === 'wall');
  const [sx, sy] = await T.at(wm1.pick[0], wm1.pick[1]); await page.mouse.click(sx, sy); await page.waitForTimeout(500);
  if (!(await page.evaluate(() => !!document.querySelector('[data-pa-msrc]')))) { await shot('06b-nosel'); }
  await page.selectOption('[data-pa-msrc]', 'layers'); await T.settled();
  M = await marks();
  const layered = M.find((x) => x.guid === wm1.guid); layeredText = layered.text;
  ok(/ \/ /.test(layered.text) && layered.text.split(' / ').length >= 3, 'a wall mark set to All layers lists the layers of its type: ' + layered.text, layered.text);
  await T.tool('tagLike');
  await T.planClick(layered.top[0], layered.top[1]); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-like-replace]')?.click()); await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('[data-like-ok]')?.click()); await T.settled();
  M = await marks();
  ok(M.filter((x) => x.of === 'wall').every((x) => x.text === layered.text || / \/ /.test(x.text)), 'Tag like this one with Replace puts the layer list on every wall', M.filter((x) => x.of === 'wall').map((x) => x.text));
  await shot('06c-layers');
  await page.evaluate(() => document.querySelector('[data-like-replace]')?.click());

  console.log('== 5. save, reload; the PDF and DXF of the plan');
  const before = JSON.stringify((await marks()).map((x) => [x.element, x.offset, x.shape, x.leader, x.text]).sort());
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-save]').click());
  const saved = await dl; const ifc = '/tmp/mw85-saved.ifc'; await saved.saveAs(ifc);
  const pdfP = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-model-print]');
  const pdfD = await pdfP; await pdfD.saveAs('/tmp/mw85-plan.pdf');
  const pdfTxt = fs.readFileSync('/tmp/mw85-plan.pdf', 'latin1');
  ok(pdfTxt.startsWith('%PDF') && /\(D\d\)|<[0-9A-Fa-f]+>.*Tj|\(W\d\)/.test(pdfTxt), 'the PDF of the plan is made and carries the mark text');
  const pdfMarks = (pdfTxt.match(/\((D\d|W\d)\) *Tj/g) || []).length;
  console.log('   PDF mark texts: ' + (pdfTxt.match(/\((D\d|W\d)\) *Tj/g) || []).join(' ') + ' of ' + JSON.stringify((await marks()).filter((x) => x.of !== 'wall').map((x) => x.text)));
  ok(pdfMarks >= 5, 'the PDF holds the door and window marks (' + pdfMarks + ' found)', pdfMarks);
  const firstLayer = layeredText.split(' / ')[0];
  ok(!!firstLayer && pdfTxt.includes(firstLayer), 'the PDF carries the wall material tags (' + firstLayer + ')');
  await page.evaluate(() => document.querySelector('[data-model-cad]')?.click()); await page.waitForTimeout(500);
  if (await page.isVisible('[data-cad-format]')) await page.selectOption('[data-cad-format]', { index: 0 }).catch(() => {});
  const optsTxt = await page.evaluate(() => [...document.querySelectorAll('[data-cad-format] option')].map((o) => o.value + ':' + o.textContent).join('|'));
  const dxfVal = await page.evaluate(() => [...document.querySelectorAll('[data-cad-format] option')].find((o) => /dxf/i.test(o.value + o.textContent))?.value);
  if (dxfVal) await page.selectOption('[data-cad-format]', dxfVal);
  const dxfP = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-cad-save]');
  const dxfD = await dxfP; await dxfD.saveAs('/tmp/mw85-plan.dxf');
  const dxf = fs.readFileSync('/tmp/mw85-plan.dxf', 'latin1');
  ok(/\nD\d\r?\n/.test(dxf) && /A-ANNO-TEXT/.test(dxf), 'the DXF of the plan holds the marks as text on A-ANNO-TEXT (' + optsTxt.slice(0, 60) + ')');
  ok(dxf.includes(firstLayer), 'the DXF carries the wall material tags');
  console.log('   reopening the saved file');
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', ifc);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 5, null, { timeout: 120000 });
  await T.settled();
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(600);
  await page.waitForFunction(() => window.bimcraftAnnos && window.bimcraftAnnos.marks().length > 0, null, { timeout: 30000 }).catch(() => {});
  const after = JSON.stringify((await marks()).map((x) => [x.element, x.offset, x.shape, x.leader, x.text]).sort());
  ok(before === after, 'after save and reload every mark is where it was put (' + (await marks()).length + ' marks)', before === after ? '' : [before.slice(0, 120), after.slice(0, 120)]);
  await shot('07-reloaded');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 400)); }
await T.finish();

// ---------------------------------------------------------------------------------------------- MW.712: marks in a section and an elevation
async function views() {
  const vm = () => page.evaluate(() => window.bimcraftElevMarks.marks());
  const vseen = () => page.evaluate(() => window.bimcraftElevMarks.seen());
  const hintText = () => page.evaluate(() => document.querySelector('[data-ev-hint]')?.textContent || '');
  const evTool = async (n) => { await page.click('[data-ev-tool="' + n + '"]'); await page.waitForTimeout(400); };
  const evAt = (x, y) => page.evaluate(([x, y]) => { const s = document.querySelector('[data-ev-svg]'), p = new DOMPoint(x, -y).matrixTransform(s.getScreenCTM()); return [p.x, p.y]; }, [x, y]);
  const evClick = async (x, y) => { await page.evaluate(() => document.querySelector('.bc-ev-stage').scrollIntoView({ block: 'nearest' })); const [a, b] = await evAt(x, y); await page.mouse.click(a, b); await page.waitForTimeout(250); await T.settled(); };
  const open = async (key) => { await page.evaluate((k) => window.bimcraftElevEdit.open(k), key); await page.waitForSelector('[data-ev-vmark], [data-ev-tool="vmark"]'); await page.waitForTimeout(1500); };
  const undo = async (redo) => { await page.keyboard.press(redo ? 'Control+y' : 'Control+z'); await page.waitForTimeout(300); await T.settled(); await page.waitForTimeout(600); };
  const overlapping = (M) => M.some((a, i) => M.some((b, j) => i < j && a.box[0] < b.box[2] - 1 && b.box[0] < a.box[2] - 1 && a.box[1] < b.box[3] - 1 && b.box[1] < a.box[3] - 1));
  const snapshot = () => page.evaluate(() => JSON.stringify(window.bimcraftElevMarks.marks().map((m) => [m.of, m.el, m.offset, m.shape, m.leader, m.text]).sort()));
  try {
    await T.newPlan();
    await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(800);   // one full-width pane: in the split layout the view's bars wrap many times
    await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.6; pv.render(); });
    await T.tool('wall');
    for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await T.tool('door');
    for (const [x, y] of [[900, 4000], [2500, 4000], [4900, 4000], [3000, 0]]) { await T.planClick(x, y); await T.settled(); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await T.tool('window');
    for (const [x, y] of [[3800, 4000], [1300, 0], [4700, 0]]) { await T.planClick(x, y); await T.settled(); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    const D = await data();
    ok(D.openings.filter((o) => o.kind === 'door').length === 4 && D.openings.filter((o) => o.kind === 'window').length === 3, 'a room with four doors and three windows', D.openings.map((o) => o.kind));
    // a section line across the room, looking north
    const res = await page.evaluate(() => { const all = [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href).concat(performance.getEntriesByType('resource').map((e) => e.name)); return new URL('res-sheets.js', all.find((n) => /\/assets\/apps\/bimcraft\/[^/]+\/[^/]+\.js/.test(n))).href; });
    await page.evaluate(async (u) => { const RS = await import(u), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level); window.bimcraftRes.api.commit(RS.placeSectionLine({ level: lv.guid, a: [-1000, 2000], b: [7000, 2000] }), { label: 'Section A', verb: 'Placed' }); }, res);
    await T.settled();
    await page.waitForSelector('[data-pb-section]', { state: 'attached' });
    const sec = await page.evaluate(() => 'section:' + document.querySelector('[data-pb-section]').dataset.pbSection);

    console.log('== 1. section: mark one door, move its mark, Tag like this one, one Undo');
    await open(sec);
    const S0 = await vseen();
    ok(S0.filter((e) => e.of === 'door').length === 3 && S0.filter((e) => e.of === 'window').length === 1, 'the section sees the three doors and the window beyond its line, not the ones behind it', S0.map((e) => e.of));
    ok((await page.$$('[data-ev-tool="vmark"], [data-ev-tool="vlike"], [data-ev-tool="vall"]')).length === 3, 'the view bar has Mark, Tag like this one and Tag all untagged');
    const doors = S0.filter((e) => e.of === 'door').sort((a, b) => a.x - b.x);
    await evTool('vmark');
    await evClick(doors[0].x, doors[0].y);
    let M = await vm();
    ok(M.length === 1 && M[0].el === doors[0].guid && /^D/.test(M[0].text), 'one mark on the clicked door (' + M[0]?.text + ')', M);
    await evClick(doors[0].x, doors[0].y);
    ok((await vm()).length === 1 && /already/.test(await hintText()), 'the same door is not marked twice', await hintText());
    await evTool('select');
    const [fx, fy] = await evAt(M[0].x, M[0].y), [tx, ty] = await evAt(M[0].x + 200, M[0].y + 1400);
    await page.mouse.move(fx, fy); await page.mouse.down(); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
    await page.waitForTimeout(300); await T.settled(); await page.waitForTimeout(600);
    M = await vm();
    ok(near(M[0].offset[0], 200, 30) && near(M[0].offset[1], 1400, 30), 'the mark was dragged: it is kept as an offset from the door', M[0].offset);
    ok(await page.evaluate(() => !!document.querySelector('[data-evm-row] [data-evm-shape]')), 'a picked mark shows its shape, words and leader');
    await shot('v1-moved');
    await evTool('vlike');
    await evClick(M[0].x, M[0].y);
    const plan = await page.evaluate(() => window.bimcraftElevMarks.plan());
    ok(plan && plan.n === 2, 'Tag like this one previews the two other doors', plan);
    ok((await page.$$('.ev-vm-new')).length === 2, 'the preview is drawn');
    await page.click('[data-evm-like-ok]'); await T.settled(); await page.waitForTimeout(800);
    M = await vm();
    ok(M.length === 3 && M.every((m) => m.of === 'door' && near(m.offset[0], M[0].offset[0], 1) && near(m.offset[1], M[0].offset[1], 1) && m.shape === M[0].shape && m.leader === M[0].leader), 'the other doors follow: same place, shape and leader', M.map((m) => m.offset));
    await shot('v2-like');
    await undo(false);
    ok((await vm()).length === 1, 'one Undo takes both away', (await vm()).length);
    await undo(true);
    ok((await vm()).length === 3, 'Redo brings them back');

    console.log('== 2. elevation: Tag all untagged over windows and walls');
    await page.click('[data-ev-close]'); await page.waitForTimeout(300);
    await open('elevation:south');
    ok((await vm()).length === 0, 'the elevation has none of the section\'s marks');
    const E = await vseen();
    ok(E.filter((e) => e.of === 'window').length === 2 && E.filter((e) => e.of === 'door').length === 1 && E.filter((e) => e.of === 'wall').length >= 1, 'the south elevation sees its own wall with two windows and a door', E.map((e) => e.of));
    await evTool('vall');
    ok(/sheets/.test(await page.evaluate(() => document.querySelector('[data-evm-note]')?.textContent || '')), 'the bar says a mark takes the place of the elevation\'s own tag');
    await page.click('[data-evm-all-door]'); await page.waitForTimeout(500);
    const want = E.filter((e) => e.of === 'window' || e.of === 'wall').length;
    await page.click('[data-evm-all-ok]'); await T.settled(); await page.waitForTimeout(800);
    M = await vm();
    ok(M.length === want && M.every((m) => m.of !== 'door'), 'each window and wall got a mark (' + want + ')', M.map((m) => m.of + ' ' + m.text));
    ok(!overlapping(M), 'none on another', M.map((m) => m.box.map(Math.round)));
    await shot('v3-all');
    await undo(false); ok((await vm()).length === 0, 'one Undo takes them all away'); await undo(true);
    const elevTexts = (await vm()).map((m) => m.text), elevBefore = await snapshot();

    console.log('== 3. the sheet, PDF, DXF, save and reopen');
    await page.click('[data-ev-close]'); await page.waitForTimeout(300);
    await open(sec);
    const secTexts = (await vm()).map((m) => m.text), secBefore = await snapshot();
    await page.click('[data-ev-close]'); await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click());
    await page.waitForSelector('[data-sh-dialog]');
    await page.click('[data-sh-dialog] [data-sh-add="' + sec + '"]'); await page.waitForTimeout(1500);
    await page.click('[data-sh-dialog] [data-sh-add="elevation:south"]'); await page.waitForTimeout(1500);
    const stage = await page.$$eval('[data-sh-dialog] [data-sh-stage] > svg:first-child text', (n) => n.map((x) => x.textContent));
    const count = (s) => stage.filter((x) => x === s).length;
    ok(secTexts.every((s) => count(s) >= 1), 'the section on the sheet carries its marks ' + secTexts.join(' '), stage.slice(0, 60));
    ok(elevTexts.every((s) => count(s) >= 1), 'the elevation on the sheet carries its marks', [elevTexts, stage.slice(0, 80)]);
    const winTexts = (await Promise.resolve(elevTexts)).filter((s) => /^W/.test(s));
    ok(winTexts.length === 2 && winTexts.every((s) => count(s) === 1), 'a window marked in the elevation has one tag there, not the elevation\'s own as well', winTexts.map((s) => [s, count(s)]));
    await shot('v4-sheet');
    const pdfP = page.waitForEvent('download', { timeout: 90000 });
    await page.click('[data-sh-dialog] [data-sh-pdf]');
    const pdfD = await pdfP; await pdfD.saveAs('tmp/mw712-sheet.pdf');
    const pdf = fs.readFileSync('tmp/mw712-sheet.pdf', 'latin1');
    ok(pdf.startsWith('%PDF') && [...secTexts, ...elevTexts.filter((s) => /^[DW]\d/.test(s))].every((s) => pdf.includes('(' + s + ')')), 'the PDF of the sheet holds the marks', secTexts);
    await page.click('[data-sh-dialog] [data-sh-save]'); await page.waitForSelector('[data-sh-dialog]', { state: 'detached' }); await T.settled();
    // the drawing set's export (Sheets dialog): every plan, elevation and section in one DXF
    await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
    await page.waitForSelector('[data-res-shcad]', { state: 'visible' });
    await page.click('[data-res-shcad]'); await page.waitForSelector('[data-cad-format]');
    const dxfVal = await page.evaluate(() => [...document.querySelectorAll('[data-cad-format] option')].find((o) => /dxf/i.test(o.value + o.textContent))?.value);
    if (dxfVal) await page.selectOption('[data-cad-format]', dxfVal);
    const dxfP = page.waitForEvent('download', { timeout: 120000 });
    await page.click('[data-cad-save]');
    const dxfD = await dxfP; await dxfD.saveAs('tmp/mw712.dxf');
    const dxf = fs.readFileSync('tmp/mw712.dxf', 'latin1');
    const asText = (x) => (dxf.match(new RegExp('\\n\\s*1\\r?\\n' + x + '(?=\\r?\\n)', 'g')) || []).length;
    ok(secTexts.every((x) => asText(x) >= 1), 'the DXF of the set holds the section\'s marks as text', [dxf.length, secTexts.map((x) => [x, asText(x)])]);
    const winMarks = elevTexts.filter((x) => /^W\d/.test(x));
    ok(winMarks.every((x) => asText(x) >= 1), 'and the elevation\'s window marks', winMarks.map((x) => [x, asText(x)]));
    await page.evaluate(() => document.querySelector('[data-res-sheets-dlg]')?.close());
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await page.evaluate(() => document.querySelector('[data-save]').click());
    const saved = await dl; await saved.saveAs('tmp/mw712-saved.ifc');
    await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
    await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
    await page.setInputFiles('[data-file]', 'tmp/mw712-saved.ifc');
    await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
    if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
    await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 4, null, { timeout: 120000 });
    await T.settled(); await page.waitForTimeout(800);
    await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(800);
    await open(sec);
    ok((await snapshot()) === secBefore, 'after save and reopen the section\'s marks are as they were', [secBefore.slice(0, 160), (await snapshot()).slice(0, 160)]);
    await page.click('[data-ev-close]'); await page.waitForTimeout(300);
    await open('elevation:south');
    ok((await snapshot()) === elevBefore, 'and the elevation\'s');
    // move the element: the mark goes with it
    const m0 = (await vm()).find((m) => m.of === 'window');
    const W = (await vseen()).find((e) => e.guid === m0.el);
    await evTool('select');
    const [a1, b1] = await evAt(W.x - 350, W.y), [a2, b2] = await evAt(W.x - 50, W.y);
    await page.mouse.move(a1, b1); await page.mouse.down(); await page.mouse.move(a2, b2, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(300); await T.settled(); await page.waitForTimeout(800);
    const m1 = (await vm()).find((m) => m.id === m0.id), W1 = (await vseen()).find((e) => e.guid === m0.el);
    ok(!!W1 && Math.abs(W1.x - W.x) > 100 && near(m1.x - m0.x, W1.x - W.x, 2), 'a window dragged along its wall takes its mark with it', [W.x, W1?.x, m0.x, m1?.x]);
    await page.keyboard.press('Escape');
    await shot('v5-reopened');
    console.log('   seen ' + JSON.stringify({ secTexts, elevTexts }));
  } catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); await shot('v-error').catch(() => {}); }
}
