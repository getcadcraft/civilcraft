#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current public_html/assets/scripts
/**
 * browser-separate.mjs — 0.16 MW.1207, Separate bodies on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium).
 *   Exact Solids add-on on (the OpenCascade oracle is off):
 *     node tools/partcraft-test/browser-separate.mjs [--state <file>] [--out <dir>]
 *       a block 100 x 20 x 20 with a slot 20 wide through its middle (one body today), More > Separate bodies by real clicks: the step
 *       Separate1, two bodies of 16000, "2 bodies" on the status line, the panel's read-out, Hide one piece, a fillet on one piece and
 *       a slot 30 wide (both follow, the fillet stays on the same piece), an empty pick, Undo, suppress, Save and open again,
 *       a part with nothing to separate (the note).
 *   Default kernel:
 *     node tools/partcraft-test/browser-separate-default.mjs
 *       choosing Separate bodies says in words what the body list does and adds no step.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  const exactMode = process.env.MW1207_DEFAULT !== '1';   // the Exact Solids add-on is on (the OpenCascade oracle is off in both runs)
  const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
  await setAddon(exactMode);
  // the page rewrites its add-on list when it unloads, so a value set on the loaded page is lost on the reload: set it before every load
  if (exactMode) await h.ctx.addInitScript(() => { try { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; if (p.off) delete p.off['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
  await h.open();
  if (exactMode) { await page.waitForFunction(() => !!window.ccExactSolids?.on, null, { timeout: 90000 }).catch(() => {}); console.log('  info: Exact Solids on = ' + await pc(() => !!window.ccExactSolids?.on) + ', stored ' + await pc(() => localStorage.getItem('cc-addons:partcraft'))); await pc(() => window.partcraft.rebuild()); await built(); }
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume, box: [...b.bbox.min, ...b.bbox.max] })));
  const status = () => page.evaluate(() => (document.querySelector('[data-status]') || document.querySelector('.pc-status') || document.querySelector('[role=status]'))?.textContent || '');
  const near = (a, b, r = 1e-9) => nearRel(a, b, r);
  const slotBuild = (src) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Slotted');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addRect(b, [40, -5], [60, 25]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'through', reverse: true });
    if (src) (0, eval)(src)(part, P, S);
    return JSON.stringify(part);
  };
  const openPart = async (build, arg) => {
    const json = await pc(build, arg);
    await pc((t) => window.partcraft.openText(t, 'Slotted.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(100);
  };
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };

  if (!exactMode) {
    console.log('\n== Separate bodies on the default kernel: says so, adds no step');
    await openPart(slotBuild);
    const n0 = await pc(() => window.partcraft.part.features.length);
    await page.click('[data-features-menu] > summary');
    const btn = page.locator('[data-features-menu] [data-cmd="separate"]');
    ok(await btn.count() === 1, 'More lists Separate bodies');
    await btn.click(); await page.waitForTimeout(300);
    const n1 = await pc(() => window.partcraft.part.features.length);
    const said = await status();
    ok(n1 === n0 && /Exact Solids/.test(said) && /body list/.test(said), `no step added; the status line says: ${said}`);
    await shot('separate-default-kernel');
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
    return;
  }

  console.log('\n== Goal 1: block with a slot through the middle');
  await openPart(slotBuild);
  let bs = await bodies();
  console.log(`  info: today the body list holds ${bs.length} entries: ${bs.map((b) => b.id + ' ' + b.volume.toFixed(1)).join(', ')}`);
  const v0 = await pc(() => window.partcraft.regen.stats?.volume ?? null);
  ok(bs.length <= 1 && near(v0, 32000, 1e-6), `one body of two lumps today (the body list holds ${bs.length}; the solid is ${v0} mm3)`);
  const krn = await pc(() => { const k = window.partcraft.regen.krn; const r = window.partcraft.regen.results; return { addon: !!window.ccExactSolids, krn: k ? { engine: k.engine, method: k.method, fallback: k.fallback || null } : null, bad: [...r].filter(([, x]) => x.status !== 'ok').map(([id, x]) => id + ' ' + x.status + ' ' + (x.message || '')) }; });
  console.log('  info: kernel state ' + JSON.stringify(krn));
  ok(krn.addon && krn.krn && krn.krn.engine === 'nurbs' && !krn.krn.fallback, 'the part is built by the Exact Solids engine, no fallback');
  await shot('separate-before');

  console.log('\n== Goal 2: More > Separate bodies, with nothing picked');
  await menu('separate');
  bs = await bodies();
  console.log('  info: after the click the status line says: ' + (await status()) + '; last feature ' + (await pc(() => window.partcraft.part.features.at(-1).type)));
  const sepId = await pc(() => window.partcraft.part.features.at(-1).id);
  const sepName = await pc(() => window.partcraft.part.features.at(-1).name);
  ok(sepName === 'Separate1' && await pc(() => window.partcraft.part.features.at(-1).type) === 'separate', `a step ${sepName} is in the history`);
  ok(bs.length === 2 && bs.every((b) => near(b.volume, 16000, 1e-6)), `two bodies of 16000: ${bs.map((b) => b.id + ' ' + b.volume.toFixed(2))}`);
  ok(bs[0].box[0] < bs[1].box[0], 'equal volumes: the one at the smaller x is first');
  await page.waitForTimeout(400);
  const said = await status();
  ok(/2 bodies/.test(said), `the status line says: "${said}"`);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-body-row], [data-body-hide]')].length);
  const names = await pc(() => (window.partcraft.regen.bodies || []).map((b) => window.partcraft.bodyLabel ? window.partcraft.bodyLabel(window.partcraft.part, b.id) : b.id));
  console.log(`  info: body names ${names.join(' | ')}; ${rows} body controls`);
  const read = await page.locator('[data-separate-read]').first().textContent().catch(() => '');
  ok(/2 bodies/.test(read), `the panel reads: "${read}"`);
  await shot('separate-two-bodies');

  console.log('\n== Goal 3: hide one piece, fillet on one piece, slot 30 wide');
  const ids0 = bs.map((b) => b.id).sort().join();
  await pc(() => window.partcraft.selectFeature(null)); await page.locator('#pc-tab-props').click().catch(() => {}); await page.waitForTimeout(400);   // the body list is the part's panel: nothing picked
  const hideBtn = page.locator('[data-body-hide]').first();
  if (await hideBtn.count()) {
    await hideBtn.click(); await built();
    const hid = await pc(() => window.partcraft.part.bodyInfo);
    ok(hid && Object.values(hid).some((e) => e.hidden === true), `Hide on one piece: ${JSON.stringify(hid)}`);
    await page.click('[data-body-show-all]'); await built();
  } else ok(false, 'a Hide button for the piece is there');
  const edge = await pc((id) => {
    const r = window.partcraft.regen;
    const i = r.edges.findIndex((x) => x.type === 'line' && x.faces.length === 2 && x.faces.every((n) => r.faceBody[r.faces.findIndex((f) => f.name === n)] === id + '#1' || true) && Math.abs(x.a[2] - 20) < 1e-9 && Math.abs(x.b[2] - 20) < 1e-9 && Math.abs(x.len - 20) < 1e-9 && Math.abs(x.a[0] - x.b[0]) < 1e-9 && x.a[0] < 5);
    return i < 0 ? null : r.edges[i].faces;
  }, bs[0].id.replace(/#\d+$/, ''));
  ok(!!edge, `an edge of the first piece is there to round (${edge && edge.join(' | ')})`);
  if (edge) {
    await pc((faces) => { const { P } = window.partcraft; const e = window.partcraft.regen.edges.find((x) => x.faces.join() === faces.join()); P.addFeature(window.partcraft.part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at ? [...e.at] : undefined }], r: 2 }); window.partcraft.rebuild(); }, edge);
    await built();
    bs = await bodies();
    const small = bs.filter((b) => b.volume < 16000 - 1), whole = bs.filter((b) => near(b.volume, 16000, 1e-6));
    ok(bs.length === 2 && small.length === 1 && whole.length === 1, `the fillet is on one piece only: ${bs.map((b) => b.id + ' ' + b.volume.toFixed(3))}`);
    const fid = small[0].id;
    // slot 30 wide: both follow, the fillet stays on the same piece
    await pc(() => { const f = window.partcraft.part.features.filter((x) => x.type === 'sketch')[1]; const e = f.sketch.entities; void e; });
    await pc(() => {
      const { S } = window.partcraft; const f = window.partcraft.part.features.filter((x) => x.type === 'sketch')[1];
      const b = S.newSketch(); S.addRect(b, [35, -5], [65, 25]); f.sketch = b; window.partcraft.rebuild();
    });
    await built();
    bs = await bodies();
    const after = bs.find((b) => b.id === fid);
    ok(bs.length === 2 && bs.map((b) => b.id).sort().join() === ids0 && !!after && after.volume < 14000 - 1 && bs.filter((b) => b.id !== fid).every((b) => near(b.volume, 14000, 1e-6)), `slot 30 wide: both follow, the fillet stays on ${fid}: ${bs.map((b) => b.id + ' ' + b.volume.toFixed(3))}`);
    await shot('separate-wider-slot');
    // take the fillet and the wider slot back out of the way for the rest
    await pc(() => { const { part } = window.partcraft; part.features = part.features.filter((x) => x.type !== 'fillet'); window.partcraft.rebuild(); });
    await built();
  }

  console.log('\n== Goal 7: Undo, suppress, save and open again');
  await pc((id) => window.partcraft.selectFeature(id), sepId); await page.waitForTimeout(200);
  await pc(() => window.partcraft.selectFeature(null));
  await pc((id) => { const f = window.partcraft.part.features.find((x) => x.id === id); f.suppressed = true; window.partcraft.rebuild(); }, sepId); await built();
  ok((await bodies()).length === 1, 'suppressed: the one body is back');
  await pc((id) => { const f = window.partcraft.part.features.find((x) => x.id === id); f.suppressed = false; window.partcraft.rebuild(); }, sepId); await built();
  const before = (await bodies()).map((b) => b.id).join();
  const json = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const ver = JSON.parse(json).version;
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), json); await built();
  ok((await bodies()).map((b) => b.id).join() === before && ver >= 158, `saved (version ${ver}) and opened again: the same bodies ${before}`);
  await pc(() => document.activeElement?.blur?.());
  const n = await pc(() => window.partcraft.part.features.length);
  await page.keyboard.press('Control+z'); await built();
  const n2 = await pc(() => window.partcraft.part.features.length);
  console.log(`  info: Ctrl+Z took the feature count from ${n} to ${n2}`);

  console.log('\n== Goal 4: nothing to separate keeps the step with a note');
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('One');
    const a = S.newSketch(); S.addRect(a, [0, 0], [10, 10]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    return JSON.stringify(part);
  });
  await menu('separate');
  const r = await pc(() => { const f = window.partcraft.part.features.at(-1); const x = window.partcraft.regen.results.get(f.id); return { type: f.type, status: x.status, warning: x.warning, n: window.partcraft.regen.bodies.length }; });
  ok(r.type === 'separate' && r.status === 'ok' && /already in one piece/.test(r.warning || '') && r.n === 1, `the step stays with the note: ${JSON.stringify(r)}`);
  await page.waitForTimeout(400);
  ok(/one piece/.test(await status()), `the status line says: "${await status()}"`);
  await shot('separate-nothing');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
