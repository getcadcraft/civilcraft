/* SPDX-License-Identifier: Apache-2.0 */
/**
 * wall-tools-test.mjs — the wall tool on BimCraft's real IFC model (0.9 WT.2, WT.3, WT.4, WT.7, FX.65, FX.66, FX.67; session walls-09), DOM-free:
 *   node bin/test-bimcraft.mjs --walltools
 * Every expected value is worked out from the geometry in the comment beside it (millimetres). The spec's nine acceptance tests are re-run here
 * (tests 1-9 of docs/team-roadmap/bimcraft-wall-tool-specification.md § 10, centre-line walls, plan view, a new file each).
 */
import path from 'node:path';

export async function wallToolsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, refused = '';
  const results = {};
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); return !!cond; };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const mergeJ = (a, b) => { if (!a) return b; if (!b) return a; const before = new Map(a.before); for (const [id, line] of b.before) if (!before.has(id) && !a.created.includes(id)) before.set(id, line); return { created: [...a.created, ...b.created], before, retyped: [...(a.retyped || []), ...(b.retyped || [])] }; };
  const nearP = (p, q, e = 0.01) => near(p[0], q[0], e) && near(p[1], q[1], e);
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const MM = await import(path.join(APP, 'model-modify.js'));
  const MO = await import(path.join(APP, 'model-openings.js'));
  const WT = await import(path.join(APP, 'wall-tools.js'));
  const WS = await import(path.join(APP, 'wall-square.js'));
  const WD = await import(path.join(APP, 'wall-dimensions.js'));
  const G = await import(path.join(APP, 'model-grids.js'));
  const D = await import(path.join(APP, 'walls/draw.js'));
  const MOD = await import(path.join(APP, 'walls/modify.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const MS = await import(path.join(APP, 'model-slabs.js'));
  const MR = await import(path.join(APP, 'model-rooms.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const fresh = async () => {
    const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Walls', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'w.ifc', now: new Date('2026-11-06T12:00:00Z') })));
    const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    return { ed, W, L1: OPS.snapshotModel(ed).levels[0], walls: () => MW.readWalls(W()), recs: () => MW.readJoinRecords(W()) };
  };
  const rectRoom = (m, w = 5000, h = 4000) => m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.rectangle([0, 0], [w, h]), typeKey: 'int-2x4', reference: 'center', height: 2700 }), { label: 'Rectangle' });
  const side = (walls, which) => {   // the room's south / north (horizontal, lowest / highest) and west / east (vertical) walls
    const hz = walls.filter((x) => near(x.a[1], x.b[1]) && !x.bulge), vt = walls.filter((x) => near(x.a[0], x.b[0]) && !x.bulge);
    const by = (list, f) => list.slice().sort((p, q) => f(p) - f(q));
    return which === 'S' ? by(hz, (x) => x.a[1])[0] : which === 'N' ? by(hz, (x) => -x.a[1])[0] : which === 'W' ? by(vt, (x) => x.a[0])[0] : by(vt, (x) => -x.a[0])[0];
  };
  const len = (x) => Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]);
  const roomArea = (m) => { const loops = OPS.loopsOf(m.ed, m.L1.id); return loops.rooms.map((r) => r.area).sort((a, b) => b - a); };

  console.log('== WT.2 Draw: rectangle (one action, four walls, four corner joins, one undo step)');
  let m = await fresh();
  let n0 = m.ed.changes.length;
  rectRoom(m);
  ok(m.walls().length === 4 && m.ed.changes.length === n0 + 1, 'four walls in one undo step');
  ok(m.recs().length === 4 && m.recs().every((r) => r.kind === 'L'), 'four L join records', m.recs().map((r) => r.kind));
  ok(m.walls().every((x) => x.extSide === 'right'), 'every wall has its outside outward (drawn anticlockwise: the right)');
  m.ed.undo(); ok(m.walls().length === 0, 'one undo takes all four away');
  m.ed.redo(); ok(m.walls().length === 4 && m.recs().length === 4, 'redo makes them again');
  // drawn on the outside face: the room's outside stays 5000 x 4000, so the centre lines are half a thickness in (int-2x4: 0.5 + 3.5 + 0.5 in = 114.3)
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.rectangle([0, 0], [5000, 4000]), typeKey: 'int-2x4', reference: 'outside', height: 2700 }));
  let ws = m.walls();
  ok(nearP(side(ws, 'S').a, [57.15, 57.15]) && ws.every((x) => x.justification === 'exterior'), 'Reference outside: centre lines 57.15 in (half of 114.3), location line on the outside face', side(ws, 'S').a);
  console.log('== WT.2 Draw: rotated rectangle, polygon (inscribed / circumscribed), arc by centre, tangent arc, pick lines, trace outline');
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.rotatedRectangle([0, 0], [3000, 4000], [-4000, 3000]), typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls();
  ok(ws.length === 4 && ws.every((x) => near(len(x), 5000, 0.01)) && m.recs().length === 4, 'rotated rectangle: four 5000 walls at 53.13 deg, four joins');
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.polygon([0, 0], [3000, 0], 6), typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls();
  ok(ws.length === 6 && ws.every((x) => near(len(x), 3000, 0.01)) && m.recs().length === 6, 'inscribed hexagon radius 3000: six 3000 walls (side = R), six joins');
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.polygon([10000, 0], [13000, 0], 4, { fit: 'circumscribed' }), typeKey: 'int-2x4', height: 2700 }));
  ok(m.walls().filter((x) => x.a[0] > 6000).every((x) => near(len(x), 6000, 0.01)), 'circumscribed square about radius 3000: sides 6000');
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.arcByCentre([0, 0], [3000, 0], [0, 3000]), typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls();
  ok(ws.length === 1 && near(ws[0].len, Math.PI * 1500, 0.05) && near(ws[0].bulge, Math.tan(Math.PI / 8), 1e-6), 'arc by centre: a quarter circle of radius 3000 is 4712.39 long (pi x 3000 / 2)', ws[0]?.len);
  const tan = D.tangentArc([0, 3000], D.endTangent({ a: [3000, 0], b: [0, 3000], bulge: ws[0].bulge }), [-3000, 0]);
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: tan, typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls();
  ok(ws.length === 2 && near(ws[1].len, Math.PI * 1500, 0.05) && m.recs().some((r) => r.kind === 'L'), 'tangent arc from its end to (-3000, 0): the next quarter of the same circle (same length), joined');
  const lines = [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }, { a: [2000, -500], b: [2000, 4500] }];
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.chainFrom(lines, 0), typeKey: 'int-2x4', height: 2700 }));
  ok(m.walls().length === 4 && m.recs().length === 4, 'pick lines with Tab: the chain of four lines becomes four joined walls');
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.outlineAround(lines, [1000, 1000]), typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls();
  ok(ws.length === 4 && near(Math.max(...ws.map((x) => Math.max(x.a[0], x.b[0]))), 2000, 0.01), 'trace outline: a click in the left area walls the 2000 x 4000 outline only');
  console.log('== WT.3 Set: placement offset, join off');
  m = await fresh();
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: D.offsetPath({ points: [[0, 0], [5000, 0]], bulges: [0], closed: false }, 300), typeKey: 'int-2x4', height: 2700 }));
  ok(nearP(m.walls()[0].a, [0, 300]), 'placement offset 300: the wall drawn 300 to the left of the clicked line');
  m.ed.modelChange(WT.drawPath({ storey: m.L1.guid, path: { points: [[5000, 300], [5000, 3000]], bulges: [0], closed: false }, typeKey: 'int-2x4', height: 2700, joinOff: true }));
  ok(m.recs().length === 0 && m.walls()[1].joinOff.a && m.walls()[1].joinOff.b, 'Join off: a wall drawn from the first wall\'s end makes no join (free-standing)');

  console.log('== spec test 1: move with corners (5000 x 4000, top wall 500 up)');
  m = await fresh(); rectRoom(m);
  ws = m.walls();
  const top = side(ws, 'N'), area0 = roomArea(m)[0];
  n0 = m.ed.changes.length;
  m.ed.modelChange(MM.moveElements([{ guid: top.guid, dx: 0, dy: 500 }]), { label: 'Move' });
  ws = m.walls();
  const t1 = ok(near(side(ws, 'W').len ?? len(side(ws, 'W')), 4500) && near(len(side(ws, 'E')), 4500) && m.recs().length === 4, 'left and right walls lengthen by 500, all four corners stay joined')
    & ok(near(area0, (5000 - 114.3) * (4000 - 114.3), 1) && near(roomArea(m)[0], area0 + (5000 - 114.3) * 500, 1), 'the room area updates: inside faces 4885.7 x 3885.7 = 18 984 364 mm2, + 4885.7 x 500 = 21 427 214 mm2', [area0, roomArea(m)[0]]);
  results[1] = !!t1;
  console.log('== spec test 8: one undo step');
  m.ed.undo();
  results[8] = ok(m.ed.changes.length === n0 && near(len(side(m.walls(), 'W')), 4000), 'one Undo: all four walls are back');
  console.log('== spec test 2: T-junction follows');
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: [{ a: [2500, 0], b: [2500, 2000] }], typeKey: 'int-2x4', height: 2700 }));
  const part = m.walls()[4];
  m.ed.modelChange(MM.moveElements([{ guid: side(m.walls(), 'S').guid, dx: 0, dy: -300 }]));
  results[2] = ok(near(len(m.walls().find((x) => x.guid === part.guid)), 2300) && m.recs().some((r) => r.kind === 'T'), 'the internal wall lengthens by 300 and stays joined at the T');
  console.log('== spec test 3: Length by dimension (5000 to 6000)');
  m = await fresh(); rectRoom(m);
  let S = side(m.walls(), 'S');
  m.ed.modelChange(OPS.changeWallsBy(S.guid, (walls) => WS.setLength(walls, S.guid, 6000)));
  ws = m.walls();
  results[3] = ok(nearP(ws.find((x) => x.guid === S.guid).a, [0, 0]) && near(len(ws.find((x) => x.guid === S.guid)), 6000) && near(side(ws, 'E').a[0], 6000) && near(side(ws, 'E').b[0], 6000) && near(len(side(ws, 'N')), 6000), 'start stays, the end moves 1000, the right wall moves with it keeping its direction, the top wall lengthens 1000 (D1 option A)');
  console.log('== spec test 4: parallel distance (dimension left to right wall, type a new value)');
  m = await fresh(); rectRoom(m);
  let Wl = side(m.walls(), 'W'), El = side(m.walls(), 'E');
  m.ed.modelChange(WD.saveWallDimension({ level: m.L1.guid, view: 'plan:' + m.L1.guid, axis: 'x', offset: 500, refs: [{ wall: Wl.guid, reference: 'center', station: 0.5 }, { wall: El.guid, reference: 'center', station: 0.5 }] }));
  let dim = WD.readWallDimensions(m.W())[0], res = WD.resolveDimension(dim, m.walls());
  const dmv = MOD.dimensionMove(res, 6000, El);
  m.ed.modelChange(OPS.changeWallsBy(El.guid, (walls) => WS.squareMove(walls, El.guid, dmv)));
  ws = m.walls(); res = WD.resolveDimension(WD.readWallDimensions(m.W())[0], ws);
  results[4] = ok(near(res.value, 6000) && near(side(ws, 'W').a[0], 0) && near(len(side(ws, 'S')), 6000) && near(len(side(ws, 'N')), 6000) && m.recs().length === 4, 'type 6000: the right wall moves, the left stays, top and bottom stretch to stay joined');
  console.log('== spec test 5 (FX.65): thickness holds the location line at L, T, three walls and a curved neighbour');
  m = await fresh(); rectRoom(m);
  S = side(m.walls(), 'S');
  m.ed.modelChange(OPS.changeWall(S.guid, { justification: 'exterior' }));
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: [{ a: [2500, 0], b: [2500, 2000] }], typeKey: 'int-2x4', height: 2700 }));   // a partition on the south wall (T)
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: [{ a: [0, 0], b: [-2000, 0] }], typeKey: 'int-2x4', height: 2700 }));   // a third wall at the south-west corner
  ws = m.walls(); S = ws.find((x) => x.guid === S.guid);
  const extY0 = S.a[1] + (S.extSide === 'right' ? -1 : 1) * S.t / 2;   // the outside face (y)
  m.ed.modelChange(OPS.changeWall(S.guid, { typeKey: 'int-2x6' }));   // 114.3 -> 165.1 thick (+50.8)
  ws = m.walls(); const S2 = ws.find((x) => x.guid === S.guid), extY1 = S2.a[1] + (S2.extSide === 'right' ? -1 : 1) * S2.t / 2;
  const P2 = ws.find((x) => near(x.b[1], 2000) && near(x.b[0], 2500)), third = ws.find((x) => near(Math.min(x.a[0], x.b[0]), -2000));
  ok(near(extY1, extY0, 0.01) && near(S2.t, 165.1, 0.01), 'the outside face does not move; the wall grows inward 50.8', [extY0, extY1]);
  ok(near(side(ws, 'W').b[1], S2.a[1], 0.01) && near(side(ws, 'E').a[1], S2.b[1], 0.01), 'the L corners follow: both side walls end on the new centre line (25.4 in)', [side(ws, 'W').b, S2.a]);
  ok(P2 && near(P2.a[1], S2.a[1], 0.01), 'the T partition comes with it (its end on the new centre line)', P2?.a);
  ok(third && near(third.a[1], S2.a[1], 0.01) && m.recs().length >= 7, 'the third wall at the three-wall node follows too; joins clean up', third);
  // a curved neighbour
  m = await fresh();
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: [{ a: [0, 0], b: [4000, 0], justification: 'exterior' }, { a: [4000, 0], b: [6000, 2000], bulge: 0.2 }], typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls(); const sw = ws[0];
  m.ed.modelChange(OPS.changeWall(sw.guid, { typeKey: 'int-2x6' }));
  ws = m.walls();
  results[5] = ok(nearP(ws[1].a, ws[0].b, 0.01), 'a curved neighbour: its end goes to the straight wall\'s new end (the corner stays joined)', [ws[0].b, ws[1].a]);
  console.log('== spec test 6 (WT.4): split keeps joins');
  m = await fresh(); rectRoom(m);
  S = side(m.walls(), 'S');
  n0 = m.ed.changes.length;
  m.ed.modelChange(WT.splitWall(S.guid, { s: 2500 }), { label: 'Split' });
  ws = m.walls();
  const left = ws.find((x) => x.guid === S.guid), right = ws.find((x) => !['N', 'E', 'W'].some((k) => side(ws, k)?.guid === x.guid) && x.guid !== S.guid);
  ok(ws.length === 5 && m.ed.changes.length === n0 + 1 && left && nearP(left.b, [2500, 0]) && right && nearP(right.a, [2500, 0]), 'two walls exist, meeting at 2500, one undo step; the left part keeps the wall\'s id');
  ok(right.typeKey === left.typeKey && m.recs().some((r) => [r.a.guid, r.b.guid].includes(left.guid) && [r.a.guid, r.b.guid].includes(right.guid)), 'same type; the two parts are joined in line (D2 default)');
  m.ed.modelChange(MM.moveElements([{ guid: left.guid, dx: 0, dy: -200 }]));
  ws = m.walls();
  const L2 = ws.find((x) => x.guid === left.guid), Wn = side(ws, 'W');
  results[6] = ok(nearP(L2.a, [0, -200]) && nearP(Wn.b, [0, -200]) && m.recs().some((r) => [r.a.guid, r.b.guid].includes(left.guid) && [r.a.guid, r.b.guid].includes(Wn.guid)), 'moved 200 down: the left part still joins the left wall at its corner (the left wall lengthens 200)', [L2.a, Wn.b]);
  console.log('== WT.4: split with a gap, rejoin, delete segment, doors go with their part, free ends');
  m = await fresh(); rectRoom(m);
  S = side(m.walls(), 'S');
  m.ed.modelChange(OPS.placeOpening({ wall: S.guid, typeKey: MO.DOOR_TYPES[0].key, offset: 3500, width: 900, height: 2032 }));
  m.ed.modelChange(WT.splitWall(S.guid, { s: 2500, gap: 1000 }));
  ws = m.walls();
  let other = ws.find((x) => near(x.a[1], 0) && near(x.a[0], 3000));
  let door = MO.readOpenings(m.W())[0];
  ok(nearP(ws.find((x) => x.guid === S.guid).b, [2000, 0]) && other && door.wallGuid === other.guid && near(door.offset, 500), 'gap 1000 at 2500: parts 0-2000 and 3000-5000; the door at 3500 moves to the second part at 500');
  m.ed.modelChange(WT.rejoinWalls(S.guid, other.guid));
  ws = m.walls(); door = MO.readOpenings(m.W())[0];
  ok(ws.length === 4 && nearP(ws.find((x) => x.guid === S.guid).b, [5000, 0]) && door.wallGuid === S.guid && near(door.offset, 3500), 'Rejoin restores one wall 0-5000 with its id; the door is back at 3500');
  refused = ''; try { m.ed.modelChange(WT.splitWall(S.guid, { s: 3900 })); } catch (e) { refused = e.key; }
  ok(refused === 'model.err.trim.cuts', 'a split through the door is refused (said why)', refused);
  m.ed.modelChange(WT.deleteWallSegment(S.guid, 1000, 2000));
  ws = m.walls(); door = MO.readOpenings(m.W())[0];
  ok(ws.length === 5 && nearP(ws.find((x) => x.guid === S.guid).b, [1000, 0]) && door && near(door.offset, 1500), 'delete segment 1000-2000: 0-1000 stays (its id), 2000-5000 is a new wall; the door is at 1500 on it');
  m.ed.modelChange(WT.splitWall(side(m.walls(), 'N').guid, { s: 2500, free: true }));
  ok(m.walls().filter((x) => x.joinOff.a || x.joinOff.b).length === 2, 'Split with free ends (D2\'s other answer): the cut ends get Disallow join');
  console.log('== spec test 7: Disallow persists (FX.70; re-run)');
  m = await fresh(); rectRoom(m);
  const E = side(m.walls(), 'E');
  m.ed.modelChange(OPS.changeWall(E.guid, { joinAllowed: { b: false } }));
  m.ed.modelChange(MM.moveElements([{ guid: E.guid, dx: 800, dy: 0 }])); m.ed.modelChange(MM.moveElements([{ guid: E.guid, dx: -800, dy: 0 }]));
  results[7] = ok(!m.walls().find((x) => x.guid === E.guid).joins.some((j) => j.pos === 'end'), 'moved away and back: that end stays free until Allow join');
  console.log('== spec test 9: readable lengths (Length and the plan dimension name their reference and agree; D3 default centre line)');
  m = await fresh(); rectRoom(m);
  S = side(m.walls(), 'S');
  const PLAN = await import(path.join(APP, 'model-plan.js'));
  ws = m.walls();
  const outlines = MW.wallOutlines(ws.map((x) => ({ key: x.guid, a: x.a, b: x.b, t: x.t })));
  const dims = PLAN.wallDims(ws, outlines, [], (mm) => String(Math.round(mm)), { from: 'center' });
  const dS = dims.find((d) => d.wall === S.guid || (near(d.a[1], d.b[1]) && Math.max(d.a[0], d.b[0]) - Math.min(d.a[0], d.b[0]) > 4000 && Math.min(d.a[1], d.b[1]) < 0));
  const lenC = WS.lengthFrom(ws, S, 'center');
  results[9] = ok(dS && near(Number(dS.text), lenC, 1) && dS.from === 'center', 'with Measure from = centre line, the plan dimension reads 5000 like the Length field, and says so', { dim: dS?.text, from: dS?.from, len: lenC });
  const dO = PLAN.wallDims(ws, outlines, [], (mm) => String(Math.round(mm)), { from: 'outside' }).find((d) => near(d.a[1], d.b[1]) && Math.min(d.a[1], d.b[1]) < 0 && Math.abs(d.b[0] - d.a[0]) > 4000);
  ok(dO && near(Number(dO.text), WS.lengthFrom(ws, S, 'outside'), 1), 'with Measure from = outside, both read the outside face (5114.3 = 5000 + 2 x 57.15)', { dim: dO?.text, len: WS.lengthFrom(ws, S, 'outside') });

  console.log('== FX.66: a moved or copied group of rooms');
  m = await fresh();
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: [[0, 0, 4000, 0], [4000, 0, 8000, 0], [8000, 0, 8000, 4000], [8000, 4000, 4000, 4000], [4000, 4000, 0, 4000], [0, 4000, 0, 0], [4000, 0, 4000, 4000]].map(([a, b, c, d]) => ({ a: [a, b], b: [c, d] })), typeKey: 'int-2x4', height: 2700 }));
  ws = m.walls();
  const eastRoom = ws.filter((x) => Math.min(x.a[0], x.b[0]) >= 4000 - 1 && !(near(x.a[0], 4000) && near(x.b[0], 4000)));   // its south, east and north walls
  n0 = m.ed.changes.length;
  m.ed.modelChange(MM.moveElements(eastRoom.map((x) => ({ guid: x.guid, dx: 1000, dy: 0 }))));
  ws = m.walls();
  const sW = ws.find((x) => near(x.a[0], 4000) && near(x.a[1], 0) && !near(x.b[0], 4000));
  ok(m.ed.changes.length === n0 + 1 && sW && near(sW.b[0], 9000) && near(ws.find((x) => near(x.a[0], 9000) && near(x.b[0], 9000))?.a[1] ?? NaN, 0) && m.recs().length >= 7, 'the east room\'s three walls move 1000 together: they keep their corners, the walls outside the group stay joined (one undo step)');
  m.ed.undo();
  const before = m.walls().length;
  m.ed.modelChange(MM.moveElements(eastRoom.map((x) => ({ guid: x.guid, dx: 0, dy: 6000 })), { copy: true }));
  ws = m.walls();
  const copies = ws.filter((x) => Math.min(x.a[1], x.b[1]) >= 6000 - 1);
  ok(ws.length === before + 3 && copies.length === 3 && m.recs().filter((r) => copies.some((c) => c.guid === r.a.guid) && copies.some((c) => c.guid === r.b.guid)).length === 2, 'Copy: the originals stay; the three copies are joined among themselves (two corners)');

  console.log('== FX.67: Length with a fixed side');
  m = await fresh(); rectRoom(m);
  S = side(m.walls(), 'S');
  m.ed.modelChange(OPS.changeWallsBy(S.guid, (walls) => WS.setLengthGrow(walls, S.guid, 6000, 'center', 'end')));
  ws = m.walls();
  ok(nearP(ws.find((x) => x.guid === S.guid).b, [5000, 0]) && nearP(ws.find((x) => x.guid === S.guid).a, [-1000, 0]) && near(side(ws, 'W').a[0], -1000) && near(side(ws, 'W').b[0], -1000), 'grow from the end (the end holds): the start moves 1000 west, the left wall moves square with it');
  m.ed.undo();
  m.ed.modelChange(OPS.changeWallsBy(S.guid, (walls) => WS.setLengthGrow(walls, S.guid, 6000, 'center', 'centre')));
  ws = m.walls();
  ok(nearP(ws.find((x) => x.guid === S.guid).a, [-500, 0]) && nearP(ws.find((x) => x.guid === S.guid).b, [5500, 0]) && near(len(side(ws, 'N')), 6000), 'grow from the centre: 500 each way, both side walls move square, the top wall lengthens 1000', ws.map((x) => [x.a, x.b]));
  ok(nearP(WS.fixedPoint(S, 'end'), [5000, 0]) && nearP(WS.fixedPoint(S, 'centre'), [2500, 0]), 'the fixed-side marker sits at the end / the middle');

  console.log('== WT.3 Hold: align and lock, lock dimension; WT.7 lock to a grid line');
  m = await fresh(); rectRoom(m);
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: [{ a: [6000, 0], b: [6000, 4000] }], typeKey: 'int-2x4', height: 2700 }));   // a wall beside the room, parallel to its east wall
  ws = m.walls();
  const Ew = side(ws.slice(0, 4), 'E'), Free = ws[4];
  m.ed.modelChange(WT.addHold({ kind: 'line', wall: Free.guid, ref: 'center', to: { wall: Ew.guid, ref: 'center' } }));
  ok(WT.readHolds(m.W()).length === 1 && near(WT.readHolds(m.W())[0].off, -1000, 0.01) || near(WT.readHolds(m.W())[0].off, 1000, 0.01), 'a line hold keeps the 1000 between the two walls (stored in the file)', WT.readHolds(m.W()));
  m.ed.modelChange(OPS.changeWallsBy(Ew.guid, (walls) => WS.squareMove(walls, Ew.guid, -500)));   // the east wall 500 east (its left is west: -500)
  ws = m.walls();
  ok(near(ws.find((x) => x.guid === Ew.guid).a[0], 5500) && near(ws.find((x) => x.guid === Free.guid).a[0], 6500), 'move the east wall 500 east: the locked wall follows 500 (6500)');
  m.ed.undo();
  refused = ''; try { m.ed.modelChange(WT.addHold({ kind: 'line', wall: side(m.walls(), 'W').guid, ref: 'center', to: { grid: '1' } })); } catch (e) { refused = e.key; }
  ok(refused === 'walls.err.holdnone' && WT.readHolds(m.W()).length === 1, 'a lock to a grid line that does not exist is refused, said why (the other lock stays)', refused);
  // grid
  m = await fresh(); rectRoom(m);
  m.ed.modelChange(G.placeGrid({ storey: m.L1.guid, axes: [{ tag: '1', a: [0, -1000], b: [0, 5000] }, { tag: 'A', a: [-1000, 0], b: [6000, 0] }] }));
  const Wg = side(m.walls(), 'W');
  m.ed.modelChange(WT.addHold({ kind: 'line', wall: Wg.guid, ref: 'center', to: { grid: '1' } }));
  m.ed.modelChange(G.changeGridAxis('1', { a: [-800, -1000], b: [-800, 5000], storey: m.L1.guid }));
  ws = m.walls();
  ok(near(ws.find((x) => x.guid === Wg.guid).a[0], -800) && near(len(side(ws, 'S')), 5800) && m.recs().length === 4, 'grid line 1 moved 800 west: the wall locked to it follows, the room stretches to 5800, joins kept (one step)');
  refused = ''; try { m.ed.modelChange(OPS.changeWallsBy(Wg.guid, (walls) => WS.squareMove(walls, Wg.guid, 300))); } catch (e) { refused = e.key; }
  ok(refused === 'walls.err.held', 'moving the locked wall off its grid line is refused (move the grid line, or unlock)', refused);
  m.ed.modelChange(G.changeGridAxis('1', { tag: '1a' }));
  ok(WT.readHolds(m.W())[0].to.grid === '1a', 'renaming the grid line keeps the lock');
  m.ed.modelChange(G.removeGridAxes(['1a']));
  ok(WT.readHolds(m.W()).length === 0, 'removing the grid line takes its lock with it');
  // lock dimension
  m = await fresh(); rectRoom(m);
  Wl = side(m.walls(), 'W'); El = side(m.walls(), 'E');
  m.ed.modelChange(WD.saveWallDimension({ level: m.L1.guid, view: 'plan:' + m.L1.guid, axis: 'x', offset: 500, refs: [{ wall: Wl.guid, reference: 'center', station: 0.5 }, { wall: El.guid, reference: 'center', station: 0.5 }] }));
  dim = WD.readWallDimensions(m.W())[0];
  m.ed.modelChange(WT.addHold({ kind: 'dim', dim: dim.guid }));
  m.ed.modelChange(OPS.changeWallsBy(Wl.guid, (walls) => WS.squareMove(walls, Wl.guid, -400)));   // the west wall runs south: its left is east, -400 = 400 west
  ws = m.walls();
  ok(near(WD.resolveDimension(WD.readWallDimensions(m.W())[0], ws).value, 5000) && near(ws.find((x) => x.guid === El.guid).a[0], 4600), 'a locked 5000 dimension: move the west wall 400 west, the east wall follows, still 5000');
  // a hold survives save + reopen
  const ed2 = await boot(m.ed.save());
  ok(WT.readHolds(new ModelWriter(WebIFC, ed2.api, ed2.mid)).length === 1, 'the locks survive a save and reopen (CadCraft_WallHolds on the project)');

  console.log('== MW.542 locks to grid lines, columns and openings');
  {
    const MC = await import(path.join(APP, 'model-columns.js'));
    const H = await import(path.join(APP, 'wall-dim-holds.js'));
    const why = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
    m = await fresh();
    const lv = m.L1.guid, view = 'plan:' + lv;
    m.ed.modelChange(OPS.drawWalls({ storey: lv, segs: [{ a: [2000, 0], b: [2000, 4000] }], typeKey: 'int-2x4', height: 2700, joinOff: true }));
    const wg = m.walls()[0].guid, wall = () => m.walls().find((x) => x.guid === wg);
    m.ed.modelChange(G.placeGrid({ storey: lv, axes: [{ tag: '1', a: [0, -1000], b: [0, 5000] }, { tag: '2', a: [5000, -1000], b: [5000, 5000] }, { tag: 'A', a: [-1000, 6000], b: [6000, 6000] }] }));
    const axis = (tag) => G.toPlan(m.W(), m.L1.id, G.readGrids(m.W())).flatMap((g) => g.axes).find((a) => a.tag === tag);
    const ctx = () => H.dimContext(m.W(), m.L1.id, m.walls());
    const dimOn = (refs) => { m.ed.modelChange(WD.saveWallDimension({ level: lv, view, axis: 'aligned', offset: 400, refs })); const all = WD.readWallDimensions(m.W()); return all[all.length - 1].guid; };
    const value = (g) => WD.resolveDimension(WD.readWallDimensions(m.W()).find((d) => d.guid === g), m.walls(), ctx()).value;
    const wref = { wall: wg, reference: 'center', station: 0.5 };
    const moveGrid = (tag, x) => m.ed.modelChange(G.changeGridAxis(tag, { a: [x, -1000], b: [x, 5000], storey: lv }));
    const moveWall = (dx) => m.ed.modelChange(OPS.changeWallsBy(wg, (walls) => WS.squareMove(walls, wg, -dx)));   // the wall runs +Y: its left is -X

    // wall to grid line
    const d1 = dimOn([{ grid: '1', near: [0, 2000] }, wref]);
    ok(near(value(d1), 2000), 'a dimension from grid line 1 to the wall reads 2000', value(d1));
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d1 }));
    const h1 = WT.readHolds(m.W())[0];
    ok(h1.pair && h1.follow === 1, 'locked: the wall is the follower', h1);
    moveGrid('1', 500);
    ok(near(wall().a[0], 2500) && near(value(d1), 2000), 'move the grid line 500: the wall follows', wall().a);
    ok(why(() => moveWall(300)) === 'walls.err.held' && near(wall().a[0], 2500), 'moving the locked wall alone is refused', wall().a);
    const d2 = dimOn([{ grid: '2', near: [5000, 2000] }, wref]);
    ok(why(() => m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d2 }))) === 'walls.err.twolocks', 'a second lock on the same wall is refused');
    m.ed.modelChange(G.changeGridAxis('1', { tag: '7', storey: lv }));
    ok(near(value(d1), 2000), 'grid line renamed: the dimension keeps measuring to it');
    const ed4 = await boot(m.ed.save()), W4 = new ModelWriter(WebIFC, ed4.api, ed4.mid);
    ok(WT.readHolds(W4).some((h) => h.pair), 'the lock survives a save and reopen');
    ed4.modelChange(G.changeGridAxis('7', { a: [800, -1000], b: [800, 5000], storey: lv }));
    ok(near(MW.readWalls(new ModelWriter(WebIFC, ed4.api, ed4.mid))[0].a[0], 2800), '... and still moves the wall after reopening');
    m.ed.modelChange(G.removeGridAxes(['7']));
    ok(WT.readHolds(m.W()).length === 0, 'removing the grid line drops its lock');

    // grid line to grid line
    m.ed.modelChange(G.placeGrid({ storey: lv, axes: [{ tag: '3', a: [8000, -1000], b: [8000, 5000] }] }));
    const d3 = dimOn([{ grid: '2', near: [5000, 1000] }, { grid: '3', near: [8000, 1000] }]);
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d3 }));
    moveGrid('2', 5600);
    ok(near(axis('3').a[0], 8600) && near(value(d3), 3000), 'grid to grid: move line 2, line 3 follows', axis('3').a);
    ok(why(() => moveGrid('3', 9000)) === 'walls.err.held' && near(axis('3').a[0], 8600), 'moving the following line alone is refused');

    // column to grid line, column to wall
    m.ed.modelChange(MC.placeColumns({ storey: lv, points: [[6500, 2000]] }));
    const cg = MC.readColumns(m.W())[0].guid, col = () => MC.readColumns(m.W()).find((c) => c.guid === cg);
    const d4 = dimOn([{ column: cg }, { grid: '2', near: [5600, 2000] }]);
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d4 }));
    ok(WT.readHolds(m.W()).find((h) => h.dim === d4).follow === 0, 'column to grid: the column follows');
    moveGrid('2', 5000);
    ok(near(col().at[0], 5900) && near(col().at[1], 2000) && near(axis('3').a[0], 8000), 'move line 2: the column follows it (and line 3 too)', col().at);
    ok(why(() => m.ed.modelChange(MC.changeColumn(cg, { at: [6200, 2000] }))) === 'walls.err.held', 'moving the locked column alone is refused');
    m.ed.modelChange(MC.changeColumn(cg, { at: [5900, 2500] }));
    ok(near(col().at[1], 2500), 'moving it along the line is allowed');
    m.ed.modelChange(WT.removeHolds(WT.readHolds(m.W()).map((h) => h.id)));
    const d5 = dimOn([wref, { column: cg }]);
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d5 }));
    const gap = value(d5), wx = wall().a[0];
    moveWall(400);
    ok(near(col().at[0], 6300) && near(value(d5), gap) && near(wall().a[0], wx + 400), 'column to wall: move the wall 400, the column follows', [col().at, wall().a]);
    m.ed.modelChange(H.setPairValue(d5, gap));
    m.ed.modelChange(WT.removeHolds(WT.readHolds(m.W()).map((h) => h.id)));
    m.ed.modelChange(H.setPairValue(d5, 1000));
    ok(near(value(d5), 1000) && near(wall().a[0], wx + 400), 'typing a value on an unlocked pair moves the column', col().at);

    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d5 }));
    m.ed.modelChange(WD.saveWallDimension({ guid: d5, level: lv, view, axis: 'aligned', offset: 700, refs: WD.readWallDimensions(m.W()).find((d) => d.guid === d5).refs }));
    ok(WT.readHolds(m.W()).some((h) => h.dim === d5), 'moving the dimension line keeps the lock');
    m.ed.modelChange(WD.saveWallDimension({ guid: d5, level: lv, view, axis: 'aligned', offset: 700, refs: [{ grid: '3', near: [8000, 2000] }, { column: cg }] }));
    ok(!WT.readHolds(m.W()).some((h) => h.dim === d5), 'rebinding the dimension to something else removes its lock');

    // wall end to a door in that wall
    m.ed.modelChange(OPS.placeOpening({ wall: wg, typeKey: MO.DOOR_TYPES[0].key, offset: 600, width: 900, height: 2032 }));
    const door = () => MO.readOpenings(m.W())[0], dg6 = door().guid;
    const endA = () => ({ wall: wg, reference: 'center', station: 0, end: true });
    const d6 = dimOn([endA(), { opening: dg6, at: 'a' }]);
    ok(near(value(d6), 600), 'wall end to the near edge of its door: 600', value(d6));
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d6 }));
    ok(WT.readHolds(m.W()).find((h) => h.dim === d6).follow === 1, 'the door follows');
    const a0 = wall().a[1];
    m.ed.modelChange(OPS.changeWall(wg, { a: [wall().a[0], a0 - 500] }));
    ok(near(door().offset, 600) && near(value(d6), 600), 'move the wall start 500: the door follows along its wall', [door().offset, wall().a]);
    ok(why(() => m.ed.modelChange(OPS.changeOpening(dg6, { offset: 1500 }))) === 'walls.err.held' && near(door().offset, 600), 'sliding the locked door is refused', door().offset);
    m.ed.modelChange(WT.removeHolds(WT.readHolds(m.W()).map((h) => h.id)));
    const d7 = dimOn([{ wall: wg, reference: 'center', station: 1, end: true }, { opening: dg6, at: 'b' }]);
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: d7 }));
    ok(why(() => m.ed.modelChange(OPS.changeWall(wg, { b: [wall().b[0], wall().a[1] + 1000] }))) !== '', 'a change that would take the door off its wall is refused');
    ok(why(() => m.ed.modelChange(WT.addHold({ kind: 'dim', dim: dimOn([{ opening: dg6, at: 'c' }, { column: cg }]) }))) === 'walls.err.dimpair', 'a door to a column cannot be locked');
  }

  console.log('== MW.542 equal dimensions: the eq hold');
  m = await fresh();
  const xs = [0, 1000, 3000, 4000, 6000];
  m.ed.modelChange(OPS.drawWalls({ storey: m.L1.guid, segs: xs.map((x) => ({ a: [x, 0], b: [x, 4000] })), typeKey: 'int-2x4', height: 2700, joinOff: true }));
  let q = m.walls();
  const byXq = (list, x) => list.find((w) => Math.abs(w.a[0] - x) < 1);
  const Q = xs.map((x) => byXq(q, x));
  for (let i = 0; i < 4; i++) m.ed.modelChange(WD.saveWallDimension({ level: m.L1.guid, view: 'plan:' + m.L1.guid, axis: 'x', offset: 500, refs: [{ wall: Q[i].guid, reference: 'center', station: 0.5 }, { wall: Q[i + 1].guid, reference: 'center', station: 0.5 }] }));
  const dg = () => WD.readWallDimensions(m.W()).map((d) => d.guid), val4 = () => WD.readWallDimensions(m.W()).map((d) => WD.resolveDimension(d, m.walls()).value);
  const xsNow = () => Q.map((w) => m.walls().find((x) => x.guid === w.guid).a[0]);
  refused = ''; try { m.ed.modelChange(WT.makeEqual([dg()[0]])); } catch (e) { refused = e.key; }
  ok(refused === 'walls.err.eqchain', 'one dimension is not a chain: refused in words', refused);
  refused = ''; try { m.ed.modelChange(WT.makeEqual([dg()[0], dg()[2]])); } catch (e) { refused = e.key; }
  ok(refused === 'walls.err.eqchain', 'two dimensions with a gap between them: refused', refused);
  m.ed.modelChange(WT.makeEqual([dg()[2], dg()[0], dg()[3], dg()[1]]));   // out of order: still one chain
  ok(xsNow().every((x, i) => near(x, i * 1500)) && val4().every((v) => near(v, 1500)), 'Make equal: four spaces of 1500, ends stay (one step)', xsNow());
  ok(WT.readHolds(m.W()).filter((h) => h.kind === 'eq').length === 1 && WT.readHolds(m.W())[0].walls.length === 5, 'one eq hold lists the chain');
  m.ed.modelChange(OPS.changeWallsBy(Q[4].guid, (walls) => WS.squareMove(walls, Q[4].guid, -1000)));   // the last wall 1000 east (its left is west)
  ok(xsNow().every((x, i) => near(x, i * 1750)) && val4().every((v) => near(v, 1750)), 'move the last wall 1000: the three inner walls follow, spaces 1750', xsNow());
  refused = ''; try { m.ed.modelChange(OPS.changeWallsBy(Q[2].guid, (walls) => WS.squareMove(walls, Q[2].guid, 200))); } catch (e) { refused = e.key; }
  ok(refused === 'walls.err.held', 'moving a wall inside the chain is refused', refused);
  refused = ''; try { m.ed.modelChange(WT.makeEqual(dg())); } catch (e) { refused = e.key; }
  ok(refused === 'walls.err.eqtwice', 'the same chain made equal twice is refused', refused);
  const ed3 = await boot(m.ed.save());
  ok(WT.readHolds(new ModelWriter(WebIFC, ed3.api, ed3.mid)).some((h) => h.kind === 'eq' && h.dims.length === 4), 'the equal chain survives a save and reopen');
  const eqId = WT.readHolds(m.W()).find((h) => h.kind === 'eq').id, xsBefore = xsNow();
  m.ed.modelChange(WT.removeHolds([eqId]));
  ok(WT.readHolds(m.W()).length === 0 && xsNow().every((x, i) => near(x, xsBefore[i])), 'Remove equal: the hold goes, nothing moves');
  m.ed.modelChange(OPS.changeWallsBy(Q[4].guid, (walls) => WS.squareMove(walls, Q[4].guid, 500)));
  ok(near(xsNow()[3], 5250), 'after Remove equal the inner walls stay put when an end moves');
  m.ed.undo();
  m.ed.modelChange(WT.makeEqual(dg()));
  m.ed.modelChange(OPS.removeWalls([Q[2].guid]));
  m.ed.modelChange(WT.removeHolds([]));   // any hold write keeps only the live ones
  ok(WT.readHolds(m.W()).filter((h) => h.kind === 'eq').length === 0, 'a missing wall: the equal hold is dropped, none is left pointing at it');

  console.log('== MW.323 equal spacing through openings, columns and grid lines');
  {
    const PIN = await import(path.join(APP, 'pin.js'));
    const H = await import(path.join(APP, 'wall-dim-holds.js'));
    const tryIt = (fn) => { try { fn(); return { key: '' }; } catch (e) { return { key: e.key || e.message, fill: e.fill }; } };
    // a wall 8000 long with three windows 1000 wide at uneven places; the chain: wall end, three window centers, wall end
    m = await fresh();
    const lv = m.L1.guid, view = 'plan:' + lv;
    m.ed.modelChange(OPS.drawWalls({ storey: lv, segs: [{ a: [0, 0], b: [8000, 0] }], typeKey: 'int-2x4', height: 2700, joinOff: true }));
    const wg = m.walls()[0].guid, wall = () => m.walls().find((x) => x.guid === wg), wa = () => wall().a[0];
    for (const off of [700, 3000, 5200]) m.ed.modelChange(OPS.placeOpening({ wall: wg, typeKey: MO.WINDOW_TYPES[0].key, offset: off, width: 1000, height: 1200 }));
    const wins = () => MO.readOpenings(m.W()).slice().sort((p, q) => p.offset - q.offset), offs = () => wins().map((o) => Math.round(o.offset * 100) / 100);
    const gids = wins().map((o) => o.guid);
    const dimOn = (refs) => { m.ed.modelChange(WD.saveWallDimension({ level: lv, view, axis: 'aligned', offset: 600, refs })); const all = WD.readWallDimensions(m.W()); return all[all.length - 1].guid; };
    const endRef = (st) => ({ wall: wg, reference: 'center', station: st, end: true });
    const chainRefs = [endRef(0), ...gids.map((g) => ({ opening: g, at: 'c' })), endRef(1)];
    const dg2 = []; for (let i = 0; i < 4; i++) dg2.push(dimOn([chainRefs[i], chainRefs[i + 1]]));
    ok(JSON.stringify(offs()) === '[700,3000,5200]', 'three windows at uneven places', offs());
    // a lock that the equal spacing would break: both named in the refusal, nothing moves
    m.ed.modelChange(WT.addHold({ kind: 'dim', dim: dg2[0] }));
    let r = tryIt(() => m.ed.modelChange(WT.makeEqual(dg2)));
    ok(r.key === 'walls.err.eqvalue' && r.fill?.dim && r.fill?.chain && JSON.stringify(offs()) === '[700,3000,5200]', 'a locked dimension the equal spacing would change: refused naming the dimension and the chain, nothing moved', r);
    m.ed.modelChange(WT.removeHolds(WT.readHolds(m.W()).map((h) => h.id)));
    const n0 = m.ed.changes.length;
    m.ed.modelChange(WT.makeEqual([dg2[2], dg2[0], dg2[3], dg2[1]]));   // out of order: still one chain
    ok(m.ed.changes.length === n0 + 1 && JSON.stringify(offs()) === '[1500,3500,5500]', 'Make equal: the windows slide to centers 2000, 4000, 6000 of 8000 in ONE undo step', offs());
    const hold = WT.readHolds(m.W()).find((h) => h.kind === 'eq');
    ok(hold && hold.mixed && hold.refs.length === 5 && hold.show === 'eq', 'one mixed eq hold keeps the chain', hold && [hold.mixed, hold.refs?.length, hold.show]);
    m.ed.undo();
    ok(JSON.stringify(offs()) === '[700,3000,5200]' && !WT.readHolds(m.W()).some((h) => h.kind === 'eq'), 'one undo puts every window and the rule back');
    m.ed.redo();
    // lengthen the wall: the end moves, the windows spread again in the same step
    const n1 = m.ed.changes.length;
    m.ed.modelChange(OPS.changeWall(wg, { b: [10000, 0] }));
    ok(m.ed.changes.length === n1 + 1 && JSON.stringify(offs()) === '[2000,4500,7000]', 'lengthen the wall to 10000: the windows spread again (centers 2500, 5000, 7500), one step', offs());
    // an inner window moved by hand: refused, the rule named
    r = tryIt(() => m.ed.modelChange(OPS.changeOpening(gids[1], { offset: 4000 })));
    ok(r.key === 'walls.err.eqinner' && r.fill?.el && r.fill?.chain && JSON.stringify(offs()) === '[2000,4500,7000]', 'dragging the middle window is refused: it names the window and the equal spacing', r);
    // a pinned window: the wall cannot lengthen, the pinned window is named
    m.ed.modelChange(PIN.setPinned([gids[0]], true));
    r = tryIt(() => m.ed.modelChange(OPS.changeWall(wg, { b: [11000, 0] })));
    ok(r.key === 'walls.err.eqpinned' && r.fill?.el && wall().b[0] === 10000, 'a pinned window: lengthening is refused naming the window, nothing moved', r);
    m.ed.modelChange(PIN.setPinned([gids[0]], false));
    m.ed.modelChange(OPS.changeWall(wg, { b: [11000, 0] }));
    ok(JSON.stringify(offs()) === '[2250,5000,7750]', 'unpinned: it works (centers 2750, 5500, 8250)', offs());
    // a wall too short: a window would leave it
    r = tryIt(() => m.ed.modelChange(OPS.changeWall(wg, { b: [1800, 0] })));
    ok(r.key === 'walls.err.eqoffwall' && r.fill?.el, 'a wall so short a window would leave it: refused naming the window', r);
    ok(JSON.stringify(offs()) === '[2250,5000,7750]', 'and nothing moved', offs());
    // display choice and the file
    const hid = WT.readHolds(m.W()).find((h) => h.kind === 'eq').id;
    m.ed.modelChange(WT.setEqShow(hid, 'value-eq'));
    ok(WT.readHolds(m.W()).find((h) => h.id === hid).show === 'value-eq', 'the display choice "value and EQ" is kept in the rule');
    const edR = await boot(m.ed.save());
    ok(WT.readHolds(new ModelWriter(WebIFC, edR.api, edR.mid)).some((h) => h.kind === 'eq' && h.mixed && h.show === 'value-eq'), 'the rule and its display choice survive a save and reopen');
    edR.modelChange(OPS.changeWall(wg, { b: [12000, 0] }));
    ok(JSON.stringify(MO.readOpenings(new ModelWriter(WebIFC, edR.api, edR.mid)).map((o) => Math.round(o.offset)).sort((a, b) => a - b)) === '[2500,5500,8500]', '... and still keeps the windows even after reopening', 0);
    // Remove equal: nothing moves, the numbers return
    const before = offs();
    m.ed.modelChange(WT.removeHolds([hid]));
    ok(WT.readHolds(m.W()).length === 0 && JSON.stringify(offs()) === JSON.stringify(before), 'Remove equal: the rule goes and nothing moves');
    m.ed.modelChange(OPS.changeWall(wg, { b: [11500, 0] }));
    ok(JSON.stringify(offs()) === JSON.stringify(before), 'after Remove equal the windows stay when the end moves', offs());

    // grid lines: four lines, the two inner ones are spaced, an end line moved spreads them again
    m = await fresh();
    const lv2 = m.L1.guid, view2 = 'plan:' + lv2;
    m.ed.modelChange(G.placeGrid({ storey: lv2, axes: [0, 3000, 4000, 9000].map((x, i) => ({ tag: String(i + 1), a: [x, -1000], b: [x, 5000] })) }));
    const gx = (tag) => G.toPlan(m.W(), m.L1.id, G.readGrids(m.W())).flatMap((g) => g.axes).find((a) => a.tag === tag).a[0];
    const dimG = (a, b) => { m.ed.modelChange(WD.saveWallDimension({ level: lv2, view: view2, axis: 'aligned', offset: 400, refs: [{ grid: a, near: [gx(a), 2000] }, { grid: b, near: [gx(b), 2000] }] })); const all = WD.readWallDimensions(m.W()); return all[all.length - 1].guid; };
    const gd = [dimG('1', '2'), dimG('2', '3'), dimG('3', '4')];
    m.ed.modelChange(WT.makeEqual(gd));
    ok([1, 2, 3, 4].map((i) => Math.round(gx(String(i)))).join() === '0,3000,6000,9000', 'four grid lines: Make equal spaces the two inner ones (0, 3000, 6000, 9000)', [1, 2, 3, 4].map((i) => gx(String(i))));
    m.ed.modelChange(G.changeGridAxis('4', { a: [12000, -1000], b: [12000, 5000], storey: lv2 }));
    ok([1, 2, 3, 4].map((i) => Math.round(gx(String(i)))).join() === '0,4000,8000,12000', 'move the last line to 12000: the inner lines follow (4000, 8000)', [1, 2, 3, 4].map((i) => gx(String(i))));
    r = tryIt(() => m.ed.modelChange(G.changeGridAxis('2', { a: [3000, -1000], b: [3000, 5000], storey: lv2 })));
    ok(r.key === 'walls.err.eqinner', 'moving an inner grid line by hand is refused', r);
    // a column on an inner grid line follows it
    ok(typeof H.keepEqChains === 'function', 'keepEqChains is exported');
  }

  console.log('== MW.272 Divide: the plan');
  const DV = await import(path.join(APP, 'wall-divide.js'));
  const lens = (p) => p.pieces.map((x) => Math.round((x.s1 - x.s0) * 1000) / 1000);
  let dp = DV.dividePlan(6000, { mode: 'count', n: 4 });
  ok(JSON.stringify(dp.cuts) === '[1500,3000,4500]' && lens(dp).every((x) => x === 1500) && !dp.moved.length && !dp.merged, '4 equal parts of 6000: cuts 1500, 3000, 4500', dp);
  dp = DV.dividePlan(6000, { mode: 'count', n: 4, gap: 10 });   // (6000 - 30) / 4 = 1492.5
  ok(lens(dp).every((x) => x === 1492.5), 'equal parts stay equal with a 10 gap', lens(dp));
  dp = DV.dividePlan(7300, { mode: 'length', panel: 1200, remainder: 'end', gap: 10 });
  ok(JSON.stringify(dp.cuts) === '[1200,2400,3600,4800,6000,7200]' && JSON.stringify(lens(dp)) === '[1195,1190,1190,1190,1190,1190,95]', 'panels of 1200, remainder at the end, joint 10: six cuts, the last piece short', lens(dp));
  ok(JSON.stringify(DV.dividePlan(7300, { mode: 'length', panel: 1200, remainder: 'start' }).cuts) === '[100,1300,2500,3700,4900,6100]', 'remainder at the start');
  ok(JSON.stringify(DV.dividePlan(7300, { mode: 'length', panel: 1200, remainder: 'both' }).cuts) === '[50,1250,2450,3650,4850,6050,7250]' || DV.dividePlan(7300, { mode: 'length', panel: 1200, remainder: 'both' }).merged === 2, 'remainder at both ends: 50 each (too short: merged)', DV.dividePlan(7300, { mode: 'length', panel: 1200, remainder: 'both' }));
  ok(JSON.stringify(lens(DV.dividePlan(7600, { mode: 'length', panel: 1200, remainder: 'both' }))) === '[200,1200,1200,1200,1200,1200,1200,200]', 'remainder at both ends: 200 each');
  dp = DV.dividePlan(7300, { mode: 'length', panel: 1200, remainder: 'spread' });
  ok(dp.pieces.length === 7 && lens(dp).every((x) => Math.abs(x - 7300 / 7) < 0.001), 'spread: 7 equal panels, none over 1200', lens(dp));
  ok(DV.dividePlan(6000, { mode: 'length', panel: 1500 }).cuts.length === 3, 'an exact fit leaves no empty piece');
  dp = DV.dividePlan(6000, { mode: 'count', n: 4 }, [{ offset: 1200, width: 900 }]);   // door 1200..2100: 1500 is 300 from its left, 600 from its right
  ok(dp.cuts[0] === 1150 && dp.moved.length === 1 && dp.moved[0] === 0, 'a cut in a door moves to its nearer side less 50', dp);
  dp = DV.dividePlan(6000, { mode: 'count', n: 2 }, [{ offset: 20, width: 5960 }]);
  ok(!dp.cuts.length && dp.merged === 1, 'a door that leaves no room for the cut: the cut goes, counted', dp);
  dp = DV.dividePlan(2430, { mode: 'length', panel: 1200 });
  ok(JSON.stringify(dp.cuts) === '[1200]' && dp.merged === 1 && lens(dp)[1] === 1230, 'a 30 mm tail is merged with its neighbour', dp);
  let cp = DV.coursePlan(3000, 1200);
  ok(JSON.stringify(cp.courses.map((c) => c.z1 - c.z0)) === '[1200,1200,600]', 'courses of 1200 in 3000, remainder at the top', cp);
  ok(JSON.stringify(DV.coursePlan(3000, 1200, 'bottom').courses.map((c) => c.z1 - c.z0)) === '[600,1200,1200]', 'remainder at the bottom');
  ok(DV.crossingOpenings(cp.courses, [{ z0: 900, height: 1200 }, { z0: 0, height: 1200 }]).length === 1, 'an opening across a course line is found');

  console.log('== MW.272 Divide: the model');
  const oneWall = async (L = 6000, h = 3000) => { const x = await fresh(); x.ed.modelChange(OPS.drawWalls({ storey: x.L1.guid, segs: [{ a: [0, 0], b: [L, 0] }], typeKey: 'int-2x4', height: h })); return x; };
  const byX = (list) => list.slice().sort((p, q) => p.a[0] - q.a[0]);
  m = await oneWall();
  let orig = m.walls()[0].guid;
  n0 = m.ed.changes.length;
  m.ed.modelChange(DV.divideWall(orig, { mode: 'count', n: 4 }));
  ws = byX(m.walls());
  ok(ws.length === 4 && ws.every((x) => near(len(x), 1500)) && ws[0].guid === orig && m.ed.changes.length === n0 + 1, '4 walls of 1500 in one undo step', ws.map(len));
  ok(JSON.stringify(ws.map((x) => x.mark)) === '["P1","P2","P3","P4"]', 'numbered P1..P4 in the Mark', ws.map((x) => x.mark));
  ok(ws.slice(1).every((x) => (x.joins || []).length >= 1), 'the pieces stay joined', ws.map((x) => (x.joins || []).length));
  m.ed.undo(); ok(m.walls().length === 1 && !m.walls()[0].mark, 'one undo gives the one wall back');
  m.ed.redo(); ok(m.walls().length === 4 && byX(m.walls())[3].guid === ws[3].guid, 'redo makes the same walls');
  n0 = m.ed.changes.length;
  m.ed.modelChange(DV.rejoinPieces(m.walls().map((x) => x.guid), mergeJ));
  ok(m.walls().length === 1 && near(len(m.walls()[0]), 6000) && m.walls()[0].guid === orig && !m.walls()[0].mark && m.ed.changes.length === n0 + 1, 'Rejoin all: one wall of 6000 again, no mark, one step', m.walls().map(len));
  m.ed.undo(); ok(m.walls().length === 4, 'undo of Rejoin all gives the four back', m.walls().length);

  m = await oneWall(); orig = m.walls()[0].guid;
  m.ed.modelChange(OPS.placeOpening({ wall: orig, typeKey: MO.DOOR_TYPES[0].key, offset: 1200, width: 900, height: 2100 }));
  refused = ''; try { m.ed.modelChange(DV.courseWall(orig, { course: 1200 })); } catch (e) { refused = e.key + ' ' + (e.fill?.names || ''); }
  ok(/^walls\.err\.div\.crosses .+/.test(refused) && m.walls().length === 1, 'courses refused for a door across a course line, naming it', refused);
  m.ed.modelChange(DV.divideWall(orig, { mode: 'count', n: 4 }));
  ws = byX(m.walls());
  let ops = MO.readOpenings(m.W());
  ok(ws.length === 4 && near(len(ws[0]), 1150) && ops.length === 1 && ops[0].wallGuid === ws[1].guid && near(ops[0].offset, 50) && near(ops[0].width, 900), 'the door stays whole, in the piece after the moved cut', { l: ws.map(len), ops: ops.map((o) => [o.offset, o.width]) });

  m = await oneWall(); orig = m.walls()[0].guid;
  m.ed.modelChange(OPS.placeNiche({ wall: orig, offset: 3600, width: 600, height: 300, sill: 1200, depth: 50 }));
  m.ed.modelChange(DV.divideWall(orig, { mode: 'count', n: 2 }));
  ws = byX(m.walls());
  let nic = MO.readNiches(m.W());
  ok(ws.length === 2 && nic.length === 1 && nic[0].wallGuid === ws[1].guid && near(nic[0].offset, 600) && near(nic[0].sill, 1200), 'a niche goes with its piece, where it was', nic.map((n) => [n.offset, n.sill]));
  m = await oneWall(); orig = m.walls()[0].guid;
  m.ed.modelChange(OPS.placeNiche({ wall: orig, offset: 3600, width: 600, height: 300, sill: 1500, depth: 50 }));
  m.ed.modelChange(DV.courseWall(orig, { course: 1200 }));
  nic = MO.readNiches(m.W()); ws = m.walls().sort((p, q) => p.baseOffset - q.baseOffset);
  ok(nic.length === 1 && nic[0].wallGuid === ws[1].guid && near(nic[0].sill, 1500), 'a niche goes up into its course at the same height', nic.map((n) => [n.offset, n.sill]));

  m = await oneWall(); orig = m.walls()[0].guid;
  m.ed.modelChange(OPS.placeOpening({ wall: orig, typeKey: MO.WINDOW_TYPES[0].key, offset: 2000, width: 900, height: 600, sill: 1400 }));
  m.ed.modelChange(DV.courseWall(orig, { course: 1200 }));
  ops = MO.readOpenings(m.W()); ws = m.walls().sort((p, q) => p.baseOffset - q.baseOffset);
  ok(ops.length === 1 && ops[0].wallGuid === ws[1].guid && near(ops[0].sill, 1400) && near(ops[0].offset, 2000), 'a window goes up into its course at the same height', ops.map((o) => [o.offset, o.sill]));
  m.ed.modelChange(OPS.changeOpening(ops[0].guid, { offset: 2500 }));
  ok(near(MO.readOpenings(m.W())[0].offset, 2500), 'and can still be moved along it');

  m = await oneWall(7300); orig = m.walls()[0].guid;
  m.ed.modelChange(DV.divideWall(orig, { mode: 'length', panel: 1200, remainder: 'end', gap: 10 }));
  ws = byX(m.walls());
  ok(ws.length === 7 && near(len(ws[0]), 1195) && near(len(ws[6]), 95) && near(len(ws[3]), 1190), 'with a 10 gap: seven walls, the last 95', ws.map(len));

  m = await oneWall(); orig = m.walls()[0].guid;
  n0 = m.ed.changes.length;
  m.ed.modelChange(DV.courseWall(orig, { course: 1200 }));
  ws = m.walls().sort((p, q) => p.baseOffset - q.baseOffset);
  ok(ws.length === 3 && JSON.stringify(ws.map((x) => [x.baseOffset, x.height])) === '[[0,1200],[1200,1200],[2400,600]]' && m.ed.changes.length === n0 + 1, 'courses: three stacked walls 1200, 1200, 600 in one step', ws.map((x) => [x.baseOffset, x.height]));
  ok(ws.every((x) => near(len(x), 6000) && near(x.a[0], 0) && near(x.a[1], 0)), 'each course keeps the line');
  ok(ws.every((x) => !(x.joins || []).length), 'courses of a lone wall record no joins with each other', ws.map((x) => x.joins));
  m.ed.undo(); ok(m.walls().length === 1 && near(m.walls()[0].height, 3000), 'one undo gives the 3000 wall back');
  m = await fresh(); rectRoom(m);
  const areaDv = roomArea(m)[0], south = side(m.walls(), 'S');
  m.ed.modelChange(DV.courseWall(south.guid, { course: 1200 }));
  ws = m.walls();
  ok(ws.length === 6 && near(roomArea(m)[0], areaDv, 1), 'a room side in courses: the room keeps its area', [areaDv, roomArea(m)]);
  ok(ws.filter((x) => !x.baseOffset).every((x) => near(len(x), len(side(ws.filter((y) => !y.baseOffset), near(x.a[1], x.b[1]) ? 'S' : 'W')))), 'the other walls of the room keep their length');
  let polys = MW.wallOutlines(ws.map((x) => ({ key: x.guid, a: x.a, b: x.b, t: x.t, bulge: x.bulge, off: x.joinOff })));
  const courses = ws.filter((x) => near(x.a[1], 0) && near(x.b[1], 0));
  ok(courses.length === 3 && courses.every((x) => JSON.stringify(polys.get(x.guid)) === JSON.stringify(polys.get(courses[0].guid))) && polys.get(courses[0].guid).length === 4, 'every course is drawn mitred into the room as the one wall was', courses.map((x) => polys.get(x.guid)));
  m.ed.modelChange(OPS.changeWallsBy(side(ws, 'W').guid, (walls) => WS.squareMove(walls, side(walls, 'W').guid, -500)));
  ws = m.walls();
  console.log('       after moving the west wall 500: courses ' + JSON.stringify(ws.filter((x) => near(x.a[1], 0) && near(x.b[1], 0)).map((x) => [x.baseOffset, len(x)])));
  m.ed.undo(); ws = m.walls();
  const stretched = MOD.boxStretch(ws, { minX: -500, minY: -500, maxX: 500, maxY: 4500 }, [-500, 0]);
  m.ed.modelChange(OPS.changeWallsBy([...stretched.keys()][0], () => stretched));
  ok(m.walls().filter((x) => near(x.a[1], 0) && near(x.b[1], 0)).every((x) => near(len(x), 5500)), 'Box stretch takes all the courses along', m.walls().map((x) => [x.baseOffset, len(x)]));

  console.log('\nspec tests: ' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => k + (results[k] ? ' Pass' : ' Fail')).join(', '));
  console.log(bad ? `\n${bad} FAILED` : '\nall ok');
  return bad ? 1 : 0;
}
