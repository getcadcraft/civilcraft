#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: heavy
// time-limit: 900
/**
 * bench-card-text.mjs: MW.960, text drawn by the graphics card. In the CadCraft lab build, in a real browser with a GPU:
 *   1 a page of text samples (faces, widths, slants, turns, alignments, masks, multi-line with stacked fractions) drawn with the
 *     setting off and on, compared pixel by pixel, and zoomed in
 *   2 a drawing with 50,000 texts: the pan frame time with the setting off and on
 *   3 the Settings choice, CARDTEXT and RENDERSTATS
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw960 --lab --timeout 900 -- tools/cadcraft-test/bench-card-text.mjs [--n 50000]
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const args = process.argv.slice(2);
const N = +(args[args.indexOf('--n') + 1] || 0) || 50000;
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m + (extra !== '' ? ' — ' + extra : '')); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw960', { recursive: true });
const save = (name, url) => fs.writeFileSync('tmp/mw960/' + name + '.png', Buffer.from(url.split(',')[1], 'base64'));

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if ((m.type() === 'error' && !/status of 429/.test(m.text())) || (m.type() === 'warning' && /glpaint|shader/i.test(m.text()))) errs.push(m.type() + ': ' + m.text()); });
await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => !!window.cadcraft?.view, null, { timeout: 90000 });
console.log('machine', JSON.stringify(await machine(page)));

const card = await page.evaluate(() => ({ on: window.cadcraft.view.glOn(), why: window.cadcraft.view.glWhyNot(), def: window.cadcraft.view.cardText }));
ok(card.on && card.def === true, 'the card draws here and the setting starts on', JSON.stringify(card));

// ---- 1. samples
await page.evaluate(() => {
  const { doc } = window.cadcraft;
  doc.change('mw960 samples', () => {
    const t = (x, y, s, o = {}) => doc.add({ type: 'text', x, y, h: 5, s, rot: 0, layer: '0', ...o });
    let y = 200;
    for (const font of [undefined, 'Arial', 'Times New Roman', 'Courier New', 'Verdana']) { t(0, y, (font || 'Drawing font') + ': The quick brown fox 0123456789 ÄÖÜ éàç ±Ø°', font ? { font } : {}); y -= 9; }
    for (const wf of [0.6, 1.4]) { t(0, y, 'Width factor ' + wf + ' ROOM 214 OFFICE', { wf }); y -= 9; }
    t(0, y, 'Slant 15 degrees AVATAR To', { obl: 15 * Math.PI / 180 }); t(110, y, 'centred', { ha: 'center' }); t(170, y, 'right', { ha: 'right' }); y -= 9;
    for (const h of [1.5, 2.5, 3.5, 8, 12]) { t(0, y, 'Height ' + h + ' mm SECTION A-A', { h }); y -= h + 4; }
    t(190, 120, 'turned 30', { rot: Math.PI / 6 }); t(190, 90, 'turned 90', { rot: Math.PI / 2 }); t(215, 90, 'colored', { color: 1 });
    doc.add({ type: 'line', layer: '0', x1: 110, y1: 60, x2: 230, y2: 60 });
    t(120, 58, 'MASKED over a line', { bgm: { color: 'bg', scale: 1.5 } });
    doc.add({ type: 'text', layer: '0', x: 120, y: 45, h: 5, rot: 0, s: 'First line of a note 1/2\nsecond line, underlined\nx^y 3/4 struck', mt: 'First line of a note \\S1/2;\\P\\Lsecond line, underlined\\l\\Px^y \\S3/4; \\Kstruck\\k', ww: 100, va: 'top' });
  });
  const v = window.cadcraft.view;
  v.grid = false; window.cadcraft.host.zoomWindow({ x: -5, y: 40 }, { x: 240, y: 210 });
  v.invalidate(true);
});
await page.waitForTimeout(1500);
const compare = async (name) => page.evaluate(async () => {
  const v = window.cadcraft.view;
  const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const shot = async (on) => {
    window.cadcraft.setTextCard(on); v._otherBase = true; v.invalidate(true); await frame(); await frame();
    const c = document.createElement('canvas'); c.width = v.base.width; c.height = v.base.height;   // as seen: on the drawing's background
    const g = c.getContext('2d'); g.fillStyle = v.colors.bg; g.fillRect(0, 0, c.width, c.height); g.drawImage(v.base, 0, 0);
    return { bg: v.colors.bg, px: g.getImageData(0, 0, c.width, c.height).data, url: c.toDataURL('image/png'), st: v.glInfo()?.text, w: c.width, h: c.height };
  };
  const off = await shot(false), on = await shot(true);
  const a = off.px, b = on.px, W = off.w, H = off.h, bg = [a[0], a[1], a[2]];
  const lum = (p, i) => (Math.abs(p[i] - bg[0]) + Math.abs(p[i + 1] - bg[1]) + Math.abs(p[i + 2] - bg[2])) / 3;
  let ink = 0, inkOn = 0, differ = 0, strong = 0, lost = 0, extra = 0;
  const near = (p, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && lum(p, (Y * W + X) * 4) > 40) return true; } return false; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, la = lum(a, i), lb = lum(b, i), d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    ink += la; inkOn += lb;
    if (d > 8) differ++;
    if (d > 96) strong++;
    if (la > 128 && !near(b, x, y)) lost++;      // a canvas letter pixel with nothing of the card's within one pixel
    if (lb > 128 && !near(a, x, y)) extra++;
  }
  return { bg: off.bg, off: off.url, on: on.url, st: on.st, differ: differ / (W * H), strong: strong / (W * H), lost, extra, weight: inkOn / ink };
});
const s1 = await compare();
save('samples-off', s1.off); save('samples-on', s1.on);
console.log('RESULT samples', JSON.stringify({ ...s1, off: undefined, on: undefined }));
ok(s1.st && s1.st.card >= 18 && s1.st.canvas === 0 && s1.st.glyphs > 200, 'the samples are drawn by the card', JSON.stringify(s1.st));
ok(s1.lost < 40 && s1.extra < 40, 'every letter pixel of one drawing is within a pixel of one in the other', 'lost ' + s1.lost + ', extra ' + s1.extra);
ok(s1.strong < 0.008 && s1.weight > 0.88 && s1.weight < 1.14, 'pixel difference below the bound: strongly different under 0.8 % of the picture, ink weight within 12 %', JSON.stringify({ strong: s1.strong, differ: s1.differ, weight: s1.weight }));

// zoomed in: letters near the card's largest size, and past it
for (const [name, span] of [['zoom-card', 120], ['zoom-large', 30]]) {
  await page.evaluate((span) => { const v = window.cadcraft.view; window.cadcraft.setTextCard(true); window.cadcraft.host.zoomWindow({ x: 0, y: 190 }, { x: span, y: 190 + span * 0.3 }); v.invalidate(true); }, span);
  await page.waitForTimeout(800);
  const z = await compare();
  save(name + '-off', z.off); save(name + '-on', z.on);
  console.log('RESULT', name, JSON.stringify({ ...z, off: undefined, on: undefined }));
  ok(z.strong < 0.006, name + ': zoomed in, the two pictures agree', 'strong ' + z.strong + ' card ' + z.st?.card + ' canvas ' + z.st?.canvas);
}

// ---- 2. the big drawing
await page.evaluate((N) => {
  const { doc, view: v } = window.cadcraft;
  doc.change('mw960 big', () => {
    for (const e of [...doc.all()]) doc.remove(e.id);
    const cols = 180;
    for (let i = 0; i < N; i++) doc.add({ type: 'text', x: (i % cols) * 30, y: Math.floor(i / cols) * 8, h: 8, s: ['ROOM ' + i, 'DOOR D-' + (i % 500), 'EL +' + (i % 97) + '.250', 'WALL TYPE W' + (i % 9)][i % 4], rot: 0, layer: '0' });
  });
  window.cadcraft.host.zoomExtents ? window.cadcraft.host.zoomExtents() : v.fit(); v.invalidate(true);
}, N);
await page.waitForTimeout(8000);
const first = await page.evaluate(async () => {   // the first picture with the card's text: the pieces are built and sent once
  const v = window.cadcraft.view, frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  window.cadcraft.setTextCard(true); v.caches = new WeakMap(); v.frzCaches = new WeakMap(); v._otherBase = true; v.invalidate(true); await frame();
  const s = v.glInfo().text;
  return { texts: s.card, built: s.built, buildMs: Math.round(s.buildMs) };
});
console.log('RESULT first draw', JSON.stringify(first));
const pan = async (on, reps, zoomK) => page.evaluate(async ({ on, reps, zoomK }) => {
  const v = window.cadcraft.view;
  const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  window.cadcraft.setTextCard(on);
  v.fit(); v.zoom = 0.2125 * zoomK;   // 8 units of text = 1.7 px at the first zoom: every text on screen is drawn
  v._otherBase = true; v.invalidate(true); await frame(); await frame(); await frame();
  const stat = (a) => { const s = [...a].sort((x, y) => x - y); return { p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1) }; };
  const fr = [], js = [], step = 6 / v.zoom;
  for (let k = 0; k < reps; k++) {   // a pan step drawn in full, to the frame
    v.cx += k % 2 ? -step : step * 2; const a = performance.now(); v._otherBase = true; v.invalidate(true); await frame(); fr.push(performance.now() - a);
  }
  for (let k = 0; k < reps; k++) {   // the same, to the pixels: a read makes the card finish
    v.cx += k % 2 ? -step : step * 2; const a = performance.now(); v.renderBase(); v.base.getContext('2d').getImageData(0, 0, 1, 1); js.push(performance.now() - a);
  }
  return { frame: stat(fr), render: stat(js), text: on ? v.glInfo()?.text : null, zoom: v.zoom, textPx: +(8 * v.zoom).toFixed(2), inView: window.cadcraft.doc.all().filter((e) => { const q = v.toScreen(e.x, e.y); return q.x >= 0 && q.y >= 0 && q.x <= v.w && q.y <= v.h; }).length };
}, { on, reps, zoomK });
for (const [name, k] of [['all 50,000 in view', 1], ['zoomed in 4×', 4]]) {
  const off = await pan(false, 20, k), on = await pan(true, 20, k);
  console.log('RESULT pan', name, JSON.stringify({ off, on, frameRatio: +(off.frame.p50 / on.frame.p50).toFixed(1), renderRatio: +(off.render.p50 / on.render.p50).toFixed(1) }));
  if (k === 1) ok(off.frame.p50 / on.frame.p50 >= 3, name + ': pan frame at least three times better with the setting on', `off ${off.frame.p50} ms, on ${on.frame.p50} ms (to the pixels: off ${off.render.p50}, on ${on.render.p50})`);
  else ok(on.frame.p50 <= off.frame.p50 * 1.1, name + ': no worse with the setting on', `off ${off.frame.p50} ms, on ${on.frame.p50} ms`);
}

// ---- 3. the setting, the variable, the report
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(500); };
const history = () => page.evaluate(() => document.querySelector('[data-history]').textContent);
await typeCmd('CARDTEXT'); await typeCmd('0');
ok(await page.evaluate(() => window.cadcraft.view.cardText === false && JSON.parse(localStorage.getItem('cadcraft.settings')).textCard === 'off'), 'CARDTEXT 0 turns it off and is remembered');
await typeCmd('RENDERSTATS');
ok((await history()).includes('CARDTEXT is 0'), 'RENDERSTATS says the canvas draws the text');
const radios = await page.evaluate(() => [...document.querySelectorAll('input[name="ccTextCard"]')].map((r) => [r.value, r.checked, r.closest('fieldset').querySelector('legend').textContent]));
ok(radios.length === 2 && radios.find((r) => r[0] === 'off')[1] === true && radios[0][2] === 'Text on the graphics card', 'Settings shows the choice, following CARDTEXT', JSON.stringify(radios));
await page.evaluate(() => document.querySelector('input[name="ccTextCard"][value="on"]').click());
await page.waitForTimeout(3000);
ok(await page.evaluate(() => window.cadcraft.view.cardText === true), 'the Settings choice turns it on again');
await typeCmd('RENDERSTATS');
ok(/Text: \d+ by the graphics card/.test(await history()), 'RENDERSTATS counts the texts the card drew', ((await history()).match(/Text: \d+ by the graphics card[^)]*\)[^S]*/) || [''])[0]);
ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '));

await browser.close();
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
