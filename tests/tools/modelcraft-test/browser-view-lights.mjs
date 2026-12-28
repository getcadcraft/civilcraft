#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-lights.mjs — MW.1729 on /lab/modelcraft: Settings › 3D look › Light sources.
 *   node tools/modelcraft-test/browser-view-lights.mjs        (on the lab server, as root; MW_PHASE=1 or 2 for one half)
 */
import fs from 'node:fs';
import path from 'node:path';
import { start, ok, OUT, problems } from './mw-1209-lib.mjs';
import { showSetting } from '../shell-test/show-setting.mjs';

const PHASE = process.env.MW_PHASE || '';
const T = await start({ viewport: { width: 1000, height: 700 } });
const { ev, frame, page, shot } = T;

const scene = () => ev(() => {
  const M = window.__M, v = window.modelcraft.view;
  window.__box([0, 0, 0], [2, 1.5, 1]);
  window.modelcraft.model.change('cyl', (m) => {   // a post beside the box
    const f0 = new Set(m.root.faces.keys()), pts = Array.from({ length: 32 }, (_, i) => [3.2 + 0.6 * Math.cos(i / 16 * Math.PI), 0.7 + 0.6 * Math.sin(i / 16 * Math.PI), 0]);
    M.addPolygon(m.root, pts, [0, 0, 1]);
    M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), 1.8);
  });
  window.__cam = () => v.cam.set({ eye: [6.5, -6, 4.5], target: [1.8, 0.7, 0.7], fov: 35, persp: false });
  window.__cam(); v.invalidate();
});
const grab = () => ev(() => { const v = window.modelcraft.view; v.draw(); return v.gl.toDataURL('image/png'); });
const background = () => ev(() => { const v = window.modelcraft.view; v.draw(); v.root.visible = false; v.draw(); const u = v.gl.toDataURL('image/png'); v.root.visible = true; v.draw(); return u; });
const save = (n, u) => fs.writeFileSync(path.join(OUT, 'lights-' + n + '.png'), Buffer.from(u.split(',')[1], 'base64'));
// brightness of the model's pixels (those that differ from the empty picture): mean, left and right of the middle, the darkest third of `ref`
const stats = (bg, ref, url) => ev(async ([bg, ref, url]) => {
  const read = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return { w: i.width, h: i.height, d: x.getImageData(0, 0, i.width, i.height).data }; };
  const b = await read(bg), p = await read(ref), q = await read(url), list = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const i = (y * p.w + x) * 4, s = p.d[i] + p.d[i + 1] + p.d[i + 2];
    if (s > 200 && Math.max(Math.abs(p.d[i] - b.d[i]), Math.abs(p.d[i + 1] - b.d[i + 1]), Math.abs(p.d[i + 2] - b.d[i + 2])) > 8) list.push([x, s / 3, (q.d[i] + q.d[i + 1] + q.d[i + 2]) / 3]);
  }
  const mid = list.map((a) => a[0]).sort((a, b) => a - b)[list.length >> 1];
  const dark = list.slice().sort((a, b) => a[1] - b[1]).slice(0, Math.floor(list.length / 3));
  const mean = (a) => +(a.reduce((s, x) => s + x[2], 0) / a.length).toFixed(1);
  return { n: list.length, mean: mean(list), left: mean(list.filter((a) => a[0] < mid)), right: mean(list.filter((a) => a[0] >= mid)), shadow: mean(dark) };
}, [bg, ref, url]);
const differ = (a, b) => ev(async ([a, b]) => {
  const read = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
  const p = await read(a), q = await read(b); let n = 0;
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) n++;
  return n + Math.abs(p.length - q.length);
}, [a, b]);
const openSet = async () => {
  if (!(await page.locator('dialog[data-app-settings][open]').count())) { await page.click('[data-settings-open]'); await page.waitForSelector('dialog[data-app-settings][open]'); }
  await showSetting(page, '[data-view-lights]');
};
const ctl = (name, field) => page.locator(`[data-view-lights] [data-vl-light="${name}"][data-vl-field="${field}"]`);
const tick = async (name, on) => { await openSet(); await ctl(name, 'on').setChecked(on); await frame(); };
const slide = async (name, field, v) => { await openSet(); await ctl(name, field).fill(String(v)); await frame(); };
const fixTo = async (name, v) => { await openSet(); await page.locator(`[data-view-lights] input[name="vlFollow-${name}"][value="${v}"]`).check(); await frame(); };
const press = async (set) => { await openSet(); await page.click(`[data-view-lights] [data-vl-set="${set}"]`); await frame(); };
const lamps = () => ev(() => { const v = window.modelcraft.view, r = (l) => (l.visible ? +l.intensity.toFixed(3) : 0); return { main: r(v.sunLight), fill: r(v.fillLight), back: r(v.backLight), around: +v.hemi.intensity.toFixed(3), sun: v.sunLight.position.toArray().map((x) => +x.toFixed(2)), stored: JSON.parse(localStorage.getItem('modelcraft.settings') || '{}').lights3d }; });
// a point on the front face of the box (normal -Y), and the colour drawn there now
const POINT = [1, 0, 0.5];
const at = (pt = POINT) => ev((pt) => {
  const v = window.modelcraft.view; v.draw();
  const s = v.cam.project(pt), c = document.createElement('canvas'); c.width = v.gl.width; c.height = v.gl.height;
  const x = c.getContext('2d'); x.drawImage(v.gl, 0, 0);
  const k = v.gl.width / v.gl.clientWidth, d = x.getImageData(Math.round((s.x ?? s[0]) * k), Math.round((s.y ?? s[1]) * k), 1, 1).data;
  return Math.round((d[0] + d[1] + d[2]) / 3);
}, pt);
const turn = (deg) => ev((deg) => { const v = window.modelcraft.view, a = deg * Math.PI / 180, t = [1.8, 0.7, 0.7], x = 6.5 - t[0], y = -6 - t[1]; v.cam.set({ eye: [t[0] + x * Math.cos(a) - y * Math.sin(a), t[1] + x * Math.sin(a) + y * Math.cos(a), 4.5], target: t, fov: 35, persp: false }); v.invalidate(); }, deg);

try {
  await ev(() => localStorage.removeItem('modelcraft.settings'));
  await scene(); await frame();
  await press('defaults');   // the test account keeps settings between runs
  const startPic = await grab(); save('start', startPic);
  const bg = await background();
  const s0 = await stats(bg, startPic, startPic); console.log('  start', JSON.stringify(s0));
  if (PHASE !== '2') {
    ok((await page.locator('[data-view-lights] [data-vl-row]').count()) === 4, 'four rows: Main, Fill, Back, Surrounding');
    await shot('lights-settings');
    const l0 = await lamps();
    ok(l0.main === 1.4 && l0.around === 1.9 && !l0.fill && !l0.back, 'untouched: sun 1.4, surrounding 1.9 ' + JSON.stringify(l0));
    await tick('main', false);
    const off = await grab(); save('main-off', off); const so = await stats(bg, startPic, off);
    ok(so.mean < s0.mean - 15, `Main off darkens the model (${s0.mean} -> ${so.mean})`);
    await tick('main', true);
    ok((await differ(startPic, await grab())) === 0, 'Main on again: the first picture');
    await slide('fill', 'strength', 0.8); await tick('fill', true);
    const f = await grab(); save('fill', f); const sf = await stats(bg, startPic, f);
    ok(sf.shadow > s0.shadow + 5 && (await lamps()).fill === 0.8, `Fill at 0.8 brightens the shadow side (${s0.shadow} -> ${sf.shadow})`);
    await press('defaults');
    ok((await differ(startPic, await grab())) === 0, 'Defaults: pixel equal to the picture before any change');
    await fixTo('main', 'view'); await slide('main', 'el', 20); await slide('main', 'az', 0);
    // near the cylinder's left and right outlines as this view sees them (its axis is at 3.2, 0.7)
    const rim = (s) => [3.2 + s * 0.55 * 0.8187, 0.7 + s * 0.55 * 0.5743, 0.9];
    const gap = async () => (await at(rim(-1))) - (await at(rim(1)));
    await fixTo('main', 'view'); await slide('main', 'el', 20); await slide('main', 'az', 120);
    const g0 = await gap();
    await slide('main', 'az', -120);
    const g1 = await gap(); save('main-left', await grab());
    ok(g1 > g0 + 15, `Main around -120: the bright side moves left (left rim minus right rim, ${g0} at +120, ${g1} at -120)`);
    await press('defaults');
  }
  if (PHASE !== '1') {
    await tick('main', false); await slide('back', 'az', 40); await slide('back', 'el', 10); await slide('back', 'strength', 2); await tick('back', true); await fixTo('back', 'model');
    await turn(0); await frame();
    const m0 = await at(); await turn(30); await frame(); const m1 = await at();
    ok(Math.abs(m1 - m0) <= 6, `Fixed to the model: the same face keeps its light (${m0} -> ${m1})`);
    await turn(0); await fixTo('back', 'view'); await slide('back', 'az', 30); await slide('back', 'el', 0);
    await frame(); const v0 = await at(); await turn(30); await frame(); const v1 = await at();
    ok(Math.abs(v1 - v0) > 10, `Fixed to my view: it travels with the view (${v0} -> ${v1})`);
    await turn(0); await press('defaults');
    await press('balanced');
    let l = await lamps();
    ok(l.main === 1.1 && l.fill === 0.5 && l.back === 0.4 && l.around === 1, 'Balanced: 1.1, 0.5, 0.4, surrounding 1.0 ' + JSON.stringify(l));
    save('balanced', await grab());
    // a sun study holds the main light's direction
    await ev(() => { const v = window.modelcraft.view; v.style = { ...v.style, shadows: true }; v.invalidate(); }); await frame();
    await page.evaluate(() => document.querySelector('dialog[data-app-settings]').close()); await openSet();
    const why = page.locator('[data-view-lights] [data-vl-why="main"]');
    ok(await ctl('main', 'az').isDisabled() && await why.isVisible() && /sun study/i.test(await why.textContent()), 'sun study: the main direction is greyed with its reason');
    ok(!(await ctl('fill', 'az').isDisabled()), 'the other lights stay free');
    await shot('lights-sun');
    const sunOn = await lamps();
    await press('defaults'); const sunDef = await lamps();
    ok(sunOn.sun.join() === sunDef.sun.join(), 'the sun stays where date and time put it');
    await ev(() => { const v = window.modelcraft.view; v.style = { ...v.style, shadows: false }; v.invalidate(); }); await frame();
    ok((await differ(startPic, await grab())) === 0, 'study off and defaults: the first picture');
    await slide('around', 'strength', 1.2); await tick('fill', true);
    await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.modelcraft?.view && window.modelcraft.settings, null, { timeout: 90000 });
    l = await lamps();
    ok(l.around === 1.2 && l.fill === 0.5 && l.stored.model.fill.on === true, 'reload keeps them ' + JSON.stringify([l.around, l.fill]));
    await press('defaults');
    ok((await lamps()).around === 1.9, 'left as found');
  }
} catch (e) { ok(false, 'the run', e.message); }
for (let i = problems.length - 1; i >= 0; i--) if (/status of 404/.test(problems[i])) problems.splice(i, 1);   // the optional host file (lab/host.json)
await T.finish('view-lights');
