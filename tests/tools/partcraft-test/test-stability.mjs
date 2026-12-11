#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-stability.mjs — 0.14 MW.204: stability.js with hand numbers (the box both ways, outside the support, a line, three feet,
 * an assembly of two blocks of different density, the tolerance), a faceted cylinder on its side, and the card's rows.
 *   node tools/partcraft-test/test-stability.mjs
 */
import './fixtures.mjs';
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const { stability } = await import(DEV + 'stability.js');
const ME = await import(DEV + 'measure.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const deg = (r) => r * 180 / Math.PI;

/** A closed box as a mesh. */
function box(lo, hi) {
  const positions = [];
  for (let i = 0; i < 8; i++) positions.push(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]);
  const q = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return { positions: new Float64Array(positions), indices: new Uint32Array(q.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])) };
}
const UP = [0, 1, 0];

// 40 x 40 x 100 standing (Y up, as PartCraft)
const tall = box([-20, 0, -20], [20, 100, 20]);
let s = stability({ points: [tall], com: [0, 50, 0], normal: UP });
ok(s.inside && near(s.area, 1600) && near(s.height, 50) && near(s.margin, 20) && near(s.tipAngle, deg(Math.atan(20 / 50))), 'box standing: 1600 mm², 50 high, 21.8°');
ok(s.tipAngle.toFixed(1) === '21.8' && s.support.length === 4 && s.support.every((p) => near(p[1], 0)), 'its outline is the four base corners');
ok(near(Math.hypot(...s.tipEdge[0].map((v, k) => v - s.tipEdge[1][k])), 40), 'the tipping edge is an edge of the base');
// lying on a 40 x 100 face
s = stability({ points: [tall], com: [0, 50, 0], normal: [1, 0, 0] });
ok(near(s.height, 20) && near(s.tipAngle, 45) && near(s.area, 4000), 'box on its side: 20 high, 45°');
ok(near(Math.hypot(...s.tipEdge[0].map((v, k) => v - s.tipEdge[1][k])), 100), 'it tips about a long edge');
// the center of mass outside
s = stability({ points: [tall], com: [30, 50, 0], normal: UP });
ok(s.inside === false && s.tipAngle === 0 && near(s.margin, 10), 'outside the support: falls, 10 mm out');
// matrix placement: the same box turned onto its side by a matrix (x -> y)
const M = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
s = stability({ points: [{ ...tall, matrix: M }], com: [-50, 0, 0], normal: UP });
ok(near(s.height, 20) && near(s.tipAngle, 45), 'a placed (turned) mesh');
// a line and a point, plain points
s = stability({ points: [[0, 0, 0], [10, 0, 0], [20, 0, 0], [5, 8, 3]], com: [10, 4, 0], normal: UP });
ok(s.unstable === 'line' && s.support.length === 2 && near(s.height, 4), 'three points in a line: line');
s = stability({ points: [[0, 0, 0], [5, 8, 3]], com: [0, 4, 0], normal: UP });
ok(s.unstable === 'point', 'one point');
// three feet: right triangle 30 x 40, center of mass over (10, 10)
s = stability({ points: [[0, 0, 0], [30, 0, 0], [0, 0, 40], [10, 20, 10]], com: [10, 20, 10], normal: UP });
ok(s.inside && near(s.area, 600) && near(s.margin, (120 - 40 - 30) / 5, 1e-9) && near(s.tipAngle, deg(Math.atan(10 / 20))), 'three-point rest: 600 mm², nearest edge 10 away');
// tolerance: a fourth foot 0.04 up counts, 0.06 up does not
const feet = (h) => [[0, 0, 0], [10, 0, 0], [0, 0, 10], [10, h, 10]];
ok(near(stability({ points: feet(0.04), com: [5, 5, 5], normal: UP }).area, 100), 'a foot 0.04 mm up touches');
ok(near(stability({ points: feet(0.06), com: [5, 5, 5], normal: UP }).area, 50), 'a foot 0.06 mm up does not');
ok(near(stability({ points: feet(0.06), com: [5, 5, 5], normal: UP, tol: 0.1 }).area, 100), 'with a 0.1 mm tolerance it does');
// two blocks of different density: 1 g/cm3 block 10x10x10 at x 0..10, 8 g/cm3 block beside it up on top of nothing
const a = box([0, 0, 0], [10, 10, 10]), b = box([10, 5, 0], [30, 15, 10]);
const placed = [ME.placeMass(ME.meshMass(a), null, 1), ME.placeMass(ME.meshMass(b), null, 8)];
const both = ME.combineMass(placed);
ok(near(both.centre[0], (1 * 5 + 16 * 20) / 17, 1e-9), 'the assembly center of mass is mass-weighted');
s = stability({ points: [a, b], com: both.centre, normal: UP });
ok(s.inside === false && near(s.area, 100), 'the heavy overhang tips the pair over');
s = stability({ points: [a, b], com: ME.combineMass(placed.map((p) => ({ ...p, mass: p.mass > 5 ? 0.1 : 1 }))).centre, normal: UP });
ok(s.inside === true, 'with a light overhang it stands');
// a faceted cylinder lying on its side: the facet rows within 0.05 mm of the lowest line do not make a foot
for (const [r, n] of [[10, 64], [10, 256], [100, 360]]) {
  const pos = [], idx = [];
  for (let i = 0; i < n; i++) for (const x of [0, 40]) pos.push(x, r * Math.sin(2 * Math.PI * i / n), r * Math.cos(2 * Math.PI * i / n));
  for (let i = 0; i < n; i++) { const p = 2 * i, q = 2 * ((i + 1) % n); idx.push(p, p + 1, q + 1, p, q + 1, q); }
  s = stability({ points: [{ positions: new Float32Array(pos), indices: idx }], com: [20, 0, 0], normal: UP });
  ok(s.unstable === 'line' && near(s.height, r, 1e-5), `cylinder r ${r}, ${n} facets: rests on a line (${s.unstable || s.area})`);
}
ok(stability({ points: [], com: [0, 0, 0], normal: UP }) === null, 'no points: null');

// rows of the card
const rows = (x) => ME.stabilityRows(x).map((r) => r.join(': '));
ok(rows(stability({ points: [tall], com: [0, 50, 0], normal: UP })).join(' | ') === 'Support area: 1600 mm² | Center of mass height: 50 mm | Tipping angle: 21.8° | Result: Stands; tips about the edge shown', 'rows standing');
ok(rows(stability({ points: [tall], com: [30, 50, 0], normal: UP })).some((r) => /Falls over as it stands/.test(r)), 'rows falling');
ok(rows(stability({ points: [[0, 0, 0], [10, 0, 0]], com: [5, 4, 0], normal: UP })).some((r) => /Rests on a line: it rolls or rocks/.test(r)), 'rows line');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
