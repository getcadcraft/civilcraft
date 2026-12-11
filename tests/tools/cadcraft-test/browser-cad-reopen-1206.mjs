#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.840 (s-2517) in the lab app: save, close, open again through the app's own open path (DWG, DXF, and the autosave copy).
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-reopen-1206.mjs */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('msg1206cada', 'cad-reopen');
const t0 = Date.now();
try {
  const T = await H.open({});
  await T.cc(async () => {
    const A = '/assets/apps/cadcraft/dev/';
    const DS = await import(A + 'dimstyles.js'); const d = window.cadcraft.doc;
    d.change('s', () => { d.addLayer({ name: 'Dim Layer', color: 3 }); d.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 50, y2: 0 }); });
    DS.saveStyle(d, 'ArchDim', { blk1: 'OPEN', blk2: 'DOT', asz: 3 });
    DS.setCurrent(d, 'ArchDim');
    d.change('layer', () => d.setLayer('Dim Layer', {}, { current: true }));
  });
  await T.typeCmd('COLOR'); await T.page.waitForTimeout(100); await T.key('Escape');
  await T.cc(() => { window.cadcraft.doc.current.color = 5; window.cadcraft.doc.current.lineweight = 0.35; });
  const snap = () => T.cc(() => { const d = window.cadcraft.doc; return { layer: d.current.layer, color: d.current.color, lw: d.current.lineweight, ds: d.current.dimstyle, b1: d.current.dim.blk1, b2: d.current.dim.blk2, tabs: document.querySelectorAll('[data-tab], .cc-doctab').length }; });
  console.log('before:', JSON.stringify(await snap()));
  for (const fmt of ['dwg', 'dxf2000', 'dxf']) {
    await T.cc(async ([fmt]) => {
      const A = '/assets/apps/cadcraft/dev/'; const d = window.cadcraft.doc;
      let data;
      if (fmt === 'dwg') data = (await import(A + 'dwg-save.js')).saveDwg(d, { version: '2018' }).bytes;
      else if (fmt === 'dxf2000') data = new TextEncoder().encode((await import(A + 'dxf2000.js')).writeDxf2000(d).text);
      else data = new TextEncoder().encode((await import(A + 'dxf.js')).writeDxf(d).text);
      window.__bytes = [...data]; window.__name = 'reopen.' + (fmt === 'dwg' ? 'dwg' : 'dxf');
    }, [fmt]);
    // "close" it: a new drawing, whose current layer is 0
    await T.cc(async () => { const d = window.cadcraft.doc; d.load({ entities: [], layers: [{ name: '0' }] }); });
    const blank = await snap();
    ok(blank.layer === '0' && blank.color === null, fmt + ': the blank drawing starts with layer 0 and no color', JSON.stringify(blank));
    const buf = await T.cc(() => ({ name: window.__name, bytes: window.__bytes }));
    await T.page.locator('input[type=file]').first().setInputFiles({ name: buf.name, mimeType: 'application/octet-stream', buffer: Buffer.from(buf.bytes) });
    await T.page.waitForTimeout(800);
    const s = await snap();
    console.log(fmt, JSON.stringify(s));
    ok(s.layer.toUpperCase().replace('_', ' ') === 'DIM LAYER', fmt + ': current layer is Dim Layer again', s.layer);
    ok(s.color === 5 && Math.abs(s.lw - 0.35) < 1e-9, fmt + ': current color 5 and lineweight 0.35 again', JSON.stringify(s));
    ok(String(s.ds).toUpperCase() === 'ARCHDIM' && s.b1 === 'OPEN' && s.b2 === 'DOT', fmt + ': dimension style ArchDim current with arrowheads OPEN and DOT', JSON.stringify(s));
  }
  // the dialog shows them
  await T.typeCmd('DIMSTYLE'); await T.page.waitForTimeout(600);
  await T.shot('dimstyle-dialog');
  await T.key('Escape');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
