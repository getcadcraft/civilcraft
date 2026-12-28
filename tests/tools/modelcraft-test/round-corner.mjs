/* SPDX-License-Identifier: Apache-2.0 */
/** round-corner.mjs — MW.1533 Round corner: known answers on solids. `node tools/modelcraft-test/round-corner.mjs` */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = process.env.MC_APP || path.join(root, 'public_html/assets/apps/modelcraft/dev');
const M = await import(path.join(APP, 'model.js'));
const R = await import(path.join(APP, 'round-corner.js'));
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; console.log('FAIL ' + what); } };
const MM3 = 1e9, mm = (p) => p.map((x) => x / 1000);

/** A prism: polygon (mm, counter-clockwise) stood h mm up, as one definition. */
function prism(poly, h) {
  const d = new M.Def(1, 'group', 'p');
  const n = poly.length, lo = poly.map((p) => M.vAdd(d, mm([p[0], p[1], 0]))), hi = poly.map((p) => M.vAdd(d, mm([p[0], p[1], h])));
  M.fAdd(d, [lo.slice().reverse()]);
  M.fAdd(d, [hi.slice()]);
  for (let i = 0; i < n; i++) M.fAdd(d, [[lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]]]);
  return d;
}
const cube = () => prism([[0, 0], [100, 0], [100, 100], [0, 100]], 100);
const at = (d, p) => [...d.verts].find(([, q]) => M.findVert(d, mm(p)) !== null && Math.hypot(q[0] - p[0] / 1000, q[1] - p[1] / 1000, q[2] - p[2] / 1000) < 1e-6)[0];
const edge = (d, p, q) => M.edgeBetween(d, at(d, p), at(d, q));
const vol = (d) => M.solidInfo(d).volume * MM3;
function run(d, edges, opt) {
  const r = R.roundCorner(d, edges, { ...opt, size: opt.size / 1000 });
  if (r.ok) R.applyRound(d, r);
  return r;
}
const near = (a, b, rel, what) => ok(Math.abs(a - b) <= Math.abs(b) * rel, `${what}: ${a} vs ${b}`);
// closed, every face flat, and no face folded against its neighbor across a soft side
const closed = (d, what) => {
  ok(M.solidInfo(d).closed, what + ' closed');
  let off = 0;
  for (const f of d.faces.values()) { const pl = M.facePlane(d, f); for (const l of f.loops) for (const v of l) { const p = d.verts.get(v); off = Math.max(off, Math.abs(pl.n[0] * p[0] + pl.n[1] * p[1] + pl.n[2] * p[2] - pl.d)); } }
  ok(off < 1e-7, what + ' faces flat ' + off);
};

{ // (a) one edge
  const errs = [];
  for (const segments of [12, 24]) {
    const d = cube(), r = run(d, [edge(d, [0, 0, 100], [100, 0, 100])], { size: 10, segments });
    ok(r.ok, 'one edge ' + r.code); closed(d, 'one edge ' + segments);
    near(vol(d), 997854, 0.0003, 'one edge volume ' + segments);
    errs.push(Math.abs(vol(d) - (1e6 - 100 * 100 * (1 - Math.PI / 4))));
    // every point of the round is on the circle of radius 10
    const bad = [...d.verts.values()].filter((p) => p[1] < 0.0099999 && p[2] > 0.0900001 && Math.abs(Math.hypot(p[1] - 0.01, p[2] - 0.09) - 0.01) > 1e-7);
    ok(!bad.length, 'arc on the circle');
    ok([...d.edges.values()].filter((e) => e.soft).length >= segments + 1, 'round is soft');
  }
  ok(errs[1] < errs[0], '24 segments nearer');
}
for (const segments of [2, 8, 12]) { // (b) the corner of three edges
  const d = cube(), r = run(d, [edge(d, [0, 0, 100], [100, 0, 100]), edge(d, [0, 0, 100], [0, 100, 100]), edge(d, [0, 0, 100], [0, 0, 0])], { size: 10, segments });
  ok(r.ok, 'corner ' + r.code); closed(d, 'corner ' + segments);
  if (segments === 12) near(vol(d), 993729, 0.0003, 'three edges volume');
  const pts = [...d.verts.values()].filter((p) => p[0] < 0.0100001 && p[1] < 0.0100001 && p[2] > 0.0899999);
  ok(pts.length && pts.every((p) => Math.abs(Math.hypot(p[0] - 0.01, p[1] - 0.01, p[2] - 0.09) - 0.01) < 5e-5), 'corner on the ball');
}
{ // all twelve edges of the cube: eight balls
  const d = cube(), r = run(d, [...d.edges.keys()], { size: 10, segments: 12 });
  ok(r.ok, 'all edges ' + r.code); closed(d, 'all edges');
  const a = 80, q = 10, exact = a ** 3 + 6 * a * a * q + 12 * Math.PI * q * q / 4 * a + 4 / 3 * Math.PI * q ** 3;
  near(vol(d), exact, 0.0015, 'rounded cube volume');
}
const L = () => prism([[0, 0], [100, 0], [100, 50], [50, 50], [50, 100], [0, 100]], 40);
{ // (c) the inside edge of an L
  const d = L(), v0 = vol(d), r = run(d, [edge(d, [50, 50, 0], [50, 50, 40])], { size: 10, segments: 12 });
  ok(r.ok, 'inside ' + r.code); closed(d, 'inside');
  near(vol(d) - v0, 100 * (1 - Math.PI / 4) * 40, 0.02, 'inside edge grows');
}
for (const [name, edges] of [
  ['mixed corner (torus)', (d) => [edge(d, [50, 50, 0], [50, 50, 40]), edge(d, [50, 50, 40], [100, 50, 40]), edge(d, [50, 50, 40], [50, 100, 40])]],
  ['one top edge at the inside corner', (d) => [edge(d, [50, 50, 40], [100, 50, 40])]],
  ['two top edges at the inside corner', (d) => [edge(d, [50, 50, 40], [100, 50, 40]), edge(d, [50, 50, 40], [50, 100, 40])]],
  ['inside and one top', (d) => [edge(d, [50, 50, 0], [50, 50, 40]), edge(d, [50, 50, 40], [100, 50, 40])]],
  ['every edge of the L', (d) => [...d.edges.keys()]],
  ['two edges of a corner', (d) => [edge(d, [0, 0, 40], [100, 0, 40]), edge(d, [0, 0, 40], [0, 100, 40])]],
]) for (const chamfer of [false, true]) {
  const d = L(), r = run(d, edges(d), { size: 5, segments: 8, chamfer });
  ok(r.ok, name + (chamfer ? ' chamfer ' : ' round ') + r.code); closed(d, name + (chamfer ? ' chamfer' : ' round'));
  ok(vol(d) > 280000 && vol(d) < 302000, name + ' volume ' + vol(d));
  if (process.env.DBG) console.log(name, chamfer, vol(d), d.faces.size);
  if (name === 'mixed corner (torus)' && !chamfer) {
    // the corner patch: ring radius 10 round the inside round's axis, tube radius 5, 5 below the top face
    const A = [0.055, 0.055];
    const on = [...d.verts.values()].filter((p) => p[0] > 0.0450001 && p[0] < 0.0549999 && p[1] > 0.0450001 && p[1] < 0.0549999 && p[2] > 0.0350001);
    ok(on.length > 10 && on.every((p) => Math.abs(Math.hypot(Math.hypot(p[0] - A[0], p[1] - A[1]) - 0.01, p[2] - 0.035) - 0.005) < 2e-7), 'torus patch ' + on.length);
  }
}
{ // (d) chamfer, and its corner triangle
  const d = cube();
  ok(run(d, [edge(d, [0, 0, 100], [100, 0, 100])], { size: 10, chamfer: true }).ok, 'chamfer'); closed(d, 'chamfer');
  near(vol(d), 995000, 1e-7, 'chamfer volume');
  const c = cube();
  run(c, [edge(c, [0, 0, 100], [100, 0, 100]), edge(c, [0, 0, 100], [0, 100, 100]), edge(c, [0, 0, 100], [0, 0, 0])], { size: 10, chamfer: true });
  closed(c, 'chamfer corner');
  ok([...c.faces.values()].filter((f) => f.loops[0].length === 3).length === 1, 'one flat triangle in the corner');
}
{ // (e) too big
  const d = cube(), r = run(d, [edge(d, [0, 0, 100], [100, 0, 100])], { size: 60 });
  ok(!r.ok && r.code === 'size' && r.max <= 0.05 + 1e-9 && r.max > 0.0499, 'refused, max ' + r.max);
  ok(d.faces.size === 6, 'untouched');
  ok(run(d, [edge(d, [0, 0, 100], [100, 0, 100])], { size: 50 }).ok, '50 fits'); closed(d, 'size 50');
}
{ // (f) a faceted cylinder's rim
  const poly = [...Array(24)].map((_, i) => [40 * Math.cos(i * Math.PI / 12), 40 * Math.sin(i * Math.PI / 12)]);
  const d = prism(poly, 30);
  for (const e of d.edges.values()) { const a = d.verts.get(e.a), b = d.verts.get(e.b); if (Math.abs(a[2] - b[2]) > 0.01) e.soft = true; }
  const run1 = R.edgeRun(d, edge(d, [...poly[0], 30], [...poly[1], 30]));
  ok(run1.length === 24, 'the whole rim: ' + run1.length);
  const c = cube();
  ok(R.edgeRun(c, edge(c, [0, 0, 100], [100, 0, 100])).length === 1, 'no run on a cube');
  const v0 = vol(d), r = run(d, run1, { size: 5, segments: 8 });
  ok(r.ok, 'rim ' + r.code); closed(d, 'rim');
  ok(v0 - vol(d) > 1200 && v0 - vol(d) < 1500, 'rim removed ' + (v0 - vol(d)));
  ok([...d.edges.values()].filter((e) => e.soft).length > 24 * 8, 'rim and side soft');
  const side = [...d.edges.values()].filter((e) => { const a = d.verts.get(e.a), b = d.verts.get(e.b); return Math.abs(a[2] - b[2]) > 0.02; });
  ok(side.length === 24 && side.every((e) => e.soft), 'side stays smooth');
}
{ // (g) two materials; a placement that is scaled gets the typed size in the world; a mirrored one stays solid
  const d = cube();
  const f = [...d.faces.values()];
  for (const q of f) q.color = '#ff0000';
  f[1].color = '#0000ff';
  run(d, [edge(d, [0, 0, 100], [100, 0, 100])], { size: 10 });
  const paints = new Set([...d.faces.values()].map((q) => q.color));
  ok(paints.size === 2 && [...d.faces.values()].every((q) => q.color), 'paint kept');
  for (const m of [[2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]]) {
    const c = cube(), sx = Math.abs(m[0]), r = run(c, [edge(c, [0, 0, 100], [100, 0, 100])], { size: 10, segments: 12, m });
    ok(r.ok, 'placed ' + r.code); closed(c, 'placed');
    near(vol(c), 1e6 - 100 * 10 * 10 * (1 - 6 * Math.sin(Math.PI / 24)), 0.0003, 'placed volume ' + sx);
  }
}
{ // a block with a square hole through it: faces with holes, every edge, and the hole's rim
  const d = new M.Def(1, 'group', 'h');
  const ring = (a, b, z) => [[a, a], [b, a], [b, b], [a, b]].map((p) => M.vAdd(d, mm([p[0], p[1], z])));
  const o0 = ring(0, 100, 0), o1 = ring(0, 100, 40), i0 = ring(30, 70, 0), i1 = ring(30, 70, 40);
  M.fAdd(d, [o1.slice(), i1.slice().reverse()]);
  M.fAdd(d, [o0.slice().reverse(), i0.slice()]);
  for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; M.fAdd(d, [[o0[k], o0[n], o1[n], o1[k]]]); M.fAdd(d, [[i0[n], i0[k], i1[k], i1[n]]]); }
  ok(M.solidInfo(d).closed, 'holed block to start');
  const c = new M.Def(2, 'group', 'h2');
  Object.assign(c, { verts: new Map(d.verts), edges: new Map([...d.edges].map(([k, e]) => [k, { ...e }])), faces: new Map([...d.faces]), next: d.next });
  const all = run(d, [...d.edges.keys()], { size: 5 });
  ok(all.ok, 'holed block, every edge ' + all.code); closed(d, 'holed block');
  const rim = run(c, [...[0, 1, 2, 3].map((k) => M.edgeBetween(c, i1[k], i1[(k + 1) % 4]))], { size: 5, chamfer: true });
  ok(rim.ok, 'hole rim chamfer ' + rim.code); closed(c, 'hole rim');
  // a ring of 12.5 mm2 section, its middle 5/3 mm outside the hole: 12.5 x 4 x (40 + 2 x 5/3)
  near(vol(c), 84 * 40 * 100 - 12.5 * 4 * (40 + 10 / 3), 1e-6, 'hole rim volume');
}
for (const chamfer of [false, true]) { // four edges at one point: a square pyramid, not a ball there, still closed
  const d = new M.Def(1, 'group', 'y');
  const b = [[0, 0], [100, 0], [100, 100], [0, 100]].map((p) => M.vAdd(d, mm([p[0], p[1], 0]))), top = M.vAdd(d, mm([50, 50, 80]));
  M.fAdd(d, [b.slice().reverse()]);
  for (let k = 0; k < 4; k++) M.fAdd(d, [[b[k], b[(k + 1) % 4], top]]);
  const v0 = vol(d), r = run(d, [...d.edges.keys()], { size: 5, chamfer });
  ok(r.ok, 'pyramid ' + chamfer + ' ' + r.code);
  ok(M.solidInfo(d).closed && vol(d) < v0 && vol(d) > v0 * 0.9, 'pyramid closed, ' + vol(d) + ' of ' + v0);
}
console.log(`round-corner: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
