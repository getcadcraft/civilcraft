/* SPDX-License-Identifier: Apache-2.0 */
/** load-takedown-test.mjs: the gravity load takedown (MW.573), as numbers and through a model:  node bin/test-bimcraft.mjs --takedown */
import path from 'node:path';

export async function takedownMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + d + ')' : '')); };
  const near = (a, b, tol = 0.01) => Math.abs(a - b) <= Math.abs(b) * tol + 1e-9;
  const { takedown } = await import(path.join(APP, 'load-takedown.js'));
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const floor = (id, level, z, more = {}) => ({ id, level, outline: rect(0, 0, 12000, 8000), holes: [], top: z, thickness: 200, dead: 5, ...more });
  const col = (id, x, y, z0 = 0, more = {}) => ({ id, kind: 'column', level: 'L' + (z0 / 3000 + 1), a: [x, y], z0, z1: z0 + 3000, size: 300, self: 0, ...more });
  const five = (z0 = 0, pre = '', self = 0) => [[0, 0], [12000, 0], [0, 8000], [12000, 8000], [6000, 4000]].map((p, i) => col(pre + 'c' + i, p[0], p[1], z0, { self }));
  const m2 = (r, id) => r.supports.get(id).area / 1e6;

  // 1. five columns
  let r = takedown({ floors: [floor('f', 'L2', 3000)], supports: five(), footings: [] });
  ok(near(m2(r, 'c4'), 48) && [0, 1, 2, 3].every((i) => near(m2(r, 'c' + i), 12)), 'five columns: the middle 48 m², each corner 12 m²', [0, 1, 2, 3, 4].map((i) => m2(r, 'c' + i).toFixed(2)).join(' '));
  ok(near([0, 1, 2, 3, 4].reduce((s, i) => s + m2(r, 'c' + i), 0), 96), 'the areas sum to 96 m²');
  ok(near(r.supports.get('c4').totalDead, 48 * 5) && !r.findings.length, 'dead = area × the floor weight; no findings');
  // 1b. nine columns
  const nine = [];
  for (const x of [0, 6000, 12000]) for (const y of [0, 4000, 8000]) nine.push(col(x + ',' + y, x, y));
  r = takedown({ floors: [floor('f', 'L2', 3000)], supports: nine });
  ok(near(m2(r, '6000,4000'), 24) && ['6000,0', '6000,8000', '0,4000', '12000,4000'].every((k) => near(m2(r, k), 12)) && ['0,0', '12000,0', '0,8000', '12000,8000'].every((k) => near(m2(r, k), 6)), 'nine columns: middle 24, edges 12, corners 6 m²', nine.map((c) => m2(r, c.id).toFixed(2)).join(' '));

  // 2. two levels, self weight, pad footings
  const feet = five().map((c, i) => ({ id: 'p' + i, level: 'L1', at: c.a, width: 1200, length: 1500, angle: 0, top: -300, kind: 'pad' }));
  const low = five(-0, '', 7).map((c) => ({ ...c, z0: -300 }));
  r = takedown({ floors: [floor('f2', 'L2', 3000), floor('f3', 'L3', 6000)], supports: [...low, ...five(3000, 'u', 7)], footings: feet });
  const up = r.supports.get('uc4'), dn = r.supports.get('c4');
  ok(near(up.totalDead, 48 * 5 + 7, 1e-6) && near(dn.totalDead, 2 * up.totalDead, 1e-6) && near(dn.totalDead, up.totalDead + 48 * 5 + 7, 1e-6), 'two levels: the lower column carries the upper total plus its floor share and self weight', up.totalDead + ' ' + dn.totalDead);
  const pad = r.footings.find((f) => f.id === 'p4');
  ok(near(pad.total, dn.totalDead, 1e-9) && near(pad.pressure, pad.total / 1.8, 1e-9) && !r.findings.length, 'the pad footing has the total and total / (width × length)', JSON.stringify(pad));

  // 3. a room's use
  const rooms = [{ level: 'L2', outline: rect(0, 0, 4000, 4000), use: 'Office' }, { level: 'L2', outline: rect(6000, 4000, 12000, 8000), use: '' }];
  const base = takedown({ floors: [floor('f', 'L2', 3000)], supports: five(), rooms, uses: {} });
  r = takedown({ floors: [floor('f', 'L2', 3000)], supports: five(), rooms, uses: { Office: 3 } });
  const added = [0, 1, 2, 3, 4].map((i) => r.supports.get('c' + i).live - base.supports.get('c' + i).live);
  ok(near(added.reduce((s, v) => s + v, 0), 16 * 3) && near(added[0], 12 * 3, 0.15) && added[1] === 0 && added[2] === 0 && added[3] === 0 && added[4] > 0, 'Office 3 kN/m² on one room: only the supports under it change, by area × 3', added.map((v) => v.toFixed(2)).join(' '));
  const odd = takedown({ floors: [floor('f', 'L2', 3000)], supports: five(), rooms: [{ level: 'L2', outline: rect(57, 57, 3943, 2943), use: 'Office' }], uses: { Office: 3 } });
  ok(near([0, 1, 2, 3, 4].reduce((s, i) => s + odd.supports.get('c' + i).live, 0), 3.886 * 2.886 * 3), 'a room whose edges cut the cells: its own area × 3', [...odd.supports.values()].reduce((s, x) => s + x.live, 0));
  r = takedown({ floors: [floor('f', 'L2', 3000)], supports: five(), rooms, uses: { Office: 3 }, live: 2 });
  ok(near([0, 1, 2, 3, 4].reduce((s, i) => s + r.supports.get('c' + i).live, 0), 16 * 3 + 80 * 2), 'a use with no row takes the slab pressure');

  // 5. the column below removed
  r = takedown({ floors: [floor('f2', 'L2', 3000), floor('f3', 'L3', 6000)], supports: [...five().slice(0, 4), ...five(3000, 'u')], footings: feet });
  const f5 = r.findings.filter((f) => f.code === 'no-support');
  ok(f5.length === 1 && f5[0].id === 'uc4' && f5[0].level === 'L2' && near(f5[0].kN, 48 * 5), 'the column below removed: a finding names the upper column', JSON.stringify(r.findings));

  // a floor with an opening
  r = takedown({ floors: [floor('f', 'L2', 3000, { holes: [rect(1000, 1000, 3000, 3000)] })], supports: five() });
  ok(near([0, 1, 2, 3, 4].reduce((s, i) => s + m2(r, 'c' + i), 0), 92) && near(m2(r, 'c1'), 12) && m2(r, 'c0') < 9, 'an opening takes its area from the supports around it', m2(r, 'c0'));

  // a beam between two columns: the lever rule
  const two = [col('a', 0, 0), col('b', 8000, 0)];
  const beam = { id: 'bm', kind: 'beam', level: 'L1', a: [0, 0], b: [8000, 0], z0: 2600, z1: 3000, size: 200, self: 4 };
  r = takedown({ floors: [floor('f', 'L2', 3000, { outline: rect(1000, -500, 3000, 500) })], supports: [...two.map((c) => ({ ...c, z1: 2600 })), beam] });
  ok(near(m2(r, 'bm'), 2) && near(r.supports.get('a').totalDead, 10 * 0.75 + 2) && near(r.supports.get('b').totalDead, 10 * 0.25 + 2), 'a load centred at 2 m of an 8 m beam: 3/4 and 1/4 at its ends, its own weight halved', r.supports.get('a').totalDead + ' ' + r.supports.get('b').totalDead);
  r = takedown({ floors: [floor('f', 'L2', 3000, { outline: rect(1000, -500, 3000, 500) })], supports: [two[0], beam].map((s) => (s.kind === 'column' ? { ...s, z1: 2600 } : s)) });
  const be = r.findings.find((f) => f.code === 'beam-end');
  ok(be && be.id === 'bm' && near(r.supports.get('a').totalDead + be.kN, 14, 1e-6), 'a beam end with nothing under it is reported, its share not passed on', JSON.stringify(r.findings));
  // a beam over three columns, a beam on a girder, a column on a beam
  r = takedown({ floors: [], supports: [col('a', 0, 0), col('m', 4000, 0), col('b', 8000, 0), { ...beam, self: 8, z0: 3000, z1: 3300 }] });
  ok(near(r.supports.get('m').totalDead, 4) && near(r.supports.get('a').totalDead, 2), 'a beam over three columns is carried span by span', [...r.supports.values()].map((x) => x.totalDead).join(' '));
  r = takedown({ floors: [], supports: [col('a', 0, 0), col('b', 8000, 0), { ...beam, self: 0, z0: 3000, z1: 3300 }, { ...col('u', 2000, 0, 3300), self: 8, z1: 6000 }] });
  ok(near(r.supports.get('a').totalDead, 6) && near(r.supports.get('b').totalDead, 2) && !r.findings.length, 'a column standing on a beam: the lever rule to the beam\'s ends', JSON.stringify(r.findings));
  r = takedown({ floors: [floor('f', 'L2', 3000)], supports: [] });
  ok(r.findings.length === 1 && r.findings[0].code === 'floor-no-support', 'a floor with nothing under it is reported');
  // a bearing wall carries and passes down to the wall below
  const wall = (id, z0, self) => ({ id, kind: 'wall', level: 'L', a: [0, 4000], b: [12000, 4000], z0, z1: z0 + 3000, size: 200, self });
  r = takedown({ floors: [floor('f', 'L3', 6000)], supports: [wall('w1', 0, 10), wall('w2', 3000, 10)] });
  ok(near(r.supports.get('w1').totalDead, 96 * 5 + 20, 1e-6) && near(m2(r, 'w2'), 96), 'a wall on a wall: the floor and both weights arrive at the lower one', r.supports.get('w1').totalDead);
  // a big floor: coarser cells, the area still right
  r = takedown({ floors: [floor('f', 'L2', 3000, { outline: [[0, 0], [90000, 0], [90000, 40000], [13000, 70000]] })], supports: [col('a', 0, 0), col('b', 80000, 40000)] });
  const want = 4340e6 / 1e6;
  ok(near(m2(r, 'a') + m2(r, 'b'), r.floors[0].area / 1e6) && r.floors[0].cell > 100 && r.floors[0].area / 1e6 > want * 0.5, 'a big slanted floor: coarser cells, the areas add up to the floor', r.floors[0].cell);

  // ---- through a model: levels, columns, a floor, footings; a room's use; loads put on the frame ----
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const R = await import(path.join(APP, 'load-takedown-read.js'));
  const { placeColumns } = await import(path.join(APP, 'model-columns.js'));
  const { placeDrawnFloor } = await import(path.join(APP, 'model-floors.js'));
  const { placeFootings } = await import(path.join(APP, 'model-footings.js'));
  const A = await import(path.join(APP, 'analysis-bim.js'));
  const { cleanAnalysis, defaultAnalysis } = await import(path.join(APP, 'frame/frame-panel.js'));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'TD', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'td.ifc', now: new Date('2026-12-13T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng);
  const levels = OPS.snapshotModel(ed).levels;
  const pts = [[0, 0], [12000, 0], [0, 8000], [12000, 8000], [6000, 4000]];
  for (const i of [0, 1]) ed.modelChange(placeColumns({ storey: levels[i].guid, points: pts, shape: 'rect', width: 300, depth: 300, material: 'concrete', topLevel: levels[i + 1].guid }));
  for (const i of [1, 2]) ed.modelChange(placeDrawnFloor({ storey: levels[i].guid, points: rect(0, 0, 12000, 8000), thickness: 200, kind: 'concrete' }));
  ed.modelChange(placeFootings({ storey: levels[0].guid, points: pts, kind: 'pad', width: 1200, length: 1200, thickness: 400, top: -300, lowerColumns: false }));
  const read = () => R.readTakedownInput(WebIFC, ed.api, ed.mid);
  let rd = read(), res = takedown(rd.input);
  const byMark = (m) => res.supports.get([...rd.names].find(([, v]) => v.mark === m)[0]);
  ok(rd.input.supports.length === 10 && rd.input.floors.length === 2 && rd.input.footings.length === 5, 'the model reads as 10 columns, 2 floors, 5 footings', JSON.stringify([rd.input.supports.length, rd.input.floors.length, rd.input.footings.length]));
  ok(near(byMark('C5').area / 1e6, 48) && near(byMark('C1').area / 1e6, 12), 'from the model: the middle column 48 m², a corner 12 m²', byMark('C5').area);
  const slab = 0.2 * 2400 * 9.80665 / 1000, self = 0.09 * 3 * 2400 * 9.80665 / 1000;
  ok(near(byMark('C10').totalDead, 48 * slab + self) && near(byMark('C5').totalDead, 2 * (48 * slab + self)) && !res.findings.length, 'floor weight and column self weight come from the build-up, and add down the column', byMark('C10').totalDead + ' ' + byMark('C5').totalDead + ' ' + JSON.stringify(res.findings));
  ok(res.footings.every((f) => f.total > 0 && near(f.pressure, f.total / 1.44, 1e-9)), 'every pad footing has a total and a pressure');

  // put on the frame: own floor share only, again replaces
  const elements = A.readFrameElements(WebIFC, ed.api, ed.mid).elements;
  const plan = R.planFrameLoads(res, rd, A.analysedLengths(elements));
  ok(plan.loads.length === 10 && plan.loads.every((l) => l.kind === 'dead' && l.load.type === 'point' && l.load.dir === 'Z' && l.load.P < 0), 'ten point loads, dead only (no live load set)', JSON.stringify(plan.loads[0]));
  const t = (k) => k, names = { dead: 'Dead', live: 'Live' };
  const first = R.putOnFrame(defaultAnalysis(t), plan.loads, [], names);
  const n0 = ed.changes.length;
  ed.modelChange(R.writePut(JSON.stringify(cleanAnalysis(first.settings)), first.put));
  ok(ed.changes.length === n0 + 1, 'putting the loads is one change');
  const saved = A.readAnalysis(WebIFC, ed.api, ed.mid), w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const again = R.putOnFrame(saved, plan.loads, R.readTakedownSettings(w()).put, names);
  const count = (s) => s.cases.reduce((n, c) => n + c.loads.length, 0);
  ok(count(saved) === 10 && count(again.settings) === 10, 'putting again replaces what was put before', count(saved) + ' ' + count(again.settings));
  const frame = A.frameOfElements(elements, saved, {});
  ok(frame.model.cases[0].loads.filter((l) => l.type === 'point').length === 10, 'the frame builder takes the ten loads');
  const share = -saved.cases[0].loads.reduce((s, l) => s + l.P, 0) / 1000;
  ok(near(share, 2 * 96 * slab, 1e-3), 'their sum is the two floors\' weight', share);

  // settings are one undo step each and come back
  ed.modelChange(R.setUseLoad('Office', 3));
  ed.modelChange(R.setWeight(rd.input.floors[0].id, 7));
  rd = read();
  ok(rd.input.uses.Office === 3 && rd.input.floors[0].dead === 7, 'a use\'s live load and a floor weight are kept in the model');
  ed.undo(); ed.undo();
  rd = read();
  ok(rd.input.uses.Office === undefined && near(rd.input.floors[0].dead, slab, 1e-6), 'undo gives them back');

  console.log(bad ? `load takedown: ${bad} FAILED` : 'load takedown: all passed');
  return bad ? 1 : 0;
}
