#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-on-surface.mjs: 0.15 MW.755 Surfaces > Curve on surface and Offset along surface in the real page /lab/partcraft, with the mouse:
 * a lofted surface, four clicks, a drag, a 5 mm offset, a trim, one undo per step, save and reopen, and a curve on a part face.
 *   tools/gpu-remote/run.sh --session mw755 --lab -- tools/nurbs/browser-on-surface.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/on-surface');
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
  console.log('== 1. a lofted surface, Curve on surface, four clicks');
  await curve('-40, 0, -30\n-10, 14, -30\n15, -4, -30\n40, 6, -30'); await curve('-40, 8, 30\n-10, -2, 30\n15, 16, 30\n40, 0, 30');
  const ids = await S('s.doc.items.map((i) => i.id)');
  await page.click('[data-nurbs-start="surface.loft"]'); await page.click(`[data-nurbs-pick="${ids[0]}"]`); await page.click(`[data-nurbs-pick="${ids[1]}"]`); await run();
  const loft = await lastId();
  ok(await S(`N.doc.item(s.doc, "${loft}").kind === "surface"`), 'the loft is made');
  await page.evaluate(() => { const v = window.__pcS.host.view; v.fit?.(); v.render(); });
  // look at the surface from above and to the side
  await page.evaluate(() => { const v = window.__pcS.host.view, c = v.camera, t = v.controls.target; t.set(0, 4, 0); const d = c.position.distanceTo(t); c.position.set(t.x + d * 0.25, t.y + d * 0.85, t.z + d * 0.45); c.lookAt(t); v.controls.update(); v.render(); });
  await page.waitForTimeout(300);
  await page.click('[data-nurbs-start="curve.onSurface"]');
  ok(await page.locator('[data-nurbs-cmd="curve.onSurface"]').count() === 1, 'the command card is open: ' + await page.locator('[data-nurbs-need]').textContent());
  const places = [[0.25, 0.25], [0.25, 0.75], [0.75, 0.75], [0.75, 0.25]];
  const P = [];
  for (const [u, v] of places) P.push(await onSurf(loft, u, v));
  for (const p of P) await click(p);
  ok(await S('s.onSurf?.uv.length === 4'), 'four clicks placed four points', await S('s.onSurf?.uv.length'));
  ok(await S('!!st.preview'), 'the curve is previewed while drawing');
  await click(P[0]);
  ok(await S('s.opts.closed === true'), 'a click on the first point closes the curve');
  await page.screenshot({ path: path.join(OUT, '1-draft.png') });
  const n0 = await count();
  await run();
  const cid = await lastId();
  ok(await count() === n0 + 1, 'one new curve: ' + await note(), await err());
  const d1 = await offSurface(cid, loft);
  ok(d1 <= 0.01, 'the curve hugs the surface: ' + d1.toExponential(2) + ' mm');
  const hit = await S(`(() => { const c = N.doc.item(s.doc, "${cid}").curve; return ${JSON.stringify(P)}.map((p) => N.curve.closestParam(c, p).d); })()`);
  ok(Math.max(...hit) < 1.0, 'it passes where the clicks were (within a pixel or two): ' + hit.map((x) => x.toFixed(3)).join(' '));
  ok(await S('st.hints.children.some((o) => o.userData.onHandles === 4)'), 'its four points show as dots');
  for (const [name, dir] of [['front', [0, 0.2, 1]], ['side', [1, 0.25, 0]], ['below', [0.3, -0.8, 0.5]]]) {
    await page.evaluate((k) => { const v = window.__pcS.host.view, c = v.camera, t = v.controls.target, d = c.position.distanceTo(t), l = Math.hypot(...k); c.position.set(t.x + d * k[0] / l, t.y + d * k[1] / l, t.z + d * k[2] / l); c.lookAt(t); v.controls.update(); v.render(); }, dir);
    await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, '1-view-' + name + '.png') });
  }
  await page.evaluate(() => { const v = window.__pcS.host.view, c = v.camera, t = v.controls.target, d = c.position.distanceTo(t); c.position.set(t.x + d * 0.25, t.y + d * 0.85, t.z + d * 0.45); c.lookAt(t); v.controls.update(); v.render(); });
  await page.waitForTimeout(300);

  console.log('== 2. drag a point');
  const before = await S(`JSON.stringify(N.doc.item(s.doc, "${cid}").on.uv)`), steps = await S('s.past.length');
  const at2 = await S(`(() => { const it = N.doc.item(s.doc, "${cid}"); return N.surface.point(N.doc.item(s.doc, "${loft}").surface, ...it.on.uv[2]); })()`);
  const eye = await S('st.host.view.camera.position.toArray()');
  await drag(at2, await onSurf(loft, 0.88, 0.86));
  const after = await S(`JSON.stringify(N.doc.item(s.doc, "${cid}").on.uv)`);
  ok(before !== after, 'the point moved: ' + await note(), await err());
  ok(await S('s.past.length') === steps + 1, 'the drag is one undo step');
  ok(JSON.stringify(await S('st.host.view.camera.position.toArray()')) === JSON.stringify(eye), 'the view did not turn while dragging');
  const d2 = await offSurface(cid, loft);
  ok(d2 <= 0.01, 'still on the surface: ' + d2.toExponential(2) + ' mm');
  await page.screenshot({ path: path.join(OUT, '2-dragged.png') });
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
  ok(await S(`JSON.stringify(N.doc.item(s.doc, "${cid}").on.uv)`) === before, 'one Undo puts the point back');
  await page.click('[data-nurbs-redo]'); await page.waitForTimeout(300);
  ok(await S(`JSON.stringify(N.doc.item(s.doc, "${cid}").on.uv)`) === after, 'Redo moves it again');

  console.log('== 3. offset 5 mm, trim');
  await page.click('[data-nurbs-start="curve.offsetSurface"]');
  await page.click(`[data-nurbs-pick="${cid}"]`);
  ok(await S('s.picks.length === 2'), 'the curve brings its surface');
  const nB = await count(), stepsB = await S('s.past.length');
  await run();
  const offsetBy = async (mm) => { await page.click('[data-nurbs-start="curve.offsetSurface"]'); await page.fill('[data-nurbs-opt="distance"]', String(mm)); await page.dispatchEvent('[data-nurbs-opt="distance"]', 'change'); await page.click(`[data-nurbs-pick="${cid}"]`); await run(); };
  const measure = () => S(`(() => { const a = N.doc.item(s.doc, "${cid}").curve, b = N.doc.item(s.doc, "${oid}").curve, lo = b.knots[b.deg], hi = b.knots[b.cvs.length]; let mn = 1e9, mx = 0; for (let i = 0; i <= 120; i++) { const d = N.curve.closestParam(a, N.curve.point(b, lo + (hi - lo) * i / 120)).d; mn = Math.min(mn, d); mx = Math.max(mx, d); } return { mn, mx, len: N.curve.arcLength(b), base: N.curve.arcLength(a) }; })()`);
  // which sign goes inward depends on which way the curve was drawn: outward may run off the surface (refused, nothing added)
  let e1 = await err();
  if (e1) { ok(/run off the surface/.test(e1) && await count() === nB, 'the outward side is refused with the reason: ' + e1); await page.click('[data-nurbs-cancel]'); await offsetBy(-5); e1 = await err(); }
  else {
    const last = await lastId(), longer = await S(`N.curve.arcLength(N.doc.item(s.doc, "${last}").curve) > N.curve.arcLength(N.doc.item(s.doc, "${cid}").curve)`);
    if (longer) { await page.click('[data-nurbs-undo]'); await offsetBy(-5); e1 = await err(); }   // a trim keeps the inside
  }
  const oid = await lastId();
  ok(oid !== cid && !e1 && await count() === nB + 1 && await S('s.past.length') === stepsB + 1, 'the offset is made, one step: ' + await note(), e1);
  const m = await measure();
  ok(m.mn > 4.85 && m.mx < 5.01, `5 mm from the curve (straight-line ${m.mn.toFixed(4)} to ${m.mx.toFixed(4)}, a chord is a little under the distance along the surface)`);
  ok(await offSurface(oid, loft) <= 0.01, 'the offset lies on the surface');
  await page.screenshot({ path: path.join(OUT, '3-offset.png') });
  await page.click('[data-nurbs-start="surface.trimCurve"]'); await page.click(`[data-nurbs-pick="${loft}"]`); await page.click(`[data-nurbs-pick="${oid}"]`); await run();
  ok(await S(`!!N.doc.item(s.doc, "${loft}").trim`), 'the surface is trimmed by the offset curve: ' + await note(), await err());
  await page.screenshot({ path: path.join(OUT, '3-trim.png') });

  console.log('== 4. one undo per step');
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(250);
  ok(await S(`!N.doc.item(s.doc, "${loft}").trim`), 'undo 1: the trim');
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(250);
  ok(await S(`!N.doc.item(s.doc, "${oid}")`), 'undo 2: the offset');
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(250);
  ok(await S(`JSON.stringify(N.doc.item(s.doc, "${cid}").on.uv)`) === before, 'undo 3: the drag');
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(250);
  ok(await S(`!N.doc.item(s.doc, "${cid}")`), 'undo 4: the curve');
  for (let i = 0; i < 4; i++) { await page.click('[data-nurbs-redo]'); await page.waitForTimeout(200); }
  ok(await S(`!!N.doc.item(s.doc, "${cid}") && !!N.doc.item(s.doc, "${loft}").trim`), 'four redos bring all of it back');

  console.log('== 4b. save and reopen');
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
  ok(await S('JSON.stringify(s.doc.items)') === saved, 'reopened: the same curves, surface, trim and points');
  ok(await S(`st.hints.children.some((o) => o.userData.onHandles === 4)`), 'the points can be dragged again');

  console.log('== end match, and a refusal in words');
  await page.evaluate(() => { const v = window.__pcS.host.view, c = v.camera, t = v.controls.target; t.set(0, 4, 0); const d = c.position.distanceTo(t); c.position.set(t.x + d * 0.25, t.y + d * 0.85, t.z + d * 0.45); c.lookAt(t); v.controls.update(); v.render(); });
  await page.waitForTimeout(300);
  await S('(s.load(s.doc), s.start("curve.onSurface"), true)');
  await S(`(N.doc.item(s.doc, "${loft}").trim && (s.doc = N.doc.setTrim(s.doc, "${loft}", null)), s.onChange("doc"), true)`);
  await click(await onSurf(loft, 0.1, 0.1)); await click(await onSurf(loft, 0.1, 0.5));
  await page.selectOption('[data-nurbs-opt="startTo"]', cid + '.start'); await page.waitForTimeout(200);
  await page.selectOption('[data-nurbs-opt="startMatch"]', 'G1'); await page.waitForTimeout(200);
  const n5 = await count();
  await run();
  ok(await count() === n5 + 1, 'a curve that starts tangent to the end of another: ' + await note(), await err());
  const tan = await S(`(() => { const a = N.doc.item(s.doc, "${cid}").curve, b = s.doc.items.at(-1).curve; const p = N.curve.endsOf(a).start, q = N.curve.endsOf(b).start; const t1 = N.curve.tangent(a, a.knots[a.deg]), t2 = N.curve.tangent(b, b.knots[b.deg]); return { gap: Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]), cos: Math.abs(t1[0]*t2[0]+t1[1]*t2[1]+t1[2]*t2[2]) }; })()`);
  ok(tan.gap < 0.001 && tan.cos > 0.99999, `same place and direction (gap ${tan.gap.toExponential(2)} mm)`);
  await page.click('[data-nurbs-start="curve.offsetSurface"]'); await page.fill('[data-nurbs-opt="distance"]', '500'); await page.dispatchEvent('[data-nurbs-opt="distance"]', 'change'); await page.click(`[data-nurbs-pick="${cid}"]`);
  const n6 = await count();
  await run();
  const e6 = await err();
  ok(await count() === n6 && /run off the surface/.test(e6), 'too far is refused with the reason: ' + e6);
  await page.click('[data-nurbs-cancel]');

  console.log('== a face of the part');
  await S('(s.load(null), true)');
  await page.evaluate(() => { const pc = window.partcraft; pc.setWorkspace('design'); });
  await page.evaluate(async () => { const pc = window.partcraft; pc.commit('cylinder', () => pc.P.addFeature(pc.part, 'shape', { kind: 'cylinder' })); await pc.built(); });
  await page.waitForTimeout(1500);
  const faces = await page.evaluate(() => (window.partcraft.regen?.faces || []).map((f) => f.type));
  ok(faces.includes('cylinder') && faces.includes('plane'), 'a cylinder body: faces ' + faces.join(', '));
  await openSurfaces();
  await page.evaluate(() => { const v = window.__pcS.host.view; v.fit?.(); const c = v.camera, t = v.controls.target, d = c.position.distanceTo(t); c.position.set(t.x + d * 0.6, t.y + d * 0.6, t.z + d * 0.55); c.lookAt(t); v.controls.update(); v.render(); });
  await page.waitForTimeout(400);
  for (const type of ['plane', 'cylinder']) {
    await S('(s.load(null), true)');
    // three places on one face, taken from its own triangles and facing the eye
    const spots = await page.evaluate((want) => {
      const h = window.__pcS.host, R = h.regen, m = R.mesh, v = h.view, r = v.canvas.getBoundingClientRect(), found = new Map();
      for (let y = 0.2; y < 0.85; y += 0.02) for (let x = 0.2; x < 0.85; x += 0.02) {
        const hit = v.pickAt(r.left + x * r.width, r.top + y * r.height, { planes: false, edges: false });
        if (!hit || hit.kind !== 'face' || R.faces[hit.face]?.type !== want) continue;
        (found.get(hit.face) || found.set(hit.face, []).get(hit.face)).push([r.left + x * r.width, r.top + y * r.height]);
      }
      const best = [...found.values()].sort((a, b) => b.length - a.length)[0] || [];
      return best.length > 8 ? [best[Math.floor(best.length * 0.15)], best[Math.floor(best.length * 0.5)], best[Math.floor(best.length * 0.85)]] : [];
    }, type);
    ok(spots.length === 3, type + ' face: in view');
    if (spots.length !== 3) continue;
    await page.click('[data-nurbs-start="curve.onSurface"]');
    for (const [x, y] of spots) { await page.mouse.click(x, y); await page.waitForTimeout(250); }
    await run();
    ok(await count() === 2, type + ' face: the face and the curve added in one step: ' + await note(), await err() || String(await count()));
    if (await count() === 2) {
      const [f, c] = await S('s.doc.items.map((i) => i.id)');
      ok(await offSurface(c, f) <= 0.01 && await S('s.past.length') === 1, type + ' face: on it, one undo step');
      await page.screenshot({ path: path.join(OUT, '6-face-' + type + '.png') });
    }
  }
  await ctx.close();
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
