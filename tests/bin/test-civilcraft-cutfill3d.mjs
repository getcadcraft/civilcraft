#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
/**
 * test-civilcraft-cutfill3d.mjs — FX.1092: the 3D view's "Cut and fill" colors exact to the two surfaces (cutfill-3d.js), DOM-free, in Node.
 *   node bin/test-civilcraft-cutfill3d.mjs [--build dev] [--verbose]
 *
 *   small known pair   base z = 0, comparison z = 0.1 x − 0.5 on 10 x 10 (the Volume tool's own case): every vertex's depth is the comparison minus the base
 *                      at that vertex (checked against both surfaces' own elevationAt), the totals are the tool's (12.5 cut, 12.5 fill), no drawn triangle
 *                      spans the zero line (the split is at x = 5), the positions lie on the surface they draw, the other diagonal gives the same
 *   regions            a vertex whose piece lies outside the given regions carries OUTSIDE (the plain ground)
 *   not covered        a drawn triangle the other surface does not cover is drawn whole and uncolored
 *   showcase model     (when fixtures/showcase/civilcraft-hillside.civilcraft.json is there) the totals are the panel's, the depth at 3000 vertices is the
 *                      two surfaces' own difference, no triangle spans the zero line, the time to build it is printed
 *   fallback limit     over EXACT_MAX_TRIANGLES the exact way answers { ok: false, why: 'large' } before doing any work (the caller keeps the grid picture)
 *   large pair         two surfaces of about 100,000 triangles each are built within the time limit
 *   crease normals     unit length; a flat pad and its slope keep separate normals at a shared corner; smooth ground stays smooth
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m && spec !== 'three' ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { surfaceFromFaces, buildSurface } = await imp('tin.js');
const SV = await imp('surface-volume.js');
const CF = await imp('cutfill-3d.js');
const S3 = await imp('site3d.js');
const { Project } = await imp('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const surf = (pts, faces) => surfaceFromFaces({ pts: pts.map(([x, y, z]) => ({ x, y, z })), faces }).surface;
const square = (f, { diag = 0, size = 10 } = {}) => surf([[0, 0], [size, 0], [size, size], [0, size]].map(([x, y]) => [x, y, f(x, y)]), diag ? [[0, 1, 3], [1, 2, 3]] : [[0, 1, 2], [0, 2, 3]]);
const O = { x: 0, y: 0, z: 0 };
const run = (a, b, o = {}) => CF.cutFillMeshes(a, b, { origin: O, exag: 1, regions: null, normals: { eg: S3.creaseNormals(a, 1), fg: S3.creaseNormals(b, 1) }, ...o });
/** Every drawn triangle: its three depths (skipping the uncolored). */
const triangles = (m) => { const out = []; for (let i = 0; i < m.indices.length; i += 3) out.push([0, 1, 2].map((k) => m.depth[m.indices[i + k]])); return out; };

section('A small known pair');
{
  const base = square(() => 0), comp = square((x) => 0.1 * x - 0.5);
  const r = run(base, comp);
  ok(r.ok, 'the exact meshes are made');
  const tool = SV.compareSurfaces(base, comp);
  ok(near(r.cut, tool.cut) && near(r.fill, tool.fill) && near(r.cut, 12.5) && near(r.fill, 12.5), 'cut and fill are the Volume tool\'s own figures (12.5 each)', [r.cut, r.fill]);
  for (const [key, mine] of [['eg', base], ['fg', comp]]) {
    const m = r.meshes[key];
    let worst = 0, onSurface = 0;
    for (let i = 0; i < m.depth.length; i++) {
      const x = m.positions[3 * i] + O.x, y = m.positions[3 * i + 1] + O.y, z = m.positions[3 * i + 2] + O.z;
      worst = Math.max(worst, Math.abs(m.depth[i] - (comp.elevationAt(x, y) - base.elevationAt(x, y))));
      onSurface = Math.max(onSurface, Math.abs(z - mine.elevationAt(x, y)));
    }
    ok(worst < 1e-5, key + ': the depth at every vertex is the comparison minus the base there (worst ' + worst.toExponential(1) + ')');
    ok(onSurface < 1e-5, key + ': every vertex lies on the surface it draws (worst ' + onSurface.toExponential(1) + ')');
    ok(triangles(m).every((d) => d.every((v) => v >= -1e-6) || d.every((v) => v <= 1e-6)), key + ': no drawn triangle spans the zero line (split at x = 5)');
    ok(m.depth.some((v) => Math.abs(v) < 1e-6), key + ': the zero line has vertices of its own');
    ok(m.positions.length === m.normals.length && m.positions.length === m.colors.length && m.indices.length % 3 === 0, key + ': arrays line up');
    let area = 0;
    for (let i = 0; i < m.indices.length; i += 3) { const a = m.indices[i], b = m.indices[i + 1], c = m.indices[i + 2]; area += Math.abs((m.positions[3 * b] - m.positions[3 * a]) * (m.positions[3 * c + 1] - m.positions[3 * a + 1]) - (m.positions[3 * c] - m.positions[3 * a]) * (m.positions[3 * b + 1] - m.positions[3 * a + 1])) / 2; }
    ok(near(area, 100, 1e-4), key + ': the drawn triangles cover the 100 square units once (' + area.toFixed(4) + ')');
  }
  const r2 = run(square(() => 0, { diag: 1 }), square((x) => 0.1 * x - 0.5, { diag: 0 }));
  ok(r2.ok && near(r2.cut, 12.5) && near(r2.fill, 12.5), 'the other diagonal on the base gives the same figures');
  ok(r2.meshes.eg.depth.every((v) => Math.abs(v) <= 0.5 + 1e-6) && r2.meshes.eg.depth.some((v) => Math.abs(v - 0.5) < 1e-6), 'depths reach +0.5 and stay inside ±0.5');
}

section('Regions and what is not covered');
{
  const base = square(() => 0), comp = square((x) => 0.1 * x - 0.5);
  const half = [[{ x: -1, y: -1 }, { x: 5.5, y: -1 }, { x: 5.5, y: 11 }, { x: -1, y: 11 }]];
  const r = run(base, comp, { regions: half });
  const eg = r.meshes.eg;
  let inside = 0, outside = 0, wrong = 0;
  for (let i = 0; i < eg.depth.length; i++) { const x = eg.positions[3 * i]; if (eg.depth[i] >= 1e8) { outside++; if (x < 5.5 - 1e-6) wrong++; } else { inside++; if (x > 5.5 + 1e-6) wrong++; } }
  // the region's edge x = 5.5 cuts the pieces: vertices lie ON that line, drawn colored on one side and plain on the other
  let atEdge = 0;
  for (let i = 0; i < eg.depth.length; i++) if (Math.abs(eg.positions[3 * i] - 5.5) < 1e-6) atEdge++;
  ok(atEdge >= 4, 'a piece the region\'s edge crosses is cut on that edge (vertices lie on x = 5.5)', atEdge);
  ok(inside > 0 && outside > 0 && wrong === 0, 'colors stay inside the region (the rest carries OUTSIDE)', { inside, outside, wrong });
  // a comparison that covers only the left half: the base's triangles it does not cover are drawn whole, uncolored
  const small = surf([[0, 0, 1], [5, 0, 1], [5, 10, 1], [0, 10, 1]], [[0, 1, 2], [0, 2, 3]]);
  const r2 = run(base, small);
  ok(r2.ok && r2.meshes.eg.depth.every((v) => v >= 1e8 || near(v, 1, 1e-6)), 'a partly covered triangle is drawn whole and uncolored; the covered ones have depth 1');
  ok(CF.cutFillMeshes(null, comp, { origin: O }).why === 'nosurface' && CF.cutFillMeshes(base, null, { origin: O }).ok === false, 'a missing surface is refused');
}

section('The fallback limit');
{
  ok(CF.EXACT_MAX_TRIANGLES > 100000 && CF.EXACT_MAX_PIECES > CF.EXACT_MAX_TRIANGLES, 'the limits are named and above a 100,000-triangle pair', [CF.EXACT_MAX_TRIANGLES, CF.EXACT_MAX_PIECES]);
  const fake = (n) => ({ tris: new Uint32Array(3 * n), X: new Float64Array(0) });
  let t0 = Date.now();
  const big = CF.cutFillMeshes(fake(CF.EXACT_MAX_TRIANGLES / 2 + 1), fake(CF.EXACT_MAX_TRIANGLES / 2 + 1), { origin: O, exag: 1 });
  ok(big.ok === false && big.why === 'large' && Date.now() - t0 < 50, 'over the limit: { ok: false, why: "large" } at once, before any work', big.why);
  ok(S3.cutFillFor({ eg: fake(CF.EXACT_MAX_TRIANGLES), fg: fake(1) }, 1, { regions: null }) === null, 'the scene builder then gets null and keeps the grid picture');
  ok(S3.cutFillFor({ eg: square(() => 0), fg: null }, 1, { regions: null }) === null && S3.cutFillFor({ eg: square(() => 0), fg: square(() => 1) }, 1, null) === null, 'no proposed surface, or no spec: null');
}

section('Crease normals');
{
  // a flat pad (z = 0) with a 1:2 slope on one side: the corner on the foot of the slope has two different normals
  const s = surf([[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [20, 0, -5], [20, 10, -5]], [[0, 1, 2], [0, 2, 3], [1, 4, 5], [1, 5, 2]]);
  const N = S3.creaseNormals(s, 1);
  let unit = 0;
  for (let i = 0; i < N.length; i += 3) unit = Math.max(unit, Math.abs(Math.hypot(N[i], N[i + 1], N[i + 2]) - 1));
  ok(unit < 1e-9, 'every normal has length 1');
  const flatNz = [], slopeNz = [];
  for (let t = 0; t < s.tris.length / 3; t++) for (let k = 0; k < 3; k++) (t < 2 ? flatNz : slopeNz).push(N[9 * t + 3 * k + 2]);
  ok(flatNz.every((v) => v > 0.9999) && slopeNz.every((v) => v < 0.97), 'the pad stays flat and the slope stays a slope at the shared edge (no smear)', { flatNz, slopeNz });
  const gentle = surf([[0, 0, 0], [10, 0, 0.5], [10, 10, 1], [0, 10, 0.4], [20, 0, 1], [20, 10, 1.4]], [[0, 1, 2], [0, 2, 3], [1, 4, 5], [1, 5, 2]]);
  const G = S3.creaseNormals(gentle, 1);
  const k1 = [3 * 1 + 0, 9 * 2 + 0];   // the shared vertex 1 as corner of triangle 0 and of triangle 2 (indexes into G by triangle corner)
  ok(near(G[9 * 0 + 3 * 1 + 2], G[9 * 2 + 3 * 0 + 2], 1e-9), 'gentle ground keeps one smooth normal at a shared vertex', [G[9 * 0 + 3 * 1 + 2], G[9 * 2 + 3 * 0 + 2], k1]);
}

section('The showcase model');
const FIXTURE = path.join(REPO, 'fixtures/showcase/civilcraft-hillside.civilcraft.json');
if (fs.existsSync(FIXTURE)) {
  const { project: p } = Project.fromJSON(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
  const eg = p.eg().surface, g = p.graded(), fg = g.surface, regions = g.regions.filter(Boolean);
  const o = S3.siteOrigin({ eg, fg });
  let t0 = Date.now();
  const r = CF.cutFillMeshes(eg, fg, { origin: o, exag: 5, regions, normals: { eg: S3.creaseNormals(eg, 5), fg: S3.creaseNormals(fg, 5) } });
  const ms = Date.now() - t0;
  console.log(`  note ${eg.tris.length / 3 + fg.tris.length / 3} triangles, ${r.pieces} pieces, built in ${ms} ms (walk ${r.ms} ms); grid fallback for comparison below`);
  ok(r.ok, 'the model is built the exact way');
  const tool = SV.compareSurfaces(eg, fg, { keep: false });
  ok(near(r.cut, tool.cut, 1e-6 * tool.cut) && near(r.fill, tool.fill, 1e-6 * tool.fill), 'cut and fill are the panel\'s figures (the same computation): ' + r.cut.toFixed(1) + ' / ' + r.fill.toFixed(1));
  for (const key of ['eg', 'fg']) {
    const m = r.meshes[key], mine = key === 'eg' ? eg : fg;
    let worst = 0, n = 0, zbad = 0;
    for (let i = 0; i < m.depth.length; i += Math.max(1, Math.floor(m.depth.length / 3000))) {
      if (m.depth[i] >= 1e8) continue;
      const x = m.positions[3 * i] + o.x, y = m.positions[3 * i + 1] + o.y;
      const a = eg.elevationAt(x, y), b = fg.elevationAt(x, y);
      if (a === null || b === null) continue;
      n++; worst = Math.max(worst, Math.abs(m.depth[i] - (b - a)));
      const z = m.positions[3 * i + 2] / 5 + o.z, zs = mine.elevationAt(x, y);
      if (zs !== null) zbad = Math.max(zbad, Math.abs(z - zs));
    }
    ok(n > 500 && worst < 0.02, key + ': depth at ' + n + ' sampled vertices matches the two surfaces (worst ' + worst.toFixed(4) + ' m; the sample point sits on a triangle edge, so a point lookup may read the neighbor)');
    ok(zbad < 0.02, key + ': sampled vertices lie on their surface (worst ' + zbad.toFixed(4) + ')');
    let span = 0, tot = 0;
    for (const d of triangles(m)) { tot++; if (d.every((v) => v < 1e8) && Math.min(...d) < -1e-4 && Math.max(...d) > 1e-4) span++; }
    ok(span === 0, key + ': no drawn triangle spans the zero line (' + tot + ' triangles)', span);
  }
  // before: the grid picture's cost
  const PL = await imp('platform.js');
  const bb = fg.stats().bounds, cell = Math.max(0.25, Math.sqrt(((bb.maxX - bb.minX) * (bb.maxY - bb.minY)) / 60000));
  t0 = Date.now(); PL.depthMap(eg, fg, { cell, region: regions, maxCells: 240000 });
  console.log(`  note the grid way (the old picture's cells) took ${Date.now() - t0} ms for ${(((bb.maxX - bb.minX) * (bb.maxY - bb.minY)) / cell / cell) | 0} cells of ${cell.toFixed(2)} m`);
  ok(ms < 3000, 'built within 3 seconds', ms);
} else console.log('  note no showcase fixture here: this section is skipped');

section('FX.1093: a kept volume surface drawn by depth in 3D');
{
  const SVU = await imp('surface-volume-ui.js');
  const mk = (p) => SVU.createSurfaceVolume({ root: null, el: () => ({}), project: () => p, units: () => 'm', say() {}, redraw() {} });
  // a pair that is not the existing / proposed ground: two extra-style surfaces, an outline over the left half
  const base = square(() => 0), comp = square((x) => 0.1 * x - 0.5);
  const fakeP = { volSurfaces: () => [], volCompare: () => null, volOutlines: () => [] };
  ok(mk(fakeP).exact3d() === null, 'no kept volume surface: nothing to draw (null)');
  fakeP.volSurfaces = () => [{ id: 'vs1', name: 'Test', base: 'eg', comp: 'fg', method: 'prism', show: false }];
  ok(mk(fakeP).exact3d() === null, 'a kept surface that is switched off draws nothing');
  const rec = { id: 'vs1', name: 'Pad cut', base: 'eg', comp: 'sf1', method: 'prism', outline: 'ftA', show: true };
  const poly = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 10 }, { x: 0, y: 10 }];
  const P2 = { volSurfaces: () => [rec], volCompare: () => SV.compareSurfaces(base, comp, { region: [poly] }), volOutlines: () => [{ key: 'ftA', kind: 'line', name: 'A', poly }] };
  const spec = mk(P2).exact3d();
  ok(spec && spec.base === 'eg' && spec.comp === 'sf1' && spec.regions?.length === 1, 'the spec carries the record\'s own two surfaces and its outline');
  const bd = SV.bands(SV.compareSurfaces(base, comp, { region: [poly] }).maxCut, SV.compareSurfaces(base, comp, { region: [poly] }).maxFill);
  ok(spec.shader.step === bd.step && spec.shader.nCut === bd.nc && spec.shader.nFill === bd.nf && spec.shader.cut.length === bd.nc && spec.shader.fill.length === bd.nf, 'the bands are the record\'s own (surface-volume.js bands), not the plan map\'s', spec.shader);
  ok(spec.shader.legend.length === bd.nc + bd.nf && spec.shader.legend.every((r) => /^#[0-9a-f]{6}$/.test(r.color) && r.text), 'the legend has one row per band, with the plan\'s words');
  const input = { eg: base, fg: null, extraSurfaces: [{ id: 'sf1', surface: comp }] };
  const r = S3.cutFillForPair(input, 1, spec);
  ok(r && r.meshes.eg && r.meshes['xs:sf1'] && !r.meshes.fg, 'meshes come back under the scene keys eg and xs:sf1');
  // depth: inside the outline (x < 6) the depth is comp - base = 0.1x - 0.5; outside (x > 6) it is the plain ground
  let inBad = 0, outBad = 0, nIn = 0, nOut = 0;
  for (const key of ['eg', 'xs:sf1']) {
    const m = r.meshes[key];
    for (let i = 0; i < m.depth.length; i++) {
      const x = m.positions[3 * i];
      if (x < 6 - 1e-9) { nIn++; if (Math.abs(m.depth[i] - (0.1 * x - 0.5)) > 1e-6) inBad++; }
      else if (x > 6 + 1e-9) { nOut++; if (m.depth[i] < 1e8) outBad++; }
    }
  }
  ok(nIn > 0 && nOut > 0 && inBad === 0, 'inside the outline every vertex carries comp minus base (' + nIn + ' vertices)', inBad);
  ok(outBad === 0, 'outside the outline the ground is plain (depth OUTSIDE) (' + nOut + ' vertices)', outBad);
  const noOut = S3.cutFillForPair(input, 1, { ...spec, regions: null });
  ok(noOut.meshes.eg.depth.every((d) => d < 1e8), 'no outline: the whole overlap is colored');
  ok(S3.cutFillForPair({ eg: base, extraSurfaces: [] }, 1, spec) === null, 'a missing surface answers null (the view keeps plain colors and says so)');
  // the same zero-line rule as the panel: totals equal the record's figures
  ok(near(S3.cutFillForPair(input, 1, { ...spec, regions: null }).cut, SV.compareSurfaces(base, comp).cut), 'the figures are the panel\'s');
}

section('A large pair stays quick');
{
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pts = [], pts2 = [];
  for (let i = 0; i < 50500; i++) { const x = 3000 * rnd(), y = 3000 * rnd(); const z = 500 + 20 * Math.sin(x / 300) + 15 * Math.cos(y / 400); pts.push({ x, y, z }); pts2.push({ x, y, z: z + 3 * Math.sin(x / 90) }); }
  const a = buildSurface({ points: pts }).surface, b = buildSurface({ points: pts2.map((q) => ({ ...q, x: q.x + 0.37 * Math.sin(q.y)  })) }).surface;
  const nT = (a.tris.length + b.tris.length) / 3;
  const t0 = Date.now();
  const r = CF.cutFillMeshes(a, b, { origin: { x: a.ox, y: a.oy, z: 400 }, exag: 2, regions: null, normals: { eg: S3.creaseNormals(a, 2), fg: S3.creaseNormals(b, 2) } });
  const ms = Date.now() - t0;
  console.log(`  note ${nT} triangles (two surfaces), ${r.ok ? r.pieces + ' pieces' : r.why}, ${ms} ms`);
  ok(r.ok, 'a pair of about 100,000 triangles each is built the exact way (' + (r.ok ? '' : r.why) + ')');
  ok(ms < 20000, 'within 20 seconds (' + ms + ' ms)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
