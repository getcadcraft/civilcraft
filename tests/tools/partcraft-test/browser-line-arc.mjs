#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-line-arc.mjs — a tangent arc from inside the Line tool (0.14 MW.465), by real mouse presses, drags and keys in headless
 * Chromium at /lab/partcraft: press on the chain's last point and drag (both sides), G for an arc by click, the tangent relation
 * (and it holding while the line is dragged), undo as one step that leaves the chain open, Esc during the drag.
 *   node tools/partcraft-test/browser-line-arc.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, tool, near } = h;
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(40); };
  const dragSk = async (p, q, { release = true } = {}) => {
    const [x, y] = await sk2page(p), [x2, y2] = await sk2page(q);
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(x + (x2 - x) * i / 8, y + (y2 - y) * i / 8); await page.waitForTimeout(15); }
    if (release) { await page.mouse.up(); await page.waitForTimeout(60); }
  };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch)));
  const status = () => page.textContent('[data-status]');
  const info = async () => {
    const sk = await sketch(), g = (id) => sk.entities.find((e) => e.id === id), xy = (id) => { const p = g(id); return [p.x, p.y]; };
    const arcs = sk.entities.filter((e) => e.type === 'arc').map((a) => ({ id: a.id, c: xy(a.c), s: xy(a.s), e: xy(a.e) }));
    const lines = sk.entities.filter((e) => e.type === 'line').map((l) => ({ id: l.id, a: xy(l.p1), b: xy(l.p2) }));
    return { sk, arcs, lines, tangents: sk.constraints.filter((c) => c.type === 'tangent') };
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const fresh = async (a0 = [0, 0]) => {
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    await page.click('[data-plane="front"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 10, s: 3 }));
    await pc(() => window.partcraft.editor.setTool('line'));
    await clickSk(a0); await clickSk([40, 0]);   // one segment
  };
  const edTool = () => pc(() => window.partcraft.editor.tool);

  console.log('\n== line tool arc: press and drag from the last point');
  await fresh();
  ok(/G/.test(await status()) && /last point/i.test(await status()), 'the prompt names the gesture and the key: ' + (await status()));
  await dragSk([40, 0], [60, 20]);
  let r = await info();
  ok(r.lines.length === 1 && r.arcs.length === 1, 'one line and one arc');
  const a1 = r.arcs[0];
  ok(a1 && (dist(a1.s, [40, 0]) < 1e-6 || dist(a1.e, [40, 0]) < 1e-6) && (dist(a1.s, [60, 20]) < 1.5 || dist(a1.e, [60, 20]) < 1.5), 'the arc runs from the line end to the pointer');
  ok(r.tangents.length === 1, 'a Tangent relation was added');
  ok((await edTool()) === 'line', 'the Line tool is still on');
  await clickSk([80, 0]);
  r = await info();
  const endA = dist(a1.s, [60, 20]) < dist(a1.e, [60, 20]) ? a1.s : a1.e;
  ok(r.lines.length === 2 && r.lines.some((l) => dist(l.a, endA) < 1e-6), 'the next click draws a line from the arc end');
  await page.keyboard.press('Escape');

  console.log('\n== line tool arc: the other side');
  await fresh();
  await dragSk([40, 0], [60, -20]);
  r = await info();
  const a2 = r.arcs[0];
  ok(a2 && a1 && Math.sign(a2.c[1] - 0) !== Math.sign(a1.c[1] - 0) || (a2 && a1 && a2.c[1] * a1.c[1] < 0), 'dragging below bends it the other way (centre on the other side: ' + (a2 && a2.c.map((v) => v.toFixed(1)).join(',')) + ')');
  await page.keyboard.press('Escape');

  console.log('\n== line tool arc: G then a click; a press elsewhere; Esc in the drag');
  await fresh();
  await page.keyboard.press('g');
  ok(/tangent arc/i.test(await status()), 'G says the next segment is an arc: ' + (await status()));
  await clickSk([60, 20]);
  r = await info();
  ok(r.arcs.length === 1 && r.lines.length === 1 && r.tangents.length === 1, 'G, click: an arc, tangent');
  await page.keyboard.press('g'); await page.keyboard.press('g');   // arc, then back to line
  const before = (await info()).lines.length;
  await clickSk([90, 20]);
  r = await info();
  ok(r.lines.length === before + 1 && r.arcs.length === 1, 'after the arc a plain click is a line (G again goes back to lines)');
  await page.keyboard.press('Escape');
  await fresh();
  const [x0, y0] = await sk2page([40, 0]);
  await page.mouse.move(x0, y0); await page.mouse.down();
  await dragSk([40, 0], [60, 20], { release: false });
  await page.keyboard.press('Escape');
  await page.mouse.up(); await page.waitForTimeout(60);
  r = await info();
  ok(r.arcs.length === 0 && r.lines.length === 1, 'Esc during the drag cancels only the arc');
  ok((await edTool()) === 'line', 'the Line tool is still on after Esc in the drag');
  await page.keyboard.press('Escape');

  console.log('\n== line tool arc: the relation holds; undo is one step');
  await fresh([10, 5]);
  await dragSk([40, 0], [60, 20]);
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.editor.setTool('select'));
  r = await info();
  const arc = r.arcs[0], line = r.lines[0];
  ok(r.tangents.some((c) => c.refs.includes(arc.id) && c.refs.includes(line.id)), 'Relations lists a Tangent between the line and the arc');
  // drag the line's free end up: the arc must stay tangent
  await dragSk(line.a, [10, 20]);
  r = await info();
  const L = r.lines[0], A = r.arcs[0], rad = dist(A.c, A.s);
  const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], len = Math.hypot(dx, dy);
  const off = Math.abs(((A.c[0] - L.a[0]) * dy - (A.c[1] - L.a[1]) * dx) / len);
  ok(len > 1 && Math.abs(L.a[1] - 5) > 1 && near(off, rad, 1e-4 * (1 + rad)), 'after dragging the line the arc is still tangent (distance of the centre to the line ' + off.toFixed(4) + ' = radius ' + rad.toFixed(4) + ')');
  await fresh();
  await dragSk([40, 0], [60, 20]);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  r = await info();
  ok(r.arcs.length === 0 && r.lines.length === 1, 'undo once: the arc is gone, the line stays');
  ok((await edTool()) === 'line', 'the Line tool is still on');
  await clickSk([70, 10]);
  r = await info();
  ok(r.lines.length === 2 && r.lines.some((l) => dist(l.a, [40, 0]) < 1e-6 && dist(l.b, [70, 10]) < 1.5), 'the chain carries on from the line end');
  await page.keyboard.press('Escape');
  await tool('exit-sketch');
  ok(h.problems.length === 0, 'line tool arc: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
