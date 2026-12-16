#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw783.mjs — 0.15 MW.783 in the lab (https://getcadcraft.com/lab/partcraft): Sizes per copy of a Point pattern.
 * A plate with one 4 mm blind hole and a sketch with three points: the pattern, the table, a cleared cell, a changed seed,
 * a paste, save and open, Undo.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw783.mjs [--state <file>] [--out <dir>]
 *   --mesh (or PC_EXACT=0)    the mesh kernel;   --addon    the Exact Solids add-on (over the mesh kernel);   default: OpenCascade
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const ADDON = process.argv.includes('--addon');
const MESH = ADDON || process.argv.includes('--mesh');   // arguments reach the workstation run; PC_EXACT does not
const { state, out } = cliArgs();
const h = await startHarness({ state, out, width: 1280, height: 800, ...(MESH ? { exact: false } : {}) });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b) => Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b));
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'MW783.partcraft.json'), text); await built(); await page.waitForTimeout(300); };
const settle = async () => { await page.waitForTimeout(150); await built(); await page.waitForTimeout(150); };
const state_ = () => pc(() => {
  const w = window.partcraft, r = w.regen, p = w.part.features.find((f) => f.type === 'pointpattern');
  return { vol: r.stats?.volume ?? null, values: p?.values ?? null, status: p ? r.results.get(p.id)?.status : null, message: p ? r.results.get(p.id)?.message || '' : '',
    bad: [...r.results].filter(([, x]) => x.status === 'error').map(([k, x]) => k + ': ' + x.message), engine: r.krn ? r.krn.engine : (r.exact ? 'exact' : 'mesh'),
    note: document.querySelector('[data-pattern-sizes-note]')?.textContent ?? null };
});
const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await page.waitForTimeout(200); };
let ids;
const table = async () => { await select(ids.pat); await page.click(`[data-pattern-sizes="${ids.pat}"]`); await page.waitForSelector('.pc-copysizes'); };
const cell = (n, field) => page.locator(`[data-size-cell="${n}:${ids.hole}.${field}"]`);
const apply = async () => { await page.click('dialog[open] button[data-key="apply"]'); await settle(); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  if (ADDON) {
    await h.open();
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 30000 }).catch(() => {});
    ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is on');
  }
  // the plate, its hole and the sketch of three points
  const make = (opts) => pc((o) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('MW783');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const top = { kind: 'face', feature: e.id, face: 'end' };
    const hs = S.newSketch(); S.addPoint(hs, 5, 10);
    const s2 = P.addFeature(part, 'sketch', { plane: top, sketch: hs });
    const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: o.d, depth: o.depth, through: false });
    const ps = S.newSketch(); for (const x of [5, 18, 32]) S.addPoint(ps, x, 10);
    P.addFeature(part, 'sketch', { plane: top, sketch: ps });
    return { text: JSON.stringify(part), hole: hole.id };
  }, opts);
  // what one hole of each size takes away, measured on this engine from a part with only that hole
  const PLATE = 8000, one = {};
  for (const [d, depth] of [[4, 6], [6, 6], [8, 3], [5, 6]]) {
    const m = await make({ d, depth }); await open(m.text);
    one[`${d}x${depth}`] = PLATE - (await state_()).vol;
  }
  ok(one['4x6'] > 75 && one['4x6'] < 90 && one['8x3'] > one['4x6'], `one hole: ${Object.entries(one).map(([k, v]) => k + ' ' + v.toFixed(3)).join(', ')} mm3`);
  const want = (...keys) => PLATE - keys.reduce((a, k) => a + one[k], 0);

  const m = await make({ d: 4, depth: 6 }); await open(m.text);
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="pointpattern"]'); await settle();
  ids = { hole: m.hole, pat: await pc(() => window.partcraft.part.features.find((f) => f.type === 'pointpattern').id) };
  let s = await state_();
  ok(s.bad.length === 0 && near(s.vol, want('4x6', '4x6', '4x6')), `1. Point pattern from the menu: three equal holes on ${s.engine} (${s.vol?.toFixed(3)} want ${want('4x6', '4x6', '4x6').toFixed(3)}) ${s.bad.join()}`);
  await select(ids.pat);
  s = await state_();
  ok(await page.locator(`[data-pattern-sizes="${ids.pat}"]`).isEnabled() && /same size|original/i.test(s.note || ''), `the panel has Sizes per copy; note: "${s.note}"`);

  await table();
  ok(await page.locator('.pc-copysizes tbody tr').count() === 2 && await page.locator('.pc-copysizes thead th').count() === 3, 'the table: copies 1 and 2, columns diameter and depth');
  ok(await cell(1, 'd').getAttribute('placeholder') === '4', 'a blank cell shows the original\'s size');
  const cellName = await cell(1, 'd').getAttribute('aria-label');
  ok(/1\b/.test(cellName || '') && /diameter/i.test(cellName || ''), `the table's boxes are labelled: "${cellName}"`);
  await cell(1, 'd').fill('6'); await cell(2, 'd').fill('8'); await cell(2, 'depth').fill('3');
  await shot(`mw783-${ADDON ? 'addon' : s.engine}-1-table`);
  await apply();
  s = await state_();
  ok(s.bad.length === 0 && near(s.vol, want('4x6', '6x6', '8x3')), `2. row 1 d 6, row 2 d 8 depth 3: holes differ, the original stays 4 (${s.vol?.toFixed(3)} want ${want('4x6', '6x6', '8x3').toFixed(3)}) ${s.bad.join()}`);
  ok(await pc((id) => window.partcraft.part.features.find((f) => f.id === id).d, ids.hole) === 4, 'the Hole feature still says 4 mm');
  await select(ids.pat); s = await state_();
  ok(/\b2\b/.test(s.note || ''), `the note: "${s.note}"`);
  await pc(() => { const v = window.partcraft.view; v.view('iso'); v.fit(); }); await page.waitForTimeout(500);
  await shot(`mw783-${ADDON ? 'addon' : s.engine}-2-holes`);

  // a bad value stays in the table with words
  await table(); await cell(1, 'd').fill('-2'); await page.click('dialog[open] button[data-key="apply"]'); await page.waitForTimeout(300);
  const problem = await page.locator('[data-sizes-error]').textContent();
  ok(await page.locator('.pc-copysizes').count() === 1 && /Copy 1\b/.test(problem), `a size below zero is refused by copy number: "${problem}"`);
  await page.click('dialog[open] button[data-key="cancel"]'); await settle();

  // 3. clear a cell, change the seed
  await table(); await cell(2, 'd').fill(''); await cell(2, 'depth').fill(''); await apply();
  s = await state_();
  ok(near(s.vol, want('4x6', '6x6', '4x6')) && !s.values?.[2], `3. row 2 cleared: it is the original again (${s.vol?.toFixed(3)})`);
  await select(ids.hole);
  const dia = page.locator(`[data-param-key="${ids.hole}.d"]`);
  const labelOf = (box) => box.evaluate((b) => b.getAttribute('aria-label') || [...(b.labels || [])].map((l) => l.textContent.trim()).join(' '));
  ok(/diameter/i.test(await labelOf(dia)), `the Hole's diameter box is labelled: "${await labelOf(dia)}"`);
  await dia.fill('5'); await dia.press('Tab'); await settle();
  s = await state_();
  ok(near(s.vol, want('5x6', '6x6', '5x6')), `3. the Hole changed to 5: blank cells follow, row 1 stays 6 (${s.vol?.toFixed(3)} want ${want('5x6', '6x6', '5x6').toFixed(3)})`);

  // paste from a spreadsheet, with a heading
  await table();
  await cell(1, 'd').evaluate((box) => { const dt = new DataTransfer(); dt.setData('text/plain', 'Diameter\tDepth\n6\t6\n8\t3\n'); box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  ok(await cell(2, 'd').inputValue() === '8' && await cell(2, 'depth').inputValue() === '3' && await cell(1, 'd').inputValue() === '6', 'a pasted block fills the table, the heading left out');
  await apply();
  s = await state_();
  ok(near(s.vol, want('5x6', '6x6', '8x3')), `after the paste (${s.vol?.toFixed(3)})`);

  // 4. Undo, save, open
  await page.keyboard.press('Control+z'); await settle();
  s = await state_();
  ok(near(s.vol, want('5x6', '6x6', '5x6')), `4. Undo: the table before the paste (${s.vol?.toFixed(3)})`);
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(saved);
  ok(j.version === 105 && JSON.stringify(j.features.find((f) => f.type === 'pointpattern').values) === JSON.stringify({ 1: { [ids.hole + '.d']: '6' } }), `saved: version ${j.version}, values ${JSON.stringify(j.features.find((f) => f.type === 'pointpattern').values)}`);
  await open((await make({ d: 4, depth: 6 })).text);
  await open(saved);
  s = await state_();
  ok(near(s.vol, want('5x6', '6x6', '5x6')) && !!s.values?.[1], `4. saved and opened again: as left (${s.vol?.toFixed(3)})`);
  await table();
  ok(await cell(1, 'd').inputValue() === '6', 'the table opens with the kept size');
  await page.click('dialog[open] button[data-key="cancel"]'); await settle();
  const errors = h.problems.filter((x) => !/status of 429/.test(x));
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
