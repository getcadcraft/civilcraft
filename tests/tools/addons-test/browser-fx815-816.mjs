#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx815-816.mjs — FX.815 (Pool generator: dated outputs, pipe-size and equipment tables on the sheet, zoom to the drawing after Draw) and
 * FX.816 (MEP drafting: millimetres on the first run in a blank file, a duct size prompt that takes a size or an airflow), headless, /lab/cadcraft.
 *   node tools/addons-test/browser-fx815-816.mjs [--shots dir]     (shots default: tmp/shots/fx815-816). Run as root; wrap in flock /var/lock/cmp-browser.lock.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/fx815-816'));
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString());

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });   // the "I'm new" offer would cover the command box
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (s, wait = 200) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(wait); };
const typeAll = async (...list) => { for (const s of list) await typeCmd(s); };
const history = () => page.$$eval('.cc-history li', (ls) => ls.map((l) => l.textContent));

const fresh = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); const st = JSON.parse(localStorage.getItem('cadcraft.settings') || '{}'); st.typedCoords = 'absolute'; localStorage.setItem('cadcraft.settings', JSON.stringify(st)); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host && !!window.ccAddons);
};
const enable = async (id) => { await page.evaluate((i) => window.ccAddons.loader.setEnabled(i, true), id); await page.waitForFunction((i) => window.ccAddons.list().some((a) => a.id === i && a.state === 'active'), id, { timeout: 15000 }); await page.waitForTimeout(600); };
const download = async (act) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate((a) => document.querySelector('[data-pool-panel] [data-pool-act="' + a + '"]').click(), act)]); return fs.readFileSync(await d.path(), 'utf8'); };
try {
  console.log('== FX.815 pool');
  await fresh();
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:cadcraft:pool')) localStorage.removeItem(k); });
  await enable('pool');
  await page.waitForFunction(() => !!document.querySelector('[data-pool-panel] [data-pool-act="draw"]'), null, { timeout: 15000 });
  await page.evaluate(() => { const i = document.querySelector('[data-pool-panel] [data-pool="length"]'); i.value = '10000'; i.dispatchEvent(new Event('change', { bubbles: true })); const w = document.querySelector('[data-pool-panel] [data-pool="width"]'); w.value = '5000'; w.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => window.cadcraft.doc.all().length);
  await page.evaluate(() => document.querySelector('[data-pool-panel] [data-pool-act="draw"]').click());
  await page.waitForTimeout(2500);
  const out = await page.evaluate(() => {
    const d = window.cadcraft.doc, ents = d.all().filter((e) => String(e.layer).startsWith('POOL-')), v = window.cadcraft.view;
    const texts = ents.filter((e) => e.type === 'text').map((e) => e.s);
    const pts = ents.flatMap((e) => (e.pts ? e.pts : e.type === 'line' ? [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }] : e.type === 'text' ? [{ x: e.x, y: e.y }] : []));
    const box = pts.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [1e18, 1e18, -1e18, -1e18]);
    const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0], r = cv.getBoundingClientRect();
    const a = v.toScreen(box[0], box[1]), b = v.toScreen(box[2], box[3]);
    const xs = [a.x, b.x], ys = [a.y, b.y];
    return { n: ents.length, table: ents.filter((e) => e.layer === 'POOL-TABLE').length, texts, inside: Math.min(...xs) >= -2 && Math.max(...xs) <= r.width + 2 && Math.min(...ys) >= -2 && Math.max(...ys) <= r.height + 2, scr: [xs, ys, r.width, r.height] };
  });
  ok(out.n > before && out.table > 10, 'Draw put the sheet and its table lines in the drawing', JSON.stringify([out.n, out.table]));
  ok(out.texts.includes('Pipes') && out.texts.includes('Equipment') && out.texts.some((s) => /^DN\d+$/.test(s)) && out.texts.includes('Filter') && out.texts.includes('Pump'), 'the sheet has a pipe-size table and an equipment table', out.texts.join('|').slice(0, 300));
  ok(out.inside, 'after Draw the whole sheet is on screen (no typing of Zoom)', JSON.stringify(out.scr));
  await shot('01-pool-sheet');
  const csv = await download('csv'), md = await download('md');
  ok(/Made \(UTC\),\d{4}-\d\d-\d\d \d\d:\d\d UTC/.test(csv) && /Figure set,[0-9a-f]{8}/.test(csv) && /10000 x 5000 mm/.test(csv), 'the CSV carries the date (UTC), the figure set code and key inputs', csv.split('\n').slice(0, 6).join(' / '));
  ok(/Made \(UTC\): \d{4}-\d\d-\d\d \d\d:\d\d UTC/.test(md) && /Figure set: [0-9a-f]{8}/.test(md), 'the calculation page carries them too');
  const ifc = await download('ifc').catch(() => '');
  ok(/Pool figures made \d{4}-\d\d-\d\d \d\d:\d\d UTC, figure set [0-9a-f]{8}/.test(ifc) && /MadeAtUtc/.test(ifc), 'the IFC carries them', ifc.slice(0, 200));

  console.log('\n== FX.816 first duct in a blank file');
  await fresh();
  await enable('mepdraft');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('CLEAR', () => { for (const e of d.all()) d.remove(e.id); }); });
  const u0 = await page.evaluate(() => window.cadcraft.doc.meta.units);
  ok(u0 === '', 'a blank file has no units', JSON.stringify(u0));
  await typeCmd('MEPDUCT', 300);
  const h1 = await history();
  ok(h1.some((l) => /had no units, so it is now set to millimetres/.test(l)), 'the first duct says plainly that the drawing is now in millimetres', h1.slice(-4).join(' | '));
  ok(await page.evaluate(() => window.cadcraft.doc.meta.units) === 'millimeters', 'and the drawing units are millimetres');
  await shot('02-units');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // the size prompt (option Z): an airflow, then a plain number
  await typeAll('MEPDUCT', 'Z', '400 l/s');
  const h2 = await history();
  ok(h2.some((l) => /Took 400 l\/s as an airflow and sized the duct by equal friction/.test(l)), 'the duct size prompt takes "400 l/s" as an airflow and says so', h2.slice(-3).join(' | '));
  await typeAll('Z', '500');
  const h3 = await history();
  ok(h3.some((l) => /Took that as the width and kept the height/.test(l)), 'a plain number is taken as a size and it says so', h3.slice(-3).join(' | '));
  await typeCmd('', 200); await page.keyboard.press('Escape');
  // the run options window, same input
  await typeCmd('MEPDUCT', 300);
  const set = await page.evaluate(() => { const i = document.querySelector('[data-addon-palette$="mepopts"] [data-mep-size="duct"]'); if (!i) return null; i.value = '0.4 m3/s'; i.dispatchEvent(new Event('change', { bubbles: true })); return true; });
  await page.waitForTimeout(300);
  const note = await page.evaluate(() => (document.querySelector('[data-addon-palette$="mepopts"] .mep-opt-took') || {}).textContent || '');
  ok(set && /Took 0.4 m3\/s as an airflow/.test(note), 'the Run options window takes an airflow too and shows what it took', String(note));
  await shot('03-options');
  await page.keyboard.press('Escape');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot('error').catch(() => {});
}
const real = problems.filter((p) => !/favicon|ERR_ABORTED/.test(p));
ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
