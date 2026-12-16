// SPDX-License-Identifier: Apache-2.0
/**
 * browser-mw849.mjs — CadCraft's lab build in a real browser: the centre brought up by the outline under the pointer, and Show plot
 * styles, with real pointer moves and clicks and pixels read from the drawing. Node checks: bin/test-cadcraft.mjs (MW.849).
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw849 --lab -- tools/cadcraft-test/browser-mw849.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m + (extra !== '' ? ' — ' + extra : '')); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw849', { recursive: true });

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (n = 200) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const esc = async () => { await page.click('[data-cmd-input]'); await page.keyboard.press('Escape'); await wait(); };
const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const moveTo = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await wait(250); };
const clickAt = async (x, y) => { await moveTo(x, y); const p = await screen(x, y); await page.mouse.click(p.x, p.y); await wait(300); };
const state = () => cc(() => { const s = window.cadcraft.view.state; return { cue: s.cue && { kind: s.cue.kind, x: s.cue.x, y: s.cue.y }, snap: s.snap && { kind: s.snap.kind, x: s.snap.x, y: s.snap.y } }; });
const lastLine = () => cc(() => { const e = window.cadcraft.doc.all().filter((x) => x.type === 'line').at(-1); return e && { x1: e.x1, y1: e.y1 }; });
const setup = (fn, arg) => cc(([src, arg]) => {
  const d = window.cadcraft.doc;
  if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); });
  d.change('setup', () => (0, eval)(src)(d, arg));
  window.cadcraft.view.invalidate(true);
}, [fn.toString(), arg]);
const zoom = async (a, b) => { await cc(([a, b]) => window.cadcraft.host.zoomWindow(a, b), [a, b]); await wait(500); };
/** The most coloured (or darkest) pixel within 4 px of a world point of the drawing canvas, and the ground 23 to 43 px above it, 5 px aside. */
const pixel = (x, y) => cc(([x, y]) => {
  const v = window.cadcraft.view, c = v.base, k = v.dpr, s = v.toScreen(x, y), g = c.getContext('2d');
  const at = (dy) => [...g.getImageData(Math.round(k * (s.x + v.x0)) + 5, Math.round(k * (s.y + v.y0 - dy)), 1, 1).data].slice(0, 3);   // 5 px aside: a point on a whole number of units sits on a grid line
  const ground = [23, 27, 31, 37, 43].map(at).sort((a, b) => (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2]))[0];   // the lightest of five: a grid line is darker than the ground
  const d = g.getImageData(Math.round(k * (s.x + v.x0)) - 4, Math.round(k * (s.y + v.y0)) - 4, 9, 9).data;
  let best = ground, far = 0, wide = 0;
  for (let i = 0; i < d.length; i += 4) { const p = [d[i], d[i + 1], d[i + 2]], f = p.reduce((n, q, j) => n + Math.abs(q - ground[j]), 0); if (f > far) { far = f; best = p; } }
  for (let row = 0; row < 9; row++) { const i = (row * 9 + 4) * 4; if (Math.abs(d[i] - ground[0]) + Math.abs(d[i + 1] - ground[1]) + Math.abs(d[i + 2] - ground[2]) > 120) wide++; }
  return { line: best, ground, wide };
}, [x, y]);
const redish = (p) => p[0] > 150 && p[0] - p[1] > 80 && p[0] - p[2] > 80;
const blackish = (p) => Math.max(...p) < 130 && Math.max(...p) - Math.min(...p) < 20;   // a 1 px line on a half pixel is two rows of about half black
const white = (p) => p.every((v) => v > 250);
const button = () => page.locator('[data-plotshow]');

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view?.plotShow, null, { timeout: 90000 });
  await wait(800);

  console.log('== 1 a circle of radius 50');
  await setup((d) => d.add({ type: 'circle', cx: 10, cy: 20, r: 50, layer: '0' }));
  await zoom({ x: -130, y: -80 }, { x: 150, y: 120 });
  await typeCmd('LINE');
  await moveTo(10, 100);
  ok(!(await state()).cue, 'away from the circle: no centre shown');
  await moveTo(10 + 50 * Math.cos(2.3), 20 + 50 * Math.sin(2.3));
  let s = await state();
  ok(s.cue?.kind === 'cen' && s.cue.x === 10 && s.cue.y === 20, 'resting on the outline brings up the centre', JSON.stringify(s));
  await page.screenshot({ path: 'tmp/mw849/1-circle-cue.png' });
  await moveTo(-5, 33);
  ok((await state()).cue?.x === 10, 'the marker stays while the pointer goes to it');
  await moveTo(10.8, 20.6);
  s = await state();
  ok(s.snap?.kind === 'cen' && s.snap.x === 10 && s.snap.y === 20, 'near it: the Center snap', JSON.stringify(s));
  await page.screenshot({ path: 'tmp/mw849/1-circle-snap.png' });
  await clickAt(10.8, 20.6);
  await clickAt(110, 90);
  let l = await lastLine();
  ok(l && l.x1 === 10 && l.y1 === 20, 'the line starts exactly at the centre', JSON.stringify(l));
  await esc();
  ok(!(await state()).cue, 'the command over: no marker left');

  console.log('== 1b an arc whose centre is far outside it, an ellipse');
  await setup((d) => { d.add({ type: 'arc', cx: 0, cy: 0, r: 80, a0: 1.3, a1: 1.8, layer: '0' }); d.add({ type: 'ellipse', cx: 80, cy: -10, mx: 40, my: 0, ratio: 0.5, t0: 0, t1: 2 * Math.PI, layer: '0' }); });
  await typeCmd('LINE');
  await moveTo(80 * Math.cos(1.55), 80 * Math.sin(1.55));
  await moveTo(0.5, 0.5);
  s = await state();
  ok(s.snap?.kind === 'cen' && s.snap.x === 0 && s.snap.y === 0, 'arc: outline, then its centre snaps', JSON.stringify(s));
  await moveTo(80, 10);
  s = await state();
  ok(s.cue?.kind === 'cen' && s.cue.x === 80 && s.cue.y === -10, 'ellipse: outline brings up its centre', JSON.stringify(s));
  await esc();

  console.log('== 2 a closed L-shaped polyline');
  await setup(() => {});
  await zoom({ x: -60, y: -40 }, { x: 180, y: 140 });
  await typeCmd('PLINE');
  for (const p of ['0,0', '#100,0', '#100,60', '#60,60', '#60,100', '#0,100']) await typeCmd(p);
  await typeCmd('C');
  const cx = (6000 * 50 + 2400 * 30) / 8400, cy = (6000 * 30 + 2400 * 80) / 8400;   // the L's centroid (44.29, 44.29), well away from every corner: an endpoint snap in reach would win over it
  await typeCmd('LINE');
  await moveTo(70, 0);
  s = await state();
  ok(s.cue?.kind === 'gcen' && Math.abs(s.cue.x - cx) < 1e-9 && Math.abs(s.cue.y - cy) < 1e-9, 'resting on an edge: a marker at the centroid', JSON.stringify(s) + ' expect ' + cx + ',' + cy);
  await moveTo(cx + 0.6, cy - 0.5);
  s = await state();
  ok(s.snap?.kind === 'gcen', 'the snap picks it', JSON.stringify(s));
  await page.screenshot({ path: 'tmp/mw849/2-centroid.png' });
  await clickAt(cx + 0.6, cy - 0.5);
  await clickAt(150, 100);
  l = await lastLine();
  ok(Math.abs(l.x1 - cx) < 1e-9 && Math.abs(l.y1 - cy) < 1e-9, 'the line starts at the centroid', JSON.stringify(l));
  await esc();
  await typeCmd('U'); await wait(300);   // the line just drawn ends AT the centroid: its endpoint would win over the centre cue
  await typeCmd('LINE'); await typeCmd('150,0');
  await moveTo(100, 20); await moveTo(cx + 0.6, cy - 0.5);
  s = await state();
  ok(s.snap?.kind === 'gcen', 'and as a second point', JSON.stringify(s));
  await esc();
  await typeCmd('LINE'); await typeCmd('150,0'); await typeCmd('GCEN');
  await moveTo(70, 0.4); await moveTo(cx + 0.6, cy - 0.5);
  s = await state();
  await clickAt(cx + 0.6, cy - 0.5);
  const to = await cc(() => { const e = window.cadcraft.doc.all().filter((x) => x.type === 'line').at(-1); return { x1: e.x1, x2: e.x2, y2: e.y2 }; });
  ok(s.snap?.kind === 'gcen' && to.x1 === 150 && Math.abs(to.x2 - cx) < 1e-9 && Math.abs(to.y2 - cy) < 1e-9, 'typed GCEN for one pick: the line ends at the centroid', JSON.stringify(to));
  await esc();

  console.log('== 2b open polyline, snap off');
  await setup((d) => d.add({ type: 'poly', closed: false, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 60, y: 60 }, { x: 60, y: 100 }], layer: '0' }));
  await typeCmd('LINE');
  await moveTo(70, 0);
  ok(!(await state()).cue, 'open polyline: none');
  await esc();
  await setup((d) => d.add({ type: 'poly', closed: true, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 60, y: 60 }, { x: 60, y: 100 }, { x: 0, y: 100 }], layer: '0' }));
  await page.keyboard.press('F3'); await wait();
  await typeCmd('LINE');
  await moveTo(70, 0); await moveTo(cx, cy);
  s = await state();
  ok(!s.cue && !s.snap, 'Snap off: nothing shows', JSON.stringify(s));
  await esc();
  await page.keyboard.press('F3'); await wait();
  ok(await cc(() => [...document.querySelectorAll('[data-snap-kinds] label')].some((x) => x.textContent === 'Geometric center' && x.querySelector('input').checked)), 'the snap list has Geometric center, ticked');

  console.log('== 3 plot styles on screen');
  await setup((d) => {
    d.add({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, color: 1, layer: '0' });
    d.add({ type: 'line', x1: 0, y1: 50, x2: 100, y2: 50, color: 5, layer: '0' });
  });
  await zoom({ x: -20, y: -30 }, { x: 120, y: 90 });
  await page.mouse.move(5, 5); await wait();
  const before = await pixel(50, 0);
  ok(redish(before.line) && !white(before.ground), 'off to begin with: red on the model ground', JSON.stringify(before));
  ok(await button().getAttribute('aria-pressed') === 'false', 'the Plot styles button is up');
  await typeCmd('PLOT'); await wait(600);
  await cc(() => { const sel = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'monochrome')); sel.value = 'monochrome'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(600);
  await page.keyboard.press('Escape'); await wait(400);
  if (await cc(() => !!document.querySelector('dialog[open]'))) await cc(() => document.querySelector('dialog[open]').close());
  const saved = () => cc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/dxf\.js(\?|$)/.test(n));
    const { writeDxf } = await import(url);
    const d = window.cadcraft.doc;
    return JSON.stringify({ e: d.all().map((e) => [e.type, e.color ?? null, e.lw ?? null]), l: [...d.layers.values()].map((x) => [x.name, x.color]), dxf: String(writeDxf(d)).replace(/\$TD\w+[\s\S]{0,60}/g, '') });
  });
  const fileBefore = await saved();
  await button().click(); await wait(500); await page.mouse.move(5, 5); await wait();
  let on = await pixel(50, 0);
  ok(blackish(on.line) && white(on.ground), 'on, monochrome: the red line is black on white', JSON.stringify(on));
  ok(blackish((await pixel(50, 50)).line), 'and the blue one');
  ok(await button().getAttribute('aria-pressed') === 'true', 'the button is down');
  await page.screenshot({ path: 'tmp/mw849/3-on.png' });
  ok(await saved() === fileBefore, 'the saved drawing is the same with it on (colours, layers, DXF text)');
  await button().click(); await wait(500);
  ok(redish((await pixel(50, 0)).line), 'off: red again');
  await typeCmd('SHOWPLOTSTYLES'); await typeCmd('ON'); await wait(300);
  ok(blackish((await pixel(50, 0)).line), 'SHOWPLOTSTYLES ON does the same');

  console.log('== 3b screening and lineweight, canvas and graphics card');
  await cc(() => { const d = window.cadcraft.doc; d.change('t', () => d.setMeta({ plotStyles: { model: 'mine', tables: [{ name: 'mine', description: '', pens: { 1: { color: '#000000', gray: false, screen: 50, lw: 2, lt: null, cap: null, join: null, fill: null } } }] } })); window.cadcraft.view.invalidate(true); });
  await wait(600);
  for (const gl of [true, false]) {
    await cc((gl) => { const v = window.cadcraft.view; v.gl = gl ? undefined : false; v.caches = new WeakMap(); v.invalidate(true); }, gl);
    await wait(700);
    const card = await cc(() => window.cadcraft.view.glOn());
    const p = await pixel(50, 0);
    ok(Math.abs(p.line[0] - 128) < 14 && Math.abs(p.line[1] - 128) < 14 && p.wide >= 5, (card ? 'graphics card' : 'canvas') + ': red prints as 50 % black, 2 mm wide', JSON.stringify(p));
  }
  await cc(() => { const v = window.cadcraft.view; v.gl = undefined; v.caches = new WeakMap(); v.invalidate(true); });

  console.log('== 3c a named table (STB)');
  await cc(async () => {
    const any = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/dxf\.js(\?|$)/.test(n));   // stb.js loads only on demand: take its address from a neighbour
    const S = await import(any.replace(/dxf\.js/, 'stb.js')), d = window.cadcraft.doc;
    const tb = S.cleanNamedStyles({ named: true, description: '', styles: [{ name: 'Normal' }, { name: 'Faint', color: '#0000ff' }] }, 'named').table;
    d.change('t', () => { d.addLayer({ name: 'S' }); d.setLayer('S', { pstyle: 'Faint', color: 3 }); d.add({ type: 'line', x1: 0, y1: 25, x2: 100, y2: 25, layer: 'S' }); d.setMeta({ plotStyles: { model: 'named', tables: [tb] } }); });
    window.cadcraft.view.invalidate(true);
  });
  await wait(700);
  let p = await pixel(50, 25);
  ok(p.line[2] > 200 && p.line[2] - p.line[0] > 100 && p.line[2] - p.line[1] > 100, 'the layer named Faint draws blue', JSON.stringify(p));
  ok(redish((await pixel(50, 0)).line), 'and an object with no style stays its own red');
  await button().click(); await wait(600);
  p = await pixel(50, 25);
  ok(p.line[1] > 150 && p.line[2] < 90, 'off: the layer is green again', JSON.stringify(p));

  console.log('== 3d a sheet, remembered per tab');
  await setup((d) => { d.add({ type: 'line', x1: 0, y1: 0, x2: 100, y2: 0, color: 1, layer: '0' }); d.setMeta({ plotStyles: { model: 'monochrome', tables: [] } }); });
  await button().click(); await wait(300);
  await typeCmd('LAYOUT');
  for (let i = 0; i < 6 && await cc(() => window.cadcraft.engine.busy); i++) await typeCmd('');
  const name = await cc(() => window.cadcraft.doc.layouts.at(-1)?.name);
  ok(!!name, 'a sheet made', String(name));
  const tabs = page.locator('[data-tabs] [role="tab"]');
  await tabs.nth(0).click(); await wait(500);
  if (await button().getAttribute('aria-pressed') !== 'true') { await button().click(); await wait(300); }
  await page.locator('[data-tabs] [role="tab"]', { hasText: name }).click(); await wait(900);
  ok(await button().getAttribute('aria-pressed') === 'false', 'the sheet has its own setting, off');
  const at = await cc(() => {
    const d = window.cadcraft.doc, lay = d.layout;
    d.change('sheet line', () => d.add({ type: 'line', x1: lay.paper.x0 + 20, y1: lay.paper.y0 + 15, x2: lay.paper.x0 + 120, y2: lay.paper.y0 + 15, color: 1, layer: '0' }));
    window.cadcraft.view.fit(); window.cadcraft.view.invalidate(true);
    return { x: lay.paper.x0 + 70, y: lay.paper.y0 + 15 };
  });
  await wait(700); await page.mouse.move(5, 5); await wait();
  ok(redish((await pixel(at.x, at.y)).line), 'sheet, off: red');
  await button().click(); await wait(600);
  ok(blackish((await pixel(at.x, at.y)).line), 'sheet, on: black');
  await page.screenshot({ path: 'tmp/mw849/3-sheet.png' });
  await tabs.nth(0).click(); await wait(700);
  ok(await button().getAttribute('aria-pressed') === 'true', 'back on Model: still on, as it was left');
  await button().click(); await wait(300);

  console.log('== 4 20,000 objects');
  await setup((d) => {
    for (let i = 0; i < 20000; i++) {
      const x = (i % 200) * 10, y = Math.floor(i / 200) * 10, color = 1 + (i % 7);
      if (i % 4 === 0) d.add({ type: 'circle', cx: x + 4, cy: y + 4, r: 3, color, layer: '0' });
      else if (i % 4 === 1) d.add({ type: 'poly', closed: true, pts: [{ x, y }, { x: x + 8, y }, { x: x + 8, y: y + 4 }, { x: x + 4, y: y + 8 }], color, layer: '0' });
      else d.add({ type: 'line', x1: x, y1: y, x2: x + 8, y2: y + 7, color, layer: '0' });
    }
  });
  await zoom({ x: 0, y: 0 }, { x: 2000, y: 1000 });
  await wait(2500);
  const redraw = () => cc(() => {
    const v = window.cadcraft.view, times = [];
    for (let i = 0; i < 7; i++) { v.moveShot = null; v._movePending = false; v.dirtyBase = true; v._otherBase = true; const t0 = performance.now(); v.renderBase(); v.base.getContext('2d').getImageData(0, 0, 1, 1); times.push(performance.now() - t0); }
    times.sort((a, b) => a - b); return Math.round(times[3] * 10) / 10;
  });
  const off = await redraw();
  await button().click(); await wait(800);
  const onMs = await redraw();
  console.log('  redraw of 20,000 objects (median of 7): off ' + off + ' ms, on ' + onMs + ' ms');
  ok(onMs < 250 && onMs < Math.max(4 * off, off + 100), 'usable with plot styles on', 'off ' + off + ' ms, on ' + onMs + ' ms');
  await zoom({ x: 0, y: 0 }, { x: 200, y: 100 });
  await typeCmd('LINE');
  const moves = [];
  for (let i = 0; i < 40; i++) {
    const q = await screen(4 + (i % 10) * 10 + 3, 4 + Math.floor(i / 10) * 10);
    await page.mouse.move(q.x, q.y);
    moves.push(await cc(() => { const v = window.cadcraft.view, k = new Set(['cen', 'gcen', 'end']), p = v.state.cursor; if (!p) return 0; const t0 = performance.now(); for (let j = 0; j < 10; j++) v.hoverCue(p, { kinds: k }); return (performance.now() - t0) / 10; }));
  }
  moves.sort((a, b) => a - b);
  console.log('  hover cue per pointer move: median ' + moves[20].toFixed(3) + ' ms, worst ' + moves.at(-1).toFixed(3) + ' ms');
  ok(moves.at(-1) < 8, 'the hover stays cheap on 20,000 objects');
  await esc();
  await button().click(); await wait(300);
  console.log('machine: ' + await machine(page));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await page.screenshot({ path: 'tmp/mw849/error.png' }).catch(() => {});
} finally {
  const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(!real.length, 'no page errors', real.slice(0, 5).join(' || '));
  await browser.close();
}
console.log(`\nmw849 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
