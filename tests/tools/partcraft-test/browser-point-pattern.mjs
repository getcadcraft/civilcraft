#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-point-pattern.mjs — MW.540 lane 1 on the page (https://getcadcraft.com/lab/partcraft): a Point pattern of a block on five
 * sketch points. Built, a point moved, Also circle centers, copy 3 skipped by a click in the view, save and open again; on the mesh
 * kernel and with Exact Solids on.   node tools/partcraft-test/browser-point-pattern.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const BLOCK = 10 * 5 * 4, near = (a, b, r = 1e-4) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const read = (id) => pc((id) => {
  const w = window.partcraft, r = w.regen, f = w.part.features.find((x) => x.id === id);
  return { vol: r.stats?.volume ?? null, bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message), skip: f && f.skip ? [...f.skip] : null,
    faces: (r.faces || []).map((x) => x.name),
    engine: r.krn ? r.krn.engine + '/' + r.krn.method : 'mesh', status: document.querySelector('[data-status]')?.textContent || '',
    note: document.querySelector('[data-pointpattern-count]')?.textContent ?? null,
    ticks: [...document.querySelectorAll('[data-skip-copy]')].map((l) => [+l.dataset.skipCopy, l.querySelector('input').checked]) };
}, id);
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);

async function suite(label, P, S) {
  const front = { kind: 'base', name: 'front' }, part = P.newPart('PointPattern');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 5]);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4 });
  const ps = S.newSketch(); const ids = [[0, 0], [15, 0], [30, 0], [45, 0], [60, 0]].map(([x, y]) => S.addPoint(ps, x, y));
  const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: ps });
  const p = P.addFeature(part, 'pointpattern', { seeds: [e.id], sketch: s2.id });
  await pc(([t]) => window.partcraft.openText(t, 'MW540.partcraft.json'), [P.toJSON(part)]); await built();
  let r = await read(p.id);
  ok(r.bad.length === 0 && near(r.vol, 5 * BLOCK), `[${label}] five blocks at five points (${r.engine}): volume ${r.vol} want ${5 * BLOCK}; ${r.bad.join()}`);
  await page.click(`.pc-tree [data-id="${p.id}"]`); await page.waitForTimeout(100);
  r = await read(p.id);
  ok(/5 places/.test(r.note || '') && r.ticks.length === 4, `[${label}] the panel says "${r.note}" and has 4 copy ticks`);
  ok(await page.getByText('Also circle centers').count() >= 1, `[${label}] Also circle centers is in the panel`);
  await shot(`pointpattern-${label}-1`);
  // click copy 3 in the view
  await page.click(`[data-skip-pick="${p.id}"]`);
  const cands = await pc((id) => window.partcraft.regen.faces.filter((f) => new RegExp('@' + id + '#3\\b').test(f.name)).map((f) => f.at), p.id);
  let clicked = false;
  for (const at of cands) { const [x, y] = await proj(at); await page.mouse.click(x, y); await page.waitForTimeout(150); await built(); r = await read(p.id); if (r.skip && r.skip.includes(3)) { clicked = true; break; } }
  ok(clicked && near(r.vol, 4 * BLOCK) && r.ticks.filter(([, c]) => c).map(([n]) => n).join() === '3', `[${label}] click on copy 3: four blocks (${r.vol}), skip ${JSON.stringify(r.skip)}, list shows ${r.ticks.filter(([, c]) => c).map(([n]) => n)}`);
  await shot(`pointpattern-${label}-2-skipped`);
  await page.click(`[data-skip-pick="${p.id}"]`);
  // save and open again
  const j = JSON.parse(P.toJSON(JSON.parse(await pc(() => JSON.stringify(window.partcraft.part)))));
  ok(j.version === 55 && j.features.find((f) => f.type === 'pointpattern')?.skip?.join() === '3', `[${label}] saved: file version ${j.version}, skip kept`);
  await pc(([t]) => window.partcraft.openText(t, 'again.partcraft.json'), [JSON.stringify(j)]); await built();
  r = await read(p.id);
  ok(r.bad.length === 0 && near(r.vol, 4 * BLOCK) && r.skip?.join() === '3', `[${label}] opened again: four blocks (${r.vol}), skip ${JSON.stringify(r.skip)}`);
}
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'), S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  await suite('mesh', P, S);
  ok(h.problems.length === 0, 'no console errors on the mesh kernel' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await suite('exact', P, S);
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
