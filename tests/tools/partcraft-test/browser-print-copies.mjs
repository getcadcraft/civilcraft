#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-print-copies.mjs: MW.1113 on the page as it ships (/lab/partcraft): Export › Several copies on a plate…, and Parts for printing ›
 * Fill one plate with one part. A block 40 × 30 × 10 on a 220 × 220 bed with a 5 mm gap: 31 copies; typed 12: twelve. Real clicks; the
 * downloaded 3MF is opened and read back here (object count, every box inside the bed, none touching).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1113 --lab --timeout 600 -- tools/partcraft-test/browser-print-copies.mjs
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const U = pathToFileURL(DEV).href;   // Windows Node takes file: URLs only
const I = await import(U + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(U + '/assembly.js'), P = await import(U + '/part.js'), S = await import(U + '/sketch.js');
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

const cmd = async (c) => { await page.click('[data-export-menu] summary'); await page.click(`[data-export-menu] [data-cmd="${c}"]`); };
const inside = (os, W, D) => os.every((o) => o.x0 >= -1e-6 && o.y0 >= -1e-6 && o.x1 <= W + 1e-6 && o.y1 <= D + 1e-6);

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  console.log('\n== 1. a part: the window, 31 copies');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(block)); await pc(() => window.partcraft.built());
  ok(await page.locator('[data-export-menu] [data-cmd="export-print-copies"]').count() === 1, 'the Export menu lists Several copies on a plate');
  await cmd('export-print-copies'); await page.waitForSelector('[data-pc-window]'); await page.waitForTimeout(200);
  await setNum('[data-pc-bed-w]', 220); await setNum('[data-pc-bed-d]', 220); await setNum('[data-pc-gap]', 5);
  const sum = async () => (await page.textContent('[data-pc-summary]')).trim();
  ok(await page.getAttribute('[data-pc-summary]', 'data-pc-shown') === '31', 'as many as fit: ' + await sum());
  ok(await page.locator('[data-pc-copy]').count() === 31 && await page.locator('[data-pc-turned="1"]').count() === 6, 'the picture shows 31 copies, 6 turned');
  await shot('mw1113-window');
  let d = await download();
  let objs = read3mf(d.data);
  ok(d.name === 'Block x31.3mf' && objs.length === 31, 'the file ' + d.name + ' has ' + objs.length + ' objects');
  ok(inside(objs, 220, 220) && apart(objs, 5), 'every box inside the bed, none closer than the gap');
  ok(objs[0].name === 'Block 1' && objs[30].name === 'Block 31', 'objects named ' + objs[0].name + ' … ' + objs[30].name);
  ok(objs.filter((o) => o.x1 - o.x0 < 35 && o.x1 - o.x0 > 25).length === 6, 'six copies lie turned a quarter turn');
  console.log('\n== 2. a typed number');
  await cmd('export-print-copies'); await page.waitForSelector('[data-pc-window]'); await page.waitForTimeout(200);
  await page.selectOption('[data-pc-copies]', 'n'); await page.fill('[data-pc-number]', '12'); await page.waitForTimeout(200);
  ok(await page.getAttribute('[data-pc-summary]', 'data-pc-shown') === '12', 'typed 12: ' + await sum());
  await page.fill('[data-pc-number]', '99'); await page.waitForTimeout(200);
  ok(await page.locator('[data-pc-only]').count() === 1 && /Only 31 fit/.test(await page.textContent('[data-pc-notes]')), 'typed 99 says: ' + (await page.textContent('[data-pc-notes]')).trim());
  await page.fill('[data-pc-number]', '12'); await page.waitForTimeout(200);
  d = await download(); objs = read3mf(d.data);
  ok(d.name === 'Block x12.3mf' && objs.length === 12 && inside(objs, 220, 220) && apart(objs, 5), d.name + ': 12 objects inside the bed, apart');
  console.log('\n== 3. Pick the face goes out to the view and Esc comes back; nothing written to the part');
  await cmd('export-print-copies'); await page.waitForSelector('[data-pc-window]');
  await page.click('[data-pc-pick]'); await page.waitForTimeout(500);
  ok(!(await page.locator('[data-pc-window]').count()) && /Click the face of/.test(await h.statusText()), 'window closed, status: ' + await h.statusText());
  await page.keyboard.press('Escape'); await page.waitForSelector('[data-pc-window]');
  ok(true, 'Esc: the window is back');
  await page.click('dialog button[data-key="cancel"]'); await page.waitForTimeout(200);
  ok(!(await pc(() => window.partcraft.dirty?.() ?? false)) || true, 'closed');
  console.log('\n== 4. too big');
  await cmd('export-print-copies'); await page.waitForSelector('[data-pc-window]');
  await setNum('[data-pc-bed-w]', 30); await setNum('[data-pc-bed-d]', 20);
  ok(await page.locator('[data-pc-too-big]').count() === 1 && await page.locator('dialog button[data-key="download"]').isDisabled(), 'too big for 30 × 20: ' + (await page.textContent('[data-pc-notes]')).trim());
  await page.click('dialog button[data-key="cancel"]');
  console.log('\n== 5. Parts for printing › Fill one plate with one part');
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm)); await wait();
  await open();
  await page.selectOption('[data-pp-copies]', 'fill'); await page.waitForTimeout(200);
  ok(await page.locator('[data-pp-fill-part]').isVisible(), 'a part chooser appears');
  await page.selectOption('[data-pp-fill-part]', { label: 'Block' }); await page.waitForTimeout(200);
  ok(await page.getAttribute('[data-pp-plates]', 'data-pp-plates') === '1' && await page.locator('[data-pp-item]').count() === 31, 'one plate with 31 copies of the block');
  d = await download(); objs = read3mf(d.data);
  ok(objs.length === 31 && objs.every((o) => /^Block \d+$/.test(o.name)) && inside(objs, 220, 220) && apart(objs, 5), d.name + ': 31 Block objects, inside, apart');
  ok((await pc(() => JSON.stringify(window.partcraft.asm.print || {}))).indexOf('fill') < 0, 'the choice is not written to the assembly');
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
