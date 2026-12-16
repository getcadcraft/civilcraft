#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheet-check.mjs — 0.14 MW.294 Check sheet metal (sheet-check.js) on the mesh kernel: one built part per rule that trips it and
 * one that does not, the fixes, the limits table in the file. Numbers worked by hand beside each.
 *   node tools/partcraft-test/test-sheet-check.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runSheetCheckTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const C = await import(DEV + 'sheet-check.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw, plane = front) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const run = (part, limits) => C.checkSheetMetal(part, build(part), limits);
  const codes = (r) => r.items.map((i) => i.code).sort().join(',');
  const plate = (w = 100, h = 60, t = 2, r = 2) => {
    const part = P.newPart('Bracket'); let ids;
    const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [w, h]); ids = s.entities.filter((e) => e.type === 'line').map((e) => e.id); });
    const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t, r, k: 0.44 });
    const mids = [[w / 2, 0, t], [w, h / 2, t], [w / 2, h, t], [0, h / 2, t]];
    return { part, base, edge: (i) => ({ faces: [`${base.id}.end`, `${base.id}.side:${ids[i]}`], at: mids[i] }) };
  };
  const test = async (name, fn) => { try { await fn(); } catch (e) { ok(false, `${name}: ${e.stack || e.message}`); } };

  section('Check sheet metal: radius and flange (rules 1, 2)');
  await test('small radius, short flange', () => {
    const { part, base, edge } = plate(100, 60, 2, 0.5);
    const fl = P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 5 });
    const r = run(part);
    const rad = r.items.find((i) => i.code === 'radius-small'), sh = r.items.find((i) => i.code === 'flange-short');
    ok(rad && rad.value === 0.5 && rad.limit === 2 && rad.featureId === base.id, `radius 0.5 under 1.0 × 2 = 2 (steel row), on the base flange`);
    ok(sh && sh.value === 5 && sh.limit === 4 * 2 + 0.5 && sh.featureId === fl.id, 'flange 5 under 4 × 2 + 0.5 = 8.5');
    ok(rad.where?.point && sh.where?.point, 'each has a place on the folded part');
    ok(C.applyFix(part, rad) && base.r === 2, 'fix on the radius sets 2');
    ok(!run(part).items.some((i) => i.code === 'radius-small'), 'the radius line goes');
    const r2 = run(part), sh2 = r2.items.find((i) => i.code === 'flange-short');
    ok(sh2 && sh2.limit === 10, 'with radius 2 the flange limit is 4 × 2 + 2 = 10');
    ok(C.applyFix(part, sh2) && fl.length === 10 && codes(run(part)) === '', 'fix lengthens the flange to 10: clean');
  });
  await test('clean part', () => {
    const { part, edge } = plate(100, 60, 2, 2);
    P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20 });
    const r = run(part);
    ok(r.sheet && r.items.length === 0, 'a clean part has no problems');
    const lim = C.defaultLimits(); lim.rows[0].r = 2;   // limit radius 4 > 2
    ok(codes(run(part, lim)) === 'radius-small', 'a factor changed in the table changes the list');
  });
  await test('no sheet', () => {
    const part = P.newPart('x'); ok(!C.checkSheetMetal(part, build(part)).sheet, 'a part without sheet metal: sheet false');
  });

  section('Check sheet metal: relief, holes (rules 3, 4)');
  await test('relief', () => {
    const { part, edge } = plate();
    const f = P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20, offsets: [10, 10], relief: 'none' });
    let r = run(part);
    const it = r.items.find((i) => i.code === 'no-relief');
    ok(it && it.featureId === f.id && it.fix.key === 'relief', 'offsets with relief none: no-relief with a fix');
    C.applyFix(part, it);
    ok(f.relief === 'rect' && codes(run(part)) === '', 'the fix switches the relief on: clean');
    f.offsets = [10, 10]; f.relief = 'slit';
    ok(!run(part).items.some((i) => i.code === 'no-relief'), 'a slit relief is a relief: no finding');
    f.offsets = [0, 0]; f.relief = 'none';
    ok(codes(run(part)) === '', 'no offsets: the bend runs edge to edge, no relief needed');
  });
  await test('hole near bend', () => {
    const { part, edge } = plate();
    P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 90, length: 20 });
    // bend line at y = 60 + BA/2 = 62.26; a 6 mm hole whose edge is 3 mm from it
    const y = 60 + 4.523893421169302 / 2 - 3 - 3;
    const hs = sketchOn(part, (s) => S.addCircle(s, [50, y], 3)); P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const it = run(part).items.find((i) => i.code === 'hole-near-bend');
    ok(it && near(it.value, 3, 1e-3) && it.limit === 2 * 2 + 2, `hole edge ${it && it.value} from the bend line, limit 2 × 2 + 2 = 6`);
    ok(it?.where?.flat && it.where.point, 'the hole has its place on the flat and on the part');
    const far = plate(); P.addFeature(far.part, 'sheetflange', { edge: far.edge(2), angle: 90, length: 20 });
    const h2 = sketchOn(far.part, (s) => S.addCircle(s, [50, 30], 3)); P.addFeature(far.part, 'extrude', { sketch: h2.id, op: 'cut', end: 'mid', depth: 10 });
    ok(codes(run(far.part)) === '', 'a hole 20 from the bend is not listed');
  });

  section('Check sheet metal: walls, flat (rules 5, 6, 7, 8)');
  await test('walls clash and stock', async () => {
    const { part, edge } = plate();
    P.addFeature(part, 'sheetflange', { edge: edge(0), angle: 150, length: 50 });
    P.addFeature(part, 'sheetflange', { edge: edge(2), angle: 150, length: 50 });
    const r = run(part);
    ok(r.items.some((i) => i.code === 'walls-clash' && i.severity === 'error' && i.where.point), 'two flanges leaning over the plate cross: walls-clash');
    const ok1 = plate(); P.addFeature(ok1.part, 'sheetflange', { edge: ok1.edge(0), angle: 90, length: 20 }); P.addFeature(ok1.part, 'sheetflange', { edge: ok1.edge(2), angle: 90, length: 20 });
    ok(!run(ok1.part).items.some((i) => i.code === 'walls-clash'), 'two upright flanges do not clash');
    const lim = C.defaultLimits(); lim.stock = { w: 50, h: 50 };
    const big = run(ok1.part, lim).items.find((i) => i.code === 'flat-too-big');
    ok(big && big.severity === 'error', 'the flat (100 wide) is bigger than a 50 × 50 sheet');
    lim.stock = { w: 110, h: 105 };
    ok(!run(ok1.part, lim).items.some((i) => i.code === 'flat-too-big'), 'a 110 × 105 sheet holds the 100 × 109 flat turned 90°');
    const rb = build(ok1.part), U = await import(DEV + 'sheet-unfold.js'), fl0 = U.flatFromRegen(ok1.part, rb);
    ok(C.checkSheetMetal(ok1.part, rb, lim, { flat: { ...fl0, overlap: true } }).items.some((i) => i.code === 'flat-overlap' && i.severity === 'error') && !C.checkSheetMetal(ok1.part, rb, lim, { flat: fl0 }).items.some((i) => i.code === 'flat-overlap'), 'an overlapping flat is listed (the unfolder says so); a normal one is not');
    lim.stock = null;
    ok(!run(ok1.part, lim).items.some((i) => i.code === 'flat-too-big'), 'no stock typed: skipped');
  });
  await test('no flat', () => {
    const part = P.newPart('x');
    const sk = sketchOn(part, (s) => S.addRect(s, [0, 0], [10, 10]));
    const f = P.addFeature(part, 'sheetflange', { edge: null, angle: 90, length: 10 });
    const r = C.checkSheetMetal(part, build(part));
    ok(r.sheet && r.items.some((i) => i.code === 'no-flat' && i.severity === 'error'), 'a sheet part that does not build: no-flat with its reason');
  });

  section('Check sheet metal: the limits table in the file');
  await test('round trip', () => {
    const { part } = plate();
    ok(P.readPart(P.toJSON(part)).sheetCheck === undefined, 'a part without a table writes none; opens with the starting values');
    part.sheetCheck = C.defaultLimits(); part.sheetCheck.rows[1].r = 3; part.sheetCheck.use = 1; part.sheetCheck.stock = { w: 50, h: 40 };
    const back = P.readPart(P.toJSON(part));
    ok(back.sheetCheck.rows[1].r === 3 && back.sheetCheck.use === 1 && back.sheetCheck.stock.w === 50 && back.sheetCheck.rows.length === 3, 'table, row in use and stock size kept');
    const j = JSON.parse(P.toJSON(part)); j.sheetCheck = { rows: [{ name: 'x', r: 'a', f: 4, h: 2 }], use: 9 };
    ok(P.readPart(JSON.stringify(j)).sheetCheck === undefined && C.limitsOf(P.readPart(JSON.stringify(j))).rows.length === 3, 'a broken table is dropped: the starting values');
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
  await runSheetCheckTests({ ok, section, M });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
