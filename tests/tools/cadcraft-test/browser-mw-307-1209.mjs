#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.307 in the lab app: READYOUTLINE, the dialog, the preview, the radius refusal, placing, undo, Save and reopen.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-mw-307-1209.mjs */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1209-harness.mjs';
const H = await start('mwcad1209', 'mw-cad');
const t0 = Date.now();
const SH = path.join(REPO, 'tmp/shots/mw-cad-1209');
try {
  const T = await H.open({});
  T.page.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  const shot = (n) => T.page.screenshot({ path: path.join(SH, 'mw307-' + n + '.png') });
  const D = (s) => `dialog[data-outlines] ${s}`;
  const polys = () => T.cc(() => [...window.cadcraft.doc.model.values()].map((e) => ({ type: e.type, closed: e.closed, n: e.pts?.length, arcs: (e.pts || []).filter((p) => p.b).length, layer: e.layer, cx: e.pts && e.pts.reduce((s, p) => s + p.x, 0) / e.pts.length })));
  await T.typeCmd('READYOUTLINE'); await T.page.waitForTimeout(600);
  ok(await T.page.locator('dialog[data-outlines]').isVisible(), 'the dialog opens');
  await shot('1-dialog-star');
  const pathLen = () => T.page.locator(D('[data-ol-preview] path')).getAttribute('d').then((d) => (d || '').length);
  ok((await pathLen()) > 50, 'the preview draws the star');
  // 1. shape list, sizes, radius
  await T.page.selectOption(D('[data-ol="shape"]'), 'tag'); await T.page.waitForTimeout(200);
  ok(await T.page.locator(D('[data-ol="hole"]')).count() === 1 && await T.page.locator(D('[data-ol="radius"]')).count() === 1, 'a tag has a hole size and a corner radius');
  const paths = await T.page.locator(D('[data-ol-preview] path')).getAttribute('d');
  ok((paths.match(/M/g) || []).length === 2, 'the tag preview shows the outline and its hole (two loops)');
  await T.page.fill(D('[data-ol="radius"]'), '3'); await T.page.waitForTimeout(150);
  await shot('2-dialog-tag-radius');
  ok(await T.page.locator(D('[data-ol="ok"]')).isEnabled(), 'radius 3 is accepted');
  await T.page.fill(D('[data-ol="radius"]'), '500'); await T.page.waitForTimeout(150);
  const err = await T.page.locator(D('[data-ol-error]')).textContent();
  console.log('error text:', err);
  ok(/too large/i.test(err) && /largest that fits is \d/.test(err) && !(await T.page.locator(D('[data-ol="ok"]')).isEnabled()), 'a radius too large is refused in words with the largest that fits; Place is off', err);
  const mx = Number((err.match(/fits is (\d+(?:\.\d+)?)/) || [])[1]);
  await T.page.fill(D('[data-ol="radius"]'), String(mx)); await T.page.waitForTimeout(150);
  ok(await T.page.locator(D('[data-ol="ok"]')).isEnabled(), 'the largest radius it named is accepted', String(mx));
  await T.page.fill(D('[data-ol="radius"]'), '3');
  await T.page.fill(D('[data-ol="hole"]'), '60'); await T.page.waitForTimeout(150);
  ok(/hole does not fit/i.test(await T.page.locator(D('[data-ol-error]')).textContent()), 'a hole that does not fit says so');
  await T.page.fill(D('[data-ol="hole"]'), '8');
  await T.page.selectOption(D('[data-ol="shape"]'), 'slot'); await T.page.waitForTimeout(200);
  ok(await T.page.locator(D('[data-ol="radius"]')).count() === 0 && /no sharp corners/i.test(await T.page.locator(D('[data-ol-info]')).textContent()), 'a slot has no corner radius field and says why');
  await T.page.selectOption(D('[data-ol="shape"]'), 'heart'); await T.page.waitForTimeout(200);
  await T.page.fill(D('[data-ol="radius"]'), '2'); await T.page.waitForTimeout(150);
  await shot('3-dialog-heart');
  await T.page.selectOption(D('[data-ol="shape"]'), 'tag'); await T.page.waitForTimeout(200);
  const back = [await T.page.inputValue(D('[data-ol="radius"]')), await T.page.inputValue(D('[data-ol="hole"]'))];
  ok(back[0] === '3' && back[1] === '8', 'switching shapes keeps each shape\'s own values', JSON.stringify(back));
  // 2. place
  await T.page.click(D('[data-ol="ok"]')); await T.page.waitForTimeout(400);
  const p = await T.prompt(); console.log('prompt:', p);
  ok(/where the outline goes/i.test(p), 'then it asks where it goes', p);
  await T.clickAt(120, 80); await T.page.waitForTimeout(500);
  let m = await polys(); console.log('model', JSON.stringify(m));
  ok(m.length === 2 && m.every((e) => e.type === 'poly' && e.closed), 'two closed polylines (the tag and its hole)');
  ok(m[0].arcs >= 6 && Math.abs(m[0].cx - 120) < 40, 'the outline has its corner arcs and sits at the click', JSON.stringify(m[0]));
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: 60, y: 40 }, { x: 180, y: 120 })); await T.page.waitForTimeout(300);
  await shot('4-placed-tag');
  // 3. undo is one step
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  ok((await polys()).length === 0, 'one undo removes the tag and its hole');
  // 4. the last sizes are remembered; place a ring and a star from the command line
  await T.typeCmd('-READYOUTLINE'); await T.page.waitForTimeout(300);
  console.log('prompt cl:', await T.prompt());
  await T.page.keyboard.type('RING'); await T.key('Enter'); await T.page.waitForTimeout(200);
  await T.key('Enter'); await T.key('Enter'); await T.page.waitForTimeout(300);
  console.log('prompt cl2:', await T.prompt());
  await T.clickAt(100, 60); await T.page.waitForTimeout(400);
  m = await polys(); console.log('after ring', JSON.stringify(m));
  ok(m.length === 2 && m.every((e) => e.n === 2 && e.arcs === 2), 'the command-line ring is two circles (each a two-point closed polyline of arcs)');
  // 5. save to DWG and reopen
  await T.cc(async () => { const A = '/assets/apps/cadcraft/dev/'; window.__bytes = [...(await import(A + 'dwg-save.js')).saveDwg(window.cadcraft.doc, { version: '2018' }).bytes]; window.cadcraft.doc.load({ entities: [], layers: [{ name: '0' }] }); });
  const buf = await T.cc(() => window.__bytes);
  await T.page.locator('input[type=file]').first().setInputFiles({ name: 'mw307.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(buf) });
  await T.page.waitForTimeout(1500);
  m = await polys(); console.log('reopened', JSON.stringify(m));
  ok(m.length === 2 && m.every((e) => e.closed && e.arcs === 2), 'after Save and reopen the ring is still two closed arc polylines');
  const menu = await T.cc(() => !!document.querySelector('[data-cmd="READYOUTLINE"]'));
  ok(menu, 'Draw has a Ready outlines button/menu entry');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
