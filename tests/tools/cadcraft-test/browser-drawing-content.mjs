#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Content from a drawing in /lab/cadcraft: CONTENT, choose a DXF (then a DWG) made by test-drawing-content.mjs, the five lists,
 * Bring in, one Undo, Place, keep and Replace. Run: flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-drawing-content.mjs
 */
import { execFileSync } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os';
import { start, ok, finish, REPO } from './msg1206-harness.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-'));
execFileSync('node', [path.join(REPO, 'tools/cadcraft-test/test-drawing-content.mjs'), '--write', dir], { stdio: 'pipe' });
const H = await start('msg1206content', 'drawing-content');
const t0 = Date.now();
try {
  for (const ext of ['dxf', 'dwg']) {
    console.log('\n==== ' + ext.toUpperCase());
    const T = await H.open({});
    const { page, cc } = T;
    const dlg = page.locator('dialog[data-content]');
    const row = (kind, name) => dlg.locator(`[data-content-kind="${kind}"] li[data-content-row="${name}"]`);
    const layer = (n) => cc((n) => window.cadcraft.doc.layers.get(n) || null, n);
    const have = () => cc(() => { const d = window.cadcraft.doc; return { layers: [...d.layers.keys()], lt: [...d.linetypes.keys()], ts: [...d.textStyles.keys()], ds: [...d.dimStyles.keys()], blocks: [...d.blocks.keys()].filter((n) => !n.startsWith('*')) }; });
    const before = await have();

    console.log('== 1: CONTENT, choose the file');
    await T.typeCmd('CONTENT');
    ok(await dlg.isVisible(), 'the dialog opens from the command');
    const chooser = page.waitForEvent('filechooser');
    await dlg.locator('[data-content-choose]').click();
    await (await chooser).setFiles(path.join(dir, 'office.' + ext));
    await row('layers', 'A-WALL').waitFor({ timeout: 30000 });
    const counts = {};
    for (const k of ['blocks', 'layers', 'linetypes', 'textStyles', 'dimStyles']) counts[k] = +(await dlg.locator(`[data-content-kind="${k}"] [data-content-count]`).textContent());
    ok(counts.blocks === 2 && counts.layers === 3 && counts.linetypes >= 2 && counts.textStyles === 3 && counts.dimStyles === 2, 'five headings with counts', JSON.stringify(counts));
    await page.waitForFunction(() => !!document.querySelector('dialog[data-content] [data-content-thumb] svg path')?.getAttribute('d'));
    ok(true, 'blocks have their small picture');
    await T.shot(ext + '-1-list');

    console.log('== 2: tick A-WALL and OFFICE, Bring in, one Undo');
    await row('layers', 'A-WALL').locator('input').check();
    await row('dimStyles', 'OFFICE').locator('input').check();
    await dlg.locator('[data-content-bring]').click();
    let w = await layer('A-WALL'), h = await have();
    ok(w?.color === 5 && /^dashed$/i.test(w.linetype), 'A-WALL is blue and dashed', JSON.stringify(w));
    ok(h.lt.some((n) => /^dashed$/i.test(n)) && h.ds.includes('OFFICE') && h.ts.includes('NOTES') && !h.layers.includes('A-DOOR'), 'dashed loaded, OFFICE and NOTES exist, nothing unasked', JSON.stringify(h));
    ok((await row('layers', 'A-WALL').textContent()).includes('here'), 'the row now says it is here');
    await T.shot(ext + '-2-brought');
    await dlg.locator('[data-content-close]').click();
    const hist = await T.history();
    ok(/Layers: added A-WALL/.test(hist) && /Dimension styles: added OFFICE/.test(hist), 'a history line per heading', hist.slice(-400));
    ok((await page.locator('aside, body').first().textContent()).includes('A-WALL'), 'the Layers panel lists A-WALL');
    await T.typeCmd('U');
    h = await have();
    ok(JSON.stringify(h) === JSON.stringify(before), 'one Undo takes all of it back', JSON.stringify(h));

    console.log('== 3: Place DOOR from the list');
    await page.locator('[data-content-open]').click();
    ok(await dlg.isVisible(), 'opens from the Blocks panel');
    await dlg.locator('[data-content-recent]').selectOption({ label: 'office.' + ext });
    await row('blocks', 'DOOR').locator('[data-content-place]').click();
    await page.waitForFunction(() => window.cadcraft.engine?.running === 'INSERT' || /insertion point/i.test(document.querySelector('[data-prompt], .cc-prompt')?.textContent || ''));
    await T.typeCmd('50,50');
    const ins = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => ({ block: e.block, x: e.x, y: e.y, sx: e.sx })));
    h = await have();
    const units = await cc(() => window.cadcraft.doc.meta.units);
    const want = units === 'inches' ? 1 / 25.4 : 1;
    ok(ins.length === 1 && ins[0].block === 'DOOR' && Math.abs(ins[0].sx - want) < 1e-12, 'DOOR is inserted (drawing units: ' + (units || 'none') + ')', JSON.stringify(ins));
    ok(h.layers.includes('A-DOOR') && h.blocks.includes('HANDLE'), 'layer A-DOOR and the inner block came with it', JSON.stringify(h));
    await T.shot(ext + '-3-placed');

    console.log('== 4: red here, kept; Replace turns it blue');
    await T.typeCmd('CONTENT');
    await dlg.locator('[data-content-recent]').selectOption({ label: 'office.' + ext });
    await row('layers', 'A-WALL').locator('input').check();
    await dlg.locator('[data-content-bring]').click();
    await cc(() => window.cadcraft.doc.setLayer('A-WALL', { color: 1 }));
    await row('layers', 'A-WALL').locator('input').check();
    await dlg.locator('[data-content-bring]').click();
    let said = await dlg.locator('[data-content-status]').textContent();
    ok((await layer('A-WALL')).color === 1 && /kept \(already here\) A-WALL/.test(said), 'stays red, listed as kept', said);
    await dlg.locator('[data-content-replace]').check();
    await row('layers', 'A-WALL').locator('input').check();
    await dlg.locator('[data-content-bring]').click();
    said = await dlg.locator('[data-content-status]').textContent();
    ok((await layer('A-WALL')).color === 5 && /replaced A-WALL/.test(said), 'with Replace it turns blue', said);
    await row('blocks', 'DOOR').locator('input').check();
    await dlg.locator('[data-content-bring]').click();
    said = await dlg.locator('[data-content-status]').textContent();
    ok(/DOOR: 1 reference follows/.test(said), 'a redefined block names its references', said);

    console.log('== filter and a heading tick box');
    await dlg.locator('[data-content-filter]').fill('door');
    ok(await row('layers', 'A-DOOR').isVisible() && await row('layers', 'A-WALL').count() === 0, 'the filter narrows the lists');
    await dlg.locator('[data-content-kind="layers"] [data-content-all]').check();
    ok(await row('layers', 'A-DOOR').locator('input').isChecked() && await dlg.locator('[data-content-kind="layers"]').evaluate((d) => d.open), 'the heading box ticks its rows and leaves the fold open');
    ok(/\(1\)/.test(await dlg.locator('[data-content-bring]').textContent()), 'Bring in counts the ticks');
    await T.shot(ext + '-4-replace');
    await T.key('Escape');
    ok(await dlg.count() === 0, 'Escape closes it');
    console.log('== other units: Place into an inch drawing scales as INSERT, File does');
    await cc(() => { const d = window.cadcraft.doc; d.change('t', () => { for (const e of d.all()) d.remove(e.id); d.removeBlock('DOOR'); d.removeBlock('HANDLE'); d.setMeta({ units: 'inches' }); }); });
    await page.locator('[data-content-open]').click();
    await T.shot(ext + '-5-before-recent');
    await dlg.locator('[data-content-recent]').selectOption({ label: 'office.' + ext });
    await row('blocks', 'DOOR').locator('[data-content-place]').click();
    await page.waitForFunction(() => window.cadcraft.engine?.running === 'INSERT' && window.cadcraft.engine.expects === 'point');
    await T.typeCmd('10,10');
    const inch = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => ({ block: e.block, sx: e.sx })));
    ok(inch.length === 1 && inch[0].block === 'DOOR' && Math.abs(inch[0].sx - 1 / 25.4) < 1e-12, 'placed at 1/25.4', JSON.stringify(inch));
    ok(/type S and that scale/.test(await T.history()), 'the history states the units scale');
    const tool = await cc(() => !!document.querySelector('[data-cmd="CONTENT"]'));
    ok(tool, 'the Blocks group has the Content from a drawing entry');
    await T.ctx.close();
  }
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
fs.rmSync(dir, { recursive: true, force: true });
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
