#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-pdfimport-957.mjs — MW.957 in the real page (/lab/cadcraft): PDFIMPORT brings ellipses, splines and arc polylines as
 * such, gradients as gradient hatches and patterned fills by their cell. PDFs: make-pdfimport-957-pdfs.mjs (written by hand).
 *   tools/gpu-remote/run.sh --session mw957 --lab -- tools/cadcraft-test/browser-cad-pdfimport-957.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
import { curvesPdf, fillsPdf957 } from './make-pdfimport-957-pdfs.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
fs.mkdirSync('tmp', { recursive: true });
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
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
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };
  const history = () => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
  const all = () => page.evaluate(() => window.cadcraft.doc.all().map((e) => ({ id: e.id, type: e.type, pts: e.pts, closed: e.closed, pattern: e.pattern, solid: e.solid, grad: e.xd?.CADCRAFT_GRAD ? JSON.parse(e.xd.CADCRAFT_GRAD.map((r) => r[1]).join('')) : null, ratio: e.ratio, patlines: e.patlines?.length })));
  const bring = async (name, bytes) => {
    await page.evaluate(([n, d]) => { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); window.cadcraft.host.pickPdfs = async () => [{ name: n, bytes: b }]; }, [name, Buffer.from(bytes).toString('base64')]);
    await typeCmd('PDFIMPORT'); await page.waitForTimeout(2500); await typeCmd('0,0'); await typeCmd(''); await page.waitForTimeout(3000);
    await page.evaluate(() => window.cadcraft.host.zoomExtents?.()); await page.waitForTimeout(800);
  };
  console.log('machine: ' + await machine(page));
  console.log('== curves');
  await bring('curves.pdf', curvesPdf());
  let e = await all(), h = await history();
  const n = (t) => e.filter((x) => x.type === t).length;
  ok(n('ellipse') === 2 && n('spline') === 1 && n('poly') === 2 && e.length === 5, 'two ellipses (one an arc), one spline, two polylines', JSON.stringify(e.map((x) => x.type)));
  ok(e.filter((x) => x.type === 'poly').every((p) => p.closed && p.pts.some((q) => q.b)), 'both polylines carry arc segments');
  ok(/Curves: 2 ellipses and elliptical arcs, 1 splines, 2 polylines with arc segments/.test(h), 'the summary counts each kind', h.slice(-400));
  await page.screenshot({ path: 'tmp/957-curves.png' });
  console.log('== LIST');
  // the slot (four vertices), selected first, so LIST takes it
  const slot = e.find((x) => x.type === 'poly' && x.pts.length === 4);
  await page.evaluate((id) => window.cadcraft.engine.setSelection?.([id]) ?? window.cadcraft.host.setSelection?.([id]), slot.id);
  const before = (await history()).length;
  await typeCmd('LIST'); await page.waitForTimeout(800);
  const listed = (await history()).slice(before);
  ok(/4 vertices, closed/.test(listed) && /Bulge at each vertex: 0; 1; 0; 1|Bulge at each vertex: 1; 0; 1; 0/.test(listed), 'LIST shows the bulges', listed.slice(0, 600));
  console.log('   LIST: ' + listed.replace(/\s+/g, ' ').slice(0, 400));
  await page.screenshot({ path: 'tmp/957-list.png' });
  await page.keyboard.press('Escape'); await typeCmd('U'); await page.waitForTimeout(500);
  ok((await all()).length === 0, 'one Undo removes the import', String((await all()).length));
  console.log('== gradients and patterns');
  await bring('fills957.pdf', fillsPdf957());
  e = await all(); h = await history();
  const grads = e.filter((x) => x.grad);
  ok(grads.length === 4, 'four gradient hatches', String(grads.length));
  ok(grads.some((x) => x.grad.c1 === '#ff0000' && x.grad.c2 === '#0000ff') && grads.some((x) => x.grad.c1 === '#00ff00' && x.grad.c2 === '#ffff00'), 'with the right two colors', JSON.stringify(grads.map((x) => [x.grad.n, x.grad.c1, x.grad.c2])));
  ok(e.some((x) => x.pattern === 'DOTS') && e.some((x) => x.pattern === 'PDF-CELL1' && x.patlines > 1), 'the dotted fill is a DOTS hatch; the curved cell is a pattern of its own', JSON.stringify(e.filter((x) => x.pattern).map((x) => x.pattern)));
  ok(/Color gradient fills made as gradient hatches: 4/.test(h) && /Patterned fills read from their cell: 2 as dot hatches, 1 as line patterns/.test(h), 'the summary counts them', h.slice(-400));
  // the gradient is painted: red near the left edge of the first rectangle, blue near the right
  const px = await page.evaluate(() => {
    const r = document.querySelector('[data-over]').getBoundingClientRect(), k = 25.4 / 72;
    return [[30, 240], [110, 240]].map(([x, y]) => { const s = window.cadcraft.view.toScreen(x * k, y * k); return { x: Math.round(r.left + s.x), y: Math.round(r.top + s.y) }; });
  });
  const shot = (await page.screenshot({ path: 'tmp/957-fills.png' })).toString('base64');
  const colors = await page.evaluate(async ([png, pts]) => { const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob()); const c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0); return pts.map((p) => Array.from(c.getImageData(p.x, p.y, 1, 1).data.slice(0, 3))); }, [shot, px]);
  ok(colors[0][0] > 150 && colors[0][2] < 110 && colors[1][2] > 150 && colors[1][0] < 110, 'the screen shows red on the left, blue on the right', JSON.stringify(colors));
} catch (err) { fail++; console.log('  FAIL threw: ' + (err.stack || err)); }
ok(problems.length === 0, 'no page errors', problems.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
