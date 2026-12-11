#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bend-order-remote.mjs — MW.399 bend order (browser-sheetmetal.mjs runBendOrder) driven through the shared launcher, so it
 * runs on the workstation:  tools/gpu-remote/run.sh --lab --with … -- tools/partcraft-test/browser-bend-order-remote.mjs
 * Exact kernel first, then the mesh kernel alone. Fails on any console error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { exactInit, quietInit } from './browser-harness.mjs';
import { runBendOrder, runBendOrderDrawing } from './browser-sheetmetal.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/partcraft-bend-order');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [];
async function session(exact) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  if (exact) await exactInit(ctx);
  else await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  if (exact) await page.evaluate(() => window.partcraft.exactReady());
  else await page.evaluate(() => window.partcraft.built());
  const pc = (fn, a) => page.evaluate(fn, a);
  const built = () => page.evaluate(() => window.partcraft.built());
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  return { page, ok, pc, built, shot, OUT, problems, BASE, ctx };
}
try {
  console.log('machine: ' + await machine((await browser.newPage())));
  for (const mode of ['exact', 'mesh']) { const h = await session(mode === 'exact'); await runBendOrder(h, mode); await runBendOrderDrawing(h, mode); await h.ctx.close(); }
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
