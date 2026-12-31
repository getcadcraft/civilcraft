#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-intersections-eng.mjs — intersections round 2 lane E: grading modes, design checks, swept paths, sight triangles,
 * quantities, packs. DOM-free.   node bin/test-civilcraft-intersections-eng.mjs [--build dev]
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

const { gradingOf } = await addon('grading.js');
const { runChecks, ruleOf } = await addon('checks.js');
const { movements, pathOf, clearance } = await addon('sweep.js');
const { sightOf, triangles } = await addon('sight.js');
const { quantities, csv } = await addon('quantities.js');
const PK = await addon('pack-store.js');
const RIGHT = { traffic: 'right' };
const surf = (S) => S.p.groupBuilt(S.p.state.featureGroups[0]);
const z = (S, x, y) => surf(S).surface.elevationAt(x, y);
const made = (S) => S.p.state.featureGroups[0].def.made;

section('What the checks stand on, without the add-on: the app\'s vehicles, a sweep and the ground (api.civil)');
{
  const S = site({ zs: [100, 116] }), cars = S.civil.vehicles(), car = cars.find((q) => q.key === 'car'), way = [0, 100, 200].map((x) => ({ x, y: -6 }));
  ok(['car', 'semi'].every((k) => cars.some((q) => q.key === k)), 'the two vehicles the checks use are there', cars.map((q) => q.key));
  // straight along y = -6 with a track of 6 ft: every wheel runs on y = -3 or y = -9
  const w = Object.values(S.civil.sweep(car, way).wheels).flat(3).filter((q) => Number.isFinite(q?.y));
  ok(w.length > 20 && w.every((q) => near(Math.abs(q.y + 6), 3, 1e-6)), 'a car in a 12 ft lane, straight on: its wheels 3 ft either side of the path', [w.length, w[0]]);
  ok(near(S.civil.line('a2').elevationAt(10), 100.4) && S.civil.groundZ(500, 0) === null, 'the side road\'s own profile 10 ft down it: 100 + 10 x 4% = 100.40; no survey, no ground');
  const n = S.p.undoStack.length, id = S.civil.addSwept('s', 'S1', car, way);
  ok(id && S.p.state.swept.length === 1 && S.p.state.swept[0].id === id && S.p.undoStack.length === n + 1, 'a swept path is added to the drawing in one step');
}
if (!ADDON) {
  console.log('\n  note addons/intersections (the Intersections add-on) is not here (a one-app clone). Skipped: grading modes, design checks, vehicle movements, sight triangles, quantities and packs (every one asks the add-on)');
  console.log('\n' + pass + ' passed, ' + fail + ' failed (all that needs no add-on)');
  process.exit(fail ? 1 : 0);
}
section('Grading modes: main road level at 100, side road rising away from it at 4%');
{
  const opt = { zs: [100, 116] };   // side road: 100 at the crossing, 116 400 ft out
  const G = (mode, more = {}) => { const S = site(opt), r = create(S, define(S, 'tee', { ...RIGHT, grading: { mode, blend: 50 * MPU, ...more } })); return { S, r }; };
  const all = G('all'); ok(all.r.ok, 'all crowns kept: built', all.r.errors);
  ok(near(z(all.S, 500, -10), 100.4, 1e-2), 'all crowns: 10 ft down the side road, inside the main pavement, its own profile holds (100.40)', z(all.S, 500, -10));
  const first = G('first'); ok(first.r.ok, 'first crown kept: built', first.r.errors);
  if (first.r.ok) {
    ok(near(z(first.S, 500, -10), 99.8, 1e-2), 'first crown: the same place follows the main cross slope, 100 - 10 x 2% = 99.80', z(first.S, 500, -10));
    ok(near(z(first.S, 500, -12), 99.76, 1e-2), 'at the main edge 99.76', z(first.S, 500, -12));
    ok(near(z(first.S, 500, -80), 103.2, 2e-2), 'past the transition the side road is on its own profile (103.20 at 80 ft)', z(first.S, 500, -80));
    ok(!('crown:0' in made(first.S)) && 'crown:1' in made(first.S), 'the side road got a crown line; the first road keeps its own');
    ok(surf(first.S).surface && !surf(first.S).problems.length, 'the surface builds');
  }
  const plane = G('plane'); ok(plane.r.ok, 'plane: built', plane.r.errors);
  if (plane.r.ok) {
    // plane through (500,0,100): main grade 0 along x, side grade +4% going south
    ok(near(z(plane.S, 470, 6), 100 - 6 * 0.04, 2e-2) && near(z(plane.S, 500, -20), 100.8, 2e-2) && near(z(plane.S, 525, 0), 100, 2e-2), 'plane: the pavement inside the returns lies on z = 100 - 0.04 y', [z(plane.S, 470, 6), z(plane.S, 500, -20), z(plane.S, 525, 0)]);
  }
  const P = { leg: 'A', d: 0, off: 0, z: 100.5 * MPU };
  const pts = G('points', { points: [P] }); ok(pts.r.ok, 'control points: built', pts.r.errors);
  if (pts.r.ok) {
    ok(near(z(pts.S, 500, 0), 100.5, 1e-3), 'the crossing is at the given 100.50', z(pts.S, 500, 0));
    ok(near(z(pts.S, 500, -80), 103.2, 2e-2), 'far out nothing changed (103.20 at 80 ft)', z(pts.S, 500, -80));
  }
  const far = G('points', { points: [{ ...P, d: 150 * MPU }] }); ok(!far.r.ok, 'a control point far outside is refused: ' + far.r.errors[0]);

  // changed afterwards: the same objects, back again
  if (first.r.ok && all.r.ok) {
    const S = all.S, id = all.r.corridor, was = { ...made(S) }, d = S.civil.corridors()[0].def;
    let q = create(S, { ...d, grading: { mode: 'first', blend: 50 * MPU } }, { corridor: id });
    ok(q.ok && near(z(S, 500, -10), 99.8, 1e-2) && Object.keys(was).filter((k) => k in made(S)).every((k) => made(S)[k] === was[k]), 'changed to first-crown afterwards: graded, the same objects', q.errors);
    ok(S.civil.corridors()[0].changed === false && !Object.keys(S.civil.edits(id)).length, 'grading is not read back as a change by hand', S.civil.edits(id));
    q = create(S, { ...d, grading: { mode: 'all' } }, { corridor: id });
    ok(q.ok && near(z(S, 500, -10), 100.4, 1e-2) && !('crown:1' in made(S)) && !S.p.state.offsetAlignments.some((o) => (o.vt || []).some((x) => 'z' in x)), 'and back: elevations and the crown line are gone', q.errors);
  }
  if (plane.r.ok) {
    const o = Project.fromJSON(JSON.parse(JSON.stringify(plane.S.p.toJSON()))), back = o.project || o;
    ok(near(back.groupBuilt(back.state.featureGroups[0]).surface.elevationAt(500, -20), 100.8, 2e-2), 'saved and opened without the add-on: the graded elevations stay');
  }
  const L = G('first', {}); const prof = L.S.p.lineRef(made(L.S)['edge:C:L']);
  ok(prof && prof.profile && prof.ok, 'the graded edge still has a profile to view');
}

const built = (opt = {}, d = {}) => {
  const S = site(opt), def = define(S, 'tee', { ...RIGHT, beyond: 60, ...d }), r = create(S, def);
  const val = S.civil.trial(builder(S, S.civil.corridors()[0].def), { corridor: r.corridor }).value;
  val.zones = val.zones.map((q) => ({ ...q, radiusU: q.radius / MPU }));
  return { S, r, def: S.civil.corridors()[0].def, val, A: S.civil.analysis(r.corridor) };
};
const elev = (S) => (line, sta) => S.civil.line(line).elevationAt(sta);
const run = (b, pk = pack, extra = {}) => runChecks({ def: b.def, value: b.val, analysis: b.A, pack: pk, k: MPU, unit: 'ft', elevation: elev(b.S), sweeps: [], sight: [], sightSource: 'x', ...extra });

section('Design checks');
{
  const b = built(); const R = run(b), by = (id) => R.find((q) => q.id === id);
  ok(by('closed').status === 'pass' && by('surface').status === 'pass' && by('current').status === 'pass', 'drawing checks pass');
  ok(by('radius:Z1').status === 'pass' && near(by('radius:Z1').value, 25 * MPU, 1e-9) && near(by('radius:Z1').limit.min, 20 * MPU, 1e-9) && /Illustrative/.test(by('radius:Z1').source), 'radius 25 ft passes the illustrative 20 ft, with its source', by('radius:Z1'));
  ok(by('lane:A').status === 'pass', 'a 12 ft lane meets "at most 12 ft" in a survey-foot drawing', by('lane:A'));
  ok(by('skew').status === 'pass' && near(by('skew').value, 0, 1e-6), 'square crossing: 0 degrees away from 90');
  ok(by('vehicle').status === 'nc' && by('sight').status === 'nc' && by('access').status === 'nc', 'no vehicle, no speed, no ramps: not checked');
  const tight = built({}, { zone: { radius: 15 } }), T = run(tight);
  ok(T.find((q) => q.id === 'radius:Z1').status === 'warn', 'radius 15 ft: a warning against a recommended limit');
  const must = cleanPack({ format: 'cadcraft-intersection-pack', version: 1, id: 'office', name: 'Office', sets: { ft: { lane: 12, radius: 25 } }, checks: { radius: { min: 6.096, level: 'mandatory', source: 'Office rule 4' } } }).pack;
  const M = run(tight, must);
  ok(M.find((q) => q.id === 'radius:Z1').status === 'fail' && M.find((q) => q.id === 'radius:Z1').source === 'Office rule 4' && M.find((q) => q.id === 'lane:A').status === 'nc', 'mandatory limit: fail with its source; a pack without a lane limit: not checked');
}
section('Design vehicle');
{
  const b = built({}, { zone: { radius: 50 } }), cars = b.S.civil.vehicles(), by = (k) => cars.find((q) => q.key === k);
  const moves = movements(b.val);
  ok(moves.map((m) => m.id + ':' + m.turn).sort().join() === 'A-B:thru,A-C:right,B-A:thru,B-C:left,C-A:left,C-B:right', 'six movements of a tee, driving on the right', moves.map((m) => m.id + ':' + m.turn));
  const go = (veh, id) => { const m = moves.find((q) => q.id === id), sw = b.S.civil.sweep(by(veh), pathOf(b.val, m, by(veh), 0)); return clearance(b.val, m, b.A.ring, sw); };
  const thru = go('car', 'A-B');
  ok(near(thru.wheels, 12 - 6 - 3, 0.05) && thru.over === 0, 'a car going through in a 12 ft lane, track 6 ft: 3 ft inside the edge', thru);
  const right = go('car', 'A-C'); ok(right.wheels > 0 && right.over < 0.5, 'a car turns right around a 50 ft return on the pavement', right);
  const semi = go('semi', 'A-C'); ok(semi.wheels < right.wheels, 'a semitrailer has less room than a car', [semi, right]);
  const tight = built({}, { zone: { radius: 8 } }), m = movements(tight.val).find((q) => q.id === 'A-C'), sw = tight.S.civil.sweep(by('semi'), pathOf(tight.val, m, by('semi'), 0));
  const c = clearance(tight.val, m, tight.A.ring, sw); ok(c.wheels < 0 || c.over > 0.5, 'a semitrailer at an 8 ft return leaves the pavement or crosses over', c);
  const V = run(tight, pack, { sweeps: [{ move: m, vehicle: 'semi', placeholder: true, result: { ...c, stuck: false } }] }).find((q) => q.id === 'vehicle:A-C');
  ok((V.status === 'fail' || V.status === 'warn') && /placeholder/.test(V.source), 'the check says so and says the size is a placeholder', V);
  const n = b.S.p.undoStack.length, id = b.S.civil.addSwept('s', 'S1', by('car'), pathOf(b.val, moves[0], by('car'), 0));
  ok(id && b.S.p.state.swept.length === 1 && b.S.p.undoStack.length === n + 1, 'a swept path is added to the drawing in one step');
}
section('Sight triangles');
{
  const b = built(), def = { ...b.def, sight: { speed: 20 * 0.44704 } }, S = sightOf(def, pack), T = triangles(b.val, S, (m) => m / MPU, b.S.civil);
  ok(T.length === 2 && T.map((q) => q.look).sort().join() === 'left,right', 'two triangles for the side road', T);
  ok(near(T[0].distance, 20 * 0.44704 * 7.5 / MPU, 1e-6), 'distance = 20 mph x 7.5 s = 220.0 ft', T[0].distance);
  const l = T.find((q) => q.look === 'left'), r = T.find((q) => q.look === 'right');
  ok(l.pts[2].x < 500 && r.pts[2].x > 500 && near(l.pts[2].y, -6, 1e-6) && near(r.pts[2].y, 6, 1e-6), 'driving on the right: traffic from the left in the near lane, from the right in the far one', [l.pts[2], r.pts[2]]);
  ok(near(l.pts[0].y, -(12 + 4.5 / MPU), 1e-6) && l.blocked === null, 'the eye is set back from the edge; with no ground, not checked');
  ok(!triangles(b.val, sightOf(b.def, pack), (m) => m / MPU, b.S.civil).length, 'no speed, no triangle');
  const hill = { line: b.S.civil.line, groundZ: (x) => (x > 420 && x < 430 ? 120 : 99) };
  const H = triangles(b.val, S, (m) => m / MPU, hill);
  ok(H.find((q) => q.look === 'left').blocked && H.find((q) => q.look === 'right').blocked === false, 'a mound blocks the look to the left only');
  const uk = cleanPack(JSON.parse(fs.readFileSync(path.join(APP, 'addons/intersections/packs/uk-dmrb.json'), 'utf8'))).pack, U = sightOf({ sight: { speed: 45 / 3.6 } }, uk);
  const K = triangles(b.val, U, (m) => m / MPU, b.S.civil); ok(near(K[0].need, 70 / MPU, 1e-6), 'the UK pack takes the distance from its table: 45 km/h uses the 50 km/h row, 70 m', K[0]);
  ok(!triangles(b.val, sightOf({ sight: { speed: 150 / 3.6 } }, uk), (m) => m / MPU, b.S.civil).length, 'faster than the table: not checked');
}
section('Quantities');
{
  const b = built({}, { sec: { walk: 5 } }), Q = quantities(b.A, b.val), q = (k) => Q.find((x) => x.key === k)?.value;
  ok(near(q('q.pave'), surf(b.S).stats.area2d, 1e-6) && q('q.edge') > 0 && q('q.walk') > 0 && near(q('q.walkarea'), q('q.walk') * 5, 1e-6), 'areas and lengths', Q);
  ok(q('q.cut') === undefined && q('q.layer') === undefined, 'no ground, no template: no cut, fill or layers');
  ok(csv([['a,b', '=1']]) === '"a,b",\'=1\r\n', 'CSV is quoted and formula-safe');
}
section('Packs');
{
  const ids = ['generic', 'us-wa', 'us-fl', 'us-ca', 'uk-dmrb'], shipped = ids.map((id) => cleanPack(JSON.parse(fs.readFileSync(path.join(APP, 'addons/intersections/packs/' + id + '.json'), 'utf8'))));
  ok(shipped.every((r, i) => r.pack?.id === ids[i]), 'every shipped pack loads', shipped.map((r) => r.error));
  ok(shipped.slice(1).every((r) => Object.values(r.pack.checks).every((c) => /\((US|UK)-\d{3}\)/.test(c.source) && c.level)), 'every cited limit names its source item and level');
  const wa = shipped[1].pack;
  ok(wa.checks.turnLane.turns === 'left' && near(ruleOf(wa, 'storage', 'ft').min, 100 * 0.3048, 1e-9), 'WSDOT: 100 ft storage, for left turns');
  const store = new Map(), mk = () => ({ api: { storage: { get: (k) => store.get(k), set: (k, v) => { store.set(k, JSON.parse(JSON.stringify(v))); return true; } } }, packs: shipped.map((r) => r.pack), builtin: new Set(ids), civil: { corridors: () => [] } });
  const mine = cleanPack({ ...GENERIC, id: 'mine', name: 'Mine' }).pack, a = mk(); PK.loadPacks(a); PK.keepPack(a, mine);
  const c = mk(); PK.loadPacks(c); ok(c.packs.some((p) => p.id === 'mine' && p.checks.radius) && c.kept.has('mine'), 'an imported pack is there again next time, limits and all');
  const S = site(); create(S, { ...define(S, 'tee', RIGHT), pack: PK.packRef(c, mine) });
  const o = Project.fromJSON(JSON.parse(JSON.stringify(S.p.toJSON()))), back = o.project || o;
  const d = { ...mk(), civil: { corridors: () => [{ def: back.state.featureGroups[0].def.data }] } }; store.clear(); PK.loadPacks(d); PK.drawingPacks(d);
  ok(d.packs.some((p) => p.id === 'mine') && !d.kept.has('mine'), 'a browser without it gets it from the project file');
  PK.removePack(c, 'mine'); const e = mk(); PK.loadPacks(e); ok(!c.packs.some((p) => p.id === 'mine') && !e.packs.some((p) => p.id === 'mine'), 'removed stays removed');
  PK.removePack(e, 'us-wa'); ok(e.packs.some((p) => p.id === 'us-wa') && !('data' in PK.packRef(e, wa)), 'a shipped pack cannot be removed and is not copied into drawings');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
