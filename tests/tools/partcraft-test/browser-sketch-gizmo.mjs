#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-sketch-gizmo.mjs — MW.1120 on https://getcadcraft.com/lab/partcraft: the handles of the sketch tools Move, Copy and Rotate,
 * by real pointer drags: the X arrow (about 30 away, X only, one undo step), a typed 25, Copy by the square, the pivot dragged onto the
 * corner at the origin and the ring turning in 15° steps (Shift frees it), Esc during a drag, a press on a handle without moving (the
 * first click of the two-point way), the two-click Move and the typed @25,-10 with the handles on screen.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1120 --lab --timeout 600 -- tools/partcraft-test/browser-sketch-gizmo.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, shot } = h;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
try {
  await h.open();
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="front"]');
  await h.tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 10, s: 3 }));
  const ED = () => 'window.partcraft.editor';
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const pv = async () => pc(() => { const e = window.partcraft.editor; const k = e.toolSel.join(','); return e.gzPivot && e.gzPivot.key === k ? e.gzPivot.xy : null; });
  const status = () => page.textContent('[data-status]');
  const lines = () => pc(() => { const e = window.partcraft.editor; const S = e.sk; const pt = (id) => { const q = S.entities.find((x) => x.id === id); return id === 'O' ? [0, 0] : [q.x, q.y]; };
    return S.entities.filter((x) => x.type === 'line').map((l) => [pt(l.p1), pt(l.p2)]); });
  const bbox = async () => { const L = (await lines()).flat(); return { x0: Math.min(...L.map((p) => p[0])), y0: Math.min(...L.map((p) => p[1])), x1: Math.max(...L.map((p) => p[0])), y1: Math.max(...L.map((p) => p[1])), n: (await lines()).length }; };
  const press = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(100); };
  const dragPx = async (from, dxy, steps = 12, mid = null) => {
    await page.mouse.move(from[0], from[1]); await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(from[0] + dxy[0] * i / steps, from[1] + dxy[1] * i / steps); await page.waitForTimeout(15); }
    if (mid) await mid();
    await page.mouse.up(); await page.waitForTimeout(150);
  };
  const middle = [20, 10];
  const selectAll = async (toolCmd, toolName) => {
    await press('s');
    await pc(() => window.partcraft.editor.setView({ cx: 50, cy: 10, s: 3 }));   // two Esc with nothing left to cancel fit the view to the sketch: put the test's view back
    const t0 = await tool(); if (t0 !== 'select') console.log('  (selectAll: tool after S is ' + t0 + ')');
    const a = await sk2page([-8, -8]), b = await sk2page([48, 28]);
    await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move(b[0], b[1], { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(100);
    { const n = await pc(() => window.partcraft.editor.sel.size); if (!n) console.log('  (selectAll: the box selected nothing; ' + JSON.stringify(await pc(() => { const e = window.partcraft.editor; return { tool: e.tool, drag: !!e.drag, box: e.box || null, downAt: e.downAt, gz: !!e.gz, ign: e.gzIgnoreUp, pan: !!e.pan, pinch: !!e.pinch, ptrs: e.pointers?.size, view: e.view, nEnt: e.sk.entities.length, a: e.toScreen([-8, -8]), b: e.toScreen([48, 28]), cv: e.canvas.getBoundingClientRect().toJSON() }; })) + ', ' + JSON.stringify([a, b]) + ')'); }
    const vis = await page.isVisible(`[data-cmd="${toolCmd}"]`);
    if (vis) await page.click(`[data-cmd="${toolCmd}"]`); else await pc((n) => window.partcraft.editor.setTool(n), toolName);
    await page.waitForTimeout(100);
  };
  const tool = () => pc(() => window.partcraft.editor.tool);
  const px = async (p, dx = 0, dy = 0) => { const q = await sk2page(p); return [q[0] + dx, q[1] + dy]; };
  const reset = async () => { await press('Escape'); await press('Escape'); };

  // a rectangle 40 x 20 from the origin, by clicks
  await press('r');
  await page.mouse.click(...await sk2page([0, 0])); await page.waitForTimeout(80);
  await page.mouse.click(...await sk2page([40, 20])); await page.waitForTimeout(150);
  let b = await bbox();
  ok(b.n === 4 && near(b.x0, 0) && near(b.y0, 0) && near(b.x1, 40) && near(b.y1, 20), `1. a rectangle 40 × 20 at the origin (${JSON.stringify(b)})`);

  console.log('\n== Move: the X arrow');
  await selectAll('tool-sk-move', 'emove');
  ok(await tool() === 'emove', '2. the Move tool is on');
  ok(/arrow/i.test(await status()), '2. the status line names the handles: ' + await status());
  await shot('mw1120-1-handles');
  // the X arrow starts at the middle (20, 10); a press 40 px along it
  let start = await px(middle, 40, 0);
  await dragPx(start, [90, 0], 12, async () => {
    const mid = await pc(() => ({ d: window.partcraft.editor.gz?.delta, tl: window.partcraft.editor.tool }));
    const bb = await bbox();
    ok(mid.d && near(mid.d[0], 30, 1.5) && mid.d[1] === 0, `3. while dragging the tag follows: delta ${JSON.stringify(mid.d)}`);
    ok(near(bb.x0, 0) && near(bb.y0, 0), '3. the sketch is not changed while dragging');
    await shot('mw1120-2-dragging');
  });
  b = await bbox();
  ok(near(b.x0, 30, 1.5) && near(b.y0, 0) && near(b.x1 - b.x0, 40), `3. on release it moved along X only (x0 ${b.x0.toFixed(3)}, y0 ${b.y0})`);
  ok(/along X/.test(await status()), '3. said on release: ' + await status());
  ok(await tool() === 'select', '3. back to Select after the move');
  await press('Control+z');
  b = await bbox();
  ok(near(b.x0, 0) && near(b.y0, 0) && b.n === 4, '3. one undo: back at 0, 0');

  console.log('\n== Move: a typed 25');
  await selectAll('tool-sk-move', 'emove');
  start = await px(middle, 40, 0);
  await page.mouse.move(...start); await page.mouse.down();
  await page.mouse.move(start[0] + 60, start[1], { steps: 6 });
  await page.keyboard.type('25'); await page.waitForTimeout(80);
  ok(await page.isVisible('[data-dim-input]'), '4. a typed number opens the size box');
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.mouse.up(); await page.waitForTimeout(100);
  b = await bbox();
  ok(near(b.x0, 25, 1e-9) && near(b.y0, 0, 1e-9), `4. exactly 25 along X (x0 ${b.x0}, y0 ${b.y0})`);
  ok(await tool() === 'select' && (await pc(() => window.partcraft.editor.sel.size)) > 0, '4. the release after Enter did not clear the selection');
  await press('Control+z');
  b = await bbox(); ok(near(b.x0, 0) && b.n === 4, '4. one undo');

  console.log('\n== Copy: the square');
  await selectAll('tool-sk-copy', 'ecopy');
  start = await px(middle, 26, -26);
  await dragPx(start, [0, -75], 10);
  b = await bbox();
  ok(b.n === 8, `5. a second rectangle: ${b.n} lines`);
  const L = await lines();
  ok(L.some(([p, q]) => near(p[0], 0) && near(p[1], 0) || near(q[0], 0) && near(q[1], 0)), '5. the first stays where it was');
  ok(b.y1 > 40, `5. the copy is above (top ${b.y1.toFixed(2)})`);
  await press('Control+z');
  b = await bbox(); ok(b.n === 4, '5. one undo removes the copy');

  console.log('\n== Rotate: the pivot and the ring');
  await selectAll('tool-sk-rotate', 'erotate');
  ok(await tool() === 'erotate', '6. the Rotate tool is on, handles at once');
  await dragPx(await px(middle), await (async () => { const a = await px(middle), o = await sk2page([0, 0]); return [o[0] - a[0], o[1] - a[1]]; })(), 10);
  const p0 = await pv();
  ok(p0 && near(p0[0], 0, 1e-9) && near(p0[1], 0, 1e-9), `6. the pivot snapped onto the corner: ${JSON.stringify(p0)}`);
  b = await bbox(); ok(near(b.x0, 0) && near(b.x1, 40) && b.n === 4, '6. dragging the pivot changed nothing in the sketch');
  // the ring has radius 58 px about the pivot (now the origin)
  const o = await sk2page([0, 0]);
  const ang = (d) => [o[0] + 58 * Math.cos(d * Math.PI / 180), o[1] - 58 * Math.sin(d * Math.PI / 180)];
  const a0 = ang(10), a1 = ang(10 + 33);
  await page.mouse.move(...a0); await page.mouse.down();
  for (let i = 1; i <= 10; i++) { const q = ang(10 + 33 * i / 10); await page.mouse.move(...q); await page.waitForTimeout(15); }
  const turned = await pc(() => window.partcraft.editor.gz?.ang);
  ok(turned === 30, `7. 33° with the pointer is 30° in 15° steps (${turned})`);
  await shot('mw1120-3-ring');
  await page.mouse.up(); await page.waitForTimeout(150);
  const Lr = await lines();
  const corner = Lr.flat().find((p) => Math.hypot(p[0], p[1]) > 39 && Math.abs(p[1]) < 30 && p[0] > 30);
  const turnedPt = Lr.flat().some((p) => near(p[0], 40 * Math.cos(Math.PI / 6), 1e-6) && near(p[1], 40 * Math.sin(Math.PI / 6), 1e-6));
  ok(turnedPt, '7. the corner at (40, 0) is now at 40 at 30° about the origin');
  ok(/Turned 30/.test(await status()), '7. said: ' + await status());
  await press('Control+z');
  b = await bbox(); ok(near(b.x0, 0) && near(b.x1, 40) && near(b.y1, 20) && b.n === 4, '7. one undo: back');

  console.log('\n== Rotate: Shift frees the angle');
  await selectAll('tool-sk-rotate', 'erotate');
  const c = await px(middle);
  const ringPt = (d) => [c[0] + 58 * Math.cos(d * Math.PI / 180), c[1] - 58 * Math.sin(d * Math.PI / 180)];
  await page.mouse.move(...ringPt(0)); await page.mouse.down();
  await page.keyboard.down('Shift');
  for (let i = 1; i <= 8; i++) { await page.mouse.move(...ringPt(22 * i / 8)); await page.waitForTimeout(15); }
  const free = await pc(() => window.partcraft.editor.gz?.ang);
  await page.keyboard.up('Shift');
  ok(free !== undefined && Math.abs(free - 22) < 1.5 && free % 15 !== 0, `8. with Shift any angle: ${free}`);

  console.log('\n== Esc during a drag');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.mouse.up(); await page.waitForTimeout(100);
  b = await bbox();
  ok(near(b.x0, 0) && near(b.x1, 40) && near(b.y1, 20) && b.n === 4, '9. Esc put everything back');
  ok(await tool() === 'erotate', '9. and the tool stays');
  await reset();

  console.log('\n== a press on a handle without moving is the first click');
  await selectAll('tool-sk-move', 'emove');
  const mid2 = await px(middle);
  await page.mouse.move(...mid2); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
  const pts = await pc(() => window.partcraft.editor.step?.pts?.length || 0);
  const dbg = await pc(() => { const e = window.partcraft.editor; return JSON.stringify({ tool: e.tool, toolSel: e.toolSel, sel: [...e.sel], step: e.step && { pts: e.step.pts, kind: e.step.kind }, gz: !!e.gz, ign: e.gzIgnoreUp, mid: e.gzPivot }); });
  ok(pts === 1, `10. a press on the pivot without moving was the first click (${pts} point) ${dbg}`);
  // second click 25 right, 10 down: the old two-click move
  await page.mouse.click(...await sk2page([45, 0])); await page.waitForTimeout(150);
  b = await bbox();
  ok(near(b.x0, 25, 0.5) && near(b.y0, -10, 0.5), `10. the two-click move still works with the handles on screen (${b.x0.toFixed(2)}, ${b.y0.toFixed(2)})`);
  await press('Control+z');
  b = await bbox(); ok(near(b.x0, 0) && near(b.y0, 0), '10. undone');

  console.log('\n== typed @25,-10');
  await selectAll('tool-sk-move', 'emove');
  await page.mouse.move(...mid2); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100);
  await page.keyboard.press('@'); await page.waitForTimeout(100);
  await page.keyboard.type('25,-10'); await page.waitForTimeout(60);
  await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  b = await bbox();
  ok(near(b.x0, 25, 1e-6) && near(b.y0, -10, 1e-6), `11. typed @25,-10: moved exactly (${b.x0}, ${b.y0})`);
  await press('Control+z');

  ok(h.problems.length === 0, '12. no console errors: ' + h.problems.join(' / '));
} catch (e) {
  ok(false, 'stopped: ' + e.stack);
  await shot('mw1120-fail').catch(() => {});
}
await h.finish();
