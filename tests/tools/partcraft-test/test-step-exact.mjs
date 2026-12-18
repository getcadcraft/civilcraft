#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-step-exact.mjs — 0.9.1 FIX-091-EXACT-STEP: exact STEP (a true B-rep) written from the mesh kernel's result (step-exact.js).
 *
 * Each part is built with the shipped mesh kernel (manifold-3d), written with stepExact(), and read back by readers that are
 * not ours:
 *   - native OpenCascade 7.9 (cadquery-ocp in tools/partcraft-test/venv): the shape is VALID (BRepCheck_Analyzer), one solid
 *     per body, the number of faces, their surface types, and the exact volume;
 *   - occt-import-js (another OpenCascade build, wasm): reads it, same number of B-rep faces.
 * Volumes are compared with closed forms where there is one, else with the exact kernel's volume (OpenCascade as a test-only
 * oracle, never shipped), else with the mesh kernel's at a fine Curves setting.
 * OpenCascade is LGPL: test-only here. Without it the read-back checks are skipped and the writer's own checks run.
 *
 *   node tools/partcraft-test/test-step-exact.mjs [--verbose] [--keep]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose'), KEEP = process.argv.includes('--keep');
const TMP = path.join(REPO, 'tmp/partcraft-test/step-exact');
fs.mkdirSync(TMP, { recursive: true });
const require = createRequire(import.meta.url);

let pass = 0, fail = 0, skipped = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const skip = (m) => { skipped++; console.log('  skip ' + m); };
const section = (t) => console.log('\n== ' + t);

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), ST = await import(DEV + 'sketch-tools.js');
const SE = await import(DEV + 'step-exact.js');
const F = await import(path.join(HERE, 'fixtures.mjs'));
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

// ---- second readers
const PY = path.join(HERE, 'venv/bin/python');
const HAVE_OCP = fs.existsSync(PY) && spawnSync(PY, ['-c', 'import OCP'], { encoding: 'utf8' }).status === 0;
const OCP_CODE = `
import sys, json
from OCP.STEPControl import STEPControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID, TopAbs_FACE, TopAbs_EDGE
from OCP.TopoDS import TopoDS
from OCP.BRepAdaptor import BRepAdaptor_Surface, BRepAdaptor_Curve
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.TopTools import TopTools_IndexedMapOfShape
from OCP.TopExp import TopExp
out = []
for f in sys.argv[1:]:
    r = STEPControl_Reader()
    if r.ReadFile(f) != 1:
        out.append({'read': False}); continue
    r.TransferRoots()
    sh = r.OneShape()
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(sh, g, 1e-11, False, False)
    a = GProp_GProps(); BRepGProp.SurfaceProperties_s(sh, a)
    fm = TopTools_IndexedMapOfShape(); TopExp.MapShapes_s(sh, TopAbs_FACE, fm)
    em = TopTools_IndexedMapOfShape(); TopExp.MapShapes_s(sh, TopAbs_EDGE, em)
    sm = TopTools_IndexedMapOfShape(); TopExp.MapShapes_s(sh, TopAbs_SOLID, sm)
    st = {}
    for i in range(1, fm.Extent() + 1):
        t = str(BRepAdaptor_Surface(TopoDS.Face_s(fm.FindKey(i))).GetType()).split('_')[-1]
        st[t] = st.get(t, 0) + 1
    ct = {}
    for i in range(1, em.Extent() + 1):
        t = str(BRepAdaptor_Curve(TopoDS.Edge_s(em.FindKey(i))).GetType()).split('_')[-1]
        ct[t] = ct.get(t, 0) + 1
    b = Bnd_Box(); BRepBndLib.AddOptimal_s(sh, b, False, False)
    x0, y0, z0, x1, y1, z1 = b.Get()
    out.append({'read': True, 'valid': bool(BRepCheck_Analyzer(sh).IsValid()), 'solids': sm.Extent(), 'faces': fm.Extent(), 'edges': em.Extent(),
                'volume': g.Mass(), 'area': a.Mass(), 'surfaces': st, 'curves': ct, 'bbox': [x0, y0, z0, x1, y1, z1]})
print(json.dumps(out))
`;
function ocpRead(files) {
  const r = spawnSync(PY, ['-c', OCP_CODE, ...files], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error('OCP: ' + r.stderr.slice(-600));
  return JSON.parse(r.stdout.trim().split('\n').pop());
}
let occt2 = null;
try { occt2 = await require('occt-import-js')(); } catch { /* skipped below */ }
let oc = null, B = null;
const OCCT = path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js');
if (fs.existsSync(OCCT)) { try { const { default: init } = await import(OCCT); oc = await init({ print: () => {}, printErr: () => {} }); B = await import(DEV + 'brep.js'); } catch { oc = null; } }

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
  P.addFeature(C, 'chamfer', { edges: [{ faces: [...top[2].faces], at: top[2].at }], d: 4 });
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
  // a modelled M10 thread on a boss: the helix has no analytic surface, so it stays faceted; the block stays exact
  const part = P.newPart('Boss'); const b = F.blockSketch(40, 40);
  const s1 = P.addFeature(part, 'sketch', { plane: TOP, sketch: b.sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  const s2 = sketchOn(part, { kind: 'face', feature: e1.id, face: 'end' }, (sk) => S.addCircle(sk, [20, 20], 5));
  P.addFeature(part, 'extrude', { sketch: s2.id, depth: 20 });
  const r0 = K.regenerate(part, M);
  const cyl = r0.faces.find((f) => f.type === 'cylinder');
  P.addFeature(part, 'thread', { faces: [{ name: cyl.name, at: cyl.at }], modelled: true });
  add('threaded-boss', part, { meshClose: 2e-3, faceted: true });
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

section('exact STEP from the mesh kernel: writing');
const files = [];
for (const it of parts) {
  const r = K.regenerate(it.part, M);
  const bad = [...r.results.values()].filter((x) => x.status !== 'ok');
  ok(!bad.length && r.mesh, `${it.key}: the mesh kernel builds it${bad.length ? ' (' + bad.map((x) => x.message).join('; ') + ')' : ''}`);
  if (!r.mesh) continue;
  it.regen = r;
  const t0 = performance.now();
  let out = null;
  try { out = SE.stepExact(r, it.part.name, { segments: it.part.resolution || 64 }); } catch (e) { ok(false, `${it.key}: stepExact threw ${e.message}`); continue; }
  it.ms = performance.now() - t0; it.out = out;
  ok(out.check && out.check.bodies >= 1 && out.check.demoted === 0 && out.check.unresolved === 0 && out.check.notMeasured === 0 && out.check.measuredFaces === out.counts.faces && out.check.worstMovedVolume < 1e-3 && out.check.worstMovedArea < 1e-3 && out.check.allowanceUsed < 1 && out.check.pleats >= 0,
    `${it.key}: the writer's check of its own output passes untouched: every face measured (${out.check?.measuredFaces}), exact against mesh within ${(out.check?.worstVolume ?? 0).toExponential(1)} (volume) and ${(out.check?.worstArea ?? 0).toExponential(1)} (area), the mesh's own facets allowed for (${((out.check?.allowanceUsed ?? 0) * 100).toFixed(0)}% of the allowance used), corners moved ${(out.check?.worstMovedVolume ?? 0).toExponential(1)}, ${out.check?.pleats} pleats (folds in the mesh; reported, not demoted)`);
  const c = out.counts;
  ok(/^ISO-10303-21;/.test(out.text) && /ADVANCED_BREP_SHAPE_REPRESENTATION\(/.test(out.text) && !/FACETED_BREP|POLY_LOOP/.test(out.text) && /SI_UNIT\(\.MILLI\.,\.METRE\.\)/.test(out.text), `${it.key}: an advanced B-rep in millimetres, no faceted B-rep (${c.faces} faces, ${c.edges} edges, ${it.ms.toFixed(0)} ms)`);
  if (it.want.allExact) ok(c.faceted === 0 && !out.demoted.length, `${it.key}: every face on its exact surface (${c.exact} exact, ${c.faceted} faceted${out.demoted.length ? ', demoted ' + out.demoted.join(',') : ''})`);
  if (it.want.faceted) ok(c.faceted > 0 && c.exact > 0, `${it.key}: faceted where there is no analytic surface (${c.faceted}), exact elsewhere (${c.exact})`);
  if (it.want.noSpline) ok(c.spline === 0, `${it.key}: only lines, circles and ellipses (${c.line} / ${c.circle} / ${c.ellipse}), no fitted curve`);
  if (it.want.spline) ok(c.spline > 0 && out.maxDev <= SE.FIT_TOL, `${it.key}: ${c.spline} fitted curves, within ${out.maxDev.toExponential(1)} mm of both surfaces (limit ${SE.FIT_TOL})`);
  if (it.want.ellipse) {
    const m = /ELLIPSE\('',#(\d+),([-+0-9.E]+),([-+0-9.E]+)\)/.exec(out.text), [ea, eb, ec] = it.want.ellipse;
    const pl = m && new RegExp('#' + m[1] + "=AXIS2_PLACEMENT_3D\\('',#(\\d+),").exec(out.text);
    const cpt = pl && new RegExp('#' + pl[1] + "=CARTESIAN_POINT\\('',\\(([^)]*)\\)\\)").exec(out.text)?.[1].split(',').map(Number);
    ok(m && Math.abs(+m[2] - ea) < 1e-12 * ea && Math.abs(+m[3] - eb) < 1e-12 && cpt && cpt.every((x, i) => Math.abs(x - ec[i]) < 1e-9), `${it.key}: the ellipse as worked out by hand (semi-axes ${m?.[2]} and ${m?.[3]}, centre ${cpt})`);
  }
  if (it.want.voids !== undefined) ok(c.voids === it.want.voids && /BREP_WITH_VOIDS\(/.test(out.text), `${it.key}: ${c.voids} void(s)`);
  if (it.want.slivers) ok(c.slivers > 0, `${it.key}: ${c.slivers} empty cavities (no room inside) left out`);
  // Euler–Poincaré on what was written (per shell: V − E + F − (L − F) = 2 − 2g); here only that the counts are sane
  ok(c.vertices > 0 || c.faces <= 2, `${it.key}: vertices ${c.vertices}`);
  it.file = path.join(TMP, it.key + '.step');
  fs.writeFileSync(it.file, out.text);
  files.push(it);
}
{
  const fl = parts[0];
  const s214 = SE.stepExact(fl.regen, 'Flange', { schema: 'AP214' });
  ok(/FILE_SCHEMA\(\('AUTOMOTIVE_DESIGN/.test(s214.text) && /FILE_SCHEMA\(\('AP242_MANAGED_MODEL_BASED_3D_ENGINEERING/.test(fl.out.text), 'AP214 and AP242 schemas');
  fs.writeFileSync(path.join(TMP, 'flange-214.step'), s214.text);
  const yUp = SE.stepExact(fl.regen, 'Flange', { zUp: false });
  ok(yUp.text !== fl.out.text, 'zUp: false keeps the model axes');
  // work coordinates (the Manufacture button): the setup's origin and tool axis, through cam.js's own machine model
  const CAM = await import(DEV + 'cam.js');
  const model = CAM.machineModel(fl.regen, CAM.newSetup());
  const work = SE.stepExact(fl.regen, 'Flange', { map: model.toM });
  fs.writeFileSync(path.join(TMP, 'flange-work.step'), work.text);
  parts.workModel = model;
  let threw = null;
  try { SE.stepExact({ mesh: null }, 'x'); } catch (e) { threw = e; }
  ok(threw instanceof SE.StepExactError && threw.code === 'no_solid', 'no solid: StepExactError no_solid');
  const open = { mesh: { positions: fl.regen.mesh.positions, indices: fl.regen.mesh.indices.slice(3), triFace: fl.regen.mesh.triFace.slice(1) }, faces: fl.regen.faces };
  threw = null;
  try { SE.stepExact(open, 'x'); } catch (e) { threw = e; }
  ok(threw instanceof SE.StepExactError && threw.code === 'open', 'a mesh with a hole in it is refused (open)');
  // no face table at all: everything faceted, still a closed B-rep
  const bare = SE.stepExact({ mesh: { positions: fl.regen.mesh.positions, indices: fl.regen.mesh.indices }, faces: [] }, 'bare');
  ok(bare.counts.exact === 0 && bare.counts.faceted > 0, `no face table: ${bare.counts.faceted} flat faces`);
  fs.writeFileSync(path.join(TMP, 'bare.step'), bare.text);
}

section('exact STEP: read back by native OpenCascade 7.9 (valid solid, exact volume)');
if (!HAVE_OCP) skip('cadquery-ocp missing in tools/partcraft-test/venv: validity and exact volume not checked');
else {
  const res = ocpRead([...files.map((f) => f.file), path.join(TMP, 'flange-214.step'), path.join(TMP, 'bare.step'), path.join(TMP, 'flange-work.step')]);
  files.forEach((it, i) => {
    const o = res[i], w = it.want;
    ok(o.read && o.valid, `${it.key}: read, and BRepCheck says the shape is valid`);
    ok(o.solids === (w.solids || 1), `${it.key}: ${o.solids} solid(s)`);
    if (!w.anyFaces) ok(o.faces === it.out.counts.faces, `${it.key}: ${o.faces} faces, as written`);
    if (w.faces) ok(o.faces === w.faces, `${it.key}: ${w.faces} faces`);
    if (w.surfaces) ok(Object.entries(w.surfaces).every(([k, n]) => o.surfaces[k] === n), `${it.key}: surfaces ${JSON.stringify(o.surfaces)}`);
    if (w.curves) ok(Object.entries(w.curves).every(([k, n]) => o.curves[k] === n), `${it.key}: curves ${JSON.stringify(o.curves)}`);
    if (w.volume) ok(Math.abs(o.volume - w.volume) <= (w.volTol || 1e-9) * w.volume, `${it.key}: volume ${o.volume.toFixed(6)} = closed form ${w.volume.toFixed(6)} (rel ${(Math.abs(o.volume - w.volume) / w.volume).toExponential(1)})`);
    if (w.oracle) {
      if (!oc) skip(`${it.key}: exact kernel oracle missing`);
      else { const x = B.regenerateBrep(it.part, oc); const xv = x.stats?.volume; ok(xv > 0 && Math.abs(o.volume - xv) <= 2e-6 * xv, `${it.key}: volume ${o.volume.toFixed(6)} = the exact kernel's ${xv?.toFixed(6)} (rel ${(Math.abs(o.volume - xv) / xv).toExponential(1)})`); }
    }
    if (w.meshClose) { const mv = it.regen.stats.volume; ok(Math.abs(o.volume - mv) <= w.meshClose * mv, `${it.key}: volume ${o.volume.toFixed(3)} against the mesh's ${mv.toFixed(3)} (rel ${(Math.abs(o.volume - mv) / mv).toExponential(1)})`); }
    if (w.holeFix) { const mv = it.regen.stats.volume - w.holeFix; ok(Math.abs(o.volume - mv) <= 1e-6 * mv, `${it.key}: volume ${o.volume.toFixed(4)} = the mesh's less what the round hole takes beyond its 64 facets (${mv.toFixed(4)})`); }
    // Z up: the model's Y is the file's Z
    const bb = it.regen.stats.bbox;
    ok(Math.abs(o.bbox[2] - bb.min[1]) < 1e-3 + 2e-3 * Math.abs(bb.max[1] - bb.min[1]) && Math.abs(o.bbox[5] - bb.max[1]) < 1e-3 + 2e-3 * Math.abs(bb.max[1] - bb.min[1]), `${it.key}: Z up (${o.bbox[2].toFixed(3)} … ${o.bbox[5].toFixed(3)})`);
  });
  const o214 = res[files.length], obare = res[files.length + 1];
  ok(o214.read && o214.valid && o214.faces === 14 && Math.abs(o214.volume - PI * 302160) <= 1e-9 * PI * 302160, 'AP214: valid, 14 faces, exact volume');
  const owork = res[files.length + 2], wm = parts.workModel;
  ok(owork.read && owork.valid && Math.abs(owork.volume - PI * 302160) <= 1e-9 * PI * 302160 && [0, 1, 2].every((k) => Math.abs(owork.bbox[k] - wm.box.min[k]) < 1e-3 && Math.abs(owork.bbox[k + 3] - wm.box.max[k]) < 1e-3),
    `work coordinates: valid, same volume, and the box the machine model gives (Z ${owork.bbox[2].toFixed(3)} … ${owork.bbox[5].toFixed(3)}, the setup's origin at 0)`);
  ok(obare.read && obare.valid && obare.solids === 1 && Math.abs(obare.volume - parts[0].regen.stats.volume) <= 1e-6 * obare.volume, 'no face table: a valid faceted solid with the mesh\'s volume');
}

section('exact STEP: read back by occt-import-js');
if (!occt2) skip('occt-import-js missing (cd tools/partcraft-test && npm install)');
else for (const it of files) {
  const r = occt2.ReadStepFile(new Uint8Array(fs.readFileSync(it.file)), null);
  const nfaces = (r.meshes || []).reduce((n, m) => n + m.brep_faces.length, 0);
  ok(r.success && r.meshes.length === (it.want.solids || 1) && (it.want.anyFaces || nfaces === it.out.counts.faces), `${it.key}: ${r.meshes?.length} solid(s), ${nfaces} B-rep faces`);
}

// ---- a corner on two almost coincident exact planes (the pattern behind 24 of 156 real files written more than 1% off in volume, 2026-12-02)
// A 100 x 40 x 10 slab whose top is two faces: x < 50 on the plane z = 10, x > 50 on a second plane that is 1.5e-5 mm above the first at x = 50 and turned 1e-5 rad away from
// it, so the two planes cross 1.5 mm from where the mesh has its ridge. (Real files do this: a top face split in two, each half on a plane of its own, a tolerance apart.)
// The far end face is flat facets with no surface. The ridge's end corners lie on both planes within the file's tolerance and beside the facets. A writer that moves such a
// corner to the nearest point where the two planes cross moves it 1.5 mm along the ridge, far more than any rounding; it must stay where the mesh has it.
section('exact STEP: a corner on two almost coincident planes stays where the mesh has it');
{
  const OFF = [17000.37, 4000.21, 0.13], EPS = 1.5e-5, BETA = 1e-5;
  const V0 = [[0, 0, 0], [100, 0, 0], [100, 40, 0], [0, 40, 0], [0, 0, 10], [50, 0, 10], [100, 0, 10], [0, 40, 10], [50, 40, 10], [100, 40, 10]];
  const polys = [   // corners counter-clockwise seen from outside; f = the exact plane it lies on (index into faces), null = no surface
    { v: [0, 3, 2, 1], f: 0 }, { v: [0, 1, 6, 5, 4], f: null }, { v: [3, 7, 8, 9, 2], f: null }, { v: [0, 4, 7, 3], f: 1 }, { v: [1, 2, 9, 6], f: 2 }, { v: [4, 5, 8, 7], f: 3 }, { v: [5, 6, 9, 8], f: 4 }];
  const pos = Float32Array.from(V0.flatMap((p) => p.map((x, k) => x + OFF[k])));   // 32 bits, as the mesh kernel holds it
  const tri = [], triFace = [];
  for (const { v, f } of polys) for (let i = 1; i + 1 < v.length; i++) { tri.push(v[0], v[i], v[i + 1]); triFace.push(f === null ? -1 : f); }
  let vol = 0; for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => V0[tri[t + k]]); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  const at = (p) => p.map((x, k) => x + OFF[k]);
  const n2 = [-BETA, 0, 1], l2 = Math.hypot(...n2);
  const faces = [
    { type: 'plane', name: 'bottom', n: [0, 0, -1], o: at([0, 0, 0]) }, { type: 'plane', name: 'left', n: [-1, 0, 0], o: at([0, 0, 0]) }, { type: 'plane', name: 'right', n: [1, 0, 0], o: at([100, 0, 0]) },
    { type: 'plane', name: 'top1', n: [0, 0, 1], o: at([50, 0, 10]) },
    { type: 'plane', name: 'top2', n: n2.map((x) => x / l2), o: at([50, 0, 10 + EPS]) }];
  const regen = { mesh: { positions: pos, indices: Uint32Array.from(tri), triFace: Int32Array.from(triFace) }, faces };
  let out = null;
  try { out = SE.stepExact(regen, 'ridge', {}); } catch (e) { ok(false, 'ridge: stepExact threw ' + e.message); }
  if (out) {
    const cps = (id) => new RegExp('#' + id + "=CARTESIAN_POINT\\('',\\(([^)]*)\\)\\)").exec(out.text)[1].split(',').map(Number);
    const verts = [...out.text.matchAll(/VERTEX_POINT\('',#(\d+)\)/g)].map((m) => cps(m[1]));
    const meshPts = V0.map((p) => { const q = p.map((x, k) => Math.fround(x + OFF[k])); return [q[0], -q[2], q[1]]; });   // the file is Z up: (x, y, z) → (x, −z, y)
    const far = Math.max(...verts.map((p) => Math.min(...meshPts.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
    ok(verts.length >= 8 && far < 0.05, `ridge: every written corner is within ${far.toExponential(2)} mm of a corner of the mesh (limit 0.05; the unfixed writer put the ridge's end corners 1.5 mm along the ridge)`);
    fs.writeFileSync(path.join(TMP, 'ridge.step'), out.text);
    if (HAVE_OCP) {
      const o = ocpRead([path.join(TMP, 'ridge.step')])[0];
      ok(o.read && o.valid && Math.abs(o.volume - vol) <= 1e-4 * vol, `ridge: OpenCascade reads a valid solid of volume ${o.volume.toFixed(3)} against the mesh's ${vol.toFixed(3)} (rel ${(Math.abs(o.volume - vol) / vol).toExponential(1)})`);
    } else skip('ridge: cadquery-ocp missing, volume not checked');
  }
}

// ---- the writer's check of its own output (2026-12-02): a body written more than CHECK_MAX off its mesh in volume or area is demoted, never written as it is
// A 100 x 40 x 10 slab whose plan has a bump on the left (corner E sticks out). The top is two exact planes split along the ridge E-F: the second plane is 1e-4 mm above the
// first at the ridge and turned 1e-5 rad, so they cross 10 mm from the ridge, and the ridge's end corner E, which lies on both within rounding, would be put 10 mm away along
// the left side. The sides are flat facets without a surface. With the default limit on a corner's move the corner stays where the mesh has it and the check passes untouched;
// with the limit lifted (moveMax) the corner is moved 10 mm, the part is 0.3% off in volume, the check sees it, the top planes go to facets and the file matches the mesh.
section('exact STEP: the writer checks its own output against its mesh, and demotes a body that is off');
{
  const OFF = [17000.37, 4000.21, 0.13], EPS = 1e-4, BETA = 1e-5;
  const plan = [[-3, 0], [100, 0], [100, 40], [0, 40], [-8, 20]];   // A B C D E, counter-clockwise from above
  const F = [100, 20];
  const V0 = [...plan.map((p) => [p[0], p[1], 0]), ...plan.map((p) => [p[0], p[1], 10]), [F[0], F[1], 10]];   // 0-4 bottom, 5-9 top, 10 = F on the top edge BC
  const polys = [
    { v: [0, 4, 3, 2, 1], f: 0 },                       // bottom
    { v: [5, 6, 10, 9], f: 1 }, { v: [9, 10, 7, 8], f: 2 },   // top, y < 20 and y > 20 (A B F E / E F C D)
    { v: [0, 1, 6, 5], f: null }, { v: [1, 2, 7, 10, 6], f: null }, { v: [2, 3, 8, 7], f: null }, { v: [3, 4, 9, 8], f: null }, { v: [4, 0, 5, 9], f: null }];
  // the polygons of the top, in plan order, counter-clockwise seen from outside (above)
  polys[1].v = [5, 6, 10, 9]; polys[2].v = [9, 10, 7, 8];
  const pos = Float32Array.from(V0.flatMap((p) => p.map((x, k) => x + OFF[k])));
  const tri = [], triFace = [];
  for (const { v, f } of polys) for (let i = 1; i + 1 < v.length; i++) { tri.push(v[0], v[i], v[i + 1]); triFace.push(f === null ? -1 : f); }
  let vol = 0; for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => V0[tri[t + k]]); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  const at = (p) => p.map((x, k) => x + OFF[k]);
  const n2 = [0, -BETA, 1], l2 = Math.hypot(...n2);
  const faces = [{ type: 'plane', name: 'bottom', n: [0, 0, -1], o: at([0, 0, 0]) }, { type: 'plane', name: 'top1', n: [0, 0, 1], o: at([0, 0, 10]) },
    { type: 'plane', name: 'top2', n: n2.map((x) => x / l2), o: at([0, 20, 10 + EPS]) }];
  const regen = { mesh: { positions: pos, indices: Uint32Array.from(tri), triFace: Int32Array.from(triFace) }, faces };
  const meshPts = V0.map((p) => { const q = p.map((x, k) => Math.fround(x + OFF[k])); return [q[0], -q[2], q[1]]; });
  const cornersOf = (text) => [...text.matchAll(/VERTEX_POINT\('',#(\d+)\)/g)].map((m) => new RegExp('#' + m[1] + "=CARTESIAN_POINT\\('',\\(([^)]*)\\)\\)").exec(text)[1].split(',').map(Number));
  const farOf = (text) => Math.max(...cornersOf(text).map((p) => Math.min(...meshPts.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
  // 1. as shipped: the corner stays, the check passes untouched
  const plain = SE.stepExact(regen, 'bump', {});
  ok(plain.check.demoted === 0 && plain.check.unresolved === 0 && plain.check.worstVolume < SE.CHECK_MAX && plain.check.worstArea < SE.CHECK_MAX && farOf(plain.text) < 0.05 && plain.counts.exact >= 3,
    `bump slab, as shipped: the corner stays on the mesh (${farOf(plain.text).toExponential(1)} mm), check passes untouched (worst ${plain.check.worstVolume.toExponential(1)} / ${plain.check.worstArea.toExponential(1)}), the three exact planes stay exact`);
  // 2. the corner's move limit lifted: it is moved far; the check demotes the body's top planes; what is written matches the mesh
  const forced = SE.stepExact(regen, 'bump', { moveMax: 0.5 });
  ok(forced.check.bodies === 1 && forced.check.demoted === 1 && forced.check.unresolved === 0 && forced.check.worstVolume < SE.CHECK_MAX && forced.check.worstArea < SE.CHECK_MAX, `bump slab, corner move limit lifted: the check demoted ${forced.check.demoted} body, the written body is within ${forced.check.worstVolume.toExponential(1)} (volume) and ${forced.check.worstArea.toExponential(1)} (area) of the mesh`);
  ok(forced.why.some((w) => /differs from its mesh/.test(w)) && forced.counts.faceted > 0 && farOf(forced.text) < 0.05, `bump slab, demoted: ${forced.counts.faceted} faces written as facets, every corner back on the mesh (${farOf(forced.text).toExponential(1)} mm)`);
  fs.writeFileSync(path.join(TMP, 'bump-forced.step'), forced.text);
  fs.writeFileSync(path.join(TMP, 'bump.step'), plain.text);
  if (HAVE_OCP) {
    const [o1, o2] = ocpRead([path.join(TMP, 'bump.step'), path.join(TMP, 'bump-forced.step')]);
    ok(o1.read && o1.valid && Math.abs(o1.volume - vol) <= 1e-4 * vol && o2.read && o2.valid && Math.abs(o2.volume - vol) <= 1e-4 * vol, `bump slab: OpenCascade reads both files as valid solids with the mesh's volume ${vol.toFixed(2)} (${o1.volume.toFixed(2)} as shipped, ${o2.volume.toFixed(2)} demoted)`);
  } else skip('bump slab: cadquery-ocp missing, volume not checked');
}

// ---- blocks with a closed internal void, through the writer's check of its own output (2026-12-02): a sphere void and a box void, each passing untouched; and a void whose
// ridge corner is forced to move, which the check demotes (the void shell is checked like the outer one, and the file matches the mesh)
section('exact STEP: a block with a closed void, through the writer\'s check');
{
  const polyMesh = (V0, polys, flip = false) => {
    const tri = [], tf = [];
    for (const { v, f } of polys) for (let i = 1; i + 1 < v.length; i++) { tri.push(...(flip ? [v[0], v[i + 1], v[i]] : [v[0], v[i], v[i + 1]])); tf.push(f); }
    return { tri, tf };
  };
  const merge = (parts) => {   // [{ V0, tri, tf, faceBase }] → one mesh
    const pos = [], tri = [], tf = [];
    for (const m of parts) { const o = pos.length / 3; for (const p of m.V0) pos.push(...p); for (const t of m.tri) tri.push(t + o); for (const f of m.tf) tf.push(f); }
    return { positions: Float32Array.from(pos), indices: Uint32Array.from(tri), triFace: Int32Array.from(tf) };
  };
  const box = (x0, y0, z0, x1, y1, z1, f0, flip) => {   // an axis-parallel box, faces f0..f0+5 (-x +x -y +y -z +z); flip = a void (triangles turned in)
    const V0 = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const polys = [{ v: [0, 4, 7, 3], f: f0 }, { v: [1, 2, 6, 5], f: f0 + 1 }, { v: [0, 1, 5, 4], f: f0 + 2 }, { v: [3, 7, 6, 2], f: f0 + 3 }, { v: [0, 3, 2, 1], f: f0 + 4 }, { v: [4, 5, 6, 7], f: f0 + 5 }];
    return { V0, ...polyMesh(V0, polys, flip) };
  };
  const boxFaces = (x0, y0, z0, x1, y1, z1, tag, inward = false) => [
    { type: 'plane', name: tag + '-x0', n: [-1, 0, 0], o: [x0, y0, z0] }, { type: 'plane', name: tag + '-x1', n: [1, 0, 0], o: [x1, y0, z0] }, { type: 'plane', name: tag + '-y0', n: [0, -1, 0], o: [x0, y0, z0] },
    { type: 'plane', name: tag + '-y1', n: [0, 1, 0], o: [x0, y1, z0] }, { type: 'plane', name: tag + '-z0', n: [0, 0, -1], o: [x0, y0, z0] }, { type: 'plane', name: tag + '-z1', n: [0, 0, 1], o: [x0, y0, z1] }].map((f) => (inward ? { ...f, n: f.n.map((x) => -x) } : f));   // a void's faces face into the void (out of the material, as the mesh's triangles do)
  const sphere = (c, r, f, flip, nu = 24, nv = 12) => {   // a ball of nu x nv facets on its exact sphere (face f); the poles on the Y axis of the file (the writer's sphere axis)
    const V0 = [[c[0], c[1] + r, c[2]]], tri = [], tf = [];
    for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) { const a = 2 * Math.PI * i / nu, b = Math.PI * j / nv; V0.push([c[0] + r * Math.sin(b) * Math.cos(a), c[1] + r * Math.cos(b), c[2] + r * Math.sin(b) * Math.sin(a)]); }
    V0.push([c[0], c[1] - r, c[2]]);
    const at = (j, i) => 1 + (j - 1) * nu + (i % nu), last = V0.length - 1;
    const add = (a, b, c2) => { tri.push(...(flip ? [a, c2, b] : [a, b, c2])); tf.push(f); };
    for (let i = 0; i < nu; i++) add(0, at(1, i + 1), at(1, i));
    for (let j = 1; j + 1 < nv; j++) for (let i = 0; i < nu; i++) { add(at(j, i), at(j, i + 1), at(j + 1, i)); add(at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)); }
    for (let i = 0; i < nu; i++) add(last, at(nv - 1, i), at(nv - 1, i + 1));
    return { V0, tri, tf };
  };
  const meshVolume = (m) => { let v = 0; const P = m.positions; for (let t = 0; t < m.indices.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => [P[m.indices[t + k] * 3], P[m.indices[t + k] * 3 + 1], P[m.indices[t + k] * 3 + 2]]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
  const results = [];
  const run = (key, regen, opts, want) => {
    let out = null;
    try { out = SE.stepExact(regen, key, opts); } catch (e) { ok(false, `${key}: stepExact threw ${e.message}`); return; }
    const c = out.check, mv = meshVolume(regen.mesh);
    ok(c.bodies === 1 && c.unresolved === 0 && c.demoted === want.demoted && c.notMeasured === 0 && c.measuredFaces === out.counts.faces, `${key}: the check saw ${c.bodies} body with its void: demoted ${c.demoted} (want ${want.demoted}), ${c.measuredFaces} of ${out.counts.faces} faces measured, none unmeasured, worst ${c.worstVolume.toExponential(1)} (volume) / ${c.worstArea.toExponential(1)} (area)`);
    ok(out.counts.voids === 1 && /BREP_WITH_VOIDS\(/.test(out.text), `${key}: written as a solid with one void`);
    fs.writeFileSync(path.join(TMP, key + '.step'), out.text);
    results.push({ key, mv, want, out });
  };
  // 1. a block with a ball-shaped void, as it should be
  { const o = box(0, 0, 0, 60, 50, 40, 0, false), b = sphere([30, 25, 20], 8, 6, true);
    const regen = { mesh: merge([o, b]), faces: [...boxFaces(0, 0, 0, 60, 50, 40, 'o'), { type: 'sphere', name: 'ball', surf: { c: [30, 25, 20], r: 8 } }] };
    run('block-ball-void', regen, {}, { demoted: 0, exact: 7 }); }
  // 2. a block with a box-shaped void
  { const o = box(0, 0, 0, 60, 50, 40, 0, false), v = box(20, 15, 10, 40, 35, 30, 6, true);
    const regen = { mesh: merge([o, v]), faces: [...boxFaces(0, 0, 0, 60, 50, 40, 'o'), ...boxFaces(20, 15, 10, 40, 35, 30, 'v', true)] };
    run('block-box-void', regen, {}, { demoted: 0, exact: 12 }); }
  // 3. a block whose void has a bumped plan and a top of two almost coincident planes (the slab of the section above, turned inside out and put in the block): its ridge corner is forced to move
  { const OFF = [10, 10, 10], EPS = 1e-4, BETA = 1e-5;
    const plan = [[-3, 0], [100, 0], [100, 40], [0, 40], [-8, 20]], F = [100, 20];
    const V0 = [...plan.map((p) => [p[0] * 0.3, p[1] * 0.3, 0]), ...plan.map((p) => [p[0] * 0.3, p[1] * 0.3, 3]), [F[0] * 0.3, F[1] * 0.3, 3]];   // 0.3 x the slab: 30 x 12 x 3
    const polys = [{ v: [0, 4, 3, 2, 1], f: 6 }, { v: [5, 6, 10, 9], f: 7 }, { v: [9, 10, 7, 8], f: 8 }, { v: [0, 1, 6, 5], f: null }, { v: [1, 2, 7, 10, 6], f: null }, { v: [2, 3, 8, 7], f: null }, { v: [3, 4, 9, 8], f: null }, { v: [4, 0, 5, 9], f: null }]
      .map((q) => ({ ...q, f: q.f === null ? -1 : q.f }));
    const V1 = V0.map((p) => p.map((x, k) => x + OFF[k] + (k === 0 ? 10 : 0)));
    const o = box(0, 0, 0, 60, 50, 40, 0, false), vd = { V0: V1, ...polyMesh(V1, polys, true) };
    const sc = 0.3, n2 = [0, -BETA, 1], l2 = Math.hypot(...n2), z1 = 3 + OFF[2];
    const regen = { mesh: merge([o, vd]), faces: [...boxFaces(0, 0, 0, 60, 50, 40, 'o'), { type: 'plane', name: 'void-bottom', n: [0, 0, 1], o: [10, 10, OFF[2]] }, { type: 'plane', name: 'void-top1', n: [0, 0, -1], o: [10, 10, z1] },
      { type: 'plane', name: 'void-top2', n: n2.map((x) => -x / l2), o: [10, 10 + 20 * sc, z1 + EPS] }] };
    void sc;
    run('block-bump-void-as-shipped', regen, {}, { demoted: 0 });
    run('block-bump-void-forced', regen, { moveMax: 0.5 }, { demoted: 1 }); }
  if (HAVE_OCP) {
    const res = ocpRead(results.map((r) => path.join(TMP, r.key + '.step')));
    results.forEach((r, i) => { const o = res[i]; ok(o.read && o.valid && o.solids === 1, `${r.key}: OpenCascade reads a valid solid`); ok(Math.abs(o.volume - r.mv) <= (r.key.includes('ball') ? 3e-3 : 2e-4) * r.mv, `${r.key}: OpenCascade's volume ${o.volume.toFixed(3)} against the mesh's ${r.mv.toFixed(3)} (a ball's facets are inside it)`); });
  } else skip('block voids: cadquery-ocp missing, volume not checked');
}

section('MW.722: the material and density records');
{
  const part = P.newPart('box');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
  S.addRect(sk.sketch, [0, 0], [60, 50]);
  P.addFeature(part, 'extrude', { sketch: sk.id, depth: 40, op: 'add' });
  const regen = K.regenerate(part, M);
  const date = new Date('2026-01-01T00:00:00Z');
  for (const schema of ['AP242', 'AP214']) {
    const plain = SE.stepExact(regen, 'box', { date, schema }), none = SE.stepExact(regen, 'box', { date, schema, material: undefined });
    const bad = SE.stepExact(regen, 'box', { date, schema, material: { name: 'x', density: 0 } });
    ok(plain.text === none.text && plain.text === bad.text && !/MATERIAL|DERIVED_UNIT|density/.test(plain.text), schema + ': with no material the file is what it was');
    const got = SE.stepExact(regen, 'box', { date, schema, material: { name: 'Steel', density: 7.85 } });
    const t = got.text;
    ok(/MATERIAL_DESIGNATION\('Steel',\(#\d+\)\)/.test(t) && /MEASURE_REPRESENTATION_ITEM\('density measure',POSITIVE_RATIO_MEASURE\(7850\.\),#\d+\)/.test(t), schema + ': the name and 7850 are written');
    ok(t.includes("SI_UNIT(.KILO.,.GRAM.)") && /DERIVED_UNIT_ELEMENT\(#\d+,-3\.\)/.test(t) && t.includes("NAME_ATTRIBUTE('kg/m^3'"), schema + ': in kg/m3, a named derived unit');
    const cut = plain.text.indexOf('ENDSEC;\nEND-ISO');
    ok(t.startsWith(plain.text.slice(0, cut)) && got.material.name === 'Steel', schema + ': the records are added at the end, nothing else changes');
    const odd = SE.stepExact(regen, 'box', { date, schema, material: { name: "Aço 'A' \\ 1", density: 2.7 } }).text;
    ok((await import(DEV + 'step/read.js')).readStep(new TextEncoder().encode(odd)).material.name === "Aço 'A' \\ 1", schema + ': a name with accents, quotes and a backslash comes back');
  }
  const SM = await import(DEV + 'step-material.js');
  const base = SE.stepExact(regen, 'box', { date }).text;
  const added = SM.addStepMaterial(base, { name: 'Steel', density: 7.85 });
  ok(added.text === SE.stepExact(regen, 'box', { date, material: { name: 'Steel', density: 7.85 } }).text, "another writer's text takes the same records");
  ok(SM.addStepMaterial(base, null).text === base && SM.addStepMaterial('ISO-10303-21;\nDATA;\n#1=PRODUCT_DEFINITION();\n#2=PRODUCT_DEFINITION();\nENDSEC;\n', { name: 'a', density: 1 }).material === null, 'no material, or two product definitions: left alone');
}

// ---- AP203 edition 2 (step-ap203.js): the third schema beside AP242 and AP214
section('STEP AP203 edition 2: a block with a hole and a fillet');
{
  const part = P.newPart('plate');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' } });
  S.addRect(sk.sketch, [0, 0], [60, 40]);
  const e = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20, op: 'add' });
  const sh = sketchOn(part, { kind: 'face', feature: e.id, face: 'end' }, (x) => S.addPoint(x, 20, 20));
  P.addFeature(part, 'hole', { sketch: sh.id, kind: 'simple', d: 10, through: true });
  const r0 = K.regenerate(part, M);
  const edge = r0.edges.find((x) => x.type === 'line' && Math.abs(x.a[1] - 20) < 1e-4 && Math.abs(x.b[1] - 20) < 1e-4);
  P.addFeature(part, 'fillet', { edges: [{ faces: [...edge.faces], at: edge.at }], r: 5 });
  const regen = K.regenerate(part, M), date = new Date('2026-01-01T00:00:00Z');
  const { asAp203, AP203_SCHEMA } = await import(DEV + 'step-ap203.js');
  const { readStep } = await import(DEV + 'step/read.js');
  const X = await import(DEV + 'export.js');
  const data = (t) => t.slice(t.indexOf('DATA;')).replace(/=APPLICATION_(CONTEXT|PROTOCOL_DEFINITION)\(.*/g, '');
  const header = `FILE_SCHEMA(('${AP203_SCHEMA}'));`;
  const a = SE.stepExact(regen, 'plate', { date, schema: 'AP242' }).text, c = SE.stepExact(regen, 'plate', { date, schema: 'AP203' }).text;
  ok(c.includes(header) && /^AP203_CONFIGURATION_CONTROLLED_3D_DESIGN_.* 10303 403 2 /.test(AP203_SCHEMA), 'exact: the header names the AP203 edition 2 schema');
  ok(/APPLICATION_CONTEXT\('configuration controlled 3d designs of mechanical parts and assemblies'\)/.test(c) && /APPLICATION_PROTOCOL_DEFINITION\('international standard','ap203_[a-z0-9_]+_mim_lf',2011,#1\)/.test(c) && /PRODUCT_DEFINITION_SHAPE\(/.test(c) && !/ap242|managed model/i.test(c), 'exact: AP203 application context, protocol and product structure');
  ok(data(a) === data(c) && /CYLINDRICAL_SURFACE/.test(c), 'exact: the geometry records are the ones AP242 gets');
  ok(asAp203(c) === c, 'turning an AP203 file into AP203 again changes nothing');
  const steel = SE.stepExact(regen, 'plate', { date, schema: 'AP203', material: { name: 'Steel', density: 7.85 } }).text;
  const back = readStep(new TextEncoder().encode(steel));
  ok(!steel.includes('MATERIAL_DESIGNATION') && back.schema === 'AP203' && back.material?.name === 'Steel' && back.material?.density === 7.85, `material: no designation record; name and density read back (${back.schema}, ${back.material?.name})`);
  const solids = [{ name: 'red', color: '#ff0000', positions: regen.mesh.positions, indices: regen.mesh.indices }];
  const fa = X.stepFaceted(regen.mesh, 'plate', { date, schema: 'AP203' }).text, col = X.stepFaceted(null, 'asm', { date, schema: 'AP203', solids }).text;
  ok(fa.includes(header) && data(fa) === data(X.stepFaceted(regen.mesh, 'plate', { date }).text), 'faceted: AP203 header, same geometry records');
  ok(col.includes(header) && /COLOUR_RGB\('',1\.,0\.,0\.\)/.test(col) && /STYLED_ITEM\(/.test(col) && /MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION\(/.test(col), 'faceted assembly: the color is written');
  const texts = { e242: a, e203: c, steel, f203: fa, col };
  if (B && oc) {
    const prim = oc.BRepPrimAPI_MakeBox ? new oc.BRepPrimAPI_MakeBox(10, 20, 30) : null;
    if (prim) {
      const k = B.stepText(oc, prim.Shape(), { name: 'box', schema: 'AP203' });
      ok(k.includes(header) && !/ap242|managed model/i.test(k), 'exact kernel writer: AP203 header and protocol');
      texts.kern = k;
      prim.delete();
    } else skip('exact kernel writer: no box primitive in this build');
  } else skip('exact kernel writer: OpenCascade not loaded');
  const names = Object.keys(texts), fs203 = names.map((n) => path.join(TMP, 'ap203-' + n + '.step'));
  fs.mkdirSync(TMP, { recursive: true });
  names.forEach((n, i) => fs.writeFileSync(fs203[i], texts[n]));
  if (HAVE_OCP) {
    const got = Object.fromEntries(ocpRead(fs203).map((x, i) => [names[i], x]));
    for (const n of names) ok(got[n].read && got[n].valid, `${n}: the reference reader accepts it as a valid shape`);
    ok(got.e203.volume === got.e242.volume && got.e203.faces === got.e242.faces && got.steel.volume === got.e242.volume, `reference reader: AP203 has the volume of AP242 (${got.e203.volume})`);
  } else skip('reference reader (tools/partcraft-test/venv) not installed');
  const va = readStep(new TextEncoder().encode(a)), vc = readStep(new TextEncoder().encode(c));
  const vol = (r) => r.solids.reduce((sum, so) => { const p = so.positions, q = so.indices; let v = 0; for (let i = 0; i < q.length; i += 3) { const [x, y, z] = [q[i] * 3, q[i + 1] * 3, q[i + 2] * 3]; v += p[x] * (p[y + 1] * p[z + 2] - p[y + 2] * p[z + 1]) - p[x + 1] * (p[y] * p[z + 2] - p[y + 2] * p[z]) + p[x + 2] * (p[y] * p[z + 1] - p[y + 1] * p[z]); } return sum + v / 6; }, 0);
  ok(vol(vc) === vol(va) && vol(vc) > 0, `the apps' own reader: same volume from AP203 and AP242 (${vol(vc)})`);
}

if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed${skipped ? ', ' + skipped + ' skipped' : ''}`);
process.exit(fail ? 1 : 0);
