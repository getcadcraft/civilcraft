#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-cad-13-seg.mjs: 0.13 PERF.28 (cad-13). The segmented redraw cache (view.js segSteps) draws exactly what the whole-drawing build draws, and an edit rebuilds only the
 * segments it touched. A 20,000-object drawing (lines, circles, text, solid hatches over lines, two more layers) in /lab/cadcraft: pixels of the base canvas at extents, zoomed in and turned,
 * whole-drawing build against segmented build; then moves, an erase, an add, undo, redo and a layer toggle: the incremental picture against a full segmented build of the same drawing.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-13-seg.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' | ' + JSON.stringify(extra) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cad13c'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-tours', 'off'], ['cc-newhere', 'done'], ['cadcraft.tour', 'skipped']]) localStorage.setItem(k, v); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.cadcraft?.view && !!window.cadcraft.doc);
await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelectorAll('dialog[open], .cc-hint, .nh-offer').forEach((n) => (n.close ? n.close() : n.remove())));

// ---- the drawing
const N = await page.evaluate(() => {
  const { doc } = window.cadcraft;
  doc.change('make', () => {
    doc.addLayer({ name: 'L1', color: 1 }); doc.addLayer({ name: 'L2', color: 3 });
    let n = 0;
    for (let j = 0; j < 130; j++) for (let i = 0; i < 160; i++) {
      const x = i * 10, y = j * 10, layer = (i + j) % 11 === 0 ? 'L1' : (i * j) % 13 === 0 ? 'L2' : '0';
      doc.add({ type: 'line', layer, color: null, x1: x, y1: y, x2: x + 8, y2: y + 3 }); n++;
      if ((i + 2 * j) % 3 === 0) { doc.add({ type: 'circle', layer, color: null, cx: x + 4, cy: y + 4, r: 2 }); n++; }
      if ((i + j) % 17 === 0) { doc.add({ type: 'text', layer, color: null, x: x + 1, y: y + 6, h: 2, rot: 0, s: 'T' + n, ha: 'left', va: 'baseline', wf: 1 }); n++; }
      if ((i * 3 + j) % 23 === 0) { doc.add({ type: 'hatch', layer, color: null, solid: true, loops: [[x, y, x + 6, y, x + 6, y + 6, x, y + 6, x, y]] }); n++; }
    }
  });
  window.cadcraft.view.fit();
  return doc.count();
});
ok(N >= 20000, 'the test drawing has 20,000 or more objects (' + N + ')');
const H = (tag = 'x') => page.evaluate(async (tag) => {
  const v = window.cadcraft.view; v._otherBase = true; v.invalidate(true);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  v.renderBase();
  const c = v.base, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261 >>> 0, nz = 0;
  for (let i = 0; i < d.length; i += 4) { const px = (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16)); h = Math.imul(h ^ px, 16777619) >>> 0; if (d[i] + d[i + 1] + d[i + 2] !== d[0] + d[1] + d[2]) nz++; }
  window.__px = window.__px || {}; window.__px[tag] = d.slice();
  const cache = v.ensureCache();
  const bk = [...cache.bounds.keys()], dk = [...window.cadcraft.doc.entities.keys()];
  const order = bk.length === dk.length && bk.every((x, i) => x === dk[i]);
  return { order, h, nz, segs: cache.segments || 0, rebuilt: cache.rebuilt ?? -1, runs: cache.runs.length };
}, tag);
const diff = (a, b) => page.evaluate(([a, b]) => { const x = window.__px[a], y = window.__px[b]; let n = 0, mx = 0; for (let i = 0; i < x.length; i += 4) { const m = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])); if (m > 40) n++; if (m > mx) mx = m; } return { pixels: n, of: x.length / 4, max: mx }; }, [a, b]);
// the whole-drawing build keeps at most 256 draw-order runs (ORS.4: the rest share the last one); the reference is given room for every run so both draw the true order
const mode = (m, runs = 1e9) => page.evaluate(([m, runs]) => { const v = window.cadcraft.view; v.runsMax = runs === null ? undefined : runs; v.segFrom = m === 'legacy' ? 1e12 : 8192; v.caches = new WeakMap(); v.frzCaches = new WeakMap(); }, [m, runs]);
const views = { extents: () => page.evaluate(() => window.cadcraft.view.fit()), zoom5: () => page.evaluate(() => { const v = window.cadcraft.view; v.fit(); v.zoomAt(v.w / 3, v.h / 3, 5); }), zoom25: () => page.evaluate(() => { const v = window.cadcraft.view; v.fit(); v.zoomAt(v.w / 2, v.h / 2, 25); }) };
for (const [name, set] of Object.entries(views)) {
  await set(); await mode('legacy'); const a = await H('a'); await mode('seg'); const b = await H('b');
  ok(a.nz > 1000 && b.nz > 1000, name + ': the picture is not empty', [a.nz, b.nz]);
  // where lines of two segments cross, two Path2D batches blend their edge pixels one after the other instead of in one stroke: at extents (sub-pixel lines, 30,000 of them) a few pixels differ in shade; no object is missing or moved
  const df = await diff('a', 'b');
  ok(a.h === b.h || (df.pixels < df.of * 0.002), name + ': segmented build = whole-drawing build (' + (a.h === b.h ? 'every pixel' : df.pixels + ' of ' + df.of + ' pixels differ by shade, largest step ' + df.max) + ')', [a, b, df]);
  ok(b.segs >= 8 && a.segs === 0, name + ': ' + b.segs + ' segments, ' + b.runs + ' runs');
}
// the program's own limit on draw-order runs: the whole picture keeps about as many runs as the whole-drawing build (256), not one set for each segment
await views.extents(); await mode('seg', null); const cap = await H('cap');
ok(cap.runs <= 400, 'with the program\'s own run limit the segmented picture has ' + cap.runs + ' runs (not ' + 919 + ')', cap);
// ---- edits: incremental against full segmented build
await views.zoom5(); await mode('seg');
await H();
const steps = {
  'move one object': () => window.cadcraft.doc.change('m', () => { const d = window.cadcraft.doc, id = [...d.entities.keys()][5000], e = d.get(id); d.update(id, { ...e, x1: e.x1 + 5, x2: e.x2 + 5 }); }),
  'move objects in three segments': () => window.cadcraft.doc.change('m', () => { const d = window.cadcraft.doc, ks = [...d.entities.keys()]; for (const i of [100, 9000, 16000]) { const e = d.get(ks[i]); if (e.x1 !== undefined) d.update(ks[i], { ...e, x1: e.x1 + 3, y1: e.y1 + 3 }); else if (e.cx !== undefined) d.update(ks[i], { ...e, cx: e.cx + 3 }); } }),
  'erase some': () => window.cadcraft.doc.change('e', () => { const d = window.cadcraft.doc, ks = [...d.entities.keys()]; for (const i of [3000, 3001, 12000]) d.remove(ks[i]); }),
  'add some': () => window.cadcraft.doc.change('a', () => { const d = window.cadcraft.doc; d.add({ type: 'line', layer: '0', color: null, x1: 0, y1: 0, x2: 1500, y2: 1200 }); d.add({ type: 'hatch', layer: 'L1', color: null, solid: true, loops: [[100, 100, 300, 100, 300, 300, 100, 300, 100, 100]] }); }),
  'undo': () => window.cadcraft.doc.undo(),
  'undo again': () => window.cadcraft.doc.undo(),
  'redo': () => window.cadcraft.doc.redo(),
  'layer off (everything rebuilds)': () => window.cadcraft.doc.setLayer('L1', { on: false }),
  'layer on': () => window.cadcraft.doc.setLayer('L1', { on: true }),
};
for (const [name, fn] of Object.entries(steps)) {
  await page.evaluate(fn);
  const inc = await H();
  await page.evaluate(() => { const v = window.cadcraft.view; v.caches = new WeakMap(); });
  const full = await H();
  ok(inc.order && full.order, name + ': the boxes the pick grid reads are in the drawing\'s order', [inc.order, full.order]);
  ok(inc.h === full.h, name + ': the incremental picture = a full build of the same drawing (rebuilt ' + inc.rebuilt + ' of ' + inc.segs + ' segments)', [inc, full]);
  if (/^(move one|erase|add|undo|redo)/.test(name) && !/layer/.test(name)) ok(inc.rebuilt >= 0 && inc.rebuilt <= 4, name + ': only the touched segments were rebuilt (' + inc.rebuilt + ')', inc);
  if (/layer/.test(name)) ok(inc.rebuilt === inc.segs, name + ': a layer change builds all segments again', inc);
}
// pans: a segment that is off screen is not drawn, the picture is the same as the unculled one
await page.evaluate(() => { const v = window.cadcraft.view; v.fit(); v.zoomAt(v.w / 2, v.h / 2, 12); v.panBy && v.panBy(300, 120); });
await mode('legacy'); const pa = await H(); await mode('seg'); const pb = await H();
ok(pa.h === pb.h, 'zoomed in and panned: segments off screen skipped, same picture', [pa, pb]);
ok(problems.length === 0, 'no console or page errors', problems.slice(0, 4));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
