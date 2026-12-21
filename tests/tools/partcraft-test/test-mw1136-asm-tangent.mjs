#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-mw1136-asm-tangent.mjs — MW.1136 lane 2: tangent edges on an assembly drawing (mesh kernel). A rounded block and a plain block placed. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
const AS = await import(DEV + 'asm-sheet.js'), T = await import(DEV + 'drawing-tangent.js'), I18N = await import(DEV + 'i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;
const block = () => { const part = P.newPart('B'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 }); return part; };
const rounded = () => { const part = block(), r0 = K.regenerate(part, M); const edges = r0.edges.filter((e) => e.type === 'line' && near(e.a[1], 20) && near(e.b[1], 20) && Math.abs(e.a[0] - e.b[0]) > 50).map((e) => ({ faces: e.faces, at: e.at })); P.addFeature(part, 'fillet', { edges, r: 5 }); return part; };
const mesh = (p) => K.regenerate(p, M).mesh;
const ident = (dx = 0, sx = 1) => [sx, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, dx, 0, 0, 1];
const builds = new Map([['r', { mesh: mesh(rounded()) }], ['p', { mesh: mesh(block()) }]]);
const make = (list) => ({ asm: { instances: list.map(([id, part]) => ({ id, part })), parts: {} }, world: new Map(list.map(([id, , m]) => [id, m])) });
const run = (list, tangent, drawing) => { const a = make(list); const sc = AS.asmScene(a.asm, builds, a.world, null, null, tangent); return { sc, data: AS.asmViewData(sc, drawing, M) }; };
const total = (segs) => (segs || []).reduce((s, g) => s + Math.hypot(g[2] - g[0], g[3] - g[1]), 0);
const D1 = { section: null, detail: null, notes: [], tangent: 'thin' };
const list = [['a', 'r', ident(0)], ['b', 'p', ident(150)]];

let { data } = run(list, false, { section: null, detail: null, notes: [] });
ok(!data.tangents && !data.views.front.tangent, 'not asked for: no tangent lines, none worked out');
({ data } = run(list, T.asksTangent(D1), D1));
ok(data.tangents === true, 'asked for: the assembly has tangent edges');
const front = data.views.front, top = data.views.top;
ok(T.asksTangent(D1) && !T.asksTangent({ layout: { front: { tangent: 'off' } } }) && T.asksTangent({ layout: { front: { tangent: 'thin' } } }), 'asksTangent');
const onlyPlain = run([['b', 'p', ident(150)]], true, D1).data;
ok(!onlyPlain.tangents && !onlyPlain.views.top.tangent, 'a plain block has none');
// the rounded block alone: top view sees both tangent lines (100 long each), they lie at x 0..100 of the rounded block's side
const one = run([['a', 'r', ident(0)]], true, D1).data.views.top;
ok(one.tangent && near(total(one.tangent), 200, 0.5), 'rounded block alone, top view: two lines of 100: ' + total(one.tangent));
ok(top.tangent && near(total(top.tangent), 200, 0.5), 'with the plain block beside it: the same two lines, none for the plain one: ' + total(top.tangent));
// a mirrored copy gives the same lines mirrored
const mir = run([['a', 'r', ident(0, -1)]], true, D1).data.views.top;
ok(mir.tangent && near(total(mir.tangent), 200, 0.5), 'mirrored copy: same length');
const xs = (v) => v.tangent.flatMap((g) => [g[0], g[2]]);
ok(near(Math.min(...xs(one)), -Math.max(...xs(mir)), 0.5) && near(Math.max(...xs(one)), -Math.min(...xs(mir)), 0.5), 'mirrored copy: mirrored across x');
// hidden ones left out: the plain block in front hides the rounded block's tangent edges in the front view
const behind = run([['a', 'r', ident(0)], ['p2', 'p', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 100, 1]]], true, D1).data;
const f0 = run([['a', 'r', ident(0)]], true, D1).data.views.front;
ok(total(behind.views.front.tangent || []) <= total(f0.tangent || []) + 1e-6, 'front: a lines behind another part do not add');
// sheet: the pen
const sheet = D.composeSheet(data, { name: 'Asm', drawing: D1, date: new Date('2026-12-07T00:00:00Z') });
ok(sheet.strokes.some((s) => s.tangent && s.segs.length), 'the sheet has the phantom pen');
const sheet0 = D.composeSheet(run(list, false, { section: null, detail: null, notes: [] }).data, { name: 'Asm', drawing: { section: null, detail: null, notes: [] }, date: new Date('2026-12-07T00:00:00Z') });
ok(!sheet0.strokes.some((s) => s.tangent), 'off: no phantom pen');
const { bytes: pdf } = await D.toPdf(sheet);
ok(pdf.length > 500, 'PDF written with the pen');

// lane 2 step 4: a part drawing with Tangent edges thin and a broken-out window over a rounded edge
const DM = await import(DEV + 'drawing-model.js');
{
  const mm = mesh(rounded());
  const penLen = (d) => { const data = D.meshViews(mm, { M, section: null, drawing: d }); const sh = D.composeSheet(data, { name: 'T', drawing: d, date: new Date('2026-12-07T00:00:00Z') }); return { sh, len: total(sh.strokes.find((q) => q.tangent).segs), data }; };
  const plain = penLen({ section: null, detail: null, notes: [], tangent: 'thin' }).len;
  const d = { section: null, detail: null, notes: [], tangent: 'thin' }; const k = DM.addBreakout(d, { of: 'top', at: [50, 5], r: 10, depth: 3 });
  const w = penLen(d);
  ok(w.data.breakouts[k] && !w.data.missing.length, 'the window is made');
  ok(near(plain - w.len, 20, 0.6), 'the tangent line stops where the cut removes the round (20 mm chord gone): ' + (plain - w.len).toFixed(2));
  ok((w.data.breakouts[k].tangent || []).length === 0, 'nothing shows inside where the floor covers the lower line');
  const off = penLen({ section: null, detail: null, notes: [], tangent: 'thin', breakouts: [] }).len;
  ok(near(off, plain), 'no window: as before');
}
// timing
const big = Array.from({ length: 30 }, (_, i) => [`i${i}`, i % 2 ? 'r' : 'p', ident(i * 120)]);
let t0 = performance.now(); run(big, false, { section: null, detail: null, notes: [] }); const tOff = performance.now() - t0;
t0 = performance.now(); run(big, true, D1); const tOn = performance.now() - t0;
console.log(`timing 30 parts: off ${tOff.toFixed(0)} ms, tangent ${tOn.toFixed(0)} ms`);
console.log(fail ? `FAIL ${fail}/${pass + fail}` : `ok ${pass} checks`);
process.exit(fail ? 1 : 0);
