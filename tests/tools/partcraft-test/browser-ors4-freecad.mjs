#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-freecad.mjs — 0.12 ORS4.5 (log docs/0.12-sessions/ors4-freecad.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel alone).
 * Hand-made documents (fcstd-fixtures.mjs) and, where they are on this machine, real files from the parts library.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-freecad.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as FX from './fcstd-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/ors4-freecad/browser');
const SAMPLES = path.join(REPO, 'tmp/ors4-freecad/samples');
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const file = (name, bytes) => { const f = path.join(TMP, name); fs.writeFileSync(f, bytes); return f; };
  const fresh = async () => { await h.open(); await pc(() => window.partcraft.built()); };
  const report = () => page.waitForSelector('dialog [data-fcstd-report]', { timeout: 90000 });
  const dialog = () => page.textContent('dialog.pc-dialog');
  const choose = async (key) => { await page.click(`dialog.pc-dialog button[data-key="${key}"]`); await page.waitForSelector('dialog.pc-dialog', { state: 'detached' }); await pc(() => window.partcraft.built()); };
  const model = () => pc(() => { const w = window.partcraft; return { name: w.part.name, types: w.part.features.map((f) => f.type), names: w.part.features.map((f) => f.name), volume: w.regen.stats?.volume ?? 0, genus: w.regen.stats?.genus, bbox: w.regen.stats?.bbox, bad: [...w.regen.results.values()].filter((r) => r.status !== 'ok').length }; });
  const plate = 40 * 30 * 8 - Math.PI * 25 * 8;

  console.log('\n== ORS4.5 through File > Open');
  await fresh();
  const good = file('plate.FCStd', FX.plateDocument());
  // this Chromium opens files with the File System Access picker, which a test cannot drive: without it the app uses its file input
  await pc(() => { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined; });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), page.click('.pc-tools [data-cmd="open"]')]);
  ok(/fcstd/i.test(await chooser.element().getAttribute('accept') || ''), 'File > Open offers .fcstd files');
  await chooser.setFiles(good);
  await report();
  let text = await dialog();
  ok(/Open plate\.FCStd/.test(text) && /feature history you can edit/.test(text) && /nothing here is exact/.test(text), 'the report opens first and says what the result is');
  ok(/Plate: editable history, 2 steps \(Pad, Pocket\)/.test(text), 'it names the steps that came as a history');
  ok(/Sketches brought in: 2 of 2/.test(text) && /Spreadsheets, not brought in: 1/.test(text), 'sketches and what did not come are listed');
  await shot('ors4-fcstd-report');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fcstd-save]')]);
  const saved = path.join(TMP, 'report.txt'); await dl.saveAs(saved);
  ok(/Did not come|Good to know/.test(fs.readFileSync(saved, 'utf8')) && /Pad, Pocket/.test(fs.readFileSync(saved, 'utf8')), 'the report saves as text');
  await choose('open');
  let m = await model();
  ok(m.types.join() === 'sketch,extrude,sketch,extrude' && m.names.join() === 'Outline,Pad,Hole sketch,Pocket' && m.bad === 0, `the history is in the tree and builds: ${m.names.join(', ')}`);
  ok(Math.abs(m.volume - plate) < 2e-3 * plate && m.genus === 1, `volume ${m.volume.toFixed(2)} (true ${plate.toFixed(2)}), one hole`);
  const tree = await page.textContent('body');
  ok(/Hole sketch/.test(tree) && /Pocket/.test(tree), 'the names show in the feature tree');
  // edit the history on the page: the pad twice as thick
  await pc(async () => { const w = window.partcraft; w.commit('thicker', () => { w.part.features[1].depth = 16; w.part.features[2].plane = { kind: 'fixed', o: [0, 0, 0], n: [...(w.part.features[2].plane.n || [0, 1, 0])] }; }); await w.built(); });
  const taller = await model();
  ok(taller.bbox && Math.abs((taller.bbox.max[1] - taller.bbox.min[1]) - 16) < 1e-3, 'a feature edit rebuilds the opened part');
  await shot('ors4-fcstd-history');

  console.log('\n== ORS4.5 saved shapes, by choice and when the history does not match');
  await fresh();
  await page.setInputFiles('[data-file]', good);
  await report();
  await page.click('dialog.pc-dialog button[data-key="shapes"]');
  await page.waitForSelector('dialog [data-fcstd-report="shapes"]', { timeout: 60000 });
  ok(/You asked for saved shapes only/.test(await dialog()), '"Saved shapes only" makes the report again without a history');
  await choose('open');
  m = await model();
  ok(m.types.join() === 'import,sketch,sketch' && m.bad === 0 && Math.abs(m.volume - plate) < 2e-3 * plate && m.genus === 1, `the stored shape and both sketches (${m.types.join()}, volume ${m.volume.toFixed(1)})`);
  await fresh();
  await page.setInputFiles('[data-file]', file('differs.FCStd', FX.plateDocument({ wrongPocket: true })));
  await report();
  text = await dialog();
  ok(/saved shape only/.test(text) && /history stops matching at "Pocket"/.test(text) && /same volume/.test(text), 'a history that does not match says which step and why');
  ok((await page.$$('dialog.pc-dialog button[data-key="shapes"]')).length === 0, 'and offers no history');
  await shot('ors4-fcstd-differs');
  await page.click('dialog.pc-dialog button[data-key="cancel"]');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
  ok((await pc(() => window.partcraft.part.features.length)) === 0, 'Cancel leaves the open part as it was');

  console.log('\n== ORS4.5 dropping a file, and a file that cannot be read');
  await fresh();
  const dt = await page.evaluateHandle((b64) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dropped.FCStd')); return d; }, Buffer.from(FX.plateDocument()).toString('base64'));
  await page.dispatchEvent('[data-stage]', 'drop', { dataTransfer: dt });
  await report();
  ok(/Open dropped\.FCStd/.test(await dialog()), 'a dropped .FCStd opens the same report');
  await page.click('dialog.pc-dialog button[data-key="cancel"]');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
  await page.setInputFiles('[data-file]', file('broken.FCStd', Buffer.from('this is not a zip archive at all, only words')));
  await page.waitForSelector('dialog.pc-dialog', { timeout: 30000 });
  ok(/not a zip archive/.test(await dialog()), 'a broken file is refused in words');
  await page.click('dialog.pc-dialog button[data-key="cancel"]');

  console.log('\n== ORS4.5 real files');
  if (!fs.existsSync(SAMPLES)) console.log('  skip no real samples on this machine');
  else {
    for (const [name, want] of [['s009.FCStd', 'history'], ['s004.FCStd', 'shapes'], ['s021.FCStd', 'shapes']]) {
      const src = path.join(SAMPLES, name);
      if (!fs.existsSync(src)) { console.log('  skip ' + name); continue; }
      await fresh();
      const t0 = Date.now();
      await page.setInputFiles('[data-file]', src);
      await report();
      const kind = await page.getAttribute('dialog [data-fcstd-report]', 'data-fcstd-report');
      const body = await dialog();
      await shot('ors4-fcstd-real-' + name.replace(/\W/g, ''));
      await choose('open');
      const r = await model();
      ok(kind === want && r.bad === 0 && r.volume > 0, `${name}: ${kind}, ${r.types.length} features, all build, volume ${r.volume.toFixed(0)} mm³, ${Date.now() - t0} ms`);
      if (want === 'shapes') ok(/saved shape only/.test(body), name + ': the report says the body is its saved shape, and why');
      await page.evaluate(() => window.partcraft.view.fit());
      await shot('ors4-fcstd-real-' + name.replace(/\W/g, '') + '-model');
    }
  }
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-freecad/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
