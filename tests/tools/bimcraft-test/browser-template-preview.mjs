#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-template-preview.mjs: MW.303 the preview of a template in New building, on the REAL /lab/bimcraft page, headless.
 *   1  a building with two levels, a sheet and a wall type of its own → Save as template → New building › Start from › it: the pane shows
 *      the picture, two levels with heights, the sheet, the views and the wall type
 *   2  a template file from disk: the pane shows the level diagram and the lists
 *   3  "A blank building": no pane; a file that is not a building: its words in the pane and Create is off
 *   4  Create from the template: the levels match what the pane said
 *   node tools/bimcraft-test/browser-template-preview.mjs      run as root (a staff session, one browser)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab } from '../shell-test/lab-page.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const lab = await openLab('tplpreview');
const settled = (page) => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(200));
const paneText = (page) => page.evaluate(() => { const p = document.querySelector('[data-new-preview]'); return p && !p.hidden ? { text: p.textContent.replace(/\s+/g, ' '), pic: p.querySelector('[data-new-pv-pic]')?.getAttribute('data-new-pv-pic') || '', err: !!p.querySelector('[data-new-preview-err]') } : null; });
const openNew = async (page) => { await page.click((await page.isVisible('[data-empty] [data-new]')) ? '[data-empty] [data-new]' : '[data-new]'); await page.waitForSelector('dialog.bc-new'); if (await page.$('[data-new-where-opt="file"]')) await page.click('[data-new-where-opt="file"] input'); };   // with a model open the dialog starts on "Add to this model"; a template is for a new file
try {
  const { ctx, page, errors } = await lab.page('bimcraft', { layout: 'standard', viewport: { width: 1600, height: 1000 }, storage: { 'cc-autofocus': 'off' }, prepare: false });
  await openNew(page);
  await page.fill('[data-new-levels]', '2');
  ok(await paneText(page) === null, 'blank building: no pane (the dialog as before)');
  await page.click('[data-new-ok]');
  await page.waitForSelector('dialog.bc-new', { state: 'detached', timeout: 60000 });
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 });
  await settled(page);
  await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), O = await import('/assets/apps/bimcraft/dev/model-ops.js'), A = window.bimcraftRes.api;
    A.commit(V.saveSheet({ number: 'A-201', title: 'Second sheet', paper: 'a1', views: [] }));
    const G = O.snapshotModel(A.ed()).levels[0];
    A.commit(O.drawWalls({ storey: G.guid, segs: [{ a: [0, 0], b: [8000, 0] }, { a: [8000, 0], b: [8000, 6000] }, { a: [8000, 6000], b: [0, 6000] }, { a: [0, 6000], b: [0, 0] }] }));
    A.commit(O.saveWallAssembly({ version: 1, key: 'wall-brick300', name: 'Brick 300', layers: [{ mat: 'Brick', t: 300, function: 'structure', core: true }] }));
  });
  await settled(page);
  const lv = await page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => [l.name, Math.round(l.height || 0)]));
  ok(lv.length === 2, 'a building with two levels, a second sheet and a wall type of its own', lv);
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-tpl-save]')?.closest('details')?.setAttribute('open', ''));
  await page.click('[data-tpl-save]');
  await page.waitForSelector('[data-tpl-dialog]');
  await page.fill('[data-tpl-name]', 'Preview tpl');
  await page.check('[data-tpl-download]');
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-tpl-ok]');
  const file = path.join(os.tmpdir(), 'mw303-preview-tpl.ifc');
  fs.writeFileSync(file, fs.readFileSync(await (await dl).path()));
  await page.waitForTimeout(800);
  // 1 the saved template
  await openNew(page);
  await page.selectOption('[data-new-from]', { label: 'Preview tpl' });
  await page.waitForSelector('[data-new-preview]:not([hidden]) [data-new-pv="levels"]', { timeout: 60000 });
  const p1 = await paneText(page);
  ok(p1 && (p1.pic === 'picture' || p1.pic === 'diagram'), 'saved template: the pane shows its picture, or the level diagram when the 3D view had nothing drawn (never an empty box)', p1 && p1.pic);
  ok(p1 && lv.every(([n, h]) => p1.text.includes(n + ' (' + h + ' mm)')), 'two levels with heights', p1 && p1.text);
  ok(p1 && p1.text.includes('A-201') && p1.text.includes('Second sheet'), 'the sheet');
  ok(p1 && /Views:/.test(p1.text) && /floor plan/.test(p1.text), 'the views');
  ok(p1 && p1.text.includes('Brick 300'), 'the wall type of its own');
  const levelsBox = await page.evaluate(() => getComputedStyle(document.querySelector('[data-new-levels]').closest('label')).display);
  ok(levelsBox === 'none', 'the level boxes are hidden while a template is chosen (as before)');
  // 3 blank
  await page.selectOption('[data-new-from]', '');
  ok(await paneText(page) === null, 'blank building: the pane is gone');
  // 2 a template file from disk
  await page.selectOption('[data-new-from]', '@file').catch(() => {});
  await page.setInputFiles('[data-new-tplfile]', file);
  await page.waitForSelector('[data-new-preview]:not([hidden]) [data-new-pv="levels"]', { timeout: 60000 });
  const p2 = await paneText(page);
  ok(p2 && p2.pic === 'diagram' && p2.text.includes('Brick 300') && p2.text.includes('A-201'), 'a template file: the level diagram and the lists', p2 && p2.pic);
  // a file that is not a building
  const bad = path.join(os.tmpdir(), 'mw303-bad.ifc'); fs.writeFileSync(bad, 'this is not an ifc file');
  await page.setInputFiles('[data-new-tplfile]', bad);
  await page.waitForSelector('[data-new-preview-err]', { timeout: 60000 });
  ok(await page.evaluate(() => document.querySelector('[data-new-ok]').disabled), 'an unreadable file: its words in the pane and Create is off', (await paneText(page))?.text);
  await page.setInputFiles('[data-new-tplfile]', file);
  await page.waitForSelector('[data-new-preview]:not([hidden]) [data-new-pv="levels"]', { timeout: 60000 });
  ok(await page.evaluate(() => !document.querySelector('[data-new-ok]').disabled), 'a good file again: Create is on');
  // 4 create from the saved template
  await page.selectOption('[data-new-from]', { label: 'Preview tpl' });
  await page.waitForSelector('[data-new-preview]:not([hidden]) [data-new-pv="levels"]', { timeout: 60000 });
  console.log('  pic:', await page.evaluate(() => { const i = document.querySelector('[data-new-pv-pic]'); return i && [i.getAttribute('data-new-pv-pic'), i.src.slice(0, 40), i.naturalWidth, i.naturalHeight, i.src.length].join(' '); }));
  await page.screenshot({ path: path.join(os.tmpdir(), 'mw303-pane.png') });
  await page.click('[data-new-ok]');
  await page.waitForSelector('dialog.bc-new', { state: 'detached', timeout: 60000 });
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 });
  await settled(page);
  const lv2 = await page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => [l.name, Math.round(l.height || 0)]));
  ok(JSON.stringify(lv2) === JSON.stringify(lv), 'Create: the building has the levels the pane said', lv2);
  ok(errors.length === 0, 'no page errors', errors);
  await ctx.close();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
await lab.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
