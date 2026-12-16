#!/usr/bin/env node
// gpu-with: public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc tools/shell-test
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.638: frames on room tags, frames and fields in plan notes, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-mw638-frames.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mw638', 'mw638');
const { page, ok, shot } = T;
page.on('pageerror', (e) => console.log('PAGEERROR', String(e.stack || e.message).slice(0, 600)));
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);
const roomSyms = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.texts?.length && s.texts.some((t) => /Room/.test(t.text))).map((s) => ({ texts: s.texts.map((t) => t.text), lines: (s.lines || []).length })));
const notes = () => page.evaluate(() => window.bimcraftAnnos.items().filter((a) => a.kind === 'text').map((a) => a.text));
const annos = () => page.evaluate(() => (window.bimcraftPlan.view.scene.annos || []).map((a) => ({ key: a.key, texts: (a.prims || []).filter((p) => p.t === 'text').map((p) => p.s), polys: (a.prims || []).filter((p) => p.t === 'poly' && p.pts.length > 4).length })));
const prims = async () => (await annos()).flatMap((a) => a.texts);
const setRoom = async (shape, second) => {
  await page.evaluate(() => document.querySelector('[data-pb-anno]').click());
  await page.waitForSelector('dialog[data-anno-dialog][open]');
  await page.selectOption('[data-tag-shape="room"]', shape); await page.selectOption('[data-tag-second="room"]', second);
  await page.click('[data-anno-ok]'); await T.settled();
  await page.waitForFunction(() => !document.querySelector('dialog[data-anno-dialog][open]'));
};
try {
  await T.newPlan();
  await page.evaluate(() => localStorage.setItem('bimcraft.model.units', 'mm'));   // the acceptance speaks of 900 and 1000 mm
  await T.newPlan();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.5; pv.render(); });
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await T.tool('tagroom'); await T.planClick(3000, 2000); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  let r = await roomSyms();
  ok(r.length === 1 && r[0].lines === 0, '1a. a room tag with no frame as before', r);
  await setRoom('pill', 'area');
  r = await roomSyms();
  ok(r.length === 1 && r[0].lines > 10 && r[0].texts.length === 3, '1b. pill frame round the room tag, area as the second line', r);
  await shot('01-pill');
  await page.click('[data-act="undo"]'); await T.settled(); await page.waitForTimeout(600);
  r = await roomSyms();
  ok(r.length === 1 && r[0].lines === 0, '1c. Undo returns the tag to no frame', r);
  await page.click('[data-act="redo"]').catch(() => {}); await T.settled(); await page.waitForTimeout(600);
  if (!(await roomSyms())[0]?.lines) await setRoom('pill', 'area');
  const b64 = await page.evaluate(() => { const bytes = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  const bytes = Buffer.from(b64, 'base64');
  ok(bytes.toString('latin1').includes('cadcraft-tagstyle'), '1d. the saved file keeps the style');
  await T.load(bytes, 'mw638.ifc');
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(1500);
  r = await roomSyms();
  ok(r.length === 1 && r[0].lines > 10, '1e. reopened: the pill frame is kept', r);
  // 2, 3: notes
  await T.tool('door'); await T.planClick(3000, 0); await page.keyboard.press('Escape'); await T.settled();
  await T.tool('noteLeader');
  await T.planClick(3000, 0); await T.planClick(3000, -1800);
  await page.waitForSelector('dialog [data-anno-text]');
  await page.fill('[data-anno-text]', 'Door {mark} – {width}');
  await page.click('[data-anno-text-ok]'); await T.settled();
  ok((await notes()).includes('Door {mark} – {width}'), '2a. the typed text with its codes is what is kept', await notes());
  const drawn = await prims();
  ok(drawn.some((s) => /^Door .* – .*\d/.test(s) && !/\{/.test(s)), '2b. the note draws filled text', drawn.filter((s) => /Door/.test(s)));
  await T.tool('noteText'); await T.planClick(1000, -3000);
  await page.waitForSelector('dialog [data-anno-text]');
  await page.fill('[data-anno-text]', 'Nothing: {mark}');
  await page.click('[data-anno-text-ok]'); await T.settled();
  ok((await prims()).includes('Nothing: –'), '3a. a note pointing at nothing shows a dash', (await prims()).filter((s) => /Nothing/.test(s)));
  await page.click('[data-mtool="select"]');
  const key = (await annos()).find((a) => a.texts.some((t) => /^Nothing/.test(t)))?.key;
  await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key); await page.waitForTimeout(400);
  ok(!!(await page.$('[data-pa-frame]')) && !!(await page.$('[data-pa-field]')), '3b. Properties of a note: Frame and Insert field');
  await page.selectOption('[data-pa-frame]', 'box'); await T.settled(); await page.waitForTimeout(500);
  const fr = (await annos()).find((a) => a.texts.some((t) => /^Nothing/.test(t)));
  ok(fr && fr.polys >= 1 && fr.texts.includes('Nothing: \u2013'), '3c. a box frame drawn round the dash note', fr);
  const key2 = (await annos()).find((a) => a.texts.some((t) => /^Nothing/.test(t)))?.key;
  await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), key2); await page.waitForTimeout(500);
  await page.selectOption('[data-pa-field]', 'name', { timeout: 15000 }); await T.settled(); await page.waitForTimeout(500);
  ok((await notes()).some((n) => /Nothing: \{mark\}.*\{name\}/s.test(n)), '3d. the picker inserts a field code', await notes());
  await shot('02-notes');
  // 2c, 2d: the door's width changed in Properties, the note on it follows
  const doorNote = async () => (await annos()).find((a) => a.texts.some((t) => /^Door /.test(t)));
  await page.evaluate((k) => window.bimcraftRes.api.host.select([k]), (await doorNote()).key); await page.waitForTimeout(400);
  await page.selectOption('[data-pa-frame]', 'hex'); await T.settled(); await page.waitForTimeout(500);
  ok((await doorNote()).polys >= 1, '2c. a hexagon frame on the door note', await doorNote());
  await page.click('[data-mtool="select"]'); await T.planClick(3350, 0); await page.waitForSelector('[data-mp-ow]');
  const setWidth = async (mm) => { await page.fill('[data-mp-ow]', String(mm)); await page.press('[data-mp-ow]', 'Enter'); await T.settled(); await page.waitForTimeout(700); };
  await setWidth(900);
  const w900 = (await doorNote()).texts.join('|');
  ok(/– 900( mm)?$/.test(w900), '2d. door 900 wide: the note reads 900', w900);
  await setWidth(1000);
  const w1000 = (await doorNote()).texts.join('|');
  ok(/– 1000( mm)?$/.test(w1000), '2e. width changed to 1000: the note reads 1000', w1000);
  await shot('03-width');
  // 4: the plan on a sheet, PDF and DXF of the sheet, read back
  const openSheets = async () => {
    await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
    await page.waitForSelector('[data-res-sheets-dlg][open] [data-res-shview] svg'); await page.waitForTimeout(1200);
  };
  const download = async (click) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), click()]); return fs.readFileSync(await d.path()); };
  const sheetPdf = async () => (await download(() => page.click('[data-res-shpdf]'))).toString('latin1');
  /** stroked paths of exactly n segments */
  const paths = (pdf, n) => (pdf.match(new RegExp('(?<![ml]\\n)(?:[\\d.-]+ [\\d.-]+ m\\n)(?:[\\d.-]+ [\\d.-]+ l\\n){' + n + '}S', 'g')) || []).length;
  await openSheets();
  const svg = await page.evaluate(() => { const v = document.querySelector('[data-res-shview] svg'); return { texts: [...v.querySelectorAll('text')].map((t) => t.textContent), hex: [...v.querySelectorAll('polyline')].filter((p) => p.getAttribute('points').trim().split(/\s+/).length === 7).length }; });
  ok(svg.texts.some((s) => /^Door .* – 1000/.test(s)) && svg.texts.some((s) => /^Nothing: –/.test(s)), '4a. the sheet shows the filled notes', svg.texts);
  ok(svg.hex >= 1, '4b. the sheet shows the hexagon frame', svg.hex);
  await shot('04-sheet');
  const pdf = await sheetPdf();
  ok(/\(Door [^)]*1000[^)]*\) Tj/.test(pdf) && !/\{mark\}|\{width\}/.test(pdf), '4c. sheet PDF: the filled note text', (pdf.match(/\([^)]*(Door|Nothing)[^)]*\) Tj/g) || []));
  ok(paths(pdf, 6) >= 1 && paths(pdf, 4) >= 1, '4d. sheet PDF: the hexagon and the box frame', [paths(pdf, 6), paths(pdf, 4)]);
  await page.click('[data-res-shcad]'); await page.waitForSelector('dialog[open] [data-cad-format]');
  await page.selectOption('[data-cad-format]', 'dxf');
  const dxf = (await download(() => page.click('[data-cad-save]'))).toString('utf8');
  const ents = (() => {
    const L = dxf.split(/\r?\n/), out = []; let cur = null, on = false;
    for (let i = 0; i + 1 < L.length; i += 2) {
      const c = Number(L[i]), v = L[i + 1];
      if (c === 2 && v === 'ENTITIES') { on = true; continue; }
      if (!on) continue;
      if (c === 0) { if (v === 'ENDSEC') break; cur = { type: v.trim(), layer: '', text: '', n: 0 }; out.push(cur); continue; }
      if (!cur) continue;
      if (c === 8) cur.layer = v; if (c === 1) cur.text = v; if (c === 90) cur.n = Number(v);
    }
    return out;
  })();
  // DXF writes characters outside ASCII as \\U+XXXX
  const dtexts = ents.filter((e) => /TEXT$/.test(e.type)).map((e) => e.layer + ': ' + e.text.replace(/\\U\+([0-9A-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
  ok(dtexts.some((s) => /^A-ANNO-TEXT: Door .* 1000/.test(s)) && dtexts.some((s) => /^A-ANNO-TEXT: Nothing: /.test(s)) && !/\{mark\}|\{width\}/.test(dxf), '4e. sheet DXF: the filled note texts', dtexts);
  const polys = ents.filter((e) => e.type === 'LWPOLYLINE' && /^A-ANNO/.test(e.layer));
  ok(polys.some((e) => e.n === 6) && polys.some((e) => e.n === 4), '4f. sheet DXF: the hexagon and the box frame', polys.map((e) => e.layer + ':' + e.n));
  const frameLines = ents.filter((e) => e.type === 'LINE' && e.layer === 'A-AREA-IDEN').length;
  ok(frameLines === 26 && dtexts.some((s) => /^A-AREA-IDEN: /.test(s)), '4g. sheet DXF: the room tag pill (26 lines) on the tag layer', [frameLines, ents.filter((e) => e.type === 'LINE').map((e) => e.layer).reduce((o, l) => (o[l] = (o[l] || 0) + 1, o), {})]);
  const with1 = paths(pdf, 1);
  await page.click('[data-res-shclose]'); await T.settled();
  await setRoom('none', 'area');
  await openSheets();
  const without = paths(await sheetPdf(), 1);
  ok(with1 - without === 26, '4h. sheet PDF: the room tag pill is its 26 lines', [with1, without]);
  await page.click('[data-res-shclose]');
  // 1, on the showcase house: every room tag changes, Undo returns them, kept through save and reopen
  await T.load(fs.readFileSync(new URL('../../public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc', import.meta.url)), 'sample-house.ifc');
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(1500); await T.settled();
  const tags = () => page.evaluate(() => window.bimcraftPlan.view.scene.symbols.filter((s) => s.tagFrame).map((s) => ({ n: s.texts.length, lines: s.lines.length, last: s.texts.at(-1).text })));
  await page.evaluate(() => window.bimcraftSpaces.tagAll('room')); await T.settled(); await page.waitForTimeout(800);
  const plain = await tags();
  ok(plain.length >= 2 && plain.every((x) => x.lines === 0), '1f. showcase house: its rooms tagged, no frame', plain);
  await setRoom('pill', 'area'); await page.waitForTimeout(600);
  const framed = await tags();
  ok(framed.length === plain.length && framed.every((x) => x.lines === 26 && /m²|ft²/.test(x.last)), '1g. every room tag is a pill with the area as the second line', framed);
  await shot('05-showcase');
  await page.click('[data-act="undo"]'); await T.settled(); await page.waitForTimeout(700);
  ok((await tags()).every((x) => x.lines === 0), '1h. one Undo returns them all', await tags());
  await setRoom('pill', 'area');
  const again = await page.evaluate(() => { const b = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  await T.load(Buffer.from(again, 'base64'), 'sample-house.ifc');
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(2000); await T.settled();
  const kept = await tags();
  ok(kept.length === plain.length && kept.every((x) => x.lines === 26), '1i. saved and reopened: all kept', kept);
} catch (e) { ok(false, 'script error: ' + e.message); }
await T.finish();
