#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mesh-worker.mjs — 0.11 PERF.8 (perf-finish-11, lane bim): cc-ifc's geometry pass in the Worker (lib/ifc/mesh-stream.js +
 * mesh-worker.js) gives the SAME pieces as the page's own pass (IfcAPI.StreamAllMeshesAsync, then the IFCSPACE pass, each piece placed with
 * the arithmetic of BimCraft's ifc-model.js appendGeometry): same elements in the same order, same colours, byte-identical positions,
 * normals and indices, same coordination matrix; with booleans (manifold-3d) on in both. Also: a worker refusal path (the page asks for
 * booleans the worker lacks → null), and the bytes the page keeps are untouched. Chromium here (SwiftShader not needed: no drawing).
 *   node tools/ifc-test/browser-mesh-worker.mjs [file.ifc …]      default: 8 fixtures under 25 MB
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launch } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const FILES = args.length ? args : ['fixtures/f01/house.ifc', 'fixtures/showcase/bimcraft-house.ifc', 'fixtures/showcase/bimcraft-clash.ifc', 'fixtures/showcase/bimcraft-office-5-storey.ifc',
  'fixtures/showcase/bimcraft-mep-plant-room.ifc', 'fixtures/f02/foot-translated.ifc', 'fixtures/showcase/bimcraft-pump-skid.ifc', 'fixtures/showcase/bimcraft-water-treatment.ifc'];

// a small static server over the repo (lib/ifc, the vendored manifold-3d), only for this test
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html', '.ifc': 'application/octet-stream' };
const PAGE = `<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"manifold-3d":"/public_html/assets/vendor/manifold-3d/current/manifold.js"}}</script><body>mesh worker test</body>`;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  if (u === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  const p = path.join(ROOT, u);
  if (!p.startsWith(ROOT + '/') || !fs.existsSync(p) || !fs.statSync(p).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch();
const page = await (await browser.newContext()).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base + '/');
for (const f of FILES) {
  if (!fs.existsSync(path.join(ROOT, f))) { console.log('(skipped ' + f + ')'); continue; }
  const r = await page.evaluate(async (url) => {
    const { IfcAPI } = await import('/lib/ifc/api.js');
    const { IfcFile } = await import('/lib/ifc/model.js');
    const { meshesInWorker } = await import('/lib/ifc/mesh-stream.js');
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const h = async (a) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', a))].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
    const place = (verts, m) => {   // ifc-model.js appendGeometry's arithmetic
      const nv = verts.length / 6, pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
      for (let i = 0, j = 0; i < verts.length; i += 6, j += 3) {
        const x = verts[i], y = verts[i + 1], z = verts[i + 2];
        pos[j] = m[0] * x + m[4] * y + m[8] * z + m[12]; pos[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; pos[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        const nx = verts[i + 3], ny = verts[i + 4], nz = verts[i + 5];
        const tx = m[0] * nx + m[4] * ny + m[8] * nz, ty = m[1] * nx + m[5] * ny + m[9] * nz, tz = m[2] * nx + m[6] * ny + m[10] * nz;
        const l = Math.hypot(tx, ty, tz) || 1; nrm[j] = tx / l; nrm[j + 1] = ty / l; nrm[j + 2] = tz / l;
      }
      return { pos, nrm };
    };
    const api = new IfcAPI(); await api.Init();
    const settings = { COORDINATE_TO_ORIGIN: true };
    // the page's own pass
    const pf = IfcFile.open(bytes.slice()), mid = api.AdoptModel(pf, settings);
    const pageList = [], t0 = performance.now();
    const take = (pass) => (mesh) => { for (let k = 0; k < mesh.geometries.size(); k++) { const pg = mesh.geometries.get(k), g = api.GetGeometry(mid, pg.geometryExpressID); const { pos, nrm } = place(g.GetVertexData(), pg.flatTransformation); pageList.push({ pass, id: mesh.expressID, color: [pg.color.x, pg.color.y, pg.color.z, pg.color.w], pos, nrm, idx: g.GetIndexData() }); } };
    await api.StreamAllMeshesAsync(mid, take(0));
    await api.StreamAllMeshesWithTypesAsync(mid, [api.GetTypeCodeFromName('IFCSPACE')], take(1));
    const pageMs = performance.now() - t0, pageC = api.GetCoordinationMatrix(mid);
    // the worker's
    const wf = IfcFile.open(bytes.slice()), before = await h(wf.bytes);
    const workList = [], t1 = performance.now(); let firstAt = 0;
    const res = await meshesInWorker(wf, { settings, booleans: !!api.booleans, passes: [null, ['IFCSPACE']], onPieces: (ps) => { if (!firstAt) firstAt = performance.now() - t1; workList.push(...ps); } });
    const workMs = performance.now() - t1;
    const refused = await meshesInWorker(wf, { settings, booleans: true, worker: false });
    const digest = async (list) => { const parts = []; for (const p of list) parts.push(p.pass + ':' + p.id + ':' + p.color.join(',') + ':' + await h(p.pos) + await h(p.nrm) + await h(p.idx)); return { n: list.length, tris: list.reduce((a, p) => a + p.idx.length / 3, 0), d: await h(new TextEncoder().encode(parts.join('|'))) }; };
    const a = await digest(pageList), b = await digest(workList);
    return { booleans: api.booleans, page: a, work: b, C: JSON.stringify(pageC) === JSON.stringify(res?.C), res: !!res, refusedNull: refused === null, kept: (await h(wf.bytes)) === before, pageMs: Math.round(pageMs), workMs: Math.round(workMs), firstAt: Math.round(firstAt) };
  }, base + '/' + f);
  ok(r.res && r.page.n > 0 && r.page.n === r.work.n && r.page.d === r.work.d, `${path.basename(f)}: worker pieces = page pieces (${r.work.n} pieces, ${r.work.tris} triangles, digest ${r.work.d}; booleans ${r.booleans})`);
  ok(r.C, `${path.basename(f)}: same coordination matrix`);
  ok(r.kept && r.refusedNull, `${path.basename(f)}: the page's bytes untouched; worker: false → null`);
  console.log(`        page pass ${r.pageMs} ms on the page thread | worker ${r.workMs} ms, first pieces after ${r.firstAt} ms`);
}
ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
server.close();
console.log(`mesh worker: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
