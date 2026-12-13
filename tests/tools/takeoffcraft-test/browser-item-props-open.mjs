#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-item-props-open.mjs — FX.727 (s-2340): the selected item's properties are not folded shut. The right panel's Item, Note and Mark
 * sections are data-af-free: open from the start, never shut by another section opening, folded only by their own heading.
 * Run as root (session minted by admin.php):  node tools/takeoffcraft-test/browser-item-props-open.mjs [--out dir]
 * Three visits to the lab build: a first visit; the one-open rule of released builds (body class shell-lab taken off) with the old
 * saved "closed" state a 0.12 visitor has; and Auto-focus panel switched off.
 */
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PLAN = path.join(ROOT, 'fixtures/pdf/kitchen-plan-sheet.pdf');
const oi = process.argv.indexOf('--out'), OUT = oi > 0 ? process.argv[oi + 1] : null;
if (OUT) fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const { chromium } = await import('playwright-core');
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const exe = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))
  .map((d) => path.join(cache, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
const admin = (...a) => execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/takeoffcraft-test/admin.php'), ...a], { encoding: 'utf8' });
const S = JSON.parse(admin('session', 'main'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

async function visit(name, { ls = {}, released = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 960 } });
  await ctx.addInitScript(([ls, released]) => {
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
    if (released) { const off = () => { if (document.body && document.body.classList.contains('shell-lab')) document.body.classList.remove('shell-lab'); }; document.addEventListener('DOMContentLoaded', off); setInterval(off, 50); }
  }, [ls, released]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push(name + ' console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => problems.push(name + ' pageerror: ' + e.message));
  await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.goto('https://getcadcraft.com/lab/takeoffcraft?space=paper');
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 30000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForFunction(() => !document.querySelector('[data-autosave-dialog]')); }
  await page.setInputFiles('[data-file-pdf]', PLAN);
  await page.waitForFunction(() => window.takeoffcraft.sheets().length === 1 && window.takeoffcraft.rendered() > 0, null, { timeout: 30000 });
  await page.evaluate(() => { const m = window.takeoffcraft.model; for (const [n, ty] of [['Inner wall 100', 'linear'], ['Floor parquet', 'area'], ['Corner bead', 'count']]) m.addItem({ name: n, type: ty }); });
  await page.waitForTimeout(400);
  const st = () => page.evaluate(() => {
    const h = (sel) => { const n = document.querySelector(sel); return n ? Math.round(n.getBoundingClientRect().height) : -1; };
    return { title: document.querySelector('[data-item-h]')?.textContent.trim() || '', props: h('[data-item-props]'), rows: document.querySelectorAll('[data-item-props] [data-pg-row], [data-item-props] input').length,
      list: h('.tc-right [data-items]'), head: document.querySelector('[data-item-h]')?.getAttribute('data-af') || '' };
  });
  const click = async (text) => { await page.click('.tc-right >> text=' + text); await page.waitForTimeout(450); };
  return { page, ctx, st, click };
}

try {
  console.log('\n== a first visit');
  let v = await visit('first');
  await v.click('Inner wall 100');
  let s = await v.st();
  ok(/Inner wall 100/.test(s.title) && s.props > 100 && s.rows >= 6, 'clicking an item in the list shows its properties, open', JSON.stringify(s));
  ok(s.list > 0, 'the Items list stays open beside them', JSON.stringify(s));
  if (OUT) await v.page.screenshot({ path: path.join(OUT, 'first-visit.png') });
  await v.click('Floor parquet');
  s = await v.st();
  ok(/Floor parquet/.test(s.title) && s.props > 100, 'clicking another item shows that one', JSON.stringify(s));
  await v.page.click('[data-item-h]'); await v.page.waitForTimeout(300);
  ok((await v.st()).props === 0, 'the Item heading still folds it');
  await v.click('Corner bead');
  ok((await v.st()).props === 0, 'and it stays folded while the person left it so');
  await v.page.click('[data-item-h]'); await v.page.waitForTimeout(300);
  ok((await v.st()).props > 100, 'the heading opens it again');
  await v.ctx.close();

  console.log('\n== the one-open rule of a released build, with the old "closed" state saved');
  v = await visit('released', { released: true, ls: { 'cc-autofocus-state': JSON.stringify({ 'auto-takeoffcraft-right/item-sec': false, 'auto-takeoffcraft-right/items': true }) } });
  ok(await v.page.evaluate(() => !document.body.classList.contains('shell-lab')), '(the page runs without the lab rule)');
  await v.click('Inner wall 100');
  s = await v.st();
  ok(/Inner wall 100/.test(s.title) && s.props > 100, 'the item\'s properties are open although 0.12 had saved them closed', JSON.stringify(s));
  ok(s.list > 0, 'the Items list is still open: the item did not shut it', JSON.stringify(s));
  const itemsHead = '.tc-right [data-af][data-af-id="items"]';
  await v.page.click(itemsHead, { position: { x: 30, y: 10 } }); await v.page.waitForTimeout(350);
  s = await v.st();
  ok(s.list <= 0 && s.props > 100, 'folding the Items list leaves the item\'s properties open', JSON.stringify(s));
  await v.page.click(itemsHead, { position: { x: 30, y: 10 } }); await v.page.waitForTimeout(350);
  s = await v.st();
  ok(s.list > 0 && s.props > 100, 'opening the Items list again (the one-open rule shuts the other sections) does not shut the item\'s properties', JSON.stringify(s));
  if (OUT) await v.page.screenshot({ path: path.join(OUT, 'released-rule.png') });
  await v.ctx.close();

  console.log('\n== Auto-focus panel switched off');
  v = await visit('off', { ls: { 'cc-autofocus': 'off' } });
  await v.click('Inner wall 100');
  s = await v.st();
  ok(s.props > 100 && s.head === '', 'the properties show and nothing folds', JSON.stringify(s));
  await v.ctx.close();

  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
