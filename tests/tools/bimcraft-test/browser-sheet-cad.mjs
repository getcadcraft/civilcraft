#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-sheet-cad.mjs: MW.1144 in /lab/bimcraft, headless, real clicks: a sheet set published as CAD files with the sheets as laid out; the drawing set save window. node tools/bimcraft-test/browser-sheet-cad.mjs [--shots <dir>] */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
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

const remote = !!process.env.CC_LAB_COOKIE;   // run.sh on the workstation: its Chrome and the lab cookie it minted; here as root: the VPS's own
const G = await import('../gpu-remote/browser.mjs');
let browser, minted = null;
if (remote) { browser = await G.launch({}); minted = G.labCookie()[0]; }
else {
  const { chromium } = await import('playwright-core');
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
  minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimsheetcad'], { encoding: 'utf8' }));
  browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}
const problems = [];
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
  await ctx.addCookies(remote ? G.labCookie() : [{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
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
const openSheet = async (id) => { await inPage((i) => window.bimcraftViews.api.openSheet(i), id); await page.waitForSelector('[data-sh-dialog][open]'); };
const saveSheet = async () => { await page.click('[data-sh-save]'); await settled(); };
const closeSheets = () => inPage(() => document.querySelector('[data-res-sheets-dlg]').close());
const setRows = () => page.$$eval('[data-shs-row]', (r) => r.filter((x) => x.querySelector('input').checked).map((x) => x.dataset.shsRow));
/** the names inside a stored zip, in order */
function zipNames(buf) { const out = []; let i = 0; while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) { const n = buf.readUInt16LE(i + 26), sz = buf.readUInt32LE(i + 18); out.push(buf.slice(i + 30, i + 30 + n).toString('utf8')); i += 30 + n + sz; } return out; }
const publishDl = async () => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-shs-publish]')]); const f = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(f); await page.waitForFunction(() => /Published/.test(document.querySelector('[data-shs-msg]')?.textContent || ''), null, { timeout: 60000 }); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(f) }; };

/** the stored files of a zip: name → bytes */
function zipFiles(buf) { const out = {}; let i = 0; while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) { const n = buf.readUInt16LE(i + 26), x = buf.readUInt16LE(i + 28), sz = buf.readUInt32LE(i + 18); out[buf.slice(i + 30, i + 30 + n).toString('utf8')] = buf.slice(i + 30 + n + x, i + 30 + n + x + sz); i += 30 + n + x + sz; } return out; }
/** a DXF's header point and the entities by layer: the group pairs, read as text */
function dxfInfo(buf) {
  const L = buf.toString('utf8').split(/\r?\n/), pairs = []; for (let i = 0; i + 1 < L.length; i += 2) pairs.push([L[i].trim(), L[i + 1]]);
  const hv = (name) => { const k = pairs.findIndex((p) => p[0] === '9' && p[1] === name); return k < 0 ? null : [parseFloat(pairs[k + 1][1]), parseFloat(pairs[k + 2][1])]; };
  const ents = []; let sec = '', cur = null;
  for (const [c, v] of pairs) {
    if (c === '0' && v === 'SECTION') { sec = ''; continue; }
    if (c === '2' && sec === '' ) { sec = v; continue; }
    if (sec !== 'ENTITIES') continue;
    if (c === '0') { cur = { type: v, layer: '', pts: [], vals: [] }; ents.push(cur); continue; }
    if (!cur) continue;
    if (c === '8') cur.layer = v;
    if (c === '10' || c === '11') cur.pts.push([parseFloat(v), null]);
    if ((c === '20' || c === '21') && cur.pts.length) cur.pts[cur.pts.length - 1][1] = parseFloat(v);
    if (c === '1') cur.text = v;
    if (c === '40' && cur.type === 'TEXT') cur.h = parseFloat(v);
  }
  return { min: hv('$EXTMIN'), max: hv('$EXTMAX'), ents };
}
const spanOf = (e) => { const xs = e.pts.map((p) => p[0]), ys = e.pts.map((p) => p[1]); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
const near = (a, b, e = 0.2) => Math.abs(a - b) <= e;
const asLaid = (info) => {
  const sz = info.min && info.max ? [info.max[0] - info.min[0], info.max[1] - info.min[1]] : [0, 0];
  const T = info.ents.filter((e) => e.layer === 'A-ANNO-TTLB');
  return { sz, T, texts: T.filter((e) => e.type === 'TEXT').map((e) => e.text), plan: info.ents.filter((e) => e.layer !== 'A-ANNO-TTLB' && e.pts.length > 1).map(spanOf) };
};

/** a small PNG (solid, opaque) made here */
function png(w, h, rgba) {
  const crc = (b) => { let c, t = 0xffffffff; for (let n = 0; n < b.length; n++) { c = (t ^ b[n]) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t = (t >>> 8) ^ c; } return (t ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = rgba[0]; raw[o + 1] = rgba[1]; raw[o + 2] = rgba[2]; raw[o + 3] = rgba[3]; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const LOGO = path.join(TMP, 'logo.png'); fs.writeFileSync(LOGO, png(80, 40, [200, 30, 30, 255]));
try {
  await fresh();
  await newBuilding('PaperCad');
  await room(0, 0, 8000, 5000);
  await makeSheet('A-201', 'a3', 120, 150, 'Ground plan');
  await makeSheet('A-202', 'a3', 130, 150, 'First plan');
  const ids = (await sheetIds()).slice(-2);
  // a title block of your own on the second sheet: column kind, a logo, three fields, two revision rows
  await openSheet(ids[1]);
  await page.click('[data-sh-formats]'); await page.waitForSelector('[data-sf-dialog][open]');
  await page.fill('[data-sf-tname]', 'Column'); await page.selectOption('[data-sf-tplace]', 'right'); await page.fill('[data-sf-tsize]', '50'); await page.fill('[data-sf-tfields]', 'Client\nDrawn by\nChecked by');
  await page.setInputFiles('[data-sf-newlogofile]', LOGO); await page.waitForSelector('[data-sf-staged] [data-sf-logo-img]');
  await page.fill('[data-sf-trevrows]', '2');
  await page.click('[data-sf-addtb]'); await page.waitForSelector('[data-sf-item="titleblock-1"]');
  await page.click('[data-sf-close]');
  await page.selectOption('[data-sh-tb]', 'titleblock-1');
  await page.waitForSelector('[data-sh-field="client"]');
  await page.fill('[data-sh-field="client"]', 'ACME Builders');
  await saveSheet();
  await openSheetsDialog();
  await page.fill('[data-shs-name]', 'Paper set'); await page.click('[data-shs-new]');
  await page.waitForSelector('[data-shs-tick]:not([disabled])');
  for (const k of [0, 1]) { await page.check(`[data-shs-tick="${ids[k]}"]`); await page.waitForTimeout(150); }
  await page.selectOption('[data-shs-out]', 'cad-each');
  await page.selectOption('[data-shs-cad]', 'dxf');
  // goal 6 first: true size is the default, nothing of a sheet in it
  ok(await page.$eval('[data-shs-layout]', (s) => s.value) === '', '5: the layout list is there and an older set reads true size');
  const trueSz = await publishDl();
  const tf = zipFiles(trueSz.bytes), tn = Object.keys(tf);
  ok(tn.length === 2 && tn.every((n) => /\.dxf$/.test(n)) && tn.every((n) => !tf[n].toString('latin1').includes('A-ANNO-TTLB')), '6: true size, a file per sheet, no title layer', tn.join());
  // goal 5: as laid out, kept with the set
  await page.selectOption('[data-shs-layout]', 'paper');
  ok(/as laid out|paper/i.test(await page.textContent('[data-shs-outnote]')), '5: the note says each file is the sheet as laid out');
  const pap = await publishDl();
  const pf = zipFiles(pap.bytes), pn = Object.keys(pf);
  ok(pn.length === 2 && pn.every((n) => /^A-20\d - .+\.dxf$/.test(n)), '5: a zip of two DXF files, one per sheet', pn.join());
  const A = asLaid(dxfInfo(pf[pn[0]]));
  ok(near(A.sz[0], 420, 0.01) && near(A.sz[1], 297, 0.01), '1: the file is as big as the A3 paper: ' + A.sz.map((v) => v.toFixed(2)).join(' x ') + ' mm');
  ok(A.T.length >= 6, '1: the border and title block are on A-ANNO-TTLB: ' + A.T.length + ' entities');
  ok(A.texts.includes('A-201') && A.texts.some((t) => /Ground plan/.test(t)), '1: the sheet number and the title are text on that layer', A.texts.join(' | ').slice(0, 200));
  ok(A.plan.some(([w, h]) => near(w, 80) || near(h, 80) || near(w, 50) || near(h, 50)), '1: the plan lies at 1:100: the 8 m x 5 m room measures 80 x 50 mm', JSON.stringify(A.plan.slice(0, 8)));
  const B = asLaid(dxfInfo(pf[pn[1]]));
  ok(B.texts.some((t) => /ACME Builders/.test(t)) && ['Client', 'Drawn by', 'Checked by'].every((l) => B.texts.some((t) => t.includes(l))), '1: the own title block: three field names and the client value are text on the title layer', B.texts.join(' | ').slice(0, 240));
  const logoBox = B.T.filter((e) => e.type === 'LWPOLYLINE').map(spanOf).some(([w, h]) => near(w / h, 2, 0.02) && w < 120);
  ok(logoBox, '3: the logo is an outline box (2:1) on the title block layer', JSON.stringify(B.T.filter((e) => e.type === 'LWPOLYLINE').map(spanOf).slice(0, 8)));
  ok(/Left out: 1 pictures/.test(await page.textContent('[data-shs-msg]')), '3: the report says one picture was left out: ' + (await page.textContent('[data-shs-msg]')).slice(0, 220));
  ok(/Left out|laid out|Published/i.test(await page.textContent('[data-shs-msg]')), 'the report line after the publish: ' + (await page.textContent('[data-shs-msg]')).slice(0, 200));
  await shot(page, 'cad-1-publish');
  // kept with the set: close, reopen the dialog
  await closeSheets(); await openSheetsDialog(); await page.selectOption('[data-shs-set]', { label: 'Paper set' });
  ok(await page.$eval('[data-shs-layout]', (s) => s.value) === 'paper', '5: the set keeps the choice after reopening');
  // goal 1 again through the save window of the drawing set
  await closeSheets();
  await inPage(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-sheets-dlg][open]');
  await page.selectOption('[data-res-shwhich]', 'own');
  await page.waitForFunction(() => document.querySelectorAll('[data-res-shlist] button').length >= 1, null, { timeout: 120000 });
  await page.click('[data-res-shcad]');
  await page.waitForSelector('[data-cad-dlg][open]');
  ok(await page.isVisible('[data-cad-layout]'), '1: the save window offers the sheet as laid out');
  await page.selectOption('[data-cad-format]', 'dwg');
  await page.selectOption('[data-cad-layout]', 'paper');
  ok(await page.isVisible('[data-cad-layout-note]'), '1: the note says what is written');
  await shot(page, 'cad-2-dialog');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-cad-save]')]);
  const dwgFile = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(dwgFile);
  const dz = zipFiles(fs.readFileSync(dwgFile)), dzn = Object.keys(dz);
  ok(/\.zip$/.test(dl.suggestedFilename()) && dzn.length >= 2 && dzn.every((n) => /\.dwg$/.test(n)) && dz[dzn[0]].slice(0, 6).toString() === 'AC1032', '2: DWG files, one per sheet, AutoCAD 2018: ' + dzn.join(', '));
  const st = await page.textContent('[data-status]');
  ok(/as laid out/.test(st), '3: the report names the save: ' + st.slice(0, 160));
  // the DXF in CadCraft's own page: read it back with its reader in the lab page
  const dxfText = pf[pn[0]].toString('utf8');
  const back = await inPage(async (txt) => { const { readDxf } = await import('/assets/apps/cadcraft/dev/dxf.js'); const m = readDxf(txt); const L = new Map(); for (const e of m.entities) L.set(e.layer, (L.get(e.layer) || 0) + 1); return { n: m.entities.length, layers: [...L.entries()] }; }, dxfText);
  ok(back.n > 10 && back.layers.some(([l]) => l === 'A-ANNO-TTLB'), "1: CadCraft's DXF reader opens it, with the title block layer: " + JSON.stringify(back.layers));
  const real = problems.filter((p) => !/favicon|ERR_ABORTED|status of 429/.test(p));
  ok(!real.length, 'no console errors', real.join(' | ').slice(0, 300));
} catch (e) {
  fail++; console.log('  FAIL crashed: ' + e.message.split('\n').slice(0, 3).join(' / '));
  if (problems.length) console.log('  console: ' + problems.slice(0, 5).join(' | '));
  try { await shot(page, 'cad-crash'); } catch (x) { /* none */ }
} finally {
  await browser.close();
  console.log(`sheets as laid out in the browser: ${pass} passed, ${fail} failed`);
}
process.exit(fail ? 1 : 0);
