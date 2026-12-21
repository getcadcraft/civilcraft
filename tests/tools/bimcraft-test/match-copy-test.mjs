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
  await fourKinds({ imp, WebIFC, IfcModel, IfcEditor, quiet, ok, near, N, OPS, ModelWriter });

  await runsCopy({ imp, WebIFC, IfcModel, IfcEditor, quiet, ok, near, N, OPS, ModelWriter, C });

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

/** MW.1040: pipe and duct runs go along in Copy to levels. */
async function runsCopy({ imp, WebIFC, IfcModel, IfcEditor, quiet, ok, near, N, OPS, ModelWriter, C }) {
  let r;
  const model = async (names, spacing = 3000) => {
    const text = N.newBuilding({ name: 'Runs', levels: N.stackLevels(names.length, spacing, (i) => names[i]), fileName: 'r.ifc', now: new Date('2026-12-17T12:00:00Z') });
    const engine = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, engine);
    return { ed, writer: () => new ModelWriter(ed.W, ed.api, ed.mid), snap: () => OPS.snapshotModel(ed), change: (o) => ed.modelChange(o) };
  };
  console.log('== Copy to levels: pipe and duct runs (MW.1040)');
  const MEP = await imp('mep-model.js');
  const R = await model(['Level 1', 'Level 2', 'Level 3', 'Level 4']);
  const rl = R.snap().levels, [m1, m2, m3, m4] = rl.map((l) => l.guid);
  const runsOn = (st) => MEP.readRuns(R.writer()).filter((x) => x.storey === st);
  const sysCount = () => R.ed.api.GetLineIDsWithType(R.ed.mid, WebIFC.IFCDISTRIBUTIONSYSTEM).size();
  const cw = MEP.runDefaults('pipe', 'cw', '1/2');
  const put = (spec) => R.change(MEP.placeRun({ storey: m1, ...spec }));
  put({ ...cw, points: [[0, 0, 2400], [6000, 0, 2400]], valves: [{ s: 3000, kind: 'ball' }], fieldWelds: [500], instruments: [{ s: 800, tag: 'PI-1', kind: 'PI', loc: 'field' }], line: 'CW-101', ends: [{ eq: 'eq-gone', port: 'out' }, null] });
  put({ ...cw, points: [[1500, 3000, 2400], [1500, 0, 2400]] });
  put({ ...cw, points: [[4500, 3000, 2400], [4500, 0, 2400]] });
  put({ kind: 'duct', system: 'supply', shape: 'rect', w: 300, h: 200, points: [[0, 6000, 2700], [3000, 6000, 2700], [3000, 9000, 2700]] });
  const src = runsOn(rl[0].id);
  const nparts = (st) => runsOn(st).reduce((a, x) => a + x.parts.length, 0);
  const sys1 = sysCount();
  const p1 = nparts(rl[0].id);
  ok(src.length === 4 && p1 > 8 && src.every((x) => x.parts.length), 'level 1 has four runs with parts', { n: src.length, p1 });
  r = R.change(C.copyToLevels({ runs: src.map((x) => x.guid), levels: [m2, m3, m4] }));
  ok(r.perLevel.length === 3 && r.perLevel.every((p) => p.runs === 4 && !p.walls), 'four runs per level', r.perLevel);
  for (const l of rl.slice(1)) {
    const c = runsOn(l.id), a = c.find((x) => x.kind === 'pipe' && x.points.length === 2 && x.points[1][0] === 6000);
    ok(c.length === 4 && nparts(l.id) === p1, l.name + ': four runs and the same count of parts as level 1', { n: c.length, parts: nparts(l.id), p1 });
    ok(c.every((x) => src.some((o) => o.kind === x.kind && o.system === x.system && o.size === x.size && o.mat === x.mat && o.points.length === x.points.length && o.points.every((q, k) => q.every((v, j) => near(v, x.points[k][j], 0.01))))), l.name + ': same points (height above the level), size, material, system');
    ok(a && a.valves.length === 1 && a.valves[0].kind === 'ball' && a.fieldWelds.join() === '500', l.name + ': valve and field weld kept', a && a.valves);
    ok(a && a.ends.every((e) => !e) && !a.instruments.length && !a.line, l.name + ': ends free, no instrument, no line number', a && { e: a.ends, i: a.instruments, l: a.line });
  }
  ok(sysCount() === sys1, 'the copies join the same systems', { sys1, now: sysCount() });
  ok(src.every((x) => runsOn(rl[0].id).some((y) => y.guid === x.guid)) && runsOn(rl[0].id).length === 4, 'level 1 is untouched');
  const after = R.snap().levels.length, partsAll = nparts(rl[1].id) + nparts(rl[2].id) + nparts(rl[3].id);
  R.ed.undo();
  ok(!runsOn(rl[1].id).length && !runsOn(rl[2].id).length && !runsOn(rl[3].id).length && runsOn(rl[0].id).length === 4, 'one Undo takes all twelve away');
  R.ed.redo();
  ok(nparts(rl[1].id) + nparts(rl[2].id) + nparts(rl[3].id) === partsAll && runsOn(rl[3].id).length === 4, 'Redo brings them back');
  // saved and opened again: the copies and their fittings are there, their ports connected
  R.ed.redo();
  const pairsOf = (e) => MEP.connectedPairs({ api: e.api, mid: e.mid });
  const bytes2 = R.ed.save();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(bytes2 instanceof Uint8Array ? bytes2 : new TextEncoder().encode(bytes2));
  const ed3 = new IfcEditor(WebIFC, eng2), back2 = MEP.readRuns(new ModelWriter(ed3.W, ed3.api, ed3.mid));
  ok(back2.length === 16, 'saved and opened again: sixteen runs', back2.length);
  const pp = (e) => [...pairsOf(e).values()].reduce((n, set) => n + set.size, 0);
  ok(pp(ed3) === pp(R.ed) && pp(ed3) >= 4 * 4, 'the ports are connected on the copies after reload', { reloaded: pp(ed3), live: pp(R.ed) });
  R.ed.undo();
  // a level whose layout refuses: runs skipped, the rest made, that level as it was
  R.change(MEP.placeRun({ storey: m3, ...cw, points: [[1530, -3000, 2400], [1530, 0, 2400]] }));
  const before3 = nparts(rl[2].id);
  r = R.change(C.copyToLevels({ runs: src.map((x) => x.guid), levels: [m2, m3, m4] }));
  ok(r.skipped.some((x) => x.kind === 'run' && x.why === 'layout' && x.level === 'Level 3' && x.reason?.key) && r.perLevel.find((p) => p.name === 'Level 3').runs === 0, 'level 3 is skipped with a reason', r.skipped);
  ok(runsOn(rl[2].id).length === 1 && nparts(rl[2].id) === before3 && runsOn(rl[1].id).length === 4 && runsOn(rl[3].id).length === 4, 'level 3 is as it was; levels 2 and 4 are made');
  R.ed.undo();
  // runs alone, nothing to make
  const e = (() => { try { R.change(C.copyToLevels({ runs: src.map((x) => x.guid), levels: [m1] })); return null; } catch (x) { return x; } })();
  ok(e && e.key === 'copylv.err.nothing', 'only the level the runs are on: nothing to make');
}

/** MW.1064: stairs, ramps, free railings and roofs carried by copy and paste, and Insert from a model file (insert-model.js). */
async function fourKinds({ imp, WebIFC, IfcModel, IfcEditor, quiet, ok, near, N, OPS, ModelWriter }) {
  const D = await imp('drawn-clip.js'), CB = await imp('clipboard.js'), ST = await imp('res-stair.js'), RM = await imp('model-ramps.js'), RR = await imp('res-railing.js');
  const SL = await imp('model-slabs.js'), IM = await imp('insert-model.js');
  const model = async (names, spacing = 3000) => {
    const text = N.newBuilding({ name: 'Kinds', levels: N.stackLevels(names.length, spacing, (i) => names[i]), fileName: 'k.ifc', now: new Date('2026-12-18T12:00:00Z') });
    const engine = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
    const ed = new IfcEditor(WebIFC, engine);
    return { ed, writer: () => new ModelWriter(ed.W, ed.api, ed.mid), snap: () => OPS.snapshotModel(ed), change: (o) => ed.modelChange(o) };
  };
  const count = (m) => { const w = m.writer(), D2 = SL.readDerived(w); return { walls: m.snap().walls.length, stairs: ST.readStairs(w).length, ramps: RM.readRamps(w).length, railings: RR.readRailings(w).length, roofs: D2.roofs.length, floors: D2.floors.length }; };
  const allGuids = (m) => { const w = m.writer(); return [...m.snap().walls, ...m.snap().openings, ...ST.readStairs(w), ...RM.readRamps(w), ...RR.readRailings(w), ...SL.readDerived(w).roofs, ...SL.readDerived(w).floors].map((x) => x.guid); };

  console.log('== Stairs, ramps, railings and roofs (MW.1064)');
  const A = await model(['Ground', 'First']);
  const [G, G1] = A.snap().levels.map((l) => l.guid);
  const P = [[0, 0], [6000, 0], [6000, 5000], [0, 5000]];
  for (const lv of [G, G1]) A.change(OPS.drawWalls({ storey: lv, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', ...(lv === G ? { topLevel: G1 } : { height: 2700 }) }));
  const front = () => A.snap().walls.find((w) => w.storey === A.snap().levels[0].id && near(w.a[1], 0, 1) && near(w.b[1], 0, 1));
  A.change(OPS.placeOpening({ wall: front().guid, typeKey: 'door-single', offset: 500, width: 900, height: 2100 }));
  A.change(OPS.placeFloor({ storey: G, seed: [3000, 2500], mode: 'room', kind: 'concrete', thickness: 200 }));
  A.change(OPS.placeFloor({ storey: G1, seed: [3000, 2500], mode: 'room', kind: 'concrete', thickness: 200 }));
  A.change(ST.placeStair({ level: G, start: [1000, 2500], angle: 0, kind: 'straight', width: 1000, tread: 250, riserMax: 190 }));
  A.change(RM.placeRamp({ storey: G, start: [-3000, 1000], angle: 0, rise: 600, width: 1200 }));
  A.change(RR.placeRailing({ level: G1, points: [[500, 4500], [5500, 4500]] }));
  A.change(OPS.placeRoof({ storey: G1, seed: [3000, 2500], pitch: 30, gables: [] }));
  const a = count(A);
  ok(a.stairs === 1 && a.ramps === 1 && a.railings === 1 && a.roofs === 1, 'model A has the four kinds', a);
  const picksAll = (m) => { const w = m.writer(); return { walls: m.snap().walls.map((x) => x.guid), openings: m.snap().openings.map((x) => x.guid), floors: SL.readDerived(w).floors.map((x) => x.guid), stairs: ST.readStairs(w).map((x) => x.guid), ramps: RM.readRamps(w).map((x) => x.guid), railings: RR.readRailings(w).map((x) => x.guid), roofs: SL.readDerived(w).roofs.map((x) => x.guid) }; };
  const data = D.collectDrawn(A.writer(), picksAll(A));
  ok(data.stairs.length === 1 && data.ramps.length === 1 && data.railings.length === 1 && data.roofs.length === 1, 'collected: one of each', Object.keys(data));
  ok(data.roofs[0].lv === 1 || data.roofs[0].lv === 0, 'the roof is copied with its walls\' level', data.roofs[0].lv);
  const clip = CB.drawnClip(data, { model: 'a', file: 'a.ifc', now: '2026-12-18T12:00:00.000Z' });
  const back = CB.validateClip(JSON.parse(JSON.stringify(clip)));
  { const x = JSON.parse(JSON.stringify(data)), y = back.clip.data; const diff = Object.keys({ ...x, ...y }).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
  ok(back.ok && !diff.length, 'the clip passes its check unchanged', { diff, errors: back.errors }); }
  const broken = (f) => { const c = JSON.parse(JSON.stringify(clip)); f(c.data); return CB.validateClip(c).ok; };
  ok(!broken((d) => { d.stairs[0].start = [1e12, 0]; }) && !broken((d) => { d.stairs[0].kind = 'zig'; }) && !broken((d) => { d.ramps[0].width = -5; }) && !broken((d) => { d.railings[0].points = [[0, 0]]; }) && !broken((d) => { d.roofs[0].seed = 'x'; }) && !broken((d) => { d.roofs = {}; }) && !broken((d) => { d.stairs[0].lv = 9; }), 'bad stair, ramp, railing and roof rows are refused');
  const old = JSON.parse(JSON.stringify(clip)); for (const k of ['stairs', 'ramps', 'railings', 'roofs']) delete old.data[k];
  const oldBack = CB.validateClip(old);
  ok(oldBack.ok && oldBack.clip.data.stairs.length === 0 && oldBack.clip.data.roofs.length === 0, 'a clip from before the four lists still passes');

  const B = await model(['Ground', 'First']);
  const r = B.change(D.pasteDrawn(back.clip.data, { mode: 'place' }));
  const b = count(B);
  ok(b.stairs === 1 && b.ramps === 1 && b.railings === 1 && b.roofs === 1 && b.walls === 8, 'pasted: stair, ramp, railing, roof, eight walls', { b, r: r.skipped });
  const sB = ST.readStairs(B.writer())[0], sA = ST.readStairs(A.writer())[0];
  ok(near(sB.start[0], sA.start[0], 1) && near(sB.width, 1000, 1) && sB.storey === B.snap().levels[0].id && near(ST.stairHeight(B.writer(), sB).height, 3000, 1), 'the stair is where it was, its width and height kept, to the level above', sB);
  ok(near(RM.readRamps(B.writer())[0].width, 1200, 1) && near(RM.readRamps(B.writer())[0].start[0], -3000, 1), 'the ramp is where it was');
  ok(SL.readDerived(B.writer()).roofs[0].parts.length > 0, 'the roof has its faces over the pasted walls');
  ok(r.perLevel.some((l) => l.stairs === 1) && r.perLevel.some((l) => l.roofs === 1), 'the result counts each kind', r.perLevel);
  B.ed.undo();
  ok(count(B).stairs === 0 && count(B).roofs === 0 && count(B).walls === 0, 'one Undo removes everything', count(B));
  B.ed.redo();
  ok(count(B).stairs === 1 && count(B).roofs === 1, 'Redo brings it back');

  // a roof without its walls; a stair whose type... (stairs carry no type); no level above
  const solo = D.collectDrawn(A.writer(), { roofs: picksAll(A).roofs });
  const C = await model(['Ground', 'First']);
  let e = null;
  try { C.change(D.pasteDrawn(CB.validateDrawn(solo), { mode: 'place' })); } catch (x) { e = x; }
  ok(e && e.report?.skipped.some((x) => x.kind === 'roof' && x.why === 'nowalls'), 'a roof alone is skipped: its walls were not copied', e?.report?.skipped);
  const oneLevel = await model(['Only']);
  oneLevel.change(D.pasteDrawn(CB.validateDrawn(D.collectDrawn(A.writer(), { stairs: picksAll(A).stairs })), { mode: 'place' }));
  ok(count(oneLevel).stairs === 1 && near(ST.stairHeight(oneLevel.writer(), ST.readStairs(oneLevel.writer())[0]).height, 3000, 1), 'with no level above the stair keeps its own height');

  console.log('== Insert from a model file (MW.1064)');
  const text = A.ed.save();
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  const file = await IM.openModelFile(WebIFC, IfcModel, bytes, { name: 'a.ifc' });
  ok(file.levels.length === 2 && file.levels[0].counts.walls === 4 && file.levels[0].counts.stairs === 1 && file.levels[0].counts.ramps === 1 && file.levels[1].counts.roofs === 1 && file.levels[1].counts.railings === 1, 'the file\'s levels are listed with counts', file.levels.map((l) => l.counts));
  const both = file.collect(file.levels.map((l) => l.guid));
  const only2 = file.collect([file.levels[1].guid]);
  ok(only2.data.stairs.length === 0 && only2.left.stairs === 1 && only2.data.roofs.length === 1 && only2.data.walls.length === 4, 'level 2 only: no stair, and it is counted as left out', only2.left);
  file.close();
  const T = await model(['Ground', 'First']);
  T.change(D.pasteDrawn(both.data, { mode: 'place' }));
  const first = allGuids(T).length;
  T.change(D.pasteDrawn(both.data, { mode: 'place', shift: [20000, 0] }));
  const ids2 = allGuids(T);
  ok(ids2.length === 2 * first && new Set(ids2).size === ids2.length, 'inserted twice: every id is new', { n: ids2.length });
  const stairsT = ST.readStairs(T.writer());
  ok(stairsT.length === 2 && near(Math.abs(stairsT[1].start[0] - stairsT[0].start[0]), 20000, 1), 'the second set is 20 m beside the first');
  T.change(ST.changeStair(stairsT[1].guid, { width: 1200 }));
  const after = ST.readStairs(T.writer());
  ok(near(after.find((x) => x.guid === stairsT[1].guid).width, 1200, 1) && near(after.find((x) => x.guid === stairsT[0].guid).width, 1000, 1), 'the second stair is edited alone');
  T.ed.undo(); T.ed.undo();
  ok(count(T).stairs === 1, 'Undo steps back one insert at a time');
  // refusals
  let bad = null;
  try { await IM.openModelFile(WebIFC, IfcModel, new TextEncoder().encode(N.newBuilding({ name: 'Empty', levels: N.stackLevels(1, 3000, () => 'L'), fileName: 'e.ifc', now: new Date('2026-12-18T12:00:00Z') })), { name: 'e.ifc' }); } catch (x) { bad = x; }
  ok(bad?.key === 'insert.err.nodrawn', 'a file with no drawn elements is refused', bad?.key);
  bad = null;
  try { await IM.openModelFile(WebIFC, IfcModel, new Uint8Array(IM.MAX_FILE + 1), { name: 'big.ifc' }); } catch (x) { bad = x; }
  ok(bad?.key === 'insert.err.big', 'a file over the limit is refused before loading', bad?.key);
  bad = null;
  try { await IM.openModelFile(WebIFC, IfcModel, new TextEncoder().encode('not a model'), { name: 'x.ifc' }); } catch (x) { bad = x; }
  ok(!!bad?.key && /^insert\.err\./.test(bad.key), 'text that is not a model is refused in words', bad?.key);
}
