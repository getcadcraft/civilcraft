// SPDX-License-Identifier: Apache-2.0
/**
 * Cutting solids (MW.375, lane 1). node bin/test-bimcraft.mjs --cutters
 * A 150 mm wall 4 m long, 3 m high, on a floor. The volume is read from the engine's own mesh of the element (the carving the viewer
 * shows), not from the file's stated quantities. Hand values are beside each check.
 */
import path from 'node:path';

export async function cuttersMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const SO = await import(path.join(APP, 'spaces-ops.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const CM = await import(path.join(APP, 'cutters-model.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  let bad = 0, good = 0;
  const ok = (cond, label, d = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); };
  const rel = (a, b, e = 0.01) => Math.abs(a - b) <= e * Math.abs(b);

  const text = N.newBuilding({ name: 'Cutters', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-12-11T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0].guid;
  ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: MW.typeAt('int-2x4', 150), height: 3000 }));
  snap = OPS.snapshotModel(ed);
  const wall = snap.walls[0];
  const mw = () => new ModelWriter(ed.W, ed.api, ed.mid);
  // the mesh volume of one element in the file's length unit cubed (signed tetrahedra; the same unit before and after, so only ratios are used)
  const vol = (id) => {
    let v = 0;
    ed.api.StreamAllMeshes(ed.mid, (mesh) => {
      if (mesh.expressID !== id) return;
      for (let g = 0; g < mesh.geometries.size(); g++) {
        const geo = ed.api.GetGeometry(ed.mid, mesh.geometries.get(g).geometryExpressID), V = ed.api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), I = ed.api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
        const P = (i) => [V[i * 6], V[i * 6 + 1], V[i * 6 + 2]];
        for (let t = 0; t < I.length; t += 3) { const a = P(I[t]), b = P(I[t + 1]), c = P(I[t + 2]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
        geo.delete();
      }
    });
    return Math.abs(v);
  };
  const cutters = () => CM.readCutters(mw());
  const V0 = vol(wall.id), MM3 = 1e9;   // the engine's mesh is in mm: m³ = mm³ / 1e9
  const took = () => (V0 - vol(wall.id)) / MM3;
  const only = (guid) => cutters().find((x) => x.guid === guid);
  console.log('== The wall'); ok(rel(V0 / MM3, 4 * 0.15 * 3, 0.02), 'wall mesh volume 4 × 0.15 × 3 = 1.8 m³ (' + V0 / MM3 + ')');
  // Turned -90° about X, the solid's width stays along the wall, its depth becomes height (z) and its own height runs across the wall (+y). The wall's faces are y = ±75.

  console.log('== A recess: 600 wide, 300 high, 260 deep, from the face at y = -200 up to y = 60 → 135 inside the wall, not through');
  ed.modelChange(SO.placeCutterOp({ shape: 'box', width: 600, depth: 300, height: 260, storey: L1, origin: [2000, -200, 1000], angles: [-90, 0, 0] }));
  let c = cutters()[0];
  ok(c && c.openings.length === 1, 'one cutter, one cut element', cutters().length);
  ok(rel(took(), 0.6 * 0.3 * 0.135, 0.01), 'the wall loses 0.6 × 0.3 × 0.135 = 0.0243 m³ (' + took() + ')');
  const g1 = c.guid;

  console.log('== Move along the wall, resize');
  ed.modelChange(SO.changeCutterOp(g1, { origin: [3000, -200, 1000] }));
  ok(rel(took(), 0.0243, 0.01), 'moved 1 m along the wall: still 0.0243 m³ (' + took() + ')');
  ed.modelChange(SO.changeCutterOp(g1, { height: 400 }));
  ok(rel(took(), 0.6 * 0.3 * 0.15, 0.01), 'height 400: the recess reaches through: 0.027 m³ (' + took() + ')');

  console.log('== Tilted 30° about the vertical, through the wall');
  // the section square to the solid's axis is 600 × 300 = 0.18 m²; its axis leaves y at cos 30°; the slab is 150 thick: 0.18 × 0.15 / cos 30° = 0.031177 m³
  ed.modelChange(SO.changeCutterOp(g1, { origin: [3000, -700, 1000], height: 1400, angles: [-90, 0, 30] }));
  ok(rel(took(), 0.18 * 0.15 / Math.cos(Math.PI / 6), 0.01), 'tilted: 0.18 × 0.15 / cos 30° = 0.03118 m³ (' + took() + ')');

  console.log('== Touch rule and a picked set');
  ed.modelChange(SO.changeCutterOp(g1, { origin: [3000, -700, 1000], height: 1400, angles: [-90, 0, 0], targets: ['no-such-guid'] }));
  ok(took() < 1e-6 && cutters()[0].openings.length === 0, 'a picked set that does not name the wall: no cut');
  ed.modelChange(SO.changeCutterOp(g1, { targets: [wall.guid] }));
  ok(rel(took(), 0.027, 0.01), 'the wall picked: cut (' + took() + ')');
  ed.modelChange(SO.changeCutterOp(g1, { targets: 'all', origin: [3000, -700, 6000] }));
  ok(took() < 1e-6, 'moved clear of everything (6 m up): touches nothing, the wall is whole');
  ed.modelChange(SO.changeCutterOp(g1, { origin: [3000, -700, 1000] }));

  console.log('== A cylinder and an outline');
  ed.modelChange(SO.removeCuttersOp([g1]));
  ok(cutters().length === 0 && rel(vol(wall.id), V0, 1e-9), 'delete: the wall is whole');
  // a 200 diameter cylinder across the wall: π × 0.1² × 0.15 = 0.0047124 m³ (the engine's circle is a polygon: 1 % allowed)
  ed.modelChange(SO.placeCutterOp({ shape: 'cylinder', diameter: 200, height: 600, storey: L1, origin: [1000, -300, 1200], angles: [-90, 0, 0] }));
  ok(rel(took(), Math.PI * 0.01 * 0.15, 0.01), 'cylinder 200 across: π × 0.1² × 0.15 = 0.004712 m³ (' + took() + ')');
  const g2 = cutters()[0].guid;
  ed.modelChange(SO.removeCuttersOp([g2]));
  // an L outline: 400 × 400 square less a 200 × 200 bite = 120000 mm² = 0.12 m²; through the 150 wall: 0.018 m³
  ed.modelChange(SO.placeCutterOp({ shape: 'outline', points: [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], height: 600, storey: L1, origin: [1000, -300, 1000], angles: [-90, 0, 0] }));
  ok(rel(took(), 0.12 * 0.15, 0.01), 'L outline 0.12 m² through: 0.018 m³ (' + took() + ')');
  const g3 = cutters()[0].guid;

  console.log('== Undo, redo, a reload, a bad outline');
  const before = took();
  ed.undo(); ok(cutters().length === 0 && took() < 1e-6, 'undo: the cutter and its cut are gone together');
  ed.redo(); ok(cutters().length === 1 && rel(took(), before, 1e-6), 'redo: back');
  let threw = false; try { ed.modelChange(SO.placeCutterOp({ shape: 'outline', points: [[0, 0], [10, 10]], height: 100, storey: L1, origin: [0, 0, 0], angles: [0, 0, 0] })); } catch (e) { threw = true; }
  ok(threw || cutters().length === 1, 'a two-point outline is refused');
  console.log('== One cylinder through a floor and a wall together');
  ed.modelChange(SO.removeCuttersOp([g3]));
  const MF = await import(path.join(APP, 'model-floors.js'));
  ed.modelChange(MF.placeDrawnFloor({ storey: L1, points: [[3500, -1000], [5500, -1000], [5500, 1000], [3500, 1000]], kind: 'concrete', thickness: 200 }));
  const fl = MF.readDrawnFloors(mw())[0], F0 = vol(fl.id), W1 = vol(wall.id);
  // vertical, 200 across, 1 m long from 0.5 m below the level, at x = 3800 (over the wall's end), y = 0: floor z -200..0 loses the whole disc: π × 0.1² × 0.2 = 0.006283 m³
  ed.modelChange(SO.placeCutterOp({ shape: 'cylinder', diameter: 200, height: 1000, storey: L1, origin: [3800, 0, -500], angles: [0, 0, 0] }));
  const cc = cutters()[0];
  ok(cc.openings.length === 2, 'two elements cut: the floor and the wall (' + cc.openings.length + ')', cc.openings.length);
  ok(rel((F0 - vol(fl.id)) / MM3, Math.PI * 0.01 * 0.2, 0.02), 'the floor loses π × 0.1² × 0.2 = 0.006283 m³ (' + (F0 - vol(fl.id)) / MM3 + ')');
  ok((W1 - vol(wall.id)) / MM3 > 1e-4, 'and the wall loses a notch (' + (W1 - vol(wall.id)) / MM3 + ')');
  ed.modelChange(SO.removeCuttersOp([cc.guid]));
  ok(rel(vol(fl.id), F0, 1e-9) && rel(vol(wall.id), W1, 1e-9), 'delete: both whole again');
  ed.modelChange(SO.placeCutterOp({ shape: 'outline', points: [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], height: 600, storey: L1, origin: [1000, -300, 1000], angles: [-90, 0, 0] }));
  const bytes = ed.save ? ed.save() : null;
  if (bytes) {
    const e2 = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => e2.load(b))(bytes);
    const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(ed2.W, ed2.api, ed2.mid), r = CM.readCutters(w2);
    ok(r.length === 1 && r[0].shape === 'outline' && r[0].points.length === 6 && r[0].openings.length === 1 && Math.abs(r[0].angles[0] + 90) < 1e-6, 'saved and loaded again: the same cutter, its outline, its angles and its cut');
  } else ok(false, 'the editor has no save() to reload from');
  void g3;

  console.log('== The wall\'s stated quantity is reduced, and given back');
  const CD = () => CM.cutVolumes(mw(), [wall.id]).get(wall.id);
  ed.modelChange(SO.removeCuttersOp(cutters().map((x) => x.guid)));
  ok(!CD(), 'no cutter: nothing taken off');
  const net = () => { const w = mw(), d = w.defNamed(wall.id, 'Qto_WallBaseQuantities'); for (const h of d.line.Quantities) { const q = w.api.GetLine(w.mid, h.value, false); if (q.Name.value === 'NetVolume') return Number(q.VolumeValue.value ?? q.VolumeValue); } return null; };
  const n0 = net();
  ed.modelChange(SO.placeCutterOp({ shape: 'box', width: 600, depth: 300, height: 260, storey: L1, origin: [2000, -200, 1000], angles: [-90, 0, 0] }));
  ok(rel(CD()?.cut, 0.0243, 0.01) && rel(n0 - net(), 0.0243, 0.02), 'recess: NetVolume down by 0.0243 m³ (' + n0 + ' → ' + net() + ')');
  ok(rel(cutters()[0].openings[0].volume, 0.0243, 0.01), 'the cutter states what it takes out of the wall');
  const out = ed.save(), text2 = new TextDecoder().decode(out);
  ok(/IFCOPENINGELEMENT/.test(text2) && /IFCRELVOIDSELEMENT/.test(text2) && /CadCraft_Cutter/.test(text2), 'IFC out: an opening element, its void relation and our property set');
  ed.modelChange(SO.removeCuttersOp([cutters()[0].guid]));
  ok(!CD() && rel(net(), n0, 1e-6), 'deleted: the stated volume is back (' + net() + ')');

  console.log('== Areas: a through cut takes area off, a recess none');
  const side = () => { const w = mw(), d = w.defNamed(wall.id, 'Qto_WallBaseQuantities'); for (const h of d.line.Quantities) { const q = w.api.GetLine(w.mid, h.value, false); if (q.Name.value === 'NetSideArea') return Number(q.AreaValue.value ?? q.AreaValue); } return null; };
  const a0 = side();
  ed.modelChange(SO.placeCutterOp({ shape: 'box', width: 600, depth: 300, height: 260, storey: L1, origin: [2000, -200, 1000], angles: [-90, 0, 0] }));
  ok(rel(side(), a0, 1e-6) && !(CD()?.area > 0), 'recess: NetSideArea unchanged (' + side() + ')');
  ed.modelChange(SO.changeCutterOp(cutters()[0].guid, { height: 400 }));
  ok(rel(a0 - side(), 0.18, 0.01) && rel(CD().area, 0.18, 0.01), 'through: NetSideArea down by 0.6 × 0.3 = 0.18 m² (' + a0 + ' → ' + side() + ')');
  ed.modelChange(SO.removeCuttersOp([cutters()[0].guid]));
  ok(rel(side(), a0, 1e-6), 'deleted: the area is back (' + side() + ')');

  console.log('== The Sleeve preset sizes');
  ok(CM.sleeveSize({ shape: 'cylinder', diameter: 100 }).diameter === 150, 'a 100 pipe + 25 round it = 150');
  const sr = CM.sleeveSize({ shape: 'box', width: 350, depth: 250 }, 25);
  ok(sr.width === 400 && sr.depth === 300, 'a 350 × 250 duct + 25 = 400 × 300');

  console.log('== A roof plane');
  const RP = await import(path.join(APP, 'res-roofplane.js'));
  ed.modelChange(RP.placeRoofPlane({ level: L1, points: [[8000, -2000], [12000, -2000], [12000, 2000], [8000, 2000]], pitch: 0, base: 3000, thickness: 200 }));
  const roof = CM.candidatesOf(mw()).filter((x) => x.kind === 'roof');
  ok(roof.length >= 1, 'the roof is something a cutter can cut', roof.length);
  const RV = () => CM.candidatesOf(mw()).filter((x) => x.kind === 'roof').reduce((a, x) => a + CM.volumeOf(mw(), x.id), 0);
  const R0 = RV();
  ed.modelChange(SO.placeCutterOp({ shape: 'box', width: 500, depth: 500, height: 4000, storey: L1, origin: [10000, 0, 2000], angles: [0, 0, 0] }));
  ok(rel(R0 - RV(), 0.5 * 0.5 * 0.2, 0.02), 'a 500 square hole through the 200 roof: 0.05 m³ (' + (R0 - RV()) + ')');
  ed.modelChange(SO.removeCuttersOp(cutters().map((x) => x.guid)));
  ok(rel(RV(), R0, 1e-6), 'deleted: the roof is whole');

  console.log('== A mass: Cut, Keep inside, Add');
  const MO = await import(path.join(APP, 'mass-options.js'));
  ed.modelChange(MO.addMassOption({ name: 'M', pts: [[20000, 0], [30000, 0], [30000, 10000], [20000, 10000]], floors: 2, floorHeight: 3000 }));
  const mass = CM.massesOf(mw())[0], MV = () => CM.volumeOf(mw(), mass.id);
  ok(rel(MV(), 600, 0.001), 'the mass is 10 × 10 × 6 = 600 m³ (' + MV() + ')');
  // a 4 × 4 × 8 box centred on the corner (20000, 0): 2 × 2 × 6 = 24 m³ of it lies in the mass, 128 − 24 = 104 outside
  const z = 0 - (await import(path.join(APP, 'model-levels.js'))).readLevels(mw())[0].elevation;
  ed.modelChange(SO.placeCutterOp({ shape: 'box', width: 4000, depth: 4000, height: 8000, storey: L1, origin: [20000, 0, z - 1000], angles: [0, 0, 0] }));
  const gm = cutters()[0].guid;
  ok(rel(MV(), 576, 0.001), 'Cut: 600 − 24 = 576 m³ (' + MV() + ')');
  ed.modelChange(SO.changeCutterOp(gm, { mode: 'keep' }));
  ok(rel(MV(), 24, 0.001), 'Keep inside: 24 m³ (' + MV() + ')');
  ok(rel(cutters()[0].massChanges[0]?.delta, -576, 0.001), 'and the cutter says −576 m³', cutters()[0].massChanges);
  ed.modelChange(SO.changeCutterOp(gm, { mode: 'add' }));
  ok(rel(MV(), 704, 0.001), 'Add: 600 + 104 = 704 m³ (' + MV() + ')');
  {
    const e2 = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => e2.load(b))(ed.save());
    const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(ed2.W, ed2.api, ed2.mid), r = CM.readCutters(w2);
    ok(r.length === 1 && r[0].mode === 'add' && rel(CM.volumeOf(w2, CM.massesOf(w2)[0].id), 704, 0.001), 'saved and opened again: Add mode and 704 m³');
  }
  ed.modelChange(SO.removeCuttersOp([gm]));
  ok(rel(MV(), 600, 0.001), 'deleted: 600 m³ again (' + MV() + ')');
  ed.undo(); ok(rel(MV(), 704, 0.001), 'undo: joined again (' + MV() + ')');
  ed.redo(); ok(rel(MV(), 600, 0.001), 'redo: whole (' + MV() + ')');
  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
