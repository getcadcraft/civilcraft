/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel-space-test.mjs — the space around an electrical panel (elec-panel-space.js), DOM-free on BimCraft's real IFC model:
 *   node bin/test-bimcraft.mjs --panelspace
 * Every expected number is worked in the comment beside it (millimetres).
 */
import path from 'node:path';

export async function panelSpaceMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js');
  const WT = await imp('wall-tools.js'), D = await imp('walls/draw.js'), MW = await imp('model-walls.js'), EL = await imp('res-elec.js');
  const C = await imp('elec-circuits.js'), PS = await imp('elec-panel-space.js'), COL = await imp('model-columns.js'), MEP = await imp('mep-model.js'), MF = await imp('model-floors.js');

  const fresh = async () => {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Space', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-17T12:00:00Z') })));
    return new IfcEditor(WebIFC, eng);
  };
  const W = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const lv = (ed, i = 0) => OPS.snapshotModel(ed).levels[i];
  const room = (ed, pts) => ed.modelChange(WT.drawPath({ storey: lv(ed).guid, path: D.rectangle(pts[0], pts[1]), typeKey: 'int-2x4', reference: 'center', height: 2700 }), { label: 'Room' });
  const walls = (ed) => MW.readWalls(W(ed), lv(ed).id).map((x) => ({ guid: x.guid, a: x.a, b: x.b, t: x.t }));
  const put = (ed, kind, at, extra = {}) => {
    const sp = EL.wallSpot(walls(ed), at, 600);
    const r = ed.modelChange(EL.placeDevice({ level: lv(ed).guid, kind, units: 'mm', ...extra, ...sp }), { label: kind });
    return [...r.made.keys()][0];
  };
  const check = (ed) => PS.checkPanelSpaces(W(ed), { units: 'mm', t: (k, v) => k + (v ? ' ' + Object.values(v).join(' ') : '') });
  const run = (ed, label, op) => ed.modelChange(op, { label });
  const only = (ed, space) => check(ed).findings.filter((f) => f.space === space);

  console.log('== a 4000 x 3000 room with one panel on the south wall');
  const ed = await fresh();
  room(ed, [[0, 0], [4000, 3000]]);
  const P = put(ed, 'board', [1500, 200]);   // 360 x 100 x 760, centre 1500 up: top 1880, bottom 1120; wall face y = 57.15
  let sp = PS.panelSpaces(W(ed))[0];
  const ys = (poly) => poly.map((p) => p[1]), xs = (poly) => poly.map((p) => p[0]);
  ok(near(Math.min(...xs(sp.work.poly)), 1500 - 381) && near(Math.max(...xs(sp.work.poly)), 1500 + 381), 'working space 762 wide, centred', sp.work.poly);
  ok(near(Math.min(...ys(sp.work.poly)), 57.15, 0.1) && near(Math.max(...ys(sp.work.poly)), 57.15 + 914, 0.1), '914 deep from the wall face');
  ok(sp.work.z0 === 0 && sp.work.z1 === 1981, 'floor to 1981 (above the panel top 1880)');
  ok(near(Math.max(...xs(sp.dedicated.poly)) - Math.min(...xs(sp.dedicated.poly)), 360) && near(Math.max(...ys(sp.dedicated.poly)) - Math.min(...ys(sp.dedicated.poly)), 100), 'dedicated space: the panel\'s own 360 x 100');
  ok(near(sp.dedicated.z1, 1880 + 1829) && !sp.figures.capped, 'up to 1829 above the panel top (no floor over it yet)', sp.dedicated.z1);
  ok(check(ed).findings.length === 0 && check(ed).skipped.length === 0, 'an empty room: nothing listed', check(ed).findings);

  console.log('== bottom edge');
  const dev = () => EL.readDevices(W(ed)).find((d) => d.guid === P);
  ok(near(EL.bottomOf(dev()), 1120) && near(EL.heightForBottom('board', 1200), 1580), 'bottom 1120; bottom 1200 is a stored height of 1580');
  run(ed, 'h', EL.changeDevice(P, { height: EL.heightForBottom('board', 1200) }));
  ok(near(EL.bottomOf(dev()), 1200) && near(dev().height, 1580), 'round trip through the model');
  ok(near(PS.panelSpaces(W(ed))[0].dedicated.z1, 1960 + 1829) && PS.panelSpaces(W(ed))[0].work.z1 === 1981, 'the spaces follow: dedicated to 3789');
  run(ed, 'h', EL.changeDevice(P, { height: 1500 }));

  console.log('== a column in front');
  const col = (y) => run(ed, 'col', COL.placeColumns({ storey: lv(ed).guid, points: [[1500, y]], width: 300, depth: 300, height: 2700 }));
  col(57.15 + 500);   // centre 500 in front of the face
  let f = check(ed).findings;
  ok(f.length === 1 && f[0].space === 'work' && f[0].tag === 'P1' && f[0].text === 'eps.p.work P1 eps.what.column', 'listed once, working space, with the tag', f);
  ed.undo();
  col(57.15 + 1200);   // its near side 1050 out, past 914
  ok(check(ed).findings.length === 0, 'at 1.2 m in front: nothing', check(ed).findings);
  ed.undo();
  col(57.15 + 914 + 150 - 4);   // 4 into the space: within the 5 tolerance
  ok(check(ed).findings.length === 0, '4 mm into the space is not reported');
  ed.undo();

  col(57.15 + 500);
  { const AG = await imp('elec-circuit-agents.js'), tools = AG.circuitTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label }) });
    const got = await tools.find((x) => x.name === 'circuits_check').run({});
    ok(got.problems.some((p) => p.code === 'elec.space.work' && p.about.length >= 2), 'the assistant\'s circuits_check lists it too', got.problems); }
  ed.undo();
  console.log('== pipes and trays above');
  const pipe = (x0, x1, z, extra = {}) => run(ed, 'pipe', MEP.placeRun({ storey: lv(ed).guid, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[x0, 57.15 + 50, z], [x1, 57.15 + 50, z]], ...extra }));
  pipe(300, 3700, 2180);   // 300 above the panel top
  f = check(ed).findings;
  ok(f.length === 1 && f[0].space === 'dedicated' && f[0].select.length >= 1, 'a water pipe 300 above the panel: dedicated space', f);
  ed.undo();
  pipe(1500 + 180 + 300, 3700, 2180);
  ok(check(ed).findings.length === 0, 'the same pipe starting 300 to the side: not listed', check(ed).findings);
  ed.undo();
  run(ed, 'tray', MEP.placeRun({ storey: lv(ed).guid, kind: 'duct', system: 'tray', shape: 'rect', w: 100, h: 50, points: [[300, 107, 2180], [3700, 107, 2180]] }));
  ok(check(ed).findings.length === 0, 'a cable tray through the same place: not listed', check(ed).findings);
  ed.undo();

  console.log('== a floor 1.0 m above the panel stops the dedicated space');
  run(ed, 'slab', MF.placeDrawnFloor({ storey: lv(ed).guid, points: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], kind: 'wood', thickness: 100, offset: 1880 + 1000 + 100, use: 'floor' }));
  sp = PS.panelSpaces(W(ed))[0];
  ok(near(sp.dedicated.z1, 2880) && sp.figures.capped, 'the dedicated space ends at its underside, 2880', sp.dedicated.z1);
  pipe(300, 3700, 3200);
  ok(check(ed).findings.length === 0, 'a pipe above that floor is not listed', check(ed).findings);
  ed.undo(); ed.undo();

  console.log('== two panels side by side, and other things');
  const Q = put(ed, 'board', [2000, 200]);
  ok(check(ed).findings.length === 0, 'neither is listed for standing in the other\'s working space', check(ed).findings);
  const s = put(ed, 'socket', [1300, 200]);
  f = check(ed).findings;
  ok(f.length >= 1 && f.every((x) => x.space === 'work' && x.other === s), 'a socket in front of the wall beside the panel stands in the working space; not in the dedicated one', f);
  ed.undo(); ed.undo();
  void Q;

  console.log('== figures: a panel\'s own depth, the project\'s, off with a reason, bad values');
  const Q2 = put(ed, 'board', [3000, 200]);
  run(ed, 'd', EL.changeDevice(P, { workDepth: 1067 }));
  const depth = (g) => { const x = PS.panelSpaces(W(ed)).find((a) => a.guid === g); return Math.round(Math.max(...ys(x.work.poly)) - Math.min(...ys(x.work.poly))); };
  ok(depth(P) === 1067 && depth(Q2) === 914, 'its own 1067; the other keeps 914', [depth(P), depth(Q2)]);
  run(ed, 's', C.setElecSettings({ workDepth: 1000 }));
  ok(depth(P) === 1067 && depth(Q2) === 1000, 'the project\'s 1000 changes the other', [depth(P), depth(Q2)]);
  run(ed, 'd', EL.changeDevice(P, { workDepth: 0 }));
  ok(depth(P) === 1000, '0 puts the project\'s figure back');
  run(ed, 'd', EL.changeDevice(P, { workDepth: 1067, spaceOff: 'Existing, agreed with the inspector' }));
  let r = check(ed);
  ok(r.skipped.length === 1 && r.skipped[0].tag === 'P1' && /agreed with the inspector/.test(r.skipped[0].text) && !PS.panelSpaces(W(ed)).find((a) => a.guid === P).work, 'No spaces: listed once as skipped with its reason');
  let threw = false;
  try { run(ed, 's', C.setElecSettings({ workDepth: 20 })); } catch (e) { threw = e.key === 'elc.err.setting'; }
  ok(threw, 'a typed figure outside its limits is refused');
  const pj = () => W(ed);
  run(ed, 'bad', (e) => new ModelWriter(e.W, e.api, e.mid).run((w) => { const id = e.api.GetLineIDsWithType(e.mid, WebIFC.IFCPROJECT).get(0); w.upsertPset(id, 'CadCraft_ElectricalSettings', [['WorkHeight', 'IFCLENGTHMEASURE', -3]]); return { id: null, ids: [] }; }));
  ok(C.readElecSettings(pj()).workHeight === 1981, 'a bad value in the file reads as the default');

  run(ed, 'all', C.setElecSettings({ workDepth: 1000, workWidthMin: 762, workHeight: 1981, dedicatedAbove: 1829, panelSpaces: true, maxDropPct: 3, tempC: 75, loadFactor: 1, pf: 1, factor: 1, xMohmPerM: 0, sizes: 'metric', ampacityName: '', ampacityText: '' }));
  ok(C.readElecSettings(W(ed)).workDepth === 1000 && C.readElecSettings(W(ed)).panelSpaces === true, 'the settings pane\'s whole save is taken');
  console.log('== save and reopen');
  const bytes = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, eng2);
  const back = EL.readDevices(W(ed2)).find((d) => d.guid === P);
  ok(near(back.workDepth, 1067) && back.spaceOff.startsWith('Existing') && C.readElecSettings(W(ed2)).workDepth === 1000, 'the typed depth, reason and project figure are back');
  { const P2 = await imp('ifc-props.js'), Q = await imp('ifc-checks.js'), eng3 = await quiet(IfcModel.create)(WebIFC, null), m = await quiet((b) => eng3.load(b, () => {}))(bytes);
    const res = Q.runChecks(P2.propertyIndex(WebIFC, eng3.api, eng3.modelID, m), m, {});
    console.log('  IFC checks on the saved file:', JSON.stringify(res).slice(0, 400));
    ok(res.every((x) => x.count === 0), 'the saved file passes the IFC checks (required, GlobalIds, storey, stacked, types)'); }
  run(ed, 's', C.setElecSettings({ panelSpaces: false }));
  r = check(ed);
  ok(PS.panelSpaces(W(ed)).length === 0 && !r.findings.length && !r.skipped.length, 'Panel spaces off: no outlines, no findings');
  run(ed, 's', C.setElecSettings({ panelSpaces: true }));
  ok(PS.panelSpaces(W(ed)).length === 2 && C.readElecSettings(W(ed)).panelSpaces === true, 'and on again');

  console.log('== a panel on a wall at 30 degrees');
  const e3 = await fresh();
  const c = Math.cos(Math.PI / 6), sn = 0.5, R = (x, y) => [x * c - y * sn, x * sn + y * c];
  for (const [a, b] of [[[0, 0], [4000, 0]], [[4000, 0], [4000, 3000]]]) e3.modelChange((x) => new ModelWriter(x.W, x.api, x.mid).run((w) => { const g = MW.addWall(w, { storey: lv(e3).id, a: R(...a), b: R(...b), typeKey: 'int-2x4', height: 2700 }); return { id: g.id, ids: [g.id] }; }), { label: 'wall' });
  const P3 = put(e3, 'board', R(1500, 200));
  const s3 = PS.panelSpaces(W(e3))[0];
  const edge = [s3.work.poly[1][0] - s3.work.poly[0][0], s3.work.poly[1][1] - s3.work.poly[0][1]];
  ok(near(Math.abs(edge[0] * c + edge[1] * sn), 762) && near(Math.abs(-edge[0] * sn + edge[1] * c), 0, 0.5), 'the rectangle is square to the wall', edge);
  ok(check(e3).findings.length === 0, 'nothing listed', check(e3).findings);
  const col3 = (p) => e3.modelChange(COL.placeColumns({ storey: lv(e3).guid, points: [p], width: 300, depth: 300, height: 2700, angle: 30 }), { label: 'col' });
  col3(R(1500, 557));
  ok(only(e3, 'work').length === 1, 'a column 500 in front is listed');
  e3.undo(); col3(R(1500, 1257));
  ok(check(e3).findings.length === 0, '1.2 m in front: gone');
  e3.undo();
  e3.modelChange(MEP.placeRun({ storey: lv(e3).guid, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1', points: [[...R(300, 107), 2180], [...R(3700, 107), 2180]] }), { label: 'pipe' });
  ok(only(e3, 'dedicated').length === 1 && only(e3, 'work').length === 0, 'a pipe above: dedicated space', check(e3).findings);
  void P3;

  console.log('\n' + good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
