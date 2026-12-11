#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-define.mjs — MW.233 by real clicks and keys: (1) a DXF outline of 12 lines and 4 arcs, Fully define, Accept, one
 * Undo; (2) a rough rectangle with Auto relations off and the offer when the sketch is finished, and the setting that stops it;
 * (3) Perpendicular between a line and a circle (dragged) and a spline; (4) an Offset made a reference by right-click, then a
 * distance of 8; (5) save and open again.
 *   node tools/partcraft-test/browser-sketch-define.mjs [--state …] [--out dir]   (also run from browser-sketch-tools.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

function outlineDxf() {
  const L = (x0, y0, x1, y1) => [[0, 'LINE'], [8, 'A'], [10, x0], [20, y0], [11, x1], [21, y1]];
  const A = (cx, cy, r, a0, a1) => [[0, 'ARC'], [8, 'A'], [10, cx], [20, cy], [40, r], [50, a0], [51, a1]];
  const notch = (y, d) => [...L(8, y, 40, y), ...L(40, y, 40, y + d), ...L(40, y + d, 60, y + d), ...L(60, y + d, 60, y), ...L(60, y, 92, y)];
  const ents = [...notch(0, 6), ...A(92, 8, 8, 270, 0), ...L(100, 8, 100, 52), ...A(92, 52, 8, 0, 90), ...notch(60, -6), ...A(8, 52, 8, 90, 180), ...L(0, 52, 0, 8), ...A(8, 8, 8, 180, 270)];
  return [['HEADER', [[9, '$INSUNITS'], [70, 4]]], ['ENTITIES', ents]].map(([n, g]) => [[0, 'SECTION'], [2, n], ...g, [0, 'ENDSEC']].map(([c, v]) => String(c).padStart(3) + '\n' + v).join('\n')).join('\n') + '\n  0\nEOF\n';
}

export async function run(h) {
  const { page, ok, pc, tool, shot, near, built } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const SP = await import(path.join(DEV, 'sketch-spline.js'));
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p, opts) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y, opts); await page.waitForTimeout(60); };
  const typeIn = async (v) => { await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.fill('[data-dim-input]', String(v)); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(150); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editing ? window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch : window.partcraft.part.features.at(-1).sketch)));
  const status = () => page.textContent('[data-status]');
  const solve = () => pc(() => ({ status: window.partcraft.lastSolve.status, dof: window.partcraft.lastSolve.dof, bad: window.partcraft.lastSolve.conflicts.length + window.partcraft.lastSolve.redundant.length }));
  const more = async (cmd) => { await page.click('[data-sketch-menu] > summary'); await page.click(`[data-sketch-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(100); };
  const places = (sk) => sk.entities.filter((e) => e.type === 'point' || e.type === 'circle').map((e) => (e.type === 'point' ? [e.x, e.y] : [e.r])).flat();
  const worst = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const fresh = async () => {
    if ((await pc(() => window.partcraft.mode)) === 'sketch') await tool('exit-sketch');
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  };
  const openSketch = async () => {
    await page.click('[data-plane="front"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 15, s: 6 }));
  };

  console.log('\n== MW.233: a DXF outline, Fully define, one Undo');
  await fresh();
  await page.setInputFiles('[data-file]', { name: 'outline.dxf', mimeType: 'application/dxf', buffer: Buffer.from(outlineDxf()) });
  await page.waitForSelector('[data-dxf-import]');
  await page.click('dialog[open] button[data-key="ok"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features[0].id));
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  let sk = await sketch();
  const was = places(sk), had = sk.constraints.length;
  ok(sk.entities.filter((e) => e.type === 'line').length === 12 && sk.entities.filter((e) => e.type === 'arc').length === 4 && had === 0, `imported: 12 lines, 4 arcs, ${had} relations`);
  await more('sk-fully-define');
  await page.waitForSelector('.pc-define');
  const nr = await page.$$eval('[data-define-list="relations"] li', (n) => n.length), nd = await page.$$eval('[data-define-list="dimensions"] li', (n) => n.length);
  const dofLine = await page.textContent('[data-define-dof]');
  ok(nr > 20 && nd > 3 && /36 now, 0 after/.test(dofLine), `the dialog lists ${nr} relations and ${nd} dimensions: "${dofLine}"`);
  await shot('define-dialog');
  await page.click('dialog[open] button[data-key="ok"]');
  await page.waitForTimeout(250);
  sk = await sketch();
  let s = await solve();
  ok(s.status === 'full' && s.dof === 0 && !s.bad && sk.constraints.length === nr + nd, `Accept: fully defined, ${sk.constraints.length} added`);
  ok(worst(was, places(sk)) <= 1e-6, `nothing moved (${worst(was, places(sk)).toExponential(1)})`);
  ok(/fully defined/.test(await status()), 'status: ' + (await status()));
  await shot('define-done');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  ok((await sketch()).constraints.length === 0, 'one Undo removes all of it');
  // Straighten and tolerances are there, and Cancel adds nothing
  await more('sk-fully-define');
  await page.waitForSelector('.pc-define');
  await page.click('.pc-define-tols > summary');
  ok(await page.isVisible('[data-define-straighten]') && await page.isVisible('[data-define-tol="angle"]'), 'Straighten and the tolerance fields are in the dialog');
  await page.uncheck('[data-define-list="dimensions"] li:last-child input');
  ok(/Not fully defined: 1 stay free/.test(await page.textContent('[data-define-dof]')), 'a dimension unticked: ' + (await page.textContent('[data-define-dof]')));
  await page.click('dialog[open] button[data-key="cancel"]');
  await page.waitForTimeout(150);
  ok((await sketch()).constraints.length === 0, 'Cancel adds nothing');

  console.log('\n== MW.233: the offer when a rough rectangle is finished');
  await fresh();
  await pc(() => { window.partcraft.editor.autoRelations = false; });
  const rough = async () => {
    await openSketch();
    await page.keyboard.press('l');
    for (const [a, b] of [[[0, 0], [40, 3]], [[40, 3], [38, 25]], [[38, 25], [-2, 22]], [[-2, 22], [0, 0]]]) { await clickSk(a); await clickSk(b); await page.keyboard.press('Escape'); await page.keyboard.press('l'); }
    await page.keyboard.press('s');
  };
  await rough();
  ok((await sketch()).constraints.length === 0, 'drawn with Auto relations off: no relations');
  await tool('exit-sketch');
  await page.waitForTimeout(200);
  ok(await page.isVisible('[data-define-offer]'), 'finishing it shows the offer: ' + (await page.textContent('[data-define-offer]').catch(() => '')));
  await shot('define-offer');
  await page.click('[data-define-yes]');
  await page.waitForSelector('.pc-define');
  ok((await pc(() => window.partcraft.mode)) === 'sketch', 'the offer opens the sketch and the list');
  await page.click('dialog[open] button[data-key="ok"]');
  await page.waitForTimeout(250);
  s = await solve();
  ok(s.status === 'full' && !s.bad, 'the rough rectangle is fully defined');
  await tool('exit-sketch');
  await page.waitForTimeout(150);
  ok(!(await page.$('[data-define-offer]')), 'a fully defined sketch brings no offer');
  // the setting off, by its checkbox
  await page.click('[data-settings-open]');
  await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  const box = 'label:has(input[name="pcOfferDefine"])';
  // Settings shows one section at a time: pick the section in the list on the left, as a person does
  await page.evaluate((sel) => {
    const set = document.querySelector(sel).closest('[data-settings-pane] > *');
    [...document.querySelectorAll('dialog[data-app-settings] .shell-sec-nav button')].find((x) => x.ccSet === set)?.setAttribute('data-test-sec', '');
  }, box);
  if (await page.$('dialog[data-app-settings] [data-test-sec]')) await page.click('dialog[data-app-settings] [data-test-sec]');
  ok(await page.isVisible(box) && await page.isChecked('input[name="pcOfferDefine"]'), 'Settings has "Offer Fully define when a sketch is finished", on at the start');
  await shot('define-setting');
  await page.click(box);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await fresh();
  await rough();
  await tool('exit-sketch');
  await page.waitForTimeout(250);
  ok(!(await page.$('[data-define-offer]')), 'with the setting off there is no offer');
  await pc(() => { const k = 'partcraft.settings', v = JSON.parse(localStorage.getItem(k) || '{}'); v.offerDefine = true; localStorage.setItem(k, JSON.stringify(v)); window.partcraft.settings.offerDefine = true; window.partcraft.editor.autoRelations = true; });

  console.log('\n== MW.233: Perpendicular to a circle and a spline');
  await fresh();
  await openSketch();
  await page.keyboard.press('c');
  await clickSk([10, 10]); await clickSk([20, 10]);
  await page.keyboard.press('l');
  await clickSk([20, 10]); await clickSk([30, 20]); await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  sk = await sketch();
  const circle = sk.entities.find((e) => e.type === 'circle'), line = sk.entities.find((e) => e.type === 'line');
  ok(sk.constraints.some((c) => c.type === 'coincident' && c.refs.includes(circle.id)), 'the line ends on the circle (snapped)');
  const mid = (sk2, l) => { const a = S.pointXY(sk2, l.p1), b = S.pointXY(sk2, l.p2); return [a[0] + 0.55 * (b[0] - a[0]), a[1] + 0.55 * (b[1] - a[1])]; };
  await clickSk(mid(sk, line));
  await page.keyboard.down('Shift'); await clickSk([10 - 7.0710678, 10 + 7.0710678]); await page.keyboard.up('Shift');
  const perpBtn = page.locator('.pc-actions button', { hasText: 'Perpendicular' });
  ok(await perpBtn.count() === 1, 'the panel offers Perpendicular for the picked line and circle');
  await perpBtn.click();
  await page.waitForTimeout(200);
  sk = await sketch();
  const off = (sk2) => { const l = sk2.entities.find((e) => e.id === line.id), a = S.pointXY(sk2, l.p1), b = S.pointXY(sk2, l.p2), c = S.pointXY(sk2, circle.c); return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]); };
  ok(sk.constraints.some((c) => c.type === 'perpendicular') && off(sk) < 1e-7, `the line points at the center (${off(sk).toExponential(1)} off)`);
  const c0 = S.pointXY(sk, circle.c);
  const [x0, y0] = await sk2page(c0), [x1, y1] = await sk2page([c0[0] + 4, c0[1] - 7]);
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(200);
  sk = await sketch();
  const c1 = S.pointXY(sk, circle.c);
  ok(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 3 && off(sk) < 1e-7, `the circle dragged to ${c1.map((v) => v.toFixed(2))}: the line still points at its center`);
  ok(await page.locator('.pc-list li', { hasText: 'Perpendicular: ' }).count() >= 1 || await page.locator('.pc-list li span', { hasText: 'Perpendicular' }).count() >= 1, 'the relations list names it');
  await shot('define-perp-circle');

  await fresh();
  await openSketch();
  await page.keyboard.press('b');
  for (const q of [[0, 0], [12, 10], [26, 7], [40, 16]]) await clickSk(q);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  sk = await sketch();
  const spl = sk.entities.find((e) => e.type === 'spline');
  const bs = S.splineCurve(sk, spl), [lo, hi] = SP.domain(bs), q = SP.pointAt(bs, lo + 0.4 * (hi - lo));
  await page.keyboard.press('l');
  await clickSk(q); await clickSk([q[0] + 8, q[1] - 14]); await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  sk = await sketch();
  const ln = sk.entities.find((e) => e.type === 'line');
  await clickSk(mid(sk, ln));
  const b2 = S.splineCurve(sk, spl), at = SP.pointAt(b2, lo + 0.75 * (hi - lo));
  await page.keyboard.down('Shift'); await clickSk(at); await page.keyboard.up('Shift');
  await page.locator('.pc-actions button', { hasText: 'Perpendicular' }).click();
  await page.waitForTimeout(250);
  const normal = (sk2) => {
    const l = sk2.entities.find((e) => e.id === ln.id), a = S.pointXY(sk2, l.p1), b = S.pointXY(sk2, l.p2), curve = S.splineCurve(sk2, sk2.entities.find((e) => e.id === spl.id));
    const u = SP.closestParam(curve, a), t = SP.derivsAt(curve, u, 1)[1], on = SP.pointAt(curve, u);
    return [Math.abs((b[0] - a[0]) * t[0] + (b[1] - a[1]) * t[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(...t)), Math.hypot(on[0] - a[0], on[1] - a[1])];
  };
  sk = await sketch();
  ok(sk.constraints.some((c) => c.type === 'perpendicular') && normal(sk).every((v) => v < 1e-6), `spline: the line is normal where it touches (${normal(sk).map((v) => v.toExponential(1))})`);
  const p1 = S.pointXY(sk, spl.pts[2]);
  const [sx, sy] = await sk2page(p1), [tx, ty] = await sk2page([p1[0] + 2, p1[1] + 6]);
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(tx, ty, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(250);
  sk = await sketch();
  ok(Math.hypot(S.pointXY(sk, spl.pts[2])[0] - p1[0], S.pointXY(sk, spl.pts[2])[1] - p1[1]) > 2 && normal(sk).every((v) => v < 1e-6), 'the spline reshaped by a drag: still normal');
  await shot('define-perp-spline');

  console.log('\n== MW.233: a reference Offset, then a distance of 8; save and open');
  await fresh();
  await openSketch();
  await page.keyboard.press('r');
  await clickSk([0, 0]); await clickSk([40, 24]);
  await more('tool-offset');
  await clickSk([20, 0]);
  await clickSk([20, -6]);
  await typeIn(5);
  sk = await sketch();
  const master = sk.constraints.find((c) => c.type === 'offset');
  ok(!!master && near(master.value, 5, 1e-9), 'offset by 5');
  await page.keyboard.press('s');
  const label = () => pc((id) => { const e = window.partcraft.editor, b = e.dimBoxes.find((q) => q.id === id), r = e.canvas.getBoundingClientRect(); return [r.left + b.x + b.w / 2, r.top + b.y + b.h / 2]; }, master.id);
  await page.mouse.click(...await label(), { button: 'right' });
  await page.waitForSelector('.pc-dimmenu [data-dim-toggle]');
  ok((await page.textContent('.pc-dimmenu')).includes('Make reference'), 'right-click on the Offset dimension: Make reference');
  await shot('define-offset-menu');
  await page.click('.pc-dimmenu [data-dim-toggle]');
  await page.waitForTimeout(250);
  sk = await sketch();
  const text = () => pc(async (id) => { const m = await import('/assets/apps/partcraft/dev/sketchview.js'); const sk2 = window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch; return m.dimGeometry(sk2, sk2.constraints.find((c) => c.id === id)).text; }, master.id).catch(() => null);
  ok(sk.constraints.find((c) => c.id === master.id).driven === true, 'it is a reference now');
  const link = sk.constraints.filter((c) => c.type === 'offsetlink').length;
  // the source bottom line and its copy
  const [srcId, copyId] = master.refs;
  const ymid = (id) => { const l = sk.entities.find((e) => e.id === id); const a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return [(a[0] + b[0]) / 2 + 4, (a[1] + b[1]) / 2]; };
  const srcBefore = places({ entities: sk.entities.filter((e) => e.type === 'point' && sk.entities.some((l) => l.id === srcId && (l.p1 === e.id || l.p2 === e.id))) });
  await page.keyboard.press('d');
  await clickSk(ymid(srcId)); await clickSk(ymid(copyId)); await clickSk([34, -2.5]);
  await typeIn(8);
  await page.keyboard.press('s');
  sk = await sketch();
  const gaps = sk.constraints.filter((c) => c.type === 'offset' || c.type === 'offsetlink').map((c) => S.measure(sk, 'distance', c.refs).value);
  const ref = sk.constraints.find((c) => c.id === master.id);
  ok(link === 3 && gaps.length === 4 && gaps.every((g) => near(g, 8, 1e-7)) && near(ref.value, 8, 1e-7), `distance 8 between a source line and its copy: the whole copy is at 8 (${gaps.map((g) => +g.toFixed(6))}), the reference reads ${ref.value.toFixed(6)}`);
  const srcAfter = places({ entities: sk.entities.filter((e) => e.type === 'point' && sk.entities.some((l) => l.id === srcId && (l.p1 === e.id || l.p2 === e.id))) });
  ok(worst(srcBefore, srcAfter) < 1e-9, 'the source did not move');
  const shown = await text();
  ok(shown === null || shown === '(8)', 'it shows ' + shown);
  await shot('define-offset-8');
  s = await solve();
  ok(!s.bad, 'not over defined');
  await page.mouse.click(...await label(), { button: 'right' });
  await page.click('.pc-dimmenu [data-dim-toggle]');
  await page.waitForTimeout(250);
  ok((await sketch()).constraints.find((c) => c.id === master.id).driven === true && /already set/.test(await status()), 'Make driving beside the 8 is refused: ' + (await status()));

  // save, reopen
  const json = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(json).version === 31, 'the part file says version 31');
  await fresh();
  await page.setInputFiles('[data-file]', { name: 'define.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features[0].id));
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  const back = await sketch();
  const bm = back.constraints.find((c) => c.type === 'offset');
  ok(bm.driven === true && near(bm.value, 8, 1e-7) && back.constraints.length === sk.constraints.length, 'opened again: the reference (8) and every relation kept');
  await tool('exit-sketch');
  ok(h.problems.length === 0, 'define: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
