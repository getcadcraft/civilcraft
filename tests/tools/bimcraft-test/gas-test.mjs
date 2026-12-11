/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --gas` (MW.452): fuel-gas pipe sizing. Equations (mep/gas.js header) against hand arithmetic, load sums, the longest length per
 * zone, the zone split at a regulator, sizes picked against a worked calculation with the same equation, a loop and a run with no source reported, SI and US
 * units, and the same on a real IFC4 / IFC2X3 model (loads on equipment, a regulator on a run, sizes written as ONE undo step, kept after save and reopen).
 * Not checked against any code's printed table: the figures below are worked by hand from the published equation.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function gasMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const imp = (f) => import(path.join(APP, f));
  const N = await imp('mep/network.js'), G = await imp('mep/gas.js'), U = await imp('mep-calc-units.js');

  console.log('== equations (worked by hand)');
  {
    // NPS 1, ID 1.049 in: D^2.623 = exp(2.623 ln 1.049) = 1.1337. Natural gas Cr 0.6094, L 100 ft, drop 0.5 in. w.c.: 2313 · 1.1337 · (0.5 / 60.94)^0.541 = 195.3 cfh
    ok(near(G.dropLow(195.3, 1.049, 100, 0.6094), 0.5, 0.003), 'low pressure: 195.3 cfh in NPS 1 over 100 ft drops 0.5 in. w.c.', String(G.dropLow(195.3, 1.049, 100, 0.6094)));
    // 2 psig = 16.696 psia; P1² − P2² = 10 psi² over 100 ft: 2237 · 1.1337 · (10 / 60.94)^0.541 = 953.8 cfh
    const p1 = 2 + 14.696;
    ok(near(G.dropHigh(953.8, 1.049, 100, 0.6094, p1), Math.sqrt(p1 * p1 - 10), 0.0005), 'higher pressure: 953.8 cfh at 2 psig over 100 ft leaves P2² = P1² − 10');
    // 18 kW at 37.3 MJ/m³: 18 · 3.6 / 37.3 = 1.7373 m³/h = 61.35 cfh
    ok(near(G.flowCfh(18, 37.3), 61.35, 0.01), '18 kW of natural gas (37.3 MJ/m³) is 61.35 cfh');
    ok(G.crFor(0.6) === 0.6094 && G.crFor(1.52) === 1.2462 && near(G.crFor(0.9), 0.8326, 0.0005), 'Cr: the two published values, interpolated for another density');
    ok(G.gasPreset('propane').hv === 93.2 && G.gasPreset('natural').rd === 0.6 && G.TYPICAL.length >= 6, 'natural gas and propane presets, and a typical-appliance list');
  }

  console.log('== zones and sizes (a meter, a regulator, three appliances)');
  // trunk T 10 m along x, regulator at 4 m; branch C up 3 m at x = 2 m (before the regulator); branch B up 4 m at x = 7 m; appliances A (10,0) 35 kW, B (7,4) 29 kW, C (2,3) 29 kW
  const SIZES = [['1/2', 15.8], ['3/4', 20.9], ['1', 26.6], ['1-1/4', 35.1], ['1-1/2', 40.9], ['2', 52.5]].map(([key, idMm]) => ({ key, idMm }));
  const runs = [{ id: 'T', verts: [[0, 0, 0], [10000, 0, 0]] }, { id: 'C', verts: [[2000, 0, 0], [2000, 3000, 0]] }, { id: 'B', verts: [[7000, 0, 0], [7000, 4000, 0]] }];
  const pts = [{ key: 'src', p: [0, 0, 0] }, { key: 'reg', p: [4000, 0, 0] }, { key: 'A', p: [10000, 0, 0] }, { key: 'B', p: [7000, 4000, 0] }, { key: 'C', p: [2000, 3000, 0] }];
  const g = N.graphFromRuns(runs, pts, { tol: 60 }), at = (k) => g.nodeOf[k];
  const mk = (kw, opts = {}) => G.sizeGas({ graph: g, source: at('src'), sourceKpa: 14, appliances: [{ key: 'A', node: at('A'), kw: kw.A, minKpa: 1, label: 'A' }, { key: 'B', node: at('B'), kw: kw.B, minKpa: 1, label: 'B' }, { key: 'C', node: at('C'), kw: kw.C, minKpa: 1, label: 'C' }],
    regulators: [{ key: 'reg', node: at('reg'), kpa: 1.75, label: 'R' }], runAttrs: Object.fromEntries(['T', 'C', 'B'].map((k) => [k, { sizes: SIZES, label: k, current: '1/2' }])), opts });
  const r = mk({ A: 35, B: 29, C: 29 });
  ok(r.zones.length === 2 && r.zones[0].startKpa === 14 && r.zones[1].startKpa === 1.75 && !r.zones[0].low && r.zones[1].low, 'a regulator splits two zones: 14 kPa (higher pressure) and 1.75 kPa (low)');
  const seg = (id) => r.segs.find((s) => s.id === id);
  ok(near(seg('T:2').kw, 64, 1e-9) && near(seg('T:3').kw, 35, 1e-9) && near(seg('B:0').kw, 29, 1e-9) && near(seg('T:0').kw, 93, 1e-9), 'the load on a pipe is the sum below it: 93 kW on the first 2 m, 64 behind the regulator, 35 to A, 29 to B');
  // longest length with 20 % for fittings: zone 0: start → C = 2 + 3 = 5 m → 6.0 m; zone 1: regulator → B = 3 + 4 = 7 m → 8.4 m (to A: 6 m → 7.2 m)
  ok(near(r.zones[0].longestM, 6.0, 1e-9) && near(r.zones[1].longestM, 8.4, 1e-9), 'the longest run of each zone, +20 %: 6.0 m and 8.4 m', r.zones.map((z) => z.longestM).join());
  ok(r.segs.filter((s) => s.zone === 1).every((s) => near(s.usedM, 8.4, 1e-9)), 'every pipe of a zone is sized over the zone\'s one length');
  // hand: T:2 = 64 kW = 218.1 cfh over 8.4 m = 27.56 ft. Allowed drop 0.125 kPa = 0.502 in. w.c. NPS 3/4 (ID 0.823 in): 0.6094·27.56·(218.1/(2313·0.5996))^1.8484 = 0.550 in. w.c. (too much); NPS 1: 0.0702 → fits
  ok(seg('T:2').size === '1' && near(G.dropLow(218.1, 20.9 / 25.4, 27.559, 0.6094), 0.550, 0.006), 'behind the regulator the trunk needs NPS 1 (3/4 would drop 0.550 in. w.c., over the 0.502 allowed)', seg('T:2').size);
  ok(seg('T:3').size === '3/4' && seg('B:0').size === '1/2', 'the branches are smaller than the trunk: 3/4 to A, 1/2 to B');
  ok(r.proposals.length === 1 && r.proposals[0].guid === 'T' && r.proposals[0].size === '1', 'one run is proposed bigger: the trunk (its largest piece needs 1); the branches are 1/2 already');
  ok(r.apps.length === 3 && r.apps.every((a) => a.ok) && near(r.apps.find((a) => a.key === 'B').kpa, 1.75 - 0.0182 - 0.0703 - 0.0 + (0.0182 - 0.0182), 0.01) && r.apps.find((a) => a.key === 'C').kpa > 13, 'the pressure at each appliance is worked down its path (B about 1.66 kPa, C about 13.7)');
  // hand: A at 70 kW = 238.6 cfh in NPS 3/4 over 27.56 ft: 0.6094·27.56·(238.6/1386.9)^1.8484 = 0.657 in. w.c. (over 0.502) → NPS 1; the trunk then carries 99 kW = 337 cfh: NPS 1 drops 0.381 (fits)
  const r2 = mk({ A: 70, B: 29, C: 29 });
  ok(r2.segs.find((s) => s.id === 'T:3').size === '1' && r2.segs.find((s) => s.id === 'T:2').size === '1', 'double the input of A: its branch grows from 3/4 to 1');
  const r3 = mk({ A: 150, B: 29, C: 29 });
  ok(['1-1/4', '1-1/2', '2'].includes(r3.segs.find((s) => s.id === 'T:2').size) && r3.segs.find((s) => s.id === 'T:3').size !== '1', 'a large A (150 kW, 610 cfh on the trunk: NPS 1 would drop 1.14 in. w.c.): the trunk and its branch both grow');
  ok(mk({ A: 35, B: 29, C: 29 }, { lowDropKpa: 0.5 }).segs.find((s) => s.id === 'T:2').size === '3/4', 'a looser allowed drop (0.5 kPa) lets the trunk stay at 3/4');
  const rp = mk({ A: 35, B: 29, C: 29 }, { gas: { rd: 1.52, hv: 93.2 } });
  ok(rp.segs.find((s) => s.id === 'T:2').cfh < r.segs.find((s) => s.id === 'T:2').cfh / 2 && rp.params.cr === 1.2462, 'propane: a third of the cubic feet for the same kW and the propane Cr');
  const tight = G.sizeGas({ graph: g, source: at('src'), sourceKpa: 14, appliances: [{ key: 'A', node: at('A'), kw: 35, minKpa: 1.9, label: 'A' }], regulators: [{ key: 'reg', node: at('reg'), kpa: 1.75, label: 'R' }], runAttrs: Object.fromEntries(['T', 'C', 'B'].map((k) => [k, { sizes: SIZES, label: k, current: '1/2' }])), opts: {} });
  ok(tight.problems.some((p) => p.code === 'gas.nodrop') || tight.problems.some((p) => p.code === 'gas.low'), 'an appliance needing 1.9 kPa behind a 1.75 kPa regulator is warned');
  const noReg = G.sizeGas({ graph: g, source: at('src'), sourceKpa: 14, appliances: [{ key: 'A', node: at('A'), kw: 35, minKpa: 1, label: 'A' }], regulators: [], runAttrs: Object.fromEntries(['T', 'C', 'B'].map((k) => [k, { sizes: SIZES, label: k, current: '1/2' }])), opts: {} });
  ok(noReg.zones.length === 1 && noReg.apps[0].kpa > 13, 'no regulator: one zone at the source pressure');

  console.log('== a loop and a pipe with no source');
  {
    const L = N.graphFromRuns([{ id: 'a', verts: [[0, 0, 0], [3000, 0, 0]] }, { id: 'b', verts: [[3000, 0, 0], [3000, 3000, 0]] }, { id: 'c', verts: [[3000, 3000, 0], [0, 0, 0]] }, { id: 'x', verts: [[9000, 0, 0], [12000, 0, 0]] }], [{ key: 'src', p: [0, 0, 0] }, { key: 'A', p: [3000, 3000, 0] }]);
    const rl = G.sizeGas({ graph: L, source: L.nodeOf.src, sourceKpa: 2, appliances: [{ key: 'A', node: L.nodeOf.A, kw: 20, minKpa: 1, label: 'A' }], regulators: [], runAttrs: Object.fromEntries(['a', 'b', 'c', 'x'].map((k) => [k, { sizes: SIZES, label: k, current: '1/2' }])), opts: {} });
    ok(rl.problems.some((p) => p.code === 'gas.loop') && rl.problems.some((p) => p.code === 'gas.nosource' && p.run === 'x'), 'a closed loop is reported (and not sized); a pipe not joined to the source is reported');
  }

  console.log('== units (SI and US)');
  {
    ok(U.show('heatinput', 29.3071, true) === '100000' && U.show('heatinput', 18, false) === '18', '29.31 kW is 100 000 Btu/h; SI shows kW');
    ok(U.show('gaspressure', 1.74, true) === '6.99' && U.read('gaspressure', '7', true) > 1.743 && U.read('gaspressure', '7', true) < 1.744, '1.74 kPa is 6.99 in. w.c.; 7 in. w.c. reads as 1.7436 kPa');
    ok(U.show('gasflow', 2.8317, true) === '100', '2.8317 m³/h is 100 cfh');
  }

  console.log('== on a model');
  const M = await imp('mep-model.js'), C = await imp('mep-calc.js'), E = await imp('mep/equipment.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), NM = await imp('new-model.js');
  await imp('mep/equip-more.js');
  for (const schema of ['IFC4', 'IFC2X3']) {
    console.log('-- ' + schema);
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    const bytes0 = schema === 'IFC2X3' ? fs.readFileSync(path.join(ROOT, 'tools/detailcraft-test/fixtures/ios-steel-ifc2x3.ifc'))
      : new TextEncoder().encode(NM.newBuilding({ name: 'GAS', levels: NM.stackLevels(1, 3000, () => 'Level 1'), fileName: 'g.ifc', now: new Date('2026-12-09T12:00:00Z') }));
    await quiet((x) => eng.load(x))(bytes0);
    const ed = new IfcEditor(WebIFC, eng), w = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const lvl = OPS.snapshotModel(ed).levels[0].guid;
    const go = (op, label) => ed.modelChange(op, { label });
    const O = M.worldOf(w(), w().byGuid(lvl), new Map())([0, 0, 0]);
    const at2 = (x, y, z) => [x + O[0], y + O[1], z + O[2]];
    // the meter is equipment: its outlet is the source
    const made = go(E.placeEquipment({ storey: lvl, kind: 'gas_meter', values: {}, x: 0, y: 0, z: 1000, rot: 0, tag: 'M-1', name: 'meter' }), 'meter');
    const meterGuid = [...made.made.keys()][0];
    const sp = (await imp('mep/ports.js')).readPorts(w()).find((p) => p.role === 'equipment' && p.system === 'gas' && p.flow === 'SOURCE');
    ok(!!sp, 'a gas meter is equipment with an outlet port on the gas system (' + schema + ')');
    const S = M.worldOf(w(), w().byGuid(lvl), new Map())(sp.at);   // the outlet in world mm, then back to level mm
    const lv = (q) => [q[0] - O[0], q[1] - O[1], q[2] - O[2]];
    const s0 = lv(S);
    const z = s0[2], X = s0[0], Y = s0[1];
    const pipe = (id, pts) => go(M.placeRun({ storey: lvl, kind: 'pipe', system: 'gas', mat: 'steel', cls: '40', size: '1/2', points: pts, slope: 0 }), id);
    // trunk with a regulator at 4 m; branches to two points
    pipe('T', [[X, Y, z], [X + 10000, Y, z]]); pipe('B', [[X + 7000, Y, z], [X + 7000, Y + 4000, z]]);
    const T = M.readRuns(w()).find((r) => r.points.length === 2 && r.points[1][0] - r.points[0][0] === 10000);
    go(M.addValve(T.guid, 4000, 'regulator', null, 1.75), 'regulator');
    ok(M.readRuns(w()).find((r) => r.guid === T.guid).valves.some((v) => v.kind === 'regulator' && v.kpa === 1.75), 'a regulator on the run keeps its outlet pressure (' + schema + ')');
    go(M.setRegulatorKpa(T.guid, 0, 2.0), 'kpa'); ok(M.readRuns(w()).find((r) => r.guid === T.guid).valves[0].kpa === 2, 'the regulator\'s outlet pressure is set in one step'); go(M.setRegulatorKpa(T.guid, 0, 1.75), 'kpa');
    // loads: extra loads at the two ends (the point appliances), a typed input on the meter's delivery
    go(C.setLoad(meterGuid, { deliveryKpa: 14 }), 'delivery');
    ok(w().readPset(M.elementByGuid(w(), meterGuid), 'CadCraft_MepCalc')?.DeliveryKpa === 14, 'the delivery pressure is kept on the meter');
    const loads = (a) => [{ key: 'a', kw: a, minKpa: 1, p: at2(X + 10000, Y, z), label: 'A' }, { key: 'b', kw: 29, minKpa: 1, p: at2(X + 7000, Y + 4000, z), label: 'B' }];
    const calc = (a) => C.calcGas(w(), { extraLoads: loads(a), sourceKpa: 0, words: (k) => k });
    const c1 = calc(35);
    ok(c1.ok && c1.res.zones.length === 2 && c1.res.zones[0].startKpa === 14 && c1.res.zones[1].startKpa === 1.75, 'calcGas reads the meter (14 kPa) and the regulator (1.75 kPa) from the ' + schema + ' file: two zones');
    const trunk = c1.res.segs.filter((s) => s.run === T.guid);
    ok(c1.res.apps.length === 2 && c1.res.apps.every((a) => a.ok), 'both appliances keep their least pressure');
    const size1 = (guid) => c1.proposals.find((p) => p.guid === guid)?.size;
    ok(trunk.length >= 2 && c1.proposals.some((p) => p.guid === T.guid), 'the trunk run is proposed a size: ' + c1.proposals.map((p) => p.size).join());
    const before = M.readRuns(w()).map((r) => r.size).join();
    go(C.applyProposals(c1.proposals), 'write sizes');
    const after = M.readRuns(w()).map((r) => r.size).join();
    ok(before !== after && M.readRuns(w()).find((r) => r.guid === T.guid).size === size1(T.guid), 'Write sizes changes the pipes (' + before + ' → ' + after + ')');
    ed.undo();
    ok(M.readRuns(w()).map((r) => r.size).join() === before, 'ONE Undo takes all the sizes back');
    go(C.applyProposals(c1.proposals), 'write sizes again');
    // save and reopen: the regulator, the load and the delivery pressure survive
    const saved = ed.save();
    const e2 = await quiet(IfcModel.create)(WebIFC, null); await quiet((x) => e2.load(x))(saved);
    const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
    ok(M.readRuns(w2).find((r) => r.valves.some((v) => v.kind === 'regulator'))?.valves[0].kpa === 1.75 && w2.readPset(M.elementByGuid(w2, meterGuid), 'CadCraft_MepCalc')?.DeliveryKpa === 14, 'saved and reopened: the regulator pressure and the delivery pressure are kept');
    const txt = new TextDecoder().decode(saved);
    ok(/PRESSUREREDUCING/.test(txt), 'the regulator is written as a valve of type PRESSUREREDUCING');
    ok(C.calcGas(w(), { extraLoads: [], sourceKpa: 0, words: (k) => k }).ok, 'a model with no load still answers (nothing to size)');
  }
  console.log(`\n${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
