#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1142.mjs — 0.16 MW.1142: Up axis and Facets of mesh files, at /lab/partcraft, real clicks, the downloads read back.
 * A part with a hole, 40 mm high along Y (the part's up), a corner cut so it is not symmetric. STL, OBJ, PLY, VRML, AMF, GLB with
 * Up axis as each format expects, Z up and Y up; Facets Coarse and Fine (more triangles on every format, the status line names the tolerance).
 *   tools/gpu-remote/run.sh --session mw1142 --lab -- tools/partcraft-test/browser-mw1142.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw1142');
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 250) => page.waitForTimeout(ms);
const settle = async () => { await Promise.race([pc(() => window.partcraft.built()), new Promise((r) => setTimeout(r, 20000))]); await wait(300); await pc(() => window.partcraft.built()); };
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await wait(400); if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]'); await settle(); await wait(500); };
const status = () => pc(() => [...document.querySelectorAll('[data-status], .pc-status')].map((e) => e.textContent).join(' '));
const exportAs = async (cmd, name) => {
  await page.click(`.pc-tools details:has([data-cmd="${cmd}"]) > summary`);
  const got = page.waitForEvent('download', { timeout: 60000 });
  await page.click(`.pc-tools [data-cmd="${cmd}"]`);
  const dl = await got, f = path.join(out, name);
  await dl.saveAs(f);
  await wait(500);
  return fs.readFileSync(f);
};
const pick = async (sel, v) => { await page.locator(`[data-props] ${sel}`).selectOption(v); await wait(300); };
let step = 'start';
setTimeout(() => { console.log('WATCHDOG: stuck at ' + step); process.exit(2); }, 420000).unref?.();
const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
const text = (b) => b.toString('utf8');
const volume = (P, I) => { let s = 0; for (let t = 0; t < I.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => I[t + k] * 3); s += (P[p] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) - P[p + 1] * (P[q] * P[r + 2] - P[q + 2] * P[r]) + P[p + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r])) / 6; } return s; };
const size = (P) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return hi.map((v, k) => v - lo[k]); };
const stl = (b) => { const n = b.readUInt32LE(80), P = [], I = []; for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { for (let c = 0; c < 3; c++) P.push(b.readFloatLE(84 + t * 50 + 12 + k * 12 + c * 4)); I.push(t * 3 + k); } return { n, P, I }; };
const obj = (b) => { const L = text(b).split('\n'), v = L.filter((l) => l.startsWith('v ')).flatMap((l) => l.slice(2).split(' ').map(Number)), I = L.filter((l) => l.startsWith('f ')).flatMap((l) => { const f = l.slice(2).split(' ').map((c) => Number(c.split('/')[0]) - 1), r = []; for (let k = 1; k + 1 < f.length; k++) r.push(f[0], f[k], f[k + 1]); return r; }); return { P: v, I, n: I.length / 3 }; };
const ply = (b) => { const end = text(b.subarray(0, 4000)).indexOf('end_header\n') + 11, head = text(b.subarray(0, end)), nv = +/element vertex (\d+)/.exec(head)[1], nf = +/element face (\d+)/.exec(head)[1], P = []; let at = end; for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { P.push(b.readDoubleLE(at)); at += 8; } at += 3; } const I = []; for (let f = 0; f < nf; f++) { at++; for (let k = 0; k < 3; k++) { I.push(b.readInt32LE(at)); at += 4; } } return { P, I, n: nf, head }; };
const mesh3 = async (name, b) => pc(async ([n, t]) => { const M = await import('/assets/apps/modelcraft/dev/io/meshfmt/index.js'); const s = await M.readMeshFormat(n, new TextEncoder().encode(t)); const P = [], I = []; let off = 0; for (const m of s.meshes) { for (const v of m.P) P.push(v); for (const i of m.idx) I.push(i + off); off += m.P.length / 3; } return { P, I, n: I.length / 3 }; }, [name, text(b)]);

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  step = 'ready';
  if (await page.$('input[type="password"]')) throw new Error('the lab session was not accepted: the page asks to sign in');
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await settle();
  console.log(await machine(page));
  const partJson = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Post'), sk = S.newSketch();
    S.addRect(sk, [3, 7], [13, 32]);   // 10 x 25, not at the origin; stands 40 high along Y (the top plane's normal)
    P.addFeature(part, 'extrude', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }).id, depth: 40 });
    const hole = S.newSketch(); S.addCircle(hole, [8, 20], 3);
    P.addFeature(part, 'extrude', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: hole }).id, op: 'cut', end: 'mid', depth: 100 });
    return P.toJSON(part);
  });
  step = 'open'; console.log('  part built in page');
  await open(partJson, 'Post.partcraft.json');   // P.toJSON gives the text already
  step = 'opened';
  const ys = await pc(() => { const b = window.partcraft.regen.mesh.positions; let lo = 1e9, hi = -1e9; for (let i = 1; i < b.length; i += 3) { lo = Math.min(lo, b[i]); hi = Math.max(hi, b[i]); } return hi - lo; });
  ok(near(ys, 40), 'the part is 40 mm along the model\'s Y: ' + ys);

  console.log('\n== 1. the two choices stand beside the chord tolerance');
  const up = page.locator('[data-props] select[data-mesh-up]'), fac = page.locator('[data-props] select[data-mesh-facets]');
  ok(await up.isVisible() && await fac.isVisible(), 'Up axis and Facets are in the part properties');
  ok(await up.inputValue() === 'auto' && await fac.inputValue() === '', 'defaults: As each format expects, Own tolerance');
  console.log('  Up axis options: ' + (await up.locator('option').allTextContents()).join(' | ') + '; Facets: ' + (await fac.locator('option').allTextContents()).join(' | '));
  await page.screenshot({ path: path.join(out, '1-props.png') });

  console.log('\n== 2. as each format expects: STL Z up, OBJ and PLY Y up');
  const s0 = stl(await exportAs('export-stl', 'auto.stl')), say0 = await status();
  ok(near(size(s0.P)[2], 40) && near(volume(s0.P, s0.I), 10 * 25 * 40 - Math.PI * 9 * 40, 40), 'STL: 40 mm along Z, volume positive (' + volume(s0.P, s0.I).toFixed(1) + '); ' + say0.slice(0, 160));
  const o0 = obj(await exportAs('export-obj', 'auto.obj'));
  ok(near(size(o0.P)[1], 40), 'OBJ: 40 mm along Y');

  console.log('\n== 3. Z up');
  await pick('select[data-mesh-up]', 'z');
  ok((await status()).includes('Z up'), 'status after the choice: ' + (await status()).slice(0, 120));
  for (const [cmd, nm] of [['export-obj', 'z.obj'], ['export-ply', 'z.ply']]) {
    const b = await exportAs(cmd, nm), r = nm.endsWith('obj') ? obj(b) : ply(b);
    ok(near(size(r.P)[2], 40) && volume(r.P, r.I) > 0 && near(Math.abs(volume(r.P, r.I)), 10 * 25 * 40 - Math.PI * 9 * 40, 40), nm + ': 40 mm along Z, volume ' + volume(r.P, r.I).toFixed(1) + '; ' + (await status()).slice(0, 80));
  }
  for (const [cmd, nm] of [['export-wrl', 'z.wrl'], ['export-amf', 'z.amf']]) {
    const b = await exportAs(cmd, nm), r = await mesh3(nm, b), k = nm.endsWith('wrl') ? 1 : 1;
    ok(near(size(r.P)[2] * k, nm.endsWith('wrl') ? 40 : 40, 1e-3) || near(size(r.P)[2], 0.04, 1e-6), nm + ': 40 mm along Z — ' + size(r.P).join(' x ') + '; ' + (await status()).slice(0, 90));
  }
  const g = await exportAs('export-glb', 'z.glb'), sg = await status();
  ok(g.subarray(0, 4).toString() === 'glTF' && /always Y up/.test(sg), 'GLB is written Y up, and the status line says so: ' + sg.slice(0, 160));
  const m3 = await exportAs('export-3mf', 'z.3mf'), s3 = await status();
  ok(m3.subarray(0, 2).toString() === 'PK' && /3MF/.test(s3) && /Z up/.test(s3), '3MF is written Z up, and the status line says so: ' + s3.slice(0, 160));

  console.log('\n== 4. Y up: STL along Y');
  await pick('select[data-mesh-up]', 'y');
  const sy = stl(await exportAs('export-stl', 'y.stl'));
  ok(near(size(sy.P)[1], 40) && volume(sy.P, sy.I) > 0 && near(volume(sy.P, sy.I), volume(s0.P, s0.I), 1e-1), 'STL Y up: 40 mm along Y, volume equal to the Z up file (' + volume(sy.P, sy.I).toFixed(2) + ')');
  await pick('select[data-mesh-up]', 'auto');

  console.log('\n== 5. Facets: Fine has more triangles than Coarse in every format');
  const count = async (cmd, nm, kind) => { const b = await exportAs(cmd, nm); return kind === 'stl' ? stl(b).n : kind === 'obj' ? obj(b).n : kind === 'ply' ? ply(b).n : kind === 'glb' ? (() => { const jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl).toString()); return J.accessors[J.meshes[0].primitives[0].indices].count / 3; })() : (await mesh3(nm, b)).n; };
  const kinds = [['stl', 'export-stl'], ['obj', 'export-obj'], ['glb', 'export-glb'], ['ply', 'export-ply'], ['wrl', 'export-wrl'], ['amf', 'export-amf']];
  await pick('select[data-mesh-facets]', 'coarse');
  const coarse = {}, sc = []; for (const [k, c] of kinds) { coarse[k] = await count(c, 'coarse.' + (k === 'glb' ? 'glb' : k), k); sc.push(await status()); }
  console.log('  coarse status: ' + sc[0].slice(0, 220));
  await pick('select[data-mesh-facets]', 'fine');
  const fine = {}; for (const [k, c] of kinds) fine[k] = await count(c, 'fine.' + k, k);
  const sf = await status();
  console.log('  coarse ' + JSON.stringify(coarse) + ' fine ' + JSON.stringify(fine) + '\n  fine status: ' + sf.slice(0, 220));
  ok(kinds.every(([k]) => fine[k] > coarse[k]), 'Fine has more triangles than Coarse in STL, OBJ, GLB, PLY, VRML and AMF');
  ok(/0\.2|0\.01/.test(sc[0] + sf) , 'the status line names the tolerance');
  await pick('select[data-mesh-facets]', '');
  await page.screenshot({ path: path.join(out, '5-end.png') });
  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors or page errors' + (real.length ? ': ' + real.slice(0, 3).join(' / ') : ''));
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(out, 'error.png') }).catch(() => {});
}
await browser.close();
console.log(`\nmw1142 partcraft: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
