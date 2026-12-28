#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pivot-marker-lift.mjs: ModelCraft: the faint marker at a turning point that was set, and the height catches while
 * lifting on the blue axis. The acceptance list on the lab page.
 *   tools/gpu-remote/run.sh --session mw1270 --lab -- tools/modelcraft-test/browser-pivot-marker-lift.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw1270'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? ' | ' + d : '')); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('dialog', (d) => d.accept());
page.on('response', (r) => { if (r.status() >= 400) console.log('  note: ' + r.status() + ' ' + r.url()); });
const ev = (f, a) => page.evaluate(f, a);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200)))));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const near = (a, b, e = 1e-7) => !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < e);
const open = async () => {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__mod = async (f) => import(Object.entries(map).find(([k]) => k.split('?')[0].endsWith('/modelcraft/dev/' + f))[1]);
    window.__M = await window.__mod('model.js'); window.__P = await window.__mod('pivot.js'); window.__G = await window.__mod('group-mods.js');
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    const s = document.createElement('style'); s.textContent = '[class^="mc-guide"] { display: none !important; }'; document.head.append(s);
  });
};
const select = async (iid) => { await ev((iid) => { window.modelcraft.host.setSel([]); window.modelcraft.host.setSel([{ t: 'i', id: iid }]); }, iid); await frame(); };
const val = (id) => ev((id) => document.getElementById(id)?.value ?? null, id);
const vals = async (p) => [await val(p + '0'), await val(p + '1'), await val(p + '2')];
const type = async (id, v) => { await page.fill('#' + id, v); await page.press('#' + id, 'Enter'); await frame(); };
const inst = (iid) => ev((iid) => { const mc = window.modelcraft, c = mc.model.context(mc.host.path), i = c.def.insts.get(iid); return { m: i.m.slice(), pivot: i.pivot ? i.pivot.slice() : null }; }, iid);
/** Bounds of a placement in the open context's coordinates. */
const bounds = (iid) => ev((iid) => { const mc = window.modelcraft, c = mc.model.context(mc.host.path), i = c.def.insts.get(iid), b = mc.model.bbox(mc.model.def(i.def), i.m); return [...b.min, ...b.max]; }, iid);
const cross = () => ev(() => window.modelcraft.view.pivotCross && window.modelcraft.view.pivotCross.at);
const undo = async () => { await ev(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+z'); await frame(); };
const key = async (k) => { await ev(() => document.activeElement?.blur?.()); await page.keyboard.press(k); await frame(); };
const nUndo = () => ev(() => window.modelcraft.model.undoStack.length);
let box;
const scr = async (p) => { const s = await ev((p) => window.modelcraft.cam.project(p), p); return { x: box.x + s[0], y: box.y + s[1] }; };
const click = async (p) => { const s = await scr(p); await page.mouse.move(s.x - 6, s.y + 3); await page.mouse.move(s.x, s.y, { steps: 3 }); await frame(); await page.mouse.down(); await page.mouse.up(); await frame(); };
const view = async () => {
  await ev(() => { window.ccInput.run('camera.iso'); window.ccInput.run('camera.extents'); window.modelcraft.cam.persp = false; window.modelcraft.host.changed(); });
  await frame();
  await ev(() => { const c = window.modelcraft.cam; const d = c.eye.map((v, i) => v - c.target[i]); c.eye = c.target.map((t, i) => t + d[i] * 2.5); window.modelcraft.host.changed(); });
  await frame();
  box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top }; });
};
/** A box group named `name`, `w` x `w` x `h` metres with its corner at (x, y, z); returns the placement id. */
const solid = (name, at, h, w = 1) => ev(({ name, at, h, w }) => {
  const M = window.__M, mc = window.modelcraft; let iid;
  mc.model.change('box', (m) => {
    const d = m.newDef('group'); d.name = name;
    M.addPolygon(d, [[0, 0, 0], [w, 0, 0], [w, w, 0], [0, w, 0]], [0, 0, 1]); M.pushPull(d, [...d.faces.keys()].at(-1), h);
    iid = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, at[0], at[1], at[2], 1]);
  });
  mc.host.changed();
  return iid;
}, { name, at, h, w });
const marks = () => ev(() => window.modelcraft.view.pivotMarks || []);
const png = () => ev(async () => { const b = await window.modelcraft.view.png(1); const a = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); });
const stl = () => ev(async () => { const S = await window.__mod('io/stl.js'); const r = S.exportStl(window.modelcraft.model); return Array.from(r.bytes).join(); });
const marksSwitch = async () => { await page.click('[data-view-menu] > summary'); await page.click('[data-pivot-marks]'); await frame(); };
const move = async (p, dx = 0, dy = 0) => { const s = await scr(p); await page.mouse.move(s.x + dx, s.y + dy, { steps: 2 }); await frame(); };
const state = () => ev(() => { const t = window.modelcraft.tools.tool, o = window.modelcraft.host.overlayState; return { d: t.delta && t.delta.slice(), c: t.caught ? { mine: t.caught.mine, theirs: t.caught.theirs, name: t.caught.name } : null, tip: window.modelcraft.ui.tip.textContent, lines: o?.lines?.length || 0 }; });
const zOf = async (iid) => (await inst(iid)).m[14];
try {
  await open();
  // ---- lane 1: the faint marker ----
  await ev(() => { window.modelcraft.model.units = 'mm'; });
  const a = await solid('A', [0, 0, 0], 0.5), b = await solid('B', [2.5, 0, 0], 0.5);
  await view(); await select(a);
  await type('mc-pivot0', '-400'); await type('mc-pivot1', '0'); await select(a);
  ok(near(await cross(), [-0.4, 0, 0]), '1. selected: the usual cross at the set point', JSON.stringify(await cross()));
  ok((await marks()).length === 0, '1. selected: no faint cross on it');
  const empty = await scr([-1.5, -1.5, 0]);
  await page.mouse.click(empty.x, empty.y); await frame();
  ok(await ev(() => window.modelcraft.host.sel.length) === 0, '1. a click in empty space deselects');
  let mk = await marks();
  const s0 = await ev(() => window.modelcraft.cam.project([-0.4, 0, 0]));
  ok(mk.length === 1 && mk[0].iid === a && Math.hypot(mk[0].x - s0[0], mk[0].y - s0[1]) < 1, '1. one faint cross at A\'s point, none for B', JSON.stringify(mk));
  await shot('01-faint');
  await page.mouse.click(box.x + mk[0].x, box.y + mk[0].y); await frame();
  ok(await ev(() => window.modelcraft.host.sel.length) === 0, '1. a click on the faint cross selects nothing');
  await page.mouse.move(box.x + 5, box.y + 5); await frame();
  const withMarks = await png(), stlOn = await stl();
  await marksSwitch();
  ok((await marks()).length === 0 && await ev(() => document.querySelector('[data-pivot-marks]').getAttribute('aria-checked')) === 'false', '1. Views › Turning point markers off: gone');
  await shot('02-off');
  const without = await png();
  ok(withMarks === without, '1. a saved picture is the same with the markers on or off', withMarks.length + ' ' + without.length);
  ok(stlOn === await stl() && stlOn.length > 100, '1. the STL is the same, and has no cross');
  await select(a); ok(near(await cross(), [-0.4, 0, 0]), '1. switched off: selected again still shows the usual cross');
  await ev(() => window.modelcraft.host.setSel([])); await frame();
  ok((await marks()).length === 0, '1. the switch stays off through a selection change');
  await marksSwitch();
  ok((await marks()).length === 1, '1. on again: back');
  // ---- lane 2: height catches ----
  await ev(() => { window.modelcraft.model.change('clear', (m) => m.root.insts.clear()); window.modelcraft.model.units = 'mm'; window.modelcraft.host.changed(); });
  const bx = await solid('Box', [2, 2, 0], 1), tb = await solid('Table', [3.6, 2, 0], 0.72);
  await view(); await select(bx); await view();
  const start = async () => { await select(bx); await key('m'); await click([2, 2, 0]); await page.keyboard.press('ArrowUp'); await frame(); };
  let u0 = await nUndo();
  await start();
  ok(await ev(() => window.modelcraft.tools.lock?.kind) === 'axis-z', '2. the up arrow locks the blue axis');
  await move([2, 2, 0.74]);
  let s = await state();
  ok(s.c?.mine === 'bottom' && s.c.theirs === 'top' && Math.abs(s.d[2] - 0.72) < 1e-9 && s.tip === 'Bottom at the top of Table.', '2. bottom catches at the table top', JSON.stringify(s));
  ok(s.lines === 9, '2. two outlines and the axis line', String(s.lines));
  await shot('03-bottom-top');
  for (const [dz, mine, theirs] of [[0.36, 'bottom', 'middle'], [0.22, 'middle', 'top'], [-0.14, 'middle', 'middle'], [-0.28, 'top', 'top']]) {
    await move([2, 2, dz + 0.012]); s = await state();
    ok(s.c?.mine === mine && s.c.theirs === theirs && Math.abs(s.d[2] - dz) < 1e-9, `2. ${mine} at the ${theirs}`, JSON.stringify(s));
  }
  await move([2, 2, 0.55]); s = await state();
  ok(!s.c && Math.abs(s.d[2] - 0.55) < 0.02 && s.lines === 1 && !/ at the /.test(s.tip), '2. between levels: free, the hint is back', JSON.stringify(s));
  await move([2, 2, 0.74]);
  await page.keyboard.down('Shift'); await frame(); s = await state();
  ok(!s.c && Math.abs(s.d[2] - 0.74) < 0.01, '2. Shift held: free', JSON.stringify(s));
  await move([2, 2, 0.73]); s = await state();
  ok(!s.c && Math.abs(s.d[2] - 0.73) < 0.01, '2. Shift held while the pointer moves: still free', JSON.stringify(s));
  await page.keyboard.up('Shift'); await frame(); s = await state();
  ok(s.c?.theirs === 'top' && Math.abs(s.d[2] - 0.72) < 1e-9, '2. Shift released: caught again', JSON.stringify(s));
  await move([2, 2, 0.74]); await page.mouse.down(); await page.mouse.up(); await frame();
  ok(Math.abs(await zOf(bx) - 0.72) < 1e-9 && await nUndo() === u0 + 1, '2. click: the box stands at 720, one undo step', String(await zOf(bx)));
  await undo();
  ok(Math.abs(await zOf(bx)) < 1e-9, '2. one Ctrl+Z puts it back');
  await key('Space');
  await start(); await move([2, 2, 0.74]); await page.keyboard.type('735'); await page.keyboard.press('Enter'); await frame();
  ok(Math.abs(await zOf(bx) - 0.735) < 1e-9, '2. a typed distance wins', String(await zOf(bx)));
  await undo(); await key('Space');
  await start(); await move([2, 2, 0.005]); await page.keyboard.type('200'); await page.keyboard.press('Enter'); await frame();
  ok(Math.abs(await zOf(bx) - 0.2) < 1e-9, '2. typed while caught at no lift: goes the way the pointer went', String(await zOf(bx)));
  await undo(); await key('Space');
  await ev((tb) => { window.modelcraft.model.change('far', (m) => { m.root.insts.get(tb).m[12] = 6.5; }); window.modelcraft.host.changed(); }, tb);
  await view(); await start(); await move([2, 2, 0.73]); s = await state();
  ok(!s.c && Math.abs(s.d[2] - 0.73) < 0.02, '2. more than three widths away: no catch', JSON.stringify(s));
  await key('Escape'); await key('Space');
  await ev((tb) => { window.modelcraft.model.change('near', (m) => { m.root.insts.get(tb).m[12] = 3.6; }); window.modelcraft.host.changed(); }, tb);
  await view(); await select(bx); await key('m'); await click([2, 2, 0]); await move([2.6, 2, 0.4]); await page.keyboard.press('ArrowUp'); await frame();
  await move([2, 2, 0.74]); s = await state();
  ok(s.c?.mine === 'bottom' && s.c.theirs === 'top' && Math.abs(s.d[2] - 0.72) < 1e-9 && Math.abs(s.d[0]) < 1e-9, '2. the up arrow pressed after the pointer has moved: the same catch', JSON.stringify(s));
  await key('Escape'); await key('Space');
  // ---- MW.1436: the see-through height pane ----
  const pane = () => ev(() => { const v = window.modelcraft.view, p = v.paneDrawn; return p && { quad: p.quad, screen: p.screen, cuts: p.cuts }; });
  const ticked = () => ev(() => document.querySelector('[data-height-pane]').getAttribute('aria-checked'));
  const paneSwitch = async () => { await page.click('[data-view-menu] > summary'); await page.click('[data-height-pane]'); await frame(); };
  ok(await ticked() === 'false', '3. View menu: Height pane is off at first');
  await start(); await move([2, 2, 0.74]); s = await state();
  ok(s.c?.theirs === 'top' && !(await pane()), '3. tick off: the catch holds, no pane');
  const noPanePng = await png();
  await key('Escape'); await key('Space');
  await paneSwitch();
  ok(await ticked() === 'true' && !(await pane()), '3. ticked on; nothing drawn without a catch');
  await start(); await move([2, 2, 0.74]); s = await state();
  let p = await pane();
  ok(!!p && p.quad.every((q) => Math.abs(q[2] - 0.72) < 1e-9), '3. the pane is drawn at the caught height', JSON.stringify(p));
  const xs = p.quad.map((q) => q[0]), ys = p.quad.map((q) => q[1]);
  ok(Math.min(...xs) < 2 && Math.max(...xs) > 4.6 && Math.min(...ys) < 2 && Math.max(...ys) > 3, '3. it reaches past both boxes');
  ok(p.cuts > 0, '3. lines where it meets the objects', String(p.cuts));
  await shot('04-pane');
  const panePng = await png();
  ok(panePng === noPanePng, '3. a picture taken during the catch is the same as one with the tick off (no pane)', panePng.length + ' ' + noPanePng.length);
  await move([2, 2, 0.36]); p = await pane();
  ok(!!p && p.quad.every((q) => Math.abs(q[2] - 0.36) < 1e-9) && p.cuts > 0, '3. a middle catch: the pane moves to that height and cuts the table', JSON.stringify(p));
  await shot('05-pane-middle');
  await move([2, 2, 0.55]); ok(!(await pane()), '3. lifted on past the catch: pane gone');
  await move([2, 2, 0.74]); ok(!!(await pane()), '3. back in the catch: pane back');
  await page.keyboard.down('Shift'); await frame(); ok(!(await pane()), '3. Shift held: no pane');
  await page.keyboard.up('Shift'); await frame(); ok(!!(await pane()), '3. Shift released: pane back');
  await key('Escape'); ok(!(await pane()), '3. Escape: pane gone');
  await key('Space');
  await start(); await move([2, 2, 0.74]); await page.mouse.down(); await page.mouse.up(); await frame();
  ok(Math.abs(await zOf(bx) - 0.72) < 1e-9 && !(await pane()), '3. the move ends: pane gone');
  await undo(); await key('Space');
  // inside an opened group turned about the blue axis and moved off the origin
  await ev(() => {
    const M = window.__M, mc = window.modelcraft;
    mc.model.change('nest', (m) => {
      m.root.insts.clear();
      const g = m.newDef('group'); g.name = 'Outer';
      for (const [name, x, h] of [['Box', 0, 1], ['Table', 1.6, 0.72]]) {
        const d = m.newDef('group'); d.name = name;
        M.addPolygon(d, [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [0, 0, 1]); M.pushPull(d, [...d.faces.keys()].at(-1), h);
        m.place(g, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1]);
      }
      const c = Math.cos(0.5), sn = Math.sin(0.5);
      window.__outer = m.place(m.root, g.id, [c, sn, 0, 0, -sn, c, 0, 0, 0, 0, 1, 0, 1, 1, 0.4, 1]);
    });
    mc.host.setSel([]); mc.host.openContext([window.__outer]); mc.host.changed();
  });
  await frame();
  const inGroup = await ev(() => { const mc = window.modelcraft, c = mc.model.context(mc.host.path); const [a] = c.def.insts.keys(); return { a, depth: mc.host.path.length, m: c.m }; });
  const W = (q) => [0, 1, 2].map((i) => inGroup.m[i] * q[0] + inGroup.m[4 + i] * q[1] + inGroup.m[8 + i] * q[2] + inGroup.m[12 + i]);
  await view(); await select(inGroup.a); await view();
  await select(inGroup.a); await key('m'); await click(W([0, 0, 0])); await page.keyboard.press('ArrowUp'); await frame();
  await move(W([0, 0, 0.74])); s = await state(); p = await pane();
  ok(inGroup.depth === 1 && s.c?.theirs === 'top' && !!p, '3. inside an opened group: the catch and the pane', JSON.stringify(s));
  const inv = (q) => { const m = inGroup.m, d = [q[0] - m[12], q[1] - m[13], q[2] - m[14]]; return [0, 4, 8].map((k) => m[k] * d[0] + m[k + 1] * d[1] + m[k + 2] * d[2]); };
  const lq = p ? p.quad.map(inv) : [];
  ok(lq.length === 4 && lq.every((q) => Math.abs(q[2] - 0.72) < 1e-9) && Math.abs(lq[0][1] - lq[1][1]) < 1e-9 && Math.abs(lq[1][0] - lq[2][0]) < 1e-9, '3. the pane is level with the group\'s blue axis and lies along its axes', JSON.stringify(lq));
  await shot('06-pane-group');
  await key('Escape'); await key('Space');
  await open();
  ok(await ticked() === 'true', '3. the tick is still on after a reload');
  await paneSwitch(); await open();
  ok(await ticked() === 'false', '3. switched off, it stays off after a reload');
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.stack); await shot('99-fail').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
