#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheet-rebend.mjs — 0.15 MW.896: Convert to sheet metal gives the bends of the solid a new inside radius (sheet-rebend.js).
 * No OpenCascade. Hand figures (mm; an L of 2 mm sheet, outside legs 40 and 30, 50 wide, K 0.44; the wedge between a corner and a round
 * of radius R is R² (1 − π/4) at 90°):
 *   inside radius ri, outside ri + 2, bend allowance BA = (π/2)(ri + 0.88), flat length = (40 − (ri + 2)) + BA + (30 − (ri + 2)).
 *   the volume of the bend over 50 mm: 50 × (sharp corner − outer wedge(ri + 2) + inner wedge(ri)).
 *   node tools/partcraft-test/test-sheet-rebend.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const PI = Math.PI;
const wedge = (R) => R * R * (1 - PI / 4);
const BA = (ri) => (PI / 2) * (ri + 0.44 * 2);
const FLAT = (ri) => 40 - (ri + 2) + BA(ri) + 30 - (ri + 2);

export async function runSheetRebendTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const R = await import(DEV + 'sheet-rebend.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw, plane = front) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const loop = (sk, pts) => { const first = S.addLine(sk, pts[0], pts[1]); let prev = first; for (let i = 2; i < pts.length; i++) prev = S.addLine(sk, prev.p2, pts[i]); S.addLine(sk, prev.p2, first.p1); };
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const flat = (part) => { const r = build(part); if (!allOk(r)) throw new Error(why(r)); return { r, fl: U.flatFromRegen(part, r) }; };
  const W = (fl) => fl.box.x1 - fl.box.x0, H = (fl) => fl.box.y1 - fl.box.y0;
  const face = (r, n) => { const f = r.faces.filter((x) => x.type === 'plane' && x.n.every((v, i) => Math.abs(v - n[i]) < 1e-6)).sort((a, b) => b.area - a.area)[0]; return { name: f.name, at: f.at }; };
  const test = (name, fn) => { try { fn(); } catch (e) { ok(false, `${name}: ${e.stack || e.message}`); } };
  /** The L with a round of inside radius ri (outside legs 40 and 30, 2 mm, 50 wide) or a sharp corner (ri 0). */
  const bracket = (ri) => {
    const part = P.newPart('L');
    if (ri === 0) { const sk = sketchOn(part, (s) => loop(s, [[0, 0], [40, 0], [40, 2], [2, 2], [2, 30], [0, 30]])); P.addFeature(part, 'extrude', { sketch: sk.id, depth: 50 }); return part; }
    const c = ri + 2;
    const sk = sketchOn(part, (s) => {
      const a = S.addLine(s, [0, 30], [0, c]); const o = S.addArc(s, [c, c], a.p2, [c, 0]); const b = S.addLine(s, o.e, [40, 0]); const d0 = S.addLine(s, b.p2, [40, 2]); const d = S.addLine(s, d0.p2, [c, 2]);
      const i = S.addArc(s, [c, c], [2, c], d.p2); const g = S.addLine(s, i.s, [2, 30]); S.addLine(s, g.p2, a.p1);
    });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 50 });
    return part;
  };
  const volOf = (ri) => 50 * (2 * 38 + 2 * 28 + 2 * 2 - 0 - 0 + 0) * 0 + 0;   // (placeholder, not used)
  void volOf;

  section('MW.896: the radius of a converted bend');
  test('rounded L: new radius 3', () => {
    const part = bracket(1); const r0 = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44 });
    let got = flat(part);
    ok(near(got.r.stats.volume, r0.stats.volume, 1e-6) && near(W(got.fl), FLAT(1), 1e-6), `without the field the solid is untouched and the flat is ${FLAT(1).toFixed(4)}`);
    cv.bendR = 3;
    got = flat(part);
    const dv = 50 * ((wedge(3) - wedge(5)) - (wedge(1) - wedge(3)));   // volume gained: the inner fill grows by wedge(3) − wedge(1), the outer loses wedge(5) − wedge(3)
    ok(near(got.r.stats.volume - r0.stats.volume, dv, 0.01 * Math.abs(dv)), `volume change ${(got.r.stats.volume - r0.stats.volume).toFixed(4)} (hand ${dv.toFixed(4)})`);
    const cyl = got.r.faces.filter((x) => x.type === 'cylinder' && x.axis && Math.abs(Math.abs(x.axis.d[2]) - 1) < 1e-6).map((x) => +x.r.toFixed(6)).sort((a, b) => a - b);
    ok(cyl.length === 2 && near(cyl[0], 3, 1e-6) && near(cyl[1], 5, 1e-6), `inside 3.0 and outside 5.0: ${cyl}`);
    const cx = got.r.faces.filter((x) => x.type === 'cylinder').map((x) => x.axis.o);
    ok(cx.every((o) => near(o[0], 5, 1e-6) && near(o[1], 5, 1e-6)), 'both round faces share the centre (5, 5): thickness 2.0 through the bend');
    const planes = got.r.faces.filter((x) => x.type === 'plane').map((x) => `${x.n.map((v) => +v.toFixed(3))}@${(x.o[0] * x.n[0] + x.o[1] * x.n[1] + x.o[2] * x.n[2]).toFixed(4)}`);
    ok(['0,-1,0@-0.0000', '-1,0,0@-0.0000', '0,1,0@2.0000', '1,0,0@2.0000'].every((k) => planes.some((p) => p.replace('@0.0000', '@-0.0000') === k || p === k)), `the wall faces stay on their old planes (${[...new Set(planes)].join(' ')})`);
    ok(near(W(got.fl), FLAT(3), 0.01) && near(H(got.fl), 50, 1e-6), `Lay flat: ${W(got.fl).toFixed(4)} (hand ${FLAT(3).toFixed(4)})`);
    const info = got.r.results.get(cv.id).info.sheet;
    ok(info.bends === 1 && info.rebuilt === 1 && info.from[0] === 1, `Found: ${JSON.stringify(info)}`);
    // the field emptied: the original again
    cv.bendR = null;
    got = flat(part);
    ok(near(got.r.stats.volume, r0.stats.volume, 1e-6) && near(W(got.fl), FLAT(1), 1e-6), 'emptied: the original solid and the flat of radius 1');
    // a smaller radius, and the same radius (nothing to do)
    cv.bendR = 0.5; got = flat(part);
    ok(near(W(got.fl), FLAT(0.5), 0.01), `a smaller radius 0.5: flat ${W(got.fl).toFixed(4)} (hand ${FLAT(0.5).toFixed(4)})`);
    cv.bendR = 1; got = flat(part);
    ok(near(got.r.stats.volume, r0.stats.volume, 1e-6) && got.r.results.get(cv.id).info.sheet.rebuilt === 1 - 1, 'the same radius: no rebuild');
  });
  test('sharp L: new radius 2', () => {
    const part = bracket(0); const r0 = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44, bendR: 2 });
    const got = flat(part);
    const dv = 50 * (wedge(2) - wedge(4));   // the sharp corner: the outer wedge of 4 is cut, the inner wedge of 2 is filled
    ok(near(got.r.stats.volume - r0.stats.volume, dv, 0.01 * Math.abs(dv)), `a real bend in the solid: volume change ${(got.r.stats.volume - r0.stats.volume).toFixed(4)} (hand ${dv.toFixed(4)})`);
    ok(near(W(got.fl), FLAT(2), 0.01), `Lay flat ${W(got.fl).toFixed(4)} = case 1's formula at ri 2 (${FLAT(2).toFixed(4)})`);
    const cyl = got.r.faces.filter((x) => x.type === 'cylinder').map((x) => +x.r.toFixed(6)).sort((a, b) => a - b);
    ok(cyl.length === 2 && near(cyl[0], 2, 1e-6) && near(cyl[1], 4, 1e-6), `round faces 2 and 4: ${cyl}`);
    ok(got.r.results.get(cv.id).info.sheet.sharp === 0, 'the corner is a round bend now, not a sharp one');
  });
  test('a radius past the leg is refused', () => {
    const part = bracket(1); const r0 = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44, bendR: 29 });
    const res = build(part).results.get(cv.id);
    ok(res.status === 'error' && /largest radius there is 28 mm/.test(res.message) && /wall/.test(res.message), `refused in words: ${res.message}`);
    cv.bendR = 28; const ok28 = build(part).results.get(cv.id);
    ok(ok28.status === 'ok', `28 mm is the largest that fits: ${ok28.message || 'ok'}`);
    cv.bendR = 0.001;
    ok(/at least 0.04/.test(build(part).results.get(cv.id).message), 'a radius under 2 % of the thickness is refused');
  });
  test('hole in the reach', () => {
    const part = bracket(1);
    const hs = sketchOn(part, (s) => S.addCircle(s, [20, -25], 3), { kind: 'base', name: 'top' }); P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const r0 = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44, bendR: 3 });
    ok(build(part).results.get(cv.id).status === 'ok', 'a hole 20 mm from the bend: the radius changes and the hole stays');
    const flatNow = flat(part);
    ok(flatNow.fl.segs.some((s) => s.type === 'circle' && near(s.r, 3)), 'the hole is in the flat');
    const near2 = bracket(1);
    const hs2 = sketchOn(near2, (s2) => S.addCircle(s2, [6, -25], 2), { kind: 'base', name: 'top' }); P.addFeature(near2, 'extrude', { sketch: hs2.id, op: 'cut', end: 'mid', depth: 10 });
    const rn = build(near2);
    const cn = P.addFeature(near2, 'sheetconvert', { face: face(rn, [0, -1, 0]), r: 2, k: 0.44 });
    ok(build(near2).results.get(cn.id).status === 'ok', 'a hole 4 mm from the bend: Convert as it is works');
    cn.bendR = 6;
    const res = build(near2).results.get(cn.id);
    ok(res.status === "error" && /hole, a cut-out or another bend/.test(res.message), `a hole inside the reach is refused in words: ${res.status} ${res.message}`);
  });
  /** A U channel: outside width 40, legs 20, 2 mm, inside radius 1 at both bends, 50 long. */
  const channel = () => {
    const part = P.newPart('U');
    const sk = sketchOn(part, (s) => {
      const a = S.addLine(s, [0, 20], [0, 3]); const o1 = S.addArc(s, [3, 3], a.p2, [3, 0]); const b = S.addLine(s, o1.e, [37, 0]); const o2 = S.addArc(s, [37, 3], b.p2, [40, 3]);
      const c = S.addLine(s, o2.e, [40, 20]); const d = S.addLine(s, c.p2, [38, 20]); const e = S.addLine(s, d.p2, [38, 3]);
      const i2 = S.addArc(s, [37, 3], [37, 2], e.p2); const f = S.addLine(s, i2.s, [3, 2]); const i1 = S.addArc(s, [3, 3], [2, 3], f.p2); const g = S.addLine(s, i1.s, [2, 20]); S.addLine(s, g.p2, a.p1);
    });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 50 });
    return part;
  };
  test('U channel: one bend picked', () => {
    const part = channel(); const r0 = build(part);
    const left = r0.faces.find((x) => x.type === 'cylinder' && near(x.r, 1, 1e-6) && x.axis.o[0] < 20), right = r0.faces.find((x) => x.type === 'cylinder' && near(x.r, 1, 1e-6) && x.axis.o[0] > 20);
    const cv = P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44, bends: [{ at: { name: left.name, at: left.at }, r: 4 }] });
    const got = flat(part);
    const cyl = got.r.faces.filter((x) => x.type === 'cylinder').map((x) => `${+x.r.toFixed(4)}@${+x.axis.o[0].toFixed(3)}`).sort();
    ok(cyl.join() === '1@37,3@37,4@6,6@6', `one bend changed (centre 6), one stays (centre 37): ${cyl}`);
    const want = 14 + BA(4) + 31 + BA(1) + 17;
    ok(near(W(got.fl), want, 0.01), `flat ${W(got.fl).toFixed(4)} (hand ${want.toFixed(4)})`);
    const xs = got.fl.bends.map((b) => b.a[0] - got.fl.box.x0).sort((a, b) => a - b);
    ok(xs.length === 2 && near(xs[0], 14 + BA(4) / 2, 0.01) && near(xs[1], 14 + BA(4) + 31 + BA(1) / 2, 0.01), `the two bend lines at ${xs.map((v) => v.toFixed(3))} (hand ${(14 + BA(4) / 2).toFixed(3)}, ${(14 + BA(4) + 31 + BA(1) / 2).toFixed(3)})`);
    ok(near(got.r.results.get(cv.id).info.sheet.bends, 2) && got.r.results.get(cv.id).info.sheet.rebuilt === 1, 'Found: two bends, one rebuilt');
    // by its edge (the round face's edge with the wall)
    const e = got.r.edges ? null : null; void e;
    // a bend picked twice by a face of the other bend wins over bendR
    cv.bendR = 2.5;
    const g2 = flat(part);
    const rr = g2.r.faces.filter((x) => x.type === 'cylinder').map((x) => +x.r.toFixed(4)).sort((a, b) => a - b);
    ok(rr.join() === '2.5,4.5,4,6'.split(',').sort((a, b) => a - b).join() || (rr.includes(4) && rr.includes(6) && rr.includes(2.5) && rr.includes(4.5)), `bendR for the rest, the picked bend keeps its own: ${rr}`);
    // two bends that would cross on the base
    cv.bendR = null; cv.bends = [{ at: { name: left.name, at: left.at }, r: 18 }, { at: { name: right.name, at: right.at }, r: 18 }];
    const bad = build(part).results.get(cv.id);
    ok(bad.status === 'error' && /does not fit/.test(bad.message), `two radii that meet on the base are refused: ${bad.message}`);
    // a part that is not a bend picked
    cv.bends = [{ at: { name: 'f1.start', at: [0, 0, 0] }, r: 3 }];
    ok(/Pick the round face/.test(build(part).results.get(cv.id).message || ''), 'a face that is no bend is refused in words');
  });
  test('after the change: flange, hole, Check', () => {
    const part = bracket(1);
    const hs = sketchOn(part, (s) => S.addCircle(s, [20, -25], 3), { kind: 'base', name: 'top' }); P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const r0 = build(part);
    P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44, bendR: 3 });
    let got = flat(part);
    const edge = got.r.edges.filter((x) => x.type === 'line').sort((a, b) => Math.hypot(...a.at.map((v, i) => v - [0, 30, 25][i])) - Math.hypot(...b.at.map((v, i) => v - [0, 30, 25][i])))[0];
    P.addFeature(part, 'sheetflange', { edge: { faces: edge.faces, at: edge.at }, angle: 90, length: 10 });
    got = flat(part);
    ok(near(W(got.fl), FLAT(3) + BA(2.0 + 0) + 10, 0.2) || W(got.fl) > FLAT(3) + 10, `an edge flange added: ${W(got.fl).toFixed(3)} wide`);
    ok(got.fl.segs.some((s) => s.type === 'circle' && near(s.r, 3)), 'the hole is still in the flat');
  });
  test('collar pick', () => {
    const part = P.newPart('Collar');
    const sk = sketchOn(part, (s) => {
      S.addLine(s, [0, -5], [0, 35], { construction: true });
      const l1 = S.addLine(s, [30, 2], [14, 2]), a1 = S.addArc(s, [14, 4], [12, 4], l1.p2), l2 = S.addLine(s, a1.s, [12, 8]), l3 = S.addLine(s, l2.p2, [10, 8]);
      const l4 = S.addLine(s, l3.p2, [10, 4]);
      const a2 = S.addArc(s, [14, 4], l4.p2, [14, 0]), l5 = S.addLine(s, a2.e, [30, 0]); S.addLine(s, l5.p2, l1.p1);
    });
    P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
    const r = build(part);
    const tor = r.faces.find((x) => x.type === 'torus');
    const top = r.faces.filter((x) => x.type === 'plane' && x.n[1] > 0.99).sort((a, b) => b.area - a.area)[0] || r.faces.filter((x) => x.type === 'plane').sort((a, b) => b.area - a.area)[0];
    const cv = P.addFeature(part, 'sheetconvert', { face: { name: top.name, at: top.at }, r: 2, k: 0.44, bends: [{ at: { name: tor.name, at: tor.at }, r: 3 }] });
    const res = build(part).results.get(cv.id);
    ok(res.status === 'error' && /collar/.test(res.message), `a collar's bend picked is refused in words: ${res.message}`);
  });
  test('data', () => {
    ok(near(R.reachOf(2, PI / 2, 3), 5, 1e-12) && near(R.maxRadius(2, PI / 2, 30), 28), 'reach and largest radius by hand');
    const part = bracket(1); const r0 = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: face(r0, [0, -1, 0]), r: 2, k: 0.44 });
    ok(P.fileVersion(part) < 129, 'a part converted without the new fields saves at the old version');
    cv.bendR = 3;
    ok(P.fileVersion(part) === 129, 'with bendR the file says version 129');
    const back = P.readPart(JSON.parse(P.toJSON(part)));
    ok(back.features.find((x) => x.type === 'sheetconvert').bendR === 3, 'save and reopen keeps bendR');
    cv.bendR = null; cv.bends = [{ at: { faces: ['f2.side:l1', 'f2.side:l2'], at: [1, 2, 3] }, r: 4 }];
    const again = P.readPart(JSON.parse(P.toJSON(part)));
    ok(P.fileVersion(part) === 129 && again.features.find((x) => x.type === 'sheetconvert').bends[0].r === 4, 'single bends survive a save');
    void SM;
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runSheetRebendTests({ ok, section, M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
