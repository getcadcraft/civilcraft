#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-bodies.mjs — PartCraft's body tools of 2026-10-11 on the exact kernel (OpenCascade in Node): body ids across
 * rebuilds, Combine (join / cut / intersect, keep tools), Move/Copy body (translate, point to point, rotate about an
 * axis / edge / cylinder, align face to face), Scale body (uniform, and non-uniform through brep-gtrsf.js), the path
 * pattern (features and bodies, equal / set spacing, following the path or fixed, closed paths), bodies in linear and
 * circular patterns, the datum modes "between objects" (refgeom.js), the file format and the mesh kernel's share.
 * Every number is checked against arithmetic worked out independently in the comment beside it: volumes by
 * inclusion–exclusion on boxes and cylinders, boxes after transforms from the corners, sx·sy·sz for scales, instance
 * positions on a known line and arc, intersection points by hand.
 *   node tools/partcraft-test/test-bodies.mjs [--verbose]     (or runBodiesTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const PI = Math.PI;

/** 0.15 MW.816: surfaces of the Surfaces set as boundaries: flat rectangles and a round wall. */
export function fillSurfaceKit(N) {
  const box = (hi = 40, top = 45) => {   // six flat surfaces overrunning each other by 5 round a box 40 x `hi` x 40
    const flat = (axis, at, a0 = -5, a1 = 45, b0 = -5, b1 = 45) => N.construct.planarPatch([[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => { const p = [a, b]; p.splice(axis, 0, at); return p; }));
    return [flat(0, 0, -5, hi + 5), flat(0, 40, -5, hi + 5), flat(1, 0), flat(1, hi, -5, top), flat(2, 0, -5, 45, -5, hi + 5), flat(2, 40, -5, 45, -5, hi + 5)];
  };
  const wall = (r, z0, z1) => { const e = N.construct.extrude(N.curve.circle([0, 0, z0], [0, 0, 1], r), [0, 0, z1 - z0]); return e.surface || e; };
  const set = (part, list) => {
    let doc = N.doc.newDoc();
    for (const s of list) doc = N.doc.add(doc, 'surface', s.surface || s).doc;
    part.studies = { nurbs: JSON.parse(N.doc.toJSON(doc)) };
    return part.studies.nurbs.items.map((i, k) => { i.key = 'k' + k; return { surface: i.id, key: i.key }; });
  };
  return { box, wall, set };
}

export async function runBodiesTests({ ok, section, oc, skip = (m) => console.log('  skip ' + m), M = null }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const B = await import(DEV + 'brep.js');
  const K = await import(DEV + 'kernel.js');
  const BD = await import(DEV + 'bodies.js');
  const GT = await import(DEV + 'brep-gtrsf.js');
  const PP = await import(DEV + 'params-part.js');
  const V = await import(DEV + 'vec.js');
  const F = await import(path.join(REPO, 'tools/partcraft-test/fixtures.mjs'));
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const nearV = (a, b, t = 1e-9) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= t);
  const xb = (part) => B.regenerateBrep(part, oc);
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const front = { kind: 'base', name: 'front' }, top = { kind: 'base', name: 'top' }, right = { kind: 'base', name: 'right' };
  const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const body = (r, id) => r.bodies.find((b) => b.id === id);
  const boxOf = (b) => [...b.bbox.min, ...b.bbox.max];
  const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
  /**
   * Two bodies: A = [0,100]×[0,50]×[0,20] (Extrude1, f2), B = [60,140]×[10,40]×[0,30] (Extrude2 as a new body, f4).
   * |A| = 100000, |B| = 72000, A∩B = [60,100]×[10,40]×[0,20] = 40·30·20 = 24000.
   */
  const twoBoxes = () => {
    const part = P.newPart('Bodies');
    const sa = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 50]));
    const A = P.addFeature(part, 'extrude', { sketch: sa.id, depth: 20 });
    const sb = sketchOn(part, front, (sk) => S.addRect(sk, [60, 10], [140, 40]));
    const Bx = P.addFeature(part, 'extrude', { sketch: sb.id, depth: 30, op: 'new' });
    return { part, sa, A, sb, Bx };
  };

  // ======================================================================================
  section('bodies: separate bodies and their ids');
  {
    const { part, A, Bx } = twoBoxes();
    const r = xb(part);
    ok(allOk(r) && r.bodies.length === 2 && rel(body(r, A.id).volume, 100000) && rel(body(r, Bx.id).volume, 72000), `an extrude as a new body: two bodies ${A.id} (100000) and ${Bx.id} (72000), total ${r.stats.volume.toFixed(6)}`);
    ok(r.faceBody.length === r.faces.length && r.faces.every((f, i) => r.faceBody[i] === (P.nameFeatures(f.name)[0] === A.id ? A.id : Bx.id)), 'every face knows its body (faceBody, in regen.faces order)');
    ok(BD.bodyLabel(part, A.id) === 'Extrude1' && BD.bodyLabel(part, `${Bx.id}@f9#2`).startsWith('Extrude2, copy 2 of'), 'body ids in words: "Extrude1", "Extrude2, copy 2 of …"');
    ok(P.fileVersion(part) === 3 && P.readPart(P.toJSON(part)).features[3].op === 'new', 'an extrude with op "new" makes the file version 3 and reads back');
    const plain = P.newPart(); const s = sketchOn(plain, front, (sk) => S.addRect(sk, [0, 0], [1, 1])); P.addFeature(plain, 'extrude', { sketch: s.id, depth: 1 });
    ok(P.fileVersion(plain) === 2, 'a part without body tools stays version 2');
    // an intersect extrude: the overlap of A with a 30-deep 80×30 prism = A∩B = 24000
    const p2 = P.newPart(); const s1 = sketchOn(p2, front, (sk) => S.addRect(sk, [0, 0], [100, 50])); P.addFeature(p2, 'extrude', { sketch: s1.id, depth: 20 });
    const s2 = sketchOn(p2, front, (sk) => S.addRect(sk, [60, 10], [140, 40])); const ix = P.addFeature(p2, 'extrude', { sketch: s2.id, depth: 30, op: 'intersect' });
    ok(rel(xb(p2).stats.volume, 24000), 'an extrude with op "intersect" keeps the overlap: 24000');
    if (M) {
      const km = K.regenerate(p2, M);
      ok(rel(km.stats.volume, 24000, 1e-9), 'the mesh kernel builds "intersect" too (boxes: exact 24000)');
      ix.op = 'new';
      const kn = K.regenerate(p2, M);
      ok(kn.results.get(ix.id).status === 'error' && /exact kernel/.test(kn.results.get(ix.id).message), 'the mesh kernel refuses a new body, saying it needs the exact kernel');
    } else skip('manifold missing: mesh-kernel checks');
  }

  // ======================================================================================
  section('bodies: Combine');
  {
    const { part, A, Bx, sa } = twoBoxes();
    const c = P.addFeature(part, 'combine', { op: 'cut', target: A.id, tools: [Bx.id] });
    let r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 76000) && r.bodies.length === 1 && r.bodies[0].id === A.id, `cut: |A| − |A∩B| = 100000 − 24000 = 76000 (${r.stats.volume.toFixed(6)}), one body keeping the target's id`);
    ok(r.faces.some((f) => f.name && f.name.endsWith('@' + c.id)), 'the pocket walls are the tool\'s faces, named …@' + c.id);
    c.op = 'join'; r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 148000) && r.bodies.length === 1, `join: |A| + |B| − |A∩B| = 148000 (${r.stats.volume.toFixed(6)})`);
    c.op = 'intersect'; r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 24000), `intersect: |A∩B| = 24000 (${r.stats.volume.toFixed(6)})`);
    c.op = 'cut'; c.keep = true; r = xb(part);
    ok(allOk(r) && r.bodies.length === 2 && rel(body(r, A.id).volume, 76000) && rel(body(r, Bx.id).volume, 72000), 'cut keeping the tool: A = 76000 and B = 72000 stay two bodies');
    // the target follows an upstream edit: A 100 → 120 wide, A∩B = 60·30·20 = 36000
    sa.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((p) => { p.x = 120; });
    r = xb(part);
    ok(allOk(r) && rel(body(r, A.id).volume, 120 * 50 * 20 - 36000), `A widened to 120 upstream: Combine still finds both bodies, A = 120000 − 36000 = 84000 (${body(r, A.id)?.volume.toFixed(6)})`);
    // a fillet on an edge of the pocket (between A's top face and a tool face) survives moving B upstream
    c.keep = false; r = xb(part);
    const e = r.edges.find((x) => x.faces.some((n) => n === `${A.id}.end`) && x.faces.some((n) => n.endsWith('@' + c.id)) && x.type === 'line' && Math.abs(x.a[1] - x.b[1]) < 1e-9);
    const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 2 });
    r = xb(part);
    const v1 = r.stats.volume;
    // a convex edge: the round takes (1 − π/4)·r² off along its length
    ok(allOk(r) && rel(v1, 84000 - (1 - PI / 4) * 4 * e.len, 1e-9), `a fillet r 2 on a pocket edge named by the tool face (…@${c.id}): 84000 − (1 − π/4)·4·${+e.len.toFixed(6)} (${v1.toFixed(6)})`);
    const sb = part.features.find((f) => f.id === part.features.find((g) => g.id === Bx.id).sketch);
    sb.sketch.entities.filter((p) => p.type === 'point').forEach((p) => { p.x -= 5; });
    r = xb(part);
    ok(allOk(r) && r.results.get(fil.id).status === 'ok', `B moved 5 left upstream: the fillet still finds its edge (${why(r) || 'all built'})`);
    P.deleteFeatures(part, [fil.id]);
    // a second Combine naming the consumed tool fails in words
    const c2 = P.addFeature(part, 'combine', { op: 'join', target: A.id, tools: [Bx.id] });
    r = xb(part);
    ok(r.results.get(c2.id).status === 'error' && /tool body Extrude2 is gone/.test(r.results.get(c2.id).message), `a tool already used up is named: "${r.results.get(c2.id).message}"`);
    ok(P.dependsOn(c2).includes(A.id) && P.dependsOn(c2).includes(Bx.id), 'Combine depends on the features that made its bodies');
    const names = P.deleteFeatures(part, [Bx.id]);
    ok(names.includes(c.name) && names.includes(c2.name), 'deleting Extrude2 deletes the Combines that use its body');
  }
  {
    // three bodies: A, B and a cylinder C (r 10 about (30, 25), z 0…40, new): C∩A = π·10²·20 = 2000π, C∩B = ∅
    const { part, A, Bx } = twoBoxes();
    const sc = sketchOn(part, front, (sk) => S.addCircle(sk, [30, 25], 10));
    const C = P.addFeature(part, 'extrude', { sketch: sc.id, depth: 40, op: 'new' });
    const c = P.addFeature(part, 'combine', { op: 'join', target: A.id, tools: [Bx.id, C.id] });
    let r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 100000 + 72000 + 4000 * PI - 24000 - 2000 * PI), `join of three: |A|+|B|+|C| − |A∩B| − |A∩C| = 148000 + 2000π (${r.stats.volume.toFixed(6)})`);
    c.op = 'cut'; r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 100000 - 24000 - 2000 * PI), `cut by two tools: 76000 − 2000π (${r.stats.volume.toFixed(6)})`);
    c.op = 'intersect'; c.tools = [C.id]; r = xb(part);
    ok(allOk(r) && rel(body(r, A.id).volume, 2000 * PI) && rel(body(r, Bx.id).volume, 72000) && r.faces.some((f) => f.type === 'cylinder' && near(f.r, 10)), `A intersected with the cylinder: 2000π with a true cylinder r 10 (${body(r, A.id).volume.toFixed(6)}); B, not a tool, is left alone`);
    c.tools = [Bx.id, C.id]; r = xb(part);
    ok(r.results.get(c.id).status === 'error' && /do not overlap/.test(r.results.get(c.id).message), 'intersect of A, B and C (nothing common to all three) is refused in words');
    c.tools = [A.id]; r = xb(part);
    ok(r.results.get(c.id).status === 'error' && /own tools/.test(r.results.get(c.id).message), 'the target as its own tool is refused');
  }

  // ======================================================================================
  section('bodies: Move/Copy body');
  {
    const { part, A, Bx } = twoBoxes();
    const m = P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'translate', dx: 10, dy: -5, dz: 50, copy: true });
    let r = xb(part);
    const cp = body(r, `${Bx.id}@${m.id}#1`);
    ok(allOk(r) && r.bodies.length === 3 && cp && nearV(boxOf(cp), [70, 5, 50, 150, 35, 80]) && nearV(boxOf(body(r, Bx.id)), [60, 10, 0, 140, 40, 30]), 'copy moved by (10, −5, 50): the copy\'s box is [70,150]×[5,35]×[50,80], the original stays');
    ok(rel(r.stats.volume, 100000 + 72000 * 2), 'three bodies: 100000 + 2·72000');
    m.copy = false; r = xb(part);
    ok(allOk(r) && r.bodies.length === 2 && nearV(boxOf(body(r, Bx.id)), [70, 5, 50, 150, 35, 80]), 'moved without a copy: the same body id, now at [70,150]×[5,35]×[50,80]');
    ok(r.faces.some((f) => f.name === `${Bx.id}.end` && near(f.o[2], 80)), 'a moved body keeps its face names (its end face now at z 80)');
    // point to point: B's corner (60, 10, 0) onto (0, 0, 100)
    Object.assign(m, { mode: 'points', from: { kind: 'sketch', sketch: Bx.sketch, entity: part.features.find((f) => f.id === Bx.sketch).sketch.entities.find((e) => e.type === 'point').id }, to: { kind: 'fixed', p: [0, 0, 100] } });
    r = xb(part);
    ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [0, 0, 100, 80, 30, 130]), 'point to point: B\'s first sketch corner (60, 10) onto (0, 0, 100) → [0,80]×[0,30]×[100,130]');
    // rotate 90° about the line x = 60, z = 0 along +Y (right-handed: +X turns to −Z): x' = 60 + z, z' = −(x − 60)
    Object.assign(m, { mode: 'rotate', axis: { kind: 'fixed', o: [60, 0, 0], d: [0, 1, 0] }, angle: 90 });
    r = xb(part);
    ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [60, 10, -80, 90, 40, 0], 1e-9) && rel(body(r, Bx.id).volume, 72000), 'rotate 90° about the line x 60, z 0 (+Y): [60,90]×[10,40]×[−80,0], volume unchanged');
    // the same axis taken from B's own edge (x 60, z 0, along y): either sense of the edge gives one of the two quarter turns
    r = xb(part);
    const eB = B.regenerateBrep({ ...part, rollback: P.indexOf(part, m.id) }, oc).edges.find((x) => x.type === 'line' && near(x.a[0], 60) && near(x.b[0], 60) && near(x.a[2], 0) && near(x.b[2], 0));
    Object.assign(m, { axis: null, edge: B.edgeRef(eB) });
    r = xb(part);
    const bb = boxOf(body(r, Bx.id));
    ok(allOk(r) && (nearV(bb, [60, 10, -80, 90, 40, 0], 1e-9) || nearV(bb, [30, 10, 0, 60, 40, 80], 1e-9)), `rotate about a picked straight edge: [${bb.map((v) => +v.toFixed(6))}]`);
    // about a cylinder's axis: a new cylinder C about (30, 25) along Z; B turned 180° about it: x' = 60 − x, y' = 50 − y
    const sc = sketchOn(part, front, (sk) => S.addCircle(sk, [30, 25], 5));
    P.moveFeature(part, sc.id, P.indexOf(part, m.id));
    const C = P.addFeature(part, 'extrude', { sketch: sc.id, depth: 5, op: 'new' });
    P.moveFeature(part, C.id, P.indexOf(part, m.id));
    const cyl = B.regenerateBrep({ ...part, rollback: P.indexOf(part, m.id) }, oc).faces.find((f) => f.type === 'cylinder');
    Object.assign(m, { edge: null, face: B.faceRef(cyl), angle: 180 });
    r = xb(part);
    ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [-80, 10, 0, 0, 40, 30], 1e-9), 'rotate 180° about a cylinder\'s axis (30, 25): [60,140] → [−80,0], [10,40] → [10,40] (y 50 − y)');
    // align: B's bottom face (z 0, normal −Z) face to face onto A's top (z 20, normal +Z): B sits on A, z 20…50
    Object.assign(m, { mode: 'align', face: null, planes: [{ kind: 'face', feature: Bx.id, face: 'start' }, { kind: 'face', feature: A.id, face: 'end' }], flip: false });
    r = xb(part);
    ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [60, 10, 20, 140, 40, 50], 1e-9), 'align face to face: B\'s bottom onto A\'s top → [60,140]×[10,40]×[20,50]');
    // align B's side face (x 140, +X) onto the top plane (y 0, normal +Y): turn +X to −Y about the face centre (140, 25, 15),
    // (x, y, z) → (140 + (y − 25), 25 − (x − 140), z), then down 25 so the face lies in y 0: [125,155]×[0,80]×[0,30]
    const sideName = xb({ ...part, rollback: P.indexOf(part, m.id) }).faces.find((f) => f.name?.startsWith(Bx.id + '.side') && f.type === 'plane' && near(f.n[0], 1)).name;
    Object.assign(m, { planes: [B.refForName(sideName), top] });
    r = xb(part);
    ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [125, 0, 0, 155, 80, 30], 1e-9), `align a side face onto the top plane: [125,155]×[0,80]×[0,30] ([${boxOf(body(r, Bx.id)).map((v) => +v.toFixed(6))}])`);
    m.planes = [B.refForName(sideName)]; r = xb(part);
    ok(r.results.get(m.id).status === 'error' && /Pick the face/.test(r.results.get(m.id).message), 'align with one plane asks for the other');
    ok(PP.partAdapter.targets(part).has(m.id + '.angle') === true && PP.fieldInUse({ ...m, mode: 'rotate' }, 'angle') && !PP.fieldInUse({ ...m, mode: 'translate' }, 'angle'), 'equations can drive the move\'s numbers (registered fields, in use by mode)');
  }

  // ======================================================================================
  await (await import(path.join(REPO, 'tools/partcraft-test/mw183-cases.mjs'))).runFrameCases({ ok, section, build: xb, S, P, BD, B, label: '(reference kernel)' });   // 0.14 MW.183

  // ======================================================================================
  section('bodies: Scale body');
  {
    const { part, A, Bx } = twoBoxes();
    const s = P.addFeature(part, 'scalebody', { bodies: [Bx.id], uniform: true, s: 2, point: { kind: 'fixed', p: [0, 0, 0] } });
    let r = xb(part);
    ok(allOk(r) && rel(body(r, Bx.id).volume, 72000 * 8) && nearV(boxOf(body(r, Bx.id)), [120, 20, 0, 280, 80, 60], 1e-7), 'uniform ×2 about the origin: volume ×8 = 576000, box [120,280]×[20,80]×[0,60]');
    Object.assign(s, { uniform: false, sx: 2, sy: 0.5, sz: 3, point: null });
    r = xb(part);
    // about B's box centre (100, 25, 15): x 100 ± 80, y 25 ± 7.5, z 15 ± 45
    ok(allOk(r) && rel(body(r, Bx.id).volume, 72000 * 3) && nearV(boxOf(body(r, Bx.id)), [20, 17.5, -30, 180, 32.5, 60], 1e-6), 'non-uniform 2 × 0.5 × 3 about its box centre: volume × sx·sy·sz = 216000, box [20,180]×[17.5,32.5]×[−30,60]');
    ok(/only flat faces/.test(r.results.get(s.id).note || ''), 'a box scaled non-uniformly is exact (only planes and lines), and the note says so');
    ok(r.faces.some((f) => f.name === `${Bx.id}.end` && near(f.o[2], 60, 1e-6)), 'the scaled body keeps its face names');
  }
  {
    // a cylinder r 10, 40 long about (30, 25) scaled 2 × 0.5 × 3 about (30, 25, 0): an elliptic cylinder 20 × 5, 120 long
    const part = P.newPart();
    const sc = sketchOn(part, front, (sk) => S.addCircle(sk, [30, 25], 10));
    const C = P.addFeature(part, 'extrude', { sketch: sc.id, depth: 40 });
    const s = P.addFeature(part, 'scalebody', { bodies: [C.id], uniform: false, sx: 2, sy: 0.5, sz: 3, point: { kind: 'fixed', p: [30, 25, 0] } });
    const r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, PI * 20 * 5 * 120, 1e-7), `elliptic cylinder: π·20·5·120 = 12000π within 1e-7 (${r.stats.volume.toFixed(6)} vs ${(12000 * PI).toFixed(6)})`);
    ok(nearV([...r.stats.bbox.min, ...r.stats.bbox.max], [10, 20, 0, 50, 30, 120], 1e-5), 'its box: [10,50]×[20,30]×[0,120]');
    ok(r.faces.some((f) => f.type === 'spline') && !r.faces.some((f) => f.type === 'cylinder'), 'the cylinder became a B-spline surface (no analytic surface holds an ellipse in the same parameters)');
    ok(/ellipses/.test(r.results.get(s.id).note) && /B-spline/.test(r.results.get(s.id).note), `the note says so: "${r.results.get(s.id).note}"`);
    // points of the scaled side face lie on the ellipse ((x−30)/20)² + ((y−25)/5)² = 1 (mesh vertices on that face)
    const fi = r.faces.findIndex((f) => f.type === 'spline');
    let worst = 0;
    for (let t = 0; t < r.mesh.triFace.length; t++) if (r.mesh.triFace[t] === fi) for (let k = 0; k < 3; k++) {
      const v = r.mesh.indices[t * 3 + k], x = r.mesh.positions[v * 3], y = r.mesh.positions[v * 3 + 1];
      // the distance off the ellipse ≈ |F − 1|·(gradient length)⁻¹; the radius vector bound is enough here
      const F = ((x - 30) / 20) ** 2 + ((y - 25) / 5) ** 2;
      worst = Math.max(worst, Math.abs(Math.sqrt(F) - 1) * 5);
    }
    ok(worst < 2e-5, `the scaled side face's mesh points lie on the ellipse within ${worst.toExponential(1)} mm (float32 positions)`);
    // the flange, scaled 1 × 2 × 0.5 about the origin: volume 302160π exactly ×1
    const fl = F.flange();
    const rev = fl.part.features.find((f) => f.type === 'revolve');
    P.addFeature(fl.part, 'scalebody', { bodies: [rev.id], uniform: false, sx: 1.5, sy: 2, sz: 0.5, point: { kind: 'fixed', p: [0, 0, 0] } });
    const rf = xb(fl.part);
    ok(allOk(rf) && rel(rf.stats.volume, 302160 * PI * 1.5, 2e-7), `the flange scaled 1.5 × 2 × 0.5 (cones, cylinders, 8 holes): 302160π × 1.5 within 2e-7 (${rf.stats.volume.toFixed(4)})`);
    // the deviation bound itself: the unit-circle interpolation against cos/sin at 4000 points
    const n = 64, h = 2 * PI / n, k = 6 / (4 + 2 * Math.cos(h));
    let e = 0;
    for (let q = 0; q < 4000; q++) {
      const u = 2 * PI * q / 4000, j = Math.floor(u / h), t = u / h - j;
      const b = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
      let x = 0, y = 0;
      for (let m = 0; m < 4; m++) { const a = (j + m - 1) * h; x += b[m] * k * Math.cos(a); y += b[m] * k * Math.sin(a); }
      e = Math.max(e, Math.hypot(x - Math.cos(u), y - Math.sin(u)));
    }
    ok(e <= Math.pow(h, 4) / 384 * 1.01 && e > Math.pow(h, 4) / 384 * 0.9, `uniform periodic cubic interpolation of a circle errs h⁴/384 (n 64: ${e.toExponential(3)} vs ${(Math.pow(h, 4) / 384).toExponential(3)}), the bound brep-gtrsf.js sizes n by`);
    ok(throws(() => GT.affineShape(oc, null, { m: [[-1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }, { bbox: { min: [0, 0, 0], max: [1, 1, 1] } }), /handedness/), 'a mirroring map (a negative factor) is refused');
    // its STEP read by native OpenCascade (cadquery-ocp): a valid solid of the same volume
    const PY = path.join(REPO, 'tools/partcraft-test/venv/bin/python');
    if (!(fs.existsSync(PY) && spawnSync(PY, ['-c', 'import OCP'], { encoding: 'utf8' }).status === 0)) skip('cadquery-ocp missing: the scaled STEP is not read back natively');
    else {
      const { text } = B.exportStep(part, oc);
      const TMP = path.join(REPO, 'tmp/partcraft-bodies'); fs.mkdirSync(TMP, { recursive: true });
      const fp = path.join(TMP, 'ellipse.step'); fs.writeFileSync(fp, text);
      const out = execFileSync(PY, ['-c', `
import sys, json
from OCP.STEPControl import STEPControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
r = STEPControl_Reader(); r.ReadFile(sys.argv[1]); r.TransferRoots(); s = r.OneShape()
g = GProp_GProps(); BRepGProp.VolumeProperties_s(s, g)
print(json.dumps({'valid': BRepCheck_Analyzer(s).IsValid(), 'volume': g.Mass()}))
`, fp], { encoding: 'utf8' });
      const j = JSON.parse(out.trim().split('\n').pop());
      ok(j.valid && rel(j.volume, 12000 * PI, 1e-6), `native OpenCascade 7.9 reads the elliptic cylinder's STEP: valid, ${j.volume.toFixed(4)} ≈ 12000π`);
    }
  }

  // ======================================================================================
  section('bodies: path pattern');
  {
    // a 10 × 10 × 10 box body centred (50, 0, 5) and a quarter arc r 50 from (50, 0) to (0, 50) on the front plane;
    // 4 equally spaced = every 30°: following the path, copy i is the box turned 30i° about the Z axis
    const part = P.newPart();
    const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [45, -5], [55, 5]));
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const s2 = sketchOn(part, front, (sk) => S.addArc(sk, [0, 0], [50, 0], [0, 50]));
    const pp = P.addFeature(part, 'pathpattern', { bodies: [e1.id], path: [{ sketch: s2.id }], count: 4 });
    let r = xb(part);
    const centre = (b) => b.bbox.min.map((v, i) => (v + b.bbox.max[i]) / 2);
    const ids = [e1.id, ...[1, 2, 3].map((i) => `${e1.id}@${pp.id}#${i}`)];
    const w30 = 10 * (Math.cos(PI / 6) + Math.sin(PI / 6));   // a 10-square turned 30° spans 10(cos 30° + sin 30°)
    ok(allOk(r) && r.bodies.length === 4 && ids.every((id, i) => body(r, id) && nearV(centre(body(r, id)), [50 * Math.cos(i * PI / 6), 50 * Math.sin(i * PI / 6), 5], 1e-9)), 'along a quarter arc, 4 equal: centres at 50(cos 30i°, sin 30i°, ·) to 1e-9');
    ok(near(body(r, ids[1]).bbox.max[0] - body(r, ids[1]).bbox.min[0], w30, 1e-9) && near(body(r, ids[3]).bbox.max[0] - body(r, ids[3]).bbox.min[0], 10, 1e-9), `following the path: copy 1 turned 30° (box width ${w30.toFixed(6)}), copy 3 turned 90° (10)`);
    pp.orient = 'fixed'; r = xb(part);
    ok(allOk(r) && ids.every((id, i) => nearV(centre(body(r, id)), [50 * Math.cos(i * PI / 6), 50 * Math.sin(i * PI / 6), 5], 1e-9) && near(body(r, id).bbox.max[0] - body(r, id).bbox.min[0], 10, 1e-9)), 'fixed orientation: the same centres, every copy square to the axes');
    ok(rel(r.stats.volume, 4000), 'four boxes: 4000');
    // set distance: 3 copies 10π apart along the arc (25π long): 0°, 36°, 72°
    Object.assign(pp, { spacing: 'distance', d: 10 * PI, count: 3, orient: 'path' });
    r = xb(part);
    ok(allOk(r) && [0, 1, 2].every((i) => nearV(centre(body(r, ids[i])), [50 * Math.cos(i * PI / 5), 50 * Math.sin(i * PI / 5), 5], 1e-9)), 'set distance 10π along r 50: copies every 36°');
    // 0.14 MW.544 over a length: arc r 50 is 25π = 78.5398 long; length 40, 5 copies: step 10, copies at arc 0, 10, 20, 30, 40 = angle s/50 rad
    Object.assign(pp, { spacing: 'length', d: 40, count: 5, orient: 'path' });
    const ids5 = [ids[0], ...[1, 2, 3, 4].map((i) => `${ids[0]}@${pp.id}#${i}`)];
    r = xb(part);
    ok(allOk(r) && [0, 1, 2, 3, 4].every((i) => nearV(centre(body(r, ids5[i])), [50 * Math.cos(10 * i / 50), 50 * Math.sin(10 * i / 50), 5], 1e-9)), 'over a length 40, 5 copies: centres at arc 0, 10, 20, 30, 40 (angle s/50)');
    ok(near(Math.hypot(...[0, 1].map((k) => centre(body(r, ids5[4]))[k] - centre(body(r, ids5[0]))[k])), 100 * Math.sin(40 / 100), 1e-9), 'the last copy is a chord of 100 sin(0.4) from the first (arc 40 on r 50)');
    pp.d = 100; r = xb(part);
    ok(r.results.get(pp.id).status === 'error' && /A length of 100 mm is longer than the path, which is 78\.5398/.test(r.results.get(pp.id).message) && /78\.5398/.test(r.results.get(pp.id).message), `a length of 100 on a path of 78.5398: "${r.results.get(pp.id).message}"`);
    pp.d = 25 * PI; pp.count = 1; r = xb(part);
    ok(r.results.get(pp.id).status === 'error' && /Count of 2 or more/.test(r.results.get(pp.id).message), 'a length with Count 1 is refused in words');
    pp.count = 4; pp.spacing = 'distance'; pp.d = 10 * PI; r = xb(part);
    ok(P.fileVersion(part) <= 44, 'a set distance does not raise the file version');
    pp.spacing = 'length'; pp.d = 40; pp.count = 5;
    ok(P.fileVersion(part) === 45 && JSON.parse(P.toJSON(part)).version === 45 && P.readPart(P.toJSON(part)).features.find((f) => f.id === pp.id).spacing === 'length', 'a part using a length says file version 45 and reads back');
    {   // pathStations by hand: line L 200, 5 copies over 100: step 100/4 = 25; closed L 100, 4 copies over 90: step 30
      const eq = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-12);
      ok(eq(BD.pathStations({ L: 200, s0: 0, closed: false, count: 5, spacing: 'length', d: 100, reverse: false }), [0, 25, 50, 75, 100]), 'stations over a length 100 of a 200 path, 5 copies: 0, 25, 50, 75, 100');
      ok(eq(BD.pathStations({ L: 200, s0: 200, closed: false, count: 3, spacing: 'length', d: 100, reverse: true }), [200, 150, 100]), 'reversed from the far end: 200, 150, 100');
      ok(eq(BD.pathStations({ L: 200, s0: 0, closed: false, count: 5, spacing: 'length', d: 200, reverse: false }), [0, 50, 100, 150, 200]), 'a length equal to the path is allowed on an open path');
      ok(/200 mm/.test(BD.pathStations({ L: 200, s0: 0, closed: false, count: 5, spacing: 'length', d: 300, reverse: false }).error), 'a length of 300 on a 200 path is refused and names 200 mm');
      ok(eq(BD.pathStations({ L: 100, s0: 80, closed: true, count: 4, spacing: 'length', d: 90, reverse: false }), [80, 10, 40, 70]), 'closed, 90 of 100 round from 80: 80, 10, 40, 70 (wrapped)');
      ok(/Equal/.test(BD.pathStations({ L: 100, s0: 0, closed: true, count: 4, spacing: 'length', d: 100, reverse: false }).error) && !BD.pathStations({ L: 100, s0: 0, closed: true, count: 4, spacing: 'length', d: 100 - 1e-6, reverse: false }).error, 'closed: the whole way round is refused (point to Equal), just under it is built');
      ok(BD.pathStations({ L: 200, s0: 0, closed: false, count: 5, spacing: 'length', d: 0, reverse: false }).error && BD.pathStations({ L: 200, s0: 0, closed: false, count: 1, spacing: 'length', d: 50, reverse: false }).error, 'a length of 0 and Count 1 are refused');
      // MW.1020: copies spaced by straight-line distance
      ok(BD.usesPathChord({ features: [{ type: 'pathpattern', spacing: 'chord' }] }) && !BD.usesPathChord({ features: [{ type: 'pathpattern', spacing: 'distance' }] }) && P.fileVersion({ ...P.newPart('v'), features: [{ type: 'pathpattern', spacing: 'chord' }] }) === 141 && BD.PATH_SPACING.includes('chord'), 'a part with straight-line spacing says version 141');
      const line = (x) => [x, 0, 0];
      ok(eq(BD.pathStations({ L: 200, s0: 0, closed: false, count: 5, spacing: 'chord', d: 20, reverse: false, pointAt: line }).map((x) => +x.toFixed(6)), [0, 20, 40, 60, 80]), 'chord stations on a line equal Set distance');
      ok(eq(BD.pathStations({ L: 200, s0: 200, closed: false, count: 3, spacing: 'chord', d: 20, reverse: true, pointAt: line }).map((x) => +x.toFixed(6)), [200, 180, 160]), 'chord reversed');
      const R = 50, half = (s) => [R * Math.cos(s / R), R * Math.sin(s / R), 0], arc = 2 * R * Math.asin(20 / (2 * R));
      const st = BD.pathStations({ L: Math.PI * R, s0: 0, closed: false, count: 5, spacing: 'chord', d: 20, reverse: false, pointAt: half });
      ok(st.length === 5 && st.every((x, i) => Math.abs(x - i * arc) < 1e-5) && st.slice(1).every((x, i) => Math.abs(Math.hypot(half(x)[0] - half(st[i])[0], half(x)[1] - half(st[i])[1]) - 20) < 1e-6), 'half circle R50: each next copy 2R asin(d/2R) = ' + arc.toFixed(4) + ' further, 20 apart straight');
      ok(Math.abs(2 * R * Math.sin(20 / (2 * R)) - 19.867) < 1e-3, 'Set distance 20 on it is 19.867 straight');
      ok(/need 240 mm of path/.test(BD.pathStations({ L: Math.PI * R, s0: 0, closed: false, count: 5, spacing: 'chord', d: 60, reverse: false, pointAt: half }).error), 'off the end: the Set distance sentence');
      ok(/Only 4 of 5/.test(BD.pathStations({ L: 80.2, s0: 0, closed: false, count: 5, spacing: 'chord', d: 20, reverse: false, pointAt: half }).error), 'arc a little long for the straight distance: says how many fit');
      const ringAt = (s) => half(s), C = 2 * Math.PI * R;
      ok(BD.pathStations({ L: C, s0: 0, closed: true, count: 16, spacing: 'chord', d: 20, reverse: false, pointAt: ringAt }).length === 16 && /once round/.test(BD.pathStations({ L: C, s0: 0, closed: true, count: 17, spacing: 'chord', d: 20, reverse: false, pointAt: ringAt }).error), 'closed: 16 fit once round, a 17th would pass the first');
    }
    Object.assign(pp, { spacing: 'distance', d: 10 * PI, count: 3 });
    pp.count = 4; r = xb(part);
    ok(r.results.get(pp.id).status === 'error' && /need .* of path/.test(r.results.get(pp.id).message), `too many copies for the path: "${r.results.get(pp.id).message}"`);
    pp.reverse = true; pp.count = 2; r = xb(part);
    ok(r.results.get(pp.id).status === 'error' && /Reverse/.test(r.results.get(pp.id).message) === false && /left that way/.test(r.results.get(pp.id).message), 'the seed at the path\'s start, reversed: no room that way, said in words');
  }
  {
    // a line and a tangent arc: (0,0)→(50,0), then centre (50,30) r 30 to (80,30); L = 50 + 15π; 5 equal stations s = iL/4,
    // on the line (s, 0), on the arc (50 + 30 sin φ, 30 − 30 cos φ), φ = (s − 50)/30
    const part = P.newPart();
    const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [-2, -2], [2, 2]));
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 4, reverse: true });   // a 4-cube centred on (0, 0, −2)
    const s2 = sketchOn(part, front, (sk) => { S.addLine(sk, [0, 0], [50, 0]); S.addArc(sk, [50, 30], [50, 0], [80, 30]); });
    const pp = P.addFeature(part, 'pathpattern', { bodies: [e1.id], path: [{ sketch: s2.id }], count: 5, orient: 'fixed' });
    const r = xb(part);
    const L = 50 + 15 * PI;
    const want = [0, 1, 2, 3, 4].map((i) => { const s = i * L / 4; if (s <= 50) return [s, 0, -2]; const ph = (s - 50) / 30; return [50 + 30 * Math.sin(ph), 30 - 30 * Math.cos(ph), -2]; });
    const got = [e1.id, ...[1, 2, 3, 4].map((i) => `${e1.id}@${pp.id}#${i}`)].map((id) => body(r, id)).map((b) => b && b.bbox.min.map((v, i) => (v + b.bbox.max[i]) / 2));
    ok(allOk(r) && got.every((g, i) => g && nearV(g, want[i], 1e-8)), `a line + tangent arc path (L = 50 + 15π): 5 copies at equal arc lengths, by hand to 1e-8 (${why(r) || 'built'})`);
  }
  {
    // closed path: a circle r 40 about the origin, a feature seed (a Ø6 boss 5 high on a 120×120×4 plate, at (40, 0)),
    // 6 equal round the loop: plate + 6·π·9·5
    const part = P.newPart();
    const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [-60, -60], [60, 60]));
    P.addFeature(part, 'extrude', { sketch: s0.id, depth: 4 });
    const s1 = sketchOn(part, { kind: 'fixed', o: [0, 0, 4], n: [0, 0, 1] }, (sk) => S.addCircle(sk, [40, 0], 3));
    const boss = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    const s2 = sketchOn(part, front, (sk) => S.addCircle(sk, [0, 0], 40));
    const pp = P.addFeature(part, 'pathpattern', { seeds: [boss.id], path: [{ sketch: s2.id }], count: 6 });
    const r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 120 * 120 * 4 + 6 * PI * 9 * 5) && r.bodies.length === 1, `features along a closed circle: 6 bosses joined to the plate, 57600 + 270π (${r.stats.volume.toFixed(6)})`);
    const walls = r.faces.filter((f) => f.type === 'cylinder' && near(f.r, 3));
    const angles = walls.map((f) => Math.atan2(f.axis.o[1], f.axis.o[0]) * 180 / PI).map((a) => Math.round(((a % 360) + 360) % 360 * 1e6) / 1e6).sort((a, b) => a - b);
    ok(walls.length === 6 && angles.every((a, i) => near(a, i * 60, 1e-6)) && walls.every((f) => near(Math.hypot(f.axis.o[0], f.axis.o[1]), 40, 1e-9)), `the six boss walls on the r 40 circle every 60° (${angles.join(', ')})`);
    ok(r.faces.some((f) => f.name && f.name.includes(`@${pp.id}#5`)), 'copy faces are named …@' + pp.id + '#i');
  }
  {
    // bodies in linear and circular patterns: a 10-cube body, 3 along X every 30 → new bodies; 4 about Y every 90°
    const part = P.newPart();
    const s = sketchOn(part, front, (sk) => S.addRect(sk, [20, 0], [30, 10]));
    const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    const lp = P.addFeature(part, 'lpattern', { seeds: [], bodies: [e.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30 });
    let r = xb(part);
    ok(allOk(r) && r.bodies.length === 3 && nearV(boxOf(body(r, `${e.id}@${lp.id}#2`)), [80, 0, 0, 90, 10, 10]), 'a linear pattern of a body: 3 separate bodies, copy 2 at [80,90]×[0,10]×[0,10]');
    lp.suppressed = true;
    const cp = P.addFeature(part, 'cpattern', { seeds: [], bodies: [e.id], axis: { kind: 'world', axis: 'y' }, count: 4, angle: 360 });
    r = xb(part);
    // about +Y by 90°: (x, z) → (z, −x): [20,30]×[0,10] in (x, z) → x ∈ [0,10], z ∈ [−30,−20]
    ok(r.results.get(cp.id).status === 'ok' && r.bodies.length === 4 && nearV(boxOf(body(r, `${e.id}@${cp.id}#1`)), [0, 0, -30, 10, 10, -20], 1e-9), 'a circular pattern of a body: copy 1 turned 90° about Y to [0,10]×[0,10]×[−30,−20]');
    const back = P.readPart(P.toJSON(part));
    ok(JSON.stringify(back.features.find((f) => f.id === cp.id).bodies) === JSON.stringify([e.id]) && P.fileVersion(part) === 3, 'pattern bodies are saved (version 3) and read back');
    if (M) { const km = K.regenerate(part, M); ok(km.results.get(cp.id).status === 'error' && /exact kernel/.test(km.results.get(cp.id).message), 'the mesh kernel refuses body patterns in words'); }
  }

  // ======================================================================================
  section('bodies: datum geometry between objects');
  {
    // the block 100 × 60 × 40 (x 0…100, y 0…60, z 0…40) with a Ø20 hole through its top at (50, 30)
    const part = P.newPart();
    const s = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 60]));
    const bx = P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
    const hs = sketchOn(part, { kind: 'face', feature: bx.id, face: 'end' }, (sk) => S.addCircle(sk, [50, 30], 10));
    P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'through' });
    let r = xb(part);
    const edgeX = r.edges.find((e) => e.type === 'line' && near(e.a[1], 0) && near(e.b[1], 0) && near(e.a[2], 0) && near(e.b[2], 0));   // (0,0,0)–(100,0,0)
    const rim = r.edges.find((e) => e.type === 'circle' && near(e.at[2], 40));
    const add = (props) => P.addFeature(part, props.type, props);
    const pts = {
      planes3: add({ type: 'point', mode: 'planes3', planes: [front, top, right] }),
      planes3b: add({ type: 'point', mode: 'planes3', planes: [{ kind: 'face', feature: bx.id, face: 'end' }, top, right] }),
      mid: add({ type: 'point', mode: 'mid', edge: B.edgeRef(edgeX) }),
      midPts: add({ type: 'point', mode: 'mid', points: [{ kind: 'fixed', p: [0, 0, 0] }, { kind: 'fixed', p: [10, 20, 30] }] }),
      midCirc: add({ type: 'point', mode: 'mid', edge: B.edgeRef(rim) }),
      meetAxis: add({ type: 'point', mode: 'meet', axis: { kind: 'world', axis: 'z' }, planes: [{ kind: 'face', feature: bx.id, face: 'end' }] }),
      meetEdge: add({ type: 'point', mode: 'meet', edge: B.edgeRef(edgeX), planes: [{ kind: 'fixed', o: [30, 0, 0], n: [1, 1, 0] }] }),
      meetCirc: add({ type: 'point', mode: 'meet', edge: B.edgeRef(rim), planes: [{ kind: 'fixed', o: [50, 0, 0], n: [1, 0, 0] }] }),
      meetCirc2: add({ type: 'point', mode: 'meet', edge: B.edgeRef(rim), planes: [{ kind: 'fixed', o: [50, 0, 0], n: [1, 0, 0] }], flip: true }),
      meetCyl: add({ type: 'point', mode: 'meet', axis: { kind: 'fixed', o: [0, 30, 5], d: [1, 0, 0] }, face: B.faceRef(r.faces.find((f) => f.type === 'cylinder')) }),
      meetCyl2: add({ type: 'point', mode: 'meet', axis: { kind: 'fixed', o: [0, 30, 5], d: [1, 0, 0] }, face: B.faceRef(r.faces.find((f) => f.type === 'cylinder')), flip: true }),
      edgept: add({ type: 'plane', mode: 'edgept', edge: B.edgeRef(edgeX), points: [{ kind: 'fixed', p: [0, 60, 40] }] }),
      midnormal: add({ type: 'plane', mode: 'midnormal', points: [{ kind: 'fixed', p: [0, 0, 0] }, { kind: 'fixed', p: [100, 0, 0] }] }),
      midnormalE: add({ type: 'plane', mode: 'midnormal', edge: B.edgeRef(edgeX) }),
      axis2: add({ type: 'axis', mode: '2pt', points: [{ kind: 'fixed', p: [1, 2, 3] }, { kind: 'fixed', p: [4, 6, 3] }] }),
    };
    r = xb(part);
    const g = (k) => r.refGeom.get(pts[k].id);
    ok(allOk(r), `every datum builds (${why(r) || 'all'})`);
    ok(nearV(g('planes3').p, [0, 0, 0]) && nearV(g('planes3b').p, [0, 0, 40]), 'three planes meet: front/top/right at the origin; the block top (z 40), top and right planes at (0, 0, 40)');
    ok(nearV(g('mid').p, [50, 0, 0]) && nearV(g('midPts').p, [5, 10, 15]), 'midpoint of the edge (0,0,0)–(100,0,0) = (50, 0, 0); between (0,0,0) and (10,20,30) = (5, 10, 15)');
    const mc = g('midCirc').p, st = rim.a;
    ok(near(Math.hypot(mc[0] - 50, mc[1] - 30), 10, 1e-9) && near(mc[2], 40) && nearV([mc[0] + st[0], mc[1] + st[1]], [100, 60], 1e-9), 'midpoint of the full rim circle: on the circle, opposite its start point (half its length)');
    ok(nearV(g('meetAxis').p, [0, 0, 40]), 'the Z axis meets the block top at (0, 0, 40)');
    ok(nearV(g('meetEdge').p, [30, 0, 0]), 'the edge along X meets the plane x + y = 30 at (30, 0, 0)');
    const c1 = g('meetCirc').p, c2 = g('meetCirc2').p;
    ok(near(c1[0], 50) && near(c2[0], 50) && near(c1[2], 40) && nearV([c1[1], c2[1]].sort((a, b) => a - b), [20, 40], 1e-9), 'the rim circle (r 10 about (50, 30)) crosses x = 50 at y 20 and y 40; flip gives the other');
    ok(nearV(g('meetCyl').p, [40, 30, 5], 1e-9) && nearV(g('meetCyl2').p, [60, 30, 5], 1e-9), 'the line y 30, z 5 along X meets the hole (r 10 about x 50) at x 40, flip x 60');
    const ne = g('edgept').frame.n, wantN = V.norm([0, -40, 60]);
    ok(near(Math.abs(V.dot(ne, wantN)), 1, 1e-12) && near(V.dot(V.sub([0, 60, 40], g('edgept').frame.o), ne), 0, 1e-9), 'plane through the X edge and (0, 60, 40): normal ±(0, −40, 60)/|·|, holding the point');
    ok(near(Math.abs(g('midnormal').frame.n[0]), 1) && near(g('midnormal').frame.o[0], 50) && near(Math.abs(g('midnormalE').frame.n[0]), 1) && near(g('midnormalE').frame.o[0], 50), 'square to the segment / the edge at its middle: the plane x = 50');
    ok(nearV(g('axis2').d.map(Math.abs), [0.6, 0.8, 0], 1e-12), 'axis through two points (1,2,3)–(4,6,3): direction (0.6, 0.8, 0)');
    // refusals in words
    const bad = [
      [{ type: 'point', mode: 'planes3', planes: [front, front, top] }, /do not meet in one point/],
      [{ type: 'point', mode: 'meet', axis: { kind: 'world', axis: 'x' }, planes: [top] }, /parallel/],
      [{ type: 'point', mode: 'meet', axis: { kind: 'fixed', o: [0, 80, 5], d: [1, 0, 0] }, face: B.faceRef(r.faces.find((f) => f.type === 'cylinder')) }, /misses the cylinder/],
      [{ type: 'point', mode: 'meet', edge: B.edgeRef(rim), planes: [{ kind: 'fixed', o: [90, 0, 0], n: [1, 0, 0] }] }, /does not reach/],
      [{ type: 'plane', mode: 'edgept', edge: B.edgeRef(edgeX), points: [{ kind: 'fixed', p: [70, 0, 0] }] }, /lies on the line/],
      [{ type: 'plane', mode: 'midnormal', points: [{ kind: 'fixed', p: [1, 1, 1] }, { kind: 'fixed', p: [1, 1, 1] }] }, /same point/],
      [{ type: 'point', mode: 'mid' }, /two points/],
    ];
    for (const [props, re] of bad) {
      const f = add(props);
      const rr = xb(part);
      const res = rr.results.get(f.id);
      ok(res.status === 'error' && re.test(res.message), `refused: "${res.message}"`);
      P.deleteFeatures(part, [f.id]);
    }
    const back = P.readPart(P.toJSON(part));
    const canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));
    const diff = back.features.filter((f) => f.type === 'point' || f.type === 'plane').filter((f) => canon(f) !== canon(part.features.find((x) => x.id === f.id)));
    ok(!diff.length, 'the new datum modes save and read back unchanged' + (diff.length ? ': ' + JSON.stringify(diff[0]) + ' vs ' + JSON.stringify(part.features.find((x) => x.id === diff[0].id)) : ''));
    if (M) {
      const km = K.regenerate(part, M);
      const kk = (k) => km.refGeom.get(pts[k].id);
      ok(nearV(kk('planes3').p, [0, 0, 0]) && nearV(kk('midPts').p, [5, 10, 15]) && nearV(kk('midnormal').frame.o, [50, 0, 0]), 'the mesh kernel builds the modes made of planes and points (three planes, between points, square to a segment)');
      ok(km.results.get(pts.mid.id).status === 'error' && /exact kernel/.test(km.results.get(pts.mid.id).message), 'and refuses the edge ones, saying they need the exact kernel');
    }
  }

  // ======================================================================================
  section('bodies: the Center of mass point (0.15 MW.723)');
  {
    const RG = await import(DEV + 'refgeom.js');
    const ME = await import(DEV + 'measure.js');
    const failR = (extra) => ({ fail: (m) => { throw new Error(m); }, ...extra });
    const mp = { type: 'point', mode: 'mass' };
    ok(nearV(RG.refFeature(mp, failR({ mass: (b) => (b === null ? [1, 2, 3] : [4, 5, 6]) })).p, [1, 2, 3]), 'refFeature: mode mass is what R.mass(null) gives');
    ok(nearV(RG.refFeature({ ...mp, body: 'f2' }, failR({ mass: (b) => (b === 'f2' ? [4, 5, 6] : [0, 0, 0]) })).p, [4, 5, 6]), 'and the picked body is handed on');
    ok(throws(() => RG.refFeature(mp, failR({})), /no solid before this point/) && throws(() => RG.refFeature(mp, failR({ mass: () => null })), /no solid before this point/), 'no R.mass, or no solid: refused in words');
    // the box 100 x 60 x 20 on the origin corner: centre (50, 30, 10). A 40 cube on one end of its top, x 0..40, y 10..50, z 20..60:
    // (120000 (50, 30, 10) + 64000 (20, 30, 40)) / 184000 = (39.565217..., 30, 20.434782...)
    const part = P.newPart('Mass');
    const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 60]));
    const bx = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 20 });
    const p1 = P.addFeature(part, 'point', { mode: 'mass' });
    const s1 = sketchOn(part, { kind: 'face', feature: bx.id, face: 'end' }, (sk) => S.addRect(sk, [0, 10], [40, 50]));
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
    const p2 = P.addFeature(part, 'point', { mode: 'mass' });
    const both = [(120000 * 50 + 64000 * 20) / 184000, 30, (120000 * 10 + 64000 * 40) / 184000];
    const at = (r, f) => r.refGeom.get(f.id)?.p;
    if (M) {
      let r = K.regenerate(part, M, {});
      ok(allOk(r) && nearV(at(r, p1), [50, 30, 10], 1e-4) && nearV(at(r, p2), both, 1e-4), `mesh kernel: ${at(r, p1)} and ${at(r, p2)} (${why(r)})`);
      ok(nearV(at(r, p2), ME.meshMass(r.mesh).centre, 1e-9), 'the point after the cube is Mass properties of the finished part');
      s0.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((e) => { e.x = 140; });
      const pl = P.addFeature(part, 'plane', { mode: '3pt', points: [{ kind: 'ref', feature: p1.id }, { kind: 'fixed', p: [0, 0, 10] }, { kind: 'fixed', p: [0, 30, 10] }] });
      r = K.regenerate(part, M, {});
      ok(nearV(at(r, p1), [70, 30, 10], 1e-4) && near(r.refGeom.get(pl.id).frame.o[2], 10, 1e-4), `a longer box moves the point (${at(r, p1)}) and the plane through it (${why(r)})`);
      const empty = P.newPart('Empty');
      const e1 = P.addFeature(empty, 'point', { mode: 'mass' });
      const es = sketchOn(empty, front, (sk) => S.addRect(sk, [0, 0], [10, 10]));
      const ex = P.addFeature(empty, 'extrude', { sketch: es.id, depth: 5 });
      const re = K.regenerate(empty, M, {});
      ok(re.results.get(e1.id).status === 'error' && /no solid before this point/.test(re.results.get(e1.id).message) && re.results.get(ex.id).status === 'ok', `first in an empty part: refused in words, the part still builds (${why(re)})`);
    }
    const rx = xb(part);
    ok(allOk(rx) && nearV(at(rx, p2), ME.meshMass(rx.mesh).centre, 1e-6), `OpenCascade: ${at(rx, p2)} (${why(rx)})`);
    const back = P.readPart(JSON.parse(P.toJSON(part)));
    ok(P.fileVersion(part) === 85 && back.features.find((f) => f.id === p2.id).mode === 'mass', 'the file says version 85 and reads back');
  }

  // ======================================================================================
  section('bodies: files');
  {
    const { part, A, Bx } = twoBoxes();
    P.addFeature(part, 'combine', { op: 'cut', target: A.id, tools: [Bx.id], keep: true });
    P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'rotate', axis: { kind: 'world', axis: 'z' }, angle: 15, copy: true });
    P.addFeature(part, 'scalebody', { bodies: [A.id], uniform: false, sx: 1, sy: 2, sz: 1, point: { kind: 'fixed', p: [0, 0, 0] } });
    const sp = sketchOn(part, front, (sk) => S.addLine(sk, [0, -20], [200, -20]));
    P.addFeature(part, 'pathpattern', { bodies: [A.id], path: [{ sketch: sp.id }], count: 2, spacing: 'distance', d: 150 });
    const j = P.toJSON(part);
    const back = P.readPart(j);
    const strip = (fs) => fs.filter((f) => f.type !== 'sketch').map((f) => JSON.stringify(f));
    ok(JSON.parse(j).version === 3 && JSON.stringify(strip(back.features)) === JSON.stringify(strip(part.features)), 'Combine, Move, Scale and Path pattern save (version 3) and read back unchanged');
    ok(allOk(xb(back)), 'and the read-back part builds');
    const tamper = (fn, what) => { const t = JSON.parse(j); fn(t); ok(throws(() => P.readPart(JSON.stringify(t)), /bad|unknown|missing/), `a tampered file is refused (${what})`); };
    const find = (t, type) => t.features.find((f) => f.type === type);
    tamper((t) => { find(t, 'combine').op = 'smash'; }, 'combine operation');
    tamper((t) => { find(t, 'combine').target = 'f99'; }, 'a target body of a feature the file lacks');
    tamper((t) => { find(t, 'combine').tools = ['x1']; }, 'a malformed body id');
    tamper((t) => { find(t, 'combine').tools = 'f2'; }, 'tools not a list');
    tamper((t) => { find(t, 'movebody').mode = 'teleport'; }, 'move type');
    tamper((t) => { find(t, 'movebody').dx = 1e9; }, 'move distance');
    tamper((t) => { find(t, 'movebody').planes = [1, 2, 3]; }, 'align planes');
    tamper((t) => { find(t, 'scalebody').sx = 0; }, 'a zero scale');
    tamper((t) => { find(t, 'scalebody').sy = -2; }, 'a negative scale');
    tamper((t) => { find(t, 'pathpattern').count = 0; }, 'path pattern count');
    tamper((t) => { find(t, 'pathpattern').spacing = 'random'; }, 'path pattern spacing');
    tamper((t) => { find(t, 'pathpattern').path = [{ sketch: 'f2' }]; }, 'a path sketch that is an extrude');
    tamper((t) => { find(t, 'pathpattern').bodies = ['f2@f99#1']; }, 'a copy of a feature the file lacks');
    tamper((t) => { t.features.push({ id: 'f990', type: 'point', name: 'P', mode: 'meet', points: [], edge: null, p: [0, 0, 0], planes: [1] }); }, 'a datum point with a bad plane');
    if (M) {
      const km = K.regenerate({ ...part, features: part.features.map((f) => (f.id === Bx.id ? { ...f, op: 'add' } : f)) }, M);   // Extrude2 joined, so Combine is reached
      const tools = part.features.filter((f) => BD.BODY_LABELS[f.type]).map((f) => km.results.get(f.id));
      const c0 = km.results.get(part.features.find((f) => f.type === 'combine').id);
      ok(tools.length === 4 && tools.every((x) => x.status === 'skipped') && /^Combine: not built yet\. It needs an exact kernel/.test(c0.message), `the mesh kernel skips the body tools ("${c0.message}")`);
    }
  }

  // ======================================================================================
  section('bodies: names and hiding (0.4 P3)');
  {
    const I18N = await import(DEV + 'i18n.js');
    I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
    const { part, A, Bx } = twoBoxes();
    let r = xb(part);
    ok(P.fileVersion(part) === 3 && !part.bodyInfo, 'no names or hidden bodies: no bodyInfo key');
    BD.setBodyName(part, A.id, '  Base\u0007 plate  ');
    ok(BD.bodyLabel(part, A.id) === 'Base plate' && BD.autoBodyLabel(part, A.id) === 'Extrude1' && BD.bodyLabel(part, Bx.id) === 'Extrude2', 'a renamed body is called by its name everywhere bodyLabel is used (control characters and spaces trimmed); the other keeps its feature\'s name');
    BD.setBodyName(part, A.id, 'x'.repeat(BD.BODY_NAME_MAX + 200));
    ok(BD.bodyLabel(part, A.id).length === BD.BODY_NAME_MAX, `names are cut at ${BD.BODY_NAME_MAX} characters`);
    BD.setBodyName(part, A.id, '');
    ok(!part.bodyInfo && BD.bodyLabel(part, A.id) === 'Extrude1', 'clearing the name goes back to the feature\'s name and drops the entry');
    BD.setBodyName(part, A.id, 'Extrude1');
    ok(!part.bodyInfo, 'a name equal to the automatic one is not stored');
    // hiding: the faces of B and only the edges between two of B's faces
    BD.setBodiesHidden(part, [Bx.id], true);
    const h = BD.hiddenGeometry(part, r);
    const bFaces = r.faceBody.map((b, i) => (b === Bx.id ? i : -1)).filter((i) => i >= 0);
    const bNames = new Set(bFaces.map((i) => r.faces[i].name));
    const bEdges = r.edges.map((e, i) => (e.faces.every((n) => bNames.has(n)) ? i : -1)).filter((i) => i >= 0);
    ok(h && h.faces.size === bFaces.length && bFaces.every((i) => h.faces.has(i)) && h.edges.size === bEdges.length && bEdges.length >= 12 && h.bodies.has(Bx.id) && !h.bodies.has(A.id),
      `hiding Extrude2: its ${bFaces.length} faces and ${bEdges.length} edges (a box: 6 and 12) are hidden, Extrude1's are not`);
    ok(r.edges.every((e, i) => !h.edges.has(i) || !e.faces.some((n) => r.faceBody[r.faces.findIndex((f) => f.name === n)] === A.id)), 'no hidden edge touches a face of the shown body');
    ok(rel(xb(part).stats.volume, 172000), 'hiding is display only: both bodies are still built (172000)');
    // the mesh triangles of the hidden faces: what the view leaves out
    const hidTris = [...r.mesh.triFace].filter((f) => h.faces.has(f)).length;
    ok(hidTris > 0 && hidTris < r.mesh.triFace.length, `the view leaves out ${hidTris} of ${r.mesh.triFace.length} triangles`);
    // file: version 3, round trip, tamperings, a body of a deleted feature dropped on read
    BD.setBodyName(part, A.id, 'Base plate');
    const j = P.toJSON(part);
    const back = P.readPart(j);
    ok(JSON.parse(j).version === 3 && back.bodyInfo?.[A.id]?.name === 'Base plate' && back.bodyInfo?.[Bx.id]?.hidden === true && !back.bodyInfo[A.id].hidden, 'saved and read back: the name and the hidden body (version 3)');
    const tamper = (fn, what, re = /bod(y|ies)/) => { const t = JSON.parse(j); fn(t); ok(throws(() => P.readPart(JSON.stringify(t)), re), `a tampered body list is refused (${what})`); };
    tamper((t) => { t.bodyInfo = [1, 2]; }, 'not an object');
    tamper((t) => { t.bodyInfo = { 'not a body': { name: 'x' } }; }, 'a bad body id');
    tamper((t) => { t.bodyInfo[A.id] = 'x'; }, 'an entry that is not an object');
    tamper((t) => { t.bodyInfo[A.id] = { name: 42 }; }, 'a name that is not text');
    tamper((t) => { t.bodyInfo = Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`f${i + 1}`, { hidden: true }])); }, 'too many entries');
    const t2 = JSON.parse(j); t2.bodyInfo['f77'] = { name: 'Gone' }; t2.bodyInfo[A.id].hidden = 'yes';
    const b2 = P.readPart(JSON.stringify(t2));
    ok(!b2.bodyInfo.f77 && b2.bodyInfo[A.id].hidden === undefined && b2.bodyInfo[A.id].name === 'Base plate', 'a body of a feature the file lacks is dropped (it was deleted before the save); hidden must be true, else ignored');
    const t3 = JSON.parse(j); t3.bodyInfo[A.id].name = '\u0001\u0002'; delete t3.bodyInfo[Bx.id];
    ok(!P.readPart(JSON.stringify(t3)).bodyInfo, 'an entry left empty after cleaning is dropped');
    ok(P.readPart(P.toJSON(P.readPart(j))).bodyInfo[A.id].name === 'Base plate', 'saved again: unchanged');
    // showing all again leaves only the name
    BD.setBodiesHidden(part, [Bx.id], false);
    ok(BD.hiddenGeometry(part, r) === null && Object.keys(part.bodyInfo).join() === A.id, 'Show all: nothing hidden, the name stays');
  }

  // ======================================================================================
  section('bodies: see-through, not pickable, triangles, stepping (0.14 MW.175)');
  {
    const I18N = await import(DEV + 'i18n.js');
    I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
    const made = twoBoxes(), A = made.A, Bx = made.Bx;
    const part = P.readPart(P.toJSON(made.part));   // as a file once read (a first read orders a sketch's entities)
    const r = xb(part);
    const plain = P.toJSON(part);
    ok(BD.bodyLook(part, r) === null && !plain.includes('bodyInfo') && P.toJSON(P.readPart(plain)) === plain, 'nothing set: no look, and the file reads and saves as the same text');
    BD.setBodyDisplay(part, A.id, 'opacity', 0.7);
    BD.setBodyDisplay(part, A.id, 'nopick', true);
    BD.setBodyDisplay(part, Bx.id, 'wire', true);
    const j = P.toJSON(part), back = P.readPart(j);
    ok(back.bodyInfo[A.id].opacity === 0.7 && back.bodyInfo[A.id].nopick === true && back.bodyInfo[Bx.id].wire === true && P.toJSON(back) === j, 'opacity, nopick and wire are written and read back');
    let look = BD.bodyLook(part, r);
    const facesOf = (id) => r.faceBody.map((b, i) => (b === id ? i : -1)).filter((i) => i >= 0);
    ok(look.clear.length === 1 && look.clear[0].opacity === 0.7 && facesOf(A.id).every((i) => look.clear[0].faces.has(i)) && look.clear[0].faces.size === facesOf(A.id).length, 'the look: A\'s faces see-through at 0.7');
    ok(look.nopick.size === facesOf(A.id).length && look.noEdges.size >= 12 && look.wire.size === facesOf(Bx.id).length && [...look.wire].every((i) => r.faceBody[i] === Bx.id), 'A\'s faces and edges are not pickable; B\'s faces show triangles');
    ok(rel(xb(part).stats.volume, 172000) && BD.exportMesh(part, r) === r.mesh, 'display only: the volume and the export mesh are the same');
    // hiding and renaming keep the display fields, and the other way round
    BD.setBodiesHidden(part, [A.id], true); BD.setBodiesHidden(part, [A.id], false);
    BD.setBodyName(part, A.id, 'Cover'); BD.setBodyName(part, A.id, '');
    ok(part.bodyInfo[A.id].opacity === 0.7 && part.bodyInfo[A.id].nopick === true, 'hide, show, rename and clear the name leave the display fields');
    // wrong values in a file are dropped
    const bad = JSON.parse(j);
    bad.bodyInfo[A.id] = { opacity: 0.05, nopick: 'yes', wire: 1 }; bad.bodyInfo[Bx.id] = { opacity: 2, wire: true };
    const b2 = P.readPart(JSON.stringify(bad));
    ok(!b2.bodyInfo[A.id] && b2.bodyInfo[Bx.id].opacity === undefined && b2.bodyInfo[Bx.id].wire === true, 'opacity out of range and non-boolean switches are dropped; an entry left empty goes');
    bad.bodyInfo = { [A.id]: { opacity: '0.5' }, [Bx.id]: { opacity: 1 } };
    ok(!P.readPart(JSON.stringify(bad)).bodyInfo, 'opacity as text, or 1, is dropped');
    BD.setBodyDisplay(part, A.id, 'opacity', 0.01);
    ok(part.bodyInfo[A.id].opacity === BD.OPACITY_MIN, 'a set opacity is kept at 0.1 or more');
    BD.resetBodyDisplay(part, [A.id, Bx.id]);
    ok(!part.bodyInfo && P.toJSON(part) === plain, 'Reset display: empty entries go and the file is as before');
    // stepping
    const ids = BD.stepIds(part, r);
    ok(ids.join() === [A.id, Bx.id].join() && BD.stepNext(ids, null, 1) === A.id && BD.stepNext(ids, null, -1) === Bx.id && BD.stepNext(ids, Bx.id, 1) === A.id && BD.stepNext(ids, A.id, -1) === Bx.id, 'Next and Previous go round the bodies');
    ok(BD.stepNext(['a', 'c'], 'b', 1, ['a', 'b', 'c']) === 'c' && BD.stepNext(['a', 'c'], 'b', -1, ['a', 'b', 'c']) === 'a', 'from a body just hidden: its neighbours');
    look = BD.bodyLook(part, r, Bx.id);
    ok(look.clear.length === 1 && look.clear[0].opacity === BD.STEP_FADE && look.clear[0].faces.size === facesOf(A.id).length && look.nopick.size === facesOf(A.id).length && !part.bodyInfo, 'stepping: the others faded and not pickable, nothing written to the part');
    BD.setBodiesHidden(part, [Bx.id], true);
    ok(BD.stepIds(part, r).join() === A.id && BD.stepIds(part, r, true).length === 2 && BD.hiddenGeometry(part, r, Bx.id) === null && BD.hiddenGeometry(part, r).bodies.has(Bx.id), 'hidden bodies are skipped unless asked; one in focus is drawn');
    BD.setBodiesHidden(part, [Bx.id], false);
    // 0.15 MW.720: Invert hidden
    const hid = () => [A.id, Bx.id].filter((id) => BD.isBodyHidden(part, id)).join();
    const swap = () => { const p = BD.invertHiddenPlan(part, r); if (!p.nothing) BD.invertBodiesHidden(part, p); return p; };
    BD.setBodiesHidden(part, [Bx.id], true);
    swap();
    ok(hid() === A.id, 'invert: the hidden body is shown and the other hidden');
    swap();
    ok(hid() === Bx.id, 'invert twice: the same view again');
    BD.setBodiesHidden(part, [Bx.id], false);
    swap();
    ok(hid() === [A.id, Bx.id].join(), 'nothing hidden: every body is hidden');
    swap();
    ok(!part.bodyInfo && P.toJSON(part) === plain, 'and back: the file is as before');
    const noTable = BD.invertHiddenPlan(part, { bodies: r.bodies });
    ok(noTable.nothing && noTable.left === 2 && !noTable.hide.length && !noTable.show.length, 'no face-to-body table: nothing can be hidden, two stay shown');
    const lone = BD.invertHiddenPlan(part, { bodies: [{ id: A.id }], faceBody: [A.id] });
    ok(lone.nothing && !lone.hide.length, 'one body, shown: nothing to swap');
    // the whole part, under its fixed key (a part with no list of bodies)
    const one = P.newPart('One'), sk = sketchOn(one, front, (s) => S.addRect(s, [0, 0], [10, 10]));
    P.addFeature(one, 'extrude', { sketch: sk.id, depth: 5 });
    const r1 = xb(one);
    ok(!BD.bodiesListed(r1) && BD.displayIds(r1).join() === BD.WHOLE_PART, 'one body: the switches are the whole part\'s');
    BD.setBodyDisplay(one, BD.WHOLE_PART, 'opacity', 0.5); BD.setBodyDisplay(one, BD.WHOLE_PART, 'nopick', true);
    const o2 = P.readPart(P.toJSON(one));
    look = BD.bodyLook(o2, r1);
    ok(o2.bodyInfo[BD.WHOLE_PART].opacity === 0.5 && look.clear[0].faces === null && look.nopick === 'all', 'the fixed key is kept in the file and shows the whole part');
    ok(BD.displayIds({ bodies: [{ id: 'f2', colour: '#ff0000' }] }).length === 0, 'a listed imported solid with no face-to-body table offers none');
  }

  // ======================================================================================
  section('bodies: Split (0.13 MW.16, exact kernel only)');
  {
    const I18N = await import(DEV + 'i18n.js');
    I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
    // box [0,100]×[0,60]×[0,20] = 120000; the right plane (normal +x) moved 50 along its normal is the mid plane x = 50
    const box = () => {
      const part = P.newPart('Split');
      const sk = sketchOn(part, front, (s) => S.addRect(s, [0, 0], [100, 60]));
      const A = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
      return { part, sk, A };
    };
    const midPlane = (part) => P.addFeature(part, 'plane', { mode: 'offset', planes: [right], d: 50 });
    const { part, sk, A } = box();
    const mid = midPlane(part);
    const sp = P.addFeature(part, 'split', { body: A.id, tool: { kind: 'ref', feature: mid.id }, keep: 'both' });
    let r = xb(part);
    const p1 = `${A.id}@${sp.id}#1`, p2 = `${A.id}@${sp.id}#2`;
    ok(allOk(r) && r.bodies.length === 2 && body(r, p1) && body(r, p2), `Split with the mid plane: two bodies ${p1} and ${p2} (${why(r) || 'all built'})`);
    const v1 = body(r, p1).volume, v2 = body(r, p2).volume;
    ok(rel(v1, 60000, 1e-9) && rel(v2, 60000, 1e-9) && rel(v1 + v2, 120000, 1e-12) && rel(r.stats.volume, 120000, 1e-12), `volumes 60000 and 60000, sum 120000 (${v1.toFixed(6)} + ${v2.toFixed(6)})`);
    ok(body(r, p1).bbox.min[0] >= 50 - 1e-9 && body(r, p2).bbox.max[0] <= 50 + 1e-9, 'piece 1 is on the side the plane normal points to (x ≥ 50), piece 2 on the other (x ≤ 50)');
    ok(r.faceBody.length === r.faces.length && r.faces.every((f, i) => !/^f\d+\.cut:1$/.test(f.name) || r.faceBody[i] === p1) && r.faces.some((f) => f.name === `${sp.id}.cut:1`) && r.faces.some((f) => f.name === `${sp.id}.cut:2`), 'each piece has its cut face named after the split (…cut:1, …cut:2) and every face knows its body');
    ok(BD.bodyLabel(part, p1) === 'Extrude1, positive side of Split1' && BD.bodyLabel(part, p2) === 'Extrude1, negative side of Split1', `piece names in words: "${BD.bodyLabel(part, p1)}", "${BD.bodyLabel(part, p2)}"`);
    ok(P.fileVersion(part) === 8 && JSON.parse(P.toJSON(part)).version === 8, 'a part with a Split saves as file version 8 (the released reader is 7)');
    const back = P.readPart(P.toJSON(part));
    ok(JSON.stringify(back.features.find((f) => f.type === 'split')) === JSON.stringify(part.features.find((f) => f.type === 'split')) && allOk(xb(back)) && xb(back).bodies.length === 2, 'saved and read back unchanged: still two bodies');
    ok(P.dependsOn(sp).includes(mid.id) && P.dependsOn(sp).includes(A.id), 'the split depends on its plane and its body');
    {   // 0.15 MW.640: pieces and connectors: new keys, defaults, the file version rule
      const d = BD.SPLIT_JOIN_DEFAULTS;
      ok(d.peg.d === 5 && d.peg.l === 6 && d.dowel.d === 5 && d.dowel.l === 20 && d.clearance === 0.2 && d.perFace === 2 && d.wall === 2 && BD.BODY_DEFAULTS.split().pieces === undefined, 'connector defaults are print-split.js\'s (peg 5 x 6, dowel 5 x 20, clearance 0.2, 2 per face, wall 2); a new Split has no pieces key (Pieces 1)');
      ok(!BD.usesSplitPieces(part) && P.fileVersion(part) === 8, 'a single split (Pieces 1) still saves as version 8: an older reader opens it unchanged');
      Object.assign(sp, { pieces: 3, connector: 'peg', connD: 5, connL: 6, clearance: 0.2, perFace: 2, wall: 2 });
      ok(BD.usesSplitPieces(part) && P.fileVersion(part) >= 56 && P.VERSION >= 56 && JSON.parse(P.toJSON(part)).version >= 56, 'Pieces 3 + Peg: the file says version 56 or later, so an older build refuses it');
      const rb = P.readPart(P.toJSON(part)), sf = rb.features.find((f) => f.type === 'split');
      ok(sf.pieces === 3 && sf.connector === 'peg' && sf.connD === 5 && sf.perFace === 2, 'saved and read back: pieces and connector kept');
      let bad = null; for (const [k, v] of [['pieces', 11], ['pieces', 1.5], ['connector', 'glue'], ['perFace', 5]]) { const j = JSON.parse(P.toJSON(part)); j.features.find((f) => f.type === 'split')[k] = v; try { P.readPart(JSON.stringify(j)); bad = `${k}=${v} was accepted`; } catch { /* refused */ } }
      ok(!bad, 'a damaged pieces count, connector or per-face count is refused when the file opens' + (bad ? ': ' + bad : ''));
      for (const k of ['pieces', 'connector', 'connD', 'connL', 'clearance', 'perFace', 'wall']) delete sp[k];
    }
    {   // 0.15 MW.703: the cut moved off its plane by an offset
      const HM = await import(DEV + 'handle-math.js');
      ok(BD.BODY_DEFAULTS.split().offset === 0 && sp.offset === 0 && !BD.usesSplitOffset(part) && P.fileVersion(part) === 8, 'a new Split has offset 0 and still saves as version 8');
      sp.offset = 20; r = xb(part);
      ok(allOk(r) && rel(body(r, p1).volume, 36000) && rel(body(r, p2).volume, 84000), `offset 20: the cut is at x = 70, pieces 36000 and 84000 (${body(r, p1)?.volume}, ${body(r, p2)?.volume})`);
      ok(BD.usesSplitOffset(part) && P.fileVersion(part) === 78 && P.readPart(P.toJSON(part)).features.find((f) => f.type === 'split').offset === 20, 'offset 20: the file says version 78 and reads back with it');
      const h = HM.splitHandle(sp, r.results.get(sp.id).split, r.bodies);
      ok(h && nearV(h.base, [50, 30, 10], 1e-9) && nearV(h.dir, [1, 0, 0]) && nearV(HM.handleTip(h), [70, 30, 10], 1e-9) && h.value === 20 && h.step === 1, `the arrow stands on the cut at the middle of the body (${h && HM.handleTip(h)})`);
      ok(HM.dragOffset(h, 0, 0, 20.3) === 20 && HM.dragOffset(h, 20, 0, -55) === -35 && HM.dragOffset(h, 0, 0, 0.2) === 0, 'a drag is signed and rounded to 1 mm');
      sp.offset = 70; r = xb(part);
      const rw = r.results.get(sp.id);
      ok(rw.status === 'ok' && /Extrude1/.test(rw.warning || '') && r.bodies.length === 1 && rel(r.stats.volume, 120000), `offset 70 is outside the body: warned by name, kept whole (${rw.warning})`);
      sp.keep = 'negative'; sp.offset = -70; r = xb(part);
      ok(r.bodies.length === 1 && rel(r.stats.volume, 120000), 'outside with one side kept only: still whole');
      sp.keep = 'both'; sp.offset = 0;
      const j = JSON.parse(P.toJSON(part)); delete j.features.find((f) => f.type === 'split').offset;
      ok(P.readPart(JSON.stringify(j)).features.find((f) => f.type === 'split').offset === 0, 'a file without an offset opens with 0');
      j.features.find((f) => f.type === 'split').offset = 'far';
      ok(throws(() => P.readPart(JSON.stringify(j)), /./), 'an offset that is not a number is refused');
    }
    // keep one side
    sp.keep = 'positive'; r = xb(part);
    ok(allOk(r) && r.bodies.length === 1 && body(r, p1) && rel(r.stats.volume, 60000), 'keep positive side: one body, 60000, same id as before');
    sp.keep = 'negative'; r = xb(part);
    ok(allOk(r) && r.bodies.length === 1 && body(r, p2) && rel(r.stats.volume, 60000), 'keep negative side: one body, 60000');
    sp.keep = 'both'; sp.body = null; r = xb(part);
    ok(allOk(r) && r.bodies.length === 2, 'body = every body the plane crosses: the same two pieces');
    sp.suppressed = true; r = xb(part);
    ok(r.results.get(sp.id).status === 'suppressed' && r.bodies.length === 1 && rel(r.stats.volume, 120000), 'suppressed: one body again, 120000');
    delete sp.suppressed; sp.body = A.id;
    // a plane at an angle (fixed tool): x + z = 50 → the side x + z > 50 is ∫₀²⁰ (50 + z) dz · 60 = 1200 · 60 = 72000, the rest 48000
    const ang = { kind: 'fixed', o: [40, 30, 10], n: [1, 0, 1] };
    sp.tool = ang; sp.keep = 'positive'; r = xb(part);
    ok(allOk(r) && r.bodies.length === 1 && rel(body(r, p1).volume, 72000, 1e-9), `angled plane, keep positive side: 72000 (${body(r, p1)?.volume.toFixed(6)})`);
    sp.keep = 'both'; r = xb(part);
    ok(allOk(r) && rel(body(r, p1).volume, 72000, 1e-9) && rel(body(r, p2).volume, 48000, 1e-9) && rel(r.stats.volume, 120000, 1e-12), `angled plane, both: 72000 + 48000 = 120000 (${body(r, p2)?.volume.toFixed(6)})`);
    // a flat face of another feature: Extrude2 (a second body, z 0 → 10) has its end face at z = 10, normal +z
    {
      const f2 = box();
      const s2 = sketchOn(f2.part, front, (q) => S.addRect(q, [200, 0], [220, 10]));
      const Bx = P.addFeature(f2.part, 'extrude', { sketch: s2.id, depth: 10, op: 'new' });
      const sf2 = P.addFeature(f2.part, 'split', { body: f2.A.id, tool: { kind: 'face', feature: Bx.id, face: 'end' }, keep: 'both' });
      const rf = xb(f2.part);
      const q1 = `${f2.A.id}@${sf2.id}#1`, q2 = `${f2.A.id}@${sf2.id}#2`;
      ok(allOk(rf) && body(rf, q1) && body(rf, q2) && rel(body(rf, q1).volume, 60000, 1e-9) && rel(body(rf, q2).volume, 60000, 1e-9) && rel(body(rf, Bx.id).volume, 2000), `split by the end face of another feature (z = 10): 60000 + 60000, the other body untouched 2000 (${why(rf) || 'built'})`);
      ok(P.dependsOn(sf2).includes(Bx.id), 'a flat face as the tool: the split depends on its feature');
    }
    // a hollowed body keeps its cavity on both sides: a tray (shelled, top open) 120000 − 96·56·18 = 23232, the halves 11616
    const t = box();
    const tr = xb(t.part);
    const top = tr.faces.find((q) => q.name === t.A.id + '.end');
    P.addFeature(t.part, 'shell', { faces: [{ name: top.name, at: top.at }], t: 2, outward: false });
    const tm = midPlane(t.part);
    const ts = P.addFeature(t.part, 'split', { body: t.A.id, tool: { kind: 'ref', feature: tm.id }, keep: 'both' });
    const tray = xb(t.part);
    const tv = 120000 - 96 * 56 * 18;
    ok(allOk(tray) && tray.bodies.length === 2 && rel(tray.bodies[0].volume, tv / 2, 1e-9) && rel(tray.bodies[1].volume, tv / 2, 1e-9) && rel(tray.bodies[0].volume + tray.bodies[1].volume, tv, 1e-12), `a shelled box split in two: halves ${tray.bodies.map((b) => b.volume.toFixed(4)).join(' + ')} = ${tv} (cavity kept, open at the cut)`);
    // ids survive an upstream size change; a fillet on one piece stays on that piece
    sp.tool = { kind: 'ref', feature: mid.id }; sp.keep = 'both'; sp.body = A.id;
    r = xb(part);
    const e1 = r.edges.find((x) => x.type === 'line' && x.faces.length === 2 && x.faces.every((n) => n.endsWith(`@${sp.id}#1`)) && Math.abs(x.a[1] - x.b[1]) < 1e-9 && Math.abs(x.a[2] - 20) < 1e-9 && Math.abs(x.b[2] - 20) < 1e-9 && Math.abs(x.len - 50) < 1e-9);
    const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e1)], r: 2 });
    r = xb(part);
    const lost = (1 - PI / 4) * 4 * 50;
    ok(allOk(r) && rel(body(r, p1).volume, 60000 - lost, 1e-9) && rel(body(r, p2).volume, 60000, 1e-9), `a fillet r 2 on an edge of piece 1 only: 60000 − (1 − π/4)·4·50 = ${(60000 - lost).toFixed(6)}; piece 2 stays 60000 (${body(r, p1)?.volume.toFixed(6)}, ${body(r, p2)?.volume.toFixed(6)})`);
    sk.sketch.entities.filter((q) => q.type === 'point' && Math.abs(q.x - 100) < 1e-9).forEach((q) => { q.x = 140; });   // the box 100 → 140 long; the plane stays at x = 50
    r = xb(part);
    const lost2 = (1 - PI / 4) * 4 * 90;   // the filleted edge runs from the plane to the far end: 50 long, 90 after the change
    ok(allOk(r) && r.bodies.map((b) => b.id).sort().join() === [p1, p2].sort().join() && r.results.get(fil.id).status === 'ok', `box lengthened to 140: the same two body ids, the fillet still built (${why(r) || 'all built'})`);
    ok(rel(body(r, p2).volume, 50 * 60 * 20, 1e-9) && rel(body(r, p1).volume, 90 * 60 * 20 - lost2, 1e-9), `piece 2 = 50·60·20 = 60000, piece 1 = 90·60·20 − (1 − π/4)·4·90 = ${(108000 - lost2).toFixed(6)} (${body(r, p1)?.volume.toFixed(6)})`);
    // export one piece alone (the body list's Export menu): STL from its triangles, STEP from the exact kernel's solids of that body
    {
      const X = await import(DEV + 'export.js');
      const e = box();
      const em = midPlane(e.part);
      const es = P.addFeature(e.part, 'split', { body: e.A.id, tool: { kind: 'ref', feature: em.id }, keep: 'both' });
      const q1 = `${e.A.id}@${es.id}#1`, q2 = `${e.A.id}@${es.id}#2`;
      const re = xb(e.part);
      // signed volume of a binary STL (Z up, mm): Σ v0 · (v1 × v2) / 6 over the triangles
      const stlVolume = (bytes) => {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const n = dv.getUint32(80, true); let vol = 0;
        for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => dv.getFloat32(o + k * 12 + c * 4, true))); vol += V.dot(v[0], V.cross(v[1], v[2])) / 6; }
        return { n, vol };
      };
      const m1 = BD.bodyMesh(re, q1), m2 = BD.bodyMesh(re, q2);
      const s1 = stlVolume(X.stlBinary(m1)), s2 = stlVolume(X.stlBinary(m2)), all = stlVolume(X.stlBinary(re.mesh));
      ok(m1 && m2 && s1.n + s2.n === all.n && rel(s1.vol, 60000, 1e-5) && rel(s2.vol, 60000, 1e-5) && rel(all.vol, 120000, 1e-5), `STL of one piece alone read back: ${s1.vol.toFixed(4)} (${s1.n} triangles), the other ${s2.vol.toFixed(4)}, the whole part ${all.vol.toFixed(4)} (${all.n})`);
      ok(BD.bodyMesh(re, 'f9@f9#9') === null, 'a body that is not there has no mesh');
      const step1 = B.exportStep(e.part, oc, { schema: 'AP242', body: q1 }).text;
      const stepAll = B.exportStep(e.part, oc, { schema: 'AP242' }).text;
      const i1 = B.stepInfo(oc, step1), iAll = B.stepInfo(oc, stepAll);
      ok(i1.solids === 1 && rel(i1.volume, 60000, 1e-9) && iAll.solids === 2 && rel(iAll.volume, 120000, 1e-9), `exact STEP of one piece alone, read back: ${i1.solids} solid, volume ${i1.volume.toFixed(6)}; the whole part ${iAll.solids} solids, ${iAll.volume.toFixed(6)}`);
      ok(throws(() => B.exportStep(e.part, oc, { schema: 'AP242', body: 'f2@f99#1' }), /./), 'exact STEP of a body that is not there is refused');
    }
    // not crossed: refused in words
    const far = { kind: 'fixed', o: [500, 0, 0], n: [1, 0, 0] };
    const sf = P.addFeature(part, 'split', { body: p1, tool: far, keep: 'both' });
    r = xb(part);
    ok(r.results.get(sf.id).status === 'error' && /does not cut/.test(r.results.get(sf.id).message), `a plane that misses the body: "${r.results.get(sf.id).message}"`);
    P.deleteFeatures(part, [sf.id]);
    // ---- a sketch as the cutter (box [0,100]×[0,60]×[0,20]; the sketch is on the front plane, carried along its normal z)
    {
      const cut = (draw, keep = 'both') => {
        const c = box();
        const cs = sketchOn(c.part, front, draw);
        const csp = P.addFeature(c.part, 'split', { body: c.A.id, tool: { kind: 'sketch', sketch: cs.id }, keep });
        const rc = xb(c.part);
        return { ...c, cs, csp, rc, vols: rc.bodies.map((b) => b.volume), ids: rc.bodies.map((b) => b.id) };
      };
      // one straight line = the plane through it: x = 50, normal cross(d, z) = +x, so piece 1 is x ≥ 50
      let c = cut((q) => S.addLine(q, [50, -10], [50, 70]));
      ok(allOk(c.rc) && c.rc.bodies.length === 2 && rel(body(c.rc, `${c.A.id}@${c.csp.id}#1`).volume, 60000, 1e-9) && body(c.rc, `${c.A.id}@${c.csp.id}#1`).bbox.min[0] >= 50 - 1e-9, `one straight line as the cutter = the plane through it: 60000 + 60000, piece 1 at x ≥ 50 (${why(c.rc) || 'built'})`);
      ok(P.dependsOn(c.csp).includes(c.cs.id), 'a sketch as the tool: the split depends on the sketch');
      // two parallel lines: three pieces, numbered by position in the sketch (x, then y): 30·60·20 = 36000, 40·60·20 = 48000, 36000
      c = cut((q) => { S.addLine(q, [30, -10], [30, 70]); S.addLine(q, [70, -10], [70, 70]); });
      const r3 = c.rc;
      ok(allOk(r3) && r3.bodies.length === 3 && [1, 2, 3].every((i) => body(r3, `${c.A.id}@${c.csp.id}#${i}`)) && rel(body(r3, `${c.A.id}@${c.csp.id}#1`).volume, 36000, 1e-9) && rel(body(r3, `${c.A.id}@${c.csp.id}#2`).volume, 48000, 1e-9) && rel(body(r3, `${c.A.id}@${c.csp.id}#3`).volume, 36000, 1e-9) && rel(r3.stats.volume, 120000, 1e-9), `two parallel lines: three pieces #1 36000 (x 0-30), #2 48000, #3 36000, sum ${r3.stats.volume.toFixed(6)} (${why(r3) || 'built'})`);
      ok(BD.bodyLabel(c.part, `${c.A.id}@${c.csp.id}#2`) === 'Extrude1, piece 2 of Split1' && r3.faces.some((q) => q.name.startsWith(`${c.csp.id}.cut:2-`)) && r3.faceBody.length === r3.faces.length, 'pieces of a sketch cut are named "piece n of Split1", their cut faces after the split and the piece (…cut:2-1)');
      // a polyline with a corner: (50,-10) → (50,20) → (70,20) → (70,70): two pieces whose volumes are the areas left and right × 20
      c = cut((q) => { S.addLine(q, [50, -10], [50, 20]); S.addLine(q, [50, 20], [70, 20]); S.addLine(q, [70, 20], [70, 70]); });
      // left piece: x<50 for y<20 (50·20), x<70 for 20<y<60 (70·40) → 1000 + 2800 = 3800 → ·20 = 76000; right = 44000
      ok(allOk(c.rc) && c.rc.bodies.length === 2 && rel(body(c.rc, `${c.A.id}@${c.csp.id}#1`).volume, 76000, 1e-9) && rel(body(c.rc, `${c.A.id}@${c.csp.id}#2`).volume, 44000, 1e-9), `a polyline of three segments: 76000 + 44000 (${c.vols.map((v) => v.toFixed(4)).join(' + ')}) ${why(c.rc)}`);
      // an arc: the circle x² … centred (50, -40) radius 60 crosses y from 20 up: use a three-quarter-free arc across the box
      c = cut((q) => S.addArc(q, [50, -40], [110, -40], [-10, -40]));
      // the disc of radius 60 about (50,-40) reaches y = 20: the part of it above y = 0 is the cap r²·acos(d/r) − d·√(r² − d²), d = 40, times 20
      const cap = (3600 * Math.acos(40 / 60) - 40 * Math.sqrt(3600 - 1600)) * 20;
      ok(allOk(c.rc) && c.rc.bodies.length === 2 && rel(Math.min(...c.vols), cap, 1e-6) && rel(c.vols[0] + c.vols[1], 120000, 1e-9), `an arc across a corner of the part: the cap ${cap.toFixed(6)} and the rest (${c.vols.map((v) => v.toFixed(6)).join(' + ')}) ${why(c.rc)}`);
      // a circle inside the body: a core of π·10²·20 and the rest
      c = cut((q) => S.addCircle(q, [50, 30], 10));
      const core = Math.PI * 100 * 20;
      ok(allOk(c.rc) && c.rc.bodies.length === 2 && rel(Math.min(...c.vols), core, 1e-9) && rel(c.vols[0] + c.vols[1], 120000, 1e-9), `a circle inside the part: the core π·10²·20 = ${core.toFixed(6)} and the rest (${c.vols.map((v) => v.toFixed(6)).join(' + ')}) ${why(c.rc)}`);
      // an S-curve (a spline through points symmetric about the box centre (50, 30)): two pieces, equal by the half turn, sum = original
      c = cut((q) => S.addSpline(q, [[50, -10], [30, 15], [70, 45], [50, 70]]));
      ok(allOk(c.rc) && c.rc.bodies.length === 2 && rel(c.vols[0] + c.vols[1], 120000, 1e-4) && rel(c.vols[0], 60000, 1e-4), `an S-curve (spline) across the whole part: ${c.vols.map((v) => v.toFixed(4)).join(' + ')} = ${(c.vols[0] + c.vols[1]).toFixed(6)} (within 0.01 %; ${why(c.rc) || 'built'})`);
      // ids over an upstream change: the box 100 → 140 long, the two pieces keep their ids
      const idsBefore = c.ids.slice().sort().join();
      c.sk.sketch.entities.filter((q) => q.type === 'point' && Math.abs(q.x - 100) < 1e-9).forEach((q) => { q.x = 140; });
      const rl = xb(c.part);
      ok(allOk(rl) && rl.bodies.map((b) => b.id).sort().join() === idsBefore, `the box lengthened: the same piece ids (${rl.bodies.map((b) => b.id).join(', ')}) ${why(rl)}`);
      // refused in words, not half cut: a line that stops inside the part (two segments so it is not the plane case)
      c = cut((q) => { S.addLine(q, [50, -10], [50, 20]); S.addLine(q, [50, 20], [50, 40]); });
      ok(c.rc.results.get(c.csp.id).status === 'error' && /does not cut .* in two/.test(c.rc.results.get(c.csp.id).message) && c.rc.bodies.length === 1 && rel(c.rc.stats.volume, 120000), `a curve that stops inside the part is refused: "${c.rc.results.get(c.csp.id).message}"`);
      c = cut((q) => { S.addLine(q, [30, -10], [30, 70]); S.addLine(q, [70, -10], [70, 70]); }, 'positive');
      ok(c.rc.results.get(c.csp.id).status === 'error' && /Both pieces/.test(c.rc.results.get(c.csp.id).message), `Keep one side with a curve is refused: "${c.rc.results.get(c.csp.id).message}"`);
      const em = P.readPart(P.toJSON(c.part));
      ok(JSON.stringify(em.features.at(-1).tool) === JSON.stringify({ kind: 'sketch', sketch: c.cs.id }), 'a sketch tool saves and reads back');
    }
    // the file reader: bad data is refused, never dropped
    const j = P.toJSON(part);
    const tamper = (fn, what) => { const q = JSON.parse(j); fn(q); ok(throws(() => P.readPart(JSON.stringify(q)), /bad|unknown|missing|plane|bod/), `a tampered Split is refused (${what})`); };
    const sf1 = (q) => q.features.find((f) => f.type === 'split');
    tamper((q) => { sf1(q).keep = 'middle'; }, 'keep');
    tamper((q) => { sf1(q).body = 'f99'; }, 'a body of a feature the file lacks');
    tamper((q) => { sf1(q).body = 'x1'; }, 'a malformed body id');
    tamper((q) => { sf1(q).tool = { kind: 'sketch', sketch: A.id }; }, 'a sketch tool that is an extrude');
    tamper((q) => { sf1(q).tool = { kind: 'sketch', sketch: 'f99' }; }, 'a sketch tool of a feature the file lacks');
    tamper((q) => { sf1(q).tool = { kind: 'ref', feature: A.id }; }, 'a reference that is not a plane');
    tamper((q) => { sf1(q).tool = null; }, 'no tool');
    tamper((q) => { sf1(q).tool = { kind: 'fixed', o: [0, 0, 0], n: [0, 0, 0] }; }, 'a plane with no normal');
    // the default kernel: the feature is skipped saying Exact Solids, the rest builds
    if (M) {
      const km = K.regenerate(part, M);
      const rs = km.results.get(sp.id);
      ok(rs.status === 'skipped' && /Split needs Exact Solids/.test(rs.message), `the mesh kernel skips the Split ("${rs.message}")`);
      ok(rel(km.stats.volume, 140 * 60 * 20, 1e-6), `and still builds the part (volume ${km.stats.volume})`);
    } else skip('manifold missing: mesh-kernel check of Split');
  }

  // ======================================================================================
  section('boundary fill: the mesh kernel (0.15)');
  if (M) {
  const tube = (part, { r = 10, bore = 8, len = 40 } = {}) => P.addFeature(part, 'extrude', { sketch: sketchOn(part, front, (sk) => { S.addCircle(sk, [0, 0], r); S.addCircle(sk, [0, 0], bore); }).id, depth: len });
    const planeAt = (part, d) => ({ kind: 'ref', feature: P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d }).id });
    /** A tube 40 long closed by two 2 mm plates. */
    const closedTube = (op) => {
      const part = P.newPart('Fill'), t = tube(part);
      const a = P.addFeature(part, 'extrude', { sketch: sketchOn(part, front, (sk) => S.addCircle(sk, [0, 0], 10)).id, depth: 2, reverse: true, op });
      const b = P.addFeature(part, 'extrude', { sketch: sketchOn(part, planeAt(part, 40), (sk) => S.addCircle(sk, [0, 0], 10)).id, depth: 2, op });
      return { part, t, a, b };
    };
    const cells = (r, id) => r.results.get(id)?.info?.boundary?.cells ?? [];
    {
      const { part } = closedTube('add');
      const fill = P.addFeature(part, 'boundaryfill', {});
      let r = K.regenerate(part, M);
      const c = cells(r, fill.id), v0 = r.stats.volume;
      // the bore is a 64-gon (or finer), so its volume is a little under pi·8²·40 = 8042
      ok(allOk(r) && c.length === 1 && c[0].volume < PI * 64 * 40 && c[0].volume > 0.995 * PI * 64 * 40, `closed tube: one cell ${c[0]?.volume} (${why(r)})`);
      fill.keep = [{ n: 1, at: c[0].at }];
      r = K.regenerate(part, M);
      ok(allOk(r) && rel(r.stats.volume, v0 + c[0].volume, 1e-6), `kept: the bore is filled (${r.stats.volume} = ${v0} + ${c[0].volume})`);
      const sk = part.features[0].sketch;
      sk.entities.filter((e) => e.type === 'circle')[1].r = 6;
      for (const x of sk.constraints || []) if (x.value === 16) x.value = 12;
      r = K.regenerate(part, M);
      ok(allOk(r) && cells(r, fill.id)[0]?.n === 1 && rel(cells(r, fill.id)[0].volume, c[0].volume * 36 / 64, 1e-6), `bore 8 to 6: the kept cell follows (${cells(r, fill.id)[0]?.volume}; ${why(r)})`);
      const back = P.readPart(JSON.parse(JSON.stringify(P.toJSON(part))));
      ok(back.features.at(-1).keep[0].n === 1 && P.fileVersion(part) === 103, 'the file keeps the kept cell and says it is newer');
      fill.keep = [{ n: 3, at: [500, 0, 0] }];
      r = K.regenerate(part, M);
      ok(r.results.get(fill.id).status === 'ok' && /3/.test(r.results.get(fill.id).warning || ''), `a lost cell is named: ${r.results.get(fill.id).warning}`);
    }
    {
      const part = P.newPart('Planes'); tube(part);
      const fill = P.addFeature(part, 'boundaryfill', { planes: [planeAt(part, 10), planeAt(part, 25)] });
      const r = K.regenerate(part, M), c = cells(r, fill.id);
      ok(r.results.get(fill.id).status === 'error' || c.length === 1, 'planes added after the step are not yet built');
      part.features.push(...part.features.splice(part.features.indexOf(fill), 1));
      const r2 = K.regenerate(part, M), c2 = cells(r2, fill.id);
      ok(c2.length === 1 && c2[0].volume < PI * 64 * 15 && c2[0].volume > 0.995 * PI * 64 * 15, `open tube and two planes: one cell ${c2[0]?.volume} (${why(r2)})`);
    }
    {
      // planes lying on the flat ends of the body: the bore is closed by them, with no film left over the end faces
      for (const [name, planes] of [['reference planes on both ends', (part) => [planeAt(part, 40), planeAt(part, 0)]], ['the two end faces', (part, t) => ['end', 'start'].map((face) => ({ kind: 'face', feature: t.id, face }))]]) {
        const part = P.newPart('Ends'), t = tube(part);
        const list = planes(part, t);
        const fill = P.addFeature(part, 'boundaryfill', { planes: list });
        const r = K.regenerate(part, M), c = cells(r, fill.id);
        ok(c.length === 1 && c[0].volume < PI * 64 * 40 && c[0].volume > 0.995 * PI * 64 * 40, `${name}: one cell ${c[0]?.volume} (${why(r)})`);
        fill.keep = [{ n: 1, at: c[0]?.at ?? [0, 0, 20] }];
        const k = K.regenerate(part, M);
        ok(allOk(k) && rel(k.stats.volume, r.stats.volume + c[0]?.volume, 1e-6), `${name}, kept: a solid rod (${k.stats.volume}; ${why(k)})`);
      }
    }
    {
      const part = P.newPart('Open'); tube(part);
      const fill = P.addFeature(part, 'boundaryfill', {});
      const r = K.regenerate(part, M);
      ok(r.results.get(fill.id).status === 'error' && /Nothing is enclosed/.test(r.results.get(fill.id).message), `open tube: ${r.results.get(fill.id).message}`);
    }
    {
      // something floating in a closed space: a hollow cell
      const part = P.newPart('Float');
      P.addFeature(part, 'extrude', { sketch: sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [40, 40])).id, depth: 2, reverse: true });
      P.addFeature(part, 'extrude', { sketch: sketchOn(part, front, (sk) => { S.addRect(sk, [0, 0], [40, 40]); S.addRect(sk, [2, 2], [38, 38]); }).id, depth: 36 });
      P.addFeature(part, 'extrude', { sketch: sketchOn(part, planeAt(part, 36), (sk) => S.addRect(sk, [0, 0], [40, 40])).id, depth: 2 });
      P.addFeature(part, 'extrude', { sketch: sketchOn(part, planeAt(part, 10), (sk) => S.addRect(sk, [10, 10], [20, 20])).id, depth: 10 });
      const fill = P.addFeature(part, 'boundaryfill', {});
      const r = K.regenerate(part, M), c = cells(r, fill.id);
      ok(c.length === 1 && rel(c[0].volume, 36 * 36 * 36 - 1000, 1e-6), `a block floating inside: one cell ${c[0]?.volume} = 45656 (${why(r)})`);
    }
  } else skip('manifold missing: Boundary fill');

  section('boundary fill: surfaces as boundaries, mesh kernel (0.15)');
  if (M) {
    const N = await import(DEV + 'nurbs/index.js');
    const { box, wall, set } = fillSurfaceKit(N);
    P.registerStudyReader('nurbs', (raw) => JSON.parse(N.doc.toJSON(N.doc.fromJSON(JSON.stringify(raw)))));   // as surfaces-pc.js does in the app
    const cells = (r, id) => r.results.get(id)?.info?.boundary?.cells ?? [];
    {
      const part = P.newPart('Six');
      const refs = set(part, box());
      const fill = P.addFeature(part, 'boundaryfill', { surfaces: refs });
      let r = K.regenerate(part, M), c = cells(r, fill.id);
      ok(c.length === 1 && rel(c[0].volume, 64000, 1e-7), `six surfaces: one cell ${c[0]?.volume} = 64000 (${why(r)})`);
      fill.keep = [{ n: 1, at: c[0]?.at ?? [20, 20, 20] }];
      r = K.regenerate(part, M);
      ok(allOk(r) && rel(r.stats.volume, 64000, 1e-7), `kept: the box is a body ${r.stats.volume} (${why(r)})`);
      const top = part.studies.nurbs.items[3];
      for (const row of top.surface.cvs) for (const q of row) q[1] = 30;
      r = K.regenerate(part, M);
      ok(allOk(r) && rel(r.stats.volume, 48000, 1e-7), `a surface moved: the body follows ${r.stats.volume} = 48000 (${why(r)})`);
      const back = P.readPart(JSON.parse(P.toJSON(part)));
      ok(back.features.at(-1).surfaces.length === 6 && back.studies.nurbs.items[0].key === 'k0' && P.fileVersion(part) === 113, 'the file keeps the surfaces and their marks, and says it is newer');
      part.studies.nurbs.items.splice(3, 1);
      r = K.regenerate(part, M);
      ok(r.results.get(fill.id).status === 'error' && /gone/.test(r.results.get(fill.id).message), `a surface deleted: ${r.results.get(fill.id).message}`);
    }
    {
      const part = P.newPart('Gap');
      const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, box(40, 39)) });
      const r = K.regenerate(part, M);
      ok(r.results.get(fill.id).status === 'error' && /Nothing is enclosed/.test(r.results.get(fill.id).message), `a gap of 1 mm: ${r.results.get(fill.id).message}`);
    }
    {
      const part = P.newPart('Round');
      const flats = box(30).filter((_, k) => k >= 4);   // the two flat surfaces across the axis (z = 0 and z = 40)
      for (const s of flats) for (const row of (s.surface || s).cvs) for (const q of row) { q[0] -= 20; q[1] -= 20; }
      const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, [wall(10, -5, 45), ...flats]) });
      const r = K.regenerate(part, M), c = cells(r, fill.id);
      ok(c.length === 1 && rel(c[0].volume, PI * 100 * 40, 0.005), `a cylinder crossed by two surfaces: ${c[0]?.volume} = ${PI * 4000} (${why(r)})`);
    }
    {
      // surfaces together with a body: a flat surface closes each end of an open tube
      const part = P.newPart('Lids');
      P.addFeature(part, 'extrude', { sketch: sketchOn(part, front, (sk) => { S.addCircle(sk, [0, 0], 10); S.addCircle(sk, [0, 0], 8); }).id, depth: 40 });
      const lid = (z) => N.construct.planarPatch([[-12, -12, z], [12, -12, z], [12, 12, z], [-12, 12, z]]);
      const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, [lid(0), lid(40)]) });
      const r = K.regenerate(part, M), c = cells(r, fill.id);
      ok(c.length === 1 && rel(c[0].volume, PI * 64 * 40, 0.005), `a tube with two surfaces across its ends: ${c[0]?.volume} (${why(r)})`);
    }
  } else skip('manifold missing: Boundary fill with surfaces');

  section('bodies: a cut that keeps the removed material (MW.680)');
  {
    const slab = () => { const part = P.newPart('Slab'); const sk = sketchOn(part, front, (s) => S.addRect(s, [0, 0], [100, 60])); const A = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 }); const h = sketchOn(part, front, (s) => S.addCircle(s, [50, 30], 10)); const cut = P.addFeature(part, 'extrude', { sketch: h.id, op: 'cut', depth: 10, reverse: true, keepRemoved: true }); return { part, A, cut }; };
    const { part, A, cut } = slab();
    let r = xb(part);
    ok(allOk(r) && r.bodies.length === 2 && rel(body(r, cut.id)?.volume, 1000 * PI) && rel(body(r, A.id).volume, 120000 - 1000 * PI), `reference kernel: kept ${body(r, cut.id)?.volume.toFixed(6)} = 1000 pi, box 120000 - 1000 pi (${why(r)})`);
    cut.depth = 5; r = xb(part);
    ok(rel(body(r, cut.id)?.volume, 500 * PI), 'depth 5: the kept body follows');
    if (M) {
      const km = K.regenerate(part, M);
      ok(km.results.get(cut.id).status === 'ok' && /Exact Solids/.test(km.results.get(cut.id).warning || '') && Math.abs(km.stats.volume - (120000 - 500 * PI)) < 20, `mesh kernel: the cut is made and it says the piece needs Exact Solids (${km.results.get(cut.id).warning})`);
    }
    const through = twoBoxes();
    const s = sketchOn(through.part, front, (sk) => S.addRect(sk, [70, -5], [80, 55]));
    const tc = P.addFeature(through.part, 'extrude', { sketch: s.id, op: 'cut', end: 'through', reverse: true, keepRemoved: true });
    r = xb(through.part);
    ok(allOk(r) && r.bodies.length === 4 && rel(body(r, tc.id)?.volume, 10000) && rel(body(r, `${tc.id}:2`)?.volume, 9000), `a cut through two bodies keeps a piece of each (${r.bodies.map((b) => b.id + ' ' + b.volume.toFixed(0))}; ${why(r)})`);
    const two = twoBoxes();
    const c = P.addFeature(two.part, 'combine', { op: 'cut', target: two.A.id, tools: [two.Bx.id], keepRemoved: true });
    r = xb(two.part);
    ok(allOk(r) && r.bodies.length === 2 && rel(body(r, c.id)?.volume, 24000) && rel(body(r, two.A.id).volume, 76000), `Combine subtract, keep: 76000 and 24000 (${why(r)})`);
  }

  // ======================================================================================
  section('bodies: shape lock (MW.678)');
  {
    const { part, A, Bx } = twoBoxes();
    ok(BD.bodyEditable(part, A.id) === null, 'unlocked: editable');
    BD.setShapeLock(part, [A.id], true);
    ok(BD.bodyEditable(part, A.id) === 'bodies.locked.why' && BD.isShapeLocked(part, A.id) && !BD.isShapeLocked(part, Bx.id), 'locked: the reason key');
    ok(P.fileVersion(part) === 75, 'the file says version 75');
    const back = P.readPart(P.toJSON(part));
    ok(back.bodyInfo?.[A.id]?.shapeLocked === true, 'save and reopen keeps the lock');
    let r = xb(part);
    const before = BD.lockPrints(part, r);
    ok(before.size === 1 && BD.lockBroken(part, r, before) === null, 'the same rebuild: not broken');
    const mv = P.addFeature(part, 'movebody', { bodies: [A.id], mode: 'rotate', axis: { kind: 'world', axis: 'z' }, angle: 37 });
    r = xb(part);
    ok(r.results.get(mv.id).status === 'ok' && BD.lockBroken(part, r, before) === null, `turned as a whole: not broken (${why(r)})`);
    mv.mode = 'translate'; mv.dx = 1234.5; mv.dy = -7; r = xb(part);
    ok(BD.lockBroken(part, r, before) === null, 'moved as a whole: not broken');
    part.features.splice(P.indexOf(part, mv.id), 1);
    const c = P.addFeature(part, 'combine', { op: 'cut', target: Bx.id, tools: [A.id], keep: true });
    r = xb(part);
    ok(BD.lockBroken(part, r, before) === null && rel(body(r, Bx.id).volume, 48000), 'a locked body as a kept Combine tool: not broken, the other body changes');
    c.keep = false; r = xb(part);
    ok(BD.lockBroken(part, r, before) === A.id, 'used up as a tool: broken');
    part.features.splice(P.indexOf(part, c.id), 1);
    const hs = sketchOn(part, front, (sk) => S.addCircle(sk, [20, 25], 5));
    P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'through', depth: 100, reverse: true });
    r = xb(part);
    ok(BD.lockBroken(part, r, before) === A.id, `a through cut into the locked body: broken (${why(r)})`);
    const holed = BD.lockPrints(part, r);
    const circle = hs.sketch.entities.find((e) => e.type === 'circle');
    hs.sketch.entities.find((e) => e.id === circle.c).x += 3; r = xb(part);
    ok(BD.lockBroken(part, r, holed) === A.id && rel(body(r, A.id).volume, holed.get(A.id).volume), 'the hole slid 3 mm, same volume and faces: broken');
    BD.setShapeLock(part, [A.id], false);
    ok(!part.bodyInfo && BD.lockBroken(part, r, holed) === null && P.fileVersion(part) < P.VERSION, 'unlocked: nothing is held, the file is no newer for it');
  }
  await runPointTableTests({ ok, section });
  if (M) await runFixedBodyTests({ ok, section, M });
}

// ---------------------------------------------------------------- 0.15 MW.743: a body without its history (fixedbody.js; mesh kernel)
export async function runFixedBodyTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const FB = await import(DEV + 'fixedbody.js');
  const BD = await import(DEV + 'bodies.js');
  const SX = await import(DEV + 'step-exact.js');
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: front, sketch: sk }); };
  const build = (part) => K.regenerate(part, M);

  section('fixed bodies: copy, paste, drop history, exact faces');
  const part = P.newPart('Two');
  const sa = sketchOn(part, (sk) => S.addRect(sk, [0, 0], [100, 50]));
  P.addFeature(part, 'extrude', { sketch: sa.id, depth: 20 });
  const sb = sketchOn(part, (sk) => S.addRect(sk, [200, 0], [240, 30]));
  P.addFeature(part, 'extrude', { sketch: sb.id, depth: 10 });
  const sh = sketchOn(part, (sk) => S.addCircle(sk, [20, 25], 5));
  P.addFeature(part, 'extrude', { sketch: sh.id, op: 'cut', end: 'through', depth: 100, reverse: true });
  part.material = { name: 'Aluminium', density: 2.7 };
  part.params = { vars: [{ name: 'w', expr: '5' }], links: [] };
  let r = build(part);
  const list = FB.listBodies(part, r);
  ok(list.length === 2 && rel(list.reduce((a, b) => a + b.volume, 0), r.stats.volume, 1e-7), `two separate solids are two bodies and their volumes add up (${list.map((b) => b.volume.toFixed(1))})`);
  const holed = list.find((b) => b.volume > 50000);
  BD.setBodyName(part, holed.id, 'Base plate');
  const cap = FB.captureBody(part, r, FB.listBodies(part, r).find((b) => b.id === holed.id));
  ok(cap.ok && cap.name === 'Base plate' && cap.material.name === 'Aluminium' && cap.mesh.s.some((q) => q.type === 'cylinder' && Math.abs(q.r - 5) < 1e-9), 'captured with its name, material and the hole as an exact cylinder');

  const other = P.newPart('Other');
  const f = FB.addFixedBody(other, cap, cap.name, { alone: true });   // as Paste body into an empty part does
  const ro = build(other);
  ok(ro.results.get(f.id).status === 'ok' && rel(ro.stats.volume, holed.volume, 1e-7), `pasted: the same volume (${ro.stats.volume} against ${holed.volume})`);
  ok([0, 1, 2].every((k) => Math.abs(ro.stats.bbox.min[k] - holed.bbox.min[k]) < 1e-6 && Math.abs(ro.stats.bbox.max[k] - holed.bbox.max[k]) < 1e-6), 'at the same place and size');
  ok(f.name === 'Base plate' && ro.bodies?.[0]?.name === 'Base plate' && other.material.name === 'Aluminium', 'name and material come along');
  const back = P.readPart(P.toJSON(other));
  ok(JSON.parse(P.toJSON(other)).version >= 97 && P.fileVersion(other) <= P.VERSION && back.features[0].fixed === true && back.features[0].mesh.s.length === cap.mesh.s.length, 'the file says the newest version and keeps the fixed mark and the surfaces');
  const step = SX.stepExact(ro, 'Other');
  ok(step.counts.cylinder >= 1 && step.counts.faceted === 0, `exact STEP of the fixed body keeps the cylinder (${JSON.stringify(step.counts)})`);
  ok(!FB.planDrop(other, ro).ok && FB.planDrop(other, ro).why === 'already', 'a part of fixed bodies has no history to drop');

  const volume = r.stats.volume, plan = FB.planDrop(part, r);
  ok(plan.ok && plan.bodies.length === 2 && plan.lost.includes('steps') && plan.lost.includes('params') && !plan.lost.includes('configs'), `drop history plans two bodies and names what goes (${plan.lost})`);
  const h = new P.History();
  const was = P.toJSON(part);
  h.push(part, 'drop');
  FB.applyDrop(part, plan);
  r = build(part);
  ok(part.features.length === 2 && part.features.every((x) => x.type === 'import' && x.fixed) && !part.params && part.material.name === 'Aluminium', 'two fixed bodies, no parameters, the material kept');
  ok(rel(r.stats.volume, volume, 1e-7) && FB.listBodies(part, r).some((b) => b.name === 'Base plate'), 'the same volume and the body keeps its name');
  h.undo(part);
  ok(P.toJSON(part) === was, 'one Undo brings every step back');

  section('fixed bodies: colors, cavities and refusals');
  {
    const colored = P.newPart('Color');
    FB.addFixedBody(colored, { ...cap, solids: [{ ...cap.solids[0], colour: '#3366cc' }] });
    const rc = build(colored);
    const c2 = FB.captureBody(colored, rc, FB.listBodies(colored, rc)[0]);
    ok(c2.ok && c2.solids[0].colour === '#3366cc' && c2.name === 'Base plate', 'a colored body is captured with its color again');
  }
  {
    // two cubes, the small one inside and turned inside out: one body with a cavity
    const cube = (lo, hi, flip) => {
      const p = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? hi : lo, i & 2 ? hi : lo, i & 4 ? hi : lo]);
      const q = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
      return { p, t: q.flatMap(([a, b, c, d]) => (flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])) };
    };
    const a = cube(0, 10, false), b = cube(2, 4, true);
    const mesh = { positions: Float32Array.from([...a.p, ...b.p]), indices: Uint32Array.from([...a.t, ...b.t.map((v) => v + 8)]), triFace: new Int32Array(24) };
    const got = FB.listBodies(P.newPart(), { mesh, faces: [] });
    ok(got.length === 1 && rel(got[0].volume, 1000 - 8) && got[0].tris.length === 24, 'a cavity stays with its solid');
  }
  {
    const sp = P.newPart('Spline');
    const sk = sketchOn(sp, (s) => { S.addSpline(s, [[0, 0], [20, 15], [40, 0]]); S.addLine(s, [40, 0], [0, 0]); });
    P.addFeature(sp, 'extrude', { sketch: sk.id, depth: 10 });
    const rs = build(sp);
    if (rs.stats) {
      const res = FB.captureBody(sp, rs, FB.listBodies(sp, rs)[0]);
      const pl = FB.planDrop(sp, rs);
      ok(!res.ok && res.why === 'curved' && !pl.ok && pl.why === 'curved', `a spline side is refused, not stored as facets (${res.why || 'captured'})`);
    } else ok(false, 'the spline extrude builds: ' + [...rs.results.values()].map((x) => x.message).join(' '));
  }
  await runBodyMaterialTests({ ok, section, M });
}

// ---------------------------------------------------------------- 0.15 MW.798: a body with a material of its own (body-material.js; mesh kernel)
async function runBodyMaterialTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const FB = await import(DEV + 'fixedbody.js');
  const BD = await import(DEV + 'bodies.js');
  const BM = await import(DEV + 'body-material.js');
  const DM = await import(DEV + 'drawing-mass.js');
  const rel = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const steel = { name: 'Steel', density: 7.85 }, alu = { name: 'Aluminium', density: 2.7 };
  const box = (part, a, b, depth, op = 'add') => {
    const sk = S.newSketch(); S.addRect(sk, a, b);
    const id = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }).id;
    return P.addFeature(part, 'extrude', { sketch: id, depth, op });
  };
  const build = (part) => K.regenerate(part, M);

  section('a body with a material of its own: paste, mass, save, joined');
  const A = P.newPart('A');
  box(A, [200, 0], [240, 30], 10);
  A.material = { ...steel };
  const ra = build(A), cap = FB.captureBody(A, ra, FB.listBodies(A, ra)[0]);
  ok(cap.material.name === 'Steel', 'a body of a steel part is captured as steel');

  const B = P.newPart('B');
  box(B, [0, 0], [20, 20], 5);
  B.material = { ...alu };
  const f = FB.addFixedBody(B, cap);
  let rb = build(B);
  const want = (12000 * 7.85 + 2000 * 2.7) / 1000;
  ok(B.material.name === 'Aluminium' && B.bodyInfo[f.id].material.name === 'Steel', 'pasted into an aluminium part: the body is steel, the part stays aluminium');
  let w = BM.weighPart(B, rb);
  ok(rel(w.grams, want) && w.own === 1 && w.bodies.length === 2, `the part weighs ${w.grams} g = ${want} g`);
  ok(rel(w.bodies.find((b) => b.id === f.id).grams, 94.2) && rel(w.bodies.find((b) => b.id !== f.id).grams, 5.4), 'each body with its own density');
  ok(rel(DM.partMass(B, rb, BD.exportBodies).g, want), 'the drawing title block weighs the same');

  const text = P.toJSON(B), back = P.readPart(text);
  ok(JSON.parse(text).version === 110 && back.bodyInfo[f.id].material.density === 7.85 && rel(BM.weighPart(back, build(back)).grams, want), 'saved as version 110 and reopened with the material');
  const older = JSON.parse(P.olderCopy(text));
  ok(older.version < 110 && !older.bodyInfo?.[f.id]?.material, 'a copy for an older version has no body material');
  const bad = JSON.parse(text); bad.bodyInfo[f.id].material = { name: 'x', density: -1 };
  ok(!P.readPart(JSON.stringify(bad)).bodyInfo?.[f.id]?.material, 'a damaged body material in a file is dropped');
  const plain = JSON.parse(text); delete plain.bodyInfo;
  ok(!BM.hasBodyMaterials(P.readPart(JSON.stringify(plain))) && P.fileVersion(P.readPart(JSON.stringify(plain))) < 110, 'a file without one is as before');

  const c2 = FB.captureBody(B, rb, FB.listBodies(B, rb).find((b) => b.id === f.id));
  ok(c2.material.name === 'Steel' && !c2.info?.material, 'a body with its own material passes that one on, not the part\'s');

  const h = new P.History(), was = P.toJSON(B);
  h.push(B, 'body material');
  BD.setBodyMaterial(B, f.id, null);
  ok(!B.bodyInfo?.[f.id]?.material && rel(BM.weighPart(B, rb).grams, 14000 * 2.7 / 1000), 'cleared: the body has the part\'s material again');
  h.undo(B);
  ok(P.toJSON(B) === was, 'one Undo brings it back');

  // joined: a box laid over the pasted body takes it into one solid; the earlier body's material stands
  const J = P.newPart('J');
  box(J, [190, 0], [210, 30], 10);
  J.material = { ...alu };
  const g = FB.addFixedBody(J, cap), rj = build(J);
  const jw = BM.weighPart(J, rj);
  ok(jw.own === 0 && rel(jw.grams, rj.stats.volume * 2.7 / 1000), `joined into another body: no material of its own (${jw.grams} g)`);
  ok(BM.bodyRows(J, rj).length === 1 && g.id, 'one body');

  // no material on the part: the pasted body still has its own, so the whole mass is not known
  const N = P.newPart('N');
  box(N, [0, 0], [20, 20], 5);
  const n = FB.addFixedBody(N, cap), rn = build(N);
  const nw = BM.weighPart(N, rn);
  ok(!N.material && N.bodyInfo[n.id].material.name === 'Steel' && nw.grams === null && nw.missing === 1, 'a part with no material keeps none; the other body has none');

  // the same material as the part's: nothing of its own is kept
  const Q = P.newPart('Q');
  box(Q, [0, 0], [20, 20], 5);
  Q.material = { ...steel };
  FB.addFixedBody(Q, cap);
  ok(!BM.hasBodyMaterials(Q), 'same material as the part: nothing extra is stored');

  // Drop history keeps each body's own material
  const D = P.readPart(text);
  const rd = build(D);
  FB.applyDrop(D, FB.planDrop(D, rd));
  const rd2 = build(D);
  ok(D.material.name === 'Aluminium' && rel(BM.weighPart(D, rd2).grams, want), 'Drop history keeps the bodies\' materials');

  // Print overview: a body's own material that names a plastic prints in it; steel does not
  const PO = await import(DEV + 'print-overview.js');
  ok(PO.filamentNamed('abs (black)')?.name === 'ABS' && !PO.filamentNamed('Steel') && !PO.filamentNamed(''), 'a plastic by name is a print material, steel is not');
  const es = PO.bodyEntries([{ id: 'f1', name: 'a', mesh: null, material: PO.filamentNamed('PETG') }, { id: 'f2', name: 'b', mesh: null }], { bodies: { f2: { name: 'TPU', density: 1210 } } });
  ok(es[0].material.name === 'PETG' && es[1].material.name === 'TPU', 'the print choice of a body still wins, else its own plastic');
}

// ---------------------------------------------------------------- 0.15 MW.738: reference points from a pasted table (refgeom.js; no kernel)
export async function runPointTableTests({ ok, section }) {
  const RG = await import(DEV + 'refgeom.js');
  const { parseDelimited } = await import(DEV + 'draftkit/tables.js');
  const P = await import(DEV + 'part.js');
  const V = await import(DEV + 'vec.js');
  const num = (c) => (c.trim() !== '' && Number.isFinite(+c) ? +c : NaN);
  const read = (text, o) => RG.pointsFromRows(parseDelimited(text).rows, { num, ...o });

  section('points from a table: rows, header, bad rows, cap, plane frame');
  const lines = ['x,y,z', ...Array.from({ length: 20 }, (_, i) => (i === 6 ? '7,oops,0' : `${i},${2 * i},${-i}`))];
  const r = read(lines.join('\n'));
  ok(r.header && r.points.length === 19 && r.bad.length === 1 && r.bad[0] === 8, '20 rows with one bad one: 19 points, row 8 (header counted) is named');
  ok(r.points[0].p.join() === '0,0,0' && r.points.at(-1).p.join() === '19,38,-19', 'the coordinates are the typed ones');
  ok(read('1\t2\t3\n4\t5\t6').points.length === 2 && read('1;2;3\n4;5').points[1].p.join() === '4,5,0', 'tabs and semicolons; two numbers give z = 0');
  ok(read('name;z;y;x\nA;3;2;1').points[0].p.join() === '1,2,3', 'a header naming x, y and z picks those columns');
  ok(read('1,2,3\n\n4,5,6,7\n8').bad.join() === '3,4', 'a blank line is skipped; four numbers or one are bad rows');
  const big = read(Array.from({ length: 505 }, (_, i) => `${i},0,0`).join('\n'));
  ok(big.points.length === RG.MAX_TABLE_POINTS && big.over === 5, 'at most 500 points; the rest are counted');
  ok(RG.inFrame(V.BASE_PLANES.top, [1, 2, 3]).join() === '1,3,-2' && RG.inFrame(null, [1, 2, 3]).join() === '1,2,3', 'on the Top plane x, y run in the plane and z along its normal');
  const part = P.newPart();
  for (const q of r.points) P.addFeature(part, 'point', { mode: 'xyz', p: q.p });
  const back = P.readPart(JSON.parse(JSON.stringify(part)));
  ok(back.features.length === 19 && back.features.every((f) => f.type === 'point' && f.mode === 'xyz') && back.features[3].p.join() === '3,6,-3', 'they are ordinary reference points that read back from the file');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runBodiesTests({ ok, section, oc, M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
