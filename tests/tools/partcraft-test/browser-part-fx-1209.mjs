#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-fx-1209.mjs — 0.14 FX.892 (the word "null" under Wall thickness and in the Python panel) and FX.893 (a Fillet
 * radius a corner cannot hold), on the lab page. Mesh kernel.
 *   node tools/partcraft-test/browser-part-fx-1209.mjs [--state <file>] [--out <dir>]
 */
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, F } = h;
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const wordNull = (s) => /\bnull\b|\bundefined\b|\bNaN\b/.test(s);
try {
  console.log('\n== FX.892: no stray "null" in the print check');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part)); await built();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog [data-walls-result]', { timeout: 120000 });
  const dlg = await page.evaluate(() => { const d = document.querySelector('dialog.pc-dialog'); return { all: d.textContent, walls: d.querySelector('[data-print-walls]').textContent }; });
  console.log('   walls text: ' + JSON.stringify(dlg.walls));
  ok(!wordNull(dlg.walls), 'Wall thickness block has no null/undefined/NaN');
  ok(!wordNull(dlg.all), 'whole print check window has no null/undefined/NaN: ' + (dlg.all.match(/.{0,30}\b(null|undefined|NaN)\b.{0,30}/) || [''])[0]);
  await shot('fx892-print-check');
  await page.click('dialog.pc-dialog button[data-key="cancel"]');
  // a part with a thin rib: the list, the 'near' line and the 'decimated' line each come and go (they were null children)
  const rib = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const p = P.newPart('Rib');
    const a = S.newSketch(); S.addRect(a, [0, 0], [40, 10]);
    const fa = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(p, 'extrude', { sketch: fa.id, op: 'add', end: 'blind', depth: 40 });
    const b = S.newSketch(); S.addRect(b, [19.75, 10], [20.25, 20]);
    const fb = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(p, 'extrude', { sketch: fb.id, op: 'add', end: 'blind', depth: 40 });
    return JSON.stringify(p);
  });
  await pc((t) => window.partcraft.openText(t, 'Rib.partcraft.json'), rib); await built();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog [data-walls-list]', { timeout: 120000 });
  const wr = await page.evaluate(() => document.querySelector('dialog.pc-dialog [data-print-walls]').textContent);
  console.log('   thin-rib walls text: ' + JSON.stringify(wr.slice(0, 260)));
  ok(!wordNull(wr) && /thinner|thin/i.test(wr), 'thin rib: the list and notes show, no null/undefined/NaN');
  await shot('fx892-print-check-thin');
  await page.click('dialog.pc-dialog button[data-key="cancel"]');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part)); await built();

  console.log('\n== FX.892: Python panel');
  await page.selectOption('[data-workspace]', 'script');
  await page.waitForSelector('[data-cs-panel]'); await page.waitForTimeout(500);
  await page.selectOption('[data-cs-lang]', 'python');
  await page.waitForTimeout(800);
  const pan = await page.evaluate(() => document.querySelector('[data-cs-panel]').innerText);
  console.log('   panel text: ' + JSON.stringify(pan.slice(0, 400)));
  ok(!wordNull(pan), 'Python panel has no null/undefined/NaN: ' + (pan.match(/.{0,30}\b(null|undefined|NaN)\b.{0,30}/) || [''])[0]);
  await shot('fx892-python');
  await page.fill('[data-cs-editor]', 'x = None\ny = 2\nprint(x)\n');
  await page.focus('[data-cs-editor]'); await page.keyboard.press('F5');
  await page.waitForFunction(() => !document.querySelector('[data-cs-panel]')?.classList.contains('is-busy'), null, { timeout: 120000 }); await page.waitForTimeout(400);
  const ran = await page.evaluate(() => document.querySelector('[data-cs-panel]').innerText);
  console.log('   after run: ' + JSON.stringify(ran.slice(-200)));
  ok(!/\bundefined\b|\bNaN\b/.test(ran), 'after a run the panel has no undefined/NaN (a printed None is the script\'s own text)');
  await shot('fx892-python-run');
  await page.selectOption('[data-workspace]', 'design');

  console.log('\n== FX.893: Fillet on a corner of a 120 x 60 x 8 plate');
  const plate = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const p = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [120, 60]);
    const fa = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(p, 'extrude', { sketch: fa.id, depth: 8 });
    return JSON.stringify(p);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), plate); await built();
  const v0 = await pc(() => window.partcraft.regen.stats.volume);
  ok(near(v0, 57600, 1e-3), 'plate volume ' + v0);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(100);
  const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const vert = await pc(() => window.partcraft.regen.edges.map((e, i) => ({ i, at: e.at, a: e.a, b: e.b, side: e.faces.every((n) => n.includes('.side:')) })).filter((e) => e.side));
  console.log('   side edges at: ' + JSON.stringify(vert.map((e) => e.at.map((x) => +x.toFixed(1)))));
  const e1 = vert.find((e) => near(Math.abs(e.at[0]), 0, 1e-3) && near(Math.abs(e.at[2]), 0, 1e-3)) || vert[0];
  const [px, py] = await proj3(e1.at); await page.mouse.click(px, py); await page.waitForTimeout(80);
  const pk = await pc(() => window.partcraft.pick);
  ok(pk && pk.kind === 'edge', 'a corner edge of the plate is picked by a click: ' + JSON.stringify(pk && pk.info && pk.info.len));
  await h.tool('fillet');
  const rIn = page.locator('.pc-right [data-param-key$=".r"]');
  await rIn.fill('100'); await rIn.press('Enter'); await built();
  const fil = await pc(() => window.partcraft.part.features.at(-1));
  const res100 = await pc((id) => { const r = window.partcraft.regen.results.get(id); return { status: r.status, message: r.message }; }, fil.id);
  console.log('   100 mm: ' + JSON.stringify(res100));
  ok(res100.status === 'error' && /does not fit this corner/.test(res100.message) && /only 60 mm wide/.test(res100.message) && /largest radius that works is 60 mm/.test(res100.message), '100 mm is refused in plain words with the largest radius: ' + res100.message);
  const shown = await page.evaluate(() => document.body.innerText);
  ok(/does not fit this corner/.test(shown), 'the words are on the page (status line / problems), not only in the log');
  await shot('fx893-refused');
  await rIn.fill('50'); await rIn.press('Enter'); await built();
  const res50 = await pc((id) => { const r = window.partcraft.regen.results.get(id); return { status: r.status, v: window.partcraft.regen.stats.volume }; }, fil.id);
  const q50 = (1 - Math.PI / 4) * 2500 * 8;
  ok(res50.status === 'ok' && Math.abs(res50.v - (57600 - q50)) / q50 < 0.01, `50 mm builds: volume ${res50.v.toFixed(2)} vs ${(57600 - q50).toFixed(2)}`);
  await shot('fx893-50-built');
  const probs = h.problems.filter((p) => !/status of 429/.test(p));   // 429 = the site's own rate limit on repeated test loads
  ok(probs.length === 0, 'no console errors' + (probs.length ? ': ' + probs.join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
