// SPDX-License-Identifier: Apache-2.0
/** MW.787 in /lab/cadcraft: "each wire as its own part" of the Harness add-on. Run as root under the shared browser lock. */
import fs from 'node:fs';
import { openLab, REPO } from '../shell-test/lab-page.mjs';

const OUT = REPO + '/tmp/mw787';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

const lab = await openLab('mw787');
try {
  const { page, errors } = await lab.page('cadcraft', { prepare: false, viewport: { width: 1600, height: 1000 }, storage: { 'cc-addons:cadcraft': JSON.stringify({ off: {}, on: { electrical: true, harness: true } }) } });
  await page.waitForFunction(() => window.cadcraft?.commands?.has?.('HWIRE') && window.cadcraft.commands.has('ELWIRE'), null, { timeout: 60000 });
  const hook = () => page.evaluate(() => { const h = window.cadcraft.host; if (window.__log) return; window.__log = []; const p = h.print.bind(h); h.print = (s) => { window.__log.push(String(s)); return p(s); }; });
  // typed points after the first count from the last one (dynamic input), so every point is sent as absolute with #
  const abs = (s) => (/^-?[\d.]+,-?[\d.]+$/.test(s) ? '#' + s : s);
  const typed = async (...lines) => { for (const s of lines.map(abs)) { await page.fill('[data-cmd-input]', s); await page.press('[data-cmd-input]', 'Enter'); await page.waitForTimeout(220); } };
  const run = async (...lines) => { await hook(); await page.evaluate(() => { window.__log.length = 0; if (window.cadcraft.engine.busy) window.cadcraft.engine.escape(); }); await typed(...lines); await page.waitForTimeout(300); return page.evaluate(() => window.__log.slice()); };
  const escape = () => page.evaluate(() => { if (window.cadcraft.engine.busy) window.cadcraft.engine.escape(); });
  /** EXPORT the named file type → the downloaded bytes. */
  const exportFile = async (label) => {
    await escape();
    await typed('EXPORT');
    const dl = page.waitForEvent('download', { timeout: 20000 });
    const n = await page.evaluate((label) => {
      const b = [...document.querySelectorAll('button, a')].find((x) => x.offsetParent && x.textContent.trim().replace(/^\d+\s*/, '').startsWith(label));
      if (b) { b.click(); return true; } return false;
    }, label);
    if (!n) await typed(label);
    const d = await dl, f = OUT + '/' + d.suggestedFilename();
    await d.saveAs(f);
    return fs.readFileSync(f);
  };
  const csv = async (label) => String(await exportFile(label)).replace(/^﻿/, '').split('\r\n').filter(Boolean).map((l) => l.split(',').map((c) => c.replace(/^'/, '')));

  // the schematic: four symbols from Electrical's library, then three wires drawn with ELWIRE
  const pins = await page.evaluate(async () => {
    const S = await import('/assets/apps/cadcraft/dev/addons/electrical/lib/symbols.js'), doc = window.cadcraft.doc, out = {};
    for (const [key, sym, x, y, attrs] of [['F1', 'breaker', 0, 140, { TAG: '-F1' }], ['K1', 'coil', 0, 90, { TAG: '-K1' }], ['X1', 'terminal', 0, 30, { TAG: '-X1', P1: '1' }], ['S1', 'pushbutton.no', 0, -60, { TAG: '-S1' }]]) {
      let e;
      doc.change('place', () => { const b = S.symbolBlock(sym, 'iec'); S.ensureBlock(doc, b); e = doc.add({ type: 'insert', block: b.name, x, y, sx: 1, sy: 1, rot: 0, layer: 'EL-SYMBOL', attrs: S.symbolAttrs(sym, attrs) }); });
      out[key] = Object.fromEntries(S.pinsOf(e, doc.blocks.get(e.block)).map((p) => [p.tag, p.x + ',' + p.y]));
    }
    return out;
  });
  const bottom = (d) => d.A2 || d.P2, top = (d) => d.A1 || d.P1;
  await run('ELWIRE', bottom(pins.F1), top(pins.K1), ''); await escape();
  await run('ELWIRE', bottom(pins.K1), top(pins.X1), ''); await escape();
  await run('ELWIRE', bottom(pins.X1), top(pins.S1), ''); await escape();
  // a harness drawing with segments of different lengths, devices tied to its nodes, wires routed
  await run('HHARN', '', 'Main', '40,140', '40,100', '40,30', '40,-70', '');
  await run('HEND', '40,140', '-F1', '40,100', '-K1', '40,30', '-X1', '40,-70', '-S1', ''); await escape();
  let log = await run('HROUTE');
  ok(log.some((l) => /Routed 3 of 3 wires/.test(l)), 'three wires drawn and routed', log.join(' | '));
  const offBom = await csv('Bill of materials (CSV)'), offCut = await csv('Wire list (CSV)'), offFt = await csv('From-to list (CSV)');
  ok(offBom[0][1] === 'Item' && offCut[0][0] === 'Wire' && offFt[0][0] === 'Wire', 'choice off: the lists as before', offBom[0].join());

  // 1: switch the choice on in the Wiring panel section
  const box = page.locator('[data-hn-setting="ownParts-panel"]').first();
  await box.waitFor({ state: 'attached', timeout: 10000 });
  // as a person does: the section starts folded in the right panel, its heading opens it
  if (!await box.isVisible()) {
    const head = page.locator('aside.cc-right section.shell-addon-section', { has: page.locator('[data-hn-setting="ownParts-panel"]') }).locator('h2').first();
    await head.scrollIntoViewIfNeeded(); await head.click(); await page.waitForTimeout(500);
  }
  const visible = await box.isVisible();
  ok(visible, 'the Wiring heading opens the section with the choice');
  if (visible) { await box.scrollIntoViewIfNeeded(); await box.click(); } else await box.evaluate((el) => el.click());
  await page.waitForTimeout(800);
  await page.screenshot({ path: OUT + '/panel.png' });
  let bom = await csv('Bill of materials (CSV)');
  const wires = () => bom.filter((r) => r[0] === 'Wire');
  const col = (name) => bom[0].indexOf(name);
  const summary = () => wires().map((r) => [r[1], r[col('Length (mm)')], r[col('From')], r[col('To')]].join('/')).join(' ');
  ok(wires().length === 3 && new Set(wires().map((r) => r[1])).size === 3 && new Set(wires().map((r) => r[col('Length (mm)')])).size === 3 && new Set(wires().map((r) => r[col('From')] + r[col('To')])).size === 3, 'on: three wire rows with different numbers, lengths and ends', summary());
  console.log('  rows: ' + summary());
  const harn = () => bom.filter((r) => r[0] === 'Harness');
  ok(harn().length === 1 && harn()[0][1] === 'H-1', 'the harness drawing is a part H-1', JSON.stringify(harn()));
  log = await run('HBOM', ''); await escape();
  ok(log.some((l) => /W-1/.test(l)), 'HBOM prints the numbers', log.slice(0, 6).join(' | '));

  // 2: add a wire: earlier numbers stay
  const byEnds = () => new Map(wires().map((r) => [r[col('From')] + '>' + r[col('To')], r[1]]));
  const first = byEnds();
  await run('ELWIRE', bottom(pins.S1), '-30,-80', '-30,90', top(pins.F1), ''); await escape();
  bom = await csv('Bill of materials (CSV)');
  ok(wires().length === 4 && [...first].every(([k, v]) => byEnds().get(k) === v) && wires().some((r) => r[1] === 'W-4'), 'a fourth wire gets W-4, the others keep theirs', summary());

  // a cable tag across one wire: the cable is one part
  await run('ELCABLE', '-4,60', '6,60', '-W10', 'Flex', ''); await escape();
  bom = await csv('Bill of materials (CSV)');
  const cab = bom.filter((r) => r[0] === 'Cable');
  ok(cab.length === 1 && cab[0][1] === 'C-1' && wires().length === 3, 'a cable tag: one cable part C-1, its core has no wire line', JSON.stringify(cab) + ' ' + summary());

  // 3: type a number (HWIRE on a selected wire), one in Properties of the harness drawing, save, reload, open
  await page.evaluate(() => { const d = window.cadcraft.doc; const w = [...d.model.values()].find((e) => /^EL-WIRE/.test(e.layer) && e.type === 'line' && Math.max(e.y1, e.y2) > 100); window.cadcraft.host.setSelection(new Set([w.id])); });
  log = await run('HWIRE', 'P', 'MY-77', ''); await escape();
  ok(log.some((l) => /Part number set/.test(l)), 'HWIRE › Part number', log.join(' | '));
  await page.evaluate(() => { const d = window.cadcraft.doc; const h = [...d.model.values()].find((e) => e.layer === 'HN-HARNESS'); window.cadcraft.host.setSelection(new Set([h.id])); window.cadcraft.host.props?.schedule?.(); });
  await page.waitForTimeout(900);
  const prop = await page.evaluate(() => {
    const lab = [...document.querySelectorAll('label, th, td, span, div')].find((x) => x.offsetParent && x.children.length === 0 && x.textContent.trim() === 'Part number');
    let row = lab; while (row && !row.querySelector('input')) row = row.parentElement;
    const i = row?.querySelector('input'); if (!i) return null;
    i.setAttribute('data-mw787', '1'); return i.value;
  });
  ok(prop === 'H-1', 'Properties of the harness drawing shows its part number', String(prop));
  if (prop !== null) { await page.fill('[data-mw787]', 'HARN-9'); await page.press('[data-mw787]', 'Enter'); await page.waitForTimeout(500); }
  await page.screenshot({ path: OUT + '/props.png' });
  bom = await csv('Bill of materials (CSV)');
  ok(wires().some((r) => r[1] === 'MY-77') && harn()[0]?.[1] === 'HARN-9', 'the typed numbers are in the parts list', summary() + ' ' + JSON.stringify(harn()));
  const before = JSON.stringify(bom);
  await escape();
  const dlp = page.waitForEvent('download', { timeout: 30000 });
  await typed('SAVE');
  const dl = await dlp, saved = OUT + '/' + dl.suggestedFilename();
  await dl.saveAs(saved);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.cadcraft?.commands?.has?.('HWIRE'), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await escape();
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => [...window.cadcraft.doc.model.values()].some((e) => e.layer === 'HN-HARNESS'), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  bom = await csv('Bill of materials (CSV)');
  const nums = (b) => JSON.parse(b).filter((r) => ['Wire', 'Cable', 'Harness'].includes(r[0])).map((r) => r[0] + ' ' + r[1]).sort().join(', ');
  ok(nums(JSON.stringify(bom)) === nums(before), 'after save, reload and open the numbers are the same', nums(JSON.stringify(bom)) + ' vs ' + nums(before));
  console.log('  numbers: ' + nums(JSON.stringify(bom)));

  // 4: CSV and XLSX carry the column; off: the old grouped list
  const cut = await csv('Wire list (CSV)'), ft = await csv('From-to list (CSV)');
  ok(cut[0][0] === 'Part number' && ft[0][0] === 'Part number' && cut.some((r) => r[0] === 'MY-77') && ft.some((r) => r[0] === 'C-1'), 'wire list and from-to CSV carry the column', cut[0].join() + ' | ' + cut.map((r) => r[0]).join() );
  const xlsx = await exportFile('Wiring lists (workbook)');
  const { execFileSync } = await import('node:child_process');
  fs.writeFileSync(OUT + '/lists.xlsx', xlsx);
  const xml = execFileSync('unzip', ['-p', OUT + '/lists.xlsx'], { encoding: 'utf8', maxBuffer: 1 << 25 });
  ok(xml.includes('Part number') && xml.includes('MY-77') && xml.includes('HARN-9'), 'the workbook carries the column');
  const box2 = page.locator('[data-hn-setting="ownParts-panel"]').first();
  if (await box2.isVisible()) await box2.click(); else await box2.evaluate((el) => el.click());
  await page.waitForTimeout(800);
  const b2 = await csv('Bill of materials (CSV)'), c2 = await csv('Wire list (CSV)');
  ok(b2[0].join() === offBom[0].join() && c2[0].join() === offCut[0].join() && !b2.some((r) => r.includes('MY-77')), 'off again: the old grouped list', b2[0].join());
  ok(!errors.length, 'no page errors', errors.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + e.stack); } finally { await lab.close(); }
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
