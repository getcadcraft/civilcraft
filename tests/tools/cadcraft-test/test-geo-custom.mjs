#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-geo-custom.mjs — a drawing's coordinate system with no EPSG number (MW.785): kept as its WKT text in the drawing, in DXF and
 * DWG (GEODATA), taken from the Map layers host, and refused when it cannot be used.
 *
 *   node tools/cadcraft-test/test-geo-custom.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const imports = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8')).imports || {};
registerHooks({ resolve(spec, ctx, next) { return spec === 'proj4' && imports[spec] ? { url: pathToFileURL(path.join(ROOT, 'public_html', imports[spec])).href, shortCircuit: true } : next(spec, ctx); } });

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const Gd = await load('geodwg.js');
const C = await load('crs.js');
C.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
const proj4 = (await import('proj4')).default;
const { Doc } = await load('doc.js');
const { readDxf, writeDxf } = await load('dxf.js');
const { writeDxf2000 } = await load('dxf2000.js');
const { importDwg } = await load('dwg-import.js');
const { saveDwg } = await load('dwg-save.js');
const { readDwg } = await load('dwg/read.js');
const { writeDwg } = await load('dwg/write.js');

// a local transverse Mercator, pretty-printed as a .prj editor would, with the usual inner authorities and none of its own
const WKT = `PROJCS["Local site grid (ground)",
    GEOGCS["WGS 84", DATUM["WGS_1984", SPHEROID["WGS 84",6378137,298.257223563, AUTHORITY["EPSG","7030"]], AUTHORITY["EPSG","6326"]],
        PRIMEM["Greenwich",0], UNIT["degree",0.0174532925199433], AUTHORITY["EPSG","4326"]],
    PROJECTION["Transverse_Mercator"],
    PARAMETER["latitude_of_origin",30], PARAMETER["central_meridian",-97.5], PARAMETER["scale_factor",1.00005],
    PARAMETER["false_easting",10000], PARAMETER["false_northing",20000],
    UNIT["metre",1, AUTHORITY["EPSG","9001"]]]`;
const PROJ = '+proj=tmerc +lat_0=30 +lon_0=-97.5 +k=1.00005 +x_0=10000 +y_0=20000 +datum=WGS84 +units=m +no_defs';   // the same system, written apart from the WKT
const DEF = Gd.wktDef(WKT);
ok(DEF && !/\n/.test(DEF) && DEF.includes('"Local site grid (ground)"'), 'wktDef: one line, names untouched', DEF);
for (const [bad, why] of [['banana', 'words'], ['PROJCS["x",', 'not closed'], ['PROJCS["x"]] junk', 'text after the end'], ['GEOGCS["g"]', 'degrees'], ['PROJCS["' + 'x'.repeat(21000) + '"]', 'too long']]) ok(Gd.wktDef(bad) === '', 'wktDef refuses ' + why);
ok(Gd.epsgOf(DEF) === null, 'no EPSG number: the inner authorities are not the system\'s', String(Gd.epsgOf(DEF)));
ok(Gd.epsgOf(DEF.slice(0, -1) + ',AUTHORITY["EPSG","32614"]]') === 32614, 'its own authority is read');
ok(Gd.defTrip(DEF, C.transformer, ...Gd.defOrigin(DEF)) && Gd.defOrigin(DEF).join() === '10000,20000', 'the definition converts its origin there and back');
ok(!Gd.defTrip('PROJCS["x",PROJECTION["No_such_projection"]]', C.transformer, 0, 0), 'maths that does not work is refused');

const place = { x: 100, y: 200, e: 10500, n: 20750, rot: 0 };
const geo = { crs: { def: DEF, name: 'Local site grid (ground)', unit: 'm', place }, layers: [{ id: 'm1', name: 'Tiles', kind: 'xyz', url: 'https://tile.example.org/{z}/{x}/{y}.png', crsProj4: DEF, opacity: 1, visible: true }] };
const want = Gd.cleanGeo(geo);
ok(want?.crs?.def === DEF && !('code' in want.crs) && want.layers[0].crsProj4 === DEF, 'cleanGeo keeps the definition');
ok(Gd.cleanGeo({ crs: { def: 'nonsense', place } }) === null && Gd.cleanGeo({ crs: { code: '32614', place } }) === null, 'cleanGeo refuses junk');
const coded = Gd.cleanGeo({ crs: { code: 32614, def: DEF, name: 'a', unit: 'm', place } });
ok(coded.crs.code === 32614 && !('def' in coded.crs) && /EPSG:32614/.test(Gd.geodataFields(coded, 'meters').csDef), 'a coded system is as before');

const d = new Doc(); d.change('t', () => { d.add({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 50 }); d.setMeta({ units: 'meters', geo }); });
const files = [['DXF R12', () => readDxf(writeDxf(d).text)], ['DXF 2000', () => readDxf(writeDxf2000(d).text)],
  ...['2000', '2004', '2007', '2010', '2013', '2018'].map((v) => ['DWG ' + v, () => importDwg(readDwg(saveDwg(d, { version: v }).bytes), { versionTag: 'x' })])];
for (const [label, read] of files) {
  const b = new Doc(); b.load(read());
  ok(JSON.stringify(b.meta.geo) === JSON.stringify(want), label + ': the same definition and place', JSON.stringify(b.meta.geo)?.slice(0, 300));
}
for (const v of ['2013', '2018']) ok(readDwg(saveDwg(d, { version: v }).bytes).objects.find((o) => o.type === 'GEODATA')?.csDef === DEF, 'DWG ' + v + ' GEODATA carries the definition text');

// another program's GEODATA holding the WKT itself (no copy of ours in the file)
{
  const model = { header: { INSUNITS: 6 }, tables: { blockRecords: [{ handle: 'A1', name: '*Model_Space', extDict: 'A2' }] },
    blocks: [{ name: '*Model_Space', record: 'A1', entities: [{ type: 'LINE', layer: '0', start: { x: 0, y: 0, z: 0 }, end: { x: 9, y: 9, z: 0 } }] }],
    objects: [{ handle: 'A2', type: 'DICTIONARY', owner: 'A1', reactors: ['A1'], entries: { ACAD_GEOGRAPHICDATA: 'A3' }, hardOwner: 1, cloning: 1 },
      { handle: 'A3', type: 'GEODATA', owner: 'A2', reactors: ['A2'], host: 'A1', coordType: 2, designPoint: { x: 1, y: 2, z: 0 }, referencePoint: { x: 10000, y: 20000, z: 0 }, north: { x: 0, y: 1 }, up: { x: 0, y: 0, z: 1 },
        unitScaleH: 1, unitScaleV: 1, unitsH: 6, unitsV: 6, scaleMethod: 1, userScale: 1, projRadius: 6378137, csDef: DEF, geoRss: '', obsFrom: '', obsTo: '', obsCoverage: '', meshPoints: [], meshFaces: [] }] };
  const b = new Doc(); b.load(importDwg(readDwg(writeDwg(model, { version: '2018' }).bytes), { versionTag: 'x' }));
  ok(b.meta.geo?.crs?.def === DEF && b.meta.geo.crs.name === 'Local site grid (ground)' && b.meta.geo.crs.place.e === 10000, 'another program\'s WKT definition is used', JSON.stringify(b.meta.geo?.crs)?.slice(0, 200));
}

// a linear unit other than the metre is read from the projection's own unit, not the degree
for (const [name, k, unit] of [['metre', 1, 'm'], ['foot', 0.3048, 'ft'], ['US survey foot', 0.3048006096012192, 'ftUS']]) {
  const r = C.crsFromPrj(WKT.replace('UNIT["metre",1,', 'UNIT["' + name + '",' + k + ','));
  ok(r.crs?.unit === unit, 'unit of an OGC text with authorities: ' + unit, r.crs?.unit);
}
let chains = null; try { C.crsFromPrj(WKT.replace('UNIT["metre",1,', 'UNIT["chain",20.1168,')); } catch (e) { chains = e.message; }
ok(chains, 'a unit the app does not handle is still refused');

// the Map layers host (maps-cad.js): the command line's path, the reference point's longitude / latitude, refusals
{
  const node = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} } }, { get: (o, k) => (k in o ? o[k] : k === 'getContext' ? () => node() : typeof k === 'string' ? () => node() : undefined) });
  globalThis.document = node();
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const { installMaps } = await load('maps-cad.js');
  const doc = new Doc(); doc.change('t', () => doc.setMeta({ units: 'meters' }));
  const said = [];
  const maps = installMaps({ root: null, attrib: null, view: { invalidate() {}, fit() {} }, doc, say: (s) => said.push(s), busy() {}, ask() {}, refocus() {} });
  const ml = await maps.ensure();
  const r = ml.setSystemText(WKT);
  ok(r.ok && /no EPSG number/.test(r.message) && doc.meta.geo?.crs?.def === DEF && maps.crs()?.code === null, 'pasted WKT is taken and named', r.message);
  const before = JSON.stringify(doc.meta.geo);
  for (const bad of ['banana', 'PROJCS["x",', 'PROJCS["x",PROJECTION["No_such_projection"]]']) {
    const n = ml.setSystemText(bad);
    ok(!n.ok && JSON.stringify(doc.meta.geo) === before, 'refused, the old location stays: ' + bad, n.message);
  }
  doc.change('t', () => doc.setMeta({ geo: Gd.cleanGeo({ crs: { def: DEF, name: 'L', unit: 'm', place } }) }));
  const got = C.frame(maps.crs()).toLonLat(100, 200), exp = proj4(PROJ, 'WGS84', [10500, 20750]);
  ok(Math.hypot(got[0] - exp[0], got[1] - exp[1]) < 1e-9, 'the drawing\'s reference point lands where the same system written as a proj4 line puts it', got + ' / ' + exp);
  ok(said.length === 0, 'nothing else said', said.join(' | '));
}
console.log(`test-geo-custom: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
