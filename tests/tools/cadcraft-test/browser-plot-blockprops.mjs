#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plot-blockprops.mjs (MW.834): block attributes as PDF properties, on /lab/cadcraft.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw834 --lab --timeout 900 -- tools/cadcraft-test/browser-plot-blockprops.mjs
 * The drawing is made through the app's document; plotting, the tick, the page setup, PUBLISH and PDFATTACH go through the interface.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { checkFile } from './pdf-tree-read.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const quiet = (c, m, extra = '') => { if (!c) ok(false, m, extra); };
const OUT = path.join(process.cwd(), 'tmp');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'blockprops-'));
const HARD = 'a(b)\\c é Ж 漢';
const problems = [], warnings = [];

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  new MutationObserver(() => { const b = document.querySelector('[data-autosave-dialog][open] [data-autosave-discard]'); if (b) b.click(); })
    .observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
});
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); if (m.type() === 'warning' && /^Warning:/.test(m.text())) warnings.push(m.text()); });

const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(300); };
const enter = async () => { await page.click('[data-cmd-input]'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); };
const text = () => page.evaluate(() => document.body.innerText);
const tick = () => page.evaluate(() => { const b = document.querySelector('[data-plot-blockprops]'); return b ? { shown: b.getBoundingClientRect().height > 0, checked: b.checked } : null; });
const setSel = (sel, v) => page.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
const openPlot = async () => { await typeCmd('PLOT'); await page.waitForSelector('[data-plot-info]', { state: 'visible' }); await page.waitForTimeout(1500); };
let nPdf = 0;
const savePdf = async () => {
  await page.waitForFunction(() => !document.querySelector('[data-plot-save]').disabled);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-plot-save]')]);
  const f = path.join(TMP, 'plot' + (++nPdf) + '.pdf'); await dl.saveAs(f); await page.waitForTimeout(400);
  return { file: f, bytes: fs.readFileSync(f) };
};
/** Both files drawn by pdf.js (the PDF reader the app ships) and compared pixel by pixel. */
const compare = (a, b) => page.evaluate(async ([a64, b64]) => {
  const pdfjs = await import('/assets/vendor/pdfjs/current/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs/current/build/pdf.worker.min.mjs';
  const draw = async (b64) => {
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const doc = await pdfjs.getDocument({ data, verbosity: 1 }).promise;
    const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 2 });
    const cv = new OffscreenCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: g, canvas: cv, viewport: vp }).promise;
    const px = g.getImageData(0, 0, cv.width, cv.height).data;
    const tree = await pg.getStructTree?.();
    const m = await doc.getMarkInfo?.();
    return { px, pages: doc.numPages, mark: m ? (m instanceof Map ? Object.fromEntries(m) : { ...m }) : null, tree: !!tree };
  };
  const x = await draw(a64), y = await draw(b64);
  let diff = 0, ink = 0;
  for (let i = 0; i < x.px.length; i += 4) { if (x.px[i] !== y.px[i] || x.px[i + 1] !== y.px[i + 1] || x.px[i + 2] !== y.px[i + 2]) diff++; if (x.px[i] < 250 || x.px[i + 1] < 250 || x.px[i + 2] < 250) ink++; }
  return { diff, ink, sameSize: x.px.length === y.px.length, mark: y.mark, tree: y.tree };
}, [a.toString('base64'), b.toString('base64')]);

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  await page.waitForTimeout(1500);
  console.log('== ' + await machine(page));

  console.log('== 1. three copies of a block with TAG, SIZE and a hidden PARTNO');
  await page.evaluate((HARD) => {
    localStorage.removeItem('cadcraft.plot');
    const d = window.cadcraft.doc;
    d.addLayer({ name: 'EQUIP', color: 1 });
    d.change('t', () => {
      d.setMeta({ units: 'millimeters' });
      d.defineBlock({ name: 'PUMP', base: { x: 0, y: 0 }, entities: [{ type: 'circle', layer: '0', cx: 0, cy: 0, r: 8 }, { type: 'line', layer: '0', x1: -8, y1: 0, x2: 8, y2: 0 }],
        attdefs: [{ tag: 'TAG', def: '', x: -6, y: 11, h: 4 }, { tag: 'SIZE', def: '', x: -6, y: -15, h: 4 }, { tag: 'PARTNO', def: '', x: -6, y: -20, h: 3, invisible: true }] });
      for (let i = 0; i < 3; i++) d.add({ type: 'insert', layer: 'EQUIP', block: 'PUMP', x: 40 * i, y: 0, sx: 1, sy: 1, rot: 0, attrs: { TAG: 'P-10' + (i + 1), SIZE: i === 1 ? HARD : 'DN' + (50 + 10 * i), PARTNO: 'X-' + i } });
      d.add({ type: 'line', layer: '0', x1: -15, y1: -28, x2: 95, y2: -28 });
    });
  }, HARD);
  await typeCmd('ZOOM'); await typeCmd('E');
  await openPlot();
  let box = await tick();
  ok(box?.shown && !box.checked, 'the tick is in the plot dialog and off at first', JSON.stringify(box));
  await setSel('[data-plot-area]', 'extents'); await setSel('[data-plot-scale]', ''); await page.waitForTimeout(800);
  const off = await savePdf();
  await openPlot();
  await page.check('[data-plot-blockprops]'); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, 'blockprops-dialog.png') });
  const on = await savePdf();
  ok(/3 blocks carried properties/.test(await text()), 'the history says 3 blocks carried properties');
  await page.screenshot({ path: path.join(OUT, 'blockprops-history.png') });
  fs.copyFileSync(off.file, path.join(OUT, 'off.pdf')); fs.copyFileSync(on.file, path.join(OUT, 'on.pdf'));

  console.log('== 2 + 3. the file read back');
  let n0 = fail;
  const { T } = checkFile(on.bytes, 'lab plot', quiet);
  ok(fail === n0, 'catalog marked with user properties; every element points at marked content that is on the page; parent tree agrees');
  const got = T.blocks.map((b) => Object.fromEntries(b.props));
  ok(T.blocks.length === 3 && T.blocks.every((b) => b.props.map((p) => p[0]).join() === 'Block,Layer,TAG,SIZE,PARTNO'), 'three elements, each Block, Layer, TAG, SIZE, PARTNO', JSON.stringify(T.blocks.map((b) => b.props)));
  ok(got.every((g, i) => g.Block === 'PUMP' && g.Layer === 'EQUIP' && g.TAG === 'P-10' + (i + 1) && g.PARTNO === 'X-' + i), 'the right values', JSON.stringify(got));
  ok(got[1].SIZE === HARD, 'brackets, backslash, accented and non-Latin letters read back exactly', JSON.stringify(got[1].SIZE));

  console.log('== 5. tick off');
  ok(!/StructTreeRoot|MarkInfo|MCID/.test(off.bytes.toString('latin1')), 'no structure tree (' + off.bytes.length + ' bytes; with the tick ' + on.bytes.length + ')');

  console.log('== 4. looks the same, opens without repair');
  const w0 = warnings.length;
  const c = await compare(off.bytes, on.bytes);
  ok(c.sameSize && c.ink > 500 && c.diff === 0, 'drawn by pdf.js the two are the same picture, pixel for pixel', JSON.stringify(c));
  ok(warnings.length === w0, 'pdf.js reports no repair or warning', warnings.slice(w0).join(' | '));
  ok(c.mark?.Marked === true && c.mark?.UserProperties === true, 'pdf.js reads the mark information', JSON.stringify(c.mark));

  console.log('== page setup and memory');
  await openPlot();
  ok((await tick()).checked, 'the tick is remembered with the plot settings');
  await page.fill('[data-plot-setup-name]', 'With properties');
  await page.locator('[data-plot-setup-name]').locator('xpath=..').locator('button').first().click(); await page.waitForTimeout(600);
  let saved = await page.evaluate(() => window.cadcraft.doc.meta.pageSetups?.setups?.find((s) => s.name === 'With properties') || null);
  ok(saved?.blockProps === true, 'a page setup keeps the tick', JSON.stringify(saved));
  await page.uncheck('[data-plot-blockprops]'); await setSel('[data-plot-setup]', ''); await setSel('[data-plot-setup]', 'With properties'); await page.waitForTimeout(800);
  ok((await tick()).checked, 'choosing the page setup ticks it again');

  console.log('== 6. a block inside a block, two viewports, layers on, PUBLISH of two sheets');
  await page.click('[data-plot-close]'); await page.waitForTimeout(400);
  await page.evaluate(() => {
    const d = window.cadcraft.doc;
    d.change('t', () => {
      d.defineBlock({ name: 'SKID', base: { x: 0, y: 0 }, entities: [{ type: 'insert', layer: '0', block: 'PUMP', x: 0, y: 0, sx: 1, sy: 1, rot: 0, attrs: { TAG: 'IN', SIZE: 'DN1', PARTNO: 'in' } }, { type: 'line', layer: '0', x1: -12, y1: -24, x2: 12, y2: -24 }],
        attdefs: [{ tag: 'BAY', def: '', x: -6, y: 18, h: 4 }] });
      d.add({ type: 'insert', layer: 'EQUIP', block: 'SKID', x: 120, y: 0, sx: 1, sy: 1, rot: 0, attrs: { BAY: 'B1' } });
    });
    const vp = (id, x) => ({ type: 'viewport', layer: '0', id, x, y: 105, w: 130, h: 160, cx: 60, cy: 0, s: 0.8 });
    d.change('sheets', () => d.setLayouts(['S1', 'S2'].map((name, k) => ({ name, paper: { key: 'iso-a4', unit: 'mm', w: 297, h: 210, x0: 0, y0: 0 }, pageSetup: 'With properties', entities: new Map([vp(9000 + 2 * k, 75), vp(9001 + 2 * k, 215)].map((v) => [v.id, v])) }))));
  });
  await page.waitForTimeout(500);
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await typeCmd('PUBLISH'); await enter(); })()]);
  const pub = path.join(TMP, 'pub.pdf'); await dl.saveAs(pub); await page.waitForTimeout(500);
  const pubBytes = fs.readFileSync(pub);
  fs.copyFileSync(pub, path.join(OUT, 'publish.pdf'));
  n0 = fail;
  const r = checkFile(pubBytes, 'PUBLISH', quiet);
  ok(fail === n0, 'two sheets: marks balanced on each page and in each shared block drawing, ids unique, parent tree agrees');
  ok(r.P.pages.length === 2 && r.T.blocks.length === 5, 'five elements over two sheets (three pumps, the skid and the pump inside it)', r.P.pages.length + ' ' + r.T.blocks.length);
  const skid = r.T.blocks.find((b) => b.props[0][1] === 'SKID'), inner = skid && r.T.blocks.find((b) => b.parent === skid.n);
  ok(!!inner && inner.marks.length >= 4 && new Set(inner.marks.map((m) => m.page)).size === 2, 'the inner block is a child, with ids through both viewports of both sheets', JSON.stringify(inner?.marks));
  ok(/\/OCProperties/.test(r.P.catalog), 'with layers on');
  ok(/5 blocks carried properties/.test(await text()), 'the history says 5');

  console.log('== 4b. the PDF underlay of the app');
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('t', () => { d.setLayouts([]); for (const e of [...d.model.values()]) d.remove(e.id); }); });
  await page.waitForTimeout(400);
  const chooser = page.waitForEvent('filechooser');
  await typeCmd('PDFATTACH');
  await (await chooser).setFiles(on.file);
  await page.waitForTimeout(2500);
  for (let i = 0; i < 4; i++) { if (await page.evaluate(() => [...window.cadcraft.doc.model.values()].some((e) => e.type === 'insert'))) break; await typeCmd(i ? '1' : '0,0'); }
  await enter(); await page.waitForTimeout(500);
  await typeCmd('ZOOM'); await typeCmd('E'); await page.waitForTimeout(3000);
  ok(await page.evaluate(() => [...window.cadcraft.doc.model.values()].some((e) => e.type === 'insert')), 'attached as a PDF underlay');
  await page.screenshot({ path: path.join(OUT, 'blockprops-underlay.png') });

  console.log('== 4c. the browser\'s own viewer');
  for (const [name, bytes] of [['off', off.bytes], ['on', on.bytes]]) {
    await ctx.route(BASE + '/mw834-' + name + '.pdf', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: bytes }));
  }
  const viewer = await launch({ args: ['--headless=new'] });
  const vctx = await viewer.newContext({ viewport: { width: 1000, height: 750 } });
  const shots = [];
  for (const [name, bytes] of [['off', off.bytes], ['on', on.bytes]]) {
    await vctx.route(BASE + '/mw834.pdf', (route) => route.fulfill({ status: 200, contentType: 'application/pdf', body: bytes }));
    const vp = await vctx.newPage();
    try { await vp.goto(BASE + '/mw834.pdf#toolbar=0', { timeout: 20000 }); await vp.waitForTimeout(3000); const s = await vp.screenshot(); shots.push(s); fs.writeFileSync(path.join(OUT, 'viewer-' + name + '.png'), s); }
    catch (e) { console.log('    the viewer did not show it: ' + e.message.split('\n')[0]); }
    await vp.close(); await vctx.unroute(BASE + '/mw834.pdf');
  }
  console.log('    viewer screenshots: ' + shots.map((s) => s.length).join(' / ') + ' bytes, ' + (shots.length === 2 && shots[0].equals(shots[1]) ? 'identical' : 'not identical'));
  await viewer.close();
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack.split('\n').slice(0, 5).join(' / ')); await page.screenshot({ path: path.join(OUT, 'blockprops-fail.png') }).catch(() => {}); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
