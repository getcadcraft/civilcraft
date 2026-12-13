#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-354-1209.mjs — MW.354 Quantity changes on the real page (/lab/takeoffcraft), headless: an old sheet and its revision, the takeoff compared and moved (ONE undo step, the
 * quantities from before kept in the file), then edited the way a revision changes the numbers; the table from the compare bar and from Export, the numbers against a hand case,
 * new and unchanged lines, hiding unchanged, the net at the foot, a line selecting its marks, the CSV / XLSX / PDF page read back, the same table for a saved takeoff file against this
 * one, the record kept through Save and reopen. Test admin tag mw354. Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/takeoffcraft-test/browser-mw-354-1209.mjs
 * Shots in tmp/shots/mw-civil-1209/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw-civil-1209'); fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw354-'));
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const PDFLib = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/pdf-lib/current/pdf-lib.esm.js')).href);
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'mw354'], { encoding: 'utf8' }) || '{}');
const revPdf = async (dx, dy, partX) => {
  const d = await PDFLib.PDFDocument.create();
  const pg = d.addPage([612, 792]);
  pg.drawRectangle({ x: 100 + dx, y: 100 + dy, width: 300, height: 200, borderWidth: 2, borderColor: PDFLib.rgb(0, 0, 0) });
  pg.drawLine({ start: { x: partX + dx, y: 100 + dy }, end: { x: partX + dx, y: 300 + dy }, thickness: 2 });
  pg.drawLine({ start: { x: 100 + dx, y: 200 + dy }, end: { x: 160 + dx, y: 200 + dy }, thickness: 2 });
  d.setModificationDate(new Date(Date.UTC(2026, 0, 19)));
  return Buffer.from(await d.save());
};
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/takeoffcraft?space=paper');
  await page.waitForFunction(() => window.takeoffcraft?.ready === true && !!window.takeoffcraft.recovery, null, { timeout: 30000 });
  if (await page.evaluate(() => window.takeoffcraft.recovery) === 'asking') { await page.click('[data-autosave-discard-all]'); await page.waitForFunction(() => !document.querySelector('[data-autosave-dialog]')); }
  const T = (fn, a) => page.evaluate(fn, a);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n) });
  const at = (x, y) => T(([x, y]) => window.takeoffcraft.toScreen({ x, y }), [x, y]);
  const click = async (x, y) => { const p = await at(x, y); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); };
  const showSheet = async (title) => { const n = await T(() => window.takeoffcraft.rendered()); await page.click(`[data-sheets] button:has-text(${JSON.stringify(title)})`); await page.waitForFunction((n) => window.takeoffcraft.rendered() > n, n, { timeout: 20000 }); await page.waitForTimeout(300); };
  const txt = (sel) => page.locator(sel).first().innerText().catch(() => '');
  const row = (name) => page.locator('dialog[open] [data-qc-row]', { hasText: name }).first();
  const cells = async (name) => ({ before: await row(name).locator('[data-qc-before]').innerText(), now: await row(name).locator('[data-qc-now]').innerText(), diff: await row(name).locator('[data-qc-diff]').innerText(), pct: await row(name).locator('[data-qc-pct]').innerText(), money: await row(name).locator('[data-qc-money]').innerText(), status: await row(name).getAttribute('data-qc-status') });
  const download = async (clickFn) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), clickFn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };

  console.log('\nSet up: an old sheet, its revision, a takeoff with rates');
  await page.setInputFiles('[data-file-pdf]', [{ name: 'rev-old.pdf', mimeType: 'application/pdf', buffer: await revPdf(0, 0, 250) }, { name: 'rev-new.pdf', mimeType: 'application/pdf', buffer: await revPdf(30, 20, 300) }]);
  await page.waitForFunction(() => window.takeoffcraft.sheets().length === 2 && window.takeoffcraft.rendered() > 0, null, { timeout: 30000 });
  const rk = await T(() => Object.fromEntries(window.takeoffcraft.sheets().map((x) => [x.title, x.key])));
  const oldKey = rk['rev-old, page 1'], newKey = rk['rev-new, page 1'];
  const ids = await T(([o]) => {
    const m = window.takeoffcraft.model;
    m.setScale(o, { method: 'preset', preset: 'a1/4', ftPerUnit: 1 / 18, label: '1/4" = 1\'-0"', cal: null });
    const w = m.addItem({ name: 'Rev walls', type: 'linear', unit: 'LF', mat: 50000 }), c = m.addItem({ name: 'Rev outlets', type: 'count', unit: 'EA', mat: 125000 }), s = m.addItem({ name: 'Rev slab', type: 'area', unit: 'SF', mat: 40000 });
    m.addMark({ item: w, sheet: o, pts: [{ x: 100, y: 300 }, { x: 400, y: 300 }] });
    m.addMark({ item: w, sheet: o, pts: [{ x: 250, y: 100 }, { x: 250, y: 300 }] });
    m.addMark({ item: c, sheet: o, pts: [{ x: 130, y: 205 }] });
    return { w, c, s };
  }, [oldKey]);
  await showSheet('rev-new, page 1');

  console.log('\nCompare, move');
  await page.click('[data-act="compare"]');
  await page.waitForSelector('dialog[open] [data-cmp-old]');
  await page.click('dialog[open] [data-key="ok"]');
  await page.waitForFunction(() => window.takeoffcraft.compare());
  ok(await page.locator('[data-cmp-qty]').count() === 1 && await T(() => !document.querySelector('[data-cmpbar]').hidden), 'the compare bar has a Quantity changes button');
  await T(() => window.takeoffcraft.zoomTo({ minX: 40, minY: -60, maxX: 500, maxY: 480 })); await page.waitForTimeout(200);
  await page.click('[data-cmp-align]');
  for (const [x, y] of [[100, 100], [130, 120], [400, 300], [430, 320]]) await click(x, y);
  // from the bar, before anything is moved: every item the same
  await page.click('[data-cmp-qty]'); await page.waitForSelector('dialog[open] [data-qc-table]');
  ok(await page.locator('dialog[open] [data-qc-row]').count() >= 3 && (await page.locator('dialog[open] [data-qc-row]:not([data-qc-status="same"])').count()) === 0, 'from the bar before the move: every item unchanged');
  await shot('qc-01-bar-before-move.png');
  await page.click('dialog[open] [data-key="cancel"]');
  const steps0 = await T(() => window.takeoffcraft.model.undoStack.length);
  await page.click('[data-cmp-move]');
  await page.waitForFunction(() => !window.takeoffcraft.compare(), null, { timeout: 30000 });
  ok(await T(() => window.takeoffcraft.model.undoStack.length) === steps0 + 1, 'the move and the record are ONE undo step');
  const rec = await T(() => { const q = window.takeoffcraft.model.state.qchg; return q ? { n: q.before.lines.length, old: q.old, now: q.now } : null; });
  ok(rec && rec.n >= 3 && rec.old.name === 'rev-old, page 1' && rec.now.name === 'rev-new, page 1', 'the quantities from before are kept, with the two sheets named', rec);
  ok(rec?.old.date === '2026-01-19', 'the PDF\'s own date is read for the revision', rec?.old);

  console.log('\nEdit the way a revision changes numbers');
  const earlier = await T(() => JSON.stringify(window.takeoffcraft.model.toJSON()));
  await T(([ids, nk]) => {
    const m = window.takeoffcraft.model;
    const part = m.state.marks.find((x) => x.item === ids.w && Math.abs(x.pts[0].x - x.pts[1].x) < 1e-6);
    m.change('Lengthen partition', (s) => { const p = s.marks.find((x) => x.id === part.id); p.pts = [{ x: p.pts[0].x, y: p.pts[0].y }, { x: p.pts[1].x, y: p.pts[1].y + 60 }]; });
    m.addMark({ item: ids.c, sheet: nk, pts: [{ x: 200, y: 250 }] });
    const sp = m.addItem({ name: 'Rev sprinklers', type: 'count', unit: 'EA', mat: 30000 });
    m.addMark({ item: sp, sheet: nk, pts: [{ x: 220, y: 250 }] });
  }, [ids, newKey]);
  await page.waitForTimeout(400);
  await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-act="export-qchanges"]');
  await page.waitForSelector('dialog[open] [data-qc-table]');
  await shot('qc-02-table.png');
  ok((await txt('dialog[open] [data-qc-from]')).startsWith('rev-old, page 1, 2026-01-19') && (await txt('dialog[open] [data-qc-to]')).startsWith('rev-new, page 1'), 'the table names the two revisions and a date', [await txt('dialog[open] [data-qc-from]'), await txt('dialog[open] [data-qc-to]')]);
  const w = await cells('Rev walls'), o = await cells('Rev outlets'), s = await cells('Rev sprinklers'), z = await cells('Rev slab').catch(() => null);
  // hand case: 500 units / 18 = 27.78 LF before; 560 / 18 = 31.11 LF now; +3.33 = +12.0%; $5.00 a foot: 13,889 to 15,556 cents = +$16.67
  ok(w.before === '27.78' && w.now === '31.11' && w.diff === '+3.33' && w.pct === '+12.0%' && w.money === '+$16.67' && w.status === 'changed', 'walls 27.78 to 31.11 LF, +3.33, +12.0%, +$16.67', w);
  ok(o.before === '1' && o.now === '2' && o.diff === '+1' && o.pct === '+100.0%' && o.money === '+$12.50', 'outlets 1 to 2, +100.0%, +$12.50', o);
  ok(s.status === 'new' && s.before === '' && s.now === '1' && s.money === '+$3.00' && s.pct === '', 'a new item is marked with nothing before, +$3.00', s);
  ok((await row('Rev sprinklers').locator('.tc-qc-tag').innerText()).trim() === 'New', 'and tagged New');
  const net = await txt('dialog[open] [data-qc-net-money]');
  ok(net === '+$32.17', 'the foot: net change in money +$32.17 (16.67 + 12.50 + 3.00)', net);
  ok(/1 new, 0 gone, 2 changed/.test(await txt('dialog[open] [data-qc-counts]')), 'the foot counts the items', await txt('dialog[open] [data-qc-counts]'));
  const slabRows = await page.locator('dialog[open] [data-qc-row]', { hasText: 'Rev slab' }).count();
  await page.check('dialog[open] [data-qc-hide]');
  ok(await page.locator('dialog[open] [data-qc-row]').count() === 3, 'Hide unchanged leaves the 3 that changed (' + slabRows + ' unchanged hidden)', await page.locator('dialog[open] [data-qc-row]').count());
  await page.uncheck('dialog[open] [data-qc-hide]');

  console.log('\nSave as CSV, XLSX and a PDF page');
  const csvFile = await download(() => page.click('dialog[open] [data-key="csv"]'));
  const pc = (l) => { const o = []; let c = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
  const csv = fs.readFileSync(csvFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(pc);
  const crow = (n) => csv.find((r) => r[0] === n);
  ok(csv[0][0] === 'Quantity changes' && crow('From')[1] === 'rev-old, page 1, 2026-01-19' && crow('To')[1] === 'rev-new, page 1, 2026-01-19', 'the CSV names the two revisions', [csv[0], crow('From'), crow('To')]);
  ok(crow('Rev walls').join('|') === 'Rev walls|Changed|LF|27.78|31.11|3.33|12|16.67', 'the walls line reads back from the CSV', crow('Rev walls'));
  ok(crow('Rev sprinklers')[1] === 'New' && crow('Rev sprinklers')[3] === '' && crow('Rev sprinklers')[7] === '3.00', 'the new item reads back', crow('Rev sprinklers'));
  ok(crow('Net change in money')[7] === '32.17', 'the net change reads back: 32.17', crow('Net change in money'));
  await page.waitForSelector('dialog[open] [data-qc-table]');
  const xl = await download(() => page.click('dialog[open] [data-key="xlsx"]'));
  ok(/No errors detected/.test(execFileSync('unzip', ['-t', xl], { encoding: 'utf8' })) && /Rev walls/.test(execFileSync('unzip', ['-p', xl, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' })), 'the XLSX unzips and holds the walls');
  await page.waitForSelector('dialog[open] [data-qc-table]');
  const pdf = await download(() => page.click('dialog[open] [data-key="pdf"]'));
  const ptxt = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
  ok(/Quantity changes/.test(ptxt) && /rev-old, page 1, 2026-01-19/.test(ptxt) && /Rev walls\s+Changed\s+LF\s+27\.78\s+31\.11\s+3\.33\s+12\s+16\.67/.test(ptxt), 'the PDF page reads back: revisions, dates and the walls line', ptxt.split('\n').filter((l) => /Rev walls|rev-old/.test(l)));
  ok(/Net change in money\s+.*32\.17/.test(ptxt), 'and the net change');
  fs.copyFileSync(pdf, path.join(SHOTS, 'qc-changes.pdf')); fs.copyFileSync(csvFile, path.join(SHOTS, 'qc-changes.csv'));

  console.log('\nTwo saved takeoff files, one against the other');
  await page.waitForSelector('dialog[open] [data-qc-table]');
  await T(([text]) => {
    window.showOpenFilePicker = async () => [{ kind: 'file', name: 'earlier.takeoffcraft', getFile: async () => new File([text], 'earlier.takeoffcraft', { type: 'application/json', lastModified: Date.UTC(2026, 0, 19) }), requestPermission: async () => 'granted', queryPermission: async () => 'granted' }];
  }, [earlier]);
  await page.click('dialog[open] [data-key="file"]');
  await page.waitForFunction(() => /earlier\.takeoffcraft/.test(document.querySelector('dialog[open] [data-qc-from]')?.textContent || ''), null, { timeout: 15000 });
  const w2 = await cells('Rev walls');
  ok(w2.status === 'changed' && w2.diff === '+3.33' && w2.money === '+$16.67', 'the same table for the saved file against this one', w2);
  ok(await txt('dialog[open] [data-qc-net-money]') === '+$32.17', 'with the same net change');
  await shot('qc-03-two-files.png');
  await page.click('dialog[open] [data-key="cancel"]');

  console.log('\nA line selects its marks');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-act="export-qchanges"]');
  await page.waitForSelector('dialog[open] [data-qc-table]');
  await showSheet('rev-new, page 1').catch(() => {});
  await page.locator('dialog[open] [data-qc-row]', { hasText: 'Rev walls' }).locator('button').first().click();
  await page.waitForTimeout(700);   // FX.1123: the panel stays open beside the drawing
  ok(await page.locator('dialog[open][data-qc-panel]').count() === 1, 'FX.1123: the panel stays open after a line is clicked');
  await page.click('dialog[open] [data-key="cancel"]');
  const sel = await T(([w]) => ({ sel: window.takeoffcraft.selection().length, expect: window.takeoffcraft.model.state.marks.filter((m) => m.item === w && m.sheet === window.takeoffcraft.sheet()).length }), [ids.w]);
  ok(sel.sel === 2 && sel.expect === 2, 'clicking the walls line selects its 2 marks on the sheet (the panel stays)', sel);
  await shot('qc-04-marks-selected.png');

  console.log('\nSave and reopen');
  const saved = await T(() => JSON.stringify(window.takeoffcraft.model.toJSON()));
  ok(/"qchg"/.test(saved) && JSON.parse(saved).qchg.old.name === 'rev-old, page 1', 'the file holds the record');
  await T(() => { window.takeoffcraft.model.markSaved(); });
  await page.setInputFiles('[data-file-project]', { name: 'saved.takeoffcraft', mimeType: 'application/json', buffer: Buffer.from(saved) });
  await page.waitForFunction(() => window.takeoffcraft.model.state.items.some((i) => i.name === 'Rev sprinklers'), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  ok(await T(() => window.takeoffcraft.model.state.qchg?.before.lines.length) === rec.n, 'reopened: the record is there');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-act="export-qchanges"]');
  await page.waitForSelector('dialog[open] [data-qc-table]');
  ok((await cells('Rev walls')).money === '+$16.67' && await txt('dialog[open] [data-qc-net-money]') === '+$32.17', 'and the table is the same after reopening');
  await page.click('dialog[open] [data-key="cancel"]');
  // a file with no record: Export says so and offers the file compare
  await T(() => { const m = window.takeoffcraft.model; m.state.qchg = undefined; delete m.state.qchg; });
  await page.click('[data-export-menu] > summary'); await page.click('[data-export-menu] [data-act="export-qchanges"]');
  await page.waitForSelector('dialog[open]');
  ok(await page.locator('dialog[open] [data-qc-table]').count() === 0 && /No revision has been moved yet/.test(await txt('dialog[open] .tc-ask-text')) && await page.locator('dialog[open] [data-key="file"]').count() === 1, 'with no record the dialog says so and offers the compare with a file');
  await page.click('dialog[open] [data-key="cancel"]');

  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
