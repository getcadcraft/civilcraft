#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-krn-gear.mjs — 0.16 MW.1072: the ratchet wheel built by Exact Solids (krn-build.js TOOLS.gear: an exact prism of ratchetSegs), in Node.
 * Checks the volume against the closed form (outline area with true arcs minus the bore, times the width), the face kinds (planes and cylinders),
 * a D bore, Cut, a spur gear still falling back, and the mesh kernel within its faceting tolerance of the exact volume.
 *   node tools/partcraft-test/test-krn-gear.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (n) => console.log('\n== ' + n);
await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const B = await import(DEV + 'brep.js');
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), G = await import(DEV + 'gear-math.js'), GD = await import(DEV + 'gear.js');
const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { buildExact, freeBuild, clearCheckpoints } = await import(DEV + 'krn-build.js');
const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
const held = [];
const xb = async (part) => { try { const r = await buildExact(part, K, { checkpoints: false }); held.push(r); return r; } catch (e) { if (e && e.why) return { fellBack: e, krn: { fallback: { feature: e.feature, why: e.why } }, results: new Map(), bodies: [], faces: [] }; throw e; } };
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
const top = { kind: 'base', name: 'top' };
const base = { kind: 'ratchet', outer: 40, teeth: 16, depth: 3, rake: 0, tipLand: 0.4, rootR: 0.5, hand: 'right', width: 8, bore: 6 };
const wheel = (props = {}, name = 'W') => { const part = P.newPart(name); part.resolution = 64; const g = P.addFeature(part, 'gear', { ...GD.GEAR_DEFAULTS.gear('ratchet'), ...base, ...props, plane: top }); return { part, g }; };
/** The area of a closed outline of lines and arcs, by Green's theorem with the arcs exact (counter-clockwise: positive). */
function segsArea(segs) {
  let a = 0;
  for (const s of segs) {
    if (s.type === 'circle') { a += Math.PI * s.r * s.r; continue; }
    a += (s.a[0] * s.b[1] - s.b[0] * s.a[1]) / 2;
    if (s.type === 'arc') {   // the segment between the chord and the arc: r²/2 (θ - sin θ), θ signed by the sense
      const W = (x) => x - Math.floor(x / (2 * Math.PI)) * 2 * Math.PI;
      const aa = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), am = Math.atan2(s.mid[1] - s.c[1], s.mid[0] - s.c[0]), ab = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]);
      const sg = W(am - aa) < W(ab - aa) ? 1 : -1, th = sg * (W(sg * (ab - aa)) || 2 * Math.PI);
      a += s.r * s.r / 2 * (th - Math.sin(th));
    }
  }
  return a;
}
const exactVolume = (p) => (segsArea(G.ratchetSegs(p)) - (p.bore > 0 ? segsArea(G.boreSegs(p)) : 0)) * p.width;
try {
  section('the wheel 40 / 16 / 3 / 8 / bore 6');
  {
    const { part, g } = wheel();
    const r = await xb(part), V0 = exactVolume(base);
    ok(!r.krn.fallback && r.krn.method === 'exact', 'built by Exact Solids, no fallback: ' + JSON.stringify(r.krn.fallback || r.krn.method));
    ok(r.results.get(g.id)?.status === 'ok', 'the step is ok: ' + why(r));
    ok(r.bodies.length === 1 && rel(r.bodies[0].volume, V0, 1e-6), `volume ${r.bodies[0]?.volume} equals the closed form ${V0.toFixed(4)}`);
    const fine = G.ratchetOutline(base, 720); let pa = 0; for (let i = 0; i < fine.length; i++) { const p = fine[i], q = fine[(i + 1) % fine.length]; pa += (p[0] * q[1] - q[0] * p[1]) / 2; }
    const polyV = (pa - Math.PI * 9) * 8;
    ok(rel(V0, polyV, 2e-4), `exact ${V0.toFixed(3)} agrees with the fine polygon's ${polyV.toFixed(3)}`);
    if (VERBOSE) console.log('   face sample', JSON.stringify(r.faces[0]).slice(0, 400)); const kinds = {}; for (const f of r.faces) { const k = f.type || '?'; kinds[k] = (kinds[k] || 0) + 1; }
    if (VERBOSE) console.log('   face kinds', JSON.stringify(kinds));
    ok(Object.keys(kinds).every((k) => /plane|cylinder/.test(k)), 'only planes and cylinders: ' + JSON.stringify(kinds));
    ok(r.faces.filter((f) => new RegExp(`^${g.id}\\.flank:`).test(f.name)).length === 16, '16 steep planes');
    ok(r.faces.some((f) => f.name === `${g.id}.bore`) && r.faces.some((f) => f.name === `${g.id}.start`) && r.faces.some((f) => f.name === `${g.id}.end`), 'start, end and bore are named as the mesh kernel names them');
    const { regenerate } = await import(DEV + 'kernel.js');
    const M = await (await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default(); M.setup();
    const rm = regenerate(part, M);
    ok(rel(rm.stats.volume, V0, 0.005), `mesh kernel ${rm.stats.volume.toFixed(2)} within 0.5 % of the exact ${V0.toFixed(2)} (a little more: the 64-sided bore leaves more material)`);
  }
  section('hands, rake, sharp teeth, D bore');
  for (const [label, props] of [['locks counter-clockwise', { hand: 'left' }], ['rake 10', { rake: 10 }], ['tip flat 0 and root round 0', { tipLand: 0, rootR: 0 }], ['D bore with clearance', { boreShape: 'd', flat: 5, boreClear: 0.1 }], ['double D', { boreShape: 'dd', flat: 5, boreClear: 0.1 }], ['splined bore, 25 splines (MW.1116)', { boreShape: 'spline', splines: 25, splineRoot: 5.4, boreClear: 0.1 }], ['splined bore, 4 splines, deep groove', { boreShape: 'spline', splines: 4, splineRoot: 3.2 }], ['5 teeth (the back follows the root circle)', { teeth: 5, depth: 8, bore: 0 }], ['no bore', { bore: 0 }]]) {
    const { part, g } = wheel(props, label), p = { ...base, ...props };
    const r = await xb(part), V0 = exactVolume(p);
    ok(!r.krn.fallback && r.results.get(g.id)?.status === 'ok', `${label}: builds exactly ${why(r)} ${JSON.stringify(r.krn.fallback || '')}`);
    ok(r.bodies.length === 1 && rel(r.bodies[0].volume, V0, 1e-6), `${label}: volume ${r.bodies[0]?.volume} vs ${V0.toFixed(4)}`);
  }
  section('Cut from a plate, and the rest');
  {
    const part = P.newPart('Plate'); part.resolution = 64;
    const sk = S.newSketch(); S.addRect(sk, [-30, -30], [30, 30]);
    const s0 = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s0.id, depth: 8 });
    const g = P.addFeature(part, 'gear', { ...GD.GEAR_DEFAULTS.gear('ratchet'), ...base, op: 'cut', plane: { kind: 'base', name: 'top' }, reverse: true });
    const r = await xb(part);
    ok(!r.krn.fallback && r.results.get(g.id)?.status === 'ok', 'Cut builds exactly: ' + why(r) + JSON.stringify(r.krn.fallback || ''));
    const want = 60 * 60 * 8 - exactVolume(base);
    ok(r.bodies.length === 1 && rel(r.bodies[0].volume, want, 1e-5), `plate minus wheel ${r.bodies[0]?.volume} vs ${want.toFixed(3)}`);
    const sp = P.newPart('Spur'); sp.resolution = 64;
    const sg = P.addFeature(sp, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur'), plane: top });
    const r2 = await xb(sp);
    ok(r2.krn.fallback && r2.krn.fallback.feature === sg.id, 'a spur gear still falls back to the mesh kernel: ' + JSON.stringify(r2.krn.fallback || r2.krn.method));
    const bad = wheel({ depth: 99 }, 'Bad');
    const r3 = await xb(bad.part);
    ok(r3.results.get(bad.g.id)?.status === 'error' || r3.krn.fallback, 'a wheel too deep fails in words: ' + (r3.results.get(bad.g.id)?.message || ''));
  }
  section('a fillet on a tooth edge and a sketch on the end face');
  for (const [label, props, exact] of [['sharp teeth', { tipLand: 0, rootR: 0 }, true], ['rounded teeth (the fillet chain is tangent: the smlib fillet refuses, the default kernel builds it)', {}, false]]) {
    const { part, g } = wheel(props, 'Later');
    let r = await xb(part);
    const V0 = r.bodies[0].volume;
    const e = r.edges.find((x) => x.type === 'line' && x.faces.includes(`${g.id}.end`) && x.faces.some((n) => n.startsWith(`${g.id}.flank:`)));
    ok(!!e, `${label}: the edge between the end face and a steep face is in the edge table`);
    const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 0.5 });
    const sk = S.newSketch(); S.addCircle(sk, [0, 0], 2);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: g.id, face: 'end' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 3 });
    r = await xb(part);
    if (exact) {
      ok(!r.krn.fallback && r.results.get(fil.id)?.status === 'ok' && r.results.get(ex.id)?.status === 'ok', `${label}: the fillet and the sketch + extrude on the end face build exactly: ` + why(r));
      ok(r.bodies.length === 1 && r.bodies[0].volume > V0 && r.bodies[0].volume < V0 + Math.PI * 4 * 3, `${label}: volume ${r.bodies[0]?.volume} = wheel ${V0.toFixed(2)} + the boss minus the fillet`);
    } else ok(!!r.krn.fallback && r.krn.fallback.feature === fil.id, `${label}: falls back at the fillet, in words: ` + JSON.stringify(r.krn.fallback || r.krn.method));
  }
  section('a fillet on the bore edge: the same names on both kernels');
  {
    const { part, g } = wheel({}, 'Bore');
    let r = await xb(part);
    const e = r.edges.find((x) => x.faces.includes(`${g.id}.end`) && x.faces.includes(`${g.id}.bore`));
    ok(!!e, 'the bore edge of the end face is in the edge table');
    const fil = P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 0.5 });
    r = await xb(part);
    ok(!r.krn.fallback && r.results.get(fil.id)?.status === 'ok', 'a fillet on the bore edge builds exactly: ' + why(r) + JSON.stringify(r.krn.fallback || ''));
    const { regenerate } = await import(DEV + 'kernel.js');
    const M = await (await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default(); M.setup();
    const rm = regenerate(part, M);
    ok([...rm.results.values()].every((x) => x.status !== 'error') && rel(rm.stats.volume, r.bodies[0].volume, 0.01), `the same part on the default kernel: ${rm.stats.volume.toFixed(2)} vs ${r.bodies[0].volume.toFixed(2)}`);
  }
} finally { for (const r of held) freeBuild(K, r); clearCheckpoints(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
