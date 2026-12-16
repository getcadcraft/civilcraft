#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sitectx.mjs — CivilCraft's site file as suggestions in BimCraft (0.8 EG.63, civil_PART_4), in the lab with real clicks.
 *   node tools/bimcraft-test/browser-sitectx.mjs
 * On the workstation: tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-sitectx.mjs. A new building; a made-up .ccsite.json is handed to the app the way the handoff does; the dialog lists
 * the buildings and parcel with checkboxes; nothing changes until "Add the ticked ones"; the walls appear (one undo step), the parcel becomes the site outline.
 * 0.15 MW.695, after that: the place picked on a map (a made-up tile server), buildings from a canned answer as masses, one developed. No live map service is called.
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
const problems = [];
const page = await ctx.newPage();
// the shared Library sign-in is rate limited when several test runs come from one machine; that 429 is not this test's subject
page.on('console', (m) => { if (m.type() === 'error' && !(/429/.test(m.text()) && /\/api\/(library\/connect-auto|account\/library-session)/.test(m.location().url || ''))) problems.push('console: ' + m.text() + ' ' + (m.location().url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
const sq = (lon, lat, d = 0.0002) => [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]];
try {
  await ctx.addCookies(labCookie());
  // the live map services are never called: a drawn tile and a canned answer stand in, and every request is counted
  const asked = { tiles: 0, buildings: 0, address: 0, body: '' };
  let tilePng = null, answer = '{"elements":[]}';
  await page.route('https://tiles.test/**', (r) => { asked.tiles++; r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: tilePng }); });
  await page.route('https://overpass-api.de/**', (r) => { asked.buildings++; asked.body = decodeURIComponent(r.request().postData() || ''); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: answer }); });
  await page.route('**/api/v1/geocode**', (r) => { asked.address++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'success', data: { found: true, lat: 48.0001, lon: 9.0002, label: 'Made-up Street 1' } }) }); });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.maps'); localStorage.removeItem('bimcraft.sitemap.view'); localStorage.removeItem('cc-site-cache'); localStorage.removeItem('cc-addons:bimcraft'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Site ctx'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
  await waitStatus(/^New building Site ctx/); await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  const before = await walls();
  // a made-up site file, built by the shared writer inside the page
  const file = await page.evaluate(async (rings) => {
    const base = [...document.scripts].map((s) => s.src).find((u) => /bimcraft\.js/.test(u)); const C = await import(new URL('site-context.js', base).href);
    const o = { lat: 48, lon: 9 }; return JSON.stringify(C.buildContext({ origin: o, radius: 150, attribution: ['made up for the test'], items: [{ kind: 'building', rings: [rings.a], height: 12, name: 'A' }, { kind: 'building', rings: [rings.b] }, { kind: 'parcel', rings: [rings.p], name: 'APN 1' }, { kind: 'flood', rings: [rings.p], label: 'AE' }] }));
  }, { a: sq(9.0003, 48.0003), b: sq(9.0007, 48.0003), p: sq(9.0001, 48.0001, 0.001) });
  const handled = await page.evaluate(async (text) => window.bimcraftSiteContext.receive(new File([text], 'x.ccsite.json')), file);
  ok(handled === true, 'the app takes a .ccsite.json as a site file (not opened as a model)');
  await page.waitForSelector('[data-sitectx-dialog][open]');
  ok((await page.$$('[data-sitectx-item]')).length === 3, 'the dialog lists two buildings and the parcel with a checkbox each');
  ok(/information only/.test(await page.textContent('[data-sitectx-dialog]')) && /AE/.test(await page.textContent('[data-sitectx-dialog]')), 'the flood zone is listed as information only');
  ok(/12|12 000|39/.test(await page.textContent('[data-sitectx-dialog]')) && /not given/.test(await page.textContent('[data-sitectx-dialog]')), 'a building without a height says the typed one is used');
  ok(await walls() === before, 'nothing has been added yet');
  await page.uncheck('[data-sitectx-item="b2"]');
  await page.click('[data-sitectx-add]');
  await page.waitForFunction((n) => window.bimcraftPlan.state.data.walls.length > n, before, { timeout: 30000 }); await settled();
  ok(await walls() === before + 4, 'the ticked building became four walls (' + (await walls() - before) + ')');
  ok((await page.$('[data-sitectx-dialog]')) === null, 'the dialog closes');
  await page.keyboard.press('Control+z'); await settled(); await page.keyboard.press('Control+z'); await settled();
  ok(await walls() === before, 'two undo steps (outline, then walls) take it back');

  // ================================ 0.15 MW.695: the site's place picked on a map; neighboring buildings as masses
  console.log('== the site\'s place and the buildings round it');
  const mod = (name) => page.evaluate((n) => new URL(n, [...document.scripts].map((s) => s.src).find((u) => /bimcraft\.js/.test(u))).href, name);
  tilePng = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#e8eef0'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#7a8a93'; g.lineWidth = 8; g.strokeRect(0, 0, 256, 256); g.beginPath(); g.moveTo(0, 128); g.lineTo(256, 128); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke(); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  // a small house of walls, so there is an outline to lay on the map
  const ringM = [[0, 0], [12, 0], [12, 8], [0, 8]];
  await page.evaluate(async ([u, ring]) => { const B = await import(u); const A = window.bimcraftMass.api, storey = A.S.data.levels.find((l) => l.id === A.S.level).guid; A.commit(B.contextChange([{ kind: 'building', ring, height: 3 }], { storey }), { label: 'house', verb: 'Drew' }); }, [await mod('site-ctx-build.js'), ringM]);
  await settled();
  const house = await walls();
  await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="site"]'); await settled();
  ok(/No place/.test(await page.textContent('[data-site-latlon]')), 'the Site row says there is no place yet');
  // ---- map layers off: nothing is asked
  await page.click('[data-site-pickmap]'); await page.waitForSelector('[data-sitemap-dialog][open]');
  ok(await page.$('[data-sitemap-nomap]') !== null, 'with no map layer the dialog says to add one');
  await page.click('[data-sitemap-cancel]');
  await page.click('[data-site-neighbors]'); await page.waitForSelector('[data-nearby-dialog][open]');
  ok(await page.$('[data-nearby-noplace]') !== null, 'buildings are not asked for before the site has a place');
  await page.click('[data-nearby-cancel]');
  // ---- add an XYZ layer (the internet switch still off)
  const openLayers = async () => { await page.click('details:has([data-map-open]) > summary'); await page.click('[data-map-open]'); await page.waitForSelector('[data-map-dialog][open]'); };
  await openLayers();
  await page.fill('[data-map-url]', 'https://tiles.test/{z}/{x}/{y}.png'); await page.click('[data-map-add-xyz]');
  await page.click('[data-map-dialog] [data-close]');
  await page.click('[data-site-pickmap]'); await page.waitForSelector('[data-sitemap-dialog][open]');
  await page.fill('[data-sitemap-q]', '48.0001, 9.0002'); await page.click('[data-sitemap-find]'); await page.waitForTimeout(800);
  ok(asked.tiles === 0 && asked.buildings === 0 && asked.address === 0, 'with map layers from the internet off, nothing is fetched', JSON.stringify(asked));
  ok(/off/.test(await page.textContent('[data-sitemap-nomap]')), 'and the dialog says why the map is blank');
  await page.click('[data-sitemap-cancel]');
  await openLayers(); await page.check('[data-map-internet]'); await page.click('[data-map-dialog] [data-close]');
  // ---- an address (the add-on is off until switched on), then a click on the map
  await page.click('[data-site-pickmap]'); await page.waitForSelector('[data-sitemap-dialog][open]');
  await page.fill('[data-sitemap-q]', 'Made-up Street 1'); await page.click('[data-sitemap-find]');
  await page.click('[data-sitemap-addon-on]');
  await page.waitForFunction(() => document.querySelector('[data-sitemap-lat]').value === '48.000100', null, { timeout: 20000 });
  ok(asked.address === 1 && await page.inputValue('[data-sitemap-lon]') === '9.000200', 'a typed address fills latitude and longitude (' + asked.address + ' request)');
  await page.waitForTimeout(1500);
  ok(asked.tiles > 0, 'the layer\'s tiles are drawn (' + asked.tiles + ' asked)');
  const box = await (await page.$('[data-sitemap-canvas]')).boundingBox();
  const view = await page.evaluate(() => ({ ...window.bimcraftSiteMap.pick.view }));
  const want = await page.evaluate(async ([u, v, w, h]) => { const P = await import(u); return P.pixelToLonLat(v, w, h, w / 2 + 60, h / 2 - 40); }, [await mod('site-place.js'), view, box.width, box.height]);
  await page.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 - 40);
  const lat = Number(await page.inputValue('[data-sitemap-lat]')), lon = Number(await page.inputValue('[data-sitemap-lon]'));
  ok(Math.abs(lat - want[1]) < 3e-5 && Math.abs(lon - want[0]) < 3e-5 && lat > 48.0001 && lon > 9.0002, 'a click on the map gives that point\'s latitude and longitude: ' + lat + ', ' + lon, want.join(','));
  await page.waitForTimeout(600);
  const orange = () => page.evaluate(() => { const c = document.querySelector('[data-sitemap-canvas]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, grey = 0; for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - 194) < 20 && Math.abs(d[i + 1] - 65) < 20 && Math.abs(d[i + 2] - 12) < 20) n++; if (Math.abs(d[i] - 232) < 3 && Math.abs(d[i + 1] - 238) < 3) grey++; } return { n, grey }; });
  const px = await orange();
  ok(px.n > 100 && px.grey > 1000, 'the model\'s outline is drawn on the tiles (' + px.n + ' outline pixels, ' + px.grey + ' of the map)');
  fs.mkdirSync('tmp', { recursive: true });
  await page.screenshot({ path: 'tmp/mw695-pick.png' });
  await page.click('[data-sitemap-use]'); await settled();
  await page.waitForFunction(() => /Place: /.test(document.querySelector('[data-site-latlon]')?.textContent || ''), null, { timeout: 30000 });
  ok((await page.textContent('[data-site-latlon]')).includes(lat.toFixed(6)) && (await page.textContent('[data-site-latlon]')).includes(lon.toFixed(6)), 'the Site row shows the place: ' + await page.textContent('[data-site-latlon]'));
  await page.waitForFunction(() => /48\.0/.test(document.querySelector('[data-sun-out]')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  ok(!/no place/.test(await page.textContent('[data-sun-out]')), 'the 3D view\'s sun stands over the picked place: ' + await page.textContent('[data-sun-out]'));
  // ---- the buildings round it (canned answer): tick three of four
  const sqAt = (e, n, w, h) => [[e, n], [e + w, n], [e + w, n + h], [e, n + h], [e, n]].map(([x, y]) => ({ lon: lon + x / (111320 * Math.cos(lat * Math.PI / 180)), lat: lat + y / 111320 }));
  answer = JSON.stringify({ elements: [
    { type: 'way', geometry: sqAt(20, 0, 10, 8), tags: { building: 'yes', height: '9 m', name: 'Corner house' } },
    { type: 'way', geometry: sqAt(-35, 5, 12, 12), tags: { building: 'yes', 'building:levels': '2' } },
    { type: 'way', geometry: sqAt(0, -30, 14, 9), tags: { building: 'yes' } },
    { type: 'way', geometry: sqAt(30, 30, 8, 8), tags: { building: 'yes', height: '6' } }] });
  await page.click('[data-site-neighbors]'); await page.waitForSelector('[data-nearby-dialog][open]');
  ok(asked.buildings === 0 && await page.isDisabled('[data-nearby-ask]'), 'the buildings add-on is off: Ask waits');
  await page.click('[data-nearby-dialog] [data-sitemap-addon-on]');
  await page.waitForFunction(() => document.querySelector('[data-nearby-ask]') && !document.querySelector('[data-nearby-ask]').disabled, null, { timeout: 20000 });
  ok(asked.buildings === 0, 'still nothing asked until Ask is pressed');
  await page.click('[data-nearby-ask]'); await page.waitForSelector('[data-nearby-item]');
  ok(asked.buildings === 1 && /way\["building"\]/.test(asked.body), 'Ask sends one request for the buildings round the place');
  ok((await page.$$('[data-nearby-item]')).length === 4 && await page.$$eval('[data-nearby-item]', (l) => l.every((x) => !x.checked)) && await page.isDisabled('[data-nearby-add]'), 'four suggestions, none ticked');
  ok(/assumed/.test(await page.textContent('[data-nearby-list]')) && /Corner house/.test(await page.textContent('[data-nearby-list]')), 'a height the map does not give is marked assumed');
  const boxes = await page.$$('[data-nearby-item]'); for (const b of boxes.slice(0, 3)) await b.check();
  await page.screenshot({ path: 'tmp/mw695-list.png' });
  const levelsBefore = await page.evaluate(() => window.bimcraftPlan.state.data.levels.length);
  await page.click('[data-nearby-add]'); await settled();
  await page.waitForFunction(() => { window.bimcraftMass.read(); return window.bimcraftMass.state.masses.length === 3; }, null, { timeout: 30000 });
  const masses = await page.evaluate(() => window.bimcraftMass.state.masses.map((m) => ({ id: m.id, name: m.name, floors: m.floors, h: Math.round(m.height), x: Math.round(Math.min(...m.pts.map((p) => p[0]))), y: Math.round(Math.min(...m.pts.map((p) => p[1]))) })));
  ok(masses.length === 3 && await page.evaluate(() => window.bimcraftPlan.state.data.levels.length) === levelsBefore, 'three ticked buildings are three masses; the level list is unchanged', JSON.stringify(masses));
  ok(masses.every((m) => Math.hypot(m.x, m.y) > 8000 && Math.hypot(m.x, m.y) < 60000), 'each stands where the map has it, metres from the site\'s origin', JSON.stringify(masses));
  await page.click('[data-site-neighbors]'); await page.click('[data-nearby-ask]'); await page.waitForSelector('[data-nearby-item]');
  ok(await page.$$eval('[data-nearby-item]', (l) => l.filter((x) => x.disabled).length) === 3 && asked.buildings === 1, 'asked again: the three are marked as already in, and the answer comes from the kept copy');
  await page.click('[data-nearby-cancel]');
  // ---- develop one: Properties of the picked mass
  const one = masses.find((m) => /Corner house/.test(m.name)) || masses[0];
  await page.evaluate((id) => { const A = window.bimcraftMass.api; A.host.select?.([A.kb() + id]); window.bimcraftPlan.view.setSelection?.([A.kb() + id]); A.renderProps(); }, one.id);
  await page.waitForSelector('[data-mass-develop]');
  ok(await page.isChecked('[data-mass-roof]'), 'Properties offers a flat roof, ticked for a neighboring building');
  await page.screenshot({ path: 'tmp/mw695-mass.png' });
  const wallsBefore = await walls();
  await page.click('[data-mass-develop]'); await settled();
  await page.waitForFunction((n) => window.bimcraftPlan.state.data.walls.length > n, wallsBefore, { timeout: 30000 }); await settled();
  const after = await page.evaluate(async ([s, r]) => { const S = await import(s), R = await import(r), A = window.bimcraftMass.api, W = await import(new URL('model-write.js', s).href); const w = new W.ModelWriter(A.ed().W, A.ed().api, A.ed().mid); window.bimcraftMass.read(); return { floors: S.readDerived(w).floors.length, roofs: R.readRoofPlanes(w).length, masses: window.bimcraftMass.state.masses.length }; }, [await mod('model-slabs.js'), await mod('res-roofplane.js')]);
  ok(await walls() - wallsBefore === one.floors * 4 && after.floors === one.floors && after.roofs === 1 && after.masses === 2, 'developed: walls (' + (await walls() - wallsBefore) + ') and a floor on each of ' + one.floors + ' levels, and a roof', JSON.stringify(after));
  await page.evaluate(() => window.bimcraftPlan.view.fit?.()); await page.waitForTimeout(2500);
  await page.screenshot({ path: 'tmp/mw695-developed.png' });
  console.log('   ' + await machine(page) + '; house walls ' + house);
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + e.stack); try { fs.mkdirSync('tmp', { recursive: true }); await page.screenshot({ path: 'tmp/mw695-fail.png' }); } catch (e2) { /* none */ } } finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
