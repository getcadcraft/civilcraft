#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with:
/**
 * browser-mw1011.mjs — PartCraft drawings in the real /lab/partcraft page: Print (Ctrl+P and the button), a typed scale,
 * Flip to the other angle, and an angle to a line drawn on the view.
 *   tools/gpu-remote/run.sh --session mw1011 --lab -- tools/partcraft-test/browser-mw1011.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, remote ? 'tmp/shots' : 'tmp/mw1011/shots');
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

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();

  console.log('\n== Print');
  await openPart(await prism([[0, 0], [60, 0], [60, 40], [0, 40]], null));
  await page.keyboard.press('Control+p'); await wait(900);
  ok(/no drawing yet/.test(await status()) && (await printed()) === 0 && (await page.locator('iframe[data-drawing-print]').count()) === 0, 'a part with no drawing: the status says so and nothing is printed', await status());
  ok((await pc(() => window.__ctrlP.at(-1))) === true, 'and the browser’s print of the app page is stopped');
  await openPart(await prism([[0, 0], [60, 0], [60, 40], [0, 40]], { sheet: 'a3', section: null, detail: null, notes: [], sheets: [{ id: 's2', size: 'a4', portrait: true }] }));
  await page.keyboard.press('Control+p');
  ok(await waitPrinted(1), 'Ctrl+P in Design with a drawing: print() is called on the hidden frame', await status());
  const fromDesign = Buffer.from(await lastPrinted());
  fs.writeFileSync(path.join(OUT, 'printed-design.pdf'), fromDesign);
  ok((await pc(() => window.__ctrlP.at(-1))) === true && (await pc(() => window.__opened)) === 0 && (await pc(() => window.partcraft.mode)) !== 'drawing', 'the page’s own print did not open, no new tab, Design stays');
  ok(/\/MediaBox \[0 0 1190\.5\d* 841\.8\d*\]/.test(fromDesign.toString('latin1')) && /\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/.test(fromDesign.toString('latin1')), 'two pages: A3 landscape and A4 portrait');
  await enter();
  await tool('dr-print');
  ok(await waitPrinted(2), 'the Print button does the same', await status());
  const byButton = Buffer.from(await lastPrinted());
  const saved = await download(() => tool('dr-pdf'), 'saved.pdf');
  ok(same(byButton, saved), `the printed bytes are the ones Save as PDF writes (${saved.length})`, byButton.length);
  await page.keyboard.press('Control+p');
  ok(await waitPrinted(3), 'Ctrl+P on the sheet prints too');
  await pc(() => { const i = document.createElement('input'); i.id = 'mw-field'; document.body.append(i); i.focus(); });
  await page.keyboard.press('Control+p');
  ok(await waitPrinted(4) && (await pc(() => window.__ctrlP.at(-1))) === true, 'with a text field focused it still prints the drawing');
  await pc(() => { document.querySelector('#mw-field').remove(); const d = document.createElement('dialog'); d.id = 'mw-dlg'; document.body.append(d); d.showModal(); });
  await page.keyboard.press('Control+p'); await wait(1500);
  ok((await printed()) === 4 && (await pc(() => window.__ctrlP.at(-1))) === false, 'with a dialog open the key is left alone');
  await pc(() => { const d = document.querySelector('#mw-dlg'); d.close(); d.remove(); });
  const blackBox = page.getByLabel(/print in black/i).first();
  if (await blackBox.count()) {
    await blackBox.check(); await settled(); await tool('dr-print'); await waitPrinted(5);
    const black = Buffer.from(await lastPrinted());
    ok(same(black, await download(() => tool('dr-pdf'), 'black.pdf')), 'Print in black on: what is printed is the PDF saved with it on (this drawing has no colors, so its color is not told apart)');
    await blackBox.uncheck(); await settled();
  } else console.log('  note: no Print in black box in this panel');
  await shot('sheet');

} catch (err) { await crashed(err); }
try {
  console.log('\n== A typed scale');
  if ((await pc(() => window.partcraft.mode)) !== 'drawing') await enter();
  await at('front', 30, 5); await settled();
  const sel = page.locator('[data-props] [data-draw="view-scale"]');
  ok(await sel.count() === 1, 'the front view has a View scale list');
  const type = async (name, text) => { await page.selectOption(`[data-props] [data-draw="${name}"]`, 'other'); const i = page.locator(`[data-props] input[data-draw="${name}"]`); await i.fill(text); await i.press('Enter'); await wait(500); };
  for (const bad of ['abc', '0', '1:0', '2000']) {
    const before = (await maps()).front.s;
    await type('view-scale', bad);
    const i = page.locator('[data-props] input[data-draw="view-scale"]');
    ok((await maps()).front.s === before && (await i.getAttribute('aria-invalid')) === 'true', `"${bad}" applies nothing and the hint shows as an error`);
    await i.press('Escape'); await wait(200);
  }
  ok(await page.locator('[data-props] select[data-draw="view-scale"]').count() === 1, 'Esc returns to the list');
  await type('view-scale', '1:3'); await settled();
  let m = (await maps()).front;
  ok(Math.abs(m.s - 1 / 3) < 1e-9 && Math.abs(m.w - 20) < 1e-6, `1:3: the 60 mm edge is ${m.w.toFixed(3)} mm on the sheet`);
  ok((await texts()).some((t) => /\(1:3\)/.test(t)), 'the label under the view says (1:3)');
  ok(await pc(() => document.querySelector('[data-props] select[data-draw="view-scale"]')?.selectedOptions[0].textContent) === '1:3', 'the list shows 1:3');
  await shot('scale-view');
  for (const [text, want] of [['3:1', 3], ['0.3', 0.3], ['1/3', 1 / 3]]) { await type('view-scale', text); await settled(); ok(Math.abs((await maps()).front.s - want) < 1e-9, `"${text}" is read`); }
  { const p = await toScreen(15, 285); await page.mouse.click(p[0], p[1]); await wait(300); await settled(); }
  await type('sheet-scale', '1:2.54'); await settled();
  m = await maps();
  ok(Math.abs(m.top.s - 1 / 2.54) < 1e-9 && Math.abs(m.front.s - 1 / 3) < 1e-9 && (await texts()).includes('1:2.54'), 'Sheet scale 1:2.54: the views without their own scale follow and the title block says it');
  const pdfTyped = await download(() => tool('dr-pdf'), 'typed.pdf');
  ok(pdfTyped.length > 1000, 'the PDF of it is saved');
  const json = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await back(); await openPart(json); await enter();
  m = await maps();
  ok(Math.abs(m.front.s - 1 / 3) < 1e-9 && Math.abs(m.top.s - 1 / 2.54) < 1e-9, 'saved and opened again: both typed scales are kept');
  await page.selectOption('[data-props] [data-draw="sheet-scale"]', '1'); await settled();
  ok(Math.abs((await maps()).top.s - 1) < 1e-9, 'a list value again works as before');
  await back();

} catch (err) { await crashed(err); }
const h = 40 * Math.sqrt(3);
try {
  console.log('\n== Flip to the other angle');
  if ((await pc(() => window.partcraft.mode)) === 'drawing') await back();
  await openPart(await prism([[0, 0], [80, 0], [40, h]], { sheet: 'a3', section: null, detail: null, notes: [], scale: 1 }));
  await enter();
  const menu = async (cmd) => { await tool('dr-' + cmd); await wait(250); };
  await menu('dimangle'); await at('top', 40, 0); await at('top', 20, h / 2); await at('top', 19.05, 11); await settled();
  let q = (await dims()).at(-1);
  ok(q?.text === '60°', 'two edges at 60°: ' + q?.text, await status());
  const dimId = q.id;
  await pc((id) => { const t = window.partcraft.part.drawing.dims.find((x) => x.id === id); window.__tol = t; }, dimId);
  const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const select = async () => { const d = (await dims()).find((x) => x.id === dimId); const p = await toScreen(...centre(d.box)); await page.mouse.click(p[0], p[1]); await wait(350); };
  if (!(await page.isVisible('[data-props] [data-dim="flip"]'))) await select();
  await page.selectOption('[data-props] [data-dim="tol"]', 'sym'); await settled();
  const before = (await dims()).at(-1);
  const depth = await pc(() => window.partcraft.undoDepth);
  await page.click('[data-props] [data-dim="flip"]'); await settled();
  q = (await dims()).at(-1);
  ok(/^120°/.test(q.text) && /±/.test(q.text) && (await pc(() => window.partcraft.undoDepth)) === depth + 1, 'Flip: ' + q.text + ', one undo step', await status());
  ok(/120/.test(await status()), 'the status says the new value');
  await shot('flipped');
  await page.click('[data-props] [data-dim="flip"]'); await settled();
  q = (await dims()).at(-1);
  ok(/^60°/.test(q.text) && Math.hypot(centre(q.box)[0] - centre(before.box)[0], centre(q.box)[1] - centre(before.box)[1]) < 1.5, 'Flip again: ' + q.text + ' where it was', JSON.stringify([q.box, before.box]));
  await tool('undo'); await settled();
  ok(/^120°/.test((await dims()).at(-1).text), 'one Undo per press');
  await tool('undo'); await settled();
  ok(/^60°/.test((await dims()).at(-1).text), 'and again');
  // three points
  await menu('dimangle'); await at('top', 80, 0); await at('top', 0, 0); await at('top', 40, h); await at('top', 80, 0, -14, 10); await settled();
  const three = (await dims()).at(-1);
  ok(three.id !== dimId, 'a three-point angle: ' + three.text, await status());
  if (!(await page.isVisible('[data-props] [data-dim="flip"]'))) { const p = await toScreen(...centre(three.box)); await page.mouse.click(p[0], p[1]); await wait(350); }
  await page.click('[data-props] [data-dim="flip"]'); await settled();
  const flipped = (await dims()).at(-1);
  ok(Math.abs(three.value + flipped.value - 180) < 0.01, `flipped: ${flipped.text}`);
  await page.click('[data-props] [data-dim="delete"]'); await settled();
} catch (err) { await crashed(err); }
try {
  console.log('\n== A line drawn on the view');
  if ((await pc(() => window.partcraft.mode)) === 'drawing') await back();
  await openPart(await prism([[0, 0], [80, 0], [40, h]], { sheet: 'a3', section: null, detail: null, notes: [], scale: 1 }));
  await enter();
  const menu = async (cmd) => { await tool('dr-' + cmd); await wait(250); };
  const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const draw = async (x0, y0, x1, y1) => { await tool('dr-line'); await wait(200); await at('top', x0, y0); await at('top', x1, y1); await settled(); };
  await draw(30, 10, 45, 36);
  const lines = () => pc(() => (window.partcraft.part.drawing.items || []).filter((x) => x.kind === 'sketch'));
  ok((await lines()).length === 1 && (await lines())[0].view === 'top', 'a line is drawn on the top view', JSON.stringify(await lines()));
  await page.keyboard.press('Escape'); await wait(150);
  const onLine = async (f) => { const l = (await lines()).at(-1).pts; return [l[0][0] + (l[1][0] - l[0][0]) * f, l[0][1] + (l[1][1] - l[0][1]) * f]; };
  await menu('dimangle'); await at('top', 55, 0); await at('top', ...await onLine(0.5)); await at('top', 48, 12); await settled();
  let d = (await dims()).at(-1);
  const l0 = (await lines())[0].pts, trueAngle = Math.abs(Math.atan2(l0[1][1] - l0[0][1], l0[1][0] - l0[0][0])) * 180 / Math.PI;
  ok(!d.lost && (Math.abs(d.value - trueAngle) < 0.01 || Math.abs(d.value - (180 - trueAngle)) < 0.01), `an edge and the drawn line: ${d.text} (the line stands at ${trueAngle.toFixed(2)}°)`, await status());
  const lineDim = d.id;
  await shot('drawn-line');
  await page.keyboard.press('Escape'); await wait(200);
  { const p = await toScreen(...await sheetOf('top', ...await onLine(0.85))); await page.mouse.click(p[0], p[1]); await wait(300); }
  await page.keyboard.press('Delete'); await settled();
  ok((await lines()).length === 0 && (await dims()).find((x) => x.id === lineDim)?.lost === true, 'the drawn line deleted: the dimension is marked lost', JSON.stringify([await lines(), await status()]));
  await draw(32, 10, 40, 38);
  await page.keyboard.press('Escape'); await wait(150);
  { const x = (await dims()).find((y) => y.id === lineDim); const p = await toScreen(...centre(x.box)); await page.mouse.click(p[0], p[1]); await wait(350); }
  await page.click('[data-props] [data-dim="attach"]'); await wait(250);
  await at('top', ...await onLine(0.5)); await settled();
  d = (await dims()).find((x) => x.id === lineDim);
  ok(d && !d.lost, 'Attach again takes the redrawn line: ' + d?.text, await status());
  await back();
} catch (err) { await crashed(err); }
ok(!problems.length, 'no console errors', problems.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
