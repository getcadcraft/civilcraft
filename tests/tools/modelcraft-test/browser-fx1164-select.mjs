#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1164-select.mjs: FX.1164 on /lab/modelcraft at 884x1104 (tablet, touch): which visible element runs past the right edge, and its parents.
 * Fails while any visible control reaches past the window and is not inside something that scrolls sideways.
 *   tools/gpu-remote/run.sh --session w2-fx1164b --lab --timeout 300 -- tools/modelcraft-test/browser-fx1164-select.mjs
 */
// gpu-with: tools/gpu-remote
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
for (const [w, h] of [[884, 1104], [1104, 884]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/lab/modelcraft?space=paper`, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const path = (e) => { const o = []; for (let n = e; n && n !== document.body && o.length < 6; n = n.parentElement) o.push(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + '[' + getComputedStyle(n).position + '/' + getComputedStyle(n).overflowX + ']'); return o.join(' < '); };
    const scrolls = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowX) && p.getBoundingClientRect().right <= vw + 1) return true; if (s.position === 'fixed') break; } return false; };
    return { vw, wide: [...document.querySelectorAll('body > main *, .app-bar *')].filter((e) => e.getClientRects().length && e.checkVisibility({ visibilityProperty: true }) && !e.closest('canvas, svg, .visually-hidden')).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > vw + 1 && b.left < vw && !scrolls(e); }).slice(0, 6).map((e) => ({ r: Math.round(e.getBoundingClientRect().right), l: Math.round(e.getBoundingClientRect().left), id: e.id, path: path(e) })) };
  });
  console.log(`  note ${w}x${h}: ` + JSON.stringify(r, null, 1));
  ok(!r.wide.length, `${w}x${h}: nothing past the right edge`);
  await page.screenshot({ path: `tmp/fx1164-${w}x${h}.png` });
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
