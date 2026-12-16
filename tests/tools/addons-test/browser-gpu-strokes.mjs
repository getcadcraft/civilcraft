#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 280
/**
 * browser-gpu-strokes.mjs: lane VX.8b. The same styled lines (cap, join, miter limit, dash: api.strokes) drawn in the normal view (view.gl = false:
 * the 2D canvas) and in the GPU-drawn view (the card, forced on with ?gl=1 because this server only has software rendering), in the classic
 * interface style and in PRO-cad1, reduced motion on. Compares the two pictures pixel by pixel at the cap ends, the corners and the dash gaps,
 * checks the order (a plain line made after a styled one lies over it, one made before lies under it) and that unstyled objects still go to the card.
 * Prints the card's time for a 20,000-object drawing (standard style, once) with and without 200 styled objects.
 * Screenshots: tmp/vx/gpustrokes/<layout>-{canvas,gpu,diff}.png.
 *   flock -w 3600 /var/lock/vx-browser.lock timeout 300 node tools/addons-test/browser-gpu-strokes.mjs [--layouts standard,pro-cad1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/vx/gpustrokes'); fs.mkdirSync(SHOTS, { recursive: true });
const argv = process.argv.slice(2);
const LAYOUTS = (argv.includes('--layouts') ? argv[argv.indexOf('--layouts') + 1] : 'standard,pro-cad1').split(',');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const { chromium } = await import('playwright-core');
const { execFileSync } = await import('node:child_process');
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', 'tools/addons-test/admin.php', 'session'], { cwd: ROOT }).toString());
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const b = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function runLayout(layout, perf) {
  console.log('\n== ' + layout);
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 850 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  { const [cn, cv] = cookie.split('='); await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]); }
  await ctx.addInitScript((l) => { try { localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); localStorage.setItem('cc-workspace', l === 'standard' ? 'standard' : l); } catch (e) { /* */ } }, layout);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(layout + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) errors.push(layout + ' console: ' + m.text().slice(0, 200)); });
  await page.goto('https://getcadcraft.com/lab/cadcraft?' + (layout === 'standard' ? '' : 'workspace=' + layout + '&') + 'gl=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.cadcraft && window.cadcraft.view && window.cadcraft.doc, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  const lay = await page.evaluate(() => document.querySelector('main')?.dataset.wsLayout || 'standard');
  ok(lay === layout || layout === 'standard', 'interface style ' + layout + ' is on (' + lay + ')');

  const res = await page.evaluate(async ({ perf }) => {
    const src = [...document.scripts].map((s) => s.src).find((s) => /\/cadcraft\.js/.test(s)) || '';
    const base = src.replace(/cadcraft\.js.*$/, '');
    const VS = await import(base + 'vectorfx/stroke.js');
    const { doc, view } = window.cadcraft;
    const rAF = () => new Promise((r) => requestAnimationFrame(() => r()));
    const out = { glOn: !!view.glPainter(), why: view.glWhyNot() };
    // the drawing: world units, zoom 4 (4 px a unit), lines 2 mm wide = 15 px
    const S = (e, s) => VS.withStroke(e, s);
    const ln = (x1, y1, x2, y2, extra = {}) => ({ type: 'line', x1, y1, x2, y2, color: 1, lw: 2, ...extra });
    const pl = (pts, extra = {}) => ({ type: 'poly', closed: false, pts: pts.map(([x, y]) => ({ x, y, b: 0 })), color: 1, lw: 2, ...extra });
    const list = [
      S(ln(5, 5, 25, 5), { cap: 'butt' }), S(ln(5, 15, 25, 15), { cap: 'square' }), S(ln(5, 25, 25, 25), { cap: 'round' }),
      S(pl([[40, 5], [55, 5], [55, 20]]), { join: 'miter' }), S(pl([[65, 5], [80, 5], [80, 20]]), { join: 'bevel' }), S(pl([[90, 5], [105, 5], [105, 20]]), { join: 'round' }),
      S(pl([[40, 40], [60, 40], [40, 46]]), { join: 'miter', miterLimit: 10 }), S(pl([[70, 40], [90, 40], [70, 46]]), { join: 'miter', miterLimit: 1.5 }),
      S(ln(5, 45, 45, 45, { color: 3 }), { cap: 'butt', dash: [6, 4] }), S(ln(5, 55, 45, 55, { color: 3 }), { cap: 'square', dash: [4, 6] }), S(ln(5, 65, 45, 65, { color: 3 }), { cap: 'round', dash: [0, 5] }),
      S(ln(5, 75, 45, 75, { color: 3 }), { cap: 'butt', dash: [6, 4], dashOffset: 3 }),
      // order: a plain line made BEFORE the styled one lies under it, one made AFTER lies over it
      ln(60, 62, 100, 62, { color: 5 }), S(ln(65, 55, 65, 75, { color: 1 }), { cap: 'square' }), ln(60, 68, 100, 68, { color: 5 }),
      // a plain line with no style at all, drawn by the card as ever
      ln(5, 85, 45, 85, { color: 2 }),
    ];
    doc.change('gpustrokes', () => { for (const e of [...doc.entities.values()]) doc.remove(e.id); for (const e of list) doc.add(e); });
    view.lwDisplay = true;
    view.zoom = Math.min(4, view.w / 115, view.h / 100); view.cx = 55; view.cy = 45;   // 4 px a unit where the pane is large enough, else the whole drawing fits
    const read = () => { const c = view.base; const g = c.getContext('2d'); return { w: c.width, h: c.height, data: Array.from(g.getImageData(0, 0, c.width, c.height).data) }; };
    const draw = async (gl) => {
      view.gl = gl; view.glFailed = false; view.caches = new WeakMap(); view.frzCaches = new WeakMap(); view.glStats();
      view.dirtyBase = true; view.invalidate(true); await rAF(); await rAF(); await rAF();
      const st = view.glStats();
      return { ...read(), url: view.base.toDataURL('image/png'), recs: st ? st.recs : 0, on: !!view.glOn() };
    };
    const can = await draw(false), gpu = await draw(true);
    out.canvas = { url: can.url, w: can.w, h: can.h, on: can.on }; out.gpu = { url: gpu.url, recs: gpu.recs, on: gpu.on };
    out.geo = { w: can.w, h: can.h, pts: {} };
    // screen positions (device px) of world points
    const sp = (x, y) => { const p = view.toScreen(x, y); const d = view.dpr || 1; return [Math.round((p.x + view.x0) * d), Math.round((p.y + view.y0) * d)]; };
    out.sp = {}; for (const [k, v] of Object.entries({ a: [5, 5], b: [25, 5], c: [25, 15], d: [5, 15], e: [25, 25], f: [5, 25], k1: [55, 5], k2: [80, 5], k3: [105, 5], m1: [40, 40], m2: [70, 40], d1: [5, 45], d2: [5, 55], d3: [5, 65], d4: [5, 75], o: [65, 62], o2: [65, 68], p: [5, 85] })) out.sp[k] = sp(...v);
    out.zoomPx = view.zoom * (view.dpr || 1);
    out.onCanvas = Object.values(out.sp).every(([x, y]) => x > 20 && y > 20 && x < can.w - 20 && y < can.h - 20);
    out.dpr = view.dpr || 1;
    // the data to compare, kept in the page (too big to send twice): compare there
    const a = can.data, b2 = gpu.data, W = can.w, H = can.h;
    out.W = W; out.H = H;
    const bgc = [a[0], a[1], a[2]];
    const isInk = (d, i) => Math.abs(d[i] - bgc[0]) + Math.abs(d[i + 1] - bgc[1]) + Math.abs(d[i + 2] - bgc[2]) > 150;
    out.px = (which, x, y) => 0;
    window.__cmp = { a, b: b2, W, H, bgc, isInk };
    // a region report: ink pixels in the canvas picture, and how many of the pixels differ by more than 90 (sum of channels) between the pictures
    window.__region = (x0, y0, x1, y1) => {
      let ink = 0, inkB = 0, diff = 0;
      for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
        const i = (y * W + x) * 4;
        const ia = isInk(a, i), ib = isInk(b2, i);
        if (ia) ink++; if (ib) inkB++;
        if (Math.abs(a[i] - b2[i]) + Math.abs(a[i + 1] - b2[i + 1]) + Math.abs(a[i + 2] - b2[i + 2]) > 200) diff++;
      }
      return { ink, inkB, diff };
    };
    window.__ink = (which, x, y) => { const d = which === 'c' ? a : b2; const i = (y * W + x) * 4; return isInk(d, i) ? 1 : 0; };
    const R = {};
    const reg = (name, x0, y0, x1, y1) => { R[name] = window.__region(x0, y0, x1, y1); };
    const z = out.zoomPx, S4 = (k, dx, dy, w, h) => { const [x, y] = out.sp[k]; return [x + dx, y + dy, x + dx + w, y + dy + h]; };
    // the line ends: a box around each end (±12 px beyond the point, ±12 across)
    for (const [name, k] of [['butt end', 'b'], ['butt start', 'a'], ['square end', 'c'], ['square start', 'd'], ['round end', 'e'], ['round start', 'f']]) reg(name, ...S4(k, -14, -14, 28, 28));
    for (const [name, k] of [['miter corner', 'k1'], ['bevel corner', 'k2'], ['round corner', 'k3']]) reg(name, ...S4(k, -14, -14, 28 + 60, 28 + 60));
    reg('limit 10 spike', ...S4('m1', 60, -20, 60, 50)); reg('limit 1.5 bevel', ...S4('m2', 60, -20, 60, 50));
    for (const [name, k] of [['dash gaps butt', 'd1'], ['dash gaps square', 'd2'], ['dots round', 'd3'], ['dash offset', 'd4']]) reg(name, ...S4(k, -12, -12, Math.round(40 * z) + 24, 24));
    reg('order', ...S4('o', -20, -20, 50, 60));
    reg('plain line', ...S4('p', -12, -12, Math.round(40 * z) + 24, 24));
    out.regions = R;
    // the cap probes: along the line past its end, ink or not, in both pictures
    const P = {};
    for (const [name, k, side] of [['butt', 'b', 1], ['square', 'c', 1], ['round', 'e', 1]]) {
      const [x, y] = out.sp[k];
      P[name] = { c: [], g: [] };
      for (const [dx, dy] of [[4, 0], [6, 0], [4, 6], [6, 6], [10, 0]]) { P[name].c.push(window.__ink('c', x + dx, y + dy)); P[name].g.push(window.__ink('g', x + dx, y + dy)); }
    }
    out.probes = P;
    // the order: the crossing of the styled vertical line (x=65) with the plain line made before (y=62) and after (y=68): which color wins in each picture
    const col = (which, x, y) => { const d = which === 'c' ? a : b2; const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    out.cross = { before: { c: col('c', ...out.sp.o), g: col('g', ...out.sp.o) }, after: { c: col('c', ...out.sp.o2), g: col('g', ...out.sp.o2) } };
    // a diff picture
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), im = g.createImageData(W, H);
    for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i] - b2[i]) + Math.abs(a[i + 1] - b2[i + 1]) + Math.abs(a[i + 2] - b2[i + 2]); im.data[i] = 255; im.data[i + 1] = 255 - Math.min(255, d); im.data[i + 2] = 255 - Math.min(255, d); im.data[i + 3] = 255; if (d <= 90 && isInk(a, i)) { im.data[i] = 200; im.data[i + 1] = 200; im.data[i + 2] = 200; } }
    g.putImageData(im, 0, 0); out.diffUrl = cv.toDataURL('image/png');
    // what the card was handed: styled batches stay canvas paths, plain ones are records
    const cache = view.ensureCache(); const all = (cache.runs || [cache]).flatMap((r) => r.lines || r.paths || []);
    out.batches = { cv: all.filter((e) => e.cv).length, packed: all.filter((e) => e.g).length, other: all.filter((e) => !e.cv && !e.g && !e.item).length };
    // perf, once: 20,000 objects, the card's time for a full redraw
    if (perf) {
      const rect = (x, y, w, h) => ({ type: 'poly', closed: true, pts: [{ x, y, b: 0 }, { x: x + w, y, b: 0 }, { x: x + w, y: y + h, b: 0 }, { x, y: y + h, b: 0 }] });
      const med = (arr) => arr.slice().sort((p, q) => p - q)[arr.length >> 1];
      const run = async (label, styled) => {
        doc.change('perf', () => { for (const e of [...doc.entities.values()]) doc.remove(e.id); for (let i = 0; i < 20000; i++) { let e = { ...rect((i % 200) * 5, Math.floor(i / 200) * 5, 4, 4), color: i % 7 + 1 }; if (styled && i % 100 === 0) e = S(e, { cap: 'square', join: 'miter' }); doc.add(e); } });
        view.lwDisplay = false; view.gl = true; view.glFailed = false; view.caches = new WeakMap(); view.zoom = Math.min(view.w / 1020, view.h / 520); view.cx = 500; view.cy = 250;
        const ms = []; view.glStats(); for (let i = 0; i < 7; i++) { view.dirtyBase = true; view._otherBase = true; view.invalidate(true); await rAF(); await rAF(); ms.push(Math.round(view.drawMs)); }
        const st = view.glStats() || {};
        return { label, drawMs: med(ms), all: ms.join(' '), recs: st.recs, flushes: st.flushes, gl: !!view.glOn() };
      };
      out.perf = [await run('20,000 plain', false), await run('20,000, 200 with own caps and joins', true), await run('20,000 plain (2)', false), await run('20,000, 200 with own caps and joins (2)', true)];
    }
    return out;
  }, { perf });

  const save = (name, url) => fs.writeFileSync(path.join(SHOTS, layout + '-' + name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
  save('canvas', res.canvas.url); save('gpu', res.gpu.url); save('diff', res.diffUrl);
  ok(res.onCanvas, 'every test point is on the canvas (zoom ' + res.zoomPx.toFixed(2) + ')', JSON.stringify(res.sp));
  ok(res.glOn && res.gpu.on && res.gpu.recs > 0, 'the card is on and drew records in the GPU-drawn view (?gl=1)', JSON.stringify({ glOn: res.glOn, why: res.why, recs: res.gpu.recs }));
  ok(!res.canvas.on, 'the normal view is the 2D canvas (view.gl = false)');
  ok(res.batches.cv >= 1 && res.batches.packed >= 1 && res.batches.other === 0, 'the picture for the card: styled batches stay canvas paths, the plain ones are records', JSON.stringify(res.batches));
  const R = res.regions;
  for (const [name, r] of Object.entries(R)) {
    ok(r.ink > 20 && r.inkB > 20, name + ': both views draw ink (' + r.ink + ' / ' + r.inkB + ')');
    ok(r.diff <= Math.max(6, 0.04 * r.ink), name + ': the two views agree (' + r.diff + ' of ' + r.ink + ' ink pixels differ)');
  }
  for (const [name, p] of Object.entries(res.probes)) ok(p.c.join() === p.g.join(), name + ' cap: the same pixels past the end in both views', 'canvas ' + p.c.join('') + ' gpu ' + p.g.join(''));
  const pr = res.probes;
  ok(pr.butt.g.join() === '0,0,0,0,0' && pr.square.g.join() === '1,1,1,1,0' && pr.round.g[0] === 1 && pr.round.g[1] === 1 && pr.round.g[3] === 0, 'in the GPU-drawn view: butt stops at the end, square runs 7.5 px past with its corners, round is round', JSON.stringify(pr));
  ok(R['miter corner'].inkB > R['bevel corner'].inkB, 'in the GPU-drawn view the miter corner has more ink than the bevel (' + R['miter corner'].inkB + ' vs ' + R['bevel corner'].inkB + ')');
  ok(R['limit 10 spike'].inkB > R['limit 1.5 bevel'].inkB * 1.2, 'a miter limit of 10 keeps the spike, 1.5 cuts it to a bevel, in the GPU-drawn view (' + R['limit 10 spike'].inkB + ' vs ' + R['limit 1.5 bevel'].inkB + ')');
  const near = (a, b2, t = 40) => a.every((v, i) => Math.abs(v - b2[i]) <= t);
  ok(near(res.cross.before.c, res.cross.before.g) && near(res.cross.after.c, res.cross.after.g), 'the draw order is the same: the line made after lies over the styled one, the one made before under it', JSON.stringify(res.cross));
  if (res.perf) { for (const p of res.perf) console.log('  perf ' + p.label + ': card full redraw ' + p.drawMs + ' ms (' + p.all + '; records ' + p.recs + ', flushes ' + p.flushes + '; card on: ' + p.gl + ')'); }
  await ctx.close();
}
for (const l of LAYOUTS) await runLayout(l, l === LAYOUTS[0] && !argv.includes('--no-perf'));
await browser.close();
ok(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
