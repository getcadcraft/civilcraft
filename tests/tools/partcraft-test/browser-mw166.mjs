#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw166.mjs — 0.14 MW.166 on https://getcadcraft.com/lab/partcraft (headless Chromium): the Tube, Pyramid, Wedge and Ellipsoid
 * ready shapes through the menu and the Properties panel: volumes, a frustum, a wedge on a clicked face then a ridge, the Curves
 * setting, a tube cut with Undo / Redo and a fillet that holds, save / reload, Exact Solids on, wrong sizes refused in words.
 *   PC_EXACT=0 node tools/partcraft-test/browser-mw166.mjs [--state <file>] [--out <dir>]
 * The Library's hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw166/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const now = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: s?.volume, faces: s?.faces, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: p.regen.faces.map((f) => f.name) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const shape = async (kind) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="shape-${kind}"]`); await settle(); };
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const newPart = async () => { await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json')); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const field = (key) => page.locator(`input[data-param-key="${key}"]`).first().inputValue();
const props = () => page.textContent('[data-props]');
const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await page.waitForTimeout(250); };
const words = () => h.statusText();
const unfocus = () => pc(() => document.activeElement?.blur());

try {
  console.log('\n== 1. the menu and the Tube');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="shape-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Box,Cylinder,Cone,Sphere,Torus,Tube,Pyramid,Wedge,Ellipsoid', 'Features > More lists nine ready shapes: ' + items.join(', '));
  await shot('mw166-0-menu');
  await page.click('.pc-tools [data-features-menu] summary');
  await shape('tube');
  const T = await idAt(0);
  let f = await feat(T), s = await now(), text = await props();
  const tubeV = Math.PI * (100 - 64) * 30;
  ok(f.kind === 'tube' && f.diameter === 20 && f.wall === 2 && f.height === 30 && f.plane.name === 'top' && f.name === 'Tube1', `Tube1 on the top plane: ${f.diameter} / wall ${f.wall} / h ${f.height}`);
  ok(/3,392\.92/.test(text) && /Outside diameter/.test(text) && /Wall thickness/.test(text), 'the panel shows Outside diameter, Wall thickness and 3,392.92 mm3: ' + (text.match(/Exact volume[^(]*/) || [''])[0]);
  ok(!s.bad.length && s.closed && s.faces === 4 && near(s.vol, tubeV, tubeV * 0.002), `closed, ${s.faces} faces, built volume ${s.vol.toFixed(2)}`);
  const grip = await pc(() => { const hd = window.partcraft.handles; return hd?.h ? { key: hd.h.key, value: hd.h.value } : null; });
  ok(grip && grip.key === 'height' && grip.value === 30, 'a height arrow stands on the tube: ' + JSON.stringify(grip));
  await shot('mw166-1-tube');

  console.log('\n== 7. wrong sizes are refused in words');
  await setField(T + '.wall', 15);
  let msg = await words(); f = await feat(T); s = await now();
  ok(f.wall === 2 && !s.bad.length && /wall thickness below half/i.test(msg), `wall 15 on a 20 tube: refused ("${msg.trim()}"), wall stays ${f.wall}`);
  ok((await field(T + '.wall')) === '2', 'the box shows the old wall again: ' + await field(T + '.wall'));
  await shot('mw166-7-refused');

  console.log('\n== 2. Pyramid, then a frustum');
  await newPart(); await shape('pyramid');
  const Y = await idAt(0);
  f = await feat(Y); s = await now(); text = await props();
  const A = 4 / 2 * 15 * 15 * Math.sin(Math.PI / 2);
  ok(f.sides === 4 && f.top === 0 && s.closed && s.faces === 5 && near(s.vol, A * 25 / 3, 1e-3) && /3,750/.test(text), `4 sides, 30 across the corners, h25: ${s.faces} faces, volume ${s.vol.toFixed(3)} = ${(A * 25 / 3).toFixed(3)}`);
  await setField(Y + '.top', 0.5);
  s = await now(); text = await props();
  const fr = 25 * A * (1 + 0.5 + 0.25) / 3;
  ok(!s.bad.length && s.closed && s.faces === 6 && near(s.vol, fr, 1e-3) && /6,562\.5/.test(text), `top 0.5: a frustum of ${s.faces} faces, volume ${s.vol.toFixed(3)} = ${fr}`);
  await shot('mw166-2-frustum');
  await setField(Y + '.sides', 13);
  msg = await words(); f = await feat(Y);
  ok(f.sides === 4, `13 sides refused ("${msg.trim()}")`);
  await page.locator('[data-props] select:has(option[value="rect"])').selectOption('rect'); await settle();
  s = await now(); text = await props();
  ok(!s.bad.length && near(s.vol, 25 * 600 * 1.75 / 3, 1e-3) && /Length/.test(text) && !/Sides/.test(text), `Base: Rectangle shows Length and Width; 30 x 20 frustum volume ${s.vol.toFixed(3)}`);

  console.log('\n== 3. Wedge on a clicked face, then a ridge');
  await newPart(); await shape('box');
  const B = await idAt(0);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  const top = await pc((id) => window.partcraft.regen.faces.find((x) => x.name === id + '.end').at, B);
  const [px, py] = await toPage([top[0] + 8, top[1], top[2] + 6]);
  await page.mouse.move(px, py); await page.waitForTimeout(150); await page.mouse.click(px, py); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { ref: k.ref, point: k.point } : null; });
  await shape('wedge');
  const W = await idAt(1);
  f = await feat(W); s = await now();
  ok(f.kind === 'wedge' && f.plane.kind === 'face' && f.plane.feature === B && f.plane.face === 'end' && (f.at[0] !== 0 || f.at[1] !== 0), `the wedge stands on the picked face at the click: ${JSON.stringify(f.at)} (click ${pk.point.map((x) => +x.toFixed(2)).join(', ')})`);
  const wv = (tl) => 20 / 6 * (40 * 30 + (40 + tl) * (30 + 30) + tl * 30);
  ok(!s.bad.length && s.closed && near(s.vol, 24000 + wv(10), 0.01), `one closed body, ${s.vol.toFixed(2)} = 24000 + ${wv(10)}`);
  await setField(W + '.topLength', 0);
  f = await feat(W); s = await now(); text = await props();
  ok(f.topLength === 0 && !s.bad.length && s.closed && near(s.vol, 24000 + 12000, 0.01) && !s.names.includes(W + '.end') && /12,000/.test(text), `top length 0: a ridge, no end face, volume ${s.vol.toFixed(2)}`);
  await shot('mw166-3-ridge');
  await setField(W + '.topWidth', 0);
  msg = await words(); f = await feat(W);
  ok(f.topWidth === 30 && /Pyramid/.test(msg), `both 0 refused ("${msg.trim()}")`);

  console.log('\n== 4. Ellipsoid and the Curves setting');
  await newPart(); await shape('ellipsoid');
  const E = await idAt(0);
  f = await feat(E); s = await now(); text = await props();
  const ev = Math.PI / 6 * 40 * 20 * 10;
  ok(f.diameter === 40 && f.diameter2 === 20 && f.height === 10 && /4,188\.79/.test(text), 'Ellipsoid 40 x 20 x 10, the panel says 4,188.79 mm3');
  ok(!s.bad.length && s.closed && near(s.vol, ev, ev * 0.007), `built at 64 facets: ${s.vol.toFixed(2)} (${(100 * (s.vol - ev) / ev).toFixed(3)} %)`);
  await shot('mw166-4-ellipsoid');
  const v64 = s.vol;
  await pc(() => { window.partcraft.view.setHighlight(null); }); await unfocus();
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('[data-props] select:has(option[value="256"])').selectOption('256'); await settle();
  s = await now();
  ok(s.vol > v64 && s.vol < ev && ev - s.vol < (ev - v64) / 10, `Curves very fine: ${s.vol.toFixed(2)} moves closer to ${ev.toFixed(2)}`);

  console.log('\n== 5. cut a tube out of a box; Undo, Redo; a later fillet and sketch hold');
  await newPart(); await shape('box');
  const B5 = await idAt(0);
  const t5 = await pc((id) => window.partcraft.regen.faces.find((x) => x.name === id + '.end').at, B5);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  const [cx, cy] = await toPage(t5);
  await page.mouse.move(cx, cy); await page.waitForTimeout(150); await page.mouse.click(cx, cy); await page.waitForTimeout(300);
  await shape('tube');
  const T5 = await idAt(1);
  await page.locator('[data-props] select:has(option[value="cut"])').first().selectOption('cut'); await settle();
  await setField(T5 + '.height', 8);
  f = await feat(T5); s = await now();
  const cut = Math.PI * 36 * 8;
  ok(f.op === 'cut' && f.plane.face === 'end' && !s.bad.length && s.closed && near(24000 - s.vol, cut, cut * 0.003), `tube cut 8 deep: ${(24000 - s.vol).toFixed(2)} removed (ring ${cut.toFixed(2)})`);
  await shot('mw166-5-cut');
  await pc(async (id) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), p = window.partcraft;
    const e = p.regen.edges.find((x) => x.faces.includes(id + '.end') && x.faces.includes(id + '.side:x1'));
    p.host.commit('Fillet', () => P.addFeature(p.part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at }], r: 2 }));
    p.host.commit('Sketch', () => P.addFeature(p.part, 'sketch', { plane: { kind: 'face', feature: id, face: 'end' } }));
  }, B5);
  await settle();
  s = await now(); const v5 = s.vol;
  ok(!s.bad.length, 'a fillet on a box edge and a sketch on its top build');
  await select(T5); await setField(T5 + '.diameter', 16);
  s = await now(); f = await feat(T5);
  ok(f.diameter === 16 && !s.bad.length && s.closed && s.vol > v5, `tube diameter 16: the fillet and the sketch hold (volume ${s.vol.toFixed(2)})`);
  await unfocus(); await page.keyboard.press('Control+z'); await settle();
  ok((await feat(T5)).diameter === 20 && near((await now()).vol, v5, 1e-6), 'Ctrl+Z: diameter 20 again');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(T5)).diameter === 16, 'Ctrl+Y: 16 again');

  console.log('\n== 6. save, reload; Exact Solids on');
  await newPart(); await shape('tube'); await shape('pyramid'); await shape('wedge'); await shape('ellipsoid');
  // set them apart so each shows
  await pc(() => { const p = window.partcraft; p.host.commit('Apart', () => { p.part.features.forEach((g, i) => { g.at = [i * 60 - 90, 0]; }); }); }); await settle();
  await pc(() => window.partcraft.view.fit()); await page.waitForTimeout(300);
  s = await now(); const all = s.vol;
  ok(!s.bad.length && s.closed, `all four in one part, closed, volume ${all.toFixed(2)}`);
  await shot('mw166-6-four');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 17, 'saved as file version 17');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'four.partcraft.json'), saved); await settle();
  s = await now();
  const kept = await pc(() => window.partcraft.part.features.map((g) => g.kind).join());
  ok(kept === 'tube,pyramid,wedge,ellipsoid' && !s.bad.length && near(s.vol, all, 1e-6), `after a page reload: ${kept}, volume ${s.vol.toFixed(2)}`);
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await page.waitForFunction(() => !!(window.ccExactSolids && window.ccExactSolids.on), null, { timeout: 20000 }).then(() => true, () => false), 'Exact Solids is on');
  await pc((t) => window.partcraft.openText(t, 'four.partcraft.json'), saved);
  let kr = null;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500);
    kr = await pc(() => { const r = window.partcraft.regen; return { krn: r.krn ? { engine: r.krn.engine, method: r.krn.method, fallback: r.krn.fallback || null } : null, vol: r.stats?.volume, st: [...r.results.values()].map((x) => x.status).join() }; });
    if (kr.krn && kr.krn.fallback) break;
  }
  ok(kr.krn && kr.krn.fallback && kr.krn.engine === 'mesh' && kr.krn.method !== 'exact' && kr.st === 'ok,ok,ok,ok', `all four build, by the default kernel (engine ${kr.krn?.engine}, method ${kr.krn?.method}), volume ${kr.vol?.toFixed?.(2)}`);
  await page.waitForTimeout(800);
  await pc(() => document.querySelector('dialog[data-autosave-dialog][open]')?.close());   // the app's own recovery offer from the reload
  await select(await idAt(0));
  text = await props();
  ok(/still built by the default kernel/.test(text), 'the feature says which kernel builds it');
  console.log('    status: ' + (await words()).trim() + ' | chip: ' + (await pc(() => [...document.querySelectorAll('[data-kernel], .pc-kernel, [data-krn]')].map((e) => e.textContent.trim()).join(' / '))));
  await shot('mw166-6-exact-on');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
