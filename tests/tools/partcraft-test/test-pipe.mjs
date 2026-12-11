#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pipe.mjs — 0.14 MW.243: Pipe. The center line's rounding (pipe-path.js, no kernel) and the tube on the Exact Solids
 * engines (krn-build.js). Volumes are checked against area x center-line length (Pappus: exact for a circle centred on the line,
 * mitered corners included); a bend of a sweep is a fitted surface, so bent volumes are held to 1e-6 relative, not to 1e-12.
 *   node tools/partcraft-test/test-pipe.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const PI = Math.PI;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js');
const PP = await import(DEV + 'pipe-path.js'), PM = await import(DEV + 'params-part.js'), SC = await import(DEV + 'script.js');

// ------------------------------------------------------------------ the center line, no kernel
const N = [0, 0, 1];
const chain = (...pts) => pts.slice(1).map((b, i) => ({ kind: 'line', a: [...pts[i], 0], b: [...b, 0] }));
const L = chain([0, 0], [0, 100], [100, 100]);
console.log('== the center line');
{
  const r = PP.pipeLine(L, N, { d: 20, bend: 30 });
  ok(r.segs.length === 3 && rel(r.length, 2 * 70 + 30 * PI / 2, 1e-14) && r.bends.length === 1 && rel(r.bends[0], 90, 1e-14), `L: ${r.length} = 2·70 + 30·π/2, one 90° bend`);
  const arc = r.segs[1];
  ok(arc.kind === 'arc' && Math.hypot(arc.c[0] - 30, arc.c[1] - 70) < 1e-12 && !arc.ccw && Math.hypot(arc.a[0], arc.a[1] - 70) < 1e-12 && Math.hypot(arc.b[0] - 30, arc.b[1] - 100) < 1e-12, 'L: the arc is tangent to both legs, centre (30, 70), turning clockwise');
  const u = PP.pipeLine(chain([0, 0], [0, 100], [80, 100], [80, 0]), N, { d: 20, bend: 40 });
  ok(u.segs.length === 4 && rel(u.length, 2 * 60 + 80 * PI / 2 * 1, 1e-14) && u.bends.length === 2, `U with the middle leg used up by its two bends: ${u.segs.length} pieces, ${u.length}`);
  const z = PP.pipeLine(chain([0, 0], [100, 0], [100, 60], [200, 60]), N, { d: 10, bend: 20 });
  ok(z.segs.length === 5 && rel(z.length, 80 + 20 + 80 + 20 * PI, 1e-14) && z.segs[1].ccw && !z.segs[3].ccw, `Z: ${z.length}, one bend each way`);
  const k = PP.pipeLine(chain([0, 0], [100, 0], [200, 100]), N, { d: 10, bend: 20 });
  ok(rel(k.bends[0], 45, 1e-13) && rel(k.length, 100 + Math.hypot(100, 100) - 40 * Math.tan(PI / 8) + 20 * PI / 4, 1e-14), `45° corner: ${k.length}`);
  // line, tangent arc, line: the arc is left as it is
  const A = [{ kind: 'line', a: [0, 0, 0], b: [0, 50, 0] }, { kind: 'arc', a: [0, 50, 0], b: [25, 75, 0], c: [25, 50, 0], r: 25, ccw: false }, { kind: 'line', a: [25, 75, 0], b: [100, 75, 0] }];
  const a = PP.pipeLine(A, N, { d: 10, bend: 30 });
  ok(a.segs.length === 3 && a.segs[1].r === 25 && rel(a.length, 50 + 25 * PI / 2 + 75, 1e-14) && rel(a.bends[0], 90, 1e-13), `an existing arc is left: ${a.length}`);
  ok(PP.pipeLine(A, N, { d: 60, bend: 0 }).error === 'arc_small', 'an arc tighter than half the diameter is refused');
  const short = PP.pipeLine(L, N, { d: 20, bend: 150 });
  ok(short.error === 'leg_short' && short.vars.n === 1 && short.vars.max === 100, `radius 150 on the L: ${short.error}, leg ${short.vars.n}, largest ${short.vars.max}`);
  const mid = PP.pipeLine(chain([0, 0], [0, 100], [50, 100], [50, 0]), N, { d: 10, bend: 40 });
  ok(mid.error === 'leg_short' && mid.vars.n === 2 && mid.vars.len === 50 && mid.vars.max === 25, 'a short middle leg is the one named, with half its length as the largest radius');
  ok(PP.pipeLine(L, N, { d: 20, bend: short.vars.max }).segs.length === 1, 'the largest radius offered does build');
  ok(PP.pipeLine(L, N, { d: 20, bend: 9 }).error === 'bend_small' && PP.pipeLine(L, N, { d: 20, bend: 10 }).error === 'bend_small' && !PP.pipeLine(L, N, { d: 20, bend: 10.001 }).error, 'a radius of half the diameter or less is refused');
  ok(PP.pipeLine(chain([0, 0], [0, 8], [100, 8]), N, { d: 20, bend: 12 }).error === 'no_radius', 'a leg no radius fits says so');
  const m = PP.pipeLine(L, N, { d: 20, bend: 0 });
  ok(m.segs.length === 2 && m.length === 200 && rel(m.bends[0], 90, 1e-14), 'radius 0: two legs, a mitered corner');
  ok(PP.pipeLine(chain([0, 0], [0, 8], [100, 8]), N, { d: 20, bend: 0 }).error === 'miter_leg', 'a leg too short for the miter is refused');
  ok(PP.pipeLine(chain([0, 0], [100, 0], [20, 0]), N, { d: 10, bend: 20 }).error === 'folds_back', 'a path folding back is refused');
  const st = PP.pipeLine(chain([0, 0], [0, 10], [0, 100], [100, 100]), N, { d: 20, bend: 30 });
  ok(st.segs.length === 3 && rel(st.length, m.length - 60 + 15 * PI, 1e-14), 'two lines running straight on are one leg');
  const cut = PP.trimEnds(r.segs, N, 2), total = (s) => s.reduce((x, y) => x + PP.pieceLength(y, N), 0);
  ok(rel(total(cut), r.length - 4, 1e-13) && cut[0].a[1] === 2 && Math.abs(cut.at(-1).b[0] - 98) < 1e-12, 'trimEnds takes the cut off both ends');
  const into = PP.trimEnds(r.segs, N, 75);   // past the first leg (70), into the arc
  ok(into.length === 1 && into[0].kind === 'arc' && rel(total(into), r.length - 150, 1e-12) && Math.abs(Math.hypot(into[0].a[0] - 30, into[0].a[1] - 70) - 30) < 1e-12, 'trimEnds into a bend keeps the ends on the arc');
  ok(PP.trimEnds(r.segs, N, 100) === null, 'nothing left: null');
}

// ------------------------------------------------------------------ the feature and the file
const front = { kind: 'base', name: 'front' };
const make = (props = {}, draw = (sk) => { S.addLine(sk, [0, 0], [0, 100]); const p = sk.entities.find((e) => e.type === 'line'); S.addLine(sk, p.p2, [100, 100]); }) => {
  const part = P.newPart('Pipe'), sk = S.newSketch();
  draw(sk);
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const f = P.addFeature(part, 'pipe', { path: [{ sketch: s.id }], d: 20, ...props });
  return { part, s, f };
};
console.log('== the feature and its file');
{
  const m = make({ wall: 2, bend: 30, capped: true });
  ok(m.f.name === 'Pipe1' && P.dependsOn(m.f).includes(m.s.id) && P.EXACT_ONLY.has('pipe'), 'Pipe1 depends on its path sketch and needs Exact Solids');
  const text = P.toJSON(m.part), json = JSON.parse(text), back = P.readPart(json).features.at(-1);
  ok(json.version === 34 && back.d === 20 && back.wall === 2 && back.bend === 30 && back.capped === true && back.op === 'add' && back.path[0].sketch === m.s.id, `saves as version ${json.version} and reads back`);
  for (const [k, v] of [['d', 0], ['wall', -1], ['bend', 'x']]) {
    const bad = JSON.parse(text); bad.features.at(-1)[k] = v;
    try { P.readPart(bad); ok(false, `a bad ${k} is refused`); } catch (e) { ok(/Pipe1: the/.test(e.message), `a bad ${k} is refused: ${e.message}`); }
  }
  ok(JSON.parse(P.toJSON(make().part)).features.length === 2 && JSON.parse(P.toJSON(P.newPart())).version === 2, 'a part without a pipe keeps its version');
  const fields = Object.keys(PM.PARAM_FIELDS.pipe || {}).sort().join();
  ok(fields === 'bend,d,wall', `parameters can drive ${fields}`);
  const script = SC.toScript ? SC.toScript(m.part) : null;
  if (script) ok(/\bpipe Pipe1\b/.test(typeof script === 'string' ? script : script.text), 'the part script has a pipe statement');
  const Mod = (await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default;
  const M = await Mod(); M.setup();
  const r = K.regenerate(m.part, M).results.get(m.f.id);
  ok(r.status === 'skipped' && /Pipe needs Exact Solids/.test(r.message), `on the mesh kernel: ${r.message}`);
}

// ------------------------------------------------------------------ the tube
console.log('== the tube (Exact Solids)');
{
  const { buildExact, clearCheckpoints } = await import(DEV + 'krn-build.js');
  const NB = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(NB));
  const KK = { N: NB, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: NB, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const run = (m) => buildExact(m.part, KK, { checkpoints: false });
  const good = async (m, volume, label, tol = 1e-6) => {
    let r;
    try { r = await run(m); } catch (e) { ok(false, `${label}: ${e.why || e.message}`); return null; }
    const x = r.results.get(m.f.id);
    ok(x.status === 'ok' && r.stats && rel(r.stats.volume, volume, tol), `${label}: ${r.stats?.volume} expected ${volume} ${x.message || ''}`);
    return r;
  };
  const refused = async (m, words, label) => { const x = (await run(m)).results.get(m.f.id); ok(x.status === 'error' && words.test(x.message), `${label}: ${x.message}`); };
  const straight = (sk) => S.addLine(sk, [0, 0], [0, 100]);
  const A = PI * 100, ring = PI * (100 - 64), core = PI * 64, len = 140 + 15 * PI;

  await good(make({}, straight), A * 100, 'straight rod', 1e-9);
  await good(make({ wall: 2 }, straight), ring * 100, 'straight tube', 1e-9);
  await good(make({ wall: 2, capped: true }, straight), A * 100 - core * 96, 'straight tube with closed ends', 1e-9);
  const bent = await good(make({ bend: 30 }), A * len, 'bent rod');
  ok(bent && rel(bent.results.get(bent.part?.features?.at(-1)?.id ?? [...bent.results.keys()].at(-1)).pipe.length, len, 1e-12) && bent.results.get([...bent.results.keys()].at(-1)).pipe.bends.length === 1, 'the build reports the center line and its bend');
  await good(make({ wall: 2, bend: 30 }), ring * len, 'bent tube');
  await good(make({ wall: 2, bend: 30, capped: true }), A * len - core * (len - 4), 'bent tube with closed ends');
  await good(make({}), A * 200, 'mitered rod');
  await good(make({ wall: 2 }), ring * 200, 'mitered tube');
  await good(make({ wall: 2, capped: true }), A * 200 - core * 196, 'mitered tube with closed ends');
  await good(make({ d: 12, wall: 1, bend: 30 }), PI * (36 - 25) * len, 'after a change of diameter');
  await good(make({ d: 20, bend: 10.001 }), A * (200 - 2 * 10.001 + 10.001 * PI / 2), 'bend radius just over half the diameter', 1e-5);
  const u = (sk) => { S.addLine(sk, [0, 0], [0, 100]); S.addLine(sk, sk.entities.filter((e) => e.type === 'line').at(-1).p2, [80, 100]); S.addLine(sk, sk.entities.filter((e) => e.type === 'line').at(-1).p2, [80, 0]); };
  await good(make({ d: 10, wall: 1, bend: 40 }, u), PI * (25 - 16) * (120 + 40 * PI), 'U tube');

  // the sketch changes, the tube follows
  const m = make({ wall: 2, bend: 30 });
  const far = m.s.sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 100) < 1e-9)[0];
  if (far) { far.x = 150; await good(m, ring * (len + 50), 'after the sketch changed'); } else ok(false, 'the far end of the L');

  // join a body, cut a body, a new body
  const box = (op) => {
    const part = P.newPart(), a = S.newSketch(), b = S.newSketch();
    S.addRect(a, [-20, 0], [20, 20]); straight(b);
    const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20, end: 'mid' });
    const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const f = P.addFeature(part, 'pipe', { path: [{ sketch: s2.id }], d: 10, op });
    return { part, f };
  };
  await good(box('cut'), 16000 - PI * 25 * 20, 'cut from a block');
  await good(box('add'), 16000 + PI * 25 * 80, 'joined to a block');
  const nb = await good(box('new'), 16000 + PI * 25 * 100, 'a new body');
  ok(nb && nb.bodies.length === 2, 'two bodies');

  await refused(make({ bend: 150 }), /leg 1 of the path is 100 mm long\. The largest radius that fits is 100 mm/, 'radius 150');
  await refused(make({ bend: 5 }), /more than half the outside diameter \(10 mm\)/, 'radius 5 on a 20 pipe');
  await refused(make({ wall: 10 }), /leaves no bore/, 'a wall of half the diameter');
  await refused(make({ wall: 8, capped: true }, (sk) => S.addLine(sk, [0, 0], [0, 15])), /too short for two end caps/, 'caps longer than the path');
  clearCheckpoints();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
