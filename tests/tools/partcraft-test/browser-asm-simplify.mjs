#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-simplify.mjs: MW.154 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): Assembly › Simplified copy.
 * A shelled box closed by a lid, a block inside it and a pin through the lid (acceptance steps 1 to 8 of the brief). The "part that is not
 * closed" of step 6 is made by taking one triangle out of the lid's built mesh in the page: the app's own parts always build closed.
 *   PC_EXACT=0 node tools/partcraft-test/browser-asm-simplify.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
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
