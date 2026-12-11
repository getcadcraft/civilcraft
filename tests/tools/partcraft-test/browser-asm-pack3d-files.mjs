#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-pack3d-files.mjs: 0.14 MW.442 on the page (https://getcadcraft.com/lab/partcraft): Pack in a volume with the printer's build volume as
 * the box and an STL file added as a part. A printer bed of 120 x 110 x 100 is set in the browser's settings; the window's button fills the three
 * box sizes from it; a 30 x 20 x 10 STL cube is added with 4 copies; packed; the downloaded 3MF holds the file's part four times, all inside the box.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-pack3d-files.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const COPIES = Number((process.argv.find((a, i) => process.argv[i - 1] === '--copies')) || 10);
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + '/i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), S = await import(DEV + '/sketch.js');
const TMP = fs.mkdtempSync('/tmp/mw442-');
const front = { kind: 'base', name: 'front' };
const part = (name, build) => { const p = P.newPart(name); build(p); return p; };
const ext = (p, sk, depth) => { const s = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); };
const rect = (a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); return sk; };
const block = part('Block', (p) => ext(p, rect([0, 0], [80, 60]), 40));
const bracket = part('Bracket', (p) => { ext(p, rect([0, 0], [80, 10]), 6); ext(p, rect([0, 0], [10, 60]), 6); });
const cylinder = part('Cylinder', (p) => { const sk = S.newSketch(); S.addCircle(sk, [0, 0], 20); ext(p, sk, 60); });
const asm = A.newAssembly('Gearbox');
const b = A.insertPart(asm, block), br = A.insertPart(asm, bracket), c1 = A.insertPart(asm, cylinder);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
b.place = T(0, 0, 0); br.place = T(100, 0, 0); c1.place = T(0, 0, 100);

const unzip = (data) => { const u = new Uint8Array(data), dv = new DataView(u.buffer), res = {}; let o = 0;
  while (o + 30 <= u.length && dv.getUint32(o, true) === 0x04034b50) { const meth = dv.getUint16(o + 8, true), cs = dv.getUint32(o + 18, true), nl = dv.getUint16(o + 26, true), el = dv.getUint16(o + 28, true), nm = new TextDecoder().decode(u.subarray(o + 30, o + 30 + nl)); let body = u.subarray(o + 30 + nl + el, o + 30 + nl + el + cs); if (meth === 8) body = inflateRawSync(body); res[nm] = new Uint8Array(body); o += 30 + nl + el + cs; } return res; };
const read3mf = (bytes) => { const xml = new TextDecoder().decode(unzip(bytes)['3D/3dmodel.model']), objs = [];
  for (const m of xml.matchAll(/<object id="(\d+)"[^>]*name="([^"]*)">([\s\S]*?)<\/object>/g)) { const v = [...m[3].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((q) => [+q[1], +q[2], +q[3]]); objs.push({ id: m[1], name: m[2], v }); }
  for (const it of xml.matchAll(/<item objectid="(\d+)" transform="([^"]*)"/g)) { const o = objs.find((x) => x.id === it[1]), tr = it[2].split(' ').map(Number); o.at = [tr[9], tr[10], tr[11]]; }
  for (const m of xml.matchAll(/<object id="(\d+)"[^>]*name="[^"]*">([\s\S]*?)<\/object>/g)) objs.find((x) => x.id === m[1]).tri = [...m[2].matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map((q) => [+q[1], +q[2], +q[3]]);
  return objs.map((o) => { const lo = [0, 1, 2].map((k) => Math.min(...o.v.map((p) => p[k])) + o.at[k]), hi = [0, 1, 2].map((k) => Math.max(...o.v.map((p) => p[k])) + o.at[k]); return { name: o.name, lo, hi, at: o.at, v: o.v, tri: o.tri }; }); };
// the true nearest distance between two parts: sample points on each one's triangles against the other's triangles
const triDist = (p, a, b, c) => {
  const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), out = (q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return out(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return out(b);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return out([a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]); }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return out(c);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return out([a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]); }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return out([b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]); }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den; return out([a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]);
};
const world = (o) => o.v.map((p) => [p[0] + o.at[0], p[1] + o.at[1], p[2] + o.at[2]]);
const meshDist = (A, B) => {
  const wa = world(A), wb = world(B), tr = (w, o) => o.tri.map((t) => t.map((i) => w[i])); let d = Infinity;
  const smp = (w, o) => { const s = []; for (const [a, b, c] of tr(w, o)) for (const [u, v] of [[1, 0], [0, 1], [.5, .5], [1 / 3, 1 / 3], [.5, 0], [0, .5], [.25, .25]]) s.push([0, 1, 2].map((k) => a[k] * (1 - u - v) + b[k] * u + c[k] * v)); return s; };
  const tb = tr(wb, B), ta = tr(wa, A);
  for (const p of smp(wa, A)) for (const t of tb) d = Math.min(d, triDist(p, ...t));
  for (const p of smp(wb, B)) for (const t of ta) d = Math.min(d, triDist(p, ...t));
  return d;
};
const gapOf = (a, c) => Math.max(...[0, 1, 2].map((k) => Math.max(a.lo[k] - c.hi[k], c.lo[k] - a.hi[k])));
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
const open = async () => { await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-cmd="export-asm-pack"]'); await page.waitForSelector('[data-pk-window]'); await page.waitForTimeout(150); };
const setNum = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); await page.waitForTimeout(100); };
const pack = async () => { const t0 = Date.now(); await page.click('[data-pk-run]'); await page.waitForFunction(() => document.querySelector('[data-pk-summary]')?.dataset.pkFit !== undefined && !document.querySelector('[data-pk-run]').disabled, null, { timeout: 120000 }); return Date.now() - t0; };
const sum = () => page.evaluate(() => { const s = document.querySelector('[data-pk-summary]').dataset; return { fit: +s.pkFit, no: +s.pkNo, h: +s.pkHeight, pct: +s.pkPct, text: document.querySelector('[data-pk-summary]').textContent }; });
const save = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return { name: d.suggestedFilename(), data: fs.readFileSync(f) }; };

try {
  await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('partcraft.settings', JSON.stringify({ bed: [120, 110, 100] })); });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  await open();
  const bedSet = await pc(() => JSON.parse(localStorage.getItem('partcraft.settings') || '{}').bed || null);
  ok(Array.isArray(bedSet) && bedSet[0] === 120, '1: the printer bed is set in the settings: ' + JSON.stringify(bedSet));
  await page.click('[data-pk-bed]');
  const box = await page.evaluate(() => ['[data-pk-box-w]', '[data-pk-box-d]', '[data-pk-box-h]'].map((s) => +document.querySelector(s).value));
  ok(box.join() === '120,110,100', '2: the button sets the box to the printer build volume: ' + box);
  // an STL cube 30 x 20 x 10 (binary)
  const T = [[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0], [0, 0, 10], [30, 0, 10], [30, 20, 10], [0, 20, 10]];
  const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const buf = Buffer.alloc(84 + 50 * 12); buf.writeUInt32LE(12, 80);
  F.forEach((f, i) => { let o = 84 + 50 * i + 12; for (const v of f) for (const c of T[v]) { buf.writeFloatLE(c, o); o += 4; } });
  await page.setInputFiles('[data-pk-file]', { name: 'Spacer.stl', mimeType: 'model/stl', buffer: buf });
  await page.waitForSelector('[data-pk-row="f1"]', { timeout: 30000 });
  const names = await page.locator('[data-pk-row] td:nth-child(1)').allTextContents();
  ok(names.join() === 'Block,Bracket,Cylinder,Spacer', '3: the file is a part in the list: ' + names);
  const sz = await page.locator('[data-pk-row="f1"] td:nth-child(3)').textContent();
  ok(sz === '30 × 20 × 10', '4: its size is read from the file: ' + sz);
  for (const k of ['0', '0', '0']) void k;
  const keys = await page.locator('[data-pk-copies]').evaluateAll((l) => l.map((i) => i.dataset.pkCopies));
  for (const k of keys) await setNum(`[data-pk-copies="${k}"]`, k === 'f1' ? 4 : 0);
  await setNum('[data-pk-gap]', 2);
  await pack(); const r = await sum();
  ok(r.fit === 4 && r.no === 0, '5: four copies of the file part are placed: ' + r.text);
  const f = await save('[data-pk-save3mf]'); const objs = read3mf(f.data);
  ok(objs.length === 4 && objs.every((o) => o.name.startsWith('Spacer') && o.lo.every((v) => v >= -1e-6) && o.hi[0] <= 120 + 1e-6 && o.hi[1] <= 110 + 1e-6 && o.hi[2] <= 100 + 1e-6), '6: the 3MF holds four Spacer parts inside 120 x 110 x 100: ' + objs.map((o) => o.name).join(', '));
  await shot('mw442-files');
  await page.click('dialog.pc-dialog button[data-key="cancel"]');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
