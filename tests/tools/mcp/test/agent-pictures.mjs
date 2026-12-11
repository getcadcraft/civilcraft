#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
// MW.423: verified save, numbered marks, region maths, view_mark / since. Node only (pure parts of agent-pictures.js).
//   node tools/mcp/test/agent-pictures.mjs
import crypto from 'node:crypto';
import { cadModules } from '../../cli/headless/cad.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const dir = path.resolve(import.meta.dirname, '../../../public_html/assets/apps/cadcraft/dev');
const P = await import(pathToFileURL(path.join(dir, 'agent-pictures.js')).href);
const m = await cadModules();
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log('FAIL ' + msg); } else console.log('ok   ' + msg); };

const doc = new m.Doc(); doc.load({ meta: { name: 'T' } });
doc.addLayer({ name: 'Walls', color: 1 });
doc.change('t', () => { for (let i = 0; i < 20; i++) doc.add(i % 2 ? { type: 'circle', cx: i * 10, cy: 5, r: 3, layer: i % 4 ? '0' : 'Walls' } : { type: 'line', x1: i * 10, y1: 0, x2: i * 10 + 8, y2: 10, layer: '0' }); });
const extents = m.A?.extentsOf || ((await import(pathToFileURL(path.join(dir, 'plot.js')).href)).extentsOf);
const env = { readBytes: m.A.readDrawingBytes, makeDoc: () => new m.Doc(), extents };

// verified save: DXF 2000 text, DWG, then corrupted bytes
const dxf = new TextEncoder().encode(m.writeDxf2000(doc).text);
let v = await P.verifySaved(dxf, 'x.dxf', doc, env);
ok(v.verified === true && v.bytes === dxf.length && v.differences.length === 0, 'dxf2000: verified true (' + JSON.stringify(v.counts?.found) + ')');
ok(v.sha256 === crypto.createHash('sha256').update(dxf).digest('hex'), 'sha256 equals the hash computed outside');
const dwg = m.saveDwg(doc, { version: '2000' }).bytes;
v = await P.verifySaved(dwg, 'x.dwg', doc, env);
ok(v.verified === true, 'dwg 2000: verified true ' + JSON.stringify(v.differences));
// corrupt: drop a few lines of text => objects lost
const txt = new TextDecoder().decode(dxf), cut = txt.indexOf('CIRCLE'); 
const broken = new TextEncoder().encode(txt.slice(0, cut) + txt.slice(txt.indexOf('ENDSEC', cut)));
v = await P.verifySaved(broken, 'x.dxf', doc, env);
ok(v.verified === false && v.differences.some((d) => d.code === 'count'), 'cut file: verified false, count difference');
v = await P.verifySaved(new Uint8Array([1, 2, 3, 4]), 'x.dwg', doc, env);
ok(v.verified === false && v.differences[0].code === 'unreadable', 'garbage: verified false, unreadable (an answer, not a throw)');

// marks
const plan = P.planMarks(doc.model.values(), { blocks: doc.blocks, project: (x, y) => ({ x: x * 4, y: 100 - y * 4 }), w: 800, h: 100 });
ok(plan.tags.length + plan.unmarked === 20 && plan.tags.every((t, i) => t.n === i + 1), 'marks: numbered 1..n, ' + plan.tags.length + ' tags + ' + plan.unmarked + ' unmarked = 20');
const t3 = plan.tags[2]; ok(doc.get(t3.id) && doc.get(t3.id).type === t3.type, 'tag 3 maps to a real object');
const crowd = P.planMarks(doc.model.values(), { blocks: doc.blocks, project: () => ({ x: 50, y: 50 }), w: 100, h: 100 });
ok(crowd.tags.length === 1 && crowd.unmarked === 19, 'overlapping tags thinned, counted');
const only = P.planMarks(doc.model.values(), { blocks: doc.blocks, project: (x, y) => ({ x: x * 4, y: 50 }), w: 800, h: 100, only: [plan.tags[4].id] });
ok(only.tags.length === 1 && only.tags[0].id === plan.tags[4].id, 'marks list of handles tags only those');
const out = P.planMarks(doc.model.values(), { blocks: doc.blocks, project: () => ({ x: -5, y: 5 }), w: 100, h: 100 });
ok(out.tags.length === 0, 'objects outside the picture are not tagged');

// region maths
const r = P.boxFromRegion([10, 20, 0, 0], 1000);
ok(r.box.minX === 0 && r.box.maxY === 20 && r.width === 500 && r.height === 1000 && r.k === 50, 'region: box ordered, 1000 px on the long side, k = 50');
let thrown = ''; try { P.boxFromRegion([1, 1, 1, 5], 500); } catch (e) { thrown = e.message; }
ok(thrown === 'region_empty', 'empty region refused');

// since
const state = (await import(pathToFileURL(path.join(dir, 'agents.js')).href)).elementState;
const snap = P.snapshotSpace(doc.model.values(), state);
const line = [...doc.model.values()].find((e) => e.type === 'line');
const gone = [...doc.model.values()].find((e) => e.type === 'circle');
let added;
doc.change('t2', () => { doc.update(line.id, { x2: line.x2 + 5 }); added = doc.add({ type: 'circle', cx: 1, cy: 1, r: 1, layer: '0' }); doc.remove(gone.id); });
const d = P.diffSince(snap, doc.model.values(), state);
ok(d.changed.length === 1 && d.changed[0] === line.id, 'since: moved line is changed');
ok(d.added.length === 1 && d.added[0] === (added.id ?? added), 'since: new circle is added');
ok(d.removed.length === 1 && d.removed[0] === gone.id, 'since: deleted circle is removed');
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
