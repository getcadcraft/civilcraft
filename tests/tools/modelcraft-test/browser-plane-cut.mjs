#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-plane-cut.mjs — Plane cut (MW.1703) at /lab/modelcraft, with real clicks: the Mesh workspace's button and panel, the
 * four ways to set the plane, the drag along the arrow, the side picked by a click, Keep both, one undo step, Escape, several
 * objects selected, the Mirror question. No console errors allowed.
 *   node tools/modelcraft-test/browser-plane-cut.mjs        (on the lab server, as root)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/plane-cut');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text()) && !/\/host\.json/.test(m.location()?.url || '')) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 429) console.log('  (http ' + r.status() + ' ' + r.url() + ')'); });
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  console.log(await machine(page));
  await page.waitForFunction(() => window.modelcraft?.host?.meshParts);
  const wait = (ms = 450) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const status = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');

  /** Cubes of side 2 (meters) at the given corners, named; the view set on them. */
  const setup = (cubes, mirror = false) => page.evaluate(async ({ cubes, mirror }) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/mesh\.js/.test(k));
    const MM = await import(map[key] || key);
    const mc = window.modelcraft;
    mc.setWorkspace('model');
    mc.model.change('test cubes', (m) => {
      m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge();
      const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
      for (const [name, x, y] of cubes) {
        const mesh = MM.Mesh.fromLists([[x, y, 0], [x + 2, y, 0], [x + 2, y + 2, 0], [x, y + 2, 0], [x, y, 2], [x + 2, y, 2], [x + 2, y + 2, 2], [x, y + 2, 2]], quads);
        const d = m.newMeshDef(mesh, name);
        if (mirror) d.mods = [{ type: 'mirror', on: true, view: true, render: true, name: '', params: { x: true, y: false, z: false, merge: true, dist: 0.001 } }];
        m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      }
    });
    mc.host.setSel([]); mc.host.changed();
  }, { cubes, mirror });
  const objects = () => page.evaluate(() => {
    const mc = window.modelcraft;
    return [...mc.model.root.insts].map(([iid, i]) => { const d = mc.model.def(i.def), I = d.mesh.info(), b = d.mesh.bounds(); return { iid, name: i.name || d.name, faces: I.faces, closed: I.closed, volume: I.volume, min: b.min, max: b.max, mods: d.mods.length }; });
  });
  const select = (names) => page.evaluate((names) => {
    const mc = window.modelcraft;
    mc.host.setSel([...mc.model.root.insts].filter(([, i]) => names.includes(i.name || mc.model.def(i.def).name)).map(([id]) => ({ t: 'i', id })));
    mc.host.changed();
  }, names);
  const editFirst = async () => {
    await select(['Box']);
    await page.evaluate(() => window.modelcraft.setWorkspace('mesh'));
    await wait();
  };
  const extents = async () => { await page.evaluate(() => window.modelcraft.setWorkspace('model')); await page.click('button:has-text("Extents")'); await wait(); };
  /** Screen point of a world point. */
  const at = (p) => page.evaluate((p) => {
    const mc = window.modelcraft, q = mc.host.cam.project(p), r = mc.view.canvas?.getBoundingClientRect() || document.querySelector('canvas').getBoundingClientRect();
    return { x: r.left + q[0], y: r.top + q[1] };
  }, p);
  const clickAt = async (p) => { const q = await at(p); await page.mouse.click(q.x, q.y); await wait(); };
  const plane = () => page.evaluate(() => { const T = window.modelcraft.tools.tool; return T.op?.plane ? { p: T.op.plane.p, n: T.op.plane.n, keep: T.op.keep } : null; });
  const button = () => page.click('[data-cmd="mesh-plane-cut"]:visible');
  const panel = (act) => page.click(`[data-plane-cut] [data-cut-act="${act}"]`);
  const typed = async (axis, dist) => { await page.selectOption('#mc-cut-axis', axis); await page.fill('#mc-cut-at', dist); await panel('axis'); await wait(); };
  const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;
  const undo = async () => { await page.evaluate(() => window.modelcraft.model.undo()); await wait(); };

  // the first-run hint cards lie over the middle of the view
  await page.addStyleTag({ content: '[data-hint], [class*="shell-hint"] { display: none !important; }' });
  await setup([['Box', -1, -1]]);
  await extents();
  await editFirst();
  ok(await page.locator('[data-cmd="mesh-plane-cut"]:visible').count() === 1, 'Plane cut is in the Mesh toolbar beside Bisect');
  await button(); await wait();
  ok(await page.locator('[data-plane-cut]').count() === 1, 'its options are in the panel');
  ok(await page.isChecked('#mc-cut-cap'), 'Close the cut is on for a closed mesh');

  // typed: axis X at 0.5 m
  await typed('x', '0.5 m');
  let pl = await plane();
  ok(pl && near(pl.p[0], 0.5) && near(pl.n[0], 1), 'typed: X at 0.5 gives that plane ' + JSON.stringify(pl));
  await shot('1-typed-preview');
  await panel('ok'); await wait();
  let s = await objects();
  ok(s.length === 1 && s[0].closed && near(s[0].volume, 2) && near(s[0].min[0], 0.5), 'keep this side: a closed part of 0.5 x 2 x 2 ' + JSON.stringify(s));
  await shot('2-kept-a');
  await undo();
  s = await objects();
  ok(s.length === 1 && near(s[0].volume, 8), 'one undo brings the whole cube back');

  // other side, then both
  await button(); await wait(); await typed('x', '0.5 m'); await panel('keep-b'); await panel('ok'); await wait();
  s = await objects();
  ok(s.length === 1 && near(s[0].volume, 6) && near(s[0].max[0], 0.5), 'other side: 1.5 x 2 x 2');
  await undo();
  await button(); await wait(); await typed('x', '0.5 m'); await panel('keep-both'); await shot('3-both-preview'); await panel('ok'); await wait();
  s = await objects();
  ok(s.length === 2 && s.every((o) => o.closed) && near(s[0].volume + s[1].volume, 8) && s.map((o) => o.name).join() === 'Box,Box (2)', 'both: Box and Box (2), closed, volumes add to 8 ' + JSON.stringify(s.map((o) => [o.name, o.volume])));
  ok((await status()).includes('Cut 1 object in two'), 'the status line: ' + await status());
  await undo();
  s = await objects();
  ok(s.length === 1 && s[0].name === 'Box' && near(s[0].volume, 8), 'one undo step for both');
  await page.evaluate(() => window.modelcraft.model.redo()); await wait();
  ok((await objects()).length === 2, 'redo');
  await undo();

  // close off
  await editFirst();
  await button(); await wait(); await typed('z', '1 m'); await page.click('#mc-cut-cap'); await panel('ok'); await wait();
  s = await objects();
  ok(!s[0].closed && s[0].faces === 5, 'Close the cut off: an open mesh of 5 faces');
  await undo();

  // Escape leaves the mesh
  await button(); await wait(); await typed('x', '0'); await page.locator('canvas').first().focus().catch(() => {});
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Escape'); await wait();
  await page.waitForFunction(() => !document.querySelector('[data-plane-cut]'), null, { timeout: 15000 }).catch(() => {});
  ok((await plane()) === null && (await objects())[0].faces === 6 && await page.locator('[data-plane-cut]').count() === 0, 'Escape leaves the mesh as it was');

  // through the middle, typed turn, flip, miss
  await button(); await wait(); await page.selectOption('#mc-cut-axis', 'x'); await panel('middle'); await wait();
  pl = await plane();
  ok(pl && near(pl.p[0], 0) && near(pl.n[0], 1), 'through the middle');
  await page.fill('#mc-cut-turn-z', '90'); await panel('turn'); await wait();
  pl = await plane();
  ok(pl && near(pl.n[1], 1) && near(pl.n[0], 0), 'turned 90 degrees about Z: the plane faces Y ' + JSON.stringify(pl?.n));
  await panel('flip'); await wait();
  ok(near((await plane()).n[1], -1), 'flip the arrow');
  await typed('x', '5 m'); await panel('ok'); await wait();
  ok((await status()).includes('The plane does not cross the mesh') && (await objects())[0].faces === 6, 'a plane that misses says so');
  await typed('z', '2 m'); await panel('ok'); await wait();
  ok((await status()).includes('The plane only touches the mesh') && (await objects())[0].faces === 6, 'a plane on a face says it only touches');

  // drag along the normal; a click on the mesh picks the side
  await typed('x', '0');
  const from = await at((await page.evaluate(() => window.modelcraft.tools.tool.op.sheet().c)));
  const to = await at([0.6, 0, 1]);
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 }); await page.mouse.up(); await wait();
  pl = await plane();
  ok(pl && pl.p[0] > 0.2 && pl.p[0] < 1 && near(pl.n[0], 1), 'the sheet drags along its normal: X = ' + pl?.p[0].toFixed(3));
  await shot('4-dragged');
  await clickAt([-0.8, -1, 0.3]);
  ok((await plane())?.keep === 'b', 'a click on the mesh on the far side keeps that side');
  await clickAt([0.95, -1, 0.3]);
  ok((await plane())?.keep === 'a', 'and on the arrow side keeps this one');
  await panel('cancel'); await wait();
  ok((await objects())[0].faces === 6, 'Cancel');

  // two clicks across the view
  await extents(); await editFirst();
  await button(); await wait();
  await clickAt([0, -1, 2.3]); await clickAt([0, -1, -0.3]);
  await clickAt([0, -1, 3]); await shot('5a'); console.log(await page.evaluate(() => JSON.stringify([window.modelcraft.tools.name, window.modelcraft.tools.tool.op?.pts, window.modelcraft.tools.tool.op?.way]))); await clickAt([0, -1, -1]);
  pl = await plane();
  const off = (w) => pl.n.reduce((t, x, i) => t + x * (w[i] - pl.p[i]), 0);
  const eye = await page.evaluate(() => window.modelcraft.cam.eye);
  ok(pl && Math.abs(off([0, -1, 2.3])) < 0.01 && Math.abs(off([0, -1, -0.3])) < 0.01 && Math.abs(off(eye)) < 0.01 * Math.hypot(...eye), 'two clicks: the plane through both points clicked and along the view ' + JSON.stringify(pl?.n.map((x) => +x.toFixed(3))));
  await shot('5-two-clicks');
  // three points (corners, snapped)
  await panel('way-points'); await wait();
  for (const p of [[-1, -1, 0], [1, -1, 0], [1, -1, 2]]) await clickAt(p);
  pl = await plane();
  ok(pl && near(Math.abs(pl.n[1]), 1, 1e-3) && near(pl.p[1], -1, 1e-3), 'three points: the front face\'s plane ' + JSON.stringify(pl));
  await panel('cancel'); await wait();

  // a flat face of another object
  await setup([['Box', -1, -1], ['Other', 2, -0.5]]);
  await extents(); await editFirst();
  await button(); await wait(); await panel('way-face'); await wait();
  await clickAt([3, 0.5, 2]);
  pl = await plane();
  ok(pl && near(pl.n[2], 1) && near(pl.p[2], 2), 'a click on the flat top of another object: its plane ' + JSON.stringify(pl));
  await clickAt([2.5, -0.5, 1]);
  await panel('way-face'); await wait();
  await clickAt([3, -0.5, 1]);
  pl = await plane();
  ok(pl && near(Math.abs(pl.n[1]), 1) && near(pl.p[1], -0.5), 'the other object\'s front face ' + JSON.stringify(pl));
  await panel('ok'); await wait();
  s = await objects();
  ok(s[0].closed && s[0].faces === 6 && s[1].faces === 6 && (near(s[0].min[1], -0.5) || near(s[0].max[1], -0.5)), 'the edited mesh is cut at that plane, the other is untouched ' + JSON.stringify(s.map((o) => [o.name, o.min, o.max])));
  await undo();

  // several selected, nothing edited
  await setup([['Box', -1, -1], ['Other', 2, -1]]);
  await extents();
  await page.evaluate(() => window.modelcraft.setWorkspace('mesh')); await wait();
  await select(['Box', 'Other']); await wait();
  await button(); await wait();
  ok(await page.locator('[data-plane-cut]').count() === 1, 'two objects selected: Plane cut takes them both');
  await typed('z', '1 m'); await shot('6-two-objects'); await panel('ok'); await wait();
  s = await objects();
  ok(s.length === 2 && s.every((o) => o.closed && near(o.volume, 4) && near(o.min[2], 1)), 'each is cut by the same plane ' + JSON.stringify(s.map((o) => [o.name, o.volume])));
  await undo();
  s = await objects();
  ok(s.every((o) => near(o.volume, 8)), 'one undo step for the two');

  // Mirror
  await setup([['Box', 0.5, -1]], true);
  await extents(); await editFirst();
  await button(); await wait();
  await page.waitForSelector('[data-cut-mods]', { timeout: 15000 }).catch(() => {});
  ok(await page.locator('[data-cut-mods]').count() === 1, 'the panel says the modifiers stay');
  await typed('z', '1 m'); await panel('keep-both'); await panel('ok'); await wait();
  s = await objects();
  ok(s.length === 2 && s.every((o) => o.mods === 1 && near(o.volume, 4)), 'a cut along the mirrored axis: base cut, both halves keep the Mirror ' + JSON.stringify(s.map((o) => [o.volume, o.mods])));
  await undo(); await editFirst();
  await button(); await wait(); await typed('x', '1.5 m'); await panel('ok'); await wait();
  ok((await page.locator('text=Apply the modifiers first?').count()) >= 1, 'a cut across the mirrored axis asks to apply the Mirror first');
  await shot('7-mirror-ask');
  await page.click('button:has-text("Apply and cut")'); await wait();
  s = await objects();
  ok(s.length === 1 && s[0].mods === 0 && near(s[0].min[0], 1.5), 'Apply and cut ' + JSON.stringify(s));
  await undo();
  ok((await objects())[0].mods === 1, 'undone in one step: the Mirror is back');

  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 4).join(' | ') : ''));
} finally {
  await browser.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
