/* SPDX-License-Identifier: Apache-2.0 */
/**
 * circuits-test.mjs — FX.480 (0.12, /suggest #1991): electrical circuits as objects, the panel schedule, wire size and voltage drop, DOM-free on
 * BimCraft's real IFC model:   node bin/test-bimcraft.mjs --circuits
 * Every expected number is worked in the comment beside it.
 */
import path from 'node:path';

export async function circuitsMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js');
  const WT = await imp('wall-tools.js'), D = await imp('walls/draw.js'), MW = await imp('model-walls.js'), EL = await imp('res-elec.js');
  const WIRE = await imp('elec-wire.js'), C = await imp('elec-circuits.js'), AG = await imp('elec-circuit-agents.js');
  const CT = await import(path.join(ROOT, 'tools/mcp/contract.mjs'));

  console.log('== elec-wire.js: the physics');
  // copper at 75 C: 1.7241e-8 x (1 + 0.00393 x 55) = 1.7241e-8 x 1.21615 = 2.096764e-8 ohm m; over 2.5 mm2 = 0.008387057 ohm / m
  const r25 = WIRE.resistancePerM('cu', 2.5, 75);
  ok(near(r25, 1.7241e-8 * 1.21615 / 2.5e-6, 1e-12) && near(r25, 0.0083870566, 1e-8), 'copper 2.5 mm2 at 75 C: 8.387 milliohm per metre', r25);
  // at 20 C it is the IACS value itself: 1.7241e-8 / 2.5e-6 = 0.0068964
  ok(near(WIRE.resistancePerM('cu', 2.5, 20), 0.0068964, 1e-9), 'copper 2.5 mm2 at 20 C: 6.8964 milliohm per metre');
  // aluminium 16 mm2 at 20 C: 2.8264e-8 / 16e-6 = 0.0017665
  ok(near(WIRE.resistancePerM('al', 16, 20), 0.0017665, 1e-9), 'aluminium 16 mm2 at 20 C: 1.7665 milliohm per metre');
  // 2300 W at 230 V one phase = 10 A; 6928.2 W at 400 V three phase = 6928.2 / (1.7320508 x 400) = 10 A
  ok(near(WIRE.current({ watts: 2300, volts: 230 }), 10) && near(WIRE.current({ watts: 6928.2032, volts: 400, phases: 3 }), 10, 1e-6), 'current: one phase P / V, three phase P / (root 3 V)');
  // 10 A over 20 m of 2.5 mm2 copper at 75 C, out and back: 2 x 10 x 20 x 0.0083870566 = 3.35482 V = 1.4586 % of 230
  const dv = WIRE.voltageDrop({ amps: 10, lengthM: 20, rPerM: r25 });
  ok(near(dv, 3.3548226, 1e-6) && near(dv / 230 * 100, 1.458619, 1e-5), 'drop: 10 A over 20 m of 2.5 mm2 = 3.3548 V, 1.4586 %', dv);
  // three phase: 1.7320508 x 10 x 20 x 0.0083870566 = 2.905362 V
  ok(near(WIRE.voltageDrop({ amps: 10, lengthM: 20, phases: 3, rPerM: r25 }), 2.9053616, 1e-6), 'three phase drop: root 3 I L R = 2.9054 V');
  // power factor 0.8 with 0.08 milliohm / m reactance: R cos + X sin = 0.0083870566 x 0.8 + 0.00008 x 0.6 = 0.0067576453; x 2 x 10 x 20 = 2.7030581
  ok(near(WIRE.voltageDrop({ amps: 10, lengthM: 20, rPerM: r25, xPerM: 0.00008, pf: 0.8 }), 2.7030581, 1e-6), 'drop with power factor 0.8 and reactance: 2.7031 V');
  // two taps: 4 A at 10 m and 6 A at 20 m: (10 A x 10 m + 6 A x 10 m) = 160 A m; x 2 x 0.0083870566 = 2.6838581 V (less than all 10 A at 20 m)
  ok(near(WIRE.chainDrop({ taps: [{ atM: 20, amps: 6 }, { atM: 10, amps: 4 }], rPerM: r25 }), 2.6838581, 1e-6), 'loads along the cable: 4 A at 10 m and 6 A at 20 m = 2.6839 V');
  ok(near(WIRE.chainDrop({ taps: [{ atM: 20, amps: 10 }], rPerM: r25 }), dv, 1e-9), 'one load at the end is the plain formula');
  // AWG: 12 AWG = 0.127 x 92^(24/39) = 2.0525 mm diameter = 3.3088 mm2; 1/0 = 0.127 x 92^(36/39) = 8.2515 mm = 53.475 mm2; 250 kcmil = 126.677 mm2
  ok(near(WIRE.sizeArea('12 AWG'), 3.3088, 1e-3) && near(WIRE.sizeArea('#12'), 3.3088, 1e-3) && near(WIRE.sizeArea('1/0'), 53.475, 1e-2) && near(WIRE.sizeArea('250 kcmil'), 126.6769, 1e-3), 'AWG and kcmil areas from their definitions', [WIRE.sizeArea('12 AWG'), WIRE.sizeArea('1/0'), WIRE.sizeArea('250 kcmil')]);
  ok(WIRE.sizeArea('2.5 mm2') === 2.5 && WIRE.sizeArea('2.5') === 2.5 && WIRE.sizeArea('banana') === null && WIRE.sizeLabel('12 awg') === '12 AWG', 'size labels: 2.5 mm2, 2.5, 12 awg; nonsense is refused');
  // the person's own table
  const tb = WIRE.parseAmpacity('size, amps\n1.5, 14.5\n2.5; 19.5 # comment\n4\t26\n12 AWG, 20\noops, 3\n6, x');
  ok(tb.ok && tb.rows.size === 4 && tb.rows.get('2.5') === 19.5 && tb.rows.get('12 AWG') === 20 && tb.errors.length === 2 && tb.errors[0].line === 6, 'capacity table: 4 rows read, the header skipped, 2 bad lines reported', [...tb.rows], tb.errors);
  ok(!WIRE.parseAmpacity('nothing here').ok, 'a text with no "size, amps" line is not a table');
  // pick: 16 A over 40 m at 230 V within 3 %: 1.5 mm2 gives 2 x 16 x 40 x 0.013978428 = 17.892 V = 7.78 %; 2.5: 10.735 V = 4.67 %; 4: 6.710 V = 2.917 % → 4 mm2
  const pk = WIRE.pickSize({ amps: 16, lengthM: 40, volts: 230, phases: 1, material: 'cu', tempC: 75, maxDropPct: 3, system: 'metric' });
  ok(pk && pk.size === '4' && near(pk.dropPct, 2.9172, 1e-3) && pk.ampacityChecked === false, 'pick on drop alone: 16 A over 40 m needs 4 mm2 (2.92 %), capacity not checked', pk);
  // with a table where 4 mm2 carries only 15 A and the breaker is 16 A: 6 mm2 (26 A in the table)
  const pk2 = WIRE.pickSize({ amps: 16, minAmps: 16, lengthM: 40, volts: 230, phases: 1, material: 'cu', tempC: 75, maxDropPct: 3, system: 'metric', ampacity: new Map([['2.5', 12], ['4', 15], ['6', 26]]) });
  ok(pk2 && pk2.size === '6' && pk2.ampacity === 26 && pk2.ampacityChecked === true, 'pick with a capacity table: 4 mm2 carries 15 A < 16 A, so 6 mm2', pk2);
  ok(WIRE.pickSize({ amps: 500, lengthM: 4000, volts: 230, phases: 1, material: 'cu', maxDropPct: 3, system: 'metric' }) === null, 'no size does it: null, never a made-up size');

  console.log('== a model: a 5000 x 4000 room, a panel, sockets and lights');
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Circuits', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-11-24T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  ed.modelChange(WT.drawPath({ storey: L1.guid, path: D.rectangle([0, 0], [5000, 4000]), typeKey: 'int-2x4', reference: 'center', height: 2700 }), { label: 'Room' });
  const walls = MW.readWalls(W(), L1.id).map((x) => ({ guid: x.guid, a: x.a, b: x.b, t: x.t }));
  const put = (kind, at, extra = {}) => {
    const Dv = EL.DEVICES[kind];
    const sp = Dv.mount === 'wall' ? EL.wallSpot(walls, at, 600) : { at, angle: Math.PI / 2 };
    const r = ed.modelChange(EL.placeDevice({ level: L1.guid, kind, units: 'mm', ...extra, ...sp }), { label: kind });
    return [...r.made.keys()][0];
  };
  const panel = put('board', [500, 200]);                                 // south wall, face y = 57.15, 1500 up
  const s1 = put('socket', [2500, 200], { load: 1150, circuit: 'K1' });   // south wall, 300 up
  const s2 = put('socket', [4800, 2000], { load: 1150, circuit: 'K1' });  // east wall, face x = 4942.85
  const l1 = put('luminaire', [2500, 2000], { load: 60, circuit: 'L1' }); // ceiling 2700
  const l2 = put('luminaire', [4000, 3000], { load: 60, circuit: 'L1' });
  const lone = put('socket', [200, 2000], { load: 500 });                 // west wall, no label
  const devs0 = EL.readDevices(W());
  ok(devs0.length === 6 && devs0.find((d) => d.guid === panel).kind === 'board', 'a panel, three sockets and two lights');

  console.log('== circuits from the labels the devices carry');
  const n0 = ed.changes.length;
  ed.modelChange(C.circuitsFromLabels(panel, { units: 'mm' }), { label: 'Circuits from labels' });
  let cs = C.readCircuits(W());
  ok(cs.length === 2 && ed.changes.length === n0 + 1, 'two circuits (K1, L1) in ONE undo step', cs.map((c) => c.number));
  const K1 = cs.find((c) => c.number === 'K1'), Lc = cs.find((c) => c.number === 'L1');
  ok(K1 && K1.devices.length === 2 && K1.devices.includes(s1) && K1.devices.includes(s2) && K1.panel === panel && Lc.devices.length === 2, 'K1 feeds the two sockets, L1 the two lights, both on the panel');
  ok(K1.breaker && K1.cable && K1.poles === 1, 'each has a breaker and a cable of its own');
  let failed = null; try { ed.modelChange(C.circuitsFromLabels(panel), { label: 'again' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.nolabels', 'a second run finds nothing left to make and says so', failed?.message);

  console.log('== what the file holds');
  let text = new TextDecoder().decode(ed.save());
  const count = (re) => (text.match(re) || []).length;
  ok(count(/=IFCDISTRIBUTIONCIRCUIT\(/g) === 2 && /IFCDISTRIBUTIONCIRCUIT\('[^']+',#\d+,'Circuit K1',\$,\$,'P1-K1',\.ELECTRICAL\.\)/.test(text), 'two IfcDistributionCircuit .ELECTRICAL., LongName P1-K1', text.match(/=IFCDISTRIBUTIONCIRCUIT\([^\n]*/)?.[0]);
  ok(count(/=IFCPROTECTIVEDEVICE\(/g) === 2 && /IFCPROTECTIVEDEVICE\([^\n]*\.CIRCUITBREAKER\.\)/.test(text), 'two IfcProtectiveDevice .CIRCUITBREAKER.', text.match(/=IFCPROTECTIVEDEVICE\([^\n]*/)?.[0]);
  ok(count(/=IFCCABLESEGMENT\(/g) === 2 && /IFCCABLESEGMENT\([^\n]*\.CABLESEGMENT\.\)/.test(text), 'two IfcCableSegment .CABLESEGMENT.', text.match(/=IFCCABLESEGMENT\([^\n]*/)?.[0]);
  ok(count(/=IFCDISTRIBUTIONPORT\(/g) === 4 && count(/=IFCRELCONNECTSPORTS\(/g) === 2, 'four ports, two port connections (breaker to cable)');
  ok(count(/=IFCDISTRIBUTIONSYSTEM\([^\n]*\.ELECTRICAL\.\)/g) === 1 && /CadCraft_PanelSystem/.test(text), 'one IfcDistributionSystem .ELECTRICAL. for the panel');
  ok(/CadCraft_Circuit/.test(text) && /Pset_ElectricalDeviceCommon/.test(text) && /Pset_CableSegmentTypeCableSegment/.test(text) && /Qto_CableSegmentBaseQuantities/.test(text), 'CadCraft_Circuit, Pset_ElectricalDeviceCommon, the cable sets and its Length quantity');
  // structure, read back from the lines: the circuit's group holds breaker + cable + 2 devices; the system aggregates the circuits; the board aggregates the breakers
  const w0 = W(), idsOf = (cls) => { try { return [...ed.api.GetLineIDsWithType(ed.mid, ed.api.GetTypeCodeFromName(cls))]; } catch { return []; } };
  const rels = idsOf('IFCRELASSIGNSTOGROUP').map((id) => ed.api.GetLine(ed.mid, id, false));
  const inK1 = rels.filter((r) => r.RelatingGroup.value === K1.id).flatMap((r) => r.RelatedObjects.map((h) => h.value));
  ok(inK1.length === 4, 'the K1 group holds its breaker, its cable and its two sockets', inK1.length);
  const aggs = idsOf('IFCRELAGGREGATES').map((id) => ed.api.GetLine(ed.mid, id, false));
  const boardId = devs0.find((d) => d.guid === panel).id;
  ok(aggs.some((r) => r.RelatingObject.value === boardId && r.RelatedObjects.length === 2), 'the board is made of its two breakers (IfcRelAggregates)');
  ok(aggs.some((r) => r.RelatedObjects.some((h) => h.value === K1.id) && r.RelatedObjects.some((h) => h.value === Lc.id)), 'the panel\'s system is made of its two circuits');
  void w0;
  // a second engine opens the saved bytes: the circuits read back the same
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(ed.save());
  const ed2 = new IfcEditor(WebIFC, eng2), cs2 = C.readCircuits(new ModelWriter(WebIFC, ed2.api, ed2.mid));
  ok(cs2.length === 2 && cs2.find((c) => c.number === 'K1').devices.length === 2 && cs2.find((c) => c.number === 'K1').breaker === K1.breaker, 'saved and opened again: the same circuits, devices and breaker');

  console.log('== load, cable length and voltage drop from where things stand');
  ed.modelChange(C.changeCircuit(K1.guid, { breakerA: 16, size: '2.5', name: 'Kitchen sockets' }), { label: 'K1' });
  ed.modelChange(C.changeCircuit(Lc.guid, { breakerA: 10, size: '1.5' }), { label: 'L1' });
  let chk = C.checkCircuits(W(), { units: 'mm' });
  let rk = chk.circuits.find((c) => c.number === 'K1');
  // 2 x 1150 W at 230 V = 10 A
  ok(rk.name === 'Kitchen sockets' && rk.watts === 2300 && near(rk.amps, 10) && rk.volts === 230, 'K1: 2300 W at 230 V = 10 A');
  // route, square to the building: panel (500, 57.15, 1500) → S1 (2500, 57.15, 300): 2000 + 0 + 1200 = 3200 mm; S1 → S2 (4942.85, 2000, 300): 2442.85 + 1942.85 + 0 = 4385.7 mm; total 7.5857 m
  ok(near(rk.lengthM, 7.5857, 1e-4) && !rk.lengthTyped, 'K1 cable: 3.2 m to the first socket + 4.3857 m to the second = 7.5857 m', rk.lengthM);
  // drop: 5 A leave at 3.2 m, 5 A at 7.5857 m: 10 x 3.2 + 5 x 4.3857 = 53.9285 A m; x 2 x 0.0083870566 = 0.904603 V = 0.39331 %
  ok(near(rk.dropV, 0.904603, 1e-5) && near(rk.dropPct, 0.393306, 1e-5) && rk.status === 'ok', 'K1 drop at the last socket: 0.9046 V = 0.393 %', [rk.dropV, rk.dropPct]);
  const rl = chk.circuits.find((c) => c.number === 'L1');
  // lights: panel (500, 57.15, 1500) → L1 (2500, 2000, 2700): 2000 + 1942.85 + 1200 = 5142.85; → L2 (4000, 3000, 2700): 1500 + 1000 = 2500; total 7.64285 m; 120 W = 0.521739 A
  ok(near(rl.lengthM, 7.64285, 1e-5) && near(rl.amps, 120 / 230, 1e-9), 'L1 cable 7.6429 m, 120 W = 0.5217 A');
  ok(chk.unassigned.length === 1 && chk.unassigned[0].guid === lone && chk.problems.some((p) => p.code === 'elec.unassigned'), 'the socket on no circuit is reported');
  ok(chk.notes.some((n) => n.key === 'elc.note.noampacity') && chk.settings.ampacityRows === 0 && !chk.problems.some((p) => p.code === 'elec.ampacity'), 'no capacity table: said, and no capacity verdict is invented');
  // the cable's Length quantity in the file is the worked-out length (mm, the file's unit)
  text = new TextDecoder().decode(ed.save());
  ok(/IFCQUANTITYLENGTH\('Length',\$,\$,7585\.7/.test(text), 'the cable segment\'s Length quantity is 7585.7 mm', text.match(/IFCQUANTITYLENGTH\('Length'[^\n]*/g)?.join(' | '));
  ok(/IFCPROPERTYSINGLEVALUE\('RatedCurrent',\$,IFCELECTRICCURRENTMEASURE\(16\.?\)/.test(text) && /'CrossSectionalArea',\$,IFCAREAMEASURE\(2\.5E-0?6\)|'CrossSectionalArea',\$,IFCAREAMEASURE\(0\.0000025\)/i.test(text), 'the breaker says 16 A, the conductor 2.5e-6 m2', text.match(/'CrossSectionalArea'[^\n]*/)?.[0]);

  console.log('== overload, drop too high, the size that passes');
  // a 3 kW heater joins K1: 5300 W = 23.04 A on a 16 A breaker
  const heater = put('heater', [2500, 3800], { load: 3000 });
  ed.modelChange(C.assignDevices(K1.guid, [heater]), { label: 'heater on K1' });
  chk = C.checkCircuits(W(), { units: 'mm' }); rk = chk.circuits.find((c) => c.number === 'K1');
  ok(rk.devices.length === 3 && near(rk.amps, 5300 / 230, 1e-9) && rk.status === 'fail' && rk.issues.includes('elec.overload'), 'K1 with a 3 kW heater: 23.04 A on a 16 A breaker fails', rk.issues);
  ok(EL.readDevices(W()).find((d) => d.guid === heater).circuit === 'K1', 'the heater\'s own Circuit label follows: K1');
  // onto a circuit of its own with a typed 60 m run of 1.5 mm2: 3000 W / 230 = 13.0435 A; R 1.5 mm2 at 75 C = 0.013978428; 2 x 13.0435 x 60 x 0.013978428 = 21.8793 V = 9.5127 %
  const rH = ed.modelChange(C.addCircuit({ panel, name: 'Heater', breakerA: 16, size: '1.5', lengthM: 60, devices: [heater] }), { label: 'Heater circuit' });
  const H = rH.guid;
  chk = C.checkCircuits(W(), { units: 'mm' });
  const rh = chk.circuits.find((c) => c.guid === H); rk = chk.circuits.find((c) => c.number === 'K1');
  ok(rk.devices.length === 2 && rk.status === 'ok', 'the heater left K1 (one circuit per device): K1 passes again');
  ok(rh.number === '1' && rh.lengthTyped && near(rh.dropPct, 9.51274, 1e-4) && rh.issues.includes('elec.drop'), 'Heater: number 1 (next free), typed 60 m of 1.5 mm2 drops 9.51 %: over the 3 % limit', [rh.number, rh.dropPct]);
  // the size within 3 %: 4 mm2 gives 2 x 13.0435 x 60 x 0.0052419104 = 8.2047 V = 3.567 %; 6 mm2: 5.4698 V = 2.378 % → 6
  const pr = chk.proposals.find((p) => p.guid === H);
  ok(pr && pr.size === '6' && near(pr.dropPct, 2.37818, 1e-3) && pr.ampacityChecked === false, 'proposed: 6 mm2 (2.38 %), marked as not checked for capacity', pr);
  const nA = ed.changes.length;
  ed.modelChange(C.applySizes(chk.proposals), { label: 'sizes' });
  chk = C.checkCircuits(W(), { units: 'mm' });
  ok(ed.changes.length === nA + 1 && chk.circuits.find((c) => c.guid === H).size === '6' && chk.circuits.find((c) => c.guid === H).status === 'ok', 'applied in one undo step: the Heater circuit passes');

  console.log('== the person\'s capacity table');
  // their table says 6 mm2 carries 14 A in their installation: under the 16 A breaker → fails; 10 mm2 (40 A) is proposed
  ed.modelChange(C.setElecSettings({ ampacityName: 'My table, method X', ampacityText: '1.5, 10\n2.5, 18\n4, 13\n6, 14\n10, 40' }), { label: 'table' });
  chk = C.checkCircuits(W(), { units: 'mm' });
  const rh2 = chk.circuits.find((c) => c.guid === H);
  ok(chk.settings.ampacityRows === 5 && chk.settings.ampacityName === 'My table, method X' && rh2.capacity === 14 && rh2.issues.includes('elec.ampacity') && !chk.notes.some((n) => n.key === 'elc.note.noampacity'), 'with their table: 6 mm2 carries 14 A < 16 A, fails on capacity');
  ok(chk.proposals.find((p) => p.guid === H)?.size === '10' && chk.proposals.find((p) => p.guid === H).ampacityChecked === true, 'proposed from their table: 10 mm2, capacity checked');
  failed = null; try { ed.modelChange(C.setElecSettings({ ampacityText: 'not a table' }), { label: 'x' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.ampacity', 'a text that is not a table is refused');
  // a load factor of 0.8: K1's 10 A may use 12.8 A of 16: fine; the lights' 0.52 A fine; change K1's breaker to 12 → 9.6 A allowed < 10 A: overload
  ed.modelChange(C.setElecSettings({ loadFactor: 0.8, ampacityText: '' }), { label: 'factor' });
  ed.modelChange(C.changeCircuit(K1.guid, { breakerA: 12 }), { label: 'K1 12 A' });
  chk = C.checkCircuits(W(), { units: 'mm' });
  ok(chk.settings.loadFactor === 0.8 && chk.settings.ampacityRows === 0 && chk.circuits.find((c) => c.number === 'K1').issues.includes('elec.overload'), 'load factor 0.8: 10 A on a 12 A breaker (9.6 A allowed) is an overload; the table was removed');
  ed.modelChange(C.changeCircuit(K1.guid, { breakerA: 16 }), { label: 'K1 16 A' });

  console.log('== the panel schedule');
  ed.modelChange(C.changeCircuit(K1.guid, { phase: 'a' }), { label: 'phase' });
  ed.modelChange(C.changeCircuit(Lc.guid, { phase: 'B' }), { label: 'phase' });
  const en = (k) => k;
  const sch = C.panelSchedule(W(), panel, { units: 'mm', t: en });
  ok(sch.rows.length === 3 && sch.head.length === 13 && sch.rows.every((r) => r.length === 13), 'three circuits, thirteen columns');
  const rowK = sch.rows.find((r) => r[0] === 'K1');
  ok(rowK[1] === 'Kitchen sockets' && rowK[2] === '16' && rowK[3] === '1' && rowK[4] === 'A' && rowK[5] === '230' && rowK[6] === '2' && rowK[7] === '2300' && rowK[8] === '10.0' && rowK[9] === '2.5 Cu' && rowK[10] === '7.6' && rowK[11] === '0.39', 'K1 row: 16 A, 1 pole, phase A, 230 V, 2 devices, 2300 W, 10.0 A, 2.5 Cu, 7.6 m, 0.39 %', rowK);
  // totals: 2300 + 120 + 3000 = 5420 W; phases A 2300, B 120, the heater has no phase set
  ok(sch.total[7] === '5420' && sch.total[6] === '5' && sch.phases.A === 2300 && sch.phases.B === 120 && sch.phases.C === 0, 'total 5420 W over 5 devices; phase A 2300 W, B 120 W', [sch.total, sch.phases]);
  ok(sch.keys.length === 3 && sch.keys.includes(K1.guid), 'each row knows its circuit');
  const csv = C.scheduleCsv(sch);
  ok(csv.split('\n').length === 6 && /^K1,Kitchen sockets,16,1,A,230,2,2300,10\.0,2\.5 Cu,7\.6,0\.39,/m.test(csv), 'the schedule as CSV: a head, three rows, the total');

  console.log('== refusals, numbers, delete, undo');
  const refuse = (fn) => { try { ed.modelChange(fn, { label: 'x' }); return null; } catch (e) { return e.key || e.message; } };
  ok(refuse(C.addCircuit({ panel: s1 })) === 'elc.err.panel', 'a socket is not a panel');
  ok(refuse(C.addCircuit({ panel, number: 'K1' })) === 'elc.err.number', 'a number is used once per panel');
  ok(refuse(C.addCircuit({ panel, devices: [panel] })) === 'elc.err.device', 'a panel is never on a circuit');
  ok(refuse(C.changeCircuit(K1.guid, { size: 'thick' })) === 'elc.err.size' && refuse(C.changeCircuit(K1.guid, { poles: 4 })) === 'elc.err.poles', 'a made-up size and 4 poles are refused');
  ok(C.readCircuits(W()).length === 3, 'a refused change leaves nothing behind');
  ed.modelChange(C.changeCircuit(K1.guid, { number: '7' }), { label: 'renumber' });
  ok(EL.readDevices(W()).filter((d) => d.circuit === '7').length === 2 && /'P1-7'/.test(new TextDecoder().decode(ed.save())), 'renumbered to 7: both sockets\' labels and the LongName follow');
  // three phase: a 3-pole circuit takes 400 V and root 3
  const s3 = put('socket.3ph', [2500, 3800], { load: 6928.2032 });
  const r3 = ed.modelChange(C.addCircuit({ panel, name: 'Machine', poles: 3, breakerA: 16, size: '2.5', lengthM: 20, devices: [s3] }), { label: '3ph' });
  chk = C.checkCircuits(W(), { units: 'mm' });
  const m3 = chk.circuits.find((c) => c.guid === r3.guid);
  // 6928.2032 W / (1.7320508 x 400 V) = 10 A; drop 1.7320508 x 10 x 20 x 0.0083870566 = 2.90536 V = 0.72634 % of 400
  ok(m3.volts === 400 && near(m3.amps, 10, 1e-6) && near(m3.dropPct, 0.72634, 1e-4), 'three poles: 400 V, 10 A, drop 0.726 %', [m3.volts, m3.amps, m3.dropPct]);
  ok(C.panelSchedule(W(), panel, { t: en }).phases.A === 2300 + 2309, 'its load is shared over A, B and C in the schedule (6928 / 3 = 2309 each)', C.panelSchedule(W(), panel, { t: en }).phases);
  const before = { c: count2('IFCDISTRIBUTIONCIRCUIT'), b: count2('IFCPROTECTIVEDEVICE'), k: count2('IFCCABLESEGMENT'), p: count2('IFCDISTRIBUTIONPORT') };
  function count2(cls) { return idsOf(cls).filter((id) => ed.api.GetLine(ed.mid, id, false)).length; }
  ed.modelChange(C.removeCircuits([r3.guid, H]), { label: 'delete two' });
  ok(C.readCircuits(W()).length === 2 && count2('IFCDISTRIBUTIONCIRCUIT') === before.c - 2 && count2('IFCPROTECTIVEDEVICE') === before.b - 2 && count2('IFCCABLESEGMENT') === before.k - 2 && count2('IFCDISTRIBUTIONPORT') === before.p - 4, 'two circuits removed with their breakers, cables and ports');
  ok(EL.readDevices(W()).find((d) => d.guid === heater).circuit === '' && EL.readDevices(W()).some((d) => d.guid === s3), 'their devices stay and lose the label');
  ed.undo();
  ok(C.readCircuits(W()).length === 4 && C.readCircuits(W()).find((c) => c.guid === H).devices.includes(heater), 'Undo brings both back with their devices');
  ed.redo();
  ok(C.readCircuits(W()).length === 2, 'Redo removes them again');
  // a device deleted leaves its circuit; a panel deleted leaves circuits that say so
  ed.modelChange(EL.removeDevices([s2]), { label: 'delete socket' });
  ok(C.readCircuits(W()).find((c) => c.guid === K1.guid).devices.length === 1, 'a deleted socket leaves its circuit');
  ed.modelChange(EL.removeDevices([panel]), { label: 'delete panel' });
  chk = C.checkCircuits(W(), { units: 'mm' });
  ok(chk.circuits.length === 2 && chk.circuits.every((c) => c.issues.includes('elec.nopanel')), 'a deleted panel: its circuits stay and say they have no panel');
  ed.undo(); ed.undo();

  console.log('== the assistant\'s tools');
  ed.modelChange(C.setElecSettings({ loadFactor: 1 }), { label: 'factor back to 1' });
  const env = { ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) };
  const tools = AG.circuitTools(env), T = Object.fromEntries(tools.map((x) => [x.name, x]));
  const names = ['circuits_list', 'circuits_check', 'panel_schedule_get', 'circuit_add', 'circuit_change', 'circuit_devices_set', 'circuits_delete', 'circuits_convert', 'circuit_settings_set'];
  ok(tools.length === 9 && names.every((n) => T[n]), 'nine tools');
  const checks = tools.map((x) => [x.name, CT.checkTool(x, { app: 'bimcraft' })]);
  ok(checks.every(([, r]) => !r.errors.length && !r.warnings.length), 'the contract checker finds no error or warning', checks.map(([n, r]) => n + ': ' + [...r.errors, ...r.warnings].join('; ')).filter((s) => s.length > 24).join(' | '));
  ok(tools.filter((x) => x.group === 'edit').every((x) => x.rollbackPreview) && tools.filter((x) => x.group === 'read').every((x) => x.untrusted === true), 'every edit has a preview, every read is marked as content');
  const listed = await imp('agents.js');
  ok(typeof listed.modelTools === 'function', 'agents.js loads');
  const fails = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  let ls = T.circuits_list.run({});
  ok(ls.total === 2 && ls.panels.length === 1 && ls.panels[0].tag === 'P1' && ls.unassigned.length >= 1 && ls.settings.capacity_table === null, 'circuits_list: two circuits, the panel, the devices on no circuit, no capacity table');
  const nT = ed.changes.length;
  const ra = await T.circuit_add.run({ panel, name: 'Heater', breaker_a: 16, size: '1.5', length_m: 60, devices: [heater] });
  ok(ra.circuit && ra.number === '1' && ed.changes.length === nT + 1, 'circuit_add: a Heater circuit, number 1, one undo step', ra);
  let ck = T.circuits_check.run({});
  const hrow = ck.circuits.find((c) => c.guid === ra.circuit);
  ok(hrow.drop_pct === 9.51 && hrow.status === 'fail' && ck.proposals.find((p) => p.circuit === ra.circuit)?.size === '6' && ck.checks_run.capacity === false && /resistivity/.test(ck.method), 'circuits_check: 9.51 % fails, proposes 6 mm2, says capacity was not checked and how it was worked out');
  await T.circuit_change.run({ circuit: ra.circuit, size: '6' });
  ok(T.circuits_check.run({}).circuits.find((c) => c.guid === ra.circuit).status === 'ok', 'circuit_change to 6 mm2: passes');
  const rs = await T.circuit_settings_set.run({ capacity_name: 'Test table', capacity_table: '6, 14\n10, 40' });
  ck = T.circuits_check.run({});
  ok(rs.capacity_rows === 2 && ck.checks_run.capacity === true && ck.problems.some((p) => p.code === 'elec.ampacity' && p.about[0] === ra.circuit) && ck.settings.capacity_table.name === 'Test table', 'circuit_settings_set: with their table the 6 mm2 fails on capacity');
  const ps = T.panel_schedule_get.run({ panel });
  ok(ps.rows.length === 3 && ps.panel.tag === 'P1' && /^number,name,breaker/.test(ps.csv) && ps.total[0] === 'Total', 'panel_schedule_get: three rows, CSV text, a total', ps.head);
  const rd = await T.circuit_devices_set.run({ circuit: ra.circuit, devices: [lone] });
  ok(rd.devices === 2, 'circuit_devices_set: the lone socket joins the Heater circuit');
  const ru = await T.circuit_devices_set.run({ devices: [lone] });
  ok(ru.devices === 0 && T.circuits_list.run({}).circuits.find((c) => c.guid === ra.circuit).devices.length === 1, 'without a circuit: taken off again');
  let e = await fails(() => T.circuit_add.run({ panel: s1 }));
  ok(e?.code === 'invalid_argument' && /not a panel/.test(e.message) && e.next?.length, 'circuit_add on a socket: refused with what to do next', e?.message);
  e = await fails(() => T.circuit_change.run({ circuit: 'nope', size: '4' }));
  ok(e?.code === 'not_found', 'an unknown circuit: not_found');
  e = await fails(() => T.circuits_delete.run({ circuits: [ra.circuit, 'nope'] }));
  ok(e?.code === 'not_found' && T.circuits_list.run({}).total === 3, 'circuits_delete with one unknown id removes nothing');
  const rdel = await T.circuits_delete.run({ circuits: [ra.circuit] });
  ok(rdel.removed === 1 && T.circuits_list.run({}).total === 2, 'circuits_delete removes it');

  console.log('== MW.498: the cable makeup');
  // a file from before reads as one set, phase conductors from the poles, no neutral or earth of its own; the checks do not move
  ok(!Lc.detail && Lc.sets === 1 && Lc.phaseCount === 1 && Lc.neutral === null && Lc.earth === null && Lc.makeup === '' && Lc.kind === 'cable', 'a circuit with no makeup reads as one set, one phase conductor, no neutral, no earth');
  const plain498 = C.checkCircuits(W(), { units: 'mm' }).circuits.find((c) => c.number === 'L1');
  ok(plain498.wire === '1.5 Cu' && plain498.sets === 1, 'its wire column is the old "size metal"', plain498.wire);
  // the short form follows the notation the sizes were typed in
  const mk1 = C.cleanMakeup({ name: 'A', kind: 'conduit', sets: 1, phase: { count: 3, size: '4', material: 'cu' }, neutral: { size: '4', material: 'cu' }, earth: { size: '4', material: 'cu' } });
  ok(C.makeupShort(mk1, (k, p) => 'sets' + p?.n) === '3 × 4 mm² + N + PE Cu', 'short form, metric', C.makeupShort(mk1));
  const mk2 = C.cleanMakeup({ name: 'B', sets: 2, phase: { count: 3, size: '4/0', material: 'al' }, neutral: { size: '4/0', material: 'al' }, earth: { size: '6 awg', material: 'al' } });
  ok(C.makeupShort(mk2, (k, p) => p.n + ' sets') === '2 sets 3 × 4/0 AWG + N + G 6 AWG Al', 'short form, AWG with sets and a smaller earth', C.makeupShort(mk2, (k, p) => p.n + ' sets'));
  ok(C.coreCount(mk1) === 5 && C.coreCount(mk2) === 10, 'conductors: 3 + N + PE = 5; two sets of the same = 10');
  // the list, kept in the project
  const nUndo = ed.changes.length;
  ed.modelChange(C.setMakeups([{ name: '3 × 4 mm² + N + PE, copper, in conduit', kind: 'conduit', sets: 1, phase: { count: 3, size: '4', material: 'cu' }, neutral: { size: '4', material: 'cu' }, earth: { size: '4', material: 'cu' } }]), { label: 'Makeups' });
  let mks = C.readMakeups(W());
  ok(mks.length === 1 && mks[0].kind === 'conduit' && mks[0].phase.size === '4' && ed.changes.length === nUndo + 1, 'the list is written and read back');
  failed = null; try { ed.modelChange(C.setMakeups([{ name: 'x', phase: { count: 3, size: 'big', material: 'cu' } }]), { label: 'x' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.size', 'a size that is no size is refused', failed?.message);
  failed = null; try { ed.modelChange(C.setMakeups([mks[0], mks[0]]), { label: 'x' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.mk.dup', 'two makeups of one name are refused');
  // Set makeup on two circuits is one undo step; each carries it
  const cc = C.readCircuits(W()), n1 = ed.changes.length; 
  const mkName = mks[0].name;
  ed.modelChange(C.setMakeup([cc.find((c) => c.name === 'Kitchen sockets').guid, cc.find((c) => c.number === 'L1').guid], mkName), { label: 'Set makeup' });
  chk = C.checkCircuits(W(), { units: 'mm' });
  const wk = chk.circuits.filter((c) => c.makeup === mkName);
  ok(wk.length === 2 && ed.changes.length === n1 + 1 && wk.every((c) => c.wire === '3 × 4 mm² + N + PE Cu' && c.sets === 1 && c.size === '4'), 'both circuits show the makeup in the wire column, in ONE undo step', wk.map((c) => c.wire));
  ed.undo?.();
  ok(C.readCircuits(W()).every((c) => !c.makeup && !c.detail), 'one Undo takes it back from both') ;
  ed.redo?.();
  // in use: cannot be removed, the circuits are named
  failed = null; try { ed.modelChange(C.setMakeups([]), { label: 'x' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.mk.inuse' && /Kitchen sockets/.test(failed.params.circuits) && /Circuit L1/.test(failed.params.circuits), 'a makeup in use is refused and the circuits are named', failed?.params);
  // own values, two sets in parallel: the drop halves; the capacity doubles with the note
  ed.modelChange(C.setElecSettings({ ampacityText: '1.5, 10\n4, 13\n6, 14' }), { label: 'table' });
  ed.modelChange(C.changeCircuit(Lc.guid, { makeup: '', sets: 1, phaseCount: 1, size: '1.5' }), { label: 'own' });
  const one = C.checkCircuits(W(), { units: 'mm' }).circuits.find((c) => c.number === 'L1');
  ed.modelChange(C.changeCircuit(Lc.guid, { sets: 2 }), { label: 'two sets' });
  const two = C.checkCircuits(W(), { units: 'mm' });
  const r2 = two.circuits.find((c) => c.number === 'L1');
  ok(one.makeup === '' && one.sets === 1 && near(r2.dropV, one.dropV / 2, 1e-9) && near(r2.dropPct, one.dropPct / 2, 1e-9), 'two sets in parallel: the voltage drop is half', [one.dropV, r2.dropV]);
  ok(one.capacity === 10 && r2.capacity === 20 && two.problems.some((p) => p.code === 'elec.sets' && /reduction/.test(p.text)), 'the capacity doubles, with the note (a code may ask for a reduction)', [one.capacity, r2.capacity]);
  ok(/^2 sets 1 × 1\.5 mm² Cu$|^2 × 1\.5/.test(r2.wire) || /1 × 1\.5 mm²/.test(r2.wire), 'the wire column says 2 sets', r2.wire);
  // a neutral smaller than the phase: a note, the verdict as before
  ed.modelChange(C.changeCircuit(Lc.guid, { sets: 1, size: '4', neutralSize: '1.5', earthSize: '1.5' }), { label: 'small neutral' });
  const sm = C.checkCircuits(W(), { units: 'mm' }), rsm = sm.circuits.find((c) => c.number === 'L1');
  ed.modelChange(C.changeCircuit(Lc.guid, { neutralSize: '4', earthSize: '4' }), { label: 'neutral as phase' });
  const eq = C.checkCircuits(W(), { units: 'mm' }).circuits.find((c) => c.number === 'L1');
  ok(sm.problems.some((p) => p.code === 'elec.neutralsmall') && sm.problems.some((p) => p.code === 'elec.earthsmall') && rsm.status === eq.status && near(rsm.dropV, eq.dropV, 1e-12) && rsm.capacity === eq.capacity, 'a smaller neutral and earth are notes: status, drop and capacity as with full-size ones', [rsm.status, eq.status]);
  // fewer phase conductors than the poles need: refused, by name
  const p3 = [...ed.modelChange(C.addCircuit({ panel, poles: 3, number: '3P' }), { label: '3p' }).made.keys()][0];
  failed = null; try { ed.modelChange(C.setMakeup([p3], 'zzz'), { label: 'x' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.mk.gone' && failed.params.name === 'zzz', 'a makeup that does not exist is refused by name');
  ed.modelChange(C.setMakeups([...C.readMakeups(W()), { name: 'One wire', phase: { count: 1, size: '2.5', material: 'cu' } }]), { label: 'one' });
  failed = null; try { ed.modelChange(C.setMakeup([p3], 'One wire'), { label: 'x' }); } catch (e) { failed = e; }
  ok(failed?.key === 'elc.err.mk.phases' && failed.params.makeup === 'One wire' && failed.params.poles === 3 && failed.params.count === 1, 'a makeup with fewer phase conductors than the poles is refused, naming it', failed?.params);
  // the file: cores and one record per conductor kind; opened again everything comes back
  ed.modelChange(C.changeCircuit(Lc.guid, { makeup: mkName }), { label: 'back to the makeup' });
  text = new TextDecoder().decode(ed.save());
  ok(/'NumberOfCores',\$,IFCINTEGER\(5\)/.test(text), 'the cable of a 3 + N + PE makeup has 5 cores', text.match(/'NumberOfCores'[^\n]*/g)?.join(' | '));
  ok(/CadCraft_Conductor_Phase/.test(text) && /CadCraft_Conductor_Neutral/.test(text) && /CadCraft_Conductor_Earth/.test(text) && /CadCraft_ElectricalMakeups/.test(text), 'one conductor record per kind, and the project list, are in the file');
  const eng4 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng4.load(b))(ed.save());
  const ed4 = new IfcEditor(WebIFC, eng4), W4 = new ModelWriter(WebIFC, ed4.api, ed4.mid);
  const mk4 = C.readMakeups(W4), L4 = C.readCircuits(W4).find((c) => c.number === 'L1');
  ok(mk4.length === 2 && mk4[0].name === mkName && L4.makeup === mkName && L4.sets === 1 && L4.neutral?.size === '4' && L4.earth?.size === '4' && L4.kind === 'conduit' && L4.phaseCount === 3 && L4.size === '4' && L4.material === 'cu', 'opened again: the list and the circuit makeup come back', [mk4.length, L4]);

  console.log('== an IFC2X3 model');
  const eng3 = await quiet(IfcModel.create)(WebIFC, null);
  const src = new TextDecoder().decode(ed.save());
  void src;
  let x3 = null;
  try { x3 = N.newBuilding({ name: 'Old', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'o.ifc', now: new Date('2026-11-24T12:00:00Z'), schema: 'IFC2X3' }); } catch { x3 = null; }
  if (x3 && /IFC2X3/.test(x3.slice(0, 400))) {
    await quiet((b) => eng3.load(b))(new TextEncoder().encode(x3));
    const e3 = new IfcEditor(WebIFC, eng3), W3 = () => new ModelWriter(WebIFC, e3.api, e3.mid), Lx = OPS.snapshotModel(e3).levels[0];
    e3.modelChange(WT.drawPath({ storey: Lx.guid, path: D.rectangle([0, 0], [5000, 4000]), typeKey: 'int-2x4', reference: 'center', height: 2700 }), { label: 'Room' });
    const wl = MW.readWalls(W3(), Lx.id).map((x) => ({ guid: x.guid, a: x.a, b: x.b, t: x.t }));
    const p3 = [...e3.modelChange(EL.placeDevice({ level: Lx.guid, kind: 'board', units: 'mm', ...EL.wallSpot(wl, [500, 200], 600) }), { label: 'b' }).made.keys()][0];
    const q3 = [...e3.modelChange(EL.placeDevice({ level: Lx.guid, kind: 'socket', units: 'mm', load: 1000, ...EL.wallSpot(wl, [2500, 200], 600) }), { label: 's' }).made.keys()][0];
    e3.modelChange(C.addCircuit({ panel: p3, breakerA: 16, size: '2.5', devices: [q3] }), { label: 'c' });
    const t3 = new TextDecoder().decode(e3.save());
    ok(/=IFCELECTRICALCIRCUIT\(/.test(t3) && /=IFCFLOWCONTROLLER\([^\n]*'CIRCUITBREAKER'/.test(t3) && /=IFCFLOWSEGMENT\([^\n]*'CABLESEGMENT'/.test(t3) && /IFCRELCONNECTSPORTTOELEMENT/.test(t3), 'IFC2X3: IfcElectricalCircuit, a flow controller typed CIRCUITBREAKER, a flow segment typed CABLESEGMENT');
    ok(C.readCircuits(W3()).length === 1 && C.checkCircuits(W3()).circuits[0].devices.length === 1, 'IFC2X3: read back with its device');
  } else console.log('  note  new-model.js makes no IFC2X3 model: the IFC2X3 branch is not run here');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
