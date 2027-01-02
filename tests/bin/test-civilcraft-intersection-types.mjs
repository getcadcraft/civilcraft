#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-intersection-types.mjs — s-3311, round 2: the Intersections add-on's types that draw themselves (cul-de-sac, knuckle, roundabout,
 * interchanges) and islands, through api.civil. DOM-free.   node bin/test-civilcraft-intersection-types.mjs [--build dev]
 * Expected values are worked out by hand from the widths below: lanes 3.5 m, no shoulder, 2 percent, unless a test says otherwise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev'), read = (f) => JSON.parse(fs.readFileSync(path.join(APP, f), 'utf8')), manifest = read('manifest.json');
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href), AD = 'addons/intersections/';
(await imp('i18n.js')).init({ strings: read('lang/en.json') });
const { Project } = await imp('project.js'), IC = await imp('intersection-corridor.js'), { makeCivilApi } = await imp('addons/civilcraft-api.js');
// the add-on is not in the public repository: there the checks that need it are skipped, and said. Listed in addons/index.json but not there is a fault, not a skip
const ADDON = fs.existsSync(path.join(APP, AD)) || /"intersections"/.test(fs.readFileSync(path.join(APP, 'addons/index.json'), 'utf8')), addon = async (f) => (ADDON ? imp(AD + f) : {});
const R = await addon('registry.js'), C = await addon('control.js'), PK = await addon('packs.js'), G = await addon('parts/path.js'), { flatten: flattenFeature } = await imp('featureline.js');
const LANG = ADDON ? read(AD + 'lang/en.json') : {}, t = (k, v = {}) => { if (!(k in LANG)) throw new Error('no string ' + k); return LANG[k].replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? '')); };
const pack = ADDON ? PK.cleanPack(read(AD + 'packs/generic.json')).pack : null;
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } }, near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };

function site(roads, { units = 'm', traffic = null } = {}) {
  const p = new Project(); p.state.units = units; if (traffic) p.state.traffic = traffic;
  p.change('r', (s) => { roads.forEach(([pis, z], i) => { let l = 0; for (let j = 1; j < pis.length; j++) l += Math.hypot(pis[j][0] - pis[j - 1][0], pis[j][1] - pis[j - 1][1]); s.alignments.push({ id: 'a' + (i + 1), name: 'Road ' + (i + 1), pis: pis.map(([x, y, r]) => ({ x, y, ...(r ? { r } : {}) })), start: 0, pvis: z ? [{ sta: 0, z: z[0] }, { sta: l, z: z[1] }] : [] }); }); });
  const heard = new Set(), sync = IC.createRuledSync({ after: (k) => { for (const f of [...heard]) f(k); } }); sync.watch(p);
  const civil = makeCivilApi({ project: () => p, Project, addExample: null, onChange: (f) => { heard.add(f); return () => heard.delete(f); } }, () => {}, 'intersections');
  return { p, civil, ctx: { civil, t, packs: [pack] } };
}
function make(S, type, { shape, lanes, sec, clip = false } = {}) {
  const preset = C.presetOf(S.ctx, { pack }), T = R.typeOf(type), k = S.civil.metersPerUnit(), d = R.newDefinition({ type, name: 'X', roads: S.civil.alignments().map((a) => a.id), preset, pack, frame: S.civil.frame() });
  d.clip = clip; if (shape) d.shape = { [type]: { ...shape } };
  const r = S.civil.trial((tx) => C.resolveOf(tx, t, d, T, preset, k)); if (!r.ok) return { def: d, ok: false, errors: r.errors };
  const q = r.value.def; for (const a of q.approaches) { Object.assign(a.lanes, lanes || {}); Object.assign(a.section, sec || {}); } if (shape) Object.assign(q.shape[type], shape);
  return { def: q, ...C.draw(S.ctx, q) };
}
const built = (S) => S.p.groupBuilt(S.p.state.featureGroups[0]), fact = (r, k) => r.value.facts.find((f) => f[0] === k)?.[1], ramps = (r) => r.value.facts.filter((f) => f[0] === 'fact.ramp').map((f) => f[1]);
const cutOut = (S) => (S.p.state.featureGroups[0].holes || []).reduce((v, h) => v + Math.abs(area(flat(S, h))), 0);
const flat = (S, h) => flattenFeature(S.p.state.features.find((f) => f.id === (h.id ?? h)));
const good = (S, r, m) => { ok(r.ok && !built(S).problems.length && near(built(S).stats.area2d, Math.abs(area(r.edge)) - cutOut(S), 0.02), m, r.errors || [built(S).problems, built(S).stats.area2d, Math.abs(area(r.edge)), cutOut(S)]); return r.ok; };

// ---------------------------------------------------------------- a shape that draws itself, through api.civil only (no add-on)
{
  // a level plate 20 by 10 at 100 with an island 2 by 2 in it: 200 - 4 = 196
  const S = site([[[[0, 0], [200, 0]], [100, 100]]]), rect = (x, y, w, h, z) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => ({ x: a, y: b, ...(z === undefined ? {} : { z }) }));
  const draw = (x) => (tx) => { const e = tx.featureLine('edge', { name: 'Edge', closed: true, pts: rect(x, -5, 20, 10, 100) }); tx.corridor({ name: 'Plate', members: [{ kind: 'line', id: e }], boundary: e }); tx.island('island', { name: 'Island', pts: rect(x + 9, -1, 2, 2) }); tx.define({ x }, ['a1']); };
  const file = () => JSON.stringify({ ...S.p.toJSON(), saved: 0 }), was = file(), steps = S.p.undoStack.length;
  const no = S.civil.change('Plate', (tx) => { draw(50)(tx); tx.fail('not here'); }); ok(!no.ok && no.errors[0] === 'not here' && file() === was && S.p.undoStack.length === steps, 'a build that stops says why and changes nothing', no.errors);
  const r = S.civil.change('Plate', draw(50)), g = () => S.p.state.featureGroups[0], ids = JSON.stringify(g()?.def.made);
  ok(r.ok && near(Math.abs(area(r.edge)), 200) && near(built(S).stats.area2d, 196, 1e-6) && near(cutOut(S), 4) && S.p.undoStack.length === steps + 1, 'a plate 20 by 10 less an island 2 by 2: 196, in one undo step', [r.errors, built(S).stats?.area2d]);
  ok(near(built(S).surface.elevationAt(52, 0), 100) && built(S).surface.elevationAt(60, 0) === null, 'its surface is at 100, and open where the island is', built(S).surface.elevationAt(60, 0));
  const again = S.civil.change('Plate', draw(62), { corridor: r.corridor });
  ok(again.ok && S.p.state.featureGroups.length === 1 && JSON.stringify(g().def.made) === ids && near(Math.min(...again.edge.map((q) => q.x)), 62) && S.civil.corridors()[0].def.x === 62, 'built again 12 further: the same objects, 12 further', again.errors);
  S.civil.erase(r.corridor, 'erase'); ok(!S.p.state.featureGroups.length && !S.p.state.features.length && S.p.state.alignments.length === 1, 'deleted with its parts; the road stays');
}
if (!ADDON) {
  console.log('  note addons/intersections (the Intersections add-on) is not here (a one-app clone). Skipped: the outline kit, cul-de-sacs and knuckles, roundabouts, interchanges (every one is built by the add-on)');
  console.log(pass + ' passed, ' + fail + ' failed (all that needs no add-on)'); process.exit(fail ? 1 : 0);
}
// ---------------------------------------------------------------- the outline kit
{
  const sq = (x, y, w, z = 0) => [[x, y], [x + w, y], [x + w, y + w], [x, y + w]].map(([a, b]) => ({ x: a, y: b, z }));
  const U = G.union([sq(0, 0, 10), sq(5, 5, 10)]); ok(near(Math.abs(area(U.outer)), 175) && !U.holes.length && U.parts === 1, 'two squares: 100 + 100 - 25', area(U.outer));
  const V = G.union([sq(0, 0, 10).map((p) => p)].concat([[{ x: 9, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }, { x: 20, y: 10, z: 0 }, { x: 9, y: 10, z: 0 }]])); ok(near(Math.abs(area(V.outer)), 200), 'shared edges: 20 by 10');
  ok(G.union([sq(0, 0, 1), sq(9, 9, 1)]).parts === 2, 'two that do not touch are two parts');
}
// ---------------------------------------------------------------- cul-de-sac and knuckle
{
  const road = [[[[0, 0], [200, 0]], [100, 100]]];
  for (const form of ['center', 'left', 'right', 'hammer']) { const S = site(road), r = make(S, 'culdesac', { shape: { form } }); good(S, r, 'cul-de-sac ' + form); }
  const a = [], S1 = site(road), S2 = site(road); a.push(make(S1, 'culdesac', { shape: { form: 'left' } }), make(S2, 'culdesac', { shape: { form: 'right' } }));
  ok(near(Math.abs(area(a[0].edge)), Math.abs(area(a[1].edge)), 1e-6), 'left and right are mirror images');
  const S = site([[[[0, 0], [200, 0], [200, -200]], [100, 104]]]); good(S, make(S, 'knuckle'), 'a knuckle on a bend');
  ok(!make(site(road), 'knuckle').ok, 'a straight road has no bend: said, not drawn');
}
// ---------------------------------------------------------------- roundabouts
{
  const cross = [[[[-200, 0], [200, 0]], [100, 100]], [[[0, -200], [0, 200]], [100, 100]]];
  const S = site(cross), r = make(S, 'roundabout'); good(S, r, 'single-lane');
  const s = r.def.shape.roundabout, L = site(cross, { traffic: 'left' }), l = make(L, 'roundabout'); good(L, l, 'driving on the left');
  ok(near(built(S).stats.area2d, built(L).stats.area2d, 1e-4), 'left and right have the same area'); ok(S.p.state.featureGroups[0].holes.length === 5, 'the center and four splitter islands', s);
  const M = site(cross); good(M, make(M, 'roundabout', { shape: { form: 'mini' } }), 'mini'); ok(!(M.p.state.featureGroups[0].holes || []).length, 'a mini roundabout is driven over: nothing cut out');
  const T = site([[[[-200, 30], [0, 0, 150], [200, 60]], [100, 102]], [[[0, 0], [0, -200]], [101, 100]]]); good(T, make(T, 'roundabout'), 'three legs, one road curved');
  const c = S.civil.corridors()[0], x0 = Math.min(...S.p.groupOutline(c.id).map((q) => q.x)), ids = S.p.state.featureGroups[0].members.length;
  S.p.change('m', (q) => { for (const v of q.alignments[1].pis) v.x += 12; }); const again = C.rebuild(S.ctx, c, { def: c.def, over: c.over });
  ok(again.ok && S.p.state.featureGroups.length === 1 && S.p.state.featureGroups[0].members.length === ids && near(Math.min(...S.p.groupOutline(c.id).map((q) => q.x)), x0 + 12, 1e-6), 'a road moved 12: the same objects, 12 further', again.errors);
}
// ---------------------------------------------------------------- interchanges
const X = (z, o, sk = 0, m = 1) => site([[[[-600 * m, 0], [600 * m, 0]], [100, 100]], [[[-sk * m, -600 * m], [sk * m, 600 * m]], z]], o);
{
  // flat roads at 100 and 110: under the edge of the crossroad (3.5 wide, 2 percent) and over the through road (7 wide) the least gap is at the crossroad's
  // edge over the through road's crown: 110 - 0.07 - 100 = 9.93; less a structure 1.5 deep = 8.43
  for (const type of ['diamond', 'ddi', 'spui', 'clover']) for (const traffic of [null, 'left']) {
    const S = X([110, 110], { traffic }), r = make(S, type); if (!good(S, r, type + ' ' + (traffic || 'right'))) continue;
    if (type !== 'ddi') ok(near(fact(r, 'fact.over').d, 8.43, 1e-6), type + ': clearance 8.43', fact(r, 'fact.over')); ok(ramps(r).length === (type === 'diamond' || type === 'spui' ? 4 : 8), type + ': its ramps');
    ok(S.p.state.merge.clips.some((c) => c.mode === 'out' && c.shape.kind === 'feature' && c.targets[0] === S.p.state.featureGroups[0].id), type + ': cut out over the through road');
  }
  const S = X([110, 110]), r = make(S, 'diamond'), z = (x, y) => built(S).surface.elevationAt(x, y);
  // the ramp leaves at x -260, its outside edge at y 14 beside a road 7 wide: 100 - 14 x 0.02 = 99.72; the crossroad at 70: 110 on the crown
  ok(near(z(-300, 13.999), 99.72, 1e-3) && near(z(0, 70), 110, 1e-3) && near(z(3.4, 40), 109.932, 1e-3), 'heights at the lane, the ramp end and the crossroad', [z(-300, 13.999), z(0, 70), z(3.4, 40)]);
  // a ramp's profile changed by hand: kept when it is built again, and the surface goes with it
  const c = S.civil.corridors()[0], ramp = S.p.state.curveReturns.find((q) => q.name === 'X ramp AC'), v = ramp.vt[Math.floor(ramp.vt.length / 2)], q = S.civil.line(ramp.id).pointAt(S.civil.line(ramp.id).start + v.sta - (ramp.vt[0].sta || 0)), was = z(q.x, q.y);
  S.p.change('hand', (s) => { const m = s.curveReturns.find((o) => o.id === ramp.id); m.vt[Math.floor(m.vt.length / 2)].z += 0.5; }); const e = C.absorb(S.ctx, c, S.civil.edits(c.id)), h = C.rebuild(S.ctx, c, e);
  ok(h.ok && near(z(q.x, q.y), was + 0.5, 0.02), 'a ramp point raised 0.5 by hand: the surface rises 0.5 there after a rebuild', [h.errors, was, z(q.x, q.y)]);
  const low = X([110, 110]), w = make(low, 'diamond', { shape: { clear: 9 } }); ok(w.notes.some((n) => /less than the 9.00/.test(n)), 'a clearance under the one wanted is said', w.notes);
  const U = X([92, 92]), u = make(U, 'diamond'); good(U, u, 'the crossroad under'); ok(fact(u, 'fact.under') && !(U.p.state.merge?.clips || []).some((c) => c.shape.kind === 'feature'), 'under: no bridge over the through road');
  const F = X([128, 128], { units: 'ft' }, 0, 3.4); good(F, make(F, 'diamond'), 'in feet'); const N = X(null), n = make(N, 'diamond'); ok(n.ok && n.plan, 'no profile: plan only', n.errors);
  const K = X([110, 110], {}, 110); good(K, make(K, 'clover'), 'a cloverleaf on a skew');
  ok(!make(X([110, 110]), 'diamond', { shape: { term: 10 } }).ok && !make(X([110, 110]), 'diamond', { shape: { gore: 400, auxl: 300 } }).ok, 'ramps that end too near, or roads too short: said, not drawn');
}
{ // the ground: under the bridge it is the through road, past it the crossroad
  const S = X([110, 110]), P = []; for (let x = -700; x <= 700; x += 100) for (let y = -700; y <= 700; y += 100) P.push({ num: P.length + 1, x: x + 0.3, y: y + 0.7, z: 101, desc: '' }); S.p.setPoints(P);
  S.p.change('c', (s) => { for (const a of s.alignments) a.corridor = { on: true, lane: 7, laneSlope: 0, shoulder: 1, shoulderSlope: 0, cut: 2, fill: 2, step: 5 }; });
  const r = make(S, 'diamond', { clip: true }), g = S.p.graded().surface; ok(r.ok && near(g.elevationAt(0.5, 0.5), 100, 1e-6) && near(g.elevationAt(0.5, 40), 109.99, 1e-3), 'proposed ground 100 under the bridge, 109.99 past it', [r.errors, g?.elevationAt(0.5, 0.5), g?.elevationAt(0.5, 40)]);
}
{
  const T = (y, o, z = [110, 110]) => site([[[[-700, 0], [700, 0]], [100, 100]], [[[0, 0], [0, y]], z]], o), S = T(600), r = make(S, 'trumpet'); good(S, r, 'trumpet'); ok(ramps(r).length === 4 && ramps(r).some((q) => q.ramp === 'loop' && near(q.r, 45)), 'two direct ramps, a loop of 45 and the way round it', ramps(r));
  const L = T(600, { traffic: 'left' }), l = make(L, 'trumpet'); good(L, l, 'trumpet, left'); ok(near(built(S).stats.area2d, built(L).stats.area2d, 1e-3), 'left is the mirror image'); const D = T(-600, {}, [92, 92]); good(D, make(D, 'trumpet'), 'trumpet to the south, passing under');
}
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
