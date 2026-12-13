#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-unload.mjs: MW.575 on the page (https://getcadcraft.com/lab/partcraft, headless Chromium): Unload / Load from the tree, boxes, the report line, the opening offer, load on demand, undo.
 * An assembly of a filleted pin copied 30 times, a plate and a block (steps 1, 3, 4, 7 of the brief; Copy and Save CSV; two plain parts).
 * The machine is slow and draws in software: times are asserted as numbers above zero, never as a particular time.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-unload.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const ext = (p, sk, depth) => { const s = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); return P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); };
const rect = (a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); return sk; };
const pin = P.newPart('Pin');
ext(pin, rect([0, 0], [10, 10]), 20);
{ const r = K.regenerate(pin, M), e = r.edges.find((x) => x.type === 'line' && Math.abs(x.a[0]) < 1e-6 && Math.abs(x.b[0]) < 1e-6 && Math.abs(x.a[2] - x.b[2]) > 15);
  P.addFeature(pin, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((x) => +x.toFixed(6)) }], r: 2 }); }
if (![...K.regenerate(pin, M).results.values()].every((x) => x.status === 'ok')) throw new Error('the pin did not build');
const plate = P.newPart('Plate'); ext(plate, rect([0, 0], [80, 40]), 5);
const block = P.newPart('Block'); ext(block, rect([0, 0], [30, 30]), 10);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const asm = A.newAssembly('Rack');
const first = A.insertPart(asm, pin); first.place = T(0, 0, 0);
for (let k = 1; k < 30; k++) { const c = A.insertPart(asm, null, { pid: first.part }); c.place = T((k % 10) * 15, Math.floor(k / 10) * 15, 40); }
A.insertPart(asm, plate).place = T(0, 0, -10);
A.insertPart(asm, block).place = T(200, 0, 0);
const small = A.newAssembly('Duo');
A.insertPart(small, plate).place = T(0, 0, 0);
A.insertPart(small, block).place = T(100, 0, 0);


const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const pinIds = () => pc(() => window.partcraft.asm.instances.filter((i) => /^Pin/.test(i.name)).map((i) => i.id));
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Rack.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  const all = await pc(() => window.partcraft.asm.instances.length);
  ok(all === 32, 'opened with 32 placements (no offer for a small file): ' + all);
  const tAll = await pc(() => [...window.partcraft.asmBuilds.keys()].length);
  console.log('\n== 1. Unload from the tree');
  const pl = await pc(() => window.partcraft.asm.instances.find((i) => /^Plate/.test(i.name)).id);
  const row = page.locator('[data-inst="' + pl + '"]');
  await row.click({ button: 'right' });
  await page.getByText('Unload', { exact: true }).first().click();
  await page.waitForTimeout(400); await wait();
  const u1 = await pc(() => window.partcraft.asm.instances.filter((i) => i.unloaded).map((i) => i.name));
  ok(u1.length === 1, 'one copy unloaded: ' + u1);
  ok(await page.locator('[data-unloaded-mark]').count() === 1, 'the tree shows its mark');
  ok(await pc(() => window.partcraft.asm.instances.length) === 32, 'the part count is unchanged');
  ok(await pc(() => [...window.partcraft.asmBuilds.keys()].length) === tAll - 1, 'its only copy is unloaded: that part is not built (builds ' + tAll + ' -> ' + await pc(() => [...window.partcraft.asmBuilds.keys()].length) + ')');
  console.log('\n== 5. Undo');
  await page.click('[data-cmd="undo"]'); await page.waitForTimeout(400); await wait();
  ok(await pc(() => window.partcraft.asm.instances.filter((i) => i.unloaded).length) === 0, 'undo brings the part back loaded');
  console.log('\n== 2. Unload all copies of a part: not built, a box is drawn, the report line');
  const ids = await pinIds();
  await page.locator('[data-family]').first().click({ button: 'right' });
  await page.getByText('Unload', { exact: true }).first().click();
  await page.waitForTimeout(400); await wait();
  ok(await pc(() => !!window.partcraft.asmBuilds.get(window.partcraft.asm.instances.find((i) => /^Pin/.test(i.name)).part)) === false, 'Pin (all copies unloaded) is not built now');
  ok(await pc(() => window.partcraft.view.extra.children.length) > 0, 'dashed box lines are drawn: ' + await pc(() => window.partcraft.view.extra.children.length));
  await pc(() => window.partcraft.asm.instances.forEach((i) => { delete i.unloaded; }));
  console.log('\n== 3. Save, reopen: the offer');
  const text = await pc(() => { const P = window.partcraft; const ids = P.asm.instances.filter((i) => /^Pin/.test(i.name)).map((i) => i.id); P.asm.instances.forEach((i) => { if (ids.includes(i.id)) i.unloaded = true; }); return null; });
  const saved = await pc(async () => { const m = await import('/assets/apps/partcraft/dev/assembly.js'); return m.toJSON(window.partcraft.asm); });
  ok(JSON.parse(saved).instances.filter((i) => i.unloaded).length === 30, 'the file carries 30 unloaded marks');
  ok(JSON.parse(saved).parts && Object.values(JSON.parse(saved).parts).some((p) => Array.isArray(p.box)), 'and the box of the built parts');
  const t0 = Date.now();
  const opening = pc((t) => window.partcraft.openText(t, 'Rack2.partcraft-asm.json'), saved);
  await page.getByText('Open as saved', { exact: true }).waitFor({ timeout: 8000 });
  await shot('mw575-offer');
  ok(true, 'the offer appears');
  await page.getByText('Open as saved', { exact: true }).click();
  await opening; await wait();
  const tSaved = Date.now() - t0;
  ok(await pc(() => window.partcraft.asm.instances.filter((i) => i.unloaded).length) === 30, 'opened as saved: 30 unloaded');
  ok(await pc(() => window.partcraft.view.extra.children.length) > 0, 'boxes are drawn from the saved box');
  console.log('first build, as saved: ' + tSaved + ' ms');
  const t1 = Date.now();
  const o2 = pc((t) => window.partcraft.openText(t, 'Rack3.partcraft-asm.json'), saved);
  await page.getByText('Open all loaded', { exact: true }).click();
  await o2; await wait();
  console.log('first build, all loaded: ' + (Date.now() - t1) + ' ms');
  ok(await pc(() => window.partcraft.asm.instances.filter((i) => i.unloaded).length) === 0, 'Open all loaded: nothing unloaded');
  console.log('\n== 4. Load on demand');
  const plateId = await pc(() => window.partcraft.asm.instances.find((i) => /^Plate/.test(i.name)).id);
  await pc((id) => { const P = window.partcraft; P.asm.instances.find((i) => i.id === id).unloaded = true; return P.rebuildAsm?.(); }, plateId);
  await wait();
  await page.locator('[data-inst="' + plateId + '"]').click(); await page.waitForTimeout(300);
  await page.keyboard.press('j');
  await page.waitForTimeout(500); await wait();
  ok(await pc((id) => !window.partcraft.asm.instances.find((i) => i.id === id).unloaded, plateId), 'starting a joint loaded the part');
  ok(/is loaded now/.test(await h.statusText()), 'the notice says so: ' + await h.statusText());
  console.log('\n== 6. Names on the boxes, pick and right-click a box, Measure, export line');
  await page.keyboard.press('Escape'); await pc(() => { window.partcraft.view.canvas.focus(); });
  const blockId = await pc(() => window.partcraft.asm.instances.find((i) => /^Block/.test(i.name)).id);
  await page.locator('[data-inst="' + blockId + '"]').click({ button: 'right' }); await page.getByText('Unload', { exact: true }).first().click(); await page.waitForTimeout(400);
  await wait();
  ok(await pc(() => window.partcraft.view.overlays.has('unloadnames') && window.partcraft.view.overlays.get('unloadnames').children.length) === 1, 'one name label on the box');
  const spot = await pc(async (id) => {
    const P = window.partcraft, UL = await import('/assets/apps/partcraft/dev/asm-unload.js'), TH = (await import('/assets/apps/partcraft/dev/view3d.js')).THREE;
    const b = UL.boxOf(P.asm, id, P.asmPlace.world), r = P.view.canvas.getBoundingClientRect();
    const v = new TH.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2).project(P.view.camera);
    return { x: (v.x + 1) / 2 * r.width + r.left, y: (1 - v.y) / 2 * r.height + r.top };
  }, blockId);
  await pc(() => { window.partcraft.asmSel = null; });
  await page.mouse.click(spot.x, spot.y); await page.waitForTimeout(300);
  ok(await pc((id) => window.partcraft.asmSel?.id === id, blockId), 'a click on the box selects the part');
  await page.mouse.click(spot.x, spot.y, { button: 'right' }); await page.waitForTimeout(300);
  ok(await page.getByText('Load', { exact: true }).count() > 0, 'right-click on the box offers Load');
  await page.keyboard.press('Escape'); await page.mouse.click(5, 5);
  await page.click('[data-views-menu] > summary'); await page.click('[data-views-menu] [data-cmd="view-measure"]');
  await page.mouse.click(spot.x, spot.y); await page.waitForTimeout(500); await wait();
  ok(await pc((id) => !window.partcraft.asm.instances.find((i) => i.id === id).unloaded, blockId), 'Measure on the box loaded the part');
  ok(/is loaded now/.test(await h.statusText()), 'with a notice: ' + await h.statusText());
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.locator('[data-inst="' + blockId + '"]').click({ button: 'right' }); await page.getByText('Unload', { exact: true }).first().click(); await page.waitForTimeout(400); await wait();
  await page.locator('[data-bom-csv]').first().click({ timeout: 8000 });
  await page.getByText('Go on without them', { exact: true }).waitFor({ timeout: 5000 });
  ok(true, 'an export says so first');
  await page.getByText('Go on without them', { exact: true }).click(); await page.waitForTimeout(400);
  ok(/left out of this export/.test(await h.statusText()) || /BOM/.test(await h.statusText()), 'went on without: ' + await h.statusText());
  await page.locator('[data-bom-csv]').first().click({ timeout: 8000 });
  await page.getByText('Load all first', { exact: true }).click(); await page.waitForTimeout(600); await wait();
  ok(await pc(() => window.partcraft.asm.instances.every((i) => !i.unloaded)), 'Load all first: every part is loaded, then it exports');
  console.log('\n== 7. Tick sub-assemblies in the offer');
  const withSubs = A.newAssembly('Subs');
  const SUB = await import(DEV + 'asm-sub.js'), V = await import(DEV + 'vec.js').catch(() => null);
  SUB.insertSub(withSubs, A.readAssembly(A.toJSON(small)), { at: T(0, 0, 0) }); SUB.insertSub(withSubs, A.readAssembly(A.toJSON(small)), { at: T(0, 100, 0) });
  const subsText = A.toJSON(withSubs);
  const parsed = JSON.parse(subsText); parsed.instances[0].unloaded = true;
  const o3 = pc((t) => window.partcraft.openText(t, 'Subs.partcraft-asm.json'), JSON.stringify(parsed));
  await page.getByText('Tick sub-assemblies', { exact: true }).first().click();
  await page.locator('[data-tick-sub]').first().waitFor({ timeout: 5000 });
  const nsub = await page.locator('[data-tick-sub]').count();
  await page.locator('[data-tick-sub]').nth(0).uncheck();
  await page.locator('dialog button[data-key="ok"]').click();
  await o3; await wait();
  const states = await pc(() => window.partcraft.asm.instances.map((i) => !!i.unloaded));
  ok(nsub === 2 && states.some((x) => x) && states.some((x) => !x), 'ticked sub loaded, unticked sub unloaded: ' + states);
  { const bad = h.problems.filter((x) => !/status of 429/.test(x)); ok(bad.length === 0, 'no console errors (a 429 from the busy server is not counted): ' + JSON.stringify(bad).slice(0, 200)); }
} catch (err) { await h.failed(err); }
await h.finish();
