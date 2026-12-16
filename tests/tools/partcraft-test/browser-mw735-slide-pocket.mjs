#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw735-slide-pocket.mjs — 0.15 MW.735: Slide-in pocket on the page as it ships (/lab/partcraft), Exact Solids on: the menu,
 * the panel, a picked face as the way in, Flip, a body moved in an earlier step, a magnet with a fitted back, a cone's note, the
 * refusal, save / open, Undo / Redo, a lost body, and the words with Exact Solids off.
 *   tools/gpu-remote/run.sh --session mw735 --lab -- tools/partcraft-test/browser-mw735-slide-pocket.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw735/shots'); fs.mkdirSync(OUT, { recursive: true });
const PI = Math.PI, G = 0.2;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= t;
const grown = (w, h) => w * h + 2 * G * (w + h) + PI * G * G;

const browser = await launch({ webgl: true });
const problems = [];
async function open(addon) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript((on) => {
    try {
      localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel');
      const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}');
      p.off = { ...(p.off || {}), print3d: 'user' }; p.on = { ...(p.on || {}) }; delete p.on.print3d;
      if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids'];
      localStorage.setItem(k, JSON.stringify(p));
    } catch { /* no storage */ }
  }, addon);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  const pc = (fn, a) => page.evaluate(fn, a);
  const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
  await settle(); await page.waitForTimeout(700);
  await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close());
  return { ctx, page, pc, settle };
}
/** A 40 × 30 × 12 block and one more body: 'box' 10 × 10 × 4 (5 from the +X face), 'magnet' a Ø8 cylinder, 'cone', 'away' a box outside. */
const make = async (w, kind) => {
  await w.pc(async (kind) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Pocket'), front = { kind: 'base', name: 'front' };
    const sk = (draw) => { const s = S.newSketch(), out = draw(s); return { id: P.addFeature(part, 'sketch', { plane: front, sketch: s }).id, out }; };
    const a = sk((s) => S.addRect(s, [0, 0], [40, 30]));
    P.addFeature(part, 'extrude', { sketch: a.id, depth: 12 });
    if (kind === 'cone') {
      const c = sk((s) => { const l = S.addLine(s, [20, 15], [30, 15]); S.addLine(s, [30, 15], [20, 19]); S.addLine(s, [20, 19], [20, 15]); return l; });
      const C = P.addFeature(part, 'revolve', { sketch: c.id, axis: { kind: 'line', sketch: c.id, entity: c.out.id }, angle: 360, op: 'new' });
      P.addFeature(part, 'movebody', { bodies: [C.id], dz: 6 });
    } else {
      const b = sk((s) => (kind === 'magnet' ? S.addCircle(s, [28, 15], 4) : S.addRect(s, kind === 'away' ? [60, 10] : [25, 10], kind === 'away' ? [70, 20] : [35, 20])));
      P.addFeature(part, 'extrude', { sketch: b.id, depth: kind === 'magnet' ? 6 : 4, start: 'offset', startOffset: kind === 'magnet' ? 3 : 4, op: 'new' });
    }
    window.partcraft.openText(P.toJSON(part), 'Pocket.partcraft.json');
  }, kind);
  await w.settle();
  await w.pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await w.page.waitForTimeout(200);
};
const add = async (w) => { await w.page.click('[data-features-menu] > summary'); await w.page.click('[data-features-menu] [data-cmd="slidepocket"]'); await w.settle(); };
const last = (w) => w.pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.at(-1))));
const bodies = (w) => w.pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume })));
const result = (w, id) => w.pc((id) => { const r = window.partcraft.regen.results.get(id); return r && { status: r.status, message: r.message || '', warning: r.warning || '', d: r.pocket?.d || null }; }, id);
const select = async (w, id) => { await w.pc((id) => window.partcraft.selectFeature(id), id); await w.page.waitForTimeout(250); };
const panel = (w) => w.pc(() => document.querySelector('[data-props]')?.innerText || '');
const taken = async (w) => { const b = await bodies(w); return 14400 - b[0]?.volume; };
const shot = async (w, n) => { await w.page.waitForTimeout(300); await w.page.screenshot({ path: path.join(OUT, n + '.png') }); };
const setSel = async (w, sel, v) => { await w.page.selectOption(`[data-props] ${sel}`, v); await w.settle(); };

try {
  const w = await open(true);
  console.log('\n== 1. box in a block: the menu and the panel');
  await make(w, 'box');
  await add(w);
  let f = await last(w);
  const [A, B] = (await bodies(w)).map((b) => b.id);
  ok(f.type === 'slidepocket' && f.target === A && f.tools.join() === B && f.gap === 0.2 && f.back === 'flat', `More › Slide-in pocket adds it: ${f.name}, target and body filled in`);
  await select(w, f.id);
  await setSel(w, '[data-pocket-way]', 'world:x');
  let r = await result(w, f.id);
  const krn = await w.pc(() => window.partcraft.regen.krn);
  ok(r.status === 'ok' && !r.warning && krn && !krn.fallback && krn.method === 'exact', `built on Exact Solids (${r.message || r.warning || krn?.engine})`);
  ok(near(await taken(w), grown(10, 4) * 15.2), `taken out ${await taken(w)} = the 10.4 × 4.4 outline × 15.2 to the +X face`);
  ok((await bodies(w)).length === 2 && near((await bodies(w))[1].volume, 400), 'the box is still there, 400 mm³');
  let text = await panel(w);
  ok(/The way out: \+X/.test(text) && /Bodies that go in/.test(text) && /Pocket back/.test(text), 'panel: way out, ticks, back');
  ok(await w.pc(() => !!window.partcraft.handles?.items?.some((i) => i.h.kind === 'way' && i.box.hidden)), 'an arrow shows the way out, with no value box');
  ok(await w.pc(() => /1 body, \+X, gap 0.2/.test(document.body.innerText)), 'history row: "1 body, +X, gap 0.2"');
  await shot(w, '1-pocket');
  await w.page.keyboard.press('Escape');
  await w.pc(() => window.partcraft.view.view('right')); await w.page.waitForTimeout(200);
  await shot(w, '1-from-the-side');
  await w.page.click('[data-view-menu] > summary').catch(() => {});
  if (await w.page.locator('[data-cmd="view-section"]:visible').count()) await w.page.click('[data-cmd="view-section"]');
  else await w.page.keyboard.press('x');
  await w.pc(() => window.partcraft.view.view('iso')); await shot(w, '1-section');
  await w.page.keyboard.press('Escape'); await w.page.waitForTimeout(200);

  console.log('\n== 2. Flip, and a picked face');
  await select(w, f.id);
  await w.page.locator('[data-props] label', { hasText: 'Flip' }).locator('input').click(); await w.settle();
  ok(near(await taken(w), grown(10, 4) * 35.2), `Flip: ${await taken(w)}, the longer slot out of the far face`);
  ok(/The way out: −X/.test(await panel(w)), 'panel: −X');
  await w.page.locator('[data-props] label', { hasText: 'Flip' }).locator('input').click(); await w.settle();
  await setSel(w, '[data-pocket-way]', 'world:z');
  ok(near(await taken(w), grown(10, 10) * 8.2), `Z: ${await taken(w)}, out of the front face`);
  await w.pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await w.page.click('[data-props] [data-bslot="way"]'); await w.page.waitForTimeout(150);
  // a point of the +X face, as it is on screen
  const at = await w.pc(() => {
    const v = window.partcraft.view, cam = v.camera, q = cam.position.clone().set(40, 6, 6).project(cam), box = v.canvas.getBoundingClientRect();
    return [box.left + (q.x + 1) / 2 * box.width, box.top + (1 - q.y) / 2 * box.height];
  });
  await w.page.mouse.click(at[0], at[1]); await w.settle();
  f = await last(w);
  ok(f.dir.kind === 'face' && near(await taken(w), grown(10, 4) * 15.2), `Pick, a click on the side face: ${JSON.stringify(f.dir)}; ${await taken(w)}`);

  console.log('\n== 3. a body moved in an earlier step');
  await w.pc(() => { const h = window.partcraft, f = h.part.features.at(-1); h.commit('move', () => { const g = h.P.addFeature(h.part, 'movebody', { bodies: f.tools.slice(), dx: 0 }); h.P.moveFeature(h.part, g.id, h.part.features.length - 2); }); });
  await w.settle();
  const mv = await w.pc(() => window.partcraft.part.features.at(-2).id);
  ok(near(await taken(w), grown(10, 4) * 15.2), 'a Move body of 0 placed before the pocket changes nothing');
  await select(w, mv);
  const dx = w.page.locator(`[data-props] input[data-param-key="${mv}.dx"]`);
  await dx.fill('3'); await dx.press('Enter'); await w.settle();
  ok(near(await taken(w), grown(10, 4) * 12.2), `moved 3 mm in its panel: the pocket follows, ${await taken(w)}`);

  console.log('\n== 8. save, open, Undo, Redo, a lost body');
  const json = await w.pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await w.pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), json); await w.settle();
  ok(JSON.parse(json).version === 92 && near(await taken(w), grown(10, 4) * 12.2), `saved as version ${JSON.parse(json).version}, opened again, the pocket is there`);
  f = await last(w);
  await select(w, f.id);
  const gap = w.page.locator(`[data-props] input[data-param-key="${f.id}.gap"]`);
  await gap.fill('0.5'); await gap.press('Enter'); await w.settle();
  const at05 = 14400 - (await bodies(w))[0].volume;
  await w.page.click('.pc-tools [data-cmd="undo"]'); await w.settle();
  const back = await taken(w);
  await w.page.click('.pc-tools [data-cmd="redo"]'); await w.settle();
  ok(near(at05, (11 * 5 - (4 - PI) * 0.25) * 12.5) && near(back, grown(10, 4) * 12.2) && near(await taken(w), at05), `gap 0.5: ${at05}; one Undo ${back}; one Redo ${await taken(w)}`);
  const boxStep = await w.pc(() => window.partcraft.part.features.find((g) => g.type === 'extrude' && g.op === 'new').id);
  await w.pc((id) => { const h = window.partcraft; h.commit('suppress', () => { h.part.features.find((g) => g.id === id).suppressed = true; }); }, boxStep);
  await w.settle();
  r = await result(w, f.id);
  ok(r.status === 'skipped' && /Extrude2/.test(r.message) && near((await bodies(w))[0].volume, 14400), `the box's step suppressed: "${r.message}"`);
  await w.page.click('.pc-tools [data-cmd="undo"]'); await w.settle();
  await select(w, boxStep);
  await w.page.keyboard.press('Delete'); await w.page.waitForTimeout(400);
  const asked = await w.pc(() => document.querySelector('dialog[open]')?.innerText || '');
  ok(new RegExp(f.name).test(asked), `deleting the box asks first and names the pocket: "${asked.replace(/\s+/g, ' ').slice(0, 160)}"`);
  await w.page.locator('dialog[open] button', { hasText: 'Cancel' }).click(); await w.settle();

  console.log('\n== 4. a magnet seen from its side');
  await make(w, 'magnet'); await add(w); f = await last(w); await select(w, f.id);
  await setSel(w, '[data-pocket-way]', 'world:x');
  ok(near(await taken(w), grown(8, 6) * 16.2, 0.2), `flat back: ${await taken(w)}`);
  await shot(w, '4-flat');
  await setSel(w, '[data-pocket-back]', 'fitted');
  r = await result(w, f.id);
  ok(r.status === 'ok' && !r.warning && near(await taken(w), grown(8, 6) * 12 + PI * 16 * 3, 0.2), `fitted back, round: ${await taken(w)}; ${r.message || r.warning}`);
  ok(/the gap applies to the slot only/.test(await panel(w)), 'the panel says the gap is for the slot only');
  await shot(w, '4-fitted');

  console.log('\n== 5. wide at the back');
  await make(w, 'cone'); await add(w); f = await last(w); await select(w, f.id);
  await setSel(w, '[data-pocket-way]', 'world:x');
  await setSel(w, '[data-pocket-back]', 'fitted');
  r = await result(w, f.id);
  ok(r.status === 'ok' && /Set Pocket back to Flat/.test(r.warning) && /Set Pocket back to Flat/.test(await panel(w)), `said: "${r.warning}"`);
  await shot(w, '5-cone');

  console.log('\n== 6. a body that does not touch');
  await make(w, 'away'); await add(w); f = await last(w); await select(w, f.id);
  r = await result(w, f.id);
  ok(r.status === 'error' && /does not touch/.test(r.message) && near((await bodies(w))[0].volume, 14400), `refused: "${r.message}"`);
  await shot(w, '6-refused');
  await w.ctx.close();

  console.log('\n== 7. Exact Solids off');
  const m = await open(false);
  await make(m, 'box');
  const n0 = await m.pc(() => window.partcraft.part.features.length);
  await m.page.click('[data-features-menu] > summary'); await m.page.click('[data-features-menu] [data-cmd="slidepocket"]'); await m.page.waitForTimeout(400);
  const said = await m.pc(() => document.body.innerText.split('\n').filter((l) => /Exact Solids/.test(l)).join(' | '));
  ok(await m.pc(() => window.partcraft.part.features.length) === n0 && /Slide-in pocket/.test(said), `nothing added, and it says: "${said.slice(0, 200)}"`);
  await m.ctx.close();

  const bad = problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
  console.log('machine: ' + await machine(await (await browser.newContext()).newPage()));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e && e.stack ? e.stack : e));
  console.log(problems.join('\n'));
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
