#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-fx982-safe-graphics.mjs — FX.982 (Studio on Windows, no separate graphics card: slow pointer over the drawing). In the real /lab CadCraft page:
 *  1. the view names its drawing method (window.ccDrawingMethod: card / canvas / canvas-software / ...), the same word Studio puts in its start-up log;
 *  2. About shows that line and a "Safe graphics" switch;
 *  3. turning the switch on at once makes the plain canvas draw (method canvas-safe, no card), it is kept (localStorage), and turning it off gives the card back where it exists;
 *  4. `?gl=0` in the address does the same without the switch;
 *  5. a line drawn in either method really paints (pixels differ from the empty drawing).
 *   tools/gpu-remote/run.sh --session w3-fx982 --lab --timeout 600 -- tools/cadcraft-test/browser-fx982-safe-graphics.mjs
 */
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const check = (ok, what, x) => { if (ok) pass++; else fail++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok || x === undefined ? '' : ' ' + JSON.stringify(x))); };
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-hw-share', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch { /* */ } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  const open = async (q) => {
    await page.goto(BASE + '/lab/cadcraft' + (q || ''), { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(() => window.cadcraft?.view && window.cadcraft?.doc, null, { timeout: 120000 });
    await page.evaluate(() => { const { doc, view } = window.cadcraft; doc.change('fx982', () => { for (let i = 0; i < 40; i++) doc.add({ type: 'line', x1: i * 10, y1: 0, x2: i * 10 + 80, y2: 300 }); }); view.fit(); view.invalidate?.(true); view.redraw?.(); });
    await page.waitForFunction(() => !!window.ccDrawingMethod, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(800);
  };
  const method = () => page.evaluate(() => window.ccDrawingMethod || null);
  const inked = () => page.evaluate(() => { const cs = [...document.querySelectorAll('canvas')].filter((c) => c.width > 400); let best = 0; for (const c of cs) { try { const g = c.getContext('2d'); if (!g) continue; const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) if (d[i]) n++; best = Math.max(best, n); } catch { /* */ } } return best; });

  await open('');
  console.log(await machine(page));
  const first = await method();
  check(!!first && /^(card|canvas)/.test(first), 'the view names its drawing method', first);
  const inkFirst = await inked();
  check(inkFirst > 0, 'the drawing paints in the first method (' + first + ')', inkFirst);

  // About shows the line and the switch
  await page.evaluate(() => window.dispatchEvent(new Event('cc-about-open')));
  await page.waitForSelector('[data-about] [data-about-drawing]:not([hidden])', { timeout: 10000 }).catch(() => {});
  const line = await page.evaluate(() => document.querySelector('[data-about-drawing] p')?.textContent || '');
  check(/Drawing: /.test(line), 'About shows the drawing method line', line);
  const box = page.locator('[data-about-safe-graphics]');
  check(await box.count() === 1 && !(await box.isChecked()), 'the Safe graphics switch is there and off');

  // switch on: plain canvas at once
  await box.check();
  await page.waitForTimeout(800);
  check(await method() === 'canvas-safe', 'Safe graphics on: the plain canvas draws at once', await method());
  const line2 = await page.evaluate(() => document.querySelector('[data-about-drawing] p')?.textContent || '');
  check(/Safe graphics is on/.test(line2), 'About says Safe graphics is on', line2);
  check(await page.evaluate(() => localStorage.getItem('cc.safeGraphics')) === '1', 'the setting is kept');
  check(await page.evaluate(() => !window.cadcraft.view.glPainter()), 'the view has no graphics card painter now');
  await page.evaluate(() => { const v = window.cadcraft.view; v.invalidate?.(true); v.redraw?.(); });
  await page.waitForTimeout(600);
  check(await inked() > 0, 'the drawing still paints with the plain canvas', await inked());

  // kept over a reload
  await page.evaluate(() => document.querySelector('[data-about]')?.close?.());
  await open('');
  check(await method() === 'canvas-safe', 'after a reload the drawing still starts on the plain canvas', await method());

  // switch off again
  await page.evaluate(() => window.dispatchEvent(new Event('cc-about-open')));
  await page.waitForSelector('[data-about-safe-graphics]', { state: 'visible', timeout: 10000 });
  await page.locator('[data-about-safe-graphics]').uncheck();
  await page.waitForTimeout(800);
  const back = await method();
  check(back !== 'canvas-safe' && /^(card|canvas)/.test(back || ''), 'Safe graphics off: the setting is let go (method ' + back + ')', back);
  check(await page.evaluate(() => localStorage.getItem('cc.safeGraphics')) === null, 'the setting is removed');

  // ?gl=0
  await open('?gl=0');
  check(await method() === 'canvas-safe', '?gl=0 gives the plain canvas without the switch', await method());
  check(await inked() > 0, '?gl=0 paints', await inked());
  check(errors.length === 0, 'no page errors', errors.slice(0, 3));
} finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
