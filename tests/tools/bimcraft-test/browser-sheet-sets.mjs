#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheet-sets.mjs: MW.301 in /lab/bimcraft, headless, real clicks. node tools/bimcraft-test/browser-sheet-sets.mjs [--shots <dir>]
 * Run as root (a session minted for its own test admin). One room, six sheets, then the acceptance steps:
 *   0 an older project: Sets and publish lists no sets and no receipts
 *   1 make "Permit set" with four sheets in a chosen order; save the model, reopen it: the set is there
 *   2 publish as one PDF: the preview shows four pages; the PDF has four pages in that order and four bookmarks
 *   3 publish as a PDF per sheet and as DXF per sheet: a zip each, files named number - title - revision
 *   4 Receipts lists the three publishes with page counts; record an issue for the same four sheets: the issue shows the receipt
 *   5 delete one sheet of the set: the set has three
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'bimsheetsets'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + (process.env.V09_DEBUG ? ' @ ' + String(e.stack || '').split('\n').slice(1, 9).map((l) => l.replace(/https:\/\/getcadcraft.com\/assets\/apps\/bimcraft\/dev\//, '').trim()).join(' | ') : '')));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.workstyle'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
async function newBuilding(name, n = 2, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  if (await page.isVisible('[data-new-levels]')) { await page.fill('[data-new-levels]', String(n)); await page.fill('[data-new-height]', h + ' mm'); }
  await page.click('[data-new-ok]');
  await waitStatus(/^New building /);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
}
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
// a click on the plan at a plan point; through the plan's own click handler, since the Draw bar can sit over a fitted empty plan's origin
const planClick = async (x, y) => { await page.evaluate(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); };
const room = async (x0, y0, x1, y1) => {
  for (let tryN = 0; tryN < 2; tryN++) {
    const n0 = await page.evaluate(() => window.bimcraftPlan.state.data?.walls.length || 0);
    await page.mouse.move(5, 5); await page.waitForTimeout(400);   // the status line fades before the first click
    // the room in the middle of the plan's canvas (dev's floating Draw bar can leave a fitted empty plan's origin under it)
    await page.evaluate(([x0, y0, x1, y1]) => { const st = document.querySelector('.bc-stage'); if (st) st.scrollTop = 0; const pv = window.bimcraftPlan.view; const r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / (x1 - x0), r.height / 2 / (y1 - y0)) * 0.7; pv.cx = (x0 + x1) / 2; pv.cy = (y0 + y1) / 2 - r.height * 0.15 / pv.scale; pv.render(); }, [x0, y0, x1, y1]);
    await tool('wall'); await planClick(x0, y0); await planClick(x1, y0); await planClick(x1, y1); await planClick(x0, y1); await planClick(x0, y0); await page.keyboard.press('Escape'); await settled();
    // a plan click can land on the Materials button of the Draw bar (the bar overlaps the fitted empty plan): close what it opened
    await page.evaluate(() => document.querySelectorAll('dialog[data-material-library][open]').forEach((d) => d.close()));
    if ((await page.evaluate(() => window.bimcraftPlan.state.data?.walls.length || 0)) > n0) return;
    if (process.env.V09_DEBUG) { const [px, py] = await at(x0, y0); console.log('    (room: no wall', px, py, await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + ' ' + (e.getAttribute('data-status') !== null) : null; }, [px, py]), JSON.stringify(await page.evaluate(() => ({ tool: window.bimcraftPlan.state.tool, on: window.bimcraftPlan.state.on, st: document.querySelector('[data-status]')?.textContent }))), ')'); await shot(page, 'room-' + tryN); }
  }
};
const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(sel)]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
/** A Draw tool inside its menu (the Build menu is a <details>), as a person opens the menu and picks it. */
const tool = async (name) => { await page.evaluate((n) => { const b = document.querySelector(`[data-mtool="${n}"]`); b.closest('details')?.setAttribute('open', ''); b.click(); b.closest('details')?.removeAttribute('open'); }, name); };
const levels = () => page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
/** A module of the build, read in the page (ops are plain functions of the editor). */
const M = (name) => `/assets/apps/bimcraft/dev/${name}`;
const inPage = (fn, arg) => page.evaluate(fn, arg);

async function makeSheet(number, paper, x, y, title = '') {
  await inPage(() => window.bimcraftViews.api.openSheet(null));
  await page.waitForSelector('[data-sh-dialog][open]');
  await page.fill('[data-sh-number]', number);
  if (title) await page.fill('[data-sh-title]', title);
  await page.selectOption('[data-sh-paper]', paper);
  await page.click('[data-sh-add^="plan:"]');
  await page.waitForSelector('[data-sh-scale-typed]');
  await page.fill('[data-sh-scale-typed]', '1:100'); await page.press('[data-sh-scale-typed]', 'Enter');
  await page.waitForFunction(() => /1:100/.test(document.querySelector('[data-sh-stage]')?.textContent || ''), null, { timeout: 15000 });
  await page.fill('[data-sh-pos="x"]', String(x)); await page.press('[data-sh-pos="x"]', 'Enter');
  await page.fill('[data-sh-pos="y"]', String(y)); await page.press('[data-sh-pos="y"]', 'Enter');
  await page.waitForFunction((x) => document.querySelector('[data-sh-pos="x"]')?.value === String(x), x);
  await page.click('[data-sh-save]');
  await settled();
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'shs-'));
const inPage2 = inPage;
const sheetIds = () => inPage(() => window.bimcraftViews.state.sheets.map((s) => s.id));
const mine = (all) => all.slice(-6);   // a new building already has a first sheet of its own: the six made here are the last six
const openSheetsDialog = async (which = 'own') => {
  await inPage(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-sheets-dlg][open]');
  await page.selectOption('[data-res-shwhich]', which);
  await page.waitForFunction(() => document.querySelectorAll('[data-res-shlist] button').length >= 1, null, { timeout: 120000 });
  if (!(await page.isVisible('[data-shs]'))) await page.click('[data-res-shsets]');
  await page.waitForSelector('[data-shs] [data-shs-set]');
};
const closeSheets = () => inPage(() => document.querySelector('[data-res-sheets-dlg]').close());
const setRows = () => page.$$eval('[data-shs-row]', (r) => r.filter((x) => x.querySelector('input').checked).map((x) => x.dataset.shsRow));
/** the names inside a stored zip, in order */
function zipNames(buf) { const out = []; let i = 0; while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) { const n = buf.readUInt16LE(i + 26), sz = buf.readUInt32LE(i + 18); out.push(buf.slice(i + 30, i + 30 + n).toString('utf8')); i += 30 + n + sz; } return out; }
const publishDl = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-shs-publish]')]); const f = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f); await page.waitForFunction(() => /Published/.test(document.querySelector('[data-shs-msg]')?.textContent || ''), null, { timeout: 60000 }); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(f) }; };

try {
  await fresh();
  await newBuilding('Sets');
  await room(0, 0, 8000, 5000);
  const NAMES = [['A-101', 'Ground plan'], ['A-102', 'First plan'], ['A-103', 'Roof plan'], ['A-104', 'Site plan'], ['A-105', 'Details'], ['A-106', 'Notes']];
  for (const [i, [n, t]] of NAMES.entries()) await makeSheet(n, 'a3', 120 + i * 10, 150, t);
  const allIds = await sheetIds(), ids = mine(allIds);
  ok(allIds.length >= 6, 'six sheets made', allIds.join());
  // 0
  await openSheetsDialog();
  ok(await page.$$eval('[data-shs-set] option', (o) => o.length) === 1 && await page.isVisible('[data-shs-receipts-none]'), '0: a project with no sets lists only All sheets and no receipts');
  ok(await page.$$eval('[data-shs-page]', (p) => p.length) === allIds.length, '0: All sheets previews every sheet');
  // 1
  await page.fill('[data-shs-name]', 'Permit set'); await page.click('[data-shs-new]');
  await page.waitForSelector('[data-shs-tick]:not([disabled])');
  for (const k of [3, 0, 2, 1]) { await page.check(`[data-shs-tick="${ids[k]}"]`); await page.waitForTimeout(150); }
  ok((await setRows()).join() === [ids[3], ids[0], ids[2], ids[1]].join(), '1: the set holds four sheets in the chosen order', (await setRows()).join());
  // reorder with the arrow: move A-102 (last) up one
  await page.click(`[data-shs-row="${ids[1]}"] [data-shs-up]`);
  ok((await setRows()).join() === [ids[3], ids[0], ids[1], ids[2]].join(), '1: an arrow moves a sheet up');
  await page.click(`[data-shs-row="${ids[2]}"] [data-shs-up]`);   // back: A-104, A-101, A-103, A-102
  ok((await setRows()).join() === [ids[3], ids[0], ids[2], ids[1]].join(), '1: and back');
  await settled(); await shot(page, 'ss-1-set');
  // save the model, reopen it
  const b64 = await inPage(async () => { const e = window.bimcraftRes.api.ed(); const bytes = await e.save(); const u = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes; let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); });
  const ifcFile = path.join(TMP, 'sets.ifc'); fs.writeFileSync(ifcFile, Buffer.from(b64, 'base64'));
  await fresh();
  await page.setInputFiles('[data-file]', ifcFile);
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
  await openSheetsDialog();
  const opts = await page.$$eval('[data-shs-set] option', (o) => o.map((x) => x.textContent));
  await page.selectOption('[data-shs-set]', { label: 'Permit set' });
  const ids2 = mine(await sheetIds());
  ok(opts.includes('Permit set') && (await setRows()).join() === [ids2[3], ids2[0], ids2[2], ids2[1]].join(), '1: reopened, the set is there with its four sheets in order', opts.join() + ' | ' + (await setRows()).join());
  // 2: one PDF
  const mid = ids2;
  ok(await page.$$eval('[data-shs-page]', (p) => p.length) === 4, '2: the preview shows four pages');
  await shot(page, 'ss-2-preview');
  const one = await publishDl();
  const txt = one.bytes.toString('latin1');
  ok(/\.pdf$/.test(one.name) && (txt.match(/\/Type \/Page /g) || []).length === 4 && (txt.match(/\/Dest \[/g) || []).length === 4, '2: one PDF, four pages, four bookmarks: ' + one.name);
  const titles = [...txt.matchAll(/\/Title \((A-1\d\d [^)]*)\)/g)].map((m) => m[1]);
  ok(titles.join('|') === 'A-104 Site plan|A-101 Ground plan|A-103 Roof plan|A-102 First plan', '2: the bookmarks follow the set order', titles.join('|'));
  // 3: a PDF per sheet
  await page.selectOption('[data-shs-out]', 'pdf-each');
  const each = await publishDl();
  const en = zipNames(each.bytes);
  ok(/\.zip$/.test(each.name) && en.length === 4 && en[0] === 'A-104 - Site plan.pdf' && en.every((n) => /^A-10\d - .+\.pdf$/.test(n)), '3: a zip of four PDFs named number - title: ' + en.join(', '));
  await page.selectOption('[data-shs-out]', 'cad-each');
  await page.selectOption('[data-shs-cad]', 'dxf');
  ok(/true size|plans, elevations and sections/.test(await page.textContent('[data-shs-outnote]')), '3: the dialog says what a CAD file holds');
  const cad = await publishDl();
  const cn = zipNames(cad.bytes);
  ok(cn.length === 4 && cn.every((n) => /^A-10\d - .+\.dxf$/.test(n)), '3: a zip of four DXF files named number - title: ' + cn.join(', '));
  // 4: receipts
  const rec = await page.$$eval('[data-shs-receipt]', (r) => r.map((x) => x.querySelector('span').textContent));
  ok(rec.length === 3 && /4 pages/.test(rec[0]) && /4 pages/.test(rec[2]) && /CAD files/.test(rec[0]) && /one PDF/.test(rec[2]), '4: Receipts lists the three publishes with page counts', rec.join(' || '));
  await shot(page, 'ss-4-receipts');
  await settled();
  const kept = await inPage(async () => { const SS = await import('/assets/apps/bimcraft/dev/sheet-sets.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftRes.api.ed(), w = new ModelWriter(e.W, e.api, e.mid); return { sets: SS.readSets(w).map((x) => x.name + ':' + x.sheets.length), receipts: SS.readReceipts(w).map((r) => r.out + ':' + SS.pagesOf(r)) }; });
  ok(kept.sets.join() === 'Permit set:4' && kept.receipts.length === 3, '4: the project holds the set and the three receipts', JSON.stringify(kept));
  // record an issue from the publish: the form offers the set's four sheets ticked
  await page.click('[data-shs-record]');
  await page.waitForSelector('[data-il-form]');
  const ticked = await page.$$eval('[data-il-sheet]', (c) => c.filter((x) => x.checked).map((x) => x.value));
  ok(ticked.length === 4 && [ids2[3], ids2[0], ids2[2], ids2[1]].every((k) => ticked.includes(k)), '4: Record an issue from a publish offers the four sheets of the set ticked', ticked.join());
  await page.setChecked('[data-il-snapshot]', false);
  await page.click('[data-il-issue-go]');
  await page.waitForSelector('[data-il-issue-row]', { timeout: 60000 });
  const note = await page.$$eval('[data-il-issue-note]', (n) => n.map((x) => x.textContent));
  ok(note.length === 3 && note.some((x) => /one PDF, 4 pages/.test(x)) && note.every((x) => /^Published \d{4}-\d\d-\d\d, /.test(x)), '4: the issue lists the three receipts', JSON.stringify(note) + ' ' + (await page.textContent('[data-il-issues]')).slice(0, 300));
  await shot(page, 'ss-4-issue');
  // 5: delete a sheet of the set
  await inPage((id) => window.bimcraftViews.api.openSheet(id), mid[1]);
  await page.waitForSelector('[data-sh-dialog][open]');
  await page.click('[data-sh-delete]').catch(() => {});
  await page.waitForTimeout(500);
  if (await page.isVisible('[data-sh-dialog][open]')) { const b = await page.$('[data-sh-delete-ok], [data-sh-confirm]'); if (b) await b.click(); }
  await settled();
  const left = await sheetIds();
  ok(left.length === allIds.length - 1 && !left.includes(mid[1]), '5: a sheet is deleted', left.join());
  await openSheetsDialog();
  await page.selectOption('[data-shs-set]', { label: 'Permit set' });
  ok((await setRows()).length === 3, '5: the set has three sheets now', (await setRows()).join());
  await shot(page, 'ss-5-three');
  const real = problems.filter((p) => !/favicon|ERR_ABORTED|status of 429/.test(p));
  ok(!real.length, 'no console errors', real.join(' | ').slice(0, 300));
} catch (e) {
  fail++; console.log('  FAIL crashed: ' + e.message.split('\n').slice(0, 3).join(' / '));
  if (problems.length) console.log('  console: ' + problems.slice(0, 5).join(' | '));
  try { await shot(page, 'ss-crash'); } catch (x) { /* none */ }
} finally {
  await browser.close();
  console.log(`sheet sets in the browser: ${pass} passed, ${fail} failed`);
}
process.exit(fail ? 1 : 0);
