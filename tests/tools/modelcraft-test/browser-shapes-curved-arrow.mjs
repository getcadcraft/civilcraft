#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-curved-arrow.mjs: MW.1565, the Curved arrow of the Shapes shelf at /lab/modelcraft: the tile beside Arrow, typed sizes,
 * one and two heads (box, tips, volume worked out by hand), a 340 degree sweep, sizes past the limits (the box shows the value used),
 * the radius handle, Recently used, the assistant tools, the STL export read back closed, and the CadCraft 3D start page.
 *   node tools/modelcraft-test/browser-shapes-curved-arrow.mjs      Run as root.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, start, problems, OUT, BASE } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(30000);
await page.selectOption('[data-units]', 'mm');
await ev(async () => { window.__H = await window.__load('shapes-shelf-handles\\.js'); window.__P = await window.__load('shapes-shelf-place\\.js'); window.__S = await window.__load('shapes-shelf\\.js'); localStorage.removeItem('cc-mc-recent-shapes'); window.modelcraft.tools.set('shapes'); });
await page.waitForSelector('[data-sh-panel]');

const rad = (d) => (d * Math.PI) / 180;
const field = (k) => `[data-sh-size="${k}"]`;
const type = async (k, v) => { await page.fill(field(k), v); await page.press(field(k), 'Enter'); await frame(); };
const value = (k) => page.inputValue(field(k));
/** The placed shapes: box in mm, recipe sizes, solid facts. */
const things = () => ev(() => {
  const m = window.modelcraft.model;
  return [...m.context([]).def.insts.values()].map((i) => {
    const d = m.def(i.def), b = m.bbox(d, i.m), f = d.mesh.info(), P = d.mesh.P, pts = [];
    for (let v = 0; v < d.mesh.nv; v++) if (!d.mesh.vertDead(v)) pts.push([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]].map((x) => x * 1000));
    return { size: b.max.map((v, k) => (v - b.min[k]) * 1000), minZ: b.min[2] * 1000, shape: d.shape?.id, sizes: d.shape?.sizes, closed: f.closed, volume: f.volume * 1e9, pts };
  });
});
const near = (a, b, t = 0.1) => Math.abs(a - b) < t;

// ---- the tile ----
await page.click('[data-sh-group="flat"]');
const tiles = await page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick));
ok(tiles[tiles.indexOf('shape:arrow') + 1] === 'shape:curvedArrow', 'the tile is under Flat shapes, after Arrow');
ok((await page.textContent('[data-sh-pick="shape:curvedArrow"] span')) === 'Curved arrow', 'the tile has its name');
await page.click('[data-sh-pick="shape:curvedArrow"]');
const labels = await page.$$eval('[data-sh-sizes] .mc-sh-row span', (l) => l.map((s) => s.textContent));
ok(labels.join() === 'Radius,Sweep angle,Shaft width,Head width,Head length,Thickness,Heads', 'the size rows', labels.join());

// ---- (a) one head ----
for (const [k, v] of [['radius', '40'], ['sweep', '120'], ['shaft', '8'], ['headw', '20'], ['headl', '18'], ['thickness', '3']]) await type(k, v);
const box = await ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left + b.width * 0.55, y: b.top + b.height * 0.6 }; });
await page.mouse.click(box.x, box.y); await frame();
let t = await things();
ok(t.length === 1 && t[0].shape === 'curvedArrow' && t[0].closed && near(t[0].minZ, 0), 'a click places one closed arrow on the ground', JSON.stringify(t.map((q) => [q.shape, q.closed])));
// by hand: x from 36 cos 60 = 18 to 44; y from -44 sin 60 to the tip 40 sin 60; volume 3 x (8 x (40 x 2π/3 - 18) + 20 x 18 / 2)
const s60 = Math.sin(rad(60));
const check = (q, x0, x1, y0, y1, heads, label) => {
  ok(near(q.size[0], x1 - x0) && near(q.size[1], y1 - y0) && near(q.size[2], 3), `${label}: box ${q.size.map((v) => v.toFixed(3))}, want ${x1 - x0} x ${(y1 - y0).toFixed(3)} x 3`);
  const vol = 3 * (8 * (40 * rad(120) - heads * 18) + (heads * 20 * 18) / 2);
  ok(Math.abs(q.volume - vol) / vol < 0.01, `${label}: volume ${q.volume.toFixed(1)} within 1% of ${vol.toFixed(1)} mm³`);
  // the circle's centre from the box: its middle is the box's middle
  const xs = q.pts.map((p) => p[0]), ys = q.pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2 - (x0 + x1) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2 - (y0 + y1) / 2;
  for (const sg of heads === 2 ? [1, -1] : [1]) {
    const want = [cx + 40 * Math.cos(rad(60)), cy + sg * 40 * s60];
    const d = Math.min(...q.pts.map((p) => Math.hypot(p[0] - want[0], p[1] - want[1])));
    ok(d < 0.05, `${label}: a tip 40 mm from the center at ${sg * 60}° (off by ${d.toFixed(4)} mm)`);
  }
};
check(t[0], 18, 44, -44 * s60, 40 * s60, 1, 'one end');
const view = (on) => ev((v) => { document.querySelector('[data-sh-panel]').style.visibility = v ? '' : 'hidden'; document.querySelectorAll('.cc-tour, .mc-tour, [data-tour]').forEach((e) => { e.hidden = true; }); }, on);
// from above with the panel out of the way; the panel comes back after the picture
const look = async (name) => { await view(false); await ev(() => { const mc = window.modelcraft, b = mc.model.bbox(), c = b.min.map((v, k) => (v + b.max[k]) / 2), h = b.max.map((v, k) => (v - b.min[k]) * 1.8); mc.cam.fit({ min: c.map((v, k) => v - h[k]), max: c.map((v, k) => v + h[k]) }, [0, -0.35, 1]); mc.host.changed(); }); await frame(); await frame(); await shot(name); await view(true); };
await look('mw1565-1-one-end');

// ---- the radius handle ----
const H = () => ev(() => { const mc = window.modelcraft; const h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(); return { sizes: { ...h.sizes }, list: h.list.map((q) => ({ k: q.k, p: q.p, s: mc.cam.project(q.p, vp) })) }; });
let h = await H();
ok(!!h && h.list.map((q) => q.k).join() === 'radius,thickness', 'handles for radius and thickness', JSON.stringify(h?.list.map((q) => q.k)));
if (h) {
  const q = h.list.find((x) => x.k === 'radius');
  const maxX = await ev(() => { const m = window.modelcraft.model, i = [...m.context([]).def.insts.values()][0]; return m.bbox(m.def(i.def), i.m).max[0]; });
  ok(near(q.p[0] * 1000, maxX * 1000), 'the radius handle is on the outer side', `${q.p[0] * 1000} vs ${maxX * 1000}`);
  const n0 = await ev(() => window.modelcraft.model.undoStack.length);
  const o = await ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left, y: b.top }; });
  await page.mouse.move(o.x + q.s[0], o.y + q.s[1]); await frame();
  await page.mouse.down(); await page.mouse.move(o.x + q.s[0] + 120, o.y + q.s[1], { steps: 10 }); await page.mouse.up(); await frame();
  const after = await H(), n1 = await ev(() => window.modelcraft.model.undoStack.length);
  ok(after && after.sizes.radius > 0.041 && n1 === n0 + 1, 'dragging the radius handle outwards makes the circle larger, one undo step', JSON.stringify([after?.sizes.radius, n0, n1]));
  await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame();
  ok(near((await H())?.sizes.radius * 1000, 40, 1e-6), 'Undo puts the radius back');
}

// ---- (b) both ends: typed size changes the shape just placed ----
await ev(() => { const mc = window.modelcraft; mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); mc.host.setSel([]); mc.host.changed(); });
await type('radius', '40');   // the panel keeps the radius the handle gave, as for every shelf shape
await page.selectOption(field('heads'), { label: 'Both ends' }); await frame();
await page.click('[data-sh-insert]'); await frame();
t = await things();
ok(t.length === 1 && t[0].closed && t[0].sizes.heads === 1, 'both ends inserted, closed', JSON.stringify(t.map((q) => q.sizes)));
check(t[0], 20, 44, -40 * s60, 40 * s60, 2, 'both ends');
await look('mw1565-2-both-ends');

// ---- (c) sweep 340 with a small radius ----
await type('radius', '6'); await type('shaft', '4'); await type('headw', '10'); await type('headl', '8'); await type('sweep', '340');
t = await things();
ok(t.length === 1 && t[0].closed && t[0].sizes.sweep === 340 && near(t[0].sizes.radius * 1000, 6, 1e-6), '340° with radius 6: the placed shape is rebuilt, one closed body', JSON.stringify(t[0]?.sizes));
{
  const q = t[0], xs = q.pts.map((p) => p[0]), ys = q.pts.map((p) => p[1]);
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2, cx = Math.max(...xs) - 8;   // the far side is open: the ends point to +x
  const up = q.pts.filter((p) => p[1] > cy && p[0] > cx), dn = q.pts.filter((p) => p[1] < cy && p[0] > cx);
  let gap = Infinity;
  for (const a of up) for (const b of dn) gap = Math.min(gap, Math.hypot(a[0] - b[0], a[1] - b[1]));
  ok(up.length > 0 && dn.length > 0 && gap > 0.05, `340°: the two ends do not touch (${gap.toFixed(3)} mm apart)`);
}
await look('mw1565-3-sweep-340');

// ---- (d) sizes past the limits ----
await type('radius', '40'); await type('sweep', '30');
await type('headl', '60');
ok(/^9\.4 mm/.test(await value('headl')), 'a head length of 60 on a 30° arc shows the value used (9.4)', await value('headl'));
await type('headw', '2');
ok(/^4\.5/.test(await value('headw')), 'a head narrower than the shaft shows shaft + 0.5', await value('headw'));
await type('shaft', '100'); await type('headw', '200');
ok(/^79\.2/.test(await value('headw')), 'half the head stays short of the radius (79.2)', await value('headw'));
ok(/^78\.7/.test(await value('shaft')), 'the shaft follows the head (78.7)', await value('shaft'));
t = await things();
ok(t.length === 1 && t[0].closed && t[0].volume > 0, 'still one closed body after the limits');
await look('mw1565-4-limits');

// ---- Recently used, assistant tools ----
await page.click('[data-sh-group="recent"]');
ok((await page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick)))[0] === 'shape:curvedArrow', 'it is under Recently used');
await ev(async () => { const M = await window.__load('host\\.js'); M.getHost({ app: 'modelcraft' }).control.configure({ enabled: true, groups: ['read', 'edit'] }); const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([]); mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); });
const call = (name, args) => ev(async ([n, a]) => {
  const M = await window.__load('host\\.js');
  const r = await M.getHost({ app: 'modelcraft' }).control.call(n, a, { client: { name: 'curved arrow test' } });
  return { ok: !r.isError, sc: r.structuredContent, text: (r.content || []).find((c) => c.type === 'text')?.text || '' };
}, [name, args]);
let a = await call('shape_add', { shape: 'curvedArrow', fields: { radius: 40, sweep: 120, shaftWidth: 8, headWidth: 20, headLength: 18, thickness: 3 }, at: [0, 0] });
ok(a.ok && a.sc.id, 'shape_add places a curved arrow', a.text.slice(0, 300));
let r = await call('shape_resize', { id: a.sc?.id, fields: { radius: 60, heads: 'bothends' } });
ok(r.ok && r.sc.made.radius === '60 mm' && r.sc.made.heads === 'bothends', 'shape_resize remakes it', r.text.slice(0, 300));
r = await call('shape_resize', { id: a.sc?.id, fields: { headLength: 100 } });
ok(!r.ok && /held at/.test(r.text), 'shape_resize refuses a head too long and says what it is held at', r.text.slice(0, 200));

// ---- (e) STL export reads back closed ----
await ev(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.host.changed(); });
await page.click('[data-export-menu] > summary');
await page.click('[data-export="print3d"]');
await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
ok(await ev(() => document.querySelector('dialog.mc-dialog [data-print-ok]').dataset.printOk === '1'), 'Check for 3D printing passes');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="stl"]')]);
const stl = path.join(OUT, 'mw1565-arrow.stl'); await dl.saveAs(stl);
// binary STL read here: every edge of every triangle is used once in each direction
const bin = fs.readFileSync(stl), n = bin.readUInt32LE(80), edges = new Map();
let vol = 0;
for (let i = 0; i < n; i++) {
  const v = [0, 1, 2].map((k) => [0, 1, 2].map((j) => bin.readFloatLE(84 + i * 50 + 12 + k * 12 + j * 4)));
  const id = v.map((q) => q.map((x) => x.toFixed(4)).join(','));
  for (let k = 0; k < 3; k++) { const e = id[k] + '>' + id[(k + 1) % 3]; edges.set(e, (edges.get(e) || 0) + 1); }
  const [A, B, C] = v;
  vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
}
const open = [...edges].filter(([e, c]) => c !== 1 || edges.get(e.split('>').reverse().join('>')) !== 1).length;
ok(bin.length === 84 + n * 50 && n > 100 && open === 0 && vol > 0, 'the downloaded STL reads back closed', JSON.stringify({ n, open, vol }));

// ---- (f) the CadCraft 3D view starts with the synced recipes ----
await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
await page.waitForTimeout(4000);
const cad = await ev(async () => {
  try {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const url = Object.entries(map).find(([k]) => /\/cadcraft\/dev\/m3d\/shapes-shelf\.js/.test(k))?.[1] || '/assets/apps/cadcraft/dev/m3d/shapes-shelf.js';
    const S = await import(url);
    return { n: S.SHAPES.length, has: !!S.makeShape('curvedArrow', S.defaultSizes('curvedArrow')) };
  } catch (e) { return { error: String(e.message) }; }
});
ok(cad.has, 'CadCraft\'s copy of the recipes loads and makes the curved arrow', JSON.stringify(cad));
await page.getByText('3D', { exact: true }).locator('visible=true').first().click();
await page.waitForTimeout(8000);
const threeD = await ev(() => [...document.querySelectorAll('canvas')].filter((c) => c.offsetParent && c.clientWidth > 300).length);
ok(threeD > 0, 'the CadCraft 3D tab opens with a view', String(threeD));
await shot('mw1565-5-cadcraft-3d');
ok(problems.length === 0, 'no page errors so far', problems.slice(0, 3).join(' | '));

await finish('curved arrow');
