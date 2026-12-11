#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-457-1209.mjs: Mold from a solid (MW.457), headless Chromium at /lab/modelcraft. A knob (stem and sphere top) as a solid:
 * Mold from a solid pulled up (no red) and sideways (red, with an area); Make with a 6 mm wall, 1.5 % shrink, cone keys: two closed
 * halves, the block 1.5 % larger than the knob; laid open; a pouring frame with a 5 mm wall on a cube (volume by hand); Undo once;
 * the model written out and read back keeps the halves as solids.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-457-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import { ok, start, problems } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
page.on('pageerror', (e) => console.log('STACK', e.stack.split('\n').slice(0, 9).join('\n')));
await page.selectOption('[data-units]', 'm');
const info = () => ev(async () => {
  const M = window.__M, m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d); return { id, name: d.name, lo: b.min, hi: b.max, closed: si.closed, volume: Math.abs(si.volume) }; });
});
// the knob: a stem 8 mm in radius and 30 mm up, a sphere of 15 mm radius on top, as one solid
await ev(async () => {
  const PS = await window.__load('print-solid\\.js'), mc = window.modelcraft;
  const R = 0.015, zc = 0.045, r0 = 0.008, z0 = zc - Math.sqrt(R * R - r0 * r0), prof = [[0, 0], [r0, 0], [r0, z0]];
  const a0 = Math.atan2(z0 - zc, r0);
  for (let i = 1; i <= 16; i++) { const a = a0 + (Math.PI / 2 - a0) * i / 16; prof.push([i === 16 ? 0 : R * Math.cos(a), zc + R * Math.sin(a)]); }
  const n = 32, tris = [];
  const P = (i, k) => { const a = 2 * Math.PI * k / n; return [prof[i][0] * Math.cos(a), prof[i][0] * Math.sin(a), prof[i][1]]; };
  for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < n; k++) {
    const a = P(i, k), b = P(i, k + 1), c = P(i + 1, k + 1), d = P(i + 1, k);
    if (i === 0) tris.push([a, c, d]); else if (i + 2 === prof.length) tris.push([a, b, c]); else tris.push([a, b, c], [a, c, d]);
  }
  mc.model.change('knob', (m) => {
    const r = PS.solidFromTris(m, tris, 'Knob');
    if (!r.def) throw new Error('knob not solid ' + r.why);
    m.place(m.root, r.def.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });
  mc.afterHistory(); mc.view.invalidate();
});
let list = await info();
ok(list.length === 1 && list[0].closed, 'a knob drawn as a closed solid', JSON.stringify(list));
const knob = list[0], knobV = knob.volume;
const open = async (sel) => {
  await ev((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel.map((id) => ({ t: 'i', id }))); window.ccInput.run('edit.mold'); }, sel);
  await page.waitForSelector('dialog[data-dialog="mold"][open]', { timeout: 20000 });
};
const red = () => page.evaluate(() => document.querySelectorAll('dialog[data-dialog="mold"] svg [data-red]').length);
const text = (k) => page.textContent('dialog[data-dialog="mold"] [data-mold="' + k + '"]');
const setv = async (k, v) => { await page.fill('dialog[data-dialog="mold"] [data-mold="' + k + '"]', v); };
const sel = (k, v) => page.selectOption('dialog[data-dialog="mold"] [data-mold="' + k + '"]', v);

// 1: pull up: nothing caught; pull sideways with the plane off the axis: faces turn red, with an area
await open([knob.id]);
await shot('457-1-dialog');
ok(await red() === 0, 'pull up: no red faces');
ok(/releases/.test(await text('under')), 'pull up: the line says every face releases (' + await text('under') + ')');
await sel('pull', 'x+');
await frame();
const sideRed = await red();
console.log('  sideways, plane through the axis: red polygons ' + sideRed + ', ' + (await text('under')));
await setv('plane', '23 mm');   // 23 mm from the lowest point along x: 8 mm off the axis, through the stem and the sphere
await frame();
const off = await red();
ok(off > 0, 'pull sideways, plane off the axis: faces turn red (' + off + ' polygons)');
ok(/\d+(\.\d+)? (mm²|cm²)/.test(await text('under')), 'the caught area is shown: ' + await text('under'));
await shot('457-1-sideways-red');
await sel('pull', 'z+');
await frame();
ok(await red() === 0, 'back to up: red gone again');

// 2: make: 6 mm wall, 1.5 % shrink, cone keys, closed in place
await setv('wall', '6 mm'); await setv('shrink', '1.5');
await sel('key', 'cone'); await sel('layout', 'place');
await shot('457-2-dialog');
await page.click('dialog[data-dialog="mold"] [data-mold="apply"]');
await page.waitForSelector('dialog[data-dialog="mold"]', { state: 'detached' });
await frame();
list = await info();
const halves = list.filter((x) => /mold/.test(x.name));
console.log('  list: ' + JSON.stringify(list.map((x) => [x.name, x.closed])) + ' problems: ' + problems.join(' / ') + ' status: ' + (await page.evaluate(() => [...document.querySelectorAll('[role=status],[data-status],.mc-status')].map((e) => e.textContent.trim()).filter(Boolean).join(' ¦ ').slice(0, 600))));
ok(halves.length === 2 && halves.every((h) => h.closed), 'two halves, each a closed solid: ' + halves.map((h) => h.name + ' ' + (h.volume * 1e6).toFixed(2) + ' ml').join(' | '));
ok(list.some((x) => x.id === knob.id), 'the knob is kept');
const lo = [0, 1, 2].map((k) => Math.min(...halves.map((h) => h.lo[k]))), hi = [0, 1, 2].map((k) => Math.max(...halves.map((h) => h.hi[k])));
const want = 0.06 * 1.015 + 0.012;
ok(Math.abs((hi[2] - lo[2]) - want) < 2e-6, 'block height = knob 60 mm x 1.015 + 2 x 6 mm = ' + (want * 1000).toFixed(3) + ' mm (' + ((hi[2] - lo[2]) * 1000).toFixed(3) + ')');
const sum = halves.reduce((a, h) => a + h.volume, 0), block = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
const cavity = block - sum;
ok(cavity > knobV * 1.015 ** 3 * 0.97 && cavity < knobV * 1.015 ** 3 * 1.2, 'cavity (block - halves, with the hole and vent) = ' + (cavity * 1e6).toFixed(2) + ' ml, knob x 1.015^3 = ' + (knobV * 1.015 ** 3 * 1e6).toFixed(2) + ' ml');
await shot('457-2-made');
await ev(() => window.modelcraft.model.undo()); await frame();
list = await info();
ok(list.length === 1 && Math.abs(list[0].volume - knobV) < 1e-12, 'undo once: the mold is gone, the knob unchanged');

// 3: lay open, with the keys and the sockets; the pour hole and a vent at the top
await open([knob.id]);
await setv('wall', '6 mm'); await setv('shrink', '1.5'); await sel('key', 'cone'); await sel('layout', 'open'); await sel('vent', 'top');
await page.click('dialog[data-dialog="mold"] [data-mold="apply"]');
await page.waitForSelector('dialog[data-dialog="mold"]', { state: 'detached' });
await frame();
list = await info();
const h2 = list.filter((x) => /mold/.test(x.name)), a = h2.find((x) => /lower/.test(x.name)), b = h2.find((x) => /upper/.test(x.name));
ok(h2.length === 2 && h2.every((h) => h.closed), 'laid open: two closed halves');
const apart = [0, 1].some((k) => b.lo[k] > a.hi[k] + 1e-6 || a.lo[k] > b.hi[k] + 1e-6);
ok(apart, 'laid open: the halves lie side by side, not on each other');
const msg = await page.evaluate(() => document.body.innerText.match(/Mold made with[^\n]*/)?.[0] || '');
ok(/with 4 of 4 keys/.test(msg), 'the message: ' + msg);
await ev(async () => { const mc = window.modelcraft; mc.cam.persp = false; mc.cam.target = [0, 0, 0.03]; mc.cam.eye = [0.25, -0.25, 0.2]; mc.view.invalidate(); });
await frame(); await shot('457-3-open');
// the halves differ in volume by the keys and sockets and the channels: the lower holds the keys (more than half the material round the cut)
console.log('  lower ' + (a.volume * 1e6).toFixed(2) + ' ml, upper ' + (b.volume * 1e6).toFixed(2) + ' ml');
// save and reopen: the file written out and read back keeps the halves as solids
const kept = await ev(() => { const mc = window.modelcraft, j = JSON.parse(JSON.stringify(mc.model.toJSON())); mc.model.load(j); mc.afterHistory?.(); return true; });
list = await info();
ok(kept && list.filter((x) => /mold/.test(x.name) && x.closed).length === 2, 'written out and read back: both halves are still solids');

// 4: the pouring frame, a 50 mm cube, 5 mm wall, floor and clearance
await ev(() => { window.__box([0.5, 0, 0], [0.55, 0.05, 0.05]); });
list = await info();
const cube = list.find((x) => Math.abs(x.volume - 0.05 ** 3) < 1e-9 && !/mold/.test(x.name));
ok(!!cube, 'a 50 mm cube drawn');
await open([cube.id]);
await sel('mode', 'frame');
await setv('fwall', '5 mm'); await setv('ffloor', '5 mm'); await setv('fclear', '5 mm');
await frame();
const fl = await text('line');
const by = (0.06 * 0.06 * 0.055 - 0.05 ** 3) * 1e6;
ok(fl.includes(by.toFixed(1) + ' ml'), 'silicone volume line: ' + fl + ' (by hand ' + by.toFixed(3) + ' ml = ' + (by * 1e-6 / 1.6387064e-5).toFixed(2) + ' in³)');
await shot('457-4-frame-dialog');
await page.click('dialog[data-dialog="mold"] [data-mold="apply"]');
await page.waitForSelector('dialog[data-dialog="mold"]', { state: 'detached' });
await frame();
list = await info();
const fr = list.find((x) => /pouring frame/.test(x.name));
ok(!!fr && fr.closed && Math.abs(fr.volume - (0.07 * 0.07 * 0.06 - 0.06 * 0.06 * 0.055)) < 1e-8, 'the open box is a closed solid of the right volume' + (fr ? ' ' + (fr.volume * 1e6).toFixed(2) + ' ml' : ''));
await ev(() => window.modelcraft.model.undo()); await frame();
list = await info();
ok(!list.some((x) => /pouring frame/.test(x.name)) && list.some((x) => x.id === cube.id), 'undo once: the frame is gone, the cube kept');
await shot('457-5-end');
await finish('browser-mw-457-1209');
