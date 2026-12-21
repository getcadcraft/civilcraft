#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1093: keynotes from your own keynote file, in the real /lab/bimcraft page (made-up keynote lines only).
 *   1 a model with walls, two doors and a duct; Properties of a wall: Keynote, Load a keynote file…; 20 lines loaded
 *   2 two typed words narrow the list; one choice sets three walls; ONE Undo clears all three
 *   3 a plan mark with Text from Keynote shows the key and follows a changed keynote
 *   4 Tag all untagged with Keynote: only elements with a keynote; the message counts the others
 *   5 an elevation: Mark with Keynote shows the same key
 *   6 the plan on a sheet, Keynotes: exactly the keys marked on that plan, under their own keys; a sheet with none keeps the old legend
 *   7 save, reopen: the table, the keynotes and the marks are there; Find by CadCraft_Keynote.Key
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1093 --lab --timeout 600 -- tools/bimcraft-test/browser-keynotes.mjs   (ws11a) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mw1093', 'mw1093');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const marks = () => page.evaluate(() => window.bimcraftAnnos.marks());
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, keynote: w.keynote || '' })));
const LINES = ['M1.01, Face brick, running bond', 'M1.02, Face brick, stack bond', 'M1.03, Concrete block, painted', 'M1.04, Stone veneer, split face', 'M2.01, Metal flashing, zinc',
  'M2.02, Sealant joint, backer rod', 'M3.01, Roof membrane, single ply', 'M3.02, Roof insulation, rigid board', 'M4.01, Gypsum board, level 4 finish', 'M4.02, Gypsum board, moisture resistant',
  'M5.01, Hollow metal frame, welded', 'M5.02, Hollow metal door, flush', 'M6.01, Aluminum window, thermal break', 'M6.02, Curtain wall, unitized', 'M7.01, Duct insulation, foil faced',
  'M7.02, Duct hanger, strap', 'M8.01, Floor tile, porcelain', 'M8.02, Carpet tile, loop pile', 'M9.01, Paint, two coats', 'M9.02, Paint, primer only'].join('\n');
let W, M, opts;
try {
  await T.newPlan();
  console.log('== 1. walls, two doors, a duct');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [8000, 0], [8000, 5000], [0, 5000]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await T.tool('door'); await T.planClick(1500, 0); await T.settled();
  await T.planClick(5000, 0); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const duct = await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), st = window.bimcraftPlan.state.data.levels[0].guid;
    await window.bimcraftMep.commit(M.placeRun({ storey: st, kind: 'duct', system: 'supply', shape: 'rect', w: 600, h: 300, flow: 0, points: [[1000, 3000], [5000, 3000]], ends: [null, null] }), { label: 'duct', verb: 'drew' });
    return true;
  });
  await T.settled(); await page.waitForTimeout(500);
  W = await walls();
  ok(duct && W.length === 3 || W.length === 4, 'the model has its walls', W.length);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  await T.tool('select');
  await T.planClick(4000, 5000); await page.waitForTimeout(700);
  await shot('01-wall-picked');
  const props = () => page.evaluate(() => document.querySelector('[data-props]')?.textContent || '');
  ok(await page.isVisible('[data-model-keynote] [data-keynote-load]'), 'Properties of a wall: Keynote with Load a keynote file…', (await props()).slice(0, 200));
  await page.setInputFiles('[data-keynote-file]', { name: 'office-keynotes.csv', mimeType: 'text/csv', buffer: Buffer.from(LINES) });
  await page.waitForFunction(() => /20 keynotes loaded/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  ok(/20 keynotes loaded from office-keynotes\.csv/.test(await status()), 'the status line counts 20', await status());
  await T.settled();

  try {
  console.log('== 2. type two words; one choice sets three walls; one Undo clears them');
  await T.tool('select');
  const pickWalls = async () => {
    await T.planClick(4000, 5000);
    await page.keyboard.down('Shift'); await T.planClick(8000, 2500); await T.planClick(4000, 0); await page.keyboard.up('Shift');
    await page.waitForTimeout(600);
  };
  await pickWalls();
  await page.waitForSelector('[data-keynote-input]', { timeout: 20000 }).catch(() => {});
  ok(await page.isVisible('[data-keynote-input]'), 'Properties now shows the Keynote box (no file to load again)');
  await shot('02-keynote-box');
  await page.fill('[data-keynote-input]', 'face bond'); await page.waitForTimeout(250);
  opts = await page.$$eval('[data-keynote-option]', (n) => n.map((x) => x.getAttribute('data-keynote-option')));
  ok(opts.join() === 'M1.01,M1.02', 'two words narrow the list to the lines that hold both', opts);
  await page.fill('[data-keynote-input]', 'face running'); await page.waitForTimeout(250);
  opts = await page.$$eval('[data-keynote-option]', (n) => n.map((x) => x.getAttribute('data-keynote-option')));
  ok(opts.join() === 'M1.01', 'another two words give one line', opts);
  const nSel = await page.evaluate(() => (document.querySelector('[data-props]')?.textContent.match(/(\d+) (selected|elements|picked)/) || [])[0] || '');
  await page.dispatchEvent('[data-keynote-option="M1.01"]', 'mousedown'); await T.settled(); await page.waitForTimeout(500);
  W = await walls();
  const keyed = W.filter((w) => w.keynote === 'M1.01');
  console.log('   selected: ' + nSel + '; keyed walls: ' + keyed.length + '; status: ' + await status());
  ok(keyed.length >= 3, 'one choice set the picked walls', W);
  await shot('03-keynoted');
  await page.keyboard.press('Control+z'); await T.settled();
  ok((await walls()).filter((w) => w.keynote).length === 0, 'ONE Undo clears all of them');
  await page.keyboard.press('Control+y'); await T.settled();
  ok((await walls()).filter((w) => w.keynote === 'M1.01').length === keyed.length, 'Redo sets them again');
  // a key that is not in the file is refused
  await pickWalls();
  await page.fill('[data-keynote-input]', 'zzzz'); await page.press('[data-keynote-input]', 'Enter'); await page.waitForTimeout(300);
  ok(/not in the keynote file/.test(await status()), 'a key typed that is not in the file is refused', await status());

  } catch (e) { T.ok(false, 'section 2 error: ' + (e.stack || e).toString().slice(0, 400)); await shot('err-2').catch(() => {}); }
  try {
  console.log('== 3. a plan mark with Text from Keynote');
  await T.tool('tagMark');
  const mopt = '[data-mopts="tagMark"] select';
  await page.evaluate(() => { const s = [...document.querySelectorAll('[data-mopts="tagMark"] select')].find((x) => [...x.options].some((o) => o.value === 'keynote')); s.value = 'keynote'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await T.planClick(4000, 5000); await T.settled();
  M = await marks();
  ok(M.length === 1 && M[0].text === 'M1.01', 'the mark shows the key', M.map((m) => m.text));
  await shot('04-mark');
  await T.tool('select');
  await T.planClick(7000, 5000); await page.waitForTimeout(500);
  await page.fill('[data-keynote-input]', 'M2.01'); await page.press('[data-keynote-input]', 'Enter'); await T.settled(); await page.waitForTimeout(600);
  M = await marks();
  ok(M.length === 1 && M[0].text === 'M2.01', 'the keynote changed in Properties: the mark changes with no other step', M.map((m) => m.text));

  } catch (e) { T.ok(false, 'section 3 error: ' + (e.stack || e).toString().slice(0, 400)); await shot('err-3').catch(() => {}); }
  try {
  console.log('== 4. Tag all untagged with Keynote');
  await T.tool('tagAll');
  await page.evaluate(() => { for (const k of ['door', 'window', 'duct', 'pipe', 'terminal', 'fixture', 'equipment']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && c.checked) c.click(); } const w = document.querySelector('[data-all-wall]'); if (w && !w.checked) w.click(); const d = document.querySelector('[data-all-door]'); if (d && !d.checked) d.click(); });
  await page.selectOption('[data-all-wallsrc]', 'keynote'); await page.waitForTimeout(300);
  const info = await page.evaluate(() => document.querySelector('[data-all-info]')?.textContent || '');
  console.log('   info: ' + info);
  ok(/left out: no keynote/.test(info), 'the panel counts the elements with no keynote', info);
  await page.evaluate(() => document.querySelector('[data-all-ok]').click()); await T.settled();
  const st4 = await status();
  console.log('   status: ' + st4);
  M = await marks();
  const wallKeyed = (await walls()).filter((w) => w.keynote).length;
  ok(M.length === wallKeyed && M.every((m) => /^M\d\.\d\d$/.test(m.text)), 'only elements with a keynote were tagged (' + M.length + ' marks, ' + wallKeyed + ' keynoted)', M.map((m) => m.text));
  ok(/left out: no keynote/.test(st4), 'the message says how many had none', st4);
  await shot('05-tag-all');

  } catch (e) { T.ok(false, 'section 4 error: ' + (e.stack || e).toString().slice(0, 400)); await shot('err-4').catch(() => {}); }
  try {
  console.log('== 5. an elevation: Mark with Keynote');
  await T.tool('select');
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south')); await page.waitForSelector('[data-evdr-row]:not([hidden])', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.click('[data-ev-tool="vmark"]'); await page.waitForTimeout(300);
  await page.selectOption('[data-evm-src]', 'keynote'); await page.waitForTimeout(200);
  await page.locator('[data-ev-svg]').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  const scr = (x, y) => page.evaluate(([x, y]) => { const p = new DOMPoint(x, -y).matrixTransform(document.querySelector('[data-ev-svg]').getScreenCTM()); return [p.x, p.y]; }, [x, y]);
  const south = (await walls()).find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
  const [ex, ey] = await scr(3000, 1000);
  await page.mouse.click(ex, ey); await page.waitForTimeout(800);
  console.log('   status: ' + await status() + '; marks: ' + JSON.stringify(await page.evaluate(() => window.bimcraftElevMarks?.marks?.().map((m) => [m.of, m.src, m.text]))));
  const evText = await page.evaluate(() => [...document.querySelectorAll('[data-ev-svg] text')].map((t) => t.textContent).join('|'));
  console.log('   elevation text: ' + evText.slice(0, 200) + '; south keynote: ' + south?.keynote);
  ok(south && south.keynote && evText.includes(south.keynote), 'the elevation mark shows the same key as the plan: ' + south?.keynote);
  await shot('06-elevation');
  await page.click('[data-ev-close]').catch(() => {}); await page.waitForTimeout(800);

  } catch (e) { T.ok(false, 'section 5 error: ' + (e.stack || e).toString().slice(0, 400)); await shot('err-5').catch(() => {}); }
  try {
  console.log('== 6. the plan on a sheet: Keynotes');
  await page.evaluate(() => document.querySelector('[data-pb-newsheet]')?.click());
  await page.waitForSelector('[data-sh-dialog]', { timeout: 30000 });
  await page.fill('[data-sh-dialog] [data-sh-number]', 'A-101');
  await page.click('[data-sh-dialog] [data-sh-add^="plan:"]'); await page.waitForTimeout(700);
  await page.click('[data-sh-dialog] [data-sh-keynotes]'); await page.waitForTimeout(800);
  const lg = await page.inputValue('[data-sh-dialog] [data-sh-legend]');
  console.log('   legend:\n' + lg.split('\n').map((l) => '     ' + l).join('\n'));
  const marked = [...new Set((await marks()).map((m) => m.text))].sort();
  const lgKeys = lg.split('\n').map((l) => l.split('\t')[0]).filter(Boolean).sort();
  ok(lgKeys.length > 0 && lgKeys.join() === marked.join(), 'the legend lists exactly the keys marked on the plan: ' + lgKeys.join(' '), { lgKeys, marked });
  const texts = LINES.split('\n').map((l) => l.split(', ')).filter((c) => lgKeys.includes(c[0]));
  ok(texts.every((c) => lg.includes(c[0] + '\t' + c[1] + ', ' + c[2])), 'each line carries its key and the file\'s words');
  await shot('07-sheet-legend');
  await page.click('[data-sh-dialog] [data-sh-save]'); await page.waitForSelector('[data-sh-dialog]', { state: 'detached' }); await T.settled();
  // a sheet whose views hold no keynote marks gets the legend of classification codes and layers as before
  await page.evaluate(() => { window.bimcraftLegendSource = () => [{ kind: 'layer', key: 'L-1', text: 'Layer one', count: 2 }, { kind: 'classification', key: 'C-1', text: 'Class one', count: 1 }]; document.querySelector('[data-pb-newsheet]')?.click(); });
  await page.waitForSelector('[data-sh-dialog]', { timeout: 30000 });
  await page.fill('[data-sh-dialog] [data-sh-number]', 'A-102');
  await page.click('[data-sh-dialog] [data-sh-keynotes]'); await page.waitForTimeout(600);
  const old = await page.inputValue('[data-sh-dialog] [data-sh-legend]');
  console.log('   a sheet with no keynote marks: ' + JSON.stringify(old));
  ok(/^1\tClass one\n2\tLayer one$/.test(old), 'a sheet with no keynote marks gives the legend of classification codes and layers as before', old);
  await page.click('[data-sh-dialog] button[value="cancel"]').catch(() => {}); await page.waitForSelector('[data-sh-dialog]', { state: 'detached' }).catch(() => {});

  } catch (e) { T.ok(false, 'section 6 error: ' + (e.stack || e).toString().slice(0, 400)); await shot('err-6').catch(() => {}); }
  try {
  console.log('== 7. save, close, open');
  const bytes = await page.evaluate(async () => { const b = window.bimcraftLive.editor.save(); return Array.from(b); });
  const before = JSON.stringify((await marks()).map((m) => [m.element, m.text]).sort());
  const wallsBefore = (await walls()).map((w) => w.keynote).sort().join();
  await T.load(Buffer.from(bytes), 'keynotes.ifc');
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 1, null, { timeout: 120000 });
  await T.settled(); await page.waitForTimeout(800);
  ok((await walls()).map((w) => w.keynote).sort().join() === wallsBefore, 'the keynotes are there after reopening', wallsBefore);
  ok(JSON.stringify((await marks()).map((m) => [m.element, m.text]).sort()) === before, 'the marks are there after reopening');
  await T.tool('select'); await T.planClick(7000, 5000); await page.waitForTimeout(600);
  await page.waitForSelector('[data-keynote-input]', { timeout: 20000 }).catch(() => {});
  await page.fill('[data-keynote-input]', 'tile'); await page.waitForTimeout(250);
  opts = await page.$$eval('[data-keynote-option]', (n) => n.map((x) => x.getAttribute('data-keynote-option')));
  ok(opts.join() === 'M8.01,M8.02', 'the Keynote box offers the lines with no file loaded again', opts);
  const found = await page.evaluate(async () => {
    const MW = await import('/assets/apps/bimcraft/dev/model-write.js'), K = await import('/assets/apps/bimcraft/dev/keynote-table.js'), e = window.bimcraftLive.editor;
    const w = new MW.ModelWriter(e.W, e.api, e.mid);
    return { table: K.readKeynoteTable(w).rows.length, used: [...K.keynotesIn(w)] };
  });
  console.log('   in the model after reopening: ' + JSON.stringify(found));
  const sheetLg = await page.evaluate(async () => {
    const MW = await import('/assets/apps/bimcraft/dev/model-write.js'), V = await import('/assets/apps/bimcraft/dev/views-model.js'), e = window.bimcraftLive.editor;
    return V.readSheets(new MW.ModelWriter(e.W, e.api, e.mid)).map((x) => ({ number: x.number, legend: x.legend.map((l) => [l.kind, String(l.n), l.key, l.text]) }));
  });
  console.log('   saved sheets: ' + JSON.stringify(sheetLg));
  const a101 = sheetLg.find((x) => x.number === 'A-101' && x.legend.length > 0);   // the sheet dialog can leave a second, empty sheet of the same number
  ok(a101 && a101.legend.length > 0 && a101.legend.every((l) => l[0] === 'keynote' && l[1] === l[2]), 'the saved sheet keeps its keynote legend (kind keynote, number = key) after reopening', sheetLg);
  ok(found.table === 20 && found.used.length >= 1, 'the table (20 lines) and the keynotes are in the reopened model (CadCraft_Keynote.Key on the elements)', found);
  await shot('08-reopened');
  } catch (e) { T.ok(false, 'section 7 error: ' + (e.stack || e).toString().slice(0, 400)); await shot('err-7').catch(() => {}); }
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 700)); await shot('99-error').catch(() => {}); }
await T.finish();
