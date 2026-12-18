#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-engine-open.mjs — 0.13 CVT.1 wiring (convert-wire-13) on /lab/partcraft: Open of a real file per format family goes through the
 * conversion engine (one wasm per format, fetched on demand), shows the import dialog with what the reader does and does not do, and
 * Open as a body gives the part. The part's volume is compared with the engine's own measurement (convert.js under Node); no file here may
 * come in with a volume warning. A file that is not IGES says why. Node uses the modules test-engine-open.mjs cached (run that first).
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-engine-open.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const FIX = path.join(REPO, 'fixtures/convert-wire-13');
const { ENGINE_VERSION } = await import(pathToFileURL(path.join(REPO, 'lib/convert/host.js')).href);
const WASM = path.join(REPO, 'tmp/convert-wasm', ENGINE_VERSION);
const { state, out } = cliArgs();
const TMP = path.join(out, 'engine-open');
fs.mkdirSync(TMP, { recursive: true });
fs.writeFileSync(path.join(TMP, 'not-iges.igs'), 'this is not an IGES file, just words\n');

// the engine's own answer for each file, under Node (the same bytes the browser's wasm gives: the engine's regression run proves it)
const { createConverter } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/convert/convert.js')).href);
const cv = createConverter({ base: 'http://x/', fetch: async (u) => { const b = fs.readFileSync(path.join(WASM, path.basename(u))); return new Response(b, { headers: { 'content-length': String(b.length) } }); } });
const { readStep } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/step/read.js')).href);
const EM = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/partcraft/dev/engine-map.js')).href);

const cases = [
  // file, family, module the page must fetch
  ['box.igs', 'exchange: IGES', 'iges'],
  ['box.usda', 'exchange: OpenUSD', 'usd'],
  ['Ironcad_2025_simple_test_parts.sat', 'exchange: ACIS, 5 bodies', 'sat'],
  ['region_B.f3d', 'Autodesk: Fusion', 'f3d'],
  ['INV_nist_ctc_01_asme1_2021.ipt', 'Autodesk: Inventor', 'inventor'],
  ['nist_ftc_07_asme1_rd_ct5290_ra.CATPart', 'Dassault: CATIA, 3 bodies', 'catia'],
  ['box.AD_PRT', 'Alibre', 'alibre'],
  ['Block_ACIS_100x50x20.ics', 'IronCAD', 'ironcad'],
];

const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const fetched = [];
h.ctx.on('request', (r) => { const m = /cvt-([a-z0-9]+)\.wasm$/.exec(new URL(r.url()).pathname); if (m) fetched.push(m[1]); });

try {
  console.log('\n== Open through the conversion engine (CVT.1, lab)');
  for (const [name, family, mod] of cases) {
    // what the engine says natively
    const bytes = new Uint8Array(fs.readFileSync(path.join(FIX, name)));
    const doc = await cv.open(bytes, { name });
    let engineVol = null;
    try { engineVol = (await doc.measure()).volume; } catch { /* the engine cannot measure it */ }
    const step = await doc.save('step');
    const mapped = EM.mapEngineResult({ stepBytes: step, readStep, summary: doc.summary, measure: null, module: doc.module });
    const expect = mapped.check.volumeShown;
    const bodies = doc.summary.counts.bodies;
    doc.close();

    const before = fetched.filter((m) => m === mod).length;
    const t0 = Date.now();
    await page.setInputFiles('[data-file]', path.join(FIX, name));
    await page.waitForSelector('.pc-dialog', { timeout: 150000 });
    const ms = Date.now() - t0;
    const text = (await page.textContent('.pc-dialog')).replace(/\s+/g, ' ');
    const closed = await page.getAttribute('[data-mesh-closed]', 'data-mesh-closed');
    ok(closed === '1', `${family}: ${name}: the import dialog opens and the solids close (${ms} ms incl. fetching the ${mod} reader)`);
    ok(fetched.filter((m) => m === mod).length === before + 1, `${family}: the ${mod} module was fetched once for it (a cross-format write also fetches the step module) (the page's fetches so far: ${fetched.join(', ')})`);
    ok(/conversion engine/.test(text) && /feature history, sketches, colors and names are not carried|feature history and sketches are not carried/.test(text), `${family}: the dialog says what the reader leaves out`);
    ok(/public files; \d+ of them hold solid faces/.test(text), `${family}: the dialog says how far the reader was tested`);
    ok(!/the solids shown add up to/.test(text), `${family}: no volume warning (the volumes agree)`);
    if (name.endsWith('.CATPart')) ok(/could be shown as solids/.test(text), `${family}: the dialog says only some of the ${bodies} bodies are solids`);
    await page.screenshot({ path: path.join(out, 'engine-' + mod + '.png') });
    await page.click('.pc-dialog button[data-key="new"]');
    await page.waitForFunction(() => window.partcraft.part.features.length === 1, null, { timeout: 60000 });
    await built();
    const s = await pc(() => { const p = window.partcraft; const f = p.part.features[0]; return { type: f.type, file: f.file, status: p.regen.results.get(f.id).status, vol: p.regen.stats.volume }; });
    const rel = Math.abs(s.vol - expect) / Math.max(1e-9, expect);
    ok(s.type === 'import' && s.file === name && s.status === 'ok' && rel < 5e-3, `${family}: part built from ${name}: ${s.vol.toFixed(1)} mm3 (the same solids read in Node: ${expect.toFixed(1)}; engine measure ${engineVol === null ? 'not available' : engineVol.toFixed(1)})`);
    if (engineVol !== null) ok(Math.abs(s.vol - engineVol) / engineVol < 0.01, `${family}: within 1 % of the engine's own measurement`);
    await h.open();   // the next file starts from a fresh page (a page reload also starts a fresh worker, so each module is fetched once per file)
  }

  console.log('\n== A file the reader cannot open says so');
  await h.open();
  await page.setInputFiles('[data-file]', path.join(TMP, 'not-iges.igs'));
  await page.waitForSelector('.pc-dialog', { timeout: 60000 });
  const bad = (await page.textContent('.pc-dialog')).replace(/\s+/g, ' ');
  ok(/Cannot open not-iges\.igs/.test(bad) && /The IGES reader could not open this file/.test(bad), 'not-iges.igs: ' + bad.slice(0, 160));
  await page.click('.pc-dialog button');
  ok((await pc(() => window.partcraft.part.features.length)) === 0, 'nothing was added to the part');
  ok(h.problems.filter((p) => !/\b429\b/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
