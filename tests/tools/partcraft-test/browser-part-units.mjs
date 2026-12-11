#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-units.mjs — 0.14 MW.358: a part's own unit. By real clicks and keys at /lab/partcraft: Part units: Inches
 * (fractions 1/16), a rectangle typed 2 and 1 1/2, the dimension labels, Extrude's depth box (0.5 → 12.7 mm, 10mm → fraction),
 * a parameter in inches, switching to millimeters (nothing moves), save and reopen, a new part in the unit used last.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-units.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const BOX = '[data-dim-input]';
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await wait(60); };
  const units = () => pc(() => window.partcraft.part.sizeUnits || null);
  const partFeature = (type) => pc((type) => JSON.parse(JSON.stringify(window.partcraft.part.features.filter((f) => f.type === type).at(-1) || null)), type);

  console.log('\n== part units: new part, Inches 1/16');
  await pc(() => { try { localStorage.removeItem('partcraft.lastUnits'); } catch {} });
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  ok((await units()) === null, 'a new part with nothing picked before is in millimeters');
  await page.selectOption('[data-part-units]', 'infrac'); await wait();
  const u = await units();
  ok(u?.unit === 'in' && u.style === 'fraction' && u.step === 16, 'Part units: Inches (fractions) 1/16: ' + JSON.stringify(u));

  console.log('\n== a rectangle typed 2 and 1 1/2');
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 15, s: 6 }));
  await page.keyboard.press('r');
  await clickSk([0, 0]); await clickSk([40, 20]);
  await page.keyboard.press('d');
  await clickSk([20, 0]); await clickSk([20, -8]);
  await page.waitForSelector(BOX + ':not([hidden])'); await wait(40);
  await page.keyboard.type('2'); await page.keyboard.press('Enter'); await wait();
  const dims = async () => pc(() => window.partcraft.editor.sk.constraints.filter((c) => /distance/.test(c.type)).map((c) => ({ id: c.id, v: c.value })));
  const d1 = (await dims()).at(-1);
  ok(d1 && Math.abs(d1.v - 50.8) < 1e-9, `2 in an inch part is 50.8 mm: ${d1?.v}`);
  const label = await pc(() => { const e = window.partcraft.editor; e.draw(); return e.dimBoxes.map((b) => b.text ?? null); });
  console.log('   dim boxes:', JSON.stringify(label));
  await page.keyboard.press('s');
  const [x, y] = await pc((id) => { const e = window.partcraft.editor; e.draw(); const b = e.dimBoxes.find((q) => q.id === id), r = e.canvas.getBoundingClientRect(); return [r.left + b.x + b.w / 2, r.top + b.y + b.h / 2]; }, d1.id);
  await page.mouse.dblclick(x, y);
  await page.waitForSelector(BOX + ':not([hidden])'); await wait(60);
  ok((await page.inputValue(BOX)) === '2"', `the dimension box reads 2": ${await page.inputValue(BOX)}`);
  await page.keyboard.press('Control+a'); await page.keyboard.type('1 1/2'); await page.keyboard.press('Enter'); await wait();
  const d2 = (await dims()).find((d) => d.id === d1.id);
  ok(d2 && Math.abs(d2.v - 38.1) < 1e-9, `1 1/2 → 38.1 mm: ${d2?.v}`);
  await shot('mw358-01-sketch');
  await page.keyboard.press('Escape'); await wait();
  await tool('exit-sketch'); await built();

  console.log('\n== Extrude: depth in inches');
  await tool('extrude'); await built(); await wait(200);
  const ex = await partFeature('extrude');
  ok(!!ex, 'an extrude exists');
  const sel = `[data-param-key="${ex.id}.depth"]`;
  await page.waitForSelector(sel).catch(() => {});
  console.log('   depth box text:', await page.inputValue(sel).catch(() => 'missing'));
  const box = page.locator(sel);
  await box.fill('0.5'); await box.press('Enter'); await built(); await wait(200);
  ok(Math.abs((await partFeature('extrude')).depth - 12.7) < 1e-9, `0.5 → 12.7 mm: ${(await partFeature('extrude')).depth}`);
  await box.fill('10mm'); await box.press('Enter'); await built(); await wait(200);
  ok((await partFeature('extrude')).depth === 10, `10mm → 10 exactly: ${(await partFeature('extrude')).depth}; box says ${await box.inputValue()}`);
  await box.fill('1'); await box.press('Enter'); await built(); await wait(200);
  await shot('mw358-02-extrude');

  console.log('\n== a parameter in inches, then millimeters');
  await page.click('#pc-tab-params');
  await page.fill('[data-new-name]', 'w'); await page.fill('[data-new-expr]', '2in'); await page.press('[data-new-expr]', 'Enter'); await wait();
  const pv = await page.inputValue('input.pc-pval');
  const pe = await pc(() => window.partcraft.part.params.vars.find((v) => v.name === 'w').expr);
  ok(pe === '2in', `w = 2in stays as typed: ${pe}`);
  console.log('   value column:', pv);
  await page.click('#pc-tab-props'); await pc(() => { window.partcraft.sel = null; window.partcraft.renderAll?.(); }); await page.keyboard.press('Escape'); await wait();
  if (!(await page.$('[data-part-units]'))) { await page.click('.pc-tree .pc-tree-part, .pc-tree [data-part]').catch(() => {}); await wait(); }
  const vol = async () => pc(() => (window.partcraft.regen?.mesh ? JSON.stringify(window.partcraft.part.features.map((f) => f.depth ?? null)) : ''));
  const before = await vol();
  await page.selectOption('[data-part-units]', 'mm'); await wait();
  ok((await vol()) === before && (await units()) === null, 'switching to millimeters changes nothing in the part');
  await page.selectOption('[data-part-units]', 'in'); await wait();
  const dec = await units();
  ok(dec?.unit === 'in' && !dec.style, 'Inches (decimal)');
  await page.click(`.pc-tree [data-id="${ex.id}"]`); await wait(300);
  const dbox = await page.inputValue(sel).catch(() => 'missing');
  ok(dbox === '1', 'depth box (25.4 mm) in decimal inches: ' + dbox);
  await shot('mw358-04-decimal');

  console.log('\n== save, reopen, new part');
  const saved = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return JSON.parse(P.toJSON(window.partcraft.part)).sizeUnits || null; });
  ok(saved?.unit === 'in', 'the file carries the unit: ' + JSON.stringify(saved));
  const back = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.readPart(P.toJSON(window.partcraft.part)).sizeUnits || null; }).catch((e) => String(e));
  ok(back?.unit === 'in', 'read back: ' + JSON.stringify(back));
  const old = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const j = JSON.parse(P.toJSON(window.partcraft.part)); delete j.sizeUnits; return P.readPart(JSON.stringify(j)).sizeUnits || null; }).catch((e) => String(e));
  ok(old === null, 'a file without the key opens in millimeters');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await wait(300);
  const fresh = await units();
  ok(fresh?.unit === 'in', 'a new part starts in the unit used last: ' + JSON.stringify(fresh));
  await shot('mw358-03-new');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'part units: no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
