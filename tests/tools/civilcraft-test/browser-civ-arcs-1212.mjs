#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-civ-arcs-1212.mjs — s-2678 (2026-12-12) in the real /lab/civilcraft page (headless Chromium, default layout pro-cad1, test admin tag civar1212):
 * the Drawing tab's Arc split button lists six methods, each with its own picture; arc by start / end / radius (minor, major, Left / Right), arc by
 * center / start / end (click and typed angle), the conic arc (typed rho and a point the curve passes through) each really drawn with clicks on the plan,
 * one undo step each, Esc cancels, and the Circle split button (center / radius, center / diameter, 2 points, 3 points).
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-civ-arcs-1212.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/s2678-arcs'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e = 0.6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civar1212'], { encoding: 'utf8' }) || '{}');
const pts = []; { let n = 1; for (let x = 0; x <= 400; x += 50) for (let y = 0; y <= 300; y += 50) pts.push([String(n++), x, y, 100, 'G']); }
const proj = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civar1212', units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cc-civil-ser-radius'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  const E = (fn, arg) => page.evaluate(fn, arg);
  const shot = (n, o = {}) => page.screenshot({ path: path.join(SHOTS, n), ...o });
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'civar.civilcraft.json'); }, proj);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 50); await page.waitForTimeout(600);
  for (const sel of ['.nh-offer [data-k="no"]', '[data-nh-close]']) if (await page.$(sel)) await page.click(sel).catch(() => {});
  await E(() => window.civilcraft.setTool('select'));
  await E(() => window.civilcraft.command('fit')); await page.waitForTimeout(400);
  console.log('layout: ' + await E(() => [...document.body.classList].find((c) => c.startsWith('ws-layout-'))));
  const state = (fn) => E((src) => (0, eval)('(' + src + ')')(window.civilcraft.project), fn.toString());
  const status = () => E(() => document.querySelector('[data-status]')?.textContent || '');
  const S = (x, y) => E(([a, b]) => window.civilcraft.toScreen(a, b), [x, y]);
  const click = async (x, y) => { const q = await S(x, y); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(250); };
  const move = async (x, y) => { const q = await S(x, y); await page.mouse.move(q.x, q.y); await page.waitForTimeout(200); };
  const nF = () => state((p) => p.state.features.length);
  const last = () => state((p) => p.state.features.at(-1));
  const undo = async () => { await E(() => window.civilcraft.command('undo')); await page.waitForTimeout(250); };
  const arcOf = (f) => { const a = f.pts[0], b = f.pts[1], bb = a.b, k = (1 - bb * bb) / (4 * bb), dx = b.x - a.x, dy = b.y - a.y; return { r: Math.hypot(dx, dy) * (1 + bb * bb) / (4 * Math.abs(bb)), cx: (a.x + b.x) / 2 - k * dy, cy: (a.y + b.y) / 2 + k * dx, sweep: 4 * Math.atan(bb) }; };
  const pick = async (id) => { await page.click('[data-ws-split="cvdraw.arc"] summary'); await page.waitForTimeout(250); await page.click(`[data-ws-split="cvdraw.arc"] .ws-split-more [data-ws-command="${id}"]`); await page.waitForTimeout(350); };

  console.log('the Arc split button');
  await page.click('[data-ws-tab="t1"]'); await page.waitForTimeout(400);
  ok(await page.locator('[data-ws-split="cvdraw.arc"]').count() === 1, 'the Drawing tab has an Arc tool with a caret');
  await page.click('[data-ws-split="cvdraw.arc"] summary'); await page.waitForTimeout(300);
  const items = await E(() => [...document.querySelectorAll('[data-ws-split="cvdraw.arc"] .ws-split-more [data-ws-command]')].map((b) => ({ id: b.dataset.wsCommand, label: b.textContent.trim(), svg: !!b.querySelector('svg.ccic'), inner: b.querySelector('svg')?.innerHTML || '' })));
  ok(JSON.stringify(items.map((i) => i.id)) === JSON.stringify(['cvdraw.arc', 'cvdraw.arcser', 'cvdraw.arccse', 'cvdraw.tarc', 'cvdraw.fillet', 'cvdraw.conic']), 'the caret lists the six methods in the owner\'s order', items.map((i) => i.id));
  ok(items.every((i) => i.svg), 'every entry has a drawing, not a font glyph', items.map((i) => [i.id, i.svg]));
  ok(new Set(items.map((i) => i.inner)).size === items.length, 'the six pictures are all different');
  console.log('       ' + items.map((i) => i.label).join(' | '));
  const box = await E(() => { const r = document.querySelector('[data-ws-split="cvdraw.arc"] .tr-more-list').getBoundingClientRect(); return { x: r.x - 8, y: r.y - 40, width: r.width + 16, height: r.height + 48 }; });
  await shot('caret-list.png', { clip: box });
  await shot('caret-full.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (await page.locator('[data-ws-split="cvdraw.arc"] .ws-split-more[open]').count()) await page.click('[data-ws-split="cvdraw.arc"] summary');
  console.log('arc by start, end and radius');
  let n0 = await nF();
  await pick('cvdraw.arcser');
  ok(await page.locator('[data-dw-m-panel="" ][data-dw-m-tool="dw-arcser"]').count() === 1, 'its panel opens with a Radius box');
  ok(/click the start/i.test(await status()), 'the status line tells the steps: ' + (await status()).slice(0, 80));
  await click(125, 125); await click(175, 125);
  ok(/type the radius/i.test(await status()), 'after the end: ' + (await status()).slice(0, 90));
  await page.fill('[data-dw-ser-r]', '40'); await move(150, 160); await page.waitForTimeout(200);
  await shot('ser-preview.png');
  await click(150, 160);
  let a = await last(), g = arcOf(a);
  ok(await nF() === n0 + 1 && a.shape === 'arc', 'a click on the bulge side with radius 40 adds one arc');
  ok(near(g.r, 40, 0.05) && near(g.cx, 150, 0.3) && near(g.cy, 125 - Math.sqrt(1600 - 625), 0.3) && near(Math.abs(g.sweep), 2 * Math.asin(25 / 40), 1e-4), 'minor arc: radius 40, center (150, 93.78), 77.4 degrees', g);
  ok(g.cy < 125 && a.pts[0].b < 0, 'it bulges to the clicked (left, north) side: center on the other side, clockwise', a.pts[0].b);
  await undo();
  ok(await nF() === n0, 'one undo removes it');
  // the other side by typed values: Right button
  await click(125, 125); await click(175, 125);
  await page.click('[data-dw-ser-right]'); await page.waitForTimeout(300);
  a = await last(); g = arcOf(a);
  ok(await nF() === n0 + 1 && a.pts[0].b > 0 && near(g.cy, 125 + Math.sqrt(1600 - 625), 0.3), 'the Right button: bulges south, counter-clockwise, center (150, 156.2)', g);
  await undo();
  // the longer way round
  await click(125, 125); await click(175, 125);
  await page.check('[data-dw-ser-major]'); await page.fill('[data-dw-ser-r]', '30');
  await page.click('[data-dw-ser-left]'); await page.waitForTimeout(300);
  a = await last(); g = arcOf(a);
  ok(await nF() === n0 + 1 && near(g.r, 30, 0.05) && near(Math.abs(g.sweep), 2 * Math.PI - 2 * Math.asin(25 / 30), 1e-4), 'Major arc ticked: the longer way round (sweep 360 - 112.9 degrees)', g);
  ok(near(g.cy, 125 + Math.sqrt(900 - 625), 0.3), 'major arc bulging north has its center on the north side', g);
  await shot('ser-major.png');
  await undo();
  await page.fill('[data-dw-ser-r]', '10'); await click(125, 125); await click(175, 125);
  await page.click('[data-dw-ser-left]'); await page.waitForTimeout(200);
  ok(await nF() === n0 && /too small/i.test(await page.locator('[data-dw-m-note]').textContent()), 'a radius under half the chord: refused with a plain sentence');
  // Esc cancels
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  await click(125, 225);
  ok(await nF() === n0, 'Esc dropped the half-made arc: the next click only starts a new one');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await page.locator('[data-dw-m-panel]').count() === 0, 'Esc again ends the tool and the panel goes');

  console.log('arc by center, start and end');
  await pick('cvdraw.arccse');
  ok(await page.locator('[data-dw-m-tool="dw-arccse"]').count() === 1, 'its panel opens with an Angle box');
  await click(225, 125); await click(255, 125); await move(225, 155);
  await shot('cse-preview.png');
  await click(225, 155);
  a = await last(); g = arcOf(a);
  ok(await nF() === n0 + 1 && near(g.r, 30, 0.3) && near(g.cx, 225, 0.3) && near(g.cy, 125, 0.3) && near(g.sweep, Math.PI / 2, 0.01), 'center, start, end by clicks: radius 30 about (225, 125), a quarter turn counter-clockwise', g);
  ok(near(a.pts[1].x, 225, 0.5) && near(a.pts[1].y, 155, 0.5), 'the end lies on the circle straight above the center (225, 155)', a.pts[1]);
  await undo();
  ok(await nF() === n0, 'one undo removes it');
  await click(225, 125); await click(255, 125);
  await page.fill('[data-dw-cse-a]', '135'); await page.press('[data-dw-cse-a]', 'Enter'); await page.waitForTimeout(300);
  a = await last(); g = arcOf(a);
  ok(await nF() === n0 + 1 && near(g.sweep, 135 * Math.PI / 180, 0.01) && near(g.r, 30, 0.3), 'a typed angle of 135 degrees + Enter', g);
  await undo();
  await click(225, 125); await click(255, 125);
  await page.fill('[data-dw-cse-a]', '300'); await page.click('[data-dw-m-draw]'); await page.waitForTimeout(300);
  a = await last(); g = arcOf(a);
  ok(await nF() === n0 + 1 && near(g.sweep, 300 * Math.PI / 180, 0.01) && near(g.cx, 225, 0.3), 'a 300 degree arc keeps its center (the Draw button)', g);
  await undo();
  await page.fill('[data-dw-cse-a]', '');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(250);

  console.log('conic arc');
  await pick('cvdraw.conic');
  ok(await page.locator('[data-dw-m-tool="dw-conic"]').count() === 1, 'its panel opens with a Rho box');
  await click(125, 225); await click(175, 285); await click(225, 225);
  ok(/pass through/i.test(await status()), 'after three places: ' + (await status()).slice(0, 100));
  await page.fill('[data-dw-cn-rho]', '0.5'); await move(175, 250); await page.waitForTimeout(250);
  await shot('conic-live.png');
  ok(/parabola/.test(await page.locator('[data-dw-m-note]').textContent()), 'the panel names the curve live: ' + await page.locator('[data-dw-m-note]').textContent());
  await page.press('[data-dw-cn-rho]', 'Enter'); await page.waitForTimeout(350);
  let c = await last();
  ok(await nF() === n0 + 1 && c.shape === 'polyline' && c.closed === false && /^Conic arc/.test(c.name), 'rho 0.5 + Enter adds ONE polyline named ' + c.name + ' (' + c.pts.length + ' points)');
  const P0 = c.pts[0], P1 = { x: 175, y: 285 }, P2 = c.pts.at(-1);
  const hgt = (P0.y + 2 * P1.y + P2.y) / 4 - (P0.y + P2.y) / 2;
  const onPar = c.pts.every((q) => { const u = (q.x - (P0.x + P2.x) / 2) / ((P2.x - P0.x) / 2); return Math.abs(q.y - ((P0.y + P2.y) / 2 + (P1.y - (P0.y + P2.y) / 2) / 2 * (1 - u * u) + 0 * u)) < 0.6 + Math.abs(P0.y - P2.y); });
  ok(onPar && c.pts.length > 8, 'every vertex is on the parabola through the three places', c.pts.length);
  ok(c.pts.every((q) => Number.isFinite(q.z)), 'the vertices carry an elevation, as any drawn shape');
  await shot('conic-parabola.png');
  await undo();
  ok(await nF() === n0, 'one undo removes the whole polyline');
  // a point the curve must pass through: pick it on a rho 0.8 curve
  await click(125, 225); await click(175, 285); await click(225, 225);
  await page.fill('[data-dw-cn-rho]', '0.5');   // a typed rho is there, and the click on a place still wins
  const w = 0.8 / 0.2, tt = 0.4, den = (1 - tt) ** 2 + 2 * w * tt * (1 - tt) + tt * tt;
  const X = { x: (125 * (1 - tt) ** 2 + 2 * w * 175 * tt * (1 - tt) + 225 * tt * tt) / den, y: (225 * (1 - tt) ** 2 + 2 * w * 285 * tt * (1 - tt) + 225 * tt * tt) / den };
  await click(X.x, X.y);
  c = await last();
  const dseg = (p, u, v) => { const dx = v.x - u.x, dy = v.y - u.y, l2 = dx * dx + dy * dy, s = l2 ? Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / l2)) : 0; return Math.hypot(p.x - u.x - s * dx, p.y - u.y - s * dy); };
  const dmin = Math.min(...c.pts.slice(1).map((q, i) => dseg(X, c.pts[i], q)));
  ok(await nF() === n0 + 1 && c.shape === 'polyline' && dmin < 0.8, 'a click on a place makes the curve pass through it (hyperbola piece, rho 0.8): within ' + dmin.toFixed(2) + ' ft', dmin);
  ok(/hyperbola/.test(await status()), 'the status line says what was drawn: ' + (await status()).slice(0, 140));
  await shot('conic-through.png');
  // it is a plain polyline the trace commands take
  await E(() => window.civilcraft.command('dw-tofeature')); await page.waitForTimeout(400);
  const fl = await last();
  ok(fl.shape !== 'polyline' && fl.pts.length === c.pts.length, 'Trace as feature line takes the conic polyline (' + fl.pts.length + ' points)');
  await undo(); await undo();
  ok(await nF() === n0, 'undo steps back to the start');
  // ellipse and out-of-angle refusals (the trace command ended the tool: pick it again)
  await pick('cvdraw.conic');
  await click(125, 225); await click(175, 285); await click(225, 225);
  await page.fill('[data-dw-cn-rho]', '0.2'); await move(175, 250);
  ok(/ellipse/.test(await page.locator('[data-dw-m-note]').textContent()), 'rho 0.2 is named an ellipse piece');
  await page.fill('[data-dw-cn-rho]', '1.5'); await page.press('[data-dw-cn-rho]', 'Enter'); await page.waitForTimeout(200);
  ok(await nF() === n0 && /above 0 and below 1/.test(await page.locator('[data-dw-m-note]').textContent()), 'rho 1.5 is refused in words');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok(await page.locator('[data-dw-m-panel]').count() === 0 && await nF() === n0, 'Esc in the panel cancels the half-made conic and ends the tool');

  console.log('the Circle split button');
  await page.click('[data-ws-split="cvdraw.circle"] summary'); await page.waitForTimeout(300);
  const citems = await E(() => [...document.querySelectorAll('[data-ws-split="cvdraw.circle"] .ws-split-more [data-ws-command]')].map((b) => ({ id: b.dataset.wsCommand, label: b.textContent.trim(), svg: !!b.querySelector('svg.ccic'), inner: b.querySelector('svg')?.innerHTML || '' })));
  ok(JSON.stringify(citems.map((i) => i.id)) === JSON.stringify(['cvdraw.circle', 'cvdraw.circled', 'cvdraw.circle2', 'cvdraw.circle3']), 'the Circle caret lists center / radius, center / diameter, 2 points, 3 points', citems.map((i) => i.id));
  ok(citems.every((i) => i.svg) && new Set(citems.map((i) => i.inner)).size === 4, 'each has its own drawing');
  console.log('       ' + citems.map((i) => i.label).join(' | '));
  const cbox = await E(() => { const r = document.querySelector('[data-ws-split="cvdraw.circle"] .tr-more-list').getBoundingClientRect(); return { x: r.x - 8, y: r.y - 40, width: r.width + 16, height: r.height + 48 }; });
  await shot('circle-caret-list.png', { clip: cbox });
  await page.click('[data-ws-split="cvdraw.circle"] summary'); await page.waitForTimeout(200);
  const cpick = async (id) => { await page.click('[data-ws-split="cvdraw.circle"] summary'); await page.waitForTimeout(250); await page.click(`[data-ws-split="cvdraw.circle"] .ws-split-more [data-ws-command="${id}"]`); await page.waitForTimeout(350); };
  const circ = (f) => ({ cx: (f.pts[0].x + f.pts[1].x) / 2, cy: (f.pts[0].y + f.pts[1].y) / 2, r: Math.hypot(f.pts[0].x - f.pts[1].x, f.pts[0].y - f.pts[1].y) / 2 });
  await cpick('cvdraw.circle');
  await click(225, 175); await page.keyboard.type('15'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  let cc = await last(), cg = circ(cc);
  ok(await nF() === n0 + 1 && cc.shape === 'circle' && near(cg.r, 15, 0.05) && near(cg.cx, 225, 0.4), 'Center / Radius (the original): typed 15 is a radius of 15', cg);
  await undo();
  await cpick('cvdraw.circled');
  ok(/Diameter/.test(await page.locator('[data-dw-cr-bar]').textContent()), 'the box in the plan bar now asks for a Diameter');
  await click(225, 175); await page.keyboard.type('40'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  cc = await last(); cg = circ(cc);
  ok(await nF() === n0 + 1 && cc.shape === 'circle' && near(cg.r, 20, 0.05) && near(cg.cx, 225, 0.4) && near(cg.cy, 175, 0.4), 'Center / Diameter: typed 40 is a diameter: radius 20 about (225, 175)', cg);
  await undo();
  ok(await nF() === n0, 'one undo removes it');
  await click(225, 175); await click(255, 175);
  cc = await last(); cg = circ(cc);
  ok(await nF() === n0 + 1 && near(cg.r, 30, 0.5), 'two clicks (center, a point on the circle) still draw it', cg);
  await undo();
  await cpick('cvdraw.circle2');
  await click(275, 175); await move(325, 175); await shot('circle2-preview.png'); await click(325, 175);
  cc = await last(); cg = circ(cc);
  ok(await nF() === n0 + 1 && near(cg.r, 25, 0.5) && near(cg.cx, 300, 0.5) && near(cg.cy, 175, 0.5), '2 points: the two clicks are the ends of a diameter: center (300, 175), radius 25', cg);
  await undo();
  await cpick('cvdraw.circle3');
  await click(355, 225); await click(330, 250); await move(305, 225); await shot('circle3-preview.png'); await click(305, 225);
  cc = await last(); cg = circ(cc);
  ok(await nF() === n0 + 1 && near(cg.r, 25, 0.6) && near(cg.cx, 330, 0.6) && near(cg.cy, 225, 0.6), '3 points: the circle through (355,225) (330,250) (305,225): center (330, 225), radius 25', cg);
  await undo();
  await click(125, 275); await click(175, 275); await click(225, 275);
  ok(await nF() === n0 && /in a line/.test(await status()), '3 points in a line: refused in words: ' + (await status()).slice(0, 80));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150); await click(125, 125);
  ok(await nF() === n0, 'Esc dropped the places so far');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);

  console.log('typed names (the Drafting style\'s command line; the CivilCraft style has no typed words)');
  const typedWords = await E(async () => { const m = await import('/assets/apps/civilcraft/dev/input-civilcraft.js'); return m.STYLES.drafting.typed; });
  for (const [word, id] of [['ARCSER', 'cvdraw.arcser'], ['ARCCSE', 'cvdraw.arccse'], ['CONICARC', 'cvdraw.conic'], ['ARC', 'cvdraw.arc'], ['CIRCLE2P', 'cvdraw.circle2'], ['CIRCLE3P', 'cvdraw.circle3'], ['CIRCLED', 'cvdraw.circled']]) ok(typedWords[id]?.includes(word), 'the word ' + word + ' is registered for ' + id);
  const all = Object.values(typedWords).flat();
  ok(new Set(all).size === all.length, 'no typed word is used by two commands', all.length);
  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
  await ctx.close();
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
