#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-rim-round.mjs — MW.773 on https://getcadcraft.com/lab/partcraft (the mesh kernel, Exact Solids off), by real clicks:
 * a chamfer on a hole rim, fillets on a boss top and foot, a face click that takes the rim with the four edges, the hole
 * changed to 14, and a 6 mm round refused on a 4 mm plate.
 *   tools/gpu-remote/run.sh --session mw773 --lab -- tools/partcraft-test/browser-rim-round.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, tool, shot } = h;
const PI = Math.PI;
const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'), S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const chamferVol = (R, a, ur) => PI * a * a * (R + ur * a / 3);
const filletVol = (R, s, ur) => 2 * PI * (R + ur * s * (10 - 3 * PI) / (3 * (4 - PI))) * s * s * (1 - PI / 4);
const faceted = (a, b) => Math.abs(a - b) <= Math.max(0.006 * Math.abs(b), 0.02);
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const openPart = async (part) => {
  await pc((t) => window.partcraft.openText(t, 'Rim.partcraft.json'), P.toJSON(part));
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await settle();
  await pc(() => { document.querySelector('dialog[data-autosave-dialog]')?.close(); window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(600);
};
const block = (w, h0) => {
  const part = P.newPart('Rim'), sk = S.newSketch();
  S.addRect(sk, [-w / 2, -w / 2], [w / 2, w / 2]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: h0 });
  return { part, ex };
};
const circleOn = (b, r) => { const sk = S.newSketch(), id = S.addPoint(sk, 0, 0); S.addCircle(sk, id, r); return P.addFeature(b.part, 'sketch', { plane: { kind: 'face', feature: b.ex.id, face: 'end' }, sketch: sk }); };
const drilled = (h0) => {
  const b = block(40, h0), sk = S.newSketch();
  S.addPoint(sk, 0, 0);
  const s = P.addFeature(b.part, 'sketch', { plane: { kind: 'face', feature: b.ex.id, face: 'end' }, sketch: sk });
  b.hole = P.addFeature(b.part, 'hole', { sketch: s.id, kind: 'simple', d: 10, through: true });
  return b;
};
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
/** Clicks the circle of radius r at height y where it faces the eye (several spots are tried until the pick is that edge). */
const clickRim = async (r, y) => {
  for (const a of [45, 20, 70, 0, 90, 135, -45, 180, 225, 270]) {
    const [x, sy] = await proj([r * Math.cos(a * PI / 180), y, r * Math.sin(a * PI / 180)]);
    await page.mouse.click(x, sy); await page.waitForTimeout(80);
    const got = await pc(([r, y]) => { const p = window.partcraft.pick; return p?.kind === 'edge' && p.info.type === 'circle' && Math.abs(p.info.circ.r - r) < 1e-3 && Math.abs(p.info.circ.c[1] - y) < 1e-4; }, [r, y]);
    if (got) return true;
  }
  return false;
};
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { id: f.id, type: f.type, n: f.edges?.length, status: r.status, message: r.message || '', faces: window.partcraft.regen.faces.filter((x) => x.name?.startsWith(f.id + '.')).map((x) => x.type) }; });
const setSize = async (key, v) => { const i = page.locator(`.pc-right [data-param-key$=".${key}"]`); await i.fill(String(v)); await i.press('Enter'); await settle(); };

try {
  console.log('\n== 1. chamfer 1 mm on the top rim of a 10 mm hole');
  const d = drilled(10);
  await openPart(d.part);
  ok((await pc(() => window.partcraft.exact.state)) === 'off', 'Exact Solids is off');
  let v0 = await volume();
  ok(await clickRim(5, 10), 'a click on the rim picks the whole circle');
  await tool('chamfer'); await settle();
  await setSize('d', 1);
  let f = await last(), removed = v0 - await volume();
  ok(f.type === 'chamfer' && f.status === 'ok' && faceted(removed, chamferVol(5, 1, 1)), `removed ${removed.toFixed(3)} mm3 (closed form ${chamferVol(5, 1, 1).toFixed(3)}) ${f.message}`);
  ok(f.faces.join() === 'cone', `the new face is one cone (${f.faces})`);
  await shot('rim-1-chamfer');
  const chamferId = f.id;

  console.log('\n== 4a. the hole changed to 14: the chamfer follows');
  await page.click(`.pc-tree [data-id="${d.hole.id}"]`); await settle();
  await setSize('d', 14);
  const whole = 40 * 40 * 10;
  const holeVol = await pc(() => { const fs = window.partcraft.regen; return fs.stats.volume; });
  f = await last();
  const n = await pc(() => Math.max(8, window.partcraft.part.resolution || 64));
  const plain = whole - n / 2 * Math.sin(2 * PI / n) * 49 * 10;
  ok(f.id === chamferId && f.status === 'ok' && faceted(plain - holeVol, chamferVol(7, 1, 1)), `hole 14: status ${f.status}, removed ${(plain - holeVol).toFixed(3)} mm3 (${chamferVol(7, 1, 1).toFixed(3)}) ${f.message}`);
  await shot('rim-4-hole14');

  console.log('\n== 2. fillet 2 mm on a boss top and on its foot');
  const b = block(40, 6);
  const bs = circleOn(b, 8);
  P.addFeature(b.part, 'extrude', { sketch: bs.id, depth: 10 });
  await openPart(b.part);
  v0 = await volume();
  ok(await clickRim(8, 16), 'the boss top rim picked by a click');
  await tool('fillet'); await settle();
  await setSize('r', 2);
  f = await last();
  let v1 = await volume();
  ok(f.status === 'ok' && f.faces.join() === 'torus' && faceted(v0 - v1, filletVol(8, 2, -1)), `top: volume down ${(v0 - v1).toFixed(3)} mm3 (${filletVol(8, 2, -1).toFixed(3)}), face ${f.faces} ${f.message}`);
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(600);
  ok(await clickRim(8, 6), 'the boss foot rim picked by a click');
  await tool('fillet'); await settle();
  await setSize('r', 2);
  f = await last();
  const v2 = await volume();
  ok(f.status === 'ok' && f.faces.join() === 'torus' && faceted(v2 - v1, filletVol(8, 2, 1)), `foot: volume up ${(v2 - v1).toFixed(3)} mm3 (${filletVol(8, 2, 1).toFixed(3)}) ${f.message}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await shot('rim-2-boss');

  console.log('\n== 3. a click on the top face takes the rim with the four edges');
  const d3 = drilled(10);
  await openPart(d3.part);
  await tool('fillet');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  const [tx, ty] = await proj([13, 10, 13]);
  await page.keyboard.down('Alt'); await page.mouse.click(tx, ty); await page.keyboard.up('Alt'); await settle();
  f = await last();
  const said = (await h.statusText()).trim();
  ok(f.n === 5 && !/Left out/.test(said), `Alt+click the top face: ${f.n} edges. "${said}"`);
  await page.keyboard.press('Escape'); await settle();
  await setSize('r', 1).catch(async () => { await page.click(`.pc-tree [data-id="${f.id}"]`); await setSize('r', 1); });
  f = await last();
  ok(f.status === 'ok', `the fillet of all five builds (${f.status}) ${f.message}`);
  await shot('rim-3-face');

  console.log('\n== 4b. a 6 mm round on a 10 mm hole of a 4 mm plate is refused');
  const d4 = drilled(4);
  await openPart(d4.part);
  v0 = await volume();
  ok(await clickRim(5, 4), 'the rim picked');
  await tool('fillet'); await settle();
  await setSize('r', 6);
  f = await last();
  ok(f.status === 'error' && /wall is only 4 mm high/.test(f.message) && faceted(await volume(), v0), `refused: "${f.message}" (status line: "${(await h.statusText()).trim()}")`);
  await shot('rim-4-refused');

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
