#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-flange-outline-remote.mjs — an edge flange with its outline from a sketch (browser-sheetmetal.mjs runOutline) driven
 * through the shared launcher against /lab/partcraft, so it runs on the workstation:
 *   tools/gpu-remote/run.sh --session flange-outline --lab -- tools/partcraft-test/browser-flange-outline-remote.mjs
 * Fails on any console error (429 rate-limit lines are counted and set aside).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { quietInit } from './browser-harness.mjs';
import { runOutline } from './browser-sheetmetal.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/partcraft-flange-outline');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [];
let limited = 0;
try {
  console.log('machine: ' + await machine(await browser.newPage()));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() !== 'error') return; if (/429/.test(m.text())) limited++; else problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await page.evaluate(() => window.partcraft.built());
  };
  await open();
  const h = { page, ok, OUT, open, problems, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: (n) => page.screenshot({ path: path.join(OUT, n + '.png') }), statusText: () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '') };
  try { await runOutline(h); } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await h.shot('failed').catch(() => {}); }
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); }
await browser.close();
console.log(`429 lines set aside: ${limited}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
