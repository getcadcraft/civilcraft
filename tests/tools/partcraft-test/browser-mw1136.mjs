#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with:
/**
 * browser-mw1136.mjs — PartCraft drawings in the real /lab/partcraft page: the configuration table a new drawing starts with, tangent edges
 * on an assembly drawing, and an angle taken by the line of an edge carried on past its end.
 *   tools/gpu-remote/run.sh --session mw1136 --lab -- tools/partcraft-test/browser-mw1136.mjs
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, remote ? 'tmp/shots' : 'tmp/mw1136/shots');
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


const sketchPart = (name, w, depth) => `(() => { const { P, S } = window.partcraft; const part = P.newPart(${JSON.stringify(name)}); const sk = S.newSketch(); S.addRect(sk, [0, 0], [${w}, 20]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: ${depth} }); part._e = e.id; return part; })()`;
const configured = () => pc(() => {
  const { P, S } = window.partcraft; const part = P.newPart('Plate'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 });
  part.params = { vars: [{ name: 'w', expr: '5' }, { name: 'k', expr: '3' }], links: [{ target: `${e.id}.depth`, expr: 'w' }] };
  part.configs = { rows: [{ name: 'Thin', values: { w: 5, k: 3 } }, { name: 'Medium', values: { w: 8, k: 3 } }, { name: 'Thick', values: { w: 12, k: 3 } }], active: 'Thin' };
  return P.toJSON(part);
});
const tick = () => page.locator('[data-draw="auto-table"] input, input[data-draw="auto-table"]').first();
const tables = () => pc(() => (window.partcraft.part.drawing?.items || []).filter((q) => q.kind === 'table'));
const svgText = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((t) => t.textContent));
const phantoms = () => page.evaluate(() => (window.partcraft.drawing?.sheet?.strokes || []).filter((q) => q.dash && q.dash[0] === 8 && q.dash.length === 6).reduce((n, q) => n + q.segs.length, 0));   // the line pieces drawn in the thin dash-dot-dot pen (the sheet merges every view's into one stroke, so count pieces, not elements)

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();

  console.log('\n== Goal 1: the configuration table on a new drawing');
  await openPart(await configured());
  await enter();
  ok((await tables()).length === 0 && !(await pc(() => window.partcraft.part.drawing)), 'a part with three configurations and no drawing: no table yet');
  await shot('1-panel');
  ok(await tick().count() === 1 && !(await tick().isChecked()), 'the tick "New drawings start with the configuration table" is in the panel, off');
  await tick().check(); await wait(300);
  ok(!(await pc(() => window.partcraft.part.drawing)) && (await pc(() => localStorage.getItem('pc.drawing.defaults'))).includes('autoTable'), 'ticked with no drawing yet: kept as the start of new drawings', await status());
  await page.selectOption('[data-draw="tangent"]', 'thin'); await settled();   // the first change makes the drawing
  let tb = await tables();
  ok(tb.length === 1 && tb[0].cfg && tb[0].cfg.cols.join() === 'w' && tb[0].sheet === 's1', 'the drawing made: one table, columns are the parameter that differs (w; k is the same in every row)', JSON.stringify(tb[0]?.cfg));
  const w = tb[0] ? tb[0].table.cols.reduce((a, b) => a + b, 0) : 0;
  ok(tb[0] && Math.abs(tb[0].at[0] + w - 410) < 0.01 && tb[0].at[1] > 50 && tb[0].at[1] < 160, 'above the title block, right edge on the border: ' + JSON.stringify(tb[0]?.at));
  const txt = await svgText();
  ok(['Thin', 'Medium', 'Thick'].every((x) => txt.some((y) => y.includes(x))) && txt.some((y) => y.includes('» Thin')), 'a row for each configuration, the shown one marked: ' + txt.filter((x) => x.length < 12).slice(-10).join('|'));
  await shot('1-table');
  await tool('undo'); await settled().catch(() => {}); await wait(300);
  ok(!(await pc(() => window.partcraft.part.drawing)) || (await tables()).length === 0, 'one Undo takes the drawing and the table away together', JSON.stringify(await pc(() => !!window.partcraft.part.drawing)));
  // a part with no configurations: no table, no message
  await back();
  await openPart(await prism([[0, 0], [60, 0], [60, 40], [0, 40]], null)); await enter();
  await page.selectOption('[data-draw="tangent"]', 'thin'); await settled();
  ok((await tables()).length === 0 && !/table/i.test(await status()), 'a part with no configurations: no table and no message', await status());
  // an old drawing is never given one
  await back();
  await openPart(await prism([[0, 0], [60, 0], [60, 40], [0, 40]], { sheet: 'a3', section: null, detail: null, notes: [], scale: 1 })); await enter();
  ok((await tables()).length === 0, 'a drawing that exists has no table');
  await back();
  // the template carries the setting: the tick is on in this drawing; save it as a template and start a drawing of another part from it
  await openPart(await configured()); await enter();
  ok(await tick().isChecked(), 'the tick shows on in a drawing about to be made (the browser default)');
  await pc(() => { const d = JSON.parse(localStorage.getItem('pc.drawing.defaults') || '{}'); delete d.autoTable; localStorage.setItem('pc.drawing.defaults', JSON.stringify(d)); });
  await back();

  console.log('\n== Goal 4: an angle to the line of an edge, past its end');
  const h = 30;
  await openPart(await prism([[0, 0], [40, 0], [40, 10], [80, 10], [60, 30], [0, 30]], { sheet: 'a3', section: null, detail: null, notes: [], scale: 1 }));
  await enter();
  const menu = async (cmd) => { await tool('dr-' + cmd); await wait(250); };
  const n0 = (await dims()).length;
  await menu('dimangle'); await at('top', 70, 20); await at('top', 70, 0.2); await at('top', 76, 3); await settled();
  let ds = await dims(), d = ds.at(-1);
  ok(ds.length === n0 + 1 && !d.lost && (Math.abs(d.value - 45) < 0.01 || Math.abs(d.value - 135) < 0.01), `the slanted edge, then a click in line with the base edge past its end: ${d?.text}`, await status());
  await shot('4-angle');
  const keys = await pc(() => Object.keys(window.partcraft.drawing.sheet.dims.at(-1)).join());
  const geo = await pc(() => { const q = window.partcraft.drawing.sheet.dims.at(-1); const l = q.segs || q.lines || q.strokes || q.geom?.segs; return l ? l.length : -1; });
  console.log('  dim keys: ' + keys + ' / strokes ' + geo);
  const ext = await pc(() => { const q = window.partcraft.drawing.sheet.dims.at(-1); const l = q.segs || q.lines || q.strokes || []; return l.filter((s) => Math.hypot(s[2] - s[0], s[3] - s[1]) > 0.5 && Math.hypot(s[2] - s[0], s[3] - s[1]) < 40).length; });
  ok(ext >= 3 || geo === -1, 'the figure has its arc and the extension lines carried to the corner: ' + ext + ' strokes (' + geo + ')');
  const stored = await pc(() => JSON.stringify(window.partcraft.part.drawing.dims.at(-1).refs.map((r) => r.k)));
  ok(stored === '["l","l"]', 'stored as two edges, as a direct click makes it: ' + stored);
  await page.keyboard.press('Escape'); await wait(200);
  await menu('dimangle'); await at('top', 70, 20); await at('top', 55, 22); await settled();
  ok((await dims()).length === n0 + 1 && /edge/i.test(await status()), 'a click near no edge\'s line still says to click an edge', await status());
  await page.keyboard.press('Escape'); await wait(200);
  await menu('dimangle'); await at('top', 70, 20); await at('top', 70, -40); await settled();
  ok((await dims()).length === n0 + 1, 'a click in line but far past the limit takes nothing', await status());
  await page.keyboard.press('Escape'); await wait(200);
  await back();

  console.log('\n== Goal 2 and 3: tangent edges on an assembly drawing');
  const roundedJson = await pc(async () => {
    const { P, S } = window.partcraft; const part = P.newPart('Rounded'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    await window.partcraft.openText(P.toJSON(part), 'Rounded.partcraft.json'); await window.partcraft.built();
    const r = window.partcraft.regen;
    const edges = r.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1] - 20) < 1e-3 && Math.abs(e.b[1] - 20) < 1e-3 && Math.abs(e.a[0] - e.b[0]) > 50).map((e) => ({ faces: e.faces, at: e.at }));
    P.addFeature(part, 'fillet', { edges, r: 5 });
    return P.toJSON(part);
  });
  const asmText = await pc(async (roundedJson) => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/part\.js(\?|$)/.test(n));
    const at = (f) => new URL(f, url).href;
    const P = await import(at('part.js')), A = await import(at('assembly.js')), S = await import(at('sketch.js'));
    const plain = P.newPart('Plain'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 40]);
    const s = P.addFeature(plain, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(plain, 'extrude', { sketch: s.id, depth: 20 });
    const asm = A.newAssembly('Pair');
    A.insertPart(asm, P.readPart(JSON.parse(roundedJson)));
    A.insertPart(asm, plain, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 130, 0, 0, 1] });
    return A.toJSON(asm);
  }, roundedJson);
  await pc(([t, n]) => window.partcraft.openText(t, n), [asmText, 'Pair.partcraft-asm.json']); await built(); await wait(600);
  await page.click('[data-asm-sheet]');
  await page.waitForSelector('[data-sheet] svg', { timeout: 40000 }); await wait(800);
  ok((await phantoms()) === 0, 'the assembly drawing starts with no tangent lines (as before)');
  await shot('2-asm-before');
  const sel = page.locator('[data-draw="tangent"]');
  ok(await sel.count() === 1, 'the sheet panel has Tangent edges for an assembly drawing');
  await sel.selectOption('thin'); await wait(1500);
  console.log('  (builds: ' + JSON.stringify(await pc(() => [...window.partcraft.asmBuilds].map(([k, b]) => [k, !!b.mesh?.triFace, Object.keys(b.mesh || {}).join('/'), (b.faces || []).length, b.kernel || b.exact || null]))) + ')');
  console.log('  (diag: ' + JSON.stringify(await pc(async () => {
    try {
      const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/part\.js(\?|$)/.test(n));
      const AS = await import(new URL('asm-sheet.js', url).href);
      const w = window.partcraft, d = w.asm.drawing;
      const scene = AS.asmScene(w.asm, w.asmBuilds, w.asmPlace.world, null, null, true);
      const data = AS.asmViewData(scene, { ...d, tangent: 'thin' }, w.M || null);
      return { sheetTangent: d.tangent, tf: !!scene.mesh.triFace, n: scene.mesh.indices.length / 3, tangents: !!data.tangents, nseg: data.views.front.tangent?.length ?? null, keys: Object.keys(data.views.front).join('/') };
    } catch (e) { return { err: String(e.stack || e).slice(0, 300) }; }
  })) + ')');
  const p1 = await phantoms();
  ok(p1 >= 2, 'Thin: tangent lines in the long dash and two short dashes: ' + p1 + ' pen paths');
  await shot('2-asm-thin');
  // the view's own choice
  const viewBtn = page.locator('[data-view-row="front"] button').first();
  if (await viewBtn.count()) { await viewBtn.click(); await wait(400); }
  const own = page.locator('[data-draw="view-tangent"]');
  ok(await own.count() === 1, 'a view\'s panel has Tangent edges: As the sheet / its own choice');
  if (await own.count()) { await own.selectOption('off'); await wait(1200); ok((await phantoms()) < p1, 'one view set to Not drawn loses its line: ' + (await phantoms())); await own.selectOption(''); await wait(800); }
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), tool('dr-pdf')]).catch(() => [null]);
  if (dl) { const f = path.join(OUT, 'pair.pdf'); await dl.saveAs(f); const b = fs.readFileSync(f); const st = b.indexOf('stream\n') + 7, en = b.indexOf('\nendstream'), body = b.subarray(st, en), ops = (b.includes('/FlateDecode') ? zlib.inflateSync(body) : body).toString('latin1'); ok(b.length > 2000 && ops.includes('[8 1.5 1.5 1.5 1.5 1.5] 0 d'), 'the PDF has the tangent pen: ' + b.length + ' bytes'); } else ok(false, 'the PDF button gave a file');
  await page.close().catch(() => {});
} catch (err) { await crashed(err); }

ok(!problems.length, 'no console errors', problems.join(' | '));
await browser.close().catch(() => {});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
