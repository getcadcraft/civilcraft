#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-mw1056-attach.mjs — 0.16 MW.1056 in the lab: Attach again for an ordinate series, a leader note and a surface texture symbol, and
 * Point at another body for a balloon on a part drawing, all by real clicks. A plate with three holes; its series, leader note, symbol and a
 * dimension; the last hole is suppressed so they are flagged; each is attached again by hand; one Undo brings the lost state back; save and
 * reopen; a part of two bodies with a balloon. Run on the workstation (lab) with tools/gpu-remote/run.sh --lab.
 *   node tools/partcraft-test/browser-mw1056-attach.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const wait = (ms = 200) => page.waitForTimeout(ms);
const appProblems = () => h.problems.filter((p) => !/status of 429/.test(p));
const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
const sheetOf = (id, u, v) => pc(([id, u, v]) => window.partcraft.drawing.sheet.maps[id].toSheet(u, v), [id, u, v]);
const clickSheet = async (x, y) => { const p = await toScreen(x, y); await page.mouse.click(p[0], p[1]); await wait(150); };
const at = async (id, u, v) => { const s = await sheetOf(id, u, v); await clickSheet(s[0], s[1]); };
const off = async (id, u, v, dx, dy) => { const s = await sheetOf(id, u, v); await clickSheet(s[0] + dx, s[1] + dy); };
const settled = async () => { await wait(200); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(100); };
const status = () => h.statusText();
const dr = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.drawing || {})));
const menu = async (cmd) => { await page.click('[data-dims-menu] > summary'); await page.click(`[data-dims-menu] [data-cmd="dr-${cmd}"]`); await wait(180); };
const amenu = async (cmd) => { await page.click('[data-annot-menu] > summary'); await page.click(`[data-annot-menu] [data-cmd="dr-${cmd}"]`); await wait(200); };
const enter = async () => { await h.tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 }); await settled(); };
const open = async (json) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await built(); if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await wait(300); } };
const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const series = () => pc(() => window.partcraft.drawing.sheet.ordinates.map((q) => ({ id: q.id, lost: q.lost, lostRefs: q.lostRefs, text: q.numbers.map((n) => n.text).join(' '), boxes: q.numbers.map((n) => n.box) })));
const entry = (list, id) => pc(([list, id]) => { const q = window.partcraft.drawing.sheet[list].find((x) => x.id === id); return q ? { lost: !!q.lost, box: q.box } : null; }, [list, id]);
const clickBox = async (b) => { const p = await toScreen(...mid(b)); await page.mouse.click(p[0], p[1]); await wait(300); };
const lostCount = () => pc(() => window.partcraft.drawing.sheet.dims.filter((q) => q.lost).length + window.partcraft.drawing.sheet.ordinates.filter((q) => q.lost).length + window.partcraft.drawing.sheet.notes.filter((q) => q.lost).length + window.partcraft.drawing.sheet.items.filter((q) => q.lost).length);

try {
  const plate = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Three holes');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 20, 20); S.addPoint(b, 50, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 6, through: true });
    const c = S.newSketch(); S.addPoint(c, 80, 20);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: c });
    P.addFeature(part, 'hole', { sketch: s3.id, kind: 'simple', d: 6, through: true });
    return P.toJSON(part);
  });
  await open(plate); await enter();
  await page.selectOption('[data-props] [data-draw="sheet-size"]', 'a2'); await settled(); await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled();

  console.log('\n== 1. the drawing: series, leader note, symbol, dimension');
  await menu('dimordinate'); await at('top', 0, 0); await off('top', 60, 0, 0, -16); await settled();
  for (const [u, v] of [[20, 20], [50, 20], [80, 20]]) { await at('top', u, v); await settled(); }
  await page.keyboard.press('Enter'); await wait(200); await settled();
  ok((await series())[0]?.text === '0 20 50 80', '1. series reads ' + (await series())[0]?.text);
  await amenu('leader'); await at('top', 83, 20); await off('top', 83, 20, 14, 18); await settled();
  await h.tool('dr-finish'); await at('top', 80, 23); await settled();
  await menu('dim'); await at('top', 0, 0); await at('top', 100, 0); await off('top', 50, 0, 0, -30); await settled();
  let d = await dr();
  const leaderId = d.items.find((q) => q.kind === 'leader')?.id, symId = d.notes.find((q) => q.kind === 'finish')?.id;
  ok(!!d.items.find((q) => q.kind === 'leader')?.ref && !!d.notes.find((q) => q.kind === 'finish')?.ref, '1. the leader note and the symbol hold the hole rim: ' + leaderId + ' ' + symId);
  const serId = (await series())[0].id, leaderOff = JSON.stringify(d.items.find((q) => q.id === leaderId).off), leaderText = d.items.find((q) => q.id === leaderId).s;
  await shot('mw1056-1-whole');

  console.log('\n== 1b. suppress the last hole: flagged and counted');
  await pc(() => window.partcraft.leaveDrawing());
  await pc(() => window.partcraft.commit('No third hole', () => { window.partcraft.part.features.at(-1).suppressed = true; }));
  await built(); await enter();
  const s0 = (await series())[0];
  ok(s0.lost && s0.text.includes('(?)') && s0.lostRefs.join() === '3', '2. the series shows the lost number: ' + s0.text + ' lostRefs ' + s0.lostRefs);
  ok((await entry('items', leaderId))?.lost && (await entry('notes', symId))?.lost, '3. the leader note and the symbol are flagged');
  ok((await lostCount()) === 3, '5. three things are counted: ' + await lostCount());
  await page.locator('[data-props] [data-dim="check"]').click(); await wait(300);
  ok((await page.locator('[data-props] [data-draw-check] li[data-problem$="_lost"]').count()) === 3, '5. Check drawing lists the same three: ' + (await page.locator('[data-props] [data-draw-check] li[data-problem$="_lost"]').count()));
  await shot('mw1056-2-lost');

  console.log('\n== 2. the series: Attach again');
  await clickBox(s0.boxes[1]);
  ok(await page.isVisible('[data-props] [data-dim="attach"]'), '2. the series panel has Attach again');
  const primary = await page.locator('[data-props] [data-dim="attach"]').getAttribute('class');
  ok(/is-primary/.test(primary), '2. it is the primary button while the series is lost');
  await page.locator('[data-props] [data-dim="attach"]').click(); await wait(200);
  ok(/number 3 of 3/i.test(await status()), '2. the prompt asks for one point: ' + await status());
  await page.keyboard.press('Escape'); await wait(200);
  ok(await pc(() => !window.partcraft.drawing.tool) && (await series())[0].lost, '2. Esc leaves it as it was');
  await clickBox((await series())[0].boxes[1]); await page.locator('[data-props] [data-dim="attach"]').click(); await wait(200);
  await off('top', 50, 25, 0, 40); await wait(150);   // no corner there: it keeps asking
  ok(/number 3 of 3|Click/i.test(await status()) && (await series())[0].lost, '2. a click on nothing keeps asking');
  const originWas = JSON.stringify((await dr()).ordinates[0].origin);
  await at('top', 100, 50); await settled();
  let s1 = (await series())[0];
  ok(!s1.lost && s1.text === '0 20 50 100' && JSON.stringify((await dr()).ordinates[0].origin) === originWas, '2. the series is whole, the other numbers did not move: ' + s1.text);
  await shot('mw1056-3-series');
  await page.keyboard.press('Control+z'); await settled();
  ok((await series())[0].lost && (await series())[0].text.includes('(?)'), '2. one Undo brings the lost state back');
  await clickBox((await series())[0].boxes[1]); await page.locator('[data-props] [data-dim="attach"]').click(); await wait(150);
  await at('top', 100, 50); await settled();
  ok(!(await series())[0].lost, '2. attached again');

  console.log('\n== 3. the leader note');
  await pc(() => window.partcraft.drawing && 0);
  await clickBox((await entry('items', leaderId)).box);
  ok(await page.isVisible('[data-props] [data-attach]'), '3. the leader panel has Attach again');
  await page.locator('[data-props] [data-attach]').click(); await wait(200);
  ok(/Click the corner, edge middle or round edge/.test(await status()), '3. the prompt: ' + await status());
  await at('top', 100, 0); await settled();
  d = await dr(); const L = d.items.find((q) => q.id === leaderId);
  ok(L.ref && L.ref.k === 'v' && JSON.stringify(L.off) === leaderOff && L.s === leaderText, '3. the leader holds the corner; text and offset kept: ' + JSON.stringify(L.ref).slice(0, 60));
  ok(!(await entry('items', leaderId)).lost, '3. no longer flagged');
  await page.keyboard.press('Control+z'); await settled();
  ok((await entry('items', leaderId)).lost, '3. one Undo brings the lost state back');
  await page.keyboard.press('Control+y'); await settled();
  ok(!(await entry('items', leaderId)).lost, '3. Redo takes it again');

  console.log('\n== 4. the surface texture symbol');
  await clickBox((await entry('notes', symId)).box);
  ok(await page.isVisible('[data-props] [data-attach]'), '4. the symbol panel has Attach again');
  const symBefore = (await dr()).notes.find((q) => q.id === symId);
  await page.locator('[data-props] [data-attach]').click(); await wait(200);
  await at('top', 50, 0); await settled();
  let sym = (await dr()).notes.find((q) => q.id === symId);
  ok(sym.ref && sym.ref.k === 'm' && !(await entry('notes', symId)).lost && JSON.stringify(sym.off) === JSON.stringify(symBefore.off), '4. the symbol holds an edge middle, its offset kept');

  console.log('\n== 5. a symbol that is not lost, to another edge');
  await clickBox((await entry('notes', symId)).box);
  await page.locator('[data-props] [data-attach]').click(); await wait(200);
  await at('top', 100, 25); await settled();
  sym = (await dr()).notes.find((q) => q.id === symId);
  ok(sym.ref && sym.ref.k === 'm' && Math.abs((sym.at?.[0] ?? 0) - 100) < 0.5, '5. it moved to the right edge: at ' + JSON.stringify(sym.at));

  console.log('\n== 7. dimension, check, save');
  ok((await lostCount()) === 0, '7. nothing is counted lost: ' + await lostCount());
  await page.locator('[data-props] button', { hasText: /^Done$/ }).first().click(); await wait(250);
  await page.locator('[data-props] [data-dim="check"]').click(); await wait(300);
  ok(await page.locator('[data-props] [data-draw-check]').count() === 1 && (await page.locator('[data-props] [data-draw-check] li[data-problem$="_lost"]').count()) === 0, '7. Check drawing lists nothing as not attached');
  const saved = await pc(() => window.partcraft.part && JSON.stringify(window.partcraft.part.drawing));
  const text = await pc(() => window.partcraft.toJSON ? window.partcraft.toJSON() : null);
  await pc(() => window.partcraft.leaveDrawing());
  if (text) { await open(text); await enter(); ok(JSON.stringify((await dr())) === saved, '8. saved and opened again: the drawing is as left'); }

  console.log('\n== 6. a balloon on a body');
  await pc(() => window.partcraft.leaveDrawing());
  const two = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Two bodies');
    for (const [x, w, hh, dep] of [[0, 40, 20, 10], [60, 50, 20, 5]]) { const sk = S.newSketch(); S.addRect(sk, [x, 0], [x + w, hh]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: dep }); }
    return P.toJSON(part);
  });
  await open(two); await enter();
  await pc(() => document.querySelector('[data-cmd="dr-balloon"]').click()); await wait(250);
  const f = await pc(() => { const m = window.partcraft.drawing.sheet.maps.front; return { a: m.toSheet(20, 10), b: m.toSheet(85, 10) }; });
  await clickSheet(f.a[0], f.a[1]); await clickSheet(f.a[0] - 20, f.a[1] + 25); await settled();
  const bal = () => pc(() => { const q = window.partcraft.drawing.sheet.items.find((x) => x.kind === 'balloon'); return q ? { id: q.id, text: q.text, lost: !!q.lost, box: q.box } : null; });
  let b = await bal();
  ok(b?.text === '1', '6. balloon on body 1 reads ' + b?.text);
  await clickBox(b.box);
  ok(await page.isVisible('[data-props] [data-balloon-rebind]') && /another body/i.test(await page.locator('[data-props] [data-balloon-rebind]').innerText()), '6. the panel reads Point at another body');
  await page.locator('[data-props] [data-balloon-rebind]').click(); await wait(200);
  await clickSheet(f.b[0], f.b[1]); await settled();
  b = await bal();
  ok(b?.text === '2', '6. pointed at body 2 it reads ' + b?.text + '; ' + await status());
  await pc(() => window.partcraft.leaveDrawing());
  await pc(() => window.partcraft.commit('No body 2', () => { window.partcraft.part.features.at(-1).suppressed = true; }));
  await built(); await enter();
  b = await bal();
  ok(b?.lost, '6. body 2 gone: the balloon is flagged');
  await clickBox(b.box); await page.locator('[data-props] [data-balloon-rebind]').click(); await wait(200);
  await clickSheet(f.a[0], f.a[1]); await settled();
  b = await bal();
  ok(b?.text === '1' && !b.lost, '6. pointed at body 1 again: ' + b?.text);
  await shot('mw1056-6-balloon');

  ok(appProblems().length === 0, '7. no console errors' + (appProblems().length ? ': ' + appProblems().join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
