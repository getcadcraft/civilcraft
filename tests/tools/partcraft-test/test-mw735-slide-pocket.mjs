#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw735-slide-pocket.mjs — 0.15 MW.735: Slide-in pocket on the Exact Solids engines (krn-build.js, slide-pocket.js): the volume
 * taken out against arithmetic, flat and fitted back, the direction choices, the refusals in words, the notes, the file reader.
 *   node tools/partcraft-test/test-mw735-slide-pocket.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/')).href;
await import('./fixtures.mjs');
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const { createSmlibEngine } = await import(DEV + 'kernel-smlib/index.js');
const { buildExact } = await import(DEV + 'krn-build.js');
const { treeValue } = await import(DEV + 'tree-value.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const { modulePath } = await import(pathToFileURL(path.join(REPO, 'tools/kernel-smlib/engine-node.mjs')).href);
const K = { N, reg, async smlib() { const e = reg.get('smlib') || reg.register(createSmlibEngine({ nurbs: N, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) })); if (!e.loaded) await e.ready(); return e; } };

let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const PI = Math.PI, G = 0.2;
/** The area of a w × h rectangle grown by g with round corners. */
const grown = (w, h, g = G) => w * h + 2 * g * (w + h) + PI * g * g;

const front = { kind: 'base', name: 'front' };
const sketchOn = (part, draw) => { const sk = S.newSketch(); const out = draw(sk); return { f: P.addFeature(part, 'sketch', { plane: front, sketch: sk }), out }; };
/** A box [x0,x1]×[y0,y1]×[z0,z1] as its own body (the first one is the block). */
function box(part, x0, y0, x1, y1, z0, z1, op = 'new') {
  const s = sketchOn(part, (sk) => S.addRect(sk, [x0, y0], [x1, y1]));
  return P.addFeature(part, 'extrude', { sketch: s.f.id, depth: z1 - z0, ...(z0 ? { start: 'offset', startOffset: z0 } : {}), ...(part.features.length > 1 ? { op } : {}) });
}
const block = (part) => box(part, 0, 0, 40, 30, 0, 12);
const pocket = (part, A, tools, extra = {}) => P.addFeature(part, 'slidepocket', { target: A.id, tools: tools.map((x) => x.id), dir: { kind: 'world', axis: 'x' }, ...extra });
const run = (part) => buildExact(part, K, { checkpoints: false });
const vol = (r, id) => r.bodies.find((b) => b.id === id)?.volume;
const res = (r, f) => r.results.get(f.id);
const taken = (r, A, v0 = 14400) => v0 - vol(r, A.id);

console.log('box in a block, flat back');
{
  const part = P.newPart('P'), A = block(part), B = box(part, 25, 10, 35, 20, 4, 8), f = pocket(part, A, [B]);
  let r = await run(part);
  ok(res(r, f).status === 'ok', 'built: ' + res(r, f).message);
  const want = grown(10, 4) * 15.2;
  ok(near(taken(r, A), want, 1e-6), `flat +X: ${taken(r, A)} = ${want}`);
  ok(near(vol(r, B.id), 400, 1e-9), 'the box is kept as it was');
  ok(!res(r, f).warning, 'no note: ' + res(r, f).warning);
  ok(res(r, f).pocket && near(res(r, f).pocket.d[0], 1, 1e-12), 'way out recorded');
  ok(P.dependsOn(f).includes(A.id) && P.dependsOn(f).includes(B.id), 'depends on target and tool');
  ok(treeValue(f) === '1 body, +X, gap 0.2', 'tree value: ' + treeValue(f));
  ok(r.faces.some((x) => x.name.startsWith(f.id + '.pocket:')), 'pocket faces are named after the step');
  f.flip = true; r = await run(part);
  ok(near(taken(r, A), grown(10, 4) * 35.2, 1e-6), `flip: the slot runs out of the far face, ${taken(r, A)}`);
  f.flip = false;
  // a picked face of the block as the direction
  const side = r.faces.find((x) => x.type === 'plane' && x.n && x.n[0] > 0.99 && x.name.startsWith(A.id));
  const faces = (await run(part)).faces.filter((x) => x.name.startsWith(A.id));
  let byFace = null;
  for (const fc of side ? [side] : faces) {
    f.dir = { kind: 'face', face: { name: fc.name } }; r = await run(part);
    if (res(r, f).status === 'ok' && near(res(r, f).pocket.d[0], 1, 1e-9)) { byFace = fc.name; break; }
  }
  ok(byFace && near(taken(r, A), want, 1e-6), 'the side face as the direction: ' + byFace);
  f.dir = { kind: 'face', face: { name: A.id + '.side:nothere' } }; r = await run(part);
  ok(res(r, f).status === 'error' && /straight/.test(res(r, f).message), 'a face that is gone: ' + res(r, f).message);
  f.dir = { kind: 'world', axis: 'x' };
  // the file
  const back = P.readPart(JSON.stringify(part)), g = back.features.at(-1);
  ok(g.type === 'slidepocket' && g.gap === 0.2 && g.back === 'flat' && g.target === A.id && g.tools[0] === B.id, 'read back');
  ok(P.fileVersion(part) === 92, 'file version 92: ' + P.fileVersion(part));
  for (const [k, v] of [['gap', -1], ['gap', 'x'], ['back', 'round'], ['dir', null], ['dir', { kind: 'nope' }], ['dir', { kind: 'face' }], ['tools', 'f1'], ['tools', ['zz']], ['target', 'f99']]) {
    const bad = JSON.parse(JSON.stringify(part)); bad.features.at(-1)[k] = v;
    let threw = false; try { P.readPart(bad); } catch { threw = true; }
    ok(threw, `damaged ${k} = ${JSON.stringify(v)} is refused`);
  }
  // moving the body in an earlier step: the pocket follows
  part.features.pop();
  const mv = P.addFeature(part, 'movebody', { bodies: [B.id], dx: 3 }), f2 = pocket(part, A, [B]);
  r = await run(part);
  ok(near(taken(r, A), grown(10, 4) * 12.2, 1e-6), 'follows Move body: ' + taken(r, A));
  mv.dx = 0; r = await run(part);
  ok(near(taken(r, A), want, 1e-6), 'and back: ' + taken(r, A));
  // the body deleted
  part.features.splice(part.features.indexOf(B), 1); r = await run(part);
  ok(res(r, f2).status !== 'ok' && !!res(r, f2).message && near(vol(r, A.id), 14400, 1e-9), 'lost body said in words: ' + res(r, f2).message);
}

console.log('a magnet lying across the way');
{
  const part = P.newPart('C'), A = block(part);
  const s = sketchOn(part, (sk) => S.addCircle(sk, [28, 15], 4));
  const C = P.addFeature(part, 'extrude', { sketch: s.f.id, depth: 6, start: 'offset', startOffset: 3, op: 'new' });
  const f = pocket(part, A, [C]);
  let r = await run(part);
  ok(res(r, f).status === 'ok', 'flat built: ' + res(r, f).message);
  ok(near(taken(r, A), grown(8, 6) * (40 - 23.8), 0.2), `flat: ${taken(r, A)} = ${grown(8, 6) * 16.2}`);
  f.back = 'fitted'; r = await run(part);
  ok(res(r, f).status === 'ok', 'fitted built: ' + res(r, f).message);
  const want = grown(8, 6) * 12 + PI * 16 * 6 / 2;
  ok(near(taken(r, A), want, 0.2), `fitted: ${taken(r, A)} = ${want}`);
  ok(!res(r, f).warning, 'a cylinder across can slide in: ' + res(r, f).warning);
  ok(r.faces.some((x) => x.type === 'cylinder' && x.name.endsWith('@' + f.id)), 'the round back keeps a round face');
  // seen along its own axis: the slot is as wide as the circle, with a round end
  f.dir = { kind: 'world', axis: 'z' }; f.back = 'flat'; r = await run(part);
  ok(res(r, f).status === 'ok' && near(taken(r, A), PI * 4.2 * 4.2 * (12 - 2.8), 0.1), `along the axis: ${taken(r, A)} = ${PI * 4.2 * 4.2 * 9.2}`);
  ok(!res(r, f).warning, 'circle fitted: ' + res(r, f).warning);
}

console.log('a cone, wide at the back');
{
  const part = P.newPart('K'), A = block(part);
  const s = sketchOn(part, (sk) => { const l = S.addLine(sk, [20, 15], [30, 15]); S.addLine(sk, [30, 15], [20, 19]); S.addLine(sk, [20, 19], [20, 15]); return l; });
  const sk = s.f.sketch, ids = sk.entities.filter((e) => e.type === 'line');
  const C = P.addFeature(part, 'revolve', { sketch: s.f.id, axis: { kind: 'line', sketch: s.f.id, entity: ids[0].id }, angle: 360, op: 'new' });
  const up = P.addFeature(part, 'movebody', { bodies: [C.id], dz: 6 }), f = pocket(part, A, [C], { back: 'fitted' });
  let r = await run(part);
  ok(res(r, C).status === 'ok' && res(r, up).status === 'ok', 'cone made: ' + (res(r, C).message || res(r, up).message));
  ok(res(r, f).status === 'ok' && /Flat/.test(res(r, f).warning || ''), 'fitted says use Flat back: ' + (res(r, f).warning || res(r, f).message));
  f.back = 'flat'; r = await run(part);
  ok(res(r, f).status === 'ok' && !res(r, f).warning, 'flat back: no note: ' + (res(r, f).warning || res(r, f).message));
}

console.log('round bodies of several sizes, both ways');
for (const [rad, len] of [[1.5, 3], [2, 5], [3, 6], [5, 4], [6.5, 2]]) {
  const part = P.newPart('S'), A = block(part);
  const s = sketchOn(part, (sk) => S.addCircle(sk, [28, 15], rad));
  const C = P.addFeature(part, 'extrude', { sketch: s.f.id, depth: len, start: 'offset', startOffset: 4, op: 'new' });
  const f = pocket(part, A, [C]);
  let r = await run(part);
  ok(res(r, f).status === 'ok' && near(taken(r, A), grown(2 * rad, len) * (40 - 28 + rad + G), 0.5) && !res(r, f).warning, `r${rad} across: ${taken(r, A)} = ${grown(2 * rad, len) * (12 + rad + G)} ${res(r, f).message || res(r, f).warning || ''}`);
  f.dir = { kind: 'world', axis: 'z' }; r = await run(part);
  ok(res(r, f).status === 'ok' && near(taken(r, A), PI * (rad + G) ** 2 * (12 - 4 + G), 0.5) && !res(r, f).warning, `r${rad} along: ${taken(r, A)} = ${PI * (rad + G) ** 2 * (8 + G)} ${res(r, f).message || res(r, f).warning || ''}`);
}

console.log('a ball, along every axis');
{
  const part = P.newPart('B'), A = block(part);
  const sk = sketchOn(part, (sk) => { const l = S.addLine(sk, [23, 15], [33, 15]); S.addArc(sk, [28, 15], [33, 15], [23, 15]); return l; });
  const C = P.addFeature(part, 'revolve', { sketch: sk.f.id, axis: { kind: 'line', sketch: sk.f.id, entity: sk.out.id }, angle: 360, op: 'new' });
  P.addFeature(part, 'movebody', { bodies: [C.id], dz: 6 });
  const f = pocket(part, A, [C]);
  for (const [axis, depth] of [['x', 40 - 22.8], ['y', 30 - 9.8], ['z', 12 - 0.8]]) {
    f.dir = { kind: 'world', axis };
    const r = await run(part), v = taken(r, A), want = PI * 5.2 * 5.2 * depth;
    ok(res(r, f).status === 'ok' && v > 0.6 * want && v <= want + 1, `ball ${axis}: ${v} (a full round slot is ${want}) ${res(r, f).message || res(r, f).warning || ''}`);
  }
}

console.log('refusals');
{
  const part = P.newPart('R'), A = block(part), B = box(part, 60, 10, 70, 20, 4, 8), f = pocket(part, A, [B]);
  let r = await run(part);
  ok(res(r, f).status === 'error' && /does not touch/.test(res(r, f).message), 'no touch: ' + res(r, f).message);
  ok(near(vol(r, A.id), 14400, 1e-9), 'the block is unchanged');
  f.tools = [A.id]; r = await run(part);
  ok(/cannot be one of/.test(res(r, f).message), 'target among tools: ' + res(r, f).message);
  f.tools = []; r = await run(part);
  ok(/bodies that go in/.test(res(r, f).message), 'no tools: ' + res(r, f).message);
  f.tools = [B.id]; f.target = null; r = await run(part);
  ok(/target body/.test(res(r, f).message), 'no target: ' + res(r, f).message);
  const p2 = P.newPart('All'), A2 = block(p2), B2 = box(p2, -1, -1, 41, 31, -1, 13), f2 = pocket(p2, A2, [B2]);
  r = await run(p2);
  ok(res(r, f2).status === 'error' && /all of the target/.test(res(r, f2).message), 'cut all: ' + res(r, f2).message);
}

console.log('two bodies, a hexagon nut among them');
{
  const part = P.newPart('H'), A = block(part), B = box(part, 5, 5, 11, 11, 4, 8);
  const s = sketchOn(part, (sk) => { const p = [0, 1, 2, 3, 4, 5].map((i) => [28 + 4 * Math.cos(i * PI / 3), 18 + 4 * Math.sin(i * PI / 3)]); p.forEach((a, i) => S.addLine(sk, a, p[(i + 1) % 6])); });
  const H = P.addFeature(part, 'extrude', { sketch: s.f.id, depth: 3, start: 'offset', startOffset: 5, op: 'new' });
  const f = pocket(part, A, [B, H], { dir: { kind: 'world', axis: 'z' } });
  const r = await run(part);
  const hex = 6 * 0.5 * 16 * Math.sin(PI / 3), hexGrown = hex + 24 * G + PI * G * G;
  const want = grown(6, 6) * (12 - 3.8) + hexGrown * (12 - 4.8);
  ok(res(r, f).status === 'ok' && near(taken(r, A), want, 0.05), `two bodies: ${taken(r, A)} = ${want} ${res(r, f).message || ''}`);
  ok(treeValue(f) === '2 bodies, +Z, gap 0.2', treeValue(f));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
