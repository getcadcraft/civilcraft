#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1082.mjs — MW.1082: Assembly › Mount on this part on the lab page. A plate with four 6.6 mm holes lies on a square tube:
 * Through with screws (holes in both walls, four screws with washers and nuts), Undo and Redo, slide the plate 100 mm, One wall
 * (holes only, said in words), Remove mount, a part that touches nothing, save and reopen.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw1082.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: process.env.PC_EXACT === '1' });
const { page, ok, pc, shot, near } = h;
const url = (p) => (process.platform === 'win32' ? 'file:///' + p.replace(/\\/g, '/') : p);
const I = await import(url(DEV + 'i18n.js'));
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(url(DEV + 'assembly.js')), P = await import(url(DEV + 'part.js')), S = await import(url(DEV + 'sketch.js'));
const TOP = { kind: 'base', name: 'top' };
const prism = (name, draw, depth) => { const p = P.newPart(name); const sk = S.newSketch(); draw(sk); const s = P.addFeature(p, 'sketch', { plane: TOP, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); return p; };
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const RZ = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const rect = (sk, w, hh) => S.addRect(sk, [-w / 2, -hh / 2], [w / 2, hh / 2]);
const plate = prism('Plate', (sk) => { rect(sk, 80, 60); for (const x of [-25, 25]) for (const y of [-10, 10]) S.addCircle(sk, [x, y], 3.3); }, 6);
const tube = prism('Tube', (sk) => { rect(sk, 40, 40); rect(sk, 34, 34); }, 400);
const loose = prism('Loose', (sk) => rect(sk, 10, 10), 10);
const asm = A.newAssembly('Frame');
const tb = A.insertPart(asm, tube, { place: RZ });
const pl = A.insertPart(asm, plate, { place: T(-100, 20, 0) });
const lo = A.insertPart(asm, loose, { place: T(500, 500, 500) });
asm.parts[tb.part].material = { name: 'Steel', density: 7.85 };
const file = A.toJSON(asm);

const wait = async () => { await pc(async () => { await window.partcraft.built(); await window.partcraft.asmBuilt(); }); await page.waitForTimeout(500); };
const discard = async () => { const d = page.locator('dialog[open] button', { hasText: /Discard/ }); if (await d.count()) { await d.first().click(); await page.waitForTimeout(500); } };
const openText = async (text) => { await h.open(); await page.waitForTimeout(1200); await discard(); await pc((t) => { window.partcraft.openText(t, 'Frame.partcraft-asm.json'); }, text); await page.waitForTimeout(800); await discard(); await page.waitForFunction(() => window.partcraft.asm?.instances.length >= 3, null, { timeout: 60000 }); await wait(); };
const volumes = () => pc(() => window.partcraft.view3d.instances.map((o) => { const P = o.data.positions, J = o.data.indices; let v = 0; for (let t = 0; t < J.length; t += 3) { const a = J[t] * 3, b = J[t + 1] * 3, c = J[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) + P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return [o.id, v]; }));
const vol = async () => Object.fromEntries(await volumes());
const count = () => pc(() => window.partcraft.asm.instances.length);
const status = () => page.textContent('[data-status]');
const hole = (h6) => Math.PI * 6.6 * 6.6 / 4 * h6;
const select = (id) => pc((i) => window.partcraft.asmSelect('inst', i), id);
/** The command's button: a click when it is on screen, else the same button's own click (a narrow window can fold the group away). */
const cmd = async () => { const b = page.locator('.pc-tools [data-cmd="asm-mount"]'); if (await b.isVisible()) await b.click(); else await pc(() => document.querySelector('.pc-tools [data-cmd="asm-mount"]').click()); };
const mount = async (depth, screws = true) => {
  await select(pl.id); await page.waitForTimeout(300);
  await cmd();
  await page.waitForSelector('[data-mount-dialog]', { timeout: 10000 });
  await page.selectOption('[data-mount-depth]', depth);
  await page.waitForTimeout(300);
  const n = await page.getAttribute('[data-mount-count]', 'data-mount-count');
  const line = await page.textContent('[data-mount-count]');
  await shot('mw1082-dialog-' + depth);
  await page.click('dialog[open] button[data-key="ok"], .pc-dialog button[data-key="ok"]');
  await wait();
  return { n, line };
};
let full;
try {
  console.log('\n== 1. Through, screws on');
  await openText(file);
  let v = await vol();
  full = v[tb.id];
  ok(near(full, 400 * (40 * 40 - 34 * 34), 1), 'a whole tube: ' + full.toFixed(1));
  const m = await mount('through');
  ok(m.n === '4' && /4 holes in .*4 screws/.test(m.line), 'the window counts: ' + m.line);
  v = await vol();
  ok(near(full - v[tb.id], 4 * hole(6), 1), 'four holes through both walls of the tube: ' + (full - v[tb.id]).toFixed(2) + ' mm³ gone');
  ok(await count() === 3 + 16, 'four screws, each with two washers and a nut: ' + await count() + ' parts');
  const st = await status();
  ok(/4 holes cut, 4 screws/.test(st), 'the result line names the counts: ' + st);
  ok(near(v[pl.id], 80 * 60 * 6 - 4 * hole(6), 2), 'the plate itself is not cut: ' + v[pl.id].toFixed(1));
  await pc(() => window.partcraft.view3d.view('iso')); await page.waitForTimeout(600);
  await shot('mw1082-1-mounted');
  const tree = await page.textContent('[data-mount-row]');
  ok(/Mounted on Tube.*: 4 holes, 4 screws/.test(tree), 'the part\'s panel says so: ' + tree.replace(/\s+/g, ' '));

  console.log('\n== 2. Undo, Redo');
  await page.click('[data-cmd="undo"]'); await wait();
  v = await vol();
  ok(await count() === 3 && near(v[tb.id], full, 0.5), 'one Undo: the holes and the screws are gone');
  await page.click('[data-cmd="redo"]'); await wait();
  v = await vol();
  ok(await count() === 19 && near(full - v[tb.id], 4 * hole(6), 1), 'Redo brings them back');

  console.log('\n== 3. slide the plate 100 mm along the tube');
  const before = await pc(() => window.partcraft.asm.instances.filter((i) => i.hs).map((i) => i.place[12]).sort((a, b) => a - b));
  await pc((id) => window.partcraft.commitAsm('slide', () => { const i = window.partcraft.asm.instances.find((x) => x.id === id); i.place = [...i.place]; i.place[12] -= 100; }), pl.id);
  await wait();
  v = await vol();
  const after = await pc(() => window.partcraft.asm.instances.filter((i) => i.hs).map((i) => i.place[12]).sort((a, b) => a - b));
  ok(await count() === 19 && near(full - v[tb.id], 4 * hole(6), 1), 'still four holes and sixteen fasteners, the old places whole (' + (full - v[tb.id]).toFixed(1) + ' gone)');
  ok(before.every((x, k) => near(x - after[k], 100, 0.01)), 'every fastener moved 100 mm with the plate');
  await shot('mw1082-3-slid');

  console.log('\n== 4. One wall');
  await select(pl.id); await page.waitForTimeout(300);
  await page.click('[data-mount-remove]'); await wait();
  v = await vol();
  ok(await count() === 3 && near(v[tb.id], full, 0.5), 'Remove mount: the tube is whole, the screws are gone, the plate stays');
  ok(await pc((id) => !!window.partcraft.asm.instances.find((x) => x.id === id), pl.id), 'the plate is still placed');
  await mount('wall');
  v = await vol();
  ok(near(full - v[tb.id], 4 * hole(3), 1), 'one wall: only the top wall is cut: ' + (full - v[tb.id]).toFixed(2));
  const st2 = await status();
  ok(/no screws: one wall has no room for a nut/.test(st2) && await count() === 3, 'the result line says no screws, in words: ' + st2);
  await shot('mw1082-4-one-wall');
  await page.click('[data-mount-remove]'); await wait();
  v = await vol();
  ok(await count() === 3 && near(v[tb.id], full, 0.5), 'Remove mount: whole again');

  console.log('\n== 5. a part that touches nothing');
  await select(lo.id); await page.waitForTimeout(300);
  await cmd(); await page.waitForTimeout(500);
  const st3 = await status();
  ok(/touches no other part/.test(st3) && !(await page.locator('[data-mount-dialog]').count()), 'says so and opens nothing: ' + st3);
  ok(await count() === 3 && !(await pc(() => window.partcraft.asm.cuts?.length)), 'nothing changed');

  console.log('\n== 6. save and reopen');
  await mount('through');
  const text = await pc(() => window.partcraft.asmText());
  const j = JSON.parse(text);
  ok(j.version === 29 && j.mounts?.length === 1 && j.cuts.length === 4 && j.holeSets?.length === 1, 'file: version ' + j.version + ', one mount, 4 cuts, one set');
  ok(Object.values(j.parts).find((p) => p.name === 'Tube').part.features.length === 2, 'the tube\'s own part in the file has no holes');
  await openText(text);
  await page.waitForFunction(() => window.partcraft.asm?.instances.length === 19, null, { timeout: 60000 });
  v = await vol();
  ok(near(full - v[tb.id], 4 * hole(6), 1) && await count() === 19, 'reopened: the mount, its holes and its screws are as before');
  await shot('mw1082-6-reopened');
  const limited = h.problems.filter((x) => / 429 /.test(x)), errors = h.problems.filter((x) => !/ 429 /.test(x));
  ok(!errors.length, 'no console errors: ' + errors.join(' | '));
} catch (e) { await h.failed(e); }
await h.finish();
