#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cam-blend.mjs — PartCraft's Blend finishing (cam-blend.js): pass counts and widest spacing for parallel and fanned
 * lines, the in-between line met exactly, the reverse ticks and the twist finding, closed pairs, the refusals, tip heights
 * on a fillet of radius 15 against the closed form, untrusted records, files without a Blend unchanged.
 *   node tools/partcraft-test/test-cam-blend.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const C = await import(DEV + 'cam.js');
const CP = await import(DEV + 'cam-paths.js');
const B = await import(DEV + 'cam-blend.js');
const T = await import(DEV + 'cam-tools.js');

let pass = 0, failed = 0;
const ok = (c, m) => { if (c) pass++; else { failed++; console.log('FAIL ' + m); } };
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Distance in the plan from a point to a polyline. */
const toLine = (p, l) => {
  let best = Infinity;
  for (let k = 1; k < l.length; k++) {
    const a = l[k - 1], b = l[k], ux = b[0] - a[0], uy = b[1] - a[1], L = ux * ux + uy * uy;
    const u = L > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / L)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - ux * u, p[1] - a[1] - uy * u));
  }
  return best;
};
const widest = (passes) => { let w = 0; for (let i = 1; i < passes.length; i++) for (const p of passes[i]) w = Math.max(w, toLine(p, passes[i - 1])); return w; };
const line = (x0, y0, x1, y1, more = {}) => ({ pts: [[x0, y0, 0], [x1, y1, 0]], closed: false, rev: false, ...more });

// ---- parallel and fanned lines
{
  const r = B.blendPasses([line(0, 0, 50, 0), line(0, 10, 50, 10)], { stepover: 3 });
  ok(!r.error && r.passes.length === 5 && Math.abs(r.spacing - 2.5) < 1e-12, `10 mm apart at 3 mm: 5 passes 2.5 apart (${r.passes.length}, ${r.spacing})`);
  ok(r.passes[0].every((p) => p[1] === 0) && r.passes[4].every((p) => Math.abs(p[1] - 10) < 1e-12), 'the first and last passes are the two lines');
  const back = B.blendPasses([line(0, 0, 50, 0), line(50, 10, 0, 10)], { stepover: 3 });
  ok(!back.twisted.length && back.passes.every((q, i) => q.every((p, k) => d2(p, r.passes[i][k]) < 1e-9)), 'a line picked the other way round is turned to match');
  const fan = B.blendPasses([line(0, 0, 100, 10), line(0, 40, 100, 30)], { stepover: 3 });
  ok(!fan.error && widest(fan.passes) <= 3 + 1e-9 && fan.passes.length === Math.ceil(40 / 3) + 1, `channel 40 → 20: ${fan.passes.length} passes, widest gap ${widest(fan.passes).toFixed(3)} ≤ 3`);
}
// ---- a line in between steers
{
  const bulge = { pts: Array.from({ length: 21 }, (_, k) => [k * 2.5, 10 + 6 * Math.sin((Math.PI * k) / 20), 0]), closed: false };
  const r = B.blendPasses([line(0, 0, 50, 0), bulge, line(0, 20, 50, 20)], { stepover: 2 });
  const hit = r.passes.findIndex((q) => bulge.pts.every((p) => toLine(p, q) < 1e-9));
  ok(!r.error && hit > 0 && hit < r.passes.length - 1, `the line in between is itself pass ${hit} of ${r.passes.length}`);
  ok(widest(r.passes) <= 2 + 1e-9, 'and no gap is wider than the stepover');
  const moved = B.blendPasses([bulge, line(0, 0, 50, 0), line(0, 20, 50, 20)], { stepover: 2 });
  ok(JSON.stringify(moved.passes) !== JSON.stringify(r.passes), 'another order gives other passes');
}
// ---- reverse ticks and the twist
{
  const a = line(0, 0, 50, 0), b = line(0, 10, 50, 10), c = line(0, 20, 50, 20);
  ok(B.blendPasses([a, { ...b, rev: true }], { stepover: 3 }).twisted.join() === '1', 'a ticked second line is named');
  ok(B.blendPasses([{ ...a, rev: true }, b], { stepover: 3 }).twisted.join() === '0', 'a ticked first line is named');
  ok(B.blendPasses([a, { ...b, rev: true }, c], { stepover: 3 }).twisted.join() === '1', 'a ticked middle line is named once');
  ok(!B.blendPasses([{ ...a, rev: true }, { ...b, rev: true }], { stepover: 3 }).twisted.length, 'both ticked: no twist');
}
// ---- across
{
  const r = B.blendPasses([line(0, 0, 50, 0), line(0, 10, 50, 10)], { stepover: 3, along: false });
  ok(!r.error && r.passes.length === 18 && r.passes.every((q) => q.length === 2 && q[0][1] === 0 && q[1][1] === 10), `across: ${r.passes.length} passes from the first line to the last`);
  ok(widest(r.passes) <= 3 + 1e-9, 'across: no gap wider than the stepover');
}
// ---- closed lines
{
  const ring = (R, start = 0, dir = 1) => ({ pts: Array.from({ length: 181 }, (_, k) => { const a = start + (dir * k * Math.PI) / 90; return [R * Math.cos(a), R * Math.sin(a), 0]; }), closed: true });
  const r = B.blendPasses([ring(5), ring(12, 2, -1)], { stepover: 2 });
  ok(!r.error && r.closed && !r.twisted.length && r.passes.length === 5, `two loops: ${r.passes.length} closed passes`);
  ok(r.passes.every((q, i) => q.every((p) => Math.abs(Math.hypot(...p) - (5 + 1.75 * i)) < 0.02)), 'each a ring of its own radius (started and turned to match)');
  ok(r.passes.every((q) => d2(q[0], q[q.length - 1]) < 1e-9), 'each closes on itself');
  ok(B.blendPasses([ring(5), { ...ring(12), rev: true }], { stepover: 2 }).twisted.join() === '1', 'a ticked loop runs the other way and is named');
  ok(B.blendPasses([ring(5), line(0, 20, 50, 20)], { stepover: 2 }).error === 'mixed', 'one open and one closed is refused');
  ok(/closed|blend\.mixed/i.test(B.blendProblem('mixed')), 'with a sentence');
}
// ---- refusals
ok(B.blendPasses([line(0, 0, 50, 0)], { stepover: 2 }).error === 'few', 'one line is not enough');
ok(B.blendPasses([line(0, 0, 50, 0), line(0, 0, 50, 0)], { stepover: 2 }).error === 'stacked', 'one line above the other has no width in the plan');
ok(B.blendPasses([line(0, 0, 50, 0), line(0, 4000, 50, 4000)], { stepover: 0.05 }).error === 'cap', 'the cap is met and said');
ok(B.blendPasses([line(0, 0, 0, 0), line(0, 4, 50, 4)], { stepover: 1 }).error === 'point', 'a line with no length in the plan is refused');
// ---- picked edges into lines
{
  const e = (i, a, b) => ({ i, pts: [a, b] });
  const lines = B.gatherLines([e(0, [0, 0, 0], [10, 0, 0]), e(1, [0, 5, 0], [20, 5, 0]), e(2, [20, 0, 0], [10, 0, 0])]);
  ok(lines.length === 2 && lines[0].edges.join() === '0,2' && Math.abs(lines[0].length - 20) < 1e-12 && !lines[0].error, 'two edges end to end are one line');
  ok(B.gatherLines([e(0, [0, 0, 0], [10, 0, 0]), e(1, [10, 0, 0], [20, 0, 0]), e(2, [10, 0, 0], [10, 9, 0])])[0].error === 'branch', 'three edges at a point: a branch');
  const ordered = B.gatherLines([e(0, [0, 0, 0], [10, 0, 0]), e(1, [0, 5, 0], [10, 5, 0])], [{ i: 1, rev: true }]);
  ok(ordered[0].edges[0] === 1 && ordered[0].rev && !ordered[1].rev, 'the kept order and tick are applied');
  ok(B.nearMiss(B.gatherLines([e(0, [0, 0, 0], [10, 0, 0]), e(1, [11, 0, 0], [20, 0, 0])]), 2).join() === '0,1', 'ends that nearly touch are noticed');
}

// ---- on a part: a block with a fillet of radius 15 along one top edge
const R = 15, W = 40, H = 20, L = 60;
function filletRegen() {
  const prof = [[0, H]];
  for (let k = 0; k <= 90; k++) { const a = Math.PI / 2 - (k * Math.PI) / 180; prof.push([W - R + R * Math.cos(a), H - R + R * Math.sin(a)]); }
  prof.push([W, 0]);
  const pos = [], idx = [];
  for (const y of [0, L]) for (const [x, z] of prof) pos.push(x, y, z);
  const n = prof.length;
  for (let k = 0; k + 1 < n; k++) idx.push(k, k + 1, k + 1 + n, k, k + 1 + n, k + n);
  const edge = (faces, a, b) => ({ faces, key: faces.join('|'), type: 'line', a, b, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], len: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) });
  const edges = [edge(['f1.fil', 'f1.top'], [W - R, 0, H], [W - R, L, H]), edge(['f1.fil', 'f1.side'], [W, 0, H - R], [W, L, H - R])];
  return { mesh: { positions: new Float32Array(pos), indices: new Uint32Array(idx), triFace: new Int32Array(idx.length / 3) }, stats: { bbox: { min: [0, 0, 0], max: [W, L, H] } }, faces: [], edges };
}
const regen = filletRegen();
const setup = () => { const s = C.newSetup(); s.axis = '+z'; s.origin = 'model-origin'; s.stock = { ...s.stock, side: 2, top: 1, bottom: 0 }; return s; };
const ball = T.newTool('ball', { id: 'b6', number: 1, d: 6, flutes: 2 });
const picks = regen.edges.map((e) => ({ faces: e.faces.slice(), at: e.at.slice() }));
const study = (params = {}, geo = {}) => { const st = C.newStudy(); st.setup = setup(); st.tools = [ball]; st.ops = [C.newOp('blend', { id: 'bl', tool: 'b6', params: { stepover: 0.1, ...params }, geo: { faces: [], edges: picks, ...geo } })]; return st; };
const run = (st) => CP.generateProgram(C.readStudy(JSON.parse(JSON.stringify(st))), regen).paths[0];
const tipAt = (x) => (x <= W - R ? H : H - R - 3 + Math.sqrt((R + 3) ** 2 - (x - (W - R)) ** 2));
const cutting = (p) => CP.segments([p]).filter((s) => s.k === 'feed' && d2(s.a, s.b) > 1e-9);
{
  const p = run(study());
  ok(!p.error && p.info.pieces === p.info.lines, 'the blend builds, one piece a pass' + (p.error ? ': ' + p.error : ` (${p.info.lines} / ${p.info.pieces})`));
  ok(p.info.lines === 26 && Math.abs(p.info.stepover - 0.6) < 1e-9, `15 mm at 0.6 mm: 26 passes (${p.info.lines})`);
  const s = cutting(p);
  let worst = 0, n = 0;
  for (const g of s) for (const q of [g.a, g.b]) if (Math.abs(g.a[0] - g.b[0]) < 1e-6) { worst = Math.max(worst, Math.abs(q[2] - tipAt(q[0]))); n++; }
  ok(n > 40 && worst < 0.01, `${n} tip heights on the fillet against the formula: worst ${worst.toFixed(4)} mm`);
  const long = s.filter((g) => Math.abs(g.a[1] - g.b[1]) > 30).map((g) => g.a[0]);
  ok(Math.abs(Math.min(...long) - 25) < 1e-3 && Math.abs(Math.max(...long) - 40) < 1e-3, `passes run the length, from x ${Math.min(...long).toFixed(3)} to ${Math.max(...long).toFixed(3)}`);
  ok(!p.warnings.some((w) => /short|other way/i.test(w)), 'no pass cut short, no twist');
  const one = cutting(run(study({ zigzag: false }))).filter((g) => Math.abs(g.a[1] - g.b[1]) > 30);
  ok(one.length === 26 && one.every((g) => Math.sign(g.b[1] - g.a[1]) === Math.sign(one[0].b[1] - one[0].a[1])), 'zigzag off: every pass the same way');
  const ac = run(study({ along: false, zigzag: false }));
  const acs = cutting(ac).filter((g) => Math.abs(g.b[0] - g.a[0]) > 1e-4);
  ok(!ac.error && ac.info.lines === 101 && acs.length > 101 && acs.every((g) => Math.abs(g.a[1] - g.b[1]) < 1e-9 || g.b[2] - g.a[2] > -1e9), `across: ${ac.info.lines} passes from the upper edge to the lower`);
  let wa = 0;
  for (const g of acs) if (Math.abs(g.a[1] - g.b[1]) < 1e-9) for (const q of [g.a, g.b]) wa = Math.max(wa, Math.abs(q[2] - tipAt(q[0])));
  ok(wa < 0.011, `across: tip heights within tolerance (${wa.toFixed(4)})`);
  const twist = run(study({}, { lines: [picks[0], { ...picks[1], rev: true }] }));
  ok(twist.warnings.some((w) => /line 2|blend\.twist_ticked/i.test(w)), 'the twist warning names line 2');
  ok(/pick|blend\.few/i.test(run(study({}, { edges: [picks[0]] })).error || ''), 'one edge: a sentence');
}
// ---- the record
{
  const st = study({}, { lines: [picks[1], { ...picks[0], rev: true }] });
  const back = C.readStudy(JSON.parse(JSON.stringify(st)));
  ok(JSON.stringify(back.ops[0].geo.lines) === JSON.stringify(st.ops[0].geo.lines) && back.ops[0].params.along === true, 'order and ticks survive reading');
  const bad = (mut) => { const j = JSON.parse(JSON.stringify(st)); mut(j.ops[0]); try { C.readStudy(j); return false; } catch { return true; } };
  ok(bad((o) => { o.geo.lines = 'x'; }), 'a lines value that is no list is refused');
  ok(bad((o) => { o.geo.lines = [{ faces: ['a'], at: [0, 0, 0] }]; }), 'a bad edge ref is refused');
  ok(bad((o) => { o.geo.lines = Array(201).fill(picks[0]); }), 'too many are refused');
  ok(bad((o) => { o.params.stepover = 9; }), 'stepover out of range refused');
  ok(bad((o) => { o.params.tolerance = 'x'; }), 'tolerance not a number refused');
  const plain = C.newStudy(); plain.setup = setup(); plain.tools = [ball]; plain.ops = [C.newOp('parallel', { id: 'p', tool: 'b6' })];
  const raw = JSON.parse(JSON.stringify(plain)); raw.ops[0].geo.lines = [picks[0]];
  ok(!('lines' in C.readStudy(raw).ops[0].geo), 'other operations keep no lines');
  ok(!('lines' in C.readStudy(JSON.parse(JSON.stringify(study()))).ops[0].geo), 'a blend left in pick order writes no list');
}

console.log(`test-cam-blend: ${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
