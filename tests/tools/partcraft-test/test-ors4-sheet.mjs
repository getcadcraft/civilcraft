#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ors4-sheet.mjs — 0.12 ORS4.3: sheet metal on the mesh kernel (sheet-mesh.js) and its flat pattern (sheet-unfold.js).
 * No OpenCascade. Every flat length is checked against a bend allowance worked by hand (the numbers are written out below,
 * not taken from the code under test): BA = θ (r + K t), deduction BD = 2 (r + t) tan(θ/2) − BA.
 *   node tools/partcraft-test/test-ors4-sheet.mjs [--verbose]    (or runOrs4SheetTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const PI = Math.PI;

// ---- worked by hand (mm, K = 0.44)
const BA90_22 = 4.523893421169302;    // 90°, r 2, t 2:   (π/2)(2 + 0.88)  = 1.5707963267949 × 2.88
const BA45_22 = 2.261946710584651;    // 45°, r 2, t 2:   half of it
const BA90_21 = 3.832743037379548;    // 90°, r 2, t 1:   (π/2)(2 + 0.44)  = 1.5707963267949 × 2.44
const BA90_11 = 2.261946710584651;    // 90°, r 1, t 1:   (π/2)(1 + 0.44)
const BA_CLOSED = 1.3823007675795091; // 180°, r 0, t 1:  π × 0.44
const BA_OPEN = 4.523893421169302;    // 180°, r 1, t 1:  π × 1.44
const BA_TEAR = 5.277875658030853;    // 210°, r 1, t 1:  (7π/6) × 1.44
const BA_ROLL = 11.498229112138642;   // 270°, r 2, t 1:  (3π/2) × 2.44

export async function runOrs4SheetTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const EX = await import(DEV + 'export.js');
  const X2 = await import(DEV + 'dxf2000-export.js');
  const I18N = await import(DEV + 'i18n.js');
  const PROB = await import(DEV + 'problems-partcraft.js'), SUI = await import(DEV + 'sheet-ui.js');   // MW.277
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw, plane = front) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const chain = (sk, pts) => { let prev = null; for (let i = 0; i + 1 < pts.length; i++) prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); };
  const loop = (sk, pts) => { const first = S.addLine(sk, pts[0], pts[1]); let prev = first; for (let i = 2; i < pts.length; i++) prev = S.addLine(sk, prev.p2, pts[i]); S.addLine(sk, prev.p2, first.p1); };
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const flat = (part) => { const r = build(part); if (!allOk(r)) throw new Error(why(r)); return { r, fl: U.flatFromRegen(part, r) }; };
  const W = (fl) => fl.box.x1 - fl.box.x0, H = (fl) => fl.box.y1 - fl.box.y0;
  const kinds = (fl) => fl.segs.reduce((m, s) => ({ ...m, [s.type]: (m[s.type] || 0) + 1 }), {});
  /** A w × h plate on the front plane, t thick; edge(i): the top face's edge bottom, right, top, left. */
  const plate = (w = 100, h = 60, t = 2, r = 2, extra = {}) => {
    const part = P.newPart('Bracket'); let ids;
    const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [w, h]); ids = s.entities.filter((e) => e.type === 'line').map((e) => e.id); });
    const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t, r, k: 0.44, ...extra });
    const mids = [[w / 2, 0, t], [w, h / 2, t], [w / 2, h, t], [0, h / 2, t]];
    return { part, base, edge: (i) => ({ faces: [`${base.id}.end`, `${base.id}.side:${ids[i]}`], at: mids[i] }) };
  };
  const edgeNear = (r, at, type = 'line') => { const e = r.edges.filter((x) => x.type === type).sort((a, b) => Math.hypot(...a.at.map((v, i) => v - at[i])) - Math.hypot(...b.at.map((v, i) => v - at[i])))[0]; return { faces: [...e.faces], at: [...e.at] }; };
  const test = (name, fn) => { try { fn(); } catch (e) { ok(false, `${name}: ${e.stack || e.message}`); } };

  section('ORS4.3: edge flange, reliefs, holes (mesh kernel)');
  test('edge flange', () => {
    const { part, edge } = plate();
    const f = P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20 });
    let { r, fl } = flat(part);
    ok(r.stats.bodies === 1 && near(r.stats.bbox.max[1], 64, 1e-6) && near(r.stats.bbox.max[2], 24, 1e-6), '90° flange: one body, outside face at y 64, top at z 24');
    ok(kinds(fl).line === 4 && near(W(fl), 100) && near(H(fl), 60 + BA90_22 + 20) && near(fl.area, 100 * (80 + BA90_22), 1e-8), `flat 100 × (60 + ${BA90_22} + 20) = ${H(fl)}`);
    ok(fl.bends.length === 1 && near(fl.bends[0].a[1], 60 + BA90_22 / 2) && near(Math.abs(fl.bends[0].b[0] - fl.bends[0].a[0]), 100) && fl.bends[0].up && near(fl.bends[0].ba, BA90_22, 1e-12) && near(fl.bends[0].deduction, 8 - BA90_22, 1e-12), 'bend line in the middle of the bend, UP, allowance and deduction 8 − BA');
    f.offsets = [10, 10]; ({ fl } = flat(part));
    ok(near(fl.area, 6000 - 16 + 80 * (BA90_22 + 20), 1e-6) && kinds(fl).line === 12 && near(Math.min(fl.bends[0].a[0], fl.bends[0].b[0]), 10) && near(Math.max(fl.bends[0].a[0], fl.bends[0].b[0]), 90), 'offsets 10 / 10: two 2 × 4 reliefs as notches, 12 lines, bend line x 10…90');
    f.offsets = [0, 0]; f.flip = true; ({ r, fl } = flat(part));
    ok(near(r.stats.bbox.min[2], -22, 1e-6) && near(H(fl), 80 + BA90_22) && !fl.bends[0].up, 'flipped: bends down, the same flat, marked DOWN');
    f.flip = false; f.angle = 45; ({ fl } = flat(part));
    ok(near(H(fl), 80 + BA45_22), `45°: 60 + ${BA45_22} + 20`);
    f.angle = 90;
    const hs = sketchOn(part, (s) => S.addCircle(s, [30, 30], 5)); P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const ls = sketchOn(part, (s) => S.addCircle(s, [50, -14], 3), { kind: 'base', name: 'top' }); P.addFeature(part, 'extrude', { sketch: ls.id, op: 'cut', end: 'mid', depth: 200 });
    ({ fl } = flat(part));
    const circles = fl.segs.filter((s) => s.type === 'circle').sort((a, b) => b.r - a.r);
    ok(circles.length === 2 && near(circles[0].r, 5) && near(circles[0].c[0], 30, 1e-4) && near(circles[1].c[1], 60 + BA90_22 + 10, 1e-4), 'a hole in the plate and one in the leg: true circles, the leg one at y 60 + BA + 10');
    ok(near(fl.area, 100 * (80 + BA90_22) - 34 * PI, 1e-6), 'area less both holes');
    const dxf = EX.dxfFlat(fl);
    ok(dxf.counts.line === 4 && dxf.counts.circle === 2 && dxf.counts.bend === 1 && X2.dxf2000Flat(fl).counts.circle === 2, 'DXF R12 and R2000 from the same flat');
  });

  section('ORS4.3: bent base flange: cuts through bends, flanges on it');
  test('bent', () => {
    const U0 = () => { const part = P.newPart('Channel'); const sk = sketchOn(part, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]])); P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44, depth: 50 }); return part; };
    const L = 84 + 2 * BA90_22;   // legs 26, 32, 26 between the bends (thickness inside, so the drawn face is the outer one: setback 4)
    let part = U0(), { r, fl } = flat(part);
    ok(fl.kind === 'bent' && near(W(fl), L) && near(H(fl), 50) && kinds(fl).line === 4 && fl.bends.length === 2 && near(fl.bends[0].a[0], 26 + BA90_22 / 2) && fl.bends.every((b) => !b.up), `U channel: ${L} × 50, two bends down`);
    const hs = sketchOn(part, (s) => S.addCircle(s, [2, -25], 1.5), { kind: 'base', name: 'top' });
    P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'blind', depth: 10, two: true, depth2: 10 });
    const cut = flat(part);
    const hole = cut.fl.segs.filter((s) => s.type !== 'line' || s.a[0] > 20);
    ok(cut.r.stats.volume < r.stats.volume - 20 && cut.fl.area < L * 50 - 5 && cut.fl.area > L * 50 - 12 && hole.length >= 1 && near(W(cut.fl), L), `a hole drilled through a bend comes along in the flat (area down ${(L * 50 - cut.fl.area).toFixed(3)} mm²)`);
    part = U0(); r = build(part);
    P.addFeature(part, 'sheetflange', { edge: edgeNear(r, [40, 30, 25]), angle: 90, length: 10 });
    ({ fl } = flat(part));
    ok(near(W(fl), L + BA90_22 + 10) && fl.bends.length === 3, `an edge flange on the bent base's leg: ${L + BA90_22 + 10} long`);
  });

  section('ORS4.3: flanges on flanges, curved edges');
  test('flange on flange', () => {
    const { part, edge } = plate();
    P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20 });
    let r = build(part);
    P.addFeature(part, 'sheetflange', { edge: edgeNear(r, [50, 62, 24]), angle: 90, length: 8 });
    let { fl } = flat(part);
    ok(near(H(fl), 60 + 20 + 8 + 2 * BA90_22), 'a flange on a flange tip: 60 + BA + 20 + BA + 8');
    part.features.pop(); r = build(part);
    P.addFeature(part, 'sheetflange', { edge: edgeNear(r, [100, 62, 14]), angle: 90, length: 8 });
    ({ fl } = flat(part));
    ok(near(W(fl), 100 + BA90_22 + 8), 'a flange on the side edge of a flange leg: 100 + BA + 8 wide');
  });
  test('disc', () => {
    const part = P.newPart('Disc'); const sk = sketchOn(part, (s) => S.addCircle(s, [0, 0], 50)); P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1, r: 2, k: 0.44 });
    let r = build(part);
    P.addFeature(part, 'sheetflange', { edge: edgeNear(r, [41, 27, 1], 'circle'), angle: 90, length: 10 });
    const got = flat(part);
    const R = 50 + BA90_21 + 10;
    ok(got.r.stats.bodies === 1 && got.fl.segs.length === 1 && got.fl.segs[0].type === 'circle' && near(got.fl.segs[0].r, R) && near(got.fl.area, PI * R * R, 1e-6), `a 90° flange round a Ø100 disc: one circle R ${R}`);
    ok(got.fl.bends[0].arc && near(got.fl.bends[0].arc.r, 50 + BA90_21 / 2) && got.fl.notes.length === 1 && /estimate/.test(got.fl.notes[0]) && /stretches or shrinks/.test(got.r.results.get(part.features.at(-1).id).warning), 'its bend line is a circle, and both the feature and the flat say it is an estimate');
    ok(EX.dxfFlat(got.fl).text.split('\r\n').filter((l) => l === 'CIRCLE').length === 2, 'DXF: the outline circle and the bend circle');
  });
  test('flanged hole', () => {
    const part = P.newPart('Holed'); const sk = sketchOn(part, (s) => { S.addRect(s, [-40, -40], [40, 40]); S.addCircle(s, [0, 0], 15); }); P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1, r: 2, k: 0.44 });
    const r = build(part);
    P.addFeature(part, 'sheetflange', { edge: edgeNear(r, [11, 11, 1], 'circle'), angle: 90, length: 5 });
    const { fl } = flat(part), c = fl.segs.find((s) => s.type === 'circle');
    ok(c && near(c.r, 15 - BA90_21 - 5, 1e-6) && near(fl.area, 6400 - PI * c.r * c.r, 1e-6), `a flange round a hole: the blank's hole R 15 − BA − 5 = ${15 - BA90_21 - 5}`);
  });

  section('ORS4.3: hems and contour flange');
  test('hems', () => {
    for (const [hem, extra, ba, leg] of [['closed', { length: 8 }, BA_CLOSED, 8], ['open', { length: 8, gap: 2 }, BA_OPEN, 8], ['teardrop', { length: 3, r: 1, angle: 210 }, BA_TEAR, 3], ['rolled', { r: 2, angle: 270 }, BA_ROLL, 0]]) {
      const { part, edge } = plate(50, 30, 1, 1);
      P.addFeature(part, 'sheethem', { edge: edge(2), hem, ...extra });
      const { r, fl } = flat(part);
      ok(r.stats.bodies === 1 && near(H(fl), 30 + ba + leg) && near(fl.bends[0].ba, ba, 1e-12) && kinds(fl).line === 4, `${hem} hem: 30 + ${ba} + ${leg} = ${H(fl)}`);
    }
    const open = plate(50, 30, 1, 1); P.addFeature(open.part, 'sheethem', { edge: open.edge(2), hem: 'open', gap: 2, length: 8 });
    ok(near(build(open.part).stats.bbox.max[2], 4, 1e-4), 'open hem, gap 2, t 1: the outer face 4 above the bottom (t + gap + t)');
    const long = plate(50, 30, 1, 1); const h = P.addFeature(long.part, 'sheethem', { edge: long.edge(2), hem: 'teardrop', r: 1, angle: 210, length: 12 });
    ok(/would run into the sheet/.test(build(long.part).results.get(h.id).message), 'a teardrop return that would run into the sheet is refused');
  });
  test('contour', () => {
    const { part, edge } = plate();
    const cs = sketchOn(part, (s) => chain(s, [[0, 0], [0, 20], [15, 20]]), { kind: 'base', name: 'right' });
    P.addFeature(part, 'sheetcontour', { edge: edge(2), sketch: cs.id });
    const { fl } = flat(part);
    // the first corner at the edge, then one turn away: first line 20 − (r + t) = 16 after its bend, second 15 − 4 = 11
    ok(near(H(fl), 60 + BA90_22 + 16 + BA90_22 + 11) && fl.bends.length === 2 && fl.bends[0].up && !fl.bends[1].up, `contour (up 20, out 15): 60 + BA + 16 + BA + 11 = ${H(fl)}, one bend up, one down`);
  });

  section('ORS4.3: miter flange and corner closure');
  test('miter', () => {
    for (const gap of [0, 1]) {
      const { part, edge } = plate();
      P.addFeature(part, 'sheetmiter', { edges: [edge(2), edge(1)], angle: 90, length: 20, gap });
      const { r, fl } = flat(part);
      // the end is cut square to the sheet and closes on the inner faces: along the leg the end sits r = 2 past the corner,
      // less gap / √2
      const end = 100 + 2 - gap / Math.SQRT2;
      const ys = fl.segs.filter((s) => s.type === 'line' && near(s.a[1], s.b[1], 1e-6) && near(s.a[1], 80 + BA90_22, 1e-6));
      ok(r.stats.bodies === 1 && ys.length === 1 && near(Math.max(ys[0].a[0], ys[0].b[0]), end, 1e-6) && !fl.notes.length && near(W(fl), 100 + BA90_22 + 20), `two mitered 90° flanges, gap ${gap}: the first leg ends at x ${end.toFixed(6)}, nothing overlaps in the flat`);
    }
    const part = P.newPart('L'); let ids;
    const sk = sketchOn(part, (s) => { loop(s, [[0, 0], [100, 0], [100, 40], [60, 40], [60, 80], [0, 80]]); ids = s.entities.filter((e) => e.type === 'line').map((e) => e.id); });
    const b = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
    P.addFeature(part, 'sheetmiter', { edges: [{ faces: [`${b.id}.end`, `${b.id}.side:${ids[2]}`], at: [80, 40, 2] }, { faces: [`${b.id}.end`, `${b.id}.side:${ids[3]}`], at: [60, 60, 2] }], angle: 90, length: 15, gap: 0.5 });
    const { fl } = flat(part);
    ok(!fl.notes.length && fl.bends.length === 2 && near(Math.min(fl.bends[0].a[0], fl.bends[0].b[0]), 60 + 4 * Math.SQRT1_2 + 0.5 / Math.SQRT2, 1e-3), 'an inside corner: the flanges stop at the blank\'s diagonal and at the outer faces; no overlap');
  });
  test('corner', () => {
    const areas = {};
    for (const corner of ['overlap', 'underlap', 'miter']) {
      const { part, edge } = plate();
      const a = P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20 });
      const b = P.addFeature(part, 'sheetflange', { edge: edge(1), angle: 90, length: 20 });
      P.addFeature(part, 'sheetcorner', { flanges: [a.id, b.id], corner, gap: 0.2 });
      const { r, fl } = flat(part);
      areas[corner] = fl.area;
      ok(r.stats.bodies === 1 && !fl.notes.length, `${corner} corner builds as one body, flat without overlap`);
    }
    // flange legs are 20; overlap: one leg gains r + t = 4, the other r − gap = 1.8; miter: both r − gap/√2
    const none = 6000 + (100 + 60) * (BA90_22 + 20);
    ok(near(areas.overlap, none + 20 * (4 + 1.8), 1e-6) && near(areas.underlap, areas.overlap, 1e-9) && near(areas.miter, none + 40 * (2 - 0.2 / Math.SQRT2), 1e-6), 'flat areas: legs lengthened by 4 and 1.8, or by 2 − 0.2/√2 each');
  });

  section('ORS4.3: sketched bend and jog');
  test('swap on a leg', () => {
    const { part, edge } = plate(100, 60, 1, 1);
    P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 40 });
    const l = sketchOn(part, (s) => S.addLine(s, [-5, -20], [105, -20]), { kind: 'fixed', o: [0, 61, 0], n: [0, 1, 0] });
    P.addFeature(part, 'sheetbend', { sketch: l.id, angle: 45, swap: true });
    const got = flat(part);
    ok(got.r.stats.bodies === 1 && near(H(got.fl), 100 + BA90_11) && near(got.fl.area, 100 * (100 + BA90_11), 1e-5) && got.fl.bends.length === 2 && Math.abs(got.r.stats.bbox.min[2]) > 1, 'Move the other side on a flange leg turns the base instead; the flat is unchanged, 60 + BA + 40');
  });
  test('sketched bend', () => {
    const { part } = plate(100, 20, 1, 1);
    const ls = sketchOn(part, (s) => S.addLine(s, [70, -5], [70, 25]), { kind: 'fixed', o: [0, 0, 1], n: [0, 0, 1] });
    const f = P.addFeature(part, 'sheetbend', { sketch: ls.id, angle: 90 });
    let { r, fl } = flat(part);
    ok(r.stats.bodies === 1 && near(r.stats.bbox.max[2], 2 + 30 - BA90_11 / 2, 1e-5), `the 30 side stands up: top at 2 + 30 − BA/2 = ${2 + 30 - BA90_11 / 2}`);
    ok(near(W(fl), 100) && near(H(fl), 20) && near(fl.area, 2000, 1e-6) && near(fl.bends[0].a[0], 70) && near(fl.bends[0].b[0], 70), 'the metal is kept: flat 100 × 20, bend line on the drawn line');
    f.swap = true; ({ r, fl } = flat(part));
    ok(near(r.stats.bbox.max[2], 2 + 70 - BA90_11 / 2, 1e-5) && near(fl.area, 2000, 1e-6), 'Move the other side: the 70 side stands up');
    const withFlange = plate(100, 20, 1, 1);
    P.addFeature(withFlange.part, 'sheetflange', { edge: withFlange.edge(1), angle: 90, length: 10 });
    const l2 = sketchOn(withFlange.part, (s) => S.addLine(s, [70, -5], [70, 25]), { kind: 'fixed', o: [0, 0, 1], n: [0, 0, 1] });
    const g = P.addFeature(withFlange.part, 'sheetbend', { sketch: l2.id, angle: 45 });
    const carried = flat(withFlange.part);
    ok(carried.r.stats.bodies === 1 && near(W(carried.fl), 100 + BA90_11 + 10) && carried.fl.bends.length === 2, 'a flange on the side that turns goes with it');
    K.regenerate(withFlange.part, M); g.angle = 60;
    ok(near(K.regenerate(withFlange.part, M).stats.volume, build(withFlange.part).stats.volume, 1e-6), 'an incremental rebuild (checkpoints) gives the same solid as a fresh one');
  });
  test('jog', () => {
    const { part } = plate(100, 20, 1, 1);
    const ls = sketchOn(part, (s) => S.addLine(s, [40, -5], [40, 25]), { kind: 'fixed', o: [0, 0, 1], n: [0, 0, 1] });
    const f = P.addFeature(part, 'sheetjog', { sketch: ls.id, offset: 8 });
    const { r, fl } = flat(part);
    ok(r.stats.bodies === 1 && near(r.stats.bbox.max[2], 9, 1e-5) && near(r.stats.bbox.min[2], 0, 1e-5), 'jog 8: the far part sits 8 higher, face to same face (top at 1 + 8)');
    // straight between the bends = 8 − (2r + t) = 5
    ok(near(fl.area, 2000, 1e-6) && near(fl.bends[0].a[0], 40 - BA90_11 / 2, 1e-6) && near(fl.bends[1].a[0], 40 - BA90_11 - 5 - BA90_11 / 2, 1e-6) && fl.bends[0].up && !fl.bends[1].up, 'flat unchanged; bends at BA/2 and BA + 5 + BA/2 from the line, one up one down');
    f.offset = 2;
    ok(/too small/.test(build(part).results.get(f.id).message), 'an offset under 2r + t is refused');
    const bad = plate(100, 20, 1, 1);
    const hs = sketchOn(bad.part, (s) => S.addCircle(s, [40, 10], 3)); P.addFeature(bad.part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const l3 = sketchOn(bad.part, (s) => S.addLine(s, [40, -5], [40, 25]), { kind: 'fixed', o: [0, 0, 1], n: [0, 0, 1] });
    const sb = P.addFeature(bad.part, 'sheetbend', { sketch: l3.id, angle: 90 });
    ok(/straight sides/.test(build(bad.part).results.get(sb.id).message), 'a bend through a hole is refused in words');
  });

  section('ORS4.3: convert a solid');
  test('convert', () => {
    // an L of 2 mm: outside legs 40 and 30, extruded 50; r 2: flat = (40 − 4) + BA + (30 − 4)
    const L = 36 + BA90_22 + 26;
    const solid = () => { const part = P.newPart('L'); const sk = sketchOn(part, (s) => loop(s, [[0, 0], [40, 0], [40, 2], [2, 2], [2, 30], [0, 30]])); P.addFeature(part, 'extrude', { sketch: sk.id, depth: 50 }); return part; };
    const face = (r, n) => { const f = r.faces.filter((x) => x.type === 'plane' && x.n.every((v, i) => Math.abs(v - n[i]) < 1e-6)).sort((a, b) => b.area - a.area)[0]; return { name: f.name, at: f.at }; };
    for (const [n, word] of [[[0, -1, 0], 'outside'], [[0, 1, 0], 'inside']]) {
      const part = solid(); const r = build(part);
      P.addFeature(part, 'sheetconvert', { face: face(r, n), r: 2, k: 0.44 });
      const got = flat(part);
      ok(near(got.r.stats.volume, r.stats.volume, 1e-6) && near(W(got.fl), L) && near(H(got.fl), 50) && kinds(got.fl).line === 4 && near(got.fl.area, L * 50, 1e-6) && got.fl.bends.length === 1, `sharp L seen from the ${word}: ${L} × 50, the solid unchanged`);
    }
    let part = solid();
    const hs = sketchOn(part, (s) => S.addCircle(s, [20, -25], 3), { kind: 'base', name: 'top' }); P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    let r = build(part); P.addFeature(part, 'sheetconvert', { face: face(r, [0, -1, 0]), r: 2, k: 0.44 });
    let got = flat(part);
    ok(got.fl.segs.some((s) => s.type === 'circle' && near(s.r, 3)) && near(got.fl.area, L * 50 - 9 * PI, 1e-6), 'its hole comes along as a circle');
    P.addFeature(part, 'sheetflange', { edge: edgeNear(got.r, [0, 30, 25]), angle: 90, length: 10 });
    got = flat(part);
    ok(near(W(got.fl), L + BA90_22 + 10), 'an edge flange added to the converted sheet');
    // a rounded L (inside radius 2): the same flat from the solid's own radius, whatever r is typed
    part = P.newPart('LR');
    const sk = sketchOn(part, (s) => {
      const a = S.addLine(s, [0, 30], [0, 4]); const o = S.addArc(s, [4, 4], a.p2, [4, 0]); const b = S.addLine(s, o.e, [40, 0]); const c = S.addLine(s, b.p2, [40, 2]); const d = S.addLine(s, c.p2, [4, 2]);
      const i = S.addArc(s, [4, 4], [2, 4], d.p2); const g = S.addLine(s, i.s, [2, 30]); S.addLine(s, g.p2, a.p1);
    });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 50 });
    r = build(part);
    P.addFeature(part, 'sheetconvert', { face: face(r, [0, -1, 0]), r: 9, k: 0.44 });
    got = flat(part);
    ok(near(W(got.fl), L, 1e-6) && near(got.fl.bends[0].r, 2, 1e-6) && !got.fl.notes.length, `rounded L: ${L} from the solid's own 2 mm radius`);
    // not a sheet
    const cube = P.newPart('Cube'); const cs = sketchOn(cube, (s) => S.addRect(s, [0, 0], [20, 20])); P.addFeature(cube, 'extrude', { sketch: cs.id, depth: 20 });
    const rc = build(cube); const cv = P.addFeature(cube, 'sheetconvert', { face: face(rc, [0, 0, 1]), r: 2, k: 0.44 });
    ok(/too thick/.test(build(cube).results.get(cv.id).message), 'a cube is refused: too thick to be a sheet');
  });

  section('ORS4.3: bend tables');
  test('tables', () => {
    const t1 = plate(100, 60, 2, 2, { table: { kind: 'deduction', rows: [[2, 2, 90, 3.5]] } });
    const f = P.addFeature(t1.part, 'sheetflange', { edge: t1.edge(2), angle: 90, length: 20 });
    let { fl } = flat(t1.part);
    ok(near(H(fl), 60 + 4.5 + 20) && near(fl.bends[0].deduction, 3.5, 1e-12), 'deduction 3.5 at 90°: BA = 2·4·tan 45° − 3.5 = 4.5');
    f.angle = 45; const got = flat(t1.part);
    ok(near(H(got.fl), 80 + BA45_22) && /no row/.test(got.r.results.get(f.id).warning) && got.fl.notes.some((n) => /no row/.test(n)), 'no row for 45°: the K-factor, and both say so');
    const sheet = { t: 2, r: 2, k: 0.44, table: { kind: 'allowance', rows: [[2, 2, 60, 3], [2, 2, 120, 6.6], [2, 3, 90, 5]] } };
    ok(near(SM.bendOf(sheet, PI / 2, 2).ba, 4.8, 1e-12) && SM.bendOf(sheet, PI / 2, 3).ba === 5 && SM.bendOf(sheet, PI / 6, 2).missing, 'allowance rows: halfway between 60° (3) and 120° (6.6) = 4.8; the row of its own radius; none below 60°');
    ok(near(SM.bendOf({ t: 2, k: 0.44, table: { kind: 'k', rows: [[2, 2, 90, 0.33]] } }, PI / 2, 2).ba, (PI / 2) * 2.66, 1e-12), 'a K-factor row: (π/2)(2 + 0.66)');
    const p = SM.parseTableText('thickness, radius, angle, value\n2, 2, 90, 3.5\n\n1.5; 2; 90; 2,75\n', 'deduction');
    ok(p.rows.length === 2 && p.rows[1][3] === 2.75, 'rows from text: a heading, commas, or semicolons with decimal commas');
    ok(SM.parseTableText('2, 2, 90', 'k').error === 'columns' && SM.parseTableText('2, 2, 180, 3', 'deduction').error === 'range' && SM.parseTableText('', 'k').error === 'empty', 'bad rows are refused with their line');
  });

  section('ORS4.3: the file');
  test('file', () => {
    const { part, edge } = plate(100, 60, 2, 2, { table: { kind: 'allowance', rows: [[2, 2, 90, 4.4]] } });
    const a = P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20 });
    const b = P.addFeature(part, 'sheetflange', { edge: edge(1), angle: 90, length: 20 });
    P.addFeature(part, 'sheetcorner', { flanges: [a.id, b.id], corner: 'miter', gap: 0.3 });
    P.addFeature(part, 'sheethem', { edge: edge(0), hem: 'open', gap: 1.5, length: 6 });
    P.addFeature(part, 'sheetmiter', { edges: [edge(3)], angle: 60, length: 9, gap: 0.2 });
    const sk = sketchOn(part, (s) => S.addLine(s, [20, -5], [20, 65]));
    P.addFeature(part, 'sheetjog', { sketch: sk.id, offset: 7, r: 3, swap: true });
    P.addFeature(part, 'sheetbend', { sketch: sk.id, angle: 30 });
    P.addFeature(part, 'sheetcontour', { sketch: sk.id, edge: edge(3) });
    P.addFeature(part, 'sheetconvert', { face: { name: 'f2.end', at: [1, 2, 3] }, r: 1, k: 0.4 });
    ok(P.fileVersion(part) === 7, 'a part with a bend table or a newer sheet feature says file version 7 (0.11 refuses it by its version)');
    const back = P.readPart(P.toJSON(part));
    const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
    const strip = (x) => JSON.stringify(sorted(x.features.filter((f) => f.type.startsWith('sheet'))));
    ok(strip(back) === strip(part), 'every sheet feature and the bend table come back unchanged');
    ok(P.dependsOn(back.features.find((f) => f.type === 'sheetcorner')).includes(a.id), 'a corner closure depends on its two flanges');
    const bad = (type, mut) => { const j = JSON.parse(P.toJSON(part)); mut(j.features.find((f) => f.type === type)); try { P.readPart(JSON.stringify(j)); return false; } catch { return true; } };
    ok(bad('sheethem', (f) => { f.hem = 'x'; }) && bad('sheetjog', (f) => { f.offset = -1; }) && bad('sheetbase', (f) => { f.table.rows[0][3] = -2; }) && bad('sheetcorner', (f) => { f.flanges = ['f999', 'f998']; }) && bad('sheetmiter', (f) => { f.edges = 'all'; }), 'tampered values are refused');
    const plain = plate(); ok(P.fileVersion(plain.part) === 3 && !P.EXACT_ONLY.has('sheetbase'), 'base and edge flange alone stay file version 3; the mesh kernel builds them');
  });

  section('MW.277: rip');
  /** A 60 mm cube shelled 1 mm, open on top; the four upright outside edges and the outside floor face. */
  const box = () => {
    const part = P.newPart('Box');
    const sk = sketchOn(part, (s) => S.addRect(s, [0, 0], [60, 60]));
    const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 60 });
    P.addFeature(part, 'shell', { faces: [{ name: `${ex.id}.end`, at: [30, 30, 60] }], t: 1 });
    const r = build(part);
    const upright = (x, y) => edgeNear(r, [x, y, 30]);
    const floor = r.faces.find((f) => f.type === 'plane' && f.n[2] < -0.99);
    return { part, corners: [upright(0, 0), upright(60, 0), upright(60, 60), upright(0, 60)], inner: upright(1, 1), face: { name: floor.name, at: [30, 30, 0] } };
  };
  test('edge rip', () => {
    const { part, corners, inner, face } = box();
    const vol0 = build(part).stats.volume;
    const conv = P.addFeature(part, 'sheetconvert', { face, r: 0, k: 0.44 });
    let r = build(part);
    ok(r.results.get(conv.id).status === 'error' && /closes on itself/.test(r.results.get(conv.id).message) && /choose Rip/.test(r.results.get(conv.id).message), 'a shelled box does not convert, and the message names Rip');
    part.features.pop();
    const rips = corners.map((edge) => P.addFeature(part, 'sheetrip', { edge }));
    r = build(part);
    ok(allOk(r) && r.stats.bodies === 1 && r.stats.volume < vol0, `four rips: one body ${why(r)}`);
    ok(near(r.results.get(rips[0].id).info.gap, 0.02, 1e-12), 'the gap left empty is the smallest: 2 % of the 1 mm wall');
    const c3 = P.addFeature(part, 'sheetconvert', { face, r: 2, k: 0.44 });
    for (const x of rips) x.gap = 0.2;
    let got = flat(part);
    // a converted sharp corner, r 2, t 1: setback 3, so floor 54 × 54, four strips BA90_21 × 54, four walls 57 tall and 60 − 0.2·√2 wide
    const wide = 60 - 0.2 * Math.SQRT2, area = 54 * 54 + 4 * 54 * BA90_21 + 4 * 57 * wide;
    ok(near(W(got.fl), 54 + 2 * (BA90_21 + 57), 1e-6) && near(H(got.fl), W(got.fl), 1e-6) && got.fl.bends.length === 4, `the flat is a cross ${W(got.fl)} × ${H(got.fl)}, four bends`);
    ok(near(got.fl.area, area, 1e-3) && !got.fl.notes.some((n) => /over each other/.test(n)), `area = floor + strips + walls ${got.fl.area} (${area}), nothing overlaps`);
    ok(got.r.results.get(c3.id).status === 'ok', 'Convert is happy after the four rips');
    rips[0].gap = 0.001; got = flat(part);
    ok(got.r.results.get(rips[0].id).info.gapUnder?.min === 0.02 && /under the smallest/.test(got.r.results.get(rips[0].id).warning), 'a gap under the smallest is built at the smallest and said');
    // the inside corner edge opens the same corner
    rips[0].edge = inner; rips[0].gap = 0.2; got = flat(part);
    ok(near(got.fl.area, area, 1e-3), `the inside edge of a corner rips it too (${got.fl.area})`);
    part.features = part.features.filter((f) => f !== rips[1]); r = build(part);
    ok(r.results.get(c3.id).status === 'error', 'with one rip deleted the box closes on itself again');
    const { pcProblems } = PROB, UI = SUI;
    rips[0].gap = 0.001; const found = pcProblems(part, build(part)).filter((x) => x.code === 'sheet.gap');
    ok(found.length === 1 && found[0].msg.vars.min === 0.02, 'the checks list a gap under the smallest');
    // a Rip added after the failed Convert is put before it
    const late = P.addFeature(part, 'sheetrip', { edge: corners[1] });
    UI.placeRip(part, late, build(part));
    ok(part.features.indexOf(late) === part.features.indexOf(c3) - 1 && allOk(build(part)), 'a Rip chosen after Convert failed lands before it, and Convert builds');
    const p2 = plate(); const f2 = P.addFeature(p2.part, 'sheetrip', { edge: p2.edge(0) });
    ok(/hangs from one bend/.test(build(p2.part).results.get(f2.id).message), 'an edge rip inside sheet metal is refused in words');
  });
  /** The 100 × 60 plate with four 20 mm flanges and no closure. */
  const tray = () => {
    const p = plate();
    const fl = [0, 1, 2, 3].map((i) => P.addFeature(p.part, 'sheetflange', { edge: p.edge(i), angle: 90, length: 20 }));
    return { ...p, fl };
  };
  const onWall = (part, y, pts) => sketchOn(part, (s) => S.addLine(s, ...pts), { kind: 'fixed', o: [0, y, 0], n: [0, 1, 0] });
  test('line rip', () => {
    const { part } = tray();
    const before = flat(part);
    const sk = onWall(part, 64, [[0, 0], [0, 1]]);
    const frame = build(part).frames.get(sk.id);
    const to2 = (p) => [(p[0] - frame.o[0]) * frame.x[0] + (p[1] - frame.o[1]) * frame.x[1] + (p[2] - frame.o[2]) * frame.x[2], (p[0] - frame.o[0]) * frame.y[0] + (p[1] - frame.o[1]) * frame.y[1] + (p[2] - frame.o[2]) * frame.y[2]];
    const draw = (a, b) => { const s = S.newSketch(); S.addLine(s, to2(a), to2(b)); sk.sketch = s; };
    draw([50, 64, 6], [50, 64, 22]);
    const rip = P.addFeature(part, 'sheetrip', { sketch: sk.id, gap: 1 });
    let got = flat(part);
    ok(got.r.stats.bodies === 1 && near(before.fl.area - got.fl.area, 20, 1e-2), `line rip: a 1 mm slot up the 20 mm leg (${before.fl.area - got.fl.area} mm² less), one body`);
    ok(near(before.r.stats.volume - got.r.stats.volume, 40, 0.1), 'and 1 × 20 × 2 mm³ less metal');
    const st = got.r.sheetmetal.get(rip.id);
    ok(st.pieces.filter((p) => p.feat === rip.id && p.k === 'panel').length === 1, 'the wall is two panels in the sheet');
    const xs = got.fl.segs.filter((s) => s.type === 'line' && Math.abs(s.a[0] - s.b[0]) < 1e-9 && Math.abs(Math.abs(s.a[0] - 50) - 0.5) < 1e-6).map((s) => s.a[0]).sort();
    ok(xs.length === 2 && near(xs[1] - xs[0], 1, 1e-6), `the flat has two edges 1 mm apart (${xs})`);
    draw([10, 64, 14], [90, 64, 14]);
    const r = build(part);
    ok(r.results.get(rip.id).status === 'error' && /on its own/.test(r.results.get(rip.id).message), 'a line along the wall would drop the tip: refused');
  });

  section('MW.277: corner seam');
  test('seam', () => {
    const { part } = tray();
    const r0 = build(part);
    // the corner at (100, 60): the end edge of the far wall (inner face y 62) and of the right wall (inner face x 102)
    const edges = [edgeNear(r0, [100, 62, 14]), edgeNear(r0, [102, 60, 14])];
    const base = U.flatFromRegen(part, r0);
    const seam = P.addFeature(part, 'sheetseam', { edges, seam: 'half', gap: 0.2 });
    // the far wall lives at y 62…64, the right wall at x 102…104: how far each reaches, leaving out the other's own metal
    const xy = (r, over) => { const m = r.mesh.positions; let ax = -Infinity, by = -Infinity; for (let i = 0; i < m.length; i += 3) { const x = m[i], y = m[i + 1]; if (m[i + 2] < 10) continue;
      if (x > 50 && y > 61.99 && (over === 'a' || x < 101.99)) ax = Math.max(ax, x); if (x > 101.99 && y > 30 && (over === 'b' || y < 61.99)) by = Math.max(by, y); } return [ax, by]; };
    const half = 0.2 / Math.SQRT2;
    let got = flat(part), [ax, by] = xy(got.r, '');
    ok(got.r.stats.bodies === 1 && near(ax, 102 - half, 1e-4) && near(by, 62 - half, 1e-4), `both half: the walls end at x ${ax} and y ${by}`);
    ok(near(Math.hypot(102 - ax, 62 - by), 0.2, 1e-4), 'the inner corners are 0.2 apart');
    ok(near(got.fl.area - base.area, 2 * (2 - half) * 20, 1e-3), `the flat has both walls longer by 2 − 0.2/√2 (${got.fl.area - base.area})`);
    seam.seam = 'first'; got = flat(part); [ax, by] = xy(got.r, 'a');
    ok(near(ax, 104, 1e-4) && near(by, 61.8, 1e-4), `first over: the first runs to x 104 (past by the thickness), the second stops at y 61.8 (${ax}, ${by})`);
    seam.seam = 'second'; got = flat(part); [ax, by] = xy(got.r, 'b');
    ok(near(ax, 101.8, 1e-4) && near(by, 64, 1e-4), `second over: ${ax}, ${by}`);
    for (const [relief, off] of [['round', Math.PI * 3 * 3 / 4], ['square', 9]]) {
      seam.seam = 'half'; seam.relief = 'none'; const plain = flat(part).fl.area;
      seam.relief = relief; seam.size = 6; const cut = flat(part);
      ok(cut.r.stats.bodies === 1 && plain - cut.fl.area >= off - 0.05, `${relief} relief 6 mm: ${(plain - cut.fl.area).toFixed(2)} mm² off the blank`);
    }
    seam.relief = 'none'; seam.gap = 0; got = flat(part);
    ok(got.r.results.get(seam.id).info.gapUnder?.min === 0.04, 'a seam gap under the smallest is said (t 2: 0.04)');
    seam.edges = [edges[0], edges[0]];
    ok(/same wall/.test(build(part).results.get(seam.id).message), 'two edges of one wall: said');
    seam.edges = edges; seam.gap = 0.2; seam.relief = 'round';
    const back = P.readPart(P.toJSON(part));
    ok(JSON.stringify(back.features.find((f) => f.type === 'sheetseam')).includes('"relief":"round"') && allOk(build(back)), 'a seam saves and opens');
    const j = JSON.parse(P.toJSON(part)); j.features.find((f) => f.type === 'sheetseam').seam = 'x';
    let refused = false; try { P.readPart(JSON.stringify(j)); } catch { refused = true; }
    ok(refused, 'a tampered seam type is refused');
  });
  test('seam on a base flange wall', () => {
    const part = P.newPart('L');
    const sk = sketchOn(part, (s) => chain(s, [[0, 30], [0, 0], [40, 0]]));
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44, depth: 50 });
    let r = build(part);
    // the web runs in x from 4 to 40 at y 0…2, z 0…50; a flange on its end edge z = 50
    P.addFeature(part, 'sheetflange', { edge: edgeNear(r, [22, 2, 50]), angle: 90, length: 20 });
    r = build(part);
    const a = edgeNear(r, [2, 18, 50]), b = edgeNear(r, [4, 15, 52]);
    const seam = P.addFeature(part, 'sheetseam', { edges: [a, b], seam: 'first', gap: 0.2, relief: 'round', size: 3 });
    const got = flat(part);
    ok(got.r.results.get(seam.id).status === 'ok' && got.r.stats.bodies === 1 && near(got.r.stats.bbox.max[2], 54, 1e-4), `a base flange leg and a later wall: the leg runs to z 54 ${got.r.stats.bbox.max[2]}`);
  });

  section('MW.628: tongues and collars');
  const BA90_20 = 1.3823007675795091;   // 90°, r 0, t 2:   (π/2)(0 + 0.88)
  const topFace = (r, axis) => { const f = r.faces.filter((x) => x.type === 'plane' && x.n[axis] > 0.99).sort((a, b) => b.area - a.area)[0]; return { name: f.name, at: f.at }; };
  /** A 60 × 50 plate, 2 thick; an opening 20..40 × 19..31 cut; a tongue 10 wide hinged at x 20, bent up 22 tall (a sharp bend). */
  const tongue = () => {
    const part = P.newPart('Tongue');
    let sk = sketchOn(part, (s) => S.addRect(s, [0, 0], [60, 50])); P.addFeature(part, 'extrude', { sketch: sk.id, depth: 2 });
    sk = sketchOn(part, (s) => S.addRect(s, [20, 19], [40, 31])); P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', end: 'mid', depth: 10 });
    sk = sketchOn(part, (s) => loop(s, [[0, 0], [20, 0], [20, 22], [18, 22], [18, 2], [0, 2]].map(([x, z]) => [x, -z])), { kind: 'fixed', o: [0, 20, 0], n: [0, 1, 0] });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 10 });
    return part;
  };
  /** A disc of radius 30, 2 thick, with a round collar: bend axis circle at radius 14, inside bend radius 2, wall faces at radius 12 (A) and 10 (B),
   *  the rim 6 above the top face. step > 0 makes the wall thicker than the sheet on its far face. */
  const collar = (step = 0) => {
    const part = P.newPart('Collar');
    const sk = sketchOn(part, (s) => {
      S.addLine(s, [0, -5], [0, 35], { construction: true });
      const l1 = S.addLine(s, [30, 2], [14, 2]), a1 = S.addArc(s, [14, 4], [12, 4], l1.p2), l2 = S.addLine(s, a1.s, [12, 8]), l3 = S.addLine(s, l2.p2, [10 - step, 8]);
      let l4 = S.addLine(s, l3.p2, [10 - step, 4]);
      if (step > 0) l4 = S.addLine(s, l4.p2, [10, 4]);
      const a2 = S.addArc(s, [14, 4], l4.p2, [14, 0]), l5 = S.addLine(s, a2.e, [30, 0]); S.addLine(s, l5.p2, l1.p1);
    });
    P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
    return part;
  };
  test('tongue', () => {
    const part = tongue(); let r = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: topFace(r, 2), r: 0, k: 0.44 });
    const got = flat(part), info = got.r.results.get(cv.id).info.sheet;
    ok(info.tongues === 1 && info.bends === 1 && info.collars === 0 && !got.fl.notes.some((n) => /over each other/.test(n)), `Convert reads one tongue: ${JSON.stringify(info)}`);
    // hand-worked: the plate 3000 less the opening 20 × 12 = 240 and the hinge wall's footprint 2 × 10 = 20, plus the tongue lying back: bend strip 10 × BA and a leg 10 × 20
    ok(near(W(got.fl), 60) && near(H(got.fl), 50) && near(got.fl.area, 3000 - 260 + 10 * (BA90_20 + 20), 1e-6), `the tongue lies back in its opening: area ${got.fl.area} (${3000 - 260 + 10 * (BA90_20 + 20)})`);
    const b = got.fl.bends[0];
    ok(got.fl.bends.length === 1 && near(b.a[0], 18 + BA90_20 / 2, 1e-6) && near(Math.min(b.a[1], b.b[1]), 20) && near(Math.max(b.a[1], b.b[1]), 30), 'one bend line across the tongue, in the middle of its strip');
    ok(near(Math.max(...got.fl.segs.filter((s) => s.type === 'line').flatMap((s) => [s.a[0], s.b[0]]).filter((x) => x < 40)), 18 + BA90_20 + 20, 1e-6), 'the tip of the tongue reaches 18 + bend allowance + 20 inside the opening (which ends at 40)');
    const dxf = EX.dxfFlat(got.fl);
    ok(dxf.counts.bend === 1 && dxf.counts.line >= 12, `DXF: the three-side cut on the outline layer and the bend line on its own (${JSON.stringify(dxf.counts)})`);
    ok(P.fileVersion(part) === 7 && !('tongues' in cv), 'the part file does not change: Convert saves nothing new (still file version 7)');
    // a plain edge flange on the plate is not a tongue
    const pl = plate(); const c2 = P.addFeature(pl.part, 'sheetflange', { edge: pl.edge(2), angle: 90, length: 20 }); build(pl.part);
    const sol = P.newPart('L'); const sk = sketchOn(sol, (s) => loop(s, [[0, 0], [40, 0], [40, 2], [2, 2], [2, 30], [0, 30]])); P.addFeature(sol, 'extrude', { sketch: sk.id, depth: 50 });
    const rl = build(sol); const cl = P.addFeature(sol, 'sheetconvert', { face: topFace(rl, 1), r: 2, k: 0.44 });
    ok(build(sol).results.get(cl.id).info.sheet.tongues === 0 && c2, 'a bent leg at the edge of the sheet is not a tongue');
  });
  test('collar', () => {
    const part = collar(); const r = build(part);
    const cv = P.addFeature(part, 'sheetconvert', { face: topFace(r, 1), r: 2, k: 0.44 });
    const got = flat(part), info = got.r.results.get(cv.id).info.sheet;
    // hand-worked: the bend starts at radius 14; BA = (π/2)(2 + 0.44 × 2) = 4.5238934; the straight wall is 8 − 4 = 4 tall; the hole is 14 − 4.5238934 − 4 = 5.4761066 in radius
    const rHole = 14 - BA90_22 - 4;
    ok(info.collars === 1 && info.tongues === 0 && info.bends === 0 && near(info.holes[0], 2 * rHole, 1e-3), `Convert reads one collar, pre-pierced hole ${info.holes} (${(2 * rHole).toFixed(4)}) mm`);
    const hole = got.fl.segs.filter((s) => s.type === 'circle' && s.r < 29)[0];
    ok(hole && near(hole.r, rHole, 1e-3) && near(got.fl.area, PI * (900 - rHole * rHole), 2e-4 * 2800), `the flat shows that hole (radius ${hole?.r}), smaller than the 20 mm bore; area ${got.fl.area}`);
    ok(got.fl.bends.length === 1 && got.fl.bends[0].arc && near(got.fl.bends[0].arc.r, 14 - BA90_22 / 2, 1e-3), 'the bend line is a circle in the middle of the collar bend');
    const dxf = EX.dxfFlat(got.fl);
    ok(dxf.counts.circle === 2 && dxf.counts.bend === 1, `DXF: outline circle, pre-pierced hole, and the bend circle on its own layer (${JSON.stringify(dxf.counts)})`);
    // a thicker wall: refused, with why
    const bad = collar(0.5); const rb = build(bad); const cb = P.addFeature(bad, 'sheetconvert', { face: topFace(rb, 1), r: 2, k: 0.44 });
    const m = build(bad).results.get(cb.id);
    ok(m.status === 'error' && /collar/.test(m.message) && /2\.5 mm/.test(m.message) && /2 mm thick/.test(m.message), `an uneven wall is refused in words: "${m.message}"`);
    // a collar with a sharp corner: refused, with what to do
    const sh = P.newPart('Sharp'); const ss = sketchOn(sh, (s) => { S.addLine(s, [0, -5], [0, 35], { construction: true }); loop(s, [[30, 0], [30, 2], [12, 2], [12, 8], [10, 8], [10, 0]]); });
    P.addFeature(sh, 'revolve', { sketch: ss.id, angle: 360 });
    const rs = build(sh); const cs = P.addFeature(sh, 'sheetconvert', { face: topFace(rs, 1), r: 2, k: 0.44 });
    const ms = build(sh).results.get(cs.id);
    ok(ms.status === 'error' && /sharp corner/.test(ms.message), `a sharp-cornered collar is refused: "${ms.message}"`);
    // a plain hole is still just a hole
    const ph = plate(100, 60, 2, 2); const hs2 = sketchOn(ph.part, (s) => S.addCircle(s, [50, 30], 6)); P.addFeature(ph.part, 'extrude', { sketch: hs2.id, op: 'cut', end: 'mid', depth: 10 });
    const rp = build(ph.part); const cp = P.addFeature(ph.part, 'sheetconvert', { face: topFace(rp, 2), r: 2, k: 0.44 });
    ok(build(ph.part).results.get(cp.id).info.sheet.collars === 0, 'a plain round hole is not a collar');
  });
  K.clearCheckpoints();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runOrs4SheetTests({ ok, section, M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
