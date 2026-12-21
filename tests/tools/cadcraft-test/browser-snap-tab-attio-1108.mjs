#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-snap-tab-attio-1108.mjs — MW.1108 in the real page (/lab/cadcraft): Tab steps through the object snaps at the pointer
 * (marker, status line, the first point of LINE), Shift+Tab goes back, a typed length keeps Tab for the dynamic fields, one candidate
 * leaves Tab alone; ATTOUT saves five blocks' attributes, ATTIN reads them back (nothing to change, two edits, one Undo, a bad handle
 * and an unknown tag listed).
 *   tools/gpu-remote/run.sh --session mw1108 --lab --timeout 600 -- tools/cadcraft-test/browser-snap-tab-attio-1108.mjs
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|ERR_|Failed to load resource/.test(m.text())) problems.push(m.text()); });
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log('machine: ' + await machine(page));
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const history = () => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
  const body = () => page.evaluate(() => (document.querySelector('[data-status]')?.textContent || '') + ' | ' + document.body.innerText);
  const stat = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
  const snap = () => page.evaluate(() => { const s = window.cadcraft.view.state.snap; return s ? { kind: s.kind, x: s.x, y: s.y } : null; });
  const geo = await page.evaluate(() => { const v = window.cadcraft.view; return { z: v.zoom }; });
  const z = geo.z;
  // the drawing: A from the origin 14 px long; B across it 4 px from the end of A, 30 px each way
  await page.evaluate((z) => {
    const { doc, view } = window.cadcraft;
    doc.change('t', () => {
      doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 14 / z, y2: 0 });
      doc.add({ type: 'line', layer: '0', x1: 4 / z, y1: -30 / z, x2: 4 / z, y2: 30 / z });
    });
    view.invalidate(true);
  }, z);
  await page.waitForTimeout(300);
  const canvasAt = (ux, uy) => page.evaluate(({ ux, uy }) => { const v = window.cadcraft.view, s = v.toScreen(ux, uy); const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; }, { ux, uy });
  const moveTo = async (ux, uy) => { const p = await canvasAt(ux, uy); await page.mouse.move(p.x - 40, p.y - 40); await page.mouse.move(p.x, p.y, { steps: 3 }); await page.waitForTimeout(250); return p; };

  await typeCmd('LINE');
  const p0 = await moveTo(1 / z, 0);
  console.log('candidates: ' + JSON.stringify(await page.evaluate(() => { const v = window.cadcraft.view, c = v.state.cursor; return v.snap(c, { kinds: new Set(['end', 'mid', 'cen', 'gcen', 'quad', 'int', 'perp', 'node', 'ins']), all: true }).map((q) => q.kind + '@' + q.x.toFixed(3) + ',' + q.y.toFixed(3)); })));
  let s = await snap();
  ok(s && s.kind === 'end', 'LINE started, pointer at the crossing: the marker shows Endpoint', JSON.stringify(s));
  await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  s = await snap();
  ok(s && s.kind === 'int' && /Snap 2 of \d+: Intersection/.test(await stat()), 'Tab: Snap 2 of n: Intersection', JSON.stringify([s, await stat()]));
  await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  s = await snap();
  ok(s && s.kind === 'mid' && /Snap 3 of \d+: Midpoint/.test(await stat()), 'Tab: Snap 3 of n: Midpoint', JSON.stringify([s, await stat()]));
  await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(200);
  s = await snap();
  ok(s && s.kind === 'int' && /Snap 2 of \d+/.test(await stat()), 'Shift+Tab goes back to the Intersection', JSON.stringify(s));
  await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  s = await snap();
  await page.mouse.click(p0.x, p0.y); await page.waitForTimeout(300);
  const base = await page.evaluate(() => { const b = window.cadcraft.engine.base; return b ? { x: b.x, y: b.y } : null; });
  ok(base && s && Math.abs(base.x - s.x) < 1e-9 && Math.abs(base.y - s.y) < 1e-9, 'the click starts the line at the snap shown (the midpoint)', JSON.stringify({ base, s }));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  // moving away and back starts at the best again
  await typeCmd('LINE');
  await moveTo(1 / z, 0);
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  await moveTo(60 / z, 100 / z);
  const p1 = await moveTo(1 / z, 0);
  s = await snap();
  ok(s && s.kind === 'end', 'moving away and returning starts at the best snap again', JSON.stringify(s));
  await page.keyboard.press('Tab'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await typeCmd('LINE');
  await page.mouse.move(p1.x + 1, p1.y); await page.waitForTimeout(250);
  s = await snap();
  ok(s && s.kind === 'end', 'Escape cleared the stepping: the next LINE starts at the best snap', JSON.stringify(s));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  // dynamic input: a typed length keeps Tab for the fields
  await page.evaluate(() => { const st = window.cadcraft.host.settings || null; });
  await page.keyboard.press('F12'); await page.waitForTimeout(200);
  await typeCmd('LINE');
  await page.mouse.click(...(Object.values(await canvasAt(-100 / z, -100 / z)))); await page.waitForTimeout(200);
  await moveTo(1 / z, 0);
  await page.click('[data-cmd-input]'); await page.keyboard.type('30'); await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  const inVal = await page.evaluate(() => document.querySelector('[data-cmd-input]').value);
  ok(inVal === '' && !/Snap \d of \d/.test(await stat()), 'dynamic input on, a length typed: Tab moves on to the angle field (no snap stepping)', inVal);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('F12'); await page.waitForTimeout(200);

  // one candidate or none: Tab does what it did
  await page.evaluate(() => window.ccInputHooks.status(''));
  await typeCmd('LINE');
  // a spot inside the drawing area, well away from the two lines (the old spot, 200 px up-left of the origin, can lie off the canvas, and then no pointer move reaches it)
  const far = await page.evaluate(() => { const c = document.querySelector('canvas'), r = c.getBoundingClientRect(), v = window.cadcraft.view, o = v.toScreen(0, 0); return { x: r.left + r.width * 0.8, y: r.top + r.height * 0.8, ox: r.left + o.x, oy: r.top + o.y }; });
  await page.mouse.move(far.x - 30, far.y - 30); await page.mouse.move(far.x, far.y, { steps: 3 }); await page.waitForTimeout(250);
  console.log('  far pointer ' + JSON.stringify({ ...far, over: await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + (e.className || '') : null; }, far) }));
  const st0 = await stat(), sn0 = await snap();
  await page.click('[data-cmd-input]'); await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  const st1 = await stat(), sn1 = await snap();
  ok(sn0 === null && sn1 === null && st1 === st0, 'no snap under the pointer: Tab does not step snaps', JSON.stringify({ st0, st1, sn0, sn1 }));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.click('[data-cmd-input]'); await page.keyboard.type('CIRC'); await page.keyboard.press('Tab'); await page.waitForTimeout(200);
  const comp = await page.evaluate(() => document.querySelector('[data-cmd-input]').value);
  ok(/^circle/i.test(comp), 'Tab completes a command name as before', comp);
  await page.evaluate(() => { document.querySelector('[data-cmd-input]').value = ''; }); await page.keyboard.press('Escape');

  // ---- ATTOUT / ATTIN ----
  await page.evaluate(() => {
    const { doc } = window.cadcraft;
    const tx = (tag, def) => ({ tag, prompt: tag, def, x: 0, y: 0, h: 2.5, rot: 0, ha: 'left', va: 'baseline', wf: 1, layer: '0', color: null });
    doc.change('att', () => {
      doc.defineBlock({ name: 'STAMP', base: { x: 0, y: 0 }, entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 9, y2: 0 }], attdefs: [tx('NO', '1'), tx('REV', 'A')] });
      for (let i = 1; i <= 5; i++) doc.add({ type: 'insert', layer: '0', block: 'STAMP', x: 1000 + i * 20, y: 500, sx: 1, sy: 1, rot: 0, attrs: { NO: String(i), REV: 'A' } });
    });
  });
  const stamps = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'insert' && e.block === 'STAMP').map((e) => ({ id: e.id, handle: e.handle || null, NO: e.attrs.NO, REV: e.attrs.REV })));
  await page.evaluate(() => { const { doc } = window.cadcraft; const ids = doc.all().filter((e) => e.type === 'insert' && e.block === 'STAMP').map((e) => e.id); window.cadcraft.host.setSelection(new Set(ids)); });
  const dl = page.waitForEvent('download', { timeout: 15000 });
  await typeCmd('ATTOUT');
  const d = await dl;
  const chunks = []; for await (const c of await d.createReadStream()) chunks.push(c);
  const buf = Buffer.concat(chunks), text = buf.toString('utf8');
  const lines = text.replace(/^﻿/, '').split('\r\n').filter(Boolean);
  ok(buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF && lines.length === 6 && lines[0] === 'HANDLE\tBLOCKNAME\tNO\tREV' && /-attributes\.txt$/.test(d.suggestedFilename()), 'ATTOUT: a .txt with six lines and the tags as columns', JSON.stringify({ name: d.suggestedFilename(), lines }));
  const stH = await stamps();
  ok(stH.every((x) => /^[0-9A-F]+$/.test(x.handle || '')), 'the five blocks now hold handles', JSON.stringify(stH));
  async function attin(content, name = 'a.txt') {
    const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), typeCmd('ATTIN')]);
    await fc.setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
    await page.waitForTimeout(500);
    return history();
  }
  let h = await attin(text);
  ok(/Nothing to change/.test(h), 'ATTIN of the same file: nothing to change');
  const edited = [lines[0], lines[1], lines[2].replace(/\tA$/, '\tB'), lines[3], lines[4].replace(/\tA$/, '\tC'), lines[5]].join('\r\n') + '\r\n';
  h = await attin(edited);
  ok(/2 values changed on 2 blocks/.test(h), 'two values edited: ATTIN says 2 values changed on 2 blocks');
  let st2 = await stamps();
  ok(st2.filter((x) => x.REV !== 'A').length === 2, 'the blocks show the new values', JSON.stringify(st2));
  await typeCmd('U');
  const st3 = await stamps();
  ok(st3.every((x) => x.REV === 'A') && st3.every((x) => x.handle), 'one Undo puts both back', JSON.stringify(st3));
  h = await attin(lines[0] + '\tCOLOR\r\n' + lines[1] + '\tred\r\nFFFFF\tSTAMP\t7\tZ\tq\r\n');
  ok(/FFFFF/.test(h) && /no attribute COLOR/i.test(h) && /Nothing to change/.test(h.slice(-900)), 'an unknown handle and an unknown tag are listed, nothing harmed', h.slice(-500));
  console.log('machine done; problems: ' + JSON.stringify(problems));
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  fail++; console.log('  FAIL script error — ' + (err.stack || err.message));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
