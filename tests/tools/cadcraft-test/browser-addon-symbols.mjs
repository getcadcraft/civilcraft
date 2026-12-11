#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-addon-symbols.mjs: 0.14 SZ.7 (Lane G) in the real page (/lab/cadcraft): the core no longer imports the Electrical and P&ID folders.
 *   1. with Electrical and P&ID on: place an electrical symbol and a P&ID symbol; DIAGRAM draws symbols from both sets (registered through api.symbols)
 *   2. save the drawing (DXF 2000), switch both add-ons OFF (the loader's own switch, kept in the page's storage), reload the page
 *   3. open that file with the add-ons off: it is drawn as ordinary objects, the page says in words which add-on is needed, with the Library links;
 *      DIAGRAM with `el:` / `pid:` names draws plain boxes and says so; nothing in the console fails
 *   4. save again without the add-ons: every object and the P&ID xdata are the same; switch both on again: the add-ons read the file whole
 *   node tools/cadcraft-test/browser-addon-symbols.mjs [--shots <dir>]
 * Run as root (a session for the test admin is minted by tools/cadcraft-test/admin.php). Cached Playwright Chromium. Folded panels off (cc-autofocus).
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
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const T0 = Date.now();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url()));
page.on('response', (r) => { if (r.status() >= 400 && /\/assets\/apps\/cadcraft\//.test(r.url())) problems.push(r.status() + ' ' + r.url()); });
const T = (ms) => page.waitForTimeout(ms);
const say = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
const run = async (...lines) => { for (const l of lines) { await page.evaluate((x) => { window.cadcraft.engine.text(x); }, l); await T(200); } };
const A = '/assets/apps/cadcraft/dev/';
const start = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.ccAddons);
  await page.waitForFunction(() => (window.ccAddons.list().find((a) => a.id === 'electrical') || {}).state !== undefined);
  await T(1500);
};
const state = (id) => page.evaluate((i) => (window.ccAddons.list().find((a) => a.id === i) || {}).state, id);
const sig = (page2) => page2.evaluate(() => window.cadcraft.doc.all().map((e) => JSON.stringify({ type: e.type, layer: e.layer, block: e.block, x: e.x !== undefined ? Math.round(e.x * 1e4) : null, y: e.y !== undefined ? Math.round(e.y * 1e4) : null, xd: e.xd || null, attribs: e.attribs || null })).sort().join('\n'));
try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await start();

  console.log('\n== 1. Electrical and P&ID on: a symbol of each, and a diagram of both');
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('electrical', true); await window.ccAddons.loader.setEnabled('pid', true); });
  await T(800);
  ok(await state('electrical') === 'active' && await state('pid') === 'active', 'Electrical and P&ID are active');
  const reg = await page.evaluate(async (A) => { const R = await import(A + 'addon-registry.js'); return R.symbolSetsOn(); }, A);
  ok(reg.join() === 'pid,el', 'both registered their symbols with the core (addon-registry.js)', reg.join());
  const ids = await page.evaluate(async (A) => { const S = await import(A + 'addons/pid/lib/symbols.js'); return { g: S.GROUPS.indexOf('equip') + 1, i: S.idsOf('equip').indexOf('tank') + 1 }; }, A);
  await run('PIDSYMBOL', 'S', String(ids.g), String(ids.i), '0,0', 'T-101', '');
  await run('ELSYMBOL', 'coil', '100,100', 'ELSYMBOL', 'contact.no', '160,100', '-K102');
  await T(400);
  const content = await page.evaluate(async (A) => {
    const d = window.cadcraft.doc, M = await import(A + 'addons/electrical/lib/model.js');
    return { pid: d.all().filter((e) => e.xd && e.xd.CC_PID).length, el: M.scan(d).devices.length, inserts: d.all().filter((e) => e.type === 'insert' && /^EL_/.test(e.block)).length, n: d.all().length };
  }, A);
  ok(content.pid === 1 && content.el === 2 && content.inserts === 2, 'a P&ID tank and two electrical devices are on the drawing', JSON.stringify(content));
  ok(!/needed to edit it/.test(await say()), 'nothing is said about missing add-ons while both are on');
  // a diagram naming symbols of both sets
  const dtext = 'flowchart LR\n P[Feed pump]:::pid:pump-cf --> Q[Breaker]:::el:breaker\n Q --> M[Motor]:::motor.3ph';
  const diag = async (txt) => { await page.evaluate(() => { window.cadcraft.engine.text('DIAGRAM'); }); await page.waitForSelector('dialog.cc-diagram-dlg textarea', { state: 'visible' }); await page.fill('dialog.cc-diagram-dlg textarea', txt); await page.click('dialog.cc-diagram-dlg [data-ok]'); await T(300); await run('0,-300', '5'); await T(500); };
  const before = content.n;
  await diag(dtext);
  const withSym = await page.evaluate((b) => { const e = window.cadcraft.doc.all(); return { added: e.length - b, circles: e.filter((x) => x.layer === 'Diagram' && x.type === 'circle').length }; }, before);
  ok(withSym.circles >= 1 && withSym.added > 20, 'DIAGRAM draws the symbols of both add-ons (real geometry, circles of the pump and motor)', JSON.stringify(withSym));
  ok(!/add-on is not on|not on\. Those blocks/.test(await say()), 'and says nothing about add-ons');
  await page.evaluate(() => { const c = window.cadcraft; c.doc.undo(); });   // take the diagram away again
  await T(300);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'symbols-on.png') });
  // the file, as the app writes it
  const dxf = await page.evaluate(async (A) => { const { writeDxf2000 } = await import(A + 'dxf2000.js'); const t = writeDxf2000(window.cadcraft.doc).text; sessionStorage.setItem('sz7.dxf', t); return t.length; }, A);
  ok(dxf > 2000, 'the drawing is saved as DXF 2000 (' + dxf + ' characters)');
  const sigOn = await sig(page);
  const elOn = await page.evaluate(async (A) => (await import(A + 'addons/electrical/lib/model.js')).scan(window.cadcraft.doc).devices.map((x) => x.tag + ':' + x.role).sort().join(), A);

  console.log('\n== 2. Both add-ons off, page reloaded');
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('electrical', false); await window.ccAddons.loader.setEnabled('pid', false); });
  await T(300);
  const regOff = await page.evaluate(async (A) => (await import(A + 'addon-registry.js')).symbolSetsOn(), A);
  ok(regOff.length === 0, 'switched off: their symbol sets leave the registry', regOff.join());
  await start();
  ok(await state('electrical') !== 'active' && await state('pid') !== 'active', 'after the reload both stay off (the page remembered)', await state('electrical') + ' ' + await state('pid'));

  console.log('\n== 3. The file opened with the add-ons off');
  const opened = await page.evaluate(async (A) => {
    const { readDxf } = await import(A + 'dxf.js');
    const d = window.cadcraft.doc; d.load({ ...readDxf(sessionStorage.getItem('sz7.dxf')), meta: { ...d.meta, name: 'plant' } });
    return d.all().length;
  }, A);
  await T(600);
  ok(opened === content.n, 'every object is there (' + opened + ')', opened + ' vs ' + content.n);
  const h = await say();
  ok(/Electrical and P&ID content|P&ID and Electrical content/.test(h) && /kept as it is/.test(h) && /Library: https:\/\/getcadcraft\.com\/library\/addons\/(pid|electrical)/.test(h) && h.includes('/library/addons/electrical') && h.includes('/library/addons/pid'), 'the page says in words that the add-ons are needed to edit it, with both Library links', h.slice(-300));
  await page.evaluate(() => window.cadcraft.view.fit()); await T(600);
  const drawn = await page.evaluate(() => { const cvs = [...document.querySelectorAll('main canvas')].filter((c) => c.width > 300); let n = 0; for (const c of cvs) { const g = c.getContext('2d'); if (!g) continue; try { const d = g.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) n++; } catch { /* tainted */ } } return n; });
  ok(drawn > 200, 'the drawing is still drawn (pixels painted: ' + drawn + ')');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'addons-off.png') });
  const sigOff = await sig(page);
  ok(sigOff === sigOn, 'the objects, their block names, attributes and P&ID xdata are the same as before the add-ons went off');
  // DIAGRAM with symbol names while they are off
  const b2 = await page.evaluate(() => window.cadcraft.doc.all().length);
  await diag(dtext);
  const h2 = await say();
  const off2 = await page.evaluate((b) => { const e = window.cadcraft.doc.all(); return { added: e.length - b, circles: e.filter((x) => x.layer === 'Diagram' && x.type === 'circle').length }; }, b2);
  ok(off2.added > 5 && off2.circles === 0, 'DIAGRAM still draws the diagram, with plain boxes in place of the symbols', JSON.stringify(off2));
  ok(/Symbols from the P&ID and Electrical add-ons were named/.test(h2) && /are not on, so those blocks are drawn as plain boxes/.test(h2) && /Add them from the Library: https:\/\/getcadcraft\.com\/library\/addons\/(pid|electrical)/.test(h2), 'and says which add-on holds those symbols, with the Library link', h2.slice(-300));
  await page.evaluate(() => window.cadcraft.doc.undo()); await T(300);

  console.log('\n== 4. Saved again without the add-ons, then switched on again');
  const dxf2 = await page.evaluate(async (A) => { const { writeDxf2000 } = await import(A + 'dxf2000.js'); const { readDxf } = await import(A + 'dxf.js'); const t = writeDxf2000(window.cadcraft.doc).text; const d = window.cadcraft.doc; d.load({ ...readDxf(t), meta: { ...d.meta, name: 'plant2' } }); return t.length; }, A);
  await T(400);
  const sigAgain = await sig(page);
  ok(sigAgain === sigOn, 'saved and reopened again without the add-ons: nothing dropped, nothing changed (' + dxf2 + ' characters)');
  await page.evaluate(async () => { await window.ccAddons.loader.setEnabled('electrical', true); await window.ccAddons.loader.setEnabled('pid', true); });
  await T(900);
  const back = await page.evaluate(async (A) => { const d = window.cadcraft.doc, M = await import(A + 'addons/electrical/lib/model.js'); const N = await import(A + 'addon-needed.js'); return { el: M.scan(d).devices.map((x) => x.tag + ':' + x.role).sort().join(), pid: d.all().filter((e) => e.xd && e.xd.CC_PID).length, need: N.addonsNeeded(d).length }; }, A);
  ok(back.el === elOn && back.el.split(',').length === 2 && back.pid === 1 && back.need === 0, 'switched on again: the Electrical add-on reads its two devices, the P&ID tank is its object again, nothing is needed', JSON.stringify(back));
  const tank = await page.evaluate(() => { const e = window.cadcraft.doc.all().find((x) => x.xd && x.xd.CC_PID); return e ? !!window.ccAddons.kinds.info(e) : null; });
  ok(tank === true, 'the P&ID add-on recognizes the tank object (its data intact)');
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' }); } catch { /* already gone */ }
}
const real = [...new Set(problems)].filter((p) => !/Service Worker|favicon/i.test(p));
ok(real.length === 0, 'no console error, page error, failed request or 404 under /assets/apps/cadcraft/', real.slice(0, 6).join(' | '));
console.log('\n' + pass + ' passed, ' + fail + ' failed (' + ((Date.now() - T0) / 1000).toFixed(1) + ' s)');
process.exit(fail ? 1 : 0);
