#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: heavy
// time-limit: 900
// gpu-with: tmp/perf81-entities-100k.dxf
/**
 * bench-extents-redraw.mjs: PERF.28 (0.15). The redraw of a big drawing at extents: p50 / p95 of the frame interval after an
 * invalidate, and of renderBase() in JS, over many reps; and one layer switched off and on (cache work + frame).
 *   tools/gpu-remote/run.sh --session perf28 --lab -- tools/cadcraft-test/bench-extents-redraw.mjs [--file f] [--reps 60] [--lod 0|1]
 * Prints RESULT lines and "N passed, M failed" (it fails if p95 at extents is over --limit ms, default 33).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const FILE = path.resolve(REPO, flag('--file', 'tmp/perf81-entities-100k.dxf')), REPS = +flag('--reps', 60), LIMIT = +flag('--limit', 33);
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`${BASE}/lab/cadcraft${args.includes('--gl') ? '?gl=1' : ''}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => !!window.cadcraft?.view, null, { timeout: 90000 });
const mach = await machine(page); console.log('machine', JSON.stringify(mach));
await page.setInputFiles('[data-file]', FILE);
await page.waitForFunction(() => window.cadcraft.doc.entities.size > 1000, null, { timeout: 600000, polling: 500 });
await page.evaluate(() => window.cadcraft.view.fit?.());
await page.waitForTimeout(5000);
const r = await page.evaluate(async ({ REPS }) => {
  const { doc, view: v } = window.cadcraft;
  const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  const stat = (a) => { const s = [...a].sort((x, y) => x - y); return { p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s[s.length - 1].toFixed(1) }; };
  v.ensureCache(); await frame();
  const cache = v.ensureCache(), out = { objects: doc.count(), painter: v.glOn() ? 'card' : 'canvas', segs: cache.segs, t0: cache.t0, modes: {} };
  const shot = () => { const c = v.base, g = c.getContext('2d'); return g.getImageData(0, 0, c.width, c.height).data; };
  const imgs = {};
  for (const [name, dot] of [['dot1 (before)', 1], ['dot2', 2], ['auto (after)', undefined]]) {
    v.lodDot = dot;
    const ext = [], js = [];
    for (let k = 0; k < REPS; k++) { const a = performance.now(); v._otherBase = true; v.invalidate(true); await frame(); ext.push(performance.now() - a); }
    for (let k = 0; k < REPS; k++) { const a = performance.now(); v.renderBase(); js.push(performance.now() - a); }
    imgs[name] = v.glOn() ? null : shot();
    (out.png ||= {})[name] = v.base.toDataURL('image/png');
    out.modes[name] = { frame: stat(ext), renderBase: stat(js) };
  }
  const ks = Object.keys(imgs);
  for (const kb of ['dot2', 'auto (after)']) if (imgs[ks[0]] && imgs[kb]) { const a = imgs[ks[0]], b = imgs[kb]; let n = 0, big = 0; for (let i = 0; i < a.length; i += 4) { const dd = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); if (dd) n++; if (dd > 150) big++; } (out.diff ||= {})[kb] = { differ: n, strongly: big, of: a.length / 4 }; }
  v.lodDot = undefined;
  const layer = [...doc.layers.keys()].find((n) => n !== '0') || '0';
  const sw = [];
  for (let k = 0; k < 4; k++) { for (const on of [false, true]) { const a = performance.now(); doc.setLayer(layer, { on }); v.ensureCache(); const b = performance.now(); v._otherBase = true; v.invalidate(true); await frame(); sw.push([+(b - a).toFixed(1), +(performance.now() - a).toFixed(1)]); } }
  out.layerSwitch = sw;
  return out;
}, { REPS });
const SH = flag('--shots', null);
if (SH) { fs.mkdirSync(SH, { recursive: true }); for (const [k, u] of Object.entries(r.png || {})) fs.writeFileSync(path.join(SH, 'extents-' + k.replace(/[^a-z0-9]+/gi, '-') + '.png'), Buffer.from(u.split(',')[1], 'base64')); }
delete r.png;
console.log('RESULT', JSON.stringify(r));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join('|'));
const au = r.modes['auto (after)'].frame; ok(au.p95 <= LIMIT, `extents redraw p95 ${au.p95} ms <= ${LIMIT}`);
await browser.close();
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
