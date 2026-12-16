#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw832-look.mjs — /lab/cadcraft: the standard look of the overlay (hover, selection, grips) on a light and a dark
 * background, as pixel hashes, and what a pointer over a hatch picks. Run before and after a change to the overlay drawing
 * and compare the "LOOK" lines. PNGs of the overlay go to tmp/shots/mw832-look.
 *   tools/gpu-remote/run.sh --session mw832-look --lab -- tools/cadcraft-test/browser-mw832-look.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
const SHOTS = path.resolve('tmp/shots/mw832-look');
fs.mkdirSync(SHOTS, { recursive: true });
setTimeout(() => { console.log('watchdog'); process.exit(2); }, 200000).unref?.();
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror ' + e.message));
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log('  on ' + await machine(page));
  const ids = await page.evaluate(() => {
    const { doc, view } = window.cadcraft;
    const add = (e) => doc.add({ layer: '0', color: null, ...e }).id;
    let ids;
    doc.change('test objects', () => { ids = {
      line: add({ type: 'line', x1: -100, y1: 35, x2: 100, y2: 35 }),
      circle: add({ type: 'circle', cx: -60, cy: -10, r: 30 }),
      pattern: add({ type: 'hatch', loops: [[0, -40, 60, -40, 60, 20, 0, 20]], pattern: 'ANSI31', pscale: 3, pangle: 0, solid: false }),
      solid: add({ type: 'hatch', loops: [[80, -40, 120, -40, 120, 20, 80, 20]], solid: true }),
    }; });
    view.cx = 0; view.cy = 0; view.zoom = 4; view.invalidate(true);
    return ids;
  });
  await page.waitForTimeout(1200);
  const picks = await page.evaluate(() => {
    const v = window.cadcraft.view, at = (x, y) => v.pick({ x, y });
    return { patternOffLines: [], between: Array.from({ length: 24 }, (_, i) => at(20 + i * 0.5, -10)), boundary: at(30, 20), solidInside: at(100, -10) };
  });
  console.log('PICK ' + JSON.stringify({ ids, betweenMisses: picks.between.filter((x) => x === null).length, betweenHits: picks.between.filter((x) => x === ids.pattern).length, boundary: picks.boundary, solidInside: picks.solidInside }));
  for (const bg of ['#ffffff', '#1d232b']) {
    await page.evaluate((b) => { const v = window.cadcraft.view; v.setModelBg(b); v.cx = 0; v.cy = 0; v.zoom = 4; v.invalidate(true); }, bg);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(1200);
    for (const [name, hover, sel, hot] of [['hover-line', 'line', null], ['hover-pattern', 'pattern', null], ['hover-solid', 'solid', null], ['sel-circle', null, 'circle'], ['sel-circle-picked', null, 'circle', 1], ['sel-hatch', null, 'pattern'], ['sel-line', null, 'line']]) {
      const r = await page.evaluate(async ([hover, sel, hot]) => {
        const { view, host } = window.cadcraft;
        host.setSelection(new Set(sel ? [sel] : []));
        const paint = () => { Object.assign(view.state, { hover, cursor: null, snap: null, box: null, preview: [], hotGrip: hot != null ? view.state.grips[hot] : null }); view.movedAt = 0; view.renderOver(); };
        await new Promise((r) => setTimeout(r, 500));
        paint();
        const c = view.over, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let h = 2166136261, n = 0;
        for (let i = 0; i < d.length; i++) { h = Math.imul(h ^ d[i], 16777619) >>> 0; if (i % 4 === 3 && d[i]) n++; }
        return { hash: h.toString(16), painted: n, size: c.width + 'x' + c.height, png: c.toDataURL() };
      }, [hover ? ids[hover] : null, sel ? ids[sel] : null, hot ?? null]);
      console.log(`LOOK ${bg} ${name} ${r.hash} ${r.painted} ${r.size}`);
      fs.writeFileSync(path.join(SHOTS, `${bg.slice(1)}-${name}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
      await page.screenshot({ path: path.join(SHOTS, `page-${bg.slice(1)}-${name}.png`) });
    }
  }
} finally { await browser.close(); }
