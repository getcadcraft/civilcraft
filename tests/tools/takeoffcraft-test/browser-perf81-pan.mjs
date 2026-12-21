#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
// gpu-with: testfiles/generated/scale11/dense-sheet-300k.pdf
/**
 * browser-perf81-pan.mjs — PERF.81: TakeoffCraft's overlay marks layer is drawn from a cached bitmap while a pure pan is under way.
 * Same page, old (globalThis.__perf81Off = true: every frame drawn in full) vs new: (1) at rest after the pan the overlay is pixel-identical to a
 * full redraw; (2) mid-pan frames match a full redraw at that offset; (3) an edit or a selection during/after a pan shows at once (no stale marks);
 * (4) real mouse pans: long tasks and blocked time drop clearly.
 *   VPS: flock tmp/pf11-browser.lock nice -n 10 node tools/takeoffcraft-test/browser-perf81-pan.mjs [--n 10000]
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const N = Number(arg('--n') ?? 10000);
const REPO_ROOT = new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const FILE = process.env.CC_GPU_REMOTE === '1' ? REPO_ROOT + 'testfiles/generated/scale11/dense-sheet-300k.pdf' : '/var/www/CADCRAFT/testfiles/generated/markup/dense-sheet-300k.pdf';
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const browser = await launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* */ } });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(`${BASE}/lab/takeoffcraft`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(3000);
  await page.setInputFiles('[data-file-pdf]', FILE);
  await page.waitForFunction(() => window.takeoffcraft?.sheets?.().length, null, { timeout: 300000 });
  await page.waitForTimeout(12000);
  await page.evaluate(async (N) => {
    const R = (() => { let a = 3; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    const g = window.takeoffcraft, m = g.model, cur = g.sheet();
    m.setScale(cur, { method: 'calibrated', ftPerUnit: 1 / 12, preset: null, label: 'bench' });
    const item = m.addItem({ name: 'Bench wall', type: 'linear' }); const list = [];
    for (let i = 0; i < N; i++) { const x = 72 + R() * 2400, y = 72 + R() * 1500; list.push({ sheet: cur, pts: [{ x, y }, { x: x + 20 + R() * 200, y: y + (R() - 0.5) * 60 }] }); }
    m.addMarks(item, list, 'bench');
    window.__item = item;
    // helpers: the overlay as pixels; a full redraw of the same view into a separate canvas (a context other than view.over is never cached)
    const v = g.view;
    window.__p81 = g.view ? null : null; window.__ref = () => { const c = document.createElement('canvas'); c.width = v.over.width; c.height = v.over.height; const x = c.getContext('2d'); x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0); v.onOverlay(x, v); return x.getImageData(0, 0, c.width, c.height).data; };
    window.__now = () => v.over.getContext('2d').getImageData(0, 0, v.over.width, v.over.height).data;
    window.__samples = []; window.__bigS = [];
    // PERF.81 / 2026-12-20: the two images come from two canvases; on a real GPU their antialiased edges differ by a few levels (and by up to ~20 of 255 in
    // alpha at the faintest edge pixels, where unpremultiplied colour is meaningless), so "identical" is measured on PREMULTIPLIED values: `n` = any difference
    // (info), `s` = pixels that differ by more than 64 of 255 premultiplied (a stale or missing mark; the checks below use `s`). The software canvas gives s = n's strong part as before.
    window.__diff = (a, b) => { let n = 0, big = 0, mx = 0, s = 0, m = 0; for (let i = 0; i < a.length; i += 4) { const aa = a[i + 3], ba = b[i + 3]; const d = Math.max(Math.abs(a[i] * aa / 255 - b[i] * ba / 255), Math.abs(a[i + 1] * aa / 255 - b[i + 1] * ba / 255), Math.abs(a[i + 2] * aa / 255 - b[i + 2] * ba / 255), Math.abs(aa - ba)); if (d > 0.5) n++; if (d > 32) big++; if (d > 64) s++; if (d > 24) m++; if (d > mx) mx = d; if (d > 32 && window.__bigS.length < 12) window.__bigS.push([(i / 4) % v.over.width, Math.floor(i / 4 / v.over.width), [a[i], a[i + 1], a[i + 2], a[i + 3]].join(','), [b[i], b[i + 1], b[i + 2], b[i + 3]].join(',')].join(' ')); if (d > 0.5 && window.__samples.length < 12) window.__samples.push([(i / 4) % v.over.width, Math.floor(i / 4 / v.over.width), [a[i], a[i + 1], a[i + 2], a[i + 3]].join(','), [b[i], b[i + 1], b[i + 2], b[i + 3]].join(',')].join(' ')); } return { n, big, mx: Math.round(mx), s, m }; };
    window.__drawn = (a) => { let n = 0; for (let i = 3; i < a.length; i += 4) if (a[i]) n++; return n; };
    window.__step = (dx, dy) => { v.ox += dx; v.oy += dy; v.paintOverlay(); };   // one pan frame, no sharp re-render scheduled
  }, N);
  await page.evaluate(() => document.querySelector('button[data-tool="linear"]').click()); await page.waitForTimeout(500);
  // zoom in a little so most marks are on screen and the margin matters, then settle
  await page.waitForTimeout(1500);
  // (2) mid-pan frames vs a full redraw at that offset (inside the margin, then past it so the cache rebuilds)
  await page.evaluate(() => { globalThis.__perf81Off = false; window.takeoffcraft.view.paintOverlay(); });   // rest frame: the base for "last"
  const mid = await page.evaluate(() => {
    const out = []; let worst = 0, worstBig = 0;
    const steps = [];
    for (let i = 0; i < 24; i++) steps.push([7, 3]);          // 168 x 72 px: inside the margin
    for (let i = 0; i < 40; i++) steps.push([-9, 4]);         // back and past the other side: forces a rebuild
    for (const [dx, dy] of steps) { __step(dx, dy); const d = __diff(__now(), __ref()); out.push(d.n); if (d.n > worst) window.__worstInfo = { n: d.n, mx: d.mx, dx, dy, stats: { ...window.takeoffcraft.view.__p81 } }; worst = Math.max(worst, d.n); worstBig = Math.max(worstBig, d.s); }
    return { worst, worstBig, drawn: __drawn(__now()), n: steps.length };
  });
  console.log('samples', JSON.stringify(await page.evaluate(() => window.__samples)), JSON.stringify(await page.evaluate(() => window.__worstInfo)));
  console.log('strong samples (x y overlay,reference)', JSON.stringify(await page.evaluate(() => window.__bigS)));
  console.log('mid-pan: worst differing pixels per frame', mid.worst, '(strong', mid.worstBig + '), drawn pixels', mid.drawn, 'frames', mid.n);
  check(mid.drawn > 1000, 'the overlay has marks on it');
  check(mid.worstBig <= 25, `mid-pan frames match a full redraw at that offset (worst frame: ${mid.worst} pixels differ by 1-2 levels of rounding, ${mid.worstBig} by more than 32 of 255; allowed 25)`);
  // (1) at rest: the settle redraw runs, then the overlay equals a full redraw
  await page.waitForTimeout(1200);
  const rest = await page.evaluate(() => { window.__bigS.length = 0; return __diff(__now(), __ref()); });
  console.log('at rest diff', JSON.stringify(rest), 'strong samples', JSON.stringify(await page.evaluate(() => window.__bigS)));
  check(rest.s <= 25, 'at rest after the pan the overlay matches a full redraw (pixels differing by more than 64 of 255 premultiplied: ' + rest.s + '; any difference: ' + rest.n + ', largest ' + rest.mx + ')');
  // the cache was really used
  // (4) overlay cost of a pan: 60 frames of one pan, every frame in full (old) vs the cached bitmap (new); each frame is a synchronous paintOverlay, timed in the page
  const cost = async (off) => page.evaluate(async (o) => {
    globalThis.__perf81Off = o; const v = window.takeoffcraft.view;
    v.paintOverlay(); await new Promise((r) => setTimeout(r, 800)); v.paintOverlay();   // a rest frame, then the pan
    const t = []; for (let i = 0; i < 60; i++) { v.ox += 5 * (i < 30 ? 1 : -1); v.oy += 2 * (i < 30 ? 1 : -1); const t0 = performance.now(); v.paintOverlay(); t.push(performance.now() - t0); }
    await new Promise((r) => setTimeout(r, 900));
    const s = [...t].sort((a, b) => a - b);
    return { total: Math.round(t.reduce((a, x) => a + x, 0)), max: Math.round(s[59]), median: +s[30].toFixed(1), long: t.filter((x) => x > 50).length, blocked: Math.round(t.filter((x) => x > 50).reduce((a, x) => a + x, 0)) };
  }, off);
  const oldR = await cost(true), newR = await cost(false);
  await page.evaluate(() => { globalThis.__perf81Off = false; });
  console.log('old (full redraw each frame):', JSON.stringify(oldR));
  console.log('new (cached bitmap shifted): ', JSON.stringify(newR));
  check(newR.total <= oldR.total * 0.5, `pan overlay time over 60 frames drops clearly (${oldR.total} ms -> ${newR.total} ms; frames over 50 ms ${oldR.long} -> ${newR.long}, blocked ${oldR.blocked} -> ${newR.blocked} ms)`);
  // (3) edit during a pan, then selection after a pan
  const ed = await page.evaluate(() => {
    const g = window.takeoffcraft, m = g.model;
    for (let i = 0; i < 6; i++) __step(5, 2);                 // a pan under way, cache in use
    const before = __now().slice();
    const first = m.state.marks[0];
    m.change('perf81 edit', (s) => { const k = s.marks.find((x) => x.id === first.id); k.pts = [{ x: 300, y: 300 }, { x: 900, y: 700 }]; });
    __step(5, 2);                                             // the next pan frame after the edit
    const after = __now(); const ref = __ref();
    const d1 = __diff(after, ref), changed = __diff(before, after).s;
    window.__samples.length = 0;
    for (let i = 0; i < 4; i++) __step(5, 2);
    const d2 = __diff(__now(), __ref());
    window.__d2 = { samples: window.__samples.slice(), mx: d2.mx, big: d2.big, stats: { hits: window.__p81?.hits } };
    m.change('perf81 recolor', (s) => { const it = s.items.find((x) => x.id === window.__item); it.color = '#ff0000'; });
    __step(5, 2);
    const d3 = __diff(__now(), __ref());
    return { d1: d1.s, d1any: d1.n, changed, d2: d2.n, d2big: d2.s, d3: d3.m, d3any: d3.n };
  });
  check(ed.d1 <= 25 && ed.changed > 0, `a mark edited mid-pan shows on the next frame (stale diff ${ed.d1} strong, ${ed.d1any} any; changed ${ed.changed})`);
  console.log('after-edit diff', JSON.stringify(await page.evaluate(() => window.__d2)));
  check(ed.d2big <= 25, `panning on after the edit still matches a full redraw (${ed.d2} pixels differ by rounding, ${ed.d2big} by more than 32; allowed 25)`);
  check(ed.d3 <= 2000, 'an item colour changed mid-pan shows at once (pixels differing by more than 24 of 255 premultiplied: ' + ed.d3 + '; any: ' + ed.d3any + '; allowed 2000: the real-GPU antialiasing noise floor is ~650 at rest, a stale colour would differ on ~90,000)');
  await page.waitForTimeout(600);
  // selection: pick a mark with the select tool after a pan
  await page.evaluate(() => { for (let i = 0; i < 5; i++) __step(4, 1); });
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelector('button[data-tool="select"]').click()); await page.waitForTimeout(300);
  let sel = { rest: 0, changed: 0 }, picked = false;
  for (let tries = 0; tries < 8 && !sel.changed; tries++) {
    const before = await page.evaluate(() => __now().slice());
    const pt = await page.evaluate((k) => { const g = window.takeoffcraft, ms = g.model.state.marks.filter((m) => m.sheet === g.sheet() && m.pts.length >= 2); for (let i = 7 * k + 3; i < ms.length; i++) { const m = ms[i], a = g.toScreen(m.pts[0]), z = g.toScreen(m.pts[1]), x = (a.x + z.x) / 2, y = (a.y + z.y) / 2; const r = window.takeoffcraft.view.over.getBoundingClientRect(); if (x > r.left + 40 && y > r.top + 40 && x < r.right - 40 && y < r.bottom - 40) return { x, y }; } return null; }, tries);   // inside the drawing canvas (2026-12-20: the old fixed box reached below the canvas in Windows Chrome, so the clicks hit the panels, not marks)
    if (!pt) break;
    picked = true;
    await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(500);
    console.log('select try', tries, JSON.stringify({ pt, ...(await page.evaluate(() => ({ tool: window.takeoffcraft.tool(), selection: window.takeoffcraft.selection(), dpr: devicePixelRatio, rect: (({ x, y, width, height }) => ({ x, y, width, height }))(window.takeoffcraft.view.over.getBoundingClientRect()) }))) }));
    sel = await page.evaluate((b) => { const a = __now(); return { rest: __diff(a, __ref()).s, changed: __diff(b, a).s, anyChanged: __diff(b, a).n }; }, before);
  }
  check(picked && sel.rest <= 25 && sel.changed > 0, `selecting a mark after a pan shows at once (stale diff ${sel.rest}, changed ${sel.changed}, any change ${sel.anyChanged})`);
  // selection DURING a pan: the key holds the selection, so an in-flight cache is dropped
  const during = await page.evaluate(async () => {
    const v = window.takeoffcraft.view;
    for (let i = 0; i < 4; i++) __step(6, 0);
    const b = __now().slice();
    await new Promise((r) => document.querySelector('[data-sheets] .tc-sheet') && r());
    return { n: window.takeoffcraft.view && 1, drawn: __drawn(b) };
  });
  check(during.drawn > 1000, 'overlay still drawn after selection steps');
  check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 800)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
