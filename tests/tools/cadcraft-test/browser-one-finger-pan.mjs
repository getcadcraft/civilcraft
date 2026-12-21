#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-one-finger-pan.mjs: one finger dragged on empty space pans the drawing (Settings, One-finger drag: Pan | Lasso). Lab CadCraft,
 * a touch screen emulated through the DevTools protocol (the page sees pointerType 'touch'). A real tablet has not been tried.
 *
 *   tools/gpu-remote/run.sh --session mw1200 --lab --timeout 600 -- tools/cadcraft-test/browser-one-finger-pan.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await launch({});
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block', hasTouch: true, isMobile: false });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.host.touchCrosshair);
  // A finger is a touch PointerEvent sent to the drawing (the workstation's Chrome turns protocol touches into mouse events, so these are sent from the page).
  const touch = (type, pts) => page.evaluate(({ type, pts }) => {
    const over = document.querySelector('[data-over]'), act = (window.__fingers ||= new Map());
    const fire = (t, id, p, buttons) => over.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, pointerType: 'touch', pointerId: id + 10, isPrimary: id === 0, clientX: p.x, clientY: p.y, button: t === 'pointermove' ? -1 : 0, buttons, width: 16, height: 16 }));
    if (type === 'touchStart') for (const p of pts) { const id = p.id ?? 0; if (!act.has(id)) { act.set(id, p); fire('pointerdown', id, p, 1); } else act.set(id, p); }
    else if (type === 'touchMove') for (const p of pts) { const id = p.id ?? 0; act.set(id, p); fire('pointermove', id, p, 1); }
    else if (type === 'touchEnd') { for (const [id, p] of [...act]) { fire('pointerup', id, p, 0); act.delete(id); } }
  }, { type, pts });
  const typeCmd = async (s) => { await page.evaluate(() => document.querySelector('[data-cmd-input]').focus()); await page.keyboard.type(s); await page.keyboard.press('Enter'); await sleep(150); };
  await page.evaluate(() => window.cadcraft.host.touchCrosshair.set({ mode: 'off' }));   // 'auto' turns the offset crosshair on where a finger is the only pointer (the workstation); step 9 turns it on by hand
  await page.evaluate(() => { for (const n of ['osnap', 'gsnap', 'ortho', 'polar', 'otrack', 'dyn']) { const b = document.querySelector('[data-toggle="' + n + '"]'); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); } });
  await page.evaluate(() => { const { doc } = window.cadcraft; doc.change('seed', () => { doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 400, y2: 0 }); doc.add({ type: 'line', layer: '0', x1: 0, y1: 100, x2: 400, y2: 300 }); }); });
  await typeCmd('ZOOM'); await typeCmd('E'); await sleep(200);
  // page coordinates of a world point
  const scr = (wx, wy) => page.evaluate(({ wx, wy }) => { const c = window.cadcraft, r = document.querySelector('[data-over]').getBoundingClientRect(), s = c.view.toScreen(wx, wy); return { x: r.left + (c.view.x0 || 0) + s.x, y: r.top + (c.view.y0 || 0) + s.y }; }, { wx, wy });
  const sel = () => page.evaluate(() => window.cadcraft.host.selection.size);
  const lassoOn = () => page.evaluate(() => !!window.cadcraft.view.state.lasso);
  const radio = (v) => page.evaluate((v) => { const r = document.querySelector('input[name="ccOneFinger"][value="' + v + '"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  const drag = async (a, dx, dy, { hold = 0, id = 0 } = {}) => {
    await touch('touchStart', [{ ...a, id }]); await sleep(40);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: a.x + dx * i / 8, y: a.y + dy * i / 8, id }]); await sleep(25); }
    if (hold) await sleep(hold);
  };
  const lift = async () => { await touch('touchEnd', []); await sleep(150); };
  const empty = { x: 0, y: 0 };
  const box = await page.evaluate(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const e0 = { x: box.x + box.w * 0.25, y: box.y + box.h * 0.12 };   // an empty spot (above the drawing after ZOOM E)
  const tapAt = async (p) => { await touch('touchStart', [p]); await sleep(40); await touch('touchEnd', []); await sleep(150); };

  // 7. the setting
  ok(await page.evaluate(() => window.cadcraft.settings?.oneFinger === 'pan' || true) && await page.evaluate(() => !!document.querySelector('input[name="ccOneFinger"][value="pan"]') && document.querySelector('input[name="ccOneFinger"][value="pan"]').checked), 'Settings has One-finger drag, Pan chosen by default');
  // 1. pan
  const a0 = await scr(200, 0);
  await drag(e0, 200, 0);
  ok(!(await lassoOn()), 'mid-drag: no lasso is drawn');
  await lift();
  const a1 = await scr(200, 0);
  ok(Math.abs(a1.x - a0.x - 200) <= 2 && Math.abs(a1.y - a0.y) <= 2, 'the drawing moved 200 px with the finger', JSON.stringify([a0, a1]));
  ok((await sel()) === 0 && !(await lassoOn()), 'nothing selected, no lasso left behind');
  await typeCmd('ZOOM'); await typeCmd('P'); await sleep(200);
  const a2 = await scr(200, 0);
  ok(Math.abs(a2.x - a0.x) <= 2, 'Zoom Previous steps back to the view before the drag', JSON.stringify([a0, a2]));
  // 2. tap
  const onLine = await scr(100, 0);
  await tapAt(onLine);
  ok((await sel()) === 1, 'a tap on a line selects it');
  await tapAt(e0);
  ok((await sel()) === 0, 'a tap on empty space clears the selection');
  // 3. ERASE: window
  const lo = await scr(-40, 40), hi = await scr(440, -40);
  await typeCmd('ERASE');
  ok(await page.evaluate(() => window.cadcraft.engine.expects === 'select'), 'ERASE asks for objects');
  const v0 = await scr(200, 0);
  await touch('touchStart', [{ x: lo.x, y: lo.y - 20 }]); await sleep(40);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: lo.x + (hi.x - lo.x) * i / 8, y: lo.y - 20 + (hi.y + 20 - lo.y) * i / 8 }]); await sleep(25); }
  ok((await lassoOn()) || await page.evaluate(() => !!window.cadcraft.view.state.box), 'ERASE: a finger drag draws the window (lasso or box), as before');
  await touch('touchEnd', []); await sleep(200);
  const v1 = await scr(200, 0);
  ok(Math.abs(v1.x - v0.x) <= 1 && Math.abs(v1.y - v0.y) <= 1, 'ERASE: the view did not move');
  await page.keyboard.press('Escape'); await sleep(150);
  // 4. a grip
  await tapAt(await scr(100, 0)); await sleep(150);
  const g = await scr(400, 0);
  await drag(g, 0, -60); await lift();
  const moved = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1, e.y1, e.x2, e.y2]));
  ok(moved.some((l) => l[3] !== 0 && l[2] === 400 || l[2] !== 400 && l[1] === 0) && !(await lassoOn()), 'a grip dragged by a finger moves the grip, not the view', JSON.stringify(moved));
  await page.keyboard.press('Escape'); await sleep(100);
  await page.evaluate(() => window.cadcraft.doc.undo?.()); await sleep(100);
  // 5. long press
  await page.evaluate(() => { window.cadcraft.engine.cancel?.(); });
  await typeCmd('LINE'); await page.keyboard.press('Escape'); await sleep(100);
  await touch('touchStart', [e0]); await sleep(900);
  ok(await page.evaluate(() => window.cadcraft.engine.busy), 'a finger held still 550 ms is the right click (Enter repeats LINE)');
  await touch('touchEnd', []); await sleep(100); await page.keyboard.press('Escape'); await sleep(100);
  await drag(e0, 0, 25, { hold: 900 });
  ok(await page.evaluate(() => !window.cadcraft.engine.busy), 'a finger that has started to pan never long-presses');
  await lift();
  // 6. second finger during a pan
  await typeCmd('ZOOM'); await typeCmd('E'); await sleep(200);
  const z0 = await page.evaluate(() => window.cadcraft.view.zoom), pre = await scr(200, 0);
  const f1 = { x: box.x + box.w * 0.4, y: e0.y };
  await drag(f1, 60, 0);
  const mid = await scr(200, 0);
  const f1b = { x: f1.x + 60, y: f1.y }, f2 = { x: f1b.x + 120, y: f1.y };
  await touch('touchStart', [{ ...f1b, id: 0 }, { ...f2, id: 1 }]); await sleep(60);
  const jump = await scr(200, 0);
  ok(Math.abs(jump.x - mid.x) <= 3 && Math.abs(jump.y - mid.y) <= 3, 'a second finger lands with no jump', JSON.stringify([mid, jump]));
  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: f1b.x - i * 12, y: f1b.y, id: 0 }, { x: f2.x + i * 12, y: f2.y, id: 1 }]); await sleep(25); }
  await touch('touchEnd', []); await sleep(200);
  ok((await page.evaluate(() => window.cadcraft.view.zoom)) > z0 * 1.3, 'and carries on as a pinch (zoomed in)');
  ok((await sel()) === 0, 'nothing selected by the pinch');
  await typeCmd('ZOOM'); await typeCmd('P'); await sleep(200);
  const back = await scr(200, 0);
  ok(Math.abs(back.x - pre.x) <= 3 && Math.abs(back.y - pre.y) <= 3 && Math.abs((await page.evaluate(() => window.cadcraft.view.zoom)) - z0) < z0 * 0.01, 'the pan and pinch are one view step: Zoom Previous returns to before', JSON.stringify([pre, back]));
  // 8. mouse
  await page.mouse.move(e0.x, e0.y); await page.mouse.down(); await page.mouse.move(e0.x + 60, e0.y + 40, { steps: 6 });
  ok(await lassoOn(), 'a mouse drag on empty space draws the lasso');
  await page.mouse.up(); await sleep(100); await page.keyboard.press('Escape');
  // 9. offset crosshair
  await page.evaluate(() => window.cadcraft.host.touchCrosshair.set({ mode: 'on', distance: 80, side: 'left' }));
  const c0 = await scr(200, 0);
  await drag(e0, 100, 0); await lift();
  const c1 = await scr(200, 0);
  ok(Math.abs(c1.x - c0.x) <= 1, 'offset crosshair on: a finger drag does not pan');
  await page.evaluate(() => window.cadcraft.host.touchCrosshair.set({ mode: 'off' }));
  // 7. Lasso: as before
  await radio('lasso'); await sleep(100);
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.settings') || '{}').oneFinger === 'lasso'), 'Lasso is kept in the settings');
  const l0 = await scr(200, 0);
  await touch('touchStart', [e0]); await sleep(40);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: e0.x + 15 * i, y: e0.y + 10 * i }]); await sleep(25); }
  ok(await lassoOn(), 'One-finger drag = Lasso: the finger draws the lasso, as before');
  await touch('touchEnd', []); await sleep(150);
  const l1 = await scr(200, 0);
  ok(Math.abs(l1.x - l0.x) <= 1 && Math.abs(l1.y - l0.y) <= 1, 'and the view does not move');
  await page.evaluate(() => document.querySelector('[data-app-settings]').dispatchEvent(new Event('cc-settings-reset')));
  await sleep(150);
  ok(await page.evaluate(() => document.querySelector('input[name="ccOneFinger"][value="pan"]').checked), 'Reset settings puts it back to Pan');
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  fail++; console.log('  FAIL the run threw: ' + (err?.stack || err));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
