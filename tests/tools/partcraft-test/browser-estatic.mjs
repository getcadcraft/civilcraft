#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-estatic.mjs — 0.14 MW.429 in PartCraft's real page, headless Chromium on /lab/partcraft: the Electrostatic study of a section.
 *   1. the ready case Coaxial pair (inner 1, outer 5, PTFE): capacitance per metre within 1 % and the largest field within 3 % of the formulas shown beside it;
 *   2. two rectangles (electrodes) in a part's sketch, 100 V and 0 V: colors and equipotential lines are painted, capacitance and energy are listed, the largest field is marked;
 *   3. a breakdown strength below the largest field on the gap's insulator: the region is named in the summary;
 *   4. arrows thinned by the spacing and hidden under a magnitude: the picture follows;
 *   5. the study is saved with the part and read again after reopening: inputs and the last result are kept.
 *   node tools/partcraft-test/browser-estatic.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== MW.429 Electrostatic study in the page');
  const S = await import(pathToFileURL(DEV + 'sketch.js').href), P = await import(pathToFileURL(DEV + 'part.js').href);
  const rect = (...rs) => { const sk = S.newSketch(); for (const [x0, y0, x1, y1] of rs) S.addRect(sk, [x0, y0], [x1, y1]); return sk; };
  const part = P.newPart('Electrostatic');
  for (const [name, sk] of [['Electrodes', rect([-20, -5, -2, 5], [2, -5, 20, 5])], ['Air', rect([-30, -12, 30, 12])]]) { const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); f.name = name; }
  await pc((t) => window.partcraft.openText(t, 'Electrostatic.partcraft.json'), JSON.stringify(part));
  await built();
  const reg = await pc(() => { const r = window.ccInput?.commands || []; return (Array.isArray(r) ? r : Object.values(r)).map((c) => c.id || c); });
  ok(reg.includes('sketch.estatic'), 'the input registry has sketch.estatic');
  const open = async () => { await page.evaluate(() => { document.querySelector('[data-cmd="sketch-estatic"]').click(); }); await page.waitForSelector('[data-es-dialog]', { timeout: 30000 }); };
  const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(400); };
  ok(await page.evaluate(() => !!document.querySelector('[data-cmd="sketch-estatic"]')), 'the toolbar has the Electrostatic study entry (Features › More)');

  // 1. the ready case
  await open();
  await page.selectOption('[data-es-case]', 'coax');
  await page.click('[data-es-load-case]');
  await page.waitForSelector('[data-es-row="3"]');
  await page.click('[data-es-run]');
  await page.waitForSelector('[data-es-formula="peak"]', { timeout: 240000 });
  const f = async (k) => ({ got: Number(await page.getAttribute(`[data-es-formula="${k}"]`, 'data-es-got')), want: Number(await page.getAttribute(`[data-es-formula="${k}"]`, 'data-es-want')) });
  const c = await f('self'), pk = await f('peak');
  ok(Math.abs(c.got - c.want) / c.want < 0.01, `coaxial pair: capacitance ${c.got} F/m within 1 % of 2 pi eps / ln(b/a) = ${c.want}`);
  ok(Math.abs(pk.got - pk.want) / pk.want < 0.03, `coaxial pair: the largest field ${pk.got} V/m within 3 % of V / (a ln(b/a)) = ${pk.want}`);
  ok(await page.isVisible('[data-es-peak2]'), 'with Fine on, the largest field is given at two mesh sizes');
  await shot('estatic-coax');
  await close();

  // 2. two electrodes in air
  await open();
  await page.selectOption('[data-es-case]', '');
  await page.click('[data-es-load-case]');
  await page.uncheck('[data-es-sketch]:nth-of-type(1)').catch(() => {});
  await page.evaluate(() => { for (const c of document.querySelectorAll('[data-es-sketch]')) { const air = c.parentElement.textContent.includes('Air'); if (c.checked === air) { c.click(); } } });
  await page.waitForSelector('[data-es-row="2"]');
  ok(await page.$$eval('[data-es-row]', (r) => r.length) === 2, 'the dialog lists the two electrode profiles');
  await page.selectOption('[data-es-role="1"]', 'conductor'); await page.selectOption('[data-es-role="2"]', 'conductor');
  await page.fill('[data-es-field="volts:1"]', '100'); await page.dispatchEvent('[data-es-field="volts:1"]', 'change');
  await page.fill('[data-es-field="volts:2"]', '0'); await page.dispatchEvent('[data-es-field="volts:2"]', 'change');
  await page.check('[data-es-force="1"]');
  await page.selectOption('[data-es-opt="outer"]', 'far');
  await page.selectOption('[data-es-opt="fine"]', '1');
  await page.fill('[data-es-opt="depth"]', '1000'); await page.dispatchEvent('[data-es-opt="depth"]', 'change');
  await page.click('[data-es-run]');
  await page.waitForSelector('[data-es-energy]', { timeout: 240000 });
  const energy = Number(await page.getAttribute('[data-es-energy]', 'data-es-energy')), between = Number(await page.getAttribute('[data-es-between]', 'data-es-between'));
  const cv = async (i, j) => Number(await page.getAttribute(`[data-es-c="${i}:${j}"]`, 'data-es-cv'));
  const quad = 0.5 * ((await cv(0, 0)) * 1e4 + 2 * (await cv(0, 1)) * 100 * 0);   // profile 1 at 100 V, profile 2 at 0 V: W = C11 V^2 / 2
  ok(energy > 0 && between > 0 && Math.abs(energy - quad) / energy < 1e-3, `capacitance ${between} F (the pair alone) and energy ${energy} J are listed; the energy is half C11 V^2 of the matrix`);
  const peak1 = Number(await page.getAttribute('[data-es-peak]', 'data-es-peak'));
  ok(peak1 > 1e4, 'the largest field is listed: ' + peak1 + ' V/m');
  const stats = () => page.$eval('[data-es-plot]', (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const seen = new Set(); let colour = 0, dark = 0, white = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const r = d[i], g = d[i + 1], b = d[i + 2]; if (r === 255 && g === 255 && b === 255) white++; if (r < 40 && g < 40 && b < 40) dark++; if (i % (4 * 97) === 0) { colour++; seen.add((r >> 5) + ',' + (g >> 5) + ',' + (b >> 5)); } } return { colour, shades: seen.size, dark, white }; });
  const s1 = await stats();
  ok(s1.colour > 500 && s1.shades >= 6, `voltage colors are painted (${s1.shades} shades)`);
  ok(s1.dark > 300, 'equipotential lines and the largest-field mark are drawn (' + s1.dark + ' dark pixels)');
  const fx = Number(await page.getAttribute('[data-es-body="1"]', 'data-es-fx'));
  ok(Number.isFinite(fx) && fx !== 0, 'a force on the conductor with force on is listed: Fx ' + fx + ' N');
  await shot('estatic-electrodes');

  // 3. breakdown on the gap's insulator
  await page.evaluate(() => { for (const c of document.querySelectorAll('[data-es-sketch]')) if (!c.checked) c.click(); });
  await page.waitForSelector('[data-es-row="3"]');
  await page.selectOption('[data-es-opt="outer"]', 'ground');
  await page.fill('[data-es-field="bd:3"]', '0.01'); await page.dispatchEvent('[data-es-field="bd:3"]', 'change');   // 0.01 kV/mm = 10 V/mm, far below the field
  await page.click('[data-es-run]');
  await page.waitForSelector('[data-es-breakdown="3"]', { timeout: 240000 });
  ok(/./.test(await page.textContent('[data-es-breakdown="3"]')), 'the region past its breakdown strength is named in the summary');
  const probs = await pc(() => (window.ccProblems?.store?.list?.() || []).map((p) => p.code));
  ok(probs.includes('sim.estatic.breakdown'), 'the Problems list gets sim.estatic.breakdown (' + probs.join(',') + ')');
  await shot('estatic-breakdown');

  // 4. arrows: spacing and magnitude
  await page.fill('[data-es-show-num="spacing"]', '1'); await page.dispatchEvent('[data-es-show-num="spacing"]', 'change');
  const dense = await stats();
  await page.fill('[data-es-show-num="spacing"]', '12'); await page.dispatchEvent('[data-es-show-num="spacing"]', 'change');
  const thin = await stats();
  ok(thin.white < dense.white, `a larger spacing thins the arrows (white pixels ${dense.white} → ${thin.white})`);
  await page.fill('[data-es-show-num="minE"]', '1e9'); await page.dispatchEvent('[data-es-show-num="minE"]', 'change');
  const hidden = await stats();
  ok(hidden.white < thin.white, `a magnitude above the field hides the arrows (white pixels ${thin.white} → ${hidden.white})`);
  await page.fill('[data-es-show-num="minE"]', '0'); await page.dispatchEvent('[data-es-show-num="minE"]', 'change');
  await page.selectOption('[data-es-color]', 'field');
  const fieldPx = await stats();
  ok(fieldPx.shades >= 4, 'the field magnitude can be shown as colors instead');
  await close();

  // 5. saved with the part and read again
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  const saved = JSON.parse(text).studies && JSON.parse(text).studies.estatic;
  ok(saved && saved.result && saved.result.C.length === 2 && saved.specs && Object.keys(saved.specs).length >= 3, 'the study with its inputs and last result is in the part file');
  await pc((t) => window.partcraft.openText(t, 'Electrostatic-again.partcraft.json'), text);
  await built();
  await open();
  ok(await page.isVisible('[data-es-saved]'), 'after reopening, the saved result is shown');
  ok(Math.abs(Number(await page.getAttribute('[data-es-energy]', 'data-es-energy')) - energy) / energy < 0.5, 'the saved numbers are listed (energy)');
  ok(await page.$eval('[data-es-field="bd:3"]', (i) => i.value) === '0.01' && await page.$eval('[data-es-field="volts:1"]', (i) => i.value) === '100', 'the inputs are kept (voltage 100 V, breakdown 0.01 kV/mm)');
  await close();

  // 6. 0.16 MW.1151: alternating voltages with a phase, played over a cycle, saved as a moving picture
  console.log('\n== MW.1151 alternating voltages, play, Save as GIF');
  const circle = (cx, cy, r) => { const sk = S.newSketch(); S.addCircle(sk, [cx, cy], r); return sk; };
  const part6 = P.newPart('Cycle');
  const roundSk = S.newSketch(); S.addCircle(roundSk, [10, 0], 3); S.addCircle(roundSk, [-5, 8.66], 3); S.addCircle(roundSk, [-5, -8.66], 3);
  for (const [name, sk] of [['Round', roundSk], ['Air', rect([-30, -25, 30, 25])]]) { const f = P.addFeature(part6, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); f.name = name; }
  await pc((t) => window.partcraft.openText(t, 'Cycle.partcraft.json'), JSON.stringify(part6));
  await built();
  await open();
  await page.waitForSelector('[data-es-row="4"]');
  for (const i of [1, 2, 3]) { await page.selectOption(`[data-es-role="${i}"]`, 'conductor'); await page.fill(`[data-es-field="volts:${i}"]`, '100'); await page.dispatchEvent(`[data-es-field="volts:${i}"]`, 'change'); }
  await page.selectOption('[data-es-opt="outer"]', 'ground'); await page.selectOption('[data-es-opt="fine"]', '1');
  // the phase refused in words
  await page.fill('[data-es-field="phase:2"]', '400'); await page.dispatchEvent('[data-es-field="phase:2"]', 'change');
  ok(/-360 to 360/.test(await page.textContent('[data-es-phase-msg="2"]')), 'a phase of 400 is refused in words beside the box');
  await page.click('[data-es-run]'); await page.waitForTimeout(1500);
  ok(await page.isVisible('[data-es-out] .pc-msg') && !(await page.$('[data-es-play]')), 'a run with a phase outside -360 to 360 is refused in words and plays nothing');
  for (const [i, ph] of [[1, ''], [2, '120'], [3, '240']]) { await page.fill(`[data-es-field="phase:${i}"]`, ph); await page.dispatchEvent(`[data-es-field="phase:${i}"]`, 'change'); }
  ok((await page.textContent('[data-es-phase-msg="2"]')) === '', 'a phase of 120 is accepted');
  await page.click('[data-es-run]');
  await page.waitForSelector('[data-es-play]', { timeout: 240000 });
  const px = () => page.$eval('[data-es-plot]', (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + 3 * d[i + 1] + 7 * d[i + 2]) % 1000000007; return h; });
  const legend0 = await page.textContent('[data-es-legend]'), now = async () => Number(await page.getAttribute('[data-es-now]', 'data-es-now-kv'));
  ok(await page.$eval('[data-es-angle]', (i) => i.value) === '0' && /0°/.test(await page.textContent('[data-es-angle-text]')), 'after the solve the picture shows angle 0, with Play, a 0 to 360 slider and the readout');
  ok(/Largest field now: [\d.e+-]+ kV\/mm at x/.test(await page.textContent('[data-es-now]')), 'the readout reads "Largest field now ... kV/mm at x, y"');
  ok(await page.evaluate(() => !window.partcraftEstatic.M.playing), 'it does not start by itself');
  const h0 = await px(), n0 = await now();
  await page.fill('[data-es-angle]', '120'); await page.dispatchEvent('[data-es-angle]', 'input'); const h120 = await px(), n120 = await now();
  await page.fill('[data-es-angle]', '240'); await page.dispatchEvent('[data-es-angle]', 'input'); const n240 = await now();
  ok(h0 !== h120, 'two angles give different pixels');
  const mean3 = (n0 + n120 + n240) / 3;
  ok([n0, n120, n240].every((v) => Math.abs(v - mean3) < 0.03 * mean3), `the readout at 0, 120 and 240 degrees is equal within the mesh (${n0}, ${n120}, ${n240} kV/mm)`);
  await page.fill('[data-es-angle]', '0'); await page.dispatchEvent('[data-es-angle]', 'input');
  await page.focus('[data-es-angle]'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  ok(await page.$eval('[data-es-angle]', (i) => i.value) === '10', 'the arrow keys step 5 degrees (two presses: 10)');
  await page.keyboard.press('ArrowLeft');
  ok(await page.$eval('[data-es-angle]', (i) => i.value) === '5', 'and back');
  // play
  await page.click('[data-es-play]');
  const seen = new Set(); const t0 = Date.now();
  while (Date.now() - t0 < 2500) { seen.add(await px()); await page.waitForTimeout(80); }
  ok(seen.size >= 8, `Play changes the picture smoothly (${seen.size} different pictures in 2.5 s)`);
  ok((await page.textContent('[data-es-legend]')) === legend0, 'the color scale legend does not change while it plays: ' + legend0);
  await shot('estatic-cycle');
  await page.click('[data-es-play]');
  const stopped = await page.evaluate(() => window.partcraftEstatic.M.paints); await page.waitForTimeout(400);
  ok(stopped === await page.evaluate(() => window.partcraftEstatic.M.paints), 'Play pressed again stops it');
  // Save as GIF
  await page.click('[data-es-gif]');
  await page.waitForFunction(() => window.partcraftEstatic && window.partcraftEstatic.M.lastGif, null, { timeout: 120000 });
  const gif = await page.evaluate(() => { const b = window.partcraftEstatic.M.lastGif; let frames = 0, p = 13; const flags = b[10]; if (flags & 0x80) p += 3 * (2 << (flags & 7)); while (p < b.length && b[p] !== 0x3b) { if (b[p] === 0x21) { p += 2; while (b[p]) p += b[p] + 1; p++; } else if (b[p] === 0x2c) { frames++; const f = b[p + 9]; p += 10; if (f & 0x80) p += 3 * (2 << (f & 7)); p++; while (b[p]) p += b[p] + 1; p++; } else break; } return { head: String.fromCharCode(...b.slice(0, 6)), w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8), frames, size: b.length, loop: String.fromCharCode(...b.slice(0, 1000)).includes('NETSCAPE2.0') }; });
  ok(gif.head === 'GIF89a' && gif.frames === 36 && gif.w === 560 && gif.h === 380 && gif.loop, 'Save as GIF gives a looping GIF89a of 36 frames at the picture size: ' + JSON.stringify(gif));
  const url = await page.evaluate(() => URL.createObjectURL(new Blob([window.partcraftEstatic.M.lastGif], { type: 'image/gif' })));
  ok(await page.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); return im.naturalWidth === 560 && im.naturalHeight === 380; }, url), 'the file opens in the browser as an image');
  await page.evaluate((a) => { window.__gifFirst = a; }, 0);
  // closing the dialog stops the frames
  await page.click('[data-es-play]'); await page.waitForTimeout(300);
  await close();
  const afterClose = await page.evaluate(() => window.partcraftEstatic ? window.partcraftEstatic.M.paints : -1);
  await page.waitForTimeout(600);
  ok(afterClose === -1 && await page.evaluate(() => !window.partcraftEstatic), 'closing the dialog stops the playing: no paint after close');
  // reduced motion: Play is offered, nothing moves until it is pressed
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(); await page.waitForSelector('[data-es-row="4"]');
  await page.click('[data-es-run]'); await page.waitForSelector('[data-es-play]', { timeout: 240000 });
  const rp = await page.evaluate(() => window.partcraftEstatic.M.paints); await page.waitForTimeout(700);
  ok(await page.$eval('[data-es-play-bar]', (b) => b.dataset.esReduced) === '1' && rp === await page.evaluate(() => window.partcraftEstatic.M.paints) && await page.isVisible('[data-es-play]'), 'with reduced motion Play is offered and nothing moves until it is pressed');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // a floating conductor: the cycle still plays
  await page.check('[data-es-float="3"]');
  await page.click('[data-es-run]'); await page.waitForSelector('[data-es-play]', { timeout: 240000 });
  await page.click('[data-es-play]'); const fseen = new Set(); const t1 = Date.now();
  while (Date.now() - t1 < 1500) { fseen.add(await px()); await page.waitForTimeout(80); }
  ok(fseen.size >= 5, `with a floating conductor the cycle still plays (${fseen.size} pictures)`);
  await page.click('[data-es-play]');
  await close();
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-estatic');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
