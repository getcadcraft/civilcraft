#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-std-own-shapes.mjs — 0.16 MW.1105 on /lab/partcraft (the default mesh kernel): File › Standard part with the Round nut and
 * the Hammer-head bolt (a typed outside diameter, a refusal in words, head sizes, a modeled thread, the parametric parts with a
 * configuration per size, STEP saved and opened again); then a steep thread: a Ø20 shaft with pitch 5 and 8 starts (lead 40) and
 * its bore, a section through both, and pitch 8 with 8 starts refused in words.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1105 --lab --timeout 600 -- tools/partcraft-test/browser-std-own-shapes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const dialogOk = (key) => page.click(`.pc-dialog button[data-key="${key}"]`);
const near = (a, b, e) => Math.abs(a - b) <= e;
const limited = [];
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });

/** File › Standard part, filled as a person would; `typed` = { D, hl, hw, hk }; returns null when it was refused (the words are in `refused`). */
let refused = '';
async function standard(family, size, { thread = false, length = null, typed = {} } = {}) {
  await page.click('.pc-tools [data-cmd="std-part"]');
  const ask = page.locator('.pc-dialog button[data-key="discard"]');
  if (await ask.count()) await ask.click();
  await page.waitForSelector('#pc-std-fam');
  await page.selectOption('#pc-std-fam', family);
  await page.selectOption('#pc-std-size', size);
  const box = page.locator('[data-std-thread]');
  if (await box.isVisible()) await box.setChecked(thread);
  if (length !== null) await page.selectOption('[data-std-length]', String(length));
  for (const [k, v] of Object.entries(typed)) await page.fill(`[data-std-own="${k}"]`, String(v));
  await shot('mw1105-dialog-' + family + (thread ? '-thread' : ''));
  await dialogOk('open');
  const stillAsking = await page.waitForSelector('.pc-dialog button[data-key="cancel"]', { timeout: 1500 }).then(() => true, () => false);
  if (stillAsking && await page.locator('.pc-dialog').count()) {
    const text = await page.locator('.pc-dialog').first().textContent();
    if (/wall|longer than|Type a number/.test(text)) { refused = text; await shot('mw1105-refused'); await dialogOk('cancel'); await page.waitForSelector('.pc-dialog', { state: 'detached' }); return null; }
  }
  await page.waitForSelector('.pc-dialog', { state: 'detached' });
  await built();
  await pc(() => window.partcraft.view.view('iso'));
  await page.waitForTimeout(300);
  return info();
}
const info = () => pc(() => {
  const p = window.partcraft, r = p.regen;
  return { name: p.part.name, types: p.part.features.map((f) => f.type), configs: p.part.configs ? p.part.configs.rows.length : 0, std: p.part.stdPart || null, bad: [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message), vol: r.stats.volume, bodies: r.stats.bodies, bbox: r.stats.bbox, callouts: [...r.threads.values()].map((x) => x.callout) };
});
const size3 = (b) => [0, 1, 2].map((k) => b.max[k] - b.min[k]);
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
/** The radius along the axis (y) on the half-plane at `deg` about the axis at (ox, oz) (a section, read from the mesh). */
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

try {
  await h.open(); await built(); await page.waitForTimeout(800); await pc(() => document.querySelector('[data-autosave-dialog]')?.close());
  console.log('\n== 1. Round nut M8');
  ok((await pc(() => window.partcraft.exact.state)) === 'off', 'the shipped mesh kernel');
  await page.click('.pc-tools [data-cmd="std-part"]');
  if (await page.locator('.pc-dialog button[data-key="discard"]').count()) await page.locator('.pc-dialog button[data-key="discard"]').click();
  await page.waitForSelector('#pc-std-fam');
  const fams = await page.locator('#pc-std-fam option').allTextContents();
  ok(fams.includes("Round nut (PartCraft's own sizes)") && fams.includes("Hammer-head bolt (PartCraft's own sizes)"), 'the list shows both with "PartCraft\'s own sizes": ' + fams.slice(-3).join(' · '));
  await page.selectOption('#pc-std-fam', 'round-nut'); await page.selectOption('#pc-std-size', 'M8');
  ok(await page.locator('[data-std-own="D"]').isVisible() && !(await page.locator('[data-std-own="hl"]').isVisible()) && (await page.getAttribute('[data-std-own="D"]', 'placeholder')) === '13', 'the Outside diameter field shows the hex nut\'s width, 13, as its hint; the head fields are hidden');
  await dialogOk('cancel'); await page.waitForSelector('.pc-dialog', { state: 'detached' });
  let r = await standard('round-nut', 'M8', { thread: true });
  ok(r && !r.bad.length && r.types.includes('thread') && r.bodies === 1 && !r.configs && /M8/.test(r.callouts[0] || ''), `ticked: "${r.name}", ${r.types.join()}, callout "${r.callouts[0]}"`);
  ok(near(Math.max(size3(r.bbox)[0], size3(r.bbox)[2]), 13, 1e-3) && near(size3(r.bbox)[1], 6.8, 1e-6), 'a ring 13 wide, 6.8 high (the hex nut\'s width and height)');
  await shot('mw1105-1-round-nut');
  const ringVol = r.vol;
  r = await standard('round-nut', 'M8', { thread: true, typed: { D: 9 } });
  ok(r === null && /leaves 0\.5 mm of wall/.test(refused) && /Type 10 mm or more/.test(refused), 'outside diameter 9: refused in words: ' + refused.trim().slice(0, 160));
  r = await standard('round-nut', 'M8', { thread: true, typed: { D: 20 } });
  ok(r && !r.bad.length && r.bodies === 1 && near(Math.max(size3(r.bbox)[0], size3(r.bbox)[2]), 20, 1e-3) && r.vol > ringVol, `outside diameter 20: the ring is ${size3(r.bbox)[0].toFixed(3)} wide with a thread, ${r.vol.toFixed(1)} mm³`);
  await shot('mw1105-1-round-nut-20');
  r = await standard('round-nut', 'M8', { thread: false });
  ok(r && !r.bad.length && r.configs === 5 && r.types.join() === 'sketch,extrude' && near(size3(r.bbox)[0], 13, 1e-3), `without Modeled thread: a parametric part, ${r.configs} configurations (the size list)`);

  console.log('\n== 2. Hammer-head bolt M5 × 16');
  r = await standard('hammer-bolt', 'M5', { thread: true, length: 16 });
  const sz = size3(r.bbox);
  ok(r && !r.bad.length && r.bodies === 1 && r.types.includes('thread') && near(sz[0], 10, 1e-6) && near(sz[2], 5.75, 1e-6) && near(r.bbox.max[1], 4, 1e-6) && near(r.bbox.min[1], -16, 1e-6), `head 10 × 5.75 × 4 above the top plane, shank 16 long and threaded: ${sz.map((v) => v.toFixed(2)).join(' × ')}; "${r.callouts[0]}"`);
  await shot('mw1105-2-hammer-bolt');
  const stepBolt = r.vol;
  const stepFile = path.join(out, 'mw1105-hammer.step');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), (async () => { await page.click('[data-export-menu] summary'); await page.click('[data-cmd="export-step"]'); })()]);
  await dl.saveAs(stepFile);
  const stepText = fs.readFileSync(stepFile, 'utf8');
  ok(/ISO-10303-21/.test(stepText) && stepText.length > 2000, `Saved as STEP: ${stepText.length} characters`);
  await page.setInputFiles('[data-file]', stepFile);
  await page.waitForTimeout(500);
  const ask2 = page.locator('.pc-dialog button[data-key="discard"]'); if (await ask2.count()) await ask2.click();
  await built(); await page.waitForTimeout(1500);
  const back = await info();
  ok(back.bodies === 1 && near(back.vol / stepBolt, 1, 0.01), `STEP opened again: ${back.bodies} body, volume ${back.vol.toFixed(1)} vs ${stepBolt.toFixed(1)} mm³`);
  r = await standard('hammer-bolt', 'M5', { thread: true, length: 16, typed: { hl: 12 } });
  const sz2 = size3(r.bbox);
  ok(r && near(sz2[0], 12, 1e-6) && near(sz2[2], 5.75, 1e-6) && near(r.bbox.max[1], 4, 1e-6) && near(r.bbox.min[1], -16, 1e-6), `head length 12: the head is ${sz2[0].toFixed(2)} long, the width, height and shank are unchanged`);
  r = await standard('hammer-bolt', 'M5', { thread: false });
  ok(r && !r.bad.length && r.configs === 5 && r.types.join() === 'sketch,extrude,sketch,extrude', `without Modeled thread: a parametric part, ${r.configs} configurations, ${r.name}`);
  r = await standard('hammer-bolt', 'M5', { typed: { hl: 4 } });
  ok(r === null && /longer than the shank/.test(refused), 'a head length shorter than the shank is refused in words: ' + refused.trim().slice(0, 120));

  console.log('\n== 3. A steep thread: Ø20, pitch 5, 8 starts (lead 40)');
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
  const tinfo = (id) => pc((id) => { const p = window.partcraft; const th = p.regen.threads.get(id), r = p.regen.results.get(id); return { st: r?.status, msg: r?.warning || r?.message || '', callout: th?.callout, vol: p.regen.stats.volume, bodies: p.regen.stats.bodies }; }, id);
  const lead = () => page.getAttribute('.pc-right [data-thread-lead]', 'data-thread-lead');
  const cl = page.locator('.pc-right label:has-text("Clearance (mm)") + input');

  await openPart(shaft(), 'Shaft.partcraft.json');
  let t = await threadOn(onShaft);
  const o = t.cyl.axis.o;
  await pick('Form', 'sq'); await type('pitch', '5'); await type('depth', '2'); await tick('Modeled');
  await cl.fill('0.2'); await cl.press('Enter'); await built();
  await pick('Starts', '8');
  let q = await tinfo(t.id);
  ok(q.st === 'ok' && q.bodies === 1 && q.callout === 'Square Ø20 × 5 (8 starts, lead 40), thread 40 long (modeled)' && await lead() === '40', `the shaft builds: "${q.callout}", the panel says Lead: ${await lead()} mm`);
  await shot('mw1105-3-steep-shaft');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw1105-3-steep-shaft-front');
  const shaftR = await section(o, 0, 6, 11, 10, 30);
  ok(Math.max(...shaftR) > 9.7 && Math.min(...shaftR.filter((x) => x > 0)) < 8.4, `a section shows the groove: radius from ${Math.min(...shaftR.filter((x) => x > 0)).toFixed(2)} to ${Math.max(...shaftR).toFixed(2)}`);
  await openPart(bore(16), 'Bore16.partcraft.json');
  let b = await threadOn(inBore(16));
  await pick('Form', 'sq'); await type('pitch', '5'); await type('depth', '2'); await tick('Modeled');
  await cl.fill('0.2'); await cl.press('Enter'); await built();
  await pick('Starts', '8');
  const rb = await tinfo(b.id);
  ok(rb.st === 'ok' && rb.bodies === 1 && /8 starts, lead 40/.test(rb.callout), `the same in a bore in a block: "${rb.callout}" ${rb.msg}`);
  const boreR = await section(b.cyl.axis.o, 0, 7, 11, 2, 16, 2800);   // 200 samples a mm, as the shaft's; the pitch is 5, so 1000 samples
  await shot('mw1105-3-steep-bore');
  let gap = -Infinity;
  for (let off = 0; off < 1000; off++) { let m = Infinity; for (let i = 0; i < boreR.length; i++) m = Math.min(m, boreR[i] - shaftR[i + off]); gap = Math.max(gap, m); }
  ok(gap > 0.05, `the sections laid together: shaft and bore do not touch (smallest radial gap ${gap.toFixed(3)} mm)`);

  console.log('\n== 4. Pitch 8 with 8 starts (lead 64 > 62.8): refused');
  await openPart(shaft(), 'Shaft2.partcraft.json');
  t = await threadOn(onShaft);
  await pick('Form', 'sq'); await type('pitch', '8'); await tick('Modeled'); await pick('Starts', '8');
  q = await tinfo(t.id);
  const words = 'The lead 64 mm (pitch times starts) is too steep for a thread of Ø20 mm: it may be at most 62.83 mm, which is 45° at the outside diameter. Use fewer starts or a smaller pitch.';
  ok(q.st === 'error' && q.msg === words && (await page.textContent('body')).includes(words), `refused in words: "${q.msg}"`);
  await shot('mw1105-4-refused');
  await pick('Starts', '7');
  q = await tinfo(t.id);
  ok(q.st === 'ok', `7 starts (lead 56, 41.8°) builds: "${q.callout}" ${q.msg}`);

  console.log('\n== help');
  const hv = await pc(async () => { const t = await (await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'reload' })).text(); return [t.includes('Round nut and hammer-head bolt'), t.includes('How steep')]; });
  ok(hv[0] && hv[1], 'the help carries both new parts');
  const onlyApi = limited.every((u) => u.startsWith('/api/'));
  const problems = h.problems.filter((x) => !(onlyApi && /status of 429/.test(x)));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
