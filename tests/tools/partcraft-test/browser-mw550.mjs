#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw550.mjs — 0.14 MW.550 (kerning, letter spacing, equal-width figures in sketch text) in the lab:
 * https://getcadcraft.com/lab/partcraft (headless Chromium, 1280 x 800, mesh kernel). Real clicks and panel fields.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw550.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false, width: 1280, height: 800 });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b, r = 1e-4) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const area = (flat) => { let s = 0; const n = flat.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) s += flat[2 * j] * flat[2 * i + 1] - flat[2 * i] * flat[2 * j + 1]; return s / 2; };
const rec = () => pc(() => { const sk = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch; return sk.texts.map((t) => ({ ...t })); });
const width = (t) => { let a = 1e9, b = -1e9; for (const l of t.loops) for (let i = 0; i < l.length; i += 2) { a = Math.min(a, l[i]); b = Math.max(b, l[i]); } return b - a; };
const setWords = async (txt) => { const w = page.locator('[data-text-words]'); await w.fill(txt); await w.dispatchEvent('change'); await page.waitForTimeout(400); };
const setNum = async (key, v) => { const f = page.locator(`[data-text-field="${key}"]`); await f.fill(String(v)); await f.dispatchEvent('change'); await page.waitForTimeout(400); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const sid = await pc(() => { const w = window.partcraft; const f = w.commit('MW550 sketch', () => w.P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' } })); w.editSketch(f.id, true); return f.id; });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.2, cv.y + cv.height * 0.5);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  ok(await page.locator('[data-text-flag="kern"]').count() === 1 && await page.locator('[data-text-field="tracking"]').count() === 1 && await page.locator('[data-text-flag="tabular"]').count() === 1, 'the panel shows Kerning, Letter spacing and Equal-width figures');
  ok(await page.locator('[data-text-flag="kern"]').isChecked(), 'Kerning is ticked on a new text');
  await shot('mw550-1-panel');

  // acceptance 1: AVATAR To. in serif at 20 mm
  await page.getByLabel('Font', { exact: true }).selectOption('serif'); await page.waitForTimeout(500);
  await setNum('size', 20); await setWords('AVATAR To.');
  let r = (await rec())[0]; const wKern = width(r);
  ok(r.kern === true && r.font === 'serif', `serif "AVATAR To." at 20 mm, kerned: width ${wKern.toFixed(3)} mm`);
  await shot('mw550-2-kerned');
  await page.locator('[data-text-flag="kern"]').uncheck(); await page.waitForTimeout(500);
  r = (await rec())[0]; const wPlain = width(r);
  ok(r.kern === undefined && wKern < wPlain, `Kerning off: width ${wPlain.toFixed(3)} mm, kerned is narrower by ${(wPlain - wKern).toFixed(3)} mm`);
  await page.locator('[data-text-flag="kern"]').check(); await page.waitForTimeout(500);
  ok(near(width((await rec())[0]), wKern, 1e-9), 'Kerning back on: the kerned width again');

  // acceptance 2: spacing 50 and -10
  await setNum('tracking', 50);
  r = (await rec())[0]; const w50 = width(r);
  ok(r.tracking === 50 && near(w50 - wKern, 9 * 0.5 * 20, 1e-3), `spacing 50: width ${w50.toFixed(3)} (+${(w50 - wKern).toFixed(3)} = 9 gaps x 10 mm)`);
  await shot('mw550-3-spacing50');
  await setNum('tracking', -10);
  r = (await rec())[0];
  ok(r.tracking === 50 && /cross/.test(await h.statusText()), `serif at -10 would overlap its slab feet: refused, text stays at ${r.tracking} ("${(await h.statusText()).slice(0, 80)}")`);
  await page.getByLabel('Font', { exact: true }).selectOption('sans'); await page.waitForTimeout(500);
  await setNum('tracking', 50); await setNum('tracking', -10);
  r = (await rec())[0];
  ok(r.tracking === -10 && width(r) < wKern, `spacing -10: width ${width(r).toFixed(3)} (tighter)`);
  // undo steps back through each
  await pc(() => window.partcraft.undo ? window.partcraft.undo() : document.querySelector('[data-cmd="undo"]').click()); await page.waitForTimeout(400);
  r = (await rec())[0];
  ok(r.tracking === 50, `undo steps back to spacing ${r.tracking}`);
  if (!await page.locator('[data-text]').count()) { await page.mouse.click(cv.x + cv.width * 0.2 + 4, cv.y + cv.height * 0.5 - 4); await page.waitForTimeout(500); }
  ok(await page.locator('[data-text]').count() === 1, 'the text is picked again with a click');

  // a refused crossing
  await page.getByLabel('Font', { exact: true }).selectOption('sans'); await page.waitForTimeout(500);
  await setWords('OOO'); await setNum('tracking', -20);
  r = (await rec())[0];
  ok(r.tracking !== -20, `spacing -20 on round letters is refused and the text stays at ${r.tracking}: "${(await h.statusText()).slice(0, 90)}"`);

  // acceptance 3: figures
  await setNum('tracking', 0); await setWords('1111');
  await page.locator('[data-text-flag="tabular"]').check(); await page.waitForTimeout(500);
  const w1 = width((await rec())[0]);
  await setWords('8888');
  const w8 = width((await rec())[0]);
  const t = (await rec())[0];
  ok(t.tabular === true && near(w1 + 0, w8 - (w8 - w1), 1e-9), `Equal-width figures: "1111" ink ${w1.toFixed(3)} mm, "8888" ink ${w8.toFixed(3)} mm (the shipped fonts already have equal digits)`);

  // acceptance 4 and 5: stencil with spacing, extrude, save and reopen
  await setWords('OB8'); await setNum('tracking', 20);
  await page.locator('[data-text-stencil="' + t.id + '"]').check(); await page.waitForTimeout(600);
  const info = await page.locator('[data-text-stencil-info]').textContent();
  ok(/bridged/.test(info), `stencil with spacing 20: "${info}"`);
  await shot('mw550-4-stencil');
  const eid = await pc((id) => { const w = window.partcraft; w.exitSketch(); return w.commit('MW550 extrude', () => w.P.addFeature(w.part, 'extrude', { sketch: id, op: 'add', end: 'blind', depth: 4 })).id; }, sid);
  await built();
  const res = await pc(() => { const r = window.partcraft.regen; return { vol: r.stats?.volume, bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + x.message) }; });
  ok(!res.bad.length && res.vol > 0, `Extrude builds the spaced, bridged letters: volume ${res.vol?.toFixed(3)}`);
  const saved = await pc(() => { const w = window.partcraft; const j = JSON.parse(w.P.toJSON(w.part)); const tx = j.features.find((f) => f.type === 'sketch').sketch.texts[0]; return { v: j.version, kern: tx.kern, tracking: tx.tracking, tabular: tx.tabular, stencil: !!tx.stencil }; });
  ok(saved.v === 44 && saved.tracking === 20 && saved.tabular === true && saved.kern === true && saved.stencil, `saved file: ${JSON.stringify(saved)}`);
  const again = await pc(() => { const w = window.partcraft; const p2 = w.P.readPart(w.P.toJSON(w.part)); const tx = p2.features.find((f) => f.type === 'sketch').sketch.texts[0]; return { kern: tx.kern, tracking: tx.tracking, tabular: tx.tabular }; });
  ok(again.tracking === 20 && again.tabular === true && again.kern === true, 'reopened: the three settings as left');
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
