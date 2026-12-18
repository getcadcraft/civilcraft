#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tmp/mw951/browser-samples
/**
 * browser-mw951-tree.mjs — the imported history of an opened .sldprt, in the real /lab/partcraft page.
 * 1 three real parts of three format versions: the history lists the names the Open report listed; the extrude sketches are on
 * the right planes at the right size. 2 Copy a read sketch, paste it into a new sketch, extrude it; Use in a new sketch.
 *   tools/gpu-remote/run.sh --session mw951 --lab -- tools/partcraft-test/browser-mw951-tree.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, remote } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SAMPLES = path.join(REPO, 'tmp/mw951/browser-samples');
const SHOTS = path.join(REPO, remote ? 'tmp/shots' : 'tmp/mw951/shots');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };

const browser = await launch({});
let ctx;
const problems = [];
let page;
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const built = () => page.waitForFunction(() => window.partcraft && !window.partcraft.inflight, null, { timeout: 90000 }).catch(() => {});

async function fresh() {
  if (ctx) { await ctx.close(); await new Promise((r) => setTimeout(r, 8000)); }
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { for (const [k, v] of [['cc-newhere', 'skipped'], ['cc-fit', 'never'], ['cc-tours', 'off']]) localStorage.setItem(k, v); } catch { /* none */ } });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.partcraft, null, { timeout: 90000 });
  await built();
}

/** Opens a sample through the file input; returns the names the report's feature list shows. */
async function open(file) {
  await fresh();
  await page.setInputFiles('[data-file]', path.join(SAMPLES, file + '.sldprt'));
  await page.waitForSelector('dialog [data-sw-report]', { timeout: 150000 });
  const listed = await page.$$eval('dialog [data-sw="features"] li', (l) => l.map((x) => x.textContent.replace(/ \([^()]*\)(: .*)?$/, '')));
  const sketches = await page.$$eval('dialog [data-sw="sketches"] li', (l) => l.map((x) => x.textContent));
  await shot(file + '-report');
  await page.click('dialog.pc-dialog button[data-key="open"]');
  await page.waitForTimeout(800);
  if (await page.locator('button[data-key="discard"]').count()) await page.click('button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.imported, null, { timeout: 90000 });
  await built(); await page.waitForTimeout(800);
  if (await page.locator('dialog.pc-dialog[open] button[data-key="cancel"]').count()) await page.click('dialog.pc-dialog button[data-key="cancel"]');
  return { listed, sketches };
}

const treeNames = () => page.$$eval('.pc-node[data-imported] .pc-node-name', (l) => l.map((x) => x.textContent));
/** The selected imported sketch: its curves in model coordinates, as the page draws them. */
const picked = (name) => page.evaluate((n) => {
  const w = window.partcraft, h = w.part.imported, sk = h.sketches.find((s) => s.name === n);
  if (!sk) return null;
  const pts = Object.fromEntries(sk.sketch.entities.filter((e) => e.type === 'point').map((e) => [e.id, [e.x, e.y]]));
  const solid = sk.sketch.entities.filter((e) => e.type !== 'point' && !e.construction);
  const xs = [], ys = [];
  for (const e of solid) {
    if (e.type === 'line') for (const p of [e.p1, e.p2]) { xs.push(pts[p][0]); ys.push(pts[p][1]); }
    if (e.type === 'circle') { xs.push(pts[e.c][0] - e.r, pts[e.c][0] + e.r); ys.push(pts[e.c][1] - e.r, pts[e.c][1] + e.r); }
    if (e.type === 'arc') {   // along the arc, counter-clockwise from its start
      const [cx, cy] = pts[e.c], r = Math.hypot(pts[e.s][0] - cx, pts[e.s][1] - cy);
      const a0 = Math.atan2(pts[e.s][1] - cy, pts[e.s][0] - cx);
      let sweep = Math.atan2(pts[e.e][1] - cy, pts[e.e][0] - cx) - a0;
      if (sweep <= 1e-9) sweep += 2 * Math.PI;
      for (let i = 0; i <= 360; i++) { xs.push(cx + r * Math.cos(a0 + sweep * i / 360)); ys.push(cy + r * Math.sin(a0 + sweep * i / 360)); }
    }
  }
  return { plane: sk.plane, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), radii: solid.filter((e) => e.type === 'circle').map((e) => e.r).sort((a, b) => a - b), body: w.regen.stats?.bbox };
}, name);
const clickStep = async (name) => { await page.click(`.pc-node[data-imported]:has(.pc-node-name:text-is("${name}"))`); await page.waitForTimeout(500); };
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;

try {
  for (const [file, label] of [['endplate-11000', 'format 11000'], ['pulley-plate-8000', 'format 8000'], ['lower-block-16000', 'format 16000']]) {
    console.log(`== ${file} (${label})`);
    const { listed, sketches } = await open(file);
    const names = await treeNames();
    ok(listed.length > 0 && names.join('|') === listed.join('|'), 'the history lists the same step names as the Open report', `${names.join(', ')} / ${listed.join(', ')}`);
    ok(/Sketches read: \d+ of \d+/.test(sketches[0] || ''), 'the report counts the sketches: ' + sketches.join(' | '));
    const readName = await page.evaluate(() => window.partcraft.part.imported.sketches[0].name);
    await clickStep(readName);
    const panel = await page.textContent('[data-props], .pc-props').catch(() => '');
    ok(await page.locator('[data-imported-use]').count() === 1 && await page.locator('[data-imported-copy]').count() === 1, `${readName}: the panel offers Use in a new sketch and Copy`, panel.slice(0, 120));
    await shot(file + '-sketch');
    const s = await picked(readName);
    console.log('       ' + JSON.stringify(s));
    if (file === 'endplate-11000') ok(s.plane.kind === 'base' && s.plane.name === 'front' && near(s.w, 20) && near(s.h, 40) && s.radii.length === 2 && near(s.radii[0], 2.5), 'the plate outline is 20 x 40 on the Front plane with two 5 mm holes (the body is 20 x 40)');
    if (file === 'pulley-plate-8000') ok(s.plane.kind === 'base' && near(s.w, 67) && near(s.h, 39.5) && near(s.radii[0], 2.55), 'the pulley plate sketch is 67 x 39.5 with 5.1 mm holes, as its D1, D2 and D5 say');
    if (file === 'lower-block-16000') ok(s.plane.kind === 'base' && near(s.w, 25) && near(s.h, 50), `the half ring (${s.w.toFixed(2)} x ${s.h.toFixed(2)}) is 25 x 50 on its plane (the file's diameter 34 inside 50 across)`);
  }

  console.log('== Copy a read sketch into a new sketch and extrude it');
  await open('washer-11000');
  await clickStep('Sketch1');
  const w = await picked('Sketch1');
  ok(w.radii.length === 2 && near(w.radii[0], 5.55) && near(w.radii[1], 7.85), 'the washer sketch: radii 5.55 and 7.85 (15.7 across, 2.3 wide)');
  await page.click('[data-imported-copy]');
  await page.click('.pc-node[data-plane="front"]');
  await page.evaluate(() => { window.partcraft.run('sketch'); });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch', null, { timeout: 30000 });
  await page.evaluate(() => { window.partcraft.run('paste-in-place'); });
  await page.waitForTimeout(600);
  const got = await page.evaluate(() => window.partcraft.part.features.at(-1).sketch.entities.filter((e) => e.type === 'circle').map((e) => e.r).sort((a, b) => a - b));
  ok(got.length === 2 && near(got[0], 5.55) && near(got[1], 7.85), 'the copied curves paste into the new sketch: radii ' + got.join(', '));
  await shot('washer-pasted');
  await page.evaluate(() => { window.partcraft.run('exit-sketch'); });
  await built(); await page.waitForTimeout(600);
  await page.evaluate(() => { window.partcraft.run('extrude'); });
  await built(); await page.waitForTimeout(800);
  const depth = page.locator('[data-param-key$=".depth"]').first();
  if (await depth.count()) { await depth.fill('5'); await depth.press('Enter'); await built(); await page.waitForTimeout(800); }
  let r = await page.evaluate(() => { const c = window.partcraft; return { types: c.part.features.map((f) => f.type), depth: c.part.features.at(-1).depth, volume: c.regen.stats?.volume, bad: [...c.regen.results.values()].filter((x) => x.status !== 'ok').length }; });
  const ring = Math.PI * (7.85 ** 2 - 5.55 ** 2);
  ok(r.types.join() === 'import,sketch,extrude' && r.bad === 0 && near(r.volume, ring * r.depth, ring * r.depth * 0.02), `the extrude builds: ${r.volume?.toFixed(1)} mm3 of ${(ring * r.depth).toFixed(1)} at depth ${r.depth}`, JSON.stringify(r));
  await shot('washer-extruded');

  console.log('== A cut sketch with splines (format 19000)');
  const rack = await open('rack-pinion-19000');
  ok((await treeNames()).join('|') === rack.listed.join('|'), 'the history lists the same step names as the Open report');
  ok(rack.sketches.some((t) => /Sketch2: lines 3, circles 0, arcs 0, splines 3\./.test(t)), 'the report counts its splines: ' + rack.sketches.join(' | '));
  await clickStep('Sketch2');
  await shot('rack-sketch');
  await page.click('[data-imported-use]');
  await built(); await page.waitForTimeout(800);
  await page.evaluate(() => { window.partcraft.run('extrude'); });
  await built(); await page.waitForTimeout(1500);
  const g = await page.evaluate(() => { const c = window.partcraft, f = c.part.features.at(-1); return { type: f.type, status: c.regen.results.get(f.id)?.status, splines: c.part.features.at(-2).sketch?.entities.filter((e) => e.type === 'spline').length }; });
  ok(g.type === 'extrude' && g.status === 'ok' && g.splines === 3, 'the sketch with 3 splines is used and extruded', JSON.stringify(g));
  await shot('rack-extruded');

  console.log('== Use in a new sketch, on a plane of its own');
  await open('mold-11000');
  await clickStep('Sketch2');
  const m = await picked('Sketch2');
  ok(m.plane.kind === 'fixed' && near(m.plane.o[2], -45) && m.radii.length === 8 && m.radii.every((q) => near(q, 1.5)), 'eight 3 mm holes on the face 45 mm behind the Front plane', JSON.stringify(m.plane));
  await shot('mold-sketch-face');
  await page.evaluate(() => { try { localStorage.removeItem('partcraft.clipboard'); } catch { /* none */ } });
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(500);
  const clip = await page.evaluate(() => JSON.parse(localStorage.getItem('partcraft.clipboard') || 'null'));
  ok(clip?.kind === 'sketch' && clip.sketch.entities.filter((e) => e.type === 'circle').length === 8, 'Ctrl+C copies the chosen sketch', JSON.stringify(clip)?.slice(0, 80));
  await page.click('[data-imported-use]');
  await built(); await page.waitForTimeout(800);
  const u = await page.evaluate(() => { const c = window.partcraft, f = c.part.features.at(-1); return { type: f.type, name: f.name, status: c.regen.results.get(f.id)?.status, o: c.regen.frames.get(f.id)?.o }; });
  ok(u.type === 'sketch' && u.status === 'ok' && u.name === 'Sketch2' && near(u.o[2], -45), 'Use in a new sketch makes a sketch of the part on that plane', JSON.stringify(u));
  await shot('mold-used');
  // the history travels with the part file
  const kept = await page.evaluate(async () => { const P = await import('/assets/apps/partcraft/dev/part.js').catch(() => null); if (!P) return null; const c = window.partcraft; return P.readPart(P.toJSON(c.part)).imported?.steps.length === c.part.imported.steps.length; });
  if (kept !== null) ok(kept, 'the history travels with the part file');
} catch (err) {
  fail++; console.log('  FAIL ' + (err.stack || err.message));
  if (page) await shot('failed').catch(() => {});
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 6).join(' | '));
console.log(`browser-mw951: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
