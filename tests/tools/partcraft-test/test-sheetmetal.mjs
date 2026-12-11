#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheetmetal.mjs — PartCraft sheet metal (0.4 P15–P17) on the exact kernel (OpenCascade in Node): the bent profile
 * (sheetmetal.js) against hand geometry, base flanges (a plate; an open profile bent with radius r, thickness either
 * side), edge flanges (90° and 45°, flipped, offsets with bend reliefs), the K-factor flat length, refusals, the file
 * format and dependencies. Every volume is checked against a closed form worked out beside it.
 *   node tools/partcraft-test/test-sheetmetal.mjs [--verbose]    (or runSheetMetalTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const PI = Math.PI;

export async function runSheetMetalTests({ ok, section, oc, skip = (m) => console.log('  skip ' + m) }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const B = await import(DEV + 'brep.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const xb = (part) => B.regenerateBrep(part, oc);
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: front, sketch: sk }); };
  /** An open chain of lines through pts. */
  const chain = (sk, pts) => { let prev = null; for (let i = 0; i + 1 < pts.length; i++) prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); };
  const bbox = (r) => r.stats.bbox || r.stats.box;

  // ======================================================================================
  section('sheet metal: the bent profile (sheetmetal.js)');
  {
    const U = [[0, 30], [0, 0], [40, 0], [40, 30]];
    for (const [side, rPath, straight, label] of [[1, 4, [26, 32, 26], 'inside (toward the bends: the path is the outer face, bend radius r + t on it)'], [-1, 2, [28, 36, 28], 'outside (the path is the inner face, radius r)']]) {
      const bp = SM.bentProfile(U, { t: 2, r: 2, side });
      const S0 = bp.loop.segs;
      let gap = 0;
      for (let i = 0; i < S0.length; i++) { const a = S0[i].b, b = S0[(i + 1) % S0.length].a; gap = Math.max(gap, Math.hypot(a[0] - b[0], a[1] - b[1])); }
      let A = 0; const Q = bp.loop.poly; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0] * b[1] - a[1] * b[0]; }
      // area = straights × t + two quarter annuli (π/4)((r+t)² − r²) = 3π each; the polygon of 16-step arcs is a little under
      const exact = straight.reduce((s, x) => s + x, 0) * 2 + 6 * PI;
      ok(S0.length === 12 && gap === 0 && bp.bends.every((b) => b.rPath === rPath) && bp.straights.every((s, i) => near(s, straight[i], 1e-12)) && rel(Math.abs(A / 2), exact, 2e-3), `U channel, thickness ${label}: 12 segments joined exactly, straights ${bp.straights.map((s) => +s.toFixed(6)).join(', ')}, area ≈ ${exact.toFixed(4)}`);
    }
    const bp = SM.bentProfile(U, { t: 2, r: 2, side: 1 });
    const fl = SM.flatOfProfile(bp, 2, 0.44);
    // flat = straights 84 + 2 bend allowances (π/2)(r + k t) = (π/2)(2 + 0.88)
    ok(rel(fl.length, 84 + 2 * (PI / 2) * 2.88, 1e-12) && fl.lines.length === 2 && near(fl.lines[0].at, 26 + (PI / 2) * 2.88 / 2, 1e-12) && near(fl.lines[0].angle, 90, 1e-9), `flat length with K 0.44: 84 + π·2.88 = ${fl.length.toFixed(6)}; bend lines at the middle of each bend (first at ${fl.lines[0].at.toFixed(4)})`);
    ok(rel(SM.bendAllowance(PI / 3, 1.5, 3, 0.33), (PI / 3) * (1.5 + 0.99), 1e-12), 'bend allowance θ(r + k t): 60°, r 1.5, t 3, K 0.33');
    const err = (pts, o) => { try { SM.bentProfile(pts, o); return ''; } catch (e) { return e.message; } };
    ok(/shorter than its bends need/.test(err([[0, 3], [0, 0], [40, 0]], { t: 2, r: 2, side: 1 })), `a leg shorter than its bend refused: "${err([[0, 3], [0, 0], [40, 0]], { t: 2, r: 2, side: 1 })}"`);
    ok(/straight on/.test(err([[0, 0], [10, 0], [20, 0]], { t: 1, r: 1 })) && /folds right back/.test(err([[0, 0], [10, 0], [0, 0.0000000001]], { t: 1, r: 1 })), 'two lines running straight on, and a 180° fold, are refused');
    const z = SM.bentProfile([[0, 20], [0, 0], [30, 0]], { t: 1, r: 0, side: 1 });
    ok(z.bends[0].rPath === 1 && z.bends[0].rIn === 0, 'radius 0: a sharp inside corner (the outside still turns about it with radius t)');
  }

  // ======================================================================================
  section('sheet metal: base flanges on the exact kernel');
  {
    // a plate: 100 × 60, t 2 → 12000
    let part = P.newPart('Plate');
    let sk = sketchOn(part, (s) => S.addRect(s, [0, 0], [100, 60]));
    let base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2 });
    let r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 12000), `plate from a closed profile: 100 × 60 × 2 = 12000 (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    base.reverse = true; r = xb(part);
    const bb = r.stats.bbox;
    ok(allOk(r) && rel(r.stats.volume, 12000) && (!bb || (near(bb.max[2], 0, 1e-6) && near(bb.min[2], -2, 1e-6))), 'reversed: the plate grows the other way (z −2…0)');

    // an open U: legs 30 / 40 / 30, t 2, r 2, depth 50
    for (const [reverse, straights] of [[false, 84], [true, 92]]) {
      part = P.newPart('Channel');
      sk = sketchOn(part, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]]));
      base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44, depth: 50, reverse });
      r = xb(part);
      // (straights × t + 2 × 3π) × 50
      const v = (straights * 2 + 6 * PI) * 50;
      ok(allOk(r) && rel(r.stats.volume, v, 1e-9), `bent U channel, thickness ${reverse ? 'outside' : 'inside'}: (${straights}·2 + 6π)·50 = ${v.toFixed(6)} (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    }
    // the same U drawn from its other end: still inside
    part = P.newPart('Channel2');
    sk = sketchOn(part, (s) => chain(s, [[40, 30], [40, 0], [0, 0], [0, 30]]));
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, depth: 50 });
    r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, (84 * 2 + 6 * PI) * 50, 1e-9), `the U drawn from its other end: the thickness is still inside the bends (${r.stats.volume.toFixed(6)})`);
    const names = [...(r.faceNames || [])];
    ok(!P.EXACT_ONLY.has('sheetbase') && !P.EXACT_ONLY.has('sheetflange'), 'sheet metal is no longer exact-kernel only: the mesh kernel builds it (0.12 ORS4.3, test-ors4-sheet.mjs)');

    // refusals: an open chain with an arc, two separate chains
    part = P.newPart('Bad');
    sk = sketchOn(part, (s) => { chain(s, [[0, 10], [0, 0], [20, 0]]); S.addLine(s, [30, 0], [40, 0]); });
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1, r: 1 });
    r = xb(part);
    ok(!allOk(r) && /closed profile \(a plate\) or one open chain of lines/.test(why(r)), `two separate chains refused in words: "${why(r)}"`);
    part = P.newPart('Short');
    sk = sketchOn(part, (s) => chain(s, [[0, 3], [0, 0], [40, 0]]));
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2 });
    r = xb(part);
    ok(!allOk(r) && /Line 1 of the profile is 3 long/.test(why(r)), `a leg too short for its bend refused on the kernel too: "${why(r)}"`);
    void names;
  }

  // ======================================================================================
  section('sheet metal: edge flanges');
  {
    /** A 100 × 60 plate t 2 (z 0…2) and the edge between its top face and the side at y 60. */
    const plate = () => {
      const part = P.newPart('Bracket');
      let top = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
      return { part, base, edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] } };
    };
    // 90°, 20 long: + 100 × ((π/4)(4² − 2²) + 20·2) = 100 (3π + 40)
    let { part, base, edge } = plate();
    let fl = P.addFeature(part, 'sheetflange', { edge, angle: 90, length: 20 });
    let r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 12000 + 100 * (3 * PI + 40), 1e-9), `edge flange 90°, length 20: 12000 + 100(3π + 40) = ${(12000 + 100 * (3 * PI + 40)).toFixed(6)} (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    let bb = r.stats.bbox;
    ok(!bb || (near(bb.max[1], 64, 1e-6) && near(bb.max[2], 24, 1e-6) && near(bb.min[2], 0, 1e-6)), 'it bends up from the top face: outside face at y 64 (60 + r + t), top at z 24 (2 + r + 20)');
    ok(P.dependsOn(fl).includes(base.id), 'the flange depends on the base flange (its edge)');
    ok(r.stats.solids === undefined || r.stats.solids === 1, 'one solid');
    fl.flip = true; r = xb(part); bb = r.stats.bbox;
    ok(allOk(r) && rel(r.stats.volume, 12000 + 100 * (3 * PI + 40), 1e-9) && (!bb || near(bb.min[2], -22, 1e-6)), `flipped: the same flange bends down from the bottom face (z down to −22) (${why(r) || 'ok'})`);
    fl.flip = false; fl.angle = 45; r = xb(part);
    // 45°: annulus sector (π/8)(16 − 4) = 1.5π
    ok(allOk(r) && rel(r.stats.volume, 12000 + 100 * (1.5 * PI + 40), 1e-9), `45°: 12000 + 100(1.5π + 40) (${r.stats.volume.toFixed(6)})`);
    // offsets 10 / 10 with 2-wide reliefs r + t = 4 deep through t 2: − 2 × 2·4·2; flange 80 long
    fl.angle = 90; fl.offsets = [10, 10]; r = xb(part);
    const vRel = 12000 - 2 * (2 * 4 * 2) + 80 * (3 * PI + 40);
    ok(allOk(r) && rel(r.stats.volume, vRel, 1e-9), `offsets 10 and 10: the flange is 80 long and two reliefs 2 × 4 × 2 are cut: ${vRel.toFixed(6)} (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    fl.relief = 'none'; r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 12000 + 80 * (3 * PI + 40), 1e-9), 'relief none: no slots');
    fl.offsets = [60, 50]; r = xb(part);
    ok(!allOk(r) && /offsets leave nothing/.test(why(r)), `offsets longer than the edge refused: "${why(r)}"`);
    // no base flange before it
    const lone = P.newPart('Lone');
    const lsk = sketchOn(lone, (s) => S.addRect(s, [0, 0], [10, 10]));
    const ex = P.addFeature(lone, 'extrude', { sketch: lsk.id, depth: 2 });
    P.addFeature(lone, 'sheetflange', { edge: { faces: [`${ex.id}.end`, `${ex.id}.side:x`], at: [5, 10, 2] }, angle: 90, length: 5 });
    r = xb(lone);
    ok(!allOk(r) && /needs a base flange before it/.test(why(r)), `a flange with no base flange before it: "${why(r)}"`);
    // the edge of a curved face
    ({ part, base, edge } = plate());
    P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:nope`], at: [50, 60, 2] }, angle: 90, length: 5 });
    r = xb(part);
    ok(!allOk(r) && /edge it uses is gone/.test(why(r)), `a flange whose edge is gone says so: "${why(r)}"`);
  }

  // ======================================================================================
  section('sheet metal: the flat pattern (sheet-flat.js) and its DXF');
  {
    const FL = await import(DEV + 'sheet-flat.js');
    const EX = await import(DEV + 'export.js');
    const plate = () => {
      const part = P.newPart('Bracket');
      let top = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
      return { part, base, edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] } };
    };
    const BA = (deg) => (deg * PI / 180) * (2 + 0.44 * 2);
    const types = (fl) => fl.segs.reduce((m, s) => ({ ...m, [s.type]: (m[s.type] || 0) + 1 }), {});
    // a plate alone: itself
    let { part, base, edge } = plate();
    let fl = FL.sheetFlat(part, oc);
    ok(fl.kind === 'plate' && rel(fl.area, 6000) && types(fl).line === 4 && !fl.bends.length, 'a plate alone lays flat as itself: 100 × 60, four lines, no bends');
    // + a 90° flange 20 long: the strip is the bend allowance (π/2)(r + k t) + 20 wide
    let f = P.addFeature(part, 'sheetflange', { edge, angle: 90, length: 20 });
    fl = FL.sheetFlat(part, oc);
    let bl = fl.bends[0];
    ok(rel(fl.area, 100 * (60 + BA(90) + 20)) && types(fl).line === 4 && near(fl.box.y1, 80 + BA(90), 1e-9) && near(fl.box.x1, 100, 1e-9), `90° flange: one rectangle 100 × (60 + ${BA(90).toFixed(6)} + 20), the seams merged into four lines (area ${fl.area.toFixed(6)})`);
    ok(fl.bends.length === 1 && near(bl.a[1], 60 + BA(90) / 2, 1e-9) && near(bl.b[1], 60 + BA(90) / 2, 1e-9) && near(Math.abs(bl.a[0] - bl.b[0]), 100, 1e-9) && bl.up && bl.angle === 90 && bl.r === 2, 'its bend line runs the whole edge in the middle of the bend (y 60 + BA/2), UP 90° R2');
    // offsets 10 / 10 with reliefs 2 × (r + t)
    f.offsets = [10, 10];
    fl = FL.sheetFlat(part, oc); bl = fl.bends[0];
    ok(rel(fl.area, 6000 - 2 * 2 * 4 + 80 * (BA(90) + 20)) && types(fl).line === 12 && near(Math.min(bl.a[0], bl.b[0]), 10, 1e-9) && near(Math.max(bl.a[0], bl.b[0]), 90, 1e-9), `offsets 10 / 10: the strip is 80 wide, the two 2 × 4 reliefs are notches in the plate — 12 lines, area ${fl.area.toFixed(6)}; the bend line from x 10 to 90`);
    f.offsets = [0, 0]; f.flip = true;
    fl = FL.sheetFlat(part, oc);
    ok(rel(fl.area, 100 * (60 + BA(90) + 20)) && !fl.bends[0].up, 'flipped: the same flat, the bend marked DOWN');
    f.flip = false; f.angle = 45;
    fl = FL.sheetFlat(part, oc);
    ok(rel(fl.area, 100 * (60 + BA(45) + 20)) && near(fl.bends[0].a[1], 60 + BA(45) / 2, 1e-9), `45°: the allowance is (π/4)(2 + 0.88) = ${BA(45).toFixed(6)}`);
    f.angle = 90;
    // a hole through the plate and one through the flange's leg (Ø6 along Y at x 50, z 14: 10 up the leg, which starts at z 2 + r)
    const hs = sketchOn(part, (s) => S.addCircle(s, [30, 30], 5));
    P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const ls = (() => { const sk = S.newSketch(); S.addCircle(sk, [50, -14], 3); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); })();
    P.addFeature(part, 'extrude', { sketch: ls.id, op: 'cut', end: 'mid', depth: 200 });
    const rr = xb(part);
    ok(allOk(rr), 'two holes cut after the flange' + (allOk(rr) ? '' : ': ' + why(rr)));
    fl = FL.sheetFlat(part, oc);
    const circles = fl.segs.filter((s) => s.type === 'circle');
    const plateHole = circles.find((c) => near(c.r, 5, 1e-9)), legHole = circles.find((c) => near(c.r, 3, 1e-9));
    ok(circles.length === 2 && plateHole && near(plateHole.c[0], 30, 1e-6) && near(plateHole.c[1], 30, 1e-6), 'the plate\'s hole is a circle in the flat where it was drawn (30, 30) R5');
    ok(legHole && near(legHole.c[0], 50, 1e-6) && near(legHole.c[1], 60 + BA(90) + 10, 1e-6), `the leg's hole comes along unfolded: centre (50, 60 + BA + 10) = (50, ${legHole ? legHole.c[1].toFixed(6) : '?'}) R3`);
    ok(rel(fl.area, 100 * (60 + BA(90) + 20) - 25 * PI - 9 * PI, 1e-9), 'area less both holes');
    // the DXF, read back by ezdxf
    const dxf = EX.dxfFlat(fl);
    ok(dxf.counts.line === 4 && dxf.counts.circle === 2 && dxf.counts.bend === 1 && dxf.counts.text === 1, `DXF: 4 lines and 2 circles on OUTLINE, 1 bend line, 1 note (${JSON.stringify(dxf.counts)})`);
    const PY = path.join(HERE, 'venv/bin/python');
    if (fs.existsSync(PY)) {
      const f1 = path.join(REPO, 'tmp', 'partcraft-flat.dxf');
      fs.mkdirSync(path.dirname(f1), { recursive: true });
      fs.writeFileSync(f1, dxf.text);
      const { execFileSync } = await import('node:child_process');
      const out = JSON.parse(execFileSync(PY, ['-c', `import sys, json, ezdxf
d = ezdxf.readfile(sys.argv[1]); m = d.modelspace()
au = d.audit()
lines = [[list(e.dxf.start)[:2], list(e.dxf.end)[:2]] for e in m.query('LINE[layer=="OUTLINE"]')]
circ = [[list(e.dxf.center)[:2], e.dxf.radius] for e in m.query('CIRCLE')]
bend = [e for e in m.query('LINE[layer=="BEND"]')]
txt = [e.plain_text() for e in m.query('TEXT')]
print(json.dumps({'errors': len(au.errors), 'lines': lines, 'circles': circ, 'bends': len(bend), 'bendLt': d.layers.get('BEND').dxf.linetype, 'text': txt, 'units': d.header.get('$INSUNITS')}))`, f1], { encoding: 'utf8' }));
      const xs = out.lines.flat().map((p) => p[0]), ys = out.lines.flat().map((p) => p[1]);
      ok(out.errors === 0 && out.lines.length === 4 && near(Math.max(...ys), 80 + BA(90), 1e-9) && near(Math.max(...xs), 100, 1e-9) && out.circles.length === 2 && out.bends === 1 && out.bendLt === 'DASHED' && out.units === 4, `ezdxf reads the DXF with no audit errors: the outline 100 × ${(80 + BA(90)).toFixed(6)} mm, 2 circles, the bend line on dashed layer BEND, units mm`);
      ok(out.text.length === 1 && /^UP 90° R2$/.test(out.text[0]), `the bend note reads "${out.text[0]}"`);
    } else skip('ezdxf not installed (tools/partcraft-test/venv)');
    // a bent U base: the developed rectangle
    const u = P.newPart('Channel');
    const us = sketchOn(u, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]]));
    P.addFeature(u, 'sheetbase', { sketch: us.id, t: 2, r: 2, k: 0.44, depth: 50 });
    fl = FL.sheetFlat(u, oc);
    const L = 84 + 2 * (PI / 2) * 2.88;
    ok(fl.kind === 'bent' && rel(fl.area, L * 50) && fl.bends.length === 2 && near(fl.bends[0].a[0], 26 + (PI / 2) * 2.88 / 2, 1e-9) && fl.bends.every((b) => !b.up), `bent U channel: ${L.toFixed(6)} × 50 with two bend lines (first at ${fl.bends[0].a[0].toFixed(4)}); seen from the drawn (outside) face both bends go DOWN`);
    // flanges on a bent base: refused in words
    const err = (() => { try { FL.sheetFlat(u, oc); P.addFeature(u, 'sheetflange', { edge: { faces: ['f2.side:s0', 'f2.end'], at: [0, 15, 50] }, angle: 90, length: 5 }); FL.sheetFlat(u, oc); return ''; } catch (e) { return e.message; } })();
    ok(err === '' || /cannot be laid flat yet/.test(err), `an edge flange on a bent base flange: ${err ? '"' + err + '"' : 'the flange did not build, so the flat is the channel'}`);
    const none = (() => { try { FL.sheetFlat(P.newPart('Empty'), oc); return ''; } catch (e) { return e.message; } })();
    ok(/needs a base flange/.test(none), `no base flange: "${none}"`);
  }

  // ======================================================================================
  section('sheet metal: the file');
  {
    const part = P.newPart('File');
    let top = null;
    const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
    const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1.5, r: 3, k: 0.4 });
    P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 1.5] }, angle: 120, length: 12, offsets: [5, 0], relief: 'rect', reliefWidth: 1.5 });
    ok(P.fileVersion(part) === 3, 'a part with sheet metal is file version 3');
    const back = P.readPart(JSON.stringify({ ...part, version: P.fileVersion(part) }));
    const b2 = back.features[1], f2 = back.features[2];
    ok(b2.type === 'sheetbase' && b2.t === 1.5 && b2.r === 3 && b2.k === 0.4 && f2.type === 'sheetflange' && f2.angle === 120 && f2.offsets[0] === 5 && f2.reliefWidth === 1.5 && f2.edge.faces[0] === `${base.id}.end`, 'base and edge flange round-trip through the file');
    const bad = (mut) => { const j = JSON.parse(JSON.stringify({ ...part, version: 3 })); mut(j); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    ok(/thickness, radius, K-factor or depth is bad/.test(bad((j) => { j.features[1].k = 0.9; })) && /angle or length is bad/.test(bad((j) => { j.features[2].angle = 0; })) && /offsets is bad/.test(bad((j) => { j.features[2].offsets = [-1, 0]; })) && /relief is bad/.test(bad((j) => { j.features[2].relief = 'round'; })), 'tampered values refused: K 0.9, angle 0, a negative offset, an unknown relief');
    ok(bad((j) => { j.features[2].edge = { faces: ['f99.end', 'f2.side:x'] }; }) !== '', 'an edge naming a feature that is not in the file is refused');
  }

  // ======================================================================================
  section('sheet metal: Perforate, holes in the flat pattern (0.14 MW.144)');
  {
    const K = await import(DEV + 'kernel.js');
    const U = await import(DEV + 'sheet-unfold.js');
    const SC = await import(DEV + 'script.js');
    const EX = await import(DEV + 'export.js');
    const CG = await import(DEV + 'cellgrid.js');
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    const build = (part) => K.regenerate(part, M, { checkpoints: false });
    const BA = (PI / 2) * (1.5 + 0.44 * 1.5);   // the flange's bend allowance, worked here
    /** A w × 120 plate, t 1.5, r 1.5, a 40 flange up on the far long edge. */
    const guard = (w = 200) => {
      const part = P.newPart('Guard');
      let top = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [w, 120]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1.5, r: 1.5, k: 0.44 });
      const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [w / 2, 120, 1.5] }, angle: 90, length: 40 });
      return { part, sk, base, fl };
    };
    const perf = (part, face, props = {}) => P.addFeature(part, 'cellgrid', { ...CG.PERFORATE_DEFAULTS(), margin: 6, sketch: null, faces: [{ name: face }], ...props });
    const circles = (fl) => fl.segs.filter((s) => s.type === 'circle');

    let g = guard();
    const f = perf(g.part, `${g.base.id}.end`);
    let r = build(g.part), info = r.results.get(f.id).info, flat = U.flatFromRegen(g.part, r);
    // lattice 8 along, 4√3 between rows, in the 188 × 108 area: 15 rows, 23 or 22 holes
    let want = 0;
    for (let j = -20; j <= 20; j++) for (let i = -30; i <= 30; i++) { const x = i * 8 + (Math.abs(j) % 2) * 4, y = j * 4 * Math.sqrt(3); if (Math.abs(x) <= 94 - 2.5 + 1e-9 && Math.abs(y) <= 54 - 2.5 + 1e-9) want++; }
    ok(allOk(r) && info.cells === want && info.sheet === true, `the base face: ${info.cells} holes (the lattice written here: ${want}), open ${info.open} %, wall ${info.wall}${allOk(r) ? '' : ' — ' + why(r)}`);
    ok(near(info.open, 100 * want * CG.facetArea(f, g.part.resolution) / (188 * 108), 1e-3) && info.wall === 3, "open share = holes × the 64-sided 5 mm circle / (188 × 108); smallest wall 3");
    const cs = circles(flat);
    ok(cs.length === want && cs.every((c) => near(c.r, 2.5, 1e-9)), `every hole is in the flat as a circle of radius 2.5 (${cs.length})`);
    ok(cs.every((c) => c.c[0] >= 8.5 - 1e-4 && c.c[0] <= 191.5 + 1e-4 && c.c[1] >= 8.5 - 1e-4 && c.c[1] <= 111.5 + 1e-4), `none nearer than 6 to an edge or to where the bend starts (y 120): y ${Math.min(...cs.map((c) => c.c[1])).toFixed(3)}…${Math.max(...cs.map((c) => c.c[1])).toFixed(3)}`);
    ok(near(flat.area, 200 * (160 + BA) - want * PI * 6.25, 1e-5), 'the flat area is the blank less the holes');
    const dxf = EX.dxfFlat(flat, () => 'x').text;
    ok((dxf.match(/\r\n  0\r\nCIRCLE\r\n/g) || []).length === want, 'the DXF holds one CIRCLE per hole');

    const f2 = perf(g.part, `${g.fl.id}.side:leg`, { shape: 'square', size: 4, pitch: 6, margin: 3 });
    r = build(g.part); info = r.results.get(f2.id).info; flat = U.flatFromRegen(g.part, r);
    const lines = flat.segs.filter((s) => s.type === 'line');
    const onLeg = lines.filter((s) => Math.min(s.a[1], s.b[1]) >= 120 + BA + 3 - 1e-3 && Math.max(s.a[1], s.b[1]) <= 120 + BA + 40 - 3 + 1e-3);
    ok(allOk(r) && info.cells > 100 && onLeg.length === 4 * info.cells && lines.length === 4 + 4 * info.cells && circles(flat).length === want, `square holes on the flange face lie on the flange's part of the blank (${info.cells} squares, y from 120 + ${BA.toFixed(3)} + 3)${allOk(r) ? '' : ' — ' + why(r)}`);
    ok(near(flat.area, 200 * (160 + BA) - want * PI * 6.25 - info.cells * 16, 1e-4), 'area less the squares too');

    g = guard(240);
    const f3 = perf(g.part, `${g.base.id}.end`);
    r = build(g.part);
    const c3 = circles(U.flatFromRegen(g.part, r));
    ok(r.results.get(f3.id).info.cells > want && c3.length === r.results.get(f3.id).info.cells && Math.max(...c3.map((c) => c.c[1])) <= 111.5 + 1e-4, `the plate 240 wide: more holes (${c3.length}), still clear of the bend`);

    // more walls than are named on a plain part: still circles in the flat
    g = guard();
    const f4 = perf(g.part, `${g.base.id}.end`, { size: 3, pitch: 5 });
    let t0 = Date.now(); r = build(g.part); const tb = Date.now() - t0;
    t0 = Date.now(); const fl4 = U.flatFromRegen(g.part, r); const tf = Date.now() - t0;
    const n4 = r.results.get(f4.id).info.cells;
    ok(n4 > 600 && circles(fl4).length === n4 && circles(fl4).every((c) => near(c.r, 1.5, 1e-9)), `${n4} holes (over 600): all circles (build ${tb} ms, flat ${tf} ms)`);

    // a sketch outline on the sheet: kept to the face and clear of the bend; across the bend line it is refused
    const withSketch = (x0, y0, x1, y1) => {
      const m = guard();
      const sk = S.newSketch(); S.addRect(sk, [x0, y0], [x1, y1]);
      const s = P.addFeature(m.part, 'sketch', { plane: { kind: 'face', feature: m.base.id, face: 'end' }, sketch: sk });
      const p = perf(m.part, null, { sketch: s.id, faces: [] });
      const rr = build(m.part);
      return { ...m, p, r: rr, x: rr.results.get(p.id) };
    };
    const vol = build(guard().part).stats.volume;
    let m = withSketch(40, 40, 120, 90);
    ok(m.x.status === 'ok' && circles(U.flatFromRegen(m.part, m.r)).length === m.x.info.cells && m.x.info.cells > 20, `a sketch outline well inside the face: ${m.x.status === 'ok' ? m.x.info.cells : m.x.message}`);
    m = withSketch(40, 60, 120, 120);
    let cc = m.x.status === 'ok' ? circles(U.flatFromRegen(m.part, m.r)) : [];
    ok(m.x.status === 'ok' && cc.length === m.x.info.cells && Math.max(...cc.map((c) => c.c[1])) <= 111.5 + 1e-4, `an outline up to the bend line keeps the margin from the bend: highest hole y ${cc.length ? Math.max(...cc.map((c) => c.c[1])).toFixed(3) : m.x.message}`);
    m = withSketch(-30, -30, 250, 100);
    cc = m.x.status === 'ok' ? circles(U.flatFromRegen(m.part, m.r)) : [];
    ok(m.x.status === 'ok' && cc.length === m.x.info.cells && cc.every((c) => c.c[0] >= 8.5 - 1e-4 && c.c[0] <= 191.5 + 1e-4 && c.c[1] >= 8.5 - 1e-4), `an outline past free edges keeps the margin from the sheet's edges (${m.x.status === 'ok' ? cc.length : m.x.message})`);
    m = withSketch(40, 80, 120, 130);
    ok(m.x.status === 'error' && /reaches into a bend: holes across a bend are not built/.test(m.x.message) && near(m.r.stats.volume, vol, 1e-9), `across the bend line: refused ("${m.x.message}"), the part as it was`);

    // through the sheet only: a U channel's other leg is not drilled
    {
      const part = P.newPart('U');
      const sk = sketchOn(part, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]]));
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44, depth: 50 });
      const r0 = build(part);
      const leg = r0.faces.filter((q) => q.type === 'plane' && Math.abs(q.n[0] + 1) < 1e-9).sort((a, b) => a.o[0] - b.o[0])[0];   // the outer face of the leg at x 0
      const p = perf(part, leg.name, { faces: [{ name: leg.name, at: leg.at }], margin: 3 });
      const rr = build(part), x = rr.results.get(p.id);
      ok(x.status === 'ok' && near(r0.stats.volume - rr.stats.volume, x.info.cells * PI * 6.25 * 2, 0.01 * x.info.cells * PI * 6.25 * 2) && base, `U channel: only the picked leg is drilled (${x.status === 'ok' ? `${x.info.cells} holes, ${(r0.stats.volume - rr.stats.volume).toFixed(2)} removed` : x.message})`);
    }
    {
      const m2 = guard();
      const edge = perf(m2.part, `${m2.fl.id}.side:tip`);
      const x = build(m2.part).results.get(edge.id);
      ok(x.status === 'error' && /flat face of the sheet/.test(x.message), `an edge face is refused: "${x.message}"`);
    }

    // file and script carry the fields
    g = guard(); const f5 = perf(g.part, `${g.base.id}.end`);
    const back = P.readPart(P.toJSON(g.part)).features.at(-1);
    ok(P.fileVersion(g.part) === 12 && back.sheet === true && back.pitch === 8, 'saved: version 12, sheet and pitch kept');
    const sc = SC.scriptToPart(SC.partToScript(g.part).text).part.features.at(-1);
    ok(sc.sheet === true && sc.pitch === 8 && sc.size === f5.size && sc.edge === 'whole', 'script round trip carries pitch and sheet (and the Edge choice)');
    m = withSketch(40, 40, 120, 90);
    const sp = SC.scriptToPart(SC.partToScript(m.part).text).part, sg = sp.features.at(-1);
    ok(sp.features.find((x) => x.id === sg.sketch)?.type === 'sketch' && sg.sheet === true, 'script round trip of a grid on a sketch outline names the sketch');
  }

  // ======================================================================================
  section('sheet metal: a flange up to a point (0.14 MW.137)');
  {
    const K = await import(DEV + 'kernel.js');
    const U = await import(DEV + 'sheet-unfold.js');
    const SC = await import(DEV + 'script.js');
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    const build = (part) => K.regenerate(part, M, { checkpoints: false });
    // the function: a leg starting at (0, 62, 4)
    const c = Math.SQRT1_2;
    ok(near(SM.flangeLengthTo([0, 62, 4], [0, 0, 1], [0, 70, 39], 0), 35, 1e-12) && near(SM.flangeLengthTo([0, 62, 4], [0, 0, 1], [0, 70, 39], 5), 40, 1e-12), '90°: the height above the leg start (35), plus the offset (40)');
    ok(near(SM.flangeLengthTo([0, 0, 0], [0, c, c], [7, 10, 20], 0), 30 * c, 1e-12) && near(SM.flangeLengthTo([0, 0, 0], [0, 3, 3], [7, 10, 20], 0), 30 * c, 1e-12), '45°: the projection on the leg (a direction of any length)');
    ok(near(SM.flangeLengthTo([0, 62, -2], [0, 0, -1], [0, 70, -37], 0), 35, 1e-12) && SM.flangeLengthTo([0, 62, 4], [0, 0, 1], [0, 70, 0], 0) === -4, 'flipped: measured downwards; a point behind the start is negative');

    // plate 100 × 60 × 2 on the front plane, a flange on the top face's far edge; the point in an upright sketch (right plane: (a, b) = (0, b, −a))
    const make = (extra = {}, at = [-39, 70]) => {
      const part = P.newPart('UpTo');
      let top = null, pid = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
      const ps = S.newSketch(); pid = S.addPoint(ps, at[0], at[1]);
      const psk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: ps });
      const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] }, angle: 90, length: 20, upTo: { kind: 'sketch', sketch: psk.id, entity: pid }, ...extra });
      const move = (a, b) => { const q = psk.sketch.entities.find((e) => e.id === pid); q.x = a; q.y = b; };
      return { part, base, psk, pid, fl, move };
    };
    const run = (m) => { const r = build(m.part); return { r, x: r.results.get(m.fl.id), z: [r.stats.bbox.min[2], r.stats.bbox.max[2]] }; };
    const flatH = (m) => { const fl = U.flatFromRegen(m.part, build(m.part)); return fl.box.y1 - fl.box.y0; };
    let m = make();
    let o = run(m);
    ok(o.x.status === 'ok' && !o.x.warning && near(o.x.info.lengthUsed, 35, 1e-9) && near(o.z[1], 39, 1e-5), `up to point: length used 35, the leg ends level with the point (z ${o.z[1].toFixed(5)})`);
    const h0 = flatH(m);
    // 60 + allowance (π/2)(2 + 0.88) + 35
    ok(near(h0, 60 + (PI / 2) * 2.88 + 35, 1e-3), `flat pattern uses the length used: ${h0.toFixed(4)}`);
    m.move(-49, 70); o = run(m);
    ok(near(o.x.info.lengthUsed, 45, 1e-9) && near(o.z[1], 49, 1e-5) && near(flatH(m) - h0, 10, 1e-6), 'the point 10 further: the leg and the flat are 10 longer');
    m.fl.upOffset = 5; o = run(m);
    ok(near(o.x.info.lengthUsed, 50, 1e-9) && near(o.z[1], 54, 1e-5), 'offset 5: the leg ends 5 past the point');
    m.fl.upOffset = 0; m.move(10, 70); o = run(m);
    ok(o.x.status === 'ok' && o.x.info.typed === true && o.x.info.lengthUsed === 20 && near(o.z[1], 24, 1e-5) && /length of -14 mm.*last typed length, 20 mm/.test(o.x.warning), `point behind the bend: said ("${o.x.warning}"), built with the typed length`);

    m = make({ flip: true }, [37, 70]); o = run(m);   // z = −37; the leg starts at z = −2
    ok(!o.x.warning && near(o.x.info.lengthUsed, 35, 1e-9) && near(o.z[0], -37, 1e-5), `flipped: down to the point (z ${o.z[0].toFixed(5)})`);
    // 45°: start (u, v) = (r sin45, r − r cos45) from the edge (y 60, z 2); the point at y 80, z 40
    m = make({ angle: 45 }, [-40, 80]); o = run(m);
    const want = (80 - (60 + 2 * c)) * c + (40 - (2 + 2 - 2 * c)) * c;
    ok(!o.x.warning && near(o.x.info.lengthUsed, want, 1e-9), `45°: ${o.x.info?.lengthUsed} = ${want}`);

    // the point cannot be found: the part does not fall apart
    m = make(); m.fl.upTo = { ...m.fl.upTo, entity: 'p999' }; o = run(m);
    ok(o.x.status === 'ok' && /no longer in .*last typed length, 20 mm/.test(o.x.warning) && near(o.z[1], 24, 1e-5), `point removed from its sketch: "${o.x.warning}"`);
    m = make(); m.psk.suppressed = true; o = run(m);
    ok(o.x.status === 'ok' && /not built/.test(o.x.warning), `its sketch suppressed: "${o.x.warning}"`);
    m = make(); ok(P.dependents(m.part, m.psk.id).length === 0, 'Delete does not take the flange with the point\'s sketch');
    P.deleteFeatures(m.part, [m.psk.id]);
    m.part = P.readPart(P.toJSON(m.part)); o = run(m);
    ok(o.x?.status === 'ok' && /was deleted/.test(o.x.warning) && near(o.z[1], 24, 1e-5), `its sketch deleted, saved and read back: "${o.x?.warning}"`);

    // the other point kinds: a point feature, and the end of an edge of an earlier flange
    m = make(); m.part.features.splice(3, 0, P.addFeature(m.part, 'point', { mode: 'xyz', p: [0, 70, 29] })); m.part.features.pop();
    m.fl.upTo = { kind: 'ref', feature: m.part.features[3].id }; o = run(m);
    ok(!o.x.warning && near(o.x.info.lengthUsed, 25, 1e-9), `a point feature: ${o.x.info?.lengthUsed} ${o.x.warning || ''}`);
    m = make();
    let bottom = null; for (const e of m.part.features[0].sketch.entities) if (e.type === 'line') { bottom = e.id; break; }
    const first = P.addFeature(m.part, 'sheetflange', { edge: { faces: [`${m.base.id}.end`, `${m.base.id}.side:${bottom}`], at: [50, 0, 2] }, angle: 90, length: 30 });
    m.part.features.splice(m.part.features.indexOf(m.fl), 0, m.part.features.pop());
    delete m.fl.upTo;
    const r0 = build(m.part);
    const tip = r0.edges.filter((e) => e.type === 'line' && e.faces.every((n) => n.startsWith(first.id + '.')) && Math.abs(e.a[2] - 34) < 1e-4 && Math.abs(e.b[2] - 34) < 1e-4)[0];
    m.fl.upTo = tip ? { kind: 'vertex', edge: { faces: [...tip.faces], at: [...tip.at] }, p: [...tip.a] } : null; o = run(m);
    ok(!!tip && !o.x.warning && near(o.x.info.lengthUsed, 30, 1e-5), `the corner of an earlier flange's tip: the same height, 30 (${o.x.info?.lengthUsed}) ${o.x.warning || ''}`);

    // order, file, script, exact kernel
    m = make();
    const mv = P.canMove(m.part, m.fl.id, 2);
    ok(P.dependsOn(m.fl).includes(m.psk.id) && !mv.ok && mv.reason.includes(m.psk.name), `the point's sketch stays before the flange: "${mv.reason}"`);
    ok(P.fileVersion(m.part) === 10, 'file version 10 with a flange up to a point');
    m.fl.upOffset = 2.5;
    let back = P.readPart(P.toJSON(m.part)).features.at(-1);
    ok(JSON.stringify(back.upTo) === JSON.stringify(m.fl.upTo) && back.upOffset === 2.5 && back.length === 20, 'file round trip: point, offset, typed length');
    const sc = SC.scriptToPart(SC.partToScript(m.part).text).part;
    const sf = sc.features.at(-1);
    ok(sf.upTo?.entity === m.pid && sc.features.find((x) => x.id === sf.upTo.sketch)?.type === 'sketch' && sf.upOffset === 2.5, 'script round trip carries the point and offset');
    const bad = JSON.parse(P.toJSON(m.part)); bad.features.at(-1).upOffset = 'x';
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg !== '', 'a bad offset in the file is refused');
    const old = make({ upTo: undefined }); delete old.fl.upTo; o = run(old);
    back = P.readPart(P.toJSON(old.part)).features.at(-1);
    ok(P.fileVersion(old.part) === 3 && !('upTo' in back) && !('upOffset' in back) && near(o.z[1], 24, 1e-5) && o.x.info === undefined, 'a typed flange is unchanged (version 3, no new fields)');
    m.fl.upOffset = 0;
    const x = xb(m.part);
    ok(allOk(x) && near(x.results.get(m.fl.id).info.lengthUsed, 35, 1e-9) && near(bbox(x).max[2], 39, 1e-5), `exact kernel: the same length${allOk(x) ? '' : ' — ' + why(x)}`);
  }
}

/**
 * 0.14 MW.399: bends numbered in an order the person sets (no OpenCascade: the mesh kernel makes the flat).
 *   node tools/partcraft-test/test-sheetmetal.mjs --bend-order [--verbose]
 */
export async function runBendOrderTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const EX = await import(DEV + 'export.js');
  const X2 = await import(DEV + 'dxf2000-export.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  section('MW.399: orderBends');
  const bs = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), angle: 90, r: 2, up: true }));
  ok(same(SM.orderBends(bs, undefined).map((b) => [b.id, b.no]), [['a', 1], ['b', 2], ['c', 3], ['d', 4]]), 'no order: feature order, numbered 1 to 4');
  ok(same(SM.orderBends(bs, ['c', 'a']).map((b) => b.id), ['c', 'a', 'b', 'd']), 'ids in the order first, the rest after as they came');
  ok(same(SM.orderBends(bs, ['zz', 'd', 'd']).map((b) => [b.id, b.no]), [['d', 1], ['a', 2], ['b', 3], ['c', 4]]), 'a missing id is dropped, a repeated one counts once, no gap in the numbers');
  ok(!('no' in bs[0]), 'the input is not changed');
  let o = SM.moveBend(bs, undefined, 3, -1); o = SM.moveBend(bs, o, 2, -1);
  ok(same(o, ['a', 'd', 'b', 'c']), 'bend 4 moved up twice is bend 2; the old 2 and 3 are 3 and 4');
  ok(same(SM.moveBend(bs, o, 0, -1), o) && same(SM.moveBend(bs, o, 3, 1), o), 'moving the first up or the last down changes nothing');
  ok(same(SM.cleanBendOrder(['a', 3, '', null, 'a', 'b']), ['a', 'b']) && same(SM.cleanBendOrder('x'), []), 'cleanBendOrder keeps strings once');
  ok(SM.bendNote({ no: 2, up: false, angle: 90, r: 2 }, { up: 'UP', down: 'DOWN' }) === '2 DOWN 90° R2', 'bendNote starts with the number');

  section('MW.399: ids in the mesh flat, over a rebuild');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: front, sketch: sk }); };
  const part = P.newPart('Bracket'); let ids;
  const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); ids = s.entities.filter((e) => e.type === 'line').map((e) => e.id); });
  const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
  const mids = [[50, 0, 2], [100, 30, 2], [50, 60, 2], [0, 30, 2]];
  const edge = (i) => ({ faces: [`${base.id}.end`, `${base.id}.side:${ids[i]}`], at: mids[i] });
  const fls = [0, 1, 2, 3].map((i) => P.addFeature(part, 'sheetflange', { edge: edge(i), angle: 90, length: 20 }));
  const flat = () => { const r = K.regenerate(part, M, { checkpoints: false }); return U.flatFromRegen(part, r); };
  let fl = flat();
  ok(fl.bends.length === 4 && fl.bends.every((b) => typeof b.id === 'string' && b.id.endsWith('.0')) && new Set(fl.bends.map((b) => b.id)).size === 4, 'four bends, four different ids');
  const idsA = fl.bends.map((b) => b.id).sort();
  ok(same(idsA, fls.map((f) => f.id + '.0').sort()), 'the id is the flange feature id and an index');
  fls[1].length = 31; const fl2 = flat();
  ok(same(fl2.bends.map((b) => b.id).sort(), idsA), 'ids are the same after a length changes');
  fls[1].length = 20;
  const ord = SM.orderBends(fl.bends, [fls[3].id + '.0', fls[2].id + '.0']);
  ok(ord[0].name === fls[3].name && ord[1].name === fls[2].name && ord.map((b) => b.no).join() === '1,2,3,4', 'the flat bends come out in the set order');
  const labels = (b) => `${b.no} ${b.up ? 'UP' : 'DOWN'} ${+b.angle.toFixed(2)}%%d R${+b.r.toFixed(3)}`;
  const dxf = EX.dxfFlat({ ...fl, bends: ord }, labels).text, dxf2 = X2.dxf2000Flat({ ...fl, bends: ord }, labels).text;
  const notes = (t) => { const L = t.split(/\r?\n/), out = []; for (let i = 0; i < L.length; i++) if (L[i].trim() === '8' && L[i + 1] === 'BEND_NOTES') { for (let j = i; j < i + 40; j++) if (L[j].trim() === '1') { out.push(L[j + 1]); break; } } return out; };
  ok(same(notes(dxf).map((x) => x.split(' ')[0]), ['1', '2', '3', '4']) && notes(dxf).length === 4, `DXF: four notes on BEND_NOTES numbered in order (${notes(dxf).join(' | ')})`);
  ok(same(notes(dxf2).map((x) => x.split(' ')[0]), ['1', '2', '3', '4']), 'DXF 2000: the same numbers');

  section('MW.399: the bend table text');
  const head = { no: 'No.', name: 'Bend', dir: 'Direction', angle: 'Angle (°)', r: 'Inside radius (mm)', ba: 'Allowance (mm)', ded: 'Deduction (mm)', t: 'Thickness (mm)', k: 'K-factor', table: 'Bend table kind' };
  const csv = SM.bendTableCsv(ord, { t: 2, k: 0.44 }, head, { up: 'Up', down: 'Down' });
  const rows = csv.trim().split('\r\n');
  ok(rows[0] === 'No.,Bend,Direction,Angle (°),Inside radius (mm),Allowance (mm),Deduction (mm)' && rows.length === 8, 'a row of column names, four bends, a blank line, thickness and K-factor');
  const c1 = rows[1].split(',');
  ok(c1[0] === '1' && c1[1] === ord[0].name && c1[2] === 'Up' && c1[3] === '90' && c1[4] === '2' && Math.abs(+c1[5] - ord[0].ba) < 1e-6 && Math.abs(+c1[6] - ord[0].deduction) < 1e-6, `row 1: ${rows[1]}`);
  ok(rows[6] === 'Thickness (mm),2' && rows[7] === 'K-factor,0.44', 'thickness and K-factor lines, point as decimal mark');
  const csvT = SM.bendTableCsv([{ no: 1, name: 'x', up: true, angle: 180, r: 1, ba: 4.5, deduction: null }], { t: 1, k: 0.4, table: { kind: 'k', rows: [[1, 1, 180, 0.4]] } }, head, { up: 'Up', down: 'Down' });
  ok(csvT.split('\r\n')[1] === '1,x,Up,180,1,4.5,' && csvT.includes('Bend table kind,k'), 'empty deduction at 180°, table kind line');

  section('MW.399: the file');
  const v0 = P.fileVersion(part), j0 = JSON.parse(P.toJSON(part));
  ok(!JSON.stringify(j0).includes('bendOrder'), 'no order set: no bendOrder in the file');
  base.bendOrder = [fls[3].id + '.0', fls[2].id + '.0'];
  const v1 = P.fileVersion(part), j1 = JSON.parse(P.toJSON(part));
  ok(v1 === v0 && j1.version === j0.version, `an order does not raise the file version (${v0})`);
  const back = P.readPart(P.toJSON(part));
  ok(same(back.features.find((f) => f.type === 'sheetbase').bendOrder, base.bendOrder), 'round trip keeps the order');
  const old = JSON.parse(P.toJSON(part)); delete old.features.find((f) => f.type === 'sheetbase').bendOrder;
  const back0 = P.readPart(JSON.stringify(old)), b0 = back0.features.find((f) => f.type === 'sheetbase');
  ok(!('bendOrder' in b0) && !JSON.stringify(JSON.parse(P.toJSON(back0))).includes('bendOrder'), 'a part saved before this: no order, and saving it again writes none');
  const junk = JSON.parse(P.toJSON(part)); junk.features.find((f) => f.type === 'sheetbase').bendOrder = [1, 'x', 'x', null];
  ok(same(P.readPart(JSON.stringify(junk)).features.find((f) => f.type === 'sheetbase').bendOrder, ['x']), 'a damaged order is cleaned, not refused');
  junk.features.find((f) => f.type === 'sheetbase').bendOrder = [];
  ok(!('bendOrder' in P.readPart(JSON.stringify(junk)).features.find((f) => f.type === 'sheetbase')), 'an empty order is not kept');
  delete base.bendOrder;
  K.clearCheckpoints();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  if (process.argv.includes('--bend-order')) {
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    await runBendOrderTests({ ok, section, M });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  await runSheetMetalTests({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
