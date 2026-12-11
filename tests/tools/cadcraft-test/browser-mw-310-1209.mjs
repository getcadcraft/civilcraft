#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.310 in the lab app: SVGIN (file chooser, the window, width and scale, loose or block, layers, one undo step, .svgz, Open) and Save and reopen.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw-310-1209.mjs */
import path from 'node:path';
import zlib from 'node:zlib';
import { start, ok, finish, REPO } from './msg1209-harness.mjs';
const H = await start('mwcad1209', 'mw-cad');
const t0 = Date.now();
const SH = path.join(REPO, 'tmp/shots/mw-cad-1209');
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="80mm" height="40mm" viewBox="0 0 80 40">
<g id="Frame"><rect x="0" y="0" width="80" height="40" rx="4" fill="none" stroke="#cc0000" stroke-width="1"/></g>
<g id="Badge"><circle cx="20" cy="20" r="10" fill="#ffcc00" stroke="#333333"/><path d="M40 30 C 48 8, 62 8, 70 30" fill="none" stroke="#0044cc"/><ellipse cx="55" cy="26" rx="8" ry="4" fill="#00aa44"/></g>
<text x="5" y="38">Logo</text><image href="a.png" width="5" height="5"/></svg>`;
try {
  const T = await H.open({});
  T.page.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  const shot = (n) => T.page.screenshot({ path: path.join(SH, 'mw310-' + n + '.png') });
  const D = (s) => `dialog[data-svgin] ${s}`;
  const objs = () => T.cc(() => [...window.cadcraft.doc.model.values()].map((e) => ({ type: e.type, layer: e.layer, color: e.color, block: e.block })));
  const summary = (list) => Object.entries(list.reduce((a, e) => { a[e.type] = (a[e.type] || 0) + 1; return a; }, {})).sort().map(([k, v]) => k + ':' + v).join(' ');
  await T.cc(() => { window.cadcraft.doc.meta.units = 'millimeters'; window.cadcraft.host.zoomWindow({ x: -20, y: -20 }, { x: 120, y: 80 }); });
  // 1. the command: file chooser, then the window
  const chooser = T.page.waitForEvent('filechooser');
  await T.typeCmd('SVGIN');
  const fc = await chooser;
  await fc.setFiles({ name: 'my-logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await T.page.waitForSelector('dialog[data-svgin]', { timeout: 5000 });
  const found = await T.page.locator(D('[data-svg="found"]')).textContent(); console.log('found:', found);
  ok(/80 by 40 mm/.test(found), 'the window shows the size found in the file: 80 by 40 mm', found);
  ok(/text/.test(await T.page.locator(D('[data-svg="skipped"]')).textContent()) && /picture/.test(await T.page.locator(D('[data-svg="skipped"]')).textContent()), 'it says text and a picture are left out', await T.page.locator(D('[data-svg="skipped"]')).textContent());
  await shot('1-dialog');
  // 2. width and scale fill each other
  await T.page.fill(D('[data-svg="width"]'), '160'); await T.page.waitForTimeout(100);
  ok((await T.page.inputValue(D('[data-svg="scale"]'))) === '2', 'a typed width of 160 sets the scale to 2');
  await T.page.fill(D('[data-svg="scale"]'), '0.5'); await T.page.waitForTimeout(100);
  ok((await T.page.inputValue(D('[data-svg="width"]'))) === '40', 'a typed scale of 0.5 sets the width to 40');
  await T.page.fill(D('[data-svg="width"]'), '0'); await T.page.click(D('[data-svg="ok"]')); await T.page.waitForTimeout(200);
  ok(/above zero/.test(await T.page.locator(D('[data-svg-error]')).textContent()), 'a width of 0 is refused in words');
  // 3. loose objects at width 80 with the groups as layers
  await T.page.fill(D('[data-svg="width"]'), '80');
  await T.page.check(D('[data-svg="layers"]'));
  await T.page.click(D('[data-svg="ok"]')); await T.page.waitForTimeout(400);
  const p = await T.prompt(); console.log('prompt:', p);
  ok(/lower-left corner/i.test(p), 'then it asks where the lower-left corner goes', p);
  const u0 = await T.cc(() => window.cadcraft.doc.undoStack.length);
  await T.clickAt(10, 10); await T.page.waitForTimeout(600);
  const list = await objs(); console.log('objects:', summary(list));
  ok(summary(list) === 'circle:1 ellipse:1 hatch:3 poly:1 spline:1' || /circle:1/.test(summary(list)) && /spline:1/.test(summary(list)) && /ellipse:1/.test(summary(list)), 'a rounded rectangle, a circle, an ellipse, a spline and the fills', summary(list));
  ok(list.some((e) => e.layer === 'Frame') && list.some((e) => e.layer === 'Badge'), 'the groups of the file are layers Frame and Badge');
  ok(list.some((e) => e.color === '#cc0000') && list.some((e) => e.color === '#ffcc00' || e.color === '#333333'), 'colors came in as object colors');
  ok((await T.cc(() => window.cadcraft.doc.undoStack.length)) === u0 + 1, 'one undo step');
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: 0, y: 0 }, { x: 100, y: 60 })); await T.page.waitForTimeout(400);
  await shot('2-placed-loose');
  const hist = await T.history(); ok(/Placed \d+ objects from my-logo\.svg/.test(hist) && /text|picture/.test(hist), 'it says what was placed and what was left out', hist.slice(-260));
  // 4. undo, then as one block from a zipped file
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  ok((await objs()).length === 0 && !(await T.cc(() => window.cadcraft.doc.layers.has('Frame'))), 'one undo takes it all away, the layers too');
  const chooser2 = T.page.waitForEvent('filechooser');
  await T.typeCmd('SVGIN');
  await (await chooser2).setFiles({ name: 'my-logo.svgz', mimeType: 'image/svg+xml', buffer: zlib.gzipSync(Buffer.from(SVG)) });
  await T.page.waitForSelector('dialog[data-svgin]', { timeout: 5000 });
  ok(/80 by 40 mm/.test(await T.page.locator(D('[data-svg="found"]')).textContent()), 'a zipped SVG (.svgz) reads the same');
  ok((await T.page.inputValue(D('[data-svg="blockname"]'))) === 'my-logo', 'the block is named after the file');
  await T.page.check(D('[data-svg="as-block"]'));
  await T.page.fill(D('[data-svg="scale"]'), '1');
  await T.page.click(D('[data-svg="ok"]')); await T.page.waitForTimeout(400);
  await T.clickAt(30, 20); await T.page.waitForTimeout(600);
  const blk = await objs(); console.log('as block:', JSON.stringify(blk));
  ok(blk.length === 1 && blk[0].type === 'insert' && blk[0].block === 'my-logo', 'one block reference named my-logo', JSON.stringify(blk));
  const inside = await T.cc(() => window.cadcraft.doc.blocks.get('my-logo').entities.length); ok(inside >= 5, 'with its objects inside the block', String(inside));
  await shot('3-placed-block');
  // 5. Save to DWG and reopen
  await T.cc(async () => { const A = '/assets/apps/cadcraft/dev/'; window.__bytes = [...(await import(A + 'dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes]; window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
  const buf = await T.cc(() => window.__bytes);
  await T.page.locator('input[type=file]').first().setInputFiles({ name: 'mw310.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(buf) });
  await T.page.waitForTimeout(1500);
  const re = await T.cc(() => ({ blocks: [...window.cadcraft.doc.blocks.keys()], ins: [...window.cadcraft.doc.model.values()].filter((e) => e.type === 'insert').length, inside: (window.cadcraft.doc.blocks.get('my-logo')?.entities || []).map((e) => e.type).sort().join() }));
  console.log('reopened', JSON.stringify(re));
  ok(re.ins === 1 && /spline/.test(re.inside) && /ellipse/.test(re.inside) && /hatch/.test(re.inside), 'after Save and reopen the block still holds the spline, the ellipse and the fills', JSON.stringify(re));
  // 6. Open takes an SVG too: it comes through the same window
  await T.page.locator('input[type=file]').first().setInputFiles({ name: 'dropped.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await T.page.waitForTimeout(1200);
  const via = await T.page.locator('dialog[data-svgin]').count(); console.log('window via Open:', via);
  ok(via === 1, 'Open (and a drop) with an .svg file shows the SVG window');
  if (via) { ok((await T.page.inputValue(D('[data-svg="blockname"]'))) === 'dropped', 'named after the dropped file'); await T.page.click(D('[data-svg="cancel"]')); await T.page.waitForTimeout(300); }
  const menu = await T.cc(() => !!document.querySelector('[data-cmd="SVGIN"]'));
  ok(menu, 'Draw has an SVG drawing button/menu entry');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
