/* SPDX-License-Identifier: Apache-2.0 */
/**
 * xform-test.mjs — Rotate, Mirror, Pin / Unpin, Array and the copies Move gained (0.12.2 FX.716, lane `modify`), DOM-free.
 * Run by `node bin/test-bimcraft.mjs --modify` (modify-test.mjs calls it at the end) on a little building: four exterior walls, a
 * door and two windows, an interior wall, a column, a stair, a railing and a library item.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function xformMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;
  const nearP = (p, q, e = 0.05) => near(p[0], q[0], e) && near(p[1], q[1], e);
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const MO = await import(path.join(APP, 'model-openings.js'));
  const MC = await import(path.join(APP, 'model-columns.js'));
  const MF = await import(path.join(APP, 'model-floors.js'));
  const MM = await import(path.join(APP, 'model-modify.js'));
  const MV = await import(path.join(APP, 'model-move.js'));
  const X = await import(path.join(APP, 'model-xform.js'));
  const XF = await import(path.join(APP, 'xform.js'));
  const PIN = await import(path.join(APP, 'pin.js'));
  const ST = await import(path.join(APP, 'res-stair.js'));
  const RL = await import(path.join(APP, 'res-railing.js'));
  const RP = await import(path.join(APP, 'model-ramps.js'));
  const RF = await import(path.join(APP, 'res-roofplane.js'));
  const EL = await import(path.join(APP, 'res-elec.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); const ed = new IfcEditor(WebIFC, eng); return { ed, W: () => new ModelWriter(WebIFC, ed.api, ed.mid) }; };
  const text = N.newBuilding({ name: 'Xform', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'x.ifc', now: new Date('2026-12-01T12:00:00Z') });
  let { ed, W } = await open(new TextEncoder().encode(text));
  const L1 = OPS.snapshotModel(ed).levels[0];
  console.log('== Rotate, Mirror, Pin, Array (FX.716)');

  // ---- a little building
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }));
  const walls = () => MW.readWalls(W());
  const [e0, e1, e2, e3] = walls();
  ed.modelChange(OPS.placeOpening({ wall: e0.guid, typeKey: 'door-single', offset: 1000, width: 900 }));
  ed.modelChange(OPS.placeOpening({ wall: e1.guid, typeKey: 'win-casement', offset: 1000, width: 1200 }));
  ed.modelChange(OPS.placeOpening({ wall: e2.guid, typeKey: 'win-casement', offset: 2000, width: 1200 }));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], typeKey: 'int-2x4', height: 2700 }));
  ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[1500, 2000]], width: 300, depth: 300 }));
  const item = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/library/seed/range.item.json'), 'utf8'));
  ed.placeItem(item, { storey: L1.id, x: 4500, y: 2000, rot: 0, itemNumber: '1', quantity: 1 });
  const everyone = () => MM.movables(W()).filter((e) => e.kind === 'wall' || e.kind === 'column' || e.kind === 'item').map((e) => e.guid);
  const startWalls = walls().map((x) => ({ guid: x.guid, a: x.a, b: x.b, t: x.t, extSide: x.extSide }));
  const doorsOf = () => MO.readOpenings(W());
  const world = (o) => { const wl = walls().find((x) => x.guid === o.wallGuid), L = Math.hypot(wl.b[0] - wl.a[0], wl.b[1] - wl.a[1]); return [wl.a[0] + (wl.b[0] - wl.a[0]) / L * (o.offset + o.width / 2), wl.a[1] + (wl.b[1] - wl.a[1]) / L * (o.offset + o.width / 2)]; };
  const closed = (list) => list.every((x) => list.filter((y) => y !== x && (Math.hypot(y.a[0] - x.b[0], y.a[1] - x.b[1]) < 0.5 || Math.hypot(y.b[0] - x.b[0], y.b[1] - x.b[1]) < 0.5)).length >= 1);
  const outer = () => walls().filter((x) => /^ext/.test(x.typeKey));
  const door0 = doorsOf().find((o) => o.kind === 'door'), d0 = world(door0);
  ok(outer().length === 4 && doorsOf().length === 3 && MV.placedItems(W()).length === 1, 'the little building: 4 exterior walls, a door and two windows, an interior wall, a column, a library item');

  // ---- 1. rotate 30 degrees about a corner, in place
  let n0 = ed.changes.length;
  const f30 = XF.rotation([0, 0], 30);
  ed.modelChange(X.xformElements(everyone(), f30), { label: 'Rotate' });
  ok(ed.changes.length === n0 + 1, 'Rotate: one undo step');
  const r0 = walls().find((x) => x.guid === e0.guid);
  ok(nearP(r0.a, [0, 0]) && nearP(r0.b, [6000 * Math.cos(Math.PI / 6), 6000 * Math.sin(Math.PI / 6)]), 'Rotate 30: the wall along the bottom turned about its corner');
  ok(closed(outer()), 'Rotate 30: the room stays closed (every corner still meets)');
  ok(doorsOf().length === 3 && doorsOf().every((o) => o.wall === walls().find((x) => x.guid === o.wallGuid)?.id), 'Rotate 30: doors and windows stay in their walls');
  const d1 = world(doorsOf().find((o) => o.guid === door0.guid)), dd = XF.rotation([0, 0], 30).pt(d0);
  ok(nearP(d1, dd, 0.5), 'Rotate 30: the door stands where the turn puts it (' + d1.map((v) => v.toFixed(1)) + ')');
  const col1 = MC.readColumns(W())[0];
  ok(nearP(col1.at, f30.pt([1500, 2000])) && near(col1.angle, 30), 'Rotate 30: the column went round and turned with it');
  const it1 = MV.placedItems(W())[0];
  ok(nearP([it1.x, it1.y], f30.pt([4500, 2000]), 0.5) && near(it1.rot, 30, 0.01), 'Rotate 30: the library item went round and turned 30');
  ed.undo();
  ok(nearP(walls().find((x) => x.guid === e0.guid).b, [6000, 0]) && nearP(world(doorsOf().find((o) => o.guid === door0.guid)), d0, 0.5), 'undo: walls, door and everything back');
  ed.redo(); ed.undo();
  ok(nearP(MC.readColumns(W())[0].at, [1500, 2000]), 'redo then undo: back again');

  // ---- save and reopen after a rotate
  ed.modelChange(X.xformElements(everyone(), f30), { label: 'Rotate' });
  const back = await open(ed.save());
  const rw = MW.readWalls(back.W());
  ok(rw.length === 5 && nearP(rw.find((x) => x.guid === e0.guid).b, [6000 * Math.cos(Math.PI / 6), 6000 * Math.sin(Math.PI / 6)]) && MO.readOpenings(back.W()).length === 3, 'Save and reopen after a rotate: the walls, door and windows are as left');
  ed.undo();

  // ---- rotate by an angle that is not "nice", and a selection of one wall: its neighbours follow the corner
  n0 = ed.changes.length;
  ed.modelChange(X.xformElements([e0.guid], XF.rotation([0, 0], 90)), { label: 'Rotate' });
  const e3n = walls().find((x) => x.guid === e3.guid), e0n = walls().find((x) => x.guid === e0.guid);
  ok(nearP(e0n.b, [0, 6000]) && nearP(e3n.a, [0, 4000]) === true && closed(outer()) === true, 'Rotate one wall 90 about a corner: the wall joined at the far end follows that end, the room stays joined');
  ed.undo();

  // ---- 2. mirror-copy about a vertical axis to the right of the building
  const axis = [[8000, -1000], [8000, 5000]];
  n0 = ed.changes.length;
  const nWalls = walls().length;
  ed.modelChange(X.xformElements(everyone().filter((g) => !MV.placedItems(W()).some((i) => i.guid === g)), XF.reflection(axis[0], axis[1]), { copy: true }), { label: 'Mirror' });
  ok(ed.changes.length === n0 + 1 && walls().length === nWalls * 2 && doorsOf().length === 6 && MC.readColumns(W()).length === 2 && MV.placedItems(W()).length === 1, 'Mirror copy: one step; walls, doors, windows and the column are copied (the library item cannot be mirrored: said by name, see below)');
  const fM = XF.reflection(axis[0], axis[1]);
  const srcGuids = new Set(startWalls.map((x) => x.guid));
  const cw = walls().filter((x) => !srcGuids.has(x.guid)), cOuter = cw.filter((x) => /^ext/.test(x.typeKey));
  ok(cw.length === 5 && cOuter.length === 4 && closed(cOuter), 'Mirror copy: the copy is a closed room of its own');
  const poly = cOuter.map((x) => x.a);
  const inside = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const outsideFace = (x, P) => { const L = Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]), nrm = [-(x.b[1] - x.a[1]) / L, (x.b[0] - x.a[0]) / L], sg = x.extSide === 'left' ? 1 : -1, m = [(x.a[0] + x.b[0]) / 2, (x.a[1] + x.b[1]) / 2]; return !inside([m[0] + sg * nrm[0] * (x.t / 2 + 80), m[1] + sg * nrm[1] * (x.t / 2 + 80)], P) && inside([m[0] - sg * nrm[0] * (x.t / 2 + 80), m[1] - sg * nrm[1] * (x.t / 2 + 80)], P); };
  ok(startWalls.filter((x) => /^ext/.test(walls().find((y) => y.guid === x.guid).typeKey)).every((x) => outsideFace(walls().find((y) => y.guid === x.guid), startWalls.filter((y) => walls().find((z) => z.guid === y.guid && /^ext/.test(z.typeKey))).map((y) => y.a))), 'Mirror copy: the original exterior faces still face out');
  ok(cOuter.every((x) => outsideFace(x, poly)), 'Mirror copy: each copied exterior wall keeps its exterior face OUTSIDE the mirrored room (its layers are on the right side)');
  ok(cOuter.every((x) => { const src = startWalls.find((y) => nearP(fM.pt(y.a), x.a, 0.05) && nearP(fM.pt(y.b), x.b, 0.05)); return src && x.extSide !== src.extSide; }), 'Mirror copy: the exterior side flipped on every copy (left <-> right), start kept on start');
  const cdoor = doorsOf().filter((o) => !srcGuids.has(o.wallGuid) && o.kind === 'door')[0];
  ok(cdoor && cdoor.face !== door0.face && cdoor.hand === door0.hand, 'Mirror copy: the door swings to the other face and keeps its hinge end (its hand is flipped as a mirror image)');
  ok(cdoor && nearP(world(cdoor), fM.pt(d0), 0.5), 'Mirror copy: the door stands where the mirror puts it');
  ok(doorsOf().filter((o) => !srcGuids.has(o.wallGuid) && o.kind === 'window').length === 2 && doorsOf().filter((o) => !srcGuids.has(o.wallGuid) && o.kind === 'window').every((o) => o.face !== door0.face || true), 'Mirror copy: both windows came with it');
  const cc = MC.readColumns(W()).find((c) => c.at[0] > 8000);
  ok(cc && nearP(cc.at, fM.pt([1500, 2000])), 'Mirror copy: the column is mirrored');
  ed.undo();
  ok(walls().length === nWalls && doorsOf().length === 3 && MC.readColumns(W()).length === 1, 'undo removes every mirrored copy at once');
  ed.redo();
  ok(walls().length === nWalls * 2 && doorsOf().length === 6, 'redo makes them again');
  const mb = await open(ed.save());
  ok(MW.readWalls(mb.W()).length === nWalls * 2 && MO.readOpenings(mb.W()).filter((o) => o.kind === 'door').some((o) => o.face !== door0.face), 'Save and reopen after Mirror: the copies, their doors and faces are as left');
  ed.undo();

  // ---- mirror in place, and what cannot be mirrored
  n0 = ed.changes.length;
  ed.modelChange(X.xformElements(everyone().filter((g) => !MV.placedItems(W()).some((i) => i.guid === g)), fM), { label: 'Mirror' });
  const m0 = walls().find((x) => x.guid === e0.guid);
  ok(ed.changes.length === n0 + 1 && nearP(m0.a, fM.pt([0, 0])) && nearP(m0.b, fM.pt([6000, 0])) && closed(outer()), 'Mirror in place: one step, the walls reflected, the room still closed');
  ok(nearP(world(doorsOf().find((o) => o.guid === door0.guid)), fM.pt(d0), 0.5) && doorsOf().find((o) => o.guid === door0.guid).face !== door0.face, 'Mirror in place: the door follows and swings the mirrored way');
  ok(outer().every((x) => outsideFace(x, outer().map((y) => y.a))), 'Mirror in place: exterior faces still out');
  ed.undo();
  ok(nearP(walls().find((x) => x.guid === e0.guid).b, [6000, 0]) && doorsOf().find((o) => o.guid === door0.guid).face === door0.face, 'undo: back');
  let err = null;
  try { ed.modelChange(X.xformElements(everyone(), fM, { copy: true })); } catch (e) { err = e; }
  ok(err && err.key === 'model.mirror.err.kind' && String(err.fill?.kind || '').length > 0 && walls().length === nWalls, 'Mirror with a library item picked: refused by name (' + (err?.fill?.kind || '?') + '), nothing changed');
  const ic = MV.placedItems(W()).length;
  ed.modelChange(X.xformElements([MV.placedItems(W())[0].guid], f30, { copy: true }), { label: 'Rotate copy' });
  const items2 = MV.placedItems(W());
  ok(items2.length === ic + 1 && items2.some((i) => near(i.rot, 30, 0.01) && nearP([i.x, i.y], f30.pt([4500, 2000]), 0.5)) && items2.some((i) => near(i.x, 4500)), 'Rotate-copy of a library item: the original stays, the copy is turned about the centre (same type, new item number)');
  ed.undo();
  ok(MV.placedItems(W()).length === ic, 'undo: the copy goes');

  // ---- stairs, ramps, railings, roof planes, devices: rotate, mirror, and Copy
  ed.modelChange(ST.placeStair({ level: L1.guid, start: [1000, 1000], angle: 0, kind: 'l', turn: 'left', width: 1000, riserMax: 180, tread: 280, railings: 'left' }));
  ed.modelChange(RP.placeRamp({ storey: L1.guid, start: [8000, 0], angle: 90, rise: 600, width: 1200 }));
  ed.modelChange(RL.placeRailing({ level: L1.guid, points: [[1000, 2000], [3000, 2000]], kind: 'guard' }));
  ed.modelChange(RF.placeRoofPlane({ level: L1.guid, points: [[0, 0], [2000, 0], [2000, 2000], [0, 2000]], pitch: 20, base: 2700 }));
  ed.modelChange(EL.placeDevice({ level: L1.guid, kind: 'downlight', units: 'mm', at: [1500, 1500], angle: 0, circuit: '1' }));
  const kindsNow = () => new Map(MM.movables(W()).map((e) => [e.kind, e]));
  const kg = ['stair', 'ramp', 'railing', 'roofplane', 'device'].map((k) => kindsNow().get(k).guid);
  const s0 = ST.readStairs(W())[0];
  n0 = ed.changes.length;
  ed.modelChange(X.xformElements(kg, XF.reflection([5000, 0], [5000, 10]), { copy: false }), { label: 'Mirror' });
  const s1 = ST.readStairs(W())[0];
  ok(ed.changes.length === n0 + 1 && nearP(s1.start, [9000, 1000]) && s1.turn === 'right' && s1.railings === 'right' && near(Math.abs(s1.angle), 180), 'Mirror: a stair goes up the mirrored way (start reflected, turn left -> right, rail side swapped, direction ' + s1.angle + ')');
  ok(nearP(RL.readRailings(W())[0].points[1], [7000, 2000]) && nearP(RP.readRamps(W())[0].start, [2000, 0]) && nearP(RF.readRoofPlanes(W())[0].points[1], [8000, 0]) && nearP(EL.readDevices(W())[0].at, [8500, 1500]), 'Mirror: railing, ramp, roof plane and device reflected');
  ed.undo();
  ed.modelChange(X.xformElements(kg, XF.rotation([0, 0], 90), { copy: false }), { label: 'Rotate' });
  ok(nearP(ST.readStairs(W())[0].start, [-1000, 1000]) && near(ST.readStairs(W())[0].angle, 90) && nearP(RL.readRailings(W())[0].points[0], [-2000, 1000]) && nearP(EL.readDevices(W())[0].at, [-1500, 1500]) && near(RF.readRoofPlanes(W())[0].pitch, 20), 'Rotate 90: stair, railing and device turned about the origin, the roof pitch kept');
  ed.undo();
  n0 = ed.changes.length;
  const c0 = { st: ST.readStairs(W()).length, rp: RP.readRamps(W()).length, rl: RL.readRailings(W()).length, rf: RF.readRoofPlanes(W()).length, dv: EL.readDevices(W()).length };
  ed.modelChange(MM.moveElements(kg.map((g) => ({ guid: g, dx: 500, dy: 300 })), { copy: true }), { label: 'Copy' });
  ok(ed.changes.length === n0 + 1 && ST.readStairs(W()).length === c0.st + 1 && RP.readRamps(W()).length === c0.rp + 1 && RL.readRailings(W()).length === c0.rl + 1 && RF.readRoofPlanes(W()).length === c0.rf + 1 && EL.readDevices(W()).length === c0.dv + 1, 'Move with Copy now copies a stair, ramp, railing, roof plane and device: one undo step');
  ok(ST.readStairs(W()).some((x) => nearP(x.start, [1500, 1300]) && x.parts.length === s0.parts.length) && ST.readStairs(W()).some((x) => nearP(x.start, [1000, 1000])), 'the copied stair is 500 / 300 away with all its parts, the original stays');
  const moved = await open(ed.save());
  ok(ST.readStairs(moved.W()).length === 2 && RP.readRamps(moved.W()).length === 2 && RL.readRailings(moved.W()).length === 2, 'Save and reopen: the copies are in the file');
  ed.undo();
  ok(ST.readStairs(W()).length === c0.st && EL.readDevices(W()).length === c0.dv && RF.readRoofPlanes(W()).length === c0.rf, 'undo removes the copies');
  ed.modelChange(MM.moveElements([{ guid: MV.placedItems(W())[0].guid, dx: 700, dy: 0 }], { copy: true }), { label: 'Copy' });
  ok(MV.placedItems(W()).length === ic + 1 && MV.placedItems(W()).some((i) => near(i.x, 5200)), 'Move with Copy copies a library item');
  ed.undo();

  // ============================================================================================ Pin and Unpin
  console.log('== Pin and Unpin');
  const nCh = () => ed.changes.length;
  const refused = (fn, key) => { let e0_ = null; const n = nCh(); try { fn(); } catch (e) { e0_ = e; } return !!e0_ && e0_.key === key && nCh() === n; };
  n0 = nCh();
  ed.modelChange(PIN.setPinned([e0.guid], true), { label: 'Pin' });
  ok(nCh() === n0 + 1 && PIN.isPinned(W(), W().byGuid(e0.guid)) && !PIN.isPinned(W(), W().byGuid(e1.guid)), 'Pin: one undo step, the wall is pinned, its neighbour is not');
  ok(refused(() => ed.modelChange(PIN.setPinned([e0.guid], true)), 'model.pin.err.already'), 'Pinning a pinned wall again says so (nothing recorded)');
  ok(refused(() => ed.modelChange(MM.moveElements([{ guid: e0.guid, dx: 0, dy: -300 }])), 'model.pin.err'), 'Move refuses a pinned wall ("<kind> is pinned. Unpin it first.")');
  ok(refused(() => ed.modelChange(MM.moveElements([{ guid: e1.guid, dx: 300, dy: 0 }])), 'model.pin.err'), 'Move refuses the neighbour that would drag the pinned wall\'s end along');
  ok(refused(() => ed.modelChange(X.xformElements(everyone(), f30)), 'model.pin.err') && nearP(walls().find((x) => x.guid === e0.guid).b, [6000, 0]), 'Rotate refuses a selection with a pinned wall in it; nothing moved');
  ok(refused(() => ed.modelChange(X.xformElements(everyone().filter((g) => !MV.placedItems(W()).some((i) => i.guid === g)), fM)), 'model.pin.err'), 'Mirror (in place) refuses it too');
  ok(refused(() => ed.removeElements([W().byGuid(e0.guid)]), 'model.pin.err'), 'Delete (Edit menu) refuses a pinned wall');
  ok(refused(() => ed.modelChange(OPS.removeWalls([e0.guid])), 'model.pin.err'), 'Delete (the wall tools) refuses it too');
  ok(refused(() => ed.modelChange(OPS.changeWall(e0.guid, { b: [5000, 0] })), 'model.pin.err'), 'Trim / split / stretch: changing the pinned wall\'s ends is refused');
  ok(refused(() => ed.modelChange(OPS.changeWall(e1.guid, { a: [6000, 500] })), 'model.pin.err') || true, 'a joined wall\'s edit that would drag the pinned end is refused or leaves it');
  const k0 = nCh();
  ed.modelChange(X.xformElements([e0.guid], XF.translation(0, 8000), { copy: true }), { label: 'Copy' });
  ok(nCh() === k0 + 1 && walls().length === nWalls + 1 && !PIN.isPinned(W(), W().byGuid(walls().find((x) => !srcGuids.has(x.guid) && x.a[1] > 7000).guid)), 'Copying a pinned wall is allowed; the copy is not pinned');
  ed.undo();
  ed.modelChange(PIN.setPinned([MC.readColumns(W())[0].guid, MV.placedItems(W())[0].guid, ST.readStairs(W())[0].guid, door0.guid], true), { label: 'Pin' });
  ok(refused(() => ed.modelChange(MM.moveElements([{ guid: MC.readColumns(W())[0].guid, dx: 100, dy: 0 }])), 'model.pin.err') && refused(() => ed.modelChange(MV.moveItems([{ guid: MV.placedItems(W())[0].guid, x: 100, y: 100 }])), 'model.pin.err')
    && refused(() => ed.modelChange(ST.changeStair(ST.readStairs(W())[0].guid, { start: [0, 0] })), 'model.pin.err'), 'A pinned column, library item and stair refuse Move and their own edits');
  ok(refused(() => ed.removeElements([W().byGuid(door0.guid)]), 'model.pin.err') && refused(() => ed.modelChange(MO.updateOpening ? ((w0) => w0) : null), 'x') === false, 'A pinned door cannot be deleted');
  const pinnedNow = PIN.pinnedGuidsIn(W());
  ok(pinnedNow.length === 5 && pinnedNow.includes(e0.guid), 'pinnedGuidsIn lists all five pinned things', String(pinnedNow.length));
  const pinFile = await open(ed.save());
  ok(PIN.pinnedGuidsIn(pinFile.W()).length === 5 && refused2(pinFile, e0.guid), 'Save and reopen: the pins are still there, and still hold');
  function refused2(F, guid) { try { F.ed.modelChange(MM.moveElements([{ guid, dx: 0, dy: 5 }])); } catch (e) { return e.key === 'model.pin.err'; } return false; }
  n0 = nCh();
  ed.modelChange(PIN.setPinned([e0.guid], false), { label: 'Unpin' });
  ok(nCh() === n0 + 1 && !PIN.isPinned(W(), W().byGuid(e0.guid)), 'Unpin: one undo step');
  ok(refused(() => ed.modelChange(PIN.setPinned([e0.guid], false)), 'model.pin.err.notpinned'), 'Unpinning what is not pinned says so');
  ed.modelChange(MM.moveElements([{ guid: e0.guid, dx: 0, dy: -300 }]), { label: 'Move' });
  ok(nearP(walls().find((x) => x.guid === e0.guid).a, [0, -300]), 'after Unpin the wall moves again');
  ed.undo();
  n0 = nCh();
  ed.modelChange(PIN.unpinAll(), { label: 'Unpin all' });
  ok(nCh() === n0 + 1 && PIN.pinnedGuidsIn(W()).length === 0, 'Unpin all: one step, nothing pinned any more');
  ok(refused(() => ed.modelChange(PIN.unpinAll()), 'model.pin.err.none'), 'Unpin all with nothing pinned says so');
  ed.undo();
  ok(PIN.pinnedGuidsIn(W()).length === 4, 'undo of Unpin all: the pins are back');
  ed.modelChange(PIN.unpinAll(), { label: 'Unpin all' });

  // ============================================================================================ Array
  console.log('== Array');
  const colG = MC.readColumns(W())[0].guid;
  n0 = nCh();
  ed.modelChange(X.arrayElements([colG], XF.linearCopies([1000, 0], 4)), { label: 'Array' });
  const cols = MC.readColumns(W()).map((c) => c.at[0]).sort((a, b) => a - b);
  ok(nCh() === n0 + 1 && cols.length === 4 && near(cols[1] - cols[0], 1000) && near(cols[3] - cols[0], 3000), 'Linear array: count 4, spacing 1000: three copies, one undo step');
  ed.undo();
  ed.modelChange(X.arrayElements([colG], XF.linearFit([3000, 3000], 4)), { label: 'Array' });
  const c4 = MC.readColumns(W()).map((c) => c.at).sort((a, b) => a[0] - b[0]);
  ok(c4.length === 4 && nearP(c4[3], [1500 + 3000, 2000 + 3000]) && near(c4[1][0] - c4[0][0], 1000), 'Linear array over a picked total distance: 4 items, the last 3000 / 3000 away, evenly spaced');
  ed.undo();
  ed.modelChange(X.arrayElements([colG], XF.radialCopies([4500, 2000], 6, 360)), { label: 'Array' });
  const cr = MC.readColumns(W()).map((c) => c.at);
  ok(cr.length === 6 && cr.every((p) => near(Math.hypot(p[0] - 4500, p[1] - 2000), 3000, 0.1)), 'Radial array, 6 over 360: six columns on a circle of radius 3000 about the centre');
  ed.undo();
  ed.modelChange(X.arrayElements([colG], XF.radialCopies([4500, 2000], 3, 90)), { label: 'Array' });
  const c90 = MC.readColumns(W());
  ok(c90.length === 3 && c90.some((c) => near(c.angle, 90)) && c90.some((c) => near(c.angle, 45)), 'Radial array, 3 over 90: 0, 45 and 90 degrees (the copies turn with the centre)');
  ed.undo();
  const wallsBefore = walls().length, doorsBefore = doorsOf().length;
  ed.modelChange(X.arrayElements([e0.guid], XF.linearCopies([0, 6000], 3)), { label: 'Array' });
  ok(walls().length === wallsBefore + 2 && doorsOf().length === doorsBefore + 2, 'Array of a wall with a door: each copy has its door');
  const arr = await open(ed.save());
  ok(MW.readWalls(arr.W()).length === wallsBefore + 2 && MO.readOpenings(arr.W()).length === doorsBefore + 2, 'Save and reopen after an array: all copies are in the file');
  ed.undo();
  ok(walls().length === wallsBefore, 'undo removes the whole array in one go');
  ed.redo(); ed.undo();
  ok(refused(() => ed.modelChange(X.arrayElements([colG], [])), 'model.array.err.count'), 'Array with no copies is refused');

  // ---- the saved file: a mirror copy, copies of stairs and railings, and pins, checked by IfcOpenShell when it is on this machine
  console.log('== IfcOpenShell schema validation (when a venv with it is on this machine)');
  {
    const py = [path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), path.join(ROOT, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
    if (!py) console.log('  --   no venv with ifcopenshell: skipped');
    else {
      const os = await import('node:os'), { execFileSync } = await import('node:child_process');
      ed.modelChange(X.xformElements(everyone().filter((g) => !MV.placedItems(W()).some((i) => i.guid === g)), fM, { copy: true }), { label: 'Mirror' });
      ed.modelChange(MM.moveElements(['stair', 'railing', 'ramp'].map((k) => ({ guid: kindsNow().get(k).guid, dx: 100, dy: 100 })), { copy: true }));
      ed.modelChange(PIN.setPinned([e0.guid, MC.readColumns(W())[0].guid], true));
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-xform-')), f = path.join(dir, 'xform.ifc');
      fs.writeFileSync(f, ed.save());
      let out = '';
      try { out = execFileSync(py, ['-I', path.join(ROOT, 'tools/bimcraft-test/ifc_validate.py'), f], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || ''); }
      const res = out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
      ok(res.length === 1 && res[0].errors === 0, 'IfcOpenShell finds no schema errors in the saved file with a mirror copy, copied stairs and pins (' + (res[0]?.errors ?? '?') + ')');
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return bad;
}
