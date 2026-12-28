#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tmp/mw1382/sample
/**
 * browser-addon-crs.mjs: MW.1382 in the lab page: the Location sample add-on (developer mode, granted Location) shows the model
 * origin's easting and northing in a system picked from api.model.crs.near(); Model info moves the place and the numbers follow through
 * onLocation; the calls round-trip; the catalog is not fetched before the first call.
 * The sample is read from tmp/mw1382/sample (a copy of the add-ons repo's examples/location, made before the run), else from the repo itself.
 *   cp -r ../repos/addons/examples/location tmp/mw1382/sample
 *   tools/gpu-remote/run.sh --session mw1382 --lab --timeout 600 -- tools/modelcraft-test/browser-addon-crs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1382'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, d = '') => { if (c) { pass++; console.log('  ok    ' + what + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (d ? ' — ' + d : '')); } };

const SAMPLE = [path.join(OUT, 'sample'), path.resolve(REPO, '../repos/addons/examples/location')].find((d) => fs.existsSync(path.join(d, 'addon.json')));
const read = (f) => fs.readFileSync(path.join(SAMPLE, f), 'utf8');
const LOC = { manifest: JSON.parse(read('addon.json')), files: { 'addon.json': read('addon.json'), 'main.js': read('main.js'), 'lang/en.json': read('lang/en.json') } };
const PROBE = {
  manifest: { id: 'com.example.crsprobe', name: 'Probe', version: '0.1.0', apps: ['modelcraft'], api: '1.8', license: 'Apache-2.0', entry: './main.js', permissions: ['location'], description: 'Test.', author: 'Test' },
  files: { 'main.js': "export function activate(api) { window.__probe = api.model; window.__probeVersion = api.version; }\n", 'lang/en.json': '{}' },
};
PROBE.files['addon.json'] = JSON.stringify(PROBE.manifest);

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US', ignoreHTTPSErrors: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-addons-dev', '1'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* storage */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const errs = [], asked = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429|favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  // the app's own copy: the Point clouds add-on has a file of the same name in its own folder
  const hits = () => asked.filter((u) => (/\/modelcraft\/dev\/crs(-db\.json|\.js)/.test(u) || /\/vendor\/proj4\//.test(u)));
  const ready = async () => { await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.view?.renderer && window.ccAddons, null, { timeout: 60000 }); };
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' }); await ready(); console.log(await machine(page));
  for (const a of [LOC, PROBE]) { const r = await page.evaluate((p) => window.ccAddons.installPackage(p), { manifest: a.manifest, files: a.files }); ok(r.ok, 'installed ' + a.manifest.id, JSON.stringify(r)); }
  page.on('request', (q) => asked.push(q.url()));
  await page.reload({ waitUntil: 'load' }); await ready();
  await page.waitForFunction((ids) => ids.every((id) => window.ccAddons.list().some((a) => a.id === id && a.state === 'active')), [LOC.manifest.id, PROBE.manifest.id], { timeout: 40000 });
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.tour-toast, [data-tour]').forEach((n) => { n.style.display = 'none'; }); });
  await page.waitForTimeout(2500);
  const first = await page.evaluate(() => ({ v: window.__probeVersion, here: window.__probe.location(), ll: window.__probe.toLonLat([1000, 0]), has: ['toCrs', 'fromCrs'].map((k) => typeof window.__probe[k]).concat(typeof window.__probe.crs?.near) }));
  ok(first.v === '1.8' && first.has.every((h) => h === 'function'), 'add-on API 1.8 with the calls', JSON.stringify(first));
  ok(hits().length === 0, 'at start, and after location() and toLonLat, the catalog and the projection library are not fetched', JSON.stringify(hits()));

  const setPlace = async (lat, lon) => {
    await page.evaluate(() => { document.querySelector('[data-model-menu]').open = true; document.querySelector('[data-act="model-info"]').click(); });
    await page.waitForTimeout(600);
    await page.click('[data-mi-tab="location"]').catch(() => {});
    await page.fill('[data-mi-lat]', String(lat)); await page.dispatchEvent('[data-mi-lat]', 'change');
    await page.fill('[data-mi-lon]', String(lon)); await page.dispatchEvent('[data-mi-lon]', 'change');
    await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  };
  await setPlace(39.7392, -104.9903);
  await page.waitForTimeout(500);
  ok(hits().length === 0, 'moving the place before the person asks loads nothing', JSON.stringify(hits()));

  const button = 'button[title="Origin in a map system"], [aria-label="Origin in a map system"]';
  await page.locator(button).first().click();
  const text = () => page.evaluate(() => document.querySelector('[data-loc-origin]')?.textContent || '');
  await page.waitForFunction(() => /^Easting [-\d.]+, northing [-\d.]+/.test(document.querySelector('[data-loc-origin]')?.textContent || ''), null, { timeout: 40000 });
  const shown = () => page.evaluate(() => { const s = document.querySelector('[data-loc-system]'); return { code: Number(s.value), codes: [...s.options].map((o) => Number(o.value)), names: [...s.options].map((o) => o.textContent), text: document.querySelector('[data-loc-origin]').textContent }; });
  const d1 = await shown();
  ok(d1.codes.length > 3, 'the panel lists systems from near() for Denver', d1.names.slice(0, 4).join(' | '));
  ok(hits().filter((u) => /crs-db\.json/.test(u)).length === 1, 'the catalog is fetched once, on the first call', JSON.stringify(hits()));
  const expect = (code, lon, lat) => page.evaluate(async ({ code, lon, lat }) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const proj4 = (await import(map.proj4)).default, db = await (await fetch('/assets/apps/civilcraft/dev/crs-db.json')).json();
    const r = db.crs.find((x) => x[0] === code);
    return proj4('+proj=longlat +datum=WGS84 +no_defs', r[2], [lon, lat]);
  }, { code, lon, lat });
  const parse = (s) => { const m = /Easting (-?[\d.]+), northing (-?[\d.]+) \((\w+)\)/.exec(s); return m ? [Number(m[1]), Number(m[2]), m[3]] : null; };
  const pickCode = d1.codes.includes(32613) ? 32613 : d1.codes[1];
  await page.selectOption('[data-loc-system]', String(pickCode));
  await page.waitForTimeout(800);
  const n1 = parse(await text()), w1 = await expect(pickCode, -104.9903, 39.7392);
  ok(n1 && Math.abs(n1[0] - w1[0]) < 0.005 && Math.abs(n1[1] - w1[1]) < 0.005, 'the origin\'s easting and northing are the catalog\'s projection (' + pickCode + ')', JSON.stringify(n1) + ' want ' + w1.map((v) => v.toFixed(3)));
  if (pickCode === 32613) ok(Math.abs(n1[0] - 500831) < 20 && Math.abs(n1[1] - 4398800) < 1500, 'and are where UTM 13N puts Denver', JSON.stringify(n1));
  await page.locator('[data-loc-origin]').scrollIntoViewIfNeeded().catch(() => {});
  ok(await page.locator('[data-loc-origin]').isVisible(), 'the panel section is on screen');
  await page.screenshot({ path: path.join(OUT, 'denver.png') });

  // the place moves a little (the same system stays picked), then far away
  await setPlace(39.75, -104.9903);
  await page.waitForFunction((was) => (document.querySelector('[data-loc-origin]')?.textContent || '') !== was, 'Easting ' + n1[0].toFixed(3) + ', northing ' + n1[1].toFixed(3) + ' (' + n1[2] + ')', { timeout: 15000 });
  const n2 = parse(await text()), d2 = await shown();
  ok(d2.code === pickCode && n2[1] - n1[1] > 1000, 'Model info 0.0108 degrees north: the northing follows through onLocation, the system stays', JSON.stringify(n2));
  await setPlace(51.5074, -0.1278);
  await page.waitForFunction(() => [...document.querySelectorAll('[data-loc-system] option')].some((o) => o.value === '27700'), null, { timeout: 15000 });
  await page.selectOption('[data-loc-system]', '27700'); await page.waitForTimeout(800);
  const n3 = parse(await text()), w3 = await expect(27700, -0.1278, 51.5074);
  ok(n3 && Math.abs(n3[0] - w3[0]) < 0.005 && Math.abs(n3[1] - w3[1]) < 0.005 && Math.abs(n3[0] - 530000) < 2000 && Math.abs(n3[1] - 180400) < 2000, 'London: British National Grid in the list, its numbers right', JSON.stringify(n3));
  await page.screenshot({ path: path.join(OUT, 'london.png') });

  await setPlace(39.7392, -104.9903);
  const calls = await page.evaluate(async () => {
    const m = window.__probe, out = { worst: {} };
    const hits = await m.crs.find('Colorado Central'); const ft = hits.find((e) => e.unit === 'ftUS'); out.ft = ft?.code;
    for (const code of [32613, ft.code]) { let w = 0; for (const p of [[0, 0], [123456, -654321], [3535533, 3535533], [-5e6, 0]]) { const r = await m.fromCrs(code, await m.toCrs(code, p)); w = Math.max(w, Math.hypot(r[0] - p[0], r[1] - p[1])); } out.worst[code] = w; }
    out.by = (await m.crs.find('32633'))[0];
    out.refused = [];
    for (const f of [() => m.toCrs(999999, [0, 0]), () => m.fromCrs(32613, [0, 'x'])]) { try { await f(); out.refused.push('accepted'); } catch (e) { out.refused.push(e.message); } }
    return out;
  });
  ok(Object.values(calls.worst).every((w) => w < 1), 'fromCrs(toCrs(p)) within 1 mm up to 5 km, meters and US survey feet', JSON.stringify(calls.worst) + ' ft ' + calls.ft);
  ok(calls.by?.code === 32633, 'find(\'32633\')', JSON.stringify(calls.by));
  ok(calls.refused[0].includes('999999') && calls.refused[1].includes('fromCrs'), 'an unknown code and a bad point are refused', JSON.stringify(calls.refused));
  ok(hits().filter((u) => /crs-db\.json/.test(u) && /modelcraft/.test(u)).length === 1, 'still one fetch of the catalog in the page', String(hits().length));
  console.log('errors: ' + JSON.stringify(errs.slice(0, 5)));
  ok(errs.length === 0, 'no page errors');
  await page.close();
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
