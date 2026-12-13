#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.351 in the lab app: clearance_check and clearance_mark through the window's own tool dispatcher (control.person.call), the cloud on screen, one Undo.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw-351-1212.mjs */
import { start, ok, finish, near } from './msg1209-harness.mjs';
const H = await start('mwcad351', 'mw-cad351');
try {
  const T = await H.open({});
  T.page.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  const call = (name, args) => T.cc(async ([n, a]) => { const r = await window.cadcraft.control.person.call(n, a); return { isError: !!r.isError, data: r.structuredContent ?? JSON.parse(r.content?.[0]?.text || 'null') }; }, [name, args]);
  const names = await T.cc(() => window.cadcraft.control.person.list().map((x) => x.name));
  ok(names.includes('clearance_check') && names.includes('clearance_mark'), 'the tool list names both tools');
  const ids = await T.cc(() => {
    const d = window.cadcraft.doc; const out = {};
    d.change('seed', () => {
      d.addLayer({ name: 'A', color: 3 }); d.addLayer({ name: 'B', color: 5 });
      out.l1 = d.add({ type: 'line', layer: 'A', x1: 0, y1: 0, x2: 100, y2: 0 }).id;
      out.l2 = d.add({ type: 'line', layer: 'A', x1: 0, y1: 30, x2: 100, y2: 30 }).id;
      out.arc = d.add({ type: 'arc', layer: 'B', cx: 50, cy: -30, r: 20, a0: Math.PI / 4, a1: 3 * Math.PI / 4 }).id;
    });
    window.cadcraft.host.zoomWindow({ x: -40, y: -60 }, { x: 140, y: 60 });
    return out;
  });
  let r = await call('clearance_check', { a: { ids: [ids.l1] }, b: { ids: [ids.l2] } });
  console.log(JSON.stringify(r.data));
  ok(!r.isError && near(r.data.distance, 30) && near(r.data.point_a.y, 0) && near(r.data.point_b.y, 30), '1. two lines 30 apart: distance 30 and the two nearest points', JSON.stringify(r.data));
  r = await call('clearance_check', { a: { layer: 'A' }, b: { layer: 'B' }, min_gap: 20 });
  console.log(JSON.stringify(r.data));
  ok(!r.isError && r.data.pairs.length === 1 && near(r.data.pairs[0].distance, 10), '2. layer A against B, min_gap 20: one pair, distance 10', JSON.stringify(r.data));
  const x = await T.cc(() => { const d = window.cadcraft.doc; let id; d.change('x', () => { id = d.add({ type: 'line', layer: 'B', x1: 50, y1: -20, x2: 50, y2: 40 }).id; }); return id; });
  r = await call('clearance_check', { a: { ids: [ids.l1] }, b: { ids: [x] } });
  ok(r.data.distance === 0 && r.data.touching === true, '3. crossing lines: distance 0, touching', JSON.stringify(r.data));
  await T.cc((id) => window.cadcraft.doc.change('del', () => window.cadcraft.doc.remove(id)), x);
  const n0 = await T.cc(() => window.cadcraft.doc.count());
  r = await call('clearance_mark', { a: { layer: 'A' }, b: { layer: 'B' }, min_gap: 20 });
  console.log(JSON.stringify(r.data));
  await T.page.waitForTimeout(400);
  const after = await T.cc(() => { const d = window.cadcraft.doc; return { n: d.count(), cloud: [...d.model.values()].filter((e) => e.layer === 'Clearance').map((e) => ({ type: e.type, n: e.pts?.length })) }; });
  ok(!r.isError && after.n === n0 + 1 && after.cloud.length === 1 && after.cloud[0].type === 'poly', '4. clearance_mark: a cloud on layer Clearance', JSON.stringify(after));
  await T.shot('mw351-cloud');
  await T.page.click('[data-cmd-input]'); await T.page.keyboard.type('U'); await T.page.keyboard.press('Enter'); await T.page.waitForTimeout(500);
  const undone = await T.cc(() => window.cadcraft.doc.count());
  ok(undone === n0, '4b. one Undo removes the cloud', undone + ' vs ' + n0);
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
finish();
