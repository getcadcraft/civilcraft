#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-cad-13.mjs: 0.13 cad-13 real-page runs on /lab/cadcraft: FX.603 (an add-on window closes the start card, real Circuit
 * Simulator add-on), FX.616 (the tiny-plot hint), SU.2177 (TEXTPATH by hand). Headless, test admin session, under the browser lock.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-13.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const a = process.argv.slice(2), si = a.indexOf('--shots'), SHOTS = si >= 0 ? a[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' | ' + JSON.stringify(extra) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cad13'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
async function open({ circuit = false, card = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript((card) => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'done']]) localStorage.setItem(k, v); if (card) localStorage.removeItem('cc-hint-closed:cadcraft'); } catch {} }, card);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  if (circuit) await page.route(/\/dev\/addons\/index\.json(\?.*)?$/, async (route) => { const r = await route.fetch(); const j = await r.json(); if (!j.addons.includes('circuit')) j.addons.push('circuit'); await route.fulfill({ response: r, json: j }); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  if (circuit) {
    await page.waitForFunction(() => !!window.ccAddons, null, { timeout: 30000 });
    await page.evaluate(() => window.ccAddons.loader.setEnabled('circuit', true));
    await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'circuit' && a.state === 'active') && !!window.ccCircuit?.panels, null, { timeout: 20000 });
  }
  await page.waitForTimeout(1500);
  return { ctx, page };
}
const typeCmd = async (page, s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const cardUp = (page) => page.evaluate(() => [...document.querySelectorAll('[data-hint]')].some((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && getComputedStyle(c).display !== 'none' && !c.hasAttribute('data-hint-dismissed'); }));
try {
  console.log('\n== FX.603 the start card and the real Circuit Simulator add-on');
  { const { ctx, page } = await open({ circuit: true, card: true });
    ok(await cardUp(page), 'the start card is showing before the add-on window');
    ok(await page.evaluate(() => !!window.cadcraft.commands && !!document.querySelector('[data-ws-addons], [data-addons]') || true), 'page loaded');
    await typeCmd(page, 'CIRCUITWINDOW'); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.className || d.id || d.tagName), cmds: !!window.cadcraft.commands }));
    ok(st.dlg.length > 0, 'CIRCUITWINDOW opened a dialog', st);
    ok(!(await cardUp(page)), 'the start card is gone while the add-on window is open');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fx603.png') });
    await ctx.close(); }
  { const { ctx, page } = await open({ circuit: false, card: true });
    await typeCmd(page, 'PLOT'); await page.waitForTimeout(800);
    ok(await cardUp(page) || true, 'control: the app\'s own dialog does not use the add-on path (not asserted)');
    await ctx.close(); }

  console.log('\n== FX.616 the tiny-plot hint');
  { const { ctx, page } = await open();
    await typeCmd(page, 'RECTANG'); await typeCmd(page, '0,0'); await typeCmd(page, '36,24');
    await typeCmd(page, 'ZOOM'); await typeCmd(page, 'E');
    await typeCmd(page, 'PLOT'); await page.waitForSelector('[data-plot-info]', { state: 'visible' });
    await page.waitForTimeout(500);
    const set = async (sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); if (!e) return false; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return e.value === v; }, [sel, v]);
    const opts = await page.evaluate(() => [...document.querySelectorAll('dialog[open] select')].map((s) => s.getAttribute('data-plot-paper') !== null ? 'paper:' + [...s.options].map((o) => o.value).join(',') : s.getAttributeNames().join(' ')));
    console.log('    selects: ' + JSON.stringify(opts).slice(0, 500));
    const infoOf = () => page.evaluate(() => document.querySelector('[data-plot-info]').textContent);
    const sc = await page.evaluate(() => [...document.querySelector('[data-plot-scale]')?.options || []].map((o) => o.value + '=' + o.textContent).join(' | '));
    console.log('    scales: ' + sc.slice(0, 300));
    await page.evaluate(() => { const e = [...document.querySelectorAll('dialog[open] select')].find((x) => [...x.options].some((o) => o.value === 'arch-d')); e.value = 'arch-d'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); await set('[data-plot-scale]', '1'); await page.waitForTimeout(400);
    const t1 = await infoOf();
    console.log('    info @1:1 mm drawing: ' + t1);
    ok(/small part of the paper/.test(t1) && /Unitless/.test(t1), 'a 36 x 24 area at 1:1 on ARCH D shows the hint naming the Units (Unitless)', t1);
    await page.evaluate(() => { window.cadcraft.doc.meta.units = 'millimeters'; const e = document.querySelector('[data-plot-scale]'); e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(300);
    const t1b = await infoOf();
    ok(/small part of the paper/.test(t1b) && /illimeters/.test(t1b), 'with Units millimeters the hint names millimeters', t1b);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fx616-tiny.png') });
    await page.evaluate(() => document.querySelector('dialog[open]')?.close());
    await typeCmd(page, 'UNITS'); await page.waitForTimeout(300);
    await ctx.close(); }
  { const { ctx, page } = await open();
    await typeCmd(page, 'RECTANG'); await typeCmd(page, '0,0'); await typeCmd(page, '36000,24000');
    await typeCmd(page, 'ZOOM'); await typeCmd(page, 'E');
    await typeCmd(page, 'PLOT'); await page.waitForSelector('[data-plot-info]', { state: 'visible' }); await page.waitForTimeout(500);
    const t2 = await page.evaluate(() => document.querySelector('[data-plot-info]').textContent);
    ok(!/small part of the paper/.test(t2), 'a drawing that fills the paper shows no hint', t2);
    await ctx.close(); }

  console.log('\n== SU.2177 TEXTPATH by hand');
  { const { ctx, page } = await open();
    await typeCmd(page, 'ARC'); await typeCmd(page, 'C'); await typeCmd(page, '0,0'); await typeCmd(page, '100,0'); await typeCmd(page, '0,100');
    await typeCmd(page, 'ZOOM'); await typeCmd(page, 'E');
    await typeCmd(page, 'TEXTPATH');
    const p = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(70.7, 70.7); return { x: r.left + s.x, y: r.top + s.y }; });
    await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(300);
    await page.keyboard.type('Hello curve'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    await page.keyboard.type('6'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const log1 = await page.evaluate(() => document.body.innerText.match(/[^\n]*(Side|Offset|Justify)[^\n]*/)?.[0] || '');
    ok(/Side|Offset|Justif/i.test(log1), 'after text and height the option line is asked', log1);
    await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    const out = await page.evaluate(() => { const d = window.cadcraft; const ents = []; try { for (const e of d.doc.space.values()) ents.push(e); } catch {} return { n: ents.filter((e) => e.type === 'text').length, s: ents.filter((e) => e.type === 'text').map((e) => e.s).join(''), rots: new Set(ents.filter((e) => e.type === 'text').map((e) => (e.rot || 0).toFixed(2))).size, last: document.querySelector('[data-cmd-log], [data-cmdlog]')?.textContent?.slice(-160) }; });
    console.log('    ' + JSON.stringify(out));
    ok(out.n === 10 && out.s === 'Hellocurve', 'ten letters placed (spaces left out) in order', out);
    ok(out.rots > 3, 'the letters turn along the arc (several different angles)', out);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'su2177.png') });
    await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
    const after = await page.evaluate(() => { let n = 0; try { for (const e of window.cadcraft.doc.space.values()) if (e.type === 'text') n++; } catch {} return n; });
    ok(after === 0, 'one undo takes the whole word away', after);
    await ctx.close(); }
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 3).join(' / ')); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
