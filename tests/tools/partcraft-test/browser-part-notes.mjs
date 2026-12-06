#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-notes.mjs — 0.13 MW.65: numbered notes pinned to the part, in headless Chromium by clicks (mesh kernel, PC_EXACT=0):
 * a block with a hole; the Note command on the top face, the hole's rim and a corner; the markers and the Notes panel; the block
 * made taller (marker 1 rides up); the hole deleted (note 2 lost, dashed ring); tick, filter, zoom to a row; undo / redo; save and
 * reopen; renumber; CSV. Steps 1 to 5 of docs/market-builds/MW.65.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-notes.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const nt = () => pc(() => (window.partcraft.part.notes || []).map((n) => ({ n: n.n, text: n.text, kind: n.on.kind, at: n.at, done: n.done, lost: n.lost })));
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const cmd = (c) => page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), c);
  const typeNote = async (p, text) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await page.waitForSelector('[data-note-input]'); await page.fill('[data-note-input]', text); await page.press('[data-note-input]', 'Enter'); await page.waitForTimeout(150); };
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const rebuilt = async () => { await built(); await page.waitForTimeout(300); };

  console.log('\n== part notes: block with a hole');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Notes');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 20, through: true });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Notes.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const faces = await pc(() => window.partcraft.regen.faces.map((f) => ({ name: f.name, at: f.at, type: f.type })));
  const edges = await pc(() => window.partcraft.regen.edges.length);
  ok(faces.length > 0 && edges > 0, `the default kernel names faces and edges (${faces.length} faces, ${edges} edges)`);
  await shot('notes-0-block');
  const box = await pc(() => { const b = window.partcraft.regen.mesh.bbox || null; return b; });
  console.log('  faces:', JSON.stringify(faces.slice(0, 8)));
  await cmd('view-note');
  ok(await pc(() => window.partcraft.notes.cmdActive), 'the Note command is on');
  // find a point on the top face, a point on the hole rim, a corner from the rebuild's own tables
  const spots = await pc(() => {
    const r = window.partcraft.regen;
    const top = r.faces.filter((f) => f.type === 'plane' && f.n && Math.abs(f.n[2]) > 0.99).sort((a, b) => b.at[2] - a.at[2])[0];
    const rim = r.edges.filter((e) => e.circ).sort((a, b) => b.circ.c[2] - a.circ.c[2])[0];
    const zs = r.edges.flatMap((e) => [e.a[2], e.b[2]]); const zTop = Math.max(...zs);
    const corner = r.edges.flatMap((e) => [e.a, e.b]).filter((p) => Math.abs(p[2] - zTop) < 1e-6).sort((a, b) => a[0] + a[1] - b[0] - b[1])[0];
    return { top: top && [top.at[0] - 12, top.at[1] - 8, top.at[2]], rim: rim && [rim.circ.c[0] + rim.circ.r, rim.circ.c[1], rim.circ.c[2]], corner, topName: top?.name };
  });
  console.log('  spots:', JSON.stringify(spots));
  await typeNote(spots.top, 'check flatness');
  await typeNote(spots.rim, 'deburr');
  await typeNote(spots.corner, 'datum');
  let notes = await nt();
  ok(notes.length === 3 && notes.map((n) => n.n).join() === '1,2,3', 'three notes numbered 1, 2, 3: ' + JSON.stringify(notes.map((n) => [n.n, n.kind])));
  ok(notes.map((n) => n.kind).join() === 'face,edge,point', 'on a face, an edge and a corner point');
  const dots = await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => b.textContent));
  ok(dots.join() === '1,2,3', 'markers 1, 2, 3 drawn: ' + dots);
  const rowsText = await page.$$eval('[data-note-row]', (rs) => rs.map((r) => r.textContent));
  ok(rowsText.length === 3 && /Face of/.test(rowsText[0]) && /Edge of/.test(rowsText[1]) && /Point of/.test(rowsText[2]), 'the panel lists them with what they are on: ' + rowsText.join(' | '));
  await shot('notes-1-three');
  await cmd('view-note');   // command off
  ok(!(await pc(() => window.partcraft.notes.cmdActive)), 'the Note command is off again');

  console.log('== step 2: taller block, then the hole deleted');
  const z0 = notes[0].at[2];
  await pc(() => window.partcraft.selectFeature('f2'));
  await control('Depth').fill('30'); await control('Depth').press('Enter');
  await rebuilt();
  notes = await nt();
  ok(Math.abs(notes[0].at[2] - (z0 + 10)) < 1e-6, `marker 1 rides up with the top face (${z0} → ${notes[0].at[2]})`);
  ok(notes[1].at[2] > z0 + 9 && !notes[1].lost, 'note 2 stays on the rim');
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), holeId);
  await page.locator('.pc-stage, [data-stage]').first().focus().catch(() => {});
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  await rebuilt();
  notes = await nt();
  ok(notes[1].lost && !notes[0].lost && !notes[2].lost, 'hole deleted: note 2 is Lost');
  ok(await page.$eval('.pc-note-mark[data-note="2"]', (b) => b.classList.contains('is-lost') && getComputedStyle(b).borderStyle === 'dashed'), 'its marker has a dashed ring');
  ok((await page.$$eval('[data-note-row]', (r) => r.length)) === 3, 'still listed');

  console.log('== step 3: tick, filter, count');
  await page.click('[data-note-done] >> nth=0');
  await page.waitForTimeout(100);
  notes = await nt();
  ok(notes[0].done, 'note 1 ticked done');
  ok(await page.$eval('.pc-note-mark[data-note="1"], .pc-note-mark.is-done', (b) => b.classList.contains('is-done')), 'marker 1 is grey with a tick');
  await page.selectOption('[data-notes-filter]', 'open');
  const open = await page.$$eval('[data-note-row]', (r) => r.map((x) => x.dataset.noteRow));
  ok(open.join() === '3', 'filter Open shows 3 only: ' + open);
  const tab = await page.textContent('[data-notes-tab]');
  ok(/\(1 open\)/.test(tab), 'the tab says 1 open, lost counted apart: ' + tab);
  await page.selectOption('[data-notes-filter]', 'all');

  console.log('== step 4: row click zooms; orbit');
  const zoom0 = await pc(() => window.partcraft.view.camera.zoom);
  await page.click('[data-note-row="3"]');
  await page.waitForTimeout(200);
  const zoom1 = await pc(() => window.partcraft.view.camera.zoom);
  const tgt = await pc(() => window.partcraft.view.controls.target.toArray());
  const n3 = (await nt())[2].at;
  ok(zoom1 > zoom0 && Math.hypot(tgt[0] - n3[0], tgt[1] - n3[1], tgt[2] - n3[2]) < 1e-6, `the view zooms to the corner (zoom ${zoom0} → ${zoom1})`);
  const [sx, sy] = await screenOf(n3);
  const m3 = await page.$eval('.pc-note-mark[data-note="3"]', (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  ok(Math.hypot(sx - m3[0], sy - m3[1]) < 3, 'marker 3 sits on the corner');
  await shot('notes-4-zoom');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const before = await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => b.style.left + ',' + b.style.top));
  await pc(() => window.partcraft.view.orbitBy(150, 20));
  await page.waitForTimeout(500);
  const after = await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => ({ p: b.style.left + ',' + b.style.top, behind: b.classList.contains('is-behind') })));
  const placed = await Promise.all((await nt()).map((n) => screenOf(n.at)));
  const rect = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left, r.top]; });
  const stay = after.every((a, i) => { const [x, y] = a.p.split(',').map(parseFloat); return Math.hypot(x - (placed[i][0] - rect[0]), y - (placed[i][1] - rect[1])) < 2; });
  ok(stay, 'after orbiting the markers stay on their places');
  ok(after.some((a) => a.behind), 'a marker behind the part is dimmed: ' + JSON.stringify(after.map((a) => a.behind)));
  await shot('notes-4-orbit');

  console.log('== step 5: undo, redo, save and reopen, renumber, CSV');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  ok((await nt())[0].done === false, 'undo: note 1 is open again');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(300);
  ok((await nt())[0].done === true, 'redo: ticked again');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Notes.partcraft.json'), saved);
  await built(); await page.waitForTimeout(300);
  const again = await nt();
  ok(again.length === 3 && again[0].done && again[1].lost && again[2].text === 'datum', 'save and reopen: all notes as they were');
  await page.evaluate(() => document.querySelector('[data-note-row="2"] [data-note-delete]').click());
  await page.waitForTimeout(150);
  await page.click('[data-notes-renumber]');
  await page.waitForTimeout(150);
  ok((await nt()).map((n) => n.n).join() === '1,2', 'renumber after deleting 2: 1, 2');
  const csv = await pc(() => window.partcraft.P && import('/assets/apps/partcraft/dev/part-notes.js').then((m) => m.notesCsv(window.partcraft.part)));
  ok(/^Number,Note,On,By,Date,State/.test(csv) && csv.split('\r\n').length === 4, 'CSV: header and two rows');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
