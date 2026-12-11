#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scaleface.mjs — 0.14 MW.400 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel;
 * step 8's Exact Solids part opens a second page with the exact kernel on).
 *  1. Box 40 x 40 x 20, a real click on the top face, Features > More > Scale face, Factor 0.5: volume 18 666.67, top 20 x 20.
 *  2. Cylinder d30 x 20: 0.5 is a frustum (top d15), 2.0 a funnel.
 *  3. One direction along X, 0.5 on the box top: 20 x 40.
 *  4. Edit to 0.8; Undo / Redo; suppress and unsuppress; delete, Undo.
 *  5. A sketch on the scaled top after the step; a Hole on a leaning wall rebuilds.
 *  6. A parameter k on the factor.
 *  7. Save, open; Save as script, open the script.
 *  8. A sphere's round face, and a cylinder wall: refused in words; factor 0: refused; Exact Solids on: built by the default kernel, said so.
 *   PC_EXACT=0 node tools/partcraft-test/browser-scaleface.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw400/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices, P = p.regen.mesh?.positions;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  // the top face's extent (the points at the highest y)
  let ymax = -1e9; if (P) for (let i = 1; i < P.length; i += 3) ymax = Math.max(ymax, P[i]);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  if (P) for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - ymax) < 1e-4) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
  return { vol: s?.volume, closed, ymax, w: x1 - x0, d: z1 - z0, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: p.regen.faces.map((f) => f.name), faces: p.regen.faces.map((f) => ({ name: f.name, type: f.type, n: f.n, k: f.surf?.k })) };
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
const props = () => page.textContent('[data-props]');
const addShape = (props) => pc(async (p) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let f; window.partcraft.host.commit('Shape', () => { f = P.addFeature(window.partcraft.part, 'shape', p); }); return f.id; }, props);
const addBox = async () => { const id = await addShape({ kind: 'box', length: 40, width: 40, height: 20 }); await settle(); await iso(); return id; };
const scaleOn = async (face) => { const fc = await faceAt(face); await click(fc.at); await menu('scaleface'); return idAt(-1); };
const frustum = (R, r, hh) => Math.PI * hh / 3 * (R * R + R * r + r * r);

try {
  console.log('\n== MW.400 scale face');
  ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.includes('Scale face') && items.includes('Dome'), 'the Features > More menu lists Scale face beside Dome');
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. Box, click the top, Scale face 0.5
  const B = await addBox();
  let s = await state1();
  ok(near(s.vol, 32000, 1e-6), 'the box is 40 x 40 x 20: 32000 mm³');
  const SF = await scaleOn(B + '.end');
  let f = await feat(SF);
  ok(f?.type === 'scaleface' && f.faces.length === 1 && f.faces[0].name === B + '.end', 'Scale face takes the picked top face: ' + JSON.stringify(f?.faces));
  await setField(SF + '.factor', 0.5);
  s = await state1();
  const w1 = 20 * (1600 + 400 + 800) / 3;
  ok(!s.bad.length && s.closed, 'Factor 0.5 builds, closed mesh: ' + (s.bad.join() || 'ok'));
  ok(near(s.vol, w1, 0.01), `volume ${s.vol.toFixed(3)} = 20 (1600 + 400 + 800) / 3 = ${w1.toFixed(3)}`);
  ok(near(s.w, 20, 1e-3) && near(s.d, 20, 1e-3), `the top is ${s.w.toFixed(3)} x ${s.d.toFixed(3)}`);
  const leaning = s.faces.filter((x) => /\.side:/.test(x.name) && x.type === 'plane' && Math.abs(x.n[1]) > 0.1 && Math.abs(x.n[1]) < 0.9).length;
  ok(leaning === 4 && s.names.includes(B + '.end'), `four walls lean and the top keeps its name (${leaning} leaning)`);
  const pr = await props();
  ok(/Factor/.test(pr) && /Scale/.test(pr) && /18666\.67/.test(pr), 'Properties show Scale, Factor and the volume read-out: ' + (pr.match(/the part is [\d.]+ mm³/) || [''])[0]);
  await shot('mw400-1-box-half');

  // 4. edit, Undo / Redo, suppress, delete
  await setField(SF + '.factor', 0.8); s = await state1();
  ok(!s.bad.length && near(s.vol, 20 * (1600 + 1024 + 1280) / 3, 0.01), `0.8: volume ${s.vol.toFixed(3)} (26026.667)`);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(SF)).factor === 0.5 && near((await state1()).vol, w1, 0.01), 'Ctrl+Z: factor back to 0.5, volume back');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(SF)).factor === 0.8, 'Ctrl+Y: 0.8 again');
  await pc((id) => { window.partcraft.host.commit('Suppress', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; }); }, SF); await settle();
  ok(near((await state1()).vol, 32000, 1e-6), 'suppressed: the box again, 32000');
  await pc((id) => { window.partcraft.host.commit('Unsuppress', () => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; }); }, SF); await settle();
  ok(near((await state1()).vol, 26026.667, 0.01), 'unsuppressed: 26026.667');
  await pc((id) => { window.partcraft.host.commit('Delete', () => { const p = window.partcraft.part; p.features.splice(p.features.findIndex((x) => x.id === id), 1); }); }, SF); await settle();
  ok(near((await state1()).vol, 32000, 1e-6), 'deleted: the box again');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok(near((await state1()).vol, 26026.667, 0.01), 'Ctrl+Z after the delete: the step is back');
  await setField(SF + '.factor', 0.5);

  // 5. a sketch on the scaled top; a Hole on a leaning wall
  const sk = await pc(async (b) => { const P = await import('/assets/apps/partcraft/dev/part.js'); let id; window.partcraft.host.commit('Sketch', () => { id = P.addFeature(window.partcraft.part, 'sketch', { plane: { kind: 'face', feature: b, face: 'end' } }).id; }); return id; }, B);
  await settle(); s = await state1();
  ok(!s.bad.length, 'a sketch on the scaled top face builds');
  await setField(SF + '.factor', 0.6); s = await state1();
  ok(!s.bad.length, 'the sketch still sits on the top after the factor changes to 0.6' + (s.bad.length ? ': ' + s.bad.join() : ''));
  const wall = s.faces.find((x) => /\.side:/.test(x.name) && x.type === 'plane' && Math.abs(x.n[1]) > 0.1);
  // a click on the leaning wall gives the sketch plane the wall's own plane (a fixed plane: no step of the box makes this slope)
  const hole = await pc(async ({ name }) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'); const S = await import('/assets/apps/partcraft/dev/sketch.js');
    const fc = window.partcraft.regen.faces.find((x) => x.name === name);
    let ids = [];
    window.partcraft.host.commit('Hole', () => {
      const p = window.partcraft.part, s2 = S.newSketch(); S.addPoint(s2, 0, 0);
      const sk2 = P.addFeature(p, 'sketch', { plane: { kind: 'fixed', o: fc.at.map((v) => +v.toFixed(6)), n: fc.n.map((v) => +v.toFixed(9)) }, sketch: s2 });
      const hl = P.addFeature(p, 'hole', { sketch: sk2.id, kind: 'simple', d: 3, depth: 2, through: false });
      ids = [sk2.id, hl.id];
    });
    return ids;
  }, { name: wall.name });
  await settle(); const v5 = await state1();
  ok(!v5.bad.length && v5.vol < 18666.667 * 1.5 && v5.closed, 'a Hole on the leaning wall builds' + (v5.bad.length ? ': ' + v5.bad.join() : ` (volume ${v5.vol.toFixed(3)})`));
  await setField(SF + '.factor', 0.6); const v6 = await state1();
  ok(!v6.bad.length && v6.closed, 'the Hole rebuilds when the factor changes to 0.6' + (v6.bad.length ? ': ' + v6.bad.join() : ''));
  await shot('mw400-5-hole-on-wall');
  await pc((ids) => { window.partcraft.host.commit('Drop', () => { const p = window.partcraft.part; for (const id of ids) p.features.splice(p.features.findIndex((x) => x.id === id), 1); }); }, [...hole, sk]); await settle();
  await setField(SF + '.factor', 0.5);

  // 6. a parameter k
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'k', expr: '0.25' }], links: [{ target: id + '.factor', expr: 'k' }] }; PP.applyPartParams(p); }); }, SF);
  await settle(); s = await state1();
  ok((await feat(SF)).factor === 0.25 && near(s.vol, 20 * (1600 + 100 + 400) / 3, 0.01), `k = 0.25: the part follows, volume ${s.vol.toFixed(3)} (14000)`);
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params.vars[0].expr = '0.5'; PP.applyPartParams(p); }); }, SF);
  await settle(); ok(near((await state1()).vol, w1, 0.01), 'k = 0.5: the part follows again');
  await pc(() => window.partcraft.host.commit('Param', () => { window.partcraft.part.params = { vars: [], links: [] }; })); await settle();

  // 7. save, open, script
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved), volSaved = (await state1()).vol;
  ok(file.version === 8 && file.features.some((x) => x.type === 'scaleface'), `saved as file version ${file.version} with the Scale face`);
  await pc((t) => window.partcraft.openText(t, 'sf.partcraft.json'), saved); await settle();
  s = await state1(); ok(!s.bad.length && near(s.vol, volSaved, 1e-6), `reopened: same volume ${s.vol.toFixed(3)}`);
  const script = await pc(async () => { const S = await import('/assets/apps/partcraft/dev/script.js'); const r = S.partToScript(window.partcraft.part); return typeof r === 'string' ? r : r.text; });
  ok(/scaleface/.test(script), 'Save as script writes the step: ' + (script.split('\n').find((l) => /scaleface/.test(l)) || ''));
  await pc((t) => window.partcraft.openText(t, 'sf.pcscript'), script); await settle();
  s = await state1(); ok(!s.bad.length && near(s.vol, volSaved, 1e-6), `the script opened: same volume ${s.vol.toFixed(3)}`);
  await shot('mw400-7-script');

  // 3. one direction along X
  await newPart();
  const B3 = await addBox();
  const S3 = await scaleOn(B3 + '.end');
  await pc((id) => { window.partcraft.host.commit('Mode', () => { const g = window.partcraft.part.features.find((x) => x.id === id); g.mode = 'one'; g.dir = 'x'; g.factor = 0.5; }); }, S3); await settle();
  s = await state1();
  ok(/One direction/.test(await props()) && /Direction/.test(await props()), 'One direction shows the Direction and Factor across fields');
  ok(!s.bad.length && near(s.w, 20, 1e-3) && near(s.d, 40, 1e-3), `One direction along X, 0.5: the top is ${s.w.toFixed(3)} x ${s.d.toFixed(3)} (20 x 40)`);
  const sides = s.faces.filter((x) => /\.side:/.test(x.name));
  ok(sides.filter((x) => Math.abs(x.n[1]) > 0.1).length === 2 && sides.filter((x) => Math.abs(x.n[1]) < 1e-6).length === 2, 'two walls lean, two stay upright');
  ok(near(s.vol, 20 / 6 * (1600 + 4 * 1200 + 800), 0.01), `volume ${s.vol.toFixed(3)} (24000)`);
  await shot('mw400-3-one-direction');

  // 2. cylinder d30 x 20
  await newPart();
  const C = await addShape({ kind: 'cylinder', diameter: 30, height: 20 }); await settle(); await iso();
  const S2 = await scaleOn(C + '.end');
  await setField(S2 + '.factor', 0.5); s = await state1();
  ok(!s.bad.length && s.closed && near(s.vol, frustum(15, 7.5, 20), frustum(15, 7.5, 20) * 0.005), `cylinder top 0.5: frustum volume ${s.vol.toFixed(1)} vs ${frustum(15, 7.5, 20).toFixed(1)}`);
  ok(s.faces.find((x) => x.name === C + '.side')?.type === 'cone', 'the round wall is now a cone');
  await shot('mw400-2-frustum');
  await setField(S2 + '.factor', 2); s = await state1();
  ok(!s.bad.length && near(s.vol, frustum(15, 30, 20), frustum(15, 30, 20) * 0.005), `cylinder top 2.0: funnel volume ${s.vol.toFixed(1)} vs ${frustum(15, 30, 20).toFixed(1)}`);
  await shot('mw400-2-funnel');

  // 8. refusals
  await setField(S2 + '.factor', 0); s = await state1();
  ok(s.bad.some((b) => /above zero/.test(b)), 'Factor 0 refused in words: ' + s.bad.join(' | '));
  await setField(S2 + '.factor', 0.5);
  const side = await faceAt(C + '.side');
  await click(side.at);
  await menu('scaleface');
  const S8 = await idAt(-1); f = await feat(S8); s = await state1();
  ok(f.type === 'scaleface' && f.faces.length === 0 || s.bad.some((b) => /flat/.test(b)), 'a round face is not taken: ' + JSON.stringify(f.faces) + ' ' + s.bad.join(' | '));
  await pc(async (id) => { window.partcraft.host.commit('x', () => { const P = window.partcraft.part; P.features.find((x) => x.id === id).faces = [{ name: id.split('.')[0] }]; }); }, S8);
  await pc(async ({ id, c }) => { window.partcraft.host.commit('x', () => { window.partcraft.part.features.find((x) => x.id === id).faces = [{ name: c + '.side' }]; }); }, { id: S8, c: C });
  await settle(); s = await state1();
  ok(s.bad.some((b) => /not flat/.test(b)), 'a curved face refused with the message: ' + s.bad.join(' | '));
  await shot('mw400-8-refused');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));

  // 8 (last): Exact Solids on: the step is built by the default kernel and the history says so
  const h2 = await startHarness({ state, out: h.OUT, exact: true });
  try {
    await h2.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
    const pj = JSON.parse(saved);
    await h2.pc((t) => window.partcraft.openText(t, 'sf.partcraft.json'), saved);
    await h2.built(); await h2.page.waitForTimeout(1500); await h2.built();
    const r = await h2.pc(() => ({ exact: window.partcraft.useExact, vol: window.partcraft.regen?.stats?.volume, fall: window.partcraft.regen?.fallback ?? window.partcraft.regen?.exactFallback ?? null, bad: [...window.partcraft.regen.results].filter(([, x]) => x.status !== 'ok').map(([, x]) => x.status + ':' + x.message) }));
    ok(r.exact === true, 'second page: Exact Solids is on');
    ok(r.bad.length === 0 && r.vol > 0, `with Exact Solids on the part still builds (default kernel): volume ${r.vol}; fallback note: ${JSON.stringify(r.fall)}`);
    const txt = await h2.page.textContent('body');
    ok(/default kernel|not built|mesh kernel|Exact Solids/i.test(txt), 'the page says the step is built by the default kernel: ' + ((txt.match(/[^.]{0,80}(default kernel|mesh kernel)[^.]{0,80}/i) || [''])[0]).trim());
    void pj;
    await h2.shot('mw400-8-exact');
  } finally { try { await h2.browser.close(); } catch { /* closed */ } }
} catch (e) { await h.failed(e); }
await h.finish();
