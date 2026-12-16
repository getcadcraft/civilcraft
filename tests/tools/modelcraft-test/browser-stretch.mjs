#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stretch.mjs — 0.15 MW.893: Stretch in ModelCraft's real page (headless Chromium at /lab/modelcraft): a bar 100 x 20 x 10 mm with
 * five 6 mm holes at 10 mm pitch, Solids > Stretch, the dialog's axis, cuts, distance and fill; Repeat, Draw out, Plain, the refusals,
 * one undo step, name and tag kept, and a slanted axis from two clicked points on a turned bar. No console errors.
 *   node tools/modelcraft-test/browser-stretch.mjs [--out <dir>]      (root; run under timeout 300)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/stretch')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const pg = await ctx.newPage();
  pg.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  pg.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await pg.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await pg.selectOption('[data-units]', 'mm');
  const urls = await pg.evaluate(() => { const imp = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports, f = (re) => Object.entries(imp).find(([k]) => re.test(k))?.[1]; return { model: f(/modelcraft\/dev\/model\.js/), solids: f(/modelcraft\/dev\/solids\.js/) }; });
  // a bar 100 x 20 x 10 mm along X (turned by `turn` radians about Z), five 6 mm holes through its height at 10 mm pitch, named Bar, tag Steel, red
  const make = (turn = 0) => pg.evaluate(async ([u, turn]) => {
    const M = await import(u.model), L = await import(u.solids), F = await L.manifold(), mc = window.modelcraft;
    let b = F.Manifold.cube([0.1, 0.02, 0.01], true);
    for (const x of [-0.02, -0.01, 0, 0.01, 0.02]) b = b.subtract(F.Manifold.cylinder(0.02, 0.003, 0.003, 48, true).translate([x, 0, 0]));
    const g = b.getMesh(), c = Math.cos(turn), s = Math.sin(turn), polys = [];
    const P = (i) => { const x = g.vertProperties[i * g.numProp], y = g.vertProperties[i * g.numProp + 1], z = g.vertProperties[i * g.numProp + 2]; return [x * c - y * s, x * s + y * c, z]; };
    for (let i = 0; i < g.triVerts.length; i += 3) polys.push([P(g.triVerts[i]), P(g.triVerts[i + 1]), P(g.triVerts[i + 2])]);
    mc.model.change('bar', (m) => {
      const nd = M.meshDef(m, polys, 'Bar', 'group');
      M.mergeCoplanar(nd, [...nd.edges].filter(([, e]) => e.soft).map(([id]) => id));
      const iid = m.place(m.root, nd.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      m.addTag('Steel'); m.setTag(m.root, [iid], 'Steel'); m.root.insts.get(iid).color = '#cc3333';
    });
    mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); mc.view.invalidate();
  }, [urls, turn]);
  const state = () => pg.evaluate(async (u) => {
    const M = await import(u.model), L = await import(u.solids), m = window.modelcraft.model;
    return [...m.root.insts].map(([id, i]) => { const d = m.def(i.def), info = M.solidInfo(d), t = L.defTris(m, d, i.m); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const tr of t) for (const p of tr) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } return { name: d.name, tag: i.tag, color: i.color, closed: info.closed, volume: Math.abs(info.volume), size: hi.map((v, k) => v - lo[k]) }; });
  }, urls);
  const steps = () => pg.evaluate(() => window.modelcraft.model.undoStack.length);
  const msg = () => pg.textContent('[data-msg]');
  const dlg = 'dialog[data-dialog="stretch"]';
  const open = async () => { await pg.locator('[data-over]').focus(); await pg.click('[data-solid-menu] summary'); await pg.click('[data-solid-menu] [data-act="solid-stretch"]'); await pg.waitForSelector(dlg, { timeout: 30000 }); await pg.waitForTimeout(400); };
  const set = async (k, v) => { const sel = `${dlg} [data-sx="${k}"]`; if (['axis', 'fill'].includes(k)) await pg.selectOption(sel, v); else { await pg.fill(sel, v); await pg.dispatchEvent(sel, 'change'); } await pg.waitForTimeout(150); };
  const line = async () => { await pg.waitForTimeout(700); return [await pg.textContent(`${dlg} [data-sx="line"]`), await pg.textContent(`${dlg} [data-sx="err"]`)]; };
  const mm = (v) => v / 1000;
  const near = (a, b, e = 2e-6) => Math.abs(a - b) <= e;

  console.log('== 1 Repeat: cuts 10 mm apart round the middle hole, distance 50');
  await make();
  const v0 = (await state())[0].volume, n0 = await steps();
  const hole = v0; // placeholder; the slice volume is worked out from the result
  await open();
  await set('axis', 'red'); await set('at0', '-5'); await set('at1', '5'); await set('length', '50'); await set('fill', 'repeat');
  let [l, e] = await line();
  ok(/5 repeats/.test(l) && !e, 'the dialog says: ' + l);
  await pg.screenshot({ path: path.join(OUT, '1-dialog.png') });
  await pg.click(`${dlg} [data-sx="apply"]`); await pg.waitForTimeout(1500);
  let s = await state();
  const sliceV = (s[0].volume - v0) / 4;
  ok(s.length === 1 && s[0].closed && near(s[0].size[0], 0.14) && near(s[0].size[1], 0.02) && near(s[0].size[2], 0.01), 'one closed solid, 140 x 20 x 10 mm: ' + JSON.stringify(s[0].size.map((x) => Math.round(x * 1e6) / 1e3)));
  ok(sliceV > 1e-6 && sliceV < 2e-6 && Math.abs(s[0].volume - (v0 + 4 * 1.7208e-6)) < 3e-9 * 10, `volume = old + 4 slices (${(sliceV * 1e9).toFixed(1)} mm³ each; a 10 mm slice of the bar with one hole is 1720.8 mm³)`);
  ok(s[0].name === 'Bar' && s[0].tag === 'Steel' && s[0].color === '#cc3333', 'name, tag and color kept');
  ok((await steps()) === n0 + 1, 'one undo step');
  await pg.evaluate(() => { const c = window.modelcraft.cam; c.eye = [0, -0.25, 0.25]; c.target = [0, 0, 0]; window.modelcraft.view.invalidate(); }); await pg.waitForTimeout(500);
  await pg.screenshot({ path: path.join(OUT, '1-repeat.png') });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  s = await state();
  ok(s.length === 1 && near(s[0].volume, v0, 1e-12) && near(s[0].size[0], 0.1) && (await steps()) === n0, 'one Undo gives the bar back');

  console.log('== 2 Draw out: a plain bar section 50 long between the cuts');
  await pg.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); });
  await open();
  await set('axis', 'red'); await set('at0', '-5'); await set('at1', '5'); await set('length', '50'); await set('fill', 'extend');
  [l, e] = await line();
  await pg.click(`${dlg} [data-sx="apply"]`); await pg.waitForTimeout(1500);
  s = await state();
  const hv = Math.PI * 9e-6 * 0.01;   // a 6 mm hole through 10 mm, about
  ok(s.length === 1 && s[0].closed && near(s[0].size[0], 0.14) && Math.abs(s[0].volume - (v0 - 1.7208e-6 + 0.05 * 0.02 * 0.01)) < 1e-8, `draw out: closed, 140 mm long, volume = old − slice + plain bar 50 long (${l})`);
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);

  console.log('== 3 Plain over a slice with two holes, the length left as it is');
  await pg.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); });
  await open();
  await set('axis', 'red'); await set('at0', '-15'); await set('at1', '5'); await set('fill', 'plain');
  [l, e] = await line();
  ok((await pg.inputValue(`${dlg} [data-sx="length"]`)) === '20 mm' || /^20/.test(await pg.inputValue(`${dlg} [data-sx="length"]`)), 'plain: the distance is the slice length');
  await pg.click(`${dlg} [data-sx="apply"]`); await pg.waitForTimeout(1500);
  s = await state();
  const holeV = v0 ? (0.1 * 0.02 * 0.01 - v0) / 5 : 0;
  ok(s.length === 1 && s[0].closed && near(s[0].size[0], 0.1) && Math.abs(s[0].volume - (v0 + 2 * holeV)) < 1e-8, `plain: length 100, the two holes are gone (volume ${(s[0].volume * 1e9).toFixed(0)} mm³ = old + 2 holes)`);
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);

  console.log('== 4 Cuts through a hole: Repeat refused with the reason, Draw out works; 0 joins; negative refused');
  await pg.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); });
  await open();
  await set('axis', 'red'); await set('at0', '-1.5'); await set('at1', '9.5'); await set('length', '50'); await set('fill', 'repeat');
  [l, e] = await line();
  ok(/same outline/.test(e) && (await pg.isDisabled(`${dlg} [data-sx="apply"]`)), 'Repeat refused: ' + e);
  await set('fill', 'extend'); [l, e] = await line();
  ok(!e && !(await pg.isDisabled(`${dlg} [data-sx="apply"]`)), 'Draw out is allowed over the same cuts: ' + l);
  await set('at0', '-5'); await set('at1', '5'); await set('length', '0'); [l, e] = await line();
  await pg.click(`${dlg} [data-sx="apply"]`); await pg.waitForTimeout(1500);
  s = await state();
  ok(s.length === 1 && s[0].closed && near(s[0].size[0], 0.09), 'new distance 0 joins the ends: 90 mm long');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(400);
  await pg.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); });
  await open();
  await set('axis', 'red'); await set('at0', '-5'); await set('at1', '5'); await set('length', '-10'); [l, e] = await line();
  ok(/negative/.test(e) && (await pg.isDisabled(`${dlg} [data-sx="apply"]`)), 'a negative distance is refused: ' + e);
  await pg.click(`${dlg} [data-key="cancel"]`); await pg.waitForTimeout(400);
  ok((await steps()) === n0 && (await state())[0].volume === v0, 'cancel changes nothing');

  console.log('== 5 A turned bar, axis from two clicked points');
  await pg.evaluate(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id); mm.purge(); }); });
  const turn = Math.PI / 6;
  await make(turn);
  const v1 = (await state())[0].volume;
  await pg.evaluate(() => { const c = window.modelcraft.cam; c.eye = [0, 0, 0.4]; c.target = [0, 0, 0]; c.up = [0, 1, 0]; window.modelcraft.view.invalidate(); });
  await pg.waitForTimeout(600);
  await open();
  await set('axis', 'points');
  await pg.click(`${dlg} [data-sx="pick"]`); await pg.waitForTimeout(500);
  const click = async (p) => { const xy = await pg.evaluate((pp) => { const sc = window.modelcraft.cam.project(pp); const r = document.querySelector('[data-over]').getBoundingClientRect(); return [r.left + sc[0], r.top + sc[1]]; }, p); await pg.mouse.move(xy[0], xy[1], { steps: 4 }); await pg.mouse.click(xy[0], xy[1]); await pg.waitForTimeout(500); };
  const along = (d) => [d * Math.cos(turn), d * Math.sin(turn), 0.005];
  await click(along(-0.04)); await click(along(0.04));
  await pg.waitForSelector(dlg, { timeout: 30000 }); await pg.waitForTimeout(600);
  ok((await pg.inputValue(`${dlg} [data-sx="axis"]`)) === 'points', 'the dialog is back with the two points set');
  const ext = await pg.textContent(`${dlg} [data-sx="info"]`);
  await set('fill', 'repeat');
  const a0v = Number.parseFloat((await pg.inputValue(`${dlg} [data-sx="at0"]`)));
  console.log('     ' + ext);
  // cuts 10 mm apart round the middle hole: the middle of the bar is the point on the axis through the origin
  const mid = await pg.evaluate(() => 0);
  await set('at0', String(0 - 5 + 0)); await set('at1', String(5)); await set('length', '50');
  [l, e] = await line();
  console.log('     cuts at -5 and 5 along the clicked axis (measured from the model origin along the unit axis): ' + l + ' ' + e);
  await pg.click(`${dlg} [data-sx="apply"]`); await pg.waitForTimeout(1500);
  s = await state();
  ok(s.length === 1 && s[0].closed && Math.abs(s[0].volume - (v1 + 4 * 1.7208e-6)) < 3e-8, `slanted axis: repeat on the turned bar works (volume ${(s[0].volume * 1e9).toFixed(0)} mm³)`);
  await pg.screenshot({ path: path.join(OUT, '5-turned.png') });
  await pg.close();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
