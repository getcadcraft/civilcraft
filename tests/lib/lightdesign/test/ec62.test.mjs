#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// ec62.test.mjs — 0.12 EC.6.2: sports lighting (grid, uniformity, vertical light facing a camera), daylight over a year from climate data, and luminaire catalogue
// add-ons (file format, generic catalogue). node lib/lightdesign/test/ec62.test.mjs
// Expected numbers are worked by hand in the comment beside each check (inverse-square cosine law; definitions written in lib/sports.js and lib/annual.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from '../lib/index.js';
import { iesText } from '../lib/night.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, m + ' (' + (Number.isFinite(a) ? a.toFixed(5) : a) + ' vs ' + b + ')');
const section = (s) => console.log('\n' + s);
const uniform = (cd = 1000) => ({ format: 'test', name: 'uniform', lumens: 4 * Math.PI * cd, watts: 100, vAngles: [0, 90, 180], hAngles: [0, 360], cd: [[cd, cd, cd], [cd, cd, cd]], sym: 'axial', width: 100, length: 100, height: 0, ra: 80, keywords: {} });
const T0 = Date.now();

section('sports: the grid');
const pitch = { x0: 0, y0: 0, x1: 20000, y1: 10000 };
{ const g = L.sportsGrid(pitch, { nx: 4, ny: 2, height: 0 });
  ok(g.points.length === 8 && g.dx === 5000 && g.dy === 5000 && g.points[0][0] === 2500 && g.points[0][1] === 2500 && g.points[7][0] === 17500 && g.points[7][1] === 7500, 'cell centres of a 4 × 2 grid over 20 × 10 m');
  let threw = false; try { L.sportsGrid({ x0: 5, y0: 0, x1: 5, y1: 3 }); } catch (e) { threw = e.key === 'err.sports.pitch'; } ok(threw, 'a pitch with no area is refused'); }
ok(L.parsePitch('0, 0, 100000, 64000').x1 === 100000 && L.parsePitch('0 0 10') === null && L.parsePitch('5, 5, 1, 9') === null, 'the pitch text');
ok(L.parseCameras('0, -20000, North camera\n# no\n50000, 90000\nx, y').length === 2 && L.parseCameras('1, 2, A')[0].label === 'A', 'the camera lines');

section('sports: one point source, closed forms');
{ // 1000 cd isotropic source at (10000, 5000, 10000) over the pitch, llf 1; point (2500, 2500): r² = 7500² + 2500² = 62.5e6 mm² = 62.5 m², h = 10 m, d² = 162.5, d = 12.7475
  const lum = [{ photo: uniform(1000), p: [10000, 5000, 10000], aim: [0, 0, -1], rot: 0 }];
  const r = L.runSports({ pitch, luminaires: lum, llf: 1, nx: 4, ny: 2, cameras: [{ x: 10000, y: 5000, label: 'under' }] });
  const d2 = 162.5, d = Math.sqrt(d2), eh0 = 1000 * 10 / (d2 * d);
  near(r.grid.values[0], eh0, 1e-9, 'Eh at the first point = I h / d³');
  // vertical plane at 1.5 m facing the camera right under the source: ray from the point to the source = (7500, 2500, 10000 − 1500) mm; normal = (7500, 2500, 0)/|…|
  const dx = 7.5, dy = 2.5, dz = 8.5, dd2 = dx * dx + dy * dy + dz * dz, dd = Math.sqrt(dd2), hor = Math.hypot(dx, dy);
  near(r.cameras[0].values[0], 1000 * (hor / dd) / dd2, 1e-9, 'Ev facing a camera under the source = I · (horizontal part of the ray) / d³ at 1.5 m');
  const fourth = r.sides.xp.values[0];   // the plane facing +x: the source is at +x of the first point: cos = dx / d
  near(fourth, 1000 * (dx / dd) / dd2, 1e-9, 'the fixed side facing +x');
  ok(r.sides.xn.values[0] === 0, 'the plane facing away gets nothing');
  // uniformity by definition
  near(r.eh.u1, r.eh.min / r.eh.max, 1e-12, 'U1 = lowest / highest');
  const vals = r.grid.values; near(r.eh.u2, Math.min(...vals) / (vals.reduce((a, b) => a + b, 0) / vals.length), 1e-12, 'U2 = lowest / average');
  ok(r.checks.length === 0 && r.notes.includes('note.sports'), 'no requirement typed: nothing is checked'); }
section('sports: requirements, layouts, symmetry');
{ const photo = L.genericPhoto('floodlight');
  const lum = L.sidePoles(pitch, { perSide: 2, setback: 3000, height: 12000, aimAcross: 0.5, photo });
  ok(lum.length === 4 && lum[0].p[1] === -3000 && lum[3].p[1] === 13000 && lum[0].p[0] === 5000 && lum[1].p[0] === 15000, 'two poles each side: x at the quarter points, 3 m outside the line');
  ok(lum.every((x) => Math.abs(Math.hypot(...x.aim) - 1) < 1e-12 && x.aim[2] < 0) && lum[0].aim[1] > 0 && lum[3].aim[1] < 0, 'aim vectors are unit, pointing down and across');
  { const a = lum[0].aim, tx = 5000, ty = 5000; const k = 12000 / -a[2]; near(lum[0].p[0] + a[0] * k, tx, 1e-6, 'the aim hits the centre line (x)'); near(lum[0].p[1] + a[1] * k, ty, 1e-6, 'the aim hits the centre line (y)'); }
  const r = L.runSports({ pitch, luminaires: lum, llf: 0.8, nx: 10, ny: 5, cameras: [{ x: 10000, y: -30000, label: 'Main' }], requirement: { em: 1, u1: 0.01, u2: 0.01, evCam: 1, uv1: 0.001, uv2: 0.001, grMax: 0 } });
  ok(r.checks.length === 6 && r.checks.every((c) => c.ok) && r.eh.avg > 0, 'requirements the field meets are met', r.checks.map((c) => c.key + c.ok));
  const r2 = L.runSports({ pitch, luminaires: lum, llf: 0.8, nx: 10, ny: 5, cameras: [{ x: 10000, y: -30000 }], requirement: { em: 1e9, u1: 1.01, evCam: 1e9 } });
  ok(r2.checks.length === 3 && r2.checks.every((c) => !c.ok), 'requirements it cannot meet are reported');
  // mirror symmetry about the long axis (both sides, same aim): Eh(x, y) = Eh(x, W − y)
  const g = r.grid, nx = g.nx, ny = g.ny; let worst = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) worst = Math.max(worst, Math.abs(g.values[j * nx + i] - g.values[(ny - 1 - j) * nx + i]));
  ok(worst < 1e-9 * r.eh.max, 'a layout symmetric about the long axis gives symmetric light', worst);
  const half = L.runSports({ pitch, luminaires: lum, llf: 0.8, nx: 10, ny: 5, requirement: {} });
  ok(Math.abs(half.eh.avg - r.eh.avg) < 1e-9, 'the camera does not change the horizontal light');
  const blk = L.runSports({ pitch, luminaires: lum, llf: 0.8, nx: 10, ny: 5, obstacles: [{ x0: 0, y0: 4900, x1: 20000, y1: 5100, z0: 0, z1: 30000 }] });
  ok(blk.eh.avg < half.eh.avg, 'a wall along the centre line (boxes you list) takes light away');
  const corn = L.cornerPoles(pitch, { setback: 4000, height: 25000, photo }); ok(corn.length === 4 && corn[0].p[0] === -4000 && corn[3].p[1] === 14000, 'four corner poles outside the corners');
  const gl = L.runSports({ pitch, luminaires: lum, llf: 0.8, nx: 6, ny: 3, glare: true, requirement: { grMax: 1000 } }); ok(gl.glare && gl.glare.observers > 0 && gl.checks.some((c) => c.key === 'sp.gr'), 'the glare rating runs on the grid');
  let threw = false; try { L.runSports({ pitch, luminaires: [], nx: 2, ny: 2 }); } catch (e) { threw = e.key === 'err.noluminaires'; } ok(threw, 'no luminaires: refused'); }

section('annual daylight: the sun through a window');
const room = L.cleanRoom({ polygon: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], height: 2800, workplane: 800 });
const win = { edge: 0, from: 1000, width: 4000, sill: 800, head: 2100, t: 0.7 };
{ const u = (alt, az) => [Math.sin(az * Math.PI / 180) * Math.cos(alt * Math.PI / 180), Math.cos(az * Math.PI / 180) * Math.cos(alt * Math.PI / 180), Math.sin(alt * Math.PI / 180)];
  // the south wall is edge 0 (y = 0, the room above it): the sun from the south (bearing 180°) points to -y. A point 500 mm in at x = 3000, 800 high, sun 45° up:
  // the ray climbs 500 mm over 500 mm of run: z = 1300 on the wall, inside the glass (800 to 2100) and along it (1000 to 5000)
  ok(L.sunThroughWindow(room, win, [3000, 500, 800], u(45, 180)), 'a point near the south window sees the 45° sun through it');
  ok(!L.sunThroughWindow(room, win, [3000, 2000, 800], u(45, 180)), 'a point 2 m in: the ray reaches the wall at z = 2800, over the head (2100)');
  ok(!L.sunThroughWindow(room, win, [500, 500, 800], u(45, 180)), 'beside the glass (x = 500 on the wall, glass starts at 1000)');
  ok(!L.sunThroughWindow(room, win, [3000, 500, 800], u(45, 0)), 'the sun behind the wall (north) does not come in');
  ok(!L.sunThroughWindow(room, win, [3000, 500, 800], u(-5, 180)), 'a sun below the horizon never does'); }

section('annual daylight: a made-up year');
// a flat year of 8760 hours: diffuse horizontal illuminance 10 000 lx, direct 0 (first), then direct 60 000 lx
const epwText = (dhl, dnl) => {
  const head = ['LOCATION,Test,XX,Nowhere,test,000000,40.0,-105.0,-7.0,1600.0', 'DESIGN CONDITIONS,0', 'TYPICAL/EXTREME PERIODS,0', 'GROUND TEMPERATURES,0', 'HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0', 'COMMENTS 1,test', 'COMMENTS 2,test', 'DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31'];
  const md = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], rows = [];
  for (let m = 0; m < 12; m++) for (let d = 1; d <= md[m]; d++) for (let hr = 1; hr <= 24; hr++) rows.push(['1999', m + 1, d, hr, 60, 'A7A7A7A7*0?0', 10, 5, 50, 101325, 0, 0, 0, 300, 500, 100, 30000, dnl, dhl, 5000, 180, 2].join(','));
  return head.concat(rows).join('\n') + '\n';
};
const day = L.runDaylight({ room, windows: [win], eext: 10000 });
{ const y = L.readYear(epwText(10000, 0));
  ok(y.ok && y.epw.n === 8760 && L.readYear('nonsense').ok === false, 'a weather file is read with the Weather files reader');
  const a = L.runAnnual({ daylight: day, epw: y.epw, north: 0, schedule: { from: 8, to: 18 }, target: 300, daShare: 50, sun: true });
  ok(a.occupiedHours === 3650, 'occupied hours: 8 to 18 every day = 3650', a.occupiedHours);
  // diffuse only: E = DF/100 · 10 000 at every occupied hour, so DA is 1 where DF ≥ 3 % and 0 elsewhere; meanLux = Σ DF/100 · 10 000 / N
  const meanDf = day.grid.values.reduce((s, x) => s + x, 0) / day.grid.values.length;
  near(a.meanLux, meanDf / 100 * 10000, 1e-6 * a.meanLux, 'mean light = daylight factor × 10 000 lx');
  const want = day.grid.values.map((x) => (x / 100 * 10000 >= 300 ? 1 : 0)); near(a.da.avg, want.reduce((s, x) => s + x, 0) / want.length, 1e-12, 'daylight autonomy is 0 or 1 at each point for a constant sky');
  near(a.sDA, want.filter((x) => x === 1).length / want.length >= 0.5 ? want.filter((x) => x === 1).length / want.length : 0, 1e-12, 'the space share counts points at or over the share asked');
  ok(a.udi.useful + a.udi.under + a.udi.over > 0.999999 && a.udi.useful + a.udi.under + a.udi.over < 1.000001, 'useful + under + over = 1');
  ok(a.ase === 0 && a.estimated === false, 'no direct sun in the file: no sun exposure, nothing estimated');
  ok(a.monthly.length === 12 && a.monthly.every((m) => m !== null && Math.abs(m - a.meanLux) < 1e-6 * a.meanLux) && a.profile[0][7] === null && a.profile[0][8] !== null, 'monthly means equal the constant; hours outside the schedule are empty');
  const sunny = L.runAnnual({ daylight: day, epw: L.readYear(epwText(10000, 60000)).epw, north: 0, schedule: { from: 8, to: 18 }, target: 300, sun: true });
  const shade = L.runAnnual({ daylight: day, epw: L.readYear(epwText(10000, 60000)).epw, north: 0, schedule: { from: 8, to: 18 }, target: 300, sun: false });
  ok(sunny.meanLux > shade.meanLux && sunny.ase > 0 && shade.ase === 0, 'with a south window at 40° north the sun adds light and exposure; off, it is the sky only', [sunny.meanLux, shade.meanLux, sunny.ase]);
  near(shade.meanLux, a.meanLux, 1e-6 * a.meanLux, 'switching the sun off gives the sky-only figure');
  const turned = L.runAnnual({ daylight: day, epw: L.readYear(epwText(10000, 60000)).epw, north: 180, schedule: { from: 8, to: 18 }, target: 300, sun: true });
  ok(turned.meanLux < sunny.meanLux, 'the same window turned to face north gets less sun in the northern hemisphere', [turned.meanLux, sunny.meanLux]);
  const missing = L.readYear(epwText(10000, 0).split('\n').map((l, i) => (i >= 8 ? l.replace(',30000,0,10000,', ',999900,999900,999900,') : l)).join('\n'));
  const est = L.runAnnual({ daylight: day, epw: missing.epw, north: 0, schedule: { from: 8, to: 18 }, target: 300, sun: false });
  near(est.meanLux, meanDf / 100 * 100 * 110, 1e-6 * est.meanLux, 'no illuminance columns: diffuse irradiance (100 Wh/m²) × 110 lm/W');
  ok(est.estimated === true, 'and it says it was estimated'); }
{ let threw = false; try { L.runAnnual({ daylight: null, epw: { ok: true } }); } catch (e) { threw = e.key === 'err.annual.nodaylight'; } ok(threw, 'no daylight result: refused');
  threw = false; try { L.runAnnual({ daylight: day, epw: null }); } catch (e) { threw = e.key === 'err.annual.noweather'; } ok(threw, 'no weather: refused'); }
{ // the reader and the sun position are byte copies of the Weather files add-on's own
  const same = (a, b) => fs.readFileSync(path.join(HERE, '../lib', a)).equals(fs.readFileSync(path.join(HERE, '../../weather', b)));
  ok(same('epw.js', 'epw.js') && same('solar.js', 'solar.js'), 'lib/epw.js and lib/solar.js are the Weather files add-on\'s own (sync refreshes them)'); }

section('luminaire catalogue add-ons');
{ const root = path.join(HERE, '../../../tools/lightdesign/src/lightdesign-catalogue-generic'), cat = JSON.parse(fs.readFileSync(path.join(root, 'catalogue.json'), 'utf8'));
  const r = L.readCatalogueFile(cat);
  ok(r.ok && r.catalogue.id === 'ext-generic' && r.catalogue.external === true && r.catalogue.entries.length === cat.files.length && cat.files.length >= 12 && r.refused.length === 0, 'the generic catalogue reads: every file is a valid .ies', [r.refused, r.catalogue && r.catalogue.entries.length]);
  const e = r.catalogue.entries.find((x) => /sports-floodlight/.test(x.file));
  near(e.lumens, 100000, 1, 'a file\'s flux is what it says (100 000 lm sports floodlight)'); ok(e.maker === '' && e.beam > 0 && e.beam < 60, 'no maker named; the beam angle is worked out (narrow)', e);
  ok(r.catalogue.source.by.includes('synthetic') && /not a maker/.test(r.catalogue.source.by) && /synthetic/i.test(r.catalogue.source.note), 'the catalogue says it is synthetic, not a maker\'s');
  const found = L.searchEntries(r.catalogue.entries, { q: 'floodlight', sort: 'lumens' }); ok(found.length >= 3 && found[0].lumens >= found[1].lumens, 'it can be searched and sorted like any catalogue');
  ok(!L.readCatalogueFile({ format: 'x' }).ok && !L.readCatalogueFile({ format: L.EXT_FORMAT, version: 1, id: '', files: [] }).ok && L.readCatalogueFile({ format: L.EXT_FORMAT, version: 1, id: 'a', files: [{ name: 'x.ies', text: 'nonsense' }] }).key === 'cat.ext.empty', 'a wrong file, no id and a catalogue with no usable file are refused');
  const maker = L.readCatalogueFile({ format: L.EXT_FORMAT, version: 1, id: 'm1', name: 'Maker', source: { by: 'A maker', licence: 'their own' }, files: [{ name: 'a.ies', text: iesText(L.genericPhoto('panel'), { name: 'A panel' }) }, { name: 'bad.txt', text: 'x' }] });
  ok(maker.ok && maker.catalogue.entries.length === 1 && maker.refused.length === 1 && maker.catalogue.source.licence === 'their own', 'a maker\'s own file set reads; a file that is not a luminaire is refused and reported');
  const man = JSON.parse(fs.readFileSync(path.join(root, 'addon.json'), 'utf8')); ok(man.default === 'off' && man.permissions.length === 0 && man.needs[0].id === 'lightdesign', 'the catalogue add-on is off, asks for nothing, needs the lighting add-on');
  for (const f of ['overview.md', 'can.md', 'data.md', 'methods.md']) ok(fs.existsSync(path.join(root, 'listing', f)), 'listing/' + f);
  // photometry round trip: the generic distribution's flux
  const p = L.syntheticPhoto('x', { n: 2, lumens: 1000, watts: 10, width: 1, length: 1, height: 0, ra: 80 }); near(L.webFlux(p), 1000, 3, 'a synthetic photo carries its flux (web integral over the sphere)'); }

section('text keys');
{ const lang = JSON.parse(fs.readFileSync(path.join(HERE, '../lang/en.json'), 'utf8')), src = fs.readFileSync(path.join(HERE, '../ec62-ui.js'), 'utf8') + fs.readFileSync(path.join(HERE, '../main.js'), 'utf8');
  const used = new Set([...src.matchAll(/\bt\('((?:sp|an|sec\.sports|sec\.annual|err\.sports|err\.annual|cat\.ext)[\w.]*)'/g)].map((m) => m[1]));
  for (const k of ['note.sports', 'note.annual', 'note.annual2', 'chk.sp.em', 'chk.sp.u1', 'chk.sp.u2', 'chk.sp.evcam', 'chk.sp.uv1', 'chk.sp.uv2', 'chk.sp.gr', 'err.sports.pitch', 'err.annual.nodaylight', 'err.annual.noweather', 'err.annual.noaddon', 'err.annual.nostation', 'cat.ext.format', 'cat.ext.id', 'cat.ext.empty']) used.add(k);
  const missing = [...used].filter((k) => !(k in lang)); ok(missing.length === 0, 'every text key of the new parts is in lang/en.json (' + used.size + ' keys)', missing);
  const words = Object.entries(lang).filter(([k]) => /^(sp|an|sec\.sports|sec\.annual|err\.sports|err\.annual|cat\.ext|note\.(sports|annual))/.test(k)).map(([, v]) => v).join(' ');
  ok(!/→|->/.test(words) && !/colour|metre\b|centre/.test(words) && !/\binstall/i.test(words), 'US spelling, no arrows, never "install"'); }
{ const eng = ['sports', 'annual'].map((f) => fs.readFileSync(path.join(HERE, '../lib', f + '.js'), 'utf8')).join('\n'); ok(!/\bdocument\.|\bwindow\.|localStorage/.test(eng.replace(/\/\*[\s\S]*?\*\//g, '')), 'the engines never touch a page'); }

console.log('\n' + pass + ' passed, ' + fail + ' failed (' + ((Date.now() - T0) / 1000).toFixed(1) + ' s)');
process.exit(fail ? 1 : 0);
