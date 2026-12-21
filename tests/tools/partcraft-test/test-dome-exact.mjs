#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-dome-exact.mjs: MW.1138: a Dome (form Part of a sphere) set as New body builds on the exact kernel: volumes, and two bodies beside a box. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), DEV = REPO + '/public_html/assets/apps/partcraft/dev/';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js'); I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), SH = await import(DEV + 'shape.js');
const KB = await import(DEV + 'krn-build.js'), N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const K2 = { N, reg, async smlib() { throw new Error('smlib not needed'); } };
const D = (o) => ({ ...SH.SHAPE_DEFAULTS.shape('dome'), op: 'new', ...o });
for (const [d, h, vol] of [[40, 20, 2 / 3 * Math.PI * 8000], [40, 10, Math.PI * 10 * (3 * 400 + 100) / 6]]) {
  const part = P.newPart('D'); P.addFeature(part, 'shape', D({ diameter: d, height: h }));
  const r = await KB.buildExact(part, K2, { checkpoints: false });
  ok([...r.results.values()].every((x) => x.status === 'ok') && Math.abs(r.stats.volume - vol) < 1e-6, `dome ${d} x ${h}: volume ${r.stats.volume} vs ${vol}`);
}
{ const part = P.newPart('D');
  P.addFeature(part, 'shape', { ...SH.SHAPE_DEFAULTS.shape('box'), op: 'new', length: 60, width: 60, height: 10 });
  P.addFeature(part, 'shape', D({ diameter: 30, height: 8, at: [100, 0] }));
  const r = await KB.buildExact(part, K2, { checkpoints: false });
  ok(r.bodies.length === 2 && Math.abs(r.stats.volume - (36000 + Math.PI * 8 * (3 * 225 + 64) / 6)) < 1e-6, 'a box and a dome as two bodies: ' + r.bodies.length + ', ' + r.stats.volume); }
{ const part = P.newPart('D'); P.addFeature(part, 'shape', D({ form: 'ellipsoid', diameter: 40, height: 30 }));
  let fell = false; try { await KB.buildExact(part, K2, { checkpoints: false }); } catch (e) { fell = /fallback/i.test(String(e.message || e)); }
  ok(fell, 'the half ellipsoid falls back to the mesh kernel'); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
