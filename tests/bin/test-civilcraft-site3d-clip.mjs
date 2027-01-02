#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// s-3212: a corridor's 3D meshes are cut at its clip boundaries, and a template's components are drawn as solids. Its side slopes stop at a road that joins it.
//   node bin/test-civilcraft-site3d-clip.mjs
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m && spec !== 'three' ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await mod('project.js'), S3 = await mod('site3d.js'), TP = await mod('templates.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 300) : '')); } };

const site = (corridor, merge = null, templates = null) => {
  const p = new Project(), pts = [];
  for (let x = 0; x <= 1000; x += 50) for (let y = 0; y <= 500; y += 50) pts.push({ n: String(pts.length + 1), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  p.change('road', (s) => {
    if (templates) { s.templates = templates; s.seq = 20; }
    s.pads.push({ id: 'p1', name: 'Shape', z: 100, pts: [{ x: 400, y: 150 }, { x: 600, y: 150 }, { x: 600, y: 350 }, { x: 400, y: 350 }] });
    s.alignments.push({ id: 'a2', name: 'A', start: 0, pis: [{ x: 50, y: 250, r: 0 }, { x: 950, y: 250, r: 0 }], pvis: [{ sta: 0, z: 105, L: 0 }, { sta: 900, z: 105, L: 0 }], sampling: null, corridor });
    if (merge) s.merge = merge;
  });
  return p;
};
const BASE = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 30 };
const scene = (p, more = {}) => { const input = S3.siteInput(p); return { input, sc: S3.buildSite3D(input, { show: { ...S3.SHOW_DEFAULTS, pads: false, ...more } }) }; };
// triangle (or segment) middles inside / outside the clip square, in project coordinates
function count(sc, input, key, tight = true) {
  const m = [...sc.meshes, ...sc.lines].find((x) => x.key === key);
  const out = { in: 0, out: 0 };
  if (!m) return out;
  const P = m.positions, idx = m.indices, step = idx ? 3 : 2, n = idx ? idx.length : P.length / 3;
  for (let i = 0; i < n; i += step) {
    let cx = 0, cy = 0;
    for (let k = 0; k < step; k++) { const v = idx ? idx[i + k] : i + k; cx += P[3 * v] + input.eg.ox; cy += P[3 * v + 1] + input.eg.oy; }
    cx /= step; cy /= step;
    const d = tight ? 0.02 : -0.02;   // a face that closes a cut lies on the boundary itself: on the kept side either way
    out[cx > 400 + d && cx < 600 - d && cy > 150 + d && cy < 350 - d ? 'in' : 'out']++;
  }
  return out;
}

for (const mode of ['out', 'in']) {
  const { sc, input } = scene(site({ ...BASE }, { order: {}, clips: [{ id: 'cl1', name: 'c', shape: { kind: 'pad', id: 'p1' }, mode, targets: ['a2'] }] }));
  for (const key of ['cbodies', 'corridors']) {
    const c = count(sc, input, key, mode === 'out');
    ok(mode === 'out' ? c.in === 0 && c.out > 0 : c.out === 0 && c.in > 0, `clip "${mode}": ${key} is cut at the boundary`, c);
  }
  // the cut shapes are closed: faces standing in the boundary's plane at x = 400
  const m = sc.meshes.find((x) => x.key === 'cbodies'), P = m.positions, I = m.indices;
  let cap = 0;
  for (let i = 0; i < I.length; i += 3) {
    const v = [0, 1, 2].map((k) => [P[3 * I[i + k]], P[3 * I[i + k] + 1], P[3 * I[i + k] + 2]]);
    if (!v.every((q) => Math.abs(q[0] + input.eg.ox - 400) < 1e-3)) continue;
    cap += Math.abs((v[1][1] - v[0][1]) * (v[2][2] - v[0][2]) - (v[2][1] - v[0][1]) * (v[1][2] - v[0][2])) / 2;
  }
  ok(cap > 15 && cap < 200, `clip "${mode}": the cut end is closed with a face (32 ft of lanes and shoulders and the slopes, a slab 0.49 ft deep)`, cap);
}
const plain = scene(site({ ...BASE }));
ok(count(plain.sc, plain.input, 'cbodies').in > 0 && plain.input.corridors[0].clip === null, 'no clip: the road is whole');

// a corridor by templates: the template's components as solids
const EX = TP.exampleTemplates('ft');
const tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
const templates = [tpl('lanes', 'tp1'), tpl('daylight', 'tp3')];
ok(templates[0].components.length > 0, 'the example pavement template has components');
const side = { uses: [{ tpl: 'tp1' }], end: { tpl: 'tp3' } };
const q = site({ ...BASE, regions: [{ from: 0, L: side, R: side }] }, null, templates);
const it = q.graded().items.find((x) => x.id === 'a2');
const withC = scene(q), m = withC.sc.meshes.find((x) => x.key === 'cbodies');
const nC = it.sections[0].comps.L.length, tris = (x) => (x.meshes.find((k) => k.key === 'cbodies')?.indices.length || 0) / 3;
ok(nC > 0 && tris(withC.sc) >= (it.sections.length - 1) * nC * 2 * 8, 'each component is a closed solid between sections, both sides', [tris(withC.sc), nC, it.sections.length]);
// gravel is gray, apart from topsoil's brown; no existing ground at the ends = no end faces
const B = await mod('site3d-corridor-body.js');
ok(B.isGravel({ material: 'Gravel' }) && B.isGravel({ name: 'Aggregate base' }) && !B.isGravel({ material: 'Topsoil' }), 'gravel is told by its name or material');
const TM = await mod('site3d-templates.js');
ok(TM.layerColor({ material: 'Gravel', kind: 'base' }, 0) === B.COURSE_COLORS.gravel && TM.layerColor({ material: 'Topsoil', kind: 'topsoil' }, 0) === B.COURSE_COLORS.topsoil && B.COURSE_COLORS.gravel !== B.COURSE_COLORS.topsoil, 'a gravel terrain template is gray, a topsoil one brown');
let zLo = Infinity; for (let i = 2; i < m.positions.length; i += 3) zLo = Math.min(zLo, m.positions[i]);
ok(Number.isFinite(zLo) && m.positions.every(Number.isFinite), 'every vertex is a number');

// "Existing ground clipped" is cut along the design's own outline, not by whole ground triangles (the ground here has 50 ft triangles)
const g = scene(site({ ...BASE }), { egclip: true, eg: false, fg: false });
const cut = g.sc.meshes.find((x) => x.key === 'egclip'), outlines = g.input.designRings;
let area = 0;
for (let i = 0; i < cut.indices.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const v = cut.indices[i + k]; return [cut.positions[3 * v], cut.positions[3 * v + 1]]; }); area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
const shoelace = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const design = outlines.reduce((s, r) => s + shoelace(r), 0);
ok(outlines.length === 1 && Math.abs(area - (1000 * 500 - design)) < 1, 'ground plan area = the whole ground less the corridor outline', [area, design, outlines.length]);

// a side road that ends on a through road, in meters: ground level at 15 (both roads in a cut) or 9 (both on a fill), the roads at about 12
for (const [what, ground] of [['in a cut', 15], ['on a fill', 9]]) {
  const p = new Project(), pts = [];
  for (let x = -50; x <= 250; x += 10) for (let y = -100; y <= 150; y += 10) pts.push({ n: String(pts.length + 1), x, y, z: ground, d: 'G' });
  p.setPoints(pts, 'ground');
  const corridor = { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 }, al = (id, name, a, b, z0, z1, len) => ({ id, name, start: 0, pis: [{ x: a[0], y: a[1], r: 0 }, { x: b[0], y: b[1], r: 0 }], pvis: [{ sta: 0, z: z0, L: 0 }, { sta: len, z: z1, L: 0 }], corridor: { ...corridor } });
  p.change('roads', (s) => { s.units = 'm'; s.alignments.push(al('a1', 'Main', [0, 0], [200, 0], 12, 12, 200), al('a2', 'Side', [100, 80], [100, 0], 12.5, 12, 80)); });
  const g = p.graded().surface, sc = S3.buildSite3D(S3.siteInput(p), { exag: 1 }), m = sc.meshes.find((x) => x.key === 'cbodies'), P = m.positions, I = m.indices, O = sc.origin;
  // every triangle over (x, y), the highest first: whose it is, its elevation, whether it faces up
  const over = (x, y) => {
    const out = [];
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [P[3 * I[t + k]] + O.x - x, P[3 * I[t + k] + 1] + O.y - y, P[3 * I[t + k] + 2] + O.z]), d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(d) < 1e-9) continue;
      const u = (a[1] * (c[0] - a[0]) - a[0] * (c[1] - a[1])) / d, v = (a[0] * (b[1] - a[1]) - a[1] * (b[0] - a[0])) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) out.push({ id: m.owners[m.triOwner[t / 3]].id, z: a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), top: m.normals[3 * I[t] + 2] > 0 });
    }
    return out.sort((q, r) => r.z - q.z);
  };
  // on the side road (its shoulders are 4.5 out) and on the pavement inside its curb returns, past the through road's shoulder edge: what is seen from
  // above is the proposed surface, to within 0.05
  const round = p.graded().items.find((q) => q.id === 'a2').cornerFill.map(({ fan }) => [fan[0][0], fan[0][1], ...fan.map((q) => q[2])]), within = (r, x, y) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > y) !== (r[j].y > y) && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) s = !s; return s; };
  let corners = 0, worst = 0, at = null, n = 0;
  for (let x = 88.13; x < 112; x += 0.45) for (let y = 4.63; y < 20; y += 0.45) { const c = round.some((r) => within(r, x, y)); if (!c && Math.abs(x - 100) > 4.4) continue; const q = over(x, y)[0]; if (!q) continue; n++; corners += c ? 1 : 0; const d = Math.abs(q.z - g.elevationAt(x, y)); if (d > worst) { worst = d; at = [x, y, q.id, q.z, g.elevationAt(x, y)]; } }
  ok(round.length === 2 && n > 500 && corners > 100 && worst < 0.05, `${what}: the side road and its two rounded corners are what is seen, on the proposed surface (worst ${worst.toFixed(3)} m of ${n} places)`, [at, n, corners]);
  ok([[100.5, 6], [100.5, 10], [97, 6], [103, 8]].every(([x, y]) => over(x, y).length && over(x, y).every((q) => q.id === 'a2')), `${what}: across the mouth only the side road is drawn, not the through road's side slope`, over(100.5, 10));
  // 20 m from the mouth the through road's slope is whole: 2 out from the shoulder edge (11.89), 1 up in a cut at 2:1, 2/3 down on a fill at 3:1
  const far = over(60.5, 6.5), want = ground > 12 ? 12.89 : 11.89 - 2 / 3;
  ok(far[0]?.id === 'a1' && far[0].top && Math.abs(far[0].z - want) < 1e-3, `${what}: away from it the side slope is drawn as before`, [far[0], want]);
  // a stretch with no courses of its own is a slab 0.15 m thick (Help, 3D view): the lane at (60.5, 1)
  const lane = over(60.5, 1); ok(lane.length === 2 && lane[0].top && !lane[1].top && Math.abs(lane[0].z - lane[1].z - 0.15) < 1e-3, `${what}: in a drawing in meters a plain lane is 0.15 m thick`, lane);
}
// the same at an angle of 47 degrees: on one side the side road's pavement and slope are past the through road's edge while its centerline is still on it
{
  const ring = (r, x, y) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > y) !== (r[j].y > y) && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) s = !s; return s; };
  const p = new Project(), pts = [], w = (47 * Math.PI) / 180, U = [Math.cos(w), Math.sin(w)];
  for (let x = -50; x <= 250; x += 10) for (let y = -100; y <= 150; y += 10) pts.push({ n: String(pts.length + 1), x, y, z: 15, d: 'G' });
  p.setPoints(pts, 'ground');
  const al = (id, a, b, z0, z1, len) => ({ id, name: id, start: 0, pis: [{ x: a[0], y: a[1], r: 0 }, { x: b[0], y: b[1], r: 0 }], pvis: [{ sta: 0, z: z0, L: 0 }, { sta: len, z: z1, L: 0 }], corridor: { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 } });
  p.change('roads', (s) => { s.units = 'm'; s.alignments.push(al('a1', [0, 0], [200, 0], 12, 12, 200), al('a2', [100 + 110 * U[0], 110 * U[1]], [100, 0], 12.5, 12, 110)); });
  const G = p.graded(), input = S3.siteInput(p), mb = S3.meshBuilder(); for (const c of input.corridors) B.corridorBodyMesh(mb, [c], (x, y, z) => [x, y, z], S3.DEFAULT_COLORS, { k: 1, roads: input.corridors });
  // where the line through o along the axis ax (0 x, 1 y, 2 z) meets the triangles
  const T = []; for (let t = 0; t < mb.idx.length; t += 3) T.push([0, 1, 2].map((k) => mb.pos.slice(3 * mb.idx[t + k], 3 * mb.idx[t + k] + 3)));
  const line = (ax, o) => { const a = (ax + 1) % 3, b = (ax + 2) % 3, hits = []; for (const [q, r, v] of T) { const d = (r[a] - q[a]) * (v[b] - q[b]) - (r[b] - q[b]) * (v[a] - q[a]); if (Math.abs(d) < 1e-12) continue; const m = ((o[a] - q[a]) * (v[b] - q[b]) - (o[b] - q[b]) * (v[a] - q[a])) / d, n = ((r[a] - q[a]) * (o[b] - q[b]) - (r[b] - q[b]) * (o[a] - q[a])) / d; if (m >= 0 && n >= 0 && m + n <= 1) hits.push(q[ax] + m * (r[ax] - q[ax]) + n * (v[ax] - q[ax])); } return hits; };
  const roads = G.items.map((q) => q.region), empty = []; let n = 0, worst = 0, at = null;
  for (let x = 88.13; x < 130; x += 0.9) for (let y = 4.63; y < 24; y += 0.9) {
    if (!roads.some((r) => ring(r, x, y))) continue;
    const z = line(2, [x, y, 0]), off = Math.abs((x - 100) * U[1] - y * U[0]); n++;
    if (!z.length) empty.push([x, y]); else if (off < 4.4) { const d = Math.abs(Math.max(...z) - G.surface.elevationAt(x, y)); if (d > worst) { worst = d; at = [x, y]; } }
  }
  ok(n > 700 && !empty.length, 'at an angle: no place inside the two roads is left open', [n, empty.length, empty.slice(0, 3)]);
  ok(worst < 0.05, `at an angle: the side road is what is seen, up to the through road's edge (worst ${worst.toFixed(3)} m)`, at);
  // a line enters a closed shape as often as it leaves it, also where the shapes were cut along the short pieces of a rounded corner
  let odd = 0; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const z = 10.013 + j * 0.125; if (line(0, [0, 4.77 + i * 0.61, z]).length % 2) odd++; if (line(1, [88.21 + i * 1.03, 0, z]).length % 2) odd++; }
  ok(!odd, 'at an angle: every shape is closed where it was cut', odd);
}
{
  const p = new Project(); p.change('road', (s) => { s.alignments.push({ id: 'a1', name: 'A', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 300, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 300, z: 100, L: 0 }], corridor: { ...BASE } }); });
  const input = S3.siteInput(p), mb = S3.meshBuilder(); let copies = 0; const done = mb.done; mb.done = () => { copies++; return done(); };
  const n = B.corridorBodyMesh(mb, input.corridors, (x, y, z) => [x, y, z], S3.DEFAULT_COLORS, { k: 0.3048 }), z = mb.pos.filter((_, i) => i % 3 === 2 && Math.abs(mb.pos[i - 2] - 150) < 1e-6 && Math.abs(mb.pos[i - 1]) < 1e-6);
  ok(n > 100 && copies === 0, 'the mesh so far is not copied for every slab (a road of 1,000 sections took a minute)', [n, copies]);
  ok(z.length && Math.abs(Math.max(...z) - Math.min(...z) - 0.15 / 0.3048) < 1e-6, 'in feet a plain lane is 0.49 ft (0.15 m) thick', [Math.max(...z), Math.min(...z)]);
}

console.log(`test-civilcraft-site3d-clip: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
