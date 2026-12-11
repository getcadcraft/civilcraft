#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-vase.mjs — Vase and pot (0.13 MW.101), headless Chromium at /lab/modelcraft:
 *   1  Belly, round, hollow, wall 2, floor 2: one group, Print check ready, 120 high and 90 wide
 *   2  polygon 8 below, round on top, twist 90: closed
 *   3  ribs 24 depth 2: thinnest wall not under wall − 0.1
 *   4  drain holes 3 × 8: three holes seen from above (rays), closed
 *   5  foot 5 + saucer: second group, the typed gap all round
 *   6  lid on: third group, lip gap; star vase has a star lip
 *   7  solid: one closed solid, no holes and no lid offered
 *   8  drawn profile with a waist; a point dragged to radius 0 is held and said
 *   9  STL and 3MF read back; one undo removes every group
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-picture-solid.mjs [--out <dir>] [--keep-admin]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/vase')));
const KEEP_ADMIN = process.argv.includes('--keep-admin');
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const py = path.join(REPO, 'tools/modelcraft-test/venv/bin/python');
const readBack = (f) => { try { return JSON.parse(execFileSync(py, [path.join(REPO, 'tools/modelcraft-test/print_check.py'), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (err) { return { error: String(err.stderr || err.message).slice(-300) }; } };

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}

const DLG = 'dialog[data-dialog="vase"]';
const problems = [];
let page;
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-v-field="${k}"]`;
    const kind = await page.evaluate((s) => { const e = document.querySelector(s); return e.tagName === 'SELECT' ? 'select' : e.type; }, sel);
    if (kind === 'checkbox') { await page.setChecked(sel, !!v); await page.waitForTimeout(250); }
    else if (kind === 'select') { await page.selectOption(sel, v); await page.waitForTimeout(300); }
    else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  }
  await page.waitForTimeout(500);
  await page.waitForFunction(() => document.querySelector('[data-v-line]')?.textContent || document.querySelector('[data-v-err]')?.textContent, null, { timeout: 30000 });
};
const open = async (set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.vase'));
  await page.waitForSelector(DLG + '[open]');
  const all = { body: 'belly', height: 120, width: 90, footW: 60, mouthW: 70, section: 'round', top: 'same', twist: 0, pattern: 'none', wall: 'hollow', wallT: 2, floor: 2, holes: 0, holeMid: false, circle: '', start: 0, foot: false, saucer: false, lid: false, ...set };
  if (all.wall === 'solid') for (const k of ['wallT', 'floor', 'holes', 'holeMid', 'circle', 'start', 'lid']) delete all[k];
  if (all.body === 'drawn') delete all.mouthW, delete all.footW;
  await setAll(all);
};
const make = async () => { await page.click('[data-v-apply]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="vase"]'), null, { timeout: 180000 }); await page.waitForTimeout(400); };
const cancel = async () => { await page.click(DLG + ' button[data-key="cancel"]'); await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="vase"]')); };
// every placed solid: triangles in mm, closedness, volume
const measure = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model, ids = [...m.root.insts.keys()], out = [];
  for (const iid of ids) {
    const inst = m.root.insts.get(iid), d = m.def(inst.def);
    let tris;
    if (d.mesh) { tris = []; const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
    else tris = PS.placementTris(m, m.root, iid);
    tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
    const e = new Map(); let vol = 0;
    const key = (p) => p.map((v) => Math.round(v * 1e3)).join(',');
    for (const [a, b, c] of tris) { vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); } }
    let bad = 0; for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    const P = tris.flat(), lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
    // vertices at a height: their distances from the axis (min, max)
    const cx = (lo[0] + hi[0]) / 2;
    const atZ = (z) => { const r = P.filter((p) => Math.abs(p[2] - z) < 1e-3).map((p) => Math.hypot(p[0] - cx, p[1])); return r.length ? [Math.min(...r), Math.max(...r)] : null; };
    // rays straight down through (x, y): how many triangles are crossed
    const hits = (x, y) => { let n = 0; for (const [a, b, c] of tris) { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-12) continue; const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d, l3 = 1 - l1 - l2; if (l1 >= 0 && l2 >= 0 && l3 >= 0) n++; } return n; };
    out.push({ name: d.name, kind: d.mesh ? 'mesh' : 'group', tris: tris.length, bad, vol, w: hi[0] - lo[0], dp: hi[1] - lo[1], h: hi[2] - lo[2], z0: lo[2], z1: hi[2], x0: lo[0], x1: hi[0], atZ: Object.fromEntries([lo[2], hi[2], 2, 7, 9, 11, 125, 127, 128].map((z) => [z, atZ(z)])), holeCount: null, hits: (pts) => pts.map(([x, y]) => hits(x, y)) });
  }
  const res = out.map((o) => ({ ...o, hits: undefined }));
  // three holes: sample the floor disk of the first solid with straight-down rays, cluster the open spots
  const first = out[0]; let open = [];
  if (window.__holeProbe) { const R = typeof window.__holeProbe === 'number' ? window.__holeProbe : 28, st = R > 40 ? 1 : 1.5; for (let x = -R; x <= R; x += st) for (let y = -R; y <= R; y += st) if (Math.hypot(x, y) < R && first.hits([[x, y]])[0] === 0) open.push([x, y]); }
  const cl = []; const seen = new Set(); for (const p of open) { if (seen.has(p)) continue; const q = [p]; seen.add(p); for (let i = 0; i < q.length; i++) for (const r of open) if (!seen.has(r) && Math.hypot(q[i][0] - r[0], q[i][1] - r[1]) < 2.2) { seen.add(r); q.push(r); } cl.push([q.reduce((a, b) => a + b[0], 0) / q.length, q.reduce((a, b) => a + b[1], 0) / q.length, q.length]); }
  res[0].holeSpots = cl.length; res[0].holeAt = cl.map((c) => [+c[0].toFixed(1), +c[1].toFixed(1)]);
  return { n: ids.length, solids: res, undo: m.undoStack.length };
});
const probeHoles = async (R = true) => { await page.evaluate((r) => { window.__holeProbe = r; }, R); const r = await measure(); await page.evaluate(() => { window.__holeProbe = false; }); return r; };
const printCheck = async (tag, download) => {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 });
  const d = await page.evaluate(() => { const x = document.querySelector('dialog.mc-dialog'); return { ok: x.querySelector('[data-print-ok]').dataset.printOk, text: x.textContent.slice(0, 400), problems: [...x.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent) }; });
  ok(d.ok === '1' && !d.problems.length, tag + ': Print check says ready, no problems', d.problems.join(' | ') + ' ' + d.text.slice(0, 160));
  const files = {};
  if (download) for (const k of ['3mf', 'stl']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`dialog.mc-dialog button[data-key="${k}"]`)]);
    const f = path.join(OUT, `vase.${k}`); await dl.saveAs(f); files[k] = readBack(f);
    if (k === '3mf') { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 }); }
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  return files;
};
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
const sel = (i) => (r) => r.solids[i];

try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.vase.v1'); });

  console.log('== 1: belly, round, hollow');
  await open();
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  console.log('     ' + await page.textContent('[data-v-line]'));
  ok(await page.evaluate(() => { const c = document.querySelector('[data-v-preview]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; }) > 3000, 'the grey preview is drawn');
  await make();
  let m = await measure(), v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.vol > 0, `one group placed (${v.kind}, ${v.tris} triangles), closed, volume ${v.vol.toFixed(0)} mm³`);
  ok(Math.abs(v.h - 120) < 0.1 && Math.abs(v.w - 90) < 0.1 && Math.abs(v.dp - 90) < 0.1, `size ${v.w.toFixed(2)} × ${v.dp.toFixed(2)} × ${v.h.toFixed(2)}: 120 high, 90 wide within 0.1 mm`);
  await printCheck('belly', false);
  await clearAll();

  console.log('== 2: polygon 8 below, round on top, twist 90');
  await open({ section: 'polygon', sides: 8, top: 'round', twist: 90 });
  console.log('     ' + await page.textContent('[data-v-line]'));
  await page.screenshot({ path: path.join(OUT, '02-twist.png') });
  await make(); m = await measure();
  ok(m.n === 1 && m.solids[0].bad === 0 && m.solids[0].vol > 0, 'twisted and blended vase is closed (' + m.solids[0].tris + ' triangles)');
  await printCheck('twist', false);
  await clearAll();

  console.log('== 3: ribs 24 at depth 2');
  await open({ pattern: 'ribs', patCount: 24, patDepth: 2 });
  const line3 = await page.textContent('[data-v-line]'); console.log('     ' + line3);
  const th = Number(/Thinnest wall ([\d.]+)/.exec(line3)?.[1]);
  ok(th >= 1.9, 'the stats line gives the thinnest wall, ' + th + ' mm, not under wall − 0.1');
  await cancel();

  console.log('== 4: drain holes 3 × 8 mm');
  await open({ holes: 3, holeDia: 8 });
  await make(); m = await probeHoles(); v = m.solids[0];
  ok(v.holeSpots === 3, 'three holes seen from above through the floor: ' + JSON.stringify(v.holeAt));
  ok(v.bad === 0 && v.vol > 0, 'with holes: closed, ' + v.tris + ' triangles');
  await printCheck('holes', false);
  await clearAll();

  console.log('== 4b: middle hole 12 mm + 6 × 6 mm on a 70 mm circle (MW.471), pot 150 wide');
  const pot = { width: 150, footW: 120, mouthW: 140, holes: 6, holeDia: 6, holeMid: true, midDia: 12, circle: 70, start: 0 };
  await open(pot);
  console.log('     ' + await page.textContent('[data-v-line]'));
  await make(); m = await probeHoles(55); v = m.solids[0];
  const rad = (c) => Math.round(Math.hypot(c[0], c[1]));
  ok(v.holeSpots === 7 && v.holeAt.filter((c) => rad(c) === 0).length === 1 && v.holeAt.filter((c) => Math.abs(Math.hypot(c[0], c[1]) - 35) < 1.2).length === 6, 'seven holes, six at 35 mm from the centre: ' + JSON.stringify(v.holeAt));
  const angs0 = v.holeAt.filter((c) => rad(c) > 0).map((c) => Math.round(((Math.atan2(c[1], c[0]) * 180) / Math.PI + 360) % 360 / 5) * 5 % 360).sort((a, b) => a - b);
  ok(angs0.join() === '0,60,120,180,240,300', 'start 0: ring at 0,60,...: ' + angs0);
  await clearAll();

  console.log('== 4c: start angle 30');
  await open({ ...pot, start: 30 });
  await make(); m = await probeHoles(55); v = m.solids[0];
  const angs1 = v.holeAt.filter((c) => rad(c) > 0).map((c) => Math.round(((Math.atan2(c[1], c[0]) * 180) / Math.PI + 360) % 360 / 5) * 5 % 360).sort((a, b) => a - b);
  ok(v.holeSpots === 7 && angs1.join() === '30,90,150,210,270,330', 'start 30: ring turned by 30°: ' + angs1);
  await clearAll();

  console.log('== 4d: 25 holes of 10 mm on a 40 mm circle: fewer, and the line says why');
  await open({ width: 150, footW: 120, mouthW: 140, holeMid: false, holes: 25, holeDia: 10, circle: 40, start: 0 });
  const line4d = await page.textContent('[data-v-line]'); console.log('     ' + line4d);
  ok(/holes made: \d+ left out \(.*run into/.test(line4d), 'the line names how many were left out and why');
  await make(); m = await probeHoles(55); v = m.solids[0];
  ok(v.bad === 0 && v.vol > 0 && v.holeSpots > 1 && v.holeSpots < 25, 'made with fewer holes (' + v.holeSpots + '), closed');
  await clearAll();

  console.log('== 5: foot 5 and saucer');
  await open({ foot: true, footH: 5, inset: 3, saucer: true, sGap: 3, sRim: 12 });
  console.log('     ' + await page.textContent('[data-v-line]'));
  await make(); m = await measure();
  ok(m.n === 2, 'a second group: ' + m.solids.map((s) => s.name).join(', '));
  const [va, sa] = m.solids;
  const rVase = va.atZ[7.0 + 0] ? null : null;
  // body's first ring sits at z = saucer floor (2) + foot (5) = 7; the saucer's inner floor ring is the only ring at z = 2
  const bodyRing = await page.evaluate(() => 0);
  ok(va.bad === 0 && sa.bad === 0 && sa.vol > 0, 'vase and saucer both closed');
  ok(va.atZ[7] && sa.atZ[2], 'rings found at the foot top (z 7) and the saucer floor (z 2)');
  const gap = sa.atZ[2][0] - va.atZ[7][1];
  ok(Math.abs(gap - 3) < 0.05, 'gap all round between the foot and the saucer floor: ' + gap.toFixed(3) + ' mm (typed 3), measured at the foot top ring and the saucer floor ring');
  await page.screenshot({ path: path.join(OUT, '05-saucer.png') });
  await printCheck('vase and saucer', false);
  await clearAll();

  console.log('== 6: lid on, round and star');
  await open({ lid: true, lGap: 0.4, lLip: 8 });
  await make(); m = await measure();
  ok(m.n === 2, 'a second group, the lid: ' + m.solids.map((s) => s.name).join(', '));
  let [vb, lid] = m.solids;
  const mouthIn = vb.atZ[vb.z1] ? vb.atZ[vb.z1][0] : null, lipR = lid.atZ[lid.z0];
  ok(lid.bad === 0 && Math.abs(mouthIn - lipR[1] - 0.4) < 0.05, `the lip is 0.4 smaller than the inner mouth: ${mouthIn.toFixed(3)} vs ${lipR[1].toFixed(3)}`);
  ok(lid.x0 > vb.x1, 'the lid is beside the vase, not on it');
  await clearAll();
  await open({ section: 'star', top: 'same', lid: true, lGap: 0.4, lLip: 8 });
  await make(); m = await measure(); [vb, lid] = m.solids;
  const lr = lid.atZ[lid.z0];
  ok(lid.bad === 0 && lr[1] - lr[0] > 3, `star vase: the lip is a star (radius ${lr[0].toFixed(1)} to ${lr[1].toFixed(1)})`);
  await page.screenshot({ path: path.join(OUT, '06-star-lid.png') });
  await clearAll();

  console.log('== 7: solid');
  await open({ wall: 'solid' });
  ok(await page.evaluate(() => ['holes', 'lid', 'wallT'].every((k) => document.querySelector(`[data-v-row="${k}"]`).hidden)), 'no holes, wall or lid offered for a solid');
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.vol > 3e5, 'one closed solid, volume ' + v.vol.toFixed(0) + ' mm³');
  await printCheck('solid', false);
  await clearAll();

  console.log('== 8: drawn profile with a waist');
  await open({ body: 'drawn' });
  const box = await page.evaluate(() => { const b = document.querySelector('[data-v-draw]').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  const at = (r, f) => [box.x + (12 + r * (180 - 24)) * box.w / 180, box.y + (200 - 12 - f * (200 - 24)) * box.h / 200];
  await page.evaluate(() => document.querySelector('[data-v-draw]').scrollIntoView({ block: 'center' }));
  const box2 = await page.evaluate(() => { const b = document.querySelector('[data-v-draw]').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  Object.assign(box, box2);
  // the middle point (0.75, 0.8) pulled in to make a waist
  let [px, py] = at(0.8, 0.75); await page.mouse.move(px, py); await page.mouse.down(); [px, py] = at(0.3, 0.75); await page.mouse.move(px, py, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '08-drawn.png') });
  console.log('     ' + await page.textContent('[data-v-line]'));
  await make(); m = await measure(); v = m.solids[0];
  const rz = (z) => v.atZ[z];
  ok(v.bad === 0 && Math.abs(v.w - 90) < 0.2, `drawn profile placed, closed, ${v.w.toFixed(2)} wide`);
  await clearAll();
  await open({ body: 'drawn' });
  await page.evaluate(() => document.querySelector('[data-v-draw]').scrollIntoView({ block: 'center' }));
  Object.assign(box, await page.evaluate(() => { const b = document.querySelector('[data-v-draw]').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }));
  [px, py] = at(0.3, 0.75); await page.mouse.move(px, py); await page.mouse.down(); [px, py] = at(0, 0.75); await page.mouse.move(px, py, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '08-held.png') });
  console.log('     line: ' + await page.textContent('[data-v-line]') + ' | err: ' + await page.textContent('[data-v-err]'));
  const warn = await page.textContent('[data-v-warn]');
  ok(/held at the smallest/.test(warn), 'a point dragged to radius 0 is held and said in words: ' + warn);
  await make(); m = await measure(); v = m.solids[0];
  ok(v.bad === 0, 'the held profile still makes a closed solid');
  await clearAll();
  // settings are kept
  await page.evaluate(() => window.ccInput.run('draw.vase')); await page.waitForSelector(DLG + '[open]');
  ok(await page.inputValue('[data-v-field="body"]') === 'drawn', 'the last body choice is kept (localStorage)');
  await cancel();

  console.log('== 9: STL and 3MF, one undo');
  await open({ foot: true, saucer: true, lid: true });
  await make(); m = await measure();
  ok(m.n === 3, 'three groups placed: ' + m.solids.map((s) => s.name).join(', '));
  const total = m.solids.reduce((a, s) => a + s.tris, 0), undoBefore = m.undo;
  const files = await printCheck('three solids', true);
  ok(files['3mf'] && !files['3mf'].error && files['3mf'].watertight, '3MF reads back closed', JSON.stringify(files['3mf']).slice(0, 200));
  ok(files.stl && !files.stl.error && files.stl.watertight, 'STL reads back closed, ' + files.stl?.triangles + ' triangles (model ' + total + ')', JSON.stringify(files.stl).slice(0, 200));
  ok(files.stl.triangles === total && files['3mf'].triangles === total, `the same triangle count after saving: ${total} / STL ${files.stl.triangles} / 3MF ${files['3mf'].triangles}`);
  await page.evaluate(() => window.modelcraft.model.undo());
  const left = await page.evaluate(() => window.modelcraft.model.root.insts.size);
  ok(left === 0 && undoBefore - 1 === await page.evaluate(() => window.modelcraft.model.undoStack.length), 'one undo removes all three groups');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} if (fs.existsSync(STATE)) fs.unlinkSync(STATE); }
}
console.log(`\n${pass} ok, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
