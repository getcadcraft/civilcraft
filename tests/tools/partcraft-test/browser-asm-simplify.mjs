#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-simplify.mjs: MW.154 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): Assembly › Simplified copy.
 * A shelled box closed by a lid, a block inside it and a pin through the lid (acceptance steps 1 to 8 of the brief). The "part that is not
 * closed" of step 6 is made by taking one triangle out of the lid's built mesh in the page: the app's own parts always build closed.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-simplify.mjs [--state <file>] [--out <dir>]
 * 0.15 MW.632, the Envelope body steps only, on the workstation (the assembly is built here with Node, so manifold-3d goes along):
 *   tools/gpu-remote/run.sh --session mw632 --lab --with public_html/assets/apps/partcraft/dev --with public_html/assets/vendor/manifold-3d/3.5.4 \
 *     -- tools/partcraft-test/browser-asm-simplify.mjs --envelope --remote
 * 0.15 MW.883, the New part steps only: the same command with --newpart in place of --envelope.
 */
import { startHarness, cliArgs, quietInit } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { state, out } = cliArgs();
const h = process.argv.includes('--remote') ? await remoteHarness() : await startHarness({ state, out, exact: false });
/** The workstation (tools/gpu-remote/run.sh --lab): the shared launcher and the lab cookie it passes in; the same h as the harness. */
async function remoteHarness() {
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw632/shots'); fs.mkdirSync(dir, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await context.addCookies(labCookie());
  await quietInit(context);
  const p = await context.newPage(), problems = [];
  p.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const built = () => p.evaluate(() => window.partcraft.built());
  let said = false;
  return {
    page: p, ctx: context, ok, problems, out: dir, pc: (fn, a) => p.evaluate(fn, a), built,
    statusText: () => p.textContent('[data-status]'),
    shot: async (name) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(dir, name + '.png') }); },
    async open() {
      await p.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
      await p.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
      await built();
      if (!said) { said = true; console.log('machine: ' + await machine(p)); }
    },
    async failed(err) { fail++; console.log('  FAIL ' + (err?.stack || err)); console.log('    ' + problems.join('\n    ')); await p.screenshot({ path: path.join(dir, 'zz-failure.png') }).catch(() => {}); },
    async finish() { await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); },
  };
}
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const U = (p) => pathToFileURL(p).href;   // Windows Node imports by URL
const I = await import(U(DEV) + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(U(DEV) + 'assembly.js'), P = await import(U(DEV) + 'part.js'), S = await import(U(DEV) + 'sketch.js'), K = await import(U(DEV) + 'kernel.js');
const { default: Module } = await import(U(path.join(REPO, 'public_html/assets/vendor/manifold-3d/3.5.4/manifold.js')));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const ext = (p, sk, depth) => { const s = P.addFeature(p, 'sketch', { plane: front, sketch: sk }); return P.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth }); };
const rect = (a, b) => { const sk = S.newSketch(); S.addRect(sk, a, b); return sk; };
const box = P.newPart('Box'); const e1 = ext(box, rect([0, 0], [60, 40]), 30); P.addFeature(box, 'shell', { faces: [{ name: e1.id + '.end' }], t: 3 });
const lid = P.newPart('Lid'); ext(lid, rect([0, 0], [60, 40]), 4);
const inner = P.newPart('Inner block'); ext(inner, rect([0, 0], [14, 14]), 10);
const pin = P.newPart('Pin'); { const sk = S.newSketch(); S.addCircle(sk, [0, 0], 3); ext(pin, sk, 18); }
for (const p of [box, lid, inner, pin]) if (![...K.regenerate(p, M).results.values()].every((x) => x.status === 'ok')) throw new Error('did not build: ' + p.name);
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const asm = A.newAssembly('Gearbox');
A.insertPart(asm, box).place = T(0, 0, 0);
A.insertPart(asm, lid).place = T(0, 0, 30);
A.insertPart(asm, inner).place = T(10, 12, 3);
A.insertPart(asm, pin).place = T(45, 20, 26);

// the same with a lid that overhangs the box by 1 mm all round: its pieces share no edge
const wide = P.newPart('Wide lid'); ext(wide, rect([0, 0], [62, 42]), 4);
const eaves = A.newAssembly('Eaves');
A.insertPart(eaves, box).place = T(0, 0, 0);
A.insertPart(eaves, wide).place = T(-1, -1, 30);
A.insertPart(eaves, inner).place = T(10, 12, 3);
A.insertPart(eaves, pin).place = T(45, 20, 26);

// ---------------------------------------------------------------- 0.15 MW.883: New part (--newpart runs only this part)
async function newPartSteps() {
  // Base and Arm joined by a revolute joint turned 30 degrees, and a block standing apart
  const bar = (name, holes) => {
    const part = P.newPart(name);
    const sk = S.newSketch(); S.addRect(sk, [Math.min(...holes) - 8, -8], [Math.max(...holes) + 8, 8]);
    const e = ext(part, sk, 5);
    const hk = S.newSketch(); for (const x of holes) S.addPoint(hk, x, 0);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e.id, face: 'end' }, sketch: hk });
    const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 4, depth: 5, through: true });
    return { part, e: e.id, h: hole.id };
  };
  const base = bar('Base', [0]), arm = bar('Arm', [0, 40]);
  const block = P.newPart('Block'); ext(block, rect([0, 0], [10, 10]), 10);
  const swing = A.newAssembly('Swing arm');
  const ia = A.insertPart(swing, base.part), ib = A.insertPart(swing, arm.part);
  A.insertPart(swing, block).place = T(40, 0, 0);
  const end = (b, inst, face) => ({ inst, plane: { kind: 'face', feature: b.e, face }, axis: { feature: b.h, index: 0 } });
  A.addJoint(swing, 'revolute', end(base, ia.id, 'end'), end(arm, ib.id, 'start'), { angle: 30 });
  const hole = Math.PI * 4 * 5, volBase = 16 * 16 * 5 - hole, volArm = 56 * 16 * 5 - 2 * hole, volBlock = 1000;
  const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
  // the arm swings towards -X and the block stands out to +X
  const want = [48 * c + 8 * sn + 50, (48 * sn + 8 * c) + (8 * sn + 8 * c), 10];

  const cmd = (id) => pc((c) => document.querySelector(`[data-cmd="${c}"]`).click(), id);   // in a menu or a toolbar
  const openAsm = async (a) => {
    await h.open(); await page.waitForTimeout(1200);
    const again = page.locator('dialog[open] button', { hasText: 'Discard all' });
    if (await again.count()) { await again.click(); await page.waitForTimeout(500); }
    await pc((t) => { window.partcraft.openText(t, 'x.partcraft-asm.json'); }, A.toJSON(a));
    await page.waitForTimeout(800);
    if (await again.count()) await again.click();
    await wait();
  };
  const facts = () => pc(() => {
    const p = window.partcraft, m = p.regen?.mesh, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const v of m.indices) for (let k = 0; k < 3; k++) { const x = m.positions[v * 3 + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }
    return { mode: p.mode, asm: !!p.asm, name: p.part.name, features: p.part.features.map((f) => f.type + (f.fixed ? ':fixed' : '')), size: hi.map((x, k) => x - lo[k]), volume: p.regen.stats.volume, errors: [...p.regen.results.values()].filter((r) => r.status !== 'ok').length };
  });
  const newPart = async (tag) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-simp-save="part"]')]);
    const f = path.join(TMP, tag + '-' + d.suggestedFilename()); await d.saveAs(f);
    await page.waitForSelector('dialog[open]', { timeout: 20000 });
    return { file: f, name: d.suggestedFilename(), part: P.readPart(fs.readFileSync(f, 'utf8')), said: await page.textContent('dialog[open]') };
  };
  const stay = async () => { await page.click('dialog[open] button:has-text("Stay here")'); await page.waitForTimeout(300); };
  const volumeOf = (part) => K.regenerate(part, M).stats.volume;
  const untickHidden = async () => { await page.uncheck('[data-simp-opt="hidden"]'); };

  console.log('\n== new part 1. joint turned 30 degrees');
  await openAsm(swing);
  const before = await snapshot();
  await openCard(); await untickHidden(); await work();
  ok(await page.locator('[data-simp-save="part"]').count() === 1 && /flat facets/.test(await line('newpart')), 'the fourth button and its line: ' + await line('newpart'));
  await shot('mw883-1-card');
  const one = await newPart('swing');
  ok(one.name === 'Swing arm.partcraft.json' && one.part.name === 'Swing arm', 'the file is named after the assembly: ' + one.name);
  ok(one.part.features.length === 1 && one.part.features[0].type === 'import' && one.part.features[0].fixed === true && !/"joints"|"instances"/.test(fs.readFileSync(one.file, 'utf8')), 'one fixed body, no assembly, no joints');
  ok(/One body in 2 separate pieces/.test(one.said), 'pieces are said: ' + one.said.replace(/\s+/g, ' '));
  await shot('mw883-2-question');
  ok(JSON.stringify(await snapshot()) === JSON.stringify(before), 'the assembly, its undo list and its unsaved mark are as before');
  await page.click('dialog[open] button:has-text("Open it")');
  await page.waitForTimeout(800);
  const unsaved = page.locator('dialog[open] button:has-text("Discard")');
  if (await unsaved.count()) await unsaved.first().click();
  await page.waitForTimeout(600); await h.built();
  const got = await facts();
  ok(got.mode === 'model' && !got.asm && got.features.join() === 'import:fixed' && got.errors === 0, 'it opens as a part: ' + JSON.stringify(got.features));
  ok(got.size.every((x, k) => Math.abs(x - want[k]) < 0.01), 'box ' + got.size.map((x) => x.toFixed(3)).join(' x ') + ' (expected ' + want.map((x) => x.toFixed(3)).join(' x ') + ')');
  ok(Math.abs(got.volume - (volBase + volArm + volBlock)) < 1, 'volume ' + got.volume.toFixed(2) + ' (sum of the parts, holes as facets: ' + (volBase + volArm + volBlock).toFixed(2) + ')');
  await shot('mw883-3-opened');
  // what the ⚠ button holds for the opened part, for the log
  await page.mouse.click(875, 23); await page.waitForTimeout(600); await shot('mw883-3b-problems');
  await page.mouse.click(875, 23); await page.waitForTimeout(300);

  console.log('\n== new part 3. measure, sketch on a flat face, cut, export');
  const click = async (x, y, z) => {
    const at = await pc(([px, py, pz]) => { const v3 = window.partcraft.view3d, cam = v3.camera, v = cam.position.clone().set(px, py, pz).project(cam), r = v3.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y, z]);
    await page.mouse.click(at[0], at[1]); await page.waitForTimeout(400);
  };
  await pc(() => window.partcraft.view3d.view('front')); await page.waitForTimeout(700);
  await cmd('view-measure'); await page.waitForTimeout(300);
  await click(45, 5, 10);
  const measured = (await page.textContent('[data-measure]')).replace(/\s+/g, ' ');
  ok(/100(\.0+)? ?mm²/.test(measured), 'Measure on the block face: ' + measured.slice(0, 160));
  await shot('mw883-4-measure');
  await cmd('view-measure'); await page.waitForTimeout(300);
  await click(45, 5, 10);
  await cmd('sketch'); await page.waitForTimeout(600);
  ok(await pc(() => window.partcraft.mode) === 'sketch', 'a sketch starts on the clicked flat face');
  // a 4 x 4 square round the point that was clicked, typed into the open sketch
  await pc(() => {
    const p = window.partcraft, f = p.part.features.find((x) => x.id === p.editing), name = f.plane.name;
    const face = p.regen.faces.find((x) => x.name === name), fr = p.V.frameFor(face.n, face.o), o = fr.o, u = fr.x, v = fr.y;
    const d = [45 - o[0], 5 - o[1], 10 - o[2]], cu = d[0] * u[0] + d[1] * u[1] + d[2] * u[2], cv = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
    p.S.addRect(f.sketch, [cu - 2, cv - 2], [cu + 2, cv + 2]);
    p.rebuild();
  });
  await cmd('exit-sketch'); await page.waitForTimeout(700);
  await cmd('cut-extrude'); await page.waitForTimeout(800);
  const okb = page.locator('[data-ok], button:has-text("OK")').first();
  if (await okb.count() && await okb.isVisible()) await okb.click();
  await page.waitForTimeout(500); await h.built();
  const cut = await facts();
  ok(cut.features.join() === 'import:fixed,sketch,extrude' && cut.errors === 0 && Math.abs(got.volume - cut.volume - 160) < 0.5, 'Extrude cut through takes 4 x 4 x 10 out of the block: ' + (got.volume - cut.volume).toFixed(3) + ' | ' + cut.features);
  await shot('mw883-5-cut');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), pc(() => document.querySelector('[data-cmd="export-stl"]').click())]);
  const stlf = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(stlf);
  ok(fs.statSync(stlf).size > 84 && (fs.statSync(stlf).size - 84) % 50 === 0, 'STL: ' + dl.suggestedFilename() + ', ' + (fs.statSync(stlf).size - 84) / 50 + ' triangles');

  console.log('\n== new part 2. a hidden copy, the hollows tick');
  const hid = JSON.parse(A.toJSON(swing)); hid.instances.find((i) => i.name === 'Block<1>').hidden = true;
  await openAsm(A.readAssembly(hid));
  await openCard(); await untickHidden(); await work();
  const two = await newPart('hidden'); await stay();
  ok(Math.abs(volumeOf(two.part) - (volBase + volArm)) < 1, 'the hidden block is not in the body: ' + volumeOf(two.part).toFixed(2));
  await openAsm(asm);
  await openCard(); await untickHidden(); await work();
  const filled = await newPart('filled'); await stay();
  await page.uncheck('[data-simp-opt="hollows"]'); await work();
  const hollow = await newPart('hollow'); await stay();
  const vf = volumeOf(filled.part), vh = volumeOf(hollow.part);
  ok(Math.abs(vf - (60 * 40 * 34 + Math.PI * 9 * 10)) < 2, 'Fill inner hollows on: the whole box, ' + vf.toFixed(1));
  ok(Math.abs(vh - (22428 + 9600 + 1960 + Math.PI * 9 * 14)) < 2, 'off: the hollow is kept, the block inside counted, ' + vh.toFixed(1));
  await page.check('[data-simp-opt="hollows"]');

  console.log('\n== new part 4. a part that is not closed');
  await work();
  await pc(() => { const a = window.partcraft.asm, pid = Object.keys(a.parts).find((k) => a.parts[k].name === 'Lid'), b = window.partcraft.asmBuilds.get(pid); window.__lid = b.mesh.indices; b.mesh.indices = b.mesh.indices.slice(3); });
  await page.click('[data-simp-opt="hollows"]'); await work();   // worked out again from the opened lid
  let files = 0; const count = () => files++;
  page.on('download', count);
  await page.click('[data-simp-save="part"]'); await page.waitForTimeout(1000);
  page.off('download', count);
  const refused = (await page.locator('[data-simp-refused]').count()) ? await page.textContent('[data-simp-refused]') : '';
  ok(/not closed: Lid<1>/.test(refused) && files === 0 && await page.locator('dialog[open]').count() === 0, 'refused with its name, no file: ' + refused);
  await shot('mw883-6-refused');
}

// ---------------------------------------------------------------- 0.15 MW.632: Envelope body (--envelope runs only this part)
async function envelopeSteps() {
  const E = await import(U(DEV) + 'asm-envelope.js'), S2 = await import(U(DEV) + 'asm-simplify.js');
  const holed = P.newPart('Holed plate'); { const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 40]); S.addCircle(sk, [45, 20], 4); ext(holed, sk, 4); }
  if (![...K.regenerate(holed, M).results.values()].every((x) => x.status === 'ok')) throw new Error('did not build: holed plate');
  const env = A.newAssembly('Housing');
  A.insertPart(env, box).place = T(0, 0, 0);
  A.insertPart(env, lid).place = T(0, 0, 30);
  A.insertPart(env, inner).place = T(10, 12, 3);
  A.insertPart(env, holed).place = T(0, 0, 34);
  const ec = page.locator('[data-asm-envelope]');
  const efig = (n) => page.textContent(`[data-env-fig="${n}"]`);
  const state = () => pc(() => { const a = window.partcraft.asm; return { env: a.envelope || null, model: JSON.stringify({ i: a.instances, p: a.parts }), undo: window.partcraft.asmHist?.undoStack.length }; });
  const read = async () => { const a = await state(); const m = a.env && E.meshOf(a.env); if (!m) return { ...a, mesh: null }; let v = 0; const q = m.positions, I = m.indices; for (let t = 0; t < I.length; t += 3) { const x = I[t] * 3, y = I[t + 1] * 3, z = I[t + 2] * 3; v += (q[x] * (q[y + 1] * q[z + 2] - q[y + 2] * q[z + 1]) - q[x + 1] * (q[y] * q[z + 2] - q[y + 2] * q[z]) + q[x + 2] * (q[y] * q[z + 1] - q[y + 1] * q[z])) / 6; } const pts = []; for (let k = 0; k < q.length; k += 3) pts.push([q[k], q[k + 1], q[k + 2]]); return { ...a, mesh: m, vol: v, box: S2.boxOf([m]).size, pts }; };
  const make = async () => { const was = (await state()).env?.pos + '|' + (await state()).env?.sig; await page.click('[data-env-make]'); await page.waitForFunction((w) => { const e = window.partcraft.asm.envelope; return e && e.pos + '|' + e.sig !== w; }, was, { timeout: 120000 }); await page.waitForTimeout(250); };
  const undo = async () => { await page.click('[data-cmd="undo"]'); await page.waitForTimeout(400); await wait(); };
  const openEnv = async (text) => { await h.open(); await page.waitForTimeout(1200); const again = page.locator('dialog[open] button', { hasText: 'Discard all' }); if (await again.count()) { await again.click(); await page.waitForTimeout(500); } await pc((t) => { window.partcraft.openText(t, 'Housing.partcraft-asm.json'); }, text); await page.waitForTimeout(800); if (await again.count()) await again.click(); await wait(); };

  console.log('\n== envelope 1. Detail 0');
  await openEnv(A.toJSON(env));
  const before = await state();
  await page.click('[data-cmd="asm-envelope"]'); await ec.waitFor();
  ok(/One closed body round the outside/.test(await ec.textContent()) && await page.inputValue('[data-env-opt="detail"]') === '0', 'the card opens with Detail 0 and its note');
  await make();
  const d0 = await read();
  ok(!!d0.env && innerCorners(d0.pts, false) === 0, 'detail 0: a body without a corner of the inner block');
  ok(d0.env.stats.pieces === 1 && /One closed body\./.test(await ec.textContent()), 'one closed body');
  ok(Math.abs(d0.vol - (91200 - Math.PI * 64)) < 5, 'the hole is open: volume ' + d0.vol.toFixed(1) + ' mm3 (solid box 91200)');
  ok(d0.model === before.model, 'the parts and copies are unchanged');
  ok(await efig('tris') === `${d0.env.stats.before} → ${d0.env.stats.after}`, 'triangles on the card: ' + await efig('tris') + ', size ' + await efig('size'));
  await page.check('[data-env-opt="alone"]'); await page.waitForTimeout(400); await shot('mw632-1-detail0-alone');
  await page.uncheck('[data-env-opt="alone"]'); await page.waitForTimeout(300); await shot('mw632-1b-detail0-over-parts');

  console.log('\n== envelope 2. Detail 10');
  await page.fill('[data-env-opt="detail"]', '10'); await page.press('[data-env-opt="detail"]', 'Tab'); await page.waitForTimeout(200);
  await make();
  const d10 = await read();
  ok(Math.abs(d10.vol - 91200) < 1e-6, 'detail 10: the 8 mm hole is filled, volume ' + d10.vol.toFixed(3));
  ok(d10.env.stats.after < d0.env.stats.after, 'triangles fall: ' + d0.env.stats.after + ' -> ' + d10.env.stats.after + ' | card ' + await efig('tris'));
  await page.check('[data-env-opt="alone"]'); await page.waitForTimeout(400); await shot('mw632-2-detail10-alone');
  await page.uncheck('[data-env-opt="alone"]'); await page.waitForTimeout(300);

  console.log('\n== envelope 3. change, Update, hide, undo');
  await page.click('[role=treeitem][data-inst] >> text=Holed plate<1>');
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 3, null, { timeout: 10000 }); await wait();
  ok(await page.locator('[data-env-line="stale"]').count() === 1, 'after a part is removed the card says the parts changed');
  await make();
  const small = await read();
  ok(Math.abs(small.box[2] - 34) < 1e-6 && await page.locator('[data-env-line="stale"]').count() === 0, 'Update follows: size ' + small.box.join(' x '));
  await undo();
  ok(Math.abs((await read()).box[2] - 38) < 1e-6, 'Undo takes the Update back');
  await undo();
  ok(await pc(() => window.partcraft.asm.instances.length) === 4 && await page.locator('[data-env-line="stale"]').count() === 0, 'Undo brings the plate back; the body fits again');
  await page.uncheck('[data-env-opt="show"]'); await page.waitForTimeout(300);
  ok((await state()).env.show === false, 'Show off is kept in the assembly');
  await shot('mw632-3-hidden');
  await undo();
  ok((await state()).env.show === true, 'Undo shows it again');

  console.log('\n== envelope 4. save, reopen, move a part, STEP');
  const kept = await state();
  const text = A.toJSON(await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm))));
  ok(JSON.parse(text).version >= 24, 'saved as assembly version ' + JSON.parse(text).version);
  await page.click('[data-env-close]');
  await openEnv(text);
  ok((await state()).env?.pos === kept.env.pos, 'reopened: the envelope is there');
  await page.click('[data-cmd="asm-envelope"]'); await ec.waitFor(); await page.waitForTimeout(300);
  ok(await page.locator('[data-env-line="stale"]').count() === 0 && await page.inputValue('[data-env-opt="detail"]') === '10', 'reopened: not marked as changed, detail 10 on the card');
  const stepFile = await (async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-env-save="step"]')]); const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f); return f; })();
  ok(/Housing-envelope\.step$/.test(stepFile) && (fs.readFileSync(stepFile, 'utf8').match(/FACETED_BREP\(/g) || []).length === 1, 'STEP: ' + path.basename(stepFile) + ' holds one solid');
  const moved = JSON.parse(text); moved.instances.find((i) => i.name === 'Holed plate<1>').place = T(20, 0, 34);
  await openEnv(JSON.stringify(moved));
  await page.click('[data-cmd="asm-envelope"]'); await ec.waitFor(); await page.waitForTimeout(300);
  ok(await page.locator('[data-env-line="stale"]').count() === 1, 'a moved part: the card says the parts changed');
  await make();
  ok(Math.abs((await read()).box[0] - 60) < 1e-6 && /smaller than the parts by 20 × 0 × 0 mm/.test(await ec.textContent()), 'detail 10 drops the 4 mm ledge, and the card says by how much');
  await page.fill('[data-env-opt="detail"]', '0'); await page.press('[data-env-opt="detail"]', 'Tab'); await page.waitForTimeout(200);
  await make();
  ok(Math.abs((await read()).box[0] - 80) < 1e-6, 'detail 0, Update follows the moved part: size ' + (await read()).box.join(' x '));
  await shot('mw632-4b-moved-updated');
  await page.click('[data-env-remove]'); await page.waitForTimeout(300);
  ok(!(await state()).env, 'Remove takes it out of the assembly');
  await undo();
  ok(!!(await state()).env, 'Undo brings it back');
  await page.click('[data-env-close]');

  await h.open();
  await page.waitForTimeout(1500);
  const recover = page.locator('dialog[open] button', { hasText: 'Discard all' });
  if (await recover.count()) { await recover.click(); await page.waitForTimeout(500); }
  await page.setInputFiles('input[data-file]', stepFile);
  await page.waitForSelector('dialog[open]', { timeout: 20000 }).catch(() => {});
  for (let k = 0; k < 4; k++) { const go = page.locator('dialog[open] button.is-primary'); if (await go.count()) await go.first().click(); await page.waitForTimeout(800); }
  await h.built();
  const got = await pc(() => { const m = window.partcraft.regen?.mesh; if (!m?.indices?.length) return null; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of m.indices) for (let k = 0; k < 3; k++) { const c = m.positions[v * 3 + k]; lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); } return { size: hi.map((x, k) => Math.round((x - lo[k]) * 100) / 100), tris: m.indices.length / 3, features: window.partcraft.part.features.map((f) => f.type) }; });
  await shot('mw632-4-step-import');
  ok(!!got && got.size.slice().sort((a, b) => a - b).join() === '38,40,60', 'PartCraft imports the STEP: ' + JSON.stringify(got) + ' | ' + await h.statusText());
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mw154-'));
const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const card = page.locator('[data-asm-simplify]');
const openCard = async () => { await page.click('[data-cmd="asm-simplify"]'); await card.waitFor(); await page.waitForTimeout(150); };
const work = async () => { await page.click('[data-simp-work]'); await page.waitForSelector('[data-simp-figures]', { timeout: 120000 }); await page.waitForTimeout(150); };
const fig = (n) => page.textContent(`[data-simp-fig="${n}"]`);
const line = async (n) => ((await page.locator(`[data-simp-line="${n}"]`).count()) ? page.textContent(`[data-simp-line="${n}"]`) : null);
const left = () => page.$$eval('[data-simp-why]', (ls) => ls.map((l) => l.querySelector('button').textContent + ':' + l.dataset.simpWhy));
const snapshot = () => pc(() => ({ asm: JSON.stringify(window.partcraft.asm), undo: window.partcraft.asmHist.undoStack.length, dirty: !!window.partcraft.asmDirty }));
let saves = 0;   // every save has the same file name: each is kept in a folder of its own
const save = async (kind) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`[data-simp-save="${kind}"]`)]); const f = path.join(TMP, String(++saves), d.suggestedFilename()); await d.saveAs(f); return f; };
/** Corners of the inner block (x 10|24, y 12|26, z 3|13 in the assembly) found among the points of a file; zUp: STL and 3MF are written Z up. */
const innerCorners = (pts, zUp) => pts.filter(([x, y, z]) => { const m = zUp ? [x, z, -y] : [x, y, z]; return [[10, 24], [12, 26], [3, 13]].every(([a, b], k) => Math.abs(m[k] - a) < 1e-3 || Math.abs(m[k] - b) < 1e-3); }).length;
const stlPoints = (f) => { const b = fs.readFileSync(f), n = b.readUInt32LE(80), pts = []; for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) { const o = 84 + t * 50 + 12 + v * 12; pts.push([b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)]); } return { n, pts }; };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  if (process.argv.includes('--newpart')) {
    await newPartSteps();
    h.problems = h.problems.filter((p) => !/429/.test(p));
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
    fs.rmSync(TMP, { recursive: true, force: true });
    await h.finish();
  }
  await envelopeSteps();
  if (process.argv.includes('--envelope')) {
    h.problems = h.problems.filter((p) => !/429/.test(p));
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
    fs.rmSync(TMP, { recursive: true, force: true });
    await h.finish();
  }
  await h.open();

  console.log('\n== 8. outside an assembly');
  await pc(() => document.querySelector('[data-cmd="asm-simplify"]')?.click());
  await page.waitForTimeout(300);
  ok(await card.count() === 0 && /Open an assembly first/.test(await h.statusText()), 'outside an assembly: ' + (await h.statusText()));

  await pc((t) => window.partcraft.openText(t, 'Gearbox.partcraft-asm.json'), A.toJSON(asm));
  await wait();
  ok(await pc(() => window.partcraft.asm.instances.length) === 4, 'the assembly opened with 4 copies');
  const before = await snapshot();

  console.log('\n== 1. work it out');
  await openCard();
  ok(/The copy is made of flat facets\./.test(await page.textContent('[data-simp-note]')) && /check the list/.test(await page.textContent('[data-simp-note]')), 'the two sentences are on the card');
  ok(await page.isChecked('[data-simp-opt="hidden"]') && !(await page.isChecked('[data-simp-opt="small"]')) && await page.isChecked('[data-simp-opt="hollows"]') && await page.isChecked('[data-simp-opt="keep"]'), 'the ticks start as the brief says');
  await work();
  await shot('mw154-1-result');
  ok((await left()).join() === 'Inner block<1>:hidden', 'left out: ' + await left());
  ok(await fig('parts') === '4 → 3', 'parts ' + await fig('parts'));
  const [tb, ta] = (await fig('tris')).split(' → ').map(Number);
  ok(ta < tb && ta > 0, 'triangles fall: ' + tb + ' → ' + ta);
  ok(await fig('before') === await fig('after') && /60 × 40 × 44 mm/.test(await fig('after')) && /unchanged/.test(await line('same')), 'size before and after: ' + await fig('before') + ' / ' + await fig('after'));
  ok(/The look resolves [\d.]+ mm\./.test(await line('resolves')), await line('resolves'));
  ok(/1 of 4 parts left out/.test(await h.statusText()), 'status: ' + await h.statusText());

  console.log('\n== 2. click the listed row');
  await page.click('[data-simp-pick]');
  await page.waitForTimeout(300);
  const sel = await pc(() => window.partcraft.asm.instances.find((i) => i.id === window.partcraft.asmSel?.id)?.name);
  ok(sel === 'Inner block<1>', 'selected: ' + sel);
  ok(await page.locator('[role=treeitem][aria-selected="true"][data-inst]').count() === 1 && await page.locator('[data-simp-figures]').count() === 1, 'selected in the tree; the result stays on the card');
  await shot('mw154-2-selected');

  console.log('\n== 5. save the three files');
  const stl = await save('stl'), mf = await save('3mf'), step = await save('step');
  ok(/^Gearbox-simplified\.stl$/.test(path.basename(stl)) && /^Gearbox-simplified\.3mf$/.test(path.basename(mf)) && /^Gearbox-simplified\.step$/.test(path.basename(step)), 'names: ' + [stl, mf, step].map((f) => path.basename(f)).join(', '));
  const s = stlPoints(stl);
  ok(s.n === ta && innerCorners(s.pts, true) === 0, 'STL: ' + s.n + ' triangles, no corner of the inner block');
  const mfText = fs.readFileSync(mf, 'latin1');
  const mfPts = [...mfText.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].map((m) => [+m[1], +m[2], +m[3]]);
  ok((mfText.match(/<object /g) || []).length === 3 && /name="Box&lt;1&gt;"/.test(mfText) && !/Inner block/.test(mfText) && mfPts.length > 0 && innerCorners(mfPts, true) === 0, '3MF: 3 named objects, no inner block');
  const stText = fs.readFileSync(step, 'utf8');
  const stPts = [...stText.matchAll(/CARTESIAN_POINT\('',\(([^)]*)\)\)/g)].map((m) => m[1].split(',').map(Number));
  ok((stText.match(/FACETED_BREP\(/g) || []).length === 3 && !/Inner block/.test(stText) && innerCorners(stPts, false) === 0, 'STEP: 3 solids, no inner block');

  console.log('\n== 4. smaller than');
  await page.check('[data-simp-opt="small"]');
  await page.fill('[data-simp-opt="smallerThan"]', '20');
  await page.press('[data-simp-opt="smallerThan"]', 'Tab');
  await work();
  ok((await left()).sort().join() === 'Inner block<1>:hidden,Pin<1>:small', 'left out: ' + await left());
  ok(/Smaller by 0 × 0 × 10 mm/.test(await line('changed')), 'the card says by how much: ' + await line('changed'));
  await page.uncheck('[data-simp-opt="small"]');

  console.log('\n== names off');
  await work();
  await page.uncheck('[data-simp-opt="keep"]');
  const plain = fs.readFileSync(await save('3mf'), 'latin1');
  ok(/name="Part 1"/.test(plain) && !/Box&lt;|Lid|Pin/.test(plain.slice(plain.indexOf('<model'), plain.indexOf('</model>'))) && /#9AA0A6/.test(plain), 'names off: Part n, grey');
  await page.check('[data-simp-opt="keep"]');

  console.log('\n== 6. one closed solid');
  await page.selectOption('[data-simp-result]', 'solid');
  await page.waitForTimeout(300);
  ok(/One closed solid\./.test(await line('solid') || ''), 'one piece: ' + await line('solid'));
  ok(await page.isDisabled('[data-simp-opt="keep"]'), 'Keep names and colors is off for one solid');
  const solidStl = path.join(TMP, 'one-solid.stl'); fs.copyFileSync(await save('stl'), solidStl);
  const solid = fs.readFileSync(await save('step'), 'utf8');
  ok((solid.match(/FACETED_BREP\(/g) || []).length === 1, 'STEP holds one solid');
  await shot('mw154-6-solid');

  console.log('\n== 7. the assembly is unchanged');
  await page.click('[data-simp-close]');
  ok(await card.count() === 0, 'the card closed');
  const after = await snapshot();
  ok(after.asm === before.asm && after.undo === before.undo && !after.dirty && !before.dirty, 'same data, no undo step (' + before.undo + ' -> ' + after.undo + '), not marked as changed');
  ok(await page.locator('[data-cmd="undo"]').isDisabled(), 'Undo is still off');

  console.log('\n== 6b. a part that is not closed is named and the choice goes back');
  await openCard();
  await page.selectOption('[data-simp-result]', 'parts');
  await pc(() => { const a = window.partcraft.asm, pid = Object.keys(a.parts).find((k) => a.parts[k].name === 'Lid'), b = window.partcraft.asmBuilds.get(pid); window.__lid = b.mesh.indices; b.mesh.indices = b.mesh.indices.slice(3); });
  await page.selectOption('[data-simp-result]', 'solid');
  await work();
  ok((await page.locator('[data-simp-refused]').count()) === 1 && /not closed: Lid<1>/.test(await page.textContent('[data-simp-refused]')), 'refused: ' + await page.textContent('[data-simp-refused]'));
  ok(await page.inputValue('[data-simp-result]') === 'parts' && /passed on as they are: 1/.test(await line('open')), 'the choice is back on separate pieces; ' + await line('open'));
  await pc(() => { const a = window.partcraft.asm, pid = Object.keys(a.parts).find((k) => a.parts[k].name === 'Lid'); window.partcraft.asmBuilds.get(pid).mesh.indices = window.__lid; });

  console.log('\n== 3. take the lid away');
  await work();
  await page.click('[role=treeitem][data-inst] >> text=Lid<1>');
  await page.keyboard.press('Delete');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 3, null, { timeout: 10000 });
  await wait();
  ok(await page.locator('[data-simp-stale]').count() === 1 && await page.locator('[data-simp-figures]').count() === 0, 'the old result is dropped: ' + (await page.locator('[data-simp-stale]').count()));
  await work();
  ok((await left()).length === 0 && await fig('parts') === '3 → 3', 'without the lid the inner block is kept: ' + await fig('parts'));
  await shot('mw154-3-nolid');
  await page.click('[data-simp-close]');

  console.log('\n== command search');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(300);
  await page.keyboard.type('shrinkwrap'); await page.waitForTimeout(400);
  const hits = await page.$$eval('dialog[open] [role=option], dialog[open] li', (ls) => ls.map((l) => l.textContent.trim().replace(/\s+/g, ' ')).filter((x) => /Simplified copy/.test(x)));
  ok(hits.length >= 1, 'found by "shrinkwrap": ' + JSON.stringify(hits));
  await page.keyboard.press('Escape');

  console.log('\n== 5b. the flush-lid STL (separate pieces) in ModelCraft, which has no 3MF import');
  const mc = await ctx.newPage();
  const mcProblems = [];
  mc.on('pageerror', (e) => mcProblems.push('page: ' + e.message));
  for (const f of [stl]) {
    await mc.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'networkidle' });
    await mc.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
    await mc.waitForTimeout(1000);
    const old = mc.locator('dialog[open] button', { hasText: 'Discard all' });
    if (await old.count()) await old.click();
    const had = await mc.evaluate(() => [...window.modelcraft.model.defs.values()].filter((d) => d.mesh).length);
    await mc.setInputFiles('[data-file-import]', f);
    for (let k = 0; k < 6; k++) { await mc.waitForTimeout(700); const go = mc.locator('dialog[open] button.is-primary, dialog[open] button[data-key="import"]'); if (await go.count()) await go.first().click(); }
    const got = await mc.evaluate(() => { const meshes = [...window.modelcraft.model.defs.values()].filter((d) => d.mesh); return { meshes: meshes.length, faces: meshes.reduce((n, d) => n + d.mesh.faceCount, 0), msg: window.modelcraft.ui.msg.textContent }; });
    await mc.screenshot({ path: path.join(out, 'mw154-5-modelcraft-' + path.extname(f).slice(1) + '.png') });
    ok(got.meshes > had && got.faces > 0, 'ModelCraft imports ' + path.basename(f) + ': ' + JSON.stringify(got));
  }
  ok(!mcProblems.length, 'no page errors in ModelCraft ' + mcProblems.join('; '));
  await mc.close();

  console.log('\n== 5c. overhanging lid: separate pieces, and the flush lid as one solid, in PartCraft Import');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Eaves.partcraft-asm.json'), A.toJSON(eaves));
  await page.waitForTimeout(800);
  const again = page.locator('dialog[open] button', { hasText: 'Discard all' });
  if (await again.count()) await again.click();
  await wait();
  await openCard();
  await page.selectOption('[data-simp-result]', 'parts');
  await work();
  ok((await left()).join() === 'Inner block<1>:hidden', 'overhanging lid: left out ' + await left());
  const eavesFiles = [await save('stl'), await save('3mf'), await save('step')];
  for (const [f, label] of [...eavesFiles.map((f) => [f, 'pieces ']), [solidStl, 'one solid ']]) {
    await h.open();
    await page.waitForTimeout(1500);
    // what the assembly steps left unsaved is offered again: not wanted here
    const recover = page.locator('dialog[open] button', { hasText: 'Discard all' });
    if (await recover.count()) { await recover.click(); await page.waitForTimeout(500); }
    await page.setInputFiles('input[data-file]', f);
    await page.waitForSelector('dialog[open]', { timeout: 20000 }).catch(() => {});
    for (let k = 0; k < 4; k++) {
      const go = page.locator('dialog[open] button.is-primary');
      if (await go.count()) await go.first().click();
      await page.waitForTimeout(800);
    }
    await h.built();
    const got = await pc(() => { const m = window.partcraft.regen?.mesh; if (!m?.indices?.length) return null; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of m.indices) for (let k = 0; k < 3; k++) { const c = m.positions[v * 3 + k]; lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); } return { size: hi.map((x, k) => Math.round((x - lo[k]) * 100) / 100), tris: m.indices.length / 3 }; });
    await shot('mw154-5c-import-' + label.trim().replace(/ /g, '-') + '-' + path.extname(f).slice(1));
    const want = label === 'pieces ' ? '42,44,62' : '40,44,60';
    ok(!!got && got.size.slice().sort((a, b) => a - b).join() === want, 'PartCraft imports ' + label + path.basename(f) + ': ' + JSON.stringify(got) + ' | ' + await h.statusText());
  }

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
fs.rmSync(TMP, { recursive: true, force: true });
await h.finish();
