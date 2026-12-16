#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-attachments.mjs — MW.691 on https://getcadcraft.com/lab/partcraft and /lab/modelcraft, real clicks, keys and file
 * pickers: attach a PDF and a PNG, rename, remove, undo each, drop, refuse a 30 MB file, save, open the file in a clean
 * browser profile, open a copy and save a copy; then an assembly's own list. No large file is written to disk.
 *   tools/gpu-remote/run.sh --session mw691 --lab -- tools/partcraft-test/browser-attachments.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw691'); fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpBhwAAAABJRU5ErkJggg==', 'base64');

const ONLY = process.argv[2] || '';   // 'partcraft' or 'modelcraft' runs that half only
const browser = await launch({ webgl: true });
const problems = [];
async function fresh(app) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { delete window.showSaveFilePicker; delete window.showOpenFilePicker; localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('  note ' + app + ' HTTP ' + r.status() + ' ' + r.url().slice(0, 140)); });
  await page.goto(BASE + '/lab/' + app, { waitUntil: 'networkidle' });
  await page.waitForFunction((a) => window[a] && (a === 'partcraft' ? window[a].regen : window[a].model), app, { timeout: 90000 });
  await page.waitForSelector('[data-attachments]', { state: 'attached', timeout: 30000 });
  return { ctx, page };
}
const wait = (page, ms = 500) => page.waitForTimeout(ms);
const names = (page) => page.$$eval('[data-attach-name]', (l) => l.map((i) => i.value));
/** ModelCraft's frame folds right-panel sections: open ours by its header, as a person would. */
const unfold = async (page) => {
  await wait(page, 1500);
  if (await page.locator('[data-attach-add]').isVisible()) return;
  console.log('  note the Attachments section was folded: clicking its header');
  await page.locator('[data-attach-sec] h2, .mc-right :is(h2, h3, button, span):text-is("Attachments")').first().click(); await wait(page, 700);
};
const onTop = (page, sel) => page.locator(sel).first().evaluate((b) => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return Math.round(r.x) + ',' + Math.round(r.y) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + (e === b ? ' on top' : ' covered by ' + (e ? e.outerHTML.slice(0, 200) : 'nothing (off screen)')); });
const pick = async (page, files) => {
  await unfold(page);
  console.log('  note Add button ' + await onTop(page, '[data-attach-add]'));
  await page.screenshot({ path: path.join(OUT, 'shots', 'before-pick.png') });
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.click('[data-attach-add]')]);
  await fc.setFiles(files); await wait(page, 700);
};
const sized = (page, name, mb, how = 'drop') => page.evaluate(({ name, mb }) => {
  const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(mb * 1048576)], name, { type: 'application/octet-stream' }));
  const box = document.querySelector('[data-attachments]');
  box.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, { name, mb }).then(() => wait(page, 900));
const refused = (page) => page.$eval('[data-attach-refused]', (e) => e.textContent).catch(() => '');
const download = async (page, act, to) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), act()]);
  const p = path.join(OUT, to || dl.suggestedFilename()); await dl.saveAs(p); return { path: p, name: dl.suggestedFilename() };
};
const unfocus = (page) => page.evaluate(() => document.activeElement?.blur());
const undo = async (page) => { await unfocus(page); await page.keyboard.press('Control+z'); await wait(page, 800); };

/** The list itself, the same in both apps. */
async function listTests(app, page) {
  await pick(page, [{ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: PDF }, { name: 'diagram.png', mimeType: 'image/png', buffer: PNG }]);
  ok(JSON.stringify(await names(page)) === '["worksheet.pdf","diagram.png"]', app + ': picked PDF and PNG are listed: ' + (await names(page)));
  ok((await page.$$eval('[data-attach-size]', (l) => l.map((e) => e.textContent))).join('|') === `${PDF.length} B|${PNG.length} B`, app + ': sizes shown');
  const first = page.locator('[data-attach-name]').first();
  await first.fill('lesson 1.pdf'); await first.press('Enter'); await wait(page);
  ok((await names(page))[0] === 'lesson 1.pdf', app + ': renamed');
  await undo(page); ok((await names(page))[0] === 'worksheet.pdf', app + ': one Undo takes the name back');
  await page.locator('[data-attach-remove]').nth(1).click(); await wait(page);
  ok((await names(page)).length === 1, app + ': removed with ×');
  await undo(page); ok((await names(page)).length === 2, app + ': one Undo brings it back');
  await sized(page, 'table.bin', 1);
  ok((await names(page)).length === 3, app + ': a dropped file is added');
  await undo(page); ok((await names(page)).length === 2, app + ': one Undo takes the dropped file out');
  await sized(page, 'film.mp4', 30);
  const why = await refused(page);
  ok((await names(page)).length === 2 && /film\.mp4/.test(why) && /30 MB/.test(why) && /at most 10 MB/.test(why), app + ': a 30 MB file is refused: ' + why);
  await sized(page, 'a.bin', 9); await sized(page, 'b.bin', 9); await sized(page, 'c.bin', 9);
  const why2 = await refused(page);
  ok((await names(page)).length === 4 && /c\.bin/.test(why2) && /at most 25 MB/.test(why2), app + ': past 25 MB in all is refused: ' + why2);
  await page.locator('[data-attachments]').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: path.join(OUT, 'shots', app + '-list.png') });
  await undo(page); await undo(page);
  ok(JSON.stringify(await names(page)) === '["worksheet.pdf","diagram.png"]', app + ': back to the two files');
}

/** In the clean profile: both listed; Open a copy shows the PDF; Save a copy gives the same bytes. */
async function reopened(app, ctx, page) {
  ok(JSON.stringify(await names(page)) === '["worksheet.pdf","diagram.png"]', app + ': a clean profile lists both after opening the saved file: ' + (await names(page)));
  const opens = [];
  ctx.on('page', (p) => { p.on('download', (d) => opens.push({ url: d.url(), page: p })); });
  await unfold(page);
  const open = page.locator('[data-attach-open]').first();
  console.log('  note Open button ' + await onTop(page, '[data-attach-open]'));
  await page.screenshot({ path: path.join(OUT, 'shots', app + '-reopened.png') });
  const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 30000 }), open.click({ timeout: 10000 })]);
  popup.on('download', (d) => opens.push({ url: d.url() }));
  await popup.waitForTimeout(2500);
  const url = popup.isClosed() ? (opens[0]?.url || '') : popup.url();
  const shown = url.startsWith('blob:') || opens.some((o) => o.url.startsWith('blob:'));
  const blobUrl = url.startsWith('blob:') ? url : opens[0]?.url;
  const got = blobUrl ? await page.evaluate(async (u) => { const r = await fetch(u).catch(() => null); if (!r) return null; const b = await r.arrayBuffer(); return { type: r.headers.get('content-type'), n: b.byteLength }; }, blobUrl) : null;
  ok(shown && got?.type === 'application/pdf' && got.n === PDF.length, app + `: Open a copy opens the PDF in a new tab (${got?.type}, ${got?.n} B, ${opens.length ? 'handed to the browser as a download' : 'shown in the tab'})`);
  if (!popup.isClosed()) { await popup.screenshot({ path: path.join(OUT, 'shots', app + '-pdf.png') }).catch(() => {}); await popup.close(); }
  const c = await download(page, () => page.locator('[data-attach-save]').nth(1).click(), app + '-copy.png');
  ok(c.name === 'diagram.png' && fs.readFileSync(c.path).equals(PNG), app + ': Save a copy writes the same bytes under its name');
}

try {
  let ctx, page;
  if (ONLY !== 'modelcraft') {
  // ---- PartCraft
  ({ ctx, page } = await fresh('partcraft'));
  console.log('machine: ' + await machine(page));
  await page.click('[data-hint-sample]'); await page.evaluate(() => window.partcraft.built()); await wait(page, 1500);
  await listTests('partcraft', page);
  await unfocus(page);
  const saved = await download(page, () => page.keyboard.press('Control+s'));
  const j = JSON.parse(fs.readFileSync(saved.path, 'utf8'));
  ok(j.attachments?.length === 2 && j.attachments[0].data === PDF.toString('base64') && j.version >= 77, `partcraft: the saved file holds them (version ${j.version}, ${saved.name})`);
  await ctx.close();
  ({ ctx, page } = await fresh('partcraft'));
  await page.setInputFiles('[data-file]', saved.path); await wait(page, 1000); await page.evaluate(() => window.partcraft.built()); await wait(page, 1500);
  await reopened('partcraft', ctx, page);
  // the assembly keeps its own list
  await page.evaluate(() => document.querySelector('[data-cmd="asm-new"]').click()); await wait(page, 2000);
  for (const b of await page.$$('dialog[open] button.is-primary')) { await b.click().catch(() => {}); await wait(page, 1000); }
  await page.waitForSelector('#pc-asm-name', { timeout: 15000 });
  ok((await names(page)).length === 0, 'partcraft: a new assembly starts with its own empty list');
  await pick(page, [{ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') }]);
  const asmSaved = await download(page, () => page.evaluate(() => document.querySelector('[data-cmd="save"]').click()));
  const a = JSON.parse(fs.readFileSync(asmSaved.path, 'utf8'));
  ok(a.format === 'partcraft-assembly' && a.attachments?.length === 1 && a.version >= 22, `partcraft: the assembly file holds its list (version ${a.version})`);
  await undo(page); ok((await names(page)).length === 0, 'partcraft: one Undo in the assembly');
  await ctx.close();
  ({ ctx, page } = await fresh('partcraft'));
  await page.setInputFiles('[data-file]', asmSaved.path); await wait(page, 4000);
  ok(JSON.stringify(await names(page)) === '["sheet.csv"]', 'partcraft: the assembly opens with its list: ' + (await names(page)));
  await ctx.close();
  }

  // ---- ModelCraft
  if (ONLY !== 'partcraft') {
  ({ ctx, page } = await fresh('modelcraft'));
  await listTests('modelcraft', page);
  const mc = await download(page, () => page.evaluate(() => document.querySelector('[data-act="save"]').click()));
  const m = JSON.parse(fs.readFileSync(mc.path, 'utf8'));
  ok(m.attachments?.length === 2 && m.attachments[1].data === PNG.toString('base64'), `modelcraft: the saved file holds them (${mc.name}, version ${m.version})`);
  await page.evaluate(() => document.querySelector('[data-act="new"]').click()); await wait(page, 1500);
  for (const b of await page.$$('dialog[open] button.is-primary')) { await b.click().catch(() => {}); await wait(page, 500); }
  ok((await names(page)).length === 0, 'modelcraft: New starts with no files');
  await ctx.close();
  ({ ctx, page } = await fresh('modelcraft'));
  await page.setInputFiles('[data-file-open]', mc.path); await wait(page, 2500);
  await reopened('modelcraft', ctx, page);
  await ctx.close();
  }
} catch (e) { fail++; console.log('  FAIL stopped: ' + (e.stack || e.message)); }
ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 6).join(' | ') : ''));
await browser.close();
console.log(`browser-attachments: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
