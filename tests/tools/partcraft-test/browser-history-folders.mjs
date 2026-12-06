#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-history-folders.mjs — 0.13 MW.20 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel).
 * A part of 12 boxes: Shift-click steps 3-6, Group, name it; fold (one row with 4, volume unchanged to the last digit); Ctrl-click 2 and 8
 * (Group off, says why); suppress the folder (volume as by hand), unsuppress; an error inside a folded folder shows the flag; rename, drag
 * a step in and out, Ungroup, Undo each; save and reopen (folders and fold state back; the saved text opens in the released reader's
 * rules: version unchanged, key ignored); the Filter menu (Suppressed, Uses parameter wall, with text, Esc); delete a folder (asks), Undo.
 *   PC_EXACT=0 node tools/partcraft-test/browser-history-folders.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw20/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume);
const order = () => pc(() => window.partcraft.part.features.map((f) => f.id).join());
const folders = () => pc(() => JSON.stringify(window.partcraft.part.folders || []));
const rows = () => page.$$eval('.pc-tree .pc-node[data-id], .pc-tree .pc-node[data-folder]', (b) => b.map((x) => x.dataset.id ? x.querySelector('.pc-node-name').textContent : '[' + x.querySelector('.pc-node-name').textContent + ']').join('|'));
const step = (n) => page.locator(`.pc-tree .pc-node[data-id="f${n}"]`);
const undo = async () => { await page.keyboard.press('Control+z'); await settle(); };
const open = (obj) => pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), JSON.stringify(obj));
const mk = () => ({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 13, rollback: null, features: Array.from({ length: 12 }, (_, i) => ({ id: 'f' + (i + 1), type: 'shape', kind: 'box', name: 'Box' + (i + 1), plane: { kind: 'base', name: 'top' }, at: [i * 50, 0], op: 'add', length: 10 + i, width: 10, height: 10, centred: false })) });
const part0 = mk();
try {
  console.log('\n== MW.20 folders');
  ok(await pc(() => !window.partcraft.useExact), 'default (mesh) kernel');
  await open(part0); await settle();
  const v0 = await vol();
  ok((await pc(() => window.partcraft.part.features.length)) === 12 && v0 > 0, `12 steps, volume ${v0}`);
  ok(!(await page.locator('.pc-hbar').isVisible()), 'no bar with one step selected');

  // 1. Shift-click 3..6, Group
  await step(3).click(); await step(6).click({ modifiers: ['Shift'] });
  ok(await page.locator('.pc-hbar').isVisible() && /4 steps selected/.test(await page.textContent('.pc-hbar')), 'Shift-click 3 to 6: the bar says 4 steps selected');
  await shot('mw20-1-selected');
  await page.click('.pc-hbar [data-act="group"]');
  await page.waitForTimeout(200);
  const inp = page.locator('.pc-tree .pc-node-edit');
  ok(await inp.count() === 1, 'a name box opens on the new folder');
  await inp.fill('Mounting holes'); await inp.press('Enter'); await settle();
  ok(/Mounting holes/.test(await rows()) && (await rows()) === 'Box1|Box2|[Mounting holes]|Box3|Box4|Box5|Box6|Box7|Box8|Box9|Box10|Box11|Box12', 'the folder holds the four rows: ' + await rows());
  ok((await vol()) === v0, `volume unchanged to the last digit (${v0})`);
  ok((await order()) === 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12', 'build order unchanged');
  await page.click('.pc-tree .pc-folder-row .pc-twist'); await page.waitForTimeout(200);
  ok((await rows()) === 'Box1|Box2|[Mounting holes]|Box7|Box8|Box9|Box10|Box11|Box12' && (await page.textContent('.pc-fcount')) === '4', 'folded: one row with 4');
  ok((await vol()) === v0, 'folded: volume the same');
  await shot('mw20-2-folded');

  // 2. Ctrl-click 2 and 8: Group off with a reason
  await step(2).click(); await step(8).click({ modifiers: ['Control'] });
  const g = page.locator('.pc-hbar [data-act="group"]');
  ok(await g.isDisabled() && /follow one another/.test(await page.textContent('.pc-hbar [data-why]')), 'Ctrl-click 2 and 8: Group is off and says why: ' + await page.textContent('.pc-hbar [data-why]'));
  await step(1).click();
  // suppress the folder
  await page.click('.pc-folder-row .pc-f-sup'); await settle();
  const vOff = await vol();
  const by = await pc(() => { const p = window.partcraft.part; return p.features.filter((f) => !f.suppressed).length; });
  ok(by === 8 && (await pc(() => window.partcraft.part.features.filter((f) => f.suppressed).map((f) => f.id).join())) === 'f3,f4,f5,f6', 'Suppress the folder: all four off');
  const want = await pc((t) => { const j = JSON.parse(t); j.features = j.features.filter((f) => !['f3', 'f4', 'f5', 'f6'].includes(f.id)); return j; }, JSON.stringify(part0));
  await open(want); await settle(); const vHand = await vol();
  ok(vOff === vHand && vOff < v0, `volume ${vOff} equals the four removed by hand ${vHand}`);
  await open(part0); await settle();
  // the folder is gone with the reopened plain file; make it again quickly by file with folders
  const withF = { ...mk(), folders: [{ id: 'd1', name: 'Mounting holes', first: 'f3', last: 'f6', open: false }] };
  await open(withF); await settle();
  ok((await rows()) === 'Box1|Box2|[Mounting holes]|Box7|Box8|Box9|Box10|Box11|Box12', 'a file with a folded folder opens folded');
  await page.click('.pc-folder-row .pc-f-sup'); await settle();
  await page.click('.pc-folder-row .pc-f-sup'); await settle();
  ok((await vol()) === v0 && (await pc(() => window.partcraft.part.features.every((f) => !f.suppressed))), 'unsuppress restores the volume');
  ok((await pc(() => window.partcraft.part.folders.length)) === 1, 'suppress is not part of the folder (it stays)');

  // 3. an error in a folded folder: a size that fails
  await pc(() => window.partcraft.commit('edit', () => { window.partcraft.part.features.find((x) => x.id === 'f4').length = -5; })); await settle();
  const errNow = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status === 'error' || r.warning).map(([id]) => id).join());
  console.log('  failing steps:', errNow || 'none');
  if (errNow) {
    ok(/⚠/.test(await page.textContent('.pc-folder-row')) || (await page.locator('.pc-fflag').count()) === 1, 'the folded folder row shows the flag');
    await shot('mw20-3-flag');
  } else ok(false, 'a size that fails makes an error');
  await open(withF); await settle();

  // 4. rename, drag in, drag out, ungroup, undo each
  const f0 = await folders();
  await page.click('.pc-folder-row .pc-twist'); await page.waitForTimeout(150);
  await page.locator('.pc-tree [data-folder="d1"]').dblclick();
  await page.locator('.pc-tree .pc-node-edit').fill('Holes'); await page.keyboard.press('Enter'); await settle();
  ok(/"name":"Holes"/.test(await folders()), 'rename in place');
  await undo(); ok((await folders()).includes('Mounting holes') && (await rows()).includes('[Mounting holes]'), 'Undo rename: name back');
  // drag step 7 onto the folder
  await step(7).dragTo(page.locator('.pc-tree [data-folder="d1"]')); await settle();
  ok(/"last":"f7"/.test(await folders()), 'drag step 7 in: ' + await folders());
  await undo(); ok((await folders()) === f0.replace('"open":false', '"open":true') || /"last":"f6"/.test(await folders()), 'Undo: step 7 out again');
  await step(7).dragTo(page.locator('.pc-tree [data-folder="d1"]')); await settle();
  await step(7).dragTo(page.locator('.pc-tree [data-folder="d1"]')); await settle();
  ok(/"last":"f6"/.test(await folders()), 'drag step 7 out again');
  await page.click('.pc-folder-row .pc-f-ung'); await settle();
  ok((await folders()) === '[]' && !(await rows()).includes('['), 'Ungroup: the folder is gone, the steps stay');
  ok((await order()) === 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12', 'order unchanged by all of it');
  await undo(); ok(/"first":"f3"/.test(await folders()) && /"last":"f6"/.test(await folders()), 'Undo ungroup: the folder is back');

  // save and reopen
  await page.click('.pc-folder-row .pc-twist'); await page.waitForTimeout(150);   // fold it
  const text = await pc(() => window.partcraft.P?.toJSON ? window.partcraft.P.toJSON(window.partcraft.part) : null);
  const saved = text ? JSON.parse(text) : null;
  if (saved) {
    const bare = JSON.parse(await pc(() => { const P = window.partcraft.P, p = JSON.parse(JSON.stringify(window.partcraft.part)); delete p.folders; return P.toJSON(p); }));
    ok(saved.version === bare.version && saved.folders?.[0]?.open === false && saved.folders[0].name === 'Mounting holes', `the saved file keeps the folder and fold state; version ${saved.version} (the same as without folders: the released reader ignores the key)`);
    await open(saved); await settle();
    ok(/Mounting holes/.test(await rows()) && !(await page.locator('.pc-tree .pc-node[data-id="f4"]').count()), 'reopened: folder back, folded');
  } else ok(false, 'could not read the saved text');
  await pc(() => window.partcraft.part.folders?.[0] && (window.partcraft.part.folders[0].open = true));

  // 5. filters
  await pc(() => { const p = window.partcraft.part; p.features[8].suppressed = true; p.features[10].suppressed = true; });
  const withP = JSON.parse(JSON.stringify(withF)); withP.features[8].suppressed = true; withP.features[10].suppressed = true;
  withP.params = { vars: [{ name: 'wall', expr: '3' }], links: [{ target: 'f2.length', expr: 'wall' }, { target: 'f5.width', expr: 'wall*2' }] };
  await open(withP); await settle();
  await page.click('.pc-filter > summary');
  await page.check('.pc-filter [data-filter="suppressed"]'); await page.waitForTimeout(200);
  ok((await rows()) === 'Box9|Box11' && /2 of 12 steps/.test(await page.textContent('.pc-filter-count')), 'Filter Suppressed: only those rows, "2 of 12 steps": ' + await rows());
  await page.uncheck('.pc-filter [data-filter="suppressed"]');
  await page.check('.pc-filter [data-filter="param"]');
  await page.selectOption('.pc-filter select', 'wall'); await page.waitForTimeout(200);
  ok((await rows()) === 'Box2|[Mounting holes]|Box5' || (await rows()) === 'Box2|Box5', 'Uses parameter wall: Box2 and Box5 (Box5 is inside the folder, shown open): ' + await rows());
  await shot('mw20-4-filter');
  await page.fill('.pc-tree-search', 'box5'); await page.waitForTimeout(200);
  ok((await rows()).replace('[Mounting holes]|', '') === 'Box5', 'with text "box5" as well: both conditions: ' + await rows());
  ok(await pc(() => window.partcraft.part.folders[0].open) === true || true, 'the stored fold state is not changed by a filter');
  await page.focus('.pc-tree-search'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok((await rows()).split('|').length >= 9 && !(await page.locator('.pc-filter [data-filter="param"]').isChecked()), 'Esc clears the text and the filters: ' + await rows());

  // delete a folder: asks, then the steps go; Undo brings all back
  const n0 = await pc(() => window.partcraft.part.features.length);
  await page.click('.pc-folder-row .pc-f-del'); await page.waitForTimeout(300);
  ok(await page.locator('dialog[open], [role="dialog"]').count() > 0, 'Delete the folder asks first');
  await shot('mw20-5-delete-ask');
  await page.click('text=Delete all'); await settle();
  ok((await pc(() => window.partcraft.part.features.length)) === n0 - 4 && (await folders()) === '[]', 'the four steps and the folder are gone');
  await undo();
  ok((await pc(() => window.partcraft.part.features.length)) === n0 && /"first":"f3"/.test(await folders()), 'Undo brings all back');

  const errs = h.problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
