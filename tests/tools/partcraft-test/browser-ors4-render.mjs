#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-render.mjs — 0.12 ORS4.21 (lane render, log docs/0.12-sessions/ors4-render.md) in the lab page
 * https://getcadcraft.com/lab/partcraft: headless Chromium, SwiftShader (no graphics card), the shipped mesh kernel.
 * Pictures here are tiny on purpose (the size is overridden through the workspace's test state); real-GPU checks are the hand
 * test docs/community-tests/ORS4.21-HAND.md.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-render.mjs [--no-hq]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const TMP = path.join(REPO, 'tmp/ors4-render/browser');
fs.mkdirSync(TMP, { recursive: true });
const HQ = !process.argv.includes('--no-hq');

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const state = (fn, a) => page.evaluate(`(${fn})(window.partcraft.WS.getWorkspace('render')._state, ${JSON.stringify(a ?? null)})`);
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
  const status = () => h.statusText();
  /** The mean colour of the middle ninth of the picture on the card, and of a top corner (the sky). */
  const colours = () => page.evaluate(async () => {
    const img = document.querySelector('[data-pcrender-image]');
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const mean = (x, y, w, hh) => { const d = g.getImageData(x, y, w, hh).data; const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; } return s.map((v) => v / (d.length / 4)); };
    const W = c.width, H = c.height;
    const all = g.getImageData(0, 0, W, H).data, seen = new Set();
    for (let i = 0; i < all.length; i += 4) seen.add((all[i] >> 3) + ',' + (all[i + 1] >> 3) + ',' + (all[i + 2] >> 3));
    return { w: W, h: H, mid: mean(Math.floor(W * 0.4), Math.floor(H * 0.4), Math.ceil(W * 0.2), Math.ceil(H * 0.2)), sky: mean(0, 0, 8, 8), shades: seen.size };
  });
  const renderNow = async (timeout = 90000) => {
    await state((S) => { S.last = null; });
    const t0 = Date.now();
    await page.click('[data-pcrender-go]');
    await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return S.last && !S.running && document.querySelector('[data-pcrender-save]'); }, null, { timeout });
    return { ...(await state((S) => S.last)), wall: (Date.now() - t0) / 1000 };
  };
  const rgb = (a) => a.map((v) => v.toFixed(0)).join('/');

  console.log('\n== ORS4.21 the Render workspace on a part (mesh kernel)');
  await pc(() => { try { localStorage.removeItem('cc-pc-render'); } catch { /* none */ } });
  await h.open();
  ok((await pc(() => window.partcraft.useExact)) === false, 'the lab runs the shipped mesh kernel');
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Knob');
    const a = S.newSketch(); S.addCircle(a, [0, 0], 20);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 18 });
    part.material = { name: 'Aluminium 6061-T6', density: 2.7 };
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Knob.partcraft.json'), json);
  await pc(() => window.partcraft.built());
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  ok(await page.$$eval('[data-workspace] option', (o) => o.some((x) => x.value === 'render' && x.textContent === 'Render')), 'the Workspace list has Render');
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-finish]');
  ok(await page.isVisible('.pc-tools [data-cmd="render-picture"]') && await page.isVisible('.pc-tools [data-cmd="render-turntable"]') && await page.isVisible('.pc-tools [data-cmd="render-settings"]') && await page.isDisabled('.pc-tools [data-cmd="render-stop"]'),
    'its toolbar: Picture, Turntable, All settings; Stop is off while nothing runs');
  const first = await page.$eval('[data-pcrender-finish] option', (o) => o.textContent);
  ok(/From the material: (Aluminum|Plain gray)/.test(first) && /Aluminum/.test(first), `the part's material picks the finish ("${first}")`);
  const finishes = await page.$$eval('[data-pcrender-finish] optgroup', (g) => g.map((x) => x.label + ':' + x.children.length));
  ok(finishes.length === 5 && finishes.some((x) => /^Anodized:3/.test(x)) && finishes.some((x) => /^Painted:5/.test(x)), 'finishes in groups: ' + finishes.join(', '));
  ok((await page.$$eval('[data-pcrender-lighting] optgroup:first-of-type option', (o) => o.length)) === 5, 'five ready lighting sets');

  // tiny pictures: this server has no graphics card
  await state((S) => { S.override = { w: 120, h: 80 }; });
  await page.selectOption('[data-pcrender-quality]', 'draft');
  await page.selectOption('[data-pcrender-finish]', 'paint-gloss');
  await page.waitForSelector('[data-pcrender-color]');
  await page.fill('[data-pcrender-color]', '#c01818');
  await page.waitForFunction(() => window.partcraft.part.studies?.render?.color === '#c01818');
  ok((await pc(() => window.partcraft.part.studies.render.finish)) === 'paint-gloss', 'gloss paint, red: saved on the part');
  const saved = await pc(() => { const t = window.partcraft.P.toJSON(window.partcraft.part); return window.partcraft.P.readPart(JSON.parse(t)).studies.render; });
  ok(saved.finish === 'paint-gloss' && saved.color === '#c01818', 'saved and read back with the part file');
  let r = await renderNow();
  let c = await colours();
  console.log(`    fast ${r.w}×${r.h}, ${r.passes} passes, ${(r.ms / 1000).toFixed(1)} s; middle ${rgb(c.mid)}, corner ${rgb(c.sky)}, ${c.shades} shades`);
  ok(r.engine === 'fast' && r.passes === 16 && c.w === 120 && c.h === 80 && c.shades > 20, 'the fast engine draws the picture (16 passes, 120 × 80)');
  ok(c.mid[0] > 1.6 * c.mid[1] && c.mid[0] > 1.6 * c.mid[2], 'the red paint is red in the picture: ' + rgb(c.mid));
  ok(c.sky[0] > 200 && Math.abs(c.sky[0] - c.sky[2]) < 20, 'on the white studio background: ' + rgb(c.sky));
  ok(/fast engine/.test(await page.textContent('[data-pcrender-say]')) && /Kept for Illustrate/.test(await page.textContent('[data-pcrender-say]')), 'the card says: ' + (await page.textContent('[data-pcrender-say]')).trim());
  await shot('ors4-render-1-picture');
  const png = fs.readFileSync(await download(() => page.click('[data-pcrender-save]')));
  ok(png.readUInt32BE(0) === 0x89504e47 && png.readUInt32BE(16) === 120 && png.readUInt32BE(20) === 80, 'Save PNG downloads a 120 × 80 PNG');
  await page.click('[data-pcrender-close]');
  ok(!(await page.$('[data-pcrender-card]')), 'Close takes the picture off the view');

  await page.selectOption('[data-pcrender-lighting]', 'dark-studio');
  await renderNow();
  const dark = await colours();
  ok(dark.sky[0] + dark.sky[1] + dark.sky[2] < 200 && dark.mid[0] > dark.mid[1] * 1.3, 'Dark studio: a dark background (' + rgb(dark.sky) + '), the red part lit by its lamps (' + rgb(dark.mid) + ')');
  await shot('ors4-render-2-dark');
  await page.click('[data-pcrender-close]');

  await page.selectOption('[data-pcrender-lighting]', 'softbox');
  await page.selectOption('[data-pcrender-finish]', 'anodized-color');
  await page.fill('[data-pcrender-color]', '#2050c0');
  await page.waitForFunction(() => window.partcraft.part.studies?.render?.color === '#2050c0');
  await renderNow();
  const blue = await colours();
  ok(blue.mid[2] > 1.3 * blue.mid[0], 'blue anodizing is blue in the picture: ' + rgb(blue.mid));
  await page.click('[data-pcrender-close]');
  await page.click('.pc-tools [data-cmd="undo"]');
  await page.waitForFunction(() => window.partcraft.part.studies?.render?.color !== '#2050c0');
  ok(true, 'Undo steps the finish back');
  await page.click('.pc-tools [data-cmd="redo"]');
  await page.waitForFunction(() => window.partcraft.part.studies?.render?.color === '#2050c0');
  ok((await pc(() => window.partcraft.part.material.density)) === 2.7, 'the material itself is untouched');

  console.log('\n== turntable');
  await state((S) => { S.override = { w: 96, h: 64, frames: 8, fps: 12, passes: 4 }; S.last = null; });
  let t0 = Date.now();
  await page.click('[data-pcrender-turn]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last && document.querySelector('[data-pcrender-save]'); }, null, { timeout: 90000 });
  const tt = await state((S) => S.last);
  console.log(`    turntable ${tt.w}×${tt.h}, ${tt.frames}/${tt.of} frames, ${tt.kind}, ${tt.bytes} bytes, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  ok(tt.frames === 8 && !tt.stopped && tt.bytes > 500, 'eight frames written (' + tt.kind + ')');
  const vf = await download(() => page.click('[data-pcrender-save]'));
  const vb = fs.readFileSync(vf);
  ok(tt.kind === 'webm' ? vb.readUInt32BE(0) === 0x1a45dfa3 : tt.kind === 'png' ? vb.readUInt32LE(0) === 0x04034b50 : vb.slice(4, 8).toString() === 'ftyp', `Save video downloads ${path.basename(vf)} (${vb.length} bytes)`);
  if (tt.kind !== 'png') {
    const seen = await page.evaluate(async () => {
      const v = document.querySelector('[data-pcrender-video]'); v.pause(); v.loop = false;
      if (v.readyState < 2) await new Promise((res) => v.addEventListener('loadeddata', res, { once: true }));
      const cv = document.createElement('canvas'); cv.width = v.videoWidth; cv.height = v.videoHeight; const g = cv.getContext('2d');
      const grab = async (t) => { await new Promise((res) => { v.addEventListener('seeked', res, { once: true }); v.currentTime = t; }); g.drawImage(v, 0, 0); return g.getImageData(0, 0, cv.width, cv.height).data; };
      const a = await grab(0.02), b = await grab(0.4); let diff = 0; for (let i = 0; i < a.length; i += 4) diff += Math.abs(a[i] - b[i]);
      return { w: v.videoWidth, h: v.videoHeight, diff: diff / (a.length / 4) };
    });
    ok(seen.w === 96 && seen.h === 64, `the video plays on the card (${seen.w} × ${seen.h}; mean change between two frames ${seen.diff.toFixed(2)}: a round knob turns into itself, so little is expected)`);
  }
  await shot('ors4-render-3-turntable');
  await page.click('[data-pcrender-close]');
  // Stop in the middle of a longer turntable
  await state((S) => { S.override = { w: 96, h: 64, frames: 400, fps: 12, passes: 4 }; S.last = null; });
  await page.click('[data-pcrender-turn]');
  await page.waitForFunction(() => /Frame [2-9]\d* of 400|Frame [2-9] of 400/.test(document.querySelector('[data-pcrender-say]')?.textContent || ''), null, { timeout: 60000 });
  ok(!(await page.isDisabled('.pc-tools [data-cmd="render-stop"]')) && await page.isDisabled('.pc-tools [data-cmd="render-picture"]'), 'while it runs Stop is on and Picture is off');
  await page.click('[data-pcrender-stop]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last; }, null, { timeout: 30000 });
  ok(/Turntable stopped after \d+ of 400 frames\. Nothing was saved\./.test(await status()) && !(await page.$('[data-pcrender-card]')), 'Stop ends it: "' + (await status()).trim() + '"');

  console.log('\n== MW.158 turntable as a looping GIF (the whole of it: browser-mw158-gif.mjs)');
  await page.selectOption('[data-pcrender-format]', 'gif');
  ok(/at most 480 px.*15 frames a second/.test(await page.textContent('[data-pcrender-gif-note]')), 'GIF chosen: the panel says the width limit and the rate');
  await state((S) => { S.override = { w: 96, h: 64, frames: 8, fps: 12, passes: 4 }; S.last = null; });
  await page.click('[data-pcrender-turn]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last && document.querySelector('[data-pcrender-gif]'); }, null, { timeout: 90000 });
  const gb = fs.readFileSync(await download(() => page.click('[data-pcrender-save]')));
  ok(gb.slice(0, 6).toString() === 'GIF89a' && gb.readUInt16LE(6) === 96 && gb.readUInt16LE(8) === 64 && /8 frames, 96 × 64 pixels, [\d.]+ MB/.test(await page.textContent('[data-pcrender-say]')), `the card shows the GIF and Save gives it (${gb.length} bytes)`);
  await page.click('[data-pcrender-close]');
  await state((S) => { S.override = { w: 96, h: 64, frames: 400, fps: 12, passes: 4 }; S.last = null; });
  await page.click('[data-pcrender-turn]');
  await page.waitForFunction(() => /Frame [2-9]\d* of 400/.test(document.querySelector('[data-pcrender-say]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-pcrender-stop]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last; }, null, { timeout: 30000 });
  ok(/Turntable stopped after \d+ of 400 frames\. Nothing was saved\./.test(await status()) && !(await page.$('[data-pcrender-card]')), 'Stop in the middle of a GIF: nothing offered');
  await page.selectOption('[data-pcrender-format]', 'webm');

  console.log('\n== All render settings (the shared Render dialog)');
  await page.click('[data-pcrender-all]');
  await page.waitForSelector('dialog.cc-render[open]');
  const dlg = await page.evaluate(() => { const d = document.querySelector('dialog.cc-render'); return { engines: [...d.querySelectorAll('[data-render-engine] option')].map((o) => o.textContent), sky: d.querySelector('[data-render-sky]')?.value, cam: !!d.querySelector('[data-render-camera]'), sun: !!d.querySelector('[data-render-sun-own]'), raw: /\brender\.[a-z]+\.[a-z]/.test(d.textContent) }; });
  ok(dlg.cam && dlg.sky === 'white' && !dlg.sun && !dlg.raw, 'the dialog opens with this lighting set\'s sky, the camera settings, no building sun date, no raw text keys; engines: ' + dlg.engines.join(' | '));
  await page.selectOption('dialog.cc-render [data-render-size]', 'view');
  await shot('ors4-render-4-dialog');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog.cc-render'));

  console.log('\n== Illustrate takes the picture');
  await page.selectOption('[data-pcrender-lighting]', 'softbox');
  await state((S) => { S.override = { w: 120, h: 80 }; });
  await renderNow();
  await page.selectOption('[data-workspace]', 'illustrate');
  await page.click('.pc-tools [data-cmd="illustrate-new"]');
  await page.click('.pc-dialog button:has-text("From the open part")');
  await page.waitForFunction(() => window.partcraft.WS.getWorkspace('illustrate')._state.doc);
  await page.click('[data-il-tool="rendered"]');   // the Annotate panel's button
  await page.waitForSelector('[data-il-rendered]');
  const names = await page.$$eval('[data-il-rendered] option', (o) => o.map((x) => x.textContent));
  ok(names.length >= 3 && /Knob, White studio \(120 × 80\)/.test(names[0]), 'Rendered picture lists this visit\'s pictures, newest first: ' + names[0]);
  await page.selectOption('[data-il-rendered-place]', 'fill');
  await page.click('.pc-dialog button[data-key="add"]');
  await page.waitForFunction(() => window.partcraft.WS.getWorkspace('illustrate')._state.doc.m.annotations.some((a) => a.kind === 'picture'));
  const ann = await pc(() => { const S = window.partcraft.WS.getWorkspace('illustrate')._state; const a = S.doc.m.annotations.find((x) => x.kind === 'picture'); const cv = S.overlay.size(); return { src: a.src.slice(0, 22), len: a.src.length, box: a.box, shape: ((a.box[2] - a.box[0]) * cv.w) / ((a.box[3] - a.box[1]) * cv.h) }; });
  ok(/^data:image\/(png|jpeg)/.test(ann.src) && Math.abs(ann.shape - 1.5) < 0.01, `the picture is on the view, its shape kept (${ann.shape.toFixed(3)}), ${Math.round(ann.len / 1024)} KB in the manual`);
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => !!document.querySelector('.pc-stage image, .pc-stage img[src^="data:image"]')), 'it is drawn over the view');
  const on = await page.evaluate(() => { const i = document.querySelector('.il-overlay image').getBoundingClientRect(), o = document.querySelector('.il-overlay').getBoundingClientRect(); return { w: i.width / o.width, h: i.height / o.height }; });
  ok(Math.abs(on.w - (ann.box[2] - ann.box[0])) < 0.02 && Math.abs(on.h - (ann.box[3] - ann.box[1])) < 0.02, `on screen it fills its box (${(on.w * 100).toFixed(0)} % × ${(on.h * 100).toFixed(0)} % of the view, "Over the whole view")`);
  await shot('ors4-render-5-illustrate');
  const mf = await download(() => page.click('.pc-tools [data-cmd="illustrate-save"]'));
  ok(fs.statSync(mf).size > ann.len, `the manual saved with it (${path.basename(mf)}, ${fs.statSync(mf).size} bytes)`);

  console.log('\n== an assembly');
  await page.selectOption('[data-workspace]', 'design');   // no reload: the app would offer to recover the unsaved part
  await pc((t) => window.partcraft.openText(t, 'Knob.partcraft.json'), json);
  await pc(() => window.partcraft.built());
  await page.click('.pc-tools [data-cmd="asm-new"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await pc(() => window.partcraft.asmBuilt());
  await page.click('.pc-tools [data-cmd="asm-insert-copy"]');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 2);
  await pc(() => window.partcraft.asmBuilt());
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-finish]');
  ok((await page.$$('[data-pcrender-finish]')).length === 1, 'Render opens on the assembly: one row per part (two copies of one part)');
  await page.selectOption('[data-pcrender-finish]', 'brass');
  await page.waitForFunction(() => Object.values(window.partcraft.asm.parts)[0].part.studies?.render?.finish === 'brass');
  ok(true, 'the finish is kept in that part inside the assembly');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await state((S) => { S.override = { w: 120, h: 80 }; });
  await page.selectOption('[data-pcrender-quality]', 'draft');
  r = await renderNow();
  c = await colours();
  ok(r.passes === 16 && c.shades > 20, `the assembly renders (${r.passes} passes, ${c.shades} shades, ${(r.ms / 1000).toFixed(1)} s)`);
  await shot('ors4-render-6-assembly');
  await page.click('[data-pcrender-close]');

  console.log('\n== FX.1091 Frame, and the exploded view as shown');
  ok(await page.$eval('[data-pcrender-frame]', (e) => e.value === 'fill' && [...e.options].map((o) => o.value).join() === 'fill,sphere'), 'Camera section: Frame offers "Fill the picture" and "Whole model, room to turn", Fill at the start');
  ok(!(await page.$('[data-pcrender-exploded]')), 'no exploded view shown: no exploded switch');
  await page.selectOption('[data-pcrender-frame]', 'sphere');
  ok((await pc(() => JSON.parse(localStorage.getItem('cc-pc-render')).choices.frame)) === 'sphere', 'the Frame choice is kept with the other Render settings');
  const sph = await (async () => { await renderNow(); return colours(); })();
  await page.click('[data-pcrender-close]');
  await page.selectOption('[data-pcrender-frame]', 'fill');
  await renderNow();
  const fil = await colours();
  ok(fil.shades > 20 && sph.shades > 20 && JSON.stringify(fil.mid) !== JSON.stringify(sph.mid), `both frames render, and they frame differently (middle ${rgb(sph.mid)} sphere, ${rgb(fil.mid)} fill)`);
  await page.click('[data-pcrender-close]');
  await page.selectOption('[data-workspace]', 'design');
  if (!(await page.$('[data-explode-auto="radial"]'))) { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Escape'); }   // Escape clears the selected part: the assembly's own panel (explode views) shows
  await page.waitForSelector('[data-explode-auto="radial"]');
  await page.click('[data-explode-auto="radial"]');
  await page.waitForFunction(() => document.querySelector('[data-explode-slider]'));
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-exploded]');
  ok(await page.$eval('[data-pcrender-exploded]', (e) => e.checked) && /exploded view/i.test(await page.textContent('[data-pcrender-exploded-note]')), 'an exploded view is shown: the switch is on, with its note');
  await renderNow();
  const exOn = await colours();
  await page.click('[data-pcrender-close]');
  await page.click('[data-pcrender-exploded]');
  ok((await pc(() => JSON.parse(localStorage.getItem('cc-pc-render')).choices.exploded)) === false, 'the switch is kept when turned off');
  await renderNow();
  const exOff = await colours();
  ok(JSON.stringify(exOn.mid) !== JSON.stringify(exOff.mid), `on, the picture shows the exploded view; off, the assembled one (middle ${rgb(exOn.mid)} / ${rgb(exOff.mid)})`);
  await page.click('[data-pcrender-close]');
  await page.click('[data-pcrender-exploded]');
  await page.selectOption('[data-workspace]', 'design');
  await page.selectOption('[data-explode-view]', '');
  await page.selectOption('[data-workspace]', 'render');
  ok(!(await page.$('[data-pcrender-exploded]')), 'the exploded view turned off in the Assembly view: the switch goes');
  await shot('ors4-render-6b-frame-exploded');

  if (HQ) {
    console.log('\n== path traced (SwiftShader: WebGL on the processor, a very small picture)');
    await state((S) => { S.override = { w: 40, h: 28 }; S.last = null; });
    await page.selectOption('[data-pcrender-engine]', 'hq');
    await page.waitForSelector('[data-pcrender-minutes]');
    await page.selectOption('[data-pcrender-minutes]', '5');
    t0 = Date.now();
    try {
      await state((S) => { S.last = null; });
      await page.click('[data-pcrender-go]');
      // wait for the first whole pass (6% of Draft's 16), then press Stop: the picture so far must stay
      let passed = true;
      await page.waitForFunction(() => { const m = /Rendering: (\d+)%/.exec(document.querySelector('[data-pcrender-say]')?.textContent || ''); return (m && Number(m[1]) >= 6) || window.partcraft.WS.getWorkspace('render')._state.last; }, null, { timeout: 170000, polling: 1000 }).catch(() => { passed = false; });
      console.log(`    first whole pass ${passed ? 'reached' : 'NOT reached'} after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      if (!(await state((S) => S.last))) await page.click('[data-pcrender-stop]');
      await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return S.last && !S.running && document.querySelector('[data-pcrender-save]'); }, null, { timeout: 90000 });
      r = await state((S) => S.last);
      c = await colours();
      const say = (await page.textContent('[data-pcrender-say]')).trim();
      console.log(`    ${r.engine} ${r.w}×${r.h}, ${r.passes} whole passes, ${(r.ms / 1000).toFixed(1)} s; middle ${rgb(c.mid)}, ${c.shades} shades`);
      ok(/^pt-(webgl|webgpu)$/.test(r.engine) && c.shades > 5, `the shared path tracer drew a picture (${r.engine}): ` + say);
      ok(r.passes >= 1 ? /passes/.test(say) : /incomplete/.test(say) && !/Kept for Illustrate/.test(say), r.passes >= 1 ? `${r.passes} whole pass(es) before Stop` : 'with no whole pass the card says the picture is incomplete and does not keep it');
      await shot('ors4-render-7-pathtraced');
    } catch (e) {
      ok(false, 'path tracer: ' + e.message.split('\n')[0] + ' | status: ' + (await status()) + ' | ' + h.problems.slice(-4).join(' | '));
    }
  }
  const bad = h.problems.filter((p) => !/GPU stall|WebGL.*performance|GL Driver Message/i.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 6).join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-render/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
