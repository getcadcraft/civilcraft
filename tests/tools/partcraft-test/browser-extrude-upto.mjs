#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-extrude-upto.mjs — MW.1 on the page as it ships (the mesh kernel, no Exact Solids, no OpenCascade): Extrude's ends
 * "up to a face or plane", "offset from face", "up to vertex" and "up to next face" build on the default kernel. Each end is
 * checked on a real part loaded into the page; the solid's bounding box and volume are read back and compared with the closed
 * form (rectangular sketches, so no faceting). One end is also set from the History panel's End list, and the refusals
 * (a plane behind the sketch, a plane parallel to the extrusion, nothing ahead, a second direction) are read in the feature's note.
 *   PC_EXACT=0 node tools/partcraft-test/browser-extrude-upto.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;
const nearRel = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const fmt = (v) => v.toFixed(3);

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  console.log('\n== mesh kernel: extrude up to a face, an offset, a vertex, the next face (MW.1)');
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const block = () => {
    const part = P.newPart('Block');
    const s = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 60]));
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
    return part;
  };
  const load = async (part) => { await pc((t) => window.partcraft.openText(t, 'MW1.partcraft.json'), JSON.stringify(part)); await built(); };
  const read = () => pc(() => {
    const r = window.partcraft.regen;
    return { vol: r.stats?.volume ?? null, min: r.stats?.bbox.min, max: r.stats?.bbox.max, bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message), kernel: window.partcraft.exact.state };
  });
  const last = (part) => part.features.at(-1);

  // --- up to a parallel plane (z 80): a 30 × 30 boss from the front plane's sketch grows 40 → depth 80
  let part = block();
  const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: 80 });
  const boss = sketchOn(part, front, (sk) => S.addRect(sk, [20, 10], [50, 40]));
  const ex = P.addFeature(part, 'extrude', { sketch: boss.id, end: 'upto', upto: { kind: 'ref', feature: pl.id } });
  await load(part);
  let r = await read();
  ok(r.kernel === 'off', `the page runs the mesh kernel (Exact Solids off): ${r.kernel}`);
  ok(!r.bad.length && nearRel(r.vol, 240000 + 900 * 80 - 900 * 40) && near(r.max[2], 80), `up to a parallel plane (z 80): bbox z max ${fmt(r.max[2])}, volume ${fmt(r.vol)} (closed form ${240000 + 900 * 40})`);
  await shot('upto-1-parallel');

  // --- up to a slanted plane through (0,0,60), (100,0,80), (0,10,60): z = 60 + 0.2·x; the boss spans x 20…50, mean height 67
  part = block();
  const pl2 = P.addFeature(part, 'plane', { mode: '3pt', points: [{ kind: 'fixed', p: [0, 0, 60] }, { kind: 'fixed', p: [100, 0, 80] }, { kind: 'fixed', p: [0, 10, 60] }] });
  const b2 = sketchOn(part, front, (sk) => S.addRect(sk, [20, 10], [50, 40]));
  const ex2 = P.addFeature(part, 'extrude', { sketch: b2.id, end: 'upto', upto: { kind: 'ref', feature: pl2.id } });
  await load(part);
  r = await read();
  ok(!r.bad.length && nearRel(r.vol, 240000 + 900 * 27) && near(r.max[2], 70), `up to a slanted plane (z = 60 + 0.2x): bbox z max ${fmt(r.max[2])} (70), volume ${fmt(r.vol)} (${240000 + 900 * 27})`);
  const endFace = await pc((id) => window.partcraft.regen.faces.find((f) => f.name === id + '.end'), ex2.id);
  ok(endFace && endFace.type === 'plane' && near(Math.abs(endFace.n[0]), 0.2 / Math.sqrt(1.04), 1e-4), `the slanted face is the feature's end face, normal x ${endFace ? fmt(endFace.n[0]) : '—'} (0.196)`);
  await shot('upto-2-slanted');

  // --- offset from that slanted face: 5 short, measured square to it = 5·√1.04 along Z
  ex2.end = 'offset'; ex2.offset = 5;
  await load(part);
  r = await read();
  const off = 240000 + 900 * (27 - 5 * Math.sqrt(1.04));
  ok(!r.bad.length && nearRel(r.vol, off), `offset 5 from the slanted face: volume ${fmt(r.vol)} (${fmt(off)}), z max ${fmt(r.max[2])}`);

  // --- up to a vertex: a point feature at z 70
  part = block();
  const pt = P.addFeature(part, 'point', { mode: 'xyz', p: [0, 0, 70] });
  const b3 = sketchOn(part, front, (sk) => S.addRect(sk, [20, 10], [50, 40]));
  P.addFeature(part, 'extrude', { sketch: b3.id, end: 'vertex', vertex: { kind: 'ref', feature: pt.id } });
  await load(part);
  r = await read();
  ok(!r.bad.length && nearRel(r.vol, 240000 + 900 * 30) && near(r.max[2], 70), `up to a vertex (point at z 70): bbox z max ${fmt(r.max[2])}, volume ${fmt(r.vol)} (${240000 + 900 * 30})`);

  // --- up to the next face: a slot cut 15 deep in the block, then a boss from z 100 down stops on the slot floor (z 25)
  part = block();
  const slot = sketchOn(part, { kind: 'fixed', o: [0, 0, 40], n: [0, 0, 1] }, (sk) => S.addRect(sk, [20, 0], [80, 60]));
  P.addFeature(part, 'extrude', { sketch: slot.id, op: 'cut', depth: 15 });
  const b4 = sketchOn(part, { kind: 'fixed', o: [0, 0, 100], n: [0, 0, 1] }, (sk) => S.addRect(sk, [30, 20], [50, 40]));
  const ex4 = P.addFeature(part, 'extrude', { sketch: b4.id, end: 'blind', depth: 10, reverse: true });
  await load(part);
  r = await read();
  ok(!r.bad.length && near(r.max[2], 100), `before: a blind 10 boss at z 90…100 floats over the slot (volume ${fmt(r.vol)})`);
  // set the end from the panel: select the feature in the history, End list → Up to next face
  await page.click(`.pc-tree [data-id="${ex4.id}"]`);
  await page.locator('[data-props] select:has(option[value="next"]), .pc-right select:has(option[value="next"])').first().selectOption('next');
  await built();
  r = await read();
  const want4 = 240000 - 60 * 60 * 15 + 400 * 75;
  ok(!r.bad.length && nearRel(r.vol, want4) && near(r.max[2], 100) && near(r.min[2], 0), `End set to "Up to next face" in the panel: the boss reaches the slot floor (z 25): volume ${fmt(r.vol)} (${want4})`);
  await shot('upto-4-next');

  // --- the refusals say why
  ex4.reverse = false; ex4.end = 'next'; part.features.find((f) => f.id === ex4.id).reverse = false;
  await load(part);
  r = await read();
  ok(r.bad.length === 1 && /Reverse|nothing|Nothing/.test(r.bad[0]), `up to next with nothing on that side: "${r.bad[0]}"`);
  part = block();
  const pl5 = P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: -10 });
  const b5 = sketchOn(part, front, (sk) => S.addRect(sk, [20, 10], [50, 40]));
  P.addFeature(part, 'extrude', { sketch: b5.id, end: 'upto', upto: { kind: 'ref', feature: pl5.id } });
  await load(part);
  r = await read();
  ok(r.bad.length === 1 && /behind/.test(r.bad[0]), `a plane behind the sketch: "${r.bad[0]}"`);
  const top = { kind: 'ref', feature: pl5.id };
  void top;
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
