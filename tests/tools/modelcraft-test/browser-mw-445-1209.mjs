#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-445-1209.mjs: the Shapes shelf (MW.445), headless Chromium at /lab/modelcraft: the Shapes button and command, the panel (groups,
 * pictures, search), Insert in the middle of the view, a click on the ground, a picture dragged onto the ground and onto the top of a box
 * (it stands along the face), typed sizes that change the shape just placed (no new undo step) and the next ones, a refused size, undo and redo,
 * every recipe placed through the panel, and the panel closing when another tool takes over.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-445-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import { ok, start, problems } from './mw-1209-lib.mjs';

const { page, ev, frame, shot, finish } = await start();
await page.selectOption('[data-units]', 'm');
await ev(() => { window.ccInput.run('camera.iso'); });
await frame();
const info = () => ev(() => {
  const m = window.modelcraft.model, ids = [...m.root.insts.keys()];
  const last = ids.at(-1), inst = last === undefined ? null : m.root.insts.get(last);
  const bb = inst ? m.bbox(m.defs.get(inst.def), inst.m) : null;
  return { n: ids.length, undo: m.undoStack.length, bb: bb && { min: bb.min.map((v) => +v.toFixed(4)), max: bb.max.map((v) => +v.toFixed(4)) }, name: inst && m.defs.get(inst.def).name, sel: window.modelcraft.host.sel.length };
});
const scr = (p) => ev((p) => { const s = window.modelcraft.cam.project(p); return { x: s[0], y: s[1] }; }, p);
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;
const size = async (k, text) => { await page.fill(`[data-sh-size="${k}"]`, text); await page.press(`[data-sh-size="${k}"]`, 'Enter'); await page.dispatchEvent(`[data-sh-size="${k}"]`, 'change'); await frame(); };

// 1 the button, the command, the panel
ok(!!(await page.$('.mc-tools [data-tool="shapes"]')), 'a Shapes button is in the toolbar (Draw group)');
await ev(() => window.ccInput.run('draw.shapes'));
await frame();
ok((await ev(() => window.modelcraft.tools.name)) === 'shapes', 'the command id starts the tool');
ok(await page.isVisible('[data-sh-panel]'), 'the panel shows');
const groups = await page.$$eval('[data-sh-group]', (b) => b.map((x) => x.dataset.shGroup));
ok(groups.join() === 'basic,flat,building,letters,starters,mine', 'six tabs: basic, flat, building, letters, starters, mine', groups.join());
ok((await page.$$('[data-sh-tiles] [data-sh-shape]')).length >= 15, 'the basic group shows 15 or more pictures');
ok((await page.$$eval('[data-sh-tiles] canvas', (c) => c.every((x) => { const d = x.getContext('2d').getImageData(0, 0, x.width, x.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }))), 'every picture is drawn (not blank)');
await shot('445-1-panel');
// search
await page.fill('[data-sh-search]', 'star');
await frame();
const found = await page.$$eval('[data-sh-tiles] [data-sh-shape]', (b) => b.map((x) => x.dataset.shShape));
ok(found.includes('star') && found.includes('arrow') === false, 'search finds a shape by name', found.join());
await page.fill('[data-sh-search]', 'zzzz'); await frame();
ok(await page.isVisible('[data-sh-none]'), 'a search with no match says so');
await page.fill('[data-sh-search]', ''); await page.dispatchEvent('[data-sh-search]', 'input');
await page.click('[data-sh-group="flat"]');
ok((await page.$$('[data-sh-tiles] [data-sh-shape]')).length >= 15, 'the flat group shows its pictures');
await page.click('[data-sh-group="basic"]');

// 2 Insert
const n0 = (await info()).n;
await page.click('[data-sh-shape="cylinder"]');
await page.click('[data-sh-insert]');
await frame();
let s = await info();
ok(s.n === n0 + 1 && s.name === 'Cylinder' && s.sel === 1, 'Insert places a Cylinder and selects it', JSON.stringify(s));
ok(near(s.bb.min[2], 0, 1e-3) && s.bb.max[2] > 0.5, 'it stands on the ground', JSON.stringify(s.bb));
await shot('445-2-insert');
// 3 sizes change the shape just placed, with no new undo step
const u1 = s.undo;
await size('height', '2');
s = await info();
ok(s.n === n0 + 1 && s.undo === u1 && near(s.bb.max[2], 2), 'a typed Height changes the placed shape, in the same undo step', JSON.stringify(s));
await size('radius', '0.25');
s = await info();
ok(near(s.bb.max[0] - s.bb.min[0], 0.5, 0.02), 'Radius 0.25 makes it 0.5 across', JSON.stringify(s.bb));
await size('radius', 'banana');
console.log('  after banana', JSON.stringify(await info()), await page.inputValue('[data-sh-size="radius"]'));
ok((await page.inputValue('[data-sh-size="radius"]')).length > 0 && near((await info()).bb.max[0] - (await info()).bb.min[0], 0.5, 0.02), 'a size that is not a number is refused and the old one kept');
await size('height', '5000');
s = await info();
ok(s.bb.max[2] <= 1000.01, 'a huge size is held to its limit', String(s.bb.max[2]));
await size('height', '1');
// 4 click on the ground
await page.click('[data-sh-shape="pyramid"]');
// a ground point with nothing over it (panels, guides): scan the view, ask the camera where the ray meets z = 0
const spot = await ev(([bx, by]) => {
  const mc = window.modelcraft;
  for (let sy = 700; sy > 250; sy -= 30) for (let sx = 850; sx > 300; sx -= 30) {
    const e = document.elementFromPoint(bx + sx, by + sy);
    if (!e?.hasAttribute('data-over')) continue;
    const r = mc.cam.ray(sx, sy);
    if (r.d[2] >= -0.05) continue;
    const t = -r.o[2] / r.d[2];
    return { sx, sy, x: r.o[0] + r.d[0] * t, y: r.o[1] + r.d[1] * t };
  }
  return null;
}, [box.x, box.y]);
ok(!!spot, 'a free ground point was found in the view');
const gx = spot.x, g = { x: spot.sx, y: spot.sy };
await page.mouse.move(box.x + g.x, box.y + g.y);
await page.mouse.click(box.x + g.x, box.y + g.y);
console.log('  ground click at world x', gx, 'screen', Math.round(box.x + g.x), Math.round(box.y + g.y));
await frame();
s = await info();
ok(s.n === n0 + 2 && s.name === 'Pyramid', 'a click on the ground places a Pyramid', JSON.stringify(s));
ok(near((s.bb.min[0] + s.bb.max[0]) / 2, gx, 0.1) && near((s.bb.min[1] + s.bb.max[1]) / 2, spot.y, 0.1) && near(s.bb.min[2], 0, 1e-3), 'it stands where the pointer was, on the ground', JSON.stringify(s.bb));
// a size typed now changes the pyramid, not the cylinder
await size('height', '2');
s = await info();
ok(s.n === n0 + 2 && near(s.bb.max[2], 2), 'sizes change the newest shape only');
// 5 undo and redo
await ev(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory?.(); });
ok((await info()).n === n0 + 1, 'one undo takes the pyramid away');
await ev(() => { window.modelcraft.model.redo(); window.modelcraft.afterHistory?.(); });
s = await info();
ok(s.n === n0 + 2 && near(s.bb.max[2], 2), 'redo brings it back with its size');
// 6 drag a picture onto the ground and onto a face
await ev(() => window.__box([-3, -1, 0], [-1, 1, 1.5], 'group'));
await frame();
const nb = (await info()).n;
await page.click('[data-sh-shape="box"]');
const top = await scr([-2, 0, 1.5]);
await page.dragAndDrop('[data-sh-shape="cone"]', '[data-over]', { targetPosition: { x: top.x, y: top.y } }).catch(async () => {
  await page.locator('[data-sh-shape="cone"]').dragTo(page.locator('[data-over]'), { targetPosition: { x: top.x, y: top.y } });
});
await frame();
s = await info();
ok(s.n === nb + 1 && s.name === 'Cone', 'a picture dragged into the view places the shape', JSON.stringify(s));
ok(near(s.bb.min[2], 1.5, 0.03) && near((s.bb.min[0] + s.bb.max[0]) / 2, -2, 0.15), 'dropped on the top of the box it stands on that face', JSON.stringify(s.bb));
await shot('445-3-drop-on-face');
// 7 every recipe through the panel
const ids = await page.evaluate(async () => (await import('/assets/apps/modelcraft/dev/shapes-shelf.js')).SHAPES.map((d) => d.id));
let bad = [];
for (const g of groups) {
  await page.click(`[data-sh-group="${g}"]`);
  for (const id of await page.$$eval('[data-sh-tiles] [data-sh-shape]', (b) => b.map((x) => x.dataset.shShape))) {
    const before = (await info()).n;
    await page.click(`[data-sh-shape="${id}"]`);
    await page.click('[data-sh-insert]');
    const a = await info();
    if (a.n !== before + 1 || !(a.bb.max[2] > a.bb.min[2] + 1e-6 || id === 'x') || !near(a.bb.min[2], 0, 1e-3)) bad.push(id);
  }
}
ok(bad.length === 0 && ids.length >= 40, `all ${ids.length} recipes place from the panel, each standing on the ground`, bad.join());
await ev(() => window.modelcraft.view.invalidate()); await frame();
await shot('445-4-all');
// 8 another tool closes the panel
await page.click('.mc-tools [data-tool="select"]');
await frame();
ok(!(await page.$('[data-sh-panel]')), 'choosing another tool closes the panel');
for (let i = problems.length; i--;) if (/status of 429/.test(problems[i])) problems.splice(i, 1);   // the busy site's rate limit, not the page
await finish('MW.445 browser');
