#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-krn-separate.mjs — 0.16 MW.1207: the Separate bodies step on the Exact Solids engines (krn-build.js) and its data side (bodies.js).
 * A 100 x 20 x 20 block with a 20-wide slot through its middle is two pieces of 40 x 20 x 20 = 16000 mm3 each.
 *   node tools/partcraft-test/test-krn-separate.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const VERBOSE = process.argv.includes('--verbose');

export async function runSeparateTests({ ok, section }) {
  await import('./fixtures.mjs');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const BD = await import(DEV + 'bodies.js');
  const N = await import(DEV + 'nurbs/index.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const held = [];
  const xb = async (part, opts = {}) => { const r = await buildExact(part, K, { checkpoints: false, ...opts }); held.push(r); return r; };
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const ids = (r) => r.bodies.map((b) => b.id).join(',');
  const body = (r, id) => r.bodies.find((b) => b.id === id);
  /** The block 100 x 20 x 20 with a slot `w` wide through its middle. */
  const slotted = (w = 20) => {
    const part = P.newPart('Slotted');
    const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 20]));
    const A = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const s2 = sketchOn(part, front, (sk) => S.addRect(sk, [50 - w / 2, -5], [50 + w / 2, 25]));
    const C = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'through', reverse: true });
    return { part, A, C, s2 };
  };
  try {
    section('separate: the reader and the data (0.16 MW.1207)');
    {
      const { part, A } = slotted();
      const sep = P.addFeature(part, 'separate', {});
      ok(Array.isArray(sep.bodies) && sep.bodies.length === 0 && sep.name.startsWith('Separate'), `a new step: no bodies = every body, named ${sep.name}`);
      ok(P.fileVersion(part) === 158 && P.VERSION === 158, 'a file with the step says version 158 (an older build says the file is newer)');
      const back = P.readPart(JSON.parse(P.toJSON(part)));
      ok(back.features.at(-1).type === 'separate' && back.features.at(-1).bodies.length === 0, 'the step reads back');
      sep.bodies = [A.id];
      ok(P.readPart(JSON.parse(P.toJSON(part))).features.at(-1).bodies[0] === A.id, 'a named body reads back');
      const bad = (mut) => { const j = JSON.parse(P.toJSON(part)); mut(j.features.at(-1)); try { P.readPart(j); return false; } catch { return true; } };
      ok(bad((f) => { f.bodies = ['nope']; }), 'a bad body id is refused');
      ok(bad((f) => { f.bodies = ['f99']; }), 'a body of a feature the file lacks is refused');
      ok(bad((f) => { f.bodies = 'f1'; }), 'a body list that is not a list is refused');
      ok(bad((f) => { f.bodies = Array.from({ length: 501 }, () => A.id); }), 'more than 500 bodies is refused');
      const old = slotted().part;
      ok(P.fileVersion(old) < 158 && JSON.stringify(JSON.parse(P.toJSON(old)).features.map((f) => f.type)) === '["sketch","extrude","sketch","extrude"]', 'a part without the step: the older version, no new data');
    }
    section('separate: the exact build');
    {
      const { part, A, C, s2 } = slotted();
      let r = await xb(part);
      ok(!r.krn?.fallback && r.bodies.length === 1, `today a slot through the middle leaves ${r.bodies.length} body in the build (${why(r)})`);
      console.log(`  info: before the step the exact build lists ${r.bodies.length} body(ies): ${ids(r)} volumes ${r.bodies.map((b) => b.volume.toFixed(1))}`);
      const sep = P.addFeature(part, 'separate', { bodies: [A.id] });
      r = await xb(part);
      ok(r.results.get(sep.id).status === 'ok' && ids(r) === `${A.id}@${sep.id}#1,${A.id}@${sep.id}#2`, `two bodies: ${ids(r)} (${why(r)})`);
      ok(r.bodies.every((b) => rel(b.volume, 16000, 1e-6)), `each is 16000 mm3: ${r.bodies.map((b) => b.volume)}`);
      const b1 = r.bodies[0], b2 = r.bodies[1];
      ok(b1.bbox.min[0] < b2.bbox.min[0] && Math.abs(b1.bbox.min[0]) < 1e-6 && Math.abs(b2.bbox.max[0] - 100) < 1e-6, 'equal volumes: the one with the smaller box center x is first');
      ok(r.results.get(sep.id).count === 2, 'the result says 2 bodies');
      ok(r.faceBody.every((id) => id === b1.id || id === b2.id) && new Set(r.faces.map((f) => f.name)).size === r.faces.length, 'every face is in exactly one piece, names unique');
      ok(BD.bodyLabel(part, b1.id) !== BD.bodyLabel(part, b2.id) && BD.bodyLabel(part, b1.id).includes(A.name), `named after the body with a number: ${BD.bodyLabel(part, b1.id)} / ${BD.bodyLabel(part, b2.id)}`);
      // empty pick = every body in pieces
      sep.bodies = [];
      r = await xb(part);
      ok(ids(r) === `${A.id}@${sep.id}#1,${A.id}@${sep.id}#2`, `an empty pick separates every body in pieces: ${ids(r)}`);
      // a wider slot: both follow
      s2.sketch = (() => { const sk = S.newSketch(); S.addRect(sk, [35, -5], [65, 25]); return sk; })();
      r = await xb(part);
      ok(r.bodies.length === 2 && r.bodies.every((b) => rel(b.volume, 35 * 400, 1e-6)), `slot 30 wide: two bodies of 14000 (${r.bodies.map((b) => b.volume)})`);
      // suppress the step: the one body is back
      sep.suppressed = true;
      r = await xb(part);
      ok(r.bodies.length === 1 && r.bodies[0].id === A.id, 'suppressed: the one body is back');
      sep.suppressed = false;
      // nothing to separate
      const q = P.newPart('One');
      const sq = sketchOn(q, front, (sk) => S.addRect(sk, [0, 0], [10, 10]));
      const E = P.addFeature(q, 'extrude', { sketch: sq.id, depth: 5 });
      const s0 = P.addFeature(q, 'separate', {});
      const rq = await xb(q);
      ok(rq.results.get(s0.id).status === 'ok' && !rq.results.get(s0.id).count && /one piece/.test(rq.results.get(s0.id).warning || '') && ids(rq) === E.id, `nothing to separate: a note, no new body (${rq.results.get(s0.id).warning})`);
      // shape-locked
      part.bodyInfo = { [A.id]: { shapeLocked: true } };
      r = await xb(part);
      ok(r.results.get(sep.id).status === 'error' || r.results.get(sep.id).count !== 2, 'with no pick, a locked body is left alone');
      sep.bodies = [A.id];
      r = await xb(part);
      ok(r.results.get(sep.id).status === 'error' && /locked/.test(r.results.get(sep.id).message), `a locked body picked by name is refused in words: ${r.results.get(sep.id).message}`);
    }
    section('separate: a pattern of bosses, and pieces that touch');
    {
      const part = P.newPart('Boss');
      const s0 = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [10, 10]));
      const A = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 10 });
      const s1 = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [10, 10]));
      const bo = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10, start: { kind: 'offset', d: 20 } });
      P.addFeature(part, 'lpattern', { seeds: [bo.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 30 });
      let r = await xb(part);
      console.log(`  info: a boss with copies that do not touch (op add): ${r.bodies.length} body(ies) ${ids(r)} (${why(r)}): the build already hands back a body for each`);
      const sep = P.addFeature(part, 'separate', {});
      const n = r.bodies.length, was = ids(r);
      r = await xb(part);
      ok(r.results.get(sep.id).status === 'ok' && r.bodies.length === n && ids(r) === was && !r.results.get(sep.id).count, `bodies that are already one piece each are left alone: ${ids(r)}`);
      // (two blocks that meet along one edge only cannot be joined into a solid by the exact engines: the build falls back to the default kernel, so there is nothing to separate)
    }
    section('separate: a piece inside the hollow of another keeps the hollow with the box');
    {
      const part = P.newPart('Void');
      const sa = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [40, 40]));
      const A = P.addFeature(part, 'extrude', { sketch: sa.id, depth: 40 });
      const sv = sketchOn(part, front, (sk) => S.addRect(sk, [10, 10], [30, 30]));
      const V = P.addFeature(part, 'extrude', { sketch: sv.id, depth: 20, op: 'new', start: { kind: 'offset', d: 10 } });
      const cut = P.addFeature(part, 'combine', { op: 'cut', target: A.id, tools: [V.id] });
      let r = await xb(part);
      console.log(`  info: box with a closed hollow: ${ids(r)} volumes ${r.bodies.map((b) => b.volume)} (${why(r)})`);
      const sb = sketchOn(part, front, (sk) => S.addRect(sk, [15, 15], [25, 25]));
      const C = P.addFeature(part, 'extrude', { sketch: sb.id, depth: 10, op: 'new', start: { kind: 'offset', d: 15 } });
      const join = P.addFeature(part, 'combine', { op: 'join', target: A.id, tools: [C.id] });
      const sep = P.addFeature(part, 'separate', {});
      r = await xb(part);
      console.log(`  info: loose block in the hollow: ${ids(r)} volumes ${r.bodies.map((b) => b.volume)} (${why(r)})`);
      ok(r.results.get(sep.id).status === 'ok' && r.bodies.length === 2, `two bodies: ${ids(r)}`);
      ok(r.bodies.length === 2 && rel(r.bodies[0].volume, 64000 - 8000, 1e-6) && rel(r.bodies[1].volume, 1000, 1e-6), `the hollow stays with the box (56000) and the block is 1000: ${r.bodies.map((b) => b.volume)}`);
    }
  } finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (n) => console.log('\n== ' + n);
  const t0 = performance.now();
  await runSeparateTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fail ? 1 : 0);
}
