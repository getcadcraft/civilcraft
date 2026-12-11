#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-inch-threads.mjs — 0.14 MW.254 on /lab/partcraft (the default mesh kernel): Unified, Whitworth and Acme threads
 * chosen in the Thread panel and the tapped hole's Thread family. The pitch and the hand are measured from the built mesh
 * (the crests on two half-planes through the axis), the drawing carries the callout, Save and reopen keeps the part, and
 * one more run has the Exact Solids add-on on.
 *   PC_EXACT=0 node tools/partcraft-test/browser-inch-threads.mjs [--state <file>] [--out <dir>]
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
  const TH = await import('../../public_html/assets/apps/partcraft/dev/threads.js');
  const block = (w) => { const p = P.newPart('Shaft'); const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, w).sk }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 10 }); return { p, e1 }; };
  const onTop = (p, e1, sk) => P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
  const shaft = (dia) => { const { p, e1 } = block(dia + 6); const sk = S.newSketch(); S.addCircle(sk, [(dia + 6) / 2, (dia + 6) / 2], dia / 2); P.addFeature(p, 'extrude', { sketch: onTop(p, e1, sk).id, depth: 25.4 }); return p; };
  const bore = (dia) => { const { p, e1 } = block(24); const sk = S.newSketch(); S.addCircle(sk, [12, 12], dia / 2); P.addFeature(p, 'extrude', { sketch: onTop(p, e1, sk).id, depth: 10, op: 'cut', flip: false, through: true }); return p; };
  const openPart = async (p, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [JSON.stringify(p), name]); await built(); await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(250); };
  /** More › Thread, then click the round face; → the thread feature's id and the face. */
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
  const outside = (dia) => (c) => [c.axis.o[0] + dia / 2 * Math.SQRT1_2, 22, c.axis.o[2] + dia / 2 * Math.SQRT1_2];
  const tick = async (label) => { await page.locator('.pc-right label.pc-check', { hasText: label }).locator('input').check(); await built(); };
  const pick = async (label, value) => { await field(label).selectOption(value); await built(); };

  console.log('\n== 1. a 6.35 mm shaft, Unified coarse');
  await openPart(shaft(6.35), 'Quarter.partcraft.json');
  let t = await threadOn(outside(6.35));
  ok(t.f.type === 'thread' && t.f.faces.length === 1, 'More › Thread and a click on the shaft adds the thread');
  const options = await field('Form').locator('option').allTextContents();
  ok(['Unified coarse (UNC, 60°)', 'Unified fine (UNF, 60°)', 'Whitworth (BSW, 55°)', 'Acme (29°)'].every((x) => options.includes(x)), 'Form offers: ' + options.join(' · '));
  await pick('Form', 'unc');
  let r = await info(t.id);
  ok(r.st === 'ok' && r.callout === '1/4-20 UNC - 2A, thread 25.4 long', `Fit to the face: "${r.callout}"`);
  const solid = r.vol;
  await tick('Modeled');
  r = await info(t.id);
  const g = TH.threadDims('unc', '1/4-20 UNC'), o = t.cyl.axis.o;
  let m = await measure(o, g.d1 / 2 - 0.1, g.d / 2 - 0.1, 10, 35.4);
  ok(r.st === 'ok' && r.bodies === 1 && r.vol < solid - 50, `Modeled: one body, ${(solid - r.vol).toFixed(1)} mm³ cut away`);
  ok(Math.abs(m.tpi - 20) < 0.05 && m.count >= 19 && m.count <= 21 && m.hand === 'right', `measured on the mesh: ${m.count} crests over 25.4 mm, ${m.tpi.toFixed(3)} threads per inch, ${m.hand} hand`);
  await shot('mw254-1-unc');
  await pick('Hand', 'left');
  r = await info(t.id); m = await measure(o, g.d1 / 2 - 0.1, g.d / 2 - 0.1, 10, 35.4);
  ok(m.hand === 'left' && Math.abs(m.tpi - 20) < 0.05 && /2A LH/.test(r.callout), `4. Left hand turns the other way (${m.hand}): "${r.callout}"`);
  const before = r.vol;
  const cl = page.locator('.pc-right label:has-text("Clearance (mm)") + input');
  await cl.fill('0.25'); await cl.press('Enter'); await built();
  r = await info(t.id);
  ok(r.vol < before - 5, `4. the printing gap 0.25 opens the fit: ${(before - r.vol).toFixed(1)} mm³ more removed`);
  await pick('Hand', 'right');
  await pick('Form', 'unf');
  ok((await info(t.id)).callout.startsWith('1/4-28 UNF'), 'Unified fine on the same shaft: ' + (await info(t.id)).callout);
  await pick('Form', 'unc');

  console.log('\n== 5. the drawing, Save and reopen');
  await h.tool('drawing'); await page.waitForTimeout(500);
  const sheet = (await page.locator('.pc-stage, [data-sheet], svg').allTextContents()).join(' ');
  ok(sheet.includes('1/4-20 UNC - 2A, thread 25.4 long (modeled)'), 'the drawing sheet shows 1/4-20 UNC');
  await shot('mw254-2-drawing');
  await h.tool('dr-back'); await built();
  const saved = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  const j = JSON.parse(saved), was = j.features.find((f) => f.type === 'thread'), vol = (await info(t.id)).vol;
  await openPart(shaft(8), 'Other.partcraft.json');
  await openPart(j, 'Quarter.partcraft.json');
  const back = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  r = await info(t.id);
  const now = JSON.parse(back).features.find((f) => f.type === 'thread');
  ok(j.version >= 15 && JSON.stringify(now) === JSON.stringify(was) && Math.abs(r.vol - vol) < 1e-6, `saved (file version ${j.version}) and reopened: the same thread (${now.form}, ${now.size}) and the same volume`);

  console.log('\n== 2. Whitworth: a 12.7 mm shaft, a 10.5 mm bore (its tap drill), a 12.7 mm bore');
  await openPart(shaft(12.7), 'Half.partcraft.json');
  t = await threadOn(outside(12.7));
  await pick('Form', 'bsw'); await tick('Modeled');
  r = await info(t.id);
  let gw = TH.threadDims('bsw', '1/2 BSW');
  m = await measure(t.cyl.axis.o, gw.d1 / 2 - 0.1, gw.d / 2 - 0.1, 10, 35.4);
  ok(r.st === 'ok' && r.callout.startsWith('1/2 BSW,') && Math.abs(m.tpi - 12) < 0.03 && m.hand === 'right' && m.flat < 0.15, `shaft: "${r.callout}", ${m.tpi.toFixed(3)} per inch, rounded crests`);
  await shot('mw254-3-bsw');
  for (const [dia, size] of [[10.5, '1/2 BSW'], [12.7, '9/16 BSW']]) {
    await openPart(bore(dia), 'Bore.partcraft.json');
    t = await threadOn((c) => [c.axis.o[0] - dia / 2 * Math.SQRT1_2, 9, c.axis.o[2] - dia / 2 * Math.SQRT1_2]);
    await pick('Form', 'bsw'); await tick('Modeled');
    r = await info(t.id);
    ok(r.st === 'ok' && r.bodies === 1 && r.callout.startsWith(size + ','), `a ${dia} mm bore: "${r.callout}" ${r.warn}`);
  }

  console.log('\n== 3. Acme on a 25.4 mm shaft');
  await openPart(shaft(25.4), 'Inch.partcraft.json');
  t = await threadOn(outside(25.4));
  await pick('Form', 'acme'); await tick('Modeled');
  r = await info(t.id);
  const ga = TH.threadDims('acme', '1-5 ACME');
  m = await measure(t.cyl.axis.o, ga.d1 / 2 - 0.1, ga.d / 2 - 0.1, 10, 35.4);
  ok(r.st === 'ok' && r.callout.startsWith('1-5 ACME - 2G') && Math.abs(m.tpi - 5) < 0.02 && m.flat > 0.3, `"${r.callout}", ${m.tpi.toFixed(3)} per inch, flat crests (${(100 * m.flat).toFixed(0)} % of the length at full radius)`);
  await shot('mw254-4-acme');

  console.log('\n== the tapped hole');
  const hp = (() => { const { p, e1 } = block(24); const sk = S.newSketch(); S.addPoint(sk, 12, 12); const hole = P.addFeature(p, 'hole', { sketch: onTop(p, e1, sk).id, kind: 'tapped', d: 6, size: 'M6', threadDepth: null, through: true, csinkD: 12, csinkAngle: 90 }); return { p, hole }; })();
  await openPart(hp.p, 'Hole.partcraft.json');
  await pc((id) => window.partcraft.selectFeature(id), hp.hole.id); await built();
  const holeSel = async (has, value) => { await page.locator(`.pc-right select:has(option[value="${has}"])`).selectOption(value); await built(); };
  await holeSel('acme', 'unc');
  let f = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), hp.hole.id);
  r = await info(hp.hole.id);
  ok(f.size === '1/4-20 UNC' && r.callout === '1/4-20 UNC - 2B, thread through', `Thread family Unified coarse turns M6 into ${f.size}: "${r.callout}"`);
  await holeSel('5/16-18 UNC', '5/16-18 UNC');
  await page.locator('.pc-right').getByRole('checkbox', { name: /Modeled/ }).check(); await built();
  r = await info(hp.hole.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.callout.startsWith('5/16-18 UNC'), `5/16-18 modeled in the hole: "${r.callout}"`);
  await shot('mw254-5-hole');
  await holeSel('acme', 'iso');
  f = await pc((id) => window.partcraft.part.features.find((x) => x.id === id), hp.hole.id);
  ok(f.size === 'M8', 'back to ISO metric: the nearest metric size, ' + f.size);

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the add-on is on');
  for (const [form, size, dia] of [['iso', 'M10', 10], ['unc', '1/4-20 UNC', 6.35]]) {
    const p = shaft(dia);
    await openPart(p, 'Exact.partcraft.json');
    const cyl = await pc(() => window.partcraft.regen.faces.find((x) => x.type === 'cylinder'));
    const plain = await pc(() => window.partcraft.regen.stats.volume);
    P.addFeature(p, 'thread', { faces: [{ name: cyl.name, at: cyl.at }], form, size: 'auto', length: null, flip: false, modelled: true, clearance: 0.1, hand: 'right' });
    await openPart(p, 'Exact.partcraft.json');
    const id = p.features.at(-1).id;
    r = await info(id);
    const eng = await pc(() => ({ exact: !!window.partcraft.regen.exact, status: document.querySelector('[data-status]')?.textContent || '' }));
    ok(r.st === 'ok' && r.callout?.startsWith(size), `${form}: "${r.callout}"; exact solid: ${eng.exact}; thread geometry cut: ${plain - r.vol > 1} ${r.warn}`);
  }
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete (p.on || {})['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  const onlyApi = limited.every((u) => u.startsWith('/api/'));
  const problems = h.problems.filter((x) => !(onlyApi && /status of 429/.test(x)));
  ok(problems.length === 0, 'no console errors' + (limited.length ? ` (the site's rate limit answered 429 to ${[...new Set(limited)].join(', ')})` : '') + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
