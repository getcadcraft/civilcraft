#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-sw.mjs — 0.12 ORS4.17 (log docs/0.12-sessions/ors4-sw.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel alone).
 * Made-up files (sldprt-fixtures.mjs) and, where they are on this machine, real public sample files (never committed).
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-sw.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as FX from './sldprt-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/ors4-sw/browser');
const SAMPLES = path.join(REPO, 'tmp/ors4-sw/samples');
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const file = (name, bytes) => { const f = path.join(TMP, name); fs.writeFileSync(f, bytes); return f; };
  // this Chromium opens files with the File System Access picker, which a test cannot drive: without it the app uses its file input
  const fresh = async () => { await h.open(); await pc(() => window.partcraft.built()); await pc(() => { window.showOpenFilePicker = undefined; }); };
  const report = () => page.waitForSelector('dialog [data-sw-report]', { timeout: 150000 });
  const dialog = () => page.textContent('dialog.pc-dialog');
  const choose = async (key) => { await page.click(`dialog.pc-dialog button[data-key="${key}"]`); await page.waitForSelector('dialog.pc-dialog', { state: 'detached' }); await pc(() => window.partcraft.built()); };
  const model = () => pc(() => { const w = window.partcraft; return { name: w.part.name, types: w.part.features.map((f) => f.type), volume: w.regen.stats?.volume ?? 0, bbox: w.regen.stats?.bbox, bad: [...w.regen.results.values()].filter((r) => r.status !== 'ok').length }; });
  const pickParts = async (paths) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 20000 }), page.click('dialog.pc-dialog button[data-key="files"]')]);
    const accept = await chooser.element().getAttribute('accept') || '';
    await chooser.setFiles(paths);
    await page.waitForFunction(() => document.querySelector('dialog [data-sw-report]') && !document.querySelector('dialog [data-sw="missing"]'), null, { timeout: 150000 });
    return { accept, multiple: chooser.isMultiple() };
  };

  console.log('\n== ORS4.17 a part through File > Open');
  await fresh();
  const boxFile = file('box.SLDPRT', FX.box());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), page.click('.pc-tools [data-cmd="open"]')]);
  const accept = await chooser.element().getAttribute('accept') || '';
  ok(/sldprt/i.test(accept) && /sldasm/i.test(accept), 'File > Open offers .sldprt and .sldasm files');
  await chooser.setFiles(boxFile);
  await report();
  let text = await dialog();
  ok(/Open box\.SLDPRT/.test(text) && /Body 1: 6 faces/.test(text) && /nothing here is exact/.test(text), 'the report opens first, names the body and says nothing is exact');
  ok(/Feature list in the file/.test(text) && /for reference only/.test(text) && /Fillet1 \(Fillet\): D1 = R0\.4/.test(text), 'the feature list shows, labeled as a list only');
  await shot('ors4-sw-report');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-sw-save]')]);
  const saved = path.join(TMP, 'report.txt'); await dl.saveAs(saved);
  ok(/Body 1: 6 faces/.test(fs.readFileSync(saved, 'utf8')) && /Fillet1/.test(fs.readFileSync(saved, 'utf8')), 'the report saves as text');
  await choose('open');
  let m = await model();
  ok(m.name === 'box' && m.types.join() === 'import' && m.bad === 0 && Math.abs(m.volume - 6000) < 1e-3, `the part builds on the page: volume ${m.volume.toFixed(3)} mm3 of 6000`);
  ok(m.bbox && Math.abs(m.bbox.max[0] - m.bbox.min[0] - 10) < 1e-4 && Math.abs(m.bbox.max[1] - m.bbox.min[1] - 20) < 1e-4, '10 wide and 20 high: Y stays up');

  console.log('\n== ORS4.17 an assembly, its part files chosen from the report');
  await fresh();
  const I = [1, 0, 0], J = [0, 1, 0], Z = [0, 0, 1];
  const asmFile = file('top.SLDASM', FX.assembly([
    { name: 'box', n: 1, file: 'box.SLDPRT', m: FX.placement(I, J, Z, [0, 0, 0]) },
    { name: 'box', n: 2, file: 'box.SLDPRT', m: FX.placement(J, [-1, 0, 0], Z, [0.1, 0, 0]) },
    { name: 'pin', n: 1, file: 'pin.SLDPRT', m: FX.placement(I, J, Z, [0, 0.2, 0]) },
  ]));
  const pinFile = file('pin.SLDPRT', FX.cylinder());
  await page.setInputFiles('[data-file]', asmFile);
  await report();
  text = await dialog();
  ok(/Files still needed/.test(text) && /box\.SLDPRT/.test(text) && /pin\.SLDPRT/.test(text) && (await page.$$('dialog.pc-dialog button[data-key="open"]')).length === 0, 'it names the part files it needs and offers nothing to open without them');
  await shot('ors4-sw-asm-missing');
  const picked = await pickParts([boxFile, pinFile]);
  ok(picked.multiple && /sldprt/i.test(picked.accept), 'the part files are chosen all at once');
  text = await dialog();
  ok(/3 of 3 components are placed/.test(text) && /Mates do not come in/.test(text), 'the report is made again with the parts');
  await choose('open');
  let a = await pc(() => { const w = window.partcraft; return { mode: w.mode, parts: Object.keys(w.asm?.parts || {}).length, inst: w.asm?.instances.map((i) => ({ name: i.name, place: i.place })), joints: w.asm?.joints.length }; });
  ok(a.parts === 2 && a.inst?.length === 3 && a.joints === 0 && Math.abs(a.inst[1].place[12] - 100) < 1e-6 && Math.abs(a.inst[1].place[1] - 1) < 1e-9, `an assembly of 2 parts placed 3 times, the second turned and moved 100 mm (${a.inst?.map((i) => i.name).join(', ')})`);
  await shot('ors4-sw-asm-open');

  console.log('\n== ORS4.17 dropping a file, Cancel, and files that cannot be read');
  await fresh();
  const dt = await page.evaluateHandle((b64) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dropped.sldprt')); return d; }, Buffer.from(FX.cylinder()).toString('base64'));
  await page.dispatchEvent('[data-stage]', 'drop', { dataTransfer: dt });
  await report();
  ok(/Open dropped\.sldprt/.test(await dialog()), 'a dropped .sldprt opens the same report');
  await choose('cancel');
  ok((await pc(() => window.partcraft.part.features.length)) === 0, 'Cancel leaves the open part as it was');
  await page.setInputFiles('[data-file]', file('broken.sldprt', Buffer.from('this is not a model, only words '.repeat(20))));
  await page.waitForSelector('dialog.pc-dialog', { timeout: 30000 });
  ok(/not a part or assembly file that PartCraft can read/.test(await dialog()), 'a file of words is refused in words');
  await choose('cancel');
  const cut = FX.box();
  await page.setInputFiles('[data-file]', file('cut.sldprt', cut.subarray(0, Math.floor(cut.length * 0.6))));
  await page.waitForSelector('dialog.pc-dialog', { timeout: 30000 });
  text = await dialog();
  ok(/Cannot open|can not|could not|not a part|no boundary data|damaged/i.test(text) && (await page.$$('dialog.pc-dialog button[data-key="open"]')).length === 0, 'a cut-off file is refused in words');
  await choose('cancel');

  console.log('\n== ORS4.17 real files');
  if (!fs.existsSync(SAMPLES)) console.log('  skip no real samples on this machine');
  else {
    // volumes from an independent STEP reader (test only) of the STEP file shipped beside each part
    for (const [rel, want, slug] of [
      ['yann-ygn__solidworks-parts/DIN6798A__M8.sldprt', 96.2, 'washer'],
      ['yann-ygn__solidworks-parts/Footswitches__SPST.SLDPRT', 2485.9, 'switch'],
      ['hineybush__CherryMX/SLDPRT__r4__r4_100.SLDPRT', 882.5, 'keycap'],
    ]) {
      const src = path.join(SAMPLES, rel);
      if (!fs.existsSync(src)) { console.log('  skip ' + slug); continue; }
      await fresh();
      const t0 = Date.now();
      await page.setInputFiles('[data-file]', src);
      await report();
      await shot('ors4-sw-real-' + slug);
      await choose('open');
      const r = await model();
      const total = await pc(() => { const w = window.partcraft; return w.part.features.length; });
      // bodies that touch join in one part, which takes the overlap out of the sum: within 2 %
      ok(r.bad === 0 && Math.abs(r.volume - want) < 0.02 * want, `${slug}: ${total} bodies, all build, volume ${r.volume.toFixed(1)} mm3 (STEP ${want}), ${Date.now() - t0} ms`);
      await pc(() => window.partcraft.view.fit());
      await shot('ors4-sw-real-' + slug + '-model');
    }
    const dir = path.join(SAMPLES, 'joshmapili__Engine-Design-Parts-and-Assembly-Using-SolidWorks');
    const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const top = names.find((n) => /EngineFinalAssembly\.SLDASM$/i.test(n));
    if (!top) console.log('  skip no real assembly');
    else {
      // the manifest keeps each file under its repository path: the chooser needs them under their own names
      const own = path.join(TMP, 'engine');
      fs.mkdirSync(own, { recursive: true });
      const parts = names.filter((n) => /\.sld(prt|asm)$/i.test(n) && n !== top).map((n) => { const to = path.join(own, n.split('__').at(-1)); fs.copyFileSync(path.join(dir, n), to); return to; });
      await fresh();
      const t0 = Date.now();
      await page.setInputFiles('[data-file]', path.join(dir, top));
      await report();
      await pickParts(parts);
      text = await dialog();
      await shot('ors4-sw-real-engine-report');
      await choose('open');
      a = await pc(() => ({ inst: window.partcraft.asm?.instances.length, parts: Object.keys(window.partcraft.asm?.parts || {}).length }));
      ok(a.inst === 15 && /15 of 15 components are placed/.test(text), `a real engine assembly: ${a.parts} parts, ${a.inst} placed, ${Date.now() - t0} ms`);
      await page.waitForTimeout(2500);
      await pc(() => window.partcraft.view.fit());
      await shot('ors4-sw-real-engine');
    }
  }
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-sw/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
