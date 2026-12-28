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
 *   10 to 16 (0.15 MW.806) Lamp shade and Night light
 *   17 (0.15) straight pieces at the foot and the mouth (--straight runs step 17 alone)
 *   18 (MW.1371) Lamp base (--base runs step 18 alone)
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session <name> --lab -- tools/modelcraft-test/browser-vase.mjs
 *   (--light runs steps 10 to 16 alone; or on this machine: node tools/modelcraft-test/browser-vase.mjs [--out <dir>])
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, remote, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/vase')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const py = path.join(REPO, 'tools/modelcraft-test/venv/bin/python');
const browser = await launch({ webgl: true });
/** Binary STL read back here (the workstation has no Python reader): closed when every edge is used once each way. */
const stlCheck = (f) => {
  const b = fs.readFileSync(f), n = b.readUInt32LE(80), e = new Map();
  for (let i = 0; i < n; i++) {
    const at = 84 + i * 50 + 12, k = [0, 1, 2].map((v) => [0, 1, 2].map((c) => Math.round(b.readFloatLE(at + v * 12 + c * 4) * 1000)).join(','));
    for (const [p, q] of [[k[0], k[1]], [k[1], k[2]], [k[2], k[0]]]) e.set(p + '>' + q, (e.get(p + '>' + q) || 0) + 1);
  }
  let bad = 0; for (const [k, c] of e) { const [p, q] = k.split('>'); if (c !== 1 || e.get(q + '>' + p) !== 1) bad++; }
  return { triangles: n, watertight: n > 0 && bad === 0, bad };
};
// on the workstation 3MF files are saved to tmp/shots and read back on the VPS with print_check.py
const readBack = (f) => { if (f.endsWith('.stl')) return stlCheck(f); if (remote) return null; try { return JSON.parse(execFileSync(py, [path.join(REPO, 'tools/modelcraft-test/print_check.py'), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (err) { return { error: String(err.stderr || err.message).slice(-300) }; } };

const DLG = 'dialog[data-dialog="vase"]';
const problems = [];
let rateLimited = 0;
let page;
const setAll = async (o) => {
  for (const [k, v] of Object.entries(o)) {
    const sel = `[data-v-field="${k}"]`;
    const kind = await page.evaluate((s) => { const e = document.querySelector(s); return e.tagName === 'SELECT' ? 'select' : e.type; }, sel);
    if (kind === 'checkbox') { await page.setChecked(sel, !!v); await page.waitForTimeout(250); }
    else if (kind === 'select') { await page.selectOption(sel, v); await page.waitForTimeout(300); }
    else { await page.fill(sel, String(v), { timeout: 5000 }); await page.dispatchEvent(sel, 'input'); }
  }
  await page.waitForTimeout(500);
  await page.waitForFunction(() => document.querySelector('[data-v-line]')?.textContent || document.querySelector('[data-v-err]')?.textContent, null, { timeout: 30000 });
};
const open = async (set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.vase'));
  await page.waitForSelector(DLG + '[open]');
  const all = { kind: 'vase', body: 'belly', height: 120, width: 90, footW: 60, mouthW: 70, footStraight: 0, mouthStraight: 0, section: 'round', top: 'same', twist: 0, pattern: 'none', wall: 'hollow', wallT: 2, floor: 2, holes: 0, holeMid: false, circle: '', start: 0, foot: false, saucer: false, lid: false, ...set };
  if (all.wall === 'solid') for (const k of ['wallT', 'floor', 'holes', 'holeMid', 'circle', 'start', 'lid']) delete all[k];
  if (all.body === 'drawn') delete all.mouthW, delete all.footW;
  if (all.body === 'cone' || all.body === 'straight') delete all.mouthW;   // hidden: a cone ends at the widest width
  if (all.body === 'straight') delete all.footW;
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
    out.push({ name: d.name, kind: d.mesh ? 'mesh' : 'group', tris: tris.length, bad, vol, w: hi[0] - lo[0], dp: hi[1] - lo[1], h: hi[2] - lo[2], z0: lo[2], z1: hi[2], x0: lo[0], x1: hi[0], atZ: Object.fromEntries([lo[2], hi[2], 0, 2, 7, 8, 9, 10, 11, 12, 16, 125, 127, 128].map((z) => [z, atZ(z)])), holeCount: null, hits: (pts) => pts.map(([x, y]) => hits(x, y)) });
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
    const f = path.join(OUT, `${tag.replace(/[^a-z0-9]+/gi, '-')}.${k}`); await dl.saveAs(f); files[k] = readBack(f);
    if (k === '3mf') { await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]'); await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 180000 }); }
  }
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector('dialog.mc-dialog'));
  return files;
};
const clearAll = () => page.evaluate(() => { const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); });
const sel = (i) => (r) => r.solids[i];

// ---- 0.15 MW.806: lamp shade and night light ----
const openKind = async (kind, set = {}) => {
  await page.evaluate(() => window.ccInput.run('draw.vase'));
  await page.waitForSelector(DLG + '[open]');
  await page.selectOption('[data-v-field="kind"]', kind);
  await page.waitForFunction(() => { const t = document.querySelector('[data-v-line]').textContent; return (t && !/Loading/.test(t)) || document.querySelector('[data-v-err]').textContent; }, null, { timeout: 120000 });
  await setAll(set);
};
const text = async (s) => (await page.textContent(`[data-v-${s}]`)) || '';
const gapNumber = async () => Number(/(-?[\d.]+) mm/.exec(await text('gap'))?.[1]);
const LAMP = { body: 'cone', height: 150, width: 90, footW: 60, section: 'round', top: 'same', twist: 0, pattern: 'none', wallT: 2, ringAt: 'top', hole: 40, ringW: 6, ringT: 3, spokes: 4, spokeW: 4, bulb: true, bulbDia: 60, bulbLen: 110, bulbFrom: 10, least: 10 };
const STRAIGHT = { ...LAMP, body: 'straight' }; delete STRAIGHT.footW;
/** Spokes: runs of "a line straight down meets something" round a circle between the ring and the wall. */
const spokeRuns = () => page.evaluate(() => {
  const m = window.modelcraft.model, d = m.def([...m.root.insts.values()][0].def), mesh = d.mesh, tris = [], vs = [];
  for (let f = 0; f < mesh.nf; f++) { if (mesh.faceDead(f)) continue; mesh.faceVerts(f, vs); const P = vs.map((v) => mesh.pos(v).map((c) => c * 1000)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); }
  const hit = (x, y) => tris.some(([a, b, c]) => { const q = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(q) < 1e-12) return false; const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / q, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / q; return l1 >= 0 && l2 >= 0 && 1 - l1 - l2 >= 0; });
  let runs = 0, was = hit(27 * Math.cos(-Math.PI / 360), 27 * Math.sin(-Math.PI / 360));
  for (let g = 0; g < 360; g++) { const a = ((g + 0.5) * Math.PI) / 180, is = hit(27 * Math.cos(a), 27 * Math.sin(a)); if (is && !was) runs++; was = is; }
  return { runs, centre: hit(3, 2) };
});
// ---- MW.1371: the lamp base ----
/** The placed solids' corners in mm, and the gap from them to a bulb, worked out in the page by the app's own function. */
const placedBase = (bulb) => page.evaluate(async (bulb) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const at = (n) => Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/' + n))?.[1] || '/assets/apps/modelcraft/dev/' + n;
  const PS = await import(at('print-solid.js')), L = await import(at('lamp-solid.js'));
  const m = window.modelcraft.model, iid = [...m.root.insts.keys()][0], d = m.def(m.root.insts.get(iid).def);
  let tris;
  if (d.mesh) { tris = []; const vs = []; for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
  else tris = PS.placementTris(m, m.root, iid);
  tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
  const P = tris.flat(), H = Math.max(...P.map((p) => p[2]));
  const rAt = (z, under) => { const r = P.filter((p) => Math.abs(p[2] - z) < 1e-3).map((p) => Math.hypot(p[0], p[1])).filter((x) => x < under); return r.length ? Math.max(...r) : null; };
  return { H, seat: rAt(H - 25, 25), hole: rAt(H, 10), gap: bulb ? L.bulbGap(tris, bulb) : null };
}, bulb || null);
const BASE_SET = { lbShape: 'round', lbH: 70, lbFootW: 120, lbTopW: 100, lbWall: 2.4, lbSocket: 'e27', lbMount: 'cup', lbSeat: 40, lbSeatD: 25, lbClamp: false, lbCord: 8, lbExit: 'side', lbGrip: 'bar', lbWeight: 'round', lbWeightD: 40, lbWeightH: 15, lbClear: 0.3, lbCollar: false, lbShade: true, bulb: true, bulbDia: 60, bulbLen: 90, lbUp: 20, least: 10 };
const baseSteps = async () => {
  await clearAll();
  console.log('== 18a: lamp base, round, large screw cap in a cup, shade drawn');
  await openKind('base');
  await setAll(BASE_SET);
  await setAll({ body: 'cone', height: 150, width: 170, footW: 120, section: 'round', top: 'same', twist: 0, pattern: 'none', wallT: 2, hole: 40, ringW: 6, ringT: 3, spokes: 4, spokeW: 4 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.querySelector('[data-v-preview]').closest('.mc-dialog-text').scrollTop = 0; });
  await page.screenshot({ path: path.join(OUT, '18a-base-dialog.png') });
  console.log('     ' + await text('line') + ' | gap: ' + await text('gap') + ' | warn: ' + await text('warn') + ' | err: ' + await text('err'));
  ok(/Holder seat 40/.test(await text('line')) && /Lamp base cover/.test(await text('line')) && !(await text('err')), 'the line names base, cover and the 40 seat');
  ok(await page.evaluate(() => ['lbTube', 'lbNut', 'lbCorner', 'lbGrommet', 'ringAt', 'pocket'].every((k) => document.querySelector(`[data-v-row="${k}"]`).hidden)), 'only the lamp base fields that apply are shown');
  ok((await text('gap')).includes('Nearest distance') && !/not drawn/.test(await text('line')), 'the shade and bulb are drawn, the distance is shown');
  await setAll({ lbUp: 2 }); await page.waitForTimeout(1500);
  const red = await page.evaluate(() => getComputedStyle(document.querySelector('[data-v-gap]')).color);
  ok(red === 'rgb(176, 0, 32)' && /least gap|overlap/.test(await text('warn')), 'bulb 2 above the base: red, with a warning (' + await text('warn') + ')');
  await setAll({ lbUp: 20, lbShade: false }); await page.waitForTimeout(1500);
  const shown = await gapNumber();
  await make();
  let m = await measure();
  console.log('     placed: ' + m.solids.map((s) => `${s.name} ${s.tris} ${s.w.toFixed(1)}×${s.dp.toFixed(1)}×${s.h.toFixed(1)} bad ${s.bad}`).join(' | '));
  ok(m.n === 3 && m.solids.every((s) => s.bad === 0 && s.vol > 0 && Math.abs(s.z0) < 1e-3), 'base, cover and clamp bar placed, each closed, on the ground');
  ok(Math.abs(m.solids[0].w - 120) < 0.2 && Math.abs(m.solids[0].h - 70) < 1e-3 && m.solids[1].x0 > m.solids[0].x1, 'base 120 × 70, the cover beside it');
  const pb = await placedBase({ dia: 60, length: 90, dir: 1, z0: 90 });
  ok(Math.abs(pb.seat - 20) < 0.01, 'seat radius 20 at 25 under the top: ' + pb.seat);
  ok(Math.abs(shown - pb.gap) < 0.02, `the shown distance ${shown} matches bulbGap of the placed base ${pb.gap.toFixed(3)}`);
  await printCheck('lamp base three solids', true);
  const re = await page.evaluate(() => { const mm = window.modelcraft.model, m2 = new mm.constructor(); m2.load(JSON.parse(mm.snapshot())); const c = (x) => [...x.root.insts.values()].map((i) => { const d = x.def(i.def); return d.name + ':' + (d.mesh ? d.mesh.nf : d.faces.size); }).join(' | '); return { a: c(mm), b: c(m2) }; });
  ok(re.a === re.b, 'saved and reopened: ' + re.b);
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 0, 'one undo removes all three');

  console.log('== 18b: small screw cap, grommet; the settings are kept');
  await openKind('base');
  ok(!(await page.isChecked('[data-v-field="lbShade"]')) && await page.inputValue('[data-v-field="lbUp"]') !== '', 'the last lamp base settings are kept');
  await setAll({ lbSocket: 'e14' });
  ok(parseFloat(await page.inputValue('[data-v-field="lbSeat"]')) === 28 && parseFloat(await page.inputValue('[data-v-field="lbSeatD"]')) === 20, 'small screw cap fills 28 and 20: ' + await page.inputValue('[data-v-field="lbSeat"]'));
  await setAll({ lbGrip: 'grommet' }); await page.waitForTimeout(1200);
  await make(); m = await measure();
  ok(m.n === 2 && m.solids.every((s) => s.bad === 0), 'with a grommet: two closed solids, base and cover');
  await clearAll();

  console.log('== 18c: threaded tube with a collar');
  await openKind('base', { lbSocket: 'e27', lbMount: 'tube', lbGrip: 'bar', lbCollar: true });
  await page.waitForTimeout(1200);
  console.log('     ' + await text('line') + ' | err: ' + await text('err'));
  ok(/nut pocket/.test(await text('line')) && /collar stands/.test(await text('line')), 'tube hole, nut pocket and collar, with the support advice');
  await page.screenshot({ path: path.join(OUT, '18c-tube.png') });
  await make(); m = await measure();
  const pt = await placedBase();
  ok(m.n === 3 && m.solids[0].bad === 0 && Math.abs(pt.hole - 5.25) < 0.01 && Math.abs(pt.H - 73) < 1e-3, `through hole 10.5 on the axis (radius ${pt.hole}), collar 3 above the 70 base (${pt.H})`, m.solids.map((s) => `${s.name}:${s.bad}/${s.tris}/${s.kind}`).join() + " n " + m.n);
  await clearAll();

  console.log('== 18d: from the vase outline, under exit, rectangular weight pocket');
  await openKind('base', { lbMount: 'cup', lbCollar: false, lbShape: 'vase', lbShade: false });
  await setAll({ body: 'belly', width: 170, footW: 150, mouthW: 130, footStraight: 0, mouthStraight: 0, twist: 0, pattern: 'none', top: 'same', section: 'polygon', sides: 8, rounding: 0.2 });
  await setAll({ lbH: 90, lbExit: 'under', lbWeight: 'rect', lbWeightW: 40, lbWeightL: 30 }); await page.waitForTimeout(2000);
  console.log('     ' + await text('line') + ' | err: ' + await text('err'));
  await page.screenshot({ path: path.join(OUT, '18d-vase-outline.png') });
  await make(); m = await measure();
  ok(m.n === 3 && m.solids.every((s) => s.bad === 0) && m.solids[0].w > 150 && Math.abs(m.solids[0].h - 90) < 1e-3, `vase outline base ${m.solids[0].w.toFixed(1)} wide, 90 high, closed`);
  await printCheck('lamp base vase outline', false);
  await clearAll();

  console.log('== 18e: refusals in words');
  await openKind('base', { lbShape: 'square', lbExit: 'side', lbH: 30 });
  await page.waitForTimeout(1200);
  ok(/too low/.test(await text('err')) && await page.isDisabled('[data-v-apply]'), 'a base too low is refused: ' + await text('err'));
  await setAll({ lbH: 70, lbFootW: 130, lbTopW: 110 }); await page.waitForTimeout(1500);
  ok(!(await text('err')) && !(await page.isDisabled('[data-v-apply]')), 'the square base builds at 70');
  await page.screenshot({ path: path.join(OUT, '18e-square.png') });
  await cancel();
};

const lightSteps = async () => {
  await clearAll();
  console.log('== 10: lamp shade, cone 150, hole 40 at the top, 4 spokes, bulb 60 × 110');
  await openKind('lamp', LAMP);
  const line = await text('line'); console.log('     ' + line + ' | ' + await text('gap'));
  await page.screenshot({ path: path.join(OUT, '10-lamp.png') });
  ok(await page.evaluate(() => ['wall', 'floor', 'holes', 'foot', 'saucer', 'lid', 'pocket'].every((k) => document.querySelector(`[data-v-row="${k}"]`).hidden)), 'no floor, holes, foot, saucer, lid or night-light rows for a shade');
  ok(/Thinnest wall [\d.]+/.test(line) && /overhang \d+|\d+°|\d+ degrees/i.test(line), 'the read-outs show wall and overhang');
  ok((await gapNumber()) > 0, 'the smallest gap is a number: ' + await gapNumber() + ' mm; warning: ' + await text('warn'));
  const yellow = await page.evaluate(() => { const c = document.querySelector('[data-v-preview]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] > d[i + 2] + 40) n++; return n; });
  ok(yellow > 500, 'the bulb is drawn in the preview (' + yellow + ' tinted pixels)');
  const shown = Number(/([\d,]+) triangles/.exec(line)?.[1].replace(/,/g, ''));
  await make(); let m = await measure(), v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.vol > 0 && v.tris === shown, `one closed solid placed, no bulb: ${m.n} object, ${v.tris} triangles (the window said ${shown}), volume ${v.vol.toFixed(0)} mm³`);
  ok(Math.abs(v.h - 150) < 0.01 && v.atZ[150] && Math.abs(v.atZ[150][0] - 20) < 0.001, 'the hole in the ring at the top measures ' + (2 * v.atZ[150][0]).toFixed(3) + ' mm; 150 high');
  const s = await spokeRuns();
  ok(s.runs === 4 && !s.centre, `four spokes (${s.runs}) and open at the bottom (nothing on a line down the middle)`);
  await printCheck('lamp shade', true);

  console.log('== 11: straight shade, the gap against a hand sum; a bulb wider than the shade');
  await clearAll();
  await openKind('lamp', STRAIGHT);
  const hand = 45 * Math.cos(Math.PI / 96) - 2 - 30, g = await gapNumber();
  ok(Math.abs(g - hand) <= 0.006, `gap ${g} mm; by hand 45·cos(π/96) − 2 − 30 = ${hand.toFixed(3)}`);
  ok(!(await text('warn')), 'no warning at ' + g + ' mm with least gap 10');
  await setAll({ least: 15 });
  ok(/under your least gap/.test(await text('warn')), 'warns under the typed least gap: ' + await text('warn'));
  await setAll({ bulbDia: 100 });
  ok(/overlap by/.test(await text('warn')), 'a bulb wider than the shade: ' + await text('warn'));
  await page.screenshot({ path: path.join(OUT, '11-wide-bulb.png') });
  await setAll({ bulbDia: 60, least: 10, bulb: false });
  ok(!(await text('gap')), 'no bulb, no gap line');
  await setAll({ bulb: true });

  console.log('== 12: ring at the bottom; a hole wider than the shade');
  await setAll({ body: 'cone', ringAt: 'bottom', bulbLen: 90 });
  await setAll({ hole: 60 });
  ok(/wider than the shade/.test(await text('err')) && await page.isDisabled('[data-v-apply]'), 'refused in words, Make off: ' + await text('err'));
  await setAll({ hole: 40, spokeW: 40 });
  ok(/fit round the ring/.test(await text('err')), 'spokes too wide refused: ' + await text('err'));
  await setAll({ spokeW: 4, wallT: 0.2 });
  ok(/wall/i.test(await text('err')), 'a wall under 0.4 refused: ' + await text('err'));
  await setAll({ wallT: 2 });
  await make(); m = await measure(); v = m.solids[0];
  ok(v.bad === 0 && Math.abs(v.atZ[0][0] - 20) < 0.001 && !(v.atZ[150] && v.atZ[150][0] < 25), 'the ring is at the bottom now: hole ' + (2 * v.atZ[0][0]).toFixed(3) + ' mm at z 0');
  await clearAll();

  console.log('== 13: night light, pocket 30 × 8, notch 5 wide');
  await openKind('night', { body: 'straight', height: 100, width: 80, wallT: 2, pocket: 30, pocketD: 8, notchW: 5, notchH: 6, baseH: 12, lipH: 4, lipGap: 0.3 });
  console.log('     ' + await text('line'));
  await page.screenshot({ path: path.join(OUT, '13-night.png') });
  ok(/Pocket 30(\.0+)? ?mm across and 8(\.0+)? ?mm deep/.test(await text('line')) && /Gap at the lip 0\.30 mm/.test(await text('line')), 'the line gives the pocket and the lip gap');
  await setAll({ pocket: 75 }); ok(/less the walls/.test(await text('err')), 'a pocket too wide refused: ' + await text('err'));
  await setAll({ pocket: 30, notchH: 30 }); ok(/taller than the base/.test(await text('err')), 'a notch taller than the base refused: ' + await text('err'));
  await setAll({ notchH: 6 });
  const before = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await make(); m = await measure();
  ok(m.n === 2 && m.solids.every((q) => q.bad === 0 && q.vol > 0), 'two closed solids: ' + m.solids.map((q) => q.name + ' ' + q.kind + ' ' + q.tris).join(', '));
  const sh = m.solids.find((q) => /shade/.test(q.name)), ba = m.solids.find((q) => /base/.test(q.name));
  ok(sh.x1 < ba.x0 && Math.abs(sh.z0) < 1e-3 && Math.abs(ba.z0) < 1e-3, 'side by side, both on the ground');
  const floor = ba.atZ[8];
  ok(floor && Math.abs(2 * floor[1] - 30) < 0.01 && Math.abs(ba.z1 - 8 - 8) < 0.01, `pocket ${(2 * floor[1]).toFixed(2)} across, floor at 8 under a top at ${ba.z1.toFixed(2)}`);
  ok(m.undo === before + 1, 'one undo step for both');
  // move the shade onto the base's shoulder and look for a clash
  const overlap = await page.evaluate(async () => {
    const m = window.modelcraft.model, insts = [...m.root.insts.values()], all = [];
    for (const inst of insts) {
      const d = m.def(inst.def), tris = [], vs = [];
      if (d.mesh) { for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((q) => d.mesh.pos(q).map((c) => c * 1000)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
      else for (const fc of d.faces.values()) { const P = fc.loops[0].map((q) => d.verts.get(q).map((c) => c * 1000)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); }
      all.push({ name: d.name, tris });
    }
    const shade = all.find((q) => /shade/.test(q.name)), base = all.find((q) => /base/.test(q.name));
    const cx = (t) => { const x = t.flat().map((p) => p[0]); return (Math.min(...x) + Math.max(...x)) / 2; };
    const dx = cx(base.tris) - cx(shade.tris);
    // inside radius of the shade's mouth and the lip's radius, both about their own axis
    const rad = (t, z, c) => t.flat().filter((p) => Math.abs(p[2] - z) < 1e-3).map((p) => Math.hypot(p[0] - c, p[1]));
    const inner = Math.min(...rad(shade.tris, 0, cx(shade.tris))), lip = Math.max(...rad(base.tris, 16, cx(base.tris)).filter((r) => r > 20 && r < 39.9));
    return { dx, inner, lip };
  });
  ok(Math.abs((overlap.inner - overlap.lip) * Math.cos(Math.PI / 96) - 0.3) < 0.01, `lip radius ${overlap.lip.toFixed(3)} inside the shade's ${overlap.inner.toFixed(3)}: gap ${((overlap.inner - overlap.lip) * Math.cos(Math.PI / 96)).toFixed(3)} mm`);
  // moved on with the app's own transform: the shade stands on the shoulder, z 12
  await page.evaluate((dx) => {
    const m = window.modelcraft.model;
    m.change('move', (mm) => { const d = mm.root; for (const i of d.insts.values()) if (/shade/.test(mm.def(i.def).name)) { i.m = i.m.slice(); i.m[12] += dx / 1000; i.m[14] += 0.012; } });
  }, overlap.dx);
  await page.screenshot({ path: path.join(OUT, '13-moved.png') });
  const moved = await page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts.values()].map((i) => [m.def(i.def).name, i.m[12] * 1000, i.m[14] * 1000]); });
  console.log('     moved: ' + JSON.stringify(moved));
  await printCheck('night light assembled', false);
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 14: save and reopen, STL of each solid, one undo');
  const re = await page.evaluate(() => {
    const m = window.modelcraft.model, M2 = m.constructor, m2 = new M2(); m2.load(JSON.parse(m.snapshot()));
    const count = (mm) => [...mm.root.insts.values()].map((i) => { const d = mm.def(i.def); return d.name + ':' + (d.mesh ? d.mesh.nf : d.faces.size); }).sort().join(' | ');
    return { a: count(m), b: count(m2) };
  });
  ok(re.a === re.b, 'saved text reopened: ' + re.b);
  for (const name of ['shade', 'base']) {
    await page.evaluate((n) => { const m = window.modelcraft.model; m.change('only', (mm) => { for (const [id, i] of [...mm.root.insts]) if (!new RegExp(n).test(mm.def(i.def).name)) mm.root.insts.delete(id); }); }, name);
    const files = await printCheck('night ' + name, true);
    const one = await measure();
    ok(files.stl.watertight && files.stl.triangles === one.solids[0].tris, `${name} alone: STL reads back closed, ${files.stl.triangles} triangles`);
    await page.evaluate(() => window.modelcraft.model.undo());
  }
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 0, 'one undo removes both');

  console.log('== 15: the last settings are kept');
  await page.evaluate(() => window.ccInput.run('draw.vase')); await page.waitForSelector(DLG + '[open]');
  ok(await page.inputValue('[data-v-field="kind"]') === 'night' && await page.inputValue('[data-v-field="body"]') === 'straight', 'Night light and Straight are chosen again');
  await cancel();

  console.log('== 16: search');
  for (const word of ['lamp shade', 'night light']) {
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(500);
    await page.keyboard.type(word);
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => [...document.querySelectorAll('[role="option"], [role="listbox"] li')].filter((e) => e.offsetParent).slice(0, 4).map((e) => e.textContent.trim().slice(0, 60)));
    ok(seen.some((t) => /Vase and pot/.test(t)), `search "${word}" lists Vase and pot: ` + JSON.stringify(seen));
    await page.screenshot({ path: path.join(OUT, `16-search-${word.replace(' ', '-')}.png`) });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  }
};

// ---- 0.15: straight pieces at the ends ----
/** The placed vase cut level at z mm (above its own foot): [radius, angle in degrees] where its edges cross, about its own axis. */
const cutAt = (z) => page.evaluate(async (z) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))[1]);
  const m = window.modelcraft.model, iid = [...m.root.insts.keys()][0], d = m.def(m.root.insts.get(iid).def), vs = [];
  let tris = [];
  if (d.mesh) { for (let f = 0; f < d.mesh.nf; f++) { if (d.mesh.faceDead(f)) continue; d.mesh.faceVerts(f, vs); const P = vs.map((v) => d.mesh.pos(v)); for (let k = 1; k + 1 < P.length; k++) tris.push([P[0], P[k], P[k + 1]]); } }
  else tris = PS.placementTris(m, m.root, iid);
  tris = tris.map((t) => t.map((p) => p.map((v) => v * 1000)));
  const P = tris.flat(), mid = (k) => { let lo = Infinity, hi = -Infinity; for (const p of P) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return [(lo + hi) / 2, lo]; };
  // the axis: the middle of the lowest ring (a round foot); a turned star is not centred in its bounding box
  const z0 = mid(2)[1], low = P.filter((p) => p[2] < z0 + 1e-6), span = (k) => (Math.min(...low.map((p) => p[k])) + Math.max(...low.map((p) => p[k]))) / 2;
  const cx = span(0), cy = span(1), h = z0 + z, out = [];
  for (const t of tris) for (let i = 0; i < 3; i++) { const p = t[i], q = t[(i + 1) % 3]; if (Math.abs(q[2] - p[2]) > 1e-9 && (p[2] - h) * (q[2] - h) <= 0) { const w = (h - p[2]) / (q[2] - p[2]), x = p[0] + w * (q[0] - p[0]) - cx, y = p[1] + w * (q[1] - p[1]) - cy; out.push([Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI]); } }
  return out;
}, z);
const wideAt = async (z) => 2 * Math.max(...(await cutAt(z)).map((p) => p[0]));
const fx = (v) => v.toFixed(3);
const STR = { body: 'cone', height: 120, width: 80, footW: 40, footStraight: 0, mouthStraight: 0 };
const straightSteps = async () => {
  await clearAll();
  await page.evaluate(() => localStorage.removeItem('mc.vase.v1'));
  console.log('== 17a: cone 40 to 80, 20 straight at the mouth: the preview');
  await open(STR);
  await setAll({ mouthStraight: 20 });
  ok(/at the mouth: 76(\.0+)? ?mm \(the outside 80(\.0+)? ?mm less two walls\)/.test(await text('straight')), 'facts line: ' + await text('straight'));
  // turn the preview level (pitch 0) and read the drawn outline row by row
  await page.evaluate(() => document.querySelector('[data-v-preview]').scrollIntoView({ block: 'center' }));
  const b = await page.evaluate(() => { const r = document.querySelector('[data-v-preview]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2); await page.mouse.down(); await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2 - 35, { steps: 7 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '17a-preview.png') });
  const wd = await page.evaluate(() => {
    const c = document.querySelector('[data-v-preview]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, k = (280 * 0.86) / 120;
    return [118, 110, 102, 90, 70, 30].map((z) => { const y = Math.round(140 - (z - 60) * k); let lo = 999, hi = -1; for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 100) { lo = Math.min(lo, x); hi = Math.max(hi, x); } return (hi - lo + 1) / k; });
  });
  ok([0, 1, 2].every((i) => Math.abs(wd[i] - 80) < 1.2) && Math.abs(wd[3] - 76) < 1.5 && Math.abs(wd[4] - 68) < 1.5 && Math.abs(wd[5] - 52) < 1.5, 'preview widths at 118, 110, 102, 90, 70, 30 mm: ' + wd.map((v) => v.toFixed(1)).join(', ') + ' (upright top, cone ending at 100)');

  console.log('== 17b: 15 at the foot too, made and measured');
  await setAll({ footStraight: 15 });
  const facts = await text('straight'); console.log('     ' + facts);
  ok(/at the foot: 36(\.0+)? ?mm/.test(facts) && /at the mouth: 76(\.0+)? ?mm/.test(facts), 'inside widths 36 and 76');
  await page.screenshot({ path: path.join(OUT, '17b-dialog.png') });
  await make(); let m = await measure(), v = m.solids[0];
  let w = []; for (const z of [5, 14, 101, 119]) w.push(await wideAt(z));
  ok(Math.abs(w[0] - 40) < 0.01 && Math.abs(w[1] - 40) < 0.01 && Math.abs(w[2] - 80) < 0.01 && Math.abs(w[3] - 80) < 0.01, 'widths at 5, 14, 101, 119 above the bottom: ' + w.map(fx).join(', '));
  ok(v.bad === 0 && Math.abs(v.h - 120) < 0.01 && Math.abs(await wideAt(57.5) - 60) < 0.05, `closed, 120 high, the cone between them (60 wide half way); ${v.tris} triangles`);
  await printCheck('straight cone', false);
  await clearAll();

  console.log('== 17c: height 200 keeps the pieces');
  await page.evaluate(() => window.ccInput.run('draw.vase')); await page.waitForSelector(DLG + '[open]');
  const kept = [await page.inputValue('[data-v-field="footStraight"]'), await page.inputValue('[data-v-field="mouthStraight"]')];
  ok(/^15/.test(kept[0]) && /^20/.test(kept[1]), 'the two lengths are remembered on reopening: ' + kept.join(', '));
  await setAll({ height: 200 });
  ok(/^15/.test(await page.inputValue('[data-v-field="footStraight"]')) && /^20/.test(await page.inputValue('[data-v-field="mouthStraight"]')), 'after typing Height 200 the boxes still say 15 and 20');
  await make(); w = []; for (const z of [14, 17, 178, 181, 199]) w.push(await wideAt(z));
  ok(Math.abs(w[0] - 40) < 0.01 && w[1] > 40.2 && w[2] < 79.8 && Math.abs(w[3] - 80) < 0.01 && Math.abs(w[4] - 80) < 0.01, 'widths at 14, 17, 178, 181, 199: ' + w.map(fx).join(', ') + ' (only the cone grew)');
  await clearAll();

  console.log('== 17d: star on top, twist 90, ribs');
  await open({ ...STR, footStraight: 15, mouthStraight: 20, top: 'star', starPts: 5, starDepth: 0.3, twist: 90, pattern: 'ribs', patCount: 12, patDepth: 1 });
  const f4 = await text('straight'); console.log('     ' + f4);
  ok(/not round/.test(f4), 'the star mouth: the line says what round part goes in');
  await page.screenshot({ path: path.join(OUT, '17d-dialog.png') });
  await make(); m = await measure(); v = m.solids[0];
  const outerAt = async (z, over) => (await cutAt(z)).filter((p) => p[0] > over);
  for (const z of [5, 14]) { const r = (await outerAt(z, 19)).map((p) => p[0]); ok(r.length > 90 && Math.abs(Math.min(...r) - 20) < 0.02 && Math.abs(Math.max(...r) - 20) < 0.001, `foot piece at ${z}: round, radius ${fx(Math.min(...r))} to ${fx(Math.max(...r))}, no ribs`); }
  // the mouth: a five-point star, radius 40 at the tips and 28 between them; with no turn a tip would be at 0°, turned 90° at 90°
  const starAt = async (z) => { const c = await cutAt(z), near = (a, d) => Math.max(...c.filter((p) => Math.abs(((p[1] - a + 540) % 360) - 180) < d).map((p) => p[0])); return { tips: [90, 162, 234, 306, 18].map((a) => near(a, 4)), dips: [126, 198, 270, 342, 54].map((a) => near(a, 2)) }; };
  const s101 = await starAt(101), s119 = await starAt(119), all = (s) => [...s.tips, ...s.dips];
  ok(s101.tips.every((r) => r > 38) && s101.dips.every((r) => r < 29.5), 'mouth piece: the full star turned 90°, radius at 90, 162, 234, 306, 18°: ' + s101.tips.map(fx).join(', ') + '; between: ' + s101.dips.map(fx).join(', '));
  // no turn and no blend inside the piece: every ring from 100 to 120 uses the same corners in plan, 96 outside and 96 inside
  const corners = await page.evaluate(() => {
    const m = window.modelcraft.model, d = m.def([...m.root.insts.values()][0].def), mesh = d.mesh, vs = [], P = [];
    for (let f = 0; f < mesh.nf; f++) { if (mesh.faceDead(f)) continue; mesh.faceVerts(f, vs); for (const v of vs) P.push(mesh.pos(v).map((c) => c * 1000)); }
    const z0 = Math.min(...P.map((p) => p[2])), seen = new Set(), levels = new Set();
    for (const p of P) if (p[2] - z0 > 100 - 1e-3 && Math.hypot(p[0], p[1]) > 1) { seen.add(p[0].toFixed(2) + ',' + p[1].toFixed(2)); levels.add((p[2] - z0).toFixed(2)); }
    return { n: seen.size, levels: levels.size };
  });
  ok(corners.n === 192 && corners.levels > 3 && s119.tips.every((r) => r > 38), `the same ${corners.n} corners in plan over all ${corners.levels} levels from 100 to 120: no turn, no blend`);
  const r57 = (await cutAt(8.5 + 49)).map((p) => p[0]);
  ok(v.bad === 0 && v.vol > 0, `closed with ribs ending at the pieces (${v.tris} triangles, radius half way up ${fx(Math.min(...r57))} to ${fx(Math.max(...r57))})`);
  const files = await printCheck('straight star ribs', true);
  ok(files.stl && files.stl.watertight, 'STL reads back closed, ' + files.stl?.triangles + ' triangles');
  await clearAll();

  console.log('== 17e: 70 and 60 at height 120 refused');
  await open({ ...STR, footStraight: 0, mouthStraight: 0 });
  const undo0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await setAll({ footStraight: 70, mouthStraight: 60 });
  const e = await text('err');
  ok(/at most 96(\.0+)? ?mm/.test(e) && await page.isDisabled('[data-v-apply]') && !(await text('straight')), 'refused in words, Make off: ' + e);
  await page.screenshot({ path: path.join(OUT, '17e-refused.png') });
  await page.press('[data-v-field="mouthStraight"]', 'Enter'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 0 && await page.evaluate(() => window.modelcraft.model.undoStack.length) === undo0, 'Enter makes nothing');
  await setAll({ footStraight: 40, mouthStraight: 56 });
  ok(!(await text('err')) && !(await page.isDisabled('[data-v-apply]')), 'the named 96 mm together (40 and 56) is taken');
  await cancel();

  console.log('== 17f: 0 and 0, then hollow with a lid');
  await open({ body: 'belly', height: 120, width: 90, footW: 60, mouthW: 70, footStraight: 0, mouthStraight: 0 });
  ok(!(await text('straight')), 'no facts line with 0 and 0');
  await make(); m = await measure(); v = m.solids[0];
  ok(v.tris === 15552 && Math.abs(v.vol - 65676.344) < 0.1, `0 and 0: ${v.tris} triangles, ${v.vol.toFixed(2)} mm³ (before this build: 15552, 65676.34)`);
  await clearAll();
  await open({ ...STR, footStraight: 15, mouthStraight: 20, lid: true, lGap: 0.4, lLip: 8 });
  await make(); m = await measure();
  let [vb, lid] = m.solids;
  const lipR = lid.atZ[lid.z0], mouthIn = vb.atZ[vb.z1][0];
  ok(m.n === 2 && vb.bad === 0 && lid.bad === 0 && Math.abs(mouthIn - lipR[1] - 0.4) < 0.01 && Math.abs(Math.min(...(await cutAt(112)).map((p) => p[0])) - mouthIn) < 0.03, `lid: lip radius ${fx(lipR[1])} in the straight mouth's ${fx(mouthIn)} (the same 8 mm down)`);
  await printCheck('straight with lid', false);
  await clearAll();

  console.log('== 17g: drawn profile, lamp shade, night light, an empty box');
  await open({ body: 'drawn', footStraight: 10, mouthStraight: 25 });
  ok(/outside 58\.5 ?mm|outside [\d.]+ ?mm/.test(await text('straight')), 'drawn: ' + await text('straight'));
  await setAll({ footStraight: '', mouthStraight: '' });
  ok(!(await text('err')) && !(await text('straight')), 'empty boxes read as no piece');
  await cancel();
  await openKind('lamp', { ...LAMP, footStraight: 15, mouthStraight: 20 });
  ok((await text('straight')).length > 0 && !(await text('err')), 'lamp shade with pieces: ' + await text('straight'));
  await make(); m = await measure(); v = m.solids[0];
  ok(m.n === 1 && v.bad === 0 && v.vol > 0, 'shade with pieces placed closed, ' + v.tris + ' triangles');
  await printCheck('straight shade', false);
  await clearAll();
  await openKind('night', { body: 'straight', height: 100, width: 80, wallT: 2, pocket: 30, pocketD: 8, notchW: 5, notchH: 6, baseH: 12, lipH: 4, lipGap: 0.3, footStraight: 15, mouthStraight: 20 });
  await setAll({ body: 'barrel', footW: 70, mouthW: 60 });
  ok(!(await text('err')), 'night light with pieces offered: ' + await text('straight'));
  await make(); m = await measure();
  ok(m.n === 2 && m.solids.every((q) => q.bad === 0 && q.vol > 0), 'night light with pieces: two closed solids');
  await printCheck('straight night light', false);
  await clearAll();
};

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() !== 'error' || /WebGL|GPU stall|GL_/i.test(m.text())) return; if (/429|Too Many Requests/i.test(m.text())) rateLimited++; else problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  console.log('     ' + await machine(page));
  await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.vase.v1'); });

  if (!process.argv.includes('--light') && !process.argv.includes('--straight') && !process.argv.includes('--base')) {   // --light: only the lamp shade and night light steps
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
  ok(remote || (files['3mf'] && !files['3mf'].error && files['3mf'].watertight), '3MF reads back closed', JSON.stringify(files['3mf']).slice(0, 200));
  ok(files.stl && !files.stl.error && files.stl.watertight, 'STL reads back closed, ' + files.stl?.triangles + ' triangles (model ' + total + ')', JSON.stringify(files.stl).slice(0, 200));
  ok(files.stl.triangles === total && (remote || files['3mf'].triangles === total), `the same triangle count after saving: ${total} / STL ${files.stl.triangles} / 3MF ${files['3mf']?.triangles ?? 'saved, read on the VPS'}`);
  await page.evaluate(() => window.modelcraft.model.undo());
  const left = await page.evaluate(() => window.modelcraft.model.root.insts.size);
  ok(left === 0 && undoBefore - 1 === await page.evaluate(() => window.modelcraft.model.undoStack.length), 'one undo removes all three groups');
  }
  const base = process.argv.includes('--base');
  if (!process.argv.includes('--straight') && !base) await lightSteps();
  if (!base) await straightSteps();
  if (!process.argv.includes('--straight') && !process.argv.includes('--light')) await baseSteps();
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  console.log('     429 rate-limit console lines set aside: ' + rateLimited);
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
