#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-components.mjs — 0.16 MW.933 in /lab/partcraft: Parameters tab, Script, Open script with components.
 * Four standoffs in two heights are four folded steps; one instance's height is changed in Properties and only it changes;
 * a component that uses another, placed and turned, survives save and reopen and "Save as script"; a library file opens
 * with its script; no console errors.
 *   tools/gpu-remote/run.sh --session mw933 --lab -- tools/partcraft-test/browser-script-components.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const STANDOFF = `component Standoff(height = 10 in 2..80, bore = 3.4)
sketch Ring
  on top
  point c 0, 0
  circle outer c 4
  circle inner c bore / 2
extrude Body
  sketch Ring
  depth = height
end
`;
const FOUR = `pcscript 1
${STANDOFF}use Standoff(height = 8) at (0, 0, 0)
use Standoff(height = 8) at (30, 0, 0)
use Standoff(height = 16) at (0, 0, 30)
use Standoff(height = 16) at (30, 0, 30)
`;
const NESTED = `pcscript 1
param gap = 30
${STANDOFF}component Pair(spread = 20, height = 6)
use Standoff(height = height) at (0, 0, 0)
use Standoff(height = height * 2) at (spread, 0, 0)
end
use Pair(spread = gap) at (0, 0, 25)
use Standoff(height = 20) at (0, 0, -30) turned (0, 0, 90) as Lying
`;

export async function run(h) {
  const { page, ok, pc, built, shot, OUT } = h;
  const settle = async () => { await built(); await page.waitForTimeout(300); };
  const openFiles = async (files) => {
    const paths = Object.entries(files).map(([name, text]) => { const p = path.join(OUT, name); fs.writeFileSync(p, text); return p; });
    await page.click('#pc-tab-params');
    await page.setInputFiles('[data-script-file]', paths);
    await page.waitForTimeout(600);
    for (const b of await page.$$('dialog[open] .pc-btn.is-primary')) await b.click();
    await settle();
  };
  /** What the part holds and what did not build. */
  const state = () => pc(() => {
    const { part, regen } = window.partcraft;
    return {
      names: part.features.map((f) => f.name),
      depths: part.features.filter((f) => f.type === 'extrude').map((f) => f.depth),
      folders: (part.folders || []).map((f) => ({ name: f.name, open: f.open, comp: f.use?.comp })),
      bad: [...regen.results.values()].filter((r) => r.status !== 'ok').map((r) => r.message || r.status),
    };
  });
  /** All triangles of the STL the app would export: [[a, b, c]]. */
  const triangles = () => pc(async () => {
    const b = window.partcraft.exportBytes('stl');
    const u = new Uint8Array(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : await new Blob([b]).arrayBuffer());
    const d = new DataView(u.buffer);
    const out = [];
    for (let i = 0, n = d.getUint32(80, true); i < n; i++) out.push([0, 1, 2].map((k) => [0, 1, 2].map((a) => d.getFloat32(84 + i * 50 + 12 + k * 12 + a * 4, true))));
    return out;
  });
  /** Extent of the vertices inside a filter, per axis, and the whole volume. (The export is Z up: y here is -z of the part.) */
  const extent = (tris, keep) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) for (const p of t) if (keep(p)) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
    return { lo, hi };
  };
  const volume = (tris) => tris.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
  const RING = Math.PI * (16 - 1.7 * 1.7);

  // ---- 1: four standoffs in two heights
  await openFiles({ 'four.pcscript': FOUR });
  let s = await state();
  ok(s.folders.length === 4 && s.folders.every((f) => f.comp === 'Standoff' && !f.open) && s.depths.join() === '8,8,16,16', 'four uses: four folded steps, two heights: ' + s.folders.map((f) => f.name).join() + ' ' + s.depths.join());
  ok(!s.bad.length, 'every step builds' + s.bad.join('; '));
  await page.click('#pc-tab-history').catch(() => {});
  ok(await page.locator('.pc-node.pc-folder[data-folder]').count() === 4, 'the history shows four folder rows');
  const v1 = volume(await triangles());
  ok(h.nearRel(v1, RING * 48, 0.01), `volume ${v1.toFixed(1)} mm³ is four rings, 48 mm of height in all (${(RING * 48).toFixed(1)})`);
  await shot('components-1-four');
  await page.click('.pc-node.pc-folder[data-folder="d2"]'); await page.waitForTimeout(400);
  if (!await page.locator('[data-comp-input="height"]').isVisible()) await page.locator(':is(button, [role="tab"]):visible').filter({ hasText: /^\s*Properties\s*$/ }).first().click();   // the layout may keep Properties behind its own tab
  await page.waitForTimeout(400);
  const block = await page.locator('[data-comp-block="Standoff2"]').count();
  ok(block === 1 && await page.inputValue('[data-comp-input="height"]') === '8', 'clicking the second folder: Properties shows its inputs, height 8');
  await page.fill('[data-comp-input="height"]', '30'); await page.press('[data-comp-input="height"]', 'Tab'); await settle();
  s = await state();
  ok(s.depths.join() === '8,30,16,16' && !s.bad.length, 'only the second instance changed: ' + s.depths.join());
  const v2 = volume(await triangles());
  ok(h.nearRel(v2 - v1, RING * 22, 0.01), `the volume grew by ${(v2 - v1).toFixed(1)} mm³, 22 mm of one ring`);
  await shot('components-2-edited');
  await page.fill('[data-comp-input="height"]', '300'); await page.press('[data-comp-input="height"]', 'Tab'); await settle();
  const said = await h.statusText();
  ok((await state()).depths.join() === '8,30,16,16' && /300/.test(said), 'outside the range: refused and said: ' + said);
  await pc(() => window.partcraft.undoRedo(true)); await settle();

  // ---- 2: a component that uses another; placed, turned; save, reopen, to script
  await openFiles({ 'nested.pcscript': NESTED });
  s = await state();
  ok(s.folders.map((f) => f.name).join() === 'Pair1,Lying' && s.names[0] === 'Pair1.Standoff1.Ring' && !s.bad.length, 'nested: ' + s.folders.map((f) => f.name).join() + ' · ' + s.names.join(', ') + s.bad.join('; '));
  const tri = await triangles();
  const lying = extent(tri, (p) => p[1] > 20);   // the part's z = -30 is +30 in the Z-up export
  ok(h.near(lying.lo[0], -20, 0.02) && h.near(lying.hi[0], 0, 0.02) && h.near(lying.hi[2] - lying.lo[2], 8, 0.05), `turned 90° about Z it lies along -X: x ${lying.lo[0].toFixed(2)}…${lying.hi[0].toFixed(2)}, height ${(lying.hi[2] - lying.lo[2]).toFixed(2)}`);
  const second = extent(tri, (p) => p[0] > 20);
  ok(h.near((second.lo[0] + second.hi[0]) / 2, 30, 0.02) && h.near(second.hi[2], 12, 0.02) && h.near((second.lo[1] + second.hi[1]) / 2, -25, 0.02), 'the nested standoff stands at x 30, z 25, 12 high');
  await shot('components-3-nested');
  const pick = (p) => JSON.stringify([p.features, p.folders, p.components], (k, v) => (typeof v === 'number' ? Math.round(v * 1e8) / 1e8 + 0 : k === 'vals' || k === 'seq' ? undefined : v));
  const before = await pc(() => JSON.stringify(window.partcraft.part));
  await openFiles({ 'other.pcscript': 'pcscript 1\n' });
  await pc((text) => window.partcraft.openText(text, 'nested.partcraft.json'), before);
  await page.waitForTimeout(500);
  for (const b of await page.$$('dialog[open] .pc-btn.is-primary')) await b.click();
  await settle();
  const reopened = await pc(() => window.partcraft.part);
  ok(pick(reopened) === pick(JSON.parse(before)), 'saved and opened again: the same steps, instances and components');
  await page.click('#pc-tab-params');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const to = path.join(OUT, 'back.pcscript'); await dl.saveAs(to);
  const text = fs.readFileSync(to, 'utf8');
  ok(/^component Pair\(/m.test(text) && /^use Pair\(spread = gap\) at \(0, 0, 25\)$/m.test(text) && /as Lying$/m.test(text), 'Save as script writes the components and the use lines');
  await openFiles({ 'back.pcscript': text });
  ok(pick(await pc(() => window.partcraft.part)) === pick(JSON.parse(before)), 'that script rebuilds the same part');
  await pc(() => window.partcraft.commit('gap', () => { window.partcraft.part.params.vars[0].expr = '50'; }));
  await settle();
  const moved = extent(await triangles(), (p) => p[0] > 20);
  ok(h.near((moved.lo[0] + moved.hi[0]) / 2, 50, 0.02), 'the parameter gap = 50 moves the instance that uses it');

  // ---- 3: a library file opened with its script
  await openFiles({ 'standoffs.pcscript': 'pcscript 1\n' + STANDOFF, 'uses.pcscript': 'import "standoffs.pcscript"\nuse Standoff(height = 5)\n' });
  s = await state();
  ok(s.folders.length === 1 && s.depths.join() === '5' && !s.bad.length, 'a script and the library it names, picked together');
  // ---- 4: a choice input, picked in Properties
  await openFiles({ 'pin.pcscript': 'pcscript 1\ncomponent Pin(style = round in round|square)\nsketch S\n  on top\n  point c 0, 0\n  circle k c 3\nextrude E\n  sketch S\n  depth = 4 + style\nend\nuse Pin()\n' });
  await page.click('.pc-node.pc-folder[data-folder]'); await page.waitForTimeout(400);
  if (!await page.locator('[data-comp-input="style"]').isVisible()) await page.locator(':is(button, [role="tab"]):visible').filter({ hasText: /^\s*Properties\s*$/ }).first().click();
  await page.selectOption('[data-comp-input="style"]', 'square'); await settle();
  s = await state();
  ok(s.depths.join() === '5' && !s.bad.length, 'a choice picked in Properties builds the instance again: depth ' + s.depths.join());
  await shot('components-4-choice');
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // its own start-up (not the shared harness's fixtures): nothing of the app has to be copied to the workstation
  const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-components');
  fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await quietInit(ctx);
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const h = { page, ok, problems, OUT, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    near: (a, b, tol) => Math.abs(a - b) <= tol, nearRel: (a, b, rel) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); }, statusText: () => page.textContent('[data-status]') };
  try {
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await h.built();
    console.log('machine: ' + await machine(page));
    await run(h);
  } catch (e) {
    ok(false, e.stack || String(e));
    if (problems.length) console.log('    ' + problems.join('\n    '));
    await h.shot('zz-failure').catch(() => {});
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
