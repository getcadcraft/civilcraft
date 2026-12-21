#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-heal-exact.mjs — 0.16 MW.1187 lane 2 on the page (https://getcadcraft.com/lab/partcraft): Heal on the exact faces of an opened STEP file.
 * Needs fixtures/mw1187-loose-box.step (the six faces of a 100 mm box as loose faces about 0.02 mm apart) written by test-heal-exact.mjs.
 * 1 open it: what the import box says before any Heal (logged: the mesh reader welds 0.02 mm gaps by itself, so the file opens closed today), the Heal block with "Join points closer than".
 * 2 join 0.001: Heal says the faces stay open and draws the free edges; nothing is added to the part.
 * 3 join 0.05: the import box now reads closed with the Heal report lines; open as a new part: one body, the box's volume, the report kept
 *   with the import step; save and reopen keeps it; Check geometry › opened files shows the Heal lines.
 *   PC_EXACT=0 node tools/partcraft-test/browser-heal-exact.mjs [--state <file>] [--out <dir>]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(HERE, 'fixtures');
const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: process.env.PC_EXACT === '1' });
const { page, ctx, ok, pc, built, shot } = h;
const dlg = 'dialog.pc-dialog[open]';
const info = (m) => console.log('  info ' + m);
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);

async function dismissRecover() {
  for (let i = 0; i < 3 && await page.locator('dialog[data-autosave-dialog][open]').count(); i++) {
    await page.keyboard.press('Escape');
    if (await page.locator('dialog[data-autosave-dialog][open]').count()) await page.locator('dialog[data-autosave-dialog][open] [data-autosave-discard]').first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
}
const empty = async () => { const P = await import('../../public_html/assets/apps/partcraft/dev/part.js'); await pc(([t]) => window.partcraft.openText(t, 'Empty.partcraft.json'), [P.toJSON(P.newPart('Empty'))]); await built(); };
const openFile = async (name) => { await dismissRecover(); await empty(); await page.setInputFiles('input[data-file]', path.join(FX, name)); await page.waitForSelector(dlg, { timeout: 30000 }); };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  for (const addon of [false, true]) {
  if (addon) { await setAddon(true); await h.open(); }
  console.log('\n######## Exact Solids add-on ' + (addon ? 'ON' : 'OFF') + ' ########');
  console.log('\n== 1 open the loose faces: what the box says before Heal');
  await openFile('mw1187-loose-box.step');
  const before = await page.evaluate(() => ({ text: document.querySelector('dialog.pc-dialog[open]').innerText, closed: document.querySelector('[data-mesh-closed]')?.dataset.meshClosed, heal: !!document.querySelector('[data-heal-exact]'), healBtn: !!document.querySelector('dialog.pc-dialog[open] button[data-key="heal"]') }));
  info('before Heal the import box reads: ' + before.text.replace(/\n+/g, ' | ').slice(0, 600));
  info('meshClosed before Heal = ' + before.closed + ' (the mesh reader closes gaps of this size by itself; Heal is offered whenever the file holds loose faces)');
  ok(before.heal && before.healBtn && /Join points closer than/.test(before.text), 'the box offers Heal with "Join points closer than"');
  await shot('heal-exact-offer');

  console.log('\n== 2 join 0.001: the faces stay open, the free edges are drawn');
  await page.fill('[data-heal-exact-join]', '0.001');
  await page.click(dlg + ' button[data-key="heal"]');
  await page.waitForSelector('[data-heal-result]', { timeout: 60000 });
  const r2 = await page.evaluate(() => ({ kind: document.querySelector('[data-heal-result]').dataset.healResult, text: document.querySelector('[data-heal-result]').innerText, free: Number(document.querySelector('[data-heal-free]')?.dataset.healFree || 0) }));
  ok(r2.kind === 'open' && /stay open/.test(r2.text) && r2.free > 0, 'open result with ' + r2.free + ' free edges drawn: ' + r2.text.replace(/\n+/g, ' | ').slice(0, 300));
  await shot('heal-exact-open');
  await page.click(dlg + ' button[data-key="cancel"]');
  ok((await pc(() => window.partcraft.part.features.length)) === 0, 'nothing was added to the part');

  console.log('\n== 3 join 0.05: one closed solid, the report kept with the import step');
  await openFile('mw1187-loose-box.step');
  await page.fill('[data-heal-exact-join]', '0.05');
  await page.click(dlg + ' button[data-key="heal"]');
  await page.waitForFunction(() => /Closed into one solid/.test(document.querySelector('dialog.pc-dialog[open]')?.innerText || ''), null, { timeout: 60000 });
  const r3 = await page.evaluate(() => document.querySelector('dialog.pc-dialog[open]').innerText);
  ok(/free edges sewn/.test(r3) && /Closed into one solid/.test(r3) && /Joining distance used: 0\.05 mm/.test(r3), 'the box lists the Heal report: ' + r3.replace(/\n+/g, ' | ').slice(0, 400));
  await shot('heal-exact-closed');
  await page.click(dlg + ' button[data-key="new"]'); await built();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 20000 }).catch(() => {});
  const v = await pc(() => ({ vol: window.partcraft.regen.stats?.volume, steps: window.partcraft.part.features.filter((f) => f.type === 'import').map((f) => ({ healExact: f.healExact || null, status: window.partcraft.regen.results.get(f.id)?.status })) }));
  ok(v.steps.length === 1 && v.steps[0].status === 'ok' && v.steps[0].healExact && v.steps[0].healExact.sewn > 0 && v.steps[0].healExact.freeAfter === 0, 'one import step, built, with the Heal report ' + JSON.stringify(v.steps[0]));
  ok(Math.abs(v.vol - 1e6) / 1e6 < 2e-3, 'one solid with the box\'s volume (' + v.vol + ')');
  const text = await pc(async () => window.partcraft.P.toJSON(window.partcraft.part));
  await empty();
  await pc(([t]) => window.partcraft.openText(t, 'Healed.partcraft.json'), [text]); await built();
  const again = await pc(() => ({ vol: window.partcraft.regen.stats?.volume, rep: window.partcraft.part.features.find((f) => f.type === 'import')?.healExact || null }));
  ok(again.rep && again.rep.sewn > 0 && Math.abs(again.vol - v.vol) < 1, 'saved and reopened: the report and the body are there');
  console.log('\n== 4 Check geometry lists what Heal did');
  await page.evaluate(() => document.querySelector('[data-export-menu] [data-cmd="export-geom"]').click());
  await page.waitForSelector('dialog.pc-dialog [data-geom-panel]', { timeout: 60000 });
  const g = await page.evaluate(() => document.querySelector('[data-geom-opened]')?.innerText || '');
  ok(/free edges sewn/.test(g), 'the opened-file block carries the Heal lines: ' + g.replace(/\n+/g, ' | ').slice(0, 200));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  console.log('\n== 5 a file of curves that miss by 0.01 mm (add-on ' + (addon ? 'on' : 'off') + ')');
  await openFile('mw1187-curves.step');
  const cb = await page.evaluate(() => ({ text: document.querySelector('dialog.pc-dialog[open]').innerText, found: document.querySelector('[data-heal-curves]')?.dataset.healCurves || '' }));
  info('before Heal the curves box reads: ' + cb.text.replace(/\n+/g, ' | ').slice(0, 300));
  ok(cb.found === '4', 'the box offers Heal for the 4 curves');
  await page.fill('[data-heal-exact-join]', '0.05');
  await page.click(dlg + ' button[data-key="heal"]');
  await page.waitForSelector('[data-heal-result]', { timeout: 30000 });
  const cr = await page.evaluate(() => ({ kind: document.querySelector('[data-heal-result]').dataset.healResult, text: document.querySelector('[data-heal-result]').innerText }));
  ok(cr.kind === 'closed' && /4 curves joined, 1 turned round/.test(cr.text) && /closed outline/.test(cr.text), 'one closed outline: ' + cr.text.replace(/\n+/g, ' | '));
  await shot('heal-exact-curves');
  await page.click(dlg + ' button[data-key="keep"]');
  await page.waitForTimeout(800);
  const kept = await pc(() => ({ ws: window.partcraft.workspace || null, st: document.querySelector('[data-status]')?.textContent || '' }));
  info('after Keep the curves: ' + JSON.stringify(kept));
  }
  ok(h.problems.length === 0, 'no console errors (' + h.problems.slice(0, 3).join(' | ') + ')');
} catch (e) { ok(false, 'run failed: ' + (e && e.stack || e)); try { console.log('dialogs:', await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText.slice(0, 300)))); } catch { /* page gone */ } }
await h.finish();
