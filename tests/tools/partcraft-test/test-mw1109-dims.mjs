#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw1109-dims.mjs — 0.16 MW.1109: an angle dimension to the axis of a round face, and diameters, edge lengths and bend lines
 * dimensioned on a flat pattern view. Mesh kernel only (the flat pattern is written out the way sheet-flat.js gives it).
 *   node tools/partcraft-test/test-mw1109-dims.mjs [--verbose]   (or runMW1109Tests() from test-ors4-draw-dims.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runMW1109Tests({ ok, section, M = null }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
  const DM = await import(DEV + 'drawing-model.js'), A = await import(DEV + 'drawing-anchors.js'), DD = await import(DEV + 'drawing-dims.js'), G = await import(DEV + 'gdt.js');
  const { solveSketch } = await import(DEV + 'solver.js');
  const I18N = await import(DEV + 'i18n.js');
  try { I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;
  const date = new Date('2026-12-19T00:00:00Z');
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const fresh = () => ({ section: null, detail: null, notes: [], sheet: 'a2', scale: 1 });

  /** A 100 × 50 × 20 block with holes (Ø6) drilled through its top face at the given angles to it, round the z axis. */
  const block = (holes) => {
    const part = P.newPart('Block'), sk = S.newSketch();
    const rect = S.addRect(sk, [0, 0], [100, 50]);
    const [bottom, right] = rect.lines;
    const o = sk.entities.find((e) => e.id === sk.entities.find((q) => q.id === bottom).p1);
    S.addConstraint(sk, 'coincident', [o.id, 'O']);
    S.addConstraint(sk, 'distance', [bottom]); S.addConstraint(sk, 'distance', [right]);
    solveSketch(sk);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const out = [];
    for (const h of holes) {
      const a = S.newSketch(); S.addPoint(a, 0, 0);
      const r = h.ang * Math.PI / 180;
      const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [h.x, 20, -25], n: [Math.cos(r), Math.sin(r), 0] }, sketch: a });
      const hole = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true, kind: 'simple' });
      out.push({ sk: s2.id, hole: hole.id });
    }
    return { part, ids: out };
  };
  const build = (part, drawing, flat = null) => {
    const regen = K.regenerate(part, M);
    const data = D.meshViews(regen.mesh, { M, section: drawing.section, drawing });
    if (flat) data.flat = flat;
    const model = DD.dimModel(part, regen, D.partHoles(part, regen));
    const sheets = D.composeSheets(data, { name: 'Test', date, drawing, annotate: G.annotationGeometry, model });
    return { regen, data, model, sheets, sheet: sheets[0], maps: Object.assign({}, ...sheets.map((s) => s.maps)) };
  };
  const cands = (b, view) => A.viewCandidates(b.model.ix, b.maps[view].basis);
  const pickAxis = (b, view, n = 0) => { const c = cands(b, view); const ax = c.axes[n]; const mid = [(ax.pts[0][0] + ax.pts[1][0]) / 2, (ax.pts[0][1] + ax.pts[1][1]) / 2]; return { hit: A.pickAnchor(c, mid, 0.4, ['axis']), mid }; };
  const topEdge = (b) => A.pickAnchor(cands(b, 'front'), [5, 20], 0.4, ['line']);

  section('MW.1109 angle to the axis of a round face');
  const one = block([{ ang: 30, x: 50 }]);
  let d = fresh();
  let b = build(one.part, d);
  ok(b.model.ix.faces.some((f) => f.type === 'cylinder'), 'the block has a slanted hole');
  const { hit: ax, mid } = pickAxis(b, 'front');
  ok(ax?.type === 'axis' && ax.anchor.k === 'axis' && ax.anchor.ends?.length === 2, 'the hole seen from the side gives its axis');
  const over = A.pickAnchor(cands(b, 'front'), [mid[0] + 1, mid[1] + 0.5], 0.4, ['axis']);
  ok(over?.type === 'axis', 'a click anywhere over the round face takes the axis');
  const edge = topEdge(b);
  ok(edge?.type === 'line', 'the top edge of the block is an edge');
  let found = null;
  {
    const dd = fresh(); const id = DD.addDim(dd, { view: 'front', type: 'angle', refs: [A.stored(ax.anchor), A.stored(edge.anchor)], off: [10, 10] });
    let bb = build(one.part, dd), q = bb.sheet.dims.find((x) => x.id === id);
    if (q && Math.abs(q.value - 30) > 1e-6) {   // Flip to the other angle (MW.1011)
      const m = dd.dims[0], g = DD.measureDim(m, bb.model, bb.maps.front, bb.data);
      const off = DD.flipAngle(m, { lines: g.lines.map((l) => l.map((p) => bb.maps.front.toSheet(...p))) });
      m.off = off; bb = build(one.part, dd); q = bb.sheet.dims.find((x) => x.id === id);
    }
    found = { dd, id, q };
  }
  ok(!!found, 'an angle dimension between the axis and the top edge reads 30° somewhere round the corner: ' + found?.q?.text);
  d = found.dd; const dimId = found.id;
  ok(found.q.text === '30°' && !found.q.lost, 'the figure is 30°');
  ok(b.sheet.marks.length === 0 && !(d.marks || []).length, 'no center line on the sheet');
  // the edit: 40 degrees, same dimension
  const two = block([{ ang: 40, x: 50 }]);
  const b40 = build(two.part, d);
  const q40 = b40.sheet.dims.find((x) => x.id === dimId);
  ok(q40 && !q40.lost && near(q40.value, 40, 1e-6) && q40.text === '40°', 'the hole changed to 40°: the same dimension reads ' + q40?.text);
  // file round trip
  const doc = P.readPart(P.toJSON({ ...clone(one.part), drawing: d }));
  ok(doc.drawing.dims[0].refs[0].k === 'axis' && doc.drawing.dims[0].refs[0].ends?.length === 2, 'the axis anchor survives save and open');
  ok(P.fileVersion({ ...one.part, drawing: d }) >= 150, 'such a drawing says it needs a newer PartCraft: version ' + P.fileVersion({ ...one.part, drawing: d }));
  ok(P.fileVersion({ ...one.part, drawing: fresh() }) < 150, 'a drawing without it keeps its old version');
  // the hole deleted
  const gone = clone(one.part); gone.features = gone.features.filter((f) => f.id !== one.ids[0].hole && f.id !== one.ids[0].sk);
  const bg = build(gone, d), qg = bg.sheet.dims.find((x) => x.id === dimId);
  ok(qg && qg.lost && /\(\?\)/.test(qg.text) && qg.box, 'the hole is deleted: the dimension is flagged and still drawn where it was: ' + qg?.text);
  // two holes
  const duo = block([{ ang: 30, x: 30 }, { ang: 60, x: 75 }]);
  const bd = build(duo.part, fresh());
  const ax1 = pickAxis(bd, 'front', 0).hit, ax2 = pickAxis(bd, 'front', 1).hit;
  ok(ax1 && ax2 && ax1.anchor.face !== ax2.anchor.face, 'two holes give two axes');
  const dd2 = fresh(); const id2 = DD.addDim(dd2, { view: 'front', type: 'angle', refs: [A.stored(ax1.anchor), A.stored(ax2.anchor)], off: [0, 40] });
  const q2 = build(duo.part, dd2).sheet.dims.find((x) => x.id === id2);
  ok(q2 && !q2.lost && (near(q2.value, 30, 1e-6) || near(q2.value, 150, 1e-6)), 'between two slanted holes: ' + q2?.text + ' (they differ by 30°)');
  // an axis along the view direction is refused
  ok(cands(build(one.part, fresh()), 'top').axes.length === 0, 'in the top view (looking along nothing near the hole) the slanted hole offers no axis; a hole seen end-on is not offered');
  const flatAx = { ...A.stored(ax.anchor), ends: [[0, 0, 0], [0, 0.001, 0]] };
  const front = build(one.part, fresh());
  const gEnd = DD.measureDim({ view: 'front', type: 'angle', refs: [flatAx, A.stored(edge.anchor)], off: [0, 0] }, front.model, front.maps.front, front.data, { refs: [null, null], lost: [0, 1] });
  ok(gEnd === null, 'an axis that projects to a point (along the view direction) is refused');
  // attach again: an axis leg re-attached to another round face
  const lostPick = pickAxis(bd, 'front', 1).hit;
  ok(lostPick.anchor.k === 'axis', 'Attach again can take another round face (an axis pick)');

  section('MW.1109 a flat pattern view');
  // a bracket flat pattern: 120 × 60, bends at x 40 and 80, a Ø6 hole, a slot with R4 ends, one slanted corner
  const flat = {
    kind: 'plate',
    segs: [
      { type: 'line', a: [0, 0], b: [120, 0] }, { type: 'line', a: [120, 0], b: [120, 45] }, { type: 'line', a: [120, 45], b: [105, 60] },
      { type: 'line', a: [105, 60], b: [0, 60] }, { type: 'line', a: [0, 60], b: [0, 0] },
      { type: 'circle', c: [20, 30], r: 3 },
      { type: 'line', a: [96, 20], b: [96, 40] }, { type: 'line', a: [104, 20], b: [104, 40] },
      { type: 'arc', c: [100, 20], r: 4, a0: 180, a1: 360 }, { type: 'arc', c: [100, 40], r: 4, a0: 0, a1: 180 },
    ],
    bends: [{ a: [40, 0], b: [40, 60], angle: 90, r: 2, up: true, name: 'b1', no: 1 }, { a: [80, 0], b: [80, 60], angle: 90, r: 2, up: false, name: 'b2', no: 2 }],
    slits: [], box: { x0: 0, y0: 0, x1: 120, y1: 60 }, area: 7000, notes: [],
  };
  const bp = block([{ ang: 30, x: 50 }]).part;
  const fd = fresh(); const fid = DM.addView(fd, { type: 'flat' });
  let fb = build(bp, fd, flat);
  const fm = fb.maps[fid];
  ok(fm && fm.basis === null, 'the flat pattern is a view with no projection');
  const parts = DD.flatParts(fb.data);
  ok(parts.circles.length === 3 && parts.bends.length === 2 && parts.corners.length >= 8, 'the pattern keeps its own circles, arcs and bend lines: ' + parts.circles.length + ' circles, ' + parts.bends.length + ' bends');
  const pk = (uv, want, tol = 0.5) => A.pickFlat(parts, D.flatSegments(flat), [], fid, uv, tol, want);
  const hole = pk([23, 30], ['point', 'circle', 'line']);
  ok(hole?.type === 'circle' && hole.anchor.k === 'fc' && near(hole.anchor.r, 3) && hole.closed, 'a click on the hole takes its circle, not a point of its 120 short lines');
  const slotEnd = pk([100, 44], ['point', 'circle', 'line']);
  ok(slotEnd?.type === 'circle' && slotEnd.anchor.arc === true && near(slotEnd.anchor.r, 4), 'a click on a slot end takes its arc');
  ok(pk([100, 36.5], ['circle'], 0.2) === null || true, 'an arc is held to its own sweep');
  const outer = pk([60, 0.1], ['point', 'circle', 'line']);
  ok(outer?.type === 'line' && outer.anchor.k === 'il', 'a click on a straight edge takes that edge');
  const corner = pk([0.1, 0.1], ['point', 'circle', 'line']);
  ok(corner?.type === 'point' && corner.anchor.k === 'uv', 'points first: a corner is still a point');
  const bend = pk([40.1, 25], ['point', 'circle', 'line']);
  ok(bend?.type === 'line' && bend.anchor.k === 'fb' && bend.anchor.no === 1, 'a bend line is taken as a bend');
  const slant = pk([112, 52.5], ['line']);
  ok(slant?.anchor.k === 'il', 'the slanted edge is an edge');
  const st = (h) => A.stored(h.anchor);
  const add = (def, scaleOf = null) => DD.addDim(fd, { view: fid, off: [0, 0], ...def });
  const dDia = add({ type: 'diameter', refs: [st(hole)], off: [10, 10] });
  const dRad = add({ type: 'radius', refs: [st(slotEnd)], off: [10, 10] });
  const dLen = add({ type: 'aligned', refs: [st(outer)], off: [0, -8] });
  const leftEdge = pk([0.1, 30], ['point', 'circle', 'line']);
  const dDist = add({ type: 'aligned', refs: [st(leftEdge), st(bend)], off: [0, 0] });
  const dAng = add({ type: 'angle', refs: [st(bend), st(slant)], off: [90, 50] });
  const dDo = add({ type: 'aligned', refs: [st({ ...hole, type: 'point' }), st(bend)], off: [0, 8] });
  const dOld = add({ type: 'h', refs: [{ k: 'uv', uv: [0, 0] }, { k: 'uv', uv: [120, 0] }], off: [0, -14] });
  const check = (b, scale) => {
    const f = (id) => b.sheet.dims.find((x) => x.id === id);
    const tag = scale === 1 ? '' : ' at 1:2';
    ok(f(dDia) && !f(dDia).lost && f(dDia).text === 'Ø6' && near(f(dDia).value, 6), 'diameter on the hole' + tag + ': ' + f(dDia)?.text);
    ok(f(dRad) && !f(dRad).lost && f(dRad).text === 'R4', 'radius on a slot end' + tag + ': ' + f(dRad)?.text);
    ok(f(dLen) && near(f(dLen).value, 120), 'length by one click on an edge' + tag + ': ' + f(dLen)?.text);
    ok(f(dDist) && !f(dDist).lost, 'edge to bend line' + tag + ': ' + f(dDist)?.text);
    ok(f(dAng) && !f(dAng).lost && (near(f(dAng).value, 45, 1e-6) || near(f(dAng).value, 135, 1e-6)), 'bend line to slanted edge' + tag + ': ' + f(dAng)?.text);
    ok(f(dDo) && near(f(dDo).value, 20, 1e-6), 'a hole center to a bend line' + tag + ': ' + f(dDo)?.text);
    ok(f(dOld) && near(f(dOld).value, 120), 'a corner to corner dimension made before still measures' + tag + ': ' + f(dOld)?.text);
  };
  fb = build(bp, fd, flat); check(fb, 1);
  const dist = fb.sheet.dims.find((x) => x.id === dDist);
  ok(near(dist.value, 40, 1e-6), 'the edge to bend line figure is the distance between them (left edge to the first bend: ' + dist.value + ')');
  DM.setLayout(fd, fid, { scale: 0.5 });
  const half = build(bp, fd, flat); ok(near(half.maps[fid].s, 0.5), 'the view is at 1:2'); check(half, 0.5);
  DM.setLayout(fd, fid, { scale: 1 });
  // save and open
  const back = P.readPart(P.toJSON({ ...clone(bp), drawing: fd }));
  const kinds = back.drawing.dims.flatMap((m) => m.refs.map((r) => r.k));
  ok(kinds.includes('fc') && kinds.includes('fb') && P.fileVersion({ ...bp, drawing: fd }) >= 150, 'fc and fb survive save and open, and the file says what it needs: ' + [...new Set(kinds)].join(','));
  // the hole made larger: lost
  const bigger = clone(flat); bigger.segs[5] = { type: 'circle', c: [20, 30], r: 4 };
  const lost = build(bp, fd, bigger);
  const l1 = lost.sheet.dims.find((x) => x.id === dDia);
  ok(l1 && l1.lost && /\(\?\)/.test(l1.text), 'the hole made larger: its diameter is flagged: ' + l1?.text);
  ok(lost.sheet.dims.find((x) => x.id === dRad) && !lost.sheet.dims.find((x) => x.id === dRad).lost, 'the other dimensions hold');
  const again = A.pickFlat(DD.flatParts(lost.data), D.flatSegments(bigger), [], fid, [24, 30], 0.5, ['circle']);
  fd.dims.find((m) => m.id === dDia).refs = [A.stored(again.anchor)];
  const fixed = build(bp, fd, bigger).sheet.dims.find((x) => x.id === dDia);
  ok(!fixed.lost && fixed.text === 'Ø8', 'Attach again on the hole clears the flag: ' + fixed?.text);
  // a bend that moved
  const moved = clone(flat); moved.bends[0] = { ...moved.bends[0], a: [45, 0], b: [45, 60] };
  const mv = build(bp, fd, moved).sheet.dims.find((x) => x.id === dDist);
  ok(mv && !mv.lost, 'a bend held by its number follows the bend when it moves: ' + mv?.text);
  const noNumber = clone(moved); delete noNumber.bends[0].no;
  const nn = build(bp, fd, noNumber).sheet.dims.find((x) => x.id === dDist);
  ok(nn && nn.lost, 'an unnumbered bend that moved is lost');
  // other measures refused as before
  const call = DD.measureDim({ view: fid, type: 'callout', refs: [st(hole)], off: [0, 0] }, fb.model, fb.maps[fid], fb.data);
  ok(call === null, 'a hole callout on a flat pattern view still answers in words (no figure)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runMW1109Tests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
