#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-directface.mjs — ORS4.27: Offset face and Merge faces (directface.js, directface-mesh.js) on the mesh kernel, in Node with manifold-3d.
 *   node tools/partcraft-test/test-directface.mjs [--verbose]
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
const near = (a, b, tol = 1e-2) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), SC = await import(DEV + 'script.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const why = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.status + ': ' + x.message).join(' | ') || 'ok';
const face = (r, name) => r.faces.find((f) => f.name === name);
const refOf = (r, name) => B.faceRef(face(r, name));
const height = (r) => { const Pp = r.mesh.positions; let lo = 1e9, hi = -1e9; for (let i = 1; i < Pp.length; i += 3) { lo = Math.min(lo, Pp[i]); hi = Math.max(hi, Pp[i]); } return hi - lo; };
const box = () => { const part = P.newPart('Box'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 }); return { part, b, r: build(part) }; };
const offset = (part, r, names, distance) => P.addFeature(part, 'offsetface', { faces: names.map((n) => refOf(r, n)), distance });
const merge = (part, props) => P.addFeature(part, 'mergefaces', props);
const msg = (r, f) => r.results.get(f.id).status + ': ' + (r.results.get(f.id).message || r.results.get(f.id).warning || '');
const t0 = Date.now();

section('Offset the top of a 40 x 30 x 20 box by 5 and by -3');
{
  const { part, b, r: r0 } = box();
  const o = offset(part, r0, [`${b.id}.end`], 5);
  ok(o.name === 'OffsetFace1', 'a new step is OffsetFace1');
  let r = build(part);
  ok(okAll(r) && near(r.stats.volume, 30000) && near(height(r), 25) && closed(r.mesh), `25 high, ${r.stats.volume} ${why(r)}`);
  const top = face(r, `${b.id}.end`);
  ok(top && top.type === 'plane' && near(top.o[1], 25, 1e-6) && near(top.area, 1200), 'the face keeps its name, a plane at 25');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  r = build(part); ok(okAll(r) && near(r.frames.get(sk.id).o[1], 25, 1e-6), 'a later sketch sits on the moved face');
  o.distance = -3; r = build(part); ok(okAll(r) && near(r.stats.volume, 20400) && near(height(r), 17), 'edited to -3: 20400, ' + r.stats.volume);
  o.distance = -20; r = build(part); ok(r.results.get(o.id).status === 'error' && near(r.stats.volume, 24000), 'onto the bottom is refused: ' + msg(r, o));
  o.distance = -25; r = build(part); ok(r.results.get(o.id).status === 'error' && near(r.stats.volume, 24000), 'through the bottom is refused: ' + msg(r, o));
  o.distance = 0; r = build(part); ok(/zero/.test(msg(r, o)), msg(r, o));
  o.distance = 5; o.suppressed = true; ok(near(build(part).stats.volume, 24000), 'suppressed: the box');
}

section('A wedge: the slanted walls keep their slope');
{
  const part = P.newPart('Wedge'); const b = shape(part, 'wedge', { length: 40, width: 30, height: 20, topLength: 20, topWidth: 30 });
  const r0 = build(part); ok(okAll(r0) && near(r0.stats.volume, 18000), 'wedge 18000: ' + r0.stats.volume);
  const top = r0.faces.find((f) => f.type === 'plane' && near(f.n[1], 1, 1e-6));
  const slant = (r) => r.faces.filter((f) => f.type === 'plane' && Math.abs(f.n[1]) > 0.1 && Math.abs(f.n[1]) < 0.9);
  const before = slant(r0); ok(before.length === 2, 'two slanted walls');
  const o = offset(part, r0, [top.name], 5);
  let r = build(part);
  ok(okAll(r) && near(r.stats.volume, 20625) && near(height(r), 25) && closed(r.mesh), `top up 5: ${r.stats.volume} (20625) ${why(r)}`);
  ok(slant(r).length === 2 && slant(r).every((f, i) => near(Math.abs(f.n[1]), Math.abs(before[i].n[1]), 1e-9)), 'the slopes are the same: ' + slant(r).map((f) => f.n[1].toFixed(6)));
  ok(near(face(r, top.name).area, 15 * 30), 'the top is 15 x 30 now: ' + face(r, top.name).area);
  o.distance = -3; r = build(part); ok(okAll(r) && near(r.stats.volume, 16065), 'top down 3: ' + r.stats.volume);
  o.distance = 25; r = build(part); ok(r.results.get(o.id).status === 'error', 'past where the slopes meet: refused: ' + msg(r, o));
  // a slanted wall itself
  o.distance = 4; o.faces = [B.faceRef(before[0])]; r = build(part);
  const shifted = face(r, before[0].name);
  ok(okAll(r) && r.stats.volume > 18000 && near(Math.abs(shifted.n[1]), Math.abs(before[0].n[1]), 1e-9) && closed(r.mesh), 'offsetting the slanted wall: ' + r.stats.volume + ' ' + why(r));
  const thick = 4 / Math.hypot(before[0].n[0], before[0].n[2]);
  ok(near(r.stats.volume, 18000 + thick * 20 * 30, 0.01), `by ${thick.toFixed(4)} along the floor: ${r.stats.volume}`);
}

section('Two faces at once: corners stay sharp');
{
  const { part, b, r: r0 } = box();
  const side = r0.faces.find((f) => f.type === 'plane' && near(f.n[0], 1, 1e-9));
  offset(part, r0, [`${b.id}.end`, side.name], 5);
  const r = build(part);
  ok(okAll(r) && near(r.stats.volume, 45 * 25 * 30) && closed(r.mesh) && r.faces.length === 6 && r.edges.length === 12, `45 x 25 x 30: ${r.stats.volume}, ${r.faces.length} faces ${why(r)}`);
}

section('A hole square to the face is carried along; a rounded edge is refused');
{
  const part = P.newPart('Hole'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  const c = shape(part, 'cylinder', { diameter: 10, height: 8, op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r0 = build(part); const area = face(r0, `${b.id}.end`).area;
  const o = offset(part, r0, [`${b.id}.end`], 5);
  let r = build(part);
  ok(okAll(r) && near(r.stats.volume, r0.stats.volume + area * 5, 0.05) && face(r, `${c.id}.side`)?.type === 'cylinder' && closed(r.mesh), `out: ${r.stats.volume} ${why(r)}`);
  o.distance = -5; r = build(part); ok(okAll(r) && near(r.stats.volume, r0.stats.volume - area * 5, 0.05), `in: ${r.stats.volume} ${why(r)}`);
  o.faces = [refOf(r0, `${c.id}.side`)]; r = build(part); ok(/flat faces/.test(msg(r, o)), 'a curved face: ' + msg(r, o));
  const p2 = P.newPart('Round'); const b2 = shape(p2, 'box', { length: 40, width: 30, height: 20 }); const r2 = build(p2);
  const e = r2.edges.find((x) => x.faces.includes(`${b2.id}.end`));
  P.addFeature(p2, 'fillet', { edges: [B.edgeRef(e)], radius: 3 });
  const r3 = build(p2); ok(okAll(r3), 'a fillet on the top: ' + why(r3));
  const o3 = offset(p2, r3, [`${b2.id}.end`], 5); const r4 = build(p2);
  ok(r4.results.get(o3.id).status === 'error' && /cannot be extended/.test(msg(r4, o3)) && near(r4.stats.volume, r3.stats.volume), msg(r4, o3));
}

section('A side moved where a long triangle would turn over, and past a hole');
{
  const part = P.newPart('Side'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  shape(part, 'cylinder', { diameter: 6, height: 25, op: 'cut', reverse: false, plane: { kind: 'face', feature: b.id, face: 'end' }, at: [8, 4] });
  const r0 = build(part); ok(okAll(r0) && r0.stats.genus === 1, 'a block with a through hole: ' + r0.stats.volume.toFixed(2) + ' ' + why(r0));
  for (const side of r0.faces.filter((f) => f.type === 'plane' && near(f.n[1], 0, 1e-9))) {
    for (const d of [15, 3, -3]) {
      const o = offset(part, r0, [side.name], d); const r = build(part);
      ok(okAll(r) && near(r.stats.volume, r0.stats.volume + side.area * d, 0.01) && r.stats.genus === 1 && closed(r.mesh) && r.faces.length === r0.faces.length, `${side.name} by ${d}: ${r.stats.volume.toFixed(2)} ${why(r)}`);
      part.features.splice(part.features.indexOf(o), 1);
    }
  }
  const right = r0.faces.find((f) => f.type === 'plane' && near(f.n[0], 1, 1e-9));
  const o = offset(part, r0, [right.name], -18); const r = build(part);
  ok(r.results.get(o.id).status === 'error' && near(r.stats.volume, r0.stats.volume), 'a side pushed past the hole is refused: ' + msg(r, o));
}

const seamPart = () => {
  const part = P.newPart('Seam');
  const a = shape(part, 'box', { length: 30, width: 30, height: 20, centred: false, at: [0, 0] });
  const b = shape(part, 'box', { length: 10, width: 30, height: 20, centred: false, at: [30, 0] });
  return { part, a, b, r: build(part) };
};
section('Merge faces: a seam on a flat side');
{
  const { part, a, b, r: r0 } = seamPart();
  const tops = r0.faces.filter((f) => f.type === 'plane' && near(f.n[1], 1, 1e-9));
  ok(okAll(r0) && tops.length === 2 && near(r0.stats.volume, 24000), `two tops with a seam: ${tops.map((f) => f.name)} ${r0.faces.length} faces, ${r0.stats.volume} ${why(r0)}`);
  const big = `${a.id}.end`, small = `${b.id}.end`;
  const later = offset(part, r0, [small], 5);
  let r = build(part); ok(r.results.get(later.id).status === 'error' && /same plane/.test(msg(r, later)), 'one half of a seamed face: ' + msg(r, later));
  part.features.splice(part.features.indexOf(later), 1);
  const m = merge(part, { faces: [refOf(r0, big), refOf(r0, small)], all: false });
  r = build(part);
  const t = r.faces.filter((f) => f.type === 'plane' && near(f.n[1], 1, 1e-9));
  ok(okAll(r) && t.length === 1 && t[0].name === big && near(t[0].area, 1200) && t[0].was?.includes(small) && near(r.stats.volume, 24000), `one top: ${t.map((f) => f.name + ' ' + f.area)} ${why(r)}`);
  ok(!r.edges.some((e) => near(e.at[1], 20, 1e-6) && near(e.at[0], 30, 1e-6) && e.faces.includes(big) && e.faces.includes(small)), 'no seam edge on top');
  ok(r.mesh.segEdge && r.results.get(m.id).info.mergedFaces.faces === 2, 'the view draws the named edges; 2 faces merged');
  // a later step that named the face that went follows the merged one
  const o = P.addFeature(part, 'offsetface', { faces: [refOf(r0, small)], distance: 5 });
  r = build(part); ok(okAll(r) && near(r.stats.volume, 30000) && near(height(r), 25), `a step naming the old face takes the merged one: ${r.stats.volume} ${why(r)}`);
  ok(B.findFace(r.faces, { name: small }) >= 0, 'the old name still finds it');
  const e0 = r0.edges.find((e) => e.faces.includes(small) && e.faces.some((n) => n.startsWith(b.id + '.side')) && near(e.at[1], 20, 1e-6));
  o.suppressed = true; r = build(part); ok(e0 && B.findEdge(r.edges, B.edgeRef(e0)) >= 0, 'an edge of the old face is found by its old names: ' + e0?.faces);
  part.features.splice(part.features.indexOf(o), 1);
  // all: true with nothing picked merges every seam (top, bottom, front, back)
  m.faces = []; m.all = true; r = build(part);
  ok(okAll(r) && r.faces.length === 6 && near(r.stats.volume, 24000), `every seam: ${r.faces.length} faces, info ${JSON.stringify(r.results.get(m.id).info.mergedFaces)}`);
  m.faces = [refOf(r0, small)]; r = build(part); ok(okAll(r) && r.faces.length === 6, 'every seam of the body picked: ' + r.faces.length);
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: a.id, face: 'end' } });
  r = build(part); ok(r.results.get(sk.id).status === 'ok' && near(r.frames.get(sk.id).o[1], 20), 'a sketch on the merged face builds');
  const back = P.readPart(P.toJSON(part)), rb = build(back);
  ok(JSON.parse(P.toJSON(part)).version === 114 && rb.faces.length === 6 && near(rb.stats.volume, 24000), 'saved (version 114) and reopened');
  const sc = SC.partToScript(part), rd = SC.scriptToPart(typeof sc === 'string' ? sc : sc.text), rs = build(rd.part || rd);
  ok(rs.faces.length === 6 && okAll(rs), 'script round trip: ' + why(rs));
}

section('Merge, then offset every face of the result, with a hole in it');
{
  const { part, a, r: r1 } = seamPart();
  shape(part, 'cylinder', { diameter: 8, height: 25, op: 'cut', plane: { kind: 'face', feature: a.id, face: 'end' }, at: [12, 6] });
  merge(part, { faces: [], all: true });
  const r0 = build(part); ok(okAll(r0) && r0.stats.genus === 1 && r0.faces.length === 7, 'merged block with a hole: ' + r0.faces.length + ' faces ' + why(r0));
  for (const f of r0.faces.filter((x) => x.type === 'plane')) for (const d of [7, -2]) {
    const o = offset(part, r0, [f.name], d); const r = build(part);
    ok(okAll(r) && near(r.stats.volume, r0.stats.volume + f.area * d, 0.01) && r.faces.length === 7 && closed(r.mesh), `${f.name} by ${d}: ${r.stats.volume.toFixed(2)} of ${(r0.stats.volume + f.area * d).toFixed(2)}, ${r.faces.length} faces ${why(r)}`);
    part.features.splice(part.features.indexOf(o), 1);
  }
}

section('Merge faces: refusals');
{
  const { part, b, r: r0 } = box();
  const side = r0.faces.find((f) => f.type === 'plane' && near(f.n[0], 1, 1e-9));
  const m = merge(part, { faces: [refOf(r0, `${b.id}.end`), B.faceRef(side)], all: false });
  let r = build(part); ok(/not on one surface/.test(msg(r, m)) && near(r.stats.volume, 24000), msg(r, m));
  m.faces = [refOf(r0, `${b.id}.end`)]; r = build(part); ok(/two or more/.test(msg(r, m)), msg(r, m));
  m.faces = []; m.all = true; r = build(part); ok(/nothing to merge/.test(msg(r, m)), msg(r, m));
  const p2 = P.newPart('Apart'); const c = shape(p2, 'box', { length: 40, width: 30, height: 20 });
  shape(p2, 'box', { length: 6, width: 40, height: 5, op: 'cut', plane: { kind: 'face', feature: c.id, face: 'end' } });
  const r2 = build(p2), halves = r2.faces.filter((f) => f.name === `${c.id}.end`);
  const m2 = merge(p2, { faces: halves.map(B.faceRef), all: false }); const r3 = build(p2);
  ok(halves.length === 2 && /do not touch/.test(msg(r3, m2)), msg(r3, m2));
}

section('Parameter, offset file version and script, damaged files, Exact Solids');
{
  const { part, b, r: r0 } = box();
  const o = offset(part, r0, [`${b.id}.end`], 5);
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'k', expr: '2' }], links: [{ target: `${o.id}.distance`, expr: 'k*3' }] };
  PP.applyPartParams(part);
  let r = build(part); ok(o.distance === 6 && near(r.stats.volume, 31200), `equation k*3: ${o.distance}, ${r.stats.volume}`);
  part.params = { vars: [], links: [] };
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 114 && P.VERSION >= 114, `file version ${j.version}`);
  const sc = SC.partToScript(part), text = typeof sc === 'string' ? sc : sc.text;
  const rd = SC.scriptToPart(text), p3 = rd.part || rd;
  ok(/offsetface/.test(text) && near(build(p3).stats.volume, 31200), 'script read back: ' + why(build(p3)));
  for (const [what, edit] of [['distance', (f) => { f.distance = 'x'; }], ['face name', (f) => { f.faces = [{ name: '../x' }]; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features.find((f) => f.type === 'offsetface'));
    let m = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { m = e.message; }
    ok(m.length > 0, `a bad ${what} is refused when opening ("${m}")`);
  }
  ok(P.fileVersion(box().part) === 8, 'a part without the steps is written as before');
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('offsetface') && !KB.KRN_BUILT.has('mergefaces'), 'Exact Solids hands the part to the default kernel');
}
section('Merge faces on curved faces: a STEP file whose hole wall is two half cylinders (MW.921)');
{
  const MI = await import(DEV + 'meshimport.js'), SR = await import(DEV + 'step/read.js'), DM = await import(DEV + 'directface-mesh.js');
  const { splitHoleStep } = await import('./step-split-fixture.mjs');
  const open = (opts) => {
    const read = MI.repairMesh(MI.meshFromStep(SR.readStep(new TextEncoder().encode(splitHoleStep(opts)))));
    const part = P.newPart('Split');
    P.addFeature(part, 'import', { file: 'split-hole.step', mesh: MI.encodeMesh(read), units: 'mm', up: 'z', op: 'add' });
    return { part, r: build(part), read };
  };
  const walls = (r) => r.faces.filter((f) => f.type === 'cylinder');
  {
    const { part, r: r0, read } = open({});
    ok(read.tol === 1e-7 && walls(r0).length === 2 && r0.faces.filter((f) => f.type === 'plane').length === 6, `as opened: two half walls, one top (${r0.faces.length} faces), file tolerance ${read.tol}`);
    const half = walls(r0)[0];
    const m = merge(part, { all: true }); let r = build(part);
    ok(okAll(r) && walls(r).length === 1 && near(walls(r)[0].area, walls(r0)[0].area + walls(r0)[1].area, 0.1) && near(r.stats.volume, r0.stats.volume) && closed(r.mesh), `all faces: one wall ${why(r)}`);
    ok(r.results.get(m.id).info.mergedFaces.faces === 2 && r.results.get(m.id).info.mergedFaces.groups === 1, 'the step counts 2 faces into 1');
    ok(walls(r).length === 1 && [walls(r)[0].name, ...(walls(r)[0].was || [])].includes(half.name) && B.findFace(r.faces, B.faceRef(half)) >= 0 && B.findFace(r.faces, B.faceRef(walls(r0)[1])) >= 0, 'references to either half find the merged wall');
    const circles = r.edges.filter((e) => e.type === 'circle'); ok(circles.length === 2 && circles.every((e) => near(e.circ.r, 5, 1e-6)), 'two whole circles, no seam lines: ' + r.edges.length + ' edges');
    const back = P.readPart(P.toJSON(part)); ok(walls(build(back)).length === 1, 'saved and opened again: still one wall');
    m.suppressed = true; ok(walls(build(part)).length === 2, 'without the step: two halves again');
  }
  {
    const { part, r: r0 } = open({});
    const m = merge(part, { faces: walls(r0).map((f) => B.faceRef(f)) }); const r = build(part);
    ok(okAll(r) && walls(r).length === 1, 'the two picked halves merge: ' + msg(r, m));
    const p2 = open({}); const top = p2.r.faces.find((f) => f.type === 'plane' && near(f.n[1], 1, 1e-9));
    const m2 = merge(p2.part, { faces: [B.faceRef(walls(p2.r)[0]), B.faceRef(top)] }); const r2 = build(p2.part);
    ok(/not on one surface/.test(msg(r2, m2)), 'a wall and the top are refused: ' + msg(r2, m2));
  }
  {
    const { part, r: r0 } = open({ placement: 'off', off: 0.002, uncertainty: 1e-7 });
    const m = merge(part, { all: true }); const r = build(part);
    ok(walls(r0).length === 2 && walls(r).length === 2 && /nothing to merge/.test(msg(r, m)), 'axes 0.002 mm apart, file good to 1e-7: two surfaces');
    const q = open({ placement: 'off', off: 0.002, uncertainty: 0.005 }); merge(q.part, { all: true });
    ok(walls(build(q.part)).length === 1, 'the same, file good to 0.005 mm: one surface');
  }
  const cyl = (o, d, r) => ({ type: 'cylinder', o, d, r }), same = (a, b) => DM.sameSurface(a, b, 1e-5, 100);
  ok(same(cyl([0, 0, 0], [0, 0, 1], 2), cyl([0, 0, 40], [0, 0, -1], 2)) && !same(cyl([0, 0, 0], [0, 0, 1], 2), cyl([0, 0, 0], [0, 0, 1], 2.001)) && !same(cyl([0, 0, 0], [0, 0, 1], 2), cyl([0, 0, 0], [0, 1e-3, 1], 2)), 'cylinder: axis line and radius');
  const cone = (o, d, k) => ({ type: 'cone', o, d, k });
  ok(same(cone([1, 2, 3], [0, 0, 1], 0.5), cone([1, 2, 3], [0, 0, 1], 0.5)) && !same(cone([1, 2, 3], [0, 0, 1], 0.5), cone([1, 2, 3], [0, 0, -1], 0.5)) && !same(cone([1, 2, 3], [0, 0, 1], 0.5), cone([1, 2, 4], [0, 0, 1], 0.5)), 'cone: apex, way it opens, angle');
  const sph = (c, r) => ({ type: 'sphere', c, r });
  ok(same(sph([0, 0, 0], 3), sph([0, 0, 0], 3)) && !same(sph([0, 0, 0], 3), sph([0, 0, 0.01], 3)) && !same(sph([0, 0, 0], 3), cyl([0, 0, 0], [0, 0, 1], 3)), 'sphere: centre and radius');
  const tor = (c, d, R, r) => ({ type: 'torus', c, d, R, r });
  ok(same(tor([0, 0, 0], [0, 1, 0], 8, 2), tor([0, 0, 0], [0, -1, 0], 8, 2)) && !same(tor([0, 0, 0], [0, 1, 0], 8, 2), tor([0, 0, 0], [0, 1, 0], 8, 2.1)), 'torus: centre, axis, both radii');
}
section('Merge faces on a sheet metal STEP whose bend is in two strips: it lays flat whole (MW.921)');
{
  const MI = await import(DEV + 'meshimport.js'), SR = await import(DEV + 'step/read.js'), U = await import(DEV + 'sheet-unfold.js');
  const { splitBendStep } = await import('./step-split-fixture.mjs');
  const mesh = MI.encodeMesh(MI.repairMesh(MI.meshFromStep(SR.readStep(new TextEncoder().encode(splitBendStep())))));
  const unfold = (merged) => {
    const part = P.newPart('Bracket');
    P.addFeature(part, 'import', { file: 'bracket.step', mesh, units: 'mm', up: 'z', op: 'add' });
    if (merged) merge(part, { all: true });
    const r = build(part), big = r.faces.filter((f) => f.type === 'plane').sort((a, b) => b.area - a.area)[0];
    const c = P.addFeature(part, 'sheetconvert', { face: B.faceRef(big), r: 3, k: 0.44 });
    const r2 = build(part);
    return { r: r2, ok: r2.results.get(c.id).status === 'ok', flat: U.flatFromRegen(part, r2) };
  };
  const want = (20 + 20 + Math.PI / 2 * (3 + 0.44 * 2)) * 30;   // two legs and the bend allowance, 30 wide
  const before = unfold(false), after = unfold(true);
  ok(before.r.faces.filter((f) => f.type === 'cylinder').length === 4 && after.r.faces.filter((f) => f.type === 'cylinder').length === 2 && after.r.faces.length === 10, `four bend strips become two faces (${before.r.faces.length} -> ${after.r.faces.length})`);
  ok(after.ok && near(after.flat.area, want, 0.01) && after.flat.bends.length === 1, `merged: the flat is whole, ${after.flat?.area.toFixed(2)} (${want.toFixed(2)})`);
  ok(before.ok && before.flat.area < want - 50, `as opened the flat lacks half the bend: ${before.flat?.area.toFixed(2)}`);
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);
