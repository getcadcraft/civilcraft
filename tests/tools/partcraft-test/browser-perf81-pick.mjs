#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 600
/**
 * browser-perf81-pick.mjs — PERF.81 step 4, PartCraft: hover and click picking (view.pickAt / pickHits) now find the triangle
 * and the edge segment through a box tree (raycast-bvh.js) instead of testing every one. In the real /lab page: opens a
 * big part (plate-30: 900 holes), then for a grid of pointer positions compares pickAt (and the full pickHits list with
 * `all`) between three.js's own walk (the same page, the old raycast put back) and the tree, and times both.
 *   VPS:  flock tmp/pf11-browser.lock nice -n 10 node tools/partcraft-test/browser-perf81-pick.mjs [--file plate-30]
 * Ends with "N passed, M failed".
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const name = arg('--file') || 'plate-30';
const text = fs.readFileSync(`/var/www/CADCRAFT/testfiles/generated/partcraft/${name}.partcraft.json`, 'utf8');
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
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.partcraft?.view?.renderer && window.partcraft.regen, null, { timeout: 120000 });
  await page.evaluate(async (t) => { const pc = window.partcraft; await pc.openText(t, 'x.partcraft.json'); await pc.built(); }, text);
  await page.waitForTimeout(3000);   // the idle build of the trees
  const r = await page.evaluate(() => {
    const v = window.partcraft.view, c = v.canvas.getBoundingClientRect();
    const objs = () => [v.mesh, v.edges, v.pickMesh].filter(Boolean);
    const out = { tris: v.mesh.geometry.attributes.position.count / 3, segs: v.edges.geometry.attributes.position.count / 2, accelerated: objs().every((o) => !!o.__rcbOrig) };
    const pts = [];
    for (let iy = 0; iy < 14; iy++) for (let ix = 0; ix < 24; ix++) pts.push([c.left + c.width * (0.08 + 0.84 * ix / 23), c.top + c.height * (0.08 + 0.84 * iy / 13)]);
    const fast = new Map(); for (const o of objs()) fast.set(o, o.raycast);
    const run = (all) => { const res = [], ms = []; for (const [x, y] of pts) { const t0 = performance.now(); const h = all ? v.pickHits(x, y, { all: true }) : v.pickAt(x, y); ms.push(performance.now() - t0); res.push(JSON.stringify(h)); } ms.sort((a, b) => a - b); return { res, p50: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * .95)], sum: ms.reduce((a, b) => a + b, 0) }; };
    const slow = () => { for (const o of objs()) o.raycast = o.__rcbOrig; }, quick = () => { for (const [o, f] of fast) o.raycast = f; };
    slow(); const oldPick = run(false), oldAll = run(true); quick();
    const newPick = run(false), newAll = run(true);
    out.positions = pts.length;
    out.pickSame = oldPick.res.filter((s, i) => s === newPick.res[i]).length;
    out.allSame = oldAll.res.filter((s, i) => s === newAll.res[i]).length;
    out.hits = oldPick.res.filter((s) => s !== 'null').length;
    out.kinds = [...new Set(oldPick.res.map((s) => (s === 'null' ? 'none' : JSON.parse(s).kind)))];
    const f = (x) => ({ p50: +x.p50.toFixed(2), p95: +x.p95.toFixed(2), sum: +x.sum.toFixed(0) });
    out.old = f(oldPick); out.new = f(newPick); out.oldAll = f(oldAll); out.newAll = f(newAll);
    return out;
  });
  console.log(JSON.stringify(r));
  check(r.accelerated, 'the part, its edges and the pick mesh use the box tree');
  check(r.tris >= 3000, `the part is big enough for the tree (${r.tris} triangles, ${r.segs} edge segments)`);
  check(r.hits > 20, `the pointer grid meets the part (${r.hits} of ${r.positions}: ${r.kinds.join(', ')})`);
  check(r.pickSame === r.positions, `pickAt: same thing picked at ${r.pickSame} of ${r.positions} positions`);
  check(r.allSame === r.positions, `pickHits all: same list at ${r.allSame} of ${r.positions} positions`);
  check(r.new.p50 * 3 < r.old.p50, `pickAt median ${r.old.p50} ms before, ${r.new.p50} ms after (at least 3 times faster)`);
  check(r.newAll.p50 * 3 < r.oldAll.p50, `pickHits all median ${r.oldAll.p50} ms before, ${r.newAll.p50} ms after (at least 3 times faster)`);
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
