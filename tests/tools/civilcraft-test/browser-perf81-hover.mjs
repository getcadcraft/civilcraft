#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
// gpu-with: testfiles/generated/scale11/survey-500k.civilcraft.json
/**
 * browser-perf81-hover.mjs — PERF.81 step 1 (s-2887: lag while moving the pointer over a big survey), in the real /lab page.
 * Opens a survey project through the page's own file input, fits it, then:
 *   hover  times the plan's own pointermove handler (dispatched in the page, Select tool, so it looks for the point under the
 *          pointer on every move) over 300 moves, with the point grid (point-grid.js) and, with --before, with the old full walk
 *          (pick-ui.js served with the grid branch turned off);
 *   click  clicks a known survey point and checks that it is the one selected (Properties shows its name).
 *   VPS:   flock tmp/pf11-browser.lock nice -n 10 node tools/civilcraft-test/browser-perf81-hover.mjs [--file <path>] [--before]
 * Ends with "N passed, M failed".
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const REPO_ROOT = new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const FILE = arg('--file') || (process.env.CC_GPU_REMOTE === '1' ? REPO_ROOT + 'testfiles/generated/scale11/survey-500k.civilcraft.json' : '/var/www/CADCRAFT/testfiles/generated/civil/survey-500k.civilcraft.json');
const BEFORE = process.argv.includes('--before');
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };

const browser = await launch({ args: ['--js-flags=--max-old-space-size=8000'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); } catch { /* */ } });
  if (BEFORE) await ctx.route('**/assets/apps/civilcraft/dev/pick-ui.js*', async (r) => {
    const resp = await r.fetch(), body = (await resp.text()).replace('if (T.count >= POINT_GRID_FROM) {', 'if (false) {');
    await r.fulfill({ response: resp, body });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(BASE + '/lab/civilcraft', { waitUntil: 'networkidle', timeout: 180000 });
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 120000 });
  const t0 = Date.now();
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => !!performance.getEntriesByName('cv-open:shown').length, null, { timeout: 600000 });
  await page.waitForTimeout(3000);
  const n = await page.evaluate(() => window.civilcraft.project.pointTable.count);
  console.log(`${FILE.split('/').pop()}: ${n.toLocaleString('en-US')} points, open ${Math.round((Date.now() - t0) / 1000)} s${BEFORE ? '  (BEFORE: full walk)' : ''}`);
  await page.evaluate(() => { window.civilcraft.setTool('select'); window.civilcraft.view.fit?.(window.civilcraft.project.bounds?.() || undefined); });
  await page.waitForTimeout(1000);

  // hover: the plan's own handler, dispatched synchronously, timed per move
  const r = await page.evaluate(() => {
    const v = window.civilcraft.view, box = v.base?.getBoundingClientRect?.() || document.querySelector('canvas').getBoundingClientRect();
    const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ms = [];
    for (let i = 0; i < 330; i++) {
      const x = box.left + 20 + rnd() * (box.width - 40), y = box.top + 20 + rnd() * (box.height - 40);
      const t = performance.now();
      target.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse', pointerId: 1 }));
      ms.push(performance.now() - t);
    }
    const m = ms.slice(30).sort((a, b) => a - b);   // the first moves build the grid (once per points version)
    return { first: ms[0], median: m[m.length >> 1], p95: m[Math.floor(m.length * 0.95)], max: m[m.length - 1], target: target.tagName + '.' + target.className };
  });
  console.log(`hover over ${n.toLocaleString('en-US')} points: median ${r.median.toFixed(2)} ms, 95th ${r.p95.toFixed(2)} ms, slowest ${r.max.toFixed(2)} ms a move; first move ${r.first.toFixed(1)} ms (target ${r.target})`);
  check(r.median < 16, `a pointer move is handled inside one frame (median ${r.median.toFixed(2)} ms < 16 ms)`);

  // click: a known point is the one picked
  const pt = await page.evaluate(() => {
    const c = window.civilcraft, T = c.project.pointTable, v = c.view, b = T.blocks[0], k = Math.min(b.n - 1, 777);
    const p = T.rowGet(b, k);
    v.cx = p.x; v.cy = p.y; v.zoom = Math.max(v.zoom, 40); v.invalidate?.(true);
    const s = v.toScreen(p.x, p.y), box = v.base?.getBoundingClientRect?.() || document.querySelector('canvas').getBoundingClientRect();
    return { n: p.n, x: box.left + s.x, y: box.top + s.y };
  });
  await page.waitForTimeout(500);
  await page.mouse.move(pt.x + 1, pt.y + 1);
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(800);
  const head = await page.evaluate(() => document.querySelector('[data-props-h]')?.textContent || '');
  check(new RegExp('\\b' + pt.n + '\\b').test(head), `a click on survey point ${pt.n} selects it (Properties: "${head.trim()}")`);
  check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { fail++; console.log('FAIL ' + (e.stack || e).toString().slice(0, 600)); }
finally { await browser.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
