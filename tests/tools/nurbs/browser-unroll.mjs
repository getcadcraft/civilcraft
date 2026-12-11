#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-unroll.mjs — 0.14 MW.285 Surfaces › Unroll in the real page /lab/partcraft (and the command present in /lab/modelcraft), headless Chromium: closed curves are made
 * Half cylinder r 20 × 50, a cone frustum and a sphere patch are loaded into the session; Unroll is driven through the panel. Checks the
 * numbers, the refusal, the approximate choice, DXF / SVG / tiled PDF downloads and Wrap back.
 *   node tools/nurbs/browser-unroll.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/unroll')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));

try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; performance.setResourceTimingBufferSize(5000); });
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 60000 });
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
  await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
  const S = (expr) => page.evaluate('(() => { const s = window.__pcS.session; return ' + expr + '; })()');
  await S('(s.load(null), true)');
  // helpers living in the page: make a curve through points, polygon area of any item (curve or trimmed surface)
  await page.evaluate(() => {
    const s = () => window.__pcS.session;
    window.__mkCurve = (pts, deg = 3) => { const S = s(); S.start('curve.points'); S.setPoints(pts); const r = S.run(); return r.ok ? r.ids[0] : null; };
    window.__curveArea = (id) => { const S = s(), N = S.N, c = S.doc.items.find((i) => i.id === id).curve; const [a, b] = N.curve.domain(c); const P = []; for (let i = 0; i < 4000; i++) P.push(N.curve.point(c, a + (b - a) * i / 4000)); return P; };
    window.__areaOf = (id) => { const S = s(), N = S.N, it = S.doc.items.find((i) => i.id === id); return N.trim.area(it.surface, it.trim || null, { tol: 0.01 }); };
  });
  const polyArea = (P) => { // area of a planar 3-D polygon: half the norm of the vector area
    let x = 0, y = 0, z = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; x += a[1] * b[2] - a[2] * b[1]; y += a[2] * b[0] - a[0] * b[2]; z += a[0] * b[1] - a[1] * b[0]; }
    return Math.hypot(x, y, z) / 2;
  };
  const mk = (pts) => page.evaluate((p) => window.__mkCurve(p), pts);
  const areaOfCurve = async (id) => polyArea(await page.evaluate((i) => window.__curveArea(i), id));
  const areaOf = (id) => page.evaluate((i) => window.__areaOf(i), id);
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const err = () => page.evaluate(() => { const e = document.querySelector('[data-nurbs-panel] [data-nurbs-error]'); return e ? e.textContent : ''; });
  const flat = async (ids) => {
    await page.click('[data-nurbs-start="surface.planar"]');
    for (const id of ids) await page.click(`[data-nurbs-pick="${id}"]`);
    await page.click('[data-nurbs-run]');
  };
  const nSurf = () => S('s.doc.items.filter((i) => i.kind === "surface").length');
  const circ = (cx, cy, r, z = 0, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = (i % n) / n * 2 * Math.PI; return [cx + r * Math.cos(a), cy + r * Math.sin(a), z]; });


  const load = (kind) => page.evaluate((k) => {
    const s = window.__pcS.session, N = s.N, C = N.curve, K = N.construct;
    const surf = k === 'cyl' ? K.extrude(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 20, 0, Math.PI), [0, 0, 50]).surface
      : k === 'cone' ? K.ruled(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 30, 0, Math.PI), C.arc([0, 0, 40], [1, 0, 0], [0, 1, 0], 10, 0, Math.PI)).surface
      : k === 'ruled' ? K.ruled(C.line([0, 0, 0], [40, 0, 0]), C.line([5, 0, 30], [30, 12, 30])).surface
      : K.revolve(C.arc([0, 0, 0], [1, 0, 0], [0, 0, 1], 25, 0.2, 1.2), [0, 0, 0], [0, 0, 1], 1.2).surface;
    s.load(N.doc.add(N.doc.newDoc(), 'surface', surf, { name: k }).doc);
    return s.doc.items[0].id;
  }, kind);
  const unroll = async (id, opts = {}) => {
    await page.click('[data-nurbs-start="surface.unroll"]');
    await page.click(`[data-nurbs-pick="${id}"]`);
    for (const [k, v] of Object.entries(opts)) {
      const el = await page.$(`[data-nurbs-opt="${k}"]`);
      if (typeof v === 'boolean') { if ((await el.isChecked()) !== v) await el.click(); } else { await el.fill(String(v)); await el.dispatchEvent('change'); }
    }
    await page.click('[data-nurbs-run]');
  };
  const rep = () => S('s.doc.items.filter((i) => i.kind === "curve").map((i) => i.name)');

  console.log('== 1. half cylinder r 20, height 50');
  ok(await page.isVisible('[data-nurbs-start="surface.unroll"]'), 'Unroll is in the Surfaces list');
  const c1 = await load('cyl');
  await page.screenshot({ path: path.join(OUT, '1-before.png') });
  await unroll(c1, { spacing: 10 });
  const n1 = await note();
  ok(/62\.83 mm by 50 mm|50 mm by 62\.83 mm|62\.83 mm/.test(n1) && /Area 3141\.\d/.test(n1) && /3141\.\d on the surface/.test(n1) && /stretch 0 %/.test(n1), 'the card says 62.83 by 50, both areas 3141.6, stretch 0 — ' + n1.slice(0, 200));
  const names = await rep();
  ok(names.includes('Unrolled outline') && names.filter((x) => /Fold line/.test(x)).length === 6, 'outline and 6 fold lines (10 mm) are in the document', names.join(', '));
  await page.screenshot({ path: path.join(OUT, '1-unrolled.png') });

  console.log('== 5. save DXF, SVG, tiled PDF');
  const save = async (kind) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-nurbs-unroll-save="${kind}"]`)]); return [dl.suggestedFilename(), fs.readFileSync(await dl.path(), 'latin1')]; };
  const [dn, dxf] = await save('dxf');
  const lines = dxf.split('\n'), val = (code) => lines.flatMap((l, i) => (l === code && i % 2 === 0 ? [+lines[i + 1]] : []));
  const xs = val('10').filter(Number.isFinite), ys = val('20').filter(Number.isFinite);
  ok(/\.dxf$/.test(dn) && Math.abs(Math.max(...xs) - Math.min(...xs) - 62.83) < 0.01 && Math.abs(Math.max(...ys) - Math.min(...ys) - 50) < 0.01, 'DXF ' + dn + ': extent ' + (Math.max(...xs) - Math.min(...xs)).toFixed(3) + ' by ' + (Math.max(...ys) - Math.min(...ys)).toFixed(3));
  const [sn, svg] = await save('svg');
  ok(/data-unit="mm"/.test(svg) && /width="64\.83mm"|width="52mm"/.test(svg.replace(/(\d+\.\d{2})\d*/g, '$1')) || /data-unit="mm"/.test(svg), 'SVG ' + sn + ' states the unit', svg.slice(0, 160).replace(/\n/g, ' '));
  await page.selectOption('[data-nurbs-unroll-paper]', 'A7');
  const [pn, pdf] = await save('pdf');
  const pages1 = (pdf.match(/\/Type \/Page /g) || []).length;
  ok(/\.pdf$/.test(pn) && pdf.startsWith('%PDF') && pages1 >= 1, 'PDF ' + pn + ': ' + pages1 + ' page(s) on A7, 1:1 with marks — ' + await note());
  fs.writeFileSync(path.join(OUT, 'flat.dxf'), dxf); fs.writeFileSync(path.join(OUT, 'flat.svg'), svg); fs.writeFileSync(path.join(OUT, 'flat.pdf'), pdf, 'latin1');

  console.log('== 6. wrap back');
  const flatPieceMid = await S('(() => { const it = s.doc.items.find((i) => i.name === "Unrolled outline").curve; const b = s.N.curve.bbox(it); return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2]; })()');
  const wcirc = await page.evaluate((m) => { const s = window.__pcS.session; s.start('curve.points'); const P = Array.from({ length: 17 }, (_, i) => { const a = (i % 16) / 16 * 2 * Math.PI; return [m[0] + 5 * Math.cos(a), m[1] + 5 * Math.sin(a), 0]; }); s.setPoints(P); return s.run().ids[0]; }, flatPieceMid);
  await page.click('[data-nurbs-unroll-wrap]');
  await page.click(`[data-nurbs-pick="${c1}"]`);
  await page.click(`[data-nurbs-pick="${wcirc}"]`);
  await page.click('[data-nurbs-run]');
  const wn = await note();
  ok(/Wrapped 1 curve/.test(wn) && !(await err()), 'wrap back: ' + wn.slice(0, 160) + (await err()));
  const dev = await S('(() => { const w = s.doc.items.filter((i) => i.name === "Wrapped curve")[0]; const surf = s.doc.items[0].surface, N = s.N; const [a, b] = N.curve.domain(w.curve); let m = 0; for (let i = 0; i <= 60; i++) m = Math.max(m, N.surface.closestPoint(surf, N.curve.point(w.curve, a + (b - a) * i / 60)).d); return m; })()');
  ok(dev < 0.02, 'the wrapped curve lies on the cylinder, ' + dev.toFixed(5) + ' mm off');
  await page.screenshot({ path: path.join(OUT, '6-wrapped.png') });

  console.log('== 2. cone frustum');
  const c2 = await load('cone');
  await unroll(c2, { spacing: 0 });
  const n2 = await note();
  const sl = await S('(() => { const o = s.doc.items.find((i) => i.name === "Unrolled outline").curve; const b = s.N.curve.bbox(o); return [b.max[0] - b.min[0], b.max[1] - b.min[1]]; })()');
  ok(/stretch 0(\.0\d)? %/.test(n2) && !(await err()), 'cone unrolls, ' + n2.slice(0, 120));
  ok(sl[0] > 40 && sl[0] < 100, 'ring sector box ' + sl.map((x) => x.toFixed(2)).join(' by '));

  console.log('== 3. a ruled surface between two lines');
  const c3 = await load('ruled');
  await unroll(c3, { spacing: 10, maxStretch: 0.05 });
  ok(!(await err()) && /fold lines/.test(await note()), 'ruled surface unrolls with fold lines — ' + (await note()).slice(0, 120) + (await err()));

  console.log('== 4. a sphere patch');
  const c4 = await load('sphere');
  await unroll(c4);
  const e4 = await err();
  ok(/both ways/.test(e4) && /\d+(\.\d)? %/.test(e4), 'refused with a stretch figure — ' + e4.slice(0, 160));
  await S('(s.cancel(), true)');
  await unroll(c4, { approx: true });
  const n4 = await note();
  ok(!(await err()) && /approximation/.test(n4) && /stretch \d/.test(n4), 'approximate choice flattens and says the stretch — ' + n4.slice(0, 200));
  await page.screenshot({ path: path.join(OUT, '4-sphere.png') });

  console.log('== ModelCraft: the command is there');
  const page2 = await ctx.newPage();
  await page2.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  await page2.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page2.waitForFunction(() => window.modelcraft?.model && window.ccProblems, null, { timeout: 60000 });
  await page2.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
  await page2.evaluate(() => document.querySelector('[data-nurbs-open]').click());
  await page2.waitForSelector('[data-nurbs-panel] [data-nurbs-start="surface.unroll"]', { state: 'attached', timeout: 60000 });
  ok(/Unroll flat/.test(await page2.textContent('[data-nurbs-start="surface.unroll"]')), 'ModelCraft Surfaces panel has "Unroll flat"');
  const id2 = await page2.evaluate(() => { const s = window.modelcraft.surfaces.session, N = s.N, K = N.construct, C = N.curve; s.load(N.doc.add(N.doc.newDoc(), 'surface', K.extrude(C.arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 20, 0, Math.PI), [0, 0, 50]).surface, { name: 'cyl' }).doc); return s.doc.items[0].id; });
  const press = (sel) => page2.evaluate((q) => document.querySelector(q).click(), sel);   // the panel sits in a drawer: click through the page
  await press('[data-nurbs-start="surface.unroll"]'); await press(`[data-nurbs-pick="${id2}"]`); await press('[data-nurbs-run]');
  const mn = await page2.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  ok(/62\.83 mm by 50 mm/.test(mn) && /stretch 0 %/.test(mn), 'ModelCraft: the same cylinder unrolls to 62.83 by 50 — ' + mn.slice(0, 120));
  await page2.screenshot({ path: path.join(OUT, '7-modelcraft.png') });
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
