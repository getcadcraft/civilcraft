#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-contact-sets.mjs: MW.448 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): contact sets.
 * An assembly with a hinge (two leaves whose swing meets at about 61°) and a slider (two flanges; the discs touch at offset 0).
 * Real input: the joint's slider dragged by input events and a typed value; New contact set, ticking parts, Make; the status line;
 * the set switched off; a motion study that stops at contact sets; Clash limited to a set; save text and open it again.
 *   node tools/partcraft-test/browser-contact-sets.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
const fs = await import('node:fs');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js'), V = await import(DEV + '/vec.js');

const front = { kind: 'base', name: 'front' };
const leaf = (y0) => { const part = P.newPart('Leaf'); const sk = S.newSketch(); S.addRect(sk, [0, y0], [40, y0 + 30]); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 4 }); return part; };
const fl = h.F.flange();
const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
const asm = A.newAssembly('Contact demo');
const f1 = A.insertPart(asm, fl.part);
const f2 = A.insertPart(asm, fl.part, { pid: f1.part, place: V.translation([300, 0, 0]) });
const l1 = A.insertPart(asm, leaf(0), { place: V.translation([0, 300, 0]) }), l2 = A.insertPart(asm, leaf(35), { place: V.translation([0, 300, 0]) });
l1.name = 'Leaf 1'; l2.name = 'Leaf 2'; f1.name = 'Slider'; f2.name = 'End block';
A.addJoint(asm, 'rigid', { inst: f1.id, plane: bottom }, { inst: l1.id, plane: front });   // holds the hinge to the grounded part
const hinge = A.addJoint(asm, 'revolute', { inst: l1.id, plane: front }, { inst: l2.id, plane: front }, { angle: 0, offset: 2 });
const slide = A.addJoint(asm, 'slider', { inst: f1.id, plane: bottom }, { inst: f2.id, plane: bottom }, { offset: 25 });

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const joint = (id, k) => pc(([i, key]) => window.partcraft.asm.joints.find((j) => j.id === i)[key], [id, k]);
const status = () => h.statusText().then((s) => s.replace(/\s+/g, ' '));
const sets = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.contactSets || [])));
/** Drag the joint's slider through values (input events, as a pointer drag makes), then release (change). */
const drag = async (key, values) => {
  const sel = '[data-joint-range="' + key + '"]';
  for (const v of values) { await page.$eval(sel, (n, x) => { n.value = String(x); n.dispatchEvent(new Event('input', { bubbles: true })); }, v); await page.waitForTimeout(150); }
  await page.dispatchEvent(sel, 'change'); await wait();
};
const typed = async (key, v) => { const sel = '[data-joint-value="' + key + '"]'; await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); await wait(); };
const deselect = async () => {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (!(await page.locator('[data-set-new]').count())) { const box = await page.locator('canvas').first().boundingBox(); await page.mouse.click(box.x + 6, box.y + 6); await page.waitForTimeout(300); }
};
const pick = async (...ids) => { await page.click('[data-set-new]'); for (const id of ids) await page.check('input[data-set-part="' + id + '"], [data-set-part="' + id + '"] input'); };

page.on('console', (m) => { if (/contact sets/.test(m.text())) console.log('  log: ' + m.text()); });
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Contact.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 4, 'the assembly opened with four parts');

  console.log('\n== 1. no set: the leaf passes through the other');
  await page.click('[data-joint="' + hinge.id + '"]');
  await drag('angle', [30, 60, 90]);
  ok(Math.abs(await joint(hinge.id, 'angle') - 90) < 1e-6 && !/Stopped/.test(await status()), 'dragged to 90°, no stop');
  await shot('contactsets-1-through');
  await typed('angle', 0);

  console.log('\n== 2. a set of the two leaves: the drag stops where they meet');
  await deselect();
  await pick(l1.id, l2.id);
  await page.fill('[data-set-name]', 'Hinge leaves');
  await page.click('[data-set-make]'); await wait();
  let ss = await sets();
  ok(ss.length === 1 && ss[0].name === 'Hinge leaves' && ss[0].parts.length === 2 && ss[0].on === true, 'a set "Hinge leaves" with two parts, on');
  await page.click('[data-joint="' + hinge.id + '"]');
  await drag('angle', [20, 40, 60, 80, 90]);
  const a1 = await joint(hinge.id, 'angle'), s1 = await status();
  ok(a1 > 55 && a1 < 62.5, 'the drag stopped at ' + a1.toFixed(3) + '° (first touch is about 61.04°)');
  ok(/Stopped: Leaf [12] touches Leaf [12] at 6[01]\./.test(s1), 'the status line names the parts and the angle: ' + s1.slice(0, 120));
  ok(await pc(() => { const o = window.partcraft.view.overlayRoot.children.find((c) => c.userData?.overlayId === 'contactset' || c.name === 'contactset') || window.partcraft.view.overlayRoot.children.find((c) => c.children?.length === 2); return !!o; }), 'the two touching parts are lit (an overlay of two tinted parts)');
  await shot('contactsets-2-stopped');

  console.log('\n== 3. a typed angle beyond is refused; off, it passes');
  await typed('angle', 80);
  ok(Math.abs(await joint(hinge.id, 'angle') - a1) < 1e-6 && /Stopped/.test(await status()), 'typing 80° was refused, the angle stays at ' + a1.toFixed(3) + '°');
  await deselect();
  await page.click('[data-set-on="c1"] input, input[data-set-on="c1"]'); await wait();
  ss = await sets();
  ok(ss[0].on === false, 'the set is switched off');
  await page.click('[data-joint="' + hinge.id + '"]');
  await typed('angle', 80);
  ok(Math.abs(await joint(hinge.id, 'angle') - 80) < 1e-6, 'with the set off, 80° is accepted (the leaves pass through)');

  console.log('\n== 4. slider and end block in a second set; a motion study stops there too');
  await deselect();
  await pick(f1.id, f2.id);
  await page.fill('[data-set-name]', 'Slide');
  await page.click('[data-set-make]'); await wait();
  ss = await sets();
  ok(ss.length === 2 && ss[1].parts.length === 2, 'a second set "Slide" was made');
  await page.click('[data-joint="' + slide.id + '"]');
  await drag('offset', [20, 10, 4, 0, -5]);
  const o1 = await joint(slide.id, 'offset');
  ok(o1 >= -1e-9 && o1 < 1.5, 'the slider stopped at the block, offset ' + o1.toFixed(3) + ' mm — ' + (await status()).slice(0, 100));
  await typed('offset', 25);
  await h.tool('asm-motion');
  await page.waitForSelector('[data-motion]');
  await page.selectOption('[data-motion] [data-mot-joint]', slide.id);
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(100); };
  await set('[data-motion] [data-mot-from]', 25); await set('[data-motion] [data-mot-to]', -5); await set('[data-motion] [data-mot-steps]', 30);
  ok(await page.isVisible('[data-motion] [data-mot-stop-sets]'), 'the motion card offers "Stop at contact sets"');
  await page.check('[data-motion] [data-mot-stop-sets]');
  await page.click('[data-motion] [data-mot-run]');
  await page.waitForSelector('[data-motion] [data-mot-result]', { timeout: 90000 });
  const res = (await page.textContent('[data-motion] [data-mot-result]')).replace(/\s+/g, ' ');
  const st = await status();
  ok(/Slider|End block/.test(res) && /stop/i.test(res), 'the study reports where it stopped: ' + res.slice(res.search(/stop/i) - 10, res.search(/stop/i) + 130));
  ok(/touch/i.test(st) || /0(\.\d+)? mm/.test(res), 'status: ' + st.slice(0, 120));
  await shot('contactsets-4-motion');
  await page.click('[data-motion] [data-mot-close]');

  console.log('\n== 5. Clash limited to the first set; save and reopen');
  await deselect();
  // overlapping: the hinge at 80°, the slider at -5 (set off for the first, to force the overlap)
  await pc(([a, b]) => { const w = window.partcraft; w.asm.joints.find((j) => j.id === a).angle = 80; w.asm.joints.find((j) => j.id === b).offset = -5; w.asm.contactSets.forEach((s) => { s.on = false; }); w.asmDirty = true; }, [hinge.id, slide.id]);
  await pc(() => window.partcraft.run('asm-check')); await page.waitForTimeout(500);
  const both = await page.locator('[data-clash-pair]').count();
  await page.selectOption('[data-set-only]', 'c1'); await pc(() => window.partcraft.run('asm-check')); await page.waitForTimeout(500);
  const only = await page.locator('[data-clash-pair]').count();
  ok(both >= 2 && only === 1, 'Clash lists ' + both + ' pairs for every part, and ' + only + ' limited to the Hinge leaves set');
  await shot('contactsets-5-clash');
  const text = await pc(() => JSON.stringify(window.partcraft.asm));
  ok(!!text && /"contactSets"/.test(text), 'the saved text holds the sets');
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text);
  await wait();
  ss = await sets();
  ok(ss.length === 2 && ss[0].name === 'Hinge leaves' && ss[1].name === 'Slide', 'reopened: the sets are kept');
  ok(h.problems.filter((x) => !/429/.test(String(x))).length === 0, 'no console errors: ' + JSON.stringify(h.problems.slice(0, 3)));
} finally {
  await h.finish();
}
