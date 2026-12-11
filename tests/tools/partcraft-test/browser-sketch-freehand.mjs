#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-freehand.mjs — the Freehand sketch tool (0.14 MW.273) in headless Chromium, by real drags: a wavy stroke
 * becomes a spline whose points drag; the Closeness slider and Keep as drawn redo the last stroke; a straight stroke is a
 * line and a round one a circle; two strokes close an outline that extrudes; undo takes one stroke; Esc drops a stroke;
 * a pen draws while a resting palm is ignored.
 *   node tools/partcraft-test/browser-sketch-freehand.mjs   (also run from browser-sketch-tools.mjs: run(h))
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const F = await import(path.join(DEV, 'sketch-freehand.js'));
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editing ? window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch : window.partcraft.part.features.at(-1).sketch)));
  const status = () => page.textContent('[data-status]');
  const curves = (sk) => sk.entities.filter((e) => e.type !== 'point');
  const total = (sk) => sk.entities.filter((e) => e.type === 'point').length - sk.constraints.filter((c) => c.type === 'coincident').length;
  const bad = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  /** Drag the mouse along f(u), u 0…1, in sketch units, with a little hand shake. */
  const stroke = async (f, n = 70) => {
    const pts = [];
    for (let i = 0; i <= n; i++) { const [x, y] = await sk2page(f(i / n)); pts.push([x + Math.sin(i * 2.3) * 0.8, y + Math.cos(i * 1.7) * 0.8]); }
    await page.mouse.move(...pts[0]); await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(...p);
    await page.mouse.up();
    await page.waitForTimeout(120);
  };
  const openSketch = async () => {
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    await page.click('[data-plane="top"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc(() => window.partcraft.editor.setView({ cx: 0, cy: 0, s: 3 }));
    await page.click('[data-sketch-menu] > summary');
    await page.click('[data-sketch-menu] [data-cmd="tool-freehand"]');
  };
  /** Set Closeness by a real click along the slider. */
  const slider = async (v) => {
    const b = await page.locator('[data-freehand-closeness]').boundingBox();
    await page.mouse.click(b.x + Math.min(b.width - 1, Math.max(1, 8 + (b.width - 16) * (v - 1) / 9)), b.y + b.height / 2);
    await page.waitForTimeout(150);
    ok((await page.inputValue('[data-freehand-closeness]')) === String(v), `slider at ${v}`);
  };
  const cardText = () => page.textContent('[data-freehand-card]');

  console.log('\n== freehand: a wavy stroke becomes a curve with a few points');
  await openSketch();
  ok((await pc(() => window.partcraft.editor.tool)) === 'freehand' && await page.isVisible('[data-freehand-card]') && /Freehand: drag/.test(await status()), 'More › Freehand: the tool is on, its card shows, the status says what to do');
  const wave = (u) => [-80 + 160 * u, 25 * Math.sin(u * 4 * Math.PI) + 10];
  await stroke(wave, 120);
  let sk = await sketch();
  let sp = curves(sk)[0];
  ok(curves(sk).length === 1 && sp.type === 'spline' && sp.pts.length >= 5 && sp.pts.length <= 16, `a wavy stroke: one spline with ${sp.pts.length} points (${await status()})`);
  ok((await cardText()).includes(`Last stroke: ${sp.pts.length} points`), 'the card shows the point count');
  await shot('sk-freehand-wave');

  console.log('\n== freehand: Closeness redoes the last stroke');
  const n0 = sp.pts.length;
  await slider(10);
  const nHi = total(await sketch());
  await slider(1);
  sk = await sketch();
  const nLo = total(sk);
  ok(nHi > n0 && nLo < n0 && nHi <= 24 && (await cardText()).includes(`Last stroke: ${nLo} points`), `closest ${nHi} points, middle ${n0}, loosest ${nLo}; the card follows`);
  await slider(5);
  sk = await sketch(); sp = curves(sk)[0];
  ok(sp.pts.length === n0, 'back at 5: the same count as drawn');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  ok(curves(await sketch()).length === 0, 'after three refits one undo removes the whole stroke');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(150);

  console.log('\n== freehand: drag a point, the curve follows');
  await page.keyboard.press('s');
  ok(await page.isHidden('[data-freehand-card]'), 'with Select the card is gone');
  sk = await sketch(); sp = curves(sk)[0];
  const pid = sp.pts[2], from = S.pointXY(sk, pid), to = [from[0] + 4, from[1] + 20];
  await page.mouse.move(...await sk2page(from)); await page.mouse.down();
  await page.mouse.move(...await sk2page([from[0] + 2, from[1] + 10]), { steps: 4 }); await page.mouse.move(...await sk2page(to), { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(150);
  sk = await sketch();
  const now = S.pointXY(sk, pid), line = S.tessSpline(sk, curves(sk)[0], 200);
  const off = Math.min(...line.slice(1).map((b, i) => F.segDist(now, line[i], b)));
  ok(Math.hypot(now[0] - to[0], now[1] - to[1]) < 1 && off < 0.01, `the point moved to ${now.map((v) => v.toFixed(1))} and the curve passes through it (${off.toExponential(1)} off)`);

  console.log('\n== freehand: line, circle, Keep as drawn');
  await openSketch();
  await stroke((u) => [-60 + 100 * u, -30 + 25 * u], 40);
  sk = await sketch();
  ok(curves(sk).length === 1 && curves(sk)[0].type === 'line', `a nearly straight stroke is a line (${await status()})`);
  await page.check('[data-freehand-keep]'); await page.waitForTimeout(150);
  sk = await sketch();
  ok(curves(sk).length === 1 && curves(sk)[0].type === 'spline', 'Keep as drawn redoes it as a spline');
  await page.uncheck('[data-freehand-keep]'); await page.waitForTimeout(150);
  ok(curves(await sketch())[0].type === 'line', 'and unticked it is a line again');
  await stroke((u) => [30 + 28 * Math.cos(6.2 * u), 25 + 28 * Math.sin(6.2 * u)], 80);
  sk = await sketch();
  ok(curves(sk).length === 2 && curves(sk)[1].type === 'circle' && Math.abs(curves(sk)[1].r - 28) < 1.5, `a round closed stroke is a circle, r ${curves(sk)[1]?.r.toFixed(2)}`);
  await page.check('[data-freehand-keep]'); await page.waitForTimeout(150);
  sk = await sketch();
  ok(curves(sk).length === 2 && curves(sk)[1].type === 'spline' && curves(sk)[1].closed, 'Keep as drawn: a closed spline');
  await page.uncheck('[data-freehand-keep]'); await page.waitForTimeout(150);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  sk = await sketch();
  ok(curves(sk).length === 1 && curves(sk)[0].type === 'line', 'Undo removes the last stroke only');

  console.log('\n== freehand: Esc, a tap, pen and palm');
  await page.mouse.move(...await sk2page([-50, 40])); await page.mouse.down();
  await page.mouse.move(...await sk2page([0, 60]), { steps: 8 });
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(80);
  ok(curves(await sketch()).length === 1 && (await pc(() => window.partcraft.editor.tool)) === 'freehand', 'Esc while drawing drops that stroke and keeps the tool');
  await page.mouse.click(...await sk2page([-40, 40])); await page.waitForTimeout(80);
  ok((await sketch()).entities.length === sk.entities.length, 'a click without a drag adds nothing');
  const ev = (type, id, kind, p) => pc(([type, id, kind, p]) => {
    const e = window.partcraft.editor, r = e.canvas.getBoundingClientRect(), [x, y] = e.toScreen(p);
    e.canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: kind, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y, bubbles: true }));
  }, [type, id, kind, p]);
  // made-up events have no live pointer for the browser to capture
  await pc(() => { window.partcraft.editor.canvas.setPointerCapture = () => {}; });
  const view0 = await pc(() => JSON.stringify(window.partcraft.editor.view));
  await ev('pointerdown', 71, 'pen', [-70, 40]);
  await ev('pointerdown', 72, 'touch', [40, -40]);
  for (let i = 1; i <= 20; i++) { await ev('pointermove', 71, 'pen', [-70 + 3 * i, 40 + i]); await ev('pointermove', 72, 'touch', [40 + i, -40 - i]); }
  await ev('pointerup', 72, 'touch', [60, -60]);
  await ev('pointerup', 71, 'pen', [-10, 60]);
  await page.waitForTimeout(150);
  sk = await sketch();
  const pen = curves(sk)[1];
  ok(curves(sk).length === 2 && pen?.type === 'line' && (await pc(() => JSON.stringify(window.partcraft.editor.view))) === view0, 'a pen stroke with a palm resting: one line, and the view did not move');
  // one finger draws (after the app's own palm guard: touches within 0.6 s of a pen are dropped)
  await page.waitForTimeout(800);
  await ev('pointerdown', 81, 'touch', [-70, -50]);
  for (let i = 1; i <= 20; i++) await ev('pointermove', 81, 'touch', [-70 + 3 * i, -50 - i]);
  await ev('pointerup', 81, 'touch', [-10, -70]);
  await page.waitForTimeout(150);
  ok(curves(await sketch()).length === 3, 'one finger draws a stroke');
  // two fingers pinch and draw nothing
  await ev('pointerdown', 91, 'touch', [-20, 0]); await ev('pointerdown', 92, 'touch', [20, 0]);
  for (let i = 1; i <= 8; i++) { await ev('pointermove', 91, 'touch', [-20 - 2 * i, 0]); await ev('pointermove', 92, 'touch', [20 + 2 * i, 0]); }
  await ev('pointerup', 91, 'touch', [-36, 0]); await ev('pointerup', 92, 'touch', [36, 0]);
  await page.waitForTimeout(150);
  ok(curves(await sketch()).length === 3 && (await pc(() => window.partcraft.editor.view.s)) > 3, 'two fingers zoom and add nothing');

  await pc(() => { delete window.partcraft.editor.canvas.setPointerCapture; });

  console.log('\n== freehand: two strokes close an outline that extrudes');
  await openSketch();
  await stroke((u) => [-50 + 100 * u, 40 * Math.sin(Math.PI * u) + 8 * Math.sin(3 * Math.PI * u)], 80);
  const first = await sketch();
  await stroke((u) => [50 - 100 * u, -30 * Math.sin(Math.PI * u)], 80);
  sk = await sketch();
  ok(curves(sk).length === 2 && !S.profile(sk).error && S.profile(sk).loops.length === 1, `the second stroke from the end back to the start closes the outline: ${curves(sk).map((e) => e.type).join(' + ')}, one loop`);
  ok(sk.constraints.filter((c) => c.type === 'coincident').length === 2 && (await pc(() => window.partcraft.lastSolve.conflicts.length + window.partcraft.lastSolve.redundant.length)) === 0, 'two coincident relations, nothing over defined');
  await shot('sk-freehand-closed');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  ok(JSON.stringify((await sketch()).entities) === JSON.stringify(first.entities), 'Undo removes the second stroke and leaves the first as it was');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(150);
  await tool('exit-sketch');
  ok(await page.isHidden('[data-freehand-card]'), 'out of the sketch the card is gone');
  await tool('extrude');
  await built();
  const st = await pc(() => window.partcraft.regen.stats);
  ok(st && st.volume > 1000, `Extrude makes a solid (volume ${st?.volume.toFixed(0)} mm³)`);
  await page.waitForTimeout(500);
  await shot('sk-freehand-solid');
  // the hardware report's own rate limit (429) is not this tool's business
  const others = bad.filter((u) => !(u.startsWith('429') && u.includes('/api/v1/hardware')));
  const errs = h.problems.filter((p) => !(p.includes('status of 429') && !others.length));
  ok(errs.length === 0 && others.length === 0, 'freehand: no console errors' + (errs.length || others.length ? ':\n    ' + [...errs, ...others].join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
