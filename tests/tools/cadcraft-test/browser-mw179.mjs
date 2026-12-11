#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw179.mjs — the right-button drag menu and COPY Measure / Divide (0.14 MW.179; rightdrag-ui.js) in /lab/cadcraft,
 * headless, with real mouse events (button 2 down, moves, up) and typed commands.
 *
 *   flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-mw179.mjs [--shots <dir>]
 *
 * Run as root (test admin cctest+cadcraft@projectz.xyz).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400 && (r.status() !== 429 || r.url().includes('/assets/'))) problems.push(r.status() + ' ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const ents = () => page.evaluate(() => [...window.cadcraft.doc.all()].map((e) => JSON.parse(JSON.stringify(e))));
const undoCount = () => page.evaluate(() => window.cadcraft.doc.undoStack.length);
const history = () => page.evaluate(() => document.body.innerText);
const clear = () => page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); window.cadcraft.host.setSelection(new Set()); });
const selectAll = () => page.evaluate(() => window.cadcraft.host.setSelection(new Set([...window.cadcraft.doc.all()].map((e) => e.id))));
const selected = () => page.evaluate(() => window.cadcraft.host.selection.size);
const zoomTo = async (a, b) => { await typeCmd('ZOOM'); await typeCmd('W'); await typeCmd(a); await typeCmd(b); };
/** The page position of a drawing point. */
const at = (x, y) => page.evaluate(([x, y]) => { const s = window.cadcraft.view.toScreen(x, y); const o = [...document.querySelectorAll('canvas[data-own-crosshair]')].pop().getBoundingClientRect(); return { x: o.left + s.x, y: o.top + s.y }; }, [x, y]);
const viewState = () => page.evaluate(() => { const v = window.cadcraft.view, p = v.toScreen(0, 0); return { x: p.x, y: p.y, z: v.zoom }; });
const menu = () => page.locator('[data-ctx-menu="rightdrag"]');
const rdrag = async (from, to, { release = true } = {}) => {
  const a = await at(...from), b = await at(...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.waitForTimeout(150);
  if (release) { await page.mouse.up({ button: 'right' }); await page.waitForTimeout(250); }
};
const setOff = (names) => page.evaluate((n) => { for (const k of n) { const b = document.querySelector(`[data-toggle="${k}"]`); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); } }, names);
const draw = async () => {
  await clear();
  await typeCmd('CIRCLE'); await typeCmd('100,100'); await typeCmd('10');
  await typeCmd('LINE'); await typeCmd('130,90'); await typeCmd('@0,30'); await typeCmd('');
  await selectAll();
};
const circleOf = (es) => es.find((e) => e.type === 'circle');

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await setOff(['osnap', 'ortho', 'polar', 'gsnap', 'dyn']);
  await clear();
  await zoomTo('0,0', '300,200');

  console.log('\n== 1. drag with the right button: menu; Move here; one Undo');
  await draw();
  const n0 = await undoCount();
  await rdrag([110, 100], [160, 100], { release: false });
  const ghost = await page.evaluate(() => (window.cadcraft.view.state.preview || []).map((e) => e.type).sort().join());
  ok(ghost === 'circle,line', 'the circle and the line follow the pointer', ghost);
  await shot('1-dragging');
  await page.mouse.up({ button: 'right' }); await page.waitForTimeout(250);
  const labels = await menu().locator('button').allInnerTexts();
  ok(labels.map((s) => s.trim()).join('|') === 'Move here|Copy here|Paste as block|Cancel', 'four choices', labels.join('|'));
  ok((await ents()).length === 2 && near(circleOf(await ents()).cx, 100) && (await undoCount()) === n0, 'nothing changed yet');
  await shot('1-menu');
  await menu().locator('[data-rdrag="move"]').click(); await page.waitForTimeout(300);
  let es = await ents();
  ok(es.length === 2 && near(circleOf(es).cx, 150, 0.6) && near(es.find((e) => e.type === 'line').x1, 180, 0.6), 'Move here: both moved by 50', JSON.stringify(es));
  ok((await undoCount()) === n0 + 1, 'one undo step', (await undoCount()) - n0);
  await typeCmd('U');
  es = await ents();
  ok(es.length === 2 && near(circleOf(es).cx, 100) && near(es.find((e) => e.type === 'line').x1, 130), 'one Undo puts them back');

  console.log('\n== 2. Copy here (by keyboard), Paste as block');
  await selectAll();
  const n1 = await undoCount();
  await rdrag([110, 100], [160, 100]);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  es = await ents();
  ok(es.length === 4 && es.filter((e) => e.type === 'circle').some((e) => near(e.cx, 150, 0.6)) && es.filter((e) => e.type === 'circle').some((e) => near(e.cx, 100)), 'arrow down and Enter: Copy here made copies at the release point', JSON.stringify(es));
  ok((await undoCount()) === n1 + 1 && !(await page.evaluate(() => window.cadcraft.engine?.busy ?? false)), 'one undo step, no command left running');
  await typeCmd('U');
  ok((await ents()).length === 2, 'one Undo removes the copies');
  await selectAll();
  const n2 = await undoCount();
  await rdrag([110, 100], [160, 100]);
  await menu().locator('[data-rdrag="block"]').hover(); await page.waitForTimeout(500);
  const tip = await page.evaluate(() => document.querySelector('.tooltip')?.innerText || document.querySelector('[data-rdrag="block"]').title);
  ok(/originals stay/i.test(tip), 'the tooltip says the originals stay', tip);
  await shot('2-tooltip');
  await menu().locator('[data-rdrag="block"]').click(); await page.waitForTimeout(300);
  es = await ents();
  const ins = es.find((e) => e.type === 'insert');
  ok(es.length === 3 && !!ins && near(ins.x - 110, 50, 0.6) && near(circleOf(es).cx, 100), 'one block reference at the release point, the originals in place', JSON.stringify(es));
  ok((await undoCount()) === n2 + 1, 'one undo step');
  await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), ins?.id);
  await typeCmd('LIST'); await page.waitForTimeout(300);
  ok(new RegExp('block', 'i').test(await history()) && (await history()).includes(ins?.block || '\u0000'), 'LIST shows a block', ins?.block);
  await shot('2-block');
  await page.keyboard.press('Escape');
  await typeCmd('U');
  ok((await ents()).length === 2, 'one Undo removes the block reference');

  console.log('\n== cancel: Escape, a click elsewhere, Escape while dragging');
  await selectAll();
  const n3 = await undoCount();
  await rdrag([110, 100], [160, 100]);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok((await menu().count()) === 0 && (await selected()) === 2, 'Escape closes the menu, the selection stays');
  await rdrag([110, 100], [160, 100]);
  const far = await at(40, 40); await page.mouse.click(far.x, far.y); await page.waitForTimeout(150);
  ok((await menu().count()) === 0 && (await selected()) === 2, 'a click elsewhere cancels and does nothing else');
  await rdrag([110, 100], [160, 100], { release: false });
  await page.keyboard.press('Escape'); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(250);
  ok((await menu().count()) === 0 && near(circleOf(await ents()).cx, 100) && (await undoCount()) === n3, 'Escape during the drag: nothing happens');

  console.log('\n== 3. empty space pans; a right click is as before');
  await selectAll();
  let v0 = await viewState();
  await rdrag([40, 40], [60, 40]);
  let v1 = await viewState();
  ok((await menu().count()) === 0 && v1.x - v0.x > 20 && near(v1.z, v0.z), 'a drag from empty space pans', JSON.stringify([v0, v1]));
  await zoomTo('0,0', '300,200');
  await selectAll();
  const c = await at(110, 100);
  await page.mouse.move(c.x, c.y); await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(300);
  ok((await menu().count()) === 0 && near(circleOf(await ents()).cx, 100), 'a right click on the selection opens no drag menu');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  console.log('\n== snaps at the release point');
  await draw();
  await page.evaluate(() => { const b = document.querySelector('[data-toggle="osnap"]'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await rdrag([130, 90], [131, 121]);
  await menu().locator('[data-rdrag="copy"]').click(); await page.waitForTimeout(300);
  es = await ents();
  ok(es.some((e) => e.type === 'line' && near(e.x1, 130) && near(e.y1, 120)), 'press and release snap to the line ends: the copy starts exactly at the other end', JSON.stringify(es.filter((e) => e.type === 'line')));
  await setOff(['osnap']);

  console.log('\n== 4. Settings: search "right", pan');
  await draw();
  await page.evaluate(() => { const d = document.querySelector('[data-app-settings]'); if (!d.open) d.showModal(); });
  await page.locator('[data-settings-search]').fill('right');
  await page.waitForTimeout(300);
  const set = page.locator('[data-cc-rightdrag-set]');
  ok(await set.isVisible(), 'searching "right" shows the setting');
  await shot('4-settings');
  await set.locator('label', { hasText: 'Pan' }).click();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (await page.locator('[data-app-settings][open]').count()) await page.evaluate(() => document.querySelector('[data-app-settings]').close());
  await selectAll();
  v0 = await viewState();
  await rdrag([110, 100], [130, 100]);
  v1 = await viewState();
  ok((await menu().count()) === 0 && v1.x - v0.x > 20 && near(circleOf(await ents()).cx, 100), 'set to pan: the drag on a selection pans', JSON.stringify([v0, v1]));
  await page.evaluate(() => localStorage.removeItem('cadcraft.settings'));

  console.log('\n== 5. COPY Measure');
  await clear(); await zoomTo('-1000,-4000', '10000,4000');
  await typeCmd('CIRCLE'); await typeCmd('0,0'); await typeCmd('200');
  await selectAll();
  const xs = async () => (await ents()).map((e) => Math.round(e.cx * 1e6) / 1e6).sort((a, b) => a - b).join();
  await typeCmd('COPY'); await typeCmd('0,0'); await typeCmd('M'); await typeCmd('2000');
  const m = await at(7000, 0); await page.mouse.move(m.x, m.y); await page.waitForTimeout(300);
  ok((await page.evaluate(() => window.cadcraft.view.state.preview.length)) === 3, 'preview under the pointer: three copies at 7000');
  await shot('5-measure-preview');
  await typeCmd('9000,0'); await typeCmd('');
  ok((await xs()) === '0,2000,4000,6000,8000', 'copies at 2000, 4000, 6000, 8000', await xs());
  await typeCmd('U');
  ok((await xs()) === '0', 'one Undo removes the set', await xs());

  console.log('\n== 6. COPY Divide, End yes and no');
  await selectAll();
  await typeCmd('COPY'); await typeCmd('0,0'); await typeCmd('D'); await typeCmd('4'); await typeCmd('8000,0'); await typeCmd('');
  ok((await xs()) === '0,2000,4000,6000,8000', 'D 4: copies at 2000 … 8000', await xs());
  await typeCmd('U');
  await selectAll();
  await typeCmd('COPY'); await typeCmd('0,0'); await typeCmd('D'); await typeCmd('4'); await typeCmd('E'); await typeCmd('N');
  await shot('6-divide-prompt');
  await typeCmd('8000,0'); await typeCmd('');
  ok((await xs()) === '0,2000,4000,6000', 'End No: 2000, 4000, 6000', await xs());
  await typeCmd('U');
  ok((await xs()) === '0', 'one Undo removes the set', await xs());
  console.log('\n== the prompt at the pointer');
  await page.evaluate(() => { const b = document.querySelector('[data-toggle="dyn"]'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await selectAll();
  await typeCmd('COPY'); await typeCmd('0,0');
  const dp = await at(3000, -2000); await page.mouse.move(dp.x, dp.y); await page.waitForTimeout(300);
  ok(((await history()).match(/Measure/g) || []).length >= 2, 'dynamic input shows Measure and Divide too');
  await shot('7-dyn');
  await page.keyboard.press('Escape');
  await setOff(['dyn']);
  ok(!(await history()).includes('DRAGDROP'), 'the internal drag step is not echoed');
  ok(problems.length === 0, 'no page errors, no app file failed', problems.join(' | '));
} catch (err) {
  ok(false, 'the run stopped', err.stack);
  await shot('stopped');
} finally {
  await browser.close();
}
console.log(`\nbrowser-mw179: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
