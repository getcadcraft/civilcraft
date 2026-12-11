#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sweep-helix.mjs - 0.14 MW.536 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, 1280 x 800,
 * the default mesh kernel): a cylinder, a Helix round it, a 2 x 2 square on a plane through the axis. The Helix is selected and Sweep
 * is chosen from the toolbar; the panel's Path says the Helix; Operation Cut cuts a thread groove; the removed volume against Pappus;
 * the pitch is changed in the panel and the sweep rebuilds; a profile on the front plane is refused in words, nothing built; then
 * Exact Solids is switched on (when OpenCascade is installed) and the part is still built, by the mesh kernel, with the reason in the status.
 *   PC_EXACT=0 node tools/partcraft-test/browser-sweep-helix.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false, width: 1280, height: 800 });
const { page, ctx, ok, pc, built, shot } = h;
const PI = Math.PI;
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const fmt = (v, n = 3) => (typeof v === 'number' ? v.toFixed(n) : String(v));

const read = () => pc(() => {
  const r = window.partcraft.regen;
  return {
    vol: r.stats?.volume ?? null,
    results: [...r.results].map(([id, x]) => ({ id, status: x.status, message: x.message || '', warning: x.warning || '' })),
    kernel: (window.ccExactSolids && window.ccExactSolids.on) ? 'on' : 'off', krn: r.krn ? { engine: r.krn.engine, fallback: r.krn.fallback || null } : null,
    status: document.querySelector('[data-status]')?.textContent || '', faces: (r.faces || []).map((x) => x.name + ':' + x.type),
    features: window.partcraft.part.features.map((x) => ({ id: x.id, type: x.type, name: x.name, helix: x.helix, op: x.op })),
  };
});

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const front = { kind: 'base', name: 'front' };
  const load = async (part, name) => { await pc(([t, n]) => window.partcraft.openText(t, n + '.partcraft.json'), [P.toJSON(part), name]); await built(); };

  console.log('\n== a Sweep along a Helix from the toolbar');
  const part = P.newPart('Thread');
  const sc = S.newSketch(); S.addCircle(sc, [0, 0], 15);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: sc });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
  const hx = P.addFeature(part, 'helix', { radius: 15, pitch: 6, turns: 5, start: { kind: 'fixed', p: [0, 0, 5] } });
  const pl = P.addFeature(part, 'plane', { mode: 'angle', planes: [front], axis: { kind: 'world', axis: 'x' }, angle: 90 });
  const sq = S.newSketch(); S.addRect(sq, [14, 4], [16, 6]);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: sq });
  await load(part, 'Thread');
  let r = await read();
  const cyl = r.vol;
  ok(r.results.every((x) => x.status === 'ok') && cyl > 28000, `the cylinder, Helix, plane and profile square build: volume ${fmt(cyl, 1)}`);
  ok(r.kernel === 'off', 'the page runs the mesh kernel (Exact Solids off)');

  await pc((id) => window.partcraft.selectFeature(id), hx.id);
  const cmd = page.locator('[data-cmd="sweep"]').first();
  if (!(await cmd.isVisible())) { await page.click('[data-features-menu] summary'); }
  await page.locator('[data-cmd="sweep"]').first().click();
  await built();
  r = await read();
  const sw = r.features.find((f) => f.type === 'sweep');
  ok(sw && sw.helix === hx.id, `Sweep chose the selected Helix as its path: ${sw && sw.name}, helix ${sw && sw.helix}`);
  ok(sw && r.results.find((x) => x.id === sw.id).status === 'ok', 'it builds without Exact Solids: ' + (sw ? r.results.find((x) => x.id === sw.id).message || 'ok' : 'no sweep'));
  await shot('sweep-helix-1-add');
  const pathSel = page.locator('[data-helix-path]');
  ok(await pathSel.count() === 1 && (await pathSel.inputValue()) === hx.id, 'the panel Path list shows the Helix');
  ok(await page.locator('[data-helix-note]').count() === 1 && await page.locator('[data-twist]').count() === 0, 'the note is shown and Twist is hidden');
  const len = await page.locator('[data-helix-length]').textContent();
  const L = 5 * Math.hypot(2 * PI * 15, 6);
  ok(Math.abs(parseFloat(len) - L) < 0.01, `the panel says the Helix is ${len} (hand-worked ${fmt(L, 3)} mm)`);
  const added = r.vol - cyl;
  ok(added > 0, `Add puts the swept square on the cylinder (+${fmt(added, 1)} mm3)`);

  // Cut
  await page.getByLabel('Operation', { exact: true }).selectOption('cut');
  await built();
  r = await read();
  const removed = cyl - r.vol, want = 2 * 1 * 2 * PI * 14.5 * 5;
  ok(rel(removed, want) < 0.015, `Cut: removed ${fmt(removed, 2)} mm3 against area 2 x 2 pi x 14.5 x 5 turns = ${fmt(want, 2)} (${fmt(100 * rel(removed, want), 2)} % off; limit 1.5 %)`);
  ok(r.faces.some((f) => f === sw.id + '.side:other'), 'the groove face is named ' + sw.id + '.side');
  await shot('sweep-helix-2-cut');

  // pitch change in the panel (select the helix, edit)
  await page.click(`.pc-tree [data-id="${hx.id}"]`);
  const pitch = page.getByLabel('Pitch (mm)');
  await pitch.fill('7'); await pitch.dispatchEvent('change'); await built();
  r = await read();
  ok(r.results.every((x) => x.status === 'ok') && rel(cyl - r.vol, want) < 0.015, `pitch 7: the sweep rebuilt, still ${fmt(cyl - r.vol, 2)} removed (5 turns, 5 x 7 = 35 rise)`);
  await pc(() => window.partcraft.undoRedo(true)); await built();

  // save and reopen
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text);
  ok(j.version >= 48 && j.features.some((f) => f.type === 'sweep' && f.helix === hx.id), `saved file: version ${j.version}, the sweep keeps its helix`);
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), text); await built();
  const r2 = await read();
  ok(r2.results.every((x) => x.status === 'ok') && rel(r2.vol, r.vol) < 0.01 + 1e-9 || rel(r2.vol, cyl - want) < 0.02, `opened again: volume ${fmt(r2.vol, 2)}, all features ok`);

  // refusal: a profile on the front plane
  console.log('\n== a profile that does not suit is refused in words');
  const bad = P.newPart('Bad');
  const h2 = P.addFeature(bad, 'helix', { radius: 11, pitch: 6, turns: 5 });
  const bq = S.newSketch(); S.addRect(bq, [10, 0], [12, 2]);
  const bs = P.addFeature(bad, 'sketch', { plane: front, sketch: bq });
  P.addFeature(bad, 'sweep', { sketch: bs.id, path: [], helix: h2.id, op: 'add' });
  await load(bad, 'Bad');
  r = await read();
  const sb = r.results[r.results.length - 1];
  ok(sb.status !== 'ok' && /through the Helix axis/.test(sb.message) && r.vol === null, `front-plane profile: "${sb.message}"; nothing built (volume ${r.vol})`);
  await shot('sweep-helix-3-refused');

  // Exact Solids on: the sweep makes the part fall back whole to the mesh kernel, with the reason in words
  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'on: the Exact Solids add-on is active');
  P.addFeature(part, 'sweep', { sketch: s2.id, path: [], helix: hx.id, op: 'cut' });
  await load(part, 'Thread3');
  r = await read();
  for (let i = 0; i < 30 && !(r.krn && r.krn.fallback); i++) { await page.waitForTimeout(500); r = await read(); }
  const fb = r.krn && r.krn.fallback;
  ok(fb && r.krn.engine === 'mesh', `the part still builds, by the mesh kernel (engine ${r.krn && r.krn.engine}, why ${fb && fb.why})`);
  ok(/mesh kernel/.test(r.status) && /screw motion|Helix/.test(r.status), 'the status line says why: ' + r.status.slice(0, 220));
  ok(r.results.every((x) => x.status === 'ok') && rel(cyl - r.vol, want) < 0.015, `and the groove is there: removed ${fmt(cyl - r.vol, 2)} mm3 (${fmt(want, 2)} by hand)`);
  await shot('sweep-helix-4-exact-fallback');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
