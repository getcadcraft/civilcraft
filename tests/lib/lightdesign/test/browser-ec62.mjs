#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ec62.mjs — 0.12 EC.6.2 in the real page, /lab/cadcraft: the generic luminaire catalogue add-on (listed read-only, searched, used), sports lighting (the page's numbers
 * against the engine run here in Node on the same inputs), and daylight over a year (a weather file opened, then the Weather files add-on's station). Run as root, alone, under the browser lock:
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 900 node lib/lightdesign/test/browser-ec62.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from '../lib/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SHOTS = opt('--shots', path.join(ROOT, 'tmp/shots/lightdesign-ec62'));
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 500) : '')); } };
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', cmd], { cwd: ROOT }).toString());

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
const SESSION = admin('session');
const [cname, cvalue] = SESSION.cookie.split('=');
await ctx.addCookies([{ name: cname, value: cvalue, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const ld = (k) => `[data-ld="${k}"]`;
const set = async (k, v) => { await page.fill(ld(k), String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(80); };
const closeDialogs = () => page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open].shell-fit')) { try { d.close(); } catch { /* */ } } for (const e of document.querySelectorAll('.nh-offer, .tour-toast')) { try { e.hidePopover(); } catch { /* */ } e.remove(); } });
const enable = async (app) => {
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'domcontentloaded' });
  await page.evaluate((a) => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:' + a + ':lightdesign:')) localStorage.removeItem(k); }, app);
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.ccAddons, null, { timeout: 30000 });
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'lightdesign' && a.state !== 'loading'), null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => window.ccAddons.loader.setEnabled('lightdesign', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'lightdesign')?.state === 'active', null, { timeout: 20000 });
  for (let k = 0; k < 20 && !(await page.isVisible('[data-ld-root]').catch(() => false)); k++) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('button.bc-rtab, [role=tab], button')].find((x) => /^\s*Lighting design\s*$/.test(x.textContent || '') && x.offsetParent); if (b) b.click(); });
    await page.waitForTimeout(600);
    if (!(await page.isVisible('[data-ld-root]').catch(() => false))) { const head = page.locator('[data-af="closed"]', { hasText: 'Lighting design' }); if (await head.count()) await head.first().click().catch(() => {}); }
  }
};
const showLd = async () => {
  for (let k = 0; k < 20 && !(await page.isVisible('[data-ld-root]').catch(() => false)); k++) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('button.bc-rtab, [role=tab], button')].find((x) => /^\s*Lighting design\s*$/.test(x.textContent || '') && x.offsetParent); if (b) b.click(); });
    await page.waitForTimeout(600);
    if (!(await page.isVisible('[data-ld-root]').catch(() => false))) { const head = page.locator('[data-af="closed"]', { hasText: 'Lighting design' }); if (await head.count()) await head.first().click().catch(() => {}); }
  }
};
const texts = (sel) => page.$$eval(sel, (r) => r.map((x) => x.textContent));
const keys = (sel, attr) => page.$$eval(sel, (r, a) => r.map((x) => x.getAttribute(a)), attr);


const epwText = (dhl, dnl) => {
  const hd = ['LOCATION,Test,XX,Nowhere,test,000000,40.0,-105.0,-7.0,1600.0', 'DESIGN CONDITIONS,0', 'TYPICAL/EXTREME PERIODS,0', 'GROUND TEMPERATURES,0', 'HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0', 'COMMENTS 1,test', 'COMMENTS 2,test', 'DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31'];
  const md = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], rows = [];
  for (let m = 0; m < 12; m++) for (let d = 1; d <= md[m]; d++) for (let hr = 1; hr <= 24; hr++) rows.push(['1999', m + 1, d, hr, 60, 'A7A7A7A7*0?0', 10, 5, 50, 101325, 0, 0, 0, 300, 500, 100, 30000, dnl, dhl, 5000, 180, 2].join(','));
  return hd.concat(rows).join('\n') + '\n';
};
const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/lightdesign/src/lightdesign-catalogue-generic/catalogue.json'), 'utf8'));

const run = async (app) => {
  console.log('\n' + app);
  const t0 = Date.now();
  await enable(app);
  await closeDialogs();
  ok(await page.isVisible('[data-ld-root]'), 'the lighting design panel is open');

  // ---------------------------------------------------------------- the generic catalogue add-on
  ok((await page.$('[data-ld="catpick"]')) === null, 'before the catalogue add-on is on, there is no catalogue to pick');
  await page.evaluate(() => window.ccAddons.loader.setEnabled('lightdesign-catalogue-generic', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'lightdesign-catalogue-generic')?.state === 'active', null, { timeout: 20000 });
  await page.waitForSelector('[data-ld="catpick"]', { timeout: 15000 });
  await page.selectOption(ld('catpick'), 'ext-generic');
  await page.waitForSelector('[data-ld-cat-row]');
  const nrows = await page.$$eval('[data-ld-cat-row]', (r) => r.length);
  ok(nrows === 16 && /From a catalogue add-on: made by CadCraft \(synthetic figures, not a maker's\), licence Apache-2\.0\. Read-only here\./.test(await page.textContent('[data-ld-cat-ext]')), 'the catalogue is listed with its 16 luminaires and says who made it and that it is read-only', nrows);
  ok((await page.$(ld('catremove'))) === null, 'it has no Remove button');
  await page.fill(ld('catq'), 'sports'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  await page.waitForFunction(() => document.querySelectorAll('[data-ld-cat-row]').length === 1, null, { timeout: 5000 }).catch(() => {});
  const found = await page.$$eval('[data-ld-cat-row]', (r) => r.map((x) => [x.getAttribute('data-ld-cat-row'), x.getAttribute('data-lm'), x.getAttribute('data-w')]));
  ok(found.length === 1 && found[0][1] === '100000' && found[0][2] === '900', 'searching "sports" finds the 100 000 lm sports floodlight with its flux and power', found);
  await page.click('[data-ld-cat-use]');
  await page.waitForFunction(() => window.ccLightDesign.state.lum === 'cat', null, { timeout: 5000 });
  ok(await page.evaluate(() => window.ccLightDesign.state.catId === 'ext-generic' && /Sports floodlight/i.test(document.querySelector('[data-ld-photo]')?.textContent || '')), 'Use picks it as the luminaire');
  ok(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => /cat:ext/.test(k)))) === '[]', 'nothing of it is copied into the person\'s own storage');

  // ---------------------------------------------------------------- sports lighting
  await page.check(ld('spOn'));
  await page.waitForSelector(ld('spPitch'));
  await page.fill(ld('spPitch'), '0, 0, 90000, 45000'); await page.keyboard.press('Tab');
  await set('spNx', 9); await set('spNy', 5); await set('spPerSide', 3); await set('spHeight', 18000); await set('spSetback', 3000);
  await page.fill(ld('spCams'), '45000, -30000, Main camera'); await page.keyboard.press('Tab');
  await set('spEm', 1); await set('spU1', 0.0001); await set('spEvCam', 1); await set('spGr', 0);
  await page.click(ld('sportsCalc'));
  await page.waitForSelector('[data-ld-sports]', { timeout: 60000 });
  const sp = await page.evaluate(() => { const r = window.ccLightDesign.result.sports; return { avg: r.eh.avg, min: r.eh.min, max: r.eh.max, u1: r.eh.u1, u2: r.eh.u2, cam: r.cameras[0].avg, camu2: r.cameras[0].u2, n: r.count, pts: r.grid.points.length, checks: r.checks.map((c) => c.key + ':' + c.ok) }; });
  // the same inputs in Node
  const cat = L.readCatalogueFile(catalogue).catalogue, ent = cat.entries.find((e) => /sports/.test(e.file)), pitch = { x0: 0, y0: 0, x1: 90000, y1: 45000 };
  const lum = L.sidePoles(pitch, { perSide: 3, setback: 3000, height: 18000, aimAcross: 0.5, photo: ent.photo });
  const want = L.runSports({ pitch, luminaires: lum, llf: 0.8, nx: 9, ny: 5, cameras: [{ x: 45000, y: -30000, label: 'Main camera' }], requirement: { em: 1, u1: 0.0001, evCam: 1 } });
  ok(sp.n === 6 && sp.pts === 45 && Math.abs(sp.avg - want.eh.avg) < 1e-6 * want.eh.avg && Math.abs(sp.cam - want.cameras[0].avg) < 1e-6 * want.cameras[0].avg && Math.abs(sp.u2 - want.eh.u2) < 1e-9, 'the page\'s sports result is the engine\'s: ' + sp.avg.toFixed(1) + ' lx average, U2 ' + sp.u2.toFixed(3) + ', camera ' + sp.cam.toFixed(1) + ' lx', { sp, want: [want.eh.avg, want.cameras[0].avg] });
  const rowsText = await texts('[data-ld-sports] tr');
  ok(rowsText.some((r) => r.includes(sp.avg.toFixed(0) + ' lx')) && rowsText.some((r) => /Vertical toward Main camera/.test(r)) && rowsText.some((r) => /Vertical, four sides/.test(r)), 'the table prints the horizontal average, the camera and the four sides', rowsText);
  ok((await page.$$eval('[data-ld-sp-cell]', (c) => c.length)) === 45, 'the map has one cell per grid point');
  ok(sp.checks.length === 3 && sp.checks.every((c) => /:true$/.test(c)) && /not built in|no class table/i.test(await page.textContent('[data-ld-sp-note]')), 'the three requirements typed are checked, and the note says no class table is built in', sp.checks);
  await set('spEm', 1e6);
  await page.click(ld('sportsCalc'));
  await page.waitForSelector('[data-ld-sp-check="sp.em:fail"]', { timeout: 30000 });
  ok(true, 'a requirement it cannot meet is reported as not met');
  await page.locator('[data-ld-sports]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, app + '-sports.png') });

  // ---------------------------------------------------------------- daylight over a year
  await page.fill(ld('windows'), '0, 1000, 4000, 800, 2100, 0.7'); await page.keyboard.press('Tab');
  await page.fill(ld('outline'), '0, 0\n6000, 0\n6000, 4000\n0, 4000'); await page.keyboard.press('Tab');
  await set('height', 2800); await set('workplane', 800);
  await page.selectOption(ld('lum'), 'panel').catch(() => {});
  await page.click('[data-ld-mode="grid"]'); await set('nx', 3); await set('ny', 2);
  await page.click(ld('calc'));
  await page.waitForSelector('[data-ld-day]', { timeout: 60000 }).catch(() => {});
  ok(await page.$('[data-ld-day]') !== null, 'the room with a window is calculated (the year starts from its daylight factor)');
  await page.click(ld('annualCalc'));
  await page.waitForSelector('[data-ld-an-error]', { timeout: 10000 });
  ok(/Load a year of weather first/.test(await page.textContent('[data-ld-an-error]')), 'with no weather loaded it says so');
  const f1 = path.join(SHOTS, 'flat-year.epw'); fs.writeFileSync(f1, epwText(10000, 60000));
  await page.setInputFiles(ld('anFile'), f1);
  await page.waitForSelector('[data-ld-an-year]');
  await page.waitForFunction(() => /Weather: flat-year\.epw \(40\.00, -105\.00\)/.test(document.querySelector('[data-ld-an-year]')?.textContent || ''), null, { timeout: 10000 });
  ok(true, 'an .epw file is read and its place named');
  await page.click(ld('annualCalc'));
  await page.waitForSelector('[data-ld-annual]', { timeout: 120000 });
  const an = await page.evaluate(() => { const a = window.ccLightDesign.result.annual, d = window.ccLightDesign.result.result.daylight; return { sDA: a.sDA, ase: a.ase, mean: a.meanLux, hours: a.occupiedHours, df: d.dfAvg, udi: a.udi.useful + a.udi.under + a.udi.over, months: a.monthly.length }; });
  ok(an.hours === 3650 && an.months === 12 && Math.abs(an.udi - 1) < 1e-9 && an.mean > 0 && an.ase > 0, 'the year: 3650 occupied hours, share of useful + under + over = 1, sun reaches the room (ASE ' + (an.ase * 100).toFixed(1) + ' %)', an);
  const y = L.readYear(epwText(10000, 60000)), room = L.cleanRoom({ polygon: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], height: 2800, workplane: 800 }), dl = L.runDaylight({ room, windows: [{ edge: 0, from: 1000, width: 4000, sill: 800, head: 2100, t: 0.7 }], eext: 10000 });
  const wantA = L.runAnnual({ daylight: dl, epw: y.epw, north: 0, schedule: { from: 8, to: 18 }, target: 300, daShare: 50, sun: true });
  ok(Math.abs(an.mean - wantA.meanLux) < 1e-6 * wantA.meanLux && Math.abs(an.sDA - wantA.sDA) < 1e-9 && Math.abs(an.ase - wantA.ase) < 1e-9, 'the page\'s year figures equal the engine\'s on the same room and weather: mean ' + an.mean.toFixed(1) + ' lx, space share ' + (an.sDA * 100).toFixed(0) + ' %', [an.mean, wantA.meanLux]);
  const prof = await page.$$eval('[data-ld-an-profile] div', (c) => c.length);
  ok(prof === 288 && (await page.$$eval('[data-ld-an-months]', (n) => n[0].textContent.split(' · ').length)) === 12, 'the month-by-hour picture has 288 cells and the months line 12 entries');
  ok(/overcast sky/.test(await page.textContent('[data-ld-root]')) && /no blinds/i.test(await page.textContent('[data-ld-root]')), 'the notes say what is left out');
  ok(/First form/.test(await page.textContent('[data-ld-root]')) && /not a certificate/.test(await page.textContent('[data-ld-root]')), 'the panel says it is a first form and not a certificate');
  await set('anNorth', 180);
  await page.click(ld('annualCalc'));
  await page.waitForFunction((m) => window.ccLightDesign.result.annual && window.ccLightDesign.result.annual.north === 180 && window.ccLightDesign.result.annual.meanLux < m, an.mean, { timeout: 60000 });
  ok(true, 'turning the plan to put the window on the north side lowers the light');
  await page.locator('[data-ld-annual]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, app + '-annual.png') });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('lightdesign-catalogue-generic', false));
  await page.waitForFunction(() => !document.querySelector('[data-ld="catpick"]') || ![...document.querySelectorAll('[data-ld="catpick"] option')].some((o) => o.value === 'ext-generic'), null, { timeout: 10000 });
  ok(true, 'switched off, the catalogue goes from the list');
  console.log('       (' + app + ': ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
};

/** The Weather files add-on lives in BimCraft and CivilCraft labs (not CadCraft's): the station's year is taken in CivilCraft's lighting panel. */
const runWeather = async (app) => {
  console.log('\n' + app + ' (Weather files station)');
  const t0 = Date.now();
  await enable(app);
  await closeDialogs();
  await page.fill(ld('windows'), '0, 1000, 4000, 800, 2100, 0.7'); await page.keyboard.press('Tab');
  await page.fill(ld('outline'), '0, 0\n6000, 0\n6000, 4000\n0, 4000'); await page.keyboard.press('Tab');
  await set('height', 2800); await set('workplane', 800);
  await page.click('[data-ld-mode="grid"]'); await set('nx', 3); await set('ny', 2);
  await page.click(ld('calc'));
  await page.waitForSelector('[data-ld-day]', { timeout: 60000 });
  // the Weather files add-on's station
  await page.evaluate(() => window.ccAddons.loader.setEnabled('weather', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'weather')?.state === 'active' && !!window.ccWeather, null, { timeout: 30000 });
  await page.evaluate(() => { const t = document.querySelector('[data-rtab="addon-weather-weather"]'); if (t) t.click(); });
  await page.waitForFunction(() => !!window.ccWeather.panel, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(() => window.ccWeather.panel && window.ccWeather.panel.setPlace(36.78, -119.72));
  await page.waitForFunction(() => { const s = window.ccWeather.panel && window.ccWeather.panel.state(); return s && s.chosen; }, null, { timeout: 40000 }).catch(() => {});
  const lt = await page.evaluate(() => !!window.ccWeather.panel.state().chosen);
  ok(lt, 'a Weather files station is chosen near Fresno');
  await showLd();
  await page.click(ld('anWeather'));
  await page.waitForFunction(() => /Weather: .*Fresno/i.test(document.querySelector('[data-ld-an-year]')?.textContent || ''), null, { timeout: 90000 });
  ok(true, 'Use the Weather files station loads that station\'s year (Fresno)');
  await set('anNorth', 0);
  await page.click(ld('annualCalc'));
  await page.waitForFunction(() => { const a = window.ccLightDesign.result.annual; return a && /Fresno/i.test(window.ccLightDesign.result.year.name) && a.location.lat > 36 && a.location.lat < 37.5; }, null, { timeout: 120000 });
  const fr = await page.evaluate(() => { const a = window.ccLightDesign.result.annual; return { mean: a.meanLux, sDA: a.sDA, ase: a.ase, est: a.estimated, h: a.occupiedHours }; });
  ok(fr.h === 3650 && fr.mean > 0 && fr.sDA >= 0 && fr.sDA <= 1, 'a real typical year at Fresno gives a year result: mean ' + fr.mean.toFixed(0) + ' lx, space share ' + (fr.sDA * 100).toFixed(0) + ' %, sun exposure ' + (fr.ase * 100).toFixed(0) + ' %', fr);
  console.log('       (' + app + ' weather: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
};

try {
  await run('cadcraft');
  await runWeather('civilcraft');
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await page.screenshot({ path: path.join(SHOTS, 'ec62-error.png') }).catch(() => {});
}
const real = problems.filter((p) => !/favicon|ERR_ABORTED/.test(p) && !(/429/.test(p)));
ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
