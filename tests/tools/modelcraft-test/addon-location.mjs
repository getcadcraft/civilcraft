#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * addon-location.mjs: known answers for the model's place on the map (0.16 MW.1103; map-under.js localToLonLat / lonLatToLocal, addon-hatches-mc.js addLocationApi).
 * Hand-worked: at latitude 40 a degree of longitude is N cos(40 deg) pi / 180 = 85.38 km, so 1000 m east is 0.011712 degrees.
 * Decisions: the date line wraps the longitude into -180..180; an origin past 85 degrees of latitude is refused (the map rule ends there);
 * a point that would pass a pole is refused.
 *   node tools/modelcraft-test/addon-location.mjs      on its own
 */
import path from 'node:path';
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
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
