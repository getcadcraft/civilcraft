#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/partcraft-test/node_modules/occt-import-js/test/testfiles/simple-basic-cube/cube.stp lib/sldprt
/**
 * browser-mw391-open-report.mjs — MW.391 in the real /lab/partcraft page: the Open report after opening a file from another program.
 * 1 a STEP cube: File > Open report: format, 1 body, faces, no errors. 2 a text STL cube with two facets deleted: the report opens by
 * itself with "1 body is open, N open edges"; a click on it marks the place. 3 a 3MF with a support object: a note says it was left out.
 * 4 Save as text and as JSON; save the part, reopen it: the report is still there.
 *   flock /var/lock/cmp-browser.lock timeout 900 node tools/partcraft-test/browser-mw391-open-report.mjs [--shots <dir>]
 *   (heavy and browser runs: tools/gpu-remote/run.sh --session <name> --lab -- tools/partcraft-test/browser-mw391-open-report.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie } from '../gpu-remote/browser.mjs';
import * as FC from './fcstd-fixtures.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots'), SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
let cubeStp = '';
try { cubeStp = fs.readFileSync(path.join(REPO, 'tools/partcraft-test/node_modules/occt-import-js/test/testfiles/simple-basic-cube/cube.stp'), 'utf8'); } catch { /* the step check is skipped */ }

let SW = null; try { SW = await import('./sldprt-fixtures.mjs'); } catch (e) { console.log('  (no SolidWorks fixture here: ' + e.message.split('\n')[0] + ')'); }
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const problems = [];
const page = await ctx.newPage();
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message !== 'Unexpected end of input') problems.push('pageerror: ' + e.message); });
const built = () => page.waitForFunction(() => window.partcraft && !window.partcraft.inflight, null, { timeout: 90000 }).catch(() => {});
const give = (name, content, type = 'application/octet-stream') => page.evaluate(({ name, content, type }) => {
  const dt = new DataTransfer(); dt.items.add(new File([content], name, { type }));
  if (Array.isArray(content)) dt.items.clear(), dt.items.add(new File([new Uint8Array(content)], name, { type }));
  const i = document.querySelector('[data-file]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }));
}, { name, content, type });
const cube = (n, drop = 0) => {
  const P = [0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1], I = [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7];
  let o = 'solid c\n';
  for (let f = 0; f < 12 - drop; f++) o += 'facet normal 0 0 0\nouter loop\n' + [0, 1, 2].map((k) => { const i = I[f * 3 + k]; return `vertex ${P[i*3]*20} ${P[i*3+1]*20} ${P[i*3+2]*20}`; }).join('\n') + '\nendloop\nendfacet\n';
  return o + 'endsolid\n';
};
// a File through the file input, as File > Open gives it
const openFileAs = (name, bytes) => page.evaluate(({ name, bytes }) => {
  const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(bytes)], name));
  const i = document.querySelector('[data-file]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }));
}, { name, bytes });
const discardIfAsked = async () => { await page.waitForTimeout(700); if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]'); };
const closeDlg = async () => { await page.click('dialog.pc-dialog button[data-key="cancel"]'); await page.waitForSelector('dialog.pc-dialog', { state: 'detached' }); };
// run() of a command that opens a window resolves only when the window closes: never await it in the page
const run = (id) => page.evaluate((i) => { window.partcraft.run(i); }, id);
// the mesh import box: Open / New part when the mesh closes (then "discard changes?" for a part with edits), Close when it does not
const takeMesh = async () => {
  await page.waitForSelector('[data-mesh-import]', { timeout: 30000 });
  const isNew = await page.locator('dialog.pc-dialog button[data-key="new"]').count();
  await page.click(`dialog.pc-dialog button[data-key="${isNew ? 'new' : 'cancel'}"]`);
  await page.waitForSelector('[data-open-report], button[data-key="discard"]', { timeout: 60000 });
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  await page.waitForSelector('[data-open-report]', { timeout: 60000 });
};
try {
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.partcraft, null, { timeout: 90000 });
  if (cubeStp) {
    console.log('== 1. a STEP cube');
    await give('cube.stp', cubeStp);
    // without the exact kernel a STEP is read as triangles, through the same import box as a mesh
    await page.waitForSelector('[data-mesh-import]', { timeout: 60000 });
    await page.click('dialog.pc-dialog button[data-key="new"]');
    await page.waitForFunction(() => window.partcraft.part.openReport?.format === 'STEP', null, { timeout: 90000 });
    await built(); await page.waitForTimeout(800);
    if (await page.locator('[data-open-report]').count()) await closeDlg();
    const rp = await page.evaluate(() => window.partcraft.part.openReport);
    ok(rp && rp.format === 'STEP' && rp.counts.bodies === 1 && rp.counts.faces >= 6, 'STEP: the part keeps a report with 1 body and its faces', JSON.stringify(rp && rp.counts));
    ok(rp && !rp.items.some((i) => i.level === 'error'), 'STEP: no errors');
    await run('open-report');
    await page.waitForSelector('[data-open-report]', { timeout: 10000 }).catch(() => {});
    ok(await page.locator('[data-open-report] [data-or-head]').count() === 1 && /STEP/.test(await page.textContent('[data-or-head]')), 'File > Open report shows the format');
    await shot('mw391-step'); if (await page.locator('[data-open-report]').count()) await closeDlg();
  }
  console.log('== 2. a text STL with a hole');
  await give('holed.stl', cube(0, 2), 'model/stl');
  await takeMesh();
  ok(true, 'the report opens by itself');
  const items = await page.locator('[data-or-items] li').allTextContents();
  ok(items.some((x) => /1 body is open, \d+ open edges?/.test(x)), 'warning "1 body is open, N open edges"', items.join(' | '));
  await page.click('[data-or-show]');
  const marked = await page.evaluate(() => !!window.partcraft.view.overlays?.get('openreport'));
  ok(marked, 'a click on the warning marks the place on the part');
  await shot('mw391-holed');
  console.log('== 4. save as text and as JSON');
  const dl1 = page.waitForEvent('download'); await page.click('dialog button[data-key="text"]'); const d1 = await dl1;
  ok(/open-report\.txt$/.test(d1.suggestedFilename()), 'Save as text: ' + d1.suggestedFilename());
  const dl2 = page.waitForEvent('download'); await page.click('dialog button[data-key="json"]'); const d2 = await dl2;
  ok(/open-report\.json$/.test(d2.suggestedFilename()), 'Save as JSON: ' + d2.suggestedFilename());
  await closeDlg();
  const text = await page.evaluate(async () => { const m = await import('/assets/apps/partcraft/dev/part.js'); return m.toJSON(window.partcraft.part); });
  ok(/"openReport"/.test(text), 'the saved part file carries the report');
  const back = await page.evaluate(async (txt) => { const m = await import('/assets/apps/partcraft/dev/part.js'); const r = m.readPart(txt).openReport; return r && r.check.open; }, text);
  ok(back === 1, 'reopened: the report is still there');
  console.log('== 3. a 3MF with a support object');
  const mf = await page.evaluate(async () => {
    const X = await import('/assets/apps/partcraft/dev/export.js'); const enc = (s) => new TextEncoder().encode(s);
    const vs = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]], ts = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
    const model = `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>${vs.map((v) => `<vertex x="${v[0]*10}" y="${v[1]*10}" z="${v[2]*10}"/>`).join('')}</vertices><triangles>${ts.map((t) => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('')}</triangles></mesh></object><object id="2" type="support"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/><item objectid="2"/></build></model>`;
    const rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    return Array.from(X.zipStored([{ name: '[Content_Types].xml', data: enc('<Types/>') }, { name: '_rels/.rels', data: enc(rels) }, { name: '3D/3dmodel.model', data: enc(model) }]));
  });
  await give('support.3mf', mf);
  await takeMesh();
  const it3 = await page.locator('[data-or-items] li').allTextContents();
  ok(it3.some((x) => /support or surface object was left out/.test(x)), 'a note says the support object was left out and why', it3.join(' | '));
  await shot('mw391-3mf'); await closeDlg();
  // ---- the part file, saved and opened again
  console.log('== 5. save the part, reopen the file');
  const saved = await page.evaluate(async () => { const m = await import('/assets/apps/partcraft/dev/part.js'); return m.toJSON(window.partcraft.part); });
  await run('file.new').catch(() => {}); await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => !!window.partcraft, null, { timeout: 90000 }); await built();
  await openFileAs('again.partcraft.json', Array.from(new TextEncoder().encode(saved)));
  await built(); await page.waitForTimeout(800);
  await run('open-report');
  await page.waitForSelector('[data-open-report]', { timeout: 10000 }).catch(() => {});
  ok(await page.locator('[data-open-report]').count() === 1 && /support\.3mf/.test(await page.textContent('[data-or-head]')), 'reopened part file: File > Open report still shows the report');
  if (await page.locator('[data-open-report]').count()) await closeDlg();

  // ---- the other readers: each keeps a report
  const enc = (s) => Array.from(new TextEncoder().encode(s));
  const readerCase = async (label, name, bytes, dialog, key, check) => {
    console.log('== ' + label);
    try {
      await openFileAs(name, bytes);
      if (dialog) { await page.waitForSelector(dialog, { timeout: 90000 }); await page.click(`dialog.pc-dialog button[data-key="${key}"]`); }
      await discardIfAsked();
      await page.waitForFunction((n) => window.partcraft.part.openReport?.name === n, name, { timeout: 90000 });
      await built(); await page.waitForTimeout(1200);
      // a report with warnings opens by itself; otherwise File > Open report
      const self = await page.locator('[data-open-report]').count() === 1;
      if (!self) { await run('open-report'); await page.waitForSelector('[data-open-report]', { timeout: 10000 }); }
      const rp = await page.evaluate(() => window.partcraft.part.openReport);
      const words = await page.textContent('[data-open-report]');
      console.log('       ' + (self ? '(opened by itself) ' : '') + words.slice(0, 500));
      ok(check(rp, self, words), label + ': report', JSON.stringify(rp));
      await shot('mw391-' + name.replace(/\W+/g, '-'));
      await closeDlg();
    } catch (e) { fail++; console.log('  FAIL ' + label + ': ' + e.message.split('\n')[0]); await shot('mw391-err-' + name.replace(/\W+/g, '-')).catch(() => {}); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); }
  };
  const dxf = (pairs) => pairs.map((p) => p.join('\n')).join('\n') + '\n';
  const line = (x1, y1, x2, y2) => [[0, 'LINE'], [8, '0'], [10, x1], [20, y1], [30, 0], [11, x2], [21, y2], [31, 0]];
  const sketchDxf = dxf([[0, 'SECTION'], [2, 'ENTITIES'], ...line(0, 0, 40, 0), ...line(40, 0, 40, 20), ...line(40, 20, 0, 20), ...line(0, 20, 0, 0),
    [0, 'HATCH'], [8, '0'], [0, 'ENDSEC'], [0, 'EOF']]);
  await readerCase('6. a DXF as a sketch, one entity it does not read', 'square.dxf', enc(sketchDxf), '[data-dxf-import]', 'ok',
    (rp, self) => self && rp.format === 'DXF' && rp.counts.lines === 4 && rp.check.none === true && rp.items.some((i) => i.level === 'warning' && /HATCH/i.test(i.text)));
  const P8 = [[0,0,0],[10,0,0],[10,10,0],[0,10,0],[0,0,10],[10,0,10],[10,10,10],[0,10,10]];
  const face = (q) => [[0, '3DFACE'], [8, '0'], ...q.flatMap((i, k) => [[10 + k, P8[i][0]], [20 + k, P8[i][1]], [30 + k, P8[i][2]]])];
  const solidDxf = dxf([[0, 'SECTION'], [2, 'ENTITIES'], ...[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].flatMap(face), [0, 'ENDSEC'], [0, 'EOF']]);
  await readerCase('7. a 3D DXF', 'cube3d.dxf', enc(solidDxf), '[data-drawing3d]', 'open', (rp) => rp.format === 'DXF' && rp.counts.bodies === 1);
  await readerCase('8. a FreeCAD document', 'plate.FCStd', Array.from(FC.plateDocument()), '[data-fcstd-report]', 'open', (rp) => rp.format === 'FCStd' && rp.counts.bodies >= 1 && rp.items.length > 0);
  if (SW) await readerCase('9. a SolidWorks part', 'box.sldprt', Array.from(SW.box()), '[data-sw]', 'open', (rp) => rp.format === 'SLDPRT' && rp.counts.bodies === 1 && rp.counts.faces === 6);
  let plate = null; try { plate = Array.from(fs.readFileSync(path.join(REPO, 'tools/partcraft-test/mw391-plate.3dm'))); } catch { console.log('  (no .3dm sample here)'); }
  if (plate) await readerCase('10. a .3dm', 'plate.3dm', plate, '[data-mesh-import]', 'new', (rp) => rp.format === '3DM' && rp.counts.bodies === 1 && rp.items.some((i) => i.code === 'report.no_list'));
  // IGES: written by the app's own export of the body that is open, then opened again (the conversion engine)
  console.log('== 11. an IGES the app wrote itself');
  let iges = null;
  try {
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await run('export-iges');
    const ex = await Promise.race([dl, page.waitForSelector('dialog.pc-dialog', { timeout: 15000 }).then(async () => { await page.click('dialog.pc-dialog button.is-primary'); return dl; })]);
    iges = Array.from(fs.readFileSync(await (await ex).path()));
  } catch (e) { console.log('  (IGES export not reached: ' + e.message.split('\n')[0] + ')'); }
  if (iges) await readerCase('11. IGES', 'again.igs', iges, '[data-mesh-import]', 'new', (rp) => /IGES/i.test(rp.format) && rp.counts.bodies >= 1);
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL exception: ' + (e && e.stack || e)); await shot('mw391-error').catch(() => {}); }
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
