#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.862 (support 1883) in the lab app: a linked drawing survives save and reopen as a link; XREF, Reload brings it back with its clips and
 *  layer settings; the autosave copy keeps it loaded. Open goes through the app's own file input.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-xref-1206.mjs */
import { start, ok, near, finish } from './msg1206-harness.mjs';
const H = await start('msg1206xref', 'cad-xref');
const t0 = Date.now();
const PLAN = {
  meta: { units: 'millimeters' },
  layers: [{ name: '0', color: 7 }, { name: 'OC-Walls', color: 1 }, { name: 'OC-Doors', color: 3 }],
  blocks: [{ name: 'Door', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: 'OC-Doors', x1: 0, y1: 0, x2: 900, y2: 0 }] }],
  entities: [...Array.from({ length: 12 }, (_, i) => ({ type: 'line', layer: 'OC-Walls', x1: 0, y1: i * 20, x2: 300, y2: i * 20 })), { type: 'insert', layer: 'OC-Doors', block: 'Door', x: 100, y: 0, sx: 0.05, sy: 0.05, rot: 0 }],
};
try {
  const T = await H.open({});
  await T.cc(async (PLAN) => {
    const A = '/assets/apps/cadcraft/dev/'; const X = await import(A + 'xref.js'); const d = window.cadcraft.doc;
    d.change('host', () => {
      d.add({ type: 'line', layer: '0', x1: -20, y1: -20, x2: 400, y2: -20 }); d.add({ type: 'circle', layer: '0', cx: 150, cy: -50, r: 15 }); d.add({ type: 'line', layer: '0', x1: -20, y1: 300, x2: 400, y2: 300 });
      X.attachXref(d, PLAN, 'C:\\Survey\\Survey.dwg', { name: 'Survey' });
      d.add({ type: 'insert', layer: '0', color: null, block: 'Survey', x: 0, y: 0, sx: 1, sy: 1, rot: 0, clip: { pts: [{ x: 20, y: 20 }, { x: 250, y: 20 }, { x: 250, y: 200 }, { x: 20, y: 200 }] } });
      d.add({ type: 'insert', layer: '0', color: null, block: 'Survey', x: 420, y: 0, sx: 0.5, sy: 0.5, rot: Math.PI / 6 });
    });
    d.setLayer('Survey|OC-Walls', { color: 5, linetype: 'DASHED' }); d.setLayer('Survey|OC-Doors', { on: false, locked: true });
    window.cadcraft.host.zoomWindow({ x: -60, y: -80 }, { x: 560, y: 320 });
  }, PLAN);
  await T.page.waitForTimeout(400); await T.shot('1-host-with-link-loaded');
  const state = () => T.cc(() => { const d = window.cadcraft.doc; const refs = [...d.model.values()].filter((e) => e.type === 'insert'); const L = (n) => [...d.layers.values()].find((l) => l.name.toUpperCase() === n.toUpperCase());   // (R12 holds capitals)
    return { blocks: [...d.blocks.keys()], layers: [...d.layers.keys()], refs: refs.map((e) => [e.block, e.x, e.y, e.sx, e.rot, e.clip?.pts?.length || 0]), walls: L('Survey|OC-Walls') && [L('Survey|OC-Walls').color, L('Survey|OC-Walls').linetype], doors: L('Survey|OC-Doors') && [L('Survey|OC-Doors').on, L('Survey|OC-Doors').locked], own: d.model.size }; });
  const before = await state(); console.log('before:', JSON.stringify(before));
  for (const fmt of ['dwg', 'dxf2000', 'dxf']) {
    const sz = await T.cc(async ([fmt]) => {
      const A = '/assets/apps/cadcraft/dev/'; const d = window.cadcraft.doc; let data, notes;
      if (fmt === 'dwg') { const o = (await import(A + 'dwg-save.js')).saveDwg(d, { version: '2018' }); data = o.bytes; notes = o.report.notes; }
      else if (fmt === 'dxf2000') { const o = (await import(A + 'dxf2000.js')).writeDxf2000(d); data = new TextEncoder().encode(o.text); notes = o.report.notes; }
      else { const o = (await import(A + 'dxf.js')).writeDxf(d); data = new TextEncoder().encode(o.text); notes = o.report.notes; }
      window.__bytes = [...data]; window.__name = 'host.' + (fmt === 'dwg' ? 'dwg' : 'dxf'); return { size: data.length, notes };
    }, [fmt]);
    console.log(fmt, 'saved', sz.size, 'bytes; notes:', JSON.stringify(sz.notes));
    ok(!sz.notes.some((n) => /bound/.test(n)), fmt + ': the save does not bind', JSON.stringify(sz.notes));
    await T.cc(() => { window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
    const buf = await T.cc(() => ({ name: window.__name, bytes: window.__bytes }));
    await T.page.locator('input[type=file]').first().setInputFiles({ name: buf.name, mimeType: 'application/octet-stream', buffer: Buffer.from(buf.bytes) });
    await T.page.waitForTimeout(1000);
    const s = await state();
    ok(![...s.blocks, ...s.layers].some((n) => n.includes('$0$')), fmt + ': no $0$ names after reopening', JSON.stringify([...s.blocks, ...s.layers]));
    await T.typeCmd('XREF'); await T.page.waitForTimeout(150); await T.typeCmd('?'); await T.page.waitForTimeout(300);
    const hist = await T.history();
    ok(/not loaded/.test(hist) && /Survey/i.test(hist), fmt + ': XREF ? lists the link as not loaded, with its file', hist.slice(-260));
    if (fmt === 'dwg') await T.shot('2-reopened-link-not-loaded');
    // XREF > Reload from the picked file
    await T.cc((PLAN) => { window.cadcraft.host.pickDrawing = async () => ({ drawing: JSON.parse(JSON.stringify(PLAN)), fileName: 'Survey.dwg' }); }, PLAN);
    await T.typeCmd('XREF'); await T.page.waitForTimeout(150); await T.typeCmd('R'); await T.page.waitForTimeout(900);
    const r = await state(); console.log(fmt, 'after reload:', JSON.stringify(r));
    const up = (x) => (fmt === 'dxf' ? String(x).toUpperCase() : x);
    ok(r.refs.length === 2 && r.own === before.own, fmt + ': two references, the host\'s own objects as before', JSON.stringify([r.refs.length, r.own, before.own]));
    const [a, b] = [...r.refs].sort((p, q) => p[1] - q[1]);
    ok(a && near(a[1], 0, 1e-4) && near(a[3], 1, 1e-6) && b && near(b[1], 420, 1e-4) && near(b[3], 0.5, 1e-6) && near(b[4], Math.PI / 6, 1e-6), fmt + ': positions, scales and the turn are the same');
    if (fmt !== 'dxf') ok(a[5] === 4 && b[5] === 0, fmt + ': the clip comes back on the first reference only', JSON.stringify([a[5], b[5]]));
    ok(r.walls && r.walls[0] === 5 && String(r.walls[1]).toUpperCase() === 'DASHED' && r.doors && r.doors[0] === false && r.doors[1] === true, fmt + ': the layer settings are in place after the reload', JSON.stringify([r.walls, r.doors]));
    ok(r.blocks.length === before.blocks.length, fmt + ': same block count', JSON.stringify([r.blocks, before.blocks]));
    if (fmt === 'dwg') { await T.cc(() => window.cadcraft.host.zoomWindow({ x: -60, y: -80 }, { x: 560, y: 320 })); await T.page.waitForTimeout(400); await T.shot('3-after-reload'); }
    // put the original back for the next format
    await T.cc(async () => { window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
    await T.cc(async (PLAN) => {
      const A = '/assets/apps/cadcraft/dev/'; const X = await import(A + 'xref.js'); const d = window.cadcraft.doc;
      d.change('host', () => {
        d.add({ type: 'line', layer: '0', x1: -20, y1: -20, x2: 400, y2: -20 }); d.add({ type: 'circle', layer: '0', cx: 150, cy: -50, r: 15 }); d.add({ type: 'line', layer: '0', x1: -20, y1: 300, x2: 400, y2: 300 });
        X.attachXref(d, PLAN, 'C:\\Survey\\Survey.dwg', { name: 'Survey' });
        d.add({ type: 'insert', layer: '0', color: null, block: 'Survey', x: 0, y: 0, sx: 1, sy: 1, rot: 0, clip: { pts: [{ x: 20, y: 20 }, { x: 250, y: 20 }, { x: 250, y: 200 }, { x: 20, y: 200 }] } });
        d.add({ type: 'insert', layer: '0', color: null, block: 'Survey', x: 420, y: 0, sx: 0.5, sy: 0.5, rot: Math.PI / 6 });
      });
      d.setLayer('Survey|OC-Walls', { color: 5, linetype: 'DASHED' }); d.setLayer('Survey|OC-Doors', { on: false, locked: true });
    }, PLAN);
  }
  // the session's own copy keeps it loaded
  await T.cc(async () => { const o = (await import('/assets/apps/cadcraft/dev/dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018', keepLinkData: true }); window.__bytes = [...o.bytes]; window.__name = 'recovered.dwg'; });
  await T.cc(() => { window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
  const buf = await T.cc(() => ({ name: window.__name, bytes: window.__bytes }));
  await T.page.locator('input[type=file]').first().setInputFiles({ name: buf.name, mimeType: 'application/octet-stream', buffer: Buffer.from(buf.bytes) });
  await T.page.waitForTimeout(1000);
  const rec = await T.cc(async () => { const X = await import('/assets/apps/cadcraft/dev/xref.js'); return X.xrefs(window.cadcraft.doc); });
  ok(rec.length === 1 && rec[0].loaded && rec[0].objects === 13, 'the autosave copy: the link is loaded again', JSON.stringify(rec));
  await T.typeCmd('XREF'); await T.page.waitForTimeout(150); await T.typeCmd('?'); await T.page.waitForTimeout(300);
  await T.shot('4-recovered-loaded');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
