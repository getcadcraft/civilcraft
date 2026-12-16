#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-cv-1213b.mjs — lane cv of the 2026-12-13 afternoon pass (FX.1211 the units wall of Coordinate system, FX.1212 a KML
 * or KMZ in a UTM project), DOM-free, in Node: crs-units.js, the UTM proposal and the import with units, drawing points and lines in ONE
 * undo step (gis-read.js, gis-drawing.js, project.js editGisPoints), save and reopen, the latitude/longitude round trip through KML, and
 * the measured distance against the geodesic one.
 *
 *   node bin/test-civilcraft-cv-1213b.mjs [--build dev] [--verbose]
 *
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const TOOLS = path.join(REPO, 'tools/civilcraft-test');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const CRS = await mod('crs.js');
CRS.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
CRS.setWktCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-wkt.json'), 'utf8')));
const KML = await mod('kml.js');
const GR = await mod('gis-read.js');
const GX = await mod('gis-export.js');
const GL = await mod('gis-layers.js');
const PJ = await mod('project.js');
const PTS = await mod('points.js');
const CU = await mod('crs-units.js');
const LAY = await mod('gis-layers.js');
const FX = path.join(TOOLS, 'fixtures/kml');
const kmlBytes = (n) => new Uint8Array(fs.readFileSync(path.join(FX, n)));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const out = {};   // measured numbers, printed at the end

/** Geodesic distance on WGS 84 (Vincenty inverse), metres. */
function vincenty(lon1, lat1, lon2, lat2) {
  const a = 6378137, f = 1 / 298.257223563, b = (1 - f) * a, r = Math.PI / 180;
  const U1 = Math.atan((1 - f) * Math.tan(lat1 * r)), U2 = Math.atan((1 - f) * Math.tan(lat2 * r)), L = (lon2 - lon1) * r;
  let lam = L, sinS, cosS, sig, cosA2, cos2sm;
  for (let i = 0; i < 100; i++) {
    const sl = Math.sin(lam), cl = Math.cos(lam);
    sinS = Math.hypot(Math.cos(U2) * sl, Math.cos(U1) * Math.sin(U2) - Math.sin(U1) * Math.cos(U2) * cl);
    cosS = Math.sin(U1) * Math.sin(U2) + Math.cos(U1) * Math.cos(U2) * cl;
    sig = Math.atan2(sinS, cosS);
    const sa = Math.cos(U1) * Math.cos(U2) * sl / sinS; cosA2 = 1 - sa * sa;
    cos2sm = cosA2 ? cosS - 2 * Math.sin(U1) * Math.sin(U2) / cosA2 : 0;
    const C = f / 16 * cosA2 * (4 + f * (4 - 3 * cosA2));
    const lam2 = L + (1 - C) * f * sa * (sig + C * sinS * (cos2sm + C * cosS * (-1 + 2 * cos2sm * cos2sm)));
    if (Math.abs(lam2 - lam) < 1e-13) { lam = lam2; break; }
    lam = lam2;
  }
  const u2 = cosA2 * (a * a - b * b) / (b * b), A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const ds = B * sinS * (cos2sm + B / 4 * (cosS * (-1 + 2 * cos2sm * cos2sm) - B / 6 * cos2sm * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2sm * cos2sm)));
  return b * A * (sig - ds);
}

section('FX.1211: the units wall (crs-units.js)');
{
  const utm = CRS.crsFromEntry(CRS.byCode(32651)), tx = CRS.crsFromEntry(CRS.byCode(2277));
  ok(CU.unitFlip(utm, 'ft') === 'm', 'a meters system in a feet project: the offer is "change to meters"');
  ok(CU.unitFlip(utm, 'm') === null, 'a meters system in a meters project: nothing to offer');
  ok(CU.unitFlip(tx, 'm') === 'ft', 'a feet system (ftUS) in a meters project: the mirror offer');
  ok(CU.unitFlip(tx, 'ft') === null, 'a feet system in a feet project: nothing');
  ok(CU.unitFlip(CRS.crsFromEntry(CRS.byCode(4326)), 'ft') === null, 'a latitude-longitude system is never offered');
  ok(/left panel, Site, Units/.test(CRS.crsProblem(utm, 'ft')) && /left panel, Site, Units/.test(CRS.crsProblem(tx, 'm')), 'the refusal names the place: ' + CRS.crsProblem(utm, 'ft'));
  const p = new PJ.Project();
  ok(CU.projectIsEmpty(p), 'a new project is empty');
  p.setPoints(PTS.parsePoints('1,100,200,5,A\n2,110,210,6,B\n').points, 'x');
  ok(!CU.projectIsEmpty(p), 'a project with points is not');
  const p2 = new PJ.Project();
  p2.change('a', (s) => { s.alignments.push({ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 0 }, { x: 10, y: 0 }], pvis: [] }); });
  ok(!CU.projectIsEmpty(p2), 'a project with an alignment is not');
  const p3 = new PJ.Project();
  p3.change('u', (s) => { s.units = 'm'; });
  ok(CU.projectIsEmpty(p3), 'changing only the units of an empty project leaves it empty');
}

section('FX.1212: the UTM zone of the data (gis-read.js)');
{
  const u1 = GR.utmFor(121.0, 14.6), u2 = GR.utmFor(151.2, -33.87), u3 = GR.utmFor(-97.74, 30.27);
  ok(u1.zone === 51 && !u1.south && u1.code === 32651, 'lon 121, lat 14.6 → zone 51N, EPSG:32651');
  ok(u2.zone === 56 && u2.south && u2.code === 32756, 'lon 151.2, lat -33.87 → zone 56S, EPSG:32756');
  ok(u3.zone === 14 && u3.code === 32614, 'Austin → zone 14N');
  ok(GR.utmFor(0, 85) === null && GR.utmFor(NaN, 1) === null, 'poles and nonsense → no proposal');
  const read = async (n, d = kmlBytes(n)) => GR.readGisFiles([{ name: n, data: d }]);
  const r1 = await read('osp-zone51n.kml');
  ok(r1.sources[0].layers.length >= 4, 'the map-program KML reads: ' + r1.sources[0].layers.map((l) => l.name + '/' + l.geom + '/' + l.features.length).join(', '));
  const pe = new PJ.Project();
  const plan = GR.planImport(pe.state, r1.sources, { empty: true });
  ok(plan.case === 'offer' && plan.proposed && plan.offer.name === 'WGS 84 / UTM zone 51N' && plan.flip === 'm' && !plan.spans, 'empty feet project: proposes ' + plan.offer?.name + ' and meters');
  const planFull = GR.planImport(pe.state, r1.sources, { empty: false });
  ok(planFull.case === 'pick' && /latitude/i.test(planFull.why), 'a feet project WITH data is not relabeled: the old "pick" (' + planFull.case + ')');
  pe.change('u', (s) => { s.units = 'm'; });
  const planM = GR.planImport(pe.state, r1.sources, { empty: false });
  ok(planM.case === 'offer' && planM.proposed && planM.flip === null, 'a meters project with data: the zone is proposed, no unit change');
  const r2 = await read('south-zone56s.kml');
  const p2 = GR.planImport(new PJ.Project().state, r2.sources, { empty: true });
  ok(p2.offer.name === 'WGS 84 / UTM zone 56S' && !p2.spans, 'southern file → ' + p2.offer.name);
  const r3 = await read('spans-zones51-52.kml');
  const p3 = GR.planImport(new PJ.Project().state, r3.sources, { empty: true });
  ok(p3.spans && p3.spans[0] === 51 && p3.spans[1] === 52 && p3.offer.name === 'WGS 84 / UTM zone 52N', 'a file across the 126° line: ' + p3.offer.name + ', spans ' + p3.spans);
  const rz = await GR.readGisFiles([{ name: 'osp-zone51n.kmz', data: kmlBytes('osp-zone51n.kmz') }]);
  ok(rz.sources[0].format === 'KML' && GR.planImport(new PJ.Project().state, rz.sources, { empty: true }).offer.code === 32651, 'the KMZ of it: same proposal');
}

section('the import: units + system + layers + drawing in ONE undo step, save and reopen');
const ORIG = {};
{
  const r = await GR.readGisFiles([{ name: 'osp-zone51n.kml', data: kmlBytes('osp-zone51n.kml') }]);
  const p = new PJ.Project();
  const plan = GR.planImport(p.state, r.sources, { empty: true });
  const before = p.undoStack.length;
  const res = GR.importInto(p, r.sources, { crs: plan.offer, setCrs: true, units: plan.flip, drawing: true });
  ok(p.undoStack.length === before + 1, 'one undo step for everything (' + (p.undoStack.length - before) + ')');
  ok(p.state.units === 'm' && p.state.crs?.code === 32651, 'the project is in meters with ' + p.state.crs?.name);
  ok(res.drawn.points === 3 && res.drawn.lines === 7, `drawing points ${res.drawn.points} (3 expected: Cabinet A, Cabinet B, Pole 7), lines ${res.drawn.lines} (7: Feeder 1, Lateral 2, 2 spans, drive test, service area outline and its hole)`);
  const feats = p.state.features;
  ok(feats.every((f) => f.shape === 'polyline' && f.construction === true) && feats.some((f) => f.name === 'Feeder 1' && f.pts.length === 3 && !f.closed) && feats.some((f) => f.name === 'Service area' && f.closed), 'lines are drawn polylines with the placemark names; the polygon outline is closed');
  ok([...p.points].some((q) => q.d === 'Cabinet A') && [...p.points].some((q) => q.d === 'Pole 7'), 'points carry the placemark names as description');
  ok(LAY.gisOf(p).layers.length >= 4, 'the GIS layers (folders) are kept: ' + LAY.gisOf(p).layers.map((l) => l.name).join(' | '));
  const fr = CRS.frame(p.state.crs);
  const A = [...p.points].find((q) => q.d === 'Cabinet A'), B = [...p.points].find((q) => q.d === 'Cabinet B');
  const [lonA, latA] = fr.toLonLat(A.x, A.y);
  near(lonA, 121.0, 1e-7, 'Cabinet A longitude back from the drawing point'); near(latA, 14.6, 1e-7, 'Cabinet A latitude');
  // save and reopen
  const obj = JSON.parse(JSON.stringify(p.toJSON()));
  const { project: q } = PJ.Project.fromJSON(obj);
  ok(q.state.units === 'm' && q.state.crs?.code === 32651 && q.points.length === 3 && q.state.features.length === 7, 'save and reopen: units, system, 3 points, 7 lines kept');
  // undo / redo
  p.undo();
  ok(p.state.units === 'ft' && p.state.crs === null && p.points.length === 0 && p.state.features.length === 0 && LAY.gisOf(p).layers.length === 0, 'Undo puts everything back (feet, no system, nothing drawn)');
  p.redo();
  ok(p.state.units === 'm' && p.points.length === 3 && p.state.features.length === 7 && p.state.crs?.code === 32651, 'Redo brings it all again');
  ORIG.p = p;
}

section('latitude/longitude kept: the round trip through KML (to 1e-7 degrees) and the measured distance');
{
  const p = ORIG.p;
  const fr = CRS.frame(p.state.crs);
  const src = KML.readKml(fs.readFileSync(path.join(FX, 'osp-zone51n.kml'), 'utf8'), 'osp');
  const kin = []; for (const l of src.layers) for (const f of l.features) { const g = f.g; if (g.t === 'pt') kin.push(g.c); else for (const r of (g.t === 'ln' ? g.c : g.c.flat())) for (const c of r) kin.push(c); }
  // the exported KML: survey points + drawn lines + closed shapes, read back
  const kinds = GX.exportKinds(p).filter((k) => k.count > 0).map((k) => k.key);
  ok(['points', 'drawing', 'drawing-closed'].every((k) => kinds.includes(k)), 'GIS › Export offers survey points, drawn lines and drawn closed shapes: ' + kinds.join(', '));
  const ex = await GX.exportProject(p, ['points', 'drawing', 'drawing-closed'], 'kml', { stem: 'osp' });
  const back = KML.readKml(new TextDecoder().decode(ex.bytes), 'osp-out');
  const kout = []; for (const l of back.layers) for (const f of l.features) { const g = f.g; if (g.t === 'pt') kout.push(g.c); else for (const r of (g.t === 'ln' ? g.c : g.c.flat())) for (const c of r) kout.push(c); }
  // every coordinate of the original must be in the output (the out file has the closed ring and the start twice)
  let worst = 0, missing = 0;
  for (const a of kin) { let best = Infinity; for (const b of kout) best = Math.min(best, Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))); if (!Number.isFinite(best) || best > 1e-6) missing++; worst = Math.max(worst, best); }
  ok(missing === 0 && worst < 1e-7, `every original coordinate comes back from the exported KML: ${kin.length} positions, worst difference ${worst.toExponential(2)} degrees (limit 1e-7), ${missing} missing`);
  out.roundtrip_deg = worst; out.roundtrip_positions = kin.length;
  // the pair about 1 km apart
  const A = [...p.points].find((q) => q.d === 'Cabinet A'), B = [...p.points].find((q) => q.d === 'Cabinet B');
  const grid = Math.hypot(B.x - A.x, B.y - A.y);
  const geo = vincenty(121.0, 14.6, 121.009, 14.6);
  const ratio = grid / geo;
  ok(Math.abs(ratio - 1) < 0.0005, `Cabinet A to B: ${grid.toFixed(3)} m on the grid, ${geo.toFixed(3)} m geodesic, ratio ${ratio.toFixed(6)} (the grid scale factor at 121° is ~0.99961 to 1.0004; within 0.05%)`);
  out.grid_m = grid; out.geodesic_m = geo; out.ratio = ratio;
  // the length of the Feeder 1 polyline (3 vertices) in project units = meters
  const fl = p.state.features.find((f) => f.name === 'Feeder 1');
  let len = 0; for (let i = 1; i < fl.pts.length; i++) len += Math.hypot(fl.pts[i].x - fl.pts[i - 1].x, fl.pts[i].y - fl.pts[i - 1].y);
  let geoLen = 0; const ll = fl.pts.map((q) => fr.toLonLat(q.x, q.y)); for (let i = 1; i < ll.length; i++) geoLen += vincenty(ll[i - 1][0], ll[i - 1][1], ll[i][0], ll[i][1]);
  ok(Math.abs(len / geoLen - 1) < 0.0005, `Feeder 1: ${len.toFixed(2)} m in the project (meters), ${geoLen.toFixed(2)} m geodesic`);
  out.feeder_m = len; out.feeder_geodesic_m = geoLen;
}

section('the other lines of the import: a feet system in a meters project, a metric file in an empty project, the mirror');
{
  const r = await GR.readGisFiles([{ name: 'osp-zone51n.kml', data: kmlBytes('osp-zone51n.kml') }]);
  // a meters project with a system already: the KML goes through it, no proposal
  const p = new PJ.Project();
  p.change('u', (s) => { s.units = 'm'; s.crs = CRS.crsFromEntry(CRS.byCode(32651)); });
  const plan = GR.planImport(p.state, r.sources, { empty: true });
  ok(plan.case === 'project', 'a project that has a system keeps it (no proposal)');
  const res = GR.importInto(p, r.sources, { drawing: false });
  ok(res.drawn === null && p.points.length === 0 && p.state.features.length === 0, 'without the drawing option only the GIS layers come in');
  // a projected file in the other unit family, offered with the units (empty project only)
  const src = [{ file: 'plant.shp', format: 'Shapefile', layers: r.sources[0].layers, src: { kind: 'crs', crs: CRS.crsFromEntry(CRS.byCode(32651)), name: 'UTM 51N', geographic: false }, notes: [] }];
  const pe = GR.planImport(new PJ.Project().state, src, { empty: true }), pn = GR.planImport(new PJ.Project().state, src, { empty: false });
  ok(pe.case === 'offer' && pe.flip === 'm' && !pe.proposed, 'a meters .prj in an empty feet project: offered with the units change');
  ok(pn.case === 'pick', 'with data in the project: the old "pick" (the units are not touched)');
}

console.log('\nmeasured: ' + JSON.stringify(out));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
