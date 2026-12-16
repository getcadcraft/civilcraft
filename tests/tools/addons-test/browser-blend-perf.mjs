#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 240
/**
 * browser-blend-perf.mjs — lane VX.6: what blend modes and clipping masks cost a frame, on a 20,000-object drawing with 0, 10 and 1,000 blended
 * objects and 0, 10 and 1,000 masks. The 2D canvas draws every case (view.gl = false), the card's own number is printed for the plain drawing.
 *   flock -w 5400 /var/lock/cmp-browser.lock timeout 200 node tools/addons-test/browser-blend-perf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = await import('playwright-core');
const { execFileSync } = await import('node:child_process');
const __root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { cookie: __cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: __root }).toString());
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 850 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  { const [cn, cv] = __cookie.split('='); await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  await ctx.addInitScript((l) => { try { localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-workspace', l === 'standard' ? 'standard' : l); } catch (e) { /* */ } }, 'standard');
const page = await ctx.newPage();
await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.cadcraft && window.cadcraft.view && window.cadcraft.doc, null, { timeout: 90000 });
await page.waitForTimeout(1500);
const res = await page.evaluate(async () => {
  const src = [...document.scripts].map((s) => s.src).find((s) => /\/cadcraft\.js/.test(s)) || '';
  const base = src.replace(/cadcraft\.js.*$/, '');
  const B = await import(base + 'vectorfx/blend.js'), C = await import(base + 'clip-cad.js');
  const { doc, view } = window.cadcraft;
  const rAF = () => new Promise((r) => requestAnimationFrame(() => r()));
  const rect = (x, y, w, h) => ({ type: 'poly', closed: true, pts: [{ x, y, b: 0 }, { x: x + w, y, b: 0 }, { x: x + w, y: y + h, b: 0 }, { x, y: y + h, b: 0 }] });
  const out = {};
  const ids = [];
  doc.change('perf', () => { for (const e of [...doc.entities.values()]) doc.remove(e.id); for (let i = 0; i < 20000; i++) ids.push(doc.add({ ...rect((i % 200) * 5, Math.floor(i / 200) * 5, 4, 4), color: i % 7 + 1 }).id); });
  view.zoom = Math.min(view.w / 1020, view.h / 520); view.cx = 500; view.cy = 250;
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  async function measure(label) {
    const t0 = performance.now(); const cache = view.ensureCache(); const build = cache.ms;
    const full = [], script = [];
    for (let i = 0; i < 7; i++) { view.dirtyBase = true; view._otherBase = true; view.invalidate(true); await rAF(); await rAF(); script.push(view.lastBaseMs); full.push(view.drawMs); }
    const fr = []; let tp = performance.now();
    for (let i = 0; i < 40; i++) { if (i % 2) view.panBy(30, 10); else view.zoomAt(view.w / 2, view.h / 2, i % 4 ? 1.05 : 1 / 1.05); await rAF(); const n = performance.now(); fr.push(n - tp); tp = n; }
    const pz = med(fr), pzmax = Math.max(...fr);
    out[label] = { panZoomFrameMs: Math.round(pz), panZoomWorstMs: Math.round(pzmax), build: Math.round(build), drawMs: Math.round(med(full)), scriptMs: Math.round(med(script)), runs: cache.runs ? cache.runs.length : 1, gl: !!view.glOn() };
  }
  view.gl = true; await measure('plain (card if available)');
  view.gl = false; view.glFailed = false; view.caches = new WeakMap(); await measure('plain, canvas');
  const mode = async (n, mode) => { doc.change('m', () => { for (let i = 0; i < n; i++) { const id = ids[(i * 19) % ids.length]; doc.update(id, B.withBlend(doc.get(id), mode)); } }); };
  const unmode = () => doc.change('u', () => { for (const id of ids) { const e = doc.get(id); if (e.xd) doc.update(id, B.withBlend(e, null)); } });
  await mode(10, 'multiply'); await measure('10 blended (multiply)'); await unmode();
  await mode(1000, 'multiply'); await measure('1,000 blended (multiply)'); await unmode();
  const masks = (n) => doc.change('k', () => { for (let i = 0; i < n; i++) { const m = ids[(i * 19) % ids.length], e = doc.get(m); const cx = e.pts[0].x + 2, cy = e.pts[0].y + 2; const c = doc.add({ type: 'circle', cx, cy, r: 2.2, color: 1 }).id; C.makeMask(doc, c, [m]); } });
  const unmask = () => doc.change('u', () => { for (const m of C.listMasks(doc)) C.releaseMask(doc, m.mask); });
  const circles = () => doc.change('c', () => { for (const e of [...doc.entities.values()]) if (e.type === 'circle') doc.remove(e.id); });
  await masks(10); await measure('10 masks'); await unmask(); await circles();
  await masks(1000); await measure('1,000 masks'); await unmask(); await circles();
  await measure('plain again, canvas');
  return out;
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
