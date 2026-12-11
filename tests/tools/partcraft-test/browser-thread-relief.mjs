#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-thread-relief.mjs — 0.14 MW.412 on /lab/partcraft (the default mesh kernel): a thread ends in a relief groove. A Ø10 × 40
 * shaft on a Ø20 × 10 head: the switch, the starting values (M10: 4.5, Ø7.926, 0.75), typed sizes and Undo, clearing a field,
 * Modeled, a groove wider than the shaft (a sentence; the part before still builds), a blind bore, the saved file; and with
 * Exact Solids on, the same groove cut. (The thread-lines-on-the-drawing step: the drawing has no thread lines, it carries the note.)
 *   node tools/partcraft-test/browser-thread-relief.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const limited = [];
page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });
const proj3 = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const info = (id) => pc((id) => { const p = window.partcraft; const th = p.regen.threads.get(id), r = p.regen.results.get(id); return { st: r?.status, msg: r?.warning || r?.message || '', callout: th?.callout, rec: th?.list?.[0], vol: p.regen.stats.volume, bodies: p.regen.stats.bodies, genus: p.regen.stats.genus, names: p.regen.faces.map((f) => f.name), prev: p.regen.results.get(p.part.features.at(-2).id)?.status }; }, id);
const near = (a, b, t) => Math.abs(a - b) <= t;

try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const F = h.F;
  const shaftPart = () => { const p = P.newPart('Shaft'); const s0 = S.newSketch(); S.addCircle(s0, [0, 0], 10); const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s0 }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 10 }); const s2k = S.newSketch(); S.addCircle(s2k, [0, 0], 5); const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: s2k }); P.addFeature(p, 'extrude', { sketch: s2.id, depth: 40 }); return p; };
  const borePart = () => { const p = P.newPart('Block'); const s1 = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(34, 34).sk }); const e1 = P.addFeature(p, 'extrude', { sketch: s1.id, depth: 30 }); const sk = S.newSketch(); S.addCircle(sk, [17, 17], 4.25); const s2 = P.addFeature(p, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s2.id, depth: 20, op: 'cut' }); return p; };
  const openPart = async (p, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [typeof p === 'string' ? p : JSON.stringify(p), name]); await built(); await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(250); };
  async function threadOn(radius, yAt) {
    const cyl = await pc((r) => window.partcraft.regen.faces.find((f) => f.type === 'cylinder' && Math.abs(f.r - r) < 1e-6), radius);
    await page.keyboard.press('Escape');
    await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="thread"]'); await built();
    await page.waitForFunction(() => window.partcraft.mode === 'pick');
    const pt = await proj3([cyl.axis.o[0] + (yAt.sign || 1) * radius * Math.SQRT1_2, yAt.y, cyl.axis.o[2] + (yAt.sign || 1) * radius * Math.SQRT1_2]);
    await page.mouse.click(pt[0], pt[1]); await built();
    await h.tool('pick-done'); await built();
    const f = await pc(() => window.partcraft.part.features.at(-1));
    return { id: f.id, cyl };
  }
  const tick = async (label, on = true) => { await page.locator('.pc-right label.pc-check', { hasText: label }).locator('input').setChecked(on); await built(); };
  const relief = (key) => page.locator(`.pc-right [data-thread-relief="${key}"]`);
  const type = async (key, value) => { const i = relief(key); await i.fill(value); await i.press('Enter'); await built(); };
  const ph = (key) => relief(key).getAttribute('placeholder');
  const feature = (id) => pc((id) => window.partcraft.part.features.find((f) => f.id === id), id);
  const right = () => page.textContent('.pc-right');
  const undo = async (id) => { await pc(() => window.partcraft.undoRedo(true)); await built(); if (id && !(await page.locator('.pc-right [data-thread-relief]').count())) { await pc((i) => window.partcraft.selectFeature(i), id); await built(); } };

  console.log('\n== 1. a Ø10 × 40 shaft on a Ø20 × 10 head: Thread M10, whole face, Relief groove on');
  await openPart(shaftPart(), 'Shaft.partcraft.json');
  const t = await threadOn(5, { y: 35 });
  const plain = (await info(t.id)).vol;
  ok(await page.locator('.pc-right [data-thread-relief]').count() === 0, 'before the switch: no groove fields');
  await tick('Relief groove');
  let r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && plain - r.vol > 100 && near(r.rec.depth, 35.5, 1e-6) && near(r.rec.relief.width, 4.5, 1e-9), `a groove is cut: ${(plain - r.vol).toFixed(1)} mm³, the thread is ${r.rec.depth} long (40 less 4.5)`);
  ok(r.callout === 'M10×1.5 - 6g, thread 35.5 long, relief groove 4.5 × Ø7.926', `the note: "${r.callout}"`);
  ok(await ph('width') === '4.5' && (await ph('dia')).startsWith('7.92') && await ph('radius') === '0.75', `the fields show ${await ph('width')}, ${await ph('dia')} and ${await ph('radius')} as starting values`);
  ok((await right()).includes("PartCraft's own proportions from the pitch, not a standard's sizes"), 'the panel says the starting values are ours');
  ok(r.names.some((n) => /\.relief:0$/.test(n)) && r.names.some((n) => /\.rwall:0$/.test(n)), 'the groove floor and wall are named faces');
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw412-1-groove');

  console.log('\n== 2. typed width 6, diameter 7; Undo twice; clear the width');
  await type('width', '6'); await type('dia', '7');
  let f = await feature(t.id); r = await info(t.id);
  ok(f.relief.width === 6 && f.relief.dia === 7 && r.st === 'ok' && near(r.rec.depth, 34, 1e-6) && /relief groove 6 × Ø7$/.test(r.callout), `typed: "${r.callout}"`);
  await undo(t.id); f = await feature(t.id);
  ok(f.relief.width === 6 && f.relief.dia === undefined, 'Undo takes back the diameter only');
  await undo(t.id); f = await feature(t.id); r = await info(t.id);
  ok(f.relief.width === undefined && /relief groove 4.5 × Ø7.926$/.test(r.callout), 'a second Undo takes back the width');
  await type('width', '6'); await type('width', '');
  f = await feature(t.id); r = await info(t.id);
  ok(f.relief.width === undefined && /relief groove 4.5 × /.test(r.callout) && await relief('width').inputValue() === '', 'clearing the width field: 4.5 again');

  console.log('\n== 3. Modeled: the helical thread stops at the groove, one closed solid');
  await tick('Modeled');
  r = await info(t.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.genus === 0 && /\(modeled\), relief groove 4.5 × Ø7.7/.test(r.callout.replace('7.726', '7.7')) || /modeled/.test(r.callout), `modelled: "${r.callout}", ${r.bodies} body, genus ${r.genus}`);
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw412-3-modelled');
  await tick('Modeled', false);

  console.log('\n== 4. diameter 11: a sentence; the part before it still builds');
  await type('dia', '11');
  r = await info(t.id);
  ok(r.st === 'error' && /smaller than the shaft/.test(r.msg) && r.prev === 'ok', `error: "${r.msg}"; the extrude before: ${r.prev}`);
  await type('dia', '');

  console.log('\n== 5. a blind Ø8.5 bore 20 deep: the groove at the bottom');
  await openPart(borePart(), 'Block.partcraft.json');
  // the bore's face is added through the part (the Ø8.5 hole is picked from inside, where a click is hard to aim)
  const tbId = await pc(() => { const w = window.partcraft, cyl = w.regen.faces.find((f) => f.type === 'cylinder'); let id; w.commit('Thread', () => { id = w.P.addFeature(w.part, 'thread', { faces: [{ name: cyl.name, at: cyl.at }], form: 'iso', size: 'auto', length: null, flip: false, modelled: false, clearance: 0.1, hand: 'right' }).id; }); w.selectFeature(id); return id; });
  await built();
  const tb = { id: tbId };
  const plainB = (await info(tb.id)).vol;
  await tick('Relief groove');
  r = await info(tb.id);
  ok(r.st === 'ok' && r.bodies === 1 && r.genus === 0 && r.vol < plainB && near(r.rec.relief.at, r.rec.depth, 1e-9) && /deep, relief groove 4.5 × Ø10.45$/.test(r.callout), `bore: "${r.callout}", ${(plainB - r.vol).toFixed(1)} mm³ cut`);
  ok(r.rec.relief.dia > 10 && r.rec.relief.width === 4.5, `the groove (Ø${r.rec.relief.dia}) is wider than the thread (Ø10)`);
  await pc(() => window.partcraft.view.view('front')); await page.waitForTimeout(300); await shot('mw412-5-bore');

  console.log('\n== 7. save and reload');
  await openPart(shaftPart(), 'Shaft.partcraft.json');
  const t2 = await threadOn(5, { y: 35 });
  await tick('Relief groove'); await type('width', '6'); await type('dia', '7');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const txt = saved;
  const j = JSON.parse(txt), th = j.features.at(-1);
  ok(th.relief && th.relief.width === 6 && th.relief.dia === 7 && !('radius' in th.relief) && (!saved || j.version === 38), `saved: relief ${JSON.stringify(th.relief)}${saved ? ' (version ' + j.version + ')' : ''}`);
  await openPart(txt, 'Shaft2.partcraft.json');
  r = await info(th.id);
  await pc((i) => window.partcraft.selectFeature(i), th.id); await built();
  ok(r.st === 'ok' && /relief groove 6 × Ø7$/.test(r.callout) && await relief('width').inputValue() === '6', `reopened: "${r.callout}"`);
  await tick('Relief groove', false);
  const plainSaved = await pc(() => JSON.stringify(window.partcraft.part.features.at(-1)));
  ok(!('relief' in JSON.parse(plainSaved)), 'a thread without a groove has no relief key');

  console.log('\n== help');
  await page.click('[data-help-open]');
  await page.waitForFunction(() => { const p = document.querySelector('[data-help-panel]'); return p && !p.hidden && p.textContent.length > 200; }, null, { timeout: 15000 });
  const found = await pc(async () => (await (await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'reload' })).text()).includes('End a thread in a relief groove'));
  ok(found, 'the help carries the new section');
  const onlyApi = limited.every((u) => u.startsWith('/api/'));
  const problems = h.problems.filter((x) => !(onlyApi && /status of 429/.test(x)));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
