#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ramp-curved-stair-rise.mjs — BimCraft's Stair tool "Up a rise" and the Ramp tool's "Curved" shape (0.12.1, DOME.13, lane
 * bimtools) in the lab, headless, with real pointer clicks.
 *   node tools/bimcraft-test/browser-ramp-curved-stair-rise.mjs [--shots <dir>]
 * Run as root, under `flock /var/lock/cadcraft-browser.lock`: a session minted for its own test admin
 * (tools/cadcraft-test/admin.php session bimtools13). Fails on any console error.
 *   A 2 ft platform (Floor by outline, Top 610), a stair up a 2 ft rise onto it, a straight ramp up to it, a curved ramp from Level 1 to
 *   Level 2 round a 6 m radius: HUDs read, Properties read, the curved ramp's width changed, Level 2 moved (the curved ramp follows,
 *   the 2 ft stair stays), saved and reopened, every step undone.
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimtools13'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
async function newBuilding(name, n = 2, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  await page.fill('[data-new-levels]', String(n));
  await page.fill('[data-new-height]', h + ' mm');
  await page.click('[data-new-ok]');
  await waitStatus(new RegExp('^New building ' + name));
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]');
  await page.waitForTimeout(300);
}
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');
const frame = (x0, y0, x1, y1) => page.evaluate((b) => {
  const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect();
  pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render();
}, { x0, y0, x1, y1 });
const pick = async (key) => { await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key); await page.waitForTimeout(200); };
const openTools = () => page.click('[data-res-tools] summary').catch(() => {});
const state = () => page.evaluate(() => {
  const F = window.bimcraftFloors.state, S = window.bimcraftRes.state;
  return {
    floors: F.floors.map((f) => ({ id: f.id, guid: f.guid, area: Math.round(f.area), offset: f.offset })),
    ramps: F.ramps.map((r) => ({ id: r.id, guid: r.guid, shape: r.shape, radius: Math.round(r.radius), dir: r.dir, width: Math.round(r.width), riseUsed: Math.round(r.riseUsed), runUsed: Math.round(r.runUsed), slope: Math.round(r.slope * 1000) / 1000, inner: Math.round(r.innerSlope * 100) / 100, parts: r.parts.length, sweep: Math.round(r.sweepUsed * 100) / 100, top: r.topLevel })),
    stairs: S.stairs.map((s) => ({ id: s.id, guid: s.guid, top: s.top, rise: Math.round(s.rise), n: s.layout?.n, treads: s.layout?.treads, riser: s.layout ? Math.round(s.layout.riser * 100) / 100 : null, parts: s.parts.length })),
  };
});
const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const countBefore = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);

try {
  await fresh();
  await newBuilding('Ramps13');
  await frame(-4000, -16500, 14000, 4500);
  const lv = await page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => ({ guid: l.guid, id: l.id, elevation: l.elevation })));
  const kb = await page.evaluate(() => window.bimcraftRes.api.kb());

  console.log('== a 2 ft platform with Floor by outline');
  await openTools();
  await page.click('[data-mtool="drawfloor"]');
  await page.fill('[data-fl-top]', '610'); await page.press('[data-fl-top]', 'Enter');
  for (const q of [[0, 0], [3000, 0], [3000, 3000], [0, 3000], [0, 0]]) await planClick(q[0], q[1]);
  await settled();
  let s = await state();
  ok(s.floors.length === 1 && s.floors[0].area === 9000000 && near(s.floors[0].offset, 610, 0.5), 'platform: a 3 m square, top 610 above Level 1', JSON.stringify(s.floors));

  console.log('== Stair, Top: Up a rise, Rise 610');
  await openTools();
  await page.click('[data-mtool="stair"]');
  ok(await page.$eval('[data-res-sttop]', (x) => [...x.options].map((o) => o.textContent).join('|')) === 'To the level above|Up a rise', 'the Stair options have Top: To the level above | Up a rise, as the Ramp tool');
  ok(await page.$eval('[data-res-strise-row]', (x) => x.hidden), 'the Rise box is hidden while Top is To the level above');
  await page.selectOption('[data-res-sttop]', 'rise');
  ok(!(await page.$eval('[data-res-strise-row]', (x) => x.hidden)), 'Up a rise shows the Rise box');
  await planClick(-1500, 1500);
  await hover(-300, 1500);
  ok(/Type|rise/i.test(await hud()), 'no rise typed yet: the HUD asks for one', await hud());
  await page.fill('[data-res-strise]', '610'); await page.press('[data-res-strise]', 'Enter');
  await hover(-300, 1500);
  const h1 = await hud();
  ok(/4 risers/.test(h1) && /3 treads/.test(h1), 'HUD for a 2 ft rise: 4 risers, 3 treads', h1);
  await shot('01-stair-hud');
  await page.mouse.click(...(await at(-300, 1500)));
  await settled();
  s = await state();
  const plat = s.stairs[0];
  ok(s.stairs.length === 1 && plat.top === 'rise' && plat.rise === 610 && plat.n === 4 && plat.treads === 3 && near(plat.riser, 152.5, 0.01), 'Stair placed: Up a rise, rise 610, 4 risers of 152.5, 3 treads', JSON.stringify(plat));
  await pick(kb + plat.id);
  await page.waitForSelector('[data-mp-sttop]');
  ok((await page.inputValue('[data-mp-sttop]')) === 'rise' && /^610/.test(await page.inputValue('[data-mp-strise]')) && /4/.test(await page.textContent('[data-mp-strisers]')), 'Properties: Top Up a rise, Rise 610, 4 risers');
  await page.fill('[data-mp-strise]', '914.4'); await page.press('[data-mp-strise]', 'Enter');
  await settled();
  s = await state();
  ok(s.stairs[0].rise === 914 && s.stairs[0].n === 5, 'Properties: Rise 914.4 (3 ft) gives 5 risers');
  await page.keyboard.press('Control+z');
  await settled();
  s = await state();
  ok(s.stairs[0].rise === 610 && s.stairs[0].n === 4, 'Ctrl+Z: back to the 2 ft rise');

  console.log('== Ramp, straight, up a rise of 610 to the platform');
  await openTools();
  await page.click('[data-mtool="ramp"]');
  await page.selectOption('[data-ramp-top]', 'rise');
  await page.fill('[data-ramp-rise]', '610'); await page.press('[data-ramp-rise]', 'Enter');
  ok((await page.inputValue('[data-ramp-shape]')) === 'straight', 'Ramp options: Shape starts Straight');
  ok(await page.$eval('[data-ramp-dir]', (x) => x.closest('label').hidden), 'Way round is hidden for a straight ramp');
  await planClick(10500, 1500);
  await hover(9000, 1500);
  ok(/7320, one flight at 1:12/.test(await hud()), 'HUD: 7320, one flight at 1:12', await hud());
  await page.mouse.click(...(await at(9000, 1500)));
  await settled();
  s = await state();
  ok(s.ramps.length === 1 && s.ramps[0].shape === 'straight' && s.ramps[0].runUsed === 7320, 'straight ramp placed, 7320 long');
  const straightRamp = s.ramps[0];

  console.log('== Ramp, Shape: Curved, Level 1 to Level 2, 6 m radius');
  await openTools();
  await page.click('[data-mtool="ramp"]');
  await page.selectOption('[data-ramp-top]', 'level');
  await page.selectOption('[data-ramp-shape]', 'curved');
  ok(!(await page.$eval('[data-ramp-dir]', (x) => x.closest('label').hidden)), 'Shape Curved shows Way round');
  ok(await page.$eval('[data-ramp-by]', (x) => [...x.options].filter((o) => !o.hidden).map((o) => o.textContent).join('|')) === 'Slope|Angle swept', 'Set by offers Slope | Angle swept for a curved ramp');
  ok(/centre of the curve/.test(await page.textContent('[data-model-hint]')), 'hint: click the centre of the curve');
  const C = [5000, -9000];
  await planClick(...C);
  ok(/foot of the ramp/.test(await page.textContent('[data-model-hint]')), 'hint after the centre: the foot of the ramp');
  await hover(5000 + 6000, -9000);
  ok(/Radius 6\d\d\d/.test(await hud()), 'HUD after the centre: the radius follows the pointer', await hud());
  await planClick(11000, -9000);
  ok(/way round/.test(await page.textContent('[data-model-hint]')), 'hint after the foot: click the way round');
  await hover(5000, -3000);
  const hc = await hud();
  ok(/on the centre line, 4 flights at 1:12, 1:10\.\d at the inner edge/.test(hc), 'HUD: length on the centre line, 4 flights at 1:12, the steeper inner edge', hc);
  await shot('02-curved-preview');
  await page.mouse.click(...(await at(5000, -3000)));
  await settled();
  s = await state();
  const cr = s.ramps.find((r) => r.shape === 'curved');
  ok(s.ramps.length === 2 && cr && near(cr.radius, 6000, 80) && cr.dir === 'ccw' && cr.riseUsed === 3000 && cr.parts === 7 && cr.slope === 12, 'curved ramp placed: radius ~6 m (' + (cr && cr.radius) + '), counter-clockwise (from the third click), rise 3000, seven parts, slope 1:12', JSON.stringify(cr));
  await shot('03-plan-all');
  await pick(kb + cr.id);
  await page.waitForSelector('[data-mp-rpradius]');
  const props = await page.evaluate(() => ({ radius: document.querySelector('[data-mp-rpradius]').value, dir: document.querySelector('[data-mp-rpdir]').value, by: document.querySelector('[data-mp-rpby]').value, slope: document.querySelector('[data-mp-rpslope]')?.value, inner: document.querySelector('[data-mp-rpinner]')?.textContent, run: document.querySelector('[data-mp-rprun]')?.textContent, shape: document.querySelector('[data-mp-rpshape]')?.textContent, top: document.querySelector('[data-mp-rptop]').value }));
  ok(props.shape === 'Curved' && props.dir === 'ccw' && props.by === 'slope' && props.slope === '1:12' && /^1:10\.\d/.test(props.inner) && /on the centre line, 4 flights at 1:12/.test(props.run) && props.top === 'level', 'Properties: Curved, radius, way round, slope 1:12, slope at the inner edge', JSON.stringify(props));
  await shot('04-curved-properties');
  // width
  await page.fill('[data-mp-rpwidth]', '1500'); await page.press('[data-mp-rpwidth]', 'Enter');
  await settled();
  s = await state();
  const cr2 = s.ramps.find((r) => r.shape === 'curved');
  ok(cr2.width === 1500 && near(cr2.inner, 12 * (cr2.radius - 750) / cr2.radius, 0.01) && cr2.parts === 7, 'width 1500: the ramp is made again, the inner-edge slope follows (' + cr2.inner + ')');
  await pick(kb + cr2.id);
  await page.waitForSelector('[data-mp-rpradius]');
  await page.fill('[data-mp-rpradius]', '500'); await page.press('[data-mp-rpradius]', 'Enter');
  await page.waitForTimeout(500);
  ok(/inner edge/i.test(await page.textContent('[data-status]')) && (await state()).ramps.find((r) => r.shape === 'curved').radius === cr2.radius, 'a radius under half the width: refused with a plain message, nothing changed', await page.textContent('[data-status]'));
  await pick(kb + cr2.id);
  await page.waitForSelector('[data-mp-rpdir]');
  await page.selectOption('[data-mp-rpdir]', 'cw');
  await settled();
  await shot('05-curved-clockwise');
  ok((await state()).ramps.find((r) => r.shape === 'curved').dir === 'cw', 'Way round: Clockwise');
  await pick(kb + cr2.id);
  await page.selectOption('[data-mp-rpdir]', 'ccw');
  await settled();

  console.log('== move Level 2: the curved ramp follows, the 2 ft stair stays');
  await page.fill(`[data-lv-elev="${lv[1].guid}"]`, '3600'); await page.press(`[data-lv-elev="${lv[1].guid}"]`, 'Enter');
  await settled();
  s = await state();
  const cr3 = s.ramps.find((r) => r.shape === 'curved'), st3 = s.stairs[0];
  ok(cr3.riseUsed === 3600 && cr3.shape === 'curved' && cr3.parts > 7 - 1 && st3.rise === 610 && st3.n === 4, 'Level 2 at 3600: the curved ramp rises 3600 and stays curved; the stair up a 2 ft rise still 4 risers', JSON.stringify([cr3.riseUsed, cr3.parts, st3]));
  await shot('06-plan-after-move');

  console.log('== 3D');
  await page.click('[data-model-layout="3d"]');
  await page.waitForTimeout(2500);
  await shot('07-3d');
  await page.click('[data-model-layout="plan"]');
  await page.waitForTimeout(500);

  console.log('== undo each, then redo');
  const undo = async () => { await page.mouse.move(10, 10); await page.keyboard.press('Control+z'); await settled(); };
  const redo = async () => { await page.mouse.move(10, 10); await page.keyboard.press('Control+Shift+z'); await settled(); };
  const full = JSON.stringify(await state());
  const counts = [];
  for (let i = 0; i < 14; i++) { await undo(); const q = await state(); counts.push(q.floors.length + '' + q.stairs.length + q.ramps.length); if (!q.floors.length) break; }
  const last = counts[counts.length - 1];
  ok(last === '000' && counts.length >= 6, 'undo, step by step: the Level 2 move, the way round, the width, the curved ramp, the straight ramp, the stair and the platform go (floors-stairs-ramps ' + counts.join(' ') + ')');
  for (let i = 0; i < counts.length; i++) await redo();
  ok(JSON.stringify(await state()) === full, 'redo all the steps: the same drawing again');

  console.log('== save and reopen');
  const text = await saveText();
  ok(/\.SPIRAL_RAMP\./.test(text) && /'CadCraft_Ramp'/.test(text) && /'Shape',\$,IFCLABEL\('curved'\)/.test(text) && /'Top',\$,IFCLABEL\('rise'\)/.test(text), 'the saved IFC: IfcRamp .SPIRAL_RAMP., CadCraft_Ramp Shape curved, CadCraft_Stair Top rise');
  await page.setInputFiles('[data-file]', { name: 'ramps13.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await page.waitForTimeout(6000);   // the file is read and the plan redrawn
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await frame(-4000, -16500, 14000, 4500);
  await page.waitForTimeout(800);
  s = await state();
  const cr4 = s.ramps.find((r) => r.shape === 'curved'), st4 = s.stairs[0];
  ok(s.ramps.length === 2 && cr4 && cr4.width === 1500 && near(cr4.radius, cr3.radius, 1) && cr4.riseUsed === 3600 && cr4.dir === 'ccw' && st4 && st4.top === 'rise' && st4.rise === 610 && s.floors.length === 1, 'reopened: the same curved ramp (radius, width 1500, way round, rise 3600), the 2 ft stair, the platform, the straight ramp', JSON.stringify(s));
  await shot('08-reopened-plan');

  const real = problems.filter((p) => !/favicon|ERR_ABORTED|429/.test(p));
  ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down', 'bimtools13']); } catch (e) { /* the session ends on its own */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
