// SPDX-License-Identifier: Apache-2.0
/**
 * browser-mw853.mjs — BESTFIT (best fit over point pairs) in the CadCraft lab build, in a real browser.
 * The fit's Node checks are the "Best fit onto points" section of bin/test-cadcraft.mjs.
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw853 --lab --timeout 900 -- tools/cadcraft-test/browser-mw853.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw853', { recursive: true });

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400) console.log('  note: HTTP ' + r.status() + ' ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const wait = (n = 250) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const types = async (...l) => { for (const s of l) await typeCmd(s); };
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const running = () => cc(() => window.cadcraft.engine.running);
const idle = async () => { for (let i = 0; i < 4 && await running(); i++) { await page.keyboard.press('Escape'); await wait(); } };
const pts = () => cc(() => window.cadcraft.doc.all().flatMap((e) => e.pts ? e.pts.map((p) => [p.x, p.y]) : e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : [[e.cx, e.cy]]));
const has = (list, x, y, t = 1e-6) => list.some((p) => Math.abs(p[0] - x) < t && Math.abs(p[1] - y) < t);
const undoCount = () => cc(() => window.cadcraft.doc.undoStack.length);
const fact = (k) => page.textContent(`[data-best-fit] [data-fit-value="${k}"]`).catch(() => null);
const rows = () => page.$$eval('[data-best-fit] tbody tr', (l) => l.map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent)));
const step = async (name, fn) => { console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e.stack || e.message).slice(0, 700)); console.log('  history: ' + (await history()).slice(-600)); } };
const fresh = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft?.doc);
  await cc(() => { const d = window.cadcraft.doc; if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); d.undoStack.length = 0; d.redoStack.length = 0; });
  await wait(600);
};
const selectAll = () => cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
const c30 = Math.sqrt(3) / 2;
// typed points are absolute with # (with Dynamic input on, a plain x,y after a point is relative)
const dest = (x, y, extra = 0) => `#${100 + 2 * (c30 * x - 0.5 * y) + extra},${50 + 2 * (0.5 * x + c30 * y)}`;
const fourPairs = () => ['#-10,-10', dest(-10, -10), '#10,-10', dest(10, -10), '#10,10', dest(10, 10, 1), '#-10,10', dest(-10, 10), ''];

try {
  await fresh();

  await step('1 menu, four pairs, the panel, Apply, one Undo', async () => {
    await types('REC', '#-10,-10', '#10,10');
    await selectAll();
    await page.click('[data-tb-key="Modify"] details summary').catch(() => {});
    const entry = await page.$('[data-cmd="BESTFIT"]');
    ok(!!entry && await entry.isVisible(), 'Modify has "Best fit onto points"', entry ? (await entry.textContent()) : 'no entry');
    await page.screenshot({ path: 'tmp/mw853/0-menu.png' });
    if (entry && await entry.isVisible()) await entry.click(); else await typeCmd('BESTFIT');
    await wait(400);
    ok(await running() === 'BESTFIT', 'the command is running', await running());
    const before = await undoCount();
    await types(...fourPairs());
    await page.waitForSelector('[data-best-fit]', { timeout: 5000 });
    await page.screenshot({ path: 'tmp/mw853/1-four-pairs.png' });
    // one point 1 unit off on a square of half-width 10: z = 2e^(i30) + (1 - i)/80, residuals 0, √2/4, 1/2, √2/4
    const k = Math.hypot(Math.sqrt(3) + 0.0125, 0.9875), a = Math.atan2(0.9875, Math.sqrt(3) + 0.0125) * 180 / Math.PI;
    ok(Math.abs(+await fact('scale') - k) < 1e-7, 'panel: scale', await fact('scale') + ' want ' + k);
    ok(Math.abs(parseFloat(await fact('rotation')) - a) < 1e-5, 'panel: rotation', await fact('rotation') + ' want ' + a);
    ok(await fact('rms') === '0.3536', 'panel: RMS', await fact('rms'));
    const r = await rows();
    ok(r.map((x) => x[2]).join() === '0,0.3536,0.5,0.3536', 'panel: each pair\'s residual', JSON.stringify(r));
    ok(await undoCount() === before && has(await pts(), 10, 10), 'nothing has moved yet');
    // Apply and Cancel are in view without scrolling the panel
    const seen = await cc(() => { const p = document.querySelector('[data-best-fit]').getBoundingClientRect(); return [...document.querySelectorAll('[data-best-fit] .cc-bestfit-buttons button')].map((b) => { const r = b.getBoundingClientRect(); return r.top >= p.top && r.bottom <= p.bottom + 0.5 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b; }); });
    ok(seen.length === 2 && seen.every(Boolean), 'Apply and Cancel are in view', JSON.stringify(seen));
    await page.click('[data-best-fit] [data-fit="apply"]'); await wait(500);
    ok(!await running() && !await page.$('[data-best-fit]'), 'Apply ends the command and closes the panel');
    ok(await undoCount() === before + 1 && !has(await pts(), 10, 10), 'the square moved, one history step', JSON.stringify(await pts()));
    await page.screenshot({ path: 'tmp/mw853/2-applied.png' });
    await typeCmd('U');
    ok(has(await pts(), 10, 10) && has(await pts(), -10, -10), 'one Undo returns it', JSON.stringify(await pts()));
  });

  await step('2 leave the bad pair out', async () => {
    await idle(); await selectAll();
    await types('BESTFIT', ...fourPairs());
    await page.click('[data-best-fit] [data-fit="pair3"]'); await wait(400);
    const r = await rows();
    ok(r.filter((_, i) => i !== 2).every((x) => x[2] === '0') && r[2][2] === '1', 'residuals of the three drop to 0, the left-out pair shows 1', JSON.stringify(r));
    ok(await fact('rms') === '0' && await fact('scale') === '2' && await fact('rotation') === '30°', 'RMS 0, scale 2, 30°', [await fact('rms'), await fact('scale'), await fact('rotation')].join(' '));
    await page.screenshot({ path: 'tmp/mw853/3-left-out.png' });
    await page.click('[data-best-fit] [data-fit="unit"]'); await wait(400);
    ok(await fact('scale') === '1', 'the tick holds the scale at 1', await fact('scale'));
    await page.click('[data-best-fit] [data-fit="unit"]'); await wait(400);
    await page.click('[data-best-fit] [data-fit="apply"]'); await wait(500);
    ok(has(await pts(), 100 + 2 * (c30 * 10 - 5), 50 + 2 * (5 + c30 * 10)), 'applied without the bad pair: the corner lands on the true point', JSON.stringify(await pts()));
    await typeCmd('U');
  });

  await step('3 affine on a square of lines; a circle refuses', async () => {
    await fresh();
    await types('LINE', '#0,0', '#10,0', '#10,10', '#0,10', 'C');
    await selectAll();
    await types('BESTFIT', '#0,0', '#0,0', '#10,0', '#20,0', '#0,10', '#10,10', '');
    await page.selectOption('[data-best-fit] [data-fit="method"]', 'affine'); await wait(400);
    ok(await fact('shear') === '45°' && (await fact('scale')).includes('X 2'), 'affine: scales and shear shown', await fact('scale') + ' / ' + await fact('shear'));
    await page.screenshot({ path: 'tmp/mw853/4-affine.png' });
    await page.click('[data-best-fit] [data-fit="apply"]'); await wait(500);
    const p = await pts();
    ok(has(p, 30, 10) && has(p, 10, 10) && has(p, 20, 0), 'the square is sheared (10,10 to 30,10)', JSON.stringify(p));
    await page.screenshot({ path: 'tmp/mw853/5-sheared.png' });
    await typeCmd('U');
    await types('C', '#5,5', '2');
    await selectAll();
    await types('BESTFIT', '#0,0', '#0,0', '#10,0', '#20,0', '#0,10', '#10,10', '');
    const note = await page.textContent('[data-best-fit] [role="alert"]').catch(() => '');
    ok(/Affine cannot keep 1 of the picked objects exact/.test(note) && await page.isDisabled('[data-best-fit] [data-fit="apply"]'), 'with a circle: refused in words, Apply off (the method is remembered)', note);
    await page.screenshot({ path: 'tmp/mw853/6-refused.png' });
    const n = await undoCount();
    await typeCmd('A');
    ok(await running() === 'BESTFIT' && await undoCount() === n && has(await pts(), 10, 10), 'typing A moves nothing either');
    await page.click('[data-best-fit] [data-fit="cancel"]'); await wait(400);
    ok(!await running() && !await page.$('[data-best-fit]') && /cancelled/i.test((await history()).slice(-200)), 'Cancel closes it');
    await cc(() => { window.cadcraft.engine.fitMethod = 'helmert'; });
  });

  await step('4 the same source point twice; Esc; the Align panel', async () => {
    await idle(); await selectAll();
    await types('BESTFIT', '#0,0', '#1,1', '#0,0');
    ok(/source point of pair 1 already/.test((await history()).slice(-250)), 'two identical source points are refused in words', (await history()).slice(-200));
    await types('#10,0', '#11,1', '');
    await page.waitForSelector('[data-best-fit]');
    await idle();
    ok(!await running() && !await page.$('[data-best-fit]'), 'Esc cancels and closes the panel');
    await types('ALIGNPANEL');
    await page.click('[data-align="bestfit"]'); await wait(400);
    ok(await running() === 'BESTFIT', 'the Align panel\'s button starts it', await running());
    await idle();
  });

  await step('5 help', async () => {
    const help = await cc(async () => { const r = await fetch('/assets/apps/cadcraft/dev/help/help.js', { cache: 'reload' }); return (await r.text()).includes('best-fit-onto-points'); });
    ok(help, 'the help holds the Best fit section');
  });

  console.log('  note: ' + problems.filter((m) => /Failed to load resource/.test(m)).length + ' failed-resource console lines set aside');
  const real = problems.filter((m) => !/Failed to load resource/.test(m));   // 429 from the shared server under parallel tests, a missing language file: not this tool
  ok(!real.length, 'no page errors', real.slice(0, 5).join(' | '));
} finally {
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
