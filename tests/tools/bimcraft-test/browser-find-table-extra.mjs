#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.558 and MW.610 (second part): the Material column, a pinned element's row, and found elements of another open model shown gray with their reason, in /lab/bimcraft.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-find-table-extra.mjs   (as root) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw610x', 'mw610x');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const heads = () => page.evaluate(() => [...document.querySelectorAll('[data-ftb-sort]')].map((b) => b.dataset.ftbSort));
try {
  await T.load();
  const cls = await page.evaluate(() => { const e = window.bimcraftLive.editor; return e ? true : false; });
  ok(cls, 'the fixture model is open');
  const found = async (c) => { await page.evaluate((v) => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: v }], 'all'), c); await page.waitForTimeout(600); return page.evaluate(() => !!document.querySelector('button[data-find-table]:not([disabled])')); };
  let useCls = null;
  for (const c of ['IfcWall', 'IfcWallStandardCase', 'IfcDoor', 'IfcSlab']) { if (await found(c)) { await page.click('button[data-find-table]'); await page.waitForTimeout(500); if (await page.locator('tr[data-ftb-row]').count()) { useCls = c; break; } } }
  ok(useCls, 'Find then Table lists elements: ' + useCls);
  console.log('== 1. the Material column');
  await page.click('[data-ftb-cols]');
  await page.fill('[data-ftb-colsearch]', 'Material');
  ok(await page.locator('[data-ftb-col="Material"]').count() === 1, 'the chooser offers Material');
  await page.check('[data-ftb-col="Material"]');
  await page.click('[data-ftb-cols]');
  const h = await heads();
  const mi = h.indexOf('Material');
  ok(mi >= 0, 'Material column is shown', h);
  const mats = await page.evaluate((c) => [...document.querySelectorAll(`[data-ftb-cell$=":${c}"]`)].map((x) => x.textContent), mi);
  console.log('   materials: ' + JSON.stringify(mats.slice(0, 4)));
  ok(mats.length > 0 && mats.some((x) => x.length > 0), 'elements show their material names', mats);
  const g = await page.locator(`[data-ftb-cell="0:${mi}"]`).evaluate((td) => ({ cls: td.className, title: td.title }));
  // MW.558: a single material is typed here; a layered element's cell is gray and says so
  if (/bc-ft-gray/.test(g.cls)) {
    ok(/layers|material|type/i.test(g.title), 'a gray Material cell says why', g);
    await page.locator(`[data-ftb-cell="0:${mi}"]`).click(); await page.keyboard.press('F2');
    ok(await page.locator('[data-ftb-input]').count() === 0, 'F2 on it opens nothing');
  }
  await shot('01-material');
  console.log('== 2. a pinned element');
  const guid0 = await page.evaluate(() => document.querySelector('tr[data-ftb-row]').dataset.ftbRow);
  await page.evaluate(async (g) => { const P = await import('/assets/apps/bimcraft/dev/pin.js'); await window.bimcraftRes.api.commit(P.setPinned([g], true)); }, guid0);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.bimcraftFindTable.refresh());
  ok(await page.locator('tr[data-ftb-row] [data-ftb-pin]').count() === 1, 'the pinned element\'s row carries the pin mark');
  const pt = await page.locator('tr[data-ftb-row] th:has([data-ftb-pin])').getAttribute('title');
  ok(/Pinned/.test(pt || ''), 'and says what it means', pt);
  await shot('02-pinned');
  console.log('== 3. an element of another open model');
  await page.click('[data-ftb-close]');
  const { fixtureIfc } = T;
  await page.setInputFiles('[data-model-input]', { name: 'second.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(fixtureIfc({ shift: 100000, rev: 'b' })) });
  await page.waitForFunction(() => window.bimcraftModels.list().length === 2, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  // Find searches the model being edited; a key of another model (a script, a selection) comes in through open({ keys })
  ok(await found(useCls), 'Find again');
  const res = await page.evaluate(async () => {
    const { KEY_SPAN } = await import('/assets/apps/bimcraft/dev/ifc-model.js');
    const own = [...document.querySelector('[data-canvas]').viewer.selection].slice(0, 3), mi = window.bimcraftModels.list()[1].mi;
    window.bimcraftFindTable.open({ keys: [...own, ...own.map((k) => mi * KEY_SPAN + k)], name: '' });
    return { own: own.length, mi };
  });
  console.log('   keys ' + JSON.stringify(res));
  await page.waitForTimeout(800);
  const lockedRows = await page.evaluate(() => [...document.querySelectorAll('tr[data-ftb-row^="m:"]')].length);
  const n = await page.locator('tr[data-ftb-row]').count();
  console.log('   rows ' + n + ', of the other model ' + lockedRows);
  ok(lockedRows > 0 && n > lockedRows, 'found elements of the second model are rows too', { n, lockedRows });
  const lc = await page.locator('tr[data-ftb-row^="m:"] td').first().evaluate((td) => ({ cls: td.className, title: td.title }));
  ok(/bc-ft-gray/.test(lc.cls) && /second\.ifc/.test(lc.title), 'their cells are gray and name the model', lc);
  await page.locator('tr[data-ftb-row^="m:"] td').first().click(); await page.keyboard.press('F2');
  ok(await page.locator('[data-ftb-input]').count() === 0, 'a gray cell cannot be typed in');
  ok(await page.locator('tr[data-ftb-row]:not([data-ftb-row^="m:"]) td.bc-cell-edit').count() > 0, 'the active model\'s cells are still typable');
  await page.locator('tr[data-ftb-row^="m:"] td').nth(1).click(); await page.waitForTimeout(1200);
  ok(await page.locator('tr[data-ftb-row^="m:"].is-picked').count() >= 1, 'a click on such a row picks the element in the view (no error)');
  await shot('03-other-model');
  await sizesAndMaterial();
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();

/** MW.558: material and element sizes typed in the table, the acceptance list: a house drawn through the model operations, then everything typed, pasted and clicked. */
async function sizesAndMaterial() {
  console.log('== MW.558: material and sizes');
  await T.newPlan();
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); });
  await T.newPlan();
  const M = '/assets/apps/bimcraft/dev/';
  await page.evaluate(async (M) => {
    const [O, FL, C, F] = await Promise.all(['model-ops.js', 'model-floors.js', 'model-columns.js', 'family-ops.js'].map((f) => import(M + f)));
    const api = window.bimcraftRes.api, st = window.bimcraftPlan.state.data.levels[0].guid;
    const P = [[0, 0], [12000, 0], [12000, 8000], [0, 8000]];
    await api.commit(O.drawWalls({ storey: st, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'concrete-200', height: 3000, extSide: 'right' }));
    await api.commit(FL.placeDrawnFloor({ storey: st, points: P }));
    await api.commit(C.placeColumns({ storey: st, points: [[3000, 3000], [6000, 3000]] }));
    for (const x of [2000, 4000]) await api.commit(F.placeFamily({ storey: st, family: 'fam-chair', x, y: 5000 }));
  }, M);
  await T.settled(); await page.waitForTimeout(1500);
  const ids = await page.evaluate(async (M) => {
    const [MW, W, FL, C, F] = await Promise.all(['model-write.js', 'model-walls.js', 'model-floors.js', 'model-columns.js', 'family-ops.js'].map((f) => import(M + f)));
    const e = window.bimcraftLive.editor, w = new MW.ModelWriter(e.W, e.api, e.mid);
    return { walls: W.readWalls(w).map((x) => x.guid), slab: FL.readDrawnFloors(w)[0]?.guid, cols: C.readColumns(w).map((x) => x.guid), chairs: F.readFamilyElements(w).map((x) => x.guid) };
  }, M);
  ok(ids.walls.length === 4 && ids.slab && ids.cols.length === 2 && ids.chairs.length === 2, 'four walls, a slab, two columns, two chairs', ids);
  const COLS = ['Material', 'Size.Height', 'Size.Thickness', 'Size.Width', 'Size.Depth'];
  const openTable = async () => {
    await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcWall' }, { field: 'cls', op: 'is', value: 'IfcWallStandardCase' }, { field: 'cls', op: 'is', value: 'IfcSlab' }, { field: 'cls', op: 'is', value: 'IfcColumn' }, { field: 'cls', op: 'is', value: 'IfcFurniture' }], 'any'));
    await page.waitForTimeout(900);
    await page.click('button[data-find-table]');
    await page.waitForSelector('[data-ftb-panel]:not([hidden]) [data-ftb-grid]');
  };
  await openTable();
  ok(await page.locator('tr[data-ftb-row]').count() === 9, 'Find, then Table: nine rows', await page.locator('tr[data-ftb-row]').count());
  await page.click('[data-ftb-cols]');
  for (const c of COLS) { await page.fill('[data-ftb-colsearch]', ''); const box = page.locator(`[data-ftb-col="${c}"]`); if (await box.count()) await box.check(); }
  await page.click('[data-ftb-cols]');
  const h = await heads();
  ok(COLS.every((c) => h.includes(c)), 'the chooser adds Material, Height, Thickness, Width, Depth', h);
  await shot('10-columns');
  const ci = async (col) => (await heads()).indexOf(col);
  const td = async (g, col) => page.locator(`tr[data-ftb-row="${g}"] td`).nth(await ci(col));
  const val = async (g, col) => (await td(g, col)).textContent();
  const line = () => page.evaluate(() => document.querySelector('[data-ftb-line]').textContent);
  const clearLine = () => page.evaluate(() => { document.querySelector('[data-ftb-line]').textContent = ''; });
  const answered = () => page.waitForFunction(() => /changed|not written/.test(document.querySelector('[data-ftb-line]')?.textContent || ''), null, { timeout: 90000 }).then(() => T.settled()).then(() => page.waitForTimeout(600));
  const type = async (g, col, text, answer = null) => {
    await clearLine();
    await (await td(g, col)).dblclick();
    await page.fill('[data-ftb-input]', text); await page.keyboard.press('Enter');
    let asked = '';
    if (answer) { await page.waitForSelector('dialog[data-ftb-ask]'); asked = await page.locator('dialog[data-ftb-ask]').innerText(); await shot('ask-' + answer + '-' + col.replace('.', '-')); await page.click(`[data-ftb-ask-${answer}]`); }
    await answered();
    return asked;
  };
  const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(800); await T.settled(); await page.evaluate(() => window.bimcraftFindTable.refresh()); };

  console.log('== 2. material on a column, fill down, Undo');
  const before = [await val(ids.cols[0], 'Material'), await val(ids.cols[1], 'Material')];
  await (await td(ids.cols[0], 'Material')).dblclick();
  const opts = await page.evaluate(() => [...document.querySelectorAll('[data-ftb-materials] option')].map((o) => o.value));
  ok(opts.includes('Concrete') && opts.length > 5, 'the value box suggests the project materials', opts.slice(0, 5));
  await page.keyboard.press('Escape');
  const asked = await type(ids.cols[0], 'Material', 'Oak glulam', 'element');
  ok(/2 elements share/.test(asked) && await val(ids.cols[0], 'Material') === 'Oak glulam' && await val(ids.cols[1], 'Material') === before[1], 'a new name makes a material; asked once; this column only', [asked, await line()]);
  // the two columns are next to each other in the list: pick the pair and fill down
  const order = await page.evaluate(() => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => r.dataset.ftbRow));
  const pair = ids.cols.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
  if (pair[0] !== ids.cols[0]) await type(pair[0], 'Material', 'Oak glulam', 'element');
  await clearLine();
  await (await td(pair[0], 'Material')).click(); await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Control+d');
  if (await page.waitForSelector('dialog[data-ftb-ask]', { timeout: 4000 }).catch(() => null)) await page.click('[data-ftb-ask-element]');
  await answered();
  ok(await val(pair[1], 'Material') === 'Oak glulam', 'filled down', [await val(pair[1], 'Material'), await line()]);
  await shot('11-material');
  await undo();
  if (pair[0] !== ids.cols[0]) await undo();
  ok(await val(ids.cols[1], 'Material') === before[1], 'Undo takes the fill back', await val(ids.cols[1], 'Material'));
  await undo();
  ok(await val(ids.cols[0], 'Material') === before[0], 'and the typed one', await val(ids.cols[0], 'Material'));

  console.log('== 3. a wall\'s height and thickness');
  const w0 = ids.walls[0];
  await type(w0, 'Size.Height', '3200');
  ok(await val(w0, 'Size.Height') === '3200' && await val(ids.walls[1], 'Size.Height') === '3000', 'one wall is 3200 high', await line());
  const t = await type(w0, 'Size.Thickness', '250', 'element');
  ok(/4 walls share/.test(t) && await val(w0, 'Size.Thickness') === '250' && await val(ids.walls[1], 'Size.Thickness') === '200', 'a shared wall type asks; this wall only', [t, await line()]);
  await (await td(w0, 'Name')).click(); await page.waitForTimeout(1500);
  const props = await page.evaluate(() => ({ h: document.querySelector('[data-mp-height]')?.value, t: document.querySelector('[data-mp-thick]')?.value ?? document.querySelector('[data-mp-thick]')?.textContent }));
  ok(props.h === '3200' && props.t === '250', 'Properties shows 3200 and 250', props);
  const geom = await page.evaluate(async ([M, g]) => {
    const [MW, W] = await Promise.all(['model-write.js', 'model-walls.js'].map((f) => import(M + f)));
    const e = window.bimcraftLive.editor, v = document.querySelector('[data-canvas]').viewer;
    const x = W.readWalls(new MW.ModelWriter(e.W, e.api, e.mid)).find((q) => q.guid === g);
    const box = v.keyBounds([window.bimcraftRes.api.kb() + x.id]);
    return { h: x.height, t: x.t, box: box ? JSON.parse(JSON.stringify(box)) : null };
  }, [M, w0]);
  console.log('   3D ' + JSON.stringify(geom));
  ok(Math.abs(geom.h - 3200) < 0.5 && Math.abs(geom.t - 250) < 0.5, 'the model has it');
  const dim = geom.box ? [0, 1, 2].map((i) => geom.box.max[i] - geom.box.min[i]) : [0, 0, 0];   // viewer metres, y up
  ok(Math.abs(dim[1] - 3.2) < 0.005 && Math.abs(Math.min(dim[0], dim[2]) - 0.25) < 0.005, 'the 3D view has it: 3.2 m high, 0.25 m thick', dim);
  await shot('12-wall');

  console.log('== 4. column section, slab thickness, 0 and text');
  await type(ids.cols[0], 'Size.Width', '400');
  await type(ids.cols[0], 'Size.Depth', '500');
  await type(ids.slab, 'Size.Thickness', '250');
  ok(await val(ids.cols[0], 'Size.Width') === '400' && await val(ids.cols[0], 'Size.Depth') === '500' && await val(ids.slab, 'Size.Thickness') === '250', 'section 400 x 500, slab 250', await line());
  await type(ids.cols[0], 'Size.Width', '0');
  const l0 = await line();
  ok(/0 changed/.test(l0) && /more than zero/.test(l0) && await val(ids.cols[0], 'Size.Width') === '400', '0 is refused in words', l0);
  await type(ids.cols[0], 'Size.Width', 'wide');
  const l1 = await line();
  ok(/not a length/.test(l1), 'text is refused in words', l1);
  const size = await type(ids.chairs[0], 'Size.Width', '600', 'element');
  ok(/2 placed elements/.test(size) && await val(ids.chairs[0], 'Size.Width') === '600' && await val(ids.chairs[1], 'Size.Width') === '450', 'a chair: asked, this one only', [size, await line()]);
  await shot('13-sizes');

  console.log('== 5. paste a block of heights, save the IFC, reopen');
  const wallOrder = await page.evaluate((ws) => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => r.dataset.ftbRow).filter((g) => ws.includes(g)), ids.walls);
  await clearLine();
  await (await td(wallOrder[0], 'Size.Height')).evaluate((el, text) => { const dt = new DataTransfer(); dt.setData('text/plain', text); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, '3100\n3300\n3400\n3500');
  await answered();
  const pasted = [];
  for (const g of wallOrder) pasted.push(await val(g, 'Size.Height'));
  ok(pasted.join() === '3100,3300,3400,3500' && /4 changed/.test(await line()), 'the pasted heights are in, one change', [pasted, await line()]);
  const snapshot = () => page.evaluate(() => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => r.dataset.ftbRow + '|' + [...r.querySelectorAll('td')].map((x) => x.textContent).join('|')).sort().join('\n'));
  const was = await snapshot();
  const bytes = await page.evaluate(() => { const e = window.bimcraftLive.editor; return Array.from(e.api.SaveModel(e.mid)); });
  await T.load(Uint8Array.from(bytes), 'sizes.ifc');
  await openTable();
  await page.click('[data-ftb-cols]');
  for (const c of COLS) { const box = page.locator(`[data-ftb-col="${c}"]`); if (await box.count()) await box.check(); }
  await page.click('[data-ftb-cols]');
  const now = await snapshot();
  ok(now === was, 'saved IFC reopened: the same table', { was: was.split('\n')[0], now: now.split('\n')[0] });
  await shot('14-reopened');

  console.log('== 6. CSV out, change a material and a height, read it back');
  const dl = page.waitForEvent('download', { timeout: 30000 });
  await page.click('[data-ftb-csv]');
  const fs = await import('node:fs');
  let csv = fs.readFileSync(await (await dl).path(), 'utf8');
  const rows = csv.split(/\r?\n/);
  const headRow = rows[0].replace(/^﻿/, '').split(',');
  ok(COLS.every((c) => headRow.includes(c)), 'the file carries the new columns', headRow);
  const setCell = (g, col, v) => { const i = rows.findIndex((r) => r.startsWith(g + ',')); const cells = rows[i].split(','); cells[headRow.indexOf(col)] = v; rows[i] = cells.join(','); };
  setCell(ids.walls[1], 'Size.Height', '3700');
  setCell(ids.cols[0], 'Material', 'Render');
  await page.setInputFiles('[data-propsheet-file]', { name: 'back.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\r\n')) });
  await page.waitForSelector('dialog.bc-propsheet [data-propsheet-counts]');
  const will = await page.locator('dialog.bc-propsheet [data-will]').getAttribute('data-will');
  const skipped = await page.locator('dialog.bc-propsheet [data-skipped]').getAttribute('data-skipped');
  ok(will === '2' && skipped === '0', 'the report: two changes, nothing skipped', { will, skipped });
  await shot('15-report');
  await page.click('[data-propsheet-apply]');
  // (the reopened file has no plan view open, so wait on the dialog, not on the plan)
  await page.waitForSelector('dialog.bc-propsheet', { state: 'detached', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  console.log('   after apply', await page.evaluate(() => ({ open: !!document.querySelector('dialog.bc-propsheet[open]'), status: document.querySelector('[data-status]')?.textContent })));
  await page.evaluate(() => window.bimcraftFindTable.refresh());
  ok(await val(ids.walls[1], 'Size.Height') === '3700' && await val(ids.cols[0], 'Material') === 'Render', 'read back into the model', [await val(ids.walls[1], 'Size.Height'), await val(ids.cols[0], 'Material')]);
  await shot('16-back');
}
