#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1142-print.mjs: MW.1142 on /lab/partcraft: the Facets choice reaches the printing zip (Export > Parts for printing) (the
 * 3MF status line is in browser-mw1142.mjs). A block, a cylinder placed three times; Facets Coarse then Fine: more triangles in Fine.
 *   tools/gpu-remote/run.sh --session mw1142p --lab -- tools/partcraft-test/browser-mw1142-print.mjs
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
const I = await import(pathToFileURL(DEV + '/i18n.js').href);
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(pathToFileURL(DEV + '/assembly.js').href), P = await import(pathToFileURL(DEV + '/part.js').href), S = await import(pathToFileURL(DEV + '/sketch.js').href);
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


const tris = (data) => { const xml = new TextDecoder().decode(unzip(data)['3D/3dmodel.model']); return (xml.match(/<triangle /g) || []).length; };
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 5, 'the assembly opened with five placements');
  const facets = (g) => pc(async (g) => { const M = await import('/assets/apps/partcraft/dev/export-chord.js'); M.chordPref.setFacets(g); return M.chordPref.get(); }, g);
  const zipTris = async () => { await open(); const d = await download(); return { name: d.name, n: tris(d.data), say: await h.statusText() }; };
  const tc = await facets('coarse'); const c = await zipTris();
  const tf = await facets('fine'); const f = await zipTris();
  console.log('  coarse tol ' + tc + ' -> ' + c.n + ' triangles; fine tol ' + tf + ' -> ' + f.n + '; status: ' + f.say.slice(0, 160));
  ok(tc === 0.2 && tf === 0.01, 'Coarse is 0.2 and Fine 0.01');
  ok(c.n > 0 && f.n > c.n, 'the printing 3MF has more triangles with Fine than with Coarse: ' + c.n + ' -> ' + f.n);
  ok(/0\.01/.test(f.say) || /Fine|tolerance/i.test(f.say), 'the status line names the tolerance: ' + f.say.slice(0, 120));
  await facets('');
  await pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'P.partcraft.json'));
  const problems = h.problems.filter((x) => !/429/.test(x));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
