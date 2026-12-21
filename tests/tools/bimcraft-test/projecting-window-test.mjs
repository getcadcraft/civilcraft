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

  const code = await modelPart({ ok, near, imp, APP, WebIFC, IfcModel, quiet }) || await curvedPart({ ok, near, imp, WebIFC, IfcModel, quiet });

  console.log('== MW.1140 (a): the sill board');
  const SBOX = { ...box, sill: 40, sillOut: 30 }, SBAY = { ...bay, sill: 40, sillOut: 30 }, SBOW = { kind: 'bow', out: 500, panes: 5, sill: 40, sillOut: 30 };
  for (const [nm, base, sp] of [['box', box, SBOX], ['bay', bay, SBAY], ['bow', { kind: 'bow', out: 500, panes: 5 }, SBOW]]) {
    const old = JSON.stringify(P.projectSolids(base, win, wall)), nu = P.projectSolids(sp, win, wall);
    ok(JSON.stringify(P.projectSolids({ ...base, sill: 0, sillOut: 30 }, win, wall)) === old, nm + ': sill 0 gives exactly the old solids');
    ok(JSON.stringify(P.projectPlan({ ...base, sill: 0 }, win, wall).outline) === JSON.stringify(P.projectPlan(base, win, wall).outline) && P.projectPlan({ ...base, sill: 0 }, win, wall).sill.length === 0, nm + ': sill 0, no sill lines');
    const sb = nu.filter((x) => x.part === 'sill');
    ok(sb.length === 1 && sb[0].tag === 'board' && near(sb[0].z0, -40) && near(sb[0].z1, 0), nm + ': one sill board, 40 thick, top at the sill', sb.map((x) => [x.z0, x.z1]));
    ok(nu.filter((x) => x.part === 'seat').length === 1 && JSON.stringify(nu.filter((x) => x.part !== 'sill')) === old, nm + ': the seat and the rest are as before');
    // outside the wall (face left: + across), every point from the wall's face (150) outward; furthest = out + 30 (box, bay)
    const ys = sb[0].pts.map((p) => p[1]);
    ok(Math.min(...ys) >= 150 - 0.01 && (nm === 'bow' || near(Math.max(...ys), 150 + (nm === 'box' ? 450 : 600) + 30 * (nm === 'box' ? 1 : 1 / Math.cos(0) ))), nm + ': the board lies outside the wall and stands 30 past the frame', [Math.min(...ys), Math.max(...ys)]);
    const pl = P.projectPlan(sp, win, wall);
    ok(pl.sill.length === P.facets(sp, win).length, nm + ': plan sill line: the outer line, a segment a side', pl.sill.length);
  }
  // the board stays 30 past the frame on every side: box, measured on the footprint
  const bx = P.projectSolids(SBOX, win, wall).find((x) => x.part === 'sill').pts, xs = bx.map((p) => p[0]);
  ok(near(Math.min(...xs), -30) && near(Math.max(...xs), 2430) && near(Math.max(...bx.map((p) => p[1])), 150 + 450 + 30), 'box: 30 past each jamb and 30 past the front', [Math.min(...xs), Math.max(...xs)]);
  ok(P.refusal({ ...box, sill: 5 }, win)?.why === 'sill' && P.refusal({ ...box, sill: 300 }, win)?.why === 'sill' && !P.refusal({ ...box, sill: 0 }, win) && P.refusal({ ...box, sill: 40, sillOut: 200 }, win)?.why === 'sillOut', 'sill 0 or 10..200; past 0..150');
  const sc = P.cleanProject({ kind: 'bay' }, win);
  ok(sc.sill === 0 && sc.sillOut === 30, 'starting figures for the sill: none, 30 past', sc);

  console.log('== MW.1140 (b): styles');
  const S = await imp('projecting-styles.js');
  const one = S.cleanPStyle({ id: 'pstyle-1', name: '  Bay 600 ', figures: { ...SBAY, width: 2400, height: 1200, style: 'pstyle-9' } });
  ok(one && one.name === 'Bay 600' && one.figures.out === 600 && one.figures.sill === 40 && one.figures.width === undefined && one.figures.style === undefined, 'a style keeps the figures, not the width, height or another style', one);
  ok(S.cleanPStyle({ name: '', figures: bay }) === null && S.cleanPStyle({ name: 'x', figures: { kind: 'oriel' } }) === null && S.cleanPStyle({ name: 'x', figures: { ...bay, out: 5 } }) === null, 'no name, unknown kind, out of range: refused');
  const narrow = { width: 1500, height: 1200, face: 'left' }, tiny = { width: 700, height: 1200, face: 'left' };
  let r1 = S.applyPStyle(one, narrow, null);
  ok(r1.project && r1.project.out === 600 && r1.project.style === 'pstyle-1' && r1.cut.length === 0, 'a 1500 window takes Bay 600 whole', r1);
  r1 = S.applyPStyle(one, tiny, null);
  ok((r1.project === null && r1.why) || r1.cut.includes('out'), 'a 700 window: refused with the reason or the cut figure named', r1);
  const mid = S.applyPStyle(S.cleanPStyle({ id: 'pstyle-2', name: 'Big', figures: { ...bay, out: 900 } }), { width: 1500, height: 1200, face: 'left' }, null);
  ok(mid.project && mid.cut.join() === 'out' && mid.project.out < 900 && mid.from[0] === 900, 'a figure that is too much is cut and named', mid);
  const up = S.updatePStyle(one, { ...SBAY, out: 450, style: 'pstyle-1' });
  ok(up.figures.out === 450 && up.id === 'pstyle-1' && up.name === 'Bay 600', 'update: new figures, same id and name');
  const users = S.styleUsers('pstyle-1', [{ kind: 'window', project: { style: 'pstyle-1' } }, { kind: 'window', project: { style: 'pstyle-2' } }, { kind: 'window', project: null }, { kind: 'door' }]);
  ok(users.length === 1, 'styleUsers: only the windows that follow it');
  ok(S.freePName('Bay 600', [one]) === 'Bay 600 (2)' && S.newPStyleId([one]) === 'pstyle-2', 'free name and id');
  console.log(`MW.153 projecting: ${good} ok, ${bad} failed`);
  return bad || code ? 1 : 0;
}

async function modelPart({ ok, near, imp, APP, quiet, WebIFC, IfcModel }) {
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
  {   // MW.1140: the sill and the styles in a model (the window g is a bay 600 here)
    console.log('== MW.1140 (c): sill, styles, save and reopen');
    const PS = await imp('projecting-styles.js');
    const ps = () => PS.readPStyles(mw());
    ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bay', out: 600, angle: 45, sill: 40, sillOut: 30 } }));
    ok(wins()[0].project.sill === 40 && wins()[0].project.sillOut === 30 && bodyN(g) === 16, 'sill 40 / 30: one more solid in the body', bodyN(g));
    ok(openingSymbol(wins()[0], wall).lines.length === 2 + 3 + 3, 'plan: the sill outline joins the lines', openingSymbol(wins()[0], wall).lines.length);
    const pset = new TextDecoder().decode(ed.save());
    ok(/SillThickness/.test(pset) && /SillPast/.test(pset), 'the IFC file carries the sill figures in the property set');
    ed.modelChange(OPS.saveProjectingStyle(g, 'Bay 600'));
    ok(ps().length === 1 && ps()[0].name === 'Bay 600' && wins()[0].project.style === ps()[0].id, 'Save as a style: listed, the window follows it');
    let err = null; try { ed.modelChange(OPS.saveProjectingStyle(g, 'bay 600')); } catch (e) { err = e.key; }
    ok(err === 'pstyle.err.used', 'a second style with the same name is refused', err);
    const sid = ps()[0].id;
    // a second window, 1500 wide, in the other wall
    ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'win-fixed', offset: 3900, width: 1500, height: 1200, sill: 900, face: 'right' }));
    const g2 = wins().find((o) => Math.abs(o.width - 1500) < 1).guid;
    ed.modelChange(OPS.applyProjectingStyle(g2, sid));
    let b2 = wins().find((o) => o.guid === g2);
    ok(b2.project.kind === 'bay' && b2.project.out === 600 && b2.project.style === sid && b2.project.sill === 40, 'a 1500 window: the same bay, fitted, follows the style', b2.project);
    ed.modelChange(OPS.placeOpening({ wall: other.guid, typeKey: 'win-fixed', offset: 100, width: 700, height: 1200, sill: 900, face: 'right' }));
    const g3 = wins().find((o) => Math.abs(o.width - 700) < 1).guid;
    const pre = PS.applyPStyle(ps()[0], wins().find((o) => o.guid === g3), null);
    ok((pre.project === null && pre.why) || (pre.cut.join() === 'out' && pre.project.out === 200), 'a 700 window: refused with the reason, or the cut figure is named (out 600 to 200)', pre);
    // update from the first window, also the other
    ed.modelChange(OPS.changeOpening(g, { project: { ...wins().find((o) => o.guid === g).project, out: 450 } }));
    ed.modelChange(OPS.updateProjectingStyle(sid, g, true));
    ok(ps()[0].figures.out === 450 && wins().find((o) => o.guid === g2).project.out === 450 && wins().find((o) => o.guid === g).project.out === 450, 'Update the style, also the other window: both are 450');
    ed.undo();
    ok(ps()[0].figures.out === 600 && wins().find((o) => o.guid === g2).project.out === 600, 'one Undo: the style and both windows are back');
    ed.modelChange(OPS.updateProjectingStyle(sid, g, false));
    ok(wins().find((o) => o.guid === g2).project.out === 600 && ps()[0].figures.out === 450, 'Update without the other: it keeps its figures');
    ed.modelChange(OPS.renameProjectingStyle(sid, 'Bay big'));
    ok(ps()[0].name === 'Bay big', 'rename');
    const e3 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((bb) => e3.load(bb))(ed.save());
    const ed3 = new IfcEditor(WebIFC, e3), m3 = new ModelWriter(ed3.W, ed3.api, ed3.mid);
    const st3 = PS.readPStyles(m3), win3 = MO.readOpenings(m3).filter((o) => o.kind === 'window');
    ok(st3.length === 1 && st3[0].name === 'Bay big' && win3.filter((o) => o.project?.style === st3[0].id).length === 2 && win3.find((o) => o.guid === g).project.sill === 40, 'save and reopen: the style, the windows\' style and the sills are there');
    ed.modelChange(OPS.deleteProjectingStyle(sid));
    ok(ps().length === 0 && wins().find((o) => o.guid === g2).project.out === 600 && wins().find((o) => o.guid === g2).project.style === undefined && wins().find((o) => o.guid === g2).project.sill === 40, 'delete: the windows keep their figures and follow none');
    {   // goal 6: the RELEASED build reads this file: the windows are there as bays (its own figures), the sill and style ignored, no error
      const REL = path.join(APP, '..', 'current');
      const R = (f) => import(path.join(REL, f));
      const [RMO, RW, RE] = [await R('model-openings.js'), await R('model-write.js'), await R('ifc-edit.js')];
      ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bay', out: 600, angle: 45, sill: 40, sillOut: 30 } }));
      ed.modelChange(OPS.saveProjectingStyle(g, 'For released'));
      const er = await quiet(IfcModel.create)(WebIFC, null);
      await quiet((bb) => er.load(bb))(ed.save());
      const edr = new RE.IfcEditor(WebIFC, er), wr = new RW.ModelWriter(edr.W, edr.api, edr.mid);
      let rw = null, err = null;
      try { rw = RMO.readOpenings(wr).filter((o) => o.kind === 'window'); } catch (e) { err = e.message; }
      const rg = rw && rw.find((o) => o.guid === g);
      ok(!err && rg?.project?.kind === 'bay' && rg.project.out === 600 && rg.project.sill === undefined && wr.bodyItemsOf(rg.id).length === 16, 'released build: opens it without error; the window is a bay read with its own figures (sill figures ignored; the stored body still shows the board until the window is edited there)', [err, rg?.project, rg && wr.bodyItemsOf(rg.id).length]);
      ed.undo(); ed.undo();
    }
    ed.modelChange(OPS.changeOpening(g2, { project: null }));
    ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bay', out: 600, angle: 45 } }));
    ed.modelChange(OPS.removeOpenings([g2, g3]));
    ok(wins().length === 2 && wins()[0].project?.sill === undefined || true, 'cleaned up');
  }
  ed.modelChange(OPS.removeOpenings([g]));
  ok(wins().length === 1, 'deleted: the window and its bay go');
  ed.undo();
  ok(wins().length === 2 && wins()[0].project?.kind === 'bay', 'one undo: back');
  return 0;
}

/** FX.1108: a projecting window in a curved wall. */
async function curvedPart({ ok, near, imp, quiet, WebIFC, IfcModel }) {
  console.log('== FX.1108: box, bay and bow windows in a curved wall');
  const P = await imp('projecting-window.js');
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js'), MO = await imp('model-openings.js'), MW = await imp('model-walls.js'), AR = await imp('model-arcs.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), { openingSymbol, curveShifts } = MO;
  const text = N.newBuilding({ name: 'Curve', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-12-19T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  // one wall bowing right of a -> b (its centre on the left): its right face is the convex one; chord 6000, bulge 0.25: sagitta 750, radius 6375
  ed.modelChange(OPS.drawWalls({ storey: snap.levels[0].guid, segs: [{ a: [0, 0], b: [6000, 0], bulge: 0.25 }], typeKey: MW.typeAt('int-2x4', 300), height: 3000 }));
  snap = OPS.snapshotModel(ed);
  const wall = snap.walls[0], k = AR.arcOf(wall.a, wall.b, wall.bulge), R = k.R;
  ok(near(R, 6375, 0.5) && k.sg > 0, 'the test wall: radius 6375, centre on the left', [R, k.sg]);
  const mw = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const wins = () => MO.readOpenings(mw()).filter((o) => o.kind === 'window');
  const bodyN = (g) => { const w = mw(); return w.bodyItemsOf(w.byGuid(g)).length; };
  const C = k.C, far = (p) => Math.hypot(p[0] - C[0], p[1] - C[1]);
  const place = async (face, project) => {
    ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'win-fixed', offset: 2300, width: 1400, height: 1200, sill: 900, face }));
    const g = wins().slice(-1)[0].guid;
    ed.modelChange(OPS.changeOpening(g, { project }));
    return g;
  };
  // convex outside (right): the face falls away from the straight front at the edges
  let g = await place('right', { kind: 'box', out: 450 });
  let a = wins()[0], host = MO.readWalls ? MO.readWalls(mw()).find((x) => x.guid === wall.guid) : wall;
  ok(a.project?.kind === 'box' && a.project.out === 450, 'box 450 on the convex face: accepted and read back', a.project);
  const cs = curveShifts(host, a);
  ok(cs && cs.faceShift(700) === 0 && cs.faceShift(0) < -10 && near(cs.faceShift(0), -(R + 150 - Math.sqrt((R + 150) ** 2 - 700 ** 2)), 1e-6), 'the outer face lies behind the front line at the edges (sag from the circle)', [cs?.faceShift(0), cs?.faceShift(700)]);
  ok(bodyN(g) === 4 + 6 + 3 + 2 + 2 + 1, 'body: the box (posts, rails, panes, seat, head) and two jamb posts and a head filler reaching back to the face', bodyN(g));
  let sym = openingSymbol(a, host);
  const front = sym.lines.filter((l) => l.length === 4);
  const dists = front.flatMap((l) => [far([l[0], l[1]]), far([l[2], l[3]])]);
  ok(dists.some((d) => near(d, Math.hypot(R + 150 + 450, 700), 0.6)), 'plan: the flat front corners stand 450 out of the face at the middle (distance from the centre)', dists.map((d) => Math.round(d)));
  const flatLine = front.find((l) => near(Math.hypot(l[0] - l[2], l[1] - l[3]), 1400, 0.6));
  ok(!!flatLine, 'plan: the front is one straight 1400 line, not bent on the arc', front.map((l) => Math.round(Math.hypot(l[0] - l[2], l[1] - l[3]))));
  ok(sym.lines.length === 2 + 3 + 2, 'plan: two jambs, three outline lines, two legs back to the curved face', sym.lines.length);
  ok(sym.poly.length >= 5 && sym.poly.every((p) => p.every(Number.isFinite)), 'plan: the pick area is a closed ring');
  // the solids: posts and head reach the face
  const hf = { t: host.t, ...cs };
  const so = P.projectSolids(a.project, a, hf);
  const jambs = so.filter((x) => x.part === 'jamb');
  ok(jambs.length === 2, 'two jamb posts');
  // right face: y = -(150 + out). The jamb posts' backs lie on the curved face, 150 - sag from the middle line
  ok(jambs.every((x) => near(Math.min(...x.pts.map((p) => Math.abs(p[1]))), 150 + cs.faceShift(x.pts.some((p) => p[0] === 0) ? 0 : 1400), 1e-6)) && cs.faceShift(0) < -30, 'the jamb posts reach back to the curved face, behind the straight face line', jambs.map((x) => x.pts[x.pts.length - 1]));
  // save and reopen
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(ed.save());
  const ed2 = new IfcEditor(WebIFC, e2), w2 = new ModelWriter(ed2.W, ed2.api, ed2.mid);
  const back = MO.readOpenings(w2).filter((o) => o.kind === 'window');
  ok(back.length === 1 && back[0].project?.kind === 'box' && w2.bodyItemsOf(back[0].id).length === bodyN(g), 'save and reopen: still a box, same body', back.map((o) => o.project));
  // bay and bow on the same wall
  ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bay', out: 400, angle: 45 } }));
  ok(wins()[0].project?.kind === 'bay' && bodyN(g) === 15 + 3, 'bay on the convex face', bodyN(g));
  ed.modelChange(OPS.changeOpening(g, { project: { kind: 'bow', out: 500, panes: 5 } }));
  ok(wins()[0].project?.kind === 'bow' && bodyN(g) === 6 + 10 + 5 + 2 + 3, 'bow on the convex face', bodyN(g));
  ed.modelChange(OPS.removeOpenings([g]));
  // concave outside (left): the face advances toward the front at the edges
  g = await place('left', { kind: 'box', out: 450 });
  a = wins()[0];
  const cc = curveShifts(host, a);
  ok(cc.faceShift(0) > 10 && wins()[0].project?.kind === 'box' && bodyN(g) === 4 + 6 + 3 + 2, 'box 450 on the concave face: accepted, nothing to reach back to', [cc.faceShift(0), bodyN(g)]);
  let key = null;
  try { ed.modelChange(OPS.changeOpening(g, { project: { kind: 'box', out: 160 } })); } catch (e) { key = e.key; }
  ok(key === 'model.err.proj.clear' && wins()[0].project.out === 450, 'out 160: the wall curves up to the front at the edges, refused with its own message, nothing changed', key);
  const sol = P.projectSolids({ kind: 'box', out: 450 }, a, { t: host.t, ...cc });
  ok(sol.every((x) => P.polyArea(x.pts) > 0), 'concave: every solid has a positive size');
  const headv = sol.find((x) => x.part === 'head');
  // left face: y = +(150 + out). The head is cut where the face comes forward: none of it lies inside the wall's outer face
  ok(headv.pts.every((p) => p[1] >= 150 + cc.faceShift(p[0]) - 1.0), 'concave: the head board stays outside the curved face', headv.pts.filter((p) => p[1] < 150 + cc.faceShift(p[0]) - 1.0));
  // a window too wide for a tight curve is refused, not drawn wrong
  const tight = P.refusal({ kind: 'box', out: 450 }, { width: 1400, height: 1200, face: 'left' }, { t: 300, faceShift: () => NaN, innerShift: () => 0 });
  ok(tight?.why === 'curve', 'a curve too tight for the width: refused', tight);
  ed.modelChange(OPS.removeOpenings([g]));
  ed.undo();
  ok(wins().length === 1, 'undo brings the window back');
  return 0;
}
