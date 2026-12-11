#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** 0.14 MW.482 in the lab app: drawing tabs dragged (mouse and touch) and moved with Ctrl+Shift+Left/Right; Tile follows the strip.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-tabs-order-1209.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('mw482', 'tabs-order');
const t0 = Date.now();
try {
  const T = await H.open({});
  const { page, cc } = T;
  await page.setViewportSize({ width: 1280, height: 800 });
  // three drawings, each with its own line count (Drawing1 one line, B two, C three)
  const draw = async (n) => { for (let i = 0; i < n; i++) { await T.typeCmd('LINE'); await T.typeCmd(`${i * 10},0`); await T.typeCmd(`${i * 10},50`); await T.key('Enter'); } };
  await draw(1);
  await cc(() => window.cadcraft.host.tabs.add({ name: 'B' })); await page.waitForTimeout(300); await draw(2);
  await cc(() => window.cadcraft.host.tabs.add({ name: 'C' })); await page.waitForTimeout(300); await draw(3);
  const strip = () => cc(() => [...document.querySelectorAll('.cc-doctab-name')].map((n) => n.textContent).join(','));
  const info = () => cc(() => { const d = window.cadcraft.doc; return { name: d.meta.name, n: d.count(), undo: d.undoStack.length }; });
  const stats = () => cc(() => { const k = window.cadcraft.host.tabs; return k.list.map((r) => { const d = k.docOf(r.id); return d.meta.name + ':' + d.count() + ':' + d.undoStack.length; }).join(' '); });
  const box = (name) => page.locator('.cc-doctab-wrap', { hasText: name }).boundingBox();
  const drag = async (from, to, { esc = false, away = false } = {}) => {
    const a = await box(from), b = await box(to);
    await page.mouse.move(a.x + a.width / 2 - 10, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 - 20, a.y + a.height / 2, { steps: 3 });
    await page.mouse.move(b.x + (b.x < a.x ? 6 : b.width - 6), b.y + b.height / 2, { steps: 8 });
    if (away) await page.mouse.move(b.x, b.y + 200, { steps: 3 });
    if (esc) await page.keyboard.press('Escape');
    await page.mouse.up(); await page.waitForTimeout(250);
  };
  const s0 = await stats(); const i0 = await info();
  ok(await strip() === 'Drawing1,B,C', 'strip starts in opening order', await strip());
  await drag('C', 'Drawing1');
  ok(await strip() === 'C,Drawing1,B', 'dragging the third tab before the first gives C,Drawing1,B', await strip());
  const i1 = await info();
  ok(i1.name === i0.name && i1.n === i0.n, 'the open drawing did not change', JSON.stringify(i1));
  ok((await stats()).split(' ').sort().join() === s0.split(' ').sort().join(), 'each drawing keeps its own content and undo', await stats());
  await T.shot('1-dragged');
  // a click still switches, each tab shows its own drawing
  await page.locator('.cc-doctab', { hasText: 'Drawing1' }).click(); await page.waitForTimeout(300);
  let i = await info(); ok(i.name === 'Drawing1' && i.n === 1, 'a plain click switches to Drawing1 (one line)', JSON.stringify(i));
  await page.locator('.cc-doctab', { hasText: 'B' }).click(); await page.waitForTimeout(300);
  i = await info(); ok(i.name === 'B' && i.n === 2, 'click B shows B (two lines)', JSON.stringify(i));
  ok(await strip() === 'C,Drawing1,B', 'a click does not reorder', await strip());
  // keys: Ctrl+Shift+Right on the focused tab
  await page.locator('.cc-doctab', { hasText: 'C' }).focus();
  await page.keyboard.press('Control+Shift+ArrowRight'); await page.waitForTimeout(150);
  ok(await strip() === 'Drawing1,C,B', 'Ctrl+Shift+Right moves C one place', await strip());
  ok(await cc(() => document.activeElement?.textContent.startsWith('C')), 'focus stays on the moved tab');
  ok((await cc(() => document.querySelector('[data-doctabs] [role=status]')?.textContent)) === 'C, tab 2 of 3', 'the new place is announced', await cc(() => document.querySelector('[data-doctabs] [role=status]')?.textContent));
  await page.keyboard.press('Control+Shift+ArrowRight'); await page.keyboard.press('Control+Shift+ArrowRight'); await page.waitForTimeout(150);
  ok(await strip() === 'Drawing1,B,C', 'at the end it stays', await strip());
  await page.keyboard.press('Control+Shift+ArrowLeft'); await page.waitForTimeout(150);
  ok(await strip() === 'Drawing1,C,B', 'Ctrl+Shift+Left moves it back one place', await strip());
  ok((await info()).name === 'B', 'keys moved no drawing content (B still open)');
  // Esc during a drag, and a drop away from the strip
  const before = await strip();
  await drag('B', 'Drawing1', { esc: true });
  ok(await strip() === before, 'Esc during a drag leaves the order', await strip());
  await drag('B', 'Drawing1', { away: true });
  ok(await strip() === before, 'a drop away from the strip leaves the order', await strip());
  // a click on the close button still closes (an extra drawing)
  await cc(() => window.cadcraft.host.tabs.add({ name: 'E' })); await page.waitForTimeout(300);
  ok((await strip()).endsWith(',E'), 'a fourth drawing joins at the end', await strip());
  await page.locator('.cc-doctab-wrap', { hasText: 'E' }).locator('.cc-doctab-x').click(); await page.waitForTimeout(300);
  ok(!(await strip()).includes('E'), 'the close button still closes', await strip());
  // Tile side by side takes the strip order
  const order = (await strip()).split(',');
  await cc(() => window.cadcraft.host.tabs.tile('v')); await page.waitForTimeout(400);
  const panes = await cc(() => { const k = window.cadcraft.host.tabs; return window.cadcraft.view.panes.list.map((p) => k.docOf(p.docId).meta.name); });
  ok(JSON.stringify(panes) === JSON.stringify(order), 'Tile puts the panes in strip order', JSON.stringify([panes, order]));
  await T.shot('2-tiled');
  // touch: hold then drag (CDP touch events become touch pointer events)
  const tc = await H.browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, serviceWorkers: 'block' });
  await tc.addCookies(await T.ctx.cookies());
  const U = await H.open({ ctx: tc });
  await U.page.setViewportSize({ width: 1280, height: 800 });
  await U.cc(() => window.cadcraft.host.tabs.add({ name: 'B' })); await U.cc(() => window.cadcraft.host.tabs.add({ name: 'C' })); await U.page.waitForTimeout(400);
  const cdp = await tc.newCDPSession(U.page);
  const tb = async (n) => U.page.locator('.cc-doctab-wrap', { hasText: n }).boundingBox();
  await U.cc(() => document.querySelectorAll('.cc-hint').forEach((n) => { n.hidden = true; n.style.display = 'none'; }));   // the touch tip floats over the strip for a while
  const a = await tb('C'), b = await tb('Drawing1'), y = a.y + a.height / 2;
  const tp = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await U.cc(() => { window.__d = []; for (const k of ['pointerdown','touchstart','pointercancel']) document.addEventListener(k, (e) => window.__d.push(k + ':' + (e.target.className||e.target.tagName) + ':' + e.pointerType), true); });
  console.log('box', JSON.stringify([a,b]));
  await tp('touchStart', a.x + 14); await U.page.waitForTimeout(500);
  console.log('down', JSON.stringify(await U.cc(() => window.__d)));
  console.log('held:', await U.cc(() => document.querySelector('.cc-doctab-list').className));
  await U.cc(() => { window.__ev = []; for (const k of ['pointermove','pointercancel','pointerup']) document.querySelector('.cc-doctab-list').addEventListener(k, (e) => window.__ev.push(k)); });
  for (let k = 1; k <= 8; k++) { await tp('touchMove', a.x + 14 + (b.x + 6 - a.x - 14) * k / 8); await U.page.waitForTimeout(30); }
  await tp('touchEnd'); await U.page.waitForTimeout(300);
  console.log('events', JSON.stringify(await U.cc(() => window.__ev)));
  const ts = await U.cc(() => [...document.querySelectorAll('.cc-doctab-name')].map((n) => n.textContent).join(','));
  ok(ts === 'C,Drawing1,B', 'touch: hold then drag moves the tab', ts);
  await U.shot('3-touch');
  await tc.close();
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
console.log('wall-clock s', ((Date.now() - t0) / 1000).toFixed(1));
await H.done();
finish();
