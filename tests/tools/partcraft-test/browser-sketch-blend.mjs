#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-blend.mjs — the sketch Blend curve (0.14 MW.421) in the lab page https://getcadcraft.com/lab/partcraft, by real clicks:
 * a line and an arc with a gap, More > Blend curve G2 between their ends, the arc's center dragged (the blend follows and still
 * measures G2), G3 at both ends, a closed profile through the blend extruded, saved and reopened (still tied to its ends).
 * Run ONLY as:  flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-sketch-blend.mjs [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const BL = await import(path.join(DEV, 'sketch-blend.js'));
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(80); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.type === 'sketch').sketch)));
  const status = () => page.textContent('[data-status]');
  const blendOf = async () => { const sk = S.readSketch(await sketch()); const e = sk.entities.find((x) => x.type === 'spline' && x.blend); return { sk, e, st: e && BL.blendStatus(sk, e) }; };

  console.log('\n== sketch Blend curve: a line and an arc with a gap');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="front"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 15, cy: 5, s: 14 }));
  await page.keyboard.press('l');
  await clickSk([0, 0]); await clickSk([10, 0]); await page.keyboard.press('Escape');
  await page.keyboard.press('a');
  await clickSk([25, 5]); await clickSk([30, 5]); await clickSk([25, 10]);
  await page.keyboard.press('Escape'); await page.keyboard.press('s');
  let sk = await sketch();
  ok(sk.entities.some((e) => e.type === 'line') && sk.entities.some((e) => e.type === 'arc'), 'a line and an arc drawn by clicks');

  // More > Blend curve
  const inMenu = await pc(() => !!document.querySelector('.pc-menu-list [data-cmd="tool-blend"]'));
  ok(inMenu, 'More holds Blend curve');
  await pc(() => document.querySelector('[data-cmd="tool-blend"]').click());
  ok((await pc(() => window.partcraft.editor.tool)) === 'blend' && /Blend curve: click/.test(await status()), 'the tool is on; the status says what to click: ' + (await status()).trim());
  await page.waitForSelector('[data-blend-card]:not([hidden])');
  const levels = await pc(() => [...document.querySelectorAll('[data-blend-level] option')].map((o) => o.value).join());
  ok(levels === 'G1,G2,G3,G4,G1,G2,G3,G4', 'the card offers G1 to G4 for each end: ' + levels);
  await shot('blend-card');
  await clickSk([9.2, 0]);
  ok(/second curve/.test(await status()), 'after the first end: "' + (await status()).trim() + '"');
  await clickSk([29.9992, 5.1999]);
  let b = await blendOf();
  ok(b.e && b.e.blend.ca === 'G2' && b.e.blend.cb === 'G2' && b.e.deg === 5 && b.e.pts.length === 6, 'a degree 5 blend spline of six points is in the sketch');
  ok(b.st && b.st.start === 'G2' && b.st.end === 'G2', `it measures G2 at both ends (${b.st && b.st.start}/${b.st && b.st.end}); status: ${(await status()).trim()}`);
  ok(/G2/.test(await status()), 'the status line gives what each end reached');
  await shot('blend-g2');

  // drag the arc's center: the blend follows
  await page.keyboard.press('Escape'); await page.keyboard.press('s');
  const before = S.pointXY(b.sk, b.e.pts[2]);
  const arc = b.sk.entities.find((x) => x.type === 'arc');
  const c0 = S.pointXY(b.sk, arc.c), [x0, y0] = await sk2page(c0), [x1, y1] = await sk2page([c0[0] + 2, c0[1] + 3]);
  await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2); await page.mouse.move(x1, y1); await page.mouse.up(); await page.waitForTimeout(250);
  const b2 = await blendOf();
  const after = S.pointXY(b2.sk, b2.e.pts[2]), arc2 = b2.sk.entities.find((x) => x.type === 'arc'), c1 = S.pointXY(b2.sk, arc2.c);
  ok(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 1, `the arc's center was dragged to ${c1.map((v) => v.toFixed(2))}`);
  ok(Math.hypot(after[0] - before[0], after[1] - before[1]) > 1e-6 || Math.hypot(...S.pointXY(b2.sk, b2.e.pts[4]).map((v, i) => v - S.pointXY(b.sk, b.e.pts[4])[i])) > 1e-6, 'a control point of the blend moved with it');
  ok(b2.st && b2.st.start === 'G2' && b2.st.end === 'G2', `after the move it still measures G2 (${b2.st && b2.st.start}/${b2.st && b2.st.end})`);
  await shot('blend-moved');

  console.log('\n== sketch Blend curve: G3 at both ends, a closed profile, extrude, save and reopen');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);   // the drag, then the blend: start again with G3
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  sk = await sketch();
  ok(!sk.entities.some((e) => e.blend), 'undo takes the blend away in one step');
  await pc(() => document.querySelector('[data-cmd="tool-blend"]').click());
  await page.selectOption('#pc-blend-ca', 'G3'); await page.selectOption('#pc-blend-cb', 'G3');
  await clickSk([9.2, 0]); await clickSk([29.9992, 5.1999]);
  b = await blendOf();
  ok(b.e && b.e.deg === 7 && b.st.start === 'G3' && b.st.end === 'G3' && b.st.report.start.gap < 1e-9, `G3 at both ends: degree ${b.e && b.e.deg}, measured ${b.st && b.st.start}/${b.st && b.st.end}`);
  await shot('blend-g3');
  await page.keyboard.press('Escape'); await page.keyboard.press('l');
  const arcNow = b.sk.entities.find((x) => x.type === 'arc'), eN = S.pointXY(b.sk, arcNow.e);
  await clickSk(eN); await clickSk([0, eN[1] + 6]); await clickSk([0, 0]); await page.keyboard.press('Escape'); await page.keyboard.press('s');
  const prof = S.profile(S.readSketch(await sketch()));
  ok(!prof.error && prof.loops.length === 1, 'line, blend, arc and two closing lines make one closed loop' + (prof.error ? ': ' + prof.error : ''));
  await tool('exit-sketch');
  await tool('extrude');
  await built();
  const ex = await pc(() => ({ f: window.partcraft.part.features.find((f) => f.type === 'extrude'), v: window.partcraft.regen.stats && window.partcraft.regen.stats.volume, err: window.partcraft.part.features.some((f) => f.error) }));
  ok(ex.f && ex.v > 0 && !ex.err, `the profile with the blend extrudes: volume ${ex.v && ex.v.toFixed(3)}`);
  await shot('blend-extrude');

  // save and reopen
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text), spl = j.features[0].sketch.entities.find((e) => e.type === 'spline');
  ok(spl && spl.blend && spl.blend.ca === 'G3' && spl.blend.a.end === 'e' && spl.blend.b.end === 's', 'the saved file holds the blend with its ends and choices: ' + JSON.stringify(spl && spl.blend));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'blend.partcraft.json'), text);
  await built();
  const back = await pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features[0].sketch)));
  const rb = S.readSketch(back), eb = rb.entities.find((x) => x.type === 'spline');
  ok(eb && eb.blend && BL.metAsked(BL.blendStatus(rb, eb)), 'reopened: the blend is still tied to its ends and measures G3');
  const problems = h.problems.filter((p) => !/status of 429/.test(p));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
