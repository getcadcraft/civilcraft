/* SPDX-License-Identifier: Apache-2.0 */
/**
 * The model half of `node bin/test-bimcraft.mjs --falls` (0.14 MW.152), run by floor-falls-test.mjs: the covering on a floor by
 * outline (floor-falls-model.js), what follows it, undo, save and reopen, the schedule row.
 */
import path from 'node:path';

export async function fallsModel({ APP, WebIFC, IfcModel, quiet, ok, near }) {
  const imp = (f) => import(path.join(APP, f));
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js');
  const F = await imp('model-floors.js'), FM = await imp('floor-falls-model.js'), ME = await imp('model-floor-edit.js'), QS = await imp('quantity-schedules.js'), { ids } = await imp('ifc-util.js');
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const wr = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  async function load(bytes) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    const model = await quiet((b) => eng.load(b))(bytes);
    return { eng, model, ed: new IfcEditor(WebIFC, eng) };
  }
  /** The volume and top of what the 3D view draws for these elements (m³, m). */
  async function drawn(ed, set) {
    const { model } = await load(ed.save());
    let v = 0;
    for (const b of model.batches) for (let i = 0; i < b.elems.ids.length; i++) if (set.has(b.elems.ids[i])) {
      const P = b.positions, I = b.indices;
      for (let k = b.elems.t0[i]; k < b.elems.t0[i] + b.elems.tn[i]; k++) { const a = I[k * 3] * 3, c = I[k * 3 + 1] * 3, d = I[k * 3 + 2] * 3; v += (P[a] * (P[c + 1] * P[d + 2] - P[c + 2] * P[d + 1]) - P[a + 1] * (P[c] * P[d + 2] - P[c + 2] * P[d]) + P[a + 2] * (P[c] * P[d + 1] - P[c + 1] * P[d])) / 6; }
    }
    return v;
  }
  const key = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };

  console.log('== MW.152 (f): the covering on a floor');
  const text = N.newBuilding({ name: 'Falls', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-07T12:00:00Z') });
  const { ed } = await load(new TextEncoder().encode(text));
  const levels = OPS.snapshotModel(ed).levels, L1 = levels[0].guid;
  const run = (op) => ed.modelChange(op, { label: 'x' });
  const undo = () => ed.undo();
  run(F.placeDrawnFloor({ storey: L1, points: rect(0, 0, 2400, 1800), kind: 'concrete', thickness: 150 }));
  const floor = () => F.readDrawnFloors(wr(ed))[0];
  const g = floor().guid;
  const falls = () => FM.readFalls(wr(ed));
  ok(falls().length === 0, 'a floor without falls has no covering');
  const slabBefore = await drawn(ed, new Set([floor().id]));
  run(FM.setFalls(g, { drains: [{ kind: 'point', at: [1200, 900] }] }));
  let x = falls()[0];
  ok(falls().length === 1 && x.host === g && near(x.falls.fall, 0.0125, 1e-9) && near(x.falls.least, 20) && near(x.falls.limit, 100) && near(x.falls.drains[0].at[0], 1200), 'one covering with its pset', x);
  const l = ed.api.GetLine(ed.mid, x.id, false);
  ok(String(l.PredefinedType?.value) === 'FLOORING' && x.storey === floor().storey, 'IfcCovering FLOORING in the floor\'s level');
  const stats = FM.fallsOf(floor(), x.falls).stats;
  const v = await drawn(ed, new Set([x.id]));
  ok(near(v, stats.volume / 1e9, 1e-5), 'the 3D body has the finish\'s volume', [v, stats.volume / 1e9]);
  ok(near(await drawn(ed, new Set([floor().id])), slabBefore, 1e-9), 'the floor itself is untouched');
  let q = QS.floorFallsInputs(wr(ed));
  ok(q.length === 1 && q[0].points === 1 && q[0].channels === 0 && near(q[0].thickest, 38.75) && near(q[0].atDrain, 20) && near(q[0].area, 4.32e6, 1), 'the schedule row', q);
  undo(); ok(falls().length === 0 && ids(ed.api, ed.mid, 'IFCCOVERING').length === 0, 'one Undo takes it away');
  ed.redo(); ok(falls().length === 1 && falls()[0].guid === x.guid, 'Redo brings the same element back');

  console.log('== MW.152 (g): it follows its floor');
  run(F.changeDrawnFloor(g, { offset: 100 }));
  const { model: mz } = await load(ed.save());
  /** The heights (the viewer's up is y) of an element's triangles in one loaded model. */
  const heights = (id) => { const out = []; for (const b of mz.batches) for (let i = 0; i < b.elems.ids.length; i++) if (b.elems.ids[i] === id) for (let k = b.elems.t0[i]; k < b.elems.t0[i] + b.elems.tn[i]; k++) for (let c = 0; c < 3; c++) out.push(b.positions[b.indices[k * 3 + c] * 3 + 1]); return out; };
  const slabY = heights(floor().id), finY = heights(falls()[0].id);
  ok(near(Math.min(...finY), Math.max(...slabY), 1e-4) && near(Math.max(...finY) - Math.min(...finY), 0.03875, 1e-4), 'the floor raised 100: the finish sits on its top, 38.75 at the highest', [Math.min(...finY), Math.max(...slabY), Math.max(...finY)]);
  run(F.changeDrawnFloor(g, { offset: 0 }));
  run(ME.reshapeDrawnFloor(g, [[0, 0], [3000, 0], [2400, 1800], [0, 1800]]));
  x = falls()[0];
  let st = FM.fallsOf(floor(), x.falls).stats;
  ok(x.falls.drains.length === 1 && near(x.falls.drains[0].at[0], 1200) && near(st.thickest, 20 + Math.hypot(1800, 900) / 80, 0.01), 'a corner moved: the finish follows, the drain stays', st);
  ok(near(await drawn(ed, new Set([x.id])), st.volume / 1e9, 1e-5), 'and its body is written again');
  undo(); ok(near(FM.fallsOf(floor(), falls()[0].falls).stats.thickest, 38.75), 'one Undo: floor and finish back');
  run(OPS.op((w) => { F.shiftDrawnFloor(w, F.readDrawnFloors(w)[0], 5000, 1000); return {}; }));
  ok(near(falls()[0].falls.drains[0].at[0], 6200) && near(falls()[0].falls.drains[0].at[1], 1900), 'a moved floor takes its drain with it', falls()[0].falls.drains);
  undo();
  run(OPS.op((w) => { F.xformDrawnFloor(w, F.readDrawnFloors(w)[0], (p) => [-p[1], p[0]]); return {}; }));
  ok(near(falls()[0].falls.drains[0].at[0], -900) && near(falls()[0].falls.drains[0].at[1], 1200), 'a turned floor too', falls()[0].falls.drains);
  undo();
  run(FM.setFalls(g, { drains: [{ kind: 'point', at: [600, 900] }, { kind: 'point', at: [1800, 900] }] }));
  run(F.addFloorOpening(g, rect(1600, 700, 2000, 1100)));
  ok(falls()[0].falls.drains.length === 1 && near(falls()[0].falls.drains[0].at[0], 600), 'an opening over a drain drops that drain', falls()[0].falls.drains);
  ok(near(FM.fallsOf(floor(), falls()[0].falls).stats.area, 4.32e6 - 160000, 1), 'and the finish is cut');
  undo(); undo();
  ok(falls()[0].falls.drains.length === 1, 'back to one drain');
  run(ME.reshapeDrawnFloor(g, rect(0, 0, 1000, 1800)));
  ok(falls().length === 0, 'the last drain left off the floor: the finish goes');
  undo(); ok(falls().length === 1, 'one Undo: it is back');
  run(F.removeDrawnFloors([g]));
  ok(F.readDrawnFloors(wr(ed)).length === 0 && ids(ed.api, ed.mid, 'IFCCOVERING').length === 0, 'delete the floor: the finish goes too');
  undo(); ok(falls().length === 1 && F.readDrawnFloors(wr(ed)).length === 1, 'one Undo: both back');

  console.log('== MW.152 (h): refusals, remove, save and reopen');
  ok(key(() => run(FM.setFalls(g, { drains: [{ kind: 'point', at: [9000, 900] }] }))) === 'model.err.falls.drain', 'a drain off the floor is refused');
  ok(key(() => run(FM.setFalls(g, { ...falls()[0].falls, fall: 0.5 }))) === 'model.err.falls.fall' && key(() => run(FM.setFalls(g, { ...falls()[0].falls, least: 1 }))) === 'model.err.falls.least', 'fall and least out of range');
  run(FM.setFalls(g, { ...falls()[0].falls, fall: 0.02, limit: 30, drains: [{ kind: 'channel', a: [0, 0], b: [0, 1800] }] }));
  const again = await load(ed.save());
  const back = FM.readFalls(wr(again.ed))[0];
  ok(back && back.falls.fall === 0.02 && near(back.falls.limit, 30) && back.falls.drains[0].kind === 'channel' && near(back.falls.drains[0].b[1], 1800), 'reopened: drains, fall and limit are back', back);
  const bf = F.readDrawnFloors(wr(again.ed))[0];
  ok(near(await drawn(again.ed, new Set([back.id])), FM.fallsOf(bf, back.falls).stats.volume / 1e9, 1e-5) && near(FM.fallsOf(bf, back.falls).stats.thickest, 20 + 2400 * 0.02), 'and the sloped top');
  run(FM.setFalls(g, null));
  ok(falls().length === 0 && ids(ed.api, ed.mid, 'IFCCOVERING').length === 0 && F.readDrawnFloors(wr(ed)).length === 1, 'falls taken off: the floor stays');
  ok(QS.floorFallsInputs(wr(ed)).length === 0, 'and the schedule is empty');

  console.log('== MW.892 (i): heights you set on a floor');
  run(F.placeDrawnFloor({ storey: L1, points: rect(0, 0, 6000, 4000), kind: 'concrete', thickness: 150 }));
  const hg = F.readDrawnFloors(wr(ed)).find((x) => x.points[1][0] === 6000).guid;
  const hfloor = () => F.readDrawnFloors(wr(ed)).find((x) => x.guid === hg);
  const hs = () => FM.readFalls(wr(ed)).find((x) => x.host === hg);
  const H0 = { mode: 'heights', edge: 60, points: [{ p: [3000, 2000], h: 20 }], corners: [], lines: [] };
  run(FM.setFalls(hg, H0));
  let hx = hs();
  ok(hx && hx.falls.mode === 'heights' && near(hx.falls.edge, 60) && hx.falls.points.length === 1 && near(hx.falls.points[0].h, 20), 'heights record written and read', hx?.falls);
  let hst = FM.fallsOf(hfloor(), hx.falls).stats;
  ok(near(hst.thinnest, 20) && near(hst.thickest, 60) && Math.abs(hst.volume / (24e6 * 140 / 3) - 1) < 0.005, 'thinnest 20, thickest 60, the worked volume', hst);
  ok(near(await drawn(ed, new Set([hx.id])), hst.volume / 1e9, 1e-5), 'the 3D body has that volume');
  ok(key(() => run(FM.setFalls(hg, { ...hx.falls, points: [{ p: [3000, 2000], h: 5 }] }))) === 'model.err.heights.below', 'a height under least is refused');
  run(FM.setFalls(hg, { ...hx.falls, points: [...hx.falls.points, { p: [1500, 2000], h: 100 }, { p: [4500, 2000], h: 100 }], lines: [{ a: 'p1', b: 'p2' }] }));
  hx = hs();
  ok(hx.falls.points.length === 3 && hx.falls.lines.length === 1 && hx.falls.lines[0].a === 'p1', 'points and a fold line');
  undo();
  ok(hs().falls.points.length === 1 && hs().falls.lines.length === 0, 'one Undo: that step only');
  ed.redo();
  run(FM.setFalls(hg, { ...hs().falls, corners: [80, null, null, null] }));
  ok(hs().falls.corners[0] === 80 && near(FM.fallsOf(hfloor(), hs().falls).stats.thickest, 100), 'a corner height of 80 is kept (thickest is the 100 points)');
  run(FM.setFalls(hg, { ...hs().falls, drains: [{ kind: 'point', at: [500, 500] }] }));
  run(FM.setFalls(hg, { ...hs().falls, mode: 'drains' }));
  hx = hs();
  ok(hx.falls.mode !== 'heights' && hx.falls.points.length === 3 && hx.falls.drains.length === 1 && hx.falls.corners[0] === 80, 'switched to drains: the heights entries are kept', hx.falls);
  run(FM.setFalls(hg, { ...hx.falls, mode: 'heights' }));
  ok(hs().falls.mode === 'heights' && hs().falls.drains.length === 1, 'and back: the drains are kept too');

  console.log('== MW.892 (j): it follows the floor; save and reopen');
  const pts0 = hs().falls.points.map((q) => q.p);
  run(OPS.op((w) => { F.shiftDrawnFloor(w, F.readDrawnFloors(w).find((x) => x.guid === hg), 5000, 1000); return {}; }));
  ok(hs().falls.points.every((q, i) => near(q.p[0], pts0[i][0] + 5000, 0.01) && near(q.p[1], pts0[i][1] + 1000, 0.01)) && hs().falls.lines.length === 1, 'a moved floor takes points and lines with it', hs().falls.points);
  undo();
  run(OPS.op((w) => { F.xformDrawnFloor(w, F.readDrawnFloors(w).find((x) => x.guid === hg), (p) => [-p[1], p[0]]); return {}; }));
  ok(hs().falls.points.length === 3 && near(hs().falls.points[0].p[0], -2000) && near(hs().falls.points[0].p[1], 3000) && hs().falls.lines.length === 1 && hs().falls.corners.filter((c) => c === 80).length === 1, 'a turned floor too, corner heights follow their corners', hs().falls);
  undo();
  run(ME.reshapeDrawnFloor(hg, rect(0, 0, 4000, 4000)));
  ok(hs().falls.points.length === 2 && hs().falls.lines.length === 0 && near(hs().falls.points[0].p[0], 3000), 'stretched in: the point outside goes with its fold line', hs().falls);
  undo();
  ok(hs().falls.points.length === 3 && hs().falls.lines.length === 1, 'one Undo: all back');
  run(ME.reshapeDrawnFloor(hg, [[0, 0], [3000, 0], [6000, 0], [6000, 4000], [0, 4000]]));
  ok(hs().falls.corners.length === 5 && hs().falls.corners[0] === 80 && Number.isFinite(hs().falls.corners[1]) && hs().falls.corners[1] >= 20 && hs().falls.corners[1] <= 100 && hs().falls.corners[2] === null, 'a new corner: corner heights follow the count', hs().falls.corners);
  undo();
  const reopened = await load(ed.save());
  const rb = FM.readFalls(wr(reopened.ed)).find((x) => x.host === hg);
  ok(rb && rb.falls.mode === 'heights' && rb.falls.points.length === 3 && rb.falls.lines.length === 1 && rb.falls.lines[0].b === 'p2' && rb.falls.corners[0] === 80 && near(rb.falls.edge, 60) && rb.falls.drains.length === 1, 'reopened: points, corners, lines, edge and the kept drains', rb?.falls);
  const rfl = F.readDrawnFloors(wr(reopened.ed)).find((x) => x.guid === hg);
  ok(near(await drawn(reopened.ed, new Set([rb.id])), FM.fallsOf(rfl, rb.falls).stats.volume / 1e9, 1e-5), 'and the body');
  const sched = QS.floorFallsInputs(wr(ed)).find((q) => q.heightPoints === 3);
  ok(sched && sched.points === 0 && near(sched.thickest, 100) && near(sched.atDrain, 20), 'the schedule row reads the same stats', sched);
  run(FM.setFalls(hg, null));
  ok(!hs(), 'taken off: the finish goes');
}
