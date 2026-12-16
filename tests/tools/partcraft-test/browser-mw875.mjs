#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw875.mjs: PartCraft turn rings (0.15 MW.875; set-up as in browser-mw328.mjs).
 *   A. an assembly part: "About a line" (two clicks on the part's faces) gives one ring round that line; a real pointer drag on it turns
 *      the part about the line (both picked points stay put), one undo step, one undo returns it.
 *   B. Move body, Rotate about the line through two picked corners: the ring sits on that line; a drag sets the angle (the typed box
 *      follows), the body turns about the line, one undo; saved and opened again the body is where it was left.
 *   tools/gpu-remote/run.sh --session mw875p --lab -- tools/partcraft-test/browser-mw875.mjs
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
  await page.waitForSelector('[data-line-pick]');
  ok(await page.locator('[data-line-reset]').isDisabled(), 'A0 · Reset line is off while no line is set');
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const apply = (m, p) => [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);
  const unapply = (m, p) => { const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]]; return [0, 1, 2].map((k) => m[4 * k] * d[0] + m[4 * k + 1] * d[1] + m[4 * k + 2] * d[2]); };
  const undos = () => pc(() => window.partcraft.asmHist.undoStack.length);
  const inst = () => pc((i) => [...window.partcraft.asmPlace.world.get(i)], ip.id);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(600);
  // the lid's top face is z = 10 (local): two points on it, well apart
  const pa = await worldPt(ip.id, [4, 3, 10]), pb = await worldPt(ip.id, [34, 16, 10]);
  await page.click('[data-line-pick]');
  ok(/Click a/.test(await pc(() => document.body.innerText)), 'A1 · About a line asks for two clicks');
  for (const p of [pa, pb]) { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await page.waitForTimeout(300); }
  ok(!(await page.locator('[data-line-reset]').isDisabled()), 'A2 · the line is set (Reset line is on)');
  await page.click('[data-drag-turn]'); await page.waitForTimeout(400);
  const hp = await pc(() => { window.partcraft.view.render(); const o = window.partcraft.view.overlays.get('asm-gizmo'); return o && o.userData.proxy ? { p: o.userData.proxy.position.toArray(), q: o.userData.proxy.quaternion.toArray() } : null; });
  const dd = [0, 1, 2].map((k) => pb[k] - pa[k]), dl = Math.hypot(...dd);
  ok(hp && near(hp.p, pa, 0.05), 'A3 · the handle sits on the first picked point', JSON.stringify(hp));
  // the ring's world axis: the proxy's local Z
  const zax = await pc(() => { const o = window.partcraft.view.overlays.get('asm-gizmo').userData.proxy; const v = o.localToWorld(o.position.clone().set(0, 0, 1)).sub(o.position); return v.toArray(); });
  ok(near(zax, dd.map((v) => v / dl), 1e-6), 'A3 · the ring is square to the picked line', JSON.stringify(zax));
  const ringHit = async (center, axisW, size) => {
    // 3D points on a circle round the axis; the pointer finds the ring where the gizmo says axis Z
    const u0 = Math.abs(axisW[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    let u = cr(axisW, u0); const ul = Math.hypot(...u); u = u.map((v) => v / ul); const w = cr(axisW, u);
    const at = (R, th) => [0, 1, 2].map((k) => center[k] + R * (Math.cos(th) * u[k] + Math.sin(th) * w[k]));
    for (let f = 0.15; f <= 0.9; f += 0.03) for (let th = 0; th < 6.28; th += 0.35) {
      const [x, y] = await screenOf(at(size * f, th)); await page.mouse.move(x, y);
      if (await pc(() => { const o = window.partcraft.view.overlays.get('asm-gizmo') || window.partcraft.view.overlays.get('movebody-ring'); return o?.controls?.axis ?? null; }) === 'Z') return { at, R: size * f, th };
    }
    return null;
  };
  const size = await pc(() => window.partcraft.view.size);
  const m0 = await inst(), n0 = await undos(), La = unapply(m0, pa), Lb = unapply(m0, pb);
  const rg = await ringHit(pa, dd.map((v) => v / dl), size);
  ok(!!rg, 'A4 · the pointer finds the one ring round the line', JSON.stringify(rg && { R: rg.R, th: rg.th }));
  if (rg) {
    const [sx, sy] = await screenOf(rg.at(rg.R, rg.th)); await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { const [x, y] = await screenOf(rg.at(rg.R, rg.th + i * 0.1)); await page.mouse.move(x, y); }
    await page.screenshot({ path: path.join(out, 'mw875-asm-drag.png') });
    await page.mouse.up(); await page.waitForTimeout(500); await pc(() => window.partcraft.asmBuilt());
  }
  const m1 = await inst();
  ok(near(apply(m1, La), pa, 1e-4) && near(apply(m1, Lb), pb, 1e-4), 'A5 · both picked points stay where they were', JSON.stringify([apply(m1, La), apply(m1, Lb)]));
  ok(!near(m1, m0, 1e-3), 'A5 · the part turned');
  ok(await undos() === n0 + 1, 'A5 · one undo step', n0 + ' → ' + await undos());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500); await pc(() => window.partcraft.asmBuilt());
  ok(near(await inst(), m0, 1e-9) && await undos() === n0, 'A6 · one undo returns the part');
  await page.keyboard.press('Escape');
  // B · Move body about the line through two picked corners; the ring turns it
  await pc(() => window.partcraft.built());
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
  const f0 = await pc(() => window.partcraft.part.features.at(-1));
  ok(f0.byPoints === true && f0.from?.p && f0.to?.p, 'B1 · two corners picked', JSON.stringify([f0.from, f0.to]));
  await page.waitForTimeout(800);
  const O = [150, 0, 30], Dn = [80, 30, 0].map((v) => v / Math.hypot(80, 30));
  const info = await pc(() => { const o = window.partcraft.view.overlays.get('movebody-ring'); return o ? { p: o.userData.proxy.position.toArray(), id: o.userData.moveRing } : null; });
  ok(info && near(info.p, O, 1e-4), 'B2 · the ring sits on the picked line (at the first point)', JSON.stringify(info));
  const hist = () => pc(() => window.partcraft.hist.undoStack.length);
  const angle0 = f0.angle, h0 = await hist();
  const size2 = await pc(() => window.partcraft.view.size);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  const rg2 = await ringHit(O, Dn, size2);
  ok(!!rg2, 'B3 · the pointer finds the ring', JSON.stringify(rg2 && { R: rg2.R, th: rg2.th }));
  if (rg2) {
    const [sx, sy] = await screenOf(rg2.at(rg2.R, rg2.th)); await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { const [x, y] = await screenOf(rg2.at(rg2.R, rg2.th + i * 0.1)); await page.mouse.move(x, y); }
    const live = await pc(() => { const e = [...document.querySelectorAll('[data-props] input')].find((i) => i.value && /^-?\d/.test(i.value) && i.closest('div,label')?.textContent?.includes('Angle')); return e ? e.value : null; });
    console.log('    live typed box while dragging:', live);
    await page.screenshot({ path: path.join(out, 'mw875-body-drag.png') });
    await page.mouse.up(); await page.waitForTimeout(600); await built();
  }
  const f1 = await pc(() => window.partcraft.part.features.at(-1));
  ok(Math.abs(f1.angle - angle0) > 5 && Math.abs(((f1.angle - angle0) / 15) - Math.round((f1.angle - angle0) / 15)) < 1e-6, 'B4 · the angle was set in 15° steps', angle0 + ' → ' + f1.angle);
  ok(await hist() === h0 + 1, 'B4 · one undo step', h0 + ' → ' + await hist());
  const typed = await pc(() => { const e = [...document.querySelectorAll('[data-props] input')].find((i) => i.closest('div,label')?.textContent?.includes('Angle')); return e ? Number(e.value) : null; });
  ok(typed !== null && Math.abs(typed - f1.angle) < 1e-3, 'B4 · the typed box shows the angle', String(typed));
  const rot = (p, deg) => { const a = deg * Math.PI / 180, v = p.map((c, i) => c - O[i]), x = [Dn[1] * v[2] - Dn[2] * v[1], Dn[2] * v[0] - Dn[0] * v[2], Dn[0] * v[1] - Dn[1] * v[0]], d = Dn[0] * v[0] + Dn[1] * v[1] + Dn[2] * v[2]; return v.map((c, i) => O[i] + c * Math.cos(a) + x[i] * Math.sin(a) + Dn[i] * d * (1 - Math.cos(a))); };
  const corners = [150, 230].flatMap((x) => [0, 30].flatMap((y) => [0, 30].map((z) => rot([x, y, z], f1.angle))));
  const want = [...[0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))), ...[0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k])))];
  const got = await bbox('f4');
  ok(got.length === 6 && near(got, want, 1e-3), 'B5 · the body turned by that angle about the line through the two points', JSON.stringify([got, want]));
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openPart(await pc(() => { const { P } = window.partcraft; return P.toJSON(P.newPart('other')); }));
  await openPart(saved);
  const again = await bbox('f4');
  ok(again.length === 6 && near(again, got, 1e-9), 'B6 · saved and opened again: the body is where it was left', JSON.stringify(again));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500); await built();
  ok(problems.length === 0, 'no console errors', problems.join(' || '));
} catch (e) { fail++; console.log('  FAIL ' + (e && e.stack ? e.stack : e)); if (problems.length) console.log('    ' + problems.join('\n    ')); await page.screenshot({ path: path.join(out, 'zz-failure.png') }).catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
