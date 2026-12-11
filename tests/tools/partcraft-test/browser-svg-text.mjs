#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-svg-text.mjs — 0.14 MW.543 in https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel): Insert SVG reads text
 * as sketch text, and brings strokes in as outlines with O. Real clicks and keys.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-svg-text.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, tool, shot, nearRel } = h;
  const status = async () => (await page.textContent('[data-status]')).trim();
  h.problems.length = 0; await h.open();
  const sk2page = (p) => pc((q) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(q); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x - 1, y - 1); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(400); };
  const sk = () => pc(() => { const w = window.partcraft; const f = w.part.features.find((x) => x.id === w.editing) || w.part.features.filter((x) => x.type === 'sketch').at(-1); return JSON.parse(JSON.stringify(f.sketch)); });
  const menu = async (cmd) => { await page.click('[data-sketch-menu] > summary'); await page.click(`[data-sketch-menu] [data-cmd="${cmd}"]`); await page.waitForTimeout(60); };
  const freshSketch = async (view) => {
    if (await pc(() => window.partcraft.mode === 'sketch')) { await tool('exit-sketch'); await built(); }
    await page.click('[data-cmd="new"]');
    if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 0);
    await page.click('[data-plane="top"]');
    await tool('sketch');
    await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await pc((v) => window.partcraft.editor.setView(v), view);
  };
  const pickSvg = async (text, name = 'a.svg') => {
    const chooser = page.waitForEvent('filechooser', { timeout: 5000 });
    await menu('tool-svg');
    await (await chooser).setFiles({ name, mimeType: 'image/svg+xml', buffer: Buffer.from(text) });
    await page.waitForFunction(() => window.partcraft.editor.step?.svg, null, { timeout: 30000 });
  };
  const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 100 50">${body}</svg>`;

  console.log('\n== 1: a rectangle and "PUMP 12" at 10 mm');
  await freshSketch({ cx: 50, cy: 25, s: 6 });
  await pickSvg(wrap('<rect x="0" y="0" width="100" height="50" fill="none" stroke="none"/><text x="10" y="30" font-size="10" font-family="Arial">PUMP 12</text>'));
  const read = await status();
  ok(/1 text read as sketch text/.test(read), 'status after reading: ' + read);
  await clickSk([0, 0]);
  let s = await sk();
  const said = await status();
  ok(s.texts?.length === 1 && s.texts[0].text === 'PUMP 12', 'one sketch text PUMP 12: ' + said);
  ok(Math.abs(s.texts[0].x - 10) < 0.05 && Math.abs(s.texts[0].y - 20) < 0.05, `at (10, 20): ${s.texts[0].x}, ${s.texts[0].y}`);
  ok(s.entities.filter((e) => e.type === 'line').length === 4, 'the rectangle: four lines');
  await shot('svg-text-1');
  // the text is picked and its Words box in the properties changes it (a double-click selects it the same way)
  const [tx, ty] = await sk2page([14, 23]);
  await page.mouse.dblclick(tx, ty); await page.waitForTimeout(500);
  const words = await page.$('[data-text-words]');
  ok(!!words, 'the picked text shows its Words box');
  await shot('svg-text-picked');
  if (words) {
    await words.fill('PUMP 13'); await words.dispatchEvent('change'); await page.waitForTimeout(600);
    s = await sk();
    ok(s.texts[0].text === 'PUMP 13', 'the words changed: ' + s.texts[0].text);
  }
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const st = await pc(() => ({ v: window.partcraft.regen.stats?.volume, d: window.partcraft.part.features.at(-1).depth }));
  ok(st.v > 0 && st.v < 5000 * st.d - 50 * st.d, `Extrude builds the plate with the letters cut through it as holes: ${st.v?.toFixed(1)} mm³ at depth ${st.d} (plate alone ${5000 * st.d})`);
  await shot('svg-text-extruded');

  console.log('\n== 3: rotated, centered, bold text');
  await freshSketch({ cx: 50, cy: 25, s: 6 });
  await pickSvg(wrap('<rect width="100" height="50" fill="none"/><text transform="rotate(-30 50 25)" x="50" y="25" font-size="8" font-weight="bold" text-anchor="middle" font-family="Times, serif">Rotated</text>'));
  await clickSk([0, 0]);
  s = await sk();
  const t = s.texts?.[0];
  ok(t && Math.abs(t.angle - 30) < 1e-6 && t.align === 'center' && t.bold === true && t.font === 'serif', 'angle 30, centered, bold, serif: ' + JSON.stringify(t && { a: t.angle, al: t.align, b: t.bold, f: t.font }));
  await shot('svg-text-3');

  console.log('\n== 4: an open stroke of 2 mm with round caps');
  const stroke = wrap('<path d="M10,25 H60" stroke="black" stroke-width="2" stroke-linecap="round" fill="none"/>');
  await freshSketch({ cx: 40, cy: 25, s: 6 });
  await pickSvg(stroke);
  ok(/Strokes as outlines: off/.test(await status()), 'the status offers the tick, off: ' + await status());
  await page.keyboard.press('o'); await page.waitForTimeout(150);
  ok(/Strokes as outlines: on/.test(await status()), 'O turns it on');
  await clickSk([0, 0]);
  s = await sk();
  const said4 = await status();
  ok(/Strokes widened: 1/.test(said4), 'status counts: ' + said4);
  ok(s.entities.filter((e) => e.type === 'arc').length === 2 && s.entities.filter((e) => e.type === 'line').length === 2, 'two lines and two round ends');
  const area = await pc(() => { const w = window.partcraft, S = w.S; const p = S.profile(w.part.features.find((x) => x.id === w.editing).sketch, 2880); return p.error ? p.error : p.loops.map((l) => Math.abs(S.loopArea(l))); });
  ok(Array.isArray(area) && area.length === 1 && nearRel(area[0], 100 + Math.PI, 5e-3), 'one closed loop, area ' + JSON.stringify(area));
  await shot('svg-stroke-outline');
  await tool('exit-sketch'); await built();
  await tool('extrude'); await built();
  const st4 = await pc(() => ({ v: window.partcraft.regen.stats?.volume, d: window.partcraft.part.features.at(-1).depth }));
  ok(st4.v > 0 && nearRel(st4.v, (100 + Math.PI) * st4.d, 1e-2), `Extrude finds it: ${st4.v?.toFixed(1)} mm³`);

  console.log('\n== 5: without the tick, the centre line');
  await freshSketch({ cx: 40, cy: 25, s: 6 });
  await pickSvg(stroke);
  await clickSk([0, 0]);
  s = await sk();
  ok(s.entities.filter((e) => e.type === 'line').length === 1 && !s.entities.some((e) => e.type === 'arc'), 'one centre line: ' + await status());

  const left = h.problems.filter((m) => !/status of 429/.test(m));
  ok(left.length === 0, 'no console errors' + (left.length ? ': ' + left.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw543/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
