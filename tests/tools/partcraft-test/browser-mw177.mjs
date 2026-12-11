#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw177.mjs — parameter sliders in the Parameters tab (0.14 MW.177), against /lab/partcraft: a slider set from the
 * row's button, a real mouse drag that rebuilds as it goes and makes one undo step, nozzle stops and their marks, a new
 * nozzle width, arrow keys, a typed value between stops, a formula hiding the slider, save + reload, and the nozzle width
 * in Check for 3D printing.
 *   node tools/partcraft-test/browser-mw177.mjs [--state <file>] [--out tmp/shots/partcraft-mw177]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, shot, F, nearRel } = h;
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const vol = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
  const expr = (n) => pc((n) => window.partcraft.part.params.vars.find((v) => v.name === n)?.expr, n);
  const steps = () => pc(() => window.partcraft.hist.undoStack.length);
  const settle = () => page.waitForTimeout(150);
  const slider = (n) => `[data-slider="${n}"]`;
  const valueBox = (n) => `tr[data-var="${n}"] .pc-pval`;
  const marks = (n) => page.$$eval(`[data-slider-marks="${n}"] .pc-pmark`, (l) => l.map((m) => [Number(m.dataset.mark), m.textContent]));
  /** Press on the thumb and move to stop `to` (of `count`), leaving the button down. */
  const grab = async (n, to, count) => {
    await page.locator(slider(n)).scrollIntoViewIfNeeded();
    const b = await page.locator(slider(n)).boundingBox();
    const now = Number(await page.inputValue(slider(n)));
    const x = (i) => b.x + 8 + (b.width - 16) * (i / (count - 1)), y = b.y + b.height / 2;
    await page.mouse.move(x(now), y);
    await page.mouse.down();
    await page.mouse.move(x(to), y, { steps: 8 });
  };

  // the library's own auto-connect call is rate limited when many test runs share the test account: not this feature's
  let limited = 0;
  page.on('response', (r) => { if (r.status() === 429 && r.url().endsWith('/api/library/connect-auto')) limited++; });
  console.log('\n== sliders: a box with wall = 1.2 and width = 40');
  await pc(() => window.partcraft.exactReady());
  const pt = P.newPart('Clip');
  const b = F.blockSketch(40, 50);
  const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  const ex = P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 1.2 });
  pt.params = { vars: [{ name: 'wall', expr: '1.2' }, { name: 'width', expr: '40' }], links: [{ target: `${ex.id}.depth`, expr: 'wall' }, { target: `${s1.id}.${b.dw}`, expr: 'width' }] };
  await pc((t) => window.partcraft.openText(t, 'Clip.partcraft.json'), P.toJSON(pt));
  ok(nearRel(await vol(), 40 * 50 * 1.2, 1e-9), 'the box opens: 2400');
  await page.click('#pc-tab-params');
  ok(!(await page.$('[data-slider]')), 'no sliders until asked for');

  // 1. a range with a step, dragged
  await page.click('[data-slider-open="width"]');
  const form = '[data-slider-form="width"]';
  await page.fill(`${form} [data-slider-field="min"]`, '20');
  await page.fill(`${form} [data-slider-field="max"]`, '80');
  await page.fill(`${form} [data-slider-field="step"]`, '5');
  await page.click('[data-slider-save="width"]');
  await settle();
  ok((await page.getAttribute(slider('width'), 'max')) === '12' && (await page.inputValue(slider('width'))) === '4' && !(await page.$(form)), '1: width has a slider 20 to 80, step 5 (13 stops, on 40)');
  const n0 = await steps();
  await grab('width', 10, 13);
  await page.waitForTimeout(700);
  await built();
  const mid = { vol: await vol(), box: await page.inputValue(valueBox('width')), steps: await steps(), w: await expr('width') };
  ok(nearRel(mid.vol, 70 * 50 * 1.2, 1e-9) && mid.box === '70' && mid.steps === n0, `1: while the button is down the box is rebuilt (70 wide), the value box follows, no undo step yet (${JSON.stringify(mid)})`);
  await shot('01-dragging');
  await page.mouse.up();
  await settle();
  ok(nearRel(await vol(), 70 * 50 * 1.2, 1e-9) && (await expr('width')) === '70' && (await steps()) === n0 + 1, '1: letting go keeps 70 as one undo step');
  await page.keyboard.press('Control+z');
  await settle();
  ok(nearRel(await vol(), 2400, 1e-9) && (await expr('width')) === '40', '1: one Undo (with the slider still focused) puts back 40, the value before the drag');
  // dragged away and back again: nothing changes
  const n1 = await steps();
  await grab('width', 9, 13);
  await page.waitForTimeout(500);
  const bb = await page.locator(slider('width')).boundingBox();
  await page.mouse.move(bb.x + 8 + (bb.width - 16) * (4 / 12), bb.y + bb.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  ok(nearRel(await vol(), 2400, 1e-9) && (await expr('width')) === '40' && (await steps()) === n1, '1: dragged away and back to 40: no change and no undo step');

  // 2. nozzle stops
  await page.click('[data-slider-open="wall"]');
  const wf = '[data-slider-form="wall"]';
  await page.fill(`${wf} [data-slider-field="min"]`, '0.4');
  await page.fill(`${wf} [data-slider-field="max"]`, '3.2');
  await page.selectOption(`${wf} [data-slider-field="kind"]`, 'nozzle');
  await page.click('[data-slider-save="wall"]');
  await settle();
  let m = await marks('wall');
  ok(m.map((x) => x[0]).join() === '0.4,0.8,1.2,1.6,2,2.4,2.8,3.2' && m.map((x) => x[1]).join() === '1 ×,2 ×,3 ×,4 ×,5 ×,6 ×,7 ×,8 ×', `2: nozzle 0.4 stops at 0.4 to 3.2, marked 1 × to 8 × (${JSON.stringify(m)})`);
  ok((await page.inputValue('[data-slider-row="wall"] [data-nozzle]')) === '0.4', '2: the nozzle width is under the slider');
  await shot('02-nozzle-stops');
  const nz = '[data-slider-row="wall"] [data-nozzle]';
  await page.fill(nz, '0.7'); await page.press(nz, 'Enter'); await settle();
  ok((await expr('wall')) === '1.4' && /1\.2 to 1\.4/.test(await h.statusText()), `2: nozzle 0.7 moves wall to the nearest stop and says so ("${(await h.statusText()).trim()}")`);
  await page.fill(nz, '0.6'); await page.press(nz, 'Enter'); await settle();
  m = await marks('wall');
  ok(m.map((x) => x[0]).join() === '0.6,1.2,1.8,2.4,3' && (await expr('wall')) === '1.2' && nearRel(await vol(), 2400, 1e-9), '2: nozzle 0.6: stops 0.6, 1.2, 1.8, 2.4, 3; the value moves to the nearest (1.4 → 1.2) and the box rebuilds');
  const n2 = await steps();
  await page.fill(nz, '5'); await page.press(nz, 'Enter'); await settle();
  ok((await pc(() => window.partcraft.part.nozzle)) === 0.6 && (await steps()) === n2, '2: a nozzle of 5 mm is refused');

  // 3. keyboard
  await page.focus(slider('wall'));
  await page.keyboard.press('ArrowRight'); await settle();
  const k1 = await expr('wall');
  await page.keyboard.press('ArrowRight'); await settle();
  const k2 = await expr('wall');
  await page.keyboard.press('ArrowLeft'); await settle();
  const focused = await page.evaluate(() => document.activeElement?.dataset?.slider);
  ok(k1 === '1.8' && k2 === '2.4' && (await expr('wall')) === '1.8' && focused === 'wall' && (await steps()) === n2 + 3, `3: arrow keys move one stop each (1.8, 2.4, 1.8), the slider keeps the focus, one step per press`);
  const a11y = await page.$eval(slider('wall'), (e) => [e.getAttribute('aria-label'), e.getAttribute('aria-valuetext')]);
  ok(a11y[0] === 'wall slider' && a11y[1] === '1.8, 3 nozzle widths', `3: the slider has a spoken name and value (${a11y.join(' | ')})`);

  // 4. typing wins
  await page.fill(valueBox('wall'), '1.3'); await page.press(valueBox('wall'), 'Tab'); await settle();
  const off = await page.$eval(slider('wall'), (e) => ({ v: e.value, faded: getComputedStyle(e).opacity, off: e.dataset.sliderOff }));
  ok((await expr('wall')) === '1.3' && off.v === '1' && off.off === '1' && Number(off.faded) < 0.6 && /1\.3 is between stops/.test(await page.textContent('[data-slider-between="wall"]')), `4: 1.3 typed is kept; the slider shows the nearest stop (1.2) faded (${JSON.stringify(off)})`);
  await shot('03-between-stops');
  await page.focus(slider('wall'));
  await page.keyboard.press('ArrowLeft'); await settle();
  ok((await expr('wall')) === '1.2', '4: an arrow from between stops goes to the next stop that way (1.2)');

  // 5. a formula hides the slider, a number brings it back
  const exprBox = 'tr[data-var="width"] td:nth-child(2) input';
  await page.fill(exprBox, 'wall * 30'); await page.press(exprBox, 'Tab'); await settle();
  ok(!(await page.$(slider('width'))) && !(await page.$('[data-slider-open="width"]')) && nearRel(await vol(), 36 * 50 * 1.2, 1e-9), '5: width = wall * 30: no slider and no Slider button (36 wide)');
  await page.fill(exprBox, '40'); await page.press(exprBox, 'Tab'); await settle();
  ok((await page.getAttribute(slider('width'), 'max')) === '12', '5: a number again: the slider is back');

  // 6. save, reload, the print check
  const text = P.toJSON(JSON.parse(await pc(() => JSON.stringify(window.partcraft.part))));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Clip.partcraft.json'), text);
  await built(); await page.click('#pc-tab-params'); await settle();
  ok((await pc(() => window.partcraft.part.nozzle)) === 0.6 && !!(await page.$(slider('width'))) && (await marks('wall')).length === 5, '6: saved, reloaded and opened: both sliders and the nozzle width are kept');
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('[data-walls-nozzle]', { timeout: 30000 });
  ok((await page.inputValue('[data-walls-nozzle]')) === '0.6' && /1\.2 mm/.test(await page.textContent('[data-walls-two]')), '6: Check for 3D printing shows the same nozzle width and offers 2 × nozzle (1.2 mm)');
  ok((await page.inputValue('[data-walls-min]')) === '0.8', '6: the thinnest wall to allow is not changed by itself');
  await page.click('[data-walls-two]'); await page.waitForTimeout(300);
  ok((await page.inputValue('[data-walls-min]')) === '1.2', '6: the button fills 1.2');
  await page.fill('[data-walls-nozzle]', '0.5'); await page.press('[data-walls-nozzle]', 'Tab'); await page.waitForTimeout(400);
  ok((await pc(() => window.partcraft.part.nozzle)) === 0.5 && (await expr('wall')) === '1' && /run the check again/.test(await page.textContent('[data-walls-nozzle-said]')), '6: a width typed there is the part\'s; wall (on nozzle stops) moves and the window says so');
  ok(!/null/.test(await page.textContent('[data-print-walls]')), '6: no stray words in the wall results');
  await shot('04-print-check');
  await page.evaluate(() => document.querySelector('[data-walls-min]').value = '0.8');
  await page.evaluate(() => document.querySelector('[data-walls-min]').dispatchEvent(new Event('change')));
  await page.click('dialog.pc-dialog button[data-key="cancel"]'); await settle();
  await page.click('#pc-tab-params');
  ok((await page.inputValue(nz)) === '0.5', '6: the Parameters tab shows the width typed in the window');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'model'));
  await page.locator(slider('wall')).scrollIntoViewIfNeeded();
  await shot('05-model-theme');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'paper'));
  // 7. a part that takes long to build: no builds during the drag, one on release (the clock is run fast to stand for it)
  const before = await vol(), n3 = await steps();
  await page.evaluate(() => { const real = performance.now.bind(performance); let extra = 0; window.__now = real; performance.now = () => real() + (extra += 700); });
  await grab('width', 8, 13);
  await page.waitForTimeout(600);
  const held = await vol();
  await page.mouse.move((await page.locator(slider('width')).boundingBox()).x + 8 + ((await page.locator(slider('width')).boundingBox()).width - 16) * (10 / 12), (await page.locator(slider('width')).boundingBox()).y + 8, { steps: 6 });
  await page.waitForTimeout(600);
  const held2 = await vol(), noted = await page.isVisible('[data-slider-slow="width"]'), shown = await page.inputValue(valueBox('width'));
  ok(noted && shown === '70' && nearRel(held2, held, 1e-9) && !nearRel(held2, before * 70 / 40, 1e-9) && (await steps()) === n3, `7: slow builds: the note shows, the value follows (70), no more rebuilds while held (${Math.round(before)} → ${Math.round(held2)})`);
  await page.mouse.up();
  await page.evaluate(() => { performance.now = window.__now; });
  await settle();
  ok(nearRel(await vol(), before * 70 / 40, 1e-9) && (await steps()) === n3 + 1, '7: letting go builds it once, as one undo step');

  const bad = h.problems.filter((x) => !(/status of 429/.test(x) && limited-- > 0));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { state } = cliArgs();
  const h = await startHarness({ state, out: path.join(REPO, 'tmp/shots/partcraft-mw177') });
  try { await run(h); } catch (e) { await h.failed(e); }
  await h.finish();
}
