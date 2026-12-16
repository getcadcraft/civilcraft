#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-hole-inspect.mjs — Inspect holes on the lab page as it ships (the mesh kernel): the plate's seven holes with sizes and
 * depths, a click that highlights a row's hole, Save as CSV with the same rows, the mirrored body's copies with the hand the model
 * has (cosmetic: the callout's; modeled: left, with the words). Parts: holes-inspect-parts.json (inspectPlate, test-holetable.mjs).
 *   node tools/partcraft-test/browser-hole-inspect.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const parts = JSON.parse(fs.readFileSync(path.join(HERE, 'holes-inspect-parts.json'), 'utf8'));
  const load = async (k) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), JSON.stringify(parts[k])); await built(); await page.waitForTimeout(500); };
  const table = () => page.$$eval('[data-hole-row]', (rows) => rows.map((r) => [...r.cells].map((c) => c.firstChild?.textContent ?? '')));
  const open = async () => {
    const item = page.locator('.pc-tools [data-cmd="view-holes"]').first();
    if (!(await item.isVisible())) await page.locator('[data-views-menu] summary').first().click();
    await item.click();
    await page.waitForSelector('[data-holes]', { timeout: 20000 });
  };
  // the harness already leaves 429 (the shared lab's request limit) out of the console errors: each is named and counted here
  let limited = 0;
  page.on('response', (r) => { if (r.status() === 429) { limited++; console.log('  note: 429 ' + r.url()); } });
  console.log('\n== Inspect holes');
  // the shared test sign-in may hold a layout another run chose (one without this menu): start this page on the standard one
  const found = await page.evaluate(() => JSON.stringify({ all: localStorage.getItem('cc-workspace'), app: localStorage.getItem('cc-workspace-app'), drawn: window.ccWorkspaceEngine?.layout ?? null }));
  console.log('  note: layout found ' + found);
  await page.addInitScript(() => { try { localStorage.removeItem('cc-workspace'); localStorage.removeItem('cc-workspace-app'); } catch { /* no storage */ } });
  await h.open();
  if ((await page.evaluate(() => document.querySelector('main').dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design'); await page.waitForTimeout(300); }
  await load('cos');
  await open();
  const rows = await table();
  const got = rows.map((r) => r.slice(1, 7).join(' | '));
  const want = ['Plain | 6 | 7 | - | - | -', 'Counterbore ⌀11 × 6 | 6.6 | Through | - | - | -', 'Tapped | 6.8 | Through | - | M8×1.25 | Right', ...Array(4).fill('Plain | 5 | Through | - | - | -')];
  ok(JSON.stringify(got) === JSON.stringify(want), `seven rows with sizes and depths: ${JSON.stringify(got)}`);
  const heads = await page.$$eval('.pc-holes-table th', (l) => l.map((x) => x.textContent));
  ok(heads.join() === 'No.,Kind,Diameter (mm),Depth (mm),Far side,Thread,Hand', `headings: ${heads.join()}`);
  await shot('holes-list');
  await page.click('[data-hole-row="2"]');
  const marks = () => page.evaluate(() => (window.partcraft.view3d.marks || []).map((m) => (m.isInstancedMesh ? 'rings:' + m.count : 'faces:' + m.geometry.attributes.position.count / 3)));
  const two = await marks();
  ok((await page.getAttribute('[data-hole-row="2"]', 'aria-selected')) === 'true' && two.length === 2 && two[0] === 'rings:96' && /^faces:[1-9]/.test(two[1]), `a click on row 2 highlights the counterbore: ${two.join(' ')}`);
  await shot('holes-row-2');
  await page.keyboard.press('ArrowDown');
  ok((await page.getAttribute('[data-hole-row="3"]', 'aria-selected')) === 'true', 'the arrow key moves to row 3');
  const dl = page.waitForEvent('download');
  await page.click('[data-holes-csv]');
  const d = await dl, file = path.join(h.OUT, d.suggestedFilename());
  await d.saveAs(file);
  const text = fs.readFileSync(file, 'utf8'), lines = text.replace(/^﻿/, '').trim().split('\r\n');
  ok(/ - holes\.csv$/.test(d.suggestedFilename()) && text.startsWith('﻿') && lines.length === 8 && lines[0] === 'No.,Kind,Diameter (mm),Depth (mm),Far side,Thread,Hand,Note', `CSV ${d.suggestedFilename()}: header and 7 rows`);
  ok(/^3,Tapped,6\.8,Through,'?-,M8×1\.25,Right,/.test(lines[3]) && /^2,Counterbore ⌀11 × 6,6\.6,Through/.test(lines[2]) && lines[1].startsWith('1,Plain,6,7,'), `the same rows: ${lines.slice(1, 4).join(' / ')}`);

  await load('cosMirror');
  let all = await table(), taps = all.filter((r) => r[1] === 'Tapped');
  ok(all.length === 14 && taps.length === 2 && taps.every((r) => r[5] === 'M8×1.25' && r[6] === 'Right'), `mirrored body: 14 rows, both M8 with their hand (${all.length}; ${taps.map((r) => r[6]).join()})`);
  await load('modMirror');
  taps = (await table()).filter((r) => r[1] === 'Tapped');
  const notes = await page.$$eval('[data-hole-note]', (l) => l.map((x) => x.textContent));
  ok(taps.length === 2 && taps.map((r) => r[6]).sort().join() === 'Left,Right' && notes.includes('The thread in the model is left-hand, but its callout reads right-hand.'), `modeled thread mirrored: ${taps.map((r) => r[6]).join()} ${notes.join(' / ')}`);
  const left = await page.$$eval('[data-hole-row]', (l) => l.find((r) => /Left/.test(r.textContent))?.dataset.holeRow);
  await page.click(`[data-hole-row="${left}"]`);
  await shot('holes-mirrored-left');
  ok((await marks()).length === 2, 'the mirrored copy highlights');
  // the plate alone: the card says there are no holes, and names the holes it never lists
  parts.bare = { ...parts.cos, features: parts.cos.features.slice(0, 2) };
  await load('bare');
  const said = await page.$$eval('[data-holes-empty], [data-holes-not-listed]', (l) => l.map((x) => x.textContent));
  ok((await table()).length === 0 && said[0] === 'This part has no holes made by Hole or Thread.' && /sketch cut or an imported file, are not listed/.test(said[1]) && await page.isDisabled('[data-holes-csv]'), `no holes: ${said.join(' / ')}`);
  await page.click('[data-holes-close]');
  ok((await page.$('[data-holes]')) === null && (await marks()).length === 0, 'Close removes the card and the highlight');
  console.log(`  note: ${limited} answers with status 429 set aside`);
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-hole-inspect');
  const h = await startHarness({ ...args, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
