#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.499 lane 1: node tools/bimcraft-test/systems-tree-test.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = await import(pathToFileURL(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/systems-tree.js')).href);
let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const model = {
  systems: [
    { id: 1, kind: 'pipe', key: 'cw', name: 'Cold water', source: [{ id: 90, name: 'Main' }] },
    { id: 2, kind: 'pipe', key: 'hw', name: 'Hot water', source: [] },
    { id: 3, kind: 'duct', key: 'supply', name: 'Supply air', source: [{ id: 91, name: 'AHU' }] },
  ],
  runs: [
    { id: 10, system: 1, size: '1"', length: 2000, ids: [11, 12], open: [] },
    { id: 20, system: 1, size: '1/2"', length: 500, ids: [21], open: [{ id: 21, name: 'Pipe run' }] },
    { id: 22, system: 1, size: '1/2"', length: 700, ids: [23], open: [] },
    { id: 30, system: 3, size: '300x200', length: 4000, ids: [31], open: [] },
    { id: 40, system: null, size: '1/2"', length: 300, ids: [41], open: [{ id: 41, name: 'Loose pipe' }] },
  ],
  fittings: [{ system: 1, what: 'elbow', n: 3, ids: [51, 52, 53] }, { system: 1, what: 'gate', valve: true, n: 1, ids: [54] }],
  served: [{ system: 1, id: 60, name: 'Basin 2' }, { system: 1, id: 61, name: 'Basin 1' }, { system: 1, id: 60, name: 'Basin 2' }],
  loose: [{ id: 70, name: 'Stray' }],
};
const t = T.buildSystemsTree(model);
ok(t.kinds.map((k) => k.kind).join() === 'pipe,duct', 'kinds in order, empty kind left out');
const cw = t.kinds[0].systems.find((s) => s.key === 'cw');
ok(t.kinds[0].systems.length === 2 && t.kinds[1].systems.length === 1, 'three systems under their kinds');
ok(cw.runs.map((r) => r.size).join('|') === '1/2"|1"', 'runs by size, naturally ordered');
ok(cw.runs[0].n === 2 && cw.runs[0].length === 1200 && cw.total === 3200, 'counts and lengths add up');
ok(cw.fittings[0].what === 'elbow' && cw.fittings[0].n === 3 && cw.fittings[1].valve, 'fittings then valves, counted');
ok(cw.served.map((s) => s.name).join() === 'Basin 1,Basin 2', 'served listed once each, sorted');
ok(cw.ids.length === 8 && cw.ids.includes(54), 'ids per system hold runs and fittings');
const m = T.treeMarks(t);
ok(m.some((x) => x.type === 'no-source' && x.systemId === 2), 'a system with no source is marked');
ok(m.some((x) => x.type === 'open-end' && x.id === 21 && x.name === 'Pipe run'), 'open end names the element');
ok(t.notInSystem && t.notInSystem.ids.includes(41) && t.notInSystem.ids.includes(70) && m.some((x) => x.id === 41), 'parts in no system under Not in a system');
ok(T.filterTree(t, 'basin 1').kinds.length === 1 && T.filterTree(t, 'zzz').kinds.length === 0, 'filter');
const two = T.buildSystemsTree({ systems: [{ id: 1, kind: 'pipe', key: 'cw', name: 'Cold' }, { id: 2, kind: 'pipe', key: 'cw', name: 'Cold' }] });
ok(two.kinds[0].systems.length === 2, 'two groups of one network are not merged');
const csv = T.csvText(T.treeCsvRows(t));
ok(csv.split('\n')[0].startsWith('Kind,System') && csv.includes('Cold water,run,1/2"') === false && csv.includes('"1/2"""'), 'csv has header, quotes size marks');
ok(T.buildSystemsTree({}).kinds.length === 0 && T.buildSystemsTree({}).notInSystem === null, 'empty model');
console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
