#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-title-mass.mjs — 0.14 MW.464 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A steel block 100 x 50 x 20 and its drawing: Material Steel, Mass 785 g; 40 deep: 1.570 kg; aluminium: 540 g; typed mass and material in the
 * Title block form (marked, then Reset); no material: a dash; PDF, SVG and DXF downloaded with the cell in each; an inch sheet shows lb.
 *   PC_EXACT=0 node tools/partcraft-test/browser-title-mass.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const imp = (f) => import(pathToFileURL(DEV + f).href);
const P = await imp('part.js'), S = await imp('sketch.js'), { solveSketch } = await imp('solver.js');
const block = () => {
  const part = P.newPart('Block'), sk = S.newSketch(), r = S.addRect(sk, [0, 0], [100, 50]);
  S.addConstraint(sk, 'distance', [r.lines[0]]); S.addConstraint(sk, 'distance', [r.lines[1]]);
  solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  part.material = { name: 'Steel', density: 7.85 };
  return P.toJSON(part);
};
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw464/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const cellOf = (label) => pc((label) => { const s = window.partcraft.drawing.sheet; const i = s.texts.findIndex((q) => q.text === label); return i < 0 ? null : (s.texts.find((q, j) => j > i && Math.abs(q.x - s.texts[i].x) < 1e-6 && q.y < s.texts[i].y && s.texts[i].y - q.y < 8)?.text ?? ''); }, label);
const waitCell = (label, want) => page.waitForFunction(([label, want]) => { const s = window.partcraft.drawing?.sheet; if (!s) return false; const i = s.texts.findIndex((q) => q.text === label); return i >= 0 && s.texts.some((q, j) => j > i && Math.abs(q.x - s.texts[i].x) < 1e-6 && q.text === want); }, [label, want], { timeout: 15000 }).then(() => true, () => false);
const field = (k) => page.locator(`[data-props] [data-title-field="${k}"]`);
const type = async (loc, v) => { await loc.fill(v); await loc.press('Enter'); await page.waitForTimeout(150); };
const edit = (fn, a) => pc(([src, a]) => window.partcraft.commit('mw464', () => { const p = window.partcraft.part; (new Function('p', 'a', src))(p, a); }), [fn, a]);

try {
  console.log('\n== MW.464 mass in the title block');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), block());
  await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  ok(await waitCell('Mass', '785 g'), '1. Steel block 100 x 50 x 20: Mass 785 g (' + (await cellOf('Mass')) + ')');
  ok((await cellOf('Material')) === 'Steel', '1. Material Steel');
  await shot('01-steel-block');

  await edit('p.features.find((f) => f.type === "extrude").depth = 40');
  ok(await waitCell('Mass', '1.570 kg'), '2. 100 x 50 x 40: the mass doubled, 1.570 kg (' + (await cellOf('Mass')) + ')');
  await edit('p.material = { name: "Aluminum 6061", density: 2.7 }');
  ok(await waitCell('Mass', '540 g'), '2. aluminium: it drops to 540 g (' + (await cellOf('Mass')) + ')');
  ok((await cellOf('Material')) === 'Aluminum 6061', '2. Material Aluminum 6061');

  await page.waitForSelector('[data-props] [data-title-field="mass"]');
  ok((await field('mass').getAttribute('placeholder')) === '540 g' && (await field('material').getAttribute('placeholder')) === 'Aluminum 6061', '3. the form shows the part\'s own values as placeholders');
  ok((await field('mass').getAttribute('data-typed')) === '0' && await page.locator('[data-title-reset="mass"]').isDisabled(), '3. nothing typed: not marked, Reset off');
  await type(field('mass'), '0.8 kg');
  ok(await waitCell('Mass', '0.8 kg'), '3. typed "0.8 kg": the cell shows it (' + (await cellOf('Mass')) + ')');
  ok((await field('mass').getAttribute('data-typed')) === '1' && await page.locator('[data-title-reset="mass"]').isEnabled(), '3. a typed value is marked');
  await shot('02-typed-mass');
  await page.locator('[data-title-reset="mass"]').click();
  ok(await waitCell('Mass', '540 g'), '3. Reset: back to the part\'s 540 g (' + (await cellOf('Mass')) + ')');
  await type(field('material'), 'Brass');
  ok(await waitCell('Material', 'Brass'), '3. typed material Brass shows');
  await page.locator('[data-title-reset="material"]').click();
  ok(await waitCell('Material', 'Aluminum 6061'), '3. Reset: material back to the part\'s');

  await edit('delete p.material');
  ok(await waitCell('Mass', '—'), '4. no material: the mass cell shows a dash (' + (await cellOf('Mass')) + ')');
  await shot('03-no-material');
  await edit('p.material = { name: "Steel", density: 7.85 }');
  ok(await waitCell('Mass', '1.570 kg'), '4. material back: 1.570 kg');

  // 5. the writers
  const dir = path.join(h.OUT, 'files'); fs.mkdirSync(dir, { recursive: true });
  const save = async (cmd, name) => { const dl = page.waitForEvent('download'); await page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), cmd); const d = await dl; const f = path.join(dir, name); await d.saveAs(f); return f; };
  const pdf = await save('dr-pdf', 'block.pdf'), svg = await save('dr-svg', 'block.svg'), dxf = await save('dr-dxf', 'block.dxf');
  const pdfText = spawnSync('pdftotext', [pdf, '-'], { encoding: 'utf8' }).stdout || '';
  ok(/Mass/.test(pdfText) && /1\.570 kg/.test(pdfText), '5. PDF has the Mass cell: ' + (pdfText.match(/1\.570 kg/) || ['missing'])[0]);
  ok(/Mass/.test(fs.readFileSync(svg, 'utf8')) && fs.readFileSync(svg, 'utf8').includes('1.570 kg'), '5. SVG has the Mass cell');
  ok(/Mass/.test(fs.readFileSync(dxf, 'utf8')) && fs.readFileSync(dxf, 'utf8').includes('1.570 kg'), '5. DXF has the Mass cell');
  await edit('p.drawing = { ...(p.drawing || {}), units: { unit: "in", style: "decimal" } }');
  ok(await waitCell('Mass', '3.46 lb'), '5. an inch drawing shows lb: 1570 g = 3.46 lb (' + (await cellOf('Mass')) + ')');
  await shot('04-inch');
  const svgIn = await save('dr-svg', 'block-in.svg');
  ok(fs.readFileSync(svgIn, 'utf8').includes('3.46 lb'), '5. the inch SVG has 3.46 lb');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' / ') : ''));
  await h.finish();
} catch (e) { await h.failed(e); await h.browser.close(); process.exit(1); }
