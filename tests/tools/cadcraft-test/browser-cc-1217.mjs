#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** 2026-12-17 messages, lane cc, lab CadCraft, classic and PRO-cad1: FX.1337 door / window type letters, FX.1338 layer of many objects,
 *  FX.1340 the color dialog's Basic tab and own palettes.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cc-1217.mjs */
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1206-harness.mjs';
const H = await start('msg1217cc', 'cc-1217-tmp');
const SHOT = path.join(REPO, 'tmp/shots/msg1217-cc');
const t0 = Date.now();
const esc = async (T) => { await T.key('Escape'); await T.key('Escape'); };
try {
  for (const ws of ['classic', 'pro-cad1']) {
    console.log('== ' + ws);
    const T = await H.open({ url: '/lab/cadcraft' + (ws === 'classic' ? '' : '?workspace=' + ws) });
    const { page } = T;
    const shot = (n) => page.screenshot({ path: path.join(SHOT, ws + '-' + n + '.png') });
    await T.cc(() => document.querySelectorAll('.tour-toast').forEach((n) => n.remove()));
    // ---- FX.1337
    await T.typeCmd('WALL'); await T.typeCmd('0,0'); await T.typeCmd('6000,0'); await T.typeCmd(''); await esc(T);
    const ops = () => T.cc(() => [...window.cadcraft.doc.entities.values()].flatMap((e) => (JSON.stringify(e).match(/"st":"[a-z]+"/g) || [])).map((s) => s.slice(6, -1)));
    const stored = () => T.cc(async () => { const W = await import('/assets/apps/cadcraft/dev/plan2d/walls.js'); return window.cadcraft.doc.all().filter(W.isWall).flatMap((e) => W.model(e).ops.map((o) => o.k + ':' + o.st)); });
    await T.typeCmd('DOOR'); await T.typeCmd('Y');
    const p0 = await T.prompt(); console.log('  prompt: ' + p0);
    ok(/\[Single\/Double\/SLiding\/Pocket\/Opening\] <Single>:/.test(p0), 'the type prompt lists the types with their letters and the default', p0);
    await shot('door-prompt');
    const placeNow = () => T.cc(() => window.cadcraft.engine.promptText());
    let x = 30;
    for (const [word, want] of [['SL', 'sliding'], ['S', 'single'], ['Sliding', 'sliding'], ['single', 'single'], ['sl', 'sliding'], ['D', 'double'], ['', 'double'], ['P', 'pocket'], ['O', 'opening']]) {
      await T.typeCmd(word);
      const q = await placeNow();
      const name = { single: 'single door', double: 'double door', sliding: 'sliding', pocket: 'pocket door', opening: 'open doorway' }[want];
      ok(q.includes('(' + name + ','), 'door type "' + (word || 'Enter') + '" gives ' + want, q);
      await T.typeCmd('Y');
    }
    await T.typeCmd('SL'); await T.typeCmd('1500,0'); await esc(T);
    let s = await stored(); ok(s.includes('door:sliding'), 'a sliding door is placed in the wall', JSON.stringify(s));
    await T.typeCmd('WINDOW'); await T.typeCmd('Y');
    const pw = await T.prompt(); ok(/\[Fixed\/Casement\/Sliding\] <Fixed>:/.test(pw), 'window type prompt', pw);
    for (const [word, want] of [['C', 'casement window'], ['F', 'fixed window'], ['sl', 'sliding'], ['F', 'fixed window'], ['S', 'sliding']]) { await T.typeCmd(word); const q = await placeNow(); ok(q.includes('(' + want + ','), 'window type "' + word + '" gives ' + want, q); await T.typeCmd('Y'); }
    await T.typeCmd(''); await T.typeCmd('4500,0'); await esc(T);
    s = await stored(); ok(s.includes('window:sliding'), 'a sliding window is placed', JSON.stringify(s));
    await shot('placed');
    // ---- FX.1338: many objects of different kinds, one layer change, one undo
    await T.cc(() => { const d = window.cadcraft.doc; d.change('s', () => { d.addLayer({ name: 'Target', color: 1 }); d.add({ type: 'line', layer: '0', x1: 0, y1: 50, x2: 100, y2: 50 }); d.add({ type: 'circle', layer: '0', x: 150, y: 80, r: 20 }); d.add({ type: 'text', layer: '0', x: 20, y: 100, h: 8, s: 'Note', rot: 0, ha: 'left', va: 'baseline' }); }); window.cadcraft.host.setSelection(new Set(d.entities.keys())); });
    await page.waitForTimeout(800);
    const n = await T.cc(() => window.cadcraft.doc.entities.size);
    const layerSel = page.locator('.pg-row:has(:text-is("Layer")) select:visible').first();
    const have = await layerSel.count();
    ok(have === 1, 'Properties shows a Layer list with ' + n + ' mixed objects selected (walls, line, circle, text)');
    await shot('multi-before');
    const layers = () => T.cc(() => [...window.cadcraft.doc.entities.values()].map((e) => e.layer));
    const before = await layers();
    await layerSel.selectOption({ label: 'Target' }); await page.waitForTimeout(500);
    const after = await layers();
    ok(after.every((l) => l === 'Target'), 'all ' + n + ' objects moved to the layer', JSON.stringify(after));
    await shot('multi-after');
    await T.cc(() => window.cadcraft.doc.undo()); await page.waitForTimeout(200);
    ok(JSON.stringify(await layers()) === JSON.stringify(before), 'one undo puts every object back');
    // ---- FX.1340
    await T.cc(() => { localStorage.removeItem('cadcraft.colors.tab'); localStorage.removeItem('cadcraft.colors.palettes'); window.cadcraft.host.setSelection(new Set()); });
    const openDlg = async () => { await T.typeCmd('LAYER'); await page.waitForTimeout(400); await page.locator('dialog[data-layer-manager] tr:has([data-lm-name="Target"]) button[data-lm-color]').click(); await page.waitForTimeout(300); };
    const st = () => T.cc(() => { const d = document.querySelector('dialog[data-color-dialog][open]'); if (!d) return null; const r = d.getBoundingClientRect(); return { tab: d.querySelector('[data-cd-tab][aria-selected="true"]').dataset.cdTab, basic: d.querySelectorAll('[data-cd-basic]').length, mine: [...d.querySelectorAll('[data-cd-mine]')].map((b) => b.dataset.cdMine), pals: [...d.querySelectorAll('[data-cd-pal-sel] option')].map((o) => o.textContent), inWin: r.top >= 0 && r.bottom <= innerHeight, h: Math.round(r.height) }; });
    const layerColor = () => T.cc(() => window.cadcraft.doc.layers.get('Target').color);
    const closeAll = async () => { await T.cc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await esc(T); };
    const c = (sel) => page.locator('dialog[data-color-dialog] ' + sel).click();
    await openDlg(); let d = await st(); console.log('  dlg', JSON.stringify(d));
    ok(d?.tab === 'basic' && d.basic === 12 && d.inWin, 'the dialog opens on Basic: 12 large colors, inside the window');
    ok(await page.locator('dialog[data-color-dialog] [data-cd-pal-delete]').isHidden(), '"My colors" cannot be deleted');
    await shot('color-basic');
    await c('[data-cd-basic="5"]'); await c('[data-cd-ok]'); await page.waitForTimeout(300);
    ok(await layerColor() === 5, 'a basic color sets index 5', String(await layerColor()));
    await closeAll(); await openDlg();
    // a color of my own: chosen on True color, added on Basic
    await c('[data-cd-tab="true"]'); await page.fill('dialog[data-color-dialog] [data-cd-hex]', '#12ab34'); await c('[data-cd-tab="basic"]');
    await c('[data-cd-pal-add]'); d = await st(); ok(d.mine.join() === '#12ab34', 'Add chosen color puts it in My colors', JSON.stringify(d.mine));
    await c('[data-cd-pal-new]'); await page.fill('dialog[data-color-dialog] [data-cd-pal-name]', 'Site plan'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    d = await st(); ok(!!d && d.pals.join() === 'My colors,Site plan' && d.mine.length === 0, 'New palette: named, chosen, empty; Enter did not close the dialog', JSON.stringify(d));
    await c('[data-cd-pal-add]'); await c('[data-cd-tab="index"]'); await c('[data-cd-index="34"]'); await c('[data-cd-tab="basic"]'); await c('[data-cd-pal-add]');
    d = await st(); ok(d.mine.join() === '#12ab34,34', 'the palette holds a true color and an index color', JSON.stringify(d.mine));
    await shot('color-palette');
    await c('[data-cd-mine="34"]'); await c('[data-cd-ok]'); await page.waitForTimeout(300);
    ok(await layerColor() === 34, 'a palette color sets index 34', String(await layerColor()));
    await closeAll(); await openDlg(); d = await st();
    ok(d.tab === 'basic' && d.pals.join() === 'My colors,Site plan' && d.mine.join() === '#12ab34,34', 'palettes are still there the next time', JSON.stringify(d));
    await c('[data-cd-mine="34"]'); await c('[data-cd-pal-remove]'); d = await st(); ok(d.mine.join() === '#12ab34', 'Remove color', JSON.stringify(d.mine));
    await c('[data-cd-pal-delete]'); d = await st(); ok(d.pals.length === 2, 'Delete palette asks once');
    await c('[data-cd-pal-delete]'); d = await st(); ok(d.pals.join() === 'My colors' && d.mine.join() === '#12ab34', 'then deletes it, My colors kept', JSON.stringify(d));
    await c('[data-cd-tab="index"]'); await c('[data-cd-ok]'); await closeAll(); await openDlg(); d = await st();
    ok(d.tab === 'index' && await page.locator('dialog[data-color-dialog] [data-cd-index]').count() === 255, 'after choosing Index color it opens there; the 255 colors are there as before', JSON.stringify(d));
    await c('[data-cd-tab="recent"]'); await closeAll(); await openDlg(); d = await st(); ok(d.tab === 'index', 'a visit to Recent does not change where it opens', d.tab);
    await closeAll();
    await T.ctx.close();
  }
} catch (e) { ok(false, 'threw: ' + (e.stack || e)); }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
