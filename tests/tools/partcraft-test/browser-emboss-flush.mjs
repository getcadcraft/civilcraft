#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-emboss-flush.mjs — 0.14 MW.414 on the page: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * A plate 80 x 40 x 5 with a CADCRAFT text sketch: a real click on the top face, Features > More > Emboss, Mode Flush, depth 0.6, color red;
 * the top stays level and the inlay is red 0.6 deep; the words change to LAB 2 (pocket and fill rebuild); 3MF export read back with the app's
 * own 3MF reader (two pieces, volumes add up to 16000 mm3); STL export says the fill was left out; Raised and Cut still give the old numbers;
 * Undo, save and open keep Flush and the color.
 *   node tools/partcraft-test/browser-emboss-flush.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw414/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.message));
const more = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${cmd}"]`); await settle(); };
const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'f.partcraft.json'), json); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const select = async (idx, v) => { await page.locator('[data-props] select').nth(idx).selectOption(v); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const clickAt = async (w) => { const [x, y] = await toPage(w); await page.mouse.move(x, y); await page.waitForTimeout(150); await page.mouse.click(x, y); await page.waitForTimeout(300); };
const download = async (kind) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate((k) => document.querySelector(`[data-cmd="export-${k}"]`).click(), kind)]); return fs.readFileSync(await dl.path()); };

const mk = await pc(async () => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), TF = await import('/assets/apps/partcraft/dev/text-font.js');
  const part = P.newPart('Plate'), front = { kind: 'base', name: 'front' };
  const font = await TF.loadFont('sans', false, false);
  const s = S.newSketch(); S.addRect(s, [-40, -20], [40, 20]);
  const sp = P.addFeature(part, 'sketch', { plane: front, sketch: s });
  P.addFeature(part, 'extrude', { sketch: sp.id, op: 'add', end: 'blind', depth: 5 });
  const t1 = S.newSketch(); TF.addText(t1, { text: 'CADCRAFT', font: 'sans', size: 8, align: 'center', angle: 0, x: 0, y: 0 }, font);
  const id = P.addFeature(part, 'sketch', { plane: front, sketch: t1 }).id;
  return { json: P.toJSON(part), text: id };
});
try {
  console.log('\n== MW.414 Emboss Flush');
  await openPart(mk.json);
  const base = await vol();
  ok(rel(base, 16000, 1e-9), `the plate: ${base} mm3`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await clickAt([0, 5, 15]);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, type: k.info?.type } : null; });
  ok(pk && pk.kind === 'face' && pk.type === 'plane', 'a real click on the top face picks it: ' + JSON.stringify(pk));
  await more('emboss');
  const E = await idAt(-1);
  await select(0, mk.text); await select(1, 'cut'); await setField(E + '.depth', 0.6);
  const vCut = await vol();
  ok(!(await bad()).length && vCut < base, `Cut 0.6: volume ${vCut.toFixed(4)} (plate ${base})`);
  await select(1, 'flush');
  ok(await page.locator('input[data-emboss-fill]').count() === 1, 'Flush shows the Fill color box');
  await page.locator('input[data-emboss-fill]').evaluate((el) => { el.value = '#ff0000'; el.dispatchEvent(new Event('change', { bubbles: true })); }); await settle();
  let e = await feat(E);
  ok(e.mode === 'flush' && e.fillColor === '#ff0000' && e.depth === 0.6 && !(await bad()).length, 'Flush, red, depth 0.6 builds: ' + JSON.stringify({ m: e.mode, c: e.fillColor }));
  ok(rel(await vol(), vCut, 1e-9), 'the pocket equals Cut');
  const inl = await pc(() => { const o = window.partcraft.view.overlays; const m = [...o.entries()].filter(([k]) => k.startsWith('inlay:')).map(([, v]) => v); const P = m[0]?.geometry.attributes.position.array; let zmax = -1e9, zmin = 1e9; if (P) for (let i = 2; i < P.length; i += 3) { zmax = Math.max(zmax, P[i]); zmin = Math.min(zmin, P[i]); } return { n: m.length, color: m[0]?.userData.inlay, zmax, zmin, hex: m[0]?.material.color.getHexString() }; });
  ok(inl.n === 1 && inl.hex === 'ff0000' && Math.abs(inl.zmax - 5) < 1e-4 && Math.abs(inl.zmax - inl.zmin - 0.6) < 1e-4, 'the view draws a red inlay, top on the face (z 5), 0.6 deep: ' + JSON.stringify(inl));
  const card = await page.textContent('[data-props]');
  const iv = await page.locator('[data-emboss-inlay-vol]').first().getAttribute('data-emboss-inlay-vol');
  ok(iv && rel(+iv + await vol(), 16000, 1e-9) && /Inlay:/.test(card), `the card prints the inlay volume ${iv} mm3 (part + inlay = 16000)`);
  await shot('mw414-1-flush-red');
  // section view: a plane through the plate shows the fill 0.6 deep (the inlay's bounds are checked above); a closer look
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(400);
  await shot('mw414-2-top');
  // 2. the words change
  const v1 = +iv;
  await pc(async (id) => { const TF = await import('/assets/apps/partcraft/dev/text-font.js'), f = window.partcraft.part.features.find((x) => x.id === id); const font = await TF.loadFont('sans', false, false); TF.changeText(f.sketch, f.sketch.texts[0].id, { text: 'LAB 2' }, font); window.partcraft.rebuild && window.partcraft.rebuild(); }, mk.text); await settle();
  const iv2 = await page.locator('[data-emboss-inlay-vol]').first().getAttribute('data-emboss-inlay-vol');
  ok(!(await bad()).length && iv2 && Math.abs(+iv2 - v1) > 1 && rel(+iv2 + await vol(), 16000, 1e-9), `LAB 2: pocket and fill rebuilt (inlay ${iv2} mm3, was ${v1.toFixed(3)})`);
  await shot('mw414-3-lab2');
  // 3. 3MF out, read back
  const bytes = await download('3mf');
  const back = await page.evaluate(async (arr) => { const M = await import('/assets/apps/partcraft/dev/meshimport.js'); const r = await M.read3mf(new Uint8Array(arr)); let v = 0; const P = r.positions, I = r.indices; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return { objects: r.objects, vol: v }; }, [...bytes]);
  const xml = Buffer.from(bytes).toString('latin1');   // a stored zip: the model text is in the clear
  ok(back.objects === 2 && (xml.match(/<base /g) || []).length === 2, `3MF: two pieces, two colors (${(xml.match(/displaycolor="[0-9A-F]+"/g) || []).join(' ')})`);
  ok(rel(back.vol, 16000, 1e-4), `the two pieces together are ${back.vol.toFixed(3)} mm3 (plate 16000): no gap, no overlap`);
  const st1 = await h.statusText();
  ok(/own colored piece/.test(st1), 'status after 3MF: ' + st1);
  await download('stl');
  const st2 = await h.statusText();
  ok(/Flush fill was left out/.test(st2), 'status after STL: ' + st2);
  // 4. undo, save, open
  await setField(E + '.depth', 0.8);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  e = await feat(E);
  ok(e.depth === 0.6 && e.mode === 'flush' && e.fillColor === '#ff0000', 'Ctrl+Z: depth 0.6 back, still Flush red');
  const saved = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  await openPart(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }));
  await openPart(saved);
  e = await feat(E);
  ok(e.mode === 'flush' && e.fillColor === '#ff0000' && !(await bad()).length && await pc(() => [...window.partcraft.view.overlays.keys()].some((k) => k.startsWith('inlay:'))), 'saved and opened again: Flush, red, the inlay is drawn');
  // 5. Raised and Cut: the old numbers
  await page.click(`.pc-tree [data-id="${E}"]`); await page.waitForTimeout(300);
  await select(1, 'cut'); const vc = await vol();
  ok(rel(vc, await pc(() => window.partcraft.regen.stats.volume), 1e-12) && vc < 16000 && await pc(() => ![...window.partcraft.view.overlays.keys()].some((k) => k.startsWith('inlay:'))), `Cut: volume ${vc.toFixed(4)}, no inlay drawn`);
  await select(1, 'raised');
  ok(await vol() > 16000, 'Raised: the plate grows');
  ok(!h.problems.filter((p) => !/429/.test(p)).length, 'no console or page errors' + (h.problems.length ? ': ' + h.problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
