#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw1142.mjs — 0.16 MW.1142: the Up axis choice of the Export menu at /lab/modelcraft, real clicks, the downloads read back.
 * A model of a 2 x 3 box 1.5 high (Z up, corner at 1, 2, 0) and a slab; Up axis as each format expects, then Y up, then Z up;
 * STL, OBJ, PLY, VRML, AMF and Collada follow it; the FBX entry is the same either way.
 *   tools/gpu-remote/run.sh --session mc1142 --lab -- tools/modelcraft-test/browser-mw1142.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = path.join(REPO, 'tmp/mw1142-mc');
fs.mkdirSync(TMP, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* private window */ } });
const problems = [];
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const msg = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
const save = async (kind, name) => {
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  const [d] = await Promise.all([page.waitForEvent('download'), page.click(`[data-export="${kind}"]`)]);
  const f = path.join(TMP, name); await d.saveAs(f); await page.waitForTimeout(500);
  return fs.readFileSync(f);
};
const setUp = async (v) => { await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; }); await page.locator('[data-export-up]').selectOption(v); await page.waitForTimeout(200); };
const text = (b) => b.toString('utf8');
const bounds = (P) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return { lo, hi, size: hi.map((v, k) => v - lo[k]) }; };
const vol = (P, I) => { let s = 0; for (let t = 0; t < I.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => I[t + k] * 3); s += (P[p] * (P[q + 1] * P[r + 2] - P[q + 2] * P[r + 1]) - P[p + 1] * (P[q] * P[r + 2] - P[q + 2] * P[r]) + P[p + 2] * (P[q] * P[r + 1] - P[q + 1] * P[r])) / 6; } return s; };
const V0 = 6 * 1.5 + 0.5;
const stl = (b) => { const n = b.readUInt32LE(80), P = [], I = []; for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { for (let c = 0; c < 3; c++) P.push(b.readFloatLE(84 + t * 50 + 12 + k * 12 + c * 4) / 1000); I.push(t * 3 + k); } return { P, I }; };
const obj = (b) => { const L = text(b).split('\n'), P = L.filter((l) => l.startsWith('v ')).flatMap((l) => l.slice(2).split(' ').map(Number)), I = L.filter((l) => l.startsWith('f ')).flatMap((l) => { const f = l.slice(2).split(' ').map((c) => Number(c.split('/')[0]) - 1), r = []; for (let k = 1; k + 1 < f.length; k++) r.push(f[0], f[k], f[k + 1]); return r; }); return { P, I }; };
const ply = (b) => { const end = text(b.subarray(0, 4000)).indexOf('end_header\n') + 11, head = text(b.subarray(0, end)), nv = +/element vertex (\d+)/.exec(head)[1], nf = +/element face (\d+)/.exec(head)[1], P = [], I = []; let at = end; for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) P.push(b.readFloatLE(at + k * 4)); at += 28; } for (let f = 0; f < nf; f++) { const n = b[at++], ids = []; for (let k = 0; k < n; k++) { ids.push(b.readInt32LE(at)); at += 4; } for (let k = 1; k + 1 < n; k++) I.push(ids[0], ids[k], ids[k + 1]); } return { P, I, head }; };
const shared = (name, b) => page.evaluate(async ([n, t]) => { const M = await import('/assets/apps/modelcraft/dev/io/meshfmt/index.js'); const s = await M.readMeshFormat(n, new TextEncoder().encode(t)); const P = [], I = []; let off = 0; for (const m of s.meshes) { for (const v of m.P) P.push(v); for (const i of m.idx) I.push(i + off); off += m.P.length / 3; } return { P, I }; }, [name, text(b)]);

try {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await page.evaluate(`(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const find = (re) => { const k = Object.keys(map).find((x) => re.test(x)); return map[k] || k; };
    const M = await import(find(/\\/modelcraft\\/dev\\/model\\.js$/));
    const m = window.modelcraft.model;
    m.change('build', (x) => {
      M.addPolygon(x.root, M.rectPts([1, 2, 0], [1, 0, 0], [0, 1, 0], 2, 3));
      M.pushPull(x.root, [...x.root.faces.keys()][0], 1.5);
      const c = x.newDef('component', 'Slab');
      M.addPolygon(c, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1));
      M.pushPull(c, [...c.faces.keys()][0], 0.5);
      x.place(x.root, c.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 6, 0, 0, 1]);
    });
  })()`);
  await page.click('[data-export-menu] > summary');
  const sel = page.locator('[data-export-up]');
  ok(await sel.isVisible() && (await sel.inputValue()) === 'auto', 'the Export menu has Up axis, As each format expects by default: ' + (await sel.locator('option').allTextContents()).join(' | '));
  await page.screenshot({ path: path.join(TMP, '1-menu.png') });

  console.log('\n== as each format expects');
  const a = { stl: stl(await save('stl', 'a.stl')), ply: ply(await save('ply', 'a.ply')), obj: obj(await save('obj', 'a.obj')) }, ma = await msg();
  ok(near(bounds(a.stl.P).size[2], 1.5) && near(bounds(a.ply.P).size[2], 1.5) && near(bounds(a.obj.P).size[1], 1.5), 'STL and PLY 1.5 along Z, OBJ 1.5 along Y; status: ' + ma.slice(0, 100));
  const dae0 = text(await save('dae', 'a.dae'));
  ok(/<up_axis>Z_UP</.test(dae0), 'Collada is Z_UP');

  console.log('\n== Y up');
  await setUp('y');
  ok(/Y up/.test(await msg()), 'status after the choice: ' + (await msg()));
  const y = { stl: stl(await save('stl', 'y.stl')), ply: ply(await save('ply', 'y.ply')) }, my = await msg();
  ok(near(bounds(y.stl.P).size[1], 1.5) && near(bounds(y.ply.P).size[1], 1.5) && vol(y.stl.P, y.stl.I) > 0 && near(vol(y.stl.P, y.stl.I), V0) && near(vol(y.ply.P, y.ply.I), V0), 'STL and PLY 1.5 along Y, volume ' + vol(y.stl.P, y.stl.I).toFixed(3) + ' = ' + V0 + '; ' + my.slice(0, 100));
  ok(/Y up/.test(my), 'the status line names Y up');
  const o = obj(await save('obj', 'y.obj'));
  ok(near(bounds(o.P).size[1], 1.5) && near(vol(o.P, o.I), V0), 'OBJ Y up (as always)');
  const d = text(await save('dae', 'y.dae'));
  ok(/<up_axis>Y_UP</.test(d) && /up-turn/.test(d), 'Collada is Y_UP, the scene under one turning node');
  const w = await save('wrl', 'y.wrl'), r = await shared('y.wrl', w);
  ok(near(bounds(r.P).size[1], 1.5) && near(vol(r.P, r.I), V0), 'VRML read back: 1.5 along Y; ' + (await msg()).slice(0, 80));
  const am = await save('amf', 'y.amf'), ra = await shared('y.amf', am);
  ok(near(bounds(ra.P).size[1], 1500, 1e-3), 'AMF Y up read back: 1500 mm along Y; ' + (await msg()).slice(0, 80));

  console.log('\n== Z up');
  await setUp('z');
  const o2 = obj(await save('obj', 'z.obj')), mo = await msg();
  ok(near(bounds(o2.P).size[2], 1.5) && near(vol(o2.P, o2.I), V0) && /Z up/.test(text(fs.readFileSync(path.join(TMP, 'z.obj')).subarray(0, 80))), 'OBJ Z up: 1.5 along Z, volume equal; ' + mo.slice(0, 80));
  const w2 = await save('wrl', 'z.wrl'), r2 = await shared('z.wrl', w2);
  ok(near(bounds(r2.P).size[2], 1.5) && /Z up/.test(await msg()), 'VRML Z up: numbers as they are, 1.5 along Z; ' + (await msg()).slice(0, 80));
  const fbx = await save('fbx', 'z.fbx'), mf = await msg();
  await setUp('auto');
  const fbx2 = await save('fbx', 'a.fbx');
  ok(fbx.subarray(0, 18).toString('latin1') === 'Kaydara FBX Binary' && fbx.length === fbx2.length && !/Z up/.test(mf), 'the FBX entry is the same whatever the choice (' + fbx.length + ' bytes); ' + mf.slice(0, 80));
  const stl2 = stl(await save('stl', 'a2.stl'));
  ok(near(bounds(stl2.P).size[2], 1.5) && Buffer.from(fs.readFileSync(path.join(TMP, 'a2.stl'))).equals(fs.readFileSync(path.join(TMP, 'a.stl'))), 'back to As each format expects: the STL is byte for byte the first one');
  await page.screenshot({ path: path.join(TMP, '9-end.png') });
  ok(problems.length === 0, 'no console or page errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' / ') : ''));
} catch (e) {
  ok(false, 'stopped: ' + (e.stack || e.message));
  await page.screenshot({ path: path.join(TMP, 'error.png') }).catch(() => {});
}
await browser.close();
console.log(`\nmw1142 modelcraft: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
