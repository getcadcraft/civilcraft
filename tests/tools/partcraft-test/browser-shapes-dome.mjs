#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
// gpu-with: public_html/assets/apps/partcraft/dev
 * browser-shapes-dome.mjs — 0.16 MW.1138 on the lab page (/lab/partcraft): the Dome shape. Features > More > Dome on the top plane:
 * diameter 40, height 20, Form Part of a sphere (a hemisphere, volume just under 16 755.2); height 10 (6 806.8); height 25 refused in
 * words naming the other form; Half ellipsoid, height 30 (25 132.7); on a box 60 x 60 x 10's top face Cut (a dish), Add (a boss), New;
 * the height arrow dragged, a parameter on both sizes, Undo / Redo, save (file version 157) and open again.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1138 --lab --timeout 300 -- tools/partcraft-test/browser-shapes-dome.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw1138/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const stats = () => pc(() => { const r = window.partcraft.regen; return { vol: r.stats?.volume, faces: r.stats?.faces, bbox: r.stats?.bbox, bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([id, x]) => id + ':' + x.status + ':' + (x.message || '')), names: r.faces.map((f) => f.name) }; });
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const shape = async (kind) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="shape-${kind}"]`); await settle(); };
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const pick = async (label, value) => { await page.locator('[data-props] select').filter({ has: page.locator('option', { hasText: label }) }).first().selectOption(value); await settle(); };
const status = () => page.textContent('[data-status]');
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const HEMI = 2 / 3 * Math.PI * 8000, SLICE = Math.PI * 10 * (3 * 400 + 100) / 6, HALF = 2 / 3 * Math.PI * 400 * 30;
try {
  console.log('\n== MW.1138 Dome shape');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="shape-"]', (b) => b.map((x) => ({ n: x.textContent.trim(), t: x.title })));
  const dm = items.find((x) => x.n === 'Dome');
  ok(!!dm && /Dome feature/.test(dm.t), 'Features > More lists Dome; its tooltip points to the Dome feature: ' + dm?.t);
  await page.click('.pc-tools [data-features-menu] summary');
  // 1. the hemisphere
  await shape('dome');
  const D = await idAt(0); let f = await feat(D), s = await stats();
  ok(f.type === 'shape' && f.kind === 'dome' && f.form === 'sphere' && f.diameter === 40 && f.height === 20 && f.plane.name === 'top', `Dome added on the ${f.plane?.name} plane: ${f.diameter} x ${f.height}, form ${f.form}`);
  ok(!s.bad.length && s.vol < HEMI && near(s.vol, HEMI, HEMI * 0.006) && s.faces === 2, `hemisphere: volume ${s.vol?.toFixed(2)} just under ${HEMI.toFixed(2)} (64 facets), ${s.faces} faces: ${s.names.join(' ')}`);
  ok(near(s.bbox.min[1], 0, 1e-6) && near(s.bbox.max[1], 20, 1e-6), `stands on the plane, flat side down: height ${s.bbox.min[1].toFixed(3)} to ${s.bbox.max[1].toFixed(3)}`);
  const props = await page.textContent('[data-props]');
  ok(/Form/.test(props) && /Part of a sphere/.test(props) && /Base diameter/.test(props) && /Height/.test(props) && /Exact volume/.test(props), 'Properties shows Form, Base diameter, Height and the exact volume');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
  await shot('mw1138-1-hemisphere');
  // 2. a slice, and the refusal
  await setField(D + '.height', 10); s = await stats();
  ok(!s.bad.length && s.vol < SLICE && near(s.vol, SLICE, SLICE * 0.006), `height 10: volume ${s.vol.toFixed(2)} just under ${SLICE.toFixed(2)}`);
  await setField(D + '.height', 25); const st = await status(); f = await feat(D);
  ok(f.height === 10 && /half its diameter/i.test(st) && /Half ellipsoid/.test(st), 'height 25 refused in words, the part keeps 10: ' + st);
  // 3. half ellipsoid
  await pick('Part of a sphere', 'ellipsoid'); await setField(D + '.height', 30); f = await feat(D); s = await stats();
  ok(f.form === 'ellipsoid' && f.height === 30 && !s.bad.length && s.vol < HALF && near(s.vol, HALF, HALF * 0.006), `Half ellipsoid, height 30: volume ${s.vol?.toFixed(2)} just under ${HALF.toFixed(2)}`);
  await pick('Half ellipsoid', 'sphere'); f = await feat(D);
  ok(f.form === 'ellipsoid' && /half its diameter/i.test(await status()), 'back to Part of a sphere at height 30 is refused in words; the form stays');
  await shot('mw1138-3-ellipsoid');
  // Undo / Redo
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle(); f = await feat(D);
  ok(f.height === 10, 'Ctrl+Z: height back to 10 (form is still Half ellipsoid: ' + f.form + ')');
  await page.keyboard.press('Control+y'); await settle(); ok((await feat(D)).height === 30, 'Ctrl+Y: 30 again');
  // 5. the arrow
  await page.click(`.pc-tree [data-id="${D}"]`); await page.waitForTimeout(300);
  const grip = () => pc(() => window.partcraft.handles.group.children.at(-1).position.toArray());
  const hv = await pc(() => { const hd = window.partcraft.handles; return hd && hd.h ? { key: hd.h.key, value: hd.h.value, dir: hd.h.dir } : null; });
  ok(hv && hv.key === 'height' && hv.value === 30, 'the size arrow drags the height: ' + JSON.stringify(hv));
  const g0 = await grip(), [gx, gy] = await toPage(g0);
  await page.mouse.move(gx, gy); await page.mouse.down();
  for (let i = 1; i <= 5; i++) { const [x, y] = await toPage(g0.map((v, k) => v + hv.dir[k] * i)); await page.mouse.move(x, y, { steps: 2 }); }
  await built(); await page.mouse.up(); await settle(); f = await feat(D);
  ok(f.height === 35, `dragging the arrow 5 further: height ${f.height}`);
  await page.keyboard.press('Control+z'); await settle(); ok((await feat(D)).height === 30, 'the drag is one Undo step');
  // parameters on both sizes
  await pc(async (id) => { const PP = await import('/assets/apps/partcraft/dev/params-part.js'); window.partcraft.host.commit('Param', () => { const p = window.partcraft.part; p.params = { vars: [{ name: 'w', expr: '50' }, { name: 'ht', expr: '12' }], links: [{ target: id + '.diameter', expr: 'w' }, { target: id + '.height', expr: 'ht' }] }; PP.applyPartParams(p); }); }, D);
  await settle(); f = await feat(D); s = await stats();
  ok(f.diameter === 50 && f.height === 12 && !s.bad.length, `diameter and height take a parameter: ${f.diameter} x ${f.height}, volume ${s.vol.toFixed(1)}`);
  // save, open again
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 157 && file.features[0].kind === 'dome' && file.features[0].form === 'ellipsoid', `saved as file version ${file.version} with the dome (form ${file.features[0].form})`);
  const vSaved = s.vol;
  await newPart(); await settle(); await pc((t) => window.partcraft.openText(t, 'dome.partcraft.json'), saved); await settle(); s = await stats();
  ok(!s.bad.length && near(s.vol, vSaved, 1e-6), `opened again: the same shape, volume ${s.vol.toFixed(2)}`);
  // the part script
  const script = await pc(async () => { const S = await import('/assets/apps/partcraft/dev/script.js'); const r = S.partToScript(window.partcraft.part); const text = typeof r === 'string' ? r : r.text; const b = S.scriptToPart(text); const bp = b.part || b; const g = bp.features.find((x) => x.type === 'shape'); return { text, kind: g?.kind, form: g?.form, d: g?.diameter, hh: g?.height }; });
  ok(/kind dome/.test(script.text) && script.kind === 'dome' && script.form === 'ellipsoid', 'a part script shows the dome as a step and reads it back: ' + script.text.split('\n').filter((l) => /kind|form|diameter|height/.test(l)).map((l) => l.trim()).join(' | '));
  // 4. on the top face of a box
  await newPart(); await settle(); await shape('box');
  const bx = await idAt(0);
  await setField(bx + '.length', 60); await setField(bx + '.width', 60); await setField(bx + '.height', 10);
  s = await stats(); ok(s.vol === 36000, 'box 60 x 60 x 10: volume ' + s.vol);
  await pc((b) => { const p = window.partcraft; p.host.commit('Dome', () => window.partcraft.P.addFeature(p.part, 'shape', { kind: 'dome', diameter: 30, height: 8, op: 'cut', plane: { kind: 'face', feature: b, face: 'end' } })); }, bx);
  await settle(); const dx = await idAt(1); s = await stats();
  const dish = Math.PI * 8 * (3 * 225 + 64) / 6;
  ok(!s.bad.length && s.vol < 36000 && near(s.vol, 36000 - dish, dish * 0.01), `Cut on the top face: a dish, volume ${s.vol.toFixed(2)} vs ${(36000 - dish).toFixed(2)}`);
  await page.click(`.pc-tree [data-id="${dx}"]`); await page.waitForTimeout(250);
  await shot('mw1138-4-dish');
  await pick('Cut', 'add'); s = await stats();
  ok(!s.bad.length && near(s.vol, 36000 + dish, dish * 0.01), `Operation Add: a boss, volume ${s.vol.toFixed(2)} vs ${(36000 + dish).toFixed(2)}`);
  await shot('mw1138-4-boss');
  await pick('Add', 'new'); s = await stats(); f = await feat(dx);
  ok(f.op === 'new', 'Operation New body is accepted on the page (' + (s.bad[0] || 'no failing step') + ')');
  await pick('New body', 'add');
  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ' (429 lines from the Library excused)'));
} catch (e) { await h.failed(e); }
await h.finish();
