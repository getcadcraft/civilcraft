#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** s-2586 in the lab app: MAKEVIEWPORT takes the shown <default> for the sheet and the scale on Enter.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-mvp-1209.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('msg1209mvp', 'cad-mvp');
const t0 = Date.now();
try {
  const T = await H.open({});
  await T.cc(() => { const c = window.cadcraft; c.doc.meta.units = 'millimeters'; let id; c.doc.change('r', () => { const e = c.doc.add({ type: 'poly', layer: '0', closed: true, pts: [[0, 0], [9000, 0], [9000, 6000], [0, 6000]].map(([x, y]) => ({ x, y, b: 0 })) }); id = e.id; }); c.host.setSelection(new Set([id])); c.host.zoomWindow({ x: -500, y: -500 }, { x: 9500, y: 6500 }); });
  const layouts = () => T.cc(() => window.cadcraft.doc.layouts.map((l) => ({ name: l.name, vps: [...l.entities.values()].filter((e) => e.type === 'viewport').length })));
  const enter = async () => { await T.page.click('[data-cmd-input]'); await T.key('Enter'); };
  // 1. no sheet yet: default is New, scale default is the fitting one
  await T.typeCmd('MAKEVIEWPORT');
  const p1 = await T.prompt(); console.log('1:', p1);
  ok(/<New>/.test(p1), 'sheet prompt shows <New>', p1);
  await enter();
  const p2 = await T.prompt(); console.log('2:', p2);
  const m = p2.match(/<([^>]+)>/); ok(!!m && /^1:\d+/.test(m[1]), 'scale prompt shows a default scale', p2);
  await T.shot('1-scale-prompt');
  await enter();
  await T.page.waitForTimeout(300);
  const a = await layouts(); console.log('after first', JSON.stringify(a), 'default was', m && m[1]);
  ok(a.length === 1 && a[0].vps === 1, 'Enter, Enter made one sheet with one viewport (no error)', JSON.stringify(a));
  const hist = await T.history(); ok(!/not a scale/i.test(hist), 'no "not a scale" message', hist.slice(-200));
  await T.shot('2-first-sheet');
  // 2. back in the model, select, run again: the default sheet is now the first sheet (not a new one made)
  await T.cc(() => { const c = window.cadcraft; c.doc.setSpace(null); const r = [...c.doc.model.values()].find((e) => e.type === 'poly'); c.host.setSelection(new Set([r.id])); });
  await T.typeCmd('MAKEVIEWPORT');
  const q1 = await T.prompt(); console.log('3:', q1);
  ok(new RegExp('<' + a[0].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '>').test(q1), 'sheet prompt shows the existing sheet as default', q1);
  await enter(); await enter();
  const q3 = await T.prompt(); console.log('4:', q3);
  ok(/center|click/i.test(q3), 'then asks where it goes (existing sheet)', q3);
  await enter();   // Enter = centered
  await T.page.waitForTimeout(300);
  const b = await layouts(); console.log('after second', JSON.stringify(b));
  ok(b.length === 1 && b[0].vps === 2, 'second run: same sheet, now two viewports, no new sheet', JSON.stringify(b));
  await T.shot('3-second');
  // 3. another command with a text default: Enter takes it (hatch pattern default)
  const un = await T.cc(() => window.cadcraft.doc.undoStack.length);
  await T.typeCmd('U'); await T.page.waitForTimeout(150);
  const c = await layouts(); ok(c[0].vps === 1, 'one undo takes the second viewport away', JSON.stringify(c));
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
