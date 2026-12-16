// SPDX-License-Identifier: Apache-2.0
/**
 * browser-mw851.mjs — US survey feet as a CadCraft drawing unit, in the lab build, in a real browser.
 * The arithmetic's Node checks are section 8 of bin/test-units.mjs.
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw851 --lab --timeout 900 -- tools/cadcraft-test/browser-mw851.mjs
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp/mw851', { recursive: true });

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch {} });
let page = await ctx.newPage();
const problems = [];
const watch = (p) => { p.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); }); p.on('pageerror', (e) => problems.push('pageerror: ' + e.message)); p.on('dialog', (d) => d.accept()); };
watch(page);
const wait = (n = 250) => page.waitForTimeout(n);
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(); };
const prompt = () => cc(() => document.querySelector('[data-prompt]').textContent);
const history = () => cc(() => document.querySelector('[data-history]').textContent);
const tail = async (n = 400) => (await history()).slice(-n);
const units = () => cc(() => window.cadcraft.doc.meta.units);
const idle = async () => { for (let i = 0; i < 4 && await cc(() => !!window.cadcraft.engine.running); i++) { await page.keyboard.press('Escape'); await wait(); } };
const fresh = async () => {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.doc);
  await cc(() => { const d = window.cadcraft.doc; if (d.all().length) d.change('clear', () => { for (const e of [...d.all()]) d.remove(e.id); }); d.undoStack.length = 0; d.redoStack.length = 0; });
  await wait(600);
};
const LABEL = { millimeters: 'Millimeters', meters: 'Meters', ussurveyfeet: 'US survey feet' };
const UNITS_ROW = '[data-pg-row="cur-units"], #cc-cur-units';
const unitsBox = () => cc((q) => { const s = document.querySelector(q); return s ? { options: [...s.options].map((o) => o.textContent), chosen: s.options[s.selectedIndex]?.textContent } : null; }, UNITS_ROW);
let how = '';
const setUnits = async (u) => {
  await idle(); await cc(() => window.cadcraft.host.setSelection(new Set())); await wait();
  const box = page.locator(UNITS_ROW).first();
  await box.waitFor({ state: 'attached', timeout: 15000 });
  if (await box.isVisible()) { await box.selectOption({ label: LABEL[u] }); how = 'the select itself'; }
  else { await box.selectOption({ label: LABEL[u] }, { force: true }); how = 'the select behind its drawn button'; }
  await wait(500);
};
const save = async (cmd) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), typeCmd(cmd)]); return fs.readFileSync(await d.path()); };
const open = async (name, buffer, n) => {
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer });
  await page.waitForFunction((n) => window.cadcraft.doc.all().length === n, n, { timeout: 30000 }).catch(() => {});
  await wait(800);
};
const lines = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => Math.hypot(e.x2 - e.x1, e.y2 - e.y1)));
const step = async (name, fn) => { console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e.stack || e.message).slice(0, 700)); console.log('  prompt: ' + await prompt().catch(() => '?')); console.log('  history: ' + await tail().catch(() => '?')); await page.screenshot({ path: 'tmp/mw851/err-' + name.slice(0, 2) + '.png' }).catch(() => {}); } };

let meterDxf = null;
try {
  await fresh();

  await step('1 Units dialog, save DXF and DWG, reopen', async () => {
    await cc(() => window.cadcraft.host.setSelection(new Set())); await page.locator(UNITS_ROW).first().waitFor({ state: 'attached', timeout: 15000 });
    const opts = (await unitsBox()).options;
    ok(opts.includes('US survey feet') && opts.includes('Feet'), 'Units offers US survey feet beside Feet', opts.join());
    await setUnits('ussurveyfeet');
    ok(await units() === 'ussurveyfeet' && await page.getByText('Drawing units: US survey feet.', { exact: false }).count() > 0, 'chosen, and the status bar names it');
    console.log('    units chosen through ' + how);
    await page.screenshot({ path: 'tmp/mw851/1-units.png' });
    await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('');
    const dxf = await save('DXFOUT'), dwg = await save('SAVE');
    ok(/\$INSUNITS\r?\n\s*70\r?\n\s*21\r?\n/.test(dxf.toString('latin1')), 'the saved DXF header holds $INSUNITS 21');
    ok(dwg.subarray(0, 4).toString() === 'AC10', 'SAVE gave a DWG', dwg.subarray(0, 6).toString());
    for (const [name, bytes] of [['mw851.dxf', dxf], ['mw851.dwg', dwg]]) {
      await fresh();
      await setUnits('millimeters');
      await open(name, bytes, 1);
      ok(await units() === 'ussurveyfeet', name + ' reopens in US survey feet', await units() + ' / ' + await tail(200));
      await cc(() => window.cadcraft.host.setSelection(new Set())); await wait(300);
      ok((await unitsBox())?.chosen === 'US survey feet', name + ': the Units box shows US survey feet', JSON.stringify(await unitsBox()));
    }
    await page.screenshot({ path: 'tmp/mw851/1-reopen.png' });
    const again = await save('DXFOUT');
    ok(/\$INSUNITS\r?\n\s*70\r?\n\s*21\r?\n/.test(again.toString('latin1')), 'saved again it still says 21');
  });

  await step('2 insert, attach and paste from a meter drawing', async () => {
    await fresh();
    await setUnits('meters');
    await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('1000,0'); await typeCmd('');
    meterDxf = await save('DXFOUT');
    await cc(() => window.cadcraft.host.setSelection(new Set(window.cadcraft.doc.all().map((e) => e.id))));
    await typeCmd('COPYCLIP');
    await idle();

    await fresh(); await setUnits('ussurveyfeet');
    await typeCmd('PASTEORIG');
    let l = await lines();
    ok(l.length === 1 && l[0].toFixed(3) === '3280.833', 'PASTEORIG: the 1000 m line is 3280.833 US ft', JSON.stringify(l));
    ok(/at scale 3\.28083/.test(await tail()), 'and the history states the scale', await tail(240));

    await fresh(); await setUnits('ussurveyfeet');
    await typeCmd('INSERT');
    const chooser = page.waitForEvent('filechooser', { timeout: 15000 });
    await typeCmd('F');
    await (await chooser).setFiles({ name: 'meterline.dxf', mimeType: 'application/octet-stream', buffer: meterDxf });
    await page.locator('dialog.cc-ask button[data-key="ok"]').click({ timeout: 15000 });
    await wait(1000);
    console.log('    prompt after the file: ' + await prompt());
    for (let i = 0; i < 6 && await cc(() => !!window.cadcraft.engine.running); i++) {
      const p = await prompt();
      await typeCmd(/insertion point/i.test(p) ? '0,0' : '');
    }
    ok(/scale 3\.28083/.test(await history()), 'INSERT File states the scale', await tail(300));
    await cc(() => window.cadcraft.host.zoomWindow({ x: -200, y: -500 }, { x: 3500, y: 500 })); await wait(500);
    await typeCmd('EXPLODE');
    await typeCmd('ALL');
    if (await cc(() => !!window.cadcraft.engine.running)) await typeCmd('');
    l = await lines();
    ok(l.length === 1 && l[0].toFixed(3) === '3280.833', 'INSERT: the line in the block measures 3280.833 US ft, not 3280.840', JSON.stringify(l) + ' ' + await tail(200));
    await typeCmd('DIST'); await typeCmd('0,0'); await typeCmd('3280.8333333333,0');
    ok(/3280\.8333 US ft/.test(await tail()), 'DIST says US ft', await tail(200));
    await typeCmd('AREA'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('100,50'); await typeCmd('0,50'); await typeCmd('');
    // the points typed after the first are read as relative (dynamic input): (0,0) (100,0) (200,50) (200,100)
    ok(/Area = 7500 sq US ft, Perimeter = 485\.4102 US ft/.test(await tail()), 'AREA says sq US ft and US ft', await tail(200));
    await page.screenshot({ path: 'tmp/mw851/2-insert.png' });

    await fresh(); await setUnits('ussurveyfeet');
    const xc = page.waitForEvent('filechooser', { timeout: 15000 });
    await typeCmd('XATTACH');
    await (await xc).setFiles({ name: 'meterxref.dxf', mimeType: 'application/octet-stream', buffer: meterDxf });
    await wait(1500);
    for (let i = 0; i < 6 && await cc(() => !!window.cadcraft.engine.running); i++) {
      const p = await prompt();
      await typeCmd(/insertion point/i.test(p) ? '0,0' : '');
    }
    const ref = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => e.sx));
    ok(ref.length === 1 && (ref[0] * 1000).toFixed(3) === '3280.833', 'XATTACH: the reference goes in at 3937/1200', JSON.stringify(ref) + ' ' + await tail(300));
  });

  await step('3 new drawing in US survey feet, plot to PDF at a typed scale', async () => {
    await fresh();
    const gear = page.locator('[data-settings-open]').first();
    if (await gear.isVisible()) await gear.click(); else await page.keyboard.press('Control+,');
    await wait(800);
    await page.locator('[data-settings-tab="general"]').first().click().catch(() => {});
    await wait(800);
    const star = page.locator('[data-unit-row="usft"] .shell-unit-star').first();
    await star.waitFor({ state: 'attached', timeout: 15000 });
    if (await star.isVisible()) await star.click(); else { console.log('    (the Units list is in a folded section: clicked through the DOM)'); await star.evaluate((n) => { for (let p = n.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true; n.click(); }); }
    await wait(400);
    await page.screenshot({ path: 'tmp/mw851/3-star.png' });
    await fresh();
    ok(await units() === 'ussurveyfeet', 'with US ft starred in Settings › Units, a new drawing starts in US survey feet', await units());
    await typeCmd('LINE'); await typeCmd('0,0'); await typeCmd('100,0'); await typeCmd('');
    // a scale of the person's own, typed: 1 paper inch to 25 US feet (1:300)
    await typeCmd('SCALELISTEDIT'); await typeCmd('A'); await typeCmd('1:300');
    for (let i = 0; i < 3 && await cc(() => !!window.cadcraft.engine.running); i++) await typeCmd('');
    await idle();
    await typeCmd('PLOT');
    await page.locator('[data-plot-scale]').waitFor({ timeout: 15000 });
    await wait(800);
    ok(await page.locator('[data-plot-paper]').inputValue() === 'letter', 'the plot starts on Letter', await page.locator('[data-plot-paper]').inputValue());
    const scales = await page.locator('[data-plot-scale] option').evaluateAll((o) => o.map((x) => [x.value, x.textContent]));
    ok(scales.some((s) => s[1] === '1" = 10\'') && scales.some((s) => s[0] === '300'), 'engineering scales and the typed 1:300 are offered', JSON.stringify(scales.slice(-8)));
    for (const n of ['120', '300']) {
      await page.selectOption('[data-plot-scale]', n);
      await wait(1500);
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-plot-save]')]);
      const pdf = fs.readFileSync(await d.path());
      const found = [];
      const raw = pdf.toString('latin1');
      for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
        let text = m[1];
        try { text = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { /* not compressed */ }
        for (const s of text.matchAll(/(-?[\d.]+) (-?[\d.]+) m\s+(-?[\d.]+) (-?[\d.]+) l/g)) found.push(Math.hypot(s[3] - s[1], s[4] - s[2]));
      }
      const want = 100 * (1200000 / 3937) / Number(n);   // the page is written in millimeters
      ok(found.some((v) => Math.abs(v - want) < 0.0002), 'PDF at 1:' + n + ': the 100 US ft line is ' + want.toFixed(4) + ' mm long', JSON.stringify(found.slice(0, 12)));
      await page.screenshot({ path: 'tmp/mw851/3-plot-' + n + '.png' });
      if (!(await page.locator('[data-plot-save]').isVisible())) { await typeCmd('PLOT'); await wait(1500); }
    }
  });
  console.log('machine: ' + await machine(page));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(!real.length, 'no page errors', real.slice(0, 5).join(' || '));
  await browser.close();
}
console.log(`\nmw851 browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
