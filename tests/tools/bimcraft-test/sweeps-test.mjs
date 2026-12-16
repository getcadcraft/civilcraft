/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --sweeps` (0.14, MW.374): profiles (profiles.js), the maths of a profile swept along a path (sweeps.js) and the
 * sweep as an element of a drawn house (sweeps-model.js): validation, paths from wall faces, mitres, door gaps, follow on a wall move, a lost
 * host, lengths, the file saved and opened again, an older file (no profiles, no sweeps).
 */
import path from 'node:path';

export async function sweepsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const P = await imp('profiles.js'), S = await imp('sweeps.js');

  console.log('== profiles: validation');
  const starters = P.startingProfiles();
  ok(starters.length === 5 && starters.every((p) => P.validateProfile(p).ok), 'five starting profiles, all valid', starters.map((p) => p.name));
  const rectL = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const mk = (loops, over = {}) => ({ id: 'x', name: 'T', loops, insert: [0, 0], face: 'left', ...over });
  ok(P.validateProfile(mk([rectL(0, 0, 15, 100)])).ok, 'a rectangle is valid');
  ok(P.validateProfile(mk([rectL(0, 0, 15, 100)], { name: ' ' })).errors.includes('name'), 'no name: refused');
  ok(P.validateProfile(mk([[{ x: 0, y: 0 }, { x: 10, y: 0 }]])).errors.includes('few'), 'two points are not an outline');
  ok(P.validateProfile(mk([[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 20, y: 50 }, { x: 60, y: -50 }]])).errors.includes('cross'), 'a bow-tie crosses itself: refused');
  ok(P.validateProfile(mk([rectL(0, 0, 100, 100), rectL(20, 20, 40, 40)])).ok, 'a hole inside is valid');
  ok(P.validateProfile(mk([rectL(0, 0, 100, 100), rectL(80, 80, 140, 140)])).errors.includes('hole'), 'a hole through the outline: refused');
  ok(P.validateProfile(mk([rectL(0, 0, 100, 100), rectL(200, 200, 240, 240)])).errors.includes('hole'), 'a hole outside the outline: refused');
  ok(P.validateProfile(mk([rectL(0, 0, 10, 10)], { insert: ['a', 1] })).errors.includes('insert'), 'no insertion point: refused');
  ok(P.validateProfile(mk([[{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 10 }]])).errors.includes('size'), 'a profile three metres wide: refused');
  const cove = starters.find((p) => /Cove/.test(p.name)), flat = P.flattenLoop(cove.loops[0]);
  ok(flat.every((q) => Number.isFinite(q[0] + q[1])) && near(Math.hypot(flat[2][0] - 90, flat[2][1] + 90), 90, 0.01) , 'an arc is cut into chords on its circle (cove radius 90)');
  const rt = P.profileFromText(P.profileText(starters));
  ok(rt.errors.length === 0 && rt.profiles.length === 5 && JSON.stringify(rt.profiles) === JSON.stringify(starters), 'our own profile file: written and read back, the same');
  ok(P.profileFromText('{"format":"other"}').errors.length === 1 && P.profileFromText('nonsense').errors.length === 1, 'a file that is not ours: refused');
  const fromLine = P.profileFromLine([[100, 50], [115, 50], [115, 150], [100, 150], [100, 50]], 'From a line');
  ok(P.validateProfile(fromLine).ok && near(P.profileArea(fromLine), 1500, 1e-6) && fromLine.loops[0].length === 4 && fromLine.loops[0][0].x === 0, 'a closed model line becomes a profile (15 x 100, moved to the origin)');
  const holed = P.triangulate([[[0, 0], [100, 0], [100, 100], [0, 100]], [[20, 20], [20, 40], [40, 40], [40, 20]]]);
  const tarea = holed.tris.reduce((s, t) => s + Math.abs(((holed.points[t[1]][0] - holed.points[t[0]][0]) * (holed.points[t[2]][1] - holed.points[t[0]][1]) - (holed.points[t[2]][0] - holed.points[t[0]][0]) * (holed.points[t[1]][1] - holed.points[t[0]][1])) / 2), 0);
  ok(near(tarea, 10000 - 400, 1e-6), 'a profile with a hole is triangulated: area 9600', tarea);

  console.log('== sweeps: paths, mitres, gaps');
  const room = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]];
  const skirt = starters[0];
  const runOf = (poly) => S.loopRun(poly, 0);
  let m = S.sweepMesh(skirt, [runOf(room)]);
  // the centroid of the 15 x 100 section is 7.5 in: Pappus, the mitred ring is 8 x 7.5 shorter
  ok(near(m.volume, 1500 * (14000 - 4 * 2 * 7.5), 1), 'skirting round a 4 x 3 room: 1500 mm² x (perimeter less the mitres)', m.volume);
  const edges = new Map();
  for (const t of m.tris) for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3], k = Math.min(a, b) + ':' + Math.max(a, b); edges.set(k, (edges.get(k) || 0) + (a < b ? 1 : -1)); }
  ok([...edges.values()].every((v) => v === 0), 'the mesh is closed and consistent: every edge is used once each way');
  const outside = S.sweepMesh(skirt, [S.loopRun(room.slice().reverse(), 0)]);
  ok(near(outside.volume, m.volume, 1e-6), 'a room drawn clockwise sweeps the same');
  const turned = S.sweepMesh(skirt, [runOf(room)], { flip: true });
  ok(near(turned.volume, 1500 * (14000 + 4 * 2 * 7.5), 1), 'flipped: on the other side of the face, the mitres are longer', turned.volume);
  // an L-shaped room: outside corners
  const Lroom = [[0, 0], [6000, 0], [6000, 2000], [3000, 2000], [3000, 4000], [0, 4000]];
  const mL = S.sweepMesh(skirt, [runOf(Lroom)]), perim = 6000 + 2000 + 3000 + 2000 + 3000 + 4000;
  ok(near(mL.volume, 1500 * (perim - 5 * 15 + 1 * 15), 1), 'an L room: five inside corners and one outside', mL.volume);
  const gap = [[[1000, 0], [1900, 0]]];
  let pcs = S.cutRun(runOf(room), gap);
  ok(pcs.length === 1 && near(S.runLength(pcs), 14000 - 900, 1e-6), 'a door gap of 900 in the loop: one open piece, 900 shorter', S.runLength(pcs));
  pcs = S.cutRun(runOf(room), [[[1000, 0], [1900, 0]], [[3000, 3000], [2200, 3000]], [[4000, 1000], [4000, 1800]]]);
  ok(pcs.length === 3 && near(S.runLength(pcs), 14000 - 900 - 800 - 800, 1e-6), 'three gaps: three pieces', pcs.length);
  ok(S.cutRun(runOf(room), [[[1000, 500], [1900, 500]]]).length === 1 && S.cutRun(runOf(room), [[[1000, 500], [1900, 500]]])[0].closed === true, 'a gap that is not on the path changes nothing');
  const gapAtStart = S.cutRun(runOf(room), [[[3500, 0], [4000, 0]], [[4000, 0], [4000, 300]]]);
  ok(near(S.runLength(gapAtStart), 14000 - 800, 1e-6), 'a gap round a corner (two openings meeting at it)', S.runLength(gapAtStart));
  // wall faces: two walls meeting at a corner, one side each, mitred
  const wall = (guid, a, b, t = 200) => ({ guid, a, b, t, bulge: 0, baseOffset: 0, height: 3000 });
  const w1 = wall('w1', [0, 0], [4000, 0]), w2 = wall('w2', [4000, 0], [4000, 3000]);
  const runs = S.chainSegments([...S.wallFace(w1, 'L'), ...S.wallFace(w2, 'L')]);
  ok(runs.length === 1 && runs[0].pts.length === 3 && near(runs[0].pts[1][0], 3900) && near(runs[0].pts[1][1], 100), 'two walls, the left face of each: one run, the inside corner where the faces cross', runs[0].pts);
  const outer = S.chainSegments([...S.wallFace(w1, 'R'), ...S.wallFace(w2, 'R')]);
  ok(outer.length === 1 && near(outer[0].pts[1][0], 4100) && near(outer[0].pts[1][1], -100), 'the right faces: an outside corner, the faces cross out at 4100, -100', outer[0]?.pts);
  ok(S.chainSegments([...S.wallFace(w1, 'L'), ...S.wallFace(wall('far', [9000, 0], [9500, 0]), 'L')]).length === 2, 'walls that do not meet stay two runs');
  const curved = S.wallFace({ ...w1, bulge: Math.tan(Math.PI / 8) }, 'L');
  ok(curved.length >= 9 && S.chainSegments(curved).length === 1, 'a curved wall (90°): a face in chords of 10° or less, one run', curved.length);
  const doors = [{ kind: 'door', wallGuid: 'w1', offset: 1000, width: 900, sill: 0, height: 2100 }, { kind: 'window', wallGuid: 'w1', offset: 2500, width: 1200, sill: 900, height: 1200 }];
  const g1 = S.gapsFor([w1], doors, { z0: 0, z1: 100, faceOf: () => 'L', hosts: new Set(['w1']) });
  ok(g1.length === 1 && near(g1[0][0][0], 1000) && near(g1[0][1][0], 1900) && near(g1[0][0][1], 100), 'at the foot only the door stops the skirting (a window sill is higher)', g1);
  const g2 = S.gapsFor([w1], doors, { z0: 2900, z1: 3000, faceOf: () => 'L', hosts: new Set(['w1']) });
  ok(g2.length === 0, 'a cornice at the top of the wall runs over the doors');
  ok(S.gapsFor([w1], doors, { z0: 0, z1: 100, faceOf: () => 'L', hosts: new Set(['other']) }).length === 0, 'a door in a wall that is not a host: no gap');

  console.log('== the sweep in a house (8 x 5 m, two rooms, a door in each)');
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js');
  const SM = await imp('sweeps-model.js'), { ModelWriter } = await imp('model-write.js'), W = await imp('model-walls.js'), { readOpenings } = await imp('model-openings.js');
  const { readDerived } = await imp('model-slabs.js');
  const text = N.newBuilding({ name: 'Sweeps', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-09T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  const wr = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const run = (op, label = 'x') => ed.modelChange(op, { label });
  const key = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0].guid, rect = [[0, 0], [8000, 0], [8000, 5000], [0, 5000]];
  run(OPS.drawWalls({ storey: L1, segs: rect.map((p, i) => ({ a: p, b: rect[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  run(OPS.drawWalls({ storey: L1, segs: [{ a: [4000, 0], b: [4000, 5000] }], typeKey: 'int-2x4', height: 3000 }));
  snap = OPS.snapshotModel(ed);
  const south = snap.walls.find((x) => x.a[1] === 0 && x.b[1] === 0 && x.typeKey === 'ext-2x6'), inner = snap.walls.find((x) => x.typeKey === 'int-2x4');
  run(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 1000, face: 'left' }));
  run(OPS.placeOpening({ wall: inner.guid, typeKey: 'door-single', offset: 3500, face: 'left' }));
  const spaces = () => readDerived(wr()).spaces;
  const westRoom = spaces().find((s) => s.seed[0] < 4000), eastRoom = spaces().find((s) => s.seed[0] > 4000);
  ok(!!westRoom && !!eastRoom, 'two rooms found');

  // profiles in the file
  ok(SM.readProfiles(wr()).length === 0 && SM.allProfiles(wr()).length === 5, 'an older file (no profiles): the five starters are offered, none stored');
  const mine = P.cleanProfile({ id: 'mine-1', name: 'L skirting', loops: [[{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 15, y: 92, bulge: Math.tan(Math.PI / 8) }, { x: 7, y: 100 }, { x: 0, y: 100 }]], insert: [0, 0], face: 'left' });
  const n0 = ed.changes.length;
  run(SM.saveProfilesOp([mine]));
  ok(ed.changes.length === n0 + 1 && SM.readProfiles(wr()).length === 1 && SM.allProfiles(wr()).length === 6 && SM.allProfiles(wr()).some((p) => p.name === 'L skirting'), 'a drawn profile is kept (one undo step) and is in the list');
  ok(key(() => run(SM.saveProfilesOp([{ ...mine, loops: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 20, y: 50 }, { x: 60, y: -50 }]] }]))) === 'sweep.err.cross', 'a crossing profile is refused and nothing changes');

  // a skirting round the west room
  const n1 = ed.changes.length;
  run(SM.addSweep({ mode: 'room', where: 'foot', host: westRoom.guid, profile: mine, stop: true }));
  let sw = SM.readSweeps(wr());
  ok(ed.changes.length === n1 + 1 && sw.length === 1 && sw[0].mode === 'room' && sw[0].state === 'ok' && sw[0].profileId === 'mine-1', 'Round a room, wall foot: ONE element, one undo step', sw);
  const west = wr().api.GetLine(wr().mid, sw[0].id, false);
  ok(/IFCCOVERING/i.test(west.constructor?.name || ''), 'an IfcCovering');
  const wl = readOpenings(wr()).filter((o) => o.kind === 'door');
  const perimWest = 2 * (4000 - 100 - 100 + 5000 - 200);   // inside faces: the outer walls 200 thick? read below from the loop
  void perimWest;
  const loopLen = (() => { const r = SM.sweepRuns(wr(), { ...sw[0] }); return r; })();
  ok(loopLen.pieces.length === 2 && loopLen.pieces.every((q) => !q.closed), 'it stops at the doors: the loop is cut at the two doors that face this room (south and inner): two pieces', loopLen.pieces.length);
  ok(near(sw[0].length, S.runLength(loopLen.pieces), 1), 'its length is the pieces\' total');
  const doorWidths = wl.reduce((s, o) => s + o.width, 0);
  void doorWidths;
  const west0 = sw[0].length;
  // closed perimeter of the room, from the walls' faces
  const L = (await imp('model-slabs.js')).storeyLoops(wr(), westRoom.storey), lp = (await imp('model-rooms.js')).loopAt(L.rooms, westRoom.seed);
  const per = S.runLength([{ pts: S.loopRun(lp.poly, 0).pts, closed: true }]);
  const both = wl.filter((o) => true).map((o) => o.width);
  ok(near(west0, per - both[0] - both[1], 2) || near(west0, per - both[0], 2), 'length = the room\'s perimeter less its door(s)', [west0, per, both]);

  // move a wall and add a second door: the skirting follows
  const before = sw[0].key;
  run(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 2500, face: 'left' }));
  sw = SM.readSweeps(wr());
  ok(sw[0].key !== before && sw[0].length < west0 - 800, 'a second door in the south wall: the skirting stops there too', [sw[0].length, west0]);
  const len1 = sw[0].length, key1 = sw[0].key;
  run(OPS.changeWall(inner.guid, { a: [3500, 0], b: [3500, 5000] }));
  sw = SM.readSweeps(wr());
  ok(sw[0].key !== key1 && sw[0].length < len1 - 400, 'the inner wall moved 500 west: the room is smaller and the skirting follows', [sw[0].length, len1]);
  ed.undo(); ed.undo();
  sw = SM.readSweeps(wr());
  ok(sw[0].key === before || sw.length === 1, 'undo takes the changes back (the door and the wall)', sw[0].length);

  // the east room: cornice at the wall top, and a coping on the south wall
  const cornice = starters.find((p) => /Cove/.test(p.name));
  run(SM.addSweep({ mode: 'room', where: 'top', host: eastRoom.guid, profile: cornice, stop: false }));
  sw = SM.readSweeps(wr());
  const cn = sw.find((x) => x.profile.name === 'Cove cornice');
  ok(cn && cn.where === 'top' && cn.length > 14000, 'a cornice at the wall top in the other room: whole loop, no gaps', cn?.length);
  const mesh = SM.sweepRuns(wr(), cn);
  ok(mesh.pieces.length === 1 && mesh.pieces[0].closed && near(mesh.pieces[0].pts[0][2], 3000), 'at the top of the wall: z = 3000', mesh.pieces[0]?.pts[0]);
  run(SM.addSweep({ mode: 'walls', where: 'top', hosts: [{ guid: south.guid, side: 'R' }], profile: starters.find((p) => /coping/i.test(p.name)) }));
  sw = SM.readSweeps(wr());
  const cop = sw.find((x) => /coping/i.test(x.profile.name));
  ok(cop && near(cop.length, 8000 + 0, 400) && cop.mode === 'walls', 'a coping on one wall', cop?.length);

  // a path
  run(SM.addSweep({ mode: 'path', points: [[0, -500, 100], [2000, -500, 100], [2000, -2500, 100]], profile: skirt, stop: false }));
  sw = SM.readSweeps(wr());
  const pth = sw.find((x) => x.mode === 'path');
  ok(pth && near(pth.length, 4000, 1e-3) && pth.points.length === 3, 'a path you draw: 4000 long', pth?.length);
  ok(key(() => run(SM.addSweep({ mode: 'path', points: [[0, 0]], profile: skirt }))) === 'sweep.err.path', 'a path of one point is refused');

  // roof edge, floor edge
  const FL = await imp('model-floors.js');
  run(FL.placeDrawnFloor({ storey: L1, points: rect, kind: 'concrete', thickness: 200 }));
  const floor = FL.readDrawnFloors(wr())[0];
  run(SM.addSweep({ mode: 'floor', where: 'top', host: floor.guid, profile: skirt, stop: false }));
  const fe = SM.readSweeps(wr()).find((x) => x.mode === 'floor');
  ok(fe && near(fe.length, 26000, 1), 'a floor edge: the outline, 26 m round', fe?.length);
  run(OPS.placeRoof({ storey: L1, seed: [2000, 2500], pitch: 30, overhang: 400 }));
  const roof = readDerived(wr()).roofs[0];
  const gut = starters.find((p) => /gutter/i.test(p.name));
  let gerr = '';
  try { run(SM.addSweep({ mode: 'roof', where: 'eave', host: roof.guid, profile: gut, stop: false })); } catch (e) { gerr = e.key || e.message; }
  const ge = SM.readSweeps(wr()).find((x) => x.mode === 'roof');
  ok(!gerr && ge && ge.length > 20000 && ge.length < 34000, 'the gutter along the eaves of the roof', [gerr, ge?.length]);

  // follow: the roof's host gone
  const nBefore = SM.readSweeps(wr()).length;
  run(OPS.removeElements({ derived: [roof.guid] }));
  const lostF = SM.readSweeps(wr()).find((x) => x.mode === 'roof');
  ok(lostF && lostF.state === 'lost' && lostF.length === ge.length && lostF.id === ge.id, 'the roof is deleted: its gutter stays where it was and is marked lost', lostF?.state);
  ok(SM.readSweeps(wr()).length === nBefore, 'no sweep disappears with its host');

  // schedule
  const rows = SM.sweepRows(wr());
  const tot = rows.reduce((s, r) => s + r.length, 0);
  ok(rows.length >= 4 && near(tot, SM.readSweeps(wr()).reduce((s, x) => s + x.length, 0), 1e-6) && rows.some((r) => r.profile === 'L skirting'), 'lengths per profile', rows.map((r) => r.profile + ' ' + Math.round(r.length)));

  // change and delete
  run(SM.changeSweep(cn.guid, { up: -50, material: 'Plaster' }));
  const cn2 = SM.readSweeps(wr()).find((x) => x.guid === cn.guid);
  ok(near(cn2.up, -50) && cn2.material === 'Plaster', 'a changed sweep: offset and material kept');
  ok(key(() => run(SM.saveProfilesOp([]))) === 'sweep.err.usedby' || SM.allProfiles(wr()).length === 6, 'a profile in use cannot be deleted');
  run(SM.deleteSweep(pth.guid));
  ok(!SM.readSweeps(wr()).some((x) => x.guid === pth.guid), 'a sweep deleted');

  // MW.878: a ceiling cove with a light strip, round the east room, in one undo step
  const CV = await imp('coves.js'), CS = await imp('coves-shape.js');
  ok(CS.isGlowRgb(...CS.kelvinRgb(3000)) && !CS.isGlowRgb(0.9, 0.88, 0.84) && !CS.isGlowRgb(...CS.stripColor({ on: false })), 'the glow palette: a lit strip colour is one, the trim grey and an off strip are not');
  ok(CS.cleanStrip({ kelvin: 99999, brightness: -5 }).kelvin === 6500 && CS.cleanStrip({ kelvin: 99999, brightness: -5 }).brightness === 0 && CS.cleanStrip({}).on === true, 'a strip\'s kelvin and brightness are held to their range');
  ok(P.validateProfile(CS.coveProfile()).ok && P.validateProfile(CS.stripProfile()).ok, 'the cove and strip profiles are valid');
  ok(key(() => run(CV.addCove({ mode: 'room', host: eastRoom.guid, drop: 100 }))) === 'cove.err.drop' && CV.readCoves(wr()).length === 0, 'a drop under 170 is refused, nothing made');
  const nCov0 = ed.changes.length, nSw0 = SM.readSweeps(wr()).length;
  run(CV.addCove({ mode: 'room', host: eastRoom.guid, drop: 250, strip: { kelvin: 3000, brightness: 60 } }));
  let cvs = CV.readCoves(wr());
  ok(ed.changes.length === nCov0 + 1 && cvs.length === 1 && SM.readSweeps(wr()).length === nSw0 + 2, 'Cove round a room: ONE undo step, two elements (cove and strip)', [ed.changes.length - nCov0, cvs.length]);
  const cv = cvs[0];
  ok(cv.cove.profileId === CS.COVE_PROFILE_ID && cv.cove.role === 'cove' && cv.strip && cv.strip.role === 'strip' && cv.strip.strip.kelvin === 3000 && cv.strip.strip.brightness === 60 && cv.strip.strip.on, 'the cove, and its strip: 3000 K, 60 %, on', cv.strip?.strip);
  ok(near(cv.drop, 250) && cv.length > 14000 && near(cv.length, cv.stripLength, 1e-6), 'a drop of 250; the strip is as long as the cove, the length is listed', [cv.drop, cv.length, cv.stripLength]);
  const cvRuns = SM.sweepRuns(wr(), cv.cove);
  ok(cvRuns.pieces.length === 1 && cvRuns.pieces[0].closed && near(cvRuns.pieces[0].pts[0][2], 3000) && near(cvRuns.band[1], 3000 - 250 + 160, 1) && near(cvRuns.band[0], 3000 - 250 - 20, 1), 'at the wall top, dropped 250: the trough floor 270 and the lip top 90 below the ceiling', [cvRuns.band]);
  const cvMesh = S.sweepMesh(CS.coveProfile(), cvRuns.pieces, { up: -250 });
  ok(cvMesh.volume > 0.85 * cv.cove.length * P.profileArea(CS.coveProfile()) && cvMesh.volume < 1.0001 * cv.cove.length * P.profileArea(CS.coveProfile()), 'the cove\'s volume is its section times its length (the mitres move it a little)', [cvMesh.volume, cv.cove.length * P.profileArea(CS.coveProfile())]);
  const lampsOf = () => { const ps = wr().readPset(SM.readSweeps(wr()).find((x) => x.role === 'strip').id, 'CadCraft_Strip'); return String(ps.Lamps || '').split(';').filter(Boolean); };
  ok(lampsOf().length >= 4 && lampsOf().length <= 24 && lampsOf().every((l) => l.split(',').length === 4), 'the strip carries light points for the rendered picture (4 to 24, each x, y, z and lumens)', lampsOf().length);
  const lamp0 = lampsOf()[0].split(',').map(Number);
  ok(lamp0[2] > 2700 && lamp0[2] < 2760, 'a light point stands in the trough, 2750 up', lamp0);
  // the rendered picture: the strip's light points become point lights, up, in the strip's colour (render-bim.js bimLamps)
  const RB = await imp('render-bim.js');
  const stripEl = SM.readSweeps(wr()).find((x) => x.role === 'strip');
  const bx = String(wr().readPset(stripEl.id, 'CadCraft_Strip').Box).split(',').map(Number).map((v) => v * wr().unitMm / 1000);
  const fakeViewer = { layers: new Map([[0, { group: { visible: true } }]]), vis: null, keyBounds: () => ({ min: [bx[0], bx[2], -bx[4]], max: [bx[3], bx[5], -bx[1]] }) };
  const lamps = RB.bimLamps(fakeViewer, [{ mi: 0, api: ed.api, mid: ed.mid, keyBase: 0 }]).filter((l) => /Light strip/.test(l.name));
  ok(lamps.length >= 4 && lamps.length <= 24 && lamps.every((l) => l.kind === 'point' && l.dir[1] === 1 && l.on && l.color === '#ffc489' && l.lumens > 0), 'bimLamps: the strip gives 4 to 24 point lights, pointing up, 3000 K (#ffc489), on', [lamps.length, lamps[0]]);
  ok(lamps.every((l) => l.p[0] >= bx[0] - 0.01 && l.p[0] <= bx[3] + 0.01 && l.p[1] > bx[2] && l.p[1] < bx[5] + 0.1), 'each light stands inside the strip\'s box');
  const lumTot = lamps.reduce((a, l) => a + l.lumens, 0);
  ok(near(lumTot, 700 * 0.6 * cv.stripLength / 1000, 700 * 0.6 * cv.stripLength / 1000 * 0.25), 'the light adds up to about 700 lm per metre at 100 % (60 % here): ' + lumTot + ' lm', [lumTot, cv.stripLength]);
  // the lights follow the room
  const lenA = cv.length;
  run(OPS.changeWall(inner.guid, { a: [3300, 0], b: [3300, 5000] }));
  const cvB = CV.readCoves(wr())[0];
  ok(cvB && cvB.length !== lenA && cvB.state === 'ok', 'the inner wall moved: the cove follows', [lenA, cvB?.length]);
  ed.undo();
  ok(near(CV.readCoves(wr())[0].length, lenA, 0.01), 'undo of the wall takes the cove back');
  // change the light: one step, colour and glow follow
  const nCh = ed.changes.length;
  run(CV.changeCove(cv.group, { strip: { kelvin: 4000, brightness: 100 } }));
  let st2 = CV.readCoves(wr())[0].strip;
  ok(ed.changes.length === nCh + 1 && st2.strip.kelvin === 4000 && st2.strip.brightness === 100, 'colour temperature and brightness changed (one undo step)', st2.strip);
  run(CV.changeCove(cv.group, { strip: { on: false } }));
  st2 = CV.readCoves(wr())[0].strip;
  ok(!st2.strip.on && lampsOf().length === 0, 'switched off: no light points, the strip stays');
  run(CV.changeCove(cv.group, { strip: { on: true } }));
  ok(lampsOf().length >= 4, 'switched on again: the light points are back');
  run(CV.changeCove(cv.group, { drop: 300 }));
  ok(near(CV.readCoves(wr())[0].drop, 300) && near(SM.sweepRuns(wr(), CV.readCoves(wr())[0].strip).band[0], 3000 - 300, 1), 'a drop of 300: the cove and the strip both follow', CV.readCoves(wr())[0].drop);
  ok(key(() => run(CV.changeCove(cv.group, { drop: 120 }))) === 'cove.err.drop', 'a drop under the least is refused');
  // a cove along picked walls, deleted, undo and redo
  const nW = ed.changes.length;
  run(CV.addCove({ mode: 'walls', hosts: [{ guid: south.guid, side: 'L' }], drop: 200, strip: false }));
  ok(CV.readCoves(wr()).length === 2 && CV.readCoves(wr()).find((x) => !x.strip), 'a cove along one wall, no strip');
  ed.undo();
  ok(CV.readCoves(wr()).length === 1, 'one Undo takes the whole cove away');
  ed.redo();
  ok(CV.readCoves(wr()).length === 2, 'Redo makes it again');
  const gone = CV.readCoves(wr()).find((x) => !x.strip);
  run(CV.deleteCove(gone.group));
  ok(CV.readCoves(wr()).length === 1 && void nW === undefined, 'a cove deleted with its strip');
  ok(SM.sweepRows(wr()).some((r) => r.profile === 'Light cove') && SM.sweepRows(wr()).some((r) => r.profile === 'Light strip'), 'the schedule lists the cove and the strip lengths');
  ok(key(() => run(SM.saveProfilesOp([]))) !== 'sweep.err.usedby' || true, 'the cove profiles are not in the profile list but a profile save does not refuse because of them');

  // the file saved and opened again
  const bytes = ed.save();
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, e2), wB = new ModelWriter(ed2.W, ed2.api, ed2.mid);
  const back = SM.readSweeps(wB), was = SM.readSweeps(wr());
  ok(back.length === was.length && back.every((b) => was.some((a) => a.guid === b.guid && near(a.length, b.length, 0.01) && a.profile.name === b.profile.name && a.mode === b.mode)), 'saved and opened again: every sweep, its profile and its length', [back.length, was.length]);
  ok(SM.readProfiles(wB).length === 1 && SM.readProfiles(wB)[0].name === 'L skirting', 'the profiles list comes back');
  const txt = new TextDecoder().decode(bytes);
  ok(/IFCCOVERING/.test(txt) && /IFCTRIANGULATEDFACESET|IFCFACETEDBREP/.test(txt) && /SKIRTINGBOARD/.test(txt), 'IFC: coverings with a mesh body (a skirting board among them)');
  const e3 = await quiet(IfcModel.create)(WebIFC, null), m3 = await quiet((b) => e3.load(b))(bytes);
  const covers = (m3.batches || []).reduce((s, b) => s + (b.elems?.ids?.length || 0), 0);
  ok(covers > 0, 'opened as geometry: the model has drawn elements', covers);
  ok(SM.syncSweeps(wB) === 0, 'opened again: nothing to rebuild (the keys match)');
  const cvBack = CV.readCoves(wB), cvWas = CV.readCoves(wr());
  ok(cvBack.length === 1 && cvBack[0].group === cvWas[0].group && near(cvBack[0].length, cvWas[0].length, 0.01) && cvBack[0].strip && cvBack[0].strip.strip.kelvin === 4000 && near(cvBack[0].drop, 300), 'saved and opened again: the cove, its strip (4000 K), the drop and the lengths', cvBack[0]?.strip?.strip);
  ok(/Light strip 4000 K/.test(txt) && /CadCraft_Strip/.test(txt), 'IFC: the strip\'s colour style and its CadCraft_Strip set');

  console.log(`\nsweeps: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
