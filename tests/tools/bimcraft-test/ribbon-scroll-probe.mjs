/* SPDX-License-Identifier: Apache-2.0 */
/** ribbon-scroll-probe.mjs: 0.12 FX: can the ribbon of a Pro layout be scrolled sideways in a narrow window (wheel)?  node tools/bimcraft-test/ribbon-scroll-probe.mjs [layout]  (as root) */
import { openLab } from './bk-page.mjs';
const layout = process.argv[2] || 'pro-cad2';
const L = await openLab({ tag: 'ribscroll', url: '/lab/cadcraft?space=model&workspace=' + layout, viewport: { width: 1100, height: 800 } });
const { page, ok } = L;
await page.evaluate((l) => { try { localStorage.setItem('cc-workspace', l); } catch (e) {} }, layout);
await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
const info = () => page.evaluate(() => { const r = document.querySelector('.ws-ribbon'); if (!r) return null; const cs = getComputedStyle(r); const b = r.getBoundingClientRect();
  return { body: document.body.className.slice(0, 160), sw: r.scrollWidth, cw: r.clientWidth, left: r.scrollLeft, more: r.dataset.wsMore || '', ovx: cs.overflowX, rect: [Math.round(b.x), Math.round(b.width)], win: innerWidth, docW: document.documentElement.scrollWidth }; });
console.log(await page.evaluate(() => JSON.stringify({ b: document.body.className, tops: [...document.querySelectorAll('.ws-top, .ws-ribbon, .tr-row, [class*=ribbon]')].map((n) => n.className).slice(0, 8), url: location.href })));
const a = await info(); console.log(JSON.stringify(a));
if (a) {
  await page.mouse.move(400, 130); await page.mouse.wheel(0, 400); await page.waitForTimeout(300);
  const b = await info(); console.log(JSON.stringify(b));
  ok(b.left > a.left, 'the wheel scrolls the ribbon sideways', 'left ' + a.left + ' -> ' + b.left);
}
await L.close?.();
