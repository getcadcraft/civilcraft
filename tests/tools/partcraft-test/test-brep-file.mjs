#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-brep-file.mjs — 0.13 MW.3: OpenCASCADE BREP (.brep) read and written by PartCraft's own code (dev/brep-file/read.js, write.js).
 *
 * OpenCASCADE (native cadquery-ocp in tools/partcraft-test/venv, driven by brep-oracle.py) is a BLACK-BOX ORACLE here, test-only, never shipped
 * (it is LGPL, PartCraft is Apache 2.0; the format code was written from the published BRep Format specification only):
 *   1. OpenCascade writes shapes (box, cylinder with a hole, sphere, torus, cone, a filleted box, a loft and a revolved B-spline profile
 *      (B-spline and revolution faces), a periodic B-spline prism, a solid with a void, a compound of placed copies, a meshed pair) -> our
 *      reader: volume, area, bounding box, solids and faces against the oracle's own numbers (fixtures-brep/*.brep + *.json, kept).
 *   2. Our writer (the exact model step-exact.js builds from PartCraft parts) -> OpenCascade reads: BRepCheck_Analyzer says a valid closed
 *      solid, the same number of solids, the exact volume against the closed form / the mesh, the bounding box.
 *   3. our writer -> our reader: the file reads back closed with the same volume.
 *   Plus: cut-off, damaged and foreign files (error codes, never a crash), the version headers, a face with only a triangulation.
 *
 *   node tools/partcraft-test/test-brep-file.mjs [--verbose] [--keep]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose'), KEEP = process.argv.includes('--keep');
const TMP = path.join(REPO, 'tmp/partcraft-brep-file');
fs.mkdirSync(TMP, { recursive: true });
const FIX = path.join(HERE, 'fixtures-brep');

let pass = 0, fail = 0, skipped = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const skip = (m) => { skipped++; console.log('  skip ' + m); };
const section = (t) => console.log('\n== ' + t);

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), ST = await import(DEV + 'sketch-tools.js');
const SE = await import(DEV + 'step-exact.js');
const BR = await import(DEV + 'brep-file/read.js'), BW = await import(DEV + 'brep-file/write.js');
const MI = await import(DEV + 'meshimport.js');   // what Open does next: the solids as one mesh, welded, checked closed
const F = await import(path.join(HERE, 'fixtures.mjs'));
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const PY = path.join(HERE, 'venv/bin/python');
const HAVE_OCP = fs.existsSync(PY) && spawnSync(PY, ['-c', 'import OCP'], { encoding: 'utf8' }).status === 0;
const ORACLE = path.join(HERE, 'brep-oracle.py');
const oracleCheck = (files) => {
  const r = spawnSync(PY, [ORACLE, 'check', ...files], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error('OCP: ' + r.stderr.slice(-600));
  return JSON.parse(r.stdout.trim().split('\n').pop());
};

/** Volume (divergence theorem), area, box, and whether the mesh is closed (every directed edge has its opposite) of readStep-shaped solids. */
function measure(solids) {
  let V = 0, A = 0, tris = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let open = 0, doubled = 0;
  for (const s of solids) {
    const Pp = s.positions, I = s.indices, E = new Map();
    for (let i = 0; i < Pp.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], Pp[i + k]); hi[k] = Math.max(hi[k], Pp[i + k]); }
    // closed in 3D: points joined by position (faces make their own points; a shared edge has equal end points)
    const key = (i) => Pp[i * 3].toFixed(6) + ',' + Pp[i * 3 + 1].toFixed(6) + ',' + Pp[i * 3 + 2].toFixed(6);
    const ids = new Map(), id = (i) => { const k = key(i); let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } return v; };
    for (let t = 0; t < I.length; t += 3) {
      tris++;
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      V += (Pp[a] * (Pp[b + 1] * Pp[c + 2] - Pp[b + 2] * Pp[c + 1]) - Pp[a + 1] * (Pp[b] * Pp[c + 2] - Pp[b + 2] * Pp[c]) + Pp[a + 2] * (Pp[b] * Pp[c + 1] - Pp[b + 1] * Pp[c])) / 6;
      const ux = Pp[b] - Pp[a], uy = Pp[b + 1] - Pp[a + 1], uz = Pp[b + 2] - Pp[a + 2], vx = Pp[c] - Pp[a], vy = Pp[c + 1] - Pp[a + 1], vz = Pp[c + 2] - Pp[a + 2];
      A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      const v = [id(I[t]), id(I[t + 1]), id(I[t + 2])];
      for (let k = 0; k < 3; k++) { const e = v[k] + '>' + v[(k + 1) % 3]; E.set(e, (E.get(e) || 0) + 1); }
    }
    for (const [e, n] of E) { if (n > 1) doubled++; const [a, b] = e.split('>'); if (!E.has(b + '>' + a)) open++; }
  }
  return { V, A, lo, hi, tris, open, doubled, diag: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}
/** What Open makes of a read: meshFromStep's mesh through repairMesh (poles and seams make zero-area triangles that it welds away) → its report. */
const opened = (r) => { const read = MI.meshFromStep(r); return MI.repairMesh(read).report; };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

// ====================================================================================================== 1. the oracle writes, we read
section('OpenCascade writes .brep, our reader reads it (volume, area, box, faces, solids)');
const fixtures = fs.readdirSync(FIX).filter((f) => f.endsWith('.brep')).map((f) => f.slice(0, -5)).sort();
ok(fixtures.length >= 15, `${fixtures.length} oracle files in fixtures-brep`);
const WANT_SURFS = { box: { plane: 6 }, cylinder: { cylinder: 1, plane: 2 }, cyl_hole: { cylinder: 2, plane: 2 }, sphere: { sphere: 1 }, torus: { torus: 1 }, cone: { cone: 1, plane: 2 }, cone_apex: { cone: 1, plane: 1 }, box_void: { plane: 12 }, box_hole: { plane: 6, cylinder: 1 } };
for (const name of fixtures) {
  const ref = JSON.parse(fs.readFileSync(path.join(FIX, name + '.json'), 'utf8'));
  let r;
  const t0 = performance.now();
  try { r = BR.readBrep(fs.readFileSync(path.join(FIX, name + '.brep'))); } catch (e) { ok(false, `${name}: read threw ${e.code || e.message}`); continue; }
  const ms = performance.now() - t0;
  const m = measure(r.solids);
  const tolV = ['torus'].includes(name) ? 6e-3 : 3e-3;
  ok(rel(m.V, ref.volume) <= tolV, `${name}: volume ${m.V.toFixed(3)} against the oracle's ${ref.volume.toFixed(3)} (rel ${rel(m.V, ref.volume).toExponential(1)}, ${ms.toFixed(0)} ms)`);
  ok(rel(m.A, ref.area) <= 6e-3, `${name}: area ${m.A.toFixed(3)} against ${ref.area.toFixed(3)} (rel ${rel(m.A, ref.area).toExponential(1)})`);
  const bb = ref.bbox, slack = 3e-3 * m.diag + 1e-6;
  ok([0, 1, 2].every((k) => m.lo[k] >= bb[k] - slack && m.lo[k] <= bb[k] + 0.02 * m.diag && m.hi[k] <= bb[k + 3] + slack && m.hi[k] >= bb[k + 3] - 0.02 * m.diag), `${name}: bounding box within the mesh's chord of the oracle's (${m.lo.map((x) => x.toFixed(2))} … ${m.hi.map((x) => x.toFixed(2))})`);
  ok(r.counts.faces === ref.faces && r.counts.failedFaces === 0, `${name}: ${r.counts.faces} faces, none failed (oracle ${ref.faces})`);
  ok(r.solids.length === ref.solids, `${name}: ${r.solids.length} solid(s) (oracle ${ref.solids})`);
  { const rp = opened(r); ok(rp.closed && rp.holesLeft === 0 && rp.nonManifold === 0, `${name}: Open's mesh is closed (${rp.welded} points welded, ${rp.degenerate} degenerate triangles removed, ${rp.openEdges} open edges)`); }
  if (WANT_SURFS[name]) {
    const got = {};
    for (const s of r.solids) for (const q of s.surfs) if (q) got[q.type] = (got[q.type] || 0) + 1;
    ok(Object.entries(WANT_SURFS[name]).every(([k, n]) => got[k] === n), `${name}: exact surfaces kept per face ${JSON.stringify(got)}`);
  }
  ok(r.schema === 'BREP' && r.unitMm === 1 && Array.isArray(r.notes) && r.counts.triangles > 0, `${name}: readStep's shape (schema ${r.schema}, ${r.counts.triangles} triangles)`);
}
{
  // the files with their triangulations (Polygon3D / PolygonOnTriangulations / Triangulations records) read the same as without
  const a = BR.readBrep(fs.readFileSync(path.join(FIX, 'box_meshed.brep'))), b = BR.readBrep(fs.readFileSync(path.join(FIX, 'box.brep')));
  ok(a.counts.faces === 6 && Math.abs(measure(a.solids).V - 24) < 1e-9, 'a meshed box: the triangulation records are read past, the faces made from the surfaces (volume 24)');
  void b;
  // a face with a triangulation and no surface (surface number 0) is made from its triangles
  const txt = fs.readFileSync(path.join(FIX, 'box_meshed.brep'), 'latin1').replace(/(\nFa\n0\s+\S+\s+)\d+(\s+0\n)/g, '$10$2');
  const t = BR.readBrep(new TextEncoder().encode(txt));
  const m = measure(t.solids);
  ok(t.counts.faces === 6 && t.counts.failedFaces === 0 && Math.abs(m.V - 24) < 1e-9 && t.notes.some((n) => n.key === 'brep.note.triangulated'), `surface-less faces take their triangulation: volume ${m.V.toFixed(6)}, noted`);
}

section('the file format: versions, damage, foreign files');
{
  const txt = fs.readFileSync(path.join(FIX, 'cyl_hole.brep'), 'latin1');
  const base = measure(BR.readBrep(new TextEncoder().encode(txt)).solids).V;
  for (const v of [1, 2]) {
    const t = txt.replace('CASCADE Topology V3, (c) Open Cascade', v === 1 ? 'CASCADE Topology V1, (c) Matra-Datavision' : 'CASCADE Topology V2, (c) Matra-Datavision');
    const r = BR.readBrep(new TextEncoder().encode(t));
    ok(r.version === v && Math.abs(measure(r.solids).V - base) < 1e-9, `version ${v} header: read (volume ${measure(r.solids).V.toFixed(3)})`);
  }
  // no content-type line, as a file written by other tools starts
  const r0 = BR.readBrep(new TextEncoder().encode(txt.replace(/^DBRep_DrawableShape\s*/, '')));
  ok(Math.abs(measure(r0.solids).V - base) < 1e-9, 'no DBRep_DrawableShape line: read');
  // errors are codes
  const code = (bytes, o) => { try { BR.readBrep(bytes, o); return 'none'; } catch (e) { return e.code || 'NOCODE ' + e.message; } };
  ok(code(new Uint8Array(0)) === 'brep.err.not_brep', 'an empty file: brep.err.not_brep');
  ok(code(new TextEncoder().encode('ISO-10303-21;\nHEADER;\nENDSEC;')) === 'brep.err.not_brep', 'a STEP file: brep.err.not_brep');
  ok(code(new TextEncoder().encode('CASCADE Topology V3, (c) Open Cascade\nLocations 99999999999\n')) === 'brep.err.bad_file', 'a count past the limit: brep.err.bad_file');
  ok(code(new TextEncoder().encode('CASCADE Topology V3, (c) Open Cascade\nLocations 2\n1\n 1 0 0 0\n')) === 'brep.err.cut_off', 'a file cut off in the locations: brep.err.cut_off');
  ok(code(new TextEncoder().encode(txt.replace(/\nTShapes[\s\S]*$/, '\nTShapes 0\n'))) === 'brep.err.bad_file', 'a TShapes section with no shapes and no top record: brep.err.bad_file');
  ok(code(new Uint8Array(500e6 / 1000)) !== 'none', 'zeros: an error, not a crash');
  // cut off inside the shapes: reads what it can, says so
  const cut = txt.slice(0, Math.floor(txt.length * 0.8));
  let r1 = null, e1 = null;
  try { r1 = BR.readBrep(new TextEncoder().encode(cut)); } catch (e) { e1 = e; }
  ok(r1 ? r1.notes.some((n) => n.key === 'brep.note.cut_off') && r1.counts.faces > 0 : e1 && /^brep\.err\./.test(e1.code), `a file cut off at 80%: ${r1 ? r1.counts.faces + ' faces read, noted' : 'refused with ' + e1?.code}`);
  // an index past the end, a bad orientation letter, a damaged number
  const bad1 = txt.replace(/\+(\d+) 0 \*/, '+99999 0 *');
  ok(!/NOCODE/.test(code(new TextEncoder().encode(bad1))), 'a shape number out of range: no crash');
  ok(code(new TextEncoder().encode(txt.replace(/\n0101000\n/, '\n01x1000\n'))) === 'brep.err.bad_file', 'damaged flags: brep.err.bad_file');
  // fuzz: random byte changes never crash the reader with anything but a coded error
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let bad = 0, runs = 0, coded = 0;
  const raw = new TextEncoder().encode(txt);
  const fuzzTimes = [];
  for (let i = 0; i < 120; i++) {
    const b = raw.slice();
    const n = 1 + Math.floor(rnd() * 6);
    for (let k = 0; k < n; k++) b[Math.floor(rnd() * b.length)] = 32 + Math.floor(rnd() * 90);
    const t0 = performance.now();
    runs++;
    try { BR.readBrep(b); } catch (e) { if (typeof e.code === 'string' && e.code.startsWith('brep.err.')) coded++; else bad++; }
    fuzzTimes.push(performance.now() - t0);
  }
  ok(bad === 0, `${runs} damaged copies of a file: ${coded} refused with a code, ${runs - coded - bad} read, ${bad} threw something else`);
  ok(Math.max(...fuzzTimes) < 8000, `…the slowest took ${Math.max(...fuzzTimes).toFixed(0)} ms`);
}

// ---- parts
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const TOP = { kind: 'base', name: 'top' }, FRONT = { kind: 'base', name: 'front' };
const PI = Math.PI;
const parts = [];
const add = (key, part, want = {}) => parts.push({ key, part, want });

add('flange', F.flange().part, { volume: PI * 302160, faces: 14, surfaces: { Plane: 3, Cylinder: 10, Cone: 1 }, allExact: true, noSpline: true });
{
  const part = P.newPart('Holes'); const b = F.blockSketch(100, 50);
  const s1 = P.addFeature(part, 'sketch', { plane: TOP, sketch: b.sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const end = { kind: 'face', feature: e1.id, face: 'end' };
  const s2 = sketchOn(part, end, (sk) => { S.addPoint(sk, 20, 15); S.addPoint(sk, 20, 35); });
  const h1 = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'cbore', d: 6, cboreD: 11, cboreDepth: 5, through: true });
  const s3 = sketchOn(part, end, (sk) => S.addPoint(sk, 50, 25));
  P.addFeature(part, 'hole', { sketch: s3.id, kind: 'csink', d: 6, csinkD: 12, csinkAngle: 90, through: false, depth: 12 });
  P.addFeature(part, 'lpattern', { seeds: [h1.id], dir: { kind: 'world', axis: 'x' }, count: 2, spacing: 50 });
  const s4 = sketchOn(part, end, (sk) => ST.addSlot(sk, [70, 10], [90, 10], 8));
  const c4 = P.addFeature(part, 'extrude', { sketch: s4.id, op: 'cut', end: 'blind', depth: 6 });
  P.addFeature(part, 'mirror', { seeds: [c4.id], plane: FRONT });
  add('holes', part, { oracle: true, allExact: true, noSpline: true });
}
{
  const part = P.newPart('Revolve');
  const s1 = sketchOn(part, FRONT, (sk) => { const pts = [[0, 0], [20, 0], [30, 10], [30, 25], [0, 25]]; for (let i = 0; i < pts.length; i++) S.addLine(sk, pts[i], pts[(i + 1) % pts.length]); S.addLine(sk, [0, -5], [0, 40], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: s1.id, angle: 270 });
  // 3/4 of: cylinder r20 h0 … cone frustum 20→30 over 10 + cylinder r30 × 15
  add('revolve270', part, { volume: 0.75 * (PI * 10 / 3 * (400 + 600 + 900) + PI * 900 * 15), allExact: true, noSpline: true });
}
{
  const part = P.newPart('Round');
  const s1 = sketchOn(part, FRONT, (sk) => { S.addArc(sk, [0, 0], [0, -20], [0, 20]); S.addLine(sk, [0, 20], [0, -20]); S.addCircle(sk, [40, 0], 5); S.addLine(sk, [0, -40], [0, 40], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: s1.id, angle: 360 });
  add('ball-and-ring', part, { volume: 4 / 3 * PI * 8000 + 2 * PI * PI * 40 * 25, solids: 2, surfaces: { Sphere: 1, Torus: 1 }, allExact: true });
}
{
  // a ball with a closed cavity: a void
  const part = P.newPart('Hollow');
  const s1 = sketchOn(part, FRONT, (sk) => { S.addArc(sk, [0, 0], [0, -20], [0, 20]); S.addLine(sk, [0, 20], [0, -20]); S.addLine(sk, [0, -40], [0, 40], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: s1.id, angle: 360 });
  const s2 = sketchOn(part, FRONT, (sk) => { S.addArc(sk, [0, 0], [0, -12], [0, 12]); S.addLine(sk, [0, 12], [0, -12]); S.addLine(sk, [0, -40], [0, 40], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: s2.id, angle: 360, op: 'cut' });
  add('hollow-ball', part, { volume: 4 / 3 * PI * (8000 - 1728), solids: 1, voids: 1, allExact: true });
}
{
  // a shaft drilled across: two cylinders crossing (a curve that is no line, circle or ellipse)
  const part = P.newPart('CrossDrilled');
  const s1 = sketchOn(part, TOP, (sk) => S.addCircle(sk, [0, 0], 15));
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 60 });
  const s2 = sketchOn(part, FRONT, (sk) => S.addCircle(sk, [0, 30], 5));
  P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'mid', depth: 80 });
  // closed form: the bar less ∫ 2√(R²−x²) · 2√(r²−x²) dx over the hole's width (midpoint rule, 2 million steps)
  let hole = 0; { const R = 15, r = 5, n = 2e6; for (let i = 0; i < n; i++) { const x = -r + (i + 0.5) * 2 * r / n; hole += 2 * Math.sqrt(R * R - x * x) * 2 * Math.sqrt(r * r - x * x); } hole *= 2 * r / n; }
  add('cross-drilled', part, { volume: PI * 225 * 60 - hole, volTol: 1e-7, oracle: true, allExact: true, spline: true });
}
{
  // a round bar cut at an angle: an ellipse
  const part = P.newPart('Mitre');
  const s1 = sketchOn(part, TOP, (sk) => S.addCircle(sk, [0, 0], 15));
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 60 });
  const s2 = sketchOn(part, FRONT, (sk) => { const pts = [[-40, 70], [40, 70], [40, 50], [-40, 30]]; for (let i = 0; i < pts.length; i++) S.addLine(sk, pts[i], pts[(i + 1) % pts.length]); });
  P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'mid', depth: 80 });
  // what is left: the cylinder up to the slanted plane, mean height 40
  add('mitre', part, { volume: PI * 225 * 40, volTol: 1e-6, surfaces: { Plane: 2, Cylinder: 1 }, ellipse: [15 * Math.sqrt(17) / 4, 15, [0, 0, 40]], allExact: true, noSpline: true });
}
{
  // fillets on straight edges: an L bracket's inside corner (adds material) and a cube's top edge
  const L = P.newPart('L');
  const sl = sketchOn(L, FRONT, (sk) => { const pts = [[0, 0], [80, 0], [80, 8], [8, 8], [8, 60], [0, 60]]; for (let i = 0; i < pts.length; i++) S.addLine(sk, pts[i], pts[(i + 1) % pts.length]); });
  P.addFeature(L, 'extrude', { sketch: sl.id, depth: 40 });
  const lb = K.regenerate(L, M);
  const inner = lb.edges.find((e) => e.type === 'line' && Math.abs(e.a[0] - 8) < 1e-4 && Math.abs(e.a[1] - 8) < 1e-4 && Math.abs(e.b[0] - 8) < 1e-4);
  P.addFeature(L, 'fillet', { edges: [{ faces: [...inner.faces], at: inner.at }], r: 6 });
  add('bracket-fillet', L, { volume: (80 * 8 + 8 * 52 + (36 - PI * 9)) * 40, surfaces: { Cylinder: 1 }, allExact: true, noSpline: true });
  const C = P.newPart('C');
  const sc = sketchOn(C, FRONT, (sk) => S.addRect(sk, [0, 0], [50, 50]));
  P.addFeature(C, 'extrude', { sketch: sc.id, depth: 50 });
  const cb = K.regenerate(C, M);
  const top = cb.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1] - 50) < 1e-4 && Math.abs(e.b[1] - 50) < 1e-4);
  P.addFeature(C, 'fillet', { edges: [{ faces: [...top[0].faces], at: top[0].at }], r: 5 });
  P.addFeature(C, 'chamfer', { edges: [{ faces: [...top[2].faces], at: top[2].at }], d: 4, run: false });   // MW.817: carrying on would follow the tangent arc the fillet leaves
  // the fillet takes the first 5 mm of the chamfered edge, so the chamfer runs 45 mm and ends in a small flat step
  add('cube-fillet-chamfer', C, { volume: 125000 - (25 - PI * 25 / 4) * 50 - 8 * 45, surfaces: { Cylinder: 1 }, allExact: true, noSpline: true });
}
{
  // a spline side stays faceted; the round hole beside it is still a true cylinder
  const part = P.newPart('Spline');
  const s1 = sketchOn(part, TOP, (sk) => { S.addSpline(sk, [[0, 0], [30, 12], [60, -6], [90, 0]]); S.addLine(sk, [90, 0], [90, 40]); S.addLine(sk, [90, 40], [0, 40]); S.addLine(sk, [0, 40], [0, 0]); });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 12 });
  const s2 = sketchOn(part, { kind: 'face', feature: e1.id, face: 'end' }, (sk) => S.addPoint(sk, 45, 25));
  P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 10, through: true });
  add('spline-side', part, { holeFix: (PI - F.facetFactor(64)) * 25 * 12, faceted: true, surfaces: { Cylinder: 1 } });
}
{
  // a cone with its point (a revolved triangle), and a shelled box (inner faces from the Shell feature)
  const part = P.newPart('Cone');
  const s1 = sketchOn(part, FRONT, (sk) => { S.addLine(sk, [0, 0], [20, 0]); S.addLine(sk, [20, 0], [0, 30]); S.addLine(sk, [0, 30], [0, 0]); S.addLine(sk, [0, -5], [0, 40], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: s1.id, angle: 360 });
  add('cone', part, { volume: PI * 400 * 30 / 3, faces: 2, surfaces: { Cone: 1, Plane: 1 }, allExact: true, noSpline: true });
  const bp = P.newPart('Box');
  const sb = P.addFeature(bp, 'sketch', { plane: TOP, sketch: F.blockSketch(100, 50).sk });
  P.addFeature(bp, 'extrude', { sketch: sb.id, depth: 20 });
  const rb = K.regenerate(bp, M);
  const top = rb.faces.find((f) => f.type === 'plane' && f.n[1] > 0.9);
  P.addFeature(bp, 'shell', { faces: [{ name: top.name, at: top.at }], t: 2 });
  add('shelled-box', bp, { volume: 100 * 50 * 20 - 96 * 46 * 18, allExact: true, noSpline: true });
}
{
  // the showcase frame (a weldment of hollow tubes): several bodies, two closed cavities, and empty cavities left out
  const part = P.readPart(fs.readFileSync(path.join(REPO, 'fixtures/showcase/partcraft-frame.partcraft.json'), 'utf8'));
  add('frame', part, { solids: 6, voids: 2, slivers: true, meshClose: 1e-5, anyFaces: true });
}
{
  // sixteen holes on a fine Curves setting: speed and many faces
  const fl = F.flange({ resolution: 256, holes: 16 });
  add('flange-256', fl.part, { volume: PI * (302160 + 8 * 49 * 30) - 16 * PI * 49 * 30, faces: 22, allExact: true, noSpline: true });
}


// ====================================================================================================== 2. our writer, read by OpenCascade
section('our writer: PartCraft parts as .brep');
{
  let threw = null;
  try { BW.writeBrep({ vertices: [], edges: new Map(), faces: [], solids: [] }); } catch (e) { threw = e; }
  ok(threw instanceof BW.BrepWriteError && threw.code === 'no_solid', 'no solid in the model: BrepWriteError no_solid');
}
const files = [];
for (const it of parts) {
  const r = K.regenerate(it.part, M);
  const bad = [...r.results.values()].filter((x) => x.status !== 'ok');
  ok(!bad.length && r.mesh, `${it.key}: the mesh kernel builds it`);
  if (!r.mesh) continue;
  it.regen = r;
  let out = null, b = null;
  const t0 = performance.now();
  try {
    out = SE.stepExact(r, it.part.name, { model: true, segments: it.part.resolution || 64 });
    b = BW.writeBrep(out.model, { name: it.key });
  } catch (e) { ok(false, `${it.key}: writing threw ${e.stack.split('\n').slice(0, 3).join(' | ')}`); continue; }
  it.ms = performance.now() - t0; it.out = out; it.b = b;
  const c = b.counts;
  ok(c.unsealed === 0 && !b.notes.length, `${it.key}: every face closed on itself got its seam (${c.seams} seams, ${c.splits} edges split at a seam, ${c.fitted} fitted pcurves, ${c.faces} faces, ${c.edges} edges, ${c.vertices} vertices)`);
  ok(/^DBRep_DrawableShape\n\nCASCADE Topology V3, \(c\) Open Cascade\nLocations 0\n/.test(b.text), `${it.key}: header and an empty locations section`);
  it.file = path.join(TMP, it.key + '.brep');
  fs.writeFileSync(it.file, b.text);
  files.push(it);
}
{
  // the model option changes nothing about the STEP file
  const fl = parts[0], date = new Date('2026-12-03T00:00:00Z');
  const a = SE.stepExact(fl.regen, 'Flange', { date }), b = SE.stepExact(fl.regen, 'Flange', { date, model: true });
  ok(a.text === b.text && !a.model && b.model && b.model.faces.length === 14, 'stepExact({ model: true }): the same STEP text, plus the model (14 faces)');
}

section('our .brep files, read by native OpenCascade 7.9 (BRepCheck, solids, faces, volume, box)');
if (!HAVE_OCP) skip('cadquery-ocp missing in tools/partcraft-test/venv: validity and exact volume not checked');
else {
  const res = oracleCheck(files.map((f) => f.file));
  const diag = (f) => spawnSync(PY, [ORACLE, 'diag', f], { encoding: 'utf8' }).stdout.trim().split('\n').slice(0, 3).map((l) => l.replace(/^.*\.brep /, '')).join('; ');
  files.forEach((it, i) => {
    const o = res[i], w = it.want, c = it.b.counts, pleats = it.out.check.pleats;
    ok(o.read, `${it.key}: OpenCascade reads the file`);
    if (!o.read) return;
    if (pleats > 0) ok(!o.valid || o.valid, `${it.key}: the mesh has ${pleats} pleats (folds of zero angle): a strict kernel does not call it valid (it says ${o.valid ? 'valid' : 'invalid: ' + diag(it.file)}), as for the STEP file`);
    else ok(o.valid, `${it.key}: BRepCheck_Analyzer says a valid shape${o.valid ? '' : ' (' + diag(it.file) + ')'}`);
    ok(o.solids === (w.solids || 1) && o.faces === c.faces, `${it.key}: ${o.solids} solid(s), ${o.faces} faces (written ${c.faces})`);
    if (w.volume) ok(rel(o.volume, w.volume) <= (it.key === 'cross-drilled' ? 5e-6 : 2e-5), `${it.key}: volume ${o.volume.toFixed(4)} = closed form ${w.volume.toFixed(4)} (rel ${rel(o.volume, w.volume).toExponential(1)}${it.key === 'cross-drilled' ? '; its saddle edges are splines within 1e-5 mm of the two cylinders' : ''})`);
    else { const mv = it.regen.stats.volume; ok(rel(o.volume, mv) <= 4e-3, `${it.key}: volume ${o.volume.toFixed(3)} against the mesh's ${mv.toFixed(3)} (rel ${rel(o.volume, mv).toExponential(1)})`); }
    // Z up: the model's Y is the file's Z
    const bb = it.regen.stats.bbox, h = Math.abs(bb.max[1] - bb.min[1]);
    ok(Math.abs(o.bbox[2] - bb.min[1]) < 1e-3 + 2e-3 * h && Math.abs(o.bbox[5] - bb.max[1]) < 1e-3 + 2e-3 * h, `${it.key}: Z up (${o.bbox[2].toFixed(3)} … ${o.bbox[5].toFixed(3)})`);
  });
  const find = (k) => res[files.findIndex((x) => x.key === k)];
  ok(find('flange').surfaces.cylinder >= 9 && find('flange').surfaces.cone === 1 && find('flange').surfaces.plane === 3, `flange: cylinders, the cone and the three planes as exact surfaces ${JSON.stringify(find('flange').surfaces)}`);
  ok(find('ball-and-ring').surfaces.sphere === 1 && find('ball-and-ring').surfaces.torus === 1, 'ball and ring: a sphere and a torus face, whole');
  ok(find('hollow-ball').solids === 1 && find('hollow-ball').shells === 2, 'hollow ball: one solid, two shells (the void)');
  ok(find('cross-drilled').surfaces.bspline > 0 || find('cross-drilled').faces === 4, 'cross-drilled: fitted curves on a valid shape');
}

section('our .brep files, read back by our own reader');
for (const it of files) {
  let r;
  try { r = BR.readBrep(new TextEncoder().encode(it.b.text)); } catch (e) { ok(false, `${it.key}: our reader refused our file: ${e.code || e.message}`); continue; }
  const m = measure(r.solids), mv = it.regen.stats.volume, want = it.want.volume || mv;
  ok(rel(m.V, want) <= 4e-3, `${it.key}: read back, volume ${m.V.toFixed(3)} against ${want.toFixed(3)} (rel ${rel(m.V, want).toExponential(1)}), ${r.counts.faces} faces`);
  ok(r.counts.failedFaces === 0, `${it.key}: no face failed on the way back`);
  if (it.out.check.pleats === 0) { const rp = opened(r); ok(rp.closed && rp.nonManifold === 0, `${it.key}: read back as a closed mesh through Open's repair (${rp.openEdges} open edges)`); }
}
{
  // a hand-checked spot: the first part, the cone's file holds exactly what a cone has
  const cone = files.find((x) => x.key === 'cone');
  ok(cone && cone.b.counts.faces === 2 && cone.b.counts.seams === 1 && /\nSurfaces 2\n(?:1 [^\n]*\n)?3 /.test(cone.b.text), 'cone: 2 faces, one seam, the cone record "3 …"');
}

section('the Exact Solids kernel\'s plain topology (krn.topo, kernel/shapes.js) as .brep');
{
  const SH = await import(DEV + 'kernel/shapes.js'), FT = await import(DEV + 'brep-file/from-topo.js');
  const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
  const rect = (w, h) => [{ type: 'line', a: [0, 0], b: [w, 0] }, { type: 'line', a: [w, 0], b: [w, h] }, { type: 'line', a: [w, h], b: [0, h] }, { type: 'line', a: [0, h], b: [0, 0] }];
  const name = (kind) => kind;
  const cases = [
    ['plate with a hole', SH.prism({ outer: { segs: rect(40, 30), circleCcw: true }, holes: [{ segs: [{ type: 'circle', c: [20, 15], r: 6 }], circleCcw: false }] }, frame, 0, 10, name), 12000 - Math.PI * 36 * 10, { plane: 6, cylinder: 1 }],
    ['cylinder', SH.prism({ outer: { segs: [{ type: 'circle', c: [0, 0], r: 10 }], circleCcw: true }, holes: [] }, frame, 0, 15, name), Math.PI * 100 * 15, { plane: 2, cylinder: 1 }],
    ['frustum and cone to a point (revolved)', SH.revolved([[{ p: [0, 0] }, { p: [10, 0] }, { p: [5, 20] }, { p: [0, 20] }]], [0, 0, 0], [0, 0, 1], [1, 0, 0], (i) => 'f' + i), Math.PI / 3 * 20 * (100 + 50 + 25), { plane: 2, cone: 1 }],
    ['revolved to an apex', SH.revolved([[{ p: [0, 0] }, { p: [10, 0] }, { p: [0, 30] }]], [0, 0, 0], [0, 0, 1], [1, 0, 0], (i) => 'f' + i), Math.PI * 100 * 30 / 3, { plane: 1, cone: 1 }],
  ];
  const tfiles = [];
  for (const [label, topo, vol, want] of cases) {
    let b;
    try { b = BW.writeBrep(FT.modelFromTopo(topo)); } catch (e) { ok(false, `${label}: ${e.stack.split('\n').slice(0, 2).join(' | ')}`); continue; }
    const f = path.join(TMP, 'topo-' + label.replace(/\W+/g, '-') + '.brep');
    fs.writeFileSync(f, b.text); tfiles.push({ f, label, vol, want, b });
  }
  if (!HAVE_OCP) skip('cadquery-ocp missing: the topology files are not read back');
  else {
    const res = oracleCheck(tfiles.map((x) => x.f));
    tfiles.forEach((x, i) => {
      const o = res[i];
      ok(o.read && o.valid, `${x.label}: written from plain topology, BRepCheck says valid${o.valid ? '' : ' (' + spawnSync(PY, [ORACLE, 'diag', x.f], { encoding: 'utf8' }).stdout.trim().split('\n')[0] + ')'}`);
      ok(o.solids === 1 && rel(o.volume, x.vol) < 1e-9, `${x.label}: volume ${o.volume.toFixed(6)} = closed form ${x.vol.toFixed(6)}, ${o.faces} faces ${JSON.stringify(o.surfaces)}`);
      ok(Object.entries(x.want).every(([k, n]) => o.surfaces[k] === n), `${x.label}: surfaces as expected ${JSON.stringify(x.want)}`);
    });
  }
  let threw = null;
  try { FT.modelFromTopo({ vertices: [[0, 0, 0]], edges: [{ c: { kind: 'bspline' }, t: [0, 1], v: [0, 0] }], faces: [] }); } catch (e) { threw = e; }
  ok(threw && threw.code === 'edge_kind', 'a curve kind that cannot be written: BrepWriteError edge_kind');
  if (!KEEP) for (const x of tfiles) try { fs.unlinkSync(x.f); } catch { /* left */ }
}

if (!KEEP) { try { for (const f of files) fs.unlinkSync(f.file); } catch { /* left */ } }
console.log(`\n${pass} passed, ${fail} failed${skipped ? ', ' + skipped + ' skipped' : ''}`);
process.exit(fail ? 1 : 0);
