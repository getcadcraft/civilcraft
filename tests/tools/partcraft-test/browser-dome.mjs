#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dome.mjs — 0.13 MW.43 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel).
 * Dome on a flat face: a cylinder d20 h10, a real click on its top face, Features > More > Dome; heights 10 and 3 against the closed
 * forms; a box 40 x 30 x 20 with Dome 4 (pillow, crest 4 above the face), Dish -3 (smallest wall 17 in Properties), -25 refused in
 * words; Flat-topped with crown 0.5; a box with a through hole; two faces picked with Shift; a parameter on the height; Undo / Redo,
 * suppress, Save (version 8) and open again; a curved face refused.
 *   PC_EXACT=0 node tools/partcraft-test/browser-dome.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw43/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices, P = p.regen.mesh?.positions;
  let closed = !!I; const e = new Map(); let ymax = -1e9;
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  if (P) for (let i = 1; i < P.length; i += 3) ymax = Math.max(ymax, P[i]);
  return { vol: s.volume, closed, ymax, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: p.regen.faces.map((f) => f.name) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const menu = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-features-menu] [data-cmd="${cmd}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const faceAt = (name) => pc((n) => { const fc = window.partcraft.regen.faces.find((x) => x.name === n); return fc ? { at: fc.at, n: fc.n } : null; }, name);
const click = async (w, shift = false) => { const [px, py] = await toPage(w); await page.mouse.move(px, py); await page.waitForTimeout(150); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(px, py); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(300); };
const iso = async () => { await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); };
const props = () => page.textContent('[data-props]');
const addShape = (props) => pc(async (p) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let f; window.partcraft.host.commit('Shape', () => { f = P.addFeature(window.partcraft.part, 'shape', p); }); return f.id; }, props);
const pct = (a, b) => (100 * (a - b) / b).toFixed(3);

try {
  console.log('\n== MW.43 dome');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Dome') && items.includes('Emboss'), 'the Features > More menu lists Dome beside Emboss');
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. Cylinder d20 h10, click its top face, Dome
  await menu('shape-cylinder');
  const C = await idAt(0);
  await setField(C + '.height', 10);
  let s = await state1(); const v0 = s.vol;
  await iso();
  const top = await faceAt(C + '.end');
  await click(top.at);
  await menu('dome');
  const D = await idAt(-1);
  let f = await feat(D); s = await state1();
  ok(f.type === 'dome' && f.faces.length === 1 && f.faces[0].name === C + '.end', 'Dome takes the picked top face: ' + JSON.stringify(f.faces));
  await setField(D + '.height', 10);
  s = await state1();
  const want = 2 / 3 * Math.PI * 1000;
  ok(!s.bad.length && s.closed, 'height 10 builds, closed mesh: ' + (s.bad.join() || 'ok'));
  ok(near(s.vol - v0, want, want * 0.006), `volume grows by ${(s.vol - v0).toFixed(2)} vs (2/3) pi 10^3 = ${want.toFixed(2)} (${pct(s.vol - v0, want)} % at 64 facets)`);
  ok(near(s.ymax, 20, 1e-3), `the crown is 10 above the face: top at ${s.ymax.toFixed(4)}`);
  ok(s.names.includes(D + '.dome:0'), 'the dome face is named: ' + s.names.filter((n) => /dome/.test(n)).join());
  let pr = await props();
  ok(/Height/.test(pr) && /Shape/.test(pr) && /volume added/.test(pr), 'Properties show Height, Shape and the volume read-out');
  await shot('mw43-1-hemisphere');
  await setField(D + '.height', 3); s = await state1();
  const w3 = 2 / 3 * Math.PI * 300;
  ok(!s.bad.length && near(s.vol - v0, w3, w3 * 0.006), `height 3: +${(s.vol - v0).toFixed(2)} vs (2/3) pi 10^2 3 = ${w3.toFixed(2)} (${pct(s.vol - v0, w3)} %)`);
  await shot('mw43-2-flat-dome');
  // Undo / Redo
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(D)).height === 10, 'Ctrl+Z: height back to 10');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(D)).height === 3, 'Ctrl+Y: 3 again');
  // Flat-topped
  const sel = page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: 'Flat-topped' }) }).first();
  await sel.selectOption({ label: 'Flat-topped' }); await settle();
  ok(/Flat top/.test(await props()), 'Flat-topped shows the Flat top (crown) field');
  await setField(D + '.height', 5); await setField(D + '.crown', 0.5);
  s = await state1();
  ok(!s.bad.length && s.closed && near(s.ymax, 15, 1e-3) && s.vol - v0 > 2 / 3 * Math.PI * 125, `Flat-topped crown 0.5, h5: top at ${s.ymax.toFixed(3)}, +${(s.vol - v0).toFixed(1)}`);
  await shot('mw43-3-flat-topped');
  // curved face refused
  const side = await faceAt(C + '.side');
  await pc(async (id) => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.host.commit('x', () => { P.addFeature(window.partcraft.part, 'dome', { faces: [{ name: id + '.side' }], height: 2 }); }); }, C);
  await settle(); s = await state1();
  ok(s.bad.some((b) => /curved/.test(b)), 'a curved face is refused in words: ' + s.bad.join(' | '));

  // 2. Box: pillow, dish, refusals
  await newPart();
  await menu('shape-box');
  const B = await idAt(0);
  await iso();
  const bt = await faceAt(B + '.end');
  await click(bt.at);
  await menu('dome');
  const D2 = await idAt(-1);
  await setField(D2 + '.height', 4);
  s = await state1();
  ok(!s.bad.length && s.closed && near(s.ymax, 24, 1e-3), `pillow: closed, highest point ${s.ymax.toFixed(4)} = 4 above the face (20)`);
  await shot('mw43-4-pillow');
  await setField(D2 + '.height', -3); s = await state1(); pr = await props();
  ok(!s.bad.length && s.closed && s.vol < 24000, `Dish -3: volume ${s.vol.toFixed(1)} < 24000`);
  ok(/smallest wall left 17/.test(pr), 'Properties show the smallest wall left 17: ' + (pr.match(/smallest wall left [\d.]+ mm/) || [''])[0]);
  await shot('mw43-5-dish');
  await setField(D2 + '.height', -25); s = await state1(); pr = await props();
  ok(s.bad.some((b) => /cut through/.test(b)), 'Dish -25 refused in words: ' + s.bad.join(' | '));
  await shot('mw43-6-refused');
  await setField(D2 + '.height', 4);
  // parameter drives the height
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'k', expr: '6' }], links: [{ target: id + '.height', expr: 'k' }] }; PP.applyPartParams(p); }); }, D2);
  await settle(); s = await state1();
  ok((await feat(D2)).height === 6 && near(s.ymax, 26, 1e-3), `a parameter drives the height: 6, top at ${s.ymax.toFixed(3)}`);
  await pc(() => window.partcraft.host.commit('Param', () => { window.partcraft.part.params = { vars: [], links: [] }; })); await settle();
  // suppress
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, D2); await settle();
  s = await state1(); ok(s.vol === 24000, 'suppressed: the dome is out, volume 24000');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, D2); await settle();
  // save and open
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved), volSaved = (await state1()).vol;
  ok(file.version === 8 && file.features.some((x) => x.type === 'dome'), `saved as file version ${file.version} with the Dome`);
  await pc((t) => window.partcraft.openText(t, 'dome.partcraft.json'), saved); await settle();
  s = await state1();
  ok(!s.bad.length && near(s.vol, volSaved, 1e-6), `reopened: same volume ${s.vol.toFixed(2)}`);

  // 3. Box with a through hole: the hole stays open
  await newPart();
  const B3 = await addShape({ kind: 'box' });
  await settle();
  await addShape({ kind: 'cylinder', op: 'cut', plane: { kind: 'face', feature: B3, face: 'end' }, diameter: 10, height: 100 });
  await settle(); await iso();
  s = await state1(); const vh = s.vol;
  const t3 = await faceAt(B3 + '.end');
  await click([t3.at[0] + 14, t3.at[1], t3.at[2] + 6]);
  await menu('dome');
  const D3 = await idAt(-1);
  await setField(D3 + '.height', 3);
  s = await state1();
  ok(!s.bad.length && s.closed && s.vol > vh, `Dome on a face with a hole: closed, volume ${s.vol.toFixed(1)} > ${vh.toFixed(1)}`);
  const open = await pc(() => { const P = window.partcraft.regen.mesh.positions; let n = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > 20.001 && Math.hypot(P[i], P[i + 2]) < 4.9) n++; return n; });
  ok(open === 0, 'the hole stays open: no dome vertex over the hole');
  await shot('mw43-7-hole');

  // 4. Two faces picked with Shift (the top and a side of a box, both in view)
  await newPart();
  const B4 = await addShape({ kind: 'box' });
  await settle(); await iso();
  const v4 = (await state1()).vol;
  const e4 = await faceAt(B4 + '.end'), b4 = await faceAt(B4 + '.side:x1');
  await click(e4.at);
  await click(b4.at, true);
  const nf = await pc(() => (window.partcraft.multi || []).length + (window.partcraft.pick ? 1 : 0));
  await menu('dome');
  const D4 = await idAt(-1); f = await feat(D4);
  ok(f.type === 'dome' && f.faces.length === 2, `two faces picked (click, Shift+click) go into one Dome: ${f.faces.map((x) => x.name.split('.')[1]).join(', ')}`);
  await setField(D4 + '.height', 3); s = await state1();
  ok(!s.bad.length && s.closed && s.vol - v4 > 0, `two faces: closed, +${(s.vol - v4).toFixed(2)}${s.bad.length ? ' ' + s.bad.join() : ''}`);
  ok(s.names.includes(D4 + '.dome:0') && s.names.includes(D4 + '.dome:1'), 'each face has its own dome: ' + s.names.filter((n) => /dome/.test(n)).join());
  await shot('mw43-8-two-faces');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
