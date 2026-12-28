#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-siteplan.mjs — the Site plan set (MW.1682) at https://getcadcraft.com/lab/civilcraft: the sample site from the start
 * card, the window reached from Plot to PDF, the title block, the plotted PDF read back by pdftotext, the lighting sheet with the
 * Lighting design add-on, tiles with match lines, save and reopen, the DWG zip.
 *
 *   node tools/civilcraft-test/browser-siteplan.mjs [--out <dir>]
 * Run as root on the lab server (own test admin via `sudo -u www-data php admin.php up sp1682`). Screenshots and PDFs: tmp/shots/civilcraft-siteplan/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(REPO, 'tmp/shots/civilcraft-siteplan'));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(HERE, 'admin.php'), cmd, 'sp1682'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
const text = (f, page) => execFileSync('pdftotext', [...(page ? ['-f', String(page), '-l', String(page)] : []), '-layout', f, '-'], { encoding: 'utf8' });
const pages = (f) => Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f], { encoding: 'utf8' }))[1]);

try {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const cred = admin('up');
  const p0 = await ctx.newPage();
  await p0.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p0.fill('input[name="email"]', cred.email); await p0.fill('input[name="password"]', cred.password);
  await Promise.all([p0.waitForNavigation(), p0.click('form button[type="submit"]')]);
  await p0.close();
  await ctx.addInitScript(() => { new MutationObserver(() => { const b = document.querySelector('[data-autosave-dialog][open] [data-autosave-discard], [data-autosave-discard]'); if (b) b.click(); }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] }); });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  page.on('response', (r) => { if (r.status() >= 400) console.log('  note HTTP ' + r.status() + ' ' + r.url()); });
  await page.goto(BASE + '/lab/civilcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(() => { try { const k = 'cc-addons:civilcraft'; const s = JSON.parse(localStorage.getItem(k) || '{}'); if (s.on) delete s.on.lightdesign; localStorage.setItem(k, JSON.stringify(s)); } catch { /* */ } });
  const closeExtras = () => page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open].shell-fit')) { try { d.close(); } catch { /* */ } } for (const e of document.querySelectorAll('.nh-offer, .tour-toast')) e.remove(); });
  const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(sel)]); const f = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(f); return f; };

  console.log('\n== the sample site from the start card');
  await closeExtras();
  await page.click('[data-sample-set]');
  await page.waitForFunction(() => window.civilcraft.project.state.name === 'Maple Court site', null, { timeout: 30000 });
  ok(true, 'the sample site opens');
  await page.screenshot({ path: path.join(OUT, '01-sample.png') });

  const openSet = async () => { await closeExtras(); await page.evaluate(() => window.civilcraft.command('pdf')); await page.waitForSelector('dialog[data-plot][open]'); await page.click('[data-plot-set]'); await page.waitForSelector('dialog[data-sp][open]'); await page.waitForSelector('[data-sp-preview] canvas', { timeout: 30000 }); };
  const set = async (f, v) => { await page.fill(`[data-sp-f="${f}"]`, v); await page.locator(`[data-sp-f="${f}"]`).dispatchEvent('change'); };

  console.log('\n== the window, from Plot to PDF');
  await openSet();
  await set('client', 'Acme Client'); await set('address', '12 Maple Court'); await set('drawnBy', 'AB'); await set('checkedBy', 'CD'); await set('date', '2026-12-25');
  await page.click('[data-sp-addrev]');
  await page.fill('[data-sp-rev="0.note"]', 'Issued for review'); await page.locator('[data-sp-rev="0.note"]').dispatchEvent('change');
  await set('notes', 'All work to the county standard.');
  const lightWhy = await page.textContent('[data-sp-why="lighting"]');
  ok(/add-on is not added/.test(lightWhy) && await page.isDisabled('[data-sp-sheet="lighting"]'), 'the lighting sheet is greyed with its reason', lightWhy);
  await page.waitForFunction(() => document.querySelectorAll('[data-sp-preview] canvas').length === 6, null, { timeout: 30000 });
  ok(true, 'six previews');
  await page.screenshot({ path: path.join(OUT, '02-window.png') });
  const pdf6 = await download('[data-sp-go]');
  ok(pages(pdf6) === 6, 'six pages', pages(pdf6));
  const titles = ['Cover and index', 'Site plan', 'Grading plan', 'Utility plan', 'Erosion and sediment control plan', 'Planting plan'];
  const cover = text(pdf6, 1);
  titles.forEach((tt, i) => ok(cover.includes('C-' + (100 + i)) && cover.includes(tt), `index lists C-${100 + i} ${tt}`));
  ok(/Exterior lighting plan \(not in this set\)/.test(cover), 'the index says the lighting sheet is not in the set');
  ok(cover.includes('Designer is responsible for confirming values') && cover.includes('All work to the county standard'), 'the note and the typed notes');
  for (let i = 0; i < 6; i++) {
    const tx = text(pdf6, i + 1);
    const want = ['C-' + (100 + i), titles[i], `Sheet ${i + 1} of 6`, 'Maple Court site', 'Acme Client', '12 Maple Court', 'AB', 'CD', '2026-12-25', 'Issued for review'];
    const missing = want.filter((s) => !tx.includes(s));
    ok(!missing.length, `page ${i + 1} has its number, title, count and title block`, missing);
  }
  const util = text(pdf6, 4);
  ok(['Inlet 1', 'Inlet 2', 'Manhole 1', 'Outfall 1', 'SMH 1'].every((n) => (util.split(n).length - 1) >= 2), 'each structure is named in the plan and the table');
  ok(/12 in @ 0\.6\d%/.test(util), 'pipe size and slope');
  const erosion = text(pdf6, 5);
  ok(/Inlet protection\s+2\b/.test(erosion) && /Silt fence\s+1\b/.test(erosion), 'schedule counts match the model');
  execFileSync('pdftoppm', ['-r', '55', '-png', pdf6, path.join(OUT, 'six')]);

  console.log('\n== the DWG zip');
  const zip = await download('[data-sp-zip]');
  const list = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  ok(list.filter((n) => n.endsWith('.dwg')).length === 5 && list.some((n) => n.endsWith('.pdf')), 'the PDF and five DWGs', list);
  await page.click('[data-sp-close]');

  console.log('\n== the lighting sheet');
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'lightdesign' && a.state !== 'loading'), null, { timeout: 30000 });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:civilcraft:lightdesign:')) localStorage.removeItem(k); return window.ccAddons.loader.setEnabled('lightdesign', true); });
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'lightdesign')?.state === 'active', null, { timeout: 20000 });
  for (let k = 0; k < 20 && !(await page.isVisible('[data-ld-root]').catch(() => false)); k++) {
    await page.evaluate(() => { const b = [...document.querySelectorAll('button, summary, [role=tab]')].find((x) => /^\s*Lighting design\s*$/.test(x.textContent || '') && x.offsetParent); if (b) b.click(); });
    await page.waitForTimeout(600);
  }
  await page.waitForSelector('[data-ld-root]', { state: 'visible', timeout: 20000 });
  await closeExtras();
  await page.click('[data-ld="reread"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-ld="roompick"] option').length >= 2, null, { timeout: 20000 }).catch(() => {});
  const opts = await page.$$eval('[data-ld="roompick"] option', (o) => o.map((x) => x.textContent));
  const i = opts.findIndex((x) => /^Parking lot:/.test(x)) - 1;
  ok(i >= 0, 'the sample parking lot is an area of the add-on', opts);
  await page.selectOption('[data-ld="roompick"]', String(i));
  await page.click('[data-ld="calc"]');
  await page.waitForSelector('[data-ld-result]', { timeout: 40000 });
  await openSet();
  ok(!(await page.isDisabled('[data-sp-sheet="lighting"]')), 'the lighting sheet is offered now');
  await page.waitForFunction(() => document.querySelectorAll('[data-sp-preview] canvas').length === 7, null, { timeout: 40000 });
  const pdf7 = await download('[data-sp-go]');
  ok(pages(pdf7) === 7, 'seven pages', pages(pdf7));
  const lit = text(pdf7, 7);
  ok(lit.includes('C-106') && lit.includes('Exterior lighting plan') && lit.includes('Sheet 7 of 7') && lit.includes('Fixture schedule') && /Smallest/.test(lit) && /Largest/.test(lit) && /Average/.test(lit), 'the lighting sheet: number, schedule and levels');
  ok(text(pdf7, 3).includes('Sheet 3 of 7'), '"Sheet 3 of 7" on the third');
  execFileSync('pdftoppm', ['-r', '55', '-png', pdf7, path.join(OUT, 'seven')]);

  console.log('\n== tiles and match lines');
  await page.selectOption('[data-sp-f="scale"]', '1" = 10\'');
  await page.selectOption('[data-sp-f="mode"]', 'tiles');
  await page.waitForFunction(() => /tiles per plan sheet/.test(document.querySelector('[data-sp-info]').textContent), null, { timeout: 40000 });
  const info = await page.textContent('[data-sp-info]');
  const [, c, r] = /(\d+) by (\d+) tiles/.exec(info).map(Number);
  const pdfT = await download('[data-sp-go]');
  ok(pages(pdfT) === 1 + 6 * c * r, `1 cover + 6 plans × ${c}×${r} tiles`, pages(pdfT));
  const t2 = text(pdfT, 2), t3 = text(pdfT, 3);
  ok(t2.includes('C-101.1') && t2.includes('MATCH LINE - SEE SHEET C-101.2') && /Key map/.test(t2), 'tile 1 names its neighbour and has a key map', info);
  if (c > 1) ok(t3.includes('C-101.2') && t3.includes('MATCH LINE - SEE SHEET C-101.1'), 'tile 2 names tile 1 back');
  ok(text(pdfT, 1).includes('C-101.' + (c * r)), 'the index lists the tiles');
  execFileSync('pdftoppm', ['-r', '45', '-f', '2', '-l', '3', '-png', pdfT, path.join(OUT, 'tile')]);
  await page.selectOption('[data-sp-f="scale"]', '');
  await page.click('[data-sp-close]');

  console.log('\n== save and reopen');
  const saved = await page.evaluate(() => JSON.stringify(window.civilcraft.project.toJSON()));
  fs.writeFileSync(path.join(OUT, 'saved.civilcraft'), saved);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.civilcraft?.project);
  await closeExtras();
  await page.setInputFiles('[data-file]', path.join(OUT, 'saved.civilcraft'));
  await page.waitForFunction(() => window.civilcraft.project.state.siteplanSet?.title.client === 'Acme Client', null, { timeout: 30000 });
  await openSet();
  ok(await page.inputValue('[data-sp-f="client"]') === 'Acme Client' && await page.inputValue('[data-sp-rev="0.note"]') === 'Issued for review' && await page.inputValue('[data-sp-f="notes"]') === 'All work to the county standard.', 'title block, revisions and notes are back');
  await page.uncheck('[data-sp-sheet="planting"]');
  await page.waitForTimeout(100);
  ok(await page.evaluate(() => window.civilcraft.project.state.siteplanSet.off.includes('planting')), 'an unticked sheet is kept');
  await page.click('[data-sp-close]');

  console.log('\n== Plot to PDF as before');
  await page.evaluate(() => window.civilcraft.command('pdf'));
  await page.waitForSelector('dialog[data-plot][open]');
  const one = await download('[data-plot-go]');
  ok(pages(one) === 1 && /Plan view|Maple Court/.test(text(one)), 'one sheet, as before');

  // the shared server limits how often /api/v1/hardware may be asked; that 429 is not this app's fault
  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(!real.length, 'no console or page errors', real.slice(0, 6));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  console.log(problems.slice(0, 6));
} finally {
  try { admin('down'); } catch { /* */ }
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
