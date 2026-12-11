#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-std-thread.mjs — 0.14 MW.217 in the lab page (headless Chromium, the shipped mesh kernel): File › Standard part with
 * Modeled thread (the M10 nut, the M10 × 30 screw, the 1/4-20 nut), STL export, the box unticked, Fasten with modeled threads
 * and the Clash check at clearance 0.1 and 0, a plain assembly as before; then the same nut with the Exact Solids add-on on.
 *   PC_EXACT=0 node tools/partcraft-test/browser-std-thread.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
import { makeKit } from './test-ors4-fasten.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const dialogOk = (key) => page.click(`.pc-dialog button[data-key="${key}"]`);
/** A fresh page: the offer to recover the last session is closed. */
const fresh = async () => { await h.open(); await built(); await page.waitForTimeout(800); await pc(() => document.querySelector('[data-autosave-dialog]')?.close()); };

/** File › Standard part, filled as a person would. */
async function standard(family, size, { thread = false, length = null } = {}) {
  await page.click('.pc-tools [data-cmd="std-part"]');
  const ask = page.locator('.pc-dialog button[data-key="discard"]');
  if (await ask.count()) await ask.click();
  await page.waitForSelector('#pc-std-fam');
  await page.selectOption('#pc-std-fam', family);
  await page.selectOption('#pc-std-size', size);
  const box = page.locator('[data-std-thread]');
  if (await box.isVisible()) await box.setChecked(thread);
  if (length !== null) await page.selectOption('[data-std-length]', String(length));
  await shot('mw217-dialog-' + family + (thread ? '-thread' : ''));
  await dialogOk('open');
  await page.waitForSelector('.pc-dialog', { state: 'detached' });
  await built();
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(300);
  return info();
}
const info = () => pc(() => {
  const p = window.partcraft;
  return { name: p.part.name, types: p.part.features.map((f) => f.type), configs: !!p.part.configs, std: p.part.stdPart || null, bad: [...p.regen.results.values()].filter((r) => r.status !== 'ok').map((r) => r.message), st: { volume: p.regen.stats.volume, bbox: p.regen.stats.bbox, bodies: p.regen.stats.bodies }, tris: p.regen.mesh.indices.length / 3, exact: !!p.regen.exact };
});
/** How many thread grooves a half plane through the axis crosses between y0 and y1, counted on the mesh itself. */
const grooves = (y0, y1, mid) => pc(([y0, y1, mid]) => {
  const { positions: P, indices: I } = window.partcraft.regen.mesh;
  const segs = [];
  for (let t = 0; t < I.length; t += 3) {
    const q = [0, 1, 2].map((k) => [P[I[t + k] * 3], P[I[t + k] * 3 + 1], P[I[t + k] * 3 + 2]]);
    const cut = [];
    for (let k = 0; k < 3; k++) { const a = q[k], b = q[(k + 1) % 3]; if ((a[2] > 0) !== (b[2] > 0)) { const s = a[2] / (a[2] - b[2]); cut.push([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]); } }
    if (cut.length === 2 && cut[0][0] > 0 && cut[1][0] > 0) segs.push(cut);
  }
  // each time the profile passes outward through radius `mid`, going along the axis, is one thread
  const at = [];
  for (const [a, b] of segs) if ((a[0] - mid) * (b[0] - mid) < 0) { const s = (mid - a[0]) / (b[0] - a[0]), y = a[1] + s * (b[1] - a[1]); const up = (b[0] - a[0]) / (b[1] - a[1]) > 0; if (up && y > y0 && y < y1) at.push(y); }
  return at.sort((m, n) => m - n);
}, [y0, y1, mid]);

try {
  console.log('\n== MW.217 modeled thread: File › Standard part (mesh kernel)');
  ok((await pc(() => window.partcraft.exact.state)) === 'off', 'the shipped mesh kernel');
  let r = await standard('iso4032', 'M10', { thread: false });
  const plain = r;
  ok(!r.bad.length && r.configs && !r.std && r.types.join() === 'sketch,extrude', `unticked: the plain nut as before (${r.types.join()}, ${r.st.volume.toFixed(1)} mm³)`);
  r = await standard('iso4032', 'M10', { thread: true });
  const b = r.st.bbox, size = [0, 1, 2].map((k) => b.max[k] - b.min[k]);
  ok(!r.bad.length && r.types.join() === 'sketch,extrude,thread,sketch,revolve,sketch,revolve' && r.st.bodies === 1 && /modeled thread$/.test(r.name), `ticked: "${r.name}", ${r.types.join()}, one body, ${r.tris} triangles ${r.bad}`);
  ok(Math.abs(size[2] - 16) < 1e-3 && Math.abs(size[1] - 8.4) < 1e-6, `across flats ${size[2].toFixed(3)}, height ${size[1].toFixed(3)}`);
  const g10 = await grooves(2, 6.5, 4.6);
  ok(g10.length >= 2 && Math.abs(g10[1] - g10[0] - 1.5) < 0.02, 'the internal thread is in the solid, pitch ' + (g10[1] - g10[0]).toFixed(3));
  ok(/M10×1\.5 - 6H/.test(await page.textContent('.pc-tree') + await pc(() => [...window.partcraft.regen.threads.values()][0].callout)), 'the thread callout');
  await shot('mw217-1-nut');
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('[data-export-menu] summary'); await page.click('[data-cmd="export-stl"]'); })()]);
  const stl = path.join(out, 'mw217-nut.stl'); await dl.saveAs(stl);
  const buf = fs.readFileSync(stl), n = buf.readUInt32LE(80);
  let low = Infinity, mid = 0;
  // the STL is Z up or Y up; the axis is the one the 8.4 height is on
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], V = [];
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const v = [0, 1, 2].map((c) => buf.readFloatLE(84 + t * 50 + 12 + k * 12 + c * 4)); V.push(v); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[c]); hi[c] = Math.max(hi[c], v[c]); } }
  const axis = [0, 1, 2].find((c) => Math.abs(hi[c] - lo[c] - 8.4) < 1e-3), [u, w] = [0, 1, 2].filter((c) => c !== axis);
  for (const v of V) { const rr = Math.hypot(v[u] - (lo[u] + hi[u]) / 2, v[w] - (lo[w] + hi[w]) / 2); if (v[axis] > lo[axis] + 2 && v[axis] < hi[axis] - 2) { low = Math.min(low, rr); if (rr < 6) mid = Math.max(mid, rr); } }
  ok(n === r.tris && low < 4.35 && mid > 5.05, `STL: ${n} triangles, radii inside the bore from ${low.toFixed(3)} to ${mid.toFixed(3)} mm (the thread is in the mesh)`);
  const [d3] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('[data-export-menu] summary'); await page.click('[data-cmd="export-3mf"]'); })()]);
  const m3 = path.join(out, 'mw217-nut.3mf'); await d3.saveAs(m3);
  ok(fs.statSync(m3).size > 50000, '3MF: ' + fs.statSync(m3).size + ' bytes');

  r = await standard('iso4017', 'M10', { thread: true, length: 30 });
  ok(!r.bad.length && r.std?.length === 30 && Math.abs(r.st.bbox.min[1] + 30) < 1e-6 && r.st.bodies === 1, `screw M10 × 30: ${r.types.join()}, tip at ${r.st.bbox.min[1].toFixed(3)} ${r.bad}`);
  const gs = await grooves(-28, -2, 4.5);
  ok(gs.length >= 16 && Math.abs((gs.at(-1) - gs[0]) / (gs.length - 1) - 1.5) < 0.01, `${gs.length} threads along the shank at ${((gs.at(-1) - gs[0]) / (gs.length - 1)).toFixed(3)} mm`);
  const tipR = await pc(() => { const P = window.partcraft.regen.mesh.positions; let m = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] < -29.999) m = Math.max(m, Math.hypot(P[i], P[i + 2])); return m; });
  ok(Math.abs(tipR - 4.088) < 0.02, 'the tip is chamfered to the thread root less the clearance: radius ' + tipR.toFixed(3));
  await shot('mw217-2-screw');
  await page.evaluate(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw217-2b-screw-front');

  r = await standard('asme-hex-nut', '1/4', { thread: true });
  const gi = await grooves(1.2, 4.4, 2.9);
  const pitch = gi.length > 1 ? (gi.at(-1) - gi[0]) / (gi.length - 1) : 0;
  ok(!r.bad.length && Math.abs(25.4 / pitch - 20) < 0.1, `1/4-20 UNC nut: ${gi.length} threads counted, ${(25.4 / pitch).toFixed(2)} to the inch (pitch ${pitch.toFixed(4)} mm)`);
  await shot('mw217-3-inch');
  await page.click('.pc-tools [data-cmd="std-part"]');
  await page.locator('.pc-dialog button[data-key="discard"]').click({ timeout: 2000 }).catch(() => {});
  await page.waitForSelector('#pc-std-fam');
  await page.selectOption('#pc-std-fam', 'iso4032');
  ok(await page.isChecked('[data-std-thread]') && await page.inputValue('[data-std-clearance]') === '0.1' && /not a standard's/.test(await page.textContent('[data-std-thread-note]')), 'the choice is remembered; the note says the clearance is a starting value of ours');
  await page.selectOption('#pc-std-fam', 'iso7089');
  ok(!(await page.isVisible('[data-std-thread]')) && !(await page.isVisible('[data-std-clearance]')), 'a washer offers no thread');
  await dialogOk('cancel');
  r = await standard('iso4032', 'M10', { thread: false });
  ok(Math.abs(r.st.volume - plain.st.volume) < 1e-9 && r.types.join() === 'sketch,extrude' && r.configs, 'unticked again: the plain nut, the same volume');

  console.log('\n== Fasten with modeled threads');
  const A = await import(DEV + 'assembly.js');
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { plate, V: Vec } = await makeKit();
  const hole = { kind: 'simple', d: 11, through: true };
  const clamp = A.newAssembly('Clamp');
  A.insertPart(clamp, plate('Lower', 80, 80, 12, hole).part);
  A.insertPart(clamp, plate('Upper', 60, 60, 8, hole).part, { place: Vec.translation([0, 12, 0]) });
  const text = A.toJSON(clamp);
  const settled = () => pc(() => window.partcraft.asmBuilt());
  const clickAt = async (p) => { const [x, y] = await pc((q) => { const v = window.partcraft.view, T = window.partcraft.host.THREE; v.camera.updateMatrixWorld(); const r = v.canvas.getBoundingClientRect(); const s = new T.Vector3(q[0], q[1], q[2]).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, p); await page.mouse.click(x, y); };
  const fasten = async (clearance, name) => {
    await fresh();
    await pc(([t]) => window.partcraft.openText(t, 'Clamp.partcraft-asm.json'), [text]); await settled(); await page.waitForTimeout(300);
    await page.click('.pc-tools [data-cmd="asm-fasten"]');
    await clickAt([12, 20, 4]);
    await page.waitForSelector('[data-fasten-dialog]');
    await page.locator('[data-fasten-thread] input').check();
    await page.waitForSelector('[data-fasten-clearance]');
    if (clearance !== null) { await page.fill('[data-fasten-clearance]', String(clearance)); await page.press('[data-fasten-clearance]', 'Tab'); await page.waitForTimeout(300); }
    const items = await page.$$eval('[data-fasten-items] li', (l) => l.map((x) => x.textContent));
    await shot(name + '-dialog');
    await dialogOk('ok'); await settled(); await page.waitForTimeout(500);
    await page.click('.pc-tools [data-cmd="asm-check"]'); await page.waitForTimeout(1500);
    const words = (await h.statusText()).trim();
    const res = await pc(() => { const p = window.partcraft; const std = (id) => p.asm.parts[p.asm.instances.find((i) => i.id === id).part].part.stdPart; return { clashes: p.asm.instances.length, list: null, parts: Object.values(p.asm.parts).map((q) => [q.name, q.number, q.part.stdPart?.thread || '', q.part.stdPart?.clearance ?? null]) }; });
    await shot(name + '-placed');
    return { items, words, ...res };
  };
  let f = await fasten(null, 'mw217-4-fasten');
  ok(f.items.join(' | ') === 'ISO 7089 10 | ISO 4017 M10 × 36, modeled thread | ISO 7089 10 | ISO 4032 M10, modeled thread', 'the window lists: ' + f.items.join(' | '));
  ok(f.parts.some((q) => q[0] === 'ISO 4032 M10, modeled thread' && q[1] === 'ISO 4032 M10' && q[2] === 'modelled' && q[3] === 0.1), 'the part number stays the designation, the choice is on the part: ' + JSON.stringify(f.parts));
  ok(!/(screw|ISO 4017)[^;]*ISO 4032[^;]*(overlap|mm³)/i.test(f.words) && !/overlap|clash/i.test(f.words.replace(/no interference[^.]*/i, '')), 'Clash at 0.1: ' + f.words);
  f = await fasten(0, 'mw217-5-zero');
  console.log('  note Clash at clearance 0 on both: ' + f.words);

  await fresh();
  await pc(([t]) => window.partcraft.openText(t, 'Clamp.partcraft-asm.json'), [text]); await settled();
  ok((await pc(() => window.partcraft.asm.instances.length)) === 2, 'the plain assembly opens as before');

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await fresh();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the add-on is on');
  r = await standard('iso4032', 'M10', { thread: true });
  const ge = await grooves(2, 6.5, 4.6);
  ok(!r.bad.length && r.st.bodies === 1 && ge.length >= 2 && Math.abs(ge[1] - ge[0] - 1.5) < 0.02, `nut with Exact Solids on: exact body ${r.exact}, thread in the solid (pitch ${(ge[1] - ge[0]).toFixed(3)}) ${r.bad}`);
  r = await standard('iso4017', 'M10', { thread: true, length: 30 });
  ok(!r.bad.length && r.st.bodies === 1 && (await grooves(-28, -2, 4.5)).length >= 16, `screw with Exact Solids on: exact body ${r.exact}, thread in the solid ${r.bad}`);
  await shot('mw217-6-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete (p.on || {})['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  const problems = h.problems.filter((x) => !/status of 429/.test(x));   // the site's rate limit on /api/ after many reloads
  ok(problems.length === 0, 'no console errors' + (h.problems.length > problems.length ? ' (besides the site\'s own rate limit, 429)' : '') + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
