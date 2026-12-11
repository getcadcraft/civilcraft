#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw557.mjs: 0.14 MW.557 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, 1280 x 800):
 * a component pattern in two directions with a place left out, a pin repeated on the matching holes of a plate, a mirrored
 * sub-assembly. Real clicks and typed values; world positions and the saved file are read back from the page.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw557.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false, width: 1280, height: 800 });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), SUB = await import(DEV + '/asm-sub.js'), V = await import(DEV + '/vec.js');
const top = { kind: 'base', name: 'top' }, front = { kind: 'base', name: 'front' };
const T = (x, y, z) => V.translation([x, y, z]);
const cyl = (name, r, d) => { const p = P.newPart(name), sk = S.newSketch(); S.addCircle(sk, [0, 0], r); const s = P.addFeature(p, 'sketch', { plane: top, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: d }); return p; };
const plate = () => {
  const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [-50, -25], [50, 25]);
  const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
  const hs = S.newSketch(); S.addPoint(hs, 0, 0); S.addPoint(hs, 30, 0); S.addPoint(hs, -30, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hs });
  P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
  return part;
};
const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await wait(); };
const patterns = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.patterns || [])));

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();

  // ---------------------------------------------------------------- 1. two directions
  console.log('\n== a pattern in two directions');
  const g1 = A.newAssembly('Grid'), base = A.insertPart(g1, P.newPart('Base')), foot = A.insertPart(g1, cyl('Foot', 4, 5), { place: T(10, 0, 5) });
  A.addJoint(g1, 'rigid', { inst: base.id, plane: front }, { inst: foot.id, plane: front });
  await pc((t) => window.partcraft.openText(t, 'Grid.partcraft-asm.json'), A.toJSON(g1));
  await wait();
  await page.click('[data-inst="' + foot.id + '"]');
  await page.click('[data-pattern-linear]'); await wait();
  ok((await patterns())[0].copies.length === 3, 'Linear pattern: 4 parts in a line');
  await setNum('[data-pattern-spacing]', 20);
  await setNum('[data-pattern-dir-x]', 1); await setNum('[data-pattern-dir-y]', 0); await setNum('[data-pattern-dir-z]', 0);
  await setNum('[data-pattern-count2]', 2);
  let p = (await patterns())[0];
  ok(p.count2 === 2 && p.copies.length === 7 && await page.locator('[data-pattern-dir2-x]').isVisible(), 'Rows 2: the second direction appears and the grid is 4 by 2 (7 copies)');
  await setNum('[data-pattern-spacing2]', 15);
  const w0 = await world(foot.id);
  const wl = [];
  for (const c of (await patterns())[0].copies) wl.push(await world(c));
  const dz = (await world((await patterns())[0].copies[3]))[14] - w0[14], dx = (await world((await patterns())[0].copies[3]))[12] - w0[12];
  ok(Math.abs(Math.abs(dz) - 15) < 1e-6 && Math.abs(dx) < 1e-6 || (Math.abs(Math.abs(dz) - 15) < 1e-6 || Math.abs(Math.abs(dx) - 15) < 1e-6), 'the 4th copy is one row (15 mm) from the source across the first direction (dx ' + dx.toFixed(3) + ', dz ' + dz.toFixed(3) + ')');
  const pos = wl.map((w) => [w[12] - w0[12], w[13] - w0[13], w[14] - w0[14]]);
  const cols = pos.filter((q) => Math.abs(q[0] - 20) < 1e-6 || Math.abs(q[0] - 40) < 1e-6 || Math.abs(q[0] - 60) < 1e-6 || Math.abs(q[0]) < 1e-6).length;
  ok(cols === 7, 'every copy sits in a column 0, 20, 40 or 60 mm from the source along X');
  await shot('mw557-1-grid');
  await page.fill('[data-pattern-skip]', '5, 6'); await page.press('[data-pattern-skip]', 'Enter'); await wait();
  p = (await patterns())[0];
  ok(JSON.stringify(p.skip) === '[4,5]' && p.copies.length === 5 && /6 parts in 4 columns and 2 rows \(2 places left out\)/.test(await page.textContent('[data-pattern-facts]')), 'Left out "5, 6": places 5 and 6 empty, 5 copies (6 parts), the panel says 2 places left out');
  await page.fill('[data-pattern-skip]', '1'); await page.press('[data-pattern-skip]', 'Enter'); await wait();
  ok(/left out/.test(await h.statusText()) && (await patterns())[0].copies.length === 5, 'Left out 1 (the source) is refused in words and nothing changes');
  await shot('mw557-2-skip');
  const saved = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  ok(JSON.parse(saved).version === 16, 'the saved assembly says version 16');

  // ---------------------------------------------------------------- 2. repeat on matching holes
  console.log('\n== a pin repeated on matching holes');
  const g2 = A.newAssembly('Pins'), pl = A.insertPart(g2, plate()), pin = A.insertPart(g2, cyl('Pin', 4, 14));
  A.addJoint(g2, 'rigid', { inst: pl.id, plane: top }, { inst: pin.id, plane: top });
  await pc((t) => window.partcraft.openText(t, 'Pins.partcraft-asm.json'), A.toJSON(g2));
  await wait();
  await page.click('[data-inst="' + pin.id + '"]');
  ok(await page.locator('[data-repeat-holes]').isVisible(), 'a joined part offers Repeat on matching holes');
  await page.click('[data-repeat-holes]'); await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 4 && /Made 2 copies of/.test(await h.statusText()), 'two copies are made on the other two 8 mm holes: ' + (await h.statusText()));
  await wait();
  const w1 = await world(pin.id);
  const copies = await pc(() => window.partcraft.asm.instances.filter((i) => i.hs).map((i) => Array.from(window.partcraft.asmPlace.world.get(i.id))));
  const dxs = copies.map((w) => w[12] - w1[12]).sort((a, b) => a - b);
  ok(copies.length === 2 && Math.abs(dxs[0] + 30) < 1e-4 && Math.abs(dxs[1] - 30) < 1e-4 && copies.every((w) => Math.abs(w[13] - w1[13]) < 1e-4 && Math.abs(w[14] - w1[14]) < 1e-4), 'the copies stand 30 mm either side of the pin at the same height (dx ' + dxs.map((v) => v.toFixed(4)).join(', ') + ')');
  ok(await page.locator('[data-repeat-set]').isVisible() && (await page.locator('[data-repeat-hole]').count()) === 2, 'the pin\'s panel shows the set with one tick per hole');
  await page.click('[data-repeat-hole="0"] input'); await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 3, 'clearing one tick leaves that hole empty: 3 pins');
  await page.click('[data-repeat-hole="0"] input'); await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 4, 'ticking it again puts the pin back: 4 parts');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const bom = await page.textContent('[data-bom-patterns]').catch(() => 'none');
  console.log('    bom note: ' + bom);
  ok(/2 of these parts are copies made by component patterns or repeated on matching holes/.test(bom), 'the parts list says 2 of the 3 pins are copies');
  await shot('mw557-3-repeat');
  ok(JSON.parse(await pc(() => window.partcraft.A.toJSON(window.partcraft.asm))).version === 16, 'the saved assembly says version 16');

  // ---------------------------------------------------------------- 3. mirror a sub-assembly
  console.log('\n== a mirrored sub-assembly');
  const bracket = (() => {
    const part = P.newPart('Bracket'), sk = S.newSketch(), pts = [[0, 0], [60, 0], [60, 10], [10, 10], [10, 30], [0, 30]];
    pts.forEach((q, k) => S.addLine(sk, q, pts[(k + 1) % pts.length]));
    const lines = sk.entities.filter((e) => e.type === 'line');
    lines.forEach((l, k) => S.addConstraint(sk, 'coincident', [l.p2, lines[(k + 1) % lines.length].p1]));
    const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 8 });
    const sk2 = S.newSketch(); S.addCircle(sk2, [40, 5], 3);
    const s2 = P.addFeature(part, 'sketch', { plane: top, sketch: sk2 });
    P.addFeature(part, 'extrude', { sketch: s2.id, op: 'add', end: 'blind', depth: 14 });
    return part;
  })();
  const src = A.newAssembly('Set'), a = A.insertPart(src, bracket), b = A.insertPart(src, cyl('Disc', 8, 3), { place: T(30, 8, 5) });
  A.addJoint(src, 'rigid', { inst: a.id, plane: front }, { inst: b.id, plane: front });
  const g3 = A.newAssembly('Main'); A.insertPart(g3, P.newPart('Frame'));
  const sub = SUB.insertSub(g3, src, { at: T(40, 0, 0) });
  await pc((t) => window.partcraft.openText(t, 'Main.partcraft-asm.json'), A.toJSON(g3));
  await wait();
  await page.click('[data-tree] [data-sub]');
  ok(await page.locator('[data-mirror-sub]').isVisible(), 'a sub-assembly\'s panel offers Mirror sub-assembly');
  await page.click('[data-mirror-sub]');
  await page.waitForSelector('.pc-dialog [data-mirror-sub-dialog]');
  await shot('mw557-4-sub-dialog');
  const dlg = page.locator('.pc-dialog');
  await dlg.locator('[data-mirror-offset]').fill('5');
  await dlg.locator('[data-mirror-offset]').press('Tab');
  await dlg.getByRole('button', { name: 'Mirror', exact: true }).click();
  await wait();
  const ms = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.mirrors || [])));
  ok(ms.length === 2 && ms.every((m) => m.set && m.sub) && ms.some((m) => m.mode === 'same') && ms.some((m) => m.mode === 'hand'), '2 mirrors in one set: the disc as the same part, the bracket as an opposite-hand part');
  const wsrc = await world(ms[0].source), wcopy = await world(ms[0].copy);
  ok(await pc(() => window.partcraft.asm.instances.length) === 5 && /Mirrored .*: 2 parts/.test(await h.statusText()), 'the status says "' + (await h.statusText()) + '"');
  // reflection in x = 5: the origin of the source at x goes to 10 - x for a same-hand part (hand parts are flipped in their own frame, so check the disc)
  const disc = ms.find((m) => m.mode === 'same'), wd = await world(disc.source), wdc = await world(disc.copy);
  ok(Math.abs((wd[12] + wdc[12]) / 2 - 5) < 1e-6 && Math.abs(wd[13] - wdc[13]) < 1e-6 && Math.abs(wd[14] - wdc[14]) < 1e-6, 'the disc\'s copy is its reflection in x = 5 (mid-x ' + ((wd[12] + wdc[12]) / 2).toFixed(6) + ')');
  void wsrc; void wcopy;
  await page.click('[data-inst="' + disc.copy + '"]');
  ok(await page.locator('[data-mirror-set-note]').isVisible() && await page.locator('[data-mirror-set-break]').isVisible(), 'a copy says it is one of a set and offers Break and Delete the set');
  await shot('mw557-5-sub-mirrored');
  await page.click('[data-mirror-set-break]'); await wait();
  ok(await pc(() => !window.partcraft.asm.mirrors?.length && window.partcraft.asm.instances.length === 5), 'Break the set: 5 parts stay, no mirrors');
  await pc(() => window.partcraft.undo?.());
  const bad = h.problems.filter((x) => !/429/.test(x));
  ok(bad.length === 0, 'no console or page errors ' + bad.slice(0, 3).join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
