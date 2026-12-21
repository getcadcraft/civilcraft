#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-krn-heal.mjs — 0.16 MW.1187 lane 3 in Node: a Heal step is built by the exact kernel (krn-build.js on the kernel contract's `heal` of the
 * nurbs engine): the step is in KRN_BUILT (no Fallback to the mesh kernel), a sound body comes back as it was with the report saying nothing needed
 * repair, a Heal step with a joining distance over the limit is a feature error that leaves the body, and the step survives a save and a read.
 *   node tools/partcraft-test/test-krn-heal.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './fixtures.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { buildExact, freeBuild, Fallback, KRN_BUILT } = await import(DEV + 'krn-build.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const K = { N, reg, async smlib() { throw new Error('the fillet and shell engine is not needed here'); } };
const mk = (join) => {
  const part = P.newPart('H');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
  const h = P.addFeature(part, 'heal', { body: '_', loose: 0.001, sliver: 0.01, flip: true, close: true, join });
  return { part, h };
};
ok(KRN_BUILT.has('heal'), 'heal is a step the exact kernel builds');
{
  const { part, h } = mk(null);
  const r = await buildExact(part, K, { checkpoints: false });
  const res = r.results.get(h.id);
  ok([...r.results.values()].every((x) => x.status === 'ok') && res && res.info && res.info.exact, 'the part builds with the Heal step, no fallback', JSON.stringify([...r.results].map(([k, v]) => [k, v.status, v.message])));
  ok(res.info.exact.healed === 0 && !res.info.exact.sewn && !res.info.exact.facesTurned, 'a sound body: nothing healed', JSON.stringify(res.info.exact));
  ok(Math.abs(r.bodies[0].volume - 120000) < 1e-6, 'the volume is the box\'s: ' + r.bodies[0].volume);
  const back = P.readPart(P.toJSON(part)), g = (back.part || back).features.find((f) => f.type === 'heal');
  ok(g && g.body === '_' && g.join === null, 'the step is saved and read back');
  freeBuild(r);
}
{
  const { part, h } = mk(50);
  const r = await buildExact(part, K, { checkpoints: false });
  const res = r.results.get(h.id);
  ok(res && res.status === 'error' && /Heal did not change/.test(res.message || ''), 'a joining distance over the limit is a feature error in words', res && res.message);
  ok(Math.abs(r.bodies[0].volume - 120000) < 1e-6, 'the body stays as it was');
  freeBuild(r);
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
