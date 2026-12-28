#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-relief-roof.mjs — MW.1699, Relief's Roof tiles and the lay Down the slope, on https://getcadcraft.com/lab/modelcraft:
 * a gable roof (two slabs at 30°, ridge along red) as a mesh, the pattern picked in the panel, subdivided, measured on both slopes,
 * the lay set back, another pattern Down the slope, the file round trip and Undo.
 *   node tools/modelcraft-test/browser-relief-roof.mjs      (on the lab server)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1699/shots'); fs.mkdirSync(OUT, { recursive: true });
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
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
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
  const roof = await page.evaluate(async () => {
    const MM = await window.__mod('mesh.js'), mc = window.modelcraft;
    mc.model.units = 'mm';
    const len = 0.04, w = 0.05, t = 0.002, a = Math.PI / 6, c = Math.cos(a), sn = Math.sin(a), zr = len * sn, yr = len * c;
    const pts = [], faces = [];
    for (const side of [1, -1]) {
      const b = pts.length, nn = [0, -sn * t, c * t], top = [[-w / 2, -yr, 0], [w / 2, -yr, 0], [w / 2, 0, zr], [-w / 2, 0, zr]];
      for (const p of [...top.map((q) => [q[0] - nn[0], q[1] - nn[1], q[2] - nn[2]]), ...top]) pts.push([side * p[0], side * p[1], p[2]]);
      faces.push(...[[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((f) => f.map((i) => i + b)));
    }
    const mesh = MM.Mesh.fromLists(pts, faces);
    for (let h = 0; h < mesh.nh; h++) mesh.hFl[h] |= 8;
    const out = mc.model.change('make', (mm) => {
      for (const id of [...mm.root.insts.keys()]) mm.root.insts.delete(id);
      const d = mm.newMeshDef(mesh, 'Roof');
      return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) };
    });
    mc.host.changed();
    mc.host.setSel([{ t: 'i', id: out.inst }]);
    return out;
  });
  const board = roof;
  await page.waitForTimeout(500);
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
  // the shaped mesh is made in a worker: wait for it (more than the slabs' 12 faces), then for it to stop changing
  const settle = async () => { let last = null, same = 0; for (let i = 0; i < 120; i++) { await page.waitForTimeout(700); const s = await state(); same = last && last.hash === s.hash && s.faces > 1000 ? same + 1 : 0; last = s; if (same >= 3) return s; } return last; };
  const shot = async (n) => { await page.screenshot({ path: path.join(OUT, n + '.png') }); };
  const reselect = async () => { await page.evaluate((i) => window.modelcraft.host.setSel([{ t: 'i', id: i }]), board.inst); await page.waitForTimeout(500); };


  // the height (0…1 of the depth) along one column of the top face of the slope on side 1 (towards −green) or −1
  const slopes = () => page.evaluate(async (id) => {
    const MD = await window.__mod('mesh/modifiers.js'), d = window.modelcraft.model.def(id), s = d.shown;
    const base = MD.evaluate(d.mesh, d.mods.filter((m) => m.type !== 'relief')).mesh, p = d.mods.find((m) => m.type === 'relief').params;
    const a = Math.PI / 6, len = 0.04, out = {};
    for (const side of [1, -1]) {
      const nrm = [0, -side * Math.sin(a), Math.cos(a)], dn = [0, -side * Math.cos(a), -Math.sin(a)], plane = len * Math.cos(a) * Math.sin(a);
      let col = Infinity; for (let v = 0; v < base.nv; v++) if (Math.abs(base.P[v * 3] - 0.0031) < Math.abs(col - 0.0031)) col = base.P[v * 3];
      const pr = [];
      for (let v = 0; v < base.nv; v++) {
        const q = [base.P[v * 3], base.P[v * 3 + 1], base.P[v * 3 + 2]];
        if (Math.abs(q[0] - col) > 1e-9 || Math.abs(q[0] * nrm[0] + q[1] * nrm[1] + q[2] * nrm[2] - plane) > 1e-9 || -side * q[1] < 0.0035 || q[2] < -1e-9) continue;
        pr.push([q[0] * dn[0] + q[1] * dn[1] + q[2] * dn[2], ((s.P[v * 3] - q[0]) * nrm[0] + (s.P[v * 3 + 1] - q[1]) * nrm[1] + (s.P[v * 3 + 2] - q[2]) * nrm[2]) / p.depth]);
      }
      pr.sort((m, n) => m[0] - n[0]);
      const steps = [];
      for (let i = 1; i < pr.length; i++) if (pr[i][1] < pr[i - 1][1] - 1e-4) { let j = i; while (j + 1 < pr.length && pr[j + 1][1] < pr[j][1] - 1e-4) j++; if (pr[i - 1][1] - pr[j][1] > 0.15) steps.push([pr[i - 1][0], pr[j][0] - pr[i - 1][0]]); i = j; }
      let up = 0, down = 0; for (let i = 1; i < pr.length; i++) { const e = pr[i][1] - pr[i - 1][1]; if (e > 1e-4) up++; else if (e < -1e-4) down++; }
      out[side] = { n: pr.length, up, down, courses: steps.slice(1).map((x, i) => (x[0] - steps[i][0]) * 1000), lap: Math.max(0, ...steps.map((x) => x[1])) * 1000, eave: pr.length ? pr[pr.length - 1][1] - Math.max(...pr.map((x) => x[1])) : -1, fromEave: steps.length ? (pr[pr.length - 1][0] - steps[steps.length - 1][0]) * 1000 : 0 };
    }
    return out;
  }, board.def);

  await page.selectOption('[data-mod-add]', 'relief'); await page.waitForTimeout(500);
  const names = await page.$$eval('#mc-mod-0-pattern option', (o) => o.map((x) => x.value + '=' + x.textContent));
  const lays = await page.$$eval('#mc-mod-0-lay option', (o) => o.map((x) => x.value + '=' + x.textContent));
  ok(names.includes('rooftiles=Roof tiles') && lays.includes('slope=Down the slope'), '1. Pattern lists Roof tiles, Lay lists Down the slope: ' + names.join(', ') + ' | ' + lays.join(', '));
  ok((await page.$eval('#mc-mod-0-lay', (e) => e.value)) === 'box', '1. a new Relief starts From three sides');
  await pick(0, 'pattern', 'rooftiles');
  await page.waitForSelector('[data-relief-preview="rooftiles"]', { timeout: 60000 }).catch(async () => console.log('  debug ' + JSON.stringify(await page.evaluate((id) => ({ mods: window.modelcraft.model.def(id).mods, sel: window.modelcraft.host.sel.length, pattern: document.querySelector('#mc-mod-0-pattern')?.value }), board.def))));
  ok((await page.$eval('#mc-mod-0-lay', (e) => e.value)) === 'slope', '1. choosing Roof tiles switches the lay to Down the slope');
  ok(!(await page.$('#mc-mod-0-sharp')) && !(await page.$('#mc-mod-0-seed')), '1. no Sharpness and no Seed for Roof tiles');
  const px = await page.$eval('[data-relief-preview="rooftiles"]', (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return [lo, hi]; });
  ok(px[1] - px[0] > 100, '1. the preview shows light and dark: ' + px.join('…'));
  await page.locator('[data-relief-preview]').screenshot({ path: path.join(OUT, '00-preview.png') });
  await field(0, 'size', '8mm'); await field(0, 'depth', '1mm');
  ok(!!(await page.$('[data-relief-coarse]')), '2. the plain slabs are too coarse and say so');
  await page.click('[data-relief-subdivide]');
  let s = await settle(); await reselect();
  ok(s.mods.length === 2 && s.closed && !(await page.$('[data-relief-coarse]')), `2. after Add Subdivision above: closed, not coarse, ${s.faces} faces`);
  const m = await slopes();
  for (const side of [1, -1]) {
    const q = m[side], mean = q.courses.reduce((a, b) => a + b, 0) / q.courses.length;
    ok(q.courses.length >= 2 && Math.abs(mean / 11.2 - 1) < 0.02 && q.up > 3 * q.down, `2. slope ${side}: rises toward the eave and steps down, course ${mean.toFixed(2)} mm (1.4 × 8 = 11.2): ${q.courses.map((x) => x.toFixed(2))}`);
    ok(q.lap > 0 && q.lap <= 11.2 / 5 && q.eave > -0.06 && Math.abs(q.fromEave - 11.2) < 0.8, `2. slope ${side}: step ${q.lap.toFixed(2)} mm; a lap edge on the eave (the eave stands at the column's highest; lowest course ${q.fromEave.toFixed(2)} mm)`);
  }
  const look = async (name, view) => {
    await page.evaluate(([id, view]) => { const mc = window.modelcraft; mc.host.setSel([]); const b = mc.model.def(id).shown.bounds(); mc.cam.standard(view, b); mc.view.builtFor = null; mc.view.invalidate(); }, [board.def, view]);
    await page.waitForTimeout(2500); await shot(name); await reselect();
  };
  await look('01-roof-top', 'top'); await look('02-roof-iso', 'iso'); await look('03-roof-front', 'front');
  const h1 = s.hash;
  await pick(1, 'lay', 'box'); s = await settle();
  ok(s.mods[1].lay === 'box' && s.hash !== h1 && s.closed, '3. the lay can be set back to From three sides and stays');
  await pick(1, 'lay', 'slope'); s = await settle(); ok(s.hash === h1, '3. Down the slope again: the same shape');
  await field(1, 'depth', '-1mm'); s = await settle(); ok(s.closed, '3. depth in: closed'); await field(1, 'depth', '1mm'); await settle();
  await pick(1, 'pattern', 'bricks'); s = await settle();
  ok(s.mods[1].lay === 'slope' && s.closed && s.hash !== h1 && !!(await page.$('#mc-mod-1-sharp')), '4. Bricks works Down the slope, Sharpness is back');
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(800); await reselect(); s = await settle();
  ok(s.mods[1].pattern === 'rooftiles' && s.hash === h1, '4. Undo gives the roof tiles back');
  const round = await page.evaluate(async (id) => {
    const MD = await window.__mod('mesh/modifiers.js'), MDL = await window.__mod('model.js'), now = window.modelcraft.model;
    MDL.setMeshHooks({ clean: MD.cleanMods });
    const back = new MDL.Model(); back.load(JSON.parse(JSON.stringify(now.toJSON())));
    const d = [...back.defs.values()].find((x) => x.mods?.length), p = d.mods[1].params;
    return { pattern: p.pattern, lay: p.lay, same: JSON.stringify(d.mods) === JSON.stringify(now.def(id).mods) };
  }, board.def);
  ok(round.pattern === 'rooftiles' && round.lay === 'slope' && round.same, '5. saved and opened: the same settings ' + JSON.stringify(round));
  const real = problems.filter((x) => !/status of 429|\/lab\/host\.json/.test(x));   // the rate limit while other runs hit the server, and the lab's missing host file: not this page's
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
