#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw163.mjs — TCIRCLE (0.14 MW.163; tcircle-cmd.js) in /lab/cadcraft, headless, typed at the command line.
 *
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-mw163.mjs [--shots <dir>]
 *
 * Run as root (test admin cctest+cadcraft@projectz.xyz). The brief's steps: circles and one Undo; slots (one text turned 30°);
 * rectangles Constant Both; a three-line paragraph; a line picked with a text; Save as DXF and open it again.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });   // failed requests are judged below
page.on('response', (r) => { if (r.status() >= 400 && (r.status() !== 429 || r.url().includes('/assets/'))) problems.push(r.status() + ' ' + r.url()); });   // the site's API rate limit is not this test's matter
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const ents = () => page.evaluate(() => [...window.cadcraft.doc.all()].map((e) => JSON.parse(JSON.stringify(e))));
const frames = async () => (await ents()).filter((e) => e.type === 'circle' || e.type === 'poly');
const texts = async () => (await ents()).filter((e) => e.type === 'text');
const boxes = () => page.evaluate(async () => {
  const G = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/dev\/geom\.js(\?|$)/.test(n)));
  return [...window.cadcraft.doc.all()].filter((e) => e.type === 'text').map((e) => ({ id: e.id, corners: G.textCorners(e) }));
});
const select = (types) => page.evaluate((t) => window.cadcraft.host.setSelection(new Set([...window.cadcraft.doc.all()].filter((e) => t.includes(e.type)).map((e) => e.id))), types);
const history = () => page.evaluate(() => document.body.innerText);
const zoom = async () => { await typeCmd('ZOOM'); await typeCmd('E'); };
const clear = () => page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); window.cadcraft.host.setSelection(new Set()); });
const addText = async (at, s, rot = '0') => { await typeCmd('TEXT'); await typeCmd(at); await typeCmd('2.5'); await typeCmd(rot); await typeCmd(s); await typeCmd(''); };

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.setItem('cadcraft.tour', 'skipped'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await clear();

  console.log('\n== 1. three texts, Enter through the defaults');
  await addText('0,0', '1'); await addText('0,15', 'ITEM 22'); await addText('0,30', 'A LONGER ITEM NUMBER 333');
  ok((await texts()).length === 3, 'three single-line texts typed');
  await select(['text']);
  await typeCmd('TCIRCLE'); await typeCmd(''); await typeCmd(''); await typeCmd('');
  let f = await frames();
  ok(f.length === 3 && f.every((e) => e.type === 'circle' && e.color === null), 'three circles, ByLayer', JSON.stringify(f));
  let bx = await boxes();
  const gaps = bx.map((b, i) => f[i] && Math.min(...b.corners.map((p) => f[i].r - Math.hypot(p.x - f[i].cx, p.y - f[i].cy))));
  ok(gaps.every((g) => g >= 0.35 * 2.5 - 1e-6 && g <= 0.35 * 2.5 * 1.5), 'each circle goes round its text with a gap of 0.875 to 1.3', JSON.stringify(gaps));
  ok((await history()).includes('3 frames made.'), 'the command line says "3 frames made."');
  await zoom(); await shot('1-circles');
  await typeCmd('U');
  const left = await ents();
  ok(left.map((e) => e.type).sort().join() === 'text,text,text', 'one Undo removes all three circles and nothing else', JSON.stringify(left.map((e) => e.type)));

  console.log('\n== 2. slots, one text turned 30°');
  await clear();
  await addText('0,0', 'ITEM 22'); await addText('40,0', 'TURNED 30', '30');
  await select(['text']);
  await typeCmd('TCIRCLE'); await typeCmd(''); await typeCmd('S'); await typeCmd('');
  f = await frames();
  const dir = (p) => Math.atan2(p.pts[1].y - p.pts[0].y, p.pts[1].x - p.pts[0].x) * 180 / Math.PI;
  ok(f.length === 2 && f.every((e) => e.closed && e.pts.map((q) => q.b).join() === '0,1,0,1'), 'two closed polylines with two bulges of 1', JSON.stringify(f));
  ok(f.length === 2 && near(dir(f[0]), 0) && near(dir(f[1]), 30), 'the slot of the turned text is turned 30°', f.map(dir).join());
  await zoom(); await shot('2-slots');

  console.log('\n== 3. rectangles, Constant, Both');
  await clear();
  await addText('0,0', '1'); await addText('0,15', 'ITEM 22'); await addText('0,30', 'A LONGER ITEM NUMBER 333');
  await select(['text']);
  await typeCmd('TCIRCLE'); await typeCmd(''); await typeCmd('R'); await typeCmd('C'); await typeCmd('B');
  f = await frames();
  const size = (p) => [Math.hypot(p.pts[1].x - p.pts[0].x, p.pts[1].y - p.pts[0].y), Math.hypot(p.pts[2].x - p.pts[1].x, p.pts[2].y - p.pts[1].y)];
  bx = await boxes();
  const longest = Math.max(...bx.map((b) => Math.hypot(b.corners[1].x - b.corners[0].x, b.corners[1].y - b.corners[0].y)));
  ok(f.length === 3 && f.every((p) => near(size(p)[0], longest + 1.75) && near(size(p)[1], size(f[0])[1])), 'three rectangles of one size, that of the longest text', JSON.stringify(f.map(size)));
  await zoom(); await shot('3-constant');

  console.log('\n== 4. a paragraph of three lines');
  await clear();
  await typeCmd('MTEXT'); await typeCmd('0,0'); await typeCmd('120,-30');
  await page.waitForSelector('[data-text-edit]');
  await page.keyboard.type('SHORT'); await page.keyboard.press('Enter'); await page.keyboard.type('A LONGER SECOND LINE'); await page.keyboard.press('Enter'); await page.keyboard.type('END');
  await page.keyboard.press('Control+Enter'); await page.waitForTimeout(250);
  const mt = await texts();
  ok(mt.length === 1 && mt[0].s.split('\n').length === 3 && mt[0].ww > 100, 'one paragraph text of three lines, wrap width 120', JSON.stringify(mt));
  await select(['text']);
  await typeCmd('TCIRCLE'); await typeCmd(''); await typeCmd('R'); await typeCmd('');
  f = await frames();
  bx = await boxes();
  const ys = f[0] ? f[0].pts.map((p) => p.y) : [], xs = f[0] ? f[0].pts.map((p) => p.x) : [];
  ok(f.length === 1 && bx[0].corners.every((p) => p.x >= Math.min(...xs) && p.x <= Math.max(...xs) && p.y >= Math.min(...ys) && p.y <= Math.max(...ys)) && Math.max(...ys) - Math.min(...ys) > 3 * 2.5, 'the rectangle goes round all three lines', JSON.stringify(f));
  ok(f.length === 1 && Math.max(...xs) - Math.min(...xs) < 60, 'and not round the empty part of the 120 wide frame', Math.max(...xs) - Math.min(...xs));
  await zoom(); await shot('4-paragraph');

  console.log('\n== 5. a line and a text together');
  await clear();
  await addText('0,0', 'ITEM 7');
  await typeCmd('LINE'); await typeCmd('0,-10'); await typeCmd('20,-10'); await typeCmd('');
  await page.evaluate(() => window.cadcraft.doc.change('t', () => { const d = window.cadcraft.doc; d.ensureLayer?.('NOTES'); const t = [...d.all()].find((e) => e.type === 'text'); d.update(t.id, { ...t, layer: 'NOTES' }); if (!d.layers.has('NOTES')) d.layers.set('NOTES', { ...d.layers.get('0'), name: 'NOTES' }); }));
  await select(['text', 'line']);
  await typeCmd('TCIRCLE'); await typeCmd(''); await typeCmd(''); await typeCmd('');
  f = await frames();
  ok(f.length === 1 && f[0].layer === 'NOTES', 'one frame, on the text’s layer', JSON.stringify(f));
  ok((await history()).includes('1 picked object was not text.'), 'the command line says one object was not text');
  await shot('5-line-and-text');

  console.log('\n== 6. Save as DXF and open it again');
  await select(['text']);
  await typeCmd('TCIRCLE'); await typeCmd(''); await typeCmd('S'); await typeCmd('');
  const before = (await frames()).map((e) => e.type).sort().join();
  const dl = page.waitForEvent('download');
  await typeCmd('DXFOUT');
  const file = path.join(SHOTS || '/tmp', 'mw163-frames.dxf');
  await (await dl).saveAs(file);
  await clear();
  await page.setInputFiles('[data-file]', file);   // the app's own Open
  await page.waitForTimeout(1500);
  const back = await frames();
  ok(before === 'circle,poly' && back.map((e) => e.type).sort().join() === before && back.every((e) => e.layer === 'NOTES'), 'a circle and a slot come back as a circle and a polyline on the text’s layer', JSON.stringify(back));
  await zoom(); await shot('6-reopened');
  if (!SHOTS) fs.rmSync(file, { force: true });

  console.log('\n== the command is offered, and the help has it');
  await page.click('[data-cmd-input]'); await page.keyboard.type('TCIR'); await page.waitForTimeout(400);
  ok((await history()).includes('Draw a circle, slot or rectangle round each selected text.'), 'typing TCIR offers TCIRCLE with its one-line help');
  await shot('7-suggest');
  await page.keyboard.press('Escape');
  const help = await page.evaluate(async () => { const r = await fetch('/assets/apps/cadcraft/dev/help/help.js'); return (await r.text()).includes('round texts'); });
  ok(help, 'the compiled help has the section');
  ok(problems.length === 0, 'no page errors, no app file failed', problems.join(' | '));
} catch (err) {
  ok(false, 'the run stopped', err.stack);
  await shot('stopped');
} finally {
  await browser.close();
}
console.log(`\nbrowser-mw163: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
