#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-sc.mjs — 0.12 ORS4.46 (log docs/0.12-sessions/ors4-sc.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel alone).
 * The owner's example design (kept outside the repo, never committed) through File > Open and by drop; where it is not on
 * this machine, the hand-made design (sc-fixtures.mjs) stands in for the same steps.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-sc.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as FX from './sc-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/ors4-sc/browser');
const SAMPLE = path.join(REPO, 'tmp/ors4-sw/samples/first.bin');
fs.mkdirSync(TMP, { recursive: true });

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const limited = [];   // what the site's rate limit turned away, named
  page.on('response', (r) => { if (r.status() === 429) limited.push(r.url().replace(/^https:\/\/[^/]+/, '')); });
  const fresh = async () => { await h.open(); await pc(() => window.partcraft.built()); };
  const report = (to = 240000) => page.waitForSelector('dialog [data-sc-report]', { timeout: to });
  const attr = (a) => page.getAttribute('dialog [data-sc-report]', a);
  const dialog = () => page.textContent('dialog.pc-dialog');
  const press = async (key) => { await page.click(`dialog.pc-dialog button[data-key="${key}"]`); await page.waitForSelector('dialog.pc-dialog', { state: 'detached', timeout: 120000 }); };
  const rocket = path.join(TMP, 'Realistic-Rocket-Engine.sc');
  if (!fs.existsSync(SAMPLE)) { console.log('  skip the owner example is not on this machine'); return; }
  fs.copyFileSync(SAMPLE, rocket);

  console.log('\n== ORS4.46 the owner example through the Open button');
  await fresh();
  // the picker the Open button asks the browser for: its types must offer both extensions
  const types = await pc(async () => {
    let seen = null;
    const real = window.showOpenFilePicker;
    window.showOpenFilePicker = async (o) => { seen = o; throw new DOMException('cancelled', 'AbortError'); };
    document.querySelector('.pc-tools [data-cmd="open"]').click();
    await new Promise((r) => setTimeout(r, 800));
    window.showOpenFilePicker = real;
    return JSON.stringify(seen);
  });
  ok(/"\.sc"/.test(types) && /"\.solidcraft"/.test(types), "the Open button's picker offers .sc and .solidcraft: " + types.slice(0, 200));
  // this Chromium's File System Access picker cannot be driven by a test: without it the app uses its file input
  await pc(() => { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined; });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), page.click('.pc-tools [data-cmd="open"]')]);
  const accept = await chooser.element().getAttribute('accept') || '';
  ok(accept.split(',').includes('.sc') && accept.split(',').includes('.solidcraft'), "the file input's accept list has .sc and .solidcraft: " + accept);
  const t0 = Date.now();
  await chooser.setFiles(rocket);
  await report();
  const wall = (Date.now() - t0) / 1000;
  const n = { read: +(await attr('data-sc-read')), compute: +(await attr('data-sc-compute')), draw: +(await attr('data-sc-draw')), bodies: +(await attr('data-sc-bodies')), closed: +(await attr('data-sc-closed')), failed: +(await attr('data-sc-failed')), first: +(await attr('data-sc-first')), all: +(await attr('data-sc-all')), workers: +(await attr('data-sc-workers')), tris: +(await attr('data-sc-triangles')) };
  console.log('  TIMES ' + JSON.stringify({ ...n, wallToReport: wall }) + ' cores ' + await pc(() => navigator.hardwareConcurrency));
  ok(n.workers >= 2 && n.compute > 0, `the bodies were made on ${n.workers} background workers (${n.compute} s of work among them)`);
  ok(n.bodies === 206 && n.closed === 206 && n.failed === 0, `206 bodies, all closed, no face failed (${n.closed}/${n.bodies}, ${n.failed})`);
  const text = await dialog();
  ok(/All 206 bodies came/.test(text) && /The triangles are an approximation/.test(text) && /Feature list \(86\)/.test(text), 'the report says what came, how close, and shows the feature list');
  await shot('ors4-sc-report');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-sc-save]')]);
  const saved = path.join(TMP, 'report.txt'); await dl.saveAs(saved);
  ok(/Feature list/.test(fs.readFileSync(saved, 'utf8')) && /Bell_Nozzle \(revolve\)/.test(fs.readFileSync(saved, 'utf8')), 'the report saves as text with the feature list');
  const [sd] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-sc-step]')]);
  const stepFile = path.join(TMP, 'saved.step'); await sd.saveAs(stepFile);
  const step = fs.readFileSync(stepFile, 'latin1');
  ok(/^ISO-10303-21;/.test(step) && (step.match(/MANIFOLD_SOLID_BREP\(/g) || []).length === 206 && (step.match(/ADVANCED_FACE\(/g) || []).length === 649, `Save exact STEP gives 206 solids and 649 faces (${(step.length / 1e6).toFixed(1)} MB)`);
  const t1 = Date.now();
  await press('asm');
  await pc(() => window.partcraft.asmBuilt?.());
  // 2026-11-27: copies of one part fold into a group; open every group to count the parts
  await page.waitForSelector('[data-tree] [data-family]', { timeout: 120000 });
  for (let k = 0; k < 40 && await page.$('[data-tree] [data-family][aria-expanded="false"]'); k++) await page.click('[data-tree] [data-family][aria-expanded="false"]');
  const rows = await page.$$eval('[data-inst]', (r) => r.map((x) => x.textContent));
  ok(rows.length === 206 && /Bell nozzle/.test(rows[0]) && rows.some((x) => /Nozzle cooling tube \(60\)/.test(x)), `the assembly lists ${rows.length} parts by their names (${((Date.now() - t1) / 1000).toFixed(1)} s to make it)`);
  await page.waitForTimeout(1500);
  await shot('ors4-sc-assembly');
  const side = await page.textContent('body');
  ok(/205 parts are not joined to the grounded part/.test(side) && !/Injector flange is not joined/.test(side), 'the unjoined parts are said once, not 205 times');
  await page.click('[data-inst]');
  ok(await page.isVisible('[data-sc-show] input[type="checkbox"]'), 'a part of the assembly has a "Show this part" box');
  await page.click('[data-sc-show] input[type="checkbox"]');
  await page.waitForFunction(() => document.querySelector('[data-inst]').closest('li').classList.contains('is-hidden'), null, { timeout: 30000 });
  ok(true, 'hiding it marks it in the tree');
  await page.click('[data-tree] .pc-asm-row:has([data-inst]) [data-eye]');
  await page.waitForFunction(() => !document.querySelector('[data-inst]').closest('li').classList.contains('is-hidden'), null, { timeout: 30000 });
  ok(await page.isChecked('[data-sc-show] input[type="checkbox"]'), "the row's eye shows it again, and the box agrees");

  console.log('\n== ORS4.46 turning the view: the real shapes stay (frame times supplied by the test: no graphics card here)');
  const canvas = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await pc(() => {
    const v = window.partcraft.view, before = v.onRender;
    v.onRender = () => { before?.(); if (v.moving) v.__seen?.push({ level: v.lodLevelNow, mesh: v.batches.every((b) => b.mesh.visible), proxy: v.batches.some((b) => b.proxy.visible), edges: v.batches.every((b) => b.edges.visible), ratio: v.renderer.getPixelRatio() }); };
  });
  const drag = async (cost, moves) => {
    await pc((c) => { const v = window.partcraft.view; v.frameCostForTest = c; v.moveLevel = 0; v._costs = []; v._warm = 0; v.__seen = []; }, cost);
    const cx = canvas.x + canvas.w * 0.2, cy = canvas.y + canvas.h * 0.5;
    await page.mouse.move(cx, cy); await page.mouse.down();
    for (let k = 1; k <= moves; k++) {
      await page.mouse.move(cx + 6 * k, cy + (k % 5) * 3);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    const seen = await pc(() => window.partcraft.view.__seen.slice());
    await page.mouse.up();
    await page.waitForTimeout(2200);
    const rest = await pc(() => { const v = window.partcraft.view; return { moving: !!v.moving, mesh: v.batches.every((b) => b.mesh.visible), edges: v.batches.every((b) => b.edges.visible), proxy: v.batches.some((b) => b.proxy.visible), ratio: v.renderer.getPixelRatio() }; });
    return { seen, rest, level: Math.max(0, ...seen.map((x) => x.level)) };
  };
  const full = (r) => r.mesh && r.edges && !r.proxy && !r.moving;
  const tris = await pc(() => window.partcraft.view.instTris);
  const quick = await drag(16, 24);
  ok(tris > 300000 && quick.seen.length >= 10 && quick.seen.every((x) => x.mesh && !x.proxy && x.edges && x.level === 0), `a machine that draws in 16 ms: ${quick.seen.length} frames during the drag, every one the real shapes with edges (${tris.toLocaleString('en-US')} triangles)`);
  const slow = await drag(80, 30);
  ok(slow.level === 2 && slow.seen.every((x) => x.mesh && !x.proxy) && !slow.seen[slow.seen.length - 1].edges && full(slow.rest), `80 ms a frame: edge lines, then resolution (${slow.seen[slow.seen.length - 1].ratio}) are given up, never the shapes; full again at rest (level ${slow.level}, ${slow.seen.length} frames, last ${JSON.stringify(slow.seen.at(-1))})`);
  const awful = await drag(400, 36);
  ok(awful.level === 3 && awful.seen.some((x) => x.proxy) && awful.seen.slice(0, 5).every((x) => x.mesh) && full(awful.rest), '400 ms a frame, still slow without edges and at half resolution: only then boxes; full again at rest');
  await pc(() => { const v = window.partcraft.view; v.frameCostForTest = undefined; v.moveLevel = 0; });
  const light = await pc(async () => {
    const v = window.partcraft.view, button = document.querySelector('[data-cmd="view-light"]');
    button.click(); const on = v.batches.every((b) => b.proxy.visible && !b.mesh.visible);
    button.click(); const off = v.batches.every((b) => !b.proxy.visible && b.mesh.visible);
    return { on, off };
  });
  ok(light.on && light.off, 'Views > Lightweight display still draws boxes all the time, and back');
  // what edge lines and the number of draw calls cost here (software drawing: not a graphics card's numbers)
  const cost = await pc(() => {
    const v = window.partcraft.view, gl = v.renderer.getContext(), px = new Uint8Array(4);
    const time = (edges) => {
      for (const b of v.batches) b.edges.visible = edges;
      let submit = 0, whole = 0;
      for (let k = 0; k < 4; k++) { const t0 = performance.now(); v.renderNow(); const t1 = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); submit += t1 - t0; whole += performance.now() - t0; }
      return { calls: v.renderer.info.render.calls, tris: v.renderer.info.render.triangles, submitMs: +(submit / 4).toFixed(1), frameMs: +(whole / 4).toFixed(1) };
    };
    time(true);
    const withEdges = time(true), without = time(false);
    v.updateLod(); v.render();
    return { withEdges, without };
  });
  console.log('  DRAW ' + JSON.stringify(cost));

  console.log('\n== ORS4.46 by drop, then Cancel');
  await fresh();
  const b64 = fs.readFileSync(rocket).toString('base64');
  const dt = await page.evaluateHandle((s) => { const d = new DataTransfer(); const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); d.items.add(new File([u], 'dropped.sc')); return d; }, b64);
  await page.dispatchEvent('[data-stage]', 'drop', { dataTransfer: dt });
  await report();
  ok(/Open dropped\.sc/.test(await dialog()) && +(await attr('data-sc-closed')) === 206, 'a dropped .sc opens the same report, 206 of 206');
  await page.waitForTimeout(800);
  await shot('ors4-sc-preview');
  await press('cancel');
  ok((await pc(() => window.partcraft.part.features.length)) === 0, 'Cancel leaves the open part as it was');

  console.log('\n== ORS4.46 as one part, and files with no solids or damage');
  await fresh();
  const two = path.join(TMP, 'two.sc');
  fs.writeFileSync(two, FX.makeDesign({ name: 'Two', bodies: [{ name: 'Block', bytes: FX.encodeBody(FX.box().solid) }, { name: 'Ring', bytes: FX.encodeBody(FX.torus().solid) }], document: { appearances: { bodies: { Ring: { name: 'Custom', color: [200, 40, 30] } } }, visibility: { hidden_bodies: [] } } }));
  await page.setInputFiles('[data-file]', two);
  await report(60000);
  await press('part');
  await pc(() => window.partcraft.built());
  const one = await pc(() => ({ types: window.partcraft.part.features.map((x) => x.type).join(), names: window.partcraft.part.features.map((x) => x.name).join(), bad: [...window.partcraft.regen.results.values()].filter((r) => r.status !== 'ok').length, volume: window.partcraft.regen.stats?.volume }));
  ok(one.types === 'import,import' && one.names === 'Block,Ring' && one.bad === 0 && one.volume > 6000, `Open as one part builds (${one.names}, ${one.volume?.toFixed(0)} mm3)`);
  await fresh();
  const plain = path.join(TMP, 'plain.solidcraft');
  fs.writeFileSync(plain, JSON.stringify({ format: 'solidcraft/15', name: 'Plain', units: 'mm', features: [{ id: 1, name: 'Box1', type: 'box' }] }));
  await page.setInputFiles('[data-file]', plain);
  await report(60000);
  ok((await attr('data-sc-report')) === 'unsolved' && /no saved solids/.test(await dialog()) && /Box1 \(box\)/.test(await dialog()), 'a plain .solidcraft says it holds no solids and shows its feature list');
  await press('cancel');
  fs.writeFileSync(path.join(TMP, 'broken.sc'), Buffer.concat([Buffer.from('PK\u0003\u0004'), Buffer.from('this is not a zip archive at all, only words')]));
  await page.setInputFiles('[data-file]', path.join(TMP, 'broken.sc'));
  await page.waitForSelector('dialog.pc-dialog', { timeout: 30000 });
  ok(/Cannot open broken\.sc/.test(await dialog()) && /zip directory is damaged/.test(await dialog()), 'a broken file is refused in words');
  await press('cancel');
  fs.writeFileSync(path.join(TMP, 'x.zzz'), 'x');
  await page.setInputFiles('[data-file]', path.join(TMP, 'x.zzz'));
  await page.waitForFunction(() => /is none of these|\.sc and \.solidcraft/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 20000 });
  ok(/\.sc and \.solidcraft.*\.FCStd.*DXF/.test(await page.textContent('[data-status]')), 'the unknown-file message lists .sc, .solidcraft, .FCStd and DXF');
  if (limited.length) console.log('  LIMITED ' + JSON.stringify(limited));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-sc/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
