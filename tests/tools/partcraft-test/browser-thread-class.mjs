#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current
/**
 * browser-thread-class.mjs — 0.16 MW.1059 on /lab/partcraft (mesh kernel): a class of your own on a thread size of your own.
 * Your sizes › Add "M10 fine fit" (ISO, 10, 1.25, shaft class 4g6g, bore class 5H); the shaft's callout (the same text the drawing's
 * thread note takes) reads 4g6g, a bore's 5H; empty → 6g; none → no class; "<b>" and 13 characters are refused, nothing saved;
 * Save the list, remove, Open: classes back; the part carries it and, with the stored list cleared, still reads 4g6g; M10 reads 6g / 6H.
 *   node tools/partcraft-test/browser-thread-class.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startHarness, cliArgs, quietInit } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, F } = h;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mw1059-'));
const NAME = 'M10 fine fit';
const dlg = (key) => page.locator(`[data-size-field="${key}"]`);
const callout = (id) => pc((id) => { const th = window.partcraft.regen.threads.get(id); return (th?.callouts?.[0]?.callout) ?? th?.callout; }, id);
async function openThread(part, name) {
  await pc(([t, n]) => window.partcraft.openText(t, n), [JSON.stringify(part), name]); await built();
  const id = await pc(() => { const p = window.partcraft; return p.part.features.at(-1).id; });
  return id;
}
try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const base = (n, dia, op) => { const p = P.newPart(n); const w = 40; const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, w).sk }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 30 }); const sk = S.newSketch(); S.addCircle(sk, [w / 2, w / 2], dia / 2); const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s2.id, depth: 20, ...(op ? { op } : {}) }); return p; };
  const withThread = async (p, size) => {
    const text = JSON.stringify(p);
    await pc(([t, n]) => window.partcraft.openText(t, n), [text, p.name + '.partcraft.json']); await built();
    const cyl = await pc(() => window.partcraft.regen.faces.find((f) => f.type === 'cylinder'));
    await pc(([c, size]) => { const pc_ = window.partcraft; pc_.P.addFeature(pc_.part, 'thread', { faces: [{ name: c.name, at: c.at }], form: 'iso', size }); }, [cyl, size]);
    await pc(() => window.partcraft.rebuild?.());
    await built();
    return pc(() => window.partcraft.part.features.at(-1).id);
  };
  await pc(() => { localStorage.removeItem('partcraft.threadSizes'); });
  console.log('\n== 1. add the size');
  const shaftId = await withThread(base('ShaftC', 10), 'auto');
  await page.click('[data-features-menu] > summary').catch(() => {});
  await page.keyboard.press('Escape');
  await pc((id) => window.partcraft.selectFeature(id), shaftId);
  await page.waitForSelector('[data-thread-your-sizes]');
  await page.click('[data-thread-your-sizes]');
  await page.waitForSelector('[data-thread-sizes]');
  const ph = [await dlg('clsExt').getAttribute('placeholder'), await dlg('clsInt').getAttribute('placeholder')];
  ok(ph[0] === '6g' && ph[1] === '6H', 'the boxes show the form\'s class as the hint: ' + ph);
  const addSize = async (o) => { await dlg('name').fill(o.name); await dlg('d').fill('10'); await dlg('pitch').fill('1.25'); await dlg('clsExt').fill(o.ext ?? ''); await dlg('clsInt').fill(o.int ?? ''); await page.click('[data-sizes-submit]'); };
  await addSize({ name: NAME, ext: '4g6g', int: '5H' });
  const rowText = await page.locator(`[data-sizes-item="${NAME}"]`).textContent();
  ok(/4g6g/.test(rowText) && /5H/.test(rowText), 'saved and listed with both classes: ' + rowText);
  await shot('mw1059-1-list');
  console.log('\n== 4. refused');
  await addSize({ name: 'Bad one', ext: '<b>' });
  let err = await page.locator('[data-sizes-error="1"]').textContent();
  ok(/Class on a shaft/.test(err) && await page.locator('[data-sizes-item="Bad one"]').count() === 0, '<b> refused: ' + err);
  await addSize({ name: 'Bad one', ext: '', int: '1234567890123' });
  err = await page.locator('[data-sizes-error="1"]').textContent();
  ok(/Class in a bore/.test(err) && await page.locator('[data-sizes-item="Bad one"]').count() === 0, '13 characters refused: ' + err);
  await page.click('dialog [data-key="cancel"]');
  await page.waitForTimeout(400); await built();
  console.log('\n== 2. callouts on a shaft and a bore');
  const setSize = (id, size) => pc(([id, size]) => { const w = window.partcraft; Object.assign(w.part.features.find((f) => f.id === id), { size }); w.rebuild?.(); }, [id, size]);
  await setSize(shaftId, NAME); await built();
  let c = await callout(shaftId);
  ok(/^M10 fine fit - 4g6g, thread/.test(c), 'shaft: "' + c + '"');
  const boreId = await withThread(base('BoreC', 8.5, 'cut'), NAME);
  c = await callout(boreId);
  ok(/^M10 fine fit - 5H, thread/.test(c), 'bore: "' + c + '"');
  console.log('\n== 3. empty and none');
  const edit = async (ext, id) => { await pc((id) => window.partcraft.selectFeature(id), id); await page.waitForSelector('[data-thread-your-sizes]'); await page.click('[data-thread-your-sizes]'); await page.click(`[data-sizes-edit="${NAME}"]`); await dlg('clsExt').fill(ext); await page.click('[data-sizes-submit]'); await page.click('dialog [data-key="cancel"]'); await page.waitForTimeout(300); await built(); };
  const sId = await withThread(base('ShaftC', 10), NAME);
  await edit('', sId);
  c = await callout(sId); ok(/^M10 fine fit - 6g, thread/.test(c), 'empty → 6g: "' + c + '"');
  await edit('none', sId);
  c = await callout(sId); ok(/^M10 fine fit, thread/.test(c), 'none → no class: "' + c + '"');
  await edit('4g6g', sId);
  console.log('\n== 5. file, remove, open; part with the list cleared');
  await pc((id) => window.partcraft.selectFeature(id), sId);
  await page.click('[data-thread-your-sizes]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-sizes-save]')]);
  const listFile = path.join(tmp, dl.suggestedFilename()); await dl.saveAs(listFile);
  const lj = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  ok(lj.version === 1 && lj.sizes[0].clsExt === '4g6g' && lj.sizes[0].clsInt === '5H', 'the file holds both classes: ' + JSON.stringify(lj.sizes[0]));
  await page.click(`[data-sizes-remove="${NAME}"]`);
  ok(await page.locator(`[data-sizes-item="${NAME}"]`).count() === 0, 'size removed');
  await page.setInputFiles('[data-sizes-file]', listFile);
  await page.waitForSelector(`[data-sizes-item="${NAME}"]`);
  ok(/4g6g/.test(await page.locator(`[data-sizes-item="${NAME}"]`).textContent()), 'Open: the classes are back');
  await page.click('dialog [data-key="cancel"]');
  const partText = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  ok(JSON.parse(partText).threadSizes?.[0]?.clsExt === '4g6g', 'the part carries the class');
  await pc(() => { localStorage.removeItem('partcraft.threadSizes'); });
  const p2 = page; const bad = []; const ctx2 = { close: async () => {} };
  p2.on('pageerror', (e) => bad.push(e.message));
  await p2.reload({ waitUntil: 'networkidle' });
  await p2.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  ok(await p2.evaluate(() => localStorage.getItem('partcraft.threadSizes')) === null, 'after a reload the stored list is empty');
  await p2.evaluate(() => window.partcraft.built());
  await p2.evaluate((t) => window.partcraft.openText(t, 'ShaftC.partcraft.json'), partText);
  await p2.evaluate(() => window.partcraft.built());
  const back = await p2.evaluate(() => { const p = window.partcraft, f = p.part.features.at(-1), th = p.regen.threads.get(f.id); return { st: p.regen.results.get(f.id)?.status, c: (th?.callouts?.[0]?.callout) ?? th?.callout, stored: localStorage.getItem('partcraft.threadSizes') }; });
  ok(back.st === 'ok' && /^M10 fine fit - 4g6g, thread/.test(back.c), 'opened with an empty list: "' + back.c + '"');
  console.log('\n== 6. a built-in size');
  const bId = await withThread(base('ShaftB', 10), 'M10');
  c = await callout(bId);
  ok(/^M10×1\.5 - 6g, thread/.test(c), 'M10: "' + c + '"');
  const real = h.problems.filter((x) => !/status of 429/.test(x));
  ok(bad.length === 0 && real.length === 0, 'no page errors ' + bad.concat(real).join(' | '));
  await pc(() => { localStorage.removeItem('partcraft.threadSizes'); });
  await ctx2.close();
} catch (e) { await h.failed(e); }
fs.rmSync(tmp, { recursive: true, force: true });
await h.finish();
