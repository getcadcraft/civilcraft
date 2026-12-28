#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-site-ch.mjs — MW.1369: the three Swiss "Address to site" sources (add-ons site-ch-*). No network: the answers in site-ch/ are the ones the federal
 * geodata service gave on 2026-12-23 for the point 46.927937, 7.451352 (heights radius 40 m; parcel; buildings radius 100 m), and three single-point heights.
 *   timeout 60 node tools/civilcraft-test/test-site-ch.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const FX = (f) => fs.readFileSync(path.join(REPO, 'tools/civilcraft-test/site-ch', f), 'utf8');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const T = await mod('addons/site-ch-terrain/lib/source.js'), PA = await mod('addons/site-ch-parcels/lib/source.js'), B = await mod('addons/site-ch-buildings/lib/source.js');
const { runSource } = await mod('site-fetch.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x)?.slice(0, 300) : '')); } };
const P = { lat: 46.927937, lon: 7.451352 };

// the point conversion, against the service's own answer for this address (LV95 2600968.668, 1197426.954)
const [e, n] = T.toLv95(46.92793655, 7.45135212);
ok(Math.hypot(e - 2600968.668, n - 1197426.954) < 1, 'LV95 conversion within 1 m', [e, n]);

for (const [S, radius] of [[T.SOURCE, 40], [PA.SOURCE, 100], [B.SOURCE, 100]]) {
  const q = S.request({ ...P, radius });
  ok(q.url.startsWith('https://api3.geo.admin.ch/rest/services/'), S.id + ': https address of the federal service', q.url);
  ok(!/(api_?key|token|apikey)=/i.test(q.url + (q.body || '')), S.id + ': no key');
  let threw = false; try { S.request({ lat: 48.85, lon: 2.35, radius }); } catch { threw = true; }
  ok(threw && S.covers(P.lat, P.lon) && !S.covers(48.85, 2.35), S.id + ': a point outside Switzerland makes no request');
  let calls = 0; const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const fetchFn = async () => { calls++; return { ok: true, status: 200, text: async () => FX('ch-' + { 'ch-terrain': 'heights', 'ch-parcels': 'parcel', 'ch-buildings': 'buildings' }[S.id] + '.json') }; };
  const a = await runSource(S, { ...P, radius }, { fetchFn, store }), c = await runSource(S, { ...P, radius }, { fetchFn, store });
  ok(a.ok && !a.cached && c.ok && c.cached && calls === 1, S.id + ': one request, the second press uses the kept answer', { a: a.why, calls });
  const bad = await runSource(S, { ...P, radius }, { fetchFn: async () => { throw new Error('off'); }, store: { getItem: () => null, setItem: () => {} } });
  ok(!bad.ok && bad.why === 'network', S.id + ': offline says network');
  const no = await runSource(S, { ...P, radius }, { fetchFn: async () => ({ ok: false, status: 429 }), store: { getItem: () => null, setItem: () => {} } });
  ok(!no.ok && no.why === 'http' && no.status === 429, S.id + ': a refusal keeps its status');
}

// heights
const th = T.SOURCE.parse(FX('ch-heights.json'), { ...P, radius: 40 });
ok(th.kind === 'terrain' && th.grid.cols === 17 && th.grid.points === 289 && th.grid.spacing === 5 && th.grid.datum === 'LN02', 'heights: 289 points 5 m apart', [th.grid.cols, th.grid.points, th.grid.spacing]);
ok(th.info.find((i) => i.key === 'spacing')?.value === 5, 'heights: the spacing is stated');
for (const s of JSON.parse(FX('ch-spots.json'))) ok(Math.abs(th.grid.z[s.j * th.grid.cols + s.i] - s.height) <= 0.5, `heights: node ${s.i},${s.j} within 0.5 m of the single-point answer ${s.height}`, th.grid.z[s.j * th.grid.cols + s.i]);
const te = T.SOURCE.parse('[]', { ...P, radius: 40 });
ok(te.grid.points === 0 && te.grid.empty === 'chonly' && !te.info.length, 'heights: an empty answer has no points');

// parcel
const pa = PA.SOURCE.parse(FX('ch-parcel.json')), fc = JSON.parse(pa.geojson);
const inRing = (ring, x, y) => ring.reduce((c, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return (y1 > y) !== (y2 > y) && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1) ? !c : c; }, false);
ok(pa.note === 'parcel' && pa.kind === 'parcels' && fc.features.length >= 1 && inRing(fc.features[0].geometry.coordinates[0], P.lon, P.lat), 'parcel: the outline holds the point');
ok(fc.features[0].properties.parcelnumber === '212' && fc.features[0].properties.area_m2 === 11970, 'parcel: number 212, 11970 m²', fc.features[0].properties);
ok(pa.info.map((i) => i.key).join() === 'chparcel,chmuni,chparea' && pa.info[1].value === '355 BE', 'parcel: number, municipality and area rows', pa.info);
ok(PA.SOURCE.parse('{"results": []}').note === 'noparcel', 'parcel: an empty answer says no parcel');
const sq = { type: 'Polygon', coordinates: [[[7.45, 46.92], [7.451, 46.92], [7.451, 46.921], [7.45, 46.921], [7.45, 46.92]]] };
const want = 0.001 * 111320 * Math.cos((46.92 * Math.PI) / 180) * 0.001 * 111320;
ok(Math.abs(PA.areaM2(sq) - want) < 1, 'parcel: area of a square', [PA.areaM2(sq), want]);

// buildings
const bu = B.SOURCE.parse(FX('ch-buildings.json'), { ...P, radius: 100 }), bf = JSON.parse(bu.geojson).features;
const d = ([x, y]) => Math.hypot((x - P.lon) * 111320 * Math.cos((P.lat * Math.PI) / 180), (y - P.lat) * 111320);
ok(bu.kind === 'buildings' && bf.length > 0 && bf.length <= 11 && bf.every((f) => f.geometry.coordinates.flat(f.geometry.type === 'Polygon' ? 1 : 2).some((c) => d(c) <= 100)), 'buildings: outlines, each with a corner inside the radius', bf.length);
const small = JSON.parse(B.SOURCE.parse(FX('ch-buildings.json'), { ...P, radius: 30 }).geojson).features;
ok(small.length < bf.length, 'buildings: a smaller radius keeps fewer', [small.length, bf.length]);
ok(B.SOURCE.parse('{"results": []}', { ...P, radius: 100 }).note === 'nobuildings', 'buildings: an empty answer says none');
const many = { results: Array.from({ length: 200 }, () => JSON.parse(FX('ch-buildings.json')).results[0]) };
ok(B.SOURCE.parse(JSON.stringify(many), { ...P, radius: 2000 }).note === 'capped', 'buildings: the limit of 200 is said');

// the window's own reading of the answer: the parcel row carries the number
const { siteAt, siteRows } = await mod('site-sources.js');
const { readGeoJSON } = await mod('geojson.js');
const rows = siteRows(siteAt([{ kind: 'parcels', layer: readGeoJSON(pa.geojson, 'p').layers[0] }], { x: P.lon, y: P.lat, radius: 100, geographic: true }));
ok(rows.find((r) => r.key === 'parcel')?.id === '212', 'result row: parcel 212', rows);

// MW.1515: the fourth source, the flood maps (answers read live 2026-12-24, tools/bimcraft-test/site-ch-flood/)
const F = await mod('addons/site-ch-flood/lib/source.js');
const AN = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/bimcraft-test/site-ch-flood/answers.json'), 'utf8'));
const fq = F.SOURCE.request({ lat: 46.901, lon: 7.5 });
ok(fq.url.startsWith('https://wms.geo.admin.ch/?') && /EPSG%3A2056/.test(fq.url) && !/(api_?key|token|apikey)=/i.test(fq.url), 'flood: https, Swiss grid, no key', fq.url);
ok(F.SOURCE.parse(AN.maps).info[0].value.startsWith('Surface runoff') && F.SOURCE.parse(AN.maps2).info[0].value.startsWith('Flood area'), 'flood: the maps of the stored answers, in words');
let fthrew = false; try { F.SOURCE.request({ lat: 48.85, lon: 2.35 }); } catch { fthrew = true; }
ok(fthrew, 'flood: a point outside Switzerland makes no request');
const got = await F.classAt([{ lat: 46.901, lon: 7.5 }], { pause: 0, fetchFn: async (u) => ({ ok: true, status: 200, text: async () => (/identify/.test(u) ? AN.country : AN.maps) }) });
ok(got[0].state === 'mapped' && got[0].class === 5 && /50-year/.test(got[0].label), 'flood: the class at a point', got[0]);

console.log(`test-site-ch: ${pass} passed, ${fail} failed; ${bf.length} buildings within 100 m`);
process.exit(fail ? 1 : 0);
