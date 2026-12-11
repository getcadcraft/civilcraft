#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw355.mjs — 0.14 MW.355 on /lab/partcraft: Draft of a boss wall (cylinder → cone) on the default kernel, the angle arrow in the view
 * (drag, Done keeps it, selecting the feature again brings it back), Tangent chain on a rounded pocket, then the same boss with Exact Solids on.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw355.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const args = cliArgs();
const h = await startHarness({ ...args, exact: false });
const { page, ok, pc, built, shot } = h;
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const tn = (d) => Math.tan(d * Math.PI / 180);
const base = { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 0] }, p20 = { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 20] };
const sk = (f) => { const s = S.newSketch(); f(s); return s; };
function plate(part) {
  const s1 = P.addFeature(part, 'sketch', { plane: base, sketch: sk((s) => S.addRect(s, [-50, -50], [50, 50])) });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
}
function bossPart(angle) {
  const part = P.newPart('Boss'); plate(part);
  const s2 = P.addFeature(part, 'sketch', { plane: p20, sketch: sk((s) => S.addCircle(s, [0, 0], 15)) });
  P.addFeature(part, 'extrude', { sketch: s2.id, depth: 40 });
  const dr = P.addFeature(part, 'draft', { faces: [{ name: 'f4.side:c2', at: [15, 0, 40] }], neutral: p20, angle });
  return { part, dr };
}
function pocketPart(chain) {
  const part = P.newPart('Pocket'); plate(part);
  const k = S.newSketch();
  [[[-15, -20], [15, -20]], [[20, -15], [20, 15]], [[15, 20], [-15, 20]], [[-20, 15], [-20, -15]]].forEach(([a, b]) => S.addLine(k, a, b));
  S.addArc(k, [15, -15], [15, -20], [20, -15]); S.addArc(k, [15, 15], [20, 15], [15, 20]); S.addArc(k, [-15, 15], [-15, 20], [-20, 15]); S.addArc(k, [-15, -15], [-20, -15], [-15, -20]);
  const s2 = P.addFeature(part, 'sketch', { plane: p20, sketch: k });
  P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10 });
  const dr = P.addFeature(part, 'draft', { faces: [{ name: 'f4.side:l3', at: [0, -20, 15] }], neutral: p20, angle: 3, ...(chain ? { chain: true } : {}) });
  return { part, dr };
}
const load = async (part) => { await pc((t) => window.partcraft.openText(t, 'MW355.partcraft.json'), P.toJSON(part)); await built(); };
const read = () => pc(() => {
  const r = window.partcraft.regen, m = r.mesh;
  const e = new Map(); let closed = true;
  for (let i = 0; i < m.indices.length; i += 3) for (let k = 0; k < 3; k++) { const key = m.indices[i + k] + ':' + m.indices[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } }
  let ring = 0; const z = r.stats.bbox.max[2], p = m.positions;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - z) < 1e-3) ring = Math.max(ring, Math.hypot(p[i], p[i + 1]));
  return { vol: r.stats.volume, closed, ring, zmax: z, bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message), fell: r.krn?.fallback ? true : false, kernel: document.querySelector('[data-kernel-chip], .pc-kernel-chip')?.textContent?.trim() ?? null };
});
const frust = (hh, a, b) => Math.PI * hh / 3 * (a * a + a * b + b * b);
try {
  console.log('\n== 1. Boss wall, 5°, about the plate top (default kernel)');
  const { part, dr } = bossPart(5);
  await load(part);
  let r = await read();
  const want = 200000 + frust(40, 15, 15 - 40 * tn(5));
  ok(!r.bad.length, 'builds without a problem ' + r.bad);
  ok(Math.abs(r.vol - want) / want < 3e-3, `volume ${r.vol.toFixed(1)} ≈ ${want.toFixed(1)}`);
  ok(Math.abs(2 * r.ring - 23.0) < 0.08, `top diameter ${(2 * r.ring).toFixed(3)} = 23.00`);
  ok(r.closed, 'closed solid');
  await shot('mw355-1-boss');
  console.log('\n== 2. −5° is wider at the top');
  dr.angle = -5; await load(part); r = await read();
  ok(Math.abs(2 * r.ring - 37.0) < 0.08 && !r.bad.length, `−5°: top diameter ${(2 * r.ring).toFixed(3)} = 37.00`);
  console.log('\n== 4. The angle arrow');
  dr.angle = 5; await load(part);
  await page.click(`.pc-tree [data-id="${dr.id}"]`);
  await page.waitForSelector('[data-handle-box]:not([hidden])', { timeout: 8000 });
  const box0 = await page.inputValue('[data-handle-box]');
  ok(/5/.test(box0), 'the number beside the arrow reads ' + box0);
  const pos = await pc(() => { const hd = window.partcraft.handles; const k = hd.size(), a = hd.anchor.clone(), d = new a.constructor(...hd.h.dir); a.addScaledVector(d, -k * 1.0); const q = a.project(hd.view.camera), r = hd.view.canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height, dir: hd.h.dir }; });
  await page.mouse.move(pos.x, pos.y); await page.mouse.down(); await page.mouse.move(pos.x + 25, pos.y - 25, { steps: 5 }); await page.mouse.move(pos.x + 60, pos.y - 60, { steps: 5 });
  const mid = await pc(() => ({ box: document.querySelector('[data-handle-box]').value, angle: window.partcraft.part.features.find((f) => f.type === 'draft').angle }));
  await page.mouse.up();
  await built();
  const end = await pc(() => ({ box: document.querySelector('[data-handle-box]').value, angle: window.partcraft.part.features.find((f) => f.type === 'draft').angle }));
  ok(mid.angle !== 5 && Math.abs(mid.angle * 2 - Math.round(mid.angle * 2)) < 1e-9, `dragging changes the angle in 0.5° steps: 5 → ${mid.angle}; the number reads ${mid.box}`);
  ok(end.angle === mid.angle, 'the dragged value is kept on release: ' + end.angle);
  r = await read();
  const w2 = 200000 + frust(40, 15, 15 - 40 * tn(end.angle));
  ok(!r.bad.length && Math.abs(r.vol - w2) / w2 < 4e-3, `the part follows: ${r.vol.toFixed(1)} ≈ ${w2.toFixed(1)}`);
  await shot('mw355-4-handle');
  await page.click('.pc-tree [data-id="f1"]').catch(() => {});
  await page.click(`.pc-tree [data-id="${dr.id}"]`);
  await page.waitForSelector('[data-handle-box]:not([hidden])', { timeout: 8000 });
  ok(true, 'selecting the Draft again brings the arrow back');
  console.log('\n== 3. Tangent chain on a rounded pocket');
  const pk = pocketPart(true);
  await load(pk.part); r = await read();
  const Ar = (u) => (40 - 2 * u * tn(3)) ** 2 - (4 - Math.PI) * (5 - u * tn(3)) ** 2, wp = 200000 - 10 / 6 * (Ar(0) + 4 * Ar(5) + Ar(10));
  ok(!r.bad.length && r.closed && Math.abs(r.vol - wp) / wp < 4e-3, `all four walls and corners lean: volume ${r.vol.toFixed(1)} ≈ ${wp.toFixed(1)}, closed ${r.closed}`);
  await page.click(`.pc-tree [data-id="${pk.dr.id}"]`);
  ok(await page.isVisible('[data-draft-chain-note]'), 'the Tangent chain tick is on in the panel and says what it does');
  await shot('mw355-3-pocket');
  console.log('\n== 5. Exact Solids on: the same boss still builds');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  const b2 = bossPart(5); await load(b2.part); r = await read();
  ok(!r.bad.length && Math.abs(r.vol - want) / want < 3e-3, `boss with Exact Solids on: ${r.vol.toFixed(1)}, fell back to the mesh kernel: ${r.fell}`);
  await page.click(`.pc-tree [data-id="${b2.dr.id}"]`);
  await page.waitForSelector('[data-handle-box]:not([hidden])', { timeout: 8000 });
  ok(true, 'the angle arrow is there with Exact Solids on');
  const p2 = pocketPart(true); await load(p2.part); r = await read();
  ok(!r.bad.length && r.closed, 'the Tangent chain pocket builds with Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); if (p.on) delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  const other = h.problems.filter((x) => !/status of 429/.test(x));
  ok(!other.length, 'no page errors ' + other.slice(0, 4).join(' | '));
} catch (e) { await h.failed(e); }
await h.finish();
