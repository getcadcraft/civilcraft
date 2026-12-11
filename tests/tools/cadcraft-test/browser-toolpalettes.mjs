#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** Tool palettes (0.14 MW.238) in the lab app: the brief's six acceptance steps with a real mouse, then the right-click entry,
 *  a tool dragged into the drawing, the question before an imported command runs and a refused newer file.
 *  flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-toolpalettes.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { start, ok, finish } from './msg1206-harness.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw238-'));
const folder = path.join(dir, 'furniture');
fs.mkdirSync(folder);
const dxf = (w, h) => `0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n${w}\n21\n0\n0\nLINE\n8\n0\n10\n${w}\n20\n0\n11\n${w}\n21\n${h}\n0\nCIRCLE\n8\n0\n10\n${w / 2}\n20\n${h / 2}\n40\n${h / 4}\n0\nENDSEC\n0\nEOF\n`;
fs.writeFileSync(path.join(folder, 'chair.dxf'), dxf(10, 10));
fs.writeFileSync(path.join(folder, 'desk.dxf'), dxf(30, 15));
fs.writeFileSync(path.join(folder, 'shelf.dxf'), dxf(40, 8));

const H = await start('mw238', 'mw238');
const t0 = Date.now();
let T = null;
try {
  T = await H.open();
  const { page, cc, typeCmd, clickAt, screen, key, shot } = T;
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 });
  const ents = () => cc(() => [...window.cadcraft.doc.model.values()].map((e) => ({ ...e })));
  const set = () => cc(() => JSON.parse(localStorage.getItem('cadcraft.toolpalettes') || 'null'));
  const tools = () => cc(() => [...document.querySelectorAll('[data-tp-tool]')].map((b) => b.dataset.tpTool));
  const tabs = () => cc(() => [...document.querySelectorAll('[data-tp-tab]')].map((b) => b.textContent));
  const idle = () => wait(() => !window.cadcraft.engine.busy);
  const dlg = 'dialog.cc-ask[open]';
  const fill = async (values) => {
    await page.waitForSelector(dlg);
    await page.waitForTimeout(150);
    for (const [k, v] of Object.entries(values)) await page.fill(`${dlg} [data-tp-field="${k}"]`, v);
    await page.click(`${dlg} button[data-key="ok"]`);
    await page.waitForTimeout(200);
  };
  const menu = async (target, item) => { await page.click(target, { button: 'right' }); await page.click(`[data-tp-menu] [data-tp-item="${item}"]`); await page.waitForTimeout(200); };
  const dragFromDrawing = async (pick, to) => {   // select with a click, then drag the selected object out onto the panel
    await page.click('[data-cmd-input]'); await key('Escape'); await clickAt(pick.x, pick.y);
    const p = await screen(pick.x, pick.y);
    const box = await (await page.$(to)).boundingBox();
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    await page.mouse.move(p.x - 40, p.y + 10, { steps: 4 });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
  };

  // ---- 1 ----
  console.log('1. TOOLPALETTES, then drag a block and a hatch onto the tab');
  ok(!(await page.isVisible('[data-toolpal-sec]')), 'the panel is not shown until asked for');
  await typeCmd('TP');
  await wait(() => !document.querySelector('[data-toolpal-sec]').hidden);
  await page.waitForTimeout(300);
  ok(await page.isVisible('[data-tp-grid]') || await page.isVisible('[data-tp-empty]'), 'TP shows the panel');
  ok((await tabs()).join() === 'Tools' && (await tools()).length === 0 && await page.isVisible('[data-tp-empty]'), 'one empty tab', (await tabs()).join());
  await cc(() => {
    const d = window.cadcraft.doc;
    d.change('mw238', () => {
      d.addLayer({ name: 'A-FURN', color: 3 }); d.addLayer({ name: 'A-HATCH', color: 5 });
      d.defineBlock({ name: 'TABLE1', base: { x: 0, y: 0 }, entities: [{ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 40 }, { x: 0, y: 40 }] }, { type: 'circle', layer: '0', cx: 30, cy: 20, r: 12 }] });
      d.add({ type: 'insert', layer: 'A-FURN', block: 'TABLE1', x: 20, y: 200, sx: 1.5, sy: 1.5, rot: 0 });
      d.add({ type: 'hatch', layer: 'A-HATCH', color: null, solid: false, pattern: 'ANSI37', pscale: 4, pangle: 0, piso: true, loops: [[180, 180, 300, 180, 300, 300, 180, 300]] });
    });
  });
  await page.waitForTimeout(400);
  const before = await ents();
  await dragFromDrawing({ x: 20, y: 230 }, '[data-tp-body]');
  ok((await tools()).join() === 'TABLE1', 'the block reference dragged onto the tab is a tool', (await tools()).join() + ' sel=' + await cc(() => window.cadcraft.host.selection.size));
  await dragFromDrawing({ x: 240, y: 240 }, '[data-tp-body]');   // a hatch is picked inside its area
  ok((await tools()).join() === 'TABLE1,ANSI37', 'the hatch dragged onto the tab is a tool', (await tools()).join() + ' sel=' + await cc(() => [...window.cadcraft.host.selection].join()));
  ok(JSON.stringify(await ents()) === JSON.stringify(before), 'the drag moved nothing in the drawing');
  ok(await cc(() => [...document.querySelectorAll('[data-tp-tool] svg path')].every((p) => p.getAttribute('d').length > 10)) && await cc(() => document.querySelectorAll('[data-tp-tool] svg').length === 2), 'both have thumbnails');
  const first = (await set()).tabs[0].tools;
  ok(first[0].layer === 'A-FURN' && first[0].scale === 1.5 && first[1].layer === 'A-HATCH' && first[1].scale === 4, 'layer and scale taken from the objects', JSON.stringify(first.map((x) => [x.layer, x.scale])));
  await key('Escape');
  await shot('1-two-tools');

  // ---- 2 ----
  console.log('2. A new drawing: use both tools');
  await typeCmd('NEW');
  await page.waitForTimeout(800);
  await cc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await cc(() => window.cadcraft.host.zoomWindow({ x: -80, y: -80 }, { x: 420, y: 380 }));
  ok((await ents()).length === 0 && !(await cc(() => window.cadcraft.doc.blocks.has('TABLE1'))), 'the new drawing has neither the block nor the objects');
  await page.click('[data-tp-tool="TABLE1"]');
  await wait(() => window.cadcraft.engine.running === '_TPBLOCK' && window.cadcraft.engine.expects === 'point');
  await clickAt(50, 50);
  await idle();
  let e = (await ents()).find((x) => x.type === 'insert');
  ok(e && e.block === 'TABLE1' && e.layer === 'A-FURN' && e.sx === 1.5 && Math.abs(e.x - 50) < 2 && Math.abs(e.y - 50) < 2, 'a click on the tool and a point: the block is inserted on its layer at its scale', JSON.stringify(e));
  await cc(() => { const d = window.cadcraft.doc; d.change('box', () => d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 90, y: 100 }, { x: 150, y: 100 }, { x: 150, y: 180 }, { x: 90, y: 180 }] })); });
  await page.click('[data-tp-tool="ANSI37"]');
  await wait(() => window.cadcraft.engine.running === '_TPHATCH' && window.cadcraft.engine.expects === 'point');
  await page.waitForTimeout(600);   // the Hatch panel opens and the drawing area settles
  await clickAt(120, 140);   // left of the Hatch panel, which covers the right of the drawing area
  await page.waitForTimeout(300);
  await key('Enter');
  await idle();
  e = (await ents()).find((x) => x.type === 'hatch');
  ok(e && e.pattern === 'ANSI37' && e.pscale === 4 && e.layer === 'A-HATCH', 'the hatch tool inside a rectangle: its pattern, scale and layer', JSON.stringify(e && [e.pattern, e.pscale, e.layer]) + (e ? '' : ' ents=' + JSON.stringify((await ents()).map((x) => [x.type, x.layer])) + ' running=' + await cc(() => String(window.cadcraft.engine.running)) + ' log=' + await cc(() => (document.querySelector('[data-cc-history], .cc-history, #cmdhistory')?.textContent || '').slice(-300))));
  ok((await cc(() => window.cadcraft.doc.current.layer)) === '0', 'the current layer is as it was');
  await shot('2-used');

  // ---- 3 ----
  console.log('3. A command tool');
  await page.click('[data-tp-addcmd]');
  await fill({ name: 'Origin circle', macro: 'circle 0,0 5' });
  ok((await tools()).includes('Origin circle'), 'added');
  ok((await page.getAttribute('[data-tp-tool="Origin circle"]', 'title') || await page.getAttribute('[data-tp-tool="Origin circle"]', 'data-bs-original-title') || '').includes('circle 0,0 5'), 'its tooltip shows the command line');
  await page.click('[data-tp-tool="Origin circle"]');
  await wait(() => [...window.cadcraft.doc.model.values()].some((x) => x.type === 'circle'));
  await idle();
  e = (await ents()).find((x) => x.type === 'circle');
  ok(e.cx === 0 && e.cy === 0 && e.r === 5, 'one click draws the circle', JSON.stringify(e));

  // ---- 4 ----
  console.log('4. Rename, reorder, reload');
  await menu('[data-tp-tool="TABLE1"]', 'properties');
  await fill({ name: 'Table <&">' });
  await menu('[data-tp-tool="Origin circle"]', 'earlier');
  await menu('[data-tp-tool="Origin circle"]', 'earlier');
  await menu('[data-tp-tab]', 'rename');
  await fill({ name: 'Office' });
  await page.click('[data-tp-newtab]');
  await fill({ name: 'Second' });
  await menu('[data-tp-tab]:nth-child(2)', 'left');
  ok((await tabs()).join() === 'Second,Office', 'tabs renamed and reordered', (await tabs()).join());
  await page.click('[data-tp-tab]:nth-child(2)');
  await page.waitForTimeout(200);
  const order = (await tools()).join('|');
  ok(order === 'Origin circle|Table <&">|ANSI37', 'tools renamed and reordered', order);
  await page.dragAndDrop('[data-tp-tool="ANSI37"]', '[data-tp-tool="Origin circle"]');
  await page.waitForTimeout(300);
  ok((await tools()).join('|') === 'ANSI37|Origin circle|Table <&">', 'a tool dragged within the tab moves', (await tools()).join('|'));
  await page.click('[data-tp-size="list"]');
  await page.reload({ waitUntil: 'networkidle' });
  await wait(() => !!window.cadcraft?.commands && !document.querySelector('[data-toolpal-sec]').hidden);
  await page.waitForTimeout(800);
  await cc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await cc(() => window.cadcraft.host.zoomWindow({ x: -80, y: -80 }, { x: 420, y: 380 }));
  ok((await tabs()).join() === 'Second,Office' && (await tools()).join('|') === 'ANSI37|Origin circle|Table <&">' && (await set()).size === 'list', 'after a reload the tabs, tools, order, names and size are kept', (await tabs()).join() + ' ' + (await tools()).join('|'));
  await shot('4-reloaded');

  // ---- 5 ----
  console.log('5. Export, delete the tab, Import');
  await typeCmd('TP');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-tp-export]')]);
  const file = path.join(dir, dl.suggestedFilename());
  await dl.saveAs(file);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(/\.cctoolpalette$/.test(file) && json.version === 1 && json.tabs.length === 2 && json.tabs[1].tools.some((x) => x.kind === 'block' && x.def.blocks.length === 1), 'one .cctoolpalette file with the block inside', dl.suggestedFilename());
  await menu('[data-tp-tab]:nth-child(2)', 'delete');
  await page.click(`${dlg} button[data-key="go"]`);
  await page.waitForTimeout(300);
  ok((await tabs()).join() === 'Second', 'the tab is gone');
  const importFile = async (p) => {
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-tp-import]')]);
    await ch.setFiles(p);
    await page.waitForTimeout(500);
  };
  await importFile(file);
  if (await page.$(dlg)) await page.click(`${dlg} button[data-key="merge"]`);   // asked only when there are tools of one's own
  await page.waitForTimeout(400);
  if (await page.$(dlg)) console.log('  dialog still open: ' + await page.textContent(dlg));
  ok((await tabs()).join() === 'Second,Office' && (await tools()).length === 3, 'Import brings it back', (await tabs()).join() + ' ' + (await tools()).join('|'));
  await page.click('[data-tp-tool="Table <&\\">"]');
  await wait(() => window.cadcraft.engine.running === '_TPBLOCK' && window.cadcraft.engine.expects === 'point');
  await clickAt(100, 100);
  await idle();
  ok((await ents()).some((x) => x.type === 'insert' && x.block === 'TABLE1' && x.layer === 'A-FURN'), 'and the block inserts');
  // the imported command asks once
  const circles = async () => (await ents()).filter((x) => x.type === 'circle').length;
  const n0 = await circles();
  await page.click('[data-tp-tool="Origin circle"]');
  await page.waitForSelector(dlg);
  const asked = await page.textContent(dlg);
  ok(/This palette has 1 command tool\./.test(asked) && asked.includes('circle 0,0 5'), 'before an imported command runs: how many there are and the line', asked);
  await shot('5-trust');
  await page.click(`${dlg} button[data-key="cancel"]`);
  await page.waitForTimeout(400);
  ok((await circles()) === n0, 'Cancel runs nothing');
  await page.click('[data-tp-tool="Origin circle"]');
  await page.click(`${dlg} button[data-key="go"]`);
  await wait((n) => [...window.cadcraft.doc.model.values()].filter((x) => x.type === 'circle').length === n + 1, n0);
  await idle();
  await page.click('[data-tp-tool="Origin circle"]');
  await wait((n) => [...window.cadcraft.doc.model.values()].filter((x) => x.type === 'circle').length === n + 2, n0);
  ok(!(await page.$(dlg)), 'after a yes it does not ask again');
  await idle();
  // a newer file is refused
  const newer = path.join(dir, 'newer.cctoolpalette');
  fs.writeFileSync(newer, JSON.stringify({ ...json, version: 9 }));
  const kept = JSON.stringify((await set()).tabs);
  await importFile(newer);
  await page.waitForSelector(dlg);
  ok(/newer version of CadCraft/.test(await page.textContent(dlg)) && JSON.stringify((await set()).tabs) === kept, 'a file of a newer version is refused with a message, nothing changed');
  await page.click(`${dlg} button[data-key="cancel"]`);

  // ---- 6 ----
  console.log('6. A folder of three DXF files to a tab');
  await page.click('[data-tp-newtab]');
  await fill({ name: 'Furniture' });
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-tp-folder]')]);
  await ch.setFiles(folder);
  await wait(() => document.querySelectorAll('[data-tp-tool]').length >= 3);
  await page.waitForTimeout(400);
  const said = await page.textContent('[data-tp-status]');
  ok((await tools()).join() === 'chair,desk,shelf' && /: 3\. Drawings in the folder: 3\./.test(said), 'three tools, with the count said', (await tools()).join() + ' / ' + said);
  await page.click('[data-tp-size="large"]');
  await shot('6-folder');
  await page.click('[data-tp-tool="desk"]');
  await wait(() => window.cadcraft.engine.running === '_TPBLOCK' && window.cadcraft.engine.expects === 'point');
  await clickAt(200, 250);
  await idle();
  ok((await ents()).some((x) => x.type === 'insert' && x.block === 'desk'), 'a folder tool inserts its drawing as a block');

  console.log('and: drag a tool into the drawing, right-click an object, hide');
  const to = await screen(300, 300);
  const stage = await (await page.$('[data-over]')).boundingBox();
  await page.dragAndDrop('[data-tp-tool="chair"]', '[data-over]', { targetPosition: { x: to.x - stage.x, y: to.y - stage.y } });
  await wait(() => [...window.cadcraft.doc.model.values()].some((x) => x.type === 'insert' && x.block === 'chair'));
  await idle();
  e = (await ents()).find((x) => x.type === 'insert' && x.block === 'chair');
  ok(Math.abs(e.x - 300) < 3 && Math.abs(e.y - 300) < 3, 'a tool dragged into the drawing is placed where it is dropped', JSON.stringify([e.x, e.y]));
  await key('Escape');
  const at = await screen(305, 300);   // on the chair's first line
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForSelector('[data-tp-menu]');
  const items = await page.textContent('[data-tp-menu]');
  ok(/Add to a tool palette/.test(items) && /Second/.test(items) && /Furniture/.test(items), 'a right click on a block offers Add to a tool palette with the tabs', items);
  await shot('7-rightclick');
  await page.click('[data-tp-menu] [data-tp-item^="add-"]');
  await page.waitForTimeout(400);
  ok((await set()).tabs[0].tools.some((x) => x.block === 'chair'), 'chosen tab takes it');
  await page.click('[data-tp-close]');
  await page.waitForTimeout(200);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForTimeout(300);
  ok(!(await page.$('[data-tp-menu]')) && !(await page.isVisible('[data-toolpal-sec]')), 'hidden: a right click is as it was before');
  await key('Escape');
} catch (err) {
  if (T) console.log(await T.cc(() => JSON.stringify({ running: window.cadcraft.engine.running, expects: window.cadcraft.engine.expects, dlg: document.querySelector('dialog[open]')?.textContent.slice(0, 200), history: document.querySelector('.cc-history')?.textContent.slice(-500) })).catch(String));
  ok(false, 'the run finished', String(err?.stack || err));
} finally {
  await H.done();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`run ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
finish();
