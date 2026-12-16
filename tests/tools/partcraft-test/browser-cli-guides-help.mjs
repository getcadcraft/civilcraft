#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cli-guides-help.mjs — MW.801 in /lab/partcraft: the help topic "Scripts and the command line" opens in the app's
 * help panel and its table lists the guides command (and run); search finds the topic by "script guides"; no console errors.
 *   PC_EXACT=0 node tools/partcraft-test/browser-cli-guides-help.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

export async function run(h) {
  const { page, ok, shot } = h;
  await h.open();
  await page.click('[data-help-open]');
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden && p.querySelector('.help-search'); }, null, { timeout: 20000 });
  await page.fill('[data-help-panel] .help-search', 'script guides');
  const link = page.locator('[data-help-panel] .help-topic-title', { hasText: 'Scripts and the command line' }).first();
  await link.waitFor({ timeout: 15000 });
  ok(true, 'a search for "script guides" finds Scripts and the command line');
  await link.click();
  await page.waitForFunction(() => document.querySelector('[data-help-panel] .help-body h2.help-h')?.textContent === 'Scripts and the command line', null, { timeout: 15000 });
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-help-panel] .help-body tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  const guides = rows.find((r) => r.startsWith('guides [<name>]')), runRow = rows.find((r) => r.startsWith('run <script.craft>'));
  ok(!!guides && /profile and extrude, patterns, holes and rounds, checking the result/.test(guides), 'the table of commands has guides: ' + guides);
  ok(!!runRow, 'and run: ' + runRow);
  await page.locator('[data-help-panel] .help-body tr', { hasText: 'guides [<name>]' }).scrollIntoViewIfNeeded();
  await shot('mw801-help');
  const limited = h.problems.filter((p) => /429/.test(p)), other = h.problems.filter((p) => !/429/.test(p));
  ok(!other.length, `no console errors (${limited.length} rate-limit lines set aside)` + (other.length ? ': ' + other.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const h = await startHarness({ ...cliArgs(), exact: false });
  try { await run(h); } catch (e) { await h.failed(e); }
  await h.finish();
}
