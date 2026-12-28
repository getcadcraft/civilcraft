#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// s-3212: a corridor's 3D meshes are cut at its clip boundaries, and a template's components are drawn as solids.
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

console.log(`test-civilcraft-site3d-clip: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
