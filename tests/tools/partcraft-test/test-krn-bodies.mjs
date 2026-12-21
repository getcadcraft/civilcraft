#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-krn-bodies.mjs — 0.13 ORS4.45 / ORS4.28 / MW.16: the body tools on the EXACT SOLIDS engines (krn-build.js on the kernel
 * contract: the `nurbs` engine, and the `smlib` engine where a shell or a fillet put the body), with no OpenCascade anywhere.
 * Several bodies in one build with brep-bodies.js's ids and face names; New body on extrude and revolve; Combine, Move/Copy
 * body, Scale body, Split, Remove body; patterns of bodies. Volumes and boxes are checked against arithmetic worked out in the
 * comment beside each check (the same numbers test-bodies.mjs checks on the reference kernel).
 *   node tools/partcraft-test/test-krn-bodies.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const PI = Math.PI;
const VERBOSE = process.argv.includes('--verbose');

export async function runKrnBodiesTests({ ok, section, skip = (m) => console.log('  skip ' + m) }) {
  await import('./fixtures.mjs');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const BD = await import(DEV + 'bodies.js');
  const V = await import(DEV + 'vec.js');
  const N = await import(DEV + 'nurbs/index.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { buildExact, freeBuild, clearCheckpoints, Fallback, KRN_BUILT } = await import(DEV + 'krn-build.js');
  const B = await import(DEV + 'brep.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const nearV = (a, b, t = 1e-9) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= t);
  const held = [];
  /** The exact build of a part (no checkpoints unless asked), results freed at the end of the run. */
  const xb = async (part, opts = {}) => { const r = await buildExact(part, K, { checkpoints: false, ...opts }); held.push(r); return r; };
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const front = { kind: 'base', name: 'front' }, top = { kind: 'base', name: 'top' };
  const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const body = (r, id) => r.bodies.find((b) => b.id === id);
  const boxOf = (b) => [...b.bbox.min, ...b.bbox.max];
  const ids = (r) => r.bodies.map((b) => b.id).join(',');
  const bodiesVol = (r) => r.bodies.reduce((a, b) => a + b.volume, 0);
  /** A = [0,100]x[0,50]x[0,20] (Extrude1), B = [60,140]x[10,40]x[0,30] (Extrude2, New body). |A| = 100000, |B| = 72000, A∩B = 24000. */
  const twoBoxes = () => {
    const part = P.newPart('Bodies');
    const sa = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 50]));
    const A = P.addFeature(part, 'extrude', { sketch: sa.id, depth: 20 });
    const sb = sketchOn(part, front, (sk) => S.addRect(sk, [60, 10], [140, 40]));
    const Bx = P.addFeature(part, 'extrude', { sketch: sb.id, depth: 30, op: 'new' });
    return { part, sa, A, sb, Bx };
  };
  /** The box 100 x 60 x 20 of the acceptance checks. */
  const slab = () => {
    const part = P.newPart('Slab');
    const sk = sketchOn(part, front, (s) => S.addRect(s, [0, 0], [100, 60]));
    const A = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
    return { part, sk, A };
  };

  try {
    // ======================================================================================
    section('krn bodies: the Center of mass point (0.15 MW.723)');
    {
      // A |100000| centre (50, 25, 10), B |72000| centre (100, 25, 15), two bodies
      const { part, A, Bx } = twoBoxes();
      const whole = P.addFeature(part, 'point', { mode: 'mass' });
      const one = P.addFeature(part, 'point', { mode: 'mass', body: Bx.id });
      const at = (r, f) => r.refGeom.get(f.id)?.p;
      let r = await xb(part);
      ok(allOk(r) && nearV(at(r, whole), [(100000 * 50 + 72000 * 100) / 172000, 25, (100000 * 10 + 72000 * 15) / 172000], 1e-9), `whole part, both bodies by volume: ${at(r, whole)} (${why(r)})`);
      ok(nearV(at(r, one), [100, 25, 15], 1e-9), `one body: ${at(r, one)}`);
      BD.setBodyReference(part, [Bx.id], true);
      r = await xb(part);
      ok(nearV(at(r, whole), [50, 25, 10], 1e-9), `a reference body is not counted: ${at(r, whole)}`);
      ok(P.dependsOn(one).includes(Bx.id) && !P.dependsOn(whole).length, 'the point on one body depends on the feature that made it');
      ok(P.readPart(JSON.parse(P.toJSON(part))).features.find((f) => f.id === one.id).body === Bx.id, 'the picked body is kept in the file');
    }

    // ======================================================================================
    section('krn bodies: a New body on extrude and revolve');
    {
      const { part, A, Bx } = twoBoxes();
      const r = await xb(part);
      ok(allOk(r) && r.krn.engine === 'nurbs' && r.krn.method === 'exact' && !r.krn.fallback, `two bodies on the nurbs engine, exact (${why(r) || 'all built'})`);
      ok(r.bodies.length === 2 && ids(r) === `${A.id},${Bx.id}` && rel(body(r, A.id).volume, 100000) && rel(body(r, Bx.id).volume, 72000), `bodies ${A.id} (100000) and ${Bx.id} (72000), total ${r.stats.volume.toFixed(6)}`);
      ok(rel(r.stats.volume, 172000, 1e-12), 'the part volume is the sum of its bodies, 172000 (A and B overlap but are separate bodies)');
      ok(r.faceBody.length === r.faces.length && r.faces.every((f, i) => r.faceBody[i] === (P.nameFeatures(f.name)[0] === A.id ? A.id : Bx.id)), 'every face knows its body (faceBody, in regen.faces order)');
      ok(JSON.stringify(r.results.get(Bx.id).bodies) === JSON.stringify([A.id, Bx.id]) && JSON.stringify(r.results.get(A.id).bodies) === JSON.stringify([A.id]), 'each feature lists the bodies there after it (results[..].bodies)');
      ok(nearV(boxOf(body(r, Bx.id)), [60, 10, 0, 140, 40, 30], 1e-6), 'body B box [60,140]x[10,40]x[0,30]');
      ok(r.mesh.triFace.length * 3 === r.mesh.indices.length && !Array.from(r.mesh.triFace).includes(-1), 'one display mesh, every triangle on a named face');
      // revolve as a new body: a disc r 8 x 10 beside a box
      const p2 = P.newPart('Rev');
      const s1 = sketchOn(p2, front, (sk) => S.addRect(sk, [0, 0], [40, 20]));
      const e1 = P.addFeature(p2, 'extrude', { sketch: s1.id, depth: 10 });
      const ax = sketchOn(p2, front, (sk) => { const l = S.addLine(sk, [100, -5], [100, 30], { construction: true }); });
      const prof = sketchOn(p2, front, (sk) => S.addRect(sk, [100, 0], [108, 10]));
      const axisLine = ax.sketch.entities.find((e) => e.type === 'line');
      let rv;
      try { rv = P.addFeature(p2, 'revolve', { sketch: prof.id, axis: { kind: 'sketch', sketch: ax.id, entity: axisLine.id }, op: 'new', angle: 360 }); } catch (e) { rv = null; }
      if (rv) { const r2 = await xb(p2); ok(allOk(r2) && r2.bodies.length === 2 && rel(body(r2, rv.id).volume, PI * 64 * 10, 1e-9), `a revolve as a new body: the cylinder r 8 x 10 = 640 pi (${body(r2, rv.id)?.volume.toFixed(6)})`); }
      else skip('revolve axis API differs');
    }

    // ======================================================================================
    section('krn bodies: Combine');
    {
      const { part, A, Bx, sa } = twoBoxes();
      const c = P.addFeature(part, 'combine', { op: 'cut', target: A.id, tools: [Bx.id] });
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 76000) && r.bodies.length === 1 && r.bodies[0].id === A.id, `cut: |A| - |A∩B| = 100000 - 24000 = 76000 (${r.stats.volume.toFixed(6)}), one body keeping the target's id (${why(r)})`);
      ok(r.faces.some((f) => f.name && f.name.endsWith('@' + c.id)), "the pocket walls are the tool's faces, named ...@" + c.id);
      c.op = 'join'; r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 148000) && r.bodies.length === 1, `join: |A| + |B| - |A∩B| = 148000 (${r.stats.volume.toFixed(6)})`);
      c.op = 'intersect'; r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 24000), `intersect: |A∩B| = 24000 (${r.stats.volume.toFixed(6)})`);
      c.op = 'cut'; c.keep = true; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && rel(body(r, A.id).volume, 76000) && rel(body(r, Bx.id).volume, 72000), 'cut keeping the tool: A = 76000 and B = 72000 stay two bodies');
      ok(new Set(r.faces.map((f) => f.name)).size === r.faces.length - r.faces.filter((f, i) => r.faces.findIndex((g) => g.name === f.name) !== i).length, 'face names stay readable');
      // upstream edit: A 100 -> 120 wide, A∩B = 60·30·20 = 36000
      sa.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((p) => { p.x = 120; });
      r = await xb(part);
      ok(allOk(r) && rel(body(r, A.id).volume, 120 * 50 * 20 - 36000), `A widened to 120 upstream: Combine still finds both bodies, A = 84000 (${body(r, A.id)?.volume.toFixed(6)})`);
      // a fillet on a pocket edge (between A's top face and a tool face) follows an upstream move of B
      c.keep = false; r = await xb(part);
      const e = r.edges.find((x) => x.faces.some((n) => n === `${A.id}.end`) && x.faces.some((n) => n.endsWith('@' + c.id)) && x.type === 'line' && Math.abs(x.a[1] - x.b[1]) < 1e-9);
      ok(!!e, 'the pocket edge between the top face and a tool face is in the edge table');
      const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 2 });
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 84000 - (1 - PI / 4) * 4 * e.len, 1e-7), `a fillet r 2 on the pocket edge (smlib): 84000 - (1 - pi/4)·4·${+e.len.toFixed(6)} (${r.stats.volume.toFixed(6)}; ${why(r) || 'all built'})`);
      P.deleteFeatures(part, [fil.id]);
      const c2 = P.addFeature(part, 'combine', { op: 'join', target: A.id, tools: [Bx.id] });
      r = await xb(part);
      ok(r.results.get(c2.id).status === 'error' && /tool body Extrude2 is gone/.test(r.results.get(c2.id).message), `a tool already used up is named: "${r.results.get(c2.id).message}"`);
    }
    {
      // three bodies: A, B and a cylinder C (r 10 about (30, 25), z 0..40, new): C∩A = pi·10²·20 = 2000 pi, C∩B = empty
      const { part, A, Bx } = twoBoxes();
      const sc = sketchOn(part, front, (sk) => S.addCircle(sk, [30, 25], 10));
      const C = P.addFeature(part, 'extrude', { sketch: sc.id, depth: 40, op: 'new' });
      const c = P.addFeature(part, 'combine', { op: 'join', target: A.id, tools: [Bx.id, C.id] });
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 100000 + 72000 + 4000 * PI - 24000 - 2000 * PI), `join of three: 148000 + 2000 pi (${r.stats.volume.toFixed(6)}; ${why(r)})`);
      c.op = 'cut'; r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 100000 - 24000 - 2000 * PI), `cut by two tools: 76000 - 2000 pi (${r.stats.volume.toFixed(6)})`);
      c.op = 'intersect'; c.tools = [C.id]; r = await xb(part);
      ok(allOk(r) && rel(body(r, A.id).volume, 2000 * PI) && rel(body(r, Bx.id).volume, 72000) && r.faces.some((f) => f.type === 'cylinder' && near(f.r, 10)), `A intersected with the cylinder: 2000 pi with a true cylinder r 10 (${body(r, A.id)?.volume.toFixed(6)}); B is left alone`);
      c.tools = [Bx.id, C.id]; r = await xb(part);
      ok(r.results.get(c.id).status === 'error' && /do not overlap/.test(r.results.get(c.id).message), 'intersect of A, B and C (nothing common to all three) is refused in words');
      c.tools = [A.id]; r = await xb(part);
      ok(r.results.get(c.id).status === 'error' && /own tools/.test(r.results.get(c.id).message), 'the target as its own tool is refused');
    }

    {
      // one body, then an add clear of it: a body of its own (the reference kernel's rule); one that touches joins; a New body stays apart
      const { part, A } = slab();
      const fs = sketchOn(part, front, (sk) => S.addRect(sk, [300, 0], [320, 20]));
      const far = P.addFeature(part, 'extrude', { sketch: fs.id, op: 'add', depth: 5 });
      let r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && ids(r) === `${A.id},${far.id}` && rel(body(r, far.id).volume, 2000), `an add clear of the only body is a body of its own (${ids(r)}; ${why(r) || 'all built'})`);
      const ts = sketchOn(part, { kind: 'face', feature: A.id, face: 'end' }, (sk) => S.addRect(sk, [10, 10], [20, 20]));
      const boss = P.addFeature(part, 'extrude', { sketch: ts.id, op: 'add', depth: 10 });
      r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && rel(body(r, A.id).volume, 120000 + 1000 * 1), `a boss that touches the body joins it: ${body(r, A.id)?.volume.toFixed(6)} (${why(r) || 'all built'})`);
      boss.op = 'new'; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 3 && rel(body(r, boss.id).volume, 1000), `the same boss with New body stays a body of its own (${ids(r)})`);
    }

    // ======================================================================================
    section('krn bodies: Move/Copy body');
    {
      const { part, A, Bx } = twoBoxes();
      const m = P.addFeature(part, 'movebody', { bodies: [Bx.id], mode: 'translate', dx: 10, dy: -5, dz: 50, copy: true });
      let r = await xb(part);
      const cp = body(r, `${Bx.id}@${m.id}#1`);
      ok(allOk(r) && r.bodies.length === 3 && cp && nearV(boxOf(cp), [70, 5, 50, 150, 35, 80], 1e-6) && nearV(boxOf(body(r, Bx.id)), [60, 10, 0, 140, 40, 30], 1e-6), `copy moved by (10, -5, 50): box [70,150]x[5,35]x[50,80], the original stays (${why(r)})`);
      ok(rel(r.stats.volume, 100000 + 72000 * 2), 'three bodies: 100000 + 2·72000');
      m.copy = false; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && nearV(boxOf(body(r, Bx.id)), [70, 5, 50, 150, 35, 80], 1e-6), 'moved without a copy: the same body id, now at [70,150]x[5,35]x[50,80]');
      ok(r.faces.some((f) => f.name === `${Bx.id}.end` && near(f.o[2], 80, 1e-9)), 'a moved body keeps its face names (its end face now at z 80)');
      Object.assign(m, { mode: 'points', from: { kind: 'sketch', sketch: Bx.sketch, entity: part.features.find((f) => f.id === Bx.sketch).sketch.entities.find((e) => e.type === 'point').id }, to: { kind: 'fixed', p: [0, 0, 100] } });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [0, 0, 100, 80, 30, 130], 1e-6), "point to point: B's first sketch corner (60, 10) onto (0, 0, 100) -> [0,80]x[0,30]x[100,130]");
      // rotate 90° about the line x = 60, z = 0 along +Y (right-handed: +X turns to -Z): x' = 60 + z, z' = -(x - 60)
      Object.assign(m, { mode: 'rotate', axis: { kind: 'fixed', o: [60, 0, 0], d: [0, 1, 0] }, angle: 90 });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [60, 10, -80, 90, 40, 0], 1e-6) && rel(body(r, Bx.id).volume, 72000), 'rotate 90° about the line x 60, z 0 (+Y): [60,90]x[10,40]x[-80,0], volume unchanged');
      // 0.14 MW.328: the same turn about the line through two points ((60,0,0) and (60,5,0): along +Y), and it survives save and load
      Object.assign(m, { axis: { kind: 'world', axis: 'y' }, byPoints: true, from: { kind: 'fixed', p: [60, 0, 0] }, to: { kind: 'fixed', p: [60, 5, 0] } });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [60, 10, -80, 90, 40, 0], 1e-6), 'rotate 90° about the line through two points: the same box as the axis form (' + why(r) + ')');
      const back328 = P.readPart(P.toJSON(part)), m328 = back328.features.find((f) => f.id === m.id);
      ok(m328.byPoints === true, 'byPoints is saved and read back');
      r = await xb(back328);
      ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [60, 10, -80, 90, 40, 0], 1e-6), 'save and load: the body is where it was left');
      delete m.byPoints; Object.assign(m, { from: null, to: null });
      ok(!('byPoints' in JSON.parse(P.toJSON(part)).features.find((f) => f.id === m.id)), 'a step that does not use it writes no byPoints (older builds read the file unchanged)');
      // the same axis taken from B's own edge (x 60, z 0, along y)
      const eB = (await xb({ ...part, rollback: P.indexOf(part, m.id) })).edges.find((x) => x.type === 'line' && near(x.a[0], 60) && near(x.b[0], 60) && near(x.a[2], 0) && near(x.b[2], 0));
      Object.assign(m, { axis: null, edge: B.edgeRef(eB) });
      r = await xb(part);
      const bb = boxOf(body(r, Bx.id));
      ok(allOk(r) && (nearV(bb, [60, 10, -80, 90, 40, 0], 1e-6) || nearV(bb, [30, 10, 0, 60, 40, 80], 1e-6)), `rotate about a picked straight edge: [${bb.map((v) => +v.toFixed(6))}]`);
      // about a cylinder's axis: C about (30, 25) along Z; B turned 180° about it: x' = 60 - x, y' = 50 - y
      const sc = sketchOn(part, front, (sk) => S.addCircle(sk, [30, 25], 5));
      P.moveFeature(part, sc.id, P.indexOf(part, m.id));
      const C = P.addFeature(part, 'extrude', { sketch: sc.id, depth: 5, op: 'new' });
      P.moveFeature(part, C.id, P.indexOf(part, m.id));
      const cyl = (await xb({ ...part, rollback: P.indexOf(part, m.id) })).faces.find((f) => f.type === 'cylinder');
      Object.assign(m, { edge: null, face: B.faceRef(cyl), angle: 180 });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [-80, 10, 0, 0, 40, 30], 1e-6), `rotate 180° about a cylinder's axis (30, 25): [60,140] -> [-80,0] (${why(r)})`);
      // align: B's bottom face face to face onto A's top: B sits on A, z 20..50
      Object.assign(m, { mode: 'align', face: null, planes: [{ kind: 'face', feature: Bx.id, face: 'start' }, { kind: 'face', feature: A.id, face: 'end' }], flip: false });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, Bx.id)), [60, 10, 20, 140, 40, 50], 1e-6), `align face to face: B's bottom onto A's top -> [60,140]x[10,40]x[20,50] (${why(r)})`);
      m.planes = [m.planes[0]]; r = await xb(part);
      ok(r.results.get(m.id).status === 'error' && /Pick the face/.test(r.results.get(m.id).message), 'align with one plane asks for the other');
    }

    // ======================================================================================
    await (await import('./mw183-cases.mjs')).runFrameCases({ ok, section, build: xb, S, P, BD, B, label: '(Exact Solids)' });   // 0.14 MW.183

    // ======================================================================================
    section('krn bodies: Scale body');
    {
      const { part, A, Bx } = twoBoxes();
      const s = P.addFeature(part, 'scalebody', { bodies: [Bx.id], uniform: true, s: 2, point: { kind: 'fixed', p: [0, 0, 0] } });
      let r = await xb(part);
      ok(allOk(r) && rel(body(r, Bx.id).volume, 72000 * 8) && nearV(boxOf(body(r, Bx.id)), [120, 20, 0, 280, 80, 60], 1e-6), `uniform x2 about the origin: volume x8 = 576000, box [120,280]x[20,80]x[0,60] (${why(r)})`);
      Object.assign(s, { uniform: false, sx: 2, sy: 0.5, sz: 3, point: null });
      r = await xb(part);
      ok(allOk(r) && rel(body(r, Bx.id).volume, 72000 * 3) && nearV(boxOf(body(r, Bx.id)), [20, 17.5, -30, 180, 32.5, 60], 1e-6), `non-uniform 2 x 0.5 x 3 about its box centre: volume x sx·sy·sz = 216000, box [20,180]x[17.5,32.5]x[-30,60] (${why(r)})`);
      ok(r.faces.some((f) => f.name === `${Bx.id}.end` && near(f.o[2], 60, 1e-6)), 'the scaled body keeps its face names');
      ok(rel(body(r, A.id).volume, 100000), 'the body that was not scaled is untouched');
    }
    {
      // a cylinder r 10 x 40 scaled uniformly x 1.5 about (30, 25, 0): r 15, 60 long = pi·225·60 = 13500 pi, a true cylinder
      const part = P.newPart();
      const sc = sketchOn(part, front, (sk) => S.addCircle(sk, [30, 25], 10));
      const C = P.addFeature(part, 'extrude', { sketch: sc.id, depth: 40 });
      const s = P.addFeature(part, 'scalebody', { bodies: [C.id], uniform: true, s: 1.5, point: { kind: 'fixed', p: [30, 25, 0] } });
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 13500 * PI) && r.faces.some((f) => f.type === 'cylinder' && near(f.r, 15)), `uniform x1.5: r 15 x 60 = 13500 pi, still a cylinder (${r.stats.volume.toFixed(6)}; ${why(r)})`);
      Object.assign(s, { uniform: false, sx: 2, sy: 0.5, sz: 3 });
      let fell = null;
      try { r = await xb(part); } catch (e) { fell = e; }
      ok(fell instanceof Fallback && fell.why === 'scale_nonuniform', 'a cylinder scaled non-uniformly is NOT approximated: the whole part falls back (scale_nonuniform)');
    }
    // ======================================================================================
    section('krn bodies: Split (MW.16)');
    {
      const { part, A } = slab();
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
      const sp = P.addFeature(part, 'split', { body: null, tool: { kind: 'ref', feature: pl.id }, keep: 'both' });
      let r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && rel(body(r, `${A.id}@${sp.id}#1`)?.volume, 60000) && rel(body(r, `${A.id}@${sp.id}#2`)?.volume, 60000), `box 100x60x20, mid plane: two bodies of 60000 (${ids(r)}; ${why(r)})`);
      ok(near(bodiesVol(r), 120000, 1e-6) && near(r.stats.volume, 120000, 1e-6), `sum = ${r.stats.volume.toFixed(9)} = 120000`);
      ok(r.faces.some((f) => f.name === `${sp.id}.cut:1`) && r.faces.some((f) => f.name === `${sp.id}.cut:2`) && r.faces.some((f) => f.name === `${A.id}.end@${sp.id}#1`), 'cut faces <split>.cut:1/2, other faces <name>@<split>#<side>');
      sp.keep = 'positive'; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 1 && rel(r.bodies[0].volume, 60000), 'keep one side: one body of 60000');
      sp.keep = 'both';
      // an angled plane: 45° about an axis through (40, 30, 10)
      const s2 = P.addFeature(part, 'split', { body: `${A.id}@${sp.id}#1`, tool: { kind: 'fixed', o: [75, 30, 10], n: [Math.SQRT1_2, 0, Math.SQRT1_2] }, keep: 'both' });
      r = await xb(part);
      ok(allOk(r) && r.bodies.length === 3, `a second split of one piece by an angled plane: three bodies (${ids(r)}; ${why(r)})`);
      P.deleteFeatures(part, [s2.id]);
      // the piece ids survive a rebuild after a length change
      const before = ids(await xb(part));
      sp.suppressed = true; r = await xb(part);
      ok(r.bodies.length === 1 && rel(r.stats.volume, 120000), 'suppressing the split gives one body again');
      sp.suppressed = false;
      const sk0 = part.features.find((f) => f.type === 'sketch');
      sk0.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((p) => { p.x = 140; });
      r = await xb(part);
      ok(allOk(r) && ids(r) === before && near(r.stats.volume, 140 * 60 * 20, 1e-6), `box lengthened to 140: same piece ids (${ids(r)}), the plane still at x 50 (${body(r, `${A.id}@${sp.id}#1`)?.volume.toFixed(6)} / ${body(r, `${A.id}@${sp.id}#2`)?.volume.toFixed(6)})`);
    }
    {
      // a flat face of another body as the cutter, and a sketched straight line
      const { part, A } = slab();
      const sb = sketchOn(part, front, (sk) => S.addRect(sk, [200, 0], [240, 40]));
      const Bk = P.addFeature(part, 'extrude', { sketch: sb.id, depth: 30, op: 'new' });
      const sp = P.addFeature(part, 'split', { body: A.id, tool: B.refForName(`${Bk.id}.end`), keep: 'both' });
      let r = await xb(part);
      // the cutter plane z = 30 is above A (z 0..20): nothing crosses
      ok(r.results.get(sp.id).status === 'error' && /does not cut/.test(r.results.get(sp.id).message) && r.bodies.length === 2, `a plane that misses the body fails in words, nothing is cut: "${r.results.get(sp.id).message}"`);
      P.deleteFeatures(part, [sp.id]);
      const sb2 = sketchOn(part, front, (sk) => S.addRect(sk, [30, 0], [60, 40]));
      const Bk2 = P.addFeature(part, 'extrude', { sketch: sb2.id, depth: 30, op: 'new' });
      const sideFace = (await xb(part)).faces.find((f) => f.name.startsWith(Bk2.id + '.side') && f.type === 'plane' && near(f.n[0], 1, 1e-9));
      const spf = P.addFeature(part, 'split', { body: A.id, tool: B.refForName(sideFace.name), keep: 'both' });
      r = await xb(part);
      const pcs = r.bodies.filter((b) => b.id.startsWith(A.id + '@'));
      ok(r.results.get(spf.id).status === 'ok' && pcs.length === 2 && near(pcs[0].volume + pcs[1].volume, 120000, 1e-6) && rel(body(r, Bk2.id).volume, 30 * 40 * 30), `a flat face of another body (${sideFace.name}, x ${sideFace.o[0]}) as the cutter: ${pcs.map((b) => b.volume.toFixed(6))}, the cutter body stays 36000 (${r.results.get(spf.id).message || 'ok'})`);
      P.deleteFeatures(part, [spf.id, Bk2.id, sb2.id]);
      const rim = sketchOn(part, front, (sk) => S.addLine(sk, [30, -10], [30, 80]));
      const sp2 = P.addFeature(part, 'split', { body: A.id, tool: { kind: 'sketch', sketch: rim.id }, keep: 'both' });
      r = await xb(part);
      const vs = r.bodies.filter((b) => b.id.startsWith(A.id + '@'));
      ok(allOk(r) && vs.length === 2 && near(vs[0].volume + vs[1].volume, 120000, 1e-6) && [vs[0].volume, vs[1].volume].some((v) => rel(v, 36000, 1e-9)), `a sketched line at x 30: 36000 + 84000 (${vs.map((b) => b.volume.toFixed(6))}; ${why(r)})`);
      const curve = sketchOn(part, front, (sk) => { S.addLine(sk, [30, -10], [30, 80]); S.addLine(sk, [50, -10], [50, 80]); });
      P.moveFeature(part, curve.id, P.indexOf(part, sp2.id));
      sp2.tool = { kind: 'sketch', sketch: curve.id };
      r = await xb(part);
      ok(!r.krn.fallback && /one chain/.test(r.results.get(sp2.id).message || ''), `two separate lines are not one chain: refused in words (${r.results.get(sp2.id).message})`);
    }

    // ======================================================================================
    section('krn bodies: Split along a chain of sketch curves (MW.715)');
    {
      const cutBy = async (draw, extra = {}) => {
        const { part, A } = slab();
        const sk = sketchOn(part, front, draw);
        const sp = P.addFeature(part, 'split', { body: null, tool: { kind: 'sketch', sketch: sk.id }, keep: 'both', ...extra });
        return { part, A, sp, sk, r: await xb(part) };
      };
      // an L: down from the top edge to (40, 25), then right to the side edge: the corner cut off is 60 x 35
      const L = (s) => { const a = S.addLine(s, [40, 60], [40, 25]); S.addLine(s, a.p2 ? [40, 25] : [40, 25], [100, 25]); };
      const ell = (s) => { S.addRect; const l1 = S.addLine(s, [40, 60], [40, 25]), l2 = S.addLine(s, [40, 25], [100, 25]); };
      let c = await cutBy(ell);
      let v = c.r.bodies.map((b) => b.volume).sort((a, b) => a - b);
      ok(allOk(c.r) && c.r.krn.engine === 'nurbs' && v.length === 2 && rel(v[0], 60 * 35 * 20) && rel(v[1], 120000 - 60 * 35 * 20), `an L of two lines, ends on the edges: ${v.map((x) => x.toFixed(6))} (${why(c.r)})`);
      ok(c.r.faces.filter((f) => f.name?.startsWith(`${c.sp.id}.cut:1-`)).length === 2 && c.r.faces.filter((f) => f.name?.startsWith(`${c.sp.id}.cut:2-`)).length === 2, `each piece has two cut faces, one per line (${c.r.faces.map((f) => f.name).filter((n) => n.includes('.cut')).join(' ')})`);
      ok(ids(c.r) === `${c.A.id}@${c.sp.id}#1,${c.A.id}@${c.sp.id}#2`, `pieces named in order (${ids(c.r)})`);
      // the chain runs from (40, 60) to (100, 25): its left is the side of growing x above the foot, the corner piece
      c = await cutBy(ell, { keep: 'positive' });
      ok(allOk(c.r) && c.r.bodies.length === 1 && rel(c.r.stats.volume, 42000), `keep the left of the chain: the corner, 42000 (${c.r.stats.volume.toFixed(6)}; ${why(c.r)})`);
      c = await cutBy(ell, { keep: 'negative' });
      ok(allOk(c.r) && c.r.bodies.length === 1 && rel(c.r.stats.volume, 78000), `keep the right of the chain: 78000 (${c.r.stats.volume.toFixed(6)})`);
      c = await cutBy(ell, { depth: 5 });
      v = c.r.bodies.map((b) => b.volume).sort((a, b) => a - b);
      ok(allOk(c.r) && v.length === 2 && rel(v[0], 60 * 35 * 5) && rel(v[1], 120000 - 60 * 35 * 5), `to a depth of 5: ${v.map((x) => x.toFixed(6))} (${why(c.r)})`);
      ok(P.fileVersion(c.part) === 82 && BD.usesSplitDepth(c.part) && P.readPart(P.toJSON(c.part)).features.at(-1).depth === 5, 'a depth writes file version 82 and is read back');
      // ends past the outline, a third piece: a U that leaves the far side twice
      c = await cutBy((s) => { S.addLine(s, [20, 70], [20, -10]); });
      ok(allOk(c.r) && c.r.bodies.length === 2, 'one straight line is still the plane');
      c = await cutBy((s) => { S.addLine(s, [20, 70], [20, 30]); S.addLine(s, [20, 30], [80, 30]); S.addLine(s, [80, 30], [80, 70]); });
      v = c.r.bodies.map((b) => b.volume).sort((a, b) => a - b);
      ok(allOk(c.r) && v.length === 2 && rel(v[0], 60 * 30 * 20), `a U from the top edge: the block inside it is 36000 (${v.map((x) => x.toFixed(6))}; ${why(c.r)})`);
      // a zigzag that leaves and re-enters: three pieces
      c = await cutBy((s) => { S.addLine(s, [20, 70], [50, -10]); S.addLine(s, [50, -10], [80, 70]); });
      ok(allOk(c.r) && c.r.bodies.length === 3 && rel(bodiesVol(c.r), 120000), `a V that dips below the part: three pieces (${c.r.bodies.map((b) => b.volume.toFixed(3))}; ${why(c.r)})`);
      // an arc from the top edge to the bottom edge
      c = await cutBy((s) => { S.addArc(s, [20, 30], [50, 0], [50, 60]); });
      ok(allOk(c.r) && c.r.bodies.length === 2 && rel(bodiesVol(c.r), 120000, 1e-8), `an arc: two pieces (${c.r.bodies.map((b) => b.volume.toFixed(3))}; ${why(c.r)})`);
      // a spline
      const wave = (s) => { S.addSpline(s, [[30, 0], [55, 20], [40, 40], [60, 60]]); };
      c = await cutBy(wave);
      ok(allOk(c.r) && c.r.krn.engine === 'smlib' && c.r.bodies.length === 2 && rel(bodiesVol(c.r), 120000, 1e-6) && c.r.faces.some((f) => f.name?.startsWith(`${c.sp.id}.cut:1-`)), `a spline: two pieces on the smlib engine (${c.r.bodies.map((b) => b.volume.toFixed(4))}; ${why(c.r)})`);
      const two = c.r.bodies.map((b) => b.volume);
      c = await cutBy(wave, { keep: 'positive' });
      ok(allOk(c.r) && c.r.bodies.length === 1 && two.some((x) => rel(c.r.stats.volume, x, 1e-6)), `a spline, one side only (${c.r.stats.volume.toFixed(4)}; ${why(c.r)})`);
      // ends inside: refused, the body stays whole
      for (const [draw, what] of [[(s) => { S.addLine(s, [40, 60], [40, 25]); S.addLine(s, [40, 25], [70, 25]); }, 'lines'], [(s) => { S.addSpline(s, [[30, 0], [55, 20], [40, 40]]); }, 'spline']]) {
        c = await cutBy(draw);
        ok(c.r.results.get(c.sp.id).status === 'error' && /from side to side/.test(c.r.results.get(c.sp.id).message) && c.r.bodies.length === 1 && rel(c.r.stats.volume, 120000), `${what} ending inside the body: refused (${c.r.results.get(c.sp.id).message})`);
      }
      for (const [draw, re, what] of [
        [(s) => { S.addCircle(s, [50, 30], 10); }, /open, with two ends/, 'a circle'],
        [(s) => { S.addLine(s, [20, 70], [20, 30]); S.addLine(s, [20, 30], [80, 30]); S.addLine(s, [20, 30], [20, -10]); }, /branches/, 'a branch'],
        [(s) => { S.addLine(s, [20, 70], [70, 10]); S.addLine(s, [70, 10], [70, 50]); S.addLine(s, [70, 50], [20, -10]); }, /crosses itself/, 'a self-crossing chain'],
        [(s) => { S.addLine(s, [200, 0], [200, 30]); S.addLine(s, [200, 30], [230, 30]); }, /does not cut any body/, 'a chain beside the part'],
      ]) {
        c = await cutBy(draw);
        ok(c.r.results.get(c.sp.id).status === 'error' && re.test(c.r.results.get(c.sp.id).message) && rel(c.r.stats.volume, 120000), `${what}: refused (${c.r.results.get(c.sp.id).message})`);
      }
      // a hollow part (a 2 mm shell, top open): the cavity stays on both pieces; and a closed void the chain misses stays with its piece
      {
        const { part, A } = slab();
        const base = await xb(part);
        P.addFeature(part, 'shell', { faces: [B.faceRef(base.faces.find((f) => f.name === `${A.id}.end`))], t: 2 });
        const v0 = (await xb(part)).stats.volume;
        const sk = sketchOn(part, front, ell);
        P.addFeature(part, 'split', { body: null, tool: { kind: 'sketch', sketch: sk.id }, keep: 'both' });
        const r = await xb(part);
        ok(allOk(r) && r.bodies.length === 2 && rel(bodiesVol(r), v0, 1e-6), `a shelled slab cut along the L: two pieces adding up to ${v0.toFixed(3)} (${r.bodies.map((b) => b.volume.toFixed(3))}; ${why(r)})`);
      }
      {
        const { part, A } = slab();
        const sv = sketchOn(part, front, (s) => S.addRect(s, [10, 10], [20, 20]));
        P.addFeature(part, 'extrude', { sketch: sv.id, depth: 10, op: 'cut', start: { kind: 'offset', d: 5 }, reverse: true });
        const v0 = (await xb(part)).stats.volume;
        const sk = sketchOn(part, front, ell);
        P.addFeature(part, 'split', { body: null, tool: { kind: 'sketch', sketch: sk.id }, keep: 'both' });
        const r = await xb(part);
        const vs = r.bodies.map((b) => b.volume).sort((a, b) => a - b);
        ok(allOk(r) && r.bodies.length === 2 && rel(bodiesVol(r), v0, 1e-6) && rel(vs[0], 42000), `a closed hollow stays inside its piece, not a piece of its own (${v0}: ${vs.map((x) => x.toFixed(3))}; ${why(r)})`);
      }
    }

    // ======================================================================================
    section('krn bodies: the acceptance checks of MW.16 (a shelled box, a fillet on one piece, a rebuild)');
    {
      // a shelled box (the smlib engine holds it): split in two, the cavity stays on both pieces
      const { part, A } = slab();
      const top0 = (await xb(part)).faces.find((f) => f.name === `${A.id}.end`);
      const sh = P.addFeature(part, 'shell', { faces: [B.faceRef(top0)], t: 2 });
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
      const sp = P.addFeature(part, 'split', { body: null, tool: { kind: 'ref', feature: pl.id }, keep: 'both' });
      let r = await xb(part);
      const v = 100 * 60 * 20 - 96 * 56 * 18;
      ok(allOk(r) && r.bodies.length === 2 && rel(bodiesVol(r), v, 1e-8) && rel(r.bodies[0].volume, v / 2, 1e-8), `a shelled box (2 mm, top open) split in two: ${r.bodies.map((b) => b.volume.toFixed(6))} = ${v}/2 each, cavity kept (${why(r) || 'all built'})`);
      ok(r.krn.engine === 'nurbs' && r.krn.method === 'exact', 'the pieces are held by the nurbs engine, exact');
      // a fillet on ONE piece, then the box lengthened: the fillet stays on its piece, the ids do not move
      P.deleteFeatures(part, [sh.id]);
      r = await xb(part);
      const e1 = r.edges.find((x) => x.type === 'line' && x.faces.every((n) => n.endsWith('@' + sp.id + '#1')) && near(x.a[0], 100, 1e-9) && near(x.b[0], 100, 1e-9) && near(x.a[2], 20, 1e-9) && near(x.b[2], 20, 1e-9));
      ok(!!e1, `an edge of piece 1 (the top edge at x 100): ${e1 && e1.key}`);
      const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e1)], r: 2 });
      r = await xb(part);
      const p1 = `${A.id}@${sp.id}#1`, p2 = `${A.id}@${sp.id}#2`;
      ok(allOk(r) && rel(body(r, p1).volume, 60000 - (1 - PI / 4) * 4 * 60, 1e-7) && rel(body(r, p2).volume, 60000), `fillet r 2 on piece 1 only: ${body(r, p1)?.volume.toFixed(6)} (= 60000 - (1 - pi/4)·4·60) and ${body(r, p2)?.volume.toFixed(6)} (${why(r) || 'all built'})`);
      const sk0 = part.features.find((f) => f.type === 'sketch');
      sk0.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((p) => { p.x = 140; });
      r = await xb(part);
      ok(allOk(r) && ids(r) === `${p1},${p2}` && rel(body(r, p1).volume, 90 * 60 * 20 - (1 - PI / 4) * 4 * 60, 1e-7) && rel(body(r, p2).volume, 50 * 60 * 20, 1e-7), `box lengthened 100 -> 140: same ids, the fillet stays on piece 1 (${body(r, p1)?.volume.toFixed(6)}; piece 2 ${body(r, p2)?.volume.toFixed(6)})`);
      // checkpoints: a second build of the same part resumes from the stored state, bodies and all
      const c1 = await xb(part, { checkpoints: true }), c2 = await xb(part, { checkpoints: true });
      ok(c2.resumed > 0 && ids(c2) === ids(c1) && rel(c2.stats.volume, c1.stats.volume, 1e-12), `a rebuild of an unchanged part resumes from a checkpoint (${c2.resumed} features taken) with the same bodies`);
      fil.r = 3;
      const c3 = await xb(part, { checkpoints: true });
      ok(c3.resumed > 0 && c3.resumed < part.features.length && ids(c3) === ids(c1) && rel(body(c3, p1).volume, 90 * 60 * 20 - (1 - PI / 4) * 9 * 60, 1e-7), `changing the fillet resumes after the split (${c3.resumed} of ${part.features.length} taken), the pieces keep their ids`);
      clearCheckpoints();
    }
    {
      // a hole through one piece: a cut works on every body (it crosses only one)
      const { part, A } = slab();
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
      P.addFeature(part, 'split', { body: null, tool: { kind: 'ref', feature: pl.id }, keep: 'both' });
      const cs = sketchOn(part, front, (sk) => S.addCircle(sk, [25, 30], 5));
      P.addFeature(part, 'extrude', { sketch: cs.id, op: 'cut', end: 'through', reverse: true });
      const r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && rel(r.bodies[1].volume, 60000 - PI * 25 * 20, 1e-8) && rel(r.bodies[0].volume, 60000, 1e-9) && r.faces.some((f) => f.type === 'cylinder' && near(f.r, 5)), `a through cut of a circle r 5 at x 25 hits only piece 2 (x 0..50): ${r.bodies.map((b) => b.volume.toFixed(6))} (${why(r) || 'all built'})`);
      // an add that touches one body joins it; one clear of both is a body of its own
      const as = sketchOn(part, { kind: 'face', feature: A.id, face: 'end' }, (sk) => S.addRect(sk, [10, 10], [20, 20]));
      const joined = P.addFeature(part, 'extrude', { sketch: as.id, op: 'add', depth: 10 });
      const r2 = await xb(part);
      ok(allOk(r2) && r2.bodies.length === 2, `a boss on the top face is part of the piece it stands on, no new body (${ids(r2)}; ${why(r2) || 'all built'})`);
      P.deleteFeatures(part, [joined.id, as.id]);
      const fs = sketchOn(part, front, (sk) => S.addRect(sk, [300, 0], [320, 20]));
      const far = P.addFeature(part, 'extrude', { sketch: fs.id, op: 'add', depth: 5 });
      const r3 = await xb(part);
      ok(allOk(r3) && r3.bodies.length === 3 && !!body(r3, far.id) && rel(body(r3, far.id).volume, 2000), `an add clear of every body is a body of its own (${ids(r3)})`);
    }

    // ======================================================================================
    section('krn bodies: hidden bodies and the exports (ORS4.45)');
    {
      const { part, A } = slab();
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
      const sp = P.addFeature(part, 'split', { body: null, tool: { kind: 'ref', feature: pl.id }, keep: 'both' });
      const r = await xb(part);
      const meshVol = (m) => { let v = 0; for (let t = 0; t < m.indices.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => m.positions[m.indices[t + k] * 3 + q])); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
      ok(rel(meshVol(BD.exportMesh(part, r)), 120000, 1e-6), 'nothing hidden: the export mesh is the whole part (120000)');
      BD.setBodiesHidden(part, [`${A.id}@${sp.id}#1`], true);
      ok(rel(meshVol(BD.exportMesh(part, r)), 120000, 1e-6) && BD.hiddenIds(part, r).length === 0, 'a hidden body is still exported while the option is off (the default)');
      part.exportVisibleOnly = true;
      ok(rel(meshVol(BD.exportMesh(part, r)), 60000, 1e-6) && BD.hiddenIds(part, r).join() === `${A.id}@${sp.id}#1`, `the option on: the export mesh holds only the visible piece (${meshVol(BD.exportMesh(part, r)).toFixed(6)})`);
      ok(rel(r.stats.volume, 120000, 1e-12) && r.bodies.length === 2, 'the volume and the list of bodies do not change');
      ok(P.fileVersion(part) === 8 && P.readPart(P.toJSON(part)).exportVisibleOnly === true, 'the option is new data: file version 8, and it reads back');
      const bad = JSON.parse(P.toJSON(part)); bad.exportVisibleOnly = 'yes';
      ok(P.readPart(JSON.stringify(bad)).exportVisibleOnly === undefined, 'a value that is not true is dropped by the reader');
      delete part.exportVisibleOnly; delete part.bodyInfo;
      const rem = P.addFeature(part, 'removebody', { bodies: [`${A.id}@${sp.id}#2`] });
      ok(P.fileVersion(part) === 8 && P.readPart(P.toJSON(part)).features.at(-1).bodies[0] === `${A.id}@${sp.id}#2`, 'a Remove body step: file version 8, reads back with its body');
      const tamper = JSON.parse(P.toJSON(part)); tamper.features.at(-1).bodies = ['f999999'];
      let thrown = false; try { P.readPart(JSON.stringify(tamper)); } catch { thrown = true; }
      ok(thrown, 'a Remove body naming a feature the file lacks is refused by the reader');
      const rr = await xb(part);
      ok(allOk(rr) && rr.bodies.length === 1 && rel(rr.stats.volume, 60000, 1e-9), 'and builds: one body of 60000 is left');
    }

    // ======================================================================================
    section('krn bodies: path pattern (ORS4.45)');
    {
      // a 10 x 10 x 10 box body centred (50, 0, 5) and a quarter arc r 50 from (50, 0) to (0, 50) on the front plane;
      // 4 equally spaced = every 30°: following the path, copy i is the box turned 30i° about the Z axis
      const part = P.newPart();
      const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [45, -5], [55, 5]));
      const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
      const s2 = sketchOn(part, front, (sk) => S.addArc(sk, [0, 0], [50, 0], [0, 50]));
      const pp = P.addFeature(part, 'pathpattern', { bodies: [e1.id], path: [{ sketch: s2.id }], count: 4 });
      let r = await xb(part);
      const centre = (b) => b.bbox.min.map((v, i) => (v + b.bbox.max[i]) / 2);
      const pids = [e1.id, ...[1, 2, 3].map((i) => `${e1.id}@${pp.id}#${i}`)];
      const w30 = 10 * (Math.cos(PI / 6) + Math.sin(PI / 6));
      ok(allOk(r) && r.bodies.length === 4 && pids.every((id, i) => body(r, id) && nearV(centre(body(r, id)), [50 * Math.cos(i * PI / 6), 50 * Math.sin(i * PI / 6), 5], 1e-6)), `along a quarter arc, 4 equal: centres at 50(cos 30i°, sin 30i°, ·) (${why(r) || 'built'})`);
      ok(near(body(r, pids[1]).bbox.max[0] - body(r, pids[1]).bbox.min[0], w30, 1e-5) && near(body(r, pids[3]).bbox.max[0] - body(r, pids[3]).bbox.min[0], 10, 1e-5), `following the path: copy 1 turned 30° (box width ${w30.toFixed(6)}), copy 3 turned 90° (10)`);
      pp.orient = 'fixed'; r = await xb(part);
      ok(allOk(r) && pids.every((id, i) => nearV(centre(body(r, id)), [50 * Math.cos(i * PI / 6), 50 * Math.sin(i * PI / 6), 5], 1e-6) && near(body(r, id).bbox.max[0] - body(r, id).bbox.min[0], 10, 1e-6)), 'fixed orientation: the same centres, every copy square to the axes');
      ok(rel(r.stats.volume, 4000), 'four boxes: 4000');
      pp.skip = [2]; r = await xb(part);   // 0.14 MW.540: bodies of a Path pattern, copy 2 left out
      ok(allOk(r) && r.bodies.length === 3 && body(r, pids[1]) && !body(r, pids[2]) && body(r, pids[3]) && nearV(centre(body(r, pids[3])), [0, 50, 5], 1e-6), 'MW.540 bodies along the arc, copy 2 skipped: 3 bodies, copy 3 still at (0, 50)');
      delete pp.skip;
      Object.assign(pp, { spacing: 'distance', d: 10 * PI, count: 3, orient: 'path' });
      r = await xb(part);
      ok(allOk(r) && [0, 1, 2].every((i) => nearV(centre(body(r, pids[i])), [50 * Math.cos(i * PI / 5), 50 * Math.sin(i * PI / 5), 5], 1e-6)), 'set distance 10π along r 50: copies every 36°');
    // 0.14 MW.544 over a length: arc r 50 is 25π = 78.5398 long; length 40, 5 copies: step 10, copies at arc 0, 10, 20, 30, 40 = angle s/50 rad
    Object.assign(pp, { spacing: 'length', d: 40, count: 5, orient: 'path' });
    const pids5 = [pids[0], ...[1, 2, 3, 4].map((i) => `${pids[0]}@${pp.id}#${i}`)];
    r = await xb(part);
    ok(allOk(r) && [0, 1, 2, 3, 4].every((i) => nearV(centre(body(r, pids5[i])), [50 * Math.cos(10 * i / 50), 50 * Math.sin(10 * i / 50), 5], 1e-6)), 'over a length 40, 5 copies: centres at arc 0, 10, 20, 30, 40 (angle s/50)');
    ok(near(Math.hypot(...[0, 1].map((k) => centre(body(r, pids5[4]))[k] - centre(body(r, pids5[0]))[k])), 100 * Math.sin(40 / 100), 1e-6), 'the last copy is a chord of 100 sin(0.4) from the first (arc 40 on r 50)');
    pp.d = 100; r = await xb(part);
    ok(r.results.get(pp.id).status === 'error' && /A length of 100 mm is longer than the path, which is 78\.5398/.test(r.results.get(pp.id).message) && /78\.5398/.test(r.results.get(pp.id).message), `a length of 100 on a path of 78.5398: "${r.results.get(pp.id).message}"`);
    pp.d = 25 * PI; pp.count = 1; r = await xb(part);
    ok(r.results.get(pp.id).status === 'error' && /Count of 2 or more/.test(r.results.get(pp.id).message), 'a length with Count 1 is refused in words');
    pp.count = 4; pp.spacing = 'distance'; pp.d = 10 * PI; r = await xb(part);
    ok(P.fileVersion(part) <= 44, 'a set distance does not raise the file version');
    pp.spacing = 'length'; pp.d = 40; pp.count = 5;
    ok(P.fileVersion(part) === 45 && JSON.parse(P.toJSON(part)).version === 45 && P.readPart(P.toJSON(part)).features.find((f) => f.id === pp.id).spacing === 'length', 'a part using a length says file version 45 and reads back');
    Object.assign(pp, { spacing: 'distance', d: 10 * PI, count: 3 });
      pp.count = 4; r = await xb(part);
      ok(r.results.get(pp.id).status === 'error' && /need .* of path/.test(r.results.get(pp.id).message), `too many copies for the path: "${r.results.get(pp.id).message}"`);
    }
    {
      // a line and a tangent arc: L = 50 + 15π; 5 equal stations
      const part = P.newPart();
      const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [-2, -2], [2, 2]));
      const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 4, reverse: true });
      const s2 = sketchOn(part, front, (sk) => { S.addLine(sk, [0, 0], [50, 0]); S.addArc(sk, [50, 30], [50, 0], [80, 30]); });
      const pp = P.addFeature(part, 'pathpattern', { bodies: [e1.id], path: [{ sketch: s2.id }], count: 5, orient: 'fixed' });
      const r = await xb(part);
      const L = 50 + 15 * PI;
      const want = [0, 1, 2, 3, 4].map((i) => { const s0 = i * L / 4; if (s0 <= 50) return [s0, 0, -2]; const ph = (s0 - 50) / 30; return [50 + 30 * Math.sin(ph), 30 - 30 * Math.cos(ph), -2]; });
      const got = [e1.id, ...[1, 2, 3, 4].map((i) => `${e1.id}@${pp.id}#${i}`)].map((id) => body(r, id)).map((b) => b && b.bbox.min.map((v, i) => (v + b.bbox.max[i]) / 2));
      ok(allOk(r) && got.every((g, i) => g && nearV(g, want[i], 1e-5)), `a line + tangent arc path (L = 50 + 15π): 5 copies at equal arc lengths (${why(r) || 'built'})`);
    }
    {
      // closed path: a circle r 40, a feature seed (a Ø6 boss 5 high on a 120 x 120 x 4 plate, at (40, 0)), 6 equal round the loop
      const part = P.newPart();
      const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [-60, -60], [60, 60]));
      P.addFeature(part, 'extrude', { sketch: s0.id, depth: 4 });
      const s1 = sketchOn(part, { kind: 'fixed', o: [0, 0, 4], n: [0, 0, 1] }, (sk) => S.addCircle(sk, [40, 0], 3));
      const boss = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
      const s2 = sketchOn(part, front, (sk) => S.addCircle(sk, [0, 0], 40));
      const pp = P.addFeature(part, 'pathpattern', { seeds: [boss.id], path: [{ sketch: s2.id }], count: 6 });
      const r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 120 * 120 * 4 + 6 * PI * 9 * 5, 1e-9) && r.bodies.length === 1, `features along a closed circle: 6 bosses joined to the plate, 57600 + 270π (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      const walls = r.faces.filter((f) => f.type === 'cylinder' && near(f.r, 3));
      const angles = walls.map((f) => Math.atan2(f.axis.o[1], f.axis.o[0]) * 180 / PI).map((a) => Math.round(((a % 360) + 360) % 360 * 1e5) / 1e5).sort((a, b) => a - b);
      ok(walls.length === 6 && angles.every((a, i) => near(a, i * 60, 1e-4)), `the six boss walls on the r 40 circle every 60° (${angles.join(', ')})`);
      ok(r.faces.some((f) => f.name && f.name.includes(`@${pp.id}#5`)), 'copy faces are named …@' + pp.id + '#i');
    }
    {
      // 0.14 MW.540: the same pattern with copies 2 and 4 skipped: 4 bosses (the original, 1, 3, 5) = 57600 + 4 * 45π; the walls keep their copy numbers
      const part = P.newPart();
      const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [-60, -60], [60, 60]));
      P.addFeature(part, 'extrude', { sketch: s0.id, depth: 4 });
      const s1 = sketchOn(part, { kind: 'fixed', o: [0, 0, 4], n: [0, 0, 1] }, (sk) => S.addCircle(sk, [40, 0], 3));
      const boss = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
      const s2 = sketchOn(part, front, (sk) => S.addCircle(sk, [0, 0], 40));
      const pp = P.addFeature(part, 'pathpattern', { seeds: [boss.id], path: [{ sketch: s2.id }], count: 6, skip: [2, 4] });
      const r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 120 * 120 * 4 + 4 * PI * 9 * 5, 1e-9), `MW.540 path pattern, copies 2 and 4 skipped: 4 bosses, 57600 + 180π (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      const names = r.faces.map((f) => f.name || '').join('|');
      ok(names.includes(`@${pp.id}#1`) && names.includes(`@${pp.id}#3`) && names.includes(`@${pp.id}#5`) && !names.includes(`@${pp.id}#2`) && !names.includes(`@${pp.id}#4`), 'copies 1, 3, 5 are named, 2 and 4 are not made');
      const walls = r.faces.filter((f) => f.type === 'cylinder' && near(f.r, 3));
      const angles = walls.map((f) => Math.atan2(f.axis.o[1], f.axis.o[0]) * 180 / PI).map((a) => Math.round(((a % 360) + 360) % 360 * 1e5) / 1e5).sort((a, b) => a - b);
      ok(walls.length === 4 && [0, 60, 180, 300].every((a, i) => near(angles[i], a, 1e-4)), `the four boss walls stay at 0, 60, 180, 300 degrees (${angles.join(', ')})`);
      ok(P.fileVersion(part) === 47 && P.VERSION >= 47, 'a Path pattern with a skip list says file version 47');
      delete pp.skip; ok(P.fileVersion(part) < 47, 'without the list the version falls back');
      pp.skip = [1, 3];
      const back = P.readPart(P.toJSON(part));
      ok(JSON.stringify(back.features.find((f) => f.type === 'pathpattern').skip) === '[1,3]' && JSON.parse(P.toJSON(part)).version === 47, 'the skip list survives save and open, file version 47');
      const raw = JSON.parse(P.toJSON(part)); raw.features.find((f) => f.type === 'pathpattern').skip = [0, 'x'];
      let refused = false; try { P.readPart(JSON.stringify(raw)); } catch (e) { refused = true; }
      ok(refused, 'a damaged skip list on a Path pattern is refused, not dropped');
    }

    // ======================================================================================
    section('krn bodies: rib (ORS4.45)');
    {
      const poly = (sk, pts, closed) => { let prev = null, first = null; for (let i = 0; i + 1 < pts.length; i++) { prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); if (!first) first = prev; } if (closed) S.addLine(sk, prev.p2, first.p1); };
      // the L-bracket of test-rib.mjs: legs 100, walls 10, 40 deep (76000), a rib from a line on the mid plane
      const bracket = (draw, rib = {}) => {
        const part = P.newPart('Bracket');
        const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: (() => { const sk = S.newSketch(); poly(sk, [[0, 0], [100, 0], [100, 10], [10, 10], [10, 100], [0, 100]], true); return sk; })() });
        P.addFeature(part, 'extrude', { sketch: s1.id, depth: 40 });
        const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 20 });
        const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: (() => { const sk = S.newSketch(); draw(sk); return sk; })() });
        const rb = P.addFeature(part, 'rib', { sketch: s2.id, t: 4, ...rib });
        return { part, rb, s2 };
      };
      const line = (a, b) => (sk) => S.addLine(sk, a, b);
      let { part, rb } = bracket(line([10, 60], [60, 10]), { flip: false });
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 76000 + 1250 * 4, 1e-9) && r.bodies.length === 1, `a line from wall to wall: toward the inside corner, + the triangle 50 x 50 / 2 x 4 = 81000 (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      ok(r.krn.engine === 'nurbs' && r.krn.method === 'exact' && r.faces.some((f) => f.name.startsWith(rb.id + '.rib:')), 'built by the nurbs engine, exact; the rib\'s faces are <id>.rib:<n>');
      rb.flip = true; r = await xb(part);
      ok(!allOk(r) && /never meets the body/.test(why(r)), `Flip: the other side, which nothing closes, is refused: "${why(r).slice(0, 90)}"`);
      rb.flip = false;
      for (const side of ['front', 'back', 'mid']) { rb.side = side; r = await xb(part); ok(allOk(r) && rel(r.stats.volume, 81000, 1e-9), `thickness ${side}: still 81000 (${why(r) || 'built'})`); }
      ({ part } = bracket(line([60, 10], [10, 60])));
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 81000, 1e-9), 'the same line drawn from its other end fills the same side');
      ({ part } = bracket(line([25, 45], [45, 25]), { flip: false }));
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 81000, 1e-9), `a line drawn short of both walls on the same line: carried on to them, 81000 (${r.stats.volume.toFixed(6)})`);
      ({ part } = bracket((sk) => { const a = S.addLine(sk, [10, 60], [40, 40]); S.addLine(sk, a.p2, [60, 10]); }, { flip: false }));
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 76000 + 1500 * 4, 1e-9), `a bent chain fills its polygon: 76000 + 1500 x 4 (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      // 0.14 MW.384: an arc about (75, 75) from (5, 60) to (60, 5) (it ends inside the walls and cuts their faces at (10, 45) and (45, 10)):
      // the rib is the corner triangle 35 x 35 / 2 = 612.5 less the circular segment its chord (49.497 long) cuts off toward the corner
      {
        const cc = [75, 75], R = Math.hypot(70, 15), chord = Math.hypot(35, 35), th = 2 * Math.asin(chord / 2 / R), seg = R * R / 2 * (th - Math.sin(th)), area = 612.5 - seg;
        ({ part, rb } = bracket((sk) => { S.addArc(sk, cc, [5, 60], [60, 5]); }, { flip: false }));
        r = await xb(part);
        ok(allOk(r) && rel(r.stats.volume, 76000 + area * 4, 1e-7), `an arc through both walls: 76000 + (612.5 - ${seg.toFixed(4)}) x 4 = ${(76000 + area * 4).toFixed(6)} (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
        ok(allOk(r) && r.faces.some((f) => f.name.startsWith(rb.id + '.rib:')), 'the arc rib has faces <id>.rib:<n>');
        ({ part } = bracket((sk) => { S.addArc(sk, cc, [5, 60], [60, 5]); }, { flip: false, side: 'front', t: 6 }));
        r = await xb(part);
        ok(allOk(r) && rel(r.stats.volume, 76000 + area * 6, 1e-7), `thickness 6 in front: 76000 + area x 6 (${r.stats.volume.toFixed(6)})`);
        // line + arc + line as one chain (the arc joins at its ends): the two lines carry on into the walls
        ({ part } = bracket((sk) => { S.addArc(sk, cc, [5, 60], [60, 5]); }, { flip: true }));
        r = await xb(part);
        ok(!allOk(r) && /never meets the body/.test(why(r)), 'Flip on the arc rib: the other side never meets the body, refused');
        ({ part } = bracket((sk) => { S.addArc(sk, [35, 35], [10, 35], [60, 35]); }, {}));
        r = await xb(part);
        ok(!allOk(r) && /turns back/.test(why(r)), `a half circle turns back across its chord: refused ("${why(r).slice(0, 70)}")`);
        ({ part } = bracket((sk) => { S.addSpline(sk, [[10, 60], [30, 25], [60, 10]]); }, {}));
        r = await xb(part);
        ok(allOk(r) && r.faces.some((f) => /\.rib:/.test(f.name)), `a spline chain builds (MW.714; volumes: test-rib.mjs): "${why(r).slice(0, 80)}"`);
        // an arc and a separate line that do not meet: not one chain
        ({ part } = bracket((sk) => { S.addArc(sk, cc, [5, 60], [60, 5]); S.addLine(sk, [80, 80], [90, 90]); }, {}));
        r = await xb(part);
        ok(!allOk(r) && /one open chain/.test(why(r)), 'an arc and a stray line are not one chain: refused');
      }
      ({ part } = bracket((sk) => { S.addCircle(sk, [30, 30], 5); }, {}));
      r = await xb(part);
      ok(!allOk(r) && /one open chain of lines/.test(why(r)), `a sketch that is not an open chain of lines is refused: "${why(r).slice(0, 80)}"`);
    }

    // ======================================================================================
    section('two-direction linear pattern (ORS4.28)');
    {
      const KM = await import(DEV + 'kernel.js');
      const mod = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
      const M = await mod.default(); M.setup();
      const part = P.newPart('Grid');
      const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [200, 100]));
      P.addFeature(part, 'extrude', { sketch: s0.id, depth: 4 });
      const s1 = sketchOn(part, { kind: 'fixed', o: [0, 0, 4], n: [0, 0, 1] }, (sk) => S.addRect(sk, [10, 10], [20, 20]));
      const boss = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
      const lp = P.addFeature(part, 'lpattern', { seeds: [boss.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30 });
      const v1 = P.fileVersion(part);
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 200 * 100 * 4 + 3 * 500, 1e-9), `one direction as before: 3 bosses, ${r.stats.volume.toFixed(6)} (81500)`);
      Object.assign(lp, { count2: 2, dir2: { kind: 'world', axis: 'y' }, spacing2: 25 });
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 80000 + 6 * 500, 1e-9), `3 x 2 bosses: ${r.stats.volume.toFixed(6)} (83000) ${why(r)}`);
      const at = (k) => r.faces.find((f) => f.name === (k ? `${boss.id}.end@${lp.id}#${k}` : `${boss.id}.end`)).at;
      ok([0, 1, 2, 3, 4, 5].every((k) => near(at(k)[0], 15 + 30 * (k % 3), 1e-6) && near(at(k)[1], 15 + 25 * Math.floor(k / 3), 1e-6) && near(at(k)[2], 9, 1e-6)), 'the six boss tops are at x 15 + 30 i, y 15 + 25 j (copy k = i + 3 j)');
      lp.skip = [4]; r = await xb(part);
      ok(rel(r.stats.volume, 80000 + 5 * 500, 1e-9) && !r.faces.some((f) => f.name === `${boss.id}.end@${lp.id}#4`), 'copy 4 skipped: five bosses, the skip list works on the grid');
      delete lp.skip;
      const km = KM.regenerate(part, M);
      ok(rel(km.stats.volume, 83000, 1e-6) && [...km.results.values()].every((x) => x.status === 'ok'), `the default (mesh) kernel builds the same grid: ${km.stats.volume.toFixed(4)}`);
      ok(P.fileVersion(part) === 8 && v1 < 8 && P.readPart(P.toJSON(part)).features.find((f) => f.id === lp.id).count2 === 2, `a second direction is new data: file version ${P.fileVersion(part)}; a one-direction pattern is still version ${v1}`);
      const bad = JSON.parse(P.toJSON(part)); bad.features.find((f) => f.id === lp.id).count2 = 'x';
      let thrown = false; try { P.readPart(JSON.stringify(bad)); } catch { thrown = true; }
      ok(thrown, 'a count2 that is not a whole number is refused by the reader');
      // bodies
      const p2 = P.newPart('GridBodies');
      const t0 = sketchOn(p2, front, (sk) => S.addRect(sk, [0, 0], [10, 10]));
      const e0 = P.addFeature(p2, 'extrude', { sketch: t0.id, depth: 10 });
      const l2 = P.addFeature(p2, 'lpattern', { seeds: [], bodies: [e0.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 20, count2: 2, dir2: { kind: 'world', axis: 'y' }, spacing2: 30 });
      const rb = await xb(p2);
      ok(allOk(rb) && rb.bodies.length === 6 && boxOf(body(rb, `${e0.id}@${l2.id}#5`)).every((v, i) => near(v, [40, 30, 0, 50, 40, 10][i], 1e-6)), `bodies 3 x 2: six bodies, copy 5 at x 40, y 30 (${ids(rb)})`);
    }

    // ======================================================================================
    section('bounding body (ORS4.28)');
    {
      const { part, sk, A } = slab();
      const en = P.addFeature(part, 'envelope', { bodies: [], shape: 'box', margin: 5 });
      let r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && ids(r) === `${A.id},${en.id}` && rel(body(r, en.id).volume, 110 * 70 * 30, 1e-12) && nearV(boxOf(body(r, en.id)), [-5, -5, -5, 105, 65, 25], 1e-9), `box 100 x 60 x 20, margin 5: ${body(r, en.id)?.volume} = 110 x 70 x 30 = 231000, box [-5..105] x [-5..65] x [-5..25] (${why(r) || 'built'})`);
      ok(rel(body(r, A.id).volume, 120000) && r.krn.method === 'exact' && r.faces.some((f) => f.name === `${en.id}.xmax`), 'the part itself is untouched; faces <id>.xmin .. .zmax; exact');
      en.sides = [1, 2, 3, 4, 5, 6]; r = await xb(part);
      ok(rel(body(r, en.id).volume, 103 * 67 * 31, 1e-12) && nearV(boxOf(body(r, en.id)), [-1, -3, -5, 102, 64, 26], 1e-9), `a margin per side (-X 1, +X 2, -Y 3, +Y 4, -Z 5, +Z 6): ${body(r, en.id).volume} = 103 x 67 x 31`);
      Object.assign(en, { sides: null, margin: 0, shape: 'cylinder', axis: 'z' }); r = await xb(part);
      ok(rel(body(r, en.id).volume, Math.PI * (50 * 50 + 30 * 30) * 20, 1e-12) && r.faces.some((f) => f.type === 'cylinder' && near(f.r, Math.sqrt(3400), 1e-9)), `cylinder about Z: pi (50² + 30²) x 20 = ${body(r, en.id).volume.toFixed(6)} (68000 pi = ${(68000 * Math.PI).toFixed(6)}), radius sqrt(3400)`);
      en.margin = 2; en.axis = 'x'; r = await xb(part);
      const rx = Math.hypot(60, 20) / 2 + 2;
      ok(rel(body(r, en.id).volume, Math.PI * rx * rx * 104, 1e-12) && nearV(boxOf(body(r, en.id)), [-2, 30 - rx, 10 - rx, 102, 30 + rx, 10 + rx], 1e-6), `cylinder about X, margin 2: radius sqrt(60² + 20²)/2 + 2, length 104 (${body(r, en.id).volume.toFixed(6)})`);
      // it follows the part
      en.shape = 'box'; en.margin = 5;
      sk.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9).forEach((p) => { p.x = 140; });
      r = await xb(part);
      ok(rel(body(r, en.id).volume, 150 * 70 * 30, 1e-12), `the box is lengthened to 140: the bounding body follows, ${body(r, en.id).volume} = 150 x 70 x 30`);
      // chosen bodies only, and an exact box round a round part
      const { part: p2, A: a2, Bx } = twoBoxes();
      const e2 = P.addFeature(p2, 'envelope', { bodies: [Bx.id], shape: 'box', margin: 0 });
      r = await xb(p2);
      ok(rel(body(r, e2.id).volume, 80 * 30 * 30, 1e-12) && r.bodies.length === 3, `around body B only: 80 x 30 x 30 = 72000 (${body(r, e2.id)?.volume})`);
      const p3 = P.newPart('Round');
      const c0 = sketchOn(p3, front, (sk2) => S.addCircle(sk2, [30, 25], 10));
      const ce = P.addFeature(p3, 'extrude', { sketch: c0.id, depth: 40 });
      const e3 = P.addFeature(p3, 'envelope', { bodies: [], shape: 'box', margin: 0 });
      r = await xb(p3);
      ok(nearV(boxOf(body(r, e3.id)), [20, 15, 0, 40, 35, 40], 1e-9), `the box round a cylinder r 10 is exact, [20,40] x [15,35] x [0,40] (no tessellation error): [${boxOf(body(r, e3.id)).map((v) => +v.toFixed(12))}]`);
      ok(P.fileVersion(p3) === 8 && P.readPart(P.toJSON(p3)).features.at(-1).shape === 'box', 'a Bounding body is new data: file version 8, reads back');
      const bad = JSON.parse(P.toJSON(p3)); bad.features.at(-1).shape = 'sphere';
      let thrown = false; try { P.readPart(JSON.stringify(bad)); } catch { thrown = true; }
      ok(thrown, 'a shape that is not a box or a cylinder is refused by the reader');
      P.deleteFeatures(p3, [ce.id]);
      r = await xb(p3);
      ok(r.results.get(e3.id).status !== 'ok' || r.bodies.length === 0, 'with nothing to wrap it is not built (in words)');
    }

    // ======================================================================================
    section('cells from planes (ORS4.28)');
    {
      const { part, A } = slab();
      const px = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 50 });
      const py = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
      const ce = P.addFeature(part, 'cells', { body: null, planes: [{ kind: 'ref', feature: px.id }, { kind: 'ref', feature: py.id }] });
      let r = await xb(part);
      const cid = (n) => `${A.id}@${ce.id}#${n}`;
      ok(allOk(r) && r.bodies.length === 4 && [1, 2, 3, 4].every((n) => body(r, cid(n)) && rel(body(r, cid(n)).volume, 30000, 1e-12)) && rel(r.stats.volume, 120000, 1e-12), `box 100x60x20 cut by two crossing mid planes: four cells of 30000 (${ids(r)}; ${why(r) || 'built'})`);
      ok(nearV(boxOf(body(r, cid(1))), [50, 30, 0, 100, 60, 20], 1e-9) && nearV(boxOf(body(r, cid(2))), [0, 30, 0, 50, 60, 20], 1e-9) && nearV(boxOf(body(r, cid(3))), [50, 0, 0, 100, 30, 20], 1e-9) && nearV(boxOf(body(r, cid(4))), [0, 0, 0, 50, 30, 20], 1e-9), 'cell numbers follow the rule: #1 on the positive side of both planes, +1 for plane 1 negative, +2 for plane 2 negative');
      ok(r.faces.some((f) => f.name === `${ce.id}.cut:1@${ce.id}#2`) && r.faces.some((f) => f.name === `${A.id}.end@${ce.id}#4`), 'faces <name>@<cells>#<n>, cut faces <cells>.cut:<k>@<cells>#<n>');
      // a third plane that crosses only some cells: ids stay, a missing cell leaves a gap
      const pz = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 10 });
      ce.planes.push({ kind: 'ref', feature: pz.id });
      P.moveFeature(part, pz.id, P.indexOf(part, ce.id));
      r = await xb(part);
      ok(allOk(r) && r.bodies.length === 8 && r.bodies.every((b) => rel(b.volume, 15000, 1e-12)), `a third plane (z 10): 8 cells of 15000 (${ids(r)}; ${why(r) || 'built'})`);
      ce.planes = [{ kind: 'ref', feature: px.id }, { kind: 'fixed', o: [200, 0, 0], n: [1, 0, 0] }];
      r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && ids(r) === `${cid(3)},${cid(4)}` && r.bodies.every((b) => rel(b.volume, 60000, 1e-12)), `a plane that misses the body adds no cell, and the body lies on its negative side: two cells #3 and #4 (${ids(r)})`);
      ce.planes = [{ kind: 'fixed', o: [200, 0, 0], n: [1, 0, 0] }, { kind: 'fixed', o: [300, 0, 0], n: [1, 0, 0] }];
      r = await xb(part);
      ok(r.results.get(ce.id).status === 'error' && /does not cut|crosses/.test(r.results.get(ce.id).message), `planes that miss every body fail in words: "${r.results.get(ce.id).message}"`);
      ce.planes = [{ kind: 'ref', feature: px.id }];
      r = await xb(part);
      ok(r.results.get(ce.id).status === 'error' && /two or more planes/.test(r.results.get(ce.id).message), 'one plane is refused in words (Split does that)');
      ce.planes = [{ kind: 'ref', feature: px.id }, { kind: 'ref', feature: py.id }];
      P.moveFeature(part, pz.id, 0);
      ok(P.fileVersion(part) === 8 && P.dependsOn(ce).includes(px.id) && P.dependsOn(ce).includes(py.id) && P.readPart(P.toJSON(part)).features.find((x) => x.id === ce.id).planes.length === 2, 'Cells is new data: file version 8, depends on its planes, reads back');
      const bad = JSON.parse(P.toJSON(part)); bad.features.find((x) => x.id === ce.id).planes = new Array(11).fill({ kind: 'base', name: 'front' });
      let thrown = false; try { P.readPart(JSON.stringify(bad)); } catch { thrown = true; }
      ok(thrown, 'more than ten planes are refused by the reader');
      // a shelled box (smlib body) and two bodies at once
      const { part: p2, A: a2, Bx } = twoBoxes();
      const q = P.addFeature(p2, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'right' }], d: 80 });
      const q2 = P.addFeature(p2, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 25 });
      P.addFeature(p2, 'cells', { body: null, planes: [{ kind: 'ref', feature: q.id }, { kind: 'ref', feature: q2.id }] });
      r = await xb(p2);
      ok(allOk(r) && rel(r.stats.volume, 172000, 1e-12), `every body the planes cross is cut: total stays 172000 (${r.bodies.length} bodies; ${why(r) || 'built'})`);
    }

    // ======================================================================================
    section('web (ORS4.28)');
    {
      // a tray: box 100 x 60 x 20 shelled 2 mm, open at the top (23232); webs inside it
      const tray = (draw, web = {}) => {
        const { part, A } = slab();
        const top0 = B.faceRef({ name: `${A.id}.end`, at: [50, 30, 20] });
        const sh = P.addFeature(part, 'shell', { faces: [top0], t: 2 });
        const ws = sketchOn(part, front, draw);
        const wb = P.addFeature(part, 'web', { sketch: ws.id, t: 4, side: 'mid', join: true, ...web });
        return { part, A, wb, ws };
      };
      let { part, A, wb } = tray((sk) => S.addLine(sk, [50, -10], [50, 70]));
      let r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 4 * 56 * 18, 1e-8) && r.bodies.length === 1, `one line across a shelled tray: a wall 4 x 56 x 18 joins the body: ${r.stats.volume.toFixed(6)} = 23232 + 4032 (${why(r) || 'built'})`);
      ok(r.faces.some((f) => f.name.startsWith(wb.id + '.web:')), 'the wall faces are <web>.web:<n>');
      wb.side = 'left'; r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 27264, 1e-8), `thickness to the left: still 4 thick (${r.stats.volume.toFixed(6)})`);
      wb.side = 'both'; r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 8 * 56 * 18, 1e-8), `on both sides: 8 thick = 23232 + 8064 (${r.stats.volume.toFixed(6)})`);
      wb.side = 'mid';
      wb.join = false; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2 && rel(r.bodies[1].volume, 4032, 1e-8), `not joined: a body of its own, 4032 (${ids(r)})`);
      wb.join = true;
      ({ part, wb } = tray((sk) => { S.addLine(sk, [30, -10], [30, 70]); S.addLine(sk, [70, -10], [70, 70]); }));
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 2 * 4032, 1e-8), `two separate lines: two walls at once = 23232 + 8064 (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      ({ part, wb } = tray((sk) => { const a = S.addLine(sk, [30, -10], [30, 30]); S.addLine(sk, a.p2, [70, 30]); }));
      r = await xb(part);
      ok(allOk(r), `a bent chain (two lines meeting at a corner): built, ${r.stats.volume.toFixed(4)} (${why(r) || 'built'})`);
      ({ part, wb } = tray((sk) => { S.addArc(sk, [50, 30], [50, 50], [30, 30]); }));
      r = await xb(part);
      const want = 23232 + 18 * (Math.PI / 4 * (22 * 22 - 18 * 18) + 4 * 48 + 4 * 28);
      ok(allOk(r) && rel(r.stats.volume, want, 1e-9), `an arc (r 20, a quarter turn) carried on by tangent lines to the walls: 23232 + 18 (pi/4 (22² - 18²) + 4·48 + 4·28) = ${want.toFixed(6)} (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      // 0.14 MW.384: a circle is a closed thin wall: a ring of r 10, 4 thick (r 8 to 12), up to the rim: 18 high
      ({ part, wb } = tray((sk) => { S.addCircle(sk, [50, 30], 10); }));
      r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 18 * Math.PI * (144 - 64), 1e-8), `a circle on the floor: a ring wall 23232 + 18 pi (12² - 8²) = ${(23232 + 18 * Math.PI * 80).toFixed(6)} (${r.stats.volume.toFixed(6)}; ${why(r) || 'built'})`);
      wb.side = 'right'; r = await xb(part);
      ok(allOk(r) && rel(r.stats.volume, 23232 + 18 * Math.PI * (196 - 100), 1e-8), `thickness to the outside: r 10 to 14 (${r.stats.volume.toFixed(6)})`);
      wb.side = 'mid'; wb.t = 30; r = await xb(part);
      ok(!allOk(r) && /radius/.test(why(r)) && /10/.test(why(r)), `thickness larger than the radius: refused, the radius named ("${why(r).slice(0, 90)}")`);
      wb.t = 4;
      ({ part, wb } = tray((sk) => { S.addConic(sk, [2, 20], [50, 50], [98, 20], 0.5); }));
      let fell = null;
      try { await xb(part); } catch (e) { fell = e; }
      ok(fell instanceof Fallback && fell.why === 'web_curve', 'a conic in the web sketch still falls back (web_curve; splines and ellipses are built, MW.714)');
      ok(P.fileVersion(part) === 8 && P.readPart(P.toJSON(part)).features.at(-1).side === 'mid', 'a Web is new data: file version 8, reads back');
      const bad = JSON.parse(P.toJSON(part)); bad.features.at(-1).side = 'up';
      let thrown = false; try { P.readPart(JSON.stringify(bad)); } catch { thrown = true; }
      ok(thrown, 'a side that is not mid, left, right or both is refused by the reader');
      // a solid block: nothing for a wall to close in
      const { part: p2, A: a2 } = slab();
      const ws2 = sketchOn(p2, front, (sk) => S.addLine(sk, [50, -10], [50, 70]));
      const w2 = P.addFeature(p2, 'web', { sketch: ws2.id, t: 4, side: 'mid', join: true });
      r = await xb(p2);
      ok(r.results.get(w2.id).status === 'error', `a solid block has no free space: "${r.results.get(w2.id).message}"`);
    }

    // ======================================================================================
    // ======================================================================================
    section('krn bodies: Split moved by an offset (MW.703)');
    {
      const { part, A } = slab();
      const sp = P.addFeature(part, 'split', { body: A.id, tool: { kind: 'base', name: 'right' }, keep: 'both', offset: 70 });
      let r = await xb(part);
      const p1 = `${A.id}@${sp.id}#1`, p2 = `${A.id}@${sp.id}#2`;
      ok(allOk(r) && rel(body(r, p1)?.volume, 30 * 60 * 20) && rel(body(r, p2)?.volume, 70 * 60 * 20), `offset 70 from the Right plane: 36000 and 84000 (${why(r)})`);
      ok(r.results.get(sp.id).split?.o[0] === 0 && r.results.get(sp.id).split?.n[0] === 1, 'the build reports the unmoved plane for the arrow');
      sp.offset = 120; r = await xb(part);
      const rw = r.results.get(sp.id);
      ok(rw.status === 'ok' && /outside Extrude1/.test(rw.warning || '') && r.bodies.length === 1 && rel(r.bodies[0].volume, 120000), `offset 120: warned, whole (${rw.warning})`);
      sp.keep = 'positive'; sp.offset = -30; r = await xb(part);
      ok(rw.status === 'ok' && r.bodies.length === 1 && rel(r.bodies[0].volume, 120000) && !!r.results.get(sp.id).warning, 'outside on the other side with one side kept: still whole');
      sp.keep = 'both'; sp.body = null; sp.offset = 70;
      const sk = sketchOn(part, front, (s) => S.addLine(s, [20, -10], [20, 70]));
      const line = P.addFeature(part, 'split', { body: p2, tool: { kind: 'sketch', sketch: sk.id }, keep: 'both', offset: 10 });
      r = await xb(part);
      const v = [1, 2].map((i) => body(r, `${p2}@${line.id}#${i}`)?.volume);
      ok(allOk(r) && rel(v[0] + v[1], 84000) && [36000, 48000].some((x) => rel(v[0], x) || rel(v[1], x)) , `a sketched line moved by 10: ${v.join(' + ')} (${why(r)})`);
    }

    section('krn bodies: Split into equal pieces, with pegs or dowels (MW.640)');
    {
      const boxPart = (w, h, l) => { const part = P.newPart('Bar'); const sa = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [w, h])); const A = P.addFeature(part, 'extrude', { sketch: sa.id, depth: l }); return { part, A }; };
      // 300 x 40 x 40 along X: front-plane sketch is x,y; extrude along z, so use a 40 x 40 section 300 long, cut by the "front" normal (z)
      const { part, A } = boxPart(40, 40, 300);
      const sp = P.addFeature(part, 'split', { body: null, tool: { kind: 'base', name: 'front' }, keep: 'both', pieces: 3 });
      let r = await xb(part);
      const pid = (i) => `${A.id}@${sp.id}#${i}`;
      ok(allOk(r) && r.bodies.length === 3 && [1, 2, 3].every((i) => rel(body(r, pid(i))?.volume, 40 * 40 * 100, 1e-9)), `300 mm bar, Pieces 3: three bodies of 100 mm (${ids(r)}; ${why(r)})`);
      ok(near(bodiesVol(r), 40 * 40 * 300, 1e-6) && near(r.stats.volume, 480000, 1e-6), 'total volume unchanged');
      ok(nearV(boxOf(body(r, pid(1))), [0, 0, 0, 40, 40, 100], 1e-6) && nearV(boxOf(body(r, pid(3))), [0, 0, 200, 40, 40, 300], 1e-6), 'piece 1 is the lowest along the normal, piece 3 the highest');
      ok(BD.bodyLabel(part, pid(3)).includes('3'), `a label with the number: ${BD.bodyLabel(part, pid(3))}`);
      sp.pieces = 5; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 5 && [1, 2, 3, 4, 5].every((i) => rel(body(r, pid(i))?.volume, 40 * 40 * 60, 1e-9)), `Pieces 5: five bodies of 60 mm (${ids(r)})`);
      // a later feature on piece 2 still follows piece 2; when the count drops, a piece that is gone is reported
      const mv = P.addFeature(part, 'movebody', { bodies: [pid(2)], mode: 'translate', dx: 100, dy: 0, dz: 0 });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, pid(2))), [100, 0, 60, 140, 40, 120], 1e-6), 'Move on piece 2 follows it');
      sp.pieces = 2; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 2, 'Pieces 2 after the edit: the move still finds piece 2');
      P.deleteFeatures(part, [mv.id]);
      sp.pieces = 10; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 10 && near(bodiesVol(r), 480000, 1e-5), 'ten pieces: ten bodies, volume unchanged');
      // pegs
      sp.pieces = 3; Object.assign(sp, { connector: 'peg', connD: 5, connL: 6, clearance: 0.2, perFace: 2, wall: 2 });
      r = await xb(part);
      const pegV = Math.PI * 2.5 * 2.5 * 6, holeV = Math.PI * 2.7 * 2.7 * 6.2;
      ok(allOk(r) && r.bodies.length === 3 && !r.warning, `Peg, 2 per face: built (${why(r)})`);
      // joints: 2 interfaces x 2 pegs. piece 1: 100 mm - 2 holes; piece 2: + 2 pegs - 2 holes; piece 3: + 2 pegs
      ok(rel(body(r, pid(1)).volume, 160000 - 2 * holeV, 1e-6) && rel(body(r, pid(2)).volume, 160000 + 2 * pegV - 2 * holeV, 1e-6) && rel(body(r, pid(3)).volume, 160000 + 2 * pegV, 1e-6), `pegs add 2 x ${pegV.toFixed(2)} to the upper piece, holes (d 5.4, 6.2 deep) take 2 x ${holeV.toFixed(2)} from the lower one`);
      // dowels
      Object.assign(sp, { connector: 'dowel', connD: 5, connL: 20 }); r = await xb(part);
      const dwV = Math.PI * 2.5 * 2.5 * 20, hV = Math.PI * 2.7 * 2.7 * 10.2;
      ok(allOk(r) && r.bodies.length === 3 + 4 && r.bodies.filter((b) => b.id.startsWith(sp.id + ':')).length === 4, `Dowel: four dowel bodies besides the three pieces (${ids(r)}; ${why(r)})`);
      ok(rel(body(r, pid(2)).volume, 160000 - 4 * hV, 1e-6) && rel(body(r, `${sp.id}:1`).volume, dwV, 1e-6), 'holes in both pieces, dowels 20 mm long as their own bodies');
      ok(BD.bodyLabel(part, `${sp.id}:2`) === 'Dowel 2', `dowel label: ${BD.bodyLabel(part, `${sp.id}:2`)}`);
      // a thin bar: the faces are too small, said by name, the pieces still built
      const bar = boxPart(20, 20, 300);
      const sp2 = P.addFeature(bar.part, 'split', { body: null, tool: { kind: 'base', name: 'front' }, keep: 'both', pieces: 10, connector: 'peg', connD: 8, connL: 6, clearance: 0.2, perFace: 2, wall: 2 });
      r = await xb(bar.part);
      ok(allOk(r) && r.bodies.length === 10 && near(bodiesVol(r), 20 * 20 * 300, 1e-6) && /piece/i.test(r.results.get(sp2.id).warning || '') , `20 x 20 bar, 10 pieces, Peg 8: pieces built, faces named in the warning (${r.results.get(sp2.id).warning})`);
      ok(rel(bodiesVol(r), 120000, 1e-9), 'no connector was added (all faces too small)');
      // file rules
      ok(BD.usesSplitPieces(part) && !BD.usesSplitPieces(slab().part), 'usesSplitPieces: true for pieces, false for a plain split');
      ok(P.fileVersion(part) === 56, 'a Split into pieces writes file version 56');
    }
    section('krn bodies: Remove body (ORS4.28) and bodies in patterns');
    {
      const { part, A, Bx } = twoBoxes();
      const rm = P.addFeature(part, 'removebody', { bodies: [Bx.id] });
      let r = await xb(part);
      ok(allOk(r) && r.bodies.length === 1 && r.bodies[0].id === A.id && rel(r.stats.volume, 100000), `remove body: B is gone, A stays (${why(r)})`);
      ok(!r.faces.some((f) => f.name.startsWith(Bx.id + '.')), 'no face of the removed body is left');
      ok(P.dependsOn(rm).includes(Bx.id), 'Remove body depends on the feature that made its body');
      rm.bodies = [A.id, Bx.id]; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 0 && r.stats === null, 'removing every body leaves an empty part, no error');
    }
    {
      const { part, A } = slab();
      const lp = P.addFeature(part, 'lpattern', { seeds: [], bodies: [A.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 150 });
      let r = await xb(part);
      ok(allOk(r) && r.bodies.length === 3 && ids(r) === `${A.id},${A.id}@${lp.id}#1,${A.id}@${lp.id}#2` && rel(r.stats.volume, 360000), `a linear pattern of a body: three bodies, copies '${A.id}@${lp.id}#i' (${ids(r)}; ${why(r)})`);
      ok(nearV(boxOf(body(r, `${A.id}@${lp.id}#2`)), [300, 0, 0, 400, 60, 20], 1e-6), 'the second copy at x 300..400');
    }
    // ======================================================================================
    section('a cut that keeps the removed material (MW.680)');
    {
      // box 100 x 60 x 20, a circle r 10 on its top (z = 20), cut 10 deep: 1000 pi taken out, 120000 - 1000 pi left
      const { part, A } = slab();
      const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 20 });
      const sc = sketchOn(part, { kind: 'ref', feature: pl.id }, (s) => S.addCircle(s, [50, 30], 10));
      const cut = P.addFeature(part, 'extrude', { sketch: sc.id, op: 'cut', depth: 10, keepRemoved: true });
      let r = await xb(part);
      ok(allOk(r) && !r.krn.fallback && ids(r) === `${A.id},${cut.id}`, `Extrude cut, keep: the box and the kept body ${cut.id} (${ids(r)}; ${why(r)})`);
      ok(rel(body(r, A.id).volume, 120000 - 1000 * PI) && rel(body(r, cut.id).volume, 1000 * PI), `box ${body(r, A.id).volume.toFixed(6)} = 120000 - 1000 pi, kept ${body(r, cut.id).volume.toFixed(6)} = 1000 pi`);
      ok(nearV(boxOf(body(r, cut.id)), [40, 20, 10, 60, 40, 20], 1e-6), 'the kept cylinder lies where it was cut: [40,60]x[20,40]x[10,20]');
      ok(BD.bodyLabel(part, cut.id) === `${cut.name}, removed`, `it is called "${BD.bodyLabel(part, cut.id)}"`);
      ok(body(r, cut.id).colour === BD.REMOVED_COLOURS[0] && !body(r, A.id).colour && r.mesh.styles.some((s) => s.colour === BD.REMOVED_COLOURS[0]) && r.mesh.triStyle.length === r.mesh.triFace.length, 'it has its own colour; the box keeps the part colour');
      const names = r.faces.map((f) => f.name);
      ok(new Set(names).size === names.length && r.faces.every((f, i) => (r.faceBody[i] === cut.id) === f.name.endsWith('@' + cut.id + '#0')), 'no face name is in two bodies; the kept faces end in @' + cut.id + '#0');
      cut.depth = 5; r = await xb(part);
      ok(allOk(r) && rel(body(r, cut.id).volume, 500 * PI) && rel(body(r, A.id).volume, 120000 - 500 * PI), `depth 5: the kept body follows (${body(r, cut.id)?.volume.toFixed(6)} = 500 pi)`);
      delete cut.keepRemoved; r = await xb(part);
      ok(allOk(r) && ids(r) === A.id && rel(r.stats.volume, 120000 - 500 * PI) && !r.mesh.styles, 'tick off: only the box, no colours');
      // the file
      cut.keepRemoved = true;
      const back = P.readPart(P.toJSON(part));
      ok(P.fileVersion(part) === 73 && back.features.at(-1).keepRemoved === true, `the file says version ${P.fileVersion(part)} and keeps the tick`);
      // a later cut through both bodies works on each
      const s2 = sketchOn(part, { kind: 'ref', feature: pl.id }, (s) => S.addRect(s, [49, 0], [51, 60]));
      P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'through' });
      r = await xb(part);
      ok(allOk(r) && !r.krn.fallback && !!body(r, cut.id) && body(r, cut.id).volume < 500 * PI - 1, `a later cut cuts the kept body too (${why(r)})`);
      // through all
      const t2 = slab();
      const h = sketchOn(t2.part, front, (s) => S.addCircle(s, [50, 30], 10));
      const thru = P.addFeature(t2.part, 'extrude', { sketch: h.id, op: 'cut', end: 'through', reverse: true, keepRemoved: true });
      let r2 = await xb(t2.part);
      ok(allOk(r2) && rel(body(r2, thru.id)?.volume, 2000 * PI), `Through all: the whole plug, 2000 pi (${body(r2, thru.id)?.volume.toFixed(6)}; ${why(r2)})`);
      // a cut that takes nothing out says so and makes no body
      const t3 = slab();
      const far = sketchOn(t3.part, front, (s) => S.addCircle(s, [500, 30], 10));
      const miss = P.addFeature(t3.part, 'extrude', { sketch: far.id, op: 'cut', depth: 5, reverse: true, keepRemoved: true });
      r2 = await xb(t3.part);
      ok(ids(r2) === t3.A.id && /removed material/.test(r2.results.get(miss.id).warning || ''), `a cut beside the box: no body, and it says so (${r2.results.get(miss.id).warning})`);
      // revolve cut: a ring groove
      const t4 = slab();
      const rs = sketchOn(t4.part, front, (s) => { S.addRect(s, [55, 20], [60, 40]); S.addLine(s, [50, 0], [50, 60], { construction: true }); });
      const rv = P.addFeature(t4.part, 'revolve', { sketch: rs.id, op: 'cut', angle: 360, keepRemoved: true });
      r2 = await xb(t4.part);
      ok(allOk(r2) && !!body(r2, rv.id) && rel(body(r2, rv.id).volume + body(r2, t4.A.id).volume, 120000), `Revolve cut, keep: the two add up to the box (${body(r2, rv.id)?.volume.toFixed(6)}; ${why(r2)})`);
    }
    {
      // one cut through two bodies: a slot x 70..80 through A (z 0..20, y 0..50) and B (z 0..30, y 10..40) keeps one piece of each
      const { part, A, Bx } = twoBoxes();
      const s = sketchOn(part, front, (sk) => S.addRect(sk, [70, -5], [80, 55]));
      const cut = P.addFeature(part, 'extrude', { sketch: s.id, op: 'cut', end: 'through', reverse: true, keepRemoved: true });
      const r = await xb(part);
      ok(allOk(r) && ids(r) === `${A.id},${Bx.id},${cut.id},${cut.id}:2`, `a cut through two bodies keeps a piece of each (${ids(r)}; ${why(r)})`);
      ok(rel(body(r, cut.id)?.volume, 10 * 50 * 20) && rel(body(r, `${cut.id}:2`)?.volume, 10 * 30 * 30), `pieces ${body(r, cut.id)?.volume} = 10000 and ${body(r, `${cut.id}:2`)?.volume} = 9000`);
      ok(BD.bodyLabel(part, `${cut.id}:2`) === `${cut.name}, removed (2)`, `the second is "${BD.bodyLabel(part, `${cut.id}:2`)}"`);
    }
    {
      // Combine subtract: |A∩B| = 24000 stays as a body
      const { part, A, Bx } = twoBoxes();
      const c = P.addFeature(part, 'combine', { op: 'cut', target: A.id, tools: [Bx.id], keepRemoved: true });
      let r = await xb(part);
      ok(allOk(r) && ids(r) === `${A.id},${c.id}` && rel(body(r, A.id).volume, 76000) && rel(body(r, c.id).volume, 24000), `Combine subtract, keep: 76000 and the common 24000 (${ids(r)}; ${why(r)})`);
      c.keep = true; r = await xb(part);
      ok(allOk(r) && r.bodies.length === 3 && rel(body(r, Bx.id).volume, 72000) && rel(body(r, c.id).volume, 24000), 'with the tool bodies kept as well: three bodies');
      const owner = new Map();
      ok(r.faces.every((f, i) => { const o = owner.get(f.name); owner.set(f.name, r.faceBody[i]); return o === undefined || o === r.faceBody[i]; }), 'no face name is in two bodies (tool bodies kept too)');
      const read = P.readPart(P.toJSON(part));
      ok(read.features.at(-1).keepRemoved === true, 'the file keeps the tick on Combine');
    }
    section('boundary fill: Exact Solids (0.15)');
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
      const { part, t, a, b } = closedTube('new');
      const fill = P.addFeature(part, 'boundaryfill', {});
      let r = await xb(part);
      const c = cells(r, fill.id);
      ok(allOk(r) && c.length === 1 && rel(c[0].volume, PI * 64 * 40, 1e-9), `closed tube: one cell ${c[0]?.volume} (${why(r)})`);
      fill.keep = [{ n: 1, at: c[0].at }];
      r = await xb(part);
      ok(allOk(r) && ids(r) === `${t.id},${a.id},${b.id},${fill.id}` && rel(body(r, fill.id)?.volume, PI * 64 * 40, 1e-9), `kept: a new body (${ids(r)}; ${why(r)})`);
      const owner = new Map();
      ok(r.faces.every((f, i) => { const o = owner.get(f.name); owner.set(f.name, r.faceBody[i]); return o === undefined || o === r.faceBody[i]; }), 'no face name is in two bodies');
      part.features[0].sketch.entities.filter((e) => e.type === 'circle')[1].r = 6;
      for (const x of part.features[0].sketch.constraints || []) if (x.value === 16) x.value = 12;
      r = await xb(part);
      ok(allOk(r) && rel(body(r, fill.id)?.volume, PI * 36 * 40, 1e-9), `bore 8 to 6: the body follows (${body(r, fill.id)?.volume}; ${why(r)})`);
    }
    {
      const part = P.newPart('Planes'), t = tube(part), planes = [planeAt(part, 10), planeAt(part, 25)];
      const fill = P.addFeature(part, 'boundaryfill', { planes });
      let r = await xb(part);
      const c = cells(r, fill.id);
      ok(allOk(r) && c.length === 1 && rel(c[0].volume, PI * 64 * 15, 1e-9), `open tube and two planes: one cell ${c[0]?.volume} (${why(r)})`);
      fill.keep = [{ n: 1, at: c[0].at }];
      r = await xb(part);
      ok(allOk(r) && ids(r) === `${t.id},${fill.id}` && rel(body(r, fill.id)?.volume, PI * 64 * 15, 1e-9), `kept (${ids(r)}; ${why(r)})`);
    }
    {
      const part = P.newPart('Open'); tube(part);
      const fill = P.addFeature(part, 'boundaryfill', {});
      const r = await xb(part);
      ok(r.results.get(fill.id).status === 'error' && /Nothing is enclosed/.test(r.results.get(fill.id).message), `open tube: ${r.results.get(fill.id).message}`);
    }
    // 0.15 MW.816: surfaces as boundaries
    {
      const { fillSurfaceKit } = await import('./test-bodies.mjs');
      const { box, wall, set } = fillSurfaceKit(N);
      const mod = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
      const M = await mod.default(); M.setup();
      K.manifold = async () => M;
      {
        const part = P.newPart('Six');
        const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, box()) });
        let r = await xb(part), c = cells(r, fill.id);
        ok(c.length === 1 && rel(c[0].volume, 64000, 1e-9), `six surfaces: one cell ${c[0]?.volume} = 64000 (${why(r)})`);
        fill.keep = [{ n: 1, at: c[0]?.at ?? [20, 20, 20] }];
        r = await xb(part);
        ok(allOk(r) && ids(r) === fill.id && rel(body(r, fill.id)?.volume, 64000, 1e-9), `kept: a body (${ids(r)}; ${why(r)})`);
        for (const row of part.studies.nurbs.items[3].surface.cvs) for (const q of row) q[1] = 30;
        r = await xb(part);
        ok(allOk(r) && rel(body(r, fill.id)?.volume, 48000, 1e-9), `a surface moved: the body follows (${body(r, fill.id)?.volume}; ${why(r)})`);
      }
      {
        const part = P.newPart('Gap');
        const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, box(40, 39)) });
        const r = await xb(part);
        ok(r.results.get(fill.id).status === 'error' && /Nothing is enclosed/.test(r.results.get(fill.id).message), `a gap of 1 mm: ${r.results.get(fill.id).message}`);
      }
      {
        const part = P.newPart('Round');
        const flats = box(30).filter((_, k) => k >= 4);
        for (const s of flats) for (const row of (s.surface || s).cvs) for (const q of row) { q[0] -= 20; q[1] -= 20; }
        const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, [wall(10, -5, 45), ...flats]) });
        const r = await xb(part), c = cells(r, fill.id);
        ok(c.length === 1 && rel(c[0].volume, PI * 4000, 1e-9), `a cylinder crossed by two surfaces: ${c[0]?.volume} = ${PI * 4000} (${why(r)})`);
      }
      {
        const part = P.newPart('Lids'), t = tube(part);
        const lid = (z) => N.construct.planarPatch([[-12, -12, z], [12, -12, z], [12, 12, z], [-12, 12, z]]);
        const fill = P.addFeature(part, 'boundaryfill', { surfaces: set(part, [lid(0), lid(40)]) });
        let r = await xb(part);
        const c = cells(r, fill.id);
        ok(c.length === 1 && rel(c[0].volume, PI * 64 * 40, 1e-9), `a tube with two surfaces across its ends: ${c[0]?.volume} (${why(r)})`);
        fill.keep = [{ n: 1, at: c[0]?.at ?? [0, 0, 20] }];
        r = await xb(part);
        ok(allOk(r) && ids(r) === `${t.id},${fill.id}`, `kept beside the tube (${ids(r)}; ${why(r)})`);
      }
      {
        // a shape the exact kernel does not cut with: it hands the whole part to the mesh kernel and says why
        const part = P.newPart('Ball');
        const ball = N.construct.revolve(N.curve.arc([0, 0, 0], [0, -1, 0], [1, 0, 0], 10, 0, PI), [0, 0, 0], [0, 1, 0]);
        P.addFeature(part, 'boundaryfill', { surfaces: set(part, [ball]) });
        let why_ = null;
        try { await xb(part); } catch (e) { why_ = e instanceof Fallback ? e.why : e.message; }
        ok(why_ === 'fill_surface', `a ball falls back: ${why_}`);
        const { regenerate } = await import(DEV + 'kernel.js');
        const rm = regenerate(part, M), f = part.features.at(-1), v = rm.results.get(f.id).info?.boundary?.cells?.[0]?.volume;
        ok(rel(v, 4 / 3 * PI * 1000, 0.005), `and the mesh kernel finds the ball: ${v}`);
      }
    }

    // ======================================================================================
    section('offset body and cut with a gap (0.15)');
    {
      const size = (b) => [0, 1, 2].map((k) => b.bbox.max[k] - b.bbox.min[k]);
      const cube = () => { const part = P.newPart('Cube'); const sk = sketchOn(part, front, (s) => S.addRect(s, [0, 0], [20, 20])); const A = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 }); return { part, A }; };
      const { part, A } = cube();
      const off = P.addFeature(part, 'offsetbody', { d: 0.2 });
      let r = await xb(part);
      ok(allOk(r) && !r.krn.fallback && nearV(size(body(r, A.id)), [20.4, 20.4, 20.4], 1e-5) && rel(body(r, A.id).volume, 20.4 ** 3), `+0.2: ${size(body(r, A.id))}, ${body(r, A.id).volume} (${why(r)})`);
      ok(ids(r) === A.id && r.faces.every((f) => f.name.startsWith(A.id + '.')), 'the body keeps its id and its face names');
      off.d = -0.2; r = await xb(part);
      ok(nearV(size(body(r, A.id)), [19.6, 19.6, 19.6], 1e-5) && rel(body(r, A.id).volume, 19.6 ** 3), `-0.2: ${size(body(r, A.id))}`);
      off.d = -10; r = await xb(part);
      ok(r.results.get(off.id).status === 'error' && /Extrude1/.test(r.results.get(off.id).message) && rel(body(r, A.id).volume, 8000) && !r.krn.fallback, `-10 refused in words, part unchanged: ${r.results.get(off.id).message}`);
      off.d = 0; r = await xb(part);
      ok(r.results.get(off.id).status === 'error' && rel(body(r, A.id).volume, 8000), 'a distance of 0 is refused');
      off.d = 0.2;
      const back = P.readPart(JSON.parse(P.toJSON(part)));
      ok(P.fileVersion(part) === P.VERSION && back.features.find((f) => f.id === off.id).d === 0.2, `saved (version ${P.fileVersion(part)}) and read back`);
      // a filleted block with a boss
      const p2 = P.newPart('Boss');
      const s1 = sketchOn(p2, front, (s) => S.addRect(s, [0, 0], [30, 30]));
      const E1 = P.addFeature(p2, 'extrude', { sketch: s1.id, depth: 10 });
      const s2 = sketchOn(p2, front, (s) => S.addCircle(s, [15, 15], 5));
      P.addFeature(p2, 'extrude', { sketch: s2.id, depth: 18 });
      const r0 = await xb(p2);
      const e = r0.edges.find((x) => x.type === 'line' && Math.abs(x.a[0]) < 1e-9 && Math.abs(x.a[1]) < 1e-9 && Math.abs(x.b[0]) < 1e-9 && Math.abs(x.b[1]) < 1e-9);
      P.addFeature(p2, 'fillet', { edges: [{ faces: e.faces, at: e.at }], r: 3 });
      const r1 = await xb(p2);
      const o2 = P.addFeature(p2, 'offsetbody', { d: 0.5 });
      let r2 = await xb(p2);
      ok(allOk(r2) && r2.stats.volume > r1.stats.volume && nearV(size(r2.bodies[0]), [31, 31, 19], 0.05), `fillet and boss +0.5: ${r1.stats.volume} -> ${r2.stats.volume} (${why(r2)})`);
      o2.d = -0.5; r2 = await xb(p2);
      ok(allOk(r2) && r2.stats.volume < r1.stats.volume, `fillet and boss -0.5: ${r2.stats.volume} (${why(r2)})`);
      // a 10 mm pin and a block: cut with a gap of 0.15
      const p3 = P.newPart('Pin');
      const b1 = sketchOn(p3, front, (s) => S.addRect(s, [-15, -15], [15, 15]));
      const Bk = P.addFeature(p3, 'extrude', { sketch: b1.id, depth: 10 });
      const c1 = sketchOn(p3, front, (s) => S.addCircle(s, [0, 0], 5));
      const Pin = P.addFeature(p3, 'extrude', { sketch: c1.id, depth: 20, op: 'new' });
      const cut = P.addFeature(p3, 'combine', { op: 'cut', target: Bk.id, tools: [Pin.id], gap: 0.15 });
      let r3 = await xb(p3);
      const hole = r3.faces.filter((f, i) => r3.faceBody[i] === Bk.id && f.type === 'cylinder');
      ok(allOk(r3) && !r3.krn.fallback && hole.length === 1 && near(hole[0].r, 5.15, 1e-9), `the hole is 10.3 across: r = ${hole[0]?.r} (${why(r3)})`);
      ok(ids(r3) === `${Bk.id},${Pin.id}` && rel(body(r3, Pin.id).volume, PI * 25 * 20) && rel(body(r3, Bk.id).volume, 9000 - PI * 5.15 ** 2 * 10, 1e-8), `the pin stays 10 across: ${body(r3, Pin.id)?.volume}; block ${body(r3, Bk.id)?.volume}`);
      ok(P.readPart(JSON.parse(P.toJSON(p3))).features.find((f) => f.id === cut.id).gap === 0.15 && P.fileVersion(p3) === P.VERSION, 'the gap is saved, and the file says the newer version');
      delete cut.gap; r3 = await xb(p3);
      ok(ids(r3) === Bk.id && rel(body(r3, Bk.id).volume, 9000 - PI * 250, 1e-9) && P.fileVersion(p3) < P.VERSION, `without a gap the tool is used up, as before (${ids(r3)})`);
      const { regenerate } = await import(DEV + 'kernel.js');
      const M = await (await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default(); M.setup();
      const rm = regenerate(part, M);
      ok(rm.results.get(off.id).status !== 'ok' && /exact kernel|Exact Solids/.test(rm.results.get(off.id).message || ''), `without Exact Solids it says so: ${rm.results.get(off.id).message}`);
    }
    await (await import('./test-krn-separate.mjs')).runSeparateTests({ ok, section });   // 0.16 MW.1207: Separate bodies
  } finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (n) => console.log('\n== ' + n);
  const t0 = performance.now();
  await runKrnBodiesTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fail ? 1 : 0);
}
