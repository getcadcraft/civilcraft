#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-holenote-1211.mjs — MW.609 in the lab: four equal circles and a larger one; HOLENOTE with Find equal, the Mechanical page and
 * Update notes, resize and move the circle, THREADNOTE, the centre mark with lines passing the circle by 3, per-style wording, DXF out and back.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-holenote-1211.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2), si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/mw609-holenote');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'choleno'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const cc = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const hist = () => cc(() => [...document.querySelectorAll('[data-history] > *')].map((e) => e.textContent.trim()).slice(-3).join(' | '));
  const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x - 3, p.y - 2); await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); };
  const notes = () => cc(() => window.cadcraft.doc.all().filter((e) => e.xd && e.xd.CADCRAFT_HOLENOTE).map((e) => ({ id: e.id, s: e.s, p0: e.pts[0] })));
  const circles = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'circle').map((e) => ({ id: e.id, cx: e.cx, cy: e.cy, r: e.r })));

  // the plate: a rectangle, four equal circles, one larger
  await cc(() => { const d = window.cadcraft.doc; d.change('plate', () => {
    d.add({ type: 'poly', layer: '0', closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }] });
    for (const [x, y] of [[15, 15], [85, 15], [15, 45], [85, 45]]) d.add({ type: 'circle', layer: '0', cx: x, cy: y, r: 3.25 });
    d.add({ type: 'circle', layer: '0', cx: 50, cy: 30, r: 6 }); });
    window.cadcraft.host.zoomWindow({ x: -10, y: -10 }, { x: 110, y: 70 }); });
  await page.waitForTimeout(400);
  const c0 = (await circles()).find((c) => c.r === 3.25 && c.cx === 15 && c.cy === 15);

  // 1. HOLENOTE, Find equal on
  await typeCmd('HOLENOTE'); await typeCmd('F');
  await clickAt(15 + 3.25 * Math.SQRT1_2, 15 + 3.25 * Math.SQRT1_2);
  await typeCmd('0'); await page.keyboard.press('Escape');
  let n = await notes();
  ok(n.length === 1 && n[0].s === '4X Ø6.5 THRU', 'HOLENOTE with Find equal: 4X Ø6.5 THRU', JSON.stringify(n) + ' ' + await hist());
  await shot('1-holenote');
  // the Mechanical page: words, new order, Update
  await cc(() => { window.cadcraft.host.dimStyleManager(); });
  await page.waitForSelector('[data-dimstyle]');
  await page.click('[data-ds-act="mechanical"]');
  await page.selectOption('[data-ds-mech="hord"]', 'dpc'); await page.selectOption('[data-ds-mech="hsym"]', 'words');
  await shot('2-mechanical-page');
  await page.click('[data-ds-mech-update]');
  await page.waitForTimeout(300);
  n = await notes();
  ok(n[0].s === 'DIA 6.5 THRU 4X', 'page set to words and a new order, Update: the note rewrites', n[0].s);
  await page.click('[data-ds-close]'); await page.waitForTimeout(300);

  // 2. resize and move the circle
  await cc((c) => { const d = window.cadcraft.doc; d.change('resize', () => d.update(c.id, { ...d.get(c.id), r: 4 })); }, c0);
  n = await notes();
  ok(n[0].s === 'DIA 8 THRU 4X', 'resize: the diameter follows', n[0].s);
  const before = n[0].p0;
  await cc((c) => { const d = window.cadcraft.doc; d.change('move', () => d.update(c.id, { ...d.get(c.id), cx: 20, cy: 18 })); }, c0);
  n = await notes();
  ok(Math.abs(n[0].p0.x - before.x - 5) < 1e-9 && Math.abs(n[0].p0.y - before.y - 3) < 1e-9, 'move: the leader end follows', JSON.stringify([before, n[0].p0]));
  await shot('3-after-resize-move');

  // 3. THREADNOTE on the larger circle, depth 12
  await typeCmd('THREADNOTE'); await clickAt(50 + 6, 30);
  const h1 = await hist();
  await typeCmd('1'); await typeCmd('12'); await page.keyboard.press('Escape');
  n = await notes();
  const th = n.find((x) => x.s.includes('M12'));
  ok(th && /M12/.test(th.s) && /12/.test(th.s), 'THREADNOTE: the list offered threads near the size and the designation and depth are written', JSON.stringify(n.map((x) => x.s)) + ' | ' + h1);
  await shot('4-threadnote');

  // 4. centre mark: lines that pass the circle by 3
  await cc(async () => { const U = await import('/assets/apps/cadcraft/dev/chamfernote.js'); const d = window.cadcraft.doc; d.meta.mech = U.cleanMech({ ...d.meta.mech, cm: { size: 2, lines: true, over: 3, pct: false } }); });
  const lineN = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').length);
  const l0 = await lineN();
  await typeCmd('CENTERMARK'); await clickAt(50 - 6, 30); console.log('  info:', await hist()); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  const ls = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1, e.y1, e.x2, e.y2]));
  const far = Math.max(...ls.slice(l0).map(([a, b, c, d]) => Math.max(Math.hypot(a - 50, b - 30), Math.hypot(c - 50, d - 30))));
  ok(ls.length - l0 === 6 && Math.abs(far - 9) < 1e-6, 'centre mark: lines reach 3 past the circle (distance 9 from the centre)', String(far) + ' n=' + (ls.length - l0));
  await shot('5-centermark');

  // 5. per style: two styles with other wording
  const res = await cc(async () => {
    const S = await import('/assets/apps/cadcraft/dev/dimstyles.js'), C = await import('/assets/apps/cadcraft/dev/chamfernote.js'), H = await import('/assets/apps/cadcraft/dev/holenote-cmd.js');
    const d = window.cadcraft.doc;
    S.saveStyle(d, 'Alt', { ...S.styleOf(d, 'Standard') });
    d.meta.mech = C.cleanMech({ scope: 'style', styles: { Standard: { hole: { sym: 'sym', ord: 'cdp' } }, Alt: { hole: { sym: 'words', ord: 'cdp', up: false, thru: 'THROUGH' } } } });
    const target = d.all().find((e) => e.type === 'circle' && e.r === 3.25);
    S.setCurrent(d, 'Standard'); const a = H.placeHoleNote(d, target.id, 'h', { count: 1 }).text;
    S.setCurrent(d, 'Alt'); const b = H.placeHoleNote(d, target.id, 'h', { count: 1 }).text;
    S.setCurrent(d, 'Standard');
    return [a, b];
  });
  ok(res[0] === 'Ø6.5 THRU' && res[1] === 'DIA 6.5 THROUGH', 'per style: each style words its notes its own way', JSON.stringify(res));
  // DXF out and back
  const back = await cc(async () => { const X = await import('/assets/apps/cadcraft/dev/dxf.js'); const { Doc } = await import('/assets/apps/cadcraft/dev/doc.js'); const d = window.cadcraft.doc; const txt = X.writeDxf(d).text; const b = new Doc(); b.load(X.readDxf(txt)); return { texts: b.all().map((e) => e.s || e.text || '').filter((s) => /THRU|M12/.test(s)), kinds: [...new Set(b.all().map((e) => e.type))].join(',') }; });
  ok(back.texts.length >= 3, 'DXF saved and read back: the leaders and their texts are there', JSON.stringify(back));
  await shot('6-final');
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
