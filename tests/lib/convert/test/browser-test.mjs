#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// needs-args: --wasm <folder with cvt-*.wasm> and one or more --case <file>=<save-as|->
/**
 * browser-test.mjs — lib/convert in a real browser (CVT.1 step 4).
 *
 *   node lib/convert/test/browser-test.mjs --wasm <folder with cvt-*.wasm> --case <file>=<save-as|-> [--case …]
 *                                          [--expect <jsonl of {name, sha256}>]
 *
 * Serves lib/convert, the modules and the case files from 127.0.0.1 (a throwaway server; nothing goes to the site),
 * opens test/index.html in Chromium (tools/gpu-remote/browser.mjs), and for each case: opens the file through the
 * page (the module its extension names, fetched with progress), validates, takes the neutral model, saves it in the
 * other format. The same file is also opened by convert.js under Node; the two neutral models must be the same bytes,
 * and equal to the native engine's when --expect gives its SHA-256 (cvt-open --json on workstation11a).
 * Prints one JSON line per case and exits 1 on any failure. One browser, short: allowed on the VPS (rule 68).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..');
const REPO = path.resolve(LIB, '../..');
const a = process.argv.slice(2);
const arg = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
const wasmDir = arg('--wasm');
const cases = a.map((x, i) => (x === '--case' ? a[i + 1] : null)).filter(Boolean).map((c) => {
  const [file, saveAs] = c.split('=');
  return { file: path.resolve(file), saveAs: saveAs && saveAs !== '-' ? saveAs : null };
});
if (!wasmDir || !cases.length) { console.error('usage: browser-test.mjs --wasm <dir> --case <file>=<save-as|-> …'); process.exit(2); }
const expect = new Map();
if (arg('--expect')) for (const l of fs.readFileSync(arg('--expect'), 'utf8').split('\n').filter(Boolean)) { const j = JSON.parse(l); expect.set(j.name, j.sha256); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = null;
  if (u.startsWith('/test/wasm/')) file = path.join(wasmDir, path.basename(u));
  else if (u.startsWith('/case/')) { const n = Number(u.split('/')[2]); file = cases[n] && cases[n].file; }
  else file = path.join(LIB, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
  if (!file || !file.startsWith('/') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const body = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-length': body.length });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

// the same files through convert.js under Node
const { createConverter } = await import(pathToFileURL(path.join(LIB, 'convert.js')).href);
const nodeFetch = async (url) => {
  const p = path.join(wasmDir, path.basename(url));
  const body = fs.readFileSync(p);
  return new Response(body, { headers: { 'content-length': String(body.length) } });
};
const cvNode = createConverter({ base: 'wasm/', fetch: nodeFetch });

const { launch } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const browser = await launch();
let failed = 0;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${port}/test/index.html`);
  await page.waitForFunction(() => !!window.cvtTest);
  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const name = path.basename(c.file);
    const t0 = Date.now();
    let r;
    try {
      r = await page.evaluate(([url, n, s]) => window.cvtTest.run(url, n, s), [`/case/${i}/${name}`, name, c.saveAs]);
    } catch (e) {
      r = { error: e.message };
    }
    const ms = Date.now() - t0;
    let nodeSha = null;
    try {
      const d = await cvNode.open(fs.readFileSync(c.file), { name });
      nodeSha = crypto.createHash('sha256').update(await d.json()).digest('hex');
      d.close();
    } catch (e) { nodeSha = 'error: ' + e.message; }
    const native = expect.get(name);
    const ok = !r.error && r.validate && r.validate.errors === 0 && r.jsonSha256 === nodeSha && (!native || native === r.jsonSha256) && (!c.saveAs || (r.saved && r.saved.bytes > 0));
    if (!ok) failed++;
    console.log(JSON.stringify({ ok, case: name, module: r.module, counts: r.summary && r.summary.counts, validate: r.validate, browser_equals_node: r.jsonSha256 === nodeSha, browser_equals_native: native ? native === r.jsonSha256 : null, saved: r.saved, ms, error: r.error }));
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
