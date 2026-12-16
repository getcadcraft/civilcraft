/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plan-turn-test.mjs — BimCraft plan views turned on the page (MW.246), DOM-free, run by
 *   node bin/test-bimcraft.mjs --plan-turn
 * plan-turn.js (the transform, upright text, square to a wall, north up, the crop), the view / template / copy fields in the IFC,
 * and the turned plan in its PDF, on a sheet and in DXF.
 */
import path from 'node:path';

export async function planTurnMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + detail + ')' : '')); };
  const load = (f) => import(path.join(APP, f));
  const [T, N, OPS, VM, VC, PA, RS, CAD, PDF, MT, MM] = await Promise.all(['plan-turn.js', 'new-model.js', 'model-ops.js', 'views-model.js', 'view-copies.js', 'plan-annos.js', 'res-sheets.js', 'plan-cad.js', 'model-pdf.js', 'model-tools.js', 'model-measure-ui.js'].map(load));
  const { IfcEditor } = await load('ifc-edit.js');
  const { ModelWriter } = await load('model-write.js');
  const dec = (b) => new TextDecoder().decode(b);
  const near = (a, b, e = 1e-9) => (Array.isArray(a) ? a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= e) : Math.abs(a - b) <= e);
  async function open(bytes) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(bytes);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, levels: OPS.snapshotModel(ed).levels, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const fresh = (name) => open(new TextEncoder().encode(N.newBuilding({ name, levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-08T12:00:00Z') })));

  console.log('== MW.246 the transform');
  const p = [12345.678, -9876.5];
  ok([0, 30, 90, 135, 180, 270, -41.25].every((a) => near(T.unturnPt(T.turnPt(p, a), a), p, 1e-8)), 'page and back is the same point at 0, 30, 90, 135, 180, 270 and -41.25 degrees');
  ok(near(T.turnPt([1000, 0], 90), [0, 1000], 0) && near(T.turnPt([1000, 0], 180), [-1000, 0], 0) && near(T.turnPt([1000, 0], 270), [0, -1000], 0), 'counter-clockwise, exact at the quarter turns');
  ok(Math.abs(Math.hypot(...T.turnPt([3000, 4000], 33)) - 5000) < 1e-9, 'a length is not changed');
  // text: whatever the turn, level text is level on the page and text along a line reads from the bottom or the right
  const page = (rot, turn, along) => T.normDeg(T.textRot(rot, turn, along) + turn);
  for (const turn of [0, 90, 135, 180, 270]) {
    const level = page(0, turn, false), runs = [0, 30, 90, 135, 180, 270, 315].map((r) => page(r, turn, true));
    ok(turn === 0 ? level === 0 : near(level, 0) && runs.every((r) => r > -90 && r <= 90), 'turn ' + turn + ': level text level, text along a line upright', level + ' / ' + runs.join());
  }
  ok(T.textRot(180, 0) === 180, 'a view not turned leaves a text as it was');
  ok(near(page(0, 30, true), 30) && near(page(0, 135, true), -45) && T.upright(-90) === 90 && T.upright(90) === 90, 'along a line it turns with it; straight up the page reads from the right');

  console.log('== square to a wall, north up, crop');
  const wall = (deg) => [[0, 0], [Math.cos(deg * Math.PI / 180) * 5000, Math.sin(deg * Math.PI / 180) * 5000]];
  for (const [deg, want] of [[30, -30], [-30, 30], [150, 30], [210, -30], [60, -60], [120, 60], [90, 90], [270, 90], [0, 0], [180, 0]]) {
    const [a, b] = wall(deg), got = T.squareTurn(a, b), q = T.turnPt(b, got);
    ok(near(got, want, 1e-7) && Math.abs(q[1]) < 1e-6, 'a wall at ' + deg + ' degrees: turned ' + want + ', level, the shorter way', got);
  }
  ok(near(T.squareTurn(...wall(30).reverse()), -30, 1e-7), 'the same from either end of the wall');
  const north = T.northOfAngle(20);
  ok(near(T.viewTurn({ turnBy: 'north' }, north), -20, 1e-7) && near(T.turnPt(north, -20), [0, 1], 1e-9), 'true north 20 degrees: North up turns -20 and north points up');
  ok(T.viewTurn({ turnBy: 'north' }, null) === 0 && T.viewTurn({ turnBy: 'north' }, [0, 1]) === 0 && T.viewTurn({ turnBy: '', turnDeg: 45 }) === 0 && T.viewTurn({ turnBy: 'angle', turnDeg: 405 }) === 45, 'no true north: as modeled; As modeled ignores a kept angle');
  const crop = [1000, 2000, 5000, 4000];
  const vc = T.viewCrop(crop, 30), back = T.storedCrop(vc, 30);
  ok(near([vc[2] - vc[0], vc[3] - vc[1]], [4000, 2000], 1e-9) && near([(vc[0] + vc[2]) / 2, (vc[1] + vc[3]) / 2], T.turnPt([3000, 3000], 30), 1e-9) && near(back, crop, 1e-8), 'a crop stays square to the page, same size, round the same place; and back');
  ok(T.viewCrop(crop, 0) === crop && T.viewCrop(null, 30) === null, 'no turn or no crop: untouched');

  console.log('== tools follow the page');
  const along = (deg, len) => [Math.cos(deg * Math.PI / 180) * len, Math.sin(deg * Math.PI / 180) * len];
  let s = MT.snapPoint(along(31, 4000), { walls: [] }, { from: [0, 0], ortho: true, turn: -30, round: 0 });
  ok(near(s.angle, 30, 1e-9) && near(s.p[1] / s.p[0], Math.tan(Math.PI / 6), 1e-12), 'ortho on a view turned -30: parallel to the wall at 30 degrees', s.angle);
  s = MT.snapPoint(along(122, 4000), { walls: [] }, { from: [0, 0], ortho: true, turn: -30, round: 0 });
  ok(near(s.angle, 120, 1e-9), 'and square to it', s.angle);
  s = MT.snapPoint(along(31, 4000), { walls: [] }, { from: [0, 0], ortho: true, turn: 0, round: 0 });
  ok(s.angle === 0, 'a view not turned: ortho along the model as before', s.angle);
  ok(near(Math.hypot(...T.pageStep([4200, 0], -30)), 4200, 1e-9) && near(T.pageStep([4200, 0], -30), along(30, 4200), 1e-9), 'a typed step along the page keeps its real length');
  const o = MM.orthoTo([0, 0], along(33, 1000), -30);
  ok(near(Math.atan2(o[1], o[0]) * 180 / Math.PI, 30, 1e-9), 'the plan measure held straight across the page');

  console.log('== kept in the file: view, template, copy, true north');
  const A = await fresh('A'), L = A.levels[0].guid;
  const strip = (x) => x.replace(/FILE_NAME\([\s\S]*?\);/, '');
  A.ed.modelChange(VM.setPlanView(L, { scale: 100 }));
  ok(!/'TurnBy'/.test(dec(A.ed.save())), 'a view that was never turned writes nothing about turning');
  const old = dec(A.ed.save()), old2 = await open(new TextEncoder().encode(old));
  const v0 = VM.readPlanViews(old2.w()).get(old2.levels[0].id);
  ok(v0.turnBy === '' && v0.turnDeg === 0 && strip(dec(old2.ed.save())) === strip(old), 'an older file opens as modeled (0) and saves without change');
  const n0 = A.ed.changes.length;
  A.ed.modelChange(VM.setPlanView(L, { turnBy: 'wall', turnDeg: -30, crop: [0, 0, 8000, 6000] }));
  ok(A.ed.changes.length === n0 + 1, 'turning a view is one undo step');
  let B = await open(A.ed.save());
  let v = VM.readPlanViews(B.w()).get(B.levels[0].id);
  ok(v.turnBy === 'wall' && v.turnDeg === -30 && v.scale === 100 && !VM.readPlanViews(B.w()).get(B.levels[1].id), 'saved and read back; the other level has none', JSON.stringify([v.turnBy, v.turnDeg]));
  const dup = A.ed.modelChange(VC.duplicateView({ of: 'plan:' + L, mode: 'own', name: 'Copy' }));
  let c = VC.readCopies(A.w()).find((x) => x.id === dup.copy);
  ok(c.range.turnBy === 'wall' && c.range.turnDeg === -30, 'Duplicate copies the turn', JSON.stringify(c.range));
  A.ed.modelChange(VC.saveCopy(dup.copy, { range: { turnBy: '', turnDeg: 0 } }));
  c = VC.readCopies(A.w()).find((x) => x.id === dup.copy);
  ok(c.range.turnBy === '' && VM.readPlanViews(A.w()).get(A.levels[0].id).turnBy === 'wall', 'As modeled puts the copy back and leaves its source turned');
  A.ed.modelChange(VM.saveTemplate({ name: 'Wing', cut: 1200, top: 0, bottom: 0, depth: 50, hidden: [], scale: 50, turnBy: 'angle', turnDeg: 15 }));
  A.ed.modelChange(VM.saveTemplate({ name: 'Plain', cut: 1200, top: 0, bottom: 0, depth: 50, hidden: [], scale: 50 }));
  const tpls = VM.readTemplates(A.w());
  ok(tpls.find((x) => x.name === 'Wing').turnDeg === 15 && tpls.find((x) => x.name === 'Plain').turnBy === '', 'a template carries the turn; one without it is as modeled');
  A.ed.modelChange(VM.setPlanView(L, { template: 'Wing' }));
  const e = VM.effectiveView(VM.readPlanViews(A.w()).get(A.levels[0].id), VM.readTemplates(A.w()), 3000);
  ok(e.turnBy === 'angle' && e.turnDeg === 15, 'a view that takes the template takes its turn', JSON.stringify([e.turnBy, e.turnDeg]));
  A.ed.modelChange(VM.deleteTemplate('Wing'));
  v = VM.readPlanViews(A.w()).get(A.levels[0].id);
  ok(!v.template && v.turnBy === 'angle' && v.turnDeg === 15, 'the template deleted: the view keeps the turn as its own');
  let tn = VM.readTrueNorth(A.w());
  ok(!tn.set && near(tn.north, [0, 1]), 'a new project has no true north set');
  A.ed.modelChange(VM.setTrueNorth(20));
  B = await open(A.ed.save());
  tn = VM.readTrueNorth(B.w());
  ok(tn.set && near(T.northAngle(tn.north), 20, 1e-6), 'true north 20 degrees set, saved and read back', T.northAngle(tn.north));

  console.log('== the turned plan: PDF, sheet, DXF');
  // a wall at 30 degrees, with its dimension, a room name, a grid line and a level mark
  const d = along(30, 6000), n = [-d[1] / 6000, d[0] / 6000], poly = [[n[0] * 150, n[1] * 150], [d[0] + n[0] * 150, d[1] + n[1] * 150], [d[0] - n[0] * 150, d[1] - n[1] * 150], [-n[0] * 150, -n[1] * 150]];
  const spot = PA.annoGeometry({ kind: 'spot', ref: { k: 'p', p: [3000, 4000] }, storey: 1 }, { levels: [], walls: [] }, { ratio: 50, units: 'mm', turn: -30 });
  const note = PA.annoGeometry({ kind: 'text', p: [500, 5000], text: 'ONE\nTWO', rot: 0, storey: 1 }, { levels: [], walls: [] }, { ratio: 50, units: 'mm', turn: -30 });
  const scene = {
    turn: -30, north: T.northOfAngle(20), crop: null, walls: [{ key: 1, poly, pieces: [poly] }], symbols: [{ key: 2, lines: [[0, 0, d[0], d[1]]], arcs: [{ c: [0, 0], r: 900, a0: Math.PI / 6, a1: Math.PI / 2 }] }],
    rooms: [{ at: [2000, 3000], label: ['Kitchen'] }], dims: [{ a: [0, 0], b: d, off: 600, text: '6000' }], cut: [], below: [], above: [], grids: [], labels: [{ p: [100, 100], rot: T.textRot(30, -30, true), text: 'EDGE' }],
    annos: [{ prims: spot.prims, pick: spot.pick }, { prims: note.prims, pick: note.pick }],
  };
  const turned = T.turnScene(scene);
  const w = turned.walls[0].pieces[0];
  ok(turned.turn === 0 && Math.abs(w[0][1] - 150) < 1e-6 && Math.abs(w[1][1] - 150) < 1e-6 && Math.abs(w[1][0] - w[0][0] - 6000) < 1e-6, 'the wall at 30 degrees comes out level and 6000 long', JSON.stringify(w.slice(0, 2)));
  ok(near(turned.symbols[0].arcs[0].a0, 0, 1e-12) && near(turned.dims[0].b[1], 0, 1e-6) && near(turned.labels[0].rot, 0, 1e-9), 'arcs, dimensions and labels turn with it');
  ok(scene.walls[0].pieces[0] === poly && T.turnScene({ walls: [] }).walls.length === 0, 'the scene on screen is not changed');
  const texts = turned.annos.flatMap((a) => a.prims).filter((x) => x.t === 'text');
  ok(texts.length === 3 && texts.every((x) => near(x.rot, 0, 1e-12)), 'level mark and note read level on the turned page', texts.map((x) => x.rot).join());
  const two = texts.slice(1);
  ok(near(two[0].at[0], two[1].at[0], 1e-6) && two[0].at[1] > two[1].at[1], 'the second line of the note is under the first on the page', JSON.stringify(two.map((x) => x.at)));
  const pdf = dec(PDF.planPdf(scene, { title: 'T', paper: 'a3', units: 'mm', scale: 50 }).bytes);
  const tm = [...pdf.matchAll(/Tf [\d.]+ g (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) -?[\d.]+ -?[\d.]+ Tm \(([^)]*)\)/g)];
  const dirOf = (word) => tm.filter((m) => m[5] === word).map((m) => [Number(m[1]), Number(m[2])]);
  ok(['6000', 'Kitchen', 'EDGE', 'ONE', 'N'].every((word) => dirOf(word).length === 1 && near(dirOf(word)[0], [1, 0], 1e-3)), 'PDF: dimension, room name, label, note and the N read level', tm.map((m) => m[5] + ':' + m[1] + ',' + m[2]).join(' '));
  const ys = [...pdf.matchAll(/(-?[\d.]+) (-?[\d.]+) m\n(-?[\d.]+) (-?[\d.]+) l/g)].filter((m) => Math.abs((Number(m[3]) - Number(m[1])) - 6000 / 50 * 72 / 25.4) < 0.01);
  ok(ys.some((m) => Math.abs(Number(m[4]) - Number(m[2])) < 0.001), 'PDF: a level line 120 mm long (6 m at 1:50)');
  // a crop kept round the wall's middle clips the printed page, square to it
  const cropped = { ...scene, crop: T.viewCrop([d[0] / 2 - 2000, d[1] / 2 - 1000, d[0] / 2 + 2000, d[1] / 2 + 1000], -30) };
  const cp = dec(PDF.planPdf(cropped, { paper: 'a3', units: 'mm', scale: 50 }).bytes), clip = /q (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) re W n/.exec(cp);
  ok(clip && near([Number(clip[3]), Number(clip[4])], [4000 / 50 * 72 / 25.4, 2000 / 50 * 72 / 25.4], 0.01), 'PDF: the crop is the clip rectangle, 4 m by 2 m', clip?.slice(1).join());
  const sheet = RS.composeSheet({ number: 'A1', title: 'S', views: [{ kind: 'plan', ref: 'p', x: 200, y: 150, ratio: 50 }] }, { plans: [{ ref: 'p', title: 'P', scene }] }, { paper: 'a3', units: 'mm' });
  const st = sheet.items.filter((i) => i.t === 'text' && ['6000', 'Kitchen', 'N'].includes(i.s));
  ok(st.length === 3 && st.every((i) => near(i.rot || 0, 0, 1e-9)) && sheet.items.some((i) => i.t === 'line' && i.pts.length === 2 && Math.abs(i.pts[1][0] - i.pts[0][0] - 120) < 1e-6 && Math.abs(i.pts[1][1] - i.pts[0][1]) < 1e-6), 'on a sheet: turned, the words level, the north mark there');
  const ts = RS.planSheet('Q-1', 'Takeoff', scene, { paper: 'a3', units: 'mm' });
  const q0 = ts.place.P([0, 0]), q1 = ts.place.P(d);
  ok(Math.abs(q1[1] - q0[1]) < 1e-6 && q1[0] > q0[0], 'a takeoff sheet puts what is measured where the turned wall is');
  const m = CAD.planCad(scene, { units: 'mm', ratio: 50 });
  const dxf = dec(CAD.cadFile(m, 'dxf').bytes);
  const ents = (x) => x.blocks[0].entities;
  const mt = ents(m).filter((x) => x.type === 'TEXT' && x.value === 'Kitchen'), mw = ents(m).filter((x) => x.layer === 'A-WALL' && x.vertices?.length === 4);
  ok(dxf.includes('Kitchen') && mt.length === 1 && Math.abs(mt[0].rotation || 0) < 1e-9 && mw.length === 1 && Math.abs(mw[0].vertices[0].y - mw[0].vertices[1].y) < 1e-6, 'DXF: the wall outline level, the room name unrotated', JSON.stringify(mw[0]?.vertices?.slice(0, 2)));
  const flat = ents(CAD.planCad({ ...scene, turn: 0, north: null }, { units: 'mm', ratio: 50 })).find((x) => x.layer === 'A-WALL' && x.vertices?.length === 4);
  ok(Math.abs(flat.vertices[0].y - flat.vertices[1].y) > 2000, 'and as modeled when the view is not turned');

  console.log('== MW.669 one placed view turned on its sheet, and where a view is placed');
  {
    const items = [{ t: 'clip', rect: [90, 95, 110, 105] }, { t: 'line', pts: [[90, 100], [110, 100]], w: 0.3 }, { t: 'unclip' }, { t: 'text', s: 'Kitchen', x: 110, y: 100, size: 8, align: 'left' }];
    const q = T.turnSheetItems(items, [100, 100], 90);
    ok(T.turnSheetItems(items, [100, 100], 0) === items && near(q[1].pts[0], [100, 90]) && near(q[1].pts[1], [100, 110]) && near(q[0].rect, [95, 90, 105, 110]) && !q[0].poly, 'items turn 90 about the view middle; the crop stays a rectangle');
    ok(near(q[3].rot, Math.PI / 2) && q[3].align === 'left' && near([q[3].x, q[3].y], [100, 110]), 'a text reading from the right side stays written that way');
    const h = T.turnSheetItems(items, [100, 100], 180)[3];
    ok(near(h.rot, 0) && h.align === 'right' && near(h.x, 90) && near(h.y, 100 - 0.7 * 8 * 25.4 / 72), 'turned 180 it is written upright in the same place', JSON.stringify(h));
    ok(T.turnSheetItems(items, [100, 100], 30)[0].poly?.length === 4, 'any other angle: the crop is a four-cornered outline');
    const sz = T.turnedSize(40, 20, 90);
    ok(near(sz.w, 20) && near(sz.h, 40), 'the room a turned view takes');
    const sheets = [{ id: 's1', number: 'A301', title: 'Sections', views: [{ kind: 'plan', ref: 'lv' }, { kind: 'elevation', ref: 'north' }, { kind: 'section', ref: 'sec' }] }, { id: 's2', number: 'A302', views: [{ kind: 'section', ref: 'sec' }, { kind: 'callout', ref: 'c1' }, { kind: 'elevation', ref: 'mk' }] }];
    const r = (k) => { const x = VM.sheetRefOf(sheets, k); return x ? x.n + ' / ' + x.sheet : ''; };
    ok(r('section:sec') === '3 / A301' && r('elevation:north') === '2 / A301' && r('callout:c1') === '2 / A302' && r('section:mk') === '3 / A302' && r('section:none') === '', 'where a view is placed: the first sheet, its place there');
    ok(VM.placedTurn({ kind: 'plan', turn: 450 }).turn === 90 && !('turn' in VM.placedTurn({ kind: 'plan' })) && !('turn' in VM.placedTurn({ kind: 'schedule', turn: 90 })), 'a turn is kept per placed view; none and schedules read as 0');
    const m = await fresh('Turned');
    VM.saveSheet({ id: 'sheet-1', number: 'A-101', views: [{ kind: 'plan', ref: 'x', x: 1, y: 2, ratio: 0, turn: -90 }, { kind: 'plan', ref: 'y', x: 1, y: 2, ratio: 0 }] })(m.ed);
    const back = VM.readSheets(m.w())[0];
    ok(back.views[0].turn === -90 && !('turn' in back.views[1]), 'saved in the file and read back', JSON.stringify(back.views));
    const box = (turnOf) => { const e = ents(CAD.setCad({ plans: [{ title: 'P', ref: 'x', scene: { ...scene, turn: 0, north: null } }] }, { units: 'mm', turnOf })).filter((x) => x.layer === 'A-WALL' && x.vertices).flatMap((x) => x.vertices); return [Math.max(...e.map((q) => q.x)) - Math.min(...e.map((q) => q.x)), Math.max(...e.map((q) => q.y)) - Math.min(...e.map((q) => q.y))]; };
    const as = box(null), turned = box(() => 90);
    ok(near(as[0], turned[1], 1e-6) && near(as[1], turned[0], 1e-6) && near(box(() => 0), as, 0), 'DWG / DXF of a sheet: its turned view is turned, no turn changes nothing', JSON.stringify([as, turned]));
  }
  console.log(`\nplan turn: ${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}
