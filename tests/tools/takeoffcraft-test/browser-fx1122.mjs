#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1122.mjs — TakeoffCraft FX.1122 / FX.1123 / FX.1124 in the real page (/lab/takeoffcraft), run as root:
 *   1122  opening a DWG changes nothing: no "Unsaved takeoff" question when its takeoff is opened next
 *   1124  Count blocks leaves out a symbol drawn in the drawing's legend
 *   1123  Quantity changes is a panel beside the drawing, not a modal dialog over it (added with its fix)
 *   node tools/takeoffcraft-test/browser-fx1122.mjs [--out dir]
 */
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(ROOT, 'tmp/shots/takeoffcraft-fx1122'));
fs.mkdirSync(OUT, { recursive: true });
const DWG = path.join(ROOT, 'fixtures/showcase/cadcraft-substation-rev-C.dwg');
const TK = path.join(ROOT, 'fixtures/showcase/takeoffcraft-substation-rev-C.takeoffcraft');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const exe = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))
  .map((d) => path.join(cache, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
const admin = (...a) => execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/takeoffcraft-test/admin.php'), ...a], { encoding: 'utf8' });
const S = JSON.parse(admin('session', 'fx1122'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await ctx.addCookies([{ name: S.name, value: S.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await page.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await page.goto('https://getcadcraft.com/lab/takeoffcraft?space=paper');
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 20000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForFunction(() => !document.querySelector('[data-autosave-dialog]')); }
  const T = (fn, a) => page.evaluate(fn, a);

  console.log('== FX.1122: open the DWG');
  await page.setInputFiles('[data-file-pdf]', [DWG]);
  await page.waitForFunction(() => window.takeoffcraft.files.length >= 1, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  ok(await T(() => window.takeoffcraft.model.dirty) === false, 'a freshly opened DWG is not an unsaved takeoff', await T(() => ({ dirty: window.takeoffcraft.model.dirty, undo: window.takeoffcraft.model.undoStack.length })));
  await page.setInputFiles('[data-file-project]', TK);
  await page.waitForTimeout(2500);
  const asked = await page.locator('dialog[open]', { hasText: /Unsaved takeoff/ }).count();
  ok(asked === 0, 'opening its takeoff asks nothing', asked);
  ok(await T(() => window.takeoffcraft.model.state.marks.length > 0), 'the takeoff opened (marks in it)');
  await page.screenshot({ path: path.join(OUT, 'a-opened.png') });

  console.log('== FX.1123: Quantity changes is a panel beside the drawing');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-act="export-qchanges"]');
  await page.waitForSelector('dialog[open][data-qc-panel]');
  const pbox = await T(() => { const d = document.querySelector('dialog[data-qc-panel]'); const r = d.getBoundingClientRect(); const st = document.querySelector('.tc-stage, [data-stage], main') ; const sr = (document.querySelector('[data-stage], .tc-stage') || document.body).getBoundingClientRect(); return { modal: d.matches(':modal'), x: r.x, y: r.y, w: r.width, h: r.height, stage: { x: sr.x, y: sr.y, w: sr.width, h: sr.height } }; });
  ok(pbox.modal === false, 'it is not a modal dialog', pbox);
  const midHit = await T((b) => { const el = document.elementFromPoint(b.stage.x + b.stage.w * 0.4, b.stage.y + b.stage.h * 0.5); return !!el?.closest('dialog[data-qc-panel]'); }, pbox);
  ok(midHit === false, 'the middle of the drawing area is not under it', pbox);
  await page.screenshot({ path: path.join(OUT, 'b-qchanges-panel.png') });
  const before = pbox.x;
  const hb = await page.locator('dialog[data-qc-panel] .tc-qc-drag').boundingBox();
  await page.mouse.move(hb.x + 40, hb.y + 10); await page.mouse.down(); await page.mouse.move(hb.x - 260, hb.y - 120, { steps: 6 }); await page.mouse.up();
  const after = await T(() => document.querySelector('dialog[data-qc-panel]').getBoundingClientRect().x);
  ok(after < before - 150, 'it can be dragged aside by its title', { before, after });
  const sheetBtn = page.locator('[data-sheet]').first();
  await sheetBtn.click({ timeout: 5000 });
  ok(await page.locator('dialog[open][data-qc-panel]').count() === 1, 'the drawing can be used while it is open (a sheet clicked, panel still there)');
  await page.click('dialog[data-qc-panel] [aria-label="Close"]'); await page.waitForTimeout(200);
  ok(await page.locator('dialog[open][data-qc-panel]').count() === 0, 'its close button closes it');

  console.log('== FX.1124: Count blocks leaves out the legend symbol');
  await page.click('[data-act="cad-count"]');
  await page.waitForSelector('.tc-cc');
  await page.fill('.tc-cc-search', 'TRF');
  await page.click('.tc-cc-list li:first-child input');
  await page.waitForTimeout(500);
  const resTxt = await T(() => document.querySelector('.tc-cc').textContent);
  ok(/Found 2\b|2 found|2 block/i.test(resTxt) || /\b2\b/.test((resTxt.match(/Found[^.]*\./) || [''])[0]), 'the count reads 2 transformers', resTxt.slice(-300));
  ok(/legend left out/.test(resTxt), 'it says a legend symbol was left out', resTxt.slice(-300));
  await page.screenshot({ path: path.join(OUT, 'c-count.png') });
  await page.click('dialog[open] [data-key="cancel"]');
  console.log('== FX.1125: Accept all');
  // marks made by counting from the drawing arrive unchecked: count the 8 disconnector groups' symbol, then accept them all
  await page.click('[data-act="cad-count"]');
  await page.waitForSelector('.tc-cc');
  await page.fill('.tc-cc-search', 'DS3');
  await page.click('.tc-cc-list li:first-child input');
  await page.waitForTimeout(400);
  await page.click('dialog[open] [data-key="ok"]');
  await page.waitForTimeout(1200);
  const n0 = await T(() => window.takeoffcraft.model.state.marks.filter((m) => m.flag || !window.takeoffcraft.model.isSeen(m)).length);
  ok(n0 > 20, 'a fresh count leaves many marks to check', n0);
  await page.waitForSelector('[data-act="accept-all"]:not([hidden])');
  await page.click('[data-act="accept-all"]');
  await page.waitForSelector('dialog[open] [data-key="ok"]');
  ok(/Accept \d[\d,]* marks/.test(await page.textContent('dialog[open] [data-key="ok"]')), 'it asks once and says how many');
  await page.click('dialog[open] [data-key="ok"]');
  await page.waitForTimeout(800);
  const n1 = await T(() => window.takeoffcraft.model.state.marks.filter((m) => m.flag || !window.takeoffcraft.model.isSeen(m)).length);
  ok(n1 === 0, 'no mark is to check afterwards', n1);
  ok(await page.locator('[data-act="next-flag"]').isHidden() && await page.locator('[data-act="accept-all"]').isHidden(), 'the to-check count and Accept all go away');
  await T(() => window.takeoffcraft.model.undo());
  await page.waitForTimeout(500);
  const n2 = await T(() => window.takeoffcraft.model.state.marks.filter((m) => m.flag || !window.takeoffcraft.model.isSeen(m)).length);
  ok(n2 === n0, 'one Undo brings them all back', { n0, n2 });
  await page.screenshot({ path: path.join(OUT, 'd-accept-all.png') });
  ok(problems.length === 0, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); }
finally { await browser.close(); try { admin('down', 'fx1122'); } catch { /* */ } }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
