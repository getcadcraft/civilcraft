#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-stud-pieces.mjs: MW.1718 at /lab/modelcraft. An own L-shaped part gets a brick underside and stud holes
 * cut into it (Subtract) and studs set on it (Union); a cutter grouped with a block cuts it; the kept fit starts a new
 * piece; saved and opened again the pieces keep their sizes and the cutters stay holes.
 *   node tools/modelcraft-test/browser-shapes-stud-pieces.mjs      (on the lab server)
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, start, problems, OUT } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
const missing = [];
page.on('response', (r) => { if (r.status() === 404) missing.push(r.url()); });
await ev(() => { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour.auto', 'off'); localStorage.removeItem('cc-mc-stud-fit'); });
const boot = async () => {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.selectOption('[data-units]', 'mm');
  // the page's modules again after a reload (mw-1209-lib sets them up only for the first load)
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    window.__M = await window.__load('model\\.js');
    window.__box = (lo, hi) => window.modelcraft.model.change('box', (m) => {
      const M = window.__M, f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys()), i0 = new Set(m.root.insts.keys());
      M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]);
      M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), hi[2] - lo[2]);
      m.makeGroup(m.root, [...m.root.faces.keys()].filter((k) => !f0.has(k)).map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
      return [...m.root.insts.keys()].find((k) => !i0.has(k));
    });
  });
};
await boot();
const wait = async () => { await frame(); await page.waitForTimeout(250); await frame(); };
const msg = () => ev(() => window.modelcraft.ui.msg?.textContent ?? document.querySelector('[data-msg]')?.textContent);
const view = async (target, off) => { await ev(({ target, off }) => { const c = window.modelcraft.cam; c.up = null; c.target = target; c.eye = target.map((v, i) => v + off[i]); window.modelcraft.view.invalidate(); }, { target, off }); await wait(); };
const below = (t) => view(t, [0.012, -0.03, -0.07]), above = (t) => view(t, [0.012, -0.03, 0.07]);
const clickAt = async (p) => { const q = await ev((p) => { const mc = window.modelcraft, s = mc.cam.project(p, mc.cam.viewProj()), r = mc.ui.over.getBoundingClientRect(); return { x: r.left + s[0], y: r.top + s[1] }; }, p); await page.mouse.move(q.x, q.y); await frame(); await page.mouse.down(); await page.mouse.up(); await wait(); };
const list = () => ev(() => { const m = window.modelcraft.model; return [...m.root.insts].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m); return { id, name: d.name, shape: d.shape?.id || null, sizes: d.shape?.sizes || null, hole: String(d.starter || '').startsWith('beginner-hole'), min: b.min.map((v) => Math.round(v * 1e5) / 100), max: b.max.map((v) => Math.round(v * 1e5) / 100), at: [i.m[12], i.m[13], i.m[14]] }; }); });
/** Put placement `id` so that the middle of its box in x and y is at [x, y] (mm) and its own base at z (mm). */
const move = (id, x, y) => ev(({ id, x, y }) => { const m = window.modelcraft.model; m.change('move', () => { const i = m.root.insts.get(id), b = m.bbox(m.def(i.def), i.m), q = i.m.slice(); q[12] += x / 1000 - (b.min[0] + b.max[0]) / 2; q[13] += y / 1000 - (b.min[1] + b.max[1]) / 2; i.m = q; }); window.modelcraft.host.changed(); }, { id, x, y });
/** The vertices of placement `id` in the model, mm. */
const verts = (id) => ev(async (id) => { const mc = window.modelcraft, L = await window.__load('solids\\.js'), i = mc.model.root.insts.get(id), tris = L.defTris(mc.model, mc.model.def(i.def), i.m); const seen = new Map(); for (const t of tris) for (const p of t) seen.set(p.map((v) => Math.round(v * 1e6)).join(), p.map((v) => v * 1000)); let vol = 0; for (const [a, b, c] of tris) vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; return { v: [...seen.values()], vol: vol * 1e9, solid: L.isSolid(mc.model, mc.model.root, id) }; }, id);
/** The radii, about [x, y] mm, of the vertices at height z within r mm. */
const radii = (v, x, y, z, r) => [...new Set(v.filter((p) => Math.abs(p[2] - z) < 0.002 && Math.hypot(p[0] - x, p[1] - y) < r).map((p) => Math.round(Math.hypot(p[0] - x, p[1] - y) * 1000) / 1000))].sort((a, b) => a - b);

// an own shape: an L of 32 x 32 x 9.6 mm, drawn as a face and pushed up
const L = await ev(() => window.modelcraft.model.change('L', (m) => {
  const M = window.__M, f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys()), i0 = new Set(m.root.insts.keys());
  M.addPolygon(m.root, [[0, 0], [32, 0], [32, 16], [16, 16], [16, 32], [0, 32]].map(([x, y]) => [x / 1000, y / 1000, 0]), [0, 0, 1]);
  M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), 0.0096);
  if (Math.min(...[...m.root.verts.values()].map((p) => p[2])) < -1e-6) for (const [id, p] of m.root.verts) m.root.verts.set(id, [p[0], p[1], p[2] + 0.0096]);
  m.makeGroup(m.root, [...m.root.faces.keys()].filter((k) => !f0.has(k)).map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
  return [...m.root.insts.keys()].find((k) => !i0.has(k));
}));
await ev(() => window.modelcraft.host.changed());
const shelf = async () => { await ev(() => { window.modelcraft.tools.set('select'); window.modelcraft.tools.set('shapes'); }); await page.waitForSelector('[data-sh-panel]'); await page.click('[data-sh-group="building"]'); };
const set = async (k, v) => { await page.fill('#mc-sh-' + k, v); await page.press('#mc-sh-' + k, 'Tab'); await wait(); };
const pick = async (id) => { await shelf(); await page.click(`[data-sh-shape="${id}"]`); await wait(); };
await shelf();
for (const [id, word] of [['studHoles', 'Stud holes'], ['studUnder', 'Brick underside'], ['studsOnly', 'Studs']]) ok((await page.textContent(`[data-sh-shape="${id}"]`)).trim() === word, `Building has the tile ${word}`);

// Brick underside 4 x 2: clicked on the underside of the leg along x, seen from below
await pick('studUnder');
const panel = await ev(() => ({ labels: [...document.querySelectorAll('[data-sh-sizes] label > span')].map((e) => e.textContent), nx: document.querySelector('#mc-sh-nx').value, ny: document.querySelector('#mc-sh-ny').value, hollow: document.querySelector('#mc-sh-hollow').value, fit: document.querySelector('#mc-sh-fit').value, note: document.querySelector('[data-sh-piece]')?.textContent }));
console.log('  underside panel', JSON.stringify(panel));
ok(panel.nx === '2' && panel.ny === '4' && /^auto$/i.test(panel.hollow) && panel.fit === '0.1' && /Subtract/.test(panel.note), 'underside: 2 across, 4 along, hollow auto, fit 0.1, and the line says Subtract');
await below([0.016, 0.008, 0]);
await clickAt([0.016, 0.008, 0]);
let all = await list();
let cut = all.find((q) => q.shape === 'studUnder');
console.log('  underside placed', JSON.stringify(cut));
ok(!!cut && cut.hole && cut.min[2] === -0.2 && cut.max[2] === 1.7, 'clicked on the underside it goes into the body, as a hole', JSON.stringify(cut));
await move(cut.id, 16, 8); await wait();
await shot('mw1718-1-underside');
/** Solids > Subtract or Union with real clicks. */
const subtract = async (cutterPoint, targetPoint) => {
  await ev(() => { window.modelcraft.tools.set('select'); window.modelcraft.host.setSel([]); document.querySelector('[data-act="solid-subtract"]').click(); });
  await wait();
  await clickAt(cutterPoint); await clickAt(targetPoint);
  await page.waitForTimeout(800); await wait();
};
await below([0.016, 0.012, 0]);
await subtract([0.01, 0.008, -0.0002], [0.006, 0.028, 0]);
all = await list();
console.log('  after subtract', JSON.stringify(all.map((q) => [q.name, q.shape, q.min, q.max])), await msg());
ok(all.length === 1, 'Subtract by clicks: one object', String(all.length));
let part = await verts(all[0].id);
ok(part.solid, 'and it is a closed solid');
for (const x of [8, 16, 24]) { const r = radii(part.v, x, 8, 0, 3.5); ok(r.length === 2 && Math.abs(r[0] - 2.4) < 0.002 && Math.abs(r[1] - (8 * Math.SQRT2 - 4.9) / 2) < 0.002, `tube at ${x}, 8: inner 2.4, outer ${((8 * Math.SQRT2 - 4.9) / 2).toFixed(3)}`, JSON.stringify(r)); }
const xs = [...new Set(part.v.filter((p) => Math.abs(p[2]) < 0.002 && Math.abs(p[1] - 1.4) < 0.002).map((p) => Math.round(p[0] * 1000) / 1000))];
ok(xs.includes(1.4) && xs.includes(30.6), 'wall 1.4 = 1.5 - fit', JSON.stringify(xs));
await shot('mw1718-2-cut');
// Measure the wall with the tape: the outline's corner to the cavity's corner along x
await view([0.002, 0.0014, 0], [0, -0.001, -0.02]);
await ev(() => window.modelcraft.tools.set('tape'));
await clickAt([0, 0.0014, 0]); await clickAt([0.0014, 0.0014, 0]);
const measured = await ev(() => [window.modelcraft.ui.msg?.textContent, document.querySelector('[data-vcb]')?.value ?? document.querySelector('[data-vcb]')?.textContent].join(' | '));
console.log('  tape', measured);
await shot('mw1718-3-tape');
await ev(() => window.modelcraft.tools.set('select'));

// Stud holes 2 x 2 under the other leg
await pick('studHoles');
await set('nx', '2'); await set('ny', '2');
await below([0.008, 0.024, 0]);
await clickAt([0.008, 0.024, 0]);
cut = (await list()).find((q) => q.shape === 'studHoles');
ok(!!cut && cut.hole && cut.min[2] === -0.2 && cut.max[2] === 1.8, 'stud holes go into the body, 1.8 deep', JSON.stringify(cut));
await move(cut.id, 8, 24); await wait();
await below([0.012, 0.02, 0]);
await subtract([0.004, 0.02, -0.0002], [0.016, 0.004, 0]);
all = await list();
ok(all.length === 1, 'Subtract: one object', JSON.stringify(all.map((q) => q.name)) + ' ' + await msg());
part = await verts(all[0].id);
for (const [x, y] of [[4, 20], [12, 20], [4, 28], [12, 28]]) { const r = radii(part.v, x, y, 0, 3); ok(r.length > 0 && r.every((v) => Math.abs(v - 2.45) < 0.002), `hole at ${x}, ${y}: 4.9 across`, JSON.stringify(r)); }
ok(part.solid, 'still a closed solid');
await shot('mw1718-4-holes');

// Studs 4 x 2 on top of the first leg, Union
await pick('studsOnly');
ok(await ev(() => !document.querySelector('#mc-sh-fit')), 'Studs has no Fit box');
await above([0.016, 0.008, 0.0096]);
await clickAt([0.016, 0.008, 0.0096]);
let studs = (await list()).find((q) => q.shape === 'studsOnly');
ok(!!studs && !studs.hole && studs.min[2] === 9.4 && studs.max[2] === 11.3, 'studs stand on the top, not a hole', JSON.stringify(studs));
await move(studs.id, 16, 8); await wait();
const volBefore = (await verts(all[0].id)).vol;
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); document.querySelector('[data-act="solid-union"]').click(); });
await page.waitForTimeout(800); await wait();
all = await list();
ok(all.length === 1, 'Union: one object', JSON.stringify(all.map((q) => q.name)) + ' ' + await msg());
part = await verts(all[0].id);
const area = (r) => 8 * r * r * Math.sin(Math.PI / 8);
ok(part.solid && Math.abs(part.vol - volBefore - 8 * area(2.4) * 1.7) < 0.1, 'one solid with eight studs more', `${part.vol - volBefore} want ${8 * area(2.4) * 1.7}`);
const tops = [4, 12, 20, 28].flatMap((x) => [4, 12].map((y) => radii(part.v, x, y, 11.3, 3)));
ok(tops.every((r) => r.length === 1 && Math.abs(r[0] - 2.4) < 0.002), 'eight studs at pitch 8', JSON.stringify(tops));
await above([0.016, 0.016, 0.005]); await shot('mw1718-5-studs');

// a Studded brick 4 x 2 under the L: the gap between its studs and the tubes
await pick('studBrick');
await page.click('[data-sh-insert]'); await wait();
let brick = (await list()).find((q) => q.shape === 'studBrick');
await ev(({ id }) => { const m = window.modelcraft.model; m.change('under', () => { const i = m.root.insts.get(id), q = i.m.slice(); q[12] = 0.016; q[13] = 0.008; q[14] = -0.0096; i.m = q; }); window.modelcraft.host.changed(); }, { id: brick.id });
await wait();
const bv = await verts(brick.id), pv = await verts(all[0].id);
const studR = radii(bv.v, 12, 4, 1.7, 3), tubeR = radii(pv.v, 16, 8, 0, 3.5).at(-1);
const gap = Math.hypot(16 - 12, 8 - 4) - studR[0] - tubeR;
console.log(`  stud to tube gap ${gap.toFixed(4)} mm (stud radius ${studR[0]}, tube radius ${tubeR}); stud to wall gap ${(4 - studR[0] - 1.4).toFixed(3)} mm`);
ok(Math.abs(gap - (Math.SQRT2 * 4 - 2.4 - (8 * Math.SQRT2 - 4.9) / 2)) < 0.002 && gap > 0, 'the brick below leaves the fit between stud and tube (0.05 a side at fit 0.1)', String(gap));
await view([0.016, 0.008, 0], [0.02, -0.07, 0.01]); await shot('mw1718-6-brick-under');

// Group a cutter with a block: cut
await ev(() => { const m = window.modelcraft.model; m.change('clear', () => m.root.insts.clear()); window.modelcraft.host.changed(); });
const block = await ev(() => window.__box([0, 0, 0], [0.016, 0.016, 0.0096]));
await ev(() => window.modelcraft.host.changed());
await pick('studHoles');
await set('nx', '2'); await set('ny', '2');
await page.click('[data-sh-insert]'); await wait();
cut = (await list()).find((q) => q.shape === 'studHoles');
await move(cut.id, 8, 8); await wait();
await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([...mc.model.root.insts.keys()].map((id) => ({ t: 'i', id }))); document.querySelector('[data-act="group"]').click(); });
await page.waitForTimeout(800); await wait();
all = await list();
ok(all.length === 1 && block, 'Group with a cutter: one object', JSON.stringify(all.map((q) => q.name)) + ' ' + await msg());
part = await verts(all[0].id);
ok(part.solid && Math.abs(part.vol - (16 * 16 * 9.6 - 4 * area(2.45) * 1.8)) < 0.1, 'the block is cut by four holes', String(part.vol));
ok((await msg()) === 'Grouped: the cutter was cut out.', 'and the status line says so', await msg());
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.host.changed(); }); await wait();
ok((await list()).length === 2, 'one Undo brings the block and the cutter back');

// the kept fit
await ev(() => { const m = window.modelcraft.model; m.change('clear', () => m.root.insts.clear()); window.modelcraft.host.changed(); });
await pick('studBrick');
await set('fit', '0.25');
await page.click('[data-sh-insert]'); await wait();
await pick('studHoles');
ok((await page.inputValue('#mc-sh-fit')) === '0.25', 'a kept fit of 0.25: a new Stud holes piece starts at it');
await page.click('[data-sh-insert]'); await wait();
cut = (await list()).find((q) => q.shape === 'studHoles');
ok(cut.sizes.fit === 0.00025 && cut.hole, 'and is made with it', JSON.stringify(cut.sizes));
await ev(() => window.modelcraft.tools.set('select'));
await move(cut.id, 60, 0); await wait();

// save and open again
const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
const saved = path.join(OUT, 'mw1718.modelcraft');
await dl.saveAs(saved);
const was = (await list()).map((q) => [q.shape, q.hole, JSON.stringify(q.sizes)]);
await boot();
await page.setInputFiles('[data-file-open]', saved);
await page.waitForTimeout(2000); await wait();
const now = (await list()).map((q) => [q.shape, q.hole, JSON.stringify(q.sizes)]);
ok(fs.statSync(saved).size > 0 && JSON.stringify(now) === JSON.stringify(was) && now.some((q) => q[0] === 'studHoles' && q[1]), 'saved and opened again: still shapes with their sizes, the cutter still a hole', JSON.stringify(now));
// the lab has no /lab/host.json: its 404 is not an error of this work
console.log('  404s', JSON.stringify([...new Set(missing)]));
if (missing.every((u) => /\/host\.json/.test(u))) for (let i = problems.length - 1; i >= 0; i--) if (/status of 404/.test(problems[i])) problems.splice(i, 1);
await finish('shapes-stud-pieces-mw1718');
