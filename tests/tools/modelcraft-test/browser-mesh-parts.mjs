#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mesh-parts.mjs — Separate loose pieces, Separate selection and Combine meshes (0.15) at /lab/modelcraft, with real
 * clicks on the menus, Entity info and the Mesh workspace. No console errors allowed.
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/modelcraft-test/browser-mesh-parts.mjs
 *   node tools/modelcraft-test/browser-mesh-parts.mjs        (here, as root)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mesh-parts');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  console.log(await machine(page));
  await page.waitForFunction(() => window.modelcraft?.host?.meshParts);
  const wait = (ms = 400) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  /** Three 1 m cubes as three mesh objects, 2 m apart, with face paint / placement paint. */
  const setup = () => page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/mesh\.js/.test(k));
    const MM = await import(map[key] || key);
    const mc = window.modelcraft;
    mc.model.change('test cubes', (m) => {
      m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge();
      const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
      ['#d02020', '#20a040', '#2050d0'].forEach((paint, i) => {
        const x = i * 2 - 2.5;
        const mesh = MM.Mesh.fromLists([[x, 0, 0], [x + 1, 0, 0], [x + 1, 1, 0], [x, 1, 0], [x, 0, 1], [x + 1, 0, 1], [x + 1, 1, 1], [x, 1, 1]], quads);
        const p = mesh.paintIndex(paint);
        for (let f = 0; f < mesh.nf; f++) mesh.fMat[f] = p;
        const d = m.newMeshDef(mesh, 'Cube ' + 'ABC'[i]);
        m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      });
    });
    mc.host.setSel([]); mc.host.changed();
  });
  const state = () => page.evaluate(() => {
    const mc = window.modelcraft, root = mc.model.root;
    return { sel: mc.host.sel.length, objects: [...root.insts.values()].map((i) => { const d = mc.model.def(i.def), m = d.mesh; return { name: d.name, faces: m.faceCount, paints: [...new Set(Array.from({ length: m.nf }, (_, f) => f).filter((f) => !m.faceDead(f)).map((f) => m.facePaint(f)))].sort(), mods: d.mods.length }; }) };
  });
  const status = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
  const editMenu = async (act) => { await page.click('[data-edit-menu] > summary'); await page.click(`[data-edit-menu] [data-act="${act}"]`); await wait(); };
  const undo = async () => { await page.keyboard.press('Control+z'); await wait(); };
  const extents = async () => { await page.click('button:has-text("Extents")'); await wait(); };

  await setup(); await wait();
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await extents();
  await shot('1-three-cubes');

  // ---- Combine: select all, Entity info button ----
  await page.keyboard.press('Control+a'); await wait();
  ok((await state()).sel === 3, 'Ctrl+A selects the three mesh objects');
  await page.click('button.mc-linkbtn:has-text("Combine meshes")'); await wait();
  let s = await state();
  ok(s.objects.length === 1 && s.objects[0].faces === 18 && s.objects[0].paints.length === 3 && s.sel === 1, `Entity info › Combine meshes: one object, 18 faces, three paints (${JSON.stringify(s.objects)})`);
  ok((await status()).includes('3 objects combined into one mesh of 18 faces'), 'the status line says so');
  await shot('2-combined');

  // ---- Separate: Entity info button; undo ----
  await page.click('button.mc-linkbtn:has-text("Separate")'); await wait();
  s = await state();
  ok(s.objects.length === 3 && s.objects.every((o) => o.faces === 6 && o.paints.length === 1) && new Set(s.objects.map((o) => o.paints[0])).size === 3 && s.sel === 3, `Entity info › Separate: three objects, each its own paint (${s.objects.map((o) => o.name + ' ' + o.paints).join('; ')})`);
  ok(s.objects.map((o) => o.name.slice(-2)).join() === ' 1, 2, 3', 'numbered names');
  ok((await status()).includes('Separated into 3 objects'), 'the status line says how many');
  await shot('3-separated');
  await undo();
  s = await state();
  ok(s.objects.length === 1 && s.objects[0].faces === 18, 'Ctrl+Z: one object again');

  // ---- Edit menu ----
  await page.keyboard.press('Control+a'); await wait();
  await editMenu('mesh-separate');
  ok((await state()).objects.length === 3, 'Edit menu › Separate loose pieces');
  await page.keyboard.press('Control+a'); await wait();
  await editMenu('mesh-combine');
  ok((await state()).objects.length === 1, 'Edit menu › Combine meshes');
  await editMenu('mesh-separate');
  await editMenu('mesh-separate');
  ok((await status()).includes('one connected piece') && (await state()).objects.length === 3, 'a one-piece mesh: said, nothing changes' + ' [' + await status() + ']');

  // ---- the right-click menu ----
  await page.keyboard.press('Control+a'); await wait();
  const b = await page.locator('[data-over]').boundingBox();
  await page.mouse.click(b.x + 40, b.y + b.height - 40, { button: 'right' }); await wait();
  const items = await page.$$eval('[data-mc-ctx] [role="menuitem"]', (els) => els.map((e) => e.dataset.ctx));
  ok(items.includes('separate') && items.includes('combine'), 'right-click menu on three meshes: Separate and Combine (' + items.join(' ') + ')');
  await shot('4-context');
  await page.keyboard.press('Escape'); await wait();

  // ---- Mesh editing: Separate selection, a face clicked in the view ----
  await setup(); await wait();
  await page.keyboard.press('Control+a'); await wait();
  await editMenu('mesh-combine');
  await extents();
  await page.selectOption('[data-workspace]', 'mesh'); await wait(700);
  await page.keyboard.press('3'); await wait();
  // the middle of the top face of the middle cube, on screen
  const at = await page.evaluate(() => { const mc = window.modelcraft, p = mc.cam.project([0, 0.5, 1]); return { x: p.x ?? p[0], y: p.y ?? p[1] }; });
  await page.mouse.click(b.x + at.x, b.y + at.y); await wait();
  const picked = await page.evaluate(() => window.modelcraft.tools.tool.sel.faces().length);
  ok(picked === 1, 'face mode: one face clicked (' + picked + ')');
  await shot('5-face-picked');
  await page.click('[data-cmd="mesh-separate"]'); await wait();
  s = await state();
  ok(s.objects.length === 2 && s.objects[0].faces === 17 && s.objects[1].faces === 1 && s.objects[1].paints.length === 1, `Mesh editing › Separate: a new object with that face, 17 stay (${JSON.stringify(s.objects)})`);
  ok((await status()).includes('1 face separated into the object'), 'the status line names it');
  await shot('6-separated-selection');
  await undo();
  ok((await state()).objects.length === 1 && (await state()).objects[0].faces === 18, 'Ctrl+Z: the face is back');
  await page.click('[data-cmd="mesh-separate"]'); await wait();
  ok((await state()).objects.length === 1, 'with nothing selected nothing moves');
  await page.selectOption('[data-workspace]', 'model'); await wait();

  // ---- two meshes: Combine, export STL ----
  await setup(); await wait();
  const two = await page.evaluate(() => { const mc = window.modelcraft, ids = [...mc.model.root.insts.keys()]; mc.model.change('two', (m) => { m.root.insts.delete(ids[2]); m.purge(); }); mc.host.setSel(ids.slice(0, 2).map((id) => ({ t: 'i', id }))); return mc.host.sel.length; });
  await wait();
  await editMenu('mesh-combine');
  s = await state();
  ok(two === 2 && s.objects.length === 1 && s.objects[0].paints.join() === '#20a040,#d02020', 'two meshes combined: one object, both paints');
  await page.click('[data-export-menu] > summary');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-export-menu] [data-export="stl"]')]);
  const bytes = fs.readFileSync(await dl.path());
  ok(bytes.length === 84 + 50 * bytes.readUInt32LE(80) && bytes.readUInt32LE(80) === 24, `STL export: one file, ${bytes.readUInt32LE(80)} triangles (both cubes)`);

  // ---- a modifier: asked first ----
  await setup(); await wait();
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/mesh\/modifiers\.js/.test(k));
    const MOD = await import(map[key] || key);
    const mc = window.modelcraft, ids = [...mc.model.root.insts.keys()];
    mc.model.change('mod', (m) => { m.def(m.root.insts.get(ids[0]).def).mods = [MOD.newMod('subsurf')]; });
    mc.host.setSel(ids.map((id) => ({ t: 'i', id }))); mc.host.changed();
  });
  await wait();
  await editMenu('mesh-combine');
  ok(await page.locator('dialog[open]:has-text("Apply modifiers first?")').count() === 1, 'a mesh with a modifier: asked first');
  await shot('7-ask');
  await page.click('dialog[open] button[data-key="cancel"]'); await wait();
  ok((await state()).objects.length === 3, 'Cancel: nothing changes');
  await editMenu('mesh-combine');
  await page.click('dialog[open] button[data-key="apply"]'); await wait(700);
  s = await state();
  ok(s.objects.length === 1 && s.objects[0].faces > 18 && s.objects[0].mods === 0, `Apply and combine: one mesh with the subdivided faces, no modifiers (${s.objects[0]?.faces} faces)`);

  // ---- holes (MW.704): the mark stays through Combine and Separate; ready-made hole shapes are taken as they are ----
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.host?.meshParts);
  await page.evaluate(() => { window.modelcraft.model.change('clear', (m) => { m.root.insts.clear(); m.purge(); }); window.modelcraft.host.setSel([]); window.ccInput.setStyle('beginner'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.waitForSelector('.cc-in-big[data-cmd="beginner.box"]');
  const holes = () => page.evaluate(() => { const mc = window.modelcraft, m = mc.model; return [...m.root.insts.values()].map((i) => { const d = m.def(i.def); return (/^beginner-hole/.test(d.starter || '') ? 'hole' : 'solid') + ':' + (d.mesh ? 'mesh' : 'shape'); }); });
  const select = (which = 'all') => page.evaluate((w) => { const mc = window.modelcraft, ids = [...mc.model.root.insts.keys()]; mc.host.setSel((w === 'all' ? ids : w.map((k) => ids[k])).map((id) => ({ t: 'i', id }))); mc.host.changed(); }, which);
  const combineBtn = async () => { await page.click('button.mc-linkbtn:has-text("Combine meshes")'); await wait(); };
  const separateBtn = async () => { await page.click('button.mc-linkbtn:has-text("Separate")'); await wait(); };
  const ctxItem = async (k) => {
    // Beginner's right button orbits, so the right-click menu is used in the default style
    await page.evaluate(() => window.ccInput.setStyle('modelcraft')); await wait(1200);
    const r = await page.locator('[data-over]').boundingBox();
    await page.mouse.click(r.x + 30, r.y + r.height - 30, { button: 'right' }); await wait();
    const has = await page.locator(`[data-mc-ctx] [data-ctx="${k}"]`).count();
    if (has) await page.click(`[data-mc-ctx] [data-ctx="${k}"]`); else await page.keyboard.press('Escape');
    await wait();
    const said = await status(), asked = await page.locator('dialog[open]').count();
    if (!asked) { await page.evaluate(() => window.ccInput.setStyle('beginner')); await wait(1200); }
    return { has, said };
  };
  const clear = () => page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.model.change('clear', (m) => { m.root.insts.clear(); m.purge(); }); mc.host.changed(); });
  const view = async () => page.locator('[data-over]').boundingBox();
  const drop = async (shape, dx) => {
    const r = await view(), x = r.x + r.width / 2 + dx, y = r.y + r.height / 2, n = (await holes()).length;
    await page.click(`.cc-in-big[data-cmd="beginner.${shape}"]`);
    await page.waitForFunction(() => window.modelcraft.tools.name === 'place');
    await page.mouse.move(x + 3, y + 3); await page.mouse.move(x, y); await page.mouse.click(x, y);
    await wait(600); await page.mouse.click(x, y);   // the second click in the same spot: the small default size
    await page.waitForFunction((k) => window.modelcraft.model.root.insts.size > k, n, { timeout: 8000 }).catch(async (e) => { await shot('drop-failed'); console.log('  drop failed: ' + await status() + ' | tool ' + await page.evaluate(() => window.modelcraft.tools.name)); throw e; });
    await wait();
  };

  // ready-made hole cylinders
  await drop('hole-cylinder', -90);
  await select(); await wait();
  const one = await ctxItem('separate');
  ok(one.has === 1 && one.said.includes('one connected piece') && (await holes()).join() === 'hole:shape', 'one ready-made round hole: right-click Separate says nothing to separate [' + one.said + ']');
  await drop('hole-cylinder', 90);
  await select(); await wait();
  await shot('8-two-hole-shapes');
  await combineBtn();
  ok((await holes()).join() === 'hole:mesh' && await page.locator('dialog[open]').count() === 0 && (await status()).includes('into one hole'), 'two ready-made holes combined: one hole, not asked [' + await status() + ']');
  await shot('9-one-hole');
  await separateBtn();
  ok((await holes()).join() === 'hole:mesh,hole:mesh' && (await status()).includes('2 holes'), 'Separate: two holes [' + await status() + ']');
  await undo();
  ok((await holes()).join() === 'hole:mesh', 'Ctrl+Z: one hole again');
  await page.keyboard.press('Control+y'); await wait();
  ok((await holes()).join() === 'hole:mesh,hole:mesh', 'redo: two holes');
  // both still cut: a slab under them, Group (real button), the volume tells
  const cut = await page.evaluate(() => {
    const mc = window.modelcraft, m = mc.model, boxes = [...m.root.insts.keys()].map((id) => m.bbox(m.def(m.root.insts.get(id).def), m.root.insts.get(id).m));
    const lo = [0, 1, 2].map((q) => Math.min(...boxes.map((b) => b.min[q]))), hi = [0, 1, 2].map((q) => Math.max(...boxes.map((b) => b.max[q])));
    return { lo, hi, w: hi[0] - lo[0] + 0.02, d: hi[1] - lo[1] + 0.02 };
  });
  await page.evaluate(async (c) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/mesh\.js/.test(k));
    const MM = await import(map[key] || key);
    const x0 = c.lo[0] - 0.01, x1 = x0 + c.w, y0 = c.lo[1] - 0.01, y1 = y0 + c.d, z0 = c.lo[2] - 0.005, z1 = c.lo[2] + 0.01;
    window.modelcraft.model.change('slab', (m) => {
      const mesh = MM.Mesh.fromLists([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
      m.place(m.root, m.newMeshDef(mesh, 'Slab').id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    });
    window.modelcraft.host.changed();
  }, cut);
  await select(); await wait();
  await page.click('.cc-in-big[data-cmd="beginner.group"]');
  await page.waitForFunction(() => /Grouped: \d/.test(document.querySelector('[data-msg]')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  const grouped = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const key = Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k));
    const M = await import(map[key] || key);
    const m = window.modelcraft.model, i = [...m.root.insts.values()][0];
    return { n: m.root.insts.size, v: M.solidInfo(m.def(i.def)).volume };
  });
  const slab = cut.w * cut.d * 0.015, oneCyl = 16 * 0.01 * 0.01 * Math.sin(Math.PI / 16) * 0.01;   // 32-sided, 20 mm across, 10 mm of it in the slab
  ok(grouped.n === 1 && Math.abs(grouped.v - (slab - 2 * oneCyl)) < 5e-8, `Group: both holes cut the slab (${(grouped.v * 1e6).toFixed(4)} cm³, expected ${((slab - 2 * oneCyl) * 1e6).toFixed(4)}) [${await status()}]`);
  await page.evaluate(() => window.ccInput.run('camera.extents')); await wait();
  await shot('10-both-cut');

  // a hole and a solid: asked
  await clear();
  await drop('hole-box', -90); await drop('box', 90);
  await select(); await wait();
  await combineBtn();
  ok(await page.locator('dialog[open]:has-text("Make a solid or a hole?")').count() === 1 && await page.evaluate(() => document.activeElement?.dataset.key) === 'solid', 'a hole and a solid: the choice, "a solid" focused');
  await shot('11-choice');
  await page.click('dialog[open] button[data-key="cancel"]'); await wait();
  ok((await holes()).join() === 'hole:shape,solid:shape', 'Cancel: both stay as they were');
  await combineBtn();
  await page.click('dialog[open] button[data-key="hole"]'); await wait();
  ok((await holes()).join() === 'hole:mesh', 'pick hole: one hole [' + await status() + ']');
  await shot('12-mixed-as-hole');
  await undo();
  await select(); await wait();
  ok((await ctxItem('combine')).has === 1, 'right-click Combine on the two shapes');
  await page.click('dialog[open] button[data-key="solid"]'); await wait();
  await page.evaluate(() => window.ccInput.setStyle('beginner')); await wait(1200);
  ok((await holes()).join() === 'solid:mesh', 'pick solid: one solid mesh');
  await separateBtn();
  ok((await holes()).join() === 'solid:mesh,solid:mesh', 'its pieces are solids');

  // two mesh boxes combined, then made a hole with the button
  await setup(); await wait();
  await page.evaluate(() => { const mc = window.modelcraft, ids = [...mc.model.root.insts.keys()]; mc.model.change('two', (m) => { m.root.insts.delete(ids[2]); m.purge(); }); mc.host.changed(); });
  await select(); await wait();
  await combineBtn();
  await page.click('[data-cmd="beginner.hole"]:visible'); await wait();
  ok((await holes()).join() === 'hole:mesh', 'Make it a hole on the combined boxes');
  await separateBtn();
  ok((await holes()).join() === 'hole:mesh,hole:mesh', 'Separate: two holes');
  await undo();
  ok((await holes()).join() === 'hole:mesh', 'Ctrl+Z: one hole again');
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
