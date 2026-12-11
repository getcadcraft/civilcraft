#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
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
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  console.log('\n== MW.429 Electrostatic study in the page');
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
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
