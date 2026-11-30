/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --dome23draw` (0.12, DOME.28-DOME.30, lane draw), in Node on models made here:
 * framed floors (floor-frame.js), ceilings by outline and "fill the rooms", access hatches (hatch.js).
 */
import path from 'node:path';

export async function dome23drawMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js');
  const HT = await imp('hatch.js'), SH = await imp('slab-openings.js'), F = await imp('model-floors.js'), FF = await imp('floor-frame.js'), SL = await imp('model-slabs.js'), { ids } = await imp('ifc-util.js');
  async function building(h = 3000) {
    const text = N.newBuilding({ name: 'Dome23', levels: N.stackLevels(2, h, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-11-27T12:00:00Z') });
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, eng, levels: OPS.snapshotModel(ed).levels };
  }
  const run = (ed, op, label = 'x') => ed.modelChange(op, { label });
  const wr = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const key = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const walls = (ed, L1, x1, y1) => { const P = rect(0, 0, x1, y1); run(ed, OPS.drawWalls({ storey: L1, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', height: 3000, extSide: 'right' })); };
  const qto = (ed, id, set, name) => { const w = wr(ed), d = w.defNamed(id, set); if (!d) return null; for (const h of d.line.Quantities) { const l = w.api.GetLine(w.mid, h.value, false); if (l.Name.value === name) return Object.values(l).map((v) => v?.value).find((v) => typeof v === 'number' && v !== undefined && v !== l.expressID && v !== l.type) ?? null; } return null; };
  const sizeOf = async (ed, id) => {   // number of triangles cc-ifc draws for the element and its bounding height, m
    const e3 = await quiet(IfcModel.create)(WebIFC, null), m3 = await quiet((b) => e3.load(b))(ed.save());
    for (const b of m3.batches) for (let i = 0; i < b.elems.ids.length; i++) if (b.elems.ids[i] === id) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], P = b.positions, I = b.indices, t0 = b.elems.t0[i], tn = b.elems.tn[i]; for (let k = t0; k < t0 + tn; k++) for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) { const z = P[I[k * 3 + c] * 3 + a]; lo[a] = Math.min(lo[a], z); hi[a] = Math.max(hi[a], z); } const ext = lo.map((v, a) => hi[a] - v); return { tris: tn, thin: Math.min(...ext), ext }; }
    return null;
  };

  console.log('== DOME.30 (a): the joists, as plain geometry');
  {
    const L = FF.layout(rect(0, 0, 6000, 4000), [], { construction: 'framed', spacing: 400, direction: 0, sheathing: 18, width: 38 });
    ok(L.count === 11 && near(L.length, 11 * 6000, 1) && L.joists[0].a[1] === 19 && near(L.joists[10].a[1], 3981, 1e-6), 'a 6 x 4 m floor, joists along x at 400: the first against the edge, the last against the far edge: 11 of 6 m', [L.count, L.length]);
    const M = FF.layout(rect(0, 0, 6000, 4000), [], { construction: 'framed', spacing: 400, direction: 90, sheathing: 18, width: 38 });
    ok(M.count === 16 && near(M.length, 16 * 4000, 1), 'run the other way (90 degrees): 16 joists of 4 m', [M.count, M.length]);
    const H = FF.layout(rect(0, 0, 6000, 4000), [rect(2000, 1000, 3000, 3000)], { construction: 'framed', spacing: 400, direction: 0, sheathing: 18, width: 38 });
    ok(H.count > 11 && near(H.length, 11 * 6000 - 5 * 1000 - 0, 2000) && H.sheathingArea === 24e6 - 2e6, 'a hole cuts the joists across it into two pieces each, and comes off the sheathing area', [H.count, H.length, H.sheathingArea]);
    const Lc = FF.layout([[0, 0], [4000, 0], [4000, 4000], [2000, 4000], [2000, 2000], [0, 2000]], [], { construction: 'framed', spacing: 400, direction: 0, sheathing: 18, width: 38 });
    ok(Lc.length > 0 && Lc.joists.every((j) => j.b[0] > j.a[0]) && near(Lc.length, 6 * 4000 + 5 * 2000 + 0, 4500), 'an L-shaped outline: each joist stops at the outline', [Lc.count, Lc.length]);
    ok(FF.cleanFrame({ construction: 'slab' }) === null && FF.cleanFrame({ construction: 'framed', spacing: 10 }).spacing === FF.FRAME_DEFAULTS(false).spacing && FF.cleanFrame({ construction: 'framed', direction: -30 }).direction === 150, 'a frame that is not framed is null, a spacing under 100 mm falls back to the starting figure, a direction is kept within 0..180');
    ok(FF.shortSideDirection(rect(0, 0, 6000, 4000)) === 90 && FF.shortSideDirection(rect(0, 0, 4000, 6000)) === 0, 'by default the joists run across the shorter side');
    ok(near(FF.FRAME_DEFAULTS(false).spacing, 406.4) && FF.FRAME_DEFAULTS(true).spacing === 400, 'the starting spacing is 16 in, or 400 mm in metric');
  }

  console.log('== DOME.30 (a): a drawn floor, framed');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid, fr = { construction: 'framed', spacing: 400, direction: 0, sheathing: 18, width: 38, joists3d: false };
    const n0 = ed.changes.length;
    run(ed, F.placeDrawnFloor({ storey: L1, points: rect(0, 0, 6000, 4000), kind: 'wood', thickness: 253, frame: fr }));
    let f = F.readDrawnFloors(wr(ed))[0];
    ok(ed.changes.length === n0 + 1 && f.frame && f.frame.spacing === 400 && near(f.thickness, 253), 'placed in one undo step, the frame is read back', f.frame);
    const ps = wr(ed).readPset(f.id, FF.FRAME_PSET);
    ok(ps.Construction === 'framed' && near(Number(ps.JoistDepth) * wr(ed).unitMm, 235) && Number(ps.JoistCount) === 11 && near(Number(ps.JoistLength) * wr(ed).unitMm, 66000, 1), 'the property set holds depth 235, 11 joists, 66 m', ps);
    ok(qto(ed, f.id, FF.FRAME_QTO, 'JoistCount') === 11 && near(qto(ed, f.id, FF.FRAME_QTO, 'JoistLength'), 66000, 1) && near(qto(ed, f.id, FF.FRAME_QTO, 'SheathingArea'), 24, 1e-3), 'the quantity set counts 11 joists, 66 m (66,000 mm), 24 m² of sheathing', [qto(ed, f.id, FF.FRAME_QTO, 'JoistCount'), qto(ed, f.id, FF.FRAME_QTO, 'JoistLength')]);
    const s0 = await sizeOf(ed, f.id);
    ok(s0 && near(s0.thin, 0.253, 1e-3), 'its body is 253 mm thick in the drawn model (sheathing + joist zone)', s0);
    run(ed, F.changeDrawnFloor(f.guid, { frame: { ...fr, joists3d: true } }));
    const s1 = await sizeOf(ed, f.id);
    ok(s1 && s1.tris > s0.tris * 3 && near(s1.thin, 0.253, 1e-3), 'joists in 3D: each joist is its own solid (more faces), same height', [s0, s1]);
    run(ed, F.changeDrawnFloor(f.guid, { frame: { ...fr, spacing: 600 } }));
    f = F.readDrawnFloors(wr(ed))[0];
    ok(f.frame.spacing === 600 && qto(ed, f.id, FF.FRAME_QTO, 'JoistCount') === 8, 'spacing 600: 8 joists (read back and counted again)', qto(ed, f.id, FF.FRAME_QTO, 'JoistCount'));
    run(ed, F.addFloorOpening(f.guid, rect(2000, 1000, 3000, 3000)));
    ok(qto(ed, f.id, FF.FRAME_QTO, 'JoistCount') > 8, 'an opening cut in it: the joists across it are cut into pieces, counted again', qto(ed, f.id, FF.FRAME_QTO, 'JoistCount'));
    run(ed, F.changeDrawnFloor(f.guid, { frame: null }));
    f = F.readDrawnFloors(wr(ed))[0];
    ok(f.frame === null && wr(ed).readPset(f.id, FF.FRAME_PSET).Construction === 'concrete', 'back to a slab: no frame; the set says concrete');
    const s2 = await sizeOf(ed, f.id);
    ok(s2 && s2.tris < s1.tris, 'and the body is one slab again', [s1, s2]);
    ed.undo(); ed.undo();
    ok(F.readDrawnFloors(wr(ed))[0].frame?.spacing === 600, 'Undo steps back one change at a time');
  }

  console.log('== DOME.30 (a): a floor that follows its room, framed');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid;
    walls(ed, L1, 6000, 4000);
    const fr = { construction: 'framed', spacing: 400, direction: 0, sheathing: 18, width: 38, joists3d: false };
    run(ed, OPS.placeFloor({ storey: L1, seed: [3000, 2000], mode: 'room', kind: 'wood', thickness: 253, frame: fr }));
    let d = SL.readDerived(wr(ed)).floors[0];
    ok(d && d.frame && d.frame.spacing === 400 && d.mode === 'room', 'Floor tool with a frame: read back from the room floor', d);
    const cnt = () => qto(ed, d.id, FF.FRAME_QTO, 'JoistCount');
    ok(cnt() >= 9 && cnt() <= 11, 'its joists are counted inside the room (walls\' inner faces)', cnt());
    const c0 = cnt();
    run(ed, OPS.changeDerived([d.guid], { frame: { ...fr, spacing: 800 } }));
    ok(SL.readDerived(wr(ed)).floors[0].frame.spacing === 800 && cnt() < c0, 'Properties: spacing 800 gives fewer joists', [c0, cnt()]);
    run(ed, OPS.changeDerived([d.guid], { thickness: 300 }));
    ok(near(SL.readDerived(wr(ed)).floors[0].thickness, 300) && near(Number(wr(ed).readPset(d.id, FF.FRAME_PSET).JoistDepth) * wr(ed).unitMm, 282), 'joist depth follows the thickness (300 - 18 = 282)');
    run(ed, OPS.changeDerived([d.guid], { frame: null }));
    ok(SL.readDerived(wr(ed)).floors[0].frame === null, 'back to a slab');
  }

  console.log('== DOME.28: a ceiling by outline, and Fill the rooms');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid;
    walls(ed, L1, 6000, 4000);
    const P = [[500, 500], [3500, 500], [3500, 3500], [500, 3500]];
    const n0 = ed.changes.length;
    run(ed, OPS.placeCeiling({ storey: L1, mode: 'outline', points: P, height: 2400, thickness: 12.7 }));
    let c = SL.readDerived(wr(ed)).ceilings[0];
    ok(ed.changes.length === n0 + 1 && c && c.mode === 'outline' && c.points.length === 4 && near(c.height, 2400) && near(c.thickness, 12.7), 'a ceiling by outline in one undo step, its corners and height read back', c);
    ok(wr(ed).api.GetLine(wr(ed).mid, c.id, false).PredefinedType.value === 'CEILING', 'it is an IfcCovering CEILING');
    ok(near(qto(ed, c.id, 'Qto_CoveringBaseQuantities', 'GrossArea'), 9, 1e-3), 'its gross area is the outline: 9 m²', qto(ed, c.id, 'Qto_CoveringBaseQuantities', 'GrossArea'));
    const room = () => SL.readDerived(wr(ed)).spaces[0];
    const h = (r) => Number(qto(ed, r.id, 'Qto_SpaceBaseQuantities', 'Height'));
    ok(near(h(room()), 2400, 1), 'the room whose middle it covers is as tall as the ceiling (2400)', h(room()));
    run(ed, OPS.changeDerived([c.guid], { height: 2200 }));
    ok(near(SL.readDerived(wr(ed)).ceilings[0].height, 2200) && near(h(room()), 2200, 1), 'Properties: height 2200, the room follows');
    run(ed, OPS.changeDerived([c.guid], { points: [[500, 500], [5500, 500], [5500, 3500], [500, 3500]] }));
    c = SL.readDerived(wr(ed)).ceilings[0];
    ok(c.points[1][0] === 5500 && near(qto(ed, c.id, 'Qto_CoveringBaseQuantities', 'GrossArea'), 15, 1e-3), 'the outline drawn again (5 x 3 m): 15 m²', c.points);
    const bad = (pts) => { let k = ''; try { run(ed, OPS.placeCeiling({ storey: L1, mode: 'outline', points: pts, height: 2400, thickness: 12.7 })); } catch (e) { k = e.key || e.message; } return k; };
    ok(bad([[0, 0], [1000, 1000], [1000, 0], [0, 1000]]) === 'model.err.ce.shape' && bad([[0, 0], [1000, 0]]) === 'model.err.ce.shape', 'a crossing outline and two corners are refused (model.err.ce.shape)');
    const q = await (async () => { const z = SL.readDerived(wr(ed)); return z.ceilings.length; })();
    ok(q === 1, 'a refusal leaves no half-made ceiling');
    ed.undo(); ed.undo(); ed.undo();
    ok(SL.readDerived(wr(ed)).ceilings.length === 0, 'Undo takes the ceiling away');
    // fill the rooms
    run(ed, OPS.drawWalls({ storey: L1, segs: [{ a: [4000, 0], b: [4000, 4000] }], typeKey: 'int-2x4', height: 3000 }));
    ok(SL.readDerived(wr(ed)).spaces.length === 2, 'a partition makes two rooms');
    const n1 = ed.changes.length;
    run(ed, OPS.placeCeilings({ storey: L1, height: 2438.4, thickness: 12.7 }));
    let cs = SL.readDerived(wr(ed)).ceilings;
    ok(ed.changes.length === n1 + 1 && cs.length === 2 && cs.every((x) => x.mode === 'room' && near(x.height, 2438.4)), 'Fill the rooms: one ceiling per room, one undo step', cs.length);
    let again = ''; try { run(ed, OPS.placeCeilings({ storey: L1, height: 2400, thickness: 12.7 })); } catch (e) { again = e.key || e.message; }
    ok(again === 'model.err.ce.allhave', 'a second time: every room has one, refused in words (model.err.ce.allhave)', again);
    ed.undo();
    ok(SL.readDerived(wr(ed)).ceilings.length === 0, 'one Undo takes all of them away');
    ed.redo?.();
    ok(SL.readDerived(wr(ed)).ceilings.length === 2, 'Redo makes the same two');
    // a room that already has a ceiling is left alone
    ed.undo();
    run(ed, OPS.placeCeiling({ storey: L1, seed: [2000, 2000], mode: 'room', height: 2300, thickness: 12.7 }));
    run(ed, OPS.placeCeilings({ storey: L1, height: 2438.4, thickness: 12.7 }));
    cs = SL.readDerived(wr(ed)).ceilings;
    ok(cs.length === 2 && cs.filter((x) => near(x.height, 2300)).length === 1, 'a room that has a ceiling keeps it; only the other is filled', cs.map((x) => x.height));
    // copy a level with an outline ceiling keeps it
    const { ed: e2, levels: l2 } = await building();
    run(e2, OPS.placeCeiling({ storey: l2[0].guid, mode: 'outline', points: P, height: 2400, thickness: 12.7 }));
    ok(SL.readDerived(wr(e2)).ceilings[0].points.length === 4, 'a ceiling by outline needs no walls');
  }

  console.log('== DOME.29: an access hatch in a ceiling or a floor');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid;
    walls(ed, L1, 6000, 4000);
    run(ed, OPS.placeCeiling({ storey: L1, seed: [3000, 2000], mode: 'room', height: 2400, thickness: 12.7 }));
    const ceil = () => SL.readDerived(wr(ed)).ceilings[0];
    const net = () => qto(ed, ceil().id, 'Qto_CoveringBaseQuantities', 'NetArea');
    const gross = qto(ed, ceil().id, 'Qto_CoveringBaseQuantities', 'GrossArea');
    ok(HT.HATCH_START.width === 22 * 25.4 && HT.HATCH_START.length === 30 * 25.4, 'the starting size is 22 x 30 in');
    const n0 = ed.changes.length;
    run(ed, HT.placeHatch({ storey: L1, at: [2000, 2000], kind: 'ceiling' }));
    let h = HT.readHatches(wr(ed));
    ok(ed.changes.length === n0 + 1 && h.length === 1 && near(h[0].width, 558.8, 1e-6) && near(h[0].length, 762, 1e-6) && h[0].host === ceil().guid, 'one undo step: one hatch, 22 x 30 in, on the ceiling', h[0]);
    const line = wr(ed).api.GetLine(wr(ed).mid, h[0].id, false);
    ok(line.PredefinedType?.value === 'TRAPDOOR' || String(line.ObjectType?.value) === 'TRAPDOOR', 'an IfcDoor, TRAPDOOR (PredefinedType in IFC4, ObjectType in IFC2X3)', { pt: line.PredefinedType?.value, ot: line.ObjectType?.value });
    const cuts = SH.readShafts(wr(ed)).filter((x) => x.owner === h[0].guid);
    ok(cuts.length === 1 && cuts[0].kind === 'vertical' && cuts[0].host === ceil().guid && cuts[0].openings.length === 1, 'the ceiling is cut by one vertical opening owned by the hatch');
    ok(near(net(), gross - 0.5588 * 0.762, 1e-3), 'the ceiling\'s net area loses the hatch: ' + (gross - 0.5588 * 0.762).toFixed(3), [gross, net()]);
    const sz = await sizeOf(ed, h[0].id);
    ok(sz && sz.tris === 12 && near(sz.thin, 0.025, 1e-3), 'the panel is a flat leaf 25 mm thick', sz);
    ok(wr(ed).readPset(h[0].id, HT.HATCH_PSET).Host === ceil().guid, 'CadCraft_Hatch names its host');
    // refusals
    const why = (spec) => { try { run(ed, HT.placeHatch({ storey: L1, kind: 'ceiling', ...spec })); return ''; } catch (e) { return e.key || e.message; } };
    ok(why({ at: [100, 100] }) === 'model.err.hatch.fit', 'at the edge: it would run over (model.err.hatch.fit)');
    ok(why({ at: [9000, 9000] }) === 'model.err.hatch.host', 'away from any ceiling: nothing to cut (model.err.hatch.host)');
    ok(why({ at: [2100, 2050] }) === 'model.err.hatch.over', 'on another hatch (model.err.hatch.over)');
    ok(why({ at: [4000, 2000], width: 50 }) === 'model.err.hatch.size', 'a size of 50 mm (model.err.hatch.size)');
    ok(HT.readHatches(wr(ed)).length === 1, 'a refusal leaves nothing half made');
    // change: size, ladder
    run(ed, HT.changeHatch(h[0].guid, { width: 700, length: 900, ladder: true }));
    h = HT.readHatches(wr(ed));
    ok(near(h[0].width, 700) && h[0].ladder && near(net(), gross - 0.7 * 0.9, 1e-3), 'bigger, with a ladder: the cut follows (net area ' + (gross - 0.63).toFixed(3) + ')', [net()]);
    const sz2 = await sizeOf(ed, h[0].id);
    ok(sz2 && sz2.tris === 36, 'a ladder adds two rails above the panel', sz2);
    let moveErr = ''; try { run(ed, HT.changeHatch(h[0].guid, { at: [200, 200] })); } catch (e) { moveErr = e.key; }
    ok(moveErr === 'model.err.hatch.fit' && near(HT.readHatches(wr(ed))[0].x, 2000), 'moved over the edge: refused, it stays where it was', moveErr);
    run(ed, HT.changeHatch(h[0].guid, { at: [3500, 2000] }));
    ok(near(HT.readHatches(wr(ed))[0].x, 3500) && near(SH.readShafts(wr(ed)).find((x) => x.owner === h[0].guid).points[0][0], 3500 - 350, 1e-3), 'moved: panel and cut together');
    // follows its host: a lower ceiling moves the panel down
    const k0 = wr(ed).readPset(h[0].id, HT.HATCH_PSET).ShapeKey;
    run(ed, OPS.changeDerived([ceil().guid], { height: 2200 }));
    ok(wr(ed).readPset(h[0].id, HT.HATCH_PSET).ShapeKey !== k0, 'the ceiling is lowered: the panel is made again at the new height');
    // delete the ceiling: the hatch and its cut go
    const n1 = ed.changes.length;
    run(ed, OPS.removeElements({ derived: [ceil().guid] }));
    ok(SL.readDerived(wr(ed)).ceilings.length === 0 && HT.readHatches(wr(ed)).length === 0 && SH.readShafts(wr(ed)).filter((x) => x.owner).length === 0, 'deleting the ceiling takes the hatch and its cut with it, in the same undo step', [HT.readHatches(wr(ed)).length, ed.changes.length - n1]);
    ed.undo();
    ok(SL.readDerived(wr(ed)).ceilings.length === 1 && HT.readHatches(wr(ed)).length === 1, 'Undo brings both back');
    // removing the hatch alone gives the ceiling its area back
    run(ed, HT.removeHatches([HT.readHatches(wr(ed))[0].guid]));
    ok(HT.readHatches(wr(ed)).length === 0 && SH.readShafts(wr(ed)).length === 0 && near(net(), gross, 1e-3), 'Delete takes the panel and the cut; the ceiling\'s net area is whole again', net());
    // a floor hatch
    run(ed, OPS.placeFloor({ storey: L1, seed: [3000, 2000], mode: 'room', kind: 'wood', thickness: 250 }));
    run(ed, HT.placeHatch({ storey: L1, at: [1500, 1500], kind: 'floor' }));
    const hf = HT.readHatches(wr(ed));
    ok(hf.length === 1 && hf[0].hostKind === 'floor' && hf[0].host === SL.readDerived(wr(ed)).floors[0].guid, 'a hatch in a floor (a trap door to the level below)');
    ok(why({ at: [3000, 2500], kind: 'floor' }) === '' , 'a second one elsewhere in the floor');
    // a drawn floor and a ceiling by outline
    const { ed: e2, levels: l2 } = await building();
    run(e2, F.placeDrawnFloor({ storey: l2[0].guid, points: rect(0, 0, 4000, 3000), kind: 'wood', thickness: 250 }));
    run(e2, OPS.placeCeiling({ storey: l2[0].guid, mode: 'outline', points: rect(0, 0, 4000, 3000), height: 2400, thickness: 12.7 }));
    run(e2, HT.placeHatch({ storey: l2[0].guid, at: [2000, 1500], kind: 'ceiling', width: 600, length: 600 }));
    run(e2, HT.placeHatch({ storey: l2[0].guid, at: [1000, 1000], kind: 'floor', width: 600, length: 600 }));
    const hs = HT.readHatches(wr(e2));
    ok(hs.length === 2 && hs.some((x) => x.hostKind === 'ceiling') && hs.some((x) => x.hostKind === 'floor'), 'a hatch in a ceiling by outline and one in a drawn floor');
    // the old tools are not disturbed: a raised floor area still keeps its own cut
    const FA = await imp('floor-areas.js');
    run(e2, FA.placeFloorArea({ storey: l2[0].guid, points: rect(2500, 500, 3500, 1500), step: -200 }));
    ok(HT.readHatches(wr(e2)).length === 2 && SH.readShafts(wr(e2)).filter((x) => x.owner).length === 3, 'an area\'s cut and the hatches\' cuts live side by side (syncFloorAreas leaves hatch cuts alone)', SH.readShafts(wr(e2)).filter((x) => x.owner).length);
  }
  console.log(`dome23draw: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
