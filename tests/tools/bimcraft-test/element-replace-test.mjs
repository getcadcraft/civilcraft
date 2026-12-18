/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-replace-test.mjs: Replace (0.16 FX.1326) on a real IFC model, DOM-free:   node bin/test-bimcraft.mjs --replace
 * A 6000 mm wall with a door, then doors and windows replaced by other types and kinds; many at once is ONE undo step; refusals change nothing;
 * Redo keeps the GlobalIds; a furniture piece keeps its place and rotation.
 */
import path from 'node:path';

export async function replaceMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, n = 0;
  const ok = (cond, label, detail = '') => { n++; if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.6) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const MO = await import(path.join(APP, 'model-openings.js'));
  const ER = await import(path.join(APP, 'element-replace.js'));
  const FAM = await import(path.join(APP, 'family-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Replace', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'rp.ifc', now: new Date('2026-12-16T12:00:00Z') })));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  const ops = () => MO.readOpenings(W());
  const byGuid = (g) => ops().find((o) => o.guid === g);
  const center = (o) => o.offset + o.width / 2;
  const throwsWith = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(String(e.key || e.message)); } };
  const state = () => JSON.stringify(ops().map((o) => [o.guid, o.kind, o.typeKey, o.wall, Math.round(o.offset), Math.round(o.width), Math.round(o.height), Math.round(o.sill)]).sort());

  console.log('== a 6000 mm wall with three doors');
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }], typeKey: 'int-100', height: 2700 }));
  const wall = MW.readWalls(W())[0];
  const place = (typeKey, offset, width, height, sill) => { const r = ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey, offset, width, height, sill })); return [...r.made.keys()][0]; };
  const d1 = place('door-single', 500, 900, 2032), d2 = place('door-single', 2500, 900, 2032), d3 = place('door-double', 4000, 1500, 2032);
  ok(ops().length === 3 && ops().every((o) => o.kind === 'door'), 'three doors', ops().length);
  const before = state();

  console.log('== door → window → door keeps the wall, the center and the width');
  const c0 = center(byGuid(d1));
  let n0 = ed.changes.length;
  let r = ed.modelChange(ER.replaceOpenings([d1], { kind: 'window', typeKey: 'win-fixed' }), { label: 'Replace' });
  const w1 = byGuid(r.replaced[0].to);
  ok(ed.changes.length === n0 + 1 && w1 && w1.kind === 'window' && w1.typeKey === 'win-fixed', 'one undo step; a window stands where the door was');
  ok(!byGuid(d1) && ops().length === 3, 'the door is gone, the opening count is the same (3)');
  ok(w1.wallGuid === wall.guid && near(center(w1), c0) && near(w1.width, 900), 'same wall, same center, same width (900)', { c: center(w1), w: w1.width });
  ok(near(w1.height, 1219.2) && near(w1.sill, 812.8), 'height = the smaller of the door and the window default (48 in), sill = the window default (32 in)', { h: w1.height, s: w1.sill });
  r = ed.modelChange(ER.replaceOpenings([w1.guid], { kind: 'door', typeKey: 'door-single' }));
  const d1b = byGuid(r.replaced[0].to);
  ok(d1b.kind === 'door' && d1b.wallGuid === wall.guid && near(center(d1b), c0) && near(d1b.width, 900), 'window → door: same wall, center and width');
  ok(near(d1b.sill, wall.baseOffset || 0) && near(d1b.height, 2032), 'window → door: sill = the wall base, height = the door default (80 in)', { s: d1b.sill, h: d1b.height });

  console.log('== a width the type does not allow takes the type\'s own size, the center stays');
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 8000], b: [8000, 8000] }], typeKey: 'int-100', height: 2700 }));
  const wall3 = MW.readWalls(W()).find((x) => Math.abs(x.a[1] - 8000) < 1);
  const q = ed.modelChange(OPS.placeOpening({ wall: wall3.guid, typeKey: 'door-single', offset: 3550, width: 900, height: 2032 })).made.keys().next().value;
  r = ed.modelChange(ER.replaceOpenings([q], { kind: 'door', typeKey: 'door-garage' }));
  const g = byGuid(r.replaced[0].to);
  ok(near(g.width, 16 * 12 * 25.4) && near(center(g), 4000), 'a garage door is its own 4877 wide (900 is under 40 % of it), on the same center (4000)', { w: g.width, c: center(g) });
  ed.undo();

  console.log('== many at once: one undo step, undo restores the exact model');
  const s0 = state(), cnt0 = ops().length; n0 = ed.changes.length;
  r = ed.modelChange(ER.replaceOpenings([d1b.guid, d2], { kind: 'window', typeKey: 'win-picture' }));
  ok(ed.changes.length === n0 + 1 && r.replaced.length === 2 && ops().filter((o) => o.kind === 'window').length === 2 && ops().length === cnt0, 'two doors became two windows in ONE step');
  const newGuids = r.replaced.map((x) => x.to);
  ed.undo();
  ok(state() === s0 && ed.changes.length === n0, 'undo: the model reads exactly as before (guids, types, places, sizes)');
  ed.redo();
  ok(JSON.stringify(ops().filter((o) => o.kind === 'window').map((o) => o.guid).sort()) === JSON.stringify([...newGuids].sort()), 'redo keeps the GlobalIds of the new windows');
  ed.undo();

  console.log('== a plain wall opening, and door → opening');
  r = ed.modelChange(ER.replaceOpenings([d3], { kind: 'opening' }));
  ok(ops().length === cnt0 - 1 && r.replaced[0].kind === 'opening' && near(r.replaced[0].width, 1500), 'a door becomes a wall opening of the same width; the door count drops by one');
  ed.undo();

  console.log('== refusals change nothing');
  const s1 = state(); n0 = ed.changes.length;
  ok(throwsWith(() => ed.modelChange(ER.replaceOpenings([d3], { kind: 'door', typeKey: 'nope' })), /opentype/), 'an unknown type is refused: model.err.opentype');
  ok(throwsWith(() => ed.modelChange(ER.replaceOpenings(['no-such-guid'], { kind: 'window' })), /noopening/), 'a guid that is not there: model.err.noopening');
  ok(throwsWith(() => ed.modelChange(ER.replaceOpenings([d3], { kind: 'door', typeKey: 'door-garage' })), /nofit|replaceoverlap/), 'a garage door in a 6000 wall between two doors is refused (it overlaps)');
  ok(state() === s1 && ed.changes.length === n0, 'after the refusals the model is as before and no step was made');
  // overlap: a 300 mm door is under 40 % of a single door (914): the type's own width is used and it would reach the neighbor opening
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 5000], b: [3000, 5000] }], typeKey: 'int-100', height: 2700 }));
  const wall2 = MW.readWalls(W()).find((x) => Math.abs(x.a[1] - 5000) < 1);
  const p1 = ed.modelChange(OPS.placeOpening({ wall: wall2.guid, typeKey: 'door-single', offset: 400, width: 300, height: 2032 })).made.keys().next().value;
  ed.modelChange(OPS.placeOpening({ wall: wall2.guid, typeKey: 'door-single', offset: 900, width: 900, height: 2032 }));
  const s2 = state(); n0 = ed.changes.length;
  ok(throwsWith(() => ed.modelChange(ER.replaceOpenings([p1], { kind: 'door', typeKey: 'door-single' })), /replaceoverlap/), 'a type whose own width reaches the neighbor opening is refused: model.err.replaceoverlap');
  ok(state() === s2 && ed.changes.length === n0, 'and nothing changed, no step made');

  console.log('== targetSize, pure');
  const wl = { len: 3000, height: 2700, baseOffset: 0 };
  const t1 = ER.targetSize({ kind: 'door', offset: 100, width: 900, height: 2032, sill: 0 }, wl, 'window', MO.WINDOW_TYPES[0]);
  ok(near(t1.offset, 100) && near(t1.width, 900) && near(t1.height, 1219.2) && near(t1.sill, 812.8), 'door → window numbers');
  const t2 = ER.targetSize({ kind: 'window', offset: 100, width: 900, height: 1200, sill: 2000 }, { ...wl, height: 2400 }, 'window', MO.WINDOW_TYPES[2]);
  ok(t2.sill - 0 + t2.height <= 2400 + 0.5, 'a head stays under the wall top');
  ok(throwsWith(() => ER.targetSize({ kind: 'door', offset: 0, width: 900, height: 2000, sill: 0 }, { len: 800, height: 2700, baseOffset: 0 }, 'door', MO.DOOR_TYPES[0]), /nofit/), 'wider than the wall: model.err.nofit');

  console.log('== furniture keeps place and rotation');
  const f = ed.modelChange(FAM.placeFamily({ storey: L1.guid, family: 'fam-table', x: 2000, y: 3000, rot: 30 }));
  const fg = [...f.made.keys()][0];
  const fel = () => FAM.readFamilyElements(W());
  const e0 = fel().find((e) => e.guid === fg);
  n0 = ed.changes.length;
  const fr = ed.modelChange(ER.replaceFurniture([fg], 'fam-sofa'));
  const e1 = fel().find((e) => e.guid === fr.replaced[0].to);
  ok(ed.changes.length === n0 + 1 && e1 && e1.family === 'fam-sofa' && !fel().some((e) => e.guid === fg), 'a table became a sofa in one step; the table is gone');
  ok(near(e1.x, e0.x) && near(e1.y, e0.y) && near(e1.rot, e0.rot, 0.01) && e1.storey === e0.storey, 'same place, same rotation, same level', { x: e1.x, y: e1.y, rot: e1.rot });
  ed.undo();
  ok(fel().some((e) => e.guid === fg && e.family === 'fam-table') && !fel().some((e) => e.family === 'fam-sofa'), 'undo gives the table back');
  ed.redo();
  ok(fel().some((e) => e.guid === fr.replaced[0].to), 'redo keeps the sofa\'s GlobalId');
  ok(throwsWith(() => ed.modelChange(ER.replaceFurniture([fr.replaced[0].to], 'fam-nope')), /opentype/), 'a family that is not a starter furniture family is refused');

  console.log('\n' + (n - bad) + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
