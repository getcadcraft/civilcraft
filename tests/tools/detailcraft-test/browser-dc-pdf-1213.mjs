#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dc-pdf-1213.mjs — FX.1151: Cyrillic (and Greek, Polish, Czech, Turkish) text in DetailCraft PDFs, in the real /lab/detailcraft page
 * in Russian (cookie cc_lang=ru) on the built-in sample: the phase report "By phases" PDF, the sheet-set PDF, and a typed Cyrillic text.
 * FX.1152 part: the real Import button on a built-up beam exported by this app and on the customer's group file; the report dialog is read and shot.
 * Each PDF is read back with pdftotext (text selectable, no "?") and page 1 rasterized with pdftoppm to the shots folder.
 *   flock /var/lock/cmp-browser.lock node tools/detailcraft-test/browser-dc-pdf-1213.mjs [--out <shots>]
 * Run as root. Mints its own test admin (tag dcpdf1213) and takes it down at the end. Also checks the English run still embeds nothing.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', path.join(REPO, 'tmp/shots/msg1213-dc-pdf'));
fs.mkdirSync(OUT, { recursive: true });
const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-pdf1213-'));
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const T0 = Date.now();
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adm = (c) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), c, 'dcpdf1213'], { encoding: 'utf8' }));
const admin = adm('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function open(lang) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }, { name: 'cc_lang', value: lang, domain: 'getcadcraft.com', path: '/', secure: true }]);
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => { problems.push('native dialog: ' + d.message()); d.dismiss(); });
  await page.goto(BASE + '/lab/detailcraft?space=paper' + (process.env.WS ? '&workspace=' + process.env.WS : ''), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 45000 });
  return { ctx, page };
}
async function download(page, action) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), action()]);
  const f = path.join(DL, d.suggestedFilename().replace(/[^\w.\-]+/g, '_'));
  await d.saveAs(f);
  return f;
}
const txt = (f) => execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
const fonts = (f) => execFileSync('pdffonts', [f], { encoding: 'utf8' });
const raster = (f, n) => execFileSync('pdftoppm', ['-r', '70', '-png', '-f', '1', '-l', '1', f, path.join(OUT, n)]);
try {
  const { ctx, page } = await open('ru');
  console.log('lab page, locale ' + await page.evaluate(() => document.documentElement.lang));
  ok(await page.evaluate(() => document.documentElement.lang) === 'ru', 'page runs in Russian');
  await page.evaluate(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 25);
  await page.evaluate(() => window.detailcraft.act('report'));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '01-report-ru.png') });
  const f = await download(page, () => page.click('[data-rep-pdf]'));
  const t = txt(f), fo = fonts(f);
  console.log(t.split('\n').slice(0, 14).join('\n'));
  ok(/[А-Яа-я]{4}/.test(t), 'phase report PDF text has Cyrillic words (pdftotext)');
  ok(!/\?{2,}/.test(t) && !/[А-Яа-я]\?[А-Яа-я]/.test(t), 'no question-mark runs or letters replaced by ?');
  ok(/CID TrueType\s+Identity-H\s+yes yes yes/.test(fo), 'the font is embedded as a subset CID TrueType with a ToUnicode map (pdffonts)');
  raster(f, '02-phase-report-pdf');
  // typed text through the same writer the page uses
  const lists = await page.evaluate(async () => {
    const { toPdf } = await import('/assets/apps/detailcraft/dev/pdf.js');
    const r = await toPdf({ w: 210, h: 100, items: [
      { k: 'text', x: 10, y: 80, s: 'Сварной шов 6 мм, глубина стенки 200 / 210 ⌀20', h: 6 },
      { k: 'text', x: 10, y: 60, s: 'Łódź żółć, Česká řeka, İstanbul ğış, Ελληνικά', h: 5, bold: true },
      { k: 'text', x: 105, y: 40, s: 'Центр', h: 5, align: 'center' }] }, { title: 'Чертёж Б-1' });
    return { b: Array.from(r.bytes), missing: r.missing, embedded: r.embedded };
  });
  const g = path.join(DL, 'typed.pdf'); fs.writeFileSync(g, Buffer.from(lists.b));
  const t2 = txt(g);
  ok(lists.missing === 0 && lists.embedded, 'typed Cyrillic, Greek, Polish, Czech and Turkish: nothing missing, font embedded');
  ok(/Сварной шов 6 мм/.test(t2) && /Łódź żółć/.test(t2) && /Ελληνικά/.test(t2) && /İstanbul/.test(t2) && /Центр/.test(t2), 'typed PDF text reads back exactly');
  ok(/Title:\s+Чертёж Б-1/.test(execFileSync('pdfinfo', [g], { encoding: 'utf8' })), 'document title keeps the Cyrillic');
  raster(g, '03-typed-pdf');
  await ctx.close();

  // English: still plain Helvetica
  const en = await open('en');
  await en.page.evaluate(() => window.detailcraft.act('sample'));
  await en.page.waitForFunction(() => window.detailcraft.built.parts.length === 25);
  await en.page.evaluate(() => window.detailcraft.act('report'));
  await en.page.waitForTimeout(400);
  const fe = await download(en.page, () => en.page.click('[data-rep-pdf]'));
  ok(!/CID TrueType/.test(fonts(fe)) && /Material and weight report/.test(txt(fe)), 'English phase report: unchanged, Helvetica only, no embedded font');
  await en.ctx.close();

  // ---- FX.1152: IFC import report in the real page ----
  {
    const en2 = await open('en');
    const { page } = en2;
    const APPDIR = path.join(REPO, 'public_html/assets/apps/detailcraft/dev');
    const mod = (f) => import(pathToFileURL(path.join(APPDIR, f)).href);
    (await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APPDIR, 'lang/en.json'), 'utf8')) });
    const B = await mod('builtup.js'), Md = await mod('model.js'), { build } = await mod('build.js'), Mk = await mod('marks.js'), { writeIfc } = await mod('ifc.js'), Rb = await mod('rebar.js');
    const m = new Md.Model(Md.emptyState('beam'));
    m.change('x', (tx) => B.addBuiltup(tx, { ...B.BUILTUP_DEFAULTS, d0: 200, d1: 210, L: 3000, weld: 6, P: [0, 0, 0], x: [1, 0, 0], material: 'S355' }));
    const bb = build(m.state), mk = Mk.markParts(bb);
    const own = path.join(DL, 'built-up beam.ifc');
    fs.writeFileSync(own, writeIfc(m.state, bb, Object.assign(mk, { footingMark: new Map() }), Rb.bendingSchedule([]), { now: new Date() }));
    const customer = path.join(REPO, 'testfiles/detailcraft/fx852/tapered-beam-group.ifc');
    async function importFile(file) {
      const btn = page.locator('.dc-tools [data-act="import"]').first();
      if (!(await btn.isVisible())) await page.locator('.dc-tools details:has([data-act="import"]) > summary').click();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), btn.click()]);
      await chooser.setFiles(file);
      const keep = page.locator('dialog[open] button[data-key="discard"]');   // the first import left an unsaved model
      await keep.waitFor({ timeout: 2500 }).catch(() => {});
      if (await keep.count()) await keep.click();
      await page.locator('[data-import-report]').waitFor({ timeout: 20000 });
      return page.textContent('[data-import-report]');
    }
    const t1 = await importFile(own);
    await page.screenshot({ path: path.join(OUT, '04-import-report-own-beam.png') });
    ok(/Built-up beams restored from this app's own properties: 1/.test(t1) && !/separate plates/.test(t1), 'import of the app\'s own beam: report says one built-up beam restored, no plate-group warning', t1.slice(0, 300));
    ok(/Left out on purpose: connections are not rebuilt/.test(t1) && /Brought in:/.test(t1), 'the report says plainly what is left out and what is brought in');
    const st1 = await page.evaluate(() => window.detailcraft.model.state.members.map((q) => ({ role: q.role, weld: q.weld, d0: q.builtup?.d0, d1: q.builtup?.d1 })));
    ok(st1.length === 3 && st1.filter((q) => q.weld === 6).length === 2 && st1.some((q) => q.d0 === 200 && q.d1 === 210), 'the page model has weld 6 on both flanges and web depths 200 and 210', JSON.stringify(st1));
    await page.locator('dialog[open] button[data-key="ok"]').click();
    const t2 = await importFile(customer);
    await page.screenshot({ path: path.join(OUT, '05-import-report-other-producer.png') });
    ok(/separate plates/.test(t2) && /weld sizes and the built-up beam controls are not restored/.test(t2), 'import of a file from another producer: the warning says the weld sizes and beam controls are not restored', t2.slice(0, 300));
    await page.locator('dialog[open] button[data-key="ok"]').click();
    await en2.ctx.close();
  }
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL exception ' + (e.stack || e)); }
finally { await browser.close(); adm('down'); }
console.log(`${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
process.exit(fail ? 1 : 0);
