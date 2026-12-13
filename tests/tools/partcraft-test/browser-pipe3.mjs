#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pipe3.mjs — 0.15 MW.616: Pipe along a path in space, a ring pipe round a circle, and a pipe along picked model edges, in
 * https://getcadcraft.com/lab/partcraft (headless Chromium, Exact Solids from the status bar, no OpenCascade oracle).
 *   PC_EXACT=0 node tools/partcraft-test/browser-pipe3.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const DEV = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/')).href;
await import('./fixtures.mjs');
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL(DEV + 'lang/en.json'), 'utf8')) });
const SPL = await import(DEV + 'sketch-spline.js');

if (process.env.PC_EXACT !== '0') throw new Error('Run with PC_EXACT=0: this check is of Exact Solids WITHOUT the OpenCascade oracle.');
const h = await startHarness({ ...cliArgs(), exact: false });
const { page, ok, pc, built, shot, nearRel } = h;
const PI = Math.PI;
const menu = async (cmd) => { await page.click('[data-features-menu] > summary'); await page.click(`[data-features-menu] [data-cmd="${cmd}"]`); await built(); await page.waitForTimeout(250); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const last = () => pc(() => { const f = window.partcraft.part.features.at(-1), r = window.partcraft.regen.results.get(f.id); return { f: JSON.parse(JSON.stringify(f)), status: r?.status, message: r?.message || '', pipe: r?.pipe || null, fallback: window.partcraft.regen.krn?.fallback || null }; });
const type = async (key, value) => { const box = page.locator(`input[data-pipe="${key}"]:visible`).first(); await box.fill(String(value)); await box.press('Enter'); await built(); await page.waitForTimeout(300); };
const text = (sel) => page.locator(`${sel}:visible`).first().textContent({ timeout: 5000 });
const open = async (build, arg) => { await pc((t) => window.partcraft.openText(t, 'Pipe3.partcraft.json'), await pc(build, arg)); await built(); };
const tick = async (name) => { await page.locator('label.pc-check:visible', { hasText: new RegExp('^\\s*' + name + '\\s*$') }).locator('input').click(); await built(); await page.waitForTimeout(300); };
const sketches = (list) => [(list) => {   // list: [[plane, 'draw source']]
  const { P, S } = window.partcraft, part = P.newPart('Pipe3');
  for (const [plane, src] of list) { const sk = S.newSketch(); new Function('sk', 'S', 'return (' + src + ')(sk, S)')(sk, S); P.addFeature(part, 'sketch', { plane, sketch: sk }); }
  return JSON.stringify(part);
}, list];

try {
  console.log('\n== Exact Solids on');
  await page.click('[data-kernel]');
  await page.getByRole('menuitem', { name: /Exact Solids/ }).or(page.locator('button, a, li', { hasText: /^\s*Exact Solids\s*$/ })).first().click();
  await page.waitForFunction(() => !!window.ccExactSolids && window.partcraft.regen.krn, null, { timeout: 90000 });

  console.log('\n== 1. a circle: a ring pipe');
  await open(...sketches([[{ kind: 'base', name: 'front' }, '(sk, S) => S.addCircle(sk, [0, 0], 50)']]));
  await menu('pipe');
  await type('d', 10);
  let r = await last();
  ok(r.f.type === 'pipe' && r.status === 'ok' && !r.fallback && r.pipe?.closed === true, `Pipe on a circle sketch builds (${r.status} ${r.message})`);
  ok(nearRel(await vol(), 2 * PI * 50 * PI * 25, 1e-6), `ring volume ${await vol()} (2π · 50 · π · 25 = ${2 * PI * 50 * PI * 25})`);
  ok(await page.locator('[data-pipe-ring]:visible').count() === 1, `the panel says: "${await text('[data-pipe-ring]')}"`);
  await pc(() => { window.partcraft.view.view('front'); window.partcraft.view.fit(); });
  await shot('pipe3-ring');
  await type('wall', 1);
  r = await last();
  ok(r.status === 'ok' && nearRel(await vol(), 2 * PI * 50 * PI * (25 - 16), 1e-6), `hollow ring volume ${await vol()} (${2 * PI * 50 * PI * 9})`);

  console.log('\n== 2. a path in space: three sketches on three planes');
  await open(...sketches([
    [{ kind: 'base', name: 'front' }, '(sk, S) => S.addLine(sk, [0, 0], [100, 0])'],
    [{ kind: 'base', name: 'top' }, '(sk, S) => S.addLine(sk, [100, 0], [100, 80])'],
    [{ kind: 'fixed', n: [1, 0, 0], o: [100, 0, 0] }, '(sk, S) => S.addLine(sk, [80, 0], [80, 60])'],
  ]));
  const names = await pc(() => window.partcraft.part.features.filter((f) => f.type === 'sketch').map((f) => f.name));
  await menu('pipe');
  r = await last();
  ok(r.f.path.length === 1 && r.status === 'ok', `Pipe starts on the last sketch alone (${names.at(-1)})`);
  await tick(names[0]); await tick(names[1]);
  r = await last();
  ok(r.f.path.length === 3, `the two other sketches are ticked into the path (${r.f.path.length} items)`);
  await type('bend', 20);
  r = await last();
  const L3 = 160 + 20 * PI;
  ok(r.status === 'ok' && !r.fallback && nearRel(r.pipe.length, L3, 1e-12) && r.pipe.bends.length === 2, `center line ${r.pipe?.length} (160 + 20π = ${L3}), ${r.pipe?.bends.length} bends ${r.message}`);
  ok(nearRel(await vol(), PI * 25 * L3, 1e-6), `volume ${await vol()} (${PI * 25 * L3})`);
  ok(/90°, 90°/.test(await text('[data-pipe-bends]')), `panel bends: "${await text('[data-pipe-bends]')}"`);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await shot('pipe3-space');
  await type('bend', 0);
  r = await last();
  ok(r.status === 'error' && /bend radius/.test(r.message), `bend radius 0 in space is refused: ${r.message}`);
  await type('bend', 45);
  r = await last();
  ok(r.status === 'error' && /does not fit/.test(r.message), `bend radius 45 does not fit: ${r.message}`);
  await type('bend', 20);
  await pc(() => window.partcraft.undo?.());
  await built();

  console.log('\n== 3. a spline');
  await open(...sketches([[{ kind: 'base', name: 'front' }, '(sk, S) => S.addSpline(sk, [[0, 0], [40, 30], [90, 40], [140, 10], [180, 60]])']]));
  await menu('pipe');
  r = await last();
  const Lsp = SPL.arcLength(SPL.interpFit([[0, 0], [40, 30], [90, 40], [140, 10], [180, 60]], {}));
  ok(r.status === 'ok' && !r.fallback && nearRel(r.pipe.length, Lsp, 1e-10), `Pipe along a spline: ${r.status} ${r.message}, center line ${r.pipe?.length}`);
  ok(!Lsp || nearRel(await vol(), PI * 25 * Lsp, 1e-7), `volume ${await vol()} (π · 5² · ${Lsp})`);

  console.log('\n== 4. picked model edges');
  await open(() => {
    const { P, S } = window.partcraft, part = P.newPart('Block'), sk = S.newSketch();
    S.addRect(sk, [0, 0], [40, 30]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20, end: 'blind' });
    return JSON.stringify(part);
  });
  await menu('pipe');
  await tick('Sketch1');   // the sketch the menu chose comes out of the path
  r = await last();
  ok(r.f.path.length === 0, 'the sketch is unticked: the path is empty');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.locator('select:visible').filter({ has: page.locator('option[value="new"]') }).first().selectOption('new'); await built();
  await type('d', 0.5); await type('bend', 1);   // a thin tube, a body of its own, along the first edge picked leaves the others free to click
  await page.click('[data-slot="path"]');
  const rim = await pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(e.a[2] - 20) < 1e-6 && Math.abs(e.b[2] - 20) < 1e-6 && Math.hypot(...e.a.map((v, k) => v - e.b[k])) > 20).map((e) => ({ a: e.a, b: e.b })));
  ok(rim.length === 4, `the block has ${rim.length} rim edges on the front face`);
  const ptOf = (w) => pc((w) => { const v = window.partcraft.view, T = window.partcraft.host.THREE, rc = v.canvas.getBoundingClientRect(), q = new T.Vector3(...w).project(v.camera); return { x: rc.left + (q.x + 1) / 2 * rc.width, y: rc.top + (1 - q.y) / 2 * rc.height }; }, w);
  let clicked = 0;
  for (const e of rim) {
    for (const f of [0.5, 0.35, 0.65, 0.25, 0.75]) {
      const q = await ptOf(e.a.map((v, k) => v * (1 - f) + e.b[k] * f));
      const hit = await pc(({ q, a, b }) => { const x = window.partcraft.view.pickAt(q.x, q.y); const ed = x && x.kind === 'edge' ? window.partcraft.regen.edges[x.edge] : null; const on = (p) => { const d = b.map((v, k) => v - a[k]), L2 = d.reduce((t, v) => t + v * v, 0), u = Math.max(0, Math.min(1, p.reduce((t, v, k) => t + (v - a[k]) * d[k], 0) / L2)); return Math.hypot(...p.map((v, k) => v - a[k] - u * d[k])) < 0.8; }; return ed && ed.type === 'line' && on(ed.a) && on(ed.b) && Math.hypot(...ed.a.map((v, k) => v - ed.b[k])) > 15 ? x.edge : -1; }, { q, a: e.a, b: e.b });
      if (process.env.DBG && hit < 0) console.log('    DBG miss', JSON.stringify(e.a), JSON.stringify(e.b), f, JSON.stringify(q), JSON.stringify(await pc((q) => { const x = window.partcraft.view.pickAt(q.x, q.y); return x ? { ...x, e: x.kind === 'edge' ? window.partcraft.regen.edges[x.edge] && { t: window.partcraft.regen.edges[x.edge].type, a: window.partcraft.regen.edges[x.edge].a, b: window.partcraft.regen.edges[x.edge].b } : undefined } : null; }, q)).slice(0, 300));
      if (hit < 0) continue;
      await page.mouse.click(q.x, q.y); await page.waitForTimeout(500); await built(); clicked++; if (process.env.DBG) console.log('    DBG after click', clicked, await pc(() => [window.partcraft.host?.bodies?.slot ?? null, document.querySelector('[data-status]')?.textContent, document.querySelectorAll('[data-slot="path"]').length]), (await last()).message); break;
    }
  }
  r = await last();
  ok(clicked === 4 && r.f.path.length === 4 && r.f.path.every((x) => x.edge), `four edges clicked into the path (${clicked} clicks, ${r.f.path.length} items)`);
  ok((await page.locator('ul.pc-list li:visible').count()) === 4, 'the panel lists the four edges');
  await type('d', 4); await type('bend', 6);
    r = await last();
  const Lr = 92 + 12 * PI;
  ok(r.status === 'ok' && !r.fallback && nearRel(r.pipe.length, Lr, 1e-12) && r.pipe.closed, `ring along the rim: center line ${r.pipe?.length} (92 + 12π = ${Lr}) ${r.message}`);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await shot('pipe3-edges');

  console.log('\n== 5. save and reopen');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), saved); await built();
  r = await last();
  ok(r.f.type === 'pipe' && r.f.path.length === 4 && r.status === 'ok' && nearRel(r.pipe.length, Lr, 1e-12), 'the saved part reopens with the same pipe');
  const real = h.problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
