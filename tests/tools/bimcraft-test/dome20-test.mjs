/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --dome20` (0.12.1, DOME.20 and DOME.21), in Node on models made here: raised and sunk floor areas
 * (floor-areas.js), the cut stairs and ramps make in the floors above (headroom-cut.js, stair-ramp-cuts.js) on both kinds of
 * floor, and half walls (half-walls.js).
 */
import path from 'node:path';

export async function dome20Mode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js');
  const F = await imp('model-floors.js'), FA = await imp('floor-areas.js'), SH = await imp('slab-openings.js'), RP = await imp('model-ramps.js'), ST = await imp('res-stair.js');
  const HC = await imp('headroom-cut.js'), SRC = await imp('stair-ramp-cuts.js'), HW = await imp('half-walls.js'), W = await imp('model-walls.js'), { ids } = await imp('ifc-util.js');
  async function building(h = 3000) {
    const text = N.newBuilding({ name: 'Dome20', levels: N.stackLevels(2, h, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-11-26T12:00:00Z') });
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, eng, levels: OPS.snapshotModel(ed).levels };
  }
  const run = (ed, op, label = 'x') => ed.modelChange(op, { label });
  const wr = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const key = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
  /** The volume cc-ifc draws for these elements, m³ (openings cut). */
  async function volOf(ed, set) {
    const e3 = await quiet(IfcModel.create)(WebIFC, null), m3 = await quiet((b) => e3.load(b))(ed.save());
    let v = 0;
    for (const b of m3.batches) for (let i = 0; i < b.elems.ids.length; i++) if (set.has(b.elems.ids[i])) {
      let s6 = 0; const P = b.positions, I = b.indices, t0 = b.elems.t0[i], tn = b.elems.tn[i];
      for (let k = t0; k < t0 + tn; k++) { const a = I[k * 3] * 3, c = I[k * 3 + 1] * 3, d = I[k * 3 + 2] * 3; s6 += P[a] * (P[c + 1] * P[d + 2] - P[c + 2] * P[d + 1]) - P[a + 1] * (P[c] * P[d + 2] - P[c + 2] * P[d]) + P[a + 2] * (P[c] * P[d + 1] - P[c + 1] * P[d]); }
      v += s6 / 6;
    }
    return Math.abs(v);
  }
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const floorAt = (ed, g) => F.readDrawnFloors(wr(ed)).find((f) => f.guid === g);

  console.log('== DOME.20 (a): a sunk area on a floor by outline');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid;
    run(ed, F.placeDrawnFloor({ storey: L1, points: rect(0, 0, 6000, 5000), kind: 'concrete', thickness: 150 }));
    const host = F.readDrawnFloors(wr(ed))[0];
    ok(near(await volOf(ed, new Set([host.id])), 30 * 0.15, 1e-3), 'the floor alone: 4.5 m³');
    const n0 = ed.changes.length;
    run(ed, FA.placeFloorArea({ storey: L1, points: rect(1000, 1000, 3000, 2500), step: -300 }));
    let fs = F.readDrawnFloors(wr(ed)), a = fs.find((f) => f.fa);
    ok(ed.changes.length === n0 + 1 && fs.length === 2 && a && a.fa.host === host.guid && near(a.offset, -300) && near(a.thickness, 150), 'one undo step: a second floor, 300 under the floor, as thick', a);
    ok(near(await volOf(ed, new Set([host.id])), 27 * 0.15, 1e-3), 'the floor around it is cut: 27 m² x 0.15');
    ok(near(await volOf(ed, new Set([a.id])), 3 * 0.15 + (7000 - 4 * 25) * 25 * 300 / 1e9, 4e-3), 'its body is its slab and the pit sides, 300 high', await volOf(ed, new Set([a.id])));
    let s = SH.readShafts(wr(ed)).filter((x) => x.owner === a.guid);
    ok(s.length === 1 && s[0].kind === 'vertical' && s[0].openings.length === 1, 'the cut is one vertical opening owned by the area');
    const q = () => { const w = wr(ed), d = w.defNamed(host.id, 'Qto_SlabBaseQuantities'); let net = 0; for (const h of d.line.Quantities) { const l = w.api.GetLine(w.mid, h.value, false); if (l.Name.value === 'NetArea') net = Number(l.AreaValue.value); } return net; };
    ok(near(q(), 27, 1e-3), 'the floor\'s net area is 27 m²', q());
    // reshape
    const ME = await imp('model-floor-edit.js');
    run(ed, ME.reshapeDrawnFloor(a.guid, rect(1000, 1000, 4000, 2500)));
    ok(near(await volOf(ed, new Set([host.id])), 25.5 * 0.15, 1e-3) && near(q(), 25.5, 1e-3), 'reshaped to 3 x 1.5: the cut and the net area follow');
    run(ed, ME.reshapeDrawnFloor(a.guid, rect(4000, 1000, 8000, 2500)));
    ok(near(await volOf(ed, new Set([host.id])), 27 * 0.15, 1e-3) && near(q(), 27, 1e-3), 'reshaped past the floor edge: only what lies on the floor is cut (2 x 1.5)', [await volOf(ed, new Set([host.id])), q()]);
    ed.undo();
    ed.undo();
    // move
    const MM = await imp('model-modify.js');
    run(ed, MM.moveElements([{ guid: a.guid, dx: 1000, dy: 1000 }]));
    a = floorAt(ed, a.guid);
    s = SH.readShafts(wr(ed)).filter((x) => x.owner === a.guid);
    ok(near(a.points[0][0], 2000, 0.1) && s[0].points.some((p) => near(p[0], 2000, 0.1) && near(p[1], 2000, 0.1)), 'moved: the cut moves with it');
    // raised, then the host's surface moves
    run(ed, FA.changeFloorArea(a.guid, { step: 300 }));
    a = floorAt(ed, a.guid);
    ok(near(a.offset, 300) && F.edgeBands(a).length === 1 && near(F.edgeBands(a)[0][0], -150) && near(F.edgeBands(a)[0][1], 150), 'made raised 300: sides from the floor\'s underside to the area\'s', F.edgeBands(a));
    run(ed, F.changeDrawnFloor(host.guid, { offset: 100 }));
    a = floorAt(ed, a.guid);
    ok(near(a.offset, 400) && near(a.fa.hostTop, 100), 'the floor raised 100: the area keeps its 300 step', a.offset);
    ok(key(() => run(ed, FA.placeFloorArea({ storey: L1, points: rect(2500, 2500, 5900, 4900), step: -100 }))) === 'model.err.fa.overlap' || key(() => run(ed, FA.placeFloorArea({ storey: L1, points: rect(3000, 2200, 5900, 4900), step: -100 }))) === 'model.err.fa.overlap', 'an area over another area\'s edge: refused');
    ok(key(() => run(ed, FA.placeFloorArea({ storey: L1, points: rect(8000, 0, 9000, 1000), step: -100 }))) === 'model.err.fa.nohost', 'an area on no floor: refused');
    // an area inside the area is cut from the area
    run(ed, FA.placeFloorArea({ storey: L1, points: rect(a.points[0][0] + 200, a.points[0][1] + 200, a.points[0][0] + 900, a.points[0][1] + 900), step: -150 }));
    const inner = F.readDrawnFloors(wr(ed)).find((f) => f.fa && f.fa.host === a.guid);
    ok(inner && near(inner.offset, 250), 'an area drawn inside an area is cut from that one');
    run(ed, F.removeDrawnFloors([inner.guid]));
    // delete
    run(ed, F.removeDrawnFloors([a.guid]));
    ok(F.readDrawnFloors(wr(ed)).length === 1 && !SH.readShafts(wr(ed)).length && near(await volOf(ed, new Set([host.id])), 30 * 0.15, 1e-3) && near(q(), 30, 1e-3), 'the area deleted: the floor is whole again, no cut left');
    ed.undo();
    ok(F.readDrawnFloors(wr(ed)).length === 2 && SH.readShafts(wr(ed)).length === 1 && near(await volOf(ed, new Set([host.id])), 28 * 0.15 + 0, 0.5), 'undo: the area and its cut are back');
  }

  console.log('== DOME.20 (a): an area on a floor that follows a room');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid;
    run(ed, OPS.drawWallPath({ guids: [], storey: L1, points: [...rect(0, 0, 6000, 5000), [0, 0]], typeKey: 'ext-2x6', height: 0, topLevel: levels[1].guid }));
    run(ed, OPS.placeFloor({ storey: L1, seed: [3000, 2500], mode: 'room', kind: 'wood' }));
    const snap = OPS.snapshotModel(ed), fl = snap.derived.floors[0];
    const v0 = await volOf(ed, new Set([fl.id]));
    run(ed, FA.placeFloorArea({ storey: L1, points: rect(1000, 1000, 3000, 2500), step: -200 }));
    const a = F.readDrawnFloors(wr(ed)).find((f) => f.fa);
    ok(a && a.fa.host === fl.guid && near(a.thickness, fl.thickness, 0.01), 'drawn on the room\'s floor, as thick', a);
    ok(near(v0 - await volOf(ed, new Set([fl.id])), 3 * fl.thickness / 1000, 2e-3), 'that floor is cut by 3 m²');
  }

  console.log('== DOME.20 (b): a stair cuts a floor by outline above it (it did not before)');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid, L2 = levels[1].guid;
    run(ed, ST.placeStair({ level: L1, start: [500, 1000], angle: 0, kind: 'straight', width: 1000 }));
    const wells = () => HC.cutsOfOwner(wr(ed), 'CadCraft_StairWell', 'Stair', null);
    ok(wells().length === 0, 'no floor above yet: no well');
    run(ed, F.placeDrawnFloor({ storey: L2, points: rect(0, 0, 6000, 3000), kind: 'concrete', thickness: 200 }));
    const host = F.readDrawnFloors(wr(ed))[0];
    ok(wells().length === 1 && wells()[0].host === host.id, 'a floor drawn above afterwards is cut', wells());
    const v1 = await volOf(ed, new Set([host.id]));
    ok(v1 < 18 * 0.2 - 0.1, 'and cc-ifc draws the hole (' + v1.toFixed(3) + ' of 3.6 m³)');
    const idWell = wells()[0].id;
    run(ed, F.placeDrawnFloor({ storey: L1, points: rect(8000, 0, 9000, 1000) }));
    ok(wells()[0].id === idWell, 'an unrelated change leaves the well as it is');
    const st = ST.readStairs(wr(ed))[0];
    run(ed, ST.changeStair(st.guid, { width: 1400 }));
    const wp = wells()[0].points, ys = wp.map((p) => p[1]);
    ok(wells().length === 1 && near(Math.max(...ys) - Math.min(...ys), 1400, 1), 'a wider stair: a wider well', ys);
    run(ed, ST.changeStair(st.guid, { well: false }));
    ok(wells().length === 0 && near(await volOf(ed, new Set([host.id])), 3.6, 1e-3), '"Cut the floor above" off: the floor is whole');
    run(ed, ST.changeStair(st.guid, { well: true }));
    run(ed, F.removeDrawnFloors([host.guid]));
    ok(wells().length === 0, 'the floor deleted: its well goes with it');
    ed.undo();
    ok(wells().length === 1, 'undo: floor and well back');
    run(ed, ST.removeStairs([st.guid]));
    ok(wells().length === 0 && near(await volOf(ed, new Set([host.id])), 3.6, 1e-3), 'the stair deleted: the floor is whole');
  }

  console.log('== DOME.20 (b): a ramp cuts the floor above where the headroom is less than the typed figure');
  for (const kind of ['outline', 'room']) {
    const { ed, levels } = await building();
    const L1 = levels[0].guid, L2 = levels[1].guid;
    if (kind === 'room') {
      run(ed, OPS.drawWallPath({ guids: [], storey: L2, points: [...rect(-500, -2000, 45000, 4000), [-500, -2000]], typeKey: 'ext-2x6', height: 2500 }));
      run(ed, OPS.placeFloor({ storey: L2, seed: [3000, 0], mode: 'room', kind: 'concrete' }));
    } else run(ed, F.placeDrawnFloor({ storey: L2, points: rect(-500, -2000, 45000, 4000), kind: 'concrete', thickness: 200 }));
    const hostId = kind === 'room' ? OPS.snapshotModel(ed).derived.floors[0].id : F.readDrawnFloors(wr(ed))[0].id;
    const th = kind === 'room' ? OPS.snapshotModel(ed).derived.floors[0].thickness : 200;
    const cuts = () => HC.cutsOfOwner(wr(ed), SRC.RAMPCUT_PSET, 'Ramp', null);
    const v0 = await volOf(ed, new Set([hostId]));
    run(ed, RP.placeRamp({ storey: L1, start: [0, 0], angle: 0, width: 1200, topLevel: L2, mode: 'slope', slope: 12, cut: true, headroom: 2100 }));
    const r = RP.readRamps(wr(ed))[0], L = RP.rampLayout(r, r.riseUsed);
    // by hand: the surface reaches (3000 - th) - 2100; the cut runs from there to the top of the ramp
    const zNeed = 3000 - th - 2100;
    let s0 = null; for (const p of L.pieces) if (s0 === null && p.z1 > zNeed) s0 = p.z0 >= zNeed ? p.s0 : p.s0 + (p.s1 - p.s0) * (zNeed - p.z0) / (p.z1 - p.z0);
    let c = cuts();
    const xs = () => cuts()[0].points.map((p) => p[0]);
    ok(r.cut && c.length === 1 && c[0].host === hostId && near(Math.min(...xs()), s0, 1) && near(Math.max(...xs()), L.run, 1), kind + ': one cut, from ' + Math.round(s0) + ' mm along the ramp to its top ' + Math.round(L.run), c.map((x) => x.points));
    ok(near(v0 - await volOf(ed, new Set([hostId])), (L.run - s0) * 1200 * th / 1e9, 5e-3), kind + ': cc-ifc takes exactly that out');
    run(ed, RP.changeRamp(r.guid, { headroom: 2400 }));
    ok(Math.min(...xs()) < s0 - 100, kind + ': more headroom: the cut starts sooner');
    run(ed, RP.changeRamp(r.guid, { headroom: 2100, width: 1800 }));
    ok(near(Math.max(...cuts()[0].points.map((p) => p[1])), 900, 1), kind + ': wider: so is the cut');
    run(ed, RP.changeRamp(r.guid, { cut: false }));
    ok(cuts().length === 0 && near(await volOf(ed, new Set([hostId])), v0, 1e-3), kind + ': the box off: whole again');
    run(ed, RP.changeRamp(r.guid, { cut: true }));
    const MM = await imp('model-modify.js');
    run(ed, MM.moveElements([{ guid: r.guid, dx: 500, dy: 0 }]));
    ok(cuts().length === 1 && near(Math.min(...xs()), s0 + 500 + 0, 700), kind + ': moved: the cut moves');
    run(ed, RP.removeRamps([r.guid]));
    ok(cuts().length === 0 && near(await volOf(ed, new Set([hostId])), v0, 1e-3), kind + ': the ramp deleted: no cut left');
    run(ed, RP.placeRamp({ storey: L1, start: [10000, 2500], angle: 0, width: 1000, rise: 300, mode: 'slope', slope: 12, cut: true, headroom: 2100 }));
    ok(cuts().length === 0, kind + ': a low ramp with headroom to spare cuts nothing');
    run(ed, RP.placeRamp({ storey: L1, start: [0, 0], angle: 0, width: 1200, topLevel: L2, mode: 'slope', slope: 12 }));
    ok(cuts().length === 0, kind + ': a ramp written without the box (an add-on\'s, an older file\'s) cuts nothing');
  }
  { // curved, more than half a turn of cut
    const { ed, levels } = await building();
    run(ed, F.placeDrawnFloor({ storey: levels[1].guid, points: rect(-9000, -9000, 9000, 9000), thickness: 200 }));
    run(ed, RP.placeRamp({ storey: levels[0].guid, shape: 'curved', start: [0, 0], angle: 0, radius: 6000, width: 1200, dir: 'ccw', topLevel: levels[1].guid, slope: 12, cut: true, headroom: 2100 }));
    const c = HC.cutsOfOwner(wr(ed), SRC.RAMPCUT_PSET, 'Ramp', null);
    ok(c.length >= 1 && c.every((x) => x.points.every((p) => { const d = Math.hypot(...p); return d > 5390 && d < 6610; })), 'curved ramp: the cut keeps to its ring (' + c.length + ' opening(s))', c.length);
    const host = F.readDrawnFloors(wr(ed))[0];
    ok(await volOf(ed, new Set([host.id])) < 324 * 0.2 - 1, 'cc-ifc cuts it');

  }

  console.log('== DOME.21: half walls');
  {
    const { ed, levels } = await building();
    const L1 = levels[0].guid;
    run(ed, OPS.drawWallPath({ guids: [], storey: L1, points: [...rect(0, 0, 6000, 4000), [0, 0]], typeKey: 'ext-2x6', height: 0, topLevel: levels[1].guid }));
    const rooms = () => OPS.snapshotModel(ed).derived.spaces.length;
    const roomArea = () => OPS.loopsOf(ed, levels[0].id).rooms.map((r) => r.area);
    const a0 = roomArea();
    ok(rooms() === 1 && a0.length === 1, 'one room');
    const n0 = ed.changes.length;
    run(ed, HW.placeHalfWall({ level: L1, points: [[3000, 0], [3000, 4000]], height: 1000, thickness: 150 }));
    let ws = W.readWalls(wr(ed)), h = ws.filter((x) => x.half);
    ok(ed.changes.length === n0 + 1 && h.length === 1 && near(h[0].height, 1000, 0.1) && near(h[0].t, 150, 0.1), 'one undo step: a real wall, 1000 high, 150 thick', h.map((x) => [x.height, x.t]));
    ok(rooms() === 1 && roomArea().length === 1 && near(roomArea()[0], a0[0], 1), 'it does not split the room');
    const caps = HW.readCaps(wr(ed));
    ok(caps.length === 1 && caps[0].wall === h[0].guid, 'its cap is on it');
    ok(near(await volOf(ed, new Set([caps[0].id])), (4000 * (150 + 38.1) * 38.1) / 1e9, 3e-3), 'the cap: its length x (thickness + overhangs) x 1.5"', await volOf(ed, new Set([caps[0].id])));
    const sch = OPS.snapshotModel(ed).walls.filter((x) => x.half);
    ok(sch.length === 1, 'it is in the walls the schedule reads');
    const txt = new TextDecoder().decode(ed.save());
    ok(/'CadCraft_HalfWall'/.test(txt) && /IFCCOVERING\([^;]*\.MOLDING\.\)/.test(txt) && ids(ed.api, ed.mid, 'IFCWALL').length === 5, 'IFC: an IfcWall with CadCraft_HalfWall, an IfcCovering cap');
    run(ed, HW.changeHalfWall(h[0].guid, { bounds: true }));
    ok(rooms() === 2 && roomArea().length === 2, '"Bounds rooms" on: two rooms');
    run(ed, HW.changeHalfWall(h[0].guid, { bounds: false }));
    ok(rooms() === 1, 'off again: one room');
    run(ed, OPS.changeWall(h[0].guid, { height: 1200 }));
    ok(HW.readCaps(wr(ed)).length === 1, 'height changed through the wall\'s own boxes: one cap still');
    run(ed, HW.changeHalfWall(h[0].guid, { cap: false }));
    ok(HW.readCaps(wr(ed)).length === 0, 'cap off: gone');
    run(ed, HW.changeHalfWall(h[0].guid, { cap: true }));
    run(ed, OPS.removeElements({ walls: [h[0].guid] }));
    ok(!W.readWalls(wr(ed)).some((x) => x.half) && HW.readCaps(wr(ed)).length === 0, 'deleted with its cap');
    run(ed, HW.placeHalfWall({ level: L1, points: [[6000, 4000], [8000, 4000], [8000, 6000]], height: 900, thickness: 114.3 }));
    h = W.readWalls(wr(ed)).filter((x) => x.half);
    ok(h.length === 2 && h[0].half.run === h[1].half.run && h.some((x) => x.joinOff.a || x.joinOff.b) && rooms() === 1, 'a path from the building\'s corner: two stretches of one run, square where it meets the tall wall, the room unharmed', [h.map((x) => x.joinOff), rooms()]);
    ok(key(() => run(ed, HW.placeHalfWall({ level: L1, points: [[1, 1]] }))) === 'res.err.rail', 'one point: refused');
  }

  console.log('== the Design checks read an area as one floor, and take a half wall as a guard');
  for (const step of [-800, 800]) {
    const DR = await imp('design-read.js'), DC = await imp('design-checks.js');
    const { ed, levels } = await building();
    run(ed, F.placeDrawnFloor({ storey: levels[0].guid, points: rect(0, 0, 8000, 6000), thickness: 150 }));
    run(ed, FA.placeFloorArea({ storey: levels[0].guid, points: rect(2000, 2000, 5000, 4000), step }));
    const read = () => DR.readDesignInput(ed), edges = (i) => DC.runDesignChecks(i).findings.filter((f) => f.group === 'edges');
    const e1 = edges(read());
    ok(read().slabs.length === 2 && e1.length === 1 && near(e1[0].figures.find((x) => x.id === 'openLength').value, 10000, 1), step + ': two floors read, one unguarded edge of 10 m', [read().slabs.length, e1.length]);
    const a = F.readDrawnFloors(wr(ed)).find((f) => f.fa);
    run(ed, HW.placeHalfWall({ level: levels[0].guid, points: [...a.points, a.points[0]], base: Math.max(a.offset, a.fa.hostTop), height: 1100 }));
    ok(edges(read()).length === 0, step + ': a half wall 1100 high round it: nothing found');
  }

  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
