#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev tools/render
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw422.mjs — PartCraft Render's sky pictures, lamps of your own and saved lighting sets, in the lab page. Needs a real
 * graphics card for the High quality pictures:
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw422 --lab --timeout 1500 -- tools/partcraft-test/browser-mw422.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/mw422/files');
fs.mkdirSync(TMP, { recursive: true });

/** A small flat (not run-length) Radiance picture: one colour above the horizon, another below, a white patch on one side. */
function hdrFile(name, above, below) {
  const w = 128, h = 64, px = Buffer.alloc(w * h * 4);
  const rgbe = (c) => { const m = Math.max(...c); if (m < 1e-9) return [0, 0, 0, 0]; const e = Math.ceil(Math.log2(m) + 1e-9), k = 256 / 2 ** e; return [...c.map((v) => Math.min(255, Math.floor(v * k))), e + 128]; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px.set(rgbe(j < h / 2 ? (i < 16 ? [6, 6, 6] : above) : below), (j * w + i) * 4);
  const f = path.join(TMP, name);
  fs.writeFileSync(f, Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`), px]));
  return f;
}

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const state = (fn) => page.evaluate(`(${fn})(window.partcraft.WS.getWorkspace('render')._state)`);
  const pictures = {};
  /** Render, keep the picture's pixels under `tag`; → { engine, mean rgb of the middle, of a top corner }. */
  const renderNow = async (tag) => {
    await state((S) => { S.last = null; });
    await page.click('[data-pcrender-go]');
    await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return S.last && !S.running && document.querySelector('[data-pcrender-save]'); }, null, { timeout: 180000 });
    const last = await state((S) => S.last);
    const r = await page.evaluate(async () => {
      const img = document.querySelector('[data-pcrender-image]');
      await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const mean = (x, y, w, hh) => { const d = g.getImageData(x, y, w, hh).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } return s.map((v) => Math.round(v / (d.length / 4))); };
      const W = c.width, H = c.height;
      return { px: Array.from(g.getImageData(0, 0, W, H).data), mid: mean(Math.floor(W * 0.35), Math.floor(H * 0.35), Math.ceil(W * 0.3), Math.ceil(H * 0.3)), corner: mean(0, 0, 12, 12), all: mean(0, 0, W, H) };
    });
    pictures[tag] = r.px;
    await shot('mw422-' + tag);
    await page.click('[data-pcrender-close]');
    console.log(`    ${tag}: ${last.engine}, ${last.passes} passes, ${(last.ms / 1000).toFixed(1)} s; middle ${r.mid}, corner ${r.corner}, all ${r.all}`);
    return { ...r, engine: last.engine };
  };
  const differ = (a, b) => { const x = pictures[a], y = pictures[b]; let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return s / ((x.length / 4) * 3); };
  const choose = (value) => page.selectOption('[data-pcrender-lighting]', value);
  const type = async (sel, v) => { await page.fill(sel, String(v)); await page.$eval(sel, (e) => e.dispatchEvent(new Event('change'))); };
  const noteText = () => page.textContent('[data-pcrender-sky-note]');

  let json = null;
  const openPart = async () => {
    await pc((t) => window.partcraft.openText(t, 'Knob.partcraft.json'), json);
    await pc(() => window.partcraft.built());
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.selectOption('[data-workspace]', 'render');
    await page.waitForSelector('[data-pcrender-finish]');
    await state((S) => { S.override = { w: 240, h: 160 }; });
  };

  const failed = [];
  page.on('response', (res) => { if (res.status() >= 400) failed.push(res.status() + ' ' + new URL(res.url()).pathname); });
  await h.open();
  await pc(() => { try { localStorage.removeItem('cc-pc-render'); } catch { /* none */ } });
  await h.open();
  json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Knob');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 20);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 18 });
    part.studies = { render: { finish: 'chrome' } };
    return P.toJSON(part);
  });
  await openPart();
  await page.selectOption('[data-pcrender-quality]', 'draft');
  await page.selectOption('[data-pcrender-engine]', 'hq');
  await page.waitForSelector('[data-pcrender-minutes]');
  await page.selectOption('[data-pcrender-minutes]', '1');

  console.log('\n== 1 built-in skies, High quality, a chrome finish');
  const opts = await page.$$eval('[data-pcrender-lighting] optgroup', (g) => g.map((x) => x.label + ': ' + [...x.children].map((o) => o.textContent).join(', ')));
  console.log('    ' + opts.join(' | '));
  ok(opts.length === 2 && /Soft boxes, Clear sky, Overcast sky, Sunset, Your sky picture/.test(opts[1]), 'the Lighting list has the four skies and your own');
  await choose('sky:softboxes');
  const soft = await renderNow('1-softboxes');
  ok(soft.engine === 'pt-webgpu', 'High quality ran on WebGPU: ' + soft.engine);
  await choose('sky:sunset');
  const sunset = await renderNow('2-sunset');
  ok(differ('1-softboxes', '2-sunset') > 12, `sunset changes the picture and its reflections (mean difference ${differ('1-softboxes', '2-sunset').toFixed(1)}, ${sunset.all})`);
  await choose('sky:clear');
  await renderNow('3-clear');
  await choose('sky:overcast');
  await renderNow('4-overcast');
  ok(differ('3-clear', '4-overcast') > 8, 'clear and overcast differ: ' + differ('3-clear', '4-overcast').toFixed(1));
  await choose('sky:softboxes');
  await type('[data-pcrender-sky-turn]', 100);
  await renderNow('5-softboxes-turned');
  ok(differ('1-softboxes', '5-softboxes-turned') > 5, 'turning the sky 100° moves the reflections: ' + differ('1-softboxes', '5-softboxes-turned').toFixed(1));
  await type('[data-pcrender-sky-turn]', 0);
  await renderNow('6-softboxes-again');
  ok(differ('1-softboxes', '6-softboxes-again') < 3, 'and back to 0 gives the first picture again: ' + differ('1-softboxes', '6-softboxes-again').toFixed(2));

  console.log('\n== 2 your own panorama');
  await choose('sky:own');
  ok(/Choose a panorama picture/.test(await page.textContent('[data-pcrender-sky-file]')), 'your own sky: the panel asks for a picture');
  await page.setInputFiles('[data-pcrender-sky-pick-file]', hdrFile('green-room.hdr', [0.05, 1.1, 0.1], [0.02, 0.2, 0.02]));
  await page.waitForFunction(() => /green-room\.hdr/.test(document.querySelector('[data-pcrender-sky-file]')?.textContent || ''));
  const green = await renderNow('7-own-green');
  ok(green.mid[1] > green.mid[0] * 1.2 && green.mid[1] > green.mid[2] * 1.2, 'a green panorama lights the chrome green: ' + green.mid);
  await page.setInputFiles('[data-pcrender-sky-pick-file]', hdrFile('red-room.hdr', [1.1, 0.05, 0.05], [0.2, 0.02, 0.02]));
  await page.waitForFunction(() => /red-room\.hdr/.test(document.querySelector('[data-pcrender-sky-file]')?.textContent || ''));
  const red = await renderNow('8-own-red');
  ok(red.mid[0] > red.mid[1] * 1.2 && red.mid[0] > red.mid[2] * 1.2, 'a red one lights it red: ' + red.mid);

  console.log('\n== 3 a lamp of your own (Dark studio)');
  await choose('dark-studio');
  await renderNow('9-dark-before');
  await page.click('[data-pcrender-lamp-add]');
  await page.waitForSelector('[data-pcrender-lamp="0"]');
  await type('[data-pcrender-lamp-color="0"]', '#ff0000');
  await type('[data-pcrender-lamp-lumens="0"]', 12000);
  await page.selectOption('[data-pcrender-lamp-from="0"]', 'view');
  await type('[data-pcrender-lamp-az="0"]', 40);
  await type('[data-pcrender-lamp-el="0"]', 55);
  const redness = (r) => r.mid[0] - r.mid[1];
  const redAll = (r) => r.all[0] - r.all[1];   // under Fast the chrome's middle mirrors the night sky: the lamp shows round it
  const lit = await renderNow('10-dark-lamp');
  await page.click('[data-pcrender-lamp-on="0"]');
  const off = await renderNow('11-dark-lamp-off');
  ok(redness(lit) > redness(off) + 8 && differ('10-dark-lamp', '11-dark-lamp-off') > 3, `a red rectangle lamp shows in the picture; switched off it goes (red over green ${redness(lit)} / ${redness(off)})`);
  await page.click('[data-pcrender-lamp-on="0"]');
  await page.selectOption('[data-pcrender-lamp-shape="0"]', 'round');
  await type('[data-pcrender-lamp-w="0"]', 1.2);
  const round = await renderNow('12-dark-round');
  ok(redness(round) > redness(off) + 8, `a round lamp lights it too (${redness(round)} / ${redness(off)})`);
  await page.selectOption('[data-pcrender-engine]', 'fast');
  const fastRound = await renderNow('13-fast-round');
  await page.click('[data-pcrender-lamp-on="0"]');
  const fastOff = await renderNow('14-fast-off');
  ok(redAll(fastRound) > redAll(fastOff) + 4 && differ('13-fast-round', '14-fast-off') > 1, `the Fast engine shows the lamp too (red over green, whole picture, ${redAll(fastRound)} / ${redAll(fastOff)})`);
  await page.click('[data-pcrender-lamp-remove="0"]');
  ok(!(await page.$('[data-pcrender-lamp="0"]')), 'Remove lamp takes it out of the list');
  await page.selectOption('[data-pcrender-engine]', 'hq');

  console.log('\n== 4 saved lighting, reload');
  await page.click('[data-pcrender-lamp-add]');
  await type('[data-pcrender-lamp-color="0"]', '#3060ff');
  await type('[data-pcrender-lamp-az="0"]', 160);
  await type('[data-pcrender-lamp-el="0"]', 40);
  await choose('sky:sunset');
  await type('[data-pcrender-sky-turn]', 35);
  await type('[data-pcrender-brightness]', 0.5);
  const wanted = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-pc-render')).choices);
  const rimBefore = await renderNow('15-rim');
  await page.fill('[data-pcrender-set-name]', 'Rim');
  await page.click('[data-pcrender-set-save]');
  await page.waitForSelector('[data-pcrender-set-delete]');
  await choose('softbox');
  await page.click('[data-pcrender-lamp-remove="0"]');
  await h.open();
  await openPart();
  await choose('set:Rim');
  const got = await page.evaluate(() => JSON.parse(localStorage.getItem('cc-pc-render')).choices);
  const keys = ['lighting', 'sky', 'skyTurn', 'brightness', 'ground', 'lamps'];
  ok(keys.every((k) => JSON.stringify(got[k]) === JSON.stringify(wanted[k])) && (await page.inputValue('[data-pcrender-sky-turn]')) === '35' && (await page.inputValue('[data-pcrender-lamp-az="0"]')) === '160',
    'after a reload, picking Rim gives the same settings: ' + JSON.stringify(keys.map((k) => got[k])).slice(0, 160));
  await renderNow('16-rim-again');
  ok(rimBefore.engine === 'pt-webgpu' && differ('15-rim', '16-rim-again') < 3, 'and the same picture: ' + differ('15-rim', '16-rim-again').toFixed(2));
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-pcrender-set-to-file]')]);
  const file = path.join(TMP, d.suggestedFilename()); await d.saveAs(file);
  await page.click('[data-pcrender-set-delete]');
  ok(!(await page.$$eval('[data-pcrender-lighting] option', (o) => o.map((x) => x.value))).includes('set:Rim'), 'Delete takes Rim out of the list');
  await page.setInputFiles('[data-pcrender-set-from-file]', file);
  await page.waitForSelector('[data-pcrender-set-delete]');
  ok((await page.inputValue('[data-pcrender-lighting]')) === 'set:Rim', `Save to file, then Load from file brings it back (${path.basename(file)})`);

  console.log('\n== 5 Fast says sky pictures need High quality');
  await choose('softbox');
  await choose('sky:sunset');
  await page.selectOption('[data-pcrender-engine]', 'fast');
  ok(/Sky pictures need High quality\. This Fast picture is lit by White studio instead\./.test(await noteText()), 'the note: ' + (await noteText()));
  ok(/turntable uses the Fast engine/i.test(await page.textContent('[data-pcrender-turn-sky]')), 'and the turntable says so too');
  const fastSky = await renderNow('17-fast-with-sky');
  ok(fastSky.all[0] + fastSky.all[1] + fastSky.all[2] > 300, 'the Fast picture is lit by the ready set, not dark: ' + fastSky.all);
  await shot('mw422-18-panel');
  await page.click('[data-pcrender-all]');
  await page.waitForSelector('dialog.cc-render[open]');
  await page.keyboard.press('Escape');
  await page.selectOption('[data-pcrender-engine]', 'hq');
  await page.click('[data-pcrender-all]');
  await page.waitForSelector('dialog.cc-render[open]');
  ok((await page.$eval('dialog.cc-render [data-render-sky]', (e) => e.value)) === 'hdri' && /Sunset/.test(await page.textContent('dialog.cc-render [data-render-hdri-name]')), 'All render settings opens with the sky picture chosen');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.cc-render'));

  console.log('\n== High quality without WebGPU (the WebGL engine)');
  await page.context().addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true }); } catch { /* none */ } });
  await h.open();
  await openPart();
  await choose('sky:own');
  ok(/Choose .* again|Choose a panorama/.test(await page.textContent('[data-pcrender-sky-file]')), 'after a reload your own picture is asked for again');
  await page.setInputFiles('[data-pcrender-sky-pick-file]', hdrFile('green-room.hdr', [0.05, 1.1, 0.1], [0.02, 0.2, 0.02]));
  await page.waitForFunction(() => /green-room\.hdr/.test(document.querySelector('[data-pcrender-sky-file]')?.textContent || ''));
  const gl = await renderNow('19-webgl-green');
  ok(gl.engine === 'pt-webgl' && gl.mid[1] > gl.mid[0] * 1.15 && gl.mid[1] > gl.mid[2] * 1.15, `the WebGL engine reads the sky picture too (${gl.engine}, ${gl.mid})`);
  await page.click('[data-pcrender-lamp-add]').catch(() => {});

  console.log('    refused requests: ' + (failed.join(', ') || 'none'));
  const limited = failed.every((f) => f.startsWith('429 '));   // the server's request limit while other test sessions run
  const bad = h.problems.filter((p) => !/GPU stall|WebGL.*performance|GL Driver Message|powerPreference/i.test(p) && !(limited && /status of 429/.test(p)));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 6).join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw422/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
