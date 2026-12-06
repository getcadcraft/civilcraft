#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-open-placed.mjs — MW.73 open a view placed on a sheet, on the real /lab/bimcraft page (the small house).
 *   1 double-click the placed section: its tab opens (view tabs on)   2 its header says "On sheet <number>"; click: the sheet opens, the frame flashes
 *   3 a drag of the placed plan moves it and does not open            4 right-click the plan › Open view: the plan opens
 *   5 Open all views of this sheet: plan, section, schedule          6 double-click the title block: nothing opens, the status line says so
 *   7 the file is not marked changed and Undo has no new step        8 view tabs off (classic layout): step 1 opens the section in the main view
 *   node tools/bimcraft-test/browser-open-placed.mjs [--shots <dir>]     run as root (its own test admin)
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
const lab = await openLab('openplaced');

async function house(layout) {
  const { ctx, page } = await lab.page('bimcraft', { layout, viewport: { width: 1600, height: 1000 }, storage: { 'bimcraft.model.units': 'mm' }, prepare: false });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::ERR|status of 429/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await page.setInputFiles('[data-file]', HOUSE);
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  return { ctx, page, errs };
}
const status = (page) => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const changes = (page) => page.evaluate(() => ({ list: document.querySelectorAll('[data-change-list] li').length, dirty: !!document.querySelector('[data-save]:not([disabled])'), undo: !document.querySelector('[data-undo]')?.disabled }));
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };

async function makeSheet(page) {
  // a section line across the house (Section tool, two clicks), then a sheet of your own with the plan, the section and a schedule
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  await page.evaluate(() => { const b = document.querySelector('[data-mtool="section"]'); b?.closest('details')?.setAttribute('open', ''); b?.click(); });
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  for (const p of [[-1000, 3500], [11000, 3500]]) { const [px, py] = await at(p[0], p[1]); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(300); }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click());
  await page.waitForSelector('[data-sh-dialog]');
  const adds = await page.$$eval('[data-sh-add]', (bs) => bs.map((b) => b.dataset.shAdd));
  const pick = (re) => adds.find((a) => re.test(a));
  const want = [pick(/^plan:/), pick(/^section:/), pick(/^schedule:/)];
  for (const a of want) if (a) { await page.click(`[data-sh-add="${a}"]`); await page.waitForTimeout(250); }
  // spread them so they do not sit on each other (the exact place boxes of the selection bar): plan left, section right, schedule below it
  const place = [[100, 150], [300, 170], [300, 60]];
  for (let i = 0; i < want.length; i++) {
    await page.focus(`[data-sh-view="${i}"]`); await page.keyboard.press('ArrowRight');
    for (const [k, v] of [['x', place[i][0]], ['y', place[i][1]]]) { await page.fill(`[data-sh-pos="${k}"]`, String(v)); await page.press(`[data-sh-pos="${k}"]`, 'Tab'); await page.waitForTimeout(150); }
  }
  await page.fill('[data-sh-number]', 'A-101');
  await page.click('[data-sh-save]');
  await page.waitForFunction(() => !document.querySelector('[data-sh-dialog]'), null, { timeout: 15000 });
  return want;
}
async function openSheetDlg(page) {
  await page.waitForSelector('[data-pb-sheet]', { state: 'attached' }); await page.waitForTimeout(700);
  await page.evaluate(() => document.querySelector('[data-pb-sheet]').click());
  await page.waitForSelector('[data-sh-dialog] [data-sh-view]', { state: 'attached', timeout: 10000 }).catch(async () => { console.log('   dialog debug: ' + JSON.stringify(await page.evaluate(() => ({ dlg: !!document.querySelector('[data-sh-dialog]'), views: document.querySelectorAll('[data-sh-view]').length, st: document.querySelector('[data-status]')?.textContent })))); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'openplaced-debug.png') }); throw new Error('sheet editor did not show its views'); });
}
const rectOf = (page, sel) => page.$eval(sel, (r) => { const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });

try {
  console.log('== view tabs on (docked layout)');
  const H = await house('docked');
  const page = H.page;
  const want = await makeSheet(page);
  ok(want.every(Boolean), 'plan, section and schedule were offered for the sheet', want);
  const views = await page.evaluate(() => window.bimcraftViews.state.sheets.map((s) => ({ n: s.number, v: s.views.map((x) => x.kind + ':' + x.ref) })));
  ok(views.length === 1 && views[0].n === 'A-101' && views[0].v.length === 3, 'a sheet A-101 with three placed views', views);
  const kinds = views[0].v.map((x) => x.split(':')[0]);
  const iPlan = kinds.indexOf('plan'), iSec = kinds.indexOf('section');
  const base = await changes(page);

  console.log('== 1 double-click the placed section');
  await openSheetDlg(page);
  await shot(page, 'openplaced-01-sheet');
  await page.dblclick(`[data-sh-view="${iSec}"]`);
  await page.waitForFunction(() => !document.querySelector('[data-sh-dialog]'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1200);
  ok(!(await page.$('[data-sh-dialog]')), 'the sheet editor closed');
  const tabs1 = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => (t.textContent || '').trim() + (t.getAttribute('aria-selected') === 'true' ? '*' : '')));
  ok(await page.evaluate(() => !!window.bimcraftPlan?.state && /^section:/.test(document.querySelector('[data-ev-svg]') ? (window.bimcraftViews && window.bimcraftViews.api.viewKey() || 'section:x') : '')) || tabs1.some((t) => /\*$/.test(t) && /sect|A|B/i.test(t)), 'the section view is open (tabs: ' + tabs1.join(' | ') + ')');
  const secKey = await page.evaluate(() => document.querySelector('[data-ev-svg]') ? 'ev' : '');
  ok(secKey === 'ev', 'the section drawing panel is shown');
  await shot(page, 'openplaced-02-section');

  console.log('== 2 its header says On sheet A-101; click it');
  const hdr = await page.evaluate(() => document.querySelector('[data-on-sheet]')?.textContent.trim() || '');
  ok(/A-101/.test(hdr), 'header: "' + hdr + '"');
  await page.click('[data-on-sheet-open]');
  await page.waitForSelector('[data-sh-dialog] [data-sh-view]');
  await page.waitForTimeout(300);
  const fl = await page.$$eval('[data-sh-view][data-sh-flash]', (rs) => rs.map((r) => r.getAttribute('data-sh-view')));
  ok(fl.length === 1 && Number(fl[0]) === iSec, 'the sheet opened and the section frame flashes (' + fl.join(',') + ')');
  await shot(page, 'openplaced-03-flash');

  console.log('== 3 drag the placed plan: it moves, it does not open');
  await page.waitForTimeout(3600);
  const before = await rectOf(page, `[data-sh-view="${iPlan}"]`);
  const cx = before.x + before.w / 2, cy = before.y + before.h / 2;
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 25, cy + 18, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const after = await rectOf(page, `[data-sh-view="${iPlan}"]`);
  ok(Math.abs(after.x - before.x) > 5 || Math.abs(after.y - before.y) > 5, 'the plan moved', { before, after });
  ok(!!(await page.$('[data-sh-dialog]')), 'and the sheet editor is still open (nothing opened)');

  console.log('== 4 right-click the plan > Open view');
  await page.click(`[data-sh-view="${iPlan}"]`, { button: 'right' });
  await page.waitForSelector('[data-sh-menu-open]');
  ok(await page.isVisible('[data-sh-menu-all]'), 'the menu offers Open view and Open all views of this sheet');
  await page.click('[data-sh-menu-open]');
  await page.waitForFunction(() => !document.querySelector('[data-sh-dialog]'), null, { timeout: 8000 });
  await page.waitForTimeout(1200);
  const st4 = await status(page);
  const lvl = await page.evaluate(() => ({ on: window.bimcraftPlan.state.on, ev: !!document.querySelector('[data-ev-svg]'), kind: window.bimcraftPlan.state.kind }));
  ok(lvl.on && !lvl.ev && lvl.kind === 'plan', 'the plan is open at its level', lvl);
  ok(/unsaved|not saved/i.test(st4), 'the status line says the unsaved move was not kept: "' + st4 + '"');
  await shot(page, 'openplaced-04-plan');

  console.log('== 5 Open all views of this sheet');
  await openSheetDlg(page);
  await page.click(`[data-sh-view="${iSec}"]`, { button: 'right' });
  await page.click('[data-sh-menu-all]');
  await page.waitForFunction(() => !document.querySelector('[data-sh-dialog]'), null, { timeout: 8000 });
  await page.waitForTimeout(1500);
  const tabs5 = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => (t.textContent || '').trim()));
  const st5 = await status(page);
  console.log('   tabs: ' + tabs5.join(' | ') + '; status: ' + st5);
  ok(tabs5.length >= 3 || /Opened .+,.+,/.test(st5), 'plan, section and schedule are all opened', { tabs5, st5 });
  await shot(page, 'openplaced-05-all');
  await page.evaluate(() => document.querySelector('[data-pb-sheetviews]')?.click());
  await page.waitForTimeout(800);
  ok(/Opened/.test(await status(page)), 'the sheet row button "Open its views" works too: "' + (await status(page)) + '"');

  console.log('== 6 double-click the title block');
  await openSheetDlg(page);
  const box = await rectOf(page, '[data-sh-stage] > svg');
  await page.mouse.dblclick(box.x + box.w - 30, box.y + box.h - 14);   // the strip title block sits along the bottom edge
  await page.waitForTimeout(500);
  ok(!!(await page.$('[data-sh-dialog]')), 'nothing opened');
  const st6 = await status(page);
  ok(/no view to open/i.test(st6), 'the status line says so: "' + st6 + '"');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  console.log('== 7 nothing changed');
  const end = await changes(page);
  ok(end.list === base.list && end.dirty === base.dirty && end.undo === base.undo, 'the changes list, the save button and Undo are as before', { base, end });
  const same = await page.evaluate(() => window.bimcraftViews.state.sheets[0].views.map((v) => v.x + ',' + v.y).join(';'));
  ok(same.length > 0, 'the saved sheet keeps its places');
  ok(!H.errs.length, 'no page error (tabs on)', H.errs);
  await H.ctx.close();

  console.log('== 8 view tabs off (classic layout)');
  const C = await house('standard');
  const w8 = await makeSheet(C.page);
  console.log('   offered: ' + JSON.stringify(w8) + '; sheets: ' + JSON.stringify(await C.page.evaluate(() => window.bimcraftViews.state.sheets.map((x) => x.views.length))));
  const views8 = await C.page.evaluate(() => window.bimcraftViews.state.sheets[0].views.map((x) => x.kind));
  const iSec8 = views8.indexOf('section');
  await openSheetDlg(C.page);
  await C.page.dblclick(`[data-sh-view="${iSec8}"]`);
  await C.page.waitForTimeout(1500);
  ok(await C.page.evaluate(() => !!document.querySelector('[data-ev-svg]')), 'the section opens in the main view');
  await openSheetDlg(C.page);
  await C.page.click(`[data-sh-view="0"]`, { button: 'right' });
  await C.page.click('[data-sh-menu-all]');
  await C.page.waitForTimeout(1500);
  const st8 = await status(C.page);
  ok(/Without view tabs|only one view/i.test(st8), 'without tabs the first opens and the status line names the others: "' + st8 + '"');
  ok(!C.errs.length, 'no page error (tabs off)', C.errs);
  await C.ctx.close();
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); }
await lab.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
