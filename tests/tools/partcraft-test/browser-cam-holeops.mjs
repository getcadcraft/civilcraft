#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cam-holeops.mjs — 0.16 MW.1037 at /lab/partcraft by clicks: Drill the part's holes on a plate with 4 x 5, 6 x 6.8 and 2 x 12
 * mm through holes and a boss with a blind 5 mm hole: the dialog, Make, toolpaths, one undo, run again, a library drill, a fresh
 * study with one size unticked, a part with no holes, no console errors.
 *   tools/gpu-remote/run.sh --session mw1037 --lab -- tools/partcraft-test/browser-cam-holeops.mjs
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const choose = async (id) => { await page.selectOption('[data-workspace]', id); await page.waitForFunction((id) => window.partcraft.workspace === id, id); };
  const study = () => pc(() => window.partcraft.part.studies.manufacture);
  // polled from here: the panel makes the toolpaths a moment after a change
  const settle = async () => {
    for (let calm = 0, i = 0; calm < 4; i++) {
      if (i > 150) throw new Error('the toolpaths did not settle');
      await page.waitForTimeout(250);
      const idle = await page.evaluate(async () => {
        const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'), S = m._state, st = window.partcraft.part.studies?.manufacture;
        if (S.busy || !st) return false;
        if (S.error || !st.ops.length) return true;
        return !!S.result && st.ops.every((o) => S.result.paths.some((p) => p.op === o.id));
      });
      calm = idle ? calm + 1 : 0;
    }
  };
  // the toolpath of operation i as the panel has it
  const res = (i) => pc(async (i) => {
    const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'), r = m._state.result, id = window.partcraft.part.studies.manufacture.ops[i].id;
    const p = r.paths.find((x) => x.op === id), s = r.stock || r.model.stock;
    return { error: p.error || m._state.error || null, warnings: p.warnings, info: p.info, moves: p.moves, gouges: p.sim ? p.sim.gouges : null, rapidCuts: p.sim ? p.sim.rapidCuts : null, seconds: r.time ? r.time.seconds : null, stock: { min: s.min, max: s.max } };
  }, i);
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
  const build = (holes) => pc(async (holes) => {
    const u = '/assets/apps/partcraft/dev/', S = await import(u + 'sketch.js'), P = await import(u + 'part.js');
    const part = P.newPart('Plate');
    const add = (sk, plane, depth, op, end = 'blind') => { const f = P.addFeature(part, 'sketch', { plane, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: f.id, op, end, depth }); };
    const s1 = S.newSketch(); S.addRect(s1, [0, 0], [100, 60]);
    const e1 = add(s1, { kind: 'base', name: 'top' }, 10, 'add');
    if (holes) {
      const s2 = S.newSketch();
      for (const x of [10, 25, 40, 55]) S.addCircle(s2, [x, 10], 2.5);
      for (const x of [10, 25, 40, 55, 70, 85]) S.addCircle(s2, [x, 30], 3.4);
      for (const x of [20, 50]) S.addCircle(s2, [x, 48], 6);
      add(s2, { kind: 'face', feature: e1.id, face: 'end' }, 10, 'cut', 'through');
      const s3 = S.newSketch(); S.addCircle(s3, [88, 48], 8);
      const boss = add(s3, { kind: 'face', feature: e1.id, face: 'end' }, 40, 'add');
      const s4 = S.newSketch(); S.addCircle(s4, [88, 48], 2.5);
      add(s4, { kind: 'face', feature: boss.id, face: 'end' }, 30, 'cut');
    }
    return JSON.stringify(part);
  }, holes);
  const open = async (json, name) => { await choose('design'); await pc(([t, f]) => window.partcraft.openText(t, f), [json, name]); await built(); await choose('manufacture'); };
  const lines = () => page.evaluate(() => [...document.querySelectorAll('[data-mholes] [data-mholeline]')].map((l) => ({ d: l.dataset.mholeline, done: l.dataset.mholedone, from: l.dataset.mholefrom, deep: l.dataset.mholedeep, ticked: l.querySelector('input').checked, text: l.textContent })));
  const status = () => text('[data-status], .pc-status');
  const fresh = async (holes = true) => { await open(await build(holes), 'Plate.partcraft.json'); await page.click('[data-mnew]'); await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture); await page.click('[data-mtab="ops"]'); };
  const dialog = async () => { await tool('manufacture-holes'); await page.waitForSelector('[data-mholes]'); };

  await pc(() => window.partcraft.exactReady?.());
  await page.evaluate(() => { try { localStorage.removeItem('partcraft.toollib'); } catch {} });
  await fresh();

  console.log('\n== 1. the dialog');
  await dialog();
  let L = await lines();
  ok(L.length === 3 && L.map((x) => x.d).join() === '5,6.8,12', 'three sizes: ' + L.map((x) => x.d));
  ok(/5 × 5/.test(L[0].text) && /Some through; deepest 30/.test(L[0].text), 'first line: ' + L[0].text);
  ok(/× 6/.test(L[1].text) && /M8/.test(L[1].text), 'second line names M8');
  ok(/× 2/.test(L[2].text), 'third line');
  ok(L.every((x) => x.from === 'new' && x.done === '0' && x.ticked && x.deep === '0'), 'each: new drill, ticked, not deep');
  await shot('mw1037-dialog');

  console.log('\n== 2. Make');
  await page.click('dialog button[data-key="make"]');
  await settle();
  const said = await page.evaluate(() => document.body.textContent.includes('Drill operations made: 3. New drills: 3.'));
  let st = await study();
  const mine = (x) => /^hd\d+$/.test(x.id);
  ok(st.ops.length === 3 && st.tools.filter(mine).length === 3, `three operations, drills: ${st.ops.map((o) => o.name)}`);
  ok(st.ops.map((o) => o.name).join('|') === 'Drill 5|Drill 6.8|Drill 12' && st.ops.every((o) => o.type === 'drill' && o.geo.faces.length === 0), 'names and kinds');
  const sel = await pc(async () => (await import('/assets/apps/partcraft/dev/ws-manufacture.js'))._state.op);
  ok(sel === st.ops[0].id, 'the first new operation is selected');
  ok(said, 'the status line says 3 and 3');
  const counts = [];
  for (let i = 0; i < 3; i++) { const r = await res(i); counts.push(r.info.holes); ok(!r.error && !r.warnings.length && r.gouges === 0, `op ${i}: no error, no warning, gouges ${r.gouges}`); }
  ok(counts.join() === '5,6,2' && counts.reduce((a, b) => a + b) === 13, 'toolpaths drill 13 holes: ' + counts);
  ok(st.ops[0].params.cycle === 'peck', 'the 5 mm operation pecks');
  await shot('mw1037-made');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  st = await study();
  ok(st.ops.length === 0 && !st.tools.some(mine), 'one Undo removes the three operations and the three drills');
  await page.keyboard.press('Control+y'); await settle();
  ok((await study()).ops.length === 3, 'redo puts them back');

  console.log('\n== 3. run again');
  await dialog();
  L = await lines();
  ok(L.length === 3 && L.every((x) => x.done === '1' && !x.ticked && x.from === 'study'), 'all three: has an operation, unticked, drill from this part');
  ok(await page.isDisabled('dialog button[data-key="make"]'), 'Make is disabled with nothing ticked');
  ok(/has an operation/.test(L[0].text), 'the words');
  await page.click('dialog button[data-key="cancel"]');

  console.log('\n== 4. library drill after deleting the 12 operation');
  await page.evaluate(() => { const m = { format: 'partcraft-tool-library', version: 1, name: '', tools: [{ id: 'mylib', number: 1, kind: 'drill', name: 'Carbide 12 mm', d: 12, flutes: 2, fluteLen: 60, cornerR: 0, angle: 140, tipD: 0, material: 'carbide', vc: null, fz: null, rpm: 4000, feed: 321, lead: 93 }] }; localStorage.setItem('partcraft.toollib', JSON.stringify(m)); });
  await pc(async () => { const w = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); const st = window.partcraft.part.studies.manufacture; return st.ops.length; });
  const s3 = JSON.parse(JSON.stringify(await study()));
  const gone = s3.ops.find((o) => o.name === 'Drill 12'); s3.ops = s3.ops.filter((o) => o !== gone); s3.tools = s3.tools.filter((x) => x.id !== gone.tool);
  const cur = JSON.parse(await pc(() => JSON.stringify(window.partcraft.part)));
  cur.studies.manufacture = s3;
  await open(JSON.stringify(cur), 'Plate.partcraft.json');
  await page.click('[data-mtab="ops"]');
  await dialog();
  L = await lines();
  const l12 = L.find((x) => x.d === '12');
  ok(l12 && l12.from === 'library' && l12.done === '0' && /Carbide 12 mm/.test(l12.text) && /from your library/.test(l12.text), '12 mm: from your library: ' + (l12 && l12.text));
  ok(L.filter((x) => x.done === '1').length === 2, 'the other two have operations');
  await page.click('dialog button[data-key="make"]'); await settle();
  st = await study();
  const lt = st.tools.find((x) => x.name === 'Carbide 12 mm');
  ok(st.ops.length === 3 && lt && lt.feed === 321 && lt.rpm === 4000 && lt.id !== 'mylib' && st.tools.filter(mine).length === 3, 'Make adds one operation and the library drill with its name and feeds');
  await page.evaluate(() => localStorage.removeItem('partcraft.toollib'));

  console.log('\n== 6. untick 6.8 in a fresh study');
  await fresh();
  await dialog();
  await page.uncheck('[data-mholetick="1"]');
  await page.click('dialog button[data-key="make"]'); await settle();
  st = await study();
  ok(st.ops.map((o) => o.name).join('|') === 'Drill 5|Drill 12' && st.tools.filter(mine).length === 2, 'two operations: ' + st.ops.map((o) => o.name));

  console.log('\n== 9. a two-sided setup: the open side is B');
  await fresh();
  const two = JSON.parse(await pc(() => JSON.stringify(window.partcraft.part)));
  const mk = await pc(async () => { const C = await import('/assets/apps/partcraft/dev/cam.js'); const st = window.partcraft.part.studies.manufacture; st.setup.sides = { about: 'x', split: null, overlap: 0.5, pins: [] }; const o = C.newOp('manual', { name: 'B step', side: 'b', lines: ['(B)'] }); st.ops = [o]; return JSON.stringify(st); });
  two.studies.manufacture = JSON.parse(mk);
  await open(JSON.stringify(two), 'Plate.partcraft.json');
  await page.click('[data-mtab="ops"]');
  await pc(async () => { const m = await import('/assets/apps/partcraft/dev/ws-manufacture.js'); m._state.op = window.partcraft.part.studies.manufacture.ops[0].id; });
  await dialog();
  L = await lines();
  ok(L.length >= 1, 'side B lists its own holes: ' + L.map((x) => x.d));
  await page.click('dialog button[data-key="make"]'); await settle();
  st = await study();
  ok(st.ops.length === 1 + L.length && st.ops[0].name === 'B step' && st.ops.slice(1).every((o) => o.side === 'b' && o.type === 'drill'), 'the new operations are on side B, after its last operation: ' + st.ops.map((o) => o.name + '/' + (o.side || 'a')));

  console.log('\n== 8. no holes');
  await fresh(false);
  await tool('manufacture-holes');
  await page.waitForTimeout(500);
  ok(!(await page.$('[data-mholes]')) && /No round holes along the tool axis/.test(await page.evaluate(() => document.body.textContent)), 'no dialog; the status line answers');
  ok((await study()).ops.length === 0, 'nothing added');

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
