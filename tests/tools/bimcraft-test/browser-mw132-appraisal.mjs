#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw132-appraisal.mjs: the Development appraisal in the real page, /lab, headless (0.14 MW.132):
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw132-appraisal.mjs [--shots <dir>]
 * Run as root (a test admin session). The figures are invented for the test; the app ships none.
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
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw132'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu && !(await page.evaluate((m) => document.querySelector(`[${m}]`)?.open, menu))) await page.click(`[${menu}] > summary`); await page.click(`[data-mtool="${name}"]`); await settled(); };
const waitProblems = (n) => page.waitForFunction((n) => window.ccProblems.store.list({ source: 'bimcraft.site' }).length >= n, n, { timeout: 15000 }).catch(() => {});
const siteProblems = () => page.evaluate(() => window.ccProblems.store.list({ source: 'bimcraft.site' }).map((p) => ({ code: p.code, severity: p.severity, text: p.text, about: p.about.map((a) => a.id) })));
const sets = () => page.evaluate(() => window.bimcraftMassOptions.sets().map((s) => ({ set: s.set, options: s.options.map((o) => ({ guid: o.guid, id: o.id, option: o.option, current: o.current, floors: o.floors, foot: o.footprint_m2, gross: o.gross_m2, vol: o.volume_m3, spaces: o.spaces, simplified: o.simplified, x0: Math.min(...o.pts.map((p) => p[0])), x1: Math.max(...o.pts.map((p) => p[0])) })) })));
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-massopt-row]')].map((r) => ({ guid: r.dataset.massoptRow, name: r.querySelector('[data-massopt-option]')?.textContent, current: !!r.querySelector('[data-massopt-current]'), floors: r.querySelector('[data-massopt-floors]').textContent, gross: r.querySelector('[data-massopt-gross]').textContent, make: !!r.querySelector('[data-massopt-make]') })));
const changes = () => page.evaluate(() => window.bimcraftPlan.state && document.querySelectorAll('[data-change-list] li, [data-changes] li').length);
const frame = async () => { await page.evaluate(() => window.bimcraftPlan.view.fit({ x0: -2500, y0: -2500, x1: 22500, y1: 32500 })); };
const appr = (f) => page.evaluate(f);
const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const line = (k, i = 0) => page.evaluate(([k, i]) => document.querySelectorAll(`[data-appr-line="${k}"] td`)[i]?.textContent ?? null, [k, i]);
const n = (s) => Number(String(s).replace(/[,\s%]/g, ''));
const res = () => appr(() => window.bimcraftAppraisal.results());
const rate = (f, use = 'Building') => `[data-appr-rate="${f}"][data-use="${use}"]`;
const deal = (f) => `[data-appr-deal="${f}"]`;
const boxes = () => page.evaluate(() => [...document.querySelectorAll('[data-appr-rate], [data-appr-deal], [data-appr-currency]')].map((i) => i.value));
const openProgram = () => page.evaluate(() => { const d = document.querySelector('[data-eg58-details]'); d.open = true; d.scrollIntoView(); });
const download = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); const p = path.join(TMP, 'mw132-' + d.suggestedFilename()); await d.saveAs(p); return { name: d.suggestedFilename(), path: p, text: fs.readFileSync(p, 'utf8') }; };
const saveModel = async () => { const [d] = await Promise.all([page.waitForEvent('download'), appr(() => document.querySelector('[data-save]').click())]); const p = path.join(TMP, 'mw132-' + d.suggestedFilename()); await d.saveAs(p); return { name: d.suggestedFilename(), path: p, text: fs.readFileSync(p, 'utf8') }; };
const TMP = path.join(REPO, 'tmp/bimcraft-test'); fs.mkdirSync(TMP, { recursive: true });
const MONEY = /(?<![\d.#])(2000\.?|4000\.?|500000\.?)(?![\d])/;
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Corner site'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.waitForFunction(() => window.bimcraftMassOptions && window.bimcraftAppraisal && window.bimcraftProgram);

  console.log('== 1. massing options from a small program, then the appraisal');
  await openProgram();
  await page.waitForSelector('[data-eg58-field="text"]');
  const keepOne = async (program, name) => {
    await openProgram();
    await page.fill('[data-eg58-field="text"]', program);
    await page.fill('[data-eg58-field="width"]', '40'); await page.fill('[data-eg58-field="depth"]', '30');
    await page.click('[data-eg58-find]');
    await page.waitForSelector('[data-eg58-options] li');
    await page.fill('[data-massopt-set]', 'Corner');
    const before = (await sets())[0]?.options.length || 0;
    await page.click('[data-massopt-keep]'); await rebuilt(); await settled();
    const s = (await sets())[0].options;
    ok(s.length === before + 1, 'option ' + name + ' kept: ' + s.at(-1).gross + ' m2 gross');
    return s.at(-1);
  };
  const A = await keepOne('Flat, 8, 60\nShop, 1, 120', 'A');
  const B = await keepOne('Flat, 12, 60\nShop, 1, 120', 'B');
  const C = await keepOne('Flat, 16, 60\nShop, 2, 120', 'C');
  await openProgram();
  await page.click(`[data-massopt-row="${A.guid}"] [data-massopt-appraise]`);
  await page.waitForSelector('[data-appr] [data-appr-uses]');
  let R = await res();
  ok(R.length === 1 && R[0].source === 'opt:' + A.guid && R[0].areas.length === 1 && near(R[0].areas[0].gross_m2, A.gross, 0.01) && near(R[0].areas[0].net_m2, A.gross * 0.8, 0.01), 'Appraisal on the row opens for that option: one use, its gross area, net 80 %', R[0].areas);
  ok((await boxes()).every((v) => v === ''), 'every money box and assumption is empty', await boxes());
  const row = await text('[data-appr-use="Building"]');
  ok(row.includes(A.gross.toLocaleString('en-US')) && row.includes('80 %'), 'the use is listed with gross, net and efficiency', row);
  ok(/rates missing.*Building \(build cost, sale price or rent\)/.test(await text('[data-appr-missing]')) && (await line('value')) === '–' && (await line('profit')) === '–' && (await line('breakeven_land')) === '–', 'the results say which rates are missing and show no zero', await text('[data-appr-missing]'));
  ok(/not advice/.test(await text('[data-appr]')), 'the panel says it is not advice');
  await shot('1-empty');

  console.log('== 2. the sums');
  const revision = () => appr(() => document.querySelector('[data-act="undo"]')?.getAttribute('aria-label') || '');
  const undoBefore = await revision();
  await page.fill(rate('build_per_m2'), '2000'); await page.fill(rate('sale_per_m2'), '4000');
  await page.fill(deal('land'), '500000'); await page.fill(deal('fees_pct'), '10'); await page.fill(deal('contingency_pct'), '5'); await page.fill(deal('finance_pct'), '6'); await page.fill(deal('months'), '18');
  const hand = (gross) => { const net = gross * 0.8, build = 2000 * gross, value = 4000 * net, fees = build * 0.1, cont = build * 0.05, C = build + fees + cont, fin = (500000 + C / 2) * 0.06 * 18 / 12, cost = 500000 + C + fin; return { net, build, value, fees, cont, fin, cost, profit: value - cost, be: (value - C * 1.045) / 1.09 }; };
  const H = hand(A.gross);
  console.log('     by hand, gross ' + A.gross + ' m2, net ' + H.net + ': build ' + H.build + ', fees ' + H.fees + ', contingency ' + H.cont + ', finance ' + H.fin + ', cost ' + H.cost + ', value ' + H.value + ', profit ' + H.profit + ', break-even land ' + H.be);
  const shown = {};
  for (const k of ['build', 'fees', 'other', 'contingency', 'land', 'finance', 'cost', 'value', 'profit', 'profit_on_cost_pct', 'breakeven_land']) shown[k] = await line(k);
  console.log('     shown: ' + JSON.stringify(shown));
  ok(near(n(shown.build), H.build, 0.01) && near(n(shown.fees), H.fees, 0.01) && n(shown.other) === 0 && near(n(shown.contingency), H.cont, 0.01) && n(shown.land) === 500000 && near(n(shown.finance), H.fin, 0.01) && near(n(shown.cost), H.cost, 0.01) && near(n(shown.value), H.value, 0.01) && near(n(shown.profit), H.profit, 0.01), 'the lines are the hand sum', shown);
  ok(near(n(shown.cost), n(shown.build) + n(shown.fees) + n(shown.other) + n(shown.contingency) + n(shown.land) + n(shown.finance), 0.02) && near(n(shown.profit), n(shown.value) - n(shown.cost), 0.02), 'and they add up');
  ok(near(n(shown.breakeven_land), H.be, 0.01), 'break-even land', [shown.breakeven_land, H.be]);
  ok(/Not typed, so counted as nothing: Other costs/.test(await text('[data-appr-nottyped]')), 'the empty percentage is named');
  await shot('2-filled');
  await page.fill(deal('land'), shown.breakeven_land);
  ok((await line('profit')) === '0', 'break-even land typed back as the land price: profit ' + await line('profit'));
  await page.fill(deal('land'), '500000');
  await page.locator(deal('months')).press('m');
  ok((await page.inputValue(deal('months'))).includes('m') && await page.isVisible('[data-appr]'), 'a letter typed in a box stays in the box (no tool key)');
  await page.fill(deal('months'), '18');

  console.log('== 3. rent and yield');
  await page.fill(rate('sale_per_m2'), '');
  ok(/sale price or rent/.test(await text('[data-appr-missing]')), 'with the sale price cleared the use is missing');
  await page.fill(rate('rent_per_m2_year'), '200');
  ok(/a yield above 0/.test(await text('[data-appr-missing]')), 'rent with no yield says so');
  await page.fill(rate('yield_pct'), '5');
  ok(near(n(await line('value')), H.net * 200 / 0.05, 0.01), 'value = net x 200 / 0.05 = ' + await line('value'));
  await page.fill(rate('rent_per_m2_year'), ''); await page.fill(rate('yield_pct'), ''); await page.fill(rate('sale_per_m2'), '4000');

  console.log('== 4. another option, and two side by side');
  await page.selectOption('[data-appr-source]', 'opt:' + B.guid);
  ok(near(n(await line('build')), hand(B.gross).build, 0.01) && near(n(await line('profit')), hand(B.gross).profit, 0.01) && B.gross !== A.gross, 'pick option B: the figures follow (build ' + await line('build') + ')');
  await page.selectOption('[data-appr-compare]', 'opt:' + C.guid);
  const heads = await appr(() => [...document.querySelectorAll('[data-appr-result] thead th')].map((x) => x.textContent));
  ok(heads.length === 3 && near(n(await line('value', 0)), hand(B.gross).value, 0.01) && near(n(await line('value', 1)), hand(C.gross).value, 0.01), 'Compare with… puts option C beside it: two columns', heads);
  await shot('4-compare');
  await page.check('[data-appr-split]');
  await page.fill('[data-appr-roomuse="Shop"]', 'Retail'); await page.locator('[data-appr-roomuse="Shop"]').press('Tab');
  R = await res();
  ok(R[0].areas.map((a) => a.use).sort().join() === 'Building,Retail' && near(R[0].areas.reduce((s, a) => s + a.gross_m2, 0), B.gross, 0.01) && /Retail \(build cost, sale price or rent\)/.test(await text('[data-appr-missing]')), 'split by the program: a second use appears, its rates missing', R[0].areas);
  await page.uncheck('[data-appr-split]');

  console.log('== 5. rates as CSV');
  const before = await line('profit');
  const csv = await download('[data-appr-rates-save]');
  ok(/^﻿?use,build_per_m2,sale_per_m2,rent_per_m2_year,yield_pct\r\nBuilding,2000,4000,,\r\n$/.test(csv.text), 'saved: ' + csv.name, csv.text);
  await page.click('[data-appr-rates-clear]');
  ok((await page.inputValue(rate('build_per_m2'))) === '' && (await line('profit')) === '–', 'Clear rates empties the boxes and the results');
  await page.setInputFiles('[data-appr-file]', csv.path);
  await page.waitForFunction(() => document.querySelector('[data-appr-rate="build_per_m2"]')?.value === '2000');
  ok((await line('profit')) === before, 'loaded again: the same figures (' + before + ')');

  console.log('== 6. nothing in the model');
  ok((await revision()) === undoBefore, 'the appraisal made no undo step');
  await page.fill('[data-appr-currency]', 'QQQ');
  ok(/QQQ$/.test(await line('profit')), 'the typed currency symbol follows the money');
  await page.waitForTimeout(7000);   // let the autosave write (before Save, which drops the copy)
  const stores = await appr(async () => {
    const out = { dbs: [], hit: [], keys: [], model: false };
    for (const info of await indexedDB.databases()) {
      const db = await new Promise((ok, no) => { const r = indexedDB.open(info.name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      for (const name of db.objectStoreNames) {
        const all = await new Promise((ok) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
        for (const v of all) { let s = ''; try { s = JSON.stringify(v, (k, x) => (x instanceof ArrayBuffer ? new TextDecoder().decode(x) : ArrayBuffer.isView(x) ? new TextDecoder().decode(x) : x)); } catch (e) { s = ''; } if (/IFCBUILDINGELEMENTPROXY/.test(s || '')) out.model = true; if (/build_per_m2|sale_per_m2|QQQ/.test(s || '')) out.hit.push(info.name + '/' + name); }
        out.dbs.push(info.name + '/' + name + ':' + all.length);
      }
      db.close();
    }
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/build_per_m2|QQQ/.test(localStorage.getItem(k))) out.keys.push(k); }
    return out;
  });
  console.log('     browser stores: ' + JSON.stringify(stores.dbs));
  ok(stores.dbs.some((d) => /^cadcraft-autosave\/data:[1-9]/.test(d)), 'an autosave copy of the unsaved model is there to look in', stores.dbs);
  ok(stores.model, 'and it reads as the model (its massing options are in it)');
  ok(stores.hit.length === 0 && stores.keys.join() === 'bimcraft.appraisal', 'in the browser the figures are in bimcraft.appraisal only (not in the autosave)', stores);

  const ifc = await saveModel();
  const data = ifc.text.slice(ifc.text.indexOf('DATA;'));
  ok(ifc.text.includes('IFCBUILDINGELEMENTPROXY') && !MONEY.test(data.replace(/IFCCARTESIANPOINT[^;]*;|IFCCARTESIANPOINTLIST[^;]*;/g, '')) && !/QQQ|appraisal|build_per_m2/i.test(ifc.text), 'the saved IFC holds the massing options and none of 2000, 4000, 500000 or the symbol (points apart)', (data.replace(/IFCCARTESIANPOINT[^;]*;/g, '').match(MONEY) || [])[0]);
  console.log('== 7. print and CSV');
  await appr(() => { const o = HTMLIFrameElement.prototype; const d = Object.getOwnPropertyDescriptor(o, 'contentWindow'); window.__printed = 0; Object.defineProperty(o, 'contentWindow', { configurable: true, get() { const w = d.get.call(this); if (w && this.matches('[data-appr-printframe]')) w.print = () => { window.__printed++; }; return w; } }); });
  await page.click('[data-appr-print]');
  const printed = await appr(() => document.querySelector('[data-appr-printframe]').contentDocument.body.innerText);
  const SENT = 'A simple appraisal from typed figures: not a month-by-month cash flow and not advice.';
  const wanted = ['Land price', '500000', 'Fees, % of build cost', 'Other costs, % of build cost', 'not typed', 'Contingency, % of build cost', 'Finance, % a year', 'Months', '18', 'Currency symbol', 'QQQ', 'Net share of gross', '80', 'Build per m²', '2000', '4000', 'Break-even land price'];
  ok(await appr(() => window.__printed) === 1 && printed.includes(SENT) && wanted.every((w) => printed.includes(w)), 'the print page carries every input and the sentence', wanted.filter((w) => !printed.includes(w)));
  const full = await download('[data-appr-csv]');
  ok(full.text.includes(SENT) && wanted.every((w) => full.text.includes(w)), 'Save CSV carries them too: ' + full.name, wanted.filter((w) => !full.text.includes(w)));
  if (SHOTS) { fs.writeFileSync(path.join(SHOTS, 'print.txt'), printed); fs.writeFileSync(path.join(SHOTS, 'appraisal.csv'), full.text); }

  console.log('== reload');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.bimcraftAppraisal);
  await page.waitForTimeout(1500);
  if (!(await sets().catch(() => [])).length) {
    // the model is not open after a reload: open the saved file
    const input = page.locator('input[type="file"][accept*=".ifc"]').first();
    await input.setInputFiles(ifc.path);
    await page.waitForFunction(() => window.bimcraftMassOptions?.sets().length === 1, null, { timeout: 90000 });
    await rebuilt();
  }
  // opened the way a person does: the command (menus run the same one)
  console.log('     why tools.appraisal: ' + JSON.stringify(await appr(() => window.ccInput?.why?.('tools.appraisal'))) + '; why tools.fee-time: ' + JSON.stringify(await appr(() => window.ccInput?.why?.('tools.fee-time'))));
  await appr(() => window.ccInput ? window.ccInput.run('tools.appraisal') : document.querySelector('[data-appr-open]').click());
  await page.waitForSelector('[data-appr] [data-appr-uses]', { state: 'visible', timeout: 15000 });
  ok((await page.inputValue(rate('build_per_m2'))) === '2000' && (await page.inputValue(rate('sale_per_m2'))) === '4000' && (await page.inputValue(deal('land'))) === '500000' && (await page.inputValue('[data-appr-currency]')) === 'QQQ', 'after a reload the figures are still in the panel (this browser)');
  await page.click('[data-appr-close]');
  ok(!(await page.isVisible('[data-appr]')), 'Close hides the panel');
  await shot('9-after');
  const real = problems.filter((p) => !(/429/.test(p) && [...throttled].some((u) => /hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
