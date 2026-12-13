#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ramp-rules.mjs — BimCraft ramp kinds, rule sets and grips (0.14 MW.344) in the lab, headless, real pointer input.
 *   Where it runs (ws11a): MW_BASE=https://getcadcraft.com MW_COOKIE='{"name":..,"value":..}' node browser-ramp-rules.mjs [--shots <dir>]
 *   On the VPS the session is minted in-process (tools/cadcraft-test/admin.php session mw344) and the host is mapped to 127.0.0.1.
 * Steps (brief acceptance 1, 2, 3, 4, 5): a wheelchair ramp up 600 (1:12, 7200 long, handrails, "Passes"); slope 1:10 names the slope rule with
 * the measured and the allowed value; rise 1200 = two flights and a landing, and the international set changes the landing and flights;
 * a driveway has no handrails and an easing at each end; the grips move, lengthen and turn a ramp, each one undo step; save, reopen: the
 * kinds, the rule set and your own values are kept. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REMOTE = !!process.env.MW_COOKIE;
const BASE = process.env.MW_BASE || 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
let page = null, ctx = null;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || os.homedir(), '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
let minted;
if (REMOTE) minted = JSON.parse(process.env.MW_COOKIE);
else minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.resolve(HERE, '../cadcraft-test/admin.php'), 'session', 'mw344'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', ...(REMOTE ? [] : ['--host-resolver-rules=MAP getcadcraft.com 127.0.0.1']), '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function fresh() {
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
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
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const hover = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); };
const hud = () => page.evaluate(() => window.bimcraftPlan.view.overlay?.hud?.text || '');
const frame = (x0, y0, x1, y1) => page.evaluate((b) => {
  const pv = window.bimcraftPlan.view, c = pv.canvas.getBoundingClientRect(), bar = document.querySelector('[data-modelbar]').getBoundingClientRect();
  pv.padTop = Math.max(0, bar.bottom - c.top) + 12; pv.fit(b); pv.render();
}, { x0, y0, x1, y1 });
const pick = async (key) => { await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key); await page.waitForTimeout(250); };
const rampTool = async () => { await page.click('[data-stair-ramp-tools] summary'); await page.click('[data-mtool="ramp"]'); };
const state = () => page.evaluate(() => window.bimcraftFloors.state.ramps.map((r) => ({ id: r.id, guid: r.guid, kind: r.kind, ruleSet: r.ruleSet, own: r.own, driveMax: r.driveMax, width: Math.round(r.width), riseUsed: Math.round(r.riseUsed), runUsed: Math.round(r.runUsed), slope: Math.round(r.slope * 1000) / 1000, parts: r.parts.length, start: r.start.map(Math.round), angle: Math.round(r.angle * 10) / 10, steep: r.steep })));
const repick = async (kind = 'wheelchair', sel = '[data-mp-rpverdict]') => { const r = (await state()).find((x) => x.kind === kind); await pick(kb0 + r.id); await page.waitForSelector(sel); };
let kb0 = '';
const saveText = () => page.evaluate(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
const dragGrip = async (kind, to, opts = {}) => {
  const g = (await page.evaluate(() => window.bimcraftRampGrips.gripsOf())).find((x) => x.kind === kind);
  const [px, py] = await at(g.p[0], g.p[1]), [qx, qy] = await at(to[0], to[1]);
  await page.mouse.move(px, py, { steps: 3 });
  if (opts.alt) await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move((px + qx) / 2, (py + qy) / 2, { steps: 4 });
  await page.mouse.move(qx, qy, { steps: 6 });
  await page.mouse.up();
  if (opts.alt) await page.keyboard.up('Alt');
  await settled();
};

try {
  await fresh();
  await newBuilding('Ramps344');
  await frame(-2500, -3000, 12500, 6500);
  const kb = await page.evaluate(() => window.bimcraftRes.api.kb());
  kb0 = kb;

  console.log('== 1. Wheelchair ramp up 600, first rule set');
  await rampTool();
  await page.selectOption('[data-ramp-top]', 'rise');
  await page.fill('[data-ramp-rise]', '600'); await page.press('[data-ramp-rise]', 'Enter');
  ok((await page.inputValue('[data-ramp-kind]')) === 'wheelchair' && (await page.inputValue('[data-ramp-rules]')) === 'us', 'Ramp options: Ramp kind starts Wheelchair, Rule set the US planning values');
  await planClick(0, 0);
  await hover(5000, 0);
  ok(/7200, one flight at 1:12/.test(await hud()), 'HUD: 7200, one flight at 1:12', await hud());
  await page.mouse.click(...(await at(5000, 0)));
  await settled();
  let s = await state();
  ok(s.length === 1 && s[0].kind === 'wheelchair' && s[0].runUsed === 7200 && s[0].slope === 12 && s[0].parts === 5, 'placed: wheelchair, 7200 long at 1:12, one flight + 2 kerbs + 2 handrails', JSON.stringify(s));
  await shot('01-placed');
  await pick(kb + s[0].id);
  await page.waitForSelector('[data-mp-rpverdict]');
  ok((await page.getAttribute('[data-mp-rpverdict]', 'data-mp-rpverdict')) === 'pass' && /Passes/.test(await txt('[data-mp-rpverdict]')), 'Properties: the rule set and "Passes"', await txt('[data-mp-rpverdict]'));
  ok(/US accessibility/.test(await page.$eval('[data-mp-rprules]', (x) => x.selectedOptions[0].textContent)) && /Both sides/.test(await txt('[data-mp-rprails]')) && /2010 ADA/.test(await txt('[data-mp-rpsource]')), 'Properties: the US set named, handrails both sides, its source written');
  await shot('02-properties-passes');

  console.log('== 2. Slope 1:10');
  await page.fill('[data-mp-rpslope]', '1:10'); await page.press('[data-mp-rpslope]', 'Enter');
  await settled();
  await repick();
  await page.waitForSelector('[data-mp-rpfail="slope"]');
  const failText = await txt('[data-mp-rpfail="slope"]');
  ok(/Steepest slope: 1:10, allowed 1:12/.test(failText) && (await page.getAttribute('[data-mp-rpverdict]', 'data-mp-rpverdict')) === 'fail', 'Properties names the slope rule, measured 1:10 and allowed 1:12', failText);
  await shot('03-fails');
  await page.fill('[data-mp-rpslope]', '1:12'); await page.press('[data-mp-rpslope]', 'Enter');
  await settled(); await repick();

  console.log('== 3. Rise 1200 and the rule set switch');
  await page.fill('[data-mp-rprise]', '1200'); await page.press('[data-mp-rprise]', 'Enter');
  await settled(); await repick();
  s = await state();
  ok(s[0].riseUsed === 1200 && s[0].parts === 3 + 12, 'rise 1200: two flights and a landing (+ kerbs and handrails: 15 parts)', JSON.stringify(s[0]));
  ok(near(s[0].runUsed, 14400 + 1524, 2), 'run = 2 x 7200 + the 1524 landing of the first set (' + s[0].runUsed + ')');
  await page.selectOption('[data-mp-rprules]', 'intl');
  await settled(); await repick();
  s = await state();
  ok(s[0].ruleSet === 'intl' && s[0].parts === 5 + 20 && near(s[0].runUsed, 14400 + 2 * 1200, 2), 'international set: three flights, two 1200 landings (25 parts, run ' + s[0].runUsed + ')', JSON.stringify(s[0]));
  ok((await page.getAttribute('[data-mp-rpverdict]', 'data-mp-rpverdict')) === 'pass', 'the verdict follows the set (still passes)');
  await shot('04-intl');
  await page.selectOption('[data-mp-rprules]', 'own');
  await settled(); await repick('wheelchair', '[data-mp-rpown-landing]');
  await page.fill('[data-mp-rpown-landing]', '1800'); await page.press('[data-mp-rpown-landing]', 'Enter');
  await settled(); await repick();
  s = await state();
  ok(s[0].ruleSet === 'own' && near(s[0].own.landing, 1800, 1) && near(s[0].runUsed, 14400 + 1800, 2), 'your own: landing typed 1800, kept on the ramp, the layout follows (run ' + s[0].runUsed + ')', JSON.stringify(s[0]));
  await page.selectOption('[data-mp-rprules]', 'us'); await settled(); await repick();
  await page.fill('[data-mp-rprise]', '600'); await page.press('[data-mp-rprise]', 'Enter'); await settled(); await repick();
  await page.selectOption('[data-mp-rprules]', 'own'); await settled();   // keep "own" for the save and reopen

  console.log('== 4. Driveway');
  await rampTool();
  await page.selectOption('[data-ramp-kind]', 'driveway');
  ok((await page.inputValue('[data-ramp-slope]')) === '1:8', 'a driveway starts at 1:8');
  await page.fill('[data-ramp-width]', '3000'); await page.press('[data-ramp-width]', 'Enter');
  await planClick(0, 4000);
  await page.mouse.click(...(await at(5000, 4000)));
  await settled();
  s = await state();
  const dr = s.find((x) => x.kind === 'driveway');
  ok(dr && dr.parts === 3 && dr.slope === 8 && near(dr.runUsed, 4800 + 1000 - 125 * 0, 400), 'driveway placed: three runs (easing, run, easing), no kerb or handrails, 1:8 (' + (dr && dr.runUsed) + ')', JSON.stringify(dr));
  await pick(kb + dr.id);
  await page.waitForSelector('[data-mp-rpdrivemax]');
  ok((await page.inputValue('[data-mp-rpdrivemax]')) === '1:8' && (await page.getAttribute('[data-mp-rpverdict]', 'data-mp-rpverdict')) === 'pass', 'Properties: the typed steepest slope 1:8, Passes');
  await shot('05-driveway');
  await page.fill('[data-mp-rpdrivemax]', '1:10'); await page.press('[data-mp-rpdrivemax]', 'Enter'); await settled(); await repick('driveway');
  ok((await page.getAttribute('[data-mp-rpverdict]', 'data-mp-rpverdict')) === 'fail', 'steepest slope typed 1:10: the 1:8 driveway fails');
  await page.fill('[data-mp-rpdrivemax]', '1:8'); await page.press('[data-mp-rpdrivemax]', 'Enter'); await settled(); await repick('driveway');

  console.log('== 5. Grips: move, lengthen, turn, one undo each');
  await page.click('[data-mtool="select"]'); await settled();
  const wc = (await state()).find((x) => x.kind === 'wheelchair');
  await pick(kb + wc.id);
  await page.waitForFunction(() => window.bimcraftRampGrips.gripsOf().length === 4);
  const before = await page.evaluate(() => window.bimcraftPlan.state.data && true);
  void before;
  await dragGrip('move', [wc.start[0] + 3500 + 1000, wc.start[1] + 1500]);
  let w2 = (await state()).find((x) => x.id === wc.id) || (await state()).find((x) => x.kind === 'wheelchair');
  ok(near(w2.start[0], wc.start[0] + 1000, 150) && near(w2.start[1], wc.start[1] + 1500, 150), 'move grip: the ramp moved by about (1000, 1500)', JSON.stringify(w2.start));
  await page.keyboard.press('Control+z'); await settled();
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  ok(near(w2.start[0], wc.start[0], 1) && near(w2.start[1], wc.start[1], 1), 'Ctrl+Z: back in one step');
  await pick(kb + w2.id);
  await dragGrip('top', [wc.start[0] + wc.runUsed + 1500, wc.start[1]]);
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  ok(near(w2.runUsed, wc.runUsed + 1500, 60) && w2.slope > 12 && w2.riseUsed === wc.riseUsed, 'top grip: 1500 longer, the slope follows (1:' + w2.slope + '), the rise stays', JSON.stringify(w2));
  await page.keyboard.press('Control+z'); await settled();
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  ok(w2.runUsed === wc.runUsed && w2.slope === 12, 'Ctrl+Z: back in one step');
  await pick(kb + w2.id);
  await dragGrip('top', [wc.start[0] + wc.runUsed + 1800, wc.start[1]], { alt: true });
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  ok(w2.slope === 12 && w2.riseUsed > wc.riseUsed, 'top grip with Alt: the slope stays 1:12, the rise grows to ' + w2.riseUsed, JSON.stringify(w2));
  await page.keyboard.press('Control+z'); await settled();
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  await pick(kb + w2.id);
  await dragGrip('turn', [wc.start[0], wc.start[1] + 2000]);
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  ok(near(w2.angle, 90, 1), 'turn grip: the ramp turned about its foot to 90° (' + w2.angle + '°)', JSON.stringify(w2));
  await shot('06-turned');
  await page.keyboard.press('Control+z'); await settled();
  w2 = (await state()).find((x) => x.kind === 'wheelchair');
  ok(near(w2.angle, 0, 0.1) && near(w2.start[0], wc.start[0], 1), 'Ctrl+Z: turned back in one step');

  console.log('== save and reopen');
  const text = await saveText();
  ok(/IFCRAMP\([^;]*'Wheelchair ramp'/.test(text) && /IFCRAMP\([^;]*'Driveway ramp'/.test(text) && /'RuleSet',\$,IFCLABEL\('own'\)/.test(text), 'the saved IFC: IfcRamp with the kind in the object type, the rule set in CadCraft_Ramp');
  const keep = await state();
  await page.setInputFiles('[data-file]', { name: 'ramps344.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await page.waitForTimeout(6000);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  await page.click('[data-model-layout="plan"]').catch(() => {});
  s = await state();
  const a = s.find((x) => x.kind === 'wheelchair'), b = s.find((x) => x.kind === 'driveway');
  ok(s.length === 2 && a && b && a.ruleSet === 'own' && near(a.own.landing, 1800, 1) && b.driveMax === 8 && a.parts === keep.find((x) => x.kind === 'wheelchair').parts, 'reopened: both kinds, "your own" landing 1800, the driveway\'s steepest 1:8, the same parts', JSON.stringify(s));

  const real = problems.filter((p) => !/favicon|ERR_ABORTED|429/.test(p));
  ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('zz-error').catch(() => {});
} finally {
  await browser.close();
  if (!REMOTE) { try { execFileSync('sudo', ['-u', 'www-data', 'php', path.resolve(HERE, '../cadcraft-test/admin.php'), 'down', 'mw344']); } catch (e) { /* ends on its own */ } }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
