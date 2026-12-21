#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-asm-slide.mjs — 0.16 MW.1034, "Slide until it touches" (asm-slide.js, DOM-free).
 * A plate 100 × 10 × 100 (grounded, top at Y = 10), a 20 mm cube with its foot at Y = 60, a sheet 100 × 1 × 100 with its top at Y = 40.
 *   node tools/partcraft-test/test-asm-slide.mjs   (or runAsmSlideTests() from bin/test-partcraft.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runAsmSlideTests({ ok, section, M = null }) {
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const A = await import(DEV + 'assembly.js'), SL = await import(DEV + 'asm-slide.js'), G = await import(DEV + 'asm-groups.js');
  const V = await import(DEV + 'vec.js'), I18N = await import(DEV + 'i18n.js');
  try { const fs = await import('node:fs'); I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }

  // a block w (x) × h (y) × d (z): sketched on the top plane (x, z) and lifted along y by the app's own plane convention; the box is read back
  const block = (name, w, h, d) => { const part = P.newPart(name), sk = S.newSketch(); S.addRect(sk, [0, 0], [w, d]); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: h }); return { part, regen: K.regenerate(part, M) }; };
  const plate = block('Plate', 100, 10, 100), cube = block('Cube', 20, 20, 20), sheet = block('Sheet', 100, 1, 100);
  // find which world axis the extrusion rose along (the app's base plane), then lift each part so the numbers are the brief's
  const bb = (r) => r.regen.stats?.bbox || (() => { const p = r.regen.mesh.positions, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { mn[i % 3] = Math.min(mn[i % 3], p[i]); mx[i % 3] = Math.max(mx[i % 3], p[i]); } return { min: mn, max: mx }; })();
  const up = [0, 1, 2].find((c) => Math.abs(bb(plate).max[c] - bb(plate).min[c] - 10) < 1e-6);
  ok(up !== undefined, `the blocks build (the plate's 10 mm side is axis ${up})`);
  const dirV = (c, v) => { const o = [0, 0, 0]; o[c] = v; return o; };
  const at = (r, c, lo) => V.translation(dirV(c, lo - bb(r).min[c]));   // the part's low side along `c` placed at lo
  const base = (r, lo) => at(r, up, lo);
  const make = ({ sheetOn = true, joined = false, cubeY = 60 } = {}) => {
    const asm = A.newAssembly('Slide');
    const ip = A.insertPart(asm, plate.part, { place: base(plate, 0) });
    const ic = A.insertPart(asm, cube.part, { place: base(cube, cubeY) });
    const is = sheetOn ? A.insertPart(asm, sheet.part, { place: base(sheet, 39) }) : null;
    let ic2 = null;
    if (joined) { ic2 = A.insertPart(asm, cube.part, { pid: ic.part, place: V.matMul(V.translation(dirV(up === 0 ? 1 : 0, 30)), base(cube, cubeY - 0)) }); G.makeGroup(asm, [ic.id, ic2.id], A.placeAll(asm, new Map()).world, 'Pair'); }
    const builds = new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, p.name === 'Plate' ? plate.regen : p.name === 'Cube' ? cube.regen : sheet.regen]));
    return { asm, ip, ic, is, ic2, builds };
  };
  const mv = (d) => dirV(up, d);

  section('MW.1034 slide until it touches');
  let w = make();
  const t0 = performance.now();
  let r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-200) });
  const ms = performance.now() - t0;
  console.log(`  (acceptance 1 took ${ms.toFixed(0)} ms, ${r.looks} looks)`);
  ok(r.stopped && Math.abs(r.distance - 20) < 0.0015 && r.distance <= 20 && [r.a, r.b].includes(w.is.id), `1. stops on the sheet after ${r.distance.toFixed(4)} mm (to 0.001)`);
  ok(r.share > 0 && Math.abs(r.share * 200 - r.distance) < 1e-9 && r.within < 0.001, `   share × move = distance; bracket within ${r.within.toFixed(5)}`);
  const before = JSON.stringify(w.asm);
  SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-200) });
  ok(JSON.stringify(w.asm) === before, '   the assembly is not changed by a search');

  const thin = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-300) });
  ok(thin.stopped && thin.distance < 20.001 && [thin.a, thin.b].includes(w.is.id), `   the thin sheet at a 300 mm move is not jumped (${thin.distance.toFixed(3)} mm)`);

  w = make({ sheetOn: false });
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-200) });
  ok(r.stopped && Math.abs(r.distance - 50) < 0.0015 && [r.a, r.b].includes(w.ip.id), `2. no sheet: stops on the plate after ${r.distance.toFixed(4)} mm`);
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-30) });
  ok(!r.stopped && r.share === 1 && r.distance === 30, '3. a move of 30 short of the plate: nothing in the way, whole move');
  // from there: move 500 along X
  w.ic.place = V.matMul(V.translation(mv(-30)), w.ic.place);
  const side = up === 0 ? 1 : 0;
  const t1 = performance.now();
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: dirV(side, 500) });
  const ms2 = performance.now() - t1;
  console.log(`  (acceptance 4 took ${ms2.toFixed(1)} ms)`);
  ok(!r.stopped && r.share === 1 && r.boxOnly && r.looks === 0, `4. 500 mm sideways: nothing in the way, by the box test alone (${ms2.toFixed(1)} ms, no solid made)`);

  // 5. slanted: 40 sideways and 80 down from 50 above the plate: the cube meets it at 50/80 of the typed move, the ratio kept
  w = make({ sheetOn: false, cubeY: 60 });
  w.ic.place = V.matMul(V.translation(dirV(side, 30)), w.ic.place);
  const slant = dirV(side, 0); slant[side] = 40; slant[up] = -80;
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: slant });
  ok(r.stopped && [r.a, r.b].includes(w.ip.id) && Math.abs(r.share - 50 / 80) < 2e-5, `5. a slanted move stops touching the plate at ${(r.share * 100).toFixed(3)} % (50/80 = 62.5 %); the 1 : 2 ratio of the two moves is the caller's share × move`);

  // 6. resting: move down onto the plate, then slide down again
  w = make({ sheetOn: false });
  w.ic.place = V.matMul(V.translation(mv(-50)), w.ic.place);
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-20) });
  ok(r.stopped && r.blocked && r.distance === 0 && r.resting.length === 1, '6. resting on the plate: a slide down does not move');
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(20) });
  ok(!r.stopped && r.share === 1, '   a slide away from it is free');

  // 7. half into the plate
  w.ic.place = V.matMul(V.translation(mv(-10)), w.ic.place);
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-20) });
  ok(r.share === 0 && r.overlapping.length === 1 && !r.stopped, '7. half into the plate: refused as overlapping, nothing moves');

  // 8. a second cube held to the first (a rigid group): both move; either meeting the plate stops both
  w = make({ sheetOn: false, joined: true });
  w.asm.groups ||= [];
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: mv(-200) });
  ok(r.stopped && Math.abs(r.distance - 50) < 0.0015, `8. a joined pair slides ${r.distance.toFixed(3)} mm and stops on the plate`);
  r = SL.slideTouch(w.asm, w.builds, M, { inst: w.ic2.id, move: mv(-200) });
  ok(r.stopped && Math.abs(r.distance - 50) < 0.0015, '   the same from the other cube');

  // 9. grounded; zero move; no part
  const code = (f) => { try { f(); return ''; } catch (e) { return e.code || e.message; } };
  w = make();
  ok(code(() => SL.slideTouch(w.asm, w.builds, M, { inst: w.ip.id, move: mv(-5) })) === 'slide.fixed', '9. the grounded part is refused (slide.fixed)');
  ok(code(() => SL.slideTouch(w.asm, w.builds, M, { inst: w.ic.id, move: [0, 0, 0] })) === 'slide.none', 'a zero move is slide.none');
  ok(code(() => SL.slideTouch(w.asm, w.builds, M, { inst: 'nope', move: mv(-5) })) === 'slide.no_part', 'an unknown part is slide.no_part');

  // 11. a threaded hole and its screw: Clash lists the pair as a thread, so it is no stop (the bolt 10 mm into a tapped hole slides on in)
  {
    const F = await import(path.join(HERE, 'fixtures.mjs')), SK = S;
    const pl = P.newPart('Plate'), ps = P.addFeature(pl, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(60, 60).sk });
    const pe = P.addFeature(pl, 'extrude', { sketch: ps.id, depth: 30 });
    const hk = SK.newSketch(); SK.addPoint(hk, 30, 30);
    const hs = P.addFeature(pl, 'sketch', { plane: { kind: 'face', feature: pe.id, face: 'end' }, sketch: hk });
    P.addFeature(pl, 'hole', { sketch: hs.id, kind: 'tapped', size: 'M10', d: 10, depth: 20, through: false, threadDepth: 12, csinkD: 12, csinkAngle: 90 });
    const bolt = P.newPart('Bolt'), bk = SK.newSketch(); SK.addCircle(bk, [0, 0], 5);
    const bs = P.addFeature(bolt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bk });
    P.addFeature(bolt, 'extrude', { sketch: bs.id, depth: 30 });
    P.addFeature(bolt, 'thread', { faces: [{ name: K.regenerate(bolt, M).faces.find((f) => f.type === 'cylinder').name }] });
    const asm = A.newAssembly('Bolted'), ip = A.insertPart(asm, pl), ib = A.insertPart(asm, bolt, { place: V.translation([30, 20, -30]) });   // 10 mm in
    const builds = new Map();
    for (const [pid, p] of Object.entries(asm.parts)) builds.set(pid, K.regenerate(P.readPart(p.part), M));
    const kinds = A.interference(asm, builds, A.placeAll(asm, builds).world, M, { touch: true }).map((c) => c.kind);
    ok(kinds.includes('thread'), `11. Clash lists the bolt in its tapped hole as a thread (${kinds.join(', ')})`);
    r = SL.slideTouch(asm, builds, M, { inst: ib.id, move: [0, -1.5, 0] });
    ok(!r.stopped && r.share === 1 && !r.overlapping.length, '    the screw slides 1.5 mm deeper (10 to 11.5 mm in, inside the 12 mm thread): the thread pair is not a stop and does not refuse');
  }

  // the budget, and the solids deleted (the library's Manifold constructor wrapped to count what is made and deleted)
  let made = 0, gone = 0;
  const Ctor = function (mesh) { const m = new M.Manifold(mesh), d = m.delete.bind(m); made++; m.delete = () => { gone++; return d(); }; return m; };
  Object.assign(Ctor, M.Manifold);
  const M2 = { ...M, Manifold: Ctor };
  r = SL.slideTouch(w.asm, w.builds, M2, { inst: w.ic.id, move: mv(-200), budgetMs: 0 });
  ok(r.timedOut && r.share === 0 && made > 0 && gone === made, `over the budget: timedOut, share 0; ${made} solids made, ${gone} deleted`);
  made = gone = 0;
  SL.slideTouch(w.asm, w.builds, M2, { inst: w.ic.id, move: mv(-200) });
  ok(made === 3 && gone === made, `a whole search makes each part's solid once (${made}) and deletes all (${gone})`);
  made = gone = 0;
  const g = SL.slideSteps(w.asm, w.builds, M2, { inst: w.ic.id, move: mv(-200) });
  g.next(); g.next(); g.return();
  ok(made > 0 && gone === made, `a stopped search (generator returned) lets go of its solids too (${gone}/${made})`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  await runAsmSlideTests({ ok, section: (s) => console.log('== ' + s) });
  console.log(fail ? `\n${pass} ok, ${fail} FAILED` : `\nall ok (${pass})`);
  process.exit(fail ? 1 : 0);
}
