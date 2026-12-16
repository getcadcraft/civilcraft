#!/usr/bin/env node
// gpu-with: tools/gpu-remote public_html/assets/apps/partcraft/dev public_html/assets/scripts
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw743.mjs — a body without its history and X / Y joint offsets (0.15 MW.743), by clicks in /lab/partcraft:
 * Copy body and Paste body into another part, Save body as a part and insert it in an assembly, Drop history with STEP before
 * and after and one Undo, a Revolute joint with Offset X 10 that is saved and reopened. The default (mesh) kernel; with
 * --exact-solids also Copy / Drop with the Exact Solids add-on on.
 * 0.15 MW.798 adds a body with a material of its own: a steel body pasted into an aluminium part, the mass of each body and of
 * the part (Properties and Measure), change and clear with Undo, save and reopen, a file without one, a joined body.
 *   node tools/partcraft-test/browser-mw743.mjs [--out <dir>] [--exact-solids] [--only-materials]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const args = cliArgs();
const h = await startHarness({ ...args, out: args.out || 'tmp/shots/mw743', exact: false });
const { page, ok, pc, built, shot, nearRel, near } = h;

const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
const bbox = () => pc(() => [...window.partcraft.regen.stats.bbox.min, ...window.partcraft.regen.stats.bbox.max]);
const openPart = async (json) => { await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), json); await built(); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); };
const panel = async (key) => { await page.keyboard.press('Escape'); await page.click(`[data-fixed-body="${key}"]`); await page.waitForTimeout(200); await built(); };
const dialog = () => page.locator('dialog[open]');
const choose = async (re) => {
  await dialog().waitFor();
  const opts = await page.$$eval('dialog[open] [data-fixed-body-pick] option', (o) => o.map((x) => x.textContent));
  await page.selectOption('dialog[open] [data-fixed-body-pick]', String(opts.findIndex((x) => re.test(x))));
  await page.click('dialog[open] button[data-key="ok"]');
  await page.waitForTimeout(200);
  return opts;
};
const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(f); return f; };
const status = () => h.statusText();

// a part of two bodies: a 100 × 50 × 20 plate with a Ø10 through hole (Extrude1), a 40 × 30 × 10 block apart from it
const twoBodies = (op = 'add') => pc((op) => {
  const { P, S } = window.partcraft;
  const part = P.newPart('Two');
  const sk = (draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }).id; };
  P.addFeature(part, 'extrude', { sketch: sk((s) => S.addRect(s, [0, 0], [100, 50])), depth: 20 });
  P.addFeature(part, 'extrude', { sketch: sk((s) => S.addRect(s, [200, 0], [240, 30])), depth: 10, op });
  P.addFeature(part, 'extrude', { sketch: sk((s) => S.addCircle(s, [20, 25], 5)), op: 'cut', end: 'through', depth: 100, reverse: true });
  part.material = { name: 'Aluminium 6061', density: 2.7 };
  return P.toJSON(part);
}, op);
const otherPart = () => pc(() => {
  const { P, S } = window.partcraft;
  const part = P.newPart('Other');
  const s = S.newSketch(); S.addRect(s, [0, 100], [20, 120]);
  const id = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }).id;
  P.addFeature(part, 'extrude', { sketch: id, depth: 5 });
  return P.toJSON(part);
});

// ---------------------------------------------------------------- 0.15 MW.798: a body with a material of its own
const STEEL = { name: 'Steel', density: 7.85 }, ALU = { name: 'Aluminium 6061', density: 2.7 };
/** One box as a part, of this material. */
const boxPart = (name, a, b, depth, material) => pc(([name, a, b, depth, material]) => {
  const { P, S } = window.partcraft;
  const part = P.newPart(name);
  const s = S.newSketch(); S.addRect(s, a, b);
  const id = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }).id;
  P.addFeature(part, 'extrude', { sketch: id, depth });
  if (material) part.material = material;
  return P.toJSON(part);
}, [name, a, b, depth, material]);
const partJson = () => pc(() => window.partcraft.P.toJSON(window.partcraft.part));
const lastId = () => pc(() => window.partcraft.part.features.at(-1).id);
/** What Properties shows: the part's material, each body's choice and mass, and the part's mass. */
const shown = async () => {
  await page.keyboard.press('Escape');
  return pc(() => ({
    part: document.querySelector('[data-part-material]')?.selectedOptions[0]?.textContent || null,
    bodies: Object.fromEntries([...document.querySelectorAll('select[data-body-material]')].map((x) => [x.dataset.bodyMaterial, x.selectedOptions[0].textContent])),
    grams: Object.fromEntries([...document.querySelectorAll('[data-body-mass]')].map((x) => [x.dataset.bodyMass, Number(x.dataset.grams)])),
    total: Number(document.querySelector('[data-body-part-mass]')?.dataset.bodyPartMass || NaN),
    text: document.querySelector('[data-body-part-mass]')?.textContent || '',
    joined: document.querySelectorAll('[data-body-mat-joined]').length,
  }));
};
const measureMass = async () => {
  await page.keyboard.press('Escape');
  await pc(() => window.partcraft.run('view-mass'));
  await page.waitForFunction(() => [...document.querySelectorAll('[data-measure] dt')].some((d) => d.textContent === 'Mass'), null, { timeout: 30000 });
  const out = await pc(() => ({ mass: [...document.querySelectorAll('[data-measure] dt')].find((d) => d.textContent === 'Mass').nextElementSibling.textContent, own: document.querySelector('[data-mass-own]')?.textContent || '' }));
  await page.click('[data-measure-close]');
  return out;
};
const grams = (text) => parseFloat(text) * (/kg/.test(text) ? 1000 : 1);

async function materials() {
  console.log('\n== a body keeps a material of its own');
  await openPart(await boxPart('A', [200, 0], [240, 30], 10, STEEL));
  await panel('copy');
  await openPart(await boxPart('B', [0, 0], [20, 20], 5, ALU));
  await panel('paste');
  const id = await lastId();
  ok(/keeps its own material, Steel/.test(await status()), await status());
  let v = await shown();
  const want = (12000 * 7.85 + 2000 * 2.7) / 1000;
  ok(/^Steel/.test(v.bodies[id] || '') && /^Alumini?um/.test(v.part || ''), `the pasted body: ${v.bodies[id]}; the part: ${v.part}`);
  ok(nearRel(v.grams[id], 94.2, 1e-5) && nearRel(v.total, want, 1e-5), `pasted body ${v.grams[id]} g, ${v.text}`);
  const other = Object.keys(v.bodies).find((k) => k !== id);
  ok(!!other && /^The part.s: Aluminium/.test(v.bodies[other]) && nearRel(v.grams[other], 5.4, 1e-5), `the other body: ${v.bodies[other]}, ${v.grams[other]} g`);
  await page.locator('[data-body-material="' + id + '"]').scrollIntoViewIfNeeded();
  await shot('10-body-material');
  await page.locator('[data-body-other-row]').scrollIntoViewIfNeeded();
  await page.locator('[data-body-part-mass]').scrollIntoViewIfNeeded();
  await shot('10b-other-body');
  let m = await measureMass();
  ok(nearRel(grams(m.mass), want, 1e-4) && /own: 1|material of their own: 1/.test(m.own), `Measure: ${m.mass}. ${m.own}`);

  console.log('\n== change, clear, one Undo each');
  const before = await partJson();
  const sel = () => page.locator('[data-body-material="' + id + '"]');
  await page.keyboard.press('Escape');
  const copper = await sel().locator('option').evaluateAll((o) => o.find((x) => /^Copper/.test(x.textContent)).value);
  await sel().selectOption(copper);
  v = await shown();
  ok(/^Copper/.test(v.bodies[id]) && nearRel(v.total, (12000 * 8.96 + 5400) / 1000, 1e-5), `changed to ${v.bodies[id]}: ${v.text}`);
  await page.keyboard.press('Control+z'); await built();
  ok((await partJson()) === before && /^Steel/.test((await shown()).bodies[id]), 'one Undo: steel again');
  await sel().selectOption('');
  v = await shown();
  ok(/^The part.s: Aluminium/.test(v.bodies[id]) && nearRel(v.total, 14000 * 2.7 / 1000, 1e-5), `cleared: ${v.bodies[id]}, ${v.text}`);
  await page.keyboard.press('Control+z'); await built();
  ok((await partJson()) === before, 'one Undo brings the steel back');

  console.log('\n== save and reopen');
  const file = await download(() => page.keyboard.press('Control+s'));
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(saved.version === 110 && saved.bodyInfo?.[id]?.material?.density === 7.85 && saved.material.density === 2.7, `saved as version ${saved.version} with the body's steel`);
  await openPart(await boxPart('Elsewhere', [0, 0], [1, 1], 1, null));
  await openPart(fs.readFileSync(file, 'utf8'));
  v = await shown();
  ok(/^Steel/.test(v.bodies[id]) && nearRel(v.total, want, 1e-5), `reopened: ${v.bodies[id]}, ${v.text}`);
}

async function materialsOld() {
  console.log('\n== a file without a body material, and a joined body');
  const old = await boxPart('Old', [0, 0], [20, 20], 5, ALU);
  await openPart(old);
  const now = await partJson(), read = await pc((t) => window.partcraft.P.toJSON(window.partcraft.P.readPart(JSON.parse(t))), old);   // the reader puts sketch points first
  ok(now === read && JSON.parse(now).version === JSON.parse(old).version && !JSON.parse(now).bodyInfo, `opens unchanged (file version ${JSON.parse(now).version})`);
  const m = await measureMass();
  ok(nearRel(grams(m.mass), 5.4, 1e-4) && !m.own, `its mass as before: ${m.mass}`);
  await openPart(await boxPart('A', [200, 0], [240, 30], 10, STEEL));
  await panel('copy');
  await openPart(await boxPart('J', [190, 0], [210, 30], 10, ALU));
  await panel('paste');
  const v = await shown();
  const vv = await vol();
  const pasted = await lastId();
  ok(v.joined === 1 && !(pasted in v.bodies) && Object.values(v.bodies).every((x) => /^The part.s: Aluminium/.test(x)) && nearRel(v.total, vv * 2.7 / 1000, 1e-5), `overlapping: joined, no material of its own; ${v.text}`);
  await shot('11-joined');
}

/** With Exact Solids every body of the part is listed: give one its own material, then copy each into another part. */
async function materialsExact() {
  console.log('\n== Exact Solids: a body of a part of two gets a material of its own');
  await openPart(await twoBodies('new'));
  await page.waitForFunction(() => window.partcraft.regen.bodies?.length === 2, null, { timeout: 90000 });
  const bs = await pc(() => window.partcraft.regen.bodies.map((b) => ({ id: b.id, v: b.volume })));
  const block = bs.find((b) => Math.abs(b.v - 12000) < 1) || bs[1], plate = bs.find((b) => b.id !== block.id);
  await page.keyboard.press('Escape');
  const sel = page.locator('[data-body-material="' + block.id + '"]');
  const steel = await sel.locator('option').evaluateAll((o) => o.find((x) => /^Steel \(A36/.test(x.textContent)).value);
  const before = await partJson();
  await sel.selectOption(steel);
  let v = await shown();
  const want = (plate.v * 2.7 + block.v * 7.85) / 1000;
  ok(/^Steel/.test(v.bodies[block.id]) && /^The part.s: Aluminium/.test(v.bodies[plate.id]) && nearRel(v.grams[block.id], block.v * 7.85 / 1000, 1e-5) && nearRel(v.grams[plate.id], plate.v * 2.7 / 1000, 1e-5) && nearRel(v.total, want, 1e-5), `block ${v.grams[block.id]} g steel, plate ${v.grams[plate.id]} g aluminium; ${v.text}`);
  await shot('10e-body-material');
  const m = await measureMass();
  ok(nearRel(grams(m.mass), want, 1e-3), `Measure: ${m.mass}. ${m.own}`);
  await page.keyboard.press('Control+z'); await built();
  ok((await partJson()) === before, 'one Undo');

  console.log('\n== the copy passes the body\'s own material, not the part\'s');
  for (const [pick, part, want2] of [[/Extrude2/, ALU, /^Steel/], [/Extrude1/, STEEL, /^Alumini?um/]]) {
    await openPart(before);
    await page.waitForFunction(() => window.partcraft.regen.bodies?.length === 2, null, { timeout: 90000 });
    await page.keyboard.press('Escape');
    await page.locator('[data-body-material="' + block.id + '"]').selectOption(steel);
    await panel('copy');
    await choose(pick);
    await openPart(await boxPart('B', [0, 100], [20, 120], 5, part));
    await panel('paste');
    const id = await lastId();
    v = await shown();
    ok(want2.test(v.bodies[id] || ''), `pasted into a ${part.name} part: ${v.bodies[id]}, ${v.grams[id]} g; ${await status()}`);
  }
}

try {
  await h.ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  await h.open();
  await materials();
  await materialsOld();
  if (process.argv.includes('--exact-solids')) {
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; if (p.off) delete p.off['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    await materialsExact();
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on?.['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
  }
  if (!process.argv.includes('--only-materials')) {

  console.log('\n== Copy body, open another part, Paste body');
  await openPart(await twoBodies());
  const all = await vol();
  const plate = all - 12000;
  ok(nearRel(plate, 100000 - Math.PI * 25 * 20, 1e-3), `the plate with its hole: ${plate.toFixed(3)}`);
  await panel('copy');
  const opts = await choose(/Extrude1/);
  ok(opts.length === 2, `Copy body asks which of the two (${opts.join(' | ')})`);
  ok(/copied/.test(await status()), await status());
  await openPart(await otherPart());
  await panel('paste');
  ok(nearRel(await vol(), 2000 + plate, 1e-6), `pasted: ${(await vol()).toFixed(3)} = 2000 + ${plate.toFixed(3)}`);
  const b = await pc(() => ({ bodies: window.partcraft.regen.bodies, f: window.partcraft.part.features.at(-1), mat: window.partcraft.part.material, box: window.partcraft.regen.stats.bbox }));
  ok(b.f.type === 'import' && b.f.fixed === true && /^Extrude1\b/.test(b.f.name) && b.bodies.at(-1).name === 'Extrude1' && nearRel(b.bodies.at(-1).volume, plate, 1e-6), `a fixed body named Extrude1 (the step is ${b.f.name}: the other part already has an Extrude1), its own volume ${b.bodies.at(-1).volume.toFixed(3)}`);
  const own = await pc(() => {
    const m = window.partcraft.regen.mesh, id = window.partcraft.part.features.at(-1).id, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    m.indices.forEach((v, i) => { if (m.featIds[m.triFeature[Math.floor(i / 3)]] !== id) return; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.positions[v * 3 + k]); hi[k] = Math.max(hi[k], m.positions[v * 3 + k]); } });
    return [...lo, ...hi];
  });
  ok([0, 0, 0, 100, 50, 20].every((v, k) => near(own[k], v, 1e-5)), `same place and size: the pasted body runs ${own.map((v) => v.toFixed(3))}`);
  ok(!b.mat && (await pc(() => { const p = window.partcraft.part; return p.bodyInfo?.[p.features.at(-1).id]?.material?.name; })) === 'Aluminium 6061', 'the material came with the body (the other part\'s own body keeps none)');
  ok((await page.locator('.pc-tree [data-id="' + b.f.id + '"]').count()) === 1, 'the tree shows it');
  await shot('01-pasted');

  console.log('\n== a colored body keeps its color');
  const colored = JSON.parse(await pc(() => window.partcraft.P.toJSON(window.partcraft.part)));
  colored.features.at(-1).solids[0].colour = '#3366cc';
  await openPart(JSON.stringify(colored));
  await panel('copy'); await choose(/Extrude1\b(?!.*2000)/);
  await openPart(await otherPart());
  await panel('paste');
  const col = await pc(() => ({ c: window.partcraft.regen.bodies.at(-1).colour, st: (window.partcraft.regen.mesh.styles || []).map((s) => s.colour) }));
  ok(col.c === '#3366cc' && col.st.includes('#3366cc'), `color ${col.c}, drawn ${col.st}`);
  await shot('02-color');

  console.log('\n== Save body as a part, insert it in an assembly');
  await openPart(await twoBodies());
  await page.keyboard.press('Escape');
  await page.click('[data-fixed-body="save"]');
  const file = await download(() => choose(/Extrude1/));
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(saved.format === 'partcraft' && saved.features.length === 1 && saved.features[0].fixed === true && saved.version >= 97, `${path.basename(file)}: one fixed body, file version ${saved.version}`);
  await openPart(await otherPart());
  await h.tool('asm-new');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await pc(() => window.partcraft.asmBuilt());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), pc(() => window.partcraft.run('asm-insert-file'))]);
  await chooser.setFiles(file);
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 2);
  await pc(() => window.partcraft.asmBuilt());
  const ins = await pc(() => { const a = window.partcraft.asm; const i = a.instances[1]; return { name: i.name, v: window.partcraft.asmBuilds.get(i.part).stats.volume }; });
  ok(nearRel(ins.v, plate, 1e-6), `inserted in the assembly: ${ins.name}, ${ins.v.toFixed(3)}`);
  await shot('03-assembly-insert');
  await h.tool('asm-close');
  await page.waitForTimeout(300);
  if (await dialog().count()) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model');

  console.log('\n== Drop history, STEP before and after, one Undo');
  await openPart(await twoBodies());
  await pc(() => window.partcraft.commit('vars', () => { window.partcraft.part.params = { vars: [{ name: 'w', expr: '5' }], links: [] }; }));
  await built();
  const before = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const stepBefore = await download(() => pc(() => window.partcraft.run('export-step')));
  fs.renameSync(stepBefore, path.join(h.OUT, 'before.step'));
  await panel('drop');
  const lost = await page.$$eval('dialog[open] [data-lost]', (l) => l.map((x) => x.dataset.lost));
  ok(lost.includes('steps') && lost.includes('params'), `the dialog names what goes: ${await dialog().innerText()}`);
  await shot('04-drop-ask');
  await page.click('dialog[open] button[data-key="drop"]');
  await page.waitForTimeout(400); await built();
  const after = await pc(() => ({ f: window.partcraft.part.features.map((f) => [f.type, f.fixed, f.name]), params: !!window.partcraft.part.params }));
  ok(after.f.length === 2 && after.f.every(([t, fx]) => t === 'import' && fx) && !after.params, `the tree holds two fixed bodies (${after.f.map((x) => x[2])})`);
  ok(nearRel(await vol(), all, 1e-6), `same volume ${(await vol()).toFixed(3)}; ${await status()}`);
  const stepAfter = await download(() => pc(() => window.partcraft.run('export-step')));
  fs.renameSync(stepAfter, path.join(h.OUT, 'after.step'));
  await shot('05-dropped');
  await page.click('.pc-tree [data-id]');
  ok((await page.locator('[data-fixed-note]').count()) === 1, 'the panel of a fixed body says it has no history');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await built();
  const undone = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(undone === before, 'one Undo brings every step and the parameter back');

  console.log('\n== a curved face with no exact surface is refused');
  await openPart(await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Spline');
    const s = S.newSketch(); S.addSpline(s, [[0, 0], [20, 15], [40, 0]]); S.addLine(s, [40, 0], [0, 0]);
    const id = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }).id;
    P.addFeature(part, 'extrude', { sketch: id, depth: 10 });
    return P.toJSON(part);
  }));
  await panel('copy');
  ok((await dialog().count()) === 1 && /no exact description/.test(await dialog().innerText()), await dialog().innerText());
  await page.click('dialog[open] button[data-key="cancel"]');

  console.log('\n== Revolute joint with Offset X 10');
  await openPart(await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Disc');
    const s = S.newSketch(); S.addCircle(s, [0, 0], 30);
    const id = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }).id;
    P.addFeature(part, 'extrude', { sketch: id, depth: 10 });
    return P.toJSON(part);
  }));
  await h.tool('asm-new');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  const asmBuilt = () => pc(() => window.partcraft.asmBuilt());
  await asmBuilt();
  await h.tool('asm-insert-copy'); await asmBuilt();
  await pc(() => window.partcraft.view.fit());
  await pc(() => window.partcraft.view.view('front'));
  await page.waitForTimeout(200);
  const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const dx2 = await pc(() => window.partcraft.asmPlace.world.get(window.partcraft.asm.instances[1].id)[12]);
  await page.keyboard.press('j');
  let q = await proj([0, 0, 10]); await page.mouse.click(q[0], q[1]);
  q = await proj([dx2, 0, 10]); await page.mouse.click(q[0], q[1]);
  await asmBuilt();
  ok((await pc(() => window.partcraft.asm.joints.length)) === 1, 'two faces clicked: one joint');
  await page.locator('[data-props] select').first().selectOption('revolute');
  await asmBuilt();
  ok((await pc(() => window.partcraft.asm.joints[0].type)) === 'revolute', 'Type → Revolute');
  const world = () => pc(() => window.partcraft.asmPlace.world.get(window.partcraft.asm.instances[1].id));
  const W0 = await world();
  const ox = page.locator('[data-props] input[data-joint-value="ox"], .pc-right input[data-joint-value="ox"]').first();
  await ox.fill('10'); await ox.press('Enter'); await asmBuilt();
  const W1 = await world();
  const shift = Math.hypot(W1[12] - W0[12], W1[13] - W0[13], W1[14] - W0[14]);
  ok(near(shift, 10, 1e-9) && [0, 1, 2, 4, 5, 6, 8, 9, 10].every((k) => near(W0[k], W1[k], 1e-9)), `Offset X 10: the part moved ${shift} mm, not turned`);
  await page.locator('[data-props] input[data-joint-range="angle"]').fill('90'); await asmBuilt();
  const W2 = await world();
  ok(Math.hypot(W2[12] - W1[12], W2[13] - W1[13], W2[14] - W1[14]) < 1e-6 && !near(W2[0], W1[0], 0.1), 'turned 90°: it turns about its own (shifted) axis, the axis stays where it is');
  await shot('06-joint-offset');
  const asmFile = await download(() => page.keyboard.press('Control+s'));
  const aj = JSON.parse(fs.readFileSync(asmFile, 'utf8'));
  ok(aj.joints[0].ox === 10 && aj.version >= 27, `saved: ox ${aj.joints[0].ox}, assembly version ${aj.version}`);
  await h.tool('asm-close');
  await page.waitForTimeout(300);
  if (await dialog().count()) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.mode === 'model');
  await pc((t) => window.partcraft.openText(t, 'j.partcraft-asm.json'), fs.readFileSync(asmFile, 'utf8'));
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await asmBuilt();
  const W3 = await world();
  ok((await pc(() => window.partcraft.asm.joints[0].ox)) === 10 && W3.every((v, i) => near(v, W2[i], 1e-9)), 'reopened: Offset X 10 kept, the part in the same place');

  if (process.argv.includes('--exact-solids')) {
    console.log('\n== with the Exact Solids add-on on');
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; if (p.off) delete p.off['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    await openPart(await twoBodies('new'));
    await page.waitForFunction(() => window.partcraft.regen.bodies?.length === 2, null, { timeout: 90000 });
    const bs = await pc(() => ({ krn: !!window.partcraft.regen.krn && !window.partcraft.regen.krn.fallback, v: window.partcraft.regen.bodies.map((x) => x.volume) }));
    ok(bs.krn, `built by Exact Solids, two bodies ${bs.v.map((v) => v.toFixed(3))}`);
    await panel('copy'); await choose(/Extrude1/);
    await openPart(await otherPart());
    await panel('paste');
    ok(nearRel(await vol(), 2000 + 100000 - Math.PI * 25 * 20, 2e-3), `pasted: ${(await vol()).toFixed(3)}; ${await status()}`);
    await openPart(await twoBodies('new'));
    await page.waitForFunction(() => window.partcraft.regen.bodies?.length === 2, null, { timeout: 90000 });
    await panel('drop');
    await page.click('dialog[open] button[data-key="drop"]');
    await page.waitForTimeout(600); await built();
    ok((await pc(() => window.partcraft.part.features.every((f) => f.fixed))) && nearRel(await vol(), 112000 - Math.PI * 25 * 20, 2e-3), `Drop history: fixed bodies, ${(await vol()).toFixed(3)}; ${await status()}`);
    await page.keyboard.press('Control+z'); await built();
    ok((await pc(() => window.partcraft.part.features.length)) === 6, 'Undo brings the six steps back');
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); delete p.on?.['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); });
  }
  }
  const limited = h.problems.filter((x) => /429/.test(x)), real = h.problems.filter((x) => !/429/.test(x));
  ok(!real.length, `no console errors (${limited.length} rate-limit 429 lines set aside) ` + real.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();
