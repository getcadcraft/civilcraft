#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-laywalk.mjs — MW.24 LAYWALK, the nine acceptance steps of docs/market-builds/MW.24.md against the lab CadCraft, headless.
 *
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-laywalk.mjs [--shots dir]
 *
 * Run as root (test admin through tools/cadcraft-test/admin.php, disabled again at the end). What is drawn is read from the
 * screen's pixels (an object's place on the canvas), not from the program's own state.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const a = process.argv.slice(2), SHOTS = a.includes('--shots') ? a[a.indexOf('--shots') + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((x, y) => parseInt(y.split('-')[1]) - parseInt(x.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session', 'laywalk'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const sleep = (ms) => page.waitForTimeout(ms);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await sleep(250); };

/** Is there ink on the screen at drawing point (x, y)? Reads the pixels of a screenshot around it, against an empty corner of the stage. */
async function ink(x, y) {
  const p = await page.evaluate(([x, y]) => { const s = window.cadcraft.view.toScreen(x, y), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y, w: r.width, h: r.height, l: r.left, t: r.top }; }, [x, y]);
  const buf = await page.screenshot({ clip: { x: Math.max(0, p.x - 6), y: Math.max(0, p.y - 6), width: 13, height: 13 } });
  const bg = await page.screenshot({ clip: { x: p.l + 4, y: p.t + 4, width: 3, height: 3 } });
  return page.evaluate(async ([a, b]) => {
    const px = async (b64) => { const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d'); g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height).data; };
    const d = await px(a), ref = await px(b);
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]) > 90) n++;
    return n > 3;
  }, [buf.toString('base64'), bg.toString('base64')]);
}
const state = () => page.evaluate(() => { const d = window.cadcraft.doc; return { undo: d.undoStack.length, dirty: d.dirty, on: [...d.layers.values()].filter((l) => l.on).map((l) => l.name).sort().join(), cur: d.current.layer }; });
const rowNames = () => page.$$eval('[data-lw-item]', (n) => n.map((e) => e.dataset.lwItem));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'laywalk-' + n + '.png') }); };

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc && !!window.cadcraft?.view);
  await page.evaluate(() => document.querySelectorAll('.cc-hint, .nh-offer').forEach((n) => n.remove()));
  // the drawing: A two lines, B a circle, C nothing
  await page.evaluate(() => {
    const { doc, view } = window.cadcraft;
    doc.setLayer('A', { color: 1 }); doc.setLayer('B', { color: 3 }); doc.setLayer('C', { color: 5 });
    doc.change('seed', () => {
      doc.add({ type: 'line', layer: 'A', x1: 0, y1: 0, x2: 100, y2: 0 }); doc.add({ type: 'line', layer: 'A', x1: 0, y1: 40, x2: 100, y2: 40 });
      doc.add({ type: 'circle', layer: 'B', cx: 200, cy: 20, r: 20 });
    });
    view.grid = false; doc.markSaved();
  });
  // the window floats over the right of the stage: keep the drawing on the left, clear of it
  const leftOf = async () => { await typeCmd('ZOOM'); await page.keyboard.type('E'); await page.keyboard.press('Enter'); await sleep(300); await page.evaluate(() => { const v = window.cadcraft.view; v.zoom *= 0.6; v.cx += 330 / v.zoom; v.invalidate(true); }); await sleep(300); };
  await leftOf();
  const drawn = async () => ({ a1: await ink(50, 0), a2: await ink(50, 40), b: await ink(220, 20) });
  const all = await drawn();
  ok(all.a1 && all.a2 && all.b, 'before the walk the two lines and the circle show', JSON.stringify(all));
  const s0 = await state();

  // 1. LAYWALK lists 0, A (2), B (1), C (0, empty)
  await typeCmd('LAYWALK');
  await page.waitForSelector('[data-lay-walk]');
  const rows = await page.$$eval('[data-lw-item]', (n) => n.map((e) => [e.dataset.lwItem, e.dataset.lwCount, e.dataset.lwEmpty]));
  ok(JSON.stringify(rows) === JSON.stringify([['0', '0', '1'], ['A', '2', '0'], ['B', '1', '0'], ['C', '0', '1']]), '1. the window lists 0 (empty), A (2), B (1), C (0, marked empty)', JSON.stringify(rows));
  await shot('1-open');

  // 2. click A: only the lines; arrow down: only the circle; nothing else moved
  await page.click('[data-lw-item="A"]'); await sleep(300);
  let d = await drawn();
  ok(d.a1 && d.a2 && !d.b, '2. click A: only the two lines show', JSON.stringify(d));
  await shot('2-A');
  await page.keyboard.press('ArrowDown'); await sleep(300);
  d = await drawn();
  ok(!d.a1 && !d.a2 && d.b, '2. arrow down: only the circle shows', JSON.stringify(d));
  let s = await state();
  ok(s.undo === s0.undo && s.dirty === false && s.on === s0.on, '2. no undo step, drawing not marked changed, layer switches unmoved', JSON.stringify([s0, s]));

  // 3. layer B off in the table: the circle shows while walked
  await page.evaluate(() => window.cadcraft.doc.setLayer('B', { on: false })); await sleep(300);
  d = await drawn();
  ok(d.b, '3. layer B off in the Layers panel: the circle is shown while walked');
  await page.evaluate(() => window.cadcraft.doc.undo()); await sleep(300);

  // 4. Ctrl+click A and B, then the filter
  await page.click('[data-lw-item="A"]');
  await page.click('[data-lw-item="B"]', { modifiers: ['Control'] }); await sleep(300);
  d = await drawn();
  ok(d.a1 && d.a2 && d.b, '4. Ctrl+click A and B: both show', JSON.stringify(d));
  await page.fill('[data-lw-filter]', 'a*'); await sleep(200);
  ok(JSON.stringify(await rowNames()) === '["A"]', '4. filter a*: only A is listed', JSON.stringify(await rowNames()));
  await page.fill('[data-lw-filter]', ''); await sleep(200);

  // 5. Select objects, pick the circle, Enter
  await page.click('[data-lw-item="A"]'); await sleep(200);
  await page.click('[data-lw-select]'); await sleep(400);
  const pt = await page.evaluate(() => { const s = window.cadcraft.view.toScreen(220, 20), r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; });
  await page.mouse.move(pt.x, pt.y); await page.mouse.click(pt.x, pt.y); await sleep(200);
  await page.keyboard.press('Enter'); await sleep(500);
  const sel = await page.$$eval('[data-lw-item].is-sel', (n) => n.map((e) => e.dataset.lwItem));
  d = await drawn();
  ok(sel.join() === 'B' && d.b && !d.a1, '5. Select objects, pick the circle, Enter: B is marked and shown', JSON.stringify({ sel, d }));

  // 6. draw a line with LINE and zoom with the wheel while the window is open
  const n0 = await page.evaluate(() => window.cadcraft.doc.model.size);
  await typeCmd('LINE'); await page.keyboard.type('300,0'); await page.keyboard.press('Enter'); await page.keyboard.type('400,0'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await sleep(300);
  const n1 = await page.evaluate(() => window.cadcraft.doc.model.size);
  const k0 = await page.evaluate(() => window.cadcraft.view.zoom);
  await page.evaluate(async () => { const el = document.querySelector('[data-over]'), r = el.getBoundingClientRect(); for (let i = 0; i < 6; i++) { el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaY: -100, deltaMode: 0 })); await new Promise((f) => setTimeout(f, 30)); } });
  await sleep(300);
  const k1 = await page.evaluate(() => window.cadcraft.view.zoom);
  ok(n1 === n0 + 1 && k1 !== k0 && await page.isVisible('[data-lay-walk]'), '6. LINE draws and the wheel zooms while the window is open', JSON.stringify({ n0, n1, k0, k1 }));
  await page.evaluate(() => { const d = window.cadcraft.doc; d.undo(); d.markSaved(); });
  await leftOf();
  await shot('6-open');

  // 7. close with Restore ticked: as before; then keep: A on, others off, one undo
  s = await state();
  await page.click('[data-lw-close]'); await sleep(400);
  d = await drawn(); const sr = await state();
  ok(!await page.isVisible('[data-lay-walk]') && d.a1 && d.a2 && d.b && sr.undo === s0.undo && sr.on === s0.on, '7. close with Restore on exit ticked: everything looks as before', JSON.stringify({ d, sr, s0 }));
  await typeCmd('LAYWALK'); await page.waitForSelector('[data-lay-walk]');
  await page.click('[data-lw-item="A"]'); await sleep(200);
  await page.uncheck('[data-lw-restore]');
  await page.click('[data-lw-close]'); await sleep(400);
  const sk = await state();
  d = await drawn();
  ok(sk.on === 'A' && sk.undo === s0.undo + 1 && sk.cur === 'A' && d.a1 && !d.b, '7. untick, close: A on, the others off, one undo step, A current', JSON.stringify({ sk, d }));
  await page.evaluate(() => window.cadcraft.doc.undo()); await sleep(300);
  const su = await state();
  ok(su.on === s0.on && su.undo === s0.undo && su.cur === s0.cur, '7. one Undo brings the layers back', JSON.stringify({ su, s0 }));

  // 8. purge C; 0 and the current layer cannot be ticked
  await typeCmd('LAYWALK'); await page.waitForSelector('[data-lay-walk]');
  const dis = await page.$$eval('[data-lw-tick]', (n) => Object.fromEntries(n.map((e) => [e.dataset.lwTick, e.disabled])));
  ok(dis['0'] === true && dis.C === false && dis.A === true, '8. layer 0 and layers with objects cannot be ticked; empty C can', JSON.stringify(dis));
  await page.check('[data-lw-tick="C"]');
  const u8 = (await state()).undo;
  await page.click('[data-lw-purge]'); await sleep(400);
  const tbl = await page.evaluate(() => [...window.cadcraft.doc.layers.keys()].join());
  ok(!(await rowNames()).includes('C') && !tbl.includes('C') && (await state()).undo === u8 + 1, '8. Purge: C is gone from the list and the layer table, one undo step', tbl);
  await page.evaluate(() => window.cadcraft.doc.undo()); await sleep(400);
  ok((await rowNames()).includes('C'), '8. one Undo brings C back (the list follows)');
  await page.focus('[data-lw-list]'); await page.keyboard.press('Escape'); await sleep(300);
  ok(!await page.isVisible('[data-lay-walk]'), 'Esc in the window closes it');
  // the current layer cannot be ticked either
  await page.evaluate(() => { const d = window.cadcraft.doc; d.setLayer('D', { color: 2 }); const s = d.layerState(); s.current = 'D'; d.change('cur', () => d.setLayerState(s)); });
  await typeCmd('LAYWALK'); await page.waitForSelector('[data-lay-walk]');
  ok(await page.$eval('[data-lw-tick="D"]', (e) => e.disabled), '8. the current layer (empty D) cannot be ticked');
  await page.keyboard.press('Escape'); await sleep(200);

  // 9. Tools menu of the Layers panel
  const opened = await page.evaluate(() => { const b = document.querySelector('.cc-menu-list [data-cmd="LAYWALK"]'); if (!b) return 'no entry'; const t = b.textContent.trim(); b.closest('details')?.setAttribute('open', ''); return t; });
  ok(/Layer walk/.test(opened), '9. the Layers panel Tools menu has "Layer walk"', opened);
  await page.click('.cc-menu-list [data-cmd="LAYWALK"]'); await sleep(500);
  ok(await page.isVisible('[data-lay-walk]'), '9. it opens the same window');
  await shot('9-menu');
  await page.keyboard.press('Escape');
  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' }); } catch {}
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
