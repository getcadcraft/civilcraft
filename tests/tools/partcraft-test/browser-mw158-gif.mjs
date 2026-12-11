#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw158-gif.mjs — MW.158 in https://getcadcraft.com/lab/partcraft: an assembly of a red and a blue part, Render
 * workspace, a real 4-second looping GIF (480 px, 4 passes a frame), the saved file opened in a tab, WebM and PNG as
 * before, Stop while drawing and while writing. SwiftShader: no graphics card.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw158-gif.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs, BASE } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = path.join(REPO, 'tmp/mw158/browser');
fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw158/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, shot } = h;
const state = (fn) => page.evaluate(`(${fn})(window.partcraft.WS.getWorkspace('render')._state)`);
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; };
const say = async () => (await page.textContent('[data-pcrender-say]')).trim();
const turn = async (timeout) => {
  await state((S) => { S.last = null; });
  const t0 = Date.now();
  await page.click('[data-pcrender-turn]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last && document.querySelector('[data-pcrender-save]'); }, null, { timeout });
  return { ...(await state((S) => S.last)), wall: (Date.now() - t0) / 1000 };
};

const refused = [];
page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + r.url()); });

try {
  await pc(() => { try { localStorage.removeItem('cc-pc-render'); } catch { /* none */ } });
  await h.open();
  const text = await pc(() => {
    const { P, S, A } = window.partcraft;
    const block = (name, w, d, hh, color) => {
      const part = P.newPart(name), sk = S.newSketch();
      S.addCircle(sk, [0, 0], w); if (d) S.addCircle(sk, [0, 0], d);
      const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: s.id, depth: hh });
      part.studies = { render: { finish: 'paint-gloss', color } };
      return part;
    };
    const asm = A.newAssembly('Two colors');
    A.insertPart(asm, block('Red post', 14, 0, 30, '#c01818'), { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -22, 0, 0, 1] });
    A.insertPart(asm, block('Blue post', 14, 0, 16, '#1840c0'), { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 22, 0, 0, 1] });
    return A.toJSON(asm);
  });
  await pc((t) => window.partcraft.openText(t, 'Two colors.partcraft-asm.json'), text);
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await pc(() => window.partcraft.asmBuilt());
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-format]');

  console.log('\n== 1: the format list and its note');
  const formats = await page.$$eval('[data-pcrender-format] option', (o) => o.map((x) => x.textContent));
  ok(formats.join('|') === 'WebM video|MP4 video|PNG frames in a ZIP|Looping GIF', 'File lists ' + formats.join(' | '));
  ok(!(await page.$('[data-pcrender-gif-note]')) && !(await page.$('[data-pcrender-gif-width]')), 'no GIF words while WebM is chosen');
  await page.selectOption('[data-pcrender-format]', 'gif');
  const note = (await page.textContent('[data-pcrender-gif-note]')).trim();
  ok(/at most 480 px/.test(note) && /15 frames a second/.test(note) && (await page.$eval('[data-pcrender-gif-width]', (s) => s.value)) === '480', 'GIF chosen: "' + note + '"');
  await page.selectOption('[data-pcrender-gif-width]', '320');
  ok(/at most 320 px/.test(await page.textContent('[data-pcrender-gif-note]')), 'the note follows the GIF size');
  await page.selectOption('[data-pcrender-gif-width]', '480');
  await page.$eval('[data-pcrender-gif-note]', (e) => e.scrollIntoView({ block: 'end' }));
  await shot('mw158-1-panel');

  console.log('\n== 2: a real 4-second turntable');
  await page.selectOption('[data-pcrender-seconds]', '4');
  await page.selectOption('[data-pcrender-passes]', '4');
  const r = await turn(480000);
  const done = await say();
  console.log(`    ${r.kind} ${r.w}×${r.h}, ${r.frames}/${r.of} frames, ${r.bytes} bytes, ${r.wall.toFixed(1)} s`);
  ok(r.kind === 'gif' && r.frames === 60 && Math.max(r.w, r.h) <= 480 && !r.stopped, '60 frames (4 s at 15 a second), longer side at most 480');
  ok(done.includes(`${r.w} × ${r.h} pixels`) && done.includes('60 frames') && done.includes(`${(r.bytes / 1e6).toFixed(2)} MB`), 'the card says: ' + done);
  ok(await page.$eval('[data-pcrender-gif]', async (i) => { await i.decode(); return i.naturalWidth > 0 && /^blob:/.test(i.src); }), 'the GIF is on the card');
  ok((await page.textContent('[data-pcrender-save]')).trim() === 'Save GIF', 'the button says Save GIF');
  await shot('mw158-2-card');
  await page.waitForTimeout(1300);
  await shot('mw158-2b-card-later');
  const file = await download(() => page.click('[data-pcrender-save]'));
  const bytes = fs.readFileSync(file);
  ok(file.endsWith('.gif') && bytes.slice(0, 6).toString() === 'GIF89a' && bytes.length === r.bytes && bytes[bytes.length - 1] === 0x3b, `Save gives ${path.basename(file)} (${bytes.length} bytes)`);
  await page.click('[data-pcrender-close]');

  console.log('\n== 3: the saved file read by the browser itself, in a tab of its own');
  const tab = await h.ctx.newPage();
  await tab.route(BASE + '/__mw158.gif', (route) => route.fulfill({ status: 200, contentType: 'image/gif', body: bytes }));
  await tab.goto(BASE + '/__mw158.gif');
  const seen = await tab.evaluate(async () => {
    const buf = await (await fetch(location.href)).arrayBuffer();
    const dec = new ImageDecoder({ data: buf, type: 'image/gif' });
    await dec.tracks.ready; await dec.completed;
    const track = dec.tracks.selectedTrack;
    const frames = [];
    let time = 0;
    for (let i = 0; i < track.frameCount; i++) {
      const { image } = await dec.decode({ frameIndex: i });
      const c = new OffscreenCanvas(image.displayWidth, image.displayHeight), g = c.getContext('2d');
      g.drawImage(image, 0, 0); time += image.duration; image.close();
      frames.push(g.getImageData(0, 0, c.width, c.height).data);
    }
    const diff = (x, y) => { let s = 0; for (let i = 0; i < x.length; i += 4) s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return s / (x.length / 4); };
    const steps = frames.slice(1).map((f, i) => diff(frames[i], f));
    const count = (f) => { let red = 0, blue = 0; for (let i = 0; i < f.length; i += 4) { if (f[i] > 90 && f[i] > 2.5 * f[i + 1] && f[i] > 2 * f[i + 2]) red++; if (f[i + 2] > 90 && f[i + 2] > 2 * f[i] && f[i + 2] > 1.5 * f[i + 1]) blue++; } return [red, blue]; };
    return { n: track.frameCount, loops: track.repetitionCount === Infinity, us: time, seam: diff(frames[frames.length - 1], frames[0]), max: Math.max(...steps), mean: steps.reduce((p, q) => p + q, 0) / steps.length, colors: [0, 15, 30, 45].map((i) => count(frames[i])) };
  });
  console.log('    ' + JSON.stringify(seen));
  ok(seen.n === 60 && seen.loops && Math.abs(seen.us - 4e6) < 1, '60 frames, repeats for ever, 4.00 s a turn');
  ok(seen.seam <= seen.max * 1.05 && seen.mean > 0.5, `no jump at the seam: last→first ${seen.seam.toFixed(2)}, other steps mean ${seen.mean.toFixed(2)}, largest ${seen.max.toFixed(2)}`);
  ok(seen.colors.every(([r1, b1]) => r1 > 300 && b1 > 200), 'red and blue are both there all round (pixels at frames 0, 15, 30, 45: ' + seen.colors.join(' ; ') + ')');
  await tab.screenshot({ path: path.join(a.out, 'mw158-3-tab.png') });
  await tab.close();

  console.log('\n== 4: WebM and PNG as before');
  await state((S) => { S.override = { w: 96, h: 64, frames: 6, fps: 12, passes: 4 }; });
  for (const kind of ['webm', 'png']) {
    await page.selectOption('[data-pcrender-format]', kind);
    const v = await turn(120000);
    const b = fs.readFileSync(await download(() => page.click('[data-pcrender-save]')));
    const right = kind === 'webm' ? v.kind === 'webm' && b.readUInt32BE(0) === 0x1a45dfa3 && !!(await page.$('[data-pcrender-video]')) : v.kind === 'png' && b.readUInt32LE(0) === 0x04034b50;
    ok(right && v.frames === 6 && (await page.textContent('[data-pcrender-save]')).trim() === 'Save video', `${kind}: ${v.frames} frames, ${b.length} bytes`);
    await page.click('[data-pcrender-close]');
  }

  console.log('\n== 5: Stop');
  await page.selectOption('[data-pcrender-format]', 'gif');
  await state((S) => { S.override = { w: 96, h: 64, frames: 400, fps: 12, passes: 4 }; S.last = null; });
  let got = 0;
  const count = () => { got++; };
  page.on('download', count);
  await page.click('[data-pcrender-turn]');
  await page.waitForFunction(() => /^Frame ([2-9]|\d\d+) of 400$/.test(document.querySelector('[data-pcrender-say]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-pcrender-stop]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last; }, null, { timeout: 30000 });
  ok(/Turntable stopped after \d+ of 400 frames\. Nothing was saved\./.test(await h.statusText()) && !(await page.$('[data-pcrender-card]')), 'while drawing: "' + (await h.statusText()).trim() + '"');
  // while the file is being written: press Stop on the first "Writing" line
  await state((S) => { S.override = { w: 480, h: 320, frames: 24, fps: 12, passes: 1 }; S.last = null; });
  await page.click('[data-pcrender-turn]');
  await page.evaluate(() => new Promise((res) => {
    const el = document.querySelector('[data-pcrender-say]');
    const look = () => { if (/^Writing the GIF/.test(el.textContent)) { mo.disconnect(); document.querySelector('[data-pcrender-stop]').click(); res(el.textContent); } };
    const mo = new MutationObserver(look); mo.observe(el, { childList: true, characterData: true, subtree: true }); look();
  }));
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return !S.running && S.last; }, null, { timeout: 60000 });
  ok(/GIF stopped after writing \d+ of 24 frames\. Nothing was saved\./.test(await h.statusText()) && !(await page.$('[data-pcrender-card]')) && got === 0, 'while writing: "' + (await h.statusText()).trim() + '", no file offered');
  if (refused.length) console.log('    refused requests: ' + refused.join(' | '));
  // the hardware check-in is rate limited per address, and many test runs share this one: not this app's page
  const limited = refused.some((u) => /^429 .*\/api\/v1\/hardware$/.test(u)) && refused.every((u) => /\/api\/v1\/hardware$/.test(u));
  const bad = h.problems.filter((p) => !/GPU stall|WebGL.*performance|GL Driver Message/i.test(p) && !(limited && /status of 429/.test(p)));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 6).join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
