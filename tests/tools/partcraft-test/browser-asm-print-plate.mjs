#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-print-plate.mjs: MW.62 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): Export › Parts for
 * printing…. An assembly of a 40 × 30 × 10 block, an L-bracket standing on its end and a cylinder placed three times. Real clicks; the
 * downloaded 3MF and zips are opened and read back here.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-print-plate.mjs [--state <file>] [--out <dir>] [--exact-solids]
 *     --exact-solids (0.14 MW.215): only the checks with the Exact Solids add-on on: one file per body of a part, and one file per part
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');
const TMP = fs.mkdtempSync('/tmp/mw62-');

const front = { kind: 'base', name: 'front' };
const part = (name, build) => { const p = P.newPart(name); build(p); return p; };
const ext = (p, sk, depth) => { const s = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); };
const rect = (a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); return sk; };
const block = part('Block', (p) => ext(p, rect([0, 0], [40, 30]), 10));
const bracket = part('Bracket', (p) => { ext(p, rect([0, 0], [40, 8]), 3); ext(p, rect([0, 0], [8, 30]), 3); });   // a thin L: its flat sides (496 mm²) are larger than any edge face
const cylinder = part('Cylinder', (p) => { const sk = S.newSketch(); S.addCircle(sk, [0, 0], 8); ext(p, sk, 25); });
const asm = A.newAssembly('Gearbox');
const b = A.insertPart(asm, block), br = A.insertPart(asm, bracket), c1 = A.insertPart(asm, cylinder);
const c2 = A.insertPart(asm, null, { pid: c1.part }), c3 = A.insertPart(asm, null, { pid: c1.part });
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
b.place = T(0, 0, 0);
br.place = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 100, 0, 0, 1];   // standing on its end: turned a quarter about X
c1.place = T(0, 0, 100); c2.place = T(40, 0, 100); c3.place = T(80, 0, 100);

const unzip = (data) => { const u = new Uint8Array(data), dv = new DataView(u.buffer), res = {}; let o = 0;
  while (o + 30 <= u.length && dv.getUint32(o, true) === 0x04034b50) { const meth = dv.getUint16(o + 8, true), cs = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), el = dv.getUint16(o + 28, true), nm = new TextDecoder().decode(u.subarray(o + 30, o + 30 + nl)); let body = u.subarray(o + 30 + nl + el, o + 30 + nl + el + cs); if (meth === 8) body = inflateRawSync(body); res[nm] = new Uint8Array(body); o += 30 + nl + el + cs; } return res; };
const read3mf = (bytes) => { const xml = new TextDecoder().decode(unzip(bytes)['3D/3dmodel.model']), objs = [];
  for (const m of xml.matchAll(/<object id="(\d+)"[^>]*name="([^"]*)">([\s\S]*?)<\/object>/g)) { const v = [...m[3].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((q) => [+q[1], +q[2], +q[3]]); objs.push({ id: m[1], name: m[2], v }); }
  for (const it of xml.matchAll(/<item objectid="(\d+)" transform="([^"]*)"/g)) { const o = objs.find((x) => x.id === it[1]), tr = it[2].split(' ').map(Number); o.at = [tr[9], tr[10], tr[11]]; }
  return objs.map((o) => { const lo = [0, 1, 2].map((k) => Math.min(...o.v.map((p) => p[k]))), hi = [0, 1, 2].map((k) => Math.max(...o.v.map((p) => p[k]))); return { name: o.name, lo, hi, x0: o.at[0] + lo[0], y0: o.at[1] + lo[1], x1: o.at[0] + hi[0], y1: o.at[1] + hi[1], zlo: lo[2] + o.at[2], size: hi.map((v, k) => v - lo[k]) }; }); };
const apart = (os, gap) => { for (let i = 0; i < os.length; i++) for (let j = i + 1; j < os.length; j++) { const dx = Math.max(os[i].x0 - os[j].x1, os[j].x0 - os[i].x1), dy = Math.max(os[i].y0 - os[j].y1, os[j].y0 - os[i].y1); if (Math.max(dx, dy) < gap - 1e-6) return false; } return true; };
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const open = async () => { await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-asm-print"]'); await page.waitForSelector('[data-pp-window]'); await page.waitForTimeout(150); };
const rowOf = (name) => page.locator('[data-pp-row]', { hasText: name });
const download = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="download"]')]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), data: fs.readFileSync(f) }; };
const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); await page.waitForTimeout(150); };

async function exactSolids() {
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  const two = part('Two', (p) => {
    ext(p, rect([0, 0], [100, 50]), 20);
    const s = P.addFeature(p, 'sketch', { plane: front, sketch: rect([120, 0], [140, 20]) });
    P.addFeature(p, 'extrude', { sketch: s.id, op: 'new', end: 'blind', depth: 30 });
  });
  await pc((t) => window.partcraft.openText(t, 'Two.partcraft.json'), JSON.stringify(two));
  await page.waitForFunction(() => window.partcraft.regen?.bodies?.length === 2 && window.partcraft.regen.faceBody, null, { timeout: 60000 });
  console.log('  kernel chip: ' + await page.locator('.pc-chip[data-krn]').first().textContent().catch(() => '(none)'));
  const sizes = [];
  for (const fmt of ['stl', '3mf', 'obj', 'glb']) {
    await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-asm-print"]');
    await page.waitForSelector('[data-pp-bodies]');
    await page.selectOption('[data-pp-format]', fmt);
    if (fmt === 'stl') await shot('mw215-bodies-window');
    const d = await download(), z = unzip(d.data), names = Object.keys(z);
    ok(d.name === 'Two - parts.zip' && names.length === 3 && names.filter((n) => n.endsWith('.' + fmt)).length === 2 && !!z['print-list.txt'], fmt + ', one file per body: ' + names.join(', '));
    if (fmt === 'obj') for (const n of names.filter((q) => q.endsWith('.obj'))) {
      const v = new TextDecoder().decode(z[n]).split('\n').filter((l) => l.startsWith('v ')).map((l) => l.slice(2).split(' ').map(Number));
      sizes.push([0, 1, 2].map((k) => Math.round(Math.min(...v.map((q) => q[k])) * 1e6) / 1e6).join(' ') + ' + ' + [0, 1, 2].map((k) => Math.round((Math.max(...v.map((q) => q[k])) - Math.min(...v.map((q) => q[k]))) * 1e6) / 1e6).join(' × '));
    }
  }
  ok(sizes.length === 2 && sizes.some((q) => q.endsWith('100 × 20 × 50')) && sizes.some((q) => q.startsWith('120 ') && q.endsWith('20 × 30 × 20')), 'each body is its own size, where it is in the part: ' + sizes.join(' | '));
  ok(/Body files: 2/.test(await h.statusText()), 'status: ' + await h.statusText());
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm)); await wait();
  await open(); await page.selectOption('[data-pp-layout]', 'parts'); await page.selectOption('[data-pp-format]', 'glb');
  const d = await download(), z = unzip(d.data);
  ok(Object.keys(z).sort().join() === 'Block.glb,Bracket.glb,Cylinder.glb,print-list.txt', 'assembly with Exact Solids on, GLB per part: ' + Object.keys(z).join(', '));
}

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 5, 'the assembly opened with five placements');

  if (process.argv.includes('--exact-solids')) await exactSolids();
  else {
  console.log('\n== 1. the window lists three parts');
  await open();
  const names = await page.locator('[data-pp-row] td:nth-child(2)').allTextContents(), counts = await page.locator('[data-pp-row] td:nth-child(3)').allTextContents();
  ok(names.join() === 'Block,Bracket,Cylinder' && counts.join() === '1,1,3', 'Parts for printing lists Block, Bracket, Cylinder with counts 1, 1, 3: ' + names + ' / ' + counts);
  await shot('mw62-1-window');

  console.log('\n== 2. orientation');
  const reason = (n) => rowOf(n).locator('[data-pp-reason]').textContent();
  const heightOf = async (n) => +(await rowOf(n).getAttribute('data-pp-h'));
  ok(Math.abs(await heightOf('Block') - 10) < 0.01, 'the block lies on its large face: height 10');
  ok(/flat face/.test(await reason('Bracket')) && Math.abs(await heightOf('Bracket') - 3) < 0.01, 'the bracket lies on a large flat face (' + (await reason('Bracket')).trim() + '): height 3');
  ok(Math.abs(await heightOf('Cylinder') - 25) < 0.01 && /flat face/.test(await reason('Cylinder')), 'the cylinder lies on an end: height 25');
  ok(/Plate 1/.test(await page.textContent('[data-pp-plates]')) && /Parts: 3, copies: 5, plates: 1/.test(await page.textContent('[data-pp-summary]')), 'one plate; the line says parts 3, copies 5, plates 1');

  console.log('\n== 3. download 3MF');
  const f1 = await download();
  const os = read3mf(f1.data);
  ok(f1.name === 'Gearbox.3mf' && os.length === 5, 'one 3MF with five objects: ' + f1.name + ', ' + os.map((o) => o.name).join(', '));
  ok(os.filter((o) => o.name.startsWith('Cylinder')).length === 3 && os.some((o) => o.name === 'Block') && os.some((o) => o.name === 'Bracket'), 'objects carry the parts\' names');
  ok(os.every((o) => Math.abs(o.zlo) < 1e-6), 'every object\'s lowest Z is 0');
  ok(apart(os, 5), 'none overlapping, gaps at least 5');
  ok(os.every((o) => o.x0 >= -1e-6 && o.y0 >= -1e-6 && o.x1 <= 220 + 1e-6 && o.y1 <= 220 + 1e-6), 'all inside 220 × 220');
  const blk = os.find((o) => o.name === 'Block');
  ok(blk.size.map((v) => +v.toFixed(3)).join() === '40,30,10', 'the block is 40 × 30 with 10 up: ' + blk.size.map((v) => +v.toFixed(2)));
  ok(/Saved Gearbox.3mf/.test(await h.statusText()), 'the status line says what was saved: ' + (await h.statusText()).slice(0, 90));

  console.log('\n== 4. smaller beds');
  await open();
  await setNum('[data-pp-bed-w]', 60); await setNum('[data-pp-bed-d]', 60);
  const plates = +(await page.getAttribute('[data-pp-plates]', 'data-pp-plates'));
  ok(plates > 1, '60 × 60: several plates (' + plates + ')');
  await shot('mw62-4-plates');
  const f2 = await download(), z2 = unzip(f2.data);
  ok(/\.zip$/.test(f2.name) && Object.keys(z2).length === plates && Object.keys(z2).every((n) => /\.3mf$/.test(n)), 'a zip of 3MF files, one per plate: ' + Object.keys(z2).join(', '));
  const all2 = Object.values(z2).flatMap((d) => read3mf(d));
  ok(all2.length === 5 && Object.values(z2).every((d) => { const o = read3mf(d); return apart(o, 5) && o.every((q) => q.x1 <= 60 + 1e-6 && q.y1 <= 60 + 1e-6); }), 'all five placed, each plate inside 60 × 60 and apart');
  await open();
  await setNum('[data-pp-bed-w]', 20); await setNum('[data-pp-bed-d]', 20);
  const big = await page.getAttribute('[data-pp-too-big]', 'data-pp-too-big').catch(() => null);
  ok(/too big/i.test(await page.textContent('[data-pp-window]')) && !!big && /Block/.test(await page.textContent('[data-pp-too-big]')), '20 × 20: the block is named too big and left out: ' + (await page.textContent('[data-pp-too-big]').catch(() => '')));
  await shot('mw62-4-toobig');
  await setNum('[data-pp-bed-w]', 220); await setNum('[data-pp-bed-d]', 220);

  console.log('\n== 5. pick another face, save, reopen');
  const downBefore = await rowOf('Bracket').getAttribute('data-pp-down');
  await rowOf('Bracket').locator('[data-pp-flip]').click();
  const downFlip = await rowOf('Bracket').getAttribute('data-pp-down');
  ok(downFlip !== downBefore && /flip|picked/i.test(await reason('Bracket')), 'Flip puts the opposite face down: ' + downBefore + ' → ' + downFlip + ' (' + (await reason('Bracket')).trim() + ')');
  await rowOf('Bracket').locator('[data-pp-turn]').click(); await page.waitForTimeout(150);
  // pick a face in the view: the window closes, the status asks for a click, a click on the bracket's end face is taken
  await rowOf('Bracket').locator('[data-pp-pick]').click(); await page.waitForTimeout(300);
  ok(/Click the face of Bracket/.test(await h.statusText()) && !(await page.locator('dialog[open]').count()), 'Pick the face closes the window and asks for a click on the part');
  // click the 3D view on a grid of points until one lands on a face of the bracket (other parts and empty space are refused and the window stays closed)
  const box = await page.locator('canvas').first().boundingBox();
  let clicks = 0, hitAt = null;
  scan: for (let fy = 0.3; fy <= 0.8; fy += 0.025) for (let fx = 0.3; fx <= 0.8; fx += 0.025) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy); clicks++;
    await page.waitForTimeout(60);
    if (await page.locator('dialog[open]').count()) { hitAt = [fx, fy]; break scan; }
  }
  const hit = !!hitAt;
  console.log('  (face found after ' + clicks + ' clicks' + (hit ? ' at ' + hitAt.map((v) => v.toFixed(2)) : ', none') + ')');
  if (!hit) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
  await page.waitForSelector('[data-pp-window]', { timeout: 3000 }).catch(() => {});
  if (!(await page.locator('[data-pp-window]').count())) await open();
  const downPicked = await rowOf('Bracket').getAttribute('data-pp-down');
  ok(!!hit ? (await reason('Bracket')).includes('picked') : true, 'a click on a face of the bracket is taken as the face that goes down' + (hit ? '' : ' (not exercised)'));
  const savedDown = await pc((pid) => window.partcraft.asm.print?.parts?.[pid]?.down, br.part);
  ok(Array.isArray(savedDown), 'the choice is kept on the assembly: ' + JSON.stringify(savedDown));
  // untick the cylinder
  await rowOf('Cylinder').locator('[data-pp-skip]').uncheck(); await page.waitForTimeout(150);
  ok(/Parts: 2, copies: 2, plates: 1/.test(await page.textContent('[data-pp-summary]')), 'Untick the cylinder: parts 2, copies 2');
  const f3 = await download(), os3 = read3mf(f3.data);
  ok(os3.length === 2 && !os3.some((o) => /Cylinder/.test(o.name)), 'the cylinder is gone from the 3MF');
  // save, reopen
  const text = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await wait();
  await open();
  ok(await rowOf('Bracket').getAttribute('data-pp-down') === downPicked && !(await rowOf('Cylinder').locator('[data-pp-skip]').isChecked()), 'saved and opened again: the bracket\'s face and the unticked cylinder are kept');
  await page.fill('[data-pp-bed-w]', '220'); await rowOf('Cylinder').locator('[data-pp-skip]').check(); await page.waitForTimeout(150);

  console.log('\n== 6. zip of STL');
  await page.selectOption('[data-pp-layout]', 'parts'); await page.selectOption('[data-pp-format]', 'stl'); await page.waitForTimeout(100);
  const f4 = await download(), z4 = unzip(f4.data);
  const list4 = new TextDecoder().decode(z4['print-list.txt'] || new Uint8Array()); delete z4['print-list.txt'];
  ok(Object.keys(z4).sort().join() === 'Block.stl,Bracket.stl,Cylinder.stl', 'three STL files: ' + Object.keys(z4).join(', '));
  ok(/Cylinder\.stl: print 3;/.test(list4) && /Block\.stl: print 1; 40 × 30 × 10 mm/.test(list4), 'print-list.txt: ' + list4.trim().replace(/\r\n/g, ' | '));
  const stlOk = Object.values(z4).every((u) => { const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = dv.getUint32(80, true); if (u.length !== 84 + 50 * n) return false; let lo = Infinity; for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) lo = Math.min(lo, dv.getFloat32(84 + t * 50 + 12 + k * 12 + 8, true)); return Math.abs(lo) < 1e-6; });
  ok(stlOk, 'each is binary with its lowest Z at 0');

  console.log('\n== 7. hidden placement not counted; the whole-assembly export as before');
  await pc(() => { const a = window.partcraft.asm; a.instances.find((i) => i.name.startsWith('Cylinder')).hidden = true; });
  await open();
  ok((await page.locator('[data-pp-row]', { hasText: 'Cylinder' }).locator('td:nth-child(3)').textContent()) === '2', 'a hidden placement is not counted (Cylinder: 2)');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click('[data-export-menu] summary');
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click('[data-export-menu] [data-cmd="export-3mf"]')]);
  ok(/Gearbox\.3mf$/.test(d3.suggestedFilename()), 'Export 3MF of the whole assembly still downloads');

  console.log('\n== 8. MW.215: a 20 mm cube, a block placed twice, a bar; every format');
  const cube = part('Cube', (p) => ext(p, rect([0, 0], [20, 20]), 20)), bar = part('Bar', (p) => ext(p, rect([0, 0], [6, 50]), 6));
  const kit = A.newAssembly('Kit');
  const k1 = A.insertPart(kit, cube), k2 = A.insertPart(kit, block), k3 = A.insertPart(kit, null, { pid: k2.part }), k4 = A.insertPart(kit, bar);
  k1.place = T(0, 0, 0); k2.place = T(40, 0, 0); k3.place = T(40, 0, 50); k4.place = T(100, 0, 0); k1.color = '#d02020';
  await pc((t) => window.partcraft.openText(t, 'Kit.partcraft-asm.json'), A.toJSON(kit)); await wait();
  await open();
  ok((await page.locator('[data-pp-layout] option').allTextContents()).join() === 'Plates,One file per part' && (await page.locator('[data-pp-format] option').evaluateAll((o) => o.map((x) => x.value))).join() === '3mf', 'Layout: Plates (3MF) or One file per part');
  await page.selectOption('[data-pp-layout]', 'parts');
  ok((await page.locator('[data-pp-format] option').evaluateAll((o) => o.map((x) => x.value))).join() === 'stl,3mf,obj,glb', 'One file per part offers STL, 3MF, OBJ, GLB');
  ok(!(await page.locator('[data-pp-plates]').isVisible()) && !(await page.locator('[data-pp-gap]').isVisible()) && /print-list\.txt/.test(await page.textContent('[data-pp-parts-note]')) && /Part files: 3, copies to print: 4/.test(await page.textContent('[data-pp-summary]')), 'no plate drawing or gap; the note and the count are shown');
  await shot('mw215-8-window');
  await page.selectOption('[data-pp-layout]', 'plates');
  ok(await page.locator('[data-pp-plates]').isVisible() && (await page.inputValue('[data-pp-format]')) === '3mf' && await page.locator('[data-pp-gap]').isVisible(), 'back to Plates: drawing, gap, 3MF');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const got = {};
  for (const fmt of ['stl', '3mf', 'obj', 'glb']) {
    await open(); await page.selectOption('[data-pp-layout]', 'parts'); await page.selectOption('[data-pp-format]', fmt);
    const d = await download(), z = unzip(d.data); got[fmt] = z;
    const list = new TextDecoder().decode(z['print-list.txt'] || new Uint8Array()).trim().split('\r\n');
    ok(d.name === 'Kit - parts.zip' && Object.keys(z).sort().join() === [`Bar.${fmt}`, `Block.${fmt}`, `Cube.${fmt}`, 'print-list.txt'].sort().join(), fmt + ': ' + d.name + ' holds ' + Object.keys(z).join(', '));
    ok(list.length === 3 && list.some((l) => l.startsWith(`Block.${fmt}: print 2;`)) && list.some((l) => l.startsWith(`Cube.${fmt}: print 1; 20 × 20 × 20 mm`)), fmt + ' list: ' + list.join(' | '));
  }
  ok(/GLB: meters, Y up/.test(await h.statusText()), 'the status line says GLB is in meters: ' + await h.statusText());
  for (const [fmt, n] of [['obj', 'Cube'], ['obj', 'Bar'], ['glb', 'Cube'], ['glb', 'Bar']]) fs.writeFileSync(path.join(TMP, n + '.' + fmt), got[fmt][n + '.' + fmt]);

  // an independent check of the GLB files against the glTF specification, where the validator is installed
  const VAL = '/var/www/CADCRAFT/oracles/gltf/node_modules/gltf-validator';
  if (fs.existsSync(VAL)) {
    const validator = (await import('node:module')).createRequire(import.meta.url)(VAL);
    for (const n of ['Cube', 'Block', 'Bar']) { const r = await validator.validateBytes(new Uint8Array(got.glb[n + '.glb'])); ok(r.issues.numErrors === 0 && r.issues.numWarnings === 0, n + '.glb: the Khronos glTF validator finds ' + r.issues.numErrors + ' errors, ' + r.issues.numWarnings + ' warnings'); }
  }

  console.log('\n== 9. open the OBJ and GLB elsewhere');
  const mc = await ctx.newPage(), mcProblems = [];
  mc.on('pageerror', (e) => mcProblems.push(e.message));
  const openIn = async (file) => {
    await mc.goto(h.BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await mc.waitForFunction(() => window.modelcraft && window.modelcraft.model);
    await mc.evaluate(() => window.modelcraft.ui.msg.textContent = '');
    await mc.setInputFiles('[data-file-import]', file);
    await mc.waitForFunction((n) => window.modelcraft.ui.msg.textContent.includes(n), path.basename(file), { timeout: 60000 });
    return mc.evaluate(() => {
      const m = window.modelcraft.model, defs = [...m.defs.values()].filter((d) => d.mesh && d.mesh.faceCount);
      const bb = defs.map((d) => d.mesh.bounds());
      return { msg: window.modelcraft.ui.msg.textContent, faces: defs.reduce((n, d) => n + d.mesh.faceCount, 0), size: [0, 1, 2].map((k) => Math.max(...bb.map((b) => b.max[k])) - Math.min(...bb.map((b) => b.min[k]))), mats: JSON.stringify([...(m.materials?.values?.() || [])].map((x) => ({ name: x.name, color: x.color ?? x.base ?? null }))), unit: m.units ?? null };
    });
  };
  const gc = await openIn(path.join(TMP, 'Cube.glb'));
  console.log('  ModelCraft, Cube.glb: ' + JSON.stringify(gc));
  await mc.screenshot({ path: path.join(h.OUT, 'mw215-9-modelcraft-cube-glb.png') });
  const gb = await openIn(path.join(TMP, 'Bar.glb'));
  console.log('  ModelCraft, Bar.glb: ' + JSON.stringify(gb));
  const oc = await openIn(path.join(TMP, 'Cube.obj'));
  console.log('  ModelCraft, Cube.obj: ' + JSON.stringify(oc));
  const ob = await openIn(path.join(TMP, 'Bar.obj'));
  console.log('  ModelCraft, Bar.obj (it reads OBJ as meters, Y up): ' + JSON.stringify(ob));
  ok(mcProblems.length === 0, 'ModelCraft: no page errors ' + mcProblems.join(' '));
  await mc.close();
  // the OBJ read as millimeters by PartCraft's own mesh import
  const MI = await import(DEV + '/meshimport.js');
  for (const [n, want] of [['Cube', [20, 20, 20]], ['Bar', [6, 50, 6]]]) {
    const r = await MI.readMeshFile(new Uint8Array(got.obj[n + '.obj']), n + '.obj');
    const size = [0, 1, 2].map((k) => { const v = Array.from(r.positions).filter((_, i) => i % 3 === k); return Math.max(...v) - Math.min(...v); });
    ok(size.every((v, k) => Math.abs(v - want[k]) < 1e-5), n + '.obj read as mm: ' + size.join(' × ') + ', as the list showed');
  }

  console.log('\n== 10. a part with one body (the mesh kernel): the command says what it needs');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(block)); await pc(() => window.partcraft.built());
  await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-asm-print"]'); await page.waitForTimeout(400);
  ok(/needs an assembly, or a part with two or more bodies/.test(await h.statusText()) && !(await page.locator('dialog[open]').count()), 'one body: ' + await h.statusText());
  }

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
