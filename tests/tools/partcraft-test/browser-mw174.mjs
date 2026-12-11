#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw174.mjs — 0.14 MW.174 on the page (/lab/partcraft, mesh kernel): the Clearance check on three blocks (0.2 and 2 mm
 * apart), its marker and selection, an overlap pointing to Clash, a chosen pair, Save CSV on both lists, one undo step per
 * setting, save and reload, and a motion study with a smallest allowed gap.
 *   flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-mw174.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, shot, F } = h;
const DEV = '../../public_html/assets/apps/partcraft/dev/';
// many checks running at once get 429 from /api/library/connect-auto (the library sign-in): not this feature's
const limited = [];
page.on('response', (r) => { if (r.status() >= 400) limited.push(r.status() + ' ' + new URL(r.url()).pathname); });
const download = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(sel)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };

try {
  console.log('\n== clearance check (0.14 MW.174)');
  const P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
  const block = P.newPart('Block');
  const s = P.addFeature(block, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(10, 10).sk });
  P.addFeature(block, 'extrude', { sketch: s.id, depth: 10 });
  const asm = A.newAssembly('Gaps');
  const a = A.insertPart(asm, block);
  const b = A.insertPart(asm, null, { pid: a.part, place: V.translation([10.2, 0, 0]) });
  const c = A.insertPart(asm, null, { pid: a.part, place: V.translation([-12, 0, 0]) });
  const openAsm = async (text, name) => { await pc(([x, n]) => window.partcraft.openText(x, n), [text, name]); await pc(() => window.partcraft.asmBuilt()); };
  await openAsm(A.toJSON(asm), 'Gaps.partcraft-asm.json');
  await h.tool('asm-clearance');
  await page.waitForSelector('[data-asm-clearance]');
  ok((await page.inputValue('[data-clr-gap]')) === '0.3', 'the card opens with a gap of 0.3 mm');
  const setGap = async (v) => { await page.fill('[data-clr-gap]', v); await page.click('[data-clr-run]'); await page.waitForSelector('[data-clr-summary]'); };
  const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-clr-list] li')].map((li) => ({ pair: li.dataset.clrRow, d: Number(li.dataset.clrDistance), text: li.querySelector('[data-clr-pick]').textContent })));
  await setGap('0.5');
  let r = await rows();
  ok(r.length === 1 && Math.abs(r[0].d - 0.2) < 1e-4 && /0\.2 mm$/.test(r[0].text), 'gap 0.5 (typed, then Check in one go): one pair, 0.2 mm: ' + r.map((x) => x.text).join(' | '));
  await page.click('[data-clr-pick]');
  await page.waitForTimeout(250);
  const sel = await page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-inst][aria-selected="true"]')].map((e) => e.dataset.inst), overlay: window.partcraft.view?.overlays?.has('clearance') ?? null }));
  ok(sel.rows.length === 2 && sel.rows.includes(a.id) && sel.rows.includes(b.id), 'a click selects the two parts in the list: ' + sel.rows.join(','));
  ok(sel.overlay !== false, 'a marker is in the view (overlay: ' + sel.overlay + ')');
  await shot('mw174-1-marker');
  await setGap('3');
  r = await rows();
  ok(r.length === 2 && r[0].d < r[1].d && Math.abs(r[1].d - 2) < 1e-4, 'gap 3: two pairs, tightest first: ' + r.map((x) => x.text).join(' | '));
  const csv = await download('[data-clr-csv]');
  const lines = csv.text.replace(/^﻿/, '').trim().split('\r\n');
  ok(/clearance\.csv$/.test(csv.name) && lines.length === 3 && lines[0] === 'Part A,Part B,Kind,Shared volume (mm³) or distance (mm),x (mm),y (mm),z (mm)' && /,Clearance,0\.2,10,/.test(lines[1]), 'Save CSV on the clearance list: ' + csv.name + ' | ' + lines.slice(0, 3).join(' / '));

  // a chosen pair: only it is measured
  await page.selectOption('[data-clr-a]', b.id);
  await page.selectOption('[data-clr-b]', c.id);
  await page.fill('[data-clr-pair-gap]', '20');
  await page.click('[data-clr-add]');
  await page.waitForSelector('[data-clr-pairs="1"]');
  await page.fill('[data-clr-pair-gap]', '5');
  await page.selectOption('[data-clr-a]', a.id);
  await page.selectOption('[data-clr-b]', c.id);
  await page.click('[data-clr-add]');
  await page.waitForSelector('[data-clr-pairs="2"]');
  await page.click(`[data-clr-remove="${b.id}|${c.id}"]`);
  await page.waitForSelector('[data-clr-pairs="1"]');
  await page.click('[data-clr-run-chosen]');
  await page.waitForSelector('[data-clr-summary]');
  r = await rows();
  ok(r.length === 1 && Math.abs(r[0].d - 2) < 1e-4 && /under 5 mm/.test(r[0].text) && (await page.getAttribute('[data-clr-summary]', 'data-clr-checked')) === '1', 'Check these pairs: only the chosen pair is measured, against its own gap 5: ' + r.map((x) => x.text).join(' | '));
  await shot('mw174-2-chosen');

  // save, reload: gap and pairs kept
  const saved = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const j = JSON.parse(saved);
  ok(j.version === 11 && j.clearance.gap === 3 && j.clearance.pairs.length === 1 && j.clearance.pairs[0].gap === 5, 'the file holds the gap and the chosen pair (version ' + j.version + ')');

  // one undo step each: the remove, then the second add
  await page.click('.pc-tools [data-cmd="undo"]');
  await page.waitForSelector('[data-clr-pairs="2"]');
  ok(!(await page.$('[data-clr-summary]')), 'one Undo brings the removed pair back, and the result is cleared');
  await page.click('.pc-tools [data-cmd="undo"]');
  await page.waitForSelector('[data-clr-pairs="1"]');
  await page.click('.pc-tools [data-cmd="undo"]');
  await page.waitForFunction(() => !document.querySelector('[data-clr-pairs]'));
  await page.click('.pc-tools [data-cmd="undo"]');
  await page.waitForFunction(() => document.querySelector('[data-clr-gap]').value === '0.5');
  ok(true, 'three more Undos take back the two pairs and then the gap 3 (the box reads 0.5), one step each');

  await openAsm(saved, 'Gaps.partcraft-asm.json');
  if (!(await page.$('[data-asm-clearance]'))) await h.tool('asm-clearance');
  await page.waitForSelector('[data-asm-clearance]');
  ok((await page.inputValue('[data-clr-gap]')) === '3' && !!(await page.$('[data-clr-pairs="1"]')), 'after opening the saved text again: gap 3 and the chosen pair are back');

  // a part moved into another: Clash's, named in one line
  const over = A.readAssembly(saved);
  A.moveInstance(over, c.id, V.translation([-9, 0, 0]));
  await openAsm(A.toJSON(over), 'Gaps.partcraft-asm.json');
  if (!(await page.$('[data-asm-clearance]'))) await h.tool('asm-clearance');
  await page.click('[data-clr-run]');
  await page.waitForSelector('[data-clr-touching]');
  ok((await page.getAttribute('[data-clr-touching]', 'data-clr-touching')) === '1' && /touch or overlap: run Clash/.test(await page.textContent('[data-clr-touching]')) && (await rows()).length === 1, 'with an overlap: "1 pair(s) touch or overlap: run Clash", the other pair still listed');
  await page.click('[data-clr-clash]');
  await page.waitForSelector('[data-clash-csv]');
  const cc = await download('[data-clash-csv]');
  const cl = cc.text.replace(/^﻿/, '').trim().split('\r\n');
  ok(/clashes\.csv$/.test(cc.name) && cl.length === 2 && /,Overlap,100(\.\d+)?,0\.5,5,-5$/.test(cl[1]), 'the link runs Clash; Save CSV on its list: ' + cc.name + ' | ' + cl.join(' / '));
  await shot('mw174-3-clash');
  await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: h.BASE });
  const clip = () => page.evaluate(() => navigator.clipboard.readText());
  await page.click('[data-clash-copy]');
  await page.waitForTimeout(200);
  ok(/^Part A,Part B,Kind,.*\n.*,Overlap,100,/s.test(await clip()), 'Copy on the Clash list puts the CSV on the clipboard');
  await page.click('[data-clr-run]');
  await page.waitForSelector('[data-clr-copy]');
  await page.click('[data-clr-copy]');
  await page.waitForTimeout(200);
  ok(/,Clearance,0\.2,/.test(await clip()), 'Copy on the clearance list too');
  await page.click('[data-clr-hide]');
  await page.waitForSelector('[data-clr-hidden="1"]');
  ok((await rows()).length === 0, 'Hide this pair: the row goes and is counted (the result stays)');
  await shot('mw174-3b-hidden');
  await page.click('[data-clr-close]');
  ok(!(await page.$('[data-asm-clearance]')), 'Close takes the card away');

  console.log('\n== motion study with a smallest allowed gap');
  const K = await import(DEV + 'kernel.js'), B = await import(DEV + 'brep.js');
  const { default: Module } = await import('../../public_html/assets/vendor/manifold-3d/current/manifold.js');
  const M = await Module(); M.setup();
  const sl = A.newAssembly('Slide');
  const base = A.insertPart(sl, block);
  const car = A.insertPart(sl, null, { pid: base.part, place: V.translation([20, 0, 0]) });
  const faces = K.regenerate(sl.parts[base.part].part, M).faces;
  const end = (inst, sign) => { const q = faces.find((x) => x.type === 'plane' && x.n[0] * sign > 0.9); return { inst, plane: q.name ? B.refForName(q.name) : { kind: 'fixed', o: q.o, n: q.n } }; };
  const jt = A.addJoint(sl, 'slider', end(base.id, 1), end(car.id, -1), { offset: 2 });
  sl.motion = { joint: jt.id, key: 'offset', from: 2, to: 0.2, duration: 1, steps: 3, law: 'linear', clearance: true, limit: null, tracks: [] };
  await openAsm(A.toJSON(sl), 'Slide.partcraft-asm.json');
  await h.tool('asm-motion');
  await page.waitForSelector('[data-motion]');
  ok(/Smallest allowed gap/.test(await page.textContent('[data-motion]')), 'the motion study has the field Smallest allowed gap');
  await page.fill('[data-mot-limit]', '0.5');
  await page.click('[data-mot-run]');
  await page.waitForSelector('[data-mot-result]');
  const under = await page.$$eval('[data-mot-under] li', (l) => l.map((x) => x.textContent));
  ok(under.length === 1 && /^Step 3, at 0\.2 mm: .* 0\.2 mm$/.test(under[0]), 'the step is listed with the pair and the joint value: ' + under.join(' | '));
  ok(/1 of 4 steps/.test(await page.textContent('[data-mot-result]')), 'the summary counts it (1 of 4 steps)');
  await page.selectOption('[data-mot-plot-sel]', 'clearance');
  await page.waitForSelector('[data-mot-plot="clearance"]');
  ok((await page.$$('[data-mot-plot] [data-under]')).length === 1 && !!(await page.$('[data-mot-plot] [data-limit]')), 'the clearance plot marks the step and draws the limit');
  await page.$eval('[data-mot-plot]', (e) => e.scrollIntoView({ block: 'center' }));
  await shot('mw174-4-motion');
  await page.fill('[data-mot-limit]', '');
  await page.click('[data-mot-run]');
  await page.waitForSelector('[data-mot-result]');
  ok((await page.inputValue('[data-mot-limit]')) === '' && !(await page.$('[data-mot-under]')), 'an emptied box turns it off');
  const mine = h.problems.filter((x) => !/status of 429/.test(x));
  const other = limited.filter((x) => !x.endsWith('/api/library/connect-auto'));
  ok(!mine.length && !other.length, 'no console errors' + (mine.length + other.length ? ': ' + [...mine, ...other].join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
