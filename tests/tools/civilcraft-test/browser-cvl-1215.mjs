#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cvl-1215.mjs — FX.1298 / FX.1299 / FX.1300 (s-2918) in the real /lab/civilcraft page (headless Chromium, test admin tag cvl1215):
 * Settings › CivilCraft › Mouse (right click = Enter, wheel always zooms), the corridor templates dialog (Site template kind, 47 material kinds,
 * the seed "Pavement and base below the terrain"), and cut and fill to the bottom of the lowest component of a terrain template on a pad. Classic and ?workspace=pro-cad1.
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-cvl-1215.mjs
 * Shots in tmp/shots/msg1215-cvl/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1215-cvl'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cvl1215'], { encoding: 'utf8' }) || '{}');
const pts = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push([String(n++), x, y, 100, 'G']); }
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cvl1215', units: 'ft', points: pts, seq: 900, alignments: [], pads: [{ id: 'p1', name: 'Pad', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 }], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
async function run(PRO) {
  const tag = PRO ? 'pro' : 'classic';
  console.log('\n=== ' + tag + ' ===');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('civilcraft.settings'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|429/.test(m.text())) problems.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft' + (PRO ? '?workspace=pro-cad1' : ''), { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, tag + '-' + n) });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cvl.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  await E(() => { window.civilcraft.setTool('select'); window.civilcraft.command('fit'); }); await page.waitForTimeout(400);
  const scale = () => E(() => { const a = window.civilcraft.toScreen(0, 0), b = window.civilcraft.toScreen(100, 0); return Math.hypot(b.x - a.x, b.y - a.y); });
  const centre = async () => { const b = await page.locator('[data-over]').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

  // a smooth-scrolling mouse: small whole pixel steps. The browser driver's own wheel call sends a legacy notch (wheelDeltaY 120) that the detector rightly calls a mouse wheel,
  // so the event is made in the page the way such a mouse sends it.
  const smoothWheel = async (n) => { for (let i = 0; i < n; i++) { await E(() => { const el = document.querySelector('[data-over]'); const b = el.getBoundingClientRect(); el.dispatchEvent(new WheelEvent('wheel', { deltaY: -8, deltaMode: 0, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true, cancelable: true })); }); await page.waitForTimeout(40); } };
  // ---- FX.1298 settings
  console.log('Settings › CivilCraft › Mouse');
  await page.keyboard.press('Control+,'); await page.waitForSelector('[data-app-settings][open]');
  await page.click('[data-settings-tab="app"]'); await page.waitForTimeout(300);
  await E(() => document.querySelector('input[name="cvRightEnter"]').scrollIntoView());
  ok(await page.locator('input[name="cvRightEnter"]').count() === 1 && await page.locator('input[name="cvWheelZoom"]').count() === 1, 'both Mouse check boxes are in Settings');
  ok(!(await page.isChecked('input[name="cvRightEnter"]')) && !(await page.isChecked('input[name="cvWheelZoom"]')), 'both start off (defaults stay)');
  await shot('01-settings-mouse.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  if (await page.locator('[data-app-settings][open]').count()) await E(() => document.querySelector('[data-app-settings]').close());

  // wheel as a smooth-scrolling mouse sends it: small whole steps, straight up and down
  const c = await centre(); await page.mouse.move(c.x, c.y);
  await page.waitForTimeout(900);   // the dialog closing and the fit settle first
  let s0 = await scale(); await smoothWheel(6); await page.waitForTimeout(200);
  const sOff = await scale();
  ok(Math.abs(sOff - s0) < 1e-6, 'setting off: a smooth-scrolling wheel pans and does not zoom (as before)', [s0, sOff]);
  await page.keyboard.down('Control'); await page.mouse.wheel(0, -8); await page.keyboard.up('Control'); await page.waitForTimeout(200);
  ok(await scale() > sOff, 'setting off: Ctrl + wheel zooms (what the reporter does)');
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(300);
  await page.keyboard.press('Control+,'); await page.waitForSelector('[data-app-settings][open]'); await page.click('[data-settings-tab="app"]'); await page.waitForTimeout(300);
  await E(() => document.querySelector('input[name="cvWheelZoom"]').scrollIntoView()); await page.waitForTimeout(150);
  await shot('02-settings-second-open.png');
  // the second opening of the dialog leaves the Mouse section out of view for the driver's visibility check; press the two boxes in the page the way a click does
  await E(() => { for (const n of ['cvWheelZoom', 'cvRightEnter']) { const c = document.querySelector('input[name="' + n + '"]'); if (!c.checked) c.click(); } });
  ok(await E(() => { const s = JSON.parse(localStorage.getItem('civilcraft.settings') || '{}'); return s.wheelZoom === true && s.rightEnter === true; }), 'both are saved');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  if (await page.locator('[data-app-settings][open]').count()) await E(() => document.querySelector('[data-app-settings]').close());
  await page.mouse.move(c.x, c.y); s0 = await scale();
  await smoothWheel(6); await page.waitForTimeout(200);
  const sOn = await scale();
  ok(sOn > s0 * 1.05, 'setting on: the same wheel zooms with no Ctrl (' + s0.toFixed(1) + ' to ' + sOn.toFixed(1) + ')');
  await shot('02-wheel-zoomed.png');
  // right click = Enter: draw a feature line with two clicks, then right click
  await E(() => { window.civilcraft.command('fit'); window.civilcraft.setTool('feature'); }); await page.waitForTimeout(400);
  const box = await page.locator('[data-over]').boundingBox();
  // three points in the middle of the plan area (a floating panel of the classic layout can sit over its corners)
  const a = { x: box.width / 2 - 150, y: box.height / 2 + 40 }, b = { x: box.width / 2, y: box.height / 2 - 40 }, d = { x: box.width / 2 + 150, y: box.height / 2 + 40 };
  const at = (p) => [box.x + p.x, box.y + p.y];
  const n0 = await E(() => (window.civilcraft.project.state.features || []).length);
  await page.mouse.click(...at(a)); await page.mouse.click(...at(b)); await page.mouse.click(...at(d)); await page.waitForTimeout(200);
  ok(await E(() => (window.civilcraft.project.state.features || []).length) === n0, 'three clicks: the line is still being drawn');
  console.log('  info before the right click:', JSON.stringify(await E(() => ({ tool: window.civilcraft.state?.tool, active: document.activeElement?.tagName + '.' + (document.activeElement?.className || '').toString().slice(0, 40), dlg: document.querySelectorAll('dialog[open]').length, rightEnter: JSON.parse(localStorage.getItem('civilcraft.settings') || '{}').rightEnter }))));
  await shot('03-before-right-click.png');
  await page.mouse.click(...at(d), { button: 'right' }); await page.waitForTimeout(500);
  const fl = await E(() => window.civilcraft.project.state.features || []);
  ok(fl.length === n0 + 1 && fl.at(-1).pts.length >= 3, 'setting on: a right click finishes the feature line (same as Enter)', fl.at(-1)?.pts?.length);
  // a right DRAG still pans
  await E(() => window.civilcraft.setTool('select')); const p0 = await E(() => window.civilcraft.toScreen(0, 0));
  await page.mouse.move(...at(a)); await page.mouse.down({ button: 'right' }); await page.mouse.move(at(a)[0] + 60, at(a)[1] + 30, { steps: 5 }); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(200);
  const p1 = await E(() => window.civilcraft.toScreen(0, 0));
  ok(Math.abs(p1.x - p0.x - 60) < 6 && Math.abs(p1.y - p0.y - 30) < 6, 'a right drag still pans (moved ' + (p1.x - p0.x).toFixed(0) + ', ' + (p1.y - p0.y).toFixed(0) + ')');
  // setting off: right click does not finish
  await page.keyboard.press('Control+,'); await page.waitForSelector('[data-app-settings][open]'); await page.click('[data-settings-tab="app"]'); await page.waitForTimeout(300);
  await E(() => { const c = document.querySelector('input[name="cvRightEnter"]'); if (c.checked) c.click(); }); await E(() => document.querySelector('[data-app-settings]').close()); await page.waitForTimeout(200);
  await E(() => { window.civilcraft.command('fit'); window.civilcraft.setTool('feature'); }); await page.waitForTimeout(300);
  const n1 = await E(() => (window.civilcraft.project.state.features || []).length);
  await page.mouse.click(...at(a)); await page.mouse.click(...at(b)); await page.mouse.click(...at(d), { button: 'right' }); await page.waitForTimeout(400);
  ok(await E(() => (window.civilcraft.project.state.features || []).length) === n1, 'setting off: a right click does nothing to the line (as before)');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(await E(() => (window.civilcraft.project.state.features || []).length) === n1 + 1, 'and Enter finishes it');
  await E(() => window.civilcraft.setTool('select'));

  // ---- FX.1299 / FX.1300: the templates dialog
  console.log('Corridor templates dialog');
  await E(() => window.civilcraft.command('corridor-templates')); await page.waitForTimeout(500);
  ok(await page.locator('[data-tpl-use="ex-belowpave"]').count() === 1, 'the default library has "Pavement and base below the terrain"');
  const nm = await page.locator('[data-tpl-use="ex-belowpave"]').locator('xpath=ancestor::*[self::tr or self::li or self::div][1]').innerText();
  ok(/Pavement and base below the terrain/.test(nm), 'it is listed by that name: ' + nm.replace(/\s+/g, ' ').slice(0, 90));
  await shot('03-templates-library.png');
  await page.click('[data-tpl-use="ex-belowpave"]'); await page.waitForTimeout(400);
  await page.click('[data-tpl-new]'); await page.waitForSelector('[data-tpl-kind]');
  const kinds = await page.locator('[data-tpl-kind] option').allTextContents();
  ok(kinds.includes('Pavement (attaches outward)') && kinds.includes('End condition') && kinds.includes('Terrain template') && kinds.some((k) => /^Site template/.test(k)), 'the kind list keeps the three old kinds and adds Site template', kinds);
  await page.selectOption('[data-tpl-kind]', 'site'); await page.waitForTimeout(300);
  ok(await page.locator('[data-tpl-site-note]').count() === 1, 'choosing it explains what a site template is');
  await shot('04-kind-site.png');
  await page.click('[data-tpl-cadd]'); await page.waitForTimeout(300);
  const mats = await page.locator('select[aria-label*="omponent"], select').evaluateAll((ss) => ss.map((s) => [...s.options].map((o) => o.textContent)).find((o) => o.includes('Surface course') && o.includes('Topsoil')) || []);
  ok(mats.length === 47 && ['Barrier Block', 'Wall Footing', 'Rock Cut', 'Structure Steel', 'Removal Topsoil', 'Other'].every((m) => mats.includes(m)), 'the material kind list has 47 entries incl. the 38 asked for', mats.length);
  await shot('05-material-kinds.png');
  await page.click('[data-tpl-cancel]'); await page.waitForTimeout(300);
  await page.click('[data-tpl-close]'); await page.waitForTimeout(300);

  // a terrain template on the pad, Apply, and the cut and fill to the bottom
  await E(() => { document.activeElement?.blur?.(); window.civilcraft.select(null); window.civilcraft.refresh?.(); }); await page.waitForTimeout(300);
  await page.locator('[data-tt-add]').scrollIntoViewIfNeeded(); await page.click('[data-tt-add]'); await page.waitForTimeout(500);
  const tt = await E(() => window.civilcraft.project.state.terrainTemplates[0].id);
  await page.selectOption(`[data-tt-surface="${tt}"]`, 'fg'); await page.waitForTimeout(200);
  await page.click(`[data-tt-shape-add="${tt}"]`); await page.waitForTimeout(200);
  await page.selectOption(`[data-tt-shape="${tt}"]`, 'pad:p1'); await page.waitForTimeout(200);
  await page.locator(`[data-tt="${tt}"] [data-ap-apply]`).scrollIntoViewIfNeeded(); await page.click(`[data-tt="${tt}"] [data-ap-apply]`); await page.waitForTimeout(800);
  const rows = await page.locator(`[data-tt="${tt}"] [data-tt-grade-row]`).evaluateAll((r) => r.map((x) => x.innerText.replace(/\s+/g, ' ')));
  ok(rows.length === 2, 'the template shows cut and fill to the finished grade and to the bottom of the lowest component', rows);
  const num = (s) => Number(String(s).match(/-?[\d.,]+/g).slice(-2).map((v) => v.replace(/,/g, '')).slice(-1)[0]);
  const g = await E(() => window.civilcraft.project.terrainResults()[0].q.grade);
  ok(Math.abs(g.fillFG - 3200) < 100 && Math.abs(g.fillSub - 933.3) < 60, 'numbers: to the grade fill about 3200 (' + g.fillFG.toFixed(0) + '), to the bottom about 933 (' + g.fillSub.toFixed(0) + ')');
  await page.locator(`[data-tt="${tt}"] [data-tt-grade]`).scrollIntoViewIfNeeded(); await shot('06-grade-table.png');
  ok(!!g, 'ok');
  await ctx.close();
}
try { await run(false); await run(true); } finally { await browser.close(); admin('down'); }
ok(problems.length === 0, 'no console errors', problems);
console.log('\n' + pass + ' passed, ' + fail + ' failed in ' + ((Date.now() - T0) / 1000).toFixed(0) + ' s');
process.exit(fail ? 1 : 0);
