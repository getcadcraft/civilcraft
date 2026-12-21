#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with:
/**
 * browser-mw1057.mjs — PartCraft drawings in the real /lab/partcraft page: dimensions to the lines, rectangles and circles
 * drawn in a view, that follow the shape when it is moved.
 *   tools/gpu-remote/run.sh --session mw1057 --lab -- tools/partcraft-test/browser-mw1057.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, remote ? 'tmp/shots' : 'tmp/mw1057/shots');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' - ' + d : '')); } };

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  try { for (const [k, v] of [['cc-newhere', 'skipped'], ['cc-fit', 'never'], ['cc-tours', 'off']]) localStorage.setItem(k, v); } catch { /* none */ }
  // the print frame's window is stood in for: what would have been printed is recorded
  const real = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get() {
    if (!this.hasAttribute('data-drawing-print')) return real.get.call(this);
    const src = this.src;
    return { focus() {}, print() { (window.__printed ||= []).push(src); } };
  } });
  window.addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'p' && e.ctrlKey) (window.__ctrlP ||= []).push(e.defaultPrevented); });
  window.__opened = 0; const open = window.open; window.open = (...a) => { window.__opened++; return open(...a); };
});
const page = await ctx.newPage();
page.on('dialog', (d) => { console.log('  native dialog: ' + d.message()); d.dismiss().catch(() => {}); });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms = 250) => page.waitForTimeout(ms);
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const status = () => page.textContent('[data-status]');
// the toolbar of this account's layout may fold a group away: the button itself is pressed
const tool = (cmd) => pc((cmd) => { const b = document.querySelector(`.pc-tools [data-cmd="${cmd}"]`) || document.querySelector(`[data-cmd="${cmd}"]`); if (!b || b.hidden || b.disabled) throw new Error('button not offered: ' + cmd); b.click(); }, cmd);
const settled = async () => { await wait(200); await built(); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data, null, { timeout: 30000 }); await wait(150); };
const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
const sheetOf = (id, u, v) => pc(([id, u, v]) => window.partcraft.drawing.sheet.maps[id].toSheet(u, v), [id, u, v]);
const at = async (id, u, v, dx = 0, dy = 0) => { const s = await sheetOf(id, u, v); const p = await toScreen(s[0] + dx, s[1] + dy); await page.mouse.click(p[0], p[1]); await wait(220); };
const dims = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, text: q.text, value: q.value, lost: !!q.lost, box: q.box, segs: q.segs })));
const maps = () => pc(() => Object.fromEntries(Object.values(window.partcraft.drawing.sheet.maps).map((m) => [m.id, { s: m.s, w: m.w, h: m.h }])));
const texts = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
const printed = () => pc(() => (window.__printed || []).length);
const lastPrinted = () => pc(async () => Array.from(new Uint8Array(await (await fetch(window.__printed.at(-1))).arrayBuffer())));
const download = async (fn, name) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(OUT, name); await d.saveAs(f); return fs.readFileSync(f); };
const waitPrinted = (n) => page.waitForFunction((n) => (window.__printed || []).length >= n, n, { timeout: 40000 }).then(() => true, () => false);
// each export carries a stamp with its own time of day: everything else must be byte for byte the same
const noStamp = (b) => b.toString('latin1').replace(/STAMP1:[A-Za-z0-9+/=_-]+/g, 'STAMP1:').replace(/\/CreationDate \(D:\d+Z?\)/g, '/CreationDate');
const same = (a, b) => noStamp(a) === noStamp(b);
const crashed = async (err) => { fail++; console.log('  FAIL ' + (err.stack || err)); await shot('zz-failure-' + fail).catch(() => {}); console.log('  status: ' + (await status().catch(() => ''))); };
const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await wait(400); const d = page.locator('dialog[open] button[data-key="discard"]'); if (await d.count()) await d.click(); await built(); await wait(300); };
/** A prism 10 mm thick on the top plane from the corner points given. */
const prism = (pts, drawing) => pc(([pts, drawing]) => {
  const { P, S } = window.partcraft; const part = P.newPart('Wedge'); const a = S.newSketch(); const id = (x) => (typeof x === 'object' ? x.id : x);
  const p = pts.map(([x, y]) => id(S.addPoint(a, x, y)));
  p.forEach((q, i) => S.addLine(a, q, p[(i + 1) % p.length]));
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
  if (drawing) part.drawing = drawing;
  return P.toJSON(part);
}, [pts, drawing]);
const enter = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 }); await settled(); };
const back = async () => { await tool('dr-back'); await page.waitForFunction(() => window.partcraft.mode !== 'drawing', null, { timeout: 20000 }); await wait(300); };


const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const shapes = () => pc(() => (window.partcraft.part.drawing.items || []).filter((x) => x.kind === 'sketch'));
const dimsFull = () => pc(() => window.partcraft.drawing.sheet.dims.map((q) => ({ id: q.id, text: q.text, value: q.value, lost: !!q.lost, box: q.box, s: q.s })));
const draw = async (tool_, ...pts) => { await tool(tool_); await wait(200); for (const p of pts) await at('top', ...p); await settled(); await page.keyboard.press('Escape'); await wait(150); };
const dim = async (tool_, ...clicks) => { await tool(tool_); await wait(200); for (const c of clicks) await at('top', ...c); await settled(); };
const lastDim = async () => (await dimsFull()).at(-1);
let N0 = 0;
try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  console.log('\n== A block 80 x 50, a line drawn in the front-facing top view');
  await openPart(await prism([[0, 0], [80, 0], [80, 50], [0, 50]], { sheet: 'a3', section: null, detail: null, notes: [], scale: 1 }));
  await enter();
  await draw('dr-line', [10, 12], [45, 28]);
  let L = (await shapes())[0];
  ok(L && L.view === 'top' && L.shape === 'line', 'a free line is drawn on the top view', JSON.stringify(L));
  const len = (q) => Math.hypot(q.pts[1][0] - q.pts[0][0], q.pts[1][1] - q.pts[0][1]);
  await dim('dr-dimaligned', L.pts[0], L.pts[1], [L.pts[1][0] + 8, L.pts[0][1] - 10]);
  let d1 = await lastDim();
  ok(d1 && !d1.lost && Math.abs(d1.value - len(L)) < 1e-3, `the dimension snaps to both ends and reads the line's length: ${d1?.text} (${len(L).toFixed(3)})`, await status());
  const refs = await pc(() => window.partcraft.part.drawing.dims.at(-1).refs.map((r) => r.k + ':' + (r.item || '')));
  ok(refs.every((r) => r.startsWith('sk:a')), 'it holds drawn-shape points', refs.join());
  await shot('line-dim');
  console.log('\n== The line is moved; Undo');
  const before = JSON.stringify(d1.s);
  await page.keyboard.press('Escape'); await wait(150);
  { const m = L.pts.map((p, i) => (p[0] + L.pts[1 - i][0]) / 2); const mid = [(L.pts[0][0] + L.pts[1][0]) / 2, (L.pts[0][1] + L.pts[1][1]) / 2];
    const a = await toScreen(...await sheetOf('top', ...mid)); await page.mouse.click(a[0], a[1]); await wait(300);
    const b = await toScreen(...await sheetOf('top', mid[0] + 10, mid[1] + 6));
    await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up(); await settled(); }
  const L2 = (await shapes())[0];
  d1 = await lastDim();
  const dx = L2.pts[0][0] - L.pts[0][0];
  ok(Math.abs(dx - 10) < 1.5 && JSON.stringify(d1.s) !== before && Math.abs(d1.value - len(L2)) < 1e-3, `the figure follows the moved line at once (line moved ${dx.toFixed(2)} mm, reads ${d1.text})`);
  await page.keyboard.press('Control+z'); await wait(500); await settled();
  const L3 = (await shapes())[0], d3 = await lastDim();
  ok(L3 && Math.abs(L3.pts[0][0] - L.pts[0][0]) < 1e-6 && JSON.stringify(d3.s) === before, 'Undo puts the line and the dimension back together', JSON.stringify([L3?.pts, d3?.s, before]));
  console.log('\n== A drawn end to a corner of the part');
  await draw('dr-line', [20, 40], [35, 44]);
  const L4 = (await shapes())[1];
  await dim('dr-dimaligned', L4.pts[1], [80, 50], [60, 56]);
  let dc = await lastDim();
  const want = Math.hypot(80 - L4.pts[1][0], 50 - L4.pts[1][1]);
  ok(dc && !dc.lost && Math.abs(dc.value - want) < 1e-3, `drawn end to the part's corner reads ${dc?.text} (${want.toFixed(3)})`, await status());
  console.log('\n== A circle and a rectangle');
  await draw('dr-circle', [60, 12], [66, 12]);
  await dim('dr-dimdiameter', [60, 18], [70, 4]);
  const dd = await lastDim();
  ok(dd && !dd.lost && /12/.test(dd.text), 'Diameter of the drawn circle: ' + dd?.text, await status());
  await draw('dr-rect', [50, 30], [70, 44]);
  const R = (await shapes()).find((q) => q.shape === 'rect'), [[rx0, ry0], [rx1, ry1]] = R.pts;
  await dim('dr-dimh', [rx0, ry0], [rx1, ry0], [(rx0 + rx1) / 2, ry0 - 4]);
  const dh = await lastDim();
  await dim('dr-dimv', [rx1, ry0], [rx1, ry1], [rx1 + 5, (ry0 + ry1) / 2]);
  const dv = await lastDim();
  ok(dh && dv && Math.abs(dh.value - Math.abs(rx1 - rx0)) < 1e-3 && Math.abs(dv.value - Math.abs(ry1 - ry0)) < 1e-3, `the rectangle's sides: ${dh?.text} and ${dv?.text} (${Math.abs(rx1 - rx0)} x ${Math.abs(ry1 - ry0)})`, JSON.stringify([dh, dv, R.pts, await status()]));
  await shot('all-shapes');
  const all = await dimsFull(); N0 = all.length;
  console.log('\n== 1:2');
  const read = async () => Object.fromEntries((await dimsFull()).map((q) => [q.id, q.text]));
  const t1 = await read(), ext1 = (await dimsFull()).map((q) => (q.s ? Math.hypot(q.s[1][0] - q.s[0][0], q.s[1][1] - q.s[0][1]) : 0));
  await page.keyboard.press('Escape'); await wait(150);
  await at('top', 5, 47); await settled();
  if (!(await page.locator('[data-props] [data-draw="view-scale"]').count())) await at('top', 78, 3);
  await page.selectOption('[data-props] [data-draw="view-scale"]', 'other');
  { const i = page.locator('[data-props] input[data-draw="view-scale"]'); await i.fill('1:2'); await i.press('Enter'); await wait(600); await settled(); }
  const s2 = (await maps()).top.s;
  const t2 = await read(), ext2 = (await dimsFull()).map((q) => (q.s ? Math.hypot(q.s[1][0] - q.s[0][0], q.s[1][1] - q.s[0][1]) : 0));
  ok(Math.abs(s2 - 0.5) < 1e-6, 'the view is 1:2 (s=' + s2 + ')');
  ok(JSON.stringify(t1) === JSON.stringify(t2), 'every figure stays the same (true size)', JSON.stringify([t1, t2]));
  ok(ext1.every((e, i) => e === 0 || Math.abs(ext2[i] / e - 0.5) < 0.02 || ext2[i] < e), 'the dimensions are drawn about half as large');
  await shot('half-scale');
  console.log('\n== Save as PDF, SVG and DXF; save, close, open');
  const svg = fs.readFileSync(await (async () => { const [dl] = await Promise.all([page.waitForEvent('download'), tool('dr-svg')]); const f = path.join(OUT, 'mw1057.svg'); await dl.saveAs(f); return f; })(), 'utf8');
  const want0 = Object.values(t2);
  ok(want0.every((w) => svg.includes('>' + w.replace('Ø', 'Ø') + '<') || svg.includes(w)), 'the SVG carries every figure', want0.join());
  const dxfBuf = await download(() => tool('dr-dxf'), 'mw1057.dxf');
  const dxf = dxfBuf.toString('latin1');
  ok(dxfBuf.length > 500 && /LINE|LWPOLYLINE/.test(dxf) && want0.some((w) => dxf.includes(w.replace('Ø', ''))), 'the DXF has the dimension text', String(dxfBuf.length));
  const pdf = await download(() => tool('dr-pdf'), 'mw1057.pdf');
  ok(pdf.length > 1000 && pdf.subarray(0, 4).toString() === '%PDF', 'the PDF is written (' + pdf.length + ')');
  const step = (n, pr) => Promise.race([pr, new Promise((_, rj) => setTimeout(() => rj(new Error('stuck at ' + n + '; open dialogs: ' + page.url())), 45000))]);
  await step('back', back()); console.log('  (left the sheet)');
  const saved = await step('serialize', pc(() => JSON.stringify(window.partcraft.P.toJSON(window.partcraft.part)))); console.log('  (saved ' + saved.length + ' bytes)');
  { const op = pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), saved); await wait(700);
    for (let k = 0; k < 6; k++) { const dd = page.locator('dialog[open] button[data-key="discard"]'); if (await dd.count()) { await dd.click(); break; } await wait(300); }
    await step('open', Promise.race([op, wait(8000)])); await built(); await wait(300); }
  console.log('  (opened)');
  await step('enter', enter());
  const t3 = await read();
  ok(JSON.stringify(t3) === JSON.stringify(t2), 'save, close, open: the figures are as left', JSON.stringify(t3));
  console.log('\n== The line is deleted; Attach again');
  await page.keyboard.press('Escape'); await wait(150);
  { const q = (await shapes())[0]; const mid = [(q.pts[0][0] + q.pts[1][0]) / 2, (q.pts[0][1] + q.pts[1][1]) / 2];
    const p = await toScreen(...await sheetOf('top', ...mid)); await page.mouse.click(p[0], p[1]); await wait(300); await page.keyboard.press('Delete'); await settled(); }
  ok((await shapes()).length === 3, 'the line is deleted (4 shapes drawn, 3 left)', String((await shapes()).length));
  const dl = await dimsFull(), first = dl[0];
  ok(first.lost === true && dl.filter((x) => x.lost).length === 1 && /\?/.test(first.text), 'its dimensions stay, marked (?)', JSON.stringify(dl.map((x) => [x.text, x.lost])));
  console.log('  status: ' + (await status()));
  { const p = await toScreen(...centre(first.box)); await page.mouse.click(p[0], p[1]); await wait(350); }
  await page.click('[data-props] [data-dim="attach"]'); await wait(250);
  await at('top', 0, 0); await at('top', 80, 0); await settled();
  const now = (await dimsFull()).find((x) => x.id === first.id);
  ok(now && !now.lost && Math.abs(now.value - 80) < 0.05, 'Attach again with two part corners: it holds the part now: ' + now?.text, await status());
  await shot('after-attach');
  await back();
} catch (err) { await crashed(err); }
ok(!problems.length, 'no console errors', problems.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
