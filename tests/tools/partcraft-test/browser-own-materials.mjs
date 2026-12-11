#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-own-materials.mjs — your own materials in headless Chromium at /lab/partcraft: My materials, Copy from Aluminum 6061, renamed, yield 250,
 * a source typed, saved and in the material pick; density 0 refused with the range named; Different along and across (E 3200 / 2400, studies
 * use across); five curve points draw the graph; the card given to a 100 × 50 × 20 block (mass follows the density); a static study's report names
 * the card, its source and the stiffness used; export, delete, import: the card is back with curve and sources; a part opened with no cards of
 * its own still has its material; the drawing's title block shows the name.
 *   node tools/partcraft-test/browser-own-materials.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cantileverPart, helpers } from './browser-simulation.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const { facePoint, viewAs, choose, setNum } = helpers(h);
  console.log('\n== own materials');
  await pc(() => window.partcraft.exactReady());
  await pc(() => localStorage.removeItem('partcraft.materials'));
  const part = await cantileverPart(100, 50, 20);
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(part));
  await built();
  // 1. copy from Aluminum 6061, rename, yield 250, source
  await page.click('[data-part-my-materials]');
  await page.waitForSelector('[data-my-materials][open]');
  await page.selectOption('[data-mym-copy]', 'al6061');
  await page.click('[data-mym-copy-btn]');
  await page.fill('[data-mym="name"]', '6082-T6 (supplier sheet)');
  await page.fill('[data-mym="yield"]', '250');
  await page.fill('[data-mym="src_yield"]', 'supplier sheet 2026-11');
  // 2. density 0 refused, the range named
  await page.fill('[data-mym="density"]', '0');
  await page.click('[data-mym-save]');
  let msg = await page.textContent('[data-mym-msg]');
  ok(/Density/.test(msg) && /1/.test(msg) && /30000/.test(msg) && /kg\/m³/.test(msg), 'density 0 refused, the range is named: ' + msg);
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length)) === 0, 'nothing was kept');
  await page.fill('[data-mym="density"]', '2700');
  // 3. different along and across, E 3200 / 2400, studies use across; five curve points
  await page.check('[data-mym="two"]');
  await page.fill('[data-mym="E"]', '3200'); await page.fill('[data-mym="E2"]', '2400');
  await page.selectOption('[data-mym="use"]', 'across');
  await page.fill('[data-mym="src_E"]', 'datasheet table 3');
  await page.fill('[data-mym="curve"]', '0\t0\n0,2\t170\n1\t240\n5\t270\n10\t285');
  ok((await page.getAttribute('[data-mym-graph]', 'data-points')) === '5', 'five curve points: the graph draws');
  const px = await page.evaluate(() => { const c = document.querySelector('[data-mym-graph]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i] < 100 && d[i + 3] > 0) n++; return n; });
  ok(px > 100, `the graph has a blue line (${px} pixels)`);
  await page.click('[data-mym-save]');
  msg = await page.textContent('[data-mym-msg]');
  ok(/Saved 6082-T6/.test(msg), 'saved: ' + msg);
  const kept = await pc(() => JSON.parse(localStorage.getItem('partcraft.materials')));
  ok(kept.length === 1 && kept[0].yield === 250 && kept[0].E2 === 2400 && kept[0].use === 'across' && kept[0].curve.length === 5 && kept[0].curve[1][0] === 0.2 && kept[0].src.yield === 'supplier sheet 2026-11', 'kept in this browser with the curve, the decimal comma read, the sources');
  await shot('own-materials-card');
  // 5a. export, delete, import
  const dl = page.waitForEvent('download');
  await page.click('[data-mym-export-json]');
  const file = path.join(h.OUT, 'my-materials.json');
  await (await dl).saveAs(file);
  const exported = fs.readFileSync(file, 'utf8');
  ok(/partcraft-materials/.test(exported) && /supplier sheet 2026-11/.test(exported) && /"curve"/.test(exported), 'the exported file has the format, the sources and the curve');
  await page.click('[data-mym-delete]');
  ok((await pc(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length)) === 0, 'deleted');
  await page.setInputFiles('[data-mym-file]', file);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('partcraft.materials') || '[]').length === 1);
  const back = await pc(() => JSON.parse(localStorage.getItem('partcraft.materials'))[0]);
  ok(back.curve.length === 5 && back.src.E === 'datasheet table 3' && back.E2 === 2400, 'import: the card is back with its curve and sources');
  // a refused import is listed
  const badFile = path.join(h.OUT, 'bad-materials.json');
  fs.writeFileSync(badFile, JSON.stringify({ format: 'partcraft-materials', version: 1, materials: [{ name: 'Bad', density: 0, E: 1000, nu: 0.3, yield: 5 }] }));
  await page.setInputFiles('[data-mym-file]', badFile);
  await page.waitForFunction(() => /Refused Bad/.test(document.querySelector('[data-mym-msg]').textContent));
  ok(true, 'a refused card is listed with its reason');
  await page.click('[data-mym-close]');
  await page.waitForFunction(() => !document.querySelector('[data-my-materials]'));
  // 4. give the card to the block
  const opt = await page.$eval('[data-part-material]', (s) => { const o = [...s.options].find((x) => x.textContent.startsWith('6082-T6')); return o ? o.value : null; });
  ok(!!opt, 'the card is in the material pick');
  await page.selectOption('[data-part-material]', opt);
  const pm = await pc(() => window.partcraft.part.material);
  ok(pm.name === '6082-T6 (supplier sheet)' && Math.abs(pm.density - 2.7) < 1e-9 && pm.card.E2 === 2400, 'the part keeps a copy of the card');
  // study
  await choose('simulation');
  await page.click('[data-sim-new]');
  await page.waitForFunction(() => !!window.partcraft.part.studies?.simulation);
  await page.selectOption('[data-sim-mesher]', 'voxel');
  await page.selectOption('[data-sim-material]', await page.$eval('[data-sim-material]', (s) => [...s.options].find((x) => x.textContent.startsWith('6082-T6')).value));
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.material?.E === 2400);
  await setNum('[data-sim-size]', 5);
  await viewAs('left'); await tool('simulation-fixed');
  await page.waitForSelector('[data-sim-pick][aria-pressed="true"]');
  const left = await facePoint([-1, 0, 0]); await page.mouse.click(left.x, left.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.constraints[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await viewAs('right'); await tool('simulation-force');
  const right = await facePoint([1, 0, 0]); await page.mouse.click(right.x, right.y);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0]?.faces.length === 1);
  await page.keyboard.press('Escape');
  await page.selectOption('[data-sim-dir]', '-y'); await setNum('[data-sim-force]', 100);
  await page.waitForFunction(() => window.partcraft.part.studies.simulation.loads[0]?.total === 100);
  await tool('simulation-solve');
  await page.waitForSelector('[data-sim-max-disp]', { timeout: 120000 });
  const rep = (await page.textContent('[data-sim-table]')).replace(/\s+/g, ' ');
  ok(/6082-T6 \(supplier sheet\)/.test(rep) && /supplier sheet 2026-11/.test(rep) && /datasheet table 3/.test(rep) && /Studied as isotropic with E across = 2400/.test(rep), 'the report names the card, its sources and the stiffness used: ' + rep.slice(0, 260));
  await shot('own-materials-report');
  // mass follows the density: 100 × 50 × 20 mm = 100 cm³ × 2.7 = 270 g
  const mass = await pc(() => { const m = window.partcraft.regen.stats; return m ? m.volume * window.partcraft.part.material.density / 1000 : null; });
  ok(mass && Math.abs(mass - 270) < 1, `mass follows the density: ${mass && mass.toFixed(2)} g (100 × 50 × 20 mm × 2.7 g/cm³ = 270 g)`);
  // 6. the title block shows the name
  await choose('design');
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  const words = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent));
  ok(words.some((w) => w.includes('6082-T6 (supplier sheet)')), 'the drawing\'s title block shows the name');
  // 5b. the file keeps the material: open it with no cards of its own
  const text = await pc(() => window.partcraft.host.P.toJSON(window.partcraft.part));
  await pc(() => localStorage.removeItem('partcraft.materials'));
  const ctx2 = await h.browser.newContext({ viewport: { width: 1440, height: 900 }, ...(fs.existsSync('/tmp/claude-0/pc-browser-state.json') ? { storageState: '/tmp/claude-0/pc-browser-state.json' } : {}) });
  const p2 = await ctx2.newPage();
  await p2.goto(h.BASE + '/lab/partcraft');
  await p2.waitForFunction(() => !!window.partcraft && !!window.partcraft.openText, null, { timeout: 60000 });
  await p2.evaluate(() => localStorage.removeItem('partcraft.materials'));
  await p2.evaluate((t) => window.partcraft.openText(t, 'Block.partcraft.json'), text);
  await p2.waitForTimeout(800);
  const m2 = await p2.evaluate(() => window.partcraft.part.material);
  const sel = await p2.$eval('[data-part-material]', (s) => s.options[s.selectedIndex].textContent).catch(() => '');
  ok(m2 && m2.name === '6082-T6 (supplier sheet)' && m2.card && m2.card.E2 === 2400 && /6082-T6/.test(sel), 'a browser with no cards: the part still has its material card (' + sel + ')');
  await ctx2.close();
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-own-materials');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
