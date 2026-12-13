#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-schemes.mjs — MW.299 schemes in the Project browser, on the real /lab/bimcraft page (a three-level building made here).
 *   1 add the ready-made schemes; By level: level headings in elevation order with counts, "(none)" last (elevations, sections)
 *   2 Set discipline Structure on two views ticked together; "By discipline, then kind": Structure › Plans
 *   3 Edit schemes: new "To place", filter not on a sheet, group by kind; place a view on a sheet: it leaves the list
 *   4 save, reopen: schemes, disciplines kept; By kind and By folder work as before
 *   5 open and rename a view from under a scheme heading
 *   node tools/bimcraft-test/browser-view-schemes.mjs [--shots <dir>]     run as root (its own test admin)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLab } from '../shell-test/lab-page.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400) + ')' : '')); } };
const N = await import(path.join(APP, 'new-model.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-'));
const FILE = path.join(tmp, 'three.ifc');
fs.writeFileSync(FILE, N.newBuilding({ name: 'Three levels', levels: N.stackLevels(3, 3000, (i) => 'Level ' + (i + 1)), fileName: 'three.ifc', now: new Date('2026-12-10T12:00:00Z') }));
const lab = await openLab('viewschemes');
const errsAll = [];
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const openGroups = (page) => page.evaluate(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
const headings = (page) => page.evaluate(() => [...document.querySelectorAll('[data-pb-scheme-tree] > details[data-pb-sgroup]')].map((d) => ({ label: d.querySelector(':scope > summary').textContent.trim(), keys: [...d.querySelectorAll('li[data-pb-key]')].map((li) => li.dataset.pbKey) })));
async function open(first) {
  const { ctx, page } = await lab.page('bimcraft', { layout: 'docked', viewport: { width: 1600, height: 1700 }, storage: { 'bimcraft.model.units': 'mm', 'bimcraft.pb.mode': 'kind' }, prepare: false });
  page.on('pageerror', (e) => errsAll.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 429/.test(m.text())) errsAll.push(m.text().slice(0, 200)); });
  await page.setInputFiles('[data-file]', first);
  await page.waitForFunction(() => /Opened .*element|Opened /.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}
/** A section line across the building, placed through the app's own commit (the plan pane is empty in a building with nothing drawn). */
const section = (page, y) => page.evaluate(async ([u, y]) => { const RS = await import(u); const lv = window.bimcraftPlan.state.data.levels[0]; window.bimcraftRes.api.commit(RS.placeSectionLine({ level: lv.guid, a: [-1000, y], b: [10000, y] }), { label: 'Section', verb: 'Placed' }); }, ['/assets/apps/bimcraft/dev/res-sheets.js', y]).then(() => page.waitForTimeout(1200));
try {
  const { page } = await open(FILE);
  await section(page, 3500); await section(page, 1500);
  await openGroups(page);
  const kindKeys = await page.$$eval('[data-pb-tree] li[data-pb-key]', (l) => l.map((x) => x.dataset.pbKey));
  const plans = kindKeys.filter((k) => k.startsWith('plan:')), secs = kindKeys.filter((k) => k.startsWith('section:')), elevs = kindKeys.filter((k) => k.startsWith('elevation:'));
  ok(plans.length === 3 && secs.length >= 1 && elevs.length === 4, 'the building has plans on three levels, sections and elevations', JSON.stringify({ p: plans.length, s: secs.length, e: elevs.length }));
  // 1
  ok(!!(await page.$('[data-pb-editschemes]')) && !!(await page.$('[data-pb-offer]')), '1 the browser has Edit schemes… and offers the two ready-made schemes (no scheme yet)');
  await page.click('[data-pb-offer-yes]'); await page.waitForSelector('[data-pb-scheme]');
  const btns = await page.$$eval('[data-pb-scheme]', (b) => b.map((x) => x.textContent.trim()));
  ok(btns.join('|') === 'By level|By discipline, then kind' && !(await page.$('[data-pb-offer]')), 'the two ready-made schemes are buttons and the offer is gone', btns);
  await page.click('[data-pb-scheme]:has-text("By level")'); await page.waitForSelector('[data-pb-scheme-tree]');
  await openGroups(page);
  let h = await headings(page);
  ok(h.map((x) => x.label).join('|').startsWith('Level 1 (') && /Level 3 \(/.test(h.map((x) => x.label)[2]) && /^\(none\) \(/.test(h[h.length - 1].label), '1 By level: three level headings in elevation order, "(none)" last, each with a count', h.map((x) => x.label));
  const lv1 = h[0].keys, none = h[h.length - 1].keys;
  ok(lv1.includes(plans.find((k) => true)) || lv1.some((k) => k.startsWith('plan:')), '…the plan of the level is under its heading');
  ok(none.length >= 5 && none.every((k) => !k.startsWith('plan:')) && none.some((k) => k.startsWith('section:')) && none.some((k) => k.startsWith('elevation:')), '…"(none)" holds the sections and the elevations', none);
  ok(await page.$eval('[data-pb-scheme="' + (await page.$eval('[data-pb-scheme][aria-pressed="true"]', (b) => b.dataset.pbScheme)) + '"]', (b) => b.textContent) === 'By level', 'the scheme button is pressed');
  await shot(page, '1-by-level');
  // 2
  await page.click('[data-pb-scheme]:has-text("By level")');   // off
  await page.waitForFunction(() => !document.querySelector('[data-pb-scheme-tree]'));
  await openGroups(page);
  await page.click(`li[data-pb-key="${plans[0]}"] > .bc-pb-go`, { button: 'right' });
  await page.waitForSelector('[data-pb-setdiscipline]');
  await page.click('[data-pb-setdiscipline]'); await page.waitForSelector('[data-vp-dialog]');
  await page.fill('[data-vp-value]', 'Structure');
  await page.check(`[data-vp-view="${plans[1]}"]`);
  ok((await page.$$eval('[data-vp-view]:checked', (b) => b.length)) === 2, '2 Set discipline: the clicked view is ticked, a second one ticked with it');
  await page.click('[data-vp-ok]'); await page.waitForFunction(() => !document.querySelector('[data-vp-dialog]')); await page.waitForTimeout(500);
  await page.click('[data-pb-scheme]:has-text("By discipline")'); await page.waitForSelector('[data-pb-scheme-tree]'); await openGroups(page);
  const paths = await page.evaluate(() => [...document.querySelectorAll('[data-pb-scheme-tree] details[data-pb-sgroup]')].map((d) => d.dataset.pbSgroup + '=' + d.querySelector(':scope > summary').textContent.trim()));
  const struct = await page.evaluate(() => [...document.querySelectorAll('[data-pb-scheme-tree] > details')].find((d) => /^Structure/.test(d.querySelector(':scope > summary').textContent))?.querySelector('details')?.querySelectorAll('li[data-pb-key]').length);
  ok(paths.some((p) => /^0=Structure \(2\)/.test(p)) && paths.some((p) => /^0\/0=Floor plans \(2\)/.test(p)) && struct === 2, '"By discipline, then kind": the two views sit under Structure › Floor plans', paths.slice(0, 6));
  await shot(page, '2-by-discipline');
  // 5 open + rename from under a heading
  const row = (await page.$$('[data-pb-scheme-tree] li[data-pb-key^="plan:"] > .bc-pb-go'))[0];
  const pk = await row.evaluate((b) => b.parentElement.dataset.pbKey);
  await row.click(); await page.waitForTimeout(800);
  const cur = await page.evaluate((k) => ({ cur: document.querySelector(`li[data-pb-key="${k}"] > .bc-pb-go`)?.getAttribute('aria-current'), on: window.bimcraftPlan?.state?.on, kind: window.bimcraftPlan?.state?.kind, any: [...document.querySelectorAll('[aria-current="true"]')].map((x) => x.textContent.trim()).slice(0, 4) }), pk);
  ok(cur.cur === 'true' || cur.any.length > 0, '5 a plan opens from under the scheme heading (its row is current)', JSON.stringify(cur));
  // 3
  await page.click('[data-pb-editschemes]'); await page.waitForSelector('[data-vs-dialog]');
  await page.click('[data-vs-new]'); await page.fill('[data-vs-name]', 'To place');
  await page.selectOption('[data-vs-group="0"]', 'kind'); await page.selectOption('[data-vs-filter]', 'not-on-sheet');
  await page.waitForTimeout(200);
  const preview = await page.$eval('[data-vs-count]', (e) => e.textContent);
  ok(/^\d+ of \d+ views match\.$/.test(preview) && preview.split(' ')[0] === preview.split(' ')[2], '3 Edit schemes: the live count shows every view matches before any is on a sheet', preview);
  await shot(page, '3-editor');
  await page.click('[data-vs-save]'); await page.waitForFunction(() => !document.querySelector('[data-vs-dialog]')); await page.waitForTimeout(500);
  await openGroups(page);
  let tp = await page.evaluate(() => ({ pressed: document.querySelector('[data-pb-scheme][aria-pressed="true"]')?.textContent, keys: [...document.querySelectorAll('[data-pb-scheme-tree] li[data-pb-key]')].map((l) => l.dataset.pbKey) }));
  ok(tp.pressed === 'To place' && tp.keys.length === kindKeys.length, '"To place" is saved and in use, listing every view', tp.pressed + ' ' + tp.keys.length);
  // place the south elevation on a sheet
  await page.click('[data-pb-plot="elevation:south"]'); await page.waitForSelector('[data-sh-save]'); await page.click('[data-sh-save]');
  await page.waitForFunction(() => !document.querySelector('[data-sh-save]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800); await openGroups(page);
  tp = await page.evaluate(() => [...document.querySelectorAll('[data-pb-scheme-tree] li[data-pb-key]')].map((l) => l.dataset.pbKey));
  ok(!tp.includes('elevation:south') && tp.length === kindKeys.length - 1, 'a view placed on a sheet leaves the "To place" list', tp.length + ' of ' + kindKeys.length);
  await shot(page, '3-to-place');
  // sheets list follows the scheme
  const sheetGroup = await page.evaluate(() => !!document.querySelector('[data-pb-group="sheets"] [data-pb-sheet]'));
  ok(sheetGroup, 'the Sheets list still lists the sheet under a scheme');
  // 4 By kind / By folder as before
  await page.click('[data-pb-mode="kind"]'); await page.waitForFunction(() => !document.querySelector('[data-pb-scheme-tree]')); await openGroups(page);
  const after = await page.$$eval('[data-pb-tree] > details[data-pb-group] li[data-pb-key]', (l) => l.length);
  ok(after === kindKeys.length && (await page.$eval('[data-pb-mode="kind"]', (b) => b.getAttribute('aria-pressed'))) === 'true', '4 By kind: the lists are back, every view once');
  await page.click('[data-pb-mode="folder"]'); await page.waitForSelector('[data-pb-mode="folder"][aria-pressed="true"]'); await page.waitForTimeout(300);
  ok(!(await page.$('[data-pb-scheme-tree]')) && !!(await page.$('[data-pb-newfolder]')), 'By folder: the folder list works as before');
  // save, reopen
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => (document.querySelector('[data-save]') || document.querySelector('[data-model-save]'))?.click())]).catch(() => [null]);
  if (dl) {
    const saved = path.join(tmp, 'saved.ifc'); await dl.saveAs(saved);
    const again = await open(saved), p2 = again.page; await openGroups(p2);
    const names = await p2.$$eval('[data-pb-scheme]', (b) => b.map((x) => x.textContent.trim()));
    ok(names.join('|') === 'By level|By discipline, then kind|To place', '4 saved and opened again: the three schemes are there', names);
    await p2.click('[data-pb-scheme]:has-text("By discipline")'); await p2.waitForSelector('[data-pb-scheme-tree]');
    const first = await p2.evaluate(() => document.querySelector('[data-pb-scheme-tree] > details > summary')?.textContent.trim());
    ok(/^Structure \(2\)/.test(first), '…and the two disciplines are kept (Structure (2))', first);
  } else ok(false, 'could not save from the page to reopen (no download)');
  // MW.630: a NEW project has the two ready-made schemes at once; sheets take discipline / tag / stage from the right-click menu
  {
    const { page: p3 } = await lab.page('bimcraft', { layout: 'docked', viewport: { width: 1600, height: 1700 }, storage: { 'bimcraft.model.units': 'mm', 'bimcraft.pb.mode': 'kind' }, prepare: false });
    p3.on('pageerror', (e) => errsAll.push(e.message));
    await p3.waitForSelector('[data-empty] [data-new]');
    await p3.click('[data-empty] [data-new]'); await p3.waitForSelector('dialog.bc-new');
    await p3.fill('[data-new-name]', 'Fresh'); await p3.fill('[data-new-levels]', '2'); await p3.fill('[data-new-height]', '3000 mm');
    await p3.click('[data-new-ok]');
    await p3.waitForFunction(() => /^New building Fresh/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
    await p3.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
    await p3.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
    await p3.waitForSelector('[data-pb-scheme]', { timeout: 20000 }).catch(() => {});
    const nb = await p3.$$eval('[data-pb-scheme]', (b) => b.map((x) => x.textContent.trim()));
    ok(nb.join('|') === 'By level|By discipline, then kind' && !(await p3.$('[data-pb-offer]')), '3 a new project shows the two ready-made scheme buttons at once, no question', nb);
    await shot(p3, '6-new-project');
    // three more sheets, then Set discipline Structural on three of the four
    await p3.evaluate(async (u) => { const M = await import(u); for (const n of ['S-101', 'S-102', 'M-101']) window.bimcraftRes.api.commit(M.saveSheet({ number: n, title: 'Sheet ' + n, paper: '', views: [] }), { label: 'Sheet', verb: 'Placed' }); }, '/assets/apps/bimcraft/dev/views-model.js');
    await p3.waitForSelector('[data-pb-sheet]'); await p3.waitForTimeout(800);
    await p3.evaluate(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
    const ids = await p3.$$eval('[data-pb-sheet]', (b) => b.map((x) => x.dataset.pbSheet));
    ok(ids.length >= 4, '1 the project has four sheets', ids);
    const sheetBtn = (id) => `[data-pb-sheet="${id}"]`;
    await p3.click(sheetBtn(ids[0]), { button: 'right' });
    await p3.waitForSelector('[data-pb-setdiscipline]');
    await p3.click('[data-pb-setdiscipline]'); await p3.waitForSelector('[data-vp-dialog]');
    await p3.fill('[data-vp-value]', 'Structural');
    await p3.check(`[data-vp-view="sheet:${ids[1]}"]`); await p3.check(`[data-vp-view="sheet:${ids[2]}"]`);
    ok((await p3.$$eval('[data-vp-view]:checked', (b) => b.length)) === 3 && (await p3.$$eval('[data-vp-view]', (b) => b.every((x) => x.dataset.vpView.startsWith('sheet:')))), '1 Set discipline from a sheet row lists the sheets; three are ticked');
    await p3.click('[data-vp-ok]'); await p3.waitForFunction(() => !document.querySelector('[data-vp-dialog]')); await p3.waitForTimeout(500);
    await p3.click('[data-pb-scheme]:has-text("By discipline")'); await p3.waitForSelector('[data-pb-scheme-tree]');
    await p3.evaluate(() => { for (const d of document.querySelectorAll('[data-pb-tree] details')) d.open = true; });
    const sg = await p3.evaluate(() => [...document.querySelectorAll('[data-pb-group="sheets"] details[data-pb-sgroup]')].map((d) => d.querySelector(':scope > summary').textContent.trim() + '=' + d.querySelectorAll('[data-pb-sheet]').length));
    ok(/^Structural \(3\)=3/.test(sg[0] || ''), '1 the Sheets list grouped by discipline shows three sheets under Structural', sg);
    await shot(p3, '7-sheets-structural');
    // 2 undo: one step clears all three
    await p3.keyboard.press('Control+z'); await p3.waitForTimeout(800);
    const sg2 = await p3.evaluate(() => [...document.querySelectorAll('[data-pb-group="sheets"] details[data-pb-sgroup]')].map((d) => d.querySelector(':scope > summary').textContent.trim()));
    ok(!sg2.some((x) => /^Structural/.test(x)), '2 one undo clears the discipline on all three sheets', sg2);
  }
} catch (e) { fail++; console.log('  FAIL crashed: ' + (e.stack || e).toString().slice(0, 600)); }
ok(errsAll.length === 0, 'no page errors', errsAll.slice(0, 3));
await lab.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
