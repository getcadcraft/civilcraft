#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1085-gif.mjs — MW.1085 (the shadow study saved as one looping GIF) in the real /lab page, headless. A 10 x 8 m house with a place set,
 * Sun shadows on in the plan; the study 08:00 to 18:00 every 60 minutes as a GIF (read back block by block: size, frames, delay, loop, and decoded
 * with the browser's ImageDecoder where it has one), through the year, the south elevation, Cancel in a 96 frame run, and the pictures output still working.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1085 --lab -- tools/bimcraft-test/browser-mw1085-gif.mjs [--shots <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, reducedMotion: 'reduce' });
const problems = [], notMine = [];
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() !== 'error') return; if (/status of 429/.test(m.text())) { notMine.push(m.text()); return; } problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { if (e.message === 'Unexpected end of input') { notMine.push(e.message); return; } problems.push('pageerror: ' + e.message); });
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 });
const E = '/assets/apps/bimcraft/dev/';
const txt = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);

/** Walk the GIF's blocks: { sig, w, h, loop, frames: [{ delay, data }] }. */
function readGif(b) {
  const sig = Buffer.from(b.subarray(0, 6)).toString('latin1'), w = b[6] | b[7] << 8, h = b[8] | b[9] << 8;
  let at = 13 + (b[10] & 0x80 ? 3 * (1 << ((b[10] & 7) + 1)) : 0), loop = null, delay = 0;
  const frames = [];
  const skip = () => { while (b[at]) at += b[at] + 1; at++; };
  while (at < b.length && b[at] !== 0x3b) {
    if (b[at] === 0x21) {
      const label = b[at + 1];
      if (label === 0xf9) delay = b[at + 4] | b[at + 5] << 8;
      if (label === 0xff && Buffer.from(b.subarray(at + 3, at + 14)).toString() === 'NETSCAPE2.0') loop = b[at + 16] | b[at + 17] << 8;
      at += 2; if (label === 0xff) { at += b[at] + 1; } else if (label === 0xf9) { at += b[at] + 1; }
      skip();
    } else if (b[at] === 0x2c) {
      const start = at; at += 10; if (b[at - 1] & 0x80) at += 3 * (1 << ((b[at - 1] & 7) + 1));
      at++; skip(); frames.push({ delay, data: b.subarray(start, at) });
    } else break;
  }
  return { sig, w, h, loop, frames };
}
const t0 = Date.now();
const tmp = os.tmpdir();
try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Gif'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await waitStatus(/^New building Gif/);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
  console.log('== 1. a 10 x 8 m house with a place set; Sun shadows on');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), MW = await import(E + 'model-walls.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [10000, 0] }, { a: [10000, 0], b: [10000, 8000] }, { a: [10000, 8000], b: [0, 8000] }, { a: [0, 8000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 200), height: 3000 }), { label: 'Walls', verb: 'Drew' });
  }, E);
  await settled();
  await page.evaluate(async (E) => {
    const { ModelWriter } = await import(E + 'model-write.js'); const A = window.bimcraftPicture.ext;
    const comp = (deg) => { const sgn = deg < 0 ? -1 : 1; let a = Math.abs(deg); const d = Math.floor(a); a = (a - d) * 60; const m = Math.floor(a); a = (a - m) * 60; const s = Math.floor(a); return [sgn * d, sgn * m, sgn * s, Math.round((a - s) * 1e6) * sgn]; };
    A.commit((ed) => { const w = new ModelWriter(ed.W, ed.api, ed.mid); return w.run(() => { const id = ed.api.GetLineIDsWithType(ed.mid, ed.W.IFCSITE).get(0); const s = w.touch(id); s.RefLatitude = comp(47); s.RefLongitude = comp(8); w.write(s); return { id }; }); }, { label: 'Place', verb: 'Set' });
  }, E);
  await settled();
  await page.evaluate(() => window.bimcraftPicture.ext.fitPlan());
  await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(500);
  await page.fill('[data-sun-pdate]', '2026-06-21'); await page.dispatchEvent('[data-sun-pdate]', 'change'); await page.waitForTimeout(2500); await settled();

  const openStudy = async (kind, out, from, to, step) => {
    await page.click('[data-sun-study]');
    await page.waitForSelector('[data-study][open]');
    await page.selectOption('[data-study-kind]', kind);
    await page.fill('[data-study-date]', '2026-06-21');
    if (kind === 'day') { await page.fill('[data-study-from]', from); await page.fill('[data-study-to]', to); await page.fill('[data-study-step]', String(step)); }
    await page.selectOption('[data-study-out]', out);
  };
  const outs = await (async () => { await page.click('[data-sun-study]'); await page.waitForSelector('[data-study][open]'); const o = await page.$$eval('[data-study-out] option', (os) => os.map((x) => x.value + ':' + x.textContent)); await page.keyboard.press('Escape'); await page.waitForTimeout(400); return o; })();
  ok(outs.join('|') === 'zip:Numbered pictures in a zip|video:One video file|gif:One looping GIF|sheet:One new sheet of small views', 'the output list has the GIF after the video: ' + outs.join(' | '));

  console.log('== 2. plan, through a day 08:00 to 18:00 every 60 minutes, One looping GIF');
  await openStudy('day', 'gif', '08:00', '18:00', 60);
  await shot('1-dialog');
  const [dg] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-study-run]')]);
  const gfile = path.join(tmp, 'mw1085-' + process.pid + '.gif'); await dg.saveAs(gfile);
  const gbytes = fs.readFileSync(gfile);
  ok(/^Gif - shadow study\.gif$/.test(dg.suggestedFilename()), 'the file is ' + dg.suggestedFilename());
  const G = readGif(gbytes);
  ok(G.sig === 'GIF89a', 'first six bytes: ' + G.sig);
  ok(G.frames.length === 11, 'eleven frames: ' + G.frames.length);
  ok(G.w > 0 && G.w <= 900 && G.h > 0, 'logical size ' + G.w + ' x ' + G.h + ' (at most 900 wide)');
  ok(G.loop === 0, 'loop count 0 (for ever): ' + G.loop);
  ok(G.frames.every((f) => f.delay === 50), 'every frame holds 50 hundredths: ' + [...new Set(G.frames.map((f) => f.delay))].join(','));
  ok(!G.frames[0].data.equals(G.frames[5].data), 'frame 1 and frame 6 differ (the shadow moved)');
  await page.waitForTimeout(600);
  ok(/GIF written with 11 frames/.test(await txt('[data-status]') || ''), 'status: ' + await txt('[data-status]'));
  fs.writeFileSync(path.join(SHOTS || tmp, 'study-plan.gif'), gbytes);
  const dec = await page.evaluate(async (b64) => {
    if (typeof ImageDecoder === 'undefined') return { none: true };
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), d = new ImageDecoder({ data: bin, type: 'image/gif' });
    await d.tracks.ready;
    const count = d.tracks.selectedTrack.frameCount, grab = async (i) => {
      const { image } = await d.decode({ frameIndex: i }), c = new OffscreenCanvas(image.displayWidth, image.displayHeight), g = c.getContext('2d'); g.drawImage(image, 0, 0);
      const w = c.width, h = c.height, label = g.getImageData(0, 0, Math.round(w * 0.3), Math.round(h * 0.07)).data, all = g.getImageData(0, 0, w, h).data;
      let dark = 0; for (let i2 = 0; i2 < label.length; i2 += 4) if (label[i2] < 90 && label[i2 + 1] < 90) dark++;
      let sum = 0; for (let i2 = 0; i2 < all.length; i2 += 4) sum += all[i2] + all[i2 + 1] * 3;
      image.close(); return { dark, sum, w, h };
    };
    return { count, f0: await grab(0), f5: await grab(5), loopOk: d.tracks.selectedTrack.animated };
  }, gbytes.toString('base64'));
  if (dec.none) console.log('  (no ImageDecoder in this browser: block read only)');
  else {
    ok(dec.count === 11 && dec.loopOk, 'ImageDecoder reads 11 frames, animated: ' + dec.count);
    ok(dec.f0.dark > 20, 'the date and time label is in the top left of frame 1: ' + dec.f0.dark + ' dark pixels');
    ok(dec.f0.sum !== dec.f5.sum, 'decoded pixels of frame 1 and frame 6 differ');
  }
  fs.rmSync(gfile, { force: true });

  console.log('== 3. the pictures output still works (zip, 3 frames)');
  await openStudy('day', 'zip', '08:00', '16:00', 240);
  const [dz] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.click('[data-study-run]')]);
  const zf = path.join(tmp, 'mw1085-' + process.pid + '.zip'); await dz.saveAs(zf);
  const zip = fs.readFileSync(zf); fs.rmSync(zf, { force: true });
  ok(/shadow study\.zip$/.test(dz.suggestedFilename()) && zip.readUInt32LE(0) === 0x04034b50, 'zip downloads: ' + dz.suggestedFilename());
  await page.waitForTimeout(600);

  console.log('== 4. through the year: 12 frames');
  await openStudy('year', 'gif');
  const [dy] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-study-run]')]);
  const yf = path.join(tmp, 'mw1085y-' + process.pid + '.gif'); await dy.saveAs(yf);
  const Y = readGif(fs.readFileSync(yf)); fs.rmSync(yf, { force: true });
  ok(Y.sig === 'GIF89a' && Y.frames.length === 12, 'through the year gives 12 frames: ' + Y.frames.length);
  await page.waitForTimeout(600);

  console.log('== 5. Cancel in a 96 frame run: no file, the status says stopped, the dialog works again');
  await openStudy('day', 'gif', '00:00', '23:45', 15);
  let got = false; const onDl = () => { got = true; }; page.on('download', onDl);
  await page.click('[data-study-run]');
  await page.waitForFunction(() => /Working|working|\d+ of \d+/.test(document.querySelector('[data-study-note]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-study-cancel]');
  await page.waitForFunction(() => /stopped/i.test(document.querySelector('[data-study-note]')?.textContent || ''), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  ok(!got, 'no file written');
  ok(/stopped/i.test(await txt('[data-study-note]') || ''), 'the note says: ' + await txt('[data-study-note]'));
  ok(await page.evaluate(() => !document.querySelector('[data-study-run]').disabled), 'Make the study works again');
  page.off('download', onDl);
  await page.click('[data-study-cancel]'); await page.waitForTimeout(500);

  console.log('== 6. the south elevation as a GIF');
  await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'); const A = window.bimcraftPicture.ext, south = A.S.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
    A.commit(OPS.placeOpening({ wall: south.guid, typeKey: 'win-fixed', offset: Math.abs(south.a[0] - 4500), face: 'left', sill: 700 }), { label: 'Window', verb: 'Placed' });
  }, E);
  await settled(); await page.waitForTimeout(2500);
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.waitForSelector('[data-ev-dialog][data-ev-key="elevation:south"]', { timeout: 30000 });
  await page.waitForSelector('[data-sun-bar]:not([hidden])', { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.check('[data-sun-on]'); await settled(); await page.waitForTimeout(2500); await settled();
  await openStudy('day', 'gif', '08:00', '16:00', 120);
  const [de] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-study-run]')]);
  const ef = path.join(tmp, 'mw1085e-' + process.pid + '.gif'); await de.saveAs(ef);
  const Eg = readGif(fs.readFileSync(ef)); if (SHOTS) fs.copyFileSync(ef, path.join(SHOTS, 'study-elevation.gif')); fs.rmSync(ef, { force: true });
  ok(Eg.sig === 'GIF89a' && Eg.frames.length === 5 && Eg.loop === 0 && Eg.w <= 900, 'elevation GIF: 5 frames, ' + Eg.w + ' x ' + Eg.h);
  ok(!Eg.frames[0].data.equals(Eg.frames[2].data), 'its frames differ');
  console.log('== done in ' + Math.round((Date.now() - t0) / 1000) + ' s');
} catch (e) { fail++; console.log('FAIL exception: ' + e.message.split('\n')[0]); await shot('zz-fail').catch(() => {}); }
await browser.close();
if (problems.length) { fail++; console.log('PROBLEMS:\n  ' + problems.slice(0, 8).join('\n  ')); }
if (notMine.length) console.log('not counted: ' + notMine.length);
console.log(`browser mw1085: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
