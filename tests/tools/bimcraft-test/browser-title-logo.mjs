#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-title-logo.mjs: MW.1029 in /lab/bimcraft, headless, real clicks: the sheet checks in Sets and publish, a logo and revision rows in own title blocks, the library. node tools/bimcraft-test/browser-title-logo.mjs [--shots <dir>] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';   // /lab pages: the signed-in session comes from labCookie()
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const browser = await launch({ webgl: true });
const problems = [];
const setDefault = (pg) => { pg.setDefaultTimeout(20000); };
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
  await ctx.addCookies(labCookie());
  page = await ctx.newPage(); page.setDefaultTimeout(20000);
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

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tbl-'));
const sheetIds = () => inPage(() => window.bimcraftViews.state.sheets.map((s) => s.id));
const closeAll = () => inPage(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
const closeSheets = () => inPage(() => document.querySelector('[data-res-sheets-dlg]').close());
const openSheetsDialog = async () => {
  await inPage(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-sheets-dlg][open]');
  await page.selectOption('[data-res-shwhich]', 'own');
  await page.waitForFunction(() => document.querySelectorAll('[data-res-shlist] button').length >= 1, null, { timeout: 120000 });
  if (!(await page.isVisible('[data-shs]'))) await page.click('[data-res-shsets]');
  await page.waitForSelector('[data-shs] [data-shs-set]');
  await page.waitForSelector('[data-shs-page]');
};
const svgOf = (id) => page.$eval(`[data-shs-page="${id}"] .bc-shs-svg`, (x) => x.innerHTML);
const advice = () => page.$$eval('[data-shs-advice] li', (l) => l.map((x) => x.textContent.trim()));
const pageSvg = () => page.$$eval('[data-shs-page] .bc-shs-svg', (l) => l.map((x) => x.innerHTML));
/** a small PNG (solid, opaque) made here */
function png(w, h, rgba) {
  const crc = (b) => { let c, t = 0xffffffff; for (let n = 0; n < b.length; n++) { c = (t ^ b[n]) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t = (t >>> 8) ^ c; } return (t ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = rgba[0]; raw[o + 1] = rgba[1]; raw[o + 2] = rgba[2]; raw[o + 3] = rgba[3]; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const LOGO = path.join(TMP, 'logo.png'); fs.writeFileSync(LOGO, png(80, 40, [200, 30, 30, 255]));
const sheetDlgAddPlan = async (x, y) => {
  await page.click('[data-sh-add^="plan:"]');
  await page.waitForSelector('[data-sh-scale-typed]');
  await page.fill('[data-sh-scale-typed]', '1:100'); await page.press('[data-sh-scale-typed]', 'Enter');
  await page.fill('[data-sh-pos="x"]', String(x)); await page.press('[data-sh-pos="x"]', 'Enter');
  await page.fill('[data-sh-pos="y"]', String(y)); await page.press('[data-sh-pos="y"]', 'Enter');
  await page.waitForFunction((x) => document.querySelector('[data-sh-pos="x"]')?.value === String(x), x);
};
const moveView = async (i, x, y) => {
  await page.click(`[data-sh-view="${i}"]`);
  await page.fill('[data-sh-pos="x"]', String(x)); await page.press('[data-sh-pos="x"]', 'Enter');
  if (y !== undefined) { await page.fill('[data-sh-pos="y"]', String(y)); await page.press('[data-sh-pos="y"]', 'Enter'); }
  await page.waitForFunction((x) => document.querySelector('[data-sh-pos="x"]')?.value === String(x), x);
};
const openSheet = async (id) => { await inPage((i) => window.bimcraftViews.api.openSheet(i), id); await page.waitForSelector('[data-sh-dialog][open]'); };
const saveSheet = async () => { await page.click('[data-sh-save]'); await settled(); };
const formatsOf = () => inPage(async () => { const F = await import('/assets/apps/bimcraft/dev/sheet-formats.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftRes.api.ed(), w = new ModelWriter(e.W, e.api, e.mid); return F.readFormats(w).titleBlocks.filter((b) => !b.builtin).map((b) => ({ id: b.id, name: b.name, place: b.place, logo: b.logo ? { w: b.logo.w, h: b.logo.h, head: b.logo.image.slice(0, 22) } : null, revisions: b.revisions || 0 })); });

let sid, adv, svg, libFile, libJson, f, nb;
const WATCH = setTimeout(() => { console.log('  FAIL watchdog: the run took more than 8 minutes'); console.log(`title block logo in the browser: ${pass} passed, ${fail + 1} failed`); process.exit(1); }, 480000);
try {
  await fresh();
  await newBuilding('TitleLogo');
  await room(0, 0, 8000, 5000);
  try { await closeAll();
  // ---- acceptance 1 and 2: overlap and off the page, one sheet with two plans
  await page.click('[data-pb-newsheet]');
  await page.waitForSelector('[data-sh-dialog][open]');
  await page.fill('[data-sh-number]', 'A-101'); await page.fill('[data-sh-title]', 'Plans');
  await page.selectOption('[data-sh-paper]', 'a3');
  await sheetDlgAddPlan(120, 150);
  await sheetDlgAddPlan(300, 150);
  await saveSheet();
  await openSheetsDialog();
  adv = await advice();
  ok(!adv.some((a) => /overlap|outside|did not fit/.test(a)), '1: two plans apart: nothing about overlap, the page or the title (' + adv.join(' | ') + ')');
  await closeSheets();
  sid = (await sheetIds()).slice(-1)[0];
  await openSheet(sid); await moveView(1, 130); await saveSheet();
  await openSheetsDialog(); adv = await advice();
  ok(adv.some((a) => /A-101.*two views overlap/.test(a)), '1: dragged over the other: overlap with the sheet number', adv.join(' | '));
  ok(adv.filter((a) => /overlap/.test(a)).every((a) => /\(.+ and .+\)/.test(a)), '1: and both view titles', adv.join(' | '));
  await shot(page, 'tl-1-overlap');
  await closeSheets();
  await openSheet(sid); await moveView(1, 300); await saveSheet();
  await openSheetsDialog(); adv = await advice();
  ok(!adv.some((a) => /overlap/.test(a)), '1: apart again: gone', adv.join(' | '));
  await closeSheets();
  await openSheet(sid); await moveView(1, 405); await saveSheet();
  await openSheetsDialog(); adv = await advice();
  ok(adv.some((a) => /A-101.*outside the drawing area/.test(a)), '2: half outside the border: off the sheet', adv.join(' | '));
  await shot(page, 'tl-2-offpage');
  await closeSheets();
  await openSheet(sid); await moveView(1, 300); await saveSheet();
  await openSheetsDialog(); adv = await advice();
  ok(!adv.some((a) => /outside/.test(a)), '2: back inside: gone', adv.join(' | '));
  await closeSheets();
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 1 and 2: overlap and off the page, one sh): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 8: a 3 MB JPEG is refused with the limit in words
  await openSheet(sid);
  await page.click('[data-sh-formats]'); await page.waitForSelector('[data-sf-dialog][open]');
  const big = path.join(TMP, 'big.jpg'); fs.writeFileSync(big, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3 * 1024 * 1024, 7)]));
  await page.setInputFiles('[data-sf-newlogofile]', big);
  await page.waitForFunction(() => /KB/.test(document.querySelector('[data-sf-dialog] .bc-input-err')?.textContent || ''), null, { timeout: 15000 });
  ok(/146 KB/.test(await page.textContent('[data-sf-dialog] .bc-input-err')) && !(await page.$('[data-sf-logo-img]')), '8: a 3 MB JPEG is refused with the limit in words');
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 8: a 3 MB JPEG is refused with the limit ): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try {
  // -- acceptance 4: a column title block with a logo and three revision rows, a strip one with the same logo
  await page.fill('[data-sf-tname]', 'Column'); await page.selectOption('[data-sf-tplace]', 'right'); await page.fill('[data-sf-tsize]', '50'); await page.fill('[data-sf-tfields]', 'Client*\nDrawn by');
  await page.setInputFiles('[data-sf-newlogofile]', LOGO);
  await page.waitForSelector('[data-sf-staged] [data-sf-logo-img]');
  await page.fill('[data-sf-trevrows]', '3');
  await page.click('[data-sf-addtb]'); await page.waitForSelector('[data-sf-item="titleblock-1"]');
  ok(/./.test(await page.getAttribute('[data-sf-item="titleblock-1"] [data-sf-logo-img]', 'src')) && (await page.inputValue('[data-sf-revrows="titleblock-1"]')) === '3', '4: the column is in the list with its logo and 3 revision rows');
  await page.fill('[data-sf-tname]', 'Strip'); await page.selectOption('[data-sf-tplace]', 'bottom'); await page.fill('[data-sf-tsize]', '18'); await page.fill('[data-sf-tfields]', 'Client');
  await page.setInputFiles('[data-sf-newlogofile]', LOGO); await page.waitForSelector('[data-sf-staged] [data-sf-logo-img]');
  await page.click('[data-sf-addtb]'); await page.waitForSelector('[data-sf-item="titleblock-2"]');
  const own = await formatsOf();
  ok(own.length === 2 && own[0].logo?.head === 'data:image/png;base64,' && own[0].logo.w === 80 && own[0].revisions === 3 && own[1].logo && own[1].revisions === 0, '4: both kept in the model with the logo and its pixel size', JSON.stringify(own));
  await page.click('[data-sf-close]');
  await page.selectOption('[data-sh-tb]', 'titleblock-1');
  await page.waitForSelector('[data-sh-field="client"]');
  await page.fill('[data-sh-field="client"]', 'x'.repeat(10));
  const stage10 = await page.$eval('[data-sh-stage]', (e) => e.innerHTML);
  ok(/<image/.test(stage10), '4: the sheet shows the logo at the head of the column');
  const sizeOf = (html, s) => { const m = new RegExp('font-size="([0-9.]+)"[^>]*>' + s).exec(html) || new RegExp('<text[^>]*>' + s).exec(html); return m ? m[1] : null; };
  await saveSheet();
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 4: a column title block with a logo and t): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 3: the client words fitted
  await openSheetsDialog();
  const svg1 = await svgOf(sid);
  const clientSize = (svg) => { const t = [...svg.matchAll(/<text([^>]*)>(x{4,}[^<]*)<\/text>/g)][0]; return t ? { attrs: t[1], s: t[2] } : null; };
  const c10 = clientSize(svg1);
  ok(c10 && c10.s === 'x'.repeat(10), '3: a 10-character client is drawn whole', JSON.stringify(c10));
  await closeSheets();
  await openSheet(sid); await page.fill('[data-sh-field="client"]', 'x'.repeat(30)); await saveSheet();
  await openSheetsDialog();
  const c30 = clientSize(await svgOf(sid)); adv = await advice();
  const fs10 = /font-size="([0-9.]+)"/.exec(c10.attrs)?.[1], fs30 = /font-size="([0-9.]+)"/.exec(c30.attrs)?.[1];
  ok(c30 && c30.s === 'x'.repeat(30) && Number(fs30) < Number(fs10) && !adv.some((a) => /did not fit/.test(a)), '3: 30 characters: drawn smaller than 10, whole, no advice', [fs10, fs30, adv.join(' | ')].join(' '));
  await closeSheets();
  await openSheet(sid); await page.fill('[data-sh-field="client"]', 'y'.repeat(200)); await saveSheet();
  await openSheetsDialog();
  adv = await advice();
  ok(/…/.test((await svgOf(sid)).match(/y{4,}[^<]*/)?.[0] || '') && adv.some((a) => /A-101.*did not fit.*client/.test(a)), '3: 200 characters: cut with an ellipsis and "title block words" advice', adv.join(' | '));
  await shot(page, 'tl-3-titlefit');
  await closeSheets();
  await openSheet(sid); await page.fill('[data-sh-field="client"]', 'ACME'); await saveSheet();
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 3: the client words fitted): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 5: revision rows follow the recorded issues
  await openSheetsDialog();
  const recordIssue = async (k) => {   // the sheet changes (a client word), then an issue is recorded for it with the issue ops of the page
    await closeAll();
    await openSheet(sid); await page.fill('[data-sh-field="client"]', 'Rev' + k); await saveSheet();
    await inPage(async ([id, k]) => {
      const IS = await import('/assets/apps/bimcraft/dev/issue-set.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
      const e = window.bimcraftRes.api.ed(), w = new ModelWriter(e.W, e.api, e.mid);
      const issue = IS.planFor(w, null, { sheetIds: [id], name: 'Issue ' + k, date: '2026-0' + k + '-01', note: 'Change ' + k });
      window.bimcraftRes.api.commit(IS.recordIssueOp(issue), { label: 'Issue ' + k, verb: 'Made' });
    }, [sid, k]);
    await settled();
  };
  ok(!/Revisions/.test(await svgOf(sid)), '5: a sheet with no revision: no heading and no rows');
  await recordIssue(1);
  const withRev = async () => { await closeAll(); await openSheetsDialog(); return svgOf(sid); };
  svg = await withRev();
  ok(/Revisions/.test(svg) && />A</.test(svg), '5: after the first issue: heading and row A', svg.slice(0, 0));
  for (let k = 2; k <= 4; k++) await recordIssue(k);
  svg = await withRev();
  const order = ['D', 'C', 'B'].map((l) => svg.indexOf('>' + l + '<'));
  ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2] && svg.indexOf('>A<') < 0, '5: four issues, three rows: D, C, B (newest first), A left out', JSON.stringify(order));
  await shot(page, 'tl-5-rows');
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 5: revision rows follow the recorded issu): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 4: the PDF has an image on each page of that title block
  await closeSheets();
  await page.click('[data-pb-newsheet]'); await page.waitForSelector('[data-sh-dialog][open]');
  await page.fill('[data-sh-number]', 'A-102'); await page.fill('[data-sh-title]', 'Second');
  await page.selectOption('[data-sh-paper]', 'a3'); await sheetDlgAddPlan(150, 150);
  await page.selectOption('[data-sh-tb]', 'titleblock-2'); await saveSheet();
  await openSheetsDialog();
  ok(await page.$$eval('[data-shs-page]', (p) => p.length) >= 2 && (await pageSvg()).filter((s) => /<image/.test(s)).length >= 2, '4: the Sets and publish preview shows the logo on the pages that use the title blocks');
  const stripSvg = await svgOf((await sheetIds()).slice(-1)[0]);
  const im = /<image[^>]*transform="matrix\(([^)]*)\)"/.exec(stripSvg || '');
  ok(im && Number(im[1].split(/[ ,]+/)[4]) < 30, '6: on the strip the logo is at the left end', im?.[1]);
  const dl = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-shs-publish]')]).then(async ([d]) => { const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return fs.readFileSync(f); });
  const pdf = dl.toString('latin1');
  const pages = (pdf.match(/\/Type \/Page /g) || []).length, imgs = (pdf.match(/\/Subtype \/Image/g) || []).length;
  ok(pages >= 2 && imgs >= 2, '4: the published PDF has an image on each page that has a logo (' + imgs + ' images, ' + pages + ' pages)');
  await closeSheets();
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 4: the PDF has an image on each page of t): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 8: Remove, then the block draws as before the logo; 9: undo and redo
  await openSheet(sid);
  await page.click('[data-sh-formats]'); await page.waitForSelector('[data-sf-dialog][open]');
  await page.click('[data-sf-logo-remove="titleblock-1"]');
  await page.waitForFunction(() => !document.querySelector('[data-sf-logo-remove="titleblock-1"]'));
  ok((await formatsOf())[0].logo === null && (await formatsOf())[0].revisions === 3, '8: Remove takes the logo off; the rows stay');
  await page.fill('[data-sf-revrows="titleblock-1"]', '2'); await page.press('[data-sf-revrows="titleblock-1"]', 'Enter'); await page.dispatchEvent('[data-sf-revrows="titleblock-1"]', 'change');
  await page.waitForFunction(() => document.querySelector('[data-sf-revrows="titleblock-1"]')?.value === '2');
  ok((await formatsOf())[0].revisions === 2, '9: Revision rows 2 saved');
  await closeAll(); await page.mouse.click(5, 5);
  const step = async (key, pred) => { for (let i = 0; i < 4; i++) { await page.evaluate(() => { const st = document.querySelector('[data-status]'); if (st) st.textContent = ''; }); await page.keyboard.press(key); await settled(); await page.waitForTimeout(500); const g = (await formatsOf())[0]; if (pred(g)) return g; } return (await formatsOf())[0]; };
  f = await step('Control+z', (g) => g.revisions === 3);
  ok(f.revisions === 3 && f.logo === null, '9: Undo brings the 3 rows back', JSON.stringify(f));
  f = await step('Control+z', (g) => !!g.logo);
  ok(f.logo && f.logo.w === 80 && f.revisions === 3, '9: Undo again brings the logo back', JSON.stringify(f));
  f = await step('Control+Shift+z', (g) => !g.logo);
  ok(f.logo === null, '9: Redo: the logo is gone again', JSON.stringify(f));
  f = await step('Control+Shift+z', (g) => g.revisions === 2);
  ok(f.logo === null && f.revisions === 2, '9: Redo again: 2 rows', JSON.stringify(f));
  await step('Control+z', (g) => g.revisions === 3); await step('Control+z', (g) => !!g.logo);   // logo and 3 rows again, to save and reopen
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 8: Remove, then the block draws as before): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 7: the library to a file
  await page.click('[data-pb-newsheet]'); await page.waitForSelector('[data-sh-dialog][open]');
  await page.click('[data-sh-formats]'); await page.waitForSelector('[data-sf-dialog][open]');
  const [lib] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-sf-export]')]);
  libFile = path.join(TMP, 'lib.json'); await lib.saveAs(libFile);
  libJson = JSON.parse(fs.readFileSync(libFile, 'utf8'));
  ok(libJson.titleBlocks.some((b) => b.logo?.image?.startsWith('data:image/png;base64,') && b.revisions === 3), '7: the library file holds the logo and the rows');
  // save the model and reopen it: both are back (acceptance 9)
  await page.click('[data-sf-close]'); await page.keyboard.press('Escape');
  const b64 = await inPage(async () => { const e = window.bimcraftRes.api.ed(); const bytes = await e.save(); const u = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes; let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); });
  const ifcFile = path.join(TMP, 'tl.ifc'); fs.writeFileSync(ifcFile, Buffer.from(b64, 'base64'));
  await fresh();
  await page.setInputFiles('[data-file]', ifcFile);
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading; }, null, { timeout: 120000 });
  const back = await formatsOf();
  ok(back.length === 2 && back[0].logo && back[0].revisions === 3, '9: saved and reopened: the logo and the rows are back', JSON.stringify(back));
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 7: the library to a file): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
  try { await closeAll();
  // ---- acceptance 7: hand-edited library into a new project
  const hand = JSON.parse(JSON.stringify(libJson)); hand.titleBlocks[0].logo.image = 'javascript:alert(1)'; hand.titleBlocks[1].logo = { image: 'data:image/svg+xml;base64,PHN2Zy8+', w: 10, h: 10 };
  const handFile = path.join(TMP, 'hand.json'); fs.writeFileSync(handFile, JSON.stringify(hand));
  const hugeFile = path.join(TMP, 'huge.json'); const h2 = JSON.parse(JSON.stringify(libJson)); h2.titleBlocks[0].name = 'Huge'; h2.titleBlocks[0].logo.image = 'data:image/png;base64,iVBORw0KGgo' + 'A'.repeat(5_000_000); fs.writeFileSync(hugeFile, JSON.stringify(h2));
  await fresh(); await newBuilding('Library'); await room(0, 0, 8000, 5000);
  await page.click('[data-pb-newsheet]'); await page.waitForSelector('[data-sh-dialog][open]');
  await page.click('[data-sh-formats]'); await page.waitForSelector('[data-sf-dialog][open]');
  await page.setInputFiles('[data-sf-file]', libFile);
  await page.waitForSelector('[data-sf-item="titleblock-1"]');
  nb = await formatsOf();
  ok(nb.length === 2 && nb[0].logo && nb[0].revisions === 3, '7: brought into a new project: logo and rows are there', JSON.stringify(nb));
  await page.setInputFiles('[data-sf-file]', handFile); await page.waitForTimeout(800);
  nb = await formatsOf();
  ok(nb.length === 2 && nb.every((b) => !b.logo) && (await page.textContent('[data-sf-dialog] .bc-input-err')) === '', '7: a hand-edited library (javascript: and SVG logo): the blocks come in without a logo, no error', JSON.stringify(nb));
  await page.setInputFiles('[data-sf-file]', hugeFile); await page.waitForTimeout(1500);
  nb = await formatsOf();
  ok(nb.some((b) => b.name === 'Huge') && nb.filter((b) => b.name === 'Huge').every((b) => !b.logo) && (await page.textContent('[data-sf-dialog] .bc-input-err')) === '', '7: a library with 5 MB of logo text: no logo, no error', JSON.stringify(nb.map((b) => b.name)));
  const real = problems.filter((p) => !/favicon|ERR_ABORTED|status of 429/.test(p));
  ok(!real.length, 'no console errors', real.join(' | ').slice(0, 300));
  } catch (e) { fail++; console.log('  FAIL section crashed ( acceptance 7: hand-edited library into a new project): ' + e.message.split('\n')[0]); try { await shot(page, 'tl-crash'); } catch (x) { /* none */ } }
} catch (e) {
  fail++; console.log('  FAIL crashed: ' + e.message.split('\n').slice(0, 3).join(' / '));
  if (problems.length) console.log('  console: ' + problems.slice(0, 5).join(' | '));
  try { await shot(page, 'tl-crash'); } catch (x) { /* none */ }
} finally {
  clearTimeout(WATCH);
  await browser.close();
  console.log(`title block logo in the browser: ${pass} passed, ${fail} failed`);
}
process.exit(fail ? 1 : 0);
