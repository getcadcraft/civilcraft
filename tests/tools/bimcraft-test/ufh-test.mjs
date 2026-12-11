/* SPDX-License-Identifier: Apache-2.0 */
/**
 * FX.889 underfloor heating loops, run by `node bin/test-bimcraft.mjs --mep` (mep-test.mjs): the geometry on several room shapes, checked here
 * with this file's own distance, bend and inside-the-room tests (not the generator's), then the loops in a model: one undo step, one element a
 * loop, connected to the manifold, save and reopen, IFC2X3 and IFC4, the schedule.
 */
import fs from 'node:fs';
import path from 'node:path';

const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const L_SHAPE = [[-2000, 0], [4000, 0], [4000, 2500], [1000, 2500], [1000, 5000], [-2000, 5000]];

// ---- independent checks ----
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(...a);
/** Distance between two segments, by sampling one finely against the other exactly (short pieces: good to a millimeter). */
function segDist(a, b, c, d) {
  const pt = (p, s, t) => { const v = sub(t, s), L = dot(v, v), k = L ? Math.max(0, Math.min(1, dot(sub(p, s), v) / L)) : 0; return norm(sub(p, [s[0] + v[0] * k, s[1] + v[1] * k, s[2] + v[2] * k])); };
  const len = norm(sub(b, a)), n = Math.max(1, Math.ceil(len / 4));
  let best = Infinity;
  for (let i = 0; i <= n; i++) best = Math.min(best, pt([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[2] + (b[2] - a[2]) * i / n], c, d));
  return best;
}
/** The closest two pieces of pipe come: within one loop (pieces more than 60 mm apart along it) and between loops. */
function closest(paths, limit) {
  const segs = [];
  paths.forEach((p, k) => { let s = 0; for (let i = 1; i < p.length; i++) { const L = norm(sub(p[i], p[i - 1])); segs.push({ k, a: p[i - 1], b: p[i], s0: s, s1: s + L, x0: Math.min(p[i - 1][0], p[i][0]), x1: Math.max(p[i - 1][0], p[i][0]) }); s += L; } });
  segs.sort((p, q) => p.x0 - q.x0);
  let best = Infinity;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length && segs[j].x0 <= segs[i].x1 + limit; j++) {
    const p = segs[i], q = segs[j];
    if (p.k === q.k && Math.max(q.s0 - p.s1, p.s0 - q.s1) < 60) continue;
    if (Math.min(p.a[1], p.b[1]) > Math.max(q.a[1], q.b[1]) + limit || Math.min(q.a[1], q.b[1]) > Math.max(p.a[1], p.b[1]) + limit) continue;
    best = Math.min(best, segDist(p.a, p.b, q.a, q.b));
  }
  return best;
}
/** The tightest bend of a tessellated path: the radius of the circle through three neighbors that are both turning. */
function tightest(p) {
  let best = Infinity;
  for (let i = 1; i + 1 < p.length; i++) {
    const a = sub(p[i], p[i - 1]), b = sub(p[i + 1], p[i]), la = norm(a), lb = norm(b), c = dot(a, b) / la / lb;
    const th = Math.acos(Math.max(-1, Math.min(1, c)));
    if (th < 0.03) continue;
    // a chord of an arc turning by th on each side: radius = chord / (2 sin(th / 2))
    best = Math.min(best, Math.max(la, lb) / (2 * Math.sin(th / 2)));
  }
  return best;
}
const inside = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const toEdge = (x, y, p) => Math.min(...p.map((a, i) => { const b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k); }));
/** Every few mm of floor pipe in front of the manifold: inside a room and `clear` off its walls, or in a doorway. */
function strays(paths, rooms, passages, obstacles, clear) {
  let worst = null, n = 0;
  for (const p of paths) for (let i = 1; i < p.length; i++) {
    const L = norm(sub(p[i], p[i - 1])), k = Math.max(1, Math.ceil(L / 20));
    for (let j = 0; j <= k; j++) {
      const q = [0, 1, 2].map((c) => p[i - 1][c] + (p[i][c] - p[i - 1][c]) * j / k);
      if (q[1] < 700 && Math.abs(q[0]) < 900) continue;   // the drop from the manifold, which hangs on a wall
      const ok = rooms.some((r) => inside(q[0], q[1], r) && toEdge(q[0], q[1], r) >= clear - 1) || passages.some((r) => inside(q[0], q[1], r));
      const hit = obstacles.some((r) => inside(q[0], q[1], r) || toEdge(q[0], q[1], r) < clear - 1);
      if (!ok || hit) { n++; worst ||= q.map(Math.round); }
    }
  }
  return { n, worst };
}
/** The share of a room's floor (inside the wall clearance) that has a pipe within `reach`. */
function covered(paths, room, clear, reach) {
  let all = 0, near = 0;
  const xs = room.map((q) => q[0]), ys = room.map((q) => q[1]);
  const pts = paths.flatMap((p) => p.slice(1).map((b, i) => [p[i], b]));
  for (let x = Math.min(...xs) + 100; x < Math.max(...xs); x += 125) for (let y = Math.min(...ys) + 100; y < Math.max(...ys); y += 125) {
    if (!inside(x, y, room) || toEdge(x, y, room) < clear) continue;
    all++;
    if (pts.some(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k) <= reach; })) near++;
  }
  return near / all;
}

function manifold(count = 12, free = null, z = 500) {
  const ports = {};
  for (let i = 1; i <= count; i++) { const x = -((count - 1) * 50) / 2 + (i - 1) * 50; ports[i] = { flow: [x, 60, z], ret: [x, 140, z] }; }
  return { count, width: (count - 1) * 50 + 220, free: free || Array.from({ length: count }, (_, i) => i + 1), ports };
}

export async function ufhTests({ APP, ROOT, ok, editorFor, building, saved, OPS, danglingRefs, dec, count, meshOf, bbox }) {
  console.log('== underfloor heating loops: the geometry (FX.889)');
  const G = await import(path.join(APP, 'mep/ufh-geom.js'));
  const base = { spacing: 200, clearance: 100, od: 16, radius: 80, maxLength: 100000, z: 40, obstacles: [], passages: [], manifold: manifold() };
  const one = (poly, more = {}) => ({ rooms: [{ poly }], targets: [{ poly }], ...more });
  const hall = R(-3000, 0, 3000, 1800), roomA = R(-3000, 1900, -100, 5500), roomB = R(100, 1900, 3000, 5500);
  const SHAPES = [
    ['rectangle 4 × 4 m, meander', one(R(-2000, 0, 2000, 4000)), 0.85],
    ['rectangle 4 × 4 m, spiral', one(R(-2000, 0, 2000, 4000), { pattern: 'spiral' }), 0.85],
    ['L-shaped room, meander', one(L_SHAPE), 0.85],
    ['L-shaped room, spiral', one(L_SHAPE, { pattern: 'spiral' }), 0.85],
    ['room with a slanted wall', one([[-2000, 0], [3000, 0], [3000, 3000], [500, 4500], [-2000, 4500]]), 0.8],
    ['room with a column', one(R(-3000, 0, 3000, 5000), { obstacles: [R(-200, 2300, 200, 2700)] }), 0.8],
    ['56 m² room (several loops)', one(R(-4000, 0, 4000, 7000)), 0.85],
    ['hall and two rooms through doors', { rooms: [{ poly: hall }, { poly: roomA }, { poly: roomB }], targets: [{ poly: roomA }, { poly: roomB }, { poly: hall }], passages: [R(-1700, 1600, -900, 2100), R(900, 1600, 1700, 2100)] }, [0.85, 0.85, 0.5]],   // the hall the leads cross is only part covered, and says so
  ];
  for (const [name, c, share] of SHAPES) {
    const inp = { ...base, ...c };
    let r = null, why = '';
    try { r = G.planUfh(inp); } catch (e) { why = e.key || e.stack; }
    ok(!!r, name + ': loops are made', why);
    if (!r) continue;
    const paths = r.loops.map((l) => G.filletPath(l.points, inp.radius, Math.PI / 18).pts);
    const near = closest(paths, 60);
    ok(near >= inp.od + 1, name + ': no pipe crosses or touches itself or another (closest ' + Math.round(near * 10) / 10 + ' mm center to center)', near);
    const bend = Math.min(...paths.map(tightest));
    ok(bend >= inp.radius * 0.99, name + ': no bend tighter than ' + inp.radius + ' mm (tightest ' + Math.round(bend * 10) / 10 + ')', bend);
    const s = strays(paths, inp.rooms.map((x) => x.poly), inp.passages, inp.obstacles, inp.clearance);
    ok(!s.n, name + ': stays inside the rooms, ' + inp.clearance + ' mm off the walls, through doorways only', s.n + ' points out, e.g. ' + JSON.stringify(s.worst));
    ok(r.loops.every((l, i) => l.length <= inp.maxLength && Math.abs(l.length - G.filletPath(l.points, inp.radius).length) < 1), name + ': every loop within ' + inp.maxLength / 1000 + ' m (' + r.loops.map((l) => (l.length / 1000).toFixed(1)).join(', ') + ')');
    ok(r.loops.every((l) => l.gap[0] >= 2 * inp.radius - 0.5 && l.gap[1] <= inp.spacing * 1.1 + 0.5), name + ': coil spacing from ' + Math.round(Math.min(...r.loops.map((l) => l.gap[0]))) + ' to ' + Math.round(Math.max(...r.loops.map((l) => l.gap[1]))) + ' mm (set ' + inp.spacing + ')', JSON.stringify(r.loops.map((l) => l.gap)));
    const cov = inp.targets.map((t) => covered(paths, t.poly, inp.clearance, 260));
    ok(cov.every((x, i) => x >= (Array.isArray(share) ? share[i] : share)), name + ': pipe within 260 mm of ' + cov.map((x) => Math.round(x * 100) + '%').join(', ') + ' of the floor', JSON.stringify(cov));
    const low = cov.map((x, i) => [x, i]).filter(([x]) => x < 0.7);
    if (low.length) ok(low.every(([, i]) => r.loops.filter((l) => l.target === i).every((l) => l.covered < 0.7)), name + ': a part-covered room is reported as such (' + low.map(([, i]) => r.loops.filter((l) => l.target === i).map((l) => Math.round(l.covered * 100) + '%').join('+')).join(', ') + ')');
    const outs = r.loops.map((l) => l.outlet);
    ok(new Set(outs).size === outs.length && r.loops.every((l) => norm(sub(l.points[0], inp.manifold.ports[l.outlet].flow)) < 0.01 && norm(sub(l.points[l.points.length - 1], inp.manifold.ports[l.outlet].ret)) < 0.01), name + ': one outlet pair a loop, from its flow port back to its return port');
  }
  const key = (inp) => { try { G.planUfh(inp); return 'made'; } catch (e) { return e.key; } };
  const big = { ...base, ...one(R(-4000, 0, 4000, 7000)) };
  const short = G.planUfh({ ...big, maxLength: 50000 });
  ok(short.loops.length > G.planUfh(big).loops.length && short.loops.every((l) => l.length <= 50000), 'a shorter longest loop (50 m) splits the room into more loops, all within it', short.loops.map((l) => Math.round(l.length)).join());
  ok(key({ ...big, manifold: manifold(2) }) === 'mep.ufh.err.pairs', 'not enough free outlet pairs: refused, nothing made');
  ok(key({ ...base, ...one(R(-2000, 0, 2000, 4000)), spacing: 150 }) === 'mep.ufh.err.radius' && key({ ...base, ...one(R(-2000, 0, 2000, 4000)), spacing: 150, radius: 75 }) === 'made', 'spacing under twice the bend radius is refused; 150 mm with a 75 mm radius is made');
  ok(key({ ...base, rooms: [{ poly: hall }, { poly: roomA }], targets: [{ poly: roomA }], passages: [] }) === 'mep.ufh.err.reach', 'a room with no doorway to it is refused: no pipe goes through a wall');

  // ============================================================================================ in a model
  console.log('== underfloor heating loops in the model');
  const M = await import(path.join(APP, 'mep-model.js')), EQ = await import(path.join(APP, 'mep/equipment.js')), U = await import(path.join(APP, 'mep/ufh-model.js'));
  const CN = await import(path.join(APP, 'mep/connections.js')), MF = await import(path.join(APP, 'mep/manifold.js'));
  const B = await building(), L1 = B.levels[0].guid, L2 = B.levels[1].guid;
  const go = (o, label) => B.ed.modelChange(o, { label });
  const ring = R(0, 0, 9000, 8000);
  go(OPS.drawWalls({ storey: L1, segs: ring.map((p, i) => ({ a: p, b: ring[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: L2, extSide: 'right' }), 'walls');
  go(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 3000], b: [9000, 3000] }, { a: [4500, 3000], b: [4500, 8000] }], typeKey: 'int-2x4', topLevel: L2 }), 'partitions');
  const across = OPS.snapshotModel(B.ed).walls.find((x) => Math.abs(x.a[1] - 3000) < 1 && Math.abs(x.b[1] - 3000) < 1);
  go(OPS.placeOpening({ wall: across.guid, typeKey: 'door-single', offset: 1800, width: 900, face: 'left' }), 'door 1');
  go(OPS.placeOpening({ wall: across.guid, typeKey: 'door-single', offset: 6300, width: 900, face: 'left' }), 'door 2');
  // the manifold on the south wall's inner face, looking north into the hall
  const wallT = OPS.snapshotModel(B.ed).walls[0].t;
  go(EQ.placeEquipment({ storey: L1, kind: 'manifold', values: { outlets: '2' }, x: 4500, y: wallT / 2, z: 500, tag: 'UFH1' }), 'manifold');
  const mf = () => EQ.readEquipment(B.w()).find((e) => e.kind === 'manifold');
  let A = U.ufhAreas(B.w(), mf().guid);
  ok(A.areas.length === 3 && A.areas.every((x) => !x.loops) && A.free.length === 2, 'the manifold offers the 3 enclosed areas of its level and its 2 free pairs', A.areas.length + ' / ' + A.free);
  const rooms = A.areas.filter((x) => x.at[1] > 3000);
  const opts = { manifold: mf().guid, areas: A.areas.map((x) => x.key), outlines: [], ...U.ufhDefaults('mm') };
  let plan = null, why = '';
  try { plan = U.planUnderfloor(B.w(), opts); } catch (e) { why = (e.key || e.stack) + ' ' + JSON.stringify(e.fill || {}); }
  ok(!!plan, 'hall and two rooms through two doors are planned', why);
  if (!plan) return;
  ok(rooms.length === 2 && plan.loops.length >= 4 && plan.outlets === plan.loops.length && plan.change, plan.loops.length + ' loops; the manifold, with nothing on it yet, takes ' + plan.outlets + ' outlet pairs', JSON.stringify([plan.loops.length, plan.outlets]));
  const n0 = B.ed.changes.length;
  go(U.placeLoops(plan), 'Underfloor heating');
  let loops = U.readLoops(B.w());
  const txt = () => dec(B.ed.save());
  ok(B.ed.changes.length === n0 + 1 && loops.length === plan.loops.length && mf().values.outlets === String(plan.outlets), 'ONE undo step: the loops and the outlet count');
  ok(count(txt(), /IFCPIPESEGMENT\(/g) === loops.length && count(txt(), /IFCPIPEFITTING\(/g) === 1 && count(txt(), /IFCSWEPTDISKSOLID\(/g) === loops.length && /IFCARCINDEX/.test(txt()),
    'each loop is one IfcPipeSegment (no elbows: the only fitting is the manifold) with one swept disk along arcs');
  ok(!danglingRefs(txt()).length && count(txt(), /IFCRELCONNECTSPORTS\(/g) === 2 * loops.length, 'both ends of every loop are connected to the manifold\'s ports; no dangling references', count(txt(), /IFCRELCONNECTSPORTS\(/g));
  const res = CN.checkConnections(B.w());
  ok(!res.issues.some((i) => i.level === 'error' || i.code === 'ufh-loose' || (i.code === 'open-port' && /^(flow|return)-/.test(i.fill.port))), 'Check connections: no errors, no loose loop, no open outlet', JSON.stringify(res.issues.map((i) => i.code + ':' + (i.fill.port || ''))));
  const rows = U.loopSchedule(B.w());
  ok(rows.length === loops.length && rows.every((x) => x.tag === 'UFH1' && x.outlet >= 1 && x.area > 1 && x.spacing === 200 && x.length > 5000 && x.length <= 100000 && x.roomName), 'the schedule: manifold, outlet, room, area, spacing, pipe, length', JSON.stringify(rows.slice(0, 2).map((x) => [x.outlet, x.roomName, x.area, x.length])));
  // what the file holds is what was planned, in plan and in height
  const mesh = await meshOf(B.ed.save());
  const l0 = loops[0], V = mesh(l0.id), bb = V.length ? bbox(V) : null;
  const pl = G.filletPath(l0.points, l0.radius).pts, pb = [0, 1, 2].map((j) => [Math.min(...pl.map((q) => q[j])), Math.max(...pl.map((q) => q[j]))]);
  ok(bb && [0, 1].every((j) => Math.abs(bb[j][0] - pb[j][0]) < 12 && Math.abs(bb[j][1] - pb[j][1]) < 12) && Math.abs(bb[2][0] - (40 - 8)) < 2, 'the 3D body follows the planned pipe (' + V.length + ' vertices; underside at the pipe height)', JSON.stringify({ bb, pb }));
  // save and reopen
  const bytes = B.ed.save();
  saved.ufh = bytes;
  const B2 = await editorFor(bytes);
  const back = U.readLoops(B2.w());
  ok(back.length === loops.length && JSON.stringify(back.map((l) => [l.guid, l.outlet, l.length, l.points.length])) === JSON.stringify(loops.map((l) => [l.guid, l.outlet, l.length, l.points.length])), 'saved and reopened: the same loops');
  // turned to face out of the building: no pipe goes outdoors
  {
    go(U.removeLoops(U.readLoops(B.w()).map((l) => l.guid)), 'remove');
    go(EQ.changeEquipment(mf().guid, { rot: 180 }), 'turn');
    let e2 = '';
    try { U.planUnderfloor(B.w(), opts); e2 = 'made'; } catch (e) { e2 = e.key; }
    ok(e2 === 'mep.ufh.err.front', 'a manifold facing out of the building is refused', e2);
    B.ed.undo(); B.ed.undo();
  }
  // outlets in use are not offered again, to radiators or to more loops
  A = U.ufhAreas(B.w(), mf().guid);
  ok(!A.free.length && A.areas.every((x) => x.loops), 'every pair is taken and every area says it has loops', A.free.join() + ' ' + A.areas.map((x) => x.loops));
  let err = '';
  try { U.planUnderfloor(B.w(), { ...opts, areas: [], outlines: [R(500, 500, 2500, 2500)] }); } catch (e) { err = e.key; }
  ok(err === 'mep.ufh.err.pairs', 'a manifold with no free pair says so', err);
  err = '';
  try { U.planUnderfloor(B.w(), opts); } catch (e) { err = e.key; }
  ok(err === 'mep.ufh.err.has', 'an area that has loops is refused until they are removed', err);
  let mfErr = '';
  go(EQ.placeEquipment({ storey: L1, kind: 'radiator', x: 8000, y: 1500, z: 150 }), 'radiator');
  try { MF.planManifold(B.w(), { manifold: mf().guid, storeyGuid: L1, radiators: MF.radiatorsFor(B.w(), mf().guid).map((r) => r.guid), generator: null }); } catch (e) { mfErr = e.key; }
  ok(mfErr === 'mep.mf.err.full', 'Connect radiators leaves the loops\' outlets alone', mfErr);
  B.ed.undo();   // the radiator
  // moving the manifold leaves the loops: the check says so
  go(EQ.changeEquipment(mf().guid, { x: 4300 }), 'move');
  ok(CN.checkConnections(B.w()).issues.filter((i) => i.code === 'ufh-loose').length === loops.length, 'a manifold moved away: Check connections lists every loop as loose');
  B.ed.undo();
  ok(!CN.checkConnections(B.w()).issues.some((i) => i.code === 'ufh-loose') && count(txt(), /IFCRELCONNECTSPORTS\(/g) === 2 * loops.length, 'undone: connected again');
  go(U.removeLoops(U.readLoops(B.w()).map((l) => l.guid)), 'remove');
  ok(!U.readLoops(B.w()).length && !count(txt(), /IFCSWEPTDISKSOLID\(/g) && !count(txt(), /IFCRELCONNECTSPORTS\(/g) && !danglingRefs(txt()).length, 'removing the loops leaves nothing of them');
  B.ed.undo();
  ok(U.readLoops(B.w()).length === loops.length, 'and undo brings them back');
  B.ed.undo(); // the loops themselves
  ok(!U.readLoops(B.w()).length && mf().values.outlets === '2' && !danglingRefs(txt()).length, 'one undo takes back the whole generation');
  // IFC2X3 (mm) and an IFC4 file in feet: a drawn outline on the DetailCraft fixtures
  for (const [file, out] of [['ios-steel-ifc2x3.ifc', 'ufhx3'], ['ios-steel-ifc4-feet.ifc', 'ufhft']]) {
    const p = path.join(ROOT, 'tools/detailcraft-test/fixtures', file);
    if (!fs.existsSync(p)) { console.log('  --   no ' + file); continue; }
    const F = await editorFor(fs.readFileSync(p));
    const st = F.levels[0].guid;
    F.ed.modelChange(EQ.placeEquipment({ storey: st, kind: 'manifold', values: { outlets: '4' }, x: 100000, y: 100000, z: 500 }), { label: 'manifold' });
    const m = EQ.readEquipment(F.w()).find((e) => e.kind === 'manifold');
    let pl = null, why = '';
    try { pl = U.planUnderfloor(F.w(), { manifold: m.guid, areas: [], outlines: [R(98000, 100000, 102000, 104000)], ...U.ufhDefaults(out === 'ufhft' ? 'ft' : 'mm') }); F.ed.modelChange(U.placeLoops(pl), { label: 'ufh' }); } catch (e) { why = (e.key || e.stack) + ' ' + JSON.stringify(e.fill || {}); }
    const t = dec(F.ed.save()), n = pl?.loops.length || 0;
    ok(n && U.readLoops(F.w()).length === n && !danglingRefs(t).length && count(t, /IFCSWEPTDISKSOLID\(/g) >= n && (out === 'ufhx3' ? count(t, /IFCFLOWSEGMENT\('/g) >= n : count(t, /IFCPIPESEGMENT\('/g) === n), file + ': ' + n + ' loop(s) written (' + (out === 'ufhx3' ? 'IfcFlowSegment, polyline' : 'IfcPipeSegment, in feet') + ')', why);
    const V = n ? (await meshOf(F.ed.save()))(U.readLoops(F.w())[0].id) : [];
    ok(V.length > 200, file + ': the loop is drawn in 3D', V.length);
    saved[out] = F.ed.save();
  }

  // a drawn outline, with no walls at all
  const O = await building();
  O.ed.modelChange(EQ.placeEquipment({ storey: O.levels[0].guid, kind: 'manifold', values: { outlets: '4' }, x: 0, y: 0, z: 500 }), { label: 'manifold' });
  const om = EQ.readEquipment(O.w())[0];
  let op2 = null, w2 = '';
  try { op2 = U.planUnderfloor(O.w(), { manifold: om.guid, areas: [], outlines: [R(-2000, 0, 2000, 4000)], ...U.ufhDefaults('mm') }); } catch (e) { w2 = e.key || e.stack; }
  ok(op2 && op2.loops.length >= 1 && !op2.change, 'no rooms: a drawn outline is heated and the manifold keeps its 4 pairs', w2);
}
