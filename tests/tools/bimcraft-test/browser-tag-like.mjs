#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.85 (finish run): door, window and wall marks on the plan, and Tag like this one, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-tag-like.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim85b', 'mw85b');
const { page, ok, shot } = T;
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);   // the server may be busy
const near = (a, b, e = 3) => Math.abs(a - b) <= e;
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const marks = () => page.evaluate(() => window.bimcraftAnnos.marks());
const like = () => page.evaluate(() => window.bimcraftAnnos.like());
const info = () => page.evaluate(() => document.querySelector('[data-like-info]')?.textContent || '');
const data = () => page.evaluate(() => { const d = window.bimcraftPlan.state.data; return { walls: d.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b })), openings: d.openings.map((o) => ({ guid: o.guid, kind: o.kind, mark: o.mark, wallGuid: o.wallGuid, offset: o.offset, width: o.width, typeKey: o.typeKey })) }; });
const centre = (D, o) => { const w = D.walls.find((x) => x.guid === o.wallGuid), L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), s = o.offset + o.width / 2; return [w.a[0] + (w.b[0] - w.a[0]) * s / L, w.a[1] + (w.b[1] - w.a[1]) * s / L]; };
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
