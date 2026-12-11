#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-445-lane3-1210.mjs: the Shapes shelf acceptance steps (MW.445), headless Chromium at /lab/modelcraft:
 *   1 groups with pictures, search "star" gives one result      2 a star dragged onto the ground, 7 points and a new thickness follow
 *   3 a cylinder dragged onto a sloping face stands square to it   4 the letter R and the digit 4 are solid pieces
 *   5 the phone stand starter comes in as a copy                  6 two things kept as "foot" in My shapes: still there after a reload, drags in
 *   flock -w 1800 /var/lock/cadcraft-browser.lock timeout 600 node tools/modelcraft-test/browser-mw-445-lane3-1210.mjs      (as root)
 */
import { ok, start, problems } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
await ev(() => { window.ccInput.run('camera.iso'); });
await frame();
const info = () => ev(() => {
  const m = window.modelcraft.model, ids = [...m.root.insts.keys()];
  const last = ids.at(-1), inst = last === undefined ? null : m.root.insts.get(last);
  const d = inst ? m.defs.get(inst.def) : null;
  const bb = inst ? m.bbox(d, inst.m) : null;
  return { n: ids.length, last, name: d?.name, kind: d?.kind, kids: d?.insts ? d.insts.size : 0, def: inst?.def, mz: inst ? [inst.m[8], inst.m[9], inst.m[10]] : null, nv: d?.mesh ? d.mesh.vertexCount : null,
    bb: bb && { min: bb.min.map((v) => +v.toFixed(4)), max: bb.max.map((v) => +v.toFixed(4)) }, sel: window.modelcraft.host.sel.length, ids };
});
const scr = (p) => ev((p) => { const s = window.modelcraft.cam.project(p); return { x: s[0], y: s[1] }; }, p);
const near = (a, b, e = 0.03) => Math.abs(a - b) <= e;
const size = async (k, text) => { await page.fill(`[data-sh-size="${k}"]`, text); await page.press(`[data-sh-size="${k}"]`, 'Enter'); await page.dispatchEvent(`[data-sh-size="${k}"]`, 'change'); await frame(); };
const freeSpot = (box, from = [850, 700]) => ev(([bx, by, fx, fy]) => {
  const mc = window.modelcraft;
  for (let sy = fy; sy > 250; sy -= 30) for (let sx = fx; sx > 300; sx -= 30) {
    const e = document.elementFromPoint(bx + sx, by + sy);
    if (!e?.hasAttribute('data-over')) continue;
    const r = mc.cam.ray(sx, sy);
    if (r.d[2] >= -0.05) continue;
    const t = -r.o[2] / r.d[2];
    return { sx, sy, x: r.o[0] + r.d[0] * t, y: r.o[1] + r.d[1] * t };
  }
  return null;
}, [box.x, box.y, ...from]);
const overBox = () => ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const openShelf = async () => { await ev(() => window.ccInput.run('draw.shapes')); await frame(); };
const tab = async (g) => { await page.click(`[data-sh-group="${g}"]`); await frame(); };
const dropOn = async (pickId, at) => {
  await page.locator(`[data-sh-pick="${pickId}"]`).dragTo(page.locator('[data-over]'), { targetPosition: at });
  await frame();
};

// 1 open Shapes: groups with pictures; search "star" gives one result
await openShelf();
ok(await page.isVisible('[data-sh-panel]'), 'Shapes opens a panel');
const groups = await page.$$eval('[data-sh-group]', (b) => b.map((x) => x.dataset.shGroup));
ok(groups.join() === 'basic,flat,building,letters,starters,mine', 'groups: basic, flat, building, letters, starters, mine', groups.join());
for (const g of groups.filter((x) => x !== 'mine')) {
  await tab(g);
  const n = (await page.$$('[data-sh-tiles] [data-sh-pick]')).length;
  const drawn = await page.$$eval('[data-sh-tiles] canvas', (c) => c.every((x) => { const d = x.getContext('2d').getImageData(0, 0, x.width, x.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }));
  ok(n > 0 && drawn, `group ${g}: ${n} pictures, every one drawn`);
}
await tab('letters');
ok((await page.$$('[data-sh-tiles] [data-sh-pick^="letter:"]')).length === 36, 'letters group shows 36 (A to Z, 0 to 9)');
await shot('445l3-1-letters');
await tab('basic');
await page.fill('[data-sh-search]', 'star');
await frame();
const found = await page.$$eval('[data-sh-tiles] [data-sh-pick]', (b) => b.map((x) => x.dataset.shPick));
ok(found.length === 1 && found[0] === 'shape:star', 'search "star" gives one result', found.join());
await page.fill('[data-sh-search]', 'stand');
await frame();
ok((await page.$$eval('[data-sh-tiles] [data-sh-pick]', (b) => b.map((x) => x.dataset.shPick))).join() === 'starter:phoneStand', 'search finds a starter model by name too');
await page.fill('[data-sh-search]', ''); await page.dispatchEvent('[data-sh-search]', 'input');

// 2 drag the star onto the ground; 7 points and a new thickness follow
let box = await overBox();
const spot = await freeSpot(box);
ok(!!spot, 'a free ground point was found');
await tab('flat');
const n0 = (await info()).n;
await dropOn('shape:star', { x: spot.sx, y: spot.sy });
let s = await info();
ok(s.n === n0 + 1 && s.name === 'Star' && near(s.bb.min[2], 0, 1e-3), 'the star dropped on the ground lands standing on it', JSON.stringify(s.bb));
ok(near((s.bb.min[0] + s.bb.max[0]) / 2, spot.x, 0.15), 'it lands where it was dropped');
const nv5 = s.nv;
await size('points', '7');
await size('thickness', '0.6');
s = await info();
ok(s.n === n0 + 1 && near(s.bb.max[2], 0.6) && s.nv !== null && s.nv !== nv5, `7 points and thickness 0.6 follow (vertices ${nv5} -> ${s.nv}, height ${s.bb.max[2]})`);
await shot('445l3-2-star');

// 3 drag a cylinder onto the sloping face of a wedge: it sits on the face, square to it
await tab('basic');
await page.click('[data-sh-shape="wedge"]');
const spot2 = await freeSpot(box, [500, 650]);
await dropOn('shape:wedge', { x: spot2.sx, y: spot2.sy });
const w = await info();
// wedge section: (-w/2,0) (w/2,0) (w/2,h): the slope rises toward +x; a point on it halfway
const wx = (w.bb.min[0] + w.bb.max[0]) / 2, wy = (w.bb.min[1] + w.bb.max[1]) / 2, ww = w.bb.max[0] - w.bb.min[0], wh = w.bb.max[2];
const onSlope = await scr([wx + ww * 0.1, wy, wh * 0.6]);
await dropOn('shape:cylinder', { x: onSlope.x, y: onSlope.y });
s = await info();
const nrm = [-wh, 0, ww], nl = Math.hypot(...nrm), want = nrm.map((v) => v / nl);
const dotp = s.mz[0] * want[0] + s.mz[1] * want[1] + s.mz[2] * want[2];
ok(s.name === 'Cylinder' && s.n === w.n + 1 && dotp > 0.98, `the cylinder dropped on the slope stands along the face (axis . face normal = ${dotp.toFixed(3)})`, JSON.stringify(s.mz));
await shot('445l3-3-slope');

// 4 the letter R and the digit 4: solid pieces
for (const ch of ['R', '4']) {
  await tab('letters');
  await page.click(`[data-sh-pick="letter:${ch}"]`);
  const b = (await info()).n;
  await page.click('[data-sh-insert]');
  await page.waitForFunction((n) => window.modelcraft.model.root.insts.size === n, b + 1, { timeout: 30000 });
  await frame();
  s = await info();
  const solid = await ev(async (id) => {
    const PM = await window.__load('print-mc\\.js'), m = window.modelcraft.model, tris = PM.printTriangles(m, { path: [], sel: [{ t: 'i', id }] }).tris;
    const key = (p) => p.map((v) => Math.round(v * 1000)).join(','), E = new Map();
    let vol = 0;
    for (const { p } of tris) {
      for (let i = 0; i < 3; i++) { const k = key(p[i]) + '>' + key(p[(i + 1) % 3]); E.set(k, (E.get(k) || 0) + 1); }
      const [A, B, C] = p; vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    }
    let open = 0;
    for (const [k, n] of E) { const [a, b] = k.split('>'); if (n !== 1 || E.get(b + '>' + a) !== 1) open++; }
    return { tris: tris.length, open, vol: +vol.toFixed(1) };
  }, s.last);
  ok(s.n === b + 1 && new RegExp('^' + ch).test(s.name) && near(s.bb.max[2] - s.bb.min[2], 0.05, 1e-3) && s.bb.max[1] - s.bb.min[1] > 0.1, `letter ${ch}: a piece 0.05 deep and ${(s.bb.max[1] - s.bb.min[1]).toFixed(2)} tall`, JSON.stringify(s.bb));
  ok(solid.tris > 12 && solid.open === 0 && solid.vol > 0, `letter ${ch}: a closed solid (${solid.tris} triangles, no open edge, volume ${solid.vol} mm3)`, JSON.stringify(solid));
}
await size('depth', '0.2');
await page.click('[data-sh-pick="letter:A"]');
await size('depth', '0.2');
{ const b = (await info()).n; await page.click('[data-sh-insert]'); await page.waitForFunction((n) => window.modelcraft.model.root.insts.size === n, b + 1, { timeout: 30000 }); s = await info(); ok(near(s.bb.max[2] - s.bb.min[2], 0.2, 1e-3), 'a typed Depth of 0.2 gives a letter 0.2 deep', JSON.stringify(s.bb)); }
await shot('445l3-4-letters');

// 5 the phone stand starter comes in as a copy
await tab('starters');
ok((await page.$$('[data-sh-tiles] [data-sh-pick^="starter:"]')).length === 5, 'five starter models');
await page.click('[data-sh-pick="starter:phoneStand"]');
const b5 = await info();
await page.click('[data-sh-insert]'); await frame();
const p1 = await info();
await page.click('[data-sh-insert]'); await frame();
const p2 = await info();
ok(p1.n === b5.n + 1 && p1.kind === 'group' && p1.kids === 3 && /phone stand/i.test(p1.name), 'the phone stand comes in as a group of 3 parts', JSON.stringify({ n: p1.n, kind: p1.kind, kids: p1.kids, name: p1.name }));
ok(p2.n === b5.n + 2 && p2.def !== p1.def, 'each one is its own copy (a new definition each time)');
ok(p1.bb.max[2] > 0.07 && p1.bb.max[2] < 0.1 && near(p1.bb.min[2], 0, 1e-3), 'it stands on the ground, about 8 cm high', JSON.stringify(p1.bb));
await ev(() => window.modelcraft.model.undo());
ok((await info()).n === b5.n + 1, 'one undo takes one copy away');
await shot('445l3-5-starter');

// 6 keep two things as "foot": on the shelf after a reload, and drags in
const ids = (await info()).ids;
await ev((ids) => window.modelcraft.host.setSel(ids.slice(-2).map((id) => ({ t: 'i', id }))), ids);
await tab('mine');
ok(await page.isVisible('[data-sh-keep]'), 'My shapes shows the Keep selection row');
await page.fill('[data-sh-keep-name]', 'foot');
await page.click('[data-sh-keep-btn]');
await frame();
ok((await page.$$('[data-sh-tiles] [data-sh-pick^="mine:"]')).length === 1, 'the kept shape is on the shelf');
ok((await page.$$eval('[data-sh-tiles] canvas', (c) => c.every((x) => { const d = x.getContext('2d').getImageData(0, 0, x.width, x.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }))), 'it has a picture');
const keptOne = await ev(() => JSON.parse(localStorage.getItem('cc-mc-my-shapes') || '[]').map((e) => e.name));
ok(keptOne.join() === 'foot', 'it is in this browser\'s store under its name', keptOne.join());
await shot('445l3-6-kept');
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
await page.selectOption('[data-units]', 'm');
await ev(() => { window.ccInput.run('camera.iso'); });
await frame();
await openShelf();
await tab('mine');
const after = await page.$$eval('[data-sh-tiles] [data-sh-pick]', (b) => b.map((x) => x.textContent.trim()));
ok(after.join() === 'foot', 'after a reload "foot" is still on the shelf', after.join());
box = await overBox();
const spot3 = await freeSpot(box);
const m0 = (await info()).n, ids0 = (await info()).ids;
await dropOn('mine:s1', { x: spot3.sx, y: spot3.sy });
s = await info();
const fresh = s.ids.filter((i) => !ids0.includes(i));
const fb = await ev((ids) => { const m = window.modelcraft.model; let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity; for (const id of ids) { const i = m.root.insts.get(id), b = m.bbox(m.defs.get(i.def), i.m); lo = Math.min(lo, b.min[2]); hi = Math.max(hi, b.max[2]); x0 = Math.min(x0, b.min[0]); x1 = Math.max(x1, b.max[0]); } return { lo, hi, cx: (x0 + x1) / 2 }; }, fresh);
ok(fresh.length === 2 && near(fb.lo, 0, 0.02) && fb.hi > 0.01, `"foot" drags in as its two things (${fresh.length}), standing on the ground (z ${fb.lo.toFixed(3)} .. ${fb.hi.toFixed(3)})`);
ok(near(fb.cx, spot3.x, 0.25), 'and centered where it was dropped', `${fb.cx.toFixed(2)} vs ${spot3.x.toFixed(2)}`);
await shot('445l3-6-foot');
// rename and delete
page.once('dialog', () => {});
const dlg = page.waitForSelector('dialog[open] input', { timeout: 5000 }).catch(() => null);
await page.click('[data-sh-mine-rename]');
const inp = await dlg;
if (inp) { await inp.fill('shoe'); await page.keyboard.press('Enter'); await frame(); }
const renamed = await ev(() => JSON.parse(localStorage.getItem('cc-mc-my-shapes') || '[]').map((e) => e.name).join());
ok(renamed === 'shoe', 'rename changes the name in the store', renamed);
await page.click('[data-sh-mine-delete]'); await frame();
ok((await ev(() => JSON.parse(localStorage.getItem('cc-mc-my-shapes') || '[]').length)) === 0 && !(await page.$('[data-sh-tiles] [data-sh-pick]')), 'delete removes it from the shelf and the store');
ok(await page.isVisible('[data-sh-empty]'), 'an empty shelf says what to do');
for (let i = problems.length; i--;) if (/status of 429/.test(problems[i])) problems.splice(i, 1);
await finish('MW.445 lane 3 browser');
