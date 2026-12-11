#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-fillet.mjs — the sketch Fillet on arcs, circles and elliptical arcs (0.14 MW.197) in headless Chromium, by real
 * clicks and keys: line + arc (radius 500 refused, radius 3, the line's far end dragged), two arcs, an elliptical arc, two lines,
 * extrude (volume = outline area × depth), save + reload, line + circle.
 *   node tools/partcraft-test/browser-sketch-fillet.mjs [--out dir]      (also run from browser-sketch-tools.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot, near, nearRel } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(60); };
  const typeIn = async (v) => { await page.waitForSelector('[data-dim-input]:not([hidden])'); await page.fill('[data-dim-input]', String(v)); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(120); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editing ? window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch : window.partcraft.part.features.at(-1).sketch)));
  const status = () => page.textContent('[data-status]');
  const key = (k) => page.keyboard.press(k);
  const view = (v) => pc((v) => window.partcraft.editor.setView(v), v);
  const openSketch = async (plane, v) => {
    await page.click(`[data-plane="${plane}"]`);
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await view(v);
  };
  const line = async (a, b) => { await key('l'); await clickSk(a); await clickSk(b); await key('Escape'); };
  const arc = async (c, s, e) => { await key('a'); await clickSk(c); await clickSk(s); await clickSk(e); };
  const arcs = (sk) => sk.entities.filter((e) => e.type === 'arc');
  const radiusDim = (sk, id) => sk.constraints.find((k) => k.type === 'radius' && k.refs[0] === id);
  /** Distance from the round's centre to what it should touch, less what it should be. */
  const gapLine = (sk, f, l) => { const c = S.pointXY(sk, f.c), a = S.pointXY(sk, l.p1), b = S.pointXY(sk, l.p2); return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) - S.radiusOf(sk, f); };
  const gapRound = (sk, f, o) => { const d = Math.hypot(...[0, 1].map((i) => S.pointXY(sk, f.c)[i] - S.pointXY(sk, o.c)[i])), R = S.radiusOf(sk, o), r = S.radiusOf(sk, f); return Math.min(Math.abs(d - (R + r)), Math.abs(d - Math.abs(R - r))); };

  console.log('\n== sketch fillet on curves: line and arc');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await openSketch('front', { cx: 30, cy: 20, s: 12 });
  await line([10, 10], [40, 10]);
  await arc([10, 10], [40, 10], [10, 40]);
  await line([10, 40], [10, 10]);
  let sk = await sketch();
  const [bottom] = sk.entities.filter((e) => e.type === 'line'), [base] = arcs(sk);
  ok(bottom && base && near(S.radiusOf(sk, base), 30, 1e-6), 'a quarter disc drawn: line, arc of radius 30, line');
  await key('f');
  ok(/click a corner, or click the two curves/i.test(await status()), 'F: the status says to click a corner or the two curves');
  await clickSk([36, 10]);
  ok(/second curve/i.test(await status()), 'after the line: it asks for the second curve');
  await clickSk([39.66, 14.48]);
  const before = JSON.stringify(await sketch());
  await typeIn(500);
  ok(/does not fit|no round/i.test(await status()) && JSON.stringify(await sketch()) === before, `radius 500 is refused in words, nothing changes ("${(await status()).trim()}")`);
  await clickSk([36, 10]); await clickSk([39.66, 14.48]);
  await typeIn(3);
  sk = await sketch();
  const f1 = arcs(sk).at(-1);
  const cx = 10 + Math.sqrt(27 * 27 - 9);
  ok(arcs(sk).length === 2 && near(S.pointXY(sk, f1.c)[0], cx, 1e-6) && near(S.pointXY(sk, f1.c)[1], 13, 1e-6) && radiusDim(sk, f1.id)?.value === 3, `radius 3: a round centred (${S.pointXY(sk, f1.c).map((v) => v.toFixed(6))}), radius dimension 3`);
  ok(near(S.pointXY(sk, sk.entities.find((e) => e.id === bottom.id).p2)[0], cx, 1e-6) && sk.constraints.filter((k) => k.type === 'tangent' && k.refs.includes(f1.id)).length === 2, 'the line is trimmed to the round; two tangent relations');
  ok((await pc(() => window.partcraft.lastSolve.status)) !== 'over', 'not over defined');
  await shot('fillet-line-arc');
  // drag the line's far end
  await key('s');
  {
    const [x0, y0] = await sk2page([10, 10]), [x1, y1] = await sk2page([7, 8]);
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2); await page.mouse.move(x1, y1); await page.mouse.up(); await page.waitForTimeout(150);
  }
  sk = await sketch();
  const b2 = sk.entities.find((e) => e.id === bottom.id), g1 = sk.entities.find((e) => e.id === f1.id), base2 = sk.entities.find((e) => e.id === base.id);
  const far = S.pointXY(sk, b2.p1);
  ok(Math.hypot(far[0] - 10, far[1] - 10) > 0.5 && near(gapLine(sk, g1, b2), 0, 1e-6) && gapRound(sk, g1, base2) < 1e-6 && near(S.radiusOf(sk, g1), 3, 1e-6), `dragged the line's far end to (${far.map((v) => v.toFixed(2))}): the round is still radius 3 and tangent to both`);

  console.log('\n== sketch fillet on curves: two arcs, an elliptical arc, two lines');
  await view({ cx: 70, cy: 20, s: 12 });
  await arc([60, 25], [66, 17], [66, 33]);
  await arc([72, 25], [66, 33], [66, 17]);
  sk = await sketch();
  const [lensA, lensB] = arcs(sk).slice(-2);
  await key('f');
  await clickSk([69.4, 28.4]); await clickSk([62.6, 28.4]);
  await typeIn(3);
  sk = await sketch();
  const f2 = arcs(sk).at(-1);
  ok(near(S.pointXY(sk, f2.c)[0], 66, 1e-6) && near(S.pointXY(sk, f2.c)[1], 25 + Math.sqrt(13), 1e-6) && near(S.radiusOf(sk, f2), 3, 1e-6) && gapRound(sk, f2, sk.entities.find((e) => e.id === lensA.id)) < 1e-6 && gapRound(sk, f2, sk.entities.find((e) => e.id === lensB.id)) < 1e-6, `two arcs: round centred (${S.pointXY(sk, f2.c).map((v) => v.toFixed(6))}), tangent to both`);
  await view({ cx: 20, cy: -35, s: 12 });
  await key('s');
  await page.click('[data-sketch-menu] > summary');
  await page.click('[data-sketch-menu] [data-cmd="tool-ellipse-arc"]');
  for (const p of [[10, -40], [30, -40], [10, -30], [30, -40], [10, -30]]) await clickSk(p);
  await line([10, -40], [30, -40]);
  await line([10, -30], [10, -40]);
  sk = await sketch();
  const el = sk.entities.find((e) => e.type === 'ellipse'), under = sk.entities.filter((e) => e.type === 'line').at(-2);
  await key('f');
  await clickSk([26, -40]); await clickSk([28.79, -36.57]);
  await typeIn(2);
  sk = await sketch();
  const f3 = arcs(sk).at(-1), el2 = sk.entities.find((e) => e.id === el?.id), u2 = sk.entities.find((e) => e.id === under?.id);
  const tip = el2 ? S.pointXY(sk, el2.s) : [0, 0];
  const onRound = el2 ? Math.hypot(tip[0] - S.pointXY(sk, f3.c)[0], tip[1] - S.pointXY(sk, f3.c)[1]) : 0;
  ok(el2 && [f3.s, f3.e].includes(el2.s) && tip[1] > -40 && tip[0] < 30 && near(onRound, 2, 1e-6) && near(gapLine(sk, f3, u2), 0, 1e-6) && sk.constraints.some((k) => k.type === 'tangent' && k.refs.includes(el.id) && k.refs.includes(f3.id)), `elliptical arc and line, radius 2: the arc now ends at the tangent point (${tip.map((v) => v.toFixed(4))}), tangent relation added`);
  await view({ cx: 50, cy: -35, s: 12 });
  await key('r'); await clickSk([45, -45]); await clickSk([65, -30]);
  await key('f');
  await clickSk([65, -30]);
  await typeIn(4);
  sk = await sketch();
  const f4 = arcs(sk).at(-1);
  ok(near(S.pointXY(sk, f4.c)[0], 61, 1e-9) && near(S.pointXY(sk, f4.c)[1], -34, 1e-9), 'two lines, corner clicked: the two-line fillet as before (centre (61, −34))');
  await shot('fillet-ellipse-lines');
  ok((await pc(() => window.partcraft.lastSolve.status)) !== 'over' && (await pc(() => window.partcraft.lastSolve.conflicts.length)) === 0, 'no conflicts, not over defined');

  await view({ cx: 100, cy: -35, s: 12 });
  await line([90, -40], [105, -40]);
  await arc([90, -40], [105, -40], [90, -25]);
  await line([90, -25], [90, -40]);
  const n0 = arcs(await sketch()).length;
  await key('f'); await clickSk([105, -40]); await typeIn(3);
  sk = await sketch();
  ok(arcs(sk).length === n0 + 1 && near(S.pointXY(sk, arcs(sk).at(-1).c)[1], -37, 1e-6), 'line and arc: a click on the corner point itself rounds it');
  console.log('\n== sketch fillet on curves: extrude, save and reload');
  await tool('exit-sketch');
  await tool('extrude');
  await built();
  sk = await pc(() => window.partcraft.part.features[0].sketch);
  const prof = S.profile(sk, 2048);
  const area = prof.error ? 0 : prof.loops.reduce((a, l) => a + Math.abs(S.loopArea(l)), 0);
  const st = await pc(() => window.partcraft.regen.stats);
  const ex = await pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude'));
  ok(!prof.error && prof.loops.length === 5 && st && nearRel(st.volume, area * ex.depth, 2e-3), `extruded: five outlines with their rounds, volume ${st?.volume?.toFixed(2)} = area × depth ${(area * ex.depth).toFixed(2)}`);
  await shot('fillet-extruded');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'rounds.partcraft.json'), text);
  await built();
  const again = await pc(() => window.partcraft.part.features[0].sketch);
  const vol2 = await pc(() => window.partcraft.regen.stats?.volume);
  // opening may list the same things in another order (points first), so compare by id with the fields in one order
  const canon = (x) => JSON.stringify(['entities', 'constraints'].map((k) => x[k].map((o) => JSON.stringify(Object.fromEntries(Object.entries(o).sort()))).sort()));
  ok(canon(again) === canon(sk) && near(vol2, st.volume, 1e-6), `saved, page reloaded, opened: every curve, point and relation unchanged, volume ${vol2?.toFixed(2)}`);

  console.log('\n== sketch fillet on curves: line and circle');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await openSketch('front', { cx: 100, cy: 28, s: 12 });
  await key('c'); await clickSk([95, 35]); await clickSk([103, 35]);
  await line([80, 20], [120, 20]);
  await key('f');
  await clickSk([110, 20]); await clickSk([100.66, 29.34]);
  await typeIn(5);
  sk = await sketch();
  const circ = sk.entities.find((e) => e.type === 'circle'), l5 = sk.entities.find((e) => e.type === 'line'), f5 = arcs(sk)[0];
  ok(circ && f5 && near(circ.r, 8, 1e-6) && near(S.pointXY(sk, f5.c)[0], 95 + Math.sqrt(69), 1e-6) && near(S.pointXY(sk, f5.c)[1], 25, 1e-6) && near(S.pointXY(sk, l5.p1)[0], S.pointXY(sk, f5.c)[0], 1e-6), `line near a circle, radius 5: round centred (${f5 && S.pointXY(sk, f5.c).map((v) => v.toFixed(6))}), the circle stays whole, the line is trimmed`);
  ok((await pc(() => window.partcraft.lastSolve.status)) !== 'over', 'not over defined');
  await clickSk([115, 20]);   // a first pick, then Esc drops it
  await key('Escape');
  ok((await pc(() => window.partcraft.editor.tool)) === 'fillet' && !(await pc(() => window.partcraft.editor.step)), 'Esc drops a first pick and keeps the Fillet tool');
  await shot('fillet-line-circle');
  await tool('exit-sketch');
  await built();
  ok(h.problems.length === 0, 'sketch fillet: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
