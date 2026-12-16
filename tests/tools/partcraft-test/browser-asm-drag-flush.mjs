#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-drag-flush.mjs — 0.15 on the lab page: "Drag onto a face" for a part that is already placed (asm-place-ui.js).
 * A plate (fixed) and a block beside it: the block is picked up, drawn see-through, lies flat on the plate and snaps to its center;
 * F turns it the other way up; release is one undo step with a planar joint (Mod+Z puts it back); it then slides on the plate;
 * Esc and a release off every face leave it where it was; a part held to the fixed part is refused with a message; Rigid.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/partcraft-test/browser-asm-drag-flush.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.env.CC_OUT || path.join(REPO, 'tmp'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t;

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
// a 429 is the site's own rate limit on the account library calls of a shared test sign-in: counted and said, not a fault of the page
let limited = 0;
page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settled = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(150); };
const asm = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
const report = () => pc(() => window.partcraft.placer.report());
const world = (id) => pc((i) => [...window.partcraft.asmPlace.world.get(i)], id);
const screenOf = (p) => pc((q) => window.partcraft.placer.screenOf(q), p);
const moveTo = async (p, steps = 8) => { const [x, y] = await screenOf(p); await page.mouse.move(x, y, { steps }); await page.waitForTimeout(150); };
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
const drawn = () => pc(() => window.partcraft.view.instances.length);
const said = (re) => page.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: 5000 }).then(() => true, () => false);

try {
  console.log('\n== drag a placed part onto a face');
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await pc(() => window.partcraft.built());
  const text = await pc(() => {
    const { P, S, A } = window.partcraft;
    const box = (name, x0, y0, x1, y1, depth) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [x0, y0], [x1, y1]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth }); return part; };
    const a = A.newAssembly('Flush');
    A.insertPart(a, box('Plate', -60, -40, 60, 40, 10));
    A.insertPart(a, box('Block', -10, -10, 10, 10, 20), { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 110, 0, 0, 1] });
    return A.toJSON(a);
  });
  await pc((t) => window.partcraft.openText(t, 'flush.partcraft-asm.json'), text);
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await settled();
  await pc(() => { const v = window.partcraft.view; v.view('top'); v.fit(); v.orbitBy(0, -35); v.zoomBy(0.8); });
  await page.waitForTimeout(400);
  const [plate, block] = (await asm()).instances;
  const select = async (id) => { await page.click(`[data-inst="${id}"]`); await page.waitForTimeout(100); };
  const open = async () => { await select(block.id); await page.click('[data-flush-open]'); await page.waitForSelector('[data-asm-place]'); };
  const press = async (at) => { await moveTo(at, 1); await page.mouse.down(); };
  const onTop = async (id) => { const w = await world(id); return [w[12], w[13] + 20, w[14]]; };   // the middle of the block's top face
  const home = await world(block.id);
  const atHome = async () => (await world(block.id)).every((v, k) => near(v, home[k], 1e-6)) && (await asm()).joints.length === 0;

  await select(plate.id);
  ok(!(await page.$('[data-flush-open]')), 'the fixed first part has no "Drag onto a face" button');
  await open();
  ok((await page.textContent('[data-asm-place]')).includes('Drag onto a face'), 'the card says Drag onto a face');
  ok((await drawn()) === 2 && !(await report()).lifted, 'before the press both parts are drawn solid and nothing is lifted');
  await press(await onTop(block.id));
  await moveTo([3, 10, 2]);
  let r = await report();
  ok(r.lifted && r.shown && r.kind === 'face', 'dragged over the plate top: see-through copy on a face');
  ok((await drawn()) === 1, 'the part itself is not drawn while it is in the hand');
  ok(near(r.matrix[5], -1, 1e-9) && near(r.matrix[12], 0) && near(r.matrix[13], 30) && near(r.matrix[14], 0), 'the pressed (top) face lies on the plate, snapped to the face center: ' + JSON.stringify([r.matrix[12], r.matrix[13], r.matrix[14]]));
  ok(/face center/i.test(await page.textContent('[data-place-info]')), 'the card says face center');
  await page.keyboard.press('f');
  await page.waitForTimeout(150);
  r = await report();
  ok(near(r.matrix[5], 1, 1e-9) && near(r.matrix[13], 10), 'F during the drag: the other way up, still flat on the face');
  await shot('flush-1-dragging');
  await page.mouse.up(); await settled();
  let a = await asm(), w = await world(block.id), j = a.joints[0];
  ok(a.joints.length === 1 && j.type === 'planar' && j.a.inst === plate.id && j.b.inst === block.id, 'release: a planar joint from the plate to the block');
  ok(near(w[12], 0, 1e-5) && near(w[13], 10, 1e-5) && near(w[14], 0, 1e-5) && near(w[5], 1, 1e-9), 'it stays flat on the plate at its center: ' + JSON.stringify([w[12], w[13], w[14]]));
  ok(!(await page.$('[data-asm-place]')) && (await drawn()) === 2 && !(await report()).active, 'the card is gone and both parts are drawn');
  await shot('flush-2-dropped');

  console.log('\n== planar: it slides on the plate');
  await select(block.id);
  const top = await onTop(block.id), [hx, hy] = await screenOf(top);
  await press(top);
  console.log('    press ' + JSON.stringify(await pc(([x, y]) => { const h = window.partcraft.view.pickAt(x, y, { planes: false, edges: false }); return { inst: h?.inst, on: document.elementFromPoint(x, y)?.tagName, orbit: window.partcraft.view.controls.enabled }; }, [hx, hy])));
  await moveTo([30, 30, 15]);
  await page.mouse.up(); await settled();
  const s = await world(block.id);
  ok(Math.hypot(s[12] - w[12], s[14] - w[14]) > 5 && near(s[13], 10, 1e-6), 'dragging it now slides it along the face: ' + JSON.stringify([s[12], s[13], s[14]]));

  console.log('\n== held to the fixed part: not moved');
  await select(block.id);
  await page.click('[data-flush-open]');
  await page.waitForTimeout(200);
  ok(!(await page.$('[data-asm-place]')) && await said(/held to the fixed first part by a joint/), 'refused, and the status line says why');
  ok((await world(block.id)).every((v, k) => near(v, s[k], 1e-9)) && (await asm()).joints.length === 1, 'nothing changed');
  await shot('flush-3-held');

  console.log('\n== Mod+Z');
  await page.keyboard.press('Control+z'); await settled();   // the slide
  await page.keyboard.press('Control+z'); await settled();   // the drop: one step
  ok(await atHome(), 'two undos (the slide, then the drop as ONE step): the block is back beside the plate, no joint');

  console.log('\n== Esc and a release off every face');
  await open();
  await press(await onTop(block.id));
  await moveTo([0, 10, 0]);
  ok((await report()).lifted, 'lifted');
  await page.keyboard.press('Escape');
  await page.mouse.up(); await settled();
  ok(await atHome() && (await drawn()) === 2 && !(await page.$('[data-asm-place]')), 'Esc while dragging puts it back');
  await open();
  await press(await onTop(block.id));
  await moveTo([40, 0, 110]);
  ok((await report()).kind === 'free', 'over empty space the copy follows');
  await page.mouse.up(); await settled();
  ok(await atHome() && (await drawn()) === 2 && await said(/was not moved: drop it on a flat face/), 'released off every face: it stays where it was, and the status line says so');

  console.log('\n== Rigid');
  await open();
  await page.selectOption('[data-place-joint]', 'rigid');
  await press(await onTop(block.id));
  await moveTo([-20, 10, 0]);
  await page.mouse.up(); await settled();
  a = await asm();
  ok(a.joints.length === 1 && a.joints[0].type === 'rigid' && near((await world(block.id))[13], 30, 1e-5), 'a rigid joint; with the pressed face down and no F it lies on that face');
  await page.keyboard.press('Control+z'); await settled();
  ok(await atHome(), 'one undo puts it back');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log('    ' + problems.join('\n    ')); await shot('zz-failure').catch(() => {});
}
await browser.close();
if (limited) console.log('    (' + limited + ' rate-limited requests, status 429)');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
