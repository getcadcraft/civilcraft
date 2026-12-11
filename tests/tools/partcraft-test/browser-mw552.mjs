#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw552.mjs — 0.14 MW.552 on the page (the lab): a block with Print clearance 0.20 and a 6 mm hole that follows the part:
 * the hole is built 6.40 across (the cylinder face's radius) and the panel says drawn 6, made 6.4; clearance 0.30 → 6.60; untick → 6.00;
 * a counterbore grows both diameters, not the depth; the drawing's callout reads the drawn size and the hole table notes the clearance;
 * a part saved before this is unchanged.
 *   node tools/partcraft-test/browser-mw552.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: true });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'mw552'); fs.mkdirSync(TMP, { recursive: true });
const shot = (n) => page.screenshot({ path: path.join(TMP, n + '.png') });
const DEV = '../../public_html/assets/apps/partcraft/dev/';
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), TH = await import(DEV + 'threads.js');
const mk = (name, clear, hole) => {
  const q = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [30, 30]);
  const f0 = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(q, 'extrude', { sketch: f0.id, op: 'add', end: 'blind', depth: 10 });
  if (clear !== undefined) TH.setPrintClearance(q, clear);
  const hs = S.newSketch(); S.addPoint(hs, 15, 15);
  const hf = P.addFeature(q, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 10], n: [0, 0, 1] }, sketch: hs });
  const f = P.addFeature(q, 'hole', { sketch: hf.id, depth: 10, through: true, ...hole });
  return { q, id: f.id };
};
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); };
const radii = () => pc(() => window.partcraft.regen.faces.filter((f) => f.type === 'cylinder').map((f) => +(2 * f.r).toFixed(4)).sort((a, b) => a - b));
const read = (fn) => pc(fn);
try {
  console.log('\n== MW.552: holes follow the Print clearance');
  const a = mk('Pin', 0.2, { d: 6 });
  await open(P.toJSON(a.q), 'Pin.partcraft.json');
  ok((await radii()).join() === '6.4', '1: the hole is built 6.4 across: ' + (await radii()).join());
  await pc((id) => window.partcraft.selectFeature(id), a.id); await page.waitForTimeout(500);
  const note = page.locator('[data-props] [data-hole-follow-note]');
  ok(await note.count() === 1 && /Drawn 6 mm, made 6\.4 mm/.test(await note.textContent()), '1: the panel: ' + (await note.textContent()));
  await shot('01-panel');
  // 2: the part's clearance to 0.30
  await pc((id) => { const P0 = window.partcraft; return import('/assets/apps/partcraft/dev/threads.js').then((T) => { T.setPrintClearance(P0.part, 0.3); P0.rebuild && P0.rebuild(); }); }, a.id);
  await built(); await page.waitForTimeout(800);
  ok((await radii()).join() === '6.6', '2: clearance 0.30: the hole is built ' + (await radii()).join());
  // 3: untick in the panel
  await page.locator("xpath=//*[@data-props or contains(@class,'pc-right')]//*[normalize-space(text())=\"Follow the part's Print clearance\"]/following::input[@type='checkbox'][1]").uncheck(); await built(); await page.waitForTimeout(600);
  ok((await radii()).join() === '6', '3: unticked: ' + (await radii()).join());
  await page.locator("xpath=//*[@data-props or contains(@class,'pc-right')]//*[normalize-space(text())=\"Follow the part's Print clearance\"]/following::input[@type='checkbox'][1]").check(); await built(); await page.waitForTimeout(600);
  ok((await radii()).join() === '6.6', '3: ticked again: ' + (await radii()).join());
  // counterbore for an M4 screw: both diameters grow, the depth does not
  const c = mk('Cb', 0.2, { kind: 'cbore', d: 4.5, cboreD: 8, cboreDepth: 4 });
  await open(P.toJSON(c.q), 'Cb.partcraft.json');
  const cb = await radii(), depth = await read(() => window.partcraft.part.features.at(-1).cboreDepth);
  ok(cb.join() === '4.9,8.4' && depth === 4, '3: counterbore 4.5 / 8 built ' + cb.join(' / ') + ', depth ' + depth);
  // 4: drawing callout and hole table
  const info = await pc(async () => {
    const D = await import('/assets/apps/partcraft/dev/drawing.js'), p = window.partcraft;
    const hs = D.partHoles(p.part, p.regen); if (!hs) return null;
    const rows = D.holeTableRows(hs, 'top', { u0: 0, v0: 0 });
    return { callout: hs[0].callout, dia: hs[0].dia, gap: hs[0].gap, rows: rows.rows.length };
  });
  ok(info && /Ø4\.5/.test(info.callout) && info.gap === 0.2, '4: callout reads the drawn size: ' + (info && info.callout));
  await open(P.toJSON(a.q), 'Pin2.partcraft.json');
  const svg = await pc(async () => { const D = await import('/assets/apps/partcraft/dev/drawing.js'), p = window.partcraft; const hs = D.partHoles(p.part, p.regen); return JSON.stringify(hs.map((x) => [x.callout, x.dia, x.gap])); });
  ok(/Ø6 THRU|Ø6\b/.test(svg) && /0\.2/.test(svg), '4: callout Ø6 and gap 0.2 (' + svg + ')');
  await pc(() => window.partcraft.exactReady());
  await built();
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  await page.locator('.pc-right label', { hasText: /^Hole table$/ }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption('front');
  await page.waitForSelector('[data-hole-count]', { timeout: 20000 });
  const sheetText = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent).join(' | '));
  console.log("    sheet: " + sheetText.slice(0, 600));
  ok(/Ø6 THRU/.test(sheetText) && /\+ print clearance 0\.20/.test(sheetText) && !/6\.[46]/.test(sheetText.replace(/0\.20/g, '')), '4: the drawing: callout Ø6, table note "+ print clearance 0.20"');
  await shot('02-drawing');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.partcraft.mode === 'model').catch(() => {});
  // 5: a part saved before this row: nothing changed
  const old = mk('Old', undefined, { d: 6 });
  const text = P.toJSON(old.q);
  await open(text, 'Old.partcraft.json');
  ok((await radii()).join() === '6' && !/followHole/.test(text) && JSON.parse(text).version < 50, '5: an old part: hole 6, no new field, version ' + JSON.parse(text).version);
  await pc(async () => { (await import('/assets/apps/partcraft/dev/threads.js')).setPrintClearance(window.partcraft.part, 0.4); window.partcraft.rebuild && window.partcraft.rebuild(); });
  await built(); await page.waitForTimeout(600);
  ok((await radii()).join() === '6', '5: setting the clearance leaves the old hole at 6');
  const mine = h.problems.filter((p) => !/status of 429/.test(p));
  ok(mine.length === 0, 'no console errors' + (mine.length ? ': ' + mine.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
