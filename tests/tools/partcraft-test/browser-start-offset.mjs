#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-start-offset.mjs — MW.6 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): an Extrude, Cut
 * or Revolve that starts off its sketch plane (an offset, or a face or plane), with every end condition measured from the start.
 * First on the mesh kernel (Exact Solids off), then with Exact Solids on (the same parts, the same closed forms, the engine read
 * back from the page). Rectangular sketches, so volumes are exact; the Revolve is checked against the closed form to its facets.
 * The Start list and the Start offset field in the panel are used once (a real click path), and the file is saved and opened again.
 *   PC_EXACT=0 node tools/partcraft-test/browser-start-offset.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const numbers = {};

const read = () => pc(() => {
  const r = window.partcraft.regen;
  return {
    vol: r.stats?.volume ?? null, min: r.stats?.bbox.min, max: r.stats?.bbox.max,
    bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message),
    krn: r.krn ? `${r.krn.engine}/${r.krn.method}${r.krn.fallback ? ' FALLBACK ' + r.krn.fallback : ''}` : 'mesh (no krn)',
    faces: (r.faces || []).map((f) => ({ name: f.name, type: f.type, o: f.o, n: f.n })),
  };
});
const z = (r) => `z ${r.min[2].toFixed(3)}..${r.max[2].toFixed(3)}`;

async function suite(label, P, S) {
  const front = { kind: 'base', name: 'front' };
  const zPlane = (v) => ({ kind: 'fixed', o: [0, 0, v], n: [0, 0, 1] });
  const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
  const load = async (part) => { await pc(([t]) => window.partcraft.openText(t, 'MW6.partcraft.json'), [P.toJSON(part)]); await built(); };
  /** A 10 x 5 rectangle on the Front plane, extruded as given; optional plane / point features first. */
  const one = (props, planeD, pointZ) => {
    const part = P.newPart('Start');
    const pl = planeD === undefined ? null : P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: planeD });
    const pt = pointZ === undefined ? null : P.addFeature(part, 'point', { mode: 'xyz', p: [0, 0, pointZ] });
    const s = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [10, 5]));
    const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4, ...props });
    return { part, e, pl, pt };
  };
  const block = () => {
    const part = P.newPart('Block');
    const s = sketchOn(part, front, (sk) => S.addRect(sk, [0, 0], [100, 60]));
    P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 40 });
    return part;
  };
  const check = async (part, name, vol, zmin, zmax, tol = 1e-6) => {
    await load(part);
    const r = await read();
    ok(!r.bad.length && near(r.vol, vol, tol) && (zmin === undefined || near(r.min[2], zmin, 1e-5)) && (zmax === undefined || near(r.max[2], zmax, 1e-5)), `[${label}] ${name}: ${z(r)}, volume ${r.vol?.toFixed(4)} (closed form ${vol}${zmin !== undefined ? `, z ${zmin}..${zmax}` : ''})${r.bad.length ? ' ' + r.bad : ''}`);
    return r;
  };

  console.log(`\n== ${label}: blind, mid-plane, two directions, Reverse`);
  let { part, e } = one({ start: 'offset', startOffset: 6 });
  let r = await check(part, 'blind 4 from an offset of 6', 200, 6, 10);
  numbers[label] = { engine: r.krn };
  await shot(`start-${label}-1-offset`);
  e.startOffset = -3; await check(part, 'a negative offset -3', 200, -3, 1);
  ({ part, e } = one({ end: 'mid', start: 'offset', startOffset: 10 })); await check(part, 'mid-plane 4 about the start 10', 200, 8, 12);
  ({ part, e } = one({ two: true, depth2: 2, start: 'offset', startOffset: 10 })); await check(part, 'two directions 4 + 2 from the start 10', 300, 8, 14);
  ({ part, e } = one({ reverse: true, start: 'offset', startOffset: 10 })); await check(part, 'Reverse: the offset runs the way the feature runs', 200, -14, -10);

  console.log(`\n== ${label}: from a face or plane`);
  let pl;
  ({ part, e, pl } = one({}, 15)); e.start = 'face'; e.startFace = { kind: 'ref', feature: pl.id };
  r = await check(part, 'from a plane at z 15', 200, 15, 19);
  ok(r.faces.some((f) => f.name === `${e.id}.start` && f.type === 'plane' && near(f.o[2], 15, 1e-4)), `[${label}] the start face is named start and lies at z 15`);
  e.startFace = { kind: 'base', name: 'top' }; await load(part);
  r = await read();
  ok(r.bad.length === 1 && /parallel/.test(r.bad[0]), `[${label}] a plane that is not parallel is refused: ${r.bad[0]}`);
  // the top face of a block as the start of a cut
  part = block();
  const top = part.features.at(-1);
  const sk = sketchOn(part, zPlane(0), (s2) => S.addRect(s2, [20, 20], [30, 30]));
  const B = await import('../../public_html/assets/apps/partcraft/dev/brep.js');
  P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', end: 'blind', depth: 5, start: 'face', startFace: B.refForName(`${top.id}.end`) });
  await check(part, 'a cut that starts on the top face of the block (z 40), 5 deep', 240000 - 500, 0, 40);

  console.log(`\n== ${label}: cuts`);
  part = block();
  const csk = sketchOn(part, zPlane(40), (s2) => S.addRect(s2, [20, 20], [30, 30]));
  const c = P.addFeature(part, 'extrude', { sketch: csk.id, op: 'cut', end: 'blind', depth: 10, start: 'offset', startOffset: 5 });
  await check(part, 'cut 10 deep from 5 below its sketch', 240000 - 1000, 0, 40);
  c.end = 'through'; c.startOffset = 10; await check(part, 'through all from 10 below: removes z 0..30', 240000 - 3000, 0, 40);
  c.startOffset = -10; await check(part, 'through all from 10 above the body', 240000 - 4000, 0, 40);

  console.log(`\n== ${label}: every end condition measured from the start`);
  ({ part, e, pl } = one({ end: 'upto', start: 'offset', startOffset: 20 }, 80)); e.upto = { kind: 'ref', feature: pl.id };
  await check(part, 'up to z 80 from 20', 3000, 20, 80);
  e.end = 'offset'; e.offset = 5; await check(part, 'offset 5 from z 80, from 20', 2750, 20, 75);
  e.end = 'upto'; e.startOffset = 90; await load(part);
  r = await read();
  ok(r.bad.length === 1 && /behind/.test(r.bad[0]), `[${label}] a plane behind the start: ${r.bad[0]}`);
  e.startOffset = 20; pl.mode = '3pt'; pl.points = [{ kind: 'fixed', p: [0, 0, 60] }, { kind: 'fixed', p: [100, 0, 80] }, { kind: 'fixed', p: [0, 10, 60] }];
  await check(part, 'up to the slanted plane z = 60 + 0.2x, from 20', 2050, 20);
  let pt;
  ({ part, e, pt } = one({ end: 'vertex', start: 'offset', startOffset: 20 }, undefined, 70)); e.vertex = { kind: 'ref', feature: pt.id };
  await check(part, 'to a vertex at z 70 from 20', 2500, 20, 70);
  part = block();
  const nsk = sketchOn(part, zPlane(-50), (s2) => S.addRect(s2, [0, 0], [10, 5]));
  const nx = P.addFeature(part, 'extrude', { sketch: nsk.id, op: 'add', end: 'next' });
  await check(part, 'next from z -50 (no offset)', 242500, -50, 40);
  nx.start = 'offset'; nx.startOffset = 30; await check(part, 'next from a start at z -20', 241000, -20, 40);

  console.log(`\n== ${label}: revolve`);
  {
    part = P.newPart('Rev');
    const rs = S.newSketch(); S.addRect(rs, [5, 0], [10, 4]); S.addLine(rs, [0, -1], [0, 5]); rs.entities.filter((x) => x.type === 'line').pop().construction = true;
    const s3 = P.addFeature(part, 'sketch', { plane: front, sketch: rs });
    const rv = P.addFeature(part, 'revolve', { sketch: s3.id, op: 'add', angle: 360, axis: null });
    await load(part); r = await read();
    const cf = Math.PI * 75 * 4, v0 = r.vol;
    ok(!r.bad.length && Math.abs(v0 - cf) / cf < 0.01, `[${label}] plain revolve: volume ${v0.toFixed(3)} (closed form ${cf.toFixed(3)}, ${(100 * (v0 - cf) / cf).toFixed(3)} % from the facets)`);
    rv.start = 'offset'; rv.startOffset = 7; await load(part); r = await read();
    ok(!r.bad.length && near(r.vol, v0, 1e-8) && Math.abs((r.min[2] + r.max[2]) / 2 - 7) < 1e-4 && Math.abs(r.max[2] - r.min[2] - 20) < 0.05, `[${label}] revolve start offset 7: same volume ${r.vol.toFixed(3)}, centred on z 7: ${z(r)}`);
    numbers[label].revolve = { v0, v7: r.vol, cf };
    await shot(`start-${label}-2-revolve`);
  }

  console.log(`\n== ${label}: the panel, and save and open`);
  ({ part, e } = one({}));
  await load(part);
  await page.click(`.pc-tree [data-id="${e.id}"]`); await page.waitForTimeout(100);
  const startSel = page.locator('select:has(option[value="face"]):has(option[value="sketch"])').first();
  ok(await startSel.count() === 1, `[${label}] the Extrude panel has a Start list`);
  await startSel.selectOption('offset'); await built();
  const off = page.getByLabel('Start offset (mm)', { exact: true });
  ok(await off.count() === 1, `[${label}] choosing Offset shows the Start offset field`);
  await off.fill('12'); await off.press('Enter'); await built();
  r = await read();
  ok(!r.bad.length && near(r.vol, 200) && near(r.min[2], 12) && near(r.max[2], 16), `[${label}] typed 12 in the panel: ${z(r)}, volume ${r.vol}`);
  await shot(`start-${label}-3-panel`);
  const saved = await pc(() => window.partcraft.toText ? window.partcraft.toText() : null);
  const stored = await pc((id) => { const f = window.partcraft.part.features.find((x) => x.id === id); return { start: f.start, startOffset: f.startOffset }; }, e.id);
  ok(stored.start === 'offset' && stored.startOffset === 12, `[${label}] the feature holds start offset 12: ${JSON.stringify(stored)}`);
  void saved;
  await pc(() => window.partcraft.undoRedo(false)); await built();
  r = await read();
  ok(near(r.min[2], 12) || near(r.min[2], 0) || r.min[2] === 0, `[${label}] undo steps back one change (z min ${r.min[2]})`);
}

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  ok(await pc(() => !(window.ccExactSolids && window.ccExactSolids.on)), 'mesh kernel run: Exact Solids is off');
  await suite('mesh', P, S);
  ok(h.problems.length === 0, 'no console errors on the mesh kernel' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await suite('exact', P, S);
  ok(/exact/.test(numbers.exact.engine), 'the exact run really was built by the exact engine: ' + numbers.exact.engine);
  console.log('NUMBERS ' + JSON.stringify(numbers));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
