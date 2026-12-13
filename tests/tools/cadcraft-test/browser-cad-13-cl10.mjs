#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/* cad-13 CL.10 probe: Circuit Simulator palettes in PRO-cad1; reports carets per palette group, inset, and takes pictures.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-13-cl10.mjs [--shots dir] [--layout pro-cad1] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = process.argv.slice(2), arg = (n, d) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
const SHOTS = arg('--shots', null), LAYOUT = arg('--layout', 'pro-cad1');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cad13b'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript((l) => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'done'], ['cc-workspace', l]]) localStorage.setItem(k, v); } catch {} }, LAYOUT);
const page = await ctx.newPage();
page.on('dialog', (d) => d.accept().catch(() => {}));   // a beforeunload prompt (unsaved-work guard) that nobody answers cancels the reload below: the 30 s goto timeout of 2026-12-10
await page.route(/\/dev\/addons\/index\.json(\?.*)?$/, async (route) => { const r = await route.fetch(); const j = await r.json(); if (!j.addons.includes('circuit')) j.addons.push('circuit'); await route.fulfill({ response: r, json: j }); });
await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:cadcraft:circuit:') || /^cc-ws-dock:|^cc-ws-windows:/.test(k)) localStorage.removeItem(k); });
await page.goto('about:blank');   // drop the first load's requests (a held PHP session lock made the next navigation wait 30 s)
// not 'networkidle': a lab page keeps a request in flight (sync, add-on loads) so it timed out at 30 s on 2026-12-10; the next line waits for the app itself
await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.cadcraft?.host && !!window.ccAddons, null, { timeout: 30000 });
// window.ccAddons exists BEFORE the loader has found the add-ons (app-addons.js sets it, then awaits loader.start(): 56 manifests and the installed
// packages), and setEnabled() of an id it does not know yet answers false and does nothing. The person's switch (Settings > Add-ons) only exists once the
// list is there, so wait for the list first. (0.14 note: "add-on activation timeout" = this race, not a slow activation: 8 s later circuit was still "off".)
await page.waitForFunction(() => window.ccAddons.list().some((x) => x.id === 'circuit'), null, { timeout: 60000 });
await page.evaluate(() => window.ccAddons.loader.whenStarted);   // and let start() finish: a switch thrown while it still activates the others is undone by it
await page.evaluate(() => window.ccAddons.loader.setEnabled('circuit', true));
await page.waitForFunction(() => window.ccAddons.list().some((x) => x.id === 'circuit' && x.state === 'active') && !!window.ccCircuit?.panels, null, { timeout: 20000 });
await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()));
await page.evaluate(() => window.ccCircuit.panels.show('parts')); await page.waitForTimeout(600);
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' | ' + JSON.stringify(extra) : '')); } };
const AD = '/assets/apps/cadcraft/dev/addons/circuit/core/';
// 1. carets: every group in the Parts palette has ONE caret, drawn by the layout on the right (no icon of ours inside the summary)
const carets = await page.evaluate(() => [...document.querySelectorAll('[data-cr-pal="parts"] details > summary')].map((s) => ({ g: s.parentElement.dataset.crPalGroup, icons: s.querySelectorAll('i').length, after: getComputedStyle(s, '::after').content })));
ok(carets.length >= 5 && carets.every((c) => c.icons === 0), 'Parts palette (' + LAYOUT + '): no caret icon of the add-on inside any group head (' + carets.length + ' groups)', carets.filter((c) => c.icons));
// 2. a circuit on the drawing: V 5 V, R turned a quarter turn, a meter on the output, ground
const made = await page.evaluate(async (AD) => {
  const S = await import(AD + 'sheet.js'), TD = await import(AD + 'todrawing.js');
  const s = S.newSheet('cad13');
  const v = S.placePart(s, 'V', 80, 160, 0, { dc: '5' }), r = S.placePart(s, 'R', 240, 80, 1, { value: '1k' }), r2 = S.placePart(s, 'R', 360, 160, 1, { value: '1k' }), g = S.placePart(s, 'GND', 220, 280), m = S.placePart(s, 'METER', 460, 80);
  S.connect(s, v.id + '.p', r.id + '.a'); S.connect(s, r.id + '.b', r2.id + '.a'); S.connect(s, r2.id + '.b', g.id + '.g'); S.connect(s, v.id + '.n', g.id + '.g'); S.connect(s, r.id + '.b', m.id + '.in');
  const content = TD.sheetToContent(s, { x: 0, y: 0 });
  const doc = window.cadcraft.doc; TD.placeContent(doc, content);
  window.cadcraft.host.zoomExtents && window.cadcraft.host.zoomExtents();
  return { n: content.entities.length };
}, AD).catch((e) => ({ err: String(e.message).slice(0, 200) }));
ok(made.n > 5, 'a circuit with a turned resistor and a meter is put on the drawing', made);
await page.waitForTimeout(600);
const run = await page.evaluate(() => { const r = window.ccCircuit.panels.run('op'); return { ok: r.ok, meters: (r.meters || []).map((m) => m.tag + '=' + m.v) }; });
ok(run.ok && run.meters.length === 1, 'the operating point runs and has one meter', run);
await page.waitForTimeout(500);
const tags = await page.evaluate(() => [...document.querySelectorAll('[data-cr-meter-reading]')].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent, w: r.width, vis: r.width > 0 && !e.closest('[hidden]') }; }));
ok(tags.length === 1 && tags[0].vis && /V$/.test(tags[0].text), 'the meter reading is drawn beside the meter on the drawing', tags);
// pan: the label follows the view
const before = await page.evaluate(() => { const r = document.querySelector('[data-cr-meter-reading]').getBoundingClientRect(); return [r.left, r.top]; });
await page.evaluate(() => { const v = window.cadcraft.view; v.cx += 40; if (window.cadcraft.host.redraw) window.cadcraft.host.redraw(); });
await page.waitForTimeout(500);
const after = await page.evaluate(() => { const r = document.querySelector('[data-cr-meter-reading]').getBoundingClientRect(); return [r.left, r.top]; });
ok(Math.abs(after[0] - before[0]) > 1 || Math.abs(after[1] - before[1]) > 1, 'the reading follows a pan of the view', { before, after });
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cl10-meter-' + LAYOUT + '.png') });
// 3. upright text: every visible attribute of the turned parts reads at world angle 0
const up = await page.evaluate(() => { const out = []; for (const e of window.cadcraft.doc.space.values()) if (e.type === 'insert' && e.attloc) for (const [k, a] of Object.entries(e.attloc)) { let w = ((e.rot || 0) + (a.rot || 0)) % (2 * Math.PI); if (w < 0) w += 2 * Math.PI; out.push([k, Math.min(w, 2 * Math.PI - w)]); } return out; });
ok(up.length > 0 && up.every((x) => x[1] < 1e-6), 'value text of the turned parts is upright on the drawing (' + up.length + ' texts)', up.filter((x) => x[1] >= 1e-6));
// 4. an edit takes the reading away (it would be stale)
await page.evaluate(() => { const doc = window.cadcraft.doc; doc.change('X', () => { doc.add({ type: 'line', x1: 0, y1: 0, x2: 10, y2: 10, layer: '0' }); }); });
await page.waitForTimeout(700);
ok(await page.evaluate(() => document.querySelectorAll('[data-cr-meter-reading]').length === 0), 'a change to the drawing takes the reading away (it is stale)');
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cl10-' + LAYOUT + '.png') });
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
