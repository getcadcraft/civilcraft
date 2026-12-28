#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/civilcraft/dev/addons/site-usgs-elevation/lib
/**
 * browser-site-ground.mjs — CivilCraft MW.1357: the ground round an address fetched as a surface (add-on site-usgs-terrain), at /lab/civilcraft.
 * Every service answer is a stand-in made here, EXCEPT with LIVE=1: then ONE grid request (and three spot heights to compare) go to the real service.
 *   tools/gpu-remote/run.sh --session mw1357 --lab --timeout 600 -- tools/civilcraft-test/browser-site-ground.mjs [live]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-site-ground'); fs.mkdirSync(SHOTS, { recursive: true });
const LIVE = process.argv.includes('live');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x)?.slice(0, 400) : '')); } };
const LAT = 37.8838, LON = -122.244;   // hills above Berkeley
const height = (lon, lat) => 200 + (lon - LON) * 40000 + (lat - LAT) * 25000 + 8 * Math.sin((lon - LON) * 3000);
const M_PER_DEG = 111320;

const browser = await launch();
const problems = [];
const throttled = [];
const asked = { grid: 0, spot: 0, bodies: [] };
let gridMode = 'ok';
async function open(addons) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((on) => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:civilcraft', JSON.stringify({ off: {}, on })); } catch { /* */ } }, addons);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !(/429/.test(m.text()) && /getcadcraft\.com\/api\//.test(m.location().url)) && !(gridMode === 'off' && /net::ERR|Failed to load resource/.test(m.text()))) problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && throttled.length < 200) throttled.push(r.status() + ' ' + r.url()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('request', (r) => { if (r.url().includes('3DEPElevation')) { asked.grid++; asked.bodies.push(r.postData()?.length || 0); } if (r.url().includes('epqs.nationalmap')) asked.spot++; });
  const cors = { 'access-control-allow-origin': '*' };
  if (!LIVE) {
    await page.route('**/3DEPElevation/**', (route) => {
      if (gridMode === 'off') return route.abort('internetdisconnected');
      const g = JSON.parse(new URLSearchParams(route.request().postData()).get('geometry'));
      const samples = g.points.map(([x, y], k) => ({ locationId: k, value: x > -130 && x < -65 ? height(x, y).toFixed(3) : 'NoData' }));
      route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ samples }) });
    });
    await page.route('**/epqs.nationalmap.gov/**', (route) => { const u = new URL(route.request().url()); route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ value: height(+u.searchParams.get('x'), +u.searchParams.get('y')) }) }); });
  }
  // streets and buildings are always stand-ins: a street across the point and one building north-east of it
  await page.route('**/overpass-api.de/**', (route) => {
    const q = decodeURIComponent(route.request().postData() || '');
    const at = (dx, dy) => ({ lat: LAT + dy / M_PER_DEG, lon: LON + dx / (M_PER_DEG * Math.cos((LAT * Math.PI) / 180)) });
    const elements = q.includes('"highway"') ? [{ type: 'way', tags: { highway: 'residential', name: 'Stand-in Street' }, geometry: [at(-200, -20), at(0, -20), at(200, 30)] }]
      : [{ type: 'way', tags: { building: 'yes' }, geometry: [at(40, 40), at(60, 40), at(60, 55), at(40, 55), at(40, 40)] }];
    route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ elements }) });
  });
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.waitForTimeout(800);
  return page;
}
const openSite = async (page, lat = LAT, lon = LON, radius = 300) => {
  await page.evaluate(() => window.civilcraft.command('eg-site'));
  await page.waitForSelector('#eg-st-lat');
  for (const [id, v] of [['lat', lat], ['lon', lon], ['rad', radius]]) { await page.fill('#eg-st-' + id, String(v)); await page.dispatchEvent('#eg-st-' + id, 'change'); }
};
const statusOf = (page) => page.evaluate(() => [...document.querySelectorAll('[data-eg-body="cv-eg-site"] p[aria-live]:not([data-eg-st-ground])')].map((p) => p.textContent).join(' | '));
const press = async (page, id, until) => {
  await page.click(`[data-eg-st-src="${id}"]`);
  await page.waitForFunction((re) => [...document.querySelectorAll('[data-eg-body="cv-eg-site"] p[aria-live]:not([data-eg-st-ground])')].some((p) => new RegExp(re).test(p.textContent)), until, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(500);
  return statusOf(page);
};
const surface = (page) => page.evaluate(() => { const p = window.civilcraft.project, s = p.eg().surface; return { name: p.state.surface.name, from: p.state.surface.tin?.from || null, pts: p.state.surface.tin?.pts.length || 0, units: p.state.units, bounds: s?.bounds || null, contours: s ? p.contours().length : 0, undo: p.undoStack.length }; });
const zAt = (page, xy) => page.evaluate((q) => q.map(([x, y]) => window.civilcraft.project.eg().surface.elevationAt(x, y, 1e-6)), xy);

try {
  // ---- without the add-on: no button
  let page = await open({ 'site-usgs-elevation': true });
  await openSite(page);
  ok(!(await page.$('[data-eg-st-src="usgs-3dep-grid"]')) && !!(await page.$('[data-eg-st-src="usgs-epqs"]')), 'without the add-on there is no ground button; the other sources are there');
  await page.context().close();

  // ---- with it
  const ON = { 'site-usgs-elevation': true, 'site-usgs-terrain': true, 'site-osm-roads': true, 'site-osm-buildings': true };
  page = await open(ON);
  await openSite(page);
  ok(!!(await page.$('[data-eg-st-src="usgs-3dep-grid"]')), 'the ground button is there with the add-on');
  await press(page, 'osm-roads', 'streets and paths');   // streets first: they must move onto the ground
  asked.grid = 0;
  let st = await press(page, 'usgs-3dep-grid', 'existing ground surface|could not|Could not|answered|United States');
  console.log('  status: ' + st);
  let s = await surface(page);
  const M = s.units === 'm', per = M ? 1 : 0.3048;
  ok(asked.grid === 1, 'one request', asked);
  ok(s.from === 'grid' && s.name === 'Ground (fetched)' && s.pts > 800 && s.contours > 5, 'a ground surface with contours, named Ground (fetched)', s);
  ok(s.bounds && Math.abs((s.bounds.maxX - s.bounds.minX) * per - 600) < 1 && Math.abs((s.bounds.maxY - s.bounds.minY) * per - 600) < 1, 'it covers 300 m each way round the point, in the drawing units (' + s.units + ')', s.bounds);
  const row = await page.textContent('[data-eg-st-ground]');
  ok(/Geological Survey/.test(row) && /Heights every [\d.]+ (ft|m), \d+ points/.test(row) && /Not a survey/.test(row) && /fetched \d{4}-\d\d-\d\d/.test(row), 'the line under the buttons: source, spacing, points, date, not a survey: ' + row);
  await page.screenshot({ path: path.join(SHOTS, '01-ground.png') });
  // three spots (meters east/north of the point) against the single spot height source
  const SPOTS = [[0, 0], [150, 100], [-200, -180]];
  const z = await zAt(page, SPOTS.map(([x, y]) => [x / per, y / per]));
  console.log('  surface heights at the three spots (m): ' + JSON.stringify(z.map((v) => +(v * per).toFixed(2))));
  // the spot height source asked for the same places: its own request and parse. Live, from this test process (one try, one more after a pause)
  const { SOURCE: EPQS } = await import('../../public_html/assets/apps/civilcraft/dev/addons/site-usgs-elevation/lib/source.js');
  const spot = [];
  for (const [x, y] of SPOTS) {
    const lat = LAT + y / M_PER_DEG, lon = LON + x / (M_PER_DEG * Math.cos((LAT * Math.PI) / 180));
    if (!LIVE) { spot.push(height(lon, lat)); continue; }
    let v = null;
    for (let k = 0; k < 2 && v === null; k++) {
      if (k) await page.waitForTimeout(5000);
      try { const r = await fetch(EPQS.request({ lat, lon }).url, { signal: AbortSignal.timeout(45000) }); v = EPQS.parse(await r.text()).info[0].value; } catch (e) { console.log('  spot height request failed: ' + e.message); }
    }
    spot.push(v);
  }
  const diff = z.map((v, i) => Math.abs(v * per - spot[i]));
  ok(spot.every((v) => Number.isFinite(v)) && diff.every((d) => d <= 2), 'three spot heights agree with the spot height source within 2 m: ' + JSON.stringify({ surface_m: z.map((v) => +(v * per).toFixed(2)), spot_m: spot, diff_m: diff.map((d) => +d.toFixed(2)) }), diff);
  const layersNow = () => page.evaluate(() => { const p = window.civilcraft.project; return (p.state.gis?.layers || []).map((l) => ({ name: l.name, hasZ: l.hasZ, z: JSON.stringify(p.gisFeatures.get(l.id)?.[0]?.g?.c || null).slice(0, 100) })); });
  const road = await layersNow();
  ok(road.some((l) => /Roads: local/.test(l.name) && l.hasZ), 'streets drawn before are on the new ground', road);
  // buildings afterwards: kept and drawn on the ground
  await press(page, 'osm-buildings', 'features added');
  await page.click('[data-eg-st-run]'); await page.waitForSelector('[data-eg-st-keep]'); await page.click('[data-eg-st-keep]'); await page.waitForTimeout(1500);
  const kept = (await layersNow()).find((q) => /Kept site: buildings/.test(q.name)) || null;
  ok(kept?.hasZ === true, 'the building outline sits on the ground', kept);
  await page.click('[data-eg-dialog="cv-eg-site"] .cv-x'); await page.evaluate(() => window.civilcraft.command('fit')); await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, '02-plan.png') });
  // again: kept answer, no second request, no question
  await openSite(page);
  const u0 = (await surface(page)).undo;
  st = await press(page, 'usgs-3dep-grid', 'existing ground surface');
  ok(asked.grid === 1 && /under 24 hours/.test(st), 'pressed again: the kept answer, no second request', { asked: asked.grid, st });
  ok((await surface(page)).pts === s.pts && (await surface(page)).undo > u0, 'the surface is the same');
  await page.context().close();

  if (!LIVE) {
    // ---- outside the United States: a sentence, nothing drawn
    page = await open(ON);
    await openSite(page, 51.5, -0.12);
    st = await press(page, 'usgs-3dep-grid', 'United States|existing ground');
    ok(/United States only/.test(st), 'outside the United States: ' + st);
    s = await surface(page);
    ok(!s.from && s.pts === 0, 'nothing drawn', s);
    // ---- the network off
    gridMode = 'off';
    await page.fill('#eg-st-lat', String(LAT + 0.01)); await page.dispatchEvent('#eg-st-lat', 'change');
    await page.fill('#eg-st-lon', String(LON)); await page.dispatchEvent('#eg-st-lon', 'change');
    st = await press(page, 'usgs-3dep-grid', 'Could not reach');
    ok(/Could not reach USGS 3DEP ground surface/.test(st), 'network off: ' + st);
    ok(!(await surface(page)).from, 'still nothing drawn');
    gridMode = 'ok';
    // ---- an existing surface is asked about; Cancel leaves it
    await page.evaluate(() => window.civilcraft.project.setTin('t', { pts: [{ x: 0, y: 0, z: 1 }, { x: 10, y: 0, z: 1 }, { x: 0, y: 10, z: 1 }], faces: [[0, 1, 2]] }));
    await page.fill('#eg-st-lat', String(LAT)); await page.dispatchEvent('#eg-st-lat', 'change');
    await page.click('[data-eg-st-src="usgs-3dep-grid"]'); await page.waitForTimeout(1500);
    const asks = await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent).find((x) => /Replace the surface/.test(x)) || '');
    ok(!!asks, 'another surface in the project: it asks first', asks);
    await page.getByRole('button', { name: 'Cancel' }).last().click(); await page.waitForTimeout(600);
    ok((await surface(page)).pts === 3 && /left as it was/.test(await statusOf(page)), 'Cancel leaves the surface', await statusOf(page));
    await page.context().close();
  }
  if (throttled.length) console.log('  answers with an error status: ' + throttled.length + ', e.g. ' + [...new Set(throttled)].slice(0, 6).join(' , '));
  ok(problems.length === 0, 'console clean', problems);
} catch (e) {
  ok(false, 'the run finished', String(e?.stack || e));
} finally {
  console.log('  requests to the grid service: ' + asked.grid + (LIVE ? ' (LIVE), body bytes ' + asked.bodies.join(',') + ', spot requests ' + asked.spot : ' (stand-in)'));
  await browser.close();
}
console.log(`browser-site-ground: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
