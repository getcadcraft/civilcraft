#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-preview-key.mjs: Preview (View menu, Shift+W): bars and sides go, the view fills the window with grid and view cube, the running tool's
 *  options float over it, Esc and the key bring everything back; touch and narrow windows get an Exit preview button.
 *   tools/gpu-remote/run.sh --session mw1285 --lab --timeout 600 -- tools/modelcraft-test/browser-preview-key.mjs */
import { ok, start } from './mw-1209-lib.mjs';
const { ctx, page, ev, frame, shot, finish } = await start();
const P = 'Shift+W';
await ev(() => { window.__box([0, 0, 0], [2, 2, 1]); window.__box([3, 0, 0], [4, 2, 2]); window.__box([0, 3, 0], [2, 4, 1], 'group', '#c0504d'); });
await ev(() => { const b = document.querySelector('[data-grid-btn]'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
await ev(() => window.ccInput.run('camera.extents')); await frame();
const look = () => ev(() => {
  const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const seen = (s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  return { win: [innerWidth, innerHeight], mc: r('.mc'), tools: r('.mc-tools'), left: r('.mc-left'), right: r('.mc-right'), status: r('.mc-status'), gl: r('[data-gl]'), stage: r('[data-stage]'), cube: r('.cc-vc'),
    exit: seen('[data-preview-exit]'), hint: seen('[data-hint]'), pre: document.querySelector('.mc').classList.contains('is-preview'), tick: document.querySelector('[data-preview]').getAttribute('aria-checked'),
    tool: window.modelcraft.tools.name, sel: window.modelcraft.host?.sel?.length, vcb: r('[data-vcb]'), tip: document.querySelector('[data-tip]').textContent,
    open: [...document.querySelectorAll('.mc-right details, .mc-right [aria-expanded]')].map((e) => e.open ?? e.getAttribute('aria-expanded')).join() };
});
const zero = (b) => !b || (b.w === 0 && b.h === 0);
await page.waitForTimeout(3000);   // the toolbar is still settling (the shell folds it after load)
const a = await look(); console.log('  normal', JSON.stringify(a)); await shot('mw1285-0-normal');
await page.keyboard.press(P); await frame(); await frame();
const b = await look(); console.log('  preview', JSON.stringify(b)); await shot('mw1285-1-preview');
ok(b.pre && b.tick === 'true', 'Shift+W turns Preview on');
ok(zero(b.tools) && zero(b.left) && zero(b.right) && zero(b.status), 'toolbar, sides and status row not drawn', JSON.stringify(b));
ok(b.gl.w === b.mc.w && b.gl.h === b.mc.h && b.gl.w === b.win[0], 'the view fills the app area and the window width', JSON.stringify([b.gl, b.mc, b.win]));
ok(b.cube && b.cube.w > 0, 'view cube present');
ok(!b.exit && !b.hint, 'no Exit button with a mouse, no welcome card');
ok(await ev(() => !document.querySelector('.mc-stage .sf')?.getClientRects().length), 'selection filter button (no filter on) not drawn');
const others = await ev(() => [...document.querySelectorAll('body *')].filter((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return !e.closest('.mc-stage') && r.width * r.height > 0 && r.width > innerWidth * 0.5 && r.height > 14 && r.height < innerHeight * 0.4 && s.visibility !== 'hidden'; }).map((e) => e.tagName + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().y) + '/' + Math.round(e.getBoundingClientRect().height)).slice(0, 10));
console.log('  wide bars left over', JSON.stringify(others));
// the grid is drawn: the picture differs with the grid off
const g1 = await page.screenshot(); await ev(() => document.querySelector('[data-grid-btn]').click()); await frame(); await frame();
const g0 = await page.screenshot(); await ev(() => document.querySelector('[data-grid-btn]').click()); await frame();
ok(!g1.equals(g0), 'floor grid drawn in Preview (picture changes when it is off)');
// orbit, zoom, pick
const camNow = () => ev(() => JSON.stringify(window.modelcraft.cam.toJSON()));
const c0 = await camNow(); const mx = b.gl.x + b.gl.w / 2, my = b.gl.y + b.gl.h / 2;
await page.mouse.move(mx, my); await page.mouse.down({ button: 'middle' }); await page.mouse.move(mx + 80, my + 30, { steps: 5 }); await page.mouse.up({ button: 'middle' }); await frame();
const c1 = await camNow(); ok(c1 !== c0, 'orbit works');
await page.keyboard.down('Shift'); await page.mouse.down({ button: 'middle' }); await page.mouse.move(mx + 140, my + 60, { steps: 4 }); await page.mouse.up({ button: 'middle' }); await page.keyboard.up('Shift'); await frame();
const c2 = await camNow(); ok(c2 !== c1, 'pan works');
await page.mouse.wheel(0, -200); await page.waitForTimeout(300); ok((await camNow()) !== c2, 'zoom works');
await ev(() => window.ccInput.run('camera.extents')); await frame(); await page.waitForTimeout(400);
const pt = await ev(() => { const m = window.modelcraft, r = m.ui.over.getBoundingClientRect(); const p = m.cam.project([1, 1, 1]); return p ? { x: r.left + (p.x ?? p[0]), y: r.top + (p.y ?? p[1]) } : null; });
if (pt) { await page.mouse.move(pt.x, pt.y); await page.mouse.click(pt.x, pt.y); await frame(); }
const picked = await ev(() => document.querySelector('[data-info]').textContent);
// Move from its key: the value box floats at the top right, typing goes into it
await page.keyboard.press('m'); await page.mouse.move(mx, my); await frame();
const d = await look(); console.log('  move', JSON.stringify(d), '| info', picked.slice(0, 60)); await shot('mw1285-2-move');
ok(d.pre && d.tool === 'move' && d.status.w > 0 && d.status.x + d.status.w <= d.win[0] && d.status.x > d.win[0] / 2 && d.vcb.w > 0, 'Move: its line and Measurements box float at the top right', JSON.stringify(d.status));
ok(!d.cube || d.status.y >= d.cube.y + d.cube.h, 'the card does not cover the view cube', JSON.stringify([d.status, d.cube]));
await page.keyboard.type('2'); await frame();
ok(await ev(() => document.activeElement === document.querySelector('[data-vcb]') && document.activeElement.value === '2'), 'typing a length reaches the box');
await page.keyboard.press('Escape'); await frame();   // leaves the box
await page.keyboard.press('Escape'); await frame();
let e = await look(); if (e.tool !== 'select') { await page.keyboard.press('Escape'); await frame(); e = await look(); }
ok(e.pre && e.tool === 'select', 'Esc ends the tool first, Preview stays', JSON.stringify([e.pre, e.tool]));
ok(zero(e.status), 'card gone with the tool', JSON.stringify(e.status));
await page.keyboard.press('Escape'); await frame(); await frame();
const f = await look(); ok(!f.pre && f.tick === 'false', 'Esc with no tool leaves Preview', JSON.stringify([f.pre, f.tick]));
ok(['left', 'right', 'tools', 'status'].every((k) => f[k].w === a[k].w && f[k].h === a[k].h && f[k].x === a[k].x && f[k].y === a[k].y) && f.open === a.open, 'everything back at the same places and sizes', JSON.stringify([a, f]));
// Paint: the Colors and Materials sections float
await page.keyboard.press(P); await frame(); await page.keyboard.press('b'); await frame();
const g = await look(); await shot('mw1285-3-paint');
const secs = await ev(() => [...document.querySelectorAll('.mc-right > *')].filter((x) => x.getClientRects().length).map((x) => x.querySelector('h2')?.textContent));
ok(g.right.w > 0 && g.right.x + g.right.w <= g.win[0] && secs.length === 2, 'Paint: Colors and Materials float', JSON.stringify([g.right, secs]));
ok(g.status.x + g.status.w <= g.right.x || g.right.y + g.right.h <= g.status.y || g.status.w === 0, 'the two cards do not overlap', JSON.stringify([g.right, g.status]));
ok(g.right.y + g.right.h <= g.win[1] && (!g.cube || g.right.y >= g.cube.y + g.cube.h), 'the Paint card stays inside the window and under the view cube', JSON.stringify([g.right, g.cube]));
await page.keyboard.press(' '); await frame();
ok(zero((await look()).right), 'back to Select: the card goes');
// with Presentation view, and the key again
await page.keyboard.press('Shift+P'); await frame();
const h = await ev(() => [window.modelcraft.presenting(), document.querySelector('.mc').classList.contains('is-preview')]);
ok(h[0] && h[1], 'Presentation view and Preview on together', JSON.stringify(h));
await page.keyboard.press(P); await frame();
ok(await ev(() => window.modelcraft.presenting() && !document.querySelector('.mc').classList.contains('is-preview')), 'Shift+W again leaves Preview, Presentation view stays');
await page.keyboard.press('Shift+P'); await frame();
// the View menu entry
await page.click('.mc-tools [data-view-menu] > summary'); await page.click('.mc-tools [data-preview]'); await frame();
ok((await look()).pre, 'View menu > Preview turns it on');
await page.keyboard.press(P); await frame();
// the two menu-bar key sets
for (const style of ['pushpull', 'modeler']) {
  await ev((s) => window.ccInput.setStyle(s), style); await frame(); await page.waitForTimeout(300);
  await ev(() => window.modelcraft.ui.over.focus());
  await page.keyboard.press(P); await frame(); await frame();
  const s = await look(); await shot('mw1285-4-' + style);
  const bars = await ev(() => [...document.querySelectorAll('[role="menubar"], .cc-menubar, .cc-ribbon, .cc-toolbar, .app-menubar, .ci-bar, .ci-menubar')].filter((x) => x.getClientRects().length).map((x) => x.className));
  console.log('  ' + style, JSON.stringify(s), 'bars', JSON.stringify(bars));
  ok(s.pre && zero(s.left) && zero(s.right) && s.gl.w === s.win[0], style + ' keys: Preview on, view full width', JSON.stringify(s.gl));
  await page.keyboard.press(P); await frame();
  ok(!(await look()).pre, style + ' keys: the key again turns it off');
}
await ev(() => window.ccInput.setStyle('modelcraft'));
// reload: not kept
await page.keyboard.press(P); await frame();
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 }); await frame();
ok(await ev(() => !document.querySelector('.mc').classList.contains('is-preview') && document.querySelector('.mc-tools').getClientRects().length > 0), 'reload opens normally');
// narrow window: the Exit preview button is the way back
await page.setViewportSize({ width: 600, height: 800 }); await frame();
await ev(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; document.querySelector('[data-preview]').click(); }); await frame(); await frame();
const n = await look(); console.log('  narrow', JSON.stringify(n)); console.log('  narrow kids', await ev(() => JSON.stringify([...document.querySelector('.mc').children].filter((x) => x.getClientRects().length).map((x) => [x.tagName + '.' + x.className, getComputedStyle(x).position, Math.round(x.getBoundingClientRect().y), Math.round(x.getBoundingClientRect().height)]).concat([[getComputedStyle(document.querySelector('.mc')).gridTemplateRows]])))); await shot('mw1285-5-narrow');
ok(n.pre && n.exit && n.gl.w === n.win[0] && Math.abs(n.gl.h - n.win[1]) <= 2, 'narrow: view fills the window and Exit preview shows', JSON.stringify(n));
await page.click('[data-preview-exit]'); await frame();
ok(!(await look()).pre, 'Exit preview leaves it');
await finish('preview-key');
