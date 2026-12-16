/* SPDX-License-Identifier: Apache-2.0 */
/**
 * room-draw-test.mjs — MW.265: draw a room in one step, join rooms, finish walls. DOM-free on BimCraft's real IFC model:
 *   node bin/test-bimcraft.mjs --roomdraw
 * Millimetres. The wall type is generic-100 (100 mm), so every expected number is worked in the comment beside it.
 */
import path from 'node:path';

export async function roomDrawMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js');
  const RD = await imp('room-draw.js'), FW = await imp('room-finish-walls.js'), MW = await imp('model-walls.js'), MS = await imp('model-slabs.js');
  const MO = await imp('model-openings.js'), WS = await imp('wall-shape.js'), RB = await imp('room-bounds.js'), SO = await imp('spaces-ops.js'), MR = await imp('model-rooms.js');
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const fresh = async () => open(new TextEncoder().encode(N.newBuilding({ name: 'Rooms', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'rooms.ifc', now: new Date('2026-12-07T12:00:00Z') })));
  let ed = await fresh();
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = () => OPS.snapshotModel(ed).levels[0];
  const walls = () => MW.readWalls(W());
  const derived = () => MS.readDerived(W());
  const areas = () => { const l = MS.storeyLoops(W(), L1().id); return derived().spaces.map((s) => ({ name: s.name, guid: s.guid, area: MR.loopAt(l.rooms, s.seed)?.area ?? 0 })).sort((a, b) => a.name.localeCompare(b.name)); };
  const run = (op) => ed.modelChange(op, { label: 'test' });
  const fails = (fn) => { try { fn(); return null; } catch (e) { return e; } };
  const T = 'generic-100', floor = { kind: 'wood' };
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

  console.log('== the pure plan');
  let p = RD.planRoom(rect(0, 0, 4000, 3000), { mode: 'inside', t: 100 });
  ok(p.segs.length === 4 && near(p.centres[0][0], -50) && near(p.centres[2][0], 4050) && near(p.centres[2][1], 3050), 'inside faces 4000 x 3000: centre lines half a thickness out', p.centres);
  p = RD.planRoom(rect(0, 0, 4000, 3000), { mode: 'center', t: 100 });
  ok(near(p.centres[0][0], 0) && near(p.centres[2][0], 4000), 'centres: the outline is the centre lines');
  const side = { guid: 'w', a: [4050, -50], b: [4050, 3050], t: 100 };
  p = RD.planRoom(rect(4100, 0, 7100, 3000), { mode: 'inside', t: 100, walls: [side] });
  ok(p.segs.length === 3 && p.reused.join() === 'w', 'a whole collinear wall: three walls to draw', p);
  p = RD.planRoom(rect(4100, 0, 7100, 3000), { mode: 'inside', t: 100, walls: [{ ...side, b: [4050, 1500] }] });
  ok(p.segs.length === 4 && p.segs.some((s) => near(s.a[0], 4050) && near(s.b[0], 4050) && near(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), 1550)), 'a part of a wall: only the missing 1550 is drawn on that side', p.segs);
  p = RD.planRoom(rect(6000, 0, 9000, 3000), { mode: 'inside', t: 100, walls: [side] });
  ok(p.segs.length === 4 && !p.reused.length, 'a wall elsewhere: none reused');
  p = RD.planRoom(rect(4060, 30, 7060, 3030), { mode: 'inside', t: 100, walls: [side] });
  ok(p.reused.join() === 'w' && near(p.centres[0][0], 4050), 'a side drawn a little off moves onto the wall', p.centres);
  ok(fails(() => RD.planRoom(rect(0, 0, 50, 3000), { mode: 'center', t: 100 }))?.key === 'roomdraw.err.small', 'a room thinner than its walls is refused');
  ok(near(RD.offsetSides(rect(0, 0, 4000, 3000), [-10, 0, 0, 0])[0][1], 10) && near(RD.offsetSides(rect(0, 0, 4000, 3000), [-10, 0, 0, 0])[0][0], 0), 'one side moved in: its ends slide on the neighbours');

  console.log('== draw a room: walls, floor, room in one step');
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T, floor, height: 2700 }));
  let A = areas();
  ok(walls().length === 4 && derived().floors.length === 1 && A.length === 1 && A[0].name === 'Room 1' && near(A[0].area, 12e6, 10), 'four walls, a floor, Room 1 of 12 m² clear', { w: walls().length, f: derived().floors.length, A });
  ed.undo();
  ok(walls().length === 0 && derived().spaces.length === 0 && derived().floors.length === 0, 'one Undo removes all of it');
  ed.redo();
  ok(walls().length === 4 && derived().floors.length === 1, 'Redo brings it back');

  console.log('== a second room against the first');
  run(SO.placeTags([{ target: areas()[0].guid }]));
  const r = run(RD.drawRoom({ storey: L1().guid, points: rect(4100, 0, 7100, 3000), mode: 'inside', typeKey: T, floor, height: 2700 }));
  A = areas();
  ok(walls().length === 7 && r.counts?.walls !== 0, 'three new walls only', walls().length);
  ok(A.length === 2 && near(A[0].area, 12e6, 10) && near(A[1].area, 9e6, 10), 'both rooms measure: 12 m² and 9 m²', A);
  ok(derived().floors.length === 2 && RB.readTags(W()).length === 2, 'a floor each, and the new room tagged because the level has room tags', { f: derived().floors.length, t: RB.readTags(W()).length });
  ok(fails(() => run(RD.drawRoom({ storey: L1().guid, points: rect(4100, 0, 7100, 3000), mode: 'inside', typeKey: T, floor })))?.key === 'roomdraw.err.have', 'the same room again is refused');

  console.log('== join the two rooms');
  const shared = walls().find((x) => near(x.a[0], 4050) && near(x.b[0], 4050));
  const loops = MS.storeyLoops(W(), L1().id);
  const [s1, s2] = areas();
  const loopOf = (g) => MR.loopAt(loops.rooms, derived().spaces.find((s) => s.guid === g).seed);
  const plan = RD.joinPlan(loopOf(s1.guid), loopOf(s2.guid), walls());
  ok(plan.length === 1 && plan[0].guid === shared.guid && plan[0].whole, 'the plan takes out the whole shared wall', plan);
  run(OPS.placeOpening({ wall: shared.guid, typeKey: 'door-single', offset: 1000 }));
  ok(RD.openingsIn(plan, MO.readOpenings(W())).length === 1, 'its door is listed');
  run(RD.joinRooms({ storey: L1().guid, a: s1.guid, b: s2.guid }));
  A = areas();
  // 12 + 9 m² plus the wall strip 100 x 3000 = 21.3 m²
  ok(walls().length === 6 && !MO.readOpenings(W()).length && A.length === 1 && A[0].name === 'Room 1' && near(A[0].area, 21.3e6, 100), 'one room of 21.3 m², the wall and its door gone', { w: walls().length, A });
  ok(derived().floors.length === 1, 'one floor', derived().floors.length);
  ed.undo();
  ok(walls().length === 7 && areas().length === 2 && MO.readOpenings(W()).length === 1 && derived().floors.length === 2, 'one Undo puts the two rooms back');

  console.log('== join where the second room is shorter than the shared side');
  ed = await fresh();
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T, floor, height: 2700 }));
  run(RD.drawRoom({ storey: L1().guid, points: rect(4100, 0, 6100, 2000), mode: 'inside', typeKey: T, floor, height: 2700 }));
  A = areas();
  ok(walls().length === 7 && near(A[0].area, 12e6, 10) && near(A[1].area, 4e6, 10), 'three walls more; 12 and 4 m²', { w: walls().length, A });
  run(RD.joinRooms({ storey: L1().guid, a: A[0].guid, b: A[1].guid }));
  A = areas();
  // 12 + 4 + 0.1 x 2.0 = 16.2 m²
  ok(A.length === 1 && near(A[0].area, 16.2e6, 2e4), 'one room of about 16.2 m²', A);

  console.log('== a new outline across a room splits it');
  ed = await fresh();
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T, floor, height: 2700 }));
  run(RD.drawRoom({ storey: L1().guid, points: rect(2000, 1000, 6000, 2000), mode: 'center', typeKey: T, floor, height: 2700 }));
  ok(areas().length >= 3 && areas().every((x) => x.area > 0), 'the rooms are found again', areas());

  console.log('== finish walls');
  ed = await fresh();
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T, floor, height: 2700 }));
  const bottom = walls().find((x) => near(x.a[1], -50) && near(x.b[1], -50));
  run(OPS.placeOpening({ wall: bottom.guid, typeKey: 'door-single', offset: 1000 }));
  const door = MO.readOpenings(W())[0], room = areas()[0];
  const thin = 'generic-100@25';
  const fp = FW.finishPlan(MS.storeyLoops(W(), L1().id).rooms[0].poly, walls(), 25);
  ok(fp.length === 4 && fp.every((f) => near(Math.abs(f.a[0] - f.b[0]) || Math.abs(f.a[1] - f.b[1]), Math.abs(f.a[0] - f.b[0]) > 1 ? 3975 : 2975)), 'offsets 12.5 into the room, corners meet (3975 and 2975 centre lines)', fp.map((f) => [f.a, f.b]));
  const res = run(FW.addFinishWalls({ storey: L1().guid, room: room.guid, typeKey: thin }));
  let fin = FW.finishWallsOf(W(), room.guid);
  let wo = WS.readWallOpenings(W());
  ok(res.ids.length === 4 && fin.length === 4 && walls().length === 8, 'four linings carrying their room', fin.length);
  ok(fin.every((f) => near(f.t, 25)), 'of the 25 mm type');
  const lo = fin.find((f) => f.host === bottom.guid);
  ok(wo.length === 1 && wo[0].wallGuid === lo?.guid && near(wo[0].width, door.width) && near(wo[0].height, door.height), 'the door is cut through its lining', wo);
  // the same place in the plan: the hole's start along the lining = the door's start along its wall, shifted by the two starts
  const ux = (x) => [(x.b[0] - x.a[0]) / Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]), 0];
  const bw = walls().find((x) => x.guid === bottom.guid), doorX = bw.a[0] + ux(bw)[0] * door.offset, holeX = lo.a[0] + ux(lo)[0] * wo[0].offset;
  ok(near(Math.min(doorX, doorX + ux(bw)[0] * door.width), Math.min(holeX, holeX + ux(lo)[0] * wo[0].width)), 'at the same place', { doorX, holeX });
  A = areas();
  ok(A.length === 1 && near(A[0].area, 3950 * 2950, 100), 'the room is 25 mm smaller each side', A);
  ok(fails(() => run(FW.addFinishWalls({ storey: L1().guid, room: room.guid, typeKey: thin })))?.key === 'roomdraw.err.lined', 'a lined room is not lined twice');

  console.log('== flip one side');
  run(FW.flipFinishWall(lo.guid));
  fin = FW.finishWallsOf(W(), room.guid);
  let f1 = fin.find((f) => f.guid === lo.guid);
  // host centre line at y = -50, 100 thick; the lining was centred at 12.5 and is now at -112.5
  ok(near(f1.a[1], -112.5) && near(f1.b[1], -112.5) && f1.face === 'other', 'it stands on the other face', f1);
  const sides = fin.filter((f) => near(f.a[0], f.b[0]));
  ok(sides.every((f) => near(Math.min(f.a[1], f.b[1]), 0)), 'the linings beside it run on to the wall face', sides.map((f) => [f.a, f.b]));
  ok(WS.readWallOpenings(W()).length === 1 && WS.readWallOpenings(W())[0].wallGuid === lo.guid, 'its opening goes with it');
  run(FW.flipFinishWall(lo.guid));
  f1 = FW.finishWallsOf(W(), room.guid).find((f) => f.guid === lo.guid);
  ok(near(f1.a[1], 12.5) && f1.face === 'room' && FW.finishWallsOf(W(), room.guid).filter((f) => near(f.a[0], f.b[0])).every((f) => near(Math.min(f.a[1], f.b[1]), 12.5)), 'and back again', f1);
  ed.undo(); ed.undo(); ed.undo();
  ok(walls().length === 4 && WS.readWallOpenings(W()).length === 0 && MO.readOpenings(W()).length === 1, 'one Undo removes the linings and their opening', { w: walls().length });

  console.log('== picked sides only, typed height');
  const two = run(FW.addFinishWalls({ storey: L1().guid, room: room.guid, typeKey: thin, sides: [1], height: 1200 }));
  fin = FW.finishWallsOf(W(), room.guid);
  ok(two.ids.length === 1 && fin.length === 1 && near(walls().find((x) => x.guid === fin[0].guid).height, 1200), 'one side, 1200 high');

  console.log('== redo makes the same elements');
  ed.undo(); ed.redo();
  ok(FW.finishWallsOf(W(), room.guid).length === 1 && FW.finishWallsOf(W(), room.guid)[0].guid === fin[0].guid, 'same GlobalId after Redo');

  console.log('== MW.686: a room holds its floor and ceiling');
  const RL = await imp('room-link.js');
  ed = await fresh();
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T, floor, ceiling: { height: 2400, thickness: 12.7 } }));
  const room1 = () => derived().spaces[0], fl = () => derived().floors[0], ce = () => derived().ceilings[0];
  const sizeOf = (x) => { const s = MW.storedShape(W(), x.id).points; const xs = s.map((q) => q[0]), ys = s.map((q) => q[1]); return [Math.round(Math.max(...xs) - Math.min(...xs)), Math.round(Math.max(...ys) - Math.min(...ys))].join('x'); };
  const has = () => RL.surfacesOf(derived(), MS.storeyLoops(W(), L1().id), room1());
  ok(derived().ceilings.length === 1 && room1().floorLink === fl().guid && room1().ceilingLink === ce().guid, 'drawn with a ceiling: the room holds both', room1());
  const topWall = () => walls().find((x) => near(x.a[1], 3050) && near(x.b[1], 3050));
  const move = (x, dy) => run(OPS.changeWall(x.guid, { a: [x.a[0], x.a[1] + dy], b: [x.b[0], x.b[1] + dy] }));
  move(topWall(), 1000);
  ok(near(areas()[0].area, 16e6, 10) && sizeOf(fl()) === '4000x4000' && sizeOf(ce()) === '4000x4000', 'one wall out 1 m: floor and ceiling follow, 16 m²', [areas()[0].area, sizeOf(fl()), sizeOf(ce())]);
  ed.undo();
  ok(near(areas()[0].area, 12e6, 10) && sizeOf(fl()) === '4000x3000' && sizeOf(ce()) === '4000x3000', 'one Undo puts all back', [sizeOf(fl()), sizeOf(ce())]);
  ed.redo();
  run(RL.keepLinked({ guid: room1().guid, kind: 'ceiling', on: false }));
  ok(!room1().ceilingLink && has().ceiling.state === 'held' && has().floor.state === 'linked', 'the ceiling is let go', has().ceiling.state);
  move(walls().find((x) => near(x.a[1], 4050) && near(x.b[1], 4050)), -1000);
  ok(sizeOf(fl()) === '4000x3000' && sizeOf(ce()) === '4000x4000' && !room1().ceilingLink, 'wall back: the ceiling stays, the floor follows', [sizeOf(fl()), sizeOf(ce())]);
  run(OPS.changeDerived([ce().guid], { thickness: 20 }));
  ok(sizeOf(ce()) === '4000x4000', 'a changed thickness keeps the held outline', sizeOf(ce()));
  ed = await open(new TextEncoder().encode(new TextDecoder().decode(ed.api.SaveModel(ed.mid))));
  ok(room1().floorLink === fl().guid && !room1().ceilingLink && has().ceiling.state === 'held' && sizeOf(ce()) === '4000x4000', 'saved and opened again: the links hold', room1());
  run(RL.keepLinked({ guid: room1().guid, kind: 'ceiling', on: true }));
  ok(room1().ceilingLink === ce().guid && sizeOf(ce()) === '4000x3000', 'linked again: it takes the room outline', sizeOf(ce()));
  run(OPS.removeElements({ derived: [ce().guid, fl().guid] }));
  ok(has().floor.state === 'none' && has().ceiling.state === 'none', 'both deleted');
  run(RL.makeSurfaces({ guid: room1().guid, floor, ceiling: { height: 2400, thickness: 12.7 } }));
  ok(room1().floorLink === fl()?.guid && room1().ceilingLink === ce()?.guid, 'Make floor and ceiling links both', room1());
  ed.undo();
  ok(!derived().floors.length && !derived().ceilings.length, 'one Undo');
  ed.redo();
  ok(fails(() => run(RL.makeSurfaces({ guid: room1().guid, floor, ceiling: { height: 2400, thickness: 12.7 } })))?.key === 'roomdraw.err.linked', 'nothing to make is refused');
  // redrawn away from the room's own point in one step: the top wall comes in past the middle
  move(topWall(), -2000);
  ok(derived().spaces.length === 1 && room1().floorLink === fl().guid && sizeOf(fl()) === '4000x1000' && sizeOf(ce()) === '4000x1000', 'a wall past the middle: the floor and ceiling still go with the room', [sizeOf(fl()), sizeOf(ce()), room1()]);
  // a building floor over two rooms is named and left alone
  ed = await fresh();
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T }));
  run(RD.drawRoom({ storey: L1().guid, points: rect(4100, 0, 7100, 3000), mode: 'inside', typeKey: T }));
  run(OPS.placeFloor({ storey: L1().guid, seed: derived().spaces[0].seed, mode: 'building', kind: 'wood' }));
  ok(has().floor.state === 'shared', 'a floor under two rooms is named as shared', has().floor.state);

  // a level copied keeps what was let go
  ed = await fresh();
  run(RD.drawRoom({ storey: L1().guid, points: rect(0, 0, 4000, 3000), mode: 'inside', typeKey: T, floor, ceiling: { height: 2400, thickness: 12.7 } }));
  run(RL.keepLinked({ guid: derived().spaces[0].guid, kind: 'ceiling', on: false }));
  run(RL.keepLinked({ guid: derived().spaces[0].guid, kind: 'floor', on: false }));
  run(OPS.copyLevel({ from: L1().guid, to: null, newLevel: { name: 'Level 2', elevation: 3000, height: 3000 } }));
  ok(derived().ceilings.filter((c) => c.held).length === 2 && derived().floors.filter((f) => f.held).length === 2, 'Copy level: the copies are held too', derived().ceilings);

  console.log(`\nroom draw: ${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
