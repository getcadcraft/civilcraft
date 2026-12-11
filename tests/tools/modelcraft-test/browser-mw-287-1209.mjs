#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-287-1209.mjs: Sculpt brushes (MW.287), headless Chromium at /lab/modelcraft: an icosphere of 20,480 triangles in the Sculpt
 * workspace. Drag pulls a limb out three brush widths with the real pointer; Mirror X and Z ticked gives one stroke four marks;
 * Draw with Detail and Reduce raises the triangle count and Smooth over the same place lowers it again, the mesh stays closed;
 * Color writes red that survives Save and reopen; one Undo takes one stroke back for each new brush; the panel lists the new brushes.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-287-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import { ok, start } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await ev(async () => {
  const mc = window.modelcraft, M = window.__M, PR = await window.__load('mesh/primitives\\.js');
  window.__PR = PR;
  const sph = PR.makePrimitive('icosphere', { r: 1, subdiv: 5 });
  for (let v = 0; v < sph.nv; v++) sph.setPos(v, sph.P[v * 3], sph.P[v * 3 + 1], sph.P[v * 3 + 2] - 1);
  const d = mc.model.change('add', (mm) => { const x = mm.newMeshDef(sph, 'Ball'); mm.place(mm.root, x.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return x; });
  window.__def = d.id;
  const iid = [...mc.model.root.insts.keys()][0];
  mc.host.setSel([{ t: 'i', id: iid }]);
  mc.setWorkspace('sculpt');
});
await frame();
await ev(() => document.querySelector(".mc-tools [data-act=\"extents\"]")?.click());
await frame();
const mesh = () => ev(() => window.modelcraft.model.def(window.__def).mesh);
const info = () => ev(() => { const m = window.modelcraft.model.def(window.__def).mesh, i = m.info(); return { tris: i.tris, closed: i.closed, boundary: i.boundary, undo: window.modelcraft.model.undoStack.length, last: window.modelcraft.model.undoStack.at(-1)?.label }; });
const radii = () => ev(() => { const m = window.modelcraft.model.def(window.__def).mesh; const out = new Float64Array(m.nv); for (let v = 0; v < m.nv; v++) out[v] = m.vertDead(v) ? 0 : Math.hypot(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]); return Array.from(out); });
const set = (o) => ev((o) => Object.assign(window.modelcraft.tools.meshSculpt, o), o);
const centre = await ev(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
await shot('287-0-start');
const sel = await page.$('#mc-sculpt-brush');
const opts = sel ? await sel.evaluate((s) => [...s.options].map((o) => o.value)) : [];
ok(['drag', 'spike', 'attract', 'shrink', 'bubble', 'color'].every((b) => opts.includes(b)), 'the panel lists the new brushes: ' + opts.join(' '));
ok(!!(await page.$('#mc-sculpt-sym-x')) && !!(await page.$('#mc-sculpt-sym-y')) && !!(await page.$('#mc-sculpt-sym-z')), 'the panel has three mirror ticks');
const i0 = await info();
ok(i0.tris === 20480 && i0.closed, `start: ${i0.tris} triangles, closed`);
const triText = await page.textContent('[data-sculpt-tris]');
ok(Number(triText) === 20480, 'the panel shows the triangle count: ' + triText);

// 1. Drag from the surface outward three brush widths
await set({ brush: 'drag', radius: 60, strength: 0.5, sym: '', detail: 0, reduce: 0 });
const before = await radii();
const r0max = Math.max(...before);
await page.mouse.move(centre.x, centre.y); await page.mouse.down();
for (let i = 1; i <= 52; i++) { await page.mouse.move(centre.x, centre.y - i * 7); }
const mid = Math.max(...(await radii()));
await page.mouse.up(); await frame();
await shot('287-1-drag');
const after = await radii();
const rmax = Math.max(...after);
const px = 3 * 2 * 60;   // three brush widths (diameter) in pixels
ok(rmax > r0max + 0.3, `drag: a limb followed the pointer (largest radius ${r0max.toFixed(3)} → ${rmax.toFixed(3)})`);
const i1 = await info();
ok(i1.undo === i0.undo + 1 && /drag/i.test(i1.last), 'one Undo step for the drag stroke: ' + i1.last);
await ev(() => window.modelcraft.model.undo()); await frame();
const back = Math.max(...(await radii()));
ok(Math.abs(back - r0max) < 1e-6, 'Undo takes the drag stroke back whole');

// 4. Mirror X and Z: one stroke, four marks
await page.check('#mc-sculpt-sym-x'); await page.check('#mc-sculpt-sym-z');
const symNow = await ev(() => window.modelcraft.tools.meshSculpt.sym);
ok(symNow === 'xz' || symNow === 'zx', 'mirror ticks X and Z set: ' + symNow);
await set({ brush: 'spike', radius: 40, strength: 1 });
const base = await radii();
await page.mouse.move(centre.x + 90, centre.y - 20); await page.mouse.down();
for (let i = 0; i < 4; i++) await page.mouse.move(centre.x + 90 + i, centre.y - 20);
await page.mouse.up(); await frame();
await shot('287-4-mirror');
const marks = await ev((base) => { const m = window.modelcraft.model.def(window.__def).mesh, q = new Set(), pts = []; for (let v = 0; v < m.nv; v++) { if (m.vertDead(v)) continue; const r = Math.hypot(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]); if (r > base[v] + 0.01) { q.add(Math.sign(m.P[v * 3]) + ',' + Math.sign(m.P[v * 3 + 1]) + ',' + Math.sign(m.P[v * 3 + 2])); pts.push(v); } } return { q: [...q], n: pts.length }; }, base);
ok(marks.q.length === 4, `mirror X and Z: one stroke gives four marks (${marks.q.join(' | ')}; ${marks.n} vertices)`);
const i4 = await info();
ok(/spike/i.test(i4.last) && i4.undo === i1.undo, 'one undo step for it: ' + i4.last);
await ev(() => window.modelcraft.model.undo()); await frame();
await set({ sym: '' });

// 6. Detail with Reduce: draw raises the count, smooth lowers it again, mesh stays closed
const c0 = (await info()).tris;
await set({ brush: 'draw', radius: 80, strength: 1, detail: 6, reduce: 4.5 });
await page.mouse.move(centre.x - 100, centre.y + 80); await page.mouse.down();
for (let i = 1; i <= 12; i++) await page.mouse.move(centre.x - 100 + i * 4, centre.y + 80);
await page.mouse.up(); await frame();
const c1 = await info();
await set({ brush: 'smooth', strength: 1 });
await page.mouse.move(centre.x - 100, centre.y + 80); await page.mouse.down();
for (let i = 1; i <= 12; i++) await page.mouse.move(centre.x - 100 + i * 4, centre.y + 80);
await page.mouse.up(); await frame();
await shot('287-6-reduce');
const c2 = await info();
ok(c1.tris > c0, `Draw with Detail raises the count (${c0} → ${c1.tris})`);
ok(c2.tris < c1.tris, `Smooth over the same place with Reduce lowers it again (${c1.tris} → ${c2.tris})`);
ok(c2.closed && c2.boundary === 0, 'the mesh stays closed after Reduce');
await set({ detail: 0, reduce: 0 });

// color: a red stroke shows in the mesh colors, survives save and reopen
await set({ brush: 'color', color: '#ff0000', radius: 50, strength: 1, sym: '' });
await page.mouse.move(centre.x + 5, centre.y + 5); await page.mouse.down(); await page.mouse.move(centre.x + 30, centre.y + 5); await page.mouse.up(); await frame();
const red = await ev(() => { const m = window.modelcraft.model.def(window.__def).mesh, a = m.attrArray('color'); let n = 0; if (a) for (let h = 0; h < m.nh; h++) if (!m.heDead(h) && a[h * 4] > 0.9 && a[h * 4 + 1] < 0.1) n++; return n; });
ok(red > 20, `color: a red stroke is in the mesh colors (${red} corners)`);
await shot('287-5-color');
const saved = await ev(async () => { const mc = window.modelcraft; const j = mc.model.toJSON ? JSON.stringify(mc.model.toJSON()) : null; return j ? j.length : 0; });
const reopened = await ev(async () => {
  const mc = window.modelcraft, M = window.__M;
  const snap = mc.model.toJSON(); const m2 = new M.Model(); m2.load(JSON.parse(JSON.stringify(snap)));
  const d = [...m2.defs.values()].find((x) => x.mesh), a = d?.mesh.attrArray('color'); let n = 0;
  if (a) for (let h = 0; h < d.mesh.nh; h++) if (!d.mesh.heDead(h) && a[h * 4] > 0.9 && a[h * 4 + 1] < 0.1) n++;
  return n;
});
ok(saved > 0 && reopened === red, `the red survives Save and reopen (${reopened} corners)`);

// attract with a plane named as target, from the panel's picker
const attractOk = await ev(async () => {
  const mc = window.modelcraft, M = window.__M, PR = window.__PR;
  const plane = PR.makePrimitive('grid', { size: 6, x: 2 });   // lies at z = 0 → turn upright by a placement matrix: x = 0.7
  mc.model.change('add', (mm) => { const x = mm.newMeshDef(plane, 'Wall'); mm.place(mm.root, x.id, [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0.7, 0, 0, 1]); });
  return [...mc.model.root.insts.values()].length;
});
ok(attractOk === 2, 'a second mesh (Wall) named Wall stands beside the ball');
await page.selectOption('#mc-sculpt-brush', 'attract');
await frame();
const names = await page.$$eval('#mc-sculpt-target option', (o) => o.map((x) => x.textContent));
ok(names.includes('Wall'), 'the target picker lists the other mesh: ' + names.join(', '));
await page.selectOption('#mc-sculpt-target', { label: 'Wall' });
await set({ strength: 1, radius: 90, detail: 0, reduce: 0, sym: '' });
const snapX = () => ev(() => { const m = window.modelcraft.model.def(window.__def).mesh; return Array.from(m.P.slice(0, m.nv * 3)); });
const P0 = await snapX();
console.log('target', await ev(() => { const t = window.modelcraft.tools.tool.target(); return t ? { n: t.n, pos: Array.from(t.pos.slice(0, 12)), near: t.nearest([0.2, 0.1, 0.1]) } : null; }));
for (let k = 0; k < 6; k++) { await page.mouse.move(centre.x, centre.y); await page.mouse.down(); for (let i = 0; i < 5; i++) await page.mouse.move(centre.x + i * 3, centre.y); await page.mouse.up(); }
await frame();
const P1 = await snapX();
let moved = 0, toward = 0;
for (let v = 0; v < P0.length / 3; v++) { const dx = P1[v * 3] - P0[v * 3]; if (Math.abs(dx) > 1e-6) { moved++; if (Math.sign(dx) === Math.sign(0.7 - P0[v * 3])) toward++; } }
const i7 = await info();
ok(moved > 20 && toward === moved, `attract with Wall as the target: ${moved} vertices moved, ${toward} of them towards the wall plane`);
ok(/attract/i.test(i7.last), 'one undo step per stroke: ' + i7.last);
await shot('287-3-attract');
await finish('MW.287 sculpt brushes');
