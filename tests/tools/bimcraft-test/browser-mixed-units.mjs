#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mixed-units.mjs — units per dimension and the mixed-units question (0.13 MU.1, owner 2026-12-04), /lab/bimcraft, headless, real clicks.
 * A dimension set to other units than the drawing asks "Use more than one unit on this drawing?": Use <unit> for all (one undo step) / Yes, mix units
 * (not asked again for the file) / Leave it as it was. Units print their mark; Unify units in Properties puts every dimension back on one unit.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-mixed-units.mjs [--shots dir]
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
const shot = async (page, name) => { if (SHOTS) { await page.evaluate(() => document.querySelector('[data-model-fit]')?.click()); await page.waitForTimeout(300); const el = await page.$('[data-plan-wrap]'); await (el || page).screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const adminPhp = path.join(REPO, 'tools/bimcraft-test/admin.php');
const asAdmin = (cmd) => execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, cmd], { encoding: 'utf8' });

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const problems = [];
let browser = null;
try {
  const minted = JSON.parse(asAdmin('session'));
  const [cname, cvalue] = minted.cookie.split('=');
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-workspace', 'standard'); localStorage.setItem('cc-workspace-app', JSON.stringify({ bimcraft: 'standard' })); } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack).split('\n').slice(0, 8).join(' <- ')));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
  await page.evaluate(() => localStorage.setItem('bimcraft.model.units', 'mm'));
  await page.reload({ waitUntil: 'networkidle', timeout: 90000 });
  await page.click('text=No thanks', { timeout: 3000 }).catch(() => {});
  const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
  const tool = (name) => page.evaluate((n) => document.querySelector(`[data-mtool="${n}"]`)?.click(), name);
  // the dimensions people placed (the view's own wall dimensions carry their wall's key and always follow the drawing's units)
  const dims = () => page.evaluate(() => { const kb = window.bimcraftRes.api.kb(), walls = new Set(window.bimcraftPlan.state.data.walls.map((w) => kb + w.id)); return (window.bimcraftPlan.view.scene.dims || []).filter((d) => d.key && !walls.has(d.key)).map((d) => ({ text: d.text, key: d.key })); });
  const viewDims = () => page.evaluate(() => { const kb = window.bimcraftRes.api.kb(), walls = new Set(window.bimcraftPlan.state.data.walls.map((w) => kb + w.id)); return (window.bimcraftPlan.view.scene.dims || []).filter((d) => !d.key || walls.has(d.key)).map((d) => d.text); });
  const units = () => page.evaluate(() => window.bimcraftPlan.state.units);
  const pick = async (key) => { await page.evaluate((k) => window.bimcraftVis.pick([k]), key); await page.waitForTimeout(300); };
  const dialogOpen = () => page.evaluate(() => !!document.querySelector('dialog[data-mixed-units][open]'));
  const answer = async (which) => { await page.waitForSelector('dialog[data-mixed-units][open]', { timeout: 5000 }); await page.click(`[data-mixu-${which}]`); await page.waitForTimeout(300); await settled(); };

  console.log('== a room, two dimensions and a wall dimension (drawing units: mm)');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-mtool="wall"]');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await settled();
  await page.click('[data-mtool="select"]'); await page.click('[data-model-fit]'); await page.waitForTimeout(300);
  await tool('dimPts'); await planClick(0, 0); await planClick(6000, 0); await planClick(3000, -900); await settled();
  await tool('dimPts'); await planClick(0, 0); await planClick(0, 4000); await planClick(-900, 2000); await settled();
  await tool('wallDimension'); await planClick(0, 2000); await planClick(6000, 2000); await planClick(3000, 5200); await settled();
  await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();
  let D = await dims();
  console.log('   dims:', JSON.stringify(D.map((d) => d.text)));
  ok(D.length >= 3 && D.every((d) => !/[a-z]/i.test(d.text)), 'three dimensions in the drawing units, no unit mark: ' + D.map((d) => d.text).join(' | '));
  const kA = D.find((d) => d.text === '6000')?.key, kB = D.find((d) => d.text === '4000')?.key, kW = D.find((d) => d.text !== '6000' && d.text !== '4000')?.key;   // placed 6000 and 4000, the wall dimension between the side walls

  console.log('== Units on one dimension: the question, "Use Centimeters for all"');
  await pick(kA);
  ok(await page.isVisible('[data-pa-units]'), 'Properties has a Units list for a dimension');
  await page.selectOption('[data-pa-units]', 'cm');
  ok(await dialogOpen(), 'setting Centimeters asks "Use more than one unit on this drawing?"');
  const qtext = await page.textContent('dialog[data-mixed-units]');
  ok(/Centimeters/.test(qtext) && /Millimeters/.test(qtext), 'the question names both units', qtext.slice(0, 200));
  await answer('unify'); await page.waitForTimeout(500); await settled();
  D = await dims();
  ok((await units()) === 'cm', 'Use Centimeters for all: the drawing units are Centimeters now', await units());
  ok(D.length >= 3 && D.every((d) => /^[0-9.]+$/.test(d.text)) && D.some((d) => d.text === '600'), 'every placed dimension reads in the drawing units (cm), none with its own setting: ' + D.map((d) => d.text).join(' | '));
  const vd = await viewDims();
  ok(vd.every((x) => /^[0-9.]+$/.test(x)) && vd.some((x) => x === '600' || x === '400'), "the view's wall dimensions follow too: " + vd.slice(0, 4).join(' | '));
  // back to mm for the rest of the run (the Entry units list, as a person would)
  await page.selectOption('[data-model-units]', 'mm'); await page.waitForTimeout(400); await settled();

  console.log('== "Leave it as it was"');
  await pick(kA); await page.selectOption('[data-pa-units]', 'cm'); await answer('back');
  D = await dims();
  ok(D.every((d) => !/[a-z]/i.test(d.text)), 'nothing changed: ' + D.map((d) => d.text).join(' | '));

  console.log('== "Yes, mix units"');
  await pick(kA); await page.selectOption('[data-pa-units]', 'cm'); await answer('mix');
  D = await dims();
  const a = D.find((d) => d.key === kA), b = D.find((d) => d.key === kB);
  ok(a && /^600 cm$/.test(a.text), 'the picked dimension reads 600 cm', a?.text);
  ok(b && !/[a-z]/i.test(b.text), 'the other keeps the drawing units', b?.text);
  await pick(kB);
  ok(await page.isVisible('[data-mixu-note]'), 'Properties says the drawing shows dimensions in 2 units, with Unify units');
  console.log('   note:', (await page.textContent('[data-mixu-note]')).replace(/\s+/g, ' ').trim());
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mixed-props.png') });

  console.log('== the wall dimension in feet and inches: not asked again for this file');
  await pick(kW);
  ok(await page.isVisible('[data-mp-dimunits]'), 'a wall dimension has the Units list too');
  await page.selectOption('[data-mp-dimunits]', 'ftin'); await page.waitForTimeout(400);
  ok(!(await dialogOpen()), 'no question: the person already said yes for this file');
  await settled();
  D = await dims();
  const w = D.find((d) => d.key === kW);
  ok(w && /'/.test(w.text) && /"/.test(w.text), 'the wall dimension reads in feet and inches: ' + w?.text);
  if (SHOTS) { await page.click('[data-model-fit]'); await page.waitForTimeout(300); await (await page.$('[data-plan-wrap]')).screenshot({ path: path.join(SHOTS, 'mixed-plan.png') }); }

  console.log('== Unify units from Properties');
  await pick(kB);
  await page.selectOption('[data-mixu-to]', 'mm'); await page.click('[data-mixu-go]'); await settled();
  D = await dims();
  ok((await units()) === 'mm' && D.every((d) => !/[a-z'"]/i.test(d.text)), 'every dimension is back on the drawing units (mm): ' + D.map((d) => d.text).join(' | '));
  await pick(kB);
  ok(!(await page.isVisible('[data-mixu-note]').catch(() => false)), 'the mixed-units line is gone');
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settled();
  D = await dims();
  ok(D.some((d) => / cm$/.test(d.text)) && D.some((d) => /'/.test(d.text)), 'one Undo brings the mixed units back: ' + D.map((d) => d.text).join(' | '));
  ok(!problems.length, 'no page errors', problems.join(' | ').slice(0, 600));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
} finally {
  if (browser) await browser.close().catch(() => {});
  try { asAdmin('down'); } catch (e) { console.log('  (could not disable the test admin: ' + e.message + ')'); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
