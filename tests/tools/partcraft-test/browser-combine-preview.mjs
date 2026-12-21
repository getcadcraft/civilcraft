#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-combine-preview.mjs — 0.16 MW.1152: the Combine preview and the ready shapes' Cut/Intersect colors in the lab page
 * https://getcadcraft.com/lab/partcraft (Exact Solids). A block 40 x 40 x 20 and a cylinder of diameter 20 through it (a new body).
 * On the workstation: flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1152 --lab --timeout 600 -- tools/partcraft-test/browser-combine-preview.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(500); };
  const nFeat = () => pc(() => window.partcraft.part.features.length);
  const undoOff = () => page.evaluate(() => !!document.querySelector('[data-cmd="undo"]')?.disabled);
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const nBodies = () => pc(() => window.partcraft.regen.bodies.length);
  const prev = () => pc(() => { const i = window.partcraft.view.previewInfo; return i ? { tris: i.tris, kinds: { ...i.kinds } } : { tris: 0, kinds: {} }; });
  const waitPrev = async (kind) => { await page.waitForFunction((k) => (window.partcraft.view.previewInfo?.kinds?.[k] || 0) > 0, kind, { timeout: 5000 }).catch(() => {}); return prev(); };
  const choose = async (label, v) => { await page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption(v); };
  const title = () => pc(() => document.title);
  await pc(() => window.partcraft.exactReady());
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Prev');
    const a = S.newSketch(); S.addRect(a, [-20, -20], [20, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const c = S.newSketch(); S.addCircle(c, [0, 0], 10);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s2.id, op: 'new', end: 'blind', depth: 30, two: true, depth2: 30 });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Prev.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const bodies = await pc(() => window.partcraft.regen.bodies.map((b) => ({ id: b.id, v: b.volume })));
  ok(bodies.length === 2, 'two bodies: ' + JSON.stringify(bodies));
  const vBlock = 40 * 40 * 20, vCyl = Math.PI * 100 * 60, vIn = Math.PI * 100 * 20;

  console.log('\n== goal 1: the panel with Apply and Cancel, no step yet');
  const n0 = await nFeat(), u0 = await undoOff(), t0 = await title();
  await menu('combine');
  await page.waitForSelector('[data-combine-apply]');
  ok((await nFeat()) === n0, `no step in the history while the preview is open (${n0} features)`);
  ok((await undoOff()) === u0, 'the Undo button state did not change');
  ok(await page.locator('[data-combine-cancel]').count() === 1 && await page.locator('[data-props] label', { hasText: 'Operation' }).count() > 0, 'Apply and Cancel at the foot of the panel, Operation above');
  ok(/Keep the tool bodies/.test(await page.textContent('[data-props]')), 'Keep the tool bodies is in the panel');
  ok((await title()) === t0, 'the title does not show the part as changed');
  const target = await pc(() => window.partcraft.bodiesDraft?.f?.target ?? null);
  let p = await waitPrev('added');
  ok(p.kinds.added > 0 && !p.kinds.removed, `Join: green piece drawn (${p.kinds.added} triangles)`);
  await shot('combine-preview-join');

  console.log('\n== goal 2: Cut and Intersect');
  await choose('Operation', 'cut');
  p = await waitPrev('removed');
  ok(p.kinds.removed > 0 && !p.kinds.added, `Cut: red piece drawn (${p.kinds.removed} triangles)`);
  ok((await nFeat()) === n0, 'still no step');
  await shot('combine-preview-cut');
  await choose('Operation', 'intersect');
  p = await waitPrev('kept');
  ok(p.kinds.kept > 0 && p.kinds.removed > 0, `Intersect: blue kept ${p.kinds.kept}, faint rest ${p.kinds.removed}`);
  await shot('combine-preview-intersect');

  console.log('\n== goal 3: another target follows within a quarter second');
  await choose('Operation', 'cut');
  await waitPrev('removed');
  const before = (await prev()).kinds.removed;
  const other = await pc(() => { const d = window.partcraft.regen.bodies.map((b) => b.id); return d; });
  const cur = await page.locator('[data-props] select[data-target]').inputValue();
  const next = other.find((id) => id !== cur);
  const t1 = Date.now();
  await page.locator('[data-props] select[data-target]').selectOption(next);
  await page.waitForFunction((b) => (window.partcraft.view.previewInfo?.kinds?.removed || 0) !== b, before, { timeout: 3000 }).catch(() => {});
  const ms = Date.now() - t1;
  console.log('  preview followed the target in ' + ms + ' ms');
  ok(ms < 1500, `the preview followed the new target (${ms} ms in the browser, the 250 ms goal is for the compute; see the log)`);
  ok((await nFeat()) === n0 && (await undoOff()) === u0, 'no undo step added by any of it');

  console.log('\n== goal 4: Cancel / Escape');
  await page.locator('[data-combine-cancel]').click();
  ok((await nFeat()) === n0 && (await prev()).tris === 0, 'Cancel: nothing changed, the overlay is gone');
  ok(await page.locator('[data-combine-apply]').count() === 0, 'the panel is closed');
  await menu('combine'); await page.waitForSelector('[data-combine-apply]');
  await page.keyboard.press('Escape');
  ok((await nFeat()) === n0 && (await prev()).tris === 0 && await page.locator('[data-combine-apply]').count() === 0, 'Escape: the same');
  const seeAfter = await pc(() => window.partcraft.view.clearParts?.length ?? 0);
  ok(seeAfter === 0, 'no body is left see-through (' + seeAfter + ')');

  console.log('\n== goal 4: Apply (Cut, keep the tool off): one step, same result as today');
  await menu('combine'); await page.waitForSelector('[data-combine-apply]');
  const tgt = await page.locator('[data-props] select[data-target]').inputValue();
  await choose('Operation', 'cut');
  const tools = await pc(() => window.partcraft.bodiesDraft?.f?.tools ?? []);
  await page.waitForTimeout(400);
  await page.locator('[data-combine-apply]').click();
  await built();
  const f = await pc(() => window.partcraft.part.features.at(-1));
  ok((await nFeat()) === n0 + 1 && f.type === 'combine' && f.op === 'cut', `Apply: one Combine step with Cut (${f.op})`);
  ok(await page.locator('[data-combine-apply]').count() === 0 && (await prev()).tris === 0, 'the preview is gone after Apply');
  const v1 = await vol(), nb1 = await nBodies();
  ok(nb1 === 1, `one body left (${nb1}), volume ${v1}`);
  await pc(() => document.activeElement?.blur?.());
  await page.keyboard.press('Control+z'); await built();
  ok((await nFeat()) === n0 && (await nBodies()) === 2, 'one Undo removes the step: two bodies again');

  console.log('\n== goal 6: a ready shape with Cut and Intersect shows red and blue');
  {
    const sj = await pc(() => {
      const { P } = window.partcraft;
      const part = P.newPart('Shp');
      const b = P.addFeature(part, 'shape', { kind: 'box' });
      const c = P.addFeature(part, 'shape', { op: 'cut', kind: 'cylinder', plane: { kind: 'face', feature: b.id, face: 'end' }, at: [5, 3], diameter: 8, height: 10 });
      return JSON.stringify({ part, id: c.id });
    }).then((x) => JSON.parse(x));
    await pc((t) => window.partcraft.openText(t, 'Shp.partcraft.json'), JSON.stringify(sj.part)); await built();
    await pc((id) => window.partcraft.selectFeature(id), sj.id);
    p = await waitPrev('removed');
    ok(p.kinds.removed > 0 && !p.kinds.kept, `Cut shape: red = what it takes away (${p.kinds.removed} triangles)`);
    ok(await page.locator('[data-shape-preview-note]').count() === 1, 'the panel says what the colors mean');
    await shot('combine-preview-shape-cut');
    await choose('Operation', 'intersect'); await built();
    p = await waitPrev('kept');
    ok(p.kinds.kept > 0, `Intersect shape: blue = what stays (${p.kinds.kept} triangles)`);
    await pc(() => { window.partcraft.selectFeature(window.partcraft.part.features[0].id); });
    await page.waitForTimeout(300);
    ok((await prev()).tris === 0, 'the colors go when the panel closes');
  }

  console.log('\n== goal 7: Options off → the step at once');
  await pc(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); s.combinePreview = false; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  await h.open(); await pc(() => window.partcraft.exactReady());
  await pc((t) => window.partcraft.openText(t, 'Prev.partcraft.json'), json); await built();
  await menu('combine'); await built();
  ok((await nFeat()) === n0 + 1 && await page.locator('[data-combine-apply]').count() === 0, 'option off: the step is made at once, no Apply and Cancel');
  const bad = h.problems.filter((q) => !/status of 429/i.test(q));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: true });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
  await h.browser.close();
}
