#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-loft-cross.mjs — MW.920: a loft section that crosses itself, or a pair that cross each other in between, is refused with the place.
 *   node tools/partcraft-test/test-loft-cross.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-9) => a && a.every((v, i) => Math.abs(v - b[i]) <= e);

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js');
const B = await import(DEV + 'loft-mark.js'), X = await import(DEV + 'loft-cross.js');

const poly = (sk, pts) => { const id = []; pts.forEach((a, i) => id.push(S.addLine(sk, a, pts[(i + 1) % pts.length]))); return sk; };
const bowtie = [[-10, -10], [10, 10], [10, -10], [-10, 10]];
const found = (build) => { const sk = S.newSketch(); build(sk); const { paths, tol } = B.outlinePaths(sk); return X.sectionCrossing(paths, tol); };

console.log('== where an outline crosses itself');
ok(near(found((sk) => poly(sk, bowtie)), [0, 0]), 'a figure eight of four lines crosses at the middle');
ok(near(found((sk) => { poly(sk, [[0, 0], [-10, 5], [-10, -5]]); poly(sk, [[0, 0], [10, 5], [10, -5]]); }), [0, 0]), 'two lobes meeting in one point');
ok(near(found((sk) => { S.addCircle(sk, [0, 0], 10); S.addCircle(sk, [12, 0], 10); }), [6, 8], 0.01) || near(found((sk) => { S.addCircle(sk, [0, 0], 10); S.addCircle(sk, [12, 0], 10); }), [6, -8], 0.01), 'two overlapping circles');
ok(found((sk) => S.addRect(sk, [-10, -10], [10, 10])) === null, 'a square does not');
ok(found((sk) => S.addCircle(sk, [0, 0], 10)) === null, 'a circle does not');
ok(found((sk) => { S.addRect(sk, [-10, -10], [10, 10]); S.addCircle(sk, [0, 0], 3); }) === null, 'a circle inside a square does not');
ok(found((sk) => { S.addLine(sk, [0, 0], [10, 0]); S.addArc(sk, [10, 0], [0, 0], [5, 0]); }) === null, 'a half disc does not');
ok(found((sk) => { S.addRect(sk, [-10, -10], [10, 10]); S.addLine(sk, [-20, 0], [20, 0], { construction: true }); }) === null, 'a construction line does not count');

console.log('== neighbors');
const sq = (z, turn) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => [10 * (x * Math.cos(turn) - y * Math.sin(turn)), 10 * (x * Math.sin(turn) + y * Math.cos(turn)), z]);
ok(near(X.twistCrossing(sq(0, 0), sq(30, Math.PI), [0, 0, 1]), [0, 0, 15]), 'half a turn closes up in the middle');
ok(X.twistCrossing(sq(0, 0), sq(30, Math.PI / 4), [0, 0, 1]) === null, 'an eighth of a turn is fine');
ok(X.twistCrossing(sq(0, 0), sq(30, 0).map((p) => [p[0] / 5 + 40, p[1] / 5, p[2]]), [0, 0, 1]) === null, 'a leaning taper is fine');
{
  const A = sq(0, 0), Bb = sq(30, 0);
  ok(X.twistCrossing(A, [Bb[1], Bb[0], Bb[2], Bb[3]], [0, 0, 1]) !== null, 'two corners swapped: the joining lines cross');
}

{
  // the message for a pair: the second section's corners are taken the wrong way round
  const fr = (z) => ({ o: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] });
  const segs = (pts) => pts.map((a, i) => ({ type: 'line', a, b: pts[(i + 1) % pts.length] }));
  const q = [[10, 10], [-10, 10], [-10, -10], [10, -10]];
  const secs = [{ sf: { name: 'S1', id: 'f1' }, frame: fr(0), segs: segs(q), centre: [0, 0, 0] }, { sf: { name: 'S2', id: 'f2' }, frame: fr(30), segs: segs([q[0], q[3], q[2], q[1]]), centre: [0, 0, 30] }];
  const hit = B.twistMark(secs, [0, 0, 30]);
  ok(hit && hit.vars.a === 1 && hit.vars.b === 2 && hit.vars.second === 'S2' && hit.at.sketch === 'f1', `the pair is named: ${JSON.stringify(hit?.vars)}`);
  ok(/^Section 1 and section 2 cross each other/.test(I18N.t('model.loft.sections_twist', hit?.vars || {})), 'in words');
}

console.log('== the loft (Exact Solids)');
{
  const { buildExact } = await import(DEV + 'krn-build.js');
  const NB = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(NB));
  const KK = { N: NB, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: NB, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const make = (top) => {
    const part = P.newPart('Loft');
    const a = S.newSketch(); S.addRect(a, [-10, -10], [10, 10]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 30 });
    const b = S.newSketch(); top(b);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: b });
    const f = P.addFeature(part, 'loft', { sections: [{ sketch: s1.id }, { sketch: s2.id }] });
    return { part, f };
  };
  const run = async (m) => { const r = await buildExact(m.part, KK, { checkpoints: false }); return { r, x: r.results.get(m.f.id) }; };
  let { r, x } = await run(make((sk) => poly(sk, bowtie)));
  ok(x.status === 'error' && /^Section 2 crosses itself/.test(x.message) && /X 0, Y 0 mm/.test(x.message), `figure eight: ${x.message}`);
  ok(x.at && near(x.at.p, [0, 30, 0]) && x.at.r > 0, `with the place in space: ${JSON.stringify(x.at?.p)}`);
  ({ r, x } = await run(make((sk) => S.addRect(sk, [190, -5], [200, 5]))));
  ok(x.status === 'ok' && !x.at, `a loft that leans far over still builds: ${x.status} ${x.message || ''}`);
  ({ r, x } = await run(make((sk) => S.addRect(sk, [-5, -5], [5, 5]))));
  ok(x.status === 'ok' && !x.at && Math.abs(r.stats.volume - 7000) < 1e-3, `a good loft builds: ${r.stats?.volume} ${x.message || ''}`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
