#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/civilcraft-test/site-ch
/**
 * browser-site-ch.mjs — CivilCraft MW.1369: the three Swiss "Address to site" add-ons (site-ch-*) at /lab/civilcraft. The federal service is answered by the
 * browser from tools/civilcraft-test/site-ch/ (its real answers of 2026-12-23), then, with the argument `live`, ONE LIVE request per source at the end. The address search goes through
 * the site's own geocoder.
 *   tools/gpu-remote/run.sh --session mw1369 --lab --timeout 600 -- tools/civilcraft-test/browser-site-ch.mjs [live]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-site-ch'); fs.mkdirSync(SHOTS, { recursive: true });
const FX = (f) => fs.readFileSync(path.join(REPO, 'tools/civilcraft-test/site-ch', f), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x)?.slice(0, 500) : '')); } };
const LAT = 46.927937, LON = 7.451352, IDS = ['ch-terrain', 'ch-parcels', 'ch-buildings'], ADDONS = ['site-ch-terrain', 'site-ch-parcels', 'site-ch-buildings'];
const browser = await launch();
const problems = [], asked = [];
let mode = 'fixtures';
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && mode === 'fixtures' && !(/429/.test(m.text()) && /getcadcraft\.com\/api\//.test(m.location().url))) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('request', (r) => { if (/geo\.admin\.ch|swisstopo/.test(r.url())) asked.push({ url: r.url(), method: r.method(), mode }); });
await page.route(/^https:\/\/api3\.geo\.admin\.ch\//, (route) => {
  if (mode === 'live') return route.continue();
  if (mode === 'off') return route.abort('internetdisconnected');
  const u = new URL(route.request().url()), cors = { 'access-control-allow-origin': '*' };
  if (mode === 'refused') return route.fulfill({ status: 403, headers: cors, body: 'no' });
  const f = u.pathname.endsWith('/profile.json') ? 'ch-heights.json' : /vermessung/.test(u.searchParams.get('layers') || '') ? 'ch-parcel.json' : 'ch-buildings.json';
  return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: FX(f) });
});
const load = async () => {
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 60000 });
  await page.waitForTimeout(800);
};
const field = async (id, v) => { await page.fill('#eg-st-' + id, String(v)); await page.dispatchEvent('#eg-st-' + id, 'change'); };
const at = async (lat, lon, radius) => { await field('lat', lat); await field('lon', lon); await field('rad', radius); };
const openSite = async () => { await page.evaluate(() => window.civilcraft.command('eg-site')); await page.waitForSelector('#eg-st-lat'); };
const STATUS = '[data-eg-body="cv-eg-site"] p[aria-live]:not([data-eg-st-ground])';
const statusOf = () => page.evaluate((s) => [...document.querySelectorAll(s)].map((p) => p.textContent).join(' | '), STATUS);
const press = async (id, until) => {
  await page.click(`[data-eg-st-src="${id}"]`);
  await page.waitForFunction(([s, re]) => [...document.querySelectorAll(s)].some((p) => new RegExp(re).test(p.textContent)), [STATUS, until], { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  return statusOf();
};
const surface = () => page.evaluate(() => { const p = window.civilcraft.project, s = p.eg().surface; return { name: p.state.surface.name, from: p.state.surface.tin?.from || null, pts: p.state.surface.tin?.pts.length || 0, units: p.state.units, bounds: s?.bounds || null }; });
const DONE = 'existing ground surface|Switzerland only|Could not reach|with an error|cannot read';

try {
  // ---- with none of the three added
  await load(); await openSite();
  ok((await Promise.all(IDS.map((i) => page.$(`[data-eg-st-src="${i}"]`)))).every((x) => !x), 'without the add-ons there is no Swiss button');
  ok(asked.length === 0, 'and nothing was sent to the Swiss service', asked);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  // ---- add them (and the address search) in Settings › Add-ons
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click());
  await page.waitForSelector('[data-addon-toggle="site-ch-terrain"]', { state: 'attached', timeout: 30000 });
  ok(await page.evaluate((ids) => ids.every((id) => document.querySelector(`[data-addon-toggle="${id}"]`)?.checked === false), ADDONS), 'the three are listed in Settings › Add-ons and are OFF by default');
  const all = [...ADDONS, 'site-geocode-osm'];
  await page.evaluate(async (ids) => { for (const id of ids) { const b = document.querySelector(`[data-addon-toggle="${id}"]`); if (!b.checked) b.click(); await new Promise((r) => setTimeout(r, 500)); } }, all);
  await page.waitForFunction((ids) => ids.every((id) => document.querySelector(`[data-addon="${id}"]`)?.dataset.state === 'active'), all, { timeout: 20000 }).catch(() => {});
  const st0 = await page.evaluate((ids) => ids.map((id) => document.querySelector(`[data-addon="${id}"]`)?.dataset.state), all);
  ok(st0.every((x) => x === 'active'), 'added: active', st0);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await openSite();
  const labels = await page.$$eval('[data-eg-st-src^="ch-"]', (b) => b.map((x) => x.textContent.trim()));
  ok(labels.length === 3 && ['Ground (Switzerland)', 'Parcel (Switzerland)', 'Buildings (Switzerland'].every((w) => labels.some((l) => l.includes(w))), 'three buttons', labels);
  ok(asked.length === 0, 'still nothing sent before a press', asked);
  // ---- find the place
  const geo = await page.$('[data-eg-st-src="geocode-osm"]');
  await field('addr', 'Seftigenstrasse 264, 3084 Wabern').catch(() => {});
  if (geo) await press('geocode-osm', 'Found|Could not|with an error|cannot');
  const found = await page.evaluate(() => [Number(document.querySelector('#eg-st-lat').value), Number(document.querySelector('#eg-st-lon').value)]);
  ok(Math.abs(found[0] - LAT) < 0.003 && Math.abs(found[1] - LON) < 0.003, 'the address search finds the office in Wabern: ' + found.join(', '), await statusOf());

  // ---- ground
  await at(LAT, LON, 40);
  let st = await press('ch-terrain', DONE);
  console.log('  status: ' + st);
  let s = await surface();
  const per = s.units === 'm' ? 1 : 0.3048;
  ok(asked.length === 1 && asked[0].method === 'POST' && asked[0].url.startsWith('https://'), 'ground: one https request', asked);
  ok(s.from === 'grid' && s.name === 'Ground (fetched)' && s.pts === 289, 'ground: a surface of 289 points', s);
  const row = await page.textContent('[data-eg-st-ground]');
  ok(/swisstopo/.test(row) && /Heights every [\d.]+ (ft|m), 289 points, LN02/.test(row), 'ground: source, terms, spacing, height system: ' + row);
  const spots = JSON.parse(FX('ch-spots.json'));
  const z = await page.evaluate((q) => q.map(([x, y]) => window.civilcraft.project.eg().surface.elevationAt(x, y, 1e-4)), spots.map((p) => [(-40 + p.i * 5) / per, (40 - p.j * 5) / per]));
  ok(z.every((v, i) => Math.abs(v * per - spots[i].height) <= 0.5), 'ground: three spots within 0.5 m of the single-point answers', { surface: z.map((v) => +(v * per).toFixed(2)), service: spots.map((p) => p.height) });
  st = await press('ch-terrain', 'under 24 hours');
  ok(asked.length === 1 && /under 24 hours/.test(st), 'ground again: kept answer, no request', st);
  // ---- parcel
  await field('rad', 100);
  st = await press('ch-parcels', 'parcel|Switzerland only|Could not');
  console.log('  status: ' + st);
  ok(asked.length === 2 && /parcel 212 \(municipality 355 BE\)/.test(st) && /(ft²|m²)/.test(st), 'parcel: one request, number and area said', st);
  st = await press('ch-parcels', 'under 24 hours');
  ok(asked.length === 2 && /under 24 hours/.test(st), 'parcel again: no request', st);
  // ---- buildings
  st = await press('ch-buildings', 'features added|no building|Switzerland only|Could not');
  console.log('  status: ' + st);
  const nb = Number(/(\d+) features added/.exec(st)?.[1] || 0);
  ok(asked.length === 3 && nb > 0 && nb <= 11, 'buildings: one request, ' + nb + ' outlines', st);
  st = await press('ch-buildings', 'under 24 hours');
  ok(asked.length === 3 && /under 24 hours/.test(st), 'buildings again: no request', st);
  // ---- the answer, and keeping it on the plan
  await page.click('[data-eg-st-run]'); await page.waitForSelector('[data-eg-st-keep]', { timeout: 10000 });
  const out = await page.textContent('[data-eg-st-out]');
  ok(/Parcel number\s*212/.test(out) && /Parcel area/.test(out) && /Buildings/.test(out) && !/No parcel holds this point/.test(out), 'the result: the parcel holds the point, with number and area; buildings listed', out.slice(0, 500));
  ok(/Parcel212 — /.test(out) && /heights not given/.test(out) && !/tallest 0/.test(out), 'the result: the parcel row carries the number; buildings say heights are not given', out.slice(0, 500));
  await page.screenshot({ path: path.join(SHOTS, '01-result.png') });
  await page.click('[data-eg-st-keep]'); await page.waitForSelector('[data-eg-st-kept-src] li'); await page.waitForTimeout(1500);
  const kept = await page.evaluate(() => document.querySelector('[data-eg-st-kept-src]').textContent);
  ok((kept.match(/© Data:/g) || []).length >= 3, 'the kept site names each source with its terms', kept);
  const geom = await page.evaluate(() => { const p = window.civilcraft.project; return (p.state.gis?.layers || []).map((l) => ({ name: l.name, f: (p.gisFeatures.get(l.id) || []).map((q) => q.g) })); });
  const rings = (name) => (geom.find((l) => l.name.includes(name))?.f || []).map((g) => { let c = g.c; while (Array.isArray(c?.[0]?.[0])) c = c[0]; return c.map((p) => (Array.isArray(p) ? p : [p.x, p.y])); });
  const inside = (r, x, y) => r.reduce((c, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return (y1 > y) !== (y2 > y) && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1) ? !c : c; }, false);
  ok(rings('parcels').some((r) => inside(r, 0, 0)), 'on the plan: a parcel outline holds the address point', geom.map((l) => [l.name, l.f.length]));
  const br = rings('buildings');
  ok(br.length === nb && br.every((r) => r.some(([x, y]) => Math.hypot(x, y) * per <= 101)), 'on the plan: ' + br.length + ' building outlines, each within the radius', br.length);
  await page.click('[data-eg-dialog="cv-eg-site"] .cv-x'); await page.evaluate(() => window.civilcraft.command('fit')); await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(SHOTS, '02-plan.png') });
  // ---- outside Switzerland
  await openSite(); await at(48.85, 2.35, 100);
  for (const id of IDS) { st = await press(id, 'Switzerland only'); ok(/covers Switzerland only/.test(st), id + ' outside the country: ' + st); }
  ok(asked.length === 3, 'and nothing was sent', asked.length);
  // ---- offline and refused
  await at(LAT + 0.0004, LON, 60);
  mode = 'off';
  for (const id of IDS) { st = await press(id, 'Could not reach'); ok(/Could not reach/.test(st), id + ' offline: ' + st); }
  mode = 'refused';
  for (const id of IDS) { st = await press(id, 'with an error'); ok(/error \(403\)/.test(st), id + ' refused: ' + st); }
  ok(problems.filter((p) => !/ERR_|Failed to load resource/.test(p)).length === 0, 'console clean in the stand-in run', problems.slice(0, 5));
  // ---- LIVE: one request per source (only with the argument `live`)
  if (process.argv.includes('live')) {
  mode = 'live';
  const n0 = asked.length;
  await at(LAT, LON + 0.0002, 40);
  st = await press('ch-terrain', DONE); console.log('  LIVE ground: ' + st); ok(/289 points/.test(st), 'LIVE ground', st);
  st = await press('ch-parcels', 'parcel|Could not|with an error'); console.log('  LIVE parcel: ' + st); ok(/parcel \d+/.test(st), 'LIVE parcel', st);
  await field('rad', 100);
  st = await press('ch-buildings', 'features added|no building|Could not|with an error'); console.log('  LIVE buildings: ' + st); ok(/features added/.test(st), 'LIVE buildings', st);
  ok(asked.length - n0 === 3, 'LIVE: exactly three requests', asked.length - n0);
  await page.screenshot({ path: path.join(SHOTS, '03-live.png') });
  }
} catch (e) {
  ok(false, 'the run finished', String(e?.stack || e));
} finally { await browser.close(); }
console.log(`browser-site-ch: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
