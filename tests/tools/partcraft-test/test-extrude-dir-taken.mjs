#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-extrude-dir-taken.mjs — 0.16 MW.1191: Extrude and Cut with Direction: Normal to a face, or Through two points (mesh kernel).
 * Closed forms as test-extrude-dir.mjs: volume = area × depth × cos(angle to the sketch normal).
 *   node tools/partcraft-test/test-extrude-dir-taken.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
const D = Math.PI / 180;
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), ED = await import(DEV + 'extrude-dir.js');
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();
const top = { kind: 'base', name: 'top' };

// a 60 x 40 x 20 block (Extrude1), a chamfer on one top edge (optional), a 10 x 10 square sketched on its top, the boss extruded by `props`
const build = ({ w = 60, chamfer = false, props = {}, dirOf, op = 'add' } = {}) => {
  const part = P.newPart(), sk0 = S.newSketch(); S.addRect(sk0, [-w / 2, -20], [w / 2, 20]);
  const s0 = P.addFeature(part, 'sketch', { plane: top, sketch: sk0 });
  const base = P.addFeature(part, 'extrude', { sketch: s0.id, depth: 20 });
  const r0 = K.regenerate(part, M);
  let ch = null;
  if (chamfer) {
    const e = r0.edges.find((x) => x.faces.some((n) => n === base.id + '.end') && x.faces.some((n) => /\.side/.test(n)) && x.at[0] > w / 2 - 1e-6);
    ch = P.addFeature(part, 'chamfer', { edges: [{ faces: e.faces, at: e.at }], d: 5 });
  }
  const sk = S.newSketch(); S.addRect(sk, [-5, -5], [5, 5]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: base.id, face: 'end' }, sketch: sk });
  const f = P.addFeature(part, 'extrude', { sketch: s.id, depth: 30, op, ...props });
  const r = K.regenerate(part, M);
  if (dirOf) { f.dir = dirOf(part, r, { base, s, f, ch }); }
  return { part, base, s, f, ch, r0: r };
};
const run = (m) => K.regenerate(m.part, M);
const faceNamed = (r, re) => r.faces.find((x) => re.test(x.name));
const msg = (r, f) => r.results.get(f.id).message || '';
const corner = (r, base, which) => {   // a corner as the end of the edge between two faces
  const e = r.edges.find((x) => which.every((re) => x.faces.some((n) => re.test(n))));
  return { e, p: [e.a, e.b] };
};

console.log('== the pure parts');
{
  const order = ['f1', 'f2', 'f3', 'f4'];
  ok(ED.isTakenKind({ kind: 'normal' }) && ED.isTakenKind({ kind: 'points' }) && !ED.isTakenKind({ kind: 'line' }) && !ED.isTakenKind(null), 'the kinds');
  ok(ED.chasing({ kind: 'normal', face: { name: 'f3.end' } }, 'f3', order) === 'f3.end', 'a face this step makes chases itself');
  ok(ED.chasing({ kind: 'normal', face: { name: 'f4.end' } }, 'f3', order) === 'f4.end', 'a face a later step makes chases itself');
  ok(ED.chasing({ kind: 'normal', face: { name: 'f2.end@f4' } }, 'f3', order) === 'f2.end@f4', 'a face a later pattern made');
  ok(ED.chasing({ kind: 'normal', face: { name: 'f2.end' } }, 'f3', order) === null, 'an earlier face is fine');
  ok(ED.chasing({ kind: 'points', a: { kind: 'vertex', edge: { faces: ['f1.end', 'f3.side:a'] } }, b: { kind: 'fixed', p: [0, 0, 0] } }, 'f3', order) === 'f3.side:a', 'a corner on this step\'s face');
  const io = { faceNormal: () => [0, 0, 2], pointOf: (p) => p.p };
  ok(rel(ED.takenDir({ kind: 'normal', face: { name: 'f1.end' } }, 'f3', order, io).d[2], 1, 1e-15), 'normal: unit');
  ok(ED.takenDir({ kind: 'normal', face: { name: 'f1.end' } }, 'f3', order, { ...io, faceNormal: () => 'curved' }).why === 'model.extrude_dir.face_curved', 'curved face refused');
  ok(ED.takenDir({ kind: 'normal', face: { name: 'f1.end' } }, 'f3', order, { ...io, faceNormal: () => null }).why === 'model.extrude_dir.face_gone', 'gone face refused');
  ok(ED.takenDir({ kind: 'points', a: { p: [1, 2, 3] }, b: { p: [1, 2, 3] } }, 'f3', order, io).why === 'model.extrude_dir.points_same', 'the same two points refused');
  const d = ED.takenDir({ kind: 'points', a: { p: [0, 0, 0] }, b: { p: [3, 0, 4] } }, 'f3', order, io).d;
  ok(rel(d[0], 3, 1e-15) && rel(d[2], 4, 1e-15), 'points: b - a');
}

console.log('== normal to a face');
{
  // a face parallel to the sketch: the same boss as square to the sketch
  const plain = build();
  const rp = run(plain), vol0 = rp.stats.volume;
  const par = build({ dirOf: (part, r, x) => ({ kind: 'normal', face: P && { name: x.base.id + '.end', at: faceNamed(r, new RegExp(x.base.id + '\\.end')).at } }) });
  const rr = run(par);
  ok(rr.results.get(par.f.id).status === 'ok' && rr.stats.volume === vol0, `parallel face = square to the sketch: ${rr.stats.volume} vs ${vol0} ${msg(rr, par.f)}`);
  // a chamfered block: the normal of the slanted face
  const m = build({ chamfer: true, dirOf: (part, r, x) => { const fc = r.faces.find((q) => q.type === 'plane' && Math.abs(q.n[0]) > 0.5 && Math.abs(q.n[1]) > 0.5); return { kind: 'normal', face: { name: fc.name, at: fc.at } }; } });
  const slant = m.r0.faces.find((q) => q.type === 'plane' && Math.abs(q.n[0]) > 0.5 && Math.abs(q.n[1]) > 0.5);
  const r = run(m), st = r.results.get(m.f.id);
  ok(!!slant && st.status === 'ok', `slanted face normal builds: ${st.status} ${st.message || ''}`);
  if (slant && st.status === 'ok') {
    const cos = Math.abs(slant.n[1]);   // the sketch normal is the mesh's y axis
    ok(rel(r.stats.volume, 48000 - 500 + 100 * 30 * cos, 1e-6), `the boss is 100 · 30 · cos: ${r.stats.volume} expected ${48000 - 500 + 3000 * cos}`);
  }
  // refused: a face made by this step, a side face (normal in the sketch plane)
  const side = build({ dirOf: (part, r, x) => { const fc = r.faces.find((q) => q.type === 'plane' && Math.abs(q.n[0]) > 0.99); return { kind: 'normal', face: { name: fc.name, at: fc.at } }; } });
  const rs = run(side);
  ok(rs.results.get(side.f.id).status === 'error' && /sketch plane/.test(msg(rs, side.f)), `a side face is in the sketch plane: ${msg(rs, side.f)}`);
  const self = build({ dirOf: (part, r, x) => ({ kind: 'normal', face: { name: x.f.id + '.end', at: [0, 0, 0] } }) });
  const rf = run(self);
  ok(rf.results.get(self.f.id).status === 'error' && /chase/.test(msg(rf, self.f)), `a face this step makes: ${msg(rf, self.f)}`);
}
console.log('== through two points');
{
  const vref = (r, pos) => {   // the corner at `pos`: the end of an edge that reaches it
    const near = (q) => Math.hypot(q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]) < 1e-4;
    const e = r.edges.find((x) => near(x.a) || near(x.b));
    return { kind: 'vertex', edge: { faces: [...e.faces], at: [...e.at] }, p: pos };
  };
  const A = [-30, 20, 20], B = [30, 0, -20];   // mesh x, up, z: the top's near left corner, the far right bottom corner
  const dirOf = (part, r) => ({ kind: 'points', a: vref(r, A), b: vref(r, B) });
  const m = build({ dirOf }), r = run(m), st = r.results.get(m.f.id);
  const len = Math.hypot(60, 20, 40), cos = 20 / len;
  ok(st.status === 'ok' && rel(r.stats.volume, 48000 + 3000 * cos, 1e-9), `diagonal boss: ${r.stats.volume} expected ${48000 + 3000 * cos} ${st.message || ''}`);
  // the lean is toward -x, +z... (b - a turned to the up side = a - b): the top face of the boss is moved by 30 · tan along (-60, 40)/20
  const P0 = r.mesh.positions; let top0 = -Infinity; for (let i = 1; i < P0.length; i += 3) top0 = Math.max(top0, P0[i]);
  ok(rel(top0, 20 + 30 * cos, 1e-6), `the boss top is 30 cos above the block: ${top0}`);
  // the block 80 long: the lean follows (same corner names, nearest the stored point)
  const sk0 = m.part.features.find((f) => f.id === m.base.sketch ? false : false);
  const s0f = m.part.features.find((f) => f.type === 'sketch'), pts = s0f.sketch.entities.filter((e) => e.type === 'point');
  for (const q of pts) { if (Math.abs(q.x - 30) < 1e-9) q.x = 40; if (Math.abs(q.x + 30) < 1e-9) q.x = -40; }
  const r2 = run(m), st2 = r2.results.get(m.f.id), len2 = Math.hypot(80, 20, 40), cos2 = 20 / len2;
  ok(st2.status === 'ok' && rel(r2.stats.volume, 64000 + 3000 * cos2, 1e-9), `80 long: the lean follows: ${r2.stats.volume} expected ${64000 + 3000 * cos2} ${st2.message || ''}`);
  // the same two points
  const same = build({ dirOf: (part, r2_) => ({ kind: 'points', a: vref(r2_, A), b: vref(r2_, A) }) }), rs = run(same);
  ok(rs.results.get(same.f.id).status === 'error' && /same place/.test(msg(rs, same.f)), `the same point twice: ${msg(rs, same.f)}`);
  // a corner made by this step
  const own = build({ dirOf: (part, r_, x) => { const e = r_.edges.find((q) => q.faces.some((n) => n.startsWith(x.f.id + '.'))); return { kind: 'points', a: vref(r_, A), b: { kind: 'vertex', edge: { faces: [...e.faces], at: [...e.at] }, p: [...e.a] } }; } }), ro = run(own);
  ok(ro.results.get(own.f.id).status === 'error' && /chase/.test(msg(ro, own.f)), `a corner this step makes: ${msg(ro, own.f)}`);
  // a cut leans the same way
  const cut = build({ op: 'cut', props: { depth: 5 }, dirOf }), rc = run(cut);
  ok(rc.results.get(cut.f.id).status === 'ok' && rc.stats.volume < 48000, `a cut through the points: ${rc.stats.volume} ${msg(rc, cut.f)}`);
}
console.log('== length from the part (makeLength / lengthOff)');
{
  const PM = await import(DEV + 'params-measure.js'), PMU = await import(DEV + 'params-measure-ui.js'), PP = await import(DEV + 'params-part.js'), PRm = await import(DEV + 'params.js');
  const m = build({});
  let build0 = run(m);
  const faceIdx = (r, re) => r.faces.findIndex((x) => re.test(x.name));
  const pickFace = (r, i) => ({ kind: 'face', target: { build: r }, matrix: null, index: i, local: r.faces[i].at });
  const bottom = faceIdx(build0, new RegExp(m.base.id + '\\.start')), topI = faceIdx(build0, new RegExp(m.base.id + '\\.end'));
  const o = await PM.offers(build0, [pickFace(build0, bottom), pickFace(build0, topI)]);
  const dist = o.list.find((x) => x.kind === 'distance');
  ok(dist && rel(dist.value, 20, 1e-12), `the two faces give distance ${dist?.value}`);
  let status = '';
  const ctx = { THREE: null, view: null, part: () => m.part, regen: () => build0, commit: (label, fn) => fn(), rebuild: () => {}, status: (x) => { status = x; }, key: () => [m.part], on: () => true, changed: () => {}, settled: () => {}, problemsSync: () => {}, exact: () => null };
  const keeper = PMU.createMeasured(ctx);
  const r1 = keeper.makeLength(m.f, dist);
  ok(r1.ok && r1.name === 'Extrude2_length', `named after the step: ${r1.name} ${r1.error || ''}`);
  const pp = m.part.params;
  ok(pp.vars[0].measure.kind === 'distance' && pp.links[0].target === m.f.id + '.depth' && pp.links[0].expr === 'Extrude2_length' && m.f.depth === 20, `the depth equation: depth ${m.f.depth}, link ${JSON.stringify(pp.links[0])}`);
  // the block 35 high: measured again, written, built again: the boss is 35
  m.part.features.find((f) => f.id === m.base.id).depth = 35;
  let builds = 0, settler = PM.createSettler();
  for (;;) {
    PP.applyPartParams(m.part); build0 = run(m); builds++;
    const mm = await PM.remeasure(m.part.params, build0);
    if (settler.step([m.part], mm.moved) !== 'again') break;
    PM.write(m.part.params, mm.moved);
  }
  ok(m.f.depth === 35 && rel(build0.stats.volume, 60 * 40 * 35 + 100 * 35, 1e-9), `Extrude1 35 high: the boss depth follows to ${m.f.depth} after ${builds} builds`);
  // a second feature using the parameter keeps it
  const r2 = keeper.lengthOff(m.f);
  ok(r2.ok && r2.removed && r2.value === 35 && !m.part.params && m.f.depth === 35, `the x: number back (${r2.value}), the parameter removed`);
  // the parameter is kept when another equation uses it
  const k2 = keeper.makeLength(m.f, { ...dist, value: 35 });
  m.part.params.links.push({ target: m.base.id + '.depth', expr: 'Extrude2_length + 0' });
  const r3 = keeper.lengthOff(m.f);
  ok(r3.ok && !r3.removed && m.part.params.vars.some((v) => v.name === 'Extrude2_length'), 'the parameter stays when something else uses it');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
