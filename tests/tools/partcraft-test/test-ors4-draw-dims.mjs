#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-draw-dims.mjs — 0.12 ORS4.11 and ORS4.15 (lane draw-dims): dimensions on a PartCraft drawing and drawings that
 * follow the part. Every figure is checked against a value worked out by hand, on the shipped mesh kernel; when the
 * test-only OpenCascade is here, the same anchors are also found on the exact kernel's named faces.
 *   node tools/partcraft-test/test-ors4-draw-dims.mjs [--verbose] [--no-exact]   (or runDrawDimTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runDrawDimTests({ ok, section, M = null, oc = null }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
  const DM = await import(DEV + 'drawing-model.js'), A = await import(DEV + 'drawing-anchors.js'), DD = await import(DEV + 'drawing-dims.js'), AU = await import(DEV + 'drawing-dim-auto.js'), F = await import(DEV + 'drawing-follow.js'), G = await import(DEV + 'gdt.js'), RA = await import(DEV + 'drawing-reattach.js');
  const { solveSketch } = await import(DEV + 'solver.js');
  const I18N = await import(DEV + 'i18n.js');
  try { I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;
  const TMP = path.join(REPO, 'tmp/ors4-draw-dims/node'); fs.mkdirSync(TMP, { recursive: true });
  const date = new Date('2026-11-26T00:00:00Z');

  // ------------------------------------------------ a 100 × 50 × 20 plate: two counterbored Ø6 holes, a fillet on one upright edge, a 2 mm chamfer
  const plate = () => {
    const part = P.newPart('Plate'), sk = S.newSketch();
    const rect = S.addRect(sk, [0, 0], [100, 50]);
    const [bottom, right] = rect.lines;
    const o = sk.entities.find((e) => e.id === sk.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(sk, 'coincident', [o.id, 'O']);
    const kW = S.addConstraint(sk, 'distance', [bottom]), kH = S.addConstraint(sk, 'distance', [right]);
    solveSketch(sk);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const a = S.newSketch(); const h1 = S.addPoint(a, 30, 20), h2 = S.addPoint(a, 70, 20);
    const hid = (x) => (typeof x === 'object' ? x.id : x);
    const kX = S.addConstraint(a, 'hdistance', ['O', hid(h1)]), kY = S.addConstraint(a, 'vdistance', ['O', hid(h1)]), kP = S.addConstraint(a, 'hdistance', [hid(h1), hid(h2)]);
    solveSketch(a);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
    const hole = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true, kind: 'cbore', cboreD: 12, cboreDepth: 4 });
    let g = K.regenerate(part, M);
    const upright = g.edges.filter((e) => e.type === 'line' && e.faces.every((n) => n.includes('.side:')));
    const corner = upright.find((e) => near(e.at[0], 0) && near(e.at[2], -50));
    const fil = P.addFeature(part, 'fillet', { edges: [{ faces: [...corner.faces], at: [...corner.at] }], r: 3 });
    g = K.regenerate(part, M);
    const rim = g.edges.find((e) => e.type === 'line' && e.faces.includes(e1.id + '.end') && near(e.at[0], 100) );
    const cham = P.addFeature(part, 'chamfer', { edges: [{ faces: [...rim.faces], at: [...rim.at] }], d: 2 });
    return { part, ids: { s1: s1.id, s2: s2.id, e1: e1.id, hole: hole.id, fil: fil.id, cham: cham.id, kW: kW.id, kH: kH.id, kX: kX.id, kY: kY.id, kP: kP.id } };
  };
  /** Everything the page holds when a drawing is open. */
  const build = (part, drawing, kernel = 'mesh') => {
    const regen = kernel === 'mesh' ? K.regenerate(part, M) : null;
    let data, model;
    if (kernel === 'mesh') {
      data = D.meshViews(regen.mesh, { M, section: drawing.section, drawing });
      model = DD.dimModel(part, regen, D.partHoles(part, regen));
    }
    const sheets = D.composeSheets(data, { name: 'Test', date, drawing, annotate: G.annotationGeometry, model });
    return { regen, data, model, sheets, sheet: sheets[0], maps: Object.assign({}, ...sheets.map((s) => s.maps)) };
  };
  const fresh = () => ({ section: null, detail: null, notes: [], sheet: 'a2', scale: 1 });
  const clone = (x) => JSON.parse(JSON.stringify(x));

  const { part, ids } = plate();
  const drawing = fresh();
  let b = build(part, drawing);
  ok([...b.regen.results.values()].every((r) => r.status === 'ok'), 'the test plate builds on the mesh kernel ' + [...b.regen.results.values()].map((r) => r.message || '').join(''));

  section('ORS4.11 drawings: what a dimension takes hold of');
  const cand = (view, maps = b.maps) => A.viewCandidates(b.model.ix, maps[view].basis);
  const pick = (view, uv, want, bb = b) => A.pickAnchor(A.viewCandidates(bb.model.ix, bb.maps[view].basis), uv, 0.4, want);
  // top view: u = model x, v = −model z = the sketch's y. Corner (0, 0) of the sketch is kept sharp.
  const c00 = pick('top', [0, 0], ['point']), c10 = pick('top', [100, 0], ['point']), c01 = pick('top', [0, 50], ['point', 'circle']);
  ok(c00?.anchor.k === 'v' && c00.anchor.faces.length === 3, 'a corner of the top view is a corner of the part, named by the three faces that meet there (' + c00?.anchor.faces.join(' ') + ')');
  const rimH = pick('top', [36, 20], ['point', 'circle']);
  ok(rimH?.type === 'circle' && near(rimH.anchor.r, 6), 'a click on the rim of a counterbore takes the Ø12 circle, the one nearest the viewer');
  const rimW = pick('top', [33, 20], ['point', 'circle']);
  ok(rimW?.type === 'circle' && near(rimW.anchor.r, 3), 'a click on the inner circle takes the Ø6 one');
  const centre = pick('top', [30, 20], ['point']);
  ok(centre?.anchor.k === 'c' && near(centre.anchor.o[0], 30), 'a click in the middle of a hole takes its center');
  ok(pick('top', [50, 25], ['point', 'circle', 'line']) === null, 'a click on nothing takes nothing');

  section('ORS4.11 drawings: linear, aligned, angular, radius, diameter');
  const mk = (def, to = drawing) => DD.addDim(to, def);
  const st = (hit) => A.stored(hit.anchor);
  const dW = mk({ view: 'top', type: 'h', refs: [st(c00), st(c10)], off: [0, -14] });
  const c2 = pick('top', [30, 20], ['point']), c3 = pick('top', [70, 20], ['point']);
  const dP = mk({ view: 'top', type: 'h', refs: [st(c2), st(c3)], off: [0, 32] });
  const dV = mk({ view: 'top', type: 'v', refs: [st(c00), st(c2)], off: [-30, 0] });
  const dAl = mk({ view: 'top', type: 'aligned', refs: [st(c00), st(c3)], off: [0, 8] });
  const dRad = mk({ view: 'top', type: 'radius', refs: [st(rimW)], off: [14, 12] });
  const dDia = mk({ view: 'top', type: 'diameter', refs: [st(rimH)], off: [-16, 14] });
  const left = pick('top', [0, 25], ['line']), bot = pick('top', [50, 0], ['line']);
  ok(left?.type === 'line' && bot?.type === 'line', 'straight edges can be taken');
  const dAng = mk({ view: 'top', type: 'angle', refs: [st(left), st(bot)], off: [12, 12] });
  const dEdge = mk({ view: 'top', type: 'aligned', refs: [st(bot)], off: [0, -22] });
  const dPL = mk({ view: 'top', type: 'aligned', refs: [st(c3), st(left)], off: [0, 14] });
  const topLine = pick('top', [50, 50], ['line']);
  const dLL = mk({ view: 'top', type: 'aligned', refs: [st(bot), st(topLine)], off: [40, 0] });
  b = build(part, drawing);
  const item = (id, sheet = b.sheet) => sheet.dims.find((q) => q.id === id);
  const val = (id, v, words, label) => ok(item(id) && !item(id).lost && near(item(id).value, v, 1e-3) && (words === null || item(id).text === words), `${label}: ${item(id)?.text} (${item(id)?.value?.toFixed(4)}, expected ${v})`);
  val(dW, 100, '100', 'width between two corners');
  val(dP, 40, '40', 'hole pitch, center to center');
  val(dV, 20, '20', 'a vertical position from the corner to a hole center');
  val(dAl, Math.hypot(70, 20), '72.8', 'aligned: corner to the far hole');
  val(dRad, 3, 'R3', 'radius');
  val(dDia, 12, 'Ø12', 'diameter');
  val(dAng, 90, '90°', 'the angle between two edges');
  val(dEdge, 98, '98', 'one straight edge: the top face\'s, 2 mm short of the corner because of the chamfer');
  val(dPL, 70, '70', 'a point to an edge, square to it');
  val(dLL, 50, '50', 'two parallel edges');
  ok(b.sheet.texts.filter((t) => t.text === 'R3').length === 1 && b.sheet.fills.length > 10, 'the figures and arrowheads are on the sheet');
  // an angle is read on the side the figure is put
  const ang2 = clone(drawing); ang2.dims = [clone(DD.dimById(drawing, dAng))];
  { const m = ang2.dims[0]; m.off = [-12, 12]; const q = build(part, ang2).sheet.dims[0]; ok(near(q.value, 90), 'the other side of the corner reads its own angle'); }
  // MW.1011: Flip to the other angle, and an angle to a line drawn in the view
  { const lines = [[[0, 0], [10, 0]], [[0, 0], [5, 5 * Math.sqrt(3)]]], at = (o) => DD.angleOf(lines, o).value;
    const place = [20 * Math.cos(Math.PI / 6), 20 * Math.sin(Math.PI / 6)];
    const once = DD.flipAngle({ off: place }, { lines }), twice = DD.flipAngle({ off: once }, { lines });
    ok(near(at(place), 60) && near(at(once), 120) && near(at(twice), 60), 'flip: 60° reads 120°, and 60° again');
    ok(near(Math.hypot(...once), 20, 1e-3) && near(Math.atan2(once[1], once[0]) * 180 / Math.PI, -60, 1e-2) && near(twice[0], place[0], 1e-3) && near(twice[1], place[1], 1e-3), 'on the next sector\'s bisector, at the same distance, and back');
    const sq = [[[0, 0], [10, 0]], [[0, 0], [0, 10]]], f90 = DD.flipAngle({ off: [5, 5] }, { lines: sq });
    ok(near(DD.angleOf(sq, f90).value, 90) && near(f90[0], 5, 1e-3) && near(f90[1], -5, 1e-3), 'a right angle stays 90° and still moves');
    const sharp = [[[0, 0], [80, 0]], [[0, 0], [40, 40 * Math.sqrt(3)]]], g = { shape: 'angle', lines: sharp }, plain = { toSheet: (x, y) => [x, y], s: 1 };
    const dm = { type: 'angle', off: [15 * Math.cos(Math.PI / 6), 15 * Math.sin(Math.PI / 6)], refs: [] };
    const carried = (d) => d.segs.some((q) => [[q[0], q[1]], [q[2], q[3]]].every(([x, y]) => x * 0.5 + y * Math.sqrt(3) / 2 < 0.01 && Math.abs(x * Math.sqrt(3) / 2 - y * 0.5) < 0.05) && Math.hypot(q[2] - q[0], q[3] - q[1]) > 3);
    const flipped = DD.drawDim({ ...dm, off: DD.flipAngle(dm, { lines: sharp }) }, g, plain);
    ok(!carried(DD.drawDim(dm, g, plain)) && carried(flipped) && near(flipped.value, 120), 'flipped, the second edge\'s line is carried past the corner to the arc');
    ok(DD.flipAngle({ off: [1, 1] }, { lines: [[[0, 0], [1, 0]], [[0, 1], [1, 1]]] }) === null, 'parallel lines have no other angle');
    const map = b.maps.top, e = st(bot), [p, q] = [map.project(e.a), map.project(e.b)].sort((m, n) => m[0] - n[0]);
    const from = [p[0] + 10, p[1] + 5], to = [from[0] + 10, from[1] + 10 * Math.sqrt(3)];
    const item = { id: 'a1', kind: 'sketch', view: 'top', shape: 'line', pts: [from, to], pen: 'visible', ends: 'none' };
    const hit = A.drawnLineAt([item], 'top', [], [from[0] + 5, from[1] + 5 * Math.sqrt(3)], 1);
    ok(hit?.anchor.k === 'il' && hit.anchor.item === 'a1' && hit.anchor.seg === 0, 'a line drawn on the view is taken hold of');
    const d4 = fresh(); d4.items = [item];
    const off = [15, 8];
    const id = DD.addDim(d4, { view: 'top', type: 'angle', refs: [e, A.stored(hit.anchor)], off });
    const read = (d) => { const w = build({ ...part, drawing: d }, d); return { w, q: w.sheet.dims.find((x) => x.id === id) }; };
    let r = read(d4);
    ok(r.q && !r.q.lost && near(r.q.value, 60, 1e-3), `an edge and a drawn line read ${r.q?.value?.toFixed(3)}°`);
    const back = P.readPart(P.toJSON({ ...part, drawing: d4 })).drawing;
    ok(JSON.stringify(back.dims[0].refs) === JSON.stringify(d4.dims[0].refs) && back.items[0].id === 'a1' && P.fileVersion({ ...part, drawing: d4 }) === 137, 'it is saved and read back, and the file says version 137');
    const gone = clone(d4); gone.items = [];
    ok(read(gone).q.lost === true, 'with the drawn line deleted the dimension is lost');
    const moved = clone(d4); moved.items[0].pts[1] = [from[0] + 10, from[1] + 10];
    r = read(moved); ok(!r.q.lost && near(r.q.value, 45, 1e-3), `it follows the drawn line when that is moved (${r.q.value.toFixed(3)}°)`);
    const curve = Array.from({ length: 12 }, (_, i) => { const a0 = i * Math.PI / 24, a1 = (i + 1) * Math.PI / 24; return [50 * Math.cos(a0), 50 * Math.sin(a0), 50 * Math.cos(a1), 50 * Math.sin(a1)]; });
    ok(A.drawnLineAt([], 'top', curve, [(curve[5][0] + curve[5][2]) / 2, (curve[5][1] + curve[5][3]) / 2], 1) === null, 'a piece of a curve is not a line');
    ok(A.drawnLineAt([], 'top', [[0, 0, 30, 0]], [15, 0.2], 1)?.anchor.item === undefined, 'a straight drawn segment of the view is');
  }
  // MW.1057: dimensions to the lines, rectangles and circles drawn in a view
  { const sk = (id, shape, pts, extra = {}) => ({ id, kind: 'sketch', view: 'top', shape, pts, pen: 'visible', ends: 'none', ...extra });
    const items = [sk('a1', 'line', [[10, 10], [40, 10]]), sk('a2', 'rect', [[50, 5], [70, 25]]), sk('a3', 'circle', [[20, 30], [26, 30]]), sk('a4', 'poly', [[0, 40], [10, 45], [30, 45]])];
    const pts = items.map(A.itemPoints);
    ok(pts[0].length === 3 && pts[1].length === 8 && pts[2].length === 1 && pts[3].length === 5 && near(pts[2][0].r, 6), 'a drawn line has its ends and middle; a rectangle 4 corners and 4 side middles; a circle its center with r');
    ok(near(A.itemPoint(items[1], 1002).uv[0], 60) && near(A.itemPoint(items[1], 1002).uv[1], 25), 'a side middle is numbered 1000 + the side');
    ok(A.itemPoint({ ...items[0], view: undefined, sheet: 1 }, 0) === null, 'a shape on the paper has no points to take hold of');
    const good = { k: 'sk', item: 'a1', i: 1, uv: [40, 10] };
    ok(A.readAnchor(good)?.k === 'sk' && A.readAnchor({ ...good, r: 3 }).r === 3, 'the anchor reads');
    const bads = [{ ...good, item: 'x1' }, { ...good, item: 'a0' }, { ...good, item: 'a1; drop' }, { ...good, i: -1 }, { ...good, i: 1.5 }, { ...good, i: 11000 }, { ...good, uv: [1] }, { ...good, uv: [NaN, 1] }, { ...good, uv: [1e12, 1] }, { ...good, r: -1 }, { ...good, r: 'x' }, { k: 'sk', i: 0, uv: [0, 0] }];
    ok(bads.every((q) => A.readAnchor(q) === null), 'bad ids, indexes and numbers are refused (' + bads.filter((q) => A.readAnchor(q) !== null).length + ' got through)');
    ok(JSON.stringify(A.stored({ k: 'sk', item: 'a3', i: 0, uv: [20.1234567891, 30], r: 6.00000000001 })) === '{"k":"sk","item":"a3","i":0,"uv":[20.123457,30],"r":6}', 'stored rounds like a view point');
    const mk = (its, scale) => { const d = fresh(); d.items = clone(its); if (scale) d.scale = scale; return d; };
    const rd = (d, id) => build({ ...part, drawing: d }, d).sheet.dims.find((x) => x.id === id);
    const d1 = mk(items), A1 = (i, it = 'a1') => ({ k: 'sk', item: it, i, uv: A.itemPoint(items.find((q) => q.id === it), i).uv });
    const idL = DD.addDim(d1, { view: 'top', type: 'aligned', refs: [A1(0), A1(1)], off: [0, -6] });
    let q = rd(d1, idL); ok(q && !q.lost && near(q.value, 30, 1e-6) && q.text === '30', 'a linear dimension between the ends of a drawn line reads its length (' + q?.text + ')');
    const moved = clone(d1); moved.items[0].pts[1] = [40, 22]; q = rd(moved, idL); ok(q && !q.lost && near(q.value, Math.hypot(30, 12), 1e-6), 'when an end is moved it reads the new length');
    const idH = DD.addDim(d1, { view: 'top', type: 'h', refs: [A1(0, 'a2'), A1(1, 'a2')], off: [0, -6] }), idV = DD.addDim(d1, { view: 'top', type: 'v', refs: [A1(1, 'a2'), A1(2, 'a2')], off: [6, 0] });
    ok(near(rd(d1, idH).value, 20) && near(rd(d1, idV).value, 20), 'two dimensions give the sides of a drawn rectangle');
    const idM = DD.addDim(d1, { view: 'top', type: 'v', refs: [A1(1000, 'a2'), A1(1002, 'a2')], off: [6, 0] }); ok(near(rd(d1, idM).value, 20), 'side middles take dimensions');
    const idD = DD.addDim(d1, { view: 'top', type: 'diameter', refs: [{ ...A1(0, 'a3'), r: 6 }], off: [0, 0] }), idR = DD.addDim(d1, { view: 'top', type: 'radius', refs: [{ ...A1(0, 'a3'), r: 6 }], off: [0, 0] });
    ok(rd(d1, idD) && near(rd(d1, idD).value, 12) && rd(d1, idD).text.includes('12') && near(rd(d1, idR).value, 6), 'a drawn circle: diameter 12, radius 6');
    const big = clone(d1); big.items[2].pts[1] = [30, 30]; ok(near(rd(big, idD).value, 20), 'the diameter follows the circle when it is stretched');
    // a drawn point and a corner of the part
    const corner = A.viewCandidates(b.model.ix, b.maps.top.basis).points.find((p) => p.anchor.k === 'v');
    const idC = DD.addDim(d1, { view: 'top', type: 'aligned', refs: [A.stored(corner.anchor), A1(0)], off: [0, -6] });
    ok(rd(d1, idC) && !rd(d1, idC).lost && rd(d1, idC).value > 0, 'drawn point to a corner of the part');
    const idT = DD.addDim(d1, { view: 'top', type: 'aligned', refs: [{ k: 'il', uv: [[10, 10], [40, 10]], item: 'a1', seg: 0 }], off: [0, -6] });
    ok(near(rd(d1, idT)?.value, 30), 'a click on a drawn line gives its own length');
    // 1:2: the same figures, drawn half as large
    const half = clone(d1); half.scale = 0.5; q = rd(half, idL);
    ok(q && q.text === '30' && near(Math.hypot(q.s[1][0] - q.s[0][0], q.s[1][1] - q.s[0][1]), 15, 1e-3), 'at 1:2 the figure stays 30 and the extent is drawn half as long (' + q?.text + ')');
    // deleted shape: lost, kept at its last place; paper shapes and another view are lost too
    const gone = clone(d1); gone.items = gone.items.filter((x) => x.id !== 'a1'); q = rd(gone, idL);
    ok(q && q.lost === true && q.text.includes('?'), 'with the shape deleted the dimension is flagged (?) at its last place');
    const away = clone(d1); away.items[0].view = 'front'; ok(rd(away, idL).lost === true, 'a shape moved to another view is lost');
    const paper = clone(d1); delete paper.items[0].view; paper.items[0].sheet = 1; ok(rd(paper, idL).lost === true, 'a shape on the paper holds no dimension');
    const short = clone(d1); short.items[0].shape = 'line'; short.items[0].pts = [[10, 10]]; ok(rd(short, idL).lost === true, 'a shape with fewer points is lost');
    // a chain over drawn points, and the reattach repair leaves them alone
    ok(RA.findAnchor(b.model.ix, A1(0)) === null, 'the one-click repair finds nothing "in the same place" for a drawn point');
    const dc = mk(items), c1 = DD.addDim(dc, { view: 'top', type: 'h', refs: [A1(0), A1(1)], off: [0, -6] }), c2 = DD.addDim(dc, { view: 'top', type: 'h', refs: [A1(1), { ...A1(0, 'a2') }], off: [0, -6] });
    ok(near(rd(dc, c1).value, 30) && near(rd(dc, c2).value, 10), 'a chain over drawn points reads each step');
    // saved and read; the file version
    const back = P.readPart(P.toJSON({ ...part, drawing: d1 })).drawing;
    ok(JSON.stringify(back.dims.map((m) => m.refs)) === JSON.stringify(d1.dims.map((m) => m.refs)) && P.fileVersion({ ...part, drawing: d1 }) >= 137, 'saved and read back with its anchors, and the file asks for a newer reader');
    const badFile = clone(d1); badFile.dims[0].refs[0].item = 'zz';
    let refused = false; try { const r = P.readPart(P.toJSON({ ...part, drawing: badFile })); refused = !(r.drawing?.dims || []).some((m) => m.id === badFile.dims[0].id); } catch { refused = true; }
    ok(refused, 'a damaged anchor is dropped or refused when read');
    // dimensions are not in the clipboard: a copy of a drawn shape holds none (the ids are new)
    ok(!JSON.stringify(items).includes('"dims"'), 'drawn shapes carry no dimension');
  }
  // a view scaled and broken still prints true sizes
  { const d2 = clone(drawing); d2.scale = 0.5; DM.addBreak(d2, { of: 'front', axis: 'u', from: 40, to: 60 });
    const q = build(part, d2).sheet; ok(near(item(dW, q).value, 100) && item(dW, q).text === '100' && near(Math.abs(item(dW, q).s[1][0] - item(dW, q).s[0][0]), 80 * 0.5 + 6, 1e-6), 'a view at 1:2 and broken still reads 100 although it is drawn 46 mm long'); }
  // isometric view: a true length, not the foreshortened one
  { const d3 = fresh(); const ci = A.viewCandidates(b.model.ix, b.maps.iso.basis);
    const find = (p) => ci.points.find((q) => q.anchor.k === 'v' && A.resolveAnchor(b.model.ix, q.anchor).pt.every((x, i) => near(x, p[i], 1e-3)));
    const q0 = find([0, 0, 0]), q1 = find([100, 0, 0]);
    ok(q0 && q1, 'the isometric view offers the same corners');
    if (q0 && q1) { const id = DD.addDim(d3, { view: 'iso', type: 'aligned', refs: [A.stored(q0.anchor), A.stored(q1.anchor)], off: [0, -10] }); const s = build(part, d3).sheet; ok(near(item(id, s).value, 100), `on the isometric view an aligned dimension is the true length (${item(id, s).value.toFixed(3)})`); } }
  // a side view: the two ends of a hole rim seen edge-on read as a diameter
  { const dq = fresh();
    const ends = A.viewCandidates(b.model.ix, b.maps.front.basis).points.filter((p) => p.anchor.k === 'q' && near(p.anchor.r, 6) && near(p.anchor.o[0], 30) && near(p.anchor.o[1], 20));
    ok(ends.length === 2, 'on the front view the hole rim shows edge-on with both ends (' + ends.length + ')');
    if (ends.length === 2) { const id = DD.addDim(dq, { view: 'front', type: 'h', refs: ends.map((e) => A.stored(e.anchor)), off: [0, 10] }); ok(item(id, build(part, dq).sheet).text === 'Ø12', 'and a dimension between them reads Ø12'); } }

  section('ORS4.11 drawings: size tolerances and the words of a figure');
  const g1 = { shape: 'linear', value: 40 };
  const words = (m, g = g1) => DD.textLine(DD.dimText({ type: 'h', ...m }, g));
  ok(words({ tol: { kind: 'sym', v: 0.05 } }) === '40 ±0.05', 'plus and minus');
  ok(words({ tol: { kind: 'dev', plus: 0.2, minus: -0.1 } }) === '40 +0.2 / -0.1', 'two deviations, stacked');
  ok(words({ tol: { kind: 'limits', plus: 0.2, minus: -0.15 } }) === '40.20 / 39.85', 'limits of size: ' + words({ tol: { kind: 'limits', plus: 0.2, minus: -0.15 } }));
  ok(words({ tol: { kind: 'fit', code: 'H7' } }, { shape: 'radial', value: 10 }) === '10 H7' && words({ type: 'diameter', tol: { kind: 'fit', code: 'H7' } }, { shape: 'radial', value: 10 }) === 'Ø10 H7', 'a fit code is printed as typed');
  ok(words({ dec: 3 }) === '40.000' && words({ paren: true, pre: '2×', post: 'TYP' }) === '2× (40) TYP', 'decimals, brackets, words before and after');
  DD.dimById(drawing, dP).tol = { kind: 'dev', plus: 0.1, minus: -0.05 };
  b = build(part, drawing);
  ok(['40', '+0.1', '-0.05'].every((w) => b.sheet.texts.some((t) => t.text === w)) && b.sheet.texts.find((t) => t.text === '+0.1').size < 3.5, 'a stacked tolerance is on the sheet, smaller than the figure');

  section('ORS4.11 drawings: hole callouts, center marks, center lines');
  const auto = fresh();
  b = build(part, auto);
  const made = AU.autoCallouts(auto, b.maps, b.model);
  b = build(part, auto);
  ok(made.added.length === 1 && auto.dims[0].view === 'top', 'one callout for the one Hole feature, on the view that sees it end-on (' + auto.dims.map((m) => m.view) + ')');
  ok(/^2× .*6.*12.*4/.test(b.sheet.dims[0].text), 'it reads what the Hole feature says, counted: ' + b.sheet.dims[0].text);
  ok(AU.autoCallouts(auto, b.maps, b.model).added.length === 0, 'running it again adds nothing');
  const mm = AU.autoMarks(auto, b.maps, b.model);
  b = build(part, auto);
  const onView = (v, kind) => auto.marks.filter((m) => m.view === v && m.kind === kind).length;
  ok(onView('top', 'center') === 2, 'two center marks on the top view, one per hole, not one per circle (' + onView('top', 'center') + ')');
  ok(onView('front', 'axis') >= 2 && onView('front', 'center') === 0, 'center lines on the front view, where the holes are seen from the side (' + onView('front', 'axis') + ')');
  ok(b.sheet.marks.length === mm.added.length && b.sheet.marks.every((m) => !m.lost && m.segs.length), 'every one is drawn');
  ok(AU.autoMarks(auto, b.maps, b.model).added.length === 0, 'running it again adds nothing');

  section('ORS4.11 drawings: the part\'s own dimensions');
  const own = fresh();
  b = build(part, own);
  const got = AU.bringModelDims(own, b.maps, b.model);
  b = build(part, own);
  const bySrc = (f, k) => own.dims.find((m) => m.src.f === f && (m.src.k === k || m.src.field === k));
  const shown = (f, k) => { const m = bySrc(f, k); return m ? item(m.id) : null; };
  ok(got.added.length >= 7 && !got.left.length, `${got.added.length} dimensions brought, none left out (${got.left.map((q) => q.name).join(', ')})`);
  for (const [f, k, v, label] of [[ids.s1, ids.kW, 100, 'sketch width'], [ids.s1, ids.kH, 50, 'sketch height'], [ids.s2, ids.kX, 30, 'hole position across'], [ids.s2, ids.kY, 20, 'hole position up'], [ids.s2, ids.kP, 40, 'hole pitch'], [ids.e1, 'depth', 20, 'extrude depth'], [ids.fil, 'r', 3, 'fillet radius'], [ids.cham, 'chamfer', 2, 'chamfer']]) {
    const q = shown(f, k);
    ok(q && near(q.value, v, 1e-6) && !q.lost, `${label}: ${q?.text} on ${q?.view}`);
  }
  ok(shown(ids.fil, 'r')?.text === 'R3' && shown(ids.cham, 'chamfer')?.text === '2 × 45°', 'the fillet reads R3 and the chamfer 2 × 45°');
  ok(AU.bringModelDims(own, b.maps, b.model).added.length === 0, 'running it again adds nothing');

  section('ORS4.11 drawings: tidy');
  const n = AU.tidy(own, b.sheet.dims, b.sheet.maps, { overall: !own.noOverall, bounds: AU.insideBorder(b.sheet) });
  b = build(part, own);
  const boxes = b.sheet.dims.map((q) => ({ id: q.id, view: q.view, box: q.box, shape: q.shape }));
  const hit = (p, q) => p[0] < q[2] - 0.5 && p[2] > q[0] + 0.5 && p[1] < q[3] - 0.5 && p[3] > q[1] + 0.5;
  const clash = [];
  boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => { if (hit(p.box, q.box)) clash.push(p.id + '/' + q.id); }));
  ok(n >= 7 && !clash.length, `tidy moved ${n}; no two figures lie on each other ${clash.join(' ')}`);
  const inside = b.sheet.dims.filter((q) => { const m = b.sheet.maps[q.view]; return hit(q.box, [m.x + 0.6, m.y + 0.6, m.x + m.w - 0.6, m.y + m.h - 0.6]); });
  ok(!inside.length, 'and every figure is outside its view ' + inside.map((q) => q.id + ' ' + q.text).join(' '));
  ok(AU.tidy(own, b.sheet.dims, b.sheet.maps, { overall: true, bounds: AU.insideBorder(b.sheet) }) === 0, 'tidy again changes nothing');
  // a long hole callout beside a view near the left border stays on the sheet
  { const d = fresh(); let q = build(part, d); AU.autoCallouts(d, q.maps, q.model); q = build(part, d); AU.tidy(d, q.sheet.dims, q.sheet.maps, { bounds: AU.insideBorder(q.sheet) }); q = build(part, d);
    const it = q.sheet.dims[0], inb = AU.insideBorder(q.sheet);
    ok(it.box[0] >= inb[0] - 0.7 && it.box[2] <= inb[2] + 0.7 && it.box[1] >= inb[1] - 0.9 && it.box[3] <= inb[3] + 0.7, `a long callout stays inside the border (x ${it.box[0].toFixed(1)} to ${it.box[2].toFixed(1)})`);
    d.dims[0].off = [-400, 0]; q = build(part, d);
    ok(F.checkDrawing({ drawing: d, data: q.data, model: q.model, sheets: q.sheets }).some((p) => p.kind === 'figure_off_sheet'), 'Check drawing finds a figure off the sheet'); }
  { const chain = fresh(); const t0 = pick('top', [0, 0], ['point']);
    const idsC = [[st(t0), st(c2)], [st(c2), st(c3)], [st(c3), st(c10)]].map((refs) => DD.addDim(chain, { view: 'top', type: 'h', refs, off: [0, -3] }));
    const base = DD.addDim(chain, { view: 'top', type: 'h', refs: [st(t0), st(c10)], off: [0, -2] });
    let q = build(part, chain);
    AU.tidy(chain, q.sheet.dims, q.sheet.maps, { overall: false });
    q = build(part, chain);
    const y = (id) => q.sheet.dims.find((x) => x.id === id).box[1];
    const top = q.sheet.maps.top, edge = top.y + top.h;
    ok(idsC.every((id) => near(y(id), y(idsC[0]), 1e-6)) && y(idsC[0]) > edge && y(base) > y(idsC[0]) + 5, 'a chain shares one row, above the top view (the front view is close below it); the longer overall one goes further out');
    ok(idsC.map((id) => q.sheet.dims.find((x) => x.id === id).text).join(' ') === '30 40 30', 'the chain reads 30 40 30');
  }

  { const q = b.sheet, names = q.texts.filter((t) => ['Front', 'Top', 'Right'].includes(t.text));
    const over = names.flatMap((t) => q.dims.filter((d) => d.box[0] < t.x + 5 && d.box[2] > t.x - 5 && d.box[1] < t.y + 3.5 && d.box[3] > t.y - 1).map((d) => t.text + '/' + d.text));
    ok(names.length === 3 && !over.length, 'no view name lies under a figure ' + over.join(' ')); }

  section('ORS4.11 drawings: saved, read back, refused when damaged');
  const full = clone(drawing);
  DD.addMark(full, { view: 'top', kind: 'center', refs: [st(rimW)] });
  const p2 = clone(part); p2.drawing = full;
  const text = P.toJSON(p2);
  ok(JSON.parse(text).version >= 3, 'a drawing with dimensions says version ' + JSON.parse(text).version);
  const back = P.readPart(text);
  ok(back.drawing.dims.length === full.dims.length && back.drawing.marks.length === 1, 'dimensions and marks are read back');
  const s1 = build(back, back.drawing).sheet, s0 = build(part, full).sheet;
  ok(JSON.stringify(s1.texts) === JSON.stringify(s0.texts) && JSON.stringify(s1.dims.map((q) => q.text)) === JSON.stringify(s0.dims.map((q) => q.text)), 'and compose the same sheet');
  const bad = (fn, label) => { const j = JSON.parse(text); fn(j.drawing); let threw = false; try { P.readPart(JSON.stringify(j)); } catch { threw = true; } ok(threw, 'refused: ' + label); };
  bad((d) => { d.dims[0].type = 'nonsense'; }, 'an unknown dimension type');
  bad((d) => { d.dims[0].refs[0].p = [1, 'x', 2]; }, 'a broken anchor');
  bad((d) => { d.dims[1].id = d.dims[0].id; }, 'two with one id');
  bad((d) => { d.dims[0].off = [1e9, 0]; }, 'a figure far off the sheet');
  bad((d) => { d.dims[0].tol = { kind: 'dev', plus: 'a' }; }, 'a damaged tolerance');
  bad((d) => { d.marks[0].refs = []; }, 'a mark with nothing to hold');
  { const j = clone(part); j.drawing = fresh(); const t1 = JSON.parse(P.toJSON(j)); ok(!t1.drawing.dims && !t1.drawing.stamp, 'a drawing without them writes none of the new fields'); }
  { const d = clone(full); const v = DM.addView(d, { type: 'standard', std: 'back' }); DD.addDim(d, { view: v, type: 'h', refs: [st(c00), st(c10)], off: [0, -10] }); const before = d.dims.length; DM.removeView(d, v); ok(d.dims.length === before - 1, 'deleting a view takes its dimensions with it'); }
  { const pdf = await D.toPdf(build(part, full).sheets); const f = path.join(TMP, 'dims.pdf'); fs.writeFileSync(f, pdf.bytes);
    const r = spawnSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
    if (r.status === 0) ok(/Ø12/.test(r.stdout) && /R3/.test(r.stdout) && /72\.8/.test(r.stdout) && !pdf.missing, 'the PDF carries the figures, with no missing glyph'); else ok(true, 'pdftotext not here'); }

  // ================================================================ ORS4.15
  section('ORS4.15 drawings: the drawing follows the part');
  const follow = clone(drawing);
  const call = fresh(); { const q = build(part, call); AU.autoCallouts(call, q.maps, q.model); }
  DD.addDim(follow, { ...clone(call.dims[0]), off: [20, 18] });
  const callId = follow.dims.at(-1).id;
  { const q = build(part, follow); AU.bringModelDims(follow, q.maps, q.model); AU.autoMarks(follow, q.maps, q.model); }
  // a datum on the left edge of the top view, placed a third of the way up it
  { const hitE = pick('top', [0, 12], ['line']); const ref = A.onEdge(hitE); follow.notes = [G.newAnnotation('datum', { id: 'g1', view: 'top', at: [0, 12], off: [-14, 0] })]; follow.notes[0].ref = A.stored(ref); }
  let f0 = build(part, follow);
  F.acceptPart(follow, f0.data, f0.model, f0.maps);
  ok(F.staleness(follow, f0.data).changed === false && F.checkDrawing({ drawing: follow, data: f0.data, model: f0.model, sheets: f0.sheets }).every((p) => p.level === 'info'), 'a fresh drawing: nothing stale, no errors or warnings ' + F.checkDrawing({ drawing: follow, data: f0.data, model: f0.model, sheets: f0.sheets }).filter((p) => p.level !== 'info').map((p) => p.kind + ':' + p.id).join(' '));
  // a drawing edit alone is not a change of the part
  { const d = clone(follow); d.section = { of: 'front', at: -20 }; ok(F.staleness(d, build(part, d).data).changed === false, 'adding a section is not "the part changed"'); }

  // the part gets longer, the holes move apart and get bigger
  const wider = clone(part);
  const sk1 = P.featureById(wider, ids.s1).sketch, sk2 = P.featureById(wider, ids.s2).sketch;
  sk1.constraints.find((c) => c.id === ids.kW).value = 130; ok(solveSketch(sk1).ok, 'the width is edited to 130');
  sk2.constraints.find((c) => c.id === ids.kP).value = 60; ok(solveSketch(sk2).ok, 'the pitch is edited to 60');
  P.featureById(wider, ids.hole).d = 8;
  // the fillet and chamfer references are found again by name
  let f1 = build(wider, follow);
  ok([...f1.regen.results.values()].every((r) => r.status === 'ok'), 'the edited part builds ' + [...f1.regen.results.values()].map((r) => r.message || '').join(''));
  const at1 = (id) => f1.sheet.dims.find((q) => q.id === id);
  const lostNow = f1.sheet.dims.filter((q) => q.lost).map((q) => q.id + ' ' + q.text);
  ok(!lostNow.length && !f1.sheet.marks.some((m) => m.lost) && !f1.sheet.notes.some((x) => x.lost), 'every dimension, mark and symbol found its edge again ' + lostNow.join(', '));
  ok(at1(dW).text === '130' && at1(dP).value && near(at1(dP).value, 60) && near(at1(dAl).value, Math.hypot(90, 20), 1e-3) && near(at1(dDia).value, 12) && near(at1(dRad).value, 4) && near(at1(dLL).value, 50), `the figures follow: width ${at1(dW).text}, pitch ${at1(dP).text}, aligned ${at1(dAl).text}, radius ${at1(dRad).text}`);
  ok(/^2× .*8/.test(at1(callId).text), 'the hole callout follows the Hole feature: ' + at1(callId).text);
  const mOwn = follow.dims.find((m) => m.type === 'model' && m.src.k === ids.kW);
  ok(mOwn && at1(mOwn.id).text === '130', 'the dimension brought from the sketch reads 130');
  ok(f1.sheet.notes[0] && !f1.sheet.notes[0].lost, 'the datum is still on its edge');
  const st1 = F.staleness(follow, f1.data);
  ok(st1.changed && st1.views.includes('top') && st1.views.includes('front'), 'the views that look different are named: ' + st1.views.join(', '));
  const chk1 = F.checkDrawing({ drawing: follow, data: f1.data, model: f1.model, sheets: f1.sheets });
  ok(chk1.some((p) => p.kind === 'view_changed' && p.view === 'top') && !chk1.some((p) => p.level === 'error'), 'Check drawing lists the changed views and no errors');
  const acc = F.acceptPart(follow, f1.data, f1.model, f1.maps);
  ok(acc.lost === 0 && F.staleness(follow, f1.data).changed === false && near(DD.dimById(follow, dW).refs[1].p[0], 130), 'Update drawing accepts the part and remembers the new places');

  // the hole feature is suppressed: what held the holes is kept and flagged
  const noHole = clone(wider);
  P.featureById(noHole, ids.hole).suppressed = true;
  let f2 = build(noHole, follow);
  const lost = f2.sheet.dims.filter((q) => q.lost).map((q) => q.id);
  ok([dP, dV, dAl, dRad, dDia, dPL, callId].every((id) => lost.includes(id)) && ![dW, dAng, dEdge, dLL].some((id) => lost.includes(id)), `with the holes gone exactly the dimensions on them are lost (${lost.join(' ')})`);
  ok(f2.sheet.dims.length === follow.dims.length && f2.sheet.dims.find((q) => q.id === dP).text === '60 (?) +0.1 / -0.05', 'a lost dimension is still on the sheet with its last figure and (?): ' + f2.sheet.dims.find((q) => q.id === dP).text);
  ok(f2.sheet.texts.some((t) => /\(\?\)/.test(t.text)), 'the (?) prints');
  const chk2 = F.checkDrawing({ drawing: follow, data: f2.data, model: f2.model, sheets: f2.sheets });
  ok(chk2.filter((p) => p.kind === 'dim_lost').length === lost.length && chk2.some((p) => p.kind === 'mark_lost') && chk2[0].level === 'error', `Check drawing lists ${chk2.filter((p) => p.kind === 'dim_lost').length} lost dimensions and the lost marks, errors first`);
  const kept = clone(DD.dimById(follow, dP).refs);
  F.acceptPart(follow, f2.data, f2.model, f2.maps);
  ok(JSON.stringify(DD.dimById(follow, dP).refs) === JSON.stringify(kept), 'Update drawing does not touch a lost dimension\'s attachment');
  // the holes come back: the dimensions attach themselves again
  const f3 = build(wider, follow);
  ok(!f3.sheet.dims.some((q) => q.lost), 'unsuppressing the holes brings every one of them back');
  // re-attach by hand: the pitch becomes the width of the plate
  { const d = clone(follow); const m = DD.dimById(d, dP); const f4 = build(noHole, d);
    m.refs = [st(pick('top', [0, 0], ['point'], f4)), st(pick('top', [130, 0], ['point'], f4))];
    const q = build(noHole, d).sheet.dims.find((x) => x.id === dP); ok(q && !q.lost && near(q.value, 130), 're-attached to two other corners it reads again: ' + q?.text); }

  section('ORS4.15 drawings: a part dimension whose source is deleted, and a point held on the view itself');
  { const d = clone(follow), cut = clone(wider), sk = P.featureById(cut, ids.s2).sketch;
    const m = d.dims.find((x) => x.type === 'model' && x.src.k === ids.kP);
    sk.constraints = sk.constraints.filter((c) => c.id !== ids.kP);
    const q = build(cut, d).sheet.dims.find((x) => x.id === m.id);
    ok(q && q.lost && q.text === '60 (?)' && q.box, 'the sketch dimension is deleted: the drawing keeps its last figure, flagged: ' + q?.text); }
  { // a flat view point: on the front view, the two ends of its bottom line taken as plain view points
    const d = fresh();
    const id = DD.addDim(d, { view: 'front', type: 'h', refs: [{ k: 'uv', uv: [0, 0] }, { k: 'uv', uv: [100, 0] }], off: [0, -12] });
    let q = build(part, d).sheet.dims[0];
    ok(q.id === id && !q.lost && near(q.value, 100), 'a dimension on two points of a view holds while lines pass through them: ' + q.text);
    q = build(wider, d).sheet.dims[0];
    ok(!q.lost && near(q.value, 100), 'on the longer plate a line still passes through x 100, so it holds there (a view point does not follow the part)');
    const short = clone(part), sks = P.featureById(short, ids.s1).sketch;
    sks.constraints.find((c) => c.id === ids.kW).value = 90; solveSketch(sks);
    q = build(short, d).sheet.dims[0];
    ok(q.lost && /\(\?\)/.test(q.text), 'on a shorter plate no line reaches x 100: flagged ' + q.text);
    const back2 = P.readPart(P.toJSON({ ...clone(part), drawing: d }));
    ok(back2.drawing.dims[0].refs[0].k === 'uv', 'and it is read back from the file'); }

  section('ORS4.15 drawings: check drawing finds the rest');
  { const d = fresh(); DM.addView(d, { type: 'section', of: 'top', line: [[0, 200], [100, 200]] });
    const v2 = DM.addView(d, { type: 'detail', of: 'front', at: [500, 500], r: 5, scale: 2 });
    DM.addBreak(d, { of: 'front', axis: 'u', from: 300, to: 320 });
    const m1 = DD.addDim(d, { view: 'top', type: 'h', refs: [st(c00), st(c10)], off: [0, -12] });
    DD.addDim(d, { view: 'top', type: 'h', refs: [st(c00), st(c10)], off: [0, -12] });
    DD.addDim(d, { view: 'v99', type: 'h', refs: [st(c00), st(c10)], off: [0, -12] });
    d.notes = [G.newAnnotation('datum', { id: 'g1', view: 'front', at: [55, 140], off: [10, 10] })];
    const q = build(part, d);
    const got2 = F.checkDrawing({ drawing: d, data: q.data, model: q.model, sheets: q.sheets });
    const has = (k) => got2.some((p) => p.kind === k);
    for (const k of ['section_misses', 'detail_empty', 'break_outside', 'dim_twice', 'dim_no_view', 'note_off_part', 'figures_overlap', 'holes_no_callout', 'title_empty']) ok(has(k), 'found: ' + k);
    ok(v2 && m1, 'made');
  }

  section('ORS4.15 drawings: replace the model with a variant');
  { const doc = clone(part); doc.drawing = clone(drawing);
    const variant = clone(wider); variant.name = 'Plate long'; delete variant.drawing;
    const other = P.readPart(P.toJSON(variant));
    ok(F.kinship(doc, other).shared === other.features.length, 'a variant shares every feature with the part');
    const hist = new P.History();
    hist.push(doc, 'Replace model');
    F.replaceModel(doc, other);
    const q = build(doc, doc.drawing);
    ok(doc.name === 'Plate long' && doc.drawing.dims.length === drawing.dims.length && !q.sheet.dims.some((x) => x.lost) && q.sheet.dims.find((x) => x.id === dW).text === '130', 'the drawing stays and reads the variant: width ' + q.sheet.dims.find((x) => x.id === dW).text);
    hist.undo(doc);
    ok(doc.name === 'Plate' && build(doc, doc.drawing).sheet.dims.find((x) => x.id === dW).text === '100', 'Undo brings the part back');
    // a part that is not a variant: everything is kept and flagged
    const strange = P.newPart('Rod'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 8);
    const sa = P.addFeature(strange, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(strange, 'extrude', { sketch: sa.id, depth: 90 });
    const doc2 = clone(part); doc2.drawing = clone(drawing);
    F.replaceModel(doc2, strange);
    const q2 = build(doc2, doc2.drawing);
    ok(q2.sheet.dims.length === drawing.dims.length && q2.sheet.dims.every((x) => x.lost), 'under an unrelated part every dimension is kept and flagged, none moved to another edge');
  }

  if (oc) {
    section('ORS4.11 / ORS4.15 drawings on the exact kernel (test-only OpenCascade)');
    const BD = await import(DEV + 'brep-draw.js'), BR = await import(DEV + 'brep.js');
    const buildExact = (pt, d) => {
      const regen = BR.regenerateBrep(pt, oc);
      const data = BD.drawingViews(pt, oc, d);
      const model = DD.dimModel(pt, regen, D.partHoles(pt, regen));
      const sheets = D.composeSheets(data, { name: 'Test', date, drawing: d, annotate: G.annotationGeometry, model });
      return { regen, data, model, sheets, sheet: sheets[0] };
    };
    const x = buildExact(part, drawing);
    const wrong = [[dW, 100], [dP, 40], [dV, 20], [dRad, 3], [dDia, 12], [dAng, 90], [dPL, 70], [dLL, 50]].filter(([id, v]) => { const q = x.sheet.dims.find((y) => y.id === id); return !q || q.lost || !near(q.value, v, 1e-6); });
    ok(!wrong.length, 'dimensions made on the mesh kernel find the same edges on the exact kernel ' + wrong.map(([id]) => id + ' ' + JSON.stringify(x.sheet.dims.find((y) => y.id === id)?.text)).join(' '));
    const own2 = fresh(); AU.bringModelDims(own2, buildExact(part, own2).sheet.maps, x.model);
    const y = buildExact(part, own2);
    ok(own2.dims.length >= 7 && !y.sheet.dims.some((q) => q.lost), 'the part\'s own dimensions come onto an exact drawing too (' + own2.dims.length + ')');
    const st2 = F.staleness(follow, y.data);
    ok(st2?.otherKernel, 'a look remembered on the mesh kernel is not compared with an exact one');
  }
}

/** 0.14 MW.256: the drawing in inches — dimText, a dimension's own unit, both units, tolerances, the file and Measure. */
export async function runDrawUnitTests({ ok, section, M }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js'), DD = await import(DEV + 'drawing-dims.js'), DU = await import(DEV + 'drawing-units.js'), G = await import(DEV + 'gdt.js'), ME = await import(DEV + 'measure.js');
  const { solveSketch } = await import(DEV + 'solver.js');
  section('MW.256 drawings and Measure in inches');
  const block = (w, h, t) => {
    const part = P.newPart('Block'), sk = S.newSketch();
    S.addRect(sk, [0, 0], [w, h]); solveSketch(sk);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: t });
    return part;
  };
  const sheetOf = (part, drawing) => {
    const regen = K.regenerate(part, M);
    const data = D.meshViews(regen.mesh, { M, drawing });
    const holes = D.partHoles(part, regen);
    return D.composeSheet(data, { name: 'Block', date: new Date('2026-12-07T00:00:00Z'), drawing, annotate: G.annotationGeometry, holes, model: DD.dimModel(part, regen, holes) });
  };
  const words = (sheet) => sheet.texts.map((t) => t.text);
  const base = () => ({ section: null, detail: null, notes: [] });
  const part = block(50.8, 25.4, 9.525);
  const has = (sheet, list) => list.every((x) => words(sheet).includes(x));
  let s = sheetOf(part, base());
  ok(has(s, ['50.8', '9.52', '25.4']) && words(s).some((x) => x.startsWith('Units: millimeters')) && !s.rounded, 'a drawing without units is in millimeters, as before');
  s = sheetOf(part, { ...base(), units: { unit: 'in' } });
  ok(has(s, ['2.000', '0.375', '1.000']) && words(s).some((x) => x.startsWith('Units: inches ·')), 'inches, decimal: 2.000, 1.000, 0.375 and the title block says inches ' + words(s).join('|').slice(0, 200));
  s = sheetOf(part, { ...base(), units: { unit: 'in', style: 'fraction', step: 16 } });
  ok(has(s, ['2"', '1"', '3/8"']) && !s.rounded, 'fractions to 1/16: 2", 1", 3/8", nothing rounded');
  const thick = block(50.8, 25.4, 10);
  const s32 = sheetOf(thick, { ...base(), units: { unit: 'in', style: 'fraction', step: 32 } }), s8 = sheetOf(thick, { ...base(), units: { unit: 'in', style: 'fraction', step: 8 } });
  ok(has(s32, ['13/32"']) && has(s8, ['3/8"']) && s32.rounded?.some((r) => r.inch === '0.3937') && s32.rounded[0].mm === '10', '10 mm: 13/32" at 1/32 and 3/8" at 1/8, and the exact size is kept');
  const long = sheetOf(block(700, 25.4, 9.525), { ...base(), sheet: 'a1', units: { unit: 'ftin', style: 'fraction', step: 16 } });
  ok(has(long, [`2'-3 9/16"`]), '700 mm: 2\'-3 9/16"');
  // dimText
  const g = (value, units, more = {}) => ({ shape: 'linear', value, units, ...more });
  const line = (m, gg) => DD.textLine(DD.dimText({ type: 'h', ...m }, gg));
  const IN = { unit: 'in' }, FR = { unit: 'in', style: 'fraction', step: 16 };
  const cases = [
    [{}, g(50.8, { ...IN, dual: true }), '2.000 [50.8]'],
    [{ dec: 1 }, g(50.8, IN), '2.0'],
    [{ type: 'diameter' }, g(12.7, { ...IN, dual: true }), 'Ø0.500 [Ø12.7]'],
    [{ tol: { kind: 'sym', v: 0.127 } }, g(50.8, IN), '2.000 ±0.005'],
    [{ tol: { kind: 'sym', v: 0.1 } }, g(9.525, FR), '3/8" ±0.0039"'],
    [{ tol: { kind: 'sym', v: 0.1 } }, g(10, FR), '0.3937" ±0.0039"'],
    [{}, g(10, FR), '3/8"'],
    [{ tol: { kind: 'sym', v: 0.127 } }, g(50.8, { ...IN, dual: true }), '2.000 ±0.005 [50.8 ±0.127]'],
    [{ tol: { kind: 'dev', plus: 0.254, minus: 0 } }, g(50.8, IN), '2.000 +0.010 / 0'],
    [{ tol: { kind: 'limits', plus: 0.254, minus: -0.254 } }, g(50.8, IN), '2.010 / 1.990'],
    [{ tol: { kind: 'fit', code: 'H7' } }, g(25.4, FR), '1" H7'],
    [{ paren: true }, g(50.8, FR), '(2")'],
    [{ tol: { kind: 'sym', v: 0.1 } }, g(50.8, undefined), '50.8 ±0.1'],
  ];
  for (const [m, gg, want] of cases) ok(line(m, gg) === want, 'dimText ' + want, line(m, gg));
  ok(DD.textLine(DD.dimText({ type: 'angle' }, { shape: 'angle', value: 45, units: IN })) === '45°', 'an angle is not converted');
  ok(DD.inUnits({}, { units: { unit: 'mm' } }, { shape: 'linear', value: 50.8 }).units === undefined, 'millimeters on a millimeter sheet convert nothing');
  // a dimension on the sheet, its own unit, hole callouts, the table
  const two = block(50.8, 25.4, 9.525);
  const dim = (units) => ({ id: 'm1', view: 'front', type: 'h', refs: [], off: [0, 0], ...(units ? { units } : {}) });
  ok(DU.unitsOfDim({ units: IN }, dim({ unit: 'mm' })).units?.unit === 'mm' && DU.unitsOfDim({ units: IN }, dim({ unit: 'mm' })).mark && DU.figure(50.8, { unit: 'mm' }, { mark: true }) === '50.8 mm', 'unitsOfDim: an own unit wins, and a unit unlike the sheet\'s is to be named');
  const bare = { ...base(), units: IN, noOverall: true };
  const regen = K.regenerate(two, M), model = DD.dimModel(two, regen, D.partHoles(two, regen)), data = D.meshViews(regen.mesh, { M, drawing: bare });
  const compose = (drawing) => D.composeSheet(data, { name: 'B', date: new Date('2026-12-07T00:00:00Z'), drawing, annotate: G.annotationGeometry, model });
  const maps = compose(bare).maps;
  const A = await import(DEV + 'drawing-anchors.js');
  const at = (uv) => A.stored(A.pickAnchor(A.viewCandidates(model.ix, maps.top.basis), uv, 0.4, ['point']).anchor);
  const withDims = (units) => ({ ...bare, dims: [{ id: 'm1', view: 'top', type: 'h', refs: [at([0, 0]), at([50.8, 0])], off: [0, -10], ...(units ? { units } : {}) }] });
  const fig = (d) => compose(d).dims[0].text;
  ok(fig(withDims()) === '2.000', 'a placed dimension follows the sheet', fig(withDims()));
  ok(fig(withDims({ unit: 'mm' })) === '50.8 mm', 'set back to millimeters on an inch sheet, it says mm', fig(withDims({ unit: 'mm' })));
  ok(fig(withDims({ unit: 'mm', dual: true })) === '50.8 mm [2.000]' && fig(withDims({ ...IN, dual: true })) === '2.000 [50.8]', 'both units in brackets');
  // the file
  const saved = { ...block(50.8, 25.4, 9.525) };
  saved.drawing = P.readDrawing({ ...withDims({ unit: 'mm' }), units: { ...FR, dual: true } });
  const text = P.toJSON(saved), again = P.readPart(text);
  ok(JSON.parse(text).version === 16 && JSON.stringify(again.drawing.units) === JSON.stringify({ ...FR, dual: true }) && again.drawing.dims[0].units.unit === 'mm', 'the file keeps the sheet\'s and the dimension\'s units, as version 16', JSON.parse(text).version + ' ' + JSON.stringify(again.drawing.units));
  saved.drawing = P.readDrawing({ ...base(), noOverall: true });
  saved.measureUnits = FR;
  ok(JSON.parse(P.toJSON(saved)).version < 16 && P.readPart(P.toJSON(saved)).measureUnits?.step === 16, 'a millimeter drawing keeps its old version; Measure\'s unit is kept in the file');
  let bad = false; try { P.readDrawing({ ...base(), units: { unit: 'furlong' } }); } catch { bad = true; }
  ok(bad, 'a unit this reader does not know is refused, not shown as millimeters');
  // hole callouts
  const hp = block(50.8, 25.4, 9.525), a = S.newSketch(); S.addPoint(a, 25.4, 12.7);
  const s2 = P.addFeature(hp, 'sketch', { plane: { kind: 'face', feature: hp.features[1].id, face: 'end' }, sketch: a });
  P.addFeature(hp, 'hole', { sketch: s2.id, d: 6.35, through: true, kind: 'simple' });
  const holes = D.partHoles(hp, K.regenerate(hp, M));
  ok(holes?.[0].callout === 'Ø6.35 THRU' && holes[0].words((v) => DU.figure(v, FR)) === 'Ø1/4" THRU', 'a hole callout in inches', holes?.[0].words((v) => DU.figure(v, FR)));
  ok(D.holeTableRows(holes, 'top', { u0: 0, v0: 0 }, (v) => DU.figure(v, FR)).rows[0].size === 'Ø1/4" THRU', 'and in the hole table');
  const ht = sheetOf(hp, { ...base(), units: FR, holeDims: true });
  ok(words(ht).includes('Ø1/4" THRU') && words(ht).includes('1/2"'), 'hole dimensions: callout and positions in inches');
  // Measure
  const rows = ME.pairRows({ distance: 10, delta: [-9.525, 0, 50.8] }, { unit: 'in', style: 'fraction', step: 32 });
  ok(rows[0][1] === '13/32"' && /0\.3937 in \(10 mm\)/.test(rows[0][2]) && rows[1][1] === '-3/8"' && rows[1].length === 2 && rows[3][1] === '2"', 'Measure in fractions, with the exact size of a rounded one', JSON.stringify(rows));
  ok(ME.pairRows({ distance: 50.8 }, IN)[0][1] === '2.0000 in' && ME.pairRows({ distance: 50.8 })[0][1] === '50.8 mm', 'Measure in decimal inches; millimeters as before');
  ok(ME.infoRows({ kind: 'body', volume: 25.4 ** 3, area: 6 * 25.4 ** 2 }, FR).map((r) => r[1]).join() === '1 in³,6 in²', 'areas and volumes in square and cubic inches');
}

/** MW.165: the store and follow rules of bolt circles and the center line settings. */
export async function runDrawRingTests({ ok, section, M }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
  const DM = await import(DEV + 'drawing-model.js'), DD = await import(DEV + 'drawing-dims.js'), AU = await import(DEV + 'drawing-dim-auto.js'), F = await import(DEV + 'drawing-follow.js');
  section('MW.165 drawings: a bolt circle in the file and as the part changes');
  const part = P.newPart('Ring'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [80, 80]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  const hs = S.newSketch(); for (const p of [[20, 20], [60, 20], [60, 60], [20, 60]]) S.addPoint(hs, ...p);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hs });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true, kind: 'simple' });
  const build = (drawing) => {
    const regen = K.regenerate(part, M), data = D.meshViews(regen.mesh, { M, drawing }), model = DD.dimModel(part, regen, D.partHoles(part, regen));
    const sheet = D.composeSheet(data, { name: 'R', date: new Date('2026-12-07T00:00:00Z'), drawing, model });
    return { data, model, sheet, maps: sheet.maps };
  };
  const drawing = { section: null, detail: null, notes: [], sheet: 'a2', scale: 1, rings: true };
  let b = build(drawing);
  const made = AU.autoMarks(drawing, b.maps, b.model, 'top');
  ok(made.added.length === 1 && drawing.marks[0].kind === 'boltCircle', 'four holes in a square: one bolt circle');
  const read = P.readDrawing(drawing);
  ok(read.rings === true && read.marks[0].kind === 'boltCircle' && JSON.stringify(read.marks[0].refs) === JSON.stringify(drawing.marks[0].refs), 'the file keeps the mark and the setting');
  for (const p of hs.entities.filter((q) => q.type === 'point' && q.id !== 'O')) { p.x = 40 + (p.x - 40) * 1.25; p.y = 40 + (p.y - 40) * 1.25; }
  b = build(drawing);
  F.acceptPart(drawing, b.data, b.model, b.maps);
  ok(Math.abs(drawing.marks[0].refs[0].r - 25 * Math.SQRT2) < 1e-4 && !b.sheet.marks[0].lost, 'holes moved out: Update drawing takes the new circle');
  hs.entities.find((q) => q.type === 'point' && q.id !== 'O').x += 3;
  b = build(drawing);
  ok(b.sheet.marks[0].lost, 'one hole off the circle: flagged, not redrawn through three');
  hole.suppressed = true;
  b = build(drawing);
  ok(b.sheet.marks[0].lost && b.sheet.marks[0].segs.length > 72, 'the holes suppressed: kept where it was and flagged');
  DM.removeView(drawing, 'top');
  ok(!drawing.marks, 'the mark goes with its view');
}

/** MW.188: ordinate dimensions placed by hand. */
export async function runDrawOrdinateTests({ ok, section, M }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
  const DM = await import(DEV + 'drawing-model.js'), A = await import(DEV + 'drawing-anchors.js'), DD = await import(DEV + 'drawing-dims.js'), O = await import(DEV + 'drawing-ordinate.js'), F = await import(DEV + 'drawing-follow.js'), G = await import(DEV + 'gdt.js');
  const { solveSketch } = await import(DEV + 'solver.js');
  const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const date = new Date('2026-12-07T00:00:00Z');
  const part = P.newPart('Ordinate plate'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [120, 80]); solveSketch(sk);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  const a = S.newSketch();
  const holes = [[15, 20], [40, 30], [40.8, 55], [100, 40]];
  const pts = holes.map(([x, y]) => S.addPoint(a, x, y));
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
  P.addFeature(part, 'hole', { sketch: s2.id, d: 4, through: true });
  const build = (drawing) => {
    const regen = K.regenerate(part, M), data = D.meshViews(regen.mesh, { M, drawing });
    const model = DD.dimModel(part, regen, D.partHoles(part, regen));
    const sheet = D.composeSheets(data, { name: 'Test', date, drawing, annotate: G.annotationGeometry, model })[0];
    return { regen, data, model, sheet };
  };
  const drawing = { section: null, detail: null, notes: [], sheet: 'a2', scale: 1 };
  let b = build(drawing);
  const pick = (u, v) => A.stored(A.pickAnchor(A.viewCandidates(b.model.ix, b.sheet.maps.top.basis), [u, v], 0.4, ['point']).anchor);

  section('MW.188 drawings: ordinate dimensions, values and layout');
  const origin = pick(0, 0);
  const plainText = P.toJSON(part);
  const across = DD.addOrdinate(drawing, { view: 'top', axis: 'x', origin, side: -1, offset: 14 });
  for (const q of [pick(15, 20), pick(40, 30), pick(40.8, 55), pick(100, 40), pick(120, 0)]) DD.addOrdPoint(drawing, across, q);
  const up = DD.addOrdinate(drawing, { view: 'top', axis: 'y', origin, side: -1, offset: 12 });
  for (const q of [pick(15, 20), pick(40.8, 55), pick(0, 80)]) DD.addOrdPoint(drawing, up, q);
  b = build(drawing);
  const of = (id, sheet = b.sheet) => sheet.ordinates.find((q) => q.id === id);
  const words = (id, sheet) => of(id, sheet).numbers.map((q) => q.text).join(' ');
  ok(words(across) === '0 15 40 40.8 100 120' && !of(across).lost, 'across: ' + words(across));
  ok([0, 15, 40, 40.8, 100, 120].every((v, i) => near(of(across).numbers[i].value, v, 1e-4)), 'the values are the distances from the origin');
  ok(words(up) === '0 20 55 80', 'up: ' + words(up));
  const map = b.sheet.maps.top, ns = of(across).numbers;
  ok(near(of(across).row, map.y - 14, 1e-9) && near(of(up).row, map.x - 12, 1e-9), 'each row sits its offset from the view\'s edge');
  ok(near(ns[1].at, map.toSheet(15, 0)[0], 1e-9) && ns[1].shift === 0, 'a number with room stands under its point');
  ok(ns[3].at - ns[2].at >= O.ORD_GAP - 1e-9 && ns[2].shift < 0 && ns[3].shift > 0 && near(ns[2].shift + ns[3].shift, 0), `40 and 40.8 are moved apart evenly (${ns[2].shift.toFixed(3)}, ${ns[3].shift.toFixed(3)})`);
  ok(ns.every((p, i) => ns.slice(i + 1).every((q) => p.box[2] <= q.box[0] + 1e-9 || q.box[2] <= p.box[0] + 1e-9)), 'no number lies on another');
  ok(b.sheet.texts.some((t) => t.text === '40.8' && t.rot === 90) && b.sheet.texts.some((t) => t.text === '55' && !t.rot), 'across reads upward, up reads level');
  ok(O.spread([{ at: 0 }, { at: 1 }, { at: 2 }], 3).join() === '-2,1,4', 'three crowded places spread about their middle');
  ok(O.spread([{ at: 0, fixed: 1 }, { at: 2 }], 3).map((v) => Math.round(v * 1e3) / 1e3).join() === '1,4', 'a dragged number stays and its neighbor makes room');

  section('MW.188 drawings: ordinate numbers at 1:2 and in inches');
  const half = build({ ...clone(drawing), scale: 0.5 });
  const hm = half.sheet.maps.top;
  ok(words(across, half.sheet) === '0 15 40 40.8 100 120', 'at 1:2 the numbers are still the true sizes');
  ok(near(of(across, half.sheet).numbers[4].at - of(across, half.sheet).numbers[0].at, 50, 1e-6) && near(of(across, half.sheet).numbers[5].at - hm.toSheet(120, 0)[0], 0, 1e-9), 'and the places are at half scale');
  const inch = build({ ...clone(drawing), units: { unit: 'in' } });
  ok(of(across, inch.sheet).numbers[5].text === '4.724', 'in inches 120 mm reads 4.724 (' + of(across, inch.sheet).numbers[5].text + ')');
  const dec = clone(drawing); DD.ordById(dec, across).dec = 2;
  ok(words(across, build(dec).sheet) === '0.00 15.00 40.00 40.80 100.00 120.00', 'decimals of the series');

  section('MW.188 drawings: dragged and deleted numbers');
  const moved = clone(drawing);
  DD.ordById(moved, across).jog = { 4: 6, 2: -5 };
  let mb = build(moved);
  ok(near(of(across, mb.sheet).numbers[4].shift, 6, 1e-6) && near(of(across, mb.sheet).numbers[2].shift, -5, 1e-6), 'a dragged number keeps its own shift');
  DD.removeOrdPoint(moved, across, 2);
  ok(JSON.stringify(DD.ordById(moved, across).jog) === '{"3":6}' && DD.ordById(moved, across).points.length === 4, 'deleting one number takes its shift and keeps the others with their points');
  ok(words(across, build(moved).sheet) === '0 15 40.8 100 120', 'one number deleted: ' + words(across, build(moved).sheet));

  section('MW.188 drawings: ordinate dimensions follow the part, lost references, the file');
  part.drawing = clone(drawing); part.drawing.stamp = F.stampOf(part.drawing, b.data);
  const text = P.toJSON(part);
  ok(JSON.parse(text).version === 25, 'a part with ordinate dimensions says version ' + JSON.parse(text).version);
  const back = P.readPart(text);
  ok(JSON.stringify(back.drawing.ordinates) === JSON.stringify(part.drawing.ordinates), 'read and written: the same series');
  const once = P.toJSON(P.readPart(plainText));
  ok(!once.includes('ordinates') && P.toJSON(P.readPart(once)) === once && JSON.parse(once).version < 25, 'a file without them saves to the same text, with no new fields');
  const bad = (change) => { const d = JSON.parse(text); change(d.drawing.ordinates[0]); try { P.readPart(JSON.stringify(d)); return false; } catch { return true; } };
  ok(bad((q) => { q.axis = 'z'; }) && bad((q) => { q.side = 0; }) && bad((q) => { q.offset = -1; }) && bad((q) => { q.origin = { k: 'zz' }; }) && bad((q) => { q.points = 'x'; }) && bad((q) => { q.jog = { 99: 1 }; }) && bad((q) => { q.jog = { 1: 'a' }; }) && bad((q) => { q.view = '../x'; }), 'a bad series is refused');
  const hole = sk && part.features.find((f) => f.id === s2.id).sketch.entities.find((e) => e.id === (pts[0].id || pts[0]));
  hole.x = 20;
  b = build(part.drawing);
  ok(words(across, b.sheet) === '0 20 40 40.8 100 120' && !of(across, b.sheet).lost, 'the hole at 15 moved to 20: ' + words(across, b.sheet));
  F.acceptPart(part.drawing, b.data, b.model, b.sheet.maps);
  ok(near(DD.ordById(part.drawing, across).points[0].o[0], 20, 1e-3), 'Update drawing takes the new place');
  const gone = clone(part.drawing);
  DD.ordById(gone, across).points[1] = { ...DD.ordById(gone, across).points[1], faces: ['f99.a', 'f99.b'] };
  const gb = build(gone);
  ok(of(across, gb.sheet).lost && of(across, gb.sheet).numbers[2].text === '40 (?)' && of(across, gb.sheet).numbers.filter((q) => q.lost).length === 1, 'a point whose edge is gone is flagged: ' + words(across, gb.sheet));
  const probs = F.checkDrawing({ drawing: gone, data: gb.data, model: gb.model, sheets: [gb.sheet] });
  ok(probs.some((p) => p.kind === 'ord_lost' && p.id === across && p.text === '40 (?)'), 'Check drawing lists it');
  DM.removeView(gone, 'top');
  ok(!gone.ordinates, 'the series goes with its view');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  let oc = null;
  if (!process.argv.includes('--no-exact')) {
    try {
      const dir = path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current');
      const { default: load } = await import(path.join(dir, 'replicad_single.js'));
      oc = await load({ locateFile: (f) => path.join(dir, f), print: () => {}, printErr: () => {} });
    } catch (e) { console.log('  (no OpenCascade: ' + e.message + ')'); }
  }
  await runDrawDimTests({ ok, section, oc });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runDrawUnitTests({ ok, section, M });
  await runDrawRingTests({ ok, section, M });
  await runDrawOrdinateTests({ ok, section, M });
  await (await import('./test-mw1109-dims.mjs')).runMW1109Tests({ ok, section, M });   // 0.16 MW.1109
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
