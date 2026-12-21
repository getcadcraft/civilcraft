#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-roomair-comfort.mjs — Room air comfort in /lab/bimcraft (0.16 FX.1355), headless-driven, on the typed 4 x 3 m room (no model needed).
 *   tools/gpu-remote/run.sh --session w5-fx1355 --lab --timeout 900 -- tools/bimcraft-test/browser-roomair-comfort.mjs [--seconds 40]
 * Runs the room-air result, puts two people in it, assesses comfort (PMV/PPD, draught rate, local air speed at head/neck/torso/ankles), draws the
 * comfort plane, keeps the design, changes the supply, runs again, compares the two designs, downloads the HTML and PDF reports. Fails on a console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const SECONDS = args.includes('--seconds') ? Number(args[args.indexOf('--seconds') + 1]) : 40;
const SHOTS = path.join(REPO, 'tmp/shots/roomair-comfort');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location().url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const ra = (k) => `[data-ra="${k}"]`, cf = (k) => `[data-cf="${k}"]`;
const setArea = async (sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'change'); };
async function runAndAssess(label) {
  await page.click(ra('run'));
  await page.waitForSelector('[data-ra-result], [data-ra-error]', { timeout: 8 * 60000 });
  ok(!(await page.$('[data-ra-error]')), label + ': the room-air run ended without an error', await page.$('[data-ra-error]').then((e) => e && e.textContent()));
  await page.click(cf('assess'));
  await page.waitForSelector('[data-cf-occupants]', { timeout: 15000 });
}
try {
  try { console.log('machine: ' + await machine(page)); } catch { /* no page yet */ }
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('cc-addons:bimcraft'); Object.keys(localStorage).filter((k) => k.startsWith('cc-addon:bimcraft:roomair')).forEach((k) => localStorage.removeItem(k)); } catch { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('roomair', true));
  await page.waitForFunction(() => window.ccAddons.list().find((x) => x.id === 'roomair')?.state === 'active', null, { timeout: 30000 });
  ok(true, 'Room air add-on switched on in /lab/bimcraft');
  await page.click('[data-rtab="addon-roomair-roomair"]');
  await page.waitForSelector('[data-ra-root]', { state: 'attached', timeout: 20000 });
  // a 4 x 3 m room, a supply over the desk and a return; heat of two people typed as sources
  await setArea(ra('terminals'), 'supply, 1000, 1500, 2700, 600, 600, 60, 15, 90\nreturn, 3200, 1500, 2700, 600, 600, 60');
  await setArea(ra('sources'), '900, 1300, 0, 1300, 1700, 1100, 80, 40\n2800, 1300, 0, 3200, 1700, 1700, 100, 40');
  await page.fill(ra('seconds'), String(SECONDS)); await page.dispatchEvent(ra('seconds'), 'change');

  // the comfort controls only exist with a result: run first
  await page.click(ra('run'));
  await page.waitForSelector('[data-ra-result], [data-ra-error]', { timeout: 8 * 60000 });
  ok(!(await page.$('[data-ra-error]')), 'first design: the room-air run ended without an error');
  ok(!!(await page.$('[data-cf="assess"]')), 'the comfort section shows under the result');
  await setArea('[data-cf="occupants"]', 'seated, 1100, 1500, 0, 1.2, 0.7, Desk 1\nstanding, 3000, 1500, 0, 1.6, 0.7, Visitor\nlying, 400, 400, 0, 0.8, 1.0, Sofa');
  await page.click(cf('assess'));
  await page.waitForSelector('[data-cf-occupants]', { timeout: 15000 });
  const rows = await page.$$eval('[data-cf-occupants] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
  console.log('  rows ' + JSON.stringify(rows));
  ok(rows.length === 3 && rows.every((r) => Number.isFinite(parseFloat(r[2])) && Number.isFinite(parseFloat(r[3]))), 'PMV and PPD for each of the three people (seated, standing, lying)');
  ok(rows.every((r) => parseFloat(r[3]) >= 5 && parseFloat(r[3]) <= 100), 'PPD between 5 and 100 %');
  const local = await page.$$eval('[data-cf-local] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
  ok(local.length === 3 && local[0].length === 9 && local.every((r) => r.slice(1).every((v) => Number.isFinite(parseFloat(v)))), 'local air speed and draught rate at head, neck, torso and ankles for each person', local);
  const hasCanvas = await page.evaluate(() => { const c = document.querySelector('[data-cf-canvas]'); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 28) s.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return { w: c.width, colours: s.size, kind: c.getAttribute('data-cf-canvas') }; });
  ok(hasCanvas && hasCanvas.w > 50 && hasCanvas.colours >= 2 && hasCanvas.kind === 'zone', 'uncomfortable-zone plane drawn (' + (hasCanvas && hasCanvas.w) + ' px, ' + (hasCanvas && hasCanvas.colours) + ' colours)', hasCanvas);
  await (await page.$('[data-ra-result]')).screenshot({ path: path.join(SHOTS, 'a-zones.png') });
  await page.selectOption(cf('q'), 'pmv');
  ok((await page.getAttribute('[data-cf-canvas]', 'data-cf-canvas')) === 'pmv', 'plane switched to PMV');
  await page.selectOption(cf('q'), 'dr');
  ok((await page.getAttribute('[data-cf-canvas]', 'data-cf-canvas')) === 'dr', 'plane switched to draught rate');
  await (await page.$('[data-cf-view]')).screenshot({ path: path.join(SHOTS, 'a-dr.png') });
  await page.selectOption(cf('q'), 'zone');
  ok(/under|over|limit|broken|No limit/i.test(await page.textContent('[data-cf-violations]')), 'violations (or none) are listed with their limits');
  ok(/ppm/.test(await page.textContent('[data-cf-room]')), 'room line: vertical difference, effectiveness and CO2');
  const before = { pmv: rows.map((r) => r[2]), viol: (await page.$$('[data-cf-violations] li')).length };
  await page.click(cf('keep'));
  // design B: more air at a warmer supply
  await setArea(ra('terminals'), 'supply, 1000, 1500, 2700, 600, 600, 30, 19, 80\nreturn, 3200, 1500, 2700, 600, 600, 30');
  await runAndAssess('second design');
  ok(!!(await page.$('[data-cf-compare]')), 'the kept design is shown against the new one');
  const cmp = await page.$$eval('[data-cf-compare] tbody tr', (r) => r.map((x) => [x.getAttribute('data-cf-metric'), ...[...x.children].slice(1).map((c) => c.textContent)]));
  console.log('  compare ' + JSON.stringify(cmp));
  ok(cmp.length >= 8 && cmp.some((r) => r[0] === 'ppdMean' && r[1] !== '-' && r[2] !== '-' && r[3] !== '-'), 'a comparison table with before, after, change and better or worse');
  await (await page.$('[data-ra-result]')).screenshot({ path: path.join(SHOTS, 'b-compare.png') });
  const [h] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click(cf('html'))]);
  const html = fs.readFileSync(await h.path(), 'utf8');
  ok(/<table>/.test(html) && /Desk 1/.test(html) && /Before and after/.test(html) && /Not yet compared|not yet been compared|certificate/i.test(html), 'HTML report: assumptions, per-person results, violations, before and after, limits');
  const [pd] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(cf('pdf'))]);
  const pdf = fs.readFileSync(await pd.path());
  ok(pdf.slice(0, 5).toString() === '%PDF-' && pdf.length > 1500, 'PDF report downloaded (' + pdf.length + ' bytes)');
  fs.copyFileSync(await pd.path(), path.join(SHOTS, 'report.pdf')); fs.writeFileSync(path.join(SHOTS, 'report.html'), html);
  await page.screenshot({ path: path.join(SHOTS, 'c-page.png') });
} catch (e) {
  fail++; console.log('  FAIL ' + (e.message || e).split('\n')[0]);
  try { await page.screenshot({ path: path.join(SHOTS, 'fail.png') }); } catch { /* none */ }
} finally {
  const real = problems.filter((p) => !/favicon|api\/v1\/hardware|status of 429.*(library\/connect-auto|account\/library-session)/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
