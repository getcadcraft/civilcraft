#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser.mjs — cc-ifc in Chromium (0.4 I.1 / I.11): the scan of a big file runs in a module Worker while the page keeps
 * answering, then the web-ifc-shaped API draws a sample model with openings cut by manifold-3d, exactly as an app will.
 * Nothing touches the site: a throwaway local HTTP server (127.0.0.1, random port) serves lib/ifc, the vendored manifold-3d
 * and the test files.
 *
 *   node tools/ifc-test/browser.mjs [--big <file.ifc>] [--mb 120]
 *     --big   a large IFC to time (default: testfiles/generated/ifc/cc-ifc-big-<mb>.ifc, built once by
 *             repeating the Duplex sample until it is --mb megabytes, then reused)
 * Run as root (it uses root's cached Playwright Chromium, as the other browser tests do).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SAMPLES = '/var/www/CADCRAFT/testfiles/samples';
const SAMPLE = path.join(SAMPLES, 'AC20-FZK-Haus.ifc');
if (!fs.existsSync(SAMPLE)) { console.log('skipped: ' + SAMPLE + ' is not on this machine'); process.exit(0); }

let big = opt('--big', null);
if (!big) {
  // Built once and kept for every later run (never in os.tmpdir(): that made every session rebuild it);
  // see /var/www/CADCRAFT/testfiles/LARGE-FILES.md.
  const GEN = '/var/www/CADCRAFT/testfiles/generated/ifc';
  big = path.join(fs.existsSync(path.dirname(GEN)) ? GEN : os.tmpdir(), 'cc-ifc-big-' + opt('--mb', '120') + '.ifc');
  if (!fs.existsSync(big)) {
    fs.mkdirSync(path.dirname(big), { recursive: true });
    const src = fs.readFileSync(path.join(SAMPLES, 'Ifc2x3_Duplex_Architecture.ifc'), 'latin1');
    const data = src.slice(src.indexOf('DATA;') + 5, src.lastIndexOf('ENDSEC;'));
    const fd = fs.openSync(big, 'w');
    fs.writeSync(fd, src.slice(0, src.indexOf('DATA;') + 5) + '\n');
    let size = 0;
    for (let k = 0; size < Number(opt('--mb', '120')) * 1e6; k++) { const c = data.replace(/#(\d+)/g, (m, n) => '#' + (Number(n) + k * 40000)); fs.writeSync(fd, c); size += c.length; }
    fs.writeSync(fd, 'ENDSEC;\nEND-ISO-10303-21;\n');
    fs.closeSync(fd);
  }
}

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));

const PAGE = `<!doctype html><meta charset="utf-8"><title>cc-ifc</title>
<script type="importmap">{"imports":{"manifold-3d":"/vendor/manifold-3d/manifold.js"}}</script>
<script type="module">
import * as WebIFC from '/lib/ifc/api.js';
import { openIfcAsync, ifcWorkerState } from '/lib/ifc/open-async.js';
window.run = async () => {
  const out = {};
  // 1. a big file scanned in the worker while this page keeps running timers
  const bigBytes = new Uint8Array(await (await fetch('/files/big.ifc')).arrayBuffer());
  let ticks = 0, longest = 0, last = performance.now();
  const timer = setInterval(() => { const n = performance.now(); longest = Math.max(longest, n - last); last = n; ticks++; }, 10);
  const t0 = performance.now();
  const file = await openIfcAsync(bigBytes);
  out.bigMs = performance.now() - t0;
  clearInterval(timer);
  out.bigMB = bigBytes.length / 1e6;
  out.bigLines = file.ix.count;
  out.state = ifcWorkerState();
  out.ticks = ticks; out.longestGap = longest;
  out.bigWalls = file.ofType('IFCWALLSTANDARDCASE', true).length;
  out.callerBytesKept = bigBytes.length > 0;
  // 2. the sample through the API with booleans (manifold-3d from the import map)
  const api = new WebIFC.IfcAPI(); await api.Init();
  out.booleans = api.booleans;
  const bytes = new Uint8Array(await (await fetch('/files/sample.ifc')).arrayBuffer());
  const mid = api.AdoptModel(await openIfcAsync(bytes), { COORDINATE_TO_ORIGIN: true });
  let elements = 0, tris = 0;
  const t1 = performance.now();
  api.StreamAllMeshes(mid, (m) => { elements++; for (let i = 0; i < m.geometries.size(); i++) { const g = api.GetGeometry(mid, m.geometries.get(i).geometryExpressID); tris += g.GetIndexDataSize() / 3; } });
  out.streamMs = performance.now() - t1;
  out.elements = elements; out.tris = tris;
  out.notes = [...api.notes(mid)];
  out.schema = api.GetModelSchema(mid);
  const sets = await api.properties.getPropertySets(mid, 15042, true);
  out.psets = sets.map((s) => s.Name && s.Name.value);
  return out;
};
window.ready = true;
</script>`;

const files = { '/files/big.ifc': big, '/files/sample.ifc': SAMPLE };
const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  let file = null, type = 'text/javascript';
  if (p === '/' || p === '/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (p.startsWith('/lib/ifc/')) file = path.join(ROOT, 'lib/ifc', path.basename(p));
  else if (p.startsWith('/vendor/manifold-3d/')) { file = path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current', path.basename(p)); if (p.endsWith('.wasm')) type = 'application/wasm'; }
  else if (files[p]) { file = files[p]; type = 'application/octet-stream'; }
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': type, 'content-length': fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const ORIGIN = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
let failed = 0;
const ok = (c, label) => { console.log((c ? '  ok   ' : '  FAIL ') + label); if (!c) failed++; };
try {
  const page = await browser.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(ORIGIN + '/');
  await page.waitForFunction(() => window.ready === true);
  const r = await page.evaluate(() => window.run());
  console.log('  ' + JSON.stringify({ ...r, psets: r.psets.length }));
  ok(r.state === 'worker', 'the scan ran in a Worker');
  ok(r.bigLines > r.bigMB * 10000, 'big file: ' + r.bigMB.toFixed(0) + ' MB, ' + r.bigLines + ' lines indexed in ' + (r.bigMs / 1000).toFixed(1) + ' s');
  ok(r.ticks >= Math.floor(r.bigMs / 40) && r.longestGap < 1000, 'the page kept answering while it was scanned (' + r.ticks + ' timer ticks, longest gap ' + r.longestGap.toFixed(0) + ' ms — the copy and the transfers)');
  ok(r.bigWalls > r.bigMB * 20, 'big file read back from the worker\'s index (' + r.bigWalls + ' walls)');
  ok(r.booleans === true, 'manifold-3d loaded through the page\'s import map');
  ok(r.schema === 'IFC4' && r.elements === 83, 'FZK-Haus: 83 elements drawn (as web-ifc draws)');
  ok(r.notes.length === 0, 'every opening and half-space cut, no notes');
  ok(r.psets.includes('Pset_WallCommon'), 'property sets read in the browser');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? failed + ' failed' : 'all browser checks passed');
process.exit(failed ? 1 : 0);
