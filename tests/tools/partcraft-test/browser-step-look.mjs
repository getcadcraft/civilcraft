#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-step-look.mjs — 0.14 MW.324 on /lab/partcraft (headless Chromium, mesh kernel): the history slider, Save this step as a
 * new part, Export this step (STL), Esc, the right-click menu. A part of 8 boxes.
 *   PC_EXACT=0 node tools/partcraft-test/browser-step-look.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw324/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const mk = () => ({ format: 'partcraft', version: 2, name: 'Rack', units: 'mm', resolution: 64, seq: 9, rollback: null, features: Array.from({ length: 8 }, (_, i) => ({ id: 'f' + (i + 1), type: 'shape', kind: 'box', name: 'Box' + (i + 1), plane: { kind: 'base', name: 'top' }, at: [i * 50, 0], op: 'add', length: 10 + i, width: 10, height: 10, centred: false })) });
const look = () => pc(() => { const o = window.partcraft.view.overlays.get('history-preview'); return o ? o.userData : null; });
const state0 = () => pc(() => ({ rb: window.partcraft.part.rollback, u: window.partcraft.hist.undoStack.length, dirty: window.partcraft.dirty, text: window.partcraft.P.toJSON(window.partcraft.part) }));
const slider = page.locator('[data-step-slider]');
const setSlider = async (v) => { await slider.focus(); await slider.evaluate((el, x) => { el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); }, v); };
const waitLook = (id) => page.waitForFunction((i) => window.partcraft.view.overlays.get('history-preview')?.userData?.step === i, id, { timeout: 15000 });
try {
  await pc((t) => window.partcraft.openText(t, 'Rack.partcraft.json'), JSON.stringify(mk())); await settle();
  const s0 = await state0();
  const fullVol = await pc(() => window.partcraft.regen.stats?.volume);
  ok(await slider.isVisible() && (await slider.getAttribute('max')) === '8' && (await slider.inputValue()) === '8', 'the slider is in the history header: 8 stops, at the end');
  ok(/./.test(await slider.getAttribute('aria-label')) && /as built/i.test(await slider.getAttribute('aria-valuetext')), 'it has an accessible name and value text');

  // 1. drag: keys and set
  await slider.focus(); await page.keyboard.press('ArrowLeft'); await waitLook('f7');
  ok((await slider.getAttribute('aria-valuetext')) === 'Looking at step 7 of 8: Box7', 'ArrowLeft: step 7, value text ' + await slider.getAttribute('aria-valuetext'));
  ok(/Looking at step 7 of 8: Box7/.test(await h.statusText()), 'status bar names the step');
  await setSlider(3); await waitLook('f3');
  const L3 = await look();
  ok(L3 && L3.triangles > 0 && L3.volume < fullVol, `step 3 shape drawn, volume ${L3?.volume} < ${fullVol}`);
  ok(await page.locator('.pc-tree .pc-node[data-id="f3"].is-looked').count() === 1, 'step 3 is marked in the list');
  await setSlider(5); await waitLook('f5');
  const L5 = await look();
  ok(L5.volume > L3.volume, 'step 5 is bigger than step 3 (shape changes step by step)');
  await shot('mw324-1-look');
  const s1 = await state0();
  ok(s1.rb === s0.rb && s1.u === s0.u && s1.text === s0.text && s1.dirty === s0.dirty, 'rollback bar, undo list, part and changed mark: all untouched');
  ok(await page.locator('.pc-rollbar').count() === 0, 'no rollback bar in the list');

  // 2. Save this step as a new part (step 3), Open it now off
  await setSlider(3); await waitLook('f3');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-step-save]')]);
  const file = path.join(h.OUT, 'saved-step3.partcraft.json');
  await dl.saveAs(file);
  ok(/Rack at Box3\.partcraft\.json$/.test(dl.suggestedFilename()), 'downloaded ' + dl.suggestedFilename());
  const s2 = await state0();
  ok(s2.text === s0.text && s2.dirty === s0.dirty && s2.u === s0.u && (await pc(() => window.partcraft.part.features.length)) === 8, 'the part being worked on: all 8 steps, not marked changed');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(saved.features.length === 3 && saved.rollback === null && saved.name === 'Rack at Box3', 'the file has exactly 3 steps, no rollback bar, the new name');

  // 3. the file opens, builds, a size can be edited
  const info = await pc(async (t) => { await window.partcraft.openText(t, 'x.partcraft.json'); await window.partcraft.built(); const r = window.partcraft.regen; const errs = [...r.results.values()].filter((x) => x.status === 'error').length; return { n: window.partcraft.part.features.length, errs, vol: r.stats?.volume }; }, fs.readFileSync(file, 'utf8'));
  ok(info.n === 3 && info.errs === 0 && Math.abs(info.vol - L3.volume) < 1e-6 * Math.max(1, L3.volume), `opened: 3 steps, no errors, volume ${info.vol} = the step-3 look`);
  const edited = await pc(async () => { const p = window.partcraft.part; p.features[2].length = 40; window.partcraft.rebuild?.(); await window.partcraft.built(); return window.partcraft.regen.stats?.volume; });
  ok(edited !== info.vol, 'a dimension edit changes the volume: ' + edited);
  await shot('mw324-3-saved-opened');

  // 4. Export this step, STL (back on the full part)
  await pc((t) => window.partcraft.openText(t, 'Rack.partcraft.json'), JSON.stringify(mk())); await settle();
  await setSlider(3); await waitLook('f3');
  await page.click('[data-step-export]');
  await page.locator('[data-step-look] li:has-text("STL"), [data-step-look] :text("STL")').first().waitFor({ timeout: 5000 });
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.locator('[data-step-look] :text-is("STL")').first().click()]);
  const stl = path.join(h.OUT, 'step3.stl'); await dl2.saveAs(stl);
  const full = await pc(() => window.partcraft.exportBytes('stl').byteLength);
  const sz = fs.statSync(stl).size;
  ok(/Box3\.stl$/.test(dl2.suggestedFilename()) && sz > 84 && sz < full, `STL named ${dl2.suggestedFilename()}, ${sz} bytes < full part ${full}`);

  // 5. Esc
  await setSlider(3); await waitLook('f3');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.partcraft.view.overlays.get('history-preview'), null, { timeout: 5000 });
  ok((await slider.inputValue()) === '8' && /as built/i.test(await h.statusText()) && await page.locator('.is-looked').count() === 0, 'Esc: part as built, slider at the end, mark gone');
  await setSlider(4); await waitLook('f4'); await setSlider(8);
  await page.waitForFunction(() => !window.partcraft.view.overlays.get('history-preview'), null, { timeout: 5000 });
  ok(true, 'the slider at its end shows the part as built');

  // 6. right-click menu on a step
  await page.locator('.pc-tree .pc-node[data-id="f2"]').click({ button: 'right' });
  await page.locator('[data-step-menu="f2"]').waitFor({ timeout: 5000 });
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.locator('[data-step-menu="f2"] :text-is("Save this step as a new part")').click()]);
  ok(/Rack at Box2/.test(dl3.suggestedFilename()), 'menu: Save this step as a new part → ' + dl3.suggestedFilename());
  const s3 = await state0();
  ok(s3.text === s0.text && s3.u === s0.u, 'the part is still unchanged after the menu save');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
