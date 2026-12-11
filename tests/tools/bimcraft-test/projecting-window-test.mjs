/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --projecting` (0.14 MW.153): the geometry of a box, bay and bow window (projecting-window.js) and
 * a window that carries one in a model (pset, body, plan symbol, schedule, resize, save and reopen, other windows untouched).
 */
import path from 'node:path';

export async function projectingMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const P = await imp('projecting-window.js');
  const win = { width: 2400, height: 1200, face: 'left' }, wall = { t: 300 };
  const box = { kind: 'box', out: 450 }, bay = { kind: 'bay', out: 600, angle: 45 };

  console.log('== MW.153 (a): footprints, sides, glass');
  const fb = P.facets(box, win);
  ok(fb.length === 3 && near(fb[0].length, 450) && near(fb[1].length, 2400) && near(fb[2].length, 450), 'box 450: three sides', fb.map((f) => f.length));
  ok(near(Math.abs(P.polyArea(P.footprint(box, win))), 2400 * 450, 1), 'box footprint area 2400 x 450');
  ok(near(P.glassArea(box, win), (330 + 2280 + 330) * 1080, 1), 'box glass area = sum of (side - 2 frame) x (height - 2 frame)', P.glassArea(box, win));
  ok(fb[1].normal[1] > 0.999 && fb[0].normal[0] < -0.999 && fb[2].normal[0] > 0.999, 'normals point away from the box', fb.map((f) => f.normal));
  const f45 = P.facets(bay, win);
  ok(f45.length === 3 && near(f45[1].length, 1200) && near(f45[0].length, 600 * Math.SQRT2) && near(f45[2].length, 600 * Math.SQRT2), 'bay 45, out 600: front 1200, sides 600 x root 2', f45.map((f) => f.length));
  ok(near(P.facets({ ...bay, angle: 60 }, win)[1].length, 2400 - 1200 / Math.tan(Math.PI / 3)), 'bay 60: the front grows', P.facets({ ...bay, angle: 60 }, win)[1].length);

  console.log('== MW.153 (b): refusals');
  const r = P.refusal({ ...bay, out: 1300 }, win);
  ok(r?.why === 'front' && near(r.max, 1050) && P.cleanProject({ ...bay, out: 1300 }, win) === null, 'bay out 1300 on 2400 at 45: refused, largest 1050', r);
  ok(P.cleanProject({ ...bay, out: 1050 }, win)?.out === 1050 && near(P.facets({ ...bay, out: 1050 }, win)[1].length, 300), '1050 is allowed and leaves a front of 300');
  ok(P.cleanProject(null, win) === null && P.cleanProject({ kind: 'none' }, win) === null && P.cleanProject({ kind: 'oriel' }, win) === null, 'none / unknown: null');
  ok(P.refusal({ kind: 'box', out: 100 }, win)?.why === 'out' && P.refusal({ kind: 'box', out: 1600 }, win)?.why === 'out' && !P.refusal({ kind: 'box', out: 1500 }, win), 'out within 150..1500');
  ok(P.refusal({ ...bay, angle: 10 }, win)?.why === 'angle' && P.refusal({ ...bay, angle: 80 }, win)?.why === 'angle', 'bay angle within 15..75');
  ok(P.refusal({ kind: 'bow', panes: 2 }, win)?.why === 'panes' && P.refusal({ kind: 'bow', panes: 10 }, win)?.why === 'panes', 'bow panes 3..9');
  const bw = P.refusal({ kind: 'bow', out: 600 }, { width: 1000, height: 1200 });
  ok(bw?.why === 'bow' && near(bw.max, 500), 'bow cannot stand out more than half the width', bw);
  ok(P.refusal({ ...box, frame: 20 }, win)?.why === 'frame' && P.refusal({ ...box, frame: 160 }, win)?.why === 'frame', 'frame within 30..150');
  ok(P.refusal({ kind: 'bow', panes: 9 }, { width: 600, height: 1200 })?.why !== undefined, 'a bow whose sides have no room for glass is refused');
  const c = P.cleanProject({ kind: 'bay' }, win);
  ok(c.out === 600 && c.angle === 45 && c.seat === 40 && c.seatIn === 0 && c.head === 100 && c.over === 50 && c.frame === 60 && c.glass === 24, 'starting figures', c);
  const im = P.PROJECT_DEFAULTS(true);
  ok([im.box.out, im.bay.out, im.bow.out, im.head, im.over, im.glass].every((v) => near(v / 25.4, Math.round(v / 25.4), 1e-9)), 'imperial figures are round inches');
  const fit = P.fitProject(bay, { width: 1200, height: 1200 });
  ok(fit.cut && fit.project?.out === 450, 'a narrower window cuts the bay to the largest that fits', fit);
  ok(P.fitProject(bay, win).cut === false, 'a window it fits is not cut');
  const none = P.fitProject(bay, { width: 500, height: 1200 });
  ok(none.cut && none.project === null, 'no bay at all in 500: given up', none);

  console.log('== MW.153 (c): the bow');
  for (const panes of [5, 6, 7]) {
    const q = { kind: 'bow', out: 500, panes }, pts = P.footprint(q, win), fs = P.facets(q, win);
    const R = (1200 * 1200 + 500 * 500) / 1000, cy = 500 - R;
    ok(fs.length === panes && fs.every((f) => near(f.length, fs[0].length, 1e-6)), 'bow ' + panes + ': equal chords', fs.map((f) => f.length));
    ok(pts.every((p) => near(Math.hypot(p[0] - 1200, p[1] - cy), R, 1e-6)), 'bow ' + panes + ': every corner on the one circle (which reaches 500)');
    if (panes % 2 === 0) ok(near(pts[panes / 2][1], 500, 1e-6), 'bow ' + panes + ': the middle corner is 500 out');
    else { const a = pts[(panes - 1) / 2], b = pts[(panes + 1) / 2]; ok(near(a[1], b[1], 1e-6) && a[1] < 500 && a[1] > 460, 'bow ' + panes + ': the middle side is parallel to the wall, just inside 500', a[1]); }
  }

  console.log('== MW.153 (d): solids');
  const cases = [box, bay, { ...bay, angle: 15, out: 150 }, { ...bay, angle: 75 }, { kind: 'bow', out: 150, panes: 5 }, { kind: 'bow', out: 500, panes: 9 }, { ...bay, over: 0 }];
  for (const q of cases) {
    const so = P.projectSolids(q, win, wall), n = P.facets(q, win).length, face = wall.t / 2;
    const label = q.kind + ' ' + q.out + (q.angle ? ' @' + q.angle : '') + (q.panes ? ' x' + q.panes : '');
    ok(so.length && so.every((x) => x.z1 > x.z0 && P.polyArea(x.pts) > 0), label + ': every solid has a positive size');
    ok(so.filter((x) => x.part !== 'seat').every((x) => x.pts.every((p) => p[1] >= face - 1e-6)), label + ': all outside the outer face but the seat', so.filter((x) => x.part !== 'seat' && x.pts.some((p) => p[1] < face - 1e-6)).map((x) => x.part));
    const count = (k) => so.filter((x) => x.part === k).length;
    ok(count('post') === n + 1 && count('rail') === 2 * n && count('pane') === n && count('seat') === 1 && count('head') === 1, label + ': ' + (n + 1) + ' posts, ' + 2 * n + ' rails, ' + n + ' panes, seat, head', ['post', 'rail', 'pane', 'seat', 'head'].map(count));
  }
  const so = P.projectSolids(box, win, wall), seat = so.find((x) => x.part === 'seat'), head = so.find((x) => x.part === 'head');
  ok(seat.z1 === 0 && seat.z0 === -40 && near(Math.min(...seat.pts.map((p) => p[1])), -150) && near(Math.max(...seat.pts.map((p) => p[1])), 600), 'seat: top at the sill, from the inner face to 450 past the outer', seat);
  ok(near(Math.min(...P.projectSolids({ ...box, seatIn: 100 }, win, wall).find((x) => x.part === 'seat').pts.map((p) => p[1])), -250), 'seat 100 into the room');
  ok(head.z0 === 1200 && head.z1 === 1300 && near(Math.max(...head.pts.map((p) => p[1])), 650) && near(Math.min(...head.pts.map((p) => p[0])), -50) && near(Math.max(...head.pts.map((p) => p[0])), 2450), 'head: underside at the window head, 50 past the box', head);
  const mir = P.projectSolids(box, { ...win, face: 'right' }, wall);
  const key = (list, s) => list.map((x) => x.part + ':' + x.pts.map((p) => p[0].toFixed(3) + ',' + (s * p[1]).toFixed(3)).sort().join(';') + ':' + x.z0 + ':' + x.z1).sort().join('|');
  ok(key(so, 1) === key(mir, -1) && mir.every((x) => P.polyArea(x.pts) > 0), 'the other face gives the mirror picture');
  const pl = P.projectPlan(bay, win, wall);
  ok(pl.outline.length === 3 && pl.glass.length === 3 && pl.seat.length === 0 && P.projectPlan({ ...bay, seatIn: 80 }, win, wall).seat.length === 3, 'plan: outline, a glass line a side, the seat edge only when it comes into the room');

  const code = await modelPart({ ok, near, imp, WebIFC, IfcModel, quiet });
  console.log(`MW.153 projecting: ${good} ok, ${bad} failed`);
  return bad || code ? 1 : 0;
}

async function modelPart({ ok, near, imp, quiet, WebIFC, IfcModel }) {
  console.log('== MW.153 (e): a window in a model');
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), MO = await imp('model-openings.js'), MW = await imp('model-walls.js');
  const SCH = await imp('model-schedule.js'), SL = await imp('schedule-layouts.js'), ADV = await imp('draw-advice.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), { openingSymbol } = MO;
  const text = N.newBuilding({ name: 'Bay', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'b.ifc', now: new Date('2026-12-07T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  ed.modelChange(OPS.drawWalls({ storey: snap.levels[0].guid, segs: [{ a: [0, 0], b: [5000, 0] }, { a: [5000, 0], b: [5000, 4000] }, { a: [5000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }));
  snap = OPS.snapshotModel(ed);
  let wall = snap.walls.find((x) => Math.abs(x.a[1]) < 1 && Math.abs(x.b[1]) < 1);
  const other = snap.walls.find((x) => x.a[1] === 4000 && x.b[1] === 4000);
  ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'win-fixed', offset: 1300, width: 2400, height: 1200, sill: 900, face: 'right' }));
  ed.modelChange(OPS.placeOpening({ wall: other.guid, typeKey: 'win-fixed', offset: 1900, width: 1200, height: 1200, sill: 900, face: 'right' }));
  const mw = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const wins = () => MO.readOpenings(mw()).filter((o) => o.kind === 'window').sort((a, b) => b.width - a.width);
  const bodyN = (g) => { const w = mw(); return w.bodyItemsOf(w.byGuid(g)).length; };
  const sched = () => SCH.schedules(OPS.snapshotModel(ed), new Map(), { fmtLen: (v) => String(Math.round(v)), fmtArea: String, t: (k) => k }).windows;
  const w0 = wins(), g = w0[0].guid;
  ok(w0.length === 2 && w0.every((o) => o.project === null), 'two windows, neither projecting');
  const body0 = bodyN(g), head0 = sched().head.length, flat = openingSymbol(w0[0], wall);
  ok(!/CadCraft_ProjectingWindow/.test(new TextDecoder().decode(ed.save())), 'no set in the file until one is asked for');
  ed.modelChange(OPS.changeOpening(g, { project: { kind: 'box', out: 450 } }));
  let a = wins()[0];
  ok(a.project?.kind === 'box' && a.project.out === 450 && a.project.seat === 40 && a.project.frame === 60, 'box 450 read back', a.project);
  ok(bodyN(g) === 4 + 6 + 3 + 2, 'body: 4 posts, 6 rails, 3 panes, seat and head, and no flat parts', bodyN(g));
  ok(wins()[1].project === null, 'the other window is untouched');
  const sym = openingSymbol(a, wall);
  ok(sym.lines.length === 2 + 3 && sym.thin.length === 3, 'plan: two jambs, three outline lines, three glass lines', [sym.lines.length, sym.thin.length]);
  ok(sym.lines.slice(2).flat().filter((_, i) => i % 2 === 1).every((y) => y <= -99.9 && y >= -550.1), 'the outline is outside the wall (right, -y)');
  let sc = sched();
  ok(sc.head.length === head0 + 2 && sc.rows.some((r) => r.includes('proj.kind.box') && r.includes('450')) && sc.rows.some((r) => r[r.length - 1] === '' && r[r.length - 2] === ''), 'schedule: two columns, Box and 450 for it, empty for the flat one', sc.rows);
  const d = SL.describeSchedule('windows', sc);
  ok(d.cols[d.cols.length - 2].id === 'projecting' && d.cols[d.cols.length - 1].id === 'out' && d.vals.some((v) => v[v.length - 1] === 450), 'schedule columns have their ids and the figure', d.cols.map((c) => c.id));
  ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bay', out: 600, angle: 45 } }));
  a = wins()[0];
  ok(a.project.kind === 'bay' && a.project.angle === 45 && bodyN(g) === 15, 'bay read back with its angle', a.project);
  let refused = null;
  try { ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bay', out: 1300, angle: 45 } })); } catch (e) { refused = e.key; }
  ok(refused === 'model.err.proj' && wins()[0].project.out === 600, 'out 1300 refused, nothing changed', refused);
  ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bow', out: 500, panes: 7 } }));
  a = wins()[0];
  ok(a.project.kind === 'bow' && a.project.panes === 7 && a.project.angle === undefined && bodyN(g) === 8 + 14 + 7 + 2, 'bow with 7 panes, no stale angle', [a.project, bodyN(g)]);
  ed.undo();
  ok(wins()[0].project.kind === 'bay', 'one undo: back to the bay');
  const at0 = openingSymbol(wins()[0], wall).lines[2];
  ed.modelChange(OPS.changeOpening(g, { offset: 1000 }));
  ok(near(openingSymbol(wins()[0], wall).lines[2][0], at0[0] - 300, 0.5) && bodyN(g) === 15, 'moved 300: the bay follows');
  ADV.clearAdvice();
  ed.modelChange(OPS.changeOpening(g, { width: 1200 }));
  a = wins()[0];
  ok(near(a.width, 1200) && a.project.out === 450 && ADV.advice().some((x) => x.code === 'advice.opening.projcut' && x.vars.v === 450), 'narrowed to 1200: the bay is cut to 450 and it is said', [a.project, ADV.advice()]);
  ed.undo();
  ok(near(wins()[0].width, 2400) && wins()[0].project.out === 600, 'one undo: width and distance are back');
  ed.modelChange(OPS.changeOpening(g, { shade: { kind: 'canopy', projection: 700 } }));
  ok(wins()[0].shade?.kind === 'canopy' && wins()[0].project?.kind === 'bay' && bodyN(g) === 16, 'a canopy beside the bay: both are there', bodyN(g));
  ed.modelChange(OPS.changeOpening(g, { shade: null }));
  ed.modelChange(OPS.changeOpening(g, { face: 'left' }));
  ok(openingSymbol(wins()[0], wall).lines.slice(2).flat().filter((_, i) => i % 2 === 1).every((y) => y >= 99.9), 'flipped face: it stands out the other way');
  ed.undo();
  ed.modelChange(OPS.changeWall(wall.guid, { typeKey: MW.typeAt('int-2x4', 300) }));
  ok(wins()[0].project?.kind === 'bay' && bodyN(g) === 15, 'the wall changed: the window is made again, still a bay');
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(ed.save());
  const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(ed2.W, ed2.api, ed2.mid);
  const back = MO.readOpenings(w2).filter((o) => o.kind === 'window').sort((p, q) => q.width - p.width);
  ok(back[0].project?.kind === 'bay' && near(back[0].project.out, 600) && back[0].project.angle === 45 && back[1].project === null && w2.bodyItemsOf(back[0].id).length === 15, 'save and reopen: kind and sizes back, drawn', back.map((o) => o.project));
  ed.modelChange(OPS.changeOpening(g, { project: null }));
  ok(wins()[0].project === null && bodyN(g) === body0 && openingSymbol(wins()[0], wall).thin.length === flat.thin.length && sched().head.length === head0 && !/CadCraft_ProjectingWindow/.test(new TextDecoder().decode(ed.save())), 'None: flat again, set gone, schedule as before');
  ed.undo();
  ed.modelChange(OPS.removeOpenings([g]));
  ok(wins().length === 1, 'deleted: the window and its bay go');
  ed.undo();
  ok(wins().length === 2 && wins()[0].project?.kind === 'bay', 'one undo: back');
  return 0;
}
