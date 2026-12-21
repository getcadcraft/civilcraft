#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-trustedfolders.mjs — trusted folders in the lab (MW.1185): Options list, scripts of a support folder, a palette file.
 * Run on the workstation:  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/cadcraft-test/browser-trustedfolders.mjs
 * The folders live in the browser's own file system (OPFS); showDirectoryPicker / showOpenFilePicker are handed those handles.
 * Work/ holds set.ccsheets; Work/trust/a.lsp, Work/trust/deep/b.lsp, Work/trust2/c.lsp, Work/trust/tools.cctoolpalette.
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1500 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const hist = () => page.textContent('[data-history]').catch(() => '');
// the Sheet set section sits behind the left panel's "Drawing" tab when a workspace with palettes is on
const panel = async () => { if (!(await page.isVisible('#cc-ss-head'))) await page.click('[data-ws-rail="panel"] >> visible=true', { timeout: 5000 }).catch(() => {}); };
const menu = async (key) => { await panel(); await page.click('[data-sheetset-menu] > summary'); await page.click('[data-sheetset-menu] [data-ss="' + key + '"]'); };
const askOpen = () => page.isVisible('.cc-ask[open]');
const PAL = JSON.stringify({ format: 'cadcraft-toolpalettes', version: 1, tabs: [{ id: 'tp1', name: 'Trusted tools', tools: [{ id: 'tl1', kind: 'command', name: 'Say hi', macro: 'CIRCLE 0,0 5 ' }] }] });
const setSupport = async (p) => {
  await page.evaluate(async (p) => {
    const w = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Work')).getFileHandle('set.ccsheets', { create: true })).createWritable();
    await w.write(JSON.stringify({ format: 'cadcraft-sheetset', version: 1, name: 'T', properties: {}, layoutNames: 'number-title', sheets: [], subsets: [], supportFolder: p })); await w.close();
  }, p);
};
try {
  await page.goto(BASE + '/lab/cadcraft?space=model', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.sheetSet && !!window.cadcraft.host.supportFolder && !!window.cadcraft.host.trustedFolders);
  for (const name of ['No thanks', "Don't show this again"]) { const b = page.getByText(name, { exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.keyboard.press('Escape');
  await panel();
  if (!(await page.isVisible('[data-sheetset-empty]'))) await page.click('#cc-ss-head');
  await page.evaluate(async (PAL) => {
    try { localStorage.removeItem('cadcraft.support.scripts'); } catch {}
    const root = await navigator.storage.getDirectory();
    try { await root.removeEntry('Work', { recursive: true }); } catch {}
    const mk = async (d, n) => d.getDirectoryHandle(n, { create: true });
    const put = async (d, n, s) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(s); await w.close(); };
    const work = await mk(root, 'Work'), trust = await mk(work, 'trust'), deep = await mk(trust, 'deep'), t2 = await mk(work, 'trust2');
    await put(trust, 'a.lsp', '(princ "trust-a-ran")\n'); await put(deep, 'b.lsp', '(princ "trust-b-ran")\n'); await put(t2, 'c.lsp', '(princ "trust-c-ran")\n'); await put(trust, 'tools.cctoolpalette', PAL);
    window.__work = work; window.__trust = trust;
    window.showDirectoryPicker = async (o) => (o && o.id === 'cadcraft-trust' ? trust : work);
    window.showOpenFilePicker = async () => [await trust.getFileHandle('tools.cctoolpalette')];
    // the store is kept across runs: start empty
    for (const e of window.cadcraft.host.trustedFolders.list()) await window.cadcraft.host.trustedFolders.remove(e.id);
  }, PAL);
  await setSupport('trust');

  console.log('\n== 1. Options: Trusted folders');
  await page.evaluate(() => document.querySelector('[data-settings-open]').click());
  await page.waitForSelector('dialog[data-app-settings][open]');
  const tab = await page.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (tab) await tab.click();
  const navs = await page.$$eval('dialog[data-app-settings] .shell-sec-nav button', (bs) => bs.map((b) => b.textContent.trim()));
  console.log('  nav: ' + navs.join(' | '));
  const files = navs.find((n) => /^trusted folders/i.test(n));
  if (files) await page.click('dialog[data-app-settings] .shell-sec-nav button:text-is("' + files + '") >> visible=true');
  await page.waitForSelector('[data-cc-trust-set]', { state: 'visible', timeout: 8000 }).catch(() => {});
  const sec = '[data-cc-trust-set]';
  ok(/trusted folder/i.test(await page.textContent(sec)) && /without asking/i.test(await page.textContent(sec)), 'the section says what a trusted folder is');
  ok(await page.isVisible(sec + ' [data-trust-empty]'), 'the list starts empty');
  await page.click(sec + ' [data-trust-add]');
  await page.waitForSelector(sec + ' [data-trust-row]');
  ok(/trust/.test(await page.textContent(sec + ' [data-trust-name]')) && (await page.inputValue(sec + ' [data-trust-deep]')) === 'one', 'Add a folder: the row shows the name and starts at "This folder only"');
  await page.screenshot({ path: 'tmp/trust-options.png' });
  await page.click(sec + ' [data-trust-add]');
  await page.waitForTimeout(300);
  ok((await page.$$(sec + ' [data-trust-row]')).length === 1, 'the same folder is not added twice');
  await page.keyboard.press('Escape');

  console.log('\n== 2. support folder trust/ with the entry: no question');
  await menu('open');
  await page.waitForFunction(() => !!window.cadcraft.host.sheetSet.state.set);
  await menu('supportreload');
  await page.waitForFunction(() => /trust-a-ran/.test(document.querySelector('[data-history]').textContent), null, { timeout: 15000 }).catch(() => {});
  let h = await hist();
  ok(!(await askOpen()) && /trust-a-ran/.test(h), 'a.lsp ran with no question');
  ok(/without asking: the folder trust is trusted/.test(h), 'the history line says they ran because the folder is trusted', h.slice(-400));

  console.log('\n== 3. entry removed: the question, with Trust this folder');
  await page.evaluate(async () => { for (const e of window.cadcraft.host.trustedFolders.list()) await window.cadcraft.host.trustedFolders.remove(e.id); });
  await page.evaluate(() => { window.__before = document.querySelector('[data-history]').textContent.length; });
  await menu('supportreload');
  await page.waitForSelector('.cc-ask[open] button[data-key="trust"]', { timeout: 10000 });
  ok(true, 'asked as before, with a fourth answer Trust this folder');
  await page.screenshot({ path: 'tmp/trust-ask.png' });
  await page.click('.cc-ask[open] button[data-key="trust"]');
  await page.waitForFunction(() => window.cadcraft.host.trustedFolders.list().length === 1);
  await page.waitForFunction((n) => document.querySelector('[data-history]').textContent.length > n && /trust-a-ran/.test(document.querySelector('[data-history]').textContent.slice(n)), await page.evaluate(() => window.__before), { timeout: 10000 }).catch(() => {});
  ok(/trust-a-ran/.test((await hist()).slice(await page.evaluate(() => window.__before))) && (await page.evaluate(() => window.cadcraft.host.trustedFolders.list()[0].deep)) === false, 'Trust this folder adds the entry (this folder only) and runs the files');
  await page.waitForTimeout(500);
  await menu('supportreload');
  await page.waitForTimeout(800);
  ok(!(await askOpen()), 'a second load is not asked');

  console.log('\n== 4. support folder trust/deep: asked while "this folder only", not asked with "every folder inside it"');
  await setSupport('trust/deep');
  await menu('open');
  await page.waitForFunction(() => window.cadcraft.host.sheetSet.state.set?.supportFolder === 'trust/deep');
  await menu('supportreload');
  await page.waitForSelector('.cc-ask[open] button[data-key="later"]', { timeout: 10000 });
  ok(true, 'trust/deep asks while the entry is this folder only');
  await page.click('.cc-ask[open] button[data-key="later"]');
  await page.waitForTimeout(500);
  await page.evaluate(async () => { const tf = window.cadcraft.host.trustedFolders; await tf.setDeep(tf.list()[0].id, true); });
  await menu('supportreload');
  await page.waitForFunction(() => /trust-b-ran/.test(document.querySelector('[data-history]').textContent), null, { timeout: 10000 }).catch(() => {});
  ok(!(await askOpen()) && /trust-b-ran/.test(await hist()), 'with "every folder inside it" b.lsp runs with no question');
  await setSupport('../trust2');   // a sibling that starts with the same letters is refused as a path, so test the relation directly
  const sib = await page.evaluate(async () => {
    const tf = window.cadcraft.host.trustedFolders;
    return !!(await tf.trustedFolder({ handle: window.__work }, 'trust2'));
  });
  ok(sib === false, 'trust2/ does not pass as inside trust/');

  console.log('\n== 5. tool palette file');
  const clearPal = () => page.evaluate(() => { window.cadcraft.host.toolPalettes.data().tabs = []; });
  const hi = () => page.evaluate(() => window.cadcraft.host.toolPalettes.data().tabs.flatMap((t) => t.tools).find((x) => x.name === 'Say hi') || null);
  // first from a place that is not trusted, so the tool asks; then the trusted file, merged over it, stops the question
  await clearPal();
  const text = await page.evaluate(async () => (await (await window.__trust.getFileHandle('tools.cctoolpalette')).getFile()).text());
  await page.evaluate(async (text) => { await window.cadcraft.host.toolPalettes.importText(text, 'other.cctoolpalette'); }, text);
  ok(!!(await hi())?.ask, 'the same file from another place (not as a trusted file): the question stays');
  await page.evaluate((text) => { window.cadcraft.host.toolPalettes.mergeText(text, { trusted: true }); }, text);
  ok(!(await hi())?.ask, 'loaded again from a trusted folder: the tool that was there stops asking');
  await clearPal();
  await page.evaluate(() => window.cadcraft.host.toolPalettes.show());
  await panel();
  await page.waitForSelector('[data-tp-import]', { state: 'visible' });
  await page.click('[data-tp-import]');
  await page.waitForFunction(() => window.cadcraft.host.toolPalettes.data().tabs.some((t) => t.tools.some((x) => x.name === 'Say hi')), null, { timeout: 10000 });
  ok((await page.evaluate(() => window.cadcraft.host.trustedFolders.list().length)) >= 1 && !(await hi())?.ask, 'Import of a palette file in the trusted folder: its command tool carries no question');
  const circles = () => page.evaluate(() => [...(window.cadcraft.doc.entities || window.cadcraft.doc.layout.entities).values()].filter((e) => e.type === 'circle').length);
  const before = await circles();
  await page.click('[data-tp-tool="Say hi"]');
  await page.waitForTimeout(1000);
  ok(!(await askOpen()) && (await circles()) === before + 1, 'the first click runs it with no question (a circle is drawn)', String(await circles()));
  await page.screenshot({ path: 'tmp/trust-palette.png' });
  await clearPal();

  console.log('\n== 6. the list stays after a reload');
  await page.evaluate(async () => { await window.cadcraft.host.trustedFolders.add(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.host?.trustedFolders);
  await page.evaluate(() => window.cadcraft.host.trustedFolders.ready);
  ok((await page.evaluate(() => window.cadcraft.host.trustedFolders.list().length)) === 1, 'after a reload the list is still there');

  console.log('\n== 7. no folder picker: said in words; the Support folder section beside it keeps its controls');
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await p2.addInitScript(() => { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; });
  await p2.goto(BASE + '/lab/cadcraft?space=model', { waitUntil: 'networkidle' });
  await p2.waitForFunction(() => !!window.cadcraft?.host?.trustedFolders);
  await p2.evaluate(() => document.querySelector('[data-settings-open]').click());
  await p2.waitForSelector('dialog[data-app-settings][open]');
  const t2 = await p2.$('dialog[data-app-settings] [data-settings-tab="app"]'); if (t2) await t2.click();
  await p2.click('dialog[data-app-settings] .shell-sec-nav button:text-is("Trusted folders") >> visible=true');
  await p2.waitForSelector('[data-trust-unavailable]', { state: 'visible', timeout: 8000 });
  ok(/Chrome, Edge or Studio/.test(await p2.textContent('[data-trust-unavailable]')) && (await p2.isDisabled('[data-trust-add]')), 'without a folder picker the section says it needs Chrome, Edge or Studio');
  await p2.screenshot({ path: 'tmp/trust-nopicker.png' });
  await p2.click('dialog[data-app-settings] .shell-sec-nav button:text-is("Support folder") >> visible=true');
  await p2.waitForTimeout(300);
  const sup = await p2.evaluate(() => { const b = [...document.querySelectorAll('dialog[data-app-settings] fieldset')].filter((f) => f.getClientRects().length); return b.map((f) => f.textContent.replace(/\s+/g, ' ').trim().slice(0, 200) + ' [buttons ' + [...f.querySelectorAll('button')].filter((x) => x.getClientRects().length).map((x) => x.textContent.trim()).join(', ') + ']'); });
  console.log('  support section: ' + sup.join(' || '));
  ok(sup.some((x) => /support folder/i.test(x) && /\[buttons .+\]/.test(x)), 'the Support folder section still shows its control');
  await p2.screenshot({ path: 'tmp/trust-support.png' });
  await p2.close();
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  ok(false, 'browser run', err.stack || err.message);
  await page.screenshot({ path: 'tmp/trust-error.png' }).catch(() => {});
} finally {
  await page.evaluate(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('Work', { recursive: true }); const tf = window.cadcraft.host.trustedFolders; for (const e of tf.list()) await tf.remove(e.id); localStorage.removeItem('cadcraft.support.scripts'); } catch {} }).catch(() => {});
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
