#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-krn-heal-smlib.mjs — 0.16 MW.1192 on the page (https://getcadcraft.com/lab/partcraft) with the Exact Solids add-on ON, no OpenCascade oracle:
 * a block with a rounded edge (held by the fillet and shell engine) and a Heal step is built by the exact kernel; the step is repaired by that
 * engine's own call (report: engineRepair smlib, nothing healed on a sound body, the round stays as built: volume of the K.1 part, same faces),
 * the panel says so; saved and opened again. The page fetches the lab build /assets/vendor/smlib/1.0.2-heal/.
 *   node tools/partcraft-test/browser-krn-heal-smlib.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const { PARTS, P } = await import('./krn-parts.mjs');
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot } = h;
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const K = PARTS.find((x) => x.key === 'fillet-1') || PARTS.find((x) => /fillet/.test(x.key));
const made = K.make();
const json = P.toJSON(made.part);
try {
  await setAddon(true);
  await h.open();
  await page.waitForFunction(() => !!window.ccExactSolids, null, { timeout: 20000 }).catch(() => {});
  console.log('  info add-on state: ' + JSON.stringify(await pc(() => ({ ls: localStorage.getItem('cc-addons:partcraft'), on: !!window.ccExactSolids }))));
  ok(await pc(() => !!window.ccExactSolids), 'the Exact Solids add-on is on');
  const smlibReq = []; page.on('request', (r) => { if (/vendor\/smlib\//.test(r.url())) smlibReq.push(r.url().replace(/^https:\/\/[^/]+/, '')); });
  await built(); await page.getByText('Skip the tour').click({ timeout: 1500 }).catch(() => {}); await built();
  await pc((t) => window.partcraft.openText(t, 'Rounded.partcraft.json'), json); await built();
  console.log('  info status: ' + (await h.statusText()) + ' | dialog: ' + (await page.evaluate(() => (document.querySelector('dialog[open], .cc-modal, [role=dialog]') || {}).innerText || '')).slice(0, 300) + ' | name ' + (await pc(() => window.partcraft.part && window.partcraft.part.name)));
  console.log('  info feature types: ' + (await pc(() => window.partcraft.part.features.map((x) => x.type).join(','))));
  await pc(() => { window.partcraft.P.addFeature(window.partcraft.part, 'heal', { body: '_', loose: 0.001, sliver: 0.01, flip: true, close: true, join: null }); window.partcraft.rebuild(); }); await built();
  const st = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); const r = window.partcraft.regen.results.get(f.id); const k = document.querySelector('.pc-chip[data-krn]'); return { krn: window.partcraft.regen.krn, vol: window.partcraft.regen.stats?.volume, status: r && r.status, msg: r && r.message, exact: r && r.info && r.info.exact, chip: k ? k.textContent : '', fallback: !!window.partcraft.regen.fallback }; });
  console.log('  info state: ' + JSON.stringify(st));
  console.log('  info smlib requests: ' + smlibReq.join(' '));
  ok(st.krn && !st.fallback, 'the part is built by the exact kernel, no fallback (' + JSON.stringify(st.krn) + ')');
  ok(smlibReq.some((u) => /1\.0\.2-heal\/smlib\.(mjs|wasm)/.test(u)) && !smlibReq.some((u) => /smlib\/(current|1\.0\.2)\//.test(u)), 'the lab build of the engine was fetched (1.0.2-heal), not current');
  ok(st.status === 'ok' && Math.abs(st.vol - K.volume) / K.volume < 1e-7, 'the Heal step is ok, the round stays: volume ' + st.vol + ' (expected ' + K.volume + ')');
  ok(st.exact && st.exact.engineRepair === 'smlib' && !st.exact.healed && !st.exact.sewn && st.exact.why == null && st.exact.validAfter === true, 'repaired by the fillet and shell engine itself, nothing needed healing ' + JSON.stringify(st.exact));
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); window.partcraft.selectFeature(f.id); }); await page.waitForTimeout(500);
  const rep = await page.evaluate(() => document.querySelector('[data-heal-report="exact"]')?.innerText || '');
  console.log('  info panel: ' + rep.replace(/\n+/g, ' | '));
  ok(rep.length > 0, 'the Heal step panel carries a report');
  await shot('krn-heal-smlib');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), text); await built();
  const again = await pc(() => ({ vol: window.partcraft.regen.stats?.volume, n: window.partcraft.part.features.filter((x) => x.type === 'heal').length }));
  ok(again.n === 1 && Math.abs(again.vol - K.volume) / K.volume < 1e-7, 'saved and opened again: the step and the same volume ' + again.vol);
  ok(h.problems.length === 0, 'no console errors (' + h.problems.slice(0, 3).join(' | ') + ')');
} catch (err) { await h.failed(err); }
await h.finish();
