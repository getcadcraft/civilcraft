#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-g-threads.mjs — 0.15 MW.730 on /lab/partcraft: G pipe threads (ISO 228-1) in the Thread panel and the tapped hole,
 * the callouts on a drawing, Save and reopen. Run: PC_EXACT=0 node tools/partcraft-test/browser-g-threads.mjs
 * (the helpers below are those of browser-inch-threads.mjs).
 *
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, F } = h;
const limited = [];   // requests the site's rate limit turned away (several checks run from this one address)
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const field = (label) => page.locator(`.pc-right label:text-is("${label}") + select`);
const info = (id) => pc((id) => { const p = window.partcraft; const th = p.regen.threads.get(id), r = p.regen.results.get(id); return { st: r?.status, warn: r?.warning || r?.message || '', callout: th?.callout, vol: p.regen.stats.volume, bodies: p.regen.stats.bodies }; }, id);
/** Crest heights along the axis on the half-plane at angle `deg` about it, from the mesh itself. */
const crests = (o, deg, rLo, rHi, y0, y1) => pc(({ o, deg, rLo, rHi, y0, y1 }) => {
  const m = window.partcraft.regen.mesh, P = m.positions, I = m.indices, a = deg * Math.PI / 180;
  const u = [Math.cos(a), 0, -Math.sin(a)], n = [Math.sin(a), 0, Math.cos(a)];   // turned counter-clockwise about +y
  const segs = [];
  for (let t = 0; t < I.length; t += 3) {
    const q = [0, 1, 2].map((k) => { const i = I[t + k] * 3, d = [P[i] - o[0], P[i + 1], P[i + 2] - o[2]]; return { s: d[0] * n[0] + d[2] * n[2] + 1e-7, r: d[0] * u[0] + d[2] * u[2], y: d[1] }; });
    const x = [];
    for (let k = 0; k < 3; k++) { const A = q[k], B = q[(k + 1) % 3]; if ((A.s < 0) !== (B.s < 0)) { const f = A.s / (A.s - B.s); x.push([A.r + f * (B.r - A.r), A.y + f * (B.y - A.y)]); } }
    if (x.length === 2 && x[0][0] > 0 && x[1][0] > 0 && Math.max(x[0][0], x[1][0]) < rHi + 0.2 && Math.min(x[0][0], x[1][0]) > rLo - 0.2) segs.push(x);
  }
  const N = 8000, mid = (rLo + rHi) / 2, runs = [];
  let from = null, flat = 0, all = 0;
  for (let k = 0; k <= N; k++) {
    const y = y0 + (y1 - y0) * k / N;
    let r = 0;
    for (const [A, B] of segs) { const lo = Math.min(A[1], B[1]), hi = Math.max(A[1], B[1]); if (y >= lo && y <= hi && hi > lo) r = Math.max(r, A[0] + (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1])); }
    if (r > 0) { all++; if (r > rHi - 0.01 * (rHi - rLo)) flat++; }
    if (r > mid) { if (from === null) from = y; } else if (from !== null) { runs.push((from + y) / 2); from = null; }
  }
  return { at: runs, flat: flat / Math.max(1, all) };
}, { o, deg, rLo, rHi, y0, y1 });
/** → { tpi, hand, count, flat } of the thread on the boss. */
async function measure(o, rLo, rHi, y0, y1) {
  const a = await crests(o, 0, rLo, rHi, y0, y1), b = await crests(o, 90, rLo, rHi, y0, y1);
  const inner = a.at.slice(1, -1), p = (inner.at(-1) - inner[0]) / (inner.length - 1);
  const shift = ((((b.at[3] - a.at[3]) / p) % 1) + 1) % 1;
  return { tpi: 25.4 / p, hand: Math.abs(shift - 0.25) < 0.08 ? 'right' : Math.abs(shift - 0.75) < 0.08 ? 'left' : 'unclear ' + shift.toFixed(2), count: a.at.length, flat: a.flat };
}

try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const block = (w) => { const p = P.newPart('Fitting'); const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, w).sk }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 10 }); return { p, e1 }; };
  const onTop = (p, e1, sk) => P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
  const shaft = (dia) => { const { p, e1 } = block(dia + 6); const sk = S.newSketch(); S.addCircle(sk, [(dia + 6) / 2, (dia + 6) / 2], dia / 2); P.addFeature(p, 'extrude', { sketch: onTop(p, e1, sk).id, depth: 25.4 }); return p; };
  const bore = (dia) => { const { p, e1 } = block(44); const sk = S.newSketch(); S.addCircle(sk, [22, 22], dia / 2); P.addFeature(p, 'extrude', { sketch: onTop(p, e1, sk).id, depth: 10, op: 'cut', flip: false, through: true }); return p; };
  const openPart = async (p, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [typeof p === 'string' ? p : JSON.stringify(p), name]); await built(); await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(250); };
  async function threadOn(pointOf) {
    const cyl = await pc(() => window.partcraft.regen.faces.find((f) => f.type === 'cylinder'));
    await page.keyboard.press('Escape');
    await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="thread"]'); await built();
    await page.waitForFunction(() => window.partcraft.mode === 'pick');
    const pt = await proj3(pointOf(cyl));
    await page.mouse.click(pt[0], pt[1]); await built();
    await h.tool('pick-done'); await built();
    const f = await pc(() => window.partcraft.part.features.at(-1));
    return { id: f.id, f, cyl };
  }
  const tick = async (label) => { await page.locator('.pc-right label.pc-check', { hasText: label }).locator('input').check(); await built(); };
  const pick = async (label, value) => { await field(label).selectOption(value); await built(); };
  const minorShown = () => page.locator('.pc-right [data-thread-minor]').textContent();
  const sheetText = async () => { await h.tool('drawing'); await page.waitForTimeout(700); return (await page.locator('.pc-stage, [data-sheet], svg').allTextContents()).join(' '); };

  console.log('\n== 1. a Ø21 shaft');
  await openPart(shaft(21), 'Half.partcraft.json');
  let t = await threadOn((c) => [c.axis.o[0] + 10.5 * Math.SQRT1_2, 22, c.axis.o[2] + 10.5 * Math.SQRT1_2]);
  const options = await field('Form').locator('option').allTextContents();
  ok(options.includes('G pipe thread (parallel, 55°)'), 'Form offers: ' + options.join(' · '));
  await pick('Form', 'g');
  let r = await info(t.id);
  const sizes = await field('Size').locator('option').allTextContents();
  const autoSize = await field('Size').inputValue();
  ok(autoSize === 'auto' && r.st === 'ok' && r.callout === 'G 1/2 A, thread 25.4 long', `Size ${autoSize}: "${r.callout}"`);
  ok(sizes.length === 23 && sizes.includes('G 1/2 (14 per inch)') && sizes.includes('G 6 (11 per inch)'), `${sizes.length - 1} sizes, ${sizes[1]} … ${sizes.at(-1)}`);
  ok(/ISO 228-1/.test(await page.locator('.pc-right').textContent()), 'the panel names ISO 228-1');
  const solid = r.vol;

  console.log('\n== 2. Modeled');
  await tick('Modeled');
  r = await info(t.id);
  const m = await measure(t.cyl.axis.o, 18.631 / 2 - 0.1, 20.955 / 2 - 0.1, 10, 35.4);
  const minor = await minorShown();
  ok(r.st === 'ok' && r.bodies === 1 && r.vol < solid - 100, `one body, ${(solid - r.vol).toFixed(1)} mm³ cut away ${r.warn}`);
  ok(Math.abs(m.tpi - 14) < 0.04 && m.hand === 'right' && m.flat < 0.15, `on the mesh: ${m.count} crests over 25.4 mm, ${m.tpi.toFixed(3)} per inch, ${m.hand} hand, flat share ${(100 * m.flat).toFixed(1)} % (rounded crests)`);
  ok(minor === 'Minor diameter: 18.631 mm', `panel: "${minor}"`);
  await shot('mw730-1-shaft');

  console.log('\n== 4. the drawing, left hand');
  let sheet = await sheetText();
  ok(sheet.includes('G 1/2 A, thread 25.4 long (modeled)'), 'the drawing carries G 1/2 A');
  await h.tool('dr-back'); await built();
  await pc((id) => window.partcraft.selectFeature(id), t.id); await built();
  await pick('Hand', 'left');
  r = await info(t.id);
  const ml = await measure(t.cyl.axis.o, 18.631 / 2 - 0.1, 20.955 / 2 - 0.1, 10, 35.4);
  ok(r.callout === 'G 1/2 A LH, thread 25.4 long (modeled)' && ml.hand === 'left', `left hand: "${r.callout}", mesh turns ${ml.hand}`);
  sheet = await sheetText();
  ok(sheet.includes('G 1/2 A LH'), 'and the drawing adds LH');
  await shot('mw730-2-drawing');
  await h.tool('dr-back'); await built();

  console.log('\n== 6. Save, reload');
  const saved = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  const j = JSON.parse(saved), was = j.features.find((f) => f.type === 'thread'), vol = (await info(t.id)).vol;
  await h.open();
  await openPart(saved, 'Half.partcraft.json');
  const back = JSON.parse(await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); })).features.find((f) => f.type === 'thread');
  r = await info(t.id);
  ok(j.version === 90 && was.form === 'g' && JSON.stringify(back) === JSON.stringify(was) && Math.abs(r.vol - vol) < 1e-6, `page reloaded: file version ${j.version}, the same thread (${back.form}, ${back.size}, ${back.hand}) and volume`);

  console.log('\n== 3. a Ø30.3 bore');
  await openPart(bore(30.3), 'Bore.partcraft.json');
  t = await threadOn((c) => [c.axis.o[0] - 15.15 * Math.SQRT1_2, 9, c.axis.o[2] - 15.15 * Math.SQRT1_2]);
  await pick('Form', 'g');
  r = await info(t.id);
  ok(r.st === 'ok' && /^G 1, thread /.test(r.callout), `"${r.callout}" ${r.warn}`);
  await tick('Modeled');
  r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && (await minorShown()) === 'Minor diameter: 30.291 mm', `modeled: "${r.callout}", ${await minorShown()} ${r.warn}`);
  await shot('mw730-3-bore');
  sheet = await sheetText();
  ok(/G 1, thread/.test(sheet) && !/G 1 A/.test(sheet), 'the drawing reads G 1');
  await h.tool('dr-back'); await built();

  console.log('\n== 5. a tapped hole');
  const hp = (() => { const { p, e1 } = block(30); const sk = S.newSketch(); S.addPoint(sk, 15, 15); const hole = P.addFeature(p, 'hole', { sketch: onTop(p, e1, sk).id, kind: 'tapped', d: 6, size: 'M6', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90 }); return { p, hole }; })();
  await openPart(hp.p, 'Hole.partcraft.json');
  await pc((id) => window.partcraft.selectFeature(id), hp.hole.id); await built();
  const holeSel = async (has, value) => { await page.locator(`.pc-right select:has(option[value="${has}"])`).selectOption(value); await built(); };
  await holeSel('acme', 'g');
  await holeSel('G 1/4', 'G 1/4');
  const f = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), hp.hole.id);
  r = await info(hp.hole.id);
  const radii = await pc(() => window.partcraft.regen.faces.filter((x) => x.type === 'cylinder').map((x) => +(x.r ?? 0).toFixed(4)));
  const opt = await page.locator('.pc-right select:has(option[value="G 1/4"]) option[value="G 1/4"]').textContent();
  ok(f.size === 'G 1/4' && r.callout === 'G 1/4, thread through' && radii.some((x) => Math.abs(x - (13.157 - 25.4 / 19) / 2) < 1e-3), `G 1/4: "${r.callout}", list entry "${opt}", bore radius ${radii.join(', ')}`);
  await shot('mw730-4-hole');
  await page.locator('.pc-right').getByRole('checkbox', { name: /Modeled/ }).check(); await built();
  r = await info(hp.hole.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.callout.startsWith('G 1/4'), `modeled in the hole: "${r.callout}" ${r.warn}`);
  await shot('mw730-5-hole-modeled');

  // ---- 0.15 MW.761: taper pipe threads R, Rc and NPT
  const cylShaft = (dia, len) => { const { p, e1 } = block(dia + 6); const sk = S.newSketch(); S.addCircle(sk, [(dia + 6) / 2, (dia + 6) / 2], dia / 2); P.addFeature(p, 'extrude', { sketch: onTop(p, e1, sk).id, depth: len }); return p; };
  /** The mesh's radius along the axis on one half-plane; → the root (smallest) radius of each pitch from the free end (y1) down. */
  const roots = (o, y0, y1, pitch) => pc(({ o, y0, y1, pitch }) => {
    const m = window.partcraft.regen.mesh, P = m.positions, I = m.indices, segs = [];
    for (let t = 0; t < I.length; t += 3) {
      const q = [0, 1, 2].map((k) => { const i = I[t + k] * 3; return { s: P[i + 2] - o[2] + 1e-7, r: P[i] - o[0], y: P[i + 1] }; });
      const x = [];
      for (let k = 0; k < 3; k++) { const A = q[k], B = q[(k + 1) % 3]; if ((A.s < 0) !== (B.s < 0)) { const f = A.s / (A.s - B.s); x.push([A.r + f * (B.r - A.r), A.y + f * (B.y - A.y)]); } }
      if (x.length === 2 && x[0][0] > 5 && x[1][0] > 5 && x[0][0] < 12 && x[1][0] < 12) segs.push(x);
    }
    const out = [];
    for (let w = 0; (w + 1) * pitch < y1 - y0; w++) {
      let best = null;
      for (let k = 0; k < 2000; k++) {
        const y = y1 - (w + k / 2000) * pitch;
        let r = 0;
        for (const [A, B] of segs) { const lo = Math.min(A[1], B[1]), hi = Math.max(A[1], B[1]); if (y >= lo && y <= hi && hi > lo) r = Math.max(r, A[0] + (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1])); }
        if (r > 0 && (!best || r < best.r - 1e-7)) best = { r, z: y1 - y };
      }
      if (best) out.push(best);
    }
    return out;
  }, { o, y0, y1, pitch });
  const slopeOf = (pts) => { const n = pts.length, mz = pts.reduce((a, q) => a + q.z, 0) / n, mr = pts.reduce((a, q) => a + q.r, 0) / n; return pts.reduce((a, q) => a + (q.z - mz) * (q.r - mr), 0) / pts.reduce((a, q) => a + (q.z - mz) ** 2, 0); };
  const onShaft = (dia) => (c) => [c.axis.o[0] + dia / 2 * Math.SQRT1_2, 17, c.axis.o[2] + dia / 2 * Math.SQRT1_2];
  const right = () => page.locator('.pc-right').textContent();

  console.log('\n== 761.1 a Ø21.3 boss, NPT 1/2');
  await openPart(cylShaft(21.3, 14), 'Npt.partcraft.json');
  t = await threadOn(onShaft(21.3));
  const forms = await field('Form').locator('option').allTextContents();
  ok(['R pipe thread (taper, shaft, 55°)', 'Rc pipe thread (taper, bore, 55°)', 'NPT pipe thread (taper, 60°)'].every((x) => forms.includes(x)), 'Form offers R, Rc and NPT');
  await pick('Form', 'npt');
  r = await info(t.id);
  ok(r.st === 'ok' && r.callout === '1/2-14 NPT, thread 14 long', `Fit to the face: "${r.callout}" ${r.warn}`);
  const npts = await field('Size').locator('option').allTextContents();
  ok(npts.length === 17 && npts.includes('1/2-14 NPT'), `${npts.length - 1} NPT sizes, ${npts[1]} … ${npts.at(-1)}`);
  await pick('Size', '1/2-14 NPT');
  const before = (await info(t.id)).vol;
  await tick('Modeled');
  r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.vol < before - 100, `modeled, one body, ${(before - r.vol).toFixed(1)} mm³ cut ${r.warn}`);
  const pts = await roots(t.cyl.axis.o, 11, 24, 25.4 / 14);
  const per16 = slopeOf(pts) * 2 * 16;
  ok(pts.length >= 6 && Math.abs(per16 - 1) < 0.05, `on the mesh, ${pts.length} roots from the free end: ${pts.map((q) => (2 * q.r).toFixed(3)).join(' ')} mm, ${per16.toFixed(3)} mm of diameter per 16 mm`);
  ok(/Where the thread starts: major diameter 20\.716 mm, minor diameter 17\.813 mm/.test(await right()) && /Tapered 1:16/.test(await right()) && /B1\.20\.1/.test(await right()), 'the panel gives the start diameters, the taper and the standard');
  await shot('mw761-1-npt');
  let sh = await sheetText();
  ok(sh.includes('1/2-14 NPT, thread 14 long (modeled)'), 'the drawing carries 1/2-14 NPT');
  await h.tool('dr-back'); await built();
  await pc((id) => window.partcraft.selectFeature(id), t.id); await built();
  await pick('Hand', 'left');
  r = await info(t.id);
  ok(r.st === 'ok' && r.callout === '1/2-14 NPT LH, thread 14 long (modeled)', `left hand: "${r.callout}"`);

  console.log('\n== 761.4 Save, reload');
  const sv2 = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  const j2 = JSON.parse(sv2), was2 = j2.features.find((f) => f.type === 'thread'), vol2 = r.vol;
  await h.open();
  await openPart(sv2, 'Npt.partcraft.json');
  const back2 = JSON.parse(await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); })).features.find((f) => f.type === 'thread');
  r = await info(t.id);
  ok(j2.version === 101 && was2.form === 'npt' && JSON.stringify(back2) === JSON.stringify(was2) && Math.abs(r.vol - vol2) < 1e-6, `page reloaded: file version ${j2.version}, the same thread (${back2.form}, ${back2.size}, ${back2.hand}) and volume`);

  console.log('\n== 761.2 R on a shaft, Rc in a bore');
  await openPart(cylShaft(21.3, 14), 'R.partcraft.json');
  t = await threadOn(onShaft(21.3));
  await pick('Form', 'r');
  r = await info(t.id);
  ok(r.st === 'ok' && r.callout === 'R 1/2, thread 14 long', `shaft: "${r.callout}" ${r.warn}`);
  await pick('Form', 'rc');
  r = await info(t.id);
  ok(r.st !== 'ok' && /Rc is the thread of a hole/.test(r.warn), `Rc on the shaft is refused: "${r.warn}"`);
  await openPart(bore(18.6), 'Rc.partcraft.json');
  t = await threadOn((c) => [c.axis.o[0] - 9.3 * Math.SQRT1_2, 6, c.axis.o[2] - 9.3 * Math.SQRT1_2]);
  await pick('Form', 'rc');
  r = await info(t.id);
  ok(r.st === 'ok' && /^Rc 1\/2, thread /.test(r.callout), `bore: "${r.callout}" ${r.warn}`);
  await tick('Modeled');
  r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1, `modeled in the bore: "${r.callout}" ${r.warn}`);
  await shot('mw761-2-rc');

  console.log('\n== 761.3 a tapped hole, Rc and NPT');
  const hq = (() => { const { p, e1 } = block(30); const sk = S.newSketch(); S.addPoint(sk, 15, 15); const hole = P.addFeature(p, 'hole', { sketch: onTop(p, e1, sk).id, kind: 'tapped', d: 6, size: 'M6', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90 }); return { p, hole }; })();
  await openPart(hq.p, 'Tap.partcraft.json');
  await pc((id) => window.partcraft.selectFeature(id), hq.hole.id); await built();
  const fams = await page.locator('.pc-right select:has(option[value="acme"]) option').evaluateAll((all) => all.map((o) => o.value));
  ok(fams.includes('rc') && fams.includes('npt') && !fams.includes('r'), 'Thread family offers ' + fams.join(' '));
  for (const [fam, size, bore2] of [['rc', 'Rc 1/2', 18.631 - 8.2 / 16], ['npt', '1/2-14 NPT', null]]) {
    await holeSel('acme', fam);
    await holeSel(size, size);
    r = await info(hq.hole.id);
    const f2 = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), hq.hole.id);
    const rad = await pc(() => window.partcraft.regen.faces.filter((x) => x.type === 'cylinder').map((x) => +(x.r ?? 0).toFixed(3)));
    ok(f2.size === size && r.st === 'ok' && r.callout === size + ', thread through' && (bore2 === null || rad.some((x) => Math.abs(x - bore2 / 2) < 2e-3)), `${size}: "${r.callout}", bore radius ${rad.join(', ')} ${r.warn}`);
    const box = page.locator('.pc-right').getByRole('checkbox', { name: /Modeled/ });
    if (!(await box.isChecked())) { await box.check(); await built(); }
    r = await info(hq.hole.id);
    ok(r.st === 'ok' && r.bodies === 1 && r.callout.startsWith(size), `modeled in the hole: "${r.callout}" ${r.warn}`);
    await shot('mw761-3-' + fam);
  }

  const onlyApi = limited.every((u) => u.startsWith('/api/'));
  const problems = h.problems.filter((x) => !(onlyApi && /status of 429/.test(x)));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
