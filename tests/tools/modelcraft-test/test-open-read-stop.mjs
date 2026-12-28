#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-open-read-stop.mjs: 0.16: STEP, DXF, DWG, Collada, .3dm, NASTRAN, mesh-scene and .modelcraft files read in ModelCraft's
 * open-read-worker.js (run here on worker_threads) give what the page reader gives, the model they make is the same, a stopped
 * read rejects with `openStopped`, ends its worker and delivers nothing later, and without a worker the page reads.
 *   node tools/modelcraft-test/test-open-read-stop.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import * as DWGFX from '../partcraft-test/dwg3d-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(DEV, f)));
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const { readInWorker } = await imp('open-read.js');
const { run } = await imp('open-read-kinds.js');
const { split, put } = await imp('open-read-pieces.js');
const { Model } = await imp('model.js');
const IO = await imp('io.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const sig = (v) => JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? Array.from(x) : x instanceof Map ? ['map', ...x] : x instanceof Set ? ['set', ...x] : typeof x === 'function' ? 'FUNCTION' : x));

const made = [];
const makeWorker = () => {
  const src = `const { parentPort } = require('node:worker_threads'); const q = []; globalThis.self = { postMessage: (m, t) => parentPort.postMessage(m, t) };
    parentPort.on('message', (d) => (self.onmessage ? self.onmessage({ data: d }) : q.push(d)));
    import(${JSON.stringify(pathToFileURL(path.join(DEV, 'open-read-worker.js')).href)});`;
  const w = new Worker(src, { eval: true });
  const face = { dead: false, onPage: false, onmessage: null, onerror: null, postMessage: (m, t) => w.postMessage(m, t), terminate() { this.dead = true; w.terminate(); } };
  w.on('message', (data) => { if (data.onPage) face.onPage = true; face.onmessage?.({ data }); });
  w.on('error', (e) => face.onerror?.(e));
  made.push(face);
  return face;
};

const enc = (s) => new TextEncoder().encode(s);
const u8 = (b) => new Uint8Array(b);
const DAE = `<?xml version="1.0"?><COLLADA version="1.4.1"><asset><up_axis>Z_UP</up_axis></asset><library_geometries><geometry id="g"><mesh><source id="p"><float_array id="pa" count="9">0 0 0 1 0 0 0 1 0</float_array><technique_common><accessor source="#pa" count="3" stride="3"/></technique_common></source><vertices id="v"><input semantic="POSITION" source="#p"/></vertices><triangles count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles></mesh></geometry></library_geometries><library_visual_scenes><visual_scene id="s"><node id="n"><instance_geometry url="#g"/></node></visual_scene></library_visual_scenes><scene><instance_visual_scene url="#s"/></scene></COLLADA>`;
const NAS = 'GRID,1,,0.,0.,0.\nGRID,2,,10.,0.,0.\nGRID,3,,0.,10.,0.\nCTRIA3,1,1,1,2,3\nENDDATA\n';
const OFF = 'OFF\n3 1 0\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2\n';
const STL = ['solid s']; for (let i = 0; i < 3000; i++) STL.push(`facet normal 0 0 1\nouter loop\nvertex ${i} 0 0\nvertex ${i + 1} 0 0\nvertex ${i} 1 0\nendloop\nendfacet`);
const { readStl, importStl } = await imp('io/stl.js');
const solid = new Model(); solid.change('s', (m) => { const x = importStl(m, readStl(enc(STL.join('\n') + '\nendsolid s\n')), 's', { unit: 'mm' }); m.place(m.defs.get('root'), x.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); });
const PROJECT = JSON.stringify(solid.toJSON());

// files written by ModelCraft's own writers, and a design file made for the tests
const { exportFbx } = await imp('io/fbx-export.js');
const { saveUsd } = await imp('usd-modelcraft.js');
const SCFX = await import('../partcraft-test/sc-fixtures.mjs');
const FBX = exportFbx(solid, { name: 'm' }).bytes;
const usdOut = saveUsd(solid.toJSON(), solid, { name: 'm' });
const USD = typeof usdOut.data === 'string' ? enc(usdOut.data) : usdOut.data.arrayBuffer ? u8(await usdOut.data.arrayBuffer()) : usdOut.data;
const SCFILE = u8(SCFX.makeDesign({ bodies: [{ name: 'Box', bytes: SCFX.encodeBody(SCFX.box().solid) }] }));

const made3 = (build) => { const m = new Model(); m.change('x', () => build(m)); return sig(m.toJSON()); };
const CASES = [
  ['STEP', 'step', 'box.step', u8(fs.readFileSync(path.join(REPO, 'fixtures/step/box.step'))), async (o) => { const S = await imp('io/step-import.js'); return made3((m) => S.importStep(m, o.read, 'n')); }],
  ['3DM', '3dm', 'plate.3dm', u8(fs.readFileSync(path.join(REPO, 'tools/partcraft-test/mw391-plate.3dm'))), async (o) => { const S = await imp('io/3dm-import.js'); return made3((m) => S.import3dm(m, o.scene, 'n')); }],
  ['DXF', 'dxf', 'a.dxf', enc(DWGFX.dxfText()), async (o) => made3((m) => IO.importDXF(m, o.plan, 'n'))],
  ['DWG', 'dwg', 'a.dwg', u8(DWGFX.dwgBytes()), async (o) => made3((m) => IO.importDWG(m, o.dwg, 'n'))],
  ['DAE', 'dae', 'a.dae', enc(DAE), async (o) => made3((m) => IO.importDAE(m, o.doc, 'n'))],
  ['NASTRAN', 'nas', 'a.nas', enc(NAS), async (o) => { const N = await imp('io/nastran-io.js'); return made3((m) => N.importBdf(m, o.mesh, 'n')); }],
  ['OFF', 'scene', 'a.off', enc(OFF), async (o) => { const S = await imp('io/meshfmt-import.js'); return made3((m) => S.importScene(m, o.scene, 'n')); }],
  ['FBX', 'fbx', 'a.fbx', u8(FBX), async (o) => { const F = await imp('io/fbx-import.js'); return made3((m) => F.importFbx(m, o.scene, 'n')); }],
  ['USD', 'usd', 'a.usda', u8(USD), async (o) => { const U = await imp('usd-modelcraft.js'); return made3((m) => U.importUsd(m, o.scene, 'n')); }],
  ['USD model', 'usdOpen', 'a.usda', u8(USD), async (o) => sig([o.file.defs, o.report.foreign])],
  ['SC', 'sc', 'a.sc', SCFILE, async (o) => { const S = await imp('io/sc-import.js'); const res = await S.buildBodies(o.design); return made3((m) => S.importSc(m, o.design, res, 'n')); }],
  ['project', 'model', 'a.modelcraft', enc(PROJECT), async (o) => sig(o.json)],
];

for (const [label, kind, name, bytes, build] of CASES) {
  let page, got;
  try { page = await run(kind, bytes.slice(), name, {}); } catch (e) { fail++; console.log('  FAIL ' + label + ' page reader: ' + (e.code || e.message)); continue; }
  const before = made.length;
  try { got = await readInWorker(kind, bytes, name, { makeWorker }); } catch (e) { fail++; console.log('  FAIL ' + label + ' worker: ' + (e.code || e.message)); continue; }
  const w = made[before];
  try { ok((await build(got)) === (await build(page)), label + ': the worker read makes the model the page read makes'); }
  catch (e) { fail++; console.log('  FAIL ' + label + ' build: ' + e.message); }
  ok(w.dead, label + ': its worker is ended');
  console.log('  ' + label + (w.onPage ? ' (read on the page: the answer cannot cross)' : ''));
  const ac = new AbortController();
  let delivered = false, err = null;
  const at = made.length;
  const p = readInWorker(kind, bytes, name, { signal: ac.signal, makeWorker }).then(() => { delivered = true; }, (e) => { err = e; });
  ac.abort();
  await p;
  await new Promise((r) => setTimeout(r, 200));
  ok(!delivered && err?.openStopped, label + ': a stopped read rejects with openStopped');
  ok(made[at].dead, label + ': a stopped read ends its worker');
}

// the pieces: long lists cross in several messages and come back as they were
const v = { a: Array.from({ length: 12345 }, (_, i) => i), defs: [{ mesh: { v: Array.from({ length: 6000 }, (_, i) => [i, 0, 0]) }, name: 'n' }], s: 'x' };
const { head, pieces } = split(v);
ok(pieces.length >= 5 && head.a.length === 0, 'long lists are taken out and cut up');
for (const p of pieces) put(head, structuredClone(p));
ok(sig(head) === sig(v), 'and come back as they were');

// a broken project file: a SyntaxError, as on the page
await readInWorker('model', enc('{not json'), 'x.modelcraft', { makeWorker }).then(() => ok(false, 'broken project accepted'), (e) => ok(e instanceof SyntaxError, 'broken project: SyntaxError (' + e.name + ')'));

let onPage = false;
const r = await readInWorker('dxf', enc(DWGFX.dxfText()), 'a.dxf', { makeWorker: () => { throw new Error('no workers'); }, onPage: () => { onPage = true; } });
ok(onPage && !!r.plan.ents, 'no worker: read on the page, the card told first');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
