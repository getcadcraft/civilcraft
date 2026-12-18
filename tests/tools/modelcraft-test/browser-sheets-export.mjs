/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheets-export.mjs: the part of browser-sheets.mjs about handing over a drawing set (0.16): a two-sheet set saved as one
 * vector PDF (page sizes, a dimension that measures right at 1:50, text that can be selected, read back with the PDF reader the
 * site ships), a list of sheets, and the DXF of sheet 1 opened in CadCraft with its eight layers and the title block text as text.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { BASE } from '../gpu-remote/browser.mjs';

const LAYERS = ['OUTLINE', 'CREASE', 'HIDDEN', 'CUT', 'FILL', 'DIMENSIONS', 'TEXT', 'TITLEBLOCK'];

/** The page content streams of our PDF, unpacked, in page order. */
function contents(pdf) {
  const s = pdf.toString('latin1');
  const obj = (n) => { const a = s.indexOf('\n' + n + ' 0 obj\n'); const h = s.indexOf('stream\n', a); const len = Number(/\/Length (\d+)/.exec(s.slice(a, h))[1]); return pdf.subarray(h + 7, h + 7 + len); };
  return [...s.matchAll(/\/Contents (\d+) 0 R/g)].map((m) => zlib.inflateSync(obj(Number(m[1]))).toString('latin1'));
}

export async function exportChecks({ ctx, page, ok, shot, settled, ready, OUT }) {
  const ev = (fn, a) => page.evaluate(fn, a);
  await ready();
  // a 4 m wall, a front scene, two sheets: A3 with the wall at 1:50 and a dimension on it, Tabloid with a shaded view
  await ev(() => {
    const mc = window.modelcraft, m = mc.model;
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = (Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js').replace(/model\.js.*$/, '');
    return import(base + 'mesh/primitives.js').then((P) => {
      m.change('wall', (x) => {
        const d = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Wall');
        const id = x.place(x.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        x.root.insts.get(id).m = [4, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, 2, 0, 0, 1];
        x.units = 'm';
      });
      const front = { eye: [2, -30, 1.5], target: [2, 0, 1.5], fov: 35, persp: false };
      m.change('scenes', (x) => { x.scenes = [{ name: 'Front', cam: front, style: structuredClone(mc.view.style), vis: m.captureVis() }]; }, []);
      const view = (id, style, scale) => ({ id, src: { name: 'Front' }, style, scale, x: 150, y: 110, w: 160, h: 100, caption: '' });
      m.change('sheets', (x) => {
        x.sheets = { project: 'Dom w Łodzi', company: 'Studio', by: '', checked: '', date: '', list: [
          { id: 's1', size: 'A3', orient: 'landscape', block: 'a', number: '', title: 'Elevation', views: [view('v1', 'hidden', 50)],
            notes: [{ id: 'n1', view: 'v1', kind: 'chain', pts: [{ p: [0, -0.1, 0] }, { p: [4, -0.1, 0] }], axis: 'x', off: 12 }] },
          { id: 's2', size: 'ANSI B', orient: 'landscape', block: 'us', number: '', title: 'Picture', views: [view('v1', 'shaded', 50)] },
        ] };
      }, []);
      mc.afterHistory(); mc.host.setSel([]); mc.host.changed(); mc.view.invalidate();
    });
  });
  await page.selectOption('[data-workspace]', 'sheets'); await settled();
  const save = async (sh, name) => {
    await ev((sh) => document.querySelector('[data-sh="' + sh + '"]').scrollIntoView({ block: 'center' }), sh);
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-sh="' + sh + '"]')]);
    const file = path.join(OUT, name || d.suggestedFilename());
    await d.saveAs(file);
    return { file, name: d.suggestedFilename(), bytes: fs.readFileSync(file) };
  };
  ok(await page.isVisible('[data-sh="pdf"]') && await page.isVisible('[data-sh="dxf"]'), 'the panel offers Save PDF and Save DXF');
  await shot('e1-panel');

  // 1. the set as one PDF
  const pdf = await save('pdf', 'set.pdf');
  ok(pdf.name.endsWith('-sheets.pdf'), 'one PDF for the set', pdf.name);
  const read = await ev(async (b64) => {
    const lib = await import('/assets/vendor/pdfjs/6.3.289/build/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs/6.3.289/build/pdf.worker.min.mjs';
    const doc = await lib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise;
    const pages = [], shots = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i), vp = p.getViewport({ scale: 1 }), t = await p.getTextContent();
      const c = document.createElement('canvas'), big = p.getViewport({ scale: 1.2 });
      c.width = big.width; c.height = big.height;
      await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: big }).promise;
      shots.push(c.toDataURL('image/png').split(',')[1]);
      pages.push({ mm: [vp.width * 25.4 / 72, vp.height * 25.4 / 72].map((v) => Math.round(v * 10) / 10).join('x'), text: t.items.map((x) => x.str).filter((s) => s.trim()) });
    }
    return { pages, shots };
  }, pdf.bytes.toString('base64'));
  read.shots.forEach((s, i) => fs.writeFileSync(path.join(OUT, 'e2-pdf-page' + (i + 1) + '.png'), Buffer.from(s, 'base64')));
  ok(read.pages.length === 2 && read.pages[0].mm === '420x297' && read.pages[1].mm === '431.8x279.4', 'PDF: two pages at their own sizes', read.pages.map((p) => p.mm).join(' '));
  const t1 = read.pages[0]?.text || [];
  ok(t1.includes('Dom w Łodzi') && t1.includes('4 m') && t1.some((s) => /Front, 1:50/.test(s)), 'PDF: title block, dimension and caption are text that can be selected', t1.join(' | '));
  const c1 = contents(pdf.bytes)[0];
  const segs = [...c1.matchAll(/([\d.]+) ([\d.]+) m\n([\d.]+) ([\d.]+) l\n/g)].map((m) => m.slice(1).map((v) => Number(v) * 25.4 / 72));
  const dim = segs.filter((s) => Math.abs(s[1] - s[3]) < 0.01 && Math.abs(Math.abs(s[2] - s[0]) - 80) < 0.05);
  ok(dim.length >= 1, 'PDF: the 4 m dimension line is 80 mm on the page (1:50)', dim.map((s) => Math.abs(s[2] - s[0]).toFixed(3)).join(', '));
  ok(!c1.includes(' Do') && contents(pdf.bytes)[1].includes('/I0 Do') && pdf.bytes.toString('latin1').includes('/FontFile2'), 'PDF: line view in vectors, shaded view as a picture, the font inside');

  // a list of sheets, and the sheet shown
  await page.selectOption('[data-sh="which"]', 'some'); await settled();
  await page.fill('[data-sh="which-list"]', '2');
  const two = await save('pdf', 'second.pdf');
  ok(two.name.endsWith('-S-02.pdf') && /\/Count 1 /.test(two.bytes.toString('latin1')), 'PDF of a typed list: the second sheet only', two.name);
  await page.selectOption('[data-sh="which"]', 'one'); await settled();
  await ev(() => { window.__printed = 0; window.print = () => { window.__printed = document.querySelectorAll('.mc-sheets-print > div').length; }; });
  await page.click('[data-sh="print"]');
  await page.waitForFunction(() => window.__printed > 0, null, { timeout: 60000 });
  ok(await ev(() => window.__printed) === 1, 'Print takes the same choice: the sheet shown only');
  await ev(() => window.dispatchEvent(new Event('afterprint')));
  await page.selectOption('[data-sh="which"]', 'all'); await settled();
  ok(await page.isVisible('[data-cmd="sheets-pdf"]') && await page.isVisible('[data-cmd="sheets-dxf"]'), 'and both are in the toolbar');

  // 2. the DXF of sheet 1 in CadCraft
  const dxf = await save('dxf', 'sheet1.dxf');
  ok(dxf.name.endsWith('-S-01.dxf'), 'DXF of sheet 1', dxf.name);
  const cc = await ctx.newPage();
  await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await cc.waitForFunction(() => window.cadcraft?.doc && document.querySelector('[data-file]'), null, { timeout: 90000 });
  await cc.setInputFiles('[data-file]', dxf.file);
  await cc.waitForFunction(() => window.cadcraft.doc.meta.source === 'sheet1.dxf' && window.cadcraft.doc.model.size > 0, null, { timeout: 60000 });
  await cc.waitForTimeout(800);
  const got = await cc.evaluate(() => {
    const d = window.cadcraft.doc, all = [...d.model.values()], by = {};
    for (const e of all) by[e.layer + ' ' + e.type] = (by[e.layer + ' ' + e.type] || 0) + 1;
    return { layers: [...d.layers.values()].map((l) => l.name), by, title: all.filter((e) => e.type === 'text' && e.layer === 'TITLEBLOCK').map((e) => e.s) };
  });
  console.log('  CadCraft: ' + JSON.stringify(got));
  ok(LAYERS.every((l) => got.layers.includes(l)), 'CadCraft: the DXF opens with the eight layers', got.layers.join());
  ok(got.title.includes('Dom w Łodzi') && got.title.includes('Elevation'), 'CadCraft: the title block text is text', got.title.join(' | '));
  await cc.keyboard.press('Escape');
  await cc.evaluate(() => window.cadcraft.host.zoomExtents?.());
  await cc.waitForTimeout(800);
  await cc.screenshot({ path: path.join(OUT, 'e3-cadcraft.png') });
  await cc.close();
}
