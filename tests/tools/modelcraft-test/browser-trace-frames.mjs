#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/modelcraft/dev/gif-read.js
/**
 * browser-trace-frames.mjs — Trace a moving picture (0.16 MW.1363) at /lab/modelcraft: a 12-frame see-through GIF becomes 12 boards,
 * draw on frame 5, onion skin, copy frame, play at the file's timing, save and reopen, one Undo, flipbook GIF and MP4.
 *   tools/gpu-remote/run.sh --session mw1363 --lab --timeout 600 -- tools/modelcraft-test/browser-trace-frames.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { readGif } from '../../public_html/assets/apps/modelcraft/dev/gif-read.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/trace-frames');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
// the server's own rate limit (429) is listed, not counted as a fault of the app
const limited = new Set();
page.on('response', (r) => { if (r.status() === 429) limited.add(r.url().replace(BASE, '').slice(0, 90)); });
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const boot = async () => {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
};
const shot = (f) => page.screenshot({ path: path.join(OUT, f) });
const wait = (ms) => page.waitForTimeout(ms);
const st = () => page.evaluate(() => window.modelcraft.trace?.state());
const mod = (re) => page.evaluate(async (re) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = window.__M || {}; window.__M[re] = await import(Object.entries(map).find(([k]) => new RegExp(re).test(k))[1]); }, re);
/** Screen position of a point given in board coordinates (0..1 across, 0..1 up). */
const screen = (a, b) => page.evaluate(([a, b]) => {
  const M = window.modelcraft, r = M.trace.state().rec, p = [0, 1, 2].map((i) => r.o[i] + r.u[i] * r.width * a + r.v[i] * r.height * b);
  const q = M.cam.project(p), box = M.ui.over.getBoundingClientRect();
  return { x: box.left + q[0], y: box.top + q[1] };
}, [a, b]);
/** The color the view draws at a screen point. */
const pixel = (pt) => page.evaluate(async (pt) => {
  const M = window.modelcraft, url = M.view.snapshot(), img = new Image();
  await new Promise((r) => { img.onload = r; img.src = url; });
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const box = M.ui.gl.getBoundingClientRect();
  return [...g.getImageData(Math.round((pt.x - box.left) * img.width / box.width), Math.round((pt.y - box.top) * img.height / box.height), 1, 1).data];
}, pt);
const counts = () => page.evaluate(() => {
  const m = window.modelcraft.model;
  return { insts: m.root.insts.size, tags: m.tags.length, hidden: m.tags.filter((g) => g.hidden).length, images: m.images.size, undo: m.undoStack.length };
});
const frameDrawing = (k) => page.evaluate((k) => {
  const M = window.modelcraft, rec = M.trace.list()[0], f = rec.frames[k], m = M.model;
  for (const i of m.root.insts.values()) if (i.tag === f.tag) { const d = m.def(i.def); const pd = m.def(f.pic); return { edges: d.edges.size, faces: d.faces.size, insts: d.insts.size, picFaces: pd.faces.size, picEdges: pd.edges.size }; }
  return null;
}, k);
const drawLine = async (a, b) => {
  await page.evaluate(() => window.modelcraft.tools.set('line'));
  for (const p of [await screen(...a), await screen(...b)]) { await page.mouse.move(p.x, p.y); await wait(120); await page.mouse.down(); await page.mouse.up(); await wait(150); }
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.modelcraft.tools.set('select'));
  await wait(300);
};
const openMenu = async () => { await page.evaluate(() => window.ccInput.run('camera.trace-frames')); await page.waitForSelector('[data-tr="file"]', { timeout: 30000 }); };

let gifB64 = null;
const DELAYS = [80, 120, 160, 80, 120, 160, 80, 120, 160, 80, 120, 160];
const load = async () => {
  await openMenu();
  await page.setInputFiles('[data-tr="file"]', { name: 'walk.gif', mimeType: 'image/gif', buffer: Buffer.from(gifB64, 'base64') });
  await page.waitForSelector('[data-tr="make"]', { timeout: 30000 });
};

try {
  await boot();
  console.log('machine: ' + await machine(page));
  await mod('/modelcraft/dev/gif-write\\.js');
  gifB64 = await page.evaluate((delays) => {
    const G = window.__M['/modelcraft/dev/gif-write\\.js'], w = 120, h = 90;
    const frames = delays.map((_, i) => {
      const f = new Uint8ClampedArray(w * h * 4);
      const box = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f.set(c, (y * w + x) * 4); };
      box(5 + i * 8, 55, 25 + i * 8, 85, [220, 40, 40, 255]);
      box(5, 5, 8 + i * 6, 12, [40, 90, 220, 255]);
      return f;
    });
    const enc = G.gifEncoder({ w, h, palette: G.gifPalette(frames, { transparent: true }), delayMs: 100, loop: 0, transparent: true });
    frames.forEach((f, i) => enc.add(f, delays[i]));
    let s = ''; for (const b of enc.finish()) s += String.fromCharCode(b);
    return btoa(s);
  }, DELAYS);

  console.log('== import');
  ok(await page.evaluate(() => !!document.querySelector('[data-act="trace-frames"]')), 'the View menu has Trace a moving picture');
  await load();
  const info = await page.textContent('[data-tr="info"]');
  ok(/12 frames of 120 × 90 pixels, 1\.44 s/.test(info), 'the dialog says: ' + info);
  await shot('01-dialog.png');
  const before = await counts();
  await page.click('[data-tr="make"]');
  await page.waitForSelector('.mc-trace', { timeout: 30000 });
  await wait(1500);
  let c = await counts();
  ok(c.insts === 12 && c.tags === 12 && c.hidden === 11 && c.undo === before.undo + 1, `12 boards, 12 tags, one shown, one undo step (${JSON.stringify(c)})`);
  ok((await page.textContent('[data-tr="at"]')) === 'Frame 1 of 12', 'the strip says Frame 1 of 12');
  ok(await page.evaluate(() => { const h = window.modelcraft.host; const m = window.modelcraft.model; return h.path.length === 1 && m.root.insts.get(h.path[0]).tag.endsWith('Frame 01'); }), 'frame 1 is the open group');
  ok(await page.evaluate(() => { const M = window.modelcraft, r = M.trace.list()[0]; const all = r.frames.map((f) => f.delayMs).join(); const o = [...M.model.root.insts.values()].map((i) => i.m.join()); return all === '80,120,160,80,120,160,80,120,160,80,120,160' && new Set(o).size === 1; }), 'all boards at one place, delays kept');

  console.log('== see-through (top view)');
  await page.evaluate(() => { const M = window.modelcraft; M.cam.standard?.('top'); const r = M.trace.state().rec; M.cam.fit({ min: [r.o[0] - 0.3, r.o[1] - 0.3, 0], max: [r.o[0] + r.width + 0.3, r.o[1] + r.height + 0.3, 0.01] }); M.view.invalidate(); });
  await wait(1200);
  const clearAt = await screen(0.75, 0.75), redAt = await screen(0.12, 0.22);
  const bgPx = await pixel(await screen(1.12, 0.77)), seeThrough = await pixel(clearAt), red = await pixel(redAt);
  ok(Math.max(...[0, 1, 2].map((i) => Math.abs(bgPx[i] - seeThrough[i]))) <= 12, `a clear part of the board looks like the background (${seeThrough} / ${bgPx})`);
  ok(red[0] > red[2] + 60 && red[0] > red[1] + 60, `the red block is red (${red})`);
  await shot('02-frame1.png');

  console.log('== step to frame 5 and draw');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('.'); await wait(250); }
  ok((await page.textContent('[data-tr="at"]')) === 'Frame 5 of 12', 'period steps to frame 5');
  await page.keyboard.press(','); await wait(300);
  ok((await st()).i === 3, 'comma steps back');
  await drawLine([0.2, 0.4], [0.5, 0.45]);
  await page.keyboard.press('.'); await wait(400);
  await drawLine([0.2, 0.5], [0.8, 0.65]);
  let d5 = await frameDrawing(4);
  ok(d5.edges === 1 && d5.picFaces === 1 && d5.picEdges === 4, `the line is in frame 5's group, the picture is untouched (${JSON.stringify(d5)})`);

  console.log('== the picture is not picked or erased');
  const p = await screen(0.12, 0.22);
  await page.evaluate(() => window.modelcraft.tools.set('select'));
  await page.mouse.click(p.x, p.y); await wait(300);
  ok(await page.evaluate(() => window.modelcraft.host.sel.length === 0), 'a click on the picture selects nothing');
  await page.evaluate(() => window.modelcraft.tools.set('erase'));
  const edge = await screen(0.6, 0);
  await page.mouse.move(edge.x, edge.y); await page.mouse.down(); await page.mouse.up(); await wait(400);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await wait(400);
  await page.evaluate(() => window.modelcraft.tools.set('select'));
  d5 = await frameDrawing(4);
  ok(d5.picFaces === 1 && d5.picEdges === 4 && d5.insts === 1 && (await st()).i === 4, `the eraser leaves the picture (${JSON.stringify(d5)})`);

  console.log('== onion skin and copy frame');
  let o = (await st()).overlay;
  ok(o.some((x) => x.frame === 3 && x.kind === 'picture' && x.opacity < 1) && o.some((x) => x.frame === 5 && x.kind === 'picture') && o.every((x) => x.frame === 3 || x.frame === 5), 'onion 1 shows frames 4 and 6 faint', JSON.stringify(o));
  ok(o.some((x) => x.frame === 3 && x.kind === 'lines'), "frame 4's drawing is faint too");
  await page.click('[data-tr="copy"]'); await wait(600);
  ok((await frameDrawing(5)).edges === 1, 'Copy to next: frame 6 has the line');
  o = (await st()).overlay;
  ok(o.some((x) => x.frame === 5 && x.kind === 'lines'), 'and shows faint from frame 5');
  await page.selectOption('[data-tr="before"]', '2'); await wait(200);
  o = (await st()).overlay;
  const op = (k) => o.find((x) => x.frame === k && x.kind === 'picture')?.opacity;
  ok(op(2) < op(3), `opacity falls with distance (${op(3)} then ${op(2)})`);
  await shot('03-onion.png');
  await page.selectOption('[data-tr="before"]', '1');
  await page.evaluate(() => window.modelcraft.model.undo()); await wait(600);
  ok((await frameDrawing(5)).edges === 0 && (await st()).i === 4, 'one Undo takes the copy back, frame 5 stays current');
  await page.click('[data-tr="copy"]'); await wait(500);

  console.log('== play');
  await page.evaluate(() => window.modelcraft.trace.show(0)); await wait(400);
  await page.click('[data-tr="play"]');
  await wait(2200);
  const log = (await st()).log;
  await shot('04-play.png');
  const took = log.length > 12 ? log[12].at - log[0].at : 0;
  const sum = DELAYS.reduce((a, b) => a + b, 0);
  ok(log.slice(0, 12).map((x) => x.frame).join() === '0,1,2,3,4,5,6,7,8,9,10,11' && log[12]?.frame === 0, 'plays 12 frames in order and loops');
  ok(took > sum * 0.85 && took < sum * 1.15, `12 frames took ${took.toFixed(0)} ms, the delays add to ${sum} ms`);
  await page.click('[data-tr="play"]'); await wait(400);
  ok(!(await st()).playing, 'Stop stops');

  console.log('== draw on every frame, flipbook');
  await page.evaluate(() => { window.modelcraft.trace.show(0); }); await wait(300);
  await drawLine([0.1, 0.85], [0.9, 0.85]);
  await page.click('[data-tr="copyall"]'); await wait(800);
  const saveAs = async (set) => {
    await page.click('[data-tr="save"]');
    await page.waitForSelector('[data-tr="write"]');
    await set?.();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-tr="write"]')]);
    return fs.readFileSync(await dl.path());
  };
  const gif = await saveAs();
  fs.writeFileSync(path.join(OUT, 'flipbook.gif'), gif);
  const g = readGif(gif);
  ok(g.frames.length === 12 && g.frames.map((f) => f.delayMs).join() === DELAYS.join() && g.width === 120 && g.height === 90, `GIF: 12 frames, same delays, ${g.width} x ${g.height}`);
  // the line at 0.85 up = row 13.5 of 90: dark pixels along it in every frame
  const dark = g.frames.map((f) => { let n = 0; for (let x = 12; x < 108; x++) { let hit = false; for (let y = 11; y <= 16; y++) { const i = (y * g.width + x) * 4; if (f.rgba[i + 3] && f.rgba[i] + f.rgba[i + 1] + f.rgba[i + 2] < 200) hit = true; } if (hit) n++; } return n; });
  ok(dark.every((n) => n > 80), 'the line is in every frame: dark columns ' + dark.join(' '));
  ok(g.frames[0].rgba[(70 * 120 + 10) * 4] > 180 && g.frames[0].rgba[(70 * 120 + 10) * 4 + 2] < 90, 'the picture is under the drawing');
  const see = readGif(await saveAs(async () => { await page.selectOption('[data-tr="what"]', 'mine'); await page.check('[data-tr="seethrough"]'); }));
  ok(see.frames[0].rgba[(70 * 120 + 10) * 4 + 3] === 0 && see.frames[0].rgba.filter((v, i) => i % 4 === 3 && v === 255).length > 80, 'see-through, my drawing only: the picture is gone, the line stays');

  await page.click('[data-tr="save"]'); await page.waitForSelector('[data-tr="write"]'); await wait(800);
  const mp4Off = await page.evaluate(() => document.querySelector('[data-tr="format"] option[value="mp4"]').disabled);
  await shot('05-save.png');
  if (mp4Off) ok(false, 'MP4 is greyed in this browser: ' + await page.textContent('[data-tr="mp4note"]'));
  else {
    await page.selectOption('[data-tr="format"]', 'mp4');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-tr="write"]')]);
    const mp4 = fs.readFileSync(await dl.path());
    fs.writeFileSync(path.join(OUT, 'flipbook.mp4'), mp4);
    const at = mp4.indexOf('mvhd'), scale = mp4.readUInt32BE(at + 16), dur = mp4.readUInt32BE(at + 20) / scale;
    ok(Math.abs(dur - 1.44) <= 0.05, `MP4 header: ${dur} s (the delays add to 1.44 s)`);
    const played = await page.evaluate(async (b64) => {
      const v = document.createElement('video'); v.muted = true; v.src = 'data:video/mp4;base64,' + b64;
      await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('video ' + v.error?.message)); });
      await v.play(); await new Promise((r) => { v.onended = r; setTimeout(r, 4000); });
      return { d: v.duration, w: v.videoWidth, h: v.videoHeight, t: v.currentTime };
    }, mp4.toString('base64')).catch((e) => ({ error: e.message }));
    ok(played.t > 1.3 && played.w === 120, 'the MP4 plays in the browser: ' + JSON.stringify(played));
  }

  console.log('== Done, save, reopen, continue');
  await page.click('[data-tr="done"]'); await wait(600);
  c = await counts();
  ok(!(await page.$('.mc-trace')) && c.hidden === 11 && await page.evaluate(() => window.modelcraft.host.path.length === 0 && window.modelcraft.model.folders.every((f) => !f.locked)), 'Done: strip gone, tags as before, picture unlocked');
  const file = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  ok(/"trace"/.test(file) && c.images === 12, `the file holds the tracing and ${c.images} pictures (${(file.length / 1024).toFixed(0)} KB)`);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  page.on('dialog', (d) => d.accept());
  await boot();
  await page.evaluate((file) => {
    const dt = new DataTransfer(); dt.items.add(new File([file], 'walk.modelcraft', { type: 'application/json' }));
    document.querySelector('[data-stage]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, file);
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size === 12, null, { timeout: 30000 });
  await wait(1500);
  console.log('  state after reopening: ' + await page.evaluate(() => { const M = window.modelcraft, d = M.docData().forAddon('trace').data('list'); return JSON.stringify({ file: M.fileName, raw: d && d.map((x) => ({ n: x.name, f: x.frames.length })), tags: M.model.tags.length, first: [...M.model.root.insts.values()].slice(0, 2).map((i) => ({ tag: i.tag, def: i.def, inner: [...M.model.def(i.def).insts.values()].map((q) => q.def) })), pic: d && d[0].frames[0].pic }); }));
  await openMenu();
  const cont = await page.textContent('[data-tr="continue"]', { timeout: 8000 });
  ok(/Continue walk \(12 frames\)/.test(cont), 'after reopening: ' + cont);
  await page.click('[data-tr="continue"]'); await page.waitForSelector('.mc-trace');
  await page.evaluate(() => window.modelcraft.trace.show(5)); await wait(1200);
  ok((await frameDrawing(5)).edges === 2, 'frame 6 still has both lines');
  await page.evaluate(() => { const M = window.modelcraft; M.cam.standard?.('top'); M.view.invalidate(); }); await wait(800);
  const see2 = await pixel(await screen(0.9, 0.25));
  ok(Math.min(see2[0], see2[1], see2[2]) > 0, 'reopened boards draw', String(see2));
  await shot('06-reopened.png');
  await page.click('[data-tr="done"]');

  console.log('== a plain picture and a refusal');
  await boot();
  await openMenu();
  await page.setInputFiles('[data-tr="file"]', { name: 'x.gif', mimeType: 'image/gif', buffer: Buffer.from('not a gif at all') });
  await wait(600);
  ok(/not a GIF/.test(await page.textContent('[data-tr="msg"]')), 'a file that is not a GIF is refused in words');
  await page.evaluate(() => document.querySelector('.mc-trace-dlg').close());
  console.log('== upright board, clear, pictures off, the other flipbook choices');
  await boot();
  await load();
  await page.selectOption('[data-tr="plane"]', 'camera');
  await page.click('[data-tr="make"]'); await page.waitForSelector('.mc-trace'); await wait(1000);
  const up = (await st()).rec;
  ok(Math.abs(up.v[2] - 1) < 1e-6 && Math.abs(up.o[2]) < 1e-6, 'the upright board stands on the ground');
  const redUp = await pixel(await screen(0.12, 0.22));
  ok(redUp[0] > redUp[1] + 60, `the upright picture is the right way up (${redUp})`);
  await drawLine([0.2, 0.6], [0.8, 0.6]);
  ok((await frameDrawing(0)).edges === 1, 'a line drawn on the upright board is in frame 1');
  await shot('07-upright.png');
  await page.uncheck('[data-tr="pics"]'); await wait(700);
  const off = await pixel(await screen(0.12, 0.22));
  ok(!(off[0] > off[1] + 60), `Pictures off hides the picture (${off})`);
  await page.check('[data-tr="pics"]'); await wait(500);
  await page.click('[data-tr="copyall"]'); await wait(700);
  const cam2 = readGif(await saveAs(async () => {
    await page.selectOption('[data-tr="view"]', 'camera'); await page.selectOption('[data-tr="size"]', '2');
    await page.selectOption('[data-tr="timing"]', 'typed'); await page.fill('[data-tr="delay"]', '200'); await page.uncheck('[data-tr="loop"]');
  }));
  fs.writeFileSync(path.join(OUT, 'camera-frame.json'), JSON.stringify({ w: cam2.width, h: cam2.height }));
  const reds = cam2.frames[0].rgba.filter((v, i) => i % 4 === 0 && v > 180 && cam2.frames[0].rgba[i + 1] < 90).length;
  ok(cam2.width === 240 && cam2.frames.length === 12 && cam2.frames.every((f) => f.delayMs === 200) && cam2.loop === null && reds > 20, `current view, double size, 200 ms, once: ${cam2.width} x ${cam2.height}, ${reds} red pixels`);
  await page.click('[data-tr="clear"]'); await wait(600);
  ok((await frameDrawing(0)).edges === 0 && (await frameDrawing(0)).picFaces === 1 && (await frameDrawing(1)).edges === 1, 'Clear my drawing: this frame only, the picture stays');
  await page.click('[data-tr="done"]');

  console.log('== one Undo takes the whole tracing');
  await boot();
  await load();
  await page.click('[data-tr="make"]'); await page.waitForSelector('.mc-trace'); await wait(800);
  await page.evaluate(() => window.modelcraft.model.undo()); await wait(800);
  c = await counts();
  ok(c.insts === 0 && c.tags === 0 && !(await page.$('.mc-trace')), `after one Undo: ${JSON.stringify(c)}, strip gone`);
} catch (e) { fail++; console.log('  FAIL threw: ' + e.stack); await shot('99-fail.png').catch(() => {}); }
if (limited.size) console.log('  note: rate limited (429): ' + [...limited].slice(0, 8).join(' '));
ok(!problems.length, 'no page errors', problems.slice(0, 5).join(' | '));
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
