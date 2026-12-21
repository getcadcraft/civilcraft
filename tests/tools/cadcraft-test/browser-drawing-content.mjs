#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Content from a drawing in /lab/cadcraft: CONTENT, choose a DXF (then a DWG) made by test-drawing-content.mjs, the five lists,
 * Bring in, one Undo, Place, keep and Replace. Run: flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-drawing-content.mjs
 */
import { execFileSync } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os';
import { start, ok, finish, REPO } from './msg1206-harness.mjs';
// gpu-with: tools/cadcraft-test/fixtures/content
// The files are made by `node tools/cadcraft-test/test-drawing-content.mjs --write tools/cadcraft-test/fixtures/content` (the workstation has no app folder); made here when it can.
const FIX = path.join(REPO, 'tools/cadcraft-test/fixtures/content');
let dir;
if (fs.existsSync(path.join(FIX, 'many.dxf'))) dir = FIX;
else { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-')); execFileSync('node', [path.join(REPO, 'tools/cadcraft-test/test-drawing-content.mjs'), '--write', dir], { stdio: 'pipe' }); }
const H = await start('msg1206content', 'drawing-content');
const t0 = Date.now();
try {
  for (const ext of ['dxf', 'dwg']) {
    console.log('\n==== ' + ext.toUpperCase());
    const T = await H.open({});
    const { page, cc } = T;
    await cc(() => { delete window.showOpenFilePicker; });   // the plain file input, a chooser the test can answer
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

    // ---- MW.1150: hatch patterns and gradient fills ----
    console.log('== fills: hatch patterns and gradients from ' + ext);
    await T.typeCmd('RECTANG'); await T.typeCmd('0,0'); await T.typeCmd('100,100');
    const mark = () => cc(() => { const d = window.cadcraft.doc; return { undo: d.undoStack.length, n: d.all().length }; });
    const m0 = await mark();
    await page.locator('[data-content-open]').click();
    await dlg.locator('[data-content-recent]').selectOption({ label: 'office.' + ext });
    const fillRow = (kind, name) => dlg.locator(`[data-content-kind="${kind}"] li[data-content-row="${name}"]`);
    await fillRow('hatches', 'ZIGZAG').waitFor({ timeout: 30000 });
    const fc = {};
    for (const k of ['hatches', 'gradients']) fc[k] = +(await dlg.locator(`[data-content-kind="${k}"] [data-content-count]`).textContent());
    ok(fc.hatches === 1 && fc.gradients === 2, 'Hatch patterns (1) and Gradient fills (2) headings', JSON.stringify(fc));
    ok(await fillRow('hatches', 'ANSI31').count() === 0, 'the built-in ANSI31 is not listed');
    ok(await fillRow('hatches', 'ZIGZAG').locator('canvas').count() === 1, 'ZIGZAG has its picture');
    const gtext = await dlg.locator('[data-content-kind="gradients"]').textContent();
    ok(/Spherical/.test(gtext) && /3 stops/.test(gtext), 'gradient rows say their kind and colors', gtext.slice(0, 200));
    await T.shot(ext + '-6-fills-list');
    await fillRow('hatches', 'ZIGZAG').locator('input').check();
    ok(await dlg.locator('[data-content-keep]').isVisible(), 'Keep in Your patterns shows when a pattern is ticked');
    ok(await dlg.locator('[data-content-scale]').isVisible() && /25\.4|0\.03937|0\.0393/.test(await dlg.locator('[data-content-scale]').textContent()), 'the note under the list states the unit scale', await dlg.locator('[data-content-scale]').textContent());
    await dlg.locator('[data-content-keep]').check();
    await dlg.locator('[data-content-bring]').click();
    let say = await dlg.locator('[data-content-status]').textContent();
    ok(/added ZIGZAG/.test(say), 'status says the pattern was added', say);
    const st = await cc(() => ({ lib: window.cadcraft.engine.hatchLib?.get('ZIGZAG'), mine: JSON.parse(localStorage.getItem('cadcraft.hatchlib') || '{}').ZIGZAG }));
    ok(st.lib && st.mine && Math.abs(st.lib.lines[0].dy - 2 / 25.4) < 1e-6, 'ZIGZAG is in the session list and in Your patterns, scaled by 1/25.4 (inch drawing)', JSON.stringify(st.lib?.lines?.[0]));
    const m1 = await mark();
    ok(m1.undo === m0.undo && m1.n === m0.n, 'no undo step and no entity: the drawing is not changed', JSON.stringify([m0, m1]));
    await fillRow('hatches', 'ZIGZAG').locator('input').check();
    await dlg.locator('[data-content-bring]').click();
    say = await dlg.locator('[data-content-status]').textContent();
    ok(/kept \(already here\) ZIGZAG/.test(say), 'the same name is kept without Replace', say);
    await dlg.locator('[data-content-kind="gradients"] [data-content-all]').check();
    await dlg.locator('[data-content-bring]').click();
    say = await dlg.locator('[data-content-status]').textContent();
    const gs = await cc(() => ({ n: window.cadcraft.engine.hatchGrads?.size, kept: Object.keys(JSON.parse(localStorage.getItem('cadcraft.hatchgrads') || '{}')).length }));
    ok(gs.n === 2 && gs.kept === 2 && /Gradient fills: added/.test(say), 'both gradients are in the panel list and kept', say + JSON.stringify(gs));
    await dlg.locator('[data-content-filter]').fill('zig');
    ok(await fillRow('hatches', 'ZIGZAG').isVisible() && await dlg.locator('[data-content-kind="gradients"] li[data-content-row]').count() === 0, 'the filter works on the new headings');
    await dlg.locator('[data-content-filter]').fill('');
    // the hatch panel offers the gradients; HATCH can use ZIGZAG
    await fillRow('hatches', 'ZIGZAG').locator('[data-content-place]').click();
    await page.waitForFunction(() => window.cadcraft.engine?.running === 'HATCH');
    ok(await cc(() => window.cadcraft.engine.hatch.pattern) === 'ZIGZAG' && await dlg.count() === 0, 'Place closes the dialog and starts HATCH with ZIGZAG chosen');
    await T.typeCmd('50,50'); await T.typeCmd('');
    await page.waitForFunction(() => window.cadcraft.doc.all().some((e) => e.type === 'hatch'));
    const hz = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').map((e) => ({ p: e.pattern, d: !!(e.patdef || e.patlines) })));
    ok(hz.length === 1 && hz[0].p === 'ZIGZAG' && hz[0].d, 'the closed area is hatched with ZIGZAG', JSON.stringify(hz));
    await T.shot(ext + '-7-zigzag-hatch');
    await page.locator('[data-content-open]').click();
    await dlg.locator('[data-content-recent]').selectOption({ label: 'office.' + ext });
    await dlg.locator('[data-content-kind="gradients"] li[data-content-row^="Spherical"] [data-content-place]').first().click();
    await page.waitForFunction(() => window.cadcraft.engine?.running === 'HATCH');
    const gset = await cc(() => ({ p: window.cadcraft.engine.hatch.pattern, g: window.cadcraft.engine.hatch.grad }));
    ok(gset.p === 'GRADIENT' && gset.g?.n === 'SPHERICAL' && gset.g.c1 === '#ff0000' && gset.g.c2 === '#00ff00', 'Place on a gradient starts HATCH with its colors', JSON.stringify(gset));
    await page.waitForSelector('[data-hatch-panel] [data-hp-name]');
    const tiles = await page.locator('[data-hatch-panel] [data-hp-name]').evaluateAll((l) => l.map((x) => x.dataset.hpName));
    ok(tiles.filter((n) => /^(Spherical|Linear)/.test(n)).length === 2, 'the hatch panel lists the gradients under the names the dialog gave', JSON.stringify(tiles.filter((n) => /^(Spherical|Linear|GRADIENT)/.test(n))));
    // the open Hatch panel can sit over the command line at this window size: report it, then type into the field by focus (a person's keys reach it the same way)
    const over = await cc(() => { const i = document.querySelector('[data-cmd-input]').getBoundingClientRect(), h = document.querySelector('[data-hatch-panel]').getBoundingClientRect(); return { input: [i.left, i.top, i.right, i.bottom].map(Math.round), panel: [h.left, h.top, h.right, h.bottom].map(Math.round) }; });
    console.log('  hatch panel over the command line? ' + JSON.stringify(over));
    await T.shot(ext + '-7b-gradient-panel');
    await cc(() => document.querySelector('[data-cmd-input]').focus());
    await page.keyboard.type('55,55'); await T.key('Enter'); await T.key('Enter');
    await page.waitForFunction(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').length === 2);
    const hg = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').map((e) => JSON.stringify(e.xd || {})));
    ok(hg.some((x) => /SPHERICAL/.test(x) && /ff0000/.test(x)), 'the gradient hatch has the colors and type', hg.join('|').slice(0, 300));
    await T.shot(ext + '-8-gradient-hatch');
    // after a reload the kept pattern is under Your patterns
    await page.reload();
    await page.waitForFunction(() => !!window.cadcraft?.doc, null, { timeout: 60000 });
    await T.typeCmd('HATCHLIB');
    const tile = page.locator('[data-hl-name="ZIGZAG"][data-hl-kind="mine"]');
    await tile.waitFor({ timeout: 15000 });
    ok(await tile.count() === 1, 'after a reload ZIGZAG is under Your patterns');
    await T.key('Escape');
    if (ext === 'dxf') {
      console.log('== fills: 300 patterns');
      await page.locator('[data-content-open]').click().catch(() => {});
      if (!(await dlg.count())) await T.typeCmd('CONTENT');
      await cc(() => { delete window.showOpenFilePicker; });   // the page was reloaded above: the plain file input again
      const chooser2 = page.waitForEvent('filechooser');
      await dlg.locator('[data-content-choose]').click();
      const tm = Date.now();
      await (await chooser2).setFiles(path.join(dir, 'many.dxf'));
      await fillRow('hatches', 'P299').waitFor({ timeout: 30000 });
      const ms = Date.now() - tm;
      const nrows = await dlg.locator('[data-content-kind="hatches"] li[data-content-row]').count();
      console.log('  300 patterns: file chosen to list shown in ' + ms + ' ms');
      ok(nrows === 300 && ms < 1000, '300 patterns listed in under a second (' + ms + ' ms, from choosing the file)', nrows + ' rows');
      await T.key('Escape');
    }
    await T.ctx.close();
  }
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
if (dir !== FIX) fs.rmSync(dir, { recursive: true, force: true });
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
