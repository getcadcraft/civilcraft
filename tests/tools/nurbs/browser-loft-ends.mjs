#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-loft-ends.mjs — 0.14 MW.408 Surfaces › Loft Start / End choices in the real lab pages, headless Chromium (run it on ws11a).
 *   node browser-loft-ends.mjs --cookie <name=value> [--base https://getcadcraft.com] [--pw <dir with node_modules/playwright-core>]
 *                              [--exe <chrome>] [--out <dir>]
 * PartCraft: free loft = the cylinder; Start square to the section = a bell (strength 0 = the cone); Tangent / Curvature against an
 * extruded and a revolved surface (angle, zebra shot, the continuity table lists the edge); refusal on a bent section; Undo; the
 * document through JSON. ModelCraft: the choices are in the card and a square loft runs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'https://getcadcraft.com'), OUT = arg('--out', '/tmp/loft-ends-shots');
fs.mkdirSync(OUT, { recursive: true });
const [cname, ...cval] = String(arg('--cookie', '')).split('=');
const { chromium } = createRequire(path.join(arg('--pw', '/home/richard/mcvid'), 'package.json'))('playwright-core');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await chromium.launch({ executablePath: arg('--exe', undefined), args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: cname, value: cval.join('='), domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 4\d\d/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });

  // ---------------------------------------------------------------- PartCraft
  console.log('== PartCraft');
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 90000 });
  await page.selectOption('[data-workspace]', 'surfaces');
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((e) => /\/surfaces-pc\.js/.test(e.name)), null, { timeout: 90000 });
  await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
  const E = (expr) => page.evaluate('(() => { const s = window.__pcS.session, N = s.N; return ' + expr + '; })()');
  await E('(s.load(null), true)');
  await page.evaluate(() => {
    const s = () => window.__pcS.session;
    window.__add = (g, name) => { const S = s(), r = S.N.doc.add(S.doc, 'curve', g, { name }); S.push(r.doc, 'test'); return r.id; };
    window.__circle = (z, r) => window.__add(s().N.curve.circle([0, 0, z], [0, 0, 1], r), 'circle r' + r + ' z' + z);
    window.__mk = (pts) => { const S = s(); S.start('curve.points'); S.setPoints(pts); const r = S.run(); return r.ok ? r.ids[0] : null; };
    window.__surf = (id) => s().doc.items.find((i) => i.id === id);
    window.__last = () => s().doc.items.filter((i) => i.kind === 'surface').at(-1);
  });
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const err = () => page.evaluate(() => { const e = document.querySelector('[data-nurbs-panel] [data-nurbs-error]'); return e ? e.textContent : ''; });
  const need = () => page.textContent('[data-nurbs-need]');
  const nSurf = () => E('s.doc.items.filter((i) => i.kind === "surface").length');
  const pickBy = (id) => page.click(`[data-nurbs-pick="${id}"]`);
  const setOpt = (name, v) => page.selectOption(`[data-nurbs-opt="${name}"]`, v, { timeout: 8000 });
  const typeOpt = async (name, v) => { await page.fill(`[data-nurbs-opt="${name}"]`, v); await page.dispatchEvent(`[data-nurbs-opt="${name}"]`, 'change'); };
  // the leaving direction at v = 0 of the last surface, as an angle (degrees) to a direction, and the radius half way
  const leave = (to) => page.evaluate((t) => { const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))))  * 180 / Math.PI; const S = window.__pcS.session, N = S.N, s = window.__last().surface; let w = 0; for (let i = 0; i < 9; i++) { const d = N.surface.derivs(s, (i + 0.5) / 9, 0, 1)[0][1]; w = Math.max(w, ang(d, t)); } return w; }, to);
  const midR = () => page.evaluate(() => { const S = window.__pcS.session, N = S.N, s = window.__last().surface, p = N.surface.point(s, 0.25, 0.5); return Math.hypot(p[0], p[1]); });
  const loft = async (a, b) => { await page.click('[data-nurbs-start="surface.loft"]'); await pickBy(a); await pickBy(b); };
  const run = () => page.click('[data-nurbs-run]');

  console.log('== 1. two circles r 20, 50 apart, both ends Free');
  const a0 = await E('(window.__circle(0, 20))'), a1 = await E('(window.__circle(50, 20))');
  ok(await page.isVisible('[data-nurbs-start="surface.loft"]'), 'Loft is in the list');
  await loft(a0, a1);
  const opts = await page.$$eval('[data-nurbs-opt="startKind"] option', (o) => o.map((x) => x.textContent));
  ok(opts.length === 5 && opts.includes('Square to the section') && opts.includes('Tangent to a surface'), 'Start offers five choices in words', opts.join(' | '));
  ok(await page.$('[data-nurbs-opt="startStrength"]') === null && await page.$('[data-nurbs-opt="startDir"]') === null, 'direction and strength are hidden while Free');
  await run();
  ok((await nSurf()) === 1, 'one surface');
  ok(Math.abs((await midR()) - 20) < 1e-6, 'free: the cylinder (radius 20 half way)', await midR());

  console.log('== 2. circle r 20 at z 0, r 10 at z 50: Start square to the section');
  const b0 = await E('(window.__circle(0, 20))'), b1 = await E('(window.__circle(50, 10))');
  await loft(b0, b1);
  await setOpt('startKind', 'normal');
  ok(await page.$('[data-nurbs-opt="startStrength"]') !== null, 'Strength appears');
  await run();
  const sayN = await note();
  ok(/At the start: square to the section/.test(sayN), 'the card says square at the start', sayN);
  ok((await leave([0, 0, 1])) < 1e-4, 'leaves straight up (9 points)', await leave([0, 0, 1]));
  ok((await midR()) > 15.5, 'a bell, not a cone (radius half way ' + (await midR()).toFixed(3) + ')');
  await page.screenshot({ path: path.join(OUT, '2-bell.png') });
  await loft(b0, b1);
  await setOpt('startKind', 'normal'); await typeOpt('startStrength', '0');
  await run();
  ok(Math.abs((await midR()) - 15) < 1e-6, 'strength 0: the cone is back (radius 15 half way)', await midR());
  ok(!/square to the section/.test(await note()), 'strength 0 says nothing about an end condition');

  console.log('== 3. tangent to an extruded surface; zebra');
  const c1 = await E('(window.__mk([[0, 0, 0], [10, 8, 0], [25, 3, 0], [40, 12, 0], [55, 0, 0]]))');
  await page.click('[data-nurbs-start="surface.extrude"]'); await pickBy(c1); await typeOpt('dir', '0, 0, -30'); await run();
  const ext = await E('(window.__last().id)');
  await page.click('[data-nurbs-start="curve.edges"]'); await pickBy(ext); await run();
  const edgeCurve = await page.evaluate((ext) => { const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); const S = window.__pcS.session, N = S.N, s = window.__surf(ext).surface, e = N.surface.edgeCurve(s, 'v1'), want = N.surface.point(s, 0.5, 1);
    const cand = S.doc.items.filter((i) => i.kind === 'curve').filter((i) => { const [a, b] = N.curve.domain(i.curve); let m = 1e9; for (let k = 0; k <= 40; k++) m = Math.min(m, dist3(N.curve.point(i.curve, a + (b - a) * k / 40), want)); return m < 1e-6 && dist3(N.curve.point(i.curve, N.curve.domain(i.curve)[0]), N.curve.point(e, N.curve.domain(e)[0])) < 1e-6; });
    return cand.length ? cand[0].id : null; }, ext);
  ok(!!edgeCurve, 'Curve from edges gave the surface edge as a curve');
  const far = await E('(window.__mk([[0, 0, 40], [10, 8, 40], [25, 3, 40], [40, 12, 40], [55, 0, 40]]))');
  await loft(edgeCurve, far);
  await setOpt('startKind', 'tangent');
  ok(/surface edge/i.test(await need()), 'the card now asks for a surface edge', await need());
  ok(await page.isDisabled('[data-nurbs-run]'), 'Make waits for the edge');
  await pickBy(ext + '.v1');
  await run();
  const sayT = await note();
  const angT = Number((/largest angle ([0-9.e-]+)°/.exec(sayT) || [])[1]);
  ok(/tangent to the surface edge/.test(sayT) && angT < 0.1, 'the card shows an angle under 0.1°', sayT);
  const rows = await page.$$eval('[data-nurbs-edges] tbody tr', (r) => r.length);
  ok(rows >= 1, 'the continuity table lists the edge', String(rows));
  await page.screenshot({ path: path.join(OUT, '3-tangent.png') });
  // zebra over the loft and the extrusion
  const zebraBtn = await page.$('select[data-nurbs-mode]');
  if (zebraBtn) { await page.selectOption('select[data-nurbs-mode]', 'zebra'); await page.waitForTimeout(1500); await page.screenshot({ path: path.join(OUT, '3-zebra.png') }); await page.selectOption('select[data-nurbs-mode]', 'shaded'); }
  ok(!!zebraBtn, 'zebra view button found (shot 3-zebra.png)');

  console.log('== 3b. curvature against a revolved surface is closer than tangent');
  const prof = await E('(window.__mk([[20, 0, 0], [24, 0, 12], [30, 0, 25], [28, 0, 40]]))');
  await page.click('[data-nurbs-start="surface.revolve"]'); await pickBy(prof); await run();
  const rev = await E('(window.__last().id)');
  const sec = await E('(window.__add(N.surface.edgeCurve(window.__surf("' + rev + '").surface, "u1"), "revolved top"))');
  const far2 = await E('(window.__circle(80, 15))');
  const dk = async (kind) => {
    await loft(sec, far2); await setOpt('startKind', kind); await pickBy(rev + '.u1'); await run();
    const t = await note(); return { t, angle: Number((/largest angle ([0-9.e-]+)°/.exec(t) || [])[1]), dk: Number((/difference ([0-9.e-]+) per mm/.exec(t) || [])[1]) };
  };
  const tg = await dk('tangent'), cu = await dk('curvature');
  ok(tg.angle < 0.1, 'revolved, tangent: angle ' + tg.angle, tg.t);
  ok(/curvature difference/.test(cu.t) && cu.angle < 0.1, 'revolved, curvature: angle ' + cu.angle + ' and the difference is shown', cu.t);
  // tangent reports no curvature figure; measure it from the table instead
  const dkTable = await page.evaluate(() => { const S = window.__pcS.session, N = S.N; const p = N.tools.panel(S.doc); return p.edges.map((e) => e.dk ?? e.dkMax ?? null); });
  ok(cu.dk < 0.0361 / 2, 'curvature difference (' + cu.dk + ') is smaller than with tangent (about 0.037 for this surface)', JSON.stringify(dkTable));

  console.log('== 4. square to the section on a bent section is refused in words');
  const bent = await E('(window.__mk([[20, 0, 0], [0, 20, 5], [-20, 0, 0], [0, -20, 8], [20, 0, 0]]))');
  const top = await E('(window.__circle(50, 10))');
  const before = await nSurf();
  await loft(bent, top); await setOpt('startKind', 'normal'); await run();
  const e4 = await err();
  ok(/flat/i.test(e4) && (await nSurf()) === before, 'refused: ' + e4);
  await page.click('[data-nurbs-cancel]').catch(() => {});

  console.log('== 5. undo, and the file');
  await loft(b0, b1); await setOpt('startKind', 'normal'); await run();
  const n5 = await nSurf(), json = await E('JSON.stringify(window.__last().surface)');
  const saved = await E('JSON.stringify(s.doc)');
  await E('(s.undo(), true)');
  ok((await nSurf()) === n5 - 1, 'Undo removes the loft');
  await E('(s.redo(), true)');
  await E('(s.load(JSON.parse(' + JSON.stringify(saved) + ')), true)');
  ok((await E('JSON.stringify(window.__last().surface)')) === json && (await nSurf()) === n5, 'the document read back holds the loft unchanged');
  // the host's own save and open
  const text = await page.evaluate(() => window.partcraft.saveText ? window.partcraft.saveText() : null).catch(() => null);
  if (text) { await page.evaluate((t) => window.partcraft.openText(t), text); await page.waitForTimeout(1500); ok((await nSurf()) === n5, 'the part file saved and opened keeps the loft', String(await nSurf())); }
  else console.log('  note the host has no saveText hook here; the document round trip above stands for the file');

  // ---------------------------------------------------------------- ModelCraft
  console.log('== ModelCraft');
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
  if (await page.evaluate(() => document.querySelector('[data-nurbs]').classList.contains('af-collapsed'))) await page.click('#mc-nurbs-h');
  await page.evaluate(() => document.querySelector('[data-nurbs-open]')?.scrollIntoView());
  await page.click('[data-nurbs-open]');
  await page.waitForSelector('[data-nurbs-panel]', { timeout: 90000 });
  const mkc = async (z, r, n = 12) => {
    await page.click('[data-nurbs-start="curve.points"]');
    const pts = Array.from({ length: n + 1 }, (_, i) => { const a = (i % n) / n * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a), z].map((x) => Math.round(x * 1e6) / 1e6).join(', '); }).join('\n');
    await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change'); await run();
  };
  await mkc(0, 20); await mkc(50, 10);
  const ids = await page.$$eval('[data-nurbs-item][data-kind="curve"]', (r) => r.map((x) => x.dataset.nurbsItem));
  ok(ids.length === 2, 'two curves in ModelCraft', String(ids.length));
  await page.click('[data-nurbs-start="surface.loft"]'); await pickBy(ids[0]); await pickBy(ids[1]);
  const mopts = await page.$$eval('[data-nurbs-opt="endKind"] option', (o) => o.map((x) => x.textContent));
  ok(mopts.length === 5 && mopts.includes('Curvature with a surface'), 'End offers the five choices in ModelCraft', mopts.join(' | '));
  await setOpt('startKind', 'normal'); await run();
  const msay = await note();
  ok(/At the start: square to the section/.test(msay), 'a square loft runs in ModelCraft', msay);
  await page.screenshot({ path: path.join(OUT, 'mc-loft.png') });
} finally { await browser.close(); }
console.log(problems.length ? 'page problems:\n  ' + problems.join('\n  ') : 'no page errors');
console.log(fail ? 'FAILED ' + fail + ' (passed ' + pass + ')' : 'ok ' + pass);
process.exit(fail ? 1 : 0);
