#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw946-lineage.mjs — MW.946 on https://getcadcraft.com/lab/partcraft, real clicks: a chamfer and a fillet stay on their piece
 * of a split face, on a joined boss's seam, and are listed to re-pick when the slot is deleted.
 *   tools/gpu-remote/run.sh --session mw946 --lab -- tools/partcraft-test/browser-mw946-lineage.mjs [--exact]
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw946'); fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.partcraft?.regen, null, { timeout: 90000 });
console.log(JSON.stringify(await machine(page)));
const EXACT = process.argv.includes('--exact');   // the same steps with the Exact Solids add-on switched on
if (EXACT) {
  await page.evaluate(() => localStorage.setItem('cc-addons:partcraft', JSON.stringify({ on: { 'exact-solids': true } })));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccExactSolids?.on, null, { timeout: 60000 }).catch(() => console.log('  note Exact Solids did not switch on'));
  await page.waitForFunction(() => window.partcraft?.regen, null, { timeout: 90000 });
}
const wait = (ms = 500) => page.waitForTimeout(ms);
const built = async () => { await wait(300); await page.evaluate(() => window.partcraft.built()); await wait(300); };
const shot = (n) => page.screenshot({ path: path.join(OUT, 'shots', (EXACT ? 'exact-' : '') + n + '.png') });

/** Opens a box 100 × 60 × 10, with a slot across the top from x0 to x1, or with a round boss. */
const openPart = async (kind) => {
  await page.evaluate(async ([kind, exactKernel]) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Lineage');
    if (exactKernel) part.kernel = 'exact';
    const rect = (a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return s; };
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: rect([0, 0], [100, 60]) });
    const box = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 10 });
    let tool;
    if (kind === 'slot') tool = rect([70, -5], [90, 65]); else { tool = S.newSketch(); S.addCircle(tool, [50, 30], 12); }
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: box.id, face: 'end' }, sketch: tool });
    P.addFeature(part, 'extrude', kind === 'slot' ? { sketch: s2.id, depth: 4, op: 'cut' } : { sketch: s2.id, depth: 15, op: 'add' });
    await window.partcraft.openText(JSON.stringify(part), 'Lineage.partcraft.json');
  }, [kind, EXACT]);
  if (EXACT) await page.waitForFunction(() => window.partcraft.regen.krn, null, { timeout: 60000 }).catch(() => console.log('  note no Exact Solids rebuild'));
  await built();
  await page.evaluate(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await wait(600);
};
/** The site's own offers (window fit, tour) are closed as a person would close them. */
const closeDialogs = () => page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open].shell-fit')) d.close(); for (const e of document.querySelectorAll('.nh-offer, .tour-toast')) e.remove(); });
const screenOf = (p) => page.evaluate((p) => {
  const v = window.partcraft.view, cam = v.camera, q = cam.position.clone().set(p[0], p[1], p[2]).project(cam), r = v.canvas.getBoundingClientRect();
  return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
}, p);
const clickEdge = async (p) => {
  await closeDialogs();
  const [x, y] = await screenOf(p);
  await page.mouse.move(x, y); await wait(150); await page.mouse.click(x, y); await wait(300);
  return page.evaluate(() => { const k = window.partcraft.pick; return k?.kind === 'edge' ? k.ref : null; });
};
const tool = async (cmd) => {
  await closeDialogs();
  const b = page.locator(`[data-cmd="${cmd}"]`).first();
  if (!(await b.isVisible())) await page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), cmd); else await b.click();
  await built();
};
const state = () => page.evaluate(() => {
  const { part, regen } = window.partcraft, f = part.features.at(-1), r = regen.results.get(f.id);
  return { type: f.type, id: f.id, status: r?.status, msg: r?.message || '', edges: f.edges, blend: regen.faces.filter((x) => x.name?.startsWith(f.id + '.')).map((x) => x.at.map((v) => +v.toFixed(2))) };
});
/** The person's edit of an early sketch: one undo step, then the rebuild. */
const redraw = async (spec) => {
  await page.evaluate(async (spec) => {
    const { S } = window.partcraft;
    const pc = window.partcraft, sk = pc.part.features.filter((f) => f.type === 'sketch');
    pc.commit('edit sketch', () => {
      if (spec.w) { const a = S.newSketch(); S.addRect(a, [0, 0], [spec.w, 60]); sk[0].sketch = a; }
      if (spec.slot) { const a = S.newSketch(); S.addRect(a, [spec.slot[0], -5], [spec.slot[1], 65]); sk[1].sketch = a; }
      if (spec.r) { const a = S.newSketch(); S.addCircle(a, [50, 30], spec.r); sk[1].sketch = a; }
    });
  }, spec);
  await built();
};

console.log('== 1. a chamfer on the left piece of a slotted top');
await openPart('slot');
let ref = await clickEdge([35, 0, 10]);
ok(ref && ref.lines?.some((l) => l && /\.side:/.test(l)), 'clicked the front edge of the left piece: ' + JSON.stringify(ref));
await tool('fillet');
// "Whole edge" would carry the round on onto the right piece too (by design): unticked here, as a person would
await closeDialogs();
await page.locator('[data-props] label', { hasText: 'Whole edge' }).first().click(); await built();
let s = await state();
ok(s.type === 'fillet' && s.status === 'ok' && s.edges[0]?.lines && s.blend.length === 1 && s.blend[0][0] < 70, 'fillet built on it, its piece kept: ' + JSON.stringify(s));
await shot('1-before');
await redraw({ w: 110, slot: [8, 20] });
s = await state();
ok(s.status === 'ok' && s.blend.length === 1 && s.blend[0][0] < 8, 'box widened, slot moved past the center (the right piece is now nearer the old point): still on the left piece ' + JSON.stringify(s.blend) + ' ' + s.msg);
await page.evaluate(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await wait(500);
await shot('1-after');

console.log('== saved and opened again');
if (EXACT) ok(await page.evaluate(() => !!window.partcraft.regen.krn && !window.partcraft.regen.krn.fallback), 'built by the Exact Solids kernel: ' + await page.evaluate(() => JSON.stringify(window.partcraft.regen.krn?.engine)));
const saved = await page.evaluate(() => { const t = JSON.stringify(window.partcraft.part); return { t, lines: /"lines"/.test(t) }; });
await page.evaluate((t) => window.partcraft.openText(t, 'Lineage.partcraft.json'), saved.t); await built();
s = await state();
ok(saved.lines && s.status === 'ok' && s.blend[0]?.[0] < 8, 'the file keeps the piece: ' + JSON.stringify(s.edges));

console.log('== 3. delete the slot');
const cutName = await page.evaluate(() => window.partcraft.part.features.filter((f) => f.type === 'extrude')[1].name);
await page.locator('[data-tree] [role="treeitem"]', { hasText: cutName }).first().click(); await wait(300);
await page.keyboard.press('Delete'); await wait(700);
const dlg = page.locator('dialog[open] button, .modal.show button').filter({ hasText: /delete|remove|ok|yes/i }).first();
if (await dlg.count()) await dlg.click();
await built();
const listed = await page.evaluate(() => { const b = document.querySelector('[data-repick]'); return { shown: !!b && !b.hidden && !!b.offsetParent, text: b?.innerText || '', gone: window.partcraft.part.features.filter((f) => f.type === 'extrude').length }; });
await shot('3-repick');
ok(listed.gone === 1 && listed.shown && /References to re-pick/.test(listed.text) && /Lost edge/.test(listed.text), 'listed under the tree: ' + listed.text.replace(/\n/g, ' / '));
await closeDialogs();
const cand = page.locator('[data-repick-cand]').first();
const words = await cand.innerText();
const topName = await page.evaluate(() => window.partcraft.part.features.find((f) => f.type === 'extrude').name + '.end');
ok(words.includes(topName), 'the first choice is an edge of the top face: ' + words);
await cand.hover(); await wait(300);
await cand.click(); await built();
s = await state();
const hidden = await page.evaluate(() => document.querySelector('[data-repick]').hidden);
ok(s.status === 'ok' && hidden && s.blend.length === 1, 'chosen: the fillet builds and the list is gone ' + JSON.stringify(s));
await shot('3-after');

console.log('== 2. a joined boss: the fillet on the seam');
await openPart('boss');
ref = null;
for (const a of [-90, -45, -135, 0, 180]) { ref = await clickEdge([50 + 12 * Math.cos(a * Math.PI / 180), 30 + 12 * Math.sin(a * Math.PI / 180), 10]); if (ref) break; }
ok(!!ref, 'clicked the seam edge: ' + JSON.stringify(ref));
await tool('chamfer');
s = await state();
ok(s.type === 'chamfer' && s.status === 'ok' && s.blend.length >= 1, 'chamfer on the seam: ' + JSON.stringify(s));
for (const r of [6, 20]) {
  await redraw({ r });
  s = await state();
  ok(s.status === 'ok' && s.blend.length >= 1, `boss radius ${r}: the chamfer follows ${s.msg}`);
}
await page.evaluate(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await wait(500);
await shot('2-boss');

const bad = problems.filter((p) => !/status of 429/.test(p));   // the site's rate limit on repeated test loads is not the app
ok(!bad.length, 'no console errors ' + bad.join(' | ').slice(0, 600));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
