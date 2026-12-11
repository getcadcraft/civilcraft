#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-443-1209.mjs: the view as an SVG with layers (MW.443), headless Chromium at /lab/modelcraft. A box, a cylinder and a cone on the
 * ground, sun on. File, Export, The view as an SVG with layers: saved from a parallel front-right view at 1:10 and READ BACK in the browser
 * (drawn as a picture, and its text read as XML): layers in order, a group per object, a box side as one path, the box's width at 1:10,
 * dashed hidden edges, no shadow layer with shadows off, a perspective view fitted to A4.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-443-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, OUT, start, problems } from './mw-1209-lib.mjs';

const { page, ctx, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
await ev(async () => {
  const mc = window.modelcraft, P = await window.__load('mesh/primitives\\.js');
  mc.model.change('scene', (m) => {
    const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
    const b = m.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Box'); m.place(m.root, b.id, T(0, 0, 0));
    const c = m.newMeshDef(P.makePrimitive('cylinder', { r: 0.4, h: 1.5, segs: 24 }), 'Cylinder'); m.place(m.root, c.id, T(2, 0, 0));
    const k = m.newMeshDef(P.makePrimitive('cone', { r: 0.5, h: 1.2, segs: 24 }), 'Cone'); m.place(m.root, k.id, T(-2, 0, 0));
  });
  mc.afterHistory(); mc.host.setSel([]);
  mc.view.style.shadows = true; mc.view.invalidate();
  // a parallel front-right view
  mc.cam.persp = false; mc.cam.target = [0, 0, 0.7]; mc.cam.eye = [10, -10, 6]; mc.cam.fov = 35; mc.view.invalidate();
});
await frame();
await shot('443-0-view');
const save = async (setup) => {
  await page.click('.mc-tools [data-export-menu] > summary');
  await page.click('.mc-tools [data-export="view-svg"]');
  await page.waitForSelector('dialog[data-dialog="view-svg"][open]', { timeout: 20000 }).catch(async (e) => { console.log(problems.join('\n'), JSON.stringify(await ev(() => [document.querySelector('dialog')?.outerHTML.slice(0, 200), document.querySelector('dialog') && JSON.stringify(document.querySelector('dialog').getBoundingClientRect()), document.body.innerText.match(/Nothing[^\n]*/)?.[0]]))); await shot('443-fail'); throw e; });
  if (setup) await setup();
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-vs="save"]')]);
  const f = path.join(OUT, d.suggestedFilename());
  await d.saveAs(f);
  await page.waitForSelector('dialog[data-vs-done]', { timeout: 30000 });
  const status = await page.textContent('[data-vs="status"]');
  await page.click('dialog[data-dialog="view-svg"] [data-key="cancel"]');
  await page.waitForSelector('dialog[data-dialog="view-svg"]', { state: 'detached' });
  return { text: fs.readFileSync(f, 'utf8'), file: f, status };
};
// 1 and 2: the file, at 1:10, shadows on
let r = await save(async () => { await shot('443-1-dialog'); });
fs.copyFileSync(r.file, path.join(OUT, '443-view-1-10.svg'));
console.log('  status: ' + r.status);
ok(r.text.startsWith('<?xml') && r.text.includes('</svg>'), 'a file is saved (SVG text)');
const read = (text) => page.evaluate((text) => {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const err = doc.querySelector('parsererror');
  const layers = [...doc.querySelectorAll('g[inkscape\\:groupmode="layer"], g')].filter((g) => g.getAttribute('inkscape:groupmode') === 'layer');
  const out = { err: !!err, layers: layers.map((g) => ({ id: g.id, label: g.getAttribute('inkscape:label'), objs: [...g.children].map((o) => o.getAttribute('data-name')), paths: g.querySelectorAll('path').length })) };
  const box = layers.find((g) => g.id === 'faces')?.querySelector('g[data-name="Box"]');
  out.boxPaths = box ? box.querySelectorAll('path').length : -1;
  out.dashed = layers.filter((g) => g.id === 'edges' || g.id === 'outline').some((g) => g.querySelector('[stroke-dasharray]'));
  out.vb = doc.documentElement.getAttribute('viewBox'); out.w = doc.documentElement.getAttribute('width');
  return out;
}, text);
let info = await read(r.text);
ok(!info.err, 'the file parses as XML');
ok(info.layers.map((l) => l.id).join() === 'shadows-ground,faces,edges,outline', 'layers: shadows, faces, edges, outline in order', info.layers.map((l) => l.id).join());
ok(info.layers.map((l) => l.label).join() === 'Shadows on the ground,Faces,Edges,Outline', 'layers are named for a drawing program', info.layers.map((l) => l.label).join());
for (const l of info.layers) ok(['Box', 'Cylinder', 'Cone'].every((n) => l.objs.includes(n)), 'layer ' + l.id + ' has a group for the box, the cylinder and the cone', l.objs.join());
ok(info.boxPaths === 3, 'the box is three paths (one per visible side)', String(info.boxPaths));
// 3: look at it in the browser
const vp = await ctx.newPage();
await vp.setContent('<body style="margin:0;background:#fff">' + r.text.replace(/^<\?xml[^>]*>/, '') + '</body>');
await vp.screenshot({ path: path.join(OUT, '443-2-svg-in-browser.png') });
const pix = await vp.evaluate(() => { const s = document.querySelector('svg').getBoundingClientRect(); return { w: s.width, h: s.height }; });
ok(pix.w > 100 && pix.h > 50, 'the SVG draws in the browser', JSON.stringify(pix));
// 4: the box's width: in the model the cube is 1 m; the front-right view shows its silhouette, so measure the vertical edge: 100 mm at 1:10
const edgeH = await vp.evaluate(() => {
  const g = document.querySelector('#faces g[data-name="Box"]'); const b = g.getBBox();
  return { w: b.width, h: b.height };
});
console.log('  box on the page: ' + edgeH.w.toFixed(2) + ' x ' + edgeH.h.toFixed(2) + ' mm');
const camInfo = await ev(() => { const c = window.modelcraft.cam; const a = c.axes(); const u = [1, 0, 0], v = [0, 1, 0], z = [0, 0, 1]; const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]; const pr = (p) => [dot(p, a.x), dot(p, a.y)]; const pts = []; for (const x of [0, 1]) for (const y of [0, 1]) for (const zz of [0, 1]) pts.push(pr([x - 0.5, y - 0.5, zz - 0.5 + 0.5])); const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; });
ok(Math.abs(edgeH.w - camInfo.w * 100) < 0.5 && Math.abs(edgeH.h - camInfo.h * 100) < 0.5, 'the box is the model\'s size at 1:10 (a 1 m cube projected, in mm)', `${edgeH.w.toFixed(2)}x${edgeH.h.toFixed(2)} vs ${(camInfo.w * 100).toFixed(2)}x${(camInfo.h * 100).toFixed(2)}`);
// 5: dashed hidden edges; shadows off
r = await save(async () => { await page.selectOption('[data-vs="hidden"]', 'dashed'); await page.uncheck('#mc-vs-shadows'); });
fs.copyFileSync(r.file, path.join(OUT, '443-view-dashed-noshadow.svg'));
info = await read(r.text);
ok(info.dashed, 'dashed lines appear in the edges layer when hidden edges are dashed');
ok(info.layers.map((l) => l.id).join() === 'faces,edges,outline', 'shadows off: no shadow layer', info.layers.map((l) => l.id).join());
// 6: perspective, A4
await ev(() => { const mc = window.modelcraft; mc.cam.persp = true; mc.cam.eye = [8, -9, 5]; mc.view.invalidate(); });
await frame();
r = await save(async () => { await page.selectOption('[data-vs="page"]', 'a4'); });
fs.copyFileSync(r.file, path.join(OUT, '443-view-persp-a4.svg'));
info = await read(r.text);
ok(info.vb === '0 0 297 210' && info.w === '297mm', 'a perspective view is fitted to A4', info.vb);
await vp.close();
await finish('443');
