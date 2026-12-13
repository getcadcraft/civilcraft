/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --relevel` (0.15 MW.619): move elements to another level, keeping the height or the offset, and set their
 * material (model-relevel.js), DOM-free. A three-level building: a room of four walls with a door and a window, a column, a beam, a floor, an item.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function releveMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d) : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const [{ ModelWriter }, OPS, MW, MO, MC, MB, MF, MV, RL, LV, { IfcEditor }, N, PM, RS, RP, RR, RF, SZ] = await Promise.all(['model-write.js', 'model-ops.js', 'model-walls.js', 'model-openings.js', 'model-columns.js', 'model-beams.js', 'model-floors.js', 'model-move.js', 'model-relevel.js', 'model-levels.js', 'ifc-edit.js', 'new-model.js', 'project-materials.js', 'res-stair.js', 'model-ramps.js', 'res-railing.js', 'res-roofplane.js', 'elements-size.js'].map(imp));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  const text = N.newBuilding({ name: 'Relevel', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'r.ifc', now: new Date('2026-12-12T12:00:00Z') });
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng), W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const [L1, L2, L3] = OPS.snapshotModel(ed).levels;
  console.log('== A little building on Level 1');
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700, extSide: 'right' }));
  const walls = () => MW.readWalls(W());
  const [e0, e1] = walls();
  ed.modelChange(OPS.placeOpening({ wall: e0.guid, typeKey: 'door-single', offset: 1000, width: 900 }));
  ed.modelChange(MC.placeColumns({ storey: L1.guid, points: [[1500, 2000]], width: 300, depth: 300 }));
  ed.modelChange(MB.placeBeams({ storey: L1.guid, segs: [{ a: [0, 1000], b: [3000, 1000] }], width: 200, depth: 300 }));
  ed.modelChange(MF.placeDrawnFloor({ storey: L1.guid, points: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], kind: 'concrete', thickness: 200 }));
  const item = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/library/seed/range.item.json'), 'utf8'));
  ed.placeItem(item, { storey: L1.id, x: 4500, y: 2000, rot: 0, itemNumber: '1', quantity: 1 });
  const guids = () => ({ walls: walls().map((x) => x.guid), col: MC.readColumns(W())[0].guid, beam: MB.readBeams(W())[0].guid, floor: MF.readDrawnFloors(W())[0].guid, item: MV.placedItems(W())[0].guid });
  const G = guids(), all = [...G.walls, G.col, G.beam, G.floor, G.item];
  const lv = (g) => LV.readLevels(W()).find((l) => l.guid === g);
  ok(walls().length === 4 && MO.readOpenings(W()).length === 1, 'four walls and a door');

  console.log('== Keep the height in the building: Level 1 to Level 2');
  const n0 = ed.changes.length;
  ed.modelChange(RL.moveToLevel({ guids: all, level: L2.guid, keep: 'height' }), { label: 'Move to level' });
  ok(ed.changes.length === n0 + 1, 'ONE undo step for everything');
  const l2 = lv(L2.guid), l1 = lv(L1.guid);
  const w = walls();
  ok(w.every((x) => x.storey === l2.id), 'every wall is on Level 2 now', w.map((x) => x.storey));
  ok(w.every((x) => Math.abs(x.baseOffset - (l1.elevation - l2.elevation)) < 0.5), 'the wall base is 3000 below Level 2: the same place in the building', w[0].baseOffset);
  ok(w.every((x) => near(x.height, 2700, 1)), 'a wall keeps its height', w[0].height);
  ok(MO.readOpenings(W())[0] && MO.readOpenings(W())[0].storey === l2.id, 'the door went with its wall');
  const c = MC.readColumns(W())[0];
  ok(c.storey === l2.id && near(c.baseOffset, -3000, 1) && near(c.h, MC.readColumns(W())[0].h, 0.1), 'the column is on Level 2 and its base keeps its height', { s: c.storey, b: c.baseOffset, h: c.h });
  ok(MB.readBeams(W())[0].storey === l2.id, 'the beam is on Level 2');
  const f = MF.readDrawnFloors(W())[0];
  ok(f.storey === l2.id && near(f.offset, -3000, 1), 'the floor is on Level 2 and stays at its height', { s: f.storey, o: f.offset });
  const it = MV.placedItems(W())[0];
  ok(it.storey === l2.id && near(it.z, -3000, 1), 'the item is on Level 2 and stays at its height', { s: it.storey, z: it.z });
  ed.undo();
  ok(walls().every((x) => x.storey === l1.id) && MC.readColumns(W())[0].storey === l1.id && MV.placedItems(W())[0].storey === l1.id, 'one Undo puts everything back on Level 1');

  console.log('== Keep the offset: Level 1 to Level 3');
  ed.modelChange(RL.moveToLevel({ guids: all, level: L3.guid, keep: 'offset' }), { label: 'Move to level' });
  const l3 = lv(L3.guid);
  const w3 = walls();
  ok(w3.every((x) => x.storey === l3.id && near(x.baseOffset, 0, 0.5) && near(x.height, 2700, 1)), 'walls on Level 3 with offset 0, height 2700', w3.map((x) => [x.storey, x.baseOffset, x.height]));
  ok(near(MF.readDrawnFloors(W())[0].offset, 0, 0.5) && near(MV.placedItems(W())[0].z, 0, 0.5), 'the floor and the item keep their offset from the level');
  ed.undo();

  console.log('== A top that follows the level above');
  ed.modelChange(OPS.changeWall(e0.guid, { topLevel: L2.guid, topOffset: 0 }));
  ed.modelChange(RL.moveToLevel({ guids: [e0.guid], level: L2.guid, keep: 'offset' }), { label: 'Move to level' });
  const m = walls().find((x) => x.guid === e0.guid);
  ok(m.storey === l2.id && m.topLevel === L3.guid && near(m.height, 3000, 1), 'with offset kept, its top follows the level one up (Level 3)', { t: m.topLevel, h: m.height });
  ed.undo(); ed.undo();
  ed.modelChange(OPS.changeWall(e0.guid, { topLevel: L2.guid, topOffset: 0 }));
  ed.modelChange(RL.moveToLevel({ guids: [e0.guid], level: L3.guid, keep: 'offset' }), { label: 'Move to level' });
  const m2 = walls().find((x) => x.guid === e0.guid);
  ok(m2.storey === l3.id && !m2.topLevel && near(m2.height, 3000, 1), 'no level that far up: it keeps its height as a fixed height', { t: m2.topLevel, h: m2.height });
  ed.undo(); ed.undo();

  console.log('== Refusals and reasons');
  let r = null;
  try { RL.moveToLevel({ guids: [e0.guid], level: L1.guid, keep: 'height' })(ed); } catch (e) { r = e; }
  ok(r && r.key === 'relevel.err.nothing' && r.report.skipped[0].why === 'same', 'an element already on that level is named with the reason "same"', r && r.report);
  r = null;
  try { RL.moveToLevel({ guids: ['nope'], level: L2.guid })(ed); } catch (e) { r = e; }
  ok(r && r.report.skipped[0].why === 'none', 'an unknown id is named with the reason "none"');
  r = null;
  try { RL.moveToLevel({ guids: [e0.guid], level: 'x' })(ed); } catch (e) { r = e; }
  ok(r && r.key === 'relevel.err.nolevel', 'an unknown level is refused');
  const PIN = await imp('pin.js');
  ed.modelChange(PIN.setPinned([e0.guid], true));
  const res = RL.moveToLevel({ guids: [e0.guid, G.col], level: L2.guid, keep: 'height' });
  ed.modelChange(res, { label: 'Move to level' });
  ok(walls().find((x) => x.guid === e0.guid).storey === l1.id && MC.readColumns(W())[0].storey === l2.id, 'a pinned wall stays; the column next to it moves');
  ed.modelChange(PIN.setPinned([e0.guid], false));

  console.log('== Material');
  const mats = PM.readMaterials(W()), brick = mats.find((x) => x.id === 'material-brick');
  ok(!!brick, 'the project has a Brick veneer material');
  const out = ed.modelChange(RL.setMaterial({ guids: [G.col, G.beam, e0.guid], material: brick.id }), { label: 'Material' });
  const colNow = (guid) => { const ww = W(); const id = ww.productByGuid(guid), rel = ww.materialRel(id), d = rel && ww.api.GetLine(ww.mid, rel.def, false); return d && d.Name ? d.Name.value : null; };
  ok(colNow(G.col) === brick.name && colNow(G.beam) === brick.name, 'the column and the beam have the project material', [colNow(G.col), colNow(G.beam)]);
  ok(colNow(e0.guid) !== brick.name, 'a wall made of layers by its type keeps its layers (named in skipped)');
  let r2 = null;
  try { RL.setMaterial({ guids: [e0.guid], material: brick.id })(ed); } catch (e) { r2 = e; }
  ok(r2 && r2.report.skipped[0].why === 'layers', 'the reason for the wall is "layers"', r2 && r2.report);
  try { RL.setMaterial({ guids: [G.col], material: 'nope' })(ed); r2 = null; } catch (e) { r2 = e; }
  ok(r2 && r2.key === 'relevel.err.nomaterial', 'an unknown material is refused');
  ed.undo();
  ok(colNow(G.col) !== brick.name, 'one Undo takes the material back');

  console.log('== Stairs, ramps, railings and roof planes (resume)');
  ed.modelChange(RS.placeStair({ level: L1.guid, start: [1000, 500], angle: 0, kind: 'straight' }));
  ed.modelChange(RP.placeRamp({ storey: L1.guid, start: [0, 8000], angle: 0, width: 1200, rise: 300, mode: 'slope', slope: 12 }));
  ed.modelChange(RR.placeRailing({ level: L1.guid, points: [[2000, 2000], [4000, 2000]], height: 1000, kind: 'guard' }));
  ed.modelChange(RF.placeRoofPlane({ level: L1.guid, points: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], pitch: 20, base: 2700 }));
  const stG = RS.readStairs(W())[0].guid, rpG = RP.readRamps(W())[0].guid, rlG = RR.readRailings(W())[0].guid, rfG = RF.readRoofPlanes(W())[0].guid;
  const newG = [stG, rpG, rlG, rfG];
  const l2n = lv(L2.guid), l1n = lv(L1.guid);
  let rk = null;
  try { RL.moveToLevel({ guids: [stG, rpG], level: L2.guid, keep: 'height' })(ed); } catch (e) { rk = e; }
  ok(rk && rk.report.skipped.length === 2 && rk.report.skipped.every((x) => x.why === 'height'), 'a stair and a ramp cannot keep a height: named with the reason "height"', rk && rk.report);
  ok(RL.planMove(W(), { guids: [stG, rpG], level: L2.guid, keep: 'height' }).would.length === 0 && RL.planMove(W(), { guids: [stG, rpG, rlG, rfG], level: L2.guid, keep: 'offset' }).would.length === 4, 'the dry run says the same');
  const n1 = ed.changes.length;
  ed.modelChange(RL.moveToLevel({ guids: newG, level: L2.guid, keep: 'offset' }), { label: 'Move to level' });
  ok(ed.changes.length === n1 + 1, 'ONE undo step for the four');
  ok(RS.readStairs(W())[0].storey === l2n.id && RS.readStairs(W())[0].guid === stG, 'the stair is on Level 2 and keeps its GlobalId');
  ok(RP.readRamps(W())[0].storey === l2n.id && RP.readRamps(W())[0].guid === rpG, 'the ramp is on Level 2');
  const rl = RR.readRailings(W())[0];
  ok(rl.storey === l2n.id && rl.level === L2.guid && near(rl.base, 0, 0.5), 'the railing is on Level 2 and keeps its offset', { s: rl.storey, l: rl.level, b: rl.base });
  const rf = RF.readRoofPlanes(W())[0];
  ok(rf.level === L2.guid && rf.storey === lv(L3.guid).id && near(rf.base, 2700, 0.5) && rf.guid === rfG, 'the roof plane is of Level 2, held by Level 3, and keeps its base', { l: rf.level, s: rf.storey, b: rf.base });
  ed.undo();
  ok(RS.readStairs(W())[0].storey === l1n.id && RR.readRailings(W())[0].storey === l1n.id && RF.readRoofPlanes(W())[0].level === L1.guid, 'one Undo puts all four back on Level 1');
  ed.modelChange(RL.moveToLevel({ guids: [rlG, rfG], level: L2.guid, keep: 'height' }), { label: 'Move to level' });
  ok(near(RR.readRailings(W())[0].base, -3000, 0.5) && near(RF.readRoofPlanes(W())[0].base, -300, 0.5), 'keeping the height, the railing and roof plane base are measured from the new level', { r: RR.readRailings(W())[0].base, p: RF.readRoofPlanes(W())[0].base });
  ed.undo();

  console.log('== Sizes (resume)');
  const sz = (size, g) => SZ.planSize(W(), { guids: g, size });
  const door = MO.readOpenings(W())[0], col0 = MC.readColumns(W())[0], beam0 = MB.readBeams(W())[0], fl0 = MF.readDrawnFloors(W())[0];
  const p1 = sz({ width: 1000 }, [door.guid]);
  ok(p1.would.length === 1 && p1.would[0].after.width === 1000, 'the plan lists the door with its width before and after', p1);
  const n2 = ed.changes.length;
  ed.modelChange(SZ.setSizes({ guids: [door.guid, col0.guid, beam0.guid], size: { width: 450 } }), { label: 'Size' });
  ok(ed.changes.length === n2 + 1, 'ONE undo step for the sizes');
  ok(near(MO.readOpenings(W())[0].width, 450, 0.5) && near(MC.readColumns(W())[0].width, 450, 0.5) && near(MB.readBeams(W())[0].width, 450, 0.5) && MO.readOpenings(W())[0].guid === door.guid, 'door, column and beam have the width, ids kept');
  ed.undo();
  ok(near(MO.readOpenings(W())[0].width, door.width, 0.5), 'Undo takes the width back');
  const pw = sz({ thickness: 300 }, [e1.guid, fl0.guid]);
  ok(pw.skipped.length === 1 && /type/.test(pw.skipped[0].reason) && pw.would.length === 1 && pw.would[0].kind === 'floor', 'a typed wall is skipped (its thickness comes from its type); the floor can change', pw);
  ok(sz({ width: 500 }, [fl0.guid]).skipped[0].reason.includes('not a size'), 'a field the kind has not got is named');
  ok(sz({ width: 50 }, [door.guid]).would.length === 0 && sz({ width: 50 }, [door.guid]).skipped[0].reason.includes('least'), 'a size under the least Properties takes is refused with the reason');
  let re = null; try { sz({ width: 5 }, [door.guid]); } catch (e) { re = e; }
  ok(re && re.key === 'sizes.err.range', 'a size out of range is refused whole');
  let ze = null; try { SZ.planSize(W(), { guids: [door.guid], size: { foo: 5 } }); } catch (e) { ze = e; }
  ok(ze && ze.key === 'sizes.err.field', 'an unknown size name is refused');
  ed.modelChange(SZ.setSizes({ guids: [e1.guid], size: { height: 2400 } }), { label: 'Size' });
  ok(near(walls().find((x) => x.guid === e1.guid).height, 2400, 1), 'a wall height changes');
  ed.undo();

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
