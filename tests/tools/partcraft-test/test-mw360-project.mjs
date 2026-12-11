// MW.360 lane 1: free-form edges project as one fitted spline, with the largest error; follow keeps the point count.
import assert from 'node:assert';
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js'), T = await import(DEV + 'sketch-tools.js'), F = await import(DEV + 'sketch-follow.js');
const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
const mk = (f) => { const pts = []; for (let i = 0; i <= 64; i++) pts.push(f(i / 64)); return { type: 'curve', a: pts[0], b: pts[64], at: pts[32], pts, faces: ['f1.a', 'f2.b'] }; };
// half sine, 100 long, height 20, seen along z (z varies: the plane drops it)
const edge = mk((u) => [100 * u, 20 * Math.sin(Math.PI * u), 5 * u]);
const sk = S.newSketch(), r = T.projectEdge(sk, frame, edge);
assert.equal(r.kind, 'spline'); assert.ok(r.err < 0.1, 'error ' + r.err); assert.ok(r.follows);
const sp = sk.entities.find((e) => e.type === 'spline'); assert.ok(sp);
console.log('open spline: points', sp.pts.length, 'err', r.err.toExponential(2));
// worst distance from the true curve to the spline, independently
const poly = S.tessSpline(sk, sp, 32);
let worst = 0; for (let i = 0; i <= 400; i++) { const u = i / 400, q = [100 * u, 20 * Math.sin(Math.PI * u)]; let b = 1e9; for (let j = 1; j < poly.length; j++) { const a = poly[j - 1], c = poly[j], dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy, f = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)); b = Math.min(b, Math.hypot(q[0] - a[0] - dx * f, q[1] - a[1] - dy * f)); } worst = Math.max(worst, b); }
assert.ok(worst < 0.15, 'true error ' + worst);
// closed: an ellipse-like loop
const loop = mk((u) => [30 * Math.cos(2 * Math.PI * u), 12 * Math.sin(2 * Math.PI * u), 0]);
const sk2 = S.newSketch(), r2 = T.projectEdge(sk2, frame, loop);
assert.ok(sk2.entities.find((e) => e.type === 'spline').closed); assert.ok(r2.err < 0.1, 'closed err ' + r2.err);
// follow: the part changes (height 20 -> 30); the spline moves, same point count
const e2 = mk((u) => [100 * u, 30 * Math.sin(Math.PI * u), 5 * u]);
const before = sp.pts.length, res = F.followSketch(sk, frame, [e2]);
assert.equal(res.moved, 1); assert.equal(res.lost.length, 0); assert.equal(S.byId(sk, sk.entities.find((e) => e.type === 'spline').pts[Math.floor(before / 2)]) .y > 25, true);
// gone: edge missing keeps the curve and reports it
assert.equal(F.followSketch(sk, frame, []).lost.length, 1);
// a curve without samples is still refused in words
assert.throws(() => T.projectEdge(S.newSketch(), frame, { type: 'curve', a: [0, 0, 0], b: [1, 0, 0], at: [.5, 0, 0], faces: ['a', 'b'] }));
console.log('MW360 lane1 ok');
