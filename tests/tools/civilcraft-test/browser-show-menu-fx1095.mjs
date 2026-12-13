#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
// time-limit: 400
/**
 * browser-show-menu-fx1095.mjs — FX.1095: in the 3D toolbar the Show menu closes after a choice is clicked (and on a click in the 3D view or Escape).
 *   node tools/civilcraft-test/browser-show-menu-fx1095.mjs [--lab|--use]
 */
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { launch, labCookie, BASE } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lab = !process.argv.includes('--use');
const FILE = path.join(REPO, 'fixtures/showcase/civilcraft-hillside.civilcraft.json');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' });
if (lab) await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-fit', 'never'); } catch (e) { /* none */ } });
const page = await ctx.newPage(); page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto(`${BASE}/${lab ? 'lab' : 'use'}/civilcraft?${lab ? 'shot=1&' : ''}workspace=pro-cad1`, { waitUntil: 'load', timeout: 180000 });
await sleep(3000);
while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await sleep(150); }
await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.openText);
await page.evaluate(([t, n]) => window.civilcraft.openText(t, n), [fs.readFileSync(FILE, 'utf8'), path.basename(FILE)]);
await page.waitForFunction(() => window.civilcraft.project.points.length > 0);
await sleep(2000);
await page.evaluate(() => window.civilcraft.command('view3d')); await sleep(5000);
const isOpen = () => page.evaluate(() => !!document.querySelector('[data-3d-show-menu]').open);
const openIt = async () => { if (!(await isOpen())) await page.click('[data-3d-show-menu] > summary'); await sleep(300); };
await openIt(); ok(await isOpen(), 'Show menu opens');
const before = await page.evaluate(() => document.querySelector('[data-3d-show="triangles"]').checked);
await page.click('[data-3d-show="triangles"]'); await sleep(1500);
ok(await page.evaluate(() => document.querySelector('[data-3d-show="triangles"]').checked) !== before, 'the choice took effect');
ok(!(await isOpen()), 'menu closed after a choice is clicked');
await openIt();
const box = await page.evaluate(() => { const r = document.querySelector('[data-3d-show-menu]').closest('[data-3d-host], body').querySelector('canvas').getBoundingClientRect(); return { x: r.left + r.width * 0.8, y: r.top + r.height * 0.8 }; });
await page.mouse.click(box.x, box.y); await sleep(300);
ok(!(await isOpen()), 'menu closed by a click in the 3D view');
await openIt(); await page.keyboard.press('Escape'); await sleep(300);
ok(!(await isOpen()), 'menu closed by Escape');
ok(errs.length === 0, 'no page error ' + errs.join('|'));
await browser.close();
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
