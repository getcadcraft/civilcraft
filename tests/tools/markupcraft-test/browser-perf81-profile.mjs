#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 600
/**
 * browser-perf81-profile.mjs — PERF.81: where the main thread goes while a person hovers, pans and zooms in MarkupCraft or
 * TakeoffCraft on a big sheet (default dense-sheet-300k.pdf, plus 10,000 markups / marks on it). Real mouse events in the /lab
 * page; prints frame times, long tasks and the functions with the most self time (CDP sampling profile).
 *   VPS: flock tmp/pf11-browser.lock nice -n 10 node tools/markupcraft-test/browser-perf81-profile.mjs [--app markupcraft|takeoffcraft] [--n 10000] [--file f]
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = arg('--app') || 'markupcraft', N = Number(arg('--n') ?? 10000);
const FILE = arg('--file') || '/var/www/CADCRAFT/testfiles/generated/markup/dense-sheet-300k.pdf';
const INPUT = { markupcraft: '[data-file]', takeoffcraft: '[data-file-pdf]' }[APP];
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const browser = await launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* */ } });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(`${BASE}/lab/${APP}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(3000);
  await page.setInputFiles(INPUT, FILE);
  await page.waitForFunction((a) => window[a]?.sheets?.length || document.querySelector('[data-sheets] .tc-sheet'), APP, { timeout: 300000 });
  await page.waitForTimeout(12000);
  if (N) await page.evaluate(async ({ app, N }) => {
    const R = (() => { let a = 3; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    if (app === 'markupcraft') { const g = window.markupcraft, s = g.sheets[g.cur]; g.store.change('bench', (tx) => { for (let i = 0; i < N; i++) { const x = 72 + R() * 2400, y = 72 + R() * 1500; tx.add({ type: 'line', sheet: s.page.key, pts: [[x, y], [x + 20 + R() * 200, y + (R() - 0.5) * 60]], author: 'bench' }); } }); g.view.invalidate(true); }
    else { const g = window.takeoffcraft, m = g.model; const cur = (document.querySelector('[data-sheets] .tc-sheet[aria-current="true"]') || document.querySelector('[data-sheets] .tc-sheet')).dataset.sheet; const item = m.addItem({ name: 'Bench wall', type: 'linear' }); const list = []; for (let i = 0; i < N; i++) { const x = 72 + R() * 2400, y = 72 + R() * 1500; list.push({ sheet: cur, pts: [{ x, y }, { x: x + 20 + R() * 200, y: y + (R() - 0.5) * 60 }] }); } m.addMarks(item, list, 'bench'); }
  }, { app: APP, N });
  await page.waitForTimeout(3000);
  const canvas = await page.$('main canvas:not([hidden])'); const box = await canvas.boundingBox(); const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  const phase = async (name, fn) => {
    await page.evaluate(() => { window.__fr = []; let last = performance.now(); const f = (t) => { window.__fr.push(t - last); last = t; if (window.__frOn) requestAnimationFrame(f); }; window.__frOn = true; requestAnimationFrame(f); });
    const lt0 = await page.evaluate(() => window.__lt.length);
    await cdp.send('Profiler.start'); const pn0 = await page.evaluate(() => performance.now()); const t0 = Date.now(); await fn(); const wall = Date.now() - t0;
    const { profile } = await cdp.send('Profiler.stop');
    const fr = await page.evaluate(() => { window.__frOn = false; return window.__fr.slice(1); });
    const lt = await page.evaluate((n) => window.__lt.slice(n), lt0);
    const s = [...fr].sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0;
    const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n])); let busy = 0;
    profile.samples.forEach((id, i) => { const cf = byId.get(id)?.callFrame; if (!cf) return; const k = (cf.functionName || '(anon)') + ' @ ' + cf.url.replace(/\?.*$/, '').replace(/^.*\/(dev|assets)\//, '') + ':' + (cf.lineNumber + 1); const d = profile.timeDeltas[i] || 0; if (!/^\((idle|root|program)\)/.test(k)) busy += d; self.set(k, (self.get(k) || 0) + d); });
    if (process.argv.includes('--tasks')) {   // what ran inside each long task
      const pst = profile.startTime / 1000; let acc = 0; const at = profile.timeDeltas.map((d) => (acc += d) / 1000 + pst);
      const off = at[0] - pn0;   // profile clock vs page clock, from the first sample (close enough)
      for (const [st, du] of lt) { const m = new Map(); profile.samples.forEach((id, i) => { const t = at[i] - off; if (t >= st && t <= st + du) { const cf = byId.get(id).callFrame; const k = (cf.functionName || '(anon)') + ' @ ' + cf.url.replace(/^.*\/(dev|assets)\//, '') + ':' + (cf.lineNumber + 1); m.set(k, (m.get(k) || 0) + (profile.timeDeltas[i] || 0)); } }); console.log(`  long task ${Math.round(du)} ms at ${Math.round(st - pn0)}: ` + [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => Math.round(v / 1000) + ' ' + k).join(' | ')); }
    }
    console.log(`\n${name}: ${(wall / 1000).toFixed(1)} s, frames ${fr.length}, median ${q(0.5).toFixed(1)} ms, p95 ${q(0.95).toFixed(1)}, max ${q(1).toFixed(0)}; long tasks ${lt.length}, ${Math.round(lt.reduce((a, x) => a + x[1], 0))} ms blocked; JS busy ${Math.round(busy / 1000)} ms`);
    for (const [k, v] of [...self.entries()].filter(([k]) => !/^\((idle|root|program)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${String(Math.round(v / 1000)).padStart(6)}  ${k}`);
  };
  const tool = arg('--tool');   // click a toolbar tool before hovering (TakeoffCraft linear needs a scale: set below)
  if (tool) {
    if (APP === 'takeoffcraft') await page.evaluate(() => { const m = window.takeoffcraft.model, k = document.querySelector('[data-sheets] .tc-sheet[aria-current="true"]')?.dataset.sheet; try { m.setScale(k, { method: 'calibrated', ftPerUnit: 1 / 12, preset: null, label: 'bench' }); } catch (e) { window.__scaleErr = String(e); } });
    await page.click(`button[data-tool="${tool}"]`); await page.waitForTimeout(500);
    console.log('tool now', await page.evaluate((a) => window[a].tool ?? window[a].app?.tool, APP));
  }
  await phase('hover 300 moves', async () => { for (let i = 0; i < 300; i++) await page.mouse.move(box.x + 50 + (i * 37) % (box.width - 100), box.y + 50 + (i * 53) % (box.height - 100)); });
  await phase('pan (middle drag x4)', async () => { for (const [dx, dy] of [[300, 0], [0, 200], [-300, 0], [0, -200]]) { await page.mouse.move(cx, cy); await page.mouse.down({ button: 'middle' }); await page.mouse.move(cx + dx, cy + dy, { steps: 60 }); await page.mouse.up({ button: 'middle' }); } });
  await phase('wheel zoom 24', async () => { await page.mouse.move(cx, cy); for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, i < 12 ? -120 : 120); await page.waitForTimeout(16); } });
  check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 800)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
