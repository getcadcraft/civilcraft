#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-autocad-strict.mjs — sg-2166 in the lab, as the reporter did it: a new drawing in /lab/cadcraft (a layer, a line, a circle,
 * a text, a dimension) saved through Save as in every DWG version and as DXF R12 and DXF 2000, and BimCraft's plan (/lab/bimcraft,
 * fixtures/bimcraft/small-house.ifc) saved through "Save as DWG or DXF" in all seven formats. Every downloaded file is checked by
 * our structure validators (tools/dwg-test/structure.mjs, dxf-structure.mjs) and, when it is set up, the ODA File Converter with its
 * audit (DWG → DXF, DXF → DWG; a .err file = a problem). It does not open AutoCAD (there is none here).
 *
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/dwg-test/browser-autocad-strict.mjs [--keep <dir>] [--shots <dir>]
 * Run as root (the lab session is minted for the test admin and disabled again).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { openLab, REPO } from '../bimcraft-test/bk-page.mjs';
import { validate } from './structure.mjs';
import { validateDxf } from './dxf-structure.mjs';

const ki = process.argv.indexOf('--keep');
const TMP = ki > 0 ? process.argv[ki + 1] : fs.mkdtempSync(path.join(os.tmpdir(), 'sg2166-'));
fs.mkdirSync(TMP, { recursive: true });
const t0 = Date.now();
const files = [];
let total = 0;

function checkFile(ok, label, file) {
  const bytes = fs.readFileSync(file);
  const head = bytes.subarray(0, 6).toString('latin1');
  if (/^AC10/.test(head)) {
    const res = validate(new Uint8Array(bytes));
    ok(!res.problems.length, `${label}: ${path.basename(file)} (${head}) has no structural problems`, res.problems.slice(0, 4).join(' | '));
  } else {
    const text = bytes.toString('latin1');
    const ver = /\$ACADVER\r?\n\s*1\r?\n(AC\d+)/.exec(text)?.[1] || '?';
    if (ver === 'AC1015') { const res = validateDxf(text); ok(!res.problems.length, `${label}: ${path.basename(file)} (DXF ${ver}) has no structural problems`, res.problems.slice(0, 4).join(' | ')); }
    else ok(ver === 'AC1009' && /\n\s*0\r?\nEOF/.test(text), `${label}: ${path.basename(file)} is a whole R12 DXF`, ver);
  }
  files.push(file);
}

// ---------------------------------------------------------------- CadCraft
{
  const L = await openLab({ tag: 'sg2166cad', url: '/lab/cadcraft?space=paper' });
  const { page, ok } = L;
  try {
    await page.waitForFunction(() => !!window.cadcraft);
    await page.evaluate(() => { try { localStorage.removeItem('cadcraft.saveFormat'); localStorage.removeItem('cadcraft.dwgVersion'); } catch (e) { /* none */ } });
    const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(150); };
    const download = async (action, name) => {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), action()]);
      const p = path.join(TMP, name);
      await dl.saveAs(p);
      return { name: dl.suggestedFilename(), path: p };
    };
    // the drawing: what the reporter's had (a layer, a line, a circle, a text, a dimension)
    await page.evaluate(() => {
      const { doc } = window.cadcraft;
      doc.addLayer({ name: 'Walls', color: 1 });
      doc.change('sg-2166', () => {
        doc.add({ type: 'line', layer: 'Walls', x1: 0, y1: 0, x2: 100, y2: 0 });
        doc.add({ type: 'circle', layer: '0', cx: 50, cy: 50, r: 20 });
        doc.add({ type: 'text', layer: '0', x: 0, y: 80, h: 5, rot: 0, s: 'Hello', ha: 'left', va: 'baseline' });
        doc.add({ type: 'dim', layer: 'Walls', kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, loc: { x: 50, y: -15 }, rot: 0, text: '' });
      });
    });
    ok((await page.evaluate(() => window.cadcraft.doc.model.size)) === 4, 'CadCraft: a new drawing with a line, a circle, a text and a dimension on two layers');
    await typeCmd('SAVEAS');
    await page.waitForSelector('dialog[open] input[name="cc-format"]');
    const formats = await page.$$eval('dialog[open] input[name="cc-format"]', (xs) => xs.map((x) => x.value));
    const versions = await page.$$eval('dialog[open] select[data-dwg-version] option', (xs) => xs.map((x) => x.value));
    ok(formats.includes('dwg') && formats.includes('dxf2000') && versions.length === 6, 'Save as offers ' + formats.join(', ') + '; DWG ' + versions.join(', '));
    await page.keyboard.press('Escape');
    for (const v of versions) {
      await typeCmd('SAVEAS');
      await page.waitForSelector('dialog[open] input[name="cc-format"]');
      await page.check('dialog[open] input[value="dwg"]');
      await page.selectOption('dialog[open] select[data-dwg-version]', v);
      const f = await download(() => page.click('dialog[open] button[data-key="ok"]'), `cadcraft-${v}.dwg`);
      checkFile(ok, 'CadCraft Save as DWG ' + v, f.path);
    }
    for (const fmt of formats.filter((x) => x === 'dxf' || x === 'dxf2000')) {
      await typeCmd('SAVEAS');
      await page.waitForSelector('dialog[open] input[name="cc-format"]');
      await page.check(`dialog[open] input[value="${fmt}"]`);
      const f = await download(() => page.click('dialog[open] button[data-key="ok"]'), `cadcraft-${fmt}.dxf`);
      checkFile(ok, 'CadCraft Save as ' + (fmt === 'dxf' ? 'DXF R12' : 'DXF 2000'), f.path);
    }
    await L.shot('sg2166-cadcraft');
  } catch (e) { ok(false, 'CadCraft ran to the end', e.stack || e); }
  total += L.done();
  await L.close();
}

// ---------------------------------------------------------------- BimCraft
{
  const L = await openLab({ tag: 'sg2166bim', units: 'mm', viewport: { width: 1600, height: 1100 } });
  const { page, ok } = L;
  try {
    await page.setInputFiles('[data-file]', path.join(REPO, 'fixtures/bimcraft/small-house.ifc'));
    await L.waitStatus(/^Opened /, 120000);
    if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
    await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 0, null, { timeout: 120000 });
    await L.settled();
    await page.click('[data-model-cad]');
    await page.waitForSelector('dialog[data-cad-dlg][open]');
    const fmts = await page.$$eval('[data-cad-format] option', (o) => o.map((x) => x.value));
    await page.click('[data-cad-cancel]');
    ok(fmts.length === 7, 'BimCraft: the export dialog offers ' + fmts.join(', '));
    for (const k of fmts) {
      await page.click('[data-model-cad]');
      await page.waitForSelector('dialog[data-cad-dlg][open]');
      await page.selectOption('[data-cad-format]', k);
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-cad-save]')]);
      const p = path.join(TMP, `bimcraft-${k}.${/\.dxf$/i.test(dl.suggestedFilename()) ? 'dxf' : 'dwg'}`);
      await dl.saveAs(p);
      checkFile(ok, 'BimCraft plan as ' + k, p);
    }
    await L.shot('sg2166-bimcraft');
  } catch (e) { ok(false, 'BimCraft ran to the end', e.stack || e); }
  total += L.done();
  await L.close();
}

// ---------------------------------------------------------------- the ODA File Converter (audit on), when it is set up: an allowed outside reader
{
  const oda = path.join(REPO, 'tools/civilcraft-test/venv/dwg-readers/oda/AppRun');
  let xvfb = null;
  try { xvfb = execFileSync('sh', ['-c', 'command -v xvfb-run'], { encoding: 'utf8' }).trim(); } catch (e) { /* none */ }
  if (fs.existsSync(oda) && xvfb) {
    const out = path.join(TMP, 'oda'); fs.mkdirSync(out, { recursive: true });
    spawnSync(xvfb, ['-a', oda, TMP, out, 'ACAD2018', 'DXF', '0', '1', '*.dwg'], { timeout: 600000 });
    spawnSync(xvfb, ['-a', oda, TMP, out, 'ACAD2018', 'DWG', '0', '1', '*.dxf'], { timeout: 600000 });
    const errs = fs.readdirSync(out).filter((f) => f.endsWith('.err'));
    const made = fs.readdirSync(out).filter((f) => !f.endsWith('.err')).length;
    const n = files.length;
    console.log(`\n== ODA File Converter (audit on): ${made} of ${n} files converted`);
    if (errs.length) for (const e of errs) console.log('  FAIL ' + e + ': ' + fs.readFileSync(path.join(out, e), 'utf8').trim().split('\n').slice(0, 3).join(' | '));
    else console.log('  ok   no file needed recovering or failed to open');
    if (errs.length || made !== n) total = total || 1;
  } else console.log('\n== ODA File Converter: not set up here, skipped');
}
console.log(`\n${files.length} files in ${TMP}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (ki < 0) fs.rmSync(TMP, { recursive: true, force: true });
process.exit(total ? 1 : 0);
