#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-select-parallel.mjs — Select parallel edges on the page (0.14 MW.120), with real clicks in the 3D view and in the
 * Edit group's More menu: a box (3 added, Fillet takes the four), Shift+click drops one and Esc clears, a hole's round edge
 * refused, a wedge's sloped edge, two separate blocks; no console errors.
 *   PC_EXACT=0 node tools/partcraft-test/browser-select-parallel.mjs [--state <file>] [--out <dir>]   (the mesh kernel)
 *   node tools/partcraft-test/browser-select-parallel.mjs …                                           (the exact kernel's override)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out });
const { page, ok, pc, built, shot } = h;
const kernel = process.env.PC_EXACT === '0' ? 'mesh' : 'exact';

const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
const part = (name, plane, depth, draw) => {
  const p = P.newPart(name), sk = S.newSketch();
  draw(sk);
  const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk });
  P.addFeature(p, 'extrude', { sketch: s.id, depth });
  return p;
};
const openPart = async (p) => {
  await page.keyboard.press('Escape');
  await pc((t) => window.partcraft.openText(t, 'Parallel.partcraft.json'), JSON.stringify(p));
  await built();
  await pc(() => { window.partcraft.view.setView?.('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(700);
};
const edges = () => pc(() => window.partcraft.regen.edges.map((e, i) => ({ i, type: e.type, a: e.a, b: e.b, len: Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]) })));
const picked = () => pc(() => window.partcraft.multi.map((m) => m.edge));
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
/** Click edge i in the view (a few places along it, until the click lands on it). */
async function clickEdge(i, { shift = false, want = (id) => id === i } = {}) {
  const e = (await edges())[i];
  const closed = e.len < 1e-6;
  for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) {
    let p = e.a.map((v, k) => v + (e.b[k] - v) * f);
    if (closed) p = await pc(([i, f]) => { const c = window.partcraft.regen.edges[i].circ; const u = Math.abs(c.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const x = [c.n[1] * u[2] - c.n[2] * u[1], c.n[2] * u[0] - c.n[0] * u[2], c.n[0] * u[1] - c.n[1] * u[0]]; const l = Math.hypot(...x), X = x.map((v) => v / l); const Y = [c.n[1] * X[2] - c.n[2] * X[1], c.n[2] * X[0] - c.n[0] * X[2], c.n[0] * X[1] - c.n[1] * X[0]]; const a = f * 2 * Math.PI; return c.c.map((v, k) => v + c.r * (Math.cos(a) * X[k] + Math.sin(a) * Y[k])); }, [i, f]);
    const at = await proj(p);
    const before = JSON.stringify(await picked());
    await page.mouse.move(at[0], at[1]); await page.waitForTimeout(150);
    const hit = await pc(([x, y]) => window.partcraft.view.pickAt?.(x, y)?.edge ?? null, at);
    if (hit !== null && !want(hit)) continue;
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.click(at[0], at[1]); await page.waitForTimeout(250);
    if (shift) await page.keyboard.up('Shift');
    if (shift ? JSON.stringify(await picked()) !== before : want(await pc(() => window.partcraft.pick?.edge))) return true;
    if (!shift) await page.keyboard.press('Escape');
  }
  return false;
}
/** The first of these edges that a click can reach (some are behind the part). */
const clickOne = async (list) => { for (const i of list) if (await clickEdge(i)) return i; return null; };
const button = '.pc-tools [data-cmd="select-parallel"]';
const buttonState = () => pc((s) => { const b = document.querySelector(s); return { disabled: b.disabled, title: b.title, text: b.textContent.trim() }; }, button);
const runCommand = async () => {
  await page.click('.pc-tools [data-edit-menu] > summary');
  await page.click(button);
  await page.waitForTimeout(250);
};
const status = async () => (await h.statusText()).trim();

try {
  console.log(`\n== Select parallel edges (0.14 MW.120), ${kernel} kernel`);
  ok((await pc(() => window.partcraft.useExact)) === (kernel === 'exact'), `the ${kernel} kernel is the one running`);

  // 1. the box
  await openPart(part('Box', 'top', 20, (sk) => S.addRect(sk, [0, 0], [40, 30])));
  let st = await buttonState();
  ok(st.disabled && st.title === 'Pick a straight edge first.' && st.text === 'Select parallel edges', `with nothing picked the menu item is off and says why: "${st.title}"`);
  const upright = (await edges()).filter((e) => Math.abs(e.len - 20) < 1e-6).map((e) => e.i);
  ok(upright.length === 4, 'the box has four 20 mm upright edges');
  const seed = await clickOne(upright);
  ok(seed !== null, 'one upright edge picked by clicking it in the view');
  st = await buttonState();
  ok(!st.disabled && st.title === '', 'with an edge picked the menu item is on');
  await runCommand();
  const m1 = await picked();
  ok(m1.length === 4 && JSON.stringify([...m1].sort()) === JSON.stringify([...upright].sort()), `the four upright edges are picked: ${JSON.stringify(m1)}`);
  ok(/^3 parallel edges added\./.test(await status()), 'status: ' + await status());
  await shot(`sp-1-box-${kernel}`);
  await runCommand();
  ok((await picked()).length === 4 && await status() === 'Every parallel edge is already picked.', 'run again: nothing doubles; status: ' + await status());

  // 5. Shift+click drops one, Esc clears
  let dropped = false;
  for (const i of upright) if ((dropped = await clickEdge(i, { shift: true }))) break;
  ok(dropped && (await picked()).length === 3, `Shift+click on a marked edge drops it: ${(await picked()).length} left`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok((await picked()).length === 0 && (await buttonState()).disabled, 'Esc clears all picks and the menu item goes off');

  // 2. Fillet takes the four
  ok(await clickOne(upright) !== null, 'picked an upright edge again');
  await runCommand();
  const before = await pc(() => window.partcraft.part.features.length);
  await page.getByRole('button', { name: 'Fillet', exact: true }).last().click();
  await built(); await page.waitForTimeout(500);
  const f = await pc(() => { const p = window.partcraft, f = p.part.features.at(-1); return { n: p.part.features.length, type: f.type, edges: f.edges?.length, status: p.regen.results.get(f.id)?.status, message: p.regen.results.get(f.id)?.message }; });
  ok(f.n === before + 1 && f.type === 'fillet' && f.edges === 4 && f.status === 'ok', `Fillet takes the four edges and builds: ${JSON.stringify(f)}`);
  await shot(`sp-2-fillet-${kernel}`);

  // 3. the round edge of a hole
  await openPart(part('Holed', 'top', 20, (sk) => { S.addRect(sk, [0, 0], [40, 30]); S.addCircle(sk, [20, 15], 6); }));
  const rounds = (await edges()).filter((e) => e.type === 'circle').map((e) => e.i);
  const round = await clickOne(rounds);
  ok(round !== null, 'the round edge of the hole picked');
  const featuresBefore = await pc(() => JSON.stringify(window.partcraft.part));
  await runCommand();
  ok(await status() === 'Pick a straight edge first.', 'refused in words: ' + await status());
  ok((await picked()).length === 0 && (await pc(() => window.partcraft.pick?.edge)) === round && (await pc(() => JSON.stringify(window.partcraft.part))) === featuresBefore, 'nothing changes: the same one edge picked, the part untouched');
  await shot(`sp-3-hole-${kernel}`);

  // 4. a wedge
  await openPart(part('Wedge', 'front', 30, (sk) => { const p = [[0, 0], [40, 0], [40, 10], [0, 30]].map(([x, y]) => S.addPoint(sk, x, y)); p.forEach((id, i) => S.addLine(sk, id, p[(i + 1) % 4])); }));
  const slopeLen = Math.hypot(40, 20);
  const sloped = (await edges()).filter((e) => Math.abs(e.len - slopeLen) < 1e-6).map((e) => e.i);
  ok(sloped.length === 2 && await clickOne(sloped) !== null, 'a sloped edge of the wedge picked');
  await runCommand();
  const m4 = await picked();
  ok(JSON.stringify([...m4].sort()) === JSON.stringify([...sloped].sort()) && /^1 parallel edge added\./.test(await status()), `only the other sloped edge is added: ${JSON.stringify(m4)}; ${await status()}`);
  await shot(`sp-4-wedge-${kernel}`);

  // two separate blocks: the other block's edges stay out
  await openPart(part('Two', 'top', 20, (sk) => { S.addRect(sk, [0, 0], [40, 30]); S.addRect(sk, [60, 0], [100, 30]); }));
  const left = (await edges()).filter((e) => Math.abs(e.len - 20) < 1e-6 && e.a[0] <= 40.001).map((e) => e.i);
  ok(left.length === 4 && await clickOne(left) !== null, 'two separate blocks: an upright edge of the first picked');
  await runCommand();
  ok(JSON.stringify([...(await picked())].sort()) === JSON.stringify([...left].sort()), `only that block's four edges: ${JSON.stringify(await picked())}`);

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
