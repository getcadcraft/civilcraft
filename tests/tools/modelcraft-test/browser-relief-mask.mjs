#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-relief-mask.mjs — MW.843, a Relief on part of the surface, on https://getcadcraft.com/lab/modelcraft: a knurled
 * knob, a box mask (Inside, Outside, Fade distance), the box moved with the Move tool, a group of two boxes, delete and undo,
 * save and open again, Check and download. The other Relief steps: browser-relief.mjs, browser-relief-ball.mjs.
 *   tools/gpu-remote/run.sh --session mw843 --lab -- tools/modelcraft-test/browser-relief-mask.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw843/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const open = async () => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !!window.modelcraft, null, { timeout: 60000 });
    await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
    await page.waitForTimeout(600);
    await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
    return page;
  };
  let page = await open();
  console.log(await machine(page));

  /** In the page: a module of the app by its import-map name. */
  await ctx.addInitScript(() => { window.__mod = (name) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; const hit = Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/' + name)); return import(hit ? hit[1] : '/assets/apps/modelcraft/dev/' + name); }; });
  await page.close();
  page = await open();

  // the knob: a cylinder of radius 20 and height 20 as a mesh
  const knob = await page.evaluate(async () => {
    const PR = await window.__mod('mesh/primitives.js'), mc = window.modelcraft;
    mc.model.units = 'mm';
    const out = mc.model.change('make', (mm) => {
      for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
      const d = mm.newMeshDef(PR.makePrimitive('cylinder', { r: 0.02, h: 0.02 }), 'Knob');
      return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
    });
    mc.host.changed();
    const b = mc.model.def(out.def).mesh.bounds();
    return { ...out, z0: b.min[2], z1: b.max[2] };
  });
  const mid = knob.z0 + 0.01;
  /** A push/pull box of its own group: 60 × 60 across, from z0 to z1 (meters). */
  const box = (name, z0, z1) => page.evaluate(async ({ name, z0, z1 }) => {
    const M = await window.__mod('model.js'), mc = window.modelcraft;
    const out = mc.model.change('box', (mm) => {
      const d = mm.newDef('group', name);
      M.addPolygon(d, [[-0.03, -0.03, z0], [0.03, -0.03, z0], [0.03, 0.03, z0], [-0.03, 0.03, z0]], [0, 0, 1]);
      const fid = [...d.faces.keys()][0];
      M.pushPull(d, fid, z1 - z0);
      return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), faces: d.faces.size };
    });
    mc.host.changed();
    return out;
  }, { name, z0, z1 });
  const sel = async (...insts) => { await page.evaluate((ids) => window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))), insts); await page.waitForTimeout(500); };
  const field = async (i, k, v) => { await page.fill(`#mc-mod-${i}-${k}`, String(v)); await page.press(`#mc-mod-${i}-${k}`, 'Enter'); await page.waitForTimeout(400); };
  const pick = async (i, k, v) => { await page.selectOption(`#mc-mod-${i}-${k}`, v); await page.waitForTimeout(400); };
  const hash = () => page.evaluate((id) => { const s = window.modelcraft.model.def(id).shown; let h = 0x811c9dc5; const u = new Uint8Array(s.P.buffer, s.P.byteOffset, s.nv * 24); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0; return h + ':' + s.faceCount; }, knob.def);
  /** Wait until the shown mesh stops changing (a big stack is worked out in the background). */
  const settle = async () => {
    let last = '', same = 0;
    for (let i = 0; i < 90 && same < 2; i++) { await page.waitForTimeout(700); const h = await hash(); same = h === last ? same + 1 : 0; last = h; }
    return last;
  };
  /**
   * Each vertex's move against the same stack with no mask, times the weight expected at its height: bands [lo, hi, fade]
   * in meters (null: open-ended) say where the pattern is. → how many differ, and how many are shaped.
   */
  const expect = (bands, fade = 0) => page.evaluate(async ({ id, bands, fade }) => {
    const MD = await window.__mod('mesh/modifiers.js'), d = window.modelcraft.model.def(id), s = d.shown;
    const base = MD.evaluate(d.mesh, d.mods.slice(0, -1)).mesh;
    const full = MD.evaluate(d.mesh, d.mods.map((m) => (m.type === 'relief' ? { ...m, params: { ...m.params, mask: '' } } : m))).mesh;
    const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    const move = (m, v) => Math.hypot(m.P[v * 3] - base.P[v * 3], m.P[v * 3 + 1] - base.P[v * 3 + 1], m.P[v * 3 + 2] - base.P[v * 3 + 2]);
    let bad = 0, shaped = 0;
    for (let v = 0; v < s.nv; v++) {
      const z = base.P[v * 3 + 2];
      let w = 0;
      for (const [lo, hi] of bands) {
        const a = lo === null ? Infinity : z - lo, b = hi === null ? Infinity : hi - z;
        if (a >= -1e-9 && b >= -1e-9) w = Math.max(w, fade ? sm(Math.min(a, b) / fade) : 1);
      }
      if (move(s, v) > 1e-9) shaped++;
      if (Math.abs(move(s, v) - move(full, v) * w) > 1e-9) bad++;
    }
    let tris = 0; for (let f = 0; f < s.nf; f++) if (!s.faceDead(f)) tris += s.faceSize(f) - 2;
    return { bad, shaped, nv: s.nv, tris, closed: s.info().closed };
  }, { id: knob.def, bands, fade });
  const printCheck = async (step) => {
    await sel(knob.inst);
    await page.click('[data-export-menu] > summary');
    await page.click('[data-export="print3d"]');
    await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
    const c = await page.evaluate(() => { const d = document.querySelector('dialog.mc-dialog'); return { ok: d.querySelector('[data-print-ok]').dataset.printOk, text: d.querySelector('[data-print-ok]').textContent.trim(), problems: [...d.querySelectorAll('[data-print-problems] li, [data-print-warnings] li')].map((l) => l.textContent.trim()) }; });
    if (step === 1) await page.screenshot({ path: path.join(OUT, '01b-print-check.png') });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    if (await page.$('dialog.mc-dialog[open]')) { await page.evaluate(() => document.querySelector('dialog.mc-dialog[open]').close()); await page.waitForTimeout(200); }
    const open_ = c.problems.filter((p) => /open|hole|closed|solid/i.test(p));
    ok(!open_.length, `step ${step}: Check and download: ${c.text} ${c.problems.join('; ')}`);
  };
  const look = async (name) => {
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.standard('front', { min: [-0.035, -0.035, -0.005], max: [0.035, 0.035, 0.028] }); mc.view.builtFor = null; mc.view.invalidate(); });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, name + '.png') });
  };

  // the Relief, as the help topic says
  await sel(knob.inst);
  await page.selectOption('[data-mod-add]', 'relief'); await page.waitForTimeout(400);
  await field(0, 'size', '2mm');
  await field(0, 'depth', '0.5mm');
  await page.click('[data-relief-subdivide]');
  await settle(); await sel(knob.inst);
  let e = await expect([[null, null]]);
  ok(e.bad === 0 && e.shaped > 10000 && e.closed, `the knurled knob: ${e.tris} triangles, ${e.shaped} vertices shaped, closed`);
  ok(!!(await page.$('#mc-mod-1-mask')) && !(await page.$('#mc-mod-1-maskSide')) && !(await page.$('#mc-mod-1-maskFade')), 'Only inside is there; Side and Fade distance are not shown without a mask');

  // 1. a box over the upper half
  const B = await box('Upper box', mid, knob.z1 + 0.005);
  ok(B.faces === 6, 'a push/pull box over the upper half (6 faces)');
  await sel(knob.inst);
  const listed = await page.$$eval('#mc-mod-1-mask option', (o) => o.map((x) => x.value));
  ok(listed.includes(B.def) && !listed.includes(knob.def), '1. the list has the box and not the knob itself');
  await pick(1, 'mask', B.def);
  await settle(); await sel(knob.inst);
  e = await expect([[mid, null]]);
  ok(e.bad === 0 && e.shaped > 4000 && e.closed, `1. knurl on the upper half only, lower half smooth (${e.shaped} of ${e.nv} shaped, ${e.bad} wrong), closed`);
  ok(!!(await page.$('#mc-mod-1-maskSide')) && !!(await page.$('#mc-mod-1-maskFade')), '1. Side and Fade distance are shown');
  await page.evaluate(() => document.querySelector('#mc-mod-1-maskFade').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: path.join(OUT, '01a-panel.png') });
  await printCheck(1);
  // the mask object is hidden for the pictures, so the knob shows
  const hide = (inst, on) => page.evaluate(({ inst, on }) => { const mc = window.modelcraft; mc.model.change('hide', (mm) => { mm.root.insts.get(inst).hidden = on; }); mc.host.changed(); }, { inst, on });
  await hide(B.inst, true); await settle();
  await look('01-upper');
  await sel(knob.inst);
  e = await expect([[mid, null]]);
  ok(e.bad === 0, '1. hiding the mask object leaves the pattern where it was');

  // 2. Outside
  await pick(1, 'maskSide', 'outside');
  await settle(); await sel(knob.inst);
  // on the box's lower face counts as inside, so the lower band stops just short of it
  e = await expect([[null, mid - 2e-9]]);
  ok(e.bad === 0 && e.shaped > 4000 && e.closed, `2. Outside: knurl on the lower half only (${e.shaped} shaped, ${e.bad} wrong), closed`);
  await look('02-lower');
  await printCheck(2);
  await sel(knob.inst);
  await pick(1, 'maskSide', 'inside');

  // 3. fade 3 mm
  await field(1, 'maskFade', '3mm');
  await settle(); await sel(knob.inst);
  e = await expect([[mid, null]], 0.003);
  ok(e.bad === 0 && e.closed, `3. Fade 3 mm: from nothing at the box's edge to full depth 3 mm in (${e.bad} wrong), closed`);
  await look('03-fade');
  await printCheck(3);

  // 4. the box up 5 mm with the Move tool
  await hide(B.inst, false);
  await sel(B.inst);
  const zOf = () => page.evaluate((inst) => window.modelcraft.model.root.insts.get(inst).m[14], B.inst);
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.standard('front', { min: [-0.05, -0.05, -0.02], max: [0.05, 0.05, 0.05] }); mc.view.invalidate(); document.activeElement?.blur(); });
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const b = window.modelcraft.view.canvas?.getBoundingClientRect() || [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0].getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  await page.keyboard.press('m'); await page.waitForTimeout(200);
  await page.mouse.click(r.x + r.w * 0.15, r.y + r.h * 0.6); await page.waitForTimeout(200);
  await page.keyboard.press('ArrowUp');
  await page.mouse.move(r.x + r.w * 0.15, r.y + r.h * 0.4, { steps: 4 });
  await page.keyboard.type('5mm'); await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const dz = await zOf();
  ok(Math.abs(dz - 0.005) < 1e-9, `4. the Move tool moved the box up ${(dz * 1000).toFixed(3)} mm`);
  await page.keyboard.press('Space');
  await settle(); await sel(knob.inst);
  e = await expect([[mid + 0.005, null]], 0.003);
  ok(e.bad === 0 && e.shaped > 500, `4. the band of knurl followed the box (${e.shaped} shaped, ${e.bad} wrong)`);
  await hide(B.inst, true); await settle();
  await look('04-moved');
  await printCheck(4);

  // 5. two small boxes grouped, the group as the mask
  const L = await box('Low', knob.z0 - 0.003, knob.z0 + 0.004), H = await box('High', knob.z0 + 0.013, knob.z0 + 0.016);
  await sel(L.inst, H.inst);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Shift+G'); await page.waitForTimeout(600);
  const G = await page.evaluate(({ a, b }) => { const mc = window.modelcraft; for (const [iid, i] of mc.model.root.insts) { const d = mc.model.def(i.def); if ([...d.insts.values()].some((x) => x.def === a) && [...d.insts.values()].some((x) => x.def === b)) return { def: i.def, inst: iid }; } return null; }, { a: L.def, b: H.def });
  ok(!!G, '5. the two boxes are grouped (Shift+G)');
  await sel(knob.inst);
  await field(1, 'maskFade', '0');
  await pick(1, 'mask', G.def);
  const bands = [[null, knob.z0 + 0.004], [knob.z0 + 0.013, knob.z0 + 0.016]];
  await settle(); await sel(knob.inst);
  e = await expect(bands);
  ok(e.bad === 0 && e.shaped > 2000 && e.closed, `5. the group: the pattern in both places and nowhere else (${e.shaped} shaped, ${e.bad} wrong), closed`);
  const withGroup = await hash();
  await hide(G.inst, true); await settle();
  await look('05-group');
  await printCheck(5);
  await hide(G.inst, false);

  // 6. delete, undo, save and open again
  await sel(G.inst);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Delete'); await page.waitForTimeout(500);
  ok(await page.evaluate((i) => !window.modelcraft.model.root.insts.has(i), G.inst), '6. Delete removed the mask object');
  await settle(); await sel(knob.inst);
  e = await expect([[null, null]]);
  const line = await page.$eval('[data-relief-mask]', (x) => x.dataset.reliefMask + ': ' + x.textContent).catch(() => '');
  ok(e.bad === 0 && e.closed && line.startsWith('gone:'), `6. the whole knob is knurled again and the panel says "${line}"`);
  await page.evaluate(() => document.querySelector('[data-relief-mask]')?.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: path.join(OUT, '06-gone.png') });
  await printCheck(6);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  await settle(); await sel(knob.inst);
  ok(await hash() === withGroup && !(await page.$('[data-relief-mask]')), '6. one Undo brings the mask object and the two bands back');

  // a mask that is not closed: a lone rectangle
  const F = await page.evaluate(async () => {
    const M = await window.__mod('model.js'), mc = window.modelcraft;
    const out = mc.model.change('flat', (mm) => { const d = mm.newDef('group', 'Flat'); M.addPolygon(d, [[-0.03, -0.03, 0], [0.03, -0.03, 0], [0.03, 0.03, 0]], [0, 0, 1]); return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }; });
    mc.host.changed();
    return out;
  });
  await sel(knob.inst);
  await pick(1, 'mask', F.def);
  await settle(); await sel(knob.inst);
  e = await expect([[null, null]]);
  const open2 = await page.$eval('[data-relief-mask]', (x) => x.dataset.reliefMask + ': ' + x.textContent).catch(() => '');
  ok(e.bad === 0 && open2.startsWith('open:'), `an open mask is not used: "${open2}"`);
  await pick(1, 'mask', G.def);
  await settle();

  const saved = await page.evaluate(() => JSON.stringify(window.modelcraft.file()));
  const file = path.join(OUT, 'mask.modelcraft');
  fs.writeFileSync(file, saved);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.close();
  page = await open();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForTimeout(1500);
  const R = await page.evaluate(() => { const mc = window.modelcraft; for (const [iid, i] of mc.model.root.insts) { const d = mc.model.def(i.def); if (d.mesh) return { def: i.def, inst: iid, mask: d.mods.at(-1)?.params.mask, side: d.mods.at(-1)?.params.maskSide }; } return null; });
  ok(R && R.mask === G.def && R.side === 'inside', '6. saved and opened again: the mask is kept ' + JSON.stringify(R));
  Object.assign(knob, R);
  await settle();
  ok(await hash() === withGroup, '6. and the shape is the same');

  // 7. the time of a mask on a large mesh, in the page
  const t = await page.evaluate(async () => {
    const MD = await window.__mod('mesh/modifiers.js'), PR = await window.__mod('mesh/primitives.js');
    const mesh = PR.makePrimitive('uvsphere', { r: 0.02, segs: 300, rings: 250 }), ball = PR.makePrimitive('uvsphere', { r: 0.018, segs: 64, rings: 40 }), T = ball.triangulate();
    const tri = new Uint32Array(T.n * 3); for (let i = 0; i < tri.length; i++) tri[i] = ball.hV[T.tri[i]];
    const data = { pos: Float64Array.from(ball.P.subarray(0, ball.nv * 3), (x, i) => (i % 3 ? x : x + 0.01)), tri, parts: [T.n] };
    const run = (fade, mask) => { const t0 = performance.now(); MD.evaluate(mesh, MD.cleanMods([{ type: 'relief', params: { size: 0.002, mask, maskFade: fade } }]), { refs: new Map([[0, { mask: data }]]) }); return Math.round(performance.now() - t0); };
    let tris = 0; for (let f = 0; f < mesh.nf; f++) tris += mesh.faceSize(f) - 2;
    return { tris, mask: T.n, none: run(0, ''), hard: run(0, 'd1'), fade: run(0.003, 'd1') };
  });
  ok(t.hard < 10000 && t.fade < 10000, `7. time in the page: ${t.tris} triangles, mask of ${t.mask}: no mask ${t.none} ms, masked ${t.hard} ms, with a 3 mm fade ${t.fade} ms`);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  fail++;
  console.log('  FAIL stopped: ' + e.message);
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
