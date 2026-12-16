#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plot-geo.mjs (MW.793): the drawing's location in a plotted PDF (dev/plot-geo.js), read back (dev/pdf-geo-read.js).
 *   node tools/cadcraft-test/test-plot-geo.mjs      Node only, a few seconds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) pass++; else { fail++; console.log('FAIL', name, extra ?? ''); } };

const { Doc } = await load('doc.js'), Pl = await load('plot.js'), C = await load('crs.js'), G = await load('plot-geo.js'), R = await load('pdf-geo-read.js');
const geom = await load('geom.js');
C.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [0])); } };   // the file's creation date: fixed, for byte comparison

const utm = (rot) => ({ ...C.crsFromEntry(C.byCode(32633)), local: { scale: 1, rotation: rot, from: [0, 0], to: [500000, 6651000] } });
const osgb = { ...C.crsFromEntry(C.byCode(27700)), local: { scale: 1, rotation: 0, from: [0, 0], to: [530000, 180000] } };   // a datum of its own
const WKT = 'PROJCS["Site grid (local)",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",14.5],PARAMETER["scale_factor",1],PARAMETER["false_easting",100000],PARAMETER["false_northing",0],UNIT["metre",1]]';
const own = { code: null, name: 'Site grid', proj4: WKT, unit: 'm', local: { scale: 1, rotation: 0, from: [0, 0], to: [100000, 6651000] } };

const doc = new Doc();
doc.change('t', () => {
  doc.setMeta({ units: 'meters', name: 'Site' });
  doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0 });
  doc.add({ type: 'line', layer: '0', x1: 100, y1: 0, x2: 100, y2: 50 });
});
const area = { minX: 0, minY: 0, maxX: 100, maxY: 50 };
const sheetOf = () => Pl.modelSheet(doc, { area, paper: 'iso-a4', n: 1000 });
const pdfOf = async (geo) => { const s = sheetOf(); return (await Pl.toPdf(Pl.displayList(doc, s, {}), { title: 'Site', font: false, ...(geo === undefined ? {} : { geo }) })).bytes; };
const str = (b) => Buffer.from(b).toString('latin1');

// ---- box off, or no location: the file as before
const plain = await pdfOf(), off = await pdfOf(null);
ok(Buffer.compare(Buffer.from(plain), Buffer.from(off)) === 0, 'box off: byte-identical');
ok(!/\/VP|\/GPTS/.test(str(plain)) && str(plain).startsWith('%PDF-1.4'), 'box off: no location block, PDF 1.4');
ok(R.readPdfLocation(plain) === null, 'nothing read from a plain plot');

for (const [name, crs, rot] of [['north up', utm(0), 0], ['turned 30°', utm(30), 30], ['own datum', osgb, 0], ['unnumbered (WKT)', own, 0]]) {
  const block = G.sheetViewport(sheetOf(), crs);
  ok(!!block, name + ': a block is made');
  const bytes = await pdfOf(block), s = str(bytes);
  ok(s.startsWith('%PDF-1.7') && s.includes('/VP [<< /Type /Viewport') && s.includes('/Subtype /GEO'), name + ': written on the page');
  // the xref still points at each object
  const xref = s.slice(+/startxref\n(\d+)/.exec(s)[1]);
  ok([...xref.matchAll(/(\d{10}) 00000 n /g)].every((m, i) => s.startsWith((i + 1) + ' 0 obj', +m[1])), name + ': xref offsets');
  const loc = R.readPdfLocation(bytes, 1);
  ok(loc && !loc.unreadable && loc.points.length === 4, name + ': read back', JSON.stringify(loc));
  ok(crs.code ? loc.epsg === crs.code && !loc.wkt : loc.wkt === WKT, name + ': the system (number or WKT)');
  // LL, UL, UR, LR of the plotted area: 100 m × 50 m at 1:1000 = 100 × 50 mm, in drawing units
  const k = 1;
  const want = [[0, 0], [0, 50], [100, 50], [100, 0]];
  const f = C.frame(crs);
  // latitude first; on the system's own datum (for WGS 84 the same numbers as toLonLat)
  if (crs !== osgb) loc.points.forEach((p, i) => {
    const [lon, lat] = f.toLonLat(...want[i]);
    ok(Math.abs(p.lat - lat) < 2e-10 && Math.abs(p.lon - lon) < 2e-10 && p.lat > 55 && p.lon < 20, name + ': corner ' + i + ' is toLonLat', JSON.stringify([p, lon, lat]));
  });
  else {
    const [lon, lat] = f.toLonLat(0, 0), p = loc.points[0];
    const metres = Math.hypot((p.lat - lat) * 111320, (p.lon - lon) * 111320 * Math.cos(lat * Math.PI / 180));
    ok(metres > 50 && metres < 200, 'OSGB36 latitude / longitude are on its own datum, not WGS 84', metres);
  }
  const d = Math.hypot(loc.points[2].px - loc.points[0].px, loc.points[2].py - loc.points[0].py);
  ok(Math.abs(d - Math.hypot(100, 50) * 72 / 25.4) < 1e-4, name + ': corners on the page', d);
  // placing it in a drawing with the same system: a page point lands on the drawing point it was plotted from
  const place = G.placeFromLocation(loc, crs);
  ok(!!place && place.off < 0.01 / k, name + ': placed', JSON.stringify(place));
  const m = geom.insertMatrix({ x: place.x, y: place.y, sx: place.scale, sy: place.scale, rot: place.rot }, { base: { x: 0, y: 0 } });
  const sheet = sheetOf(), [sc, , , , tx, ty] = sheet.views[0].m;
  for (const [x, y] of [[0, 0], [100, 0], [100, 50], [37, 21]]) {
    const q = geom.mApply(m, { x: (tx + sc * x) * 72 / 25.4, y: (ty + sc * y) * 72 / 25.4 });
    ok(Math.hypot(q.x - x, q.y - y) * k < 0.002, name + ': ' + x + ',' + y + ' lands where it was plotted', JSON.stringify(q));
  }
  ok(Math.abs(place.rot) < 2e-7, name + ': same system, same turn → not turned', place.rot);
}
// ---- a second drawing whose grid is turned differently: the underlay turns with it
{
  const loc = R.readPdfLocation(await pdfOf(G.sheetViewport(sheetOf(), utm(0))));
  const place = G.placeFromLocation(loc, utm(30));
  ok(place && Math.abs(place.rot * 180 / Math.PI + 30) < 2e-5, 'placed into a drawing turned 30°', JSON.stringify(place));
}
// ---- a drawing in another system (the next UTM zone): the underlay still lies on the same ground
{
  const loc = R.readPdfLocation(await pdfOf(G.sheetViewport(sheetOf(), utm(0))));
  const other = { ...C.crsFromEntry(C.byCode(32634)), local: null };
  const place = G.placeFromLocation(loc, other);
  const p = loc.points[0], [x, y] = C.frame(other).fromLonLat(p.lon, p.lat);
  const c = Math.cos(place.rot) * place.scale, sn = Math.sin(place.rot) * place.scale;
  ok(Math.hypot(place.x + c * p.px - sn * p.py - x, place.y + sn * p.px + c * p.py - y) < 0.02 && place.off < 0.02, 'placed into another zone', JSON.stringify(place));
}
// ---- what is not offered or not read
ok(G.sheetViewport(sheetOf(), null) === null, 'no system: no block');
ok(G.geoViewport({ page: [[0, 0], [0, 10], [10, 10], [10, 0]], draw: [[0, 0], [0, 1e12], [1e12, 1e12], [1e12, 0]], crs: utm(0) }) === null, 'outside the projection: no block');
const good = str(await pdfOf(G.sheetViewport(sheetOf(), utm(0))));
const read = (s) => R.readPdfLocation(Buffer.from(s, 'latin1'), 1);
ok(read(good.replace('/EPSG 32633', '/EPSX 32633'))?.unreadable === true, 'no EPSG and no WKT: said to be unreadable');
ok(read(good.replace('/GPTS [', '/GPTS [99 '))?.unreadable === true, 'an odd list: unreadable');
ok(read(good.replace('/Root 1 0 R', '/Root 9 0 R'))?.unreadable === true, 'no page tree: unreadable');
ok(read('%PDF-1.7\n1 0 obj\n<< /Subtype /GEO ' + '['.repeat(100000))?.unreadable === true, 'nonsense does not throw');
ok(G.placeFromLocation({ epsg: 999999, points: [{ px: 0, py: 0, lat: 60, lon: 15 }, { px: 9, py: 9, lat: 60.001, lon: 15.001 }] }, utm(0)) === null, 'an unknown number: not placed');
ok(R.readPdfLocation(Buffer.from(good, 'latin1'), 2) && R.readPdfLocation(Buffer.from(good, 'latin1'), 2).unreadable === true, 'a page the file does not have');

console.log(`test-plot-geo: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
