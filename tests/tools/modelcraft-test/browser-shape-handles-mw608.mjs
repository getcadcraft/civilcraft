#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shape-handles-mw608.mjs: MW.608, size handles on a placed Shapes shelf shape at /lab/modelcraft: place an Arch, select it,
 * drag the Height handle (it grows, one Undo puts it back), turn it 30 degrees and drag Width along its own axis, drag past a limit,
 * save and reopen (the recipe is kept in the model file), a shape edited as plain geometry has no handles.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-shape-handles-mw608.mjs      Run as root.
 */
import { ok, start } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
await page.selectOption('[data-units]', 'm');
await ev(async () => { window.__H = await window.__load('shapes-shelf-handles\\.js'); window.__P = await window.__load('shapes-shelf-place\\.js'); window.__R = await window.__load('shapes-shelf\\.js'); });
const H = () => ev(() => { const mc = window.modelcraft; const h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(); return { id: h.id, sizes: { ...h.sizes }, list: h.list.map((q) => ({ k: q.k, s: mc.cam.project(q.p, vp), value: q.value })) }; });
const place = async (id) => {
  await ev((i) => { window.modelcraft.tools.set('shapes'); }, id);
  await page.waitForSelector('[data-sh-panel]');
  await page.fill('[data-sh-search]', id);
  await page.click(`[data-sh-shape="${id}"]`);
  const r = await page.$eval('.mc-over, canvas[data-over], #mc-over', (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width * 0.5, y: b.top + b.height * 0.62 }; }).catch(() => null);
  const box = await ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left + b.width * 0.45, y: b.top + b.height * 0.62 }; });
  await page.mouse.click(box.x, box.y);
  await frame();
};
const dragHandle = async (k, dx, dy, alt = false) => {
  const h = await H(); const q = h.list.find((x) => x.k === k);
  const r = await ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left, y: b.top }; });
  const x = r.x + q.s[0], y = r.y + q.s[1];
  await page.mouse.move(x, y); await frame();
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 10 }); await frame(); const mid = await H(); await page.mouse.up(); await frame();
  if (alt) await page.keyboard.up('Alt');
  return { mid, end: await H() };
};
await place('arch');
let h = await H();
ok(!!h && h.id === 'arch', 'the placed arch is selected and has size handles', JSON.stringify(h && h.list.map((q) => q.k)));
const keys = h ? h.list.map((q) => q.k) : [];
ok(['width', 'height', 'depth'].every((k) => keys.includes(k)), 'handles for width, height and depth', keys.join());
await shot('mw608-1-handles');
const h0 = h.sizes.height;
const n0 = await ev(() => window.modelcraft.model.undoStack.length);
const d1 = await dragHandle('height', 0, -60);
ok(d1.mid && d1.mid.sizes.height > h0 + 1e-6, 'dragging the Height handle up grows the shape while dragging', h0 + ' -> ' + (d1.mid && d1.mid.sizes.height));
ok(d1.end && Math.abs(d1.end.sizes.height - d1.mid.sizes.height) < 1e-9, 'the size stays after release', String(d1.end && d1.end.sizes.height));
const n1 = await ev(() => window.modelcraft.model.undoStack.length);
ok(n1 === n0 + 1, 'the whole drag is one undo step', n0 + ' -> ' + n1);
const bb = await ev(() => { const m = window.modelcraft.model, c = m.context([]), id = [...c.def.insts.keys()][0], i = c.def.insts.get(id); return m.bbox(m.def(i.def), i.m); });
ok(Math.abs((bb.max[2] - bb.min[2]) - d1.end.sizes.height) < 1e-6 && Math.abs(bb.min[2]) < 1e-6, 'the model really got taller and still stands on the ground', JSON.stringify([bb.min[2], bb.max[2]]));
await shot('mw608-2-dragged');
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); });
await frame();
h = await H();
ok(h && Math.abs(h.sizes.height - h0) < 1e-9, 'one Undo puts the size back', String(h && h.sizes.height));
// snapping: the value lands on a step; limit: drag far
const far = await dragHandle('height', 0, -4000);
ok(far.end && far.end.sizes.height <= 1000 + 1e-9 && far.end.sizes.height > h0, 'a drag far past the limit stops at or below the limit', String(far.end && far.end.sizes.height));
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame();
const low = await dragHandle('height', 0, 500);
ok(low.end && Math.abs(low.end.sizes.height - 0.001) < 1e-9, 'dragging a handle past its lower limit stops at the limit (0.001)', String(low.end && low.end.sizes.height));
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame();
const sn = await dragHandle('width', 37, 0);
const step = 0.1, rr = sn.end.sizes.width / step;
ok(Math.abs(rr - Math.round(rr)) < 1e-6, 'a dragged size snaps to the grid step', String(sn.end.sizes.width));
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await frame();
// turned 30 degrees: width follows the shape's own axis
await ev(() => { const mc = window.modelcraft, m = mc.model, V = window.__V, c = m.context([]), id = [...c.def.insts.keys()][0], i = c.def.insts.get(id); m.change('turn', () => { i.m = V.mmul(V.rotation([0, 0, 1], Math.PI / 6, [0, 0, 0]), i.m); }); mc.host.changed(); }); await frame();
h = await H();
const w0 = h.sizes.width;
const wq = h.list.find((q) => q.k === 'width');
const d2 = await dragHandle('width', 60, -35);
ok(d2.end && d2.end.sizes.width > w0 + 1e-6, 'a turned arch widens when its width handle is dragged outward', w0 + ' -> ' + (d2.end && d2.end.sizes.width));
await shot('mw608-3-turned');
// the panel follows
const pv = await ev(() => document.querySelector('[data-sh-size="width"]')?.value || null);
ok(pv !== null, 'the shelf panel shows the sizes of the shape', String(pv));
// kept in the file
const saved = await ev(() => { const f = window.modelcraft.file(); const defs = f.defs || []; const d = defs.find((x) => x.shape); return d ? d.shape : null; });
ok(saved && saved.id === 'arch' && saved.sizes.width > 0, 'the model file keeps the recipe and the sizes', JSON.stringify(saved));
const reopened = await ev(async () => { const mc = window.modelcraft; const txt = JSON.stringify(mc.file()); const M = window.__M; const m2 = new M.Model(); m2.load(JSON.parse(txt)); const c = m2.context([]); const id = [...c.def.insts.keys()][0]; const d = m2.def(c.def.insts.get(id).def); return d.shape ? { id: d.shape.id, w: d.shape.sizes.width } : null; });
ok(reopened && reopened.id === 'arch', 'a model read back from that file has the recipe again', JSON.stringify(reopened));
// edited as plain geometry: no handles
const edited = await ev(() => { const mc = window.modelcraft, m = mc.model, c = m.context([]), id = [...c.def.insts.keys()][0], d = m.def(c.def.insts.get(id).def); m.meshEdit(d.id, 'edit', (mesh) => { const b = mesh.bounds(); const v = mesh.addVertex(b.max[0] + 1, b.max[1] + 1, b.max[2] + 1); }); mc.host.changed(); return window.__H.shapeHandlesOf(m, mc.host.path, mc.host.sel) === null; });
ok(edited, 'a shape edited as plain geometry has no handles');
await finish('shape-handles-mw608');
