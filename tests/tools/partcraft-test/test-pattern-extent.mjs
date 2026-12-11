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
