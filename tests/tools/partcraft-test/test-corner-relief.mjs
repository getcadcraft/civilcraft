#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-corner-relief.mjs — MW.19 lane 1: the Corner relief feature (corner-relief.js, corner-relief-find.js, corner-relief-mesh.js)
 * on the mesh kernel, in Node with manifold-3d. A plate 100 x 60 x 12 with a 40 x 20 pocket 6 deep: dogbone and T-bone volumes against
 * the closed forms, a 40 x 20 x 6 block that does / does not fit, rounded corners counted and skipped, an edit that moves the pocket,
 * acute and obtuse corners, suppress, save and open (version 8), bad files refused, the Exact Solids rule.
 *   node tools/partcraft-test/test-corner-relief.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const CR = await import(DEV + 'corner-relief.js'), BREP = await import(DEV + 'brep.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const sketchOn = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
const START = 'start';
/** plate 100 x 60 x 12 with a pocket x0..x1 by 20..40, 6 deep (the cut's floor is `<id>.start`). */
const plate = (x0 = 30, x1 = 70) => {
  const part = P.newPart('Plate');
  const a = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [100, 60]));
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 12 });
  const b = sketchOn(part, { kind: 'face', feature: ex.id, face: 'end' }, (s) => S.addRect(s, [x0, 20], [x1, 40]));
  const cut = P.addFeature(part, 'extrude', { sketch: b.id, op: 'cut', depth: 6 });
  return { part, ex, b, cut };
};
const relief = (part, props) => P.addFeature(part, 'cornerrelief', props);
const PLATE = 100 * 60 * 12, POCKET = 40 * 20 * 6;
const dogClosed = (r, n, d) => n * d * r * r * (Math.PI / 2 - 1);   // n corners, depth d: r^2 (pi/2 - 1) of area each
const V = await import(DEV + 'vec.js'), A = await import(DEV + 'assembly.js');
/** The volume a 40 x 20 x 6 block (placed in the pocket) shares with the plate, from the assembly check (assembly.js interference). */
const blockClash = (partNow) => {
  const block = P.newPart('Block');
  const bs = sketchOn(block, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [40, 20]));
  P.addFeature(block, 'extrude', { sketch: bs.id, depth: 6 });
  const asm = A.newAssembly('Fit');
  const ip = A.insertPart(asm, partNow), ib = A.insertPart(asm, block, { place: V.translation([30, 20, 6]) });
  const builds = new Map();
  for (const [pid, pp] of Object.entries(asm.parts)) builds.set(pid, K.regenerate(P.readPart(pp.part), M));
  const world = A.placeAll(asm, builds).world;
  const list = A.interference(asm, builds, world, M);
  void ip; void ib;
  return list.filter((x) => x.kind === 'overlap').reduce((t, x) => t + x.volume, 0);
};
const reliefFaces = (r, id) => r.faces.filter((f) => f.name.startsWith(id + '.relief'));

section('Defaults, names and dependencies');
{
  const { part, cut } = plate();
  const cr = relief(part, { from: cut.id });
  ok(cr.dia === 6 && cr.style === 'dogbone' && cr.side === 'long' && cr.clearance === 0 && Array.isArray(cr.faces) && !cr.faces.length, 'a new Corner relief: d6, dogbone, longer side, no clearance');
  ok(cr.name === 'CornerRelief1', 'name ' + cr.name);
  ok(P.dependsOn(cr).includes(cut.id), 'it depends on the cut it searches');
  ok(CR.reliefProblem(cr) === null && CR.reliefProblem({ ...cr, dia: 0 }) === 'corner.err.dia' && CR.reliefProblem({ ...cr, clearance: 3 }) === 'corner.err.clearance', 'bad numbers are named');
}

section('Acceptance 1: dogbone, tool d6, four reliefs (by the cut, and by the floor face)');
{
  const { part, ex, cut } = plate();
  const r0 = build(part);
  ok(okAll(r0) && r0.stats.volume === PLATE - POCKET, `plain pocket: volume ${r0.stats.volume} = ${PLATE - POCKET}`);
  const cr = relief(part, { from: cut.id, dia: 6 });
  const r = build(part), res = r.results.get(cr.id);
  ok(okAll(r) && closed(r.mesh), 'builds; closed mesh');
  ok(res.info.total === 4 && res.info.needed === 4 && res.info.skipped === 0, `4 of 4 corners needed a relief (${JSON.stringify(res.info)})`);
  const drop = r0.stats.volume - r.stats.volume, want = dogClosed(3, 4, 6);
  ok(near(drop, want, want * 0.006), `volume drops ${drop.toFixed(3)} mm3; closed form 4 x 6 x r^2 (pi/2 - 1) = ${want.toFixed(3)} (${(100 * (drop - want) / want).toFixed(3)} %, 64 facets)`);
  ok(reliefFaces(r, cr.id).length === 4 && reliefFaces(r, cr.id).every((f) => f.type === 'cylinder' && near(f.r, 3, 1e-9)), 'four named cylinder faces f.relief:k, r3');
  // by the floor face
  cr.from = null; cr.faces = [{ name: cut.id + '.' + START }];
  const rf = build(part);
  ok(okAll(rf) && near(rf.stats.volume, r.stats.volume, 1e-9) && rf.results.get(cr.id).info.needed === 4, 'picking the floor face finds the same four corners');
  // the face the cut opens in: the plate top, along its normal, through the pocket depth
  cr.faces = [{ name: ex.id + '.end' }];
  const rt = build(part);
  ok(okAll(rt) && rt.results.get(cr.id).info.needed === 4 && near(rt.stats.volume, r.stats.volume, 1e-9), 'picking the plate top (the face the cut opens in) finds the same four corners');
}

section('Acceptance 1: a 40 x 20 x 6 block in the pocket');
{
  const { part, cut } = plate();
  const sharp = build(part);
  ok(blockClash(part) < 1e-6, 'sharp corners: the block just fits (no clash)');
  // corners filleted r3 (what a round bit leaves): the block clashes
  const fl = P.addFeature(part, 'fillet', { edges: sharp.edges.filter((e) => e.faces.length === 2 && e.faces.every((n) => n.startsWith(cut.id + '.side'))).map(BREP.edgeRef), r: 3 });
  const rf = build(part);
  ok(okAll(rf), 'fillet r3 on the four corners builds');
  const clash = blockClash(part);
  ok(clash > 4 * 6 * 9 * (1 - Math.PI / 4) * 0.9, `with the corners filleted r3 the block clashes: ${clash.toFixed(2)} mm3 (4 x 6 x r^2 (1 - pi/4) = ${(4 * 6 * 9 * (1 - Math.PI / 4)).toFixed(2)})`);
}

section('Acceptance 1b: relief on a sharp pocket, the block still fits');
{
  const { part, cut } = plate();
  relief(part, { from: cut.id, dia: 6 });
  const r = build(part);
  ok(blockClash(part) < 1e-6, 'with the reliefs the block fits (no clash)');
}

section('Acceptance 2: T-bone along the long side; rounded corners counted');
{
  const { part, cut } = plate();
  const r0 = build(part);
  const cr = relief(part, { from: cut.id, dia: 6, style: 'tbone', side: 'long' });
  const r = build(part), rf = reliefFaces(r, cr.id);
  ok(okAll(r) && rf.length === 4, 'T-bone long: four reliefs');
  // long walls of the pocket are y = 20 and y = 40 (40 long): the centres sit on those lines, 3 mm along from the corner
  ok(rf.every((f) => near(f.axis.o[1], 20, 1e-6) || near(f.axis.o[1], 40, 1e-6)), `all centres on the long walls: ${rf.map((f) => f.axis.o.map((x) => +x.toFixed(2)).join(',')).join(' | ')}`);
  ok(rf.every((f) => near(f.axis.o[0], 33, 1e-6) || near(f.axis.o[0], 67, 1e-6)), 'each 3 mm (the tool radius) along from its corner');
  const drop = r0.stats.volume - r.stats.volume, want = 4 * 6 * Math.PI * 9 / 2;
  ok(near(drop, want, want * 0.006), `volume drops ${drop.toFixed(3)}; closed form 4 x 6 x half a circle = ${want.toFixed(3)}`);
  cr.side = 'short';
  const rs = build(part), fs_ = reliefFaces(rs, cr.id);
  ok(fs_.every((f) => near(f.axis.o[0], 30, 1e-6) || near(f.axis.o[0], 70, 1e-6)), 'T-bone short: the centres sit on the short walls (x = 30, 70)');
  // already rounded r3 and tool d6: nothing to relieve
  const p2 = plate(); const s2 = build(p2.part);
  P.addFeature(p2.part, 'fillet', { edges: s2.edges.filter((e) => e.faces.every((n) => n.startsWith(p2.cut.id + '.side'))).map(BREP.edgeRef), r: 3 });
  const c2 = relief(p2.part, { from: p2.cut.id, dia: 6 });
  const r2 = build(p2.part), res2 = r2.results.get(c2.id);
  ok(res2.status === 'ok' && res2.info.total === 4 && res2.info.needed === 0 && res2.info.skipped === 4, `corners already r3, tool d6: ${res2.info.needed} of ${res2.info.total} needed a relief (${res2.warning})`);
  ok(/0|None of the 4/.test(res2.warning || ''), 'said in words');
  c2.dia = 8;   // a bigger bit cannot reach r3 corners: relieved from the virtual corner
  const r3 = build(p2.part), res3 = r3.results.get(c2.id);
  ok(res3.info.total === 4 && res3.info.needed === 4 && r3.stats.volume < r2.stats.volume - 1, `tool d8 on r3 corners: ${res3.info.needed} of ${res3.info.total} needed a relief, volume ${r2.stats.volume.toFixed(2)} -> ${r3.stats.volume.toFixed(2)}`);
}

section('Acceptance 3: change the pocket to 50 x 20, suppress, undo order, save, reopen (version 8)');
{
  const { part, b, cut } = plate();
  const cr = relief(part, { from: cut.id, dia: 6 });
  const r1 = build(part);
  for (const e of b.sketch.entities) if (e.type === 'point' && e.x === 70) e.x = 80;
  const r2 = build(part);
  ok(okAll(r2) && reliefFaces(r2, cr.id).length === 4, 'edit: still four reliefs');
  const xs = reliefFaces(r2, cr.id).map((f) => +f.axis.o[0].toFixed(3)).sort((p, q) => p - q);
  ok(xs.join() === [32.121, 32.121, 77.879, 77.879].join(), `the reliefs follow the new corners (x ${xs.join(', ')})`);
  ok(r2.stats.volume < r1.stats.volume, 'the pocket is longer, the volume less');
  cr.suppressed = true; const rs = build(part);
  ok(rs.results.get(cr.id).status === 'suppressed' && near(rs.stats.volume, PLATE - 50 * 20 * 6, 1e-6), 'suppressed: the plain 50 x 20 pocket');
  cr.suppressed = false;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a Corner relief makes the file version 8 (' + j.version + ')');
  const back = P.readPart(JSON.stringify(j));
  const rb = build(back);
  ok(okAll(rb) && near(rb.stats.volume, r2.stats.volume, 1e-9), 'reopened: same volume');
  ok(back.features.at(-1).type === 'cornerrelief' && back.features.at(-1).from === cut.id && back.features.at(-1).dia === 6, 'fields survive');
  for (const [what, edit] of [['diameter', (f) => { f.dia = -2; }], ['style', (f) => { f.style = 'round'; }], ['side', (f) => { f.side = 'left'; }], ['cut', (f) => { f.from = 'f99'; }],
    ['clearance', (f) => { f.clearance = 9; }], ['face', (f) => { f.faces = [{ name: 'nonsense' }]; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features.at(-1));
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
  // removing the cut removes the relief that depends on it
  const gone = P.deleteFeatures(part, [cut.id]);
  ok(gone.length === 2 || gone.includes(cr.name), 'deleting the cut deletes the relief that depends on it: ' + gone.join(', '));
}

section('Nothing chosen, nothing found');
{
  const { part, ex: ex2 } = plate();
  const cr = relief(part, {});
  const r = build(part);
  ok(r.results.get(cr.id).status === 'error' && /Pick/.test(r.results.get(cr.id).message), 'no faces and no cut: an error in words (' + r.results.get(cr.id).message + ')');
  cr.faces = [{ name: ex2.id + '.start' }];   // the plate's bottom face: it has no inside corners
  const r2 = build(part);
  ok(r2.results.get(cr.id).status === 'ok' && r2.results.get(cr.id).info.total === 0, 'a face with no inside corners: ok, none found, said in words (' + r2.results.get(cr.id).warning + ')');
}

section('General angles: a triangular pocket (acute) and a hexagonal one (obtuse)');
{
  for (const [name, pts, deg] of [['triangle', [[40, 20], [80, 20], [60, 20 + 40 * Math.sin(Math.PI / 3) / 1]], 60], ['hexagon', Array.from({ length: 6 }, (_, i) => [60 + 12 * Math.cos(i * Math.PI / 3), 30 + 12 * Math.sin(i * Math.PI / 3)]), 120]]) {
    const part = P.newPart(name);
    const a = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [100, 60]));
    const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 12 });
    const b = sketchOn(part, { kind: 'face', feature: ex.id, face: 'end' }, (s) => { for (let i = 0; i < pts.length; i++) S.addLine(s, pts[i], pts[(i + 1) % pts.length]); });
    const cut = P.addFeature(part, 'extrude', { sketch: b.id, op: 'cut', depth: 6 });
    const r0 = build(part);
    const cr = relief(part, { from: cut.id, dia: 6 });
    const r = build(part), res = r.results.get(cr.id);
    ok(okAll(r0) && okAll(r) && res.info.total === pts.length && res.info.needed === pts.length, `${name} (${deg} degree corners): ${res.info.needed} of ${res.info.total} corners relieved`);
    // each relief circle passes through its corner point: |centre - corner| = r, on the bisector
    const faces = reliefFaces(r, cr.id);
    const corners = r0.edges.filter((e) => e.type === 'line' && e.faces.every((n) => n.startsWith(cut.id + '.side'))).map((e) => e.a);
    ok(faces.length === pts.length && faces.every((f) => corners.some((c) => near(Math.hypot(f.axis.o[0] - c[0], f.axis.o[1] - c[1], f.axis.o[2] - c[2]), 3, 0.02))), `${name}: every relief centre is r = 3 from its corner point`);
    ok(r.stats.volume < r0.stats.volume && closed(r.mesh), `${name}: volume drops ${(r0.stats.volume - r.stats.volume).toFixed(2)}, closed`);
  }
}

section('With the relief in the model, the toolpath option adds nothing (no double relief)');
{
  // the pocket outline with the four dogbone circles in it, as exact lines and arcs (what an exact-kernel floor face gives the CAM)
  const O = await import(DEV + 'cam-offset.js'), RL = await import(DEV + 'cam-relief.js');
  const x0 = 32, y0 = 20, x1 = 72, y1 = 44, r = 3, a = r / Math.SQRT2, w = 2 * a;
  const arcAt = (c, from, to, ccw) => { const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]); let sw = Math.atan2(to[1] - c[1], to[0] - c[0]) - a0; sw = ccw ? ((sw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : -(((-sw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)); return O.arc(c, r, a0, sw, from, to); };
  const cs = { A: [x1 - a, y0 + a], B: [x1 - a, y1 - a], C: [x0 + a, y1 - a], D: [x0 + a, y0 + a] };
  const flat = [[x0 + w, y0], [x1 - w, y0], [x1, y0 + w], [x1, y1 - w], [x1 - w, y1], [x0 + w, y1], [x0, y1 - w], [x0, y0 + w]];
  const loop = [O.line(flat[0], flat[1]), arcAt(cs.A, flat[1], flat[2], true), O.line(flat[2], flat[3]), arcAt(cs.B, flat[3], flat[4], true), O.line(flat[4], flat[5]), arcAt(cs.C, flat[5], flat[6], true), O.line(flat[6], flat[7]), arcAt(cs.D, flat[7], flat[0], true)];
  const area = O.loopArea(loop), want = 40 * 24 + 4 * r * r * (Math.PI / 2 - 1);
  ok(near(area, want, 1e-6), `the pocket with its four reliefs as exact prims: area ${area.toFixed(4)} = 40 x 24 + 4 r^2 (pi/2 - 1) = ${want.toFixed(4)}`);
  const plain = O.offsetRegion([[O.line([x0, y0], [x1, y0]), O.line([x1, y0], [x1, y1]), O.line([x1, y1], [x0, y1]), O.line([x0, y1], [x0, y0])]], r)[0];
  const optsD = { style: 'dogbone', side: 'long', R: r, d: r, outline: [[O.line([x0, y0], [x1, y0]), O.line([x1, y0], [x1, y1]), O.line([x1, y1], [x0, y1]), O.line([x0, y1], [x0, y0])]] };
  ok(RL.relieveLoop(plain, optsD).count === 4, 'the plain pocket: the option finds its 4 sharp inside corners');
  const eroded = O.offsetRegion([loop], r)[0];
  const res = RL.relieveLoop(eroded, { ...optsD, outline: [loop] });
  ok(!!eroded && res.count === 0 && res.loop.length === eroded.length && res.loop.every((q, i) => q === eroded[i]), 'with the reliefs in the outline the option finds no sharp line-to-line inside corner left: 0 reliefs added, the path is the same loop');
}

section('Exact Solids: the rule');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('cornerrelief'), 'cornerrelief is not in KRN_BUILT: with Exact Solids on, the part falls back to the mesh kernel and says so');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
