#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-intersections.mjs — s-3311: curve returns, ruled lines, intersection corridors (core) and the Intersections add-on's recipes
 * through api.civil. DOM-free.   node bin/test-civilcraft-intersections.mjs [--build dev]
 * Site, by hand: main road along +x, y 0, x 0..1000, flat at 100; side road from (500,0) to (500,-400), flat at 100, unless a test says otherwise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const { cleanCurveReturn } = await imp('curve-return.js');
const IC = await imp('intersection-corridor.js');
const { makeCivilApi } = await imp('addons/civilcraft-api.js');
// the add-on is not in the public repository: there the checks that need it are skipped, and said. Listed in addons/index.json but not there is a fault, not a skip
const ADDON = fs.existsSync(path.join(APP, 'addons/intersections')) || /"intersections"/.test(fs.readFileSync(path.join(APP, 'addons/index.json'), 'utf8'));
const addon = async (f) => (ADDON ? imp('addons/intersections/' + f) : {}), data = (f) => (ADDON ? JSON.parse(fs.readFileSync(path.join(APP, 'addons/intersections', f), 'utf8')) : {});
const { TYPES, typeOf, newDefinition, turnsOf } = await addon('registry.js');
const { cleanPack, startSet } = await addon('packs.js');
const EN = await addon('engine.js');
const GENERIC = data('packs/generic.json');
const LANG = data('lang/en.json');
const t = (k, v = {}) => { if (!(k in LANG)) throw new Error('no string ' + k); return LANG[k].replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? '')); };
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

function site({ units = 'ft', side = [[500, 0], [500, -400]], zm = [100, 100], zs = [100, 100], main = [[0, 0], [1000, 0]] } = {}) {
  const p = new Project(); p.state.units = units;
  const len = (q) => Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
  const al = (id, name, q, z) => ({ id, name, pis: q.map(([x, y]) => ({ x, y })), start: 0, pvis: [{ sta: 0, z: z[0] }, { sta: len(q), z: z[1] }] });
  p.change('roads', (s) => { s.alignments.push(al('a1', 'Main Street', main, zm), al('a2', 'Oak Lane', side, zs)); s.seq = 10; });
  const heard = new Set(), sync = IC.createRuledSync({ after: (k) => { for (const f of [...heard]) f(k); } }); sync.watch(p);
  const civil = makeCivilApi({ project: () => p, Project, addExample: null, onChange: (f) => { heard.add(f); return () => heard.delete(f); } }, () => {}, 'intersections');
  return { p, civil };
}
const MPU = 1200 / 3937, pack = ADDON ? cleanPack(GENERIC).pack : null;
/** A definition as the panel makes it, then lanes, sections and zones changed. Lengths in `sec` and `zone` are in the drawing's unit. */
function define(S, type, { lanes = {}, sec = {}, secs = {}, zone = {}, beyond = 0, roads = ['a1', 'a2'], ...rest } = {}) {
  const u = S.civil.units(), k = S.civil.metersPerUnit(), preset = startSet(pack, u, k), T = typeOf(type), LEN = (o) => Object.fromEntries(Object.entries(o).map(([q, v]) => [q, q === 'slope' || q === 'curve' || q === 'flat' ? v : v * k]));
  let def = newDefinition({ type, name: 'X1', roads, preset, pack, frame: S.civil.frame() });
  const r = S.civil.trial((tx) => EN.resolve(tx, t, def, T, preset, k));
  if (r.ok) def = r.value.def;
  for (const a of def.approaches) { Object.assign(a.lanes, lanes[a.key] || {}); Object.assign(a.section, LEN(sec), LEN(secs[a.key] || {})); }
  for (const z of def.zones) Object.assign(z, LEN(zone));
  return { ...def, beyond: beyond * k, ...rest };
}
const builder = (S, def) => (tx) => EN.build(tx, t, def, typeOf(def.type), startSet(pack, S.civil.units(), S.civil.metersPerUnit()), { traffic: S.civil.traffic() || 'right', k: S.civil.metersPerUnit() });
const create = (S, def, opt) => S.civil.change('Intersection', builder(S, def), opt);
const edgeOf = (p) => { const g = p.state.featureGroups[0], X = p.ixParts(g); return { X, ring: X.extra.find((f) => f.id === X.edge)?.pts || null }; };
const areaOf = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
/** The offset (from the main or side centerline) of the edge at a station: what the drawing really has there. */
const offAt = (p, name, sta) => { const o = p.state.offsetAlignments.find((x) => x.name === name); return p.offsetAlignment(o).offsetAt(sta); };

section('Curve return, one center: by hand');
{
  const { p } = site();
  p.change('e', (s) => { s.offsetAlignments = [{ id: 'oa1', name: 'M edge', parent: 'a1', hz: [{ sta: 0, off: 12 }], vt: [{ sta: 0, slope: -0.02 }] }, { id: 'oa2', name: 'S edge', parent: 'a2', hz: [{ sta: 0, off: -12 }], vt: [{ sta: 0, slope: 0.02 }] }];
    s.curveReturns = [cleanCurveReturn({ id: 'rt1', name: 'R', a: 'oa1', sa: 'R', b: 'oa2', sb: 'L', kind: 1, r: [25], near: { x: 500, y: 0 } })]; });
  const c = p.curveReturn(p.state.curveReturns[0]);
  ok(c.ok, 'it builds', c.errors);
  // main edge y = -12, side edge x = 512 (left of a road running south is east): center (537,-37), ends (537,-12) and (512,-37)
  ok(near(c.arcs[0].c.x, 537) && near(c.arcs[0].c.y, -37), 'center (537,-37)', c.arcs[0].c);
  ok(near(c.ends.a.x, 537) && near(c.ends.a.y, -12) && near(c.ends.b.x, 512) && near(c.ends.b.y, -37), 'ends (537,-12) and (512,-37)', c.ends);
  ok(near(c.length, 25 * Math.PI / 2, 1e-6), 'length 25 x pi / 2 = 39.27', c.length);
  ok(near(c.z(c.start), 99.76) && near(c.z(c.end), 99.76), 'both ends at 100 - 12 x 2% = 99.76', [c.z(c.start), c.z(c.end)]);
  p.change('r', (s) => { s.offsetAlignments[0].hz[0].off = 24; });
  ok(near(p.curveReturn(p.state.curveReturns[0]).ends.a.y, -24), 'it follows its line: an edge moved to 24');
  p.undo();
  const bad = p.curveReturn({ ...p.state.curveReturns[0], id: 'rt9', r: [600] });
  ok(!bad.ok && bad.errors.length === 1, 'a radius that runs past the road is refused in words: ' + bad.errors[0]);
}
section('Curve return, two and three centers');
{
  const { p } = site();
  p.change('e', (s) => { s.offsetAlignments = [{ id: 'oa1', name: 'M edge', parent: 'a1', hz: [{ sta: 0, off: 12 }] }, { id: 'oa2', name: 'S edge', parent: 'a2', hz: [{ sta: 0, off: -12 }] }]; });
  for (const [kind, r, o] of [[2, [75, 25], [3]], [3, [75, 25, 75], [3, 3]]]) {
    const c = p.curveReturn(cleanCurveReturn({ id: 'rt' + kind, name: 'R', a: 'oa1', sa: 'R', b: 'oa2', sb: 'L', kind, r, o, near: { x: 500, y: 0 } })), E = c.al?.elements || [];
    ok(c.ok && E.length === kind, kind + ' arcs', c.errors);
    ok(near(E.reduce((s, e) => s + e.delta, 0), Math.PI / 2, 1e-7), 'they turn 90 degrees in all');
    ok(E.every((e, i) => !i || (near(e.p0.x, E[i - 1].p1.x, 1e-7) && near(e.p0.y, E[i - 1].p1.y, 1e-7) && near(Math.cos(e.dirIn - E[i - 1].dirOut), 1, 1e-10))), 'each arc starts where the last one ends, in the same direction');
    ok(near(c.ends.a.y, -12) && near(c.ends.b.x, 512) && near(Math.abs(Math.cos(E[0].dirIn)), 1, 1e-9) && near(Math.abs(Math.sin(E[kind - 1].dirOut)), 1, 1e-9), 'tangent to both lines at its ends');
    // foot of the tight center: 12+25+3 below; the flat arc starts sqrt(50^2 - 47^2) farther
    ok(near(c.ends.a.x, 512 + 25 + (kind === 3 ? 3 : 0) + Math.sqrt(50 ** 2 - 47 ** 2), 1e-6), 'the flat curve starts at the station worked by hand', c.ends.a.x);
  }
}
if (!ADDON) {
  console.log('\n  note addons/intersections (the Intersections add-on) is not here (a one-app clone). Skipped: every check of an intersection the add-on builds (tee, crossing, any number of approaches, lanes, driving on the left, meters, skew, widths, rebuild, horizontal only, errors, feature templates and islands, types and packs)');
  console.log('\n' + pass + ' passed, ' + fail + ' failed (all that needs no add-on)');
  process.exit(fail ? 1 : 0);
}
const RIGHT = { traffic: 'right' }, A0 = (w, r) => (w * 2 + 2 * r) * 2 * w + 2 * w * r + 2 * (r * r - Math.PI * r * r / 4);   // tee, lanes w, radius r, nothing past the curves
section('Tee, one lane each way, driving on the right');
{
  const S = site(), { p } = S, r = create(S, define(S, 'tee', RIGHT));
  ok(r.ok, 'built', r.errors);
  const { ring } = edgeOf(p), st = p.state;
  ok(st.offsetAlignments.length === 5 && st.curveReturns.length === 2 && st.featureGroups.length === 1 && st.features.length === 6, '5 edges, 2 returns, 6 ruled lines, 1 corridor', [st.offsetAlignments.length, st.curveReturns.length, st.features.length]);
  // x 463..537, y +12..-37: 74 x 24 + 24 x 25 + 2 corners of 25 x 25 less a quarter circle (the quarter circle is drawn in chords: a little more area)
  const A = A0(12, 25);
  ok(ring && near(areaOf(ring), A, 1), 'the edge encloses ' + A.toFixed(1) + ' sq ft: ' + (ring && areaOf(ring).toFixed(1)));
  const B = p.groupBuilt(st.featureGroups[0]);
  ok(B.surface && !B.problems.length && near(B.stats.area2d, areaOf(ring), 0.01), 'it makes a surface that fills the edge and nothing more', [B.problems, B.stats?.area2d]);
  ok(near(B.surface.elevationAt(500, 0), 100, 1e-6) && near(B.surface.elevationAt(470, 11.999), 99.76, 1e-3) && near(B.surface.elevationAt(470, 6), 99.88, 1e-3), 'crown 100, far edge 99.76, half way 99.88');
  p.undo();
  ok(!(p.state.featureGroups || []).length && !(p.state.curveReturns || []).length && !(p.state.offsetAlignments || []).length && !p.state.features.length, 'one undo takes all of it back');
  p.redo(); ok(p.state.featureGroups.length === 1 && edgeOf(p).ring, 'redo brings it back');
}
section('It follows a change without the add-on');
{
  const S = site(), { p } = S; create(S, define(S, 'tee', RIGHT));
  const xs = () => p.state.features.map((x) => x.pts[0].x), n0 = p.undoStack.length, def0 = JSON.stringify(p.state.featureGroups[0].def);
  p.change('radius', (s) => { for (const r of s.curveReturns) r.r = [40]; });
  ok(near(areaOf(edgeOf(p).ring), A0(12, 40), 1.5) && xs().some((x) => near(x, 448)) && p.undoStack.length === n0 + 1, 'radius 25 to 40: the edge and the ruled lines follow, in the same undo step', [areaOf(edgeOf(p).ring), A0(12, 40)]);
  ok(JSON.stringify(p.state.featureGroups[0].def) === def0, 'the definition is not touched');
  p.undo(); ok(xs().some((x) => near(x, 463)), 'undo puts the ruled lines back too');
  p.change('move', (s) => { for (const q of s.alignments[1].pis) q.x += 50; });
  ok(near(areaOf(edgeOf(p).ring), A0(12, 25), 1) && xs().some((x) => near(x, 513)), 'the side road moved 50: all of it moved', [areaOf(edgeOf(p).ring), xs()]);
  const o = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))), back = o.project || o;
  ok(near(areaOf(edgeOf(back).ring), areaOf(edgeOf(p).ring)) && back.state.features.every((x) => x.ruled) && JSON.stringify(back.state.featureGroups[0].def) === JSON.stringify(p.state.featureGroups[0].def), 'saved and opened again: the same, definition word for word');
}
section('Uneven lanes on every approach');
{
  const S = site(), { p } = S;
  // A comes in from the west; the side road is south, on its right. B from the east turns left. bay 100, taper 75, merge 120
  const def = define(S, 'tee', { ...RIGHT, lanes: { A: { thru: 2, right: 1, out: 1 }, B: { thru: 1, left: 2, out: 2 }, C: { thru: 0, left: 2, right: 1, out: 2 } } }), r = create(S, def);
  ok(r.ok, 'built', r.errors);
  if (r.ok) {
  ok(near(offAt(p, 'X1 edge A right', 440), 36) && near(offAt(p, 'X1 edge A right', 100), 24), 'A, 2 through + 1 right: 36 ft at the crossing, 24 before the bay');
  ok(near(offAt(p, 'X1 edge AB left', 540), -36) && near(offAt(p, 'X1 edge AB left', 990), -12) && near(offAt(p, 'X1 edge AB left', 470), -36) && near(offAt(p, 'X1 edge AB left', 100), -12), 'B, 1 through + 2 left: 36 ft at and past the crossing, 12 before the bay and after the merge taper');
  ok(near(offAt(p, 'X1 edge B right', 560), 24), 'B leaving with 2 lanes: 24 ft');
  ok(near(offAt(p, 'X1 edge C left', 40), -36) && near(offAt(p, 'X1 edge C left', 390), -12) && near(offAt(p, 'X1 edge C right', 40), 24), 'C, 2 left + 1 right in: 36 ft; 2 out: 24 ft');
  const names = p.state.offsetAlignments.map((x) => x.name), T = (n) => p.offsetAlignment(p.state.offsetAlignments.find((x) => x.name === n));
  ok(names.filter((n) => /turn lane/.test(n)).length === 6, 'six turn lanes, each its own alignment', names.filter((n) => /turn lane/.test(n)));
  ok(near(T('X1 left-turn lane B2').offsetAt(600), -18) && near(T('X1 right-turn lane A1').offsetAt(430), 30) && near(T('X1 left-turn lane B2').end - T('X1 left-turn lane B2').start, 100, 1e-6), 'the second left-turn lane of B runs 18 ft from the centerline for the 100 ft of its bay', [T('X1 left-turn lane B2').offsetAt(600), T('X1 right-turn lane A1').offsetAt(430)]);
  const { ring, X } = edgeOf(p), B = p.groupBuilt(p.state.featureGroups[0]);
  ok(ring && !X.problems.length && B.surface && near(B.stats.area2d, areaOf(ring), 0.05), 'the edge closes with the bays inside and the surface fills it');
  const maxX = () => Math.max(...edgeOf(p).ring.map((q) => q.x)); ok(near(maxX(), 736, 1e-3), 'B ends at 561 + bay 100 + taper 75 = 736', maxX());
  p.change('move', (s) => { for (const q of s.alignments[1].pis) q.x += 20; });
  ok(near(offAt(p, 'X1 edge A right', 460), 36) && near(maxX(), 756, 1e-3), 'move the side road 20: bays and tapers go with it', maxX()); }
}
section('Driving on the left');
{
  const S = site(), { p } = S; S.civil.setTraffic('left');
  const r = create(S, define(S, 'tee', { lanes: { A: { thru: 1, right: 1 }, B: { thru: 1, left: 1 }, C: { thru: 1, left: 1 } } }));
  ok(r.ok && p.state.featureGroups[0].about.traffic === 'left', 'built from the project\'s setting', r.errors);
  if (r.ok) {
  ok(near(offAt(p, 'X1 edge AB left', 460), -24) && near(offAt(p, 'X1 edge AB left', 536), -24), 'A comes in on the north half: through + right-turn bay = 24 ft there, kept past the crossing');
  ok(near(offAt(p, 'X1 edge B right', 545), 24) && near(offAt(p, 'X1 edge B right', 900), 12), 'B comes in on the south half: through + left-turn bay along the curb = 24 ft');
  ok(near(offAt(p, 'X1 edge A right', 440), 12), 'A leaves on the south half: 12 ft');
  ok(near(offAt(p, 'X1 edge C right', 50), 24) && near(offAt(p, 'X1 edge C left', 50), -12), 'C comes in on the west half: 24 ft; leaves on the east: 12 ft');
  ok(edgeOf(p).ring && p.groupBuilt(p.state.featureGroups[0]).surface, 'the edge closes and makes a surface'); }
  const o = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))); ok((o.project || o).state.traffic === 'left', 'the project file keeps the side');
  const a = site(), b = site({ side: [[500, 0], [500, 400]] });
  create(a, define(a, 'tee', { traffic: 'right', lanes: { A: { thru: 2, right: 1 }, B: { left: 1, out: 2 }, C: { thru: 0, left: 2, right: 1 } } }));
  create(b, define(b, 'tee', { traffic: 'left', lanes: { A: { thru: 2, left: 1 }, B: { right: 1, out: 2 }, C: { thru: 0, left: 1, right: 2 } } }));
  ok(near(areaOf(edgeOf(a.p).ring), areaOf(edgeOf(b.p).ring), 1e-6), 'a right-hand tee and its mirror image on the left enclose the same area', [areaOf(edgeOf(a.p).ring), areaOf(edgeOf(b.p).ring)]);
}
section('Meters, a road drawn toward the crossing, skew, grades');
{
  const S = site({ units: 'm', side: [[560, -200], [500, 0]], zm: [100, 110], zs: [102, 105.3] }), { p } = S, def = define(S, 'tee', { ...RIGHT, beyond: 10 });
  ok(near(def.approaches[0].section.lane, 3.5) && near(def.zones[0].radius, 8), 'metric starting values: lane 3.5, radius 8');
  const r = create(S, def); ok(r.ok, 'built', r.errors);
  if (r.ok) {
  ok(r.notes.some((n) => n.includes('0.30 m')), 'the side road ends 0.30 off the main road: eased, and said so', r.notes);
  const B = p.groupBuilt(p.state.featureGroups[0]); ok(B.surface && near(B.surface.elevationAt(500, 0), 105, 1e-4), 'they meet at the main road: 105.00', B.problems);
  ok(near(r.value.angle, Math.atan2(200, 60) * 180 / Math.PI, 1e-6), 'crossing angle 73.30 degrees', r.value.angle); }
}
section('Stop at the edge of the first road');
{
  const S = site(), { p } = S, r = create(S, define(S, 'tee', { ...RIGHT, model: 'edge' })); ok(r.ok, 'built', r.errors);
  if (r.ok) { const A = 24 * 25 + 2 * (625 - Math.PI * 625 / 4); ok(near(areaOf(edgeOf(p).ring), A, 1), 'only the side road and its corners: ' + A.toFixed(1) + ' sq ft', areaOf(edgeOf(p).ring)); }
  const T = site(), q = create(T, define(T, 'tee', { ...RIGHT, model: 'edge', lanes: { A: { right: 1 } } })); ok(q.ok, 'with a right-turn bay', q.errors);
  if (q.ok) { const B = T.p.groupBuilt(T.p.state.featureGroups[0]), R = edgeOf(T.p).ring; ok(B.surface && near(B.stats.area2d, areaOf(R), 0.05) && near(Math.min(...R.map((x) => x.x)), 500 - 37 - 175, 1e-3), 'the bay and its taper belong to the intersection', Math.min(...R.map((x) => x.x))); }
}
section('Two roads that cross, uneven lanes, both sides of the road, skewed');
for (const drive of ['right', 'left']) for (const dx of [0, 150]) {
  const S = site({ side: [[500 - dx, 400], [500 + dx, -400]] }), { p } = S;
  const r = create(S, define(S, 'cross', { traffic: drive, beyond: 20, lanes: { A: { thru: 2, left: 1, right: 1 }, B: { out: 2 }, C: { left: 1 }, D: { right: 2 } } }));
  ok(r.ok, drive + ', ' + (dx ? 'skewed' : 'square') + ': built', r.errors);
  if (!r.ok) continue;
  const inA = drive === 'right' ? 'right' : 'left', s = inA === 'right' ? 1 : -1;
  ok(near(offAt(p, 'X1 edge A ' + inA, 420), 48 * s) && near(offAt(p, 'X1 edge A ' + inA, 50), 24 * s), 'A, 2 through + 1 left + 1 right: 48 ft, 24 before the bays');
  ok(near(offAt(p, 'X1 edge B ' + inA, 545), 36 * s) && near(offAt(p, 'X1 edge B ' + inA, 990), 24 * s), 'B leaving: A\'s 2 lanes keep their line (36), then 24', offAt(p, 'X1 edge B ' + inA, 545));
  const ring = edgeOf(p).ring, B = p.groupBuilt(p.state.featureGroups[0]); ok(ring && B.surface && near(B.stats.area2d, areaOf(ring), 0.05) && p.state.curveReturns.length === 4, 'four returns; the edge closes and the surface fills it', [B.problems, B.stats?.area2d, ring && areaOf(ring)]);
}
section('Any number of approaches');
{
  const roads = (S, L) => S.p.change('r', (s) => { s.alignments = L.map(([x0, y0, x1, y1], i) => ({ id: 'a' + (i + 1), name: 'Road ' + (i + 1), pis: [{ x: x0, y: y0 }, { x: x1, y: y1 }], start: 0, pvis: [{ sta: 0, z: 100 }, { sta: Math.hypot(x1 - x0, y1 - y0), z: 100 }] })); });
  const at = (deg, r) => [500 + r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
  const Y = site(); roads(Y, [90, 210, 330].map((d) => [500, 0, ...at(d, 400)]));
  let r = create(Y, define(Y, 'multi', { ...RIGHT, beyond: 20, roads: ['a1', 'a2', 'a3'], lanes: { B: { left: 1 } } }));
  ok(r.ok && Y.p.state.curveReturns.length === 3 && edgeOf(Y.p).ring && Y.p.groupBuilt(Y.p.state.featureGroups[0]).surface, 'a Y of three roads at 120 degrees: 3 curb returns, an edge, a surface', r.errors);
  const F = site(); roads(F, [[100, 0, 900, 0], [...at(60, 400), ...at(240, 400)], [500, 0, ...at(120, 400)]]);
  r = create(F, define(F, 'multi', { ...RIGHT, beyond: 20, roads: ['a1', 'a2', 'a3'] }));
  ok(r.ok && F.p.state.curveReturns.length === 5 && r.value.approaches.length === 5 && F.p.groupBuilt(F.p.state.featureGroups[0]).surface, 'five approaches: 5 connection zones, a surface', r.errors);
  const O = site(); roads(O, [[100, 0, 900, 0], [500, 0, 500, 400], [600, 0, 700, -400]]);
  r = create(O, define(O, 'multi', { ...RIGHT, roads: ['a1', 'a2', 'a3'] })); ok(!r.ok, 'roads that miss the point are refused: ' + r.errors[0]);
}
section('Gutter, curb, sidewalk, shoulder, median; widths of its own on each approach');
{
  const S = site(), { p } = S, r = create(S, define(S, 'tee', { ...RIGHT, beyond: 30, sec: { gutter: 1.5, curb: 0.5, walk: 5 }, secs: { C: { median: 6, lane: 11, shoulder: 4 } } }));
  ok(r.ok, 'built', r.errors);
  if (r.ok) {
  ok(near(offAt(p, 'X1 edge C left', 60), -(3 + 11 + 4)) && near(offAt(p, 'X1 edge A right', 440), 12), 'C: half median 3 + lane 11 + shoulder 4 = 18; A stays 12', offAt(p, 'X1 edge C left', 60));
  ok(near(offAt(p, 'X1 sidewalk C left', 60), -25) && near(offAt(p, 'X1 gutter A right', 440), 13.5) && near(offAt(p, 'X1 curb A right', 440), 14), 'gutter 1.5, curb 0.5 and sidewalk 5 behind the edge: 25 on C, 13.5 and 14 on A');
  const rt = (n) => p.curveReturn(p.state.curveReturns.find((x) => x.name === n)); ok(near(rt('X1 sidewalk return Z1').arcs[0].r, 18) && near(rt('X1 sidewalk return Z1').arcs[0].c.x, rt('X1 return Z1').arcs[0].c.x, 1e-6), 'their curves share the center of the curb return: radius 25 - 7 = 18');
  ok(p.state.featureGroups[0].members.some((m) => m.plan) && near(p.groupBuilt(p.state.featureGroups[0]).stats.area2d, areaOf(edgeOf(p).ring), 0.05), 'they are listed with the intersection and are not part of its surface'); }
}
section('Rebuild: the same objects, changes by hand kept');
{
  const S = site(), { p } = S, d0 = define(S, 'tee', { ...RIGHT, beyond: 30, lanes: { A: { right: 1 } } }), r = create(S, d0), ids = () => Object.fromEntries(Object.entries(p.state.featureGroups[0].def.made)), a = ids();
  p.change('hand', (s) => { const e = s.offsetAlignments.find((x) => x.name === 'X1 edge AB left'); e.name = 'North edge'; e.es = 'Curb top back'; s.featureGroups[0].members.push({ kind: 'line', id: 'f990' }); s.features.push({ id: 'f990', name: 'Extra', closed: false, use: 'off', pts: [{ x: 490, y: 0, z: 100 }, { x: 510, y: 5, z: 100 }] }); });
  const ed = S.civil.edits(r.corridor); ok(ed['edge:AB:L']?.name === 'North edge' && ed['edge:AB:L']?.es === 'Curb top back' && Object.keys(ed).length === 1, 'changes by hand are found', ed);
  const d1 = S.civil.corridors()[0].def; d1.approaches.find((q) => q.key === 'A').lanes.right = 0; d1.approaches.find((q) => q.key === 'B').lanes.left = 1;
  const n = p.undoStack.length, q = create(S, d1, { corridor: r.corridor, over: ed }), b = ids();
  ok(q.ok && p.undoStack.length === n + 1, 'built again in one step', q.errors);
  ok(Object.keys(b).filter((k) => a[k]).every((k) => a[k] === b[k]) && !('turn:A:right:1' in b) && 'turn:B:left:1' in b, 'every object that is still built keeps its id; one turn lane went, one came');
  ok(!p.state.offsetAlignments.some((x) => x.id === a['turn:A:right:1']) && p.state.offsetAlignments.some((x) => x.name === 'North edge' && x.es === 'Curb top back'), 'the removed one is gone; the name and style given by hand stay');
  ok(p.state.featureGroups[0].members.some((m) => m.id === 'f990') && p.state.featureGroups.length === 1, 'a line the person added to the corridor stays in it');
  S.civil.release(r.corridor, 'release'); ok(!p.state.featureGroups[0].def && edgeOf(p).ring && p.state.curveReturns.length === 2, 'released: the parts stay, the definition is gone'); p.undo();
  S.civil.erase(r.corridor, 'erase'); ok(!p.state.featureGroups.length && !p.state.curveReturns.length && !p.state.offsetAlignments.length && p.state.features.length === 1, 'deleted with its parts; the person\'s own line stays');
}
section('Horizontal only, and a line made into a road');
{
  const S = site(), { p } = S; p.change('x', (s) => { s.alignments.pop(); s.features.push({ id: 'f800', name: 'Lane line', closed: false, use: 'off', pts: [{ x: 500, y: 0, z: 0 }, { x: 500, y: -400, z: 0 }] }); });
  const r = create(S, define(S, 'tee', { ...RIGHT, beyond: 30, roads: ['a1', 'f800'], approaches: [], zones: [] }));
  ok(r.ok && r.plan && p.state.alignments.length === 2 && p.state.featureGroups[0].plan && p.state.featureGroups[0].on === false, 'a line becomes an alignment; without a profile the intersection is horizontal only', r.errors);
  ok(edgeOf(p).ring && r.notes.length > 0, 'it still has its edge, and it says why there is no surface: ' + r.notes[0]);
  if (r.ok) { const id = p.state.alignments[1].id; p.change('profile', (s) => { s.alignments[1].pvis = [{ sta: 0, z: 100 }, { sta: 400, z: 98 }]; }); const q = create(S, S.civil.corridors()[0].def, { corridor: r.corridor }); ok(q.ok && !p.state.featureGroups[0].plan && p.state.featureGroups[0].on && p.groupBuilt(p.state.featureGroups[0]).surface, 'draw the profile and rebuild: it has a surface', [q.errors, id]); }
}
section('Errors change nothing');
{
  const file = (p) => JSON.stringify({ ...p.toJSON(), saved: 0 });
  const say = (S, type, v, what) => { const d = define(S, type, v), n = S.p.undoStack.length, before = file(S.p), r = create(S, d); ok(!r.ok && r.errors[0] && S.p.undoStack.length === n && file(S.p) === before, what + ': ' + r.errors[0]); };
  say(site({ side: [[500, -200], [500, -400]] }), 'tee', RIGHT, 'roads that do not meet');
  say(site(), 'tee', { ...RIGHT, roads: ['a1', 'a1'] }, 'the same road twice');
  say(site(), 'tee', { ...RIGHT, sec: { bay: 2000 }, lanes: { A: { right: 1 } } }, 'a bay longer than the road');
  say(site({ side: [[500, 300], [500, -400]] }), 'tee', RIGHT, 'a tee where the road runs through');
  say(site(), 'cross', RIGHT, 'a crossing where the road ends');
  say(site({ side: [[500, 0], [900, -60]] }), 'tee', RIGHT, 'too flat an angle');
  say(site(), 'tee', { ...RIGHT, sec: { walk: 30 } }, 'a sidewalk wider than the radius');
  say(site(), 'tee', { ...RIGHT, lanes: { C: { thru: 0 } } }, 'no lane in');
}
section('Feature templates and islands');
{
  const S = site(), { p } = S; create(S, define(S, 'tee', { ...RIGHT, beyond: 30 }));
  const { exampleTemplates, cleanTemplate } = await imp('templates.js'), ex = exampleTemplates('ft').find((x) => x.kind === 'end' || x.kind === 'pavement');
  p.change('ft', (s) => { (s.templates ||= []).push({ ...cleanTemplate(ex, 'ft'), id: 'tp900' }); s.featureTemplates = [{ id: 'ft901', name: 'Curb', line: s.curveReturns[0].id, tpl: 'tp900', side: 'both', on: true }, { id: 'ft902', name: 'Curb 2', line: s.offsetAlignments[0].id, tpl: 'tp900', side: 'both', on: true }]; });
  const rig = p.state.featureTemplates.map((x) => p.featureTemplateRig(x));
  ok(rig[0] && !rig[0].error && near(rig[0].length ?? 0, 25 * Math.PI / 2, 1e-6), 'a feature template runs along a curve return: 39.27 ft', rig[0] && Object.keys(rig[0]));
  ok(rig[1] && !rig[1].error && rig[1].length > 20, 'and along an offset alignment', rig[1] && JSON.stringify(rig[1]).slice(0, 300));
  const G = () => p.groupBuilt(p.state.featureGroups[0]).stats.area2d, a0 = G();
  p.change('island', (s) => { s.features.push({ id: 'f950', name: 'Island', closed: true, use: 'off', daylight: false, cut: 2, fill: 3, pts: [[495, -22], [505, -22], [505, -32], [495, -32]].map(([x, y]) => ({ x, y, z: 100 })) }); s.featureGroups[0].holes = ['f950']; });
  ok(near(a0 - G(), 100, 0.01), 'an island 10 x 10 takes 100 sq ft out', a0 - G());
}
section('Types, turns that exist, packs');
{
  ok(TYPES.map((x) => x.id).join() .startsWith('tee,cross,multi,culdesac,knuckle') && TYPES.every((x) => 'type.' + x.id in LANG), 'every type offered has a name');
  const S = site(), ring = S.civil.trial((tx) => EN.resolve(tx, t, define(S, 'tee'), typeOf('tee'), startSet(pack, 'ft', MPU), MPU)).value.ring;
  ok(JSON.stringify([turnsOf(ring, 'A'), turnsOf(ring, 'B'), turnsOf(ring, 'C')]) === JSON.stringify([{ left: false, right: true, thru: true }, { left: true, right: false, thru: true }, { left: true, right: true, thru: false }]), 'a tee: only right turns from A, only left turns from B, both from C');
  ok(cleanPack(GENERIC).error === null && !('status' in GENERIC) && !!cleanPack(GENERIC).pack.source && /Designer is responsible for confirming values\./.test(fs.readFileSync(new URL('../public_html/assets/apps/civilcraft/dev/addons/intersections/lang/en.json', import.meta.url), 'utf8')), 'the pack that ships names its source; the panel has the standard disclaimer');
  ok(cleanPack({ ...GENERIC, sets: { m: { lane: -1, radius: 8 } } }).error === 'value' && cleanPack({ a: 1 }).error === 'format', 'a bad pack is refused');
  const only = cleanPack({ ...GENERIC, id: 'mine', sets: { m: { lane: 3.65, radius: 10 } } }).pack; ok(near(startSet(only, 'ft', MPU).lane / MPU, 12, 1e-9), 'a pack in meters gives a drawing in feet round values: 3.65 m is 12 ft');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
