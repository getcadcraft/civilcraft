#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 600
/**
 * browser-perf81-snap.mjs — PERF.81 step 4, DetailCraft: the snap a placing tool and a part drag run on EVERY pointer move.
 * nearestNode projected every grid node with toScreen (a new vector and a canvas-rectangle layout read each), and snapOffset
 * projected every node again for every dragged point. Now one rectangle read per move (view.screenFn) and one projection
 * per node per move. In the real /lab page: opens a big model, then compares
 *   - nearestNode (new) with the old loop (the same code over view.toScreen) at 300 pointer positions: same node every time;
 *   - snapOffset (new, from the page's own transform.js) with a copy of the old function: same offset / node / point;
 * and times both.
 *   VPS:  flock tmp/pf11-browser.lock nice -n 10 node tools/detailcraft-test/browser-perf81-snap.mjs [--file grid24x12x5]
 * Ends with "N passed, M failed".
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const name = arg('--file') || 'grid24x12x5';
const file = `/var/www/CADCRAFT/testfiles/generated/detail/${name}.detailcraft.json`;
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); } catch { /* */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(BASE + '/lab/detailcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.detailcraft?.view?.renderer, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => (window.detailcraft?.model?.state?.members?.length || 0) > 50 && window.detailcraft.view.nodeList?.length > 50, null, { timeout: 400000 });
  await page.waitForTimeout(4000);
  const r = await page.evaluate(async () => {
    const v = window.detailcraft.view, c = v.canvas, SNAP_PX = 18;   // the app's own SNAP_PX
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/detailcraft\/dev\/transform\.js/.test(n));
    const { snapOffset } = await import(url);
    const nodes = v.activeNodes();
    const out = { nodes: nodes.length };
    const median = (a) => { a = a.slice().sort((x, y) => x - y); return +a[a.length >> 1].toFixed(3); };
    // the old nearestNode, as it was
    const oldNearest = (px, py) => { let best = null, bd = SNAP_PX; for (const n of v.activeNodes()) { const s = v.toScreen(n.p); if (s.behind) continue; const d = Math.hypot(s.x - px, s.y - py); if (d < bd) { bd = d; best = n; } } return best; };
    const oldSnap = (raw, points, nodes, project, { mask = [1, 1, 1], px = 18, step = 10 } = {}) => {
      const clean = (n) => (Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : Math.round(n * 1e6) / 1e6); let best = null;
      for (const p of points) {
        const q = [p[0] + raw[0], p[1] + raw[1], p[2] + raw[2]], sq = project(q); if (sq.behind) continue;
        for (const n of nodes) {
          const d = [n[0] - p[0], n[1] - p[1], n[2] - p[2]];
          if (d.some((x, i) => !mask[i] && Math.abs(x) > 0.5)) continue;
          const sn = project(n); if (sn.behind) continue;
          const k = Math.hypot(sn.x - sq.x, sn.y - sq.y);
          if (k <= px && (!best || k < best.k)) best = { k, d, n, p };
        }
      }
      return best ? { offset: best.d.map((x, i) => (mask[i] ? clean(x) : 0)), node: best.n, point: best.p } : { offset: raw.map((x, i) => (mask[i] ? clean(Math.round(x / step) * step) : 0)), node: null, point: null };
    };
    // pointer moves
    const pts = []; for (let i = 0; i < 300; i++) pts.push([c.clientWidth * (0.05 + 0.9 * ((i * 37) % 100) / 100), c.clientHeight * (0.05 + 0.9 * ((i * 53) % 100) / 100)]);
    const tOld = [], tNew = []; let same = 0, found = 0;
    for (const [x, y] of pts) {
      let t = performance.now(); const a = oldNearest(x, y); tOld.push(performance.now() - t);
      t = performance.now(); const b = v.nearestNode(x, y); tNew.push(performance.now() - t);
      if ((a && a.p.join()) === (b && b.p.join())) same++;
      if (a) found++;
    }
    Object.assign(out, { moves: pts.length, nearestSame: same, nearestFound: found, nearestOld: median(tOld), nearestNew: median(tNew) });
    // a drag of 60 parts' points: raw offsets around one grid node
    const pp = nodes.slice(0, 60).map((n) => n.p), npos = nodes.map((n) => n.p);
    const dOld = [], dNew = []; let dsame = 0, dhit = 0, dn = 0;
    for (let i = 0; i < 40; i++) {
      const raw = [(i % 8) * 700 - 1500, ((i * 3) % 7) * 650 - 1200, 0];
      let t = performance.now(); const a = oldSnap(raw, pp, npos, (p) => v.toScreen(p), { mask: [1, 1, 0], px: SNAP_PX }); dOld.push(performance.now() - t);
      t = performance.now(); const b = snapOffset(raw, pp, npos, v.screenFn(), { mask: [1, 1, 0], px: SNAP_PX }); dNew.push(performance.now() - t);
      dn++; if (JSON.stringify([a.offset, a.node, a.point]) === JSON.stringify([b.offset, b.node, b.point])) dsame++;
      if (a.node) dhit++;
    }
    Object.assign(out, { drags: dn, dragSame: dsame, dragSnapped: dhit, dragOld: median(dOld), dragNew: median(dNew) });
    return out;
  });
  console.log(JSON.stringify(r));
  check(r.nodes > 100, `a real grid is there (${r.nodes} nodes)`);
  check(r.nearestFound > 20, `the pointer grid is near nodes (${r.nearestFound} of ${r.moves})`);
  check(r.nearestSame === r.moves, `nearestNode: same node at ${r.nearestSame} of ${r.moves} pointer moves`);
  check(r.nearestNew * 2 < r.nearestOld, `nearestNode median ${r.nearestOld} ms before, ${r.nearestNew} ms after (at least 2 times faster)`);
  check(r.dragSnapped > 3, `the drag cases reach nodes (${r.dragSnapped} of ${r.drags})`);
  check(r.dragSame === r.drags, `snapOffset: same offset, node and point in ${r.dragSame} of ${r.drags} drags`);
  check(r.dragNew * 2 < r.dragOld, `snapOffset median ${r.dragOld} ms before, ${r.dragNew} ms after (at least 2 times faster)`);
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
