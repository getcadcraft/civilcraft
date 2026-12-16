#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw664-home-view.mjs — MW.664 on https://getcadcraft.com/lab/partcraft, the mesh kernel, real keys and clicks:
 * set a home view, save, open the file again, Home and the house button, reset; roll and Level view; an assembly.
 *   tools/gpu-remote/run.sh --session mw664 --lab -- tools/partcraft-test/browser-mw664-home-view.mjs
 *   node tools/partcraft-test/browser-mw664-home-view.mjs      (here)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw664/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 600) => page.waitForTimeout(ms);
const load = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await pc(() => window.partcraft.built()); await wait(); };
const cam = () => pc(() => { const c = window.partcraft.view.camState(); const d = c.target.map((x, i) => x - c.eye[i]), l = Math.hypot(...d); return { dir: d.map((x) => x / l), up: c.up, target: c.target, half: c.half }; });
const off = (a, b) => Math.max(...a.dir.map((x, i) => Math.abs(x - b.dir[i])), ...a.up.map((x, i) => Math.abs(x - b.up[i])), ...a.target.map((x, i) => Math.abs(x - b.target[i])) , Math.abs(a.half - b.half) / a.half);
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;
const status = () => pc(() => document.querySelector('[data-status]')?.textContent || '');
const canvas = () => pc(() => window.partcraft.view.canvas.focus());
const key = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(k); await wait(); };
const cubeMenu = async (act) => {
  const svg = await page.$('.cc-vc svg'); const r = await svg.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  await page.waitForSelector('.pc-cube-menu', { timeout: 5000 });
  if (!act) return;
  await page.click(`.pc-cube-menu [data-home-act="${act}"]`); await wait();
};
const save = async () => { await canvas(); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.keyboard.press('Control+s')]); const p = path.join(OUT, '..', dl.suggestedFilename()); await dl.saveAs(p); return p; };
const openFile = async (p) => { await pc(({ t, n }) => window.partcraft.openText(t, n), { t: fs.readFileSync(p, 'utf8'), n: path.basename(p) }); await pc(() => window.partcraft.built()); await wait(1500); };
const house = async () => { await page.click('[data-vc-home]'); await wait(); };
const orbit = async () => { await canvas(); await key('ArrowLeft', 4); await key('ArrowUp', 2); await key('+', 2); };

try {
  await load();
  console.log('machine: ' + await machine(page));
  await page.click('[data-hint-sample]'); await pc(() => window.partcraft.built()); await wait(1500);
  ok((await pc(() => window.partcraft.part.features.length)) > 0, 'the sample part is open');
  const iso = await cam();

  console.log('\n== set as home view, save, open again');
  await orbit();
  const mine = await cam();
  ok(off(mine, iso) > 0.1, 'turned and zoomed to a view of my own');
  await cubeMenu(); await page.screenshot({ path: path.join(OUT, 'menu.png') }); await page.keyboard.press('Escape');
  ok(!(await page.$('.pc-cube-menu')), 'Escape closes the cube menu');
  await cubeMenu('set');
  ok(/Home view set/.test(await status()), 'status: ' + await status());
  ok(!!(await pc(() => window.partcraft.part.homeView?.cam)), 'the part has a home view');
  const file = await save();
  ok(!!JSON.parse(fs.readFileSync(file, 'utf8')).homeView?.cam, 'the saved file holds homeView');
  await load();
  await openFile(file);
  ok(off(await cam(), mine) < 1e-3, `opened again (after a reload): it opens at the home view (off ${off(await cam(), mine).toExponential(1)})`);
  await page.screenshot({ path: path.join(OUT, 'opened.png') });
  await canvas(); await key('ArrowRight', 5);
  ok(off(await cam(), mine) > 0.1, 'turned away');
  await canvas(); await key('Home');
  ok(off(await cam(), mine) < 1e-3, 'Home key goes there: ' + await status());
  await canvas(); await key('ArrowRight', 3); await house();
  ok(off(await cam(), mine) < 1e-3, 'house button goes there');
  ok(/saved with this design/.test(await page.getAttribute('[data-vc-home]', 'data-bs-title') || await page.getAttribute('[data-vc-home]', 'title') || ''), 'house button tooltip names the saved view');

  console.log('\n== roll and level');
  const before = await cam();
  await canvas(); await key('Alt+ArrowRight', 3);
  const rolled = await cam();
  ok(Math.abs(angle(before.up, rolled.up) - 45) < 0.05 && angle(before.dir, rolled.dir) < 0.05, `Alt+Right three times: rolled ${angle(before.up, rolled.up).toFixed(3)}°`);
  ok(Math.abs(rolled.half - before.half) < 1e-9 * before.half + 1e-9, 'same zoom');
  ok(page.url().endsWith('/lab/partcraft'), 'the browser did not go Back');
  await page.screenshot({ path: path.join(OUT, 'rolled.png') });
  await cubeMenu('level');
  const lev = await cam();
  ok(angle(lev.up, before.up) < 0.05 && angle(lev.dir, before.dir) < 0.05, `Level view: upright, same viewpoint (up off ${angle(lev.up, before.up).toExponential(1)}°)`);
  await canvas(); await key('Alt+ArrowLeft');
  ok(Math.abs(angle((await cam()).up, lev.up) - 15) < 0.05, 'Alt+Left rolls 15° the other way');
  await cubeMenu('level');
  await pc(() => window.partcraft.view.view('top')); await wait();
  const top = await cam();
  await cubeMenu('level');
  ok(/straight down or up/.test(await status()) && off(await cam(), top) < 1e-9, 'looking straight down: refused and said');

  console.log('\n== roll step setting');
  await page.click('[data-settings-open]'); await page.waitForSelector('dialog[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]');
  ok((await page.$eval('#pcRollStep', (e) => e.value)) === '15', 'Settings has Roll step, 15° at the start');
  await page.$eval('#pcRollStep', (e) => { e.value = '30'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.click('dialog[data-app-settings] button[type="submit"].btn-plot'); await wait();
  await pc(() => window.partcraft.view.view('front')); await wait();
  const fr = await cam(); await canvas(); await key('Alt+ArrowRight');
  ok(Math.abs(angle(fr.up, (await cam()).up) - 30) < 0.05 && (await cam()).up[0] < -0.4, 'step 30°; Alt+Right turns the picture clockwise');
  await pc(() => localStorage.removeItem('partcraft.settings'));

  console.log('\n== reset');
  await cubeMenu('reset');
  ok(!(await pc(() => window.partcraft.part.homeView)), 'reset: no home view. ' + await status());
  await canvas(); await key('Home');
  const again = await cam();
  ok(angle(again.dir, iso.dir) < 0.05 && angle(again.up, iso.up) < 0.05, 'Home is isometric again');
  await canvas(); await page.keyboard.press('Control+z'); await wait(1200);
  ok(!!(await pc(() => window.partcraft.part.homeView)), 'Undo brings the home view back');

  console.log('\n== the commands in the menus');
  for (const c of ['view-home', 'view-home-set', 'view-home-reset', 'view-roll-left', 'view-roll-right', 'view-level']) ok(await pc((c) => !!document.querySelector(`.pc-tools [data-cmd="${c}"], [data-cmd="${c}"]`), c), 'menu button ' + c);
  await load();
  await openFile(file);
  await orbit();
  const named = await cam();
  await pc(() => document.querySelector('[data-cmd="view-save"]').click());
  await page.waitForSelector('[data-view-name]'); await page.fill('[data-view-name]', 'Detail'); await page.press('[data-view-name]', 'Enter'); await wait();
  await pc(() => document.querySelector('[data-view-more]').click()); await wait(200);
  await pc(() => document.querySelector('[data-view-act="home"]').click()); await wait();
  ok((await pc(() => window.partcraft.part.homeView?.view)) === 'v1', 'a saved view as home view: ' + await status());
  const file2 = await save();
  await load(); await openFile(file2);
  ok(off(await cam(), named) < 1e-3, 'opens at the saved view set as home');

  console.log('\n== assembly');
  await pc(() => document.querySelector('[data-cmd="asm-new"]').click());
  await page.waitForFunction(() => window.partcraft.mode === 'assembly', null, { timeout: 20000 }); await wait(2000);
  const aiso = await cam();
  await orbit();
  const amine = await cam();
  await cubeMenu('set');
  const afile = await save();
  ok(!!JSON.parse(fs.readFileSync(afile, 'utf8')).homeView?.cam, 'the assembly file holds homeView: ' + path.basename(afile));
  await load(); await openFile(afile); await wait(1500);
  ok((await pc(() => window.partcraft.mode)) === 'assembly' && off(await cam(), amine) < 1e-3, `the assembly opens at its home view (off ${off(await cam(), amine).toExponential(1)})`);
  await page.screenshot({ path: path.join(OUT, 'assembly.png') });
  await canvas(); await key('ArrowRight', 5); await canvas(); await key('Home');
  ok(off(await cam(), amine) < 1e-3, 'assembly: Home goes there');
  await canvas(); await key('Alt+ArrowRight', 3);
  ok(Math.abs(angle(amine.up, (await cam()).up) - 45) < 0.05, 'assembly: rolled 45°');
  await cubeMenu('level'); ok(angle((await cam()).dir, amine.dir) < 0.05, 'assembly: level, same viewpoint');
  await cubeMenu('reset'); await canvas(); await key('Home');
  ok(angle((await cam()).dir, aiso.dir) < 0.05, 'assembly: reset, Home is isometric');
} catch (err) {
  fail++; console.log('  FAIL ' + err.stack);
  await page.screenshot({ path: path.join(OUT, 'failure.png') }).catch(() => {});
}
console.log('problems: ' + (problems.length ? problems.join('\n  ') : 'none'));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
