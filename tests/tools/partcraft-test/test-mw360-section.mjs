// MW.360 lanes 1-3 (maths side): faces, vertices, planes/axes/points, the cut of a mesh by the sketch plane, the outline of a body,
// follow on change and the broken mark. Known shapes against formulas.
import assert from 'node:assert';
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js'), T = await import(DEV + 'sketch-tools.js'), F = await import(DEV + 'sketch-follow.js'), X = await import(DEV + 'sketch-section.js'), FA = await import(DEV + 'face-actions.js');
const frame = (o, x, y, n) => ({ o, x, y, n });
// ---- meshes: a cone / cylinder standing on z = 0 (n sides, a fan cap at the base and, for the cylinder, at the top)
function solid(r, h, n, apex) {
  const P = [0, 0, 0], I = [];
  for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; P.push(r * Math.cos(a), r * Math.sin(a), 0); }
  const top = P.length / 3;
  if (apex) P.push(0, 0, h); else { P.push(0, 0, h); for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; P.push(r * Math.cos(a), r * Math.sin(a), h); } }
  for (let i = 0; i < n; i++) {
    const a = 1 + i, b = 1 + (i + 1) % n;
    I.push(0, b, a);
    if (apex) I.push(a, b, top);
    else { const c = top + 1 + i, d = top + 1 + (i + 1) % n; I.push(a, b, d, a, d, c, top, c, d); }
  }
  return { positions: Float32Array.from(P), indices: Uint32Array.from(I) };
}
const cone = (r, h) => solid(r, h, 64, true), cyl = (r, h) => solid(r, h, 64, false);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const len = (g) => Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);

// ---- cone cut by a plane through its axis (y = 0): two lines and the base line
{
  const r = 10, h = 20, m = cone(r, h), fr = frame([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
  const sk = S.newSketch(), res = T.addIntersect(sk, fr, m);
  const lines = sk.entities.filter((e) => e.type === 'line');
  assert.equal(res.count, 3, 'three curves'); assert.equal(lines.length, 3);
  const L = lines.map((e) => { const a = S.pointXY(sk, e.p1), b = S.pointXY(sk, e.p2); return len({ a, b }); }).sort((p, q) => p - q);
  near(L[0], 2 * r, 1e-4, 'base'); near(L[1], Math.hypot(r, h), 1e-4, 'slant'); near(L[2], Math.hypot(r, h), 1e-4, 'slant');
  const loops = S.profile(sk, 64); assert.ok(!loops.error, 'closed: ' + loops.error);
  near(Math.abs(S.loopArea(loops.loops[0])), r * h, 1e-3, 'area r*h');
  console.log('cone through its axis: 2 slants + base, area', r * h);
}
// ---- cone cut by a tilted plane: one closed curve, an ellipse; Extrude's profile accepts it
{
  const m = cone(10, 20), tilt = Math.atan(0.3), n = [Math.sin(tilt), 0, Math.cos(tilt)];   // cuts the cone below the apex, all round
  const x = [Math.cos(tilt), 0, -Math.sin(tilt)], fr = frame([0, 0, 8], x, [0, 1, 0], n);
  const sk = S.newSketch(), res = T.addIntersect(sk, fr, m);
  assert.equal(res.count, 1); const sp = sk.entities.find((e) => e.type === 'spline'); assert.ok(sp && sp.closed, 'a closed spline');
  assert.ok(res.err < 0.02, 'error ' + res.err);
  const p = S.profile(sk, 64); assert.ok(!p.error && p.loops.length === 1, 'profile ok');
  // area against the chain polygon itself
  const ch = X.cutMesh(m, fr)[0].pts; near(Math.abs(S.loopArea(p.loops[0])), Math.abs(S.loopArea(ch)), 0.01 * Math.abs(S.loopArea(ch)), 'ellipse area');
  console.log('tilted cut: closed spline, err', res.err.toExponential(2));
}
// ---- cut of a cylinder by a plane across it: a circle; its radius and centre
{
  const sk = S.newSketch(), fr = frame([0, 0, 5], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  T.addIntersect(sk, fr, cyl(7, 20));
  const c = sk.entities.find((e) => e.type === 'circle'); assert.ok(c, 'a circle'); near(c.r, 7, 0.01, 'radius (facet size)');
}
// ---- the plane misses the body
assert.throws(() => T.addIntersect(S.newSketch(), frame([0, 0, 99], [1, 0, 0], [0, 1, 0], [0, 0, 1]), cyl(7, 20)));
// ---- outline of a cylinder seen from the side: a rectangle 2r by h
{
  const r = 7, h = 20, fr = frame([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
  const sk = S.newSketch(), res = T.addOutline(sk, fr, cyl(r, h));
  const lines = sk.entities.filter((e) => e.type === 'line');
  assert.equal(lines.length, 4, 'four sides, got ' + res.count);
  const p = S.profile(sk, 64); assert.ok(!p.error, p.error); near(Math.abs(S.loopArea(p.loops[0])), 2 * r * h, 1e-3, 'rectangle area');
  console.log('cylinder outline: rectangle', 2 * r, 'x', h);
}
// ---- outline of a cone seen along its axis: a circle
{
  const sk = S.newSketch(); T.addOutline(sk, frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]), cone(10, 20));
  const c = sk.entities.find((e) => e.type === 'circle'); assert.ok(c); near(c.r, 10, 1e-3, 'outline circle');
}
// ---- follow: the cone gets taller; the cut moves; a plane that misses marks the curves broken
{
  const fr = frame([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
  const sk = S.newSketch(); T.addIntersect(sk, fr, cone(10, 20));
  const r1 = X.followGroups(sk, fr, cone(10, 30)); assert.equal(r1.lost.length, 0); assert.ok(r1.moved >= 2);
  const tops = sk.entities.filter((e) => e.type === 'line').map((e) => Math.max(S.pointXY(sk, e.p1)[1], S.pointXY(sk, e.p2)[1]));
  near(Math.max(...tops), 30, 1e-3, 'apex followed');
  const r2 = X.followGroups(sk, frame([0, 50, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0]), cone(10, 30));
  assert.equal(r2.lost.length, 3); assert.ok(sk.entities.filter((e) => e.broken).length === 3, 'marked broken');
  // and comes back when the part meets the plane again
  const r3 = X.followGroups(sk, fr, cone(10, 30)); assert.equal(r3.lost.length, 0); assert.ok(!sk.entities.some((e) => e.broken));
  // saved and read back
  const back = S.readSketch(JSON.parse(JSON.stringify(sk))); assert.ok(back.entities.filter((e) => e.cut).length === 3, 'cut group kept in the file');
  console.log('follow, broken, back, saved: ok');
}
// ---- planes, axes, points
{
  const fr = frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const sk = S.newSketch();
  // a plane square to the sketch: x = 5 (normal along x) is the vertical line x = 5
  const pl = T.projectRef(sk, fr, { kind: 'plane', frame: { o: [5, 0, 0], n: [1, 0, 0] } }, { kind: 'plane', feature: 'pl1' });
  const L = S.byId(sk, pl.made[0]); const a = S.pointXY(sk, L.p1), b = S.pointXY(sk, L.p2);
  near(a[0], 5, 1e-9, 'plane line x'); near(b[0], 5, 1e-9, 'plane line x'); assert.ok(L.construction && L.endless);
  assert.throws(() => T.projectRef(sk, fr, { kind: 'plane', frame: { o: [0, 0, 0], n: [0, 0, 1] } }), /./, 'a plane parallel to the sketch does not project');
  const ax = T.projectRef(sk, fr, { kind: 'axis', o: [2, 3, 4], d: [1, 0, 0] }, { kind: 'axis', feature: 'ax1' });
  const A = S.byId(sk, ax.made[0]); near(S.pointXY(sk, A.p1)[1], 3, 1e-9, 'axis line y'); near(S.pointXY(sk, A.p2)[1], 3, 1e-9, 'axis line y');
  const along = T.projectRef(sk, fr, { kind: 'axis', o: [2, 3, 4], d: [0, 0, 2] }); assert.equal(S.byId(sk, along.made[0]).type, 'point');
  const pt = T.projectRef(sk, fr, { kind: 'point', p: [7, 8, 9] }, { kind: 'point', feature: 'pt1' }); assert.deepEqual([S.byId(sk, pt.made[0]).x, S.byId(sk, pt.made[0]).y], [7, 8]);
  // follow: the plane moves to x = 9, the axis to y = 6, the point to (1, 1); a feature that is gone is broken
  const rg = new Map([['pl1', { kind: 'plane', frame: { o: [9, 0, 0], n: [1, 0, 0] } }], ['ax1', { kind: 'axis', o: [2, 6, 4], d: [1, 0, 0] }], ['pt1', { kind: 'point', p: [1, 1, 5] }]]);
  const r = X.followRefs(sk, fr, rg); assert.equal(r.lost.length, 0); near(S.pointXY(sk, L.p1)[0], 9, 1e-9, 'plane followed'); near(S.pointXY(sk, A.p1)[1], 6, 1e-9, 'axis followed'); assert.deepEqual([S.byId(sk, pt.made[0]).x, S.byId(sk, pt.made[0]).y], [1, 1]);
  rg.delete('pl1'); const r2 = X.followRefs(sk, fr, rg); assert.deepEqual(r2.lost, [L.id]); assert.ok(L.broken); near(S.pointXY(sk, L.p1)[0], 9, 1e-9, 'broken one stays');
  const back = S.readSketch(JSON.parse(JSON.stringify(sk))); assert.ok(back.entities.find((e) => e.id === L.id).broken && back.entities.find((e) => e.id === L.id).src.feature === 'pl1', 'src + broken in the file');
  console.log('plane, axis, point: ok');
}
// ---- vertex of an edge follows its edge; face edges all come in
{
  const fr = frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const edges = [
    { type: 'line', a: [0, 0, 3], b: [10, 0, 3], at: [5, 0, 3], faces: ['f1.top', 'f2.s'] },
    { type: 'line', a: [10, 0, 3], b: [10, 6, 3], at: [10, 3, 3], faces: ['f1.top', 'f3.s'] },
    { type: 'line', a: [10, 6, 0], b: [10, 0, 0], at: [10, 3, 0], faces: ['f1.bot', 'f3.s'] }];
  const sk = S.newSketch(), r = T.projectVertex(sk, fr, [10, 6, 3], edges); assert.ok(r.follows);
  const moved = edges.map((e) => ({ ...e, a: e.a.map((v, i) => (i === 1 ? v + 2 : v)), b: e.b.map((v, i) => (i === 1 ? v + 2 : v)), at: e.at.map((v, i) => (i === 1 ? v + 2 : v)) }));
  const f = F.followSketch(sk, fr, moved); assert.equal(f.lost.length, 0); assert.equal(S.byId(sk, r.made[0]).y, 8);
  const sk2 = S.newSketch(); assert.equal(FA.faceOutline(sk2, fr, edges, 'f1.top').made, 2, 'both top edges');
  // a reference edge: construction, follows, and is not part of a profile
  const sk3 = S.newSketch(); T.projectEdge(sk3, fr, edges[0], { construction: true }); assert.ok(sk3.entities.find((e) => e.type === 'line').construction);
  console.log('vertex follow, face edges, construction reference: ok');
}
// ---- a round edge the mesh kernel records as a curve (a hole's rim) projects as a circle, a half of it as an arc
{
  const fr = frame([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const mk = (n, a0, a1) => { const pts = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([30 + 5 * Math.cos(a), 20 + 5 * Math.sin(a), 4]); } return { type: 'curve', a: pts[0], b: pts[n], at: pts[n >> 1], pts, faces: ['f1.a', 'f2.b'] }; };
  const sk = S.newSketch(), r = T.projectEdge(sk, fr, mk(64, 0, 2 * Math.PI)); assert.equal(r.kind, 'circle');
  const c = sk.entities.find((e) => e.type === 'circle'); near(c.r, 5, 1e-6, 'rim radius'); assert.ok(r.follows);
  const sk2 = S.newSketch(); assert.equal(T.projectEdge(sk2, fr, mk(32, 0, Math.PI)).kind, 'arc');
  console.log('round curve edges: circle and arc');
}
console.log('MW360 section ok');
// ---- a D-shaped outline (three straight sides and a free-form top, tangent at the joins): lines and a spline, not one big spline
{
  const pts = [[0, 0]];
  for (let i = 1; i <= 20; i++) pts.push([60 * i / 20, 0]);
  for (let i = 1; i <= 20; i++) pts.push([60, 40 * i / 20]);
  for (let i = 1; i <= 40; i++) { const u = i / 40; pts.push([60 - 60 * u, 40 + 20 * Math.sin(Math.PI * u) * (1 + 0.2 * Math.cos(3 * u))]); }
  for (let i = 1; i < 20; i++) pts.push([0, 40 - 40 * i / 20]);
  const shapes = X.fitChains([{ pts: [...pts, pts[0]], closed: true }]);
  const kinds = shapes.map((g) => g.kind).join(',');
  assert.ok(shapes.filter((g) => g.kind === 'line').length >= 3 && shapes.some((g) => g.kind === 'spline'), 'D shape: ' + kinds);
  assert.ok(Math.max(...shapes.map((g) => g.err)) < 0.07, 'fit error ' + Math.max(...shapes.map((g) => g.err)));
  console.log('D outline fits as', kinds);
}
