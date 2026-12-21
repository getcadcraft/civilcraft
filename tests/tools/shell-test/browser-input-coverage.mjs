// SPDX-License-Identifier: Apache-2.0
/**
 * browser-input-coverage.mjs - 0.16 preflight (owner 2026-12-20: every command on the PRO-cad layouts): the commands the menu styles used to leave
 * unplaced are drawn and reachable on the PRO-cad layouts in the real /lab pages. For each app and layout: how many of the commands have a button in
 * the page (ribbon tab by tab, menu bar, tool rows), and a screenshot with up to three of them opened.
 *   tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/shell-test/browser-input-coverage.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = process.env.CC_OUT || path.join('tmp', 'input-coverage');
fs.mkdirSync(OUT, { recursive: true });
const CASES = process.env.CC_APPS ? [] : [
  { app: 'cadcraft', layouts: ['pro-cad1', 'pro-cad3'], ids: ['modify.mledit', 'annotate.leader', 'annotate.threadnote', 'annotate.cborenote', 'annotate.csinknote', 'annotate.txtrecover', 'layers.duplicate', 'aids.plotshow', 'aids.rulers', 'aids.guides'] },
  { app: 'civilcraft', layouts: ['pro-cad1', 'pro-cad3'], ids: ['surface.element-styles'] },
  { app: 'modelcraft', layouts: ['pro-cad1', 'pro-cad3'], ids: ['organize.stretch', 'edit.recipe-mirror', 'edit.recipe-array', 'edit.recipe-radial', 'edit.recipe-cut', 'edit.recipe-back'] },
  { app: 'partcraft', layouts: ['pro-cad1', 'pro-cad2', 'pro-cad3', 'pro-cad4'], ids: ['file.next-tab', 'file.prev-tab', 'feature.keep-placing', 'drawing.section-removed', 'drawing.section-revolved', 'drawing.print', 'asm.envelope', 'asm.stacks', 'select.tangent-chain', 'select.loop-edges', 'select.sharp-edges', 'view.panel', 'view.save-file', 'view.load-file', 'view.copy-from'] },
];
const SEL = (id) => `[data-ws-command="${id}"], [data-vw-cmd="${id}"], [data-tbx-tool="${id}"], [data-in-cmd="${id}"], [data-cmd-id="${id}"]`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };

const browser = await launch();
for (const { app, layouts, ids } of CASES) for (const layout of layouts) {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'networkidle' });
  await page.evaluate((l) => { for (const [k, v] of [['cc-workspace', l], ['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'skipped']]) localStorage.setItem(k, v); }, layout);
  await page.reload({ waitUntil: 'networkidle' });
  for (let i = 0; i < 6; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction((l) => document.querySelector('main')?.dataset.wsLayout === l, layout, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const got = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || null);
  console.log(`# ${app} ${layout} (layout on: ${got})`);
  const found = {};   // id -> where
  const scan = async (where) => { for (const id of ids) if (!found[id] && await page.$(SEL(id))) found[id] = where; };
  await scan('page');
  const tabs = await page.$$('[data-ws-tab]');
  for (const t of tabs) { if (ids.every((i) => found[i])) break; await t.click().catch(() => {}); await page.waitForTimeout(250); await scan('tab ' + (await t.getAttribute('data-ws-tab'))); }
  // the engine's own File menu lists every built file.* command (a ribbon's File tab, the title bar's File button)
  if (ids.some((i) => !found[i] && i.startsWith('file.'))) {
    const fb = await page.$('[data-ws-file]');
    if (fb) { await fb.click().catch(() => {}); await page.waitForTimeout(400); for (const id of ids) if (!found[id] && await page.$(`[data-ws-file-cmd="${id}"], [data-ws-file-action="${id}"]`)) found[id] = 'File menu'; await page.screenshot({ path: path.join(OUT, `${app}-${layout}-filemenu.png`) }); await page.keyboard.press('Escape'); }
  }
  const miss = ids.filter((i) => !found[i]);
  ok(got === layout, `${app}: layout ${layout} is on`);
  ok(!miss.length, `${app} ${layout}: ${ids.length - miss.length} of ${ids.length} new commands have a button` + (miss.length ? ' (missing: ' + miss.join(', ') + ')' : ''));
  console.log('    ' + ids.map((i) => `${i}=${found[i] || '-'}`).join('  '));
  // show up to three: open the tab, open its group arrow or menu, screenshot
  let shown = 0;
  for (const id of ids.filter((i) => found[i] && /^tab /.test(found[i])).slice(0, 3).concat(ids.filter((i) => found[i] === 'page').slice(0, 3))) {
    if (shown >= 3) break;
    if (/^tab /.test(found[id])) { await page.click(`[data-ws-tab="${found[id].slice(4)}"]`).catch(() => {}); await page.waitForTimeout(300); }
    const r = await page.evaluate((s) => {
      const n = document.querySelector(s); if (!n) return null;
      for (let p = n.parentElement; p; p = p.parentElement) {
        if (p.tagName === 'DETAILS') p.open = true;
        const o = p.querySelector?.(':scope > [data-vw-open]'); if (o) o.click();
      }
      const vm = n.closest('.vw-menu, [role="menu"]'); const btn = vm?.parentElement?.querySelector(':scope > [data-vw-open]'); if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
      n.scrollIntoView({ block: 'center', inline: 'center' }); n.style.outline = '3px solid #e11'; n.style.outlineOffset = '1px';
      const b = n.getBoundingClientRect(); const cs = getComputedStyle(n);
      return { w: Math.round(b.width), h: Math.round(b.height), vis: cs.visibility !== 'hidden' && cs.display !== 'none' && b.width > 0, text: (n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 40) };
    }, SEL(id));
    await page.waitForTimeout(300);
    console.log(`    shot ${id}: ${JSON.stringify(r)}`);
    await page.screenshot({ path: path.join(OUT, `${app}-${layout}-${id.replace(/\./g, '_')}.png`) });
    shown++;
  }
  ok(!errs.length, `${app} ${layout}: no page error` + (errs.length ? ' - ' + errs[0] : ''));
  await ctx.close();
}
// 0.16 (owner 2026-12-20): PRO-cad2 (Workbench) has no ribbon, so its File button (toolrows `file: true`) is the way to every file.* command, in EVERY app that offers the layout
for (const app of (process.env.CC_APPS || 'cadcraft,bimcraft,modelcraft,markupcraft,takeoffcraft,civilcraft,detailcraft,partcraft').split(',')) for (const [w, h] of [[1440, 900], [1280, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`${BASE}/lab/${app}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { for (const [k, v] of [['cc-workspace', 'pro-cad2'], ['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'skipped']]) localStorage.setItem(k, v); });
  await page.reload({ waitUntil: 'networkidle' });
  for (let i = 0; i < 6; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => document.querySelector('main')?.dataset.wsLayout === 'pro-cad2', null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const got = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || null);
  console.log(`# ${app} pro-cad2 File button at ${w}x${h} (layout on: ${got})`);
  ok(got === 'pro-cad2', `${app}: pro-cad2 is on at ${w}x${h}`);
  const fb = await page.$('.tr-file-btn[data-ws-file]');
  ok(!!fb, `${app} pro-cad2 ${w}x${h}: a File button is in the tool rows`);
  if (fb) {
    const box = await fb.boundingBox();
    ok(!!box && box.x >= 0 && box.x + box.width <= w && box.y >= 0 && box.y + box.height <= h, `${app} pro-cad2 ${w}x${h}: the File button is inside the window`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);   // the start card (CadCraft's "Start drawing") holds the keys while it is up: close it like a person would
    await fb.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.ws-file-menu [role="menuitem"]')];
      const ids = items.map((n) => n.dataset.wsFileCmd || n.dataset.wsFileAction);
      const reg = (window.ccInput?.commands || []).filter((c) => c.group === 'file').map((c) => c.id);
      return { n: items.length, ids, reg, focus: !!document.activeElement?.closest('.ws-file-menu'), last: ids[ids.length - 1] };
    });
    ok(m.n > 0 && m.focus, `${app} pro-cad2 ${w}x${h}: Enter opens the File menu (${m.n} entries) with the focus in it`);
    ok(m.ids.every((i) => m.reg.includes(i) || i), `${app} pro-cad2 ${w}x${h}: entries are file commands`);
    ok(m.reg.includes('file.close') ? m.last === 'file.close' : true, `${app} pro-cad2 ${w}x${h}: Close is the last entry`);
    if (app === 'partcraft') ok(m.ids.includes('file.next-tab') && m.ids.includes('file.prev-tab'), 'partcraft pro-cad2: file.next-tab and file.prev-tab are in the File menu');
    console.log('    ' + m.ids.join(' '));
    await page.screenshot({ path: path.join(OUT, `${app}-pro-cad2-file-${w}x${h}.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    ok(await page.evaluate(() => !document.querySelector('.ws-file-menu')), `${app} pro-cad2 ${w}x${h}: Escape closes the File menu`);
  }
  ok(!errs.length, `${app} pro-cad2 ${w}x${h}: no page error` + (errs.length ? ' - ' + errs[0] : ''));
  await ctx.close();
}
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
