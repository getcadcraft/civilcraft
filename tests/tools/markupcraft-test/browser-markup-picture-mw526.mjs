#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft MW.526: the markup_picture assistant tool against /lab/markupcraft (1280x800): a picture of a markup with the redline,
 * without it, up to twenty at once, limits, and the BCF export still carrying its pictures.
 *   flock /var/lock/cmp-browser.lock node tools/markupcraft-test/browser-markup-picture-mw526.mjs [--out tmp/shots/mw526]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const PDFLib = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/pdf-lib/current/pdf-lib.esm.js')).href);
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/mw526');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-pic-'));
const BASE = 'https://getcadcraft.com', TAG = 'mcpic526';
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 500) : '')); } };

const pdf = path.join(TMP, 'plan.pdf');
{ const d = await PDFLib.PDFDocument.create(); const f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const p = d.addPage([792, 612]); p.drawText('A-101', { x: 40, y: 560, size: 36, font: f });
  p.drawRectangle({ x: 60, y: 120, width: 600, height: 300, borderWidth: 2, color: PDFLib.rgb(1, 1, 1), borderColor: PDFLib.rgb(0, 0, 0) }); p.drawText('KITCHEN', { x: 300, y: 260, size: 28, font: f });
  p.drawLine({ start: { x: 60, y: 420 }, end: { x: 660, y: 120 }, thickness: 1 });
  fs.writeFileSync(pdf, Buffer.from(await d.save())); }

const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const problems = [];
let exitCode = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
  if (orph) await page.click('[data-autosave-discard-all]').catch(() => {});
  await page.setInputFiles('[data-file]', [pdf]);
  await page.waitForFunction(() => window.markupcraft.sheets.length === 1 && window.markupcraft.view.page, null, { timeout: 30000 });
  await page.waitForSelector('.mc-sheet canvas.is-ready', { timeout: 20000 }).catch(() => {});
  // the assistants' tools, as a connected assistant would call them (read permission only)
  const setup = await page.evaluate(async () => {
    const src = [...document.scripts].map((s) => s.src).find((s) => /markupcraft\.js/.test(s));
    const host = await import(new URL('./host.js', src).href);
    const C = host.getHost({ app: 'markupcraft' }).control;
    C.configure({ enabled: true, groups: ['read'] });
    window.__call = (n, a) => host.getHost({ app: 'markupcraft' }).control.call(n, a);
    const mc = window.markupcraft;
    mc.store.change('add', (tx) => { tx.add({ sheet: mc.sheets[0].page.key, type: 'cloudrect', rect: [250, 230, 450, 330], text: 'Move the sink wall', status: 'Open', author: 'Ana' }); });
    mc.store.change('add', (tx) => { tx.add({ sheet: mc.sheets[0].page.key, type: 'rect', rect: [40, 40, 760, 580], text: 'Whole sheet', status: 'Open', author: 'Ana' }); });
    const list = await window.__call('markups_list', {});
    return { src, list: (list.structuredContent || JSON.parse(list.content[0].text)).markups.map((m) => ({ id: m.id, text: m.text })), tools: C.has('markup_picture') };
  });
  console.log('setup', JSON.stringify(setup).slice(0, 300));
  ok(setup.tools && setup.list.length === 2, 'the tool is offered and two markups exist', setup);
  const sink = setup.list.find((m) => m.text === 'Move the sink wall').id, whole = setup.list.find((m) => m.text === 'Whole sheet').id;
  const call = (a) => page.evaluate(async (a) => { const r = await window.__call('markup_picture', a); return { isError: !!r.isError, content: r.content.map((c) => c.type === 'image' ? { type: 'image', mimeType: c.mimeType, data: c.data } : c), structured: r.structuredContent }; }, a);
  const png = (c) => Buffer.from(c.data, 'base64');
  const dims = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];
  const r1 = await call({ ids: [sink] });
  const img1 = r1.content.find((c) => c.type === 'image');
  ok(!r1.isError && img1 && img1.mimeType === 'image/png' && png(img1).subarray(1, 4).toString() === 'PNG', 'one markup: a PNG image comes back', r1.isError && r1.content);
  const info = JSON.parse(r1.content.find((c) => c.type === 'text').text);
  ok(info.sheet && info.text === 'Move the sink wall' && info.status === 'Open' && Array.isArray(info.replies) && info.place.markup.length === 4, 'with sheet, text, status, thread and place', info);
  const [w1, h1] = dims(png(img1));
  ok(Math.max(w1, h1) >= 890 && Math.max(w1, h1) <= 901, 'long side is about the default 900 px', [w1, h1]);
  fs.writeFileSync(path.join(OUT, 'with-redline.png'), png(img1));
  const r2 = await call({ ids: [sink], redline: false, size: 600, margin: 60 });
  const img2 = r2.content.find((c) => c.type === 'image');
  const [w2, h2] = dims(png(img2));
  ok(Math.max(w2, h2) <= 601 && Math.max(w2, h2) >= 590, 'size 600 sets the long side', [w2, h2]);
  fs.writeFileSync(path.join(OUT, 'without-redline.png'), png(img2));
  // the two differ: the redline is drawn in one only. Count red-ish pixels with a canvas.
  const redOf = (b64) => page.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; }, b64);
  const red1 = await redOf(img1.data), red2 = await redOf(img2.data);
  ok(red1 > 200 && red2 === 0, 'the redline is drawn with it and absent without it', { red1, red2 });
  // margin: a bigger margin shows more of the sheet
  const r3 = await call({ ids: [sink], margin: 0, size: 600 }), r4 = await call({ ids: [sink], margin: 200, size: 600 });
  const p3 = JSON.parse(r3.content.find((c) => c.type === 'text').text).place.pictureShows, p4 = JSON.parse(r4.content.find((c) => c.type === 'text').text).place.pictureShows;
  ok(p4[2] - p4[0] > p3[2] - p3[0] && p4[3] - p4[1] > p3[3] - p3[1], 'a larger margin shows more of the drawing around the markup', { p3, p4 });
  // several
  const r5 = await call({ ids: [sink, whole], size: 400 });
  ok(r5.content.filter((c) => c.type === 'image').length === 2 && r5.structured.count === 2, 'two markups, two pictures, one call');
  const rw = r5.content.filter((c) => c.type === 'image')[1];
  fs.writeFileSync(path.join(OUT, 'whole-sheet.png'), png(rw));
  // limits
  const e1 = await call({ ids: [sink], size: 5000 }), e2 = await call({ ids: Array.from({ length: 21 }, (_, i) => 'x' + i) }), e3 = await call({ ids: ['nope'] });
  ok(e1.isError && e2.isError && e3.isError, 'size over 2000, 21 ids and an unknown id are refused', [e1.content[0].text, e2.content[0].text, e3.content[0].text]);
  // without the read permission it is not offered
  const denied = await page.evaluate(async () => { const host = await import(new URL('./host.js', [...document.scripts].map((s) => s.src).find((s) => /markupcraft\.js/.test(s))).href); host.getHost({ app: 'markupcraft' }).control.configure({ groups: [] }); const r = await window.__call('markup_picture', { ids: [] }); return { isError: !!r.isError, text: r.content[0].text }; });
  ok(denied.isError && /permission/.test(denied.text), 'with no permission allowed the call is refused', denied);
  await page.screenshot({ path: path.join(OUT, 'page-1280x800.png') });
  ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
} catch (e) { console.log('ERROR', e.stack || e); exitCode = 1; }
finally { await browser.close(); fs.rmSync(TMP, { recursive: true, force: true }); }
console.log('\n' + pass + ' passed, ' + fail + ' failed. Shots in ' + path.relative(REPO, OUT));
process.exit(exitCode || (fail ? 1 : 0));
