#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-xref-981.mjs — FX.981: external references between project files, in the Corridors panel against /lab/civilcraft.
 * A new empty file references the surfaces and alignments of two other files (one road file with ground and corridor, one second file), becoming a
 * container; the panel lists the files; Check for changes names what changed; Read again follows the source in one undo step; a referenced
 * alignment cannot be edited; references survive save and open; a referenced surface is offered to volumes.
 *   tools/gpu-remote/run.sh --session w4-fx981 --lab --timeout 600 -- tools/civilcraft-test/browser-xref-981.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/fx981'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const SRC = JSON.parse(fs.readFileSync(path.join(REPO, 'fixtures/showcase/civilcraft-road-corridor.civilcraft.json'), 'utf8'));
const NAME = 'civilcraft-road-corridor.civilcraft.json', NAME2 = 'second-road.civilcraft.json';
const text = (o) => JSON.stringify(o);
const RAISED = JSON.parse(text(SRC)); RAISED.alignments[0].pvis.forEach((q) => { q.z += 1; });
const SECOND = { ...JSON.parse(text(SRC)), alignments: [{ ...JSON.parse(text(SRC.alignments[0])), id: 'a9', name: 'Another road', corridor: null }], points: [], surface: { ...SRC.surface, name: 'Second' } };

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const give = (obj, name) => page.setInputFiles('[data-xr-file]', { name, mimeType: 'application/json', buffer: Buffer.from(typeof obj === 'string' ? obj : text(obj)) });
  const msg = async () => (await page.locator('[data-xr-msg]').first().textContent().catch(() => '')) || '';
  const steps = () => E(() => window.civilcraft.project.undoStack.length);

  await E(() => { window.civilcraft.project.saved = window.civilcraft.project.version; return window.civilcraft.command('new'); }); await page.waitForTimeout(500);
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-co-explorer]');
  ok(await page.locator('[data-xr-add]').count() === 1 && await page.locator('[data-xr-none]').count() === 1, 'the panel has Reference a file and says no file is referenced');

  console.log('\nReference the road file: choose its surfaces and alignments');
  const s0 = await steps();
  await page.click('[data-xr-add]'); await give(SRC, NAME);
  await page.waitForSelector('[data-xr-pick]', { timeout: 10000 });
  const surfaces = await page.locator('[data-xr-surface]').count(), aligns = await page.locator('[data-xr-align]').count();
  ok(surfaces >= 1 && aligns >= 1, `the file offers ${surfaces} surface(s) and ${aligns} alignment(s)`);
  await shot('01-choose.png');
  await page.locator('[data-xr-align]').first().check(); await page.check('[data-xr-corridor]');
  await page.click('[data-xr-go]'); await page.waitForSelector('[data-xr-file-row]');
  const st = await E(() => { const p = window.civilcraft.project; return { al: p.state.alignments.map((a) => a.ref?.file), rs: p.refSurfaces().length, steps: p.undoStack.length, ground: !!p.eg().surface, pts: p.points.length }; });
  ok(st.al.length >= 1 && st.al[0] === NAME && st.rs >= 1 && st.steps === s0 + 1 && st.ground && st.pts === 0, 'referenced in ONE undo step; the file has ground from the reference and no points of its own', st);
  ok(await page.locator('[data-xr-container]').count() === 1, 'the panel says this file is a container');
  ok((await page.locator('[data-xr-file-row]').first().textContent()).includes(NAME), 'the file is listed with what it holds');
  await shot('02-referenced.png');

  console.log('\nA second file: its alignment and surface into the same container');
  await page.click('[data-xr-add]'); await give(SECOND, NAME2);
  await page.waitForSelector('[data-xr-pick]');
  await page.locator('[data-xr-align]').first().check();
  await page.click('[data-xr-go]'); await page.waitForTimeout(300);
  ok(await page.locator('[data-xr-file-row]').count() === 2 && (await E(() => window.civilcraft.project.state.alignments.length)) >= 2, 'two files listed, both alignments present');

  console.log('\nCannot be edited from this file');
  const before = await E(() => JSON.stringify(window.civilcraft.project.state.alignments[0].pis));
  await E(() => window.civilcraft.project.change('edit', (s) => { s.alignments[0].pis[0].x += 500; }));
  ok((await E(() => JSON.stringify(window.civilcraft.project.state.alignments[0].pis))) === before, 'an edit of a referenced alignment is refused');

  console.log('\nCheck for changes and follow the source');
  await page.click('[data-xr-check]'); await give(SRC, NAME);
  await page.waitForSelector('[data-xr-msg]');
  ok(/unchanged/.test(await msg()) , 'unchanged source: ' + (await msg()).slice(0, 120));
  await page.click('[data-xr-check]'); await give(RAISED, NAME);
  await page.waitForFunction(() => /source has changed/.test(document.querySelector('[data-xr-msg]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/source has changed/.test(await msg()), 'edited source: "' + (await msg()).slice(0, 160) + '"');
  await shot('03-changed.png');
  const z0 = await E(() => window.civilcraft.project.state.alignments[0].pvis[0].z), n0 = await steps();
  await page.locator(`[data-xr-refresh="${NAME}"]`).click(); await give(RAISED, NAME);
  await page.waitForFunction(() => /Read .* again/.test(document.querySelector('[data-xr-msg]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const z1 = await E(() => window.civilcraft.project.state.alignments[0].pvis[0].z);
  ok(Math.abs(z1 - (z0 + 1)) < 1e-9 && (await steps()) === n0 + 1, `read again: the alignment follows the source (z ${z0} -> ${z1}) in one undo step`, await msg());

  console.log('\nSave, open, volumes');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON()));
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'container.civilcraft'); }, saved);
  await page.waitForTimeout(700);
  if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
  const re = await E(() => { const p = window.civilcraft.project; return { al: p.state.alignments.filter((a) => a.ref).length, rs: p.refSurfaces().length, sig: !!p.refSurfaces()[0]?.ref.sig, ch: p.volChoices().filter((c) => c.kind === 'extra').length }; });
  ok(re.al >= 2 && re.rs >= 1 && re.sig && re.ch >= 1, 'references, fingerprint and the volume choice survive save and open', re);
  await E(() => window.civilcraft.corridors.open()); await page.waitForSelector('[data-xr-file-row]');
  ok(await page.locator('[data-xr-file-row]').count() === 2, 'the reopened container lists both files');
  await shot('04-reopened.png');
  ok(problems.length === 0, 'no console errors', problems);
} catch (e) { fail++; console.log('  FAIL crashed ' + e.stack); } finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
