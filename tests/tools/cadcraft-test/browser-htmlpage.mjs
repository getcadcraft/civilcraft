#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-htmlpage.mjs (MW.49): the drawing saved as one web page, in the real lab page and then from disk with no network.
 * Steps 1 to 8 of the brief: a drawing with three layers, text and a dimension → Plot › Download web page → one .html; open it
 * from file:// in a second browser page that aborts and records every request (any request fails the test); pan, wheel zoom at the
 * pointer, Fit, thin lines; untick a layer, All; measure the two ends of a 2500 line (model plot, and a sheet at 1:50); a layer
 * named like a script tag and a text with <b> show as plain text; a drawing with a picture says 1 picture left out; the SVG button
 * still gives the file it gave before (byte compare with HEAD's plot.js in Node).
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/cadcraft-test/browser-htmlpage.mjs [--shots dir]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/cadcraft/dev');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2), si = args.indexOf('--shots'), SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw49-'));
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const EVIL = '</script><img src=x onerror=alert(1)>';

// a 64×64 PNG for the picture case
const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = ~0; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return ~r >>> 0; };
const chunk = (ty, d) => { const b = Buffer.concat([Buffer.from(ty), d]), o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
const W = 64, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3; raw[o] = 70; raw[o + 1] = 30; raw[o + 2] = x > 40 ? 200 : 30; }
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* private window */ } });
const page = await ctx.newPage(); page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(200); };
const fresh = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host);
  await wait(500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.click('[data-cmd-input]'); await page.keyboard.press('Escape'); await wait(100);
};
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };

/** Plot › Download web page (or the SVG button): the downloaded file's text. */
async function download(btn, ext) {
  await typeCmd('HTMLOUT');
  await page.locator('dialog[data-plot][open]').waitFor(); await wait(500);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(btn)]);
  const f = path.join(TMP, 'out-' + Date.now() + ext); await dl.saveAs(f);
  await wait(300);
  return { file: f, name: dl.suggestedFilename(), text: fs.readFileSync(f, 'utf8'), size: fs.statSync(f).size };
}
const seed = (withExtras) => page.evaluate((extras) => {
  const d = window.cadcraft.doc;
  d.change('fixture', () => {
    d.setMeta({ units: 'millimeters', name: 'plan49' });
    d.addLayer({ name: 'WALLS', color: 1 }); d.addLayer({ name: 'FURNITURE', color: 3 }); d.addLayer({ name: 'NOTES', color: 5 });
    d.add({ type: 'line', layer: 'WALLS', x1: 0, y1: 0, x2: 2500, y2: 0 });
    d.add({ type: 'line', layer: 'WALLS', x1: 2500, y1: 0, x2: 2500, y2: 1500 });
    d.add({ type: 'line', layer: 'WALLS', x1: 2500, y1: 1500, x2: 0, y2: 1500 });
    d.add({ type: 'line', layer: 'WALLS', x1: 0, y1: 1500, x2: 0, y2: 0 });
    d.add({ type: 'circle', layer: 'FURNITURE', cx: 800, cy: 700, r: 300 });
    d.add({ type: 'text', layer: 'NOTES', x: 200, y: 1200, h: 120, rot: 0, s: extras ? 'Room <b>A</b>' : 'Living room', ha: 'left', va: 'baseline', wf: 1 });
    d.add({ type: 'dim', kind: 'linear', layer: 'NOTES', p1: { x: 0, y: 0 }, p2: { x: 2500, y: 0 }, loc: { x: 1250, y: -300 }, rot: 0, text: '', st: { ...d.current.dim } });
    if (extras) { d.addLayer({ name: extras, color: 2 }); d.add({ type: 'line', layer: extras, x1: 100, y1: 100, x2: 900, y2: 900 }); }
  });
  window.cadcraft.host.zoomWindow({ x: -500, y: -600 }, { x: 3000, y: 1800 });
}, withExtras || null);

/** Open a saved page from disk in its own browser context: no cookies, every request aborted and recorded. */
async function openSaved(file) {
  const c2 = await browser.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: false });
  const p = await c2.newPage();
  const seen = [], errs = [], dialogs = [];
  await c2.route('**/*', (r) => { const u = r.request().url(); if (u === pathToFileURL(file).href) return r.continue(); seen.push(u); r.abort(); });   // the page itself loads; any other request is blocked and counted
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  await p.goto(pathToFileURL(file).href);
  await p.waitForSelector('#cc-stage[data-ready="1"]');
  return { p, c2, seen, errs, dialogs };
}
const vb = (p) => p.evaluate(() => document.getElementById('cc-svg').getAttribute('viewBox').split(' ').map(Number));
const screenOf = (p, layer, pick) => p.evaluate(([layer, pick]) => {
  const data = JSON.parse(document.getElementById('cc-data').textContent), svg = document.getElementById('cc-svg');
  const li = data.layers.indexOf(layer), pts = [];
  for (let i = 0; i < data.snap.length; i += 3) if (data.snap[i + 2] === li) pts.push({ x: data.snap[i], y: data.snap[i + 1] });
  const q = pick === 'left' ? pts.filter((p) => p.y === Math.max(...pts.map((a) => a.y))).sort((a, b) => a.x - b.x)[0] : pts.filter((p) => p.y === Math.max(...pts.map((a) => a.y))).sort((a, b) => b.x - a.x)[0];
  const m = svg.getScreenCTM(); return { x: m.a * q.x + m.e, y: m.d * q.y + m.f };
}, [layer, pick]);
const readout = (p) => p.evaluate(() => document.getElementById('cc-read').textContent);

try {
  // ---------- 1. the drawing → one .html
  console.log('\n== 1. save as a web page');
  await fresh(); await seed('');
  ok(await page.evaluate(() => !!document.querySelector('[data-plot-html]')), 'the Plot dialog has the Web page button');
  const out = await download('[data-plot-html]', '.html');
  ok(/\.html$/.test(out.name) && out.size > 3000, 'one .html downloads', out.name + ' ' + out.size);
  ok(/Web page .*\.html: [\d,]+ bytes/.test(await page.evaluate(() => document.querySelector('[data-history]')?.textContent || '')), 'the history gives the file name and size');
  ok(!/\b(admin|token|cookie|session)\b/i.test(out.text) && !out.text.includes('/var/www') && !out.text.includes(TMP) && !out.text.includes('getcadcraft.com'), 'nothing from the session in the file');
  ok(out.text.includes('data-layer="WALLS"') && out.text.includes('data-layer="FURNITURE"') && out.text.includes('data-layer="NOTES"'), 'three layers, each in its own group');
  ok(/<text /.test(out.text), 'text is SVG text');

  // ---------- 2. offline from disk
  console.log('\n== 2. from disk, network off');
  const S = await openSaved(out.file);
  await wait(300);
  ok(S.seen.length === 0, 'no request made', S.seen.slice(0, 3).join(' '));
  ok(S.errs.length === 0, 'no console errors', S.errs.join(' | '));
  ok(await S.p.evaluate(() => document.querySelectorAll('#cc-svg path').length > 3), 'the drawing shows');
  ok(await S.p.evaluate(() => document.querySelectorAll('button').length >= 5), 'real buttons');
  await shot(S.p, 'htmlpage-open');

  // ---------- 3. pan, zoom, fit, thin lines
  console.log('\n== 3. pan, zoom, fit');
  const box = await S.p.locator('#cc-stage').boundingBox();
  const v0 = await vb(S.p);
  await S.p.mouse.move(box.x + 300, box.y + 300); await S.p.mouse.down(); await S.p.mouse.move(box.x + 400, box.y + 340, { steps: 5 }); await S.p.mouse.up();
  const v1 = await vb(S.p);
  ok(Math.abs(v1[2] - v0[2]) < 1e-6 && v1[0] < v0[0] - 1 && v1[1] < v0[1] - 0.5, 'drag pans (same size, moved)', JSON.stringify([v0, v1]));
  const under = async (px, py) => { const v = await vb(S.p); return { x: v[0] + (px * v[2]) / box.width, y: v[1] + (py * v[3]) / box.height }; };
  const px = 500, py = 250, wBefore = await under(px, py);
  await S.p.mouse.move(box.x + px, box.y + py);
  for (let i = 0; i < 6; i++) await S.p.mouse.wheel(0, -200);
  await wait(200);
  const v2 = await vb(S.p), wAfter = await under(px, py);
  ok(v2[2] < v1[2] / 3, 'wheel zooms in', JSON.stringify([v1[2], v2[2]]));
  ok(Math.abs(wBefore.x - wAfter.x) < 0.01 && Math.abs(wBefore.y - wAfter.y) < 0.01, 'the zoom keeps the point under the pointer', JSON.stringify([wBefore, wAfter]));
  const lw = await S.p.evaluate(() => { const p = document.querySelector('#cc-svg path[stroke]'); const c = getComputedStyle(p); return { w: parseFloat(c.strokeWidth), ve: c.vectorEffect }; });
  ok(lw.ve === 'non-scaling-stroke' && lw.w <= 3, 'lines keep their screen width when zoomed', JSON.stringify(lw));
  await S.p.getByRole('button', { name: 'Fit' }).click(); await wait(100);
  const v3 = await vb(S.p);
  ok(v3.every((x, i) => Math.abs(x - v0[i]) < 1e-6), 'Fit returns to the whole sheet', JSON.stringify([v0, v3]));
  await S.p.keyboard.press('+'); await S.p.keyboard.press('0'); await wait(50);
  ok((await vb(S.p)).every((x, i) => Math.abs(x - v0[i]) < 1e-6), 'keys + and 0 work');

  // ---------- 4. layers
  console.log('\n== 4. layer list');
  const vis = (name) => S.p.evaluate((n) => [...document.querySelectorAll('#cc-svg g[data-layer]')].filter((g) => g.getAttribute('data-layer') === n).every((g) => getComputedStyle(g).display === 'none'), name);
  await S.p.locator('#cc-layers li', { hasText: 'FURNITURE' }).locator('input').uncheck();
  ok(await vis('FURNITURE') && !(await vis('WALLS')), 'unticking a layer takes its objects away, the others stay');
  await S.p.getByRole('button', { name: 'None' }).click();
  ok(await vis('WALLS') && await vis('NOTES'), 'None hides every layer');
  await S.p.getByRole('button', { name: 'All' }).click();
  ok(!(await vis('FURNITURE')) && !(await vis('WALLS')) && await S.p.locator('#cc-layers input:checked').count() === 3, 'All brings them back');

  // ---------- 5. measure (model plot)
  console.log('\n== 5. measure, model plot');
  await S.p.getByRole('button', { name: 'Measure' }).click();
  const a = await screenOf(S.p, 'WALLS', 'left'), b = await screenOf(S.p, 'WALLS', 'right');
  await S.p.mouse.click(a.x + 3, a.y + 2); await S.p.mouse.click(b.x - 2, b.y + 3);
  const r1 = await readout(S.p);
  ok(/Distance 2500 Millimeters\s+dx 2500\s+dy 0/.test(r1), 'the two ends of the 2500 line read 2500 (snapped from 3 px away)', r1);
  await shot(S.p, 'htmlpage-measure');
  await S.p.keyboard.press('Escape');
  ok(await S.p.getByRole('button', { name: 'Measure' }).getAttribute('aria-pressed') === 'false', 'Esc ends measuring');
  ok(S.seen.length === 0 && S.errs.length === 0 && S.dialogs.length === 0, 'still no request, no error after all of it', S.errs.join('|'));
  await S.c2.close();

  // ---------- 5b. from a sheet at 1:50
  console.log('\n== 5b. measure, sheet at 1:50');
  await fresh(); await seed('');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.change('sheet', () => d.setLayouts([{ name: 'A3-1', paper: { w: 420, h: 297, unit: 'mm', x0: 0, y0: 0, key: 'iso-a3' }, entities: new Map() }]));
    const L = d.layouts.find((l) => l.name === 'A3-1'); d.setSpace(L);
    d.change('vp', () => { d.add({ type: 'viewport', layer: '0', x: 210, y: 148, w: 380, h: 260, cx: 1250, cy: 750, s: 0.02 }); });
  });
  await wait(300);
  const outL = await download('[data-plot-html]', '.html');
  const SL = await openSaved(outL.file);
  const la = await screenOf(SL.p, 'WALLS', 'left'), lb = await screenOf(SL.p, 'WALLS', 'right');
  await SL.p.getByRole('button', { name: 'Measure' }).click();
  await SL.p.mouse.click(la.x, la.y); await SL.p.mouse.click(lb.x, lb.y);
  const r2 = await readout(SL.p);
  ok(/Distance 2500 Millimeters\s+dx 2500/.test(r2), 'from a layout at 1:50 the same line still reads 2500', r2);
  ok(/Scale 1:50/.test(await SL.p.locator('#cc-foot').textContent()), 'the footer names scale 1:50');
  ok(SL.seen.length === 0 && SL.errs.length === 0, 'offline, no errors');
  await SL.c2.close();

  // ---------- 6. hostile names
  console.log('\n== 6. a layer named like a script, and text with <b>');
  await fresh(); await seed(EVIL);
  const outE = await download('[data-plot-html]', '.html');
  ok(!outE.text.includes(EVIL) && !/<img/i.test(outE.text), 'the file never holds the name as markup');
  const SE = await openSaved(outE.file);
  await wait(300);
  const dom = await SE.p.evaluate((evil) => ({
    imgs: document.querySelectorAll('img').length, bold: document.querySelectorAll('b').length,
    layers: [...document.querySelectorAll('#cc-layers li span')].map((s) => s.textContent), texts: [...document.querySelectorAll('#cc-svg text')].map((t) => t.textContent), evil,
  }), EVIL);
  ok(dom.imgs === 0 && dom.bold === 0, 'no img or b element was made', JSON.stringify(dom));
  ok(dom.layers.includes(EVIL), 'the layer shows as plain text', dom.layers.join('|'));
  ok(dom.texts.includes('Room <b>A</b>'), 'the text with <b> shows as plain text', dom.texts.join('|'));
  ok(SE.dialogs.length === 0 && SE.errs.length === 0 && SE.seen.length === 0, 'nothing ran: no alert, no error, no request', SE.dialogs.join() + SE.errs.join());
  await shot(SE.p, 'htmlpage-hostile');
  await SE.c2.close();

  // ---------- 7. a picture
  console.log('\n== 7. a picture is left out and counted');
  await fresh(); await seed('');
  await page.evaluate((b64) => { window.cadcraft.host.pickPictures = async () => [{ name: 'dark.png', bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }]; }, png);
  await typeCmd('IMAGEATTACH'); await typeCmd('100,100'); await typeCmd('500'); await typeCmd('0'); await wait(400);
  const outP = await download('[data-plot-html]', '.html');
  const SP = await openSaved(outP.file);
  ok(/1 picture\(s\) left out/.test(await SP.p.locator('#cc-foot').textContent()), 'the footer says 1 picture left out', await SP.p.locator('#cc-foot').textContent());
  ok(!/<image/.test(outP.text) && /1 placed picture/.test(await page.evaluate(() => document.querySelector('[data-history]')?.textContent || '')), 'no image in the file, and the history says so');
  await SP.c2.close();

  // ---------- 8. the SVG button gives the file it gave before
  console.log('\n== 8. SVG unchanged');
  await fresh(); await seed('');
  const svgOut = await download('[data-plot-svg]', '.svg');
  ok(/^<\?xml/.test(svgOut.text) && !svgOut.text.includes('data-layer'), 'the SVG button gives a plain SVG (no layer groups)');
  // the same plot through HEAD's plot.js and the working one, in Node: byte for byte
  const head = path.join(TMP, 'devhead'); fs.mkdirSync(head);
  for (const f of fs.readdirSync(APP)) { if (f !== 'plot.js' && !fs.statSync(path.join(APP, f)).isDirectory()) fs.symlinkSync(path.join(APP, f), path.join(head, f)); else if (fs.statSync(path.join(APP, f)).isDirectory()) fs.symlinkSync(path.join(APP, f), path.join(head, f)); }
  fs.writeFileSync(path.join(head, 'plot.js'), execFileSync('git', ['-C', REPO, 'show', 'HEAD:public_html/assets/apps/cadcraft/dev/plot.js'], { encoding: 'utf8', maxBuffer: 1e8 }));
  const I18n = await import(pathToFileURL(path.join(APP, 'i18n.js')).href);
  I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const { Doc } = await import(pathToFileURL(path.join(APP, 'doc.js')).href);
  const OLD = await import(pathToFileURL(path.join(head, 'plot.js')).href), NEW = await import(pathToFileURL(path.join(APP, 'plot.js')).href);
  const doc = new Doc();
  doc.change('t', () => {
    doc.setMeta({ units: 'millimeters' }); doc.addLayer({ name: 'A', color: 1 }); doc.addLayer({ name: 'B', color: 3 });
    doc.add({ type: 'line', layer: 'A', x1: 0, y1: 0, x2: 2500, y2: 0 }); doc.add({ type: 'circle', layer: 'B', cx: 800, cy: 700, r: 300 });
    doc.add({ type: 'text', layer: 'B', x: 100, y: 100, h: 100, rot: 0, s: 'Hello & <you>', ha: 'left', va: 'baseline', wf: 1 });
  });
  const mk = (P) => P.toSvg(P.displayList(doc, P.modelSheet(doc, { area: P.extentsOf(doc), paper: 'iso-a4' }), { cloud: null }), { pen: 0.25, title: 'Drawing1' }).text;
  ok(mk(OLD) === mk(NEW) && mk(NEW).length > 500, 'SVG text from HEAD plot.js and the new one is byte for byte the same', mk(OLD).length + ' / ' + mk(NEW).length);

  ok(problems.length === 0, 'no console or page errors in the app', problems.slice(0, 3).join(' | '));
} catch (err) {
  fail++; console.log('  FAIL run stopped: ' + (err?.stack || err));
} finally {
  await browser.close();
  if (!process.env.KEEP) fs.rmSync(TMP, { recursive: true, force: true }); else console.log('kept', TMP);
}
console.log(`\nbrowser-htmlpage: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
