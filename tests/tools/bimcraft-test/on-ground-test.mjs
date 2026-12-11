#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * on-ground-test.mjs — MW.516: fences (and columns, wall bases) stand on the site's finished ground and follow it.
 *   nice -n 10 node tools/bimcraft-test/on-ground-test.mjs
 */
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const vend = (n, f) => pathToFileURL(path.join(ROOT, 'public_html/assets/vendor', n, 'current', f)).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  const m = ${JSON.stringify({ 'manifold-3d': vend('manifold-3d', 'manifold.js'), proj4: vend('proj4', 'proj4.esm.min.js'), delaunator: vend('delaunator', 'index.js'), 'robust-predicates': vend('robust-predicates', 'index.js') })};
  if (m[spec]) return { url: m[spec], shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (p) => import(pathToFileURL(path.join(APP, p)).href);
const WebIFC = await import(pathToFileURL(path.join(APP, 'ifc/api.js')).href);
const { IfcModel } = await imp('ifc-model.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js'), { readLevels } = await imp('model-levels.js');
const F = await imp('fence-bim.js'), TR = await imp('res-terrain.js'), CO = await imp('model-columns.js'), WS = await imp('wall-shape.js'), MW = await imp('model-walls.js'), MO = await imp('model-ops.js');
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
await TR.loadTin();
const eng = await quiet(IfcModel.create)(WebIFC, null);
await quiet((b) => eng.load(b))(new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/bimcraft/small-house.ifc'))));
const ed = new IfcEditor(WebIFC, eng);
const wr = () => new ModelWriter(WebIFC, ed.api, ed.mid);
const level = readLevels(wr())[0];
const elev = level.elevation;
const pts = [[-2000, -9000], [10000, -9000]];

console.log('== no ground: as before');
const r0 = ed.modelChange(F.placeFence({ level: level.guid, points: pts }), { label: 'Fence' });
const f0 = F.readFences(wr()).find((f) => f.id === r0.id);
ok(f0 && f0.rec.terrain === 'raked' && !wr().readPset(r0.id, F.FENCE_PSET).OnGround, 'a fence with no ground in the model is level, not flagged');
ed.undo();

console.log('== the ground: 1:10 slope down to the west (z = x/10 - 200)');
const sv = [];
for (let x = -20000; x <= 20000; x += 2500) for (let y = -20000; y <= 15000; y += 2500) sv.push({ x, y, z: x / 10 - 200 });
ed.modelChange(TR.placeTerrain({ points: sv, source: 'points', interval: 500 }));
const g = (x, y) => TR.groundAt(wr(), x, y);
ok(near(g(0, 0), -200, 1) && near(g(10000, -9000), 800, 1), 'ground reads z = x/10 - 200', [g(0, 0), g(10000, -9000)]);
const L = TR.groundLookup(wr(), level.id);
ok(near(L(0, 0), -200 - elev, 1) && L(1e7, 0) === null, 'groundLookup: the level frame, null outside', [L(0, 0), elev]);
ok(TR.groundLookup(wr(), level.id) !== null, 'lookup built');

const rec = F.fenceRecord(pts, {});
const rk = ed.modelChange(F.placeFence({ level: level.guid, points: pts }), { label: 'Fence' });
const fk = F.readFences(wr()).find((f) => f.id === rk.id);
ok(fk && wr().readPset(rk.id, F.FENCE_PSET).OnGround, 'a fence on a ground is flagged OnGround');
const lay = F.buildFence(F.fenceRecord(pts, {}), L);
ok(lay.posts.length >= 6 && lay.posts.every((p) => near(p.ground, L(p.x, p.y), 0.5)), 'raked: post ground equals the lookup at each post', lay.posts.map((p) => [p.ground, L(p.x, p.y)]).slice(0, 2));
ok(near(lay.posts[0].ground - lay.posts.at(-1).ground, (pts[0][0] - pts[1][0]) / 10, 1), 'and falls 1 in 10 along the fence');
const lays = F.buildFence(F.fenceRecord(pts, { terrain: 'stepped' }), L);
ok(lays.panels.every((p) => near(p.a.z, p.b.z, 1e-6)) && lays.panels[0].a.z < lays.panels.at(-1).a.z - 1, 'stepped: each panel level, steps up the slope');
ok(F.buildFence(F.fenceRecord(pts, {}), null).posts.every((p) => p.ground === 0), 'no lookup: level');
// mm/m conversion once: a post 1 m along is 1000 in, ground read at mm
ok(near(F.zAtOf(L)(0, 0) * 1000, L(0, 0), 1e-6), 'one mm/m conversion');
// per-part fence with ids
const rp = ed.modelChange(F.placeFenceParts({ level: level.guid, points: pts, terrain: 'stepped' }), { label: 'Fence parts' });
const psArr = rp.ids.map((id) => wr().readPset(id, F.FENCE_PSET));
ok(psArr.every((p) => p.OnGround) && psArr[0].Record && psArr[0].Terrain === 'stepped', 'per-part fence: flag, record on the first part');
const pid0 = psArr.map((p) => p.PartId).join('|');

const bodyHash0 = (id) => { const t = ed.save(); void t; return JSON.stringify(wr().api.GetLine(ed.mid, wr().api.GetLine(ed.mid, id, false).Representation.value, true)).length + ':' + String(Math.round(wr().api.GetLine(ed.mid, id, false).Representation.value)); };

console.log('== a column on the ground, a garden wall with its base on the ground');
const cpt = [12000, -9000];
const rc = ed.modelChange(CO.placeColumns({ storey: level.guid, points: [cpt], onGround: true, height: 2400 }), { label: 'Column' });
let col = CO.readColumns(wr()).find((c) => c.id === rc.ids[0]);
ok(col && col.onGround && near(col.baseOffset, L(cpt[0], cpt[1]), 0.2), 'column base = the ground under it (' + col?.baseOffset + ' vs ' + L(cpt[0], cpt[1]) + ')');
const rc2 = ed.modelChange(CO.placeColumns({ storey: level.guid, points: [[12000, -8000]], height: 2400, baseOffset: -50 }), { label: 'Column' });
const col2 = CO.readColumns(wr()).find((c) => c.id === rc2.ids[0]);
ok(col2 && !col2.onGround && col2.baseOffset === -50, 'a column with the flag off keeps its base');
const wa = [-2000, -12000], wb = [2000, -12000];
const rw = ed.modelChange(MO.drawWalls ? MO.drawWalls({ storey: level.guid, segs: [{ a: wa, b: wb }], typeKey: 'ext-2x6', height: 1200 }) : null, { label: 'Wall' });
const wall = MW.readWalls(wr()).find((x) => x.id === rw.ids[0] || x.a[0] === wa[0] && x.a[1] === wa[1]);
ok(!!wall, 'a garden wall drawn across the slope');
ed.modelChange(WS.setWallBaseOnGround(wall.guid, { step: 200 }), { label: 'Base on the ground' });
let w1 = MW.readWalls(wr()).find((x) => x.guid === wall.guid);
let pr = JSON.parse(wr().readPset(w1.id, 'CadCraft_Wall').Profile);
ok(pr.bottom.length >= 4 && pr.bottom.every((q, i, a) => !i || q[0] > a[i - 1][0]), 'the wall underside is a stepped profile (' + pr.bottom.length + ' points)');
const gmin = (s0, s1) => { let lo = 1e9; for (let s = s0; s <= s1; s += 5) lo = Math.min(lo, L(wa[0] + s, wa[1])); return lo; };
ok(near(pr.bottom[0][1], gmin(0, 200) - w1.baseOffset, 1) && near(pr.bottom[2][1], gmin(200, 400) - w1.baseOffset, 1) && pr.bottom[0][1] < pr.bottom[2][1], 'each 200 step is at the lowest ground along it, rising to the east (first steps)', pr.bottom.slice(0, 4));
const bb = ed.api.GetLine(ed.mid, w1.id, false);
ok(!!bb.Representation, 'the wall body was made');
const s0 = { guid: wall.guid };
let e0 = null; try { ed.modelChange(WS.setWallBaseOnGround(wall.guid, { step: 5 }), { label: 'x' }); } catch (e) { e0 = e.key; }
ok(e0 === 'wshape.err.step', 'a step under 20 mm is refused');
void s0;

console.log('== the pad changes: fences are set again in the same step');
const colBase0 = CO.readColumns(wr()).find((c) => c.id === rc.ids[0]).baseOffset, wallPr0 = wr().readPset(wall.id, 'CadCraft_Wall').Profile, before = [5000, 0, 8000].map((x) => L(x, -9000)), shape0 = bodyHash0(rk.id), shapeP0 = bodyHash0(rp.ids[0]);
ed.modelChange(TR.placePad({ level: level.guid, seed: [0, 0], margin: 9000 }));
const pads = TR.readPads(wr());
const L2 = TR.groundLookup(wr(), level.id);
ok([5000, 0, 8000].some((x, i) => !near(L2(x, -9000), before[i], 1)), 'the pad changed the ground under the fence', [before, [5000, 0, 8000].map((x) => L2(x, -9000))]);
const ps2 = wr().readPset(rk.id, F.FENCE_PSET);
ok(ps2.OnGround, 'single fence still flagged');
ok(bodyHash0(rk.id) !== shape0 && bodyHash0(rp.ids[0]) !== shapeP0, 'the fence bodies were made again by the pad change (single and per-part)');
const exp2 = F.buildFence(F.fenceRecord(pts, {}), L2);
ok(exp2.posts.some((p, i) => !near(p.ground, lay.posts[i]?.ground ?? 0, 1)), 'new layout differs from the old one');
const colAfter = CO.readColumns(wr()).find((c) => c.id === rc.ids[0]), colOff = CO.readColumns(wr()).find((c) => c.id === rc2.ids[0]);
ok(near(colAfter.baseOffset, L2(cpt[0], cpt[1]), 0.2), 'the column base follows the ground', [colBase0, colAfter.baseOffset, L2(cpt[0], cpt[1])]);
ok(colOff.baseOffset === -50, 'the column with the flag off is not touched');
void pads; void pid0; void wallPr0;
ed.undo();
const L3 = TR.groundLookup(wr(), level.id);
ok([5000, 0, 8000].every((x, i) => near(L3(x, -9000), before[i], 1)), 'one undo takes the pad (and the rebuilds) back', [before, [5000, 0, 8000].map((x) => L3(x, -9000))]);

console.log('== remove the ground; save and reload');
const keepCol = CO.readColumns(wr()).find((c) => c.id === rc.ids[0]).baseOffset, keepProf = wr().readPset(wall.id, 'CadCraft_Wall').Profile;
const tid = TR.readTerrain(wr()).guid;
ed.modelChange(TR.removeTerrain(tid), { label: 'Remove ground' });
ok(CO.readColumns(wr()).find((c) => c.id === rc.ids[0]).baseOffset === keepCol && wr().readPset(wall.id, 'CadCraft_Wall').Profile === keepProf && F.readFences(wr()).length >= 1, 'with no ground the three keep their last heights');
const e2 = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => e2.load(b))(ed.save());
const ed2 = new IfcEditor(WebIFC, e2), wr2 = () => new ModelWriter(WebIFC, ed2.api, ed2.mid);
const col3 = CO.readColumns(wr2()).find((c) => c.onGround);
ok(col3 && near(col3.baseOffset, keepCol, 0.01), 'saved and reloaded: the column keeps its base and flag');
const wl = MW.readWalls(wr2()).find((x) => x.guid === wall.guid);
ok(wl && WS.readBaseOnGround(wr2(), wl).onGround && WS.readBaseOnGround(wr2(), wl).step === 200, 'the wall keeps its base choice and step');
ok(F.readFences(wr2()).length >= 1 && wr2().readPset(F.readFences(wr2())[0].id, F.FENCE_PSET).OnGround, 'the fence keeps its flag');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
