#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** Alias editor: Import takes a plain list of short names too (made-up lists, not a file from another program).
 *  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session aliaslist --lab --timeout 600 -- tools/cadcraft-test/browser-cad-aliaslist-1215.mjs */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
fs.mkdirSync('tmp/shots/aliaslist', { recursive: true });
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([...labCookie(), { name: 'cc_lang', value: 'en', domain: 'getcadcraft.com', path: '/', secure: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('cadcraft.aliases'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(800);
  console.log(await machine(page));
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const openEd = async () => { await page.keyboard.press('Escape'); await page.fill('[data-cmd-input]', ''); await page.click('[data-cmd-input]'); await page.keyboard.type('ALIASEDIT'); await page.keyboard.press('Enter'); await page.waitForSelector('[data-alias-text]', { timeout: 10000 }); };
  const importFile = async (name, text) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.cc-aliases button:has-text("Import")')]);
    await fc.setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.waitForTimeout(500);
  };
  const errs = () => page.$$eval('[data-alias-errors] li', (l) => l.map((x) => x.textContent));
  console.log('== 1: a made-up list');
  await openEd();
  const btn = await page.textContent('.cc-aliases button:has-text("Import")');
  ok(/text list/.test(btn), 'the import button says a text list is accepted', btn);
  ok(/plain text list/.test(await page.textContent('.cc-al-body .cc-note')), 'the note says so too');
  await importFile('list.txt', 'C _Circle\nL !_Line\nQQ _NoSuchThing\nRR _AlsoNotThere\nLC _Line _Circle\n');
  const val = await page.inputValue('[data-alias-text]');
  console.log(val);
  ok(/^C, \*Circle$/m.test(val) && /^L, \*Line$/m.test(val) && /^; LC _Line _Circle/m.test(val), 'alias lines shown, the macro kept as a comment', val);
  const e = await errs(); console.log(e);
  ok(e.length === 2 && /3/.test(e[0]) && /4/.test(e[1]), 'two refusals with line numbers 3 and 4', JSON.stringify(e));
  await page.screenshot({ path: 'tmp/shots/aliaslist/imported.png' });
  console.log('== 2: save, type L');
  await page.fill('[data-alias-text]', val.replace(/^C, .*$/m, 'C, *Circle').replace(/^QQ.*\n/m, '').replace(/^RR.*\n/m, ''));
  await page.click('[data-alias-save]');
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  for (const [w, cmd] of [['L', 'LINE'], ['C', 'CIRCLE']]) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.fill('[data-cmd-input]', ''); await page.click('[data-cmd-input]');
    await page.keyboard.type(w); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.cadcraft.engine.running || null) === cmd, w + ' starts ' + cmd);
  }
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  console.log('== 3: a .pgp import as before');
  await openEd();
  await importFile('mine.pgp', 'XL, *LINE\nbad line\nYY, *NOSUCHCOMMAND\n');
  const v3 = await page.inputValue('[data-alias-text]');
  ok(v3 === 'XL, *LINE\nbad line\nYY, *NOSUCHCOMMAND\n', 'the .pgp text is shown unchanged', JSON.stringify(v3));
  const e3 = await errs(); console.log(e3);
  ok(e3.length === 2 && /2/.test(e3[0]) && /3/.test(e3[1]), 'bad line (2) and unknown command (3) are errors', JSON.stringify(e3));
} catch (err) { ok(false, 'run failed', err.message); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
