#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-civ-conic-editor-1212.mjs — the Conic arc panel's optional shape editor in the real /lab/civilcraft page (headless Chromium, default layout
 * pro-cad1, test admin tag civce1212): hidden by default, a toggle (remembered on this computer), a hint before the three places exist, then a small
 * drawing (Start, Apex, End, the guides, the curve, the marker) and a slider that stay in step with the Rho box; dragging the marker or moving the slider
 * changes the live curve; Draw commits what is shown; the panel stays inside a 1280 x 800 window, floating and docked narrow.
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 290 node tools/civilcraft-test/browser-civ-conic-editor-1212.mjs [--shots <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/s2678-conic-editor'); fs.mkdirSync(SHOTS, { recursive: true });
const T0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e = 0.6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civce1212'], { encoding: 'utf8' }) || '{}');
const pts = []; { let n = 1; for (let x = 0; x <= 400; x += 50) for (let y = 0; y <= 300; y += 50) pts.push([String(n++), x, y, 100, 'G']); }
const proj = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'civce1212', units: 'ft', points: pts, seq: 900, alignments: [], pads: [], features: [] });
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cadcraft.tour', 'skipped'); if (!sessionStorage.getItem('cvEdInit')) { sessionStorage.setItem('cvEdInit', '1'); localStorage.removeItem('civilcraft.conic.editor'); } } catch { /* */ } });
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

  const pickConic = () => pick('cvdraw.conic');
  const vis = (sel) => E((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }, sel);
  const rhoBox = () => page.inputValue('[data-dw-cn-rho]');
  const sliderVal = () => page.inputValue('[data-dw-cn-ed-slider]');
  const curveD = () => E(() => document.querySelector('[data-dw-cn-ed-curve]')?.getAttribute('d') || '');
  const planShot = async () => (await page.locator('[data-plan], canvas').first().screenshot()).toString('base64');
  const noteText = () => page.locator('[data-dw-m-note]').textContent();
  const space = (s) => E((v) => document.documentElement.setAttribute('data-space', v), s);
  const setSlider = async (v) => { await E((x) => { const s = document.querySelector('[data-dw-cn-ed-slider]'); s.value = x; s.dispatchEvent(new Event('input', { bubbles: true })); }, String(v)); await page.waitForTimeout(250); };
  const panelFits = () => E(() => { const d = document.querySelector('[data-dw-m-panel]'), r = d.getBoundingClientRect(), b = d.querySelector('.cv-dlg-body'), dr = d.querySelector('[data-dw-m-draw]').getBoundingClientRect(); return { drawBottom: dr.bottom, top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: innerHeight, w: innerWidth, bodyScrolls: b.scrollHeight > b.clientHeight, svgW: document.querySelector('[data-dw-cn-ed-svg]')?.getBoundingClientRect().width || 0, state: d.dataset.fpState, pw: r.width }; });
  const n0 = await nF();
  await page.click('[data-ws-tab="t1"]'); await page.waitForTimeout(400);

  console.log('hidden by default, the toggle, the hint');
  await pickConic();
  ok(await page.locator('[data-dw-m-tool="dw-conic"]').count() === 1, 'the Conic arc panel opens');
  const tg = page.locator('[data-dw-cn-ed-toggle]');
  ok(await tg.count() === 1 && /btn-line/.test(await tg.getAttribute('class')) && /btn-xs-cc/.test(await tg.getAttribute('class')), 'the toggle uses the site button classes (btn-line btn-xs-cc)');
  ok(await tg.getAttribute('aria-pressed') === 'false' && /Show shape editor/.test(await tg.textContent()), 'the editor is off by default: "' + (await tg.textContent()).trim() + '", aria-pressed false');
  ok(!(await vis('[data-dw-cn-ed]')) && !(await vis('[data-dw-cn-ed-slider]')), 'nothing of the editor is visible while it is off');
  ok(await E(() => localStorage.getItem('civilcraft.conic.editor')) === null, 'nothing is stored until the user chooses');
  await tg.click(); await page.waitForTimeout(200);
  ok(await tg.getAttribute('aria-pressed') === 'true' && /Hide shape editor/.test(await tg.textContent()) && await vis('[data-dw-cn-ed]'), 'Show shape editor opens it (aria-pressed true, the word changes to Hide)');
  ok(await E(() => localStorage.getItem('civilcraft.conic.editor')) === '1', 'the choice is stored: civilcraft.conic.editor = 1');
  ok(await vis('[data-dw-cn-ed-hint]') && /Place the start, apex and end first/.test(await page.locator('[data-dw-cn-ed-hint]').textContent()), 'before the places: the hint in words');
  ok(await page.locator('[data-dw-cn-ed-svg]').count() === 0, 'and no drawing yet');
  await click(50, 100); await click(100, 30);
  ok(await vis('[data-dw-cn-ed-hint]') && await page.locator('[data-dw-cn-ed-svg]').count() === 0, 'still the hint after two places');

  console.log('the drawing');
  await click(150, 100);
  ok(!(await vis('[data-dw-cn-ed-hint]')) && await vis('[data-dw-cn-ed-svg]'), 'after the third place the hint is gone and the drawing is there');
  const labels = await E(() => [...document.querySelectorAll('[data-dw-cn-ed-label]')].map((e) => e.textContent));
  ok(JSON.stringify(labels) === JSON.stringify(['Start', 'Apex', 'End']), 'it labels Start, Apex and End', labels);
  let d0 = await curveD();
  ok(/^M[\d. -]+L/.test(d0) && d0.split('L').length > 8, 'it draws the curve as a path (' + d0.split('L').length + ' points)');
  ok(await vis('[data-dw-cn-ed-marker]'), 'the marker is on the guide');
  ok(await E(() => document.querySelectorAll('[data-dw-cn-ed-svg] line').length === 2 && document.querySelectorAll('[data-dw-cn-ed-svg] polyline').length === 1), 'the chord, the dashed guide from the middle to the apex and the dotted start-apex-end lines are there');
  ok(/Rho 0\.500: parabola/.test(await page.locator('[data-dw-cn-ed-now]').textContent()), 'with no rho typed it shows rho 0.500: parabola: ' + await page.locator('[data-dw-cn-ed-now]').textContent());
  ok(JSON.stringify(await E(() => [...document.querySelectorAll('[data-dw-cn-ed-zones] span, .cv-cn-ed-zones span')].map((e) => e.textContent))) === JSON.stringify(['Ellipse', 'Parabola (0.5)', 'Hyperbola']), 'the three zones are captioned under the slider');
  const sl = await E(() => { const s = document.querySelector('[data-dw-cn-ed-slider]'); return { min: s.min, max: s.max, step: s.step, label: s.getAttribute('aria-label') }; });
  ok(sl.min === '0.01' && sl.max === '0.99' && sl.step === '0.01' && /Rho/.test(sl.label), 'the slider: 0.01 to 0.99 step 0.01, labeled', sl);
  await shot('ed-paper-parabola.png');

  console.log('the slider');
  await page.fill('[data-dw-cn-rho]', '0.5'); await page.waitForTimeout(200);
  ok(await sliderVal() === '0.5', 'typing 0.5 puts the slider at 0.5');
  await move(100, 60); const planA = await planShot();
  await page.focus('[data-dw-cn-ed-slider]'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
  ok(await rhoBox() === '0.52', 'the arrow key moves the slider by .01 and the Rho box follows: ' + await rhoBox());
  await setSlider(0.2); await page.waitForTimeout(200);
  ok(await rhoBox() === '0.2' && await sliderVal() === '0.2', 'slider to 0.2: Rho box 0.2');
  const d1 = await curveD();
  ok(d1 !== d0 && d1.length > 20, 'the small drawing\'s curve changed');
  ok(await planShot() !== planA, 'the live curve on the plan changed too');
  ok(/ellipse/.test(await noteText()) && /Rho 0\.200: ellipse piece/.test(await page.locator('[data-dw-cn-ed-now]').textContent()), 'the panel names it live: ' + await noteText());
  await shot('ed-paper-ellipse.png');
  await setSlider(0.85); await page.waitForTimeout(200);
  ok(await rhoBox() === '0.85' && /hyperbola/.test(await noteText()), 'slider to 0.85: hyperbola piece');
  await shot('ed-paper-hyperbola.png');
  await space('model'); await page.waitForTimeout(300); await shot('ed-model-hyperbola.png');
  await setSlider(0.2); await shot('ed-model-ellipse.png'); await setSlider(0.5); await shot('ed-model-parabola.png');
  await space('paper'); await page.waitForTimeout(200);
  await page.fill('[data-dw-cn-rho]', '0.3'); await page.waitForTimeout(200);
  ok(await sliderVal() === '0.3', 'typing 0.3: the slider moves to 0.3');
  await page.fill('[data-dw-cn-rho]', '1.5'); await page.waitForTimeout(200);
  ok(await sliderVal() === '0.99' && /Rho must be above 0 and below 1/.test(await page.locator('[data-dw-cn-ed-now]').textContent()), 'typing 1.5: the slider stays at its end (0.99) and the existing error words show');
  await shot('ed-paper-error.png');
  await page.fill('[data-dw-cn-rho]', '-2'); await page.waitForTimeout(200);
  ok(await sliderVal() === '0.01', 'typing -2: the slider stays at the other end (0.01)');

  console.log('dragging the marker');
  await page.fill('[data-dw-cn-rho]', '0.5'); await page.waitForTimeout(250);
  const geom = () => E(() => { const m = document.querySelector('[data-dw-cn-ed-marker] circle:last-child').getBoundingClientRect(), svg = document.querySelector('[data-dw-cn-ed-svg]'), r = svg.getBoundingClientRect(), L = svg.querySelectorAll('line'), k = r.width / 220, g = L[1]; return { m: { x: m.x + m.width / 2, y: m.y + m.height / 2 }, a: { x: r.left + g.x1.baseVal.value * k, y: r.top + g.y1.baseVal.value * k }, b: { x: r.left + g.x2.baseVal.value * k, y: r.top + g.y2.baseVal.value * k } }; });
  let G = await geom();
  const at = (f) => ({ x: G.a.x + (G.b.x - G.a.x) * f, y: G.a.y + (G.b.y - G.a.y) * f });
  ok(Math.abs(G.m.x - at(0.5).x) < 1.5 && Math.abs(G.m.y - at(0.5).y) < 1.5, 'at rho 0.5 the marker sits half way along the guide');
  const planB = await planShot(), dB = await curveD();
  await page.mouse.move(G.m.x, G.m.y); await page.mouse.down();
  const tgt = at(0.8); await page.mouse.move(tgt.x + 20, tgt.y, { steps: 6 });   // the pointer wanders off the guide: it is projected on it
  await page.waitForTimeout(150);
  const midDrag = Number(await rhoBox());
  await page.mouse.up(); await page.waitForTimeout(250);
  const r1 = Number(await rhoBox());
  ok(near(r1, 0.8, 0.03) && midDrag > 0.5, 'dragging the marker to 80% of the guide sets rho ' + r1 + ' (live while dragging: ' + midDrag + ')', r1);
  ok(near(Number(await sliderVal()), r1, 0.011), 'the slider follows the marker: ' + await sliderVal());
  ok(await curveD() !== dB && await planShot() !== planB, 'the drawing\'s curve and the plan curve changed while dragging');
  G = await geom();
  ok(Math.abs(G.m.x - at(r1).x) < 1.5 && Math.abs(G.m.y - at(r1).y) < 1.5, 'and the marker rests on the guide at that rho');
  await page.mouse.move(G.m.x, G.m.y); await page.mouse.down(); await page.mouse.move(at(-0.5).x, at(-0.5).y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
  ok(await rhoBox() === '0.01', 'dragging past the midpoint end stops at 0.01: ' + await rhoBox());
  await page.mouse.move(G.m.x, G.m.y);
  G = await geom();
  await page.mouse.move(G.m.x, G.m.y); await page.mouse.down(); await page.mouse.move(at(0.3).x, at(0.3).y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(200);
  const r2 = Number(await rhoBox());
  ok(near(r2, 0.3, 0.03), 'a second drag, to 30%, sets ' + r2);
  // touch: a pointer of type touch on the marker
  G = await geom();
  const tch = await E(([sx, sy, ex, ey]) => { const g = document.querySelector('[data-dw-cn-ed-marker]'), w = document.querySelector('[data-dw-cn-ed-draw]'); const o = (type, x, y) => new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true }); g.dispatchEvent(o('pointerdown', sx, sy)); w.dispatchEvent(o('pointermove', ex, ey)); w.dispatchEvent(o('pointerup', ex, ey)); return document.querySelector('[data-dw-cn-rho]').value; }, [G.m.x, G.m.y, at(0.7).x, at(0.7).y]);
  ok(near(Number(tch), 0.7, 0.03), 'a touch pointer drags the marker too: rho ' + tch);

  console.log('Draw commits what is shown');
  await page.fill('[data-dw-cn-rho]', '0.35'); await setSlider(0.65);
  const shown = Number(await rhoBox());
  await page.click('[data-dw-m-draw]'); await page.waitForTimeout(400);
  const c = await last();
  ok(await nF() === n0 + 1 && c.shape === 'polyline' && /^Conic arc/.test(c.name), 'Draw adds one polyline: ' + c.name + ', ' + c.pts.length + ' points');
  const dev = await E(async ([pts, rho, P]) => { const m = await import('/assets/apps/civilcraft/dev/drawing-arcs.js'); const S = []; for (let i = 0; i <= 4000; i++) S.push(m.conicPoint(P[0], P[1], P[2], rho, i / 4000)); return Math.max(...pts.map((q) => Math.min(...S.map((s) => Math.hypot(s.x - q.x, s.y - q.y))))); }, [c.pts, shown, [{ x: 50, y: 100 }, { x: 100, y: 30 }, { x: 150, y: 100 }]]);
  ok(dev < 0.06, 'every vertex lies on the true conic of the rho shown (' + shown + '): farthest ' + dev.toFixed(4) + ' ft (tolerance 1/2000 of the 100 ft chord = 0.05)', dev);
  ok(/hyperbola/.test(await status()), 'the status line names it: ' + (await status()).slice(0, 90));
  ok(await page.locator('[data-dw-m-panel]').count() === 1, 'the panel stays for the next arc');
  await undo(); ok(await nF() === n0, 'one undo removes it');

  console.log('narrow dock and the window');
  await click(50, 100); await click(100, 30); await click(150, 100); await setSlider(0.7);
  let f = await panelFits();
  ok(f.top >= 0 && f.bottom <= f.h + 0.5 && f.svgW > 100 && f.svgW <= 16 * 16.5, 'floating at 1280 x 800: the panel is inside the window (top ' + Math.round(f.top) + ', bottom ' + Math.round(f.bottom) + ' of ' + f.h + '), drawing ' + Math.round(f.svgW) + ' px wide', f);
  await page.click('[data-dw-m-panel] [data-fp-dock="right"]'); await page.waitForTimeout(500);
  f = await panelFits();
  ok(f.state === 'right' && f.bottom <= f.h + 0.5 && f.drawBottom <= f.h && f.drawBottom <= f.bottom && f.svgW > 100 && f.svgW <= f.pw, 'docked right: inside the window, the drawing ' + Math.round(f.svgW) + ' px in a panel ' + Math.round(f.pw) + ' px wide', f);
  await shot('ed-docked-right.png');
  await page.click('[data-dw-m-panel] [data-fp-dock="left"]'); await page.waitForTimeout(500);
  f = await panelFits();
  ok(f.state === 'left' && f.bottom <= f.h + 0.5 && f.drawBottom <= f.bottom && f.svgW > 100, 'docked left: inside the window too', f);
  await shot('ed-docked-left.png');
  await page.click('[data-dw-m-panel] [data-fp-dock="float"]'); await page.waitForTimeout(400);
  await page.setViewportSize({ width: 1280, height: 330 }); await page.waitForTimeout(500);
  f = await panelFits();
  ok(f.bottom - f.top <= f.h + 0.5 && f.bodyScrolls, 'in a very short window (1280 x 330) the panel is not taller than the window and its body scrolls', f);
  await shot('ed-short-window.png');
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(400);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('the choice is remembered');
  await E(() => window.civilcraft.setTool('select')); await page.waitForTimeout(200);
  await pickConic();
  ok(await page.locator('[data-dw-cn-ed-toggle]').getAttribute('aria-pressed') === 'true' && await vis('[data-dw-cn-ed]'), 'reopening the tool restores it ON');
  await page.locator('[data-dw-cn-ed-toggle]').click(); await page.waitForTimeout(150);
  ok(await page.locator('[data-dw-cn-ed-toggle]').getAttribute('aria-pressed') === 'false' && !(await vis('[data-dw-cn-ed]')) && await E(() => localStorage.getItem('civilcraft.conic.editor')) === '0', 'Hide shape editor turns it off and stores 0');
  await E(() => window.civilcraft.setTool('select')); await page.waitForTimeout(200);
  await pickConic();
  ok(await page.locator('[data-dw-cn-ed-toggle]').getAttribute('aria-pressed') === 'false' && !(await vis('[data-dw-cn-ed]')), 'reopening the tool: still OFF');
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project); await page.waitForTimeout(600);
  await page.click('[data-ws-tab="t1"]'); await page.waitForTimeout(400);
  await pickConic();
  ok(await page.locator('[data-dw-cn-ed-toggle]').getAttribute('aria-pressed') === 'false' && !(await vis('[data-dw-cn-ed]')), 'after a page reload: still OFF');
  await page.locator('[data-dw-cn-ed-toggle]').click(); await page.waitForTimeout(150);
  await page.reload({ waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project); await page.waitForTimeout(600);
  await page.click('[data-ws-tab="t1"]'); await page.waitForTimeout(400);
  await pickConic();
  ok(await page.locator('[data-dw-cn-ed-toggle]').getAttribute('aria-pressed') === 'true' && await vis('[data-dw-cn-ed]') && await vis('[data-dw-cn-ed-hint]'), 'turned on again, and after a reload: ON (the hint shows, no places yet)');
  // storage that throws must not break the panel
  await E(() => { Storage.prototype.getItem = () => { throw new Error('blocked'); }; Storage.prototype.setItem = () => { throw new Error('blocked'); }; });
  await E(() => window.civilcraft.setTool('select')); await page.waitForTimeout(150); await pickConic();
  await page.locator('[data-dw-cn-ed-toggle]').click(); await page.waitForTimeout(150);
  ok(await page.locator('[data-dw-m-panel]').count() === 1, 'with blocked storage the panel still opens and the toggle still works');
  await page.keyboard.press('Escape');

  console.log('\nProblems seen by the page: ' + (problems.length ? '\n' + problems.slice(0, 8).join('\n') : 'none'));
  ok(problems.length === 0, 'no console error or page error');
  await ctx.close();
} finally {
  await browser.close();
  try { admin('down'); } catch { /* */ }
  console.log(`\n${pass} passed, ${fail} failed (${Math.round((Date.now() - T0) / 1000)} s)`);
  process.exitCode = fail ? 1 : 0;
}
