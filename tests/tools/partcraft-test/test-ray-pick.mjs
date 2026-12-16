#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ray-pick.mjs (0.15 MW.744): ray-pick.js on a box with a blind pocket built by the mesh kernel — the face a ray meets,
 * a section plane (the removed side passed over, the cut face), two solids, hidden triangles, edges, the point put back on a
 * cylinder, and the spots names are written at.
 *   node tools/partcraft-test/test-ray-pick.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const R = await import(DEV + 'ray-pick.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(HERE, '../../public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

// a block 40 × 30 (x, y) × 20 (z), a pocket 20 × 10 × 8 deep cut into its top (+Y) from a plane at y = 30
const part = P.newPart('Pocket');
const front = { kind: 'base', name: 'front' };
const sk = S.newSketch(); S.addRect(sk, [-20, 0], [20, 30]);
const s1 = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'mid', depth: 20 });
const sk2 = S.newSketch(); S.addRect(sk2, [-10, 22], [10, 40]);
const s2 = P.addFeature(part, 'sketch', { plane: front, sketch: sk2 });
P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', end: 'mid', depth: 10 });
const g = K.regenerate(part, M);
ok(near(g.stats.volume, 40 * 30 * 20 - 20 * 8 * 10, 1e-3), 'the block: ' + g.stats.volume);

const mesh = g.mesh;
const scene = R.rayScene([{ positions: mesh.positions, indices: mesh.indices }]);
const met = (o, d, sec = null) => R.firstMet(scene.cast(o, d), o, d, sec, scene.eps);
const faceOf = (h) => g.faces[mesh.triFace[h.tri]];

// straight down into the pocket: its floor at y = 22 (also exactly over the middle of a triangle diagonal)
for (const o of [[0, 100, 0], [3, 100, 1.5]]) {
  const h = met(o, [0, -1, 0]);
  ok(h && !h.cut && near(h.t, 78, 1e-5) && near(Math.abs(faceOf(h).n[1]), 1), 'pocket floor from ' + o + ': ' + JSON.stringify(h));
  ok(near(R.onSurface(faceOf(h), o, [0, -1, 0], h.t), 78, 1e-9), 'on the true plane');
}
ok(met([100, 100, 0], [0, -1, 0]) === null, 'a ray that misses');
ok(near(met([15, 100, 0], [0, -1, 0]).t, 70, 1e-5), 'the rim beside the pocket');

// section through the middle: right plane at x = 0, +X taken away; a sideways ray from +X meets the cut face
const sec = R.sectionPlaneOf({ plane: 'right' }, g.stats.bbox);
ok(near(sec.n[0], 1) && near(sec.c, 0), 'the default height is the middle: ' + JSON.stringify(sec));
let h = met([100, 10, 0], [-1, 0, 0], sec);
ok(h && h.cut && near(h.t, 100), 'the cut face: ' + JSON.stringify(h));
// the same ray through the pocket's height: cut face absent there (the pocket is open), so the pocket's far wall at x = -10
h = met([100, 26, 0], [-1, 0, 0], sec);
ok(h && !h.cut && near(h.t, 110, 1e-5), 'past the pocket opening: its wall: ' + JSON.stringify(h));
// flipped: the other side is taken away
h = met([-100, 10, 0], [1, 0, 0], R.sectionPlaneOf({ plane: 'right', flip: true }, g.stats.bbox));
ok(h && h.cut && near(h.t, 100), 'flip: ' + JSON.stringify(h));
// a plane beyond the part leaves it whole; a ray along the plane on the removed side meets nothing
ok(!met([100, 10, 0], [-1, 0, 0], R.sectionPlaneOf({ plane: 'right', height: 500 }, null)).cut, 'nothing cut');
ok(met([5, 100, 0], [0, -1, 0], sec) === null, 'removed side');
let threw = false; try { R.unitDir([0, 0, 0]); } catch { threw = true; } ok(threw, 'no direction is refused');

// edges: a ray down onto the pocket rim edge
ok(!!(mesh.edgeSegs && mesh.segEdge), 'the mesh has named edges');
const e = R.nearestEdge(mesh.edgeSegs, mesh.segEdge, [10, 100, 0], [0, -1, 0], { tol: 1e-3, tMax: met([10, 100, 0], [0, -1, 0]).t });
ok(e && near(e.t, 70, 1e-4) && g.edges[e.edge], 'the rim edge: ' + JSON.stringify(e));
ok(R.nearestEdge(mesh.edgeSegs, mesh.segEdge, [3, 100, 1], [0, -1, 0], { tol: 1e-3, tMax: 78 }) === null, 'no edge over the floor');

// the point put back on a cylinder (a facet lies inside the true surface)
const cylFace = { type: 'cylinder', r: 5, axis: { o: [0, 0, 0], d: [0, 1, 0] } };
ok(near(R.onSurface(cylFace, [20, 0, 0], [-1, 0, 0], 15.02), 15, 1e-12), 'cylinder');
ok(near(R.onSurface({ type: 'sphere', r: 5, surf: { c: [0, 0, 0] } }, [0, 20, 0], [0, -1, 0], 15.02), 15, 1e-12), 'sphere');

// two solids, the second behind the first as seen along -Z; names: seen, covered, cut away
const cube = (cx, cy, cz, a) => {
  const c = M.Manifold.cube([a, a, a], true).translate([cx, cy, cz]); const m = c.getMesh();
  const positions = new Float32Array(m.numVert * 3); for (let i = 0; i < m.numVert; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = m.vertProperties[i * m.numProp + k];
  return { positions, indices: m.triVerts };
};
const items = [cube(0, 0, 10, 10), cube(0, 0, -10, 6), cube(30, 0, 0, 4)];
const two = R.rayScene(items);
const rayOf = (px, py) => ({ o: [px - 50, 50 - py, 100], d: [0, 0, -1] }), screenOf = (p) => [p[0] + 50, 50 - p[1]];
const corners = (k) => { const it = items[k], out = []; for (let i = 0; i < it.positions.length; i += 3) out.push([it.positions[i], it.positions[i + 1], it.positions[i + 2]]); return out; };
const names = (section) => R.anchors({ scene: two, keys: [0, 1, 2], ownerOf: (item) => item, ownerOfCut: (hit) => hit.item, points: (k) => corners(k), corners, rayOf, screenOf, width: 100, height: 100, section });
let a = names(null);
ok(a[0].seen === true && a[1].seen === 'covered' && a[2].seen === true, 'seen, covered, seen: ' + JSON.stringify(a.map((x) => x.seen)));
ok(Math.abs(a[0].x - 50) < 2 && Math.abs(a[0].y - 50) < 2 && Math.abs(a[2].x - 80) < 2, 'spots on the bodies: ' + JSON.stringify(a));
a = names(R.sectionPlaneOf({ plane: 'front', height: 0 }, null));
ok(a[0].seen === 'cut away' && a[1].seen === true, 'cut away, then seen: ' + JSON.stringify(a.map((x) => x.seen)));
// hidden triangles are not there
const skipped = R.rayScene([{ ...items[0], skip: () => true }, items[1]]);
ok(skipped.cast([0, 0, 100], [0, 0, -1])[0].item === 1, 'hidden is passed through');

console.log(`ray-pick: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
