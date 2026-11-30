#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * nurbs.mjs — 0.4 I.8 spike check: curved faces (B-spline surfaces, cylinders, tori …) against the truth the exporters
 * gave. The buildingSMART community NURBS samples come in pairs: <name>.ifc (advanced breps / B-spline faces) and
 * <name>.facet.ifc (the same shape tessellated by the exporting program). cc-ifc draws both; their bounding boxes,
 * surface areas and (for closed shapes) volumes must agree. The two buildingSMART specification models with advanced breps
 * (cube, basin) are checked against their own tessellated twins (basin-tessellation.ifc) or closed forms.
 *
 *   node tools/ifc-test/nurbs.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { IfcFile } = await import(path.join(ROOT, 'lib/ifc/model.js'));
const { Geometry } = await import(path.join(ROOT, 'lib/ifc/geometry.js'));
const { mul } = await import(path.join(ROOT, 'lib/ifc/geo-math.js'));
const { Mesh } = await import(path.join(ROOT, 'lib/ifc/geo-mesh.js'));
const { setManifold } = await import(path.join(ROOT, 'lib/ifc/geo-bool.js'));
const { default: Manifold } = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const MF = await Manifold(); MF.setup(); setManifold(MF);
const verbose = process.argv.includes('--verbose');
const CORPUS = '/var/www/CADCRAFT/testfiles/ifc-corpus';
const NURBS = path.join(CORPUS, 'community/IFC 4.0.2.1 (IFC 4)/NURBS');
const SPEC = path.join(CORPUS, 'IFC4.x-specification-models-main/models');
if (!fs.existsSync(NURBS)) { console.log('skipped: ' + NURBS + ' is not on this machine'); process.exit(0); }

let pass = 0, fail = 0;
const ok = (c, label) => { if (c) { pass++; if (verbose) console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label); } };

/** Everything a file draws, in metres, world coordinates: { box, area, volume, closed, notes }. */
function measure(file) {
  const f = IfcFile.open(new Uint8Array(fs.readFileSync(file)));
  const geo = new Geometry(f);
  const all = new Mesh();
  for (const p of geo.products()) for (const pc of geo.pieces(p)) all.append(geo.mesh(pc.geomId), pc.matrix);
  const u = geo.g.lengthUnit;
  const b = all.bounds();
  let area = 0;
  const P = all.pos, I = all.idx;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, bb = I[i + 1] * 3, c = I[i + 2] * 3;
    const x1 = P[bb] - P[a], y1 = P[bb + 1] - P[a + 1], z1 = P[bb + 2] - P[a + 2], x2 = P[c] - P[a], y2 = P[c + 1] - P[a + 1], z2 = P[c + 2] - P[a + 2];
    area += Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2) / 2;
  }
  return { box: b && { min: b.min.map((x) => x * u), max: b.max.map((x) => x * u) }, area: area * u * u, volume: all.volume() * u ** 3, tris: all.triangles, closed: closed(all), notes: [...geo.notes] };
}

function closed(m) {
  const { idx } = m.welded(1e-6 * Math.max(1e-9, ...['0', '1', '2'].map((k) => { const b = m.bounds(); return b ? b.max[k] - b.min[k] : 0; })));
  const e = new Map();
  for (let i = 0; i < idx.length; i += 3) for (let s = 0; s < 3; s++) { const a = idx[i + s], b = idx[i + (s + 1) % 3]; const k = a * 4294967296 + b; e.set(k, (e.get(k) || 0) + 1); }
  for (const [k, n] of e) { const a = Math.floor(k / 4294967296), b = k % 4294967296; if (n !== 1 || e.get(b * 4294967296 + a) !== 1) return false; }
  return e.size > 0;
}

// files where the exporter's own data is at fault for part of the shape (checked by hand): a looser area tolerance and why
const LOOSE = {
  'Bentley Building Designer/Faces/bspline surface.ifc': [0.06, 'two of its ten sheets point their edges at curves of other sheets and one marks a small loop as its outer bound; their boundaries are rebuilt along the surface (8 of 10 sheets within 1 %)'],
};

const pairs = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.facet\.ifc$/.test(n)) { const src = p.replace(/\.facet\.ifc$/, '.ifc'); if (fs.existsSync(src)) pairs.push([src, p]); } } })(NURBS);
pairs.sort();
const rows = [];
for (const [src, fac] of pairs) {
  const A = measure(src), B = measure(fac);
  const name = path.relative(NURBS, src);
  if (!A.box || !B.box) { ok(false, name + ': nothing drawn' + (A.notes.length ? ' (' + A.notes.join('; ') + ')' : '')); continue; }
  const size = Math.max(...[0, 1, 2].map((k) => B.box.max[k] - B.box.min[k]));
  const dev = Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(A.box.min[k] - B.box.min[k]), Math.abs(A.box.max[k] - B.box.max[k])]));
  const dArea = Math.abs(A.area - B.area) / (B.area || 1);
  const vol = A.closed && B.closed ? Math.abs(Math.abs(A.volume) - Math.abs(B.volume)) / (Math.abs(B.volume) || 1) : null;
  rows.push({ name, dev: dev / size, dArea, vol, tris: A.tris, notes: A.notes });
  ok(dev <= size * 0.02, name + ': box within 2 % of the exporter\'s facets (' + (100 * dev / size).toFixed(2) + ' %)');
  const loose = LOOSE[name];
  ok(dArea <= (loose ? loose[0] : 0.03), name + ': surface area within ' + (loose ? loose[0] * 100 : 3) + ' % (' + (100 * dArea).toFixed(2) + ' %, ' + A.tris + ' triangles)' + (loose ? ' — ' + loose[1] : ''));
  if (vol !== null) ok(vol <= 0.03, name + ': volume within 3 % (' + (100 * vol).toFixed(2) + ' %)');
  ok(!A.notes.length, name + ': drawn without notes' + (A.notes.length ? ' (' + A.notes.join('; ') + ')' : ''));
}
// buildingSMART specification models
const basin = path.join(SPEC, 'advanced-geometric-shape/basin-advanced-brep/basin-advanced-brep.ifc');
const basinT = path.join(SPEC, 'advanced-geometric-shape/basin-tessellation/basin-tessellation.ifc');
if (fs.existsSync(basin) && fs.existsSync(basinT)) {
  const A = measure(basin), B = measure(basinT);
  const dArea = Math.abs(A.area - B.area) / B.area;
  ok(dArea < 0.03 && !A.notes.length, 'basin advanced brep vs its tessellated twin: area within 3 % (' + (100 * dArea).toFixed(2) + ' %)');
}
const cube = path.join(SPEC, 'advanced-geometric-shape/cube-advanced-brep/cube-advanced-brep.ifc');
if (fs.existsSync(cube)) {
  const A = measure(cube);
  const s = A.box.max.map((x, k) => x - A.box.min[k]);
  // a twisted cube: a 1 × 1 square at z 0, the same square turned 30° at z 1, four B-spline sides. No closed form here;
  // web-ifc, run once as a black box on 2026-10-13, gives 0.837 m³ — the two must agree within 2 %
  ok(A.closed && Math.abs(Math.abs(A.volume) - 0.837) < 0.837 * 0.02 && !A.notes.length, 'cube advanced brep (B-spline sides): closed across B-spline and plane faces, ' + Math.abs(A.volume).toFixed(4) + ' m³ (reference 0.837)');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
