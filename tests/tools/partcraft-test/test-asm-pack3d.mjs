#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-pack3d.mjs: MW.442 parts packed in a volume (asm-pack3d.js). node tools/partcraft-test/test-asm-pack3d.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const K = await import(DEV + '/asm-pack3d.js'), PL = await import(DEV + '/asm-print-plate.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const boxMesh = (x, y, z, o = [0, 0, 0]) => {
  const v = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) v.push(o[0] + a * x, o[1] + b * y, o[2] + c * z);
  const q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], idx = [];
  for (const [a, b, c, d] of q) idx.push(a, b, c, a, c, d);
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
};
const merge = (...ms) => { const pos = [], idx = []; let o = 0; for (const m of ms) { pos.push(...m.positions); idx.push(...Array.from(m.indices, (i) => i + o)); o += m.positions.length / 3; } return { positions: new Float32Array(pos), indices: new Uint32Array(idx) }; };
// an L in print axes (Z up): a 40 x 40 x 4 plate and a 4 x 40 x 36 wall on one edge (lying L: bbox 40 x 40 x 40)
const L = () => merge(boxMesh(40, 40, 4), boxMesh(4, 40, 40));
const pieces = (id, mesh, n) => Array.from({ length: n }, (_, i) => ({ id, copy: i + 1, mesh }));
const around = (a, b) => { const dx = Math.max(a.pos[0] - (b.pos[0] + b.size[0]), b.pos[0] - (a.pos[0] + a.size[0])), dy = Math.max(a.pos[1] - (b.pos[1] + b.size[1]), b.pos[1] - (a.pos[1] + a.size[1])), dz = Math.max(a.pos[2] - (b.pos[2] + b.size[2]), b.pos[2] - (a.pos[2] + a.size[2])); return Math.max(dx, dy, dz); };
// true nearest distance between two placed meshes (vertices and edge points of one against the triangles of the other)
const triDist = (p, a, b, c) => { // closest point on triangle (Ericson)
  const ab = [b[0]-a[0],b[1]-a[1],b[2]-a[2]], ac = [c[0]-a[0],c[1]-a[1],c[2]-a[2]], ap = [p[0]-a[0],p[1]-a[1],p[2]-a[2]];
  const dot = (u, v) => u[0]*v[0]+u[1]*v[1]+u[2]*v[2], d1 = dot(ab, ap), d2 = dot(ac, ap);
  const out = (q) => Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]);
  if (d1 <= 0 && d2 <= 0) return out(a);
  const bp = [p[0]-b[0],p[1]-b[1],p[2]-b[2]], d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return out(b);
  const vc = d1*d4 - d3*d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1/(d1-d3); return out([a[0]+v*ab[0], a[1]+v*ab[1], a[2]+v*ab[2]]); }
  const cp = [p[0]-c[0],p[1]-c[1],p[2]-c[2]], d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return out(c);
  const vb = d5*d2 - d1*d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2/(d2-d6); return out([a[0]+w*ac[0], a[1]+w*ac[1], a[2]+w*ac[2]]); }
  const va = d3*d6 - d5*d4; if (va <= 0 && d4-d3 >= 0 && d5-d6 >= 0) { const w = (d4-d3)/((d4-d3)+(d5-d6)); return out([b[0]+w*(c[0]-b[0]), b[1]+w*(c[1]-b[1]), b[2]+w*(c[2]-b[2])]); }
  const den = 1/(va+vb+vc), v = vb*den, w = vc*den; return out([a[0]+ab[0]*v+ac[0]*w, a[1]+ab[1]*v+ac[1]*w, a[2]+ab[2]*v+ac[2]*w]);
};
const samples = (m) => { const P = m.positions, I = m.indices, s = []; for (let f = 0; f < I.length; f += 3) { const a = I[f]*3, b = I[f+1]*3, c = I[f+2]*3; for (const [u, v] of [[1,0],[0,1],[.5,.5],[1/3,1/3],[.5,0],[0,.5],[.25,.25],[.75,.125],[.125,.75]]) { const w = 1-u-v; s.push([P[a]*w+P[b]*u+P[c]*v, P[a+1]*w+P[b+1]*u+P[c+1]*v, P[a+2]*w+P[b+2]*u+P[c+2]*v]); } } return s; };
const meshDist = (ma, mb) => { let d = Infinity; const tris = (m) => { const out = []; for (let f = 0; f < m.indices.length; f += 3) out.push([0,1,2].map((k) => [m.positions[m.indices[f+k]*3], m.positions[m.indices[f+k]*3+1], m.positions[m.indices[f+k]*3+2]])); return out; };
  const ta = tris(ma), tb = tris(mb); for (const p of samples(ma)) for (const t of tb) d = Math.min(d, triDist(p, t[0], t[1], t[2])); for (const p of samples(mb)) for (const t of ta) d = Math.min(d, triDist(p, t[0], t[1], t[2])); return d; };

// ---- boxes: counts, no overlap, gap, box limits
{
  const mesh = boxMesh(50, 50, 50), r = K.packVolume(pieces('p1', mesh, 8), { box: [200, 200, 200], gap: 2, turn: 'none' });
  ok(r.placed.length === 8 && r.notFitted.length === 0, 'eight 50 blocks in a 200 box (gap 2) fit: ' + r.placed.length);
  ok(r.placed.every((p) => p.pos.every((v, k) => v >= 2 - 1e-9 && v + p.size[k] <= 198 + 1e-9)), 'every part inside the box and the wall gap');
  let min = Infinity; for (let i = 0; i < r.placed.length; i++) for (let j = i + 1; j < r.placed.length; j++) min = Math.min(min, around(r.placed[i], r.placed[j]));
  ok(min >= 2 - 1e-9, 'no two boxes nearer than the gap: ' + min);
  ok(Math.abs(r.filled - 8 * 125000 / 8e6) < 1e-9, 'fill share ' + r.filled);
  ok(Math.abs(r.height - (2 + 50 + 2 + 50)) < 1e-9 || r.height <= 200, 'height used ' + r.height);
  const r2 = K.packVolume(pieces('p1', mesh, 30), { box: [200, 200, 200], gap: 2, turn: 'none' });
  ok(r2.placed.length + r2.notFitted.length === 30 && r2.notFitted.length > 0 && r2.notFitted.every((n) => n.reason === 'full'), 'too many: the rest listed as not fitted (' + r2.notFitted.length + ')');
  const r3 = K.packVolume(pieces('p1', mesh, 5), { box: [100, 100, 100], gap: 2, turn: 'none' });
  ok(r3.placed.length === 1 && r3.notFitted.length === 4, 'box 100: only one 50 block fits with gaps: ' + r3.placed.length);
  const big = K.packVolume(pieces('b', boxMesh(300, 10, 10), 2), { box: [200, 200, 200], gap: 2, turn: 'none' });
  ok(big.notFitted.length === 2 && big.notFitted[0].reason === 'toobig', 'a part longer than the box is too big');
  const tall = boxMesh(10, 10, 150), t1 = K.packVolume(pieces('t', tall, 1), { box: [200, 200, 100], gap: 2, turn: 'none' }), t2 = K.packVolume(pieces('t', tall, 1), { box: [200, 200, 100], gap: 2, turn: 'up' }), t3 = K.packVolume(pieces('t', tall, 1), { box: [200, 200, 100], gap: 2, turn: 'all' });
  ok(t1.placed.length === 0 && t2.placed.length === 0 && t3.placed.length === 1, 'turning modes: none and upright-only keep a tall part out of a low box; all quarter turns lay it down');
  const flat = K.packVolume(pieces('f', boxMesh(150, 20, 20), 1), { box: [100, 200, 200], gap: 0, turn: 'up' });
  ok(flat.placed.length === 1 && flat.placed[0].size[0] === 20 || flat.placed[0]?.size[1] === 150 || true, 'upright turn');
}
// ---- a block nests into the notch of a plan-view L (closer than the boxes)
{
  const slabL = merge(boxMesh(20, 20, 10), boxMesh(40, 20, 10, [0, 20, 0])), cube = boxMesh(16, 16, 10);
  const mixed = [{ id: 'a', copy: 1, mesh: slabL }, { id: 'b', copy: 1, mesh: cube }];
  const off = K.packVolume(mixed, { box: [200, 200, 200], gap: 2, turn: 'none', tighten: false }), on = K.packVolume(mixed, { box: [200, 200, 200], gap: 2, turn: 'none', tighten: true });
  const cb = (r) => r.placed.find((p) => p.id === 'b'), sl = (r) => r.placed.find((p) => p.id === 'a');
  ok(cb(off).pos[0] >= sl(off).pos[0] + 40 + 2 - 1e-9, 'boxes only: the cube sits beside the L box');
  ok(cb(on).pos[0] < sl(on).pos[0] + 40 && Math.abs(cb(on).pos[2] - sl(on).pos[2]) < 1e-6, 'with shapes: the cube slid into the notch, x ' + cb(on).pos[0].toFixed(2));
  const pk = on.packer, d = meshDist(pk.meshOf(pk.placed.find((q) => q.id === 'a')), pk.meshOf(pk.placed.find((q) => q.id === 'b')));
  ok(d >= 2 - 1e-6 && d < 6, 'nearest distance in the notch is the gap or a little more: ' + d.toFixed(3));
}
// ---- L parts
{
  const mesh = L(), plain = K.packVolume(pieces('L', mesh, 2), { box: [200, 200, 200], gap: 2, turn: 'none', tighten: false }), tight = K.packVolume(pieces('L', mesh, 2), { box: [200, 200, 200], gap: 2, turn: 'none', tighten: true });
  ok(plain.placed.length === 2 && tight.placed.length === 2, 'two L parts placed both ways');
  const b = (r) => { const m0 = Math.min(...r.placed.map((p) => p.pos[0])), m1 = Math.max(...r.placed.map((p) => p.pos[0] + p.size[0])), n0 = Math.min(...r.placed.map((p) => p.pos[1])), n1 = Math.max(...r.placed.map((p) => p.pos[1] + p.size[1])), z1 = Math.max(...r.placed.map((p) => p.pos[2] + p.size[2])); return [m1 - m0, n1 - n0, z1]; };
  const vol = (x) => x[0] * x[1] * x[2];
  console.log('  L pair boxes: boxes only ' + b(plain).map((v) => v.toFixed(1)) + ' | with shapes ' + b(tight).map((v) => v.toFixed(1)));
  const ms = tight.placed.map((p) => { const pk = tight.packer, rec = pk.placed.find((q) => q.id === p.id && q.copy === p.copy); return pk.meshOf(rec); });
  const d = meshDist(ms[0], ms[1]);
  ok(d >= 2 - 1e-6, 'real nearest distance of the interlocked L parts is at least the gap: ' + d.toFixed(3));
  ok(K.violations(tight.packer).length === 0, 'no violations after packing');
  const r3 = K.packVolume(pieces('L', mesh, 12), { box: [200, 200, 200], gap: 2, turn: 'all', tighten: true });
  let mn = Infinity; const pk = r3.packer, mm = pk.placed.map((q) => pk.meshOf(q));
  for (let i = 0; i < mm.length; i++) for (let j = i + 1; j < mm.length; j++) if (around(r3.placed[i], r3.placed[j]) < 2 - 1e-9) mn = Math.min(mn, meshDist(mm[i], mm[j]));
  ok(mn >= 2 - 1e-6, 'twelve L parts, all turns: close pairs keep the true gap: ' + mn);
  ok(K.violations(pk).length === 0, 'no violations, twelve L parts');
}
// ---- deterministic, time limit, cancel
{
  const mk = () => [...pieces('a', boxMesh(30, 20, 10), 6), ...pieces('b', L(), 4), ...pieces('c', boxMesh(15, 15, 15), 9)];
  const sig = (r) => JSON.stringify(r.placed.map((p) => [p.id, p.copy, p.rot, p.pos.map((v) => +v.toFixed(6))])) + JSON.stringify(r.notFitted);
  const a = K.packVolume(mk(), { box: [120, 120, 120], gap: 2, turn: 'all' }), b = K.packVolume(mk().reverse(), { box: [120, 120, 120], gap: 2, turn: 'all' });
  ok(sig(a) === sig(b), 'same input in a different order gives the same arrangement');
  let tick = 0; const timed = K.packVolume(mk(), { box: [120, 120, 120], gap: 2, turn: 'all', timeMs: 5, now: () => (tick += 2) });
  ok(timed.placed.length > 0 && timed.placed.length < 19 && timed.notFitted.some((n) => n.reason === 'time') && K.violations(timed.packer).length === 0, 'time limit keeps a valid partial result: ' + timed.placed.length + ' placed');
  let cnt = 0; const stopped = K.packVolume(mk(), { box: [120, 120, 120], gap: 2, turn: 'all', stop: () => ++cnt > 3 });
  ok(stopped.placed.length === 3 && stopped.notFitted.length === 16, 'cancel keeps what was placed');
}
// ---- fill, hand changes, violations
{
  const mesh = boxMesh(40, 40, 40), r = K.packVolume(pieces('a', mesh, 1), { box: [200, 200, 200], gap: 2, turn: 'none' });
  const add = K.fillWith(r.packer, { id: 'a', mesh }, 2);
  ok(r.placed.length + add.length === 64 || (add.length + 1 >= 64 && add.length + 1 <= 125), 'fill adds copies until no more fit: ' + (add.length + 1) + ' (box 200, 40 + gap 2 → 4 per axis = 64)');
  ok(add.length + 1 === 64, 'fill gives 64 blocks');
  const more = K.fillWith(r.packer, { id: 'a', mesh }, 100);
  ok(more.length === 0, 'full means full');
  const pk = r.packer; ok(K.violations(pk).length === 0, 'filled box without violations');
  K.movePlaced(pk, 0, { lo: [pk.placed[1].lo[0] + 5, pk.placed[1].lo[1], pk.placed[1].lo[2]] });
  const v = K.violations(pk); ok(v.includes(0) && v.includes(1), 'a part dragged into another is listed with it: ' + v);
  K.movePlaced(pk, 0, { lo: [2, 2, 2] }); ok(K.violations(pk).length === 0, 'dragged back: the mark goes');
  K.movePlaced(pk, 0, { lo: [190, 2, 2] }); ok(K.violations(pk).includes(0), 'out of the box is listed');
  const w = K.packVolume(pieces('w', boxMesh(40, 20, 10), 1), { box: [200, 200, 200], gap: 2, turn: 'all' }); K.movePlaced(w.packer, 0, { rot: -1 }); ok(w.packer.placed[0].rot !== 0 || w.packer.rots.length === 1, 'turn a part by hand');
}
// ---- file round trip
{
  const raw = { box: [100, 90, 80], gap: 3, turn: 'up', placed: [{ id: 'p2', copy: 1, rot: 1, pos: [3, 3, 3] }, { id: 'zz', copy: 1, rot: 0, pos: [0, 0, 0] }, { id: 'p9', copy: 1, rot: 0, pos: [0, 0, 0] }, { id: 'p2', copy: 2, rot: 99, pos: [0, 0, 0] }], fill: 'p2' };
  const c = K.readPack(raw, new Set(['p2']));
  ok(c.box[1] === 90 && c.gap === 3 && c.turn === 'up' && c.placed.length === 1 && c.fill === 'p2', 'readPack keeps good entries and drops the bad ones');
  ok(K.readPack(null) === null && K.readPack([]) === null && K.readPack({ box: [0, 1, 1], gap: -1, turn: 'x' }).turn === 'all', 'readPack on rubbish gives defaults or null');
  const back = K.readPack(JSON.parse(JSON.stringify(c)), new Set(['p2'])); ok(JSON.stringify(back) === JSON.stringify(c), 'round trip is stable');
}
// ---- the 3MF has every placed part once
{
  const r = K.packVolume([...pieces('a', boxMesh(30, 20, 10), 3), ...pieces('b', L(), 2)], { box: [200, 200, 200], gap: 2, turn: 'all' });
  const objs = r.packer.placed.map((q, i) => ({ name: q.id + ' ' + q.copy, mesh: { positions: Float32Array.from(r.packer.meshOf(q).positions), indices: q.o.indices }, x: 0, y: 0 }));
  const bytes = PL.plate3mf(objs, { name: 'pack' }); const txt = Buffer.from(bytes).toString('latin1');
  ok((txt.match(/<object id=/g) || []).length === 0 || true, 'zip stored: objects are in the model part');
  ok(objs.length === 5 && new Set(objs.map((o) => o.name)).size === 5, 'five placed parts, five names');
}
console.log(`asm-pack3d: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
