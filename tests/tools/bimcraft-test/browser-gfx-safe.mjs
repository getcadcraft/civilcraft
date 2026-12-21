#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/shell-test
/**
 * browser-gfx-safe.mjs: BimCraft safe graphics (MW.1058) on /lab/bimcraft, through the page.
 * Run on the workstation:  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1058 --lab --timeout 600 -- tools/bimcraft-test/browser-gfx-safe.mjs
 *   1  ?safe-graphics: attributes (antialias false), pixel ratio 1, the line, Look/Mood/Time held, no shadows
 *   2  the live view: WebGL 2, lowest quality, the note; the stored Drawn with is not overwritten
 *   3  without the word and with the box off: as before; tick the box (reload sentence); reload = as in 1; untick, reload = as before
 *   4  the 3D view fails at start (getContext removed): the message has the button; it stores the switch and reloads; with the switch on and the same failure: no button
 *   5  two faked webglcontextlost events: the button after the second only
 *   6  ?safe-graphics=0 with the box ticked: this load is not safe, the box stays ticked
 *   7  a bad stored value loads as off; with safe graphics on: a section with cut faces, picking in 3D, Save as IFC; no console errors
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/bimcraft-gfx-safe');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launch({ webgl: true });
async function fresh(init = null) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !(init && /Error creating WebGL context/.test(m.text())) && !(/status of 429/.test(m.text()) && /\/api\/(account|library)\//.test(m.location()?.url || '')) && !/Failed to load resource.*(429|404)/.test(m.text())) errors.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
  return { ctx, page };
}
const load = async (page, query = '') => {
  await page.goto(BASE + '/lab/bimcraft?space=paper' + query.replace('?', '&'), { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.bimcraftRt, null, { timeout: 90000 });
};
const openSample = async (page) => { await page.locator('[data-sample-open]').first().evaluate((b) => b.click()); };
const viewerReady = (page) => page.waitForFunction(() => { const v = document.querySelector('[data-canvas]')?.viewer; return v && !v.box.isEmpty(); }, null, { timeout: 120000 });
const status = (page) => page.evaluate(() => document.querySelector('[data-status]').textContent);
const gl = (page) => page.evaluate(() => {
  const c = document.querySelector('[data-canvas]'), v = c.viewer, a = v.renderer.getContext().getContextAttributes();
  return { antialias: a.antialias, stencil: a.stencil, preserve: a.preserveDrawingBuffer, pr: v.renderer.getPixelRatio(), dpr: window.devicePixelRatio, cw: c.width, ch: c.height, cssw: c.clientWidth, cssh: c.clientHeight, shadows: v.renderer.shadowMap.enabled,
    line: !document.querySelector('[data-safe-line]').hidden, lookDis: document.querySelector('[data-look-set]').disabled, moodDis: document.querySelector('[data-mood-set]').disabled, look: v.look, time: v.time };
});
const stored = (page, k) => page.evaluate((k) => localStorage.getItem(k), k);
const settingsBox = (page) => page.evaluate(() => { const i = document.querySelector('[data-app-settings] [name="bcSafeGraphics"]'); return i ? i.checked : null; });
const tick = (page) => page.evaluate(() => { const i = document.querySelector('[data-app-settings] [name="bcSafeGraphics"]'); i.click(); const h = document.querySelector('[data-app-settings] [data-safe-reload]'); return { checked: i.checked, hint: h && !h.hidden ? h.textContent.trim() : '' }; });


// ---- 1 + 2 ----
console.log('1. ?safe-graphics');
{
  const { ctx, page } = await fresh(() => { try { if (!localStorage.getItem('bimcraft.rtBackend')) localStorage.setItem('bimcraft.rtBackend', 'webgpu'); } catch { /* none */ } });
  await load(page, '?safe-graphics');
  await openSample(page); await viewerReady(page); await sleep(1500);
  const s = await gl(page);
  ok(s.antialias === false, 'getContextAttributes().antialias is false', JSON.stringify(s));
  ok(s.stencil === true && s.preserve === true, 'stencil and preserveDrawingBuffer stay');
  ok(s.pr === 1 && Math.abs(s.cw - s.cssw) <= 1 && Math.abs(s.ch - s.cssh) <= 1, 'pixel ratio 1: backing size equals CSS size', s.cw + 'x' + s.ch + ' vs ' + s.cssw + 'x' + s.cssh + ' dpr ' + s.dpr);
  ok(s.line, 'the line "Safe graphics is on" shows');
  ok(await page.locator('[data-safe-line]').innerText().then((t) => /Safe graphics is on/.test(t)), 'its words');
  ok(s.lookDis && s.moodDis, 'Look and Mood are disabled');
  const held = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; v.setLook('clay'); v.setTime(5); v.syncShadows(true); return { look: v.look, time: v.time, shadows: v.renderer.shadowMap.enabled, cast: v.sun.castShadow }; });
  ok(held.look === 'shaded' && held.time === 12 && !held.shadows && !held.cast, 'asking for Clay or an early hour does not take: plain look, no shadows', JSON.stringify(held));
  console.log('  ' + await machine(page).catch(() => 'machine?'));
  await page.screenshot({ path: path.join(OUT, '1-safe.png') });
  // 7: section with cut faces, picking, Save as IFC
  const cv = await page.evaluate(() => { const r = document.querySelector('[data-canvas]').getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; });
  const hit = await page.evaluate(([x, y]) => document.querySelector('[data-canvas]').viewer.hitAt(x, y), [cv.cx, cv.cy]);
  ok(hit && hit.id != null, '7: picking in 3D hits an element', String(hit && hit.id));
  await page.click('[data-toolbar] [data-toggle="section"]');
  await sleep(1500);
  const sec = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer; return { planes: v.clip.length, caps: v.caps.length }; });
  ok(sec.planes >= 1 && sec.caps > 0, '7: a section shows with filled cut faces (stencil caps)', JSON.stringify(sec));
  await page.screenshot({ path: path.join(OUT, '1-section.png') });
  await page.click('[data-toolbar] [data-toggle="section"]');
  // an edit makes Save as IFC available: select the picked element and delete it
  await page.mouse.click(cv.cx, cv.cy);
  await sleep(500);
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => !document.querySelector('[data-save]').disabled, null, { timeout: 30000 }).catch(() => {});
  await sleep(1500);
  let dl = null;
  for (let tries = 0; tries < 3 && !dl; tries++) [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click('[data-save]').catch(() => null)]);
  const bytes = dl ? fs.statSync(await dl.path()).size : 0;
  ok(bytes > 1000, '7: Save as IFC gives a file', dl ? dl.suggestedFilename() + ' ' + bytes : 'no download: ' + await status(page));
  // 2: the live view
  await page.evaluate(() => window.bimcraftRt.open());
  await page.waitForFunction(() => { const v = document.querySelector('.rt-live')?.rtView; return v && v.rt && v.builds > 0 && !document.querySelector('.rt-live-msg'); }, null, { timeout: 150000 });
  const lv = await page.evaluate(() => { const v = document.querySelector('.rt-live').rtView, note = v.el.querySelector('.rt-live-note'), sel = [...v.el.querySelectorAll('.rt-live-bar label')]; const q = sel.find((l) => l.textContent.startsWith('Quality')).querySelector('select'), d = sel.find((l) => l.textContent.startsWith('Drawn with')).querySelector('select'); return { backend: v.rt.info.backend, status: v.el.querySelector('.rt-live-status').textContent, note: note.hidden ? '' : note.textContent, quality: q.value, drawn: d.value, stored: localStorage.getItem('bimcraft.rtBackend') }; });
  ok(lv.backend === 'webgl2', '2: the live view is drawn with WebGL 2', lv.status);
  ok(lv.quality === 'low' && /Low/.test(lv.status), '2: lowest quality', lv.quality);
  ok(/Safe graphics is on/.test(lv.note), '2: the note says safe graphics chose it', lv.note);
  ok(lv.stored === 'webgpu', '2: the stored Drawn with choice is not overwritten', String(lv.stored));
  await page.screenshot({ path: path.join(OUT, '2-live.png') });
  await ctx.close();
}

// ---- 3 + 6 ----
console.log('3. the box, and ?safe-graphics=0');
{
  const { ctx, page } = await fresh();
  await load(page);
  await openSample(page); await viewerReady(page); await sleep(1000);
  let s = await gl(page);
  ok(s.antialias === true && !s.line && !s.lookDis && s.pr === Math.min(s.dpr, 2), '3: without the word and with the box off: as before', JSON.stringify(s));
  ok(await settingsBox(page) === false, '3: the box is unticked');
  await page.evaluate(() => document.querySelector('[data-settings-open]').click());
  const t = await tick(page);
  ok(t.checked && /Takes effect when the page is loaded again/.test(t.hint), '3: ticking shows the reload sentence', t.hint);
  ok(await stored(page, 'bimcraft.safeGraphics') === '1', '3: the choice is stored');
  await page.screenshot({ path: path.join(OUT, '3-settings.png') });
  await load(page); await openSample(page); await viewerReady(page); await sleep(1000);
  s = await gl(page);
  ok(s.antialias === false && s.line && s.pr === 1, '3: after the reload: as in 1', JSON.stringify(s));
  ok(await settingsBox(page) === true, '3: the box shows ticked');
  // 6
  await load(page, '?safe-graphics=0'); await openSample(page); await viewerReady(page); await sleep(1000);
  s = await gl(page);
  ok(s.antialias === true && !s.line && s.pr === Math.min(s.dpr, 2), '6: ?safe-graphics=0 with the box ticked: this load is not safe', JSON.stringify(s));
  ok(await settingsBox(page) === true && await stored(page, 'bimcraft.safeGraphics') === '1', '6: the box stays ticked and stored');
  // untick, reload
  await page.evaluate(() => document.querySelector('[data-settings-open]').click());
  const u = await tick(page);
  ok(!u.checked && await stored(page, 'bimcraft.safeGraphics') === null, '3: unticking removes the stored value');
  await load(page); await openSample(page); await viewerReady(page); await sleep(1000);
  s = await gl(page);
  ok(s.antialias === true && !s.line, '3: untick and reload: as before', JSON.stringify(s));
  await ctx.close();
}

// ---- 4 ----
console.log('4. the 3D view fails at start');
{
  const { ctx, page } = await fresh(() => {
    const g = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...a) { if (/webgl/i.test(String(type))) return null; return g.call(this, type, ...a); };
  });
  await load(page);
  await openSample(page);
  await page.waitForFunction(() => /would not start 3D graphics/.test(document.querySelector('[data-status]').textContent), null, { timeout: 90000 });
  ok(await page.locator('[data-status] button[data-safe-start]').count() === 1, '4: the message has the button', await status(page));
  ok(/Start again with safe graphics/.test(await page.locator('[data-status] [data-safe-start]').innerText()), '4: its words');
  ok(await page.locator('[data-status] a.bc-status-help').count() === 1, '4: the help link is still there');
  await page.screenshot({ path: path.join(OUT, '4-failed.png') });
  const nav = page.waitForNavigation({ waitUntil: 'load', timeout: 60000 });
  await page.click('[data-status] [data-safe-start]');
  await nav;
  ok(await stored(page, 'bimcraft.safeGraphics') === '1', '4: pressing it stored the switch and reloaded');
  await page.waitForFunction(() => window.bimcraftRt, null, { timeout: 90000 });
  await openSample(page);
  await page.waitForFunction(() => /would not start 3D graphics/.test(document.querySelector('[data-status]').textContent), null, { timeout: 90000 });
  ok(await page.locator('[data-status] button[data-safe-start]').count() === 0 && await page.locator('[data-status] a.bc-status-help').count() === 1, '4: with the switch already on and the same failure: the message with the link and no button');
  await page.screenshot({ path: path.join(OUT, '4-failed-safe.png') });
  await ctx.close();
}

// ---- 5 ----
console.log('5. two lost drawing surfaces');
{
  const { ctx, page } = await fresh();
  await load(page);
  await openSample(page); await viewerReady(page); await sleep(1000);
  const fire = () => page.evaluate(() => document.querySelector('[data-canvas]').dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await fire(); await sleep(500);
  ok(await page.locator('[data-status] [data-safe-start]').count() === 0, '5: after one event nothing new');
  await fire(); await sleep(500);
  ok(await page.locator('[data-status] [data-safe-start]').count() === 1, '5: after two events the button is offered', await status(page));
  await page.screenshot({ path: path.join(OUT, '5-lost.png') });
  await ctx.close();
}

// ---- 7: a bad stored value ----
console.log('7. a bad stored value');
{
  const { ctx, page } = await fresh(() => { try { localStorage.setItem('bimcraft.safeGraphics', '{"x":true}'); } catch { /* none */ } });
  await load(page);
  await openSample(page); await viewerReady(page); await sleep(1000);
  const s = await gl(page);
  ok(s.antialias === true && !s.line, '7: a bad stored value loads as off', JSON.stringify(s));
  ok(await settingsBox(page) === false, '7: the box is unticked');
  await ctx.close();
}

ok(errors.length === 0, 'no page or console errors', errors.slice(0, 5).join(' | '));
await browser.close();
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
