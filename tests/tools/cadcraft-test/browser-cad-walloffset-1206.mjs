#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.847 (s-2333) in the lab app: WALLOFFSET asks distance or Through, Copy, then the wall once per offset and the side.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-walloffset-1206.mjs */
import { start, ok, near, finish } from './msg1206-harness.mjs';
const H = await start('msg1206wo', 'cad-walloffset');
const t0 = Date.now();
try {
  const T = await H.open({});
  // a room from the wall tool: four walls, the south one along y=0
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: -1500, y: -2500 }, { x: 5500, y: 4500 }));
  await T.typeCmd('WALLRECT'); await T.typeCmd('0,0'); await T.typeCmd('4000,3000');
  await T.page.waitForTimeout(200);
  const walls = () => T.cc(() => { const d = window.cadcraft.doc; return [...d.model.values()].filter((e) => e.type === 'insert' && e.xd?.CADCRAFT_WALL).map((e) => ({ id: e.id, x: e.x, y: e.y })); });
  const n0 = (await walls()).length;
  console.log('walls drawn', n0);
  ok(n0 === 4, 'four walls drawn to start with', String(n0));
  const undoN = () => T.cc(() => window.cadcraft.doc.undoStack.length);
  const u0 = await undoN();
  await T.typeCmd('WALLOFFSET');
  const p1 = await T.prompt(); console.log('1:', p1);
  ok(/offset distance/i.test(p1) && /through/i.test(p1), 'first question is the offset distance with Through', p1);
  await T.shot('1-distance');
  await T.typeCmd('300');
  const p2 = await T.prompt(); console.log('2:', p2);
  ok(/copy/i.test(p2) && /yes/i.test(p2) && /no/i.test(p2) && /<N>/.test(p2), 'second question is Copy [Yes/No] with N as the default', p2);
  await T.typeCmd('Y');
  const p3 = await T.prompt(); console.log('3:', p3);
  ok(/click the wall to offset/i.test(p3), 'third is Click the wall to offset', p3);
  await T.shot('2-wall');
  await T.clickAt(2000, 0);
  const p4 = await T.prompt(); console.log('4:', p4);
  ok(/click the side/i.test(p4), 'then Click the side', p4);
  await T.clickAt(2000, -1000);
  const p5 = await T.prompt(); console.log('5:', p5);
  ok(/click the wall to offset/i.test(p5) && !/distance|copy/i.test(p5.replace(/offset/i, '')), 'back at the wall question (no distance or Copy question again)', p5);
  let w = await walls();
  ok(w.length === 5, 'Copy yes made a fifth wall', String(w.length));
  ok((await undoN()) === u0 + 2 || (await undoN()) > u0, 'the offset is on the undo stack', String(await undoN()));
  const ys = [...new Set(w.map((x) => Math.round(x.y)))].sort((a, b) => a - b);
  console.log('ys', ys);
  ok(ys.includes(-300), 'the copy is on y = -300 (300 below the south wall, the side clicked)', JSON.stringify(ys));
  await T.shot('3-after-first');
  // next wall, same distance and copy: the original again, other side
  const uA = await undoN();
  await T.clickAt(2000, 0); await T.clickAt(2000, -1500);
  w = await walls();
  ok(w.length === 6, 'a second offset in the same run made a third wall', String(w.length));
  // the engine folds a whole command run into one undo step (the same as OFFSET): the run's steps so far are still one change each inside it
  ok((await undoN()) === uA + 1, 'the second offset adds one change', String((await undoN()) - uA));
  await T.key('Escape');
  const uB = await undoN();
  await T.typeCmd('U'); await T.page.waitForTimeout(150);
  console.log('undo stack', uB, '->', await undoN());
  ok((await walls()).length === 4, 'one undo takes back the whole WALLOFFSET run (both copies), as with OFFSET', String((await walls()).length));
  // the next run remembers the answers
  await T.typeCmd('WALLOFFSET');
  const q1 = await T.prompt(); console.log('again 1:', q1);
  ok(/<300>/.test(q1), 'the distance is remembered: <300>', q1);
  await T.key('Enter');
  const q2 = await T.prompt(); console.log('again 2:', q2);
  ok(/<Y>/.test(q2), 'the copy choice is remembered: <Y>', q2);
  await T.key('Enter');
  await T.key('Enter');   // Enter at the wall question ends the command
  await T.page.waitForTimeout(150);
  const q3 = await T.prompt();
  ok(!/click the wall/i.test(q3), 'Enter at the wall question ends the command', q3);
  // Through: the side click sets the distance; move (copy No)
  await T.typeCmd('WALLOFFSET'); await T.typeCmd('T'); await T.typeCmd('N');
  const wBefore = (await walls()).map((x) => Math.round(x.y)).sort((a, b) => a - b);
  await T.clickAt(2000, 0); await T.clickAt(2000, -700);
  const wAfter = (await walls()).map((x) => Math.round(x.y)).sort((a, b) => a - b);
  console.log('through', JSON.stringify(wBefore), JSON.stringify(wAfter));
  ok(wAfter.length === wBefore.length && wAfter.some((y, i) => Math.abs(y - wBefore[i]) > 1), 'Through with Copy no moves a wall (no new wall)', JSON.stringify(wAfter));
  await T.key('Escape');
  await T.shot('4-through');
  const uC = await undoN(); await T.typeCmd('U'); await T.page.waitForTimeout(150);
  ok((await walls()).map((x) => Math.round(x.y)).sort((a, b) => a - b).join() === wBefore.join(), 'undo of a single Through offset puts the wall back', String(uC));
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
