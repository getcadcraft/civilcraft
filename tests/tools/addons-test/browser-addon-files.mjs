#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 280
/**
 * browser-addon-files.mjs: lane VX.7 (add-on file types: importer mime / sniff / kind, exporter options and scope, api.images, Open, drop, paste,
 * Save as, EXPORT) in the lab page https://getcadcraft.com/lab/cadcraft, in the classic interface style and in PRO-cad1, reduced motion on. The fixture
 * add-ons tools/addons-test/addon-files/ are served by request interception into THIS throwaway browser only. Screenshots: tmp/vx/formats/.
 *   flock -w 3600 /var/lock/vx-browser.lock node tools/addons-test/browser-addon-files.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FIX_ROOT = path.join(ROOT, 'tools/addons-test/addon-files');
const SHOTS = path.join(ROOT, 'tmp/vx/formats'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
let pass = 0, fail = 0;
const T0 = Date.now(), ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   [' + Math.round((Date.now() - T0) / 1000) + 's] ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());
const errors = [];

// a real PNG: a 48 x 32 gradient, made here with the browser-free zlib
import zlib from 'node:zlib';
function makePng(w, h) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = Math.round(255 * x / w); raw[o + 1] = Math.round(255 * y / h); raw[o + 2] = 160; }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const v of buf) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = makePng(48, 32);

async function runLayout(layout) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce', acceptDownloads: true });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push(layout + ' console: ' + m.text().slice(0, 200)); });
  const FIXED = new Set(['index.json', ...fs.readdirSync(FIX_ROOT).filter((d) => fs.statSync(path.join(FIX_ROOT, d)).isDirectory())]);
  await page.route(/\/assets\/apps\/cadcraft\/dev\/addons\/([^?]+)(\?.*)?$/, async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^.*\/dev\/addons\//, ''));
    if (!FIXED.has(rel.split('/')[0])) return route.continue();
    const f = path.join(FIX_ROOT, rel);
    if (!f.startsWith(FIX_ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    await route.fulfill({ status: 200, contentType: f.endsWith('.json') ? 'application/json' : 'text/javascript', body: fs.readFileSync(f) });
  });
  const url = 'https://getcadcraft.com/lab/cadcraft' + (layout === 'standard' ? '' : '?workspace=' + layout);
  await page.goto(url, { waitUntil: 'load', timeout: 40000 });
  await page.evaluate((lay) => { for (const k of ['cc-addons:cadcraft', 'cc-workspace', 'cc-workspace-app', 'cc-workspace-files', 'cc-workspace-every', 'cadcraft.addonOpenChoice', 'cadcraft.addonExportOptions']) localStorage.removeItem(k); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-tours', 'off'); if (lay === 'standard') localStorage.setItem('cc-workspace', 'standard'); }, layout);
  await page.reload({ waitUntil: 'load', timeout: 40000 });
  await page.waitForFunction(() => window.ccAddons && window.cadcraft && window.ccAddons.list().some((a) => a.id === 'test.files' && a.state === 'active') && window.__testFiles, null, { timeout: 40000 }).catch(() => {});
  for (let i = 0; i < 4; i++) { const d = await page.$('[data-autosave-discard]:visible'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  const st = await page.evaluate(() => window.ccAddons?.list().filter((a) => /^test\.files/.test(a.id)).map((a) => [a.id, a.state, a.detail]) || null);
  ok(st && st.length === 2 && st.every((a) => a[1] === 'active'), 'both fixture add-ons are active', JSON.stringify(st));
  if (!st || !st.every((a) => a[1] === 'active')) { await ctx.close(); return; }
  await page.waitForTimeout(1200);
  const lay = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || 'standard');
  ok(lay === layout || (layout === 'standard' && lay === 'standard'), 'interface style ' + layout + ' is on (' + lay + ')');
  const over = await page.evaluate(() => { const r = document.querySelector('canvas[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const clear = () => page.evaluate(() => { const { doc } = window.cadcraft; doc.change('clear', () => { for (const e of doc.all()) doc.remove(e.id); }); window.cadcraft.view.fit(); });
  const dropFile = (name, data, type, px, py) => page.evaluate(({ name, data, type, px, py }) => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(data)], name, { type }));
    const stage = document.querySelector('[data-stage]');
    stage.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: px, clientY: py }));
    const v = window.cadcraft.view, sr = stage.getBoundingClientRect(), world = v.toWorld(px - sr.left - (v.x0 || 0), py - sr.top - (v.y0 || 0));   // read after the drag-over overlay is up, at the moment the app reads it
    stage.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: px, clientY: py }));
    return world;
  }, { name, data: [...data], type, px, py });
  const settle = (ms = 1200) => page.waitForTimeout(ms);
  const open = async (name, data, type = '') => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.evaluate(() => { delete window.showOpenFilePicker; window.cadcraft.host.openFile(); })]);
    const accept = await chooser.element().evaluate((e) => e.accept);
    await chooser.setFiles({ name, mimeType: type, buffer: Buffer.from(data) });
    return accept;
  };

  // --- File > Open: the accept list, a new drawing, which reader (two add-ons read .tpt)
  let accept = '';
  const openP = open('plan.tpt', '0,0\n10,0\n10,10');
  await page.waitForSelector('dialog[open] input[name="cc-reader"]', { timeout: 10000 }).catch(() => {});
  accept = await openP;
  ok(/\.tpt/.test(accept) && /\.tdr/.test(accept) && /\.tpic/.test(accept), 'File > Open: the picker accepts the add-on extensions', accept.slice(0, 120));
  const radios = await page.$$eval('dialog[open] input[name="cc-reader"]', (l) => l.map((r) => r.value));
  ok(radios.length === 2 && radios.every((v) => /^test\.files2?:tpt2?$/.test(v)), 'two add-ons read .tpt: the person is asked which', JSON.stringify(radios));
  await page.screenshot({ path: path.join(SHOTS, 'pick-reader-' + layout + '.png') });
  await page.click('dialog[open] input[name="cc-reader"][value="test.files:tpt"]');
  await page.click('dialog[open] button[data-key="go"]');
  await settle();
  const n1 = await page.evaluate(() => window.cadcraft.doc.all().map((e) => e.type));
  ok(n1.filter((x) => x === 'point').length === 3, 'the chosen reader made 3 points in the opened drawing', JSON.stringify(n1));
  const mem = await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.addonOpenChoice') || '{}'));
  ok(mem['.tpt'] === 'test.files:tpt', 'the choice is remembered for .tpt', JSON.stringify(mem));
  await open('again.tpt', '1,1');
  await settle(900);
  ok(!(await page.$('dialog[open] input[name="cc-reader"]')), 'asked again? no: the remembered reader is used');
  ok(await page.evaluate(() => window.cadcraft.doc.all().some((e) => e.x === 1 && e.y === 1)), 'and it read the second file');

  // --- Open: by content, a drawing, a picture
  await open('mystery.bin', '%TESTSIG hello');
  await settle(900);
  ok(await page.evaluate(() => window.cadcraft.doc.all().some((e) => e.type === 'circle' && e.r === 2)), 'File > Open: a file with no known extension is read by its content (sniff)');
  await open('plan.tdr', 'x', 'application/x-test-drawing');
  await settle(900);
  ok(await page.evaluate(() => window.cadcraft.doc.all().some((e) => e.type === 'line' && e.x2 === 4)), 'File > Open: { drawing } opens as the drawing');
  await open('photo.png', PNG, 'image/png');
  await settle(1500);
  const pics = await page.evaluate(() => window.__testFiles.images.list());
  ok(pics.length === 1 && pics[0].pixels.w === 48 && pics[0].pixels.h === 32 && pics[0].embedded === true && Math.abs(pics[0].width - 48) < 1e-6, 'File > Open: a PNG with no add-on opens as an image, kept inside the drawing (embedded), 1 unit a pixel', JSON.stringify(pics));
  await page.screenshot({ path: path.join(SHOTS, 'open-picture-' + layout + '.png') });
  const imgBytes = await page.evaluate(() => { const l = window.__testFiles.images.list(); const d = window.__testFiles.images.data(l[0].id); return d ? d.length : 0; });
  ok(imgBytes > 100, 'api.images.data returns the stored picture', String(imgBytes));
  const rec = await page.evaluate(async () => { const db = await new Promise((ok, no) => { const r = indexedDB.open('cadcraft-host'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); const l = await new Promise((ok, no) => { const q = db.transaction('recent', 'readonly').objectStore('recent').getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); db.close(); return l.filter((r) => r.app === 'cadcraft').map((r) => r.name); });
  ok(rec.includes('plan.tpt') && rec.includes('photo.png'), 'the recent files list holds the add-on file and the picture', JSON.stringify(rec.slice(0, 6)));

  // --- drag and drop onto the open drawing
  await clear();
  const pt = { x: over.x + over.w * 0.3, y: over.y + over.h * 0.4 };
  const expect = await page.evaluate(({ x, y, ox, oy }) => { const v = window.cadcraft.view, sr = document.querySelector('[data-stage]').getBoundingClientRect(); return v.toWorld(x - sr.left - (v.x0 || 0), y - sr.top - (v.y0 || 0)); }, { x: pt.x, y: pt.y });   // the stage's own box, as the app's drop handler reads it
  const tabsBefore = await page.evaluate(() => document.querySelectorAll('[role=tab]').length);
  const expectDrop = await dropFile('drop.tpt', Buffer.from('0,0\n20,0'), '', pt.x, pt.y);
  await settle();
  const dropped = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'point').map((e) => [e.x, e.y]));
  ok(dropped.length === 2 && near((dropped[0][0] + dropped[1][0]) / 2, expectDrop.x, 0.5) && near(dropped[0][1], expectDrop.y, 0.5), 'drop: an add-on file comes into THIS drawing, centered at the drop point', JSON.stringify([dropped, expectDrop, expect]));
  ok((await page.evaluate(() => document.querySelectorAll('[role=tab]').length)) === tabsBefore, 'drop: no new tab');
  await clear();
  await dropFile('photo2.png', PNG, 'image/png', pt.x, pt.y);
  await settle(1500);
  const dp = await page.evaluate(() => window.__testFiles.images.list());
  ok(dp.length === 1 && near(dp[0].at.x, expect.x, 0.05) && near(dp[0].at.y, expect.y, 0.05), 'drop: a PNG is placed as an image at the drop point', JSON.stringify([dp, expect]));
  await page.screenshot({ path: path.join(SHOTS, 'drop-picture-' + layout + '.png') });
  await dropFile('x.tpic', Buffer.concat([Buffer.from('TPIC\n'), PNG]), '', pt.x + 200, pt.y + 100);
  await settle(1500);
  const dp2 = await page.evaluate(() => window.__testFiles.images.list());
  ok(dp2.length === 2 && near(dp2[1].width, 40, 0.01), 'drop: an importer that returns { images } gets its picture placed (width 40)', JSON.stringify(dp2.map((p) => p.width)));
  // paste of a file
  const before = await page.evaluate(() => window.cadcraft.doc.all().length);
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['5,5\n6,6'], 'pasted.tpt')); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  await settle();
  ok((await page.evaluate(() => window.cadcraft.doc.all().length)) === before + 2, 'paste: a file of an add-on type pasted from the clipboard comes in');
  // a file nobody reads
  await dropFile('nothing.xyz', Buffer.from('zzz'), '', pt.x, pt.y);
  await settle(900);
  ok(await page.evaluate(() => document.body.textContent.includes('nothing.xyz')), 'drop: a file no one reads does not break the page');

  // --- export with options
  await clear();
  await page.evaluate(() => { const { doc } = window.cadcraft; doc.change('pts', () => { for (const [x, y] of [[0, 0], [5, 5], [9, 1]]) doc.add({ type: 'point', layer: '0', x, y }); }); window.cadcraft.view.fit(); });
  const ids = await page.evaluate(() => window.cadcraft.doc.all().map((e) => e.id).slice(0, 2));
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set(ids)), ids);
  const exp = page.evaluate(() => window.ccAddons.files.exportWith('test.files:tpo'));
  await page.waitForSelector('dialog[open] [data-opt="scale"]', { timeout: 8000 });
  const fields = await page.$$eval('dialog[open] [data-opt]', (l) => l.map((e) => e.dataset.opt));
  ok(fields.join() === 'scale,odd,mode,_selection', 'export dialog: the declared fields and "Selection only"', fields.join());
  await page.screenshot({ path: path.join(SHOTS, 'export-options-' + layout + '.png') });
  await page.fill('dialog[open] [data-opt="scale"]', '9');
  await page.check('dialog[open] [data-opt="odd"]');
  await page.selectOption('dialog[open] [data-opt="mode"]', 'fast');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('dialog[open] button[data-key="go"]')]);
  const file = await dl.createReadStream().then((s) => new Promise((r) => { let t = ''; s.on('data', (c) => { t += c; }); s.on('end', () => r(t)); }));
  const got = JSON.parse(file);
  ok(dl.suggestedFilename().endsWith('.tpo') && got.options.scale === 4 && got.options.odd === true && got.options.mode === 'fast', 'export: write(doc, options) got the typed values, the number clamped to its maximum', file);
  ok(Array.isArray(got.selection) && got.selection.length === 2, 'export: Selection only passes the two selected ids', file);
  await exp;
  // Save as lists the exporter
  await page.evaluate(() => { window.cadcraft.engine.run('SAVEAS'); return true; });   // it waits for the dialog: not awaited
  await page.waitForSelector('dialog[open] input[name="cc-format"]', { timeout: 8000 });
  const formats = await page.$$eval('dialog[open] input[name="cc-format"]', (l) => l.map((r) => r.value));
  ok(formats.includes('addon:test.files:tpo'), 'Save as lists the add-on file type', formats.join());
  await page.screenshot({ path: path.join(SHOTS, 'saveas-' + layout + '.png') });
  await page.click('dialog[open] [data-key="cancel"]');
  await page.waitForTimeout(300);
  // EXPORT command, typed
  await page.evaluate(() => { window.cadcraft.engine.run('EXPORT'); return true; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, 'export-command-' + layout + '.png') });
  await page.evaluate(() => window.cadcraft.engine.escape());
  // switched off: nothing left
  await page.evaluate(() => { window.ccAddons.loader.setEnabled('test.files', false); window.ccAddons.loader.setEnabled('test.files2', false); });
  await page.waitForTimeout(500);
  const left = await page.evaluate(() => [window.ccAddons.importers().length, window.ccAddons.exporters().length, window.ccAddons.files.acceptTypes().length]);
  ok(left.join() === '0,0,0', 'add-ons switched off: no importer, exporter or accept type left', left.join());
  await ctx.close();
}

try { for (const l of LAYOUTS) await runLayout(l); }
finally { await browser.close(); }
console.log('\npage errors: ' + (errors.length ? '\n  ' + errors.slice(0, 12).join('\n  ') : 'none'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
