#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw176.mjs — 0.14 MW.176 on the page (the lab): the gap ladder under Export › Check for 3D printing (downloaded as 3MF, opened in
 * /lab/modelcraft and measured), the answer remembered by printer and material, offered in another part after a reload, the part's Print
 * clearance in a new modeled thread, a typed number kept, Split for printing and the Fit test piece window, the list saved and read back.
 *   node tools/partcraft-test/browser-mw176.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHarness, cliArgs } from './browser-harness.mjs';
import * as F from './fixtures.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'mw176');
fs.mkdirSync(TMP, { recursive: true });
const shot = (n) => page.screenshot({ path: path.join(TMP, n + '.png') });
const openPrint = async () => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog', { timeout: 120000 });
  if (await page.locator('dialog.pc-dialog [data-fit-ask]').count()) { await click('notyet'); await page.waitForSelector('dialog.pc-dialog [data-print-gap]'); }
};
const click = (k) => page.click(`dialog.pc-dialog button[data-key="${k}"]`);
const gone = () => page.waitForSelector('dialog.pc-dialog', { state: 'detached', timeout: 20000 });
const textOf = (sel) => page.locator('dialog.pc-dialog ' + sel).textContent();

const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
/** A 6 mm shaft standing on a 12 mm block. */
const shaft = (name) => {
  const p = P.newPart(name), s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(12, 12).sk });
  const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 10 });
  const sk = S.newSketch(); S.addCircle(sk, [6, 6], 3);
  const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
  P.addFeature(p, 'extrude', { sketch: s2.id, depth: 15 });
  return p;
};
const openPart = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(250); };
const proj3 = (p) => pc((p) => { const v = window.partcraft.view, c = v.camera, V3 = c.position.constructor, r = v.renderer.domElement.getBoundingClientRect(), q = new V3(...p).project(c); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);

let fileStl = null, hole20 = null;
try {
  console.log('\n== MW.176: gap ladder and Print clearance');
  await pc(() => localStorage.removeItem('partcraft.gaps'));
  await openPart(P.toJSON(shaft('First')), 'First.partcraft.json');

  // 1: the ladder
  await openPrint();
  ok(await page.locator('dialog.pc-dialog button[data-key="gap"]').count() === 1, '1: Check for 3D printing has a Gap ladder… button');
  await shot('01-print-window');
  await click('gap');
  await page.waitForSelector('dialog.pc-dialog [data-gap-dialog]');
  const plan = await textOf('[data-gap-plan]');
  ok(/8 holes and 8 slots, gaps 0\.05 to 0\.40 mm/.test(plan), '1: defaults: ' + plan);
  await shot('02-ladder-window');
  await page.fill('dialog.pc-dialog [data-gap-step]', '0.02'); await page.locator('dialog.pc-dialog [data-gap-step]').blur();
  ok(/more than 12 steps/.test(await textOf('[data-gap-plan]')), '1: too many steps is refused in words: ' + await textOf('[data-gap-plan]'));
  await page.fill('dialog.pc-dialog [data-gap-step]', '0.05'); await page.locator('dialog.pc-dialog [data-gap-step]').blur();
  const [dl] = await Promise.all([page.waitForEvent('download'), click('3mf')]);
  const file3mf = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(file3mf);
  const model = execFileSync('unzip', ['-p', file3mf, '3D/3dmodel.model'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const names = [...model.matchAll(/<object [^>]*name="([^"]+)"/g)].map((m) => m[1]);
  ok(dl.suggestedFilename() === 'gap-ladder.3mf' && names.join('|') === 'Gap ladder plate|Pin|Tab', '1: gap-ladder.3mf holds ' + names.join(', '));

  // the holes and slots measured on the file itself: the outlines left in the plate's underside
  const obj = model.split('<object ')[1];
  const V = [...obj.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((m) => m.slice(1).map(Number));
  const T = [...obj.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map((m) => m.slice(1).map(Number));
  const edges = new Map();
  for (const t of T) if (t.every((i) => Math.abs(V[i][2]) < 1e-6)) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; edges.set(key, edges.has(key) ? null : [a, b]); }
  const next = new Map([...edges.values()].filter(Boolean));
  const loops = [];
  while (next.size) {
    let i = next.keys().next().value; const loop = [];
    while (next.has(i)) { loop.push(V[i]); const j = next.get(i); next.delete(i); i = j; }
    const size = [0, 1].map((k) => Math.max(...loop.map((p) => p[k])) - Math.min(...loop.map((p) => p[k])));
    loops.push({ n: loop.length, size, c: [0, 1].map((k) => (Math.max(...loop.map((p) => p[k])) + Math.min(...loop.map((p) => p[k]))) / 2) });
  }
  const holes = loops.filter((l) => l.n > 32 && l.size[0] < 20).sort((a, b) => a.c[0] - b.c[0]), slots = loops.filter((l) => l.n < 12 && l.size[1] < 6).sort((a, b) => a.c[0] - b.c[0]);
  ok(holes.length === 8 && slots.length === 8, `1: in the file: ${holes.length} holes, ${slots.length} slots`);
  ok(holes[3] && Math.abs(holes[3].size[0] - 8.4) < 1e-4 && Math.abs(holes[3].size[1] - 8.4) < 1e-4 && Math.abs(slots[3].size[1] - 4.4) < 1e-4, `1: the 0.20 hole measures ${holes[3]?.size[0].toFixed(4)} × ${holes[3]?.size[1].toFixed(4)}, its slot ${slots[3]?.size[0].toFixed(4)} × ${slots[3]?.size[1].toFixed(4)}`);
  hole20 = holes[3];

  // 2: which fitted
  await page.waitForSelector('dialog.pc-dialog [data-gap-answer="asked"]');
  ok(/Which gap fitted\?/.test(await textOf('[data-gap-answer]')), '2: after the download the window asks which gap fitted');
  await page.click('dialog.pc-dialog [data-gap-remember]');
  ok(/type both a printer and a material/.test(await textOf('[data-gap-said]')), '2: an empty answer is not kept: ' + await textOf('[data-gap-said]'));
  await page.selectOption('dialog.pc-dialog [data-gap-fitted]', '0.2');
  await page.fill('dialog.pc-dialog [data-gap-printer]', 'Bench printer');
  await page.fill('dialog.pc-dialog [data-gap-material]', 'PLA black');
  await page.click('dialog.pc-dialog [data-gap-remember]');
  const listed = await page.locator('dialog.pc-dialog [data-gap-entry]').allTextContents();
  ok(listed.length === 1 && /0\.20 mm · Bench printer, PLA black/.test(listed[0]), '2: listed: ' + listed.join(' | '));
  await shot('03-which-fitted');
  const [dls] = await Promise.all([page.waitForEvent('download'), click('stl')]);
  fileStl = path.join(TMP, dls.suggestedFilename()); await dls.saveAs(fileStl);
  await page.waitForSelector('dialog.pc-dialog [data-gap-answer="asked"]');
  await click('cancel'); await gone();

  // 3: another part after a reload
  await h.open();
  await openPart(P.toJSON(shaft('Second')), 'Second.partcraft.json');
  await openPrint();
  const use = page.locator('dialog.pc-dialog [data-use-gap]');
  ok(await use.count() === 1 && /Use 0\.20 mm \(Bench printer, PLA black\)/.test(await use.textContent()), '3: offered after a reload: ' + await use.textContent());
  ok(await page.locator('dialog.pc-dialog [data-print-clearance]').inputValue() === '' && (await pc(() => window.partcraft.part.printClearance)) === undefined, '3: offered only: the part has none until chosen');
  await use.click();
  ok(await page.locator('dialog.pc-dialog [data-print-clearance]').inputValue() === '0.2' && (await pc(() => window.partcraft.part.printClearance)) === 0.2, '3: the Print clearance reads 0.20: ' + await textOf('[data-clearance-said]'));
  await page.locator('dialog.pc-dialog [data-print-gap]').scrollIntoViewIfNeeded();
  await shot('04-print-clearance');
  await click('cancel'); await gone(); await built();

  // 4: a modeled thread
  const cyl = await pc(() => window.partcraft.regen.faces.find((f) => f.type === 'cylinder'));
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="thread"]'); await built();
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  const pt = await proj3([cyl.axis.o[0] + 3 * Math.SQRT1_2, 20, cyl.axis.o[2] + 3 * Math.SQRT1_2]);
  await page.mouse.click(pt[0], pt[1]); await built();
  await h.tool('pick-done'); await built();
  const check = (label) => page.locator('.pc-right label.pc-check', { hasText: label }).locator('input');
  await check('Modeled').check(); await built();
  const clear = () => page.locator('.pc-right input[data-key$=".clearance"], .pc-right input[name$=".clearance"]');
  const field = await (async () => (await clear().count() ? clear() : page.locator('.pc-right').getByLabel('Clearance (mm)')))();
  const feat = () => pc(() => window.partcraft.part.features.at(-1));
  let f = await feat();
  ok(f.type === 'thread' && f.modelled && f.clearance === 0.2 && f.followClearance === true && await field.inputValue() === '0.2' && await check('Follow the part').isChecked(), '4: a new modeled thread starts at 0.2, Follow the part ticked');
  await shot('05-thread-follows');
  await field.fill('0.15'); await field.press('Enter'); await built();
  f = await feat();
  ok(f.clearance === 0.15 && !f.followClearance && !(await check('Follow the part').isChecked()), '4: typed 0.15: kept, Follow unticked');
  const v15 = await pc(() => window.partcraft.regen.stats.volume);
  const setPart = async (v) => { await openPrint(); const i = page.locator('dialog.pc-dialog [data-print-clearance]'); await i.fill(v); await i.press('Tab'); const said = await textOf('[data-clearance-said]'); await click('cancel'); await gone(); await built(); return said; };
  await setPart('0.3');
  f = await feat();
  ok(f.clearance === 0.15 && Math.abs((await pc(() => window.partcraft.regen.stats.volume)) - v15) < 1e-9, '4: the part changed to 0.3: the typed thread keeps 0.15 and its volume');
  await check('Follow the part').check(); await built();
  f = await feat();
  const v30 = await pc(() => window.partcraft.regen.stats.volume);
  ok(f.clearance === 0.3 && v30 < v15, `4: Follow ticked: 0.3, rebuilt (${v15.toFixed(2)} → ${v30.toFixed(2)} mm³)`);
  const said = await setPart('0.2');
  f = await feat();
  const v20 = await pc(() => window.partcraft.regen.stats.volume);
  ok(f.clearance === 0.2 && v20 > v30 && /Modeled threads following it: 1/.test(said), `4: the part back to 0.2 rebuilds the follower: ${said}`);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await built();
  const undone = await pc(() => [window.partcraft.part.printClearance, window.partcraft.part.features.at(-1).clearance]);
  ok(undone[0] === 0.3 && undone[1] === 0.3, '4: one Undo takes both back: ' + undone.join(', '));
  await setPart('0.2');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openPart(saved, 'Second2.partcraft.json');
  ok((await pc(() => [window.partcraft.part.printClearance, window.partcraft.part.features.at(-1).followClearance])).join() === '0.2,true', '4: saved and reopened: 0.2 and Follow kept');
  // a part saved before this row
  const old = shaft('Old');
  const faceName = cyl.name;   // the shaft's face, as picked above
  P.addFeature(old, 'thread', { faces: [{ name: faceName }], modelled: true, clearance: 0.1 });
  await openPart(P.toJSON(old), 'Old.partcraft.json');
  const vOld = await pc(() => window.partcraft.regen.stats.volume);
  await setPart('0.4');
  ok((await pc(() => window.partcraft.part.features.at(-1).clearance)) === 0.1 && Math.abs((await pc(() => window.partcraft.regen.stats.volume)) - vOld) < 1e-9, `4: a part saved before: thread stays 0.1, volume ${vOld.toFixed(4)} unchanged`);

  // 5: Split for printing and Fit test piece
  await openPart(saved, 'Second3.partcraft.json');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-cmd="export-split"]');
  await page.waitForSelector('dialog.pc-dialog [data-pexp-split]');
  const split = await page.locator('dialog.pc-dialog [data-pexp-split] label.pc-field', { hasText: 'learance' }).locator('input').inputValue();
  ok(split === '0.2' && await page.locator('dialog.pc-dialog [data-split-from-part]').count() === 1, '5: Split for printing starts from ' + split);
  await shot('06-split');
  await click('cancel'); await gone();
  await openPrint(); await click('fit');
  await page.waitForSelector('dialog.pc-dialog [data-fit-dialog]', { timeout: 60000 });
  const fit = await textOf('[data-fit-clearance]');
  ok(/Print clearance of this part: 0\.2 mm/.test(fit), '5: Fit test piece: ' + fit);
  await shot('07-fit');
  await click('cancel'); await gone();

  // 6: save the list, remove, read back
  await openPrint(); await click('gap');
  await page.waitForSelector('dialog.pc-dialog [data-gap-dialog]');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('dialog.pc-dialog [data-gap-save]')]);
  const listFile = path.join(TMP, dl2.suggestedFilename()); await dl2.saveAs(listFile);
  await page.click('dialog.pc-dialog [data-gap-remove]');
  ok(await page.locator('dialog.pc-dialog [data-gap-entry]').count() === 0, '6: removed: the list is empty');
  await page.setInputFiles('dialog.pc-dialog [data-gap-file]', listFile);
  await page.waitForSelector('dialog.pc-dialog [data-gap-entry]');
  const backList = await page.locator('dialog.pc-dialog [data-gap-entry]').allTextContents();
  ok(backList.length === 1 && /0\.20 mm · Bench printer, PLA black/.test(backList[0]), '6: read from the file: ' + backList[0] + ' · ' + await textOf('[data-gap-said]'));
  await page.locator('dialog.pc-dialog [data-gap-file]').evaluate((e) => e.scrollIntoView());
  await shot('08-list');
  await click('cancel'); await gone();
  await pc(() => localStorage.removeItem('partcraft.gaps'));
  // (429: the shared library's rate limit on the signed-in test account, not this feature)
  const mine = () => h.problems.filter((p) => !/status of 429/.test(p));
  ok(mine().length === 0, 'no console errors' + (mine().length ? ': ' + mine().join('; ') : ''));

  // 1 again: the ladder in ModelCraft (it reads STL, not 3MF)
  await page.goto(h.BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
  await page.setInputFiles('[data-file-import]', fileStl);
  await page.waitForTimeout(3000);
  const asks = await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent.replace(/\s+/g, ' ').slice(0, 300) + ' [' + [...d.querySelectorAll('button')].map((b) => b.textContent.trim()).join('/') + ']'));
  if (asks.length) {   // an STL has no units: millimeters
    console.log('    asked: ' + asks.join(' || '));
    const units = page.locator('dialog[open] select').first();
    if (await units.count()) await units.selectOption('mm').catch(() => {});
    await page.locator('dialog[open] button', { hasText: /^(Import|OK|Open)/ }).first().click();
    await page.waitForTimeout(3000);
  }
  const text = await pc(() => window.modelcraft.fileText());
  fs.writeFileSync(path.join(TMP, 'modelcraft.json'), text);
  await pc(() => document.querySelector('[data-cmd="extents"]')?.click());
  await page.waitForTimeout(1000);
  await shot('09-modelcraft');
  console.log('    status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent || ''));
  ok(JSON.parse(text).defs && text.length > 5000, `1: ModelCraft opens the STL (${text.length} characters of model)`);
  ok(mine().length === 0, 'no console errors in ModelCraft' + (mine().length ? ': ' + mine().join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
