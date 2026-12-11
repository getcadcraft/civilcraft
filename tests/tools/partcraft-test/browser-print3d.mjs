#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print3d.mjs — 0.5 SG.4 (#531) on the page (the mesh kernel): Export › Check for 3D printing on the flange
 * (ready, size, volume = the part's), a bed set in Settings › PartCraft that is too small (warning) and cleared again,
 * Download 3MF from the dialog (read back by trimesh in tools/modelcraft-test/venv when it is there: watertight, the
 * part's volume), and the same dialog in an assembly of two copies. 0.14 MW.239: the layer-by-layer findings, Show,
 * Keep with the part, a 0.1 mm layer height and the STL. Screenshot of the dialog. No console errors.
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
  console.log('\n== Check for 3D printing (0.5 SG.4)');
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  const vol = await pc(() => window.partcraft.regen?.stats?.volume ?? null);
  let d = await openCheck();
  ok(d.ok === '1' && /Ready to print/.test(d.text) && /What prints: the part/.test(d.text) && /mm \(X × Y × Z on the bed\)/.test(d.text), 'the flange is ready to print, with its size on the bed');
  ok(/Bed size: not set/.test(d.text), 'no bed set yet: the dialog says where to set it');
  await page.screenshot({ path: path.join(TMP, '01-flange-ready.png') });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.pc-dialog button[data-key="3mf"]')]);
  const f = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f);
  ok(path.basename(f) === 'Flange.3mf', 'Download 3MF gives Flange.3mf');
  if (fs.existsSync(PY)) {
    const b = readBack(f);
    ok(!b.error && b.watertight && b.unit === 'millimeter' && (vol == null || Math.abs(b.volume - vol) <= 1e-6 * vol + 1e-6), 'trimesh reads it back watertight' + (vol != null ? ', the part\'s volume' : '') + ' — ' + JSON.stringify(b.error || b.volume));
  }
  // a bed too small for it, then cleared
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); s.bed = [20, 20, 20]; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'partcraft.settings', newValue: localStorage.getItem('partcraft.settings') })));
  d = await openCheck();
  ok(d.warnings.some((w) => /larger than your printer's bed \(20 × 20 × 20 mm\)/.test(w)), 'a 20 mm bed: larger than your printer\'s bed');
  await close();
  // the Settings fields set it too
  await page.click('[data-app-settings-open], .app-bar [data-settings]').catch(() => {});
  const viaUi = await page.evaluate(() => {
    const dlg = document.querySelector('[data-app-settings]');
    if (!dlg) return null;
    const x = dlg.querySelector('input[name="pcBedX"]'), y = dlg.querySelector('input[name="pcBedY"]'), z = dlg.querySelector('input[name="pcBedZ"]');
    if (!x || !y || !z) return null;
    for (const [i, v] of [[x, '500'], [y, '500'], [z, '500']]) { i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }
    return JSON.parse(localStorage.getItem('partcraft.settings') || '{}').bed;
  });
  ok(JSON.stringify(viaUi) === '[500,500,500]', 'Settings › PartCraft › 3D printer stores the bed: ' + JSON.stringify(viaUi));
  await page.keyboard.press('Escape').catch(() => {});
  d = await openCheck();
  ok(!d.warnings.some((w) => /bed/.test(w)) && !/Bed size: not set/.test(d.text), 'it fits a 500 mm bed');
  await close();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); delete s.bed; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  // ---- 0.14 MW.239: checked layer by layer (the brief's steps)
  console.log('\n== Checked layer by layer (0.14 MW.239)');
  // a side profile pulled 10 mm (front plane: across, up), or turned about the upright axis
  const mk = (name, pts, how) => pc(async ({ name, pts, how }) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const p = P.newPart(name), sk = S.newSketch();
    const first = S.addLine(sk, pts[0], pts[1]);
    let last = first;
    for (let i = 2; i < pts.length; i++) last = S.addLine(sk, last.p2, pts[i]);
    S.addLine(sk, last.p2, first.p1);
    const axis = how === 'turn' ? S.addLine(sk, [0, 0], [0, 40], { construction: true }).id : null;
    const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: how === 'flat' ? 'top' : 'front' }, sketch: sk });
    if (how === 'turn') P.addFeature(p, 'revolve', { sketch: f.id, axis, op: 'add', angle: 360 });
    else P.addFeature(p, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: how === 'flat' ? 3 : 10 });
    return JSON.stringify(p);
  }, { name, pts, how });
  const load = async (name, pts, how = 'pull') => { await pc((t) => window.partcraft.openText(t, 'L.partcraft.json'), await mk(name, pts, how)); await built(); };
  const layers = () => page.evaluate(() => { const d = document.querySelector('dialog.pc-dialog'); return { text: d.querySelector('[data-print-layers]').textContent, list: [...d.querySelectorAll('[data-layer-finding]')].map((l) => ({ kind: l.dataset.layerFinding, z: Number(l.dataset.layerZ), text: l.textContent })), count: Number(d.querySelector('[data-layers-count]')?.dataset.layersCount), weakest: d.querySelector('[data-layers-weakest]')?.textContent || null }; });
  const painted = () => page.evaluate(() => { const m = window.partcraft.view.mesh, c = m.geometry.getAttribute('color'); if (!c || !m.material.vertexColors) return 0; let n = 0; for (let i = 0; i < c.count; i += 3) if (c.getX(i) > c.getY(i) * 2 && c.getX(i) > c.getZ(i) * 2) n++; return n; });
  const setLimit = async (k, v) => { await page.fill(`dialog.pc-dialog [data-layer-limit="${k}"]`, String(v)); await page.dispatchEvent(`dialog.pc-dialog [data-layer-limit="${k}"]`, 'change'); await page.waitForTimeout(500); };
  const dlStl = async () => { const [g] = await Promise.all([page.waitForEvent('download'), page.click('dialog.pc-dialog button[data-key="stl"]')]); const p = path.join(TMP, g.suggestedFilename()); await g.saveAs(p); return fs.statSync(p).size; };
  await page.evaluate(() => localStorage.removeItem('partcraft.printLayers'));
  // 1: the hanging block
  await load('Hanging', [[0, 0], [40, 0], [40, 3], [5, 3], [5, 20], [25, 20], [25, 10], [35, 10], [35, 25], [0, 25]]);
  d = await openCheck();
  let l = await layers();
  const air = l.list.find((x) => x.kind === 'island');
  ok(air && /Starts in mid-air at 10\.0 mm/.test(air.text), '1: ' + (air ? air.text : JSON.stringify(l.list)));
  await page.click('dialog.pc-dialog [data-layer-show="island"]');
  await page.waitForTimeout(500);
  ok(await painted() === 2, '1: Show paints the underside of the block (2 triangles): ' + await painted());
  await page.screenshot({ path: path.join(TMP, '03-mid-air.png') });
  // keep with the part: saved, read back, a newer file version
  await page.check('dialog.pc-dialog [data-layer-keep]');
  await close();
  const kept = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const text = P.toJSON(window.partcraft.part), j = JSON.parse(text); return { v: j.version, max: P.VERSION, items: j.printFindings?.items.map((i) => i.kind + '@' + i.z), back: P.fromJSON ? !!P.fromJSON(text).printFindings : null, text }; });
  ok(kept.v === 33 && kept.items?.includes('island@10'), 'Keep with the part: in the file (version ' + kept.v + '): ' + kept.items);
  await pc((t) => window.partcraft.openText(t, 'Kept.partcraft.json'), kept.text); await built();
  d = await openCheck();
  ok(await page.isChecked('dialog.pc-dialog [data-layer-keep]'), 'the file opens again with Keep ticked');
  await page.uncheck('dialog.pc-dialog [data-layer-keep]');
  await close();
  ok(await pc(() => !window.partcraft.part.printFindings), 'unticked: the findings leave the part');
  // 2: a bar standing, then lying
  await load('Bar', [[0, 0], [10, 0], [10, 120], [0, 120]]);
  d = await openCheck(); l = await layers();
  ok(l.list.some((x) => x.kind === 'tip' && /May tip over/.test(x.text)), '2: standing bar: ' + JSON.stringify(l.list.map((x) => x.text)));
  await close();
  await load('Lying', [[0, 0], [120, 0], [120, 10], [0, 10]]);
  d = await openCheck(); l = await layers();
  ok(!l.list.some((x) => x.kind === 'tip'), '2: lying bar does not tip: ' + JSON.stringify(l.list.map((x) => x.kind)));
  await close();
  // 3: a flat strip with square corners, then rounded
  await load('Strip', [[0, 0], [150, 0], [150, 20], [0, 20]], 'flat');
  d = await openCheck(); l = await layers();
  let lift = l.list.find((x) => x.kind === 'lift');
  ok(lift && /First layer may lift/.test(lift.text) && /4 sharp corners/.test(lift.text), '3: square strip: ' + (lift && lift.text));
  await close();
  const rounded = [];
  for (const [cx, cy, a0] of [[145, 5, -90], [145, 15, 0], [5, 15, 90], [5, 5, 180]]) for (let i = 0; i <= 8; i++) { const a = (a0 + 90 * i / 8) * Math.PI / 180; rounded.push([cx + 5 * Math.cos(a), cy + 5 * Math.sin(a)]); }
  await load('Round', rounded, 'flat');
  d = await openCheck(); l = await layers();
  lift = l.list.find((x) => x.kind === 'lift');
  ok(lift && !/sharp corner/.test(lift.text), '3: rounded strip: ' + (lift && lift.text));
  await close();
  // 4 and 5: the hourglass, then 0.1 mm layers, then the STL
  await load('Hourglass', [[0, 0], [12, 0], [3, 20], [12, 40], [0, 40]], 'turn');
  d = await openCheck(); l = await layers();
  const weak = l.list.find((x) => x.kind === 'weak');
  ok(weak && Math.abs(weak.z - 20) < 0.25 && /mm²/.test(weak.text), '4: weakest at the waist: ' + (weak && weak.text));
  await page.click('dialog.pc-dialog [data-layer-show="weak"]'); await page.waitForTimeout(500);
  ok(await painted() > 0, '4: Show paints the faces at the waist: ' + await painted());
  await page.screenshot({ path: path.join(TMP, '04-waist.png') });
  const n02 = l.count;
  await setLimit('height', 0.1);
  l = await layers();
  const weak1 = l.list.find((x) => x.kind === 'weak');
  ok(l.count === 2 * n02 && weak1 && Math.abs(weak1.z * 10 - Math.round(weak1.z * 10)) < 1e-6 && weak1.z !== weak.z, '5: 0.1 mm layers, heights follow: ' + n02 + ' → ' + l.count + ' layers, ' + weak.z + ' → ' + (weak1 && weak1.z));
  const size = await dlStl();
  ok(size > 1000, '5: the STL still downloads: ' + size + ' bytes');
  await page.evaluate(() => localStorage.removeItem('partcraft.printLayers'));
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  // an assembly of two copies
  await h.tool('asm-new');
  await pc(() => window.partcraft.asmBuilt());
  await h.tool('asm-insert-copy');
  await pc(() => window.partcraft.asmBuilt());
  d = await openCheck();
  ok(/What prints: the whole assembly/.test(d.text) && /Volume:/.test(d.text), 'in an assembly: the whole assembly is checked — ' + (d.ok === '1' ? 'ready' : 'not ready') + (d.warnings.length ? ' (' + d.warnings.join(' | ') + ')' : ''));
  await page.screenshot({ path: path.join(TMP, '02-assembly.png') });
  await close();

  // 0.14 MW.239: the assembly path: judged as one, no Keep, Show turns the view
  d = await openCheck();
  const al = await page.evaluate(() => { const e = document.querySelector('dialog.pc-dialog'); return { count: Number(e.querySelector('[data-layers-count]')?.dataset.layersCount || 0), text: e.querySelector('[data-print-layers]')?.textContent || '', keep: !!e.querySelector('[data-layer-keep]'), show: !!e.querySelector('[data-layer-show]') }; });
  ok(al.count > 0 && !al.keep, 'assembly: checked layer by layer (' + al.count + ' layers), no Keep: ' + al.text.slice(-220));
  if (al.show) await page.click('dialog.pc-dialog [data-layer-show]');
  await page.screenshot({ path: path.join(TMP, '05-assembly-layers.png') });
  await close();

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
