#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-import-512.mjs — 0.14 MW.512 in the real page (/lab/modelcraft): a heavy OBJ (3 spheres of ~100k triangles with UVs and
 * two materials, and a small plate) asks to reduce when the limit (Settings) is 100 000; Keep a share, 25% → the result line
 * gives both counts and the kept count is within 5% of a quarter; every object, name and material stays; UVs stay; undo takes
 * the import away in steps; As it is brings every triangle; limit 0 never asks.
 *   node tools/modelcraft-test/browser-import-512.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0, reducedStats = null;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

function sphere(name, mat, cx, nu, nv, out, off) {
  out.push(`o ${name}`, `usemtl ${mat}`);
  const v = [], t = [], f = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const th = (j / nv) * Math.PI, ph = (i / nu) * 2 * Math.PI;
    v.push(`v ${(cx + Math.sin(th) * Math.cos(ph)).toFixed(6)} ${(Math.sin(th) * Math.sin(ph)).toFixed(6)} ${Math.cos(th).toFixed(6)}`);
    t.push(`vt ${(i / nu).toFixed(5)} ${(j / nv).toFixed(5)}`);
  }
  const id = (i, j) => off.v + j * (nu + 1) + i + 1, tid = (i, j) => off.t + j * (nu + 1) + i + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)], b = [tid(i, j), tid(i + 1, j), tid(i + 1, j + 1), tid(i, j + 1)];
    f.push(`f ${a[0]}/${b[0]} ${a[1]}/${b[1]} ${a[2]}/${b[2]}`, `f ${a[0]}/${b[0]} ${a[2]}/${b[2]} ${a[3]}/${b[3]}`);
  }
  off.v += v.length; off.t += t.length;
  for (const L of [v, t, f]) for (const s of L) out.push(s);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc512-'));
const lines = [], off = { v: 0, t: 0 };
sphere('Ball A', 'Red', 0, 200, 250, lines, off); sphere('Ball B', 'Red', 3, 200, 250, lines, off); sphere('Ball C', 'Blue', 6, 200, 250, lines, off);
sphere('Plate', 'Green', 9, 20, 20, lines, off);
const file = path.join(dir, 'heavy512.obj');
fs.writeFileSync(file, lines.join('\n') + '\n');

const browser = await launch({ webgl: true });
async function open(limit) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.view?.renderer, null, { timeout: 60000 });
  await page.evaluate((n) => { const i = document.querySelector('input[name="mcReduceLimit"]'); i.value = String(n); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, limit);
  return { ctx, page, errors };
}
const stats = (page) => page.evaluate(() => {
  const M = window.modelcraft.model; let tris = 0, uv = 0; const names = [], mats = new Set();
  for (const d of M.defs.values()) if (d.mesh) { const a = d.mesh.toArrays(); for (let i = 0; i < a.nf; i++) tris += a.fc[i] - 2; names.push(d.name); if ((a.attrs || []).some((L) => /^uv/.test(L.name))) uv++; if (a.fm) for (const m of a.fm) mats.add(JSON.stringify(m >= 0 ? a.paints[m] : null)); }
  return { tris, uv, names, mats: mats.size, defs: M.defs.size, status: [...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' | ').slice(-700) };
});

// 1) limit 100000, reduce to 25%
{
  const { ctx, page, errors } = await open(100000);
  const before = await stats(page);
  await page.setInputFiles('[data-file-import]', file);
  await page.waitForSelector('[data-import-reduce]', { timeout: 120000 });
  const text = await page.locator('[data-import-reduce] p').first().textContent();
  ok(/30\d,\d{3}/.test(text), 'the dialog shows the count: ' + text.slice(0, 90));
  await page.fill('[data-reduce-share]', '25');
  await page.click('[data-reduce-by="share"]');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForFunction(() => !document.querySelector('[data-reduce-status]') && /Reduced/.test([...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' ')), null, { timeout: 240000 });
  await page.waitForTimeout(500);
  const s = await stats(page);
  const m = /(\d[\d,]*) triangles came in, (\d[\d,]*) kept/.exec(s.status);
  console.log('  result line: ' + (m ? m[0] : s.status.slice(0, 200)));
  ok(!!m, 'the result line gives the two counts');
  if (m) { const a = +m[1].replace(/,/g, ''), b = +m[2].replace(/,/g, ''); ok(Math.abs(b / a - 0.25) < 0.05 * 0.25 + 0.0001 || Math.abs(b / a - 0.25) <= 0.0125 || Math.abs(b - a / 4) / (a / 4) <= 0.05, `kept ${b} of ${a} is within 5% of a quarter (${(b / a * 100).toFixed(1)}%)`); }
  ok(['Ball A', 'Ball B', 'Ball C', 'Plate'].every((n) => s.names.some((x) => x.includes(n))), 'every object is there with its name: ' + s.names.join(', '));
  reducedStats = s;
  ok(s.uv >= 4, `UVs kept on ${s.uv} meshes`);
  await page.screenshot({ path: path.join(dir, 'reduced.png') });
  // undo steps: the reduce, then the import; the model is back to the start
  const u = await page.evaluate(() => { const M = window.modelcraft.model, a = M.defs.size; let n = 0; while (M.defs.size > 1 && n < 4) { M.undo(); n++; if (![...M.defs.values()].some((d) => d.mesh)) break; } return { a, n, left: [...M.defs.values()].filter((d) => d.mesh).length }; });
  ok(u.left === 0 && u.n <= 2, `undo takes the import away (${u.n} steps: Reduce import, then Import)`);
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' ; ') : ''));
  await ctx.close();
}
// 2) As it is
{
  const { ctx, page, errors } = await open(100000);
  await page.setInputFiles('[data-file-import]', file);
  await page.waitForSelector('[data-import-reduce]', { timeout: 120000 });
  await page.click('[data-reduce-mode="keep"]');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const s = await stats(page);
  ok(reducedStats && s.mats === reducedStats.mats && s.uv === reducedStats.uv, `materials (${s.mats}) and UV meshes (${s.uv}) the same as after Reduce`);
  ok(s.tris === 2 * 200 * 250 * 3 + 2 * 20 * 20, `As it is: all ${s.tris} triangles come in`);
  ok(!errors.length, 'no page errors');
  await ctx.close();
}
// 3) limit 0 never asks
{
  const { ctx, page, errors } = await open(0);
  await page.setInputFiles('[data-file-import]', file);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  ok(!(await page.$('[data-import-reduce]')), 'limit 0: the dialog never shows');
  ok((await stats(page)).tris === 2 * 200 * 250 * 3 + 2 * 20 * 20, 'and every triangle comes in');
  ok(!errors.length, 'no page errors');
  await ctx.close();
}
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\nimport-512 browser: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
