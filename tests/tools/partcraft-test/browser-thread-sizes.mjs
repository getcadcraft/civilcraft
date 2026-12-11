#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-thread-sizes.mjs — 0.14 MW.508 on /lab/partcraft (the default mesh kernel): thread sizes of your own.
 * A Ø11 shaft; Thread › Your sizes › add "Shop 11×1.25"; Size lists it, Fit to the face picks it, the note reads the name; Modeled
 * cuts it with that pitch; a pitch of 20 on 10 mm is refused; Save the list; in a private window (an empty store) the saved part
 * rebuilds and shows the size as kept in the part; Open a list reads the file; opening it again asks, and Keep leaves one entry.
 *   PC_EXACT=0 node tools/partcraft-test/browser-thread-sizes.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startHarness, cliArgs, quietInit } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, F } = h;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mw508-'));
const NAME = 'Shop 11×1.25';
const field = (label) => page.locator(`.pc-right label:text-is("${label}") + select`);
const dlg = (key) => page.locator(`[data-size-field="${key}"]`);
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const info = (id) => pc((id) => { const p = window.partcraft, th = p.regen.threads.get(id), r = p.regen.results.get(id); return { st: r?.status, warn: r?.warning || r?.message || '', callout: th?.callout, pitch: th?.list?.[0]?.pitch, modelled: th?.modelled, vol: p.regen.stats.volume }; }, id);
async function addSize(o) {
  await dlg('name').fill(o.name); await dlg('form').selectOption(o.form || 'iso'); await dlg('d').fill(String(o.d)); await dlg('pitch').fill(String(o.pitch));
  await page.click('[data-sizes-submit]');
}
try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const shaft = (dia) => { const p = P.newPart('Shaft11'); const w = dia + 6; const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, w).sk }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 10 }); const sk = S.newSketch(); S.addCircle(sk, [w / 2, w / 2], dia / 2); const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s2.id, depth: 20 }); return p; };
  await pc(() => { localStorage.removeItem('partcraft.threadSizes'); });
  await pc(([t, n]) => window.partcraft.openText(t, n), [JSON.stringify(shaft(11)), 'Shaft11.partcraft.json']); await built();
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(250);
  const cyl = await pc(() => window.partcraft.regen.faces.find((f) => f.type === 'cylinder'));
  await page.keyboard.press('Escape');
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="thread"]'); await built();
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  const pt = await proj3([cyl.axis.o[0] + 5.5 * Math.SQRT1_2, 22, cyl.axis.o[2] + 5.5 * Math.SQRT1_2]);
  await page.mouse.click(pt[0], pt[1]); await built();
  await h.tool('pick-done'); await built();
  const id = await pc(() => window.partcraft.part.features.at(-1).id);
  console.log('\n== 1. add a size, Fit to the face, the note');
  await page.click('[data-thread-your-sizes]');
  await page.waitForSelector('[data-thread-sizes]');
  ok(await page.locator('[data-sizes-empty]').count() === 1, 'Your sizes opens with an empty list');
  await dlg('name').fill(NAME); await dlg('d').fill('11'); await dlg('pitch').fill('1.25');
  await page.click('[data-sizes-submit]');
  ok(await page.locator(`[data-sizes-item="${NAME}"]`).count() === 1, 'the size is in the list: ' + await page.locator(`[data-sizes-item="${NAME}"]`).textContent());
  await shot('mw508-1-list');
  console.log('\n== 5. a pitch that cannot be built is refused');
  await addSize({ name: 'Too coarse', d: 10, pitch: 20 });
  const err = await page.locator('[data-sizes-error="1"]').textContent();
  ok(/20 mm is not smaller than the diameter 10 mm/.test(err) && await page.locator('[data-sizes-item="Too coarse"]').count() === 0, 'pitch 20 on 10 mm: "' + err + '"');
  await addSize({ name: NAME, d: 12, pitch: 1.75 });
  ok(/already in the list/.test(await page.locator('[data-sizes-error="1"]').textContent()), 'the same name again is refused');
  await page.click('dialog [data-key="cancel"]');
  await page.waitForTimeout(500); await built();
  const opts = await field('Size').locator('option').allTextContents();
  ok(opts.includes(NAME + ' (yours)') && opts.indexOf(NAME + ' (yours)') > opts.indexOf('M64'), 'Size lists it after the built-in ones, marked as yours');
  let r = await info(id);
  ok(r.st === 'ok' && r.callout.startsWith(NAME + ' - 6g'), `Fit to the face picks it; the note reads "${r.callout}"`);
  console.log('\n== 2. Modeled');
  const solid = r.vol;
  await page.locator('.pc-right label.pc-check', { hasText: 'Modeled' }).locator('input').check(); await built();
  r = await info(id);
  ok(r.st === 'ok' && r.modelled && Math.abs(r.pitch - 1.25) < 1e-9 && r.vol < solid - 50, `the thread is cut with pitch ${r.pitch}, ${(solid - r.vol).toFixed(1)} mm³ removed`);
  await shot('mw508-2-modeled');
  console.log('\n== 3. Save the list; a private window');
  await page.click('[data-thread-your-sizes]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-sizes-save]')]);
  const listFile = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(listFile);
  const lj = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  ok(/\.pcthreads\.json$/.test(listFile) && lj.format === 'partcraft-thread-sizes' && lj.sizes.length === 1 && lj.sizes[0].name === NAME, `the file ${path.basename(listFile)}: ${JSON.stringify(lj).slice(0, 120)}`);
  await page.click('dialog [data-key="cancel"]');
  const partText = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  ok(JSON.parse(partText).threadSizes?.[0]?.name === NAME, 'the part file carries the size');
  const st = JSON.parse(fs.readFileSync(state, 'utf8'));
  const ctx2 = await h.browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, storageState: { cookies: st.cookies, origins: [] } });
  await quietInit(ctx2);
  const p2 = await ctx2.newPage();
  const bad = [];
  p2.on('pageerror', (e) => bad.push(e.message));
  await p2.goto(h.BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await p2.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await p2.evaluate(() => window.partcraft.built());
  ok(await p2.evaluate(() => localStorage.getItem('partcraft.threadSizes')) === null, 'the private window has an empty store');
  await p2.evaluate((t) => window.partcraft.openText(t, 'Shaft11.partcraft.json'), partText);
  await p2.evaluate(() => window.partcraft.built());
  const back = await p2.evaluate(() => { const p = window.partcraft, f = p.part.features.at(-1), th = p.regen.threads.get(f.id), r = p.regen.results.get(f.id); return { st: r?.status, callout: th?.callout, pitch: th?.list?.[0]?.pitch, id: f.id, modelled: th?.modelled }; });
  ok(back.st === 'ok' && back.modelled && Math.abs(back.pitch - 1.25) < 1e-9 && back.callout.startsWith(NAME), `the part rebuilds there: "${back.callout}", pitch ${back.pitch}`);
  await p2.evaluate((id) => window.partcraft.selectFeature(id), back.id);
  await p2.waitForSelector('[data-thread-size-where]');
  const where = await p2.locator('[data-thread-size-where]').first().getAttribute('data-thread-size-where').catch(() => null);
  const wtext = await p2.locator('[data-thread-size-where]').first().textContent().catch(() => '');
  ok(where === 'part' && /kept in the part/.test(wtext), `the panel says: "${wtext}"`);
  await p2.screenshot({ path: path.join(out, 'mw508-3-private.png') });
  await p2.click('[data-thread-your-sizes]');
  ok(await p2.locator('[data-sizes-empty]').count() === 1, 'Your sizes is empty there (the size is kept in the part, not the list)');
  await p2.setInputFiles('[data-sizes-file]', listFile);
  await p2.waitForSelector(`[data-sizes-item="${NAME}"]`);
  ok(true, `Open a list with the file: "${NAME}" is in Your sizes`);
  console.log('\n== 4. the same file again');
  await p2.setInputFiles('[data-sizes-file]', []);
  await p2.setInputFiles('[data-sizes-file]', listFile);
  await p2.waitForSelector('dialog[open] [data-key="keep"]');
  const q = await p2.locator('dialog[open] .pc-dialog-text').last().textContent();
  ok(q.includes(NAME), `it asks about the same name: "${q}"`);
  await p2.click('dialog[open] [data-key="keep"]');
  await p2.waitForSelector('[data-sizes-said="1"]');
  ok(await p2.locator(`[data-sizes-item="${NAME}"]`).count() === 1 && await p2.locator('[data-sizes-list]').getAttribute('data-sizes-list') === '1', 'Keep leaves one entry: ' + await p2.locator('[data-sizes-said="1"]').textContent());
  const stored = await p2.evaluate(() => JSON.parse(localStorage.getItem('partcraft.threadSizes')).sizes.length);
  ok(stored === 1, 'the list is in this browser\'s store');
  // a file that is not a list
  fs.writeFileSync(path.join(tmp, 'x.json'), '{"hello":1}');
  await p2.setInputFiles('[data-sizes-file]', path.join(tmp, 'x.json'));
  await p2.waitForSelector('[data-sizes-error="1"]');
  ok(/not a list of thread sizes/.test(await p2.locator('[data-sizes-error="1"]').textContent()), 'a file that is not a list is refused in words');
  await p2.screenshot({ path: path.join(out, 'mw508-4-keep.png') });
  const real = h.problems.filter((x) => !/status of 429/.test(x));
  ok(bad.length === 0 && real.length === 0, 'no page errors' + (bad.concat(real).join(' | ')));
  await pc(() => { localStorage.removeItem('partcraft.threadSizes'); });
  await ctx2.close();
} catch (e) { await h.failed(e); }
fs.rmSync(tmp, { recursive: true, force: true });
await h.finish();
