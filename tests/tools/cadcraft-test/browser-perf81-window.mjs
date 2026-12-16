#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 600
/**
 * browser-perf81-window.mjs — PERF.81 step 1, CadCraft: window and crossing selection (view.pickWindow) now looks in the
 * drawing's grid (nearEntities) instead of walking every object. In the real /lab page: draws N lines, circles and a few
 * long lines across the whole drawing, then for 200 random windows compares pickWindow (window and crossing) with the
 * old full walk (the same tests over doc.entities), and times both.
 *   VPS:  flock tmp/pf11-browser.lock nice -n 10 node tools/cadcraft-test/browser-perf81-window.mjs [--n 100000]
 * Ends with "N passed, M failed".
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const N = Number(arg('--n') || 100000);
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const browser = await launch({});
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.cadcraft?.view && window.cadcraft?.doc, null, { timeout: 120000 });
  const r = await page.evaluate((N) => {
    const { doc, view } = window.cadcraft;
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    doc.change('perf81', () => {
      for (let i = 0; i < N; i++) {
        const x = rnd() * 10000, y = rnd() * 6000;
        if (i % 5 === 0) doc.add({ type: 'circle', cx: x, cy: y, r: 1 + rnd() * 20 });
        else doc.add({ type: 'line', x1: x, y1: y, x2: x + (rnd() - 0.5) * 60, y2: y + (rnd() - 0.5) * 60 });
      }
      for (let i = 0; i < 20; i++) doc.add({ type: 'line', x1: 0, y1: rnd() * 6000, x2: 10000, y2: rnd() * 6000 });   // long lines: "loose" in the grid
    });
    view.fit();
    // the old walk: pickWindow's own tests over every object
    const old = (w, crossing) => {
      const C = view.ensureCache().bounds, out = [], frz = view.enteredFrozen();
      for (const e of doc.entities.values()) {
        if (!view.orsPickable(e, false) || view.hiddenHere(e, frz)) continue;
        const b = C.get(e.id);
        if (!b || (b.maxX < w.minX || b.minX > w.maxX || b.maxY < w.minY || b.minY > w.maxY)) continue;
        out.push(e.id);
      }
      return out;
    };
    view.pickWindow({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, true);   // builds the cache and the grid once
    let same = 0, cases = 0, tNew = 0, tOld = 0, picked = 0;
    for (let i = 0; i < 200; i++) {
      const cx = rnd() * 10000, cy = rnd() * 6000, hw = 5 + rnd() * (i % 10 === 0 ? 3000 : 300), hh = 5 + rnd() * 200;
      const w = { minX: cx - hw, minY: cy - hh, maxX: cx + hw, maxY: cy + hh }, crossing = i % 2 === 0;
      let t = performance.now(); const a = view.pickWindow(w, crossing); tNew += performance.now() - t;
      t = performance.now(); const pre = old(w, crossing); tOld += performance.now() - t;
      // same answer: the full walk's box survivors, run through the same exact test, in the same set
      const exact = new Set(view.pickWindow.call({ ...view, nearEntities: () => pre.map((id) => doc.entities.get(id)), ensureCache: () => view.ensureCache(), orsPickable: (e, s) => view.orsPickable(e, s), hiddenHere: (e, f) => view.hiddenHere(e, f), enteredFrozen: () => view.enteredFrozen(), doc }, w, crossing));
      cases++; picked += a.length;
      if (a.length === exact.size && a.every((id) => exact.has(id))) same++;
    }
    return { n: doc.entities.size, same, cases, picked, newMs: tNew / cases, oldMs: tOld / cases };
  }, N);
  console.log(`${r.n.toLocaleString('en-US')} objects, ${r.cases} windows (${r.picked.toLocaleString('en-US')} objects picked in all)`);
  console.log(`window selection: grid ${r.newMs.toFixed(2)} ms (box test and exact test), full walk ${r.oldMs.toFixed(2)} ms (box test only) a window`);
  check(r.same === r.cases, `the same objects as the full walk in ${r.same} of ${r.cases} windows`);
  check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 600)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
