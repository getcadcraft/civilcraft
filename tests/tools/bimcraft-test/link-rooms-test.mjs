/* SPDX-License-Identifier: Apache-2.0 */
/**
 * link-rooms-test.mjs — FX.481 (0.12, /suggest #1990): the lighting check, the load check and wall devices take rooms and walls from linked models.
 * DOM-free on BimCraft's real IFC models:   node bin/test-bimcraft.mjs --linkrooms
 * The "services" model has no wall of its own; the architecture is another model, read through link-source.js the way links-ui.js hands it over.
 * Every expected number is worked in the comment beside it (millimetres).
 */
import path from 'node:path';
import fs from 'node:fs';

export async function linkRoomsMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js');
  const WT = await imp('wall-tools.js'), D = await imp('walls/draw.js'), MW = await imp('model-walls.js'), EL = await imp('res-elec.js'), MC = await imp('mep-calc.js');
  const LS = await imp('link-source.js'), LD = await imp('elec-loads.js'), C = await imp('elec-circuits.js');
  const AG = await imp('elec-agents.js'), MA = await imp('mep-agents.js'), LA = await imp('link-agents.js');
  const CT = await import(path.join(ROOT, 'tools/mcp/contract.mjs'));
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const enc = (s) => new TextEncoder().encode(s), dec = (b) => new TextDecoder().decode(b);
  const writer = (ed) => new ModelWriter(WebIFC, ed.api, ed.mid);
  const T4 = (x, y, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], I4 = T4(0, 0, 0);
  const fails = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

  console.log('== the architecture: a 5000 x 4000 room on each of two levels, as its own model');
  const arch = await open(enc(N.newBuilding({ name: 'Architecture', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'arch.ifc', now: new Date('2026-11-24T12:00:00Z') })));
  const AL = OPS.snapshotModel(arch).levels;
  arch.modelChange(WT.drawPath({ storey: AL[0].guid, path: D.rectangle([0, 0], [5000, 4000]), typeKey: 'int-2x4', reference: 'center', height: 2700 }), { label: 'Room 1' });
  arch.modelChange(WT.drawPath({ storey: AL[1].guid, path: D.rectangle([0, 0], [3000, 3000]), typeKey: 'int-2x4', reference: 'center', height: 2700 }), { label: 'Room 2' });
  const archBytes = arch.save();
  const archWalls = MW.readWalls(writer(arch), AL[0].id);
  ok(archWalls.length === 4 && near(archWalls[0].t, 114.3), 'four walls on Level 1, 114.3 thick');

  console.log('== the services model: no wall, no room');
  const ed = await open(enc(N.newBuilding({ name: 'Services', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'mep.ifc', now: new Date('2026-11-24T12:00:00Z') })));
  const W = () => writer(ed);
  const [L1, L2] = OPS.snapshotModel(ed).levels;
  const env = { ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }) };
  const T = Object.fromEntries([...AG.elecTools(env), ...MA.mepTools(env), ...LA.linkTools(env)].map((x) => [x.name, x]));
  LS.setLinkProvider(null);
  ok(LS.loadedLinks().length === 0 && LS.roomsFor(W(), 'auto').rooms.length === 0, 'nothing linked: no room anywhere');
  let e = await fails(() => T.devices_add.run({ level: L1.guid, devices: [{ kind: 'socket', at: [2500, 200] }] }));
  ok(e?.code === 'invalid_argument' && /no wall within 600 mm/.test(e.message) && e.next.some((s) => /Linked models/.test(s)), 'a socket with no wall anywhere is refused, and the answer names the Linked models section', e?.next);
  e = await fails(() => T.loads_check.run({}));
  ok(e?.code === 'not_found' && /no linked model is loaded/.test(e.message), 'loads_check with no room says no linked model is loaded');

  console.log('== the architecture linked, 10 m east and 2 m north of the services model\'s origin');
  // links-ui.js hands over: the link's id and name, a reader over the LINKED model, and its placement (model-links.js m)
  const linkEd = await open(archBytes);
  let M = T4(10000, 2000, 0);
  LS.setLinkProvider(() => [{ id: 'link-1', name: 'arch.ifc', w: writer(linkEd), m: M }]);
  const lw = LS.linkWallsAt(W(), L1.id, 'links');
  ok(lw.length === 4 && lw.every((x) => near(x.t, 114.3) && x.link === 'link-1'), 'four linked walls at Level 1 (the Level 2 walls are not at this level\'s cut)', lw.length);
  const south = lw.find((x) => near(x.a[1], 2000, 1) && near(x.b[1], 2000, 1));
  // the south wall's centre line ran (0, 0) → (5000, 0); moved by the link it runs from x 10000 to 15000 at y 2000
  ok(south && near(Math.min(south.a[0], south.b[0]), 10000, 1) && near(Math.max(south.a[0], south.b[0]), 15000, 1), 'the south wall runs x 10000 … 15000 at y 2000 in the services model', south);
  ok(LS.linkWallsAt(W(), L2.id, 'links').length === 4, 'Level 2 gets the four walls of the upper room');
  const rooms = LS.linkRooms(W(), 'links');
  ok(rooms.length === 2, 'two rooms, one per level', rooms.map((r) => r.name));
  const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s) / 2e6; };
  const r1 = rooms.find((r) => r.storey === L1.id), r2 = rooms.find((r) => r.storey === L2.id);
  // inside the walls: (5000 − 114.3) x (4000 − 114.3) = 4885.7 x 3885.7 = 18.9844 m2; upper room 2885.7 x 2885.7 = 8.3273 m2
  ok(r1 && near(area(r1.poly), 18.9844, 0.001) && r2 && near(area(r2.poly), 8.3273, 0.001), 'room areas 18.984 m2 and 8.327 m2, each on the services model\'s own level', [r1 && area(r1.poly), r2 && area(r2.poly)]);
  const xs = r1.poly.map((p) => p[0]), ys = r1.poly.map((p) => p[1]);
  // its inside corner sits half a wall in from (10000, 2000): 10057.15, 2057.15
  ok(near(Math.min(...xs), 10057.15, 0.5) && near(Math.min(...ys), 2057.15, 0.5) && near(Math.max(...xs), 14942.85, 0.5), 'the room stands where the link is placed: x 10057.15 … 14942.85, from y 2057.15');
  ok(near(r2.z, 3000, 1), 'the upper room\'s floor is at 3000');

  console.log('== wall devices on the linked walls');
  const n0 = ed.changes.length;
  let r = await T.devices_add.run({ level: L1.guid, devices: [{ kind: 'board', at: [10500, 2200] }, { kind: 'socket', at: [12500, 2200], load_w: 1150, circuit: '1' }, { kind: 'socket', at: [14800, 4000], load_w: 1150, circuit: '1' }] });
  ok(r.devices.length === 3 && ed.changes.length === n0 + 1 && r.devices.every((d) => d.link === 'link-1' && d.wall), 'a panel and two sockets land on walls of the linked model, in one undo step', r.devices);
  let ls = T.devices_list.run({ level: L1.guid });
  const sk = ls.devices.find((d) => d.kind === 'socket' && near(d.at[0], 12500, 1));
  // on the south wall's room face: y = 2000 + 57.15, facing north (90 degrees)
  ok(sk && near(sk.at[1], 2057.15, 0.5) && near(sk.angle_deg, 90, 0.1) && sk.link === 'link-1' && sk.wall === south.guid, 'the socket sits on the south wall\'s room face (y 2057.15), facing into the room', sk);
  const txt = dec(ed.save());
  ok(/'HostLink',\$,IFCIDENTIFIER\('link-1'\)/.test(txt) && !/IFCWALL/.test(txt), 'the file says which link hosts it (HostLink), and no wall was copied in');
  r = await T.devices_add.run({ level: L1.guid, walls_from: 'model', devices: [{ kind: 'socket', at: [12500, 2200] }] }).catch((x) => x);
  ok(r?.code === 'invalid_argument', 'walls_from "model" keeps to this model\'s walls: refused here');
  r = await T.devices_add.run({ level: L1.guid, walls_from: 'arch.ifc', devices: [{ kind: 'switch', at: [10200, 4000], wall: lw.find((x) => near(x.a[0], 10000, 1) && near(x.b[0], 10000, 1)).guid }] });
  ok(r.devices.length === 1 && r.devices[0].link === 'link-1', 'a link picked by name, and a wall by its GlobalId');
  e = await fails(() => T.devices_add.run({ level: L1.guid, walls_from: 'nope.ifc', devices: [{ kind: 'socket', at: [12500, 2200] }] }));
  ok(e?.code === 'not_found' && /No loaded linked model/.test(e.message), 'an unknown link: not_found');
  // moved along the wall by the assistant: it re-snaps to the linked wall
  await T.device_change.run({ guid: sk.guid, at: [13000, 2300] });
  const sk2 = T.devices_list.run({ level: L1.guid }).devices.find((d) => d.guid === sk.guid);
  ok(near(sk2.at[0], 13000, 0.5) && near(sk2.at[1], 2057.15, 0.5) && sk2.link === 'link-1', 'device_change moves it along the linked wall');

  console.log('== the link is placed somewhere else: its devices follow');
  M = T4(10000, 5000, 0);   // 3 m further north
  const wallsOf = (storey, id) => LS.linkWallsAt(W(), storey, id);
  ok(EL.linkedDevicesOff(W(), wallsOf) === 4, 'all four devices are off their walls now');
  const rs = ed.modelChange(EL.syncLinkedDevices(wallsOf), { label: 'follow the link' });
  const sk3 = T.devices_list.run({ level: L1.guid }).devices.find((d) => d.guid === sk.guid);
  ok(rs.moved === 4 && near(sk3.at[1], 5057.15, 0.5) && near(sk3.at[0], 13000, 0.5) && EL.linkedDevicesOff(W(), wallsOf) === 0, 'one step moves all four 3 m north with the link (y 5057.15)');
  ed.undo();
  ok(near(T.devices_list.run({ level: L1.guid }).devices.find((d) => d.guid === sk.guid).at[1], 2057.15, 0.5), 'Undo puts them back');
  M = T4(10000, 2000, 0);

  console.log('== the load of each room, rooms from the link');
  await T.devices_add.run({ level: L1.guid, devices: [{ kind: 'luminaire', at: [12500, 4000], load_w: 60, circuit: '2' }, { kind: 'luminaire', at: [30000, 30000], load_w: 40 }] });
  const lc = T.loads_check.run({});
  const lr = lc.rooms.find((x) => x.level === 'Level 1');
  // in the Level 1 room: two sockets 2 x 1150 + a 60 W light + the switch (0 W) = 2360 W over 18.98 m2 = 124.32 W/m2; the far light (40 W) is in no room; the panel carries no load
  ok(lc.rooms_from === 'links' && lc.links[0] === 'arch.ifc' && lr && lr.devices === 4 && lr.load_w === 2360 && near(lr.w_per_m2, 2360 / 18.9844, 0.01) && lr.link === 'arch.ifc', 'Level 1 room: 4 devices, 2360 W, 124.3 W/m2, rooms taken from arch.ifc', lr);
  ok(lc.not_in_a_room.devices === 1 && lc.not_in_a_room.load_w === 40 && lc.total.load_w === 2400, 'the light far outside is counted apart: 40 W; 2400 W in all');
  ok(lr.by_circuit.find((c) => c.circuit === '1')?.load_w === 2300 && lr.by_circuit.find((c) => c.circuit === '2')?.load_w === 60, 'split by circuit: 2300 W on 1, 60 W on 2');
  ok(lc.rooms.find((x) => x.level === 'Level 2')?.devices === 0, 'the upper room has nothing in it (devices count on their own level only)');
  e = await fails(() => T.loads_check.run({ rooms_from: 'model' }));
  ok(e?.code === 'not_found', 'rooms_from "model": this model has no room, said so');
  const direct = LD.loadsByRoom(W(), [{ storey: null, name: 'Typed', poly: [[10000, 2000], [15000, 2000], [15000, 6000], [10000, 6000]] }]);
  ok(direct.rooms[0].watts === 2360 && near(direct.rooms[0].areaM2, 20, 1e-9), 'loadsByRoom on a handed-in outline: 2360 W over 20 m2');

  console.log('== circuits work on devices hosted by the link');
  const panel = ls.devices.find((d) => d.kind === 'board');
  ed.modelChange(C.circuitsFromLabels(panel.guid), { label: 'circuits' });
  const ck = C.checkCircuits(W());
  ok(ck.circuits.length === 2 && ck.circuits.find((c) => c.number === '1').watts === 2300 && ck.circuits.find((c) => c.number === '1').lengthM > 3, 'two circuits from the labels; circuit 1 carries 2300 W over a worked-out cable', ck.circuits.map((c) => [c.number, c.watts, c.lengthM]));

  console.log('== lighting_check on the linked room');
  // a light fixture 2800 above the floor at the room's middle, with a Lambertian IES file of 1000 lm: 1000 / pi / 2.8^2 = 40.6 lux straight under it
  const V = []; for (let g = 0; g <= 90; g += 5) V.push(g);
  const ies = `IESNA:LM-63-2002\n[LUMINAIRE] Test\nTILT=NONE\n1 1000 1 ${V.length} 1 1 2 0 0 0\n1 1 12\n${V.join(' ')}\n0\n${V.map((g) => (1000 * Math.cos(g * Math.PI / 180) / Math.PI).toFixed(3)).join(' ')}\n`;
  let fx = null;
  ed.modelChange(OPS.op((wr) => { const st = wr.byGuid(L1.guid), sl = wr.api.GetLine(wr.mid, st, false); const lp = wr.placeAt(sl.ObjectPlacement.value, 12500, 4000, 2800, 0); const g = wr.gid(); const id = wr.make('IFCLIGHTFIXTURE', g, wr.ownerHistory(), wr.L('LED'), null, null, wr.H(lp), null, null, 'NOTDEFINED'); wr.noteGuid(g, id); wr.contain(id, st); fx = g; return { id, ids: [id] }; }), { label: 'fixture' });
  await T.photometry_set.run({ elements: [fx], name: 'test.ies', text: ies });
  const lt = T.lighting_check.run({ heightMm: 0, lightLossFactor: 1, spacingMm: 500, targets: { avgLux: 500 } });
  const room1 = lt.rooms.find((x) => x.luminaires >= 1 && x.maxLux > 30);
  ok(lt.rooms_from === 'links' && lt.links[0] === 'arch.ifc' && lt.rooms.length === 2, 'lighting_check ran on the two rooms of the linked model (it used to answer "no room outline")', [lt.rooms_from, lt.rooms.length]);
  ok(room1 && near(room1.maxLux, 1000 / Math.PI / 2.8 ** 2, 3) && room1.link === 'arch.ifc', 'peak ' + (room1?.maxLux ?? '?') + ' lux under the fixture: 1000 / pi / 2.8^2 = 40.6', room1);
  ok(lt.problems.some((p) => p.code === 'light.avg'), 'the 500 lux target fails with a Problem, as on a model\'s own rooms');
  // a light placed by the Electrical tool shines from its mounting height, not from the floor it is filed at: 3000 up here (the level's height less
  // nothing: no wall of this model sets a ceiling, so the level's 3000 less 300) → 2700; with its own file it gives 1000 / pi / 2.7^2 = 43.66 lux under it
  const eLight = T.devices_list.run({ level: L1.guid, kind: 'luminaire' }).devices.find((d) => near(d.at[0], 12500, 1));
  await T.photometry_set.run({ elements: [eLight.guid], name: 'test.ies', text: ies });
  const lum = MC.readLuminaires(W()).luminaires.find((x) => x.id === eLight.guid);
  ok(lum && near(lum.p[2], eLight.height_mm, 0.5) && eLight.height_mm > 2000, 'an Electrical-tool light shines from its mounting height (' + eLight.height_mm + ' mm), not from the floor', lum?.p);
  const viaCalc = MC.calcLighting(W(), {});
  ok(viaCalc.key === 'calc.noroom', 'calcLighting with no rooms handed in still reads only the open model (the choice of rooms is the caller\'s)');
  e = await fails(() => T.lighting_check.run({ rooms_from: 'model' }));
  ok(e && /no room/i.test(e.message) && e.next.some((s) => /link_rooms_list/.test(s)), 'rooms_from "model" here: no room, and the next step names link_rooms_list', e?.message);
  e = await fails(() => T.lighting_check.run({ rooms_from: 'other.ifc' }));
  ok(e?.code === 'not_found', 'an unknown link for rooms: not_found');

  console.log('== the listing tools');
  const tools = LA.linkTools(env), checks = tools.map((x) => [x.name, CT.checkTool(x, { app: 'bimcraft' })]);
  ok(tools.length === 4 && checks.every(([, c]) => !c.errors.length && !c.warnings.length), 'four tools pass the contract checker', checks.map(([n, c]) => n + ': ' + [...c.errors, ...c.warnings].join('; ')).filter((s) => s.length > 20).join(' | '));
  const all = [...AG.elecTools(env), ...MA.mepTools(env)].map((x) => [x.name, CT.checkTool(x, { app: 'bimcraft' })]).filter(([n]) => ['devices_add', 'device_change', 'devices_list', 'lighting_check'].includes(n));
  ok(all.every(([, c]) => !c.errors.length && !c.warnings.length), 'the changed tools still pass it', all.map(([n, c]) => n + ': ' + [...c.errors, ...c.warnings].join('; ')).filter((s) => s.length > 20).join(' | '));
  const ll = T.links_list.run({});
  ok(ll.total === 1 && ll.links[0].id === 'link-1' && ll.links[0].walls === 8 && ll.links[0].rooms === 2, 'links_list: one link, 8 walls, 2 rooms', ll.links);
  const wl = T.link_walls_list.run({ level: 'Level 1' });
  ok(wl.total === 4 && wl.walls[0].thickness_mm === 114.3 && wl.walls[0].link === 'link-1', 'link_walls_list: the four walls at Level 1');
  const rl = T.link_rooms_list.run({ link: 'link-1' });
  ok(rl.total === 2 && rl.rooms.some((x) => x.level === 'Level 2' && near(x.area_m2, 8.33, 0.01)), 'link_rooms_list: two rooms with their level and area');

  console.log('== a link from another program: walls and spaces read from their shapes');
  // the same architecture with BimCraft's own wall set renamed away, so nothing but the IFC shapes can be read
  const foreign = await open(enc(dec(archBytes).replace(/CadCraft_Wall/g, 'Other_Wall')));
  ok(MW.readWalls(writer(foreign)).length === 0, 'BimCraft\'s own reader finds no wall in it');
  LS.setLinkProvider(() => [{ id: 'link-2', name: 'foreign.ifc', w: writer(foreign), m: M }]);
  const fw = LS.linkWallsAt(W(), L1.id, 'links');
  const fs0 = fw.find((x) => near((x.a[1] + x.b[1]) / 2, 2000, 60) && Math.abs(x.a[0] - x.b[0]) > 4000);
  // a mitred wall's outline is 5114.3 long outside and 114.3 thick; its centre line is still y = 2000
  ok(fw.length === 4 && fs0 && near(fs0.t, 114.3, 0.5) && near(fs0.a[1], 2000, 0.5) && near(fs0.b[1], 2000, 0.5), 'four walls from their shapes: the south one 114.3 thick on y 2000', fw.map((x) => [x.a.map(Math.round), x.b.map(Math.round), Math.round(x.t * 10) / 10]));
  r = await T.devices_add.run({ level: L1.guid, devices: [{ kind: 'socket', at: [11500, 2200] }] });
  const fsk = T.devices_list.run({ level: L1.guid }).devices.find((d) => d.guid === r.devices[0].guid);
  ok(fsk.link === 'link-2' && near(fsk.at[1], 2057.15, 0.5) && near(fsk.angle_deg, 90, 0.5), 'a socket lands on its room face (y 2057.15) just the same', fsk);

  const cert = path.join(ROOT, '../testfiles/ifc-corpus/Certification-datasets-main/IFC 4.0.2.1 (IFC 4 ADD2 TC1)/Simple-Scene/Building-Architecture.ifc');
  const cert2 = path.join(ROOT, '../testfiles/ifc-corpus/Certification-datasets-main/IFC 2.3.0.1 (IFC 2x3 TC1)/Simple-Scene/Building-Architecture.ifc');
  if (fs.existsSync(cert) && fs.existsSync(cert2)) {
    console.log('== buildingSMART\'s certification scene (Building-Architecture.ifc, another program\'s file) as the link');
    const bs = await open(fs.readFileSync(cert));
    LS.setLinkProvider(() => [{ id: 'link-3', name: 'Building-Architecture.ifc', w: writer(bs), m: I4 }]);
    const [lk] = LS.loadedLinks();
    const bw = LS.linkWalls(lk), br = LS.linkRooms(W(), 'links');
    // every wall of that file runs along x or y
    ok(bw.length === 4 && bw.every((x) => x.t > 5 && x.t < 600 && x.how === 'shape' && (Math.abs(x.a[0] - x.b[0]) < 0.5 || Math.abs(x.a[1] - x.b[1]) < 0.5)), 'its 4 walls are read from their shapes, each square to the axes', bw.map((x) => [x.a.map(Math.round), x.b.map(Math.round), Math.round(x.t)]));
    ok(br.length === 2 && br.every((x) => area(x.poly) > 1 && x.how === 'space'), 'its 2 IfcSpace give two rooms', br.map((x) => [x.name, Math.round(area(x.poly) * 100) / 100, Math.round(x.z)]));
    console.log('  note  walls: ' + bw.map((x) => '(' + x.a.map(Math.round) + ')-(' + x.b.map(Math.round) + ') t ' + Math.round(x.t) + ' z ' + Math.round(x.z0) + '..' + Math.round(x.z1)).join('; '));
    console.log('  note  rooms: ' + br.map((x) => x.name + ' ' + area(x.poly).toFixed(2) + ' m2 at z ' + Math.round(x.z) + ' level ' + (x.level || 'none')).join('; '));
    // a device on its first wall: half the wall's thickness from its centre line
    const hostLv = OPS.snapshotModel(ed).levels.filter((l) => l.elevation <= bw[0].z0 + 1200).pop() || L1;
    const at0 = LS.linkWallsAt(W(), hostLv.id, 'links')[0];
    if (at0) {
      const mid = [(at0.a[0] + at0.b[0]) / 2, (at0.a[1] + at0.b[1]) / 2], dx = at0.b[0] - at0.a[0], dy = at0.b[1] - at0.a[1], L = Math.hypot(dx, dy), nrm = [-dy / L, dx / L];
      r = await T.devices_add.run({ level: hostLv.guid, devices: [{ kind: 'socket', at: [mid[0] + nrm[0] * (at0.t / 2 + 100), mid[1] + nrm[1] * (at0.t / 2 + 100)], wall: at0.guid }] });
      const d0 = T.devices_list.run({}).devices.find((d) => d.guid === r.devices[0].guid);
      const off = Math.abs((d0.at[0] - at0.a[0]) * nrm[0] + (d0.at[1] - at0.a[1]) * nrm[1]);
      ok(d0.link === 'link-3' && near(off, at0.t / 2, 0.5), 'a socket on one of its walls stands half the wall\'s thickness from its centre line (' + off.toFixed(1) + ' mm)');
    } else ok(false, 'the certification scene has a wall at one of the services model\'s levels', bw.map((x) => [x.z0, x.z1]));
    const lt2 = await fails(async () => T.loads_check.run({ rooms_from: 'link-3' }));
    ok(lt2 === null, 'loads_check runs on its spaces');

    console.log('== an IFC2X3 model as the open one (the 2x3 certification scene), its own copy linked: devices and a circuit');
    const old = await open(fs.readFileSync(cert2)), oldLink = await open(fs.readFileSync(cert2));
    const Wo = () => writer(old), OL = OPS.snapshotModel(old).levels;
    LS.setLinkProvider(() => [{ id: 'link-1', name: 'Building-Architecture.ifc', w: writer(oldLink), m: I4 }]);
    const envO = { ed: () => old, apply: async (label, op) => old.modelChange(op, { label }) }, TO = Object.fromEntries(AG.elecTools(envO).map((x) => [x.name, x]));
    let host = null, lvO = null;
    for (const l of OL) { const ws = LS.linkWallsAt(Wo(), l.id, 'links'); if (ws.length) { host = ws[0]; lvO = l; break; } }
    ok(!!host && /^IFC2X3/i.test(Wo().schema), 'an IFC2X3 model with a linked wall at one of its levels', OL.map((l) => l.name));
    if (host) {
      const mid = [(host.a[0] + host.b[0]) / 2, (host.a[1] + host.b[1]) / 2], dx = host.b[0] - host.a[0], dy = host.b[1] - host.a[1], L = Math.hypot(dx, dy), nrm = [-dy / L, dx / L], u = [dx / L, dy / L];
      const P = (s) => [mid[0] + u[0] * s + nrm[0] * (host.t / 2 + 100), mid[1] + u[1] * s + nrm[1] * (host.t / 2 + 100)];
      const made = await TO.devices_add.run({ level: lvO.guid, walls_from: 'links', devices: [{ kind: 'board', at: P(-500), wall: host.guid }, { kind: 'socket', at: P(500), wall: host.guid, load_w: 1000 }] });
      ok(made.devices.length === 2 && made.devices.every((d) => d.link === 'link-1'), 'a panel and a socket on the linked wall');
      old.modelChange(C.addCircuit({ panel: made.devices[0].guid, breakerA: 16, size: '2.5', devices: [made.devices[1].guid] }), { label: 'circuit' });
      const t3 = dec(old.save());
      ok(/=IFCELECTRICALCIRCUIT\(/.test(t3) && /=IFCFLOWCONTROLLER\([^\n]*'CIRCUITBREAKER'/.test(t3) && /=IFCFLOWSEGMENT\([^\n]*'CABLESEGMENT'/.test(t3) && /=IFCRELCONNECTSPORTTOELEMENT\(/.test(t3) && /=IFCRELCONNECTSPORTS\(/.test(t3),
        'IFC2X3: IfcElectricalCircuit, a flow controller typed CIRCUITBREAKER, a flow segment typed CABLESEGMENT, ports joined', (t3.match(/=IFC(ELECTRICALCIRCUIT|FLOWCONTROLLER|FLOWSEGMENT)\([^\n]*/g) || []).slice(0, 3));
      const again = await open(old.save()), cs = C.checkCircuits(writer(again));
      // 1000 W at 230 V = 4.348 A; the cable runs 1000 mm along the wall + 1200 down (panel at 1500, socket at 300) = 2.2 m
      ok(cs.circuits.length === 1 && cs.circuits[0].devices.length === 1 && near(cs.circuits[0].amps, 1000 / 230, 1e-6) && near(cs.circuits[0].lengthM, 2.2, 0.01) && cs.circuits[0].status === 'ok', 'saved and opened again: one circuit, 4.35 A, a 2.2 m cable, passes', cs.circuits.map((c) => [c.amps, c.lengthM, c.status, c.issues]));
    }
  } else console.log('  note  ../testfiles is not here: the buildingSMART certification scene and the IFC2X3 run are skipped');

  LS.setLinkProvider(null);
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
