#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-reference-body.mjs — 0.14 MW.248: a body marked as a reference body is built and shown, and left out of what leaves the app.
 * Parts are built on the Exact Solids engines (krn-build.js), as the lab builds bodies. A = a box 100 × 60 × 20 (120000 mm³),
 * B = a cylinder r 10, 40 high, at (30, 30), New body (4000π mm³); they overlap by 2000π.
 *   node tools/partcraft-test/test-reference-body.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const PI = Math.PI;
let failed = 0, passed = 0;
const ok = (c, m) => { if (c) { passed++; if (process.argv.includes('--verbose')) console.log('  ok ' + m); } else { failed++; console.log('  FAIL ' + m); } };
const section = (m) => console.log('== ' + m);
const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), BD = await import(DEV + 'bodies.js');
const X = await import(DEV + 'export.js'), AG = await import(DEV + 'agents.js'), BOM = await import(DEV + 'bom.js'), PX = await import(DEV + 'print-export.js');
const SE = await import(DEV + 'step-exact.js'), D = await import(DEV + 'drawing.js'), DM = await import(DEV + 'drawing-model.js');
const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { buildExact, freeBuild } = await import(DEV + 'krn-build.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const K = { N, reg, async smlib() { throw new Error('not used here'); } };
const held = [];
const build = async (part) => { const r = await buildExact(part, K, { checkpoints: false }); held.push(r); return r; };
const front = { kind: 'base', name: 'front' };
const sketchOn = (part, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: front, sketch: sk }); };
const caseAndCell = () => {
  const part = P.newPart('Case');
  const A = P.addFeature(part, 'extrude', { sketch: sketchOn(part, (sk) => S.addRect(sk, [0, 0], [100, 60])).id, depth: 20 });
  const B = P.addFeature(part, 'extrude', { sketch: sketchOn(part, (sk) => S.addCircle(sk, [30, 30], 10)).id, depth: 40, op: 'new' });
  part.material = { name: 'ABS', density: 1.04 };
  return { part, A, B };
};
const readStl = (b) => {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = dv.getUint32(80, true), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) { const v = dv.getFloat32(84 + 50 * k + 12 + 12 * j + 4 * a, true); lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }
  return { n, size: [0, 1, 2].map((a) => +(hi[a] - lo[a]).toFixed(4)).sort((x, y) => x - y) };
};

section('the mark and the one helper');
const { part, A, B } = caseAndCell();
const r = await build(part);
const allTris = r.mesh.indices.length / 3;
ok(r.bodies.length === 2 && r.faceBody, 'two bodies on the exact engine');
ok(BD.exportBodies(part, r).mesh === r.mesh && P.fileVersion(part) === 3, 'nothing marked: exports get the very same mesh, file version 3');
BD.setBodyReference(part, [B.id], true);
const out = BD.exportBodies(part, r);
ok(out.reference === 1 && out.skip.join() === B.id && rel(out.volume, 120000) && out.kept.length === 1 && !out.unsplit && !out.none, 'one body left out, 120000 mm³ kept');
const look = BD.bodyLook(part, r);
ok(look.clear.length === 1 && look.clear[0].tint === true && look.clear[0].opacity === BD.REF_OPACITY && look.clear[0].faces.size === r.faceBody.filter((x) => x === B.id).length && !look.nopick, 'drawn see-through and tinted, still pickable');

section('STL, 3MF, STEP, the assistant tools and the print exports');
const stl = readStl(X.stlBinary(out.mesh));
ok(stl.n === 12 && stl.n < allTris && stl.size.join() === '20,60,100', `STL: the box only (12 triangles, 20 × 60 × 100; got ${stl.n}, ${stl.size})`);
ok(out.mesh.positions.length < r.mesh.positions.length, '3MF: the corners of the left-out body are not written either');
ok(X.threeMf(out.mesh, 'Case').length < X.threeMf(r.mesh, 'Case').length, '3MF is smaller than with both');
{ const n = X.stepFaceted(out.mesh, 'Case').counts.faces; ok(n === 6, `faceted STEP: the box's six flat faces (got ${n})`); }
const exact = SE.stepExact(BD.exportRegen(part, r), 'Case', { schema: 'AP242' });
ok(!/CYLINDRICAL_SURFACE\(/.test(exact.text) && /CYLINDRICAL_SURFACE\(/.test(SE.stepExact(r, 'Case', { schema: 'AP242' }).text), 'exact STEP: no cylinder surface, where the whole part has one');
for (const kind of ['stl', 'step']) { const one = await AG.exportBytes(r, kind, 'Case', part); if (kind === 'stl') ok(readStl(one.bytes).n === 12, 'the assistant export leaves it out too'); else ok(one.bytes.length > 0 && !/cylind/i.test(new TextDecoder().decode(one.bytes)), 'assistant STEP written'); }
ok(readStl(PX.scaleFile(out.mesh, { factors: [1, 1, 1], about: 'center', shrink: null }).data).n === 12, 'scaled print export of the kept mesh: the box only');

section('include this time');
const both = BD.exportBodies(part, r, { includeReference: true });
ok(both.mesh === r.mesh && both.reference === 0 && readStl(X.stlBinary(both.mesh)).n === allTris && readStl(X.stlBinary(both.mesh)).size.join() === '40,60,100', 'both bodies are in the file (40 mm tall)');

section('mass and the parts list');
ok(rel(AG.massOf(part, r).volume, 120000, 1e-6), 'mass properties: the box only');
const asm = { instances: [{ id: 'i1', part: 'p' }, { id: 'i2', part: 'p' }], parts: { p: { name: 'Case', part, material: part.material } } };
const row = BOM.bomRows(asm, new Map([['p', r]]))[0];
ok(rel(row.volume, 120000) && rel(row.massEach, 124.8) && rel(row.massTotal, 249.6), `parts list: 124.8 g each, 249.6 g for two (got ${row.massEach}, ${row.massTotal})`);

section('hidden bodies keep their own setting');
BD.setBodiesHidden(part, [A.id], true);
ok(BD.exportBodies(part, r).skip.join() === B.id, 'hidden but not "leave hidden out": still written');
part.exportVisibleOnly = true;
ok(BD.exportBodies(part, r).none && BD.exportBodies(part, r, { hidden: false }).skip.join() === B.id, 'with it, nothing is left for STL; mass and print check ignore hiding');
delete part.exportVisibleOnly; BD.setBodiesHidden(part, [A.id], false);

section('the file');
const text = P.toJSON(part), back = P.readPart(text);
ok(P.fileVersion(part) === 35 && JSON.parse(text).version === 35 && back.bodyInfo[B.id].ref === true, `round trip keeps the mark (version 35)`);
BD.setBodyReference(back, [B.id], false);
ok(!back.bodyInfo && P.fileVersion(back) === 3 && BD.exportBodies(back, r).mesh === r.mesh, 'unmarked: exports again, an older version again');
const older = JSON.parse(P.toJSON(caseAndCell().part)); older.bodyInfo = { [older.features[3].id]: { name: 'Cell' } };
ok(older.version === 3 && P.readPart(JSON.stringify(older)).bodyInfo[older.features[3].id].ref === undefined, 'an older file opens unchanged');

section('a cut with a reference body');
{
  const c = caseAndCell(); BD.setBodyReference(c.part, [c.B.id], true);
  const cut = P.addFeature(c.part, 'combine', { op: 'cut', target: c.A.id, tools: [c.B.id], keep: true });
  const x = await build(c.part);
  const o = BD.exportBodies(c.part, x);
  ok(x.results.get(cut.id).status === 'ok' && x.bodies.length === 2 && rel(o.volume, 120000 - 2000 * PI, 1e-6) && o.skip.join() === c.B.id, `the hole is there (${o.volume}) and the cylinder stays a reference body`);
  ok(!BD.mixedJoins(c.part, x).length, 'a cut is no join');
}
section('a join makes a normal body');
{
  const c = caseAndCell(); BD.setBodyReference(c.part, [c.B.id], true);
  P.addFeature(c.part, 'combine', { op: 'join', target: c.A.id, tools: [c.B.id], keep: false });
  const x = await build(c.part);
  ok(x.bodies.length === 1 && !BD.referenceIds(c.part, x).length && BD.mixedJoins(c.part, x).length === 1, 'reference tool joined into a normal target: normal, and said');
  BD.setBodyReference(c.part, [c.B.id], false); BD.setBodyReference(c.part, [c.A.id], true);
  ok(!BD.referenceIds(c.part, x).length && BD.mixedJoins(c.part, x).length === 1, 'reference target joined with a normal tool: normal, and said');
  BD.setBodyReference(c.part, BD.joinedWith(c.part, x, c.A.id), true);
  ok(BD.referenceIds(c.part, x).join() === c.A.id && !BD.mixedJoins(c.part, x).length, 'marking the joined body marks it as it is now');
}
{
  const c = caseAndCell();
  const C = P.addFeature(c.part, 'extrude', { sketch: sketchOn(c.part, (sk) => S.addRect(sk, [200, 0], [220, 20])).id, depth: 10, op: 'new' });
  BD.setBodyReference(c.part, [C.id], true);
  const bridge = P.addFeature(c.part, 'extrude', { sketch: sketchOn(c.part, (sk) => S.addRect(sk, [90, 0], [210, 20])).id, depth: 10 });
  const x = await build(c.part);
  const said = BD.mixedJoins(c.part, x);
  ok(x.results.get(bridge.id).status === 'ok' && !x.bodies.some((b) => b.id === C.id), 'an added extrude bridged the case and a reference block');
  ok(said.length === 1 && said[0].feature === bridge.id && !BD.referenceIds(c.part, x).length, `the result is normal and the join is said (${JSON.stringify(said)})`);
}

section('the mesh kernel keeps one solid: the app says so');
{
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const KM = await import(DEV + 'kernel.js');
  const p = P.newPart('Two'); const A2 = P.addFeature(p, 'extrude', { sketch: sketchOn(p, (sk) => S.addRect(sk, [0, 0], [10, 10])).id, depth: 5 });
  BD.setBodyReference(p, [A2.id], true);
  const x = KM.regenerate(p, M);
  ok(BD.exportBodies(p, x).unsplit === true && BD.exportBodies(p, x).mesh === x.mesh, 'flagged unsplit, mesh unchanged');
  ok(BD.exportBodies(p, x, { includeReference: true }).unsplit === false, 'no warning when they were asked for');
}

section('drawing views');
{
  const data = () => D.meshViews(out.mesh, { iso: true });
  const withRef = D.addReferenceLines(data(), BD.referenceMesh(part, r));
  ok(withRef.references && withRef.views.front.reference.length > 0 && JSON.stringify(withRef.views.front.visible) === JSON.stringify(data().views.front.visible), 'the views are of the box; the reference edges ride apart');
  const sheet = (drawing) => D.composeSheet(withRef, { name: 'Case', drawing });
  const dashed = (s) => s.strokes.filter((k) => k.tangent).reduce((n, k) => n + k.segs.length, 0);
  const off = sheet({ notes: [] }), on = sheet({ notes: [], layout: { front: { reference: true } } });
  ok(dashed(off) === 0 && dashed(on) > 0, `phantom lines only where a view asks (${dashed(on)} segments)`);
  const kept = { ...part, drawing: { section: null, detail: null, notes: [] } };
  DM.setLayout(kept.drawing, 'front', { reference: true });
  ok(P.readPart(P.toJSON(kept)).drawing?.layout?.front?.reference === true, 'the view switch is kept in the file');
}

section('a mesh file imported as a reference body (MW.248)');
{
  const MI = await import(DEV + 'meshimport.js'), RI = await import(DEV + 'refimport.js');
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const KM = await import(DEV + 'kernel.js');
  // a closed 20 x 10 x 5 mm block as a mesh in the file's own axes (z up), moved 100 mm along x so it is clear of the box
  const [x0, x1, y0, y1, z0, z1] = [100, 120, 0, 10, 0, 5];
  const pos = Float64Array.from([x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  const idx = Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const fixed = MI.repairMesh({ positions: pos, indices: idx });
  const make = () => {
    const pt = P.newPart('Fit');
    const bx = P.addFeature(pt, 'extrude', { sketch: sketchOn(pt, (sk) => S.addRect(sk, [0, 0], [50, 30])).id, depth: 10 });
    pt.material = { name: 'ABS', density: 1.04 };
    const imp = P.addFeature(pt, 'import', { file: 'battery.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report, reference: true });
    return { pt, bx, imp };
  };
  const { pt, bx, imp } = make();
  ok(RI.usesReferenceImport(pt) && BD.usesReferenceBodies(pt) && P.fileVersion(pt) >= 35, `the part says it uses a reference body (file version ${P.fileVersion(pt)})`);
  const list = RI.referenceImports(pt);
  ok(list.length === 1 && rel(list[0].volume, 1000, 1e-6), 'the import has its own triangles: 1000 mm³');
  const bb = list[0].bbox;
  ok(rel(bb.max[0] - bb.min[0], 20, 1e-6) && rel(bb.max[1] - bb.min[1], 5, 1e-6) && rel(bb.max[2] - bb.min[2], 10, 1e-6), 'z up in the file: 20 wide, 5 high, 10 deep in the part\'s axes');
  const rm = KM.regenerate(pt, M);
  ok(rm.results.get(imp.id).status === 'ok' && rel(rm.stats.volume, 15000, 1e-6) && rm.stats.bodies === 1, 'mesh kernel: the part\'s solid is the box only (15000 mm³), the import adds nothing');
  const o1 = BD.exportBodies(pt, rm);
  ok(o1.mesh === rm.mesh && o1.reference === 1 && !o1.none, 'export: nothing added, one reference body counted as left out');
  ok(readStl(X.stlBinary(o1.mesh)).n === rm.mesh.indices.length / 3, 'STL: the box only');
  const o2 = BD.exportBodies(pt, rm, { includeReference: true });
  ok(o2.reference === 0 && o2.extra === 1 && o2.mesh.indices.length / 3 === rm.mesh.indices.length / 3 + 12 && rel(o2.volume, 16000, 1e-6), 'include this time: the 12 triangles come with it, volume 16000');
  { const w = readStl(X.stlBinary(o2.mesh)); ok(w.n === o2.mesh.indices.length / 3 && w.size[2] === 120, `STL with it: 120 mm long (got ${w.n}, ${w.size})`); }
  ok(X.threeMf(o2.mesh, 'Fit').length > X.threeMf(o1.mesh, 'Fit').length, '3MF with it is larger');
  ok(rel(AG.massOf(pt, rm).volume, 15000, 1e-6), 'mass properties: the box only');
  const row = BOM.bomRows({ instances: [{ id: 'i1', part: 'p' }], parts: { p: { name: 'Fit', part: pt, material: pt.material } } }, new Map([['p', rm]]))[0];
  ok(rel(row.volume, 15000, 1e-6), 'parts list: the box only');
  ok(BD.referenceMesh(pt, rm)?.indices.length === 36, 'drawing views: its 12 triangles are the phantom lines');
  ok(BD.exportBodies(pt, rm, { hidden: false }).reference === 1 && BD.exportRegen(pt, rm, { includeReference: true }).mesh.indices.length > rm.mesh.indices.length, 'regen-wide writers see it only when asked');
  // exact kernel: the build keeps going (no fallback for the import)
  const ex = await build(pt);
  ok(ex.results.get(imp.id)?.status === 'ok' && ex.bodies.length === 1 && rel(ex.stats.volume, 15000, 1e-6), 'exact kernel: builds the box and does not fall back for the import');
  ok(BD.exportBodies(pt, ex).reference === 1, 'exact kernel: counted as left out');
  // file round trip, an older file, unmark
  const back = P.readPart(P.toJSON(pt));
  ok(back.features.find((f) => f.id === imp.id).reference === true && RI.referenceImports(back).length === 1, 'save and reopen: the mark is kept');
  const old = P.newPart('Old'); P.addFeature(old, 'import', { file: 'a.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
  ok(P.fileVersion(old) === 5 && P.readPart(P.toJSON(old)).features[0].reference === undefined && !BD.usesReferenceBodies(old), 'an import without the tick: version 5, no mark');
  const f0 = back.features.find((f) => f.id === imp.id); delete f0.reference;
  ok(RI.referenceImports(back).length === 0 && !BD.usesReferenceBodies(back) && KM.regenerate(back, M).stats.volume > 15000, 'unmarked: it is part of the solid again and exports');
  // only a reference body in the part
  const solo = P.newPart('Solo'); P.addFeature(solo, 'import', { file: 'a.stl', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report, reference: true });
  const rs = KM.regenerate(solo, M);
  ok(BD.exportBodies(solo, rs).none === true && BD.exportBodies(solo, rs, { includeReference: true }).mesh.indices.length === 36, 'a part of one reference body: nothing to export, until asked');
  // a tampered mark is not kept as anything but true
  const jt = P.toJSON(pt), j = typeof jt === 'string' ? JSON.parse(jt) : JSON.parse(JSON.stringify(jt)); j.features.find((f) => f.id === imp.id).reference = 'yes';
  ok(P.readPart(j).features.find((f) => f.id === imp.id).reference === undefined, 'a mark that is not true is dropped when read');
}

section('default kernel: a solid of a file with two solids, marked as a reference body (MW.248 follow-up)');
{
  const MI = await import(DEV + 'meshimport.js'), RI = await import(DEV + 'refimport.js');
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const KM = await import(DEV + 'kernel.js');
  const blockAt = (x0, x1, y0, y1, z0, z1, base) => ({ v: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], i: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((k) => k + base) });
  const a = blockAt(0, 50, 0, 30, 0, 10, 0), b = blockAt(100, 120, 0, 10, 0, 5, 8);
  const fixed = MI.repairMesh({ positions: Float64Array.from([...a.v, ...b.v]), indices: Uint32Array.from([...a.i, ...b.i]) });
  const make = () => {
    const pt = P.newPart('Two'); pt.material = { name: 'ABS', density: 1.04 };
    const imp = P.addFeature(pt, 'import', { file: 'two.step', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report, solids: [{ name: 'Case', tris: 12 }, { name: 'Battery', tris: 12 }] });
    return { pt, imp };
  };
  const { pt, imp } = make();
  const r0 = KM.regenerate(pt, M);
  ok(r0.bodies.length === 2 && rel(r0.stats.volume, 16000, 1e-6), 'unmarked: two bodies listed, one solid of 16000 mm³');
  ok(BD.exportBodies(pt, r0).reference === 0 && !BD.usesReferenceBodies(pt) && P.fileVersion(pt) === 5, 'unmarked: nothing left out, file version 5');
  imp.refSolids = [1];
  ok(BD.usesReferenceBodies(pt) && P.fileVersion(pt) === 35 && RI.carvedIds(pt).has(imp.id + ':2'), 'marked: the part uses a reference body (version 35)');
  const r1 = KM.regenerate(pt, M);
  ok(rel(r1.stats.volume, 15000, 1e-6) && r1.mesh.indices.length / 3 === 12 && r1.bodies.length === 2, `marked: the solid is the case only (${r1.stats.volume} mm³, ${r1.mesh.indices.length / 3} triangles); both stay in the body list`);
  ok(BD.isReferenceBody(pt, imp.id + ':2') && !BD.isReferenceBody(pt, imp.id), 'the battery is a reference body, the case is not');
  const e1 = BD.exportBodies(pt, r1);
  ok(e1.reference === 1 && e1.mesh === r1.mesh && e1.kept.length === 1 && !e1.unsplit, 'export: one left out, the mesh is the case alone, no "cannot leave out" warning');
  { const w = readStl(X.stlBinary(e1.mesh)); ok(w.n === 12 && w.size.join() === '10,30,50', `STL: the case only (${w.n} triangles, ${w.size})`); }
  const e2 = BD.exportBodies(pt, r1, { includeReference: true });
  ok(e2.reference === 0 && e2.mesh.indices.length / 3 === 24 && rel(e2.volume, 16000, 1e-6), 'include this time: both in the file (24 triangles, 16000 mm³)');
  { const w = readStl(X.stlBinary(e2.mesh)); ok(w.size[2] === 120, `STL with it is 120 mm long (${w.size})`); }
  ok(X.threeMf(e2.mesh, 'Two').length > X.threeMf(e1.mesh, 'Two').length, '3MF with it is larger');
  ok(rel(AG.massOf(pt, r1).volume, 15000, 1e-6), 'mass properties: the case only');
  const row = BOM.bomRows({ instances: [{ id: 'i1', part: 'p' }], parts: { p: { name: 'Two', part: pt, material: pt.material } } }, new Map([['p', r1]]))[0];
  ok(rel(row.volume, 15000, 1e-6), 'parts list: the case only');
  const list = RI.referenceImports(pt);
  ok(list.length === 1 && list[0].id === imp.id + ':2' && list[0].name === 'Battery' && rel(list[0].volume, 1000, 1e-6) && list[0].positions.length === 24, 'its own triangles: 1000 mm³, 8 corners, named Battery');
  ok(BD.referenceMesh(pt, r1)?.indices.length === 36, 'drawing views: its triangles are the phantom lines');
  ok(BD.exportBodies(pt, r1, { hidden: false }).reference === 1, 'print check and mass ask with hidden false: still one left out');
  // file round trip, unmark
  const back = P.readPart(P.toJSON(pt));
  ok(back.features[0].refSolids?.join() === '1' && P.fileVersion(back) === 35 && BD.exportBodies(back, KM.regenerate(back, M)).reference === 1, 'save and reopen: the mark is kept');
  const bad = JSON.parse(P.toJSON(pt)); bad.features[0].refSolids = [7, -1, 'x', 1.5];
  ok(P.readPart(bad).features[0].refSolids === undefined, 'a mark that points at no solid is dropped when read');
  delete back.features[0].refSolids;
  const r2 = KM.regenerate(back, M);
  ok(rel(r2.stats.volume, 16000, 1e-6) && BD.exportBodies(back, r2).reference === 0 && !BD.usesReferenceBodies(back), 'unmarked: back in the solid, exports again');
  // the first solid marked and a colour on the second (colour runs follow the carve)
  const { pt: p2, imp: i2 } = make();
  i2.solids[1].colour = '#336699'; i2.refSolids = [0];
  const r3 = KM.regenerate(p2, M);
  ok(r3.results.get(i2.id).status === 'ok' && rel(r3.stats.volume, 1000, 1e-6) && r3.mesh.indices.length / 3 === 12, 'the other way round, with a color: the battery alone is the solid (1000 mm³)');
  // both solids marked: nothing left to build, the part says so rather than failing
  i2.refSolids = [0, 1];
  const r4 = KM.regenerate(p2, M);
  ok(r4.results.get(i2.id).status === 'ok' && BD.exportBodies(p2, r4).none === true && BD.exportBodies(p2, r4).reference === 2, 'both marked: nothing to export until asked, two counted as left out');
}

for (const x of held) freeBuild(K, x);
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
