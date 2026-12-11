#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.302: run-ends.js (no DOM, no IFC). */
import { endsFromPorts, sweepEnds, nearestEnd, compareEnds, heightDifference, distanceMm } from '../../public_html/assets/apps/bimcraft/dev/run-ends.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const runs = [{ guid: 'R1', kind: 'pipe', system: 'cw' }, { guid: 'R2', kind: 'duct', system: 'supply' }, { guid: 'R3', kind: 'duct', system: 'tray' }];
const ports = [
  { id: 1, role: 'run', run: 'R1', storey: 5, at: [1000, 2000, 300], connectedTo: null, kind: 'pipe', shape: 'round', size: 50, w: 50, h: 50, owner: 11 },
  { id: 2, role: 'run', run: 'R1', storey: 5, at: [3000, 2000, 300], connectedTo: 9, kind: 'pipe', shape: 'round', size: 50, w: 50, h: 50, owner: 12 },
  { id: 3, role: 'run', run: 'R2', storey: 5, at: [3000, 2500, 3000], connectedTo: null, kind: 'duct', shape: 'rect', w: 200, h: 100, owner: 13 },
  { id: 4, role: 'equipment', storey: 5, at: [0, 0, 500], connectedTo: 4, kind: 'pipe', shape: 'round', w: 25, name: 'supply', owner: 14, ownerName: 'AHU-1' },
  { id: 5, role: 'other', storey: null, at: [10, 20, 30], connectedTo: null, kind: 'duct', shape: 'round', w: 300, owner: 15 },
  { id: 6, role: 'other', storey: null, at: [10, 20, 30], connectedTo: 3, kind: 'duct', owner: 16 },
  { id: 7, role: 'run', run: 'R3', storey: 5, at: [500, 500, 2500], connectedTo: null, kind: 'duct', shape: 'rect', w: 300, h: 60, owner: 17 },
  { id: 8, role: 'run', run: 'R1', storey: 5, at: ['x', 1, 1], connectedTo: null, owner: 18 },
];
const e = endsFromPorts({ ports, runs, worldOf: (s, p) => (s === 5 ? [p[0] + 100, p[1] + 200, p[2] + 1000] : p) });
ok(e.length === 5, 'open run ends, equipment connections and open foreign ports; connected run ends and bad rows left out', e.map((x) => x.owner));
ok(!e.some((x) => x.owner === 12 || x.owner === 16 || x.owner === 18), 'a connected end, a connected foreign port and a bad point are not ends');
const pipe = e.find((x) => x.owner === 11);
ok(pipe.kind === 'pipe' && pipe.open && near(pipe.point[0], 1100) && near(pipe.point[2], 1300) && pipe.shape === 'round', 'a pipe end is placed by the storey (world mm)', pipe);
ok(e.find((x) => x.owner === 14).kind === 'equipment' && e.find((x) => x.owner === 14).ownerName === 'AHU-1', 'equipment keeps its owner name');
ok(e.find((x) => x.owner === 17).kind === 'tray', 'a tray run end is a tray');
ok(e.find((x) => x.owner === 15).point.join() === '10,20,30', 'a foreign port in no storey stays where it is');
// compare
const d1 = e.find((x) => x.owner === 13), d3 = e.find((x) => x.owner === 17);
ok(compareEnds(pipe, { ...pipe, point: [0, 0, 0] }) === null, 'two ends of the same kind, shape and size: no note');
ok(compareEnds(pipe, d1).why === 'kind', 'a pipe against a duct: kind');
ok(compareEnds(d1, { ...d1, shape: 'round', w: 200, h: 200 }).why === 'shape', 'rect against round: shape');
ok(compareEnds(d1, d3).why === 'kind', 'a duct against a tray: kind');
ok(compareEnds(d1, { ...d1, w: 300, h: 60 }).why === 'size', 'rect 200x100 against 300x60: size');
ok(compareEnds(d1, { ...d1, w: 200.4 }) === null, 'a size within 1 mm is the same');
ok(compareEnds(e.find((x) => x.owner === 14), { ...pipe, w: 25, h: 25 }) === null, 'equipment against a pipe of the same size: nothing to say about kind');
// distance
ok(near(heightDifference(pipe, d1), d1.point[2] - pipe.point[2]) && near(heightDifference(pipe, d1), 2700), 'height difference = IFC Z of b minus a', heightDifference(pipe, d1));
ok(near(distanceMm({ point: [0, 0, 0] }, { point: [3000, 4000, 0] }), 5000), 'distance 3-4-5');
// sweeps
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
let s = sweepEnds({ profile: { type: 'circle', r: 25, at: [0, 0] }, position: { origin: [0, 0, 0] }, dir: [0, 0, 1], depth: 2000 }, I);
ok(s && s.length === 2 && near(s[1].point[2], 2000) && s[0].shape === 'round' && s[0].w === 50 && s[0].source === 'sweep', 'an extruded circle: two caps 2000 apart, round, 50 wide', s);
const M = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1000, 2000, 300, 1];   // turned 90 degrees, then moved
s = sweepEnds({ profile: { type: 'rect', x: 200, y: 100, at: [0, 0] }, position: { origin: [0, 0, 0], axis: [1, 0, 0], ref: [0, 1, 0] }, dir: [0, 0, 1], depth: 1500 }, M);
ok(s && near(s[0].point[0], 1000) && near(s[0].point[1], 2000) && near(s[1].point[0], 1000) && near(s[1].point[1], 3500), 'a turned and moved box: the far cap is 1500 along the solid axis, in the element frame then the world', s);
ok(s[0].shape === 'rect' && s[0].w === 200 && s[0].h === 100, 'rect shape and sides');
s = sweepEnds({ profile: { type: 'circle', r: 25, at: [10, 0] }, position: { origin: [100, 0, 0] }, dir: [0, 0, 1], depth: 100 }, I);
ok(s && near(s[0].point[0], 110), 'the profile centre is where its own position says');
ok(sweepEnds({ profile: { type: 'arbitrary' }, dir: [0, 0, 1], depth: 10 }, I) === null, 'a free-form profile gives no end');
ok(sweepEnds({ profile: { type: 'circle', r: 25, at: [0, 0] }, dir: [0, 0, 1], depth: 0 }, I) === null, 'no depth, no end');
ok(sweepEnds({ profile: { type: 'circle', r: 0, at: [0, 0] }, dir: [0, 0, 1], depth: 10 }, I) === null, 'no radius, no end');
ok(sweepEnds(null, I) === null && sweepEnds({}, I) === null, 'nothing is nothing');
s = sweepEnds({ profile: { type: 'ellipse', a: 100, b: 50, at: [0, 0] }, dir: [0, 0, 1], depth: 10 }, I);
ok(s && s[0].shape === 'oval' && s[0].w === 200 && s[0].h === 100, 'an ellipse is an oval, long side first');
// snap
const proj = (p) => [p[0] / 10, p[1] / 10];
const ends = [{ point: [1000, 1000, 0], id: 'a' }, { point: [1100, 1000, 0], id: 'b' }, { point: [9000, 9000, 0], id: 'c' }];
ok(nearestEnd(ends, [101, 100], proj, 16).end.id === 'a' && nearestEnd(ends, [108, 100], proj, 16).end.id === 'b', 'the nearest end on screen wins');
ok(nearestEnd(ends, [300, 300], proj, 16) === null, 'nothing within the pixel limit');
ok(nearestEnd(ends, [100, 100], (p) => (p[0] > 5000 ? null : proj(p)), 16).end.id === 'a', 'an end that cannot be projected is skipped');
ok(nearestEnd([], [0, 0], proj) === null && nearestEnd(null, [0, 0], proj) === null, 'no ends');
console.log(`run-ends: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
