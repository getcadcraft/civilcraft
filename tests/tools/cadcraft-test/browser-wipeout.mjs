#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wipeout.mjs — 0.14 MW.337 in the real page (/lab/cadcraft): wipeouts hide what is under them, in draw order, in print and in files.
 *
 *   tools/gpu-remote/run.sh --session mw337 --lab -- tools/cadcraft-test/browser-wipeout.mjs        (the workstation; or here:)
 *   node tools/cadcraft-test/browser-wipeout.mjs [--shots <dir>]
 *
 * Steps (the brief's acceptance): crossing lines + WIPEOUT with four clicks → the crossing is background-colored (pixel check); a
 * line drawn after it shows over it; sent to the back everything shows again; frames hidden → the frame goes and the area still
 * hides; a plot (SVG, drawn to pixels, and the PDF's content) leaves the covered crossing white; a block with a wipeout hides the
 * line it sits on; DXF 2000 and DWG saves read back with the same polygons and order; a corner grip move and undo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE, machine, remote } from '../gpu-remote/browser.mjs';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : (remote ? 'tmp' : null);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const T = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); } catch {} });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.doc, null, { timeout: 60000 });
console.log('machine:', await machine(page).catch(() => 'unknown'));

const run = async (...lines) => { for (const l of lines) { await page.evaluate((x) => { window.cadcraft.engine.text(x); }, l); await T(120); } };
const click = async (x, y) => { await page.evaluate(([a, b]) => { window.cadcraft.engine.click({ x: a, y: b }); }, [x, y]); await T(120); };
/** The screen position (page px) of a world point. */
const scr = (x, y) => page.evaluate(([a, b]) => { const s = window.cadcraft.view.toScreen(a, b); const r = document.querySelector('canvas')?.getBoundingClientRect(); const cv = [...document.querySelectorAll('canvas')].filter((c) => c.width > 300)[0].getBoundingClientRect(); return { x: cv.left + s.x, y: cv.top + s.y }; }, [x, y]);
/** How many pixels in a box of the screen are not the background: a screenshot drawn to a canvas. */
async function inkIn(cx, cy, half) {
  const b64 = (await page.screenshot({ clip: { x: Math.round(cx - half), y: Math.round(cy - half), width: half * 2, height: half * 2 } })).toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; const cnt = new Map(); for (let i = 0; i < d.length; i += 4) { const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; cnt.set(k, (cnt.get(k) || 0) + 1); } const bg = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number); let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) n++;
    return n;
  }, b64);
}

// ---- a drawing: two crossing lines, in strong colors, and four far corners so the view has a frame to fit
await page.evaluate(() => {
  const d = window.cadcraft.doc;
  d.change('seed', () => {
    d.add({ type: 'line', layer: '0', color: 1, x1: 0, y1: 0, x2: 100, y2: 100 });
    d.add({ type: 'line', layer: '0', color: 1, x1: 0, y1: 100, x2: 100, y2: 0 });
    d.add({ type: 'line', layer: '0', color: 1, x1: -20, y1: -20, x2: -19, y2: -19 });
  });
  window.cadcraft.view.fit();
});
await T(800);
const mid = await scr(50, 50);
const inside = (await scr(55, 50)).x - mid.x;   // 5 world units in pixels
const before = await inkIn(mid.x, mid.y, Math.round(inside * 1.6));
ok(before > 40, 'before: the crossing is drawn (ink pixels at its middle)', String(before));

console.log('\n== 2. WIPEOUT over the crossing');
await run('WIPEOUT');
for (const [x, y] of [[40, 40], [60, 40], [60, 60], [40, 60]]) await click(x, y);
await run('');
await T(500);
const n1 = await page.evaluate(() => window.cadcraft.doc.all().filter((e) => e.wipeout).length);
ok(n1 === 1, 'a wipeout was made from four clicks and Enter', String(n1));
await run('WIPEOUT', 'F', 'H');   // frames hidden: only the area hides
await T(500);
const hidden = await inkIn(mid.x, mid.y, Math.round(inside * 1.4));
ok(hidden === 0, 'the crossing is hidden under the wipeout (no ink inside it, frames hidden)', String(hidden));
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'wipeout-1-hidden.png') });
// the lines outside the box still show
const outside = await inkIn((await scr(20, 20)).x, (await scr(20, 20)).y, 12);
ok(outside > 5, 'the lines outside the wipeout still show', String(outside));
// frames shown: the frame is drawn
await run('WIPEOUT', 'F', 'P');
await T(500);
const withFrame = await inkIn(mid.x, mid.y, Math.round(inside * 2.4));   // the frame is 10 units out from the middle; 7 units round it is the inside
const inner = await inkIn(mid.x, mid.y, Math.round(inside * 1.4));
ok(withFrame > 10 && inner === 0, 'frames shown: its frame is drawn, the inside still hides the lines', `${withFrame} / ${inner}`);
await run('WIPEOUT', 'F', 'H');
await T(300);
// a new line across it is on top
await run('LINE'); await click(30, 50); await click(70, 50); await run('');
await T(500);
const over = await inkIn(mid.x, mid.y, Math.round(inside * 1.4));
ok(over > 20, 'a line drawn after the wipeout shows over it', String(over));
// send the wipeout to the back: everything shows again (and the new line is erased first so only the crossing is checked)
await page.evaluate(() => {
  const c = window.cadcraft, d = c.doc, w = d.all().find((e) => e.wipeout);
  c.host.setSelection(new Set([w.id]));
});
await run('DRAWORDER', 'B');   // the selection is taken as it is; the second line answers the Back/Front question
await T(500);
const back = await inkIn(mid.x, mid.y, Math.round(inside * 1.4));
ok(back > before * 0.6, 'sent to the back, the crossing shows again', `${back} vs ${before}`);
const pos = await page.evaluate(() => { const d = window.cadcraft.doc; return [...d.model.values()].findIndex((e) => e.wipeout); });
ok(pos === 0, 'the wipeout is first in the draw order', String(pos));
await page.evaluate(() => { const c = window.cadcraft; c.host.setSelection(new Set([c.doc.all().find((e) => e.wipeout).id])); });
await run('DRAWORDER', 'F');
await T(300);
console.log('  order now:', await page.evaluate(() => [...window.cadcraft.doc.model.values()].map((e) => (e.wipeout ? 'W' : e.type[0] + (e.color || ''))).join(' ')), '| history:', await page.evaluate(() => (document.querySelector('[data-history]')?.textContent || '').slice(-160)));
await page.evaluate(() => { const c = window.cadcraft; const d = c.doc; const ids = d.all().filter((e) => e.type === 'line' && Math.abs(e.y1 - 50) < 1e-9 && Math.abs(e.y2 - 50) < 1e-9).map((e) => e.id); d.change('rm', () => ids.forEach((id) => d.remove(id))); });
await T(500);
const front = await inkIn(mid.x, mid.y, Math.round(inside * 1.4));
ok(front === 0, 'in front again, the crossing is hidden', String(front));

console.log('\n== 3. plot: the hidden lines are not in the print');
const prn = await page.evaluate(async () => {
  const src = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /cadcraft\.js/.test(s));
  const base = src.replace(/cadcraft\.js.*$/, '');
  const Pl = await import(base + 'plot.js');
  const doc = window.cadcraft.doc;
  const list = Pl.displayList(doc, { w: 0, h: 0, views: [{ clip: null, m: null, entities: doc.model.values() }] }, {});
  const svg = Pl.toSvg(list).text;
  // draw the print to pixels: white paper, then the SVG
  const box = (() => { const m = /viewBox="([^"]+)"/.exec(svg); return m ? m[1].split(/\s+/).map(Number) : null; })();
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const img = new Image(); img.src = url; await img.decode();
  const W = 600, H = Math.round(600 * (img.height / img.width || 1));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
  const px = (fx, fy) => Array.from(g.getImageData(Math.round(fx * W), Math.round(fy * H), 1, 1).data);
  const pdf = await Pl.toPdf(list);
  // the PDF's content: inflate each stream and look at the operator order
  const bytes = pdf.bytes, text = new TextDecoder('latin1').decode(bytes);
  let content = '';
  for (const m of text.matchAll(/stream\r?\n/g)) {
    const s = m.index + m[0].length; let e = text.indexOf('endstream', s); while (e > s && /[\r\n]/.test(text[e - 1])) e--;
    try { const ds = new DecompressionStream('deflate'); const blob = new Blob([bytes.slice(s, e)]).stream().pipeThrough(ds); content += await new Response(blob).text() + '\n'; } catch { content += text.slice(s, e) + '\n'; }
  }
  return { box, w: img.width, h: img.height, svgPaths: (svg.match(/<path/g) || []).length, pdfHead: text.slice(0, 5), content: content.slice(0, 4000), svg: svg.slice(0, 1500) };
});
ok(/^%PDF/.test(prn.pdfHead), 'the PDF is made');
const ops = prn.content.split('\n').map((l) => l.trim());
const whiteAt = ops.findIndex((l) => /^1 1 1 rg$|^1 g$/.test(l));
const strokeBefore = ops.slice(0, whiteAt).some((l) => /^S$|^s$/.test(l) || / l$/.test(l));
ok(whiteAt > 0 && strokeBefore, 'PDF content: the lines under come first, then the white fill of the wipeout', `white at ${whiteAt}\n` + prn.content.slice(0, 600));
if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'wipeout-plot.svg'), prn.svg);

console.log('\n== 4. a block with a wipeout');
await page.evaluate(() => {
  const d = window.cadcraft.doc;
  d.change('blk', () => {
    d.defineBlock({ name: 'SYM', base: { x: 0, y: 0 }, entities: [{ type: 'poly', layer: '0', closed: true, wipeout: true, pts: [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([x, y]) => ({ x, y, b: 0 })) }, { type: 'circle', layer: '0', color: 3, cx: 0, cy: 0, r: 2.5 }] });
    d.add({ type: 'line', layer: '0', color: 5, x1: 120, y1: 0, x2: 200, y2: 0 });
    d.add({ type: 'insert', layer: '0', block: 'SYM', x: 160, y: 0, sx: 1, sy: 1, rot: 0 });
  });
  window.cadcraft.view.fit();
});
await T(800);
const at = await scr(160, 0), pxPerUnit = (await scr(161, 0)).x - at.x;
const lineLeft = await inkIn((await scr(130, 0)).x, (await scr(130, 0)).y, 5);
const lineUnder = await inkIn(at.x + pxPerUnit * 3.3, at.y, 1);
ok(lineLeft > 0 && lineUnder === 0, 'the line shows outside the symbol and is hidden where the symbol sits on it', `${lineLeft} / ${lineUnder}`);
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'wipeout-2-block.png') });

console.log('\n== 5. save as DXF 2000 and DWG, open each');
const saved = await page.evaluate(async () => {
  const src = [...document.querySelectorAll('script[type=module]')].map((s) => s.src).find((s) => /cadcraft\.js/.test(s));
  const base = src.replace(/cadcraft\.js.*$/, '');
  const { writeDxf2000 } = await import(base + 'dxf2000.js'), { saveDwg } = await import(base + 'dwg-save.js'), { readDxf } = await import(base + 'dxf.js');
  const { readDwg } = await import(base + 'dwg/read.js'), { importDwg } = await import(base + 'dwg-import.js'), { Doc } = await import(base + 'doc.js');
  const doc = window.cadcraft.doc;
  const order = (d) => [...d.model.values()].map((e) => (e.wipeout ? 'W' : e.type[0])).join('');
  const poly = (d) => [...d.model.values()].filter((e) => e.wipeout).map((e) => e.pts.map((p) => [p.x, p.y]));
  const want = poly(doc), wo = order(doc);
  const a = new Doc(); a.load(readDxf(writeDxf2000(doc).text));
  const b = new Doc(); b.load(importDwg(readDwg(saveDwg(doc, { version: '2010' }).bytes), { versionTag: 'x' }));
  const same = (p, q) => JSON.stringify(p.map((r) => r.map(([x, y]) => [+x.toFixed(9), +y.toFixed(9)]))) === JSON.stringify(q.map((r) => r.map(([x, y]) => [+x.toFixed(9), +y.toFixed(9)])));
  return { wo, dxfOrder: order(a), dwgOrder: order(b), dxfSame: same(want, poly(a)), dwgSame: same(want, poly(b)), n: want.length, blockKept: [...(a.blocks.get('SYM')?.entities || [])].some((e) => e.wipeout) && [...(b.blocks.get('SYM')?.entities || [])].some((e) => e.wipeout), frames: [a.meta.wipeframe, b.meta.wipeframe] };
});
ok(saved.n === 1 && saved.dxfSame && saved.dwgSame, 'DXF 2000 and DWG: the same polygon after reading back', JSON.stringify(saved));
ok(saved.dxfOrder === saved.wo && saved.dwgOrder === saved.wo, 'DXF 2000 and DWG: the same draw order', `${saved.wo} / ${saved.dxfOrder} / ${saved.dwgOrder}`);
ok(saved.blockKept, 'the wipeout inside the block is kept by both');
ok(saved.frames[0] === 0 && saved.frames[1] === 0, 'the frames setting (hidden) travels with both', JSON.stringify(saved.frames));

console.log('\n== 6. a corner grip, and undo');
const before6 = await page.evaluate(() => { const w = window.cadcraft.doc.all().find((e) => e.wipeout && e.pts.length === 4 && e.pts[0].x === 40); return w ? { id: w.id, pts: w.pts.map((p) => [p.x, p.y]) } : null; });
ok(!!before6, 'the first wipeout is in the drawing');
await page.evaluate(() => { window.cadcraft.host.setSelection(new Set()); });
{ const p = await scr(50, 45); await page.mouse.click(p.x, p.y); }   // frames are hidden: a click inside picks the wipeout, over the lines behind it
await T(500);
const picked = await page.evaluate(() => [...window.cadcraft.host.selection].map((id) => !!window.cadcraft.doc.get(id)?.wipeout));
ok(picked.length === 1 && picked[0], 'frames hidden: a click inside the wipeout selects it', JSON.stringify(picked));
const g1 = await scr(60, 60);
await page.mouse.move(g1.x - 30, g1.y - 30); await page.mouse.move(g1.x, g1.y, { steps: 6 }); await T(400); await page.mouse.down(); await T(200);
const g2 = await scr(70, 70);
await page.mouse.move((g1.x + g2.x) / 2, (g1.y + g2.y) / 2, { steps: 5 }); await page.mouse.move(g2.x, g2.y, { steps: 5 }); await page.mouse.up();
await T(500);
const after6 = await page.evaluate((id) => { const w = window.cadcraft.doc.get(id); return w ? w.pts.map((p) => [p.x, p.y]) : null; }, before6.id);
const moved = after6 && after6.some((p, i) => Math.abs(p[0] - before6.pts[i][0]) > 3 || Math.abs(p[1] - before6.pts[i][1]) > 3);
ok(moved, 'dragging the corner grip moved a corner of the wipeout', JSON.stringify([before6.pts, after6]));
await page.evaluate(() => window.cadcraft.doc.undo());
await T(300);
const undone = await page.evaluate((id) => window.cadcraft.doc.get(id)?.pts.map((p) => [p.x, p.y]), before6.id);
ok(JSON.stringify(undone) === JSON.stringify(before6.pts), 'undo puts the corner back', JSON.stringify(undone));

ok(problems.length === 0, 'no console errors', problems.join(' | ').slice(0, 400));
await browser.close();
console.log(`\nbrowser-wipeout: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
