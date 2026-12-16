#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d
/**
 * browser-code-cad-mw435.mjs — 0.15 MW.435 in /lab/partcraft: the help topic "Coming from other code CAD" is found by search and
 * reached from the script topics; each of PartCraft's three scripts, taken from the rendered page, builds the bracket.
 *   node tools/partcraft-test/browser-code-cad-mw435.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { startHarness, cliArgs } from './browser-harness.mjs';

const TITLE = 'Coming from other code CAD';
const WANT = (60 * 40 - (4 - Math.PI) * 36) * 5 - 4 * Math.PI * 6.25 * 5;
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot } = h;
const wait = (ms = 300) => page.waitForTimeout(ms);
const P = '[data-help-panel]';

const measure = () => pc(() => {
  const m = window.partcraft.regen.mesh; if (!m) return { v: 0, size: '' };
  const p = m.positions, ix = m.indices; let v = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
  return { v: v / 6, size: hi.map((x, i) => (x - lo[i]).toFixed(2)).join(' x '), lo: lo.map((x) => +x.toFixed(2)), features: window.partcraft.part.features.map((f) => f.type + (f.fail ? '!' : '')).join(',') };
});
const judge = async (name, tol = 0.005) => {   // the script feature and the add-on build on a 0.5 mm grid (voxel 0.5): 2 %
  const m = await measure();
  console.log('    ' + name + ': ' + JSON.stringify(m));
  ok(Math.abs(m.v - WANT) / WANT < tol, name + ': volume ' + m.v.toFixed(1) + ' within ' + (tol * 100) + ' % of ' + WANT.toFixed(1));
  ok(m.size === '60.00 x 5.00 x 40.00', name + ': size 60 x 5 x 40: ' + m.size);
  await pc(() => window.partcraft.view.fit?.()); await wait(700);
};
const fresh = async () => { await pc(() => { const w = window.partcraft; w.liveReplace(w.P.newPart('Bracket')); }); await built(); await wait(400); };
const openHelp = async () => {
  if (!(await page.evaluate(() => { const p = document.querySelector('[data-help-panel]'); return !!p && !p.hidden; }))) await page.click('[data-help-open]');
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden && p.querySelector('.help-search'); }, null, { timeout: 30000 });
};
const heading = () => page.evaluate(() => document.querySelector('[data-help-panel] .help-body h2.help-h')?.textContent);
const openTopic = async (query, title) => {
  await openHelp();
  await page.fill(P + ' .help-search', query);
  const link = page.locator(P + ' .help-topic-title', { hasText: title }).first();
  await link.waitFor({ timeout: 20000 });
  const titles = await page.locator(P + ' .help-topic-title').allTextContents();
  await link.click();
  await page.waitForFunction((t) => document.querySelector('[data-help-panel] .help-body h2.help-h')?.textContent === t, title, { timeout: 30000 });
  return titles;
};

try {
  console.log('\n== 1: search and links');
  for (const q of ['OpenSCAD', 'Replicad', 'Three.js']) {
    const titles = await openTopic(q, TITLE);
    ok(titles.some((t) => t.includes(TITLE)), 'search "' + q + '" finds the topic (result ' + (titles.findIndex((t) => t.includes(TITLE)) + 1) + ' of ' + titles.length + ')');
  }
  await shot('mw435-01-topic');
  const pres = await page.locator(P + ' .help-body pre').allTextContents();
  const block = (start) => pres.map((s) => s.replace(/\r/g, '')).find((s) => s.startsWith(start));
  const pcs = block('pcscript 1'), field = block('def part(length'), addon = block('import cadcraft as cc');
  ok(pres.length === 7 && pcs && field && addon, 'the page shows four outside styles and our three scripts (' + pres.length + ' code blocks)');
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-help-panel] .help-body tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  ok(rows.length > 20 && rows.some((r) => r.startsWith('Difference')), 'the tables are on the page (' + rows.length + ' rows)');
  await page.locator(P + ' .help-body tr', { hasText: 'Difference' }).first().scrollIntoViewIfNeeded(); await shot('mw435-02-table');
  for (const [q, title] of [['Scripts and the command line', 'Scripts and the command line'], ['Write and run scripts', 'Write and run scripts (Script workspace)']]) {
    await openTopic(q, title);
    await page.locator(P + ' .help-body a', { hasText: TITLE }).first().click();
    await page.waitForFunction((t) => document.querySelector('[data-help-panel] .help-body h2.help-h')?.textContent === t, TITLE, { timeout: 20000 });
    ok((await heading()) === TITLE, 'the link in "' + title + '" leads to the topic');
  }
  await page.locator(P + ' .help-body a', { hasText: 'Script feature' }).first().click();
  await wait(1000);
  ok(/^"?Script feature/.test(await heading()), 'the link to Script feature works: ' + await heading());
  await page.keyboard.press('Escape'); await wait(300);
  if (await page.evaluate(() => { const p = document.querySelector('[data-help-panel]'); return !!p && !p.hidden; })) await page.click('[data-help-open]');

  console.log('\n== 2: the part script, opened with Open script');
  await fresh();
  const file = path.join(os.tmpdir(), 'mw435-bracket.pcscript');
  fs.writeFileSync(file, pcs);
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-script-open]');
  await page.setInputFiles('[data-script-file]', file);
  await page.waitForFunction(() => window.partcraft.part.features.length === 5, null, { timeout: 30000 });
  await built(); await wait(1200);
  await judge('part script');
  await shot('mw435-03-pcscript');
  const unmet = await page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  console.log('    status: ' + unmet);

  console.log('\n== 3: the script feature');
  await fresh();
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-script-feature-add]'); await wait(200);
  await page.click('[data-script-feature-add]');
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f && (f.out || f.fail); }, null, { timeout: 120000 });
  await built(); await wait(800);
  await page.click('[data-tab="props"]'); await page.waitForSelector('[data-script-text]');
  await page.fill('[data-script-text]', field); await wait(500);
  await page.click('[data-script-apply]');
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f && f.inputs.voxel === 0.5 && (f.out || f.fail) && f.script.text.startsWith('def part(length'); }, null, { timeout: 120000 });
  await wait(1000);
  await page.selectOption('[data-script-op]', 'new');
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.script.op === 'new' && f.out && !f.fail && f.out.tools.every((t) => t.op === 'add'); }, null, { timeout: 120000 });
  await built(); await wait(1500);
  await judge('script feature', 0.02);
  const sf = await pc(() => window.partcraft.part.features.find((x) => x.script).inputs);
  const got = (await measure()).v;
  ok(sf.bore === 5 && Math.abs(got - WANT) / WANT < 0.005, 'script feature, started from the starter step: holes of 5 and volume within 0.5 %: ' + JSON.stringify(sf) + ' ' + got.toFixed(1));
  await shot('mw435-04-feature');

  console.log('\n== 4: the Python add-on');
  await page.addInitScript(() => { try { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), python: true }; if (p.off) delete p.off.python; localStorage.setItem(k, JSON.stringify(p)); } catch { /* none */ } });
  await h.open();
  await page.waitForSelector('.pyp-ta', { state: 'attached', timeout: 90000 });
  await page.getByRole('button', { name: 'Not now' }).click({ timeout: 3000 }).catch(() => {});
  await fresh();
  await page.evaluate((s) => { const ta = document.querySelector('.pyp-ta'); ta.value = s; ta.dispatchEvent(new Event('input')); document.querySelector('.pyp-con').textContent = ''; }, addon);
  await page.evaluate(() => { [...document.querySelectorAll('.pyp-bar .pyp-b')].find((b) => b.textContent.trim() === 'Run').click(); });
  await page.waitForFunction(() => /Done in|Error|Traceback/.test(document.querySelector('.pyp-con').textContent), null, { timeout: 180000 });
  await built(); await wait(1000);
  const out = await page.evaluate(() => document.querySelector('.pyp-con').textContent);
  console.log('    console: ' + out.replace(/\s+/g, ' ').slice(-300));
  ok(/Done in/.test(out) && !/Error on line|Traceback/.test(out), 'the add-on script runs');
  await judge('python add-on', 0.02);
  await shot('mw435-05-python');
} catch (e) { await h.failed(e); }
console.log('console problems: ' + (h.problems.length ? '\n  ' + h.problems.slice(0, 8).join('\n  ') : 'none'));
await h.finish();
