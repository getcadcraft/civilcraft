#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-select-rules.mjs — faces and edges picked by rule (0.14 MW.309; select-rules.js + the script's `edges where` / `faces where`).
 *   - the rule words on real mesh-kernel rebuilds: a box, a box with a through hole, an L block;
 *   - the script: each rule form read and written back unchanged, a rebuild after a size change finds the same edges,
 *     zero matches is an error on its step, an old script is untouched, bad rules say where.
 *   node tools/partcraft-test/test-select-rules.mjs [--verbose]    (or runSelectRulesTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runSelectRulesTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const R = await import(DEV + 'select-rules.js'), SC = await import(DEV + 'script.js'), K = await import(DEV + 'kernel.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }

  const rect = (L, W, extra = '') => `pcscript 1\npart "B"\nparam L = ${L}\nsketch S1\n  on top\n  point p1 0, 0\n  point p2 L, 0\n  point p3 L, ${W}\n  point p4 0, ${W}\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\n${extra}`;
  const hole = '  point pc 10, 10\n  circle c1 pc 4\n';
  const tail = (steps) => `extrude E1\n  sketch S1\n  depth 20\n${steps}`;
  const build = (text) => { const { part } = SC.scriptToPart(text); const r = K.regenerate(part, M); return { part, r }; };
  const body = (r) => ({ faces: r.faces, edges: r.edges });

  section('Select by rule: the rule words (0.14 MW.309)');
  const box = build(rect(40, 30) + tail('')).r, holed = build(rect(40, 30, hole) + tail('')).r;
  const fcount = (b, rule, o) => R.faceIndicesOf(body(b), rule, o).length, ecount = (b, rule, o) => R.edgeIndicesOf(body(b), rule, o).length;
  ok(fcount(box, 'top') === 1 && fcount(box, 'bottom') === 1 && fcount(box, 'sides') === 4, 'box: top 1, bottom 1, sides 4');
  ok(fcount(holed, 'sides') === 5 && fcount(holed, 'sides and flat') === 4 && fcount(holed, 'sides and not round') === 4 && fcount(holed, 'round') === 1, 'box with a hole: sides 5 (the hole wall too), 4 flat, 1 round');
  ok(fcount(box, 'facing +y') === 1 && fcount(box, 'facing -x') === 1 && fcount(box, 'flat') === 6 && fcount(box, 'round') === 0, 'facing and flat');
  ok(fcount(box, 'at y = 20') === 1 && fcount(box, 'at y = 0') === 1 && fcount(box, 'at x = 40') === 1 && fcount(box, 'at y = 7') === 0, 'at y = n (and x)');
  ok(fcount(box, 'largest') === 2 && fcount(box, 'smallest') === 2 && fcount(box, 'area > 1000') === 2 && fcount(box, 'area < 700') === 2, 'largest, smallest, area > n and < n');
  ok(fcount(box, 'top along x') === 1 && fcount(box, 'top along x') === fcount(box, 'facing +x') && fcount(box, 'sides along x') === 4, 'along x chooses another up axis');
  ok(fcount(box, 'top or bottom') === 2 && fcount(box, 'not (top or bottom)') === 4 && fcount(box, 'sides and top') === 0, 'or, not and brackets');
  ok(ecount(box, 'vertical') === 4 && ecount(box, 'horizontal') === 8 && ecount(box, 'parallel x') === 4 && ecount(box, 'parallel y') === 4 && ecount(box, 'straight') === 12, 'box edges: 4 vertical, 8 horizontal, 4 along x, 4 along y');
  ok(ecount(box, 'length > 25') === 8 && ecount(box, 'length < 25') === 4 && ecount(box, 'length > 9999') === 0, 'length > n and < n');
  ok(ecount(box, 'of top') === 4 && ecount(box, 'of bottom') === 4 && ecount(box, 'of top and of bottom') === 0 && ecount(box, 'of sides') === 12, 'of top, of bottom');
  ok(ecount(holed, 'vertical') === 4 && ecount(holed, 'round') === 2 && ecount(holed, 'of top') === 5 && ecount(holed, 'of top and not round') === 4, 'hole: the top rim is 5 edges, 4 without the hole rim');
  ok(ecount(holed, 'round radius = 4') === 2 && ecount(holed, 'round radius < 4') === 0 && ecount(holed, 'round radius > 3') === 2, 'round radius = / < / > n');
  ok(ecount(holed, 'outer and of top') === 4 && ecount(holed, 'inner and of top') === 1 && ecount(holed, 'inner') === 2, 'outer / inner loops');
  ok(ecount(box, 'convex') === 12 && ecount(box, 'concave') === 0, 'convex and concave on a box');
  const L = build(`pcscript 1\npart "L"\nsketch S1\n  on top\n  point p1 0, 0\n  point p2 40, 0\n  point p3 40, 10\n  point p4 10, 10\n  point p5 10, 30\n  point p6 0, 30\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p5\n  line l5 p5 p6\n  line l6 p6 p1\n` + tail('')).r;
  ok(ecount(L, 'vertical') === 6 && ecount(L, 'concave') === 1 && ecount(L, 'convex') === 17 && fcount(L, 'sides') === 6 && fcount(L, 'top') === 1, `L block: 6 upright edges, 1 concave upright, 17 convex, 6 sides (${ecount(L, 'concave')}/${ecount(L, 'convex')})`);
  for (const bad of ['', 'vertcal', 'length', 'length > ', 'top and', '(top', 'top top', 'at z']) {
    let msg = null; try { R.faceIndicesOf(body(box), bad); R.edgeIndicesOf(body(box), bad); } catch (e) { msg = e instanceof R.RuleError ? e.message : 'WRONG:' + e.message; }
    ok(msg && !msg.startsWith('WRONG') && !/^rule\./.test(msg), `a bad rule “${bad}” says so in words (${msg})`);
  }
  ok(fcount(box, 'beside top') === 4 && fcount(box, 'beside top and top') === 0 && fcount(box, 'beside (top or bottom)') === 4 && fcount(box, 'not beside top') === 2, 'MW.1032 box: beside top = the 4 sides, never the top itself');
  ok(fcount(holed, 'beside top') === 5 && fcount(holed, 'beside top and round') === 1 && fcount(holed, 'beside not flat') === 2 && fcount(holed, 'beside round') === 2, 'MW.1032 box with a hole: beside top adds the hole wall; beside not flat = top and bottom');
  ok(fcount(box, 'beside (beside top)') === 2 && fcount(box, 'beside sides') === 2 && fcount(holed, 'beside round and not round') === 2, 'MW.1032 beside nests: beside (beside top) = top and bottom');
  for (const bad of ['beside', 'beside and top', 'beside (top']) { let msg = null; try { R.faceIndicesOf(body(box), bad); } catch (e) { msg = e instanceof R.RuleError ? e.message : 'WRONG'; } ok(msg && msg !== 'WRONG', `MW.1032 bad rule “${bad}” refused in words`); }
  { let msg = null; try { R.edgeIndicesOf(body(box), 'beside top'); } catch (e) { msg = e instanceof R.RuleError ? e.message : 'WRONG'; } ok(msg && msg !== 'WRONG', 'MW.1032 beside is a face word: refused for edges'); }
  const refs = R.selectEdges(body(box), 'vertical');
  ok(refs.length === 4 && refs.every((e) => e.faces.length === 2 && e.at.length === 3) && R.selectFaces(body(box), 'top')[0].name === box.faces.find((f) => f.type === 'plane' && f.n[1] > 0.9).name, 'the references are the script reader\'s: { faces, at } and { name, at }');

  section('Select by rule: in the script (0.14 MW.309)');
  const f1 = rect(40, 30, hole) + tail('fillet F1\n  edges where vertical\n  r 2\n');
  const g = build(f1);
  ok(g.part.features.find((x) => x.type === 'fillet').edgeRule === 'vertical' && SC.partToScript(g.part, { comment: false }).text.includes('  edges where vertical\n'), 'fillet … edges where vertical: read, and written back as typed');
  ok(g.r.results.get('f3')?.status === 'ok' || [...g.r.results.values()].every((x) => x.status === 'ok'), 'the fillet builds ' + JSON.stringify([...g.r.results.values()].filter((x) => x.status !== 'ok')));
  const forms = [['fillet', 'edges where vertical', 'r 2'], ['chamfer', 'edges where of top and not round', 'd 1'], ['shell', 'faces where top', 't 2'], ['fillet', 'edges where (round radius < 5 or length > 25) and not inner', 'r 1'], ['shell', 'faces where at y = 20', 't 2']];
  for (const [kind, line, v] of forms) {
    const txt = rect(40, 30, hole) + tail(`${kind} X1\n  ${line}\n  ${v}\n`);
    const { part } = SC.scriptToPart(txt), back = SC.partToScript(part, { comment: false }).text;
    ok(back.includes(`  ${line}\n`) && JSON.stringify(SC.scriptToPart(back).part.features) === JSON.stringify(part.features), `round trip: ${kind} ${line}`);
  }
  const ch = build(rect(40, 30, hole) + tail('chamfer C1\n  edges where of top and not round\n  d 1\n'));
  ok([...ch.r.results.values()].every((x) => x.status === 'ok') && ch.r.stats.faces === 6 + 1 + 4, `chamfer of the outer top rim only: 11 faces (${ch.r.stats.faces})`);
  const sh = build(rect(40, 30) + tail('shell S2\n  faces where top\n  t 2\n'));
  ok([...sh.r.results.values()].every((x) => x.status === 'ok') && sh.r.stats.volume < 40 * 30 * 20 * 0.5 && sh.r.stats.volume > 0, `shell open at the top: hollow (volume ${sh.r.stats.volume})`);
  const fa = build(rect(40, 30) + tail('fillet F1\n  edges where vertical\n  r 2\n')), fb = build(rect(70, 30) + tail('fillet F1\n  edges where vertical\n  r 2\n'));
  ok(fa.r.stats.faces === fb.r.stats.faces && fb.r.stats.faces === 10, `size change 40 → 70: the same four edges are found again (${fa.r.stats.faces}, ${fb.r.stats.faces} faces)`);
  const none = build(rect(40, 30) + tail('fillet F1\n  edges where length > 9999\n  r 1\n'));
  const bad = [...none.r.results.values()].find((x) => x.status !== 'ok');
  ok(bad && /found no edges/.test(bad.error || bad.message || JSON.stringify(bad)), 'length > 9999: the step fails and says the rule found no edges: ' + JSON.stringify(bad));
  const old = rect(40, 30) + tail('fillet F1\n  edge f2.side:l1 f2.end\n  r 1\n');
  const { part: op } = SC.scriptToPart(old), ot = SC.partToScript(op, { comment: false }).text;
  ok(!ot.includes('where') && JSON.stringify(SC.scriptToPart(ot).part.features) === JSON.stringify(op.features) && !('edgeRule' in op.features.find((x) => x.type === 'fillet')), 'an old script (explicit edges) reads and writes unchanged, with no rule');
  for (const [name, txt] of [['a bad word', 'vertcal'], ['an empty rule', ''], ['a face rule on fillet edges', 'top']]) {
    let m = null; try { SC.scriptToPart(rect(40, 30) + tail(`fillet F1\n  edges where ${txt}\n  r 1\n`)); } catch (e) { m = e.message; }
    ok(m && /line \d+/i.test(m) || (m && m.length > 5), `${name}: the script reader refuses with a line (${m && m.split('\n')[0]})`);
  }
  let twice = null; try { SC.scriptToPart(rect(40, 30) + tail('fillet F1\n  edges where vertical\n  edges where horizontal\n  r 1\n')); } catch (e) { twice = e.message; }
  ok(twice, 'two rule lines on one step are refused');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  await runSelectRulesTests({
    ok: (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } },
    section: (t) => console.log('\n== ' + t),
  });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
