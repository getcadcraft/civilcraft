#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-touch-mw1091.mjs: the Shapes shelf drag by finger at /lab/modelcraft (0.16 MW.1091). Touch is sent through the
 * browser's input protocol (Input.dispatchTouchEvent), so the page gets real touch and pointer events with pointerType "touch".
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1091 --lab --timeout 300 -- tools/modelcraft-test/browser-shapes-touch-mw1091.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', hasTouch: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
fs.mkdirSync('tmp', { recursive: true });
const shot = (n) => page.screenshot({ path: 'tmp/' + n + '.png' });
const ev = (fn, arg) => page.evaluate(fn, arg);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
const cdp = await ctx.newCDPSession(page);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }] });

const things = () => ev(() => {
  const m = window.modelcraft.model;
  return [...m.context([]).def.insts].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m); return { id, min: b.min, max: b.max, shape: d.shape?.id || null }; });
});
const overBox = () => ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const centre = async (sel) => { const b = await page.locator(sel).first(); await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const ghosts = () => ev(() => document.querySelectorAll('[data-sh-ghost]').length);
const pressed = () => ev(() => document.querySelector('[data-sh-pick][aria-pressed="true"]')?.dataset.shPick || null);
/** hold ms, move in steps to (x, y), optionally look at the ghost, lift */
async function touchDrag(sel, to, { hold = 300, steps = 8, lift = true, look = null } = {}) {
  const f = await centre(sel);
  await tp('touchStart', f.x, f.y);
  await sleep(hold);
  for (let i = 1; i <= steps; i++) { await tp('touchMove', f.x + (to.x - f.x) * i / steps, f.y + (to.y - f.y) * i / steps); await sleep(25); }
  const seen = look ? await look() : null;
  if (lift) await tp('touchEnd', to.x, to.y);
  await frame();
  return seen;
}
const clear = () => ev(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { const c = mm.context([]).def; for (const id of [...c.insts.keys()]) c.insts.delete(id); mm.purge(); }); window.modelcraft.host.setSel([]); window.modelcraft.host.changed?.(); });
const viewPt = async (fx, fy) => { const b = await overBox(); return { x: b.x + b.w * fx, y: b.y + b.h * fy }; };
const near = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) <= e);

try {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  // the first touch makes the page settle its layout (and end the current tool): do that once, then choose Shapes
  await tp('touchStart', 700, 15); await tp('touchEnd', 700, 15); await sleep(2500);
  await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; localStorage.removeItem('cc-mc-recent-shapes'); localStorage.removeItem('cc-mc-my-shapes'); window.modelcraft.tools.set('shapes'); });
  await page.selectOption('[data-units]', 'm');
  await page.waitForSelector('[data-sh-panel]');
  console.log('machine: ' + await machine(page));
  await ev(() => { window.__log = []; window.addEventListener('cc-mc-tool', (e) => window.__log.push('tool ' + e.detail + ' ' + new Error().stack.split('\n').slice(2, 6).join(' < '))); for (const t of ['touchstart', 'pointerdown', 'pointercancel', 'pointerup']) document.addEventListener(t, (e) => window.__log.push(t + ' ' + (e.target.dataset?.shPick || e.target.className || e.target.tagName) + ' ' + (e.pointerType || '')), true); });
  await page.click('[data-sh-group="basic"]');

  // 1. the Box by touch, and the same point by mouse drop
  const mid = await viewPt(0.55, 0.65);
  await touchDrag('[data-sh-pick="shape:box"]', mid, { look: async () => ({ g: await ghosts(), picked: await pressed() }) }).then((s) => ok(s.g === 1 && s.picked === 'shape:box', 'while dragging: one ghost, the Box is chosen', JSON.stringify(s)));
  let t = await things();
  ok(t.length === 1 && Math.abs(t[0].min[2]) < 1e-6, 'a touch drop places one box standing on the ground', JSON.stringify(t));
  ok((await ghosts()) === 0, 'the ghost is gone after the lift');
  const boxA = t[0];
  await clear();
  await ev((p) => { const dt = new DataTransfer(), b = document.querySelector('[data-sh-pick="shape:box"]'), o = window.modelcraft.ui.over; b.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); o.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: p.x, clientY: p.y })); }, mid);
  await frame();
  t = await things();
  ok(t.length === 1 && near(t[0].min, boxA.min, 1) && near(t[0].max, boxA.max, 1), 'the same point as a mouse drop at those coordinates (within 1 mm)', JSON.stringify([t[0]?.min, boxA.min]));
  await shot('mw1091-1-box');

  // 2. the Cone onto the top face of that box
  const top = await ev((b) => { const mc = window.modelcraft, c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]]; return mc.cam.project(c, mc.cam.viewProj()); }, t[0]);
  const ob = await overBox();
  await touchDrag('[data-sh-pick="shape:cone"]', { x: ob.x + top[0], y: ob.y + top[1] });
  t = await things();
  const cone = t.find((q) => q.shape === 'cone');
  ok(t.length === 2 && cone && Math.abs(cone.min[2] - t[0].max[2]) < 2 + 1e-6 || (cone && Math.abs(cone.min[2] - Math.max(...t.filter((q) => q !== cone).map((q) => q.max[2]))) < 2), 'the cone stands on the top face of the box', JSON.stringify(t.map((q) => [q.shape, q.min[2], q.max[2]])));
  await shot('mw1091-2-cone');

  // 3. a quick swipe up of 60 px scrolls (the browser keeps it): nothing picked or placed, no ghost
  await clear();
  const before = await pressed(), n0 = (await things()).length;
  const f = await centre('[data-sh-pick="shape:sphere"]');
  await tp('touchStart', f.x, f.y); await sleep(20);
  for (let i = 1; i <= 4; i++) { await tp('touchMove', f.x, f.y - 15 * i); await sleep(15); }
  const gMid = await ghosts();
  await tp('touchEnd', f.x, f.y - 60); await frame();
  ok(gMid === 0 && (await ghosts()) === 0 && (await pressed()) === before && (await things()).length === n0, 'a quick swipe: no ghost, nothing picked, nothing placed', `${gMid} ${before} -> ${await pressed()}`);

  // 4. hold and drag, lift over the shelf and over a panel
  const p0 = await centre('[data-sh-pick="shape:cylinder"]');
  const shelf = await centre('[data-sh-search]');
  await touchDrag('[data-sh-pick="shape:cylinder"]', shelf);
  ok((await things()).length === n0 && (await ghosts()) === 0 && (await pressed()) === 'shape:cylinder', 'lift over the shelf: nothing placed, ghost gone, the tile is the chosen one', await pressed());
  // Esc ends it
  await touchDrag('[data-sh-pick="shape:cone"]', await viewPt(0.5, 0.5), { lift: false });
  await page.keyboard.press('Escape'); await sleep(50);
  ok((await ghosts()) === 0, 'Esc removes the ghost');
  await tp('touchEnd', 0, 0); await frame();
  ok((await things()).length === n0, 'and nothing is placed on the lift after Esc');
  // a cancel is never a drop
  await touchDrag('[data-sh-pick="shape:cone"]', await viewPt(0.5, 0.5), { lift: false });
  await tp('touchCancel', 0, 0); await frame();
  ok((await ghosts()) === 0 && (await things()).length === n0, 'a cancelled touch places nothing and removes the ghost');
  // the tap: held without leaving the tile, then lifted: chosen, nothing placed
  await page.click('[data-sh-pick="shape:box"]');
  const c2 = await centre('[data-sh-pick="shape:wedge"]');
  await tp('touchStart', c2.x, c2.y); await sleep(400); await tp('touchEnd', c2.x, c2.y); await frame();
  ok((await things()).length === n0 && (await pressed()) === 'shape:wedge' && (await ghosts()) === 0, 'a held touch lifted on its own tile is a click: chosen, nothing placed', await pressed());

  // 5. a letter, a starter model, a kept shape and a recent entry by touch
  await page.click('[data-sh-group="letters"]');
  await touchDrag('[data-sh-pick="letter:B"]', await viewPt(0.45, 0.7));
  for (let i = 0; i < 30 && (await things()).length < n0 + 1; i++) await sleep(200);
  ok((await things()).length === n0 + 1, 'a letter drags in by touch', (await things()).length + ' n0=' + n0 + ' ' + await ev(() => document.body.innerText.split('\n').filter((x) => /letter|font|load|fail|Placed|placed/i.test(x)).slice(0, 5).join(' | ')));
  await page.click('[data-sh-group="starters"]');
  const first = await page.$eval('[data-sh-tiles] [data-sh-pick]', (b) => b.dataset.shPick);
  let n1 = (await things()).length;
  await touchDrag(`[data-sh-pick="${first}"]`, await viewPt(0.7, 0.4));
  ok((await things()).length > n1, 'a starter model drags in by touch (' + first + ')');
  // keep the letter as My shapes, then drag that
  const ids = (await things()).map((q) => q.id);
  await ev((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), ids[0]);
  await page.click('[data-sh-group="mine"]');
  await page.fill('[data-sh-keep-name]', 'Touch test'); await page.click('[data-sh-keep-btn]'); await frame();
  const mine = await page.$eval('[data-sh-tiles] [data-sh-pick^="mine:"]', (b) => b.dataset.shPick).catch(() => null);
  ok(!!mine, 'a kept shape is on My shapes');
  if (mine) { n1 = (await things()).length; await touchDrag(`[data-sh-pick="${mine}"] canvas`, await viewPt(0.4, 0.55)); for (let i = 0; i < 30 && (await things()).length <= n1; i++) await sleep(200); ok((await things()).length > n1, 'a kept shape drags in by touch', mine + ' n1=' + n1 + ' ' + (await things()).length + ' ' + await ev(() => JSON.stringify(window.__log.slice(-8)) + ' ghosts=' + document.querySelectorAll('[data-sh-ghost]').length + ' sel=' + document.querySelector('[data-sh-pick^="mine:"]')?.outerHTML.slice(0, 300))); }
  if (mine) { const dd = await ev((p) => { const m = window.modelcraft.model, c = m.context([]).def; const before = c.insts.size; const dt = new DataTransfer(), b = document.querySelector('[data-sh-pick^="mine:"]'), o = window.modelcraft.ui.over; b.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); o.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: p.x, clientY: p.y })); return before + '->' + m.context([]).def.insts.size; }, await viewPt(0.2, 0.8)); console.log('  info mouse drop of the kept shape: ' + dd); }
  await page.click('[data-sh-group="recent"]');
  const rec = await page.$eval('[data-sh-tiles] [data-sh-pick]', (b) => b.dataset.shPick);
  n1 = (await things()).length;
  await touchDrag(`[data-sh-pick="${rec}"]`, await viewPt(0.6, 0.3));
  ok((await things()).length > n1, 'a recent entry drags in by touch (' + rec + ')');
  await shot('mw1091-5-all');

  // the number pad on the value box (numpad.js)
  await ev(() => { document.activeElement?.blur(); window.modelcraft.tools.set('rect'); });
  const vcb = await centre('[data-vcb]');
  await tp('touchStart', vcb.x, vcb.y); await tp('touchEnd', vcb.x, vcb.y);
  await page.waitForSelector('.cc-numpad', { timeout: 5000 }).catch(() => {});
  ok(await ev(() => !!document.querySelector('.cc-numpad') && document.querySelector('[data-vcb]').getAttribute('inputmode') === 'none'), 'a finger tap on the value box opens the number pad');

  await clear();
  await ev(() => { localStorage.removeItem('cc-mc-my-shapes'); localStorage.removeItem('cc-mc-recent-shapes'); });
} catch (e) {
  console.log('LOG ' + JSON.stringify(await ev(() => window.__log).catch(() => null)));
  ok(false, 'the run stopped', e.message.split('\n').slice(0, 4).join(' / '));
  await shot('mw1091-stopped').catch(() => {});
}
ok(problems.length === 0, 'no console errors in the whole run', problems.slice(0, 3).join(' | '));
console.log(`browser-shapes-touch-mw1091: ${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
