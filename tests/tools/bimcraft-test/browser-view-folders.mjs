#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-folders.mjs — MW.75 folders of your own for views, on the real /lab/bimcraft page (the small house).
 *   1 By folder › New folder "Permit set": appears empty; "Not in a folder" lists every view
 *   2 drag the ground floor plan and the section onto it: both under it, no longer under Not in a folder
 *   3 By kind: the lists are as before; the plan row's menu › Move to folder shows Permit set ticked
 *   4 a folder inside Permit set, and one inside that; a fourth level is refused with a plain sentence
 *   5 folder menu › Open all views (view tabs on: a tab each; classic layout: the first, the others named)
 *   6 Delete Permit set: the confirmation says the views stay; both back under Not in a folder; Undo restores it
 *   7 Save, reload, open: folders, order and contents are back; By kind unchanged     8 Duplicate a view that is in a folder: the copy is in the same folder
 *   node tools/bimcraft-test/browser-view-folders.mjs [--shots <dir>]     run as root (its own test admin)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLab } from '../shell-test/lab-page.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOUSE = path.join(REPO, 'fixtures/bimcraft/small-house.ifc');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 300) + ')' : '')); } };
const lab = await openLab('viewfolders');
const errsAll = [];

async function house(layout, file = HOUSE) {
  const { ctx, page } = await lab.page('bimcraft', { layout, viewport: { width: 1600, height: 1700 }, storage: { 'bimcraft.model.units': 'mm', 'bimcraft.pb.mode': 'kind' }, prepare: false });
  page.on('pageerror', (e) => errsAll.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 429/.test(m.text())) errsAll.push(m.text().slice(0, 200)); });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}
const status = (page) => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const download = async (page, sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate((s) => document.querySelector(s).click(), sel)]); return { name: dl.suggestedFilename(), file: await dl.path() }; };
/** What the browser lists right now: { folders: { name: [view labels] }, unfiled: [labels], kind: { group: [labels] } } */
const snap = (page) => page.evaluate(() => {
  const lab = (li) => li.querySelector(':scope > .bc-pb-go')?.textContent.trim();
  const out = { folders: {}, order: [], unfiled: [], kind: {} };
  for (const f of document.querySelectorAll('[data-pb-folder]')) { const n = f.querySelector(':scope > .bc-pb-frow > [data-pb-foldergo], :scope > .bc-pb-frow > .bc-pb-rename')?.textContent.trim(); out.order.push(f.dataset.pbFolder + ':' + n); out.folders[f.dataset.pbFolder + ':' + n] = [...f.querySelectorAll(':scope > ul > li[data-pb-key]')].map((li) => li.dataset.pbKey); }
  const un = document.querySelector('[data-pb-unfiled]');
  if (un) out.unfiled = [...un.querySelectorAll('li[data-pb-key]')].map((li) => li.dataset.pbKey);
  for (const g of document.querySelectorAll('[data-pb-tree] > details[data-pb-group]')) out.kind[g.dataset.pbGroup] = [...g.querySelectorAll(':scope > ul > li[data-pb-key]')].map((li) => li.dataset.pbKey);
  return out;
});
const mode = async (page, m) => { await page.click(`[data-pb-mode="${m}"]`); await page.waitForSelector(`[data-pb-mode="${m}"][aria-pressed="true"]`); await page.waitForTimeout(300); };
async function newFolder(page, name) { await page.click('[data-pb-newfolder]'); await page.waitForSelector('[data-vf-dialog]'); await page.fill('[data-vf-name]', name); await page.click('[data-vf-make]'); await page.waitForFunction(() => !document.querySelector('[data-vf-dialog]'), null, { timeout: 8000 }); await page.waitForTimeout(400); }
const openGroups = (page) => page.evaluate(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
async function section(page) {
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  await page.evaluate(() => { const b = document.querySelector('[data-mtool="section"]'); b?.closest('details')?.setAttribute('open', ''); b?.click(); });
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  for (const p of [[-1000, 3500], [11000, 3500]]) { const [px, py] = await at(p[0], p[1]); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(300); }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
}

try {
  console.log('== view tabs on (docked layout)');
  const H = await house('docked'), page = H.page;
  await section(page);
  await openGroups(page);
  const before = await snap(page);
  const allKeys = Object.values(before.kind).flat();
  const plans = before.kind.plans, sec = before.kind.sections[0];
  ok(plans.length >= 1 && before.kind.rcp.length >= 1 && !!sec && allKeys.some((k) => k.startsWith('elevation:')), 'the house (one level: no second floor plan in the fixture) has a plan, a ceiling plan, a section and elevations', JSON.stringify(before.kind));
  const ground = plans[plans.length - 1];   // the browser lists the top level first
  const groundLabel = await page.$eval(`li[data-pb-key="${ground}"] > .bc-pb-go`, (b) => b.textContent.trim());
  ok(await page.$eval('[data-pb-mode="kind"]', (b) => b.getAttribute('aria-pressed')) === 'true' && !(await page.$('[data-pb-folder]')), 'the switch is on By kind at first, no folders');

  // 1
  await mode(page, 'folder');
  await newFolder(page, 'Permit set');
  let s = await snap(page);
  ok(s.order.length === 1 && /Permit set$/.test(s.order[0]) && s.folders[s.order[0]].length === 0, '1 By folder › New folder "Permit set": it appears, empty', JSON.stringify(s.order));
  ok(await page.$('[data-pb-folder] [data-pb-fempty]') !== null, '…and says it is empty');
  await openGroups(page); s = await snap(page);
  ok(s.unfiled.slice().sort().join() === allKeys.slice().sort().join(), '"Not in a folder" lists every view', s.unfiled.length + ' of ' + allKeys.length);
  await shot(page, '1-new-folder');
  const F1 = s.order[0].split(':')[0];
  // 2 drag
  await page.dragAndDrop(`li[data-pb-key="${ground}"] > .bc-pb-go`, `[data-pb-folder="${F1}"] > .bc-pb-frow`);
  await page.waitForTimeout(500); await openGroups(page);
  await page.dragAndDrop(`li[data-pb-key="${sec}"] > .bc-pb-go`, `[data-pb-folder="${F1}"] > .bc-pb-frow`);
  await page.waitForTimeout(500); await openGroups(page);
  s = await snap(page);
  ok(s.folders[s.order[0]].join() === ground + ',' + sec, '2 drag the ground floor plan and the section onto it: both show under it', JSON.stringify(s.folders));
  ok(!s.unfiled.includes(ground) && !s.unfiled.includes(sec) && s.unfiled.length === allKeys.length - 2, '…and no longer under Not in a folder');
  await shot(page, '2-dragged');
  // keyboard reorder: Alt+ArrowUp on the section row puts it first
  await page.focus(`li[data-pb-key="${sec}"] > .bc-pb-go`); await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(500);
  s = await snap(page);
  ok(s.folders[s.order[0]].join() === sec + ',' + ground, 'Alt+Up reorders the view inside its folder (the menu has Move up / Move down too)', JSON.stringify(s.folders));
  await page.focus(`li[data-pb-key="${sec}"] > .bc-pb-go`); await page.keyboard.press('Alt+ArrowDown'); await page.waitForTimeout(500);
  // 3 by kind
  await mode(page, 'kind'); await openGroups(page);
  const after = await snap(page);
  ok(JSON.stringify(after.kind) === JSON.stringify(before.kind), '3 By kind: all lists are as before', JSON.stringify(after.kind));
  await page.click(`li[data-pb-key="${ground}"] > .bc-pb-go`, { button: 'right' });
  await page.waitForSelector('[data-pb-menu]');
  const ticks = await page.$$eval('[data-pb-menu] [role="menuitemradio"]', (b) => b.map((x) => x.textContent.trim() + '=' + x.getAttribute('aria-checked')));
  ok(ticks.some((x) => /Permit set=true$/.test(x)) && ticks.some((x) => /Not in a folder=false$/.test(x)), 'the plan row\'s menu › Move to folder shows Permit set ticked', ticks);
  await shot(page, '3-menu');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(!(await page.$('[data-pb-menu]')), 'Escape closes the menu');
  await mode(page, 'folder'); await openGroups(page);
  // 4 nesting
  await page.click(`[data-pb-folder="${F1}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  await page.click(`[data-pb-newin="${F1}"]`); await page.waitForSelector('[data-vf-dialog]');
  await page.fill('[data-vf-name]', 'Level 1'); await page.click('[data-vf-make]'); await page.waitForFunction(() => !document.querySelector('[data-vf-dialog]')); await page.waitForTimeout(400);
  let ids = await page.$$eval('[data-pb-folder]', (f) => f.map((x) => x.dataset.pbFolder + ':' + x.dataset.pbFdepth));
  const F2 = ids.find((x) => x.endsWith(':2')).split(':')[0];
  await page.click(`[data-pb-folder="${F2}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  await page.click(`[data-pb-newin="${F2}"]`); await page.waitForSelector('[data-vf-dialog]');
  await page.fill('[data-vf-name]', 'Doors'); await page.click('[data-vf-make]'); await page.waitForFunction(() => !document.querySelector('[data-vf-dialog]')); await page.waitForTimeout(400);
  ids = await page.$$eval('[data-pb-folder]', (f) => f.map((x) => x.dataset.pbFolder + ':' + x.dataset.pbFdepth));
  const F3 = ids.find((x) => x.endsWith(':3')).split(':')[0];
  await page.click(`[data-pb-folder="${F3}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  await page.click(`[data-pb-newin="${F3}"]`); await page.waitForSelector('[data-vf-dialog]');
  await page.fill('[data-vf-name]', 'Too deep'); await page.click('[data-vf-make]'); await page.waitForTimeout(500);
  const err = await page.$eval('[data-vf-dialog] .bc-input-err', (e) => e.textContent);
  ok(ids.length === 3 && /three levels deep at most/.test(err), '4 a folder inside Permit set and one inside that: three deep; a fourth is refused with a plain sentence', err);
  await shot(page, '4-refused');
  await page.click('[data-vf-dialog] button[value="cancel"]'); await page.waitForTimeout(300);
  ok(!(await page.$('[data-pb-folder] [data-pb-folder] [data-pb-folder] [data-pb-folder]')), '…no fourth level was made');
  // 5 open all
  await page.click(`[data-pb-folder="${F1}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  await page.click(`[data-pb-openall="${F1}"]`); await page.waitForTimeout(1500);
  const st5 = await status(page);
  const tabs = await page.$$eval('[role="tab"]', (t) => t.map((x) => x.textContent.trim())).catch(() => []);
  ok(/^Opened .+,.+\.$/.test(st5) && tabs.length >= 2, '5 Folder menu › Open all views: both open in tabs (view tabs on)', st5 + ' | ' + tabs.join(' / '));
  await shot(page, '5-open-all');
  // 8 duplicate a filed view
  await page.click(`li[data-pb-key="${ground}"] [data-pb-dup]`); await page.waitForSelector('[data-dup-dialog], dialog[open]');
  const nm = await page.$('[data-dup-dialog] input[type="text"], dialog[open] input[type="text"]');
  await page.evaluate(() => { const d = document.querySelector('dialog[open]'); const sub = d.querySelector('button[type="submit"][value]:not([value="cancel"])') || d.querySelector('button[type="submit"]'); sub.click(); });
  await page.waitForTimeout(1200); await openGroups(page);
  s = await snap(page);
  const fk = s.order.find((x) => x.startsWith(F1 + ':')), copyKey = s.folders[fk].find((k) => k.startsWith('callout:'));
  ok(!!copyKey && s.folders[fk].join() === `${ground},${copyKey},${sec}`, '8 Duplicate a view that is in a folder: the copy is in the same folder (after its source)', JSON.stringify(s.folders));
  await shot(page, '8-duplicate');
  // 7 save, reload, open
  const saved0 = await download(page, '[data-save]'); const saved = { ...saved0, file: '/tmp/mw75/saved.ifc' }; fs.copyFileSync(saved0.file, saved.file);
  const before7 = await snap(page);
  await H.ctx.close();
  const R = await house('docked', saved.file);
  await openGroups(R.page);
  await mode(R.page, 'folder'); await openGroups(R.page);
  const back = await snap(R.page);
  ok(JSON.stringify(back.folders) === JSON.stringify(before7.folders) && JSON.stringify(back.order) === JSON.stringify(before7.order), '7 Save, reload, open: folders, order and contents are back', JSON.stringify(back.folders));
  await mode(R.page, 'kind'); await openGroups(R.page);
  const kind7 = await snap(R.page);
  ok(JSON.stringify(kind7.kind.plans) === JSON.stringify(before.kind.plans) && JSON.stringify(kind7.kind.elev) === JSON.stringify(before.kind.elev) && kind7.kind.copies.length === 1, '…and the saved file\'s views in By kind are unchanged (plus the one copy)', JSON.stringify(kind7.kind));
  await mode(R.page, 'folder'); await openGroups(R.page);
  // 6 delete + undo
  const Fp = back.order[0].split(':')[0];
  await R.page.click(`[data-pb-folder="${Fp}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  await R.page.click(`[data-pb-folderdel="${Fp}"]`); await R.page.waitForSelector('[data-vf-confirm]');
  const body = await R.page.$eval('[data-vf-confirm]', (d) => d.textContent);
  ok(/views stay/i.test(body) && /Delete folder Permit set\?/.test(body), '6 Delete Permit set: the confirmation says the views stay', body.slice(0, 200));
  await shot(R.page, '6-confirm');
  await R.page.click('[data-vf-yes]'); await R.page.waitForTimeout(700); await openGroups(R.page);
  s = await snap(R.page);
  ok(s.order.length === 0 && s.unfiled.includes(ground) && s.unfiled.includes(sec) && s.unfiled.length === allKeys.length + 1, '…both views are back under Not in a folder', s.unfiled.length + '');
  await R.page.evaluate(() => document.querySelector('[data-undo]').click()); await R.page.waitForTimeout(900); await openGroups(R.page);
  s = await snap(R.page);
  ok(s.order.length === 3 && s.folders[s.order[0]].includes(ground), '…Undo restores the folder, its sub-folders and the views in it', JSON.stringify(s.order));
  // rename in place with F2
  await R.page.focus(`[data-pb-folder="${Fp}"] > .bc-pb-frow > [data-pb-foldergo]`); await R.page.keyboard.press('F2');
  await R.page.fill('[data-pb-rename]', 'Permit set A'); await R.page.keyboard.press('Enter'); await R.page.waitForTimeout(600);
  s = await snap(R.page);
  ok(s.order[0].endsWith(':Permit set A'), 'F2 renames in place (Enter keeps it)', JSON.stringify(s.order));
  // a11y
  const a11y = await R.page.evaluate(() => ({ tree: document.querySelector('[data-pb-ftree]')?.getAttribute('role'), item: document.querySelector('[data-pb-folder]')?.getAttribute('role'), exp: document.querySelector('[data-pb-folder]')?.getAttribute('aria-expanded'), lvl: document.querySelector('[data-pb-folder]')?.getAttribute('aria-level') }));
  ok(a11y.tree === 'tree' && a11y.item === 'treeitem' && a11y.exp === 'true' && a11y.lvl === '1', 'folders are tree items with expanded state', a11y);
  await R.page.click(`[data-pb-folder="${Fp}"] > .bc-pb-frow > [data-pb-foldergo]`); await R.page.waitForTimeout(400);
  ok(await R.page.$eval(`[data-pb-folder="${Fp}"]`, (f) => f.getAttribute('aria-expanded')) === 'false', 'a click on the folder collapses it (aria-expanded false)');
  await R.page.click(`[data-pb-folder="${Fp}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  ok(await R.page.$(`[data-pb-placeall="${Fp}"]`) !== null, 'Folder menu has Place all on a new sheet');
  await R.page.click(`[data-pb-placeall="${Fp}"]`); await R.page.waitForSelector('[data-sh-dialog]');
  const placed = await R.page.$$eval('[data-sh-dialog] [data-sh-view]', (v) => v.length);
  ok(placed >= 2, 'Place all on a new sheet opens the new sheet with the folder\'s views on it', placed);
  await shot(R.page, '9-place-all');
  await R.page.keyboard.press('Escape'); await R.page.waitForTimeout(400);
  await R.ctx.close();

  console.log('== 5 view tabs off (classic layout)');
  const C = await house('standard');
  await C.page.evaluate(() => { for (const c of document.querySelectorAll('[data-pb-sec] .af-collapsed')) c.classList.remove('af-collapsed'); });   // classic layout folds the browser's body until its heading is opened
  await openGroups(C.page);
  await mode(C.page, 'folder'); await newFolder(C.page, 'Kitchen'); await openGroups(C.page);
  const sc = await snap(C.page), Fk = sc.order[0].split(':')[0];
  const pa = sc.unfiled.find((k) => k.startsWith('plan:')), pb = sc.unfiled.find((k) => k.startsWith('rcp:'));
  await C.page.dragAndDrop(`li[data-pb-key="${pa}"] > .bc-pb-go`, `[data-pb-folder="${Fk}"] > .bc-pb-frow`); await C.page.waitForTimeout(500); await openGroups(C.page);
  await C.page.dragAndDrop(`li[data-pb-key="${pb}"] > .bc-pb-go`, `[data-pb-folder="${Fk}"] > .bc-pb-frow`); await C.page.waitForTimeout(500); await openGroups(C.page);
  await C.page.click(`[data-pb-folder="${Fk}"] > .bc-pb-frow > [data-pb-foldermenu]`);
  await C.page.click(`[data-pb-openall="${Fk}"]`); await C.page.waitForTimeout(1200);
  const stc = await status(C.page);
  ok(/Without view tabs only one view shows/.test(stc), 'view tabs off: the first view opens and the status line names the others', stc);
  await shot(C.page, '5b-classic');
  await C.ctx.close();
  ok(errsAll.length === 0, 'no page errors', errsAll);
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e).toString().slice(0, 900));
}
await lab.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
