#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manufacture-leads.mjs — MW.742 in Chromium at /lab/partcraft: a contour with a straight lead in and an arc out and a picked
 * start point; a drill with a dwell posted by each built-in control; reducing pecks on a 30 mm hole; holes taken by a diameter range.
 *   node tools/partcraft-test/browser-manufacture-leads.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot } = h;
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const study = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.studies.manufacture)));
  const lastOp = async () => (await study()).ops.at(-1);
  const settle = async () => {
    await page.waitForTimeout(700);
    await page.waitForFunction(() => !!document.querySelector('[data-mgouges]') && !/Generating/.test(document.querySelector('[data-mprogram]')?.textContent || ''), null, { timeout: 180000 });
  };
  const type = async (name, v) => {
    await page.fill(`[data-mparam="${name}"]`, String(v));
    await page.press(`[data-mparam="${name}"]`, 'Tab');
    await page.waitForTimeout(150);
  };
  const open = async (part, name) => {
    await page.selectOption('[data-workspace]', 'design');
    await pc((t) => window.partcraft.openText(t.text, t.name), { text: JSON.stringify(part), name });
    await built();
    await page.selectOption('[data-workspace]', 'manufacture');
    await page.waitForFunction(() => window.partcraft.workspace === 'manufacture');
    await page.click('[data-mnew]');
    await page.waitForFunction(() => !!window.partcraft.part.studies?.manufacture);
    await page.click('[data-mtab="ops"]');
  };
  // where a world point is on the screen (world Y is up)
  const screen = (w) => pc((w) => {
    const view = window.partcraft.view, v = new window.partcraft.host.THREE.Vector3(...w).project(view.camera), r = view.canvas.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  }, w);
  const topView = async () => { await page.click('[data-views-menu] summary'); await page.click('[data-cmd="view-top"]'); await page.waitForTimeout(400); };

  // ---- 1. contour: straight lead in, arc out, picked start -------------------------------------------------
  console.log('\n== MW.742 1: lead-in, lead-out and a picked start');
  const plate = P.newPart('Lead plate');
  const a = S.newSketch(); S.addRect(a, [0, 0], [80, 50]);
  const fa = P.addFeature(plate, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
  const ea = P.addFeature(plate, 'extrude', { sketch: fa.id, op: 'add', end: 'blind', depth: 12 });
  await open(plate, 'Lead.partcraft.json');
  await tool('manufacture-contour');
  await page.waitForSelector('[data-mpick][aria-pressed="true"]');
  await topView();
  let wall = null;
  for (const w of [[40, 12, 0], [40, 6, 0], [80, 12, -25], [40, 12, -50]]) {
    const [x, y] = await screen(w);
    for (const dy of [0, -2, 2, -4, 4]) {
      await page.mouse.click(x, y + dy);
      await page.waitForTimeout(150);
      if ((await lastOp()).geo.faces.length) { wall = (await lastOp()).geo.faces.map((f) => f.name); break; }
    }
    if (wall) break;
  }
  if (!wall) { const [x, y] = await screen([40, 12, -25]); await page.mouse.click(x, y); await page.waitForTimeout(200); wall = (await lastOp()).geo.faces.map((f) => f.name); }
  ok(wall.length > 0, 'a face of the plate is picked for the contour: ' + wall.join(', '));
  await page.click('[data-mpick]');
  await settle();
  await page.selectOption('[data-mparam="leadIn"]', 'square');
  await page.waitForTimeout(150);
  await settle();
  await page.selectOption('[data-mparam="leadOut"]', 'arc');
  await type('leadInLen', 6);
  await settle();
  let op = await lastOp();
  ok(op.params.leadIn === 'square' && op.params.leadInLen === 6, 'kept: lead-in square line 6 mm, lead-out ' + (op.params.leadOut || 'arc'));
  const paths = () => pc(() => window.partcraft.view.overlays.has('manufacture-paths'));
  ok(await paths(), 'the toolpath with its leads is drawn');
  const gr = () => page.textContent('[data-mprogram]');
  const moves = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
    const f = path.join(h.OUT, 'mw742.nc');
    await dl.saveAs(f);
    return fs.readFileSync(f, 'utf8');
  };
  const before = await moves();
  ok(/G[23] /.test(before), 'the program holds an arc (the lead-out)');
  await shot('mw742-1-leads');
  await page.click('[data-mpickstart]');
  await page.waitForTimeout(400);
  ok(await pc(() => window.partcraft.view.overlays.has('manufacture-start')), 'Pick a start point: the outline is drawn');
  const [sx, sy] = await screen([60, 12, 0]);
  await page.mouse.click(sx, sy);
  await page.waitForTimeout(300);
  op = await lastOp();
  ok(Array.isArray(op.params.startAt) && op.params.startAt.length === 1, 'the picked start is kept with the operation: ' + JSON.stringify(op.params.startAt));
  await settle();
  const after = await moves();
  ok(after !== before, 'the entry moved to the picked start');
  const xs = [...after.matchAll(/X(-?[\d.]+)/g)].map((m) => Number(m[1]));
  ok(xs.some((x) => Math.abs(x - 60) < 4), 'the program has a point at the picked place (X near 60)');
  await shot('mw742-1-start');
  await page.keyboard.press('Escape');
  ok(!!(await gr()), 'program panel still there');

  // ---- 2 + 3 + 4: drilling --------------------------------------------------------------------------------
  console.log('\n== MW.742 2-4: dwell, reducing pecks, diameter range');
  const block = P.newPart('Hole block');
  const b = S.newSketch(); S.addRect(b, [0, 0], [100, 60]);
  const fb = P.addFeature(block, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b });
  const eb = P.addFeature(block, 'extrude', { sketch: fb.id, op: 'add', end: 'blind', depth: 40 });
  const c = S.newSketch();
  const HOLES = [[12, 15, 3.3], [28, 15, 4.2], [44, 15, 5], [60, 15, 5], [76, 15, 6.8], [90, 40, 8]];
  for (const [x, y, d] of HOLES) S.addCircle(c, [x, y], d / 2);
  const fc = P.addFeature(block, 'sketch', { plane: { kind: 'face', feature: eb.id, face: 'end' }, sketch: c });
  P.addFeature(block, 'extrude', { sketch: fc.id, op: 'cut', end: 'blind', depth: 30 });
  await open(block, 'Holes.partcraft.json');
  await tool('manufacture-drill');
  await page.waitForSelector('[data-mparam="diaMin"]');
  if (await page.$('[data-mpick][aria-pressed="true"]')) await page.click('[data-mpick]');
  await settle();
  await type('diaMin', 4);
  await type('diaMax', 7);
  await settle();
  const list = await page.evaluate(() => [...document.querySelectorAll('[data-mholesizes] [data-mhole]')].map((e) => ({ d: Number(e.dataset.mhole), in: e.dataset.in, text: (e.textContent + ' ' + (e.nextElementSibling?.textContent || '')).replace(/\s+/g, ' ').trim() })));
  console.log('    holes listed: ' + JSON.stringify(list));
  ok(list.length === 5 && list.filter((x) => x.in === '1').map((x) => x.d).join() === '4.2,5,6.8', 'from 4 to 7 mm: 4.2, 5 and 6.8 are in, 3.3 and 8 are out');
  ok(list.some((x) => /M5/.test(x.text)) && list.some((x) => /M6/.test(x.text)), 'the list names the threads the drills suit');
  const drillXs = async () => {
    const t = await moves();
    const code = t.split('\n').filter((l) => !l.startsWith('(')).join('\n');
    return [...new Set([...code.matchAll(/X(-?[\d.]+)/g)].map((m) => Number(m[1])))].sort((p, q) => p - q);
  };
  const got = await drillXs();
  ok(got.join() === '30,46,62,78', 'the program drills only the four holes from 4 to 7 mm (2 mm of stock at the side): X ' + got.join(', '));
  await shot('mw742-4-range');

  await type('peck', 6);
  await type('peckReduce', 1);
  await type('peckMin', 2);
  await settle();
  op = await lastOp();
  if (op.params.cycle !== 'peck') {
    const sel = await page.$('[data-mparam="cycle"]');
    if (sel) { await sel.selectOption('peck'); await settle(); await type('peck', 6); await type('peckReduce', 1); await type('peckMin', 2); await settle(); }
  }
  const pecks = (await page.textContent('[data-mpecks]').catch(() => '')) || '';
  console.log('    pecks note: ' + pecks);
  ok(/6(\.0+)?, 5(\.0+)?, 4(\.0+)?, 3(\.0+)?, 2(\.0+)?, 2/.test(pecks), 'pecks 6, 5, 4, 3, 2, 2, ... are listed');
  // the feed depths of the first hole (rapids back up and the header are not pecks)
  const first = (await moves()).split(/\nG0 X|\nX46/)[0];
  const zs = [...first.matchAll(/G1 Z(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  console.log('    depths in the program: ' + zs.join(' '));
  const steps = zs.slice(1).map((z, i) => Math.round((zs[i] - z) * 1000) / 1000);
  ok(steps.slice(0, 5).join() === '5,4,3,2,2', 'each peck in the program is shorter by 1 down to 2: depths step ' + steps.join(', '));
  ok(zs.at(-1) === -31, 'the blind hole, 30 deep under 1 mm of stock, is drilled to its floor and no further: Z ' + zs.at(-1));
  await shot('mw742-3-pecks');

  await type('peckReduce', 0);
  await type('peck', 0).catch(() => {});
  const cyc = await page.$('[data-mparam="cycle"]');
  if (cyc) await cyc.selectOption('drill');
  await settle();
  await page.click('[data-mtab="setup"]');
  const controls = await page.evaluate(() => {
    const s = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'heidenhain'));
    if (s) s.dataset.mw742post = '1';
    return s ? [...s.options].map((o) => o.value) : [];
  });
  await page.click('[data-mtab="ops"]');
  const chooseControl = async (id) => {
    await page.click('[data-mtab="setup"]');
    await page.locator('select:has(option[value="heidenhain"])').first().selectOption(id);
    await page.waitForFunction((id) => window.partcraft.part.studies.manufacture.setup.machine.post === id, id);
    await page.click('[data-mtab="ops"]');
    await settle();
  };
  const program = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-mpost]')]);
    const f = path.join(h.OUT, 'mw742-' + dl.suggestedFilename());
    await dl.saveAs(f);
    return fs.readFileSync(f, 'utf8');
  };
  const want = { fanuc: /G82 [^\n]*P500\b/, grbl: /G4 P0?\.5\b/, linuxcnc: /G82 [^\n]*P0?\.5\b/, heidenhain: /Q211\s*=\s*\+?0?\.5\b/ };
  ok(Object.keys(want).every((k) => controls.includes(k)), 'the four built-in controls are in the list');
  const plain = {};
  for (const k of Object.keys(want)) { await chooseControl(k); plain[k] = await program(); }
  await page.locator('[data-mop]').last().click();
  await type('dwell', 0.5);
  await settle();
  for (const [k, re] of Object.entries(want)) {
    await chooseControl(k);
    const t = await program();
    ok(re.test(t) && !re.test(plain[k]), `${k}: 0.5 s dwell posted as ${(t.match(re) || ['(missing)'])[0]}`);
  }
  await shot('mw742-2-dwell');
  await page.locator('[data-mop]').last().click();
  await type('dwell', 0);
  await settle();
  const strip = (t) => t.split('\n').filter((l) => !/\d{4}-\d{2}-\d{2}/.test(l)).join('\n');
  for (const k of Object.keys(want)) {
    await chooseControl(k);
    ok(strip(await program()) === strip(plain[k]), `${k}: with dwell back at 0 the program is as before`);
  }
  await page.selectOption('[data-workspace]', 'design');
  // 429: the lab's request limit, when several checks run against it at once
  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'MW.742: no console errors' + (bad.length ? ':\n    ' + bad.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs() });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
