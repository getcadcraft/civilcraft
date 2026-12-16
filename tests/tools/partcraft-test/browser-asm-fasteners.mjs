#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-fasteners.mjs: 0.14 MW.142 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium):
 * Assembly › Find fasteners. A plate, a bracket, a bush, a pin and, modelled by hand, 4 hex screws, 4 hex nuts and 4 washers
 * (steps 1–7 of the brief: find, accept, the parts list grouped and left out, a hand mark, undo, save and reopen, standard parts).
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-asm-fasteners.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const load = (f) => import(pathToFileURL(DEV + f).href);   // a Windows path is not an import address
const I = await load('i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await load('assembly.js'), P = await load('part.js'), S = await load('sketch.js'), ST = await load('sketch-tools.js'), SP = await load('stdparts.js');

const TOP = { kind: 'base', name: 'top' }, FRONT = { kind: 'base', name: 'front' };
const sketch = (p, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(p, 'sketch', { plane, sketch: sk }); };
const prism = (name, draw, depth) => { const p = P.newPart(name); const s = sketch(p, TOP, draw); P.addFeature(p, 'extrude', { sketch: s.id, depth }); return p; };
const hex = (af) => (sk) => ST.addPolygon(sk, [0, 0], [af / Math.sqrt(3), 0], 6);
const ring = (R, r) => (sk) => { S.addCircle(sk, [0, 0], R); S.addCircle(sk, [0, 0], r); };
const screw = P.newPart('Body12');
{ const a = sketch(screw, TOP, hex(13)); P.addFeature(screw, 'extrude', { sketch: a.id, depth: 5.5 }); const b = sketch(screw, TOP, (sk) => S.addCircle(sk, [0, 0], 4)); P.addFeature(screw, 'extrude', { sketch: b.id, depth: 25, reverse: true }); }
const nut = prism('Body13', (sk) => { hex(13)(sk); S.addCircle(sk, [0, 0], 4); }, 6.5);
const washer = prism('Body14', ring(8, 4.2), 1.6);
const plate = prism('Plate', (sk) => { S.addRect(sk, [-60, -20], [60, 20]); for (const x of [-45, -15, 15, 45]) S.addCircle(sk, [x, 0], 4.2); }, 6);
const bracket = P.newPart('Bracket');
{ const s = sketch(bracket, FRONT, (sk) => { const q = [[0, 0], [40, 0], [40, 5], [5, 5], [5, 30], [0, 30]]; for (let i = 0; i < 6; i++) S.addLine(sk, q[i], q[(i + 1) % 6]); }); P.addFeature(bracket, 'extrude', { sketch: s.id, depth: 20 }); }
const bush = prism('Bush', ring(8, 5), 25);
const pin = prism('Pin', (sk) => S.addCircle(sk, [0, 0], 4), 30);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const asm = A.newAssembly('Hardware');
const put = (part, places) => { const first = A.insertPart(asm, part); first.place = T(...places[0]); for (const q of places.slice(1)) A.insertPart(asm, null, { pid: first.part }).place = T(...q); return first.part; };
const row = (y) => [-45, -15, 15, 45].map((x) => [x, y, 0]);
const ids = { plate: put(plate, [[0, 0, 0]]), bracket: put(bracket, [[80, 0, 0]]), screw: put(screw, row(40)), nut: put(nut, row(-40)), washer: put(washer, row(20)), bush: put(bush, [[110, 0, 0]]), pin: put(pin, [[140, 0, 0]]) };
const std = A.newAssembly('Library');
const marked = SP.makeTemplate('iso4032', 'M8'); marked.stdPart = { family: 'iso4032', size: 'M8' };
A.insertPart(std, plate);
A.insertPart(std, marked).place = T(0, 40, 0);
A.insertPart(std, SP.makeTemplate('iso4017', 'M8')).place = T(30, 40, 0);
A.insertPart(std, SP.makeTemplate('iso7089', '8')).place = T(60, 40, 0);

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const card = page.locator('[data-asm-fasteners]');
const cardRows = () => page.$$eval('[data-fast-table] tbody tr', (trs) => trs.map((tr) => ({ pid: tr.dataset.fastRow, kind: tr.dataset.fastKind, name: tr.querySelector('button').textContent, size: tr.querySelector('[data-fast-cell="size"]').textContent, sure: tr.querySelector('[data-fast-cell="sure"]').textContent, count: tr.querySelector('[data-fast-cell="count"]').textContent, ticked: tr.querySelector('input').checked })));
const marks = () => pc(() => Object.fromEntries(Object.entries(window.partcraft.asm.parts).filter(([, p]) => p.fastener).map(([id, p]) => [id, p.fastener.kind + ':' + p.fastener.by])));
const bomNames = () => page.$$eval('table[data-bom] tbody tr', (trs) => trs.map((tr) => (tr.dataset.bomFasteners !== undefined ? '# ' + tr.textContent : tr.children[3].textContent)));
const flags = () => page.$$eval('[role=treeitem][data-inst], [role=treeitem][data-family]', (ns) => ns.map((x) => x.querySelector('.pc-node-name').textContent + '|' + x.querySelector('.pc-node-flag').textContent));
const clearSel = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Escape'); await page.waitForTimeout(250); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const oldText = A.toJSON(asm);
  await pc((t) => window.partcraft.openText(t, 'Hardware.partcraft-asm.json'), oldText);
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 16, 'the assembly opened with 16 placements');
  ok(Object.keys(await marks()).length === 0 && !(await pc(() => !!window.partcraft.asmDirty)), 'an assembly without marks opens unchanged');

  console.log('\n== 1. Find fasteners');
  await page.click('.pc-tools [data-cmd="asm-fasteners"]');
  await card.waitFor();
  await shot('mw142-1-found');
  const rows = await cardRows();
  ok(rows.map((r) => r.kind + ':' + r.name + ':' + r.count).join() === 'screw:Body12:4,nut:Body13:4,washer:Body14:4', 'three rows, screw × 4, nut × 4, washer × 4: ' + JSON.stringify(rows.map((r) => [r.name, r.kind, r.count])));
  ok(rows[0].size === 'Ø8 × 25 mm, 13 mm across flats' && rows[1].size === '8 mm hole, 13 mm across flats, 6.5 mm high' && rows[2].size === 'Ø8.4 / Ø16 mm, 1.6 mm thick', 'the modelled sizes: ' + rows.map((r) => r.size).join(' | '));
  ok(rows.every((r) => r.ticked && /Sure|Likely/.test(r.sure)), 'all ticked: ' + rows.map((r) => r.sure));
  ok((await page.textContent('[data-fast-note]')) === 'Found by shape and proportions. It reads no thread and no standard, and it can be wrong.', 'the line about how it finds them');
  ok(!rows.some((r) => [ids.plate, ids.bracket, ids.bush, ids.pin].includes(r.pid)), 'plate, bracket, bush and pin are not listed');

  console.log('\n== 2. Accept ticked');
  const undo0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await page.click('[data-fast-accept]');
  await wait();
  ok(JSON.stringify(Object.values(await marks()).sort()) === '["nut:found","screw:found","washer:found"]', 'three parts marked: ' + JSON.stringify(await marks()));
  ok((await pc(() => window.partcraft.asmHist.undoStack.length)) === undo0 + 1, 'one undo step');
  ok(/Marked 3 parts as fasteners/.test(await h.statusText()), 'the status line says so');
  ok((await cardRows()).every((r) => r.sure === 'Marked'), 'the card shows them as marked');
  const f1 = await flags();
  ok(['Body12', 'Body13', 'Body14'].every((n, i) => f1.some((x) => x.startsWith(n) && x.includes(['screw', 'nut', 'washer'][i]))), 'the tree marks them: ' + f1.filter((x) => /Body/.test(x)).join(', '));
  await page.click('[data-fast-close]');
  await clearSel();
  ok(await page.locator('[data-bom-fast="group"] input').count() === 1, 'the parts list offers Group fasteners');
  await page.locator('[data-bom-fast="group"] input').check();
  await page.waitForTimeout(200);
  const grouped = await bomNames();
  ok(grouped.join() === 'Plate,Bracket,Bush,Pin,# Fasteners,Body12,Body13,Body14', 'grouped under their heading: ' + grouped.join(', '));
  await page.locator('[data-bom-fasteners]').scrollIntoViewIfNeeded();
  await shot('mw142-2-grouped');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('[data-bom-csv]')]);
  const f = path.join(os.tmpdir(), 'mw142-' + process.pid + '.csv'); await d1.saveAs(f);
  const csv = fs.readFileSync(f, 'utf8'); fs.unlinkSync(f);
  ok(/\r\n,,,Fasteners,/.test(csv), 'the saved CSV has the heading too');
  await page.locator('[data-bom-fast="omit"] input').check();
  await page.waitForTimeout(200);
  const left = await bomNames();
  ok(left.join() === 'Plate,Bracket,Bush,Pin' && /12 fasteners are left out/.test(await page.textContent('[data-bom-left]')), 'Leave out removes them: ' + left.join(', '));
  await page.locator('[data-bom-fast="omit"] input').uncheck();
  ok(/Fasteners\s*12/.test(await page.textContent('[data-partcraft]')), 'the assembly box counts 12 fasteners');

  console.log('\n== 4. mark the pin by hand from the tree, then unmark');
  const pinRow = page.locator('[role=treeitem][data-inst]', { hasText: 'Pin' });
  await pinRow.click({ button: 'right' });
  await page.locator('.shell-panel-menu [role=menuitem]', { hasText: 'Screw' }).waitFor();
  await shot('mw142-4-menu');
  await page.click('.shell-panel-menu [role=menuitem] >> text=Mark as fastener: Screw');
  await wait();
  ok((await marks())[ids.pin] === 'screw:hand', 'the pin is marked by hand');
  await page.click('.pc-tools [data-cmd="asm-fasteners"]'); await card.waitFor();
  ok((await cardRows()).some((r) => r.pid === ids.pin && r.sure === 'Marked'), 'the found list now has the pin');
  await pinRow.click({ button: 'right' });
  await page.click('.shell-panel-menu [role=menuitem] >> text=Mark as fastener: Not a fastener');
  await wait();
  ok((await marks())[ids.pin] === undefined && !(await cardRows()).some((r) => r.pid === ids.pin), 'unmarked: the list follows');
  await page.click('[data-fast-close]');
  await pinRow.click();
  await page.waitForTimeout(200);
  await page.selectOption('[data-part-fastener]', 'washer');
  await wait();
  ok((await marks())[ids.pin] === 'washer:hand', 'the same choice in the part panel works');
  await page.selectOption('[data-part-fastener]', '');
  await wait();
  ok((await marks())[ids.pin] === undefined, 'and takes it off');

  console.log('\n== 5. Undo after Accept');
  // the four hand changes first, then the one Accept
  for (let k = 0; k < 4; k++) { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); }
  ok(Object.keys(await marks()).length === 3, 'the hand changes undone, the three accepted marks still there');
  await page.click('.pc-tools [data-cmd="undo"]'); await wait();
  ok(Object.keys(await marks()).length === 0, 'one more Undo takes all the accepted marks off: ' + JSON.stringify(await marks()));
  await page.click('.pc-tools [data-cmd="redo"]'); await wait();
  ok(Object.keys(await marks()).length === 3, 'Redo puts them back');

  console.log('\n== 6. save, reload, reopen');
  const [d2] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="save"]').click())]);
  const sf = path.join(os.tmpdir(), 'mw142-' + process.pid + '.json'); await d2.saveAs(sf);
  const saved = fs.readFileSync(sf, 'utf8'); fs.unlinkSync(sf);
  ok(/"fastener"/.test(saved), 'the saved file holds the marks: ' + d2.suggestedFilename());
  page.on('dialog', (d) => d.accept());
  await h.open();
  const recover = page.locator('dialog[open] button', { hasText: /Discard|No, / });
  if (await recover.count()) await recover.first().click();
  await pc((t) => window.partcraft.openText(t, 'Hardware.partcraft-asm.json'), saved);
  await wait();
  ok(JSON.stringify(Object.values(await marks()).sort()) === '["nut:found","screw:found","washer:found"]', 'after a reload the marks are kept');

  console.log('\n== 7. standard parts are known');
  await pc((t) => window.partcraft.openText(t, 'Library.partcraft-asm.json'), A.toJSON(std));
  const discard = page.locator('dialog[open] button', { hasText: /Discard/ });
  if (await discard.count()) await discard.first().click();
  await wait();
  await page.click('.pc-tools [data-cmd="asm-fasteners"]'); await card.waitFor();
  await shot('mw142-7-known');
  const k = await cardRows();
  ok(k.length === 3 && k.every((r) => r.sure === 'Standard part' && r.ticked), 'three standard parts, shown as known: ' + JSON.stringify(k.map((r) => [r.name, r.kind, r.sure])));

  console.log('\n== command search');
  await page.click('[data-fast-close]');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(300);
  await page.keyboard.type('fastener'); await page.waitForTimeout(300);
  const hits = await page.$$eval('dialog[open] [role=option], dialog[open] li', (ls) => ls.map((l) => l.textContent.trim().replace(/\s+/g, ' ')).filter((x) => /Find fasteners/.test(x)));
  ok(hits.length >= 1, 'the command search finds it: ' + JSON.stringify(hits.slice(0, 2)));
  await page.keyboard.press('Escape');

  console.log('\n== MW.747: Find hole stacks');
  const MI = await load('meshimport.js');
  const slab = (name, depth) => prism(name, (sk) => { S.addRect(sk, [-40, -30], [40, 30]); for (const [x, z] of [[-25, -15], [25, -15], [-25, 15], [25, 15]]) S.addCircle(sk, [x, z], 4.5); }, depth);
  const pair = A.newAssembly('Stacks');
  A.insertPart(pair, slab('Plate A', 6)); A.insertPart(pair, slab('Plate B', 4)).place = T(0, 6, 0);
  const openAsm = async (a, name) => {
    await pc(([t, n]) => window.partcraft.openText(t, n), [A.toJSON(a), name + '.partcraft-asm.json']);
    const d = page.locator('dialog[open] button', { hasText: /Discard/ });
    if (await d.count()) await d.first().click();
    await wait();
  };
  const stacks = page.locator('[data-asm-stacks]');
  const stackRows = () => page.$$eval('[data-stack-table] tbody tr', (trs) => trs.map((tr) => ({ state: tr.dataset.stackState, off: tr.dataset.stackOff, cells: [...tr.children].slice(0, 4).map((c) => c.textContent), fasten: !tr.querySelector('[data-stack-fasten]').disabled })));
  await openAsm(pair, 'Stacks');
  await page.click('.pc-tools [data-cmd="asm-stacks"]'); await stacks.waitFor();
  let r = await stackRows();
  await shot('mw747-1-four');
  ok(r.length === 4 && r.every((x) => x.state === 'open' && x.off === '0' && /^\d\. Plate B<1> \+ Plate A<1>$/.test(x.cells[0]) && x.cells[2] === '10 mm' && x.cells[3] === 'Not fastened' && x.fasten), 'four stacks, none fastened: ' + JSON.stringify(r[0]) + ' × ' + r.length);
  ok((await page.textContent('[data-stack-count]')) === '4 stacks, 0 fastened.', 'the count line: ' + await page.textContent('[data-stack-count]'));
  await page.click('[data-stack-pick="1"]'); await page.waitForTimeout(400);
  await shot('mw747-2-picked');
  ok((await page.getAttribute('[data-stack-pick="1"]', 'aria-pressed')) === 'true', 'a row is picked: ' + await h.statusText());

  // acceptance 3: move a plate 0.3 mm
  await pc(() => [...document.querySelectorAll('[role=treeitem][data-inst]')].find((n) => n.querySelector('.pc-node-name').textContent.startsWith('Plate B')).click());
  await page.fill('#pc-move-x', '0.3'); await page.click('[data-move-go]'); await wait();
  r = await stackRows();
  await shot('mw747-3-off');
  ok(r.length === 4 && r.every((x) => x.off === '0.3' && x.cells[3].includes('Off by 0.3 mm') && !x.fasten), 'moved 0.3 mm: four stacks off by 0.3 mm, Fasten waits: ' + JSON.stringify(r[0]));
  await pc(() => document.querySelector('[data-cmd="undo"]').click()); await wait();
  r = await stackRows();
  ok(r.length === 4 && r.every((x) => x.off === '0'), 'Undo: in line again');

  // acceptance 2: fasten one
  await page.click('[data-stack-fasten="0"]');
  await page.locator('[data-fasten-dialog]').waitFor();
  await shot('mw747-4-window');
  await page.click('.pc-dialog button[data-key="ok"]'); await wait();
  r = await stackRows();
  await shot('mw747-5-fastened');
  ok(r.length === 4 && r.filter((x) => x.state === 'fastened').length === 1 && r.filter((x) => x.state === 'open').length === 3, 'one reads as fastened: ' + JSON.stringify(r.map((x) => x.cells[3])));
  ok(r.some((x) => x.state === 'fastened' && /ISO 4032 M8/.test(x.cells[3])), 'the nut behind its washer is named too');
  ok((await page.textContent('[data-stack-count]')) === '4 stacks, 1 fastened.', 'the count line: ' + await page.textContent('[data-stack-count]'));

  // acceptance 4: a mesh-only part
  const box = (x, y, z) => ({ positions: Float64Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x : 0, i & 2 ? y : 0, i & 4 ? z : 0])), indices: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) });
  const fixed = MI.repairMesh(box(40, 30, 5));
  const scan = P.newPart('Scan');
  P.addFeature(scan, 'import', { file: 'scan.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
  const mixed = A.newAssembly('Mixed');
  A.insertPart(mixed, slab('Plate A', 6)); A.insertPart(mixed, scan).place = T(0, 30, 0);
  await openAsm(mixed, 'Mixed');
  if (!(await stacks.count())) { await page.click('.pc-tools [data-cmd="asm-stacks"]'); await stacks.waitFor(); }
  const skipped = await page.$$eval('[data-stack-unchecked] li', (ls) => ls.map((l) => l.textContent));
  await shot('mw747-6-mesh');
  ok(skipped.length === 1 && /^Scan.*a mesh part/.test(skipped[0]) && (await page.locator('[data-stack-empty]').count()) === 1, 'the mesh part is listed as not checked: ' + JSON.stringify(skipped));
  await page.click('[data-stack-close]');
  ok(!(await stacks.count()), 'Close takes the card away');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(300);
  await page.keyboard.type('hole stacks'); await page.waitForTimeout(300);
  const found = await page.$$eval('dialog[open] [role=option], dialog[open] li', (ls) => ls.map((l) => l.textContent.trim().replace(/\s+/g, ' ')).filter((x) => /Find hole stacks/.test(x)));
  ok(found.length >= 1, 'the command search finds it: ' + JSON.stringify(found.slice(0, 2)));
  await page.keyboard.press('Escape');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
