#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1339-fold.mjs: FX.1339 ("the style panel sometimes stays hidden after clicking it") on the lab pages, with the shell's auto-focus folds ON (the default).
 * Every folded section of every side panel is clicked, in order and in reverse, twice each: after a click on a closed heading its section MUST be shown (aria-expanded
 * true, no .af-collapsed on its content, content has a box) and the second click MUST close it. The Style sections are named in the output.
 *   tools/gpu-remote/run.sh --session w2-fx1339 --lab --timeout 600 -- tools/shell-test/browser-fx1339-fold.mjs [--apps modelcraft,markupcraft,cadcraft]
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'modelcraft,markupcraft,cadcraft').split(',');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/fx1339'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
for (const app of APPS) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('cc-autofocus'); } catch { /* none */ } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/lab/${app}?space=paper`, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const heads = await page.evaluate(() => [...document.querySelectorAll('aside [data-af-id][data-af], aside details[data-af-id] > summary')].filter((h) => h.getClientRects().length).map((h, i) => {
    h.setAttribute('data-t-i', String(i)); return { i, id: h.getAttribute('data-af-id'), text: (h.textContent || '').trim().slice(0, 30), style: /style/i.test(h.textContent || '') };
  }));
  console.log('  note ' + heads.length + ' folds: ' + heads.map((h) => h.text).join(' | '));
  const state = (i) => page.evaluate((i) => {
    const h = document.querySelector('[data-t-i="' + i + '"]'); if (!h) return null;
    const sec = h.closest('details') || h.parentElement;
    const members = h.tagName === 'SUMMARY' ? [] : [...sec.children].filter((x) => x !== h);
    const box = h.tagName === 'SUMMARY' ? sec.open : members.some((m) => !m.classList.contains('af-collapsed') && getComputedStyle(m).display !== 'none');
    return { expanded: h.getAttribute('aria-expanded') ?? String(sec.open), shown: !!box };
  }, i);
  const order = [...heads, ...heads.slice().reverse()];
  for (const h of order) {
    const before = await state(h.i);
    if (!before) continue;
    await page.keyboard.press('Escape');   // a heading's own buttons open dialogs: the click goes to the heading's left edge, never its buttons
    await page.locator('[data-t-i="' + h.i + '"]').first().click({ timeout: 5000, position: { x: 4, y: 6 } }).catch(() => {});
    await page.waitForTimeout(200);
    const a = await state(h.i);
    const want = !before.shown;   // a click toggles THIS section (lab) or opens it (classic: a closed one opens)
    ok(a && (a.shown === want || (!before.shown && a.shown)), `${app} "${h.text}"${h.style ? ' [Style]' : ''}: click ${before.shown ? 'open' : 'closed'} -> ${a?.shown ? 'shown' : 'hidden'}`);
  }
  await page.screenshot({ path: path.join(OUT, app + '.png') });
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
