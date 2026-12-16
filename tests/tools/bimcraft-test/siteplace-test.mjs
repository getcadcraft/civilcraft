/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --siteplace` (0.15 MW.695): the site's place picked on a map (the click's latitude and longitude, the tile it falls in), the place written
 * to IfcSite, buildings from a canned map-source answer made masses (site-place.js), one developed into walls, floors and a flat roof. No network.
 */
import path from 'node:path';

export async function sitePlaceMode({ APP, quiet, WebIFC, IfcModel }) {
  const P = await import(path.join(APP, 'site-place.js'));
  const B = await import(path.join(APP, 'basemap.js'));
  const C = await import(path.join(APP, 'site-context.js'));
  const SM = await import(path.join(APP, 'model-site-mass.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const ML = await import(path.join(APP, 'model-levels.js'));
  const { readWalls } = await import(path.join(APP, 'model-walls.js'));
  const { readDerived } = await import(path.join(APP, 'model-slabs.js'));
  const { readRoofPlanes } = await import(path.join(APP, 'res-roofplane.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { SOURCE } = await import(path.join(APP, 'addons/site-osm-buildings/lib/source.js'));
  let bad = 0, good = 0;
  const ok = (c, label, detail = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e) => Math.abs(a - b) <= e;

  console.log('== a click on the map');
  const view = { lon: 9, lat: 48, z: 17 }, W0 = 600, H0 = 400;
  const mid = P.pixelToLonLat(view, W0, H0, 300, 200);
  ok(near(mid[0], 9, 1e-9) && near(mid[1], 48, 1e-9), 'the middle of the view is its centre');
  const q = P.pixelToLonLat(view, W0, H0, 517, 81), back = P.lonLatToPixel(view, W0, H0, q[0], q[1]);
  ok(near(back[0], 517, 1e-6) && near(back[1], 81, 1e-6), 'a clicked pixel → latitude and longitude → the same pixel');
  // worked by hand: 1.194328566955879 m per pixel at zoom 17; 217 px east of 9° on the sphere of 6378137 m
  ok(near(q[0], 9 + (217 * 1.194328566955879) / 6378137 * 180 / Math.PI, 1e-9) && q[1] > 48, 'longitude by the Mercator metres per pixel; up the screen is north', q.join(','));
  const [tx, ty] = B.tileAt(q[0], q[1], 17), T = P.mapTransform(view, W0, H0), m = B.lonLatToMerc(q[0], q[1]);
  ok(tx === Math.floor((q[0] + 180) / 360 * 2 ** 17) && ty === Math.floor((1 - Math.asinh(Math.tan(q[1] * Math.PI / 180)) / Math.PI) / 2 * 2 ** 17), 'the click falls in the XYZ tile the usual formula gives (' + tx + ', ' + ty + ')');
  ok(near(T[0] * m[0] + T[4], 517, 1e-6) && near(T[3] * m[1] + T[5], 81, 1e-6), 'the tiles are painted with the same transform');
  ok(P.pixelToLonLat({ lon: 179.9999, lat: 0, z: 10 }, W0, H0, 500, 200)[0] < -179, 'past the date line the longitude wraps');
  ok(P.parseLatLon('48.5, -9.25')?.lon === -9.25 && P.parseLatLon(' -33 151 ')?.lat === -33 && !P.parseLatLon('12 High Street') && !P.parseLatLon('91, 0'), 'typed latitude, longitude is told from an address');
  ok(P.parseHeight('12') === 12 && P.parseHeight('12.5 m') === 12.5 && near(P.parseHeight("40'"), 12.192, 1e-9) && P.parseHeight('about ten') === null, 'height tags in metres or feet');
  const d = P.dms(-33.8567844);
  ok(d.every((v) => v <= 0) && near(d[0] + d[1] / 60 + (d[2] + d[3] / 1e6) / 3600, -33.8567844, 1e-9), 'the IFC angle keeps its sign and the value');
  const place = { north: [Math.SQRT1_2, Math.SQRT1_2], origin: [1000, 2000, 0] };
  const rt = P.worldToEnu(place, P.enuToWorld(place, 12, -7));
  ok(near(rt[0], 12, 1e-9) && near(rt[1], -7, 1e-9), 'metres east / north ↔ the model with true north turned');

  console.log('== the place in the model, the masses');
  const text = N.newBuilding({ name: 'Place', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'p.ifc', now: new Date('2026-12-13T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  ok(P.readPlace(W()).lat === null, 'a new building has no place');
  ed.modelChange(P.setPlaceOp({ lat: 48.0001, lon: 9.0002 }), { label: 'place' });
  const here = P.readPlace(W());
  ok(near(here.lat, 48.0001, 1e-9) && near(here.lon, 9.0002, 1e-9), 'the site carries the picked latitude and longitude');
  // a canned map-source answer: three buildings (one with a height, one with levels, one with neither)
  const box = (e, n, w, h) => [[e, n], [e + w, n], [e + w, n + h], [e, n + h], [e, n]].map(([x, y]) => { const [lon, lat] = C.fromLocal(here, x, y); return { lon, lat }; });
  const answer = JSON.stringify({ elements: [
    { type: 'way', geometry: box(20, 0, 10, 8), tags: { building: 'yes', height: '12 m', name: 'Corner' } },
    { type: 'way', geometry: box(-40, 10, 12, 12), tags: { building: 'yes', 'building:levels': '4' } },
    { type: 'way', geometry: box(0, -30, 6, 6), tags: { building: 'yes' } }] });
  const ctx = C.buildContext({ origin: here, radius: 150, items: P.buildingItems(SOURCE.parse(answer).geojson) });
  const props = C.proposals(ctx, { defaultHeight: 7 });
  ok(props.length === 3 && props[0].height === 12 && props[1].height === 12 && props[1].assumed === 'levels' && props[2].height === 7 && props[2].assumed === 'default', 'three suggestions: given height, levels × 3 m, the typed height marked assumed');
  const n0 = ed.changes.length;
  ed.modelChange(P.neighbourOp(props, { origin: ctx.origin, source: 'test credit' }), { label: 'neighbours' });
  let ms = SM.readMasses(W());
  ok(ed.changes.length === n0 + 1 && ms.length === 3 && ms.every((x) => x.neighbor && !x.storeys.length), 'three masses in one undo step, on the site, no levels added');
  ok(ML.readLevels(W()).length === 2, 'the level list is as it was');
  const xs = ms[0].pts.map((p) => p[0]), ys = ms[0].pts.map((p) => p[1]);
  ok(near(Math.min(...xs), 20000, 30) && near(Math.max(...xs), 30000, 30) && near(Math.min(...ys), 0, 30) && near(Math.max(...ys), 8000, 30) && near(ms[0].height, 12000, 1), 'the first mass stands 20 m east at its own size and height', [Math.min(...xs), Math.max(...ys), ms[0].height].join(','));
  ok(P.knownKeys(W()).has(P.footprintKey(ctx.origin, props[0].ring)), 'the same building is known again');
  ed.undo(); ok(SM.readMasses(W()).length === 0, 'undo takes them away'); ed.redo(); ms = SM.readMasses(W());

  console.log('== developing one');
  ed.modelChange(SM.developMass({ guid: ms[0].guid, roof: true }), { label: 'develop' });
  const walls = readWalls(W()), D = readDerived(W()), roofs = readRoofPlanes(W());
  ok(walls.length === 16 && D.floors.length === 4, '12 m: four storeys of four walls and a floor each (' + walls.length + ' walls, ' + D.floors.length + ' floors)');
  ok(roofs.length === 1 && roofs[0].pitch === 0 && near(roofs[0].base, 3000, 1), 'a flat roof on top of the last storey', JSON.stringify(roofs.map((r) => [r.pitch, r.base])));
  const top = ML.readLevels(W()).find((l) => l.guid === roofs[0]?.level);
  ok(top && near(top.elevation + roofs[0].base, 12000, 1) && roofs[0].storey === top.id, 'the roof is 12 m up and held by that building\'s top level', top && top.elevation);
  ok(SM.readMasses(W()).length === 2 && ML.readLevels(W()).length === 6, 'the developed mass is gone; its four levels are the new building\'s');
  ok(P.knownKeys(W()).has(P.footprintKey(ctx.origin, props[0].ring)), 'the developed building is still known');
  const saved = new TextDecoder().decode(ed.save());
  ok(/IFCSITE\([^;]*\(48,0,0,360000\),\(9,0,0,720000\)/.test(saved.replace(/\s/g, '')) && /test credit/.test(saved), 'the saved file carries the place and the data credit');
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
