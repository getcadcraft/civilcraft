#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * addon-location.mjs: known answers for the model's place on the map (0.16 MW.1103; map-under.js localToLonLat / lonLatToLocal, addon-hatches-mc.js addLocationApi).
 * Hand-worked: at latitude 40 a degree of longitude is N cos(40 deg) pi / 180 = 85.38 km, so 1000 m east is 0.011712 degrees.
 * Decisions: the date line wraps the longitude into -180..180; an origin past 85 degrees of latitude is refused (the map rule ends there);
 *  a point that would pass a pole is refused.
 * 0.16 MW.1382: named coordinate systems (the catalog is CivilCraft's; fetched on the first call only; the fetch is counted here).
 *   node tools/modelcraft-test/addon-location.mjs      on its own
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const U = await import(pathToFileURL(path.join(APP, 'map-under.js')));
const A = await import(pathToFileURL(path.join(APP, 'addon-hatches-mc.js')));

const at = { lat: 40, lon: -105 };
const east = U.localToLonLat(at, [1000, 0]);
ok(close(east[0] - at.lon, 0.01171, 0.00002) && east[1] === 40, '1000 m east at latitude 40 is about 0.01171 degrees of longitude (' + (east[0] - at.lon) + ')');
const back = U.lonLatToLocal(at, east);
ok(close(back[0], 1000, 0.001) && close(back[1], 0, 0.001), 'and back within 1 mm (' + back + ')');
const north = U.localToLonLat(at, [0, 1000]);
ok(close(north[1] - 40, 0.009, 0.0001), '1000 m north is about 0.00899 degrees of latitude (' + (north[1] - 40) + ')');
let worst = 0;
for (const lat of [-80, -45, 0, 40, 70, 84]) for (const p of [[1, 2], [-5000, 3000], [123456, -98765]]) {
  const o = { lat, lon: 10 }, r = U.lonLatToLocal(o, U.localToLonLat(o, p));
  worst = Math.max(worst, Math.hypot(r[0] - p[0], r[1] - p[1]));
}
ok(worst < 1e-3, 'round trip at six latitudes within 1 mm (worst ' + worst + ' m)');
// the rule of the map under the model: the same radii
const g = U.groundPerMercator(40), r = U.radiiAt(40);
ok(close(g.x, r.N * Math.cos(40 * Math.PI / 180) / 6378137, 1e-12) && close(g.y, r.M * Math.cos(40 * Math.PI / 180) / 6378137, 1e-12), 'the radii are the ones the map under the model uses (one function)');
// the date line
const dl = U.localToLonLat({ lat: 0, lon: 179.999 }, [1000, 0]);
ok(dl[0] < -179.9 && dl[0] >= -180, 'east over the date line wraps to the west side (' + dl[0] + ')');
const bl = U.lonLatToLocal({ lat: 0, lon: 179.999 }, [-179.999, 0]);
ok(bl[0] > 0 && bl[0] < 300, 'a longitude across the date line is a short way east, not the long way (' + bl[0] + ' m)');
// the pole
let threw = false; try { U.localToLonLat({ lat: 84, lon: 0 }, [0, 1e6]); } catch { threw = true; }
ok(threw, 'a point past the pole is refused');

// the add-on calls
let cur = { lat: 40, lon: -105, tz: -7 }, steps = 0; const heard = [];
const place = { get: () => cur, set: (n) => { cur = n; steps++; for (const f of heard) f(); }, on: (f) => { heard.push(f); return () => heard.splice(heard.indexOf(f), 1); } };
const model = {}; A.addLocationApi(model, place);
ok(JSON.stringify(model.location()) === '{"lat":40,"lon":-105,"tz":-7}', 'location() gives lat, lon, tz (no north is kept)');
const ll = model.toLonLat([1000000, 0]);
ok(close(ll[0] + 105, 0.01171, 0.00002) && close(model.fromLonLat(ll)[0], 1000000, 1), 'toLonLat in millimeters, and back within 1 mm');
let got = 0; const off = model.onLocation(() => got++);
model.setLocation({ lat: 41.5, tz: -6 });
ok(steps === 1 && got === 1 && cur.lat === 41.5 && cur.lon === -105 && cur.tz === -6, 'setLocation is one step, tells onLocation, keeps what it was not given');
off(); model.setLocation({ lon: -100 });
ok(got === 1 && steps === 2, 'the function onLocation returned stops it');
for (const bad of [{ lat: 91 }, { lon: 181 }, { tz: 15 }, { lat: NaN }, { lat: '40' }]) { let e = ''; try { model.setLocation(bad); } catch (x) { e = x.message; } ok(e.includes(Object.keys(bad)[0]), 'setLocation refuses ' + JSON.stringify(bad) + ' naming the field'); }
ok(steps === 2, 'a refused call makes no step');
cur = { lat: 89, lon: 0, tz: 0 };
let e2 = ''; try { model.toLonLat([0, 0]); } catch (x) { e2 = x.message; }
ok(e2.includes('85'), 'an origin past 85 degrees is refused by the conversions');

// ---- 0.16 MW.1382: named map coordinate systems (api.model.crs / toCrs / fromCrs) ----
const VENDOR = pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/proj4/current/proj4.esm.min.js')).href;
registerHooks({ resolve(spec, ctx, next) { return spec === 'proj4' ? { url: VENDOR, shortCircuit: true } : next(spec, ctx); } });   // the app's import map
let fetches = 0;
globalThis.fetch = async (u) => { fetches++; const text = fs.readFileSync(fileURLToPath(u), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(text) }; };
cur = { lat: 39.7392, lon: -104.9903, tz: -7 };   // Denver
ok(typeof model.toCrs === 'function' && typeof model.fromCrs === 'function' && typeof model.crs.find === 'function' && typeof model.crs.near === 'function', 'the location calls bring the four system calls');
model.location(); model.fromLonLat(model.toLonLat([5000, 5000]));
const refuses = async (f, words, why) => { let m = ''; try { await f(); } catch (e) { m = e.message; } ok(words.every((w) => m.includes(w)), why + ' (' + (m || 'accepted') + ')'); };
await refuses(() => model.toCrs(32613, [NaN, 0]), ['toCrs'], 'a point that is not two finite numbers is refused');
await refuses(() => model.fromCrs(32613, [1]), ['fromCrs'], 'and one number is refused');
await refuses(() => model.toCrs('Colorado', [0, 0]), ['toCrs', 'code'], 'words are not a code');
ok(fetches === 0, 'the catalog is not fetched by location(), the longitude and latitude calls or a refused point (' + fetches + ')');
const [found, near] = await Promise.all([model.crs.find('32633'), model.crs.near()]);
ok(fetches === 1, 'two first calls at once fetch the catalog once (' + fetches + ')');
ok(found[0]?.code === 32633 && found[0].unit === 'm' && Array.isArray(found[0].area) && Object.keys(found[0]).join() === 'code,name,unit,area,shiftAccuracy', 'find(\'32633\') answers with the five fields (' + JSON.stringify(found[0]) + ')');
const words = await model.crs.find('Colorado Central', { limit: 3 });
ok(words.length >= 1 && words.length <= 3 && words.every((e) => /Colorado Central/i.test(e.name)), 'find by words of a name (' + words.map((e) => e.code).join(' ') + ')');
ok((await model.crs.find('EPSG:32633'))[0]?.code === 32633, 'find takes EPSG:32633');
const holds = (a) => cur.lat >= a[1] && cur.lat <= a[3] && cur.lon >= a[0] && cur.lon <= a[2];
ok(near.length > 0 && near.length <= 12 && near.every((e) => holds(e.area)) && near.some((e) => /Colorado Central|UTM zone 13N/.test(e.name)), 'near() lists systems whose area holds the place (' + near.slice(0, 4).map((e) => e.code).join(' ') + ')');
ok((await model.crs.near({ limit: 2 })).length === 2, 'near({ limit: 2 })');
const C = await import(pathToFileURL(path.join(APP, 'crs.js')));
const proj4 = (await import('proj4')).default;
const usft = (await model.crs.find('Colorado Central', { limit: 20 })).find((e) => e.unit === 'ftUS');
ok(!!usft, 'a US survey foot system for the place (' + usft?.code + ')');
for (const [code, unit] of [[32613, 1], [usft.code, 1200 / 3937]]) {
  const def = C.byCode(code).proj4, want = proj4('+proj=longlat +datum=WGS84 +no_defs', def, [cur.lon, cur.lat]), got = await model.toCrs(code, [0, 0]);
  ok(Math.hypot(got[0] - want[0], got[1] - want[1]) * unit < 0.001, code + ': the origin is the catalog\'s own forward projection within 1 mm (' + got.map((v) => v.toFixed(3)) + ')');
  let w = 0;
  for (const p of [[0, 0], [1234.5, -987.25], [5e6, 0], [0, -5e6], [3535533, 3535533], [-4e6, 3e6]]) { const r = await model.fromCrs(code, await model.toCrs(code, p)); w = Math.max(w, Math.hypot(r[0] - p[0], r[1] - p[1])); }
  ok(w < 1, code + ': round trip up to 5 km from the origin within 1 mm (worst ' + w + ' mm)');
  const a = await model.toCrs(code, [0, 0]), b = await model.toCrs(code, [1000000, 0]), len = Math.hypot(b[0] - a[0], b[1] - a[1]) * unit;
  ok(Math.abs(len - 1000) < 2, code + ': 1 km east in the model is 1 km in the system\'s own unit (' + len.toFixed(3) + ' m)');
}
ok((await model.toCrs('EPSG:32613', [0, 0])).join() === (await model.toCrs(32613, [0, 0])).join(), 'the code as "EPSG:32613" or 32613');
const outside = await model.toCrs(32633, [0, 0]);
ok(outside.every(Number.isFinite), 'a point outside the system\'s area still answers (' + outside.map(Math.round) + ')');
await refuses(() => model.toCrs(999999, [0, 0]), ['toCrs', '999999'], 'an unknown code is refused');
await refuses(() => model.fromCrs(999999, [0, 0]), ['fromCrs', '999999'], 'an unknown code is refused both ways');
await refuses(() => model.crs.find(''), ['crs.find'], 'find of nothing is refused');
await refuses(() => model.crs.near({ limit: 0 }), ['limit'], 'a limit of 0 is refused');
cur = { lat: 89, lon: 0, tz: 0 };
await refuses(() => model.toCrs(32631, [0, 0]), ['85'], 'toCrs: an origin past 85 degrees is refused');
await refuses(() => model.fromCrs(32631, [500000, 0]), ['85'], 'fromCrs: the same');
ok(fetches === 1, 'the catalog was fetched once in all (' + fetches + ')');
// without the permission the calls are not there: the page's own gate (addon-tools-mc.js)
globalThis.window = globalThis;
const T = await import(pathToFileURL(path.join(APP, 'addon-tools-mc.js')));
T.installAddonTools({ getModel: () => null, place });
const shell = { makeApi: () => ({ model: {} }), on() {} };
globalThis.ccAddonTools.loader(shell);
const base = { onDeactivate() {} };
const without = shell.makeApi(base, { id: 'a', manifest: { name: 'A', permissions: [] } }).model;
const granted = shell.makeApi(base, { id: 'b', manifest: { name: 'B', permissions: ['location'] } }).model;
ok(!without.crs && !without.toCrs && !without.fromCrs, 'without the location permission the calls are not there');
ok(!!granted.crs && !!granted.toCrs && !!granted.fromCrs && T.ADDON_API === '1.9', 'with it they are, at add-on API 1.9');
let sync = 'ok'; try { execFileSync('node', [path.join(ROOT, 'tools/modelcraft-test/crs-sync.mjs'), '--check'], { encoding: 'utf8' }); } catch (e) { sync = String(e.stdout || e.message); }
ok(sync === 'ok', 'ModelCraft\'s crs.js, crs-db.json and crs.* words are in step with CivilCraft\'s (' + sync + ')');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
