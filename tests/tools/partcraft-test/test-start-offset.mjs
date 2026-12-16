#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-start-offset.mjs — MW.6: where an Extrude, Cut or Revolve starts (start-offset.js), in Node with manifold-3d (the mesh kernel):
 * volumes and bounding boxes against closed forms for an offset start, a face start, and every end condition (blind, mid-plane, two
 * directions, through all, up to, offset from a face, vertex, next), cuts, Reverse, a Revolve, the refusals, and save / open
 * (file version 3, old parts unchanged, damaged settings refused). The exact kernel is checked in the page (browser-start-offset.mjs).
 *   node tools/partcraft-test/test-start-offset.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const B = await import(DEV + 'brep.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const zPlane = (z) => ({ kind: 'fixed', o: [0, 0, z], n: [0, 0, 1] });
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const msg = (r, id) => r.results.get(id).message || '';
const rm = (part) => K.regenerate(part, M);
const bb = (r) => !r.stats ? 'no result' : `z ${r.stats.bbox.min[2].toFixed(3)}..${r.stats.bbox.max[2].toFixed(3)}`;
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const rectOn = (part, plane, a = [0, 0], b = [10, 5]) => sketchOn(part, plane, (sk) => S.addRect(sk, a, b));
/** A part with one rectangle (10 x 5 = 50) extruded as given from the Front plane. */
function one(props, planeD, pointZ) {
  const part = P.newPart('Start');
  const pt = pointZ === undefined ? null : P.addFeature(part, 'point', { mode: 'xyz', p: [0, 0, pointZ] });
  const pl = planeD === undefined ? null : P.addFeature(part, 'plane', { mode: 'offset', planes: [front], d: planeD });   // before the extrude that refers to it
  const s = rectOn(part, front);
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4, ...props });
  return { part, e, pl, pt };
}
/** The 100 x 60 x 40 block (240000), sitting on z 0..40. */
function block() {
  const part = P.newPart('Block');
  const s = rectOn(part, front, [0, 0], [100, 60]);
  P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 40 });
  return part;
}

section('blind, mid-plane, two directions, Reverse');
{
  let { part, e } = one({ start: 'offset', startOffset: 6 });
  let r = rm(part);
  ok(good(r) && near(r.stats.volume, 200) && near(r.stats.bbox.min[2], 6) && near(r.stats.bbox.max[2], 10), `blind 4 from an offset of 6: ${bb(r)}, volume ${r.stats.volume} (closed form z 6..10, 200)`);
  e.startOffset = -3; r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], -3) && near(r.stats.bbox.max[2], 1) && near(r.stats.volume, 200), `a negative offset -3: ${bb(r)}`);
  e.startOffset = 0; r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], 0) && near(r.stats.bbox.max[2], 4), 'an offset of 0 is the sketch plane');
  ({ part, e } = one({ end: 'mid', start: 'offset', startOffset: 10 })); r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], 8) && near(r.stats.bbox.max[2], 12) && near(r.stats.volume, 200), `mid-plane 4 about the start (10): ${bb(r)}`);
  ({ part, e } = one({ two: true, depth2: 2, start: 'offset', startOffset: 10 })); r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], 8) && near(r.stats.bbox.max[2], 14) && near(r.stats.volume, 300), `two directions 4 + 2 from the start (10): ${bb(r)}, volume ${r.stats.volume} (closed form z 8..14, 300)`);
  ({ part, e } = one({ reverse: true, start: 'offset', startOffset: 10 })); r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], -14) && near(r.stats.bbox.max[2], -10), `Reverse: the offset runs the way the feature runs (-Z): ${bb(r)}`);
}

section('a start from a face or plane');
{
  let { part, e, pl } = one({}, 15);
  e.start = 'face'; e.startFace = { kind: 'ref', feature: pl.id };
  let r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], 15) && near(r.stats.bbox.max[2], 19) && near(r.stats.volume, 200), `from a plane at z 15: ${bb(r)}`);
  ok(r.faces.some((f) => f.name === `${e.id}.start` && f.type === 'plane' && near(f.o[2], 15, 1e-4)), 'the start face is named start and sits at z 15');
  pl.d = -5; r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], -5) && near(r.stats.bbox.max[2], -1), 'the plane moves, the feature follows: z -5..-1');
  e.startFace = { kind: 'base', name: 'top' }; r = rm(part);
  ok(!good(r) && /parallel/i.test(msg(r, e.id)), `a plane that is not parallel is refused: "${msg(r, e.id)}"`);
  delete e.startFace; r = rm(part);
  ok(!good(r) && /pick/i.test(msg(r, e.id)), `no face picked says so: "${msg(r, e.id)}"`);
  // a face of an earlier feature (the top of the block)
  part = block();
  const top = part.features[1];
  const sk2 = rectOn(part, zPlane(0), [20, 20], [30, 30]);
  const cut = P.addFeature(part, 'extrude', { sketch: sk2.id, op: 'cut', end: 'blind', depth: 5, start: 'face', startFace: B.refForName(`${top.id}.end`) });
  r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000 - 500), `a cut that starts on the block's top face (z 40) and goes 5 deep (a cut runs down): volume ${r.stats.volume}`);
}

section('cuts');
{
  let part = block();
  const sk = rectOn(part, zPlane(40), [20, 20], [30, 30]);
  const c = P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', end: 'blind', depth: 10, start: 'offset', startOffset: 5 });
  let r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000 - 1000), `cut 10 deep from 5 below its sketch plane: ${r.stats.volume} (closed form 239000)`);
  // a cut that starts inside the body leaves the top skin: a closed pocket
  ok(near(r.stats.bbox.max[2], 40), 'the top skin is untouched (a closed void inside)');
  c.end = 'through'; c.startOffset = 10; r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000 - 100 * 30), `through all from 10 below the sketch: removes z 0..30 = 3000 (${r.stats.volume})`);
  c.startOffset = -10; r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000 - 100 * 40), `through all starting above the body (offset -10): the whole column, ${r.stats.volume}`);
  c.end = 'blind'; c.depth = 10; c.startOffset = 5; c.reverse = true; r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000), `Reverse sends the cut up and away: nothing removed (${r.stats.volume})`);
}

section('every end condition, measured from the start');
{
  // up to a plane at z 80 from a start of 20: 60 deep
  let { part, e, pl } = one({ end: 'upto', start: 'offset', startOffset: 20 }, 80);
  e.upto = { kind: 'ref', feature: pl.id };
  let r = rm(part);
  ok(good(r) && near(r.stats.bbox.min[2], 20) && near(r.stats.bbox.max[2], 80) && near(r.stats.volume, 3000), `up to z 80 from 20: ${bb(r)}, volume ${r.stats.volume} (closed form 3000)`);
  e.end = 'offset'; e.offset = 5; r = rm(part);
  ok(good(r) && near(r.stats.bbox.max[2], 75) && near(r.stats.volume, 2750), `offset 5 from that plane, from a start of 20: ${bb(r)}, ${r.stats.volume} (2750)`);
  // a plane behind the start: refused
  e.end = 'upto'; e.startOffset = 90; r = rm(part);
  ok(!good(r) && /behind/i.test(msg(r, e.id)), `a plane behind the start is refused: "${msg(r, e.id)}"`);
  // slanted plane: z = 60 + 0.2 x, from a start of 20; profile x 0..10: the prism is clipped by the slant
  e.startOffset = 20; pl.mode = '3pt'; pl.points = [{ kind: 'fixed', p: [0, 0, 60] }, { kind: 'fixed', p: [100, 0, 80] }, { kind: 'fixed', p: [0, 10, 60] }];
  r = rm(part);
  // volume = 5 * integral over x 0..10 of (60 + 0.2x - 20) = 5 * (400 + 10) = 2050
  ok(good(r) && near(r.stats.volume, 2050, 1e-6) && near(r.stats.bbox.min[2], 20), `up to a slanted plane from 20: volume ${r.stats.volume} (closed form 2050)`);
  // vertex
  let pt;
  ({ part, e, pt } = one({ end: 'vertex', start: 'offset', startOffset: 20 }, undefined, 70));
  e.vertex = { kind: 'ref', feature: pt.id }; r = rm(part);
  ok(good(r) && near(r.stats.bbox.max[2], 70) && near(r.stats.volume, 2500), `to a vertex at z 70 from 20: ${bb(r)}, volume ${r.stats.volume} (2500)`);
  e.startOffset = 80; r = rm(part);
  ok(!good(r) && /behind/i.test(msg(r, e.id)), `a vertex behind the start is refused: "${msg(r, e.id)}"`);
  // next: a sketch at z -50, the body (a block z 0..40) ahead; from a start 30 on, the next face is the block's bottom (z 0)
  part = block();
  const sk = rectOn(part, zPlane(-50), [0, 0], [10, 5]);
  const nx = P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'next' });
  r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000 + 2500), `next from the sketch plane (z -50) runs 50 to the block: ${r.stats.volume} (242500)`);
  nx.start = 'offset'; nx.startOffset = 30; r = rm(part);
  ok(good(r) && near(r.stats.volume, 240000 + 1000) && near(r.stats.bbox.min[2], -20), `next from a start of 30 (z -20) runs 20: ${r.stats.volume} (241000), ${bb(r)}`);
  nx.startOffset = 60; r = rm(part);
  ok(!good(r) || near(r.stats.volume, 240000), `next from a start inside the block (z 10) finds the next face past it or says so: ${good(r) ? r.stats.volume : msg(r, nx.id)}`);
}

section('revolve');
{
  const part = P.newPart('Rev');
  const sk = S.newSketch();
  S.addRect(sk, [5, 0], [10, 4]);
  const ax = S.addLine(sk, [0, -1], [0, 5]); const axl = sk.entities.find((x) => x.id === (ax.id || ax)) || sk.entities.filter((x) => x.type === 'line').pop();
  axl.construction = true;
  const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
  const rv = P.addFeature(part, 'revolve', { sketch: s.id, op: 'add', angle: 360, axis: null });
  let r = rm(part);
  const cf = Math.PI * (100 - 25) * 4;
  ok(good(r) && Math.abs(r.stats.volume - cf) / cf < 0.01, `plain revolve: volume ${r.stats.volume.toFixed(2)} (closed form ${cf.toFixed(2)})`);
  const v0 = r.stats.volume;
  rv.start = 'offset'; rv.startOffset = 7; r = rm(part);
  ok(good(r) && near(r.stats.volume, v0, 1e-9) && Math.abs((r.stats.bbox.min[2] + r.stats.bbox.max[2]) / 2 - 7) < 1e-6 && near(r.stats.bbox.max[2] - r.stats.bbox.min[2], 20, 0.01), `start offset 7: same volume, centred on z 7: ${bb(r)}`);
  rv.startOffset = -4; r = rm(part);
  ok(good(r) && near(r.stats.volume, v0, 1e-9) && Math.abs((r.stats.bbox.min[2] + r.stats.bbox.max[2]) / 2 + 4) < 1e-6, `start offset -4: centred on z -4: ${bb(r)}`);
  // a cut revolve starting at an offset: a groove through the block
  const bpart = block();
  const sk2 = S.newSketch(); S.addRect(sk2, [40, 0], [45, 30]); const l2 = S.addLine(sk2, [0, -1], [0, 31]); sk2.entities.filter((x) => x.type === 'line').pop().construction = true;
  const s2 = P.addFeature(bpart, 'sketch', { plane: front, sketch: sk2 });
  const rc = P.addFeature(bpart, 'revolve', { sketch: s2.id, op: 'cut', angle: 360, axis: null, start: 'offset', startOffset: 20 });
  r = rm(bpart);
  // the profile x 40..45, y 0..30 turns about x = 0 (a Y-axis at x 0 in the plane z = 20); it cuts a ring 40..45 of the block (z 0..40, ring z 0..40 within, y 0..30)
  // the ring (r 40..45) in the block x 0..100, y 0..60: the part of the annulus in the first quadrant x>=0,y>=0 only when axis is at x=0,y: the axis is the vertical line so x,z form the circle; z in 20±45, block z 0..40
  ok(good(r) && r.stats.volume < 240000, `a cut revolve with a start offset runs (volume ${r.stats.volume.toFixed(1)} < 240000)`);
}

section('file: save, open, version');
{
  const { part, e, pl } = one({}, 15);
  ok(JSON.parse(P.toJSON(one({}).part)).version === 2, 'a part with no start setting is still file version 2');
  e.start = 'offset'; e.startOffset = 6;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8 && j.features.find((f) => f.type === 'extrude').start === 'offset' && j.features.find((f) => f.type === 'extrude').startOffset === 6, 'a start offset makes the file version 8 and is written');
  const back = P.readPart(P.toJSON(part));
  ok(back.features.find((f) => f.type === 'extrude').start === 'offset' && back.features.find((f) => f.type === 'extrude').startOffset === 6, 'opened again: it is back');
  e.start = 'face'; delete e.startOffset; e.startFace = { kind: 'ref', feature: pl.id };
  const b2 = P.readPart(P.toJSON(part));
  ok(b2.features.find((f) => f.type === 'extrude').start === 'face' && b2.features.find((f) => f.type === 'extrude').startFace.feature === pl.id, 'a start face (a plane feature) is read back');
  ok(P.dependsOn(b2.features.find((f) => f.type === 'extrude')).includes(pl.id), 'the feature depends on the plane it starts from (it cannot move above it)');
  const bad = JSON.parse(P.toJSON(part)); bad.features.find((f) => f.type === 'extrude').start = 'sideways';
  let err = ''; try { P.readPart(JSON.stringify(bad)); } catch (x) { err = x.message; }
  ok(/start/i.test(err), `a damaged start is refused: "${err}"`);
  const bad2 = JSON.parse(P.toJSON(part)); bad2.features.find((f) => f.type === 'extrude').start = 'offset'; bad2.features.find((f) => f.type === 'extrude').startOffset = 'a lot';
  err = ''; try { P.readPart(JSON.stringify(bad2)); } catch (x) { err = x.message; }
  ok(/start offset/i.test(err), `a damaged offset is refused: "${err}"`);
  const rv = JSON.parse(P.toJSON(part)); rv.features.push({ id: 'f99', type: 'revolve', name: 'Rev', sketch: part.features.find((f) => f.type === 'sketch').id, op: 'add', angle: 360, axis: null, start: 'face', startFace: { kind: 'base', name: 'top' } });
  err = ''; try { P.readPart(JSON.stringify(rv)); } catch (x) { err = x.message; }
  ok(/start/i.test(err), 'a revolve cannot start from a face: refused on open');
}

section('revolve end: up to a face, a plane or a point (0.15 MW.652)');
{
  const ring = Math.PI * (64 - 25) * 10;   // the full turn of the 10 x 3 half profile about the X axis, r 5..8
  const halfDir = (deg) => [0, Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];   // from the profile side (+Y) towards +Z
  const planeAt = (deg) => ({ kind: 'fixed', o: [0, 0, 0], n: [0, -Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180)] });
  const profileSketch = (part) => sketchOn(part, front, (sk) => {
    const a = S.addPoint(sk, 0, 0), b = S.addPoint(sk, 10, 0);
    sk.entities.push({ id: 'cl', type: 'line', p1: a.id ?? a, p2: b.id ?? b, construction: true });
    S.addRect(sk, [0, 5], [10, 8]);
  });
  const rev = (props, part = P.newPart('Rev')) => { const sk = profileSketch(part); const f = P.addFeature(part, 'revolve', { sketch: sk.id, op: 'add', angle: 360, axis: null, ...props }); return { part, f }; };
  const run = (part, f) => { const r = rm(part); return { r, x: r.results.get(f.id) }; };
  const isAngle = (x, a) => x.status === 'ok' && near(x.spinAngle, a, 1e-9);

  let { part, f } = rev({ end: 'plane', upto: planeAt(120) });
  let { r, x } = run(part, f);
  ok(isAngle(x, 120) && near(r.stats.volume, ring / 3, 5e-3), `up to a plane at 120°: ${x.spinAngle}° volume ${r.stats?.volume} (${x.message || ''})`);
  f.upto = planeAt(90); ({ r, x } = run(part, f));
  ok(isAngle(x, 90) && near(r.stats.volume, ring / 4, 5e-3) && r.stats.bbox.min[2] > -1e-6, `the plane turned to 90°: ${x.spinAngle}°, ${bb(r)}`);
  f.upto = planeAt(120); f.reverse = true; ({ r, x } = run(part, f));
  ok(isAngle(x, 60) && near(r.stats.volume, ring / 6, 5e-3) && r.stats.bbox.max[2] < 1e-6, `reversed to the 120° plane: ${x.spinAngle}°, ${bb(r)}`);
  f.upto = planeAt(0); delete f.reverse; ({ r, x } = run(part, f));
  ok(isAngle(x, 180), `a plane that is the sketch plane: half a turn (${x.spinAngle}°)`);
  f.upto = { kind: 'fixed', o: [0, 0, 3], n: [0, 0, 1] }; ({ x } = run(part, f));
  ok(x.status !== 'ok' && /through the axis/.test(x.message), `a plane off the axis is refused: "${x.message}"`);
  delete f.end; delete f.upto; f.angle = 90; f.reverse = true; ({ r, x } = run(part, f));
  ok(x.status === 'ok' && x.spinAngle === undefined && r.stats.bbox.max[2] < 1e-6 && near(r.stats.volume, ring / 4, 5e-3), `a typed 90° reversed spins the other way: ${bb(r)}`);

  // a point
  const withPoint = (p3, extra = {}) => { const part = P.newPart('Pt'); const pt = P.addFeature(part, 'point', { mode: 'xyz', p: p3 }); return rev({ end: 'point', vertex: { kind: 'ref', feature: pt.id }, ...extra }, part); };
  const at = (deg, rad = 2) => [3, rad * halfDir(deg)[1], rad * halfDir(deg)[2]];
  ({ part, f } = withPoint(at(200))); ({ x } = run(part, f));
  ok(isAngle(x, 200), `up to a point at 200°: ${x.spinAngle} ${x.message || ''}`);
  ({ part, f } = withPoint(at(200), { reverse: true })); ({ x } = run(part, f));
  ok(isAngle(x, 160), `reversed to the same point: ${x.spinAngle}`);
  ({ part, f } = withPoint([4, 0, 0])); ({ x } = run(part, f));
  ok(x.status !== 'ok' && /on the axis/.test(x.message), `a point on the axis is refused: "${x.message}"`);
  {
    const part = P.newPart('SkPt');
    let pid;
    const other = sketchOn(part, { kind: 'base', name: 'right' }, (sk) => { const q = S.addPoint(sk, 3, 3); pid = q.id ?? q; });
    const { f } = rev({ end: 'point', vertex: { kind: 'sketch', sketch: other.id, entity: pid } }, part);
    const { r, x } = run(part, f);
    ok(x.status === 'ok' && x.spinAngle > 0 && x.spinAngle <= 360, `up to a sketch point: ${x.spinAngle}° ${x.message || ''}`);
  }

  // a face of a body: y = 0, z 0..20 is a side of the block
  const faceOf = (part, id, ny, y) => { const c = rm(part).candidates.get(id).find((k) => Math.abs(Math.abs(k.frame.n[1]) - 1) < 1e-9 && Math.abs(k.frame.o[1] - y) < 1e-9); return c && { kind: 'face', feature: id, ...c.ref }; };
  const blockWith = (x0) => { const part = P.newPart('Face'); const s = rectOn(part, front, [x0, -20], [15, 0]); const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 }); return { part, e, face: faceOf(part, e.id, 1, 0) }; };
  let b = blockWith(-5);
  ({ f } = rev({ end: 'face', upto: b.face }, b.part)); ({ r, x } = run(b.part, f));
  ok(isAngle(x, 90) && near(r.stats.volume, 20 * 20 * 20 + ring / 4, 5e-3), `up to a face: ${x.spinAngle}° volume ${r.stats?.volume} ${x.message || ''}`);
  f.upto = { kind: 'face', feature: b.e.id, face: 'end' }; ({ x } = run(b.part, f));
  ok(x.status !== 'ok' && /does not meet the whole profile/.test(x.message), `a face the spin never meets is refused: "${x.message}"`);
  b = blockWith(2);
  ({ f } = rev({ end: 'face', upto: b.face }, b.part)); ({ x } = run(b.part, f));
  ok(x.status !== 'ok' && /does not meet the whole profile/.test(x.message), `a face that covers only part of the profile is refused: "${x.message}"`);
  {   // a cut up to a face: a block with a quarter taken out, then a revolved groove from +Y up to the face that was left
    const part = P.newPart('Cut');
    const s = rectOn(part, front, [-5, -20], [15, 20]); P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'mid', depth: 40 });
    const s2 = rectOn(part, front, [-5, -20], [15, 0]); const c = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'blind', depth: 20, reverse: true });
    const before = rm(part).stats.volume;
    const { f } = rev({ op: 'cut', end: 'face', upto: faceOf(part, c.id, 1, 0) }, part);
    const { r, x } = run(part, f);
    ok(isAngle(x, 90) && near(before - r.stats.volume, ring / 4, 5e-3), `a revolved cut up to a face: ${x.spinAngle}°, took ${before - r.stats?.volume} ${x.message || ''}`);
  }
  ({ part, f } = rev({ end: 'plane', upto: planeAt(90), thin: { t: 0.5, side: 'mid' } })); ({ r, x } = run(part, f));
  ok(isAngle(x, 90) && r.stats.volume > 0 && r.stats.volume < ring / 4, `Thin wall up to a plane: ${x.spinAngle}° volume ${r.stats?.volume} ${x.message || ''}`);

  // the file
  ({ part, f } = rev({ end: 'plane', upto: planeAt(90), reverse: true }));
  const j = JSON.parse(P.toJSON(part)), back = P.readPart(JSON.stringify(j)), g = back.features.find((k) => k.type === 'revolve');
  ok(j.version === 62 && g.end === 'plane' && g.reverse === true && g.upto.kind === 'fixed', `saved as version ${j.version}, read back`);
  ({ part, f } = rev({}));
  ok(JSON.parse(P.toJSON(part)).version < 62, 'a plain revolve keeps its old file version');
  const bad = JSON.parse(P.toJSON(part)); bad.features.find((k) => k.type === 'revolve').end = 'sideways';
  let err = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { err = e.message; }
  ok(/end condition/.test(err), `a damaged end is refused: "${err}"`);
}

section('revolve end on the exact kernel (own engine)');
{
  const { buildExact } = await import(DEV + 'krn-build.js');
  const N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const KK = { N, reg, async smlib() { throw new Error('not needed'); } };
  const part = P.newPart('Exact');
  const sk = sketchOn(part, front, (s) => { S.addLine(s, [0, 0], [10, 0], { construction: true }); S.addRect(s, [0, 5], [10, 8]); });
  const f = P.addFeature(part, 'revolve', { sketch: sk.id, op: 'add', angle: 360, axis: null, end: 'plane', upto: { kind: 'fixed', o: [0, 0, 0], n: [0, -Math.sin(2 * Math.PI / 3), Math.cos(2 * Math.PI / 3)] } });
  for (const [reverse, angle, sign] of [[false, 120, 1], [true, 60, -1]]) {
    if (reverse) f.reverse = true;
    const r = await buildExact(part, KK, { checkpoints: false });
    const x = r.results.get(f.id), mid = (r.stats.bbox.min[2] + r.stats.bbox.max[2]) / 2;
    ok(x.status === 'ok' && near(x.spinAngle, angle, 1e-9) && near(r.stats.volume, Math.PI * 390 * angle / 360, 0.01) && mid * sign > 0, `exact, ${reverse ? 'reversed' : 'forward'}: ${x.spinAngle}°, volume ${r.stats.volume}, z ${r.stats.bbox.min[2]}..${r.stats.bbox.max[2]} ${x.message || ''}`);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
