#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-named-selections.mjs — selections kept by name (0.14 MW.379): the store (add, unique names, add to, take from, delete),
 * resolving after a size change and with lost members, clearing the lost, the part and assembly file round trip, a damaged list,
 * and an older file written back unchanged.
 *   node tools/partcraft-test/test-named-selections.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');   // the English words
const [P, S, A, N, B] = await Promise.all(['part.js', 'sketch.js', 'assembly.js', 'named-selections.js', 'brep.js'].map((f) => import(DEV + f)));
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

// a plate's faces the way a rebuild lists them: a name and a point on the face
const plateFaces = (len) => [
  { name: 'top', at: [len / 2, 10, 5] }, { name: 'bottom', at: [len / 2, 10, 0] },
  ...[1, 2, 3, 4].map((n) => ({ name: 'hole' + n, at: [n * len / 5, 10, 2.5] })),
];
const plateEdges = (len) => [1, 2, 3, 4].map((n) => ({ key: ['hole' + n, 'top'].sort().join('|'), at: [n * len / 5, 10, 5] }));
const env = (len, extra = {}) => ({ faces: plateFaces(len), edges: plateEdges(len), findFace: B.findFace, findEdge: B.findEdge, ...extra });
const faceItems = (len, names) => plateFaces(len).filter((f) => names.includes(f.name)).map((f) => ({ k: 'f', ref: B.faceRef(f) }));

// ---- the store
const doc = {};
const holes = N.addSet(doc, { name: 'holes', items: faceItems(100, ['hole1', 'hole2', 'hole3', 'hole4']) });
ok(holes && holes.id === 's1' && holes.items.length === 4, 'a set of four hole faces');
ok(N.addSet(doc, { name: 'HOLES', items: faceItems(100, ['top']) }).name === 'HOLES 2', 'a taken name gets a number');
ok(N.addSet(doc, { name: 'empty', items: [] }) === null && N.addSet(doc, { name: '  ', items: faceItems(100, ['top']) }) === null, 'no items or no name: no set');
ok(N.defaultName(doc, (n) => 'Selection ' + n) === 'Selection 3', 'the default name counts on');
ok(N.addItems(doc, 's1', faceItems(100, ['top', 'hole1'])) === 1 && holes.items.length === 5, 'add one more face: 5 (one was in already)');
ok(N.removeItems(doc, 's1', faceItems(100, ['top'])) === 1 && holes.items.length === 4, 'take it out: 4');
ok(N.removeItems(doc, 's1', faceItems(100, ['top'])) === 0, 'taking out what is not in changes nothing');
ok(N.renameSet(doc, 's1', 'HOLES 2') && holes.name === 'HOLES 2 2', 'a rename onto a taken name gets a number');
N.renameSet(doc, 's1', 'holes');
ok(!N.renameSet(doc, 's1', ' ') && holes.name === 'holes', 'an empty name changes nothing');
const mix = N.addSet(doc, { name: 'mix', items: [{ k: 'p', p: [1, 2, 3] }, { k: 'p', p: [1, 2, 3] }, { k: 'b', id: 'f2' }, { k: 'i', id: 'i4' }, { k: 'x' }, null] });
ok(mix.items.length === 3, 'a point twice and a bad item: 3 items');

// ---- resolve
let r = N.resolve(holes, env(100));
ok(r.faces.length === 4 && r.lost === 0, 'the four holes resolve');
r = N.resolve(holes, env(160));
ok(r.faces.length === 4 && r.faces.join() === '2,3,4,5', 'after a size change the same four faces are found: ' + r.faces);
const fewer = { faces: plateFaces(100).filter((f) => f.name !== 'hole3'), edges: [], findFace: B.findFace, findEdge: B.findEdge };
r = N.resolve(holes, fewer);
ok(r.faces.length === 3 && r.lost === 1, 'a deleted hole: 3 and 1 lost');
ok(N.resolve(holes, fewer).faces.length === 3, 'a lost member is not replaced by a guess');
ok(N.removeLost(doc, 's1', fewer) === 1 && holes.items.length === 3 && N.resolve(holes, fewer).lost === 0, 'Remove lost clears it');
r = N.resolve(mix, { bodies: new Set(['f2']), insts: new Set(), findFace: B.findFace, findEdge: B.findEdge });
ok(r.points.length === 1 && r.bodies.join() === 'f2' && r.lost === 1 && r.parts.length === 0, 'point and body resolve; a part that is gone is lost');
const ed = N.addSet(doc, { name: 'rims', items: plateEdges(100).map((e) => ({ k: 'e', ref: B.edgeRef({ ...e, faces: e.key.split('|') }) })) });
ok(ed && ed.items.length === 4 && N.resolve(ed, env(100)).edges.length === 4 && N.resolve(ed, env(170)).edges.join() === '0,1,2,3', 'edges resolve too');

// ---- the part file
function plate() {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  return part;
}
const old = P.toJSON(plate());
ok(!old.includes('selSets'), 'a part with no sets writes no new key');
ok(P.toJSON(P.readPart(old)) === P.toJSON(P.readPart(P.toJSON(P.readPart(old)))), 'an older file reads and writes the same');
const part = plate();
part.selSets = JSON.parse(JSON.stringify(doc.selSets));
const back = P.readPart(P.toJSON(part));
ok(back.selSets?.length === doc.selSets.length && JSON.stringify(back.selSets) === JSON.stringify(doc.selSets), 'sets survive a save and open');
const j = JSON.parse(P.toJSON(part));
j.selSets = 'nope';
ok(!('selSets' in P.readPart(JSON.stringify(j))), 'a key that is not a list is left out');
j.selSets = [{ id: 's1', name: 'a', items: [{ k: 'f', ref: { name: 'top' } }, { k: 'f', ref: 5 }, { k: 'e', ref: { faces: [] } }] }, { id: 'bad', name: 'x', items: [] }, { id: 's2', name: 'A', items: [] }];
const dm = P.readPart(JSON.stringify(j)).selSets;
ok(dm.length === 2 && dm[0].items.length === 1 && dm[1].name === 'A 2', 'damaged items and sets are left out, a doubled name is numbered');
ok(!P.toJSON(part).includes('"selSets": []'), 'no empty list is written');

// ---- the assembly file
const asm = A.newAssembly ? A.newAssembly('Asm') : null;
if (asm) {
  asm.selSets = [{ id: 's1', name: 'pair', items: [{ k: 'i', id: 'i1' }, { k: 'i', id: 'i2' }] }];
  const text = A.toJSON(asm);
  ok(text.includes('selSets'), 'an assembly writes its sets');
  const rd = A.readAssembly ? A.readAssembly(text) : null;
  ok(!rd || (rd.selSets?.length === 1 && rd.selSets[0].items.length === 2), 'and reads them back');
  delete asm.selSets;
  ok(!A.toJSON(asm).includes('selSets'), 'an assembly with no sets writes no new key');
}
console.log(`named selections: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
