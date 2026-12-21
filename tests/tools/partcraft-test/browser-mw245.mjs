#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw245.mjs: configurations picked when a part is placed, pasted from a spreadsheet and shown on the drawing (MW.245), on the
 * page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, mesh kernel).
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-mw245.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = cliArgs();
const out = process.argv.includes('--out') ? args.out : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/mw245');
const h = await startHarness({ state: args.state, out, exact: false });
const { page, ctx, ok, pc, shot, tool, built } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/') + '/';
(await import(pathToFileURL(DEV).href + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(pathToFileURL(DEV).href + 'assembly.js'), P = await import(pathToFileURL(DEV).href + 'part.js'), S = await import(pathToFileURL(DEV).href + 'sketch.js');

/** A 40 × 30 × 5 plate with a through hole; configurations M6, M8, M10 by hole diameter. */
function plate() {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 30]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 5 });
  const sk2 = S.newSketch(); S.addPoint(sk2, 20, 15);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: sk2 });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 6.6, depth: 5, through: true });
  part.params = { vars: [{ name: 'd', expr: '6.6' }], links: [{ target: `${hole.id}.d`, expr: 'd' }] };
  part.configs = { rows: [{ name: 'M6', values: { d: 6.6 } }, { name: 'M8', values: { d: 9 } }, { name: 'M10', values: { d: 11 } }], active: 'M6' };
  return { part, hole: hole.id };
}
const { part, hole } = plate();
const partFile = path.join(out, 'Plate.partcraft.json');
fs.writeFileSync(partFile, P.toJSON(part));

const wait = (ms = 250) => page.waitForTimeout(ms);
const asmWait = async () => { await pc(() => window.partcraft.asmBuilt()); await wait(350); };
const status = () => h.statusText();
const insts = () => pc(() => window.partcraft.asm.instances.map((i) => ({ id: i.id, name: i.name, part: i.part })));
/** The hole's radius as the built mesh has it: the nearest vertex to the hole's axis, twice. */
const holeD = (id) => pc(([i, fid]) => {
  const pid = window.partcraft.asm.instances.find((x) => x.id === i).part, b = window.partcraft.asmBuilds.get(pid);
  const ax = b.holeAxes.get(fid)[0], p = b.mesh.positions, s = b.mesh.stride || 3;
  let min = Infinity;
  for (let k = 0; k < p.length; k += s) {
    const v = [p[k] - ax.o[0], p[k + 1] - ax.o[1], p[k + 2] - ax.o[2]], t = v[0] * ax.d[0] + v[1] * ax.d[1] + v[2] * ax.d[2];
    min = Math.min(min, Math.hypot(v[0] - t * ax.d[0], v[1] - t * ax.d[1], v[2] - t * ax.d[2]));
  }
  return +(2 * min).toFixed(3);
}, [id, hole]);
const dialog = () => page.waitForSelector('dialog[open] [data-asm-config-list]');
const optionsNow = () => page.$$eval('dialog[open] [data-asm-config-list] option', (n) => n.map((x) => x.textContent));
const pick = async (name) => { await page.selectOption('dialog[open] [data-asm-config-list]', { label: name }); await page.click('dialog[open] button[data-key="place"]'); await asmWait(); };
const unfold = async () => { for (let n = await page.locator('[data-family][aria-expanded="false"]').count(); n > 0; n--) await page.locator('[data-family][aria-expanded="false"]').first().click(); };
const save = async (cmd) => { const [d] = await Promise.all([page.waitForEvent('download'), cmd()]); const f = path.join(out, d.suggestedFilename()); await d.saveAs(f); return f; };

try {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: h.BASE });
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), P.toJSON(part)); await built();

  console.log('\n== 1. place M10, then M6');
  await tool('asm-new'); await dialog();
  ok((await optionsNow()).join() === 'M6,M8,M10', 'starting the assembly asks, the shown configuration first: ' + (await optionsNow()).join());
  await shot('mw245-1-pick');
  await pick('M10');
  let list = await insts();
  const first = list[0].id;
  ok(list.length === 1 && list[0].name === 'Plate (M10)<1>' && await holeD(first) === 11, `placed ${list[0].name}, hole ${await holeD(first)} mm`);
  await page.setInputFiles('input[type="file"][accept*="partcraft"]:not([data-replace-file])', partFile).catch(async () => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), tool('asm-insert-file')]); await fc.setFiles(partFile); });
  await dialog(); await pick('M6');
  list = await insts();
  const second = list[1].id;
  ok(list.length === 2 && list[1].name === 'Plate (M6)<1>' && await holeD(second) === 6.6 && await holeD(first) === 11, `inserted from the file: ${list[1].name} ${await holeD(second)} mm beside ${await holeD(first)} mm`);
  await tool('asm-insert-copy'); await dialog();
  ok((await optionsNow())[0] === 'M6', 'Add copy asks too, the copied placement\'s configuration first');
  await page.click('dialog[open] button[data-key="cancel"]'); await wait();
  ok((await insts()).length === 2, 'Cancel places nothing');
  await page.keyboard.press('Escape'); await pc(() => window.partcraft.view.view('iso')); await wait();
  const bom = await page.textContent('[data-props]');
  ok(/Plate \(M10\)/.test(bom) && /Plate \(M6\)/.test(bom), 'the parts list in the panel has both lines');
  await shot('mw245-2-two-sizes');

  console.log('\n== 2. change the first to M8, with a joint on its hole');
  const saved0 = JSON.parse(await pc(() => JSON.stringify(window.partcraft.asm)));
  const asm = A.readAssembly(saved0);
  const face = { kind: 'face', feature: asm.parts[asm.instances[0].part].part.features[1].id, face: 'end' };
  const joint = A.addJoint(asm, 'rigid', { inst: first, plane: face, axis: { feature: hole, index: 0 } }, { inst: second, plane: face, axis: { feature: hole, index: 0 } });
  await pc((t) => window.partcraft.openText(t, 'Two.partcraft-asm.json'), A.toJSON(asm));
  await pc(() => { const d = document.querySelector('dialog[open] button[data-key="discard"]'); d?.click(); });
  await asmWait(); await unfold();
  await page.click(`[data-inst="${first}"]`, { button: 'right' });
  await page.click('.shell-panel-menu [role="menuitem"]:has-text("Change configuration")'); await dialog(); await pick('M8');
  list = await insts();
  const broken = await pc(() => window.partcraft.asmPlace.problems.filter((p) => p.joint).map((p) => p.message));
  ok(list[0].name === 'Plate (M8)<1>' && await holeD(first) === 9 && !broken.length, `right-click, Change configuration: ${list[0].name}, hole ${await holeD(first)} mm, joint ${joint.name} holds`);
  await unfold(); await page.click(`[data-inst="${second}"]`);
  await page.selectOption(`[data-inst-config="${second}"]`, 'M10'); await asmWait();
  ok(await holeD(second) === 11 && (await insts())[1].name === 'Plate (M10)<1>', 'the Configuration field in the panel changes the other: ' + (await insts())[1].name);
  await tool('undo'); await asmWait();
  ok(await holeD(second) === 6.6, 'Undo puts M6 back');
  await shot('mw245-3-changed');

  console.log('\n== 5. save, reload, open');
  const before = (await insts()).map((i) => i.name).join();
  const text = await pc(async () => JSON.stringify(window.partcraft.asm));
  const file = A.toJSON(A.readAssembly(JSON.parse(text)));
  await h.open();
  await pc(() => document.querySelectorAll('[data-autosave-dialog]').forEach((d) => { d.close?.(); d.remove(); }));
  await pc((t) => window.partcraft.openText(t, 'Two.partcraft-asm.json'), file); await asmWait();
  ok((await insts()).map((i) => i.name).join() === before && await holeD(first) === 9 && await holeD(second) === 6.6 && JSON.parse(file).version === 13, `opened again: ${before}, 9 and 6.6 mm, file version 13`);

  console.log('\n== 3. paste rows');
  await h.open();
  await pc(() => document.querySelectorAll('[data-autosave-dialog]').forEach((d) => { d.close?.(); d.remove(); }));
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), P.toJSON(part)); await built();
  await page.click('[data-tab="params"]');
  const names = () => page.$$eval('[data-configs] [data-config-name]', (n) => n.map((x) => x.value).join());
  const clip = (t) => pc((x) => navigator.clipboard.writeText(x), t);
  await clip('name\tdia\nM12\t13.5\n');
  await page.focus('[data-config-table]'); await page.keyboard.press('Control+v'); await wait(500);
  ok(/dia/.test(await status()) && await names() === 'M6,M8,M10', 'a wrong column is refused by name: ' + await status());
  await clip('name\td\nM4\t4.5\nM5\t5.5\nM12\t13.5\nM16\t17.5\n');
  await page.focus('[data-config-table]'); await page.keyboard.press('Control+v'); await wait(700); await built();
  ok(await names() === 'M6,M8,M10,M4,M5,M12,M16', 'Ctrl+V on the list adds four rows: ' + await names());
  await tool('undo'); await built(); await wait(400);
  ok(await names() === 'M6,M8,M10', 'one undo takes all four away');
  await clip('name\td\nM4\t4.5\nM8\t8.4\n');
  await page.click('[data-config-paste]'); await page.waitForSelector('dialog[open] button[data-key="update"]');
  ok(/M8/.test(await page.textContent('dialog[open]')), 'the Paste button asks before updating M8');
  await page.click('dialog[open] button[data-key="update"]'); await wait(700); await built();
  const rowsNow = await pc(() => window.partcraft.part.configs.rows.map((r) => r.name + ':' + r.values.d).join());
  ok(rowsNow === 'M6:6.6,M8:8.4,M10:11,M4:4.5', 'updated and added: ' + rowsNow);
  await shot('mw245-4-pasted');
  await tool('undo'); await built(); await wait(400);

  console.log('\n== 4. the table on a drawing');
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(150); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const words = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
  await tool('drawing'); await settled();
  await page.click('[data-annot-menu] > summary'); await page.click('[data-annot-menu] [data-cmd="dr-table"]'); await wait();
  const p0 = await toScreen(60, 180); await page.mouse.click(p0[0], p0[1]);
  await page.selectOption('dialog[open] [data-table-kind]', 'configs');
  ok(await page.isChecked('dialog[open] [data-table-param="d"]'), 'the New table dialog offers the configurations, with d ticked');
  await page.click('dialog[open] button[data-key="make"]'); await wait(300); await settled();
  let w = await words();
  ok(['Configuration', '» M6', 'M8', 'M10', '6.6', '9', '11'].every((x) => w.includes(x)), 'three rows, the shown one marked');
  const item = () => pc(() => { const q = window.partcraft.drawing.sheet.items.find((x) => x.kind === 'table'); return { id: q.id, box: q.box, marked: q.marked }; });
  ok((await item()).marked === 1, 'the heavy frame is on the first row');
  await shot('mw245-5-table');
  await pc(() => window.partcraft.leaveDrawing()); await wait();
  await page.click('[data-tab="params"]');
  await clip('name\td\nM8\t8.4\n');
  await page.click('[data-config-paste]'); await page.click('dialog[open] button[data-key="update"]'); await wait(500); await built();
  await page.click('[data-config-apply="M10"]'); await wait(500); await built();
  await tool('drawing'); await settled();
  w = await words();
  ok(w.includes('8.4') && w.includes('» M10') && w.includes('M6') && !w.includes('» M6'), 'M8\'s value changed and M10 applied: the table follows');
  const pdf = await save(() => tool('dr-pdf'));
  const pdfText = spawnSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' }).stdout || '';
  if (pdfText) ok(/Configuration\s+d/.test(pdfText) && /» M10\s+11/.test(pdfText) && /M8\s+8\.4/.test(pdfText), 'the PDF shows the table');
  else {   // no pdftotext on the workstation: read the page's content streams for the table's words
    const raw = fs.readFileSync(pdf); let all = ''; let at = 0;
    for (;;) { const a = raw.indexOf('stream\n', at); if (a < 0) break; const z = raw.indexOf('\nendstream', a); const body = raw.subarray(a + 7, z); try { all += zlib.inflateSync(body).toString('latin1') + '\n'; } catch { all += body.toString('latin1') + '\n'; } at = z + 10; }
    ok(/Configuration/.test(all) && /M10/.test(all) && /M8/.test(all) && /8\.4/.test(all), 'the PDF carries the table words (no pdftotext on the workstation: read from the content streams)');
  }
  await shot('mw245-6-follows');

  console.log('\n== 5b. the part saved and opened again keeps the table');
  const savedPart = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(() => window.partcraft.leaveDrawing());
  await h.open();
  await pc(() => document.querySelectorAll('[data-autosave-dialog]').forEach((d) => { d.close?.(); d.remove(); }));
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), savedPart); await built();
  await tool('drawing'); await settled();
  w = await words();
  ok(w.includes('8.4') && w.includes('» M10'), 'reopened: the same table');

  const bad = h.problems.filter((p) => !/status of 429/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
