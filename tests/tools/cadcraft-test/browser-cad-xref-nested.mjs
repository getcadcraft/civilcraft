#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.242 in the lab app: links inside links, overlays, the circle message, the Linked drawings panel and Find in a folder. Files go in
 *  through the app's own file inputs and pickers; the folder picker is stood in for by a real browser-private folder.
 *  flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-cad-xref-nested.mjs */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('mw242xref', 'cad-xref-nested');
const t0 = Date.now();
try {
  const T = await H.open({});
  const { page } = T;
  /** A DWG made by the app's own writer: n lines on layer <tag> at height y, and links [name, path, overlay]. */
  const make = async (tag, n, y, links = []) => Buffer.from(await T.cc(async ([tag, n, y, links]) => {
    const A = '/assets/apps/cadcraft/dev/'; const { Doc } = await import(A + 'doc.js'); const { saveDwg } = await import(A + 'dwg-save.js');
    const d = new Doc(); d.meta.units = 'millimeters';
    d.change('x', () => {
      d.setLayerState({ ...d.layerState(), list: [...d.layerState().list, { name: tag, color: 1 + (y / 60) % 6, on: true, frozen: false, locked: false, plot: true, linetype: 'Continuous', lineweight: -3 }] });
      for (let i = 0; i < n; i++) d.add({ type: 'line', layer: tag, x1: 0, y1: y + i * 8, x2: 300, y2: y + i * 8 });
      for (const [name, path, overlay] of links) {
        d.defineBlock({ name, base: { x: 0, y: 0 }, entities: [], xref: { path, ...(overlay ? { overlay: true } : {}) } });
        d.add({ type: 'insert', layer: '0', color: null, block: name, x: 0, y: 0, sx: 1, sy: 1, rot: 0 });
      }
    });
    return [...saveDwg(d, { version: '2018' }).bytes];
  }, [tag, n, y, links]));
  const file = (name, buffer) => ({ name, mimeType: 'application/octet-stream', buffer });
  const openFile = async (name, buffer) => {
    await page.locator('input[type=file]').first().setInputFiles(file(name, buffer));
    await page.waitForFunction((n) => window.cadcraft.doc.meta.source === n, name);
    await page.waitForTimeout(700);
  };
  const choose = async (trigger, files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), trigger()]); await fc.setFiles(files); await page.waitForTimeout(900); };
  const tree = () => T.cc(async () => { const N = await import('/assets/apps/cadcraft/dev/xref-nested.js'); return N.flatTree(N.xrefTree(window.cadcraft.doc)).map((n) => ({ name: n.name, state: n.state, overlay: n.overlay, path: n.path, found: n.found, refs: n.refs })); });
  const sig = (t) => t.map((n) => n.name + ':' + n.state + (n.overlay ? ':overlay' : '')).join();
  /** Lines that actually draw: every line reached from model space through the references. */
  const shown = () => T.cc(() => { const d = window.cadcraft.doc; const out = {}; const walk = (ents) => { for (const e of ents) { if (e.type === 'line') out[e.layer] = (out[e.layer] || 0) + 1; else if (e.type === 'insert') walk(d.blocks.get(e.block)?.entities || []); } }; walk(d.model.values()); return out; });
  const rows = () => page.$$eval('[data-xref-panel] tbody tr', (trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent.trim())));
  const closePanel = async () => { await page.click('[data-xref-panel] [data-xref-do="close"]'); await page.waitForTimeout(200); };
  const fit = async () => { await T.cc(() => window.cadcraft.host.zoomWindow({ x: -40, y: -40 }, { x: 360, y: 260 })); await page.waitForTimeout(300); };
  const saved = () => T.cc(async () => [...(await import('/assets/apps/cadcraft/dev/dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes]).then((b) => Buffer.from(b));

  const C = await make('Survey', 4, 120);
  const B = await make('Base', 3, 60, [['C', 'C.dwg']]);
  const A = await make('Own', 2, 0, [['B', 'B.dwg']]);

  console.log('== 1. A links B, B links C');
  await openFile('A.dwg', A);
  await T.typeCmd('XREF'); await page.waitForTimeout(150);
  await choose(() => T.typeCmd('R'), file('B.dwg', B));
  await page.waitForSelector('[data-xref-ask][open]');
  ok(/C\.dwg/.test(await page.textContent('[data-xref-ask]')), 'the app names the file inside B and asks for it');
  await T.shot('1a-ask-nested');
  await choose(() => page.click('[data-xref-choose]'), file('C.dwg', C));
  await fit();
  ok((await shown())['B|C|Survey'] === 4, "C's lines show in A", JSON.stringify(await shown()));
  ok(sig(await tree()) === 'B:loaded,B|C:loaded', 'tree', sig(await tree()));
  await T.shot('1b-nested-shown');
  // the ribbon / menu button opens the panel
  const viaButton = await T.cc(() => { const b = document.querySelector('[data-cmd="XREFPANEL"]'); if (b) b.click(); return !!b; });
  await page.waitForTimeout(500);
  ok(viaButton && await page.locator('[data-xref-panel][open]').count() === 1, 'the Linked drawings button opens the panel');
  let r = await rows();
  ok(r.length === 2 && r[0][0] === 'B' && r[1][0] === 'C' && r[1][2] === 'loaded', 'the panel lists C under B', JSON.stringify(r));
  await T.shot('1c-panel-tree');
  await closePanel();

  console.log('== 2. B\'s link to C made an overlay');
  await openFile('B.dwg', B);
  await T.typeCmd('LINKS'); await page.waitForSelector('[data-xref-panel][open]');
  await page.click('[data-xref-do="kind"]'); await page.waitForTimeout(300);
  r = await rows();
  ok(r[0][1] === 'Overlay' && /overlay/i.test(await page.textContent('[data-xref-status]')), 'Make overlay says what it does', JSON.stringify(r));
  await closePanel();
  const B2 = await saved();
  await openFile('A.dwg', A);
  await T.typeCmd('XREF'); await page.waitForTimeout(150);
  await choose(() => T.typeCmd('R'), file('B.dwg', B2));
  await fit();
  const s2 = await shown();
  ok(sig(await tree()) === 'B:loaded' && !s2['B|C|Survey'] && s2['B|Base'] === 3 && await page.locator('[data-xref-ask]').count() === 0, 'C is gone from A, and not asked for', JSON.stringify([s2, sig(await tree())]));
  await T.shot('2a-overlay-not-in-A');
  await openFile('B.dwg', B2);
  ok(sig(await tree()) === 'C:unloaded:overlay', 'B opened again: C is its overlay', sig(await tree()));
  await T.typeCmd('XREF'); await page.waitForTimeout(150);
  await choose(() => T.typeCmd('R'), file('C.dwg', C));
  await fit();
  ok((await shown())['C|Survey'] === 4, 'and C still shows in B', JSON.stringify(await shown()));
  await T.shot('2b-overlay-shows-in-B');

  console.log('== 3. A links B, B links A');
  const Bc = await make('Base', 3, 60, [['A', 'A.dwg']]);
  await openFile('A.dwg', A);
  await T.typeCmd('XREF'); await page.waitForTimeout(150);
  await choose(() => T.typeCmd('R'), file('B.dwg', Bc));
  await fit();
  const h3 = await T.history();
  ok(/circle: A\.dwg → B\.dwg → A\.dwg/.test(h3), 'the message names A and B in order', h3.slice(-300));
  const s3 = await shown();
  ok(sig(await tree()) === 'B:loaded,B|A:circle' && s3['B|Base'] === 3 && s3.Own === 2, 'A opens with B shown once', JSON.stringify([s3, sig(await tree())]));
  await T.shot('3-circle');

  console.log('== Reload from the panel');
  await openFile('A.dwg', A);
  await T.typeCmd('LINKS'); await page.waitForSelector('[data-xref-panel][open]');
  await choose(() => page.click('[data-xref-do="reload"]'), file('B.dwg', B));
  await page.waitForSelector('[data-xref-ask][open]');
  await choose(() => page.click('[data-xref-choose]'), file('C.dwg', C));
  ok((await rows()).map((x) => x[0] + ' ' + x[2]).join() === 'B loaded,C loaded' && /Reloaded B/.test(await page.textContent('[data-xref-status]')), 'Reload in the panel loads B and, asked for, C', JSON.stringify(await rows()));
  await closePanel();
  await T.cc(() => window.cadcraft.doc.undo());
  ok(sig(await tree()) === 'B:unloaded', 'one undo takes the reload back', sig(await tree()));

  console.log('== XATTACH asks the kind; Enter attaches');
  await openFile('E.dwg', await make('Own', 2, 0));
  await choose(() => T.typeCmd('XATTACH'), file('C.dwg', C));
  const ask = await T.history() + await T.prompt();
  ok(/Kind \[Attach\/Overlay\] <Attach>/.test(ask), 'Kind [Attach/Overlay] <Attach>', ask.slice(-200));
  await T.typeCmd('O'); await T.typeCmd('0,0'); await page.waitForTimeout(400);
  ok(sig(await tree()) === 'C:loaded:overlay', 'attached as an overlay', sig(await tree()));
  await T.typeCmd('XREF'); await T.typeCmd('K'); await page.waitForTimeout(200);
  ok(/Kind \[Attach\/Overlay\] <Overlay>/.test(await T.history() + await T.prompt()), 'XREF Kind shows the current one');
  await T.key('Enter'); await page.waitForTimeout(300);
  ok(sig(await tree()) === 'C:loaded:overlay', 'Enter keeps an overlay', sig(await tree()));
  await T.typeCmd('XREF'); await T.typeCmd('K'); await T.typeCmd('A'); await page.waitForTimeout(300);
  ok(sig(await tree()) === 'C:loaded', 'XREF Kind: attach', sig(await tree()));
  await choose(() => T.typeCmd('XATTACH'), file('P.dwg', await make('P', 2, 40)));
  await T.key('Enter'); await T.typeCmd('0,0'); await page.waitForTimeout(400);
  ok(sig(await tree()) === 'C:loaded,P:loaded', 'Enter at Kind attaches', sig(await tree()));

  console.log('== 4. three links not found, Find in a folder');
  const moved = await make('Own', 2, 0, [['P', 'X:\\old\\P.dwg'], ['Q', 'X:\\old\\Q.dwg', true], ['R', 'X:\\old\\R.dwg']]);
  const files = { 'P.dwg': await make('P', 2, 40), 'sub/Q.dwg': await make('Q', 3, 90), 'sub/deep/R.dwg': await make('R', 4, 150) };
  await T.cc(async (files) => {
    const rootDir = await navigator.storage.getDirectory();
    await rootDir.removeEntry('Project', { recursive: true }).catch(() => {});
    const project = await rootDir.getDirectoryHandle('Project', { create: true });
    for (const [p, bytes] of Object.entries(files)) {
      const parts = p.split('/'); let d = project;
      for (const s of parts.slice(0, -1)) d = await d.getDirectoryHandle(s, { create: true });
      const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable(); await w.write(new Uint8Array(bytes)); await w.close();
    }
    window.__realPicker = window.showDirectoryPicker;
    window.showDirectoryPicker = async () => project;
  }, Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [...v]])));
  await openFile('Moved.dwg', moved);
  await T.typeCmd('LINKS'); await page.waitForSelector('[data-xref-panel][open]');
  r = await rows();
  ok(r.length === 3 && r.every((x) => x[2] === 'not loaded' && x[3].startsWith('X:\\old\\')), 'three links not loaded', JSON.stringify(r));
  await T.shot('4a-panel-not-found');
  await page.click('[data-xref-do="find"]'); await page.waitForTimeout(1500);
  const st = await page.textContent('[data-xref-status]');
  ok(/3 of 3/.test(st), 'says how many were repaired', st);
  r = await rows();
  ok(r.map((x) => x[2] + ' ' + x[3]).join('|') === 'loaded .\\P.dwg|loaded .\\sub\\Q.dwg|loaded .\\sub\\deep\\R.dwg', 'all three loaded, paths changed', JSON.stringify(r));
  await T.shot('4b-panel-repaired');
  await closePanel();
  await fit();
  const s4 = await shown();
  ok(s4['P|P'] === 2 && s4['Q|Q'] === 3 && s4['R|R'] === 4, 'their objects show', JSON.stringify(s4));
  await T.shot('4c-drawing-repaired');

  console.log('== 5. save as DWG and DXF, reopen: paths and kinds are kept');
  for (const fmt of ['dwg', 'dxf']) {
    const bytes = Buffer.from(await T.cc(async (fmt) => {
      const A = '/assets/apps/cadcraft/dev/';
      return fmt === 'dwg' ? [...(await import(A + 'dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes] : [...new TextEncoder().encode((await import(A + 'dxf2000.js')).writeDxf2000(window.cadcraft.doc).text)];
    }, fmt));
    await openFile('Reopened-' + fmt + '.' + fmt, bytes);
    const t = await tree();
    ok(sig(t) === 'P:unloaded,Q:unloaded:overlay,R:unloaded' && t.map((n) => n.path).join('|') === '.\\P.dwg|.\\sub\\Q.dwg|.\\sub\\deep\\R.dwg', fmt + ': new paths and kinds kept', JSON.stringify(t));
  }

  console.log('== no folder picker in the browser: choose several files');
  await T.cc(() => { window.showDirectoryPicker = undefined; });
  await openFile('Moved2.dwg', moved);
  await T.typeCmd('LINKS'); await page.waitForSelector('[data-xref-panel][open]');
  await choose(() => page.click('[data-xref-do="find"]'), [file('P.dwg', files['P.dwg']), file('R.dwg', files['sub/deep/R.dwg'])]);
  const st2 = await page.textContent('[data-xref-status]');
  r = await rows();
  ok(/2 of 3/.test(st2) && r[1][2] === 'file not found' && r[0][3] === '.\\P.dwg', '2 of 3 with two files; the other says file not found', st2 + JSON.stringify(r));
  await T.shot('6-two-of-three');
  // change path by typing, then detach and undo
  await page.click('[data-xref-row="Q"]'); await page.click('[data-xref-do="path"]'); await page.fill('[data-xref-path]', 'refs\\Q.dwg'); await page.click('[data-xref-do="setpath"]'); await page.waitForTimeout(300);
  r = await rows();
  ok(r[1][3] === 'refs\\Q.dwg', 'Change path', JSON.stringify(r[1]));
  await page.click('[data-xref-do="detach"]'); await page.waitForTimeout(300);
  ok((await rows()).length === 2, 'Detach');
  await page.click('[data-xref-row="P"]'); await page.click('[data-xref-do="bind"]'); await page.waitForTimeout(300);
  ok((await rows()).length === 1, 'Bind');
  await closePanel();
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
