#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-positions.mjs: MW.298 in /lab/bimcraft, headless, real clicks. node tools/bimcraft-test/browser-sheet-positions.mjs [--shots <dir>]
 * Run as root (a session minted for its own test admin). One room, three A3 sheets with the plan at different spots and one A1 sheet:
 *   1 Save positions "Plans" (centre) on sheet 1   2 Apply positions from the Project browser to sheets 2 and 3: same spot, one Undo
 *   3 Lock the view on sheet 2, apply another saved position: it stays, one skipped, a drag does nothing
 *   4 Move to saved position on one view; the lock is kept in the project   5 an A1 position on an A3 sheet reports the view off the sheet
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimsheetpos'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + (process.env.V09_DEBUG ? ' @ ' + String(e.stack || '').split('\n').slice(1, 9).map((l) => l.replace(/https:\/\/getcadcraft.com\/assets\/apps\/bimcraft\/dev\//, '').trim()).join(' | ') : '')));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.workstyle'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
async function newBuilding(name, n = 2, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  if (await page.isVisible('[data-new-levels]')) { await page.fill('[data-new-levels]', String(n)); await page.fill('[data-new-height]', h + ' mm'); }
  await page.click('[data-new-ok]');
  await waitStatus(/^New building /);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
}
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
// a click on the plan at a plan point; through the plan's own click handler, since the Draw bar can sit over a fitted empty plan's origin
const planClick = async (x, y) => { await page.evaluate(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); };
const room = async (x0, y0, x1, y1) => {
  for (let tryN = 0; tryN < 2; tryN++) {
    const n0 = await page.evaluate(() => window.bimcraftPlan.state.data?.walls.length || 0);
    await page.mouse.move(5, 5); await page.waitForTimeout(400);   // the status line fades before the first click
    // the room in the middle of the plan's canvas (dev's floating Draw bar can leave a fitted empty plan's origin under it)
    await page.evaluate(([x0, y0, x1, y1]) => { const st = document.querySelector('.bc-stage'); if (st) st.scrollTop = 0; const pv = window.bimcraftPlan.view; const r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / (x1 - x0), r.height / 2 / (y1 - y0)) * 0.7; pv.cx = (x0 + x1) / 2; pv.cy = (y0 + y1) / 2 - r.height * 0.15 / pv.scale; pv.render(); }, [x0, y0, x1, y1]);
    await tool('wall'); await planClick(x0, y0); await planClick(x1, y0); await planClick(x1, y1); await planClick(x0, y1); await planClick(x0, y0); await page.keyboard.press('Escape'); await settled();
    // a plan click can land on the Materials button of the Draw bar (the bar overlaps the fitted empty plan): close what it opened
    await page.evaluate(() => document.querySelectorAll('dialog[data-material-library][open]').forEach((d) => d.close()));
    if ((await page.evaluate(() => window.bimcraftPlan.state.data?.walls.length || 0)) > n0) return;
    if (process.env.V09_DEBUG) { const [px, py] = await at(x0, y0); console.log('    (room: no wall', px, py, await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + ' ' + (e.getAttribute('data-status') !== null) : null; }, [px, py]), JSON.stringify(await page.evaluate(() => ({ tool: window.bimcraftPlan.state.tool, on: window.bimcraftPlan.state.on, st: document.querySelector('[data-status]')?.textContent }))), ')'); await shot(page, 'room-' + tryN); }
  }
};
const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(sel)]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
/** A Draw tool inside its menu (the Build menu is a <details>), as a person opens the menu and picks it. */
const tool = async (name) => { await page.evaluate((n) => { const b = document.querySelector(`[data-mtool="${n}"]`); b.closest('details')?.setAttribute('open', ''); b.click(); b.closest('details')?.removeAttribute('open'); }, name); };
const levels = () => page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
/** A module of the build, read in the page (ops are plain functions of the editor). */
const M = (name) => `/assets/apps/bimcraft/dev/${name}`;
const inPage = (fn, arg) => page.evaluate(fn, arg);

const sheetsState = () => inPage(() => window.bimcraftViews.state.sheets.slice(-4).map((s) => ({ id: s.id, paper: s.paper, views: s.views.map((v) => ({ x: v.x, y: v.y, locked: !!v.locked })) })));
const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;
async function makeSheet(number, paper, x, y) {
  await inPage(() => window.bimcraftViews.api.openSheet(null));
  await page.waitForSelector('[data-sh-dialog][open]');
  await page.fill('[data-sh-number]', number);
  await page.selectOption('[data-sh-paper]', paper);
  await page.click('[data-sh-add^="plan:"]');
  await page.waitForSelector('[data-sh-scale-typed]');
  await page.fill('[data-sh-scale-typed]', '1:100'); await page.press('[data-sh-scale-typed]', 'Enter');
  await page.waitForFunction(() => /1:100/.test(document.querySelector('[data-sh-stage]')?.textContent || ''), null, { timeout: 15000 });
  await page.fill('[data-sh-pos="x"]', String(x)); await page.press('[data-sh-pos="x"]', 'Enter');
  await page.fill('[data-sh-pos="y"]', String(y)); await page.press('[data-sh-pos="y"]', 'Enter');
  await page.waitForFunction((x) => document.querySelector('[data-sh-pos="x"]')?.value === String(x), x);
  await page.click('[data-sh-save]');
  await settled();
}
const openSheet = async (id) => { await inPage((id) => window.bimcraftViews.api.openSheet(id), id); await page.waitForSelector('[data-sh-dialog][open]'); };
const closeSheet = async () => { await page.click('[data-sh-dialog] button[value="cancel"]'); await page.waitForTimeout(200); };
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
async function savePos(name, anchor = 'center') {
  await page.click('[data-sh-savepos]');
  await page.waitForSelector('[data-svp-save-dialog][open]');
  await page.fill('[data-svp-name]', name); await page.selectOption('[data-svp-anchor]', anchor);
  await page.click('[data-svp-save-ok]');
  await page.waitForFunction(() => !document.querySelector('[data-svp-save-dialog][open]'), null, { timeout: 15000 });
}
async function applyFromBrowser(name, ids) {
  await inPage(() => document.querySelector('[data-pb-applypos]').click());
  await page.waitForSelector('[data-svp-apply-dialog][open]');
  const val = await page.$$eval('[data-svp-pick] option', (o, n) => o.find((x) => x.textContent.startsWith(n + ' ·'))?.value, name);
  if (!val) console.log('   options:', JSON.stringify(await page.$$eval('[data-svp-pick] option', (o) => o.map((x) => x.textContent))), await page.textContent('[data-svp-result]'));
  if (process.env.SP_DEBUG) console.log('   dbg', val, await page.evaluate(() => { const e = document.querySelector('[data-svp-pick]'); return [...document.querySelectorAll('[data-svp-pick]')].map((e) => [e.options.length, e.getBoundingClientRect().width, e.closest('dialog')?.hasAttribute('open'), [...e.options].map((o) => o.textContent).join('/')]); }));
  await page.selectOption('[data-svp-pick]', val);
  for (const c of await page.$$('[data-svp-sheet]')) await c.setChecked(ids.includes(await c.getAttribute('data-svp-sheet')));
  await page.click('[data-svp-apply]');
  await page.waitForFunction(() => document.querySelector('[data-svp-result]')?.textContent.trim(), null, { timeout: 15000 });
  const text = await page.textContent('[data-svp-result]');
  await page.click('[data-svp-apply-dialog] button[value="close"]');
  await settled();
  return text;
}

try {
  await fresh();
  await newBuilding('Positions');
  await room(0, 0, 8000, 5000);
  await makeSheet('A-101', 'a3', 120, 150);
  await makeSheet('A-102', 'a3', 250, 100);
  await makeSheet('A-103', 'a3', 200, 190);
  await makeSheet('A-901', 'a1', 600, 400);
  let st = await sheetsState();
  ok(st.length === 4 && st.every((s) => s.views.length === 1), 'four sheets, a plan on each', JSON.stringify(st));
  const id = (n) => st[n].id;
  // 1
  await openSheet(id(0));
  ok(await page.isVisible('[data-sh-savepos]') && await page.isVisible('[data-sh-applypos]'), 'the sheet editor has Save positions and Apply positions');
  await savePos('Plans');
  ok(/Saved positions "Plans"/.test(await status()), 'Save positions "Plans" (centre): says so', await status());
  await shot(page, 'sp-1-save');
  await closeSheet();
  // 2
  const text2 = await applyFromBrowser('Plans', [id(1), id(2)]);
  st = await sheetsState();
  ok(near(st[1].views[0].x, st[0].views[0].x) && near(st[1].views[0].y, st[0].views[0].y) && near(st[2].views[0].x, st[0].views[0].x) && near(st[2].views[0].y, st[0].views[0].y), 'sheets 2 and 3: the plan sits where it does on sheet 1 (no jump)', JSON.stringify(st));
  ok(/2 view\(s\) moved on 2 sheet/.test(text2), 'the result line: ' + text2);
  await page.keyboard.press('Control+z'); await settled();
  st = await sheetsState();
  ok(near(st[1].views[0].x, 250) && near(st[2].views[0].x, 200) && near(st[2].views[0].y, 190), 'one Undo puts both sheets back', JSON.stringify(st));
  await applyFromBrowser('Plans', [id(1), id(2)]);
  // 3: a second position, from sheet 3 moved by 30 mm
  await openSheet(id(2));
  await page.focus('[data-sh-view="0"]');
  for (let k = 0; k < 3; k++) await page.keyboard.press('Shift+ArrowRight');
  await savePos('Other', 'top-left');
  await page.click('[data-sh-save]'); await settled();
  await openSheet(id(1));
  await page.click('[data-sh-view="0"]', { button: 'right' });
  await page.click('[data-sh-menu-lock]');
  ok(await page.isVisible('[data-sh-lockmark]'), 'a lock mark shows on the locked view');
  await shot(page, 'sp-3-lock');
  const x0 = await page.inputValue('[data-sh-pos="x"]');
  const box = await page.locator('[data-sh-view="0"]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y + 40, { steps: 5 }); await page.mouse.up();
  await page.focus('[data-sh-view="0"]'); await page.keyboard.press('ArrowRight');
  ok(await page.inputValue('[data-sh-pos="x"]') === x0, 'dragging or nudging a locked view does nothing', x0);
  await page.click('[data-sh-save]'); await settled();
  const text3 = await applyFromBrowser('Other', [id(1)]);
  ok(/1 locked view skipped/.test(text3), 'applying another position skips the locked view: ' + text3);
  st = await sheetsState();
  ok(near(st[1].views[0].x, Number(x0)) && st[1].views[0].locked, 'the locked view stayed', JSON.stringify(st[1]));
  // 4: one view to a saved place, lock kept
  await openSheet(id(0));
  await page.click('[data-sh-view="0"]', { button: 'right' });
  ok(await page.isVisible('[data-sh-menu-slot]'), 'right-click lists Move to saved position');
  await page.click('[data-sh-menu-slot$=":1"] >> nth=1');
  await page.waitForTimeout(300);
  const mv = await page.inputValue('[data-sh-pos="x"]');
  ok(/Moved to/.test(await status()) && mv !== '120', 'Move to saved position moved the view: ' + mv + ' / ' + await status());
  await page.click('[data-sh-save]'); await settled();
  st = await sheetsState();
  ok(st[1].views[0].locked && !st[0].views[0].locked, 'the lock is kept in the project');
  // 5: A1 position on an A3 sheet
  await openSheet(id(3)); await savePos('Big'); await closeSheet();
  const text5 = await applyFromBrowser('Big', [id(0)]);
  ok(/off the sheet/.test(text5), 'an A1 position on an A3 sheet reports it: ' + text5);
  await shot(page, 'sp-5-off');
  const real = problems.filter((p) => !/favicon|ERR_ABORTED|status of 429/.test(p));
  ok(!real.length, 'no console errors', real.join(' | ').slice(0, 300));
} catch (e) {
  fail++; console.log('  FAIL crashed: ' + e.message.split('\n')[0]);
  if (problems.length) console.log('  console: ' + problems.slice(0, 5).join(' | '));
} finally {
  await browser.close();
  console.log(`sheet positions in the browser: ${pass} passed, ${fail} failed`);
}
process.exit(fail ? 1 : 0);
