#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * input-latency.mjs — FX.42 (0.9): how late does an app answer the pointer? "Input lag since 0.8.1, no CPU or GPU load" (Discord 2026-11-04).
 * A probe, not a verdict: it measures the same thing in the 0.8, the 0.8.1 and the dev (lab) build of an app, so a difference between builds
 * shows up as a number and no difference says so.
 *
 *   tools/gpu-remote/run.sh --session studio-fix-09 --lab -- tools/shell-test/input-latency.mjs [--apps cadcraft,bimcraft,modelcraft,partcraft] [--builds 0.8,0.8.1,dev] [--moves 200]
 *   node tools/shell-test/input-latency.mjs …        (here, on the VPS: SwiftShader, only to check the probe runs; the numbers that count are the workstation's)
 *
 * Per app and build, in a fresh page with the app empty (no file): 
 *   idle     3 s of nothing: rAF frame interval (p50 / p95 / max) and long tasks (> 50 ms) the page itself ran (timers, probes, presence)
 *   move     N real mouse moves over the app's main canvas (CDP input events, 8 ms apart): pointermove -> the next animation frame
 *   wheel    40 real wheel steps: wheel -> next frame
 *   click    20 real clicks on empty canvas: pointerdown -> next frame
 *   event    the browser's Event Timing entries (>= 16 ms): the longest input delay and processing time seen
 * "pointer -> next frame" = (the first requestAnimationFrame callback after the event, its timestamp) - event.timeStamp. At 60 Hz the floor is
 * about 8 ms on average, up to 16.7; a number far above that, or a p95 that is many frames, is lag. Results go to tmp/input-latency.json and a table.
 * FX.42 (0.12, fx42-12) options, all off by default (the 0.9 run is reproduced with no option):
 *   --file <path>        open this file in the app first (cadcraft: [data-file], waits for window.cadcraft.doc.count() > 0), so the moves, wheel and clicks run on a big drawing
 *   --settle <s>         seconds to wait after load before the idle window (default 2.5; 25 lets app-hardware.js's 20 s probe and other late timers run first)
 *   --gamepad idle|stick a stub navigator.getGamepads + a gamepadconnected event (app-devices-ui.js starts its per-frame loop); stick = axes held past the dead zone
 *   --dsf <n> --size WxH device scale factor and viewport (default 1, 1440x900), e.g. --dsf 2 --size 3840x2160
 *   --uncapped           Chrome flags --disable-frame-rate-limit --disable-gpu-vsync (the frame clock is then no longer the display's)
 *   --swap <js-name>=<path> serve this local file in place of /assets/js/<js-name> (before/after of a shell fix without editing the live file; the file must be in the run's folder: run.sh --with <path>)
 *   --tag <name>         result file tmp/input-latency-<name>.json (default input-latency.json)
 * Extra columns: handler = window capture -> window bubble time of the same event (all page handlers in between; an app that stops propagation shows less),
 *   open s / objects when --file is used, hardware POSTs aborted (the probe's POST to /api/v1/hardware is blocked so a test never files a report).
 * Not measured here: Studio's own shell (WebView2 + the Rust side), the owner's machine, a real tablet or pen. Say so in the log.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'cadcraft,bimcraft,modelcraft,partcraft').split(',').filter(Boolean);
const BUILDS = arg('--builds', '0.8,0.8.1,dev').split(',').filter(Boolean);
const MOVES = parseInt(arg('--moves', '200'), 10);
const FILE = arg('--file', null);
const SETTLE = parseFloat(arg('--settle', '2.5'));
const PAD = arg('--gamepad', null);
const DSF = parseFloat(arg('--dsf', '1'));
const [VW, VH] = arg('--size', '1440x900').split('x').map(Number);
const UNCAPPED = process.argv.includes('--uncapped');
const TAG = arg('--tag', '');
const SWAP = arg('--swap', null);
const OUT = path.join(REPO, 'tmp');
fs.mkdirSync(OUT, { recursive: true });

const INIT = () => {
  const L = (window.__lat = { move: [], wheel: [], click: [], frames: [], long: [], ev: [], hmove: [], hwheel: [], hclick: [] });
  // handler time: first capture listener on window -> last bubble listener on window, same event (what every page handler in between cost)
  const t0 = new WeakMap();
  const H = { pointermove: 'hmove', wheel: 'hwheel', pointerdown: 'hclick' };
  for (const [type, bucket] of Object.entries(H)) {
    window.addEventListener(type, (e) => { t0.set(e, performance.now()); }, { capture: true, passive: true });
    window.addEventListener(type, (e) => { const a = t0.get(e); if (a != null) L[bucket].push(performance.now() - a); }, { passive: true });
  }
  const after = (bucket) => (e) => { const t = e.timeStamp; requestAnimationFrame((ts) => L[bucket].push(ts - t)); };
  document.addEventListener('pointermove', after('move'), { capture: true, passive: true });
  document.addEventListener('wheel', after('wheel'), { capture: true, passive: true });
  document.addEventListener('pointerdown', after('click'), { capture: true, passive: true });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) L.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch { /* no long task API */ }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) L.ev.push({ n: e.name, delay: Math.round(e.processingStart - e.startTime), proc: Math.round(e.processingEnd - e.processingStart), dur: e.duration }); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch { /* no event timing */ }
  let last = 0; const tick = (ts) => { if (last) L.frames.push(ts - last); last = ts; requestAnimationFrame(tick); };
  window.__latStart = () => { L.frames.length = 0; last = 0; requestAnimationFrame(tick); };
  window.__latReset = () => { for (const k of ['move', 'wheel', 'click', 'long', 'ev', 'hmove', 'hwheel', 'hclick']) L[k].length = 0; };
};
const PAD_INIT = (mode) => {
  const pad = { index: 0, id: 'FX.42 stub pad (Xbox 360 style)', connected: true, mapping: 'standard', timestamp: 0, axes: mode === 'stick' ? [0.6, 0.4, 0.5, 0.3] : [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  navigator.getGamepads = () => { pad.timestamp = performance.now(); window.__padPolls = (window.__padPolls || 0) + 1; return [pad, null, null, null]; };
  window.__padConnect = () => { const ev = new Event('gamepadconnected'); Object.defineProperty(ev, 'gamepad', { value: pad }); window.dispatchEvent(ev); };
};
const q = (a, p, d = 10) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * d) / d; };
const stat = (a, d = 10) => ({ n: a.length, p50: q(a, 0.5, d), p95: q(a, 0.95, d), max: q(a, 1, d) });

const browser = await launch({ webgl: true, args: UNCAPPED ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] });
const results = [];
let machineLine = '';
for (const app of APPS) for (const build of BUILDS) {
  const url = build === 'dev' ? `${BASE}/lab/${app}` : `${BASE}/use/${app}/${build}`;
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF });
  let hwBlocked = 0; await ctx.route('**/api/v1/hardware', (r) => { hwBlocked++; r.abort(); });
  try { await ctx.addCookies(labCookie()); } catch { /* /use pages need no sign-in */ }
  if (SWAP) {
    const [name, file] = SWAP.split('=');
    const body = fs.readFileSync(path.resolve(file));
    await ctx.route(new RegExp(`/assets/js/${name.replace(/[.]/g, '\\.')}(\\?|$)`), (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  await ctx.addInitScript(INIT);
  if (PAD) await ctx.addInitScript(PAD_INIT, PAD);
  const page = await ctx.newPage();
  const row = { app, build, url };
  try {
    const r = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    if (!r || r.status() >= 400) throw new Error('HTTP ' + (r && r.status()));
    await page.waitForTimeout(SETTLE * 1000);
    if (PAD) { await page.evaluate(() => window.__padConnect()); await page.waitForTimeout(500); }
    if (FILE) {
      const t = Date.now();
      await page.setInputFiles('[data-file]', FILE);
      await page.waitForFunction(() => window.cadcraft && window.cadcraft.doc && window.cadcraft.doc.count() > 0, null, { timeout: 600000, polling: 500 });
      row.openS = +((Date.now() - t) / 1000).toFixed(1);
      row.objects = await page.evaluate(() => window.cadcraft.doc.count());
      await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
      await page.waitForTimeout(4000);
    }
    if (!machineLine) { machineLine = await machine(page); console.log(machineLine); }
    // the main canvas: the biggest visible one
    const box = await page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].filter((e) => e.getClientRects().length).map((e) => ({ r: e.getBoundingClientRect() })).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0];
      return c ? { x: c.r.left, y: c.r.top, w: c.r.width, h: c.r.height } : { x: 300, y: 150, w: 800, h: 600 };
    });
    // idle
    await page.evaluate(() => { window.__latStart(); window.__latReset(); });
    await page.waitForTimeout(3000);
    row.idle = await page.evaluate(() => ({ frames: window.__lat.frames.slice(), long: window.__lat.long.slice() }));
    row.idle = { frame: stat(row.idle.frames), long: row.idle.long.length, longMax: row.idle.long.reduce((m, l) => Math.max(m, l[1]), 0) };
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    // moves
    await page.evaluate(() => window.__latReset());
    await page.mouse.move(cx, cy);
    for (let i = 0; i < MOVES; i++) {
      await page.mouse.move(cx + Math.sin(i / 9) * box.w * 0.35, cy + Math.cos(i / 7) * box.h * 0.35);
      await page.waitForTimeout(8);
    }
    await page.waitForTimeout(200);
    // wheel
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, i % 2 ? 120 : -120); await page.waitForTimeout(30); }
    await page.waitForTimeout(200);
    // clicks on the canvas (a click on an empty spot selects nothing; a tool may start: Escape after each)
    for (let i = 0; i < 20; i++) { await page.mouse.click(cx + (i - 10) * 7, cy + 40); await page.keyboard.press('Escape'); await page.waitForTimeout(40); }
    await page.waitForTimeout(300);
    const L = await page.evaluate(() => ({ hmove: window.__lat.hmove, hwheel: window.__lat.hwheel, hclick: window.__lat.hclick, pads: window.__padPolls || 0, hw: document.documentElement.dataset.ccHw || '', move: window.__lat.move, wheel: window.__lat.wheel, click: window.__lat.click, long: window.__lat.long, ev: window.__lat.ev }));
    row.hmove = stat(L.hmove, 100); row.hwheel = stat(L.hwheel, 100); row.hclick = stat(L.hclick, 100); row.padPolls = L.pads; row.hw = L.hw; row.hwBlocked = hwBlocked;
    row.page = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
    row.move = stat(L.move); row.wheel = stat(L.wheel); row.click = stat(L.click);
    row.longDuring = L.long.length; row.longDuringMax = L.long.reduce((m, l) => Math.max(m, l[1]), 0);
    row.event = { n: L.ev.length, maxDelay: L.ev.reduce((m, e) => Math.max(m, e.delay), 0), maxProc: L.ev.reduce((m, e) => Math.max(m, e.proc), 0), maxDur: Math.round(L.ev.reduce((m, e) => Math.max(m, e.dur), 0)) };
  } catch (e) { row.error = String(e.message || e).split('\n')[0]; }
  results.push(row);
  console.log(JSON.stringify(row));
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(OUT, TAG ? `input-latency-${TAG}.json` : 'input-latency.json'), JSON.stringify({ machine: machineLine, at: new Date().toISOString(), moves: MOVES, results }, null, 1));
const f = (s) => (s ? `${s.p50}/${s.p95}/${s.max}` : '-');
console.log('\n' + machineLine + (FILE ? `\nfile ${path.basename(FILE)}` : '') + `\nviewport ${VW}x${VH} @${DSF}x, settle ${SETTLE} s${PAD ? ', gamepad stub ' + PAD : ''}${UNCAPPED ? ', uncapped frame clock' : ''}\n\n| app | build | open s (objects) | idle frame ms p50/p95/max | idle long tasks (max ms) | move->frame ms p50/p95/max | wheel | click | long tasks while moving (max ms) | handler ms move / wheel / click (p50/p95/max) | event timing max delay/proc/dur |`);
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of results) console.log(r.error ? `| ${r.app} | ${r.build} | ERROR: ${r.error} |` : `| ${r.app} | ${r.build} | ${r.openS ? `${r.openS} (${r.objects})` : '-'} | ${f(r.idle.frame)} | ${r.idle.long} (${r.idle.longMax}) | ${f(r.move)} | ${f(r.wheel)} | ${f(r.click)} | ${r.longDuring} (${r.longDuringMax}) | ${f(r.hmove)} / ${f(r.hwheel)} / ${f(r.hclick)} | ${r.event.maxDelay}/${r.event.maxProc}/${r.event.maxDur} |`);
console.log('\nresults in tmp/' + (TAG ? `input-latency-${TAG}.json` : 'input-latency.json'));
