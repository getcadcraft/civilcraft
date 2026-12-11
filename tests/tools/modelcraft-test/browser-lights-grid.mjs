#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-lights-grid.mjs — ModelCraft's lamp editor in the shared property grid (0.8 PANEL-COMPACT; assets/js/app-propgrid.js,
 * modelcraft.js renderLights). A spot lamp is added through the model and selected; then through the real panel: the rows by lamp kind
 * (spot: angle; area: width and depth), brightness, colour (picker row and the preset buttons), lengths read in the model's units
 * (a bad length is refused with the app's words and the box goes back), one undo step per edit, no console errors.
 *
 *   node tools/modelcraft-test/browser-lights-grid.mjs [--shots <dir>]
 * Signs in with the MarkupCraft test admin (tools/markupcraft-test/admin.php; disabled again at the end).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/markupcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const dc = (fn, arg) => page.evaluate(fn, arg);
const row = (id) => page.locator(`[data-light-edit] [data-pg-row="${id}"]`);
const lamp = () => dc(() => JSON.parse(JSON.stringify([...window.modelcraft.model.lights.values()][0])));
const add = (o) => dc((o) => { const mc = window.modelcraft; const id = mc.model.change('test lamp', (m) => m.addLight(o), []); mc.host.changed(); mc.host.lightPlaced(id); return id; }, o);

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(`${BASE}/lab/modelcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('cc-propgrid:modelcraft:light'); } catch {} });
  ok(await dc(() => !!window.ccPropGrid), 'the shell loads the property grid (manifest "propgrid")');

  await add({ kind: 'spot', p: [1, 1, 2], dir: [0, 0, -1], color: '#ffd2a1', lumens: 800, angle: 40, size: [0.1, 0.1] });
  // the shell folds the right panel's sections (af-collapsed) until their heading is clicked
  if (!(await page.locator('[data-light-edit] .pg').first().isVisible())) await page.click('#mc-lights-h');
  await page.waitForSelector('[data-light-edit] .pg');
  const ids = await page.$$eval('[data-light-edit] [data-pg-row]', (e) => e.map((x) => x.getAttribute('data-pg-row')));
  ok(['lumens', 'color', 'angle', 'b', 'x', 'y', 'z'].every((i) => ids.includes(i)) && !ids.includes('w'), 'a spot lamp: brightness, colour, angle, bulb size and position rows: ' + ids.join(','));

  await row('lumens').fill('1600'); await row('lumens').press('Tab');
  ok((await lamp()).lumens === 1600, 'brightness 1600');
  await row('angle').fill('55'); await row('angle').press('Tab');
  ok((await lamp()).angle === 55, 'angle 55');
  await row('x').fill('2m'); await row('x').press('Tab');
  const lx = (await lamp()).p[0];
  ok(Math.abs(lx - 2) < 1e-6, 'x typed as 2m moves the lamp to 2 m (x = ' + lx + ')');
  const zBefore = (await lamp()).p[2];
  await row('z').fill('not a length'); await row('z').press('Tab');
  ok(Math.abs((await lamp()).p[2] - zBefore) < 1e-9 && /\S/.test(await dc(() => document.querySelector('[data-msg]')?.textContent || '')), 'a bad length is refused with the app\'s words and the lamp is unchanged: ' + (await dc(() => document.querySelector('[data-msg]')?.textContent || '')).slice(0, 50));
  ok(await row('z').inputValue() !== 'not a length', 'the box goes back to the real value');
  await page.locator('[data-light-edit] .mc-light-presets button').nth(2).click();
  ok((await lamp()).color === '#eef3ff', 'a preset button (cool) sets the colour');
  await row('color').evaluate((e) => { e.value = '#336699'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  ok((await lamp()).color === '#336699', 'the colour row sets the colour');
  await dc(() => window.modelcraft.model.undo?.());
  ok((await lamp()).color !== '#336699', 'Undo takes the last edit back (one step)');

  // an area lamp has width and depth instead of a bulb size
  await add({ kind: 'area', p: [0, 0, 2.4], dir: [0, 0, -1], color: '#fff1dc', lumens: 2000, angle: 60, size: [0.6, 0.6] });
  await page.waitForSelector('[data-light-edit] [data-pg-row="w"]');
  const ids2 = await page.$$eval('[data-light-edit] [data-pg-row]', (e) => e.map((x) => x.getAttribute('data-pg-row')));
  ok(ids2.includes('w') && ids2.includes('d') && !ids2.includes('b') && !ids2.includes('angle'), 'an area lamp: width and depth, no bulb size or angle: ' + ids2.join(','));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'modelcraft-light-grid.png') });
  await page.click('[data-light-delete]');
  ok(await dc(() => window.modelcraft.model.lights.size) === 1, 'Delete removes the selected lamp');

  // ---- MW.597: spotlight beams seen in the 3D view (Show beams, Haze) ----
  await dc(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    m.change('beam floor', (mm) => {
      for (const id of [...mm.lights.keys()]) mm.deleteLight(id);
      M.addPolygon(mm.root, M.rectPts([-6, -6, 0], [1, 0, 0], [0, 1, 0], 12, 12));
      M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 0.1);   // a slab: a bare flat face has no mesh to hit
      for (const f of mm.root.faces.values()) f.color = '#4a4f56';
      mm.addLight({ kind: 'spot', p: [-2, 0, 3], dir: [0, 0, -1], color: '#ff0000', lumens: 800, angle: 30, size: [0.1, 0.1] });
      mm.addLight({ kind: 'spot', p: [2, 0, 3], dir: [0, 0, -1], color: '#ffffff', lumens: 800, angle: 30, size: [0.1, 0.1] });
    },['root']);
    mc.cam.set({ ...mc.cam.toJSON(), eye: [0, -9, 5], target: [0, 0, 1], persp: true });
    mc.host.changed(); mc.view.invalidate();
  });
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await dc(() => { const mc = window.modelcraft; mc.cam.set({ ...mc.cam.toJSON(), eye: [0, -9, 5], target: [0, 0, 1], persp: true, up: null }); mc.view.invalidate(); });
  await page.waitForTimeout(400);
  const grab = () => dc(() => {
    const mc = window.modelcraft, v = mc.view; v.draw();
    const c = document.createElement('canvas'); c.width = v.gl.width; c.height = v.gl.height;
    const g = c.getContext('2d'); g.drawImage(v.gl, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, vp = mc.cam.viewProj(), dpr = c.width / v.gl.clientWidth;
    const at = (p) => { const s = mc.cam.project(p, vp), x = Math.round(s[0] * dpr), y = Math.round(s[1] * dpr), o = (y * c.width + x) * 4; return [d[o], d[o + 1], d[o + 2]]; };
    return { w: c.width, h: c.height, px: Array.from(d), red: at([-2, 0, 1.2]), white: at([2, 0, 1.2]), floor: at([-5, 4, 0]) };
  });
  const diff = (a, b) => { let n = 0, sum = 0; for (let i = 0; i < a.px.length; i += 4) { const e = Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]); if (e > 12) { n++; sum += e; } } return { n, sum }; };
  const off = await grab();
  await page.locator('[data-beams-on]').check();
  ok(await dc(() => window.modelcraft.model.beams?.on === true), 'Show beams ticked: the file has beams on');
  await page.waitForTimeout(300);
  const on = await grab();
  ok(on.red[1] < off.red[1] - 8 && on.red[0] - on.red[1] > off.red[0] - off.red[1] + 8, `a red beam shows where it should: pixel ${off.red} -> ${on.red}`);
  ok(on.white.some((v, i) => Math.abs(v - off.white[i]) >= 3) && Math.abs(on.white[0] - on.white[2]) < 12, `the white beam changes the picture and stays neutral: ${off.white} -> ${on.white}`);
  ok(on.white.every((v) => v < 250) && on.floor.join() === off.floor.join(), `the floor shows through (white beam ${on.white}, far floor unchanged ${on.floor})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'modelcraft-beams.png') });
  const d30 = diff(off, on);
  const l0 = [...(await dc(() => [...window.modelcraft.model.lights.keys()]))][0];
  await dc((id) => { const mc = window.modelcraft; mc.model.change('wider', (m) => m.setLight(id, { angle: 90 }), []); mc.host.changed(); }, l0);
  await page.waitForTimeout(300);
  const d90 = diff(off, await grab());
  ok(d90.n > d30.n * 1.2, `Beam 30 -> 90 widens the cone at once (changed pixels ${d30.n} -> ${d90.n})`);
  await page.locator('[data-beams-haze]').evaluate((e) => { e.value = '0'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(300);
  ok(diff(off, await grab()).n === 0, 'Haze 0: the beams are gone');
  await page.locator('[data-beams-haze]').evaluate((e) => { e.value = '100'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(300);
  const d100 = diff(off, await grab());
  ok(d100.sum > d90.sum * 1.3, `Haze 100 is stronger than 40 (summed change ${d90.sum} -> ${d100.sum})`);
  // a spotlight turning (what the timeline does each frame): the beam moves
  const before = await grab();
  await dc((id) => { const mc = window.modelcraft; mc.model.setLight(id, { dir: [0.8, 0, -0.6] }); mc.view.invalidate(); }, l0);
  await page.waitForTimeout(300);
  const turned = await grab();
  ok(diff(before, turned).n > 500, 'a lamp turned (as the timeline sets it) moves the beam');
  await dc((id) => { const mc = window.modelcraft; mc.model.setLight(id, { dir: [0, 0, -1] }); mc.view.invalidate(); }, l0);
  // a click through the beam still reaches what is behind it (the beams are not part of any pick)
  ok(await dc(() => { const g = window.modelcraft.view.beamGroup; return !!g && g.children.length === 2 && g.children.every((o) => o.userData.beam); }), 'two beam cones, kept outside the model');
  // Save and reopen; a scene with its own haze
  const saved = await dc(() => window.modelcraft.file().beams);
  ok(saved && saved.on === true && saved.haze === 100, 'the saved file carries beams on and haze 100: ' + JSON.stringify(saved));
  await dc(() => { const mc = window.modelcraft, m = mc.model; const j = JSON.parse(JSON.stringify(m.toJSON())); m.load(j); mc.host.changed(); mc.view.invalidate(); });
  ok(await dc(() => window.modelcraft.model.beams.haze) === 100, 'reopened: Haze is as left');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-beams-haze]').inputValue() === '100' && await page.locator('[data-beams-on]').isChecked(), 'the panel shows what the file has');
  await dc(() => { const m = window.modelcraft.model; const s = window.modelcraft.scene?.() || { name: 'x', cam: window.modelcraft.cam.toJSON(), style: window.modelcraft.view.style, vis: m.captureVis() }; m.scenes.push({ ...s, name: 'Haze 20', vis: { ...s.vis, beams: { on: true, haze: 20, cap: 10 } } }); });
  await dc(() => { const m = window.modelcraft.model, s = m.scenes.at(-1); m.applyVis(s.vis); window.modelcraft.host.changed(); });
  await page.waitForTimeout(300);
  ok(await dc(() => window.modelcraft.model.beams.haze) === 20 && await page.locator('[data-beams-haze]').inputValue() === '20', 'picking a scene with its own haze switches it');
  await page.locator('[data-beams-on]').uncheck();
  ok(await dc(() => window.modelcraft.view.beamGroup === null || window.modelcraft.view.beamGroup === undefined || !window.modelcraft.view.beamGroup.children.length), 'Show beams unticked: no cones');
} finally {
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {}
  await browser.close();
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
