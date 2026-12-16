/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-map-under-menu.mjs — "Map under the model" (roadmap MW.534) is reached the way a person reaches it, with real clicks and
 * keys only: the Edit group's More menu in the toolbar, and the command search (Ctrl+K) in the paper layout where the toolbar is
 * not on screen. No tile server is asked: the dialog is opened and closed.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw534 --lab --timeout 300 -- tools/modelcraft-test/browser-map-under-menu.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE, remote } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/map-under-menu');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });

async function open(url) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(BASE + url, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  return { ctx, page, problems };
}
const dialog = (page) => page.waitForSelector('[data-mapunder-dialog][open]', { timeout: 30000 }).then(() => true, () => false);
/** By the toolbar when it is on screen, else by the command search. */
async function reach(page, name) {
  const summary = page.locator('[data-edit-menu] > summary');
  const toolbar = await summary.isVisible();
  console.log(`  note ${name}: the toolbar's Edit › More is ${toolbar ? 'on screen' : 'not on screen'}`);
  if (toolbar) {
    await summary.click();
    const item = page.locator('[data-edit-menu] [data-act="map-under"]');
    await item.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, name + '-menu.png') });
    ok(await item.isVisible(), `${name}: Edit › More lists "${(await item.textContent()).trim()}"`);
    await item.click();
    ok(await dialog(page), `${name}: a click on it opens the dialog`);
    await page.screenshot({ path: path.join(OUT, name + '-dialog.png') });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-mapunder-dialog][open]'), null, { timeout: 10000 }).catch(() => {});
  }
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(500);
  await page.keyboard.type('map under');
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, name + '-search.png') });
  await page.keyboard.press('Enter');
  ok(await dialog(page), `${name}: Ctrl+K, "map under", Enter opens the dialog`);
}

try {
  for (const [name, url] of [['plain', '/lab/modelcraft'], ['paper', '/lab/modelcraft?space=paper']]) {
    const { ctx, page, problems } = await open(url);
    if (name === 'plain') console.log('  ' + await machine(page));
    await reach(page, name);
    ok(problems.length === 0, `${name}: no page error` + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed (${remote ? 'workstation' : 'here'})`);
process.exit(fail ? 1 : 0);
