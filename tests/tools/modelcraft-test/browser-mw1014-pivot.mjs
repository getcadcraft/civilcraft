#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1014-pivot.mjs: MW.1014 ModelCraft: the turning point of a group or component (Entity info Pivot, Position, Turn by,
 * Reset, the cross) and a typed [x,y,z] center for Rotate. The brief's acceptance list, on the lab page.
 *   tools/gpu-remote/run.sh --session mw1014 --lab -- tools/modelcraft-test/browser-mw1014-pivot.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots/mw1014'); fs.mkdirSync(OUT, { recursive: true });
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
/** A 200 x 100 x 10 mm block at (x, y, 0) as a group or component in the root; returns the placement id. */
const block = (at = [0, 0, 0], kind = 'group') => ev(({ at, kind }) => {
  const M = window.__M, mc = window.modelcraft; let iid;
  mc.model.units = 'mm';
  mc.model.change('block', (m) => {
    const d = m.newDef(kind);
    M.addPolygon(d, [[0, 0, 0], [0.2, 0, 0], [0.2, 0.1, 0], [0, 0.1, 0]], [0, 0, 1]); M.pushPull(d, [...d.faces.keys()].at(-1), 0.01);
    iid = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, at[0], at[1], at[2], 1]);
  });
  mc.host.changed();
  return iid;
}, { at, kind });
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
try {
  await open();
  // ---- 1 ----
  let a = await block(); await select(a); await view(); await select(a);
  ok((await vals('mc-pivot')).join() === '100 mm,50 mm,0 mm', '1. Pivot reads 100, 50, 0', (await vals('mc-pivot')).join());
  ok((await vals('mc-pos')).join() === '100 mm,50 mm,0 mm', '1. Position reads 100, 50, 0', (await vals('mc-pos')).join());
  ok(near(await cross(), [0.1, 0.05, 0]), '1. the cross is at the middle of the bottom', JSON.stringify(await cross()));
  await shot('01-panel');
  // ---- 2 ----
  const b0 = await bounds(a);
  await type('mc-pivot0', '0');
  ok(near(await cross(), [0, 0.05, 0]), '2. Pivot X 0: the cross moves', JSON.stringify(await cross()));
  ok((await val('mc-pos0')) === '0 mm' && near(await bounds(a), b0), '2. Position X reads 0, the block stays', await val('mc-pos0'));
  let u0 = await nUndo();
  await type('mc-pos0', '500');
  let b1 = await bounds(a);
  ok(near([b1[0], b1[3]], [0.5, 0.7]) && (await vals('mc-pos')).join() === '500 mm,50 mm,0 mm', '2. Position X 500: the block moves along red', JSON.stringify(b1));
  ok(await nUndo() === u0 + 1, '2. one undo step');
  await undo(); await select(a);
  ok(near(await bounds(a), b0), '2. one Ctrl+Z puts it back');
  await type('mc-pos0', '500');
  await type('mc-pos1', '-30');
  ok(near((await inst(a)).m.slice(12, 15), [0.5, -0.08, 0]), '2. a value below zero moves it there', await val('mc-pos1'));
  await undo(); await select(a);
  // ---- Tab ----
  await page.click('#mc-pivot0'); await page.fill('#mc-pivot0', '10'); await page.keyboard.press('Tab'); await frame();
  ok(await ev(() => document.activeElement?.id) === 'mc-pivot1', 'Tab commits and goes to the next box', await ev(() => document.activeElement?.id));
  await undo(); await select(a);
  // ---- 3 ----
  u0 = await nUndo();
  await type('mc-turnby', '90');
  b1 = await bounds(a);
  // pivot at (0.5, 0.05, 0), block x 0.5..0.7, y 0..0.1 → 90° about blue: x 0.45..0.55, y 0.05..0.25
  ok(near(b1, [0.45, 0.05, 0, 0.55, 0.25, 0.01]), '3. Turn by 90 about Blue turns about the cross', JSON.stringify(b1));
  await select(a);
  ok((await vals('mc-pivot')).join() === '500 mm,50 mm,0 mm' && (await vals('mc-pos')).join() === '500 mm,50 mm,0 mm', '3. Pivot and Position read the same point', (await vals('mc-pos')).join());
  ok(await nUndo() === u0 + 1, '3. one undo step');
  await shot('02-turned');
  await page.selectOption('#mc-turnaxis', '0'); await type('mc-turnby', '-90'); await select(a);
  b1 = await bounds(a);
  ok(near(b1, [0.45, 0.05, -0.2, 0.55, 0.06, 0]), '3. Turn by -90 about Red', JSON.stringify(b1));
  await undo(); await select(a); await page.selectOption('#mc-turnaxis', '2');
  await view(); await select(a);
  await key('m'); await click([0.45, 0.05, 0.01]);
  await page.keyboard.type('<0,300,0>'); await page.keyboard.press('Enter'); await frame();
  await key('Space'); await select(a);
  ok((await val('mc-pos1')) === '350 mm' && near(await cross(), [0.5, 0.35, 0]), '3. after the Move tool Position follows and the cross rides along', (await val('mc-pos1')) + ' ' + JSON.stringify(await cross()));
  // ---- 4 ----
  await page.click('#mc-pivot-reset'); await frame(); await select(a);
  b1 = await bounds(a);
  ok((await inst(a)).pivot === null && near(await cross(), [(b1[0] + b1[3]) / 2, (b1[1] + b1[4]) / 2, b1[2]]), '4. Reset pivot: back to the middle of the bottom', JSON.stringify(await cross()));
  ok(!(await ev(() => document.getElementById('mc-pivot-reset'))), '4. no Reset link when none is set');
  // ---- 5 ----
  await ev(() => { window.modelcraft.model.change('clear', (m) => m.root.insts.clear()); window.modelcraft.host.changed(); });
  a = await block([0.3, 0.1, 0]); await view(); await select(a);
  await key('q');
  ok(await ev(() => window.modelcraft.tools.name) === 'rotate' && await ev(() => window.modelcraft.tools.tool.stage) === 0, '5. Q chooses Rotate');
  await page.keyboard.type('[0,0,0]'); await page.keyboard.press('Enter'); await frame();
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 1 && near(await ev(() => window.modelcraft.tools.tool.c), [0, 0, 0]), '5. typed [0,0,0] is the center', await ev(() => document.querySelector('[data-tip]')?.textContent));
  await shot('03-typed-center');
  await click([0.4, 0, 0]);
  await page.keyboard.type('45'); await page.keyboard.press('Enter'); await frame();
  const q = Math.SQRT1_2, at = (await inst(a)).m.slice(12, 15);
  ok(near(at, [(0.3 - 0.1) * q, (0.3 + 0.1) * q, 0], 1e-6), '5. turned 45° about the origin', JSON.stringify(at));
  await undo(); await key('Space'); await select(a);
  await ev(() => { window.modelcraft.tools.set('rotate'); window.modelcraft.tools.rotAxis = 'edge'; }); await frame();
  await select(a); await ev(() => document.activeElement?.blur?.());
  await page.keyboard.type('[0,0,0]'); await page.keyboard.press('Enter'); await frame();
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 3, '5. Axis Edge: after the typed center the edge is asked for', String(await ev(() => window.modelcraft.tools.tool.stage)));
  await click([0.4, 0.1, 0.01]);
  const en = await ev(() => ({ s: window.modelcraft.tools.tool.stage, n: window.modelcraft.tools.tool.n, c: window.modelcraft.tools.tool.c }));
  ok(en.s === 1 && Math.abs(Math.abs(en.n[0]) - 1) < 1e-9 && near(en.c, [0, 0, 0]), '5. the edge click sets the axis through the typed center', JSON.stringify(en));
  await key('Escape'); await ev(() => { window.modelcraft.tools.set('rotate'); window.modelcraft.tools.rotAxis = 'auto'; }); await frame();
  await ev(() => window.modelcraft.host.setSel([])); await ev(() => window.modelcraft.tools.value('[0,0,0]')); await frame();
  ok(await ev(() => window.modelcraft.tools.tool.stage) === 0, '5. nothing selected: nothing starts');
  await key('Space');
  // ---- 6 ----
  await select(a);
  const plain = await ev(() => JSON.stringify(window.modelcraft.file()));
  ok(!plain.includes('"pivot"'), '6. no pivot set: nothing new in the file');
  await type('mc-pivot0', '300');
  const file = await ev(() => JSON.stringify(window.modelcraft.file()));
  ok(file.includes('"pivot":['), '6. a set pivot is written');
  await ev(() => { window.modelcraft.model.dirty = false; });
  await open();
  await ev((f) => { window.modelcraft.model.load(JSON.parse(f)); window.modelcraft.model.units = 'mm'; window.modelcraft.host.changed(); }, file);
  await view(); await select(a);
  ok((await val('mc-pivot0')) === '300 mm', '6. saved and read in a fresh page: the pivot is kept', await val('mc-pivot0'));
  await key('m'); await click([0.3, 0.1, 0.01]); await page.keyboard.down('Control'); await page.keyboard.up('Control');
  await page.keyboard.type('<0,400,0>'); await page.keyboard.press('Enter'); await frame();
  const copies = await ev(() => [...window.modelcraft.model.root.insts.values()].map((i) => ({ y: i.m[13], p: i.pivot })));
  ok(copies.length === 2 && near(copies[1].p, copies[0].p) && Math.abs(copies[1].y - copies[0].y - 0.4) < 1e-7, '6. Move + Ctrl: the copy has the same pivot in its own place', JSON.stringify(copies));
  await key('Space');
  // ---- 7 ----
  await ev(() => { window.modelcraft.model.change('clear', (m) => m.root.insts.clear()); window.modelcraft.host.changed(); });
  const inner = await block([0.1, 0, 0]);
  const outer = await ev((inner) => { const mc = window.modelcraft; let o; mc.model.change('outer', (m) => {
    o = m.makeGroup(m.root, [{ t: 'i', id: inner }], 'group');
    const i = m.root.insts.get(o); const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    i.m = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 1, 2, 0, 1];
  }); mc.host.changed(); return o; }, inner);
  await ev((o) => window.modelcraft.host.openContext([o]), outer); await frame();
  const iin = await ev(() => { const mc = window.modelcraft; return [...mc.model.context(mc.host.path).def.insts.keys()][0]; });
  await view(); await select(iin);
  await type('mc-pos0', '250'); await select(iin);
  const got = await ev((iid) => { const mc = window.modelcraft, c = mc.model.context(mc.host.path), i = c.def.insts.get(iid); const local = window.__P.pivotIn(i, mc.model.bbox(mc.model.def(i.def))); return { local, world: mc.tools.world(local), cross: mc.view.pivotCross.at, path: mc.host.path.length }; }, iin);
  ok(got.path === 1 && Math.abs(got.local[0] - 0.25) < 1e-7 && near(got.world, got.cross) && !near(got.world, got.local, 0.01), '7. inside an open group the numbers are its own axes; Position lands the pivot', JSON.stringify(got));
  await key('q'); await page.keyboard.type('[' + '250,' + (await val('mc-pos1')).replace(' mm', '') + ',0]'); await page.keyboard.press('Enter'); await frame();
  const rc = await ev(() => window.modelcraft.tools.tool.c);
  ok(near(rc, got.world, 1e-6), '7. the same [x,y,z] typed in Rotate is the same place', JSON.stringify(rc));
  await key('Escape'); await key('Space');
  await ev(() => window.modelcraft.host.openContext([])); await frame();
  // ---- 8 ----
  await ev(() => { window.modelcraft.model.change('clear', (m) => m.root.insts.clear()); window.modelcraft.host.changed(); });
  const c1 = await block([0, 0, 0], 'component');
  const c2 = await ev((c1) => { const mc = window.modelcraft; let id; mc.model.change('second', (m) => { const i = m.root.insts.get(c1); id = m.place(m.root, i.def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.5, 0, 0, 1]); }); mc.host.changed(); return id; }, c1);
  await view(); await select(c1); await type('mc-pivot0', '0'); await select(c2);
  ok((await val('mc-pivot0')) === '600 mm' && (await inst(c2)).pivot === null && near((await inst(c1)).pivot, [0, 0.05, 0]), '8. each placement of a component has its own pivot', await val('mc-pivot0'));
  // ---- 9 ----
  await ev(() => { window.modelcraft.model.units = 'ft-in'; }); await select(c1);
  await type('mc-pos0', `1' 6"`);
  ok(near([(await inst(c1)).m[12]], [0.4572]), '9. imperial: 1\' 6" is taken', await val('mc-pos0'));
  await type('mc-pos0', `-1' 6"`);
  ok(near([(await inst(c1)).m[12]], [-0.4572]), '9. imperial below zero', await val('mc-pos0'));
  await ev(() => { window.modelcraft.model.units = 'mm'; });
  await shot('05-before-lock');
  // ---- locked folder ----
  await ev((c1) => { window.modelcraft.model.change('folder', (m) => { const f = m.addFolder('Kept'); m.setFolder(m.root, [c1], f); m.folder(f).locked = true; }); window.modelcraft.host.changed(); }, c1);
  // a click in the view skips a locked object; the Outliner list still selects it
  await ev((c1) => { window.modelcraft.host.setSel([]); window.modelcraft.host.setSel([{ t: 'i', id: c1 }], { list: true }); }, c1); await frame();
  const lk = await ev(() => ({ ro: document.getElementById('mc-pivot0')?.readOnly, dis: document.getElementById('mc-turn')?.disabled, note: document.querySelector('[data-pivot-locked]')?.textContent || '' }));
  ok(lk.ro && lk.dis && /Kept/.test(lk.note), 'locked folder: read only, with the reason', JSON.stringify(lk));
  // ---- a modifier stack, and a component built from inputs ----
  const st = await block([0, 0.5, 0]);
  await ev((st) => { const mc = window.modelcraft; mc.model.change('array', (m) => { const i = m.root.insts.get(st); i.def = window.__G.modifierDef(m, m.def(i.def), [{ type: 'array', on: true, params: { mode: 'linear', count: 3 } }]).id; }); mc.host.changed(); }, st);
  await select(st);
  const stacked = await ev((st) => { const mc = window.modelcraft, d = mc.model.def(mc.model.root.insts.get(st).def); return window.__M.isStacked(d); }, st);
  await type('mc-pos0', '700'); await select(st);
  ok(stacked && (await val('mc-pos0')) === '700 mm', 'a group with a modifier stack: Position works', `${stacked} ${await val('mc-pos0')}`);
  await type('mc-turnby', '90'); await select(st);
  ok((await val('mc-pos0')) === '700 mm', 'a group with a modifier stack: Turn keeps the point');
  const mk = await block([0, 1, 0], 'component');
  await ev((mk) => { const mc = window.modelcraft; const d = mc.model.def(mc.model.root.insts.get(mk).def); d.made = { addon: 'demo', addonName: 'Demo', kind: 'box', label: 'Box', inputs: {}, specs: [] }; mc.host.changed(); }, mk);
  await select(mk);
  await type('mc-pos0', '900'); await select(mk);
  ok((await val('mc-pos0')) === '900 mm', 'a component built from inputs: Position works', await val('mc-pos0'));
  // ---- the cross takes no clicks; goes with the selection; not in pictures ----
  await view(); await select(mk);
  const sc = await ev(() => window.modelcraft.view.pivotCross);
  ok(await ev(({ x, y }) => document.elementFromPoint(x, y) === window.modelcraft.ui.over, { x: box.x + sc.x, y: box.y + sc.y }), 'the cross is a drawing on the view: a click goes to the view');
  await ev(async () => { await window.modelcraft.view.png(1); });
  ok(await ev(() => window.modelcraft.view.toPicture) === false, 'a picture is drawn without the cross (flag cleared after)');
  await frame();
  await shot('04-cross');
  await ev(() => window.modelcraft.host.setSel([])); await frame();
  ok(!(await cross()), 'no selection: no cross');
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.stack); await shot('99-fail').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
