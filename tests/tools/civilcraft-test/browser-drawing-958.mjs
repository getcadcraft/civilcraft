#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-958.mjs — FX.958 (s-2578): the Drawing tab, in headless Chromium at https://getcadcraft.com/lab/civilcraft (minted test admin, tag dw958),
 * 1280 x 800, MOUSE then TOUCH. Run as root:
 *   flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-drawing-958.mjs
 * Shots in tmp/shots/fx958/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/fx958'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 400) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'dw958'], { encoding: 'utf8' }) || '{}');
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'dw958', units: 'ft', points: [['1', 0, 0, 100, 'G'], ['2', 100, 0, 101, 'G'], ['3', 0, 100, 102, 'G'], ['4', 100, 100, 103, 'G']], seq: 90 });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function openPage(touch) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: !!touch, isMobile: false });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto('https://getcadcraft.com/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'dw.civilcraft.json'); }, FILE);
  await page.waitForTimeout(800);
  if (await page.$('.nh-offer [data-k="no"]')) await page.click('.nh-offer [data-k="no"]');
  return page;
}
const run = async (touch) => {
  const label = touch ? 'touch' : 'mouse';
  console.log('\n== ' + label + ' ==');
  const page = await openPage(touch);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, label + '-' + n + '.png') });
  const shapes = () => E(() => (window.civilcraft.project.state.features || []).filter((f) => f.shape).map((f) => ({ id: f.id, shape: f.shape, n: f.pts.length, closed: f.closed, cons: f.construction, pts: f.pts.map((p) => ({ x: p.x, y: p.y, b: p.b })) })));
  // the ribbon: Drawing tab, after Home
  await E(() => window.ccInput?.setStyle?.('ribbon')); await E(() => window.ccShellWorkspace.set('pro-cad1')); await page.waitForTimeout(1500);
  const tabs = await page.$$eval('[data-ws-tab]', (bs) => bs.map((b) => b.textContent.trim()));
  ok(tabs[1] === 'Drawing', label + ': Drawing is the tab after Home', tabs);
  await page.click('[data-ws-tab]:text-is("Drawing")'); await page.waitForTimeout(500);
  const ids = ['cvdraw.line', 'cvdraw.polyline', 'cvdraw.arc', 'cvdraw.circle', 'cvdraw.rect', 'cvdraw.move', 'cvdraw.copy', 'cvdraw.rotate', 'cvdraw.offset', 'cvdraw.to-feature', 'cvdraw.to-pad', 'cvdraw.to-parcel'];
  for (const id of ids) ok((await page.$('.ws-ribbon [data-ws-command="' + id + '"]')) !== null, label + ': button ' + id);
  const names = await page.$$eval('.ws-ribbon .ws-group-name, .ws-ribbon .ws-group-label, .ws-ribbon .ws-group-title', (g) => g.map((x) => x.textContent.trim()));
  console.log('   groups: ' + names.join(' | '));
  const icons = await page.$$eval(ids.map((i) => '.ws-ribbon [data-ws-command="' + i + '"]').join(','), (bs) => bs.map((b) => !!b.querySelector('svg, i.bi, img')));
  ok(icons.length === 12 && icons.every(Boolean), label + ': every button shows an icon', icons);
  await E(() => window.civilcraft.view.fit({ minX: 0, minY: 0, maxX: 110, maxY: 110 })); await page.waitForTimeout(400);
  await shot('01-tab');
  const at = (x, y) => E(({ x, y }) => { const s = window.civilcraft.toScreen(x, y); return { x: s.x, y: s.y }; }, { x, y });
  const tap = async (x, y) => { const s = await at(x, y); if (touch) await page.touchscreen.tap(s.x, s.y); else await page.mouse.click(s.x, s.y); await page.waitForTimeout(touch ? 600 : 120); };
  const clickCmd = async (id) => { await page.click('.ws-ribbon [data-ws-command="' + id + '"]'); await page.waitForTimeout(250); };
  // draw the five shapes
  await clickCmd('cvdraw.line'); ok(await E(() => window.civilcraft.tool) === 'dw-line', label + ': Line tool on');
  await tap(10, 10); await tap(60, 10);
  await clickCmd('cvdraw.circle'); await tap(30, 60); await tap(45, 60);
  await clickCmd('cvdraw.rect'); await tap(70, 40); await tap(90, 60);
  await clickCmd('cvdraw.arc'); await tap(10, 90); await tap(30, 98); await tap(50, 90);
  await clickCmd('cvdraw.polyline'); await tap(60, 90); await tap(75, 80); await tap(90, 90);
  await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  let S = await shapes();
  console.log('   shapes: ' + S.map((s) => s.shape + ':' + s.n).join(' '));
  ok(S.map((s) => s.shape).join() === 'line,circle,rect,arc,polyline', label + ': line, circle, rectangle, arc and polyline drawn', S.map((s) => s.shape));
  ok(S.every((s) => s.cons), label + ': all are construction geometry');
  const c = S.find((s) => s.shape === 'circle'), rc = S.find((s) => s.shape === 'rect');
  ok(c && c.closed && c.pts.length === 2 && c.pts.every((p) => p.b === 1), label + ': circle = two half circles', c);
  ok(rc && rc.pts.length === 4 && Math.abs(rc.pts[1].x - rc.pts[0].x - 20) < 0.01 && Math.abs(rc.pts[2].y - rc.pts[1].y - 20) < 0.01, label + ': rectangle 20 x 20');
  ok(S.find((s) => s.shape === 'polyline').n === 3, label + ': polyline has 3 vertices (Enter finished it)');
  await shot('02-drawn');
  // select the rectangle by clicking its edge, then Move: base, target
  await E(() => window.civilcraft.setTool('select'));
  await tap(80, 40); ok((await E(() => window.civilcraft.sel))?.kind === 'feature', label + ': a drawn shape is selected by a click');
  await clickCmd('cvdraw.move'); await tap(70, 40); await tap(70, 45);
  S = await shapes(); const r2 = S.find((s) => s.shape === 'rect');
  ok(Math.abs(r2.pts[0].y - 45) < 0.01 && Math.abs(r2.pts[0].x - 70) < 0.01, label + ': Move base (70,40) to (70,45) moved the rectangle by 5 up', r2.pts[0]);
  // copy: two places then Enter
  await clickCmd('cvdraw.copy'); await tap(70, 45); await tap(100, 45); await tap(100, 50); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  S = await shapes(); ok(S.filter((s) => s.shape === 'rect').length === 3, label + ': Copy made two copies', S.length);
  // rotate by panel: circle selected by click on its rim (45,60)
  await E(() => window.civilcraft.setTool('select')); await tap(45, 60);
  await clickCmd('cvdraw.rotate'); await page.waitForSelector('[data-dw-panel="dw-rotate"]');
  await page.fill('[data-dw-angle]', '45'); await page.click('[data-dw-apply]'); await page.waitForTimeout(250);
  S = await shapes(); const cc = S.find((s) => s.shape === 'circle');
  ok(Math.abs(Math.hypot(cc.pts[0].x - 30, cc.pts[0].y - 60) - 15) < 0.01 && Math.abs(Math.atan2(cc.pts[0].y - 60, cc.pts[0].x - 30) - Math.PI / 4) < 0.01, label + ': circle turned 45 degrees about its center', cc.pts[0]);
  await shot('03-rotate-panel'); await page.click('[data-dw-close]');
  // offset the line left by 2 (panel), original kept
  await E(() => window.civilcraft.setTool('select')); await tap(35, 10);
  await clickCmd('cvdraw.offset'); await page.waitForSelector('[data-dw-panel="dw-offset"]');
  await page.fill('[data-dw-dist]', '2'); await page.click('[data-dw-side="left"]'); await page.waitForTimeout(250);
  S = await shapes(); const lines = S.filter((s) => s.shape === 'line');
  ok(lines.length === 2 && lines[1].pts.every((p) => Math.abs(p.y - 12) < 0.01), label + ': line offset 2 to the left made a parallel copy at y = 12, original kept', lines.map((l) => l.pts));
  await page.click('[data-dw-close]');
  // snap: the Feature line tool snaps to the circle rim
  await E(() => window.civilcraft.setTool('feature'));
  const rim = await at(30 + 15 * Math.cos(Math.PI / 4 + Math.PI / 2), 60 + 15 * Math.sin(Math.PI / 4 + Math.PI / 2));
  await page.mouse.move(rim.x + 3, rim.y + 2); await page.waitForTimeout(250);
  const snap = await E(() => window.civilcraft.snap);
  ok(snap && ['vertex', 'near', 'mid', 'cross'].includes(snap.kind), label + ': Feature line snaps to the drawn circle', snap);
  await E(() => window.civilcraft.setTool('select'));
  // trace: rectangle -> pad, circle -> parcel, arc -> feature line
  const counts = () => E(() => ({ pads: window.civilcraft.project.state.pads.length, parcels: (window.civilcraft.project.state.parcels || []).length, plain: (window.civilcraft.project.state.features || []).filter((f) => !f.construction).length }));
  await E(() => window.civilcraft.setTool('select')); await tap(70, 55);
  await clickCmd('cvdraw.to-pad'); let k = await counts(); ok(k.pads === 1, label + ': Trace as pad from the rectangle', k);
  await E(() => window.civilcraft.setTool('select')); await tap(30 + 15 * Math.cos(Math.PI * 0.75), 60 + 15 * Math.sin(Math.PI * 0.75));
  await clickCmd('cvdraw.to-parcel'); k = await counts(); ok(k.parcels === 1, label + ': Trace as parcel from the circle', k);
  await E(() => window.civilcraft.setTool('select')); await tap(30, 98);
  await clickCmd('cvdraw.to-feature'); k = await counts(); ok(k.plain === 1, label + ': Trace as feature line from the arc', k);
  // undo reverses the last step; the file keeps shapes
  const before = (await shapes()).length;
  await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(150);
  ok((await E(() => window.civilcraft.project.state.features.filter((f) => !f.construction).length)) === 0, label + ': Undo takes the traced feature line out');
  const saved = await E(() => JSON.stringify(window.civilcraft.project.toJSON ? window.civilcraft.project.toJSON() : window.civilcraft.project.state));
  ok(saved.includes('"shape":"circle"') && saved.includes('"shape":"rect"'), label + ': the project keeps each shape kind');
  await shot('04-final');
  ok(before >= 7, label + ': drawn shapes remain', before);
  await page.context().close();
};
try { await run(false); await run(true); const real = problems.filter((x) => !/status of 429/.test(x));   // 429: the hardware-spec report's own 30 an hour throttle, repeated test loads
  ok(!real.length, 'no console errors (429 of the hardware report throttle left out)', real); }
finally { await browser.close(); admin('down'); }
console.log(`\nbrowser-drawing-958: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
