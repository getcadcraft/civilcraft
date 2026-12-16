#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
/**
 * browser-mw373-sub.mjs — 0.15 MW.373 on https://getcadcraft.com/lab/partcraft: a part number of its own for a sub-assembly listed as one item (typed in
 * its line of the parts list, kept on every copy, saved and reopened), and dragging a WHOLE sub-assembly's row in the tree into another one, out to
 * the top, a refusal into one inside it; every part keeps its place; Undo.
 *   node tools/partcraft-test/browser-mw373-sub.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;   // Windows Node takes file: URLs only
const I = await import(U + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(U + '/assembly.js'), P = await import(U + '/part.js'), S = await import(U + '/sketch.js'), V = await import(U + '/vec.js'), SUB = await import(U + '/asm-sub.js');
const box = (name, w = 10) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [w, w]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 }); return part; };
const steel = { name: 'Steel', density: 7.85 };
const inner = A.newAssembly('Gearbox');
for (const n of ['Case', 'Shaft', 'Gear']) { const i = A.insertPart(inner, box(n)); i.name = n; inner.parts[i.part].name = n; inner.parts[i.part].material = steel; }
const asm = A.newAssembly('Machine');
const mk = (n, k, w) => { const i = A.insertPart(asm, box(n, w)); i.name = n; i.place = V.translation([40 * k, 0, 0]); asm.parts[i.part].name = n; asm.parts[i.part].material = steel; return i; };
mk('Base', 0, 20); mk('Lid', 1, 20);
const sc = mk('Screw', 2, 4);
for (let k = 0; k < 3; k++) asm.instances.push({ ...sc, id: 'i' + (50 + k), name: 'Screw ' + (k + 2), place: V.translation([40 * 2 + 8 * (k + 1), 0, 0]) });
const src = A.readAssembly(A.toJSON(inner));
SUB.insertSub(asm, src, { at: V.translation([0, 60, 0]) }); SUB.insertSub(asm, src, { at: V.translation([0, 120, 0]) });
const fr = A.newAssembly('Frame'); for (const n of ['Plate', 'Bar']) { const i = A.insertPart(fr, box(n)); i.name = n; fr.parts[i.part].name = n; fr.parts[i.part].material = steel; }
SUB.insertSub(asm, A.readAssembly(A.toJSON(fr)), { at: V.translation([0, 180, 0]) });
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const view = (v) => page.selectOption('[data-bom-view] select, select[data-bom-view]', v);
const places = () => pc(() => JSON.stringify(window.partcraft.asm.instances.map((i) => [i.id, i.place.map((v) => Math.round(v * 1e6) / 1e6)])));
const lines = () => page.$$eval('[data-bom-tree-view] [data-bom-row]', (r) => r.map((x) => x.querySelector('.pc-node-name').textContent.trim() + ':' + (x.closest('li').style.getPropertyValue('--depth') || '0')).join('|'));
const row = (name) => page.locator('[data-bom-tree-view] li', { has: page.locator('.pc-node-name', { hasText: new RegExp('^' + name + '$') }) }).first();
const subs = () => pc(() => JSON.stringify(window.partcraft.asm.subs.map((g) => [g.name, g.parent || null, g.bomNumber || null])));
// the browser's own drag start is checked for a part row by browser-mw373.mjs (real mouse); a whole sub-assembly's row is dragged here by the same
// HTML5 drag events, so the drop handlers and the move are what is tested
const hdrag = (from, to) => pc(([from, to]) => {
  const li = (spec) => { const [name, d] = spec.split(':'); return [...document.querySelectorAll('[data-bom-tree-view] li')].find((x) => (name === '#top' ? x.matches('[data-bom-top]') : x.querySelector('.pc-node-name')?.textContent.trim() === name && (d === undefined || (x.style.getPropertyValue('--depth') || '0') === d))); };
  const dt = new DataTransfer(), src = li(from).querySelector('.pc-node'), dst = li(to);
  src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
}, [from, to]);
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  if (await page.getByText('Not now', { exact: true }).isVisible().catch(() => false)) await page.getByText('Not now', { exact: true }).click();

  console.log('\n== a part number for a sub-assembly listed as one item');
  await page.click('.pc-tree [data-sub]', { button: 'right' }); await page.waitForTimeout(300);
  await page.getByText('List as one item', { exact: true }).first().click(); await wait();
  await page.keyboard.press('Escape');
  const cell = page.locator('[data-bom-sub-number]').first();
  ok(await cell.count() === 1 && await cell.inputValue() === '', 'the Gearbox line has a Part number box, empty');
  await cell.fill('GB-100'); await cell.press('Enter'); await cell.blur(); await wait();
  ok(await page.locator('[data-bom-sub-number]').first().inputValue() === 'GB-100', 'typed GB-100: the box keeps it after the list is drawn again');
  const nums = JSON.parse(await subs()).filter((s) => s[0].startsWith('Gearbox')).map((s) => s[2]);
  ok(nums.length === 2 && nums.every((n) => n === 'GB-100'), 'both copies of the line carry it: ' + JSON.stringify(nums));
  const csv = await pc(async () => { const B = await import('/assets/apps/partcraft/dev/bom.js'); const w = window.partcraft; return B.bomCsv(B.bomRows(w.asm, w.asmBuilds)); });
  ok(/GB-100/.test(csv.split('\r\n').find((l) => l.includes('Gearbox')) || ''), 'the CSV line has it');
  await shot('mw373b-1-number');
  await pc(() => window.partcraft.asmBuilt());
  const json = await pc(async () => { const A = await import('/assets/apps/partcraft/dev/assembly.js'); return A.toJSON(window.partcraft.asm); });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Machine.partcraft-asm.json'), json);
  await wait();
  if (await page.getByText('Not now', { exact: true }).isVisible().catch(() => false)) await page.getByText('Not now', { exact: true }).click();
  ok(await page.locator('[data-bom-sub-number]').first().inputValue() === 'GB-100', 'saved and reopened: the number is still there');
  await page.locator('[data-bom-sub-number]').first().fill(''); await page.locator('[data-bom-sub-number]').first().press('Enter'); await page.locator('[data-bom-sub-number]').first().blur(); await wait();
  ok(JSON.parse(await subs()).every((s) => s[2] === null), 'cleared: no number on any copy');
  // back to listing by parts for the tree
  await page.click('.pc-tree [data-sub]', { button: 'right' }); await page.waitForTimeout(300);
  await page.getByText('List as one item', { exact: true }).first().click(); await wait();
  await page.keyboard.press('Escape');

  console.log('\n== dragging a whole sub-assembly');
  await view('tree'); await page.waitForTimeout(400);
  ok(await page.locator('[data-bom-tree-view]').count() === 1, 'the tree view shows');
  const start = await lines(), p0 = await places();
  ok(/Gearbox:0/.test(start) && /Frame:0/.test(start), 'before: Gearbox and Frame at the top: ' + start);
  await hdrag('Gearbox', 'Frame'); await wait();
  const s1 = JSON.parse(await subs());
  const frame = s1.find((s) => s[0].startsWith('Frame'));
  ok(s1.filter((s) => s[0].startsWith('Gearbox') && s[1]).length === 1, 'one Gearbox copy is inside a sub-assembly now: ' + JSON.stringify(s1));
  ok(await places() === p0, 'every part is where it was');
  const moved = await lines();
  ok(/Frame:0/.test(moved) && /Gearbox:1/.test(moved), 'the tree shows it one level in: ' + moved);
  ok(/moved into/i.test(await page.textContent('[data-status]')), 'status: ' + (await page.textContent('[data-status]')).trim());
  await shot('mw373b-2-moved');
  await page.mouse.click(1500, 20); await page.keyboard.press('Control+z'); await wait();
  ok(await lines() === start && await places() === p0, 'one Undo puts it back');
  await hdrag('Gearbox', 'Frame'); await wait();
  const inner = page.locator('[data-bom-tree-view] li[style*="--depth:1"], [data-bom-tree-view] li[style*="--depth: 1"]').filter({ hasText: 'Gearbox' }).first();
  await hdrag('Gearbox:1', '#top'); await wait();
  ok(JSON.parse(await subs()).every((s) => s[1] === null) && await places() === p0, 'dragged to the top line: out again, nothing moved');
  // Frame into the Gearbox that is inside it: refused
  await hdrag('Gearbox', 'Frame'); await wait();
  const before = await subs();
  await hdrag('Frame', 'Gearbox:1'); await wait();
  ok(await subs() === before && /itself or into a sub-assembly inside/.test((await page.textContent('[data-status]')).trim()), 'Frame onto the Gearbox inside it: refused with the reason: ' + (await page.textContent('[data-status]')).trim());
  await shot('mw373b-3-refused');
  ok(h.problems.length === 0, 'no console errors ' + JSON.stringify(h.problems.slice(0, 3)));
} catch (e) { ok(false, 'run failed: ' + e.message); }
await h.finish();
