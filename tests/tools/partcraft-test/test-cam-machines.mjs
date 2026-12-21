#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-machines.mjs — PartCraft's named machines (cam-machlib.js, cam-machcheck.js; 0.14 MW.372): record validation, the library
 * file (round trip, refusals), my saved machines, filling Setup and a value typed over it, the part file (by value; an old file has
 * none), and the travel check per axis, tool pockets, spindle speed, rotary limit and no machine. Synthetic paths only: no kernel.
 *   node tools/partcraft-test/test-cam-machines.mjs [--verbose]   (or runCamMachineTests() from test-cam.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function runCamMachineTests({ ok, section, near }) {
  const M = await import(DEV + 'cam-machlib.js');
  const K = await import(DEV + 'cam-machcheck.js');
  const C = await import(DEV + 'cam.js');
  const mem = () => { const o = {}; return { getItem: (k) => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); }, o }; };
  const fails = (fn) => { try { fn(); return false; } catch { return true; } };

  section('machines: record, library file, saved');
  const small = M.readMachineDef(M.newMachineDef({ name: 'Small', travel: [200, 200, 80], pockets: 6, rpmMax: 9000, rapid: 4000, toolChange: 10, post: 'fanuc' }));
  ok(small.name === 'Small' && small.travel[0] === 200 && small.pockets === 6 && small.kin === 'none', 'a machine reads back with its travel and pockets');
  ok(fails(() => M.readMachineDef({ ...small, name: '  ' })) && fails(() => M.readMachineDef({ ...small, travel: [0, 1, 1] })) && fails(() => M.readMachineDef({ ...small, travel: [1, 1] }))
    && fails(() => M.readMachineDef({ ...small, kind: 'laser' })) && fails(() => M.readMachineDef({ ...small, pockets: 2.5 })) && fails(() => M.readMachineDef({ ...small, post: 'nope' }))
    && fails(() => M.readMachineDef({ ...small, kin: 'xyz' })) && fails(() => M.readMachineDef({ ...small, rotary: { a: [50, -50] } })) && fails(() => M.readMachineDef({ ...small, rpmMax: NaN })), 'a bad name, travel, kind, pockets, post, axes, limit or number is refused');
  const ex = M.EXAMPLES();
  ok(ex.length === 3 && ex.every((m) => M.readMachineDef(m).name === m.name) && ex[2].kin === 'a' && new Set(ex.map((m) => m.name)).size === 3, 'three example machines, each valid, with distinct names');
  const text = M.exportMachines([small, ...ex], 'Shop');
  const back = M.readMachines(text);
  ok(back.length === 4 && JSON.stringify(back[0]) === JSON.stringify(small) && JSON.parse(text).format === 'partcraft-machine-library', 'a library file round-trips every machine');
  const bad = (fn) => { const x = JSON.parse(text); fn(x); try { M.readMachines(JSON.stringify(x)); return false; } catch { return true; } };
  ok(fails(() => M.readMachines('{nope')) && fails(() => M.readMachines('x'.repeat(M.MACHINE_BYTES + 1))) && bad((x) => { x.format = 'tools'; }) && bad((x) => { x.version = 2; }) && bad((x) => { x.version = 0; }) && bad((x) => { x.machines = 'a'; }) && bad((x) => { x.machines[1].travel = [-1, 1, 1]; }), 'a bad file is refused: not JSON, too big, other format, other version, bad list, bad machine');
  {
    const st = mem();
    ok(M.savedMachines(st).length === 0 && M.saveMachine(small, '', st) && M.savedMachines(st).length === 1, 'save to my machines');
    M.saveMachine({ ...small, travel: [250, 200, 80] }, '', st);
    ok(M.savedMachines(st).length === 1 && M.savedMachines(st)[0].travel[0] === 250, 'the same name replaces');
    M.saveMachine({ ...small, name: 'Renamed' }, 'Small', st);
    ok(M.savedMachines(st).length === 1 && M.savedMachines(st)[0].name === 'Renamed', 'a rename takes the old name out');
    ok(M.removeMachine('Renamed', st) && M.savedMachines(st).length === 0 && !M.removeMachine('Renamed', st), 'delete');
    const s2 = mem(); M.saveMachines(back, s2); s2.o[M.MACHINE_KEY] = '{broken';
    ok(M.savedMachines(s2).length === 0 && M.savedMachines(null).length === 0, 'a broken or missing store gives an empty list, never an error');
    ok(M.saveMachines(back, mem()).added === 4, 'load a file into my machines');
  }

  section('machines: Setup fill, typed over, part file');
  const setup = C.newSetup();
  M.applyMachineDef(setup.machine, small);
  ok(setup.machine.post === 'fanuc' && setup.machine.maxRpm === 9000 && setup.machine.rapid === 4000 && setup.machine.toolChange === 10 && setup.machine.def.name === 'Small' && M.changedFromMachine(setup.machine).length === 0, 'choosing a machine fills post, spindle, rapid and tool change');
  setup.machine.rapid = 3000;
  ok(M.changedFromMachine(setup.machine).join() === 'rapid', 'a value typed over it is marked as changed from the machine');
  M.applyMachineDef(setup.machine, ex[2]);
  ok(setup.machine.kin === 'a' && setup.machine.rapid === 10000, 'a machine with a 4th axis sets the rotary axes');
  M.applyMachineDef(setup.machine, small);
  setup.machine.at = [10, 20, 30];
  const study = { ...C.newStudy(), setup };
  const file = JSON.parse(JSON.stringify(study));
  const re = C.readStudy ? C.readStudy(file) : null;
  ok(re && re.setup.machine.def.name === 'Small' && re.setup.machine.def.pockets === 6 && re.setup.machine.at.join() === '10,20,30', 'the part file keeps the machine by value, with its name and where the work origin sits');
  delete file.setup.machine.def; delete file.setup.machine.at;
  const old = C.readStudy(file);
  ok(old.setup.machine.def === undefined && M.changedFromMachine(old.setup.machine).length === 0, 'an older part opens with no machine');
  file.setup.machine.def = { ...small, travel: [0, 1, 1] };
  ok(fails(() => C.readStudy(file)), 'a part file with a bad machine is refused');

  section('machines: travel check');
  const op = (id) => ({ id, name: id });
  const path1 = (id, pts, extra = {}) => ({ op: op(id), tool: { id: 't' + id, number: 1 }, speeds: { rpm: 8000, feed: 500, clamped: null }, moves: pts.map((p, i) => ({ k: i === 0 ? 'rapid' : 'feed', p, f: 500 })), ...extra });
  const mach = (def, over = {}) => { const s = C.newSetup(); M.applyMachineDef(s.machine, def); Object.assign(s.machine, over); return s; };
  const s1 = mach(small);   // X, Y centred: -100 .. +100 from the work origin; Z: the program's highest point at the top (80 above the bottom)
  const inside = path1('in', [[0, 0, 5], [50, 50, -5], [-90, 90, -10]]);
  ok(K.travelCheck([inside], s1).length === 0, 'a program inside the travel: no line');
  const out = path1('pocket', [[0, 0, 5], [95, 0, -5], [112.5, 0, -5], [0, 0, -5]]);
  const r1 = K.travelCheck([out], s1);
  ok(r1.length === 1 && r1[0].kind === 'travel' && r1[0].axis === 'X' && r1[0].side === 'max' && near(r1[0].by, 12.5, 1e-9) && r1[0].op === 'pocket', 'X past the high end by the stated amount (12.5 mm)');
  const segsAll = (await import(DEV + 'cam-paths.js')).segments([out]);
  ok(segsAll[r1[0].seg] && near(segsAll[r1[0].seg].b[0], 112.5) , 'the line points at the first offending move');
  const low = K.travelCheck([path1('z', [[0, 0, 5], [0, 0, -85]])], s1);
  ok(low.length === 1 && low[0].axis === 'Z' && low[0].side === 'min' && near(low[0].by, 10, 1e-9), 'Z below the low end by 10 mm (the highest point 5 above the work sits at the top of the 80 travel)');
  const y = K.travelCheck([path1('y', [[0, 0, 0], [0, -103, 0]])], s1);
  ok(y.length === 1 && y[0].axis === 'Y' && y[0].side === 'min' && near(y[0].by, 3, 1e-9), 'Y past the low end by 3 mm');
  const bigger = mach({ ...small, travel: [300, 200, 80] });
  ok(K.travelCheck([out], bigger).length === 0, 'travel made bigger so the part fits: the flag goes');
  const moved = mach(small, { at: [150, 100, 80] });
  ok(K.travelCheck([out], moved).some((l) => l.axis === 'X' && near(l.by, 62.5, 1e-9)), 'the work origin moved on the table: the overshoot follows');
  const arc = path1('arc', [[0, 0, 0]]); arc.moves.push({ k: 'arc', p: [0, 0, 0], c: [90, 0, 0], sw: 1, f: 500 }, { k: 'feed', p: [0, 0, 0], f: 500 });
  arc.moves = [{ k: 'rapid', p: [0, 0, 0] }, { k: 'arc', p: [180, 0, 0], c: [90, 0, 0], sw: 1, f: 500 }];
  ok(K.travelCheck([arc], s1).some((l) => l.axis === 'X' && l.side === 'max'), 'an arc is checked along its length, not only at its ends');
  const stock = { min: [0, 0, -30], max: [180, 160, 0] };   // a work origin at the stock's corner: the stock, not the origin, is centred
  ok(K.travelCheck([path1('c', [[0, 0, 0], [180, 160, 0], [0, 0, -5]])], s1, stock).length === 0 && K.travelCheck([path1('c', [[0, 0, 0], [200, 160, 0], [0, 0, -5]])], s1, stock).some((l) => l.axis === 'X' && near(l.by, 10, 1e-9)), 'with the stock given it is centred on the table (a 180 mm stock in 200 travel fits, 10 mm further does not)');
  const t9 = path1('drill', [[0, 0, 5], [0, 0, -5]], { tool: { id: 'x', number: 9 } });
  const rp = K.travelCheck([t9], s1);
  ok(rp.length === 1 && rp[0].kind === 'pockets' && rp[0].tool === 9 && rp[0].pockets === 6, 'tool 9 against 6 pockets is flagged');
  ok(K.travelCheck([t9], mach({ ...small, pockets: 0 })).length === 0 && K.travelCheck([t9], mach({ ...small, pockets: 12 })).length === 0, 'no changer (0) or enough pockets: no pocket line');
  const rpm = path1('fast', [[0, 0, 5], [0, 0, -5]], { speeds: { rpm: 9000, feed: 500, clamped: 'max' } });
  ok(K.travelCheck([rpm], s1).some((l) => l.kind === 'rpm' && l.rpm === 9000), 'a spindle speed held at the maximum is listed');
  const fd = path1('quick', [[0, 0, 5], [0, 0, -5]], { speeds: { rpm: 8000, feed: 6000, clamped: null } });
  ok(K.travelCheck([fd], mach({ ...small, feedMax: 3000 })).some((l) => l.kind === 'feed'), 'a feed above the machine maximum is listed');
  // rotary: a tool leaning 100 degrees about X; the 4th-axis example allows +-360, a copy with +-60 does not
  const lean = (deg) => { const a = deg * Math.PI / 180; return { k: 'feed', p: [0, 0, 0], f: 500, a: [0, -Math.sin(a), Math.cos(a)] }; };
  const tilt = path1('rot', [[0, 0, 5]]); tilt.moves = [{ k: 'rapid', p: [0, 0, 5] }, lean(40), { ...lean(100), p: [5, 0, 0] }];
  const wide = mach(ex[2]), narrow = mach({ ...ex[2], rotary: { a: [-60, 60], b: [-120, 120], c: [-360, 360] } });
  ok(K.travelCheck([tilt], wide).every((l) => l.kind !== 'rotary') && K.travelCheck([tilt], narrow).some((l) => l.kind === 'rotary' && l.axis === 'A' && l.by > 0), 'a rotary angle past its limit is listed; inside it, not');
  ok(K.travelCheck([out, t9, rpm], C.newSetup()).length === 0, 'no machine chosen: no check, no line');

  section('machines: the table in the picture (MW.1036)');
  const V = await import(DEV + 'cam-machview.js');
  const m300 = M.readMachineDef(M.newMachineDef({ name: 'Mid', travel: [300, 200, 100] }));
  const stk = { min: [0, 0, -20], max: [80, 60, 0] };
  const s300 = mach(m300), place0 = K.machinePlace([path1('p', [[0, 0, 0], [10, 0, -5]])], s300, stk);
  ok(near(place0[0], 110) && near(place0[1], 70) && near(place0[2], 100), 'machinePlace: untyped X and Y centre the stock, Z puts the highest point at the top');
  const sh = V.machineShapes(m300, place0, { stock: stk });
  const P = sh.table.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
  ok(near(hi[0] - lo[0], 300) && near(hi[1] - lo[1], 200) && near(hi[2], -20) && near(hi[2] - lo[2], 20), 'the table is 300 x 200, 20 thick, its top at the stock underside');
  ok(near(lo[0] + hi[0], 2 * (150 - 110)) && sh.over.length === 0 && sh.outline.length === 24, 'the stock is centred on the table: no over line; twelve edges drawn');
  ok(near(Math.max(...sh.outline.map((q) => q[2])), 80), 'the outline stands on the table top and is the Z travel high');
  const typed = V.machineShapes(m300, [290, 0, 0], { stock: stk });
  ok(typed.over.length === 1 && typed.over[0].what === 'stock' && typed.over[0].side === 'X+' && near(typed.over[0].by, 70), 'a work origin at X 290: the stock is 70 mm over X+');
  const sides = V.machineShapes(m300, [-5, -5, 0], { stock: { min: [0, 0, 0], max: [310, 210, 10] } }).over.map((o) => o.side).sort().join();
  ok(sides === 'X+,X-,Y+,Y-', 'over names each side');
  const fx = V.machineShapes(m300, place0, { stock: stk, fixtures: [{ name: 'Vise', min: [-30, 0, -50], max: [110, 60, -20] }] });
  ok(near(Math.max(...Array.from(fx.table.positions).filter((_, i) => i % 3 === 2)), -50), 'a vise stands on the table: the table top drops to its foot');
  ok(V.machineShapes(M.readMachineDef(M.newMachineDef({ kind: 'lathe' })), [0, 0, 0], { stock: stk }) === null && V.machineShapes(null, [0, 0, 0], {}) === null, 'a lathe, or no machine: null');
  const base = K.travelCheck([out], s1), withStock = K.travelCheck([out], s1, null, []);
  ok(JSON.stringify(base) === JSON.stringify(withStock), 'travelCheck without stock or fixtures gives the same entries as before');
  const over = K.travelCheck([path1('p', [[0, 0, 0], [10, 0, -5]])], mach(m300, { at: [290, null, null] }), stk);
  ok(over.length === 1 && over[0].kind === 'table' && over[0].side === 'X+' && over[0].what === 'stock', 'travelCheck adds a table entry for the overhang, and nothing else');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
  await runCamMachineTests({ ok, section, near });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
