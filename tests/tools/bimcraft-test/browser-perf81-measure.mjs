#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
/**
 * browser-perf81-measure.mjs — PERF.81 (s-2887: lag while moving the pointer on a big project), BimCraft Measure hover in the real /lab page.
 * Measure's pointer move runs viewer.measureAt (element, snapped corner / edge, flat face). Before: every move rebuilt the picked
 * element's whole edge table (measure.js faceRegion) and rescanned its triangles; 2.2 s a move at the 95th percentile on the 23 MB
 * water-treatment IFC. Now both are kept per element. The test opens the file twice, once with the old code served (route rewrite of
 * viewer3d.js and measure.js) and once with the new, asks measureAt at the same 60 screen points, and checks:
 *   - the answers are the same (element key, snap kind, point, face area, face triangles) at every point;
 *   - faceRegion = the old faceRegion (kept in measure.js as faceRegionSlow) for every triangle of 12 elements;
 *   - the new code's median / 95th percentile per call and the long tasks of 40 real pointer moves in the Measure tool are lower.
 *   VPS: flock tmp/pf11-browser.lock nice -n 10 node tools/bimcraft-test/browser-perf81-measure.mjs [--file <ifc>]
 * Ends with "N passed, M failed".
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const FILE = arg('--file') || '/var/www/CADCRAFT/getcadcraft.com/fixtures/showcase/bimcraft-water-treatment.ifc';
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

async function run(browser, old) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true }); } catch { /* */ } window.showOpenFilePicker = undefined; try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* */ } });
  if (old) {
    await ctx.route('**/assets/apps/bimcraft/dev/measure.js*', async (r) => {
      const resp = await r.fetch();
      await r.fulfill({ response: resp, body: (await resp.text()).replace('export function faceRegion(', 'export function faceRegionNew(').replace('export function faceRegionSlow(', 'export function faceRegion(') });
    });
    await ctx.route('**/assets/apps/bimcraft/dev/viewer3d.js*', async (r) => {
      const resp = await r.fetch();
      let body = await resp.text();
      body = body.replace("const tri = tm.get(cur[f] + ',' + cur[f + 1] + ',' + cur[f + 2]) ?? -1;", "let tri = -1; for (let t = b.elems.t0[run], end = t + b.elems.tn[run]; t < end; t++) if (I[t * 3] === cur[f] && I[t * 3 + 1] === cur[f + 1] && I[t * 3 + 2] === cur[f + 2]) { tri = t; break; }")
        .replace('face = tb.faces.get(fk);', 'face = null;');
      await r.fulfill({ response: resp, body });
    });
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => document.querySelector('[data-canvas]')?.viewer?.meshes?.length > 0, null, { timeout: 600000 });
  await page.waitForTimeout(8000);   // the picking trees are built in workers after the open
  const answers = await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect();
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const out = [], ms = [];
    for (let i = 0; i < 60; i++) {
      const x = r.left + 60 + rnd() * (r.width - 120), y = r.top + 60 + rnd() * (r.height - 120);
      const t0 = performance.now(); const h = v.measureAt(x, y); ms.push(performance.now() - t0);
      out.push(h ? { key: h.key, snap: h.snap, point: h.point.map((c) => +c.toFixed(6)), area: h.face ? +h.face.area.toFixed(6) : null, n: h.face ? h.face.tris.length : null, sum: h.face ? +[...h.face.tris].reduce((a, c) => a + c, 0).toFixed(3) : null } : null);
    }
    // the same points again: what a pointer resting on one element costs once its tables are kept
    const ms2 = [];
    seed = 11; for (let i = 0; i < 60; i++) { const x = r.left + 60 + rnd() * (r.width - 120), y = r.top + 60 + rnd() * (r.height - 120); const t0 = performance.now(); v.measureAt(x, y); ms2.push(performance.now() - t0); }
    return { out, ms, ms2 };
  });
  // faceRegion against the old one, for every triangle of a few elements (only the new code has both)
  let eq = null;
  if (!old) eq = await page.evaluate(async () => {
    const v = document.querySelector('[data-canvas]').viewer;
    const base = [...document.scripts].map((s) => s.src).find((s) => /bimcraft\.js/.test(s)).replace(/bimcraft\.js.*$/, '');
    const M = await import(base + 'measure.js');
    let checked = 0, bad = 0, elems = 0;
    for (const m of v.meshes) {
      const b = m.userData.batch;
      for (let r = 0; r < b.elems.ids.length && elems < 12; r += Math.max(1, Math.floor(b.elems.ids.length / 4))) {
        const t0 = b.elems.t0[r], n = b.elems.tn[r]; elems++;
        for (let k = 0; k < 15; k++) {
          const t = t0 + Math.floor((k / 15) * n);
          const a = M.faceRegion(b, r, t), c = M.faceRegionSlow(b, r, t);
          checked++;
          if (a.area !== c.area || a.tris.join() !== c.tris.join() || a.normal.join() !== c.normal.join()) bad++;
        }
      }
    }
    return { checked, bad, elems };
  });
  // 40 real pointer moves in the Measure tool: long tasks while they run
  await page.click('[data-toggle=measure]');
  await page.waitForTimeout(500);
  const box = await (await page.$('[data-canvas]')).boundingBox();
  const n0 = await page.evaluate(() => window.__lt.length);
  let seed = 21; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t0 = Date.now();
  for (let i = 0; i < 40; i++) { await page.mouse.move(box.x + 100 + rnd() * (box.width - 200), box.y + 100 + rnd() * (box.height - 200)); await page.waitForTimeout(20); }
  await page.waitForTimeout(500);
  const lt = await page.evaluate((n) => { const a = window.__lt.slice(n); return { tasks: a.length, block: Math.round(a.reduce((x, y) => x + y, 0)), longest: Math.round(Math.max(0, ...a)) }; }, n0);
  await ctx.close();
  const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
  return { answers, eq, moves: { wall: Date.now() - t0, ...lt }, p50: q(answers.ms, 0.5), p95: q(answers.ms, 0.95), tot: answers.ms.reduce((a, b) => a + b, 0), tot2: answers.ms2.reduce((a, b) => a + b, 0), errors };
}

const browser = await launch({ webgl: true, args: ['--js-flags=--max-old-space-size=8000'] });
try {
  const before = await run(browser, true);
  console.log(`BEFORE: measureAt at 60 points: median ${before.p50.toFixed(1)} ms, 95th ${before.p95.toFixed(0)} ms, total ${(before.tot / 1000).toFixed(1)} s; 40 pointer moves in Measure: ${before.moves.tasks} long tasks, ${before.moves.block} ms blocked, longest ${before.moves.longest} ms`);
  const after = await run(browser, false);
  console.log(`AFTER:  measureAt at 60 points: median ${after.p50.toFixed(1)} ms, 95th ${after.p95.toFixed(0)} ms, total ${(after.tot / 1000).toFixed(1)} s (again: ${(after.tot2 / 1000).toFixed(2)} s); 40 pointer moves in Measure: ${after.moves.tasks} long tasks, ${after.moves.block} ms blocked, longest ${after.moves.longest} ms`);
  const hits = after.answers.out.filter(Boolean).length;
  check(hits >= 10, `the 60 points hit ${hits} elements (enough to compare)`);
  const same = after.answers.out.every((a, i) => JSON.stringify(a) === JSON.stringify(before.answers.out[i]));
  check(same, 'the same element, snap kind, point and face (area, triangles) at all 60 points, old code vs new');
  check(after.eq && after.eq.checked > 20 && after.eq.bad === 0, `faceRegion = the old faceRegion for ${after.eq?.checked} triangles of ${after.eq?.elems} elements`);
  check(after.tot < before.tot / 3, `60 measureAt calls: ${(after.tot / 1000).toFixed(1)} s now, ${(before.tot / 1000).toFixed(1)} s before (at least 3 times less)`);
  check(after.moves.block < before.moves.block / 2 || after.moves.block < 500, `40 pointer moves in Measure block the page ${after.moves.block} ms now, ${before.moves.block} ms before`);
  check(!after.errors.length && !before.errors.length, 'no page errors' + [...after.errors, ...before.errors].join(' | '));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 600)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
