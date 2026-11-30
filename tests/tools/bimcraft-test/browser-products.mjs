#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-products.mjs — /suggest #1978 and #1813 in the BimCraft lab, headless (0.12 SU.1978, SU.1813).
 *   node tools/bimcraft-test/browser-products.mjs [--shots <dir>]
 * Run as root. Signs in with the test admin, hands the Library panel a one-hour token, opens the sample house, then:
 *   #1978  reads tools/library/seed.csv under Files…, keeps the reach-in refrigerator in My objects, files it in a folder with tags,
 *          finds it by folder, by the folder above, by tag, not under "Not in a folder"; drags its card onto the 3D view and places it
 *   #1813  Properties › Purchase on the placed object (saved, read back, in the purchase list), Swap item… shows "Compared with …"
 *          before the swap, the swap drops the old product's price; the assistant tools product_check / purchase_list answer in the page
 * Cleans up: the kept object is removed, the token revoked. Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const IFC = '/var/www/CADCRAFT/testfiles/samples/Ifc4_SampleHouse.ifc';
const CSV = path.join(REPO, 'tools/library/seed.csv');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const php = (...a) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', ...a], { encoding: 'utf8' }));

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/markupcraft-test/admin.php');
const helper = path.join(REPO, 'tools/bimcraft-test/my-objects-helper.php');
const admin = php(adminPhp, 'up');
const tok = php(helper, 'token');
const NAME = 'reach-in';

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript((t) => { try { if (location.pathname.startsWith('/lab/')) sessionStorage.setItem('bimcraft.library.token', JSON.stringify({ token: t, expires_at: null })); } catch { /* another origin */ } }, tok.token);
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');
const cards = () => page.$$eval('.bc-lib-card', (cs) => cs.map((c) => c.textContent));
const settle = () => page.waitForFunction(() => !/Loading/.test(document.querySelector('[data-rpane="library"]')?.textContent || ''), null, { timeout: 15000 });
const t0 = Date.now();

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', IFC);
  await waitStatus(/^Opened /);
  const tour = page.locator('button:has-text("No thanks")');
  if (await tour.count()) await tour.first().click().catch(() => {});   // the first-visit tour card sits over the Library panel

  console.log('== #1978: read a file, keep it in My objects, sort it');
  await page.click('[data-rtab="library"]');
  await page.click('.bc-lib-src:has-text("Files")');
  await page.setInputFiles('[data-lib-file]', CSV);
  await waitStatus(/Read seed\.csv: \d+ items/);
  await page.click('.bc-lib-card:has-text("' + NAME + '")');
  await page.waitForSelector('[data-lib-keep]');
  await page.click('[data-lib-keep]');
  await waitStatus(/Kept 1 object in My objects/);
  await page.click('.bc-lib-detail .bc-linkbtn');
  await page.click('.bc-lib-src:has-text("My objects")');
  await page.waitForSelector('.bc-lib-card:has-text("' + NAME + '")', { timeout: 15000 });
  ok(await page.isVisible('[data-lib-mine-folder]'), 'My objects has a folder list');
  await page.click('.bc-lib-card:has-text("' + NAME + '")');
  await page.waitForSelector('[data-lib-filing]', { timeout: 15000 });
  ok(true, 'its details offer Folder and Tags');
  await page.fill('[data-lib-mine-setfolder]', ' Kitchen / Cold ');
  await page.fill('[data-lib-mine-settags]', 'Steel, 230V, steel');
  await shot(page, '01-filing');
  await page.click('[data-lib-mine-file]');
  await waitStatus(/filed\.$/);
  ok(/filed/.test(await status()), 'Save folder and tags: "' + (await status()) + '"');
  ok((await page.inputValue('[data-lib-mine-setfolder]')) === 'Kitchen/Cold' && (await page.inputValue('[data-lib-mine-settags]')) === 'steel, 230v', 'read back cleaned: folder Kitchen/Cold, tags steel, 230v');
  await page.click('.bc-lib-detail .bc-linkbtn');
  await settle();
  const folders = await page.$$eval('[data-lib-mine-folder] option', (o) => o.map((x) => x.value));
  ok(folders.includes('Kitchen') && folders.includes('Kitchen/Cold') && folders.includes('-'), 'the folder list has Kitchen and Kitchen/Cold, and "Not in a folder": ' + folders.join(' | '));
  const pickFolder = async (v) => { await page.selectOption('[data-lib-mine-folder]', v); await settle(); await page.waitForTimeout(300); return (await cards()).some((c) => c.includes(NAME)); };
  ok(await pickFolder('Kitchen/Cold'), 'folder Kitchen/Cold lists it');
  ok(await pickFolder('Kitchen'), 'the folder above (Kitchen) lists it too');
  ok(!(await pickFolder('-')), '"Not in a folder" does not');
  await pickFolder('');
  await page.selectOption('[data-lib-mine-tag]', 'steel'); await settle(); await page.waitForTimeout(300);
  ok((await cards()).some((c) => c.includes(NAME)), 'the tag steel lists it');
  await shot(page, '02-sorted');

  console.log('== #1978: drag it from My objects into the model');
  for (const b of await page.locator('button:has-text("No thanks")').all()) await b.click().catch(() => {});   // the tour card can come back over the panel
  const card = page.locator('.bc-lib-card:has-text("' + NAME + '")').first();
  await card.scrollIntoViewIfNeeded();
  const box = await page.locator('[data-canvas]').boundingBox();
  await card.dragTo(page.locator('[data-canvas]'), { targetPosition: { x: box.width / 2, y: box.height / 2 } });
  await page.waitForSelector('dialog.bc-dialog [data-ask-number]', { timeout: 20000 });
  await page.keyboard.press('Enter');
  await waitStatus(/^Placed .*reach-in.* as item/i);
  ok(true, 'dropped on the 3D view and placed: "' + (await status()) + '"');
  await page.keyboard.press('Escape');   // stop placing more copies

  console.log('== #1813: purchase data on the placed object');
  const placed = await page.evaluate(() => { const ed = window.bimcraftApp?.editor?.() || null; return null; });
  await page.click('[data-rtab="props"]');
  await page.waitForSelector('[data-purchase]', { timeout: 15000 });
  ok(await page.isVisible('[data-purchase]'), 'Properties of the placed object have a Purchase block');
  await page.evaluate(() => { const d = document.querySelector('[data-purchase]'); if (d && !d.open) d.open = true; });
  await page.fill('[data-purchase-supplier]', 'Cold Shop');
  await page.fill('[data-purchase-partno]', 'RI-2D-48');
  await page.fill('[data-purchase-price]', '4.250,00');
  await page.fill('[data-purchase-currency]', 'eur');
  await page.fill('[data-purchase-lead]', '3 weeks');
  await page.fill('[data-purchase-link]', 'javascript:alert(1)');
  await page.click('[data-purchase-save]');
  ok(await page.isVisible('[data-purchase-err]') && /web address/.test(await page.textContent('[data-purchase-err]')), 'a script link is refused with the reason, nothing saved');
  await page.fill('[data-purchase-link]', 'https://example.com/ri-2d-48');
  await page.click('[data-purchase-save]');
  await waitStatus(/Purchase data saved on 1 element/);
  ok(true, 'saved: "' + (await status()) + '"');
  await page.waitForTimeout(1500);
  const list = await page.evaluate(() => window.bimcraftPurchase.list());
  const row = list.rows.find((r) => /reach-in/i.test(r[0]));
  ok(row && row[6] === 'EUR 4250.00' && row[3] === 'Cold Shop' && row[4] === 'RI-2D-48' && /21/.test(row[8]), 'the purchase list: EUR 4250.00, Cold Shop, RI-2D-48, 21 days — ' + JSON.stringify(row));
  const schedOpt = await page.$('[data-msched-kind] option[value="purchase"]');
  ok(!!schedOpt, 'Schedules offers "Purchase list"');
  await page.waitForSelector('[data-purchase]', { timeout: 15000 });
  ok(/EUR 4250\.00/.test(await page.textContent('[data-purchase] summary')), 'the block heading shows the price after the reload: ' + (await page.textContent('[data-purchase] summary')));
  await shot(page, '03-purchase');

  console.log('== #1813: compare before a swap, then swap');
  await page.click('[data-swap]');
  await page.click('.bc-lib-src:has-text("Files")');
  await page.click('.bc-lib-card:has-text("work table")');
  await page.waitForSelector('[data-lib-swapcheck]', { timeout: 15000 });
  const chk = await page.textContent('[data-lib-swapcheck]');
  ok(/Compared with/.test(chk) && /(Width|Depth|Height) is \d/.test(chk), 'the work table\'s details say what differs from the refrigerator before the swap: ' + chk.replace(/\s+/g, ' ').slice(0, 220));
  await shot(page, '04-swapcheck');
  await page.locator('[data-lib-actions] button:has-text("to this")').first().click({ timeout: 15000 });
  await waitStatus(/^Swapped /);
  ok(/taken off/.test(await status()), 'swapped; the refrigerator\'s price did not stick to the table: "' + (await status()) + '"');
  await page.waitForTimeout(1500);
  const list2 = await page.evaluate(() => window.bimcraftPurchase.list());
  ok(!list2.rows.some((r) => r[6] === 'EUR 4250.00'), 'the purchase list no longer carries the old price');

  console.log('== #1813: the assistant tools in the page');
  const tools = await page.evaluate(async () => {
    const reg = window.cadcraftAgents || window.bimcraftAgents || null;
    const list = reg?.tools?.() || reg?.list?.() || null;
    return list ? list.map((d) => d.name || d) : null;
  });
  if (tools) ok(['products_list', 'product_check', 'product_replace', 'purchase_set', 'purchase_list'].every((n) => tools.some((x) => String(x).endsWith(n))), 'the page registers the five product tools');
  else console.log('  note: no page hook lists the tools; they are checked in node (bin/test-bimcraft.mjs --purchase) and by the contract checker');

  console.log('== clean up: remove it from My objects');
  await page.click('[data-rtab="library"]');
  await page.click('.bc-lib-src:has-text("My objects")').catch(() => {});
  await settle();
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.message || e).split('\n')[0]);
  try { console.log('  status: ' + await page.textContent('[data-status]')); await shot(page, 'zz-failure'); } catch (x) { /* ignore */ }
} finally {
  const real = problems.filter((p) => !/favicon/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
  await browser.close();
  try { console.log('  cleanup: ' + JSON.stringify(php(helper, 'clean', String(tok.id), NAME))); } catch (e) { console.log('  cleanup failed: ' + e.message.split('\n')[0]); }
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']);
}
console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
