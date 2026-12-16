#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw808.mjs — /lab/cadcraft: PDFIMPORT turns tiling-pattern fills into hatches and keeps pictures clipped, through
 * Save as DWG and DXF and one Undo. PDFs: make-pdfimport-808-pdfs.mjs.
 *   tools/gpu-remote/run.sh --session mw808 --lab -- tools/cadcraft-test/browser-mw808.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
import { fillsPdf, clipsPdf } from './make-pdfimport-808-pdfs.mjs';
const SHOTS = path.resolve('tmp/shots/mw808');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
setTimeout(() => { console.log('watchdog: stopped; ' + pass + ' passed, ' + fail + ' failed'); process.exit(2); }, 280000).unref?.();
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  // a scripted browser cannot answer the save picker (FX.609): without it Save as downloads, as in a browser that has none
  await ctx.addInitScript(() => { try { window.showSaveFilePicker = undefined; } catch {} });
  const problems = [];
  const open = async () => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
    await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.cadcraft?.commands);
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    return page;
  };
  const page = await open();
  console.log('  on ' + await machine(page));
  const T = (ms = 300) => page.waitForTimeout(ms);
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await T(200); };
  const history = () => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
  const load = (name, bytes) => page.evaluate(([n, d]) => { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); window.cadcraft.host.pickPdfs = async () => [{ name: n, bytes: b }]; }, [name, Buffer.from(bytes).toString('base64')]);
  const imp = async (name, bytes) => { await load(name, bytes); await typeCmd('PDFIMPORT'); await T(2500); await typeCmd('0,0'); await typeCmd(''); await T(3000); };
  const count = () => page.evaluate(() => window.cadcraft.doc.all().length);
  const hatches = () => page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'hatch').map((h) => ({ pattern: h.pattern, pangle: h.pangle, spacing: h.pscale * 3.175, solid: !!h.solid, width: Math.max(...h.loops[0].filter((_, i) => !(i % 2))) - Math.min(...h.loops[0].filter((_, i) => !(i % 2))) })));
  const zoomAll = async () => { await page.evaluate(() => window.cadcraft.host.zoomExtents()); await T(800); };

  console.log('== 1: a diagonal tiling fill');
  await imp('diag.pdf', fillsPdf(['P1']));
  let h = await hatches();
  // the outline is 100 pt wide and the pattern's lines 10/sqrt2 pt apart; ANSI31 at angle 0 draws at 45 degrees
  ok(h.length === 1 && h[0].pattern === 'ANSI31' && !h[0].solid && h[0].pangle === 0 && Math.abs(h[0].spacing / h[0].width - 10 / Math.SQRT2 / 100) <= 0.05 * 10 / Math.SQRT2 / 100, 'one ANSI31 hatch (45 degrees), its spacing within 5 percent', JSON.stringify(h));
  await zoomAll(); await page.screenshot({ path: path.join(SHOTS, 'diag.png') });
  await typeCmd('U'); await T(500);
  ok(await count() === 0, 'one Undo removes all', String(await count()));

  console.log('== 1b: the two-point scale keeps the pattern in step with the outline');
  await load('diag.pdf', fillsPdf(['P1']));
  await typeCmd('PDFIMPORT'); await T(2500); await typeCmd('0,0'); await typeCmd('P'); await T(3000);
  const w = (await hatches())[0]?.width;
  await typeCmd('0,0'); await typeCmd('@10,0'); await typeCmd('50'); await T(1500);
  h = await hatches();
  ok(h.length === 1 && Math.abs(h[0].width / w - 5) < 1e-6 && Math.abs(h[0].spacing / h[0].width - 10 / Math.SQRT2 / 100) <= 0.05 * 10 / Math.SQRT2 / 100, 'scaled five times: the outline and the spacing together', JSON.stringify([w, h]));
  await typeCmd('U'); await T(500);
  ok(await count() === 0, 'one Undo removes the calibrated import', String(await count()));

  console.log('== 2: patterns that cannot be read');
  await imp('fills.pdf', fillsPdf());
  h = await hatches();
  let said = await history();
  ok(h.length === 5 && h.filter((x) => x.pattern === 'ANSI31').length === 3 && h.some((x) => x.pattern === 'LINE') && h.some((x) => x.pattern === 'NET'), 'five patterned areas give five hatches (read: ANSI31, LINE, NET; two standard)', JSON.stringify(h.map((x) => x.pattern)));
  ok(/2 patterned fills could not be read as lines/.test(said) && /3 hatches made from/.test(said), 'the message counts the ones it could not read', said.slice(-400));
  await zoomAll(); await page.screenshot({ path: path.join(SHOTS, 'fills.png') });
  await typeCmd('U'); await T(500);
  ok(await count() === 0, 'one Undo removes all');

  console.log('== 3: pictures under clips');
  await imp('clips.pdf', clipsPdf());
  const pics = (p) => p.evaluate(() => { const d = window.cadcraft.doc; return d.all().filter((e) => e.type === 'insert').map((e) => { const f = d.blocks.get(e.block)?.entities.find((s) => s.pic); return f && { x: e.x, y: e.y, clipped: !!f.pic.clipped, n: f.pts.length, pts: f.pts.map((q) => [+(q.x + e.x).toFixed(6), +(q.y + e.y).toFixed(6)]) }; }).filter(Boolean); });
  const shape = (l) => l.filter((x) => x.clipped).map((x) => x.pts);
  const was = await pics(page);
  said = await history();
  ok(was.length === 5 && was.filter((x) => x.clipped).map((x) => x.n).sort().join() === '3,4,6', 'five pictures; rectangle, triangle and L clips', JSON.stringify(was.map((x) => [x.clipped, x.n])));
  ok(/3 pictures keep their clips/.test(said), 'the message names the clips', said.slice(-400));
  await T(1500); await zoomAll(); await page.screenshot({ path: path.join(SHOTS, 'clips.png') });
  for (const fmt of ['dwg', 'dxf2000']) {
    await typeCmd('SAVEAS'); await page.waitForSelector('dialog.cc-saveas[open]', { timeout: 15000 }).catch(() => {}); await T(600);
    await page.check(`dialog.cc-saveas[open] input[name="cc-format"][value="${fmt}"]`);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.click('dialog.cc-saveas[open] [data-key="ok"]')]);
    ok(!!dl, 'SAVEAS ' + fmt + ' downloads a file');
    if (!dl) continue;
    const out = path.join(SHOTS, 'clips.' + (fmt === 'dwg' ? 'dwg' : 'dxf'));
    await dl.saveAs(out); await T(800);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    const again = await open();
    await again.setInputFiles('[data-file]', out);
    await again.waitForFunction(() => window.cadcraft.doc.all().length >= 5, null, { timeout: 60000 }).catch(() => {});
    await again.waitForTimeout(1500);
    await again.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    const now = await pics(again);
    const kept = shape(was).every((w) => shape(now).some((g) => w.every((p) => g.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-4))));
    ok(now.length === 5 && shape(now).length === 3 && kept, fmt + ' reopened: five pictures, the three clips kept', JSON.stringify(now.map((x) => [x.clipped, x.n])));
    await again.evaluate(() => window.cadcraft.host.zoomExtents()); await again.waitForTimeout(800);
    await again.screenshot({ path: path.join(SHOTS, 'reopened-' + fmt + '.png') });
    await again.close();
    await page.bringToFront();
  }
  await typeCmd('U'); await T(500);
  ok(await count() === 0, 'one Undo removes all the pictures', String(await count()));
  ok(!problems.length, 'no page errors', problems.slice(0, 3).join(' | '));
  await ctx.close();
} finally { await browser.close(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
