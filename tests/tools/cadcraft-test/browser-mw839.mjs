// SPDX-License-Identifier: Apache-2.0
/**
 * browser-mw839.mjs — MLEDIT in CadCraft's lab build, in a real browser: the acceptance steps, typed and clicked.
 * The geometry's own Node checks are in bin/test-cadcraft-mledit.mjs.
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw839 --lab -- tools/cadcraft-test/browser-mw839.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw839', { recursive: true });

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
const wait = (n = 180) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const prompt = () => cc(() => document.querySelector('[data-prompt]').textContent);
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const moveTo = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await wait(100); };
const clickAt = async (x, y) => { await moveTo(x, y); const p = await screen(x, y); await page.mouse.click(p.x, p.y); await wait(250); };
const selected = () => cc(() => window.cadcraft.host.selection.size);
const count = () => cc(() => window.cadcraft.doc.all().length);
/** Every object as "x,y x,y …", direction made the same, sorted. */
const shape = () => cc(() => window.cadcraft.doc.all().map((e) => {
  const v = (e.pts || []).map((p) => (Math.round(p.x * 1e6) / 1e6 + 0) + ',' + (Math.round(p.y * 1e6) / 1e6 + 0));
  const a = v.join(' '), b = v.slice().reverse().join(' ');
  return a < b ? a : b;
}).sort().join(' | '));
const want = (list) => list.map((l) => { const v = l.map((p) => p.join(',')); const a = v.join(' '), b = v.slice().reverse().join(' '); return a < b ? a : b; }).sort().join(' | ');
const is = async (list, m) => { const got = await shape(); ok(got === want(list), m, got); };
const fresh = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc);
  await cc(() => { const d = window.cadcraft.doc; if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); d.undoStack.length = 0; d.redoStack.length = 0; window.cadcraft.host.zoomWindow({ x: -60, y: -45 }, { x: 60, y: 45 }); });
  await wait(400);
};
const mline = async (lines, width, ...pts) => { await typeCmd('MLINE'); await typeCmd('L'); await typeCmd(String(lines)); await typeCmd('S'); await typeCmd(String(width)); for (const p of pts) await typeCmd(p); await typeCmd(''); };
const Bfull = [[[-4, 40], [-4, -40]], [[0, 40], [0, -40]], [[4, 40], [4, -40]]];
const Acut = [[[-40, 2], [-4, 2]], [[4, 2], [40, 2]], [[-40, -2], [-4, -2]], [[4, -2], [40, -2]]];

try {
  console.log('\n== 1 two multilines, MLEDIT, Closed cross');
  await fresh();
  await mline(2, 4, '-40,0', '@80,0');
  await mline(3, 8, '0,40', '@0,-80');
  ok(await count() === 5, 'MLINE drew 2 + 3 lines', await count());
  await cc(() => { window.cadcraft.doc.undoStack.length = 0; });
  const start = await shape();
  await typeCmd('MLEDIT');
  const p0 = await prompt();
  ok(['Closed cross', 'Open cross', 'Merged cross', 'Closed tee', 'Open tee', 'Merged tee', 'Corner'].every((w) => p0.includes(w)), 'the command line offers the seven kinds', p0);
  const buttons = await cc(() => [...document.querySelectorAll('[data-prompt] button')].map((b) => b.textContent));
  ok(buttons.length === 7, 'as seven things to click', JSON.stringify(buttons));
  await page.screenshot({ path: 'tmp/mw839/1-kinds.png' });
  if (buttons.length) { await page.locator('[data-prompt] button').filter({ hasText: 'Closed cross' }).first().click(); await wait(); } else await typeCmd('CC');
  await clickAt(-20, 2);
  ok(await selected() === 2, 'the first multiline is highlighted before the second pick', await selected());
  await page.screenshot({ path: 'tmp/mw839/1-first.png' });
  await clickAt(-4, 20);
  await is([...Acut, ...Bfull], 'closed cross: the first is broken across the whole width of the second, the second is whole');
  await page.screenshot({ path: 'tmp/mw839/1-closed.png' });
  ok(/pick the first multiline/.test(await prompt()), 'it asks for the next pair', await prompt());
  await typeCmd('');
  ok(!(await cc(() => window.cadcraft.engine.running)), 'Enter ends it');
  await typeCmd('U');
  ok(await shape() === start, 'undo takes it back');

  console.log('== 2 Open cross, from the dynamic input');
  await page.keyboard.press('F12'); await wait();
  await typeCmd('MLEDIT');
  await cc(() => { document.querySelector('[data-cmd-input]').focus(); });
  await moveTo(30, 25);
  await page.keyboard.press('ArrowDown'); await wait(300);
  await page.screenshot({ path: 'tmp/mw839/2-dynamic.png' });
  const names = await page.locator('[data-cmd-drop] [role="option"]').allTextContents();
  ok(names.length === 7, 'the dynamic input lists the seven kinds', names.join());
  const item = page.locator('[data-cmd-drop] [role="option"]').filter({ hasText: /Open cross/ }).first();
  if (await item.count()) { await item.click(); await wait(); } else await typeCmd('OC');
  await page.keyboard.press('F12'); await wait();
  ok(/Open cross: pick the first/.test(await prompt()), 'Open cross is chosen', await prompt());
  await clickAt(-20, 2); await clickAt(-4, 20); await typeCmd('');
  await is([...Acut, [[0, 40], [0, -40]], [[-4, 40], [-4, 2]], [[-4, -2], [-4, -40]], [[4, 40], [4, 2]], [[4, -2], [4, -40]]], 'open cross: the outer lines of the second are open between the lines of the first, the middle one is whole');
  await page.screenshot({ path: 'tmp/mw839/2-open.png' });
  await typeCmd('U');
  ok(await shape() === start, 'undo takes it back');

  console.log('== 3 Merged cross');
  await typeCmd('MLEDIT'); await typeCmd('MC'); await clickAt(-20, -2); await clickAt(4, 20); await typeCmd('');
  await is([[[0, 40], [0, -40]], [[-40, 2], [-4, 2], [-4, 40]], [[4, 40], [4, 2], [40, 2]], [[-40, -2], [-4, -2], [-4, -40]], [[4, -40], [4, -2], [40, -2]]], 'merged cross: four L corners, the middle line passes through');
  await page.screenshot({ path: 'tmp/mw839/3-merged.png' });
  await typeCmd('U');
  ok(await shape() === start, 'undo takes it back');

  console.log('== 4 Open tee and Corner');
  await fresh();
  await mline(2, 4, '-40,0', '@44,0');
  await mline(2, 8, '0,40', '@0,-80');
  await typeCmd('MLEDIT'); await typeCmd('OT'); await clickAt(-20, 2); await clickAt(4, 20); await typeCmd('');
  await is([[[-40, 2], [-4, 2]], [[-40, -2], [-4, -2]], [[4, 40], [4, -40]], [[-4, 40], [-4, 2]], [[-4, -2], [-4, -40]]], 'open tee: the stem ends at the near outer line, open between the stem lines');
  await page.screenshot({ path: 'tmp/mw839/4-tee.png' });
  await fresh();
  await mline(2, 4, '-40,0', '@48,0');
  await mline(2, 8, '0,40', '@0,-48');
  await typeCmd('MLEDIT'); await typeCmd('CO'); await clickAt(-20, 2); await clickAt(-4, 20); await typeCmd('');
  await is([[[-40, -2], [4, -2], [4, 40]], [[-40, 2], [-4, 2], [-4, 40]]], 'corner: an L, each line meets its partner, the leftovers are gone');
  await page.screenshot({ path: 'tmp/mw839/4-corner.png' });

  console.log('== 5 save, reload, one pick takes a run');
  await fresh();
  await mline(2, 4, '-40,0', '@80,0');
  await cc(() => { window.cadcraft.doc.current.color = 1; });
  await mline(3, 8, '0,40', '@0,-80');
  await typeCmd('MLEDIT'); await typeCmd('CC'); await clickAt(-20, 2); await clickAt(-4, 20); await typeCmd('');
  const looks = () => cc(() => window.cadcraft.doc.all().map((e) => [e.type, e.layer, String(e.color), e.xd?.CADCRAFT_MLINE ? 'm' : '-'].join()).sort().join(';'));
  const before = { shape: await shape(), looks: await looks() };
  ok((await cc(() => window.cadcraft.doc.all().every((e) => e.type === 'poly'))), 'every piece is an ordinary polyline');
  for (const format of ['dwg', 'dxf']) {
    const bytes = await cc(async (format) => {
      const d = window.cadcraft.doc;
      if (format === 'dwg') { const { saveDwg } = await import('/assets/apps/cadcraft/dev/dwg-save.js'); return [...saveDwg(d, { version: '2018' }).bytes]; }
      const { writeDxf2000 } = await import('/assets/apps/cadcraft/dev/dxf2000.js'); return [...new TextEncoder().encode(writeDxf2000(d).text)];
    }, format);
    await fresh();
    await page.setInputFiles('[data-file]', { name: 'mw839.' + format, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    await page.waitForFunction(() => window.cadcraft.doc.all().length === 7, null, { timeout: 20000 }).catch(() => {});
    await cc(() => window.cadcraft.host.zoomWindow({ x: -60, y: -45 }, { x: 60, y: 45 })); await wait(400);
    ok(await shape() === before.shape && await looks() === before.looks, format + ' saved and opened again: pieces, layers, colors and marks as before', (await looks()) + ' / ' + (await shape()));
    await typeCmd('MLEDIT'); await typeCmd('CC'); await clickAt(-20, 2);
    ok(await selected() === 4, format + ': one pick takes the whole broken run', await selected());
    await typeCmd(''); 
    if (await cc(() => !!window.cadcraft.engine.running)) await page.keyboard.press('Escape');
    if (format === 'dwg') {   // the next format starts from the reopened drawing
      ok(await count() === 7, 'nothing changed by looking', await count());
    }
  }

  console.log('== 6 a drawing without the mark, refusals, Ctrl+Z');
  await fresh();
  await cc(() => {
    const d = window.cadcraft.doc;
    const L = (a, b) => d.add({ type: 'poly', closed: false, layer: d.current.layer, pts: [{ x: a[0], y: a[1], b: 0 }, { x: b[0], y: b[1], b: 0 }] });
    d.change('old', () => {
      for (const y of [2, -2]) L([-40, y], [40, y]);
      for (const x of [-4, 0, 4]) L([x, 40], [x, -40]);
      for (const x of [30, 34]) L([x, 40], [x, 20]);
      d.add({ type: 'poly', closed: false, layer: d.current.layer, pts: [{ x: -40, y: -30, b: 0.2 }, { x: -20, y: -30, b: 0 }] });
    });
    d.undoStack.length = 0;
  });
  await wait(300);
  const old = await shape();
  await typeCmd('MLEDIT'); await typeCmd('CC'); await clickAt(-20, 2);
  ok(await selected() === 2, 'no mark: picking one line highlights the whole run', await selected());
  await page.screenshot({ path: 'tmp/mw839/6-old.png' });
  await clickAt(30, 30);
  ok(/do not cross or meet/.test(await history()) && await shape() === old, 'two runs that do not meet are refused in words, nothing changes');
  await clickAt(-4, 20); await clickAt(-30, -32);
  ok(/arc segments/.test(await history()) && await shape() === old, 'a run with an arc is refused in words, nothing changes', (await history()).slice(-300));
  await clickAt(-20, 2); await clickAt(-4, 20);
  ok(await count() === 10, 'the cross works on the drawing without marks', await count());
  await typeCmd('');
  await page.click('[data-over]', { position: { x: 5, y: 5 } }); await page.keyboard.press('Escape'); await wait();
  await page.keyboard.press('Control+z'); await wait(400);
  ok(await shape() === old, 'Ctrl+Z once takes the cross back', await count());

  console.log('== menu, ribbon, help, command list');
  ok(await cc(() => !!document.querySelector('[data-cmd="MLEDIT"]')), 'MLEDIT is on the toolbar / menu');
  const tb = page.locator('[data-tb-key="Modify"] [data-cmd="MLEDIT"]').first();
  ok(await tb.count() === 1 && await tb.locator('svg').count() > 0, 'with an icon drawing');
  await page.click('[data-cmd-input]'); await page.keyboard.type('MLE'); await wait(300);
  const items = await page.locator('[data-cmd-drop] li').allTextContents();
  ok(items.some((x) => x.startsWith('MLEDIT')), 'typing MLE offers MLEDIT', JSON.stringify(items));
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'tmp/mw839/7-ui.png' });
  console.log('machine: ' + await machine(page));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(!real.length, 'no page errors', real.slice(0, 5).join(' || '));
  await browser.close();
}
console.log(`\nmw839 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
