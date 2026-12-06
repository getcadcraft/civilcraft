#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-walls.mjs — 0.13 MW.36 on the page: the wall-thickness line of the print check (older check: browser-print3d.mjs). Same setup as that file (the mesh kernel): Export › Check for 3D printing on the flange
 * (ready, size, volume = the part's), a bed set in Settings › PartCraft that is too small (warning) and cleared again,
 * Download 3MF from the dialog (read back by trimesh in tools/modelcraft-test/venv when it is there: watertight, the
 * part's volume), and the same dialog in an assembly of two copies. Screenshot of the dialog. No console errors.
 *   node tools/partcraft-test/browser-print3d.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PY = path.join(HERE, '../modelcraft-test/venv/bin/python');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, F } = h;
const TMP = path.join(out, 'print3d');
fs.mkdirSync(TMP, { recursive: true });
const openCheck = async () => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('dialog.pc-dialog [data-print-ok]', { timeout: 120000 });
  return page.evaluate(() => { const d = document.querySelector('dialog.pc-dialog'); return { ok: d.querySelector('[data-print-ok]').dataset.printOk, text: d.textContent, warnings: [...d.querySelectorAll('[data-print-warnings] li')].map((l) => l.textContent) }; });
};
const close = () => page.click('dialog.pc-dialog button[data-key="cancel"]');
const readBack = (f) => { try { return JSON.parse(execFileSync(PY, [path.join(HERE, '../modelcraft-test/print_check.py'), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (err) { return { error: String(err.stderr || err.message).slice(-300) }; } };

try {
  let d;
  // ---- 0.13 MW.36: wall thickness beside the check
  console.log('\n== Wall thickness in the print check (0.13 MW.36)');
  const mkRib = (t) => pc(async (t) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const p = P.newPart('Rib');
    const a = S.newSketch(); S.addRect(a, [0, 0], [40, 10]);
    const fa = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(p, 'extrude', { sketch: fa.id, op: 'add', end: 'blind', depth: 40 });
    const b = S.newSketch(); S.addRect(b, [20 - t / 2, 10], [20 + t / 2, 20]);
    const fb = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(p, 'extrude', { sketch: fb.id, op: 'add', end: 'blind', depth: 40 });
    return JSON.stringify(p);
  }, t);
  const wallInfo = () => page.evaluate(() => { const d = document.querySelector('dialog.pc-dialog'), r = d.querySelector('[data-walls-result]'); return r ? { n: r.dataset.wallsResult, thinnest: r.dataset.wallsThinnest, text: r.textContent, list: [...d.querySelectorAll('[data-walls-list] li')].map((l) => l.textContent), min: d.querySelector('[data-walls-min]').value, all: d.textContent } : null; });
  const painted = () => page.evaluate(() => { const m = window.partcraft.view?.mesh; const c = m && m.geometry.getAttribute('color'); if (!c || !m.material.vertexColors) return { red: 0, orange: 0, other: 0 }; let red = 0, orange = 0, other = 0; for (let i = 0; i < c.count; i += 3) { const r = c.getX(i), g = c.getY(i), b = c.getZ(i); if (r > g * 1.8 && r > b * 1.8 && g < 0.3) red++; else if (r > g && g > b * 1.2 && r > 0.5) orange++; else other++; } return { red, orange, other }; });
  const setMin = async (v) => { await page.fill('dialog.pc-dialog [data-walls-min]', String(v)); await page.dispatchEvent('dialog.pc-dialog [data-walls-min]', 'change'); await page.waitForTimeout(800); };
  await pc((t) => window.partcraft.openText(t, 'Rib.partcraft.json'), await mkRib(0.5)); await built();
  d = await openCheck(); await page.waitForSelector('dialog.pc-dialog [data-walls-result]', { timeout: 60000 });
  let w = await wallInfo();
  ok(w && Number(w.n) >= 1 && Math.abs(Number(w.thinnest) - 0.5) < 1e-3 && /0\.5 mm/.test(w.text), '1: rib 0.5, limit 0.8 → thin place(s), thinnest 0.5 mm: ' + (w && w.text));
  ok(w && w.list.length >= 1 && /made by/.test(w.list[0]), '1: the list names the feature: ' + (w && w.list[0]));
  let pt = await painted();
  ok(pt.red >= 2, '1: red triangles on the part: ' + JSON.stringify(pt));
  await page.screenshot({ path: path.join(TMP, '03-rib-thin.png') });
  const before = await page.evaluate(() => { const v = window.partcraft.view; return [v.controls.target.x, v.controls.target.y, v.controls.target.z, v.camera.zoom]; });
  await page.click('dialog.pc-dialog [data-walls-show]');
  const after = await page.evaluate(() => { const v = window.partcraft.view; return [v.controls.target.x, v.controls.target.y, v.controls.target.z, v.camera.zoom]; });
  ok(JSON.stringify(before) !== JSON.stringify(after), '1: Show moves the view: target ' + before.slice(0, 3).map((x) => +x.toFixed(1)) + ' → ' + after.slice(0, 3).map((x) => +x.toFixed(1)));
  await setMin(0.4); w = await wallInfo(); pt = await painted();
  ok(w && w.n === '0' && /thinnest is 0\.5 mm/.test(w.text) && pt.red === 0, '2: limit 0.4 → nothing thin, thinnest 0.5: ' + (w && w.text));
  await close(); pt = await painted();
  ok(pt.red === 0 && pt.orange === 0, '5: dialog closed → the colours are gone: ' + JSON.stringify(pt));
  d = await openCheck(); await page.waitForSelector('dialog.pc-dialog [data-walls-result]');
  w = await wallInfo(); ok(w.min === '0.4', '5: reopened → the limit typed is remembered: ' + w.min);
  // 4: a warning only, the files are still written
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('dialog.pc-dialog button[data-key="stl"]')]);
  ok(dl2.suggestedFilename() === 'Rib.stl', '4: STL still written with the thin rib there (' + dl2.suggestedFilename() + ')');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); s.wallMin = 0.8; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  // 2b: rib 1.0, limit 0.8: orange
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'partcraft.settings', newValue: localStorage.getItem('partcraft.settings') })));
  await pc((t) => window.partcraft.openText(t, 'Rib.partcraft.json'), await mkRib(1.0)); await built();
  d = await openCheck(); await page.waitForSelector('dialog.pc-dialog [data-walls-result]'); w = await wallInfo(); pt = await painted();
  ok(w.n === '0' && pt.orange >= 2 && pt.red === 0, '2: rib 1.0, limit 0.8 → not thin, orange under 1.2: ' + JSON.stringify(pt) + ' · ' + w.text);
  await close();
  // 3: the block alone
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'); const p = P.newPart('Block'); const a = S.newSketch(); S.addRect(a, [0, 0], [40, 10]); const fa = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); P.addFeature(p, 'extrude', { sketch: fa.id, op: 'add', end: 'blind', depth: 40 }); return JSON.stringify(p); })); await built();
  d = await openCheck(); await page.waitForSelector('dialog.pc-dialog [data-walls-result]'); w = await wallInfo();
  ok(w.n === '0' && Math.abs(Number(w.thinnest) - 10) < 1e-3, '3: the block alone → nothing thin, thinnest 10 mm: ' + w.text);
  await close();
  // 6: a gear with 100 teeth, timed
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const p = P.newPart('Gear'); P.addFeature(p, 'gear', { kind: 'spur', module: 2, teeth: 100, pressure: 20, width: 10, bore: 8 }); window.partcraft.openText(JSON.stringify(p), 'Gear.partcraft.json'); });
  await built();
  const t0 = Date.now(); d = await openCheck(); await page.waitForSelector('dialog.pc-dialog [data-walls-result]', { timeout: 60000 }); w = await wallInfo(); const dt = Date.now() - t0;
  ok(dt < 15000 && !!w, `6: 100-tooth gear: result in ${dt} ms: ` + (w && w.text) + (/faces were measured/.test(w.all) ? ' (sampled, says how many)' : ''));
  await page.screenshot({ path: path.join(TMP, '04-gear.png') });
  await close();
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
