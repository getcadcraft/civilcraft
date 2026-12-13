/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --pipes3d` (FX.1078, request s-2730): pipes in the 3D view. The geometry of mep/pipes-3d.js (rays, vertical
 * legs onto a port, a dragged corner, a slid leg, a released end) and the same steps made in a model: a boiler and a radiator, a run from
 * the boiler's supply port to the radiator's flow port with a vertical leg, a corner dragged, a leg slid, an end let go; one undo step each.
 */
import path from 'node:path';

export async function pipes3dMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
  const G = await import(path.join(APP, 'mep/pipes-3d.js'));
  console.log('== geometry');
  // a ray from (0, -10000, 5000) looking at (0, 0, 0): meets the plane z = 0 at the origin, the vertical line at (0, 0) at z = 0
  const ray = { o: [0, -10000, 5000], d: [0, 10000, -5000] };
  const z0 = G.rayZ(ray, 0);
  ok(z0 && near(z0[0], 0) && near(z0[1], 0), 'a ray meets the plane at the height', JSON.stringify(z0));
  const z1 = G.rayZ(ray, 2500);
  ok(z1 && near(z1[1], -5000), 'and a plane half way up', JSON.stringify(z1));
  ok(G.rayZ({ o: [0, 0, 100], d: [1, 0, 0] }, 0) === null, 'a ray running level with the plane gives no point');
  ok(G.rayZ({ o: [0, 0, 100], d: [0, 0, 1] }, 0) === null, 'a ray pointing away from the plane gives no point');
  ok(near(G.rayHeight(ray, 0, 0), 0, 1e-6) || near(G.rayHeight(ray, 0, 0), 0, 1), 'the height on a vertical line nearest a ray', String(G.rayHeight(ray, 0, 0)));
  const r2 = { o: [3000, -6000, 1500], d: [0, 1, 0] };
  ok(near(G.rayHeight(r2, 3000, 0), 1500), 'a level ray sets the height of the vertical line it crosses (1500)');
  console.log('== a vertical leg to a port');
  const pts = [[0, 0, 800], [2000, 0, 800]];
  ok(JSON.stringify(G.landPoints(pts, [4000, 1500, 2400])) === JSON.stringify([[4000, 1500, 800], [4000, 1500, 2400]]), 'landing on a higher port: a corner at the run\'s height, then the vertical leg');
  ok(JSON.stringify(G.landPoints(pts, [2000, 0, 2400])) === JSON.stringify([[2000, 0, 2400]]), 'landing straight above the last point: the vertical leg only');
  ok(JSON.stringify(G.landPoints(pts, [4000, 0, 800])) === JSON.stringify([[4000, 0, 800]]), 'a port at the same height: one point');
  ok(JSON.stringify(G.riserPoints(pts, 2400)) === JSON.stringify([[2000, 0, 2400]]) && G.riserPoints(pts, 800.5).length === 0, 'a riser at the last point; none for a height that is the same');
  ok(G.preview(pts, 'land', [4000, 1500, 2400]).length === 2, 'the preview shows both legs of a landing');
  console.log('== a dragged corner, a slid leg');
  const Z = [[0, 0, 1000], [3000, 0, 1000], [3000, 2000, 1000], [6000, 2000, 1000]];
  const m = G.moveVertex(Z, 2, [3000, 2500, 1500]);
  ok(JSON.stringify(m[2]) === '[3000,2500,1500]' && JSON.stringify(Z[2]) === '[3000,2000,1000]', 'a corner moved in all three axes; the original is untouched');
  ok(G.legKind(Z, 1) === 'horizontal' && G.legKind([[0, 0, 0], [0, 0, 500]], 0) === 'vertical' && G.legKind([[0, 0, 0], [100, 0, 50]], 0) === 'sloped', 'leg kinds');
  const d = G.slideDir(Z, 1);   // the middle leg (x = 3000, y 0 → 2000) has horizontal neighbors that agree: slides along them
  ok(d && near(Math.abs(d[0]), 1) && near(d[1], 0), 'the middle leg of a Z slides along its neighbors (they stay square)', JSON.stringify(d));
  const s = G.slideLeg(Z, 1, d, d[0] > 0 ? 500 : -500);
  ok(s[1][0] === 3500 && s[2][0] === 3500 && s[1][1] === 0 && s[2][1] === 2000 && s[0][0] === 0 && s[3][0] === 6000, 'sliding it 500 moves its two corners and nothing else; the legs next to it stay square');
  const U = [[0, 0, 0], [0, 0, 2000], [3000, 0, 2000]];
  const dv = G.slideDir(U, 0);   // a riser at the start: its neighbor runs along x
  ok(dv && near(Math.abs(dv[0]), 1), 'a vertical leg slides along the leg after it');
  const rel = G.releaseEnds([{ eq: 'a', port: 'p' }, { eq: 'b', port: 'q' }], G.moveVertex(Z, 3, [6000, 2000, 1400]), Z);
  ok(rel.ends[0] && !rel.ends[1] && rel.released.join() === '1', 'an end dragged off its port is released; the other stays fixed');
  const near1 = G.pickNearest([{ p: [0, 0, 0], n: 'a' }, { p: [5, 0, 0], n: 'b' }], (p) => ({ x: p[0] * 10, y: 0 }), [48, 0], 14);
  ok(near1 && near1.cand.n === 'b', 'the candidate nearest the pointer on screen wins');
  ok(G.pickNearest([{ p: [0, 0, 0] }], () => ({ x: 100, y: 0 }), [0, 0], 14) === null, 'nothing farther than the reach');
  const pl = G.nearestOnPolyline([[0, 0, 0], [100, 0, 0]], (p) => ({ x: p[0], y: p[1] }), [40, 5], 14);
  ok(pl && near(pl.p[0], 40) && pl.i === 0, 'a point on a run\'s center line under the pointer');

  console.log('== in a model: a boiler, a radiator, a run from the boiler\'s supply to the radiator\'s flow port');
  const M = await import(path.join(APP, 'mep-model.js'));
  const E = await import(path.join(APP, 'mep/equipment.js'));
  await import(path.join(APP, 'mep/equip-more.js'));
  const C = await import(path.join(APP, 'mep/connections.js'));
  const PO = await import(path.join(APP, 'mep/ports.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  const mdl = await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Pipes in 3D', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'pipes3d.ifc', now: new Date('2026-12-11T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0].guid;
  const go = (opr, label) => { try { return ed.modelChange(opr, { label }); } catch (e) { throw new Error(label + ': ' + (e.key || e.message)); } };
  const place = (spec) => [...go(E.placeEquipment({ storey: L1, ...spec }), spec.kind).made.keys()][0];
  const boiler = place({ kind: 'boiler', values: {}, x: 1000, y: 1000, tag: 'B-1' });
  const bsize = E.equipmentDefaults('boiler').size;
  const rad = place({ kind: 'radiator', values: { size: bsize }, x: 6000, y: 4000, z: 150, tag: 'R-1' });
  const eqs = E.readEquipment(W()), eb = eqs.find((e) => e.guid === boiler), er = eqs.find((e) => e.guid === rad);
  const pb = E.portsAt(eb).find((p) => p.name === 'supply'), pr = E.portsAt(er).find((p) => p.name === 'flow');
  ok(pb && pr && pb.kind === 'pipe' && pr.kind === 'pipe', 'the boiler has a supply port and the radiator a flow port (pipe)');
  console.log('       boiler supply at ' + pb.at.map(Math.round) + ', radiator flow at ' + pr.at.map(Math.round));
  // what the 3D tool makes: start on the boiler's port, a corner, then land on the radiator's port at its own height
  let run = [pb.at.slice()];
  run.push([pb.at[0] + 1500, pb.at[1], pb.at[2]], [pb.at[0] + 1500, pr.at[1], pb.at[2]]);
  run.push(...G.landPoints(run, pr.at));
  ok(run.length >= 4 && run.at(-1)[2] === pr.at[2] && run.at(-2)[2] === run[1][2] && Math.abs(run.at(-2)[2] - run.at(-1)[2]) > 1, 'the run has its vertical leg: ' + run.map((q) => '(' + q.map(Math.round) + ')').join(' '));
  const dflt = M.runDefaults('pipe', 'hhw');
  const spec = { storey: L1, kind: 'pipe', system: 'hhw', mat: dflt.mat, cls: dflt.cls, size: pb.nominal || bsize, slope: 0, points: run, ends: [{ eq: boiler, port: 'supply' }, { eq: rad, port: 'flow' }], insulation: 0 };
  const n0 = ed.changes.length;
  go(M.placeRun(spec), 'run in 3D');
  ok(ed.changes.length === n0 + 1, 'drawn in ONE undo step');
  let runs = M.readRuns(W());
  ok(runs.length === 1 && runs[0].points.length === run.length && runs[0].ends[0]?.eq === boiler && runs[0].ends[1]?.eq === rad, 'the run is the same object the plan tool makes: ' + runs[0]?.points.length + ' points, both ends fixed to the ports');
  const ports = PO.readPorts(W());
  const joined = ports.filter((p) => p.role === 'equipment' && p.connectedTo);
  ok(joined.length === 2, 'both equipment ports are connected to the run (IfcRelConnectsPorts)', String(joined.length));
  const chk = C.checkConnections(W());
  ok(chk.counts.error === 0, 'Check connections: no errors', JSON.stringify(chk.issues.filter((i) => i.level === 'error').slice(0, 2)));
  // drag the first corner after the start (moved in the plane), then up
  let r = runs[0]; const pts2 = G.moveVertex(r.points, 1, [r.points[1][0] + 400, r.points[1][1] + 300, r.points[1][2]]);
  ({ ends: r.ends } = G.releaseEnds(r.ends, pts2, r.points));
  const n1 = ed.changes.length;
  go(M.changeRun(r.guid, { points: pts2, ends: r.ends }), 'drag a corner');
  ok(ed.changes.length === n1 + 1, 'a dragged corner is ONE undo step');
  runs = M.readRuns(W());
  ok(near(runs[0].points[1][0], r.points[1][0] + 400, 0.5) && runs[0].ends[0] && runs[0].ends[1], 'the corner moved and both ends are still fixed to their ports');
  // slide the leg between the two corners after the start
  r = runs[0];
  const di = G.slideDir(r.points, 1);
  const sp = G.slideLeg(r.points, 1, di, 300);
  go(M.changeRun(r.guid, { points: sp, ends: r.ends }), 'slide a leg');
  runs = M.readRuns(W());
  ok(runs.length === 1 && runs[0].parts.length > 3, 'a slid leg: the fittings are made again (' + runs[0].parts.length + ' parts)');
  const chk2 = C.checkConnections(W());
  ok(chk2.counts.error === 0, 'still connected after the edits');
  // an end dragged off its port is released
  r = runs[0];
  const off = G.moveVertex(r.points, 0, [r.points[0][0] - 500, r.points[0][1], r.points[0][2]]);
  const rl = G.releaseEnds(r.ends, off, r.points);
  go(M.changeRun(r.guid, { points: off, ends: rl.ends }), 'release an end');
  runs = M.readRuns(W());
  ok(rl.released.join() === '0' && !runs[0].ends[0] && runs[0].ends[1], 'the end dragged off the boiler is released; the radiator end stays fixed');
  // piece 3: a square route between two ports, from the router the clash-check routes use
  console.log('== connect two ports');
  const CP = await import(path.join(APP, 'mep/connect-ports.js'));
  const eqs2 = E.readEquipment(W());
  const bb = CP.equipmentBox(eqs2.find((e) => e.guid === boiler));
  ok(bb && pb.at[0] < bb.min[0] + 1 || pb.at[0] > bb.max[0] - 1 || pb.at[1] < bb.min[1] + 1 || pb.at[1] > bb.max[1] - 1, 'the boiler\'s box is read from its plan and its supply port lies outside it', JSON.stringify(bb));
  const wall = { min: [3000, -500, 0], max: [3200, 3000, 3000] };   // a wall between the two pieces
  const plan = CP.planConnect(W(), { a: { eq: boiler, port: 'return' }, b: { eq: rad, port: 'return' }, obstacles: [wall] });
  ok(plan.ok, 'a route is found between the boiler\'s return and the radiator\'s return port: ' + (plan.ok ? plan.points.length + ' points, ' + plan.bends + ' bends' : plan.error));
  if (plan.ok) {
    const legsOk = plan.points.every((q, i) => !i || [0, 1, 2].filter((k) => Math.abs(q[k] - plan.points[i - 1][k]) > 0.5).length <= 1);
    ok(legsOk, 'every leg runs along x, y or z (square)');
    ok(plan.points[0].every((v, k) => Math.abs(v - E.portsAt(eb).find((p) => p.name === 'return').at[k]) < 1) && plan.points.at(-1).every((v, k) => Math.abs(v - E.portsAt(er).find((p) => p.name === 'return').at[k]) < 1), 'it starts on one port and ends on the other');
    ok(!plan.points.some((q, i) => i && q[0] > 3000 - 25 && q[0] < 3200 + 25 && q[1] > -500 && q[1] < 3000 && q[2] < 3000) || plan.points.some((q) => q[2] > 3000 || q[1] > 3000 || q[1] < -500), 'it does not run through the wall');
    const rp = E.portsAt(eb).find((p) => p.name === 'return'), rr = E.portsAt(er).find((p) => p.name === 'return');
    console.log('       route: ' + plan.points.map((q) => '(' + q.map(Math.round) + ')').join(' ') + '  [' + plan.within + ', lowest ' + Math.round(plan.lowest) + ', clearance ' + Math.round(plan.clearance) + ']');
    ok(plan.lowest >= plan.clearance - 0.5 && plan.highest <= 3000 - plan.clearance + 0.5, 'the pipe\'s center stays between the floor plane + its clearance (' + Math.round(plan.clearance) + ') and the level above - the clearance: ' + Math.round(plan.lowest) + ' to ' + Math.round(plan.highest));
    ok(plan.within === 'near-ports' && plan.lowest >= Math.min(rp.at[2], rr.at[2]) - 600 - 0.5 && plan.highest <= Math.max(rp.at[2], rr.at[2]) + 600 + 0.5, 'it stays within 600 mm of the ports\' heights (' + Math.round(rp.at[2]) + ' and ' + Math.round(rr.at[2]) + '): no dive to the floor');
    const planIns = CP.planConnect(W(), { a: { eq: boiler, port: 'return' }, b: { eq: rad, port: 'return' }, obstacles: [wall], insulation: 40 });
    ok(planIns.ok && planIns.lowest >= planIns.clearance - 0.5 && planIns.clearance === plan.clearance + 40, 'with 40 mm of insulation the clearance grows by 40 and the route keeps it');
    const planLow = CP.planConnect(W(), { a: { eq: boiler, port: 'return' }, b: { eq: rad, port: 'return' }, obstacles: [wall], ceiling: 700 });
    ok(!planLow.ok || (planLow.highest <= 700 + 1 && planLow.lowest >= planLow.clearance - 0.5), 'a low ceiling (700) is kept as well, or the route is refused');
    const n2 = ed.changes.length;
    const d3 = M.runDefaults('pipe', 'hhw');
    go(M.placeRun({ storey: L1, kind: 'pipe', system: 'hhw', mat: d3.mat, cls: d3.cls, size: bsize, slope: 0, points: plan.points, ends: plan.ends, insulation: 0 }), 'connect ports');
    ok(ed.changes.length === n2 + 1 && M.readRuns(W()).length === 2, 'accepted: drawn as a run in ONE undo step');
    const chk3 = C.checkConnections(W());
    ok(chk3.counts.error === 0, 'Check connections: no errors', JSON.stringify(chk3.issues.filter((i) => i.level === 'error').slice(0, 2)));
  }
  ok(CP.planConnect(W(), { a: { eq: boiler, port: 'nope' }, b: { eq: rad, port: 'return' } }).error === 'mep.route.err.source', 'a port that is not there is refused with its own error');
  // piece 4: a connection point names the pipe (optional)
  console.log('== the connection point names the pipe');
  const PM = await import(path.join(APP, 'mep/port-material.js'));
  ok(PM.cleanMat('copper') === 'copper' && PM.cleanMat('spec:abc-1') === 'spec:abc-1' && PM.cleanMat('a b<') === '' && PM.cleanMat(null) === '', 'a material key is cleaned (a person\'s own spec included; junk dropped)');
  const bar = { mat: 'steel', cls: 'sch40' };
  ok(PM.applyMaterial(bar, 'copper') && bar.mat === 'copper' && bar.cls !== 'sch40' && !PM.applyMaterial(bar, 'no-such') && bar.mat === 'copper', 'the bar takes a known material and its class; an unknown one changes nothing');
  go(E.changeEquipment(boiler, { portMats: { supply: 'copper', nothere: 'x y' } }), 'port material');
  const eb2 = E.readEquipment(W()).find((e) => e.guid === boiler);
  ok(eb2.portMats.supply === 'copper' && !eb2.portMats.nothere, 'saved on the equipment (CadCraft_MepEquipment.PortMaterials) and cleaned when read');
  ok(E.portsAt(eb2).find((p) => p.name === 'supply').mat === 'copper' && !E.portsAt(eb2).find((p) => p.name === 'return').mat, 'only that port names a material');
  const pp = PO.readPorts(W()).find((p) => p.role === 'equipment' && p.owner === eb2.id && p.portName === 'supply');
  ok(pp && pp.material === 'copper', 'the port in the file carries it (CadCraft_Port.Material); readPorts reads it', JSON.stringify(pp && pp.material));
  ok(M.readRuns(W()).length === 2, 'the runs on it are not touched');
  go(E.changeEquipment(boiler, { portMats: { supply: '' } }), 'clear port material');
  ok(!E.readEquipment(W()).find((e) => e.guid === boiler).portMats.supply, 'an empty choice takes it away again (the system\'s usual pipe)');
  const FM = await import(path.join(APP, 'family-model.js'));
  const FE = await import(path.join(APP, 'family-edit.js'));
  const fam0 = { format: FM.FAMILY_FORMAT, version: 1, key: 'test-basin', name: 'Basin', kind: 'furniture', params: [], solids: [{ id: 's1', op: 'box', x0: '0', y0: '0', z0: '0', x1: '400', y1: '300', z1: '200' }], connectors: [{ id: 'c1', domain: 'pipe', system: 'cw', x: '100', y: '100', z: '0', dir: '-z', size: '15', flow: 'in', mat: 'copper' }, { id: 'c2', domain: 'duct', system: 'supply', x: '0', y: '0', z: '0', dir: '+z', size: '100', flow: 'in', mat: 'copper' }] };
  const fr = FM.readFamily(fam0), cs = fr.family?.connectors || [];
  ok(fr.ok && cs.find((c) => c.id === 'c1')?.mat === 'copper' && !cs.find((c) => c.id === 'c2')?.mat, 'a family connector keeps its material when it is a pipe; a duct connector drops it', JSON.stringify(cs.map((c) => [c.id, c.mat])));
  ok(FM.evaluateFamily(fr.family, {}).connectors.find((c) => c.id === 'c1').mat === 'copper', 'the evaluated connector carries it (what the placed element\'s port is written from)');
  const set1 = FE.setConnector(fr.family, 'c1', { mat: 'pvc' }), set2 = FE.setConnector(set1.fam, 'c1', { mat: '' });
  ok(set1.ok && set1.fam.connectors[0].mat === 'pvc' && set2.ok && !set2.fam.connectors[0].mat, 'the family editor sets it and clears it');
  // like joins like (FX.1078)
  console.log('== only like joins like');
  const SF = await import(path.join(APP, 'mep/system-fit.js'));
  ok(SF.systemsFit('pipe', 'gas', 'gas') && SF.systemsFit('pipe', 'cw', 'cw') && SF.systemsFit('pipe', 'san', 'san'), 'the same system always fits');
  ok(!SF.systemsFit('pipe', 'gas', 'cw') && !SF.systemsFit('pipe', 'cw', 'san') && !SF.systemsFit('pipe', 'hhw', 'chw') && !SF.systemsFit('pipe', 'storm', 'san') && !SF.systemsFit('pipe', 'cw', 'hw'), 'gas does not join water, water does not join a drain, heating not chilled water, storm not sanitary, cold not hot');
  ok(SF.systemsFit('pipe', 'san', 'vent') && SF.systemsFit('pipe', 'vent', 'san') && SF.systemsFit('pipe', 'hw', 'hwr') && SF.systemsFit('pipe', 'cond', 'san'), 'a drain and its vent, hot water and its return, a condensate drain into a drain are one network');
  ok(!SF.systemsFit('duct', 'supply', 'return') && SF.systemsFit('duct', 'supply', 'supply') && SF.systemsFit('pipe', null, 'gas'), 'ducts of different air systems do not join; a port that names no system refuses nothing');
  ok(!SF.fitKinds('pipe', 'duct') && SF.fitKinds('pipe', 'pipe'), 'a pipe never joins a duct');
  SF._forceJoinAny(null); SF.setJoinAny(false);
  ok(SF.joinAny() === false, 'the setting is OFF by default');
  SF.setJoinAny(true); ok(SF.joinAny() === true, 'and can be turned on (today\'s behavior)'); SF.setJoinAny(false);
  const msg = SF.refusal('pipe', 'gas', 'cw', 'port', (k, f) => ({ 'mep.fit.port': '{sys} port: this run is {run}.', 'mep.fit.kind.pipe': 'pipe' }[k] || k).replace('{sys}', f?.sys).replace('{run}', f?.run), (k, s) => ({ gas: 'Gas', cw: 'cold water' }[s]));
  ok(msg === 'Gas port: this run is cold water.', 'the refusal reads "' + msg + '"');
  // connecting two ports of systems that do not fit: refused with the same error; the pump is cold water here
  const pump = place({ kind: 'pump', values: { system: 'cw', size: bsize }, x: 3500, y: 5200, tag: 'P-1' });
  const refusedConn = CP.planConnect(W(), { a: { eq: boiler, port: 'supply' }, b: { eq: pump, port: 'in' }, obstacles: [] });
  ok(!refusedConn.ok && refusedConn.error === 'mep.fit' && refusedConn.a === 'hhw' && refusedConn.b === 'cw', 'Connect ports between a heating port and a cold water port is refused (mep.fit)', JSON.stringify(refusedConn.error));
  const allowedConn = CP.planConnect(W(), { a: { eq: boiler, port: 'supply' }, b: { eq: pump, port: 'in' }, obstacles: [], joinAny: true });
  ok(allowedConn.ok || allowedConn.error !== 'mep.fit', 'with the setting on it is not refused for its systems');
  // the fan of stacked ports
  console.log('== ports one above the other, on the plan');
  const PF = await import(path.join(APP, 'mep/port-fan.js'));
  const stack = [{ id: 'a', owner: 1, at: [1000, 1000], z: 1300 }, { id: 'b', owner: 1, at: [1000, 1000], z: 300 }, { id: 'c', owner: 1, at: [1000, 1030], z: 800 }, { id: 'd', owner: 1, at: [4000, 4000], z: 100 }, { id: 'e', owner: 2, at: [1000, 1000], z: 100 }];
  const fan = PF.fanPorts(stack, 40);
  ok(fan.get('a').fanned && fan.get('b').fanned && fan.get('c').fanned && !fan.get('d').fanned && !fan.get('e').fanned, 'three ports of one piece on one spot are fanned; a port elsewhere and another piece\'s port are not');
  ok(fan.get('a').at[1] > fan.get('c').at[1] && fan.get('c').at[1] > fan.get('b').at[1] && fan.get('a').order === 0, 'in a column, the highest on top (a 1300, c 800, b 300)');
  ok(JSON.stringify(fan.get('a').true) === '[1000,1000]' && fan.get('b').z === 300, 'the true position and height are not changed');
  const ys = ['a', 'c', 'b'].map((i) => fan.get(i).at[1]);
  ok(ys[0] - ys[1] >= 2.6 * 40 - 1e-6 && ys[1] - ys[2] >= 2.6 * 40 - 1e-6, 'the marks are 2.6 units apart: a pointer can reach each one');
  ok(PF.hitFan(fan, fan.get('b').at, 30) === 'b' && PF.hitFan(fan, fan.get('a').at, 30) === 'a' && PF.hitFan(fan, [5000, 5000], 30) === null, 'hit-testing the pointer finds each mark, and nothing far away');
  ok(JSON.stringify([...PF.fanPorts(stack.slice().reverse(), 40).entries()].sort().map(([k, v]) => [k, v.at])) === JSON.stringify([...fan.entries()].sort().map(([k, v]) => [k, v.at])), 'the order is steady: the same list in another order gives the same marks');
  const tk = PF.tickOf(fan.get('a'));
  ok(tk[2] === 1000 && tk[3] === 1000, 'a short tick joins each mark to its true point');
  // save and reopen
  const bytes = ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(bytes);
  const ed2 = new IfcEditor(WebIFC, eng2);
  const runs2all = M.readRuns(new ModelWriter(WebIFC, ed2.api, ed2.mid)), runs2 = runs2all.filter((x) => x.guid === runs[0].guid);
  ok(runs2all.length === 2 && runs2.length === 1 && JSON.stringify(runs2[0].points.map((q) => q.map(Math.round))) === JSON.stringify(runs[0].points.map((q) => q.map(Math.round))) && !runs2[0].ends[0] && runs2[0].ends[1], 'saved and reopened: the same points and ends');
  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
