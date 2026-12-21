#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: standalone
/* i18n-ignore-file — developer test. FX.1354: zones from rooms, heating system -> Modelica text, our own quick solver, alternatives. */
import assert from 'node:assert/strict';
import { loads, INPUTS } from '../../public_html/assets/apps/bimcraft/dev/energy-bim.js';
import { makeZones, zoneTotals, useOf } from '../../public_html/assets/apps/bimcraft/dev/hvac-zones.js';
import { buildSystem, toModelica, lint, simulate, compare, best, LIBRARIES } from '../../public_html/assets/apps/bimcraft/dev/hvac-modelica.js';
let pass = 0, fail = 0;
const ok = (c, m) => { try { assert.ok(c, m); pass++; } catch (e) { fail++; console.log('FAIL', m); } };

// A small two-storey house: 6 rooms (id, name, storey, floorArea m2, volume m3, outside walls with a facing normal)
const mk = (id, name, storey, area, parts) => ({ id, guid: 'g' + id, name, longName: '', storey, floorArea: area, volume: area * 2.6, lowest: storey === 1, open: 0,
  parts: parts.map((p, i) => ({ id: id * 100 + i, cls: p.cls || 'IFCWALL', name: p.cls === 'IFCWINDOW' ? 'Window' : 'Wall', exposure: p.exposure || 'outside', area: p.area, n: p.n })) });
const N = [0, 1, 0], S = [0, -1, 0], E = [1, 0, 0], W = [-1, 0, 0], UP = [0, 0, 1];
const rooms = [
  mk(1, 'Living room', 1, 30, [{ area: 14, n: S }, { cls: 'IFCWINDOW', area: 5, n: S }, { area: 9, n: W }, { area: 30, cls: 'IFCSLAB', exposure: 'ground', n: [0, 0, -1] }]),
  mk(2, 'Kitchen', 1, 14, [{ area: 8, n: N }, { cls: 'IFCWINDOW', area: 2, n: N }, { area: 14, cls: 'IFCSLAB', exposure: 'ground', n: [0, 0, -1] }]),
  mk(3, 'Bathroom', 1, 6, [{ area: 5, n: N }, { area: 6, cls: 'IFCSLAB', exposure: 'ground', n: [0, 0, -1] }]),
  mk(4, 'Bedroom 1', 2, 16, [{ area: 9, n: S }, { cls: 'IFCWINDOW', area: 3, n: S }, { area: 16, cls: 'IFCSLAB', exposure: 'outside', n: UP }]),
  mk(5, 'Bedroom 2', 2, 14, [{ area: 8, n: E }, { cls: 'IFCWINDOW', area: 2.5, n: E }, { area: 14, cls: 'IFCSLAB', exposure: 'outside', n: UP }]),
  mk(6, 'Hall', 2, 8, [{ area: 3, n: N }, { area: 8, cls: 'IFCSLAB', exposure: 'outside', n: UP }]),
];
const uMap = new Map(); for (const r of rooms) for (const p of r.parts) uMap.set(p.id, { u: p.cls === 'IFCWINDOW' ? 1.4 : 0.3, source: 'ifc' });
for (const r of rooms) r.H0 = 0;
const L = loads({ rooms: rooms.map((r) => ({ ...r, parts: r.parts })) }, uMap, { ...INPUTS });

ok(useOf('Schlafzimmer') === 'sleep' && useOf('Bathroom') === 'wet' && useOf('Hall') === 'circulation' && useOf('Living room') === 'living', 'useOf words');
const Z = makeZones(L, { northDeg: 0 });
ok(Z.zones.length >= 3 && Z.zones.length < 6, 'rooms are grouped into fewer zones: ' + Z.zones.length);
const totR = L.reduce((s, r) => s + r.heat.total, 0), totZ = zoneTotals(Z.zones);
ok(Math.abs(totR - totZ.heat) < 1e-6, 'zone heat = room heat');
ok(totZ.rooms === 6 && Z.byRoom.size === 6, 'every room in one zone');
ok(Math.abs(totZ.area - 88) < 1e-9, 'area adds up');
const byStorey = makeZones(L, { by: ['storey'] });
ok(byStorey.zones.length === 2, 'grouped by storey only: 2 zones');
const one = makeZones(L, { by: [] });
ok(one.zones.length === 1, 'no grouping: one zone');
ok(Z.zones.every((z) => z.C > z.volume * 1200 && z.G === undefined), 'zone capacity includes the construction');
const sys = buildSystem({ zones: Z.zones, equipment: [{ kind: 'boiler', tag: 'B-7' }, { kind: 'pump', tag: 'P-3' }], runs: [{ system: 'hhw', points: [[0, 0, 0], [10000, 0, 0], [10000, 5000, 0]] }] });
ok(sys.source.tag === 'B-7' && sys.pump.tag === 'P-3', 'tags from the model');
ok(Math.abs(sys.mains.length - 15) < 1e-9, 'mains length from the runs: ' + sys.mains.length);
ok(sys.branches.every((b) => b.m > 0 && b.dn >= 10), 'branch flows');
ok(sys.source.Q >= totZ.heat, 'source covers the zones');
for (const lib of Object.keys(LIBRARIES)) {
  const r = toModelica(sys, { library: lib });
  ok(r.ok && r.problems.filter((p) => p.severity === 'error').length === 0, lib + ': text passes the structure check ' + JSON.stringify(r.problems.filter((p) => p.severity === 'error')));
  ok(r.text.includes(LIBRARIES[lib].pkg + '.Fluid.Movers.FlowControlled_dp') && r.text.includes('replaceable package Medium = ' + LIBRARIES[lib].medium), lib + ': library names');
  ok((r.text.match(/connect\(/g) || []).length > 20, lib + ': connected');
  ok(r.simulated === false, lib + ': does not claim a simulation');
}
ok(toModelica(sys, { library: 'ibpsa' }).problems.some((p) => p.code === 'ibpsa-radiator'), 'IBPSA: radiator substitute is said');
ok(toModelica(sys, { library: 'buildings' }).text.includes('RadiatorEN442_2'), 'Buildings radiator');
ok(lint('model A\n  Foo.Bar x(nPorts = 1);\nequation\n  connect(x.ports[2], y.a);\nend A;\n').length >= 2, 'lint finds a bad connect');
ok(!toModelica(sys, { library: 'zzz' }).ok, 'unknown library refused');
// our own solver: at the design outside temperature the thermostats hold the set points
const sim = simulate(sys, { hours: 24 });
ok(sim.modelica === false && sim.zones.length === sys.branches.length, 'solver says it is not OpenModelica');
ok(sim.zones.every((z) => Math.abs(z.Tend - sys.branches.find((b) => b.zone === z.id).ti) < 0.6), 'zones hold set point at design outside temperature: ' + sim.zones.map((z) => z.Tend.toFixed(2)));
ok(sim.energy.peak <= sys.source.Q + 1, 'peak within source');
const cold = simulate(sys, { hours: 24, te: sys.te - 15 });
ok(cold.zones.some((z) => z.Tend < sys.branches.find((b) => b.zone === z.id).ti - 1), 'colder outside than design: radiators too small, a zone falls short');
const warm = simulate(sys, { hours: 24, te: 10 });
ok(warm.energy.heat < sim.energy.heat * 0.7, 'warmer day needs less energy');
// alternatives
const s2 = buildSystem({ zones: Z.zones, supplyT: 45, returnT: 35 });
const rows = compare([{ name: '70/55', system: sys }, { name: '45/35 heat pump', system: s2, cop: 3.5 }], { annualHeat: totZ.annual, prices: { energy: 0.2, sourcePerKw: 100, pipePerM: 50, radiatorPerKw: 80 } });
ok(rows[1].sizeFactor > 2, 'low temperature needs bigger radiators: ' + rows[1].sizeFactor.toFixed(2));
ok(rows[1].flow > rows[0].flow, 'lower delta T, more flow');
ok(rows[1].yearly < rows[0].yearly, 'COP 3.5 cuts the yearly energy');
ok(best(rows) && typeof best(rows).name === 'string', 'a cheapest alternative with typed prices');
ok(compare([{ name: 'a', system: sys }], { annualHeat: 1000 })[0].cost === null && best(compare([{ name: 'a', system: sys }], { annualHeat: 1000 })) === null, 'no prices typed, no cost made up');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
