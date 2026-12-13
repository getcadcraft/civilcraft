#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheetmetal.mjs — sheet metal in the Design workspace (0.4 P15/P16), headless Chromium: More › Base flange on a
 * closed sketch (a plate) and on an open chain (a bent U channel, thickness inside, then outside), the thickness from the
 * panel, More › Edge flange waiting for an edge, a click on the plate's edge, angle and offset (with its bend relief) from
 * the panel, one undo step each; Flat pattern › Lay flat (preview, size with the bend allowance) and Save DXF (read back).
 * Volumes against closed forms. 0.14 MW.137: a flange up to a point. 0.14 MW.144: Perforate on the base and a flange face, the flat
 * and its DXF (opened in /lab/cadcraft), the base made wider, save and reopen, an outline across a bend refused. No console errors.
 *   node tools/partcraft-test/browser-sheetmetal.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, shot, nearRel } = h;
  const PI = Math.PI;
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const results = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  const last = () => pc(() => window.partcraft.part.features.at(-1));
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const setNum = async (label, v) => { const c = control(label); await c.fill(String(v)); await c.press('Enter'); await built(); };
  const tick = async (text) => { await page.click(`[data-props] label:has-text("${text}")`); await built(); };
  const screenOf = (p) => pc((p) => {
    const v = window.partcraft.view, cam = v.camera;
    const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam);
    const r = v.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, p);
  const openPart = async (draw) => {
    const json = await pc(draw);
    await pc((t) => window.partcraft.openText(t, 'Sheet.partcraft.json'), json);
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(100);
  };

  console.log('\n== sheet metal: base flange, edge flange');
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await pc(() => window.partcraft.exactReady());
  const items = await page.evaluate(() => [...document.querySelectorAll('[data-features-menu] [data-cmd]')].map((b) => b.dataset.cmd).join());
  ok(/sheetbase,sheetflange/.test(items), 'More holds Base flange and Edge flange');
  // a closed sketch 100 × 60 → a plate; thickness 3 from the panel
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.selectFeature('f1'));
  await menu('sheetbase');
  let f = await last();
  ok(f.type === 'sheetbase' && f.sketch === 'f1' && nearRel(await vol(), 12000, 1e-9), `More › Base flange on the selected sketch: a 100 × 60 plate, 2 thick = 12000 (${await vol()}) ${await results()}`);
  await setNum('Thickness', 3);
  ok(nearRel(await vol(), 18000, 1e-9), 'Thickness 3 in the panel: 18000');
  // More › Edge flange with nothing picked waits for an edge; the edge between the top (z 3) and the side y = 60
  await page.keyboard.press('Escape');
  await menu('sheetflange');
  f = await last();
  ok(f.type === 'sheetflange' && f.edge === null && /straight edge/.test(await h.statusText()), 'More › Edge flange with no edge picked waits for one (the status says so)');
  const [x, y] = await screenOf([50, 60, 3]);
  await page.mouse.click(x, y); await built();
  f = await last();
  // 18000 + 100 × ((π/4)((2+3)² − 2²) + 20·3)
  const v90 = 18000 + 100 * (21 * PI / 4 + 60);
  ok(f.edge && nearRel(await vol(), v90, 1e-9), `a click on the plate's top edge at y 60: flange 90°, 20 long, bent about r 2 → ${v90.toFixed(4)} (${await vol()}) ${await results()}`);
  await shot('sheet-flange');
  await setNum('Angle', 45);
  const v45 = 18000 + 100 * (21 * PI / 8 + 60);
  ok(nearRel(await vol(), v45, 1e-9), `Angle 45 in the panel: ${v45.toFixed(4)}`);
  await setNum('Offset at the start', 10);
  // 90 long; a 2-wide relief, r + t = 5 deep, through 3: − 30
  const vOff = 18000 - 30 + 90 * (21 * PI / 8 + 60);
  ok(nearRel(await vol(), vOff, 1e-9), `Offset at the start 10: the flange is 90 long and a 2 × 5 × 3 bend relief is cut (${(await vol()).toFixed(4)} = ${vOff.toFixed(4)})`);
  await page.locator('.pc-stage canvas').first().focus().catch(() => {});
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await built();
  ok(nearRel(await vol(), v45, 1e-9), 'Ctrl+Z takes the offset back (one step)');
  // the flat pattern (P17): 100 × (60 + BA + 20) with BA = (π/4)(2 + 0.44·3)
  await page.click('[data-props] [data-sheet-flat]');
  await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 20000 });
  const BA = (PI / 4) * (2 + 0.44 * 3);
  const facts = await page.textContent('[data-sheet-flat-facts]');
  ok(facts.includes(`100 × ${String(+(80 + BA).toFixed(3))} mm`) && /Bends\s*1/.test(facts), `Lay flat: the preview and the size 100 × ${(80 + BA).toFixed(3)} mm (60 + the bend allowance + 20), one bend (${facts.replace(/\s+/g, ' ')})`);
  ok((await page.textContent('[data-sheet-flat-block]')).includes('EdgeFlange1: up 45°, inside radius 2 mm'), 'the bend is listed: EdgeFlange1 up 45°, inside radius 2 mm');
  await shot('sheet-flat');
  const dl = page.waitForEvent('download');
  await page.click('[data-sheet-dxf]');
  const d = await dl; const fd = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(fd);
  const dxf = fs.readFileSync(fd, 'utf8');
  ok(/^Bracket flat\.dxf$/.test(d.suggestedFilename()) && /\r\nAC1009\r\n/.test(dxf) && /\r\nBEND\r\n/.test(dxf) && /UP 45%%d R2\r\n/.test(dxf) && (dxf.match(/\r\n  0\r\nLINE\r\n  8\r\nOUTLINE/g) || []).length === 4, `Save DXF: "${d.suggestedFilename()}", R12, four outline lines, a bend line and the note UP 45° R2`);
  await setNum('Length (mm)', 25);
  ok(!(await page.$('[data-sheet-flat-svg]')) && (await page.isVisible('[data-sheet-flat]')), 'after an edit the old flat goes and Lay flat comes back');
  // an open chain → a bent U channel, legs 30 / 40 / 30, t 2, r 2, depth 50
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Channel');
    const a = S.newSketch(); let l = S.addLine(a, [0, 30], [0, 0]); l = S.addLine(a, l.p2, [40, 0]); S.addLine(a, l.p2, [40, 30]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    return JSON.stringify(part);
  });
  await pc(() => window.partcraft.selectFeature('f1'));
  await menu('sheetbase');
  ok(nearRel(await vol(), (84 * 2 + 6 * PI) * 50, 1e-9), `More › Base flange on an open chain: a U channel bent with r 2, thickness inside: (84·2 + 6π)·50 (${await vol()}) ${await results()}`);
  await tick('Thickness outside the bends');
  ok(nearRel(await vol(), (92 * 2 + 6 * PI) * 50, 1e-9), 'Thickness outside the bends: (92·2 + 6π)·50');
  await shot('sheet-channel');
  console.log('\n== sheet metal: a flange up to a point (0.14 MW.137)');
  // a 100 × 60 plate, t 2, and an upright sketch (right plane: (a, b) is at (0, b, −a)) with a point 10 outside the far edge, 39 up
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('UpTo');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'sheetbase', { sketch: 'f1', t: 2, r: 2 });
    const b = S.newSketch(); S.addPoint(b, -39, 70);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: b });
    return JSON.stringify(part);
  });
  const flangeNow = () => pc(() => { const p = window.partcraft; const f = p.part.features.find((g) => g.type === 'sheetflange'); const r = p.regen.results.get(f.id); return { f, status: r.status, warning: r.warning || '', used: r.info?.lengthUsed, top: p.regen.stats.bbox.max[2] }; });
  const usedText = () => page.textContent('[data-props] [data-sheet-used]');
  const selectFlange = async () => { await pc(() => { const p = window.partcraft; p.selectFeature(p.part.features.find((g) => g.type === 'sheetflange').id); }); };
  /** Open the point's sketch, drag its point by `da` along the sketch's X (world: up is −X), leave the sketch. */
  const drag = async (to) => {
    await pc(() => window.partcraft.editSketch('f3'));
    await page.waitForTimeout(600);
    const from = await pc(() => { const q = window.partcraft.part.features[2].sketch.entities[0]; return [q.x, q.y]; });
    const a = await screenOf([0, from[1], -from[0]]), b = await screenOf([0, to[1], -to[0]]);
    await page.mouse.move(a[0], a[1]); await page.mouse.down();
    await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
    await page.mouse.move(b[0], b[1], { steps: 6 }); await page.mouse.up();
    await built();
    await pc(() => window.partcraft.exitSketch());
    await built();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(200);
    return pc(() => { const q = window.partcraft.part.features[2].sketch.entities[0]; return [q.x, q.y]; });
  };
  await menu('sheetflange');
  const [ex, ey] = await screenOf([50, 60, 2]);
  await page.mouse.click(ex, ey); await built();
  let o = await flangeNow();
  ok(o.f.edge && o.f.upTo === undefined && Math.abs(o.top - 24) < 1e-4, `an edge flange of the typed length 20: top at z ${o.top.toFixed(4)} ${await results()}`);
  await selectFlange();
  await control('Length').selectOption('point');
  ok(/Click a sketch point/.test(await h.statusText()) && (await page.isVisible('[data-sheet-slot="point"]')), 'Length › Up to point waits for a point (the status says so); nothing written yet');
  await page.waitForTimeout(200);
  await shot('upto-picking');
  const [px, py] = await screenOf([0, 70, 39]);
  await page.mouse.click(px, py); await built();
  await selectFlange();
  o = await flangeNow();
  ok(o.f.upTo?.kind === 'sketch' && o.f.upTo.sketch === 'f3' && Math.abs(o.used - 35) < 1e-9 && Math.abs(o.top - 39) < 1e-4 && /^35 mm$/.test(await usedText()), `a click on the sketch point: the leg ends level with it (top ${o.top.toFixed(4)}), Length used "${await usedText()}" ${o.warning}`);
  await shot('upto-done');
  const flatSize = async () => { await page.click('[data-props] [data-sheet-flat]'); await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 20000 }); const m = /100 × ([0-9.]+) mm/.exec(await page.textContent('[data-sheet-flat-facts]')); return m ? +m[1] : NaN; };
  const flat1 = await flatSize();
  let at = await drag([-49, 70]);
  await selectFlange();
  o = await flangeNow();
  const moved = -at[0] - 39;
  ok(Math.abs(moved - 10) < 0.5 && Math.abs(o.used - (35 + moved)) < 1e-9 && Math.abs(o.top - (39 + moved)) < 1e-4, `the point dragged ${moved.toFixed(4)} up in its sketch: the leg is that much longer (used ${o.used}, top ${o.top.toFixed(4)})`);
  const flat2 = await flatSize();
  ok(Math.abs(flat2 - flat1 - moved) < 2e-3, `the flat pattern grew by the same: ${flat1} → ${flat2}`);
  await setNum('Past the point', 5);
  o = await flangeNow();
  ok(o.f.upOffset === 5 && Math.abs(o.top - (44 + moved)) < 1e-4, `Past the point 5: the leg ends 5 past it (top ${o.top.toFixed(4)})`);
  await setNum('Past the point', 0);
  at = await drag([5, 70]);   // below the sheet: behind the bend
  await selectFlange();
  o = await flangeNow();
  const panelText = await page.textContent('[data-props]');
  ok(o.status === 'ok' && /last typed length, 20 mm/.test(o.warning) && Math.abs(o.top - 24) < 1e-4 && panelText.includes('last typed length') && /20 mm \(the typed length\)/.test(await usedText()), `the point behind the bend: "${o.warning}" and the flange keeps 20 (top ${o.top.toFixed(4)})`);
  await shot('upto-behind');
  await drag([-39, 70]);
  await selectFlange();
  // save, reload the page, open the saved file
  const saved = page.waitForEvent('download');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+s');
  const sd = await saved; const sf = path.join(h.OUT, 'upto.partcraft.json'); await sd.saveAs(sf);
  const text = fs.readFileSync(sf, 'utf8');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'UpTo.partcraft.json'), text);
  await built();
  await selectFlange();
  o = await flangeNow();
  ok(JSON.parse(text).version === 10 && o.f.upTo?.sketch === 'f3' && Math.abs(o.used - o.top + 4) < 1e-4 && Math.abs(o.used - 35) < 0.5 && (await control('Length').inputValue()) === 'point', `saved, page reloaded, opened: Up to point kept (version ${JSON.parse(text).version}, used ${o.used})`);
  // back to Typed: the old typed length
  await control('Length').selectOption('typed'); await built();
  o = await flangeNow();
  ok(o.f.upTo === undefined && o.f.upOffset === undefined && Math.abs(o.top - 24) < 1e-4, 'Length › Typed: the typed 20 again, no point kept');
  console.log('\n== sheet metal: Perforate (0.14 MW.144)');
  // as a person has it: the mesh kernel alone (the checks above run with the developer's exact-kernel override), no recovery offer in the way
  await page.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
  const reopen = async () => {
    await h.open();
    await page.waitForTimeout(1500);
    await pc(() => { const x = document.querySelector('[data-autosave-dialog]'); if (x) { x.close(); x.remove(); } });
  };
  await reopen();
  // a 200 × 120 plate, t 1.5, with a 40 flange up on the far long edge
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Guard');
    const a = S.newSketch(); S.addRect(a, [0, 0], [200, 120]);
    const lines = a.entities.filter((e) => e.type === 'line');
    S.addConstraint(a, 'distance', [lines[0].id], 200);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'sheetbase', { sketch: 'f1', t: 1.5, r: 1.5 });
    P.addFeature(part, 'sheetflange', { edge: { faces: ['f2.end', 'f2.side:' + lines[2].id], at: [100, 120, 1.5] }, angle: 90, length: 40 });
    return JSON.stringify(part);
  });
  const perfBtn = () => page.evaluate(() => document.querySelector('[data-features-menu] [data-cmd="perforate"]').disabled);
  const grids = () => pc(() => { const p = window.partcraft; return p.part.features.filter((g) => g.type === 'cellgrid').map((g) => { const r = p.regen.results.get(g.id); return { f: g, status: r.status, message: r.message || '', info: r.info }; }); });
  const clickAt = async (pt) => { const [cx, cy] = await screenOf(pt); await page.mouse.click(cx, cy); await page.waitForTimeout(150); };
  const picked = () => pc(() => window.partcraft.pick?.info?.name || null);
  await page.keyboard.press('Escape');
  ok(await perfBtn(), 'Perforate is greyed out while nothing is picked');
  await clickAt([100, 60, 1.5]);
  ok((await picked()) === 'f2.end' && !(await perfBtn()), `a click on the base face (${await picked()}) lets Perforate be chosen`);
  await menu('perforate');
  await setNum('Margin to the outline', 6);
  let g = (await grids())[0];
  const gridFacts = () => page.evaluate(() => { const n = document.querySelector('[data-props] [data-cellgrid-cells]'); return n && { cells: +n.dataset.cellgridCells, open: +n.dataset.cellgridOpen, wall: +n.dataset.cellgridWall, text: n.textContent }; });
  let fx = await gridFacts();
  ok(g.f.name === 'Perforate1' && g.f.sheet === true && g.f.shape === 'circle' && g.f.size === 5 && g.f.pitch === 8 && g.f.layout === 'staggered' && g.f.margin === 6 && g.status === 'ok' && fx?.cells === 337, `More › Perforate: round 5 on a pitch of 8, staggered, margin 6: ${fx?.cells} holes, "${fx?.text}" ${g.message}`);
  ok(fx.open > 31 && fx.open < 36 && fx.wall === 3, `open share ${fx.open} % of the area inside the margin, smallest wall ${fx.wall}`);
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-props] label, [data-props] .k')].map((n) => n.textContent.trim()));
  ok(rows.includes('Size by') && rows.some((r) => /^Pitch, center/.test(r)) && !rows.includes('Cut') && !rows.some((r) => /Pocket|Direction/.test(r)), 'the panel has Size by and Pitch, and no Cut, depth or Direction: ' + rows.join(' | '));
  await page.selectOption('[data-props] [data-cellgrid-size-by]', 'wall'); await built();
  g = (await grids())[0];
  ok(g.f.pitch === undefined && g.f.wall === 3 && g.info.cells === 337, 'Size by Wall: wall 3, the same 337 holes');
  await page.selectOption('[data-props] [data-cellgrid-size-by]', 'pitch'); await built();
  await shot('perforate-base');
  // lay flat, DXF
  const layAndSave = async (name) => {
    await page.click('[data-props] [data-sheet-flat]').catch(async () => { await pc(() => window.partcraft.selectFeature('f3')); await page.click('[data-props] [data-sheet-flat]'); });
    await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 60000 });
    const circles = await page.evaluate(() => document.querySelectorAll('[data-sheet-flat-svg] circle.pc-flat-cut').length);
    const ev = page.waitForEvent('download');
    await page.click('[data-sheet-dxf]');
    const d = await ev; const file = path.join(h.OUT, name); await d.saveAs(file);
    const text = fs.readFileSync(file, 'utf8');
    return { circles, file, dxfCircles: (text.match(/\r\n  0\r\nCIRCLE\r\n/g) || []).length, dxfLines: (text.match(/\r\n  0\r\nLINE\r\n  8\r\nOUTLINE/g) || []).length };
  };
  await pc(() => window.partcraft.selectFeature('f3'));
  let flatOut = await layAndSave('guard-flat.dxf');
  ok(flatOut.circles === 337 && flatOut.dxfCircles === 337 && flatOut.dxfLines === 4, `Lay flat: ${flatOut.circles} circles in the preview, ${flatOut.dxfCircles} CIRCLE and ${flatOut.dxfLines} outline lines in the DXF`);
  await shot('perforate-flat');
  const dxfBase = flatOut.file;
  // the flange face: square 4, wall 2
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.keyboard.press('Escape');
  await clickAt([100, 121.5, 25]);
  ok(['f3.side:leg', 'f3.side:oleg'].includes(await picked()), `a click on the flange's face (${await picked()})`);
  await menu('perforate');
  await page.locator('[data-props] label', { hasText: 'Cell shape' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption('square'); await built();
  await setNum('size', 4).catch(() => {});
  await page.selectOption('[data-props] [data-cellgrid-size-by]', 'wall'); await built();
  await setNum('Wall between cells', 2);
  g = (await grids())[1];
  ok(g.status === 'ok' && g.f.shape === 'square' && g.f.size === 4 && g.f.wall === 2 && g.info.cells > 50, `square 4, wall 2 on the flange: ${g.info?.cells} holes ${g.message}`);
  const nSq = g.info.cells;
  await pc(() => window.partcraft.selectFeature('f3'));
  flatOut = await layAndSave('guard-flat-2.dxf');
  const onFlange = await pc(async () => {
    const m = await import('/assets/apps/partcraft/dev/sheet-unfold.js');
    const fl = m.flatFromRegen(window.partcraft.part, window.partcraft.regen);
    const ys = fl.segs.filter((s) => s.type === 'line' && s.a[0] > 1e-3 && s.a[0] < 199.999).flatMap((s) => [s.a[1], s.b[1]]);
    return { n: ys.length / 2, lo: Math.min(...ys), hi: Math.max(...ys), bend: fl.bends[0].a[1] };
  }).catch((e) => ({ error: e.message }));
  ok(flatOut.dxfCircles === 337 && flatOut.dxfLines === 4 + 4 * nSq && onFlange.lo > onFlange.bend, `Lay flat: the ${nSq} squares are ${flatOut.dxfLines - 4} outline lines beyond the bend line (y ${onFlange.bend?.toFixed(3)}; squares from y ${onFlange.lo?.toFixed(3)})`);
  await shot('perforate-flange-flat');
  // the base flange made 240 wide: more holes, still clear of the bend
  await pc(() => window.partcraft.selectFeature('f1'));
  const dim = page.locator('[data-props] .pc-dimrow input').first();
  const was = await dim.inputValue();
  await dim.fill('240'); await dim.press('Enter'); await built();
  g = (await grids())[0];
  const wide = await pc(() => window.partcraft.regen.stats.bbox.max[0] - window.partcraft.regen.stats.bbox.min[0]);
  const far = await pc(async () => {
    const m = await import('/assets/apps/partcraft/dev/sheet-unfold.js');
    const c = m.flatFromRegen(window.partcraft.part, window.partcraft.regen).segs.filter((s) => s.type === 'circle');
    return { n: c.length, hi: Math.max(...c.map((s) => s.c[1] + s.r)) };
  });
  ok(was === '200' && Math.abs(wide - 240) < 1e-4 && g.status === 'ok' && g.info.cells > 337 && far.n === g.info.cells && far.hi <= 114.0001, `the base 240 wide in its sketch: ${g.info.cells} holes (${wide.toFixed(3)} wide, was ${was}), the highest edge at y ${far.hi.toFixed(3)} (bend at 120, margin 6) ${g.message}`);
  const counts = (await grids()).map((x) => x.info.cells);
  // save, reload, open
  const sv = page.waitForEvent('download');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+s');
  const gd = await sv; const gf = path.join(h.OUT, 'guard.partcraft.json'); await gd.saveAs(gf);
  const gtext = fs.readFileSync(gf, 'utf8');
  await reopen();
  await pc((t) => window.partcraft.openText(t, 'Guard.partcraft.json'), gtext);
  await built();
  const again = await grids();
  ok(JSON.parse(gtext).version === 12 && again.length === 2 && again.every((x) => x.status === 'ok' && x.f.sheet === true) && again[0].f.pitch === 8 && String(again.map((x) => x.info.cells)) === String(counts), `saved, page reloaded, opened: kept (version ${JSON.parse(gtext).version}, ${again.map((x) => x.info.cells).join(' and ')} holes)`);
  // a sketch outline across the bend line
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Across');
    const a = S.newSketch(); S.addRect(a, [0, 0], [200, 120]);
    const top = a.entities.filter((e) => e.type === 'line')[2].id;
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'sheetbase', { sketch: 'f1', t: 1.5, r: 1.5 });
    P.addFeature(part, 'sheetflange', { edge: { faces: ['f2.end', 'f2.side:' + top], at: [100, 120, 1.5] }, angle: 90, length: 40 });
    const b = S.newSketch(); S.addRect(b, [40, 80], [120, 135]);
    P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: 'f2', face: 'end' }, sketch: b });
    return JSON.stringify(part);
  });
  const vol0 = await vol();
  await pc(() => window.partcraft.selectFeature('f4'));
  ok(!(await perfBtn()), 'with a sketch selected Perforate can be chosen');
  await menu('perforate');
  g = (await grids())[0];
  const across = await h.statusText();
  ok(g.status === 'error' && /reaches into a bend: holes across a bend are not built/.test(g.message) && /reaches into a bend/.test(across) && nearRel(await vol(), vol0, 1e-9), `a sketch outline across the bend line: refused ("${across}"), the part as it was`);
  await shot('perforate-refused');
  // a Cell grid made before (no new fields) builds as before: 19 hexagons in a 60 × 30 outline on a plate
  await openPart(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Old');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: 'f1', depth: 3 });
    const b = S.newSketch(); S.addRect(b, [20, 15], [80, 45]);
    P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: 'f2', face: 'end' }, sketch: b });
    P.addFeature(part, 'cellgrid', { sketch: 'f3' });
    return JSON.stringify({ ...part, version: 8 });
  });
  g = (await grids())[0];
  ok(g.status === 'ok' && g.info.cells === 19 && g.f.pitch === undefined && g.f.sheet === undefined, `a version 8 Cell grid opens and builds unchanged: ${g.info?.cells} cells`);
  // the first flat's DXF in CadCraft: the holes are CIRCLE objects of diameter 5
  const cad = await h.ctx.newPage();
  const cadErrors = [];
  cad.on('pageerror', (e) => cadErrors.push(e.message));
  await cad.goto(h.BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await cad.waitForFunction(() => !!window.cadcraft, null, { timeout: 30000 });
  const chooser = cad.waitForEvent('filechooser', { timeout: 15000 });
  await cad.evaluate(() => { window.showOpenFilePicker = undefined; });
  await cad.locator('[data-cmd="OPEN"]').first().click();
  await (await chooser).setFiles(dxfBase);
  await cad.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.type === 'circle'), null, { timeout: 30000 });
  const inCad = await cad.evaluate(() => { const c = window.cadcraft.doc.all().filter((e) => e.type === 'circle'); return { n: c.length, d: [...new Set(c.map((e) => +(2 * e.r).toFixed(6)))] }; });
  ok(inCad.n === 337 && inCad.d.length === 1 && inCad.d[0] === 5 && !cadErrors.length, `the DXF opened in /lab/cadcraft: ${inCad.n} CIRCLE objects of diameter ${inCad.d.join(', ')} ${cadErrors.join(' | ')}`);
  await cad.screenshot({ path: path.join(h.OUT, 'perforate-cadcraft.png') });
  await cad.close();
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/**
 * 0.14 MW.399: bends numbered in the order the person sets (steps 1 to 6 and 8 of the row). `mode` says which kernel is on.
 *   node tools/partcraft-test/browser-sheetmetal.mjs --bend-order
 */
async function page_reopenMesh(h) {   // the mesh kernel alone, as a person has it
  await h.page.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
  await h.open();
  await h.page.waitForTimeout(1500);
  await h.pc(() => { const x = document.querySelector('[data-autosave-dialog]'); if (x) { x.close(); x.remove(); } });
}
const ok0 = (h) => h.ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));

export async function runBendOrder(h, mode = 'exact') {
  const { page, ok, pc, built } = h;
  console.log(`\n== sheet metal: bend order (0.14 MW.399), ${mode} kernel`);
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  const make = (extra) => pc((extra) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const ids = a.entities.filter((e) => e.type === 'line').map((e) => e.id);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const base = P.addFeature(part, 'sheetbase', { sketch: 'f1', t: 2, r: 2, k: 0.44 });
    const mids = [[50, 0, 2], [100, 30, 2], [50, 60, 2], [0, 30, 2]];
    for (let i = 0; i < 4; i++) P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${ids[i]}`], at: mids[i] }, angle: 90, length: 20, ...(i === 0 ? { offsets: [0, 50] } : {}) });   // the first covers half of its edge: the other half takes a fifth flange
    return JSON.stringify({ ...part, ...(extra || {}) });
  }, extra);
  const open = async (json) => { await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), json); await built(); await pc(() => window.partcraft.selectFeature('f2')); };
  const lay = async () => { if (await page.$('[data-sheet-flat-svg]')) return; await page.click('[data-props] [data-sheet-flat]'); await page.waitForSelector('[data-sheet-flat-svg]', { timeout: 60000 }); };
  const list = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet-bend-list] > li')].map((li) => ({ no: li.dataset.bendNo, text: li.textContent })));
  const circles = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet-flat-svg] [data-bend-no]')].map((g) => g.dataset.bendNo).sort().join());
  const nameOf = (text) => /(EdgeFlange\d+)/.exec(text)?.[1];
  const names = async () => (await list()).map((x) => nameOf(x.text));
  const undoKey = async (k) => { await pc(() => document.activeElement?.blur()); await page.keyboard.press(k); await built(); };
  const download = async (sel) => { const dl = page.waitForEvent('download'); await page.click(sel); const d = await dl; const f = path.join(h.OUT, mode + '-' + d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), text: fs.readFileSync(f, 'utf8') }; };

  await open(await make());
  await lay();
  let L = await list();
  ok(L.length === 4 && L.map((x) => x.no).join() === '1,2,3,4' && L.every((x, i) => x.text.startsWith(`${i + 1}.`)), `1. the list shows 1 to 4: ${L.map((x) => x.text.slice(0, 40)).join(' | ')}`);
  ok((await circles()) === '1,2,3,4', '1. each bend line in the preview carries its number in a circle');
  const first = await names();
  ok(first.join() === 'EdgeFlange1,EdgeFlange2,EdgeFlange3,EdgeFlange4', `1. feature order to begin with: ${first.join()}`);
  // 2. bend 4 up twice
  await page.click('[data-bend-up="4"]'); await built();
  await page.click('[data-bend-up="3"]'); await built();
  let now = await names();
  ok(now.join() === 'EdgeFlange1,EdgeFlange4,EdgeFlange2,EdgeFlange3' && !!(await page.$('[data-sheet-flat-svg]')), `2. bend 4 moved up twice: ${now.join()}, the flat is still there (no new Lay flat)`);
  ok((await circles()) === '1,2,3,4' && (await page.evaluate(() => { const g = document.querySelector('[data-sheet-flat-svg] [data-bend-no="2"]'); return !!g; })), '2. the preview follows');
  await undoKey('Control+z'); await undoKey('Control+z');
  now = await names();
  ok(now.join() === first.join() && !!(await page.$('[data-sheet-flat-svg]')), `2. two undo steps put it back: ${now.join()}`);
  await undoKey('Control+Shift+z'); await undoKey('Control+Shift+z');
  now = await names();
  ok(now.join() === 'EdgeFlange1,EdgeFlange4,EdgeFlange2,EdgeFlange3', `2. redo twice: ${now.join()}`);
  // 3. DXF and the bend table, in the new order
  const dxf = await download('[data-sheet-dxf]');
  const lines = dxf.text.split(/\r?\n/);
  const notes = [];
  for (let i = 0; i < lines.length; i++) if (lines[i] === 'BEND_NOTES' && lines[i - 1].trim() === '8' && lines[i - 2].trim() === '0' === false) { const j = lines.indexOf('  1', i); if (j > 0 && j < i + 30) notes.push(lines[j + 1]); }
  ok(notes.length === 4 && notes.map((x) => x.split(' ')[0]).join() === '1,2,3,4' && notes.every((x) => /^\d UP 90%%d R2$/.test(x)), `3. Save DXF: four notes on BEND_NOTES: ${notes.join(' | ')}`);
  const csv = await download('[data-sheet-bend-table]');
  const rows = csv.text.trim().split('\r\n');
  const cells = rows.slice(1, 5).map((r) => r.split(','));
  ok(/ bends\.csv$/.test(csv.name) && rows[0] === 'No.,Bend,Direction,Angle (°),Inside radius (mm),Allowance (mm),Deduction (mm)' && cells.map((c) => c[1]).join() === now.join() && cells.map((c) => c[0]).join() === '1,2,3,4', `3. Save bend table: ${csv.name}, four rows in that order`);
  ok(cells.every((c) => c[3] === '90' && c[4] === '2') && rows.includes('Thickness (mm),2') && rows.includes('K-factor,0.44'), '3. angle and radius equal the list; thickness and K-factor lines');
  if (mode === 'mesh') {
    const li = await list();
    const ba = (t) => +/allowance ([0-9.]+) mm/.exec(t)[1];
    ok(cells.every((c, i) => Math.abs(+c[5] - ba(li[i].text)) < 1e-3), `3. the allowance equals the list: ${cells.map((c) => c[5]).join(' ')}`);
  }
  // 4. a fifth flange is bend 5; delete the flange that was 2: the rest read 1 to 4
  await pc(() => { const w = window.partcraft; const e = w.regen.edges.filter((x) => x.type === 'line' && x.faces.some((f) => f === 'f2.end')).sort((a, b) => Math.hypot(a.at[0] - 80, a.at[1], a.at[2] - 2) - Math.hypot(b.at[0] - 80, b.at[1], b.at[2] - 2))[0]; w.commit('Flange 5', () => { w.P.addFeature(w.part, 'sheetflange', { edge: { faces: [...e.faces], at: [...e.at] }, angle: 90, length: 10 }); }); });
  await built();
  const five = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  await pc(() => window.partcraft.selectFeature('f2'));
  console.log('    (a fifth flange on the bottom edge again: ' + (five || 'builds') + ')');
  await page.waitForTimeout(200);
  await lay().catch(() => {});
  L = await list();
  ok(L.length === 5 && L[4].no === '5' && nameOf(L[4].text) === 'EdgeFlange5' && (await names()).slice(0, 4).join() === 'EdgeFlange1,EdgeFlange4,EdgeFlange2,EdgeFlange3', `4. the fifth flange is bend 5: ${(await names()).join()}`);
  await pc(() => { const { commit } = window.partcraft; commit('Delete flange', () => { const p = window.partcraft.part; p.features.splice(p.features.findIndex((f) => f.name === 'EdgeFlange2'), 1); }); });
  await built(); await pc(() => window.partcraft.selectFeature('f2')); await lay().catch(() => {});
  L = await list();
  ok(L.map((x) => x.no).join() === '1,2,3,4' && (await names()).join() === 'EdgeFlange1,EdgeFlange4,EdgeFlange3,EdgeFlange5', `4. the flange that was 2 deleted: 1 to 4 with no gap: ${(await names()).join()}`);
  // 5. Number again
  await page.click('[data-sheet-renumber]'); await built();
  ok((await names()).join() === 'EdgeFlange1,EdgeFlange3,EdgeFlange4,EdgeFlange5' && !(await page.$('[data-sheet-renumber]')), `5. Number again: feature order is back: ${(await names()).join()}`);
  // 6. save and open again; a part saved before this
  await open(await make());
  await lay();
  await page.click('[data-bend-down="1"]'); await built();
  const want = await names();
  const saved = await pc(() => ({ json: window.partcraft.P.toJSON(window.partcraft.part) }));
  const parsed = JSON.parse(saved.json);
  ok(Array.isArray(parsed.features.find((f) => f.type === 'sheetbase').bendOrder) && parsed.version === 3, `6. the file has bendOrder and says version ${parsed.version}`);
  await open(saved.json); await lay();
  ok((await names()).join() === want.join(), `6. opened again, the order is kept: ${(await names()).join()}`);
  await open(await make()); await lay();
  const plain = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok((await names()).join() === 'EdgeFlange1,EdgeFlange2,EdgeFlange3,EdgeFlange4' && !plain.includes('bendOrder'), '6. a part saved before this opens in feature order and is saved again without bendOrder');
  await h.shot?.('sheet-bend-order-' + mode);
}

/** 7. the flat as a drawing view carries the numbers, in the order set (f6 is the fourth flange: bend 1). */
export async function runBendOrderDrawing(h, mode = 'exact') {
  const { page, ok, pc, built } = h;
  console.log(`\n== sheet metal: bend numbers on a drawing view (0.14 MW.399), ${mode} kernel`);
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const ids = a.entities.filter((e) => e.type === 'line').map((e) => e.id);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const base = P.addFeature(part, 'sheetbase', { sketch: 'f1', t: 2, r: 2, k: 0.44 });
    base.bendOrder = ['f6.0'];
    const mids = [[50, 0, 2], [100, 30, 2], [50, 60, 2], [0, 30, 2]];
    for (let i = 0; i < 4; i++) P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${ids[i]}`], at: mids[i] }, angle: 90, length: 20 });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), json); await built();
  await pc(() => window.partcraft.enterDrawing());
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 60000 });
  await page.click('[data-drawing-menu] > summary'); await page.click('[data-drawing-menu] [data-cmd="dr-flat"]');
  await page.waitForFunction(() => document.querySelector('[data-sheet] svg') && [...document.querySelectorAll('[data-sheet] svg text')].some((t) => /UP 90/.test(t.textContent)), null, { timeout: 60000 }).catch(() => {});
  const words = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent).filter((x) => /(UP|DOWN) 90/.test(x)));
  ok(words.length === 4 && words.map((x) => x.split(' ')[0]).sort().join() === '1,2,3,4' && words.every((x) => /^\d (UP|DOWN) 90° R2/.test(x)), `7. the flat view's bend notes start with their numbers: ${words.join(' | ')}`);
  await h.shot?.('sheet-bend-order-drawing-' + mode);
}

/** MW.628: Convert reads a tongue and a collar: the panel lists them, the flat lays them back in the opening and at the pre-pierced size, the DXF
 *  carries them, and a collar wall of uneven thickness is refused in words. */
export async function runTongueCollar(h) {
  const { page, ok, pc, shot } = h;
  const PI = Math.PI, BA22 = (PI / 2) * 2.88;
  const built = () => h.built();
  const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); };
  const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ ...f, status: window.partcraft.regen.results.get(f.id)?.status, message: window.partcraft.regen.results.get(f.id)?.message })));
  const look = async (d, up) => { await pc(([a, b]) => { const v = window.partcraft.view, V = v.camera.position.constructor; v.lookAlong(new V(...a).normalize(), new V(...b)); v.fit(); }, [d, up]); await page.waitForTimeout(600); };
  const clickAt = async (p) => {
    const [x, y] = await pc((q0) => { const v = window.partcraft.view; const q = v.camera.position.clone().set(...q0).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
    await page.mouse.click(x, y); await built();
  };
  const layFlat = async () => {
    await page.click('[data-props] [data-sheet-flat]');
    await page.waitForSelector('[data-sheet-flat-svg], [data-sheet-flat-block] .pc-msg', { timeout: 30000 });
    return (await page.$('[data-sheet-flat-facts]')) ? (await page.textContent('[data-sheet-flat-facts]')).replace(/\s+/g, ' ') : (await page.textContent('[data-sheet-flat-block]'));
  };
  const dxf = async (name) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-sheet-dxf]')]);
    const f = path.join(h.OUT, name + '-' + d.suggestedFilename()); await d.saveAs(f);
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/).map((x) => x.trim());
    const vals = (code) => lines.flatMap((l, i) => (i % 2 === 0 && l === code ? [lines[i + 1]] : []));
    return { has: (code, v) => vals(code).some((q) => Math.abs(+q - v) < 2e-3), layers: new Set(vals('8')) };
  };
  const found = async () => ((await page.textContent('[data-sheet-found]').catch(() => '')) || '').replace(/\s+/g, ' ');
  const open = async (kind, step = 0) => {
    const json = await pc(({ kind, step }) => {
      const { P, S } = window.partcraft;
      const part = P.newPart(kind);
      const sketchOn = (draw, plane = { kind: 'base', name: 'front' }) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
      const loop = (sk, pts) => { const first = S.addLine(sk, pts[0], pts[1]); let prev = first; for (let i = 2; i < pts.length; i++) prev = S.addLine(sk, prev.p2, pts[i]); S.addLine(sk, prev.p2, first.p1); };
      if (kind === 'tongue') {
        let sk = sketchOn((s) => S.addRect(s, [0, 0], [60, 50])); P.addFeature(part, 'extrude', { sketch: sk.id, depth: 2 });
        sk = sketchOn((s) => S.addRect(s, [20, 19], [40, 31])); P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', end: 'mid', depth: 10 });
        sk = sketchOn((s) => loop(s, [[0, 0], [20, 0], [20, 22], [18, 22], [18, 2], [0, 2]].map(([x, z]) => [x, -z])), { kind: 'fixed', o: [0, 20, 0], n: [0, 1, 0] });
        P.addFeature(part, 'extrude', { sketch: sk.id, depth: 10 });
      } else {
        const sk = sketchOn((s) => {
          S.addLine(s, [0, -5], [0, 35], { construction: true });
          const l1 = S.addLine(s, [30, 2], [14, 2]), a1 = S.addArc(s, [14, 4], [12, 4], l1.p2), l2 = S.addLine(s, a1.s, [12, 8]), l3 = S.addLine(s, l2.p2, [10 - step, 8]);
          let l4 = S.addLine(s, l3.p2, [10 - step, 4]);
          if (step > 0) l4 = S.addLine(s, l4.p2, [10, 4]);
          const a2 = S.addArc(s, [14, 4], l4.p2, [14, 0]), l5 = S.addLine(s, a2.e, [30, 0]); S.addLine(s, l5.p2, l1.p1);
        });
        P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
      }
      return JSON.stringify(part);
    }, { kind, step });
    await pc((t) => window.partcraft.openText(t, 'TongueCollar.partcraft.json'), json); await built();
  };
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }

  console.log('\n== MW.628 1-2: a plate with a tongue bent up out of it');
  await open('tongue');
  await look([0, 0, 1], [0, 1, 0]);
  await clickAt([5, 5, 2]);
  await menu('sheetconvert');
  let list = await feats(), conv = list.at(-1);
  ok(conv.type === 'sheetconvert' && conv.status === 'ok', `Convert on the base face: no refusal (${conv.status} ${conv.message || ''})`);
  const t1 = await found();
  ok(/1 tongues/.test(t1) && /1 bends/.test(t1) && /0 collars/.test(t1), `the panel lists one tongue: "${t1}"`);
  const facts = await layFlat();
  ok(/60 × 50 mm/.test(facts), `Lay flat: the tongue lies back in its opening, the blank stays 60 × 50 (${facts})`);
  await shot('mw628-tongue-flat');
  const d1 = await dxf('mw628-tongue');
  // Convert's own radius is 2: the sharp corner sets the bend 2 back from the wall (x 16), the allowance is (π/2)(2 + 0.88), the leg is 20 − 2 long
  const tip = 16 + BA22 + 18;
  ok(d1.has('10', tip) || d1.has('11', tip), `DXF: the tongue's tip at x ${tip.toFixed(3)} (the three-side cut is in the outline)`);
  ok(d1.layers.has('BEND') && d1.layers.has('OUTLINE'), `DXF: bend line and outline on their own layers (${[...d1.layers].join(', ')})`);

  console.log('\n== MW.628 3: a plate with a collar round a hole');
  await open('collar');
  await look([0, 1, 0.001], [0, 0, 1]);
  await clickAt([25, 2, 0]);
  await menu('sheetconvert');
  list = await feats(); conv = list.at(-1);
  ok(conv.type === 'sheetconvert' && conv.status === 'ok', `Convert: no refusal (${conv.status} ${conv.message || ''})`);
  const t2 = await found(), dHole = 2 * (14 - BA22 - 4);
  ok(/1 collars/.test(t2) && /0 tongues/.test(t2) && new RegExp('pre-pierced hole ' + dHole.toFixed(3).replace('.', '\\.')).test(t2) && dHole < 20, `the panel lists one collar and a pre-pierced hole smaller than 20 mm: "${t2}"`);
  await layFlat();
  await shot('mw628-collar-flat');
  const d2 = await dxf('mw628-collar');
  ok(d2.has('40', dHole / 2) && d2.has('40', 30) && d2.layers.has('BEND'), `DXF: the hole at radius ${(dHole / 2).toFixed(4)} beside the 30 mm outline and the bend circle`);

  console.log('\n== MW.628 4: a collar wall of uneven thickness');
  await open('collar', 0.5);
  await look([0, 1, 0.001], [0, 0, 1]);
  await clickAt([25, 2, 0]);
  await menu('sheetconvert');
  list = await feats(); conv = list.at(-1);
  ok(conv.type === 'sheetconvert' && conv.status === 'error' && /collar/.test(conv.message) && /2\.5 mm/.test(conv.message), `Convert refuses and says why: "${conv.message}"`);
  await shot('mw628-collar-uneven');
  ok(!h.problems?.length, 'no console errors ' + (h.problems || []).join(' | '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-sheet');
  const h = await startHarness(args);
  try { if (process.argv.includes('--tongue-collar')) await runTongueCollar(h); else if (process.argv.includes('--bend-order')) { await runBendOrder(h, 'exact'); await page_reopenMesh(h); await runBendOrder(h, 'mesh'); ok0(h); } else await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
