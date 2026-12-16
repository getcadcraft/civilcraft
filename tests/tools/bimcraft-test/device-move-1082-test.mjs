#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
// time-limit: 60
/**
 * device-move-1082-test.mjs — FX.1082 (Discord, BIMBro, 2026-12-02): "I cannot move or alter my electrical outlets". A free-standing device (a ceiling light)
 * could be moved; a socket or switch on a wall followed its wall and could not be moved on its own. Now Move takes it like a click on the plan puts one:
 * to the nearest wall face within 600 mm of where it is dropped (sliding along its wall, or onto another), one undo step; nowhere near a wall is refused.
 * Also: Delete (removeDevices) and a property change on a wall device.
 *   node tools/bimcraft-test/device-move-1082-test.mjs
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..'), APP = path.join(ROOT, 'public_html/assets/apps/bimcraft', process.env.BIM_BUILD || 'dev');   // BIM_BUILD=0.14 runs it against the released build
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
register('data:text/javascript,' + encodeURIComponent(`import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) { if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true }; return next(spec, ctx); }`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js'), { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js');
const OPS = await imp('model-ops.js'), N = await imp('new-model.js'), EL = await imp('res-elec.js'), MM = await imp('model-modify.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + d + ')' : '')); };
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const quiet = async (f) => { const l = console.log; console.log = () => {}; try { return await f(); } finally { console.log = l; } };
const eng = await quiet(() => IfcModel.create(WebIFC, null));
await quiet(() => eng.load(new TextEncoder().encode(N.newBuilding({ name: 'Dev', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'd.ifc', now: new Date('2026-12-11T12:00:00Z') }))));
const ed = new IfcEditor(WebIFC, eng);
const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
const level = OPS.snapshotModel(ed).levels[0].guid;
ed.modelChange(OPS.drawWalls({ storey: level, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'int-100', height: 3000 }));
const south = (await imp('model-walls.js')).readWalls(W()).find((x) => x.a[1] === 0 && x.b[1] === 0);
ed.modelChange(EL.placeDevice({ kind: 'socket.double', level, wall: south.guid, at: [2000, 0], side: 1, offset: 2000 }));
ed.modelChange(EL.placeDevice({ kind: 'luminaire', level, at: [3000, 2000] }));
const devs = () => EL.readDevices(W());
const sock = () => devs().find((d) => d.kind === 'socket.double'), lamp = () => devs().find((d) => d.kind === 'luminaire');
const s0 = sock();
ok(!!s0 && !!s0.wall, 'a socket on the south wall', JSON.stringify(s0 && { at: s0.at, wall: s0.wall }));

console.log('== Move: along its wall');
let n0 = ed.changes.length;
ed.modelChange(MM.moveElements([{ guid: s0.guid, dx: 1500, dy: 0 }]));
let s1 = sock();
ok(near(s1.at[0], s0.at[0] + 1500, 2) && near(Math.abs(s1.at[1]), Math.abs(s0.at[1]), 2) && s1.wall === s0.wall, 'moved 1500 along the wall, still on it', JSON.stringify([s0.at, s1.at]));
ok(ed.changes.length === n0 + 1, 'one undo step');
ok(near(s1.offset - s0.offset, 1500, 2), 'its offset along the wall follows', s1.offset);
console.log('== Move: onto another wall');
ed.modelChange(MM.moveElements([{ guid: s1.guid, dx: 2400, dy: 1900 }]));   // dropped near the east wall (x = 6000), about 2000 up it
let s2 = sock();
ok(s2.wall !== s1.wall && near(s2.at[0], 6000 - 50 - 0, 80), 'dropped beside the east wall: it jumps onto that wall', JSON.stringify({ at: s2.at, same: s2.wall === s1.wall }));
console.log('== Move: nowhere near a wall');
const before = JSON.stringify(sock());
let refused = null; try { ed.modelChange(MM.moveElements([{ guid: s2.guid, dx: -3000, dy: 0 }])); } catch (e) { refused = e.key || e.message; }
ok(refused === 'res.err.elwall' && JSON.stringify(sock()) === before, 'dropped in the middle of the room: refused, nothing changes', refused);
console.log('== a free-standing light still moves as before');
const l0 = lamp(); ed.modelChange(MM.moveElements([{ guid: l0.guid, dx: 500, dy: -300 }]));
ok(near(lamp().at[0], l0.at[0] + 500, 1) && near(lamp().at[1], l0.at[1] - 300, 1), 'moved by 500, -300');
console.log('== the wall moves: its socket follows');
const wall = (await imp('model-walls.js')).readWalls(W()).find((x) => x.guid === s2.wall);
const sx = sock().at.slice();
ed.modelChange(MM.moveElements([{ guid: wall.guid, dx: 300, dy: 0 }]));
ok(near(sock().at[0], sx[0] + 300, 5), 'the east wall moved 300: the socket went with it', JSON.stringify([sx, sock().at]));
console.log('== change and delete');
ed.modelChange(EL.changeDevice(sock().guid, { circuit: 'C7', load: 360 }));
ok(sock().circuit === 'C7' && sock().load === 360, 'circuit and load of a wall socket change');
ed.modelChange(EL.removeDevices([sock().guid, lamp().guid]));
ok(devs().length === 0, 'delete takes both');
console.log('== 2026-12-13 (s-2817): what the Move tool picks by a click, and pipe / duct runs and equipment');
{
  const MEP = await imp('mep-model.js'), EQ = await imp('mep/equipment.js');
  ed.modelChange(EL.placeDevice({ kind: 'socket.double', level, wall: south.guid, at: [2000, 0], side: 1, offset: 2000 }));
  ed.modelChange(MEP.placeRun({ ...MEP.runDefaults('pipe', 'cw', '3/4'), storey: level, kind: 'pipe', points: [[1000, 3000], [2500, 3000]], ends: [null, null] }));
  ed.modelChange(MEP.placeRun({ ...MEP.runDefaults('duct', 'supply'), storey: level, kind: 'duct', points: [[1000, 1500], [2500, 1500]], ends: [null, null] }));
  ed.modelChange(EQ.placeEquipment({ storey: level, kind: 'ahu', x: 4500, y: 2500, z: 0, rot: 0 }));
  const mv = MM.movables(W());
  const d0 = sock();
  const md = mv.find((e) => e.guid === d0.guid);
  // modify-ui.js selected() matches the viewer's pick (an express id) against e.ids or w.byGuid(e.guid): for a device byGuid finds nothing, so ids must carry the id
  ok(!!md && (md.ids || []).includes(d0.id), 'movables lists the socket with its own id (the id a click in the plan picks)', JSON.stringify(md && md.ids));
  const runs = MEP.readRuns(W()), eqs = EQ.readEquipment(W());
  for (const r of runs) { const e = mv.find((x) => x.guid === r.guid); ok(!!e && e.ids.includes(r.id), 'movables lists the ' + r.kind + ' run with its ids'); }
  ok(!!mv.find((e) => e.guid === eqs[0].guid && e.ids.includes(eqs[0].id)), 'movables lists the air handler with its id');
  const at = () => ({ p: MEP.readRuns(W()).find((r) => r.kind === 'pipe').points[0].slice(0, 2), d: MEP.readRuns(W()).find((r) => r.kind === 'duct').points[0].slice(0, 2), a: [EQ.readEquipment(W())[0].x, EQ.readEquipment(W())[0].y] });
  const b = at(), n1 = ed.changes.length;
  ed.modelChange(MM.moveElements([runs.find((r) => r.kind === 'pipe').guid, runs.find((r) => r.kind === 'duct').guid, eqs[0].guid].map((guid) => ({ guid, dx: 300, dy: 500 }))));
  const a = at();
  ok(near(a.p[0], b.p[0] + 300) && near(a.p[1], b.p[1] + 500), 'a pipe run moves by 300, 500', JSON.stringify([b.p, a.p]));
  ok(near(a.d[0], b.d[0] + 300) && near(a.d[1], b.d[1] + 500), 'a duct run moves by 300, 500', JSON.stringify([b.d, a.d]));
  ok(near(a.a[0], b.a[0] + 300) && near(a.a[1], b.a[1] + 500), 'an air handler moves by 300, 500', JSON.stringify([b.a, a.a]));
  ok(ed.changes.length === n1 + 1, 'all three in one undo step');
  ed.modelChange(MEP.removeRuns(runs.map((r) => r.guid))); ed.modelChange(EQ.removeEquipment([eqs[0].guid])); ed.modelChange(EL.removeDevices([sock().guid]));
  ok(MEP.readRuns(W()).length === 0 && EQ.readEquipment(W()).length === 0, 'runs and equipment delete');
}
console.log(`\ndevice-move-1082: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
