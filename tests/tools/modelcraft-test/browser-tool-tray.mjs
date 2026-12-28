#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-tool-tray.mjs — Tool tray (0.16 MW.1532), headless Chromium at /lab/modelcraft:
 *   a  a made-up photo (three tools of known size on A4, at a slant on a gray table): three outlines within 0.5 mm
 *   b  the same with the paper's corners clicked by hand      c  an SVG with two closed shapes and an open path
 *   d  tray 220 × 120 × 25: closed, its volume, the recesses reach the pocket floors
 *   e  grid block 5 × 3 × 4 on a 5 × 3 baseplate without overlap      f  two tools dragged together: refused; Arrange
 *   g  saved, opened again, Change settings, clearance 1.0, Update, one Undo
 *   h  MW.1589: magnet and screw holes under a block insert's feet, the refusal, reopen, STL, an old record, not a block
 *   node tools/modelcraft-test/browser-tool-tray.mjs [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { photo, TOOLS, CORNERS, SIZE } from './tool-tray-photo.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/tool-tray')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const P = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/modelcraft/dev/photosketch/photosketch.js')));
const R = await import(pathToFileURL(path.join(REPO, 'lib/raster/index.js')));
const PNG = path.join(OUT, 'tools.png'), SVG = path.join(OUT, 'tools.svg');
fs.writeFileSync(PNG, await R.writePng(photo(P)));
fs.writeFileSync(SVG, '<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="100mm" viewBox="0 0 200 100"><rect x="10" y="10" width="80" height="20"/><path d="M 120 20 L 170 20 L 170 60 Z"/><path d="M 10 60 L 40 80 L 60 70"/></svg>');

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) errors.push(m.text()); });
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
const tidy = () => page.evaluate(() => { document.querySelector('[data-hint-close]')?.click(); document.querySelectorAll('.mc-guide button[aria-label]').forEach((b) => b.click()); });
const boot = async () => { await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); window.modelcraft.model.units = 'mm'; localStorage.removeItem('mc.tooltray.v1'); const m = window.modelcraft.model; while (m.undoStack.length) m.undo(); window.modelcraft.afterHistory(); }); await tidy(); };
await boot();

const DLG = 'dialog.mc-tooltray';
const text = async (s) => (await page.textContent(s)) || '';
const open = async () => { await page.evaluate(() => window.ccInput.run('draw.tool-tray')); await page.waitForSelector(DLG + '[open]', { timeout: 60000 }); };
const closed = () => page.waitForFunction(() => !document.querySelector('dialog.mc-tooltray'), null, { timeout: 120000 });
const make = async () => { await page.click('[data-t-apply]'); await closed(); await page.waitForTimeout(600); };
const cancel = async () => { await page.click('[data-t-cancel]'); await closed(); };
const set = async (key, v) => { await page.fill(`[data-t-field="${key}"]`, String(v)); await page.dispatchEvent(`[data-t-field="${key}"]`, 'change'); await page.waitForTimeout(250); };
const found = async (n) => page.waitForFunction((n) => document.querySelectorAll('[data-t-list] button').length === n, n, { timeout: 90000 });
const tools = async () => page.locator('[data-t-list] button').allTextContents();
// every placed tray: the mesh checked, and its record
const trays = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const PS = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/print-solid\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/print-solid.js');
  const m = window.modelcraft.model;
  window.__tris = [];
  return { undo: m.undoStack.length, list: [...m.root.insts].map(([iid, inst]) => {
    const d = m.def(inst.def), tris = PS.placementTris(m, m.root, iid).map((t) => t.map((p) => p.map((v) => v * 1000)));
    window.__tris.push(tris);
    const e = new Map(); let vol = 0;
    const key = (p) => p.map((v) => Math.round(v * 1e3)).join(',');
    for (const [a, b, c] of tris) { vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); } }
    let bad = 0; for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== (e.get(q + '>' + p) || 0)) bad++; }
    const all = tris.flat(), lo = [0, 1, 2].map((k) => Math.min(...all.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k])));
    return { iid, name: d.name, m: Array.from(inst.m).join(), bad, vol, size: hi.map((v, k) => v - lo[k]), lo, made: d.made?.tray ? structuredClone(d.made.tray) : null };
  }) };
});
const boxOf = (it) => [0, 1].map((k) => Math.max(...it.pts.map((p) => p[k])) - Math.min(...it.pts.map((p) => p[k])));
const sizes = (items, label) => {
  for (const t of TOOLS) {
    const hit = items.map((it) => ({ it, b: boxOf(it) })).find((x) => Math.abs(x.b[0] - t.w) <= 0.5 && Math.abs(x.b[1] - t.h) <= 0.5);
    ok(!!hit, label + ': ' + t.name + ' within 0.5 mm of ' + t.w + ' × ' + t.h, items.map((it) => boxOf(it).map((v) => v.toFixed(2)).join('×')).join(' '));
  }
};
// the height the surface is at under (x, y), looking down
const heightAt = (i, x, y) => page.evaluate(([i, x, y]) => {
  let best = null;
  for (const [a, b, c] of window.__tris[i]) {
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-9) continue;
    const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den, w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    const z = u * a[2] + v * b[2] + w * c[2];
    if (best === null || z > best) best = z;
  }
  return best;
}, [i, x, y]);
const recessHeights = async (i, items, D = 22) => page.evaluate(async ([items]) => {
  const T = await import('/assets/apps/modelcraft/dev/tool-tray-solid.js');
  return items.map((it) => ({ at: T.recessPoints(it), pts: it.pts.map(T.transform(it)) }));
}, [items]);

// --holes runs section h alone, --no-holes runs a to g: the whole file is longer than a 5 minute limit on a loaded server
if (!process.argv.includes('--holes')) {
console.log('== a: from the photo');
await open();
await page.setInputFiles('[data-t-photo]', PNG);
await found(3);
ok(/3 outline\(s\) found/.test(await text('[data-t-src-msg]')) && !(await text('[data-t-err]')), 'three outlines, arranged, nothing wrong: ' + await text('[data-t-src-msg]') + ' ' + await text('[data-t-err]'));
ok(/Designer is responsible for confirming values/.test(await text(DLG)), 'the designer sentence shows');
await page.screenshot({ path: path.join(OUT, 'a-photo.png') });
console.log('== d: tray');
await make();
let s = await trays();
const tray = s.list[0];
ok(s.list.length === 1 && tray.made && tray.bad === 0, 'one tray, closed, with its record', JSON.stringify({ n: s.list.length, bad: tray?.bad }));
sizes(tray.made.items, 'a');
ok(Math.abs(tray.size[0] - 220) < 0.01 && Math.abs(tray.size[1] - 120) < 0.01 && Math.abs(tray.size[2] - 25) < 0.01, '220 × 120 × 25: ' + tray.size.map((v) => v.toFixed(2)));
// by hand: each tool grown by 0.5 and the part of a 22 mm circle past its edge
const c = 0.5, rr = 11, seg = (h) => rr * rr * Math.acos(h / rr) - h * Math.sqrt(rr * rr - h * h);
const lens = (() => { let a = 0; const n = 1500; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = -rr + (2 * rr * (i + 0.5)) / n, y = -rr + (2 * rr * (j + 0.5)) / n; if (x * x + y * y <= rr * rr && (x + 23) ** 2 + y * y > 23.5 ** 2) a++; } return a * (2 * rr / n) ** 2; })();
const areas = (90 * 18 + 2 * 108 * c + Math.PI * c * c + seg(c)) + (Math.PI * 23.5 * 23.5 + lens) + (2200 + 260 * c + Math.PI * c * c + seg(c));
const body = (220 * 120 - (4 - Math.PI) * 16) * 25, want = body - 15 * areas;
ok(Math.abs(tray.vol - want) / want < 0.005, 'volume ' + tray.vol.toFixed(0) + ' for ' + want.toFixed(0) + ' by hand (' + (100 * (tray.vol - want) / want).toFixed(3) + ' %)');
const rec = await recessHeights(0, tray.made.items);
for (let k = 0; k < rec.length; k++) {
  const it = tray.made.items[k];
  ok(rec[k].at.length === 1, it.name + ': one recess');
  const [rx, ry] = rec[k].at[0];
  // a point of the recess outside the tool's own pocket: straight out from the edge
  let z = null;
  for (let a = 0; a < 16 && z === null; a++) {
    const x = rx + 7 * Math.cos(a * Math.PI / 8), y = ry + 7 * Math.sin(a * Math.PI / 8);
    let inside = false; const Q = rec[k].pts;
    for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) if ((Q[i][1] > y) !== (Q[j][1] > y) && x < (Q[j][0] - Q[i][0]) * (y - Q[i][1]) / (Q[j][1] - Q[i][1]) + Q[i][0]) inside = !inside;
    if (!inside) z = await heightAt(0, x, y);
  }
  ok(z !== null && Math.abs(z - 10) < 0.01, it.name + ': the recess reaches the pocket floor (' + z + ')');
}
await page.evaluate(() => { window.ccInput.run('camera.iso'); window.ccInput.run('camera.extents'); });
await page.waitForTimeout(1500); await tidy();
await page.screenshot({ path: path.join(OUT, 'd-tray.png') });

console.log('== b: corners clicked by hand');
await boot(); await open();
await page.setInputFiles('[data-t-photo]', PNG);
await found(3);
await page.click('[data-t-corners]');
await page.locator('[data-t-photo-view]').scrollIntoViewIfNeeded();
for (const q of [CORNERS[2], CORNERS[0], CORNERS[1], CORNERS[3]]) {
  const bb = await page.locator('[data-t-photo-view]').boundingBox();
  await page.mouse.click(bb.x + 1 + ((q.x + 3) / SIZE.w) * (bb.width - 2), bb.y + 1 + ((q.y - 3) / SIZE.h) * (bb.height - 2));
  await page.waitForTimeout(200);
}
await page.waitForFunction(() => /outline\(s\) found/.test(document.querySelector('[data-t-src-msg]').textContent), null, { timeout: 90000 });
await make();
s = await trays();
sizes(s.list[0].made.items, 'b');
ok(s.list[0].bad === 0, 'closed');

console.log('== c: SVG');
await boot(); await open();
await page.selectOption('[data-t-field="source"]', 'drawing');
await page.setInputFiles('[data-t-svg]', SVG);
await found(2);
ok(/2 outline\(s\) found/.test(await text('[data-t-src-msg]')) && /Open path 1 left out/.test(await text('[data-t-src-msg]')), 'two outlines, the open path named: ' + await text('[data-t-src-msg]'));
await page.screenshot({ path: path.join(OUT, 'c-svg.png') });

console.log('== f: two tools dragged over each other');
const centre = async (i) => page.evaluate((i) => {
  const cv = document.querySelector('[data-t-preview]'), v = JSON.parse(cv.dataset.view), bb = cv.getBoundingClientRect();
  return { v, bb: { x: bb.x, y: bb.y, k: bb.width / cv.width } };
}, i);
const pos = async (i) => { await page.click(`[data-t-pick="${i}"]`); return [parseFloat(await page.inputValue('[data-t-tool="x"]')), parseFloat(await page.inputValue('[data-t-tool="y"]'))]; };
const p0 = await pos(0), p1 = await pos(1);
await page.locator('[data-t-preview]').scrollIntoViewIfNeeded();
const { v, bb } = await centre(0);
const scr = ([x, y]) => [bb.x + (v.ox + x * v.k) * bb.k, bb.y + (v.oy - y * v.k) * bb.k];
// grab tool 2 a little off its middle (its name is there) and put it onto tool 1
await page.mouse.move(...scr([p1[0] + 2, p1[1] - 2])); await page.mouse.down(); await page.mouse.move(...scr([p0[0] + 2, p0[1] - 2]), { steps: 8 }); await page.mouse.up();
await page.waitForTimeout(400);
ok(/run into each other/.test(await text('[data-t-err]')), 'refused in words: ' + await text('[data-t-err]'));
await page.click('[data-t-apply]'); await page.waitForTimeout(500);
ok(await page.isVisible(DLG), 'Make does nothing while they overlap');
await page.screenshot({ path: path.join(OUT, 'f-overlap.png') });
await page.click('[data-t-arrange]'); await page.waitForTimeout(400);
ok(!(await text('[data-t-err]')), 'Arrange takes them apart: ' + await text('[data-t-err]'));
// the round handle turns, a white dot moves the recess
await page.click('[data-t-pick="0"]');
const marks = () => page.evaluate(() => { const cv = document.querySelector('[data-t-preview]'), r = cv.getBoundingClientRect(), m = JSON.parse(cv.dataset.marks), s = ([x, y]) => [r.x + 1 + x * (r.width - 2) / cv.width, r.y + 1 + y * (r.height - 2) / cv.height]; return { turn: m.turn && s(m.turn), recess: m.recess.map((l) => l.map(s)) }; });
const drag = async (from, dx, dy) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400); };
await page.locator('[data-t-preview]').scrollIntoViewIfNeeded();
await drag((await marks()).turn, 70, 40);
ok((await page.inputValue('[data-t-tool="angle"]')) !== '0°', 'the handle turns the tool: ' + await page.inputValue('[data-t-tool="angle"]'));
await page.fill('[data-t-tool="angle"]', '0'); await page.dispatchEvent('[data-t-tool="angle"]', 'change'); await page.waitForTimeout(300);
await page.locator('[data-t-preview]').scrollIntoViewIfNeeded();
const d0 = (await marks()).recess[0][0];
await drag(d0, -45, 0);
const d1 = (await marks()).recess[0][0];
ok(Math.hypot(d1[0] - d0[0], d1[1] - d0[1]) > 20, 'the recess is dragged along the outline: ' + d0.map(Math.round) + ' to ' + d1.map(Math.round));
// turn by typing, mirror, a second recess, dragging the recess, Fit tray to tools
await page.click('[data-t-pick="1"]');
await page.fill('[data-t-tool="angle"]', '15'); await page.dispatchEvent('[data-t-tool="angle"]', 'change');
await page.check('[data-t-tool="mirror"]');
await page.selectOption('[data-t-field="recess"]', '2');
await page.click('[data-t-fit]'); await page.waitForTimeout(400);
ok((await page.inputValue('[data-t-field="l"]')) !== '220 mm' && !(await text('[data-t-err]')), 'Fit tray to tools: ' + await page.inputValue('[data-t-field="l"]') + ' × ' + await page.inputValue('[data-t-field="w"]') + ' ' + await text('[data-t-err]'));
await page.click('[data-t-remove]'); await found(1);
ok(true, 'Remove takes a tool off');
await cancel();

console.log('== e: grid block');
await boot(); await open();
await page.setInputFiles('[data-t-photo]', PNG);
await found(3);
await page.selectOption('[data-t-field="kind"]', 'block'); await page.waitForTimeout(300);
await set('u', 5); await set('v', 3); await set('n', 4);
await page.click('[data-t-arrange]'); await page.waitForTimeout(400);
ok(!(await text('[data-t-err]')), 'fits in 5 × 3 units: ' + await text('[data-t-err]'));
await page.screenshot({ path: path.join(OUT, 'e-block-window.png') });
await make();
s = await trays();
ok(s.list[0].bad === 0 && Math.abs(s.list[0].size[0] - 209.5) < 0.01 && Math.abs(s.list[0].size[1] - 125.5) < 0.01 && Math.abs(s.list[0].size[2] - 28) < 0.01, 'block 209.5 × 125.5 × 28, closed: ' + s.list[0].size.map((x) => x.toFixed(2)));
const both = await page.evaluate(async () => {
  const PS = await import('/assets/apps/modelcraft/dev/print-solid.js'), S = await import('/assets/apps/modelcraft/dev/solids.js'), G = await import('/assets/apps/modelcraft/dev/grid-bin-solid.js');
  const M = await S.manifold();
  const [plate] = G.baseplateSolids({ u: 5, v: 3, cut: (k, c) => PS.booleanTris(M, [k], [c], 'subtract'), join: (l) => PS.booleanTris(M, l, [], 'union') });
  const A = window.__tris[0].map((t) => t.map((p) => [p[0] + 105, p[1] + 63, p[2] + G.GRID.seat]));
  return G.volume(A) + G.volume(plate.tris) - G.volume(PS.booleanTris(M, [A, plate.tris], [], 'union'));
});
ok(Math.abs(both) < 0.5, 'on a 5 × 3 baseplate with no overlap (' + both.toFixed(3) + ' mm³)');

console.log('== g: saved, opened again, changed');
await boot(); await open();
await page.setInputFiles('[data-t-photo]', PNG);
await found(3);
await make();
// move and colour it, save to the file form and read it back
await page.evaluate(() => { const m = window.modelcraft.model, [iid] = [...m.root.insts.keys()]; m.change('move', (mm) => { const i = mm.root.insts.get(iid); i.m = i.m.slice(); i.m[12] = 0.3; i.m[13] = 0.1; i.color = '#cc3333'; }); const j = JSON.stringify(m.toJSON()); m.load(JSON.parse(j)); window.modelcraft.afterHistory(); });
await page.waitForTimeout(600);
s = await trays();
const before = s.list[0];
ok(before.made?.items.length === 3 && before.made.source === 'tools.png', 'after reopening the record is there: ' + before.made?.source);
const pick = () => page.evaluate(() => { const [iid] = [...window.modelcraft.model.root.insts.keys()]; window.modelcraft.host.setSel([{ t: 'i', id: iid }]); window.modelcraft.afterHistory(); });
await pick();
await page.waitForSelector('[data-tray-change]', { timeout: 30000 });
await page.screenshot({ path: path.join(OUT, 'g-card.png') });
await page.click('[data-tray-change]');
await page.waitForSelector(DLG + '[open]', { timeout: 60000 });
await found(3);
ok((await page.inputValue('[data-t-field="clearance"]')) === '0.5 mm', 'the window opens with the settings');
const u0 = (await trays()).undo;
await set('clearance', 1);
await make();
s = await trays();
const after = s.list[0];
const perimeter = before.made.items.reduce((a, it) => a + it.pts.reduce((q, p, i) => q + Math.hypot(it.pts[(i + 1) % it.pts.length][0] - p[0], it.pts[(i + 1) % it.pts.length][1] - p[1]), 0), 0);
const grew = (before.vol - after.vol) / 15;
ok(s.list.length === 1 && after.bad === 0 && after.made.settings.clearance === 1 && after.m === before.m && after.name === before.name && s.undo === u0 + 1, 'Update: same place and name, one undo step', JSON.stringify({ n: s.list.length, same: after.m === before.m, u: [u0, s.undo] }));
ok(grew > 0.35 * perimeter && grew < 0.55 * perimeter, 'the pockets grew by 0.5 all round: ' + grew.toFixed(0) + ' mm² for ' + perimeter.toFixed(0) + ' mm of outline');
ok(await page.evaluate(() => [...window.modelcraft.model.root.insts.values()][0].color) === '#cc3333', 'the material stays');
await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); });
s = await trays();
ok(s.list.length === 1 && Math.abs(s.list[0].vol - before.vol) < 1 && s.list[0].made.settings.clearance === 0.5, 'one Undo returns the old tray');
// edited by hand: asks first
await page.evaluate(() => { const m = window.modelcraft.model, inst = [...m.root.insts.values()][0]; m.change('edit', (mm) => { const d = mm.def(inst.def); const [vid, p] = [...d.verts][0]; d.verts.set(vid, [p[0], p[1], p[2] + 0.001]); }); window.modelcraft.afterHistory(); });
await pick();
await page.waitForSelector('[data-tray-change]');
await page.click('[data-tray-change]');
await page.waitForTimeout(600);
ok(await page.isVisible('[data-tray-rebuild]') && !(await page.isVisible(DLG)), 'a tray changed by hand asks before it is rebuilt');
await page.click('[data-tray-rebuild]');
await page.waitForSelector(DLG + '[open]', { timeout: 60000 });
await cancel();
}
if (!process.argv.includes('--no-holes')) {
console.log('== h: MW.1589, magnet and screw holes under the feet of a block insert');
  const ONE = path.join(OUT, 'one.svg');
  fs.writeFileSync(ONE, '<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="30mm" viewBox="0 0 60 30"><rect x="5" y="5" width="50" height="10"/></svg>');
  await boot(); await open();
  await page.selectOption('[data-t-field="source"]', 'drawing');
  await page.setInputFiles('[data-t-svg]', ONE);
  await found(1);
  const vis = (k) => page.isVisible(`[data-t-row="${k}"]`);
  ok(!(await vis('holes')) && !(await vis('magnetD')), 'a tray shows no hole rows');
  await page.selectOption('[data-t-field="kind"]', 'block'); await page.waitForTimeout(300);
  await set('u', 2); await set('v', 1); await set('n', 4); await set('depth', 10);
  await page.selectOption('[data-t-field="recess"]', '0'); await page.click('[data-t-arrange]'); await page.waitForTimeout(400);
  ok(await vis('holes') && !(await vis('magnetD')) && !(await vis('screwH')) && (await page.inputValue('[data-t-field="holes"]')) === 'none', 'a block shows Holes (none), no sizes yet');
  await page.selectOption('[data-t-field="holes"]', 'magnet'); await page.waitForTimeout(300);
  ok(await vis('magnetD') && await vis('magnetH') && !(await vis('screwD')), 'magnets: the magnet sizes only');
  ok((await page.inputValue('[data-t-field="magnetD"]')) === '6.5 mm' && (await page.inputValue('[data-t-field="magnetH"]')) === '2.4 mm', 'the bin sizes to start');
  await page.screenshot({ path: path.join(OUT, 'h-window.png') });
  const places = []; for (const cx of [-21, 21]) for (const sx of [-13, 13]) for (const sy of [-13, 13]) places.push([cx + sx, sy]);
  // for each hole place: the distinct corners at height z on a circle of radius r
  const rings = (z, r) => page.evaluate(([places, z, r]) => places.filter((p) => new Set(window.__tris[0].flat().filter((v) => Math.abs(v[2] - z) < 2e-3 && Math.abs(Math.hypot(v[0] - p[0], v[1] - p[1]) - r) < 3e-3).map((v) => v.map((x) => Math.round(x * 100)).join())).size >= 24).length, [places, z, r]);
  await make();
  let s = await trays();
  const t0 = s.list[0];
  ok(s.list.length === 1 && t0.bad === 0, 'closed solid with magnet holes', JSON.stringify({ bad: t0?.bad }));
  ok(await rings(0, 3.25) === 8 && await rings(2.4, 3.25) === 8, '8 round holes, 6.5 across and 2.4 deep, at the bin places');
  const depthAt = await heightAt(0, -34, -13);
  ok(depthAt !== null, 'surface under the first hole column: ' + depthAt);
  const pick = () => page.evaluate(() => { const [iid] = [...window.modelcraft.model.root.insts.keys()]; window.modelcraft.host.setSel([{ t: 'i', id: iid }]); window.modelcraft.afterHistory(); });
  const card = async () => { await pick(); await page.waitForSelector('[data-tray-change]', { timeout: 30000 }); return (await page.locator('[data-tray-holes]').count()) ? page.textContent('[data-tray-holes]') : ''; };
  const change = async () => { await pick(); await page.waitForSelector('[data-tray-change]', { timeout: 30000 }); await page.click('[data-tray-change]'); await page.waitForSelector(DLG + '[open]', { timeout: 60000 }); await found(1); };
  let line = await card();
  ok(line === '8 magnet holes, 6.5 × 2.4 mm', 'the card says 8: ' + line);
  await page.screenshot({ path: path.join(OUT, 'h-card.png') });
  // the underside, to look at
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('camera.bottom'); window.ccInput.run('camera.extents'); });
  await page.waitForTimeout(1500); await tidy();
  await page.screenshot({ path: path.join(OUT, 'h-under-magnet.png') });
  await change();
  await page.selectOption('[data-t-field="holes"]', 'both'); await page.waitForTimeout(300);
  ok(await vis('screwD') && await vis('screwH') && (await page.inputValue('[data-t-field="screwD"]')) === '3 mm' && (await page.inputValue('[data-t-field="screwH"]')) === '6 mm', 'both: screw sizes of the bin');
  await make();
  s = await trays();
  ok(s.list[0].bad === 0 && await rings(2.4, 3.25) === 8 && await rings(6, 1.5) === 8, 'both: 8 magnet and 8 screw holes, closed');
  line = await card();
  ok(line === '16 holes: 8 magnet, 6.5 × 2.4 mm, and 8 screw, 3 × 6 mm', 'the card says 16: ' + line);
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('camera.bottom'); window.ccInput.run('camera.extents'); });
  await page.waitForTimeout(1500); await tidy();
  await page.screenshot({ path: path.join(OUT, 'h-under-both.png') });
  // a deep pocket with screw depth 12: refused in words
  await change();
  await set('screwH', 12); await set('depth', 20);
  const why = await text('[data-t-err]');
  ok(/holes under the feet are 12 mm deep/.test(why) && /8 mm above the bottom/.test(why) && /12\.6 mm or more/.test(why) && /shallower/.test(why), 'refused in words: ' + why);
  await page.click('[data-t-apply]'); await page.waitForTimeout(500);
  ok(await page.isVisible(DLG), 'Update does nothing while refused');
  await page.screenshot({ path: path.join(OUT, 'h-refused.png') });
  await cancel();
  // save, reopen: holes and sizes are back
  await page.evaluate(() => { const m = window.modelcraft.model; const j = JSON.stringify(m.toJSON()); m.load(JSON.parse(j)); window.modelcraft.afterHistory(); });
  await page.waitForTimeout(600);
  line = await card();
  s = await trays();
  ok(line.startsWith('16 holes') && s.list[0].made.settings.holes === 'both' && s.list[0].bad === 0, 'after save and reopen: ' + line);
  await change();
  ok((await page.inputValue('[data-t-field="holes"]')) === 'both' && (await page.inputValue('[data-t-field="screwH"]')) === '6 mm', 'the window has the holes back');
  await cancel();
  // STL: the holes are in the file
  await page.evaluate(() => window.ccInput.run('export.print3d'));
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="stl"]')]);
  const stl = path.join(OUT, 'holes.stl'); await dl.saveAs(stl);
  await page.click('dialog.mc-dialog button[data-key="cancel"]').catch(() => {});
  const buf = fs.readFileSync(stl), nt = buf.readUInt32LE(80), vs = [];
  for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) vs.push([0, 1, 2].map((a) => buf.readFloatLE(84 + 50 * i + 12 + 12 * k + 4 * a)));
  const lo = [0, 1, 2].map((a) => vs.reduce((m, v) => Math.min(m, v[a]), Infinity)), hi = [0, 1, 2].map((a) => vs.reduce((m, v) => Math.max(m, v[a]), -Infinity));
  // the file may be moved on the plate: places are taken from the middle of its box, heights from its bottom
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const at = (z, r) => places.filter((p) => new Set(vs.filter((v) => Math.abs(v[2] - lo[2] - z) < 2e-3 && Math.abs(Math.hypot(v[0] - mid[0] - p[0], v[1] - mid[1] - p[1]) - r) < 3e-3).map((v) => v.map((x) => Math.round(x * 100)).join())).size >= 24).length;
  ok(buf.length === 84 + 50 * nt && at(0, 3.25) === 8 && at(2.4, 3.25) === 8 && at(6, 1.5) === 8, 'the saved STL has the holes (' + nt + ' triangles)');
  // an old record (no hole fields) opens unchanged
  const was = await trays();
  await page.evaluate(() => {
    const m = window.modelcraft.model, j = m.toJSON();
    const strip = (o) => { if (o && typeof o === 'object') { if (o.tray?.settings) for (const k of ['holes', 'magnetD', 'magnetH', 'screwD', 'screwH']) delete o.tray.settings[k]; Object.values(o).forEach(strip); } };
    strip(j); window.__stripped = JSON.stringify(j).includes('"holes"') === false; m.load(JSON.parse(JSON.stringify(j))); window.modelcraft.afterHistory();
  });
  await page.waitForTimeout(600);
  const old = await trays();
  line = await card();
  ok(await page.evaluate(() => window.__stripped) && line === '' && old.list[0].made.settings.holes === 'none' && Math.abs(old.list[0].vol - was.list[0].vol) < 1e-6, 'a record without the field opens with its shape unchanged and reads as none');
  await change();
  ok((await page.inputValue('[data-t-field="holes"]')) === 'none', 'its window says none');
  // not a block any more: no rows, no holes
  await page.selectOption('[data-t-field="holes"]', 'both');
  await page.selectOption('[data-t-field="kind"]', 'tray'); await page.waitForTimeout(300);
  ok(!(await vis('holes')) && !(await vis('magnetD')) && !(await vis('screwD')), 'a tray: no hole rows');
  await set('l', 100); await set('w', 50); await set('h', 25);
  await page.click('[data-t-arrange]'); await page.waitForTimeout(300);
  await make();
  s = await trays();
  line = await card();
  ok(s.list[0].bad === 0 && line === '' && await rings(2.4, 3.25) === 0, 'a tray that is not a block has no holes');
}
ok(!errors.length, 'no errors in the console', errors.slice(0, 3).join(' | '));

await browser.close();
console.log(`browser-tool-tray: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
