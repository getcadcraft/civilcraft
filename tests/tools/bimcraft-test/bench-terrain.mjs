import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = '/var/www/CADCRAFT/getcadcraft.com';
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const V = (lib, file) => pathToFileURL(path.join(ROOT, 'public_html/assets/vendor', lib, 'current', file)).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  const map = { 'manifold-3d': ${JSON.stringify(V('manifold-3d', 'manifold.js'))}, proj4: ${JSON.stringify(V('proj4', 'proj4.esm.min.js'))}, delaunator: ${JSON.stringify(V('delaunator', 'index.js'))}, 'robust-predicates': ${JSON.stringify(V('robust-predicates', 'index.js'))} };
  if (map[spec]) return { url: map[spec], shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const N = await imp('new-model.js'), TR = await imp('res-terrain.js');
const { IfcEditor } = await imp('ifc-edit.js');
await TR.loadTin();
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };
const sizes = process.argv.slice(2).map(Number);
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const n of sizes) {
  TR.TERRAIN_LIMITS.points = n;
  const text = N.newBuilding({ name: 'b', siteName: 's', levels: N.stackLevels(1, 3000, () => 'L1'), fileName: 'x.ifc', now: new Date('2026-12-01T00:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  const side = 200000; const pts = [];
  for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * side, y = (rnd() - 0.5) * side; pts.push({ x, y, z: 3000 * Math.sin(x / 30000) * Math.cos(y / 25000) + x / 20 }); }
  const m0 = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  await quiet(async () => ed.modelChange(TR.placeTerrain({ points: pts, source: 'points', interval: 500 })))();
  const t1 = performance.now();
  const out = await quiet(async () => ed.save())();
  const t2 = performance.now();
  const { ModelWriter } = await imp('model-write.js');
  const tr0 = performance.now(); const w = new ModelWriter(ed.W, ed.api, ed.mid); const trn = TR.readTerrain(w); const ex = TR.existingSurface(trn); const tr1 = performance.now();
  const bytes = typeof out === 'string' ? out.length : (out.byteLength || out.length || 0);
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  const t3 = performance.now();
  await quiet((b) => eng2.load(b))(typeof out === 'string' ? new TextEncoder().encode(out) : out);
  const t4 = performance.now();
  console.log(JSON.stringify({ n, placeMs: Math.round(t1 - t0), saveMs: Math.round(t2 - t1), reopenMs: Math.round(t4 - t3), readTerrainMs: Math.round(tr1 - tr0), fileMB: +(bytes / 1048576).toFixed(2), heapMB: Math.round((process.memoryUsage().heapUsed - m0) / 1048576) }));
}
process.exit(0);
