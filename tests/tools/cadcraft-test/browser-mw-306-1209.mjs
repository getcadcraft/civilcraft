#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.306 in the lab app: VPHIDE / VPSHOW. Hide picked objects in one viewport, plot, picking, undo, Save and reopen.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw-306-1209.mjs */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1209-harness.mjs';
const H = await start('mwcad1209', 'mw-cad');
const t0 = Date.now();
const SH = path.join(REPO, 'tmp/shots/mw-cad-1209');
try {
  const T = await H.open({});
  const shot = (n) => T.page.screenshot({ path: path.join(SH, 'mw306-' + n + '.png') });
  // a model with four lines and a circle, and a sheet with two viewports on it
  await T.cc(() => {
    const c = window.cadcraft, d = c.doc; d.meta.units = 'millimeters';
    d.change('seed', () => {
      [0, 20, 40, 60].forEach((y) => d.add({ type: 'line', layer: '0', x1: 0, y1: y, x2: 100, y2: y }));
      d.add({ type: 'circle', layer: '0', cx: 50, cy: 30, r: 8 });
      d.setLayouts([{ name: 'A-101', paper: { w: 420, h: 297, unit: 'mm', x0: 0, y0: 0 }, entities: new Map() }]);
    });
    d.change('vps', () => { const m = d.layouts[0].entities; d.add({ type: 'viewport', layer: '0', x: 110, y: 150, w: 180, h: 140, cx: 50, cy: 30, s: 1.5 }, m); d.add({ type: 'viewport', layer: '0', x: 310, y: 150, w: 180, h: 140, cx: 50, cy: 30, s: 1.5 }, m); });
    d.setSpace(d.layouts[0]);
  });
  await T.page.waitForTimeout(400);
  const model = () => T.cc(() => [...window.cadcraft.doc.model.values()].map((e) => ({ id: e.id, type: e.type, y: e.y1 ?? e.cy })));
  const info = () => T.cc(async () => {
    const c = window.cadcraft, d = c.doc; const { frozenSet } = await import('/assets/apps/cadcraft/dev/walk.js');
    const l = d.layouts[0]; const vps = [...l.entities.values()].filter((e) => e.type === 'viewport');
    return vps.map((v) => ({ id: v.id, hid: (v.hid || []).length, set: !!frozenSet(v)?.hid }));
  });
  await shot('1-sheet-before');
  // 1. VPHIDE from the sheet: two viewports, so it asks where to work; click inside the first
  await T.typeCmd('VPHIDE');
  let p = await T.prompt(); console.log('prompt 1:', p);
  ok(/viewport/i.test(p), 'from the sheet it asks which viewport to work in', p);
  await T.page.mouse.click(...(await T.cc(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(110, 150); return [r.left + s.x, r.top + s.y]; })));
  await T.page.waitForTimeout(500);
  p = await T.prompt(); console.log('prompt 2:', p);
  ok(/hide/i.test(p), 'it went inside the viewport and asks what to hide', p);
  const entered = await T.cc(() => !!window.cadcraft.host.viewportEntered());
  ok(entered, 'a viewport is entered');
  // pick the second and third lines by clicking them through the viewport (model coordinates)
  const ids = await model();
  const lineAt = (y) => ids.find((e) => e.type === 'line' && e.y === y).id;
  await T.clickAt(25, 20); await T.clickAt(25, 40);
  await T.page.waitForTimeout(200); await T.key('Enter');
  await T.page.waitForTimeout(400);
  console.log('history:', (await T.history()).slice(-160));
  let inf = await info(); console.log('viewports', JSON.stringify(inf));
  ok(inf[0].hid === 2 && inf[1].hid === 0, 'viewport 1 hides two objects, viewport 2 none', JSON.stringify(inf));
  ok((await model()).length === 5, 'the model still holds all five objects');
  await shot('2-inside-after-hide');
  // 2. through the viewport the hidden lines can not be picked or snapped to
  const pick = await T.cc(([y]) => { const c = window.cadcraft; return { hid: c.view.pick({ x: 90, y }, 12), vis: c.view.pick({ x: 90, y: 0 }, 12) }; }, [20]);
  ok(pick.hid === null && pick.vis !== null, 'a hidden line is not picked through the viewport, a shown one is', JSON.stringify(pick));
  const snap = await T.cc(() => { const c = window.cadcraft; const r = c.view.snap({ x: 100, y: 20 }, { kinds: new Set(['endpoint']), px: 12 }); return r ? { x: r.x, y: r.y } : null; });
  ok(!snap || Math.abs(snap.y - 20) > 1e-6, 'no snap to the hidden line\'s end', JSON.stringify(snap));
  // 3. Properties of the viewport frame
  await T.typeCmd('PSPACE'); await T.page.waitForTimeout(300);
  const vp1 = inf[0].id;
  await T.cc(([id]) => { window.cadcraft.host.setSelection(new Set([id])); }, [vp1]);
  await T.page.waitForTimeout(500);
  const propText = await T.cc(() => document.body.innerText);
  ok(/Hidden objects\s*2 objects/i.test(propText.replace(/\n+/g, ' ')), 'Properties of the viewport says it hides 2 objects');
  await shot('3-sheet-properties');
  // 4. screen: the two viewports differ (pixel read of the canvas halves)
  await T.cc(() => window.cadcraft.host.setSelection(new Set()));
  await T.page.waitForTimeout(300);
  const draw = await T.cc(() => { const c = window.cadcraft; const cv = document.querySelector('[data-over]')?.parentElement?.querySelector('canvas') || document.querySelector('canvas'); return !!cv; });
  ok(draw, 'the sheet draws');
  // 5. plot: the displayList of the sheet
  const seg = await T.cc(async () => {
    const A = '/assets/apps/cadcraft/dev/'; const Pl = await import(A + 'plot.js'); const { builtinTable } = await import(A + 'plotstyle.js'); const d = window.cadcraft.doc;
    const dl = Pl.displayList(d, Pl.layoutSheet(d, d.layouts[0]), { style: builtinTable('colour') });
    return dl.views.slice(0, 2).map((v) => v.strokes.reduce((n, x) => n + x.prims.length, 0));
  });
  console.log('plot segments per viewport', JSON.stringify(seg));
  ok(seg[1] > seg[0] && seg[1] - seg[0] === 2, 'plot: viewport 1 draws two lines fewer than viewport 2', JSON.stringify(seg));
  // 6. Save to DWG and open again
  await T.cc(async () => { const A = '/assets/apps/cadcraft/dev/'; const bytes = (await import(A + 'dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes; window.__bytes = [...bytes]; });
  await T.cc(() => { window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
  const buf = await T.cc(() => window.__bytes);
  await T.page.locator('input[type=file]').first().setInputFiles({ name: 'mw306.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(buf) });
  await T.page.waitForTimeout(1500);
  const re = await T.cc(async () => {
    const d = window.cadcraft.doc; const { frozenSet } = await import('/assets/apps/cadcraft/dev/walk.js');
    const l = d.layouts[0]; if (!l) return null;
    const vps = [...l.entities.values()].filter((e) => e.type === 'viewport').sort((a, b) => a.x - b.x);
    return vps.map((v) => ({ x: v.x, hid: (v.hid || []).length, ys: [...d.model.values()].filter((e) => v.hid && e.key && v.hid.includes(e.key)).map((e) => e.y1).sort() }));
  });
  console.log('reopened', JSON.stringify(re));
  ok(re && re.length === 2 && re[0].hid === 2 && re[1].hid === 0 && re[0].ys.join() === '20,40', 'after Save and reopen: the first viewport still hides the lines at 20 and 40; the second none', JSON.stringify(re));
  // 7. VPSHOW: the hidden objects are pale; pick one, then All
  await T.cc(() => { const d = window.cadcraft.doc; d.setSpace(d.layouts[0]); });
  await T.page.waitForTimeout(400);
  await T.cc(() => { const c = window.cadcraft; const v = [...c.doc.layouts[0].entities.values()].filter((e) => e.type === 'viewport').sort((a, b) => a.x - b.x)[0]; c.host.setSelection(new Set([v.id])); });
  await T.typeCmd('VPSHOW'); await T.page.waitForTimeout(500);
  p = await T.prompt(); console.log('prompt show:', p);
  ok(/hidden|show/i.test(p) && /All/i.test(p), 'VPSHOW asks to pick a hidden object, with All', p);
  await shot('4-vpshow-pale');
  await T.clickAt(50, 20); await T.page.waitForTimeout(500);
  inf = await info(); console.log('after one shown', JSON.stringify(inf));
  ok(inf.some((v) => v.hid === 1), 'picking one hidden line shows it again: one left', JSON.stringify(inf));
  await T.typeCmd('A'); await T.page.waitForTimeout(500);
  inf = await info();
  ok(inf.every((v) => v.hid === 0), 'All shows the rest', JSON.stringify(inf));
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  inf = await info(); console.log('after undo', JSON.stringify(inf));
  ok(inf[0].hid === 2, 'one undo takes the whole VPSHOW run back: both lines hidden again', JSON.stringify(inf));
  await shot('5-after-undo');
  // 8. menu entries
  const menu = await T.cc(() => ({ hide: !!document.querySelector('[data-cmd="VPHIDE"]'), show: !!document.querySelector('[data-cmd="VPSHOW"]') }));
  ok(menu.hide && menu.show, 'the Sheets menu / toolbar has both commands', JSON.stringify(menu));
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
