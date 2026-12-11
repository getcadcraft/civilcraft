#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.371 in the lab app: LAYTRANS window (pair, equal names, map save and load, standard from a drawing, Translate, undo) and filters inside filters.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw-371-1209.mjs */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1209-harness.mjs';
const H = await start('mwcad1209', 'mw-cad');
const t0 = Date.now();
const SH = path.join(REPO, 'tmp/shots/mw-cad-1209');
try {
  const T = await H.open({});
  T.page.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  const shot = (n) => T.page.screenshot({ path: path.join(SH, 'mw371-' + n + '.png') });
  const D = (s) => `dialog[data-laytrans] ${s}`;
  const layers = () => T.cc(() => [...window.cadcraft.doc.layers.values()].map((l) => l.name).sort());
  await T.cc(() => {
    const d = window.cadcraft.doc;
    d.change('seed', () => {
      for (const [n, c] of [['WALLS', 1], ['S-WALL', 2], ['DIMS', 3], ['Furn', 4], ['KEEP', 5]]) d.addLayer({ name: n, color: c });
      [['WALLS', 0], ['S-WALL', 10], ['DIMS', 20], ['Furn', 30], ['KEEP', 40]].forEach(([l, y]) => d.add({ type: 'line', layer: l, x1: 0, y1: y, x2: 50, y2: y }));
    });
    window.cadcraft.host.zoomWindow({ x: -5, y: -5 }, { x: 60, y: 50 });
    const st = d.layerState(); st.list.push({ name: 'A-FURN', color: 8, linetype: 'Continuous', lineweight: -3, on: true, frozen: false, locked: false, plot: true }); // (only so Pair equal names has one to find)
  });
  // 1. the window
  await T.typeCmd('LAYTRANS'); await T.page.waitForTimeout(600);
  ok(await T.page.locator('dialog[data-laytrans]').isVisible(), 'the Translate layers window opens');
  const left = await T.page.locator(D('[data-lt="from"] option')).allTextContents();
  console.log('left:', left.join(' | '));
  ok(left.some((x) => /^WALLS .*1 object/.test(x)) && left.some((x) => /^KEEP/.test(x)) && !left.some((x) => /^0 /.test(x)), 'the drawing\'s layers are listed with their object counts (not layer 0)', left.join(' | '));
  await shot('1-window');
  // 2. a standard from a drawing: a DWG made in the page with the standard's layers
  await T.cc(async () => {
    const A = '/assets/apps/cadcraft/dev/'; const { Doc } = await import(A + 'doc.js'); const { saveDwg } = await import(A + 'dwg-save.js');
    const s = new Doc(); s.addLayer({ name: 'A-WALL', color: 30, linetype: 'DASHED' }); s.addLayer({ name: 'A-ANNO-DIMS', color: 3 }); s.addLayer({ name: 'FURN', color: 8 });
    s.change('x', () => s.add({ type: 'line', layer: 'A-WALL', x1: 0, y1: 0, x2: 1, y2: 1 }));
    window.__std = [...saveDwg(s, { version: '2018' }).bytes];
  });
  const stdBytes = await T.cc(() => window.__std);
  await T.page.locator(D('[data-lt="stdfile"]')).setInputFiles({ name: 'office-standard.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(stdBytes) });
  await T.page.waitForTimeout(1200);
  const right = await T.page.locator(D('[data-lt="to"] option')).allTextContents();
  console.log('right:', right.join(' | '));
  ok(right.includes('A-WALL') && right.includes('A-ANNO-DIMS') && right.includes('FURN') && !right.includes('0'), 'the standard is the layers of the drawing you loaded', right.join(' | '));
  ok(/office-standard\.dwg/.test(await T.page.locator(D('[data-lt="stdlabel"]')).textContent()), 'it says where the standard came from');
  // 3. pair by hand: WALLS and S-WALL to A-WALL
  await T.page.selectOption(D('[data-lt="from"]'), ['WALLS', 'S-WALL']);
  await T.page.selectOption(D('[data-lt="to"]'), 'A-WALL');
  await T.page.click(D('[data-lt="pair"]')); await T.page.waitForTimeout(200);
  await T.page.selectOption(D('[data-lt="from"]'), ['DIMS']);
  await T.page.selectOption(D('[data-lt="to"]'), 'A-ANNO-DIMS');
  await T.page.click(D('[data-lt="pair"]')); await T.page.waitForTimeout(200);
  // equal names (any case): Furn -> FURN
  await T.page.click(D('[data-lt="autopair"]')); await T.page.waitForTimeout(200);
  const pairs = await T.page.locator(D('[data-lt="pairs"] option')).allTextContents();
  console.log('pairs:', pairs.join(' | '));
  ok(pairs.length === 4 && pairs.some((x) => /Furn\s+→\s+FURN/.test(x)), 'four pairs: two by hand to A-WALL, one to A-ANNO-DIMS, and Furn -> FURN by equal name', pairs.join(' | '));
  await shot('2-pairs');
  // 4. save the map, then load it again after unpairing
  const dl = T.page.waitForEvent('download');
  await T.page.click(D('[data-lt="mapsave"]'));
  const dlf = await dl; const mapText = await (async () => { const rs = await dlf.createReadStream(); const chunks = []; for await (const c of rs) chunks.push(c); return Buffer.concat(chunks).toString('utf8'); })();
  const mj = JSON.parse(mapText); console.log('map pairs', mj.pairs.length, 'standard', mj.standard.length);
  ok(mj.format === 'cadcraft-laytrans' && mj.pairs.length === 4 && mj.standard.length === 3, 'Save map writes the pairs and the standard to a file', Object.keys(mj).join());
  await T.page.selectOption(D('[data-lt="pairs"]'), pairs.map((_, i) => String(['S-WALL', 'WALLS', 'DIMS', 'Furn'][i] ?? '')).filter(Boolean));
  await T.page.click(D('[data-lt="unpair"]')); await T.page.waitForTimeout(200);
  ok((await T.page.locator(D('[data-lt="pairs"] option')).allTextContents()).every((x) => /No pairs/.test(x)), 'Unpair takes the pairs away');
  await T.page.locator(D('[data-lt="mapfile"]')).setInputFiles({ name: 'layer-map.laymap.json', mimeType: 'application/json', buffer: Buffer.from(mapText) });
  await T.page.waitForTimeout(500);
  ok((await T.page.locator(D('[data-lt="pairs"] option')).count()) === 4, 'Load map brings the four pairs back');
  // a map with a pair for a layer this drawing does not have
  await T.page.selectOption(D('[data-lt="pairs"]'), ['WALLS']); await T.page.click(D('[data-lt="unpair"]'));
  const mj2 = { ...mj, pairs: [...mj.pairs, { from: 'NOT-HERE', to: 'X' }] };
  await T.page.locator(D('[data-lt="mapfile"]')).setInputFiles({ name: 'm2.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(mj2)) });
  await T.page.waitForTimeout(500);
  ok(/left out/.test(await T.page.locator(D('[data-lt="note"]')).textContent()), 'a pair for a layer the drawing does not have is left out, and it says so', await T.page.locator(D('[data-lt="note"]')).textContent());
  await T.page.locator(D('[data-lt="mapfile"]')).setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"other"}') });
  await T.page.waitForTimeout(400);
  ok(/not a layer map/i.test(await T.page.locator(D('[data-lt="error"]')).textContent()), 'a file that is not a map is refused in words');
  // 5. translate
  const u0 = await T.cc(() => window.cadcraft.doc.undoStack.length);
  await T.page.click(D('[data-lt="translate"]')); await T.page.waitForTimeout(600);
  const note = await T.page.locator(D('[data-lt="note"]')).textContent(); console.log('note:', note);
  const after = await layers(); console.log('layers after', after.join());
  ok(/Translated 4 layers/.test(note), 'Translated 4 layers', note);
  ok(after.join() === ['0', 'A-ANNO-DIMS', 'A-WALL', 'FURN', 'KEEP'].join(), 'the old layers are gone, the standard\'s are there (Furn is now FURN), KEEP stays', after.join());
  const objs = await T.cc(() => [...window.cadcraft.doc.model.values()].map((e) => e.layer).sort().join());
  ok(objs === 'A-ANNO-DIMS,A-WALL,A-WALL,FURN,KEEP', 'every object moved to its layer', objs);
  const nl = await T.cc(() => { const l = window.cadcraft.doc.layers.get('A-WALL'); return l && { c: l.color, lt: l.linetype }; });
  ok(nl && nl.c === 30 && /dashed/i.test(nl.lt), 'the new layer has the standard\'s color and linetype', JSON.stringify(nl));
  ok((await T.cc(() => window.cadcraft.doc.undoStack.length)) === u0 + 1, 'one undo step');
  await shot('3-translated');
  await T.page.click(D('[data-lt="close"]')); await T.page.waitForTimeout(300);
  await T.typeCmd('U'); await T.page.waitForTimeout(400);
  const back = await layers(); console.log('after undo', back.join());
  ok(back.includes('WALLS') && back.includes('S-WALL') && back.includes('DIMS') && !back.includes('A-WALL'), 'one undo brings the old layers and their objects back', back.join());
  // 6. filters inside filters (the Layers panel's filter bar)
  await T.cc(async () => {
    const A = '/assets/apps/cadcraft/dev/'; const LF = await import(A + 'layerfilters.js'); const d = window.cadcraft.doc;
    d.change('c', () => { d.addLayer({ name: 'A-WALL', color: 1 }); d.addLayer({ name: 'A-DOOR', color: 2 }); });
    LF.saveFilter(d, 'Arch', { pattern: 'A-*' }); LF.saveFilter(d, 'ArchRed', { color: 1 }, 'Arch');
  });
  await T.page.waitForTimeout(500);
  const bar = T.page.locator('[data-lf-pick]').first();
  const opts = await bar.locator('option').allTextContents(); console.log('filter options', JSON.stringify(opts));
  ok(opts.some((x) => /└\s*ArchRed/.test(x)) && opts.some((x) => x.trim() === 'Arch'), 'the filter drop-down shows the tree: ArchRed under Arch', JSON.stringify(opts));
  await bar.selectOption('ArchRed'); await T.page.waitForTimeout(400);
  const cnt = await T.page.locator('[data-lf-count]').first().textContent(); console.log('count:', cnt);
  ok(/1 of/.test(cnt) || /\b1\b/.test(cnt), 'the inner filter lists only the layers that pass both rules (A-WALL)', cnt);
  await T.page.locator('[data-lf-edit]').first().click(); await T.page.waitForTimeout(300);
  ok(await T.page.locator('[data-lf-parent]').first().isVisible(), 'the filter form has an Inside filter choice');
  const pv = await T.page.locator('[data-lf-parent]').first().inputValue(); ok(pv === 'Arch', 'it shows Arch for ArchRed', pv);
  await shot('4-filter-tree');
  const menu = await T.cc(() => !!document.querySelector('[data-cmd="LAYTRANS"]'));
  ok(menu, 'the layer tools menu has Translate layers');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
