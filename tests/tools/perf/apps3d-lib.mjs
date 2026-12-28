/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tools/perf/apps3d-lib.mjs — shared pieces of the apps-3d scripts (0.9 PERF wave 3, track T5): the Chromium of
 * tools/perf/open-file.mjs (software GL, host mapped to 127.0.0.1, precise memory), a long-task observer in every page,
 * the "page is quiet" wait, heap and renderer-RSS readings, frame timings while the mouse orbits or the wheel zooms (rAF
 * intervals AND the CPU time inside three.js renderer.render, wrapped), and a CDP sampling profile of one phase
 * (self time by function, file:line). Chromium runs SwiftShader here: every frame number is the page thread's cost
 * (scene traversal, draw-call submission, picking); raster cost belongs to a real card (PERF.17).
 *
 *   import { launch, openApp, waitQuiet, longTasks, heap, rendererRss, frames, profile, timeIn, mb, ms } from './apps3d-lib.mjs';
 */
import fs from 'node:fs';
import path from 'node:path';

export const BASE = 'https://getcadcraft.com';
export const mb = (n) => (n / 1048576).toFixed(0) + ' MB';
export const ms = (n) => (n >= 10000 ? (n / 1000).toFixed(1) + ' s' : Math.round(n) + ' ms');
export const loadavg = () => fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' ');

export async function launch() {
  const { chromium } = await import('playwright-core');
  const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
  const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
  const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
  return chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--enable-precise-memory-info', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=12000'] });
}

/** A fresh context + page on /<area>/<app> with the long-task observer (window.__lt = [[start, duration], …]). */
export async function openApp(browser, app, { area = 'use', width = 1400, height = 900, init = null, timeout = 120000 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__lt = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* no longtask API */ }
    window.showOpenFilePicker = undefined;   // the plain <input type=file> path, as the app tests drive it
  });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 160)); });
  await page.goto(`${BASE}/${area}/${app}`, { waitUntil: 'networkidle', timeout });
  await page.waitForTimeout(1500);
  return { ctx, page, errors };
}

export const heap = (page) => page.evaluate(() => performance.memory?.usedJSHeapSize || 0);
export const ltCount = (page) => page.evaluate(() => window.__lt.length);
/** Long tasks since index n0: { tasks, block (sum ms), longest }. */
export const longTasks = (page, n0) => page.evaluate((n) => { const lt = window.__lt.slice(n); return { tasks: lt.length, block: Math.round(lt.reduce((a, x) => a + x[1], 0)), longest: Math.round(lt.reduce((a, x) => Math.max(a, x[1]), 0)) }; }, n0);

/**
 * Wait until the page is quiet after `t0` (no long task, no request and a steady JS heap for `settle` ms), or until
 * `done(page)` says so. Returns { quiet (ms from t0 to the last activity), peak (heap), timedOut }.
 */
export async function waitQuiet(page, { t0 = Date.now(), timeout = 300000, settle = 1500, done = null, requests = null, heap0 = 0 } = {}) {
  let peak = heap0, prev = heap0, steadySince = Date.now(), lastTaskEnd = 0, timedOut = false;
  for (;;) {
    await page.waitForTimeout(400);
    const s = await page.evaluate(() => { const lt = window.__lt; const last = lt.length ? lt[lt.length - 1][0] + lt[lt.length - 1][1] : 0; return { last, now: performance.now(), heap: performance.memory?.usedJSHeapSize || 0 }; });
    peak = Math.max(peak, s.heap);
    if (Math.abs(s.heap - prev) > 1.5 * 1048576) steadySince = Date.now();
    prev = s.heap;
    const sinceTask = s.now - s.last, sinceHeap = Date.now() - steadySince, sinceReq = requests ? Date.now() - requests.last : Infinity;
    if (s.last > lastTaskEnd) lastTaskEnd = s.last;
    if (done && await done(page)) return { quiet: Date.now() - t0, peak, timedOut };
    if (Date.now() - t0 > 2500 && sinceTask > settle && sinceHeap > settle && sinceReq > settle) return { quiet: Date.now() - t0 - settle, peak, timedOut };
    if (Date.now() - t0 > timeout) { timedOut = true; return { quiet: Date.now() - t0, peak, timedOut }; }
  }
}

/** Track requests on a page: { count, last } (reset with .reset()). */
export function requestTracker(page) {
  const r = { count: 0, last: 0, reset() { r.count = 0; r.last = 0; } };
  page.on('request', () => { r.count++; r.last = Date.now(); });
  return r;
}

/** The biggest renderer process RSS (MB) of this browser (CDP SystemInfo.getProcessInfo → /proc/<pid>/status VmRSS): JS heap +
 *  wasm memory + the page's CPU-side GL buffers. The GPU process (SwiftShader raster) is reported beside it. */
const cdpSessions = new WeakMap();
export async function rendererRss(browser) {
  try {
    let s = cdpSessions.get(browser); if (!s) { s = await browser.newBrowserCDPSession(); cdpSessions.set(browser, s); }
    const { processInfo } = await s.send('SystemInfo.getProcessInfo');
    const rss = (pid) => { try { const m = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/); return m ? Math.round(+m[1] / 1024) : 0; } catch { return 0; } };
    let best = 0, gpu = 0;
    for (const p of processInfo) { if (p.type === 'renderer') best = Math.max(best, rss(p.id)); else if (p.type === 'GPU') gpu = Math.max(gpu, rss(p.id)); }
    return best + (gpu ? 0 : 0) || 0;
  } catch { return 0; }
}
export async function gpuRss(browser) {
  try { const s = cdpSessions.get(browser) || await browser.newBrowserCDPSession(); cdpSessions.set(browser, s); const { processInfo } = await s.send('SystemInfo.getProcessInfo'); let gpu = 0; for (const p of processInfo) if (p.type === 'GPU') { try { const m = fs.readFileSync(`/proc/${p.id}/status`, 'utf8').match(/VmRSS:\s+(\d+)/); gpu = Math.max(gpu, m ? Math.round(+m[1] / 1024) : 0); } catch { /* gone */ } } return gpu; } catch { return 0; }
}

/**
 * Frame timings while the mouse works the view. `kind` 'orbit' drags with `button` ('left' | 'middle' | 'right') across the
 * canvas; 'zoom' rolls the wheel. Records rAF intervals and, when `renderer` names a three.js WebGLRenderer in the page
 * (an expression evaluated there, e.g. "window.partcraft.view.renderer"), the CPU time of each renderer.render call and
 * renderer.info (draw calls / triangles of the last frame).
 *   → { n, p50, p95, max (rAF ms), render: { n, p50, p95, max } | null, calls, tris, lines, points }
 */
export async function frames(page, box, { kind = 'orbit', button = 'left', steps = 30, gap = 66, renderer = null, dx = 8, dy = 3 } = {}) {
  await page.evaluate((r) => {
    window.__frames = []; window.__rt = [];
    let last = performance.now();
    const tick = (t) => { window.__frames.push(t - last); last = t; if (window.__on) requestAnimationFrame(tick); };
    window.__on = true; requestAnimationFrame(tick);
    if (r) {
      try {
        const R = (0, eval)(r);
        if (R && !R.__wrapped) { const orig = R.render.bind(R); R.render = function (...a) { const t0 = performance.now(); const out = orig(...a); window.__rt.push(performance.now() - t0); return out; }; R.__wrapped = true; }
      } catch { /* no renderer */ }
    }
  }, renderer);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  if (kind === 'orbit') {
    await page.mouse.down({ button });
    for (let i = 0; i < steps; i++) { await page.mouse.move(cx + (i + 1) * dx, cy + Math.sin(i / 4) * dy * 4, { steps: 1 }); await page.waitForTimeout(gap); }
    await page.mouse.up({ button });
  } else {
    for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, i < steps / 2 ? -120 : 120); await page.waitForTimeout(gap); }
  }
  await page.waitForTimeout(400);
  return page.evaluate((r) => {
    window.__on = false;
    const q = (a) => { const f = a.slice().sort((x, y) => x - y); return f.length ? { n: f.length, p50: Math.round(f[Math.floor(f.length / 2)]), p95: Math.round(f[Math.floor(f.length * 0.95)]), max: Math.round(f[f.length - 1]) } : null; };
    let info = {};
    try { const R = (0, eval)(r); if (R?.info?.render) info = { calls: R.info.render.calls, tris: R.info.render.triangles, lines: R.info.render.lines, points: R.info.render.points, geoms: R.info.memory?.geometries, textures: R.info.memory?.textures }; } catch { /* none */ }
    return { ...q(window.__frames.slice(1)), render: window.__rt.length ? q(window.__rt) : null, ...info };
  }, renderer);
}

/**
 * Sample the page's main thread while `fn()` runs (CDP Profiler, 1 ms). → { ms (wall), samples, top: [{ fn, at, self, pct }] }
 * `at` is file:line (1-based) of the function; URLs are shortened to the path after /assets/.
 */
export async function profile(page, fn, { top = 14, interval = 1000 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  const out = await fn();
  const wall = Date.now() - t0;
  const { profile: p } = await cdp.send('Profiler.stop');
  await cdp.detach().catch(() => {});
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const self = new Map();
  let total = 0;
  for (let i = 0; i < p.samples.length; i++) {
    const n = byId.get(p.samples[i]); const dt = (p.timeDeltas[i] || 0) / 1000; total += dt;
    const cf = n.callFrame; const key = `${cf.functionName || '(anonymous)'}|${cf.url}|${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + dt);
  }
  const rows = [...self].filter(([k]) => !/^\((idle|program|garbage collector|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => { const [f, url, line] = k.split('|'); return { fn: f, at: (url.replace(/^.*\/assets\//, '').replace(/\?.*$/, '') || '(native)') + (url ? ':' + line : ''), self: Math.round(v), pct: Math.round((v / total) * 100) }; });
  const gc = Math.round([...self].filter(([k]) => k.startsWith('(garbage collector)')).reduce((a, [, v]) => a + v, 0));
  const idle = Math.round([...self].filter(([k]) => k.startsWith('(idle)')).reduce((a, [, v]) => a + v, 0));
  return { ms: wall, samples: p.samples.length, total: Math.round(total), gc, idle, top: rows, result: out };
}

/** Time an expression in the page (sync or async) → { ms, value }. */
export async function timeIn(page, fn, arg) {
  return page.evaluate(async ([src, a]) => { const f = (0, eval)('(' + src + ')'); const t0 = performance.now(); const v = await f(a); return { ms: performance.now() - t0, value: v }; }, [fn.toString(), arg]);
}

export const fmtTop = (pr, n = 10) => pr.top.slice(0, n).map((r) => `${r.pct}% ${r.self} ms  ${r.fn}  ${r.at}`).join('\n    ');
