#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: browser
// time-limit: 300
/**
 * browser-mw1202-bconvert-text.mjs: BCONVERT's "Text may differ" option in CadCraft's lab build (row MW.1202).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1202 --lab --timeout 600 -- tools/cadcraft-test/browser-mw1202-bconvert-text.mjs
 * A circle r 3 with the text 101, six more copies (some turned) with 102 … 106 and 101: the Goal's drawing, typed on the command line.
 * Checks: the summary line, seven references, the picture before and after, the attribute editor on one reference,
 * the same drawing without the option, one Undo, DXF out and in, BSEARCH by value 104. Prints "N passed, M failed".
 */
import path from 'node:path';
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const cc = (fn, arg) => page.evaluate(fn, arg);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(150); };
const history = () => cc(() => document.querySelector('[data-history]')?.textContent || '');
const refs = (n) => cc((n) => window.cadcraft.doc.all().filter((e) => e.type === 'insert' && e.block === n).length, n);
const shotDir = path.join(process.cwd(), 'tmp', 'mw1202');
fs.mkdirSync(shotDir, { recursive: true });
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => !!window.cadcraft?.view && !!window.cadcraft?.doc, null, { timeout: 90000 });
  await cc(() => {
    const d = window.cadcraft.doc;
    const labels = ['101', '102', '103', '104', '105', '106', '101'];
    window.ccFirst = [];
    d.change('fixture', () => labels.forEach((s, i) => {
      const ox = (i % 4) * 14, oy = -Math.floor(i / 4) * 14, rot = (i % 3) * Math.PI / 2 * (i % 2 ? 1 : 0.5) * (i === 0 ? 0 : 1);
      const c = Math.cos(rot), sn = Math.sin(rot);
      const circle = d.add({ type: 'circle', layer: '0', cx: ox, cy: oy, r: 3 });
      const text = d.add({ type: 'text', layer: '0', x: ox + (-1 * c - 0.5 * sn), y: oy + (-1 * sn + 0.5 * c), h: 1, rot, ha: 'left', va: 'baseline', wf: 1, s });
      if (i === 0) window.ccFirst.push(circle.id, text.id);
    }));
    window.cadcraft.host.zoomWindow({ x: -8, y: -22 }, { x: 52, y: 8 });
  });
  await page.waitForTimeout(500);
  const clip = await cc(() => { const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: Math.floor(r.left), y: Math.floor(r.top), width: Math.floor(r.width), height: Math.floor(r.height) }; });
  const before = await page.screenshot({ clip });
  fs.writeFileSync(path.join(shotDir, 'before.png'), before);
  // Goal 5: without the option only the copy that says 101 matches
  await cc(() => window.cadcraft.host.setSelection(new Set(window.ccFirst)));
  await typeCmd('BCONVERT'); await typeCmd(''); await typeCmd('Plain'); await typeCmd('');
  let h = await history();
  ok(/1 other set of objects is the same geometry/.test(h), 'without the option: one other copy matches (the 101)', h.slice(-160));
  await typeCmd('N');
  ok(await refs('Plain') === 0, 'No: nothing changed');
  const convert = async () => {
    await cc(() => window.cadcraft.host.setSelection(new Set(window.ccFirst)));
    await typeCmd('BCONVERT'); await typeCmd('T'); await typeCmd(''); await typeCmd('Pump'); await typeCmd('');
  };
  // Goal 1 (and one Undo, then again)
  await convert();
  h = await history();
  ok(/7 copies found; 1 text differs and becomes attribute TEXT1/.test(h), 'the command line says 7 copies found; 1 text differs', h.slice(-300));
  await typeCmd('');   // the tag: Enter accepts TEXT1
  await typeCmd('Y');
  await page.waitForTimeout(300);
  await page.click('[data-cmd-input]'); await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  ok(await refs('Pump') === 0 && await cc(() => !window.cadcraft.doc.blocks.has('Pump') && window.cadcraft.doc.all().filter((e) => e.type === 'text').length === 7 && window.cadcraft.doc.all().filter((e) => e.type === 'circle').length === 7), 'one Undo: the seven circles and texts are back, the block is gone', String(await refs('Pump')));
  await convert();
  await typeCmd('');
  await typeCmd('Y');
  await page.waitForTimeout(500);
  ok(await refs('Pump') === 7, 'seven references of one block');
  const shape = await cc(() => { const b = window.cadcraft.doc.blocks.get('Pump'); return { ents: b.entities.map((e) => e.type), att: (b.attdefs || []).map((a) => ({ tag: a.tag, def: a.def, x: a.x, y: a.y, h: a.h, rot: a.rot })) }; });
  ok(shape.ents.join() === 'circle' && shape.att.length === 1 && shape.att[0].tag === 'TEXT1', 'the block holds the circle and one attribute', JSON.stringify(shape));
  const vals = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => e.attrs?.TEXT1).sort().join());
  ok(vals === '101,101,102,103,104,105,106', 'each reference has its own number', vals);
  await cc(() => window.cadcraft.host.setSelection(new Set()));
  await page.waitForTimeout(400);
  const after = await page.screenshot({ clip });
  fs.writeFileSync(path.join(shotDir, 'after.png'), after);
  // the pictures: count the pixels that differ (anti-aliasing of the text may move a few)
  const diff = await cc(async ([a, b]) => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [ia, ib] = await Promise.all([load('data:image/png;base64,' + a), load('data:image/png;base64,' + b)]);
    const cv = (i) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const da = cv(ia), db = cv(ib); let n = 0, ink = 0;
    for (let k = 0; k < da.length; k += 4) { const ink1 = da[k] + da[k + 1] + da[k + 2]; if (ink1 < 600) ink++; if (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]) > 60) n++; }
    return { n, ink };
  }, [before.toString('base64'), after.toString('base64')]);
  console.log('   picture: ' + diff.n + ' pixels differ of ' + diff.ink + ' drawn');
  ok(diff.n <= Math.max(40, diff.ink * 0.02), 'on screen nothing moved: the picture before and after is the same', JSON.stringify(diff));
  // Goal 7
  // console.log('   inserts: ' + await cc(() => JSON.stringify(window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => [e.block, e.attrs]))));
  await typeCmd('BSEARCH'); await typeCmd('A'); await typeCmd('104');
  { const sel = await cc(() => window.cadcraft.host.selection.size); ok(sel === 1, 'BSEARCH by attribute value 104 finds the one reference', sel + ' ' + (await history()).slice(-200)); }
  // Goal 6: DXF out and in
  const back = await cc(async () => { try {
    const base = [...document.scripts].map((s) => s.src).find((s) => /cadcraft\.js/.test(s)) || '';
    const dir = base ? base.replace(/[^/]*$/, '') : '/assets/apps/cadcraft/dev/';
    const dxf = await import(dir + 'dxf.js');
    const text = dxf.writeDxf(window.cadcraft.doc).text;
    const r = dxf.readDxf(text);
    return r.entities.filter((e) => e.type === 'insert' && String(e.block).toLowerCase() === 'pump').map((e) => e.attrs?.TEXT1).sort().join();
  } catch (e) { return 'error: ' + e.message; } });
  ok(back === '101,101,102,103,104,105,106', 'saved as DXF and read again: references with their attribute values', String(back));
  console.log('   dxf back: ' + back);
  await cc(() => window.cadcraft.host.setSelection(new Set()));
  // Goal 2: the attribute editor on one reference
  const target = await cc(() => { const e = window.cadcraft.doc.all().find((x) => x.type === 'insert' && x.attrs?.TEXT1 === '104'); const v = window.cadcraft.view, r = document.querySelector('[data-over]').getBoundingClientRect(); const s = v.toScreen(e.x, e.y); return { id: e.id, x: r.left + s.x, y: r.top + s.y, wx: e.x, wy: e.y }; });
  await cc((id) => window.cadcraft.host.setSelection(new Set([id])), target.id);
  await typeCmd('EATTEDIT');
  await page.waitForSelector('dialog.cc-attdlg input[data-att-value]', { timeout: 5000 }).catch(() => {});
  const shown = await cc(() => document.querySelector('dialog.cc-attdlg input[data-att-value]')?.value ?? null);
  ok(shown === '104', 'the attribute editor shows TEXT1 with that reference\'s number', String(shown));
  const label = await cc(() => document.querySelector('dialog.cc-attdlg')?.textContent.includes('TEXT1'));
  ok(label, 'the editor names the tag TEXT1');
  await page.fill('dialog.cc-attdlg input[data-att-value]', '204');
  await page.click('dialog.cc-attdlg button[data-key="ok"]');
  await page.waitForTimeout(300);
  const nowVals = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert').map((e) => e.attrs?.TEXT1).sort().join());
  ok(nowVals === '101,101,102,103,105,106,204', 'only that reference changed', nowVals);
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); }
const real = problems.filter((p) => !/status of 429/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
