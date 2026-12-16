#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-outlines-extra.mjs — MW.387, what the first build listed as untested: outlines on planes that are not square to each other (a plane turned 45 degrees),
 * outlines with many arcs and splines, and a result that agrees with building the same body by hand (an Extrude with Intersect for each sketch,
 * each long enough). On the mesh kernel (manifold-3d), in Node.
 *   node tools/partcraft-test/test-outlines-extra.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const section = (t) => console.log('\n== ' + t);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const onPlane = (part, plane, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane, sketch: sk }); };
const base = (name) => ({ kind: 'base', name });
const byHand = (part, sketches, halfLen) => {   // the same body, made with Extrude (both ways, Intersect) one sketch at a time
  const p = JSON.parse(JSON.stringify(part)); const q = P.readPart(p);
  q.features = q.features.filter((f) => f.type !== 'outlines');
  let first = true;
  for (const id of sketches) { const e = P.addFeature(q, 'extrude', { sketch: id, depth: halfLen, end: 'mid', op: first ? 'add' : 'intersect' }); void e; first = false; }
  return build(q);
};

section('a plane turned 45 degrees (not square to the others)');
{
  const part = P.newPart('Turned'); part.resolution = 256;
  const a = onPlane(part, base('top'), (sk) => S.addCircle(sk, [0, 0], 10));
  const pl = P.addFeature(part, 'plane', { mode: 'angle', planes: [base('front')], axis: { kind: 'world', axis: 'x' }, angle: 45, flip: false });
  const b = onPlane(part, { kind: 'ref', feature: pl.id }, (sk) => S.addRect(sk, [-6, -12], [6, 12]));
  let res = build(part);
  ok(res.results.get(pl.id)?.status === 'ok', 'the turned plane builds: ' + res.results.get(pl.id)?.message);
  const o = P.addFeature(part, 'outlines', { sketches: [a.id, b.id], op: 'add' });
  res = build(part);
  const r = res.results.get(o.id);
  ok(r.status === 'ok', 'outlines on a plane at 45 degrees build: ' + r.message);
  ok(res.stats.volume > 0 && res.stats.bodies === 1 && res.stats.genus === 0, 'one solid, no holes: ' + res.stats.volume?.toFixed(1));
  const bb = res.stats.bbox;
  ok(bb && Math.abs(bb.max[0] - bb.min[0] - 12) < 0.3, 'as wide as the rectangle (12) across the turn axis: ' + (bb && (bb.max[0] - bb.min[0]).toFixed(2)));
  const hand = byHand(part, [a.id, b.id], 60);
  const pv = res.stats.volume, hv = hand.stats?.volume;
  ok(hv > 0 && Math.abs(pv - hv) / hv < 0.01, `it agrees with the hand-made Extrude + Intersect to 1 %: ${pv?.toFixed(1)} vs ${hv?.toFixed(1)}`);
  const turned = P.featureById(part, pl.id); turned.angle = 30;
  const res2 = build(part);
  ok(res2.results.get(o.id).status === 'ok' && Math.abs(res2.stats.volume - pv) > 0.5, 'a changed angle gives another body (it follows the plane): ' + res2.stats.volume?.toFixed(1));
}

section('outlines with many arcs and splines');
{
  const part = P.newPart('Wavy'); part.resolution = 256;
  const N = 12, R = 10;
  const a = onPlane(part, base('top'), (sk) => {   // a circle made of N fit-spline points: a closed spline
    const pts = []; for (let i = 0; i < N * 6; i++) { const t = 2 * Math.PI * i / (N * 6); pts.push([R * (1 + 0.1 * Math.cos(N * t)) * Math.cos(t), R * (1 + 0.1 * Math.cos(N * t)) * Math.sin(t)]); }
    S.addSpline(sk, pts, { kind: 'fit', closed: true });
  });
  const b = onPlane(part, base('front'), (sk) => { for (let i = 0; i < 16; i++) { const t0 = 2 * Math.PI * i / 16, t1 = 2 * Math.PI * (i + 1) / 16; S.addLine(sk, [8 * Math.cos(t0), 8 * Math.sin(t0) + 8], [8 * Math.cos(t1), 8 * Math.sin(t1) + 8]); } });
  const o = P.addFeature(part, 'outlines', { sketches: [a.id, b.id], op: 'add' });
  const res = build(part);
  ok(res.results.get(o.id).status === 'ok', 'a wavy spline outline and a 16-sided outline build: ' + res.results.get(o.id).message);
  const hand = byHand(part, [a.id, b.id], 40);
  ok(hand.stats?.volume > 0 && Math.abs(res.stats.volume - hand.stats.volume) / hand.stats.volume < 0.01, `it agrees with the hand-made body to 1 %: ${res.stats.volume?.toFixed(1)} vs ${hand.stats?.volume?.toFixed(1)}`);
  ok(res.stats.bodies === 1 && res.stats.genus === 0, 'one solid, no holes');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
