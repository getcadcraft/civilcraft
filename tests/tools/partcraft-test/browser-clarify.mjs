#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-clarify.mjs: MW.12 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): "clarify selection".
 * A 40 x 30 x 20 box seen from the corner: the pointer over the front face has the back face hidden behind it. Shift+L and a held click
 * list what is under the pointer front to back; the nearer face turns see-through while the list is open; a row picks the hidden face;
 * the selection filter's kinds are respected.   PC_EXACT=0 node tools/partcraft-test/browser-clarify.mjs [--state <file>] [--out <dir>]
 * The Library's own hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;

const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const rows = () => page.$$eval('[data-clarify-row]', (els) => els.map((e) => ({ text: e.textContent.trim(), sel: e.getAttribute('aria-selected') })));
const isOpen = () => page.locator('[data-clarify]').count().then((n) => n === 1);
const ghost = () => pc(() => { const v = window.partcraft.view; return v._ghost ? { drawn: v.mesh.geometry.index?.count / 3, veil: !!v._ghost.veil } : null; });
const total = () => pc(() => window.partcraft.view.data.indices.length / 3);
const picked = () => pc(() => { const p = window.partcraft.pick; return p ? { kind: p.kind, point: p.point, n: p.tris?.length ?? null } : null; });
const dist = (pt) => pc((p) => window.partcraft.view.camera.position.distanceTo(new (window.partcraft.view.camera.position.constructor)(p[0], p[1], p[2])), pt);
const hoverTris = () => pc(() => { const o = window.partcraft.view.hover; return o ? (o.isInstancedMesh ? 'edge' : o.geometry.type === 'SphereGeometry' ? 'point' : 'tris:' + o.geometry.attributes.position.count / 3) : null; });

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const front = { kind: 'base', name: 'front' };
  const part = P.newPart('CL');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 });
  await pc(([t]) => window.partcraft.openText(t, 'MW12.partcraft.json'), [P.toJSON(part)]); await built(); await page.waitForTimeout(400);
  await pc(() => window.partcraft.view.view('front')); await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(400);
  const centre = await proj([20, 15, 20]);
  const nTri = await total();
  await page.mouse.move(centre[0], centre[1]); await page.waitForTimeout(300);

  console.log('\n== the key');
  await page.locator('canvas[data-gl]').focus().catch(() => {});
  await page.keyboard.press('Shift+L');
  ok(await isOpen(), 'Shift+L opens the list at the pointer');
  let r = await rows();
  console.log('   rows: ' + JSON.stringify(r));
  const faceRows = r.filter((x) => /^Face/.test(x.text));
  ok(faceRows.length >= 2, `it lists the front face and the face hidden behind it (${faceRows.length} face rows)`);
  ok(r[0].sel === 'true' && r.slice(1).every((x) => x.sel === 'false'), 'the nearest row is the one on');
  ok(await ghost() === null, 'on the first row nothing is in front, so nothing is see-through');
  ok(/under the pointer/i.test(await page.textContent('.cl-head')), 'the heading says what the list is');
  await shot('clarify-1-open');

  console.log('\n== see through to the hidden face');
  await page.keyboard.press('ArrowDown');
  r = await rows();
  ok(r[1].sel === 'true' && r[0].sel === 'false', 'Down moves to the next row');
  const g = await ghost();
  ok(g && g.veil && g.drawn < nTri, `the face in front is see-through while row 2 is on: ${g && g.drawn} of ${nTri} triangles drawn solid, veil ${g && g.veil}`);
  ok(await hoverTris() === 'tris:2', 'the face behind is lit: ' + await hoverTris());
  await shot('clarify-2-seethrough');
  await page.keyboard.press('Tab');
  ok((await rows()).findIndex((x) => x.sel === 'true') === (r.length > 2 ? 2 : 0), 'Tab moves on (wraps at the end)');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  ok(!(await isOpen()), 'Enter closes the list');
  ok(await ghost() === null && await pc(() => !window.partcraft.view.visTri) && (await pc(() => window.partcraft.view.mesh.geometry.index)) === null, 'the view is put back: nothing see-through, all triangles drawn');
  const p = await picked();
  ok(p?.kind === 'face', 'the row picked a face: ' + JSON.stringify(p));
  const dFar = await dist(p.point), dNear = await dist([20, 15, 20]);
  ok(dFar > dNear + 10, `it is the face behind (${dFar.toFixed(1)} from the eye against ${dNear.toFixed(1)} for the front face)`);
  await shot('clarify-3-picked-hidden');

  console.log('\n== Esc, and a click on a row');
  await page.mouse.move(centre[0], centre[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  ok(!(await isOpen()) && await ghost() === null, 'Esc closes the list and puts the view back');
  ok((await picked())?.point?.[2] !== undefined && await dist((await picked()).point) === dFar, 'Esc picked nothing new');
  await page.keyboard.press('Shift+L');
  await page.locator('[data-clarify-row="0"]').click();
  ok(!(await isOpen()), 'a click on a row closes the list');
  ok(await dist((await picked()).point) < dFar - 10, 'and picks that row: the front face');

  console.log('\n== a held click');
  await pc(() => window.partcraft.view.setHighlight(null));
  const before = await picked();
  await page.mouse.move(centre[0], centre[1]); await page.mouse.down(); await page.waitForTimeout(800);
  ok(await isOpen(), 'press and hold still for half a second: the list opens');
  await page.mouse.up(); await page.waitForTimeout(300);
  ok(await isOpen(), 'letting go keeps it open and the click picks nothing: ' + JSON.stringify(await picked()) + ' vs ' + JSON.stringify(before));
  ok(JSON.stringify(await picked()) === JSON.stringify(before), 'the selection did not change');
  await page.mouse.click(centre[0] + 200, centre[1] - 250); await page.waitForTimeout(300);
  ok(!(await isOpen()), 'a click away closes the list');
  await page.mouse.move(centre[0], centre[1]); await page.mouse.down(); await page.mouse.move(centre[0] + 30, centre[1]); await page.waitForTimeout(800); await page.mouse.up();
  ok(!(await isOpen()), 'press then drag (orbit) does not open the list');

  console.log('\n== the selection filter');
  await pc(() => window.partcraft.selFilter.set(['faces']));
  await page.mouse.move(centre[0], centre[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L');
  r = await rows();
  ok(r.length >= 2 && r.every((x) => /^Face/.test(x.text)), 'Faces only: just faces are listed ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.selFilter.set(['edges']));
  await page.keyboard.press('Shift+L');
  r = await rows();
  ok(r.every((x) => /^Edge|Nothing/.test(x.text)), 'Edges only: no faces listed ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  const edgePt = await proj([20, 30, 20]);
  await page.mouse.move(edgePt[0], edgePt[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L');
  r = await rows();
  ok(r.filter((x) => /^Edge/.test(x.text)).length >= 2, 'at the top edge, the edge behind is listed too (edges through the part): ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.selFilter.set(['points']));
  const cp = await proj([40, 30, 20]);
  await page.mouse.move(cp[0], cp[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L');
  r = await rows();
  ok(r.some((x) => /^Corner/.test(x.text)), 'Points: the corner is listed: ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Enter'); 
  ok((await picked())?.kind === 'point', 'Enter picks the corner');
  await pc(() => window.partcraft.selFilter.set([]));
  await page.mouse.move(centre[0], centre[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L');
  await page.waitForTimeout(100);
  await shot('clarify-4-filter-off');
  await page.keyboard.press('Escape');

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors (429 lines excused: ' + (h.problems.length - bad.length) + ')' + (bad.length ? ':\n    ' + bad.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
