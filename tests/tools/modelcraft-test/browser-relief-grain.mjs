#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-relief-grain.mjs — MW.1158, Relief's wood grain and the pattern as a part of its own, on https://getcadcraft.com/lab/modelcraft: a knurled
 *
 * a box 80 x 40 x 10 mm as a mesh: Wood grain (size 20 mm, depth 0.4 mm, Seed, Angle, Sharp, depth in, ball lay), the pattern as a
 * part of its own (tick, color, grey when sunk in), Apply into two objects with one undo step, the print check and Save as 3MF.
 *   tools/gpu-remote/run.sh --session mw1158 --lab -- tools/modelcraft-test/browser-relief-grain.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1158/shots'); fs.mkdirSync(OUT, { recursive: true });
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

  await ctx.addInitScript(() => { window.__mod = (name) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; const hit = Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/' + name)); return import(hit ? hit[1] : '/assets/apps/modelcraft/dev/' + name); }; });
  await page.close();
  page = await open();
  const board = await page.evaluate(async () => {
    const MM = await window.__mod('mesh.js'), mc = window.modelcraft;
    mc.model.units = 'mm';
    const [x, y, z] = [0.08, 0.04, 0.01];
    const mesh = MM.Mesh.fromLists([[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]], [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    for (let h = 0; h < mesh.nh; h++) mesh.hFl[h] |= 8;
    const out = mc.model.change('make', (mm) => {
      for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
      const d = mm.newMeshDef(mesh, 'Board');
      return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
    });
    mc.host.changed();
    mc.host.setSel([{ t: 'i', id: out.inst }]);
    return out;
  });
  await page.waitForTimeout(400);
  const field = async (i, k, v) => { await page.fill(`#mc-mod-${i}-${k}`, String(v)); await page.press(`#mc-mod-${i}-${k}`, 'Enter'); await page.waitForTimeout(400); };
  const pick = async (i, k, v) => { await page.selectOption(`#mc-mod-${i}-${k}`, v); await page.waitForTimeout(400); };
  const state = () => page.evaluate((id) => {
    const d = window.modelcraft.model.def(id), s = d.shown, I = s.info();
    let h = 0x811c9dc5; const u = new Uint8Array(s.P.buffer, s.P.byteOffset, s.nv * 24);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
    let colored = 0;
    for (let f = 0; f < s.nf; f++) if (!s.faceDead(f) && s.facePaint(f) === '#8a5a2b') colored++;
    let maxz = 0; for (let v = 0; v < s.nv; v++) if (!s.vertDead(v) && s.P[v * 3 + 2] > maxz) maxz = s.P[v * 3 + 2];
    return { hash: h + ':' + s.faceCount, faces: s.faceCount, closed: I.closed, colored, maxz: maxz * 1000, mods: d.mods.map((m) => ({ type: m.type, on: m.on, ...m.params })), undo: window.modelcraft.model.undoStack.length };
  }, board.def);
  const settle = async () => { let last = null, same = 0; for (let i = 0; i < 60; i++) { await page.waitForTimeout(700); const s = await state(); same = last && last.hash === s.hash ? same + 1 : 0; last = s; if (same >= 2) return s; } return last; };
  const shot = async (n) => { await page.screenshot({ path: path.join(OUT, n + '.png') }); };
  const reselect = async () => { await page.evaluate((i) => window.modelcraft.host.setSel([{ t: 'i', id: i }]), board.inst); await page.waitForTimeout(500); };
  const look = async (name) => {
    await page.evaluate((id) => { const mc = window.modelcraft; mc.host.setSel([]); const b = mc.model.def(id).shown.bounds(); mc.cam.standard('top', b); mc.view.builtFor = null; mc.view.invalidate(); }, board.def);
    await page.waitForTimeout(1500); await shot(name);
    await reselect();
  };

  // 1. the pattern list names Wood grain after Bricks; size 20 mm, depth 0.4 mm, subdivide
  await page.selectOption('[data-mod-add]', 'relief'); await page.waitForTimeout(500);
  const opts = await page.$$eval('#mc-mod-0-pattern option', (o) => o.map((x) => x.value + '=' + x.textContent));
  ok(opts.indexOf('woodgrain=Wood grain') > opts.findIndex((x) => x.startsWith('bricks=')) && opts.some((x) => x.startsWith('picture')), '1. Pattern lists Wood grain after Bricks: ' + opts.join(', '));
  await pick(0, 'pattern', 'woodgrain');
  await field(0, 'size', '20mm'); await field(0, 'depth', '0.4mm');
  ok(!!(await page.$('#mc-mod-0-seed')), '1. Seed is shown for Wood grain');
  ok(!!(await page.$('[data-relief-coarse]')), '1. a 6-face box is too coarse and says so');
  await page.click('[data-relief-subdivide]');
  let s = await settle(); await reselect();
  ok(s.mods.length === 2 && s.closed && s.maxz > 10.2 && s.maxz <= 10.4001, `1. grain on the top: closed, top at ${s.maxz.toFixed(3)} mm, ${s.faces} faces`);
  const preview = await page.$eval('[data-relief-preview]', (e) => e.dataset.reliefPreview);
  ok(preview === 'woodgrain', '1. the preview square shows the same pattern');
  const px = await page.$eval('[data-relief-preview]', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return [lo, hi]; });
  ok(px[1] - px[0] > 60, '1. the preview has light and dark: ' + px.join('…'));
  await look('01-grain-top');
  const seed1 = s.hash;
  await field(1, 'seed', '9'); s = await settle();
  ok(s.hash !== seed1, '1. another Seed gives another board');
  await field(1, 'seed', '1'); s = await settle();
  ok(s.hash === seed1, '1. the same seed gives the same shape again');
  await field(1, 'angle', '30'); s = await settle();
  ok(s.hash !== seed1, '1. Angle turns the grain');
  await field(1, 'angle', '0'); s = await settle();
  // 6. sharp, depth in, the other lays
  await field(1, 'sharp', '0.7'); s = await settle(); ok(s.closed && s.hash !== seed1, '6. Sharp works with the grain'); await field(1, 'sharp', '0'); await settle();
  await field(1, 'depth', '-0.4mm'); s = await settle(); ok(s.closed && s.maxz <= 10.0001, '6. depth in: closed, nothing above the top (' + s.maxz.toFixed(3) + ')');
  const dis = await page.$eval('#mc-mod-1-part', (e) => ({ d: e.disabled, t: e.title }));
  ok(dis.d && dis.t.length > 10, '3. with the depth in the part tick is grey with a title: ' + dis.t);
  await field(1, 'depth', '0.4mm'); await settle();
  await pick(1, 'lay', 'ball'); s = await settle(); ok(s.closed, '6. Lay ball works with the grain'); await pick(1, 'lay', 'box'); s = await settle();
  ok(s.hash === seed1, '6. back on the box lay: the same shape');

  // 3. the pattern as its own part
  ok(!(await page.$('#mc-mod-1-partColor')) && !(await page.$('#mc-mod-1-part-color')) && !(await page.$eval('#mc-mod-1-part', (e) => e.checked)), '3. the tick is off by default and no color box shows');
  await page.check('#mc-mod-1-part'); await page.waitForTimeout(500);
  const colorSel = (await page.$('#mc-mod-1-partColor')) ? '#mc-mod-1-partColor' : '#mc-mod-1-part-color';
  ok(!!(await page.$(colorSel)), '3. the color box shows with the tick');
  s = await settle();
  ok(s.colored > 500 && s.closed, `3. the part is in the shown mesh in its color: ${s.colored} faces`);
  const stays = await page.evaluate((id) => { const d = window.modelcraft.model.def(id), s = d.shown, o = d.mesh; let same = true; const lim = o.nv * 3; for (let i = 0; i < lim; i++) if (s.P[i] !== o.P[i]) { same = false; break; } return same && s.nv > o.nv; }, board.def);
  ok(stays, '3. the body\'s own points are where they were; the part adds points');
  await look('02-grain-part');
  const setColor = async (c) => { await page.evaluate(([sel, c]) => { const e = document.querySelector(sel); e.value = c; e.dispatchEvent(new Event('change', { bubbles: true })); }, [colorSel, c]); return settle(); };
  s = await setColor('#2255cc');
  ok(s.mods[1].partColor === '#2255cc', '3. the color box changes the part color');
  s = await setColor('#8a5a2b');

  // 4. Apply: two ordinary meshes
  const before = await page.evaluate(() => ({ undo: window.modelcraft.model.undoStack.length }));
  await page.click('[data-mod-apply="1"]'); await page.waitForTimeout(2500);
  const ap = await page.evaluate((b) => {
    const mc = window.modelcraft, m = mc.model, list = [...m.root.insts.entries()].map(([k, i]) => { const d = m.def(i.def); let paint = false; for (let f = 0; f < d.mesh.nf; f++) if (!d.mesh.faceDead(f) && d.mesh.facePaint(f)) paint = true; return { k, name: d.name, mods: d.mods.length, faces: d.mesh?.faceCount, closed: d.mesh?.info().closed, color: i.color || null, x: i.m[12], hasPaint: paint }; });
    return { list, undo: m.undoStack.length - b.undo, sel: mc.host.sel.length };
  }, before);
  const body = ap.list.find((x) => x.name === 'Board'), part = ap.list.find((x) => x.name !== 'Board');
  ok(ap.list.length === 2 && body && part, '4. two objects after Apply: ' + ap.list.map((x) => x.name).join(' | '));
  ok(part && /Board/.test(part.name) && /Wood grain/.test(part.name), '4. the part is named after the body and the pattern: ' + part?.name);
  ok(part && part.color === '#8a5a2b' && part.closed && part.mods === 0 && body.mods === 0, '4. the part has its color and is closed; no modifiers left');
  ok(body && body.faces > 6000 && body.closed && !body.hasPaint && ap.sel === 2 && part.x > body.x + 0.05, `4. the body is a closed mesh of ${body?.faces} faces, both selected, part moved ${((part?.x - body?.x) * 1000).toFixed(1)} mm aside`);
  ok(ap.undo === 1, '4. Apply is one undo step');
  await page.waitForTimeout(500); await shot('03-applied');
  // the 3MF has two parts, the second with its color
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const chk = await page.evaluate(() => { const d = document.querySelector('dialog.mc-dialog'); return { ok: d.querySelector('[data-print-ok]').dataset.printOk, problems: [...d.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent) }; });
  ok(chk.ok === '1' && !chk.problems.length, '4. the print check finds nothing to fix ' + chk.problems.join('; '));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f3 = path.join(OUT, 'grain.3mf'); await dl.saveAs(f3);
  const raw = fs.readFileSync(f3).toString('latin1');
  const objs = (raw.match(/<object /g) || []).length;
  ok(objs >= 2 && /8a5a2b/i.test(raw), `4. the 3MF has ${objs} objects and the part's color 8a5a2b (${(raw.match(/8a5a2b/gi) || []).length} times)`);
  await page.evaluate(() => { for (const d of document.querySelectorAll('dialog.mc-dialog[open]')) d.close(); document.activeElement?.blur(); }); await page.waitForTimeout(400);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(1800);
  const un = await page.evaluate((id) => { const m = window.modelcraft.model; return { n: m.root.insts.size, mods: m.def(id).mods.map((x) => x.type), part: m.def(id).mods[1]?.params.part, undo: m.undoStack.length }; }, board.def);
  ok(un.n === 1 && un.mods.join() === 'subsurf,relief' && un.part === true, '4. one Ctrl+Z: one object and the modifier back, tick on: ' + JSON.stringify(un));

  // 5. an old file takes the defaults; the new settings survive the file round trip
  const round = await page.evaluate(async (id) => {
    const MD = await window.__mod('mesh/modifiers.js');
    const oldFile = MD.cleanMods([{ type: 'relief', on: true, view: true, render: true, params: { pattern: 'bricks', size: 0.01, depth: 0.001 } }]);
    const now = MD.cleanMods(window.modelcraft.model.def(id).mods);
    const back = MD.cleanMods(JSON.parse(JSON.stringify(now)));
    const old2 = MD.cleanMods([{ type: 'relief', on: true, view: true, render: true, params: { pattern: 'woodgrain', size: 0.02, depth: 0.0004, part: true, partColor: '#112233' } }]);
    return { oldPart: oldFile[0].params.part, oldColor: oldFile[0].params.partColor, rt: JSON.stringify(now) === JSON.stringify(back), keep: old2[0].params.part && old2[0].params.partColor === '#112233' };
  }, board.def);
  ok(round.oldPart === false && round.oldColor === '#8a5a2b' && round.rt && round.keep, '5. an old file takes the defaults; the new settings survive the file round trip');
  const real = problems.filter((x) => !/status of 429/.test(x));   // 429: the lab server's rate limit while other runs hit it, not the page
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.join(' | ') : ''));
} catch (e) {
  fail++;
  console.log('  FAIL stopped: ' + e.message);
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
