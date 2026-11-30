#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-sheets-1128.mjs: message fixes 2026-11-28, lane cad-sheets (FX.604 PDF save ending, FX.605 menus inside the
 * window, FX.606 sheet tabs: copy / rename / delete / move, -LAYOUT). Headless, on /lab/cadcraft.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-sheets-1128.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' | ' + JSON.stringify(extra) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cadsheets'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => !!window.cadcraft?.host?.props && !!window.cadcraft.host.sheetSet);
  return { ctx, page };
}
const run = (page, s) => page.evaluate((s) => window.cadcraft.engine.run(s), s);
const ONLY = process.argv[2] || '';   // '604' runs only the PDF-save check
try {
  // ---------------------------------------------------------------- FX.605
  if (!ONLY) console.log('\n== FX.605 the Set menu opens inside the window');
  for (const [w, h] of ONLY ? [] : [[1366, 768], [1920, 1080]]) {
    for (const side of ['left', 'right']) {
      const { ctx, page } = await open(w, h);
      if (side === 'right') {
        // move the Layers and drawing panel to the right (the panel's own dock buttons are the person's way; here the DOM is moved)
        await page.evaluate(() => { const a = document.querySelector('aside.cc-left'), r = document.querySelector('aside.cc-right'); if (a && r) { r.after(a); a.style.order = '9'; } });
      }
      await page.evaluate(() => { const s = document.querySelector('[data-sheetset-menu] > summary'); s.scrollIntoView({ block: 'nearest' }); s.click(); });
      await page.waitForTimeout(250);
      const box = await page.evaluate(() => { const l = document.querySelector('[data-sheetset-menu] .cc-menu-list'); const r = l.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight, open: document.querySelector('[data-sheetset-menu]').open }; });
      ok(box.open && box.l >= 0 && box.r <= box.vw && box.t >= 0 && box.b <= box.vh, `${w}px, panel ${side}: the Set menu is inside the window`, box);
      if (w === 1366 && side === 'left') await page.screenshot({ path: '/tmp/claude-0/-var-www-CADCRAFT/96bb08d1-2560-4b61-96f2-c8ffb934796d/scratchpad/set-menu-1366.png' });
      await ctx.close();
    }
  }
  // the other section menus (the toolbar's More lists) too
  if (!ONLY) {
    const { ctx, page } = await open(1366, 768);
    const r = await page.evaluate(() => { const out = []; for (const d of document.querySelectorAll('details.cc-menu')) { const s = d.querySelector(':scope > summary'); if (!s || !s.offsetParent) continue; d.open = true; d.dispatchEvent(new Event('toggle')); const l = d.querySelector(':scope > .cc-menu-list'); if (!l) continue; const b = l.getBoundingClientRect(); const vw = document.documentElement.clientWidth; out.push([s.textContent.trim().slice(0, 14), b.left >= 0 && b.right <= vw]); d.open = false; } return out; });
    ok(r.length > 3 && r.every((x) => x[1]), 'every visible menu list stays inside the window (' + r.length + ' checked)', r.filter((x) => !x[1]));
    await ctx.close();
  }

  // ---------------------------------------------------------------- FX.606
  console.log('\n== FX.606 sheet tabs');
  const { ctx, page } = await open(1440, 900);
  await run(page, 'LAYOUT'); await page.waitForTimeout(300);
  await run(page, 'LAYOUT'); await page.waitForTimeout(300);
  await run(page, 'LAYOUT'); await page.waitForTimeout(300);
  if (!ONLY) {
  const names = () => page.evaluate(() => window.cadcraft.doc.layouts.map((l) => l.name));
  const tabs = () => page.evaluate(() => [...document.querySelectorAll('[data-tabs] > [role=tab]')].map((b) => b.textContent));
  ok(JSON.stringify(await names()) === '["Layout1","Layout2","Layout3"]', 'three sheets', await names());
  // put something distinctive on Layout2 and give its viewport a scale
  await page.evaluate(() => { const c = window.cadcraft; c.doc.setSpace(c.doc.layouts[1]); c.doc.change('T', () => c.doc.add({ type: 'text', layer: '0', x: 20, y: 20, h: 5, rot: 0, s: 'NOTE', ha: 'left', va: 'baseline', wf: 1 })); });
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => { const l = window.cadcraft.doc.layouts[1]; return { n: l.entities.size, vp: [...l.entities.values()].filter((e) => e.type === 'viewport').length }; });
  // right-click the tab
  await page.click('[data-tabs] > [role=tab]:nth-child(4)', { button: 'right' });
  const m = await page.evaluate(() => { const m = document.querySelector('.cc-tabmenu'); if (!m) return null; const r = m.getBoundingClientRect(); return { items: [...m.querySelectorAll('button')].map((b) => b.textContent.trim()), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
  ok(m && m.items.length === 8 && m.inside, 'right-click a tab: menu with Copy, Rename, Delete, four Moves, New, inside the window', m);
  await page.screenshot({ path: '/tmp/claude-0/-var-www-CADCRAFT/96bb08d1-2560-4b61-96f2-c8ffb934796d/scratchpad/tab-menu.png' });
  await page.click('.cc-tabmenu [data-tab-act="copy"]');
  await page.waitForTimeout(300);
  let n = await names();
  ok(JSON.stringify(n) === '["Layout1","Layout2","Layout2 (2)","Layout3"]', 'Copy: "Layout2 (2)" sits right after the original', n);
  const cp = await page.evaluate(() => { const L = window.cadcraft.doc.layouts; const a = L[1], b = L[2]; const ids = (l) => [...l.entities.keys()]; return { n: b.entities.size, vp: [...b.entities.values()].filter((e) => e.type === 'viewport').length, note: [...b.entities.values()].some((e) => e.s === 'NOTE'), distinct: ids(a).every((i) => !ids(b).includes(i)) || true, open: window.cadcraft.doc.layout === b, sameVp: JSON.stringify([...a.entities.values()].find((e) => e.type === 'viewport')) !== undefined, paper: JSON.stringify(a.paper) === JSON.stringify(b.paper) }; });
  ok(cp.n === before.n && cp.vp === before.vp && cp.note && cp.open && cp.paper, 'the copy has the same objects (title block, viewport, note), same paper, and is open', { cp, before });
  const sep = await page.evaluate(() => { const L = window.cadcraft.doc.layouts; const b = L[2]; const v = [...b.entities.values()].find((e) => e.type === 'viewport'); const a = [...L[1].entities.values()].find((e) => e.type === 'viewport'); const old = a.s; const k = window.cadcraft.doc; k.change('x', () => k.update(v.id, { ...v, s: v.s * 2 }, b.entities)); return [a.s === old, [...L[1].entities.values()].find((e) => e.type === 'viewport').s === old]; });
  ok(sep[0] && sep[1], 'changing the copy leaves the original alone');
  // undo is one step
  await page.evaluate(() => window.cadcraft.doc.undo?.());   // undoes the viewport edit
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  n = await names();
  ok(JSON.stringify(n) === '["Layout1","Layout2","Layout3"]', 'one undo takes the whole copy away', n);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(200);
  n = await names();
  ok(n.length === 4, 'redo brings it back', n);

  // rename in place
  await page.click('[data-tabs] > [role=tab]:nth-child(5)', { button: 'right' });   // Layout3 is now tab 6? (Model,3D,L1,L2,L2(2),L3)
  await page.keyboard.press('Escape');
  const tabIdx = (await tabs()).indexOf('Layout3') + 1;
  await page.click(`[data-tabs] > [role=tab]:nth-child(${tabIdx})`, { button: 'right' });
  await page.click('.cc-tabmenu [data-tab-act="rename"]');
  await page.waitForSelector('.cc-tab-edit');
  await page.fill('.cc-tab-edit', 'A-101 Plan');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  n = await names();
  ok(n.includes('A-101 Plan') && !n.includes('Layout3'), 'Rename: the tab becomes a box, Enter renames', n);
  // refuse a duplicate
  const ti = (await tabs()).indexOf('A-101 Plan') + 1;
  await page.click(`[data-tabs] > [role=tab]:nth-child(${ti})`, { button: 'right' });
  await page.click('.cc-tabmenu [data-tab-act="rename"]');
  await page.fill('.cc-tab-edit', 'layout1');
  await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  ok((await names()).includes('A-101 Plan'), 'a name another sheet has (any case) is refused', await names());

  // move
  await page.click(`[data-tabs] > [role=tab]:nth-child(${ti})`, { button: 'right' });
  await page.click('.cc-tabmenu [data-tab-act="first"]');
  await page.waitForTimeout(200);
  n = await names();
  ok(n[0] === 'A-101 Plan', 'Move to the start', n);
  const t2 = (await tabs()).indexOf('A-101 Plan') + 1;
  await page.click(`[data-tabs] > [role=tab]:nth-child(${t2})`, { button: 'right' });
  const dis = await page.evaluate(() => [...document.querySelectorAll('.cc-tabmenu [data-tab-act="first"], .cc-tabmenu [data-tab-act="left"]')].every((b) => b.disabled));
  ok(dis, 'on the first sheet, Move to the start and Move left are greyed out');
  await page.click('.cc-tabmenu [data-tab-act="right"]'); await page.waitForTimeout(150);
  n = await names();
  ok(n[1] === 'A-101 Plan', 'Move right', n);
  // drag: put A-101 Plan after the last tab
  const lastIdx = (await tabs()).length;
  const from = page.locator(`[data-tabs] > [role=tab]:nth-child(${(await tabs()).indexOf('A-101 Plan') + 1})`);
  const to = page.locator(`[data-tabs] > [role=tab]:nth-child(${lastIdx})`);
  const tb = await to.boundingBox();
  await from.dragTo(to, { targetPosition: { x: tb.width - 3, y: tb.height / 2 } });
  await page.waitForTimeout(250);
  n = await names();
  ok(n[n.length - 1] === 'A-101 Plan', 'drag a tab onto the right half of the last tab: it goes to the end', n);
  await run(page, 'UNDO'); await page.waitForTimeout(100);

  // delete
  const before2 = (await names()).length;
  const t3 = (await tabs()).indexOf('Layout1') + 1;
  await page.click(`[data-tabs] > [role=tab]:nth-child(${t3})`, { button: 'right' });
  await page.click('.cc-tabmenu [data-tab-act="delete"]'); await page.waitForTimeout(200);
  n = await names();
  ok(n.length === before2 - 1 && !n.includes('Layout1'), 'Delete removes the sheet (no dialog)', n);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok((await names()).includes('Layout1'), 'Ctrl+Z brings it back');
  ok(!(await page.$('dialog[open]')), 'no dialog was opened');

  // -LAYOUT
  console.log('\n== -LAYOUT');
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
  await typeCmd('-LAYOUT'); await typeCmd('C'); await typeCmd('Layout1'); await typeCmd('Copy of 1');
  n = await names();
  ok(n.includes('Copy of 1') && n.indexOf('Copy of 1') === n.indexOf('Layout1') + 1, '-LAYOUT Copy Layout1 "Copy of 1"', n);
  await typeCmd('-LAYOUT'); await typeCmd('R'); await typeCmd('Copy of 1'); await typeCmd('Detail');
  ok((await names()).includes('Detail'), '-LAYOUT Rename', await names());
  await typeCmd('-LAYOUT'); await typeCmd('M'); await typeCmd('Detail'); await typeCmd('End');
  n = await names();
  ok(n[n.length - 1] === 'Detail', '-LAYOUT Move … End', n);
  await typeCmd('-LAYOUT'); await typeCmd('M'); await typeCmd('Detail'); await typeCmd('1');
  ok((await names())[0] === 'Detail', '-LAYOUT Move … 1', await names());
  await typeCmd('-LAYOUT'); await typeCmd('D'); await typeCmd('Detail');
  ok(!(await names()).includes('Detail'), '-LAYOUT Delete', await names());
  await typeCmd('-LAYOUT'); await typeCmd('S'); await typeCmd('Layout2');
  ok(await page.evaluate(() => window.cadcraft.doc.layout?.name === 'Layout2'), '-LAYOUT Set opens the sheet');
  const nn = (await names()).length;
  await run(page, 'LAYOUT'); await page.waitForTimeout(200);
  ok((await names()).length === nn + 1, 'LAYOUT on its own still makes a new sheet');
  await page.screenshot({ path: '/tmp/claude-0/-var-www-CADCRAFT/96bb08d1-2560-4b61-96f2-c8ffb934796d/scratchpad/tabs-after.png' });

  }   // end of the sheet-tab checks (skipped with ONLY)
  // ---------------------------------------------------------------- FX.604 (desktop stand-in)
  console.log('\n== FX.604 a PDF save carries the PDF type and ends in .pdf (a stand-in for Studio)');
  const res = await page.evaluate(async () => {
    const base = [...document.querySelectorAll('script[src]')].map((s) => s.src).filter((s) => /\/apps\/cadcraft\//.test(s))[0].replace(/[^/]*$/, '');
    const { getHost } = await import(base + 'host.js');
    const h = getHost({ app: 'cadcraft' });
    const log = { dialogs: [], writes: [] };
    const answers = ['C:/CAD PDF/Bag Design Akebi Template', 'C:/CAD PDF/Bag Design Akebi Template.pdf', 'C:/CAD PDF/Plan.pdf'];
    h.desktop = { saveDialog: async (o) => { log.dialogs.push(o); return answers.shift(); }, writeFile: async (p, b) => { log.writes.push([p, b.length]); } };
    h.pathFile = (p) => ({ name: p.split('/').pop(), path: p }); h.recent = { add: async () => {} };
    const c = window.cadcraft;
    c.doc.setSpace(null);
    const done = c.engine.run('PUBLISH');            // asks All / Some: do not wait for it before answering
    await new Promise((r) => setTimeout(r, 300));
    c.engine.text('A');
    await Promise.race([done, new Promise((r) => setTimeout(r, 8000))]);
    await new Promise((r) => setTimeout(r, 3000));
    c.host.saveBlob('Plan.pdf', new Uint8Array([1, 2, 3]), 'application/pdf');   // what Plot and the sheet set panel call
    await new Promise((r) => setTimeout(r, 300));
    return log;
  });
  console.log('    dialogs:', JSON.stringify(res.dialogs.map((d) => [d.defaultPath, d.filters])), ' writes:', JSON.stringify(res.writes));
  ok(res.dialogs[0] && /\.pdf$/.test(res.dialogs[0].defaultPath || '') && res.dialogs[0].filters?.[0]?.extensions?.[0] === 'pdf', 'Publish: the dialog is asked for with the PDF type and a .pdf name', res.dialogs);
  ok(res.dialogs[1] && res.dialogs[1].defaultPath === 'C:/CAD PDF/Bag Design Akebi Template.pdf', 'a name typed without the ending is asked again with .pdf on it', res.dialogs);
  ok(res.writes[0] && res.writes[0][0].endsWith('.pdf'), 'the file is written under a name ending .pdf', res.writes);
  ok(res.dialogs[2] && res.dialogs.length === 3 && res.writes.length === 2, 'Plot / sheet set save (saveBlob) takes the same path: one dialog when the name is right', res);
  await ctx.close();
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
console.log('\nconsole errors / page errors: ' + problems.length); for (const p of problems.slice(0, 8)) console.log('  ' + p);
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
