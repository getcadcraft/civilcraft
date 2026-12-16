#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/cadcraft-test/fixtures/proxy
/**
 * browser-mw513.mjs — /lab/cadcraft draws another program's objects from the picture saved with them (made-up fixtures of
 * make-proxy-fixtures.mjs): open DWG and DXF, freeze, pick, Properties, endpoint snap, move / undo / redo, Save as DWG and
 * reopen, plot a sheet viewport to PDF.
 *   tools/gpu-remote/run.sh --session mw513 --lab -- tools/cadcraft-test/browser-mw513.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
const FIX = path.resolve('tools/cadcraft-test/fixtures/proxy');
const SHOTS = path.resolve('tmp/shots/mw513');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const step = (m) => console.log('  .. ' + m + ' ' + Math.round(process.uptime()) + 's');
setTimeout(() => { console.log('watchdog: stopped at the last step above; ' + pass + ' passed, ' + fail + ' failed'); process.exit(2); }, 300000).unref?.();
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  const problems = [], limited = [];
  const open = async (file) => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() !== 'error') return; (/status of 429/.test(m.text()) ? limited : problems).push('console: ' + m.text()); });   // 429: the site's own rate limit, set aside and counted
    await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.cadcraft?.commands);
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await page.setInputFiles('[data-file]', file);
    await page.waitForFunction(() => window.cadcraft.doc.all().length >= 3, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    return page;
  };
  const T = (p, ms = 300) => p.waitForTimeout(ms);
  const zoom = async (p) => { await p.evaluate(() => window.cadcraft.host.zoomWindow({ x: -200, y: -300 }, { x: 4400, y: 2400 })); await T(p, 700); };
  const scr = (p, x, y) => p.evaluate(([a, b]) => { const s = window.cadcraft.view.toScreen(a, b); const c = [...document.querySelectorAll('canvas')].filter((v) => v.getBoundingClientRect().width > 300)[0].getBoundingClientRect(); return { x: c.left + s.x, y: c.top + s.y }; }, [x, y]);
  const clickAt = async (p, x, y) => { const s = await scr(p, x, y); await p.mouse.move(s.x - 30, s.y - 20); await p.mouse.move(s.x, s.y, { steps: 4 }); await T(p); await p.mouse.click(s.x, s.y); await T(p, 500); };
  const state = (p) => p.evaluate(() => { const d = window.cadcraft.doc; return { px: d.all().filter((e) => e.proxy).map((e) => ({ id: e.id, kind: e.proxy.kind, app: e.proxy.app, layer: e.layer, x: e.x, y: e.y })), n: d.all().length, sel: [...window.cadcraft.host.selection], text: (() => { const b = document.body.cloneNode(true); b.querySelectorAll('script, style').forEach((e) => e.remove()); return [b.textContent, ...(window.cadcraft.lastReport?.notes || [])].join(' '); })() }; });
  const cmd = async (p, ...lines) => { for (const l of lines) { await p.evaluate((x) => { window.cadcraft.engine.text(x); }, l); await T(p, 250); } };
  const frozen = (p, v) => p.evaluate((f) => { const d = window.cadcraft.doc; const l = d.layers.get('EQUIP'); d.change('LAYER', () => { l.frozen = f; d.touch(); }); window.cadcraft.view.invalidate(); }, v);

  for (const [label, file] of [['DWG', 'objects.dwg'], ['DXF', 'objects.dxf']]) {
    const page = await open(path.join(FIX, file));
    if (label === 'DWG') console.log('  on ' + await machine(page));
    await zoom(page);
    let s = await state(page);
    ok(s.px.length === 2 && s.px.map((e) => e.kind).join() === 'XX_DOOR,XX_TANK' && s.px.every((e) => e.layer === 'EQUIP'), label + ': two objects of another program are in the drawing', JSON.stringify(s.px));
    ok(/drawn from the picture/.test(s.text), label + ': the open report says they are drawn from their pictures');
    await page.screenshot({ path: path.join(SHOTS, label + '-open.png') });
    await frozen(page, true); await T(page, 700);
    await page.screenshot({ path: path.join(SHOTS, label + '-frozen.png') });
    await clickAt(page, 2000, 1050);
    ok((await state(page)).sel.length === 0, label + ': with its layer frozen there is nothing to pick');
    await page.keyboard.press('Escape');
    await frozen(page, false); await T(page, 700);
    await clickAt(page, 2000, 1050);
    s = await state(page);
    ok(s.sel.length === 1 && s.sel[0] === s.px[0]?.id, label + ': one click selects the one object', JSON.stringify(s.sel));
    const props = await page.evaluate(() => ({ kind: document.querySelector('#cc-p-pxkind')?.textContent, app: document.querySelector('#cc-p-pxapp')?.textContent }));
    ok(props.kind === 'XX_DOOR' && props.app === 'Example Plant Program', label + ': Properties names the kind and the program', JSON.stringify(props));
    ok(await page.evaluate(() => !document.querySelector('[data-props-why]')), label + ': Properties does not show the block note');
    await page.screenshot({ path: path.join(SHOTS, label + '-selected.png') });
    await page.keyboard.press('Escape');
    step('LINE'); await cmd(page, 'LINE'); step('snap');
    const near = await scr(page, 2000, 1100);
    await page.mouse.move(near.x + 4, near.y - 4, { steps: 4 }); await T(page); await page.mouse.click(near.x + 4, near.y - 4); await T(page);
    step('second point'); await cmd(page, '2600,500', '');
    const line = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').at(-1));
    ok(Math.abs(line.x1 - 2000) < 1e-6 && Math.abs(line.y1 - 1100) < 1e-6, label + ': a line snaps to the object\'s endpoint', JSON.stringify(line));
    await page.keyboard.press('Escape');
    if (label === 'DXF') { await page.close(); continue; }
    step('move');

    // move, undo, redo
    const look = (p) => p.evaluate(() => { const d = window.cadcraft.doc; return d.all().filter((e) => e.type === 'insert').map((e) => d.blocks.get(e.block).entities.map((s) => s.type).sort().join()).sort().join(' / '); });
    const before = await look(page);
    const door = (await state(page)).px[0];
    await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), door.id); await T(page);
    await cmd(page, 'MOVE', '0,0', '300,200'); await T(page, 500);
    const at = async () => (await state(page)).px.find((e) => e.kind === 'XX_DOOR');
    let m = await at();
    ok(Math.abs(m.x - door.x - 300) < 1e-6 && Math.abs(m.y - door.y - 200) < 1e-6, 'MOVE moves it as one object', JSON.stringify(m));
    await page.evaluate(() => window.cadcraft.doc.undo()); await T(page);
    m = await at(); ok(Math.abs(m.x - door.x) < 1e-9, 'undo puts it back');
    await page.evaluate(() => window.cadcraft.doc.redo()); await T(page);
    m = await at(); ok(Math.abs(m.x - door.x - 300) < 1e-6, 'redo moves it again');
    await page.screenshot({ path: path.join(SHOTS, 'moved.png') });

    step('sheet');
    // a sheet viewport, plotted to PDF with the layer on and frozen
    await page.evaluate(() => { const d = window.cadcraft.doc; window.cadcraft.host.showSpace(d.layouts[0]); }); await T(page, 700);
    const lay = await page.evaluate(() => window.cadcraft.doc.layout?.paper);
    if (lay) {
      await cmd(page, 'MVIEW', '10,10', (lay.w - 20) + ',' + (lay.h - 20)); await T(page, 700);
      await page.screenshot({ path: path.join(SHOTS, 'sheet.png') });
      const pdf = async (name) => {
        await cmd(page, 'PLOT'); await page.waitForSelector('[data-plot-save]', { state: 'visible' }); await T(page, 900);
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-plot-save]')]);
        const out = path.join(SHOTS, name); await dl.saveAs(out);
        await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await T(page);
        return fs.statSync(out).size;
      };
      const on = await pdf('sheet-on.pdf'); await frozen(page, true); const off = await pdf('sheet-frozen.pdf'); await frozen(page, false);
      ok(on > off + 200, 'a sheet plotted to PDF holds the objects (' + on + ' bytes with them, ' + off + ' with their layer frozen)');
    } else ok(false, 'the drawing has a sheet to plot');
    await page.evaluate(() => window.cadcraft.host.showSpace(null)); await T(page, 500);

    step('save');
    // Save as DWG (the app's own writer in the page) and open the saved file
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), (async () => { await cmd(page, 'SAVE'); await T(page, 1200); const b = page.locator('dialog[open] button.btn-plot').first(); if (await b.count()) await b.click(); })()]);
    ok(!!dl, 'SAVE downloads a file', dl ? dl.suggestedFilename() : '');
    if (dl) {
      const out = path.join(SHOTS, 'saved-' + dl.suggestedFilename()); await dl.saveAs(out);
      await T(page, 800);
      const said = (await state(page)).text;
      ok(/saved as blocks? of what/.test(said), 'the save report says they are saved as blocks');
      const again = await open(out);
      await zoom(again);
      const r = await again.evaluate(() => { const d = window.cadcraft.doc; return d.all().filter((e) => e.type === 'insert').map((e) => ({ block: e.block, x: e.x, y: e.y, layer: e.layer })); });
      ok(r.length === 2 && r.some((e) => Math.abs(e.x - door.x - 300) < 1e-6 && Math.abs(e.y - door.y - 200) < 1e-6), 'reopened: each is a block, the moved one where it was put', JSON.stringify(r));
      const after = await look(again);
      ok(after === before && !!before, 'reopened: the blocks hold the same shapes', before + ' -> ' + after);
      await again.screenshot({ path: path.join(SHOTS, 'reopened.png') });
      await again.close();
    }
    await page.close();
  }
  ok(!problems.length, 'no page errors', problems.slice(0, 3).join(' | '));
  console.log('  ' + limited.length + ' console lines of the site\'s rate limit (429) set aside');
  await ctx.close();
} finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
