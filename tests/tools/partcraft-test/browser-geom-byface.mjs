#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-geom-byface.mjs — 0.16 MW.1141 on the page (https://getcadcraft.com/lab/partcraft): Check geometry lists every fault by the face
 * of the part that carries it. 1 a built part (the flange) with the smallest feature set high enough that faces count as slivers: the
 * sliver line has a closed "By face" disclosure; opened, its rows read "<feature>, face <n>: <count>", the counts add up to the line's
 * count, and a click on a row paints only that face's places. 2 an opened mesh file (faces with no feature): the faults are summed in one row
 * worded as such. Run with --mesh (mesh kernel) and without (the Exact Solids add-on builds the body): the same list is shown.
 *   node tools/partcraft-test/browser-geom-byface.mjs --mesh      (mesh kernel)
 *   node tools/partcraft-test/browser-geom-byface.mjs             (Exact Solids add-on)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(HERE, 'fixtures');
const { state, out } = cliArgs();
const EXACT = !process.argv.includes('--mesh') && process.env.PC_EXACT !== '0';   // --mesh: the default mesh kernel; otherwise the Exact Solids add-on builds the body
const h = await startHarness({ state, out, exact: EXACT });
const { page, ctx, ok, pc, built, shot } = h;

async function dismissRecover() {
  for (let i = 0; i < 3 && await page.locator('dialog[data-autosave-dialog][open]').count(); i++) {
    await page.keyboard.press('Escape');
    if (await page.locator('dialog[data-autosave-dialog][open]').count()) await page.locator('dialog[data-autosave-dialog][open] [data-autosave-discard]').first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
}
const empty = async () => { const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'); await pc(([t]) => window.partcraft.openText(t, 'Empty.partcraft.json'), [P.toJSON(P.newPart('Empty'))]); await built(); };
async function openPanel() {
  await dismissRecover();
  if (await page.locator('[data-export-menu] > summary').isVisible()) { await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-cmd="export-geom"]'); }
  else await page.evaluate(() => document.querySelector('[data-export-menu] [data-cmd="export-geom"]').click());
  await page.waitForSelector('dialog.pc-dialog [data-geom-panel]', { timeout: 60000 });
  await page.waitForTimeout(300);
}
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(200); };
/** The triangles painted red and the face number the build gave each: { n, faces: [triFace values] } */
const painted = () => pc(() => {
  const v = window.partcraft.view, c = v.mesh?.geometry.getAttribute('color'), tf = window.partcraft.regen.mesh.triFace, faces = new Set(); let n = 0;
  if (c && v.plotted) for (let i = 0; i < c.count; i += 3) if (c.getX(i) > 0.9 && c.getY(i) < 0.3) { n++; faces.add(tf ? tf[i / 3] : -1); }
  return { n, faces: [...faces] };
});
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-geom-byface="sliver"] [data-geom-face-row]')].map((b) => ({ id: b.dataset.geomFaceRow, count: Number(b.dataset.geomFaceCount), text: b.innerText })));

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const F = h.F;
  console.log('\n== 1 a built part: slivers listed by face (' + (EXACT ? 'Exact Solids add-on' : 'mesh kernel') + ')');
  await dismissRecover();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  await openPanel();
  let line = null, size = 0;
  for (const s of ['1', '3', '6', '12']) {   // the smallest feature, raised until some faces count as slivers
    await page.fill('[data-geom-min]', s); await page.dispatchEvent('[data-geom-min]', 'change'); await page.waitForTimeout(500);
    line = await page.evaluate(() => { const b = document.querySelector('[data-geom-fault="sliver"]'); return b ? Number(b.dataset.geomCount) : 0; });
    if (line > 0) { size = s; break; }
  }
  await page.evaluate(() => document.querySelector('[data-geom-min]').blur()); await page.waitForTimeout(600);   // the blur fires its own change: let the list be made again before clicking in it
  ok(line > 0, 'a sliver line with a count at smallest feature ' + size + ' mm (' + line + ')');
  const dis = await page.evaluate(() => { const d = document.querySelector('[data-geom-byface="sliver"]'); return d ? { open: d.open, tag: d.tagName } : null; });
  ok(dis && dis.tag === 'DETAILS' && dis.open === false, 'the line has a disclosure under it, closed at first');
  await page.click('[data-geom-byface="sliver"] > summary');
  let r = await rows();
  ok(r.length > 0 && r.every((x) => /, face \d+: \d+$|^Faces with no feature: \d+$/.test(x.text)), 'rows read "<feature>, face <n>: <count>": ' + r.slice(0, 4).map((x) => x.text).join(' | '));
  ok(r.reduce((a, x) => a + x.count, 0) === line, 'the row counts add up to the line\'s count (' + r.reduce((a, x) => a + x.count, 0) + ' of ' + line + ')');
  await shot('byface-' + (EXACT ? 'exact' : 'mesh'));
  const row = r.find((x) => x.id !== 'none');
  ok(!!row, 'at least one row names a feature face');
  if (row) {
    await page.click('[data-geom-face-row="' + row.id + '"]'); await page.waitForTimeout(400);
    const p = await painted();
    ok(p.n === row.count && p.faces.length === 1, 'a click paints only that face\'s places: ' + p.n + ' triangles on face(s) ' + JSON.stringify(p.faces) + ' (row says ' + row.count + ')');
    if (r.length > 1) {
      const other = r.find((x) => x !== row);
      await page.click('[data-geom-face-row="' + other.id + '"]'); await page.waitForTimeout(400);
      const q = await painted();
      ok(q.n === other.count && (q.faces.length !== 1 || p.faces[0] !== q.faces[0] || other.id === 'none'), 'another row paints its own places (' + q.n + ' of ' + other.count + ')');
    }
  }
  await close();

  console.log('\n== 2 an opened mesh file: places on faces with no feature are one row' + (EXACT ? ' (mesh kernel run only: skipped here)' : ''));
  if (!EXACT) {
  await dismissRecover(); await empty();
  await page.setInputFiles('input[data-file]', path.join(FX, 'gh-wrong.stl'));
  await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 20000 });
  await page.locator('dialog.pc-dialog[open] button[data-key="new"]').click(); await built();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 15000 }).catch(() => {});
  await openPanel();
  const has = await page.evaluate(() => [...document.querySelectorAll('[data-geom-byface="loose"] [data-geom-face-row]')].map((b) => [b.dataset.geomFaceRow, Number(b.dataset.geomFaceCount), b.textContent]));
  const looseCount = await page.evaluate(() => Number(document.querySelector('[data-geom-fault="loose"]')?.dataset.geomCount || 0));
  ok(looseCount === 2 && has.length >= 1 && has.every((x) => x[0] === 'none' || /face/.test(x[2])), 'the loose line opens into rows: ' + JSON.stringify(has));
  const none = has.filter((x) => x[0] === 'none');
  ok(none.length <= 1, 'faces with no feature are summed in one row (' + (none[0] ? none[0][2] : 'none: the file\'s faces carry a feature') + ')');
  await close();
  }
  ok(h.problems.length === 0, 'no console errors (' + h.problems.slice(0, 3).join(' | ') + ')');
} catch (e) { ok(false, 'run failed: ' + (e && e.stack || e)); try { await shot('byface-fail'); } catch { /* the page is gone */ } }
await h.finish();
