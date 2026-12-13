#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw615.mjs — 0.15 MW.615 in the lab page https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel):
 * a broken-out section drawn as a rectangle on a section view, its depth below the cutting plane typed in the panel, then the same on a
 * stepped section; the SVG, DXF and PDF carry it; saved and opened again.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw615.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = path.join(REPO, 'tmp/mw615'); fs.mkdirSync(TMP, { recursive: true });
const a0 = cliArgs();
if (!process.argv.includes('--out')) a0.out = path.join(REPO, 'tmp/mw615/shots');
const h = await startHarness({ ...a0, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && !window.partcraft.drawing.viewDrag, null, { timeout: 30000 }); };
const dr = () => pc(() => window.partcraft.part.drawing || {});
const at = (id, u, v) => pc(([id, u, v]) => {
  const st = window.partcraft.drawing, m = st.sheet.maps[id]; if (!m) return null;
  const [sx, sy] = m.toSheet(u, v), sv = document.querySelector('[data-sheet] svg');
  const p = new DOMPoint(sx, sy).matrixTransform(sv.querySelector('g').getScreenCTM());
  return [p.x, p.y];
}, [id, u, v]);
const clickView = async (id, u, v) => { const p = await at(id, u, v); if (!p) throw new Error('view not on the sheet: ' + id); await page.mouse.click(p[0], p[1]); await wait(200); };
const menu = async (cmd) => { await page.click('[data-drawing-menu] > summary'); await page.click(`[data-drawing-menu] [data-cmd="${cmd}"]`); await wait(150); };
const typeIn = async (name, v) => { const i = page.locator(`[data-props] [data-draw="${name}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settled(); };
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
const area = (segs) => segs.reduce((s, g) => s + (g[0] * g[3] - g[2] * g[1]) / 2, 0);
const gOf = (id) => pc((id) => window.partcraft.drawing.data.breakouts?.[id] || null, id);

try {
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate'); const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20); const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b }); P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); }
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
  await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a1'); await settled();
  await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled();

  console.log('\n== a section by two clicks across the hole, then a rectangle window on it');
  await menu('dr-section'); await clickView('top', 5, 20); await clickView('top', 95, 20.8); await settled();
  await typeIn('cut-at', 20);
  const sec = (await dr()).views.at(-1).id;
  ok(sec && (await pc((id) => !!window.partcraft.drawing.sheet.maps[id], sec)), `Section ${sec} is on the sheet`);
  await menu('dr-breakrect');
  await clickView(sec, 20, 5); await clickView(sec, 45, 15); await settled();
  let d = await dr();
  ok(d.breakouts?.length === 1 && d.breakouts[0].of === sec && d.breakouts[0].shape === 'rect', `Broken-out section (rectangle): accepted on the section view (${d.breakouts?.[0]?.of})`);
  const st = await pc(() => window.partcraft.drawing.data.missing || []);
  ok(!st.includes(d.breakouts?.[0]?.id), 'the window is not "missing"');
  const kid = d.breakouts[0].id;
  await pc((id) => { window.partcraft.drawing.view = id; }, sec);
  await clickView(sec, 95, 3).catch(() => {}); await settled();
  const label = await page.evaluate(() => [...document.querySelectorAll('[data-props] label, [data-props] .pc-field')].map((e) => e.textContent).join('|'));
  ok(/Depth below the cutting plane/.test(label), 'the panel asks for the "Depth below the cutting plane (mm)"');
  await typeIn('breakout-depth', 2);
  let g = await gOf(kid);
  const want = 250 - 20 * Math.sqrt(5);
  ok(g && Math.abs(area(g.cut) - want) < 0.5, `2 mm below the plane: floor ${want.toFixed(2)} mm² (got ${g && area(g.cut).toFixed(2)})`);
  await typeIn('breakout-depth', 7);
  g = await gOf(kid);
  ok(g && Math.abs(area(g.cut) - 250) < 0.5, `7 mm below the plane (under the hole): floor 250 mm² (got ${g && area(g.cut).toFixed(2)})`);
  await shot('mw615-section-window');

  console.log('\n== the same on a stepped section');
  await menu('dr-ssection');
  await clickView('top', 5, 20); await clickView('top', 45, 20); await clickView('top', 55, 10); await clickView('top', 95, 10);
  await page.keyboard.press('Enter'); await settled();
  const vs = (await dr()).views.at(-1);
  ok(vs?.type === 'section' && vs.line.length === 4, 'a stepped section by four clicks');
  await menu('dr-breakrect');
  await clickView(vs.id, 40, 5); await clickView(vs.id, 70, 15); await settled();
  d = await dr();
  const k2 = d.breakouts.at(-1);
  ok(k2.of === vs.id && !(await pc(() => window.partcraft.drawing.data.missing || [])).includes(k2.id), 'a window across the step is accepted');
  await pc((id) => { window.partcraft.drawing.view = id; }, vs.id);
  await clickView(vs.id, 95, 3).catch(() => {}); await settled();
  await typeIn('breakout-depth', 2);
  const g2 = await gOf(k2.id);
  ok(g2 && Math.abs(area(g2.cut) - 300) < 0.5, `across the step: floor 10 × 10 + 20 × 10 = 300 mm² (got ${g2 && area(g2.cut).toFixed(2)})`);
  await shot('mw615-stepped-window');

  console.log('\n== exports and the file');
  const cmds = await pc(() => [...document.querySelectorAll('[data-cmd]')].map((e) => e.dataset.cmd).filter((c) => /^dr-(svg|dxf|pdf)$/.test(c)));
  const pdf = await download(() => tool('dr-pdf'));
  const txt = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
  ok(fs.statSync(pdf).size > 3000 && /Section/.test(txt), `the PDF is made and names the sections (${fs.statSync(pdf).size} bytes)`);
  for (const [cmd, ext] of [['dr-svg', 'svg'], ['dr-dxf', 'dxf']]) {
    if (!cmds.includes(cmd)) { console.log('  note: no ' + cmd + ' command on the toolbar: ' + cmds.join(' ')); continue; }
    const f = await download(() => tool(cmd)), t = fs.readFileSync(f, 'utf8');
    ok(t.length > 2000, `the ${ext.toUpperCase()} is made (${t.length} bytes)`);
  }
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(() => window.partcraft.leaveDrawing());
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved); await built();
  await tool('drawing'); await settled();
  const back = await dr();
  ok(back.breakouts?.length === 2 && back.breakouts[0].of === sec && back.breakouts[0].depth === 7, 'saved and opened again: both windows and their depth');
  ok((await gOf(back.breakouts[0].id))?.cut?.length > 0, 'and the cut-open floor is drawn again');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
