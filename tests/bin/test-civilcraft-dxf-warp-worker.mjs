#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-dxf-warp-worker.mjs — CivilCraft's DXF reading and map warp planning off the page (PERF.81 step 2):
 * dxf-worker.js and warp-worker.js on real worker threads give what the same work done here gives.
 *
 *   node bin/test-civilcraft-dxf-warp-worker.mjs [--build dev|x.y] [--verbose]
 *
 * A small drawing (sent whole) and a big one (sent in packed slices), the reader's refusals in the page's words, every way
 * of falling back to the page, warp plans in three coordinate systems and a local one, and a worker that fails. The files
 * are made here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { Worker as Thread } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(spec, ctx, next) {
    const m = manifest.imports?.[spec];
    if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const CRS = await mod('crs.js');
CRS.setCatalog(JSON.parse(fs.readFileSync(path.join(APP, 'crs-db.json'), 'utf8')));
const B = await mod('basemap.js');
const { readDxfModel } = await mod('dxf-model.js');
const { readDxfAsync } = await mod('dxf-read.js');
const { planJob } = await mod('warp-worker.js');
const { createWarpPlanner } = await mod('warp-plan.js');
const proj4 = (await import('proj4')).default;
const PROJ4 = pathToFileURL(path.join(REPO, 'public_html', manifest.imports.proj4)).href;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (s) => console.log('\n== ' + s);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const caught = async (p) => { try { await p; return null; } catch (e) { return e; } };
const file = (text) => new File([text], 'a.dxf');

// ---------------------------------------------------------------- the app's workers on worker threads
const threads = { started: 0, stopped: 0, packed: 0 };
const SHIM = `const { parentPort, workerData } = require('node:worker_threads');
globalThis.self = { postMessage: (m, t) => parentPort.postMessage(m, t) };
import(workerData).then(() => parentPort.on('message', (data) => self.onmessage({ data })));`;
function worker(script, { clone = (m) => m } = {}) {
  const th = new Thread(SHIM, { eval: true, workerData: pathToFileURL(path.join(APP, script)).href });
  threads.started++;
  const w = { postMessage: (m) => th.postMessage(clone(m)), terminate: () => { threads.stopped++; th.terminate(); } };
  th.on('message', (data) => { if (data.chunk) threads.packed++; w.onmessage?.({ data }); });
  th.on('error', (e) => w.onerror?.(e));
  return w;
}
// Node clones a Blob, not every File
const makeDxfWorker = () => worker('dxf-worker.js', { clone: (m) => ({ ...m, file: m.file.slice(0, m.file.size) }) });

// ---------------------------------------------------------------- the drawings
function dxf(n) {
  const o = [];
  const g = (...p) => { for (let i = 0; i < p.length; i += 2) o.push(String(p[i]), String(p[i + 1])); };
  let h = 256;
  const ent = (type, layer, ...rest) => g(0, type, 5, (h++).toString(16).toUpperCase(), 8, layer, ...rest);
  g(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 1, 0, 'LAYER', 2, 'CONTOURS', 70, 0, 62, 3, 6, 'CONTINUOUS', 0, 'ENDTAB', 0, 'ENDSEC');
  g(0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 8, '0', 2, 'TREE', 70, 0, 10, 0, 20, 0, 30, 0);
  ent('CIRCLE', '0', 10, 0, 20, 0, 30, 0, 40, 1.5);
  g(0, 'ENDBLK', 8, '0', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (let i = 0; i < n; i++) {
    const x = 1000 + i % 100, y = 2000 + Math.floor(i / 100), z = 100 + (i % 97) * 0.13;
    if (i % 4 === 0) ent('LWPOLYLINE', 'CONTOURS', 90, 3, 70, 0, 38, z, 10, x, 20, y, 10, x + 1, 20, y + 1, 10, x + 2, 20, y);
    else if (i % 4 === 1) ent('POINT', 'SPOTS', 10, x, 20, y, 30, z);
    else if (i % 4 === 2) ent('TEXT', 'NOTES', 10, x, 20, y, 30, 0, 40, 0.5, 1, 'Spot µ 12°');
    else ent('INSERT', 'TREES', 2, 'TREE', 10, x, 20, y, 30, z);
  }
  g(0, 'ENDSEC', 0, 'SECTION', 2, 'OBJECTS', 0, 'DICTIONARY', 5, 'C', 3, 'ACAD_GROUP', 350, 'D', 0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}

section('DXF: the worker reads what the page reads');
for (const [n, packs] of [[20, false], [9000, true]]) {
  const text = dxf(n), packed = threads.packed, started = threads.started, stopped = threads.stopped;
  const got = await readDxfAsync(file(text), { makeWorker: makeDxfWorker });
  ok(same(got, readDxfModel(text)), `${n} entities: the same model`);
  ok((threads.packed > packed) === packs, `${n} entities: ${packs ? 'sent in packed slices' : 'sent whole'}`);
  ok(threads.started === started + 1 && threads.stopped === stopped + 1, `${n} entities: one worker, ended`);
}

section('DXF: refusals');
for (const [text, what] of [['not\r\na drawing\r\n', 'a damaged file'], ['AutoCAD Binary DXF\r\n\u001a\u0000', 'a binary DXF']]) {
  const here = await caught((async () => readDxfModel(text))());
  const there = await caught(readDxfAsync(file(text), { makeWorker: makeDxfWorker }));
  ok(!!here && there?.message === here.message, `${what}: the reader's own message`);
}
{
  const before = globalThis.ccI18n;
  globalThis.ccI18n = { has: () => true, t: (k, f) => `[${k} ${f?.line ?? ''}]` };
  const e = await caught(readDxfAsync(file('x\r\ny\r\n'), { makeWorker: makeDxfWorker }));
  ok(e?.message === '[dxfmodel.bad_code 1]', 'the message comes in the page\'s language, with the line number: ' + e?.message);
  globalThis.ccI18n = before;
}

section('DXF: where no worker can be used, the page reads it');
{
  const text = dxf(20), want = readDxfModel(text);
  const fake = (post) => () => { const w = { terminate() {}, postMessage: () => post(w) }; return w; };
  for (const [makeWorker, what] of [
    [null, 'no Worker here'],
    [() => { throw new Error('blocked'); }, 'a worker that cannot be made'],
    [fake((w) => queueMicrotask(() => w.onerror({ preventDefault() {} }))), 'a worker that fails to load or dies'],
    [fake(() => { throw new Error('cannot clone'); }), 'a file that cannot be posted'],
    [fake((w) => queueMicrotask(() => w.onmessage({ data: { head: null, lists: null } }))), 'a damaged answer'],
  ]) ok(same(await readDxfAsync(file(text), { makeWorker }), want), what);
}

section('warp: the worker plans what the page plans');
const merc = CRS.crsFromEntry(CRS.byCode(3857)), R = 6378137;
const metres = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
const jobs = [];
for (const [code, lon, lat, local] of [[27700, -1.5, 52.5, null], [32614, -97.95, 30.72, null], [2277, -97.74, 30.27, null],
  [32614, -97.95, 30.72, { from: [1000, 2000], to: [600000, 3400000], rotation: 12.5, scale: 1.0002 }]]) {
  const own = { ...CRS.crsFromEntry(CRS.byCode(code)), ...(local ? { local } : {}) };
  const [mx, my] = metres(lon, lat);
  for (const [size, turn] of [[150000, 0], [600, 0.05]]) {
    const gt = [mx, size / 256, turn, my, turn, -size / 256], opts = { tol: size / 2048, maxDepth: 7 };
    const from = CRS.frame(own).from(merc);
    const here = B.planWarp((u, v) => { const s = B.pixelToSystem(gt, u, v); return from(s[0], s[1]); }, 256, 256, opts);
    const job = { from: CRS.defFor(merc), to: CRS.defFor(own), local: own.local || null, gt, w: 256, h: 256, opts };
    ok(here.length > 0 && same(planJob(proj4, job), here), `EPSG:${code}${local ? ' with a local system' : ''}, ${size} m: the same ${here.length} piece(s)`);
    jobs.push([job, here]);
  }
}

section('warp: the planner and its worker');
{
  const started = threads.started;
  const planner = createWarpPlanner({ makeWorker: () => worker('warp-worker.js'), lib: PROJ4 });
  const got = await Promise.all(jobs.map(([job]) => planner.plan(job)));
  ok(got.every((plan, i) => same(plan, jobs[i][1])), `${jobs.length} jobs asked at once: each gets its own plan`);
  ok(threads.started === started + 1 && planner.usable, 'one worker for all of them, kept');
  ok((await planner.plan({ ...jobs[0][0], from: '+proj=nonsense' })) === null && !planner.usable, 'a job the worker cannot do: null, and the page plans from then on');
  ok((await planner.plan(jobs[0][0])) === null && threads.started === started + 1, 'no second worker after that');
}
{
  const fake = (post) => () => { const w = { terminate() {}, postMessage: () => post(w) }; return w; };
  for (const [makeWorker, what] of [
    [() => { throw new Error('blocked'); }, 'a worker that cannot be made'],
    [fake((w) => queueMicrotask(() => w.onerror({ preventDefault() {} }))), 'a worker that fails to load or dies'],
    [fake(() => { throw new Error('cannot clone'); }), 'a job that cannot be posted'],
  ]) {
    const planner = createWarpPlanner({ makeWorker, lib: PROJ4 });
    const got = await Promise.all([planner.plan(jobs[0][0]), planner.plan(jobs[1][0])]);
    ok(got.every((p) => p === null) && !planner.usable, what);
  }
  ok(createWarpPlanner().usable === false, 'no Worker here: not usable');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
