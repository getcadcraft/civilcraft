#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-469-1209.mjs: free handles on new points (MW.469), headless Chromium at /lab/modelcraft, Curve workspace.
 * Switch off: Ctrl+drag adds smooth points. Switch on: Ctrl+drag adds points with free handles (pull one, the other stays).
 * Select all, Free: one undo brings all back. Reload: the switch is as left.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-469-1209.mjs      Run as root.
 */
import { ok, start } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start();
const open = async () => {
  await ev(async () => {
    const mc = window.modelcraft, C = await window.__load('mesh/curve\\.js'), M = await window.__load('mesh\\.js');
    const iid = mc.model.change('curve', (m) => { const d = m.newMeshDef(new M.Mesh(), 'Outline'); d.curve = C.newCurve('bezier', 4); return m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }), path = [iid];
    mc.host.setSel([{ t: 'i', id: iid }]); mc.setWorkspace('curve');
  });
  await frame();
};
await open();
const pts = () => ev(() => window.modelcraft.tools.tool.curve.splines.map((s) => s.points.map((q) => ({ h: q.h, p: q.p, hl: q.hl, hr: q.hr }))));
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const drag = async (x, y, dx, dy) => {
  await page.keyboard.down('Control');
  await page.mouse.move(box.x + x, box.y + y); await page.mouse.down(); await page.mouse.move(box.x + x + dx / 2, box.y + y + dy / 2, { steps: 3 }); await page.mouse.move(box.x + x + dx, box.y + y + dy, { steps: 3 }); await page.mouse.up();
  await page.keyboard.up('Control'); await frame();
};
const btn = '[data-cmd="curve-free-new"]';
const state = () => page.getAttribute(btn, 'aria-pressed');
ok(!!(await page.$(btn)), 'the Spline group has the "Free handles on new points" switch');
ok((await state()) === 'false', 'off by default');
// select the last end so each new point follows it
await ev(() => { const t = window.modelcraft.tools.tool; t.sel.clear(); t.sel.add('0:3'); t.selChanged(); });
const n0 = (await pts())[0].length;
for (let k = 0; k < 3; k++) await drag(box.w * 0.3 + k * 90, box.h * 0.75, 40, -50);
let P = (await pts())[0];
ok(P.length === n0 + 3 && P.slice(n0).every((q) => q.h === 'auto'), 'off: three points added by dragging are smooth', JSON.stringify(P.slice(n0).map((q) => q.h)));
await page.click(btn); await frame();
ok((await state()) === 'true', 'switch on: shown pressed');
const before = P.length;
await drag(box.w * 0.3 + 3 * 90, box.h * 0.75, 40, -60);
console.log('  after first on-drag: ' + (await pts())[0].length + ' points (was ' + before + ')');
await drag(box.w * 0.3 + 4 * 90, box.h * 0.6, 40, -50);
console.log('  after second on-drag: ' + (await pts())[0].length + ' points');
P = (await pts())[0];
const nw = P.slice(before);
ok(nw.length === 2 && nw.every((q) => q.h === 'free'), 'on: two points added, handle type free', JSON.stringify(nw.map((q) => q.h)));
const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
ok(nw.every((q) => d(q.hr, q.p) > 0.05 && d(q.hl, q.p) > 0.05), 'both handles are away from the point');
await shot('469-1-corner');
// move one handle of the last point: the other stays
const before2 = JSON.stringify(P[P.length - 1].hl);
await ev(() => { const t = window.modelcraft.tools.tool, i = t.curve.splines[0].points.length - 1; t.sel.clear(); t.sel.add('0:' + i + ':r'); t.selChanged(); });
await ev(() => window.modelcraft.tools.tool.command('grab', { x: 400, y: 300 }));
await page.mouse.move(box.x + 400, box.y + 300); await page.mouse.move(box.x + 460, box.y + 330, { steps: 4 }); await page.mouse.click(box.x + 460, box.y + 330); await frame();
P = (await pts())[0];
ok(JSON.stringify(P[P.length - 1].hl) === before2, 'moving one handle of a new point leaves the other where it was');
// select all, Free: one undo
await ev(() => { const t = window.modelcraft.tools.tool; t.command('select-all'); const f = t.curve.splines[0].points; });
const hist0 = await ev(() => window.modelcraft.model.undoCount?.() ?? null);
await page.click('[data-cmd="curve-handles-vector"]'); await frame();
const vec = (await pts())[0];
ok(vec.every((q) => q.h === 'vector'), 'select all, Corner: every point changed');
await page.click('[data-cmd="curve-handles-free"]'); await frame();
const fr = (await pts())[0];
ok(fr.every((q) => q.h === 'free'), 'select all, Free: every point is free');
await ev(() => window.modelcraft.host.act?.('undo'));
await page.keyboard.press('Control+z').catch(() => {}); await frame();
const after = (await pts())[0];
ok(after.every((q) => q.h === 'vector'), 'one undo brings the points back to what they were before Free', JSON.stringify(after.map((q) => q.h)));
// reload
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
const saved = await ev(() => JSON.parse(localStorage.getItem('modelcraft.settings') || '{}').curveFreeNew);
const live = await ev(() => window.modelcraft.settings.curveFreeNew);
ok(saved === true && live === true, 'after reload the switch is as left (on)', JSON.stringify([saved, live]));
await ev(() => { const o = JSON.parse(localStorage.getItem('modelcraft.settings') || '{}'); o.curveFreeNew = false; localStorage.setItem('modelcraft.settings', JSON.stringify(o)); });
await finish('MW.469');
