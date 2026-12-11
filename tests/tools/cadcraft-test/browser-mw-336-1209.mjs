#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.336 in the lab app: CHAMFERNOTE in one pick, the writings, along the chamfer, following the chamfer, undo, Save and reopen; QDIM on a block.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw-336-1209.mjs */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1209-harness.mjs';
const H = await start('mwcad1209', 'mw-cad');
const t0 = Date.now();
const SH = path.join(REPO, 'tmp/shots/mw-cad-1209');
try {
  const T = await H.open({});
  T.page.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  const shot = (n) => T.page.screenshot({ path: path.join(SH, 'mw336-' + n + '.png') });
  await T.cc(() => {
    const c = window.cadcraft, d = c.doc; d.meta.units = 'millimeters';
    d.change('seed', () => { d.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 38, y2: 0 }); d.add({ type: 'line', layer: '0', x1: 38, y1: 0, x2: 40, y2: 2 }); d.add({ type: 'line', layer: '0', x1: 40, y1: 2, x2: 40, y2: 30 }); d.add({ type: 'line', layer: '0', x1: 40, y1: 30, x2: 0, y2: 30 }); d.add({ type: 'line', layer: '0', x1: 0, y1: 30, x2: 0, y2: 0 }); });
    c.host.zoomWindow({ x: -10, y: -10 }, { x: 60, y: 40 });
  });
  await T.page.waitForTimeout(300);
  const notes = () => T.cc(() => [...window.cadcraft.doc.model.values()].filter((e) => e.xd && e.xd.CADCRAFT_CHAMFERNOTE).map((e) => ({ type: e.type, s: e.s })));
  // 1. one pick
  const u0 = await T.cc(() => window.cadcraft.doc.undoStack.length);
  await T.typeCmd('CHAMFERNOTE'); await T.page.waitForTimeout(300);
  console.log('prompt:', await T.prompt());
  await T.clickAt(39, 1); await T.page.waitForTimeout(500);
  let n = await notes(); console.log('notes', JSON.stringify(n), (await T.history()).slice(-120));
  ok(n.length === 1 && n[0].type === 'mleader' && n[0].s === '2 x 45°', 'one pick on the chamfer places a leader note "2 x 45°"', JSON.stringify(n));
  ok((await T.cc(() => window.cadcraft.doc.undoStack.length)) === u0 + 1, 'one undo step');
  await shot('1-note-leader');
  // 2. it follows the chamfer: stretch the corner (the chamfer's end and the side move together)
  await T.cc(() => { const d = window.cadcraft.doc; const L = [...d.model.values()].filter((e) => e.type === 'line'); const ch = L.find((e) => e.x1 === 38 && e.x2 === 40 && e.y2 === 2), bot = L.find((e) => e.x2 === 38 && e.y2 === 0 && e.x1 === 0); d.change('stretch', () => { d.update(ch.id, { ...ch, x1: 36 }); d.update(bot.id, { ...bot, x2: 36 }); }); });
  await T.page.waitForTimeout(300);
  n = await notes(); console.log('after stretch', JSON.stringify(n));
  ok(n[0].s === '4 x 26.57°', 'when the corner changes the note changes: 4 x 26.57°', JSON.stringify(n));
  await shot('2-note-followed');
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  n = await notes(); ok(n[0].s === '2 x 45°', 'undo brings the corner and the text back', JSON.stringify(n));
  // 3. settings: C2, along the chamfer
  await T.typeCmd('CHAMFERNOTE'); await T.page.waitForTimeout(200);
  await T.page.keyboard.type('S'); await T.key('Enter'); await T.page.waitForTimeout(200);
  const pf = await T.prompt(); console.log('prompt fmt:', pf);
  ok(/Write chamfer notes as/i.test(pf), 'the Settings option asks how to write the notes', pf);
  await T.page.keyboard.type('C'); await T.key('Enter'); await T.page.waitForTimeout(150);
  await T.key('Enter'); await T.page.waitForTimeout(150);   // the sign: x
  await T.page.keyboard.type('A'); await T.key('Enter'); await T.page.waitForTimeout(250);
  const h = await T.history(); ok(/Notes already placed keep/i.test(h), 'it says the notes already placed keep their writing', h.slice(-220));
  await T.clickAt(38.8, 0.8); await T.page.waitForTimeout(500);
  n = await notes(); console.log('notes now', JSON.stringify(n));
  ok(n.length === 2 && n.some((x) => x.type === 'text' && x.s === 'C2'), 'new note: C2 along the chamfer (text); the first note keeps its writing', JSON.stringify(n));
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: 20, y: -5 }, { x: 60, y: 25 })); await T.page.waitForTimeout(300);
  await shot('3-note-along');
  // 4. Save to DWG and reopen: both notes and the settings; then the note still follows
  await T.cc(async () => { const A = '/assets/apps/cadcraft/dev/'; window.__bytes = [...(await import(A + 'dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes]; window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
  const buf = await T.cc(() => window.__bytes);
  await T.page.locator('input[type=file]').first().setInputFiles({ name: 'mw336.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(buf) });
  await T.page.waitForTimeout(1500);
  n = await notes(); console.log('reopened', JSON.stringify(n), JSON.stringify(await T.cc(() => window.cadcraft.doc.meta.mech)));
  ok(n.length === 2, 'after Save and reopen both notes are there', JSON.stringify(n));
  ok((await T.cc(() => window.cadcraft.doc.meta.mech?.fmt)) === 'c', 'and the note settings came back');
  await T.cc(() => { const d = window.cadcraft.doc; const L = [...d.model.values()].filter((e) => e.type === 'line'); const ch = L.find((e) => Math.abs(e.x1 - 38) < 1e-6 && Math.abs(e.x2 - 40) < 1e-6 && Math.abs(e.y2 - 2) < 1e-6), bot = L.find((e) => Math.abs(e.x2 - 38) < 1e-6 && e.y2 === 0 && e.x1 === 0); d.change('stretch', () => { d.update(ch.id, { ...ch, x1: 36 }); d.update(bot.id, { ...bot, x2: 36 }); }); });
  await T.page.waitForTimeout(300);
  n = await notes();
  ok(n.some((x) => x.s === '4 x 26.57°') && n.some((x) => x.s === 'C2' || x.s === '4 x 2'), 'after reopening, the leader note follows the chamfer again', JSON.stringify(n));
  // 5. quick dimension on a block
  await T.cc(() => { const d = window.cadcraft.doc; d.load({ entities: [], layers: [{ name: '0' }] }); d.change('b', () => { d.defineBlock({ name: 'PLATE', base: { x: 0, y: 0 }, entities: [{ type: 'poly', layer: '0', closed: true, pts: [[0, 0], [40, 0], [40, 20], [0, 20]].map(([x, y]) => ({ x, y, b: 0 })) }, { type: 'circle', layer: '0', cx: 8, cy: 10, r: 3 }, { type: 'circle', layer: '0', cx: 32, cy: 10, r: 3 }] }); d.add({ type: 'insert', layer: '0', block: 'PLATE', x: 10, y: 10, sx: 1, sy: 1, rot: 0 }); }); window.cadcraft.host.zoomWindow({ x: -5, y: -10 }, { x: 70, y: 45 }); });
  await T.page.waitForTimeout(300);
  await T.typeCmd('QDIM'); await T.page.waitForTimeout(250);
  await T.clickAt(30, 10); await T.key('Enter'); await T.page.waitForTimeout(250);
  console.log('qdim prompt:', await T.prompt());
  await T.clickAt(30, 40); await T.page.waitForTimeout(500);
  const dims = await T.cc(() => [...window.cadcraft.doc.model.values()].filter((e) => e.type === 'dim').length);
  const ins = await T.cc(() => [...window.cadcraft.doc.model.values()].filter((e) => e.type === 'insert').length);
  console.log('dims', dims, 'inserts', ins);
  ok(dims >= 3 && ins === 1, 'QDIM on the block (not exploded) makes dimensions: outline, holes, insertion point', 'dims ' + dims);
  await shot('4-qdim-block');
  // 5b. the block's dimensions follow it: a real MOVE of the block
  const geo = () => T.cc(() => { const d = window.cadcraft.doc, I = [...d.model.values()].find((e) => e.type === 'insert'); return { ix: I.x, iy: I.y, dims: [...d.model.values()].filter((e) => e.type === 'dim').map((e) => ({ p1: e.p1, p2: e.p2, ties: e.assoc ? Object.keys(e.assoc).length : 0 })) }; });
  const g0 = await geo();
  ok(g0.dims.length >= 3 && g0.dims.every((x) => x.ties > 0), 'the quick dimensions of the block are tied to it', JSON.stringify(g0.dims.map((x) => x.ties)));
  await T.typeCmd('MOVE'); await T.page.waitForTimeout(250);
  await T.clickAt(30, 10); await T.key('Enter'); await T.page.waitForTimeout(250);
  await T.clickAt(10, 10); await T.clickAt(25, 5); await T.page.waitForTimeout(500);
  const g1 = await geo();
  console.log('moved', JSON.stringify([g0.ix, g0.iy, g1.ix, g1.iy]));
  const dx = g1.ix - g0.ix, dy = g1.iy - g0.iy;
  ok(Math.abs(dx - 15) < 1e-3 && Math.abs(dy + 5) < 1e-3, 'MOVE moved the block by about 15, -5 (picked with the mouse)', JSON.stringify(g1));
  ok(g1.dims.length === g0.dims.length && g1.dims.every((x, i) => Math.abs(x.p1.x - g0.dims[i].p1.x - dx) < 1e-9 && Math.abs(x.p1.y - g0.dims[i].p1.y - dy) < 1e-9 && Math.abs(x.p2.x - g0.dims[i].p2.x - dx) < 1e-9 && Math.abs(x.p2.y - g0.dims[i].p2.y - dy) < 1e-9), 'every dimension of the block moved with it', JSON.stringify(g1.dims[0]));
  await shot('5-block-moved');
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  const g2 = await geo(); ok(Math.abs(g2.ix - g0.ix) < 1e-6 && g2.dims.every((x, i) => Math.abs(x.p1.x - g0.dims[i].p1.x) < 1e-6), 'undo puts the block and its dimensions back in one step');
  // 6. the Mechanical page of the dimension style manager
  await T.typeCmd('DIMSTYLE'); await T.page.waitForTimeout(500);
  await T.page.click('[data-ds-act="mechanical"]'); await T.page.waitForTimeout(250);
  ok(await T.page.locator('[data-ds-mech="fmt"]').isVisible(), 'the Mechanical page opens in the Dimension Style Manager');
  await T.page.selectOption('[data-ds-mech="fmt"]', 'c'); await T.page.selectOption('[data-ds-mech="dec"]', '1'); await T.page.check('[data-ds-mech="count"]');
  await shot('6-mechanical-page');
  await T.page.click('[data-ds-mech-ok]'); await T.page.waitForTimeout(250);
  await T.page.click('[data-ds-act="compare"]'); await T.page.waitForTimeout(250);
  const cmpText = await T.page.locator('[data-ds-diff]').innerText();
  ok(/C and the distance/i.test(cmpText), 'Compare shows the chamfer note settings', cmpText);
  await T.page.click('[data-ds-close]'); await T.page.waitForTimeout(300);
  const mech = await T.cc(() => window.cadcraft.doc.meta.mech);
  ok(mech && mech.fmt === 'c' && mech.dec === 1 && mech.count === true, 'the settings are kept with the drawing', JSON.stringify(mech));
  // 7. a chamfer between a line and an arc, with the count: C2 -> "4x C2"
  await T.cc(() => { const c = window.cadcraft, d = c.doc; d.load({ entities: [], layers: [{ name: '0' }] }); d.meta.mech = { fmt: 'c', mult: 'x', place: 'leader', count: true }; d.change('s', () => { d.add({ type: 'arc', layer: '0', cx: 0, cy: 10, r: 10, a0: Math.PI, a1: 1.5 * Math.PI }); d.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 2, y2: 2 }); d.add({ type: 'line', layer: '0', x1: 2, y1: 2, x2: 2, y2: 12 }); }); c.host.zoomWindow({ x: -12, y: -5 }, { x: 20, y: 20 }); });
  await T.page.waitForTimeout(300);
  await T.typeCmd('CHAMFERNOTE'); await T.page.waitForTimeout(250);
  await T.clickAt(1, 1); await T.page.waitForTimeout(400);
  console.log('count prompt:', await T.prompt());
  await T.page.keyboard.type('4'); await T.key('Enter'); await T.page.waitForTimeout(500);
  n = await notes(); console.log('line-arc notes', JSON.stringify(n));
  ok(n.length === 1 && n[0].s === '4x C2', 'a chamfer between a line and an arc: the note reads "4x C2"', JSON.stringify(n));
  await shot('7-line-arc-note');
  const menu = await T.cc(() => !!document.querySelector('[data-cmd="CHAMFERNOTE"]'));
  ok(menu, 'Annotate has a Chamfer note button/menu entry');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
