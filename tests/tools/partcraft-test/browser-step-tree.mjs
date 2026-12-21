#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-step-tree.mjs — MW.1189 on the page as it ships, https://getcadcraft.com/lab/partcraft, with the Exact Solids add-on on:
 * a STEP file written by hand (a block 40 x 30 x 20, a cylinder of radius 5 through it, their difference) is opened by Open (the file input):
 * the history shows the three steps, named from the file, the volume is 24000 - 500 pi; the cylinder's diameter is edited in Properties to 16 and
 * the hole rebuilds; Save as STEP with Solid as Shapes and combines writes the tree; the page is reloaded and that file opened again: the same three
 * steps, equal sizes and volume; a file with a half space stops in words; a part with a sketch has the second choice off, naming the step; inches.
 *   tools/gpu-remote/run.sh --session mw1189 --lab --timeout 600 -- tools/partcraft-test/browser-step-tree.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { csgStep } from './step-tree-fixture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw1189/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, r = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const problems = [];
const PI = Math.PI;

const plate = csgStep([{ name: 'Plate', root: { op: 'difference', a: { shape: 'block', name: 'Slab', x: 40, y: 30, z: 20, at: [0, 0, 0] }, b: { shape: 'cylinder', name: 'Hole', radius: 5, height: 30, at: [20, 15, -5] } } }]);
const half = csgStep([{ name: 'Cut', root: { op: 'intersection', a: { shape: 'block', x: 10, y: 10, z: 10, at: [0, 0, 0] }, b: { shape: 'halfspace' } } }]);
const inches = csgStep([{ name: 'In', root: { op: 'union', a: { shape: 'block', name: 'Bar', x: 1, y: 2, z: 3, at: [0, 0, 0] }, b: { shape: 'sphere', name: 'Ball', radius: 0.4, at: [0.5, 1, 3] } } }], { units: 'inch' });
const files = {};
for (const [k, v] of Object.entries({ plate, half, inches })) { files[k] = path.join(OUT, k + '.step'); fs.writeFileSync(files[k], v); }

const browser = await launch({ webgl: true });
const newContext = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel');
      const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}');
      p.off = { ...(p.off || {}), print3d: 'user' }; p.on = { ...(p.on || {}), 'exact-solids': true }; delete p.on.print3d;
      localStorage.setItem(k, JSON.stringify(p));
    } catch { /* no storage */ }
  });
  return ctx;
};
let ctx = await newContext();
const page = await ctx.newPage();
page.on('response', (r) => { if (r.status() === 429) console.log('  note 429 ' + new URL(r.url()).pathname); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(400); await pc(() => window.partcraft.built()); };
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const startPage = async () => {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle(); await page.waitForTimeout(700);
  await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close());
};
const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ id: f.id, type: f.type, name: f.name, kind: f.kind, op: f.op, d: f.diameter, L: f.length, W: f.width, H: f.height, target: f.target, tools: f.tools })));
const rows = () => page.$$eval('.pc-tree .pc-node[data-id]', (b) => b.map((x) => x.querySelector('.pc-node-name')?.textContent.trim()));
const vol = () => pc(() => window.partcraft.regen.stats?.volume);
const status = () => page.textContent('[data-status]');
const download = async (act) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), act()]); const file = path.join(OUT, d.suggestedFilename()); await d.saveAs(file); return { name: d.suggestedFilename(), text: fs.readFileSync(file, 'utf8') }; };

try {
  await startPage();
  console.log('\n== goal 1: open the file; the three steps');
  await page.setInputFiles('[data-file]', files.plate);
  await page.waitForFunction(() => window.partcraft.part.features.length === 3, null, { timeout: 60000 });
  await settle();
  let fs3 = await feats();
  ok(fs3.map((f) => f.type + ':' + (f.kind || f.op)).join() === 'shape:box,shape:cylinder,combine:cut', 'the history has Shape (box), Shape (cylinder), Combine (cut): ' + fs3.map((f) => f.type + ':' + (f.kind || f.op)).join());
  const rws = await rows();
  console.log('    history rows: ' + JSON.stringify(rws));
  ok(rws.some((r) => /Slab/.test(r)) && rws.some((r) => /Hole/.test(r)), 'the steps carry the names the file gives: ' + rws.join(' | '));
  ok(near(await vol(), 24000 - 500 * PI, 1e-6), `volume ${await vol()} = 24000 - 500 pi = ${24000 - 500 * PI}`);
  const st = await status();
  ok(/opened as steps|Exact Solids|exact/i.test(st), 'the status line says it: ' + st.trim().slice(0, 140));
  ok(await pc(() => window.partcraft.part.kernel === 'exact'), 'the part is set to Exact Solids');
  const errs = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ' ' + r.message).join('; '));
  ok(errs === '', 'every step built' + (errs ? ': ' + errs : ''));
  await shot('goal1-opened');

  console.log('\n== goal 1: edit the cylinder in Properties');
  const holeId = fs3[1].id;
  await page.click(`.pc-tree .pc-node[data-id="${holeId}"]`);
  await page.waitForTimeout(400);
  const props = await page.$$eval('[data-props] label', (l) => l.map((x) => x.textContent.trim()));
  console.log('    properties labels: ' + JSON.stringify(props));
  const input = page.locator('[data-props] label', { hasText: 'Diameter' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input][1]');
  await input.fill('16'); await input.press('Enter');
  await settle();
  ok(near(await vol(), 24000 - 1280 * PI, 1e-6), `radius 8: volume ${await vol()} = 24000 - 1280 pi = ${24000 - 1280 * PI}`);
  await shot('goal1-edited');
  const input2 = page.locator('[data-props] label', { hasText: 'Diameter' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input][1]');
  await input2.fill('10'); await input2.press('Enter'); await settle();
  ok(near(await vol(), 24000 - 500 * PI, 1e-6), `back to radius 5: ${await vol()}`);

  console.log('\n== goal 4: Save as STEP, Solid as Shapes and combines');
  await pc(() => document.querySelector('[data-cmd="export-step"]').click());
  await page.waitForSelector('[data-step-solid-box]', { timeout: 20000 });
  ok(await page.locator('[data-step-solid-as="faces"]').isChecked() && await page.locator('[data-step-solid-as="shapes"]').isEnabled(), 'the window offers Faces (as today) and Shapes and combines; the second is on for this part');
  await shot('goal4-solid-as');
  await page.locator('[data-step-solid-as="shapes"]').check();
  const saved = await download(() => page.click('.pc-dialog button[data-key="save"]'));
  ok(/\.step$/.test(saved.name) && /CSG_SOLID/.test(saved.text) && /BOOLEAN_RESULT/.test(saved.text) && /RIGHT_CIRCULAR_CYLINDER/.test(saved.text) && /BLOCK\(/.test(saved.text), `${saved.name}: a tree (${saved.text.length} bytes)`);
  ok(/3 shapes|2 shapes and 1 combine/.test(await status()), 'status: ' + (await status()).trim().slice(0, 120));

  console.log('\n== goal 4: open that file again');
  await startPage();
  const again = path.join(OUT, 'saved-tree.step'); fs.writeFileSync(again, saved.text);
  await page.setInputFiles('[data-file]', again);
  await page.waitForFunction(() => window.partcraft.part.features.length === 3, null, { timeout: 60000 });
  await settle();
  const f2 = await feats();
  ok(f2.map((f) => f.type + ':' + (f.kind || f.op)).join() === 'shape:box,shape:cylinder,combine:cut', 'the same three steps');
  ok(near(f2[0].L, 40, 1e-9) && near(f2[0].W, 30, 1e-9) && near(f2[0].H, 20, 1e-9) && near(f2[1].d, 10, 1e-9) && near(f2[1].H, 30, 1e-9), `sizes to 1e-9: ${f2[0].L} x ${f2[0].W} x ${f2[0].H}, d ${f2[1].d} h ${f2[1].H}`);
  ok(near(await vol(), 24000 - 500 * PI, 1e-6), `volume to 1e-6: ${await vol()}`);

  console.log('\n== goal 4: a part with another step: the second choice is off');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Mixed');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [30, 20]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    P.addFeature(part, 'shape', { kind: 'cylinder', op: 'new', plane: { kind: 'base', name: 'top' }, at: [5, 5], diameter: 10, height: 30 });
    window.partcraft.openText(P.toJSON(part), 'Mixed.partcraft.json');
  });
  await settle();
  await pc(() => document.querySelector('[data-cmd="export-step"]').click());
  await page.waitForSelector('[data-step-solid-box]', { timeout: 20000 });
  ok(await page.locator('[data-step-solid-as="shapes"]').isDisabled(), 'Shapes and combines is disabled');
  const tip = (await page.textContent('[data-step-shapes-tip]')).trim();
  ok(/Sketch1/.test(tip) && /sketch/i.test(tip), 'the tip names the first step that prevents it: ' + tip);
  await shot('goal4-off');
  await page.click('.pc-dialog button[data-key="cancel"]');

  console.log('\n== goal 3: a half space stops it, in words');
  await startPage();
  await page.setInputFiles('[data-file]', files.half);
  await page.waitForSelector('.pc-dialog', { timeout: 30000 });
  const said = (await page.textContent('.pc-dialog')).trim();
  ok(/HALF_SPACE_SOLID/.test(said), 'the window names the shape that stopped it: ' + said.slice(0, 200));
  await shot('goal3-halfspace');
  await page.click('.pc-dialog button[data-key="cancel"]');
  ok(await pc(() => window.partcraft.part.features.length === 0), 'nothing was built');

  console.log('\n== goal 5: a file in inches');
  await startPage();
  await page.setInputFiles('[data-file]', files.inches);
  await page.waitForFunction(() => window.partcraft.part.features.length === 3, null, { timeout: 60000 });
  await settle();
  const f3 = await feats();
  ok(near(f3[0].L, 25.4, 1e-9) && near(f3[0].W, 50.8, 1e-9) && near(f3[0].H, 76.2, 1e-9), `1 x 2 x 3 in = ${f3[0].L} x ${f3[0].W} x ${f3[0].H} mm`);
  // the block 1 x 2 x 3 in = 25.4 x 50.8 x 76.2; the ball (radius 0.4 in = 10.16 mm) sits across the top face: its centre is on the face's plane, so half is inside
  const want = 25.4 * 50.8 * 76.2 + 2 / 3 * PI * 10.16 ** 3;
  ok(near(await vol(), want, 1e-6), `volume ${await vol()} = ${want} (the block and the half of the ball above it)`);
  await shot('goal5-inches');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('failed').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
