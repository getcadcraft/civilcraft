#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.1195-1201 in the lab app (CadCraft): samples dialog fit at 922x579, File > Open a sample on an empty drawing, a new drawing is clean,
 *  settings search skips shut pop-ups, compare result line, Review panel under the compare bar.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-fx1195-1203.mjs */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('fx1195', 'fx1195');
try {
  const T = await H.open({ lunits: 0 });
  const p = T.page;
  await p.waitForTimeout(800);
  // FX.1197: NEW gives a clean drawing, no undo step, Drawing details still kept
  await T.typeCmd('NEW'); await p.waitForTimeout(1500);
  const st = await T.cc(() => { const d = window.cadcraft.doc; return { dirty: d.dirty, undo: d.undoStack.length, labels: d.undoStack.map((s) => s.label), info: !!d.meta.docinfo }; });
  console.log('1197', JSON.stringify(st));
  ok(!st.dirty && st.undo === 0 && st.info, 'FX.1197 a new drawing is clean, no undo step, details kept', JSON.stringify(st));
  // an edit of Drawing details afterwards is still one undo step and marks the drawing changed
  await T.cc(() => { const d = window.cadcraft.doc; d.change('A line', () => d.add({ type: 'line', layer: '0', a: { x: 0, y: 0 }, b: { x: 10, y: 10 } })); });
  ok(await T.cc(() => window.cadcraft.doc.dirty), 'an edit still marks the drawing changed');
  await T.cc(() => window.cadcraft.doc.undo?.()); 
  await T.typeCmd('NEW'); await p.waitForTimeout(800);
  // FX.1196: File > Open a sample on an empty drawing (the File menu of the Drafting style, opened by a click)
  await p.setViewportSize({ width: 922, height: 579 });
  await T.cc(() => window.ccInput.setStyle('drafting')); await p.waitForTimeout(600);
  const empty = await T.cc(() => window.cadcraft.doc.count());
  ok(empty === 0, 'the drawing is empty', String(empty));
  await p.locator('summary.cc-in-mtitle', { hasText: /File/ }).first().click(); await p.waitForTimeout(300);
  await T.shot('01-menu');
  const item = p.locator('[role="menuitem"][data-cmd="file.samples"]');
  ok(await item.count() === 1, 'File menu lists Open a sample');
  if (await item.count()) {
    const dis = await item.evaluate((n) => n.disabled || n.getAttribute('aria-disabled') === 'true');
    ok(!dis, 'FX.1196 Open a sample is not greyed on an empty drawing');
    await item.click();
    await p.waitForSelector('dialog[data-samples][open] .cc-sample', { timeout: 5000 }).catch(() => {});
    const n = await p.locator('dialog[data-samples][open] .cc-sample').count();
    ok(n > 0, 'FX.1196 the dialog lists samples', String(n));
    const dlgCount = await p.locator('dialog[data-samples]').count();
    ok(dlgCount === 1, 'one samples dialog only', String(dlgCount));
    // FX.1195: fits at 922x579 and scrolls inside
    const fit = await T.cc(() => {
      const d = document.querySelector('dialog[data-samples]'); const r = d.getBoundingClientRect(); const body = d.querySelector('.cc-samples');
      const btns = [...d.querySelectorAll('.cc-sample-btns button')].map((b) => { const q = b.getBoundingClientRect(); return { l: q.left, r: q.right }; });
      return { vw: innerWidth, vh: innerHeight, l: r.left, r: r.right, t: r.top, b: r.bottom, sw: d.scrollWidth, cw: d.clientWidth, bodySW: body.scrollWidth, bodyCW: body.clientWidth, btnsOut: btns.filter((q) => q.r > r.right + 1 || q.l < r.left - 1).length, nbtn: btns.length };
    });
    console.log('1195', JSON.stringify(fit));
    ok(fit.l >= 0 && fit.r <= fit.vw && fit.t >= 0 && fit.b <= fit.vh, 'FX.1195 dialog inside the 922x579 window', JSON.stringify(fit));
    ok(fit.bodySW <= fit.bodyCW + 1, 'FX.1195 no sideways overflow inside', JSON.stringify(fit));
    ok(fit.nbtn > 0 && fit.btnsOut === 0, 'FX.1195 Open and DXF buttons inside the dialog', JSON.stringify(fit));
    await T.shot('02-samples-922');
    await p.setViewportSize({ width: 640, height: 480 }); await p.waitForTimeout(300);
    const fit2 = await T.cc(() => { const d = document.querySelector('dialog[data-samples]'); const r = d.getBoundingClientRect(); const body = d.querySelector('.cc-samples'); return { ok: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, over: body.scrollWidth - body.clientWidth }; });
    ok(fit2.ok && fit2.over <= 1, 'FX.1195 still fits at 640x480', JSON.stringify(fit2));
    await T.shot('03-samples-640');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await p.setViewportSize({ width: 1440, height: 900 });
  }
  // FX.1198: settings search "arrange" shows no empty "Pick a style" card
  await T.cc(() => document.querySelector('[data-settings-open]')?.click());
  await p.waitForTimeout(500);
  await p.locator('[data-settings-search]').fill('arrange');
  await p.waitForTimeout(400);
  const cards = await T.cc(() => [...document.querySelectorAll('[data-app-settings] .shell-group')].filter((g) => !g.closest('.shell-find-off') && !g.classList.contains('shell-find-off') && g.getClientRects().length).map((g) => (g.querySelector('.shell-group-h')?.textContent || '').trim()));
  console.log('1198 groups shown', JSON.stringify(cards));
  ok(!cards.includes('Pick a style'), 'FX.1198 "arrange" shows no "Pick a style" card', JSON.stringify(cards));
  await p.locator('[data-settings-search]').fill('interface style');
  await p.waitForTimeout(400);
  const cards2 = await T.cc(() => [...document.querySelectorAll('[data-app-settings] .shell-group')].filter((g) => !g.classList.contains('shell-find-off') && g.getClientRects().length).map((g) => (g.querySelector('.shell-group-h')?.textContent || '').trim()));
  console.log('layout groups', JSON.stringify(cards2));
  ok(cards2.includes('Pick a style'), 'FX.1198 "interface style" still finds the layout card', JSON.stringify(cards2));
  await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  // FX.1200 / FX.1201: compare with a file, then Review
  await p.setViewportSize({ width: 1100, height: 700 });
  await T.cc(() => { const d = window.cadcraft.doc; d.change('A line', () => d.add({ type: 'line', layer: '0', a: { x: 0, y: 0 }, b: { x: 10, y: 10 } })); });
  await T.cc(() => { delete window.showOpenFilePicker; });
  const fc = p.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null);
  await T.typeCmd('DWGCOMPARE');
  const ch = await fc;
  ok(!!ch, 'DWGCOMPARE opens the file chooser');
  if (ch) {
    await ch.setFiles('/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/cadcraft/dev/samples/sample-asbuilt.dwg');
    await p.waitForSelector('dialog[open] button', { timeout: 8000 }).catch(() => {});
    await p.locator('dialog[open] button', { hasText: /older/i }).first().click().catch(() => {});
    await p.waitForSelector('.cc-cmpbar', { timeout: 30000 }).catch(() => {});
    const hist = await T.history();
    const line = (hist.match(/Compare:[^\n]*/g) || []).pop() || '';
    console.log('1200 line', line);
    ok(/against the drawing as it is now/.test(line) && !/against The /.test(line), 'FX.1200 result line has "the" in lower case mid-sentence', line);
    const rb = p.locator('[data-cmpf="review"]');
    if (await rb.count()) {
      await rb.click(); await p.waitForSelector('dialog[data-rev-panel][open]', { timeout: 5000 }).catch(() => {});
      const o = await T.cc(() => { const b = document.querySelector('.cc-cmpbar').getBoundingClientRect(), r = document.querySelector('dialog[data-rev-panel]').getBoundingClientRect(); return { barB: b.bottom, barT: b.top, panB: r.bottom, panT: r.top, barL: b.left, barR: b.right, panL: r.left, panR: r.right }; });
      console.log('1201', JSON.stringify(o), await T.cc(() => document.querySelector('dialog[data-rev-panel]').getAttribute('style')), await T.cc(() => { const b = document.querySelector('.cc-cmpbar').getBoundingClientRect(); return [b.top, b.bottom, innerHeight]; }));
      ok(o.panT >= o.barB - 1 || o.panB <= o.barT + 1, 'FX.1201 Review panel clear of the compare bar', JSON.stringify(o));
      await T.shot('04-review');
      await p.setViewportSize({ width: 922, height: 579 }); await p.waitForTimeout(300);
      const o2 = await T.cc(() => (() => { const b = document.querySelector('.cc-cmpbar').getBoundingClientRect(), r = document.querySelector('dialog[data-rev-panel]').getBoundingClientRect(); return { barB: b.bottom, barT: b.top, panT: r.top, panB: r.bottom }; })());
      ok(o2.panT >= o2.barB - 1 || o2.panB <= o2.barT + 1, 'FX.1201 still under the bar at 922x579', JSON.stringify(o2));
    } else ok(false, 'the compare bar has a Review button');
  }
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
finish();
