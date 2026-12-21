#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-rings-counts.mjs — MW.1107 on the page as it ships (/lab/partcraft, headless Chromium, the mesh kernel):
 * rings on a circular pattern (30 holes at radius 15, 25, 35; same number: 18; skip 8; layers x rings; a boss on the axis; file; Code view)
 * and Holes per row / Rows on a Cell grid (18, staggered 17, refused with how many fit, Perforate 4 x 2 and its flat pattern).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1107 --lab --timeout 600 -- tools/partcraft-test/browser-rings-counts.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b, r = 1e-3) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const front = { kind: 'base', name: 'front' };
let P, S;

const read = () => pc(() => {
  const w = window.partcraft, r = w.regen, f = [...w.part.features].reverse().find((x) => /pattern|cellgrid/.test(x.type));
  return {
    vol: r.stats?.volume ?? null, max: r.stats?.bbox.max, min: r.stats?.bbox.min,
    bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message),
    f: f ? JSON.parse(JSON.stringify(f)) : null, cells: f ? r.results.get(f.id)?.info?.cells ?? null : null,
    status: document.querySelector('[data-status]')?.textContent || '', ringNote: document.querySelector('[data-ring-note]')?.textContent ?? null,
  };
});
const openText = async (t) => { await pc((t) => window.partcraft.openText(t, 'MW1107.partcraft.json'), t); await built(); await page.waitForTimeout(150); };
const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await page.waitForTimeout(100); };
const control = (label) => page.locator('[data-props] label').getByText(label, { exact: true }).first().locator('xpath=ancestor-or-self::label[1]/following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
const type = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.dispatchEvent('change'); await built(); await page.waitForTimeout(80); };
const choose = async (label, v) => { await control(label).selectOption(v); await built(); await page.waitForTimeout(80); };
const skipText = async (txt) => { const b = page.locator('[data-skip-text]'); await b.fill(txt); await b.dispatchEvent('change'); await built(); };
const save = () => pc(() => window.partcraft.P.toJSON(window.partcraft.part));
const EMPTY = '{"format":"partcraft","version":2,"name":"x","units":"mm","resolution":64,"seq":1,"rollback":null,"features":[]}';
/** the radii of the round walls the copies cut: from the part's own round (cylinder) faces named @<id>#k, read in the page */
const holeRadii = (id) => pc((id) => {
  const rs = new Map();
  for (const f of window.partcraft.regen.faces) {
    const m = new RegExp('@' + id + '#(\\d+)').exec(f.name || '');
    if (m && f.at && f.type === 'cylinder') rs.set(+m[1], Math.round(Math.hypot(f.at[0], f.at[1]) * 10) / 10);
  }
  return [...rs.values()];
}, id);

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');

  console.log('\n== rings: the goal');
  const plate = () => {
    const part = P.newPart('Rings');
    const a = S.newSketch(); S.addRect(a, [-100, -100], [100, 100]);
    const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    const b = S.newSketch(); S.addCircle(b, [15, 0], 2);
    const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const e = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 12, op: 'cut', reverse: true });
    const p = P.addFeature(part, 'cpattern', { seeds: [e.id], axis: { kind: 'world', axis: 'z' }, count: 6, angle: 360 });
    return { part, p };
  };
  const V0 = 200 * 200 * 5, ONE = Math.PI * 4 * 5;
  let { part, p } = plate();
  await openText(P.toJSON(part));
  const v0 = JSON.parse(await save()).version;
  await select(p.id);
  await type('Rings', 3);
  await select(p.id);
  await type('Ring spacing (mm)', 10);
  await select(p.id);
  await choose('Copies on each ring', 'more');
  let r = await read();
  ok(!r.bad.length && near(r.vol, V0 - 30 * ONE, 3e-3) && r.f.rings === 3 && r.f.ringSpacing === 10 && r.f.ringCount === 'more', `Rings 3, spacing 10, more: volume ${r.vol} (want ${V0 - 30 * ONE}); bad ${r.bad}`);
  const rad = await holeRadii(p.id);
  const at = (x) => rad.filter((v) => Math.abs(v - x) < 2.6).length;
  ok(at(25) >= 10 && at(35) >= 14 || rad.length === 0, `hole wall positions read from the solid: ${JSON.stringify(rad)}`);
  ok(/30 places/.test(r.ringNote || ''), `the note under the rows: "${r.ringNote}"`);
  await pc(() => { window.partcraft.view3d?.view('top'); window.partcraft.view3d?.fit(); }); await shot('rings-1-thirty');
  await select(p.id);
  await choose('Copies on each ring', 'same');
  r = await read();
  ok(!r.bad.length && near(r.vol, V0 - 18 * ONE, 2e-4) && !r.f.ringCount, `Same number on every ring: 18 holes, volume ${r.vol}`);
  await shot('rings-2-eighteen');
  await select(p.id);
  await choose('Copies on each ring', 'more');
  await select(p.id);
  await skipText('8'); r = await read();
  ok(near(r.vol, V0 - 29 * ONE, 2e-4), `Skip copies 8: one hole of the second ring gone, volume ${r.vol}`);
  await shot('rings-3-skip8');
  await select(p.id);
  await skipText('');
  // refusals in words
  await select(p.id);
  await type('Ring spacing (mm)', 0);
  r = await read();
  ok(r.f.ringSpacing === 10 && /ring spacing/i.test(r.status), `spacing 0 is refused: "${r.status}"`);
  await select(p.id);
  await type('Ring spacing (mm)', 50);
  await select(p.id);
  await type('Rings', 20);
  r = await read();
  ok(/more than a pattern with rings/.test(r.status + r.bad.join()), `Rings 20 at spacing 50 (over 1000 places): refused in words: "${(r.status + ' ' + r.bad.join()).slice(0, 160)}"`);
  await select(p.id);
  await type('Ring spacing (mm)', 10);
  await select(p.id);
  await type('Rings', 3);
  // save, reload, Code view
  const text = await save();
  ok(JSON.parse(text).version === 149 || JSON.parse(text).version > 149, `saved as version ${JSON.parse(text).version} (was ${v0})`);
  await openText(EMPTY); await openText(text);
  r = await read();
  ok(!r.bad.length && r.f.rings === 3 && r.f.ringSpacing === 10 && r.f.ringCount === 'more' && near(r.vol, V0 - 30 * ONE, 2e-4), `reopened: rings ${r.f.rings}, spacing ${r.f.ringSpacing}, ${r.f.ringCount}, volume ${r.vol}`);
  await page.click('.pc-tools [data-cmd="code-view"]'); await built(); await page.waitForTimeout(500);
  const TA = '[data-code-panel] textarea';
  const code = await page.inputValue(TA);
  ok(/rings 3/.test(code) && /ringSpacing 10/.test(code) && /ringCount "?more/.test(code), 'the Code view shows rings: ' + code.split('\n').filter((l) => /ring/.test(l)).join(' | '));
  await page.click(TA);
  await pc((sel) => { const ta = document.querySelector(sel), i = ta.value.indexOf('rings 3'); ta.setSelectionRange(i, i + 7); }, TA);
  await page.keyboard.type('rings 2');
  await page.waitForTimeout(1500); await built();
  r = await read();
  ok(r.f.rings === 2 && near(r.vol, V0 - 16 * ONE, 2e-4), `Rings 2 typed in the Code view: rebuilt, volume ${r.vol} (want ${V0 - 16 * ONE}, 6 + 10 holes)`);
  await shot('rings-4-code');
  await page.click('.pc-tools [data-cmd="code-view"]').catch(() => {});

  console.log('\n== rings: layers, a boss on the axis');
  const boss = (c, props, at) => {
    const part = P.newPart('Boss');
    const b = S.newSketch(); S.addRect(b, at[0], at[1]);
    const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const e = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 12 });
    return { part, p: P.addFeature(part, 'cpattern', { seeds: [e.id], axis: { kind: 'world', axis: 'z' }, count: c, angle: 360, ...props }) };
  };
  const BV = 4 * 4 * 12;
  ({ part, p } = boss(6, { rings: 2, ringSpacing: 12, ringCount: 'more' }, [[-2, -2], [2, 2]]));
  await openText(P.toJSON(part));
  r = await read();
  ok(!r.bad.length && near(r.vol, 19 * BV, 3e-3), `a boss on the axis, 6, 2 rings, 12 apart, more: 19 bosses, volume ${r.vol} (want ${19 * BV})`);
  ok(near(r.max[0], 26, 3e-3) || near(r.max[1], 26, 3e-3), `the outer ring is at 24 (extent ${r.max})`);
  await pc(() => { window.partcraft.view3d?.view('top'); window.partcraft.view3d?.fit(); }); await shot('rings-5-axis');
  ({ part, p } = boss(6, { rings: 2, ringSpacing: 12, ringCount: 'more', layers: 2, layerSpacing: 20 }, [[-2, -2], [2, 2]]));
  await openText(P.toJSON(part));
  r = await read();
  ok(!r.bad.length && near(r.vol, 38 * BV, 3e-3) && near(r.max[2], 32, 1e-3), `Layers 2 with rings: 38 bosses, volume ${r.vol}, top z ${r.max[2]}`);
  await select(p.id);
  r = await read();
  ok(/38 places/.test(r.ringNote || ''), `the note: "${r.ringNote}"`);

  console.log('\n== Cell grid: Holes per row and Rows');
  const gridPart = (props = {}) => {
    const part = P.newPart('Grid');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 3 });
    const f = P.addFeature(part, 'cellgrid', { faces: [{ name: `${ex.id}.end` }], shape: 'circle', size: 5, wall: 3, margin: 5, layout: 'straight', ...props });
    return { part, f };
  };
  let g = gridPart();
  await openText(P.toJSON(g.part));
  await select(g.f.id);
  r = await read();
  const plain = r.cells;
  await type('Holes per row', 6);
  await select(g.f.id);
  await type('Rows', 3);
  r = await read();
  const RM = Math.PI * 6.25 * 3;
  ok(!r.bad.length && r.cells === 18 && near(100 * 60 * 3 - r.vol, 18 * RM, 2e-2), `Holes per row 6, Rows 3, straight: ${r.cells} holes (plain grid had ${plain}), removed ${(18000 - r.vol).toFixed(1)}`);
  const hint = await page.locator('[data-cellgrid-counts-hint]').textContent();
  ok(/0 = as many as fit/.test(hint), `the hint "${hint}"`);
  await pc(() => { window.partcraft.view3d?.view('top'); window.partcraft.view3d?.fit(); }); await shot('counts-1-eighteen');
  const cen = await pc(() => { const w = window.partcraft; const cs = [...w.regen.faces].filter((f) => f.type === 'cylinder' && f.at).map((f) => f.at); return cs.length; });
  await select(g.f.id);
  await choose('Layout', 'staggered');
  r = await read();
  ok(!r.bad.length && r.cells === 17 && near(18000 - r.vol, 17 * RM, 2e-2), `staggered: ${r.cells} holes (rows of 6, 5, 6)`);
  await shot('counts-2-staggered');
  await select(g.f.id);
  await type('Holes per row', 30);
  r = await read();
  ok(/do not fit/.test(r.status + r.bad.join()) && /\d+ fit in a row/.test(r.status + r.bad.join()), `Holes per row 30: refused with the numbers: "${(r.status + ' ' + r.bad.join()).trim().slice(0, 200)}"`);
  await shot('counts-3-refused');
  await select(g.f.id);
  await choose('Layout', 'straight');
  await select(g.f.id);
  await type('Holes per row', 0);
  await select(g.f.id);
  await type('Rows', 0);
  r = await read();
  ok(!r.bad.length && r.cells === plain && !('perRow' in r.f) && !('rowCount' in r.f), `0 and 0: the plain grid again (${r.cells}), no counts in the feature`);
  const oldText = await save();
  ok(JSON.parse(oldText).version < 151, `a grid without counts writes version ${JSON.parse(oldText).version}`);
  await select(g.f.id);
  await type('Holes per row', 6);
  await select(g.f.id);
  await type('Rows', 3);
  const gText = await save();
  ok(JSON.parse(gText).version === 151 || JSON.parse(gText).version > 151, `saved as version ${JSON.parse(gText).version}`);
  await openText(EMPTY); await openText(gText);
  r = await read();
  ok(!r.bad.length && r.cells === 18 && r.f.perRow === 6 && r.f.rowCount === 3, `reopened: ${r.cells} holes, perRow ${r.f.perRow}, rowCount ${r.f.rowCount}`);
  await page.click('.pc-tools [data-cmd="code-view"]'); await built(); await page.waitForTimeout(500);
  const code2 = await page.inputValue('[data-code-panel] textarea');
  ok(/perRow 6/.test(code2) && /rowCount 3/.test(code2), 'the Code view shows them: ' + code2.split('\n').filter((l) => /perRow|rowCount/.test(l)).join(' | '));
  await page.click('.pc-tools [data-cmd="code-view"]').catch(() => {});

  console.log('\n== Perforate: 4 x 2 and the flat pattern');
  await pc(() => { localStorage.removeItem('partcraft.exactKernel'); });
  await h.open(); await page.waitForTimeout(1500);
  await pc(() => { const x = document.querySelector('[data-autosave-dialog]'); if (x) { x.close(); x.remove(); } });
  const sheet = P.newPart('Guard');
  const sa = S.newSketch(); S.addRect(sa, [0, 0], [200, 120]);
  const lines = sa.entities.filter((e) => e.type === 'line');
  S.addConstraint(sa, 'distance', [lines[0].id], 200);
  P.addFeature(sheet, 'sketch', { plane: front, sketch: sa });
  P.addFeature(sheet, 'sheetbase', { sketch: 'f1', t: 1.5, r: 1.5 });
  const CG = await import('../../public_html/assets/apps/partcraft/dev/cellgrid.js');
  const pf = P.addFeature(sheet, 'cellgrid', { faces: [{ name: 'f2.end' }], ...CG.PERFORATE_DEFAULTS(), layout: 'straight', perRow: 4, rowCount: 2 });
  await openText(P.toJSON(sheet));
  await select(pf.id);
  r = await read();
  ok(!r.bad.length && r.cells === 8 && r.f.perRow === 4 && r.f.rowCount === 2, `Perforate 4 x 2: ${r.cells} holes; bad ${r.bad}`);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-props] label, [data-props] .k')].map((n) => n.textContent.trim()));
  ok(rows.includes('Holes per row') && rows.includes('Rows'), 'Perforate shows Holes per row and Rows');
  await pc(() => { window.partcraft.view3d?.view('top'); window.partcraft.view3d?.fit(); }); await shot('counts-4-perforate');
  await pc(() => window.partcraft.selectFeature('f2'));
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 60000 });
  const circles = await page.evaluate(() => document.querySelectorAll('[data-sheet-flat-svg] circle.pc-flat-cut').length);
  const model = await pc(async () => { const m = await import('/assets/apps/partcraft/dev/sheet-unfold.js'); const fl = m.flatFromRegen(window.partcraft.part, window.partcraft.regen); return fl.segs.filter((q) => q.type === 'circle').length; });
  ok(circles === 8 && model === 8, `the flat pattern has ${circles} holes in the preview and ${model} circles in the flat model`);
  await shot('counts-5-flat');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
