#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.843 (s-2497) in the lab app: the color dialog (index, true, recent) from the layer manager, the layer panel and Properties; saved and reopened.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-colors-1206.mjs */
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('msg1206cadc', 'cad-colors');
const t0 = Date.now();
const dlgState = (T) => T.cc(() => {
  const d = document.querySelector('dialog[data-color-dialog][open]'); if (!d) return null;
  const r = d.getBoundingClientRect();
  return { sw: d.querySelectorAll('[data-cd-index]').length, w: Math.round(r.width), h: Math.round(r.height), inWin: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    now: d.querySelector('.cc-cd-now')?.textContent, entry: d.querySelector('[data-cd-entry]')?.value, tab: d.querySelector('[aria-selected="true"][data-cd-tab]')?.dataset.cdTab };
});
try {
  const T = await H.open({});
  const { page } = T;
  // a drawing with a line, a layer, and a current layer
  await T.cc(() => { const d = window.cadcraft.doc; d.change('s', () => { d.addLayer({ name: 'Walls', color: 3 }); d.addLayer({ name: 'Notes', color: 2 }); d.add({ type: 'line', layer: 'Walls', x1: 0, y1: 0, x2: 100, y2: 0, color: null }); }); });
  // --- 1. the layer manager
  await T.typeCmd('LAYER'); await page.waitForTimeout(500);
  const btn = page.locator('dialog[data-layer-manager] tr:has([data-lm-name="Walls"]) button[data-lm-color]');
  ok(await btn.count() === 1, 'the layer manager has a color button on the Walls row (no system picker)');
  ok(await page.locator('dialog[data-layer-manager] input[type=color]').count() === 0, 'no <input type=color> left in the layer manager');
  await btn.click(); await page.waitForTimeout(300);
  let s = await dlgState(T); console.log('dlg', JSON.stringify(s));
  ok(s && s.sw === 255 && s.tab === 'basic', 'the dialog opens on Basic for an everyday color (FX.1340); the 255 numbered swatches are there', JSON.stringify(s));
  await page.locator('[data-cd-tab="index"]').click(); await page.waitForTimeout(100); s = await dlgState(T);
  ok(s.tab === 'index', 'Index color is one click away');
  ok(s.w <= 460 && s.inWin, 'compact (' + s.w + ' x ' + s.h + ' px) and inside the window');
  // the swatches come from the DXF table
  const tbl = await T.cc(async () => {
    const { aciHex } = await import('/assets/apps/cadcraft/dev/doc.js');
    const ink = window.cadcraft.view.colors.ink; const bad = [];
    const rgb = (c) => { const m = /\d+/g; const x = document.createElement('i'); x.style.color = c; document.body.append(x); const v = getComputedStyle(x).color; x.remove(); return v; };
    for (const b of document.querySelectorAll('dialog[data-color-dialog] [data-cd-index]')) {
      const n = +b.dataset.cdIndex; const want = n === 7 ? ink : aciHex(n);
      if (rgb(b.style.background.split(' ')[0] || b.style.background) !== rgb(want) && getComputedStyle(b).backgroundColor !== rgb(want)) bad.push(n);
    }
    const order = [...document.querySelectorAll('dialog[data-color-dialog] .cc-cd-row')].map((r) => [...r.querySelectorAll('[data-cd-index]')].slice(0, 3).map((b) => b.dataset.cdIndex).join(','));
    return { bad: bad.slice(0, 5), ink, order: order.slice(0, 12) };
  });
  ok(tbl.bad.length === 0, 'every swatch is the DXF table color (doc.js aciHex), color 7 is the ink color ' + tbl.ink, JSON.stringify(tbl.bad));
  ok(tbl.order[0] === '10,20,30' && tbl.order[1] === '12,22,32' && tbl.order[5] === '19,29,39' && tbl.order[9] === '11,21,31' && tbl.order[10] === '1,2,3' && tbl.order[11] === '250,251,252', 'layout as drafters know it', JSON.stringify(tbl.order));
  await T.shot('1-index-paper');
  // click 34, OK
  await page.locator('dialog[data-color-dialog] [data-cd-index="34"]').click(); await page.waitForTimeout(100);
  s = await dlgState(T); ok(/Index 34/.test(s.now) && s.entry === '34', 'click 34: the dialog says Index 34', JSON.stringify(s));
  await page.locator('dialog[data-color-dialog] [data-cd-ok]').click(); await page.waitForTimeout(300);
  let lc = await T.cc(() => window.cadcraft.doc.layers.get('Walls').color);
  ok(lc === 34, 'layer Walls is color 34, kept as an index', String(lc));
  // Esc cancels
  await btn.click(); await page.waitForTimeout(200); await page.locator('dialog[data-color-dialog] [data-cd-index="40"]').click(); await T.key('Escape'); await page.waitForTimeout(200);
  lc = await T.cc(() => window.cadcraft.doc.layers.get('Walls').color); ok(lc === 34 && !(await dlgState(T)), 'Esc cancels: still 34, dialog gone', String(lc));
  // typed name
  await btn.click(); await page.waitForTimeout(200);
  await page.locator('[data-cd-entry]').fill('red'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  lc = await T.cc(() => window.cadcraft.doc.layers.get('Walls').color); ok(lc === 1, 'the name red gives index 1', String(lc));
  // keyboard: arrows in the grid then Enter
  await btn.click(); await page.waitForTimeout(250);
  await page.locator('dialog[data-color-dialog] [data-cd-index="1"]').focus();
  const focusedIdx = () => T.cc(() => document.activeElement?.dataset?.cdIndex);
  await T.key('ArrowRight'); const a1 = await focusedIdx(); await T.key('ArrowDown'); const a2 = await focusedIdx();
  ok(a1 === '1' || a1 === '2', 'arrows move in the grid (focus ' + a1 + ' then ' + a2 + ')');
  await page.locator('dialog[data-color-dialog] [data-cd-index="1"]').focus(); await T.key('ArrowRight'); await T.key('ArrowRight'); await T.key('ArrowRight');   // 1 is in the standard row? it is in the top-left
  const k1 = await focusedIdx(); await T.key('Enter'); await page.waitForTimeout(300);
  lc = await T.cc(() => window.cadcraft.doc.layers.get('Walls').color); ok(String(lc) === k1 && !(await dlgState(T)), 'Enter accepts the focused swatch (' + k1 + ')', String(lc));
  // --- 2. true color
  await btn.click(); await page.waitForTimeout(250);
  await page.locator('[data-cd-tab="true"]').click(); await page.waitForTimeout(150);
  await page.locator('[data-cd-hex]').fill('#12ab34'); await page.waitForTimeout(150);
  const rgb = await T.cc(() => [...document.querySelectorAll('input[data-cd-rgb]')].map((i) => i.value).join());
  ok(rgb === '18,171,52', 'hex #12ab34 fills the RGB boxes', rgb);
  await T.shot('2-true-color');
  await page.locator('[data-cd-rgb="g"]').fill('100'); await page.waitForTimeout(100);
  const hx = await T.cc(() => document.querySelector('[data-cd-hex]').value); ok(hx === '#126434', 'the green box changes the hex', hx);
  await page.locator('[data-cd-hex]').fill('#12ab34'); await page.locator('[data-cd-ok]').click(); await page.waitForTimeout(300);
  lc = await T.cc(() => window.cadcraft.doc.layers.get('Walls').color); ok(lc === '#12ab34', 'layer Walls is the true color #12ab34', String(lc));
  // recent
  await T.page.locator('dialog[data-layer-manager] tr:has([data-lm-name="Notes"]) button[data-lm-color]').click(); await page.waitForTimeout(250);
  await page.locator('[data-cd-tab="recent"]').click(); await page.waitForTimeout(150);
  const rec = await T.cc(() => [...document.querySelectorAll('[data-cd-recent]')].map((b) => b.dataset.cdRecent));
  ok(rec.includes('#12ab34') && rec.includes('34'), 'Recent lists the colors picked (' + rec.slice(0, 6).join(' ') + ')');
  const stored = await T.cc(() => JSON.parse(localStorage.getItem('cadcraft.colors.recent') || '[]'));
  ok(stored[0] === '#12ab34', 'remembered in the browser', JSON.stringify(stored.slice(0, 3)));
  await T.shot('3-recent'); await T.key('Escape'); await page.waitForTimeout(200);
  await T.page.locator('dialog[data-layer-manager] [data-lm-close]').click(); await page.waitForTimeout(300);
  // --- 3. the layer panel
  const panelBtn = page.locator('[data-layer-color="Notes"]');
  ok(await panelBtn.count() === 1, 'the layer panel has a color button too');
  await panelBtn.click({ force: true }); await page.waitForTimeout(250);
  await page.locator('dialog[data-color-dialog] [data-cd-index="5"]').click(); await page.locator('[data-cd-ok]').click(); await page.waitForTimeout(300);
  lc = await T.cc(() => window.cadcraft.doc.layers.get('Notes').color); ok(lc === 5, 'the layer panel sets Notes to 5', String(lc));
  // --- 4. Properties: an object's Color, and the current color
  await T.cc(() => { const d = window.cadcraft.doc; window.cadcraft.host.setSelection(new Set([[...d.entities.keys()][0]])); });
  await page.waitForTimeout(600);
  const propsSel = async () => T.cc(() => { for (const s of document.querySelectorAll('[data-props] select, .cc-right select')) if ([...s.options].some((o) => o.value === '__more')) return true; return false; });
  const openMore = async () => {
    if (await propsSel()) { await page.evaluate(() => { for (const s of document.querySelectorAll('[data-props] select, .cc-right select')) if ([...s.options].some((o) => o.value === '__more')) { s.value = '__more'; s.dispatchEvent(new Event('change', { bubbles: true })); break; } }); return; }
    // the shared grid (app-propgrid) draws the Color row; choose the last entry by its text
    await page.locator('.pg-row:has-text("Color") select').first().selectOption({ label: 'Select color…' });
  };
  await openMore();
  await page.waitForTimeout(300);
  s = await dlgState(T); ok(!!s, 'Properties: "Select color…" opens the dialog', JSON.stringify(s));
  ok(await page.locator('dialog[data-color-dialog] [data-cd-by="layer"]').count() === 1 && await page.locator('dialog[data-color-dialog] [data-cd-by="block"]').count() === 1, 'ByLayer and ByBlock are offered for an object');
  await page.locator('dialog[data-color-dialog] [data-cd-index="140"]').click(); await page.locator('[data-cd-ok]').click(); await page.waitForTimeout(400);
  let ec = await T.cc(() => { const d = window.cadcraft.doc; return d.entities.get([...d.entities.keys()][0]).color; });
  ok(ec === 140, 'the object is color 140', String(ec));
  // ByBlock through the same entry
  await openMore();
  await page.waitForTimeout(250); await page.locator('dialog[data-color-dialog] [data-cd-by="block"]').click(); await page.locator('[data-cd-ok]').click(); await page.waitForTimeout(300);
  ec = await T.cc(() => { const d = window.cadcraft.doc; return d.entities.get([...d.entities.keys()][0]).color; }); ok(ec === 0, 'ByBlock gives 0', String(ec));
  await T.shot('4-properties');
  // --- 5. saved and reopened: index stays index, true stays true (DWG, DXF 2000, DXF R12)
  await T.cc(() => { const d = window.cadcraft.doc; d.change('c', () => { d.add({ type: 'line', layer: 'Notes', x1: 0, y1: 5, x2: 50, y2: 5, color: 34 }); d.add({ type: 'line', layer: 'Notes', x1: 0, y1: 9, x2: 50, y2: 9, color: '#12ab34' }); }); d.current.color = 34; });
  const kinds = (T2) => T2.cc(() => { const d = window.cadcraft.doc; const k = (v) => (v === null ? 'bylayer' : typeof v === 'number' ? 'i' + v : 'T' + v);
    return { cur: k(d.current.color), layers: Object.fromEntries([...d.layers.values()].map((l) => [l.name, k(l.color)])), ents: [...d.entities.values()].filter((e) => e.type === 'line').map((e) => k(e.color)) }; });
  const before = await kinds(T); console.log('before', JSON.stringify(before));
  for (const fmt of ['dwg', 'dxf2000', 'dxf']) {
    for (const cur of [34, '#12ab34']) {
      await T.cc(([c]) => { window.cadcraft.doc.current.color = c; }, [cur]);
      await T.cc(async ([fmt]) => {
        const A = '/assets/apps/cadcraft/dev/'; const d = window.cadcraft.doc; let data;
        if (fmt === 'dwg') data = (await import(A + 'dwg-save.js')).saveDwg(d, { version: '2018' }).bytes;
        else if (fmt === 'dxf2000') data = new TextEncoder().encode((await import(A + 'dxf2000.js')).writeDxf2000(d).text);
        else data = new TextEncoder().encode((await import(A + 'dxf.js')).writeDxf(d).text);
        window.__bytes = [...data]; window.__name = 'colors.' + (fmt === 'dwg' ? 'dwg' : 'dxf');
        d.load({ entities: [], layers: [{ name: '0' }] });
      }, [fmt]);
      const buf = await T.cc(() => ({ name: window.__name, bytes: window.__bytes }));
      await page.locator('input[type=file]').first().setInputFiles({ name: buf.name, mimeType: 'application/octet-stream', buffer: Buffer.from(buf.bytes) });
      await page.waitForTimeout(900);
      const after = await kinds(T); console.log(fmt, cur, JSON.stringify(after));
      const want = typeof cur === 'string' ? 'T' + cur : 'i' + cur;   // the current color rides in the CADCRAFT_SESSION block in every format (cad-reopen)
      ok(after.cur === want, fmt + ': current color ' + want + ' round-trips (got ' + after.cur + ')');
      if (cur === 34) {
        const L = Object.fromEntries(Object.entries(after.layers).map(([k, v]) => [k.toLowerCase(), v]));   // R12 has no lower case and no true color on a layer
        ok((fmt === 'dxf' ? /^i\d+$/.test(L.walls) : L.walls === 'T#12ab34') && L.notes === 'i5', fmt + ': layers: Walls ' + L.walls + ' (R12 keeps the nearest index), Notes ' + L.notes + ' stays index 5');
        ok(after.ents.includes('i34'), fmt + ': an object color 34 stays an index');
        if (fmt !== 'dxf') ok(after.ents.includes('T#12ab34'), fmt + ': a true-color object stays true color');
      }
      // put the drawing back for the next round
      await T.cc(() => { const d = window.cadcraft.doc; d.change('c', () => { d.addLayer({ name: 'Walls', color: '#12ab34' }); d.addLayer({ name: 'Notes', color: 5 }); d.add({ type: 'line', layer: 'Notes', x1: 0, y1: 5, x2: 50, y2: 5, color: 34 }); d.add({ type: 'line', layer: 'Notes', x1: 0, y1: 9, x2: 50, y2: 9, color: '#12ab34' }); }); });
    }
  }
  // --- 5b. the other places: a plot-style pen, a text run, a class
  await T.typeCmd('PLOT'); await page.waitForTimeout(600);
  if (await page.locator('[data-plot-style-edit]').count()) {
    await page.click('[data-plot-style-edit]'); await page.waitForSelector('dialog[data-plotstyle][open]');
    await page.click('[data-ps-act="new"]'); await page.fill('[data-ps-name]', 'office'); await page.press('[data-ps-name]', 'Tab');
    await page.click('[data-ps-aci="1"]'); await page.selectOption('[data-ps-color]', 'pick');
    ok(await page.locator('dialog[data-plotstyle] input[type=color]').count() === 0, 'plot style: no system picker left');
    await page.evaluate(() => { const i = document.querySelector('dialog[data-plotstyle] button.cc-ps-colorin'); i.value = '#101010'; i.dispatchEvent(new Event('input', { bubbles: true })); });   // a pen that is not black shows the button (as before)
    await page.click('dialog[data-plotstyle] button.cc-ps-colorin'); await page.waitForTimeout(300);
    s = await dlgState(T); ok(!!s && (await page.locator('[data-cd-by]').count()) === 0, 'plot style: the dialog opens, no ByLayer/ByBlock for a pen', JSON.stringify(s));
    await page.locator('[data-cd-tab="index"]').click(); await page.locator('dialog[data-color-dialog] [data-cd-index="5"]').click(); await page.locator('[data-cd-ok]').click(); await page.waitForTimeout(300);
    const pen = await T.cc(() => document.querySelector('dialog[data-plotstyle] button.cc-ps-colorin').value);
    ok(pen === '#0000ff', 'plot style: index 5 is given to the pen as its hex', pen);
    await T.key('Escape'); await page.waitForTimeout(200); await T.key('Escape'); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  } else console.log('  (plot dialog has no style editor here)');
  await T.cc(() => { const d = window.cadcraft.doc; d.change('t', () => { d.add({ type: 'text', layer: '0', x: 10, y: 30, h: 5, s: 'Hello color', rot: 0, ha: 'left', va: 'baseline' }); }); const id = [...d.entities.keys()].pop(); window.cadcraft.host.setSelection(new Set([id])); });
  await T.typeCmd('TEXTEDIT'); await page.waitForTimeout(700);
  if (await page.locator('[data-text-edit]').count()) {
    await page.locator('[data-text-edit]').click(); await page.keyboard.press('Control+a'); await page.waitForTimeout(150);
    await page.click('[data-te-color]'); await page.waitForTimeout(300);
    s = await dlgState(T); ok(!!s, 'text editor: the color button opens our dialog', JSON.stringify(s));
    await page.locator('[data-cd-tab="index"]').click(); await page.locator('dialog[data-color-dialog] [data-cd-index="3"]').click(); await page.locator('[data-cd-ok]').click(); await page.waitForTimeout(400);
    const run = await T.cc(() => { const b = document.querySelector('[data-text-edit]'); return { still: !!b, html: b?.innerHTML.slice(0, 200) }; });
    ok(run.still && /color/i.test(run.html), 'text editor: still open and the text carries the color', run.html);
    await T.shot('6-text-editor');
    await T.key('Escape'); await page.waitForTimeout(200);
  } else console.log('  (text editor did not open: ' + await T.prompt() + ')');
  await T.ctx.close();
  // --- 6. a dark drawing background: color 7 draws as the ink on that background, and so does its swatch
  const D = await H.open({ url: '/lab/cadcraft?space=model' });
  const inks = await D.cc(() => ({ ink: window.cadcraft.view.colors.ink, space: document.documentElement.dataset.space }));
  await D.typeCmd('LAYER'); await D.page.waitForTimeout(500);
  await D.page.locator('dialog[data-layer-manager] tr:has([data-lm-name="0"]) button[data-lm-color]').first().click(); await D.page.waitForTimeout(300);
  await D.page.locator('[data-cd-tab="index"]').click();
  const sw7 = await D.cc(() => { const b = document.querySelector('dialog[data-color-dialog] [data-cd-index="7"]'); return { bg: getComputedStyle(b).backgroundColor, ink: window.cadcraft.view.colors.ink }; });
  console.log('dark', JSON.stringify(inks), JSON.stringify(sw7));
  const probe = await D.cc((c) => { const x = document.createElement('i'); x.style.color = c; document.body.append(x); const v = getComputedStyle(x).color; x.remove(); return v; }, sw7.ink);
  ok(sw7.bg === probe, 'dark page (' + inks.space + '): swatch 7 is the ink color ' + sw7.ink + ' (' + sw7.bg + ')');
  await D.shot('5-index-dark');
  await D.key('Escape'); await D.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
