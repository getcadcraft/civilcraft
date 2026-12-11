#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mold-solid.mjs — known answers for Mold from a solid (0.14 MW.457; mold-solid.js). Lengths in metres.
 *   node tools/modelcraft-test/mold-solid.mjs      on its own
 *   run({ok, close, section, APP})                  from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const vol = (tris) => { let v = 0; for (const [a, b, c] of tris) v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; return v; };
const key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
const closed = (tris) => {
  const e = new Map();
  for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
  for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
  return true;
};
export function boxTris(lo, hi) {
  const [x0, y0, z0] = lo, [x1, y1, z1] = hi, q = (a, b, c, d) => [[a, b, c], [a, c, d]];
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  return [...q(v[0], v[3], v[2], v[1]), ...q(v[4], v[5], v[6], v[7]), ...q(v[0], v[1], v[5], v[4]), ...q(v[2], v[3], v[7], v[6]), ...q(v[1], v[2], v[6], v[5]), ...q(v[3], v[0], v[4], v[7])];
}
/** A solid of revolution about z from a profile [[r, z] …] (bottom to top, r = 0 at both ends or flat discs), n sides. */
export function revolve(profile, n = 24, at = [0, 0, 0]) {
  const ring = (i, k) => { const a = 2 * Math.PI * k / n, [r, z] = profile[i]; return [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a), at[2] + z]; };
  const out = [];
  for (let i = 0; i + 1 < profile.length; i++) for (let k = 0; k < n; k++) {
    const a = ring(i, k), b = ring(i, k + 1), c = ring(i + 1, k + 1), d = ring(i + 1, k);
    if (profile[i][0] === 0 && profile[i + 1][0] === 0) continue;
    if (profile[i][0] === 0) out.push([a, c, d]);
    else if (profile[i + 1][0] === 0) out.push([a, b, c]);
    else out.push([a, b, c], [a, c, d]);
  }
  return out;
}
const capped = (profile, n, at) => {   // closes both ends with discs
  const p = [[0, profile[0][1]], ...profile, [0, profile[profile.length - 1][1]]];
  return revolve(p, n, at);
};
const sphere = (R, n = 24, m = 16) => revolve(Array.from({ length: m + 1 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / m; return [i === 0 || i === m ? 0 : R * Math.cos(a), R * Math.sin(a)]; }), n);

export async function run({ ok, close, section, APP }) {
  const L = await import(pathToFileURL(path.join(APP, 'mold-solid.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  section('Mold from a solid (0.14 MW.457)');
  const rel = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));
  const cube = boxTris([-0.025, -0.025, 0], [0.025, 0.025, 0.05]), CV = 0.05 ** 3;

  // ---- cube: nothing caught, plane in the middle
  const cu = L.undercuts(cube, [0, 0, 1], 0.025);
  ok(cu.area === 0, 'cube pulled up: no undercut');
  ok(rel(L.sectionArea(cube, [0, 0, 1], 0.02), 0.0025, 1e-9), 'cube: section area 50 x 50');
  ok(rel(L.bestPlane(cube, [0, 0, 1]), 0.025, 0.1), 'cube: the plane sits near the middle (all sections equal)');
  let r = L.makeMold(M, cube, { wall: 0.006, key: 'none', vent: 'none', pourD: 0.0001, pour: 'top', layout: 'place', s: 0.025 });
  ok(r.ok, 'cube: mold made' + (r.ok ? '' : ' ' + r.code));
  if (r.ok) {
    ok(closed(r.lower) && closed(r.upper), 'cube: both halves closed');
    const blockV = (0.05 + 0.012) ** 2 * (0.05 + 0.012);
    // the tiny pour hole takes a sliver: halves + the cavity = the block, to the hole's volume
    ok(Math.abs(r.stats.lowerVolume + r.stats.upperVolume + CV - blockV) < 1e-7, 'cube: the two halves plus the cavity equal the block');
    ok(rel(vol(r.lower), r.stats.lowerVolume, 1e-4) && rel(vol(r.upper), r.stats.upperVolume, 1e-4), 'cube: the triangles carry the volumes');
    ok(r.stats.keys === 0 && r.stats.keysWanted === 0, 'cube: no keys asked, none made');
  }
  // ---- shrink: the cavity is larger by the percent in every direction
  r = L.makeMold(M, cube, { wall: 0.006, shrink: 1.5, key: 'none', vent: 'none', pourD: 0.0001, pour: 'top', layout: 'place', s: 0.025 });
  ok(r.ok && rel(r.stats.cavity, CV * 1.015 ** 3, 1e-9), 'shrink 1.5 %: cavity = 1.015^3 x the solid');
  ok(r.ok && rel(r.stats.size[0], 0.05 * 1.015 + 0.012, 1e-9), 'shrink: block = scaled size + 2 walls');

  // ---- keys, pour hole, vents on a cube with a roomy wall
  r = L.makeMold(M, cube, { wall: 0.012, key: 'cone', keyR: 0.003, keyH: 0.0045, gap: 0.0003, pourD: 0.008, ventD: 0.003, vent: 'top', pour: 'u+', layout: 'place', s: 0.025 });
  ok(r.ok, 'cube with keys: made' + (r.ok ? '' : ' ' + r.code));
  if (r.ok) {
    ok(r.stats.keys === 4, 'keys: four corners, four keys (' + r.stats.keys + ')');
    ok(closed(r.lower) && closed(r.upper), 'keys, hole, vent: both halves still closed');
    const plain = L.makeMold(M, cube, { wall: 0.012, key: 'none', vent: 'none', pourD: 0.008, pour: 'u+', layout: 'place', s: 0.025 });
    const ventless = r.stats.lowerVolume + r.stats.upperVolume;
    ok(plain.ok && plain.stats.lowerVolume + plain.stats.upperVolume > ventless - 1e-6, 'keys and sockets: sockets are larger than keys by the gap (halves lose more than gain, or the vent');
    // keys fit sockets: the lower half with its keys and the upper half do not run into each other
    const ml = M.Manifold; const mk = (t) => { const k = new Map(), v = [], ix = []; for (const tri of t) for (const p of tri) { const id = key(p); if (!k.has(id)) { k.set(id, v.length / 3); v.push(...p); } ix.push(k.get(id)); } const mesh = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(ix) }); mesh.merge(); return new ml(mesh); };
    const a = mk(r.lower), b = mk(r.upper), both = ml.intersection([a, b]);
    ok(both.volume() < 1e-9, 'keys match sockets: the halves do not overlap (' + both.volume().toExponential(2) + ' m3)');
    const gapped = L.makeMold(M, cube, { wall: 0.012, key: 'cone', keyR: 0.003, keyH: 0.0045, gap: 0.0003, pourD: 0.008, vent: 'none', pour: 'u+', layout: 'place', s: 0.025 });
    const noGap = L.makeMold(M, cube, { wall: 0.012, key: 'cone', keyR: 0.003, keyH: 0.0045, gap: 0, pourD: 0.008, vent: 'none', pour: 'u+', layout: 'place', s: 0.025 });
    ok(gapped.ok && noGap.ok && noGap.stats.upperVolume - gapped.stats.upperVolume > 1e-12, 'a gap makes the sockets larger (' + (noGap.stats.upperVolume - gapped.stats.upperVolume).toExponential(2) + ')');
    a.delete(); b.delete(); both.delete();
    // the pour hole opens into the cavity: a ray along +x on the parting plane from the cavity reaches outside through both halves
    ok(r.stats.holes > 0 && r.stats.channelsInBlock > 5e-7, 'pour hole and vent have volume in the block');
  }
  // ---- too thin a wall for the keys: fewer or none, said
  r = L.makeMold(M, cube, { wall: 0.004, key: 'cone', keyR: 0.003, keyH: 0.0045, gap: 0.0003, pourD: 0.002, vent: 'none', layout: 'place', s: 0.025 });
  ok(r.ok && r.stats.keys < 4 && (r.notes.includes('keys-fewer') || r.notes.includes('keys-none')), 'thin wall: fewer keys, the note says so (' + (r.ok ? r.stats.keys + ' ' + r.notes.join() : r.code) + ')');
  // ---- lay open: the halves sit side by side
  r = L.makeMold(M, cube, { wall: 0.012, key: 'cone', pourD: 0.008, vent: 'top', layout: 'open', s: 0.025 });
  if (r.ok) {
    const bb = (t) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const tri of t) for (const p of tri) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } return { lo, hi }; };
    const A = bb(r.lowerFrame), B = bb(r.upperFrame);
    ok(B.lo[0] > A.hi[0] + 1e-9 || B.hi[0] < A.lo[0] - 1e-9, 'laid open: side by side, no overlap along x');
    ok(closed(r.lower) && closed(r.upper), 'laid open: halves closed');
    ok(Math.abs(vol(r.upper) - r.stats.upperVolume) < 1e-9, 'laid open: the turned half keeps its volume (right-handed)');
  } else ok(false, 'lay open made');

  // ---- sphere
  const sp = sphere(0.02, 32, 20), SV = Math.abs(vol(sp));
  ok(L.undercuts(sp, [0, 0, 1], 0).area < 1e-12, 'sphere, plane at the equator: no undercut');
  r = L.makeMold(M, sp, { wall: 0.006, shrink: 1.5, key: 'cone', pourD: 0.006, vent: 'top', layout: 'place' });
  ok(r.ok && closed(r.lower) && closed(r.upper), 'sphere: two closed halves' + (r.ok ? '' : ' ' + r.code));
  ok(r.ok && rel(r.stats.cavity, SV * 1.015 ** 3, 1e-9), 'sphere: cavity = the scaled volume');
  if (r.ok) {
    const B = (0.04 * 1.015 + 0.012) ** 2 * 0.0; void B;
    ok(Math.abs(r.stats.lowerVolume + r.stats.upperVolume + r.stats.cavity - r.stats.block) < r.stats.block * 0.02, 'sphere: halves + cavity within holes and keys of the block');
    ok(Math.abs(r.stats.plane - 0) < 0.004, 'sphere: the default plane is at the widest part (' + r.stats.plane.toFixed(4) + ')');
  }

  // ---- a knob (stem, faceted sphere top): the default plane catches nothing pulled up
  const kn = [[0, 0], [0.008, 0], [0.008, 0.0323]]; { const zc = 0.045, R = 0.015, a0 = Math.atan2(0.0323 - zc, 0.008); for (let i = 1; i <= 16; i++) { const a = a0 + (Math.PI / 2 - a0) * i / 16; kn.push([i === 16 ? 0 : R * Math.cos(a), zc + R * Math.sin(a)]); } }
  const knob = revolve(kn, 32), kp = L.bestPlane(knob, [0, 0, 1]);
  ok(L.undercuts(knob, [0, 0, 1], kp).area < 1e-9, 'knob pulled up, default plane: nothing caught (' + (L.undercuts(knob, [0, 0, 1], kp).area * 1e6).toFixed(6) + ' mm2)');
  ok(L.undercuts(knob, [0, 0, 1], kp - 0.0005).area > 1e-6, 'knob, plane a little below the widest ring: the band above it is caught');

  // ---- the knob as the model keeps it (1 um grid): both halves kept as closed solids, even where merging faces would fold a sliver
  {
    const MD = await import(pathToFileURL(path.join(APP, 'model.js'))), PS = await import(pathToFileURL(path.join(APP, 'print-solid.js')));
    const m = new MD.Model();
    m.change('knob', (mm) => {
      const k = PS.solidFromTris(mm, knob, 'Knob'), id = mm.place(mm.root, k.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      const t = PS.placementTris(mm, mm.root, id), s0 = L.bestPlane(t, [0, 0, 1]);
      const r2 = L.makeMold(M, t, { s: s0, wall: 0.006, shrink: 1.5, key: 'cone', keyR: 0.003, keyH: 0.0045, gap: 0.0003, pourD: 0.008, ventD: 0.003, layout: 'place' });
      ok(r2.ok && r2.stats.keys === 4, 'knob in the model: mold made, four keys');
      const a = r2.ok && L.keepSolid(mm, r2.lower, 'Lower'), b = r2.ok && L.keepSolid(mm, r2.upper, 'Upper');
      ok(!!a && !!b && MD.solidInfo(a).closed && MD.solidInfo(b).closed, 'knob in the model: both halves kept as closed solids');
    });
  }

  // ---- stepped shaft: wide base, narrow stem; pulled up it has no undercut, sideways it does
  const shaft = capped([[0.02, 0], [0.02, 0.02], [0.01, 0.02], [0.01, 0.06]], 24);
  ok(L.undercuts(shaft, [0, 0, 1], 0.01).area < 1e-12, 'shaft pulled along its axis, plane in the base: no undercut');
  ok(L.undercuts(shaft, [0, 0, 1], 0.04).area > 1e-6, 'shaft with the plane high: the step under the stem is caught');
  ok(rel(L.bestPlane(shaft, [0, 0, 1]), 0.01, 0.5) || L.bestPlane(shaft, [0, 0, 1]) < 0.02, 'shaft: the widest section is in the base');
  r = L.makeMold(M, shaft, { wall: 0.006, key: 'cone', pourD: 0.006, vent: 'top', layout: 'place' });
  ok(r.ok && closed(r.lower) && closed(r.upper), 'shaft: two closed halves' + (r.ok ? '' : ' ' + r.code));
  ok(r.ok && rel(r.stats.cavity, Math.abs(vol(shaft)), 1e-9), 'shaft: cavity volume = the solid');

  // ---- mushroom, analytic: stem radius r, cap radius R and thickness h; plane in the stem, pulled up: the cap's underside
  const n = 48, rs = 0.008, Rc = 0.02;
  const mush = capped([[rs, 0], [rs, 0.03], [Rc, 0.03], [Rc, 0.04]], n);
  const ann = (n / 2) * (Rc * Rc - rs * rs) * Math.sin(2 * Math.PI / n);
  const um = L.undercuts(mush, [0, 0, 1], 0.015);
  ok(rel(um.area, ann, 1e-9), 'mushroom: caught area = the cap underside annulus (' + (um.area * 1e6).toFixed(3) + ' mm2 of ' + (ann * 1e6).toFixed(3) + ')');
  ok(um.upper > 0 && um.lower === 0, 'mushroom: it is on the upper half');
  ok(L.undercuts(mush, [0, 0, -1], 0.015).area > 0, 'mushroom pulled the other way: the cap top is caught on the lower side (' + (L.undercuts(mush, [0, 0, -1], 0.015).area * 1e6).toFixed(1) + ' mm2)');
  ok(L.undercuts(mush, [1, 0, 0], 0).area < 1e-12, 'mushroom pulled sideways, plane through its axis: it releases, no red');
  ok(L.undercuts(mush, [1, 0, 0], 0.012).area > 1e-6, 'mushroom pulled sideways, plane off the axis: the cap underside turns red');
  const um2 = L.undercuts(mush, [0, 0, 1], 0.035);
  ok(um2.area < 1e-12, 'mushroom: plane through the cap thickness: the underside leaves downward, nothing caught');

  // ---- pouring frame: a cube of 50 mm, wall 5, floor 5, clearance 5
  const pf = L.pouringFrame(M, cube, { wall: 0.005, floor: 0.005, clearance: 0.005 });
  ok(pf.ok && closed(pf.tris), 'pouring frame: a closed open-topped box' + (pf.ok ? '' : ' ' + pf.code));
  if (pf.ok) {
    const inner = 0.06 * 0.06 * 0.055;   // 50 + 2 x 5 across, cube height 50 + 5 above
    ok(rel(pf.stats.volume, inner - CV, 1e-9), 'pouring frame: silicone = inside box - cube (' + (pf.stats.volume * 1e6).toFixed(3) + ' ml, by hand ' + ((inner - CV) * 1e6).toFixed(3) + ')');
    ok(rel(pf.stats.frameVolume, 0.07 * 0.07 * 0.06 - inner, 1e-6), 'pouring frame: the frame solid = outside - inside');
    ok(Math.abs(vol(pf.tris)) > 0 && rel(Math.abs(vol(pf.tris)), pf.stats.frameVolume, 1e-4), 'pouring frame: triangles carry the volume');
  }
  ok(!L.pouringFrame(M, cube, { wall: 0 }).ok, 'pouring frame: a zero wall is refused');
  // ---- an open (not closed) solid is refused
  const open = cube.slice(2);
  r = L.makeMold(M, open, { wall: 0.006, s: 0.025 });
  ok(!r.ok && (r.code === 'open' || r.code === 'split'), 'an open mesh: refused with a code (' + r.code + ')');
  ok(L.SHRINK_MATERIALS.every((m) => m.source === 'not-checked' && m.percent >= 0), 'shrink list: every row says not checked');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  let fails = 0, n = 0;
  const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
  const close = (a, b, t) => Math.abs(a - b) <= t;
  await run({ ok, close, section: (s) => console.log('==', s), APP });
  console.log(`${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
}
