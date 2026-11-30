/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --plant` (FX.614, 2026-11-28): hydronic plant in Build › Equipment (mep/plant.js: air-cooled chiller,
 * water-cooled chiller, air-to-water heat pump) and the VRF outdoor unit's heat-pump / heat-recovery kinds (mep/hvac.js). The kinds
 * and their ports and sizes (DOM-free), a model with water pipes fixed to the ports (IFC4 + IFC2X3), the Connections check, the
 * files (IfcOpenShell reads the classes and property sets back when its venv exists). `--only data|ifc` runs one section.
 */
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export async function plantMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const want = (k) => !only || only === k;
  const E = await import(path.join(APP, 'mep/equipment.js'));
  const H = await import(path.join(APP, 'mep/hvac.js'));
  const PL = await import(path.join(APP, 'mep/plant.js'));
  const M = await import(path.join(APP, 'mep-model.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plant-'));
  const PY = path.join(ROOT, 'tools/detailcraft-test/venv/bin/python');
  const names = (k, v = {}) => E.buildEquipment(k, v).built.ports.map((p) => p.name).join(',');
  const portsOf = (k, v = {}) => Object.fromEntries(E.buildEquipment(k, v).built.ports.map((p) => [p.name, p]));
  const refused = (k, v) => { try { E.buildEquipment(k, v); return null; } catch (e) { return e.key || String(e); } };

  if (want('data')) {
    console.log('== the plant kinds (DOM-free)');
    const kinds = ['chiller-air', 'chiller-water', 'heatpump-aw'];
    ok(kinds.every((k) => E.EQUIPMENT[k] && E.EQUIPMENT_KINDS.filter((x) => x === k).length === 1) && PL.registerPlant().length === 3 && H.registerHvac().length === 7, 'three kinds join the MEP equipment table once (and the split / VRF pack still has its seven)');
    ok(names('chiller-air') === 'chw-out,chw-in' && names('chiller-water') === 'chw-out,chw-in,cdw-in,cdw-out' && names('heatpump-aw') === 'hw-out,hw-in,drain', 'ports: air-cooled chilled water out/in; water-cooled adds condenser water in/out; heat pump water out/in + condensate', names('chiller-water'));
    const w = portsOf('chiller-water');
    ok(w['chw-out'].system === 'chw' && w['chw-out'].direction === 'out' && w['chw-in'].direction === 'in' && w['cdw-in'].system === 'cdw' && w['cdw-in'].direction === 'in' && w['cdw-out'].direction === 'out', 'chilled water out / in on system chw, condenser water in / out on system cdw');
    ok(M.PIPE_SYSTEMS.cdw?.ifc === 'CONDENSERWATER', 'condenser water is a pipe system of its own (IFC CONDENSERWATER)');
    const hp = portsOf('heatpump-aw');
    ok(hp['hw-out'].system === 'hhw' && portsOf('heatpump-aw', { system: 'chw' })['hw-out'].system === 'chw' && hp.drain.system === 'cond' && hp.drain.direction === 'out', 'heat pump circuit is heating water by default, chilled water when picked; condensate drain out');
    const cls = (k) => E.EQUIPMENT[k].cls.join(' ');
    ok(cls('chiller-air') === 'IFCCHILLER IFCCHILLERTYPE AIRCOOLED IFCENERGYCONVERSIONDEVICE IFCCHILLERTYPE AIRCOOLED' && cls('chiller-water').endsWith('WATERCOOLED') && cls('heatpump-aw').startsWith('IFCCHILLER IFCCHILLERTYPE AIRCOOLED'), 'IFC: chillers are IfcChiller AIRCOOLED / WATERCOOLED (IFC2X3: IfcEnergyConversionDevice + IfcChillerType); the heat pump is an air-cooled IfcChiller');
    ok(E.EQUIPMENT['chiller-air'].objectType === 'Air-cooled chiller' && E.EQUIPMENT['chiller-water'].objectType === 'Water-cooled chiller' && E.EQUIPMENT['heatpump-aw'].objectType === 'Air-to-water heat pump', 'ObjectType says which one it is');
    // sizes from the flow
    ok(PL.waterSize('auto', 'chiller-air', '300', 'chw') === '4' && PL.waterSize('auto', 'chiller-air', '1000', 'chw') === '6' && PL.waterSize('auto', 'chiller-air', '100', 'chw') === '2', 'auto sizes: 100 kW chilled water 2 in, 300 kW 4 in, 1000 kW 6 in (at most 2.4 m/s)', [100, 300, 1000].map((k) => PL.waterSize('auto', 'chiller-air', String(k), 'chw')).join());
    const f = PL.flows('chiller-water', 300);
    ok(Math.abs(f.chw - 300 / (4.186 * 5.5)) < 1e-9 && Math.abs(f.cdw - 360 / (4.186 * 5.5)) < 1e-9 && f.hw === 0, 'flows: chilled 300 kW at 5.5 K = 13.03 L/s; condenser carries the heat rejected (capacity × 1.2)');
    ok(PL.flows('heatpump-aw', 40).hw > 1.9 && PL.flows('heatpump-aw', 40).hw < 1.92 && PL.flows('heatpump-aw', 40).chw === 0, 'heat pump 40 kW at 5 K = 1.91 L/s heating water');
    ok(portsOf('chiller-water', { capacity: '300' })['cdw-in'].nominal === '4' && portsOf('chiller-air', { capacity: '300', size: '6' })['chw-out'].nominal === '6' && portsOf('chiller-air', { capacity: '500' })['chw-out'].nominal === '5', 'a connection set to auto takes the table\'s size; a picked size is used as typed', portsOf('chiller-air', { capacity: '500' })['chw-out'].nominal);
    ok(Math.abs(portsOf('chiller-air', { size: '4' })['chw-out'].size - 4.5 * 25.4) < 1e-6, 'port outside diameter is the steel pipe\'s (4 in = 114.3 mm)');
    ok(refused('chiller-air', { length: 1000 }) === 'mep.eq.err.fit' && refused('chiller-air', { width: 400, size: '12' }) === 'mep.eq.err.fit' && refused('chiller-water', { capacity: '999' }) === 'mep.eq.err.value', 'sizes that do not fit, or a capacity not offered, are refused with the usual messages');
    // honest information
    const info = PL.plantInfo('chiller-air', E.equipmentValues('chiller-air', {}));
    ok(info.kw === 300 && info.mode === 'Cooling only' && info.inputKw === 100 && info.clear.sides === 1500 && PL.plantInfo('heatpump-aw', E.equipmentValues('heatpump-aw', {})).basis === 'Heating' && PL.clearancesOf('chiller-water', { length: 3200 }).ends === 3200, 'plantInfo: capacity, mode, a typical electrical input (capacity / COP 3.0), clearances (the water-cooled chiller keeps its tube pull free)');
    // library item
    const LI = await import(path.join(APP, 'libitem.js'));
    for (const k of kinds) {
      const item = E.equipmentItem(k, {}, { name: k });
      const v = LI.validateItem(item, { partial: true });
      const rest = (v.errors || []).filter((e) => !(/^ports\[\d+\]\.system/.test(e) && ['refl', 'refg', 'cond', 'cdw'].includes(item.ports[Number(/\[(\d+)\]/.exec(e)[1])]?.system)));
      ok(!rest.length && item.ifc.class === 'IfcChiller', k + ': a LibraryCraft item, IfcChiller ' + item.ifc.predefined + ' (valid but for the condenser / condensate port systems)', JSON.stringify(rest).slice(0, 200));
    }
    // VRF kinds
    ok(names('vrf-outdoor') === 'ref-liquid,ref-gas' && names('vrf-outdoor', { mode: 'heatpump' }) === 'ref-liquid,ref-gas' && names('vrf-outdoor', { mode: 'cooling' }) === 'ref-liquid,ref-gas' && names('vrf-outdoor', { mode: 'heatrecovery' }) === 'ref-liquid,ref-gas,ref-hpgas', 'VRF outdoor unit: cooling only and heat pump are two pipes (as before); heat recovery adds the high-pressure gas port');
    ok(portsOf('vrf-outdoor', { mode: 'heatrecovery' })['ref-hpgas'].system === 'refg' && E.equipmentDefaults('vrf-outdoor').mode === 'heatpump' && refused('vrf-outdoor', { mode: 'nonsense' }) === 'mep.eq.err.value', 'the third pipe is a gas line; the default stays a heat pump; unknown kinds refused');
    const fake = (kind, x, y, extra = {}) => ({ id: x + y, guid: kind + x, kind, values: E.equipmentValues(kind, extra), x, y, z: 0, rot: 0 });
    const pl = H.planLineSet(fake('vrf-outdoor', 0, 0, { mode: 'heatrecovery' }), fake('split-ducted', 5000, 2000, { capacity: '7.1' }));
    ok(pl.runs?.length === 2 && pl.runs.every((r) => r.ends[0].port !== 'ref-hpgas'), 'Line set on a heat-recovery unit draws liquid and the low-pressure gas, never the high-pressure line (that one is piped with Pipe)', JSON.stringify(pl.error || pl.runs?.map((r) => r.ends[0].port)));
  }

  if (want('ifc')) {
    const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
    const OPS = await import(path.join(APP, 'model-ops.js'));
    const N = await import(path.join(APP, 'new-model.js'));
    const C = await import(path.join(APP, 'mep/connections.js'));
    const P = await import(path.join(APP, 'mep/ports.js'));
    const editorFor = async (bytes) => {
      const eng = await quiet(IfcModel.create)(WebIFC, null);
      await quiet((b) => eng.load(b))(bytes);
      const ed = new IfcEditor(WebIFC, eng);
      return { ed, levels: OPS.snapshotModel(ed).levels, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
    };
    for (const schema of ['IFC4', 'IFC2X3']) {
      console.log('== a chiller plant with water pipes on a ' + schema + ' model');
      const b = schema === 'IFC2X3' ? await editorFor(fs.readFileSync(path.join(ROOT, 'tools/detailcraft-test/fixtures/ios-steel-ifc2x3.ifc')))
        : await editorFor(new TextEncoder().encode(N.newBuilding({ name: 'Plant', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'p.ifc', now: new Date('2026-11-28T12:00:00Z') })));
      const L1 = b.levels[0].guid;
      const go = (o, label) => b.ed.modelChange(o, { label });
      const place = (kind, x, y, z, values, tag, rot = 0) => [...go(E.placeEquipment({ storey: L1, kind, values, x, y, z, rot, tag, name: kind }), kind).made.keys()][0];
      const ch = place('chiller-water', 0, 0, 0, { capacity: '300' }, 'CH-1');
      const pump = place('pump', 6000, 0, 0, { size: '4', system: 'chw' }, 'P-1');
      const ach = place('chiller-air', 0, 8000, 0, { capacity: '500' }, 'CH-2');
      const hpu = place('heatpump-aw', 12000, 8000, 0, { capacity: '40' }, 'HP-1');
      const vrf = place('vrf-outdoor', 12000, 0, 0, { capacity: '22.4', mode: 'heatrecovery' }, 'ODU-1');
      const eqs = () => E.readEquipment(b.w());
      const byG = (g) => eqs().find((e) => e.guid === g);
      ok(eqs().length === 5 && byG(ch)?.kind === 'chiller-water' && byG(hpu)?.values.capacity === '40' && byG(vrf)?.values.mode === 'heatrecovery', 'five pieces read back with their kinds and values (IfcChiller is read as equipment)', eqs().map((e) => e.kind).join());
      // a chilled water pipe from the chiller's chilled-water out to the pump's inlet, fixed to both ports
      const pa = E.portsAt(byG(ch)).find((p) => p.name === 'chw-out'), pb = E.portsAt(byG(pump)).find((p) => p.name === 'in');
      const mid = Math.max(pa.at[0], pb.at[0]);
      const runs0 = M.readRuns(b.w()).length;
      let err = null;
      try {
        go(M.placeRun({ storey: L1, kind: 'pipe', system: 'chw', mat: 'steel', cls: '40', size: '4', points: [pa.at, [pa.at[0] + 300, pa.at[1], pa.at[2]], [pa.at[0] + 300, pb.at[1], pb.at[2]], pb.at], ends: [{ eq: ch, port: 'chw-out' }, { eq: pump, port: 'in' }] }), 'chilled water pipe');
      } catch (e) { err = e.key || e.message; }
      void mid;
      ok(!err && M.readRuns(b.w()).length === runs0 + 1, 'a chilled water pipe is drawn from the chiller to the pump, fixed to both ports', String(err));
      const ports = P.readPorts(b.w());
      const eqPort = (g, n) => ports.find((p) => p.ownerGuid === g && p.portName === n);
      ok(eqPort(ch, 'chw-out')?.connectedTo && eqPort(pump, 'in')?.connectedTo && !eqPort(ch, 'chw-in')?.connectedTo, 'the pipe joins the chiller\'s chilled-water port and the pump\'s inlet; the return port stays open');
      const chk = C.checkConnections(b.w());
      ok(chk.issues.some((i) => i.code === 'open-port' && i.fill.port === 'chw-in') && !chk.issues.some((i) => i.level === 'error' && /chw-out|"in"/.test(JSON.stringify(i.fill))), 'Connections check lists the open ports and has no error on the joined ones', JSON.stringify(chk.issues.filter((i) => i.level === 'error').slice(0, 2)));
      ok(!ports.some((p) => p.ownerGuid === ach && p.connectedTo), 'a piece with nothing drawn to it stays open');
      // change the capacity: auto sizes follow
      go(E.changeEquipment(ach, { values: { capacity: '700' } }), 'bigger');
      const q = P.readPorts(b.w()).find((p) => p.ownerGuid === ach && p.portName === 'chw-out');
      ok(q?.nominal === '5', 'CH-2 made 700 kW: its chilled water port becomes 5 in', String(q?.nominal));
      // file
      const bytes = b.ed.save();
      const f = path.join(tmp, 'plant-' + schema + '.ifc');
      fs.writeFileSync(f, bytes);
      if (fs.existsSync(PY)) {
        const script = [
          'import sys, json, ifcopenshell, ifcopenshell.util.element as U',
          'f = ifcopenshell.open(sys.argv[1]); out = {}',
          'for e in f.by_type("IfcElement"):',
          '    ps = U.get_psets(e)',
          '    if not ps.get("CadCraft_MepEquipment"): continue',
          '    t = U.get_type(e); tag = e.Tag if isinstance(e.Tag, str) or e.Tag is None else e.Tag.wrappedValue',
          '    out[tag] = {"class": e.is_a(), "pre": getattr(e, "PredefinedType", None), "ot": e.ObjectType, "tc": t.is_a() if t else None, "tp": getattr(t, "PredefinedType", None) if t else None, "plant": ps.get("CadCraft_HvacPlant"), "chiller": ps.get("Pset_ChillerTypeCommon")}',
          'print(json.dumps({"eq": out, "sys": sorted(set(getattr(s, "PredefinedType", None) or s.ObjectType or "" for s in f.by_type("IfcSystem")))}))'].join('\n');
        let r = null;
        try { r = JSON.parse(execFileSync(PY, ['-I', '-c', script, f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').pop()); } catch (e) { console.log('  (IfcOpenShell: ' + String(e.message).slice(0, 160) + ')'); }
        ok(!!r, 'IfcOpenShell reads the file');
        if (r) {
          const e = r.eq, v4 = schema === 'IFC4';
          ok(e['CH-1']?.class === (v4 ? 'IfcChiller' : 'IfcEnergyConversionDevice') && e['CH-1'].ot === 'Water-cooled chiller' && e['CH-1'].tc === 'IfcChillerType' && e['CH-1'].tp === 'WATERCOOLED' && (!v4 || e['CH-1'].pre === 'WATERCOOLED'), 'CH-1 = IfcChiller WATERCOOLED "Water-cooled chiller" (type IfcChillerType WATERCOOLED)', JSON.stringify(e['CH-1']).slice(0, 220));
          ok(e['CH-2']?.tp === 'AIRCOOLED' && e['CH-2'].ot === 'Air-cooled chiller' && e['HP-1']?.tp === 'AIRCOOLED' && e['HP-1'].ot === 'Air-to-water heat pump', 'CH-2 air-cooled chiller; HP-1 is an air-cooled IfcChiller named "Air-to-water heat pump"');
          const pp = e['CH-1']?.plant;
          ok(pp && pp.NominalCapacity === 300000 && pp.Mode === 'Cooling only' && pp.ElectricalSupply === '400 V, 3 phase' && pp.ElectricalInputTypical === 60000 && Math.abs(pp.ChilledWaterFlow - 300 / (4.186 * 5.5) / 1000) < 1e-6 && pp.CondenserWaterFlow > pp.ChilledWaterFlow && pp.ClearanceEnds > 0 && /Generic starting point/.test(pp.Basis), 'CH-1 CadCraft_HvacPlant: 300 kW, supply, typical input, flows, clearance, and the plain basis line', JSON.stringify(pp));
          ok(e['CH-1']?.chiller?.NominalCapacity === 300000 && e['HP-1']?.plant?.CapacityBasis === 'Heating' && e['HP-1'].plant.HeatingWaterFlow > 0 && e['HP-1'].plant.ChilledWaterFlow === undefined, 'standard Pset_ChillerTypeCommon.NominalCapacity; the heat pump says Heating and carries a heating flow, no chilled flow');
          ok(e['ODU-1']?.plant?.Mode === 'Heat recovery' && e['ODU-1'].plant.NominalCapacity === 22400 && e['ODU-1'].tp === 'SPLITSYSTEM', 'VRF unit ODU-1: still IfcUnitaryEquipment SPLITSYSTEM, property set says Heat recovery, 22.4 kW');
        }
      } else ok(true, 'IfcOpenShell venv not here: skipped');
      const b2 = await editorFor(bytes);
      ok(E.readEquipment(b2.w()).length === 5 && M.readRuns(b2.w()).length === 1, 'reopened: five pieces, the pipe', String(E.readEquipment(b2.w()).length));
    }
  }
  if (args.includes('--keep')) console.log('  kept ' + tmp); else fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
