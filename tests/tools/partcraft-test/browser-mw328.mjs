#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw328.mjs: MW.328 PartCraft assembly: a free part's turn handle gets a Pivot (typed X Y Z, or a click on a face), and Move body
 * can turn about the line through two picked points.
 *   1. a free part: set the pivot typed; "Drag to turn" puts the handle at the pivot; typed Turn 90° about Z turns the part about the pivot
 *      (a point 10 mm from the pivot lands exactly where the arithmetic says); one undo step;
 *   2. save as text and open again: the part is where it was left;
 *   3. Pick pivot: a click on the part's face puts the pivot there; Reset pivot: back at the part's center;
 *   4. drag a ring of the handle: the part turns about the pivot, one undo returns it; 5. the picked pivot is the clicked point;
 *   6. Move body Rotate about the line through two picked corners, saved and opened again.
 *   tools/gpu-remote/run.sh --session mw328p --lab -- tools/partcraft-test/browser-mw328.mjs
 *
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const out = process.env.CC_OUT || path.resolve('tmp'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' | ' + d : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
setTimeout(() => { console.log(`  FAIL watchdog: stopped after 300 s\n${pass} passed, ${fail + 1} failed`); process.exit(1); }, 300000).unref();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|429/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
await pc(() => window.partcraft.built());
// the assembly (two 40 x 20 x 10 boxes: a base and a free lid) is built in the page with the app's own modules
const makeText = () => pc(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const imp = (n) => import(Object.entries(map).find(([k]) => k.endsWith('/partcraft/dev/' + n))?.[1] || '/assets/apps/partcraft/dev/' + n);
  const [A, P, S] = await Promise.all([imp('assembly.js'), imp('part.js'), imp('sketch.js')]);
  const box = (name) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 }); return part; };
  const asm = A.newAssembly('Pivot'); A.insertPart(asm, box('Base')); const lid = A.insertPart(asm, box('Lid'));
  window.__A = A;
  return { text: A.toJSON(asm), lid: lid.id };
});
const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'p.partcraft-asm.json'), text); await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await pc(() => window.partcraft.asmBuilt()); };
const place = (id) => pc((i) => window.partcraft.asm.instances.find((x) => x.id === i).place, id);
const worldPt = (id, local) => pc(({ id, local }) => { const m = window.partcraft.asmPlace.world.get(id); return [0, 1, 2].map((k) => m[k] * local[0] + m[4 + k] * local[1] + m[8 + k] * local[2] + m[12 + k]); }, { id, local });
const near = (a, b, e = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < e);
try {
  const made = await makeText(); const ip = { id: made.lid };
  await open(made.text);
  await page.click(`[data-inst="${ip.id}"]`);
  await page.waitForSelector('[data-pivot-set]');
  ok(await page.locator('[data-pivot-reset]').isDisabled(), '0 · Reset pivot is off while no pivot is set');
  const p0 = await worldPt(ip.id, [30, 0, 0]);
  // 1 · pivot at (10, 0, 0) typed, turn 90° about Z
  await page.fill('[data-pivot="x"]', '10'); await page.fill('[data-pivot="y"]', '0'); await page.fill('[data-pivot="z"]', '0');
  await page.click('[data-pivot-set]');
  ok(/Pivot set at 10/.test(await pc(() => document.body.innerText)), '1 · the status says the pivot is set');
  await page.click('[data-drag-turn]');
  const prox = await pc(() => { window.partcraft.view.render(); const o = window.partcraft.view.overlays.get('asm-gizmo'); return o && o.userData.proxy ? o.userData.proxy.position.toArray() : null; });
  ok(prox && near(prox, [10, 0, 0], 1e-6), '1 · the turn handle sits at the pivot', JSON.stringify(prox));
  await page.keyboard.press('Escape');
  await page.selectOption('#pc-turn-angle ~ select, select:near(#pc-turn-angle)', 'z', { timeout: 1000 }).catch(() => {});
  await pc(() => { const s = [...document.querySelectorAll('select')].find((x) => [...x.options].map((o) => o.value).join() === 'x,y,z'); if (s) { s.value = 'z'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await page.fill('#pc-turn-angle', '90'); await page.dispatchEvent('#pc-turn-angle', 'change');
  const u0 = await pc(() => window.partcraft.asmHist?.undoStack?.length ?? -1);
  await page.click('[data-turn-go]', { timeout: 3000 }).catch(async () => { await page.getByRole('button', { name: /^Turn$/ }).first().click(); });
  await pc(() => window.partcraft.asmBuilt());
  const p1 = await worldPt(ip.id, [30, 0, 0]);
  // about (10,0,0) by +90° about Z: (30,0,0) -> (10,20,0)
  ok(near(p1, [10, 20, p0[2]], 1e-4), '1 · a point 20 mm from the pivot turns about it: (30,0) → (10,20)', JSON.stringify(p1));
  const u1 = await pc(() => window.partcraft.asmHist?.undoStack?.length ?? -1);
  ok(u1 === u0 + 1, '1 · one undo step', u0 + ' → ' + u1);
  // 2 · save and open again
  const txt = await pc(() => JSON.stringify(window.partcraft.asm));
  const placed = await place(ip.id);
  await open(await pc((t) => window.__A.toJSON(JSON.parse(t)), txt));
  const placed2 = await place(ip.id);
  ok(near(placed2, placed, 1e-9), '2 · after saving and opening again the part is where it was left');
  // 3 · Pick pivot then Reset
  await page.click(`[data-inst="${ip.id}"]`);
  await page.click('[data-pivot-pick]');
  ok(/Click a point/.test(await pc(() => document.body.innerText)), '3 · Pick pivot asks for a click on a face');
  await page.screenshot({ path: path.join(out, 'mw328-pivot.png') });
  await page.keyboard.press('Escape');
  await page.fill('[data-pivot="x"]', '5'); await page.click('[data-pivot-set]');
  ok(!(await page.locator('[data-pivot-reset]').isDisabled()), '3 · Reset pivot is on once a pivot is set');
  await page.click('[data-pivot-reset]');
  ok(await page.locator('[data-pivot-reset]').isDisabled(), '3 · Reset pivot puts it back at the center');
  // 4 · drag a ring of the part handle with the pointer: the part turns about the pivot; one undo returns it
  const inst = () => pc((i) => [...window.partcraft.asmPlace.world.get(i)], ip.id);
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const apply = (m, p) => [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);
  const unapply = (m, p) => { const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]]; return [0, 1, 2].map((k) => m[4 * k] * d[0] + m[4 * k + 1] * d[1] + m[4 * k + 2] * d[2]); };   // rigid inverse
  const undos = () => pc(() => window.partcraft.asmHist.undoStack.length);
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  const pivot = await worldPt(ip.id, [0, 0, 10]);   // a corner of the lid
  for (const [k, ax] of ['x', 'y', 'z'].entries()) await page.fill(`[data-pivot="${ax}"]`, String(pivot[k]));
  await page.click('[data-pivot-set]');
  await page.click('[data-drag-turn]'); await page.waitForTimeout(400);
  const [cx, cy] = await screenOf(pivot);
  const axisAt = async (x, y) => { await page.mouse.move(x, y); return pc(() => window.partcraft.view.overlays.get('asm-gizmo')?.controls?.axis ?? null); };
  let ring = null;
  for (let r = 20; r <= 200 && !ring; r += 3) for (const a of [0.6, 2.2, 3.9, 5.4]) { if (await axisAt(cx + r * Math.cos(a), cy - r * Math.sin(a)) === 'Z') { ring = { r: r + 1, a }; break; } }
  ok(!!ring, '4 · the pointer finds the Z ring around the pivot', JSON.stringify(ring));
  const m0 = await inst(), n0 = await undos(), L = unapply(m0, pivot);
  if (ring) {
    await axisAt(cx + ring.r * Math.cos(ring.a), cy - ring.r * Math.sin(ring.a));
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) { const a = ring.a + i * 0.07; await page.mouse.move(cx + ring.r * Math.cos(a), cy - ring.r * Math.sin(a)); }
    await page.mouse.up(); await page.waitForTimeout(500); await pc(() => window.partcraft.asmBuilt());
  }
  const m1 = await inst();
  const turned = Math.atan2(m1[0] * m0[1] - m1[1] * m0[0], m1[0] * m0[0] + m1[1] * m0[1]) * -180 / Math.PI;
  ok(Math.abs(turned) > 15, '4 · dragging the ring turns the part', turned.toFixed(3) + '°');
  ok(near(apply(m1, L), pivot, 1e-6), '4 · the point of the part at the pivot has not moved', JSON.stringify([apply(m1, L), pivot]));
  ok(await undos() === n0 + 1, '4 · one undo step', n0 + ' → ' + await undos());
  await page.screenshot({ path: path.join(out, 'mw328-drag.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500); await pc(() => window.partcraft.asmBuilt());
  ok(near(await inst(), m0, 1e-9) && await undos() === n0, '4 · one undo returns the part', JSON.stringify(await inst()));
  // 5 · Pick pivot: a click on a face puts the pivot there
  await page.keyboard.press('Escape');
  await page.click(`[data-inst="${ip.id}"]`);
  await page.click('[data-pivot-reset]').catch(() => {});
  await page.click('[data-pivot-pick]');
  const [fx, fy] = await screenOf(await worldPt(ip.id, [31, 13, 10]));
  const hit = await pc(([x, y]) => { const h = window.partcraft.view.pickAt(x, y, { planes: false, edges: false }); return h ? { kind: h.kind, inst: h.inst, p: h.worldPoint } : null; }, [fx, fy]);
  ok(hit && hit.kind === 'face' && hit.inst === ip.id, '5 · there is a face of the part under the pointer', JSON.stringify(hit));
  await page.mouse.click(fx, fy); await page.waitForTimeout(400);
  const typed = await Promise.all(['x', 'y', 'z'].map((a) => page.inputValue(`[data-pivot="${a}"]`)));
  ok(hit && near(typed.map(Number), hit.p, 1e-5), '5 · the pivot moved to the clicked point', JSON.stringify([typed, hit && hit.p]));
  await page.click('[data-drag-turn]'); await page.waitForTimeout(300);
  const prox5 = await pc(() => window.partcraft.view.overlays.get('asm-gizmo')?.userData.proxy?.position.toArray() ?? null);
  ok(prox5 && hit && near(prox5, hit.p, 1e-5), '5 · the handle sits at the picked point', JSON.stringify([prox5, hit && hit.p]));
  await page.keyboard.press('Escape');
  // 6 · Move body: Rotate about the line through two picked corners, saved and opened again
  const built = () => pc(() => window.partcraft.built());
  const bbox = (id) => pc((i) => { const b = (window.partcraft.regen.bodies || []).find((x) => x.id === i); return b ? [...b.bbox.min, ...b.bbox.max] : []; }, id);
  const openPart = async (t) => {
    // opening a part over a changed assembly asks first: start the open, answer "discard", then wait for it
    await pc((t) => { window.__op = window.partcraft.openText(t, 'MW328.partcraft.json'); }, t);
    const d = page.locator('dialog[open] button[data-key="discard"]');
    await page.waitForTimeout(500);
    if (await d.isVisible()) await d.click();
    await pc(() => window.__op);
    await page.waitForFunction(() => window.partcraft.mode !== 'assembly'); await built(); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(400); await page.keyboard.press('Escape');
  };
  // bodies need the Exact Solids add-on (the mesh kernel has one solid)
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  page.on('dialog', (d) => d.accept().catch(() => {}));   // leaving a changed assembly may ask
  await page.reload({ waitUntil: 'networkidle' });   // an add-on switches on when the page loads
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen && window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 60000 });
  await built();
  await openPart(await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('MW328');
    [[0, 0, 100, 50, 20], [150, 0, 230, 30, 30]].forEach(([x0, y0, x1, y1, d], i) => { const sk = S.newSketch(); S.addRect(sk, [x0, y0], [x1, y1]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: d, ...(i ? { op: 'new' } : {}) }); });
    return JSON.stringify(part); }));
  await pc(() => window.partcraft.exactReady());
  ok((await pc(() => window.partcraft.regen.bodies?.length ?? 0)) === 2, '6 · the part has two bodies', JSON.stringify(await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message))));
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="movebody"]'); await built();
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  await control('Move').selectOption('rotate'); await built();
  await page.selectOption('[data-axis-how]', 'points'); await built();
  for (const [key, p] of [['from', [156, 0, 30]], ['to', [224, 30, 30]]]) {
    await page.click(`[data-props] [data-bslot="${key}"]`); await page.waitForTimeout(150);
    const [x, y] = await screenOf(p); await page.mouse.click(x, y); await built(); await page.waitForTimeout(200);
  }
  const f = await pc(() => window.partcraft.part.features.at(-1));
  ok(f.byPoints === true && f.from?.p && f.to?.p && near(f.from.p, [150, 0, 30]) && near(f.to.p, [230, 30, 30]), '6 · two corners picked: From (150,0,30), To (230,30,30)', JSON.stringify([f.from, f.to]));
  // the box [150,230]x[0,30]x[0,30] turned 90 degrees about that diagonal (Rodrigues on its eight corners)
  const O = [150, 0, 30], D = [80, 30, 0].map((v) => v / Math.hypot(80, 30));
  const rot = (p, deg) => { const a = deg * Math.PI / 180, v = p.map((c, i) => c - O[i]), x = [D[1] * v[2] - D[2] * v[1], D[2] * v[0] - D[0] * v[2], D[0] * v[1] - D[1] * v[0]], d = D[0] * v[0] + D[1] * v[1] + D[2] * v[2]; return v.map((c, i) => O[i] + c * Math.cos(a) + x[i] * Math.sin(a) + D[i] * d * (1 - Math.cos(a))); };
  const corners = [150, 230].flatMap((x) => [0, 30].flatMap((y) => [0, 30].map((z) => rot([x, y, z], 90))));
  const want = [...[0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))), ...[0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k])))];
  const got = await bbox('f4');
  ok(got.length === 6 && near(got, want, 1e-3), '6 · the body turned 90° about the line through the two points', JSON.stringify([got, want]));
  await page.screenshot({ path: path.join(out, 'mw328-movebody.png') });
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openPart(await pc(() => { const { P, part } = window.partcraft; const t = P.toJSON(P.newPart('other')); return t; }));
  ok((await bbox('f4')).length === 0, '6 · another part opened in between');
  await openPart(saved);
  const again = await bbox('f4');
  ok(again.length === 6 && near(again, got, 1e-9) && (await pc(() => window.partcraft.part.features.at(-1).byPoints)) === true, '6 · saved and opened again: the body is where it was left', JSON.stringify(again));
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack ? e.stack : e)); if (problems.length) console.log('    ' + problems.join('\n    ')); await page.screenshot({ path: path.join(out, 'zz-failure.png') }).catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
