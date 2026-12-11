#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-panels.mjs — 0.14 MW.427: Panels from a body on the exact kernel (krn-build.js). A box 600 x 400 x 720 peeled into boards of 18:
 * sizes in the order of the steps, the order changing the joints, a set-back, a skipped step, a step whose face is gone, the box
 * changing size, volumes adding up, the file round trip. The mesh kernel keeps one solid, so the feature is Exact Solids only.
 *   node tools/partcraft-test/test-panels.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const VERBOSE = process.argv.includes('--verbose');

export async function runPanelsTests({ ok, section }) {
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
  const sizesOf = (r, fid) => (r.results.get(fid).boards || []).map((b) => [b.len, b.wid, b.t].map((v) => +v.toFixed(6)));
  const box600 = () => {
    const part = P.newPart('Cabinet');
    const sk = sketchOn(part, front, (s) => S.addRect(s, [0, 0], [600, 400]));
    const A = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 720 });
    return { part, sk, A };
  };
  const step = (n, dir, extra = {}) => ({ n, dir, d: 0, t: null, setback: 0, skip: false, ...extra });
  const D = { left: [-1, 0, 0], right: [1, 0, 0], top: [0, 0, 1], bottom: [0, 0, -1], back: [0, 1, 0], front: [0, -1, 0] };
  /** d: the position of the face along its direction (the box is [0,600] x [0,400] x [0,720]). */
  const POS = { left: 0, right: 600, top: 720, bottom: 0, back: 400, front: 0 };
  const mk = (names, extra = {}) => names.map((nm, i) => step(i + 1, D[nm], { d: nm === 'left' || nm === 'bottom' || nm === 'front' ? -POS[nm] : POS[nm], ...(extra[nm] || {}) }));
  try {
    section('panels from a body (MW.427)');
    {
      const { part, A } = box600();
      const pf = P.addFeature(part, 'panels', { body: A.id, t: 18, keepInside: true, steps: mk(['left', 'right', 'top', 'bottom', 'back']) });
      let r = await xb(part);
      const bid = (n) => `${A.id}@${pf.id}#${n}`;
      ok(allOk(r) && r.bodies.length === 6 && ids(r) === [1, 2, 3, 4, 5, 0].map(bid).join(','), `five boards and the inside as six bodies (${ids(r)}; ${why(r) || 'built'})`);
      const sz = sizesOf(r, pf.id);
      ok(JSON.stringify(sz) === JSON.stringify([[720, 400, 18], [720, 400, 18], [564, 400, 18], [564, 400, 18], [684, 564, 18]]), `step 1 sizes: sides 400 x 720, top and bottom 564 x 400, back 564 x 684 x 18 (${JSON.stringify(sz)})`);
      ok(rel(r.bodies.reduce((a, b) => a + b.volume, 0), 600 * 400 * 720, 1e-9), 'boards + inside = the block (volume 172800000)');
      ok(nearV(boxOf(body(r, bid(1))), [0, 0, 0, 18, 400, 720], 1e-6) && nearV(boxOf(body(r, bid(5))), [18, 382, 18, 582, 400, 702], 1e-6), 'left board x 0..18; back board at the rear, between the sides, top and bottom');
      ok(r.faces.some((f) => f.name === `${A.id}.start@${pf.id}#1` || f.name.endsWith(`@${pf.id}#1`)) && !body(r, A.id), 'faces carry @<panels>#<n>; the block itself is gone');
      // 2: top above left
      pf.steps = [pf.steps[2], pf.steps[0], pf.steps[1], pf.steps[3], pf.steps[4]];
      r = await xb(part);
      const bs = r.results.get(pf.id).boards;
      const byN = (n) => bs.find((b) => b.n === n);
      ok(allOk(r) && [byN(3).len, byN(3).wid].map((v) => +v.toFixed(6)).join() === '600,400' && [byN(1).len, byN(1).wid].map((v) => +v.toFixed(6)).join() === '702,400', `top first: top 600 x 400, sides 400 x 702 (${JSON.stringify(sizesOf(r, pf.id))})`);
      // 3: set-back of the back
      pf.steps = mk(['left', 'right', 'top', 'bottom', 'back'], { back: { setback: 10 } });
      r = await xb(part);
      ok(allOk(r) && nearV(boxOf(body(r, bid(5))), [18, 372, 18, 582, 390, 702], 1e-6) && nearV(boxOf(body(r, bid(1))), [0, 0, 0, 18, 400, 720], 1e-6), `set-back 10: back y 372..390, the left board unchanged (${boxOf(body(r, bid(5))).join(',')})`);
      const vSet = r.bodies.reduce((a, b) => a + b.volume, 0);
      ok(rel(vSet, 600 * 400 * 720 - 564 * 684 * 10, 1e-9), `with a set-back the boards + inside are the block less the gap (${vSet})`);
    }
    {
      const { part, sk, A } = box600();
      const pf = P.addFeature(part, 'panels', { body: A.id, t: 18, keepInside: false, steps: mk(['left', 'right', 'top', 'bottom', 'back']) });
      let r = await xb(part);
      ok(allOk(r) && r.bodies.length === 5 && rel(r.bodies.reduce((a, b) => a + b.volume, 0), 18 * 400 * 720 * 2 + 564 * 400 * 18 * 2 + 564 * 684 * 18, 1e-9), `the inside is removed by default: five bodies (${ids(r)})`);
      // 4: the box gets wider: boards rebuild
      const sk2 = S.newSketch(); S.addRect(sk2, [0, 0], [800, 400]); sk.sketch = sk2;
      r = await xb(part);
      ok(allOk(r) && r.bodies.length === 5 && sizesOf(r, pf.id).some((s) => s.join() === '764,400,18'), `box 800 wide: top 764 x 400 (${JSON.stringify(sizesOf(r, pf.id))}; ${why(r)})`);
      // skip
      pf.steps[0].skip = true;
      r = await xb(part);
      ok(allOk(r) && r.bodies.length === 4, `a skipped step makes no board (${r.bodies.length} bodies)`);
      pf.steps[0].skip = false;
      // a broken step: the +Y face is gone after the box got shallow in no direction? (ask for a face that does not exist)
      pf.steps.push(step(9, [0.6, 0.8, 0], { d: 5 }));
      r = await xb(part);
      const res = r.results.get(pf.id);
      ok(allOk(r) && r.bodies.length === 5 && res.broken && res.broken.length === 1 && res.broken[0].n === 9 && res.warning && res.warning.length > 0, `a face that does not exist: that step is broken in words, the others build (${res.warning})`);
      // file round trip
      pf.steps.pop();
      pf.steps[1].name = 'Right side'; pf.steps[2].t = 12;
      const back = P.readPart(P.toJSON(part));
      const pf2 = back.features.find((x) => x.type === 'panels');
      ok(pf2 && pf2.t === 18 && pf2.steps.length === 5 && pf2.steps[1].name === 'Right side' && pf2.steps[2].t === 12 && pf2.steps[0].dir.join() === '-1,0,0' && pf2.body === A.id, 'saved and read: the feature, the steps, names and thicknesses are kept');
      ok(BD.bodyLabel(back, `${A.id}@${pf.id}#2`) === 'Right side' || BD.bodyLabel(back, `${A.id}@${pf.id}#2`).includes('Right side'), `a board is named after its step (${BD.bodyLabel(back, `${A.id}@${pf.id}#2`)})`);
      const bad = JSON.parse(P.toJSON(part)); bad.features.find((x) => x.type === 'panels').steps[0].dir = [0, 0, 0];
      let threw = false; try { P.readPart(JSON.stringify(bad)); } catch { threw = true; }
      const rb = threw ? null : P.readPart(JSON.stringify(bad));
      ok(threw || !rb.features.some((x) => x.type === 'panels'), 'a bad step in a file is refused or dropped, not built');
    }
  } finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (n) => console.log('\n== ' + n);
  await runPanelsTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
