#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test.mjs — the gate of KRN.1 phase 4 (docs/0.12-KERNEL-SPEC.md § 4): the K.1 parts built through the ENGINE (lib/kernel-smlib,
 * the contract's calls: primitive, boolean, feature, measure, tessellate, faces, edges, exportSolid, importSolid, dispose), never
 * through SMLib's own API, against closed-form volumes derived here.
 *
 *   node tools/kernel-smlib/test.mjs [case …] [--json] [--list]      (groups: handover, roundtrip, contract, phase3)
 *   SMLIB_MODULE=<smlib.mjs>   which build (default: public_html/assets/vendor/smlib/current, the copy that ships)
 *
 * One case at a time, each timed (wall clock of building the part; measuring and the checks are timed apart). For every part:
 *   volume against the closed form (the line each part must hold is in its row: 1e-7 relative for this gate; the brief's own
 *   lines, 1e-9 for the Boolean parts and 1e-8 for the fillet and shell parts, are printed beside it and judged too);
 *   a closed manifold: the kernel says so AND the topology read back says so (every edge used exactly once each way, every loop
 *   closed, Euler–Poincaré with the stated genus);
 *   a watertight tessellation (every mesh edge used once each way; its volume within 2 % of the exact one at the default 0.05 mm);
 *   the face names the part must carry; no handle left after dispose (counted in the module).
 * Nothing is special-cased and no tolerance is loosened: a case that fails is printed as failed with its measured number and the
 * kernel's own error. Exit code 1 when any case fails.
 */
import { create, modulePath } from './engine-node.mjs';
import { createSmlibEngine } from '../../lib/kernel-smlib/index.js';
import { pathToFileURL } from 'node:url';
import * as CV from '../../lib/kernel-smlib/curves.js';
import { immaterialEdges, ccBrep, ccCurve, ccSurface, Refused } from '../../lib/kernel-smlib/convert.js';
import * as N from '../../lib/nurbs/index.js';
import * as KRN from '../../lib/kernel/index.js';
import { createNurbsEngine } from '../../lib/kernel/engine-nurbs.js';

const PI = Math.PI;
const args = process.argv.slice(2), want = args.filter((a) => !a.startsWith('--')), asJson = args.includes('--json');
const GATE = 1e-7;

const E = create({ nurbs: N });

// ------------------------------------------------------------------------------------------------ building blocks

const made = [];
const keep = (r) => { made.push(r.solid); return r.solid; };
const box = (x, y, z, dx, dy, dz, name) => keep(E.primitive('box', { corner: [x, y, z], size: [dx, dy, dz], name }, { measure: false }));
const cyl = (x, y, z, r, h, axis, name) => keep(E.primitive('cylinder', { base: [x, y, z], axis: axis || [0, 0, 1], radius: r, height: h, name }, { measure: false }));
const bool = (a, b, op) => keep(E.boolean(a, b, op, { measure: false }));
const feat = (name, s, a) => keep(E.feature(name, s, a, { measure: false }));

function plate() {
  let p = box(0, 0, 0, 100, 60, 10, 'plate'), i = 0;
  for (const hx of [20, 80]) for (const hy of [15, 45]) p = bool(p, cyl(hx, hy, -5, 4, 20, null, 'hole' + i++), 'subtract');
  return p;
}
const PLATE = 100 * 60 * 10 - 4 * PI * 4 * 4 * 10;
/* Two rounded edges that meet at a corner whose third edge stays sharp (a mitre). Each round removes, along its edge, the part of
 * the r × r corner square outside the quarter disc: area r² (1 − π/4). At the corner the two removed regions overlap and the overlap
 * was subtracted twice. With u, v, w the distances from the three faces, measured from the far side of the corner cube, the overlap
 * is { u, v > √(r² − w²) }: ∫₀ʳ (r − √(r² − w²))² dw = r³ − 2r · πr²/4 + r³ − r³/3 = r³ (5/3 − π/2), added back once per corner. */
const MITRE = 5 / 3 - PI / 2;
const ROUND = 1 - PI / 4;                 // the corner square less its quarter disc, per r²

const TOP4 = ['b.ymin|b.zmax', 'b.xmax|b.zmax', 'b.ymax|b.zmax', 'b.xmin|b.zmax'];
const names = (s) => E.faces(s).faces.map((f) => f.name);
const has = (s, list) => { const n = new Set(names(s)); return list.filter((x) => !n.has(x)); };

// ------------------------------------------------------------------------------------------------ the cases

const CASES = [
  // --- the Boolean parts (brief: 1e-9)
  { name: 'plate', line: 1e-9, expect: PLATE, note: '100 × 60 × 10 box − 4 through holes d8',
    make: plate, genus: 4,
    names: ['plate.zmin', 'plate.zmax', 'plate.xmin', 'plate.xmax', 'plate.ymin', 'plate.ymax', 'hole0.side', 'hole1.side', 'hole2.side', 'hole3.side'] },
  { name: 'bracket', line: 1e-9, expect: 60 * 40 * 10 + 10 * 40 * 40 - PI * 25 * 10, note: 'an L of two boxes sharing faces, + a d10 cross hole',
    make: () => bool(bool(box(0, 0, 0, 60, 40, 10, 'base'), box(0, 0, 0, 10, 40, 50, 'wall'), 'union'), cyl(-5, 20, 30, 5, 20, [1, 0, 0], 'bore'), 'subtract'), genus: 1,
    names: ['base.zmin', 'base.zmax', 'base.xmax', 'wall.zmax', 'wall.xmax', 'bore.side'] },
  { name: 'bracket-touch', line: 1e-9, expect: 60 * 40 * 10 + 20 * 20 * 30, note: 'a box standing on another\'s top face (coplanar union)',
    make: () => bool(box(0, 0, 0, 60, 40, 10, 'base'), box(10, 10, 10, 20, 20, 30, 'post'), 'union'), genus: 0,
    names: ['base.zmax', 'post.zmax', 'post.xmin', 'post.xmax', 'post.ymin', 'post.ymax'], gone: ['post.zmin'] },
  { name: 'shaft', line: 1e-9, expect: PI * 400 * 10 + PI * 100 * 60, note: 'a flange r20 × 10 + a shaft r10 × 60 on its face',
    make: () => bool(cyl(0, 0, 0, 20, 10, null, 'flange'), cyl(0, 0, 10, 10, 60, null, 'shaft'), 'union'), genus: 0,
    names: ['flange.side', 'flange.start', 'flange.end', 'shaft.side', 'shaft.end'], gone: ['shaft.start'] },
  // two equal cylinders of radius r crossing at right angles share the Steinmetz solid, 16 r³ / 3
  { name: 'tee', line: 1e-7, expect: 2 * PI * 100 * 100 - 16 / 3 * 1000, note: 'two d20 cylinders crossing (Steinmetz); equal radii: the two intersection curves are ellipses',
    make: () => bool(cyl(0, 0, -50, 10, 100, null, 'up'), cyl(-50, 0, 0, 10, 100, [1, 0, 0], 'across'), 'union'), genus: 0,
    names: ['up.side', 'up.start', 'up.end', 'across.side', 'across.start', 'across.end'] },
  { name: 'flush-pocket', line: 1e-9, expect: 125000 - 30 * 30 * 10, note: 'a pocket flush with the top face (coplanar subtract)',
    make: () => bool(box(0, 0, 0, 50, 50, 50, 'block'), box(10, 10, 40, 30, 30, 10, 'pocket'), 'subtract'), genus: 0,
    names: ['block.zmax', 'pocket.zmin', 'pocket.xmin', 'pocket.xmax', 'pocket.ymin', 'pocket.ymax'], gone: ['pocket.zmax'] },
  { name: 'holes-100', line: 1e-9, expect: 200 * 200 * 10 - 100 * PI * 4 * 10, note: '100 holes d4, one Boolean each (the brief: under 5 s)', seconds: 5,
    make: () => { let p = box(0, 0, 0, 200, 200, 10, 'plate'); for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) p = keep(E.boolean(p, cyl(10 + 20 * i, 10 + 20 * j, -5, 2, 20, null, 'h' + (i * 10 + j)), 'subtract', { measure: false, consume: true })); return p; },
    genus: 100, names: ['plate.zmin', 'plate.zmax', 'h0.side', 'h57.side', 'h99.side'] },
  // --- the phase 4 parts (brief: 1e-8)
  { name: 'fillet-1', line: 1e-8, expect: 125000 - 50 * 25 * ROUND, note: 'one edge of a 50 cube, r5',
    make: () => feat('fillet', box(0, 0, 0, 50, 50, 50, 'b'), { edges: [{ faces: ['b.ymin', 'b.zmin'] }], radius: 5, name: 'r' }), genus: 0,
    names: ['b.xmin', 'b.xmax', 'b.ymin', 'b.ymax', 'b.zmin', 'b.zmax', 'r.fillet:b.ymin|b.zmin'], faces: 7 },
  // the flat between the two contact lines of a ball of radius 5 on a 90° edge: 5 back on each face, a 5 × 5 right triangle
  { name: 'chamfer-1', line: 1e-8, expect: 125000 - 50 * 12.5, note: 'one edge, chamfer 5 (5 back on each face)',
    make: () => feat('chamfer', box(0, 0, 0, 50, 50, 50, 'b'), { edges: [{ at: [25, 0, 0] }], distance: 5, name: 'c' }), genus: 0,
    names: ['b.xmin', 'b.xmax', 'b.ymin', 'b.ymax', 'b.zmin', 'b.zmax', 'c.chamfer:b.ymin|b.zmin'], faces: 7 },
  { name: 'fillet-top4', line: 1e-8, expect: 125000 - 4 * 50 * 25 * ROUND + 4 * 125 * MITRE, note: 'the four top edges r5 in one call, the upright edges sharp (mitred corners)',
    make: () => feat('fillet', box(0, 0, 0, 50, 50, 50, 'b'), { edges: TOP4, radius: 5, name: 'r' }), genus: 0, method: 'approximate',
    names: ['b.zmax', 'r.fillet:b.ymin|b.zmax', 'r.fillet:b.xmax|b.zmax', 'r.fillet:b.ymax|b.zmax', 'r.fillet:b.xmin|b.zmax'], faces: 10 },
  { name: 'fillet-plate-hole', line: 1e-8, expect: PLATE - (2 * 100 + 2 * 60) * 4 * ROUND + 4 * 8 * MITRE, note: 'the plate\'s four top outer edges r2, after the holes',
    make: () => feat('fillet', plate(), { edges: ['plate.xmin|plate.zmax', 'plate.xmax|plate.zmax', 'plate.ymin|plate.zmax', 'plate.ymax|plate.zmax'], radius: 2, name: 'r' }), genus: 4, method: 'approximate',
    names: ['plate.zmax', 'hole0.side', 'hole3.side', 'r.fillet:plate.ymin|plate.zmax', 'r.fillet:plate.xmax|plate.zmax'] },
  // three rounds at one corner (a rolling ball): each edge loses r² (1 − π/4) along its 45 mm clear of the corner cube; the corner
  // cube of side r keeps one octant of the ball, so it loses r³ (1 − π/6)
  { name: 'corner-3', line: 1e-8, expect: 125000 - (3 * 45 * 25 * ROUND + 125 * (1 - PI / 6)), note: 'three edges at one corner r5 (a spherical corner blend)',
    make: () => feat('fillet', box(0, 0, 0, 50, 50, 50, 'b'), { edges: [{ faces: ['b.ymin', 'b.zmax'] }, { faces: ['b.xmin', 'b.zmax'] }, { faces: ['b.xmin', 'b.ymin'] }], radius: 5, name: 'r' }), genus: 0,
    names: ['r.fillet:b.ymin|b.zmax', 'r.fillet:b.xmin|b.zmax', 'r.fillet:b.xmin|b.ymin', 'r.corner:b.xmin|b.ymin|b.zmax'], faces: 10, kinds: { sphere: 1 } },
  // a concave round where a boss meets a plate: the fill has the section r² (1 − π/4), whose centroid lies r (5/6 − π/4) / (1 − π/4)
  // out from the boss's wall (the r × r square less the quarter disc about its far corner), and Pappus turns it once round
  { name: 'boss-fillet', line: 1e-8, expect: 100 * 60 * 10 + PI * 100 * 20 + 4 * ROUND * 2 * PI * (10 + 2 * (5 / 6 - PI / 4) / ROUND), note: 'a boss r10 on a plate, the concave edge r2 (Pappus)',
    make: () => feat('fillet', bool(box(0, 0, 0, 100, 60, 10, 'plate'), cyl(50, 30, 10, 10, 20, null, 'boss'), 'union'), { edges: [{ faces: ['boss.side', 'plate.zmax'] }], radius: 2, name: 'r' }), genus: 0,
    names: ['plate.zmax', 'boss.side', 'boss.end', 'r.fillet:boss.side|plate.zmax'], kinds: { torus: 1 } },
  { name: 'shell', line: 1e-8, expect: 50 * 50 * 30 - 46 * 46 * 28, note: 'a 50 × 50 × 30 box, top open, walls 2 inward',
    make: () => feat('shell', box(0, 0, 0, 50, 50, 30, 'b'), { open: ['b.zmax'], thickness: 2, name: 's' }), genus: 0,
    names: ['b.zmin', 'b.xmin', 'b.xmax', 'b.ymin', 'b.ymax', 's.inner:b.zmin', 's.inner:b.xmin', 's.inner:b.xmax', 's.inner:b.ymin', 's.inner:b.ymax', 's.rim:b.zmax'], gone: ['b.zmax'], faces: 11 },
  // outside: the box with its top edges rounded r5. Inside: that solid 2 further in (46 × 46 × 26 from z = 2 to 28, rounds r3), plus
  // the slab under the opened top face, whose flat is 40 × 40 after the rounds
  { name: 'shell-filleted', line: 1e-8, note: 'top edges r5, then shelled open at the top, walls 2',
    expect: (75000 - 4 * 50 * 25 * ROUND + 4 * 125 * MITRE) - (46 * 46 * 26 - 4 * 46 * 9 * ROUND + 4 * 27 * MITRE + 40 * 40 * 2),
    make: () => feat('shell', feat('fillet', box(0, 0, 0, 50, 50, 30, 'b'), { edges: TOP4, radius: 5, name: 'r' }), { open: ['b.zmax'], thickness: 2, name: 's' }), genus: 0, method: 'approximate',
    names: ['b.zmin', 'r.fillet:b.ymin|b.zmax', 's.inner:b.zmin', 's.inner:r.fillet:b.ymin|b.zmax', 's.inner:b.xmin'], gone: ['b.zmax'] },
  // --- made from curves
  // a profile of area A moved along a path keeps A square to the path: straight pieces hold A · length, and a bend about an axis in
  // the profile's plane holds A · (arc length of the profile's centroid) (Pappus); a circle's centroid is on the path
  { name: 'sweep', line: 1e-8, expect: PI * 9 * (20 + 10 * PI / 2 + 20), note: 'a circle r3 along line 20, a quarter bend R10, line 20',
    make: () => feat('sweep', null, { name: 'pipe', profile: [CV.circle([0, 0, 0], [0, 0, 1], 3)],
      path: [CV.line([0, 0, 0], [0, 0, 20]), CV.arc([10, 0, 20], [-1, 0, 0], [0, 0, 1], 10, 0, PI / 2), CV.line([10, 0, 30], [30, 0, 30])] }), genus: 0,
    names: ['pipe.start', 'pipe.end'], kinds: { torus: 1, cylinder: 2 } },
  // a ruled loft between two parallel, centred squares is a frustum of a pyramid: h (A₁ + A₂ + √(A₁ A₂)) / 3
  { name: 'loft', line: 1e-8, expect: 30 * (1600 + 400 + 800) / 3, note: 'a ruled loft from a 40 square to a 20 square 30 above (a pyramid\'s frustum)',
    make: () => feat('loft', null, { name: 'hopper', sections: [CV.rectangle([-20, -20, 0], [1, 0, 0], [0, 1, 0], 40, 40), CV.rectangle([-10, -10, 30], [1, 0, 0], [0, 1, 0], 20, 20)], degree: 1 }), genus: 0,
    names: ['hopper.start', 'hopper.end', 'hopper.side:0', 'hopper.side:1', 'hopper.side:2', 'hopper.side:3'], faces: 6 },
  // a ruled loft between two coaxial circles is a cone's frustum: π h (r₁² + r₁ r₂ + r₂²) / 3
  { name: 'loft-round', line: 1e-8, expect: PI * 20 * (100 + 50 + 25) / 3, note: 'a ruled loft from a circle r10 to a circle r5 20 above (a cone\'s frustum)',
    make: () => feat('loft', null, { name: 'nozzle', sections: [[CV.circle([0, 0, 0], [0, 0, 1], 10)], [CV.circle([0, 0, 20], [0, 0, 1], 5)]], degree: 1 }), genus: 0,
    names: ['nozzle.start', 'nozzle.end', 'nozzle.side:0'] },
  { name: 'extrude', line: 1e-9, expect: (40 * 10 + 10 * 30) * 25, note: 'an L profile (six lines) extruded 25',
    make: () => feat('extrude', null, { name: 'ell', profile: CV.polyline([[0, 0, 0], [40, 0, 0], [40, 10, 0], [10, 10, 0], [10, 40, 0], [0, 40, 0]]), direction: [0, 0, 1], distance: 25 }), genus: 0,
    names: ['ell.start', 'ell.end', 'ell.side:0', 'ell.side:1', 'ell.side:2', 'ell.side:3', 'ell.side:4', 'ell.side:5'], faces: 8 },
  // a rectangle 10 … 20 from the axis, 15 high, turned all the way round: a tube, π (R² − r²) h
  { name: 'revolve', line: 1e-9, expect: PI * (400 - 100) * 15, note: 'a rectangle turned once round an axis (a tube)',
    make: () => feat('revolve', null, { name: 'ring', profile: CV.polyline([[10, 0, 0], [20, 0, 0], [20, 0, 15], [10, 0, 15]]), base: [0, 0, 0], axis: [0, 0, 1] }), genus: 1,
    names: ['ring.side:0', 'ring.side:1', 'ring.side:2', 'ring.side:3'], faces: 4, kinds: { cylinder: 2, plane: 2 } },
  { name: 'revolve-part', line: 1e-9, expect: PI * (400 - 100) * 15 / 4, note: 'the same rectangle turned a quarter turn (two end faces)',
    make: () => feat('revolve', null, { name: 'ring', profile: CV.polyline([[10, 0, 0], [20, 0, 0], [20, 0, 15], [10, 0, 15]]), base: [0, 0, 0], axis: [0, 0, 1], angle: PI / 2 }), genus: 0,
    names: ['ring.side:0', 'ring.side:1', 'ring.side:2', 'ring.side:3', 'ring.start', 'ring.end'], faces: 6 },
  // --- beyond the brief's list (`extra`: printed and counted apart; a failure here is reported, it does not fail the gate)
  // a stadium (two lines 40 apart joined by half circles r10), 12 high; its top rim rounded r3 from ONE picked edge with chain:
  // the straight parts lose r² (1 − π/4) per length; the two half turns lose that section turned once round at the section's
  // centroid, which lies r (5/6 − π/4) / (1 − π/4) in from the wall (Pappus)
  { name: 'fillet-chain', extra: true, line: 1e-8, note: 'a tangent chain picked from one edge: the whole top rim of a stadium, r3',
    expect: (40 * 20 + PI * 100) * 12 - 2 * 40 * 9 * ROUND - 2 * PI * (10 - 3 * (5 / 6 - PI / 4) / ROUND) * 9 * ROUND,
    make: () => feat('fillet', feat('extrude', null, { name: 'pad', direction: [0, 0, 1], distance: 12,
      profile: [CV.line([-20, -10, 0], [20, -10, 0]), CV.arc([20, 0, 0], [1, 0, 0], [0, 1, 0], 10, -PI / 2, PI / 2), CV.line([20, 10, 0], [-20, 10, 0]), CV.arc([-20, 0, 0], [1, 0, 0], [0, 1, 0], 10, PI / 2, 3 * PI / 2)] }),
      { edges: ['pad.end|pad.side:0'], chain: true, radius: 3, name: 'r' }), genus: 0, faces: 10, kinds: { torus: 2, cylinder: 4, plane: 4 },
    names: ['pad.start', 'pad.end', 'r.fillet:pad.end|pad.side:0', 'r.fillet:pad.end|pad.side:1', 'r.fillet:pad.end|pad.side:2', 'r.fillet:pad.end|pad.side:3'] },
  // a constant section moved along a path whose corner is mitred holds area × the length of the path its centroid runs along
  { name: 'sweep-mitre', extra: true, line: 1e-9, expect: 4 * 6 * (20 + 30), note: 'a 4 × 6 rectangle along an L (20 up, 30 across): a mitred corner',
    make: () => feat('sweep', null, { name: 'bar', profile: CV.rectangle([-2, -3, 0], [1, 0, 0], [0, 1, 0], 4, 6), path: [CV.line([0, 0, 0], [0, 0, 20]), CV.line([0, 0, 20], [30, 0, 20])] }), genus: 0,
    names: ['bar.start', 'bar.end'], faces: 8, kinds: { plane: 8 } },
  { name: 'sweep-free', extra: true, line: 1e-9, expect: PI * 9 * 30, note: 'a circle r3 along a free (spline) curve that happens to be straight, 30 long',
    make: () => feat('sweep', null, { name: 'rod', profile: [CV.circle([0, 0, 0], [0, 0, 1], 3)], path: [{ kind: 'nurbs', degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], cps: [[0, 0, 0], [0, 0, 10], [0, 0, 20], [0, 0, 30]] }] }), genus: 0,
    names: ['rod.start', 'rod.end'], faces: 3, kinds: { cylinder: 1, plane: 2 } },
  // the curved primitives against their closed forms: what the kernel's own integral holds on them (see `accuracy` in the JSON rows)
  { name: 'sphere', extra: true, line: 1e-7, expect: 4 / 3 * PI * 1000, note: 'a sphere r10', make: () => keep(E.primitive('sphere', { center: [0, 0, 0], radius: 10, name: 's' }, { measure: false })), genus: 0, names: ['s.surface'], faces: 1 },
  { name: 'torus', extra: true, line: 1e-7, expect: 2 * PI * PI * 20 * 25, note: 'a torus R20 r5', make: () => keep(E.primitive('torus', { center: [0, 0, 0], axis: [0, 0, 1], major: 20, minor: 5, name: 't' }, { measure: false })), genus: 1, names: ['t.surface'], faces: 1 },
  { name: 'cone', extra: true, line: 1e-7, expect: PI * 100 * 20 / 3, note: 'a cone r10 h20 with its apex', make: () => keep(E.primitive('cone', { base: [0, 0, 0], axis: [1, 0, 0], radius: 10, radius2: 0, height: 20, name: 'k' }, { measure: false })), genus: 0, names: ['k.side', 'k.start'], faces: 2 },
  // two cylinders of unequal radii a > b crossing at right angles share ∫ 4 √(a² − y²) √(b² − y²) dy over |y| ≤ b: computed here
  // by Simpson's rule after y = b sin θ (a smooth integrand), independently of the kernel. The intersection curves are not conics.
  { name: 'tee-unequal', extra: true, line: 1e-7, note: 'cylinders d20 and d12 crossing: the intersection is not a conic (an independently computed number)', method: 'approximate',
    expect: (() => { const a = 10, b = 6, n = 20000; let sum = 0; for (let i = 0; i <= n; i++) { const th = -PI / 2 + PI * i / n, y = b * Math.sin(th); sum += 4 * Math.sqrt(a * a - y * y) * b * b * Math.cos(th) ** 2 * (i === 0 || i === n ? 1 : (i % 2 ? 4 : 2)); } return PI * 100 * 100 + PI * 36 * 100 - sum * (PI / n) / 3; })(),
    make: () => bool(cyl(0, 0, -50, 10, 100, null, 'up'), cyl(-50, 0, 0, 6, 100, [1, 0, 0], 'across'), 'union'), genus: 0,
    names: ['up.side', 'across.side', 'across.start', 'across.end'] },
  // outside: the box with ONE top edge rounded r5; inside: that solid 2 further in (46 × 46 × 26, one round r3) plus the slab under
  // the opened top face, whose flat is 46 × 43 after the round
  { name: 'shell-one-round', extra: true, line: 1e-8, note: 'one top edge r5, then shelled open at the top, walls 2',
    expect: (75000 - 50 * 25 * ROUND) - (46 * 46 * 26 - 46 * 9 * ROUND + 46 * 43 * 2),
    make: () => feat('shell', feat('fillet', box(0, 0, 0, 50, 50, 30, 'b'), { edges: ['b.ymin|b.zmax'], radius: 5, name: 'r' }), { open: ['b.zmax'], thickness: 2, name: 's' }), genus: 0,
    names: ['b.zmin', 's.inner:b.zmin', 's.inner:r.fillet:b.ymin|b.zmax'], gone: ['b.zmax'] },
];

// ------------------------------------------------------------------------------------------------ the checks

/** The topology read back, checked here (not by the kernel): every edge once each way, loops closed, Euler–Poincaré. */
function topologyCheck(t) {
  const use = new Int32Array(t.edges.length * 2); let loops = 0, open = 0;
  for (const f of t.faces) for (const loop of f.loops) {
    loops++;
    loop.forEach((ce, k) => {
      const e = t.edges[Math.abs(ce) - 1], nx = loop[(k + 1) % loop.length], en = t.edges[Math.abs(nx) - 1];
      use[(Math.abs(ce) - 1) * 2 + (ce > 0 ? 0 : 1)]++;
      if ((ce > 0 ? e.v[1] : e.v[0]) !== (nx > 0 ? en.v[0] : en.v[1])) open++;
    });
  }
  let bad = 0; for (let e = 0; e < t.edges.length; e++) if (use[e * 2] !== 1 || use[e * 2 + 1] !== 1) bad++;
  const euler = t.vertices.length - t.edges.length + t.faces.length - (loops - t.faces.length);
  return { badEdges: bad, openLoops: open, euler, outKnown: t.faces.every((f) => f.out === 1 || f.out === -1) };
}

/** Do the loops of the planar faces run counter-clockwise about the outward normal? (straight-edged loops only: the area vector
 *  of the outer loop + holes must point along the outward normal). Independent of the kernel's own bookkeeping. */
function planarLoopsCheck(t) {
  let checked = 0, wrong = 0;
  for (const f of t.faces) {
    if (f.s.kind !== 'plane' || !f.loops.every((l) => l.every((ce) => t.edges[Math.abs(ce) - 1].c && t.edges[Math.abs(ce) - 1].c.kind === 'line'))) continue;
    const a = [0, 0, 0];
    for (const loop of f.loops) {
      const pts = loop.map((ce) => t.vertices[ce > 0 ? t.edges[ce - 1].v[0] : t.edges[-ce - 1].v[1]]);
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a[0] += p[1] * q[2] - p[2] * q[1]; a[1] += p[2] * q[0] - p[0] * q[2]; a[2] += p[0] * q[1] - p[1] * q[0]; });
    }
    const n = f.s.n.map((x) => x * f.out); checked++;
    if (!(a[0] * n[0] + a[1] * n[1] + a[2] * n[2] > 0)) wrong++;
  }
  return { checked, wrong };
}

function runCase(c) {
  const row = { case: c.name, note: c.note, expect: c.expect, line: c.line, gate: GATE, problems: [] };
  const t0 = performance.now();
  let solid;
  try { solid = c.make(); } catch (e) {
    row.ms = performance.now() - t0; row.pass = false;
    row.error = { code: e.code || String(e), ...(e.vars || {}) };
    row.problems.push('build failed: ' + (e.code || e.message) + (e.vars && e.vars.cause ? ' (' + e.vars.cause + ', kernel status ' + ((e.vars.vars || {}).status || 0) + ' at ' + ((e.vars.vars || {}).where || '?') + ')' : ''));
    cleanup(row); return row;
  }
  row.ms = performance.now() - t0;
  try {
    // the engine's measure (cc-nurbs's exact line integrals over the kernel's topology where the solid allows it, `by: 'nurbs'`;
    // else SMLib's own integral, `by: 'kernel'`) is what the part is judged on; SMLib's own integral is always taken too and shown
    const t1 = performance.now(), m = E.measure(solid); row.measureMs = performance.now() - t1;
    const tk = performance.now(), mk = E.measure(solid, { by: 'kernel' }); row.kernelMs = performance.now() - tk;
    row.volume = m.volume; row.area = m.area; row.by = m.by; row.accuracy = mk.accuracy;
    row.kernelVolume = mk.volume; row.kernelErr = Math.abs(mk.volume - c.expect) / c.expect;
    row.err = Math.abs(m.volume - c.expect) / c.expect;
    if (!(row.err <= GATE)) row.problems.push('volume off by ' + row.err.toExponential(2) + ' (gate ' + GATE + ')');
    row.meetsBrief = row.err <= c.line;
    const topo = E.topology(solid), tc = topologyCheck(topo);
    row.faces = topo.faces.length; row.edges = topo.edges.length; row.vertices = topo.vertices.length;
    row.genus = 1 - tc.euler / 2;
    if (!topo.solid) row.problems.push('the kernel does not call it a manifold solid');
    if (tc.badEdges || tc.openLoops) row.problems.push('topology: ' + tc.badEdges + ' edges not used once each way, ' + tc.openLoops + ' open loop joints');
    if (!tc.outKnown) row.problems.push('a face with no outward side');
    if (c.genus !== undefined && row.genus !== c.genus) row.problems.push('genus ' + row.genus + ', expected ' + c.genus);
    const pl = planarLoopsCheck(topo); if (pl.wrong) row.problems.push(pl.wrong + ' of ' + pl.checked + ' planar faces have loops running the wrong way');
    if (c.faces !== undefined && row.faces !== c.faces) row.problems.push(row.faces + ' faces, expected ' + c.faces);
    const kinds = {}; for (const f of topo.faces) kinds[f.s.kind] = (kinds[f.s.kind] || 0) + 1;
    row.kinds = kinds;
    // a seam (one face on both sides, or between two pieces of one face) is no boundary of the solid: its curve does not count
    const idle = immaterialEdges(topo);
    const ek = {}; topo.edges.forEach((e, i) => { const k = idle.has(i) ? 'seam' : e.c.kind; ek[k] = (ek[k] || 0) + 1; });
    row.edgeKinds = ek;
    for (const k in c.kinds || {}) if ((kinds[k] || 0) !== c.kinds[k]) row.problems.push((kinds[k] || 0) + ' ' + k + ' faces, expected ' + c.kinds[k]);
    row.method = Object.keys(kinds).every((k) => ['plane', 'cylinder', 'cone', 'sphere', 'torus'].includes(k)) && Object.keys(ek).every((k) => ['line', 'circle', 'ellipse', 'seam'].includes(k)) ? 'exact' : 'approximate';
    // what each part is expected to be made of is stated in its row (c.method, 'exact' unless said): a part that turns out to hold
    // spline geometry where none was expected fails, and so does one expected to hold some that does not (the table must be true)
    if (row.method !== (c.method || 'exact')) row.problems.push('method ' + row.method + ', expected ' + (c.method || 'exact') + ' (faces ' + JSON.stringify(kinds) + ', edges ' + JSON.stringify(ek) + ')');
    const missing = has(solid, c.names || []); if (missing.length) row.problems.push('names missing: ' + missing.join(', '));
    const still = (c.gone || []).filter((x) => names(solid).includes(x)); if (still.length) row.problems.push('names that should be gone: ' + still.join(', '));
    const unnamed = topo.faces.filter((f) => !f.name).length; if (unnamed) row.problems.push(unnamed + ' faces without a name');
    row.names = names(solid);
    const t2 = performance.now(), mesh = E.tessellate(solid); row.tessMs = performance.now() - t2;
    row.triangles = mesh.triangles; row.watertight = mesh.closed; row.meshVolume = mesh.volume; row.meshErr = Math.abs(mesh.volume - c.expect) / c.expect;
    if (!mesh.closed) row.problems.push('tessellation not watertight: ' + mesh.openEdges + ' open edges, ' + mesh.flippedEdges + ' edges between triangles wound against each other');
    else if (!(row.meshErr < 0.02)) row.problems.push('mesh volume off by ' + (row.meshErr * 100).toFixed(2) + ' %');
    if (mesh.mesh.triFace.some((f) => f < 0 || f >= topo.faces.length)) row.problems.push('triangles with no face');
    if (c.seconds && row.ms > c.seconds * 1000) row.problems.push('took ' + (row.ms / 1000).toFixed(2) + ' s, the line is ' + c.seconds + ' s');
  } catch (e) { row.problems.push('check failed: ' + (e.code || e.message) + (e.vars ? ' ' + JSON.stringify(e.vars) : '')); }
  cleanup(row);
  row.pass = row.problems.length === 0;
  return row;
}
function cleanup(row) {
  for (const s of made.splice(0)) { try { E.dispose(s); } catch (e) { /* consumed by a Boolean, or gone with a crashed instance */ } }
  const live = E.loaded ? E.live() : { handles: 0, native: 0 };
  row.leaked = live.native;
  if (live.native !== 0 || live.handles !== 0) { row.problems.push('handles left after dispose: ' + live.native + ' in the module, ' + live.handles + ' in the engine'); E.dispose(); }
}

// ------------------------------------------------------------------------------------------------ the hand-over (step 6)

/* A solid made by OUR engine (lib/nurbs: exact faces, exact edges, topology in `brep`) goes into SMLib as exact data and comes
 * back: `nurbs → smlib` must hold the volume cc-nurbs measured in closed form (1e-7 here; the kernel's own integral is the limit),
 * every face must still be the analytic surface it was and carry its name, and `smlib → nurbs` must give back a cc-nurbs solid
 * with exact topology whose exact volume is the one it started with (1e-12). Nothing in between is tessellated. */
const S = N.solid;
const drilled = (a, hole) => { const c = S.cylinder(a.doc, hole); return S.boolean(null, c.doc, a.id, c.id, 'subtract'); };
const HANDOVER = [
  { name: 'box', make: () => S.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [50, 40, 30], name: 'box' }), kinds: { plane: 6 } },
  { name: 'cylinder', make: () => S.cylinder(N.doc.newDoc(), { base: [0, 0, 0], axis: [0, 0, 1], radius: 10, height: 30, name: 'cyl' }), kinds: { cylinder: 1, plane: 2 } },
  { name: 'cone', make: () => S.cone(N.doc.newDoc(), { base: [0, 0, 0], axis: [0, 0, 1], radius: 10, radius2: 0, height: 20, name: 'cone' }), kinds: { cone: 1, plane: 1 } },
  { name: 'frustum', make: () => S.cone(N.doc.newDoc(), { base: [0, 0, 0], axis: [1, 0, 0], radius: 10, radius2: 4, height: 20, name: 'fr' }), kinds: { cone: 1, plane: 2 } },
  { name: 'sphere', make: () => S.sphere(N.doc.newDoc(), { center: [1, 2, 3], radius: 10, name: 'ball' }), kinds: { sphere: 1 } },
  { name: 'plate', make: () => { let r = S.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [100, 60, 10], name: 'plate' }); for (const [x, y] of [[20, 15], [80, 15], [20, 45], [80, 45]]) r = drilled(r, { base: [x, y, -5], axis: [0, 0, 1], radius: 4, height: 20, name: 'hole' }); return r; },
    kinds: { plane: 6, cylinder: 4 }, expect: PLATE, then: 'fillet' },
  { name: 'drilled-ball', make: () => drilled(S.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 20, name: 'ball' }), { base: [0, 0, -30], axis: [0, 0, 1], radius: 5, height: 60, name: 'drill' }), kinds: { sphere: 1, cylinder: 1 } },
  { name: 'slant-hole', make: () => drilled(S.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [60, 60, 20], name: 'blk' }), { base: [20, 30, -10], axis: [0.3, 0, 1], radius: 6, height: 60, name: 'drill' }), kinds: { plane: 6, cylinder: 1 }, edgeKinds: { ellipse: 2 } },
];

function runHandover(c) {
  const row = { case: 'handover:' + c.name, problems: [] };
  const t0 = performance.now();
  try {
    const r = c.make(), sol = S.solid(r.doc, r.id), exact = S.measure(r.doc, r.id);
    if (!exact) throw new Error('the cc-nurbs solid has no exact topology: ' + S.exactWhy(r.doc, r.id));
    const ids = new Set(sol.faces), doc = { ...r.doc, items: r.doc.items.filter((i) => ids.has(i.id)), links: [], solids: [sol] };
    row.from = exact.volume;
    if (c.expect !== undefined && !(Math.abs(exact.volume - c.expect) / c.expect < 1e-12)) row.problems.push('the cc-nurbs solid itself is off its closed form');
    const data = { format: 'krn-solid', v: 1, engine: 'nurbs', name: c.name, 'krn.nurbs': { doc }, measured: { volume: exact.volume, area: exact.area, method: 'exact' } };
    const imp = E.importSolid(data); made.push(imp.solid);
    row.ms = performance.now() - t0;
    row.to = imp.volume; row.rel = imp.relDiff; row.via = imp.via; row.method = imp.method; row.trimTol = imp.trimTol; row.by = imp.measured.by;
    const mk = E.measure(imp.solid, { by: 'kernel' }); row.kernelTo = mk.volume; row.kernelRel = Math.abs(mk.volume - exact.volume) / exact.volume; row.accuracy = mk.accuracy;
    if (!(row.kernelRel <= GATE)) row.problems.push('SMLib\'s own integral of the handed-over solid differs by ' + row.kernelRel.toExponential(2));
    if (imp.via !== 'krn.nurbs') row.problems.push('crossed as ' + imp.via);
    if (!(imp.relDiff <= GATE)) row.problems.push('volume differs by ' + imp.relDiff.toExponential(2));
    if (imp.method !== 'exact') row.problems.push('the faces did not stay exact: ' + imp.method);
    const topo = E.topology(imp.solid), tc = topologyCheck(topo), kinds = {}, ek = {}, idle = immaterialEdges(topo);
    if (tc.badEdges || tc.openLoops || !topo.solid) row.problems.push('not a closed manifold after the hand-over');
    // pieces of one face (the kernel cuts a closed face at its seam) count once
    const whole = new Set(); topo.faces.forEach((f) => { const k = f.s.kind + '|' + f.name; if (!whole.has(k)) { whole.add(k); kinds[f.s.kind] = (kinds[f.s.kind] || 0) + 1; } });
    topo.edges.forEach((e, i) => { if (!idle.has(i)) ek[e.c.kind] = (ek[e.c.kind] || 0) + 1; });
    row.kinds = kinds; row.edgeKinds = ek;
    for (const k of new Set([...Object.keys(c.kinds), ...Object.keys(kinds)])) if ((kinds[k] || 0) !== (c.kinds[k] || 0)) row.problems.push((kinds[k] || 0) + ' ' + k + ' faces, expected ' + (c.kinds[k] || 0));
    for (const k in c.edgeKinds || {}) if ((ek[k] || 0) !== c.edgeKinds[k]) row.problems.push((ek[k] || 0) + ' ' + k + ' edges, expected ' + c.edgeKinds[k]);
    // names: every cc-nurbs face name must be on a face here
    const want = sol.faces.map((fid, k) => { const it = doc.items.find((i) => i.id === fid); return (it && it.name) || 'f' + k; });
    const count = new Map(); for (const n of want) count.set(n, (count.get(n) || 0) + 1);
    const expectNames = want.map((n, k) => (count.get(n) > 1 ? n + '.f' + k : n)), have = new Set(topo.faces.map((f) => f.name));
    const lost = expectNames.filter((n) => !have.has(n)); if (lost.length) row.problems.push('names lost: ' + lost.join(', '));
    row.names = [...have];
    // and back
    const back = E.exportSolid(imp.solid, { as: ['krn.nurbs'] });
    if (!back['krn.nurbs']) row.problems.push('does not go back to cc-nurbs: ' + ((back.notes || {})['krn.nurbs'] || '?'));
    else {
      const d2 = back['krn.nurbs'].doc, id2 = d2.solids[0].id, why = S.exactWhy(d2, id2), m2 = S.measure(d2, id2);
      if (why || !m2) row.problems.push('back in cc-nurbs without exact topology: ' + why);
      else { row.back = m2.volume; row.backRel = Math.abs(m2.volume - exact.volume) / exact.volume; if (!(row.backRel < 1e-12)) row.problems.push('back in cc-nurbs the volume differs by ' + row.backRel.toExponential(2)); }
      const backNames = new Set(d2.items.map((i) => i.name)), lost2 = expectNames.filter((n) => !backNames.has(n));
      if (lost2.length) row.problems.push('names lost on the way back: ' + lost2.join(', '));
    }
    if (c.then === 'fillet') {
      // work on the handed-over solid: the plate's four top outer edges r2, against the closed form of fillet-plate-hole
      const f = E.feature('fillet', imp.solid, { edges: ['plate.f0|plate.f1', 'plate.f0|plate.f2', 'plate.f0|plate.f3', 'plate.f0|plate.f4', 'plate.f0|plate.f5', 'plate.f1|plate.f2', 'plate.f1|plate.f3', 'plate.f1|plate.f4', 'plate.f1|plate.f5']
        .filter((k) => { const e = E.edges(imp.solid).edges.find((x) => x.key === k); return e && Math.abs(e.at[2] - 10) < 1e-9; }), radius: 2, name: 'r' });
      made.push(f.solid);
      const want2 = PLATE - (2 * 100 + 2 * 60) * 4 * ROUND + 4 * 8 * MITRE;
      row.thenErr = Math.abs(f.volume - want2) / want2; row.thenPicked = f.picked;
      if (f.picked !== 4) row.problems.push('picked ' + f.picked + ' edges on the handed-over plate, expected the 4 top outer ones');
      if (!(row.thenErr <= GATE)) row.problems.push('a fillet on the handed-over solid is off by ' + row.thenErr.toExponential(2));
    }
  } catch (e) { row.ms = row.ms || performance.now() - t0; row.problems.push('failed: ' + (e.code || e.message) + (e.vars ? ' ' + JSON.stringify(e.vars).slice(0, 300) : '')); }
  cleanup(row);
  row.pass = row.problems.length === 0;
  return row;
}

/* The same through this engine's own format ('krn.smlib': the topology with every surface and curve record), for parts cc-nurbs
 * cannot hold (a corner blend's sphere patch, a torus, spline edges): export, import, compare. */
const ROUNDTRIP = [
  { name: 'corner-3', make: () => CASES.find((c) => c.name === 'corner-3').make() },
  { name: 'boss-fillet', make: () => CASES.find((c) => c.name === 'boss-fillet').make() },
  { name: 'fillet-top4', make: () => CASES.find((c) => c.name === 'fillet-top4').make(), method: 'approximate' },
  { name: 'tee', make: () => CASES.find((c) => c.name === 'tee').make() },
  { name: 'shell', make: () => CASES.find((c) => c.name === 'shell').make() },
];
function runRoundtrip(c) {
  const row = { case: 'roundtrip:' + c.name, problems: [] };
  const t0 = performance.now();
  try {
    const s = c.make(), data = E.exportSolid(s, { as: ['krn.smlib'] });
    const imp = E.importSolid(JSON.parse(JSON.stringify(data))); made.push(imp.solid);
    row.ms = performance.now() - t0; row.from = data.measured.volume; row.to = imp.volume; row.rel = imp.relDiff; row.method = imp.method; row.via = imp.via; row.trimTol = imp.trimTol; row.by = imp.measured.by;
    const k0 = E.measure(s, { by: 'kernel' }).volume, k1 = E.measure(imp.solid, { by: 'kernel' }).volume; row.kernelRel = Math.abs(k1 - k0) / k0;
    if (!(imp.relDiff <= GATE)) row.problems.push('volume differs by ' + imp.relDiff.toExponential(2));
    if (imp.method !== (c.method || 'exact')) row.problems.push('method ' + imp.method + ', expected ' + (c.method || 'exact'));
    const before = new Set(E.topology(s).faces.map((f) => f.name)), after = new Set(E.topology(imp.solid).faces.map((f) => f.name));
    const lost = [...before].filter((n) => !after.has(n)), added = [...after].filter((n) => !before.has(n));
    if (lost.length || added.length) row.problems.push('names changed: lost ' + lost.join(', ') + ' added ' + added.join(', '));
    const tc = topologyCheck(E.topology(imp.solid)); if (tc.badEdges || tc.openLoops) row.problems.push('not a closed manifold after the round trip');
  } catch (e) { row.ms = row.ms || performance.now() - t0; row.problems.push('failed: ' + (e.code || e.message) + (e.vars ? ' ' + JSON.stringify(e.vars).slice(0, 300) : '')); }
  cleanup(row);
  row.pass = row.problems.length === 0;
  return row;
}

// ------------------------------------------------------------------------------------------------ phase 3: the hand-over gaps

/* KRN.1 phase 3: what did NOT cross between the two exact engines before — spline (fitted) edges and free-form faces from SMLib
 * to cc-nurbs, formula (ssi) edges, B-spline edges and free-form faces from cc-nurbs to SMLib, and sphere / torus faces of other
 * shapes — through the REAL registry (lib/kernel createRegistry, both engines registered, `transfer`). Every row says what crossed
 * (`via`, never 'mesh'), what each side calls the solid (`method`), every format tried, the volumes against a number worked out
 * here, and the time. What cannot cross must be refused with a code, and the code is asserted. Lines: a volume holds GATE (1e-7,
 * this file's gate) against its own number; where the receiving `nurbs` engine answers with its sewn mesh's volume (it does for
 * a solid it calls 'approximate': lib/kernel/engine-nurbs.js `numbers`), that number is held to the 2 % line this file already
 * uses for a mesh at 0.05 mm, and cc-nurbs's own measure of the handed-over topology (solid.measureAny) is held to GATE. */
const REG = KRN.createRegistry(), NE = createNurbsEngine(N);
REG.register(NE); REG.register(E);
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const triedText = (t) => (t || []).map((x) => x.format + (x.ok ? ':ok' : ':' + x.at + ':' + x.why)).join(' ');
/** A transfer that must be refused: → the first format's code and reason, or 'crossed as <via>'. */
async function refusal(solid, to, opts) {
  try { const r = await REG.transfer(solid, to, opts); if (r.solid) { try { REG.get(r.engine).dispose(r.solid); } catch (e) { /* not kept */ } } return { crossed: r.via, method: r.method }; }
  catch (e) { const t = (e.vars && e.vars.tried) || []; return { code: e.code, why: (t[0] && t[0].why) || (e.vars && (e.vars.why || e.vars.cause)) || '', at: t[0] && t[0].at, tried: t, vars: e.vars }; }
}
/** cc-nurbs's own view of a solid the `nurbs` engine holds: it passed the untrusted-input check with its topology, and measures. */
function ccSide(handle) {
  const d = NE.docOf(handle), topo = S.topologyOf(d.doc, d.id), m = topo ? S.measureAny(d.doc, d.id) : null;
  return { topology: !!topo, why: S.exactWhy(d.doc, d.id), m, edges: topo ? topo.edges.map((e) => e.c.kind + (e.c.kind === 'bspline' && e.c.fitted !== false ? '(fitted)' : '')) : [], names: d.doc.items.map((i) => i.name) };
}
/** One crossing, written into the row under `key` and checked: it must cross as 'krn.nurbs' (exact data, no fallback). */
async function cross(row, key, solid, to, expect, { line = GATE, methods } = {}) {
  const t0 = performance.now(), r = await REG.transfer(solid, to);
  (to === 'smlib' ? made : madeN).push(r.solid);
  const o = row[key] = { via: r.via, method: r.method, why: r.why, volumeFrom: r.volumeFrom, volume: r.volumeTo, relFrom: r.relDiff, rel: expect === undefined ? undefined : rel(r.volumeTo, expect), tried: triedText(r.tried), fallback: r.fallback, ms: performance.now() - t0 };
  for (const k of ['fittedOnImport', 'fitDev', 'splineEdgesIn', 'freeFacesIn', 'seamCuts', 'reframed', 'trimTol', 'edgeDev', 'fittedEdges', 'splineEdges', 'splineFaces']) if (r[k] !== undefined) o[k] = r[k];
  if (r.measured) o.by = r.measured.by;
  if (r.via !== 'krn.nurbs' || r.fallback) row.problems.push(key + ': crossed as ' + r.via + ' (' + o.tried + ')');
  if (methods && !methods.includes(r.method)) row.problems.push(key + ': method ' + r.method + ', expected ' + methods.join(' or '));
  if (to === 'nurbs') {
    const c = ccSide(r.solid); o.cc = c.m ? { method: c.m.method, volume: c.m.volume, fitted: c.m.fitted, dev: c.m.dev, rel: expect === undefined ? undefined : rel(c.m.volume, expect) } : null; o.ccEdges = c.edges;
    if (!c.topology) row.problems.push(key + ': cc-nurbs did not keep the topology (' + c.why + ')');
    else if (!c.m) row.problems.push(key + ': cc-nurbs cannot measure the handed-over solid');
    else {
      // what cc-nurbs calls it follows from what it measured, never from what the sender said
      const should = !c.m.fitted ? 'exact' : c.m.dev <= N.freeform.SURFACE_TOL ? 'surface' : 'approximate';
      if (c.m.method !== should) row.problems.push(key + ': cc-nurbs says ' + c.m.method + ' with ' + c.m.fitted + ' fitted edges ' + c.m.dev + ' off');
      if (r.method !== c.m.method) row.problems.push(key + ': the engine says ' + r.method + ', cc-nurbs\'s measure says ' + c.m.method);
      if (expect !== undefined && !(o.cc.rel <= line)) row.problems.push(key + ': cc-nurbs\'s measure is off by ' + o.cc.rel.toExponential(2) + ' (line ' + line + ')');
      // the engine's own number: the measure above unless it called the solid approximate (then its sewn mesh at 0.05 mm)
      if (expect !== undefined && !(o.rel <= (r.method === 'approximate' ? 0.02 : line))) row.problems.push(key + ': the nurbs engine\'s volume is off by ' + o.rel.toExponential(2));
    }
  } else if (expect !== undefined && !(o.rel <= line)) row.problems.push(key + ': volume off by ' + o.rel.toExponential(2) + ' (line ' + line + ')');
  return r;
}
const madeN = [];
const cylN = (doc, base, axis, radius, height, name) => S.cylinder(doc, { base, axis, radius, height, name });
const boolN = (a, mk, op) => { const b = mk(a.doc); return S.boolean(null, b.doc, a.id, b.id, op); };
/** Gauss–Legendre, 8 points on n pieces. */
function gauss8(f, a, b, n = 1) {
  const X = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363], W = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];
  let sum = 0; const h = (b - a) / n / 2;
  for (let i = 0; i < n; i++) { const m = a + (2 * i + 1) * h; for (let j = 0; j < 4; j++) sum += W[j] * h * (f(m - h * X[j]) + f(m + h * X[j])); }
  return sum;
}
const TEE_UNEQUAL = CASES.find((c) => c.name === 'tee-unequal');
/* A hole of radius r straight through a bar of radius R > r, the two axes crossing at right angles: the bar loses the part of the
 * drill inside it. Across the drill's axis at distance x from it (|x| ≤ r, measured along the bar's axis… any direction square to
 * both axes) the drill is 2 √(r² − x²) wide and the bar 2 √(R² − x²) deep: 4 ∫ √(r² − x²) √(R² − x²) dx over |x| ≤ r
 * = 8 ∫₀ʳ. With x = r sin θ the integrand is smooth: 8 ∫₀^{π/2} r² cos² θ √(R² − r² sin² θ) dθ, by Gauss–Legendre on 64 pieces. */
const HOLE = { R: 10, r: 6, L: 60 };
HOLE.expect = PI * HOLE.R ** 2 * HOLE.L - 8 * gauss8((th) => HOLE.r ** 2 * Math.cos(th) ** 2 * Math.sqrt(HOLE.R ** 2 - HOLE.r ** 2 * Math.sin(th) ** 2), 0, PI / 2, 64);
/* The free-form primitive: a bicubic patch over the square 0 … 30 × 0 … 30 (its control points stand over a regular grid, so x = 30 u
 * and y = 30 v exactly and the patch is a height field) pushed 12 straight down: footprint × height, whatever the patch's shape. */
const SLAB = { h: 12, expect: 30 * 30 * 12,
  surface: () => { const cvs = []; for (let i = 0; i < 4; i++) { const row = []; for (let j = 0; j < 4; j++) row.push([i * 10, j * 10, 3 * Math.sin(1.1 * i + 0.4) * Math.cos(0.9 * j + 0.3) + 0.2 * i * j]); cvs.push(row); } return { degU: 3, degV: 3, knotsU: [0, 0, 0, 0, 1, 1, 1, 1], knotsV: [0, 0, 0, 0, 1, 1, 1, 1], cvs, w: null }; } };

const PHASE3 = [
  { name: 'tee-unequal', note: 'SMLib\'s crossing cylinders d20 / d12 (4 spline edges it fitted) → cc-nurbs → back', run: async (row) => {
    const s = TEE_UNEQUAL.make(), want = TEE_UNEQUAL.expect; row.expect = want;
    // the curve record's convention, against the kernel's own evaluation: every spline edge's middle point (the binding writes it)
    const topo = E.topology(s); let worst = 0, n = 0;
    for (const e of topo.edges) if (e.c && e.c.kind === 'nurbs' && e.mid) { n++; worst = Math.max(worst, Math.hypot(...N.curve.point(ccCurve(e.c), (e.t[0] + e.t[1]) / 2).map((x, k) => x - e.mid[k]))); }
    row.curveCheck = { edges: n, worst };
    if (n !== 4 || !(worst <= 1e-9)) row.problems.push('spline edge records: ' + n + ' checked, the converted curve is ' + worst.toExponential(2) + ' mm from the kernel\'s own middle point (line 1e-9)');
    const a = await cross(row, 'toNurbs', s, 'nurbs', want, { methods: ['surface', 'approximate'] });
    if (row.toNurbs.ccEdges.filter((k) => k === 'bspline(fitted)').length !== 4) row.problems.push('expected 4 fitted edges in cc-nurbs, got ' + JSON.stringify(row.toNurbs.ccEdges));
    for (const nm of ['up.side', 'across.side', 'across.start', 'across.end', 'up.start', 'up.end']) if (!ccSide(a.solid).names.includes(nm)) row.problems.push('name lost: ' + nm);
    const ex = await refusal(s, 'nurbs', { require: 'exact' }); row.requireExact = ex.code + ':' + ex.why;
    if (ex.code !== 'krn.err.not_exact') row.problems.push('require exact was not refused: ' + JSON.stringify(ex).slice(0, 200));
    await cross(row, 'back', a.solid, 'smlib', want, { methods: ['approximate'] });
    if (row.back.splineEdges !== 4) row.problems.push('back in SMLib with ' + row.back.splineEdges + ' spline edges, expected 4');
  } },
  { name: 'cross-hole', note: 'cc-nurbs: a hole r6 straight through a bar r10 (2 formula edges) → SMLib → back', run: async (row) => {
    const { R, r, L } = HOLE; row.expect = HOLE.expect;
    const d = boolN(cylN(N.doc.newDoc(), [0, 0, -L / 2], [0, 0, 1], R, L, 'bar'), (doc) => cylN(doc, [-20, 0, 0], [1, 0, 0], r, 40, 'hole'), 'subtract');
    row.source = { method: d.report.method, volume: d.report.volume, rel: rel(d.report.volume, HOLE.expect), edges: S.solid(d.doc, d.id).brep.edges.map((e) => e.c.kind) };
    if (d.report.method !== 'exact' || !(row.source.rel <= 1e-12) || row.source.edges.filter((k) => k === 'ssi').length !== 2) row.problems.push('the cc-nurbs solid is not the exact one expected: ' + JSON.stringify(row.source));
    const h = NE.adopt(d.doc, d.id); madeN.push(h);
    const a = await cross(row, 'toSmlib', h, 'smlib', HOLE.expect, { methods: ['approximate'] });
    if (a.fittedOnImport !== 2) row.problems.push('fittedOnImport ' + a.fittedOnImport + ', expected 2');
    if (!(a.fitDev <= N.analytic.FIT_TOL)) row.problems.push('the fit of a formula edge is ' + a.fitDev + ' mm off (cc-nurbs\'s line: ' + N.analytic.FIT_TOL + ')');
    if (a.why !== 'spline_geometry') row.problems.push('why ' + a.why);
    if (!['bar', 'hole'].every((nm) => E.faces(a.solid).faces.some((f) => f.name.startsWith(nm)))) row.problems.push('names lost: ' + names(a.solid).join(', '));
    const ex = await refusal(h, 'smlib', { require: 'exact' }); row.requireExact = ex.code + ':' + ex.why;
    if (ex.code !== 'krn.err.not_exact' || ex.why !== 'spline_geometry') row.problems.push('require exact was not refused as not_exact: ' + JSON.stringify(ex).slice(0, 200));
    await cross(row, 'back', a.solid, 'nurbs', HOLE.expect, { methods: ['surface', 'approximate'] });
  } },
  { name: 'loft-3', note: 'SMLib: a degree-2 loft through three coaxial circles r10, r6, r9 (one free-form face) → cc-nurbs → back', run: async (row) => {
    const s = keep(E.feature('loft', null, { name: 'vase', sections: [[CV.circle([0, 0, 0], [0, 0, 1], 10)], [CV.circle([0, 0, 15], [0, 0, 1], 6)], [CV.circle([0, 0, 30], [0, 0, 1], 9)]], degree: 2 }, { measure: false }));
    const topo = E.topology(s), fi = topo.faces.findIndex((f) => f.s.kind === 'nurbs'), rec = fi < 0 ? null : topo.faces[fi].s;
    if (!rec) { row.problems.push('no free-form face: ' + topo.faces.map((f) => f.s.kind).join(', ')); return; }
    // The test's own surface. Coaxial sections make a surface of revolution; its generator is read from the kernel's record (the
    // control points of the row at v = 0: a curve in u) and evaluated HERE as a Bézier curve (ku has no inner knot), not by either
    // engine: ρ(t), z(t). It must pass through the three sections, and the volume is π ∫ ρ² dz = π ∫₀¹ ρ(t)² z'(t) dt: a polynomial
    // of degree 5 (8 Gauss points take it exactly) when the generator's weights are 1 (asserted).
    const nv = rec.kv.length - rec.dv - 1, nu = rec.ku.length - rec.du - 1, col = []; let w1 = true;
    for (let i = 0; i < nu; i++) { col.push([rec.cps[i * nv * 3], rec.cps[i * nv * 3 + 1], rec.cps[i * nv * 3 + 2]]); if (rec.w && rec.w[i * nv] !== 1) w1 = false; }
    const bez = nu === rec.du + 1 && rec.ku.every((k, i) => k === (i <= rec.du ? rec.ku[0] : rec.ku[rec.ku.length - 1]));
    if (!bez || !w1 || rec.du !== 2 || col.some((p) => Math.abs(p[1]) > 1e-12)) { row.problems.push('the generator is not the single quadratic Bézier span in the plane y = 0 this check is written for: ' + JSON.stringify({ du: rec.du, ku: rec.ku, col })); return; }
    const [k0, k1] = [rec.ku[0], rec.ku[rec.ku.length - 1]], B = (t, q) => (1 - t) * (1 - t) * col[0][q] + 2 * t * (1 - t) * col[1][q] + t * t * col[2][q], dB = (t, q) => 2 * (1 - t) * (col[1][q] - col[0][q]) + 2 * t * (col[2][q] - col[1][q]);
    const tOfZ = (z) => { let a = 0, b = 1; for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (B(m, 2) < z) a = m; else b = m; } return (a + b) / 2; };
    const through = [[0, 10], [15, 6], [30, 9]].map(([z, rho]) => Math.abs(B(tOfZ(z), 0) - rho));
    row.generator = { control: col, through };
    if (through.some((x) => !(x <= 1e-9)) || !(dB(0, 2) > 0 && dB(1, 2) > 0)) row.problems.push('the generator does not pass through the three sections: ' + JSON.stringify(through));
    const want = PI * gauss8((t) => B(t, 0) ** 2 * dB(t, 2), 0, 1); row.expect = want;
    // the surface record's control-point ORDER and weights, against the kernel's own points (its tessellation of that face): each
    // must lie on the converted cc-nurbs surface (cc-nurbs's evaluator) AND on the test's own surface of revolution (no evaluator
    // of either engine: √(x² + y²) = ρ at the height z)
    const sf = N.surface.cleanSurface(ccSurface(rec)), tess = E.tessellate(s, { tol: 0.02 }), seen = new Set(); let onCc = 0, onRev = 0, pts = 0;
    for (let t = 0; t < tess.mesh.triFace.length; t++) if (tess.mesh.triFace[t] === fi) for (let q = 0; q < 3; q++) seen.add(tess.mesh.indices[t * 3 + q]);
    for (const v of seen) {
      const p = [tess.mesh.positions[v * 3], tess.mesh.positions[v * 3 + 1], tess.mesh.positions[v * 3 + 2]]; pts++;
      onRev = Math.max(onRev, Math.abs(Math.hypot(p[0], p[1]) - B(tOfZ(p[2]), 0)));
      if (pts % 7 === 0) onCc = Math.max(onCc, N.surface.closestPoint(sf, p).d);
    }
    // a wrong order or weighted points would also show in the surface's own points: its (u, v) grid against the revolution
    let grid = 0; const [va, vb] = N.surface.domainV(sf);
    for (let i = 0; i <= 12; i++) for (let j = 0; j < 24; j++) { const t = i / 12, p = N.surface.point(sf, k0 + (k1 - k0) * t, va + (vb - va) * j / 24); grid = Math.max(grid, Math.abs(Math.hypot(p[0], p[1]) - B(t, 0)), Math.abs(p[2] - B(t, 2))); }
    row.surfaceCheck = { kernelPoints: pts, offRevolution: onRev, offConverted: onCc, convertedOffRevolution: grid, weights: !!rec.w };
    if (!(pts >= 50) || !(onRev <= 1e-9) || !(onCc <= 1e-9) || !(grid <= 1e-9)) row.problems.push('surface record: ' + JSON.stringify(row.surfaceCheck) + ' (line 1e-9 mm)');
    const t1 = performance.now(), mk = E.measure(s, { by: 'kernel' }); row.kernel = { volume: mk.volume, rel: rel(mk.volume, want), accuracy: mk.accuracy, ms: performance.now() - t1 };
    if (!(row.kernel.rel <= GATE)) row.problems.push('SMLib\'s own integral is off by ' + row.kernel.rel.toExponential(2));
    const t2 = performance.now(); E.exportSolid(s, { as: ['krn.smlib'] }); row.exportAgainMs = performance.now() - t2;   // the measure is not taken twice
    if (!(row.exportAgainMs < row.kernel.ms / 4)) row.problems.push('exportSolid measured the solid again: ' + row.exportAgainMs.toFixed(0) + ' ms after a measure of ' + row.kernel.ms.toFixed(0) + ' ms');
    const a = await cross(row, 'toNurbs', s, 'nurbs', want, { methods: ['exact'], line: 1e-9 });
    row.engines = rel(row.toNurbs.volume, mk.volume);
    await cross(row, 'back', a.solid, 'smlib', want, { methods: ['approximate'] });
    if (row.back.freeFacesIn !== 1 || row.back.splineFaces !== 1) row.problems.push('back in SMLib: ' + row.back.freeFacesIn + ' free-form faces sent, ' + row.back.splineFaces + ' held');
  } },
  { name: 'slab', note: 'cc-nurbs: a bicubic patch pushed 12 down (2 free-form faces, 8 exact B-spline edges) → SMLib → a hole and a round there → back', run: async (row) => {
    const d = S.slab(N.doc.newDoc(), { surface: SLAB.surface(), vector: [0, 0, -SLAB.h], name: 'slab' }), src = S.measureAny(d.doc, d.id); row.expect = SLAB.expect;
    row.source = { method: src && src.method, volume: src && src.volume, rel: src && rel(src.volume, SLAB.expect), exact: d.report.exact };
    if (!src || src.method !== 'exact' || !(row.source.rel <= 1e-12)) row.problems.push('the cc-nurbs slab is not at its closed form: ' + JSON.stringify(row.source));
    const h = NE.adopt(d.doc, d.id); madeN.push(h);
    const a = await cross(row, 'toSmlib', h, 'smlib', SLAB.expect, { methods: ['approximate'] });
    if (a.freeFacesIn !== 6 || a.fittedOnImport !== 0) row.problems.push('sent ' + a.freeFacesIn + ' free-form faces, ' + a.fittedOnImport + ' fitted edges; expected 6 and 0');
    const ex = await refusal(h, 'smlib', { require: 'exact' }); row.requireExact = ex.code + ':' + ex.why;
    if (ex.code !== 'krn.err.not_exact') row.problems.push('require exact was not refused: ' + JSON.stringify(ex).slice(0, 200));
    // a Boolean there: a d6 hole straight down through both patches. The two patches are translates, so every vertical line
    // through the slab is 12 long inside it: the hole removes π r² · 12
    const drill = keep(E.boolean(a.solid, cyl(15, 15, -40, 3, 80, null, 'drill'), 'subtract')), wantD = SLAB.expect - PI * 9 * SLAB.h, md = E.measure(drill);
    row.drill = { expect: wantD, volume: md.volume, rel: rel(md.volume, wantD), by: md.by, method: E.measure(drill).method, faces: E.faces(drill).faces.length };
    if (!(row.drill.rel <= GATE)) row.problems.push('the hole in SMLib is off by ' + row.drill.rel.toExponential(2));
    await cross(row, 'drillBack', drill, 'nurbs', wantD, { methods: ['surface', 'approximate'] });
    // a fillet there: one upright edge (a line between two flat sides, 12 long) rounded r2. Same argument: the round removes the
    // corner square less its quarter disc, r² (1 − π/4), over a height of 12 everywhere
    const upright = E.edges(a.solid).edges.filter((e) => e.type === 'line' && Math.abs(e.len - SLAB.h) < 1e-9 && Math.abs(e.a[0] - e.b[0]) < 1e-9 && Math.abs(e.a[1] - e.b[1]) < 1e-9);
    if (upright.length !== 4) { row.problems.push(upright.length + ' upright edges on the handed-over slab, expected 4'); return; }
    const round = keep(E.feature('fillet', a.solid, { edges: [upright[0].key], radius: 2, name: 'r' })), wantR = SLAB.expect - 4 * ROUND * SLAB.h, mr = E.measure(round);
    row.round = { expect: wantR, volume: mr.volume, rel: rel(mr.volume, wantR), by: mr.by, faces: E.faces(round).faces.length };
    if (!(row.round.rel <= GATE)) row.problems.push('the round in SMLib is off by ' + row.round.rel.toExponential(2));
    await cross(row, 'roundBack', round, 'nurbs', wantR, { methods: ['surface', 'approximate'] });
    await cross(row, 'back', a.solid, 'nurbs', SLAB.expect, { methods: ['exact', 'surface'] });
  } },
];

/* Sphere and torus faces of other shapes than a whole one, a cap or a zone. `from: 'nurbs'`: made by cc-nurbs's exact Boolean
 * (its volume is exact: the reference), sent to SMLib and back. `from: 'smlib'`: shapes cc-nurbs's own Boolean cannot lay out
 * (it refuses to make them), made in SMLib and offered to cc-nurbs. `refuse`: the code the crossing must be refused with. */
const ballN = () => S.sphere(N.doc.newDoc(), { center: [0, 0, 0], radius: 10, name: 'ball' });
const torusN = () => S.torus(N.doc.newDoc(), { center: [0, 0, 0], axis: [0, 0, 1], major: 20, minor: 5, name: 'tor' });
const boxN = (corner, size, name = 'box') => (doc) => S.box(doc, { corner, size, name });
const ballS = () => keep(E.primitive('sphere', { center: [0, 0, 0], radius: 10, name: 'ball' }, { measure: false }));
const torusS = () => keep(E.primitive('torus', { center: [0, 0, 0], axis: [0, 0, 1], major: 20, minor: 5, name: 'tor' }, { measure: false }));
const SHAPES = [
  { name: 'ball-octant', from: 'nurbs', make: () => boolN(ballN(), boxN([0, 0, 0], [20, 20, 20]), 'intersect'), to: 'exact', back: 'exact' },
  { name: 'ball-cap', from: 'nurbs', make: () => boolN(ballN(), boxN([-20, -20, -26], [40, 40, 20]), 'subtract'), to: 'exact', back: 'exact' },
  { name: 'ball-lune', from: 'nurbs', make: () => boolN(boolN(ballN(), boxN([-20, -20, -20], [20, 40, 40], 'a'), 'subtract'), boxN([-20, -20, -20], [40, 20, 40], 'b'), 'subtract'), to: 'exact', back: 'exact' },
  { name: 'ball-triangle', from: 'nurbs', make: () => boolN(ballN(), boxN([2, 2, 2], [20, 20, 20]), 'intersect'), to: 'exact', back: 'exact' },
  { name: 'ball-triangle-skew', from: 'nurbs', make: () => boolN(ballN(), boxN([1, 3, -2], [20, 20, 20]), 'intersect'), to: 'exact', back: 'exact' },
  { name: 'ball-two-caps-off', from: 'nurbs', make: () => boolN(boolN(ballN(), boxN([-20, -20, 6], [40, 40, 20], 'a'), 'subtract'), boxN([-20, -20, -26], [40, 40, 20], 'b'), 'subtract'), to: 'exact', back: 'exact' },
  { name: 'ball-pocket', from: 'nurbs', note: 'both poles on the face, a square pocket beside them', make: () => boolN(ballN(), boxN([6, -3, -3], [20, 6, 6]), 'subtract'), to: 'exact', back: 'exact', reframed: 1 },
  { name: 'ball-hole-off-axis', from: 'nurbs', note: 'a d6 hole 3.6 off the centre: 2 formula edges', make: () => boolN(ballN(), (doc) => cylN(doc, [3, 2, -20], [0, 0, 1], 3, 40, 'drill'), 'subtract'), to: 'approximate', back: 'surface', fitted: 2 },
  { name: 'ball-hole-tilted', from: 'nurbs', make: () => boolN(ballN(), (doc) => cylN(doc, [3, 2, -20], [0.2, 0.1, 1], 3, 40, 'drill'), 'subtract'), to: 'approximate', back: 'surface', fitted: 1 },
  { name: 'ball-pole-round-hole', from: 'nurbs', note: 'a blind d4 hole beside the pole', make: () => boolN(ballN(), (doc) => cylN(doc, [0, 0, 4], [1, 0, 0], 2, 30, 'drill'), 'subtract'), to: 'approximate', back: 'surface', fitted: 1 },
  { name: 'torus-below-z4', from: 'nurbs', make: () => boolN(torusN(), boxN([-40, -40, 4], [80, 80, 20]), 'subtract'), to: 'exact', back: 'exact' },
  { name: 'torus-slab', from: 'nurbs', make: () => boolN(boolN(torusN(), boxN([-40, -40, 2], [80, 80, 20], 'a'), 'subtract'), boxN([-40, -40, -22], [80, 80, 20], 'b'), 'subtract'), to: 'exact', back: 'exact' },
  { name: 'ball-two-caps-skew', from: 'smlib', note: 'two caps off about different axes (cc-nurbs\'s own Boolean refuses to make it: seam)', make: () => bool(bool(ballS(), box(-20, -20, 6, 40, 40, 20, 'a'), 'subtract'), box(7, -20, -20, 20, 40, 40, 'b'), 'subtract'), refuse: 'seam' },
  { name: 'ball-two-caps-meeting', from: 'smlib', note: 'two caps whose cuts meet', make: () => bool(bool(ballS(), box(-20, -20, 4, 40, 40, 20, 'a'), 'subtract'), box(4, -20, -20, 20, 40, 40, 'b'), 'subtract'), refuse: 'seam' },
  { name: 'torus-half', from: 'smlib', note: 'cut through its axis: two tube circles', make: () => bool(torusS(), box(0, -40, -40, 40, 80, 80, 'cut'), 'intersect'), refuse: 'arc' },
  { name: 'torus-drilled', from: 'smlib', note: 'a d4 hole through the tube: 2 spline edges on the torus', make: () => bool(torusS(), cyl(20, 0, -20, 2, 40, null, 'drill'), 'subtract'), refuse: 'measure' },
  { name: 'ball-drilled-smlib', from: 'smlib', note: 'SMLib\'s own off-axis hole: 2 spline edges on the sphere', make: () => bool(ballS(), cyl(3, 2, -20, 3, 40, null, 'drill'), 'subtract'), to: 'approximate', back: 'approximate' },
];
async function runShape(c) {
  const row = { case: 'phase3:shape:' + c.name, note: c.note || '', from: c.from, problems: [] }, t0 = performance.now();
  try {
    if (c.from === 'nurbs') {
      const d = c.make(), ref = d.report.volume; row.expect = ref; row.source = d.report.method;
      if (d.report.method !== 'exact') { row.problems.push('cc-nurbs did not make it exactly: ' + d.report.method + ' ' + (d.report.why || '')); return row; }
      const h = NE.adopt(d.doc, d.id); madeN.push(h);
      const a = await cross(row, 'to', h, 'smlib', ref, { methods: [c.to] });
      if ((a.fittedOnImport || 0) !== (c.fitted || 0)) row.problems.push('fittedOnImport ' + a.fittedOnImport + ', expected ' + (c.fitted || 0));
      if ((a.reframed || 0) !== (c.reframed || 0)) row.problems.push('reframed ' + a.reframed + ', expected ' + (c.reframed || 0));
      const tc = topologyCheck(E.topology(a.solid)); if (tc.badEdges || tc.openLoops) row.problems.push('not a closed manifold in SMLib');
      await cross(row, 'back', a.solid, 'nurbs', ref, { methods: [c.back] });
    } else {
      const s = c.make(), m = E.measure(s); row.expect = m.volume; row.source = m.method + ' by ' + m.by;
      if (c.refuse) {
        const x = await refusal(s, 'nurbs', {}); row.refused = x.code ? x.code + ' ' + x.at + ':' + x.why : 'CROSSED as ' + x.crossed; row.tried = triedText(x.tried);
        if (x.code !== 'krn.err.no_format' || x.why !== c.refuse || x.at !== 'export') row.problems.push('expected a refusal at export with ' + c.refuse + ': ' + JSON.stringify(x).slice(0, 300));
      } else {
        const a = await cross(row, 'to', s, 'nurbs', m.volume, { methods: [c.to] });
        if (c.backRefuse) {
          const x = await refusal(a.solid, 'smlib', {}); row.backRefused = x.code ? x.code + ' ' + x.at + ':' + x.why : 'CROSSED as ' + x.crossed;
          if (x.code !== 'krn.err.failed' || x.why !== c.backRefuse) row.problems.push('expected the way back refused with ' + c.backRefuse + ': ' + JSON.stringify(x).slice(0, 300));
        } else await cross(row, 'back', a.solid, 'smlib', m.volume, { methods: [c.back] });
      }
    }
  } catch (e) { row.problems.push('failed: ' + (e.code || e.message) + (e.vars ? ' ' + JSON.stringify(e.vars).slice(0, 400) : (e.stack || '').split('\n').slice(1, 3).join(' '))); }
  finally { row.ms = performance.now() - t0; for (const hN of madeN.splice(0)) { try { NE.dispose(hN); } catch (e) { /* gone */ } } if (E.loaded) cleanup(row); else made.splice(0); row.pass = row.problems.length === 0; }
  return row;
}
async function runPhase3(c) {
  const row = { case: 'phase3:' + c.name, note: c.note, problems: [] }, t0 = performance.now();
  try { await c.run(row); } catch (e) { row.problems.push('failed: ' + (e.code || e.message) + (e.vars ? ' ' + JSON.stringify(e.vars).slice(0, 400) : (e.stack || '').split('\n').slice(1, 3).join(' '))); }
  row.ms = performance.now() - t0;
  for (const hN of madeN.splice(0)) { try { NE.dispose(hN); } catch (e) { /* gone */ } }
  if (E.loaded) cleanup(row); else made.splice(0);
  row.pass = row.problems.length === 0;
  return row;
}
/** Records the kernel could not write out (`other`: 17 points along an edge, a surface with no data) stay refused, with a code. */
function runOther() {
  const row = { case: 'phase3:other-records', note: 'an `other` curve or surface record is refused, never fitted through its sample points', problems: [] }, t0 = performance.now();
  try {
    const b = keep(E.primitive('box', { corner: [0, 0, 0], size: [10, 20, 30], name: 'b' }, { measure: false }));
    const code = (topo) => { try { ccBrep(N, topo); return 'converted'; } catch (e) { return e instanceof Refused ? e.why : 'threw ' + e.message; } };
    const t1 = JSON.parse(JSON.stringify(E.topology(b))); t1.edges[3].c = { kind: 'other', type: 'SmOffsetCurve', pts: new Array(51).fill(0) };
    const t2 = JSON.parse(JSON.stringify(E.topology(b))); t2.faces[2].s = { kind: 'other', type: 'SmOffsetSurface' };
    row.edge = code(t1); row.face = code(t2); row.asIs = code(E.topology(b));
    if (row.edge !== 'edge_other' || row.face !== 'surface_other' || row.asIs !== 'converted') row.problems.push(JSON.stringify({ edge: row.edge, face: row.face, asIs: row.asIs }));
  } catch (e) { row.problems.push('failed: ' + (e.code || e.message)); }
  row.ms = performance.now() - t0; cleanup(row); row.pass = row.problems.length === 0;
  return row;
}

// ------------------------------------------------------------------------------------------------ the contract (docs/apps/kernel.md)

async function contractChecks() {
  const out = [], ok = (name, cond, detail) => out.push({ name, pass: !!cond, detail: cond ? '' : (detail || '') });
  const code = (f) => { try { f(); return 'no error'; } catch (e) { return e.code + (e.vars && e.vars.cap ? ':' + e.vars.cap : '') + (e.vars && e.vars.why ? ':' + e.vars.why : ''); } };
  const fresh = create();
  ok('shape: id, contract 1, caps, every method', fresh.id === 'smlib' && fresh.contract === 1 && typeof fresh.caps === 'object' && ['ready', 'primitive', 'boolean', 'tessellate', 'measure', 'faces', 'edges', 'toStep', 'fromStep', 'exportSolid', 'importSolid', 'feature', 'heal', 'dispose'].every((k) => typeof fresh[k] === 'function'));
  ok('not loaded until ready(): loaded false, caps.loaded false', fresh.loaded === false && fresh.caps.loaded === false);
  ok('a call before ready() → krn.err.not_ready', code(() => fresh.primitive('box', { corner: [0, 0, 0], size: [1, 1, 1] })) === 'krn.err.not_ready', code(() => fresh.primitive('box', { corner: [0, 0, 0], size: [1, 1, 1] })));
  ok('ready() resolves to the engine, twice', (await fresh.ready()) === fresh && (await fresh.ready()) === fresh && fresh.loaded && fresh.caps.loaded);
  const b = E.primitive('box', { corner: [0, 0, 0], size: [10, 20, 30], name: 'b' }), c = E.primitive('cylinder', { base: [5, 10, -5], axis: [0, 0, 1], radius: 3, height: 40, name: 'c' });
  ok('a Result carries ok, engine, method, ms and numbers', b.ok === true && b.engine === 'smlib' && b.method === 'exact' && typeof b.ms === 'number' && Math.abs(b.volume - 6000) < 1e-9 && b.faces === 6 && b.edges === 12 && b.vertices === 8 && b.shells === 1 && b.genus === 0, JSON.stringify(b));
  ok('a handle is a frozen { engine, n }', Object.isFrozen(b.solid) && b.solid.engine === 'smlib' && Number.isInteger(b.solid.n));
  const d = E.boolean(b.solid, c.solid, 'subtract');
  ok('boolean: a and b stay valid, a new handle comes back', d.solid !== b.solid && Math.abs(E.measure(b.solid).volume - 6000) < 1e-9 && Math.abs(E.measure(c.solid).volume - Math.PI * 9 * 40) < 1e-6 && Math.abs(d.volume - (6000 - Math.PI * 9 * 30)) < 1e-6 && d.genus === 1);
  ok('a handle of another engine → krn.err.handle', code(() => E.measure(Object.freeze({ engine: 'nurbs', n: 1 }))) === 'krn.err.handle');
  ok('a handle of another instance of this engine → krn.err.handle', code(() => fresh.measure(b.solid)) === 'krn.err.handle');
  E.dispose(c.solid);
  ok('a disposed handle → krn.err.handle', code(() => E.measure(c.solid)) === 'krn.err.handle' && code(() => E.dispose(c.solid)) === 'krn.err.handle');
  ok('unknown primitive → krn.err.unsupported primitives.<kind>', code(() => E.primitive('wedge', {})) === 'krn.err.unsupported:primitives.wedge');
  ok('unknown feature → krn.err.unsupported features.<name>', code(() => E.feature('draft', b.solid, {})) === 'krn.err.unsupported:features.draft');
  ok('toStep / fromStep → krn.err.unsupported (not built here)', code(() => E.toStep([b.solid])) === 'krn.err.unsupported:stepWrite' && code(() => E.fromStep('')) === 'krn.err.unsupported:stepRead' && E.caps.stepWrite === 'none' && E.caps.stepRead === 'none');
  ok('bad arguments → krn.err.args', code(() => E.primitive('box', { corner: [0, 0, 0], size: [1, -1, 1] })) === 'krn.err.args' && code(() => E.boolean(b.solid, b.solid, 'union')) === 'krn.err.args' && code(() => E.boolean(b.solid, d.solid, 'xor')) === 'krn.err.args' && code(() => E.feature('fillet', b.solid, { edges: ['nope|nope'], radius: 1 })) === 'krn.err.args');
  ok('the kernel\'s own failure → krn.err.failed with its cause', (() => { try { E.feature('fillet', b.solid, { edges: ['b.xmin|b.ymin'], radius: 500 }); return false; } catch (e) { return e.code === 'krn.err.failed' && e.vars.cause === 'fillet_failed' && e.vars.vars.status > 1000; } })());
  const u = (() => { const a = E.primitive('cylinder', { base: [0, 0, -50], axis: [0, 0, 1], radius: 10, height: 100, name: 'up' }, { measure: false }), x = E.primitive('cylinder', { base: [-50, 0, 0], axis: [1, 0, 0], radius: 6, height: 100, name: 'across' }, { measure: false }); return [a.solid, x.solid]; })();
  const approx = E.boolean(u[0], u[1], 'union', { measure: false });
  ok('a result holding spline geometry says method approximate, why, tol', approx.method === 'approximate' && approx.why === 'spline_geometry' && approx.tol > 0 && approx.splineEdges === 4, JSON.stringify({ ...approx, solid: 0 }));
  ok('opts.require exact refuses it: krn.err.not_exact', code(() => E.boolean(u[0], u[1], 'union', { require: 'exact' })) === 'krn.err.not_exact:spline_geometry');
  const rows = E.faces(d.solid).faces, er = E.edges(d.solid).edges;
  ok('face rows: unique names, type, area, at, the class\'s numbers', new Set(rows.map((f) => f.name)).size === rows.length && rows.every((f) => typeof f.area === 'number' && f.at.length === 3) && rows.filter((f) => f.type === 'plane').every((f) => f.n && f.o) && rows.filter((f) => f.type === 'cylinder').every((f) => f.axis && f.r === 3), JSON.stringify(rows.map((f) => f.name)));
  ok('plane rows carry the OUTWARD normal', rows.filter((f) => f.type === 'plane').every((f) => { const n = { 'b.xmin': [-1, 0, 0], 'b.xmax': [1, 0, 0], 'b.ymin': [0, -1, 0], 'b.ymax': [0, 1, 0], 'b.zmin': [0, 0, -1], 'b.zmax': [0, 0, 1] }[f.name]; return n && Math.hypot(f.n[0] - n[0], f.n[1] - n[1], f.n[2] - n[2]) < 1e-12; }));
  ok('edge rows: sorted face pair, unique key, at, a, b, len, type; no seams', new Set(er.map((e) => e.key)).size === er.length && er.every((e) => e.faces.length === 2 && e.faces[0] <= e.faces[1] && e.len > 0 && ['line', 'circle', 'curve'].includes(e.type)) && er.filter((e) => e.type === 'circle').every((e) => e.circ && e.circ.r === 3) && er.length === 14, er.length + ' ' + JSON.stringify(er.map((e) => e.key)));
  const t = E.tessellate(d.solid, { tol: 0.01 });
  ok('tessellate: typed arrays, closed, triangles, volume, per-triangle face', t.mesh.positions instanceof Float64Array && t.mesh.indices instanceof Uint32Array && t.mesh.triFace instanceof Int32Array && t.closed && t.triangles === t.mesh.indices.length / 3 && t.method === 'approximate' && Math.abs(t.volume - d.volume) / d.volume < 1e-3, JSON.stringify({ closed: t.closed, v: t.volume }));
  const m = E.measure(d.solid), mk = E.measure(d.solid, { by: 'kernel' }), want = 6000 - Math.PI * 9 * 30;
  ok('measure with cc-nurbs handed in: exact, by nurbs, the closed form to 1e-14', m.method === 'exact' && m.by === 'nurbs' && Math.abs(m.volume - want) / want < 1e-14 && m.centroid.length === 3 && Math.abs(m.centroid[0] - 5) < 1e-9, JSON.stringify(m));
  ok('measure by the kernel: says approximate, the accuracy it held and the body\'s tolerance', mk.method === 'approximate' && mk.by === 'kernel' && mk.accuracy <= 1e-9 && mk.tol > 0 && Math.abs(mk.volume - want) / want < 1e-9, JSON.stringify(mk));
  const fm = fresh.measure(fresh.primitive('box', { corner: [0, 0, 0], size: [1, 2, 3] }).solid);
  ok('without cc-nurbs: caps.measure approximate, measure by kernel', fresh.caps.measure === 'approximate' && E.caps.measure === 'exact' && fm.by === 'kernel' && fm.method === 'approximate' && Math.abs(fm.volume - 6) < 1e-12, JSON.stringify(fm));
  const x = E.exportSolid(d.solid);
  ok('exportSolid: krn-solid v1 with krn.smlib, mesh and measured', x.format === 'krn-solid' && x.v === 1 && x.engine === 'smlib' && x['krn.smlib'] && x.mesh && x.mesh.positions instanceof Float64Array && typeof x.measured.volume === 'number');
  ok('importSolid with nothing it understands → krn.err.no_format', code(() => E.importSolid({ format: 'krn-solid', v: 1, mesh: x.mesh })) === 'krn.err.no_format');
  const live1 = E.live(); E.dispose(); fresh.dispose(); const live2 = E.live();
  ok('dispose() with no argument frees everything (counted in the module)', live1.native > 0 && live2.native === 0 && live2.handles === 0, JSON.stringify([live1, live2]));
  return out;
}

// ------------------------------------------------------------------------------------------------ heal (MW.1192)

/** The kernel's own repair through the contract's heal: a filleted block, bodies damaged the way importSolid takes them, a repair
 *  the kernel refuses, and a build without the call. Run as `node test.mjs heal`. */
async function healChecks() {
  const out = [], ok = (name, cond, detail) => out.push({ name, pass: !!cond, detail: cond ? '' : (detail || '') });
  const code = (f) => { try { f(); return 'no error'; } catch (e) { return e.code + (e.vars && e.vars.cause ? ':' + e.vars.cause : ''); } };
  const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
  const mod = () => import(pathToFileURL(modulePath).href).then((m) => m.default());
  // a build without the call: no_heal, caps 'none', never a raw error (also run on the module with the call hidden)
  const bare = createSmlibEngine({ load: () => mod().then((m) => ({ ...m, heal: undefined })) }); await bare.ready();
  const b0 = bare.primitive('box', { corner: [0, 0, 0], size: [10, 10, 10], name: 'b' });
  ok('a build without the call: caps.heal none, heal → krn.err.no_heal', bare.caps.heal === 'none' && code(() => bare.heal(b0.solid, {})) === 'krn.err.no_heal', bare.caps.heal + ' ' + code(() => bare.heal(b0.solid, {})));
  bare.dispose();
  if (E.caps.heal === 'none') { ok('this build carries the repair call', false, 'caps.heal is none on ' + modulePath); return out; }
  const live = () => E.live().native;
  // 1. a filleted block (K.1 part, fillet-1)
  const base = E.primitive('box', { corner: [0, 0, 0], size: [50, 50, 50], name: 'b' });
  const f = E.feature('fillet', base.solid, { edges: [{ faces: ['b.ymin', 'b.zmin'] }], radius: 5, name: 'r' });
  const n0 = live(), h = E.heal(f.solid, {});
  const R = h.report || {};
  ok('filleted block: Result with the solid, valid before and after, volume within the gate, every count 0',
    h.ok && h.solid && R.validBefore === true && R.validAfter === true && rel(h.volume, f.volume) <= GATE && R.sewn === 0 && R.facesDropped === 0 && R.verticesMerged === 0 && R.freeBefore === 0 && R.freeAfter === 0,
    JSON.stringify(R));
  ok('filleted block: the rounds stay as built (faces, edges, names, exact)', h.faces === f.faces && h.edges === f.edges && h.method === f.method && E.faces(h.solid).faces.map((x) => x.name).join() === E.faces(f.solid).faces.map((x) => x.name).join(), h.faces + '/' + f.faces);
  ok('filleted block: nothing leaked (liveCount before and after)', live() === n0, n0 + ' → ' + live());
  ok('the report has no joinDist (the repair takes no distance) and opts.join is refused', !('joinDist' in R) && code(() => E.heal(f.solid, { join: 0.05 })) === 'krn.err.args');
  const sh = E.feature('shell', base.solid, { open: ['b.zmax'], thickness: 4, name: 's' });
  const hs = E.heal(sh.solid, {});
  ok('a shelled block heals the same way, same volume', hs.ok && hs.report.validAfter && rel(hs.volume, sh.volume) <= GATE && hs.faces === sh.faces, JSON.stringify(hs.report));
  // 2. bodies damaged the way importSolid takes them: the kernel's own import and repair put a body right; the report matches a read-back
  const topo = () => JSON.parse(JSON.stringify(E.topology(base.solid)));
  const plain = (t) => ({ format: 'krn-solid', v: 1, 'krn.topo': { vertices: t.vertices, edges: t.edges.map(({ c, t: tt, v }) => ({ c, t: tt, v })), faces: t.faces.map(({ name, s: sr, out: o, loops }) => ({ name, s: sr, out: o, loops })) } });
  const damage = { 'a gap at a corner (1e-6 mm)': (t) => { t.vertices[0][0] += 1e-6; }, 'a gap at a corner (1e-4 mm)': (t) => { t.vertices[0][0] += 1e-4; },
    'a face turned (loop reversed)': (t) => { t.faces[0].loops = t.faces[0].loops.map((l) => l.slice().reverse().map((x) => -x)); }, 'a face turned (outward flag)': (t) => { t.faces[0].out = -t.faces[0].out; } };
  for (const [label, mut] of Object.entries(damage)) {
    const t = topo(); mut(t);
    let im; try { im = E.importSolid(plain(t), {}); } catch (e) { ok(label + ': the damaged topology came in', false, e.code + ' ' + JSON.stringify(e.vars).slice(0, 200)); continue; }
    const before = { topo: E.topology(im.solid), st: E.stats ? null : null }, nn = live();
    const r = E.heal(im.solid, {}), tp = E.topology(r.solid), freeNow = tp.edges.filter((e2, i) => tp.faces.reduce((c, fc) => c + fc.loops.reduce((c2, l) => c2 + l.filter((x) => Math.abs(x) - 1 === i).length, 0), 0) < 2).length;
    ok(label + ': after heal valid, closed, volume as expected', r.report.validAfter === true && r.report.freeAfter === 0 && freeNow === 0 && tp.solid === true && rel(r.volume, 125000) <= GATE, JSON.stringify(r.report) + ' solid ' + tp.solid + ' vol ' + r.volume);
    ok(label + ': the counts match a read-back before and after', r.report.facesBefore === before.topo.faces.length && r.report.facesAfter === tp.faces.length && r.report.edgesBefore === before.topo.edges.length && r.report.edgesAfter === tp.edges.length && r.report.verticesBefore === before.topo.vertices.length && r.report.verticesAfter === tp.vertices.length, JSON.stringify(r.report));
    ok(label + ': no handle left over', (r.solid === im.solid ? live() === nn : live() === nn + 1), nn + ' → ' + live());
    if (r.solid !== im.solid) E.dispose(r.solid);
    E.dispose(im.solid);
  }
  // an open set of faces (a face missing) never becomes a handle: the kernel's own stitch refuses it with a code
  const t3 = topo(); t3.faces.splice(0, 1); const nOpen = live();
  ok('a body with a face missing is refused at import (krn.err.failed import_open), no handle', code(() => E.importSolid(plain(t3), {})) === 'krn.err.failed:import_open' && live() === nOpen);
  // 3. a repair the kernel refuses: its status comes back as krn.err.failed, the solid is untouched, no handle leaks (the module's heal is made to answer a status)
  const failing = createSmlibEngine({ load: () => mod().then((m) => ({ ...m, heal: () => JSON.stringify({ ok: false, code: 'krn.err.failed', status: 2060, where: 'heal', trace: [] }) })) }); await failing.ready();
  const fb = failing.primitive('box', { corner: [0, 0, 0], size: [20, 20, 20], name: 'b' }), l0 = failing.live().native;
  let err = null; try { failing.heal(fb.solid, {}); } catch (e) { err = e; }
  ok('a refused repair: krn.err.failed with the kernel status, the solid untouched, liveCount the same',
    err && err.code === 'krn.err.failed' && err.vars && err.vars.vars && err.vars.vars.status === 2060 && failing.live().native === l0 && rel(failing.measure(fb.solid).volume, 8000) <= GATE, err ? JSON.stringify(err.vars) : 'no error');
  failing.dispose();
  ok('a handle of another engine → krn.err.handle', code(() => E.heal(Object.freeze({ engine: 'nurbs', n: 1 }), {})) === 'krn.err.handle');
  E.dispose(); ok('everything freed', E.live().native === 0 && E.live().handles === 0, JSON.stringify(E.live()));
  return out;
}

// ------------------------------------------------------------------------------------------------ run

if (args.includes('--list')) { for (const c of CASES) console.log(c.name.padEnd(20) + c.note); process.exit(0); }
const tLoad = performance.now();
await E.ready();
const loadMs = performance.now() - tLoad;
const rows = [];
if (!asJson) console.log('module ' + modulePath + ' (loaded in ' + loadMs.toFixed(0) + ' ms)\n');
for (const c of CASES) {
  if (want.length && !want.includes(c.name)) continue;
  if (!E.loaded) await E.ready();                     // a crashed instance is replaced before the next case
  const r = runCase(c); r.extra = !!c.extra; rows.push(r);
  if (asJson) console.log(JSON.stringify(r));
  else {
    console.log((r.pass ? 'pass  ' : 'FAIL  ') + (r.case + (r.extra ? ' +' : '')).padEnd(19) + ' expect ' + String(r.expect).padEnd(20) + ' got ' + String(r.volume).padEnd(20) + ' err ' + (r.err === undefined ? '—' : r.err.toExponential(2)).padEnd(9)
      + ' by ' + String(r.by || '—').padEnd(6) + ' brief ' + (r.line + (r.meetsBrief ? ' ok' : ' NO')).padEnd(9) + ' | SMLib\'s own ' + (r.kernelErr === undefined ? '—' : r.kernelErr.toExponential(2)).padEnd(9) + (r.kernelMs || 0).toFixed(0).padStart(6) + ' ms | build ' + r.ms.toFixed(0).padStart(5) + ' ms  ' + (r.method || '') + '  F' + r.faces + ' genus ' + r.genus + '  mesh ' + r.triangles + ' tri ' + (r.watertight ? 'closed' : 'OPEN'));
    for (const p of r.problems) console.log('        ' + p);
  }
}
const second = [];
if (!want.length || want.includes('handover')) for (const c of HANDOVER) { if (!E.loaded) await E.ready(); second.push(runHandover(c)); }
if (!want.length || want.includes('roundtrip')) for (const c of ROUNDTRIP) { if (!E.loaded) await E.ready(); second.push(runRoundtrip(c)); }
for (const r of second) {
  rows.push(r);
  if (asJson) console.log(JSON.stringify(r));
  else {
    console.log((r.pass ? 'pass  ' : 'FAIL  ') + r.case.padEnd(24) + ' from ' + String(r.from).padEnd(20) + ' to ' + String(r.to).padEnd(20) + ' rel ' + (r.rel === undefined ? '—' : r.rel.toExponential(2)).padEnd(9) + (r.kernelRel !== undefined ? ' SMLib\'s own ' + r.kernelRel.toExponential(2) : '') + (r.back !== undefined ? ' back ' + String(r.back).padEnd(20) + ' rel ' + r.backRel.toExponential(2) : '') + ' ' + (r.method || '') + ' via ' + (r.via || '—') + ' trim ' + (r.trimTol || '—') + ' ' + (r.ms || 0).toFixed(0) + ' ms' + (r.thenErr !== undefined ? '  then fillet err ' + r.thenErr.toExponential(2) : ''));
    for (const p of r.problems) console.log('        ' + p);
  }
}
// phase 3: the hand-over gaps (gate rows: a failure fails the gate)
const third = [];
if (!want.length || want.includes('phase3')) {
  for (const c of PHASE3) { if (!E.loaded) await E.ready(); third.push(await runPhase3(c)); }
  for (const c of SHAPES) { if (!E.loaded) await E.ready(); third.push(await runShape(c)); }
  if (!E.loaded) await E.ready();
  third.push(runOther());
}
const num = (x, d = 2) => (x === undefined || x === null ? '—' : x.toExponential(d));
for (const r of third) {
  rows.push(r);
  if (asJson) { console.log(JSON.stringify(r)); continue; }
  console.log((r.pass ? 'pass  ' : 'FAIL  ') + r.case.padEnd(34) + (r.expect !== undefined ? ' expect ' + r.expect : '') + '  ' + (r.ms || 0).toFixed(0) + ' ms' + (r.note ? '  (' + r.note + ')' : ''));
  for (const k of ['to', 'toNurbs', 'toSmlib', 'drillBack', 'roundBack', 'back']) {
    const o = r[k]; if (!o) continue;
    console.log('        ' + k.padEnd(9) + ' via ' + o.via + ' method ' + o.method + (o.why ? ' (' + o.why + ')' : '') + ' volume ' + o.volume + ' rel ' + num(o.rel) + ' from-rel ' + num(o.relFrom) + (o.by ? ' by ' + o.by : '')
      + (o.fittedOnImport ? ' fittedOnImport ' + o.fittedOnImport + ' fitDev ' + num(o.fitDev, 1) : '') + (o.seamCuts ? ' seamCuts ' + o.seamCuts : '') + (o.reframed ? ' reframed ' + o.reframed : '') + (o.trimTol ? ' trim ' + o.trimTol : '')
      + (o.cc ? ' | cc-nurbs measure: ' + o.cc.method + ' ' + o.cc.volume + ' rel ' + num(o.cc.rel) + ' fitted ' + o.cc.fitted + ' dev ' + num(o.cc.dev, 1) : '') + ' | tried ' + o.tried + ' | ' + o.ms.toFixed(0) + ' ms');
  }
  for (const k of ['source', 'curveCheck', 'surfaceCheck', 'generator', 'kernel', 'drill', 'round']) if (r[k] !== undefined) console.log('        ' + k + ' ' + JSON.stringify(r[k]));
  for (const k of ['requireExact', 'refused', 'backRefused', 'engines', 'exportAgainMs', 'edge', 'face']) if (r[k] !== undefined) console.log('        ' + k + ': ' + (typeof r[k] === 'number' ? r[k].toExponential(2) : r[k]));
  for (const p of r.problems) console.log('        PROBLEM ' + p);
}
let contract = [];
if (!want.length || want.includes('contract')) {
  if (!E.loaded) await E.ready();
  contract = await contractChecks();
  for (const c of contract) { if (asJson) console.log(JSON.stringify({ case: 'contract:' + c.name, pass: c.pass, detail: c.detail })); else console.log((c.pass ? 'pass  ' : 'FAIL  ') + 'contract: ' + c.name + (c.detail ? '\n        ' + c.detail : '')); }
}
if (!want.length || want.includes('heal')) {
  if (!E.loaded) await E.ready();
  const hr = await healChecks();
  for (const c of hr) { if (asJson) console.log(JSON.stringify({ case: 'heal:' + c.name, pass: c.pass, detail: c.detail })); else console.log((c.pass ? 'pass  ' : 'FAIL  ') + 'heal: ' + c.name + (c.pass ? '' : '  ' + c.detail)); }
  contract = contract.concat(hr.map((c) => ({ ...c, name: 'heal: ' + c.name })));
}
const required = rows.filter((r) => !r.extra), failed = required.filter((r) => !r.pass), extraFailed = rows.filter((r) => r.extra && !r.pass), contractFailed = contract.filter((c) => !c.pass);
if (!asJson) {
  console.log('\ngate: ' + (required.length - failed.length) + ' of ' + required.length + ' passed' + (failed.length ? '; FAILED: ' + failed.map((r) => r.case).join(', ') : ''));
  console.log('beyond the brief (+): ' + (rows.filter((r) => r.extra).length - extraFailed.length) + ' of ' + rows.filter((r) => r.extra).length + ' passed' + (extraFailed.length ? '; FAILED (reported, not hidden): ' + extraFailed.map((r) => r.case).join(', ') : ''));
  if (contract.length) console.log('contract: ' + (contract.length - contractFailed.length) + ' of ' + contract.length + ' passed' + (contractFailed.length ? '; FAILED: ' + contractFailed.map((c) => c.name).join(' · ') : ''));
  const short = required.filter((r) => r.pass && r.meetsBrief === false);
  if (short.length) console.log('pass the 1e-7 gate but NOT the brief\'s own line: ' + short.map((r) => r.case + ' (' + r.err.toExponential(2) + ' against ' + r.line + ')').join(', '));
}
process.exit(failed.length || contractFailed.length ? 1 : 0);
