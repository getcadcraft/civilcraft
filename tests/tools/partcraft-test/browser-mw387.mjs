#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw387.mjs — 0.14 MW.387 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Solid from outlines: a circle on Top and a triangle on Front (sketches added to the part), Features > More > Solid from outlines
 * with them selected: the cone-like wedge appears; a rectangle on Right as the third outline trims it; the circle's diameter changes
 * and the body follows; Undo / Redo as one step; two sketches on parallel planes are refused in words that name them.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw387.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw387/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const st = () => page.evaluate(() => { const p = window.partcraft; return { vol: p.regen.stats?.volume ?? 0, bbox: p.regen.stats?.bbox, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.message), n: p.part.features.length }; });
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 128, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
// draw a sketch on a base plane the way the app stores it (the Sketch tool writes the same data)
const addSketch = (plane, kind, a, b) => pc(async ([plane, kind, a, b]) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const sk = S.newSketch();
  if (kind === 'circle') S.addCircle(sk, [0, 0], a);
  else if (kind === 'tri') { S.addLine(sk, [-a, 0], [a, 0]); S.addLine(sk, [a, 0], [0, b]); S.addLine(sk, [0, b], [-a, 0]); }
  else if (kind === 'rect') S.addRect(sk, a, b);
  let f; window.partcraft.host.commit('Sketch', () => { f = P.addFeature(window.partcraft.part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk }); });
  return f.id;
}, [plane, kind, a, b]);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const selectSketch = async (id) => { await page.click(`[data-tree] [data-id="${id}"]`); await page.waitForTimeout(150); };   // a real click on the history row
const menu = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${cmd}"]`); await settle(); };
const props = () => page.textContent('[data-props]');
const status = () => h.statusText();
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); };

try {
  console.log('\n== MW.387 Solid from outlines');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Solid from outlines'), 'the Features menu lists Solid from outlines: ' + items.join(' / '));
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. circle on Top, triangle on Front
  const r = await addSketch('right', 'rect', [-4, 0], [4, 8]);   // drawn first: an outline must come before the feature in the history
  const c = await addSketch('top', 'circle', 10), t = await addSketch('front', 'tri', 10, 15);
  await pc(() => { window.partcraft.host.sel = null; });   // nothing selected: the newest two sketches (circle, triangle) are taken
  await settle();
  await menu('outlines');
  const O = await pc(() => window.partcraft.part.features.at(-1).id);
  let f = await feat(O), s = await st();
  ok(f.type === 'outlines' && f.sketches.length === 2 && f.sketches.includes(c) && f.sketches.includes(t), 'Solid from outlines takes the two sketches: ' + JSON.stringify(f.sketches));
  const v1 = s.vol;
  ok(!s.bad.length && v1 > 2650 && v1 < 2780, `the cone-like wedge: volume ${v1.toFixed(1)} (closed form 2712.4)` + (s.bad.length ? ' ' + s.bad.join() : ''));
  ok(Math.abs(s.bbox.max[0] - s.bbox.min[0] - 20) < 0.3 && Math.abs(s.bbox.max[1] - s.bbox.min[1] - 15) < 0.3, 'round from above (20 wide), 15 tall: ' + JSON.stringify(s.bbox));
  await iso(); await shot('mw387-1-wedge');
  let pr = await props();
  ok(/Outline 1/.test(pr) && /Outline 2/.test(pr) && /Outline 3/.test(pr) && /2 outlines make a solid of/.test(pr), 'Properties show the three outline pickers and the volume line');

  // 2. a rectangle on Right as the third outline
  await page.selectOption('[data-props] select >> nth=2', r); await settle();
  s = await st(); f = await feat(O);
  ok(f.sketches.length === 3 && !s.bad.length && s.vol < v1 * 0.7 && s.vol > 0, `the third outline trims the body: ${s.vol.toFixed(1)} < ${v1.toFixed(1)}`);
  await shot('mw387-2-trimmed');
  await page.selectOption('[data-props] select >> nth=2', ''); await settle();
  s = await st();
  ok(Math.abs(s.vol - v1) < 0.5, 'taking the third outline off gives the wedge back: ' + s.vol.toFixed(1));

  // 3. the circle's diameter changes, the body follows; undo and redo are one step
  const n0 = (await st()).n;
  await pc((id) => { window.partcraft.host.commit('Diameter', () => { window.partcraft.part.features.find((x) => x.id === id).sketch.entities.find((e) => e.type === 'circle').r = 6; }); }, c);
  await settle(); s = await st();
  ok(s.vol < v1 * 0.6 && s.vol > 0, `a smaller circle, a smaller body: ${s.vol.toFixed(1)}`);
  const vSmall = s.vol;
  await pc(() => document.querySelector('.pc-tools [data-cmd="undo"]').click()); await settle(); s = await st();
  ok(Math.abs(s.vol - v1) < 0.5, 'Undo is one step back: ' + s.vol.toFixed(1));
  await pc(() => document.querySelector('.pc-tools [data-cmd="redo"]').click()); await settle(); s = await st();
  ok(Math.abs(s.vol - vSmall) < 0.5 && s.n === n0, 'Redo is one step forward: ' + s.vol.toFixed(1));

  // 4. two sketches on parallel planes: refused with their names
  const t2 = await addSketch('top', 'rect', [-5, -5], [5, 5]);
  await settle(); await selectSketch(c);
  await menu('outlines');
  const O2 = await pc(() => window.partcraft.part.features.at(-1).id);
  const res = await pc((id) => { const r = window.partcraft.regen.results.get(id); return { status: r?.status, message: r?.message }; }, O2);
  const nm = await pc((ids) => ids.map((id) => window.partcraft.part.features.find((x) => x.id === id).name), [c, t2]);
  ok(res.status === 'error' && res.message.includes(nm[0]) && res.message.includes(nm[1]) && /parallel/.test(res.message), 'parallel planes refused, naming both: ' + res.message);
  pr = await props();
  ok(pr.includes(nm[0]) && /parallel/.test(pr), 'the Properties panel says it too');
  await shot('mw387-4-refused');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
