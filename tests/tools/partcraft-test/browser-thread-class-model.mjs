#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current
/**
 * browser-thread-class-model.mjs — 0.16 MW.1135 on /lab/partcraft (mesh kernel): the Print 90° thread (Ø20 shaft, pitch 3, and its
 * bore, laid together in a section) and Model to the class (M10 shaft 6g, M10 bore 6H, then off), by real clicks in the Thread panel.
 * The facts line's data attributes and the diameters of the built mesh are read; a typed class the table does not know is refused.
 *   node tools/partcraft-test/browser-thread-class-model.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const limited = [];
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const info = (id) => pc((id) => { const p = window.partcraft; const th = p.regen.threads.get(id), r = p.regen.results.get(id); return { st: r?.status, msg: r?.warning || r?.message || '', callout: th?.callout, vol: p.regen.stats.volume, bodies: p.regen.stats.bodies }; }, id);
/** The radius along the axis (y) on the half-plane at `deg` about the axis at (ox, oz): the surface between rLo and rHi. */
const section = (o, deg, rLo, rHi, y0, y1, N = 4000) => pc(({ o, deg, rLo, rHi, y0, y1, N }) => {
  const m = window.partcraft.regen.mesh, P = m.positions, I = m.indices, a = deg * Math.PI / 180;
  const u = [Math.cos(a), 0, -Math.sin(a)], n = [Math.sin(a), 0, Math.cos(a)], segs = [];
  for (let t = 0; t < I.length; t += 3) {
    const q = [0, 1, 2].map((k) => { const i = I[t + k] * 3, d = [P[i] - o[0], P[i + 1], P[i + 2] - o[2]]; return { s: d[0] * n[0] + d[2] * n[2] + 1e-7, r: d[0] * u[0] + d[2] * u[2], y: d[1] }; });
    const x = [];
    for (let k = 0; k < 3; k++) { const A = q[k], B = q[(k + 1) % 3]; if ((A.s < 0) !== (B.s < 0)) { const f = A.s / (A.s - B.s); x.push([A.r + f * (B.r - A.r), A.y + f * (B.y - A.y)]); } }
    if (x.length === 2 && x[0][0] >= rLo && x[1][0] >= rLo && x[0][0] <= rHi && x[1][0] <= rHi) segs.push(x);
  }
  const rs = [];
  for (let k = 0; k < N; k++) {
    const y = y0 + (y1 - y0) * (k + 0.5) / N;
    let r = 0;
    for (const [A, B] of segs) { const lo = Math.min(A[1], B[1]), hi = Math.max(A[1], B[1]); if (y >= lo && y < hi) r = Math.max(r, A[0] + (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1])); }
    rs.push(r);
  }
  return rs;
}, { o, deg, rLo, rHi, y0, y1, N });

/** The vertex radii round the axis through o (axis y) between heights y0 and y1: the thread's corners are vertices. */
const vertexRadii = (o, y0, y1) => pc(({ o, y0, y1 }) => { const m = window.partcraft.regen.mesh, P3 = m.positions, rs = []; for (let i = 0; i < P3.length; i += 3) if (P3[i + 1] > y0 && P3[i + 1] < y1) rs.push(Math.hypot(P3[i] - o[0], P3[i + 2] - o[2])); return rs; }, { o, y0, y1 });
/** The fraction of the heights where the surface radius is above (shaft) or below (bore) r: half at the pitch diameter. */
const fraction = (rs, r, above) => rs.filter((v) => (above ? v >= r : v <= r)).length / rs.length;

try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const F = h.F;
  const shaft = (r) => { const p = P.newPart('Shaft'); const sk = S.newSketch(); S.addCircle(sk, [0, 0], r); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 40 }); return p; };
  const bore = (dia) => { const p = P.newPart('Block'); const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(34, 34).sk }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 20 }); const sk = S.newSketch(); S.addCircle(sk, [17, 17], dia / 2); const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s2.id, depth: 20, op: 'cut', through: true }); return p; };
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
    return { id: f.id, cyl };
  }
  const onShaft = (r) => (c) => [c.axis.o[0] + r * Math.SQRT1_2, 22, c.axis.o[2] + r * Math.SQRT1_2];
  const inBore = (dia) => (c) => [c.axis.o[0] - dia / 2 * Math.SQRT1_2, 19, c.axis.o[2] - dia / 2 * Math.SQRT1_2];
  const field = (label) => page.locator(`.pc-right label:text-is("${label}") + select`);
  const pick = async (label, value) => { await field(label).selectOption(value); await built(); };
  const tick = async (label, on = true) => { await page.locator('.pc-right label.pc-check', { hasText: label }).locator('input').setChecked(on); await built(); };
  const type = async (key, value) => { const i = page.locator(`.pc-right [data-thread-field="${key}"]`); await i.fill(value); await i.press('Enter'); await built(); };
  const clearance = async (v) => { const cl = page.locator('.pc-right label:has-text("Clearance (mm)") + input'); await cl.fill(String(v)); await cl.press('Enter'); await built(); };
  const right = () => page.textContent('.pc-right');
  const attr = (a) => page.getAttribute(`.pc-right [${a}]`, a);
  const has = (a) => page.locator(`.pc-right [${a}]`).count();
  const feature = (id) => pc((id) => window.partcraft.part.features.find((f) => f.id === id), id);
  const near2 = (a, b, t) => Math.abs(a - b) <= t;

  console.log('\n== 1. a Ø20 × 40 shaft: Print 90°, pitch 3, Modeled, no gap');
  await openPart(shaft(10), 'Shaft.partcraft.json');
  let t = await threadOn(onShaft(10));
  const o = t.cyl.axis.o;
  const forms = await field('Form').locator('option').allTextContents();
  ok(forms.includes('Print 90° (no supports)'), 'Form offers: ' + forms.join(' · '));
  await pick('Form', 'p90');
  ok(await page.locator('.pc-right [data-thread-field]').count() === 3 && await field('Size').count() === 0, 'Print 90° shows Pitch, Depth and Groove width, no Size list');
  await type('pitch', '3'); await tick('Modeled'); await clearance(0);
  let r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.callout === 'Print 90° Ø20 × 3, thread 40 long (modeled)', `callout "${r.callout}"`);
  ok(await attr('data-thread-p90-depth') === '1.125' && await attr('data-thread-p90-crest') === '0.375' && await attr('data-thread-p90-root') === '0.375', `facts: depth ${await attr('data-thread-p90-depth')}, crest flat ${await attr('data-thread-p90-crest')}, root flat ${await attr('data-thread-p90-root')}`);
  const txt = await right();
  ok(/45° to the axis/.test(txt) && /follows no standard/.test(txt) && !/ISO|DIN|ASME/.test(txt.split('Print 90°')[1] || ''), 'the panel says 45°, no supports, and that it follows no standard');
  const shaftR = await section(o, 0, 6, 11, 10, 30);
  const s1 = (() => { const s = [...shaftR].sort((a, b) => a - b); return { lo: s[Math.floor(s.length * 0.03)], hi: s[Math.floor(s.length * 0.97)] }; })();
  // the steepest overhang: along the section, the radius changes by at most one for each unit of axis (45°)
  let steep = 0; for (let i = 1; i < shaftR.length; i++) steep = Math.max(steep, Math.abs(shaftR[i] - shaftR[i - 1]) * 200);
  ok(near2(s1.hi - s1.lo, 1.125, 0.06) && steep > 0.9 && steep < 1.12, `section: ${(s1.hi - s1.lo).toFixed(3)} deep; the steepest flank changes ${steep.toFixed(2)} mm of radius per mm of axis (45° = 1)`);
  await shot('mw1135-1-p90-shaft');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw1135-1-p90-shaft-front');

  console.log('\n== 2. the bore of the same thread, gap 0.2 on both, laid together');
  await clearance(0.2);
  const shaft2 = await section(o, 0, 6, 11, 10, 30);
  await openPart(bore(17.75), 'Bore.partcraft.json');
  let b = await threadOn(inBore(17.75));
  await pick('Form', 'p90'); await type('pitch', '3'); await tick('Modeled'); await clearance(0.2);
  const rb = await info(b.id);
  ok(rb.st === 'ok' && rb.bodies === 1 && rb.callout.startsWith('Print 90° Ø20 × 3,'), `bore "${rb.callout}" ${rb.msg}`);
  const boreR = await section(b.cyl.axis.o, 0, 7, 11, 2, 18, 3200);
  let gap = -Infinity;
  for (let off = 0; off < 800; off++) { let m = Infinity; for (let i = 0; i < boreR.length; i++) m = Math.min(m, boreR[i] - shaft2[i + off]); gap = Math.max(gap, m); }
  ok(near2(gap, 0.4, 0.03), `sections laid together: the shaft and bore do not touch; the radial gap is ${gap.toFixed(3)} (0.2 + 0.2), so ${(gap * Math.SQRT1_2).toFixed(3)} mm square to a 45° flank = gap × √2 / 2 of the two moves`);
  await shot('mw1135-2-p90-bore');
  // a depth the pitch cannot hold
  await type('depth', '2');
  const bad = await info(b.id);
  ok(bad.st === 'error' && /do not fit a pitch of 3 mm/.test(bad.msg), `depth 2 refused in words: "${bad.msg}"`);
  await type('depth', '');

  console.log('\n== 3. an M10 shaft, ISO metric, Model to the class 6g');
  await openPart(shaft(5), 'M10.partcraft.json');
  t = await threadOn(onShaft(5));
  await pick('Size', 'M10'); await tick('Modeled'); await clearance(0);
  const cy = t.cyl.axis.o;
  const vOff = await vertexRadii(cy, 12, 36);
  const majorOff = 2 * Math.max(...vOff.filter((v) => v < 6));
  ok(!(await has('data-thread-class')) && near2(majorOff, 10, 0.02), `class off: no limits line; the major diameter measures ${majorOff.toFixed(4)}`);
  const vol0 = (await info(t.id)).vol;
  await tick('Model to the class');
  r = await info(t.id);
  ok(r.st === 'ok' && r.callout.startsWith('M10×1.5 - 6g') && await attr('data-thread-class-major') === '9.968|9.735' && await attr('data-thread-class-pitch') === '8.994|8.861', `facts: class ${await attr('data-thread-class')}, major ${await attr('data-thread-class-major')}, pitch ${await attr('data-thread-class-pitch')}`);
  ok((await right()).includes('after it') || (await right()).includes('on top of the class'), 'the panel says the print gap applies on top of the class');
  ok((await right()).includes('not checked against the tables'), 'the panel says the limits are worked out, not checked against the tables');
  const vOn = await vertexRadii(cy, 12, 36);
  const majorOn = 2 * Math.max(...vOn.filter((v) => v < 6));
  ok(near2(majorOn, 9.852, 0.002) && await attr('data-thread-class-major-mid') === '9.852', `the modeled major diameter measures ${majorOn.toFixed(4)} (the middle 9.852)`);
  const secOn = await section(cy, 0, 3, 6, 12, 33, 4200);   // 14 pitches
  const fr = fraction(secOn, 8.928 / 2, true);
  ok(near2(fr, 0.5, 0.01) && await attr('data-thread-class-pitch-mid') === '8.928', `at the pitch diameter 8.928 the thread is ${(fr * 100).toFixed(1)} % material (half a pitch)`);
  await shot('mw1135-3-m10-6g');
  // typed class
  await type('cls', '4h6h');
  ok((await feature(t.id)).cls === '4h6h' && (await info(t.id)).callout.startsWith('M10×1.5 - 4h6h') && await attr('data-thread-class') === '4h6h', 'class 4h6h typed: callout and limits follow');
  await type('cls', '7Q');
  const st = await page.textContent('body');
  ok((await feature(t.id)).cls === '4h6h' && /not one this thread knows/.test(st) && /6g, 6h, 4h, 6e, 8g/.test(st), '7Q refused in words that list what can be typed; the class stays 4h6h');
  await shot('mw1135-3-class-refused');
  await type('cls', '');
  await tick('Model to the class', false);
  r = await info(t.id);
  ok(!(await has('data-thread-class')) && Math.abs(r.vol - vol0) < 1e-9 && r.callout.startsWith('M10×1.5 - 6g') && (await feature(t.id)).toClass === undefined, `off again: the same volume as before (${r.vol.toFixed(4)}), no class keys in the file`);

  console.log('\n== 4. an M10 bore, Model to the class 6H');
  await openPart(bore(8.5), 'M10bore.partcraft.json');
  b = await threadOn(inBore(8.5));
  await pick('Size', 'M10'); await tick('Modeled'); await clearance(0);
  await tick('Model to the class');
  const rb2 = await info(b.id), bo = b.cyl.axis.o;
  ok(rb2.st === 'ok' && rb2.callout.startsWith('M10×1.5 - 6H') && await attr('data-thread-class-minor') === '8.682|8.376' && await attr('data-thread-class-pitch') === '9.202|9.026', `facts: class ${await attr('data-thread-class')}, minor ${await attr('data-thread-class-minor')}, pitch ${await attr('data-thread-class-pitch')}`);
  const vb = (await vertexRadii(bo, 4, 16)).filter((v) => v < 8);
  const minorOn = 2 * Math.min(...vb);
  ok(near2(minorOn, 8.529, 0.002), `the modeled minor diameter measures ${minorOn.toFixed(4)} (the middle 8.529)`);
  const secB = await section(bo, 0, 3, 6, 4, 16, 2400);
  const frb = fraction(secB, 9.114 / 2, false);
  ok(near2(frb, 0.5, 0.012), `at the pitch diameter 9.114 the bore's thread is ${(frb * 100).toFixed(1)} % material (half a pitch)`);
  await shot('mw1135-4-m10-6H');
  await tick('Model to the class', false);
  ok(!(await has('data-thread-class')), 'off again: no limits line');

  console.log('\n== 5. other shapes have no class; Save and reopen');
  await openPart(shaft(5), 'Other.partcraft.json');
  t = await threadOn(onShaft(5));
  await pick('Size', 'M10');
  ok(await page.locator('.pc-right label.pc-check', { hasText: 'Model to the class' }).count() === 1, 'ISO metric offers Model to the class');
  await pick('Form', 'tr');
  ok(await page.locator('.pc-right label.pc-check', { hasText: 'Model to the class' }).count() === 0, 'trapezoidal does not');
  await pick('Form', 'p90');
  ok(await page.locator('.pc-right label.pc-check', { hasText: 'Model to the class' }).count() === 0, 'Print 90° does not');
  await pick('Form', 'iso'); await pick('Size', 'M10'); await tick('Model to the class'); await type('cls', '8g');
  const saved = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  const js = JSON.parse(saved), tf = js.features.at(-1);
  ok(tf.toClass === true && tf.cls === '8g', `saved: toClass ${tf.toClass}, cls ${tf.cls}`);
  await openPart(saved, 'Back.partcraft.json');
  r = await info(tf.id);
  ok(r.st === 'ok' && r.callout.startsWith('M10×1.5 - 8g'), `reopened: "${r.callout}"`);

  console.log('\n== help');
  await page.click('[data-help-open]');
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden && p.textContent.length > 200; }, null, { timeout: 15000 });
  const found = await pc(async () => { const t = await (await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'reload' })).text(); return t.includes('Print 90°') && t.includes('Model to the class'); });
  ok(found, 'the help carries the Print 90° shape and Model to the class');
  const onlyApi = limited.every((u) => u.startsWith('/api/'));
  const problems = h.problems.filter((x) => !(onlyApi && /status of 429/.test(x)));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
