#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-weld-joints.mjs — 0.15: the Weld step (weld-joints.js, and krn-build.js on the EXACT SOLIDS engines): fillet, edge and tack
 * welds as bodies on the joints between parts. Volumes are checked against arithmetic written beside each check.
 *   node tools/partcraft-test/test-weld-joints.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;

let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else failed++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
await import('./fixtures.mjs');
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');
const BD = await import(DEV + 'bodies.js');
const W = await import(DEV + 'weld-joints.js');
const N = await import(DEV + 'nurbs/index.js');
const KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
const { buildExact, freeBuild } = await import(DEV + 'krn-build.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
const near = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const front = { kind: 'base', name: 'front' };

console.log('tack spans');
ok(JSON.stringify(W.tackSpans(100, 10, 40)) === '[[5,15],[45,55],[85,95]]', '10 mm at 40 mm pitch on 100 mm: three equal tacks, 5 mm clear at both ends');
ok(JSON.stringify(W.tackSpans(8, 10, 40)) === '[[0,8]]', 'a joint shorter than a tack takes one bead its own length');

const rect = (part, plane, a, b, depth, op) => { const sk = S.newSketch(); S.addRect(sk, a, b); const s = P.addFeature(part, 'sketch', { plane, sketch: sk }); return P.addFeature(part, 'extrude', { sketch: s.id, depth, ...(op ? { op } : {}) }); };
/** A base [-20,180] x [-20,30] x [0,10] and an upright plate [0,L] x [0,5] x [10+lift, 60+lift]. */
const upright = (L = 100, lift = 0, block = false) => {
  const part = P.newPart('Weld');
  const base = rect(part, front, [-20, -20], [180, 30], 10);
  const at = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 10 + lift });
  const plate = rect(part, { kind: 'ref', feature: at.id }, [0, 0], [L, 5], 50, 'new');
  let third = null;
  if (block) { const z = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 10 }); third = rect(part, { kind: 'ref', feature: z.id }, [40, -10], [60, 15], 20, 'new'); }
  return { part, base, plate, third };
};
const weld = (part, props = {}) => P.addFeature(part, 'weld', { ...BD.BODY_DEFAULTS.weld(), ...props });
const run = async (part) => { const r = await buildExact(part, K, { checkpoints: false }); return r; };
const info = (r, f) => r.results.get(f.id);
const beadsOf = (r, f) => r.bodies.filter((b) => b.id.split(':')[0] === f.id);
const vol = (list) => list.reduce((a, b) => a + b.volume, 0);
const bad = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');

console.log('an upright plate on a base');
{
  const { part } = upright();
  const f = weld(part);
  let r = await run(part);
  ok(!bad(r), 'builds ' + bad(r));
  const J = info(r, f).weld.joints;
  ok(J.length === 4 && J.every((j) => j.kind === 'fillet'), `four fillet joints (${J.map((j) => j.kind + ' ' + j.length.toFixed(3)).join(', ')})`);
  ok(J.filter((j) => near(j.length, 100, 1e-5)).length === 2 && J.filter((j) => near(j.length, 5, 1e-5)).length === 2, 'two of 100 mm and two ends of 5 mm');
  // only one long joint: a right triangle 4 x 4 over 100 mm = 800 mm3
  const long = J.find((j) => near(j.length, 100, 1e-5));
  f.off = J.filter((j) => j !== long).map((j) => j.key);
  r = await run(part);
  const b = beadsOf(r, f);
  ok(b.length === 1 && near(b[0].volume, 800, 1e-5), `one bead of 800 mm3 (${b.map((x) => x.volume.toFixed(4))})`);
  ok(b.length === 1 && near(b[0].bbox.max[0] - b[0].bbox.min[0], 100, 1e-5), '100 mm long');
  ok(r.bodies.length === 3 && near(vol(r.bodies.filter((x) => x.id.split(':')[0] !== f.id)), 200 * 50 * 10 + 100 * 5 * 50, 1e-9), 'the plates are unchanged: the bead is a body of its own');
  Object.assign(f, { tacks: true });
  r = await run(part);
  const t = beadsOf(r, f);
  ok(t.length === 3 && t.every((x) => near(x.volume, 80, 1e-5)) && info(r, f).weld.beads === 3 && near(info(r, f).weld.total, 30, 1e-5), `three tacks of 80 mm3 each, 30 mm in all (${t.map((x) => x.volume.toFixed(3))})`);
  f.tacks = false; f.off = [];
  r = await run(part);
  ok(near(vol(beadsOf(r, f)), 8 * (100 + 100 + 5 + 5), 1e-5), `all four welded: ${vol(beadsOf(r, f)).toFixed(3)} mm3`);
  const g = weld(part);
  r = await run(part);
  ok(info(r, g).weld.joints.length === 4, 'a second Weld step does not take the beads as parties of a joint: ' + info(r, g).weld.joints.length);
  // the file
  part.features.pop();
  const again = P.readPart(JSON.parse(P.toJSON(part)));
  const h = again.features.at(-1);
  ok(h.type === 'weld' && h.leg === 4 && h.gap === 0.5 && JSON.parse(P.toJSON(part)).version === 115, 'saved and read back, file version 115');
  let refused = false;
  try { const j = JSON.parse(P.toJSON(part)); j.features.at(-1).leg = 1e9; P.readPart(j); } catch { refused = true; }
  ok(refused, 'a leg out of range in a file is refused');
  freeBuild(r, K);
}
console.log('the plate length changes');
{
  const { part } = upright(140);
  const f = weld(part);
  const r = await run(part);
  const J = info(r, f).weld.joints;
  ok(J.filter((j) => near(j.length, 130, 1e-5)).length === 0 && J.filter((j) => near(j.length, 140, 1e-5)).length === 2, `the long joints are 140 mm (${J.map((j) => j.length.toFixed(2))})`);
  const k1 = J.map((j) => j.key).sort().join();
  const s = upright(100); const g = weld(s.part); const r2 = await run(s.part);
  ok(info(r2, g).weld.joints.map((j) => j.key).sort().join() === k1, 'and the joints keep their names, so a tick stays on its joint');
}
console.log('a 1 mm gap');
{
  const { part, base, plate } = upright(100, 1);
  const f = weld(part, { gap: 2 });
  let r = await run(part);
  const J = info(r, f).weld.joints;
  ok(J.length === 4, `found with a largest gap of 2 mm (${J.length} joints)`);
  const b = beadsOf(r, f);
  ok(b.every((x) => near(x.bbox.min[2], 10, 1e-6)) && b.every((x) => x.bbox.max[2] > 11 + 3.9), 'each bead starts on the base (z = 10) and climbs the plate, which starts at z = 11');
  f.gap = 0.5;
  r = await run(part);
  ok(info(r, f).weld.joints.length === 0 && !beadsOf(r, f).length && info(r, f).status === 'ok' && !!info(r, f).warning, 'not found with 0.5 mm, and the step says so: ' + info(r, f).warning);
  void base; void plate;
}
console.log('two plates side by side');
{
  const part = P.newPart('Butt');
  rect(part, front, [0, 0], [100, 50], 5);
  rect(part, front, [100, 0], [200, 50], 5, 'new');
  const f = weld(part);
  let r = await run(part);
  if (r.bodies.filter((x) => x.id.split(':')[0] !== f.id).length !== 2) ok(false, 'two bodies');
  const J = info(r, f).weld.joints;
  ok(J.length >= 1 && J.every((j) => j.kind === 'edge') && J.some((j) => near(j.length, 50, 1e-5)), `edge welds (${J.map((j) => j.kind + ' ' + j.length.toFixed(2))})`);
  const top = J.filter((j) => near(j.length, 50, 1e-5));
  ok(top.length === 2, 'the seam on both faces of the plates');
  // one face: a circular cap 6 wide, 2 high, 50 long: r = (9 + 4) / 4 = 3.25, area = r^2 acos((r - h) / r) - (r - h) sqrt(2 r h - h^2)
  const rr = 3.25, area = rr * rr * Math.acos((rr - 2) / rr) - (rr - 2) * Math.sqrt(2 * rr * 2 - 4);
  f.off = J.slice(1).map((j) => j.key);
  r = await run(part);
  const b = beadsOf(r, f);
  ok(b.length === 1 && near(b[0].volume, area * J[0].length, 1e-5), `one bead of ${(area * J[0].length).toFixed(3)} mm3 (${b.map((x) => x.volume.toFixed(3))})`);
  ok(b.length === 1 && near(b[0].bbox.min[0], 97, 1e-6) && near(b[0].bbox.max[0], 103, 1e-6), 'centred on the seam, 6 mm wide');
  f.off = []; f.gap = 2;
  const q = P.newPart('Butt gap');
  rect(q, front, [0, 0], [100, 50], 5);
  rect(q, front, [101, 0], [200, 50], 5, 'new');
  const h = weld(q, { gap: 2 });
  const r3 = await run(q);
  const g = beadsOf(r3, h);
  ok(info(r3, h).weld.joints.every((j) => j.kind === 'edge') && g.length >= 1 && near(g[0].bbox.min[0], 97, 1e-5) && near(g[0].bbox.max[0], 104, 1e-5), `across a 1 mm gap the bead is 7 mm wide and reaches both (${g.map((x) => x.bbox.min[0].toFixed(2) + '..' + x.bbox.max[0].toFixed(2))})`);
}
console.log('a third block across the joint');
{
  const { part } = upright(100, 0, true);
  const f = weld(part);
  let r = await run(part);
  ok(!bad(r), 'builds ' + bad(r));
  const J = info(r, f).weld.joints;
  // the base / plate long joints are the fillets of bodies (base, plate): each left in two stretches of 40 mm
  const mine = J.filter((j) => j.bodies[0] === part.features[1].id && j.bodies[1] === part.features[4].id && j.length > 50);
  ok(mine.length === 2 && mine.every((j) => near(j.length, 80, 1e-4)), `the long joints are 40 + 40 mm (${mine.map((j) => j.length.toFixed(3))})`);
  f.off = J.filter((j) => j !== mine[0]).map((j) => j.key);
  r = await run(part);
  const b = beadsOf(r, f);
  ok(b.length === 2 && b.every((x) => near(x.volume, 320, 1e-4)), `two beads, one each side (${b.map((x) => x.volume.toFixed(3))})`);
}
console.log('intermittent welds: spans');
{
  const J = (a) => JSON.stringify(a);
  ok(J(W.stitchSpans(0, 200, 50, 100)) === '[[0,50],[100,150]]', 'a 200 mm joint, 50 mm welds at 100 mm pitch: 0-50 and 100-150');
  ok(J(W.stitchSpans(0, 200, 50, 100, 50)) === '[[50,100],[150,200]]', 'shifted by half the pitch: 50-100 and 150-200');
  ok(J(W.stitchSpans(0, 230, 50, 100)) === '[[0,50],[100,150],[200,230]]', 'a 230 mm joint: the last weld is clipped to 30 mm');
  ok(J(W.stitchSpans(0, 200.02, 50, 100)) === '[[0,50],[100,150]]', 'what is left under 0.05 mm is dropped');
  ok(J(W.stitchSpans(0, 30, 50, 100, 25)) === '[[0,30]]', 'a joint shorter than the weld gets one weld over its whole length');
  ok(J(W.stitchSpans(60, 200, 50, 100, 0, 0, 200)) === '[[40,90]]', 'a stretch that starts at 60 of a joint from 0 keeps the rhythm (weld at 100-150)');
  ok(J(W.stitchSpans(0, 40, 50, 100, 0, 0, 200)) === '[[0,40]]', 'and the stretch before it is clipped to 40');
}
const web = (n, o = {}) => {
  const part = P.newPart('Web');
  const base = rect(part, front, [0, -50], [200, 50], 8);
  const at = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 8 });
  const ys = o.ys || [[-4, 4]];
  const webs = ys.map(([a, b]) => rect(part, { kind: 'ref', feature: at.id }, [0, a], [o.L || 200, b], 60, 'new'));
  void n; return { part, base, webs };
};
const xs = (list) => list.map((b) => [Math.round(b.bbox.min[0] * 1000) / 1000, Math.round(b.bbox.max[0] * 1000) / 1000]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const side = (b) => (b.bbox.min[1] + b.bbox.max[1]) / 2 < 0 ? 'L' : 'R';
const stitchOf = (part, sides, extra = {}) => weld(part, { stitch: true, stitchLength: 50, stitchPitch: 100, stitchSides: sides, ...extra });
console.log('intermittent welds on the two sides of a web');
{
  const { part } = web();
  const f = stitchOf(part, 'chain');
  let r = await run(part);
  ok(!bad(r), 'builds ' + bad(r));
  f.off = info(r, f).weld.joints.filter((j) => j.length < 100).map((j) => j.key);   // the 8 mm ends of the web stay unticked
  r = await run(part);
  ok(info(r, f).weld.joints.filter((j) => j.on).length === 2 && info(r, f).weld.joints.filter((j) => j.on).every((j) => near(j.length, 200, 1e-6)), 'two fillet joints of 200 mm');
  let b = beadsOf(r, f);
  ok(b.length === 4 && info(r, f).weld.beads === 4 && near(info(r, f).weld.total, 200, 1e-6), `in line: four welds, 200 mm (${info(r, f).weld.beads}, ${info(r, f).weld.total})`);
  ok(JSON.stringify(xs(b)) === '[[0,50],[0,50],[100,150],[100,150]]', 'both sides at 0-50 and 100-150, opposite each other: ' + JSON.stringify(xs(b)));
  ok(b.every((x) => near(x.volume, 8 * 50, 1e-5)), 'each weld is a 4 x 4 triangle over 50 mm: 400 mm3');
  f.stitchSides = 'staggered';
  r = await run(part);
  b = beadsOf(r, f);
  const L = b.filter((x) => side(x) === 'L'), R = b.filter((x) => side(x) === 'R');
  ok(b.length === 4 && near(info(r, f).weld.total, 200, 1e-6), 'staggered: still four welds, 200 mm');
  const sets = [JSON.stringify(xs(L)), JSON.stringify(xs(R))].sort();
  ok(sets[0] === '[[0,50],[100,150]]' && sets[1] === '[[150,200],[50,100]]'.split('').join('') || sets.join() === '[[0,50],[100,150]],[[50,100],[150,200]]', 'one side at 0-50, 100-150 and the other at 50-100, 150-200: ' + sets.join(' | '));
  const pairs = JSON.stringify(xs(L)) !== JSON.stringify(xs(R));
  ok(pairs, 'no weld faces another through the web');
  // the file
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 152 && j.features.at(-1).stitchSides === 'staggered', 'saved with file version 152');
  const again = P.readPart(j).features.at(-1);
  ok(again.stitch === true && again.stitchLength === 50 && again.stitchPitch === 100 && again.stitchSides === 'staggered', 'read back');
  let refused = false;
  try { const k = JSON.parse(P.toJSON(part)); k.features.at(-1).stitchPitch = 20; P.readPart(k); } catch { refused = true; }
  ok(refused, 'a pitch below the length in a file is refused');
  f.stitchPitch = 20;
  r = await run(part);
  ok(info(r, f).status !== 'ok', 'a build with a pitch below the length fails in words: ' + info(r, f).message);
  freeBuild(r, K);
}
console.log('intermittent welds: a body in the way, one side, two webs, no stitch');
{
  // a block across the web keeps the rhythm of the joint
  const part = P.newPart('Block');
  rect(part, front, [0, -50], [200, 50], 8);
  const at = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 8 });
  rect(part, { kind: 'ref', feature: at.id }, [0, -4], [200, 4], 60, 'new');
  rect(part, { kind: 'ref', feature: at.id }, [60, -20], [80, 20], 20, 'new');
  const f = stitchOf(part, 'chain');
  let r = await run(part);
  f.off = info(r, f).weld.joints.filter((j) => j.length < 100 || j.bodies.length > 2).map((j) => j.key);
  r = await run(part);
  const b = beadsOf(r, f).filter((x) => x.bbox.min[1] < 0 && x.bbox.max[1] <= 0.01);
  ok(JSON.stringify(xs(b)) === '[[0,50],[100,150]]' || JSON.stringify(xs(b)) === '[[0,50],[100,150]]', 'a block in the way at 60-80 changes nothing on the rhythm: ' + JSON.stringify(xs(b)));
}
{
  // an L joint: a bar along one side of the web fills that side, so the web has a fillet on one side only; it is not paired
  const { part, webs } = web(0, { ys: [[-4, 4]] });
  const at2 = part.features.find((x) => x.type === 'plane');
  rect(part, { kind: 'ref', feature: at2.id }, [0, -14], [200, -4], 30, 'new');
  const f = stitchOf(part, 'staggered');
  let r = await run(part);
  const mine = (J) => J.filter((x) => x.bodies.includes(webs[0].id) && x.bodies.some((id) => id === part.features[1].id) && x.length > 100);
  f.off = info(r, f).weld.joints.filter((x) => !mine([x]).length).map((x) => x.key);
  r = await run(part);
  ok(mine(info(r, f).weld.joints).length === 1, 'one long joint of the web on the base: ' + mine(info(r, f).weld.joints).length);
  ok(JSON.stringify(xs(beadsOf(r, f))) === '[[0,50],[100,150]]', 'plain intermittent from its own start: ' + JSON.stringify(xs(beadsOf(r, f))));
}
{
  // two webs on one plate: each pairs with its own other side
  const { part } = web(0, { ys: [[-40, -32], [32, 40]] });
  const f = stitchOf(part, 'staggered');
  let r = await run(part);
  f.off = info(r, f).weld.joints.filter((j) => j.length < 100).map((j) => j.key);
  r = await run(part);
  const b = beadsOf(r, f), at = (lo, hi) => b.filter((x) => x.bbox.min[1] > lo && x.bbox.max[1] < hi);
  const w1 = [at(-45, -36).length ? at(-45, -36) : []];
  ok(b.length === 8 && near(info(r, f).weld.total, 400, 1e-6), 'two webs: eight welds, 400 mm in all');
  const A = b.filter((x) => x.bbox.max[1] < 0), B = b.filter((x) => x.bbox.min[1] > 0);
  const inner = (list, y) => list.filter((x) => Math.abs((y < 0 ? x.bbox.max[1] : x.bbox.min[1]) - y) < 5);
  ok(A.length === 4 && B.length === 4, 'four welds on each web');
  const a1 = JSON.stringify(xs(A.filter((x) => x.bbox.max[1] < -35))), a2 = JSON.stringify(xs(A.filter((x) => x.bbox.max[1] >= -35)));
  ok(a1 !== a2 && [a1, a2].sort().join() === '[[0,50],[100,150]],[[50,100],[150,200]]', 'the two sides of the first web stagger against each other, never against the other web: ' + a1 + ' ' + a2);
  void w1; void inner;
}
{
  // a part without stitch builds the beads it built before
  const { part } = web();
  const f = weld(part);
  let r = await run(part);
  f.off = info(r, f).weld.joints.filter((j) => j.length < 100).map((j) => j.key);
  r = await run(part);
  ok(info(r, f).weld.beads === 2 && near(info(r, f).weld.total, 400, 1e-6), 'continuous: two beads of 200 mm');
  ok(!('stitch' in f) && JSON.parse(P.toJSON(part)).version === 115 && !P.toJSON(part).includes('stitch'), 'no stitch fields in the file, file version 115');
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
