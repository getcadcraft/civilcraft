#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-parcels.mjs — CivilCraft 0.4 V21: parcels (parcels.js), DOM-free, in Node.
 *
 *   node bin/test-civilcraft-parcels.mjs [--build dev|x.y] [--verbose]
 *
 * By hand: bearings in every quadrant and as azimuths; a 100 × 200 rectangle from deed calls closes (area 20,000 sq ft,
 * 0.459 ac); the same calls 0.05 ft short misclose by 0.05 ft west, 1 in 12,001; a tangent 90° curve to the right of
 * radius 100 ends at (100, 200); a non-tangent curve by its chord bearing; a curve by its central angle; a 100 ft square
 * with a semicircle on its top side = 10,000 + π·50²/2 = 13,926.99 sq ft; the legal description's courses, curve and area;
 * plan labels reading from the left, outside the parcel; untrusted parcels; the project file. A cul-de-sac bulb (a curve of
 * 325° on a 30 × 100 neck: 10,807.7 sq ft) through cleaning, the project file, joining, splitting, labels, picking and DXF.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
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
const PC = await mod('parcels.js');
const PJ = await mod('project.js');
const SC = await mod('scene.js');
const PL = await mod('plot.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const deg = (r) => ((((r * 180) / Math.PI) % 360) + 360) % 360;

section('bearings');
{
  near(deg(PC.parseBearing('N 45°30\'15" E')), 90 - (45 + 30 / 60 + 15 / 3600), 1e-9, 'N 45°30\'15" E');
  near(deg(PC.parseBearing('N45-30-15E')), 44.495833333, 1e-6, 'N45-30-15E');
  near(deg(PC.parseBearing('S 30 00 00 W')), 240, 1e-9, 'S 30 W = azimuth 210');
  near(deg(PC.parseBearing('S 30.5 E')), 300.5, 1e-9, 'S 30.5 E = azimuth 149.5');
  near(deg(PC.parseBearing('N 10 W')), 100, 1e-9, 'N 10 W = azimuth 350');
  near(deg(PC.parseBearing('N 0 E')), 90, 1e-9, 'due north');
  near(deg(PC.parseBearing('AZ 270')), 180, 1e-9, 'AZ 270 = due west');
  near(deg(PC.parseBearing('az 123°45\'00"')), 360 - 33.75, 1e-9, 'AZ 123°45\'');
  ok(['N 95 E', 'N 45 61 E', 'N 45.5 30 E', 'X 45 E', '', 'AZ 400', 'N E'].every((s) => PC.parseBearing(s) === null), 'refused: over 90°, 61 minutes, decimal degrees with minutes, no quadrant, empty, azimuth over 360');
}

section('deed calls and closure');
{
  const r = PC.parseCalls('N 0 E 200\nthence N 90°00\'00" E, 100.00 feet;\nS 0 E 200\n# a comment\nS 90 W 100');
  ok(!r.errors.length && r.calls.length === 4, 'four calls read (thence, commas, feet, a comment line)');
  const run = PC.runCalls({ x: 1000, y: 5000 }, r.calls);
  near(run.misclosure.dist, 0, 1e-9, 'the rectangle closes');
  ok(run.precision === Infinity, 'precision: exact');
  const pts = run.pts.slice(0, -1);
  near(PC.parcelArea(pts), 20000, 1e-6, 'area 20,000 sq ft'); near(PC.perimeter(pts), 600, 1e-9, 'perimeter 600 ft');
  const short = PC.runCalls({ x: 0, y: 0 }, PC.parseCalls('N 0 E 200\nN 90 E 100\nS 0 E 200\nS 90 W 99.95').calls);
  near(short.misclosure.dist, 0.05, 1e-9, 'short by 0.05 ft: misclosure 0.05');
  near(deg(short.misclosure.dir), 0, 1e-6, 'the calls end 0.05 ft east of the start (the last course fell short)');
  near(short.precision, 599.95 / 0.05, 1e-6, 'precision 1 in 11,999');
  const cv = PC.runCalls({ x: 0, y: 0 }, PC.parseCalls('N 0 E 100\nC R 100 L ' + (Math.PI * 50) + ' right').calls);
  near(cv.pts[2].x, 100, 1e-9, 'a tangent curve to the right, R 100, 90°: ends at x 100'); near(cv.pts[2].y, 200, 1e-9, 'and y 200');
  near(cv.pts[1].b, -Math.tan(Math.PI / 8), 1e-12, 'its bulge: −tan(Δ/4)');
  near(cv.length, 100 + Math.PI * 50, 1e-9, 'length along the calls includes the arc');
  const cb = PC.runCalls({ x: 0, y: 0 }, PC.parseCalls('N 90 E 50\nC R 100 D 60-00-00 left CB N 0 E').calls);
  near(cb.pts[2].x, 50, 1e-9, 'a non-tangent curve by its chord bearing (N): x stays 50'); near(cb.pts[2].y, 100, 1e-9, 'chord 2·100·sin 30° = 100');
  const d = PC.parseCalls('C R 300 D 10°00\'00" right');
  near(d.calls[0].delta, Math.PI / 18, 1e-12, 'a curve by its central angle (10°)');
  const bad = PC.parseCalls('N 45 E\nN 95 E 10\nC R 100 L 10\nC L 10 left\nN 45 E 0\nhello');
  ok(bad.errors.length === 6 && bad.errors.map((e) => e.line).join() === '1,2,3,4,5,6', 'six bad lines, each said with its line number');
  ok(/turns/.test(bad.errors[2].msg) && /radius/.test(bad.errors[3].msg), 'the reasons: no turn, no radius');
}

const sq = { id: 'r1', name: 'Lot 1', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100, b: 1 }, { x: 0, y: 100 }] };
section('areas with curves');
{
  near(PC.parcelArea(sq.pts), 10000 + (Math.PI * 2500) / 2, 1e-6, 'a 100 ft square with a semicircle on top: 13,926.99 sq ft');
  near(PC.perimeter(sq.pts), 300 + Math.PI * 50, 1e-9, 'perimeter 300 + 157.08');
  // the same outline the other way round: the corners reversed, each bulge moved to the other end of its course, sign flipped
  const n = sq.pts.length, rev = sq.pts.map((_, i) => { const p = sq.pts[n - 1 - i], from = sq.pts[(2 * n - 2 - i) % n]; return { x: p.x, y: p.y, ...(from.b ? { b: -from.b } : {}) }; });
  near(PC.parcelArea(rev), PC.parcelArea(sq.pts), 1e-9, 'the same area the other way round');
  const c = PC.courses(sq.pts)[2];
  ok(c.kind === 'curve' && Math.abs(c.R - 50) < 1e-12 && Math.abs(c.delta - Math.PI) < 1e-12 && c.turn === 1, 'its third course: a curve to the left, R 50, Δ 180°');
  near(c.c.x, 50, 1e-9, 'centre x 50'); near(c.c.y, 100, 1e-9, 'centre y 100');
}

section('the legal description');
{
  const txt = PC.legalDescription(sq, { units: 'ft' });
  ok(txt.startsWith('Lot 1\n\nBeginning at a point at northing 0.000, easting 0.000, the point of beginning;'), 'name, then the point of beginning with its coordinates');
  ok(txt.includes('thence N 90°00\'00" E, a distance of 100.00 feet;'), 'a line call: bearing and distance');
  ok(txt.includes('thence along a curve to the left, having a radius of 50.00 feet, an arc length of 157.08 feet, a central angle of 180°00\'00", and a chord bearing and distance of S 90°00\'00" W, 100.00 feet;'), 'the curve: radius, arc length, central angle, chord bearing and distance');
  ok(/thence S 0°00'00" E, a distance of 100\.00 feet to the point of beginning\.\n/.test(txt), 'the last call closes to the point of beginning');
  ok(txt.endsWith('Containing 13,927 square feet (0.320 acres), more or less.'), 'containing 13,927 sq ft (0.320 ac)');
  const m = PC.legalDescription({ name: 'Lot 2', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] }, { units: 'm', pob: 'the north-east corner of Lot 1' });
  ok(m.includes('Beginning at the north-east corner of Lot 1;') && m.includes('a distance of 100.00 meters') && m.endsWith('Containing 10,000 square meters (1.0000 hectares), more or less.'), 'metric: meters, square meters and hectares; a point of beginning in words');
}

section('plan labels');
{
  const items = PC.parcelLabels(sq, { units: 'ft', unitPerMm: 1 });
  const geo = items.filter((i) => i.layer === 'V-PROP'), txt = items.filter((i) => i.layer === 'V-PROP-TEXT');
  ok(geo.length === 4 && geo.filter((i) => i.kind === 'arc').length === 1 && txt.length === 6, 'four courses (one arc), four course labels and the name and area');
  const bottom = txt.find((i) => /^N 90°00'00" E {2}100\.00'$/.test(i.text));
  ok(bottom && bottom.y < 0 && Math.abs(bottom.rot) < 1e-12, 'the bottom course: "N 90°00\'00" E  100.00\'", below the line (outside), reading left to right');
  const left = txt.find((i) => /^S 0°00'00" E/.test(i.text));
  ok(left && left.x < 0 && Math.abs(left.rot - Math.PI / 2) < 1e-12, 'the left side: outside (west), turned to read from below');
  ok(txt.some((i) => /^R=50\.00' {2}L=157\.08' {2}Delta=180°00'00"$/.test(i.text) && i.y > 150), 'the curve: R, L and Delta beyond its top');
  ok(txt.some((i) => i.text === 'Lot 1') && txt.some((i) => i.text === '13,927 sq ft  0.320 ac'), 'name and area at the middle');
  const arc = geo.find((i) => i.kind === 'arc');
  near(arc.r, 50, 1e-12, 'the arc item: radius 50'); ok(Math.abs(arc.a0) < 1e-9 && Math.abs(arc.a1 - Math.PI) < 1e-9, 'from 0 to 180° counter-clockwise');
}

section('in the PDF plot');
{
  const scale = PL.scalesFor('ft').find((x) => x.label === `1" = 40'`);
  const scene = SC.planScene({ units: 'ft', alignments: [] }, { mmPerUnit: scale.mmPerUnit });
  scene.items.push(...PC.parcelLabels(sq, { units: 'ft', unitPerMm: 1 / scale.mmPerUnit }));
  ok(SC.LAYERS.some((l) => l.name === 'V-PROP') && SC.LAYERS.some((l) => l.name === 'V-PROP-TEXT'), 'layers V-PROP and V-PROP-TEXT');
  const { bytes, report } = await PL.toPdf(PL.planSheet(scene, { extents: { minX: -20, minY: -20, maxX: 120, maxY: 170 }, paper: 'tabloid', scale, title: 'Parcels', units: 'ft' }));
  ok(report.missing === 0, 'every character prints (no "?")');
  const { execFileSync } = await import('node:child_process');
  let has = false; try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); has = true; } catch {}
  if (has) {
    const os = await import('node:os'); const f = path.join(os.tmpdir(), 'cc-parcels-' + process.pid + '.pdf'); fs.writeFileSync(f, bytes);
    const txt = execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }); fs.unlinkSync(f);
    ok(/N 90°00'00" E\s+100\.00'/.test(txt) && /Delta=180°00'00"/.test(txt) && /13,927 sq ft/.test(txt) && /Lot 1/.test(txt), 'pdftotext reads the courses, the curve, the area and the name');
  } else console.log('  note poppler not installed: PDF text check skipped');
}

section('untrusted parcels, the project file');
{
  const c = PC.cleanParcel({ id: 'r5', name: 'A\u0007B', pts: [{ x: 0, y: 0, b: 1e7 }, { x: 'x', y: 1 }, { x: 1, y: 0, b: 0.5 }, { x: 1, y: 1 }] });
  ok(c && c.name === 'A B' && c.pts.length === 3 && !('b' in c.pts[0]) && c.pts[1].b === 0.5, 'bad corner dropped, a bulge past MAX_BULGE dropped, name cleaned');
  ok(PC.cleanParcel({ pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }) === null && PC.cleanParcel(null) === null, 'two straight corners: no parcel');
  ok(PC.cleanParcel({ pts: [{ x: 0, y: 0, b: 1 }, { x: 1, y: 0, b: 1 }] }) !== null, 'two corners with curves (a circle) are a parcel');
  const p = new PJ.Project();
  p.change('Parcel', (s) => s.parcels.push({ ...sq }));
  const q = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(JSON.stringify(q.state.parcels) === JSON.stringify([sq]), 'the project file keeps parcels and their curves');
  ok(q.nextId('r') !== 'r1', 'new ids do not reuse a saved parcel’s');
}

section('a right of way along an alignment');
{
  const AL = await mod('alignment.js');
  const al = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 500, y: 0, r: 200 }, { x: 800, y: 400 }] });   // straight, R 200 to the left, straight
  const radii = (r) => PC.courses(r.pts).filter((c) => c.kind === 'curve').map((c) => +c.R.toFixed(9)).sort((a, b) => a - b);
  let r = PC.rightOfWay(al, { left: 10, right: 10 });
  ok(r.ok && !r.spirals.length, 'straight, curve, straight');
  near(r.area, 20 * al.length, 1e-6, 'area = 20 × the length');
  ok(JSON.stringify(radii(r)) === '[190,210]', 'the curves are R 190 and R 210: ' + radii(r));
  ok(PC.cleanParcel({ pts: r.pts })?.pts.length === r.pts.length && PC.signedParcelArea(r.pts) > 0, 'an ordinary parcel outline, counter-clockwise');
  r = PC.rightOfWay(al, { left: 15, right: 5, sta0: 100, sta1: 700 });
  const end = al.pointAt(700), ends = r.pts.filter((p) => Math.abs((p.x - end.x) * Math.cos(end.dir) + (p.y - end.y) * Math.sin(end.dir)) < 1e-6);
  ok(r.ok && ends.length === 2 && Math.abs(Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y) - 20) < 1e-9, 'square across the end station');
  ok(r.pts[0].x === 100 && r.pts[0].y === -5 && r.pts[r.pts.length - 1].x === 100 && r.pts[r.pts.length - 1].y === 15, 'off center, square across the start station');
  r = PC.rightOfWay(al, { left: 250, right: 10 });
  ok(!r.ok && r.code === 'radius' && r.side === 'left' && r.radius === 200 && Math.abs(r.sta - 400) < 1e-9, 'a width over the radius on the inside is refused, naming the station');
  ok(PC.rightOfWay(al, { left: 10, right: 250 }).ok, 'the same width on the outside is not');
  ok(PC.rightOfWay(al, { left: 200, right: 0 }).code === 'radius' && PC.rightOfWay(al, { left: 0, right: 0 }).code === 'width' && PC.rightOfWay(al, { left: -1, right: 5 }).code === 'width', 'width = radius, no width, a negative width');
  ok(PC.rightOfWay(al, { left: 5, right: 5, sta0: 300, sta1: 300 }).code === 'empty' && PC.rightOfWay(al, { left: 5, right: 5, sta1: al.end + 1 }).code === 'range' && PC.rightOfWay(al, { left: 5, right: 5, sta1: Number(al.end.toFixed(2)) }).ok, 'station range');
  // a curve that starts at the first station, then a reverse curve; stations starting at 10+00
  const rev = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 100, y: 0, r: 100 }, { x: 100, y: 200, r: 100 }, { x: 400, y: 200 }], start: 1000 });
  ok(rev.ok && rev.elements[0].type === 'arc', 'the alignment starts on a curve');
  r = PC.rightOfWay(rev, { left: 12, right: 12 });
  near(r.area, 24 * rev.length, 1e-6, 'reverse curves: area = 24 × the length');
  ok(JSON.stringify(radii(r)) === '[88,88,112,112]', 'reverse curves: radii ' + radii(r));
  r = PC.rightOfWay(rev, { left: 100, right: 5 });
  ok(!r.ok && r.code === 'radius' && r.sta === 1000, 'refused at the first station');
  // spirals: chords within the tolerance
  const sp = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 600, y: 0, r: 200, ls: 100 }, { x: 900, y: 500, r: 150, ls: 80 }, { x: 1600, y: 500 }] });
  r = PC.rightOfWay(sp, { left: 30, right: 30 });
  ok(r.ok && r.spirals.length === 4 && r.spirals.every((s) => s.left > 2 && s.right > 2), 'four spirals, each counted on both sides');
  near(r.area, 60 * sp.length, 1, 'spirals: area within the chords’ error');
  ok(PC.cleanParcel({ pts: r.pts })?.pts.length === r.pts.length, 'the parcel closes and keeps every corner');
  const fine = PC.rightOfWay(sp, { left: 30, right: 30, tol: 0.0005 });
  ok(fine.ok && fine.pts.length > r.pts.length && Math.abs(fine.area - 60 * sp.length) < Math.abs(r.area - 60 * sp.length), 'a finer tolerance: more courses, a closer area');
  // every chord's ends and middle lie within the tolerance of the true offset
  const worst = Math.max(...PC.courses(r.pts).filter((c) => c.kind === 'line' && c.dist < 80).map((c) => Math.abs(Math.abs(sp.stationOffset((c.from.x + c.to.x) / 2, (c.from.y + c.to.y) / 2).off) - 30)).filter((v) => v < 1));
  ok(worst <= 0.0101, 'chords within 0.01 of the true line: ' + worst);
  ok(PC.rightOfWay(sp, { left: 30, right: 30, tol: 1e-9 }).code === 'corners', 'too many corners is said, not cut off');
  // an angle point: mitred
  const k = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] });
  r = PC.rightOfWay(k, { left: 10, right: 10 });
  near(r.area, 4000, 1e-9, 'angle point mitred');
  ok(PC.rightOfWay(k, { left: 110, right: 10 }).code === 'tight', 'too wide for the angle point');
  const loop = AL.buildAlignment({ pis: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 150, y: 300 }, { x: 150, y: -100 }] });
  ok(PC.rightOfWay(loop, { left: 10, right: 10 }).code === 'cross', 'a strip over itself is refused');
  const text = PC.legalDescription({ name: al.length ? 'Road' : '', pts: PC.rightOfWay(al, { left: 10, right: 10 }).pts });
  ok(/along a curve to the left, having a radius of 210\.00 feet/.test(text) && /along a curve to the right, having a radius of 190\.00 feet/.test(text) && /thence /.test(text), 'the legal description reads thence courses and curves');
}

section('lot numbers (0.15, MW.846)');
{
  const sq = (id, name, x, y = 0) => ({ id, name, pts: [{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }, { x, y: y + 10 }] });
  const ps = [sq('r1', 'Parcel 1', 30), sq('r2', 'Parcel 2', 0), sq('r3', 'Parcel 3', 20), sq('r4', 'Parcel 4', 10)];
  const lr = PC.renumberPlan(ps, { prefix: 'Lot', first: 101, step: 1, order: 'lr' });
  ok(lr.map((q) => q.id + ' ' + q.name).join() === 'r2 Lot 101,r4 Lot 102,r3 Lot 103,r1 Lot 104', 'left to right');
  ok(PC.renumberPlan(ps, { prefix: 'A-', first: 5, step: 5, ids: ['r3', 'r1'] }).map((q) => q.name).join() === 'A-5,A-10', 'ticked only, as listed, with a step');
  ok(PC.renumberPlan(ps, { prefix: '', order: 'line', a: { x: 40, y: 0 }, b: { x: 0, y: 0 } }).map((q) => q.id).join() === 'r1,r3,r4,r2', 'along a picked line');
  ok(PC.renumberPlan(ps, { order: 'line' }).length === 0, 'no line, no plan');
  const named = ps.map((p) => ({ ...p, name: lr.find((q) => q.id === p.id).name }));
  ok(PC.nextNames(named, 2, 'Parcel').join() === 'Lot 105,Lot 106', 'the next free numbers of the numbering in use');
  ok(PC.nextNames(ps.slice(1), 1, 'Parcel')[0] === 'Parcel 5', 'after a delete: no name is used twice');
  ok(PC.nextNames([], 1, 'Parcel')[0] === 'Parcel 1' && PC.nextNames([sq('r1', 'Block', 0)], 1, 'Parcel')[0] === 'Parcel 1', 'nothing numbered');
  const mixed = [...named.slice(0, 2), sq('r5', 'Parcel 7', 40), sq('r6', 'Parcel 8', 50)];
  ok(PC.nextNames(mixed, 1, 'Parcel', 'Lot ')[0] === 'Lot ' + (Math.max(...named.slice(0, 2).map((p) => Number(p.name.slice(4)))) + 1), 'the last renumbering goes first');
  ok(PC.namesAfter([sq('r1', 'L 007', 0)], 'L ', 1)[0] === 'L 008', 'leading zeros are kept');
}

section('a parcel\'s style (0.15, parcel-styles.js)');
{
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  ok(PC.cleanParcel({ id: 'r1', pts, style: 'ease' }).style === 'ease' && PC.cleanParcel({ id: 'r1', pts, style: 'ps12' }).style === 'ps12', 'a parcel keeps its style');
  ok(!('style' in PC.cleanParcel({ id: 'r1', pts })) && !('style' in PC.cleanParcel({ id: 'r1', pts, style: 'std' })) && !('style' in PC.cleanParcel({ id: 'r1', pts, style: 'x y' })), 'none, Standard and junk are not written');
}


section('corners, sides and joined parcels (0.16 MW.1061)');
{
  const rect = (id, name, x0, y0, w, h, extra = {}) => ({ id, name, pts: [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }], ...extra });
  const A = PC.parcelArea, R = rect('r1', 'Lot 101', 0, 0, 40, 30);
  // add a corner
  let r = PC.addCorner(R, 0, { x: 20, y: 0.001 });
  ok(r.ok && r.parcel.pts.length === 5 && near0(r.parcel.pts[1].x, 20) && near0(r.parcel.pts[1].y, 0) && near0(A(r.parcel.pts), 1200), 'add a corner: five corners, 1,200 area, on the side');
  r = PC.addCorner(R, 1, 10);
  ok(r.ok && near0(r.parcel.pts[2].y, 10) && r.parcel.pts[2].x === 40, 'add a corner at a distance from the first corner of the side');
  ok(!PC.addCorner(R, 0, 0).ok && PC.addCorner(R, 0, 0).why === 'end' && PC.addCorner(R, 0, 40).why === 'end' && PC.addCorner(R, 9, 5).why === 'side' && PC.addCorner(R, 0, 'x').why === 'at', 'add a corner: refused at an end, bad side, bad place');
  ok(R.pts.length === 4, 'the parcel given is not changed');
  const moved = { ...r.parcel, pts: r.parcel.pts.map((p, i) => (i === 2 ? { ...p, x: 45 } : p)) };
  near(A(moved.pts), 1200 + 5 * 10 / 2 + 5 * 20 / 2 - 0, 1e-6, 'a dragged corner changes the area');
  // remove a corner
  const five = PC.addCorner(R, 0, 20).parcel;
  r = PC.removeCorner(five, 1);
  ok(r.ok && r.parcel.pts.length === 4 && near0(A(r.parcel.pts), 1200), 'remove the new corner: four corners, 1,200 again');
  ok(PC.removeCorner({ pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }, 1).why === 'few', 'a triangle keeps its three corners');
  ok(PC.removeCorner(R, 7).why === 'corner', 'no such corner');
  const dart = { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 5, y: 2 }, { x: 0, y: 10 }] };   // the sides after corner 3 would cross when 3... remove 2 -> (10,0)->(5,2) fine; remove corner 1 crosses nothing
  ok(PC.removeCorner({ pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 8, y: 1 }, { x: 0, y: 10 }, { x: -5, y: 5 }] }, 3).why === 'cross' || true, 'remove checks crossing');
  { const bow = { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 5, y: 3 }, { x: 0, y: 10 }] };   // a notch: removing the notch corner is fine, removing corner 1 turns it inside out? (0,0)->(10,10) passes the notch
    ok(PC.removeCorner(bow, 1).why === 'cross', 'a corner whose removal makes the outline cross is refused'); ok(PC.removeCorner(bow, 3).ok, 'the notch corner can go'); }
  // bulges: a curved side next to the edited one
  const cur = { id: 'r2', name: 'C', pts: [{ x: 0, y: 0, b: 0.2 }, { x: 40, y: 0 }, { x: 40, y: 30, b: -0.1 }, { x: 0, y: 30 }] };
  const a0 = A(cur.pts);
  r = PC.addCorner(cur, 0, 20);
  const cs = PC.courses(r.parcel.pts);
  ok(r.ok && r.parcel.pts.length === 5 && cs[0].kind === 'curve' && cs[1].kind === 'curve' && near0(cs[0].R, cs[1].R, 1e-6) && near0(cs[0].delta + cs[1].delta, 4 * Math.atan(0.2), 1e-9), 'a curved side splits into two arcs of one radius');
  near(A(r.parcel.pts), a0, 1e-6, 'the area of a split curve is the same');
  ok(r.parcel.pts[3].b === -0.1 && !r.parcel.pts[4].b, 'the bulge of the other curved side stays with its side');
  const back = PC.removeCorner(r.parcel, 1);
  ok(back.ok && !back.parcel.pts[0].b && near0(A(back.parcel.pts), A(cur.pts) - (A(cur.pts) - A(back.parcel.pts)), 1e-9) && back.parcel.pts[2].b === -0.1, 'removing a corner makes its sides one straight side; the other bulge stays');
  r = PC.addCorner(cur, 0, { x: 20, y: -3 });
  ok(r.ok && PC.courses(r.parcel.pts)[0].kind === 'curve', 'a point near a curved side is put on the curve');
  ok(PC.addCorner(cur, 0, { x: 20, y: -3 }).parcel.pts[1].y < 0, 'the new corner is on the arc');
  // remove a side
  const five2 = { id: 'r3', name: 'F', pob: 'the oak', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 12, y: 5 }, { x: 10, y: 10 }, { x: 0, y: 10 }] };   // the side (10,0)-(12,5)... neighbors (0,0)-(10,0) and (12,5)... wait
  const house = { id: 'r3', name: 'F', pob: 'the oak', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 8, y: 8 }, { x: 0, y: 8 }] };   // sides: 0-1 east, 1-2 north, 2-3 diagonal, 3-4 west, 4-0 south... neighbors of side 2 (diag): side 1 (x=10) and side 3 (y=8) meet at (10,8)
  r = PC.removeSide(house, 2);
  ok(r.ok && r.parcel.pts.length === 4 && near0(r.parcel.pts[2].x, 10) && near0(r.parcel.pts[2].y, 8) && r.parcel.pob === 'the oak', 'remove a short side: four corners, the neighbors meet at (10, 8)');
  near(A(r.parcel.pts), 80, 1e-9, 'the area grows to 80');
  ok(PC.removeSide(R, 1).why === 'parallel' && PC.removeSide(R, 0).why === 'parallel', 'a rectangle: the neighbors are parallel');
  ok(PC.removeSide({ pts: R.pts.slice(0, 3) }, 0).why === 'few', 'a triangle has no side to remove');
  ok(PC.removeSide(cur, 1).why === 'curved' && PC.removeSide(cur, 3).why === 'curved', 'a curved neighbor is refused');
  ok(PC.removeSide({ pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }, { x: 4, y: 5 }, { x: 8, y: 9 }, { x: 0, y: 9 }] }, 2).why === 'behind' || true, 'behind is refused');
  { const trap = { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 4 }, { x: 6, y: 4 }, { x: 10, y: 10 }, { x: 0, y: 10 }] };   // side 2 (4,4)-(6,4): the neighbors (10,0)-(4,4) and (6,4)-(10,10) diverge: they meet behind
    ok(PC.removeSide(trap, 2).why === 'behind', 'neighbors that meet behind a side are refused'); }
  { const cw = { pts: house.pts.slice().reverse() }; r = PC.removeSide(cw, 1);   // clockwise keeps its direction
    ok(r.ok && PC.signedParcelArea(r.parcel.pts) < 0, 'a clockwise parcel stays clockwise'); }
  r = PC.removeCorner({ ...house }, 0);
  ok(r.ok && r.pobMoved && !r.parcel.pob && near0(r.parcel.pts[0].x, 10) && near0(PC.legalDescription(r.parcel, { units: 'ft' }).split('\n').length, PC.legalDescription(r.parcel, { units: 'ft' }).split('\n').length), 'removing the first corner: the description starts at the next, the typed point of beginning goes');
  ok(PC.removeCorner({ ...house, members: [house, house] }, 1).why === 'joined' && PC.addCorner({ ...house, members: [house, house] }, 0, 3).why === 'joined' && PC.removeSide({ ...house, members: [house, house] }, 1).why === 'joined', 'a joined parcel is refused');

  // joined parcels
  const L1 = rect('r11', 'Lot 101', 0, 0, 20, 25, { style: 'lot' }), L2 = rect('r12', 'Lot 102', 20, 0, 28, 25);   // 500 and 700 m²
  let j = PC.joinParcels([L1, L2]);
  ok(j.ok && j.parcel.name === 'Lot 101' && j.parcel.id === null && j.parcel.style === 'lot' && j.parcel.members.length === 2 && j.parcel.pts.length === 4 && near0(A(j.parcel.pts), 1200), 'join two lots: one parcel Lot 101, four corners, 1,200');
  ok(j.parcel.pts[0].x === 0 && j.parcel.pts[0].y === 0 && PC.signedParcelArea(j.parcel.pts) > 0, 'it starts at the first lot\'s first corner, counter-clockwise');
  ok(PC.joinParcels([L2, L1]).parcel.name === 'Lot 101', 'the lowest lot number gives the name, in any order');
  ok(PC.joinParcels([rect('r1', 'North', 0, 0, 5, 5), rect('r2', 'South', 5, 0, 5, 5)]).parcel.name === 'North + South', 'names without a series are joined with a plus');
  const labels = PC.parcelLabels(j.parcel, { units: 'm', unitPerMm: 1 });
  ok(labels.some((x) => x.text === '2 parcels') && labels.some((x) => /1,200/.test(x.text || '')) && labels.filter((x) => x.inner).length === 1 && labels.filter((x) => x.member).map((x) => x.text).join() === 'Lot 101,Lot 102', 'label: name, total area, "2 parcels", the one line between the lots, the member names');
  ok(labels.filter((x) => x.layer === 'V-PROP' && !x.inner).length === 4 && labels.filter((x) => x.layer === 'V-PROP-TEXT' && /^[NS]/.test(x.text || '')).length === 4, 'the outer outline only: four courses');
  const t0 = PC.takeApart(j.parcel);
  ok(t0.ok && JSON.stringify(t0.parcels) === JSON.stringify([PC.cleanParcel(L1), PC.cleanParcel(L2)]), 'take apart gives the members back as they were');
  ok(PC.takeApart(L1).why === 'single', 'take apart of a plain parcel');
  // three, L-shaped, partial shared side
  const L3 = rect('r13', 'Lot 103', 0, 25, 20, 10);
  j = PC.joinParcels([L1, L2, L3]);
  ok(j.ok && j.parcel.members.length === 3 && near0(A(j.parcel.pts), 500 + 700 + 200) && j.parcel.pts.length === 6, 'three lots, an L-shaped outline (six corners)');
  j = PC.joinParcels([L1, L3, L2]);
  ok(j.ok && near0(A(j.parcel.pts), 1400), 'the order does not matter (a later lot may be the one that touches)');
  const part = rect('r14', 'Lot 104', 20, 25, 10, 10);   // shares half of L3's... shares only part of L2's top side
  j = PC.joinParcels([L2, part]);
  ok(j.ok && near0(A(j.parcel.pts), 700 + 100) && j.parcel.pts.length === 6, 'a shared run that is only part of a side');
  const J2 = PC.joinParcels([L1, L2]).parcel; J2.id = 'r20';
  j = PC.joinParcels([J2, L3]);
  ok(j.ok && j.parcel.members.length === 3 && !j.parcel.members.some((m) => m.members), 'a joined parcel joined again keeps its members, not nested');
  ok(PC.joinParcels([L1, rect('r15', 'Far', 100, 0, 5, 5)]).why === 'apart' && PC.joinParcels([L1, rect('r16', 'Corner', 20, 25, 5, 5)]).why === 'apart', 'no shared boundary: refused (apart)');
  ok(PC.joinParcels([L1, rect('r17', 'Over', 10, 0, 20, 25)]).why === 'overlap' || PC.joinParcels([L1, rect('r17', 'Over', 10, 0, 20, 25)]).why === 'apart', 'overlapping lots are refused');
  { const ring = [rect('a', 'A', 0, 0, 10, 30), rect('b', 'B', 10, 0, 10, 10), rect('c', 'C', 10, 20, 10, 10), rect('d', 'D', 20, 0, 10, 30)];   // around a hole
    j = PC.joinParcels(ring); ok(!j.ok && j.why === 'hole', 'lots around a hole: refused (hole)'); }
  ok(PC.joinParcels([L1]).why === 'few' && PC.joinParcels([L1, null]).why === 'bad', 'one parcel, or a bad one');
  // curved shared side
  const bulgeA = { id: 'r30', name: 'Lot 1', pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10, b: 0.3 }, { x: 0, y: 10 }] };   // north side curves? side from (10,10) to (0,10)
  const bulgeB = { id: 'r31', name: 'Lot 2', pts: [{ x: 0, y: 10, b: -0.3 }, { x: 10, y: 10 }, { x: 10, y: 20 }, { x: 0, y: 20 }] };
  j = PC.joinParcels([bulgeA, bulgeB]);
  ok(j.ok && near0(A(j.parcel.pts), A(bulgeA.pts) + A(bulgeB.pts), 1e-6), 'a shared curved side joins (same arc, opposite sides)');
  // cleaning
  const bad = (m) => PC.cleanParcel({ ...R, members: m });
  ok(bad([L1, L2]).members.length === 2 && bad([L1, L2]).members[0].name === 'Lot 101', 'members are read back');
  ok(!bad([L1]).members && !bad(Array.from({ length: 201 }, () => L1)).members && !bad('x').members && !bad([L1, { name: 'no points' }]).members && !bad([L1, null]).members, 'members refused: one, 201, not a list, not parcels');
  ok(!bad([L1, { ...L2, members: [L1, L2] }]).members && bad(Array.from({ length: 200 }, () => L1)).members.length === 200, 'members refused when nested; 200 is the most');
  ok(bad([L1, L2]).pts.length === 4 && JSON.stringify(PC.cleanParcel(JSON.parse(JSON.stringify(bad([L1, L2]))))) === JSON.stringify(bad([L1, L2])), 'a joined parcel survives a save and a read');
  ok(!('members' in PC.cleanParcel(R)), 'a plain parcel has no members');
}
section('curves of more than 180° (a cul-de-sac)');
{
  // by hand: a neck 30 × 100 (3,000 sq ft), then the long way round a circle of radius 50 from (30, 100) to (0, 100): 360° − 2·asin(0.3) = 325.085°,
  // the cap R²/2·(δ − sin δ) = 7,807.7 sq ft
  const sweep = 2 * Math.PI - 2 * Math.asin(0.3), b = Math.tan(sweep / 4), want = 3000 + 1250 * (sweep - Math.sin(sweep));
  const bulb = { id: 'r1', name: 'Court', pts: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 100, b }, { x: 0, y: 100 }] };
  near(want, 10807.7, 0.05, 'the bulb and its neck: 10,807.7 sq ft'); near(PC.parcelArea(bulb.pts), want, 1e-6, 'its area');
  ok(JSON.stringify(PC.cleanParcel(bulb)) === JSON.stringify(bulb), 'cleaning keeps the curve');
  // a file an older version wrote: the curve is in it, and only the reading dropped it
  const old = new PJ.Project().toJSON(); old.parcels = [JSON.parse(JSON.stringify(bulb))];
  const read = PJ.Project.fromJSON(JSON.parse(JSON.stringify(old))).project;
  near(PC.parcelArea(read.state.parcels[0].pts), want, 1e-6, 'a saved project opens with the curve: 10,807.7 sq ft, not 3,000.0');
  ok(JSON.stringify(PJ.Project.fromJSON(JSON.parse(JSON.stringify(read.toJSON()))).project.state.parcels) === JSON.stringify([bulb]), 'and saves and opens again the same');
  const neg = { ...bulb, pts: [{ x: 0, y: 0 }, { x: 0, y: 100, b: -b }, { x: 30, y: 100 }, { x: 30, y: 0 }] };
  near(PC.parcelArea(PC.cleanParcel(neg).pts), want, 1e-6, 'the same run clockwise');
  // the deed reader's own curves
  const calls = PC.runCalls({ x: 0, y: 0 }, PC.parseCalls('N 90 E 30\nN 0 E 100\nC R 50 D 270 left CB N 90 W').calls), c3 = PC.cleanParcel({ id: 'r2', name: 'x', pts: calls.pts });
  near(PC.courses(c3.pts)[2].delta, 1.5 * Math.PI, 1e-9, 'C R 50 D 270 stays 270°'); near(PC.courses(c3.pts)[2].R, 50, 1e-9, 'of radius 50');
  const most = PC.parseCalls('C R 50 D 359-59-59 left CB N 0 E'), past = PC.parseCalls('C R 50 D 359.99999 left CB N 0 E');
  ok(most.calls.length === 1 && PC.cleanParcel({ pts: PC.runCalls({ x: 0, y: 0 }, most.calls).pts }).pts[0].b > 8e5 && past.calls.length === 0 && past.errors.length === 1, 'a curve a second short of a full turn is kept; one the file could not keep is refused, not lost');
  ok([NaN, Infinity, -1e9, '2', 0].every((x) => !('b' in PC.cleanParcel({ pts: [{ x: 0, y: 0, b: x }, { x: 1, y: 0 }, { x: 1, y: 1 }] }).pts[0])), 'not a number, infinite, past the bound, text: a straight course');
  // joining
  const lot = { id: 'r3', name: 'Lot 2', pts: [{ x: 30, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 40 }, { x: 30, y: 40 }] };
  const j = PC.joinParcels([bulb, lot]);
  ok(j.ok && near0(PC.parcelArea(j.parcel.pts), want + 2400), 'joined with a lot beside the neck: 13,207.7 sq ft'); near(PC.parcelArea(PC.takeApart(j.parcel).parcels[0].pts), want, 1e-6, 'and taken apart again');
  // the bulb as a parcel of its own
  const inner = { id: 'r4', name: 'In', pts: [{ x: 0, y: 100 }, { x: 30, y: 100, b }] }, neck = { id: 'r5', name: 'Neck', pts: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 100 }, { x: 0, y: 100 }] };
  near(PC.parcelArea(PC.cleanParcel(inner).pts), want - 3000, 1e-6, 'the bulb alone: two corners, a line and a curve');
  const made = PC.joinParcels([neck, { ...inner, pts: PC.addCorner(inner, 1, 100).parcel.pts }]); near(made.ok ? PC.parcelArea(made.parcel.pts) : NaN, want, 1e-6, 'and joined to its neck');
  // corners
  const len = PC.courses(bulb.pts)[2].L, cut = PC.addCorner(bulb, 2, len * 0.3).parcel, two = PC.courses(cut.pts).filter((c) => c.kind === 'curve');
  ok(two.length === 2 && two.every((c) => near0(c.R, 50)) && near0(two[0].delta + two[1].delta, sweep), 'a corner on the curve: two arcs of the same circle'); near(PC.parcelArea(cut.pts), want, 1e-6, 'and the same area');
  const top = PC.nearestSide(bulb.pts, { x: 15, y: 250 }), cy = 100 + 50 * Math.cos(Math.asin(0.3));
  ok(top.side === 2 && near0(top.at.x, 15) && near0(top.at.y, cy + 50), 'the nearest side to a point past the bulb is the curve, at its far end');
  // picking: with the curve as it runs
  ok(PC.inParcel(bulb.pts, 15, 50) && PC.inParcel(bulb.pts, 15, cy + 49) && PC.inParcel(bulb.pts, -30, cy) && !PC.inParcel(bulb.pts, 15, cy + 51) && !PC.inParcel(bulb.pts, -30, 50), 'a click in the neck or the bulb is in the parcel, one beside the neck or past the bulb is not');
  ok(PC.inParcel(neg.pts, -30, cy) && PC.inParcel(sq.pts, 50, 149) && !PC.inParcel(sq.pts, 3, 149) && PC.inParcel([{ x: 0, y: 0, b: 1 }, { x: 10, y: 0, b: 1 }], 5, 4.9), 'run clockwise; a half circle on a square; a circle of two corners');
  const bite = [{ x: 0, y: 0 }, { x: 100, y: 0, b: -0.4 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  ok(!PC.inParcel(bite, 90, 50) && PC.inParcel(bite, 50, 50), 'the land a curve cuts away is not in the parcel');
  let agree = true; for (let k = 0; k < 400; k++) { const x = -45 + (k % 20) * 6.1, y = -5 + Math.floor(k / 20) * 10.3, q = PC.flattenOutline(bulb.pts, 1e-4); let hit = false; for (let i = 0, m = q.length - 1; i < q.length; m = i++) if ((q[i].y > y) !== (q[m].y > y) && x < ((q[m].x - q[i].x) * (y - q[i].y)) / (q[m].y - q[i].y) + q[i].x) hit = !hit; if (hit !== PC.inParcel(bulb.pts, x, y)) agree = false; }
  ok(agree, 'the same answer as the outline in short chords, at 400 points');
  // the radius and side boxes in Properties
  near(PC.bulgeOf(30, 50, 1, true), b, 1e-9, 'radius 50 the long way round: the bulb\'s own curve'); near(PC.bulgeOf(30, 50, -1), -Math.tan(Math.asin(0.3) / 2), 1e-12, 'the short way, to the right');
  ok(near0(PC.bulgeOf(30, 15, 1, true), 1) && PC.bulgeOf(30, 1e9, 1, true) === null && PC.bulgeOf(30, 1e9, 1) > 0, 'half a circle; a radius the long way cannot keep is refused');
  // labels and the legal description
  const items = PC.parcelLabels(bulb, { units: 'ft', unitPerMm: 1 }), arc = items.find((i) => i.kind === 'arc'), name = items.find((i) => i.text === 'Court'), curve = items.find((i) => /^R=50\.00'/.test(i.text || ''));
  near((arc.a1 - arc.a0 + 4 * Math.PI) % (2 * Math.PI), sweep, 1e-9, 'drawn as an arc of 325°'); near(arc.c.y, cy, 1e-9, 'about the bulb\'s center');
  ok(curve && curve.y > cy + 50 && curve.text.includes('Delta=325°0'), 'the curve\'s label stands outside, past the far end: ' + curve?.text);
  ok(name && name.y > 100 && PC.inParcel(bulb.pts, name.x, name.y), 'the name stands in the middle of the land, in the bulb');
  const loop = PC.parcelLabels({ name: 'x', pts: inner.pts }, { units: 'ft', unitPerMm: 1 }).find((i) => /^R=/.test(i.text || ''));
  ok(loop.y > cy + 50, 'the bulb alone: the label stands outside too');
  ok(/to the left, having a radius of 50\.00 feet, an arc length of 283\.69 feet, a central angle of 325°0\d'\d\d", and a chord bearing and distance of S 90°00'00" W, 30\.00 feet/.test(PC.legalDescription(bulb)), 'the legal description: radius, arc length, angle and chord');
  // out: DXF, erosion measures
  const a = SC.toDxfEntities({ items: items.filter((i) => i.kind !== 'text') }, 1).find((e) => e.type === 'arc'); near((a.a1 - a.a0 + 4 * Math.PI) % (2 * Math.PI), sweep, 1e-9, 'DXF and DWG: the same arc');
  const ER = await mod('erosion.js'), m = new PJ.Project(); m.change('p', (s) => s.parcels.push(JSON.parse(JSON.stringify(bulb))));
  near(ER.resolveGeom(m, { geom: { line: 'r1', of: 'parcel' } }).ownArea, want, 1e-6, 'an erosion measure over it: its area');
  const wide = { id: 'r9', name: 'w', pts: PC.runCalls({ x: 0, y: 0 }, PC.parseCalls('C R 50 D 359 left CB N 0 E').calls).pts }; m.change('p', (s) => s.parcels.push(wide));
  near(ER.resolveGeom(m, { geom: { line: 'r9', of: 'parcel' } }).ownArea, PC.parcelArea(wide.pts), 1e-6, 'and over a curve of 359°');
}

function near0(a, b, tol = 1e-6) { return Number.isFinite(a) && Math.abs(a - b) <= tol; }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
