#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-fit.mjs — 0.13 MW.68 on the page (the lab): Export › Check for 3D printing › Fit test piece. A plate 80 × 60 × 30 with two 4.3 mm
 * holes, one 8 mm hole and a boss: the list (Hole 4.3 (2), Hole 8, the boss), Download 3MF (read back: three closed pieces, named, a few mm high), the
 * print window says Fit: not tested, the next open asks Did it fit? (Too tight, Hole 4.3 → shown), the hole changed to 4.5 → back to not tested naming
 * the hole, answer Fits, save and reopen: kept; a face picked in the view becomes a place; a part with nothing that fits anything: the list says so.
 *   node tools/partcraft-test/browser-print-fit.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const TMP = path.join(out, 'print-fit');
fs.mkdirSync(TMP, { recursive: true });
const openPrint = async () => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog', { timeout: 120000 });
};
const dlg = () => page.evaluate(() => { const d = document.querySelector('dialog.pc-dialog'); return d ? { text: d.textContent, ask: d.querySelector('[data-fit-ask]')?.dataset.fitAsk || null, fit: d.querySelector('[data-print-fit]')?.textContent || null, fitState: d.querySelector('[data-print-fit]')?.dataset.printFit || null, buttons: [...d.querySelectorAll('button[data-key]')].map((b) => b.dataset.key) } : null; });
const click = (k) => page.click(`dialog.pc-dialog button[data-key="${k}"]`);
const gone = () => page.waitForSelector('dialog.pc-dialog', { state: 'detached', timeout: 20000 }).catch(() => {});
const mkPlate = () => pc(async () => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const p = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [0, 0], [80, 60]);
  const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 30 });
  const top = { kind: 'fixed', o: [0, 0, 30], n: [0, 0, 1] };
  const hs = S.newSketch(); S.addPoint(hs, 10, 10); S.addPoint(hs, 70, 10);
  const hf = P.addFeature(p, 'sketch', { plane: top, sketch: hs });
  P.addFeature(p, 'hole', { sketch: hf.id, kind: 'simple', d: 4.3, depth: 10, through: true, name: 'M4 holes' });
  const hs2 = S.newSketch(); S.addPoint(hs2, 40, 45);
  const hf2 = P.addFeature(p, 'sketch', { plane: top, sketch: hs2 });
  P.addFeature(p, 'hole', { sketch: hf2.id, kind: 'simple', d: 8, depth: 10, through: true });
  const bs = S.newSketch(); S.addCircle(bs, [40, 20], 5);
  const bf = P.addFeature(p, 'sketch', { plane: top, sketch: bs });
  P.addFeature(p, 'extrude', { sketch: bf.id, op: 'add', end: 'blind', depth: 6, name: 'Boss' });
  return P.toJSON ? (typeof P.toJSON(p) === 'string' ? P.toJSON(p) : JSON.stringify(P.toJSON(p))) : JSON.stringify(p);
});
const unzip = (f, member) => execFileSync('unzip', ['-p', f, member], { encoding: 'utf8', maxBuffer: 1 << 26 });

try {
  console.log('\n== Fit test piece (0.13 MW.68)');
  await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), await mkPlate()); await built();
  const vol = await pc(() => window.partcraft.regen.stats.volume);
  ok(vol > 140000 && vol < 145000, '0: the plate builds, volume ' + Math.round(vol));
  // 1: the list
  await openPrint();
  let d = await dlg();
  ok(d.buttons.includes('fit') && /Fit: not tested/.test(d.fit || ''), '3a: the print window has a Fit test piece button and says: ' + d.fit);
  await page.screenshot({ path: path.join(TMP, '01-print.png') });
  await click('fit');
  await page.waitForSelector('dialog.pc-dialog [data-fit-dialog] [data-fit-place]', { timeout: 60000 });
  const list = await page.evaluate(() => [...document.querySelectorAll('dialog.pc-dialog [data-fit-places] li')].map((l) => l.textContent));
  ok(list.length === 3 && /Hole 4\.3 \(2\)/.test(list[0]) && list.some((x) => /Hole 8/.test(x)) && list.some((x) => /Boss/.test(x)), '1: the list: ' + list.join(' | '));
  const ratio = await page.evaluate(() => document.querySelector('dialog.pc-dialog [data-fit-ratio]').textContent);
  ok(/The test is [\d.,]+ % of the part \(3 pieces\)/.test(ratio), '2: the window says: ' + ratio);
  await page.screenshot({ path: path.join(TMP, '02-fit-list.png') });
  const [dl] = await Promise.all([page.waitForEvent('download'), click('3mf')]);
  const f3 = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f3);
  const model = unzip(f3, '3D/3dmodel.model');
  const names = [...model.matchAll(/<object [^>]*name="([^"]+)"/g)].map((m) => m[1]);
  ok(names.length === 3 && names[0] === '1 Hole 4.3 (2)', '2: the 3MF has three named objects: ' + names.join(', '));
  const PY = path.join(path.dirname(new URL(import.meta.url).pathname), '../modelcraft-test/venv/bin/python');
  let info = null;
  if (fs.existsSync(PY)) { try { info = JSON.parse(execFileSync(PY, [path.join(path.dirname(new URL(import.meta.url).pathname), '../modelcraft-test/print_check.py'), f3], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e) { info = { error: String(e.stderr || e.message).slice(-200) }; } }
  // read the objects back here: closed (each edge in two triangles), height
  const objs = model.split('<object ').slice(1).map((o) => {
    const v = [...o.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((m) => m.slice(1).map(Number));
    const tr = [...o.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map((m) => m.slice(1).map(Number));
    const e = new Map(); for (const t of tr) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; e.set(key, (e.get(key) || 0) + 1); }
    const zs = v.map((p) => p[2]);
    return { closed: [...e.values()].every((c) => c === 2), h: Math.max(...zs) - Math.min(...zs), tris: tr.length };
  });
  ok(objs.length === 3 && objs.every((o) => o.closed), '2: three closed pieces (every edge in two triangles): ' + objs.map((o) => o.tris + ' tris').join(', '));
  ok(objs.every((o) => o.h > 1 && o.h < 12), '2: each a few mm high: ' + objs.map((o) => o.h.toFixed(2)).join(', ') + ' mm' + (info ? ' · trimesh: ' + JSON.stringify(info).slice(0, 160) : ''));
  await gone();
  // 3: the part now says not tested; the next open asks
  await openPrint();
  d = await dlg();
  ok(d.ask === 'new' && /Did it fit\?/.test(d.text) && d.buttons.includes('tight') && d.buttons.includes('notyet'), '3b: the next open asks Did it fit? (buttons ' + d.buttons.join(', ') + ')');
  await page.screenshot({ path: path.join(TMP, '03-ask.png') });
  await page.selectOption('dialog.pc-dialog [data-fit-which]', { label: 'Hole 4.3 (2)' });
  await click('tight');
  await page.waitForSelector('dialog.pc-dialog [data-print-fit]', { timeout: 60000 });
  d = await dlg();
  ok(/Fit: too tight at Hole 4\.3 \(2\)/.test(d.fit), '3c: the part shows: ' + d.fit);
  await page.screenshot({ path: path.join(TMP, '04-tight.png') });
  await click('cancel'); await gone();
  // 4: change the hole to 4.5
  await pc(() => { const w = window.partcraft, f = w.part.features.find((x) => x.type === 'hole' && x.d === 4.3); w.commit('hole 4.5', () => { f.d = 4.5; }); }); await built();
  await openPrint();
  d = await dlg();
  ok(d.ask === 'changed' && /M4 holes/.test(d.text), '4: the hole changed: the question names it: ' + d.text.replace(/\s+/g, ' ').slice(0, 160));
  await click('notyet');
  await page.waitForSelector('dialog.pc-dialog [data-print-fit]', { timeout: 60000 });
  d = await dlg();
  ok(/Fit: not tested \(M4 holes changed since the test piece\)/.test(d.fit), '4: the print window: ' + d.fit);
  await click('cancel'); await gone();
  await openPrint();
  d = await dlg();
  ok(d.ask === 'changed', '4: still asked after Not tried yet');
  await click('fits');
  await page.waitForSelector('dialog.pc-dialog [data-print-fit]', { timeout: 60000 });
  d = await dlg();
  ok(/Fit: fits/.test(d.fit), '4: answered Fits: ' + d.fit);
  await click('cancel'); await gone();
  // save and reopen
  const text = await pc(() => { const w = window.partcraft, j = w.P.toJSON(w.part); return typeof j === 'string' ? j : JSON.stringify(j); });
  ok(/"fit"/.test(text), '4: the saved file carries the note');
  await pc((t) => window.partcraft.openText(t, 'Plate2.partcraft.json'), text); await built();
  const note = await pc(() => window.partcraft.part.studies?.fit);
  ok(note && note.state === 'fits' && Object.keys(note.tested).length === 3, '4: reopened: Fit kept: ' + JSON.stringify(note).slice(0, 120));
  await openPrint(); d = await dlg();
  ok(d.ask === null && /Fit: fits/.test(d.fit), '4: reopened print window: ' + d.fit);
  // 5: a picked face
  await click('cancel'); await gone();
  await pc(() => window.partcraft.sel && 0); await page.waitForTimeout(300);
  const propFit = await page.evaluate(() => { const e = document.querySelector('[data-part-fit]'); return e ? e.textContent : null; });
  ok(propFit === 'fits', "4: the part's properties show Fit: " + propFit);
  const pos = await pc(() => { const v = window.partcraft.view, c = v.camera, V3 = c.position.constructor; const r = v.renderer.domElement.getBoundingClientRect(); const p = new V3(15, 55, 30).project(c); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; });
  await page.mouse.click(pos[0], pos[1]);
  await page.waitForTimeout(500);
  const picked = await pc(() => window.partcraft.pick && { kind: window.partcraft.pick.kind, flat: window.partcraft.pick.flat });
  await openPrint(); d = await dlg();
  if (d.ask) { await click('notyet'); await page.waitForSelector('dialog.pc-dialog [data-print-fit]'); }
  await click('fit');
  await page.waitForSelector('dialog.pc-dialog [data-fit-dialog] [data-fit-place]', { timeout: 60000 });
  const list2 = await page.evaluate(() => [...document.querySelectorAll('dialog.pc-dialog [data-fit-places] li')].map((l) => l.textContent));
  ok(picked && picked.kind === 'face' && list2.length === 4 && /Picked face/.test(list2[3]), '5: a face picked in the view (' + JSON.stringify(picked) + ') adds a piece: ' + list2.join(' | '));
  await page.screenshot({ path: path.join(TMP, '05-picked.png') });
  await click('cancel'); await gone();
  // 6: nothing that fits anything
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'); const p = P.newPart('Block'), sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]); const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 10 }); window.partcraft.openText(JSON.stringify(p), 'Block.partcraft.json'); });
  await built();
  await openPrint(); d = await dlg();
  await click('fit');
  await page.waitForSelector('dialog.pc-dialog [data-fit-empty]', { timeout: 60000 });
  let downloaded = false; page.once('download', () => { downloaded = true; });
  d = await dlg();
  ok(/Nothing in this part needs a fit test/.test(d.text) && d.buttons.join() === 'cancel', '6: the list is empty and says so: ' + d.text.replace(/\s+/g, ' ').slice(0, 90));
  await page.screenshot({ path: path.join(TMP, '06-empty.png') });
  await click('cancel'); await gone(); await page.waitForTimeout(300);
  ok(!downloaded && !(await pc(() => window.partcraft.part.studies?.fit)), '6: nothing downloaded, no note made');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
