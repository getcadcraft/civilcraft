#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-moveface.mjs — 0.15 MW.790 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 *  1. Box 40 x 30 x 20, a real click on the top, Features > More > Move face, Distance 10: 30 high, 36 000 mm³.
 *  2. Direction X axis, 10: the top slides, volume 24 000. Back to straight out. The arrow: dragged, and a value typed in its box.
 *  3. A pocket in a block: its floor 3 deeper (-3), a sketch after it sits on the new floor.
 *  4. An opened STEP box (50 x 40 x 30): Move face on its top, 10: 80 000 mm³.
 *  5. A cylinder wall refused; a distance through the bottom refused and nothing changes; zero refused.
 *  6. Edit, suppress, delete, Undo each; a picked edge as the direction; save and open; Save as script and open it.
 *  7. Exact Solids on: the step is built by the default kernel and the page says so.
 *   PC_EXACT=0 node tools/partcraft-test/browser-moveface.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw790/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices, P = p.regen.mesh?.positions;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  let lo = 1e9, hi = -1e9; if (P) for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
  return { vol: s?.volume, closed, high: hi - lo, ymax: hi, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), faces: p.regen.faces.map((f) => ({ name: f.name, type: f.type, n: f.n, at: f.at })) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i) || null)), id);
const menu = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${cmd}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const faceAt = (name) => pc((n) => { const fc = window.partcraft.regen.faces.find((x) => x.name === n); return fc ? { at: fc.at, n: fc.n } : null; }, name);
const click = async (w) => { const [px, py] = await toPage(w); await page.mouse.move(px, py); await page.waitForTimeout(150); await page.mouse.click(px, py); await page.waitForTimeout(250); };
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); };
const props = async () => (await page.textContent('[data-props]')).replace(/\s+/g, ' ');
const addShape = (p) => pc(async (q) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let f; window.partcraft.host.commit('Shape', () => { f = P.addFeature(window.partcraft.part, 'shape', q); }); return f.id; }, p);
const addBox = async () => { const id = await addShape({ kind: 'box', length: 40, width: 30, height: 20 }); await settle(); await iso(); return id; };
const moveOn = async (face) => { const fc = await faceAt(face); await click(fc.at); await menu('moveface'); return idAt(-1); };
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const pick = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await settle(); };
const redo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await settle(); };
const dirSelect = () => page.locator('[data-props] select', { has: page.locator('option', { hasText: 'X axis' }) }).first();

try {
  console.log('\n== MW.790 move face');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Move face') && items.includes('Scale face'), 'the Features > More menu lists Move face beside Scale face');
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. box, click the top, Move face 10
  const B = await addBox();
  let s = await state1();
  ok(near(s.vol, 24000, 1e-6) && near(s.high, 20, 1e-6), 'the box is 40 x 30 x 20: 24000 mm³');
  const MF = await moveOn(B + '.end');
  let f = await feat(MF);
  ok(f?.type === 'moveface' && f.faces.length === 1 && f.faces[0].name === B + '.end' && f.dir === 'normal', 'Move face takes the picked top face: ' + JSON.stringify(f?.faces));
  await setField(MF + '.distance', 10);
  s = await state1();
  ok(!s.bad.length && s.closed && near(s.high, 30, 1e-4) && near(s.vol, 36000, 0.01), `Distance 10: ${s.high.toFixed(3)} high, volume ${s.vol.toFixed(3)} (30, 36000)`);
  const pr = await props();
  ok(/Distance/.test(pr) && /Direction/.test(pr) && /36000/.test(pr), 'Properties show Direction, Distance and the volume read-out: ' + (pr.match(/the part is [\d.]+ mm³/) || [''])[0]);
  ok(s.faces.find((x) => x.name === B + '.end')?.type === 'plane', 'the top keeps its name and stays a plane');
  await shot('mw790-1-taller');

  // the arrow: drag and type
  const hd = await pc(() => { const hh = window.partcraft.handles; return hh?.items?.[0] ? { key: hh.items[0].h.key, id: hh.items[0].h.id, value: hh.items[0].h.value, dir: hh.items[0].h.dir, base: hh.items[0].h.base } : null; });
  ok(hd && hd.key === 'distance' && hd.id === MF && near(hd.value, 10, 1e-9), 'an arrow stands on the moved face: ' + JSON.stringify(hd));
  if (hd) {
    const tip = hd.base.map((v, k) => v + hd.dir[k] * 3), tip2 = hd.base.map((v, k) => v + hd.dir[k] * 9);
    const [x0, y0] = await toPage(tip), [x1, y1] = await toPage(tip2);
    await page.mouse.move(x0, y0); await page.waitForTimeout(200);
    await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 6 }); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up();
    await settle();
    const d1 = (await feat(MF)).distance;
    ok(d1 > 10.5, `dragging the arrow out changed the distance: ${d1}`);
    await undo();
    ok((await feat(MF)).distance === 10, 'Undo: back to 10');
    await pick(MF);
    const box = page.locator('[data-handle-box="distance"]');
    await box.fill('12'); await box.press('Enter'); await settle();
    ok((await feat(MF)).distance === 12 && near((await state1()).vol, 38400, 0.01), 'typing 12 in the arrow\'s box: distance 12, 38400 mm³');
    await setField(MF + '.distance', 10);
  }

  // 2. along X
  await dirSelect().selectOption('x'); await settle();
  s = await state1();
  ok((await feat(MF)).dir === 'x' && !s.bad.length && near(s.vol, 24000, 0.01) && near(s.high, 20, 1e-4), `Direction X axis: the top slides, volume ${s.vol.toFixed(3)} (24000)`);
  const lean = s.faces.filter((x) => /\.side:/.test(x.name) && x.type === 'plane' && Math.abs(x.n[1]) > 0.1).length;
  ok(lean === 2, `two walls lean (${lean})`);
  await shot('mw790-2-slide');
  await undo();
  ok((await feat(MF)).dir === 'normal' && near((await state1()).vol, 36000, 0.01), 'Ctrl+Z: straight out again, 36000');

  // 6a. edit, suppress, delete, undo, redo
  await setField(MF + '.distance', -5); s = await state1();
  ok(!s.bad.length && near(s.vol, 18000, 0.01), 'edit to -5: 15 high, 18000');
  await pc((id) => { window.partcraft.host.commit('Suppress', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; }); }, MF); await settle();
  ok(near((await state1()).vol, 24000, 1e-6), 'suppressed: the box again');
  await undo(); ok(near((await state1()).vol, 18000, 0.01), 'Ctrl+Z: the step is back');
  await pc((id) => { window.partcraft.host.commit('Delete', () => { const p = window.partcraft.part; p.features.splice(p.features.findIndex((x) => x.id === id), 1); }); }, MF); await settle();
  ok(near((await state1()).vol, 24000, 1e-6), 'deleted: the box again');
  await undo(); ok(near((await state1()).vol, 18000, 0.01), 'Ctrl+Z after the delete: the step is back');
  await pick(MF);
  await setField(MF + '.distance', 10);

  // 6b. a picked straight edge: an upright edge of the box
  const edges = await pc(() => window.partcraft.regen.edges.filter((x) => x.type === 'line' && Math.abs(x.b[1] - x.a[1]) > 15 && Math.abs(x.b[0] - x.a[0]) < 1e-6 && Math.abs(x.b[2] - x.a[2]) < 1e-6).map((e) => e.at));
  const edge = { at: edges[0] };
  ok(!!edge, 'an upright edge of the box was found');
  await pick(MF);
  const px = await pc((ats) => { for (const at of ats) { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...at).project(v.camera), cx = r.left + (p.x + 1) / 2 * r.width, cy = r.top + (1 - p.y) / 2 * r.height;
    for (let d = 0; d <= 14; d++) for (let dx = -d; dx <= d; dx++) for (const dy of [-d, d]) { const h = v.pickAt(cx + dx, cy + dy); if (h && h.kind === 'edge') return [cx + dx, cy + dy]; }
    } return null; }, edges);
  ok(!!px, 'a pixel on the edge: ' + px);
  if (px) { await page.mouse.move(px[0], px[1]); await page.waitForTimeout(150); await page.mouse.click(px[0], px[1]); await page.waitForTimeout(250); }
  const pickKind = await pc(() => window.partcraft.pick?.kind);
  ok(pickKind === 'edge', 'a click on the edge picks it while the step stays selected: ' + pickKind);
  const selDir = dirSelect();
  if (await selDir.count()) {
    await selDir.selectOption('pick').catch(() => {}); await settle();
    f = await feat(MF);
    ok(f.dir && typeof f.dir === 'object' && f.dir.edge, 'Direction: Along the edge picked now stores the edge: ' + JSON.stringify(f.dir));
    s = await state1();
    ok(!s.bad.length && near(s.vol, 36000, 0.01) && near(s.high, 30, 1e-4), `moved along the edge: ${s.high.toFixed(3)} high, ${s.vol.toFixed(3)}`);
  } else ok(false, 'the Direction box is there');

  // 6c. save, open, script
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved), volSaved = (await state1()).vol;
  ok(file.version === 106 && file.features.some((x) => x.type === 'moveface'), `saved as file version ${file.version} with the Move face`);
  await pc((t) => window.partcraft.openText(t, 'mf.partcraft.json'), saved); await settle();
  s = await state1(); ok(!s.bad.length && near(s.vol, volSaved, 1e-6), `reopened: same volume ${s.vol.toFixed(3)}`);
  const script = await pc(async () => { const S = await import('/assets/apps/partcraft/dev/script.js'); const r = S.partToScript(window.partcraft.part); return typeof r === 'string' ? r : r.text; });
  ok(/moveface/.test(script), 'Save as script writes the step: ' + (script.split('\n').find((l) => /moveface/.test(l)) || ''));
  await pc(async (t) => { const S = await import('/assets/apps/partcraft/dev/script.js'), P = await import('/assets/apps/partcraft/dev/part.js'); const r = S.scriptToPart(t); window.partcraft.openText(P.toJSON(r.part || r), 'mf-script.partcraft.json'); }, script); await settle();
  s = await state1(); ok(!s.bad.length && near(s.vol, volSaved, 1e-6), `the script opened: same volume ${s.vol.toFixed(3)}`);

  // 3. pocket: floor 3 deeper
  await newPart();
  const B3 = await addBox();
  const C3 = await pc(async ({ b }) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let id; window.partcraft.host.commit('Pocket', () => { id = P.addFeature(window.partcraft.part, 'shape', { kind: 'box', length: 10, width: 10, height: 8, op: 'cut', plane: { kind: 'face', feature: b, face: 'end' } }).id; }); return id; }, { b: B3 });
  await settle(); await iso();
  s = await state1(); ok(!s.bad.length && near(s.vol, 23200, 0.01), 'a pocket 10 x 10 x 8 in the block: 23200 mm³ ' + s.bad.join());
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(300);
  const M3 = await moveOn(C3 + '.end'); await iso();
  f = await feat(M3);
  ok(f.faces[0]?.name === C3 + '.end', 'the pocket floor was picked: ' + JSON.stringify(f.faces));
  await setField(M3 + '.distance', -3); s = await state1();
  ok(!s.bad.length && s.closed && near(s.vol, 22900, 0.01), `the floor 3 deeper: volume ${s.vol.toFixed(3)} (22900)`);
  const sk = await pc(async (c) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let id; window.partcraft.host.commit('Sketch', () => { id = P.addFeature(window.partcraft.part, 'sketch', { plane: { kind: 'face', feature: c, face: 'end' } }).id; }); return id; }, C3);
  await settle(); s = await state1();
  const fy = await pc((id) => window.partcraft.regen.frames.get(id)?.o?.[1], sk);
  ok(!s.bad.length && near(fy, 9, 1e-4), `a later sketch on the floor builds and sits at the new floor (y = ${fy})`);
  await setField(M3 + '.distance', -4); s = await state1();
  ok(!s.bad.length && near(s.vol, 22800, 0.01), 'the later steps rebuild when the distance changes to -4');
  await shot('mw790-3-pocket');

  // 5. refusals
  await setField(M3 + '.distance', -25); s = await state1();
  ok(s.bad.some((b) => /cut through/.test(b)) && near(s.vol, 23200, 0.01), 'the floor pushed through the bottom is refused in words, the part is as before: ' + s.bad.join(' | '));
  await shot('mw790-5-refused');
  await setField(M3 + '.distance', 0); s = await state1();
  ok(s.bad.some((b) => /zero/.test(b)), 'distance 0 refused in words: ' + s.bad.join(' | '));
  await newPart();
  const C5 = await addShape({ kind: 'cylinder', diameter: 20, height: 10 }); await settle(); await iso();
  const side = await faceAt(C5 + '.side'); await click([side.at[0] + 7.07, side.at[1], side.at[2] + 7.07]); await menu('moveface');
  const M5 = await idAt(-1); f = await feat(M5);
  await page.keyboard.press('Escape'); await settle();
  ok(f.type === 'moveface' && f.faces.length === 0, 'a round wall is not taken: ' + JSON.stringify(f.faces));
  await pc(({ id, c }) => { window.partcraft.host.commit('x', () => { window.partcraft.part.features.find((x) => x.id === id).faces = [{ name: c + '.side' }]; }); }, { id: M5, c: C5 });
  await settle(); s = await state1();
  ok(s.bad.some((b) => /not flat/.test(b)), 'a cylinder wall refused with the message: ' + s.bad.join(' | '));

  // 4. an opened STEP box
  await newPart();
  await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/step/box.step'));
  await page.waitForSelector('.pc-dialog');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await settle(); await iso();
  s = await state1();
  ok(!s.bad.length && near(s.vol, 60000, 60000 * 5e-3), `the STEP box (50 x 40 x 30) opened as a body: ${s.vol.toFixed(1)} mm³`);
  const top = s.faces.filter((x) => x.type === 'plane' && x.n && Math.abs(x.n[1]) > 0.99 && x.n[1] > 0).sort((a, b) => b.at[1] - a.at[1])[0];
  ok(!!top, 'its top face: ' + top?.name);
  await click(top.at); await menu('moveface');
  const M4 = await idAt(-1); f = await feat(M4);
  ok(f.faces[0]?.name === top.name, 'Move face took the clicked STEP face: ' + JSON.stringify(f.faces));
  await setField(M4 + '.distance', 10); s = await state1();
  ok(!s.bad.length && s.closed && near(s.vol, 80000, 80000 * 5e-3) && near(s.high, 40, 0.05), `the STEP box 10 taller: ${s.high.toFixed(2)} high, ${s.vol.toFixed(1)} mm³ (80000)`);
  await shot('mw790-4-step');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));

  // 7. the Exact Solids add-on on: the part is built by the default kernel and the page says why (as for Scale face)
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await page.waitForFunction(() => window.partcraft, null, { timeout: 60000 });
  await pc((t) => window.partcraft.openText(t, 'mf.partcraft.json'), saved);
  await page.waitForFunction(() => window.partcraft.regen?.krn, null, { timeout: 90000 }).catch(() => {});
  await settle();
  const r7 = await pc(() => { const g = window.partcraft.regen; return { krn: g.krn ? { engine: g.krn.engine, why: g.krn.fallback?.why } : null, vol: g.stats?.volume, bad: [...g.results].filter(([, x]) => x.status !== 'ok').map(([, x]) => x.status + ':' + x.message), warn: [...g.results].map(([, x]) => x.warning || '').filter(Boolean), said: document.querySelector('[data-status]')?.textContent }; });
  ok(r7.krn && r7.krn.why === 'feature_type', 'Exact Solids on: the add-on hands the part to the default kernel: ' + JSON.stringify(r7.krn));
  ok(!r7.bad.length && near(r7.vol, 36000, 0.01), `the part still builds: ${r7.vol}`);
  ok(/exact kernel did not build this/i.test(r7.warn.join(' ') + r7.said), 'and says so: ' + (r7.warn[0] || r7.said));
  await shot('mw790-7-exact');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on?.['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
} catch (e) { await h.failed(e); }
await h.finish();
