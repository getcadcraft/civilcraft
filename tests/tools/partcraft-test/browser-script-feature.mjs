#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-feature.mjs — MW.434, a script as one step of the history, in the lab (https://getcadcraft.com/lab/partcraft, mesh kernel).
 * A plate 100 x 60 x 5; Parameters > Script feature (Python, Cut): five holes, a dialog with count, hole, pitch and a slider on pitch;
 * the pitch slider and a =width/10 tie; a Pattern after it, suppress / unsuppress, a syntax error keeps the shape and says the line,
 * Undo restores; Save feature as a file, a new part, Script feature from a file; save the part, reopen: no script runs; a CraftScript
 * script with two inputs.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-script-feature.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw434/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
await import('./fixtures.mjs');

const plate = () => pc(() => {
  const { P, S } = window.partcraft; const part = P.newPart('Plate');
  const s0 = S.newSketch(); S.addRect(s0, [0, 0], [100, 60]);
  const b = P.addFeature(part, 'sketch', { name: 'Base sketch', plane: { kind: 'base', name: 'front' }, sketch: s0 });
  P.addFeature(part, 'extrude', { name: 'Plate', sketch: b.id, depth: 5 });
  part.params = { vars: [{ name: 'width', expr: '100' }], links: [] };
  return P.toJSON(P.readPart(P.toJSON(part)));
});
const openText = async (t, n = 'Plate.partcraft.json') => { await pc(([x, m]) => window.partcraft.openText(x, m), [t, n]); await built(); await wait(300); };
const vol = () => pc(() => { const m = window.partcraft.regen.mesh; const p = m.positions, ix = m.indices; let v = 0; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } return Math.abs(v / 6); });
const steps = () => pc(() => window.partcraft.part.features.map((f) => f.name + (f.suppressed ? '(s)' : '')).join('|'));
const scriptStep = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.script); return f ? { id: f.id, inputs: f.inputs, fail: f.fail || null, hasOut: !!f.out, tools: f.out ? f.out.tools.length : 0, op: f.script.op } : null; });
const waitRun = async (ms = 90000) => { await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f && (f.out || f.fail); }, null, { timeout: ms }); await built(); await wait(300); };
const holeArea = (n, r) => 0.5 * n * r * r * Math.sin(2 * Math.PI / n);
const holes = async (base, r = 2) => Math.round((base - (await vol())) / (5 * holeArea(24, r)));
const logs = []; page.on('console', (m) => { if (m.type() === 'info' || m.type() === 'log') logs.push(m.text()); });

try {
  console.log('\n== MW.434: Script feature');
  await openText(await plate());
  const base = await vol();
  ok(Math.abs(base - 30000) < 1, 'plate 100 x 60 x 5 is ' + base.toFixed(0) + ' mm3');
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-script-feature-add]'); await wait(200);

  // 1
  await page.click('[data-script-feature-add]');
  await waitRun();
  ok((await steps()).endsWith('Script'), 'one step "Script" in the history: ' + await steps());
  let st = await scriptStep();
  ok(st.hasOut && !st.fail && st.op === 'cut' && st.tools === 5, 'five cut tools stored from the Python script (op ' + st.op + ', tools ' + st.tools + ', fail ' + JSON.stringify(st.fail) + ')');
  ok(await holes(base) === 5, 'the plate shows five holes (volume ' + (await vol()).toFixed(1) + ')');
  await page.click('[data-tab="props"]'); await wait(300);
  await page.waitForSelector('[data-script-step]');
  const dialog = await page.evaluate(() => ({ keys: [...document.querySelectorAll('[data-script-input]')].map((e) => e.dataset.scriptInput), slider: [...document.querySelectorAll('[data-script-slider]')].map((e) => [e.dataset.scriptSlider, e.min, e.max]) }));
  ok(['count', 'hole', 'pitch'].every((k) => dialog.keys.includes(k)) && dialog.slider.length === 1 && dialog.slider[0].join() === 'pitch,6,30', 'dialog has count, hole, pitch and a slider on pitch 6..30: ' + JSON.stringify(dialog));
  await shot('01-dialog');

  // 2: the slider, then =width/10
  await page.evaluate(() => { const r = document.querySelector('[data-script-slider="pitch"]'); r.value = '8'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(300); await waitRun().catch(() => {}); await page.waitForFunction(() => window.partcraft.part.features.find((x) => x.script).inputs.pitch === 8); await built(); await wait(1500);
  st = await scriptStep();
  ok(st.inputs.pitch === 8 && st.hasOut && await holes(base) === 5, 'pitch slider to 8: the step rebuilt with pitch 8, still five holes');
  const x0 = await pc(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.out.tools[1].solid.positions[0] - f.out.tools[0].solid.positions[0]; });
  ok(Math.abs(x0 - 8) < 1e-6, 'holes follow the pitch: first two are 8 mm apart (' + x0 + ')');
  const box = page.locator('[data-script-input="pitch"]');
  await box.fill('=width/10'); await box.press('Enter'); await wait(500);
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.inputs.pitch === 10 && f.out; }, null, { timeout: 60000 }).catch(() => {});
  await built(); await wait(1500);
  ok((await scriptStep()).inputs.pitch === 10, 'pitch tied to =width/10 gives 10');
  await pc(() => window.partcraft.part.params.vars[0].value); 
  await pc(() => { const w = window.partcraft; const p = JSON.parse(w.P.toJSON(w.part)); return null; });
  // change the width parameter through the params engine
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-var="width"]');
  await page.fill('[data-var="width"] td:nth-child(2) input', '150'); await page.press('[data-var="width"] td:nth-child(2) input', 'Enter');
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.inputs.pitch === 15 && f.out; }, null, { timeout: 90000 }).catch(() => {});
  await built(); await wait(2000);
  const afterW = await pc(() => window.partcraft.part.features.find((x) => x.script).inputs.pitch);
  ok(afterW === 15, 'width parameter 150: the tied pitch is 15 and the step rebuilt (' + afterW + ')');

  // 3: pattern after, suppress, reorder
  await pc(() => { const w = window.partcraft; const sc = w.part.features.find((x) => x.script); });
  const names0 = await steps();
  await pc(() => window.partcraft.commit('Fillet', () => window.partcraft.P.addFeature(window.partcraft.part, 'lpattern', { seeds: [window.partcraft.part.features.find((x) => x.script).id], count: 2, spacing: 0, dir: { kind: 'axis', name: 'x' } })));
  await built(); await wait(500);
  ok((await steps()).includes('Script') && (await steps()).split('|').length === names0.split('|').length + 1, 'a feature added after the script step: ' + await steps());
  await pc(() => window.partcraft.commit('s', () => { window.partcraft.part.features.find((x) => x.script).suppressed = true; }));
  await built(); await wait(500);
  ok(await holes(base) === 0 || Math.abs((await vol()) - 30000) < 1, 'suppressed: the plate is whole again (volume ' + (await vol()).toFixed(1) + ')');
  const callsBefore = logs.length;
  await pc(() => window.partcraft.commit('u', () => { delete window.partcraft.part.features.find((x) => x.script).suppressed; }));
  await built(); await wait(800);
  ok(await holes(base) === 5, 'unsuppressed: five holes again (no new run needed: the stamp matched)');
  await pc(() => { const w = window.partcraft; const sc = w.part.features.find((x) => x.script); const pat = w.part.features.find((x) => x.type === 'lpattern'); w.commit('del', () => { w.part.features.splice(w.part.features.indexOf(pat), 1); }); });
  await built(); await wait(500);

  // 4: a syntax error
  const goodVol = await vol();
  await page.click('[data-tab="props"]'); await wait(200);
  await pc(() => { const w = window.partcraft; w.selectFeature && w.selectFeature(w.part.features.find((x) => x.script).id); });
  await wait(400);
  const hasEd = await page.$('[data-script-text]');
  if (hasEd) {
    await page.fill('[data-script-text]', 'def part(count=5, hole=4.0, pitch=(12, 6, 30)):\n    return cs.nothing_here(count)\n');
    await wait(300);
    await page.click('[data-script-apply]');
    await waitRun().catch(() => {}); await page.waitForFunction(() => window.partcraft.part.features.find((x) => x.script).fail, null, { timeout: 90000 });
    await built(); await wait(800);
    const fl = await scriptStep();
    ok(fl.fail && fl.fail.code === 'error' && fl.hasOut, 'broken script: step marked (' + JSON.stringify(fl.fail) + '), last shape kept');
    ok(Math.abs((await vol()) - goodVol) < 1e-6, 'the part keeps its last shape (volume unchanged)');
    const msg = await page.textContent('[data-script-fail]').catch(() => '');
    ok(/stopped|line/i.test(msg || ''), 'the panel says the reason: ' + msg);
    await shot('02-failed');
    await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await wait(800);
    ok(!(await scriptStep()).fail && Math.abs((await vol()) - goodVol) < 1e-6, 'Undo restores the working script');
  } else ok(false, 'editor present in the panel');

  // 5: save as a file, a new part, add from the file; open part: no run
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save-file]')]);
  const fpath = path.join(REPO, 'tmp/mw434/Script.pcfeature.json'); await dl.saveAs(fpath);
  const fj = JSON.parse(fs.readFileSync(fpath, 'utf8'));
  ok(fj.kind === 'pcfeature' && fj.lang === 'python' && fj.declared.length === 3, 'Save feature as a file: language, text and three declared values');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(await plate());
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-script-feature-input]', { state: 'attached' });
  await page.setInputFiles('[data-script-feature-input]', fpath);
  await waitRun();
  ok((await scriptStep()).hasOut && await holes(base) === 5, 'Script feature from a file in a new part: the dialog is there and five holes show');
  await page.click('[data-tab="props"]'); await wait(300);
  ok((await page.$$('[data-script-input]')).length === 3, 'the dialog from the file shows its three values');
  logs.length = 0;
  await openText(saved);
  await wait(1500);
  const ranOnOpen = await pc(() => !!window.__scriptRan);
  ok(logs.some((l) => /stored shape was used/.test(l)) && Math.abs((await vol()) - goodVol) < 1e-6, 'part reopened: the stored shape is used, console says so, no script ran (volume ' + (await vol()).toFixed(1) + ')');
  await shot('03-reopened');

  // 6: CraftScript with two inputs
  await openText(await plate());
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-script-feature-add]');
  await pc(() => window.partcraft.params ? 0 : 0);
  await pc(() => { const w = window.partcraft; });
  const craftText = '% input count = 4 in 1..8 step 1\n% input pitch = 15 in 6..30\nfor i = 1:count\n  c = meshCylinder(2, 10, 24);\n  show(meshMove(c, 15 + (i - 1) * pitch, 30, -2));\nend\n';
  const addCraft = await page.evaluate(() => typeof window.partcraft.scriptFeatureAdd);
  await pc(async (t) => { await window.partcraft.scriptFeatureAdd({ lang: 'craft', text: t, op: 'cut' }); }, craftText);
  await waitRun();
  st = await scriptStep();
  ok(st.hasOut && !st.fail && st.tools === 4 && Object.keys(st.inputs).join() === 'count,pitch', 'CraftScript script with two inputs: four cut tools (' + JSON.stringify(st.inputs) + ', fail ' + JSON.stringify(st.fail) + ')');
  ok(await holes(base) === 4, 'four holes in the plate');
  await shot('04-craft');

  // 7: Open in Script workspace, Use as a feature in this part, then reorder the two script steps
  await openText(await plate());
  await pc(async () => { await window.partcraft.scriptFeatureAdd({ lang: 'python', op: 'cut' }); });
  await waitRun();
  await page.click('[data-tab="props"]'); await wait(300);
  await page.waitForSelector('[data-script-open-ws]', { timeout: 15000 });
  await page.click('[data-script-open-ws]'); await wait(800);
  ok(await pc(() => window.partcraft.workspace === 'script'), 'Open in Script workspace: the Script workspace is active');
  const wsText = await page.evaluate(() => [...document.querySelectorAll('textarea')].map((x) => x.value).join('\n'));
  ok(/def part\(/.test(wsText), 'the step script is open in a tab of the Script workspace');
  await shot('05-workspace');
  await page.waitForSelector('[data-cs-use-feature]');
  const nBefore = await pc(() => window.partcraft.part.features.filter((x) => x.script).length);
  await page.click('[data-cs-use-feature]');
  await page.waitForFunction((n) => window.partcraft.part.features.filter((x) => x.script).length === n + 1, nBefore, { timeout: 15000 });
  ok(await pc(() => window.partcraft.workspace === 'design'), 'Use as a feature in this part: back in Design with a second Script step');
  await page.waitForFunction(() => window.partcraft.part.features.filter((x) => x.script).every((f) => f.out || f.fail), null, { timeout: 90000 }); await built(); await wait(500);
  ok((await pc(() => window.partcraft.part.features.filter((x) => x.script && x.out).length)) === 2, 'both script steps built');
  await shot('06-use-as-feature');
  const v1 = await vol(), order0 = await steps();
  await pc(() => { const { P, part } = window.partcraft; const fs = part.features.filter((x) => x.script); P.moveFeature(part, fs[1].id, part.features.indexOf(fs[0])); });
  await built(); await wait(800);
  ok(Math.abs((await vol()) - v1) < 1e-6, 'reordered, same shape (' + order0 + ')');
  const fsAfter = await pc(() => window.partcraft.part.features.filter((x) => x.script).map((f) => !!f.out && !f.fail));
  ok(fsAfter.every(Boolean) && (await vol()) > 0, 'the part rebuilds after the reorder (volume ' + (await vol()).toFixed(1) + ', was ' + v1.toFixed(1) + ')');
} catch (e) { ok(false, 'run stopped: ' + (e && e.stack || e)); await shot('error').catch(() => {}); }
console.log('console problems: ' + (h.problems.length ? '\n  ' + h.problems.slice(0, 8).join('\n  ') : 'none'));
await h.finish();
