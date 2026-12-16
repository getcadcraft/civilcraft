#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cc-1214.mjs — lane cc of the 2026-12-14 messages pass, headless, in classic and PRO-cad1:
 *   FX.1267  typed coordinates: default = from the last point; "Follow dynamic input" (Dyn on: last point, Dyn off: origin); # = origin
 *   FX.1268  DOOR / WINDOW prompts show the width in the drawing's units (Architectural, Decimal, metric)
 *   FX.1269  Properties > Totals > Objects: "2 lines", "1 block reference"
 *   FX.1220  SCRIPT: typed SCRIPT + the file picker, and a .scr dropped on the drawing
 *   node tools/cadcraft-test/browser-cc-1214.mjs [--shots <dir>]      (run as root; test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const T0 = Date.now();

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cc1214'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
const SCR = 'LINE 0,0 100,0\n\nCIRCLE 50,50 20\n';
const SCRFILE = '/tmp/claude-0/s/213607541555/scratchpad/three.scr';
fs.writeFileSync(SCRFILE, SCR);

async function open(layout) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.removeItem('cadcraft.cmdline'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push((layout || 'classic') + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push((layout || 'classic') + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft' + (layout ? '?workspace=' + layout : ''), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(700);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return { ctx, page };
}

try {
  for (const layout of [null, 'pro-cad1']) {
    const name = layout || 'classic';
    console.log('\n== ' + name);
    const { ctx, page } = await open(layout);
    const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '-' + n + '.png') }); };
    const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(160); };
    const prompt = () => page.evaluate(() => document.querySelector('[data-prompt], .cc-prompt')?.textContent || '');
    const hist = () => page.evaluate(() => [...document.querySelectorAll('[data-history] > *')].map((n) => n.textContent.trim()));
    const lines = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1 ?? e.a?.x, e.y1 ?? e.a?.y, e.x2 ?? e.b?.x, e.y2 ?? e.b?.y].map((n) => Math.round(n * 1e6) / 1e6)));
    const clear = async () => { await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => d.all().forEach((e) => d.remove(e.id))); }); };
    const setCoords = (v) => page.evaluate((val) => { const r = document.querySelector('input[name="ccTypedCoords"][value="' + val + '"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    const dynOn = (on) => page.evaluate((v) => { const b = document.querySelector('[data-dyn], [data-status-dyn], button[aria-label="Dyn"]'); return !!b; }, on);

    // ---------------------------------------------------------------- FX.1267
    console.log('-- FX.1267 typed coordinates');
    ok(await page.evaluate(() => document.querySelectorAll('input[name="ccTypedCoords"]').length === 3), 'Settings: the typed-coordinates setting has three choices');
    ok(await page.evaluate(() => document.querySelector('input[name="ccTypedCoords"][value="relative"]').checked), 'the default is still From the last point');
    const ddyn = await page.evaluate(() => !!window.cadcraft.host.settings?.dyn || document.querySelector('[data-dyn]')?.getAttribute('aria-pressed'));
    const runLine = async (a, b) => { await clear(); await typeCmd('LINE'); await typeCmd(a); await typeCmd(b); await page.keyboard.press('Enter'); await page.waitForTimeout(150); const l = await lines(); await page.keyboard.press('Escape'); return l[0] ? l[0].join() : 'none'; };
    ok(await runLine('1000,1000', '2000,1000') === '1000,1000,3000,2000', 'default, Dyn off: LINE 1000,1000 2000,1000 ends at 3000,2000');
    ok(await runLine('1000,1000', '#2000,1000') === '1000,1000,2000,1000', 'default: #2000,1000 is from the origin');
    await setCoords('follow');
    ok(await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings')).typedCoords === 'follow'), 'Follow dynamic input is remembered');
    const dynState = () => page.evaluate(() => document.querySelector('[data-dyn]')?.getAttribute('aria-pressed') ?? null);
    console.log('   dyn button state: ' + (await dynState()));
    ok(await runLine('1000,1000', '2000,1000') === '1000,1000,2000,1000', 'Follow, Dyn off: 2000,1000 is from the origin');
    await shot('coords-follow-off');
    // turn Dyn on with F12
    await page.click('[data-cmd-input]'); await page.keyboard.press('F12'); await page.waitForTimeout(200);
    const on = await page.evaluate(() => !!document.querySelector('.cc-dyn') && window.cadcraft.host?.settings?.dyn !== false);
    console.log('   dyn on? ' + on + ' ' + await page.evaluate(() => document.querySelector('[data-status] [aria-pressed], .cc-status [aria-pressed]') ? 'btn' : 'nobtn'));
    const runDyn = async () => { await clear(); await page.evaluate(() => { window.cadcraft.engine.text('LINE'); }); await page.waitForTimeout(150); await page.evaluate(() => { window.cadcraft.engine.text('1000,1000'); }); await page.waitForTimeout(150); await typeCmd('2000,1000'); await page.keyboard.press('Enter'); await page.waitForTimeout(150); const l = await lines(); await page.keyboard.press('Escape'); return l[0] ? l[0].join() : 'none'; };
    const r1 = await runDyn();
    await setCoords('relative');
    const r2 = await runDyn();
    ok(r1 === '1000,1000,3000,2000', 'Follow, Dyn on: from the last point (' + r1 + ')');
    console.log('   Dyn on: follow -> ' + r1 + ' ; relative -> ' + r2);
    ok(r1 === r2, 'Follow, Dyn on: the same as From the last point (' + r1 + ')');
    await shot('coords-follow-on');
    await page.keyboard.press('F12'); await page.waitForTimeout(150);
    await setCoords('absolute');
    ok(await runLine('1000,1000', '2000,1000') === '1000,1000,2000,1000', 'From the origin still works');
    await setCoords('relative');

    // ---------------------------------------------------------------- FX.1268
    console.log('-- FX.1268 DOOR / WINDOW prompts');
    await clear();
    await typeCmd('UNITS'); await typeCmd('A'); await typeCmd(''); await typeCmd('');
    await page.waitForTimeout(200);
    console.log('   units: ' + JSON.stringify(await page.evaluate(() => ({ l: window.cadcraft.doc.meta.lunits, p: window.cadcraft.doc.meta.luprec }))));
    console.log('   after UNITS: ' + (await hist()).slice(-5).join(' | '));
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    await typeCmd('WALL'); await typeCmd('0,0'); await typeCmd('#240,0'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    console.log('   after WALL: ' + (await hist()).slice(-6).join(' | ') + ' / entities ' + await page.evaluate(() => window.cadcraft.doc.all().length));
    await typeCmd('DOOR');
    let p = await prompt();
    ok(/single door, 2'-11 7\/16"\)/.test(p) && !/\d\.\d{3}/.test(p), 'Architectural: DOOR prompt shows the width as feet and inches: ' + p);
    await shot('door-arch');
    await page.keyboard.type('W'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    p = await prompt(); ok(/<2'-11 7\/16">/.test(p), 'the Width option reads the same: ' + p);
    await page.keyboard.press('Escape'); await page.waitForTimeout(100); await page.keyboard.press('Escape');
    await typeCmd('WINDOW');
    p = await prompt();
    ok(/fixed window, 3'-11 1\/4"\)/.test(p), 'Architectural: WINDOW prompt shows 3\'-11 1/4": ' + p);
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    // Decimal
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    await page.evaluate(() => { const m = window.cadcraft.doc.meta; m.lunits = 2; m.luprec = 4; });
    await typeCmd('DOOR'); p = await prompt();
    console.log('   decimal: ' + p);
    ok(/single door, 35\.4331\)/.test(p), 'Decimal: DOOR prompt shows a decimal width: ' + p);
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    // Metric
    await page.evaluate(() => { const m = window.cadcraft.doc.meta; m.units = 'millimeters'; m.lunits = 2; });
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    await typeCmd('WINDOW'); p = await prompt();
    console.log('   metric: ' + p);
    ok(/fixed window, 47\.2\d*\)/.test(p), 'Metric (decimal): WINDOW prompt shows a decimal width: ' + p);
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);

    // ---------------------------------------------------------------- FX.1269
    console.log('-- FX.1269 totals');
    await clear();
    await page.evaluate(() => { const m = window.cadcraft.doc.meta; m.units = 'millimeters'; m.lunits = 2; });
    await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('#100,0'); await typeCmd('#100,100'); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    await typeCmd('LINE'); await typeCmd('0,500'); await typeCmd('#100,500'); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    await page.click('[data-over]', { position: { x: 5, y: 5 } }).catch(() => {});
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
    await page.waitForTimeout(400);
    const tot = () => page.evaluate(() => document.querySelector('#cc-p-tobjects')?.textContent || null);
    let tv = await tot();
    ok(tv === '3 lines', 'two LINE commands made 3 lines; Totals, Objects reads "3 lines": ' + tv);
    await page.evaluate(() => { const [a] = window.cadcraft.doc.all(); window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().slice(0, 2).map((e) => e.id))); });
    await page.waitForTimeout(300);
    ok(await tot() === '2 lines', 'two selected: "2 lines": ' + await tot());
    await shot('totals');
    // a block reference and a circle
    await typeCmd('CIRCLE'); await typeCmd('300,300'); await typeCmd('20');
    await page.evaluate(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
    await page.waitForTimeout(300);
    tv = await tot();
    ok(/3 lines/.test(tv) && /1 circle(?!s)/.test(tv), 'mixed: "' + tv + '" (3 lines, 1 circle)');
    await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => d.add({ type: 'insert', name: 'X', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' })); window.cadcraft.host.setSelection(new Set(d.all().map((e) => e.id))); });
    await page.waitForTimeout(300);
    tv = await tot(); console.log('   with a block reference: ' + tv);
    ok(/1 block reference(?!s)/.test(tv), 'a single block reference reads "1 block reference": ' + tv);

    // ---------------------------------------------------------------- FX.1220
    console.log('-- FX.1220 SCRIPT');
    await clear();
    await typeCmd('LINE'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    await page.evaluate(() => { const m = window.cadcraft.doc.meta; m.units = 'millimeters'; m.lunits = 2; });
    const before = await page.evaluate(() => window.cadcraft.doc.all().length);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), (async () => { await page.click('[data-cmd-input]'); await page.keyboard.type('SCRIPT'); await page.keyboard.press('Enter'); })()]);
    await chooser.setFiles(SCRFILE);
    await page.waitForTimeout(1500);
    let kinds = await page.evaluate(() => window.cadcraft.doc.all().map((e) => e.type).sort().join(','));
    let h = (await hist()).slice(-4).join(' | ');
    console.log('   picked: ' + kinds + ' / ' + h);
    ok(kinds === 'circle,line', 'SCRIPT + the file picker: a line and a circle were drawn (' + kinds + ')');
    ok(/three\.scr/.test(h), 'the history names the script: ' + h);
    await shot('script-picked');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.cadcraft.doc.all().length) === before, 'one undo takes the whole script back');
    // drop
    await page.evaluate((txt) => {
      const dt = new DataTransfer(); dt.items.add(new File([txt], 'dropped.scr', { type: '' }));
      const st = document.querySelector('[data-stage]');
      st.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
      st.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      st.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, SCR);
    await page.waitForTimeout(1800);
    kinds = await page.evaluate(() => window.cadcraft.doc.all().map((e) => e.type).sort().join(','));
    h = (await hist()).slice(-4).join(' | ');
    console.log('   dropped: ' + kinds + ' / ' + h);
    ok(kinds === 'circle,line', 'a .scr dropped on the drawing runs: a line and a circle (' + kinds + ')');
    ok(/dropped\.scr/.test(h), 'the history names the dropped script: ' + h);
    await shot('script-dropped');
    await ctx.close();
  }
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
await browser.close();
const real = problems.filter((p) => !/429|favicon|ERR_|Failed to load resource/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed, ${Math.round((Date.now() - T0) / 1000)} s`);
process.exit(fail ? 1 : 0);
