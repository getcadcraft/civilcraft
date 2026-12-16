#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-rim-round.mjs — MW.773: fillet and chamfer on round rims, mesh kernel only (manifold in Node, no OpenCascade).
 * Volumes against the closed forms (to the faceting), the four cases (hole mouth, boss top, boss foot, blind-hole bottom),
 * the named faces and edges, the face pick, a changed diameter, two-distance / angle / width, and every refusal.
 *   node tools/partcraft-test/test-rim-round.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18 = await import(DEV + 'i18n.js');
I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), FE = await import(DEV + 'face-edges.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let bad = 0, good = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) good++; else bad++; };
const PI = Math.PI, near = (a, b, t) => Math.abs(a - b) <= t;

/** A part on the top plane: an outline (rectangle or circles) extruded `h`; more features added by `more`. */
const block = (w, d, h, holes = []) => {
  const part = P.newPart('Rim'), sk = S.newSketch();
  S.addRect(sk, [-w / 2, -d / 2], [w / 2, d / 2]);
  for (const [x, y, r] of holes) S.addCircle(sk, S.addPoint(sk, x, y), r);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: h });
  return { part, sk, ex };
};
/** A round boss of radius r, height h on the block's top face (added), or a blind hole of depth h (cut). */
const onTop = (b, r, h, op) => {
  const sk = S.newSketch();
  S.addCircle(sk, S.addPoint(sk, 0, 0), r);
  const s = P.addFeature(b.part, 'sketch', { plane: { kind: 'face', feature: b.ex.id, face: 'end' }, sketch: sk });
  P.addFeature(b.part, 'extrude', { sketch: s.id, depth: h, ...(op === 'cut' ? { op: 'cut' } : {}) });
  return b;
};
const build = (part) => K.regenerate(part, M);
const ref = (e) => ({ faces: [...e.faces], at: [...e.at] });
/** The full circles of radius r, at height y. */
const rims = (res, r, y) => res.edges.filter((e) => e.type === 'circle' && near(e.circ.r, r, 1e-3) && near(e.circ.c[1], y, 1e-4));
const st = (res, f) => res.results.get(f.id);
/** Adds a fillet/chamfer on the edges, builds, returns what was taken away (negative = added) and the status. */
const apply = (part, type, edges, inputs) => {
  const v0 = build(part).stats.volume;
  const f = P.addFeature(part, type, { edges: edges.map(ref), ...inputs });
  const res = build(part);
  return { f, res, s: st(res, f), removed: v0 - res.stats.volume };
};
// closed forms (Pappus): the corner region's area times 2 pi times the radius of its centroid
const chamferVol = (R, a, b, ur) => PI * a * b * (R + ur * a / 3);
const filletVol = (R, s, ur) => { const A = s * s * (1 - PI / 4), xbar = s * (10 - 3 * PI) / (3 * (4 - PI)); return 2 * PI * (R + ur * xbar) * A; };
const faceted = (a, b) => Math.abs(a - b) <= Math.max(0.006 * Math.abs(b), 0.02);
const faceOf = (res, name) => res.faces.filter((x) => x.name === name);

{ // 1. 40 x 40 x 10 with a 10 mm hole, 1 mm chamfer on the top rim
  const b = block(40, 40, 10, [[0, 0, 5]]);
  const r0 = build(b.part);
  const e = rims(r0, 5, 10);
  ok(e.length === 1, `one top rim on the drilled plate (${e.length})`);
  const top = r0.faces.findIndex((f) => f.name === b.ex.id + '.end');
  const got = FE.faceEdges(r0, top);
  ok(got.edges.length === 5 && got.left === 0, `face pick on the top: ${got.edges.length} edges, ${got.left} left out`);
  const a = apply(b.part, 'chamfer', e, { d: 1 });
  ok(a.s.status === 'ok' && faceted(a.removed, chamferVol(5, 1, 1, 1)), `chamfer 1 on the hole mouth: removed ${a.removed.toFixed(4)} (closed form ${chamferVol(5, 1, 1, 1).toFixed(4)}) ${a.s.message || ''}`);
  const nf = faceOf(a.res, a.f.id + '.bevel:0');
  ok(nf.length === 1 && nf[0].type === 'cone', `the new face: ${nf.map((x) => x.name + ' ' + x.type)}`);
  ok(rims(a.res, 6, 10).length === 1 && rims(a.res, 5, 9).length === 1, 'its two edges are circles r 6 on top and r 5 one mm down');
  // change the hole to 14
  const c = b.part.features[0].sketch.entities.find((x) => x.type === 'circle');
  c.r = 7;
  const r2 = build(b.part);
  const before = build({ ...b.part, features: b.part.features.slice(0, -1) }).stats.volume;
  ok(st(r2, a.f).status === 'ok' && faceted(before - r2.stats.volume, chamferVol(7, 1, 1, 1)), `hole 14: the chamfer follows, removed ${(before - r2.stats.volume).toFixed(4)} (${chamferVol(7, 1, 1, 1).toFixed(4)}) ${st(r2, a.f).message || ''}`);
}
{ // both rims of one hole, bottom too
  const b = block(40, 40, 10, [[0, 0, 5]]);
  const r0 = build(b.part);
  const a = apply(b.part, 'fillet', [...rims(r0, 5, 10), ...rims(r0, 5, 0)], { r: 2 });
  ok(a.s.status === 'ok' && faceted(a.removed, 2 * filletVol(5, 2, 1)), `2 mm on both mouths: removed ${a.removed.toFixed(3)} (${(2 * filletVol(5, 2, 1)).toFixed(3)}) ${a.s.message || ''}`);
  ok(faceOf(a.res, a.f.id + '.blend:0')[0]?.type === 'torus' && faceOf(a.res, a.f.id + '.blend:1')[0]?.type === 'torus', 'both new faces are named tori');
}
{ // 2. a boss: top (remove) and foot (add)
  const make = () => onTop(block(40, 40, 6), 8, 10);
  const b = make();
  const r0 = build(b.part);
  const top = rims(r0, 8, 16), foot = rims(r0, 8, 6);
  ok(top.length === 1 && foot.length === 1, `boss: a top rim and a foot rim (${top.length}, ${foot.length})`);
  const a = apply(b.part, 'fillet', top, { r: 2 });
  ok(a.s.status === 'ok' && faceted(a.removed, filletVol(8, 2, -1)), `boss top: removed ${a.removed.toFixed(3)} (${filletVol(8, 2, -1).toFixed(3)}) ${a.s.message || ''}`);
  const b2 = make(), r2 = build(b2.part);
  const c = apply(b2.part, 'fillet', rims(r2, 8, 6), { r: 2 });
  ok(c.s.status === 'ok' && c.removed < 0 && faceted(-c.removed, filletVol(8, 2, 1)), `boss foot: added ${(-c.removed).toFixed(3)} (${filletVol(8, 2, 1).toFixed(3)}) ${c.s.message || ''}`);
  ok(faceOf(c.res, c.f.id + '.blend:0')[0]?.type === 'torus', 'foot: a named torus face');
  const b3 = make(), r3 = build(b3.part);
  const d = apply(b3.part, 'chamfer', rims(r3, 8, 6), { d: 1.5 });
  ok(d.s.status === 'ok' && faceted(-d.removed, chamferVol(8, 1.5, 1.5, 1)), `boss foot chamfer: added ${(-d.removed).toFixed(3)} (${chamferVol(8, 1.5, 1.5, 1).toFixed(3)}) ${d.s.message || ''}`);
  const b4 = make(), r4 = build(b4.part);
  const g = apply(b4.part, 'chamfer', rims(r4, 8, 16), { d: 1 });
  ok(g.s.status === 'ok' && faceted(g.removed, chamferVol(8, 1, 1, -1)), `boss top chamfer: removed ${g.removed.toFixed(3)} (${chamferVol(8, 1, 1, -1).toFixed(3)}) ${g.s.message || ''}`);
}
{ // blind hole: bottom (add) and mouth
  const make = () => onTop(block(40, 40, 12), 6, 8, 'cut');
  const b = make(), r0 = build(b.part);
  const bottom = rims(r0, 6, 4), mouth = rims(r0, 6, 12);
  ok(bottom.length === 1 && mouth.length === 1, `blind hole rims (${bottom.length}, ${mouth.length})`);
  const a = apply(b.part, 'fillet', bottom, { r: 2 });
  ok(a.s.status === 'ok' && a.removed < 0 && faceted(-a.removed, filletVol(6, 2, -1)), `blind bottom: added ${(-a.removed).toFixed(3)} (${filletVol(6, 2, -1).toFixed(3)}) ${a.s.message || ''}`);
  ok(faceOf(a.res, a.f.id + '.blend:0')[0]?.type === 'torus', 'bottom: a named torus face');
  const b2 = make(), r2 = build(b2.part);
  const c = apply(b2.part, 'chamfer', rims(r2, 6, 4), { d: 1 });
  ok(c.s.status === 'ok' && faceted(-c.removed, chamferVol(6, 1, 1, -1)), `blind bottom chamfer: added ${(-c.removed).toFixed(3)} (${chamferVol(6, 1, 1, -1).toFixed(3)}) ${c.s.message || ''}`);
}
{ // chamfer two distances, distance and angle, flipped; fillet by width
  const run = (type, inputs) => { const b = block(40, 40, 10, [[0, 0, 5]]); return apply(b.part, type, rims(build(b.part), 5, 10), inputs); };
  const two = run('chamfer', { d: 1, mode: 'two', d2: 2 }), flip = run('chamfer', { d: 1, mode: 'two', d2: 2, flip: true });
  const v = [chamferVol(5, 1, 2, 1), chamferVol(5, 2, 1, 1)];
  ok(two.s.status === 'ok' && flip.s.status === 'ok' && v.some((x) => faceted(two.removed, x)) && v.some((x) => faceted(flip.removed, x)) && !near(two.removed, flip.removed, 0.5), `two distances 1 / 2: ${two.removed.toFixed(3)}, flipped ${flip.removed.toFixed(3)} (${v.map((x) => x.toFixed(3))})`);
  const ang = run('chamfer', { d: 1, mode: 'angle', angle: 30 }), t = Math.tan(30 * PI / 180);
  ok(ang.s.status === 'ok' && [chamferVol(5, 1, t, 1), chamferVol(5, t, 1, 1)].some((x) => faceted(ang.removed, x)), `distance 1 at 30 degrees: ${ang.removed.toFixed(3)}`);
  const w = run('fillet', { r: 2, by: 'width', w: 3 });
  ok(w.s.status === 'ok' && near(w.s.radii[0].r, 3 / Math.SQRT2, 1e-9) && faceted(w.removed, filletVol(5, 3 / Math.SQRT2, 1)), `width 3: radius ${w.s.radii?.[0]?.r}, removed ${w.removed.toFixed(3)}`);
}
{ // refusals
  const say = (part, type, edges, inputs, re, label) => {
    const a = apply(part, type, edges, inputs);
    ok(a.s.status === 'error' && re.test(a.s.message) && near(a.removed, 0, 1e-6), `${label}: ${a.s.message}`);
  };
  let b = block(40, 40, 4, [[0, 0, 5]]);
  say(b.part, 'fillet', rims(build(b.part), 5, 4), { r: 6 }, /wall is only 4 mm high.*4 mm/, '6 mm round on a 4 mm plate');
  b = onTop(block(40, 40, 6), 3, 20);
  say(b.part, 'fillet', rims(build(b.part), 3, 26), { r: 4 }, /radius is only 3 mm/, 'larger than the boss radius');
  b = block(20, 20, 10, [[0, 0, 8]]);
  say(b.part, 'chamfer', rims(build(b.part), 8, 10), { d: 3 }, /only 2 mm wide/, 'wider than the face');
  b = block(60, 40, 10, [[-7, 0, 5], [7, 0, 5]]);
  say(b.part, 'chamfer', rims(build(b.part), 5, 10), { d: 2.5 }, /together/, 'two holes 4 mm apart');
  b = block(40, 40, 3, [[0, 0, 5]]);
  const r = build(b.part);
  say(b.part, 'fillet', [...rims(r, 5, 3), ...rims(r, 5, 0)], { r: 2 }, /together/, 'both mouths of a 3 mm plate');
  // part of a circle: an outline with a half-round end
  const part = P.newPart('Slot'), sk = S.newSketch();
  const p = (x, y) => S.addPoint(sk, x, y);
  const a1 = p(0, -5), a2 = p(20, -5), a3 = p(20, 5), a4 = p(0, 5), c = p(20, 0);
  S.addLine(sk, a1, a2); S.addArc(sk, c, a2, a3); S.addLine(sk, a3, a4); S.addLine(sk, a4, a1);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 8 });
  const rs = build(part), arc = rs.edges.filter((e) => e.type === 'circle' && near(e.circ.c[1], 8, 1e-6));
  ok(arc.length === 1, `an arc edge on the top (${rs.edges.filter((e) => e.type !== 'line').map((e) => e.type)})`);
  if (arc.length) say(part, 'fillet', arc, { r: 1, run: false }, /only part of a circle/, 'a partial arc, not carrying on');   // MW.817: carrying on builds it, test-edge-run
}

console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
