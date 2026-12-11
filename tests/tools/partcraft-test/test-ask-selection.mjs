#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-ask-selection.mjs — 0.14 MW.214: partcraft/dev/ask-selection.js on a built part (mesh kernel): the facts of faces, edges, points,
 * bodies and features against worked values, the 20 cap, the line under the Ask box.
 *   node tools/partcraft-test/test-ask-selection.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { partModules, PartSession } from '../cli/headless/part.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dev = (f) => import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/partcraft/dev', f)).href);
const m = await partModules();
const I = await dev('i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/partcraft/dev/lang/en.json'), 'utf8')) });
const S = await dev('sketch.js'), A = await dev('ask-selection.js');

let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) { pass++; console.log('  ok   ' + msg); } else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// a 100 × 60 × 10 block with a 10 mm hole through its middle
const part = m.P.newPart('Block');
const bs = S.newSketch(); S.addRect(bs, [0, 0], [100, 60]);
const sk = m.P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bs });
const ex = m.P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: 10 });
const hs = S.newSketch(); S.addPoint(hs, 50, 30);
const hsk = m.P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: hs });
const hole = m.P.addFeature(part, 'hole', { sketch: hsk.id, kind: 'simple', d: 10, through: true });
const regen = new PartSession(part, m).regen();
const faces = regen.faces, edges = regen.edges;
const cyl = faces.findIndex((f) => f.type === 'cylinder');
const top = faces.findIndex((f) => f.name === ex.id + '.end');
const long = edges.findIndex((e) => e.type === 'line' && e.faces.includes(ex.id + '.end') && near(e.len, 100, 1e-6));
const rim = edges.findIndex((e) => e.type === 'circle' && e.faces.includes(ex.id + '.end'));
ok(cyl >= 0 && top >= 0 && long >= 0 && rim >= 0, 'the part built: hole face, top face, a long top edge, the hole rim', [cyl, top, long, rim]);
const ask = (o) => A.selectionOf({ part, regen, ...o });
const F = (i) => ({ kind: 'face', face: i }), E = (i) => ({ kind: 'edge', edge: i });

let s = ask({ multi: [F(cyl), E(long)] });
const [face, edge] = s.items;
ok(s.items.length === 2 && s.counts.face === 1 && s.counts.edge === 1 && s.more === 0, 'a face and an edge: two items', s.counts);
ok(face.kind === 'face' && face.geom.type === 'cylinder' && face.geom.radius === 5 && near(Math.abs(face.geom.axis.direction[1]), 1, 1e-12), 'the hole face: cylinder, radius 5, axis up', face.geom);
ok(face.geom.fromFacets === true && face.geom.area < 2 * Math.PI * 5 * 10 + 1e-9 && near(face.geom.area, 2 * Math.PI * 5 * 10, 1), 'its area is 2π·5·10 from the facets, and says so', face.geom.area);
ok(face.of === hole.id && face.label === hole.name && face.handle === 'F' + cyl && face.id === faces[cyl].name && face.ref.name === faces[cyl].name && face.ref.at.length === 3, 'it names the hole, its handle and its ref', face);
ok(edge.kind === 'edge' && edge.geom.type === 'straight' && near(edge.geom.length, 100, 1e-9) && near(Math.hypot(...edge.geom.to.map((v, i) => v - edge.geom.from[i])), 100, 1e-9) && !edge.geom.fromFacets, 'the top edge: straight, 100 mm, its end points', edge.geom);
ok(edge.ref.faces.length === 2 && edge.id === edge.ref.faces.join('|') && edge.of === ex.id, 'its ref is the two face names, its feature the extrude', edge);
s = ask({ pick: F(top) });
ok(s.items[0].geom.type === 'flat' && near(Math.abs(s.items[0].geom.normal[1]), 1, 1e-12) && near(s.items[0].geom.area, 6000 - Math.PI * 25, 1), 'the top face: flat, normal up, 6000 less the hole', s.items[0].geom);
s = ask({ pick: E(rim) });
ok(s.items[0].geom.type === 'circle' && s.items[0].geom.radius === 5 && s.items[0].geom.length === 2 * Math.PI * 5 && !s.items[0].geom.from, 'the hole rim: a circle, length 2πr to 64 bits, no end points', s.items[0].geom);
const q = A.edgeGeom({ type: 'circle', circ: { c: [0, 0, 0], n: [0, 0, 1], r: 2 }, a: [2, 0, 0], at: [2 * Math.cos(Math.PI * 0.6), 2 * Math.sin(Math.PI * 0.6), 0], b: [0, -2, 0] }, true);
ok(q.type === 'arc' && near(q.length, 2 * 1.5 * Math.PI, 1e-12) && q.from && q.to, 'a three quarter arc: 3π, with end points', q);
ok(A.faceGeom({ type: 'torus', area: 1 }, true).type === 'other' && A.edgeGeom({ type: 'curve', len: 3 }, false).type === 'other', 'a surface or curve with no word of its own says "other"');
s = ask({ pick: { kind: 'point', p: [1 / 3, 10, 0] } });
ok(s.items[0].kind === 'point' && s.items[0].geom.at[0] === 1 / 3 && s.items[0].id === '0.333333,10,0', 'a point: its coordinates, full precision in the facts', s.items[0]);
s = ask({ pick: { kind: 'body', comp: 0, count: 1 }, bodyName: () => 'Whole part' });
ok(s.items[0].kind === 'body' && s.items[0].label === 'Whole part', 'a body', s.items[0]);
s = ask({ sel: { kind: 'feature', id: ex.id } });
ok(s.items.length === 1 && s.items[0].kind === 'feature' && s.items[0].id === ex.id && s.items[0].label === ex.name, 'a feature, as before', s.items);
ok(!ask({}).items.length && !ask({ sel: { kind: 'plane', name: 'top' } }).items.length && !ask({ mode: 'assembly', pick: F(top) }).items.length, 'nothing, a base plane or an assembly: nothing');
ok(ask({ mode: 'sketch', sel: { kind: 'feature', id: sk.id }, pick: F(top) }).items.map((x) => x.kind).join() === 'feature', 'in a sketch an old 3D pick is not sent');
s = ask({ multi: Array.from({ length: 23 }, (_, i) => E(i % edges.length)) });
ok(s.items.length === 20 && s.more === 3 && s.counts.edge === 23, 'more than 20: the first 20 and more: 3', [s.items.length, s.more]);
const line = (o) => A.selectionLine(ask(o), 'en', I.t);
ok(line({ multi: [F(cyl), E(long)] }) === 'With your question: 1 face and 1 edge', 'the line: 1 face and 1 edge', line({ multi: [F(cyl), E(long)] }));
ok(line({ multi: [F(cyl), F(top), E(long)] }) === 'With your question: 2 faces and 1 edge', 'plurals', line({ multi: [F(cyl), F(top), E(long)] }));
ok(line({}) === '', 'nothing selected: no line');
ok(/23 edges\. The first 20 are sent\./.test(line({ multi: Array.from({ length: 23 }, () => E(long)) })), 'the line says when only 20 are sent');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
