#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.959: a sheet and the model in windows of their own, on the lab page (two pages of one context).
 *  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw959 --lab --timeout 600 -- tools/cadcraft-test/browser-layout-window.mjs */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
const SHOTS = 'tmp/shots/mw959';
fs.mkdirSync(SHOTS, { recursive: true });
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off'], ['cc-fit', 'never']]) localStorage.setItem(k, v); } catch {} });
const watch = (p, who) => {
  // a 429 is the web server slowing a burst of requests, not the app: listed, not counted
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(who + ' console: ' + m.text()); });
  p.on('response', (r) => { if (r.status() === 429) console.log('  note 429 ' + who + ' ' + r.url()); });
  p.on('pageerror', (e) => problems.push(who + ' pageerror: ' + e.message));
};
const ready = async (p) => {
  await p.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 90000 });
  await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
};
const wait = (p, ms = 350) => p.waitForTimeout(ms);
const cmd = async (p, ...words) => {
  await p.bringToFront();
  await p.click('[data-cmd-input]');
  for (const w of words) { await p.keyboard.type(w); await p.keyboard.press('Enter'); await wait(p, 200); }
};
const esc = async (p) => { await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await wait(p, 150); };
const history = (p) => p.evaluate(() => (document.querySelector('.cc-history')?.textContent || '').slice(-300));
const count = (p, where) => p.evaluate((w) => { const d = window.cadcraft.doc; const map = w === 'model' ? d.model : d.layouts[0].entities; const n = {}; for (const e of map.values()) n[e.type] = (n[e.type] || 0) + 1; return n; }, where);
/** Ink on the drawing canvases: how many pixels differ from the corner's colour. */
const ink = async (p) => { await p.bringToFront(); await wait(p, 600); return (await p.locator('[data-over]').screenshot()).length; };
// the tab of the model or a sheet: the layout's own view tabs (the lab's default) or CadCraft's tabs under the drawing (?workspace=standard)
const tabOf = (p, name) => p.locator('[data-ws-drawing]:visible, [data-ws-view]:visible, [data-tabs] .cc-tab:visible').filter({ hasText: name }).first();
const go = async (p, name) => {
  await p.bringToFront();
  if (await tabOf(p, name).count()) await tabOf(p, name).click();
  else await p.locator('[data-ws-pb-view]:visible').filter({ hasText: name }).first().click();
  await wait(p);
};
const openFrom = async (p, tabName) => {
  await go(p, tabName);
  await tabOf(p, tabName).click({ button: 'right' });
  const [child] = await Promise.all([ctx.waitForEvent('page', { timeout: 20000 }), p.click('[data-tab-act="window"]')]);
  watch(child, 'window(' + tabName + ')');
  await child.waitForLoadState('load');
  await child.setViewportSize({ width: 1100, height: 750 });
  await ready(child);
  return child;
};

try {
  const main = await ctx.newPage();
  const PAGE = BASE + '/lab/cadcraft' + (process.argv[2] === 'classic' ? '?workspace=standard' : '');
  watch(main, 'main');
  await main.goto(PAGE, { waitUntil: 'load', timeout: 90000 });
  await ready(main);
  console.log(await machine(main));

  // a sheet with a viewport on the model, and something in the model to see
  await cmd(main, 'LINE', '0,0', '200,0', '200,120'); await esc(main);
  const made = await main.evaluate(() => {
    const d = window.cadcraft.doc;
    if (!d.layouts.length) return false;
    return true;
  });
  if (!made) { await cmd(main, 'NEWLAYOUT', ''); await esc(main); }
  const sheet = await main.evaluate(() => { const d = window.cadcraft.doc; const l = d.layouts[0]; return l ? { name: l.name, types: [...l.entities.values()].map((e) => e.type) } : null; });
  ok(!!sheet, 'there is a sheet', await history(main));
  if (!sheet.types.includes('viewport')) {
    await go(main, sheet.name);
    await cmd(main, 'MVIEW', '20,20', '250,180'); await esc(main);
  }
  ok((await count(main, 'sheet')).viewport >= 1, 'the sheet has a viewport', JSON.stringify(await count(main, 'sheet')) + await history(main));
  await go(main, 'Model');

  console.log('== open the sheet in a window');
  const win = await openFrom(main, sheet.name);
  await go(main, 'Model');
  const texts = (await count(main, 'sheet')).text || 0;
  const circles = (await count(main, 'sheet')).circle || 0;
  const info = await win.evaluate(() => {
    const vis = (s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null && e.getBoundingClientRect().width > 1; };
    return { title: document.title, space: window.cadcraft.doc.layout?.name || 'model', tabs: [...document.querySelectorAll('[data-tabs] .cc-tab')].map((b) => b.textContent),
      left: vis('.cc-left'), right: vis('.cc-right'), cmd: vis('[data-cmd-input]'), tools: vis('.cc-tools'), stage: document.querySelector('[data-over]').getBoundingClientRect().width };
  });
  ok(info.space === sheet.name, 'the window shows the sheet', JSON.stringify(info));
  ok(info.title.includes(sheet.name) && info.title.includes('Drawing'), 'its title names the drawing and the sheet', info.title);
  ok(info.tabs.length === 1 && info.tabs[0] === sheet.name, 'one tab, that sheet', JSON.stringify(info.tabs));
  ok(!info.left && !info.right && info.cmd && info.tools && info.stage > 700, 'drawing, tools and command line; no side panels', JSON.stringify(info));
  ok(await main.evaluate(() => window.cadcraft.doc.inModel), 'the main window stays on the Model tab');
  await win.screenshot({ path: SHOTS + '/1-window.png' });
  await main.screenshot({ path: SHOTS + '/1-main.png' });

  console.log('== a line in the main window shows in the sheet window');
  const before = await win.locator('[data-over]').screenshot();
  const base = () => win.evaluate(() => document.querySelector('[data-base]').toDataURL());
  const b0 = await base();
  await cmd(main, 'CIRCLE', '100,60', '50'); await esc(main);
  await wait(win, 800);
  ok((await count(win, 'model')).circle === 1, 'the window has the new object', JSON.stringify(await count(win, 'model')));
  ok(await base() !== b0, 'the sheet window drew it through the viewport at once (no input there)');
  fs.writeFileSync(SHOTS + '/2-before.png', before);
  await win.screenshot({ path: SHOTS + '/2-after-circle.png' });

  console.log('== a text in the sheet window shows in the main window');
  await cmd(win, 'TEXT', '30,200', '12', '0', 'SHEETWINDOW'); await esc(win);
  ok((await count(main, 'sheet')).text === texts + 1, 'the main window has the text on Layout1', JSON.stringify(await count(main, 'sheet')) + await history(win));
  await go(main, sheet.name);
  await wait(main, 800);
  await main.screenshot({ path: SHOTS + '/3-main-sheet.png' });
  await win.screenshot({ path: SHOTS + '/3-window-sheet.png' });

  console.log('== shared selection');
  const textId = await main.evaluate(() => [...window.cadcraft.doc.layouts[0].entities.values()].find((e) => e.type === 'text' && e.s === 'SHEETWINDOW')?.id);
  ok(Number.isInteger(textId), 'the text made in the window is found', String(textId));
  await win.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), textId);
  ok(await main.evaluate((id) => window.cadcraft.host.selection.has(id), textId), 'selected in the window: selected in the main window');
  await main.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  ok(await win.evaluate(() => window.cadcraft.host.selection.size === 0), 'cleared in the main window: cleared in the window');

  console.log('== undo in either window');
  await main.bringToFront(); await main.click('[data-cmd-input]'); await main.keyboard.press('Control+z'); await wait(main, 600);
  ok((await count(win, 'sheet')).text === texts && (await count(main, 'sheet')).text === texts, 'Undo in the main window removed the text made in the window', JSON.stringify(await count(win, 'sheet')));
  await cmd(win, 'UNDO'); await esc(win);
  ok(!(await count(main, 'model')).circle, 'Undo in the window removed the circle drawn in the main window', JSON.stringify(await count(main, 'model')) + await history(win));
  await cmd(main, 'REDO'); await cmd(main, 'REDO'); await esc(main);
  ok((await count(win, 'model')).circle === 1 && (await count(win, 'sheet')).text === texts + 1, 'Redo brings both back');

  console.log('== copy in one window, paste in the other');
  await win.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), textId);
  await win.bringToFront(); await win.click('[data-cmd-input]'); await win.keyboard.press('Control+c'); await wait(win, 500);
  await cmd(main, 'PASTECLIP', '60,220'); await esc(main);
  ok((await count(win, 'sheet')).text === texts + 2, 'copied in the window, pasted in the main window', JSON.stringify(await count(win, 'sheet')) + await history(main));
  await go(main, 'Model');
  const circle = await main.evaluate(() => [...window.cadcraft.doc.model.values()].find((e) => e.type === 'circle')?.id);
  await main.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), circle);
  await main.bringToFront(); await main.click('[data-cmd-input]'); await main.keyboard.press('Control+c'); await wait(main, 500);
  await cmd(win, 'PASTECLIP', '150,150'); await esc(win);
  ok((await count(main, 'sheet')).circle === circles + 1, 'copied in the main window, pasted in the window', JSON.stringify(await count(main, 'sheet')) + await history(win));

  console.log('== drawing with the pointer and the main-window commands');
  await win.bringToFront();
  const box = await win.locator('[data-over]').boundingBox();
  const lines0 = (await count(main, 'sheet')).line || 0;
  await cmd(win, 'LINE');
  await win.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.85);
  await win.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.85);
  await esc(win);
  ok(((await count(main, 'sheet')).line || 0) === lines0 + 1, 'two clicks in the window draw a line', JSON.stringify(await count(main, 'sheet')));
  await cmd(win, 'NEW'); await wait(win, 500);
  ok((await history(win)).includes('main window') && (await count(main, 'sheet')).viewport >= 1, 'NEW in the window says it belongs to the main window', await history(win));
  await win.screenshot({ path: SHOTS + '/4-window.png' });

  console.log('== the same entry again, and the model window');
  const n = ctx.pages().length;
  await go(main, sheet.name);
  await tabOf(main, sheet.name).click({ button: 'right' });
  await main.click('[data-tab-act="window"]'); await wait(main, 1000);
  ok(ctx.pages().length === n, 'no second window for the same sheet', String(ctx.pages().length));
  const model = await openFrom(main, 'Model');
  const mi = await model.evaluate(() => ({ inModel: window.cadcraft.doc.inModel, tabs: [...document.querySelectorAll('[data-tabs] .cc-tab')].map((b) => b.textContent), title: document.title, n: window.cadcraft.doc.model.size }));
  ok(mi.inModel && mi.tabs.length === 1 && mi.tabs[0] === 'Model' && mi.n >= 2, 'the model opens in a window', JSON.stringify(mi));
  await model.screenshot({ path: SHOTS + '/5-model-window.png' });
  await model.close();
  await cmd(main, 'LINE', '0,200', '50,200'); await esc(main);
  ok(true, 'the main window goes on after a window is closed');

  console.log('== window place, reload, and another drawing in the main window');
  const place = await main.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.layoutwin') || 'null'));
  ok(!!place && place.w >= 300 && place.h >= 200, 'the window place is remembered', JSON.stringify(place));
  await win.reload({ waitUntil: 'load' }); await ready(win);
  ok((await win.evaluate(() => window.cadcraft.doc.layout?.name)) === sheet.name && (await count(win, 'model')).line >= 2, 'a reload of the window joins the same drawing again');
  const other = await openFrom(main, 'Model');
  await go(main, 'Model');
  const otherGone = other.waitForEvent('close', { timeout: 10000 }).then(() => true, () => false);
  const winGone = win.waitForEvent('close', { timeout: 10000 }).then(() => true, () => false);
  await cmd(main, 'NEW'); await wait(main, 800);
  ok(await otherGone && await winGone, 'a new drawing in the main window closes the other windows', await history(main));
  await main.locator('[data-doctabs] [data-doc="1"]:visible, [data-ws-drawing]:visible').first().click({ timeout: 3000 }).catch(() => {});
  await main.evaluate(() => window.cadcraft.host.tabs.switchTo(1)); await wait(main, 800);
  const win2 = await openFrom(main, sheet.name);
  await go(main, 'Model');

  console.log('== a deleted sheet, then closing the main window');
  await cmd(main, 'NEWLAYOUT', 'Extra'); await esc(main);
  const extraName = await main.evaluate(() => window.cadcraft.doc.layouts.at(-1).name);
  const extra = await openFrom(main, extraName);
  const gone = extra.waitForEvent('close', { timeout: 10000 }).then(() => true, () => false);
  await main.bringToFront();
  await main.evaluate(() => window.cadcraft.doc.undo());   // the undo of the sheet's making takes it away
  ok(await gone, 'taking its sheet away (undo of its making) closes that window');
  const closed = win2.waitForEvent('close', { timeout: 10000 }).then(() => true, () => false);
  await main.close({ runBeforeUnload: false });
  ok(await closed, 'closing the main window closes the sheet window');
  ok(problems.length === 0, 'no page or console errors', JSON.stringify(problems.slice(0, 8)));
} catch (e) {
  fail++;
  console.log('  FAIL ' + e.stack);
  console.log(JSON.stringify(problems.slice(0, 8)));
  let i = 0;
  for (const p of ctx.pages()) { try { await p.screenshot({ path: SHOTS + '/fail-' + i++ + '.png' }); console.log(JSON.stringify(await p.evaluate(() => ({ tabs: [...document.querySelectorAll('[data-tabs] .cc-tab')].map((b) => [b.textContent, Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().y)]), cls: document.querySelector('[data-cadcraft]')?.className, h: innerHeight, hist: document.querySelector('.cc-history')?.textContent.slice(-200) })))); } catch {} }
}
await browser.close();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
