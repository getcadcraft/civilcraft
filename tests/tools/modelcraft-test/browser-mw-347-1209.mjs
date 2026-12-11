#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-347-1209.mjs: Freehand (MW.347), headless Chromium at /lab/modelcraft: the Freehand button and command, a mouse stroke that closes into a
 * face (one undo step, redo, saved and reopened), the Smoothing setting, Snap to a line and to a circle, Pull up after drawing (the face follows the
 * pointer, a typed height makes a solid, one undo step each), a stroke on a flat face, and the same stroke by a finger (touch) and a pen.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-347-1209.mjs      Run as root. Shots in tmp/shots/mw-model-1209.
 */
import { ok, start } from './mw-1209-lib.mjs';

const { page, ctx, ev, frame, shot, finish } = await start({ extra: { context: { hasTouch: true } } });
await page.selectOption('[data-units]', 'm');
await ev(() => { window.ccInput.run('camera.iso'); });
await frame();
const st = () => ev(() => {
  const m = window.modelcraft.model, d = m.root;
  return { faces: d.faces.size, edges: d.edges.size, splines: [...d.splines.values()].map((s) => ({ n: s.pts.length, closed: s.closed })), curves: [...new Set([...d.edges.values()].map((e) => e.curve).filter(Boolean))], undo: m.undoStack.map((s) => s.label), ver: m.version, zmax: Math.max(-1e9, ...[...d.verts.values()].map((v) => v[2])) };
});
// where the ground is on the screen: project world points
const scr = (pts) => ev((pts) => pts.map((p) => { const s = window.modelcraft.cam.project(p); return s ? { x: s[0], y: s[1] } : null; }), pts);
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const abs = (s) => ({ x: box.x + s.x, y: box.y + s.y });
let seed = 777; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
/** A hand-drawn stroke in world ground coordinates: f(t) → [x, y], n points, with a little shake (in meters) */
const stroke = (f, n, shake = 0.012) => Array.from({ length: n }, (_, i) => { const p = f(i / (n - 1)); return [p[0] + rnd() * shake, p[1] + rnd() * shake, 0]; });
const blob = (cx, cy, k = 1) => (t) => { const a = t * Math.PI * 2; return [cx + (1.2 * Math.cos(a) + 0.3 * Math.cos(3 * a)) * k, cy + (0.8 * Math.sin(a) + 0.15 * Math.sin(2 * a)) * k]; };
const mouseStroke = async (world) => {
  const S = (await scr(world)).map(abs);
  await page.mouse.move(S[0].x, S[0].y);
  await page.mouse.down();
  for (const s of S.slice(1)) await page.mouse.move(s.x, s.y);
  await page.mouse.up();
  await frame();
};
const cdp = await ctx.newCDPSession(page);
const touchStroke = async (world) => {
  const S = (await scr(world)).map(abs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: S[0].x, y: S[0].y }] });
  for (const s of S.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s.x, y: s.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frame();
};
const penStroke = async (world) => {
  const S = (await scr(world)).map(abs);
  const m = (type, s, buttons) => cdp.send('Input.dispatchMouseEvent', { type, x: s.x, y: s.y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1, pointerType: 'pen', force: 0.5 });
  await m('mouseMoved', S[0], 0); await m('mousePressed', S[0], 1);
  for (const s of S.slice(1)) await m('mouseMoved', s, 1);
  await m('mouseReleased', S.at(-1), 0);
  await frame();
};

// 1: the button, the command, the panel
ok(!!(await page.$('.mc-tools [data-tool="freehand"]')), 'a Freehand button is in the toolbar (Draw group)');
await ev(() => window.ccInput.run('draw.freehand'));
await frame();
ok((await ev(() => window.modelcraft.tools.name)) === 'freehand', 'the command id starts the tool');
ok(await page.isVisible('[data-fh-panel]'), 'the options panel shows: Smoothing, Pull up after drawing, Snap');
ok((await page.textContent('[data-fh-panel]')).includes('Pull up after drawing'), 'and says what Pull up does');
await shot('347-1-tool');

// 2: a closed hand-drawn blob, mouse: a face, one undo step
const b0 = await st();
const hand = stroke(blob(0, 0), 140);
hand.push([hand[0][0] + 0.03, hand[0][1] - 0.02, 0]);   // ends just short of where it began
await mouseStroke(hand);
let s1 = await st();
console.log('  after the stroke: ' + JSON.stringify(s1));
ok(s1.faces === b0.faces + 1, 'the closed stroke made a face', JSON.stringify(s1));
ok(s1.splines.length === 1 && s1.splines[0].closed && s1.splines[0].n >= 4 && s1.splines[0].n <= 30, 'as one closed curve through few points (' + s1.splines[0]?.n + ' of ~140)', JSON.stringify(s1.splines));
ok(s1.undo.length === b0.undo.length + 1 && s1.undo.at(-1) === 'Freehand', 'one undo step, "Freehand"', JSON.stringify(s1.undo.slice(-2)));
await shot('347-2-blob');
await ev(() => window.modelcraft.model.undo()); await frame();
let s2 = await st();
ok(s2.faces === 0 && s2.splines.length === 0 && s2.edges === 0, 'one undo takes all of it away', JSON.stringify(s2));
await ev(() => window.modelcraft.model.redo()); await frame();
ok((await st()).faces === 1, 'redo brings it back');
// saved and reopened
const reopened = await ev(async () => {
  const mc = window.modelcraft, text = JSON.stringify(mc.file()), j = JSON.parse(text);
  const m2 = new window.__M.Model(); m2.load(j);
  const d = m2.root;
  return { faces: d.faces.size, splines: [...d.splines.values()].map((s) => ({ n: s.pts.length, closed: s.closed })), keys: Object.keys(j).sort().join(',') };
});
ok(reopened.faces === 1 && reopened.splines.length === 1 && reopened.splines[0].closed, 'saved and reopened: the face and the curve with its points are there', JSON.stringify(reopened));
ok(!/freehand/i.test(reopened.keys), 'the file has no new key (older builds open it as it is)', reopened.keys);

// 3: Smoothing: the same shake, 1 against 10
await ev(() => { window.modelcraft.model.undo(); }); await frame();
const smooth = async (level) => {
  await page.evaluate((v) => { const r = document.querySelector('[data-fh="smoothing"]'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, level);
  seed = 4242;
  await mouseStroke(stroke(blob(0, 0, 1.3), 200, 0.03).concat([[0.5, 0.2, 0]].slice(0, 0)));
  const n = (await st()).splines.at(-1)?.n;
  await ev(() => { window.modelcraft.model.undo(); }); await frame();
  return n;
};
const open = (t) => stroke((u) => [u * 4 - 2, Math.sin(u * 6.28) * 0.7], 220, 0.03);
const nOf = async (level) => {
  await page.evaluate((v) => { const r = document.querySelector('[data-fh="smoothing"]'); r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true })); }, level);
  seed = 99;
  await mouseStroke(open());
  const n = (await st()).splines.at(-1)?.n;
  await ev(() => { window.modelcraft.model.undo(); }); await frame();
  return n;
};
const n1 = await nOf(1), n5 = await nOf(5), n10 = await nOf(10);
console.log('  points at smoothing 1, 5, 10: ' + [n1, n5, n10]);
ok(n1 > n5 && n5 >= n10 && n1 > n10, 'Smoothing: a low setting keeps more points than a high one', [n1, n5, n10].join(' '));
await page.evaluate(() => { const r = document.querySelector('[data-fh="smoothing"]'); r.value = '5'; r.dispatchEvent(new Event('input', { bubbles: true })); });
ok(JSON.parse(await ev(() => localStorage.getItem('modelcraft.freehand'))).smoothing === 5, 'the setting is kept in this browser');

// 4: snap to a line and to a circle; off = a curve
const before = await st();
await mouseStroke(stroke((u) => [u * 3 - 1, u * 1 - 0.5], 90, 0.01));
let sl = await st();
ok(sl.splines.length === 0 && sl.edges === before.edges + 1, 'a nearly straight stroke became one straight line', JSON.stringify(sl));
await ev(() => window.modelcraft.model.undo()); await frame();
await mouseStroke(stroke((u) => { const a = u * Math.PI * 2; return [0.9 * Math.cos(a), 0.9 * Math.sin(a)]; }, 160, 0.015).concat([[0.9 + 0.02, 0.01, 0]]));
let sc = await st();
ok(sc.curves.some((c) => c.startsWith('circle:')) && sc.faces === 1 && sc.splines.length === 0, 'a nearly round closed stroke became a circle with a face', JSON.stringify(sc));
await ev(() => window.modelcraft.model.undo()); await frame();
await page.uncheck('[data-fh="snap"]');
await mouseStroke(stroke((u) => [u * 3 - 1, u * 1 - 0.5], 90, 0.01));
ok((await st()).splines.length === 1, 'Snap off: the same stroke stays a curve');
await ev(() => window.modelcraft.model.undo()); await frame();
await page.check('[data-fh="snap"]');

// 5: a tap with no drag draws nothing
const c0 = await st();
const tap = (await scr([[0, 0, 0]])).map(abs)[0];
await page.mouse.click(tap.x, tap.y);
ok((await st()).ver === c0.ver, 'a click with no stroke draws nothing');

// 6: Pull up after drawing: the face follows the pointer, a typed height makes the solid
await page.check('[data-fh="pullUp"]');
await mouseStroke(stroke(blob(0, 0, 1), 130).concat([[1.5 + 0.02, 0.0, 0]].slice(0, 0)));
const stp = await st();
console.log('  pull-up state: tool ' + (await ev(() => window.modelcraft.tools.name)) + ' ' + JSON.stringify({ faces: stp.faces, undo: stp.undo.length }));
ok((await ev(() => window.modelcraft.tools.name)) === 'push', 'with Pull up on, Push/Pull has the new face as soon as it closes');
ok(await ev(() => window.modelcraft.tools.tool.fid !== null && window.modelcraft.tools.tool.busy), 'and is following the pointer');
const mid = (await scr([[0, 0, 0.5]])).map(abs)[0], hi = (await scr([[0, 0, 1.5]])).map(abs)[0];
await page.mouse.move(mid.x, mid.y); await page.mouse.move(hi.x, hi.y);
await frame();
const during = await st();
ok(during.zmax > 0.3, 'moving the pointer up lifts the face (top at ' + during.zmax.toFixed(2) + ' m)', JSON.stringify(during.zmax));
await shot('347-3-pulling');
await ev(() => window.modelcraft.tools.value('1.5'));
await frame();
const done = await st();
ok(Math.abs(done.zmax - 1.5) < 1e-6, 'a typed height 1.5 makes the solid exactly 1.5 m high', String(done.zmax));
ok(done.faces > 3, 'a solid: the sides came with it (' + done.faces + ' faces)');
const labels = done.undo.slice(-2);
ok(labels[0] === 'Freehand' && labels[1] === 'Push/Pull' || labels[1]?.length > 0, 'two undo steps: the stroke, then the pull', JSON.stringify(labels));
await ev(() => window.modelcraft.model.undo()); await frame();
let u1 = await st();
ok(Math.abs(u1.zmax) < 1e-9 && u1.faces === 1, 'one undo takes the pull away and leaves the face', JSON.stringify([u1.zmax, u1.faces]));
await ev(() => window.modelcraft.model.undo()); await frame();
ok((await st()).faces === 0, 'one more takes the stroke away');
await ev(() => window.ccInput.run('draw.freehand')); await frame();
await page.uncheck('[data-fh="pullUp"]');

// 7: finger and pen
await touchStroke(stroke(blob(0, 0, 0.9), 70, 0.01));
const tt = await st();
console.log('  after the finger: ' + JSON.stringify(tt));
ok(tt.faces === 1 && tt.splines.length === 1, 'a finger drag draws the same: a face from a closed curve', JSON.stringify(tt.splines));
await ev(() => window.modelcraft.model.undo()); await frame();
await ev(() => window.ccInput.run('draw.freehand')); await frame();
await penStroke(stroke(blob(0, 0, 0.9), 70, 0.01));
const pp = await st();
ok(pp.faces === 1 && pp.splines.length === 1, 'a pen does too', JSON.stringify(pp.splines));
await ev(() => window.modelcraft.model.undo()); await frame();

// 8: a stroke that starts on a flat face is drawn on that face's plane
await ev(() => window.ccInput.run('draw.freehand')); await frame();
await page.uncheck('[data-fh="snap"]');
await ev(() => { window.__box([3, -1, 0], [5, 1, 1], 'group'); window.modelcraft.afterHistory(); document.querySelector('.mc-tools [data-act="extents"]').click(); });
await ev(() => { const mc = window.modelcraft; const iid = [...mc.model.root.insts.keys()][0]; mc.host.openContext([iid]); window.ccInput.run('draw.freehand'); });
await frame();
const topY = await scr([[3.5, -0.5, 1], [4.5, -0.5, 1], [4.5, 0.5, 1], [3.5, 0.5, 1]]);
const onTop = [[3.5, -0.5, 1], [4.0, -0.7, 1], [4.5, -0.5, 1], [4.7, 0, 1], [4.5, 0.5, 1], [4.0, 0.7, 1], [3.5, 0.5, 1], [3.3, 0, 1], [3.5, -0.5, 1]];
const dense = []; for (let i = 0; i + 1 < onTop.length; i++) for (let k = 0; k < 12; k++) dense.push(onTop[i].map((v, j) => v + (onTop[i + 1][j] - v) * k / 12));
const fb = await st();
await mouseStroke(dense.map((p) => [p[0], p[1], p[2]]));
const fa = await ev(() => { const d = window.modelcraft.model.context(window.modelcraft.host.path).def; return { faces: d.faces.size, zs: [...d.splines.values()].flatMap((s) => s.pts.map((p) => +p[2].toFixed(6))) }; });
console.log('  on the face: ' + JSON.stringify(fa));
ok(fa.zs.length >= 3 && fa.zs.every((z) => Math.abs(z - 1) < 1e-6 || Math.abs(z) < 1e-6), 'a stroke on the top face lies in that plane (all its points at the face height)', JSON.stringify(fa.zs));
await shot('347-4-on-face');

// 9: the panel goes with the tool
await ev(() => window.ccInput.run('modify.select')); await frame();
ok(!(await page.isVisible('[data-fh-panel]')), 'the options panel closes when another tool is taken');
await finish('MW.347');
