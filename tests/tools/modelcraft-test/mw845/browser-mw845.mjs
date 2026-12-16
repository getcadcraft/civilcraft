#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw845.mjs: Beginner arranging at /lab/modelcraft: Ctrl/Cmd on an align button (middles to the side), Mirror across one
 * shape, and the Shapes panel's "From the middle". Shots in tmp/shots/mw845. Fails on any console error.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw845 --lab -- tools/modelcraft-test/mw845/browser-mw845.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = path.join(REPO, 'tmp/shots/mw845');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;   // millimetres
const problems = [];

const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const open = async () => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await page.evaluate(() => window.ccInput.setStyle('beginner'));
    await page.waitForSelector('[data-cmd="beginner.alignto"]', { timeout: 20000 });
    await page.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      window.__load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f.replace('\\', ''));
      const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    });
    return page;
  };
  const wait = (page, ms = 500) => page.waitForTimeout(ms);
  const fit = async (page) => { await page.evaluate(() => document.querySelector('[data-act="extents"]').click()); await wait(page, 900); };

  // ---------- 1 and 2: a plate and two cylinders ----------
  const page = await open();
  console.log('machine: ' + await machine(page));
  const ids = await page.evaluate(async () => {
    const B = await window.__load('beginner\\.js');
    const mc = window.modelcraft, m = mc.model;
    m.units = 'mm';
    const out = m.change('test shapes', (mm) => [['box', 3, 2, 0.25, 0, 0, 0], ['cylinder', 0.4, 0.4, 1, 0.008, 0.004, 0.005], ['cylinder', 0.4, 0.4, 1, -0.012, -0.008, 0.005]].map(([kind, sx, sy, sz, x, y, z]) => {
      const d = B.buildShape(mm, kind, mm.uniqueName(kind));
      return mm.place(mm.root, d.id, [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]);
    }));
    mc.afterHistory();
    return out;
  });
  const [plate, a, b] = ids;
  await fit(page);
  const boxes = (list = ids) => page.evaluate((list) => { const m = window.modelcraft.model; return list.map((id) => { const i = m.root.insts.get(id); if (!i) return null; const bb = m.bbox(m.def(i.def), i.m); return { min: bb.min.map((v) => v * 1000), max: bb.max.map((v) => v * 1000) }; }); }, list);
  const mid = (q, k) => (q.min[k] + q.max[k]) / 2;
  const click = async (id, shift) => {
    const p = await page.evaluate((id) => {
      const mc = window.modelcraft, m = mc.model, i = m.root.insts.get(id), bb = m.bbox(m.def(i.def), i.m);
      const q = mc.cam.project([(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, bb.max[2]]), r = mc.ui.over.getBoundingClientRect();
      return { x: r.left + q[0], y: r.top + q[1] };
    }, id);
    await page.mouse.move(p.x, p.y);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.down(); await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
    await wait(page, 600);
  };
  const state = () => page.evaluate(() => ({ sel: window.modelcraft.host.sel.map((s) => s.id), anchor: window.modelcraft.host.anchorId?.() ?? null, msg: document.querySelector('[data-msg]').textContent, undo: window.modelcraft.model.undoStack.length, n: window.modelcraft.model.root.insts.size }));
  /** An align button: on the ribbon face, or in the Align list (its arrow opens it). */
  const alignButton = async (cmd) => {
    const sel = `[data-cmd="beginner.${cmd}"]:visible`;
    if (!(await page.locator(sel).count())) await page.locator('.cc-in-split:has([data-cmd="beginner.align-right"]) summary:visible').first().click();
    await wait(page, 200);
    return page.locator(sel).last();
  };
  const align = async (cmd, modifiers = []) => { await (await alignButton(cmd)).click({ modifiers }); await wait(page); };
  const undo = async () => { await page.keyboard.press('Control+z'); await wait(page); };

  await page.evaluate(() => window.ccInput.run('modify.select'));
  await click(plate); await click(a, true); await click(b, true);
  ok((await state()).sel.join() === ids.join(), '1: three shapes selected by clicking');
  await page.click('[data-cmd="beginner.alignto"]:visible');
  await page.check('[data-lineup] input[value="one"]');
  await click(plate);
  ok((await state()).anchor === plate, '1: One shape = the plate, outlined');
  const start = await boxes();
  const btn = await alignButton('align-left');
  await btn.hover();
  const title = await btn.getAttribute('title');
  ok(/Ctrl \(Cmd on a Mac\)/.test(title), '1: the align button’s tooltip says what Ctrl does', title);
  await page.evaluate(() => document.querySelectorAll('.cc-in-split details[open]').forEach((d) => { d.open = false; }));   // Escape would also drop the selection
  await align('align-left', ['Control']);
  let now = await boxes(), s = await state();
  ok(near(mid(now[1], 0), start[0].min[0]) && near(mid(now[2], 0), start[0].min[0]) && JSON.stringify(now[0]) === JSON.stringify(start[0]), '1: Ctrl + Align left: both cylinders’ middles on the plate’s left side (' + mid(now[1], 0).toFixed(3) + ', ' + mid(now[2], 0).toFixed(3) + ' / ' + start[0].min[0].toFixed(3) + ' mm), plate unmoved — ' + s.msg);
  await page.screenshot({ path: path.join(OUT, '01-ctrl-align-left.png') });
  await undo();
  ok(JSON.stringify(await boxes()) === JSON.stringify(start), '1: one Undo takes it back');
  await align('align-right', ['Meta']);
  now = await boxes();
  ok(near(mid(now[1], 0), start[0].max[0]) && near(mid(now[2], 0), start[0].max[0]), '1: Cmd + Align right: middles on the right side');
  await undo();
  await align('align-left');
  now = await boxes(); s = await state();
  ok(near(now[1].min[0], start[0].min[0]) && near(now[2].min[0], start[0].min[0]), '4: without Ctrl, sides meet sides as before — ' + s.msg);
  await undo();

  // ---------- 2: mirror across the middle one of three in a row ----------
  await page.click('[data-lineup-close]');
  await page.evaluate((ids) => {
    const mc = window.modelcraft;
    mc.model.change('row', (mm) => [[0, 0, 0, 0], [1, -0.060, 0.006, 0], [2, 0.050, -0.004, 0]].forEach(([i, x, y, z]) => { const q = mm.root.insts.get(ids[i]).m.slice(); q[12] = x; q[13] = y; q[14] = z; mm.root.insts.get(ids[i]).m = q; }));
    mc.afterHistory();
    mc.host.setSel([]);
  }, ids);
  await wait(page); await fit(page);
  await click(a); await click(plate, true); await click(b, true);
  const before = await boxes(), u0 = (await state()).undo;
  await page.click('[data-cmd="beginner.mirrorto"]:visible');
  await page.waitForSelector('[data-mirror-card]:not([hidden])');
  ok(await page.isDisabled('[data-mirror-act="flip"]'), '2: the card: Flip waits for a click on a shape');
  await click(plate);
  s = await state();
  ok(s.anchor === plate && s.sel.length === 3, '2: the middle shape clicked: outlined, all three still selected');
  await page.screenshot({ path: path.join(OUT, '02-mirror-card.png') });
  await page.click('[data-mirror-act="flip"]'); await wait(page);
  now = await boxes(); s = await state();
  const c = mid(before[0], 0);
  const mirrored = (got, was) => near(got.min[0], 2 * c - was.max[0]) && near(got.max[0], 2 * c - was.min[0]) && near(got.min[1], was.min[1]) && near(got.min[2], was.min[2]);
  ok(JSON.stringify(now[0]) === JSON.stringify(before[0]) && mirrored(now[1], before[1]) && mirrored(now[2], before[2]) && s.undo === u0 + 1, '2: Flip: the middle one stays, the others land mirrored across its middle, one undo step — ' + s.msg);
  await page.screenshot({ path: path.join(OUT, '03-mirrored.png') });
  await undo();
  ok(JSON.stringify(await boxes()) === JSON.stringify(before), '2: one Undo takes the flip back');
  if (!(await page.isVisible('[data-mirror-card]'))) { await page.click('[data-cmd="beginner.mirrorto"]:visible'); }
  if ((await state()).anchor !== plate) await click(plate);
  const n0 = (await state()).n;
  await page.click('[data-mirror-act="copy"]'); await wait(page);
  s = await state();
  const copies = await boxes(s.sel);
  ok(s.n === n0 + 2 && copies.length === 2 && mirrored(copies[0], before[1]) && mirrored(copies[1], before[2]) && JSON.stringify(await boxes()) === JSON.stringify(before), '2: Flipped copy adds two mirrored copies, the originals stay — ' + s.msg);
  await page.screenshot({ path: path.join(OUT, '04-mirror-copy.png') });
  await undo();
  ok((await state()).n === n0, '2: one Undo takes the copies back');
  // along green, from the card
  await page.evaluate((ids) => window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))), ids); await wait(page);
  await page.click('[data-cmd="beginner.mirrorto"]:visible'); await click(plate);
  await page.check('[data-mirror-card] input[value="1"]');
  await page.click('[data-mirror-act="flip"]'); await wait(page);
  now = await boxes();
  ok(near(mid(now[1], 1), 2 * mid(before[0], 1) - mid(before[1], 1)) && near(mid(now[1], 0), mid(before[1], 0)), '2: Green mirrors along green');
  if (await page.isVisible('[data-mirror-card]')) await page.click('[data-mirror-close]');
  const more = await page.evaluate(() => { const t = [...document.querySelectorAll('.cc-inbar [role="tab"]')].find((x) => /more tools/i.test(x.textContent)); if (!t) return null; t.click(); return true; });
  await wait(page);
  ok(!!more && (await page.locator('[data-cmd="beginner.mirrorto"]:visible').count()) > 0, '2: More tools has Mirror across one shape beside Flip');
  await page.screenshot({ path: path.join(OUT, '05-more-tools.png') });
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.close();

  // ---------- 3: From the middle ----------
  const p3 = await open();
  await p3.selectOption('[data-units]', 'm');
  const place = async (fx) => {
    await p3.evaluate(() => window.modelcraft.tools.set('shapes'));
    await p3.waitForSelector('[data-sh-panel]');
    await p3.click('[data-sh-group="basic"]');
    await p3.click('[data-sh-shape="box"]');
    const at = await p3.evaluate((fx) => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left + r.width * fx, y: r.top + r.height * 0.62 }; }, fx);
    await p3.mouse.click(at.x, at.y); await wait(p3);
  };
  const shape = () => p3.evaluate(() => { const m = window.modelcraft.model, i = m.root.insts.get(window.modelcraft.host.sel[0].id), d = m.def(i.def), bb = m.bbox(d, i.m); return { mid: [0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2), size: [0, 1, 2].map((k) => bb.max[k] - bb.min[k]), low: bb.min[2] }; });
  const type = async (k, v) => { await p3.fill('#mc-sh-' + k, v); await p3.press('#mc-sh-' + k, 'Tab'); await wait(p3); };
  const same = (x, y) => x.every((v, i) => Math.abs(v - y[i]) < 1e-9);
  await place(0.5);
  ok(await p3.isVisible('[data-sh-from-middle]') && !(await p3.isChecked('[data-sh-from-middle]')), '3: the Shapes panel has From the middle, off at the start');
  await p3.check('[data-sh-from-middle]');
  ok(await p3.isVisible('[data-sh-middle-note]'), '3: switched on, the panel says what it changes');
  const s0 = await shape();
  await type('width', '1.8 m');
  let q = await shape();
  ok(Math.abs(q.size[0] - 1.8) < 1e-9 && same(q.mid, s0.mid), '3: a typed width: ' + q.size[0] + ' m, the middle stays', JSON.stringify([s0.mid, q.mid]));
  await type('height', '2 m');
  q = await shape();
  ok(Math.abs(q.size[2] - 2) < 1e-9 && same(q.mid, s0.mid) && q.low < s0.low, '3: a typed height grows up and down about the middle (base now at ' + q.low.toFixed(3) + ')', JSON.stringify([s0.mid, q.mid]));
  await p3.screenshot({ path: path.join(OUT, '06-from-middle-typed.png') });
  await p3.evaluate(() => window.modelcraft.tools.set('select'));
  await fit(p3);
  const H = () => p3.evaluate(async () => { const M = await window.__load('shapes-shelf-handles\\.js'); const mc = window.modelcraft, h = M.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(), r = mc.ui.over.getBoundingClientRect(); return Object.fromEntries(h.list.map((x) => { const p = mc.cam.project(x.p, vp); return [x.k, { x: r.left + p[0], y: r.top + p[1], v: x.value, w: x.p }]; })); });
  for (const [k, dx, dy] of [['width', 60, 20], ['height', 0, -50], ['depth', -40, -20]]) {
    const h = (await H())?.[k], was = await shape();
    if (!h) { ok(false, '3: handle ' + k); continue; }
    await p3.mouse.move(h.x, h.y); await wait(p3, 200);
    await p3.mouse.down(); await p3.mouse.move(h.x + dx, h.y + dy, { steps: 10 }); await wait(p3, 200); await p3.mouse.up(); await wait(p3);
    const got = await shape(), end = (await H())?.[k];
    ok(!!end && Math.abs(end.v - h.v) > 1e-6 && same(got.mid, was.mid), '3: dragging the ' + k + ' handle: ' + h.v.toFixed(3) + ' -> ' + end?.v.toFixed(3) + ' m, the middle stays', JSON.stringify([was.mid, got.mid]));
    ok(!!end && Math.hypot(end.x - (h.x + dx), end.y - (h.y + dy)) < 45, '3: the ' + k + ' handle stays near the pointer', end && Math.hypot(end.x - (h.x + dx), end.y - (h.y + dy)).toFixed(0) + ' px');
  }
  await p3.screenshot({ path: path.join(OUT, '07-from-middle-dragged.png') });
  const last = await shape();
  await p3.keyboard.press('Control+z'); await wait(p3);
  ok(!same((await shape().catch(() => last)).size, last.size), '3: one Undo takes the last drag back');
  // switch off: a typed size behaves as before (the base stays)
  await p3.evaluate(() => window.modelcraft.host.setSel([]));
  await place(0.3);
  ok(await p3.isChecked('[data-sh-from-middle]'), '3: the switch is remembered when the panel opens again');
  await p3.uncheck('[data-sh-from-middle]');
  const o0 = await shape();
  await type('height', '1.6 m');
  q = await shape();
  ok(Math.abs(q.size[2] - 1.6) < 1e-9 && Math.abs(q.low - o0.low) < 1e-9 && Math.abs(q.mid[2] - o0.mid[2]) > 0.1, '3: switched off, a typed height keeps the base where it was, as before', JSON.stringify([o0, q]));
  ok(await p3.evaluate(() => localStorage.getItem('cc-mc-size-from-middle') === '0'), '3: off is remembered');
  await p3.evaluate(() => { window.modelcraft.model.dirty = false; });
  ok(problems.length === 0, 'no console errors', problems.slice(0, 4).join(' | '));
} catch (err) {
  fail++; console.log('  FAIL the run stopped: ' + err.stack);
  if (problems.length) console.log(problems.slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
