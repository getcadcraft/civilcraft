#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-keep-removed.mjs — MW.680 (a cut that keeps the removed material) on the page as it ships, https://getcadcraft.com/lab/partcraft.
 * Default kernel: the tick is greyed with the reason. Exact Solids add-on on (OpenCascade off): a box, a circle on its top, the Cut
 * toolbar button, Blind 10, the tick: a hole and a cylinder body "Extrude2, removed"; depth 5 follows; untick, Undo, Redo; save and
 * open again; Combine subtract with the tick keeps the common part.
 *   tools/gpu-remote/run.sh --session mw680 --lab -- tools/partcraft-test/browser-keep-removed.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw680/shots'); fs.mkdirSync(OUT, { recursive: true });
const PI = Math.PI;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, r = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

const browser = await launch({ webgl: true });
const problems = [];

async function open(addon) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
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
  await settle();
  await page.waitForTimeout(700);
  await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close());
  return { ctx, page, pc, settle };
}
/** A box 100 x 60 x 20 and a sketch with a circle r 10 on its top. */
const boxAndCircle = async (w, extra = null) => {
  await w.pc(async (extra) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Keep'), a = S.newSketch(); S.addRect(a, [0, 0], [100, 60]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const pl = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'front' }], d: 20 });
    const c = S.newSketch(); S.addCircle(c, [50, 30], 10);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'ref', feature: pl.id }, sketch: c });
    if (extra) P.addFeature(part, 'extrude', { sketch: s2.id, op: 'cut', depth: 10, keepRemoved: true });
    window.partcraft.openText(P.toJSON(part), 'Keep.partcraft.json');
  }, extra);
  await w.settle();
  await w.pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await w.page.waitForTimeout(300);
};
const bodies = (w) => w.pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume, colour: b.colour || null, box: [...b.bbox.min, ...b.bbox.max] })));
const volume = (w) => w.pc(() => window.partcraft.regen.stats?.volume ?? null);
const feature = (w, i = -1) => w.pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.at(i))), i);
const why = (w) => w.pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok' || r.warning).map(([k, r]) => k + ': ' + r.status + ' ' + (r.message || r.warning || '')).join('; '));
const tickBox = (w) => w.page.locator('[data-props] input[data-keep-removed], [data-props] [data-keep-removed] input[type="checkbox"]').first();
const noteText = (w) => w.pc(() => document.querySelector('[data-props] [data-keep-removed-note]')?.textContent || '');
const shot = async (w, n) => { await w.page.waitForTimeout(250); await w.page.screenshot({ path: path.join(OUT, n + '.png') }); };
const select = async (w, id) => { await w.pc((id) => window.partcraft.selectFeature(id), id); await w.page.waitForTimeout(150); };

try {
  console.log('\n== default kernel (Exact Solids off)');
  {
    const w = await open(false);
    await boxAndCircle(w, true);
    const f = await feature(w);
    await select(w, f.id);
    const r = await w.pc((id) => window.partcraft.regen.results.get(id), f.id);
    ok(r.status === 'ok' && /Exact Solids/.test(r.warning || ''), `a part with the tick: the cut is made and says why the piece is not kept (${r.warning})`);
    ok(near(await volume(w), 120000 - 1000 * PI, 2e-3), `hole cut, ${await volume(w)}`);
    ok(await tickBox(w).isChecked() && !(await tickBox(w).isDisabled()), 'the tick is on and can be taken off');
    await tickBox(w).click(); await w.settle();
    ok((await feature(w)).keepRemoved === undefined && await tickBox(w).isDisabled() && /Exact Solids/.test(await noteText(w)), `unticked: greyed, "${await noteText(w)}"`);
    await shot(w, 'mesh-kernel');
    await w.ctx.close();
  }

  console.log('\n== Exact Solids: Extrude cut with the tick, by clicks');
  const w = await open(true);
  await boxAndCircle(w);
  const sketch = await feature(w);
  await select(w, sketch.id);
  await w.page.click('.pc-tools [data-cmd="cut-extrude"]'); await w.settle();
  let f = await feature(w);
  ok(f.type === 'extrude' && f.op === 'cut' && f.sketch === sketch.id, `Cut button: ${f.name} on the circle's sketch (${f.end})`);
  await select(w, f.id);
  await w.page.locator('[data-props] select', { has: w.page.locator('option[value="through"]') }).first().selectOption('blind'); await w.settle();
  const depth = w.page.locator(`[data-props] input[data-param-key="${f.id}.depth"]`).first();
  await depth.fill('10'); await depth.press('Enter'); await w.settle();
  ok((await bodies(w)).length === 1 && near(await volume(w), 120000 - 1000 * PI), `plain cut: one body, ${await volume(w)}`);
  ok(await tickBox(w).isVisible() && !(await tickBox(w).isDisabled()), 'Keep the removed material is offered on the cut');
  await tickBox(w).click(); await w.settle();
  let bs = await bodies(w);
  const krn = await w.pc(() => window.partcraft.regen.krn);
  ok(krn && !krn.fallback && krn.method === 'exact', `built on Exact Solids, exact (${JSON.stringify({ e: krn?.engine, m: krn?.method })}; ${await why(w)})`);
  const kept = bs.find((b) => b.id === f.id), box = bs.find((b) => b.id !== f.id);
  ok(bs.length === 2 && near(kept?.volume, 1000 * PI) && near(box?.volume, 120000 - 1000 * PI), `two bodies: the box ${box?.volume} and the cylinder ${kept?.volume} (1000 pi)`);
  ok(!!kept?.colour && !box?.colour && kept.box.every((v, i) => Math.abs(v - [40, 20, 10, 60, 40, 20][i]) < 1e-6), `the cylinder has its own colour ${kept?.colour}, where it was cut`);
  const listed = await w.pc(() => document.body.innerText);
  const name = `${f.name}, removed`;
  await w.pc(() => window.partcraft.selectFeature(null)); await w.page.waitForTimeout(250);
  const names = await w.pc(() => [...document.querySelectorAll('input')].map((i) => i.value + '|' + i.placeholder).join(' ~ ') + ' ~ ' + document.body.innerText);
  ok(names.includes(name) || listed.includes(name), `the Bodies list calls it "${name}"`);
  ok(await w.pc((c) => !!document.querySelector(`[data-body-colour][data-colour="${c}"]`), kept?.colour), 'its colour swatch is in the list');
  await shot(w, 'kept-10');
  await select(w, f.id);
  ok(/counts in volume/.test(await noteText(w)), `the side effect is said: "${await noteText(w)}"`);
  await depth.fill('5'); await depth.press('Enter'); await w.settle();
  bs = await bodies(w);
  ok(near(bs.find((b) => b.id === f.id)?.volume, 500 * PI), `depth 5: the kept body follows, ${bs.find((b) => b.id === f.id)?.volume} (500 pi)`);
  // look into the hole from above, the box see-through, to show the piece
  await shot(w, 'kept-5');
  await tickBox(w).click(); await w.settle();
  ok((await bodies(w)).length === 1 && (await feature(w)).keepRemoved === undefined, 'untick: the kept body goes away');
  await w.page.click('.pc-tools [data-cmd="undo"]'); await w.settle();
  ok((await bodies(w)).length === 2, 'Undo: it is back');
  await w.page.click('.pc-tools [data-cmd="redo"]'); await w.settle();
  ok((await bodies(w)).length === 1, 'Redo: gone again');
  await w.page.click('.pc-tools [data-cmd="undo"]'); await w.settle();
  // save and open again
  const text = await w.pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await w.pc((t) => window.partcraft.openText(t, 'Again.partcraft.json'), text); await w.settle();
  bs = await bodies(w);
  ok(JSON.parse(text).version === 73 && bs.length === 2 && near(bs.find((b) => b.id === f.id)?.volume, 500 * PI), `saved as version ${JSON.parse(text).version} and opened again with the kept body`);

  console.log('\n== Exact Solids: Combine subtract with the tick');
  await w.pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Two'), a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const A = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addRect(b, [60, 10], [140, 40]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    const B = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: 'new' });
    P.addFeature(part, 'combine', { op: 'cut', target: A.id, tools: [B.id] });
    window.partcraft.openText(P.toJSON(part), 'Two.partcraft.json');
  });
  await w.settle();
  await w.pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const c = await feature(w);
  await select(w, c.id);
  ok((await bodies(w)).length === 1 && near(await volume(w), 76000), `Combine cut: one body, ${await volume(w)}`);
  await tickBox(w).click(); await w.settle();
  bs = await bodies(w);
  ok(bs.length === 2 && near(bs.find((b) => b.id === c.id)?.volume, 24000) && near(bs.find((b) => b.id !== c.id)?.volume, 76000), `tick: the common part 24000 is a body (${bs.map((b) => b.volume).join(', ')}; ${await why(w)})`);
  await shot(w, 'combine-kept');

  const bad = problems.filter((p) => !/status of 429/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
  console.log('machine: ' + await machine(await browser.newPage()));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e && e.stack ? e.stack : e));
  console.log(problems.join('\n'));
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
