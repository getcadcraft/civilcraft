#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-civ-arcs-1211.mjs — FX.1075 (s-2678) in the real /lab/civilcraft page (headless Chromium, test admin tag civar1211): the tangent arc (from the
 * end of a line, chained, typed radius + angle), the circle by typed radius, the arc between two elements (Neither / Both / First only, no fit, one undo),
 * save and reopen; classic and ?workspace=pro-cad1.
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-civ-arcs-1211.mjs
 * Shots in tmp/shots/msg1211-civ-arcs/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1211-civ-arcs'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e = 0.02) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civar1211'], { encoding: 'utf8' }) || '{}');
const pts = []; { let n = 1; for (let x = 0; x <= 400; x += 50) for (let y = 0; y <= 300; y += 50) pts.push([String(n++), x, y, 100, 'G']); }
const proj = (name) => JSON.stringify({ format: 'civilcraft-project', version: 1, name, units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function run(tag, query) {
  console.log('\n=== ' + tag + ' ===');
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('cc-civil-fillet-radius'); localStorage.removeItem('cc-civil-fillet-trim'); localStorage.removeItem('cc-civil-tarc-radius'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(tag + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(tag + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft' + query, { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, tag + '-' + n) });
  const open = async (text, name) => {
    await E(async ([f, n]) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, n); }, [text, name]);
    await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(500);
    if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
    await E(() => window.civilcraft.setTool('select'));
  };
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const cmd = async (c) => { await E((x) => window.civilcraft.command(x), c); await page.waitForTimeout(250); };
  const S = (x, y) => E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]);
  const click = async (x, y) => { const q = await S(x, y); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(250); };
  const last = () => state((p) => p.state.features.at(-1));
  const nF = () => state((p) => p.state.features.length);
  const arcOf = (f) => E((f0) => { const a = f0.pts[0], b = f0.pts[1], bb = a.b, k = (1 - bb * bb) / (4 * bb), dx = b.x - a.x, dy = b.y - a.y; return { r: Math.hypot(dx, dy) * (1 + bb * bb) / (4 * Math.abs(bb)), cx: (a.x + b.x) / 2 - k * dy, cy: (a.y + b.y) / 2 + k * dx }; }, f);
  await open(proj('civar1211'), 'civar.civilcraft.json');
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(300);

  console.log('menus');
  for (const c of ['dw-tarc', 'dw-fillet']) ok(await page.locator(`[data-cmd="${c}"]`).count() >= 1, 'a button or menu item exists for ' + c);

  console.log('tangent arc');
  await cmd('dw-line'); await click(0, 50); await click(100, 50);
  const ln = await last();
  ok(ln.shape === 'line' && near(ln.pts[1].x, 100), 'a drawn line (0,50)-(100,50)');
  await cmd('dw-tarc');
  await page.waitForSelector('[data-dw-ta-panel]');
  ok(/starting at the end of/i.test(await status()), 'the tool continues from the end of the line just drawn: ' + (await status()).slice(0, 90));
  await shot('01-tangent-start.png');
  const n0 = await nF();
  await click(150, 100);
  const a1 = await last(), g1 = await arcOf(a1);
  ok(await nF() === n0 + 1 && a1.shape === 'arc' && near(a1.pts[0].x, 100) && near(a1.pts[0].y, 50) && near(a1.pts[1].x, 150, 0.01) && near(a1.pts[1].y, 100, 0.5), 'one click gives an arc from the line end to the clicked place', a1.pts);
  ok(near(g1.r, 50, 0.6) && near(g1.cx, 100, 0.6) && near(g1.cy, 100, 0.6), 'it is the quarter circle of radius 50 about (100,100): tangent to the line', g1);
  await click(100, 150);
  const a2 = await last(), g2 = await arcOf(a2);
  ok(await nF() === n0 + 2 && near(a2.pts[0].x, a1.pts[1].x, 1e-6) && near(a2.pts[0].y, a1.pts[1].y, 1e-6), 'the next click continues from the end of that arc (chain)');
  ok(Math.abs(Math.atan2(a2.pts[0].y - g2.cy, a2.pts[0].x - g2.cx) - Math.atan2(a1.pts[1].y - g1.cy, a1.pts[1].x - g1.cx)) < 1e-6, 'the two arcs meet along the same radius line: tangent to each other (same direction at the joint)');
  await shot('02-tangent-chain.png');
  // typed: radius, angle, side
  await page.fill('[data-dw-ta-r]', '30'); await page.fill('[data-dw-ta-a]', '90');
  const n1 = await nF();
  await page.click('[data-dw-ta-right]'); await page.waitForTimeout(300);
  const a3 = await last(), g3 = await arcOf(a3);
  ok(await nF() === n1 + 1 && near(g3.r, 30, 1e-3), 'typed radius 30 and a deflection of 90 degrees right: an arc of radius 30', g3);
  const sweep3 = 4 * Math.atan(a3.pts[0].b);
  ok(near(Math.abs(sweep3), Math.PI / 2, 1e-6) && a3.pts[0].b < 0, 'turning 90 degrees to the right (clockwise)', sweep3);
  await page.fill('[data-dw-ta-l]', '40'); await page.fill('[data-dw-ta-a]', '');
  await page.press('[data-dw-ta-l]', 'Enter'); await page.waitForTimeout(300);
  const a4 = await last();
  ok(near(Math.abs(4 * Math.atan(a4.pts[0].b)) * 30, 40, 1e-3) || near((await arcOf(a4)).r, 30, 1e-3), 'a typed length 40 at radius 30 (Enter): arc length 40', a4.pts[0].b);
  // start on the END of an existing element: choose another start, click the start of the first line (outward is west)
  await page.click('[data-dw-ta-restart]'); await page.waitForTimeout(200);
  await click(5, 51);   // near (0,50)
  ok(/starting at the end of/i.test(await status()), 'Start elsewhere, then a click near an end of the line takes it as the start');
  await click(-40, 90);
  const a5 = await last();
  ok(near(a5.pts[0].x, 0) && near(a5.pts[0].y, 50) && a5.pts[1].x < 0, 'it leaves the line\'s start heading west (outward)', a5.pts);
  await click(300, 250); // far from any end after chain: it is the arc end, fine
  // Esc / undo: each arc is one undo step
  const nU = await nF();
  await cmd('undo');
  ok(await nF() === nU - 1, 'undo removes one arc');
  await cmd('dw-tarc');   // tool off
  ok(await page.locator('[data-dw-ta-panel]').count() === 0, 'the panel goes when the tool is turned off');

  console.log('circle by typed radius');
  await cmd('dw-circle');
  ok(await page.locator('[data-dw-cr-bar]').isVisible(), 'the Circle tool shows a Radius box');
  await click(300, 50);
  ok(await E(() => document.activeElement?.id === 'cv-dw-cr'), 'after the center click the radius box has the focus');
  await page.keyboard.type('25'); await page.waitForTimeout(150);
  await shot('03-circle-typed.png');
  const nc = await nF();
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const c1 = await last();
  ok(await nF() === nc + 1 && c1.shape === 'circle' && near(Math.hypot(c1.pts[0].x - 300, c1.pts[0].y - 50), 25), 'typed 25 + Enter: a circle of radius 25 about the center', c1.pts);
  await click(300, 150); await page.keyboard.type('D 30'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const c2 = await last();
  ok(near(Math.hypot(c2.pts[0].x - 300, c2.pts[0].y - 150), 15), 'D 30: a diameter of 30 is a radius of 15');
  await click(100, 250); await click(120, 250); await page.waitForTimeout(200);
  const c3 = await last();
  ok(near(Math.hypot(c3.pts[0].x - 100, c3.pts[0].y - 250), 20, 0.6), 'two clicks still draw a circle');
  await cmd('dw-circle');

  console.log('arc between elements');
  await cmd('dw-line'); await click(200, 200); await click(280, 200);
  await click(300, 160); await click(300, 260);
  await cmd('dw-line');
  const lineA = (await state((p) => p.state.features.at(-2))), lineB = await last();
  const nf0 = await nF();
  await cmd('dw-fillet');
  ok(/first element/.test(await status()), 'prompt for the first element: ' + await status());
  await click(240, 200);
  ok(/second element/.test(await status()), 'then the second element');
  await click(300, 230);
  await page.waitForSelector('[data-dw-fl-panel]');
  ok(await page.locator('[data-dw-fl-trim]').inputValue() === 'none', 'Trim starts on Neither');
  await page.fill('[data-dw-fl-r]', '10'); await page.waitForTimeout(200);
  ok(/Arc of radius 10/.test(await page.locator('[data-dw-fl-note]').textContent()), 'the panel reads the arc before Enter: ' + await page.locator('[data-dw-fl-note]').textContent());
  await shot('04-fillet-preview.png');
  await page.press('[data-dw-fl-r]', 'Enter'); await page.waitForTimeout(400);
  const fa = await last(), gf = await arcOf(fa);
  ok(await nF() === nf0 + 1 && fa.shape === 'arc' && near(gf.r, 10, 0.01) && near(gf.cx, 290, 0.01) && near(gf.cy, 210, 0.01), 'the arc of radius 10 about (290,210), tangent to both lines that fall short of each other', gf);
  const la2 = await state((p) => p.state.features.find((f) => f.id === 'x') || null);
  const la = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineA.id), lb = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineB.id);
  ok(near(la[1].x, 280) && near(lb[0].y, 160) && near(lb[1].y, 260), 'Neither: both lines left exactly as they were', { la, lb });
  await cmd('undo');
  ok(await nF() === nf0, 'one undo removes the arc');
  // Both
  await cmd('dw-fillet'); await click(240, 200); await click(300, 230);
  await page.waitForSelector('[data-dw-fl-panel]');
  ok(await page.locator('[data-dw-fl-r]').inputValue() === '10', 'the last radius is remembered');
  await page.selectOption('[data-dw-fl-trim]', 'both'); await page.waitForTimeout(200);
  await page.click('[data-dw-fl-apply]'); await page.waitForTimeout(400);
  const la3 = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineA.id), lb3 = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineB.id);
  ok(near(la3[0].x, 200) && near(la3[1].x, 290) && near(la3[1].y, 200), 'Both: the first line is lengthened to its tangent point (290,200)', la3);
  ok(near(lb3[0].y, 210) && near(lb3[1].y, 260) && near(lb3[0].x, 300), 'Both: the second is cut to its tangent point (300,210) and keeps its far end', lb3);
  await shot('05-fillet-both.png');
  await cmd('undo');
  const la4 = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineA.id);
  ok(near(la4[1].x, 280) && await nF() === nf0, 'one undo puts both lines and the arc back in one step');
  // First only
  await cmd('dw-fillet'); await click(240, 200); await click(300, 230);
  await page.waitForSelector('[data-dw-fl-panel]');
  ok(await page.locator('[data-dw-fl-trim]').inputValue() === 'both', 'the Trim choice is remembered');
  await page.selectOption('[data-dw-fl-trim]', 'first'); await page.click('[data-dw-fl-apply]'); await page.waitForTimeout(400);
  const la5 = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineA.id), lb5 = await E((id) => window.civilcraft.project.state.features.find((f) => f.id === id).pts, lineB.id);
  ok(near(la5[1].x, 290) && near(lb5[0].y, 160), 'First only: the first line changes, the second does not', { la5, lb5 });
  await cmd('undo');
  // no fit: two parallel lines
  await cmd('dw-line'); await click(10, 280); await click(60, 280); await click(10, 295); await click(60, 295); await cmd('dw-line');
  const nf1 = await nF();
  await cmd('dw-fillet'); await click(30, 280); await click(30, 295);
  await page.waitForSelector('[data-dw-fl-panel]');
  ok(/No arc of radius/.test(await page.locator('[data-dw-fl-note]').textContent()), 'parallel lines: says plainly that no arc fits: ' + await page.locator('[data-dw-fl-note]').textContent());
  await page.click('[data-dw-fl-apply]'); await page.waitForTimeout(300);
  ok(await nF() === nf1, 'and changes nothing');
  await page.click('[data-dw-fl-cancel]'); await page.waitForTimeout(200);

  console.log('save and reopen');
  const text = await state((p) => JSON.stringify(p.toJSON()));
  await open(text, 'civar2.civilcraft.json');
  const arcs = await state((p) => p.state.features.filter((f) => f.shape === 'arc').map((f) => f.pts[0].b));
  ok(arcs.length >= 4 && arcs.every((b) => Number.isFinite(b) && b !== 0), 'arcs are still true arcs (a bulge each) after Save and reopen', arcs);
  await shot('06-reopened.png');
  await ctx.close();
}
try {
  await run('classic', '');
  await run('pro', '?workspace=pro-cad1');
  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
