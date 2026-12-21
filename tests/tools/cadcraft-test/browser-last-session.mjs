#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-last-session.mjs: the start card's Open now and Last session lists (shared host, CadCraft tabs), in Chromium on the lab pages.
 * Files are real files in the page's private file system (OPFS handles stand in for the File System Access picker; they keep their
 * handles through a closed tab like any picked file). Goals 1 to 5 of the brief; the Settings box and the Studio start-up have their own checks
 * (node bin/test-host.mjs for the Studio open).
 *
 *   tools/gpu-remote/run.sh --session mw1208 --lab --timeout 600 -- tools/cadcraft-test/browser-last-session.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DXF = (x) => ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', String(x), '21', '10', '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
const browser = await launch({});
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => {
    try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch {}
    // the picker answers with the OPFS files the test names (window.__pick = [file names])
    window.showOpenFilePicker = async () => {
      const root = await navigator.storage.getDirectory(), out = [];
      for (const n of window.__pick || []) out.push(await root.getFileHandle(n));
      return out;
    };
  });
  const undialog = (page) => page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));   // the lab's size-advice dialog at 1280 x 800
  const fresh = async (url = '/lab/cadcraft') => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + ' @ ' + page.url() + ' ' + String(e.stack || '').split('\n').slice(1, 3).join(' ')));
    await page.goto(BASE + url, { waitUntil: 'load' });
    await page.waitForFunction(() => !!document.querySelector('[data-recent-files]'), null, { timeout: 60000 });
    await sleep(1500);
    await undialog(page);
    return page;
  };
  let hostBase = null;   // the lab's host.js URL of CadCraft; another app's is the same with its slug
  const hostUrl = async (page) => {
    const app = new URL(page.url()).pathname.split('/')[2];
    const u = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/host\.js(\?|$)/.test(n)));
    if (u) { if (app === 'cadcraft') hostBase = u; return u; }
    return hostBase ? hostBase.replace('/cadcraft/', '/' + app + '/') : null;
  };
  const openFiles = async (page, names) => page.evaluate(async ({ names, url }) => {
    const { getHost } = await import(url);
    const h = getHost({ app: location.pathname.split('/')[2] || 'cadcraft' });
    for (const n of names) { window.__pick = [n]; const [f] = await h.openFile({}); await h.deliver([f]); }
    return true;
  }, { names, url: await hostUrl(page) });
  const card = (page) => page.evaluate(() => {
    const r = document.querySelector('[data-recent-files]'); if (!r) return null;
    const sec = (k) => { const s = r.querySelector('[data-session="' + k + '"]'); return s ? { h: s.querySelector('h2')?.textContent, items: [...s.querySelectorAll('li button.shell-recent-open')].map((b) => b.textContent.trim()), front: [...s.querySelectorAll('[aria-current="true"]')].map((b) => b.textContent.trim()), lists: s.querySelectorAll('ul').length, all: !!s.querySelector('[data-session-all]'), labelled: !!s.querySelector('ul[aria-labelledby]') } : null; };
    return { now: sec('now'), last: sec('last'), recentH: r.querySelector('.shell-recent-h:not([id])')?.textContent, hidden: r.hidden, visible: !!(r.offsetParent), order: [...r.children].map((c) => c.getAttribute('data-session') || c.className.split(' ')[0]) };
  });
  const tabNames = (page) => page.evaluate(() => window.cadcraft.host.tabs.list.map((r) => window.cadcraft.host.tabs.docOf(r.id).meta.name));
  const active = (page) => page.evaluate(() => window.cadcraft.host.tabs.docOf(window.cadcraft.host.tabs.active).meta.name);

  // two real files in the page's private file system
  let page = await fresh();
  await page.evaluate(async (texts) => {
    const root = await navigator.storage.getDirectory();
    for (const [n, t] of Object.entries(texts)) { const w = await (await root.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); }
  }, { 'alpha.dxf': DXF(10), 'beta.dxf': DXF(20), 'gamma.dxf': DXF(30) });

  // ---- Goal 1: two files and a New tab -> Open now
  await openFiles(page, ['alpha.dxf', 'beta.dxf']);
  await sleep(1500);
  await page.evaluate(() => window.cadcraft.host.tabs.add());
  await sleep(800);
  ok(JSON.stringify(await tabNames(page)).includes('alpha') && (await tabNames(page)).length === 3, 'three tabs: ' + JSON.stringify(await tabNames(page)));
  // the start card closes itself once a file is open: the tab strip's house button shows it again
  await undialog(page);
  await page.locator('.cc-doctab-tool[title^="Show the start card"]').click(); await sleep(500);
  let c = await card(page);
  ok(c && c.visible, 'the start card is on screen again (house button beside the tabs)');
  console.log('   card:', JSON.stringify(c));
  ok(c && c.now && c.now.h === 'Open now' && c.now.items.length === 3, 'Open now lists three drawings', JSON.stringify(c && c.now));
  ok(c && c.now && c.now.items.map((s) => s.replace(/In front/, '').trim()).join('|').match(/alpha.*\|beta.*\|Drawing/), 'Open now in tab order', JSON.stringify(c && c.now));
  ok(c && c.now && c.now.front.length === 1 && /Drawing/.test(c.now.front[0]), 'the one in front is marked', JSON.stringify(c && c.now));
  ok(c && c.order[0] === 'now', 'Open now sits above Recent files', JSON.stringify(c && c.order));
  ok(c && !c.last, 'no Last session while this window has files');
  await page.screenshot({ path: 'tmp/shots-session-1.png' }).catch(() => {});
  // a click on another goes to that tab
  const goBeta = page.locator('[data-recent-files] [data-session-go]').nth(1);
  await undialog(page);
  await goBeta.click();
  await sleep(700);
  ok(await page.evaluate(() => document.querySelector('[data-hint]').hidden), 'the card closes as it does after a recent file opens');
  await undialog(page);
  await page.locator('.cc-doctab-tool[title^="Show the start card"]').click(); await sleep(400);
  ok(/beta/.test(await active(page)), 'a click on the second goes to that tab', await active(page));
  c = await card(page);
  ok(c && c.now && c.now.front.length === 1 && /beta/.test(c.now.front[0]), 'and it is the one marked now', JSON.stringify(c && c.now));

  // ---- Goal 2: close the browser tab, open again
  await sleep(500);
  await page.close();
  await sleep(1500);
  page = await fresh();
  c = await card(page);
  console.log('   card after reopen:', JSON.stringify(c));
  ok(c && c.last && c.last.h === 'Last session' && c.last.items.length === 2, 'Last session lists two saved files (the new drawing is not listed)', JSON.stringify(c && c.last));
  ok(c && c.last && /alpha/.test(c.last.items[0]) && /beta/.test(c.last.items[1]), 'in the old order', JSON.stringify(c && c.last));
  ok(c && c.last && c.last.all && c.last.labelled && c.last.lists === 1, 'Reopen all, and a real labelled list');
  ok(c && !c.now, 'Open now is hidden with fewer than two files open');
  ok(c && c.order[0] === 'last', 'Last session sits above Recent files', JSON.stringify(c && c.order));
  await page.screenshot({ path: 'tmp/shots-session-2.png' }).catch(() => {});
  // keyboard: Tab reaches the buttons
  await page.evaluate(() => document.querySelector('[data-session-all]').focus());
  await page.keyboard.press('Tab'); await sleep(100);
  ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-session-open')), 'Tab goes from Reopen all to the first file button');
  // remove one of the files so that Reopen all meets a gone file
  await page.evaluate(async () => { const root = await navigator.storage.getDirectory(); await root.removeEntry('beta.dxf'); });
  await page.evaluate(() => { window.__pick = []; document.querySelector('[data-session-all]').click(); });
  await sleep(4000);
  const names = await tabNames(page);
  ok(names.length === 1 && /alpha/.test(names[0]), 'Reopen all: alpha opens (in the pristine tab), the gone file does not stop it', JSON.stringify(names));
  c = await card(page);
  console.log('   card after reopen all:', JSON.stringify(c));
  const said = await page.evaluate(() => [...document.querySelectorAll('[data-recent-files] [data-session-last] .shell-recent-msg')].map((m) => m.textContent).filter(Boolean));
  ok(said.length === 1 && said[0].length > 3, 'a file that is gone gets the words Recent files uses: ' + JSON.stringify(said));
  // the refused one stays with its words; everything that opened has left
  ok(c && c.last && c.last.items.length === 1 && /beta/.test(c.last.items[0]), 'only the file that did not open stays', JSON.stringify(c && c.last));

  // ---- the same with both files present: Reopen all opens two tabs in the old order
  await page.evaluate(async (t) => { const root = await navigator.storage.getDirectory(); const w = await (await root.getFileHandle('beta.dxf', { create: true })).createWritable(); await w.write(t); await w.close(); }, DXF(20));
  await page.evaluate(() => window.cadcraft.host.tabs.add());
  await sleep(500);
  await openFiles(page, ['gamma.dxf']);
  await sleep(1200);
  await page.close(); await sleep(1500);
  page = await fresh();
  c = await card(page);
  ok(c && c.last && c.last.items.length >= 1, 'a new session is offered after the next close', JSON.stringify(c && c.last));
  const before = c && c.last ? c.last.items.map((s) => s.replace(/\s+/g, ' ')) : [];
  await page.evaluate(() => document.querySelector('[data-session-all]').click());
  await sleep(4500);
  const n2 = await tabNames(page);
  ok(n2.length === before.length && n2.every((n, i) => before[i] && before[i].startsWith(n.replace(/\.dxf$/, ''))), 'Reopen all opened every file, each in its tab, in the old order', JSON.stringify([n2, before]));
  c = await card(page);
  ok(c && !c.last, 'Last session left the card after Reopen all (offered once)', JSON.stringify(c && c.last));

  // ---- Goal 3: any file opened makes Last session leave; Clear empties it too
  await page.close(); await sleep(1500);
  page = await fresh();
  ok((await card(page)).last, 'offered again after closing');
  await page.evaluate(() => document.querySelector('[data-recent-clear]').click());
  await sleep(600);
  c = await card(page);
  ok(c && !c.last, 'Clear the list empties Last session too', JSON.stringify(c));
  await page.close(); await sleep(1000);
  page = await fresh();
  c = await card(page);
  ok(c && !c.last, 'after Clear, the next start offers nothing');
  await openFiles(page, ['alpha.dxf']); await sleep(2500);
  await page.close(); await sleep(1500);
  page = await fresh();
  ok((await card(page)).last, 'one file open at close: offered');
  await openFiles(page, ['gamma.dxf']); await sleep(1500);
  ok(!(await card(page)).last, 'any file opened: Last session leaves');
  await page.close(); await sleep(1200);

  // ---- Goal 5: other apps
  for (const app of ['markupcraft', 'partcraft']) {
    const p = await fresh('/lab/' + app);
    await p.evaluate(async (url) => {
      const { getHost } = await import(url);
      const h = getHost({ app: location.pathname.split('/')[2] });
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle('one-' + h.app + '.txt', { create: true });
      const f = await fh.getFile();
      await h.recent.add({ name: f.name, size: f.size, handle: fh }, 'open');
    }, await hostUrl(p));
    await sleep(800);
    let k = await card(p);
    ok(k && !k.now, app + ': Open now is hidden while one file is open');
    await p.close(); await sleep(1200);
    const q = await fresh('/lab/' + app);
    k = await card(q);
    ok(k && k.last && k.last.items.length === 1 && /one-/.test(k.last.items[0]), app + ': Last session offers the one file', JSON.stringify(k && k.last));
    await q.close(); await sleep(500);
  }
  // ---- Goal 4: unsaved changes at closing: Recover your work is offered, Last session lists only the files not offered there
  {
    let p = await fresh();
    await p.evaluate(() => document.querySelector('[data-recent-clear]')?.click()); await sleep(300);
    await openFiles(p, ['alpha.dxf']); await sleep(1500);
    await openFiles(p, ['gamma.dxf']); await sleep(1500);   // two files open; the second one is edited, not saved
    await p.evaluate(() => { const { doc } = window.cadcraft; doc.change('edit', () => { doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 50, y2: 50 }); }); });
    await sleep(7000);   // the autosave copy is written
    await p.close(); await sleep(2000);
    p = await fresh('/lab/cadcraft?autosave=offer');
    await sleep(2500);
    const dlg = await p.evaluate(() => [...document.querySelectorAll('[data-autosave-dialog]')].map((d) => d.textContent.replace(/\s+/g, ' ').slice(0, 300))   /* the offer is a plain panel at the corner, never a <dialog> */);
    console.log('   recovery dialog:', JSON.stringify(dlg));
    ok(dlg.some((t) => /gamma/.test(t)), 'Recover your work is offered for the edited file', JSON.stringify(dlg));
    const k = await card(p);
    console.log('   card with the offer:', JSON.stringify(k && k.last));
    ok(k && k.last && k.last.items.length === 1 && /alpha/.test(k.last.items[0]), 'Last session lists only the file not offered there', JSON.stringify(k && k.last));
    await p.close(); await sleep(500);
  }
  // ---- Goal 6: the setting
  const sp = await fresh();
  const setting = await sp.evaluate(() => { const i = document.querySelector('input[name="reopen"]'); return i ? { type: i.type, checked: i.checked, label: i.closest('label')?.textContent.trim(), hint: [...document.querySelectorAll('[data-reopen-hint]')].map((p) => (p.hidden ? '(hidden) ' : '') + p.textContent.slice(0, 60)) } : null; });
  console.log('   setting:', JSON.stringify(setting));
  ok(setting && setting.type === 'checkbox' && !setting.checked && /At start: reopen the last session/.test(setting.label), 'Settings has the checkbox, off');
  await sp.evaluate(() => { const i = document.querySelector('input[name="reopen"]'); i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  ok(await sp.evaluate(() => JSON.parse(localStorage.getItem('cc-settings-global') || '{}').reopen === true), 'the shared settings entry keeps it');
  await sp.evaluate(() => { const i = document.querySelector('input[name="reopen"]'); i.checked = false; i.dispatchEvent(new Event('change', { bubbles: true })); });
} finally {
  await browser.close();
}
const real = problems.filter((p) => !/429/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
