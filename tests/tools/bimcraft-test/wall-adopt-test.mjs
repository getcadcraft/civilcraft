#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wall-adopt-test.mjs — MW.767: imported straight walls made editable (dev/wall-adopt.js). DOM-free:
 *   nice -n 10 timeout 300 node tools/bimcraft-test/wall-adopt-test.mjs
 */
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { adoptFixture, GUID } from './wall-adopt-fixture.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  const m = { 'manifold-3d': 'manifold-3d/current/manifold.js', proj4: 'proj4/current/proj4.esm.min.js', delaunator: 'delaunator/current/index.js', 'robust-predicates': 'robust-predicates/current/index.js' };
  if (m[spec]) return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/')).href)} + m[spec], shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const { ModelWriter } = await imp('model-write.js');
const { productTriangles, ids, val } = await imp('ifc-util.js');
const A = await imp('wall-adopt.js'), MW = await imp('model-walls.js'), OPS = await imp('model-ops.js');
const { receipt } = await imp('open-receipt.js');
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };

let bad = 0;
const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;

const load = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
const ed = await load(new TextEncoder().encode(adoptFixture()));
const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
const byG = (no) => W().productByGuid(GUID(no));
/** An element's bounds in the world, from the triangles the viewer would draw. */
const box = (no) => {
  const tris = productTriangles(ed.api, ed.mid, byG(no), W().unitMm);
  const P = tris.positions;
  const lo = [1e12, 1e12, 1e12], hi = [-1e12, -1e12, -1e12];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  return [...lo, ...hi];
};
const at = (no) => { const w = W(), lp = w.api.GetLine(w.mid, byG(no), false).ObjectPlacement.value; const M = w.api.GetWorldTransformMatrix(w.mid, lp); return [M[12], M[13], M[14]].map((v) => v * w.unitMm); };
const same = (a, b, e = 1) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e);
const state = () => { const w = W(); return JSON.stringify([MW.readWalls(w).length, [1, 2, 3].map(box), [11, 12].map(at), ids(w.api, w.mid, 'IFCWALLTYPE').map((i) => (w.api.GetLine(w.mid, i, false).HasPropertySets || []).length),
  [1, 2, 3].map((n) => w.readPset(byG(n), 'Pset_WallCommon')), ids(w.api, w.mid, 'IFCCARTESIANPOINT').length]); };
const guids = [GUID(1), GUID(2), GUID(3)];
const size = (b) => b.slice(3).map((v, i) => v - b[i]);

console.log('== 1. opened: fixed shapes');
ok(MW.readWalls(W()).length === 0, 'no wall is editable');
{
  // the app numbers every element on open; that alone must not make a wall count as one BimCraft wrote
  const e0 = await load(new TextEncoder().encode(adoptFixture())), { numberOnOpen } = await imp('element-numbers.js');
  numberOnOpen(e0);
  ok(receipt(e0.api, e0.mid, { batches: e0.model?.batches || [] }).foreign, 'numbered on open: still a file from another program');
}
const boxes = [1, 2, 3].map(box), places = [11, 12].map(at), before = state();
const plan = A.adoptPlan(W(), guids);
ok(plan.convert.length === 2 && plan.refused.length === 1 && plan.refused[0].guid === GUID(3) && plan.refused[0].reason === 'clipSolid', 'plan: two convert, the one cut by a solid is refused', { c: plan.convert.length, r: plan.refused });
ok(state() === before, 'planning writes nothing');
ok(A.adoptable(W(), GUID(3)).reason === 'clipSolid' && A.adoptable(W(), GUID(1)).ok, 'adoptable() says the same');

console.log('== 2. converted');
const r = ed.modelChange(A.adoptWalls(guids), { label: 'Make editable' });
let walls = MW.readWalls(W());
ok(walls.length === 2 && r.converted.length === 2 && r.refused.length === 1, 'two walls are editable', walls.length);
const wa = () => MW.readWalls(W()).find((x) => x.guid === GUID(1)), wb = () => MW.readWalls(W()).find((x) => x.guid === GUID(2));
ok(near(wa().len, 6000) && near(wa().t, 200) && near(wa().height, 3000) && wa().name === 'W-A' && !wa().referenceIssue, 'length, thickness, height, name kept', wa());
ok(wa().extSide === 'right', 'the side of the first layer is the file\'s', wa().extSide);
ok([1, 2, 3].every((n, i) => same(box(n), boxes[i])), 'all three walls look as before', [1, 2, 3].map(box));
ok(same(at(11), places[0]) && same(at(12), places[1]), 'door and window are where they were', [at(11), at(12)]);
ok(near(size(box(1))[0], 6100) && near(size(box(1))[1], 200) && near(size(box(1))[2], 3000) && size(box(3))[0] > 4000, 'the measured bodies are real solids', [size(box(1)), size(box(3))]);
ok(W().styledOf(W().bodyItemsOf(byG(1))[0]).length === 1, 'the body keeps its colour');
ok(!MW.staleWallStoreys(W()).length, 'the join solver gives the bodies the walls have (nothing would be re-cut)');
ok(W().readPset(byG(1), 'Maker_Data')?.Mark === 'W-A' && W().readPset(byG(1), 'Pset_WallCommon')?.Reference === 'Shared', 'property sets kept');
const rc = receipt(ed.api, ed.mid, { batches: ed.model?.batches || [] });
ok(rc.walls.groups.editable.length === 2 && rc.walls.total === 3, 'the receipt counts 2 editable of 3', rc.walls.groups);
const after = state();

console.log('== 3. length, thickness, move');
ed.modelChange(OPS.changeWall(GUID(1), { a: [-500, 0] }), { label: 'Lengthen' });
ok(near(wa().len, 6500) && same(at(11), places[0]) && same(at(12), places[1]), 'lengthened from the start: door and window keep their place', [wa().len, at(11)]);
ed.undo();
ed.modelChange(OPS.changeWall(GUID(1), { b: [7000, 0] }), { label: 'Lengthen' });
ok(near(wa().len, 7000) && same(at(11), places[0]) && near(wb().a[0], 7000), 'lengthened at the end: the joined wall follows, the door stays', [wa().len, wb().a]);
ed.undo();
let thrown = '';
try { ed.modelChange(OPS.changeWall(GUID(1), { b: [2000, 0] }), { label: 'Shorten' }); } catch (e) { thrown = e.key || e.message; }
ok(thrown === 'model.err.nofit', 'too short for its window: refused', thrown);
ed.modelChange(A.adoptedThickness(GUID(1), 300), { label: 'Thickness' });
ok(near(wa().t, 300) && near(size(box(1))[1], 300) && wa().name === 'W-A', 'thickness 300, the name stays', wa());
{
  const w = W(), holes = w.hostIndex().voids.get(byG(1));
  const deep = holes.map((h) => { const P = productTriangles(w.api, w.mid, h, w.unitMm).positions; let lo = 1e12, hi = -1e12; for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return hi - lo; });
  ok(holes.length === 2 && holes.every((h) => Math.abs(Number(w.readPset(h, 'CadCraft_Opening').Through) * w.unitMm - 300) < 0.5), 'both openings are cut through 300 again', deep);
  ok(deep.length === 2 && deep.every((d) => d >= 300 && d < 330), 'their boxes reach through the thicker wall', deep);
}
ok(W().hostIndex().fills.size === 2, 'the door and the window are still in them');
ed.undo();
ed.modelChange(OPS.changeWall(GUID(1), { a: [0, 1000], b: [6000, 1000] }), { label: 'Move' });
ok(near(at(11)[1], places[0][1] + 1000) && near(at(12)[1], places[1][1] + 1000), 'moved: door and window go with the wall', [at(11), at(12)]);
ed.undo();
ok(state() === after, 'each change undoes');

console.log('== 4. one undo, redo, save and reopen');
ed.undo();
ok(state() === before && MW.readWalls(W()).length === 0, 'one undo puts all back', [state().length, before.length]);
ed.redo();
ok(MW.readWalls(W()).length === 2 && same(box(1), boxes[0]), 'redo');
const bytes = ed.save ? await ed.save() : ed.api.SaveModel(ed.mid);
const ed2 = await load(bytes.bytes || bytes);
const w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
ok(MW.readWalls(w2).length === 2 && [1, 2, 3, 11, 12].every((n) => w2.productByGuid(GUID(n))), 'reopened: same GlobalIds, two editable walls');
ok(w2.hostIndex().fills.size === 2 && w2.readPset(w2.productByGuid(GUID(2)), 'Maker_Data')?.Mark === 'W-B' && w2.readPset(w2.productByGuid(GUID(3)), 'Pset_WallCommon')?.Reference === 'Shared', 'reopened: openings and property sets');
const text = new TextDecoder().decode(bytes.bytes || bytes);
const have = new Set([...text.matchAll(/^#(\d+)\s*=/gm)].map((m) => m[1]));
const dangling = [...text.replace(/'(?:[^']|'')*'/g, "''").matchAll(/(?<=[(,=]\s*)#(\d+)/g)].map((m) => m[1]).filter((x) => !have.has(x));
ok(!dangling.length, 'the saved file has no reference to a line that is gone', dangling.slice(0, 5));

console.log('== 5. a butt joint and an axis on a face, one wall at a time');
{
  const e3 = await load(new TextEncoder().encode(adoptFixture({ butt: true }))), W3 = () => new ModelWriter(WebIFC, e3.api, e3.mid);
  const bounds = (no) => { const P = productTriangles(e3.api, e3.mid, W3().productByGuid(GUID(no)), W3().unitMm).positions, lo = [1e12, 1e12, 1e12], hi = [-1e12, -1e12, -1e12]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); } return [...lo, ...hi]; };
  const b0 = [1, 2].map(bounds);
  e3.modelChange(A.adoptWalls([GUID(1)]), { label: 'first' });
  e3.modelChange(A.adoptWalls([GUID(2)]), { label: 'second' });
  const list = MW.readWalls(W3()), b = list.find((x) => x.guid === GUID(2));
  ok(list.length === 2 && [1, 2].every((n, i) => same(bounds(n), b0[i])), 'both converted, neither body moved', [1, 2].map(bounds));
  ok(b.justification === 'right' && near(b.a[0], 5900) && near(b.b[0], 5900) && near(b.len, 3900), 'the centre line is in the middle of the body, the location line stays on the face', b);
  ok(!MW.staleWallStoreys(W3()).length, 'a later rebuild would not re-cut them', b.joinOff);
  e3.modelChange(OPS.changeWall(GUID(1), { height: 3200 }), { label: 'height' });
  ok(same(bounds(2), b0[1]), 'changing the other wall leaves it as it is', bounds(2));
}

console.log('== 6. MW.807: sloped, stepped and gable tops');
{
  const src = adoptFixture({ tops: true });
  const e6 = await load(new TextEncoder().encode(src)), W6 = () => new ModelWriter(WebIFC, e6.api, e6.mid);
  const tri = (no) => productTriangles(e6.api, e6.mid, W6().productByGuid(GUID(no)), W6().unitMm);
  const corners = (t) => { const P = t.positions, I = t.indices; const pt3 = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]; const out = []; if (I) for (let k = 0; k < I.length; k += 3) out.push([pt3(I[k]), pt3(I[k + 1]), pt3(I[k + 2])]); else for (let k = 0; k < P.length / 3; k += 3) out.push([pt3(k), pt3(k + 1), pt3(k + 2)]); return out; };
  const sub = (a, b) => a.map((v, i) => v - b[i]), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const volume = (T) => Math.abs(T.reduce((s, [a, b, c]) => s + dt(a, cr(b, c)), 0) / 6);
  const toTri = (p, [a, b, c]) => {   // distance from a point to a triangle
    const ab = sub(b, a), ac = sub(c, a), n = cr(ab, ac), nn = dt(n, n);
    const seg = (u, v) => { const d = sub(v, u), k = Math.max(0, Math.min(1, dt(sub(p, u), d) / (dt(d, d) || 1))); return Math.hypot(...sub(p, u.map((x, i) => x + d[i] * k))); };
    if (nn > 1e-9) { const q = sub(p, a), w = dt(cr(ab, q), n) / nn, v = dt(cr(q, ac), n) / nn; if (w >= 0 && v >= 0 && w + v <= 1) return Math.abs(dt(q, n)) / Math.sqrt(nn); }
    return Math.min(seg(a, b), seg(b, c), seg(c, a));
  };
  const off = (A_, B_) => Math.max(...A_.flat().map((p) => Math.min(...B_.map((t) => toTri(p, t)))));
  const gs = [21, 22, 23, 24, 25, 26, 27, 28].map(GUID), shaped = [21, 22, 23, 24, 25];
  const before = new Map(shaped.map((n) => [n, corners(tri(n))]));
  const lines = (bytes) => new TextDecoder().decode(bytes).split('DATA;')[1].split('\n').filter((l) => /^#/.test(l)).sort().join('\n');
  const save = async () => { const b = e6.save ? await e6.save() : e6.api.SaveModel(e6.mid); return b.bytes || b; };
  const text0 = lines(await save());
  const p6 = A.adoptPlan(W6(), gs);
  const why = Object.fromEntries(p6.refused.map((x) => [x.guid, x.reason]));
  ok(p6.convert.length === 5 && why[GUID(26)] === 'clipAcross' && why[GUID(27)] === 'clipPlan' && why[GUID(28)] === 'curved', 'five convert; across, upright cut and curved are refused', { c: p6.convert.map((c) => c.name), why });
  e6.modelChange(A.adoptWalls(gs), { label: 'Make editable' });
  const wall = (n) => MW.readWalls(W6()).find((x) => x.guid === GUID(n));
  const top = (n) => JSON.parse(wall(n)?.shape?.profile || '{}').top;
  const is = (n, want) => (top(n) || []).length === want.length && want.every((q, i) => Math.abs(q[0] - top(n)[i][0]) <= 1 && Math.abs(q[1] - top(n)[i][1]) <= 1);
  ok(is(21, [[0, 2500], [3000, 4000], [6000, 2500]]), 'gable (two planes): its top points', top(21));
  ok((top(22) || []).length === 3 && near(top(22)[0][0], 0) && near(top(22)[1][1], 4000) && near(top(22)[2][0], 6100) && near(top(22)[2][1], 2450), 'gable (bounded planes, mitred end): the points reach the corner', top(22));
  ok(is(24, [[0, 2500], [2000, 2500], [2000.5, 3200], [4000, 3200], [4000.5, 4000], [6000, 4000]]), 'stepped top: its points', top(24));
  ok(is(25, [[0, 2400], [3000, 3800], [4000, 3000], [4000.5, 2400], [6000, 2400]]), 'elevation outline: its points', top(25));
  ok(!wall(23).shape, 'the flat wall gets no profile');
  for (const n of shaped) {
    const a = before.get(n), b = corners(tri(n)), d = Math.max(off(a, b), off(b, a)), va = volume(a), vb = volume(b);
    ok(d <= 1 && Math.abs(va - vb) / va < 1e-3, 'wall ' + n + ': same solid (' + d.toFixed(3) + ' mm, volume ' + (vb / 1e9).toFixed(4) + ' of ' + (va / 1e9).toFixed(4) + ' m3)', [d, va, vb]);
  }
  ok(W6().hostIndex().fills.size === 5 && [31, 32, 33].every((n) => W6().productByGuid(GUID(n))), 'doors and windows are still in their openings', W6().hostIndex().fills.size);
  ok(!MW.staleWallStoreys(W6()).length, 'nothing would be re-cut');
  ok(W6().styledOf(W6().bodyItemsOf(W6().productByGuid(GUID(21)))[0]).length === 1, 'a colour set on the solid under the cuts goes to the new body');
  // the profile edits like any wall's: the apex raised, a step's height changed without its points moving
  const V = await imp('wall-shape-view.js');
  e6.modelChange(V.profileOp(wall(22), { type: 'move', line: 'top', i: 1, s: 3000, z: 4200 }), { label: 'apex' });
  ok(near(top(22)[1][1], 4200) && near(top(22)[2][0], 6100), 'Edit profile: apex 4200, the corner point stays', top(22));
  e6.undo();
  e6.modelChange(V.profileOp(wall(24), { type: 'move', line: 'top', i: 2, z: 3300 }), { label: 'step' });
  ok(near(top(24)[2][0], 2000.5, 0.01) && near(top(24)[2][1], 3300), 'Edit profile: a step point keeps its place', top(24));
  e6.undo();
  e6.modelChange(A.adoptedThickness(GUID(21), 300), { label: 'Thickness' });
  ok(near(wall(21).t, 300) && W6().hostIndex().voids.get(W6().productByGuid(GUID(21))).every((h) => Math.abs(Number(W6().readPset(h, 'CadCraft_Opening').Through) * W6().unitMm - 300) < 0.5), 'thicker gable wall: its openings reach through again');
  e6.undo();
  e6.undo();
  const text1 = lines(await save()), a0 = new Set(text0.split('\n')), a1 = new Set(text1.split('\n'));
  ok(text1 === text0, 'Undo restores the file text', { gone: [...a0].filter((l) => !a1.has(l)).slice(0, 3), added: [...a1].filter((l) => !a0.has(l)).slice(0, 3) });
}

{
  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  const need = [...A.REASONS.map((x) => 'adopt.why.' + x), 'adopt.change', 'adopt.make', 'adopt.make.level', 'adopt.lead', 'adopt.lead.many', 'adopt.pick', 'adopt.nolevelwalls', 'adopt.done', 'adopt.result', 'adopt.close', 'model.err.adopt.none', 'input.cmd.modify.make-editable', 'input.cmd.modify.make-editable-level'];
  ok(need.every((k) => typeof en[k] === 'string'), 'every word of the feature is in the English strings', need.filter((k) => typeof en[k] !== 'string'));
}
console.log(bad ? `FAILED: ${bad}` : 'wall-adopt: all passed');
process.exit(bad ? 1 : 0);
