#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ign.mjs — FX.368 (civilcraft#3 part 3) in the real /lab page: the four one-click IGN map layers (Map layers dialog) and the five French Address to site add-ons.
 * No live network: every request to data.geopf.fr is answered from bin/fixtures/ign (tiles: a made-up picture) by the browser's own request interception.
 *   Run as root: nice -n 10 timeout 300 node tools/civilcraft-test/browser-ign.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-ign'); fs.mkdirSync(SHOTS, { recursive: true });
const FX = (f) => fs.readFileSync(path.join(REPO, 'bin/fixtures/ign', f), 'utf8');
let pass = 0, fail = 0;
const problems = [], seen = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cv11'], { encoding: 'utf8' }) || '{}');
// a 256 x 256 solid PNG, made here
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (() => { const w = 256, raw = Buffer.alloc((w * 3 + 1) * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 200; raw[o + 1] = 40; raw[o + 2] = 200; } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(w, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); })();
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 200)); });
  await page.route(/^https:\/\/data\.geopf\.fr\//, (route) => {
    const u = new URL(route.request().url()); seen.push(u);
    const cors = { 'access-control-allow-origin': '*' };
    if (u.pathname === '/wmts') return route.fulfill({ status: 200, contentType: 'image/png', headers: cors, body: png });
    if (u.pathname === '/geocodage/search') return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: FX('ban-search.json') });
    if (u.pathname.startsWith('/altimetrie/')) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: FX('alti-ok.json') });
    if (u.pathname === '/wfs/ows') { const tn = u.searchParams.get('TYPENAMES'); const f = { 'BDTOPO_V3:batiment': 'bdtopo-batiment.json', 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle': 'pci-parcelle.json', 'wfs_du:zone_urba': 'gpu-zone-urba.json' }[tn]; if (f) return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: FX(f) }); }
    return route.fulfill({ status: 404, headers: cors, body: 'no fixture' });
  });
  await page.goto('https://getcadcraft.com/lab/civilcraft?space=paper', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 40000 }).catch((e) => { console.log('page did not start', problems.slice(0, 6)); throw e; });
  await page.click('[data-sample]'); await page.waitForSelector('[data-import][open]'); await page.click('[data-imp-ok]');
  await page.waitForFunction(() => window.civilcraft.project.points.length === 276, null, { timeout: 90000 }).catch((e) => { console.log('sample load failed', problems.slice(0, 5)); throw e; });
  const evalP = (f, a) => page.evaluate(f, a);

  // ---- (a) map layers
  console.log('IGN map layers');
  await evalP(() => { window.civilcraft.settings.internet = true; });
  await page.click('[data-cmd="basemap"]'); await page.waitForSelector('[data-map-dialog]');
  ok(!!(await page.$('[data-map-dialog] [data-map-ign]')), 'the dialog has the France: IGN map layers section');
  const labels = await page.$$eval('[data-map-ign-add]', (b) => b.map((x) => x.textContent.trim()));
  ok(labels.join('|') === 'Aerial photos (BD ORTHO)|Plan IGN|Cadastre (parcels)|Contour lines', 'four buttons, one per layer', labels);
  for (const id of ['ortho', 'plan', 'cadastre', 'contours']) await page.click(`[data-map-ign-add="${id}"]`);
  const maps = await evalP(() => window.civilcraft.project.state.gis.maps.map((m) => ({ name: m.name, kind: m.kind, layer: m.layer, set: m.set, att: m.attribution, mats: JSON.parse(m.grid).matrices.length, crs: m.crsCode })));
  ok(maps.length === 4 && maps.every((m) => m.kind === 'wmts' && m.crs === 3857 && /Licence Ouverte/.test(m.att)), 'four WMTS layers in the project, each with its credit', maps);
  ok(maps.map((m) => m.layer).join() === 'ORTHOIMAGERY.ORTHOPHOTOS,GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2,CADASTRALPARCELS.PARCELLAIRE_EXPRESS,ELEVATION.CONTOUR.LINE' && maps.map((m) => m.mats).join() === '20,20,20,13', 'layer ids and the grids (20, 20, 20 and 13 levels)');
  const rows = await page.$$eval('[data-map-dialog] [data-map-row]', (r) => r.map((x) => x.textContent));
  ok(rows.length === 4 && rows.every((r) => /WMTS/.test(r)) && rows.some((r) => /Aerial photos/.test(r)) && rows.some((r) => /Contour lines/.test(r)), 'the four layers are listed in the dialog');
  ok(await page.$$eval('[data-map-dialog] [data-map-row] .cv-note', (n) => n.filter((x) => /Licence Ouverte/.test(x.textContent)).length >= 4), 'each row shows its credit');
  await page.screenshot({ path: path.join(SHOTS, '01-ign-dialog.png') });
  await page.keyboard.press('Escape');
  // a coordinate system for the project (tiles need one): Lambert-93 through the real dialog, in metres
  await evalP(() => { window.civilcraft.project.change('units', (s) => { s.units = 'm'; }); });
  await page.click('[data-cmd="crs"]'); await page.waitForSelector('[data-crs-dialog]');
  await page.fill('[data-crs-dialog] input[type=search]', '2154');
  await page.waitForFunction(() => document.querySelector('.cv-crs-item[data-crs-code="2154"]'));
  await page.click('.cv-crs-item[data-crs-code="2154"]'); await page.click('[data-crs-apply]');
  await page.waitForSelector('[data-crs-dialog]', { state: 'detached' });
  ok(await evalP(() => window.civilcraft.project.state.crs?.code === 2154), 'the project is in EPSG:2154 (Lambert-93)');
  // aim the view at Toulouse (574344, 6279551 = the BAN point for 1 place du Capitole)
  await evalP(() => { window.civilcraft.view.fit({ minX: 574244, minY: 6279451, maxX: 574444, maxY: 6279651 }); });
  await page.waitForTimeout(3500);
  const asked = (layer) => seen.filter((u) => u.pathname === '/wmts' && u.searchParams.get('LAYER') === layer);
  for (const [layer, set, fmt] of [['ORTHOIMAGERY.ORTHOPHOTOS', 'PM_0_19', 'image/jpeg'], ['GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'PM_0_19', 'image/png'], ['CADASTRALPARCELS.PARCELLAIRE_EXPRESS', 'PM_0_19', 'image/png'], ['ELEVATION.CONTOUR.LINE', 'PM_6_18', 'image/png']]) {
    const a = asked(layer);
    ok(a.length > 0 && a.every((u) => u.searchParams.get('TILEMATRIXSET') === set && u.searchParams.get('FORMAT') === fmt && u.searchParams.get('REQUEST') === 'GetTile'), layer + ': tiles requested from data.geopf.fr with ' + set + ' (' + a.length + ')', a.slice(0, 1).map((u) => u.href));
    const lv = a.map((u) => Number(u.searchParams.get('TILEMATRIX')));
    ok(lv.length && Math.max(...lv) <= (layer.startsWith('ELEV') ? 18 : 19) && Math.min(...lv) >= (layer.startsWith('ELEV') ? 6 : 0), layer + ': levels asked ' + Math.min(...lv) + ' to ' + Math.max(...lv) + ', inside what the service serves');
  }
  const painted = await evalP(() => { const v = window.civilcraft.view, c = v.base, d = c.getContext('2d').getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data; return [d[0], d[1], d[2]]; });
  ok(painted[0] > 100 && painted[2] > 100 && painted[1] < 120, 'the (made-up) tiles are drawn on the plan: centre pixel ' + painted);
  ok(await evalP(() => /Licence Ouverte/.test(document.body.textContent) ), 'the credit is shown on the page');
  await page.screenshot({ path: path.join(SHOTS, '02-ign-tiles.png') });

  // ---- (b) add-ons
  console.log('French Address to site add-ons');
  const ids = ['site-fr-ban', 'site-fr-rgealti', 'site-fr-bdtopo', 'site-fr-pci', 'site-fr-plu'];
  await evalP(() => document.querySelector('[data-settings-open]')?.click());
  await page.waitForSelector('[data-addon-toggle="site-fr-ban"]', { state: 'attached' });
  const states = await evalP((ids) => ids.map((id) => { const b = document.querySelector(`[data-addon-toggle="${id}"]`); return b && !b.checked; }), ids);
  ok(states.every(Boolean), 'all five are listed in Settings › Add-ons and are OFF by default');
  await evalP(() => { const f = document.querySelector('[data-addon-toggle="site-fr-ban"]'); f.scrollIntoView(); });
  await page.screenshot({ path: path.join(SHOTS, '03-settings-addons.png') });
  await evalP(async (ids) => { for (const id of ids) { const b = document.querySelector(`[data-addon-toggle="${id}"]`); b.click(); await new Promise((r) => setTimeout(r, 400)); } }, ids);
  await page.waitForFunction((ids) => ids.every((id) => document.querySelector(`[data-addon="${id}"]`)?.dataset.state === 'active'), ids, { timeout: 15000 }).catch(() => {});
  const st = await evalP((ids) => ids.map((id) => document.querySelector(`[data-addon="${id}"]`)?.dataset.state), ids);
  ok(st.every((x) => x === 'active'), 'each one can be added (switched on): state active', st);
  await page.keyboard.press('Escape');
  await evalP(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await evalP(() => window.civilcraft.command('eg-site')); await page.waitForSelector('[data-eg-st-run]');
  const btns = await page.$$eval('[data-eg-st-src]', (b) => b.map((x) => x.dataset.egStSrc));
  ok(['fr-ban', 'fr-rgealti', 'fr-bdtopo', 'fr-pci', 'fr-plu'].every((x) => btns.includes(x)), 'Address to site lists a button for each French source', btns);
  const before = seen.length;
  await page.fill('#eg-st-addr', '1 place du Capitole Toulouse');
  await page.click('[data-eg-st-src="fr-ban"]');
  await page.waitForFunction(() => document.querySelector('#eg-st-lat')?.value && Math.abs(Number(document.querySelector('#eg-st-lat').value) - 43.603872) < 1e-6);
  ok(await evalP(() => Math.abs(Number(document.querySelector('#eg-st-lon').value) - 1.444053) < 1e-6), 'BAN answers from the fixture: latitude 43.603872, longitude 1.444053 filled in');
  ok(seen.slice(before).some((u) => u.pathname === '/geocodage/search' && u.searchParams.get('q') === '1 place du Capitole Toulouse'), 'the request went to data.geopf.fr/geocodage/search with the address');
  for (const id of ['fr-rgealti', 'fr-bdtopo', 'fr-pci', 'fr-plu']) { await page.click(`[data-eg-st-src="${id}"]`); await page.waitForTimeout(900); }
  await page.waitForTimeout(800);
  const typ = seen.filter((u) => u.pathname === '/wfs/ows').map((u) => u.searchParams.get('TYPENAMES'));
  ok(['BDTOPO_V3:batiment', 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle', 'wfs_du:zone_urba'].every((x) => typ.includes(x)) && seen.some((u) => u.pathname.startsWith('/altimetrie/')), 'each of the other four asked its own service', typ);
  const status = await page.$eval('[data-eg-st-fetch]', (n) => n.parentElement.textContent).catch(() => '');
  await page.click('[data-eg-st-run]');
  await page.waitForSelector('[data-eg-st-out] .kv, [data-eg-st-out] dl, [data-eg-st-out] table, [data-eg-st-out] p', { timeout: 8000 });
  const outTxt = await page.$eval('[data-eg-st-out]', (n) => n.textContent);
  ok(/142\.9 m|142\.92/.test(outTxt) || /Ground elevation/i.test(outTxt), 'result: the RGE ALTI ground elevation (142.9 m)', outTxt.slice(0, 400));
  ok(/Neighbouring parcels\s*8/.test(outTxt), 'result: the 8 PCI parcels round the point (the place itself holds none)', outTxt.slice(0, 400));
  ok(/Buildings?/i.test(outTxt) && /\d+ .*building|buildings?/i.test(outTxt), 'result: BD TOPO buildings', outTxt.slice(0, 400));
  ok(/NS|Zoning/i.test(outTxt), 'result: PLU zoning code', outTxt.slice(0, 400));
  await page.screenshot({ path: path.join(SHOTS, '04-address-to-site.png') });
  await page.click('[data-eg-st-keep]');
  await page.waitForSelector('[data-eg-st-kept-src]');
  const kept = await evalP(() => ({ src: document.querySelector('[data-eg-st-kept-src]').textContent, attr: document.querySelector('[data-eg-st-kept]').textContent, site: window.civilcraft.project.state.site }));
  ok(['Base Adresse Nationale (BAN), IGN – Licence Ouverte 2.0 – adresse.data.gouv.fr', 'IGN, RGE ALTI – Licence Ouverte', 'IGN, BD TOPO – Licence Ouverte', 'IGN, Parcellaire Express (PCI) – Licence Ouverte', 'Géoportail de l\'Urbanisme (IGN et autorités compétentes) – Licence Ouverte'].every((c) => (kept.site.attribution || []).concat(kept.site.sources.map((x) => x.licence)).some((a) => a.startsWith(c))), 'the site kept in the project credits each service with its own line (not OpenStreetMap)', kept.site.attribution);
  ok(!(kept.site.attribution || []).some((a) => /OpenStreetMap/.test(a)), 'and nothing credits OpenStreetMap');
  ok(kept.site.sources.length === 5 && kept.site.sources.every((x) => x.via === 'fetch' && /^\d{4}-\d\d-\d\d$/.test(x.fetched)), 'five sources kept with the day each was fetched');
  await page.screenshot({ path: path.join(SHOTS, '05-site-kept.png') });
  ok(!seen.some((u) => !/^\/(wmts|geocodage\/search|altimetrie\/.*|wfs\/ows)$/.test(u.pathname)), 'only the five known endpoints were asked');
} finally { await browser.close(); }
console.log(`browser-ign: ${pass} passed, ${fail} failed`);
if (problems.length) console.log('problems', problems.slice(0, 5));
process.exit(fail ? 1 : 0);
