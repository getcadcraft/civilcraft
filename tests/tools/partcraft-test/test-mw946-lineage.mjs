#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw946-lineage.mjs — MW.946: faces and edges keep their identity when a cut or a join splits them (lineage.js), so a later
 * step follows earlier edits. Over 30 edit scenarios on both kernels, plus old files, the file version and the list to re-pick.
 *   node tools/partcraft-test/test-mw946-lineage.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

await import('./fixtures.mjs');   // loads the English language file once
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0, scenarios = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } if (c && process.argv.includes('--verbose')) console.log('  ok: ' + m); };
const section = (s) => console.log('== ' + s);

const [P, S, K, B, L, TR] = await Promise.all(['part.js', 'sketch.js', 'kernel.js', 'brep.js', 'lineage.js', 'topo-refs.js'].map((f) => import(DEV + f)));
const M = await (await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'))).default(); M.setup();

const rect = (a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return s; };
const circle = (c, r) => { const s = S.newSketch(); S.addCircle(s, c, r); return s; };
const FRONT = { kind: 'base', name: 'front' };
const top = (id) => ({ kind: 'face', feature: id, face: 'end' });

/** A box (w × d × h) with a slot cut across its top from x0 to x1; `more(part, box)` adds further steps. */
function slotted({ w = 100, d = 60, h = 10, x0 = 40, x1 = 60, deep = 4, more = null } = {}) {
  const part = P.newPart('t');
  const sk = P.addFeature(part, 'sketch', { plane: FRONT, sketch: rect([0, 0], [w, d]) });
  const box = P.addFeature(part, 'extrude', { sketch: sk.id, depth: h });
  const s2 = P.addFeature(part, 'sketch', { plane: top(box.id), sketch: rect([x0, -5], [x1, d + 5]) });
  const cut = P.addFeature(part, 'extrude', { sketch: s2.id, depth: deep, op: 'cut' });
  const o = { part, sk, box, s2, cut, T: box.id + '.end' };
  more?.(part, o);
  return o;
}
const build = (part) => { const r = K.regenerate(part, M); L.applyStamps(part, r.results); return r; };
/** The same steps with their sketches changed: a sketch is redrawn in the order it was, so its curve ids stay. */
function edit(o, { w = 100, d = 60, h = 10, x0 = 40, x1 = 60, deep = 4 }) {
  o.sk.sketch = rect([0, 0], [w, d]); o.box.depth = h; o.s2.sketch = rect([x0, -5], [x1, d + 5]); o.cut.depth = deep;
}

section('names of the pieces');
const base = slotted();
let r = build(base.part);
const tops = r.faces.filter((f) => f.name === base.T).sort((a, b) => a.at[0] - b.at[0]);
ok(tops.length === 2 && tops.every((f) => f.line?.startsWith(base.T + '/' + base.cut.id + '.side:')) && tops[0].line !== tops[1].line, `the top is two pieces, each named by the slot wall it borders (${tops.map((f) => f.line)})`);
ok(r.faces.filter((f) => f.name !== base.T).every((f) => !f.line), 'faces that are whole have no line');
ok(r.edges.filter((e) => e.faces.includes(base.T)).every((e) => e.lines && e.lines[e.faces.indexOf(base.T)]), 'every edge of a piece carries the line');
ok(!build(slotted({ x0: 40, x1: 60, deep: 4, d: 60, more: (p, o) => { o.s2.sketch = rect([40, 20], [60, 40]); } }).part).faces.some((f) => f.line), 'a pocket that does not split the top names nothing');

/** The wanted edge of a piece: the face of the box it meets (by the side nearest a point) or the slot wall. */
const pieceEdge = (regen, T, side, pos) => {
  const piece = regen.faces.filter((f) => f.name === T).sort((a, b) => a.at[0] - b.at[0])[side === 'left' ? 0 : 1];
  const list = regen.edges.filter((e) => e.faces.includes(T) && e.lines?.[e.faces.indexOf(T)] === piece.line);
  const key = { outer: (e) => (side === 'left' ? e.at[0] : -e.at[0]), inner: (e) => (side === 'left' ? -e.at[0] : e.at[0]), front: (e) => e.at[1], back: (e) => -e.at[1] }[pos];
  return list.reduce((a, b) => (key(b) < key(a) ? b : a));
};
const EDITS = {
  'wider box, slot past the center': { w: 140, x0: 90, x1: 110 },
  'narrower box': { w: 80, x0: 30, x1: 45 },
  'slot moved left': { x0: 12, x1: 24 },
  'slot moved right past the center': { x0: 70, x1: 92 },
  'slot wider': { x0: 10, x1: 90 },
  'taller and deeper box, deeper slot': { d: 90, h: 25, deep: 12 },
};
section('a fillet on an edge of one piece follows the edits');
for (const [side, pos] of [['left', 'outer'], ['left', 'inner'], ['left', 'front'], ['right', 'outer'], ['right', 'back']]) {
  for (const [name, change] of Object.entries(EDITS)) {
    const o = slotted();
    let regen = build(o.part);
    const fil = P.addFeature(o.part, 'chamfer', { edges: [B.edgeRef(pieceEdge(regen, o.T, side, pos))], d: 1, run: false });
    build(o.part);
    edit(o, change);
    fil.suppressed = true; regen = build(o.part); const want = pieceEdge(regen, o.T, side, pos);
    const got = regen.edges[B.findEdge(regen.edges, fil.edges[0])];
    fil.suppressed = false; const after = build(o.part);
    scenarios++;
    ok(got === want && after.results.get(fil.id).status === 'ok', `${side} piece, ${pos} edge, ${name}: ${got ? got.at.map((v) => +v.toFixed(1)) : 'lost'} wanted ${want.at.map((v) => +v.toFixed(1))}; ${after.results.get(fil.id).message || ''}`);
  }
}

section('old files and the nearest point');
{
  const o = slotted();
  let regen = build(o.part);
  const ref = B.edgeRef(pieceEdge(regen, o.T, 'left', 'front')); delete ref.lines;
  const fil = P.addFeature(o.part, 'chamfer', { edges: [structuredClone(ref)], d: 1, run: false });
  regen = K.regenerate(o.part, M);
  ok(regen.results.get(fil.id).status === 'ok' && regen.results.get(fil.id).stamps?.length === 1, 'a new pick (no line yet) resolves at its point and learns its piece');
  ok(L.applyStamps(o.part, regen.results) === 1 && fil.edges[0].lines, 'the line is written into the reference');
  const old = P.addFeature(o.part, 'chamfer', { edges: [{ faces: [...ref.faces], at: [ref.at[0] + 0.7, ref.at[1], ref.at[2]] }], d: 0.5, run: false });
  regen = K.regenerate(o.part, M);
  ok(!regen.results.get(old.id).stamps, 'a reference that is not exactly on its record is left as it is (old files resolve as before)');
  const json = JSON.stringify(o.part), back = P.readPart(json);
  ok(P.fileVersion(o.part) === P.VERSION && back.features.find((f) => f.id === fil.id).edges[0].lines?.join() === fil.edges[0].lines.join(), `a file with a line says version ${P.VERSION} and keeps it`);
  delete fil.edges[0].lines;
  ok(P.fileVersion(o.part) < P.VERSION, 'a file without lines keeps its old version');
}

section('delete the slot: listed to re-pick, the top face offered');
{
  const o = slotted();
  let regen = build(o.part);
  const fil = P.addFeature(o.part, 'chamfer', { edges: [B.edgeRef(pieceEdge(regen, o.T, 'left', 'outer'))], d: 1, run: false });
  build(o.part);
  o.cut.suppressed = true; o.s2.suppressed = true;
  regen = build(o.part);
  const lost = L.lostRefs(o.part, regen);
  scenarios++;
  ok(regen.results.get(fil.id).status === 'error' && lost.length === 1 && lost[0].feature === fil.id, 'the chamfer fails and is listed');
  ok(lost[0]?.candidates.length && lost[0].candidates[0].faces.includes(o.T), `the first candidate is an edge of the top face (${lost[0]?.candidates[0]?.faces})`);
  const i = o.part.features.findIndex((f) => f.id === fil.id);
  Object.assign(o.part.features[i], L.rePicked(o.part.features[i], lost[0], lost[0].candidates[0]));
  regen = build(o.part);
  ok(regen.results.get(fil.id).status === 'ok' && !L.lostRefs(o.part, regen).length, 'choosing it mends the step and empties the list');
}

section('splits of splits, a removed cut, two pieces that border one wall');
{
  const second = (p, o) => { const s = P.addFeature(p, 'sketch', { plane: top(o.box.id), sketch: rect([-5, 25], [45, 35]) }); o.s3 = s; o.cut2 = P.addFeature(p, 'extrude', { sketch: s.id, depth: 3, op: 'cut' }); };
  const o = slotted();
  let regen = build(o.part);
  const ref = B.faceRef(regen.faces.find((f) => f.name === o.T && f.at[0] < 40));
  second(o.part, o);
  regen = build(o.part);
  const pieces = regen.faces.filter((f) => f.name === o.T);
  scenarios++;
  ok(pieces.length === 3 && new Set(pieces.map((f) => f.line)).size === 3, `three pieces, three lines (${pieces.map((f) => f.line)})`);
  const hit = regen.faces[B.findFace(regen.faces, ref)];
  ok(hit && hit.at[0] < 40, 'a reference made before the second cut means a piece of the piece it was on');
  const right = B.faceRef(pieces.find((f) => f.at[0] > 60));
  scenarios++;
  ok(regen.faces[B.findFace(regen.faces, right)].at[0] > 60, 'the other side keeps its line');
  const sub = B.faceRef(pieces.filter((f) => f.at[0] < 40).sort((a, b) => b.at[1] - a.at[1])[0]);
  o.cut2.suppressed = true; o.s3.suppressed = true;
  regen = build(o.part);
  scenarios++;
  ok(regen.faces[B.findFace(regen.faces, sub)]?.at[0] < 40, 'with the second cut gone the reference is on the piece it came from');
}
{
  // a U-shaped cut: the pieces it leaves can border the same wall, told apart by their place on the parent face
  const faces = [{ name: 'f2.end', at: [70, 0, 0], n: [0, 0, 1] }, { name: 'f2.end', at: [10, 0, 0], n: [0, 0, 1] }, { name: 'f4.side:l1', at: [40, 0, 0] }];
  const adj = [new Set([2]), new Set([2]), new Set([0, 1])], order = new Map([['f2', 1], ['f4', 3]]);
  L.setLines(faces, adj, order);
  const back = [faces[1], faces[0], faces[2]].map((f) => ({ ...f, line: undefined }));
  L.setLines(back, [new Set([2]), new Set([2]), new Set([0, 1])], order);
  scenarios++;
  ok(faces[1].line === 'f2.end/f4.side:l1/#1' && faces[0].line === 'f2.end/f4.side:l1/#2' && back[0].line === faces[1].line, 'numbered by place, whatever order the pieces come in');
}

section('a joined boss: the chamfer on the seam follows its diameter; add-on references');
{
  const part = P.newPart('boss');
  const sk = P.addFeature(part, 'sketch', { plane: FRONT, sketch: rect([0, 0], [100, 60]) });
  const box = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 10 });
  const s2 = P.addFeature(part, 'sketch', { plane: top(box.id), sketch: circle([50, 30], 12) });
  const boss = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 15, op: 'add' });
  let regen = build(part);
  const seam = regen.edges.find((e) => e.faces.includes(box.id + '.end') && e.faces.some((n) => n.startsWith(boss.id + '.side')));
  const ch = P.addFeature(part, 'chamfer', { edges: [B.edgeRef(seam)], d: 1 });
  build(part);
  for (const rad of [6, 20]) {
    s2.sketch = circle([50, 30], rad);
    regen = build(part);
    scenarios++;
    ok(regen.results.get(ch.id).status === 'ok' && regen.faces.some((f) => f.name.startsWith(ch.id + '.')), `boss radius ${rad}: the chamfer is on the seam`);
  }
}
{
  const o = slotted();
  const regen = build(o.part);
  const tbl = TR.tables(regen), right = tbl.faces.find((f) => f.name === o.T && f.at[0] > 60);
  const ref = TR.cleanRef('face', TR.refOf('face', right));
  edit(o, { w: 200, x0: 150, x1: 170 });
  const now = TR.tables(build(o.part));
  scenarios++;
  ok(ref.line && TR.find('face', now, ref).at[0] > 170, 'an add-on\'s face reference stays on its piece though the other is now nearer');
}

section('the Exact Solids kernel names the same pieces');
{
  const N = await import(DEV + 'nurbs/index.js');
  const KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
  const { buildExact } = await import(DEV + 'krn-build.js');
  const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const XK = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };
  const xb = async (part) => { const x = await buildExact(part, XK, { checkpoints: false }); L.applyStamps(part, x.results); return x; };
  const o = slotted();
  let regen = await xb(o.part);
  const pieces = regen.faces.filter((f) => f.name === o.T).sort((a, b) => a.at[0] - b.at[0]);
  scenarios++;
  ok(pieces.length === 2 && pieces.every((f) => f.line) && pieces[0].line !== pieces[1].line, `two lines (${pieces.map((f) => f.line)})`);
  const fil = P.addFeature(o.part, 'fillet', { edges: [B.edgeRef(pieceEdge(regen, o.T, 'left', 'outer'))], r: 2, run: false });
  regen = await xb(o.part);
  ok(regen.results.get(fil.id).status === 'ok', 'fillet on the left piece: ' + (regen.results.get(fil.id).message || ''));
  edit(o, { w: 140, x0: 90, x1: 110 });
  regen = await xb(o.part);
  scenarios++;
  const blend = regen.faces.find((f) => f.name.startsWith(fil.id + '.'));
  ok(regen.results.get(fil.id).status === 'ok' && blend && blend.at[0] < 5, `wider box, slot past center: the fillet is still on the left edge (${blend?.at})`);
  o.cut.suppressed = true; o.s2.suppressed = true;
  regen = await xb(o.part);
  const lost = L.lostRefs(o.part, regen);
  scenarios++;
  ok(regen.results.get(fil.id).status === 'error' && lost.length === 1 && lost[0].candidates[0]?.faces.includes(o.T), 'slot gone: listed to re-pick, the top face offered');
}

ok(scenarios >= 30, `over 30 edit scenarios (${scenarios})`);
console.log(`\n${pass} passed, ${fail} failed (${scenarios} scenarios)`);
process.exit(fail ? 1 : 0);
