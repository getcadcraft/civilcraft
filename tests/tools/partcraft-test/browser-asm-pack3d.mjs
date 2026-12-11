#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-pack3d.mjs: MW.442 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): Export › Pack in a volume….
 * An assembly of a block, an L-bracket and a cylinder. Real clicks, a real drag; the downloaded 3MF and packing list are read back here.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-pack3d.mjs [--state <file>] [--out <dir>] [--copies N]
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
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  console.log('\n== 1. box 200, gap 2, quarter turns, ' + COPIES + ' copies of each part');
  await open();
  const names = await page.locator('[data-pk-row] td:nth-child(1)').allTextContents();
  ok(names.join() === 'Block,Bracket,Cylinder', 'the window lists Block, Bracket, Cylinder: ' + names);
  const keys = await page.locator('[data-pk-copies]').evaluateAll((l) => l.map((i) => i.dataset.pkCopies)); ok(keys.length === 3, 'three copies fields: ' + keys);
  for (const k of keys) await setNum(`[data-pk-copies="${k}"]`, COPIES);
  for (const [s, v] of [['[data-pk-box-w]', 200], ['[data-pk-box-d]', 200], ['[data-pk-box-h]', 200], ['[data-pk-gap]', 2]]) await setNum(s, v);
  await page.selectOption('[data-pk-turn]', 'all');
  const ms = await pack(); const r1 = await sum();
  console.log('  packed in ' + ms + ' ms: ' + r1.text);
  ok(r1.fit + r1.no === 3 * COPIES && r1.fit > 0, 'fitted + not fitted = ' + 3 * COPIES + ': ' + r1.fit + ' + ' + r1.no);
  ok(r1.h > 0 && r1.pct > 0 && r1.h <= 200, 'height used ' + r1.h + ', filled ' + r1.pct + '%');
  const layers = await page.evaluate(() => new Set([...document.querySelectorAll('[data-pk-view="front"] rect[data-pk-item]')].map((r) => Math.round(+r.getAttribute('y') / 3))).size);
  ok(layers >= 2, 'several layers in the front view: ' + layers);
  await shot('mw442-1-packed');

  console.log('\n== 2. gap and box, measured on the saved 3MF');
  const f = await save('[data-pk-save3mf]'); const objs = read3mf(f.data);
  ok(objs.length === r1.fit, 'the 3MF holds every placed part once: ' + objs.length + ' = ' + r1.fit);
  let min = Infinity, worst = ''; for (let i = 0; i < objs.length; i++) for (let j = i + 1; j < objs.length; j++) { const g = gapOf(objs[i], objs[j]); if (g < min) { min = g; worst = objs[i].name + ' / ' + objs[j].name; } }
  const inside = objs.every((o) => o.lo.every((v) => v >= 2 - 1e-6) && o.hi.every((v) => v <= 198 + 1e-6));
  ok(inside, 'every part inside the box, 2 mm from the walls');
  let trueMin = Infinity, closePairs = 0, trueWorst = '';
  for (let i = 0; i < objs.length; i++) for (let j = i + 1; j < objs.length; j++) if (gapOf(objs[i], objs[j]) < 2 - 1e-6) { closePairs++; const d = meshDist(objs[i], objs[j]); if (d < trueMin) { trueMin = d; trueWorst = objs[i].name + ' / ' + objs[j].name; } }
  console.log('  nearest pair by boxes: ' + min.toFixed(3) + ' (' + worst + '); ' + closePairs + ' pairs have boxes closer than 2 mm (nested shapes)');
  ok(closePairs === 0 || trueMin >= 2 - 1e-6, 'every pair is at least 2 mm apart by the real shapes; nested pairs measured: ' + (closePairs ? trueMin.toFixed(3) + ' (' + trueWorst + ')' : 'none'));
  ok(await page.locator('[data-pk-bad-count]').getAttribute('data-pk-bad-count') === '0', 'no part marked red after packing');

  console.log('\n== 3. drag a part into another');
  // the top-most part (drawn last) and another part whose height range overlaps it
  const pair = await page.evaluate(() => {
    const top = [...document.querySelectorAll('[data-pk-view="top"] rect[data-pk-item]')], fr = new Map([...document.querySelectorAll('[data-pk-view="front"] rect[data-pk-item]')].map((r) => [r.dataset.pkItem, [+r.getAttribute('y'), +r.getAttribute('y') + +r.getAttribute('height')]]));
    const i = top[top.length - 1].dataset.pkItem, zi = fr.get(i), j = top.map((r) => r.dataset.pkItem).find((k) => k !== i && fr.get(k)[0] < zi[1] && zi[0] < fr.get(k)[1]);
    return { i, j };
  });
  const rects = page.locator('[data-pk-view="top"] rect[data-pk-item]');
  const ri = page.locator('[data-pk-view="top"] rect[data-pk-item="' + pair.i + '"]'), rj = page.locator('[data-pk-view="top"] rect[data-pk-item="' + pair.j + '"]');
  const box0 = await ri.boundingBox(), box1 = await rj.boundingBox(), idx0 = pair.i;
  await ri.click({ force: true }); await page.waitForSelector('[data-pk-x]');
  const home = [await page.inputValue('[data-pk-x]'), await page.inputValue('[data-pk-y]'), await page.inputValue('[data-pk-z]')];
  await page.mouse.move(box0.x + box0.width / 2, box0.y + box0.height / 2); await page.mouse.down();
  await page.mouse.move(box1.x + box1.width / 2, box1.y + box1.height / 2, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200);
  void rects; void idx0;
  const badN = Number(await page.locator('[data-pk-bad]').first().getAttribute('data-pk-bad-count'));
  ok(badN >= 1 && await page.locator('[data-pk-view="top"] rect[data-pk-bad="1"]').count() >= 1, 'dragged into another: red and listed (' + badN + ' marked): ' + (await page.locator('[data-pk-bad]').first().textContent()).slice(0, 90));
  await shot('mw442-3-red');
  console.log('  home position of that part: ' + home);
  await page.waitForSelector('[data-pk-x]');
  await setNum('[data-pk-x]', home[0]); await setNum('[data-pk-y]', home[1]); await setNum('[data-pk-z]', home[2]);
  const badAfter = Number(await page.locator('[data-pk-bad]').first().getAttribute('data-pk-bad-count'));
  ok(badAfter === 0 && await page.locator('[data-pk-view="top"] rect[data-pk-bad="1"]').count() === 0, 'dragged free (back at its place): the red mark goes, marked ' + badAfter);
  await setNum('[data-pk-z]', 500); ok(Number(await page.locator('[data-pk-bad]').first().getAttribute('data-pk-bad-count')) === 1, 'a part lifted out of the box is marked and listed');
  await setNum('[data-pk-z]', home[2]);
  await page.click('[data-pk-turn]'); await page.waitForTimeout(100);

  console.log('\n== 4. Fill');
  await pack();
  await page.selectOption('[data-pk-fill-part]', keys[2]); const before4 = (await sum()).fit; await page.click('[data-pk-fill]'); await page.waitForTimeout(500);
  const r4 = await sum(); ok(r4.fit > before4 && Number(await page.locator('[data-pk-bad]').first().getAttribute('data-pk-bad-count')) === 0, 'Fill added copies of one part until no more fit: ' + before4 + ' → ' + r4.fit);
  await page.click('[data-pk-fill]'); await page.waitForTimeout(300); ok((await sum()).fit === r4.fit, 'a second Fill adds nothing');

  console.log('\n== 5. box 100');
  for (const s of ['[data-pk-box-w]', '[data-pk-box-d]', '[data-pk-box-h]']) await setNum(s, 100);
  await pack(); const r5 = await sum();
  ok(r5.no > 0 && r5.fit < r1.fit && /Not fitted:/.test(await page.locator('[data-pk-not-fitted]').textContent()), 'box 100: ' + r5.fit + ' fitted, ' + r5.no + ' listed as not fitted');

  console.log('\n== 6. packing list, 3MF, keep and reopen');
  const csv = await save('[data-pk-save-csv]'); const lines = new TextDecoder().decode(csv.data).trim().split(/\r?\n/);
  ok(csv.name.endsWith('packing list.csv') && lines.length === r5.fit + 1 && /^part,copy,x_mm/.test(lines[0]), 'packing list: ' + csv.name + ', ' + (lines.length - 1) + ' rows; ' + lines[1]);
  const f6 = await save('[data-pk-save3mf]'); ok(read3mf(f6.data).length === r5.fit, '3MF again after the change: ' + read3mf(f6.data).length + ' parts');
  await page.click('dialog button[data-key="keep"]'); await page.waitForTimeout(300);
  const kept = await pc(() => { const p = window.partcraft.asm.pack; return p ? { n: p.placed.length, box: p.box, gap: p.gap, turn: p.turn } : null; });
  ok(kept && kept.n === r5.fit && kept.box[0] === 100 && kept.gap === 2, 'the assembly keeps the arrangement: ' + JSON.stringify(kept));
  const text = await pc(async () => { const m = await import(new URL('./assembly.js', [...document.querySelectorAll('script[src*="partcraft"]')].map((s) => s.src)[0] || location.href).href).catch(() => null); return m ? m.toJSON(window.partcraft.asm) : JSON.stringify(window.partcraft.asm); });
  await pc((t) => window.partcraft.openText(t, 'Gearbox2.partcraft-asm.json'), text); await wait();
  await open(); const r6 = await sum();
  ok(r6.fit === r5.fit && r6.no === r5.no, 'saved and reopened: the arrangement is there, ' + r6.fit + ' fitted, ' + r6.no + ' not fitted');
  await shot('mw442-6-reopened');
  await page.click('dialog button[data-key="cancel"]');

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
