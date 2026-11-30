/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-krn-loaders.mjs — 0.12 KRN.1 phase 3c, in the real /lab/partcraft page: every worker PartCraft links from blobs
 * (exact-client.js blobModules: one module at a time, so a circle of imports cannot be linked) links WITHOUT the `real` folders
 * work-round of phase 3b, now that lib/nurbs has no import circle (tools/nurbs/test-cycles.mjs is the static check). The exact
 * kernel's worker is then started from those blobs alone and builds a part.
 *   PC_EXACT=0 node tools/partcraft-test/browser-krn-loaders.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { PARTS, P } = await import('./krn-parts.mjs');
const args = cliArgs();
if (!process.argv.includes('--out')) args.out = path.join(REPO, 'tmp/shots/partcraft-krn');
const h = await startHarness({ ...args, exact: false });
const { ok, pc } = h;
try {
  await h.open();
  const ROOTS = [['krn-worker.js'], ['mesh-kernel-worker.js'], ['brep-worker.js'], ['worker-ops.js', 'pool.js', 'worker-i18n.js'], ['nodes-pc.js']];   // nodes-pc.js is not a worker: it is here because it reaches all of cc-nurbs (nurbs/index.js) through nodes/
  for (const roots of ROOTS) {
    const r = await pc(async (roots) => {
      const X = await import(new URL('./exact-client.js', document.querySelector('script[type="module"][src*="partcraft"]')?.src || location.origin + '/assets/apps/partcraft/dev/partcraft.js').href);
      try { const urls = await X.blobModules(roots); const nurbs = [...urls.keys()].filter((k) => k.startsWith('nurbs/')); for (const u of urls.values()) URL.revokeObjectURL(u); return { ok: true, n: urls.size, nurbs: nurbs.length }; } catch (e) { return { ok: false, error: String(e && e.message) }; }
    }, roots);
    ok(r.ok, `${roots.join(' + ')}: links from blobs, one module at a time (${r.ok ? r.n + ' modules, ' + r.nurbs + ' of cc-nurbs' : r.error})`);
  }
  // the exact kernel's worker from blobs alone: init, then the plate
  const plate = PARTS.find((x) => x.key === 'plate'), text = P.toJSON(plate.make().part);
  const out = await pc(async (text) => {
    const base = document.querySelector('script[type="module"][src*="partcraft"]')?.src || location.origin + '/assets/apps/partcraft/dev/partcraft.js';
    const X = await import(new URL('./exact-client.js', base).href), PM = await import(new URL('./part.js', base).href);
    const k = new X.ExactKernel({ root: 'krn-worker.js', name: 'loader test', init: { smlibUrl: location.origin + '/assets/vendor/smlib/current/smlib.mjs' } });
    try {
      const r = await k.call('regen', { part: PM.readPart(text), upTo: null });
      return { ok: true, volume: r.stats && r.stats.volume, krn: r.krn };
    } catch (e) { return { ok: false, error: String(e && e.message) }; } finally { try { k.restart(); } catch { /* stopped */ } }
  }, text);
  ok(out.ok && out.krn && out.krn.engine === 'nurbs' && !out.krn.fallback && Math.abs(out.volume - plate.volume) / plate.volume < 1e-9, 'the exact kernel\'s worker started from blobs alone (no real-address folders) builds the plate exactly: ' + (out.ok ? out.volume + ', ' + JSON.stringify(out.krn && { engine: out.krn.engine, method: out.krn.method }) : out.error));
  const errs = h.problems.filter((x) => !/exact-solids\/help\/help\.js/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ').slice(0, 500) : ''));
} catch (err) { await h.failed(err); }
await h.finish();
