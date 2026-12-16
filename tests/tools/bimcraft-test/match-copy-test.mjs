/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --matchcopy` (MW.244): Match properties (match-props.js) per kind, the ticks, mixed targets and
 * undo; Copy to levels (copy-to-levels.js): positions, offsets, the top rule, doors and windows with and without their wall,
 * counts, one undo step, redo.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function matchCopyMode({ APP, WebIFC, IfcModel, quiet }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), { IfcEditor } = await imp('ifc-edit.js');
  const M = await imp('match-props.js'), C = await imp('copy-to-levels.js');
  const COL = await imp('model-columns.js'), BEAM = await imp('model-beams.js'), { ModelWriter } = await imp('model-write.js');
  let bad = 0, good = 0;
  const ok = (cond, label, d) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && d !== undefined ? ' ' + JSON.stringify(d) : '')); };
  const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;
  const text = N.newBuilding({ name: 'Match', levels: N.stackLevels(4, 3000, (i) => 'Level ' + (i + 1)), fileName: 'm.ifc', now: new Date('2026-12-07T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  const writer = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const snap = () => OPS.snapshotModel(ed);
  const change = (o) => ed.modelChange(o);
  let s = snap();
  const [L1, L2, L3, L4] = s.levels.map((l) => l.guid), [l1, l2, l3, l4] = s.levels.map((l) => l.id);
  const wallAt = (y, st = l1) => snap().walls.find((w) => w.storey === st && near(w.a[1], y, 1) && near(w.b[1], y, 1));
  change(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [8000, 0], justification: 'interior' }], typeKey: 'int-2x4', height: 2700, baseOffset: 100 }));
  change(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 5000], b: [8000, 5000] }], typeKey: 'ext-2x6', topLevel: L2 }));
  change(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 9000], b: [8000, 9000] }], typeKey: 'ext-2x6', topLevel: L2 }));

  console.log('== Match properties: walls');
  const src = (e) => M.sourceFor(e, snap().levels);
  let from = src({ ...wallAt(0), kind: 'wall' });
  ok(from.kind === 'wall' && from.values.typeKey === 'int-2x4', 'the source is read');
  const second = wallAt(5000);
  let r = change(M.matchOp(from, [second.guid], {}));
  let w = wallAt(5000);
  ok(r.changed === 1 && w.typeKey === 'int-2x4' && near(w.height, 2700) && !w.topLevel && w.justification === 'interior' && near(w.baseOffset, 100), 'type, height, location line and base offset are the first wall\'s', { t: w.typeKey, h: w.height, j: w.justification, b: w.baseOffset });
  ed.undo();
  w = wallAt(5000);
  ok(w.typeKey === 'ext-2x6' && w.topLevel === L2 && w.justification === 'center' && near(w.baseOffset, 0), 'one Undo puts it back');
  const third = wallAt(9000);
  r = change(M.matchOp(from, [third.guid], { height: false }));
  w = wallAt(9000);
  ok(w.typeKey === 'int-2x4' && w.topLevel === L2 && near(w.height, 3000 - w.baseOffset), 'height unticked: the type changes, the top does not', { t: w.typeKey, top: w.topLevel, h: w.height });
  r = change(M.matchOp(from, [third.guid], { height: false }));
  ok(r.changed === 0 && r.same === 1, 'matching again: already the same');
  r = change(M.matchOp(from, [wallAt(0).guid], {}));
  ok(r.changed === 0, 'the source is never its own target');
  // a top that follows the level above, matched onto a wall of another level, follows that level's own
  change(OPS.drawWalls({ storey: L2, segs: [{ a: [0, 12000], b: [8000, 12000] }], typeKey: 'int-2x4', height: 2000 }));
  r = change(M.matchOp(src({ ...wallAt(5000), kind: 'wall' }), [wallAt(12000, l2).guid], {}));
  ok(wallAt(12000, l2).topLevel === L3, '"to the level above" stays that rule on another level');

  console.log('== Match properties: doors, windows, mixed targets');
  change(OPS.placeOpening({ wall: wallAt(0).guid, typeKey: 'door-single', offset: 500, width: 1000, height: 2200 }));
  change(OPS.placeOpening({ wall: wallAt(5000).guid, typeKey: 'door-single', offset: 500, width: 800, height: 2000 }));
  change(OPS.placeOpening({ wall: wallAt(5000).guid, typeKey: 'win-double-hung', offset: 3000, width: 900, height: 1000, sill: 900 }));
  change(OPS.placeOpening({ wall: wallAt(9000).guid, typeKey: 'win-double-hung', offset: 3000, width: 600, height: 600, sill: 1200 }));
  const op = (y, kind) => snap().openings.find((o) => o.kind === kind && o.wallGuid === wallAt(y).guid);
  from = src(op(0, 'door'));
  r = change(M.matchOp(from, [op(5000, 'door').guid, op(5000, 'window').guid, wallAt(9000).guid], {}));
  ok(r.changed === 1 && r.other === 2 && near(op(5000, 'door').width, 1000) && near(op(5000, 'door').height, 2200), 'a door takes width and height; a window and a wall are skipped and counted', r);
  ed.undo();
  ok(near(op(5000, 'door').width, 800), 'Undo puts the door back');
  from = src(op(5000, 'window'));
  r = change(M.matchOp(from, [op(9000, 'window').guid], { width: false }));
  const wn = op(9000, 'window');
  ok(near(wn.height, 1000) && near(wn.sill, 900) && near(wn.width, 600), 'a window takes height and sill, not the unticked width', wn);
  from = src({ ...wallAt(5000), kind: 'wall' });
  r = change(M.matchOp(from, [op(0, 'door').guid], {}));
  ok(r.changed === 0 && r.other === 1, 'a door with a wall as the source is skipped and counted');
  ok(M.sourceFor({ kind: 'roof' }).refuse === 'similar.err.nokind' && M.sourceFor({ kind: 'door', library: {} }).refuse === 'similar.err.library', 'refusals in Create similar\'s own way');

  console.log('== Match properties: floors, columns, beams');
  const P = [[20000, 0], [24000, 0], [24000, 4000], [20000, 4000]], Q = [[30000, 0], [34000, 0], [34000, 4000], [30000, 4000]];
  for (const R of [P, Q]) change(OPS.drawWalls({ storey: L1, segs: R.map((p, i) => ({ a: p, b: R[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: L2 }));
  change(OPS.placeFloor({ storey: L1, seed: [22000, 2000], mode: 'room', kind: 'concrete', thickness: 220 }));
  change(OPS.placeFloor({ storey: L1, seed: [32000, 2000], mode: 'room', kind: 'wood' }));
  const floors = () => snap().derived.floors.filter((f) => f.storey === l1).sort((a, b) => a.seed[0] - b.seed[0]);
  let [fa, fb] = floors();
  r = change(M.matchOp(src({ ...fa, kind: 'floor', floorKind: fa.kind }), [fb.guid], {}));
  fb = floors()[1];
  ok(r.changed === 1 && fb.kind === 'concrete' && near(fb.thickness, 220), 'floor: type and thickness', fb);
  change(COL.placeColumns({ storey: L1, points: [[1000, 2000]], shape: 'round', width: 450, topLevel: L2 }));
  change(COL.placeColumns({ storey: L1, points: [[3000, 2000]], shape: 'rect', width: 250, depth: 300, height: 2000 }));
  const cols = (st = l1) => COL.readColumns(writer(), st).sort((a, b) => a.at[0] - b.at[0]);
  r = change(M.matchOp(src({ ...cols()[0], kind: 'column' }), [cols()[1].guid], {}));
  let c = cols()[1];
  ok(r.changed === 1 && c.shape === 'round' && near(c.width, 450) && c.topLevel === L2 && near(c.h, 3000), 'column: shape, size and top', c);
  change(BEAM.placeBeams({ storey: L1, segs: [{ a: [0, 1000], b: [6000, 1000] }], width: 350, depth: 600, material: 'timber', topLevel: L2 }));
  change(BEAM.placeBeams({ storey: L1, segs: [{ a: [0, 3000], b: [6000, 3000] }], width: 200, depth: 300, height: 2500 }));
  const beams = (st = l1) => BEAM.readBeams(writer(), st).sort((a, b) => a.a[1] - b.a[1]);
  r = change(M.matchOp(src({ ...beams()[0], kind: 'beam' }), [beams()[1].guid], {}));
  let b = beams()[1];
  ok(r.changed === 1 && b.material === 'timber' && near(b.width, 350) && near(b.depth, 600) && b.topLevel === L2, 'beam: material, size and top', b);

  console.log('== Copy to levels');
  const on = (st) => snap().walls.filter((x) => x.storey === st);
  const front = wallAt(0), back = wallAt(5000);
  const doors = snap().openings.filter((o) => [front.guid, back.guid].includes(o.wallGuid));
  const col = cols()[0];
  const before = { walls: snap().walls.length, openings: snap().openings.length };
  r = change(C.copyToLevels({ walls: [front.guid, back.guid], openings: [doors[0].guid], columns: [col.guid], levels: [L2, L3, L4] }));
  ok(r.perLevel.length === 3 && r.perLevel.every((p) => p.walls === 2 && p.openings === doors.length && p.columns === 1), 'counts per level: two walls, their doors and windows once, one column', r.perLevel);
  for (const [st, name] of [[l2, 'Level 2'], [l3, 'Level 3'], [l4, 'Level 4']]) {
    const a = wallAt(0, st), k = wallAt(5000, st);
    ok(a && k && near(a.baseOffset, front.baseOffset) && a.justification === front.justification && a.typeKey === front.typeKey && near(a.height, front.height), name + ': the same lines, types, offsets and fixed height', a && { b: a.baseOffset, h: a.height });
    const o = snap().openings.filter((x) => x.storey === st);
    ok(o.length === doors.length && o.every((x) => doors.some((d) => d.kind === x.kind && near(d.offset, x.offset) && near(d.sill, x.sill) && near(d.width, x.width))), name + ': doors and windows at the same places');
    ok(cols(st).length === 1 && near(cols(st)[0].at[0], col.at[0]), name + ': the column at the same plan position');
  }
  ok(wallAt(5000, l2).topLevel === L3 && wallAt(5000, l3).topLevel === L4 && !wallAt(5000, l4).topLevel && near(wallAt(5000, l4).height, back.height) && r.kept === 2, 'the top follows the level above; on the top level the wall and the column keep their height', { kept: r.kept });
  ok(cols(l2)[0].topLevel === L3 && !cols(l4)[0].topLevel && near(cols(l4)[0].h, col.h), 'columns follow the same rule');
  const made = snap().walls.length;
  ed.undo();
  ok(snap().walls.length === before.walls && snap().openings.length === before.openings && !cols(l2).length && !cols(l4).length, 'one Undo removes all three levels');
  ed.redo();
  ok(snap().walls.length === made && cols(l4).length === 1, 'Redo makes them again');
  ed.undo();

  console.log('== A door without its wall');
  const door = snap().openings.find((o) => o.kind === 'door' && o.wallGuid === front.guid);
  let err = null;
  try { change(C.copyToLevels({ openings: [door.guid], levels: [L3] })); } catch (e) { err = e; }
  ok(err?.key === 'copylv.err.nothing' && err.report.skipped.length === 1 && err.report.skipped[0].why === 'nowall' && err.report.skipped[0].level === 'Level 3' && err.report.skipped[0].kind === 'door', 'no wall there: skipped and named, nothing changed', err?.report?.skipped || String(err));
  // a wall at the same place, drawn the other way round
  change(OPS.drawWalls({ storey: L3, segs: [{ a: [8000, 0], b: [0, 0] }], typeKey: 'int-2x4', height: 2700 }));
  r = change(C.copyToLevels({ openings: [door.guid], levels: [L3, L4] }));
  const there = snap().openings.find((o) => o.storey === l3);
  ok(there && near(there.offset, 8000 - door.offset - door.width) && there.face !== door.face && there.hand !== door.hand, 'the wall there takes it, at the same place, swinging the same way', there && { offset: there.offset, face: there.face });
  ok(r.perLevel[0].openings === 1 && r.perLevel[1].openings === 0 && r.skipped.length === 1 && r.skipped[0].level === 'Level 4', 'counts per level, the other level named', r.skipped);
  r = null; err = null;
  try { change(C.copyToLevels({ openings: [door.guid], levels: [L3] })); } catch (e) { err = e; }
  ok(err?.report.skipped[0].why === 'taken', 'a door already there: skipped');

  console.log('== Floors need their room');
  fa = floors()[0];
  const room = snap().walls.filter((x) => x.storey === l1 && x.a[0] >= 20000 && x.a[0] <= 24000).map((x) => x.guid);
  r = change(C.copyToLevels({ walls: room, floors: [fa.guid], levels: [L2] }));
  ok(r.perLevel[0].floors === 1 && r.perLevel[0].walls === 4, 'a floor goes with its room\'s walls', r.perLevel);
  r = change(C.copyToLevels({ floors: [fa.guid], columns: [col.guid], levels: [L4] }));
  ok(r.perLevel[0].floors === 0 && r.skipped.some((x) => x.why === 'noroom') && r.perLevel[0].columns === 1, 'no room there: the floor is skipped, the column is copied', r.skipped);

  await crossModel({ imp, WebIFC, IfcModel, IfcEditor, quiet, ok, near, N, OPS, ModelWriter, C, COL, BEAM });

  console.log(`match-copy: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}

/** MW.813: drawn elements copied out of one model and pasted into others (drawn-clip.js, clipboard.js). */
async function crossModel({ imp, WebIFC, IfcModel, IfcEditor, quiet, ok, near, N, OPS, ModelWriter, COL, BEAM }) {
  const D = await imp('drawn-clip.js'), CB = await imp('clipboard.js'), WA = await imp('wall-assemblies.js');
  const model = async (names, spacing = 3000) => {
    const text = N.newBuilding({ name: 'Paste', levels: N.stackLevels(names.length, spacing, (i) => names[i]), fileName: 'p.ifc', now: new Date('2026-12-14T12:00:00Z') });
    const engine = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, engine);
    const writer = () => new ModelWriter(ed.W, ed.api, ed.mid);
    return { ed, engine, writer, snap: () => OPS.snapshotModel(ed), change: (o) => ed.modelChange(o) };
  };
  const recipe = (name, t) => ({ version: 1, key: 'wall-mine', name, exterior: true, layers: [
    { mat: 'brick', t: 102, function: 'finish', core: false }, { mat: 'insulation', t, function: 'insulation', core: false }, { mat: 'block', t: 140, function: 'structure', core: true }] });
  const A = await model(['Ground', 'First']);
  A.change((ed) => { const w = new ModelWriter(ed.W, ed.api, ed.mid); return w.run((x) => { WA.writeAssembly(x, recipe('Cavity wall', 80)); return { id: null, ids: [] }; }); });
  const G = A.snap().levels[0].guid, G1 = A.snap().levels[1].guid;
  const P = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
  A.change(OPS.drawWalls({ storey: G, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'wall-mine', topLevel: G1 }));
  const front = () => A.snap().walls.find((w) => near(w.a[1], 0, 1) && near(w.b[1], 0, 1));
  A.change(OPS.placeOpening({ wall: front().guid, typeKey: 'door-single', offset: 500, width: 900, height: 2100 }));
  A.change(OPS.placeOpening({ wall: front().guid, typeKey: 'win-double-hung', offset: 3000, width: 1200, height: 1000, sill: 900 }));
  A.change(OPS.placeFloor({ storey: G, seed: [3000, 2000], mode: 'room', kind: 'concrete', thickness: 200 }));
  A.change(COL.placeColumns({ storey: G, points: [[2000, 2000]], shape: 'rect', width: 300, depth: 300, topLevel: G1 }));
  A.change(BEAM.placeBeams({ storey: G, segs: [{ a: [0, 2000], b: [6000, 2000] }], width: 200, depth: 400, topLevel: G1 }));
  const picks = { walls: A.snap().walls.map((w) => w.guid), openings: A.snap().openings.map((o) => o.guid), floors: A.snap().derived.floors.map((f) => f.guid),
    columns: COL.readColumns(A.writer()).map((c) => c.guid), beams: BEAM.readBeams(A.writer()).map((b) => b.guid), ceilings: [] };

  console.log('== Drawn clip: collect, keep and check');
  const data = D.collectDrawn(A.writer(), picks);
  const clip = CB.drawnClip(data, { model: 'tab-a', file: 'a.ifc', now: '2026-12-14T12:00:00.000Z' });
  const back = CB.validateClip(JSON.parse(JSON.stringify(clip)));
  ok(back.ok && back.clip.kind === 'drawn' && back.clip.count === 9 && clip.count === 9, 'four walls, a door, a window, a floor, a column, a beam survive the check', back.errors);
  ok(back.ok && JSON.stringify(back.clip.data) === JSON.stringify(data), 'nothing is lost or changed by it');
  ok(data.pack?.types.length === 1 && data.pack.types[0].recipe.layers.length === 3, 'the wall type goes with its layers');
  const broken = (f) => { const c = JSON.parse(JSON.stringify(clip)); f(c.data); return CB.validateClip(c).ok; };
  ok(!broken((d) => { d.walls[0].a = [1e12, 0]; }) && !broken((d) => { d.walls[0].lv = 7; }) && !broken((d) => { d.hosted[0].width = -1; }) && !broken((d) => { d.columns = {}; })
    && !broken((d) => { d.levels = []; }) && !broken((d) => { d.walls = Array(6000).fill(d.walls[0]); }) && !broken((d) => { d.walls[0].typeKey = 'x'.repeat(9000); })
    && !CB.validateClip({ ...clip, data: null }).ok, 'bad shapes, sizes, counts and level numbers are refused');

  console.log('== Paste in place into another model');
  const B = await model(['Ground', 'First']);
  let r = B.change(D.pasteDrawn(back.clip.data, { mode: 'place' }));
  let s = B.snap();
  const samePlace = (w) => picks.walls.length === 4 && A.snap().walls.some((x) => near(x.a[0], w.a[0]) && near(x.a[1], w.a[1]) && near(x.b[0], w.b[0]) && near(x.b[1], w.b[1]));
  ok(s.walls.length === 4 && s.walls.every(samePlace) && s.walls.every((w) => w.typeKey === 'wall-mine' && near(w.t, 322) && w.topLevel), 'four walls at the same positions, with the type', s.walls.map((w) => [w.a, w.b, w.typeKey, w.t]));
  ok(WA.readAssemblies(B.writer()).find((x) => x.key === 'wall-mine')?.layers.length === 3, 'the type is there with its three layers');
  const host = s.walls.find((w) => near(w.a[1], 0, 1) && near(w.b[1], 0, 1));
  ok(s.openings.length === 2 && s.openings.every((o) => o.wallGuid === host.guid) && s.openings.some((o) => o.kind === 'door' && near(o.offset, 500) && near(o.width, 900)) && s.openings.some((o) => o.kind === 'window' && near(o.sill, 900) && near(o.offset, 3000)), 'the door and window are in their wall', s.openings.map((o) => [o.kind, o.offset, o.sill]));
  ok(s.derived.floors.length === 1 && near(s.derived.floors[0].thickness, 200) && COL.readColumns(B.writer()).length === 1 && BEAM.readBeams(B.writer()).length === 1 && !r.used.length && !r.kept.length && !r.skipped.length && !r.beside, 'the floor, column and beam too; nothing to say', r);
  B.ed.undo();
  ok(!B.snap().walls.length && !B.snap().openings.length && !COL.readColumns(B.writer()).length && !WA.readAssemblies(B.writer()).length, 'one undo removes the whole paste, its type too');
  B.ed.redo();
  ok(B.snap().walls.length === 4 && B.snap().openings.length === 2, 'redo makes it again');

  console.log('== Saved as IFC, opened again');
  const bytes = B.ed.save();
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(bytes instanceof Uint8Array ? bytes : new TextEncoder().encode(bytes));
  const ed2 = new IfcEditor(WebIFC, engine), s2 = OPS.snapshotModel(ed2);
  ok(s2.walls.length === 4 && s2.openings.length === 2 && s2.walls.every((w) => w.typeKey === 'wall-mine'), 'the walls, doors and windows read back as drawn walls', s2.walls.length);
  const w0 = s2.walls[0];
  ed2.modelChange(OPS.changeWall(w0.guid, { height: 2500 }));
  ok(near(OPS.snapshotModel(ed2).walls.find((w) => w.guid === w0.guid).height, 2500), 'and take the wall tool');

  console.log('== Paste to two chosen levels');
  const C2 = await model(['Basement', 'Ground', 'First', 'Second']);
  const lv = C2.snap().levels;
  r = C2.change(D.pasteDrawn(back.clip.data, { mode: 'levels', levels: [lv[0].guid, lv[2].guid] }));
  s = C2.snap();
  ok(s.walls.filter((w) => w.storey === lv[0].id).length === 4 && s.walls.filter((w) => w.storey === lv[2].id).length === 4 && s.walls.length === 8 && s.openings.length === 4 && r.perLevel.length === 2 && r.perLevel.every((p) => p.walls === 4 && p.openings === 2 && p.floors === 1 && p.columns === 1 && p.beams === 1), 'made on both', r.perLevel);
  C2.ed.undo();
  ok(!C2.snap().walls.length && !C2.snap().openings.length, 'one undo removes both levels');

  console.log('== A level without that name, a type that differs');
  const E = await model(['Level A', 'Level B']);
  E.change((ed) => { const w = new ModelWriter(ed.W, ed.api, ed.mid); return w.run((x) => { WA.writeAssembly(x, { ...recipe('Cavity wall', 150), key: 'wall-theirs' }); return { id: null, ids: [] }; }); });
  r = E.change(D.pasteDrawn(back.clip.data, { mode: 'place' }));
  s = E.snap();
  ok(r.used.length === 1 && r.used[0].from === 'Ground' && r.used[0].to === 'Level A', 'the level used is named', r.used);
  const types = WA.readAssemblies(E.writer());
  ok(r.kept.join() === 'Cavity wall' && types.length === 1 && near(types[0].layers[1].t, 150) && s.walls.every((w) => w.typeKey === 'wall-theirs'), 'the model\'s own type of that name is kept and used, and said', { kept: r.kept, types: types.map((t) => t.key) });
  const F = await model(['Ground', 'First']);
  F.change((ed) => { const w = new ModelWriter(ed.W, ed.api, ed.mid); return w.run((x) => { WA.writeAssembly(x, recipe('Another wall', 60)); return { id: null, ids: [] }; }); });
  r = F.change(D.pasteDrawn(back.clip.data, { mode: 'place' }));
  const ft = WA.readAssemblies(F.writer());
  ok(ft.length === 2 && ft.some((t) => t.name === 'Another wall' && near(t.layers[1].t, 60)) && F.snap().walls.every((w) => w.typeKey !== 'wall-mine' && near(w.t, 322)) && !r.kept.length, 'another type under the same key is left alone; the copied one comes in beside it', ft.map((t) => [t.key, t.name]));

  console.log('== In the model it came from');
  r = A.change(D.pasteDrawn(back.clip.data, { mode: 'place', sameModel: true }));
  ok(r.beside && A.snap().walls.length === 8 && A.snap().walls.some((w) => near(w.a[0], 6100)), 'beside the originals', A.snap().walls.map((w) => w.a[0]));
  A.ed.undo();
  r = A.change(D.pasteDrawn(back.clip.data, { mode: 'levels', levels: [G1], sameModel: true }));
  ok(!r.beside && A.snap().walls.filter((w) => w.storey === A.snap().levels[1].id).length === 4, 'on another level: in place', r.perLevel);
}
