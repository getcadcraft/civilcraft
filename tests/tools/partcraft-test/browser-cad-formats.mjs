#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: fixtures/convert-wire-13
/**
 * browser-cad-formats.mjs — MW.949 in the real /lab/partcraft page: a real part file of each of seven CAD formats opens and shows
 * its body at the right size, the Open report names format, version and support level, a file cut short is refused in words.
 * The Inventor, Fusion, CATIA and Alibre files are in fixtures/convert-wire-13 (public). The Creo, NX and Solid Edge parts are public
 * files kept on the workstation: put creo.prt, nx.prt, se.par, creo-open.prt and planter.f3d in a folder and name it with --samples.
 * A format whose file is not there is SKIPPED and said so.
 *   tools/gpu-remote/run.sh --session <name> --lab --with tmp/mw949-samples -- tools/partcraft-test/browser-cad-formats.mjs --samples tmp/mw949-samples [--shots tmp/shots]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const SHOTS = arg('--shots'), SAMPLES = arg('--samples');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const FIX = path.join(REPO, 'fixtures/convert-wire-13');
const sample = (n) => (SAMPLES ? path.resolve(REPO, SAMPLES, n) : '');
let pass = 0, fail = 0, skip = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };

// size: the file's volume in mm3 (the conversion engine's own measurement, or its solids read under Node), and its longest side
const CASES = [
  { id: 'inventor', file: path.join(FIX, 'INV_nist_ctc_01_asme1_2021.ipt'), format: 'Inventor', version: '2021', level: 'names', tested: 'early', vol: 14642820, long: 800 },
  { id: 'f3d', file: path.join(FIX, 'region_B.f3d'), format: 'Fusion design', version: '(version not stated)', level: 'colors', tested: 'good', vol: 80 },
  { id: 'catia', file: path.join(FIX, 'nist_ftc_07_asme1_rd_ct5290_ra.CATPart'), format: 'CATIA V5 part', version: 'V5R29SP3', level: 'bodies', tested: 'early', vol: 1726297, missing: true },
  { id: 'creo', file: sample('creo.prt'), format: 'Creo part', version: '10.0', level: 'bodies', tested: 'early', vol: 14642818, long: 800 },
  { id: 'nx', file: sample('nx.prt'), format: 'NX part', version: null, level: 'bodies', tested: 'early', vol: 331889, long: 485.4448 },
  { id: 'solidedge', file: sample('se.par'), format: 'Solid Edge', version: '', level: 'bodies', tested: 'partial', vol: 82639, long: 150 },
  { id: 'alibre', file: path.join(FIX, 'box.AD_PRT'), format: 'Alibre part', version: '28.1.1.28227', level: 'bodies', tested: 'early', vol: 6000, long: 30 },
];
const WORD = { bodies: 'Bodies only', names: 'Bodies with names', colors: 'Bodies with colors' };

const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const problems = [];
const page = await ctx.newPage();
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const fresh = async () => {
  await page.goto('https://getcadcraft.com/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.partcraft, null, { timeout: 90000 });
  await page.waitForTimeout(600);
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  if (await page.evaluate(() => window.partcraft.part.features.length > 0)) { await page.evaluate(() => { window.partcraft.run('file.new'); }); await page.waitForTimeout(800); if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]'); }
};
const dialogText = async () => (await page.textContent('dialog.pc-dialog')).replace(/\s+/g, ' ');

try {
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  await fresh();
  console.log(await machine(page));
  for (const c of CASES) {
    console.log('== ' + c.id + ' ' + path.basename(c.file || ''));
    if (!c.file || !fs.existsSync(c.file)) { skip++; console.log('  SKIP no file for ' + c.id); continue; }
    try {
      await fresh();
      await page.setInputFiles('[data-file]', c.file);
      await page.waitForSelector('[data-mesh-import], dialog.pc-dialog', { timeout: 180000 });
      const box = await dialogText();
      ok(await page.getAttribute('[data-mesh-closed]', 'data-mesh-closed') === '1', `${c.id}: the import box opens and the solids close`, box.slice(0, 300));
      ok(box.includes(`Support level for ${c.format} files: ${WORD[c.level]}`), `${c.id}: the import box names the support level`);
      await page.click('dialog.pc-dialog button[data-key="new"]');
      await page.waitForFunction(() => window.partcraft.part.features.length === 1 && window.partcraft.part.openReport && !window.partcraft.inflight, null, { timeout: 90000 });
      await page.waitForTimeout(1500);
      const s = await page.evaluate(() => { const p = window.partcraft; return { vol: p.regen.stats.volume, rep: p.part.openReport, status: p.regen.results.get(p.part.features[0].id).status }; });
      const long = s.rep.check.box ? Math.max(...s.rep.check.box) : 0;
      console.log(`       volume ${s.vol.toFixed(1)} mm3, box ${(s.rep.check.box || []).map((v) => v.toFixed(1)).join(' x ')}, version "${s.rep.version}", ${s.rep.items.filter((i) => i.level === 'warning').length} warnings`);
      ok(s.status === 'ok' && s.vol > 0 && (!c.vol || Math.abs(s.vol / c.vol - 1) < 0.005), `${c.id}: the body is there at the right size (${s.vol.toFixed(1)} mm3${c.vol ? ', expected ' + c.vol : ''})`);
      if (c.long) ok(Math.abs(long / c.long - 1) < 0.005, `${c.id}: longest side ${long.toFixed(2)} mm, expected ${c.long}`);
      ok(s.rep.format === c.format && s.rep.level === c.level && s.rep.tested === c.tested && (c.version === '' ? /^\d{3}\./.test(s.rep.version) : c.version === null ? /^\d{4}\.\d+/.test(s.rep.version) : s.rep.version === c.version), `${c.id}: report: format ${s.rep.format}, version ${s.rep.version}, level ${s.rep.level}`);
      if (c.missing) ok(s.rep.items.some((i) => i.level === 'warning' && /could be shown as solids/.test(i.text)), `${c.id}: the report warns that some bodies are missing`);
      if (!(await page.locator('[data-open-report]').count())) await page.evaluate(() => { window.partcraft.run('open-report'); });
      await page.waitForSelector('[data-open-report]', { timeout: 15000 });
      const shown = (await page.textContent('[data-open-report]')).replace(/\s+/g, ' ');
      ok(shown.includes(c.format) && shown.includes('Support level: ' + WORD[c.level]) && shown.includes(s.rep.version), `${c.id}: the Open report window shows format, version and level`, shown.slice(0, 250));
      ok(!/openreport\.|open\.(level|tested)\./.test(shown), `${c.id}: no raw language key in the window`);
      await shot('mw949-' + c.id);
    } catch (e) { ok(false, c.id + ': ' + e.message.split('\n')[0]); await shot('mw949-' + c.id + '-fail'); }
  }

  console.log('== a file dropped on the window');
  await fresh();
  await page.evaluate((bytes) => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(bytes)], 'dropped.AD_PRT'));
    for (const type of ['dragenter', 'dragover', 'drop']) document.querySelector('canvas').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, Array.from(fs.readFileSync(path.join(FIX, 'box.AD_PRT'))));
  const dropped = await page.waitForSelector('[data-mesh-import]', { timeout: 120000 }).then(() => true, () => false);
  ok(dropped, 'drag and drop: the import box opens');

  console.log('== cut files are refused');
  for (const c of CASES.filter((x) => x.id !== 'f3d2' && x.file && fs.existsSync(x.file))) {
    try {
      await fresh();
      const whole = fs.readFileSync(c.file);
      await page.setInputFiles('[data-file]', { name: 'cut-' + path.basename(c.file), mimeType: 'application/octet-stream', buffer: whole.subarray(0, Math.floor(whole.length * 0.6)) });
      await page.waitForSelector('dialog.pc-dialog', { timeout: 150000 });
      const t = await dialogText();
      ok(/Cannot open cut-/.test(t) && (c.id === 'nx' ? /could not open this file/.test(t) : /is cut short/.test(t)) && (await page.evaluate(() => window.partcraft.part.features.length)) === 0, `${c.id}: refused, nothing added`, t.slice(0, 220));
      if (c.id === 'inventor') await shot('mw949-cut');
    } catch (e) { ok(false, c.id + ' cut: ' + e.message.split('\n')[0]); }
  }
  if (sample('creo-open.prt') && fs.existsSync(sample('creo-open.prt'))) {
    console.log('== a Creo part that gives only open surfaces');
    await fresh();
    await page.setInputFiles('[data-file]', sample('creo-open.prt'));
    await page.waitForSelector('dialog.pc-dialog', { timeout: 150000 });
    const t = await dialogText();
    ok(/Cannot open/.test(t) && /nothing in it can be shown as a solid body/.test(t), 'refused in words', t.slice(0, 250));
  }
  // real files whose solids do not close: not opened as a body, and the Open report still says format, version and level
  for (const [file, format, version] of [['planter.f3d', 'Fusion design', 'manifest 3.2.0.0'], ['nx-open.prt', 'NX part', '1980.1700']]) {
    if (!sample(file) || !fs.existsSync(sample(file))) continue;
    console.log('== not closed: ' + file);
    await fresh();
    await page.setInputFiles('[data-file]', sample(file));
    await page.waitForSelector('[data-mesh-closed]', { timeout: 150000 });
    ok(await page.getAttribute('[data-mesh-closed]', 'data-mesh-closed') === '0', file + ': the import box says it does not close');
    await page.click('dialog.pc-dialog button[data-key="cancel"]');
    await page.waitForSelector('[data-open-report]', { timeout: 30000 });
    const shown = (await page.textContent('[data-open-report]')).replace(/\s+/g, ' ');
    ok(shown.includes(format) && shown.includes(version) && /Support level: Bodies (only|with colors)\. Testing: (Good|Early)/.test(shown) && /open edge|shared by more than two/.test(shown), file + ': the report names format, version, level and what is wrong', shown.slice(0, 300));
    await shot('mw949-open-' + file.split('.')[0]);
  }
  const bad = problems.filter((p) => !/\b429\b/.test(p));
  ok(!bad.length, 'no console errors', bad.slice(0, 5).join(' | '));
} catch (e) { ok(false, 'stopped: ' + e.message); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
