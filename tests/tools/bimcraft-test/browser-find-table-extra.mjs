#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.558 and MW.610 (second part): the Material column, a pinned element's row, and found elements of another open model shown gray with their reason, in /lab/bimcraft.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-find-table-extra.mjs   (as root) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mw610x', 'mw610x');
const { page, ok, shot } = T;
page.setDefaultTimeout(90000);
const heads = () => page.evaluate(() => [...document.querySelectorAll('[data-ftb-sort]')].map((b) => b.dataset.ftbSort));
const ONLY_REPLACE = process.argv.includes('--replace');   // MW.1022's part alone
try {
  if (ONLY_REPLACE) { await replaceSection(); await T.finish(); }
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
  await replaceSection();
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

/** MW.1022: find and replace in the table's text cells, the acceptance list: 14 doors D-01 to D-14 on level 1, two on level 2. */
async function replaceSection() {
  console.log('== MW.1022: Replace');
  const M = '/assets/apps/bimcraft/dev/';
  await T.newPlan();
  await page.evaluate(async (M) => {
    const O = await import(M + 'model-ops.js');
    const api = window.bimcraftRes.api;
    const S = await import(M + 'model-site.js');
    if (O.snapshotModel(window.bimcraftLive.editor).levels.length < 2) await api.commit(S.addLevels({ elevations: [3000], height: 3000 }));
    const lv = O.snapshotModel(window.bimcraftLive.editor).levels;
    for (const [n, l] of [[14, lv[0].guid], [2, lv[1].guid]]) {
      const dy = n === 2 ? 20000 : 0;
      const P = [[0, dy], [32000, dy], [32000, dy + 8000], [0, dy + 8000]];
      const nBefore = O.snapshotModel(window.bimcraftLive.editor).walls.length;
      let cerr = '', cr; try { cr = await api.commit(O.drawWalls({ storey: l, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 3000, extSide: 'right' })); } catch (x) { cerr = String(x?.message || x); }
      await new Promise((r) => setTimeout(r, 2500));   // the commit is queued: let the model finish updating before reading it
      const e = window.bimcraftLive.editor, snap = O.snapshotModel(e);
      const south = snap.walls.slice(nBefore).filter((w) => Math.abs(w.a[1] - dy) < 1 && Math.abs(w.b[1] - dy) < 1).pop();
      if (!south) throw new Error('no south wall: ' + JSON.stringify({ cerr, status: document.querySelector('[data-status]')?.textContent, cr: JSON.stringify(cr)?.slice(0, 300), lv: lv.map((x) => x.guid), l, nBefore, n: snap.walls.length, w: snap.walls.slice(-4).map((w) => ({ a: w.a, b: w.b, s: w.storey })) }));
      for (let i = 0; i < n; i++) { await api.commit(O.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 1000 + i * 2100, face: 'left' })); await new Promise((r) => setTimeout(r, 250)); }
    }
  }, M);
  await T.settled(); await page.waitForTimeout(1500);
  const FR = 'Pset_DoorCommon.FireRating';
  const openDoors = async () => {
    await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }], 'all'));
    await page.waitForTimeout(900);
    await page.click('button[data-find-table]');
    await page.waitForSelector('[data-ftb-panel]:not([hidden]) [data-ftb-grid]');
  };
  const addCol = async (id) => { await page.click('[data-ftb-cols]'); await page.fill('[data-ftb-colsearch]', id.split('.').pop()); await page.check(`[data-ftb-col="${id}"]`); await page.click('[data-ftb-cols]'); };
  await openDoors();
  ok(await page.locator('tr[data-ftb-row]').count() === 16, 'sixteen doors', await page.locator('tr[data-ftb-row]').count());
  await addCol(FR);
  const col = (id) => page.evaluate((id) => [...document.querySelectorAll('[data-ftb-sort]')].findIndex((b) => b.dataset.ftbSort === id), id);
  const values = async (id) => { const c = await col(id); return page.evaluate((c) => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => r.querySelectorAll('td')[c].textContent), c); };
  const paste = async (id, list) => {
    const c = await col(id);
    await page.locator(`[data-ftb-cell="0:${c}"]`).evaluate((el, text) => { const dt = new DataTransfer(); dt.setData('text/plain', text); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, list.join('\n'));
    await T.settled(); await page.waitForTimeout(900);
  };
  // level 1 first: sorted by Level, then given their marks in row order
  await page.click('[data-ftb-sort="Storey"]');
  const num = (i) => String(i + 1).padStart(2, '0');
  await paste('Mark', Array.from({ length: 16 }, (_, i) => (i < 14 ? 'D-' + num(i) : 'E-' + num(i))));
  let marks = await values('Mark');
  ok(marks.slice(0, 14).every((m) => /^D-\d\d$/.test(m)) && marks[0] === 'D-01' && marks[13] === 'D-14', 'marks D-01 to D-14', marks);

  const line = () => page.evaluate(() => document.querySelector('[data-ftb-line]').textContent);
  const cnt = async () => { await page.waitForTimeout(700); return page.evaluate(() => document.querySelector('[data-ftr-count]').textContent); };
  const fill = async (find, rep, c = '', { cs = false, whole = false } = {}) => {
    await page.fill('[data-ftr-find]', find); await page.fill('[data-ftr-with]', rep); await page.selectOption('[data-ftr-col]', c);
    await page.setChecked('[data-ftr-case]', cs); await page.setChecked('[data-ftr-whole]', whole);
    return cnt();
  };
  const disabled = () => page.locator('[data-ftr-all]').isDisabled();
  const all = async () => { await page.evaluate(() => { document.querySelector('[data-ftb-line]').textContent = ''; }); await page.click('[data-ftr-all]'); await page.waitForFunction(() => /changed/.test(document.querySelector('[data-ftb-line]')?.textContent || ''), null, { timeout: 60000 }); await page.waitForTimeout(1800); };
  const act = async (a) => { await page.click(`[data-act="${a}"]`); await page.waitForTimeout(1200); await T.settled(); await page.waitForTimeout(500); };

  console.log('== 7. keyboard: the button by Tab, Enter does not replace, Esc closes');
  await page.focus('[data-ftb-refresh]'); await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-ftb-replace-btn')), 'Tab reaches the Replace button');
  await page.keyboard.press('Enter');
  ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-ftr-find')), 'it opens the row, the cursor in Find');
  await page.keyboard.type('D-'); await page.keyboard.press('Tab'); await page.keyboard.type('DR-'); await page.keyboard.press('Enter');
  ok((await values('Mark'))[0] === 'D-01', 'Enter in a field replaces nothing');
  await page.keyboard.press('Escape');
  ok(await page.locator('[data-ftb-replace]').isHidden() && await page.evaluate(() => document.activeElement?.hasAttribute('data-ftb-replace-btn')), 'Esc closes it, focus back on the button');
  await page.click('[data-ftb-replace-btn]');
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-ftb-replace] input, [data-ftb-replace] select')].every((i) => i.closest('label')?.textContent.trim()));
  const opts = await page.evaluate(() => [...document.querySelector('[data-ftr-col]').options].map((o) => o.value));
  ok(labels && await page.getAttribute('[data-ftr-count]', 'aria-live') === 'polite', 'fields labelled, the count line is a polite live region');
  ok(opts.join() === ['', 'Name', 'Mark', FR].join(), 'the column list: text columns shown only', opts);

  console.log('== 1, 2. replace all, one Undo, Redo');
  let c = await fill('D-', 'DR-', 'Mark');
  ok(c === '14 cells in 14 elements will change', 'the count line', c);
  await shot('20-replace-row');
  await all();
  marks = await values('Mark');
  ok(marks[0] === 'DR-01' && marks[13] === 'DR-14' && marks[14] === 'E-15', 'all fourteen changed', marks);
  ok(/14 changed/.test(await line()), 'the status line says what changed', await line());
  await page.locator(`[data-ftb-cell="0:${await col('Mark')}"]`).click(); await page.waitForTimeout(1200);
  const inProps = () => page.evaluate(() => { const p = document.querySelector('[data-props]'); return p ? p.textContent + [...p.querySelectorAll('input')].map((i) => i.value).join('|') : ''; });
  ok((await inProps()).includes('DR-01'), 'Properties of the door shows DR-01');
  await shot('21-replaced');
  await act('undo');
  marks = await values('Mark');
  ok(marks.slice(0, 14).join() === Array.from({ length: 14 }, (_, i) => 'D-' + num(i)).join(), 'one Undo puts all fourteen back (the table follows)', marks);
  await act('redo');
  ok((await values('Mark'))[13] === 'DR-14', 'Redo');
  await act('undo');

  console.log('== 3. match case');
  c = await fill('d-', 'x', 'Mark');
  ok(/^14 cells/.test(c) && !await disabled(), 'off: d- finds them', c);
  c = await fill('d-', 'x', 'Mark', { cs: true });
  ok(c === 'Nothing to change' && await disabled(), 'on: none, Replace all disabled', c);

  console.log('== 4. whole cell');
  const names = await values('Name');
  await paste('Name', ['Door', 'Door 2']);
  c = await fill('Door', 'Gate', 'Name', { whole: true });
  ok(c === '1 cell in 1 element will change', 'only the cell that is exactly Door', c);
  await all();
  let nm = await values('Name');
  ok(nm[0] === 'Gate' && nm[1] === 'Door 2', 'Door 2 stays', nm.slice(0, 3));

  console.log('== 5. every text column shown');
  await paste(FR, ['Gate EI30']);
  c = await fill('Gate', 'Hatch');
  ok(c === '2 cells in 1 element will change', 'Name and a text property: cells and elements counted apart', c);
  await all();
  ok((await values('Name'))[0] === 'Hatch' && (await values(FR))[0] === 'Hatch EI30', 'both changed', [(await values('Name'))[0], (await values(FR))[0]]);

  console.log('== 8. pattern characters and markup are plain text');
  await paste(FR, ['(1) .* $']);
  c = await fill('(1)', '<b>x</b>', FR);
  ok(c === '1 cell in 1 element will change', '(1) is found as text', c);
  await all();
  c = await fill('.*', '$&', FR); ok(/^1 cell /.test(c), '.* as text', c); await all();
  c = await fill('$', '%', FR); ok(/^1 cell /.test(c), '$ as text', c); await all();
  ok((await values(FR))[0] === '<b>x</b> %& %', 'shown as those characters', (await values(FR))[0]);
  ok(await page.locator('[data-ftb-grid] tbody b').count() === 0, 'no markup in the table');
  await page.locator(`[data-ftb-cell="0:${await col('Mark')}"]`).click(); await page.waitForTimeout(1200);
  ok((await inProps()).includes('<b>x</b> %& %'), 'and in Properties');
  await shot('22-plain-text');

  console.log('== 7. a filter narrows it');
  const level = (await values('Storey'))[0];
  await page.fill('[data-ftb-filter="Storey"]', '=' + level); await page.waitForTimeout(900);
  c = await fill('-', '_', 'Mark');
  ok(c === '14 cells in 14 elements will change', 'only the rows of ' + level, c);
  await all();
  ok(await page.inputValue('[data-ftb-filter="Storey"]') === '=' + level, 'the filter stays');
  await page.fill('[data-ftb-filter="Storey"]', ''); await page.waitForTimeout(900);
  marks = await values('Mark');
  ok(marks[0] === 'D_01' && marks[14] === 'E-15' && marks[15] === 'E-16', 'the other level is as it was', marks);

  console.log('== the question over the limit');
  await page.evaluate(() => window.bimcraftFindTable.askOver(5));
  c = await fill('D_', 'D-', 'Mark');
  await page.click('[data-ftr-all]'); await page.waitForSelector('dialog[data-ftr-ask]');
  ok(/14 cells will change/.test(await page.locator('dialog[data-ftr-ask]').innerText()), 'asked with the count');
  await page.click('[data-ftr-ask-no]'); await page.waitForTimeout(600);
  ok((await values('Mark'))[0] === 'D_01', 'Cancel writes nothing');
  await page.click('[data-ftr-all]'); await page.click('[data-ftr-ask-yes]'); await T.settled(); await page.waitForTimeout(1200);
  ok((await values('Mark'))[0] === 'D-01', 'Replace all in the question writes');
  await page.evaluate(() => window.bimcraftFindTable.askOver(2000));

  console.log('== 9. save as IFC, reopen');
  const snapshot = () => page.evaluate(() => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => r.dataset.ftbRow + '|' + [...r.querySelectorAll('td')].map((x) => x.textContent).join('|')).sort().join('\n'));
  const was = await snapshot();
  const bytes = await page.evaluate(() => { const e = window.bimcraftLive.editor; return Array.from(e.api.SaveModel(e.mid)); });
  ok(Buffer.from(bytes).toString().includes('<b>x</b> %& %') && Buffer.from(bytes).toString().includes("'D-14'"), 'the new values are in the file');
  await T.load(Uint8Array.from(bytes), 'replaced.ifc');
  await openDoors();
  await addCol(FR).catch(() => {});
  await page.click('[data-ftb-sort="Storey"]');
  const now = await snapshot();
  ok(now === was, 'reopened: the same table', { was: was.split('\n')[0], now: now.split('\n')[0] });

  console.log('== 6. a pinned element, elements of another and of a linked model');
  const guids = await page.evaluate(() => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => r.dataset.ftbRow));
  await page.evaluate(async ([M, g]) => {
    const P = await import(M + 'pin.js'), e = window.bimcraftLive.editor;
    e.modelChange(P.setPinned([g], true), { label: 'pin', verb: '' });
  }, [M, guids[0]]);
  await page.waitForTimeout(600);
  await page.evaluate(async ([bytes]) => {
    await window.bimcraftModels.add(new File([new Uint8Array(bytes)], 'other.ifc'));
    await window.bimcraftModels.add(new File([new Uint8Array(bytes)], 'linked.ifc'), { link: { id: 'test-link' } });
    window.bimcraftModels.setActive(window.bimcraftModels.list()[0].mi);
  }, [bytes]);
  await page.waitForTimeout(3000);
  const added = await page.evaluate(async (M) => {
    const { KEY_SPAN } = await import(M + 'ifc-model.js');
    const own = window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }], 'all'), list = window.bimcraftModels.list();
    const base = Math.floor(own[0] / KEY_SPAN);
    const keys = [...own, ...list.slice(1).flatMap((m) => own.slice(0, 2).map((k) => (k - base * KEY_SPAN) + m.mi * KEY_SPAN))];
    window.bimcraftFindTable.open({ keys, name: '' });
    return list.map((m) => m.name);
  }, M);
  await page.waitForTimeout(800);
  const rowsN = await page.locator('tr[data-ftb-row]').count();
  ok(rowsN === 20, 'sixteen doors and two of each other model', [rowsN, added]);
  await page.click('[data-ftb-replace-btn]');
  c = await fill('D-', 'DR-', 'Mark');
  ok(/^13 cells in 13 elements will change/.test(c) && /1 cell cannot be changed: pinned/.test(c) && /in another model/.test(c) && /in a linked model/.test(c), 'counted with the reason', c);
  await all();
  const l = await line();
  ok(/13 changed/.test(l) && /pinned/.test(l) && /linked/.test(l), 'the status line says what was skipped', l);
  const after = await page.evaluate((c) => [...document.querySelectorAll('tr[data-ftb-row]')].map((r) => (r.dataset.ftbRow.startsWith('m:') ? 'm ' : r.querySelector('[data-ftb-pin]') ? 'p ' : '') + r.querySelectorAll('td')[c].textContent), await col('Mark'));
  ok(after.filter((x) => /^p D-/.test(x)).length === 1 && after.filter((x) => /^m D-/.test(x)).length === 4 && after.filter((x) => /^DR-/.test(x)).length === 13, 'left as they were', after);
  await shot('23-locked');

  console.log('== Everything in the model');
  await page.click('[data-ftb-close]');
  await page.evaluate(() => { window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }], 'all'); });
  await page.click('[data-find-everything]');
  await page.waitForSelector('[data-ftb-panel]:not([hidden]) [data-ftb-grid]');
  const every = await page.locator('tr[data-ftb-row]').count();
  ok(every > 16, 'the table holds every element', every);
  await shot('24-everything');
}
