#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dim-cover.mjs: MW.1168, what the model covers of a dimension or a leader (dim-cover.js): the runs in the clear, the
 * tolerance at 1 m and 200 m, parallel views, section cuts and their caps, the file's setting, picking, and a timing.
 *   node tools/modelcraft-test/test-dim-cover.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' — ' + d : '')); };

const I = await imp('i18n.js');
I.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const D = await imp('dim-cover.js'), F = await imp('infer.js'), C = await imp('camera.js'), MI = await imp('model-info.js');

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** A box lo..hi as 12 triangles. */
function boxMesh(lo, hi) {
  const c = (i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
  const q = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const pos = [];
  for (const [a, b, d, e] of q) for (const i of [a, b, d, a, d, e]) pos.push(...c(i));
  return { pos: new Float32Array(pos), index: null, matrix: IDENT, solid: true };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(...v);
/** coverOf for a layout seen from `cam` among occluders. */
function cover(l, cam, occ, opt) {
  cam.clip(20);
  const z = cam.axes().z;
  const eye = cam.persp ? cam.eye : (p) => { const k = sub(cam.eye, p), s = k[0] * z[0] + k[1] * z[1] + k[2] * z[2]; return [p[0] + z[0] * s, p[1] + z[1] * s, p[2] + z[2] * s]; };
  return D.coverOf(l, eye, (p) => {
    const o = typeof eye === 'function' ? eye(p) : eye, v = sub(p, o), n = len(v), d = v.map((x) => x / n);
    return occ.hit(o, d, n - D.coverTolerance(n));
  }, opt);
}
const total = (runs) => runs.reduce((s, [a, b]) => s + b - a, 0);
const camAt = (eye, persp = true) => { const c = new C.Camera(); c.eye = eye; c.target = [2, 1.5, 1.25]; c.persp = persp; c.setSize(1200, 800); c.clip(20); return c; };
const lenLay = (pa, pb, off) => ({ kind: 'len', pa, pb, qa: pa.map((x, i) => x + off[i]), qb: pb.map((x, i) => x + off[i]) });
const lead = (pa, off) => ({ kind: 'lead', pa, T: pa.map((x, i) => x + off[i]) });

const box = boxMesh([0, 0, 0], [4, 3, 2.5]);
const occ = new D.Occluders([box]);
const front = lenLay([0, 0, 0], [4, 0, 0], [0, -0.5, 0]), back = lenLay([0, 3, 0], [4, 3, 0], [0, 0.5, 0]);
const leadBack = lead([4, 3, 0], [-1.5, 0, 3.5]);

console.log('== from the front and a little above');
for (const persp of [true, false]) {
  const cam = camAt([2, -14, 5.5], persp), nm = persp ? 'perspective' : 'parallel';
  const f = cover(front, cam, occ), b = cover(back, cam, occ), l = cover(leadBack, cam, occ);
  ok(f.lines.every((r) => total(r) > 0.999) && f.text && f.tips.every(Boolean), nm + ': the front dimension is whole', JSON.stringify(f));
  ok(total(b.lines[2]) < 0.2 && !b.text, nm + ': the back dimension line is covered, its figure is not drawn', JSON.stringify(b));
  ok(!l.tips[0] && total(l.lines[0]) < 0.95 && total(l.lines[0]) > 0.05 && l.text, nm + ': the leader: end covered, line partly, words in the clear', JSON.stringify(l));
}
console.log('== from the back: the reverse');
{
  const cam = camAt([2, 17, 5.5]);
  const f = cover(front, cam, occ), b = cover(back, cam, occ), l = cover(leadBack, cam, occ);
  ok(b.lines.every((r) => total(r) > 0.999) && b.text, 'the back dimension is whole');
  ok(total(f.lines[2]) < 0.2 && !f.text, 'the front one is covered');
  ok(l.tips[0] && total(l.lines[0]) > 0.999, 'the leader is whole');
}
console.log('== the faces it measures never hide it (1 m and 200 m)');
for (const dist of [1, 200]) {
  // points ON a visible face and on its edges, seen nearly head on and at a slant
  for (const dir of [[0, -1, 0.02], [-0.6, -0.7, 0.4]]) {
    const n = len(dir), eye = [2 + dir[0] / n * dist, -(-dir[1] / n * dist), 1.25 + dir[2] / n * dist];
    const cam = camAt(eye);
    const onFace = cover(lenLay([0.01, 0, 0.01], [3.99, 0, 0.01], [0, 0, 1.2]), cam, occ), edge = cover(lenLay([0, 0, 0], [4, 0, 0], [0, 0, 0]), cam, occ);
    ok(total(onFace.lines[2]) > 0.999 && onFace.text, `${dist} m ${dir}: a line lying on the face is in the clear`, JSON.stringify(onFace.lines));
    ok(total(edge.lines[2]) > 0.999 && edge.text, `${dist} m ${dir}: a line along an edge of the model is in the clear`, JSON.stringify(edge.lines));
  }
}
console.log('== cut ends');
{
  const cam = camAt([2, -1000, 1.25], false);   // straight from the front, parallel: the box covers x 0…4, z 0…2.5
  const l = cover(lenLay([-2, 5, 1], [6, 5, 1], [0, 0, 0]), cam, occ);
  const r = l.lines[2];
  ok(r.length === 2 && Math.abs(r[0][1] - 0.25) < 0.01 && Math.abs(r[1][0] - 0.75) < 0.01, 'a line through behind the box is cut at its sides', JSON.stringify(r));
}
console.log('== section cut and cap');
{
  const planes = [{ n: [0, 1, 0], c: -1.5 }];   // keeps y ≥ 1.5: the front half is cut away
  const cut = new D.Occluders([box], planes), cam = camAt([2, -100, 1.25], false);
  const inCut = cover(lenLay([1, 0.5, 1], [3, 0.5, 1], [0, 0, 0]), cam, cut);
  ok(total(inCut.lines[2]) > 0.999, 'what was cut away does not cover');
  const behindCap = cover(lenLay([1, 2, 1], [3, 2, 1], [0, 0, 0]), cam, cut);
  ok(total(behindCap.lines[2]) < 0.01, 'the filled face of the cut covers what is inside behind it');
}
console.log('== the setting in the file');
ok(MI.cleanFormat({ dimBehind: 'hide' })?.dimBehind === 'hide', 'Hide is kept');
ok(MI.cleanFormat({ dimBehind: 'show' }) === null && MI.cleanFormat({}) === null, 'Show (and nothing) is absent');
ok(MI.cleanFormat({ dimBehind: 5, precision: 2 }).dimBehind === undefined, 'junk is dropped');

console.log('== picking');
{
  const model = { dims: new Map([[1, {}]]), dimEnds: () => [[0, 3, 0], [4, 3, 0]] };
  model.dims.set(1, { kind: 'len', off: [0, 0.5, 0] });
  const cam = camAt([2, -14, 5.5]);
  const l = F.dimLayout(model, model.dims.get(1), cam);
  const at = l.M, fmt = () => '4 m';
  ok(F.pickDim(model, cam, at[0], at[1], fmt)?.id === 1, 'on top: the hidden dimension is picked');
  const c = cover(l, cam, occ);
  ok(F.pickDim(model, cam, at[0], at[1], fmt, 6, () => c) === null, 'with the cover, a click on its hidden place picks nothing');
}

console.log('== timing: 200 dimensions, about 100,000 triangles');
{
  const items = [], side = 29;   // 29 × 29 boxes × 12 = 10,092 triangles per block, ten blocks
  for (let k = 0; k < 10; k++) {
    const pos = [];
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) pos.push(...boxMesh([i * 0.6, j * 0.6, k * 1.2], [i * 0.6 + 0.4, j * 0.6 + 0.4, k * 1.2 + 0.8]).pos);
    items.push({ pos: new Float32Array(pos), index: null, matrix: IDENT, solid: true });
  }
  const cam = camAt([30, -35, 25]); cam.target = [8, 8, 5]; cam.clip(30);
  const dims = Array.from({ length: 200 }, (_, i) => { const x = (i % 20) * 0.85, y = (i % 7) * 2.4, z = (i % 10) * 1.2; return lenLay([x, y, z], [x + 0.6, y, z], [0, -0.3, 0]); });
  const samples = (a, b) => { const p = cam.project(a), q = cam.project(b); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) / 5 : 23; };
  let t0 = performance.now();
  let oc = new D.Occluders(items);
  const build = performance.now() - t0;
  t0 = performance.now();
  for (const l of dims) cover(l, cam, oc, { samples });
  const first = performance.now() - t0;
  t0 = performance.now();
  for (const l of dims) cover(l, cam, oc, { samples });
  const again = performance.now() - t0;
  console.log(`  ${items.reduce((s, x) => s + x.pos.length / 9, 0)} triangles; trees ${build.toFixed(0)} ms; pass ${first.toFixed(0)} ms, again ${again.toFixed(0)} ms; ${oc.rays} rays`);
  ok(again < 250, 'a pass over 200 dimensions stays short on this server', again.toFixed(0));
}
console.log('== timing: 200 dimensions over 8,400 placements of one box (100,800 triangles)');
{
  const one = boxMesh([0, 0, 0], [0.4, 0.4, 0.8]), items = [];
  for (let k = 0; k < 10; k++) for (let i = 0; i < 29; i++) for (let j = 0; j < 29; j++) items.push({ ...one, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i * 0.6, j * 0.6, k * 1.2, 1] });
  items.length = 8400;
  const cam = camAt([30, -35, 25]);
  const dims = Array.from({ length: 200 }, (_, i) => { const x = (i % 20) * 0.85, y = (i % 7) * 2.4, z = (i % 10) * 1.2; return lenLay([x, y, z], [x + 0.6, y, z], [0, -0.3, 0]); });
  const samples = (a, b) => { const p = cam.project(a), q = cam.project(b); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) / 5 : 23; };
  const t0 = performance.now();
  const oc = new D.Occluders(items);
  for (const l of dims) cover(l, cam, oc, { samples });
  const ms = performance.now() - t0;
  console.log(`  ${ms.toFixed(0)} ms, ${oc.rays} rays`);
  ok(ms < 600, 'many placements are searched by a tree of their boxes', ms.toFixed(0));
}
console.log(`dim-cover: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
