#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-geom-heal.mjs — 0.16 MW.1086 on the page (https://getcadcraft.com/lab/partcraft, the default mesh kernel): Check geometry › Heal.
 * 1 a clean part: no Heal button. 2 an STL of a 40 mm cube with a 10 mm cavity and a 1 mm tetrahedron 5 mm away (fixtures/gh-cavity.stl,
 * written by test-geom-heal.mjs): the panel lists the loose pieces (the tetrahedron and the cube opened as a solid inside), Heal… opens the form, Heal with the offered
 * values: the report names 1 loose piece removed, the list reads no faults, the volume is 40³ − 10³ within 0.1 %. 3 the history has a Heal
 * step; Undo brings the loose piece back, Redo heals again, Edit with loose = 0 keeps it. 4 save and reopen: the step, its report and
 * the healed body are there; Export STL of the healed body opens with no repair lines.
 *   PC_EXACT=0 node tools/partcraft-test/browser-geom-heal.mjs [--state <file>] [--out <dir>]
 */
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
async function openStl(name) {
  await dismissRecover(); await empty();
  await page.setInputFiles('input[data-file]', path.join(FX, name));
  await page.waitForSelector('dialog.pc-dialog[open]', { timeout: 20000 });
  await page.locator('dialog.pc-dialog[open] button[data-key="new"]').click(); await built();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 15000 }).catch(() => {});
}
async function openPanel() {
  await dismissRecover();
  if (await page.locator('[data-export-menu] > summary').isVisible()) { await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-cmd="export-geom"]'); }
  else await page.evaluate(() => document.querySelector('[data-export-menu] [data-cmd="export-geom"]').click());   // the ribbon hides the group while the imported step is selected
  await page.waitForSelector('dialog.pc-dialog [data-geom-panel]', { timeout: 60000 });
  await page.waitForTimeout(300);
  return page.evaluate(() => ({ text: document.querySelector('[data-geom-panel]').innerText, faults: [...document.querySelectorAll('[data-geom-fault]')].map((b) => [b.dataset.geomFault, Number(b.dataset.geomCount)]), clean: !!document.querySelector('[data-geom-clean]'), heal: document.querySelectorAll('[data-geom-heal]').length }));
}
const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(200); };
const vol = () => pc(() => window.partcraft.regen?.stats?.volume);
const healSteps = () => pc(() => window.partcraft.part.features.filter((f) => f.type === 'heal').map((f) => ({ loose: f.loose, join: f.join ?? null, report: f.report || null, status: window.partcraft.regen.results.get(f.id)?.status })));

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  const F = h.F;
  console.log('\n== 1 a clean part has no Heal button');
  await dismissRecover();
  await pc((t) => window.partcraft.openText(t, 'Flange.partcraft.json'), JSON.stringify(F.flange().part));
  await built();
  let d = await openPanel();
  ok(d.clean && d.heal === 0, 'the flange: no faults, no Heal button');
  await close();

  console.log('\n== 2 heal a cube with a cavity and a crumb');
  await openStl('gh-wrong.stl');
  const v0 = await vol();
  d = await openPanel();
  const loose = d.faults.find((f) => f[0] === 'loose');
  ok(loose && loose[1] === 2, 'two loose pieces listed (the crumb and the inner cube) (' + JSON.stringify(d.faults) + ' volume ' + v0 + ')');
  ok(d.heal === 1, 'a Heal… button on the body line');
  await page.click('[data-geom-heal]');
  await page.waitForSelector('[data-heal-form]');
  ok(/four repairs/.test(await page.locator('[data-heal-form]').innerText()), 'the form says what will be tried');
  await shot('heal-form');
  await page.click('[data-heal-go]');
  await page.waitForSelector('[data-heal-report]', { timeout: 60000 });
  await page.waitForTimeout(500);
  d = await page.evaluate(() => ({ text: document.querySelector('[data-geom-panel]').innerText, clean: !!document.querySelector('[data-geom-clean]'), rep: document.querySelector('[data-heal-report]')?.innerText || '' }));
  ok(/Loose pieces removed: 1/.test(d.rep) && /Pieces turned: 1/.test(d.rep) && /Openings left: 0/.test(d.rep), 'the report: ' + d.rep.replace(/\n/g, ' | '));
  ok(d.clean && /No faults found: closed/.test(d.text), 'the list now reads no faults');
  const v1 = await vol();
  ok(Math.abs(v1 - 63000) / 63000 < 1e-3, 'volume 40³ − 10³ within 0.1 % (' + v1 + ')');
  await shot('heal-done');
  await close();

  console.log('\n== 3 the history step, Undo, Redo, Edit');
  let steps = await healSteps();
  ok(steps.length === 1 && steps[0].status === 'ok', 'one Heal step in the history, built (' + JSON.stringify(steps) + ')');
  ok(steps[0] && steps[0].report && steps[0].report.looseRemoved === 1, 'its report is kept with the step');
  await pc(() => window.partcraft.run('undo')); await built();
  steps = await healSteps();
  d = await openPanel();
  ok(steps.length === 0 && d.faults.some((f) => f[0] === 'loose'), 'Undo takes the step out: the loose piece is back');
  await close();
  await pc(() => window.partcraft.run('redo')); await built();
  steps = await healSteps();
  d = await openPanel();
  ok(steps.length === 1 && d.clean, 'Redo heals again');
  await close();
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); window.partcraft.commit('Change Heal', () => { f.loose = 0; }); }); await built();
  d = await openPanel();
  ok(d.faults.some((f) => f[0] === 'loose'), 'Edit with loose = 0 keeps the tetrahedron');
  await close();
  await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); window.partcraft.commit('Change Heal', () => { f.loose = 0.001; }); }); await built();

  console.log('\n== 4 save, reopen, export');
  const text = await pc(async () => { const P = window.partcraft.P; return P.toJSON(window.partcraft.part); });
  await empty();
  await pc(([t]) => window.partcraft.openText(t, 'Healed.partcraft.json'), [text]); await built();
  steps = await healSteps();
  const v2 = await vol();
  ok(steps.length === 1 && steps[0].report && steps[0].report.looseRemoved === 1 && Math.abs(v2 - 63000) / 63000 < 1e-3, 'reopened: the Heal step, its report and the healed body (' + v2 + ')');
  const rep = await pc(async () => {
    const MI = await import('/assets/apps/partcraft/dev/meshimport.js');
    const bytes = window.partcraft.exportBytes('stl');
    const m = await MI.readMeshFile(bytes instanceof Uint8Array ? bytes : new Uint8Array(await bytes.arrayBuffer?.() || bytes), 'x.stl');
    const r = MI.repairMesh({ positions: m.positions, indices: m.indices });
    return { welded: r.report.welded, degenerate: r.report.degenerate, duplicates: r.report.duplicates, holes: r.report.holesFilled, flipped: r.report.flipped, closed: r.report.closed, tris: r.report.triangles };
  });
  ok(rep.closed && !rep.degenerate && !rep.duplicates && !rep.holes && !rep.flipped, 'Export STL of the healed body opens with no repair lines (' + JSON.stringify(rep) + ')');
    console.log('\n== 5 a cavity wound the right way stays a cavity');
  await openStl('gh-cavity.stl');
  const v5 = await vol();
  ok(Math.abs(v5 - 63000.17) < 1, 'the file opens with its cavity (' + v5 + ')');
  d = await openPanel();
  ok(d.faults.length === 1 && d.faults[0][0] === 'loose' && d.faults[0][1] === 1, 'only the crumb is listed (' + JSON.stringify(d.faults) + ')');
  await page.click('[data-geom-heal]'); await page.click('[data-heal-go]');
  await page.waitForSelector('[data-heal-report]', { timeout: 60000 }); await page.waitForTimeout(500);
  d = await page.evaluate(() => ({ clean: !!document.querySelector('[data-geom-clean]'), rep: document.querySelector('[data-heal-report]')?.innerText || '' }));
  ok(d.clean && /Loose pieces removed: 1/.test(d.rep) && !/Pieces turned/.test(d.rep), 'healed: crumb removed, nothing turned (' + d.rep.replace(/\n/g, ' | ') + ')');
  ok(Math.abs((await vol()) - 63000) < 1, 'volume stays 40³ − 10³');
  await close();

  console.log('\n== 6 (MW.1141) a typed joining distance: a box whose corner is split into an edge 0.02 mm long, and a crumb');
  await openStl('gh-splitloose.stl');
  const tri0 = await pc(() => window.partcraft.regen.mesh.indices.length / 3);
  d = await openPanel();
  ok(d.heal === 1 && d.faults.some((f) => f[0] === 'loose'), 'the crumb is listed, Heal is offered (' + JSON.stringify(d.faults) + ')');
  await page.click('[data-geom-heal]'); await page.waitForSelector('[data-heal-form]');
  const joinBox = page.locator('[data-heal-join]');
  ok((await joinBox.inputValue()) === '' && (await joinBox.getAttribute('placeholder')) === 'Automatic', 'Join points closer than: empty, reads Automatic');
  ok(/Join points closer than/.test(await page.locator('[data-heal-form]').innerText()), 'the field is in the form with its label and hint');
  // 3: over the limit (0.4 mm for a 40 mm box): refused in words naming the limit, nothing added to the history
  await joinBox.fill('0.5'); await page.click('[data-heal-go]');
  await page.waitForSelector('[data-heal-report="refused"]', { timeout: 30000 });
  let note = await page.locator('[data-heal-report="refused"]').innerText();
  ok(/limit of 0\.46 mm/.test(note), 'refused over the limit (a hundredth of the 46 mm largest size of the file), naming it: ' + note.replace(/\n/g, ' '));
  ok((await healSteps()).length === 0, 'nothing was added to the history');
  // not a number
  await page.click('[data-geom-heal]'); await page.waitForSelector('[data-heal-form]');
  await page.locator('[data-heal-join]').fill('abc'); await page.click('[data-heal-go]');
  ok(/Type a number above zero/.test(await page.locator('[data-heal-msg]').innerText()), 'text that is not a number is told so; still nothing added');
  // 1: 0.05 typed
  await page.locator('[data-heal-join]').fill('0.05'); await page.click('[data-heal-go]');
  await page.waitForSelector('[data-heal-report="done"]', { timeout: 60000 }); await page.waitForTimeout(500);
  const rep6 = await page.locator('[data-heal-report="done"]').innerText();
  ok(/1 points joined \(within 0\.05 mm\)/.test(rep6), 'the report says how many points were joined and within 0.05 mm: ' + rep6.replace(/\n/g, ' | '));
  const tri1 = await pc(() => window.partcraft.regen.mesh.indices.length / 3);
  ok(tri1 < tri0 && Math.abs((await vol()) - 64000) < 0.05 * 9600, 'the body is closed, the thin faces are gone (' + tri0 + ' → ' + tri1 + ' triangles, volume ' + (await vol()) + ')');
  d = await page.evaluate(() => ({ clean: !!document.querySelector('[data-geom-clean]') }));
  ok(d.clean, 'the list reads no faults');
  await close();
  steps = await healSteps();
  ok(steps.length === 1 && steps[0].join === 0.05, 'the Heal step keeps the distance (' + JSON.stringify(steps) + ')');
  // 4: the step's own properties show it; save and reopen builds the same body
  const tris = await pc(() => Array.from(window.partcraft.regen.mesh.indices));
  const text6 = await pc(async () => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(text6).features.find((f) => f.type === 'heal').join === 0.05, 'the part file carries join 0.05');
  await empty();
  await pc(([t]) => window.partcraft.openText(t, 'Joined.partcraft.json'), [text6]); await built();
  const tris2 = await pc(() => Array.from(window.partcraft.regen.mesh.indices));
  ok(tris.length === tris2.length && tris.every((v, i) => v === tris2[i]), 'reopened: the same body, triangle for triangle');
  const shown = await pc(async () => { const f = window.partcraft.part.features.find((x) => x.type === 'heal'); window.partcraft.selectFeature(f.id); await new Promise((r) => setTimeout(r, 400)); return document.querySelector('[data-heal-join]')?.value ?? null; });
  ok(shown === '0.05', 'editing the step shows the value (' + shown + ')');
  await shot('heal-join');
  ok(h.problems.length === 0, 'no console errors (' + h.problems.slice(0, 3).join(' | ') + ')');
} catch (e) { ok(false, 'run failed: ' + (e && e.stack || e)); try { console.log('dialogs:', await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText.slice(0, 300)))); await shot('heal-fail'); } catch { /* the page is gone */ } }
await h.finish();
