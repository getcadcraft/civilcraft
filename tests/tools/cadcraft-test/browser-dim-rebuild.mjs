#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dim-rebuild.mjs — MW.155 DIMREBUILD, the acceptance steps of docs/market-builds/MW.155.md against the lab CadCraft,
 * headless: dimensions drawn with the commands, exploded and made again; a wrong number; our own plot at 1:10 imported again;
 * zoom from a row and the pieces layer; a table that is not dimensions.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session dimrebuild --lab --timeout 600 -- tools/cadcraft-test/browser-dim-rebuild.mjs
 *   (MW.1139 adds part 8: angular and ordinate dimensions, drawn, exploded, rebuilt, and through a PDF)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
// the site's own hardware report is rate limited when several test browsers run: not this feature's error
page.on('response', (r) => { if (r.status() >= 400 && !(r.status() === 429 && /\/api\/(v1\/hardware|library\/connect-auto|account\/library-session)/.test(r.url()))) problems.push('http ' + r.status() + ' ' + r.url()); });
page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const typeCmd = async (...list) => { for (const s of list) { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(180); } };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.click(p.x, p.y); await page.waitForTimeout(220); };
const zoom = async () => { await page.evaluate(() => window.cadcraft.host.zoomWindow({ x: -70, y: -45 }, { x: 200, y: 115 })); await page.waitForTimeout(250); };
const state = () => page.evaluate(async () => {
  const D = await import('/assets/apps/cadcraft/dev/dims.js');
  const all = window.cadcraft.doc.all();
  return { n: all.length, dims: all.filter((e) => e.type === 'dim').map((e) => ({ id: e.id, kind: e.kind, text: e.text, shown: D.dimText(e), p1: e.p1, p2: e.p2, lfac: e.st.lfac || 1, layer: e.layer })), types: all.map((e) => e.type) };
});
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-dr-item]')].map((r) => ({ kind: r.dataset.drKind, tick: r.querySelector('input').checked, doubt: r.querySelector('[data-dr-doubt]')?.dataset.drDoubt || null, kept: !!r.querySelector('[data-dr-kept]'), text: r.textContent })));
const words = () => page.evaluate(() => ({ summary: document.querySelector('[data-dr-summary]')?.textContent, scale: document.querySelector('[data-dr-scale]')?.value, note: document.querySelector('[data-dr-scale-note]')?.textContent }));
const kinds = (list) => list.map((r) => r.kind).sort().join();
const FIVE = 'aligned,diameter,linear,linear,radius';
const undo = () => page.evaluate(() => window.cadcraft.doc.undo());

async function part8() {
  console.log('\n== 8. angular and ordinate dimensions (MW.1139)');
  const DEG = Math.PI / 180;
  const reset = async () => {
    await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of d.all()) d.remove(e.id); }); window.cadcraft.host.setSelection(new Set()); });
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    await page.evaluate(() => { window.cadcraft.doc.current.dim = { ...(window.cadcraft.doc.current.dim || {}), adec: 1 }; });
    await page.evaluate(() => window.cadcraft.host.zoomWindow({ x: -70, y: -75 }, { x: 330, y: 215 })); await page.waitForTimeout(300);
  };
  await reset();
  const sets = [[30, 0, 20, 100], [45, 20, 140, 100], [120.5, 10, 260, 100]];
  const ptAt = (c, th, r) => ({ x: c.x + r * Math.cos(th * DEG), y: c.y + r * Math.sin(th * DEG) });
  for (const [deg, a0, cx, cy] of sets) {
    const c = { x: cx, y: cy }, e1 = ptAt(c, a0, 60), e2 = ptAt(c, a0 + deg, 60);
    await typeCmd('L', `${cx},${cy}`, `#${e1.x},${e1.y}`, '');
    await typeCmd('L', `${cx},${cy}`, `#${e2.x},${e2.y}`, '');
    await typeCmd('DIMANGULAR');
    const q1 = ptAt(c, a0, 45), q2 = ptAt(c, a0 + deg, 45), loc = ptAt(c, a0 + deg / 2, 30);
    await clickAt(q1.x, q1.y); await clickAt(q2.x, q2.y); await clickAt(loc.x, loc.y);
    await page.waitForTimeout(150);
  }
  for (const x of [0, 25, 60, 110]) await typeCmd('DIMORDINATE', `${x},-20`, `#${x},-45`);
  for (const y of [0, 40, 75]) await typeCmd('DIMORDINATE', `-20,${y}`, `#-45,${y}`);
  let s = await state();
  const drawn = s.dims;
  const legs = s.n - drawn.length;
  ok(drawn.filter((d) => d.kind === 'angular').length === 3 && drawn.filter((d) => d.kind === 'ordinate').length === 7, 'three angular and seven ordinate dimensions drawn with the commands', JSON.stringify(drawn.map((d) => d.kind + ':' + d.shown)));
  await shot('p8-1-drawn');
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set(ids)), drawn.map((d) => d.id));
  await typeCmd('EXPLODE');
  if ((await state()).dims.length) await typeCmd('');
  s = await state();
  const loose = s.n;
  ok(s.dims.length === 0 && loose > legs + 20, 'exploded into loose pieces', loose + ' objects, legs ' + legs);
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('DIMREBUILD');
  let r = await rows(), w = await words();
  ok(kinds(r) === 'angular,angular,angular,ordinate,ordinate,ordinate,ordinate,ordinate,ordinate,ordinate' && r.every((x) => !x.doubt && x.tick), 'goal 1: the list shows three Angular and seven Ordinate finds, none doubtful, all ticked', JSON.stringify(r) + JSON.stringify(w));
  ok(/3 angular, 7 ordinate/.test(w.summary), 'the summary names both kinds', w.summary);
  await shot('p8-2-window');
  await page.click('[data-dr-ok]'); await page.waitForTimeout(400);
  s = await state();
  const meas = await page.evaluate(async () => {
    const D = await import('/assets/apps/cadcraft/dev/dims.js');
    return window.cadcraft.doc.all().filter((e) => e.type === 'dim').map((e) => ({ kind: e.kind, v: e.kind === 'angular' ? D.dimMeasure(e) * 180 / Math.PI : D.dimMeasure(e), shown: D.dimText(e) })).sort((a, b) => a.v - b.v);
  });
  ok(s.dims.length === 10 && s.n === legs + 10, 'Apply: ten dimensions stand, the loose pieces are gone, the legs stay', s.n + ' ' + JSON.stringify(s.types.filter((t) => t !== 'dim')));
  const wantA = [30, 45, 120.5], wantO = [0, 0, 25, 40, 60, 75, 110];
  ok(meas.filter((m) => m.kind === 'angular').every((m, i) => near(m.v, wantA[i], 1e-6)) && meas.filter((m) => m.kind === 'ordinate').every((m, i) => near(m.v, wantO[i], 1e-6)), 'each measures what its number said', JSON.stringify(meas));
  ok(meas.filter((m) => m.kind === 'angular').map((m) => m.shown).join() === '30.0°,45.0°,120.5°', 'the angles read 30.0°, 45.0° and 120.5°', meas.map((m) => m.shown).join(' '));
  await shot('p8-3-rebuilt');
  await undo();
  s = await state();
  ok(s.n === loose && !s.dims.length, 'one Undo brings the loose pieces back', s.n + ' of ' + loose);
  // goal 3: 50 on an arc of 45
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('edit', () => { const t = d.all().find((e) => e.type === 'text' && e.s === '45.0°'); d.update(t.id, { ...t, s: '50.0°' }); }); });
  await typeCmd('DIMREBUILD');
  r = await rows();
  const bad = r.filter((x) => x.doubt);
  ok(r.length === 10 && bad.length === 1 && bad[0].kind === 'angular' && bad[0].doubt === 'value' && !bad[0].tick, 'goal 3: 50° on an arc of 45° is listed, doubtful (value), not ticked', JSON.stringify(bad));
  await shot('p8-4-doubtful');
  await page.click('[data-dr-cancel]');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('edit', () => { const t = d.all().find((e) => e.type === 'text' && e.s === '50.0°'); d.update(t.id, { ...t, s: '45.0°' }); }); });
  // goal 6: the same through a PDF
  const bytes = await page.evaluate(async () => {
    const P = await import('/assets/apps/cadcraft/dev/plot.js');
    const G = await import('/assets/apps/cadcraft/dev/geom.js');
    const doc = window.cadcraft.doc;
    let b = null;
    for (const e of doc.all()) { const x = G.entityBounds(e, doc.blocks); if (x) b = b ? { minX: Math.min(b.minX, x.minX), minY: Math.min(b.minY, x.minY), maxX: Math.max(b.maxX, x.maxX), maxY: Math.max(b.maxY, x.maxY) } : { ...x }; }
    const sheet = P.modelSheet(doc, { area: b, paper: 'iso-a4', n: 2 });
    const made = await P.toPdf(P.displayList(doc, sheet, {}), { title: 'angles' });
    return Array.from(made.bytes);
  });
  ok(bytes.length > 1000, 'plotted to a PDF', bytes.length + ' bytes');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of d.all()) d.remove(e.id); }); });
  await page.evaluate((b) => { window.cadcraft.host.pickPdfs = async () => [{ name: 'angles.pdf', bytes: new Uint8Array(b) }]; window.cadcraft.host.setSelection(new Set()); }, bytes);
  await typeCmd('PDFIMPORT'); await page.waitForTimeout(1500);
  await typeCmd('0,0', ''); await page.waitForTimeout(1500);
  s = await state();
  console.log('  imported types: ' + JSON.stringify(s.types.reduce((m, t) => (m[t] = (m[t] || 0) + 1, m), {})));
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('DIMREBUILD');
  r = await rows(); w = await words();
  ok(kinds(r) === 'angular,angular,angular,ordinate,ordinate,ordinate,ordinate,ordinate,ordinate,ordinate', 'goal 6: through a PDF the same finds', JSON.stringify(r) + JSON.stringify(w));
  ok(r.every((x) => !x.doubt), 'none doubtful', JSON.stringify(r.map((x) => x.doubt)));
  await shot('p8-5-pdf-window');
  if (await page.$('[data-dr-ok]:not([disabled])')) await page.click('[data-dr-ok]');
  await page.waitForTimeout(400);
  s = await state();
  ok(s.dims.length === 10, 'the imported page gives ten dimensions', s.dims.map((d) => d.kind + ':' + d.shown).join(' '));
  ok(!problems.length, 'no page errors in part 8', problems.join(' | '));
}

try {
  if (process.env.ONLY8 === '1' || args.includes('--only8')) { await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' }); await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); }); await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => !!window.cadcraft); await part8(); } else {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await zoom();

  console.log('\n== 1. draw, dimension with the commands, explode, rebuild');
  // four lines, so the fillet is an arc of its own (DIMRADIUS picks an arc or a circle)
  for (const [a, b] of [['0,0', '#120,0'], ['120,0', '#120,80'], ['120,80', '#0,80'], ['0,80', '#0,0']]) await typeCmd('L', a, b, '');
  await typeCmd('C', '40,40', '15');
  await typeCmd('FILLET', 'R', '10');
  await clickAt(120, 45); await clickAt(80, 80);
  await page.keyboard.press('Escape');
  await typeCmd('DIMLINEAR', '0,0', '#120,0', '#60,-18');
  await typeCmd('DIMLINEAR', '0,0', '#0,80', '#-18,40');
  await typeCmd('DIMALIGNED', '0,80', '#120,0', '#75,52');
  await typeCmd('DIMRADIUS'); await clickAt(110 + 10 * Math.SQRT1_2, 70 + 10 * Math.SQRT1_2); await clickAt(135, 95);
  await typeCmd('DIMDIAMETER'); await clickAt(40 + 15 * Math.cos(2.2), 40 + 15 * Math.sin(2.2)); await clickAt(40 + 30 * Math.cos(2.2), 40 + 30 * Math.sin(2.2));
  let s = await state();
  const OBJECTS = s.n - s.dims.length;
  ok(s.dims.length === 5, 'five dimensions drawn', JSON.stringify(s.types));
  const drawn = s.dims;
  await page.evaluate((ids) => window.cadcraft.host.setSelection(new Set(ids)), drawn.map((d) => d.id));
  await typeCmd('EXPLODE');
  if ((await state()).dims.length) await typeCmd('');
  s = await state();
  const loose = s.n;
  ok(s.dims.length === 0 && loose > 20, 'exploded into loose pieces', loose + ' objects');
  await shot('01-exploded');
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('DIMREBUILD');
  let r = await rows(), w = await words();
  ok(kinds(r) === FIVE && r.every((x) => !x.doubt && x.tick && !x.kept), 'the list shows five finds of the right kinds, none doubtful, all ticked', JSON.stringify(r));
  ok(w.scale === '1' && w.note === '' && /^5 found .*0 doubtful/.test(w.summary), 'scale 1', JSON.stringify(w));
  await shot('02-window');
  ok((await state()).n === loose, 'nothing has changed yet');

  console.log('\n== 5. a click on a row zooms to its pieces');
  const before = await page.evaluate(() => JSON.stringify([window.cadcraft.view.toScreen(0, 0), window.cadcraft.view.toScreen(100, 0)]));
  await page.click('[data-dr-item="0"]'); await page.waitForTimeout(300);
  const after = await page.evaluate(() => JSON.stringify([window.cadcraft.view.toScreen(0, 0), window.cadcraft.view.toScreen(100, 0)]));
  ok(before !== after, 'the view moved to the row\'s pieces');
  await shot('03-row-zoomed');
  await page.click('[data-dr-ok]'); await page.waitForTimeout(400);
  await zoom();
  s = await state();
  ok(s.dims.length === 5 && kinds(s.dims) === FIVE && s.n === OBJECTS + 5 && s.dims.every((d) => d.text === ''), 'OK: five dimensions, the loose pieces gone', s.n + ' ' + JSON.stringify(s.types));
  ok(s.dims.map((d) => d.shown).sort().join() === drawn.map((d) => d.shown).sort().join(), 'they read as the first five did', s.dims.map((d) => d.shown).join(' '));
  await shot('04-rebuilt');
  await undo();
  s = await state();
  ok(s.n === loose && !s.dims.length, 'one Undo brings all the pieces back', s.n + ' of ' + loose);
  await page.evaluate(() => window.cadcraft.doc.redo());

  console.log('\n== 2. stretch a corner with the rebuilt dimension: the number follows');
  s = await state();
  const wide = s.dims.find((d) => d.kind === 'linear' && d.shown === '120');
  const undoDepth = await page.evaluate(() => window.cadcraft.doc.undoStack.length);
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('STRETCH');
  await clickAt(135, 6); await clickAt(108, -6);
  await typeCmd('', '120,0', '#140,0');
  s = await state();
  const now = s.dims.find((d) => d.id === wide.id);
  ok(now && now.shown === '140' && now.text === '', 'stretched 20 to the right, the dimension reads 140', JSON.stringify(now));
  while ((await page.evaluate(() => window.cadcraft.doc.undoStack.length)) > undoDepth) await undo();
  // by its own grip
  await page.evaluate((id) => window.cadcraft.host.setSelection(new Set([id])), wide.id);
  await page.waitForTimeout(250);
  const grip = now && (wide.p1.x > wide.p2.x ? wide.p1 : wide.p2);
  await clickAt(grip.x, grip.y); await clickAt(150, 0);
  s = await state();
  const gr = s.dims.find((d) => d.id === wide.id);
  ok(gr.p2.x > 140 && gr.shown === String(+Math.abs(gr.p2.x - gr.p1.x).toFixed(2)) && gr.text === '', 'dragged by its grip to the right, it measures again', JSON.stringify(gr));
  await page.keyboard.press('Escape');

  console.log('\n== 3. one number changed to 999 before rebuilding');
  while ((await page.evaluate(() => window.cadcraft.doc.undoStack.length)) > 0 && (await state()).n !== loose) await undo();
  ok((await state()).n === loose, 'back to the loose pieces');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('edit', () => { const t = d.all().find((e) => e.type === 'text' && e.s === '80'); d.update(t.id, { ...t, s: '999' }); }); });
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await zoom();
  await typeCmd('DIMREBUILD');
  r = await rows();
  const badAt = r.findIndex((x) => /999/.test(x.text));
  ok(r.length === 5 && r[badAt]?.doubt === 'value' && !r[badAt].tick && r[badAt].kept && r.filter((x) => x.tick).length === 4, 'the 999 row is doubtful (value) and not ticked', JSON.stringify(r));
  await page.click(`[data-dr-tick="${badAt}"]`);
  await page.selectOption('[data-dr-pieces]', 'move');
  const pn = await page.evaluate(() => document.querySelector('[data-dr-pieces-note]').textContent);
  ok(/0 pieces/.test(pn), 'the window names the layer the pieces go to', pn);
  await shot('05-999');
  await page.click('[data-dr-ok]'); await page.waitForTimeout(400);
  s = await state();
  const layer = await page.evaluate(() => { const l = window.cadcraft.doc.layers.get('0 pieces'); return l && { on: l.on, n: window.cadcraft.doc.all().filter((e) => e.layer === '0 pieces').length }; });
  ok(s.dims.length === 5 && s.dims.filter((d) => d.text === '999' && d.shown === '999').length === 1, 'ticked: its dimension keeps 999', s.dims.map((d) => d.shown).join(' '));
  ok(layer && layer.on === false && layer.n === loose - OBJECTS, '5. the pieces are on a layer of their own, off', JSON.stringify(layer));
  await zoom(); await shot('06-moved');
  await undo();
  ok((await state()).n === loose && !(await page.evaluate(() => window.cadcraft.doc.layers.has('0 pieces'))), 'Undo puts them back on their layer');

  console.log('\n== 4. our own plot at 1:10, imported again');
  await undo();   // the 999 edit
  const bytes = await page.evaluate(async () => {
    const P = await import('/assets/apps/cadcraft/dev/plot.js');
    const G = await import('/assets/apps/cadcraft/dev/geom.js');
    const doc = window.cadcraft.doc;
    let b = null;
    for (const e of doc.all()) { const x = G.entityBounds(e, doc.blocks); if (x) b = b ? { minX: Math.min(b.minX, x.minX), minY: Math.min(b.minY, x.minY), maxX: Math.max(b.maxX, x.maxX), maxY: Math.max(b.maxY, x.maxY) } : { ...x }; }
    const sheet = P.modelSheet(doc, { area: b, paper: 'iso-a4', n: 10 });
    const made = await P.toPdf(P.displayList(doc, sheet, {}), { title: 'plan' });
    return Array.from(made.bytes);
  });
  ok(bytes.length > 1000, 'plotted to a PDF at 1:10', bytes.length + ' bytes');
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'plot-1-10.pdf'), Buffer.from(bytes));
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clear', () => { for (const e of d.all()) d.remove(e.id); }); });
  await page.evaluate((b) => { window.cadcraft.host.pickPdfs = async () => [{ name: 'plan.pdf', bytes: new Uint8Array(b) }]; window.cadcraft.host.setSelection(new Set()); }, bytes);
  await typeCmd('PDFIMPORT');
  await page.waitForTimeout(1500);
  await typeCmd('0,0', '');
  await page.waitForFunction(() => window.cadcraft.doc.all().filter((e) => e.type === 'text').length >= 5, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(500);
  s = await state();
  ok(s.types.filter((t) => t === 'text').length === 5, 'the page came in with its five numbers as text', JSON.stringify(s.types));
  await page.evaluate(() => window.cadcraft.host.setSelection(new Set()));
  await typeCmd('DIMREBUILD');
  r = await rows(); w = await words();
  ok(kinds(r) === FIVE, 'five dimensions listed from the PDF', JSON.stringify(r) + ' ' + JSON.stringify(w));
  ok(Math.abs(Number(w.scale) - 10) < 0.02 && /10 × the drawn lengths/.test(w.note), 'it says the numbers are 10 × the drawn lengths', JSON.stringify(w));
  ok(r.every((x) => !x.doubt), 'none of them doubtful', JSON.stringify(r.map((x) => x.doubt)));
  const size = await page.evaluate(() => document.querySelector('[data-dr-size-note]').textContent);
  ok(/old numbers are 0\.2\d* high; this style writes them 2\.5 high/.test(size), 'it says the style writes much bigger numbers than the page', size);
  await shot('07-pdf-window');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.setAttribute('data-bs-theme', 'dark'); });
  await page.waitForTimeout(200);
  await shot('07b-dark');
  await page.evaluate(() => { delete document.documentElement.dataset.theme; document.documentElement.removeAttribute('data-bs-theme'); });
  if (await page.$('[data-dr-ok]:not([disabled])')) await page.click('[data-dr-ok]');
  await page.waitForTimeout(400);
  s = await state();
  ok(s.dims.length === 5 && s.dims.map((d) => d.shown).sort().join() === drawn.map((d) => d.shown).sort().join(), 'the imported dimensions read as the first five did', s.dims.map((d) => d.shown + (d.text ? ' (typed)' : '')).join(' '));
  await page.evaluate(() => window.cadcraft.view.fit()); await page.waitForTimeout(300);
  await shot('08-pdf-rebuilt');

  console.log('\n== 6. a title block and a table are not dimensions');
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.change('table', () => {
      for (const e of d.all()) d.remove(e.id);
      for (let i = 0; i <= 5; i++) d.add({ type: 'line', layer: '0', x1: 0, y1: i * 6, x2: 90, y2: i * 6 });
      for (let j = 0; j <= 3; j++) d.add({ type: 'line', layer: '0', x1: j * 30, y1: 0, x2: j * 30, y2: 30 });
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) d.add({ type: 'text', layer: '0', x: j * 30 + 4, y: i * 6 + 2, h: 2.5, rot: 0, s: String(100 * (i + 1) + j), ha: 'left', va: 'baseline' });
    });
    window.cadcraft.host.setSelection(new Set());
  });
  await typeCmd('DIMREBUILD');
  r = await rows(); w = await words();
  ok(r.length === 0 && /No dimensions found/.test(w.summary) && await page.$eval('[data-dr-ok]', (b) => b.disabled), 'no finds, OK is off', JSON.stringify(w));
  await page.click('[data-dr-cancel]');

  console.log('\n== 7. the menu, the option list and the help know it');
  const know = await page.evaluate(async () => {
    const cat = (await import('/assets/apps/cadcraft/dev/option-catalog.js')).default;
    const { lookup } = await import('/assets/apps/cadcraft/dev/commands.js');
    const help = await (await fetch('/assets/apps/cadcraft/dev/help/help.js', { cache: 'reload' })).text();
    return { menu: !!document.querySelector('[data-cmd="DIMREBUILD"]'), alias: lookup('DIMRB')?.name, cat: !!cat.commands.DIMREBUILD, help: help.includes('Make dimensions again from loose pieces') };
  });
  ok(know.menu && know.alias === 'DIMREBUILD' && know.cat && know.help && (!fs.existsSync(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/help/command-map.md')) || fs.readFileSync(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/help/command-map.md'), 'utf8').includes('`DIMREBUILD`')), 'menu entry, DIMRB, option catalogue, command map, help', JSON.stringify(know));
  ok(!problems.length, 'no page errors', problems.join(' | '));
  await part8();
  }
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('99-error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
