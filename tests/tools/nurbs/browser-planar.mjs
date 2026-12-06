#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-planar.mjs — 0.13 MW.41 Surfaces › Flat surface in the real page /lab/partcraft, headless Chromium: closed curves are made
 * through the session (as the Curve points command does), Flat surface is driven through the panel (start, pick, Make). Checks the
 * brief's acceptance 1–7: area against the curve's own area, two holes, two faces, refusals in words, a tilted plane, Offset / Thicken /
 * Make solid (join) on the result, STEP out and read back, Undo / Redo, the document through JSON and back.
 *   node tools/nurbs/browser-planar.mjs [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/planar')));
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
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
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

  console.log('== 1. one closed curve through six points');
  ok(await page.isVisible('[data-nurbs-start="surface.planar"]'), 'Flat surface is in the Surfaces list');
  const label = await page.textContent('[data-nurbs-start="surface.planar"]');
  ok(/Flat surface/.test(label), 'the button reads "Flat surface"', label);
  const c1 = await mk([[0, 0, 0], [60, -10, 0], [110, 20, 0], [90, 70, 0], [30, 80, 0], [-10, 40, 0], [0, 0, 0]]);
  await flat([c1]);
  ok((await nSurf()) === 1, 'one surface');
  const sid = await S('s.doc.items.find((i) => i.kind === "surface").id');
  const a1 = await areaOf(sid), e1 = await areaOfCurve(c1);
  ok(Math.abs(a1 - e1) / e1 < 2e-3, 'area ' + a1.toFixed(2) + ' vs the curve\'s own ' + e1.toFixed(2));
  ok(/Flat surface: 1 surface/.test(await note()), 'status line: ' + (await note()).slice(0, 120));
  await page.screenshot({ path: path.join(OUT, '1-one.png') });

  console.log('== 2. two holes');
  await S('(s.load(null), true)');
  const outer = await mk([[0, 0, 0], [200, 0, 0], [200, 120, 0], [0, 120, 0], [0, 0, 0]]);
  const h1 = await mk(circ(50, 60, 15)), h2 = await mk(circ(140, 60, 20));
  await flat([outer, h1, h2]);
  const sid2 = await S('s.doc.items.find((i) => i.kind === "surface").id');
  const a2 = await areaOf(sid2), want2 = await areaOfCurve(outer) - await areaOfCurve(h1) - await areaOfCurve(h2);
  ok((await nSurf()) === 1 && Math.abs(a2 - want2) / want2 < 2e-3, 'one surface with two holes: ' + a2.toFixed(2) + ' vs ' + want2.toFixed(2));
  ok((await S('s.doc.items.find((i) => i.kind === "surface").trim.holes.length')) === 2, 'two hole loops');
  await page.screenshot({ path: path.join(OUT, '2-holes.png') });

  console.log('== 3. two curves side by side');
  await S('(s.load(null), true)');
  const l = await mk(circ(-50, 0, 20)), r = await mk(circ(50, 0, 20));
  await flat([l, r]);
  ok((await nSurf()) === 2, 'two surfaces');

  console.log('== 4. refusals');
  await S('(s.load(null), true)');
  const open = await mk([[0, 0, 0], [50, 0, 0], [50, 50, 0]]);
  await flat([open]);
  ok(/not closed/.test(await err()) && (await err()).includes(open), 'open curve refused, naming it — ' + await err());
  ok((await nSurf()) === 0, 'nothing was made');
  await S('(s.cancel(), true)');
  const lifted = await mk([[0, 0, 0], [50, 0, 0], [50, 50, 5], [0, 50, 0], [0, 0, 0]]);
  await flat([lifted]);
  ok(/not flat/.test(await err()) && /mm off/.test(await err()), 'lifted point refused with the distance — ' + await err());
  await S('(s.cancel(), true)');
  const x1 = await mk(circ(0, 0, 20)), x2 = await mk(circ(25, 0, 20));
  await flat([x1, x2]);
  ok(/crosses/.test(await err()), 'crossing curves refused — ' + await err());
  await S('(s.cancel(), true)');
  await page.screenshot({ path: path.join(OUT, '4-refused.png') });

  console.log('== 5. a tilted plane');
  await S('(s.load(null), true)');
  // a circle of radius 30 in the plane x + 2y + 3z = 0, from two perpendicular unit vectors in it
  const n = [1, 2, 3], nl = Math.hypot(...n), u = [2, -1, 0].map((v) => v / Math.hypot(2, 1)), w0 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], w = w0.map((v) => v / nl);
  const tp = Array.from({ length: 13 }, (_, i) => { const a = (i % 12) / 12 * 2 * Math.PI; return [0, 1, 2].map((k) => 30 * (Math.cos(a) * u[k] + Math.sin(a) * w[k]) + 5); });
  const tc = await mk(tp);
  await flat([tc]);
  const sid5 = await S('s.doc.items.find((i) => i.kind === "surface").id');
  const nrm = await S('(() => { const it = s.doc.items.find((i) => i.kind === "surface"); return s.N.surface.normal(it.surface, 0.5, 0.5); })()');
  ok(Math.abs(nrm[0] * n[0] + nrm[1] * n[1] + nrm[2] * n[2]) / nl > 0.9999, 'the surface normal is the plane\'s normal: ' + nrm.map((v) => v.toFixed(4)).join(', '));
  const a5 = await areaOf(sid5), e5 = await areaOfCurve(tc);
  ok(Math.abs(a5 - e5) / e5 < 2e-3, 'tilted area ' + a5.toFixed(2) + ' vs ' + e5.toFixed(2));

  console.log('== 6. offset, thicken, join');
  await S('(s.load(null), true)');
  const cc = await mk(circ(0, 0, 20, 0, 24)), cc2 = await mk(circ(0, 0, 20, 20, 24));
  await flat([cc]);
  const f0 = await S('s.doc.items.filter((i) => i.kind === "surface")[0].id');
  await page.click('[data-nurbs-start="surface.offset"]');
  await page.click(`[data-nurbs-pick="${f0}"]`);
  await page.fill('[data-nurbs-opt="distance"]', '2'); await page.dispatchEvent('[data-nurbs-opt="distance"]', 'change');
  await page.click('[data-nurbs-run]');
  ok((await nSurf()) === 2 && !(await err()), 'Offset by 2 worked — ' + (await err() || (await note()).slice(0, 80)));
  const zOff = await S('(() => { const it = s.doc.items.filter((i) => i.kind === "surface")[1]; return Math.abs(s.N.surface.point(it.surface, 0.5, 0.5)[2]); })()');
  ok(Math.abs(zOff - 2) < 1e-6, 'the offset face lies 2 mm away: ' + zOff);
  await page.click('[data-nurbs-start="solid.thicken"]');
  await page.click(`[data-nurbs-pick="${f0}"]`);
  await page.click('[data-nurbs-run]');
  ok(!(await err()) && (await S('s.doc.solids.length')) === 1, 'Thicken worked — ' + (await err() || (await note()).slice(0, 120)));
  await S('(s.load(null), true)');
  const k0 = await mk(circ(0, 0, 20, 0, 24)), k1 = await mk(circ(0, 0, 20, 20, 24));
  await flat([k0]); await flat([k1]);
  await page.click('[data-nurbs-start="surface.extrude"]');
  await page.click(`[data-nurbs-pick="${k0}"]`);
  await page.fill('[data-nurbs-opt="dir"]', '0, 0, 20'); await page.dispatchEvent('[data-nurbs-opt="dir"]', 'change');
  await page.click('[data-nurbs-run]');
  ok((await nSurf()) === 3 && !(await err()), 'an extruded wall on the same curve — ' + await err());
  await page.click('[data-nurbs-start="solid.make"]');
  await page.click('[data-nurbs-run]');
  await page.waitForFunction(() => document.querySelector('[data-nurbs-solid]'), null, { timeout: 60000 });
  const mr = await note();
  ok((await S('s.doc.solids.length')) === 1 && !(await err()), 'the two flat faces and the wall join into one closed solid — ' + mr.slice(0, 160));
  const vol = await S('s.N.solid.mesh(s.doc, s.doc.solids[0].id).report.volume');
  ok(Math.abs(vol - Math.PI * 400 * 20) / (Math.PI * 400 * 20) < 5e-3, 'solid volume ' + vol.toFixed(1) + ' vs ' + (Math.PI * 400 * 20).toFixed(1));
  await page.screenshot({ path: path.join(OUT, '6-join.png') });

  console.log('== 7. STEP, undo / redo, save and reload');
  await S('(s.load(null), true)');
  const q0 = await mk([[0, 0, 0], [200, 0, 0], [200, 120, 0], [0, 120, 0], [0, 0, 0]]), q1 = await mk(circ(100, 60, 25));
  await flat([q0, q1]);
  const sidq = await S('s.doc.items.find((i) => i.kind === "surface").id');
  const aq = await areaOf(sidq);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-nurbs-export="step"]')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  ok(/ADVANCED_FACE|B_SPLINE_SURFACE|PLANE/.test(text), 'a STEP file was written (' + text.length + ' bytes)');
  const back = await page.evaluate((t) => { const s = window.__pcS.session, d = s.N.step.readStep(t), it = d.items.find((i) => i.kind === 'surface'); return { n: d.items.filter((i) => i.kind === 'surface').length, trimmed: !!(it && it.trim), holes: it && it.trim ? it.trim.holes.length : -1, area: it ? s.N.trim.area(it.surface, it.trim || null, { tol: 0.01 }) : 0 }; }, text);
  ok(back.n === 1 && back.trimmed && back.holes === 1 && Math.abs(back.area - aq) / aq < 3e-3, 'the file reads back as a trimmed face with the hole, area ' + back.area.toFixed(2) + ' vs ' + aq.toFixed(2));
  await page.click('[data-nurbs-undo]');
  ok((await nSurf()) === 0, 'Undo removes the flat surface');
  await page.click('[data-nurbs-redo]');
  ok((await nSurf()) === 1 && Math.abs((await areaOf(sidq)) - aq) < 1e-6, 'Redo brings it back with the same area');
  const saved = await S('JSON.stringify(s.N.doc.toJSON(s.doc))');
  await S('(s.load(null), true)');
  ok((await nSurf()) === 0, 'cleared');
  const re = await page.evaluate(async (j) => { const s = window.__pcS.session; s.load(s.N.doc.fromJSON(JSON.parse(j))); const it = s.doc.items.find((i) => i.kind === 'surface'); return { n: s.doc.items.length, area: s.N.trim.area(it.surface, it.trim, { tol: 0.01 }), holes: it.trim.holes.length }; }, saved);
  ok(re.holes === 1 && Math.abs(re.area - aq) < 1e-6, 'saved document loads again with the same face: ' + re.area.toFixed(2));
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
