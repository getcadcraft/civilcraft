#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.1388: /lab/modelcraft, the Model report's area and volume of a cylinder are those of the true circles. */
// lane: browser
// gpu-with: tools/cadcraft-test/msg1206-harness.mjs
import { start, finish, ok } from '../cadcraft-test/msg1206-harness.mjs';

const H = await start('fx1388', 'fx1388m');
const first = await H.open({});
const page = await first.ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'load' });
await page.waitForFunction(() => !!window.modelcraft && !!window.ccInput, null, { timeout: 30000 });
await page.waitForTimeout(800);
// the assistant's cylinder_add (agents.js addSolid), run on the page's own model: 24 sides, r 1 m, 2 m high
await page.evaluate(async () => {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const src = document.querySelector('script[type="module"][src*="/apps/modelcraft/"]')?.src.replace(/[^/]+(\?.*)?$/, 'agents.js') || '/assets/apps/modelcraft/dev/agents.js';
  const A = await import(src), mc = window.modelcraft, PI = Math.PI;
  const ring = (z) => Array.from({ length: 24 }, (_, i) => [Math.cos(i / 24 * 2 * PI), Math.sin(i / 24 * 2 * PI), z]);
  const lo = ring(0), hi = ring(2), sides = lo.map((p, i) => [p, lo[(i + 1) % 24], hi[(i + 1) % 24], hi[i]]);
  mc.model.change('Cylinder', (m) => A.addSolid(m, [lo.slice().reverse(), hi, ...sides], 'Cylinder', [0, 0, 0], 24));
  mc.afterHistory();
});
await page.waitForTimeout(500);
const made = await page.evaluate(async () => {
  const src = document.querySelector('script[type="module"][src*="/apps/modelcraft/"]')?.src.replace(/[^/]+(\?.*)?$/, 'curves/round.js') || '/assets/apps/modelcraft/dev/curves/round.js';
  const R = await import(src), m = window.modelcraft.model;
  const d = [...m.root.insts.values()].map((i) => m.def(i.def)).pop();
  const e = d && R.exactDef(d);
  if (!e) return { n: m.root.insts.size, shape: d?.shape, mesh: !!d?.mesh };
  const c = e.circles[0], h = (e.volume) / (Math.PI * c.r * c.r);
  return { area: e.area, volume: e.volume, r: c.r, h, mesh: !!d.mesh };
});
console.log(JSON.stringify(made));
ok(made.r > 0 && Math.abs(made.area - 2 * Math.PI * made.r * (made.r + made.h)) < 1e-6 * made.area, 'a cylinder added on the page: area 2πr(r + h)');
await page.evaluate(() => window.ccInput.run('organize.model-report'));
await page.waitForSelector('dialog.mc-mrep[open] [data-mrep="table"] tbody tr', { timeout: 20000 });
const foot = await page.evaluate(() => [...document.querySelectorAll('dialog.mc-mrep [data-mrep-total="all"] td')].map((c) => c.textContent));
console.log(JSON.stringify(foot));
const num = (s) => parseFloat(String(s).replace(/,/g, ''));
const unit = /ft/.test(foot[1]) ? 10.7639104167 : 1;
ok(Math.abs(num(foot[1]) - made.area * unit) <= 0.006 * Math.max(1, 1), 'the report totals the true area', foot[1] + ' want ' + made.area * unit);
ok(errors.length === 0, 'no errors on the page', errors.join(' | '));
await H.done(); finish();
