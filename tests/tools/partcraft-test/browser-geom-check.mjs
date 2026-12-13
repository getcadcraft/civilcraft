#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-geom-check.mjs — 0.14 MW.228 on the page (https://getcadcraft.com/lab/partcraft, the default mesh kernel):
 * Export › Check geometry. 1 the flange: "No faults found", volume = the part's. 2 an STL of two cubes through each other and an STL
 * with a loose shell inside: the panel lists crossing faces / loose pieces with counts, Show paints and turns the view, Esc clears.
 * 3 an STL with a hole and a flipped face: opens closed, the panel shows "When it was opened". 4 an STL that cannot close: the
 * import box lists the opening and draws its rim. 5 the after-rebuild setting is remembered, a size change leaves no Problems line.
 *   PC_EXACT=0 node tools/partcraft-test/browser-geom-check.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(HERE, 'fixtures');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;

async function dismissRecover() {
  for (let i = 0; i < 3 && await page.locator('dialog[data-autosave-dialog][open]').count(); i++) {
    await page.keyboard.press('Escape');
    if (await page.locator('dialog[data-autosave-dialog][open]').count()) await page.locator('dialog[data-autosave-dialog][open] [data-autosave-discard]').first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
}
const empty = async () => { const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'); await pc(([t]) => window.partcraft.openText(t, 'Empty.partcraft.json'), [P.toJSON(P.newPart('Empty'))]); await built(); };
async function openStl(name, key = 'new') {
  await dismissRecover(); await empty();
  await page.setInputFiles('input[data-file]', path.join(FX, name));
  await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 20000 });
  const text = await page.locator('dialog.pc-dialog[open]').last().innerText();
  const dom = await page.evaluate(() => ({ openings: document.querySelector('[data-geom-openings]')?.dataset.geomOpenings || null, rims: !!document.querySelector('[data-geom-rims]') }));
  if (key) { await page.locator('dialog.pc-dialog[open] button[data-key="' + key + '"]').click(); await built(); } 
  return { text, ...dom };
}
async function openPanel() {
  await dismissRecover();
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-geom"]');
  await page.waitForSelector('dialog.pc-dialog [data-geom-panel]', { timeout: 60000 });
  await page.waitForTimeout(300);
  return page.evaluate(() => ({ text: document.querySelector('[data-geom-panel]').innerText, faults: [...document.querySelectorAll('[data-geom-fault]')].map((b) => [b.dataset.geomFault, Number(b.dataset.geomCount)]), clean: !!document.querySelector('[data-geom-clean]') }));
}
const painted = () => pc(() => { const v = window.partcraft.view; const c = v.mesh?.geometry.getAttribute('color'); let n = 0; if (c && v.plotted) for (let i = 0; i < c.count; i += 3) if (c.getX(i) > 0.9 && c.getY(i) < 0.3) n++; return { plotted: !!v.plotted, tris: n, overlay: v.overlays.has('geomcheck'), zoom: v.camera.zoom }; });
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(200); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const F = h.F;
  console.log('\n== 1 the flange');
  await dismissRecover();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  const vol = await pc(() => window.partcraft.regen.stats.volume);
  let d = await openPanel();
  const m = /volume ([0-9.e+-]+)/.exec(d.text);
  ok(d.clean && /No faults found: closed/.test(d.text), 'a clean part reads "No faults found: closed"');
  ok(m && Math.abs(Number(m[1]) - vol) / vol < 1e-3, 'with the part\'s volume (' + (m && m[1]) + ' vs ' + vol.toFixed(2) + ')');
  ok(/left off above 45000 triangles/.test(d.text), 'the panel states the size limit of the after-rebuild check');
  await shot('geom-check-clean');
  await close();

  console.log('\n== 2 crossing cubes and a loose shell');
  const a = await openStl('gc-crossing-cubes.stl');
  ok(a.rims === false, 'the crossing cubes file opens as a body');
  d = await openPanel();
  const cross = d.faults.find((f) => f[0] === 'selfcross');
  ok(cross && cross[1] > 0, 'crossing faces listed with a count (' + JSON.stringify(d.faults) + ')');
  const z0 = (await painted()).zoom;
  await page.click('[data-geom-fault="selfcross"]');
  await page.waitForTimeout(300);
  let p = await painted();
  ok(p.plotted && p.tris > 0, 'Show paints the crossing faces (' + p.tris + ' triangles)');
  ok(p.zoom !== z0, 'and turns the view to them (zoom ' + z0.toFixed(2) + ' → ' + p.zoom.toFixed(2) + ')');
  await shot('geom-check-crossing');
  await close();
  p = await painted();
  ok(!p.plotted && !p.overlay, 'closing the panel clears the paint');
  await openStl('gc-loose-shell.stl');
  d = await openPanel();
  const loose = d.faults.find((f) => f[0] === 'loose');
  ok(loose && loose[1] === 1, 'a loose shell: loose 1 (' + JSON.stringify(d.faults) + ')');
  if (loose) { await page.click('[data-geom-fault="loose"]'); await page.waitForTimeout(300); p = await painted(); ok(p.plotted && p.tris > 0, 'Show paints the loose piece (' + p.tris + ')'); }
  await close();

  console.log('\n== 3 a hole filled and a face turned on opening');
  const o = await openStl('gc-hole-flip.stl');
  ok(/closes|closed/i.test(o.text), 'the file opens closed: ' + o.text.split('\n').filter((l) => /hole|turned|flip/i.test(l)).join(' | '));
  d = await openPanel();
  ok(/When it was opened/.test(d.text) && /1 hole/i.test(d.text) && /1 triangle turned/i.test(d.text), 'the panel shows "When it was opened": 1 hole filled, 1 triangle turned');
  ok(d.clean, 'and the body checks clean');
  await close();

  console.log('\n== 4 a file that cannot be closed');
  const c = await openStl('gc-open-box.stl', 'cancel');
  ok(c.openings !== null && Number(c.openings) >= 1 && c.rims, 'the import box lists the opening and draws its rim (' + c.openings + ' opening)');
  ok(/Opening 1: rim/.test(c.text), 'with its size');
  await shot('geom-check-openings');

  console.log('\n== 5 the setting and a rebuild');
  await dismissRecover();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  d = await openPanel();
  const on = await page.isChecked('[data-geom-after]');
  ok(on, 'Check bodies after each rebuild is on by default');
  await page.uncheck('[data-geom-after]'); await close();
  ok(await pc(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}').checkAfterRebuild === false), 'switched off: remembered in the settings');
  d = await openPanel(); ok(!(await page.isChecked('[data-geom-after]')), 'and still off when the panel opens again');
  await page.check('[data-geom-after]'); await close();
  ok(await pc(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}').checkAfterRebuild === true), 'switched on again: remembered');
  await pc(() => { const f = window.partcraft.part.features[0]; window.partcraft.part.features[0] = f; return window.partcraft.rebuild?.(); });
  await built();
  const probs = await pc(() => (window.ccProblems?.list?.() || window.ccProblems?.all?.() || []).filter?.((x) => /geom/.test(x.id || x.code || '')).length ?? 0);
  ok(probs === 0, 'a rebuild of a sound part leaves no geometry line in Problems');
  const fired = await pc(async () => {   // the default kernel cannot make an open body, so the line is tried on a made one (a cube with a side left out)
    const GU = await import('/assets/apps/partcraft/dev/geom-check-ui.js');
    const pos = new Float32Array([0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1]), idx = new Uint32Array([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5]);
    const part = window.partcraft.part, mk = () => ({ mesh: { positions: pos, indices: idx } });
    return { on: GU.quickProblems(part, mk(), { checkAfterRebuild: true }).length, off: GU.quickProblems(part, mk(), { checkAfterRebuild: false }).length };
  });
  ok(fired.on === 1 && fired.off === 0, 'an open body adds one Problems line with the setting on, none with it off (' + JSON.stringify(fired) + ')');
  ok(h.problems.length === 0, 'no console errors (' + h.problems.slice(0, 3).join(' | ') + ')');
} catch (e) { ok(false, 'run failed: ' + (e && e.stack || e)); }
await h.finish();
