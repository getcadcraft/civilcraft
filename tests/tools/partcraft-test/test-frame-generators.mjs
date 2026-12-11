#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-frame-generators.mjs — MW.509: the five frame generators (ribbed vault, space frame, radial ribs, surface lattice, tiered frame)
 * run headless through generated.js runGenerator with their defaults: a closed body, bar and joint counts that match the formula for
 * the inputs, the same inputs give the same bytes, and sizes that cannot be built are refused with the reason.
 *   node tools/partcraft-test/test-frame-generators.mjs [--only id]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, done } from '../field-test/lib.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const G = await import(DEV + 'generated.js'), P = await import(DEV + 'part.js');
const { createEngine } = await import(DEV + 'cs-client.js');
const { OPS } = await import(DEV + 'worker-ops.js');
await import(DEV + 'cs-worker.js');
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => { const s = String(u); if (s.startsWith('file:')) { try { const text = fs.readFileSync(new URL(s), 'utf8'); return { ok: true, text: async () => text }; } catch { return { ok: false }; } } return realFetch(u); };
const libBase = 'file://' + DEV + 'craftlib/';
const fake = () => ({ call: async (op, args, { onProgress } = {}) => OPS[op](structuredClone(args), { progress: (v) => onProgress && onProgress(structuredClone(v)), transfer() {} }), terminate() {} });
const engine = createEngine({ makeWorker: fake });
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

async function make(name, inputs = {}) {
  const text = fs.readFileSync(DEV + 'generators/' + name + '.craft', 'utf8');
  const part = P.newPart(name), f = P.addFeature(part, 'generated', { script: { lang: 'craft', text }, inputs });
  const t0 = Date.now();
  const r = await G.runGenerator(engine, f, { printed: [], libBase });
  return { r, ms: Date.now() - t0, head: G.parseHeader(text), sheet: r.ok ? Object.fromEntries((r.sheet || []).map((x) => [x.name, x])) : null };
}
const val = (s, k) => (s[k] ? s[k].value : NaN);
const idx = JSON.parse(fs.readFileSync(DEV + 'generators/index.json', 'utf8'));

// id: [inputs for a change, formula(inputs with defaults) → { bars, joints }, refusals [inputs, regexp]]
const defaults = (id) => Object.fromEntries(G.parseHeader(fs.readFileSync(DEV + 'generators/' + id + '.craft', 'utf8')).inputs.map((i) => [i.name, i.def]));
const CASES = {
  'ribbed-vault': {
    f: (v) => { const n = Math.round(v.nrib); return { bars: n * (n - 1) * 4 + n * (n - 1), joints: n * ((n - 1) * 4 + 1) }; },
    change: { nrib: 3 },
    refuse: [[{ span: 100, rise: 60 }, /half the span/], [{ bar: 1, len: 600 }, /too thin/], [{ nrib: 12, span: 40, len: 40, rise: 15, bar: 4 }, /apart/]],
  },
  'space-frame': {
    f: (v) => { const nx = Math.round(v.len / v.module), ny = Math.round(v.wid / v.module); return { bars: nx * (ny + 1) + (nx + 1) * ny + (nx - 1) * ny + nx * (ny - 1) + 4 * nx * ny, joints: (nx + 1) * (ny + 1) + nx * ny }; },
    change: { module: 40 },
    refuse: [[{ depth: 5 }, /depth/], [{ module: 100 }, /module|cells/], [{ bar: 1, len: 600 }, /too thin/]],
  },
  'radial-ribs': {
    f: (v) => { const n = Math.round(v.count), r = Math.round(v.rings); return { bars: 2 * n * r, joints: n * r + 1 }; },
    change: { rings: 2 },
    refuse: [[{ height: 90, radius: 50, profile: 'arc' }, /radius|curl/], [{ count: 48, radius: 30, bar: 6, height: 20 }, /close|apart/]],
  },
  'surface-lattice': {
    f: (v) => { const nx = Math.round(v.nx), ny = Math.round(v.ny); return { bars: nx * (ny + 1) + (nx + 1) * ny + (v.diag ? nx * ny : 0), joints: (nx + 1) * (ny + 1) }; },
    change: { nx: 6 },
    refuse: [[{ surface: 'wave', nx: 5 }, /wave|cells/], [{ bar: 1, len: 400 }, /too thin/]],
  },
  'tiered-frame': {
    f: (v) => { const L = Math.round(v.levels); return { bars: 4 * L + 4 * (L + 1) + 4 * L, joints: 4 * (L + 1) }; },
    change: { levels: 3 },
    refuse: [[{ step: 40, base: 100, levels: 4 }, /top|narrow|step/], [{ bar: 1, base: 300 }, /too thin/]],
  },
};

{
  const ids = idx.generators.map((g) => g.id);
  for (const id of Object.keys(CASES)) check(id + ': listed in index.json with a title, not lab-only', ids.includes(id) && idx.generators.find((g) => g.id === id).title.length > 3 && !idx.generators.find((g) => g.id === id).lab);
  for (const g of idx.generators) check(g.id + ': file exists and the text reads no other file', fs.existsSync(DEV + 'generators/' + g.file) && !/\b(fopen|fread|readfile|import|include)\b/.test(fs.readFileSync(DEV + 'generators/' + g.file, 'utf8').replace(/^%.*$/gm, '')));
}
for (const [id, c] of Object.entries(CASES)) {
  if (only && only !== id) continue;
  const d = defaults(id);
  const a = await make(id);
  check(id + ': runs with its defaults in under a minute', a.r.ok && a.ms < 60000, a.r.ok ? a.ms + ' ms' : JSON.stringify(a.r.error));
  if (!a.r.ok) continue;
  check(id + ': the body is closed (one solid)', a.r.report.closed === true && a.sheet.watertight.value === true);
  const w = c.f(d);
  check(id + ': bars match the formula (' + w.bars + ')', val(a.sheet, 'bars') === w.bars, String(val(a.sheet, 'bars')));
  check(id + ': joints match the formula (' + w.joints + ')', val(a.sheet, 'joints') === w.joints, String(val(a.sheet, 'joints')));
  check(id + ': the sheet has total length, volume and weight, all positive', val(a.sheet, 'total_length') > 0 && val(a.sheet, 'volume') > 0 && val(a.sheet, 'weight') > 0);
  const b = await make(id);
  check(id + ': the same inputs give the same mesh and sheet', JSON.stringify(b.r.mesh) === JSON.stringify(a.r.mesh) && JSON.stringify(b.r.sheet) === JSON.stringify(a.r.sheet));
  const e = await make(id, c.change);
  const w2 = c.f({ ...d, ...c.change });
  check(id + ': a changed input remakes the body with the new count (' + w2.bars + ')', e.r.ok && val(e.sheet, 'bars') === w2.bars && w2.bars !== w.bars, e.r.ok ? String(val(e.sheet, 'bars')) : JSON.stringify(e.r.error));
  for (const [inp, re] of c.refuse) {
    const x = await make(id, inp);
    check(id + ': refuses ' + JSON.stringify(inp) + ' with the reason', !x.r.ok && re.test(x.r.error.message), x.r.ok ? 'ran' : x.r.error.message);
  }
}
done('frame generators');
