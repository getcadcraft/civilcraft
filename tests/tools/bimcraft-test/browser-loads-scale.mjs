#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-loads-scale.mjs — MW.350: the loads as a number scale on the model (Daylight tab, Show on the model), in the lab: headless, real clicks.
 *   node tools/bimcraft-test/browser-loads-scale.mjs [--shots <dir>]
 * Run as root: a session minted for its own test admin. Fails on any console error. Opens the showcase house.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
// gpu-with: fixtures/showcase/bimcraft-house.ifc
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

import { launch, labCookie } from '../gpu-remote/browser.mjs';
const browser = await launch({});
const problems = [], jsUrls = new Set();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
// when another session has the viewcube module out of the tree, serve the committed copy (--viewcube <file>) so this check can run
const vi = process.argv.indexOf('--viewcube');
if (vi > 0) await page.route('**/bimcraft/dev/m3d/viewcube-three.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(process.argv[vi + 1], 'utf8') }));
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (/\.js(\?|$)/.test(r.url())) jsUrls.add(r.url()); if (r.status() === 404) problems.push('404 ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' ' + String(e.stack).split('\n').slice(1, 4).join(' ')));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');

try {
  const os = await import('node:os');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bc-loads-scale-')), 'house.ifc');
  fs.copyFileSync(HOUSE, file);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.setInputFiles('[data-file]', file);
  await waitStatus(/Opened /, 90000);
  await page.locator('.tour-toast [data-k="no"]').click({ timeout: 3000 }).catch(() => {});
  await page.click('[data-rtab="daylight"]');
  await page.click('[data-day-run]');
  await page.waitForSelector('[data-energy]');
  await page.evaluate(() => { document.querySelector('[data-energy]').open = true; });
  await page.click('[data-energy-run]');
  await page.waitForSelector('[data-energy-row]');
  const rooms = await page.$$eval('[data-energy-row]', (r) => r.length);
  // 1. Show on the model, Heat loss
  await page.selectOption('[data-energy-show-what]', 'heat');
  await page.click('[data-rtab="color"]');
  await page.waitForSelector('[data-scale-head]');
  const head = await page.textContent('[data-scale-head]');
  ok(/W/.test(head) && !/W\/m²/.test(head), 'Heat loss: the scale says numbers in W', head);
  let rows = await page.$$eval('[data-legend] [data-legend-row]', (b) => b.map((x) => x.textContent));
  ok(rows.length >= 1, 'the legend has bands: ' + rows.join(' | '));
  const info = () => page.evaluate(() => { const l = window.bimcraftColor.legend(); return { kind: l.kind, unit: l.unit, n: l.legend.filter((x) => !x.none).reduce((a, x) => a + x.count, 0), none: l.legend.filter((x) => x.none).reduce((a, x) => a + x.count, 0), max: l.max, colors: new Set([...l.colorOf.values()]).size }; });
  const a = await info();
  ok(a.kind === 'scale' && a.unit === 'W' && a.n === rooms && a.none === 0, 'every room (' + rooms + ') has a colour, none grey', JSON.stringify(a));
  await shot(page, 'loads-scale-heat');
  // 2. per m2
  await page.click('[data-rtab="daylight"]');
  await page.selectOption('[data-energy-show-how]', 'per');
  const b = await info();
  ok(b.unit === 'W/m²' && b.max !== a.max, 'Per m² of floor: unit W/m², the numbers change', JSON.stringify(b));
  // 3. top band isolates, Shift+H shows all
  await page.click('[data-rtab="color"]');
  await page.click('[data-legend-row="0"]');
  await page.waitForTimeout(300);
  const iso = await status();
  ok(/^Showing the \d+ elements? with /.test(iso) && await page.getAttribute('[data-legend-row="0"]', 'aria-pressed') === 'true', 'clicked the top band: only those rooms', iso);
  await shot(page, 'loads-scale-isolated');
  await page.keyboard.press('Shift+H');
  await page.waitForTimeout(300);
  ok(/every element/i.test(await status()), 'Shift+H shows all', await status());
  // 4. 3D: the rooms are tinted and the fabric pale; pointing at a room shows its card
  const box = await page.locator('[data-canvas]').boundingBox();
  let seen = null;
  for (let j = 3; box && j <= 13 && !seen; j++) for (let i = 3; i <= 13 && !seen; i++) {
    await page.mouse.move(box.x + (box.width * i) / 16, box.y + (box.height * j) / 16);
    await page.waitForTimeout(110);
    seen = await page.evaluate(() => document.querySelector('[data-scale-card]')?.textContent || null);
  }
  ok(/heat loss .* W.*cooling peak .* W/.test(seen || ''), 'pointing at a room in 3D shows its three values', String(seen));
  const tall = await page.evaluate(() => document.querySelector('[data-scale-card]')?.getBoundingClientRect().height ?? 999);
  ok(tall < 160, 'the card is a small box by the pointer', String(tall));
  await shot(page, 'loads-scale-3d');
  // 3b. MW.350 rest: the card on the plan, the diverging palette, the add-on's entry, the scale on a sheet
  await page.click('[data-rtab="daylight"]');
  await page.selectOption('[data-energy-show-how]', 'total');
  const seq = await page.evaluate(() => window.bimcraftColor.legend().palette);
  await page.selectOption('[data-energy-show-palette]', 'diverging');
  const div = await page.evaluate(() => { const l = window.bimcraftColor.legend(); return { palette: l.palette, colors: [...new Set(l.colorOf.values())].slice(0, 3) }; });
  ok(seq === 'sequential' && div.palette === 'diverging', 'the palette choice: sequential, then diverging', JSON.stringify(div));
  const opts = await page.$$eval('[data-energy-show-what] option', (o) => o.map((x) => x.value));
  const addon = await page.evaluate(() => !!window.ccEuLoads);
  const addonLine = await page.evaluate(() => document.querySelector('[data-energy-show-addon]')?.textContent || '');
  ok(addon ? opts.includes('eu-design') : !opts.includes('eu-design') && /add-on/i.test(addonLine), 'the add-on entry: only when that add-on is on, a plain line when it is off', opts.join(',') + ' addon=' + addon);
  // an add-on's entry (a stand-in registers the way the European loads add-on does): it joins the list, colours the rooms, and goes when it is switched off
  await page.evaluate(() => window.bimcraftLoadsShow.register({ id: 'eu-design', label: 'Design heat load (test)', unit: 'W', unitPer: 'W/m²', valueOf: (guid, per) => (guid ? (per ? 30 : 1000 + guid.length) : null) }));
  await page.waitForSelector('[data-energy-show-what] option[value="eu-design"]', { state: 'attached' });
  await page.selectOption('[data-energy-show-what]', 'eu-design');
  const ed = await page.evaluate(() => { const l = window.bimcraftColor.legend(); return { unit: l?.unit, kind: l?.kind, what: l?.what }; });
  ok(ed.kind === 'scale' && ed.unit === 'W' && /Design heat load/.test(ed.what), 'the add-on entry colours the rooms', JSON.stringify(ed));
  ok(/Design heat load/.test(await status()), 'the status line names the add-on entry', await status());
  await page.evaluate(() => window.bimcraftLoadsShow.unregister('eu-design'));
  ok(await page.evaluate(() => window.bimcraftColor.legend() === null), 'the add-on switched off: its colouring goes');
  ok(await page.evaluate(() => !document.querySelector('[data-energy-show-what] option[value="eu-design"]')), 'the add-on switched off: its entry leaves the list');
  await page.selectOption('[data-energy-show-what]', 'heat');
  await page.click('[data-model-toggle]');   // the plan
  await page.waitForFunction(() => (window.bimcraftPlan?.view?.scene?.rooms || []).some((r) => r.poly?.length), null, { timeout: 60000 }).catch(() => {});
  await page.evaluate(() => window.bimcraftPlan?.view?.render?.());
  const card = await page.evaluate(async () => {
    const pv = window.bimcraftPlan?.view; if (!pv) return { noplan: true };
    const m = window.bimcraftColor.model(), l = window.bimcraftColor.legend();
    const room = (pv.scene?.rooms || []).find((r) => r.poly?.length && l.colorOf.has(r.key));
    if (!room) return { rooms: (pv.scene?.rooms || []).length };
    const c = room.poly.reduce((a, q) => [a[0] + q[0] / room.poly.length, a[1] + q[1] / room.poly.length], [0, 0]);
    const r = pv.canvas.getBoundingClientRect(), pt = pv.toScreen(c);
    return { x: r.left + pt.x, y: r.top + pt.y, key: room.key, n: pv.scene.rooms.length };
  });
  if (card.x !== undefined) {
    await page.mouse.move(card.x - 20, card.y - 20); await page.mouse.move(card.x, card.y, { steps: 3 }); await page.waitForTimeout(300);
    const txt = await page.textContent('[data-scale-card]').catch(() => null);
    ok(/heat loss .* W/.test(txt || ''), 'pointing at a colored room on the plan shows its card', String(txt));
    await shot(page, 'loads-scale-plan-card');
  } else ok(false, 'a colored room on the plan to point at', JSON.stringify(card));
  const sheetInfo = await page.evaluate(async () => {
    const A = window.bimcraftRes?.api; if (!A) return { noapi: true };
    if (!A.S.data) A.prepareWorkspace();
    const RS = await import('/assets/apps/bimcraft/dev/res-sheets.js');
    const input = A.ask('sheetInput'), pl = input.plans[0];
    const sheet = RS.composeSheet({ number: 'L-1', title: 'Loads', paper: 'a3', views: [{ kind: 'plan', ref: pl.ref, x: 200, y: 140, ratio: 100 }] }, input, { ...A.ask('sheetOpts'), paper: 'a3', units: A.units() });
    const fills = sheet.items.filter((i) => i.t === 'fill' && i.look && i.color);
    const texts = sheet.items.filter((i) => i.t === 'text').map((i) => i.s);
    const pdf = RS.setPdf([sheet], { paper: 'a3', title: 'loads' });
    const raw = typeof pdf === 'string' ? pdf : new TextDecoder('latin1').decode(pdf);
    return { fills: fills.length, head: texts.find((x) => /to .* W/.test(x)) || null, pdf: pdf?.length || 0, inPdf: /Heat loss: \S+ to \S+ W/.test(raw) };
  });
  ok(sheetInfo.fills >= 2 && !!sheetInfo.head && sheetInfo.pdf > 500 && sheetInfo.inPdf, 'a plan on a sheet carries the room fills and the legend, and prints to PDF', JSON.stringify(sheetInfo));
  await page.click('[data-model-toggle]');   // back to 3D
  await page.click('[data-rtab="color"]');
  // 5. Off
  await page.click('[data-color-off]');
  const off = await page.evaluate(() => ({ lg: window.bimcraftColor.legend(), spaces: document.querySelector('[data-toggle="spaces"]')?.getAttribute('aria-pressed') }));
  ok(off.lg === null && off.spaces !== 'true', 'Off: the model\'s own colours are back, Spaces back as it was');
  const dirty = await page.evaluate(() => document.title + '|' + (document.querySelector('[data-dirty], .is-dirty') ? 'dirty' : 'clean'));
  ok(!/dirty/.test(dirty), 'the model is not marked changed', dirty);
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e));
  if (problems.some((x) => /Missing catch|Unexpected/.test(x))) {   // a script that does not parse: name it (it is somebody's file in flight)
    const bad = await page.evaluate(async (urls) => { const o = []; for (const u of urls) { try { await import(u); } catch (er) { if (er instanceof SyntaxError) o.push(u + ': ' + er.message); } } return o; }, [...jsUrls]).catch(() => []);
    console.log('  SYNTAX ' + bad.join(' | '));
  }
}
const limited = problems.filter((x) => /status of 429\b/.test(x)).length;   // the server's rate limit on a busy day: counted and said, not an app error
const errors = problems.filter((x) => !/status of 429\b/.test(x));
console.log('  note ' + limited + ' rate-limit (429) console lines set aside');
ok(errors.length === 0, 'no console errors', errors.join(' || ').slice(0, 400));
await browser.close();
console.log(fail ? '\n' + fail + ' FAILED, ' + pass + ' passed' : '\nall ' + pass + ' loads-scale checks passed');
process.exit(fail ? 1 : 0);
