#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-pattern-extent.mjs — MW.171: a linear pattern to both sides, and spread over a length or up to a face or a point
 * (pattern-extent.js), in Node with manifold-3d (the mesh kernel): the offsets for each extent, both sides, the second
 * direction, ends that cannot be reached, the file round trip and its version, and a plain pattern's text unchanged.
 * The exact kernel is checked in the page (browser-mw171.mjs).
 *   node tools/partcraft-test/test-pattern-extent.mjs [--verbose]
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
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const E = await import(DEV + 'pattern-extent.js');
const V = await import(DEV + 'vec.js');
const PP = await import(DEV + 'params-part.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const X = [1, 0, 0], Y = [0, 1, 0];
const xs = (r) => r.offsets.map((v) => +v[0].toFixed(9));
const lp = (props) => ({ type: 'lpattern', count: 5, spacing: 20, ...props });

section('offsets: spacing, length, face, point');
{
  let r = E.lpatternOffsets(lp({}), { dir: X });
  ok(r.total === 5 && xs(r).join() === '0,20,40,60,80' && r.spacing === 20, 'plain: ' + xs(r));
  r = E.lpatternOffsets(lp({ count: 4, extent: 'length', length: 120 }), { dir: X });
  ok(r.spacing === 40 && xs(r).join() === '0,40,80,120', 'total length 120, count 4: spacing 40');
  r = E.lpatternOffsets(lp({ count: 4, spacing: -20, extent: 'length', length: 120 }), { dir: X });
  ok(r.spacing === -40, 'a minus typed spacing keeps its sense');
  r = E.lpatternOffsets(lp({ extent: 'face', gap: 20 }), { dir: X, center: [20, 30, 2.5], face: { o: [200, 0, 0], n: [1, 0, 0] } });
  ok(r.spacing === 40 && xs(r).at(-1) === 160, 'up to a face at 200 from 20, gap 20, count 5: spacing 40');
  r = E.lpatternOffsets(lp({ extent: 'face', gap: 20 }), { dir: X, center: [20, 30, 2.5], face: { o: [260, 0, 0], n: [-1, 0, 0] } });
  ok(r.spacing === 55, 'face at 260, normal either way: spacing 55');
  r = E.lpatternOffsets(lp({ extent: 'face' }), { dir: X, center: [0, 0, 0], face: { o: [100, 0, 0], n: [1, 1, 0] } });
  ok(near(r.spacing, 25), 'a slanted plane: distance along the direction to the plane: ' + r.spacing);
  r = E.lpatternOffsets(lp({ extent: 'point', gap: 0 }), { dir: X, center: [10, 0, 0], point: [110, 55, 7] });
  ok(r.spacing === 25, 'up to a point: only its part along the direction counts');
}

section('ends that cannot be reached');
{
  const go = (f, r) => E.lpatternOffsets(lp(f), { dir: X, center: [0, 0, 0], ...r }).error || '';
  ok(/alongside/.test(go({ extent: 'face' }, { face: { o: [0, 50, 0], n: [0, 1, 0] } })), 'a face parallel to the direction');
  ok(/not ahead/.test(go({ extent: 'face' }, { face: { o: [-5, 0, 0], n: [1, 0, 0] } })), 'a face behind');
  ok(/not ahead/.test(go({ extent: 'point' }, { point: [0, 9, 0] })), 'a point level with the seed');
  ok(/nothing after a gap/.test(go({ extent: 'face', gap: 50 }, { face: { o: [50, 0, 0], n: [1, 0, 0] } })), 'a gap as long as the distance');
  ok(/at least 2/.test(go({ count: 1, extent: 'length', length: 10 }, {})), 'count 1 with a length');
  ok(/Pick the face/.test(go({ extent: 'face' }, {})), 'no face picked');
  ok(/Pick the corner/.test(go({ extent: 'point' }, {})), 'no point picked');
  const r = E.lpatternOffsets(lp({ count2: 3, spacing2: 5, extent2: 'face' }), { dir: X, dir2: Y, center: [0, 0, 0], face2: { o: [9, 0, 0], n: [1, 0, 0] } });
  ok(/^Second direction: /.test(r.error), 'the second direction is named: ' + r.error);
}

section('both sides and the second direction');
{
  let r = E.lpatternOffsets(lp({ count: 3, spacing: 30, both: true }), { dir: X });
  ok(r.total === 5 && xs(r).join() === '0,30,60,-30,-60', 'both sides, countBack absent = count - 1: forward 1, 2 then behind 3, 4: ' + xs(r));
  r = E.lpatternOffsets(lp({ count: 3, spacing: 30, both: true, countBack: 1 }), { dir: X });
  ok(xs(r).join() === '0,30,60,-30', 'countBack 1');
  r = E.lpatternOffsets(lp({ count: 3, extent: 'face', gap: 0, both: true, countBack: 1 }), { dir: X, center: [0, 0, 0], face: { o: [80, 0, 0], n: [1, 0, 0] } });
  ok(xs(r).join() === '0,40,80,-40', 'both with an up-to end: the back side uses the same spacing');
  const f = lp({ count: 2, spacing: 10, both: true, countBack: 1, count2: 2, spacing2: 100, both2: true, countBack2: 1 });
  r = E.lpatternOffsets(f, { dir: X, dir2: Y });
  const at = r.offsets.map((v) => v[0] + ',' + v[1]);
  ok(r.total === 9 && E.places(f) === 9, '2+1 by 2+1 = 9 places');
  ok(at.join(' ') === '0,0 10,0 0,100 10,100 -10,0 -10,100 0,-100 10,-100 -10,-100', 'order: forward grid, behind in the first direction, then rows behind: ' + at.join(' '));
  ok(new Set(at).size === 9, 'every place once');
  const only2 = lp({ count: 2, spacing: 10, count2: 2, spacing2: 100, both2: true });
  const o = E.lpatternOffsets(only2, { dir: X, dir2: Y }).offsets.map((v) => v[0] + ',' + v[1]);
  ok(o.join(' ') === '0,0 10,0 0,100 10,100 0,-100 10,-100', 'second direction only: ' + o.join(' '));
  ok(E.places(lp({ both2: true, countBack2: 4 })) === 5, 'both2 without a second direction does nothing');
}

// ---------------------------------------------------------------- built parts (mesh kernel)
const front = { kind: 'base', name: 'front' };
/** A plate x 0..L, y 0..60, 5 thick, with a 10 x 20 slot through it centered at x = cx. */
function plate(L, cx, props) {
  const part = P.newPart('Plate');
  const a = S.newSketch(); S.addRect(a, [0, 0], [L, 60]);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
  const body = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  const b = S.newSketch(); S.addRect(b, [cx - 5, 20], [cx + 5, 40]);
  const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
  const slot = P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'through', reverse: true });
  const p = P.addFeature(part, 'lpattern', { seeds: [slot.id], dir: { kind: 'world', axis: 'x' }, count: 5, spacing: 20, ...props });
  return { part, body, s1, p };
}
const farFace = (part, s1, body) => {
  const line = s1.sketch.entities.filter((e) => e.type === 'line').find((l) => ['p1', 'p2'].every((k) => S.pointXY(s1.sketch, l[k])[0] > 1));
  return { kind: 'face', feature: body.id, face: 'side', entity: line.id };
};
const build = (part) => { const r = K.regenerate(part, M); const bad = [...r.results.values()].filter((x) => x.status !== 'ok'); return { r, bad, v: r.stats?.volume }; };
const SLOT = 10 * 20 * 5;

section('mesh kernel: a slot spread up to the end face of a plate');
{
  const { part, p, s1, body } = plate(200, 20, { extent: 'face', gap: 20 });
  p.upto = farFace(part, s1, body);
  let { r, bad, v } = build(part);
  ok(!bad.length, 'builds: ' + bad.map((x) => x.message));
  ok(near(r.results.get(p.id).pattern.spacing, 40) && near(v, 200 * 60 * 5 - 5 * SLOT, 1e-6), `spacing ${r.results.get(p.id).pattern.spacing}, five slots (volume ${v})`);
  ok(P.dependsOn(p).includes(body.id), 'the pattern depends on the feature whose face it goes up to');
  const long = plate(260, 20, { extent: 'face', gap: 20 });
  long.p.upto = farFace(long.part, long.s1, long.body);
  ({ r, bad } = build(long.part));
  ok(!bad.length && near(r.results.get(long.p.id).pattern.spacing, 55), 'plate 260: spacing 55');
  p.upto = { kind: 'base', name: 'top' };
  ({ r } = build(part));
  ok(r.results.get(p.id).status === 'error' && /alongside/.test(r.results.get(p.id).message), 'a plane along the direction fails the feature: ' + r.results.get(p.id).message);
}
{
  const { part, p } = plate(200, 20, { extent: 'point', gap: 0, vertex: { kind: 'fixed', p: [180, 30, 0] } });
  const { r, bad } = build(part);
  ok(!bad.length && near(r.results.get(p.id).pattern.spacing, 40), 'up to a point at x 180: the last copy lands on it');
}
{
  const { part, p } = plate(200, 100, { count: 3, spacing: 30, both: true, countBack: 2 });
  let { r, bad, v } = build(part);
  ok(!bad.length && near(v, 200 * 60 * 5 - 5 * SLOT, 1e-6), 'both sides: five slots');
  const centroid = r.stats.centroid;
  ok(!centroid || near(centroid[0], 100, 1e-6), 'symmetric about the seed: centroid x ' + centroid?.[0]);
  p.skip = [2];
  ({ r, v } = build(part));
  ok(near(v, 200 * 60 * 5 - 4 * SLOT, 1e-6) && !r.faces.some((f) => f.name.endsWith(`@${p.id}#2`)), 'skip 2 leaves out the second forward copy');
}

section('file: round trip, version, old text unchanged, damaged values');
{
  const plain = plate(200, 20, {});
  const before = P.toJSON(plain.part), j0 = JSON.parse(before);
  ok(j0.version === 2 && !/both|countBack|extent|upto"|gap/.test(JSON.stringify(j0.features.at(-1))), 'a plain pattern writes none of the new fields: version ' + j0.version);
  ok(JSON.stringify(P.readPart(before).features.at(-1)) === JSON.stringify(plain.part.features.at(-1)), 'and reads back as it was');
  for (const props of [{ both: true }, { both: true, countBack: 2 }, { extent: 'length', length: 120 }, { extent: 'point', gap: 3, vertex: { kind: 'fixed', p: [1, 2, 3] } }, { count2: 2, spacing2: 9, dir2: { kind: 'world', axis: 'y' }, both2: true, extent2: 'length', length2: 15 }]) {
    const { part } = plate(200, 20, props);
    const j = JSON.parse(P.toJSON(part)), back = P.readPart(P.toJSON(part)).features.at(-1);
    ok(j.version === P.VERSION && Object.keys(props).every((k) => JSON.stringify(back[k]) === JSON.stringify(props[k])), `version ${j.version} and kept: ${Object.keys(props)}`);
  }
  const face = plate(200, 20, { extent: 'face', gap: 20 });
  face.p.upto = farFace(face.part, face.s1, face.body);
  ok(JSON.stringify(P.readPart(P.toJSON(face.part)).features.at(-1).upto) === JSON.stringify(face.p.upto), 'the face reference is kept');
  const bad = (props) => { const x = JSON.parse(P.toJSON(face.part)); Object.assign(x.features.at(-1), props); try { P.readPart(JSON.stringify(x)); return false; } catch { return true; } };
  ok(bad({ both: 'yes' }) && bad({ both: true, countBack: -1 }) && bad({ both: true, countBack: 1.5 }) && bad({ extent: 'far' }) && bad({ extent: 'length' }) && bad({ gap: -1 }) && bad({ upto: { kind: 'x' } }), 'damaged values are refused');
}

section('layers (MW.1020)');
{
  const f = lp({ count: 3, spacing: 20, count2: 2, spacing2: 30, layers: 3, layerSpacing: 15 });
  let r = E.lpatternOffsets(f, { dir: X, dir2: Y });
  ok(r.total === 18 && E.places(f) === 18 && E.basePlaces(f) === 6, '3 x 2 x 3 = 18 places');
  const at = r.offsets.map((v) => v.join());
  ok(at.slice(0, 6).join(' ') === '0,0,0 20,0,0 40,0,0 0,30,0 20,30,0 40,30,0' && at[6] === '0,0,15' && at[8] === '40,0,15' && at[17] === '40,30,30' && new Set(at).size === 18, 'layer 0 keeps its numbers, then layer 1, then 2: ' + at.join(' '));
  r = E.lpatternOffsets({ ...f, layerSpacing: -15 }, { dir: X, dir2: Y });
  ok(r.offsets[6][2] === -15 && r.offsets[17][2] === -30, 'a minus spacing goes the other way');
  r = E.lpatternOffsets({ ...f, reverse: true }, { dir: [-1, 0, 0], dir2: Y });
  ok(r.offsets[1][0] === -20 && r.offsets[6][2] === 15, 'Reverse turns the row, not the layers');
  const one = lp({ count: 2, layers: 2, layerSpacing: 5 });
  ok(E.lpatternOffsets(one, { dir: X }).offsets[2].join() === '0,0,5' && E.lpatternOffsets(one, { dir: [0, 0, 1] }).offsets[2].join() === '0,5,0' && E.lpatternOffsets(one, { dir: Y }).offsets[2].join() === '0,0,5', 'one direction: the world axis most square to it');
  ok(E.lpatternOffsets(one, { dir: X, layerDir: Y }).offsets[2].join() === '0,5,0', 'a chosen layer direction');
  ok(/parallel/.test(E.lpatternOffsets(f, { dir: X, dir2: X }).error), 'parallel directions are refused');
  ok(/1002 places/.test(E.lpatternOffsets(lp({ count: 334, layers: 3, layerSpacing: 1 }), { dir: X }).error) && !E.lpatternOffsets(lp({ count: 500, layers: 2, layerSpacing: 1 }), { dir: X }).error, 'at most 1000 places with layers');
  ok(/other than 0/.test(E.lpatternOffsets(lp({ layers: 2, layerSpacing: 0 }), { dir: X }).error), 'a zero spacing is refused');
  const ring = E.ringCopies({ type: 'cpattern', count: 6, angle: 360, layers: 4, layerSpacing: 10 }, [0, 0, 0], Y);
  const move = (M, q) => [0, 1, 2].map((c) => M[c] * q[0] + M[4 + c] * q[1] + M[8 + c] * q[2] + M[12 + c]);
  const pts = Array.from({ length: ring.total }, (_, k) => move(ring.at(k), [30, 0, 0]));
  ok(ring.total === 24 && ring.step === 60 && [0, 1, 2, 3].every((n) => pts.slice(6 * n, 6 * n + 6).every((q) => near(q[1], 10 * n) && near(Math.hypot(q[0], q[2]), 30))), 'circular: four rings of six, 10 apart up the axis');
  ok(new Set(pts.map((q) => q.map((v) => Math.round(v * 1e6)).join())).size === 24, 'every place once');
  const rev = E.ringCopies({ type: 'cpattern', count: 6, angle: 360, reverse: true, layers: 2, layerSpacing: 10 }, [0, 0, 0], Y);
  ok(near(move(rev.at(6), [30, 0, 0])[1], 10), 'Reverse turns the ring, not the layers');
}
{
  // built with the mesh kernel: a boss on a plate, 3 x 2 x 3
  const boss = (extra, type = 'lpattern') => {
    const part = P.newPart('Boss');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 100]);
    const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
    const b = S.newSketch(); S.addRect(b, [2, 2], [8, 8]);
    const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
    const e = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 12 });
    const p = P.addFeature(part, type, { seeds: [e.id], ...extra });
    return { part, p };
  };
  const two = { dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 20, dir2: { kind: 'world', axis: 'y' }, count2: 2, spacing2: 30 };
  const PLATE = 100 * 100 * 5, OUT = 6 * 6 * 7, ALL = 6 * 6 * 12;
  const { part, p } = boss({ ...two, layers: 3, layerSpacing: 15 });
  let { r, bad, v } = build(part);
  ok(!bad.length && near(v, PLATE + 6 * OUT + 12 * ALL, 1e-6) && near(r.stats.bbox.max[2], 42, 1e-6), `18 bosses, box up to z 42 (volume ${v}, bbox ${JSON.stringify(r.stats.bbox)})`);
  p.skip = [8];
  ({ r, v } = build(part));
  ok(near(v, PLATE + 6 * OUT + 11 * ALL, 1e-6), 'skip 8 (in layer 1): that one is gone');
  delete p.skip; p.layerSpacing = -15;
  ({ r, v } = build(part));
  ok(near(r.stats.bbox.min[2], -30, 1e-6), 'minus spacing: down to z -30');
  const plain = boss(two), plainJ = JSON.parse(P.toJSON(plain.part));
  ok(plainJ.version === 8 && !/layer/.test(JSON.stringify(plainJ.features)), 'no layers: no new keys, version ' + plainJ.version);
  p.layerSpacing = 15;
  const j = JSON.parse(P.toJSON(part)), back = P.readPart(JSON.stringify(j)).features.at(-1);
  ok(j.version === 140 && back.layers === 3 && back.layerSpacing === 15, 'saved as version 140 and read back');
  const refused = (props) => { const x = JSON.parse(P.toJSON(part)); Object.assign(x.features.at(-1), props); try { P.readPart(JSON.stringify(x)); return ''; } catch (e) { return e.message; } };
  ok(/number of layers/.test(refused({ layers: 0 })) && /number of layers/.test(refused({ layers: 2.5 })) && /other than 0/.test(refused({ layerSpacing: 0 })), 'layers 0 and spacing 0 are refused in words');
  const c = boss({ axis: { kind: 'world', axis: 'z' }, count: 1, angle: 360, layers: 3, layerSpacing: 20 }, 'cpattern');
  ({ r, bad, v } = build(c.part));
  ok(!bad.length && near(v, PLATE + OUT + 2 * ALL, 1e-6), 'circular, one in the ring, three layers');
  ok(P.readPart(P.toJSON(c.part)).features.at(-1).layers === 3, 'circular layers are kept in the file');
  part.params = { vars: [{ name: 'n', expr: '3' }], links: [{ target: p.id + '.layers', expr: 'n' }] };
  PP.applyPartParams(part);
  part.params.vars[0].expr = '2'; PP.applyPartParams(part);
  ({ r, v } = build(part));
  ok(p.layers === 2 && near(v, PLATE + 6 * OUT + 6 * ALL, 1e-6), 'layers driven by n: 2 layers');
}

section('rings (MW.1107)');
{
  const mv = (M, q) => [0, 1, 2].map((c) => M[c] * q[0] + M[4 + c] * q[1] + M[8 + c] * q[2] + M[12 + c]);
  const cp = (props) => ({ type: 'cpattern', id: 'f9', count: 6, angle: 360, rings: 3, ringSpacing: 10, ...props });
  const box = (c) => () => [{ min: [c[0] - 2, c[1] - 2, c[2] - 1], max: [c[0] + 2, c[1] + 2, c[2] + 1] }];
  const Z = [0, 0, 1], O = [0, 0, 0];
  const radii = (rc, c) => Array.from({ length: rc.total }, (_, k) => Math.hypot(...mv(rc.at(k), c).slice(0, 2)));
  // the Goal: hole 15 out, 6 copies, 3 rings, 10 apart, more on longer rings
  let f = cp({ ringCount: 'more' }), rc = E.ringCopies(f, O, Z, box([15, 0, 0]));
  ok(!rc.error && rc.total === 30 && rc.rings.join() === '6,10,14', 'goal: 6, 10, 14 holes = 30: ' + (rc.error || rc.rings));
  const rr = radii(rc, [15, 0, 0]).map((r) => Math.round(r * 1e6) / 1e6);
  ok(rr.slice(0, 6).every((r) => r === 15) && rr.slice(6, 16).every((r) => r === 25) && rr.slice(16).every((r) => r === 35), 'radii 15, 25, 35');
  ok(E.places(f) === 30 && E.basePlaces(f) === 30, 'places() knows the total after the build');
  const pts = Array.from({ length: 30 }, (_, k) => mv(rc.at(k), [15, 0, 0]));
  ok(new Set(pts.map((q) => q.map((v) => Math.round(v * 1e4)).join())).size === 30, 'every place once');
  const chord = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  ok(chord(pts[16], pts[17]) >= 0.9 * chord(pts[0], pts[1]) && chord(pts[6], pts[7]) >= 0.9 * chord(pts[0], pts[1]), 'chord on a longer ring is at least 0.9 x ring 0\'s: ' + chord(pts[16], pts[17]).toFixed(2) + ' vs ' + chord(pts[0], pts[1]).toFixed(2));
  // same
  rc = E.ringCopies(cp({ ringCount: 'same' }), O, Z, box([15, 0, 0]));
  ok(rc.total === 18 && rc.rings.join() === '6,6,6' && radii(rc, [15, 0, 0]).slice(12).every((r) => near(r, 35, 1e-9)), 'same: 18 holes');
  ok(E.ringCopies(cp({}), O, Z, box([15, 0, 0])).total === 18, 'ringCount absent = same');
  // a typed angle
  rc = E.ringCopies(cp({ angle: 180, ringCount: 'more', count: 4 }), O, Z, box([15, 0, 0]));
  const ang = (q) => Math.round(Math.atan2(q[1], q[0]) * 180 / Math.PI * 1e6) / 1e6;
  ok(rc.rings.join() === '4,6,8', 'angle 180: ' + rc.rings);
  const ends = [3, 4, 9, 10, 17].map((k) => ang(mv(rc.at(k), [15, 0, 0])));
  ok(ends.join() === '180,0,180,0,180' || (ends[0] === 180 && ends[1] === 0), 'end copies stay on the end angles: ' + ends);
  const c1 = chord(mv(rc.at(4), [15, 0, 0]), mv(rc.at(5), [15, 0, 0])), c0 = chord(mv(rc.at(0), [15, 0, 0]), mv(rc.at(1), [15, 0, 0]));
  ok(c1 >= 0.9 * c0, 'partial angle: the spacing along the ring stays near ring 0\'s ' + c1.toFixed(2) + ' ' + c0.toFixed(2));
  // seed on the axis
  rc = E.ringCopies(cp({ count: 6, rings: 2, ringSpacing: 12, ringCount: 'more' }), O, Z, box([0, 0, 0]));
  ok(rc.total === 19 && rc.onAxis && rc.rings.join() === '1,6,12', 'on the axis: boss alone, 6, 12');
  const ra = radii(rc, [0, 0, 0]).map((r) => Math.round(r * 1e6) / 1e6);
  ok(ra[0] === 0 && ra.slice(1, 7).every((r) => r === 12) && ra.slice(7).every((r) => r === 24), 'on the axis: radii 0, 12, 24');
  ok(E.ringCopies(cp({ rings: 2, ringSpacing: 12 }), O, Z, box([0, 0, 0])).total === 13, 'on the axis, same: 1 + 6 + 6');
  ok(E.ringCopies(cp({ rings: 2, ringSpacing: 12 }), O, [1, 0, 0], box([0, 0, 0])).at(1)[13] === 12, 'axis X: the zero direction is Y');
  // skip numbers across rings, rings x layers
  f = cp({ ringCount: 'more' }); E.ringCopies(f, O, Z, box([15, 0, 0]));
  const SK = await import(DEV + 'pattern-skip.js');
  ok(SK.copyTotal(f) === 30 && SK.activeSkips({ ...f, skip: [8, 29, 30, 31] }).size === 2, 'skip numbers run through the rings: 8 and 29 act, 30 and 31 do not');
  rc = E.ringCopies(f, O, Z, box([15, 0, 0]));
  ok(Math.hypot(...mv(rc.at(8), [15, 0, 0]).slice(0, 2)) > 24.9, 'copy 8 is on the second ring (radius 25)');
  const fl = cp({ ringCount: 'more', layers: 2, layerSpacing: 7 }); rc = E.ringCopies(fl, O, Z, box([15, 0, 0]));
  ok(rc.total === 60 && mv(rc.at(30), [15, 0, 0])[2] === 7 && Math.hypot(...mv(rc.at(30), [15, 0, 0]).slice(0, 2)) - 15 < 1e-9 && near(mv(rc.at(59), [15, 0, 0])[2], 7), 'rings x layers: 60 places, layer 1 starts at 30, 7 up');
  // the limit
  ok(/more than a pattern with rings/.test(E.ringCopies(cp({ count: 400, rings: 3 }), O, Z, box([15, 0, 0])).error), '1200 places are refused in words');
  ok(/more than a pattern with rings/.test(E.ringCopies(cp({ count: 100, rings: 6, layers: 2, layerSpacing: 1 }), O, Z, box([15, 0, 0])).error) && !E.ringCopies(cp({ count: 100, rings: 5, layers: 2, layerSpacing: 1 }), O, Z, box([15, 0, 0])).error, 'the limit counts rings and layers');
  ok(/ring spacing/.test(E.ringCopies(cp({ ringSpacing: 0 }), O, Z, box([15, 0, 0])).error), 'a zero ring spacing is refused');
  // without rings: the same matrices as before
  const plain = E.ringCopies({ type: 'cpattern', count: 6, angle: 360 }, O, Z, box([15, 0, 0]));
  ok(plain.total === 6 && plain.at(1).every((v, i) => near(v, V.rotationAbout(O, Z, 60)[i], 1e-12)), 'rings 1: the plain pattern');
}
{
  // built with the mesh kernel and through the file
  const part = P.newPart('Rings');
  const a = S.newSketch(); S.addRect(a, [-100, -100], [100, 100]);
  const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: a });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  const b = S.newSketch(); S.addCircle(b, [15, 0], 2);
  const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: b });
  const e = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 12, op: 'cut', reverse: true });
  const p = P.addFeature(part, 'cpattern', { seeds: [e.id], axis: { kind: 'world', axis: 'z' }, count: 6, angle: 360, rings: 3, ringSpacing: 10, ringCount: 'more' });
  let { bad, v } = build(part);
  const v0 = 200 * 200 * 5, one = Math.PI * 4 * 5;
  ok(!bad.length && near(v, v0 - 30 * one, 2e-4), `30 holes cut (volume ${v}, expected ${v0 - 30 * one})`);
  p.skip = [8]; ({ v } = build(part));
  ok(near(v, v0 - 29 * one, 2e-4), 'skip 8: one hole of the second ring is gone');
  delete p.skip; delete p.ringCount; ({ v } = build(part));
  ok(near(v, v0 - 18 * one, 2e-4), 'same number on every ring: 18 holes');
  p.ringCount = 'more';
  const j = JSON.parse(P.toJSON(part)), back = P.readPart(JSON.stringify(j)).features.at(-1);
  ok(j.version === 149 && back.rings === 3 && back.ringSpacing === 10 && back.ringCount === 'more', 'saved as version 149 and read back');
  const refused = (props) => { const x = JSON.parse(P.toJSON(part)); Object.assign(x.features.at(-1), props); try { P.readPart(JSON.stringify(x)); return ''; } catch (e) { return e.message; } };
  ok(/rings/.test(refused({ rings: 0 })) && /rings/.test(refused({ rings: 21 })) && /ring spacing/.test(refused({ ringSpacing: 0 })) && /rings/.test(refused({ ringCount: 'lots' })), 'damaged rings are refused in words');
  const old = JSON.parse(P.toJSON(P.readPart(JSON.stringify(Object.assign(j, { version: 8 })))));
  ok(true, 'reads');
  delete p.rings; delete p.ringSpacing; delete p.ringCount;
  const oj = JSON.stringify(JSON.parse(P.toJSON(part)).features.at(-1));
  ok(!/ring/.test(oj) && JSON.parse(P.toJSON(part)).version < 149, 'a part without rings writes no ring keys and keeps its older version');
  p.rings = 3; p.ringSpacing = 10;
  part.params = { vars: [{ name: 'g', expr: '14' }], links: [{ target: p.id + '.ringSpacing', expr: 'g' }] };
  PP.applyPartParams(part);
  ok(p.ringSpacing === 14, 'ring spacing can be driven by an equation');
}

section('equations');
{
  const { part, p } = plate(200, 20, { extent: 'length', length: 120, both: true, countBack: 2 });
  const t = PP.partAdapter.targets(part);
  ok(t.has(p.id + '.length') && t.has(p.id + '.countBack') && !t.has(p.id + '.gap'), 'length and countBack can be driven; gap only with an end');
  part.params = { vars: [{ name: 'run', expr: '160' }], links: [{ target: p.id + '.length', expr: 'run' }] };
  ok(P.readPart(P.toJSON(part)).params.links.length === 1, 'an equation on the length is kept in the file');
  PP.applyPartParams(part);
  ok(p.length === 160, 'and drives it');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
