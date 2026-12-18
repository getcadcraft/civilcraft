#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-hidden-hover.mjs — 0.16 MW.898: which edges belong to the body under the pointer (bodies.js bodyEdgeSet).
 *   node tools/partcraft-test/test-hidden-hover.mjs */
const { bodyEdgeSet } = await import('../../public_html/assets/apps/partcraft/dev/bodies.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const list = (r) => (r ? [...r.edges].join() : null);

const regen = {
  faceBody: ['A', 'A', 'B', 'B'],
  faces: [{ name: 'a1' }, { name: 'a2' }, { name: 'b1' }, { name: 'b2' }],
  edges: [{ faces: ['a1', 'a2'] }, { faces: ['b1', 'b2'] }, { faces: ['a2'] }, { faces: ['b2'] }],
};
ok(list(bodyEdgeSet(regen, { face: 0 })) === '0,2', 'a face of the first body gives its edges only');
ok(list(bodyEdgeSet(regen, { face: 3 })) === '1,3', 'a face of the second body gives its edges only');
ok(bodyEdgeSet(regen, { face: 3 }).key === 'B', 'the key names the body');
ok(list(bodyEdgeSet(regen, { edge: 3 })) === '1,3', 'on an edge alone the edge tells the body');
ok(bodyEdgeSet(regen, null) === null, 'not over the part');
ok(bodyEdgeSet({ faceBody: ['A', 'A'], faces: [{ name: 'a1' }, { name: 'a2' }], edges: [{ faces: ['a1', 'a2'] }] }, { face: 0 }) === null, 'one body: the whole part');
ok(bodyEdgeSet({ faces: [], edges: [] }, { face: 0 }) === null, 'a build that does not tell bodies apart: the whole part');
ok(bodyEdgeSet(regen, {}) === null, 'a mesh face with no number: the whole part');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
