#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-krn-heal.mjs — 0.16 MW.1187 lane 3 on the page (https://getcadcraft.com/lab/partcraft) with the Exact Solids add-on ON, no OpenCascade oracle:
 * a part with a Heal step is built by the exact kernel (no fallback to the mesh kernel), the status line and the kernel chip say so, and on a
 * sound body the report says nothing needed repair; save and open again; the add-on off: the same part builds on the mesh kernel as before.
 *   node tools/partcraft-test/browser-krn-heal.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot } = h;
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const build = () => {
  const { P, S } = window.partcraft;
  const part = P.newPart('Healed');
  const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  P.addFeature(part, 'heal', { body: '_', loose: 0.001, sliver: 0.01, flip: true, close: true, join: null });
  return P.toJSON(part);
};
try {
  await setAddon(true);
  await h.open();
  await page.waitForFunction(() => !!window.ccExactSolids?.on, null, { timeout: 90000 }).catch(() => {});
  console.log('  info add-on state: ' + JSON.stringify(await pc(() => ({ ls: localStorage.getItem('cc-addons:partcraft'), on: !!window.ccExactSolids?.on, url: location.pathname }))));
  ok(await pc(() => !!window.ccExactSolids), 'the Exact Solids add-on is on');
  await built(); await page.waitForFunction(() => !!window.partcraft.regen.krn, null, { timeout: 90000 }).catch(() => {}); await built();
  const json = await pc(build);
  await pc((t) => window.partcraft.openText(t, 'Healed.partcraft.json'), json); await built();
  const st = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); const r = window.partcraft.regen.results.get(f.id); const k = document.querySelector('.pc-chip[data-krn]'); return { krn: window.partcraft.regen.krn, vol: window.partcraft.regen.stats?.volume, status: r?.status, exact: r?.info?.exact || null, chip: k?.textContent || '', chipKrn: k?.dataset.krn || '', fallback: window.partcraft.regen.krn?.fallback || null }; });
  ok(st.krn && st.krn.engine === 'nurbs' && !st.fallback, 'the part with a Heal step is built by the exact kernel, no fallback (' + JSON.stringify({ e: st.krn && st.krn.engine, m: st.krn && st.krn.method, fb: st.fallback }) + ')');
  ok(/Exact Solids/.test(st.chip) && st.chipKrn === 'nurbs', 'the kernel chip reads "' + st.chip + '"');
  ok(st.status === 'ok' && Math.abs(st.vol - 120000) / 120000 < 1e-9, 'the Heal step is ok, volume ' + st.vol);
  ok(st.exact && st.exact.healed === 0 && !st.exact.sewn && !st.exact.facesTurned, 'a sound body: nothing healed ' + JSON.stringify(st.exact));
  const status = await h.statusText();
  console.log('  info status line: ' + status);
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); window.partcraft.selectFeature(f.id); }); await page.waitForTimeout(500);
  const rep = await page.evaluate(() => document.querySelector('[data-heal-report="exact"]')?.innerText || '');
  ok(/Nothing needed repair/.test(rep), 'the Heal step panel says: ' + rep.replace(/\n+/g, ' | '));
  await shot('krn-heal');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), text); await built();
  const again = await pc(() => ({ krn: window.partcraft.regen.krn?.engine, vol: window.partcraft.regen.stats?.volume, n: window.partcraft.part.features.filter((x) => x.type === 'heal').length }));
  ok(again.krn === 'nurbs' && again.n === 1 && Math.abs(again.vol - 120000) < 1e-6, 'saved and opened again: the step and the exact build are there');
  // the add-on off: the mesh kernel builds the same part with its own Heal
  await setAddon(false);
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Mesh.partcraft.json'), json); await built();
  const mesh = await pc(() => ({ vol: window.partcraft.regen.stats?.volume, krn: window.partcraft.regen.krn?.engine || null, status: window.partcraft.regen.results.get(window.partcraft.part.features.find((x) => x.type === 'heal').id)?.status }));
  ok(mesh.krn === null && mesh.status === 'ok' && Math.abs(mesh.vol - 120000) / 120000 < 1e-3, 'the add-on off: the mesh kernel builds it and Heal is ok (' + JSON.stringify(mesh) + ')');
  ok(h.problems.length === 0, 'no console errors (' + h.problems.slice(0, 3).join(' | ') + ')');
} catch (err) { await h.failed(err); }
await h.finish();
