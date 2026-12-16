#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-on-surface-g2.mjs: 0.15 MW.810 Surfaces > Curve on surface, "Position, tangent and curvature", in the real page /lab/partcraft:
 * a curve joined to another on the same surface (curvature measured, the card says so), a drag and Undo, a refusal, save and reopen.
 *   tools/gpu-remote/run.sh --session mw810 --lab -- tools/nurbs/browser-on-surface-g2.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/on-surface-g2');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' — ' + d : '')); } };

const problems = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(180000);
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; performance.setResourceTimingBufferSize(20000); try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* private window */ } });
  const openSurfaces = async () => {
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
  };
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 180000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await openSurfaces();
  console.log('  ran on: ' + await machine(page));
  const S = (expr) => page.evaluate('(() => { const st = window.__pcS, s = st.session, N = s.N; return ' + expr + '; })()');
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const err = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-error')].map((e) => e.textContent).join(' '));
  const run = async () => { await page.click('[data-nurbs-run]'); await page.waitForTimeout(400); };
  const curve = async (pts) => { await page.click('[data-nurbs-start="curve.points"]'); await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change'); await run(); };
  /** The screen place (page pixels) of a point of the model. */
  const screen = (p) => page.evaluate((q) => { const v = window.__pcS.host.view, r = v.canvas.getBoundingClientRect(), w = v.camera.position.clone().set(q[0], q[1], q[2]).project(v.camera); return [r.left + (w.x + 1) / 2 * r.width, r.top + (1 - w.y) / 2 * r.height]; }, p);
  const onSurf = (id, u, v) => S(`(() => { const sf = N.doc.item(s.doc, "${id}").surface, a = N.surface.domainU(sf), b = N.surface.domainV(sf); return N.surface.point(sf, a[0] + ${u} * (a[1] - a[0]), b[0] + ${v} * (b[1] - b[0])); })()`);
  const click = async (p) => { const [x, y] = await screen(p); await page.mouse.click(x, y); await page.waitForTimeout(250); };
  const drag = async (from, to) => { const a = await screen(from), b = await screen(to); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(400); };
  const offSurface = (curveId, surfId) => S(`(() => { const sf = N.doc.item(s.doc, "${surfId}").surface, c = N.doc.item(s.doc, "${curveId}").curve, a = c.knots[c.deg], b = c.knots[c.cvs.length]; let m = 0; for (let i = 0; i <= 300; i++) m = Math.max(m, N.surface.closestPoint(sf, N.curve.point(c, a + (b - a) * i / 300)).d); return m; })()`);
  const lastId = () => S('s.doc.items.at(-1).id');
  const count = () => S('s.doc.items.length');

  await S('(s.load(null), true)');
  console.log('== 1. a lofted surface and a first curve on it');
  await curve('-40, 0, -30\n-10, 14, -30\n15, -4, -30\n40, 6, -30'); await curve('-40, 8, 30\n-10, -2, 30\n15, 16, 30\n40, 0, 30');
  const ids = await S('s.doc.items.map((i) => i.id)');
  await page.click('[data-nurbs-start="surface.loft"]'); await page.click(`[data-nurbs-pick="${ids[0]}"]`); await page.click(`[data-nurbs-pick="${ids[1]}"]`); await run();
  const loft = await lastId();
  const look = () => page.evaluate(() => { const v = window.__pcS.host.view; const c = v.camera, t = v.controls.target; t.set(0, 4, 0); const d = c.position.distanceTo(t); c.position.set(t.x + d * 0.25, t.y + d * 0.85, t.z + d * 0.45); c.lookAt(t); v.controls.update(); v.render(); });
  await page.evaluate(() => { const v = window.__pcS.host.view; v.fit?.(); v.render(); });
  await look(); await page.waitForTimeout(300);
  await page.click('[data-nurbs-start="curve.onSurface"]');
  for (const [u, v] of [[0.15, 0.2], [0.25, 0.45], [0.42, 0.5]]) await click(await onSurf(loft, u, v));
  await run();
  const first = await lastId();
  ok(await S(`!!N.doc.item(s.doc, "${first}").on`), 'first curve drawn: ' + await note(), await err());

  console.log('== 2. a second curve joined with position, tangent and curvature');
  await page.click('[data-nurbs-start="curve.onSurface"]');
  for (const [u, v] of [[0.65, 0.62], [0.82, 0.55]]) await click(await onSurf(loft, u, v));
  await page.selectOption('[data-nurbs-opt="startTo"]', first + '.end'); await page.waitForTimeout(250);
  const choices = await page.$$eval('[data-nurbs-opt="startMatch"] option', (o) => o.map((x) => x.textContent));
  ok(choices.join('|') === 'Position|Position and tangent|Position, tangent and curvature', 'Start at choices: ' + choices.join(' | '));
  const endChoices = await (async () => { await page.selectOption('[data-nurbs-opt="endTo"]', first + '.start'); await page.waitForTimeout(250); const c = await page.$$eval('[data-nurbs-opt="endMatch"] option', (o) => o.map((x) => x.textContent)); await page.selectOption('[data-nurbs-opt="endTo"]', ''); await page.waitForTimeout(250); return c; })();
  ok(endChoices.includes('Position, tangent and curvature'), 'End at gains the choice: ' + endChoices.join(' | '));
  await page.selectOption('[data-nurbs-opt="startMatch"]', 'G2'); await page.waitForTimeout(250);
  const n1 = await count(), steps = await S('s.past.length');
  await run();
  const second = await lastId(), said = await note();
  ok(await count() === n1 + 1 && await S('s.past.length') === steps + 1, 'made, one undo step', await err());
  ok(/Start joint: curvature [\d.]+ 1\/mm \(radius [\d.,]+ mm\), within [\d.]+ % of the other curve's\./.test(said), 'the card says so: ' + said);
  const measure = () => S(`(() => { const a = N.doc.item(s.doc, "${first}").curve, b = N.doc.item(s.doc, "${second}").curve; const ka = N.curve.curvatureVector(a, a.knots[a.cvs.length]), kb = N.curve.curvatureVector(b, b.knots[b.deg]); const p = N.curve.endsOf(a).end, q = N.curve.endsOf(b).start; const t1 = N.curve.tangent(a, a.knots[a.cvs.length]), t2 = N.curve.tangent(b, b.knots[b.deg]); return { k: Math.hypot(...ka), k2: Math.hypot(...kb), rel: Math.hypot(ka[0]-kb[0], ka[1]-kb[1], ka[2]-kb[2]) / Math.hypot(...ka), gap: Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]), cos: t1[0]*t2[0]+t1[1]*t2[1]+t1[2]*t2[2], on: N.doc.item(s.doc, "${second}").on }; })()`);
  const m = await measure();
  ok(m.rel < 0.01 && m.gap < 0.001 && m.cos > 0.99999, `measured: curvature ${m.k.toFixed(6)} / ${m.k2.toFixed(6)} 1/mm, difference ${(100 * m.rel).toFixed(4)} %, gap ${m.gap.toExponential(2)} mm`);
  ok(await offSurface(second, loft) <= 0.01, 'on the surface');
  await page.screenshot({ path: path.join(OUT, '1-joined.png') });

  console.log('== 3. drag a point: the condition is kept; Undo');
  await page.click('[data-nurbs-start="curve.points"]'); await page.click('[data-nurbs-cancel]');
  const before = await S(`JSON.stringify(N.doc.item(s.doc, "${second}"))`), last = m.on.uv.length - 1;
  const from = await S(`N.surface.point(N.doc.item(s.doc, "${loft}").surface, ...N.doc.item(s.doc, "${second}").on.uv[${last}])`);
  await drag(from, await onSurf(loft, 0.85, 0.35));
  const d = await measure();
  ok(await S(`JSON.stringify(N.doc.item(s.doc, "${second}"))`) !== before && d.on.startMatch === 'G2', 'the point moved, still a curvature match: ' + await note(), await err());
  ok(d.rel < 0.01 && d.gap < 0.001, `after the drag: difference ${(100 * d.rel).toFixed(4)} %`);
  await page.screenshot({ path: path.join(OUT, '2-dragged.png') });
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
  ok(await S(`JSON.stringify(N.doc.item(s.doc, "${second}"))`) === before, 'one Undo gives the curve back');

  console.log('== 4. a curve whose bend the surface cannot follow');
  // a straight line that ends on the surface along its tangent there, where the surface itself bends
  const line = await S(`(() => { const sf = N.doc.item(s.doc, "${loft}").surface, a = N.surface.domainU(sf), b = N.surface.domainV(sf), u = a[0] + 0.3 * (a[1] - a[0]), v = b[0] + 0.75 * (b[1] - b[0]); const p = N.surface.point(sf, u, v), su = N.surface.derivs(sf, u, v, 1)[1][0], l = Math.hypot(...su); return [p.map((x, i) => x - 15 * su[i] / l), p]; })()`);
  await curve(line.map((p) => p.map((x) => x.toFixed(9)).join(', ')).join('\n'));
  const straight = await lastId();
  await page.click('[data-nurbs-start="curve.onSurface"]');
  for (const [u, v] of [[0.55, 0.75], [0.75, 0.8]]) await click(await onSurf(loft, u, v));
  await page.selectOption('[data-nurbs-opt="startTo"]', straight + '.end'); await page.waitForTimeout(250);
  await page.selectOption('[data-nurbs-opt="startMatch"]', 'G2'); await page.waitForTimeout(250);
  const n2 = await count();
  await run();
  const why = await err();
  ok(await count() === n2 && /curvature cannot be matched/i.test(why), 'refused with the reason: ' + why);
  await page.screenshot({ path: path.join(OUT, '3-refused.png') });
  await page.selectOption('[data-nurbs-opt="startMatch"]', 'G1'); await page.waitForTimeout(250);
  await run();
  ok(await count() === n2 + 1, 'the same curve with Position and tangent is made: ' + await note(), await err());

  console.log('== 5. save and reopen');
  const saved = await S('JSON.stringify(s.doc.items)');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { window.partcraft.savePart(); })]);
  const file = path.join(OUT, 'saved.partcraft.json');
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 180000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await page.evaluate((t) => window.partcraft.openText(t, 'saved.partcraft.json'), text);
  await page.waitForTimeout(800);
  await openSurfaces();
  await page.waitForTimeout(500);
  ok(await S('JSON.stringify(s.doc.items)') === saved, 'reopened: every curve unchanged, the G1 and G2 records too');
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
