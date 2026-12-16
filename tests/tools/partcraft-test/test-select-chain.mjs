#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: node
/**
 * test-select-chain.mjs — 0.15 ORS4.34, PartCraft's half: tangent chains, loop edges and sharp edges (select-chain.js, the rule words `sharp` and `tangent`).
 *   - a box and a box with its four upright edges rounded, built on the mesh kernel;
 *   - turn angles: 90 at a square corner, 0 where a round runs into a flat side (read from the mesh), unknown without the mesh;
 *   - the tangent chain of an edge (round the whole rim) and of a face (round the sides), loop edges (border and hole), sharp edges by angle;
 *   - the same words as rules (`edges where sharp > 45`, `tangent`) and bad ones refused in words.
 *   node tools/partcraft-test/test-select-chain.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const section = (s) => console.log('\n== ' + s);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const C = await import(DEV + 'select-chain.js'), R = await import(DEV + 'select-rules.js'), SC = await import(DEV + 'script.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const rect = (L, W, extra = '') => `pcscript 1\npart "B"\nsketch S1\n  on top\n  point p1 0, 0\n  point p2 ${L}, 0\n  point p3 ${L}, ${W}\n  point p4 0, ${W}\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\n${extra}`;
const hole = '  point pc 20, 15\n  circle c1 pc 4\n';
const tail = (steps) => `extrude E1\n  sketch S1\n  depth 20\n${steps}`;
const build = (text) => { const { part } = SC.scriptToPart(text); return K.regenerate(part, M); };
const withMesh = (r) => ({ faces: r.faces, edges: r.edges, mesh: r.mesh, triFace: r.mesh.triFace });
const flat = (r) => ({ faces: r.faces, edges: r.edges });

const box = build(rect(40, 30) + tail(''));
const round = build(rect(40, 30) + tail('fillet F1\n  edges where vertical\n  r 5\n'));
const holed = build(rect(40, 30, hole) + tail(''));
ok(box.edges.length === 12, 'the box has 12 edges', box.edges.length);
ok(round.faces.filter((f) => f.type === 'cylinder').length === 4, 'the rounded box has 4 round faces');

section('Turn angles');
{
  const t = C.turnAngles(flat(box));
  ok(t.length === 12 && t.every((a) => Math.abs(a - 90) < 1e-6), 'box: every edge turns 90 degrees', t);
  const rf = C.turnAngles(flat(round)), rm = C.turnAngles(withMesh(round));
  ok(rf.filter((a) => a === null).length === 16 && rf.filter((a) => a !== null).length === 8, 'rounded box without a mesh: the 16 edges against a round face are unknown, the 8 flat-to-flat ones are 90', rf.filter((a) => a === null).length);
  ok(rm.every((a) => a !== null), 'with the mesh every edge has a turn');
  ok(rm.filter((a) => a < 5).length === 8 && rm.filter((a) => Math.abs(a - 90) < 3).length === 16, 'rounded box: 8 smooth upright edges, 16 edges of the rims at 90 degrees', rm.map((a) => Math.round(a)));
}

section('Sharp edges');
{
  ok(C.sharpEdges(flat(box), 30).length === 12 && C.sharpEdges(flat(box), 95).length === 0 && C.sharpEdges(flat(box), 89).length === 12, 'box: sharp over 30 = 12, over 95 = 0');
  ok(C.sharpEdges(withMesh(round), 30).length === 16 && C.sharpEdges(withMesh(round), 10).length === 16, 'rounded box with the mesh: 16 sharp, the 8 smooth ones are not');
  const e = (b, rule) => R.edgeIndicesOf(b, rule);
  ok(e(flat(box), 'sharp').length === 12 && e(flat(box), 'sharp > 45').length === 12 && e(flat(box), 'sharp > 90.5').length === 0 && e(flat(box), 'sharp < 10').length === 0, 'rule words: sharp, sharp > 45, > 90.5, < 10 on the box');
  ok(e(withMesh(round), 'tangent').length === 8 && e(withMesh(round), 'sharp').length === 16, 'rule words with the mesh: tangent 8, sharp 16');
  ok(e(flat(round), 'tangent').length === 0 && e(flat(round), 'sharp').length === 8, 'without the mesh an unknown edge never matches (no guess): sharp 8, tangent 0', e(flat(round), 'sharp').length);
  ok(e(withMesh(round), 'sharp and vertical').length === 0 && e(withMesh(round), 'sharp and of top').length === 8, 'combines with the other words: sharp and of top = the 8 rim edges');
  let msg = null; try { e(flat(box), 'sharp = 30'); } catch (x) { msg = x instanceof R.RuleError ? x.message : 'WRONG'; }
  ok(msg && /sharp > 45/.test(msg), 'sharp = n is refused in words', msg);
  ok(e(flat(box), 'sharp').join() === e(flat(box), 'not tangent').join(), 'not tangent = sharp on the box');
}

section('Tangent chains');
{
  const body = withMesh(round);
  const top = body.edges.findIndex((x, i) => x.type === 'line' && Math.abs(x.a[1] - 20) < 1e-6 && Math.abs(x.b[1] - 20) < 1e-6);
  const chain = C.tangentEdges(body, top);
  ok(chain.length === 8 && chain.every((i) => Math.abs(body.edges[i].a[1] - 20) < 1e-6), 'a line of the top rim: the chain is the whole rim, 4 lines and 4 arcs', chain.length);
  ok(chain.filter((i) => body.edges[i].type === 'line').length === 4 && chain.filter((i) => body.edges[i].type === 'circle').length === 4, 'the rim is 4 lines and 4 arcs');
  const sq = build(rect(40, 30) + tail(''));
  const s0 = C.tangentEdges(flat(sq), 0);
  ok(s0.length === 1, 'a square corner stops the chain: one edge', s0);
  const arc = body.edges.findIndex((x) => x.type === 'circle' && Math.abs(x.a[1] - 20) < 1e-6);
  ok(C.tangentEdges(body, arc).length === 8, 'starting from an arc gives the same rim');
  const up = body.edges.findIndex((x) => x.type === 'line' && Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[2] - x.b[2]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) > 10);
  ok(C.tangentEdges(body, up).length === 1, 'an upright seam edge between a round and a side: its neighbours turn, so a chain of one', C.tangentEdges(body, up));
  ok(C.tangentEdges(body, 999).length === 0, 'an edge that is not there: nothing');
  // faces
  const side = body.faces.findIndex((f) => f.type === 'plane' && Math.abs(f.n[0]) > 0.9);
  const faces = C.tangentFaces(body, side);
  ok(faces.length === 8 && faces.every((i) => body.faces[i].type === 'cylinder' || (body.faces[i].type === 'plane' && Math.abs(body.faces[i].n[1]) < 0.01)), 'a side face: the 4 sides and 4 rounds run on smoothly', faces.length);
  const top2 = body.faces.findIndex((f) => f.type === 'plane' && f.n[1] > 0.9);
  ok(C.tangentFaces(body, top2).length === 1, 'the top face has nothing smooth beside it');
  ok(C.tangentFaces(flat(round), side).length === 1, 'without the mesh a round face is unknown: no chain across it');
}

section('Loop edges');
{
  const body = withMesh(holed);
  const rim = body.edges.findIndex((x) => x.type === 'circle' && Math.abs(x.a[1] - 20) < 1e-6);
  const outerTop = body.edges.findIndex((x) => x.type === 'line' && Math.abs(x.a[1] - 20) < 1e-6 && Math.abs(x.b[1] - 20) < 1e-6);
  const l1 = C.loopEdges(body, rim), l2 = C.loopEdges(body, outerTop);
  ok(l1.length === 1 && l1[0] === rim, 'the hole rim is a loop on its own', l1);
  ok(l2.length === 4 && !l2.includes(rim), 'the outer border of the top face is 4 edges and does not include the hole', l2);
  const sideEdge = body.edges.findIndex((x) => x.type === 'line' && Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[2] - x.b[2]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) > 10);
  ok(C.loopEdges(body, sideEdge).length === 4, 'an upright edge: the loop is on a side face, its 4 edges', C.loopEdges(body, sideEdge));
  const rb = withMesh(round);
  const top = rb.edges.findIndex((x) => x.type === 'line' && Math.abs(x.a[1] - 20) < 1e-6 && Math.abs(x.b[1] - 20) < 1e-6);
  ok(C.loopEdges(rb, top).length === 8, 'rounded box: the top border is 8 edges');
  const top3 = C.loopEdges(rb, top, { face: rb.edges[top].faces.find((n) => rb.faces.find((f) => f.name === n).type === 'plane' && rb.faces.find((f) => f.name === n).n[1] > 0.9) });
  ok(top3.length === 8, 'a named face gives the loop on that face');
  ok(C.loopEdges(rb, 999).length === 0, 'an edge that is not there: nothing');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
