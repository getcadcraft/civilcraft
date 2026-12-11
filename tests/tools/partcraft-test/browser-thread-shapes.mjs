#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-thread-shapes.mjs — 0.14 MW.194 on /lab/partcraft (the default mesh kernel): square, buttress and round threads,
 * several starts and the groove width, chosen in the Thread panel on a Ø20 × 40 shaft and in a bore. The profile is read
 * from the built mesh on a half-plane through the axis (a section) and round the end; the drawing carries the callout.
 *   node tools/partcraft-test/browser-thread-shapes.mjs [--state <file>] [--out <dir>]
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
/** Over a whole number of pitches: the radii, the widths per pitch of the low part (groove) and of the two flanks. */
function shape(rs, length, pitches) {
  const s = [...rs].sort((a, b) => a - b), lo = s[Math.floor(s.length * 0.03)], hi = s[Math.floor(s.length * 0.97)], d = hi - lo, step = length / rs.length;
  let low = 0, mid = 0, up = 0, down = 0;   // flanks: up = radius rising with height
  for (let i = 0; i < rs.length; i++) {
    if (rs[i] < lo + d / 2) low++;
    if (rs[i] > lo + 0.1 * d && rs[i] < hi - 0.1 * d) { mid++; if (rs[Math.min(rs.length - 1, i + 1)] > rs[Math.max(0, i - 1)]) up++; else down++; }
  }
  const per = (n) => n * step / pitches;
  return { lo, hi, depth: d, groove: per(low), slopes: per(mid), up: per(up) / 0.8, down: per(down) / 0.8 };
}
/** How many grooves meet the circle at height y, radius r. */
const groovesRound = async (o, y, r) => {
  const at = await pc(({ o, y, r }) => {
    const m = window.partcraft.regen.mesh, P = m.positions, I = m.indices, hits = [];
    // the surface radius round the axis at height y
    for (let t = 0; t < I.length; t += 3) {
      const q = [0, 1, 2].map((k) => { const i = I[t + k] * 3; return [P[i] - o[0], P[i + 1] - y, P[i + 2] - o[2]]; });
      const x = [];
      for (let k = 0; k < 3; k++) { const A = q[k], B = q[(k + 1) % 3]; if ((A[1] < 0) !== (B[1] < 0)) { const f = A[1] / (A[1] - B[1]); x.push([A[0] + f * (B[0] - A[0]), A[2] + f * (B[2] - A[2])]); } }
      if (x.length === 2) hits.push(x);
    }
    // 1440 rays from the axis: where the surface is nearer than r there is a groove
    const low = [];
    for (let k = 0; k < 1440; k++) {
      const a = (k + 0.37) * Math.PI / 720, c = Math.cos(a), s = Math.sin(a);
      let far = 0;
      for (const [A, B] of hits) {
        const ex = B[0] - A[0], ez = B[1] - A[1], det = s * ex - c * ez;
        if (Math.abs(det) < 1e-12) continue;
        const v = (c * A[1] - s * A[0]) / det, d = (ex * A[1] - ez * A[0]) / det;
        if (v >= -1e-6 && v <= 1 + 1e-6 && d > far) far = d;
      }
      low.push(far < r);
    }
    let n = 0; for (let i = 0; i < low.length; i++) if (low[i] && !low[(i + low.length - 1) % low.length]) n++;
    return n;
  }, { o, y, r });
  return at;
};

try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const F = h.F;
  const shaft = () => { const p = P.newPart('Shaft'); const sk = S.newSketch(); S.addCircle(sk, [0, 0], 10); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 40 }); return p; };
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
  const onShaft = (c) => [c.axis.o[0] + 10 * Math.SQRT1_2, 22, c.axis.o[2] + 10 * Math.SQRT1_2];
  const inBore = (dia) => (c) => [c.axis.o[0] - dia / 2 * Math.SQRT1_2, 19, c.axis.o[2] - dia / 2 * Math.SQRT1_2];
  const field = (label) => page.locator(`.pc-right label:text-is("${label}") + select`);
  const pick = async (label, value) => { await field(label).selectOption(value); await built(); };
  const tick = async (label, on = true) => { await page.locator('.pc-right label.pc-check', { hasText: label }).locator('input').setChecked(on); await built(); };
  const type = async (key, value) => { const i = page.locator(`.pc-right [data-thread-field="${key}"]`); await i.fill(value); await i.press('Enter'); await built(); };
  const right = () => page.textContent('.pc-right');
  const lead = () => page.getAttribute('.pc-right [data-thread-lead]', 'data-thread-lead');
  const feature = (id) => pc((id) => window.partcraft.part.features.find((f) => f.id === id), id);

  console.log('\n== 1. a Ø20 × 40 shaft: Square, pitch 4, Modeled');
  await openPart(shaft(), 'Shaft.partcraft.json');
  let t = await threadOn(onShaft);
  const o = t.cyl.axis.o, plain = (await info(t.id)).vol;
  const forms = await field('Form').locator('option').allTextContents();
  ok(['Square', 'Buttress (7° and 45°)', 'Round (30°)'].every((x) => forms.includes(x)), 'Form offers: ' + forms.join(' · '));
  await pick('Form', 'sq');
  ok(await page.locator('.pc-right [data-thread-field]').count() === 3 && await field('Size').count() === 0 && await field('Starts').count() === 1, 'Square shows Pitch, Depth, Groove width and Starts, and no Size list');
  await type('pitch', '4'); await tick('Modeled');
  let r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.callout === 'Square Ø20 × 4, thread 40 long (modeled)' && plain - r.vol > 1000, `"${r.callout}", ${(plain - r.vol).toFixed(0)} mm³ cut`);
  let s = shape(await section(o, 0, 6, 11, 10, 30), 20, 5);
  ok(Math.abs(s.depth - 2) < 0.06 && Math.abs(s.groove - 2) < 0.05 && s.slopes < 0.06, `section: groove ${s.groove.toFixed(3)} wide, ${s.depth.toFixed(3)} deep, flanks take ${s.slopes.toFixed(3)} mm of a pitch (square)`);
  ok((await right()).includes("PartCraft's own proportions, not a standard") && (await right()).includes('moves the two flanks apart'), 'the panel says the proportions are ours and what clearance does to the flanks');
  await shot('mw194-1-square');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw194-1-square-front');

  console.log('\n== 2. Starts 4');
  ok(await groovesRound(o, 38, 9) === 1 && await lead() === '4', 'one start: one groove round the end, Lead 4 mm');
  await pick('Starts', '4');
  r = await info(t.id);
  ok(await lead() === '16' && (await right()).includes('Lead: 16 mm') && r.callout === 'Square Ø20 × 4 (4 starts, lead 16), thread 40 long (modeled)', `the panel says Lead 16 mm; "${r.callout}"`);
  const n4 = await groovesRound(o, 38, 9);
  ok(n4 === 4, `four grooves round the end (${n4})`);
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(300); await shot('mw194-2-four-starts-end');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); await shot('mw194-2-four-starts');
  await pick('Starts', '1');

  console.log('\n== 3. Buttress, then the other side');
  await pick('Form', 'buttress');
  r = await info(t.id);
  s = shape(await section(o, 0, 6, 11, 10, 30), 20, 5);
  ok(r.st === 'ok' && r.callout.startsWith('Buttress Ø20 × 4,') && Math.min(s.up, s.down) < 0.45 && Math.max(s.up, s.down) > 2.1, `"${r.callout}": one flank ${s.down.toFixed(2)} mm along the axis, the other ${s.up.toFixed(2)} (7° and 45°)`);
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw194-3-buttress');
  const first = s;
  await tick('Steep flank on the other side');
  s = shape(await section(o, 0, 6, 11, 10, 30), 20, 5);
  ok((await feature(t.id)).flipFlank === true && (first.up < first.down) !== (s.up < s.down), `ticked: the steep flank changed sides (rising ${first.up.toFixed(2)} → ${s.up.toFixed(2)}, falling ${first.down.toFixed(2)} → ${s.down.toFixed(2)})`);
  await shot('mw194-3-buttress-other');

  console.log('\n== 5. Square: groove 3, then 4.5');
  await pick('Form', 'sq');
  await type('groove', '3');
  r = await info(t.id); s = shape(await section(o, 0, 6, 11, 10, 30), 20, 5);
  ok(r.st === 'ok' && Math.abs(s.groove - 3) < 0.05, `groove 3 with pitch 4: groove ${s.groove.toFixed(3)}, rib ${(4 - s.groove).toFixed(3)} wide`);
  await type('groove', '4.5');
  r = await info(t.id);
  const words = 'A groove 4.5 mm wide leaves no ridge in a pitch of 4 mm: the groove must be narrower than the pitch.';
  ok(r.st === 'error' && r.msg === words && Math.abs(r.vol - plain) < 1e-6 && (await page.textContent('body')).includes(words), `4.5 refused in words: "${r.msg}"`);
  await shot('mw194-5-refused');
  await type('groove', '');
  ok((await feature(t.id)).groove === undefined && (await info(t.id)).st === 'ok', 'an emptied box takes the proportion again');

  console.log('\n== 4. Round on the shaft and on a bore, clearance 0.2');
  await pick('Form', 'round');
  const cl = page.locator('.pc-right label:has-text("Clearance (mm)") + input');
  await cl.fill('0.2'); await cl.press('Enter'); await built();
  r = await info(t.id);
  const shaftR = await section(o, 0, 6, 11, 10, 30);
  await shot('mw194-4-round-shaft');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw194-4-round-front');
  ok(r.st === 'ok' && r.callout === 'Round Ø20 × 4, thread 40 long (modeled)', `shaft: "${r.callout}"`);
  await openPart(bore(16), 'Bore16.partcraft.json');
  let b = await threadOn(inBore(16));
  await pick('Form', 'round'); await tick('Modeled');
  await cl.fill('0.2'); await cl.press('Enter'); await built();
  let rb = await info(b.id);
  ok(rb.st === 'ok' && rb.bodies === 1 && rb.callout.startsWith('Round Ø20 × 4,') && (await right()).includes('fits a shaft of that diameter'), `a Ø16 bore: "${rb.callout}" ${rb.msg}`);
  const boreR = await section(b.cyl.axis.o, 0, 7, 11, 2, 18, 3200);   // 4 pitches; 200 samples a mm, as the shaft's
  await shot('mw194-4-round-bore');
  // lay the two sections together: the best axial position of the shaft in the bore, then the smallest radial gap
  let gap = -Infinity;
  for (let off = 0; off < 800; off++) { let m = Infinity; for (let i = 0; i < boreR.length; i++) m = Math.min(m, boreR[i] - shaftR[i + off]); gap = Math.max(gap, m); }
  ok(gap > 0.05, `sections laid together: shaft and bore do not touch (smallest radial gap ${gap.toFixed(3)} mm)`);
  await openPart(bore(20), 'Bore20.partcraft.json');
  b = await threadOn(inBore(20));
  await pick('Form', 'round'); await tick('Modeled');
  rb = await info(b.id);
  ok(rb.st === 'ok' && rb.callout.startsWith('Round Ø24 × 4,'), `a Ø20 bore is the hole to be threaded: "${rb.callout}"`);

  console.log('\n== 6. ISO M20 with two starts, the drawing, an older part, Save and reopen');
  await openPart(shaft(), 'Iso.partcraft.json');
  t = await threadOn(onShaft);
  await tick('Modeled');
  const one = await info(t.id);
  const saved1 = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  await pick('Starts', '2');
  r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.callout === 'M20×2.5 (2 starts, lead 5) - 6g, thread 40 long (modeled)' && await lead() === '5' && await groovesRound(o, 38, 9.2) === 2, `"${r.callout}", two grooves round the end`);
  await h.tool('drawing'); await page.waitForTimeout(600);
  let sheet = (await page.locator('.pc-stage, [data-sheet], svg').allTextContents()).join(' ');
  ok(sheet.includes('M20×2.5 (2 starts, lead 5) - 6g, thread 40 long (modeled)'), 'the drawing names the size and the starts');
  await h.tool('dr-back'); await built();
  await openPart(shaft(), 'Draw.partcraft.json');
  t = await threadOn(onShaft);
  await pick('Form', 'sq'); await pick('Starts', '4');
  await h.tool('drawing'); await page.waitForTimeout(600);
  sheet = (await page.locator('.pc-stage, [data-sheet], svg').allTextContents()).join(' ');
  ok(sheet.includes('Square Ø20 × 4 (4 starts, lead 16), thread 40 long'), 'the drawing names shape, pitch and starts (cosmetic)');
  await shot('mw194-6-drawing');
  await h.tool('dr-back'); await built();
  const saved4 = await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); });
  await openPart(saved1, 'Old.partcraft.json');
  const j1 = JSON.parse(saved1), back1 = JSON.parse(await pc(() => { const p = window.partcraft; return p.P.toJSON(p.part); }));
  const id1 = j1.features.at(-1).id;
  r = await info(id1);
  ok(j1.version === 3 && JSON.stringify(back1.features) === JSON.stringify(j1.features) && Math.abs(r.vol - one.vol) < 1e-6 && r.callout === 'M20×2.5 - 6g, thread 40 long (modeled)', `a part with a plain thread (version ${j1.version}) opens unchanged: "${r.callout}"`);
  await openPart(saved4, 'Four.partcraft.json');
  const j4 = JSON.parse(saved4);
  r = await info(j4.features.at(-1).id);
  ok(j4.version === 27 && r.callout.startsWith('Square Ø20 × 4 (4 starts'), `saved (version ${j4.version}) and reopened`);

  console.log('\n== help');
  await page.click('[data-help-open]');
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden && p.textContent.length > 200; }, null, { timeout: 15000 });
  const found = await pc(async () => (await (await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'reload' })).text()).includes('Square, buttress and round threads'));
  ok(found, 'the help carries the new part');
  const onlyApi = limited.every((u) => u.startsWith('/api/'));
  const problems = h.problems.filter((x) => !(onlyApi && /status of 429/.test(x)));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
