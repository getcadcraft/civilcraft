#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-edge-run.mjs — MW.817: fillet and chamfer over a hole or notch beside the edge, and along an edge in several pieces,
 * on both kernels (manifold and OpenCascade in Node). Volumes against numeric integrals / closed forms.
 *   node tools/partcraft-test/test-edge-run.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18 = await import(DEV + 'i18n.js');
I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), B = await import(DEV + 'brep.js');
const FE = await import(DEV + 'face-edges.js'), ER = await import(DEV + 'edge-run.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
const oc = await occtInit({ print: () => {}, printErr: () => {} });
let bad = 0, good = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) good++; else bad++; };
const PI = Math.PI;
const build = (part, exact) => (exact ? B.regenerateBrep(part, oc) : K.regenerate(part, M));
const poly = (pts) => { const sk = S.newSketch(); pts.forEach((p, i) => S.addLine(sk, p, pts[(i + 1) % pts.length])); return sk; };
const base = (sk, h = 10) => { const part = P.newPart('Run'); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); return { part, ex: P.addFeature(part, 'extrude', { sketch: s.id, depth: h }) }; };
const square = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
const cut = (b, plane, sk, depth) => { const s = P.addFeature(b.part, 'sketch', { plane, sketch: sk }); P.addFeature(b.part, 'extrude', { sketch: s.id, depth, op: 'cut' }); return b; };
/** 6 mm hole whose rim is 1 mm from the +x edge, at height y along it. */
const holed = (y) => { const sk = poly(square); const c = S.addPoint(sk, 16, y); S.addCircle(sk, c, 3); return Object.assign(base(sk), { c, sk }); };
const notched = () => { const b = base(poly(square)); const sk = S.newSketch(); S.addRect(sk, [16, -3], [24, 3]); return cut(b, { kind: 'face', feature: b.ex.id, face: 'end' }, sk, 5); };
const sideHole = () => { const b = base(poly(square)); const sk = S.newSketch(); S.addCircle(sk, S.addPoint(sk, 0, 7.5), 1.5); return cut(b, { kind: 'fixed', n: [1, 0, 0], o: [20, 0, 0] }, sk, 8); };
const split = () => base(poly([[-20, -20], [20, -20], [20, 0], [20, 20], [-20, 20]]));
/** A square with R 5 corners (lines and arcs). */
const rounded = (R = 5) => { const sk = S.newSketch(), a = 20 - R;
  S.addLine(sk, [-a, -20], [a, -20]); S.addArc(sk, [a, -a], [a, -20], [20, -a]); S.addLine(sk, [20, -a], [20, a]); S.addArc(sk, [a, a], [20, a], [a, 20]);
  S.addLine(sk, [a, 20], [-a, 20]); S.addArc(sk, [-a, a], [-a, 20], [-20, a]); S.addLine(sk, [-20, a], [-20, -a]); S.addArc(sk, [-a, -a], [-20, -a], [-a, -20]); return sk; };
const topEdge = (res) => res.edges.find((e) => e.type === 'line' && Math.abs(e.at[0] - 20) < 1e-3 && Math.abs(e.at[1] - 10) < 1e-3);
const apply = (b, exact, type, inputs) => {
  const r0 = build(b.part, exact), e = topEdge(r0);
  const f = P.addFeature(b.part, type, { edges: [{ faces: [...e.faces], at: [...e.at] }], ...inputs });
  const res = build(b.part, exact), s = res.results.get(f.id);
  return { f, res, s, removed: r0.stats.volume - res.stats.volume };
};
const integral = (fn, a, z, n = 20000) => { let s = 0; for (let i = 0; i < n; i++) s += fn(a + (z - a) * (i + 0.5) / n); return s * (z - a) / n; };
const chord = (u, c, r) => (Math.abs(u - c) < r ? 2 * Math.sqrt(r * r - (u - c) ** 2) : 0);
/** Section depth at distance u from the edge, size 2; its area. */
const DEPTH = { chamfer: (u) => 2 - u, fillet: (u) => 2 - Math.sqrt(4 - (2 - u) ** 2) };
const AREA = { chamfer: 2, fillet: 4 * (1 - PI / 4) };
const HOLE = { chamfer: AREA.chamfer * 40 - integral((u) => DEPTH.chamfer(u) * chord(u, 4, 3), 0, 2), fillet: AREA.fillet * 40 - integral((u) => DEPTH.fillet(u) * chord(u, 4, 3), 0, 2) };
const close = (a, b, exact) => Math.abs(a - b) <= (exact ? 0.01 : Math.max(0.3, 0.01 * Math.abs(b)));
const sizeOf = (type) => (type === 'fillet' ? { r: 2 } : { d: 2 });

for (const exact of [false, true]) for (const type of ['chamfer', 'fillet']) {
  const tag = `${exact ? 'exact' : 'mesh '} ${type}`;
  const check = (b, want, m, extra = {}) => {
    const o = apply(b, exact, type, { ...sizeOf(type), ...extra });
    ok(o.s.status === 'ok' && close(o.removed, want, exact) && o.res.stats.bodies === 1, `${tag}: ${m} (${o.s.message || o.removed.toFixed(3)} / ${want.toFixed(3)})`);
    return o;
  };
  const h = check(holed(0), HOLE[type], 'hole 1 mm from the edge');
  ok(h.res.stats.genus === 1, `${tag}: the hole stays`);
  for (const y of [-10, 8]) check(holed(y), HOLE[type], `the hole at ${y}`);
  { const b = holed(0); apply(b, exact, type, sizeOf(type)); b.sk.entities.find((x) => x.id === b.c).y = 9;
    const res = build(b.part, exact); ok([...res.results.values()].every((r) => r.status === 'ok') && res.stats.genus === 1, `${tag}: the hole moved afterwards, the feature follows`); }
  { const b = sideHole(); const v0 = build(b.part, exact).stats.volume, o = apply(b, exact, type, sizeOf(type));
    const full = apply(base(poly(square)), exact, type, sizeOf(type)).removed;   // the same edge with no hole
    ok(o.s.status === 'ok' && v0 < 16000 && o.removed < full - 0.05 && o.removed > full - 2 && o.res.stats.bodies === 1, `${tag}: a hole in the side face 1 mm under the edge (${o.s.message || o.removed.toFixed(3)} of ${full.toFixed(3)})`); }
  check(notched(), AREA[type] * 34, 'one pick goes over a notch through the edge');
  check(split(), AREA[type] * 40, 'one pick takes both pieces of a split edge');
  if (!exact) check(split(), AREA[type] * 20, 'carrying on off: one piece', { run: false });
}

// (exact: OpenCascade itself carries on along touching pieces, whatever the tick says)
for (const exact of [false, true]) {
  const R = 5, s = 2, straight = 4 * (40 - 2 * R);
  const want = { chamfer: straight * 2 + 2 * PI * (R - s / 3) * 2, fillet: straight * AREA.fillet + 2 * PI * (R - s * (10 - 3 * PI) / (3 * (4 - PI))) * AREA.fillet };
  for (const type of ['chamfer', 'fillet']) {
    const o = apply(base(rounded()), exact, type, sizeOf(type));
    ok(o.s.status === 'ok' && Math.abs(o.removed - want[type]) <= (exact ? 0.01 : 1) && !o.s.warning, `${exact ? 'exact' : 'mesh '} ${type}: a rounded outline all round from one pick (${o.s.message || o.removed.toFixed(3)} / ${want[type].toFixed(3)})`);
  }
  const two = apply(base(rounded()), exact, 'chamfer', { d: 2, mode: 'two', d2: 3 });
  ok(two.s.status === 'ok' && Math.abs(two.removed - 441.6) < 1, `${exact ? 'exact' : 'mesh '} two distances keep their side all round (${two.removed.toFixed(3)})`);
  const w = apply(base(rounded()), exact, 'fillet', { r: 2, by: 'width', w: 2.8 });
  ok(w.s.status === 'ok' && w.res.results.get(w.f.id).radii.length === 1, `${exact ? 'exact' : 'mesh '} by width, all round (${w.s.message || w.removed.toFixed(3)})`);
  const nearArc = () => { const sk = rounded(8); S.addCircle(sk, S.addPoint(sk, 15.1, 15.1), 2.6); return base(sk); };
  const n = apply(nearArc(), exact, 'chamfer', { d: 2 });
  ok(n.s.status === 'ok' && n.res.stats.genus === 1, `${exact ? 'exact' : 'mesh '} a hole beside a corner arc (${n.s.message || n.removed.toFixed(3)})`);
}

{ // the face pick and the run itself, mesh kernel
  const res = build(base(rounded()).part, false), top = res.faces.findIndex((f) => f.type === 'plane' && f.n[1] > 0.9);
  const picked = FE.faceEdges(res, top);
  ok(picked.edges.length === 8 && picked.left === 0, `a face pick takes all eight pieces (${picked.edges.length}, left ${picked.left})`);
  ok(ER.edgeRun(res, picked.edges[0]).length === 8, 'the run goes round the whole outline once');
  const sq = build(base(poly(square)).part, false);
  ok(ER.edgeRun(sq, sq.edges.indexOf(topEdge(sq))).length === 1, 'a square corner is not carried round');
}
{ // a file keeps the flag; a file saved without it stays as it was
  const b = split(); apply(b, false, 'fillet', { r: 2 });
  const back = P.readPart(JSON.parse(JSON.stringify(b.part)));
  ok(back.features.at(-1).run === true, 'run is kept in the file');
}

console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
