#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.839 (s-2512, s-2517): every INSERT starts at rotation 0 and scale 1. Run: flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-insert-1206.mjs */
import { start, ok, near, finish } from './msg1206-harness.mjs';
const H = await start('msg1206cada', 'cad-insert');
const t0 = Date.now();
try {
  const T = await H.open({});
  await T.cc(() => { window.cadcraft.doc.change('t', () => { window.cadcraft.doc.defineBlock({ name: 'B1', base: { x: 0, y: 0 }, entities: [{ type: 'line', x1: 0, y1: 0, x2: 10, y2: 0 }, { type: 'line', x1: 0, y1: 0, x2: 0, y2: 6 }] }); }); });
  const ins = () => T.cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => ({ x: e.x, y: e.y, rot: e.rot, sx: e.sx })));
  console.log('\n== typed: INSERT, R 135, place; then INSERT again');
  await T.typeCmd('INSERT'); await T.typeCmd('B1'); await T.typeCmd('R'); await T.typeCmd('135'); await T.typeCmd('S'); await T.typeCmd('2'); await T.typeCmd('50,50');
  let a = await ins();
  ok(a.length === 1 && near(a[0].rot, 135 * Math.PI / 180, 1e-9) && near(a[0].sx, 2), 'first insert: 135 degrees, scale 2', JSON.stringify(a));
  await T.typeCmd('INSERT'); await T.typeCmd('B1');
  const p2 = await T.history();
  await T.typeCmd('100,100');
  a = await ins();
  ok(a.length === 2 && near(a[1].rot, 0, 1e-6), 'second insert starts at rotation 0', JSON.stringify(a));
  ok(a.length === 2 && near(a[1].sx, 1), 'second insert starts at scale 1', JSON.stringify(a));
  console.log('\n== typed: a second R in the same command keeps its angle within the command');
  await T.typeCmd('INSERT'); await T.typeCmd('B1'); await T.typeCmd('R'); await T.typeCmd('30'); await T.typeCmd('R');
  const pr = await T.prompt(); const hist = await T.history();
  ok(/30/.test(pr) || /<30/.test(hist.slice(-300)), 'inside one command the typed angle is the default of the next R', pr + ' | ' + hist.slice(-120));
  await T.typeCmd(''); await T.typeCmd('150,150');
  a = await ins();
  ok(a.length === 3 && near(a[2].rot, 30 * Math.PI / 180, 1e-9), 'third insert placed at 30 as typed', JSON.stringify(a));
  console.log('\n== from the Blocks panel');
  await T.cc(async () => { const c = window.cadcraft; });
  await T.typeCmd('INSERT'); await T.typeCmd('B1'); await T.typeCmd('R'); await T.typeCmd('90'); await T.typeCmd('200,50');
  await T.typeCmd('INSERT'); await T.typeCmd('B1'); await T.typeCmd('R');
  const hist2 = await T.history();
  ok(/<0>/.test(hist2.slice(-300)), 'the next insert offers rotation <0> in its R prompt', hist2.slice(-200));
  await T.key('Escape'); await T.key('Escape');
  await T.shot('insert');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
