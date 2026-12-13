#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-selection-sets.mjs — MW.190 in the lab CadCraft, headless: saved Quick select filters, Quick select inside MOVE, the
 * Selection sets panel (select, erase, hide, show, reveal), CUTBASE, and a save and reopen.
 *
 *   node tools/cadcraft-test/browser-selection-sets.mjs [--shots <dir>]
 *
 * Run as root (test admin session through tools/cadcraft-test/admin.php).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-selsets-'));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cadcraft.tour', 'skipped'); });   // the first-time tour card would cover the panel
await ctx.addInitScript(() => { window.showSaveFilePicker = undefined; });   // headless has no save window: Save downloads, as in browsers without it
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (n = 250) => page.waitForTimeout(n);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await wait(250); };
const log = async () => ((await page.textContent('[data-history]').catch(() => '')) || '');
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await wait(100); await page.mouse.click(p.x, p.y); await wait(300); };
const selected = () => page.evaluate(() => [...window.cadcraft.host.selection].sort((a, b) => a - b).join(','));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
const count = () => page.locator('dialog[open] .cc-plot-foot .cc-note').textContent();
const row = () => page.locator('[data-selset="A"] [data-selset-count]').textContent();
const visible = (ids) => page.evaluate((ids) => ids.map((id) => window.cadcraft.doc.visible(window.cadcraft.doc.get(id))).join(','), ids);

try {
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  const ids = await page.evaluate(() => {
    const { doc } = window.cadcraft;
    doc.change('seed', () => { doc.addLayer({ name: 'PIPES', color: 1 }); doc.addLayer({ name: 'MARKS', color: 3 }); });
    const o = {};
    doc.change('seed', () => {
      const add = (k, e) => { o[k] = doc.add(e).id; };
      add('small', { type: 'circle', layer: 'PIPES', cx: 0, cy: 0, r: 3 });
      add('big1', { type: 'circle', layer: 'PIPES', cx: 40, cy: 0, r: 8 });
      add('big2', { type: 'circle', layer: 'MARKS', cx: 80, cy: 0, r: 12 });
      add('line1', { type: 'line', layer: 'PIPES', x1: 0, y1: 40, x2: 30, y2: 40 });
      add('line2', { type: 'line', layer: 'PIPES', x1: 50, y1: 40, x2: 80, y2: 40 });
      add('text', { type: 'text', layer: 'MARKS', x: 0, y: 60, h: 5, rot: 0, s: 'Valve room' });
    });
    return o;
  });
  const sortIds = (...a) => a.sort((x, y) => x - y).join(',');
  await typeCmd('ZOOM'); await typeCmd('E'); await typeCmd('ZOOM'); await typeCmd('.5x');
  await page.keyboard.press('Escape');

  console.log('\n== 1. saved filter');
  await typeCmd('QSELECT');
  await page.selectOption('#cc-qs-type', 'circle');
  await page.selectOption('#cc-qs-prop', 'radius');
  await page.selectOption('#cc-qs-op', '>');
  await page.fill('#cc-qs-value', '5');
  ok(/\b2\b/.test(await count()), 'the live count shows 2 before OK', await count());
  await page.fill('[data-qs-saved-name]', 'big circles');
  await page.click('[data-qs-save-as]'); await wait();
  ok(/saved with the drawing/.test(await count()), 'Save as says so', await count());
  await shot('1-qselect-saved');
  await page.click('dialog[open] button[data-key="cancel"]'); await wait();
  await typeCmd('QSELECT');
  ok((await page.locator('[data-qs-saved] option').allTextContents()).join() === 'big circles', 'reopened: the filter is listed');
  await page.selectOption('[data-qs-saved]', 'big circles');
  ok(/"big circles" matches 2 objects/.test(await count()), 'picking it shows its count', await count());
  await page.click('[data-qs-run]'); await wait(400);
  ok((await selected()) === sortIds(ids.big1, ids.big2), 'Run selects the two big circles', await selected());
  await page.keyboard.press('Escape'); await wait();

  console.log('\n== 2. Quick select inside MOVE');
  await typeCmd('MOVE'); await typeCmd('Q');
  await page.waitForSelector('dialog[open] [data-qs-saved]');
  ok(!(await page.locator('#cc-qs-append').count()), 'inside a command there is no Append box');
  await page.selectOption('[data-qs-saved]', 'big circles');
  await page.click('[data-qs-run]'); await wait(500);
  ok((await selected()) === sortIds(ids.big1, ids.big2), 'MOVE holds the two circles', await selected());
  await shot('2-move-with-filter');
  await typeCmd(''); await typeCmd('0,0'); await typeCmd('#0,-20');
  const ys = await page.evaluate((ids) => [window.cadcraft.doc.get(ids.big1).cy, window.cadcraft.doc.get(ids.big2).cy, window.cadcraft.doc.get(ids.small).cy].join(), ids);
  ok(ys === '-20,-20,0', 'MOVE goes on with them (the small circle stays)', ys);
  await page.keyboard.press('Control+z'); await wait(400);

  console.log('\n== 3. selection set');
  await page.keyboard.press('Escape');
  await typeCmd('NAMEDSEL');
  await page.waitForSelector('[data-selsets-panel]');
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.big1, ids.line1, ids.text])), ids);
  await page.fill('[data-selset-new-name]', 'A');
  await page.click('[data-selset-save]'); await wait();
  ok((await row()) === '3 objects', 'set A is listed with 3 objects', await row());
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await page.click('[data-selset="A"] [data-selset-select]'); await wait();
  ok((await selected()) === sortIds(ids.big1, ids.line1, ids.text), 'Select on row A selects the three', await selected());
  await shot('3-set-selected');
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.line1])), ids);
  await typeCmd('ERASE'); await wait();
  ok((await row()) === '2 objects', 'erase one: the row says 2', await row());
  await page.keyboard.press('Control+z'); await wait(400);
  ok((await row()) === '3 objects', 'undo: 3 again', await row());

  console.log('\n== 3b. Add to set, Remove from set, drop on a set (MW.379)');
  await page.click('[data-selset="A"] [data-selset-pick]'); await wait();
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.line2, ids.big2])), ids);
  const undoLen = await page.evaluate(() => window.cadcraft.doc.undoDepth ?? null);
  await page.click('[data-selset-do="addto"]'); await wait();
  ok((await row()) === '5 objects', 'two objects selected, Add to set: the count goes up by two without saving again', await row());
  await page.keyboard.press('Control+z'); await wait(400);
  ok((await row()) === '3 objects', 'one undo step takes both back out', await row());
  await page.click('[data-selset="A"] [data-selset-pick]').catch(() => {}); await wait();
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.line2, ids.big2])), ids);
  await page.click('[data-selset-do="addto"]'); await wait();
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set([ids.line2])), ids);
  await page.click('[data-selset-do="removefrom"]'); await wait();
  ok((await row()) === '4 objects', 'Remove from set takes the selected line out again: 4', await row());
  await page.keyboard.press('Control+z'); await wait(300); await page.keyboard.press('Control+z'); await wait(400);
  ok((await row()) === '3 objects', 'back to 3 with two undos', await row());
  const layerRow = page.locator('[data-layer-row="MARKS"]');
  if (await layerRow.count()) {
    await layerRow.dragTo(page.locator('[data-selset="A"]')); await wait(500);
    ok((await row()) === '4 objects', 'the MARKS layer row dragged onto set A adds its object that is not in it (big2): 4', await row());
    await page.keyboard.press('Control+z'); await wait(400);
    ok((await row()) === '3 objects', 'one undo step for the drop', await row());
  } else console.log('  note: the Layers panel is not open here; the layer-row drop was not run');

  console.log('\n== 4. hide, show, isolate, reveal');
  const three = [ids.big1, ids.line1, ids.text];
  await page.click('[data-selset-do="hide"]'); await wait();
  ok((await visible(three)) === 'false,false,false' && (await visible([ids.big2])) === 'true', 'Hide hides the three');
  await shot('4-hidden');
  await page.click('[data-selset-do="show"]'); await wait();
  ok((await visible(three)) === 'true,true,true', 'Show brings them back');
  await page.click('[data-selset-do="isolate"]'); await wait();
  ok((await visible([ids.big2, ids.small, ids.line2])) === 'false,false,false' && (await visible(three)) === 'true,true,true', 'Isolate leaves only the set');
  await page.click('[data-selset-do="end"]'); await wait();
  ok((await visible([ids.big2, ids.small, ids.line2])) === 'true,true,true', 'End isolate');
  await page.evaluate(() => { const { doc } = window.cadcraft; doc.change('freeze', () => doc.updateLayer ? doc.updateLayer('MARKS', { frozen: true }) : doc.setLayer('MARKS', { frozen: true })); });
  await wait();
  ok((await visible([ids.text])) === 'false', 'the text is on a frozen layer');
  const pink = () => page.evaluate(() => {
    let n = 0;
    for (const c of document.querySelectorAll('canvas')) {
      const g = c.getContext('2d');
      if (!g || !c.width) continue;
      const d = g.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 40 && d[i + 2] > 80 && d[i + 2] < 150 && d[i + 3] > 200) n++;
    }
    return n;
  });
  const before = await pink();
  await page.click('[data-selset-do="reveal"]'); await wait(600);
  const during = await pink();
  ok(during > before + 20, 'Reveal draws the member in the highlight color', before + ' → ' + during);
  ok(/Revealed in "A": hidden 0, on layers off or frozen 1, on locked layers 0\./.test(await log()), 'and names the counts', (await log()).slice(-200));
  await shot('4-revealed');
  await wait(4500);
  ok((await pink()) <= before + 5, 'the highlight goes away after a few seconds', String(await pink()));
  await page.evaluate(() => { const { doc } = window.cadcraft; doc.undo(); });
  await page.click('[data-selsets-panel] .cc-align-close'); await wait();

  console.log('\n== 5. CUTBASE');
  await page.keyboard.press('Escape');
  const n0 = await page.evaluate(() => window.cadcraft.doc.model.size);
  await typeCmd('CUTBASE'); await typeCmd('50,40');
  await clickAt(65, 40);
  await typeCmd('');
  ok(await page.evaluate((ids) => !window.cadcraft.doc.get(ids.line2), ids) && (await page.evaluate(() => window.cadcraft.doc.model.size)) === n0 - 1, 'the picked line is cut');
  await typeCmd('PASTECLIP'); await typeCmd('#100,100');
  const pasted = await page.evaluate(() => { const { doc, host } = window.cadcraft; const e = doc.get([...host.selection][0]); return e && [e.x1, e.y1, e.x2, e.y2].join(); });
  ok(pasted === '100,100,130,100', 'pasted: it hangs from the picked point', pasted);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); await wait(300);
  await page.keyboard.press('Control+z'); await wait(300);
  ok(await page.evaluate((ids) => !!window.cadcraft.doc.get(ids.line2), ids) && (await page.evaluate(() => window.cadcraft.doc.model.size)) === n0, 'one Undo brings the cut line back');
  ok(await page.locator('[data-edit-menu] [data-cmd="CUTBASE"]').count() === 1 && await page.locator('[data-edit-menu] [data-cmd="SELECTIONSET"]').count() === 1, 'both are in the Edit menu');

  console.log('\n== 6. save, reload, open');
  await typeCmd('SAVEAS');
  await page.waitForSelector('dialog[open] input[name="cc-format"]');
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }).catch(async (e) => { await shot('6-save-stuck'); console.log((await log()).slice(-400), problems); throw e; }),
    page.click('dialog[open] button[data-key="ok"]')]);
  const file = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(file);
  await page.evaluate(() => window.cadcraft.doc.markSaved());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction((n) => window.cadcraft.doc.meta.source === n && window.cadcraft.doc.model.size > 0, path.basename(file), { timeout: 60000 });
  await typeCmd('QSELECT');
  ok((await page.locator('[data-qs-saved] option').allTextContents()).join() === 'big circles', 'after reopen (' + path.extname(file) + '): the filter is there');
  await page.click('dialog[open] button[data-key="cancel"]'); await wait();
  await typeCmd('SELECTIONSET');
  await page.waitForSelector('[data-selsets-panel]:not([hidden])');
  ok((await row()) === '3 objects', 'and set A with 3 objects', await row());
  await shot('6-reopened');

  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
