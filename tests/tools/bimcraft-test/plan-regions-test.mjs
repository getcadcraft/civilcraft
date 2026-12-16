/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plan-regions-test.mjs — BimCraft plan regions and depth cueing (MW.685), DOM-free, run by
 *   node bin/test-bimcraft.mjs --plan-regions
 * plan-regions.js (outlines cut to and from, the scenes put together), the view's Regions in the IFC (save, reopen, copy to
 * other plans, duplicated views), depth-cue.js and its shades in res-views.js, sheets and the drawing export.
 */
import path from 'node:path';

export async function planRegionsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const load = (f) => import(path.join(APP, f));
  const [N, OPS, R, VM, C, Q, RV, P, RS, PC] = await Promise.all(['new-model.js', 'model-ops.js', 'plan-regions.js', 'views-model.js', 'view-copies.js', 'depth-cue.js', 'res-views.js', 'projected-views.js', 'res-sheets.js', 'plan-cad.js'].map(load));
  const { IfcEditor } = await load('ifc-edit.js');
  const { ModelWriter } = await load('model-write.js');
  async function open(bytes) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, levels: OPS.snapshotModel(ed).levels, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const refusal = (ed, o) => { try { ed.modelChange(o); return ''; } catch (e) { return e.key || e.message; } };
  const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const areaOf = (loops) => loops.reduce((s, l) => s + R.area(l), 0);

  console.log('== MW.685 outlines');
  const wall = sq(0, 0, 6000, 200), win = sq(1000, -500, 2000, 700);
  ok(areaOf(R.booleanPieces([wall], win, 'and')) === 200000 && areaOf(R.booleanPieces([wall], win, 'sub')) === 1000000, 'a wall cut by an outline: inside and outside add up');
  const inner = R.booleanPieces([wall], sq(1000, 50, 2000, 150), 'sub');
  ok(Math.abs(areaOf(inner) - 1100000) < 1 && inner.every((l) => R.area(l) > 0), 'an outline wholly inside a wall leaves pieces with no hole', String(areaOf(inner)));
  ok(!R.booleanPieces([wall], wall, 'sub').length && areaOf(R.booleanPieces([wall], wall, 'and')) === 1200000, 'an outline along the wall faces');
  const L = [[0, 0], [3000, 0], [3000, 1000], [1000, 1000], [1000, 3000], [0, 3000]];
  ok(Math.abs(areaOf(R.booleanPieces([sq(500, 500, 2500, 2500)], L, 'and')) - 1750000) < 1, 'a concave outline');
  ok(JSON.stringify(R.clipSegments([0, 0, 3000, 0], win, true)) === '[1000,0,2000,0]' && R.clipSegments([0, 0, 3000, 0], win, false).length === 8, 'a line split at the outline');
  ok(R.regionProblem({ pts: win, cut: 1800, top: 0, bottom: 0, depth: 50 }, 3000) === null && R.regionProblem({ pts: win, cut: 3200, top: 0, bottom: 0, depth: 0 }, 3000) === 'order' && R.regionProblem({ pts: [[0, 0], [1000, 1000], [1000, 0], [0, 1000]], cut: 1, bottom: 0, depth: 0 }, 3000) !== null, 'heights out of order and a crossed outline are refused');
  ok(R.regionsOverlap({ pts: win }, { pts: sq(1500, 0, 2500, 900) }) && !R.regionsOverlap({ pts: win }, { pts: sq(2000, 0, 2500, 900) }), 'overlap: shared area, not a shared edge');
  const scene = (tag) => ({ walls: [{ key: 1, poly: wall, pieces: [wall] }], symbols: [{ key: 2, lines: [[1500, -100, 1500, 300]], arcs: [{ c: [1500, 100], r: 800, a0: 0, a1: Math.PI }] }], cut: [], below: [{ key: 3, segs: Float64Array.from([0, 100, 6000, 100]) }], above: [], through: [], tag });
  const m = R.mergeRegionScenes(scene('base'), [{ pts: win, scene: scene('a') }, { pts: sq(1500, -500, 3000, 700), scene: scene('b') }]);
  ok(Math.abs(areaOf(m.walls.flatMap((w) => w.pieces)) - 1200000) < 1 && m.walls.length === 3, 'two overlapping regions: the wall is drawn once everywhere (the last wins)', String(areaOf(m.walls.flatMap((w) => w.pieces))));
  ok(Math.abs(m.below.reduce((s, b) => { for (let i = 0; i < b.segs.length; i += 4) s += Math.abs(b.segs[i + 2] - b.segs[i]); return s; }, 0) - 6000) < 1e-6 && m.tag === 'base', 'lines below are drawn once; what is not cut to outlines is the base\'s');

  console.log('== MW.685 kept with the view');
  const A = await open(new TextEncoder().encode(N.newBuilding({ name: 'A', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'r.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const [L1, L2] = A.levels.map((l) => l.guid), ids = A.levels.map((l) => l.id);
  const region = { id: 'r1', pts: win, cut: 1800, top: 0, bottom: 0, depth: 50 };
  const n0 = A.ed.changes.length;
  A.ed.modelChange(VM.setPlanView(L1, { regions: [region] }));
  ok(A.ed.changes.length === n0 + 1 && JSON.stringify(VM.readPlanViews(A.w()).get(ids[0]).regions) === JSON.stringify([region]), 'a region: one undo step, read back');
  ok(refusal(A.ed, VM.setPlanView(L1, { regions: [{ ...region, cut: 9000 }] })) === 'model.err.pr.bad', 'a cut above the level: refused');
  A.ed.modelChange(VM.setPlanView(L1, { scale: 100 }));
  ok(VM.readPlanViews(A.w()).get(ids[0]).regions.length === 1, 'changing the view range keeps the regions');
  A.ed.modelChange(VM.copyPlanRegions([region], [L2]));
  A.ed.modelChange(VM.copyPlanRegions([region], [L2]));
  ok(VM.readPlanViews(A.w()).get(ids[1]).regions.map((r) => r.id).join() === 'r1,r2', 'copied to another plan, twice: two regions with their own ids');
  const dup = A.ed.modelChange(C.duplicateView({ of: 'plan:' + L1, mode: 'own', name: 'Own' }));
  ok(C.readCopies(A.w()).find((c) => c.id === dup.copy).range.regions.length === 1, 'an own copy starts with the regions');
  A.ed.modelChange(C.saveCopy(dup.copy, { range: { regions: [] } }));
  ok(C.readCopies(A.w()).find((c) => c.id === dup.copy).range.regions.length === 0 && VM.readPlanViews(A.w()).get(ids[0]).regions.length === 1, 'and keeps its own');
  const B = await open(A.ed.save());
  ok(VM.readPlanViews(B.w()).get(B.levels[0].id).regions[0]?.cut === 1800, 'saved and reopened: still there');
  ok(VM.effectiveView(VM.readPlanViews(B.w()).get(B.levels[0].id), [], 3000, 'plan').regions.length === 1, 'the view in force carries them');

  console.log('== MW.685 depth cueing');
  ok(Q.cleanCue({ near: 0, far: 10000, faint: 35 }) && !Q.cleanCue({ near: 5, far: 5, faint: 35 }) && !Q.cleanCue({ near: 0, far: 1, faint: 0 }) && !Q.cleanCue(null), 'settings: far past near, a shade 5…100');
  const cue = { near: 1000, far: 5000, faint: 20 };
  ok(Q.shadeAt(0, cue) === 1 && Q.shadeAt(1000, cue) === 1 && Math.abs(Q.shadeAt(3000, cue) - 0.6) < 1e-12 && Math.abs(Q.shadeAt(9000, cue) - 0.2) < 1e-12 && Q.cueColor(0.5) === '#808080', 'the shade by distance');
  /** A flat panel facing the view at depth y, as a triangle list. */
  const panel = (key, x, y) => ({ key, cls: 'IfcWall', tris: Float64Array.from([x, y, 0, x + 1000, y, 0, x + 1000, y, 2000, x, y, 0, x + 1000, y, 2000, x, y, 2000]) });
  const els = [panel(1, 0, 0), panel(2, 2000, 3000), panel(3, 4000, 8000)];
  const plain = RV.projectView(els, { dir: [0, 1] });
  const faded = RV.projectView(els, { dir: [0, 1], cue });
  const shadeOf = (k) => [...new Set(faded.lines.filter((l) => l[4] === k).map((l) => l[5] ?? 1))].join();
  ok(plain.lines.every((l) => l.length === 5) && plain.lines.length === faded.lines.length, 'off: lines as before');
  ok(shadeOf(1) === '1' && shadeOf(2) === '0.6' && shadeOf(3) === '0.2', 'near full, the middle one at 60 %, the far one at the faintest', [shadeOf(1), shadeOf(2), shadeOf(3)].join(' '));
  const sec = RV.projectView(els, { dir: [0, 1], cut: { o: [0, -1000] }, cue });
  ok(sec.lines.find((l) => l[4] === 1)[5] === undefined && sec.lines.find((l) => l[4] === 2)[5] === 0.4, 'a section measures from its line');
  const items = RS.viewItems(faded, (p) => p);
  ok([0, 0.4, 0.8].every((g) => items.some((it) => it.t === 'line' && Math.abs(it.g - g) < 1e-9 && it.w === 0.18)), 'on a sheet the lines carry the grey');
  const pdf = new TextDecoder('latin1').decode(RS.setPdf([{ items, title: 'E', number: 'A-201' }], { paper: 'tabloid' }));
  ok(/0\.40* G /.test(pdf) && /0\.80* G /.test(pdf), 'and the PDF strokes them in it');
  const cad = PC.setCad({ plans: [], elevations: [{ title: 'South', view: faded }], sections: [] });
  const rgb = new Set(cad.blocks[0].entities.filter((e) => e.layer === 'A-ELEV' && e.color?.rgb != null).map((e) => e.color.rgb));
  ok(rgb.has(0x666666) && rgb.has(0xcccccc), 'the drawing export gives faded lines their grey', [...rgb].map((v) => v.toString(16)).join());
  A.ed.modelChange(P.setProjectedView('elevation:south', { depthCue: cue }));
  ok(P.readProjectedView(A.w(), 'elevation:south').depthCue?.faint === 20 && !P.readProjectedView(A.w(), 'elevation:north').depthCue, 'kept per view');
  A.ed.modelChange(P.setProjectedView('elevation:south', { scale: 50 }));
  ok(P.readProjectedView(A.w(), 'elevation:south').depthCue?.far === 5000, 'changing the scale keeps it');
  A.ed.modelChange(P.setProjectedView('elevation:south', { depthCue: null }));
  ok(P.readProjectedView(A.w(), 'elevation:south').depthCue === null, 'and it can be switched off');

  console.log(bad ? `FAILED: ${bad} of ${good + bad}` : `ok: ${good} checks`);
  return bad ? 1 : 0;
}
