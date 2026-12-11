#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-fit-joints.mjs: 0.14 MW.68 on the page (the lab): the joints a Split leaves as fit places. A plate 80 x 60 x 30 with holes and a
 * boss; Export > Check for 3D printing > Fit test piece; tick the joints box with a bed too small for the part: the list gains "Joint between
 * pieces 1 and 2", the share of the part grows, Download 3MF holds a closed block for the joint; a bed the part fits: the box says no joints.
 *   node tools/partcraft-test/browser-print-fit-joints.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'print-fit-joints');
fs.mkdirSync(TMP, { recursive: true });
const openPrint = async () => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog', { timeout: 120000 });
};
const dlg = () => page.evaluate(() => { const d = document.querySelector('dialog.pc-dialog'); return d ? { text: d.textContent, ask: d.querySelector('[data-fit-ask]')?.dataset.fitAsk || null, fit: d.querySelector('[data-print-fit]')?.textContent || null, fitState: d.querySelector('[data-print-fit]')?.dataset.printFit || null, buttons: [...d.querySelectorAll('button[data-key]')].map((b) => b.dataset.key) } : null; });
const click = (k) => page.click(`dialog.pc-dialog button[data-key="${k}"]`);
const gone = () => page.waitForSelector('dialog.pc-dialog', { state: 'detached', timeout: 20000 }).catch(() => {});
const mkPlate = () => pc(async () => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const p = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [0, 0], [80, 60]);
  const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 30 });
  const top = { kind: 'fixed', o: [0, 0, 30], n: [0, 0, 1] };
  const hs = S.newSketch(); S.addPoint(hs, 10, 10); S.addPoint(hs, 70, 10);
  const hf = P.addFeature(p, 'sketch', { plane: top, sketch: hs });
  P.addFeature(p, 'hole', { sketch: hf.id, kind: 'simple', d: 4.3, depth: 10, through: true, name: 'M4 holes' });
  const hs2 = S.newSketch(); S.addPoint(hs2, 40, 45);
  const hf2 = P.addFeature(p, 'sketch', { plane: top, sketch: hs2 });
  P.addFeature(p, 'hole', { sketch: hf2.id, kind: 'simple', d: 8, depth: 10, through: true });
  const bs = S.newSketch(); S.addCircle(bs, [40, 20], 5);
  const bf = P.addFeature(p, 'sketch', { plane: top, sketch: bs });
  P.addFeature(p, 'extrude', { sketch: bf.id, op: 'add', end: 'blind', depth: 6, name: 'Boss' });
  return P.toJSON ? (typeof P.toJSON(p) === 'string' ? P.toJSON(p) : JSON.stringify(P.toJSON(p))) : JSON.stringify(p);
});
const unzip = (f, member) => execFileSync('unzip', ['-p', f, member], { encoding: 'utf8', maxBuffer: 1 << 26 });

try {
  console.log('\n== Joints of a Split as fit places (0.14 MW.68)');
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), await mkPlate()); await built();
  await openPrint();
  await click('fit');
  await page.waitForSelector('dialog.pc-dialog [data-fit-dialog] [data-fit-place]', { timeout: 60000 });
  const lists = () => page.evaluate(() => [...document.querySelectorAll('dialog.pc-dialog [data-fit-places] li')].map((l) => l.textContent));
  const ratio = () => page.evaluate(() => +document.querySelector('dialog.pc-dialog [data-fit-ratio]').dataset.fitRatio);
  const l0 = await lists(), r0 = await ratio();
  ok(l0.length === 3 && !l0.some((x) => /Joint/.test(x)), '1: no joints until asked: ' + l0.join(' | '));
  // a bed the part fits
  await page.click('dialog.pc-dialog [data-fit-joints]');
  await page.waitForFunction(() => /fits the bed/.test(document.querySelector('dialog.pc-dialog [data-fit-joints-note]')?.textContent || ''), null, { timeout: 120000 });
  ok((await lists()).length === 3, '2: the part fits the 220 x 220 bed: the note says no joints, list unchanged');
  await page.click('dialog.pc-dialog [data-fit-joints]');
  // a bed it does not fit
  const nums = page.locator('dialog.pc-dialog input[type=number]');
  const n = await nums.count();
  await nums.nth(n - 2).fill('30'); await nums.nth(n - 1).fill('40');
  await page.click('dialog.pc-dialog [data-fit-joints]');
  await page.waitForFunction(() => /joint/.test(document.querySelector('dialog.pc-dialog [data-fit-joints-note]')?.textContent || '') && !/fits the bed/.test(document.querySelector('dialog.pc-dialog [data-fit-joints-note]').textContent) && document.querySelectorAll('dialog.pc-dialog [data-fit-places] li').length > 3, null, { timeout: 180000 });
  const l1 = await lists(), r1 = await ratio();
  const note = await page.evaluate(() => document.querySelector('dialog.pc-dialog [data-fit-joints-note]').textContent);
  ok(l1.length > 3 && l1.some((x) => /Joint between pieces 1 and 2/.test(x)), '3: the list gains joints (' + note + '): ' + l1.join(' | '));
  ok(r1 > r0, '4: the share of the part grows: ' + r0 + ' -> ' + r1);
  await page.screenshot({ path: path.join(TMP, '01-joints.png') });
  await nums.nth(n - 2).fill('220'); await nums.nth(n - 1).fill('220');   // the plate bed again for the test piece
  const [dl] = await Promise.all([page.waitForEvent('download'), click('3mf')]);
  const f3 = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f3);
  const model = unzip(f3, '3D/3dmodel.model');
  const names = [...model.matchAll(/<object [^>]*name="([^"]+)"/g)].map((m) => m[1]);
  const objs = model.split('<object ').slice(1).map((o) => {
    const tr = [...o.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map((m) => m.slice(1).map(Number));
    const e = new Map(); for (const t of tr) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; e.set(key, (e.get(key) || 0) + 1); }
    return [...e.values()].every((c) => c === 2);
  });
  ok(names.some((x) => /Joint between pieces 1 and 2/.test(x)) && objs.every(Boolean), '5: the 3MF holds a closed block named for the joint: ' + names.join(', '));
  await gone();
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
