#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * face-angle-test.mjs — known answers for Set face angle (0.14 MW.505; face-angle.js).
 *   node tools/modelcraft-test/face-angle-test.mjs     on its own
 *   run({ok, close, section, APP})                      from bin/test-modelcraft.mjs
 * Hand-worked: a 4 x 6 box, walls 3 high, gable ridge at x = 2, z = 5 (45 degree slopes).
 * Slope turned to 30 degrees about its eave: ridge corner = plane z = 3 + x tan30 meets z = 7 - x (the other slope):
 *   x = 4 / (1 + tan30) = 2.5359, z = 4.4641.  6 in 12: atan(0.5) = 26.5651 degrees.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const M = await imp('model.js'), FA = await imp('face-angle.js'), V = await imp('vec.js');
  section('Set face angle (0.14 MW.505)');
  const TOL = 1e-9;
  const near = (a, b, tol = TOL) => Math.abs(a - b) <= tol;
  const deg = (n) => Math.acos(Math.min(1, Math.abs(n[2]))) * 180 / Math.PI;

  // a gable house built from polygons: ids by position
  const house = () => {
    const m = new M.Model(), d = m.root;
    const P = (x, y, z) => d.verts && [x, y, z];
    const V8 = { a: [0, 0, 0], b: [4, 0, 0], c: [4, 6, 0], e: [0, 6, 0], a2: [0, 0, 3], b2: [4, 0, 3], c2: [4, 6, 3], e2: [0, 6, 3], r1: [2, 0, 5], r2: [2, 6, 5] };
    const id = {};
    for (const k of Object.keys(V8)) id[k] = M.vAdd(d, V8[k]);
    void P;
    const faces = {
      floor: [id.a, id.e, id.c, id.b], front: [id.a, id.b, id.b2, id.r1, id.a2], right: [id.b, id.c, id.c2, id.b2], back: [id.c, id.e, id.e2, id.r2, id.c2],
      left: [id.e, id.a, id.a2, id.e2], slopeL: [id.a2, id.r1, id.r2, id.e2], slopeR: [id.b2, id.c2, id.r2, id.r1],
    };
    const fid = {};
    for (const [k, l] of Object.entries(faces)) {
      for (let i = 0; i < l.length; i++) if (M.edgeBetween(d, l[i], l[(i + 1) % l.length]) === null) M.eAdd(d, l[i], l[(i + 1) % l.length]);
      fid[k] = M.fAdd(d, [l]);
    }
    return { m, d, id, fid };
  };
  const faceN = (d, f) => M.faceNormal(d, d.faces.get(f));
  const closed = (d) => M.solidInfo(d).closed;
  const flat = (d) => [...d.faces.values()].every((f) => f.loops.every((l) => l.every((v) => Math.abs(V.dot(M.faceNormal(d, f), d.verts.get(v)) - V.dot(M.faceNormal(d, f), d.verts.get(f.loops[0][0]))) <= 1e-8)));

  let H = house();
  // orientation: make each face point out (the solid's volume must be positive); flip when not
  let vol = M.solidInfo(H.d).volume;
  if (vol < 0) for (const f of H.d.faces.values()) f.loops = f.loops.map((l) => l.slice().reverse());
  ok(closed(H.d) && near(M.solidInfo(H.d).volume, 4 * 6 * 3 + 0.5 * 4 * 2 * 6, 1e-9), 'the house is closed, volume 72 + 24 = 96');
  ok(near(FA.angleFromLevel(H.d, H.fid.slopeL), 45, 1e-9), 'the slope reads 45 degrees from level');
  const hinge = (d, a, b) => M.edgeBetween(d, a, b);
  const eave = hinge(H.d, H.id.a2, H.id.e2);
  ok(FA.hingeOffer(H.d, H.fid.slopeL) === eave, 'the lowest edge of the slope (its eave) is offered first');

  // parse
  const pa = FA.parseAngle;
  ok(pa('45').mode === 'abs' && near(pa('45').deg, 45), 'parse: 45');
  ok(near(pa('30°').deg, 30) && near(pa('6 in 12').deg, Math.atan(0.5) * 180 / Math.PI, 1e-12) && near(pa('1:3').deg, Math.atan(1 / 3) * 180 / Math.PI, 1e-12), 'parse: 30°, 6 in 12, 1:3');
  ok(near(pa('25%').deg, Math.atan(0.25) * 180 / Math.PI, 1e-12) && near(pa('4 in 12').deg, 18.434948822922, 1e-9), 'parse: 25% and 4 in 12 = 18.4349°');
  ok(pa('+5').mode === 'rel' && pa('-5°').deg === -5 && pa('abc') === null && pa('1 in 0') === null, 'parse: signed = change, junk refused');

  // 30 degrees about the eave
  const t30 = Math.tan(Math.PI / 6);
  const p = FA.faceAnglePlan(H.d, H.fid.slopeL, eave, { mode: 'abs', deg: 30 });
  const rx = 4 / (1 + t30), rz = 3 + rx * t30;
  const r1 = p.moves.get(H.id.r1), r2 = p.moves.get(H.id.r2);
  ok(near(r1[0], rx, 1e-9) && near(r1[2], rz, 1e-9) && near(r1[1], 0, 1e-12) && near(r2[1], 6, 1e-12), 'ridge corners at x 2.5359, z 4.4641 (hand-worked), kept in their gable planes');
  ok(H.d.verts.get(H.id.r1)[0] === 2, 'planning changes nothing');
  FA.setFaceAngle(H.d, H.fid.slopeL, eave, { mode: 'abs', deg: 30 });
  ok(near(FA.angleFromLevel(H.d, H.fid.slopeL), 30, 1e-9), 'the slope is now 30 degrees');
  ok(near(FA.angleFromLevel(H.d, H.fid.slopeR), 45, 1e-9) && near(faceN(H.d, H.fid.front)[1], -1, 1e-12) && near(faceN(H.d, H.fid.back)[1], 1, 1e-12), 'the other slope is still 45 and both gable ends are still upright');
  ok(flat(H.d) && closed(H.d) && H.d.faces.size === 7 && H.d.edges.size === 15 && H.d.verts.size === 10, 'every face flat, solid closed, no new faces, edges or vertices');
  ok(near(V.dist(H.d.verts.get(H.id.a2), [0, 0, 3]), 0, 1e-12), 'the hinge did not move');

  // 6 in 12 from a fresh house
  H = house(); if (M.solidInfo(H.d).volume < 0) for (const f of H.d.faces.values()) f.loops = f.loops.map((l) => l.slice().reverse());
  const eave2 = hinge(H.d, H.id.a2, H.id.e2);
  FA.setFaceAngle(H.d, H.fid.slopeL, eave2, FA.parseAngle('6 in 12'));
  ok(near(FA.angleFromLevel(H.d, H.fid.slopeL), 26.565051177078, 1e-9), '6 in 12 gives 26.565 degrees');
  // a change from now: +5 turns toward the side the face faces (up for a roof): steeper
  FA.setFaceAngle(H.d, H.fid.slopeL, eave2, FA.parseAngle('+5'));
  ok(near(FA.angleFromLevel(H.d, H.fid.slopeL), 31.565051177078, 1e-9), '+5 from there is 31.565 degrees');
  FA.setFaceAngle(H.d, H.fid.slopeL, eave2, FA.parseAngle('-5'));
  ok(near(FA.angleFromLevel(H.d, H.fid.slopeL), 26.565051177078, 1e-9), '-5 comes back');

  // refusals leave the house as it was
  H = house(); if (M.solidInfo(H.d).volume < 0) for (const f of H.d.faces.values()) f.loops = f.loops.map((l) => l.slice().reverse());
  const snap = JSON.stringify([...H.d.verts]);
  const eave3 = hinge(H.d, H.id.a2, H.id.e2);
  const refuses = (spec) => { try { FA.setFaceAngle(H.d, H.fid.slopeL, eave3, spec); return null; } catch (e) { return e.message; } };
  ok(refuses({ mode: 'abs', deg: 120 }), 'an angle from level over 90 is refused with a reason');
  // flattening the slope to level: the other slope then runs from the eave line up to the ridge corner at x = 4: fine? the ridge meets z = 3 at x = 4, i.e. the right wall top: the right slope vanishes
  H = house(); if (M.solidInfo(H.d).volume < 0) for (const f of H.d.faces.values()) f.loops = f.loops.map((l) => l.slice().reverse());
  const sn2 = JSON.stringify([...H.d.verts]);
  let msg = null;
  try { FA.setFaceAngle(H.d, H.fid.slopeL, hinge(H.d, H.id.a2, H.id.e2), { mode: 'abs', deg: 0 }); } catch (e) { msg = e.message; }
  ok(/shrink to nothing|vanish/.test(msg || '') && /face/.test(msg || ''), 'the reason names what stops it', msg || '');
  ok(msg !== null && JSON.stringify([...H.d.verts]) === sn2, 'turning the slope to level is refused (the right slope would vanish), nothing changes');
  void snap;

  // a plain box: lean a side, its top stays level and gets shorter
  const bx = new M.Model(), d = bx.root;
  M.addPolygon(d, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]);
  const top0 = [...d.faces].find(([, f]) => f.loops[0].length === 4)[0];
  M.pushPull(d, top0, 2);
  const faces = [...d.faces.entries()];
  const side = faces.find(([, f]) => M.faceNormal(d, f)[1] < -0.99)[0];
  const sf = d.faces.get(side);
  const low = FA.hingeOffer(d, side);
  const lv = [d.edges.get(low).a, d.edges.get(low).b].map((v) => d.verts.get(v)[2]);
  ok(lv[0] === 0 && lv[1] === 0, 'box side: the bottom edge is offered');
  ok(near(FA.angleFromLevel(d, side), 90), 'box side reads 90 from level');
  FA.setFaceAngle(d, side, low, { mode: 'abs', deg: 80 });
  const topF = [...d.faces].find(([, f]) => M.faceNormal(d, f)[2] > 0.99)[0];
  const zs = [...d.faces.get(topF).loops[0]].map((v) => d.verts.get(v)[2]);
  ok(near(FA.angleFromLevel(d, side), 80, 1e-9) && zs.every((z) => near(z, 2)), 'box side at 80, top still level at z = 2');
  const tops = d.faces.get(topF).loops[0].map((v) => d.verts.get(v)[1]);
  const depth = Math.max(...tops) - Math.min(...tops);
  ok(near(depth, 2 - 2 / Math.tan(80 * Math.PI / 180), 1e-9) || near(depth, 2 + 2 / Math.tan(80 * Math.PI / 180), 1e-9), 'top depth = 2 -+ 2 cot80 = hand-worked');
  ok(depth < 2 && depth > 0 && closed(d) && flat(d), 'a typed angle leans the side inward: the top gets shorter; closed, flat');
  void sf;
  // a lean that would make the top vanish
  let m3 = null;
  try { FA.setFaceAngle(d, side, low, { mode: 'abs', deg: 45 }); } catch (e) { m3 = e.message; }
  ok(m3 !== null && closed(d) && near(FA.angleFromLevel(d, side), 80, 1e-9), 'to 45 on a 2 high, 2 deep box: the top just vanishes (depth 0): refused');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
  const section = (s) => console.log('--', s);
  const APP0 = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  const I = await import(pathToFileURL(path.join(APP0, 'i18n.js')));
  I.init({ locale: 'en', strings: JSON.parse((await import('node:fs')).readFileSync(path.join(APP0, 'lang/en.json'), 'utf8')) });
  await run({ ok, close: (a, b) => Math.abs(a - b) < 1e-9, section, APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
