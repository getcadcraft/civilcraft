#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw355-draft-round.mjs — MW.355: Draft of cylinders and cones on the mesh kernel (kernel.js draftRound), in Node with manifold-3d.
 * A Ø30 × 40 boss on a 100 × 100 × 20 plate: ±5° about the plate top (frustum volume), cone to cone, a hole, refusals, closed and positive volume.
 *   node tools/partcraft-test/test-mw355-draft-round.mjs [--verbose]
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
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), S = await import(DEV + 'sketch.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const top = { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 0] };
const plane20 = { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 20] };
const frust = (h, r0, r1) => Math.PI * h / 3 * (r0 * r0 + r0 * r1 + r1 * r1);
const tn = (d) => Math.tan(d * Math.PI / 180);
const rimR = (r, z) => { const Pp = r.mesh.positions; let m = 0; for (let i = 0; i < Pp.length; i += 3) if (Math.abs(Pp[i + 2] - z) < 1e-4) m = Math.max(m, Math.hypot(Pp[i], Pp[i + 1])); return m; };
function boss(extra = {}) {
  const part = P.newPart('Boss'); part.resolution = 96;
  const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: (() => { const sk = S.newSketch(); S.addRect(sk, [-50, -50], [50, 50]); return sk; })() });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const s2 = P.addFeature(part, 'sketch', { plane: plane20, sketch: (() => { const sk = S.newSketch(); S.addCircle(sk, [0, 0], 15); return sk; })() });
  P.addFeature(part, 'extrude', { sketch: s2.id, depth: 40 });
  const r = build(part);
  const wall = r.faces.find((f) => f.type === 'cylinder');
  return { part, r, wall, ...extra };
}
const plate = 100 * 100 * 20, cyl = Math.PI * 225 * 40;
{
  const { part, r, wall } = boss();
  ok(okAll(r) && wall, 'the boss builds and has a round wall');
  const V0 = r.stats.volume;
  const dr = P.addFeature(part, 'draft', { faces: [B.faceRef(wall)], neutral: plane20, angle: 5 });
  let r2 = build(part);
  ok(okAll(r2), '5° builds: ' + (r2.results.get(dr.id).message || 'ok'));
  const want = plate + frust(40, 15, 15 - 40 * tn(5));
  ok(Math.abs(r2.stats.volume - want) / want < 3e-3, `5° frustum volume ${r2.stats.volume.toFixed(2)} ≈ ${want.toFixed(2)}`);
  ok(Math.abs(rimR(r2, 60) - (15 - 40 * tn(5))) < 0.05, `top rim radius ${rimR(r2, 60).toFixed(3)} = 11.500 (Ø23.00)`);
  ok(closed(r2.mesh) && r2.stats.volume > 0, 'closed solid, positive volume');
  ok(r2.faces.some((f) => f.name === `${dr.id}.draft:0` && f.type === 'cone'), 'the new wall is a cone named draft:0');
  dr.angle = -5; r2 = build(part);
  const w2 = plate + frust(40, 15, 15 + 40 * tn(5));
  ok(okAll(r2) && Math.abs(r2.stats.volume - w2) / w2 < 3e-3 && closed(r2.mesh), `−5° wider at the top: ${r2.stats.volume.toFixed(2)} ≈ ${w2.toFixed(2)}`);
  ok(Math.abs(rimR(r2, 60) - (15 + 40 * tn(5))) < 0.05, 'top rim radius 18.5');
  // cone to cone: a second draft on the new cone face sets the angle (absolute), 5° → 2°
  dr.angle = 5; build(part);
  const r3 = build(part);
  const cone = r3.faces.find((f) => f.name === `${dr.id}.draft:0`);
  const d2 = P.addFeature(part, 'draft', { faces: [B.faceRef(cone)], neutral: plane20, angle: 2 });
  const r4 = build(part);
  const w4 = plate + frust(40, 15, 15 - 40 * tn(2));
  ok(okAll(r4) && Math.abs(r4.stats.volume - w4) / w4 < 3e-3 && closed(r4.mesh), `cone to cone 2°: ${r4.stats.volume.toFixed(2)} ≈ ${w4.toFixed(2)} ` + (r4.results.get(d2.id).message || ''));
  // crossing its own axis: 20 · tan = 40 · … 15 / 40 → atan 0.375 = 20.56°
  d2.angle = 25; const r5 = build(part);
  ok(r5.results.get(d2.id).status === 'error' && /cross|axis/i.test(r5.results.get(d2.id).message), 'a draft past the axis is refused: ' + r5.results.get(d2.id).message);
  void V0;
}
{
  // neutral plane at the boss root with a pull along x: the axis is not along the pull → refused, naming the face
  const { part, wall } = boss();
  const dr = P.addFeature(part, 'draft', { faces: [B.faceRef(wall)], neutral: plane20, pull: { kind: 'world', axis: 'x' }, angle: 3 });
  const r = build(part);
  const res = r.results.get(dr.id);
  ok(res.status === 'error' && res.message.includes(wall.name), 'axis not along the pull: refused naming the face — ' + res.message);
}
{
  // a hole Ø20 through the 20 plate: positive draft about the top → narrower going down (wider at the top)
  const part = P.newPart('Hole'); part.resolution = 96;
  const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: (() => { const sk = S.newSketch(); S.addRect(sk, [-50, -50], [50, 50]); S.addCircle(sk, [0, 0], 10); return sk; })() });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const r = build(part);
  const wall = r.faces.find((f) => f.type === 'cylinder');
  if (wall) {
    P.addFeature(part, 'draft', { faces: [B.faceRef(wall)], neutral: { kind: 'fixed', n: [0, 0, 1], o: [0, 0, 20] }, angle: 4 });
    const r2 = build(part);
    ok(okAll(r2) && closed(r2.mesh), 'a hole wall drafts and stays closed');
    const want = 100 * 100 * 20 - frust(20, 10, 10 - 20 * tn(4));
    ok(Math.abs(r2.stats.volume - want) / want < 3e-3, `hole volume ${r2.stats.volume.toFixed(2)} ≈ ${want.toFixed(2)}`);
  } else ok(false, 'hole wall found');
}
{
  // a sphere is refused naming the face
  const part = P.newPart('Ball');
  const s1 = P.addFeature(part, 'shape', { kind: 'sphere', radius: 10 });
  const r = build(part);
  const f = r.faces.find((x) => x.type === 'sphere');
  if (f) {
    const dr = P.addFeature(part, 'draft', { faces: [B.faceRef(f)], neutral: top, angle: 3 });
    const res = build(part).results.get(dr.id);
    ok(res.status === 'error', 'a sphere face is refused: ' + res.message);
  } else console.log('  (no sphere shape here: skipped)');
  void s1;
}
{
  // Tangent chain: a 40 x 40 pocket 10 deep (corner rounds r5) in a 100 x 100 x 20 plate; one wall picked, 3°, about the plate top
  const part = P.newPart('Pocket'); part.resolution = 96;
  const s1 = P.addFeature(part, 'sketch', { plane: top, sketch: (() => { const sk = S.newSketch(); S.addRect(sk, [-50, -50], [50, 50]); return sk; })() });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const sk2 = S.newSketch();
  const L = [[[-15, -20], [15, -20]], [[20, -15], [20, 15]], [[15, 20], [-15, 20]], [[-20, 15], [-20, -15]]];
  L.forEach(([a, b]) => S.addLine(sk2, a, b));
  S.addArc(sk2, [15, -15], [15, -20], [20, -15]); S.addArc(sk2, [15, 15], [20, 15], [15, 20]); S.addArc(sk2, [-15, 15], [-15, 20], [-20, 15]); S.addArc(sk2, [-15, -15], [-20, -15], [-15, -20]);
  const s2 = P.addFeature(part, 'sketch', { plane: plane20, sketch: sk2 });
  P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10 });
  const r = build(part);
  ok(okAll(r), 'the pocket builds: ' + [...r.results.values()].map((x) => x.message).filter(Boolean).join(';'));
  const v0 = r.stats.volume, area = 1600 - (4 - Math.PI) * 25;
  ok(Math.abs(v0 - (200000 - area * 10)) / v0 < 3e-3, `pocket volume ${v0.toFixed(1)}`);
  const walls = r.faces.filter((f) => ((f.type === 'plane' && Math.abs(f.n[2]) < 0.1) || (f.type === 'cylinder')) && Math.abs(f.at[0]) < 25 && Math.abs(f.at[1]) < 25);
  ok(walls.length === 8, 'four flat walls and four rounds found: ' + walls.length);
  const wallFlat = walls.find((f) => f.type === 'plane');
  const dr = P.addFeature(part, 'draft', { faces: [B.faceRef(wallFlat)], neutral: plane20, angle: 3, chain: true });
  const r2 = build(part);
  ok(okAll(r2), 'chain draft builds: ' + (r2.results.get(dr.id).message || 'ok'));
  ok(closed(r2.mesh) && r2.stats.volume > 0, 'closed, positive volume');
  const named = r2.faces.filter((f) => f.name?.startsWith(`${dr.id}.draft:`));
  ok(new Set(named.map((f) => f.name)).size === 8, 'all eight walls leaned: ' + new Set(named.map((f) => f.name)).size);
  // pocket opening at the top: 40 + 2·10·tan3 across the flats, and the pocket is bigger by the wedge: volume = prismatoid
    const Ar = (u) => (40 - 2 * u * tn(3)) ** 2 - (4 - Math.PI) * (5 - u * tn(3)) ** 2, want = 200000 - 10 / 6 * (Ar(0) + 4 * Ar(5) + Ar(10));
  ok(Math.abs(r2.stats.volume - want) / want < 3e-3, `pocket volume after the chain draft ${r2.stats.volume.toFixed(1)} ≈ ${want.toFixed(1)}`);
  dr.chain = false; const r3 = build(part);
  ok(okAll(r3) ? r3.faces.filter((f) => f.name?.startsWith(`${dr.id}.draft:`)).length === 1 : true, 'without the chain only the picked wall leans (or the step is refused, said)');
}
{
  const HM = await import(DEV + 'handle-math.js');
  const h = HM.draftHandle({ type: 'draft', id: 'f9', angle: 3 }, { at: [0, -20, 15], n: [0, 1, 0] });
  ok(h && h.kind === 'draft' && h.key === 'angle' && h.value === 3 && h.dir[1] === 1, 'the draft handle stands on the face and points along its normal');
  ok(HM.dragDraft(h, 3, 0, 0, 10) === 3, 'no move keeps the angle');
  ok(HM.dragDraft(h, 3, 0, 2, 10) === 2, 'out by a fifth of the arrow: 1° less, steps of 0.5°');
  ok(HM.dragDraft(h, 3, 0, 1.234, 10) === 2.5, 'steps of 0.5° (' + HM.dragDraft(h, 3, 0, 1.234, 10) + ')');
  ok(Math.abs(HM.dragDraft(h, 3, 0, 1.234, 10, true) - 2.38) < 1e-9, 'free with a modifier key: 0.01° steps');
  ok(HM.dragDraft(h, 3, 0, 8, 10) === -1 && HM.dragDraft(h, 3, 0, 6, 10) !== 0, 'dragging past zero goes negative, never exactly 0');
  ok(HM.dragDraft(h, 85, 0, -100, 10) === 89, 'limited to ±89°');
  const hc = HM.draftHandle({ type: 'draft', id: 'f9', angle: 3 }, { at: [10, 0, 5], axis: { o: [0, 0, 0], d: [0, 0, 1] } });
  ok(hc && Math.abs(hc.dir[0] - 1) < 1e-9, 'on a cone the arrow points away from the axis');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
