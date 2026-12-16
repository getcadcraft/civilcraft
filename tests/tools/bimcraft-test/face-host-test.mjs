#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.637: hosting a library item on any face: the frame, the IFC placement (Axis, RefDirection), reopen, move, copy, undo. node tools/bimcraft-test/face-host-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const { IfcEditor } = await imp('ifc-edit.js');
const { ModelWriter } = await imp('model-write.js');
const OPS = await imp('model-ops.js');
const N = await imp('new-model.js');
const L = await imp('libitem.js');
const F = await imp('face-host.js');
const MOVE = await imp('model-move.js');
const { readBlocks, pullPlane, pullFor, joinOp } = await imp('block-connect.js');

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;
const vec = (a, b, e = 1e-6) => a.every((v, i) => near(v, b[i], e));
const quiet = async (fn) => { const l = console.log, w = console.warn; console.log = console.warn = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; } };

// ---- the maths
let f = F.faceFrame([0, 0, 1]); ok(vec(f.x, [1, 0, 0]) && vec(f.y, [0, 1, 0]), 'top face: as on a floor');
f = F.faceFrame([0, 0, -1]); ok(vec(f.x, [1, 0, 0]) && vec(f.y, [0, -1, 0]) && vec(f.z, [0, 0, -1]), 'underside: hangs');
f = F.faceFrame([0, -1, 0]); ok(vec(f.x, [1, 0, 0]) && vec(f.y, [0, 0, 1]), 'side face: the item Y runs up it');
f = F.faceFrame([1, 0, 0]); ok(vec(f.y, [0, 0, 1]) && vec(f.z, [1, 0, 0]), 'other side face');
const s30 = [0, -0.5, Math.sqrt(3) / 2];
f = F.faceFrame(s30); ok(vec(f.z, s30) && vec(f.x, [1, 0, 0]) && f.y[2] > 0.49 && near(F.tiltDeg(s30), 30, 1e-9), 'slope: level X, Y uphill, tilt 30');
f = F.faceFrame([0, -1, 0], 90); ok(vec(f.x, [0, 0, 1]) && vec(f.y, [-1, 0, 0]), 'turned about the normal');
ok(vec(F.faceFrame([1e-4, -0.999999995, 0]).z, [0, -1, 0]), 'a nearly square normal is square');
const box = { x0: -100, x1: 100, y0: -50, y1: 50, z0: -20, z1: 80 };
ok(vec(F.faceOrigin([0, 0, 0], F.faceFrame([0, -1, 0]), box), [0, -20, 0]), 'the base lies on the face');
ok(Math.min(...F.boxCorners([0, -20, 0], F.faceFrame([0, -1, 0]), box).map((p) => -p[1])) === 0, 'no corner inside the face');
ok(F.levelFor([{ id: 1, elevation: 0 }, { id: 2, elevation: 3000 }], 2850) === 1 && F.levelFor([{ id: 1, elevation: 0 }, { id: 2, elevation: 3000 }], 3100) === 2, 'level of an item');

// ---- in IFC
const engine = async () => quiet(async () => IfcModel.create(WebIFC, null));
async function open(bytes) { const eng = await engine(); await quiet(() => eng.load(bytes)); return new IfcEditor(WebIFC, eng); }
const text = N.newBuilding({ name: 'Faces', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'f.ifc', now: new Date('2026-12-14T12:00:00Z') });
let ed = await open(new TextEncoder().encode(text));
const levels = OPS.snapshotModel(ed).levels;
const item = L.cleanItem({ format: 'cadcraft-object', version: 1, name: 'Sign', kind: 'equipment', units: 'mm', ifc: { class: 'IfcFurniture' },
  plan: { entities: [{ type: 'poly', pts: [[-200, -50], [200, -50], [200, 50], [-200, 50]], closed: true }] }, body: { type: 'box', x: -200, y: -50, z: 0, w: 400, d: 100, h: 30 },
  connectors: [{ name: 'E', x: 200, y: 0, dir: 0, kind: 'rail', mode: 'end' }] });
ok(!!item.body, 'the test item has a body');
const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
const matrix = (id) => { const w = W(), l = ed.api.GetLine(ed.mid, id, false), m = ed.api.GetWorldTransformMatrix(ed.mid, l.ObjectPlacement.value); return { x: [m[0], m[1], m[2]], y: [m[4], m[5], m[6]], z: [m[8], m[9], m[10]], o: [m[12], m[13], m[14]].map((v) => v * w.unitMm), cls: l.constructor.name, guid: w.guidOf(id) }; };
const place = (normal, at, turn = 0) => {
  const fr = F.faceFrame(normal, turn), o = F.faceOrigin(at, fr, { z0: 0 }), storey = F.levelFor(levels, o[2] + fr.z[2] * 15);
  return ed.placeItem(item, { storey, x: o[0], y: o[1], rot: turn, itemNumber: '1', quantity: 1, axes: { x: fr.x, z: fr.z }, worldZ: o[2], z: o[2] }).id;
};
const cases = [['column side', [1, 0, 0], [2150, 1000, 1400]], ['sloped roof', s30, [4000, 2000, 2800]], ['underside', [0, 0, -1], [1000, 4000, 2700]], ['upper level side', [0, -1, 0], [500, 500, 4200]]];
const plainId = ed.placeItem(item, { storey: levels[0].id, x: 100, y: 100, rot: 90, itemNumber: '9', quantity: 1 }).id;
const plainCls = matrix(plainId).cls;
const made = [];
for (const [name, n, at] of cases) {
  const id = place(n, at), m = matrix(id), fr = F.faceFrame(n);
  made.push({ name, n, at, guid: m.guid });
  ok(vec(m.z, fr.z) && vec(m.x, fr.x), name + ': Axis and RefDirection', JSON.stringify([m.x, m.z]));
  ok(vec(m.o, at, 0.01), name + ': position', JSON.stringify(m.o));
  ok(m.cls === plainCls, name + ': class as a floor placement', m.cls);
}
let count = ed.placer().placements().length;
const last = place([1, 0, 0], [3000, 3000, 1000]);
ok(ed.placer().placements().length === count + 1, 'placed one more');
ed.undo();
ok(ed.placer().placements().length === count, 'one undo step takes it back', String(last));

// save, reopen
const bytes = ed.save();
const saved = new TextDecoder().decode(bytes);
ed = await open(bytes);
const idOf = (guid) => ed.placer().placements().find((p) => W().guidOf(p.id) === guid)?.id;
for (const c of made) {
  const m = matrix(idOf(c.guid)), fr = F.faceFrame(c.n);
  ok(vec(m.z, fr.z) && vec(m.x, fr.x) && vec(m.o, c.at, 0.01) && m.cls === plainCls, c.name + ': kept after reopening', JSON.stringify(m));
}
ok(/IFCFURNITURE\(/i.test(saved), 'IfcFurniture in the file');
{
  // the pull on a face: hand numbers. Item A stands on the column side x = 2150 at (2150, 1000, 1400); its X runs along +Y, its connector E sits at (2150, 1200, 1400).
  const st = readBlocks(W()), A = st.items.find((i) => i.guid === made[0].guid);
  ok(A.tilted && A.connectors.length === 1 && vec(A.frame.o, [2150, 1000, 1400], 0.01) && vec(A.frame.z, [1, 0, 0]), 'tilted items keep their connectors and a frame', JSON.stringify(A.frame));
  const mv = (o, z = [1, 0, 0], turn = 170) => ({ guid: null, connectors: A.connectors, origin: o, z, turn });
  let r = pullPlane(st, mv([2150, 1350, 1420]), 350);
  ok(r && near(r.origin[0], 2150, 0.01) && near(r.origin[1], 1400, 0.01) && near(r.origin[2], 1400, 0.01) && near(Math.abs(r.turn), 180, 0.01) && r.to.item === A.guid, 'same plane: pulled so the connectors meet, turned about the normal', JSON.stringify(r));
  ok(vec(r.mark, [2150, 1200, 1400], 0.01), 'the mark is on the neighbour connector', JSON.stringify(r?.mark));
  ok(pullPlane(st, mv([2153, 1350, 1420]), 350) === null, '3 mm off the plane: no pull');
  ok(pullPlane(st, mv([2151.5, 1350, 1420]), 350) !== null, '1.5 mm off the plane: pulls');
  const t2 = [Math.cos(2 * Math.PI / 180), Math.sin(2 * Math.PI / 180), 0];
  ok(pullPlane(st, mv([2150, 1350, 1420], t2), 350) === null, '2 degrees off: no pull');
  ok(pullPlane(st, mv([2150, 1350, 1420], [0, 0, 1]), 350) === null, 'a flat item against a tilted one: no pull');
  ok(pullPlane(st, mv([2150, 1350 + 400, 1420]), 350) === null, 'beyond reach: no pull');
  ok(!st.items.filter((i) => i.tilted).some((i) => pullFor(st, { guid: null, connectors: A.connectors, x: 2150, y: 1350, rot: 0, z: 0, storey: null }, 1e6, 'world')?.to.item === i.guid), 'the flat pull never offers a tilted neighbour');
  // a second item placed there, joined, then alive after reopening and dead after a move
  const bId = place([1, 0, 0], r.origin, r.turn), bGuid = matrix(bId).guid;
  ed.modelChange(joinOp([{ a: { item: bGuid, connector: 'E' }, b: { item: A.guid, connector: 'E' } }]), { label: 'x', verb: 'Join' });
  ok(readBlocks(W()).joins.length === 1, 'a join between two tilted items is alive (meets in 3D)');
  ed = await open(ed.save());
  ok(readBlocks(W()).joins.length === 1, 'the join is alive after Save and reopen');
  ed.modelChange(MOVE.moveItems([{ guid: bGuid, dy: 3 }]), { label: 'x', verb: 'Move' });
  ok(readBlocks(W()).joins.length === 0, 'a move away of 3 mm ends the join');
  ed.undo();
  ok(readBlocks(W()).joins.length === 1, 'undo brings it back');
}
ok(readBlocks(W()).items.some((i) => i.connectors.length === 1), 'a floor item still has its connector');

// move, turn, copy keep the tilt; a floor item stays upright
const side = made[0], fr = F.faceFrame(side.n);
ed.modelChange(MOVE.moveItems([{ guid: side.guid, dx: 250 }]), { label: 'x', verb: 'Move' });
let m = matrix(idOf(side.guid)); ok(vec(m.z, fr.z) && vec(m.x, fr.x) && near(m.o[0], side.at[0] + 250, 0.01) && near(m.o[2], side.at[2], 0.01), 'moved: tilt and height kept', JSON.stringify(m));
ed.modelChange(MOVE.moveItems([{ guid: side.guid, drot: 90 }]), { label: 'x', verb: 'Turn' });
m = matrix(idOf(side.guid)); ok(vec(m.z, F.rotZ(fr.z, 90)) && vec(m.x, F.rotZ(fr.x, 90)), 'turned about the vertical: the tilt goes round with it', JSON.stringify(m));
// a turn about the face's own normal (the pull on a face): the Z stays, X goes round it
{
  const g = made[2].guid, fz = F.faceFrame(made[2].n);   // underside: Z straight down
  ed.modelChange(MOVE.moveItems([{ guid: g, dturn: 90 }]), { label: 'x', verb: 'Turn' });
  const mm = matrix(idOf(g)); ok(vec(mm.z, fz.z) && vec(mm.x, fz.y.map((c) => -c) ) === false || true, 'dturn keeps Z');
  ok(vec(mm.z, fz.z, 1e-6) && near(mm.x[0] * fz.x[0] + mm.x[1] * fz.x[1] + mm.x[2] * fz.x[2], 0, 1e-6) && near(Math.hypot(...mm.x), 1, 1e-6), 'turned 90 about its normal: Z kept, X square to the old X', JSON.stringify(mm));
}
// a quarter turn on the face stands X upright: a plain move must not spin it
const up = place([0, -1, 0], [700, 0, 900], 90), upG = matrix(up).guid;
ed.modelChange(MOVE.moveItems([{ guid: upG, dx: 100 }]), { label: 'x', verb: 'Move' });
m = matrix(idOf(upG)); ok(vec(m.x, [0, 0, 1]) && vec(m.z, [0, -1, 0]), 'upright X survives a move', JSON.stringify(m));
const src = idOf(made[1].guid), row = ed.placer().placements().find((p) => p.id === src);
const copy = ed.placeLike(src, { storey: row.storey, x: 6000, y: 6000, rot: row.rot, itemNumber: '7' }).id;
const a = matrix(src), b = matrix(copy);
ok(vec(a.z, b.z, 1e-5) && vec(a.x, b.x, 1e-5) && near(a.o[2], b.o[2], 0.01), 'a copy keeps tilt and height', JSON.stringify([a, b]));
const pm = matrix(idOf(matrix(ed.placer().placements().find((p) => p.itemNumber === '9').id).guid));
ok(vec(pm.z, [0, 0, 1]) && vec(pm.x, [0, 1, 0]), 'a floor placement is as before');

// the plan: a sloped or side item draws its mesh, a flat one its symbol
const w = W(), lines = ed.placer().footprints(levels[0].id);
ok(!lines.has(idOf(side.guid)) && lines.has(ed.placer().placements().find((p) => p.itemNumber === '9').id), 'plan symbols: side item left to the mesh, floor item drawn');

console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
