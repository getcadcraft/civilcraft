#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part13-sketch.mjs — 0.13 ORS4.22 (session part-13) in https://getcadcraft.com/lab/partcraft, headless Chromium, by real
 * clicks and keys, on the shipped mesh kernel: rectangles from the center, at an angle and rounded; circles through two and three
 * points and tangent to three lines; polygons from a side and around a circle; overall, center and arc slots; the midpoint line;
 * the three sketch chamfers; endless construction lines (two points, horizontal, tangent, perpendicular); an extruded rounded
 * rectangle; save and open (file version 8 with an endless line).
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-part13-sketch.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, tool, shot, nearRel } = h;
  const status = async () => (await page.textContent('[data-status]')).trim();
  const limited = [];
  page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
  h.problems.length = 0; await h.open();
  const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
  const moveSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); };
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(60); };
  const typeBox = async (v) => { await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.fill('[data-dim-input]', String(v)); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(80); };
  const sk = () => pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing) || w.part.features.filter((x) => x.type === 'sketch').at(-1); return JSON.parse(JSON.stringify(f.sketch)); });
  const area = () => pc(() => { const w = window.partcraft, S = w.S; const p = S.profile(w.part.features.find((x) => x.id === w.editing).sketch, 2880); return p.error ? p.error : p.loops.map((l) => Math.abs(S.loopArea(l))).sort((a, b) => b - a)[0]; });
  const solved = () => pc(() => { const i = window.partcraft.editor.host.info(); return !(i.conflicts || []).length && !(i.redundant || []).length; });
  const menu = async (cmd) => { await page.click('[data-sketch-menu] > summary'); await page.click(`[data-sketch-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(60); };
  const escape = () => page.keyboard.press('Escape');
  const freshSketch = async (view = { cx: 15, cy: 10, s: 6 }) => {
    if (await pc(() => window.partcraft.mode === 'sketch')) { await tool('exit-sketch'); await built(); }
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    await page.click('[data-plane="top"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc((v) => window.partcraft.editor.setView(v), view);
  };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;

  console.log('\n== the menu and the toolbar');
  await freshSketch();
  await page.click('[data-sketch-menu] > summary');
  const items = await page.$$eval('[data-sketch-menu] [data-cmd]', (n) => n.map((b) => b.dataset.cmd));
  const want = ['tool-rect-center', 'tool-rect-3p', 'tool-rect-rounded', 'tool-circle-2p', 'tool-circle-3p', 'tool-circle-tangent', 'tool-polygon-side', 'tool-polygon-around',
    'tool-slot-overall', 'tool-slot-center', 'tool-slot-arc', 'tool-line-mid', 'tool-chamfer', 'tool-chamfer-2d', 'tool-chamfer-angle',
    'tool-xline', 'tool-xline-h', 'tool-xline-v', 'tool-xline-angle', 'tool-xline-bisect', 'tool-xline-parallel', 'tool-xline-perp', 'tool-xline-tangent'];
  ok(want.every((c) => items.includes(c)), 'Sketch More lists all 23 new tools' + (want.every((c) => items.includes(c)) ? '' : ': missing ' + want.filter((c) => !items.includes(c)).join(', ')));
  const labels = await page.$$eval('[data-sketch-menu] [data-cmd^="tool-xline"], [data-sketch-menu] [data-cmd^="tool-chamfer"]', (n) => n.map((b) => b.textContent.trim()));
  ok(labels.every((l) => l && !/^ui\./.test(l)), 'their labels are words, not keys: ' + labels.slice(0, 3).join(' | '));
  const onBar = await page.$$eval('.pc-tools > [role=group] > [data-cmd]', (n) => n.map((b) => b.dataset.cmd).filter((c) => /rect-|circle-|polygon-|slot-|line-mid|chamfer|xline/.test(c)));
  ok(onBar.length === 0, 'none of them is a new toolbar button (the toolbar keeps its rows)');
  await page.click('[data-sketch-menu] > summary');

  console.log('\n== rectangles');
  await menu('tool-rect-center');
  ok(/center/i.test(await status()), 'Rectangle from center asks for the center: ' + await status());
  await clickSk([10, 5]); await clickSk([40, 25]);
  let a = await area();
  ok(nearRel(a, 2400, 1e-2) && await solved(), `center (10, 5), corner (40, 25): a 60 × 40 rectangle (area ${a.toFixed?.(2) ?? a}) that solves`);
  let s = await sk();
  ok(s.entities.some((e) => e.type === 'line' && e.construction) && s.constraints.some((c) => c.type === 'midpoint'), 'with a construction diagonal and its center held by a Midpoint relation');
  await shot('part13-rect-center');
  await freshSketch();
  await menu('tool-rect-3p');
  await clickSk([0, 0]); await clickSk([30 * Math.cos(Math.PI / 6), 30 * Math.sin(Math.PI / 6)]); await clickSk([-5, 20]);
  a = await area();
  const h3 = Math.abs(-5 * -Math.sin(Math.PI / 6) + 20 * Math.cos(Math.PI / 6));
  ok(nearRel(a, 30 * h3, 1.5e-2) && await solved(), `three-point rectangle at 30°: area ${a.toFixed?.(2)} (30 × ${h3.toFixed(2)} = ${(30 * h3).toFixed(2)})`);
  s = await sk();
  ok(s.constraints.some((c) => c.type === 'perpendicular') && s.constraints.filter((c) => c.type === 'parallel').length === 2, 'kept square by one Perpendicular and two Parallel relations');
  await freshSketch();
  await menu('tool-rect-rounded');
  await clickSk([0, 0]); await clickSk([50, 30]); await typeBox(5);
  a = await area();
  ok(nearRel(a, 1500 - (4 - Math.PI) * 25, 1e-2) && await solved(), `rounded rectangle 50 × 30, radius 5: area ${a.toFixed?.(2)} (expected ${(1500 - (4 - Math.PI) * 25).toFixed(2)})`);
  s = await sk();
  ok(s.entities.filter((e) => e.type === 'arc').length === 4 && s.constraints.filter((c) => c.type === 'radius').length === 1, 'four corner arcs, one radius drives them');
  await shot('part13-rect-rounded');
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const st = await pc(() => ({ v: window.partcraft.regen.stats?.volume, d: window.partcraft.part.features.at(-1).depth }));
  ok(st.v && nearRel(st.v, (1500 - (4 - Math.PI) * 25) * st.d, 1.5e-2), `extruded on the mesh kernel: ${st.v?.toFixed(1)} mm³ for depth ${st.d}`);

  console.log('\n== circles');
  await freshSketch();
  await menu('tool-circle-2p');
  await clickSk([0, 0]); await clickSk([20, 0]);
  s = await sk();
  let c = s.entities.find((e) => e.type === 'circle');
  ok(c && near(c.r, 10, 0.2), `two points 20 apart: a circle of radius ${c?.r.toFixed(3)}`);
  await menu('tool-circle-3p');
  await clickSk([30, 0]); await clickSk([50, 0]); await clickSk([30, 20]);
  s = await sk();
  c = s.entities.filter((e) => e.type === 'circle')[1];
  ok(c && near(c.r, Math.SQRT2 * 10, 0.2), `three points: radius ${c?.r.toFixed(3)} (expected 14.142)`);
  await freshSketch({ cx: 20, cy: 15, s: 8 });
  await page.keyboard.press('l');
  await clickSk([0, 0]); await clickSk([40, 0]); await clickSk([0, 30]); await clickSk([0, 0]); await escape();   // closing on its start ends the chain: one Escape leaves the tool
  await menu('tool-circle-tangent');
  await clickSk([10, 0]); await clickSk([16, 18]);
  ok(/third/i.test(await status()), 'after two picks it asks for the third: ' + await status());
  await clickSk([0, 10]);
  s = await sk();
  c = s.entities.find((e) => e.type === 'circle');
  const cc = c && s.entities.find((e) => e.id === c.c);
  ok(c && near(c.r, 10, 1e-6) && near(cc.x, 10, 1e-6) && near(cc.y, 10, 1e-6), `tangent to three sides of a 30-40-50 triangle: the incircle, center (${cc?.x.toFixed(6)}, ${cc?.y.toFixed(6)}), r ${c?.r.toFixed(6)}`);
  ok(s.constraints.filter((k) => k.type === 'tangent').length === 3 && await solved(), 'with three Tangent relations that solve');
  await shot('part13-tangent-circle');

  console.log('\n== polygons');
  await freshSketch();
  await menu('tool-polygon-side');
  await clickSk([0, 0]); await clickSk([10, 0]); await typeBox(6);
  a = await area();
  ok(nearRel(a, 3 * Math.sqrt(3) / 2 * 100, 2e-2) && await solved(), `hexagon from a side of 10: area ${a.toFixed?.(2)} (expected 259.81)`);
  await freshSketch();
  await menu('tool-polygon-around');
  await clickSk([0, 0]); await clickSk([0, 10]); await typeBox(8);
  a = await area();
  ok(nearRel(a, 8 * 100 * Math.tan(Math.PI / 8), 2e-2) && await solved(), `octagon around a circle of radius 10: area ${a.toFixed?.(2)} (expected ${(800 * Math.tan(Math.PI / 8)).toFixed(2)})`);

  console.log('\n== slots and the midpoint line');
  await freshSketch();
  await menu('tool-slot-overall');
  await clickSk([0, 0]); await clickSk([40, 0]); await clickSk([20, 5]);
  a = await area();
  ok(nearRel(a, 300 + Math.PI * 25, 2e-2), `overall slot 40 long, 10 wide: area ${a.toFixed?.(2)} (expected ${(300 + Math.PI * 25).toFixed(2)})`);
  await freshSketch();
  await menu('tool-slot-center');
  await clickSk([10, 5]); await clickSk([25, 5]); await clickSk([10, 8]);
  s = await sk();
  ok(s.constraints.some((k) => k.type === 'midpoint') && await solved(), 'slot from its center: the middle point is kept on its axis');
  await freshSketch({ cx: 5, cy: 10, s: 6 });
  await menu('tool-slot-arc');
  await clickSk([0, 0]); await clickSk([20, 0]);
  for (let i = 1; i <= 8; i++) await moveSk([20 * Math.cos(i * Math.PI / 16), 20 * Math.sin(i * Math.PI / 16)]);
  await clickSk([0, 20]); await clickSk([0, 22]);
  a = await area();
  ok(nearRel(a, Math.PI / 4 * (22 * 22 - 18 * 18) + Math.PI * 4, 3e-2) && await solved(), `arc slot, a quarter turn of radius 20, width 4: area ${a.toFixed?.(2)} (expected ${(Math.PI / 4 * 160 + Math.PI * 4).toFixed(2)})`);
  await shot('part13-arc-slot');
  await menu('tool-line-mid');
  await clickSk([30, 30]); await clickSk([40, 30]);
  s = await sk();
  const ml = s.entities.filter((e) => e.type === 'line').at(-1);
  const p1 = ml && s.entities.find((e) => e.id === ml.p1);
  ok(p1 && near(p1.x, 20, 0.2) && near(p1.y, 30, 0.2), `midpoint line from (30, 30) to (40, 30) reaches back to (${p1?.x.toFixed(2)}, ${p1?.y.toFixed(2)})`);

  console.log('\n== sketch chamfers');
  await freshSketch();
  await page.keyboard.press('r'); await clickSk([0, 0]); await clickSk([20, 10]); await escape();
  await menu('tool-chamfer');
  await clickSk([19.7, 0.1]); await typeBox(3);
  a = await area();
  ok(near(a, 195.5, 1e-6), `equal-distance chamfer 3 on a 20 × 10 rectangle: area ${a.toFixed?.(6)} (195.5)`);
  await menu('tool-chamfer-2d');
  await clickSk([0.3, 9.9]); await typeBox(2); await typeBox(4);
  a = await area();
  ok(near(a, 191.5, 1e-6), `two distances 2 and 4 on the next corner: area ${a.toFixed?.(6)} (191.5)`);
  await menu('tool-chamfer-angle');
  await clickSk([0.3, 0.1]); await typeBox(4); await typeBox(30);
  a = await area();
  ok(near(a, 191.5 - 8 * Math.tan(Math.PI / 6), 1e-6) && await solved(), `distance 4 at 30°: area ${a.toFixed?.(6)} (expected ${(191.5 - 8 * Math.tan(Math.PI / 6)).toFixed(6)})`);
  await shot('part13-chamfers');

  console.log('\n== endless construction lines');
  await freshSketch();
  await menu('tool-xline-h');
  await clickSk([0, 5]);
  s = await sk();
  let xl = s.entities.find((e) => e.endless);
  ok(xl && xl.construction && s.constraints.some((k) => k.type === 'horizontal' && k.refs[0] === xl.id), 'a horizontal endless line: construction, Horizontal');
  const far = await pc((id) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x] = [r.width - 6]; const y = e.toScreen([0, 5])[1]; const hit = e.hitAt(x, y, { labels: false, points: false }); return hit?.id === id; }, xl.id);
  ok(far, 'it is picked at the right edge of the view, far past its two stored points');
  const drawn = await pc(() => { const e = window.partcraft.editor; const [x, y] = e.toScreen([60, 5]).map(Math.round); const d = window.devicePixelRatio || 1; const px = e.ctx.getImageData(Math.round(x * d), Math.round(y * d) - 3, 1, 7).data; let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 0) n++; return n; });
  ok(drawn > 0, 'and drawn far past them too, at x = 60 (' + drawn + ' painted pixels there; the picture part13-xlines shows it edge to edge)');
  await page.keyboard.press('c'); await clickSk([20, 20]); await clickSk([28, 20]); await escape();
  await menu('tool-xline-tangent');
  await clickSk([28, 20]);
  s = await sk();
  xl = s.entities.filter((e) => e.endless).at(-1);
  ok(s.constraints.some((k) => k.type === 'tangent' && k.refs.includes(xl.id)) && await solved(), 'a tangent endless line on a circle: Tangent relation, solves');
  await page.keyboard.press('l'); await clickSk([-10, -10]); await clickSk([10, -5]); await escape(); await escape();
  await menu('tool-xline-perp');
  await clickSk([0, -7.5]); await clickSk([0, 15]);
  s = await sk();
  xl = s.entities.filter((e) => e.endless).at(-1);
  ok(s.constraints.some((k) => k.type === 'perpendicular' && k.refs.includes(xl.id)), 'a perpendicular endless line through a picked point');
  await shot('part13-xlines');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(text).version === 8, 'a part with endless lines saves as version 8 (0.12.1 would show short lines)');
  await escape(); await tool('exit-sketch'); await built();
  await pc((t) => window.partcraft.openText(t, 'xlines.partcraft.json'), text);
  await built();
  ok(await pc(() => window.partcraft.part.features[0].sketch.entities.filter((e) => e.endless).length === 3), 'opened again, the three lines are still endless');

  // ------------------------------------------------------------------------------------------------ ORS4.23
  const selectAt = async (...ps) => { await pc(() => window.partcraft.editor.setTool('select')); for (let i = 0; i < ps.length; i++) { const [x, y] = await sk2page(ps[i]); if (i) await page.keyboard.down('Shift'); await page.mouse.click(x, y); if (i) await page.keyboard.up('Shift'); await page.waitForTimeout(60); } };
  const xsOf = async () => (await sk()).entities.filter((e) => e.type === 'point').map((e) => e.x);
  const typeCoord = async (txt) => { await page.keyboard.type(txt.slice(0, 1)); await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.fill('[data-dim-input]', txt); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(80); };

  console.log('\n== ORS4.23 move, copy, rotate, scale');
  await freshSketch();
  await page.keyboard.press('r'); await clickSk([0, 0]); await clickSk([20, 10]); await escape();
  await pc(() => { const e = window.partcraft.editor; e.sel = new Set(e.sk.entities.filter((x) => x.type === 'line').map((x) => x.id)); e.host.changed(); e.draw(); });
  await menu('tool-sk-move');
  ok(/move from/i.test(await status()), 'Move asks for the point to move from: ' + await status());
  await clickSk([20, 10]);
  await typeCoord('@5,-3');
  let xs = await xsOf();
  a = await area();
  ok(near(Math.min(...xs), 5, 1e-9) && near(a, 200, 1e-6), `Move with a typed @5,-3: the rectangle now starts at x = ${Math.min(...xs)} (exactly 5), area ${a}`);
  await pc(() => { const e = window.partcraft.editor; e.sel = new Set(e.sk.entities.filter((x) => x.type === 'line').map((x) => x.id)); e.host.changed(); e.draw(); });
  await menu('tool-sk-copy');
  await clickSk([5, -3]); await typeCoord('@30,0');
  s = await sk();
  ok(s.entities.filter((e) => e.type === 'line').length === 8 && near(Math.max(...(await xsOf())), 55, 1e-9), 'Copy to @30,0: a second rectangle, its far side at x = 55');
  await pc(() => { const e = window.partcraft.editor; const ids = e.sk.entities.filter((x) => x.type === 'line').slice(0, 4).map((x) => x.id); e.sel = new Set(ids); e.host.changed(); e.draw(); });
  await menu('tool-sk-rotate');
  await clickSk([5, -3]); await typeBox(90);
  s = await sk();
  const first = s.entities.filter((e) => e.type === 'line').slice(0, 4).flatMap((l) => [l.p1, l.p2]).map((id) => s.entities.find((q) => q.id === id));
  const fx = first.map((q) => q.x), fy = first.map((q) => q.y);
  ok(near(Math.max(...fx) - Math.min(...fx), 10, 1e-9) && near(Math.max(...fy) - Math.min(...fy), 20, 1e-9) && await solved(), 'Rotate 90° about its corner: now 10 wide and 20 high, still solving (Horizontal and Vertical swapped)');
  await pc(() => { const e = window.partcraft.editor; const ids = e.sk.entities.filter((x) => x.type === 'line').slice(4).map((x) => x.id); e.sel = new Set(ids); e.host.changed(); e.draw(); });
  await menu('tool-sk-scale');
  await clickSk([35, -3]); await typeBox(0.5);
  s = await sk();
  const second = s.entities.filter((e) => e.type === 'line').slice(4).flatMap((l) => [l.p1, l.p2]).map((id) => s.entities.find((q) => q.id === id)).map((q) => q.x);
  ok(near(Math.max(...second) - Math.min(...second), 10, 1e-9), 'Scale 0.5 about its corner: the copy is now 10 wide');
  await shot('part13-transform');

  console.log('\n== ORS4.23 split, points along, chain, open ends, relations');
  await freshSketch();
  await page.keyboard.press('l'); await clickSk([0, 0]); await clickSk([30, 0]); await clickSk([30, 20]); await escape(); await escape();
  await menu('tool-sk-split');
  await clickSk([12, 0]);
  s = await sk();
  ok(s.entities.filter((e) => e.type === 'line').length === 3 && await solved(), 'Split the bottom line at x = 12: three lines, still solving');
  await menu('tool-sk-divide');
  await clickSk([30, 10]); await typeBox(4);
  s = await sk();
  const onRight = s.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 30) < 1e-9 && [5, 10, 15].some((y) => Math.abs(e.y - y) < 1e-6));
  ok(onRight.length === 3, 'Points along the right line in 4 pieces: points at y = 5, 10, 15');
  await selectAt([20, 0]);
  await menu('sk-select-chain');
  ok((await pc(() => [...window.partcraft.editor.sel].filter((id) => window.partcraft.editor.sk.entities.find((e) => e.id === id)?.type === 'line').length)) === 3, 'Select chain from one piece: all three joined lines');
  await menu('sk-check-profile');
  ok(/2 open ends and 0 branches/.test(await status()), 'Check open ends: ' + await status());
  // two more lines that leave small gaps (drawn by clicks they would snap shut, so they arrive as a DXF would)
  await pc(() => { const w = window.partcraft, S = w.S; w.editor.host.commit('fixture', (sk) => { S.addLine(sk, [30.2, 20.1], [0, 20]); S.addLine(sk, [0, 20], [0, 0.15]); }); });
  await menu('sk-tie-ends');
  await typeBox(0.5);
  ok(/2 pairs/.test(await status()) && await solved(), 'Tie ends within 0.5: ' + await status());
  a = await area();
  ok(typeof a === 'number' && nearRel(a, 600, 1e-2), `the closed outline is a profile again (area ${a?.toFixed?.(3)}: the solver met each gap half way, so about 600)`);
  await freshSketch();
  await pc(() => { const w = window.partcraft, S = w.S; w.editor.host.commit('fixture', (sk) => { S.addLine(sk, [0, 0], [20, 0.00001]); S.addLine(sk, [20, 0.00001], [20, 10]); S.addLine(sk, [20, 10], [0, 10]); S.addLine(sk, [0, 10], [0, 0]); }); });
  await menu('sk-add-relations');
  ok(/Found 4 coincident, 2 horizontal, 2 vertical/.test(await status()), 'Add missing relations shows what it found first: ' + await status());
  ok((await sk()).constraints.length === 0, 'nothing is added by the preview');
  await menu('sk-add-relations');
  s = await sk();
  ok(s.constraints.length === 8 && await solved() && !(await pc(() => window.partcraft.S.profile(window.partcraft.editor.sk).error)), 'the second press adds all 8 as one step; it solves and is a profile');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  ok((await sk()).constraints.length === 0, 'one Undo takes all 8 away');
  await menu('sk-hide-relations');
  ok(/hidden/i.test(await status()), 'Hide relation symbols: ' + await status());
  await menu('sk-hide-relations');
  await shot('part13-check');

  // ------------------------------------------------------------------------------------------------ ORS4.24
  console.log('\n== ORS4.24 airfoils and formula curves');
  await freshSketch({ cx: 50, cy: 0, s: 4 });
  await menu('tool-airfoil');
  ok(/leading edge/i.test(await status()), 'NACA airfoil asks where the leading edge goes');
  await clickSk([0, 0]);
  await typeBox('0012'); await typeBox(100);
  s = await sk();
  a = await area();
  const exact = 1.2 * (0.2969 * 2 / 3 - 0.126 / 2 - 0.3516 / 3 + 0.2843 / 4 - 0.1036 / 5) * 10000;   // ∫ 2·y_t dx of the closed-edge 0012, chord 100
  ok(s.entities.filter((e) => e.type === 'spline').length === 1 && nearRel(a, exact, 2e-4) && await solved(), `NACA 0012, chord 100: one spline, area ${a?.toFixed?.(3)} (the formula's exact area ${exact.toFixed(3)}), solves`);
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const wing = await pc(() => ({ v: window.partcraft.regen.stats?.volume, d: window.partcraft.part.features.at(-1).depth }));
  ok(wing.v && nearRel(wing.v, a * wing.d, 1e-2), `extruded on the mesh kernel: ${wing.v?.toFixed(1)} mm³ (area × ${wing.d})`);
  await shot('part13-airfoil');
  await freshSketch({ cx: 50, cy: 0, s: 4 });
  await menu('tool-airfoil-file');
  const chooser = page.waitForEvent('filechooser');
  await clickSk([0, 0]);
  const fc = await chooser;
  const dat = 'test section\n' + Array.from({ length: 41 }, (_, i) => { const x = (1 + Math.cos(Math.PI * i / 20)) / 2, y = (i <= 20 ? 1 : -1) * 0.6 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4); return ` ${x.toFixed(6)} ${(i <= 20 ? y : -Math.abs(y)).toFixed(6)}`; }).join('\n') + '\n';
  await fc.setFiles({ name: 'section.dat', mimeType: 'text/plain', buffer: Buffer.from(dat) });
  await page.waitForTimeout(200);
  ok(/points read from section\.dat/.test(await status()), 'Airfoil from a file reads a Selig file the person picks: ' + await status());
  await typeBox(80);
  a = await area();
  ok(typeof a === 'number' && a > 0 && await solved(), `chord 80: a closed profile (area ${a?.toFixed?.(2)})`);
  await freshSketch();
  await menu('tool-formula');
  await clickSk([10, 0]);
  await typeBox('15*cos(t)'); await typeBox('15*sin(t)'); await typeBox('0, 360, 60');
  a = await area();
  s = await sk();
  let fsp = s.entities.find((e) => e.type === 'spline');
  ok(fsp?.formula?.x === '15*cos(t)' && nearRel(a, Math.PI * 225, 1e-3), `formula curve x = 15·cos t, y = 15·sin t: a closed curve of area ${a?.toFixed?.(3)} (π·15² = ${(Math.PI * 225).toFixed(3)}) that remembers its formula`);
  await pc((id) => { const e = window.partcraft.editor; e.setTool('select'); e.sel = new Set([id]); e.host.changed(); e.draw(); }, fsp.id);
  await menu('tool-formula');
  ok(/change the selected formula/i.test(await status()), 'with it selected, the Formula tool offers to change it');
  await clickSk([40, 20]);
  const pre = await page.inputValue('[data-dim-input]');
  ok(pre === '15*cos(t)', 'its box starts with the formula it has: ' + pre);
  await typeBox('25*cos(t)'); await typeBox('15*sin(t)'); await typeBox('0, 360, 60');
  a = await area();
  s = await sk();
  ok(s.entities.filter((e) => e.type === 'spline').length === 1 && nearRel(a, Math.PI * 375, 1e-3), `changed to x = 25·cos t: still one curve, now the ellipse 25 × 15 (area ${a?.toFixed?.(3)})`);
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 8 && /25\*cos\(t\)/.test(saved), 'saved as version 8 with its formula');
  await shot('part13-formula');

  console.log('\n== ORS4.24: an SVG drawing as sketch curves');
  await freshSketch({ cx: 40, cy: 20, s: 5 });
  await page.click('[data-sketch-menu] > summary');
  ok(await page.$('[data-sketch-menu] [data-cmd="tool-svg"]') !== null, 'Sketch More lists SVG drawing');
  await page.click('[data-sketch-menu] > summary');
  await menu('tool-svg');
  ok(/lower-left corner/i.test(await status()), 'SVG drawing asks where its corner goes: ' + await status());
  const svgChooser = page.waitForEvent('filechooser');
  await clickSk([5, 5]);
  const svgFc = await svgChooser;
  const svgText = '<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="30mm" viewBox="0 0 60 30"><rect width="60" height="30" rx="5"/>'
    + '<ellipse cx="30" cy="15" rx="10" ry="5" transform="rotate(20 30 15)"/><text x="2" y="2">label</text></svg>';
  await svgFc.setFiles({ name: 'plate.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svgText) });
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  const svgSaid = await status();
  ok(/plate\.svg/.test(svgSaid) && /60 × 30 mm/.test(svgSaid) && /left out/.test(svgSaid), 'its size is shown before it goes in, and the text left out is counted: ' + svgSaid);
  ok(await page.inputValue('[data-dim-input]') === '60', 'the width box starts at the file\'s own 60 mm');
  await typeBox(120);
  s = await sk();
  const svgSays = await status();
  const kinds = s.entities.reduce((m, e) => (m[e.type] = (m[e.type] || 0) + 1, m), {});
  ok(kinds.arc === 4 && kinds.line === 4 && kinds.spline === 4, `typed 120: 4 lines, 4 corner arcs and the turned ellipse as 4 exact pieces (${JSON.stringify(kinds)})`);
  ok(/2 closed loops/.test(svgSays) && /120 × 60 mm/.test(svgSays), 'the status says what came in: ' + svgSays);
  const svgPts = s.entities.filter((e) => e.type === 'point').map((p) => [p.x, p.y]);
  ok(near(Math.min(...svgPts.map((p) => p[0])), 5, 1e-9) && near(Math.min(...svgPts.map((p) => p[1])), 5, 1e-9), 'its lower-left corner is where it was clicked (5, 5)');
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const plate = await pc(() => ({ v: window.partcraft.regen.stats?.volume, d: window.partcraft.part.features.at(-1).depth }));
  const plateArea = 120 * 60 - (4 - Math.PI) * 100 - Math.PI * 20 * 10;
  ok(plate.v && nearRel(plate.v, plateArea * plate.d, 3e-3), `extruded on the mesh kernel with the ellipse as a hole: ${plate.v?.toFixed(1)} mm³ (exact ${(plateArea * plate.d).toFixed(1)})`);
  await shot('part13-svg');

  console.log('\n== ORS4.23: trim by dragging across pieces');
  await freshSketch({ cx: 15, cy: 0, s: 12 });
  for (const [a, b] of [[[0, 0], [30, 0]], [[10, -10], [10, 10]], [[20, -10], [20, 10]]]) {
    await page.keyboard.press('l');
    await clickSk(a); await clickSk(b); await escape(); await escape();
  }
  ok((await sk()).entities.filter((e) => e.type === 'line').length === 3, 'three lines drawn by clicks (a # shape)');
  await page.keyboard.press('t');
  ok(/drag across/i.test(await status()), 'Trim says a drag takes several pieces: ' + await status());
  {
    const pts = [[4, -3], [15, 3], [26, -3]];
    const [x0, y0] = await sk2page(pts[0]);
    await page.mouse.move(x0, y0); await page.mouse.down();
    for (let i = 1; i < pts.length; i++) {
      const [xa, ya] = await sk2page(pts[i - 1]), [xb, yb] = await sk2page(pts[i]);
      for (let k = 1; k <= 12; k++) await page.mouse.move(xa + (xb - xa) * k / 12, ya + (yb - ya) * k / 12);
    }
    await shot('part13-trim-drag');
    await page.mouse.up(); await page.waitForTimeout(120);
  }
  s = await sk();
  const trimLines = s.entities.filter((e) => e.type === 'line').map((l) => { const P = (id) => { const p = s.entities.find((q) => q.id === id); return [p.x, p.y]; }; return [P(l.p1), P(l.p2)]; });
  const hLine = trimLines.filter(([p, q]) => Math.abs(p[1]) < 1e-9 && Math.abs(q[1]) < 1e-9);
  ok(/Trimmed 4 pieces/.test(await status()) && hLine.length === 1 && near(Math.min(hLine[0][0][0], hLine[0][1][0]), 10, 1e-6) && near(Math.max(hLine[0][0][0], hLine[0][1][0]), 20, 1e-6),
    'one drag across four pieces trims them all; the horizontal line keeps 10…20: ' + await status());
  ok(trimLines.filter(([p, q]) => Math.abs(p[0] - q[0]) < 1e-9).every(([p, q]) => Math.max(p[1], q[1]) < 1e-6), 'the upright lines keep their lower halves');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  ok((await sk()).entities.filter((e) => e.type === 'line').length === 3, 'one Undo brings all four pieces back');

  console.log('\n== ORS4.23: change the plane of a sketch that is already used');
  await freshSketch({ cx: 15, cy: 10, s: 6 });
  await page.keyboard.press('r'); await clickSk([0, 0]); await clickSk([30, 20]); await escape();
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const before = await pc(() => ({ v: window.partcraft.regen.stats.volume, bb: window.partcraft.regen.stats.bbox, n: window.partcraft.part.features.length }));
  const skId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'sketch').id);
  await page.click(`.pc-tree [data-id="${skId}"]`); await page.waitForTimeout(150);
  await tool('sketch');   // Sketch with a sketch selected opens it
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await menu('sketch-replane');
  ok(/new plane or flat face/i.test(await status()) && await pc(() => window.partcraft.mode === 'model'), 'Change the sketch plane leaves the sketch and asks for the new plane: ' + await status());
  await page.click('[data-plane="front"]'); await built();
  const after = await pc((id) => ({ plane: window.partcraft.part.features.find((f) => f.id === id).plane, v: window.partcraft.regen.stats.volume, bb: window.partcraft.regen.stats.bbox, n: window.partcraft.part.features.length }), skId);
  const ext = (b) => b.max.map((v, i) => +(v - b.min[i]).toFixed(6));
  ok(after.plane?.kind === 'base' && after.plane.name === 'front' && after.n === before.n, 'the sketch is now on the front plane; no feature was added or lost');
  ok(nearRel(after.v, before.v, 1e-9) && JSON.stringify(ext(after.bb).sort()) === JSON.stringify(ext(before.bb).sort()) && JSON.stringify(ext(after.bb)) !== JSON.stringify(ext(before.bb)),
    `its extrude follows it: same volume ${after.v?.toFixed(3)}, the box turned (${ext(before.bb).join(' × ')} → ${ext(after.bb).join(' × ')})`);
  ok(/now on/i.test(await status()), 'the status says where it is now: ' + await status());
  await page.keyboard.press('Control+z'); await built();
  ok((await pc((id) => window.partcraft.part.features.find((f) => f.id === id).plane.name, skId)) === 'top', 'one Undo puts it back on the top plane');
  await shot('part13-replane');

  console.log('\n== ORS4.23: replace a sketch');
  await freshSketch({ cx: 15, cy: 10, s: 6 });
  await page.keyboard.press('r'); await clickSk([0, 0]); await clickSk([30, 20]); await escape();
  await tool('exit-sketch'); await built();
  await page.click('[data-plane="top"]'); await tool('sketch'); await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await page.keyboard.press('c'); await clickSk([10, 10]); await clickSk([15, 10]); await escape();
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const rp = await pc(() => { const F = window.partcraft.part.features; const sks = F.filter((f) => f.type === 'sketch'); const ex = F.find((f) => f.type === 'extrude'); return { a: sks[0].id, b: sks[1].id, ex: ex.id, uses: ex.sketch, d: ex.depth, v: window.partcraft.regen.stats.volume }; });
  ok(rp.uses === rp.b && nearRel(rp.v, Math.PI * 25 * rp.d, 2e-3), `the extrude is made from the second sketch (a circle of r 5: ${rp.v.toFixed(2)} mm³)`);
  await page.click(`.pc-tree [data-id="${rp.b}"]`); await page.waitForTimeout(150);
  await tool('sketch'); await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await menu('sketch-replace');
  await page.waitForSelector('dialog[open] button[data-key^="s:"]');
  ok((await page.$$('dialog[open] button[data-key^="s:"]')).length === 1, 'Replace this sketch offers the one sketch that comes before the extrude');
  await page.click(`dialog[open] button[data-key="s:${rp.a}"]`); await built();
  const rp2 = await pc((ex) => ({ uses: window.partcraft.part.features.find((f) => f.id === ex).sketch, v: window.partcraft.regen.stats.volume, n: window.partcraft.part.features.length }), rp.ex);
  ok(rp2.uses === rp.a && nearRel(rp2.v, 30 * 20 * rp.d, 1e-9) && rp2.n === 3, `the extrude now uses the rectangle (${rp2.v.toFixed(2)} mm³ = 30 × 20 × ${rp.d}); both sketches stay: ` + await status());
  await page.keyboard.press('Control+z'); await built();
  ok((await pc((ex) => window.partcraft.part.features.find((f) => f.id === ex).sketch, rp.ex)) === rp.b, 'one Undo gives the extrude its old sketch back');

  console.log('\n== ORS4.23: spline points and end directions');
  await freshSketch({ cx: 30, cy: 5, s: 8 });
  await page.keyboard.press('b');
  for (const p of [[0, 0], [20, 10], [40, 0], [60, 10]]) await clickSk(p);
  await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  s = await sk();
  const spl = s.entities.find((e) => e.type === 'spline');
  ok(spl && spl.kind === 'fit' && spl.pts.length === 4, 'a fit-point spline drawn through four clicks');
  const onCurve = await pc((id) => { const w = window.partcraft, S = w.S, e = w.part.features.find((x) => x.id === w.editing).sketch; const sp = S.byId(e, id); const pts = S.tessSpline(e, sp, 64); return pts[Math.round(pts.length / 2)]; }, spl.id);
  await menu('tool-spline-point');
  ok(/where the new point goes/i.test(await status()), 'Add spline point asks for a click on a spline');
  await clickSk(onCurve);
  s = await sk();
  ok(s.entities.find((e) => e.id === spl.id).pts.length === 5 && /still passes/i.test(await status()), 'a click on it adds a fifth fit point: ' + await status());
  await menu('tool-spline-end');
  await clickSk([0.5, 0.2]);
  await typeBox('90');
  s = await sk();
  ok(near(s.entities.find((e) => e.id === spl.id).a0, Math.PI / 2, 1e-12) && /90°/.test(await status()), 'Spline end direction near its start, typed 90: it leaves straight up: ' + await status());

  console.log('\n== PERF.55: the exact kernel\'s worker gets every text group');
  {
    const cat = await page.evaluate(async () => {
      const src = [...document.scripts].map((x) => x.src).find((u) => /\/partcraft\/[^/]+\/partcraft\.js/.test(u));
      const m = await import(new URL('exact-client.js', src).href);
      const c = m.pageCatalog(), tag = JSON.parse(document.getElementById('cc-lang')?.textContent || 'null');
      return { n: c ? Object.keys(c.strings).length : 0, tagN: tag?.strings ? Object.keys(tag.strings).length : 0, deferred: tag?.deferred ? Object.keys(tag.deferred).length : 0, kernel: c ? Object.keys(c.strings).filter((k) => k.startsWith('kernel.')).length : 0, locale: c?.locale };
    });
    ok(cat.n > 0 && cat.n >= cat.tagN && cat.kernel > 0 && cat.locale, `pageCatalog() hands the worker ${cat.n} strings (the page tag has ${cat.tagN}, ${cat.deferred} deferred groups; ${cat.kernel} kernel.* keys)`);
  }

  // excused: two hourly limits every test page load spends (the shared test admin's Library connect, the hardware report's 30 an hour per network)
  const onlyLibrary = limited.length > 0 && limited.every((u) => u === '/api/library/connect-auto' || u === '/api/v1/hardware');
  const left = h.problems.filter((m) => !(onlyLibrary && /status of 429/.test(m)));
  if (limited.length) console.log('  note 429 answers from: ' + [...new Set(limited)].join(', '));
  ok(left.length === 0, 'no console errors' + (left.length ? ': ' + left.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/part-13/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
