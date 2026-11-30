#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-paramblock.mjs — parametric blocks in BimCraft (0.12 PB.2), in the lab, headless.
 *   node tools/bimcraft-test/browser-paramblock.mjs [--shots <dir>]
 * Run as root: signs in with the MarkupCraft test admin (tools/markupcraft-test/admin.php up|down, disabled again at the end) and drives
 * the cached Playwright Chromium. Opens Ifc4_SampleHouse.ifc, finds "Parametric table" in the Library (live API), sets its sizes in the
 * Sizes form (a number, a value held to its step, the reset), places it by typed X,Y and reads the placed element's properties; then a
 * block with a size table and one with states. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const IFC = '/var/www/CADCRAFT/testfiles/samples/Ifc4_SampleHouse.ifc';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/markupcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* another origin */ } });
const problems = [];
const throttled = new Set();   // pretest-12
/** A fresh page of the app (the Library panel keeps the items it has fetched for as long as a page lives). */
const newPage = async () => {
  const p = await ctx.newPage();
  p.setDefaultTimeout(30000);
  p.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  // pretest-12: a 429 on the shared test admin's background Library connect (connect-auto, 30 an hour) or the hardware report is the harness, not the page
  p.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
  p.on('pageerror', (e) => { problems.push('pageerror: ' + e.message); if (process.env.PB_STACK) console.log('  [pageerror] ' + String(e.stack || '').split('\n').slice(0, 8).join(' <- ')); });
  return p;
};
let page = await newPage();
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const detailText = () => page.textContent('.bc-lib-detail');
/** Search the Library for `q` and open the card named `name`. */
async function openItem(q, name) {
  await page.click('[data-rtab="library"]');
  if (await page.$('.bc-lib-detail')) await page.click('.bc-lib-detail .bc-linkbtn >> nth=0');
  await page.click('.bc-lib-src:text-is("Library")');
  await page.waitForSelector('.bc-lib-search');
  await page.fill('.bc-lib-search', q);
  await page.press('.bc-lib-search', 'Enter');
  await page.waitForSelector(`.bc-lib-card:has-text("${name}")`, { timeout: 20000 });
  await page.click(`.bc-lib-card:has-text("${name}")`);
  await page.waitForSelector('[data-lib-pb-form]', { timeout: 20000 });
}
const setNum = async (name, v) => { await page.fill(`[data-lib-pb="${name}"]`, String(v)); await page.press(`[data-lib-pb="${name}"]`, 'Tab'); await page.waitForTimeout(250); };
const numOf = (name) => page.inputValue(`[data-lib-pb="${name}"]`);

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', IFC);
  await waitStatus(/^Opened /);

  console.log('== A table: sizes before placing');
  await openItem('Parametric table', 'Parametric table, rectangular');
  ok(await numOf('Width') === '1500' && await numOf('Depth') === '750', 'the Sizes form shows Width 1500 and Depth 750');
  ok(/1500 mm/.test(await detailText()) && /750 mm/.test(await detailText()), 'the detail lists the size it will be placed at');
  await setNum('Width', 2400);
  ok(await numOf('Width') === '2400' && /2400 mm/.test(await detailText()), 'typing 2400 draws the detail again at 2400 wide');
  await setNum('Depth', 917);
  ok(await numOf('Depth') === '900', 'a depth off the 50 step is held to the nearest step (900)');
  const img1 = await page.getAttribute('.bc-lib-bigprev img', 'src');
  await shot(page, 'pb-bim-1-sizes');
  ok(await page.isVisible('[data-lib-pb-reset]'), 'a way back to the sizes it came with');
  await page.click('[data-lib-place]');
  await page.fill('[data-place-xy]', '2500, 1500');
  await page.press('[data-place-xy]', 'Enter');
  await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
  await page.keyboard.press('Enter');
  await waitStatus(/^Placed Parametric table, rectangular/);
  const props = await page.textContent('[data-props]');
  ok(/Width 2400, Depth 900/.test(await page.textContent('[data-status]') + props), 'placed as the table at Width 2400, Depth 900 (its name says so)');
  await page.click('[data-rtab="props"]');
  const all = await page.textContent('[data-rpane="props"]');
  ok(/Width=2400/.test(all) || /Width 2400, Depth 900/.test(all), 'the placed element carries the sizes (as a variant of the Library item)');
  await shot(page, 'pb-bim-2-placed');
  // the same sizes are what the model holds: the element's box is 2400 x 900
  const size = await page.evaluate(() => { const t = document.querySelector('[data-rpane="props"]')?.textContent || ''; const w = /Width[^0-9]{0,12}(2[.,]?400|2\.4)/.test(t), d = /Depth[^0-9]{0,12}(900|0\.9)/.test(t); return { w, d }; });
  ok(size.w && size.d, 'Properties give its width 2400 and depth 900');

  console.log('== Reset, a size table, states');
  await openItem('Parametric table', 'Parametric table, rectangular');
  ok(await numOf('Width') === '1500', 'opening the block again starts from the sizes it came with');
  await openItem('Parametric bed', 'Parametric bed');
  ok(await page.inputValue('[data-lib-pb-table="Size"]') === 'Queen', 'the bed opens on its Queen row');
  await page.selectOption('[data-lib-pb-table="Size"]', 'King'); await page.waitForTimeout(300);
  ok(await numOf('Width') === '1930' && await numOf('Length') === '2030', 'choosing King sets 1930 by 2030');
  await setNum('Width', 1800);
  ok(await page.inputValue('[data-lib-pb-table="Size"]') === '', 'a width of its own shows the table as Custom');
  await shot(page, 'pb-bim-3-bed');
  await openItem('Parametric receptacle', 'Parametric receptacle symbol');
  const before = await page.getAttribute('.bc-lib-bigprev img', 'src');
  await page.selectOption('[data-lib-pb-state="Type"]', 'Quadruplex'); await page.waitForTimeout(300);
  ok(await page.getAttribute('.bc-lib-bigprev img', 'src') !== before && before !== img1, 'choosing another state draws another picture');
  await shot(page, 'pb-bim-4-states');

  // PB.1 review follow-up: a label that is centred in its item (dynamic.text, as CadCraft's PBEXPORT writes it) stays centred when the Sizes
  // form changes its words. The Library's table is served here with its label centred; the picture the form draws must hold the text where
  // the lab build's own code puts it with BimCraft's font measure, which is not where an estimated width puts it.
  {
    const it = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/library/dynblocks/items/table-rectangular.item.json'), 'utf8'));
    const F = await import(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/font.js'));
    const w0 = F.advance('1500 x 750') / 1000 * 70 / 0.718;
    it.plan.entities[1] = { ...it.plan.entities[1], x: 750 - w0 / 2, y: 375 - 35 };
    it.dynamic.text = [{ key: 1, x: 750, y: 375, ha: 'center', va: 'middle' }];
    it.dynamic.acts.push({ t: 'move', keys: [1], dx: '(Width - 1500) / 2', dy: '(Depth - 750) / 2' });
    // the published table (its own id in the Library) comes through /library/file/<n>/item.json: that answer is swapped for this copy
    const swap = async (route) => { const res = await route.fetch(); let body = await res.text(); try { const j = JSON.parse(body); if (j.name === it.name) body = JSON.stringify({ ...it, uuid: j.uuid, version: j.version, license: j.license, provenance: j.provenance }); } catch { /* not JSON */ } await route.fulfill({ response: res, body }); };
    await page.close();
    page = await newPage();   // a new page: the panel has not fetched the table yet, so it gets this copy
    await page.route(/\/item\.json/, swap);
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-rtab="library"]');   // the Library needs no model open
    // pretest-12: the first page placed a table and was closed unsaved, so this page (same browser context) offers that autosaved copy in BimCraft's
    // non-modal corner card (recover-offer.js, FX.41; dialog.bc-recover-float, bottom right over the Library list). Press "Later" as a person would.
    await page.waitForSelector('dialog[data-autosave-dialog][open] [data-autosave-later]', { timeout: 8000 }).then(() => page.click('dialog[data-autosave-dialog][open] [data-autosave-later]')).catch(() => { /* no saved copy offered */ });
    await openItem('Parametric table', 'Parametric table, rectangular');
    await setNum('Width', 2400);
    const src = decodeURIComponent((await page.getAttribute('.bc-lib-bigprev img', 'src')).replace(/^data:image\/svg\+xml;charset=utf-8,/, ''));
    const drawn = (src.match(/<text[^>]*>[^<]*<\/text>/g) || []).filter((x) => />2400 x 750</.test(x));
    const want = await page.evaluate(async (item) => {
      const PI = await import('/assets/apps/bimcraft/dev/paramblock-item.js'), L = await import('/assets/apps/bimcraft/dev/libitem.js'), F = await import('/assets/apps/bimcraft/dev/font.js');
      const tw = (s, h, wf) => F.advance(String(s)) / 1000 * h / 0.718 * (wf || 1);
      const txt = (svg) => (svg.match(/<text[^>]*>[^<]*<\/text>/g) || []).filter((x) => />2400 x 750</.test(x));
      const exact = PI.configureItem(item, { vals: { Width: 2400 } }, { textWidth: tw }).item, rough = PI.configureItem(item, { vals: { Width: 2400 } }).item;
      const t = exact.plan.entities.find((e) => e.type === 'text');
      return { exact: txt(L.previewSvg(exact)), rough: txt(L.previewSvg(rough)), mid: t.x + tw(t.value, t.h, 1) / 2 };
    }, it);
    ok(drawn.length === 1 && drawn[0] === want.exact[0] && want.exact[0] !== want.rough[0] && Math.abs(want.mid - 1200) < 1e-6,
      'a centred label set to 2400 x 750 is drawn centred on the 2400 table (its middle at ' + want.mid.toFixed(3) + '), measured with BimCraft\'s font' + (drawn[0] === want.exact[0] ? '' : ' :: ' + JSON.stringify({ drawn, want })));
    await page.unroute(/\/item\.json/, swap);
    await shot(page, 'pb-bim-5-centred-label');
  }
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.message || e).split('\n')[0]);
  try { console.log('  status: ' + await page.textContent('[data-status]')); await shot(page, 'pb-bim-zz-failure'); } catch (x) { /* ignore */ }
} finally {
  const bgThrottle = throttled.size > 0 && [...throttled].every((u) => /\/api\/(v1\/hardware|library\/connect-auto)/.test(u));
  const real = problems.filter((p) => !/favicon/.test(p) && !(/status of 429/.test(p) && bgThrottle));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\nbrowser-paramblock (BimCraft): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
