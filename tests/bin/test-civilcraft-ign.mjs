#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-ign.mjs — FX.368 (civilcraft#3 part 3): IGN Géoplateforme map layers, the five French Address-to-site add-ons (site-fr-*) and French field names
 * in site-sources.js. DOM-free, in Node. NO live network: every service answer is a recorded answer from bin/fixtures/ign (data.geopf.fr, 2026-11-26) handed to a fake fetch.
 *   node bin/test-civilcraft-ign.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const FX = (f) => fs.readFileSync(path.join(REPO, 'bin/fixtures/ign', f), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const F = await mod('site-fetch.js'), S = await mod('site-sources.js'), B = await mod('basemap.js'), P = await mod('map-presets-fr.js'), { readGeoJSON } = await mod('geojson.js'), CTX = await mod('site-context.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
let calls = [];
const fake = (body, status = 200) => async (url, init) => { calls.push({ url, init }); return { ok: status < 400, status, text: async () => body }; };

// ---------------------------------------------------------------- (a) map layers
ok(P.IGN_LAYERS.map((l) => l.id).join() === 'ortho,plan,cadastre,contours', 'four IGN layers: aerial photos, Plan IGN, cadastre, contours');
const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
for (const p of P.IGN_LAYERS) {
  ok(typeof en[p.key] === 'string' && en[p.key].length > 3, p.id + ': button words in lang/en.json');
  ok(p.credit.length <= 300 && /IGN/.test(p.credit) && /Licence Ouverte/.test(p.credit) && /^Source : /.test(p.credit) && /https:\/\/cartes\.gouv\.fr\/rechercher-une-donnee\/dataset\/IGNF_/.test(p.credit), p.id + ': credit line names the source, the licence and the dataset address');
  const g = P.ignGrid(p.min, p.max);
  ok(g.code === 3857 && g.matrices.length === p.max - p.min + 1 && g.matrices[0].id === String(p.min) && g.matrices.at(-1).id === String(p.max), p.id + ': grid runs from level ' + p.min + ' to the deepest served, ' + p.max);
  ok(Math.abs(g.matrices[0].res - (2 * B.HALF_MERC) / 256 / 2 ** p.min) < 1e-9 && g.matrices.every((m) => m.mw === 2 ** Number(m.id) && m.tw === 256), p.id + ': web Mercator matrices (256 px, 2^z tiles)');
  const rec = P.ignRecord(p, en[p.key]);
  ok(rec.kind === 'wmts' && rec.url === 'https://data.geopf.fr/wmts' && rec.layer === p.layer && rec.set === p.set && rec.style === 'normal', p.id + ': wmts record');
  const read = B.readMaps([{ ...rec, id: 'm1', crsCode: 3857, crsName: 'WGS 84 / Pseudo-Mercator', crsProj4: '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs', crsUnit: 'm', opacity: 1, visible: true }]);
  ok(read.length === 1 && read[0].attribution === p.credit && read[0].kind === 'wmts', p.id + ': survives the project file reader with its credit');
  // a tile of the grid in Toulouse at the deepest level asks the right URL
  const m = read[0], grid = B.readGrid(m.grid), deepest = grid.matrices.at(-1);
  const [mx, my] = B.lonLatToMerc(1.444, 43.604), bbox = [mx - 50, my - 50, mx + 50, my + 50];
  const res = (bbox[2] - bbox[0]) / 100 / 10;                     // far finer than the service has: the deepest level is used, never a deeper one
  const r2 = B.gridTiles(grid, bbox, res, { cap: 64 });
  ok(r2.matrix.id === deepest.id && r2.tiles.length > 0, p.id + ': zoomed in past the service: the last level is used (' + deepest.id + ')');
  const t0 = r2.tiles[0], url = new URL(B.wmtsTileUrl({ kvp: m.url, layer: m.layer, style: m.style, format: m.format, set: m.set, matrix: r2.matrix.id, row: t0.row, col: t0.col }));
  ok(url.origin + url.pathname === 'https://data.geopf.fr/wmts' && url.searchParams.get('LAYER') === p.layer && url.searchParams.get('TILEMATRIXSET') === p.set && url.searchParams.get('TILEMATRIX') === String(p.max) && url.searchParams.get('FORMAT') === p.format && url.searchParams.get('REQUEST') === 'GetTile', p.id + ': tile URL');
  const coarse = B.gridTiles(grid, [-B.HALF_MERC, -B.HALF_MERC, B.HALF_MERC, B.HALF_MERC], (2 * B.HALF_MERC) / 400, { cap: 64 });
  ok(Number(coarse.matrix.id) >= p.min, p.id + ': never asks a level above the first served (' + p.min + ')');
}
// the tile matrix of the real service
{
  const [col, row] = B.tileAt(1.444, 43.604, 14);
  ok(col === Math.floor(((1.444 + 180) / 360) * 2 ** 14), 'tile column for Toulouse at level 14 follows the standard grid (8258)');
}
ok(P.IGN_LAYERS.find((l) => l.id === 'contours').min === 6 && P.IGN_LAYERS.find((l) => l.id === 'contours').max === 18, 'contour lines: levels 6 to 18 (PM_6_18 in the service capabilities)');
const mapUi = fs.readFileSync(path.join(APP, 'gis-map-ui.js'), 'utf8');
ok(/data-map-ign|mapIgn: ''/.test(mapUi) && /addIgn\(d\.mapIgnAdd\)/.test(mapUi), 'the Map layers dialog has the one-click section');

// ---------------------------------------------------------------- (b) the five add-ons
if (!fs.existsSync(path.join(APP, 'addons/site-fr-ban'))) {   // a public clone carries no add-on: the map layers above are what there is to check
  console.log('  (the French site add-ons are not here: skipped)');
  console.log(`ign: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
const AD = { 'site-fr-ban': 'fr-ban', 'site-fr-rgealti': 'fr-rgealti', 'site-fr-bdtopo': 'fr-bdtopo', 'site-fr-pci': 'fr-pci', 'site-fr-plu': 'fr-plu' };
const SRC = {}, index = JSON.parse(fs.readFileSync(path.join(APP, 'addons/index.json'), 'utf8')).addons;
for (const [id, sid] of Object.entries(AD)) {
  const m = JSON.parse(fs.readFileSync(path.join(APP, 'addons', id, 'addon.json'), 'utf8'));
  ok(m.id === id && m.default === 'off' && m.apps.includes('civilcraft') && m.api && m.permissions.includes('network'), id + ': manifest, off by default, network permission');
  ok(index.includes(id), id + ': in the bundled list');
  ok(m.description.length <= 400 && m.name.length <= 200 && m.version === '0.12.0' && m.license === 'Apache-2.0', id + ': manifest limits of the add-on loader (description 400 characters)');
  ok(/only when you press/.test(m.description) && /Licence Ouverte/.test(m.description) && /no key/.test(m.description), id + ': says it asks only on a press, the licence and that no key is used');
  ok(fs.existsSync(path.join(APP, 'addons', id, 'LICENSE')), id + ': LICENSE file');
  const en1 = JSON.parse(fs.readFileSync(path.join(APP, 'addons', id, 'lang/en.json'), 'utf8')), fr = JSON.parse(fs.readFileSync(path.join(APP, 'addons', id, 'lang/fr.json'), 'utf8'));
  ok(en1[id + '.name'] === m.name && fr['@locale'] === 'fr' && fr[id + '.name'] && fr[id + '.name'] !== m.name, id + ': English and French names');
  ok(!/fetch\(/.test(fs.readFileSync(path.join(APP, 'addons', id, 'main.js'), 'utf8')), id + ': main.js never fetches');
  SRC[id] = (await mod(`addons/${id}/lib/source.js`)).SOURCE;
  const s = SRC[id];
  ok(s.id === sid && s.where.startsWith('https://') && s.needs && s.kinds.length, id + ': source id, where, needs, kinds');
  ok(s.licence.length <= 160 && /Licence Ouverte/.test(s.licence) && /(IGN|Géoportail)/.test(s.licence), id + ': credit line (kept whole by the site file, 160 characters): ' + s.licence.length);
  const un = F.registerSource(s); ok(F.sources().some((x) => x.id === sid), id + ': registers'); un(); ok(!F.sources().some((x) => x.id === sid), id + ': unregisters');
}

// BAN
let r = await F.runSource(SRC['site-fr-ban'], { address: '1 place du Capitole Toulouse' }, { fetchFn: fake(FX('ban-search.json')), store: store() });
ok(r.ok && Math.abs(r.result.point.lat - 43.603872) < 1e-9 && Math.abs(r.result.point.lon - 1.444053) < 1e-9 && r.result.point.label === '1 Place du Capitole 31000 Toulouse', 'ban: point and label from the recorded answer (lon first in GeoJSON)');
ok(calls[0].url === 'https://data.geopf.fr/geocodage/search?q=1%20place%20du%20Capitole%20Toulouse&limit=1' && calls[0].init.credentials === 'omit' && calls[0].init.referrerPolicy === 'no-referrer', 'ban: https request straight to data.geopf.fr (the retired api-adresse.data.gouv.fr is not used), no credentials');
r = await F.runSource(SRC['site-fr-ban'], { address: 'zzzz' }, { fetchFn: fake(FX('ban-empty.json')), store: store() }); ok(r.ok && r.result.info[0].key === 'nomatch', 'ban: no match said');
r = await F.runSource(SRC['site-fr-ban'], { address: 'x' }, { fetchFn: fake('<html>'), store: store() }); ok(!r.ok && r.why === 'parse', 'ban: junk is a parse failure');
r = await F.runSource(SRC['site-fr-ban'], { address: 'x' }, { fetchFn: fake('{}', 429), store: store() }); ok(!r.ok && r.why === 'http' && r.status === 429, 'ban: HTTP 429 (rate limit) said');
r = await F.runSource(SRC['site-fr-ban'], { address: '  ' }, { fetchFn: fake('{}'), store: store() }); ok(!r.ok && r.why === 'need', 'ban: empty address refused');
ok(SRC['site-fr-ban'].request({ address: 'a'.repeat(500) }).url.length < 400, 'ban: a long address is cut to 200 characters');
// RGE ALTI
calls = [];
r = await F.runSource(SRC['site-fr-rgealti'], { lat: 43.603872, lon: 1.444053 }, { fetchFn: fake(FX('alti-ok.json')), store: store() });
ok(r.ok && r.result.info[0].key === 'elevation' && r.result.info[0].value === 142.92, 'rgealti: 142.92 m from the recorded answer');
ok(calls[0].url === 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=1.444053&lat=43.603872&resource=ign_rge_alti_wld&zonly=false', 'rgealti: request');
r = await F.runSource(SRC['site-fr-rgealti'], { lat: 40, lon: -104.99 }, { fetchFn: fake(FX('alti-nodata.json')), store: store() }); ok(r.ok && r.result.info[0].key === 'noelev', 'rgealti: -99999 is "no data", not an elevation');
r = await F.runSource(SRC['site-fr-rgealti'], { lat: 40, lon: -104.99 }, { fetchFn: fake('{"elevations":[]}'), store: store() }); ok(!r.ok && r.why === 'parse', 'rgealti: empty answer is a parse failure');
// WFS layers
const near = { lat: 43.6045, lon: 1.4442, radius: 150 };
for (const [id, tn, kind] of [['site-fr-bdtopo', 'BDTOPO_V3%3Abatiment', 'buildings'], ['site-fr-pci', 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS%3Aparcelle', 'parcels'], ['site-fr-plu', 'wfs_du%3Azone_urba', 'zoning']]) {
  calls = [];
  const body = FX({ buildings: 'bdtopo-batiment.json', parcels: 'pci-parcelle.json', zoning: 'gpu-zone-urba.json' }[kind]);
  r = await F.runSource(SRC[id], near, { fetchFn: fake(body), store: store() });
  ok(r.ok && r.result.kind === kind && r.result.geojson === body, id + ': ' + kind + ' layer');
  const u = new URL(calls[0].url);
  ok(u.origin + u.pathname === 'https://data.geopf.fr/wfs/ows' && calls[0].url.includes('TYPENAMES=' + tn) && u.searchParams.get('SERVICE') === 'WFS' && u.searchParams.get('REQUEST') === 'GetFeature' && u.searchParams.get('OUTPUTFORMAT') === 'application/json', id + ': WFS GetFeature request');
  const bb = u.searchParams.get('BBOX').split(',');
  ok(bb.length === 5 && bb[4] === 'EPSG:4326' && Number(bb[0]) < near.lon && Number(bb[2]) > near.lon && Number(bb[1]) < near.lat && Number(bb[3]) > near.lat && Math.abs((Number(bb[3]) - Number(bb[1])) * 111320 - 300) < 1, id + ': 300 m box round the point, longitude first');
  r = await F.runSource(SRC[id], near, { fetchFn: fake('<?xml version="1.0"?><ows:ExceptionReport/>'), store: store() }); ok(!r.ok && r.why === 'parse', id + ': a WFS exception (XML) is a parse failure');
  r = await F.runSource(SRC[id], {}, { fetchFn: fake(body), store: store() }); ok(!r.ok && r.why === 'need', id + ': needs a point');
}
// the 24 h cache
{ const st = store(); calls = []; await F.runSource(SRC['site-fr-pci'], near, { fetchFn: fake(FX('pci-parcelle.json')), store: st, now: 1e12 }); const c = await F.runSource(SRC['site-fr-pci'], near, { fetchFn: fake('x'), store: st, now: 1e12 + 3600e3 }); ok(c.ok && c.cached && calls.length === 1, 'pci: pressed again within a day costs the service nothing'); }

// ---------------------------------------------------------------- (c) French field names, and the answers through siteAt
const layerOf = async (id, file, kind) => { const rr = await F.runSource(SRC[id], near, { fetchFn: fake(FX(file)), store: store() }); return readGeoJSON(rr.result.geojson, rr.result.name).layers[0]; };
const par = await layerOf('site-fr-pci', 'pci-parcelle.json', 'parcels'), bat = await layerOf('site-fr-bdtopo', 'bdtopo-batiment.json', 'buildings'), plu = await layerOf('site-fr-plu', 'gpu-zone-urba.json', 'zoning');
ok(par.features.length === 8 && bat.features.length === 8 && plu.features.length === 2, 'the readers take the MultiPolygon answers (3-D coordinates too)');
ok(S.guessKind(par)?.kind === 'parcels', 'a PCI file is recognised as parcels from idu / contenance / section');
ok(S.guessKind(bat)?.kind === 'buildings', 'a BD TOPO file is recognised as buildings from hauteur / nombre_d_etages / usage_1');
ok(S.guessKind(plu)?.kind === 'zoning', 'a GPU zone file is recognised as zoning from libelle / libelong');
const pf = par.features[0].p, bf = bat.features[0].p;
ok(S.mapFeature('parcels', pf).id === pf.idu && /^\d{5}[0-9A-Z]{3}[A-Z]{2}\d{4}$/.test(pf.idu) && S.mapFeature('parcels', pf).area === pf.contenance, 'parcels: id = idu, area = contenance');
ok(S.mapFeature('buildings', bf).height === 18.1 && S.mapFeature('buildings', bf).levels === 5 && S.mapFeature('buildings', bf).kind === 'Résidentiel', 'buildings: hauteur 18.1, nombre_d_etages 5, usage_1');
ok(S.mapFeature('zoning', plu.features[0].p).code === 'NS' && /PLUi-H/.test(S.mapFeature('zoning', plu.features[0].p).desc), 'zoning: code = libelle, description = libelong');
ok(S.SOURCES.filter((s) => s.region === 'FR').length === 4 && S.SOURCES.filter((s) => s.region === 'FR').every((s) => /Licence Ouverte/.test(s.licence) && /^https:\/\//.test(s.where)), 'the registry lists the four French file sources with licence and address');
// US names still work (nothing broken)
ok(S.mapFeature('buildings', { height: '12', 'building:levels': '3' }).height === '12' && S.mapFeature('buildings', { height: '12', 'building:levels': '3' }).levels === '3', 'OSM names still read');
// through siteAt: the parcel at the point, buildings and the zoning round it
const hit = par.features.find((f) => f.g.c.some((poly) => { const ring = poly[0]; let k = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > near.lat) !== (b[1] > near.lat) && near.lon < ((b[0] - a[0]) * (near.lat - a[1])) / (b[1] - a[1]) + a[0]) k = !k; } return k; }));
const site = S.siteAt([{ kind: 'parcels', layer: par }, { kind: 'buildings', layer: bat }, { kind: 'zoning', layer: plu }], { x: near.lon, y: near.lat, radius: 150, geographic: true });
if (hit) ok(site.parcel && site.parcel.record.id === hit.p.idu && site.parcel.area > 10 && site.parcel.area < 20000, 'siteAt: the parcel at the point is the PCI one (idu ' + hit.p.idu + ', ' + Math.round(site.parcel?.area || 0) + ' m²)'); else ok(!site.parcel, 'siteAt: point outside every recorded parcel');
ok(site.buildings.length > 0 && site.buildings.some((b) => b.record.height === 18.1) && site.buildings.every((b) => b.record.levels === null || b.record.levels > 0), 'siteAt: buildings with hauteur and nombre_d_etages');
ok(site.zoning.length >= 1 && site.zoning[0].code, 'siteAt: a zoning code from libelle');
const items = S.contextItems([{ kind: 'parcels', layer: par }, { kind: 'buildings', layer: bat }, { kind: 'zoning', layer: plu }]);
ok(items.some((i) => i.kind === 'building' && i.height === 18.1 && i.levels === 5) && items.some((i) => i.kind === 'zoning' && /NS/.test(i.label)) && items.some((i) => i.kind === 'parcel' && /^\d{5}/.test(i.name)), 'contextItems carry French fields (height, levels, zone label, parcel idu)');
// the credit lines survive the context file and the project's site record whole
const att = Object.values(SRC).map((s) => s.licence);
const ctx = CTX.buildContext({ origin: { lat: near.lat, lon: near.lon }, radius: 150, items, attribution: att });
ok(att.every((a) => ctx.attribution.includes(a)), 'every credit line is kept whole in the .ccsite.json attribution');
const st = CTX.buildSite({ address: '1 place du Capitole', origin: { lat: near.lat, lon: near.lon }, radius: 150, items, attribution: att, sources: Object.values(SRC).map((s) => ({ id: s.id, name: s.name, licence: s.licence, where: s.where, via: 'fetch', fetched: '2026-11-26', kinds: s.kinds })) });
ok(st.sources.length === 5 && st.sources.every((x, i) => x.licence === Object.values(SRC)[i].licence), 'every credit line is kept whole in the site record saved with the project');
// eg-ui credits the source that answered, not the registry's first source of the kind
const eg = fs.readFileSync(path.join(APP, 'eg-ui.js'), 'utf8');
ok(/run\.licence \|\| run\.name/.test(eg) && /geoCredit = String\(x\.licence/.test(eg), 'eg-ui: credit = the answering source\'s own line, for layers and for the geocoder');

console.log(`ign: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
