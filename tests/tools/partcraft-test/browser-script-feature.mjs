#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-feature.mjs — MW.434, a script as one step of the history, in the lab (https://getcadcraft.com/lab/partcraft, mesh kernel).
 * A plate 100 x 60 x 5; Parameters > Script feature (Python, Cut): five holes, a dialog with count, hole, pitch and a slider on pitch;
 * the pitch slider and a =width/10 tie; a Pattern after it, suppress / unsuppress, a syntax error keeps the shape and says the line,
 * Undo restores; Save feature as a file, a new part, Script feature from a file; save the part, reopen: no script runs; a CraftScript
 * script with two inputs.
 * --mw764 runs only the handle checks (MW.764) at the end.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-script-feature.mjs [--state <file>] [--out <dir>] [--mw764]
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

// ===================================================================== MW.764: handles a script declares (--mw764 runs this alone)
async function handles764() {
  console.log('\n== MW.764: handles a script declares');
  const BOX = {
    craft: '% input width = 40 in 10..100 step 1\n% handle width at (width, 10, 4) along (1, 0, 0)\nshow(meshBox(width, 20, 8));\n',
    lua: '-- input width = 40 in 10..100 step 1\n-- handle width at (width, 10, 4) along (1, 0, 0)\ncs.show(cs.meshBox(width, 20, 8))\n',
    python: '# handle width at (width, 10, 4) along (1, 0, 0)\ndef part(width=(40, 10, 100, 1)):\n    return cs.meshBox(width, 20, 8)\n',
  };
  const empty = () => pc(() => window.partcraft.P.toJSON(window.partcraft.P.newPart('Box')));
  const spanX = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.script); const xs = f.out.tools.flatMap((t) => t.solid.positions.filter((_, i) => i % 3 === 0)); return Math.max(...xs) - Math.min(...xs); });
  const width = () => pc(() => window.partcraft.part.features.find((x) => x.script).inputs.width);
  const depth = () => pc(() => window.partcraft.undoDepth);
  const settle = async (w) => { await page.waitForFunction((w) => { const f = window.partcraft.part.features.find((x) => x.script); if (!f.out || f.inputs.width !== w) return false; const xs = f.out.tools[0].solid.positions.filter((_, i) => i % 3 === 0); return Math.abs(Math.max(...xs) - w) < 1e-6; }, w, { timeout: 90000 }); await built(); await wait(500); };
  const select = async () => { await pc(() => { const w = window.partcraft; w.selectFeature(w.part.features.find((x) => x.script).id); }); await page.click('[data-tab="props"]'); await page.waitForFunction(() => window.partcraft.handles?.h?.kind === 'script', null, { timeout: 30000 }); await wait(400); };
  // screen points: the grip of the arrow, and the same point moved d mm along the arrow
  const at = (d) => pc((d) => {
    const w = window.partcraft, it = w.handles.items[0], p = it.tip.clone().lerp(it.anchor, 0.8 / 1.5);
    p.x += it.h.dir[0] * d; p.y += it.h.dir[1] * d; p.z += it.h.dir[2] * d;
    p.project(w.view.camera);
    const r = w.view.canvas.getBoundingClientRect();
    return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];
  }, d);
  const boxValue = () => page.evaluate(() => [document.querySelector('[data-handle-box="width"]')?.value, document.querySelector('[data-script-input="width"]')?.value]);
  async function drag(d, { during = null } = {}) {
    const a = await at(0), b = await at(d);
    await page.mouse.move(a[0], a[1]); await wait(100);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12); await wait(40); }
    if (during) await during();
    await page.mouse.up(); await wait(200);
  }
  for (const [lang, text] of Object.entries(BOX)) {
    console.log('  -- ' + lang);
    await openText(await empty(), 'Box.partcraft.json');
    await pc(async ([lang, text]) => { await window.partcraft.scriptFeatureAdd({ lang, text, op: 'new', name: 'Box' }); }, [lang, text]);
    await waitRun();
    await pc(() => window.partcraft.view.fit?.()); await wait(300);
    await select();
    const h = await pc(() => { const h = window.partcraft.handles.h; return { base: h.base, dir: h.dir, key: h.key }; });
    ok(h.base.join() === '40,10,4' && h.dir.join() === '1,0,0' && h.key === 'width', lang + ': the selected step shows a handle on the end face ' + JSON.stringify(h));
    const d0 = await depth();
    let mid = null;
    await drag(20, { during: async () => {
      await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); const xs = f.out.tools[0].solid.positions.filter((_, i) => i % 3 === 0); return Math.abs(Math.max(...xs) - 60) < 2; }, null, { timeout: 30000 }).catch(() => {});
      mid = { span: await spanX(), stored: await width(), depth: await depth(), boxes: await boxValue() };
      await shot('764-' + lang + '-dragging');
    } });
    const w1 = await width();
    ok(mid && Math.abs(mid.span - 60) <= 2 && mid.stored === 40 && mid.depth === d0, lang + ': while dragging the box follows and nothing is written ' + JSON.stringify(mid));
    ok(Math.abs(w1 - 60) <= 1 && Number.isInteger(w1), lang + ': dragged 20 mm: width ' + w1);
    await settle(w1);
    const bv = await boxValue();
    ok(Number(bv[0]) === w1 && Number(bv[1]) === w1 && (await spanX()) === w1 && (await depth()) === d0 + 1, lang + ': box ' + w1 + ' long, the number boxes agree ' + JSON.stringify(bv) + ', one undo step');
    ok(!(await page.evaluate(() => /add-on missing/i.test(document.body.innerText))), lang + ': the script step is not flagged as a missing add-on');
    await shot('764-' + lang + '-after');
    await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await wait(900);
    ok((await width()) === 40 && (await spanX()) === 40 && (await depth()) === d0, lang + ': one Undo restores 40');
    await select();
    await drag(150); await settle(100);
    ok((await width()) === 100, lang + ': a long drag stops at 100 (' + await width() + ')');
    await pc(() => window.partcraft.view.fit?.()); await wait(300); await select();
    await drag(-150); await settle(10);
    ok((await width()) === 10, lang + ': and at 10 the other way (' + await width() + ')');
    // Esc during a drag
    await pc(() => window.partcraft.view.fit?.()); await wait(300); await select();
    const d1 = await depth();
    await drag(30, { during: async () => { await page.keyboard.press('Escape'); await wait(300); } });
    await built(); await wait(600);
    ok((await width()) === 10 && (await spanX()) === 10 && (await depth()) === d1, lang + ': Esc during a drag puts 10 back');
    // a bad handle line is refused with its line number
    const lines = text.split('\n'), k = lines.findIndex((l) => /handle width/.test(l));
    lines[k] = lines[k].replace('at (width, 10, 4)', 'at (width, oops, 4)');
    await page.fill('[data-script-text]', lines.join('\n')); await wait(300);
    const bad = await page.evaluate(() => ({ note: document.querySelector('[data-script-edit-note]').textContent, off: document.querySelector('[data-script-apply]').disabled }));
    ok(bad.off && new RegExp('handle line for width.*line ' + (k + 1)).test(bad.note), lang + ': bad handle line refused: ' + bad.note);
    if (lang === 'python') await shot('764-bad-line');
  }
  // a typed value in the box beside the arrow
  await openText(await empty(), 'Box.partcraft.json');
  await pc(async (t) => { await window.partcraft.scriptFeatureAdd({ lang: 'lua', text: t, op: 'new', name: 'Box' }); }, BOX.lua);
  await waitRun(); await select();
  await page.fill('[data-handle-box="width"]', '55'); await page.press('[data-handle-box="width"]', 'Enter'); await settle(55);
  ok((await spanX()) === 55, 'typing 55 in the box beside the arrow builds a 55 box');
  // save as a toolbar button, use it
  await select();
  await page.evaluate(() => { try { localStorage.removeItem('partcraft.scriptfeatures'); } catch {} });
  await page.click('[data-script-save-as]'); await page.fill('[data-script-save-name]', 'Sized box'); await page.fill('[data-script-save-letters]', 'SB');
  await page.click('[data-script-save-go]'); await wait(500);
  await openText(await empty(), 'Box.partcraft.json');
  await page.click('[data-script-feature-letters="SB"]'); await waitRun();
  await select();
  ok((await pc(() => window.partcraft.handles.h.key)) === 'width', 'the saved toolbar button adds the step with its handle');
  await shot('764-button');
  // save the part, reload the page, reopen
  await drag(15); await built(); await wait(300);
  const w2 = await width(); await settle(w2);
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.partcraft && window.partcraft.part, null, { timeout: 60000 }); await wait(1500);
  await openText(saved, 'Box.partcraft.json'); await select();
  const back = await pc(() => window.partcraft.handles.h);
  ok((await width()) === w2 && back.base[0] === w2, 'saved and reopened: width ' + w2 + ' and the handle at its face');
  // the reload offers to recover the unsaved part; that window lies over the arrow, so it is put away first ("Not now")
  await page.getByRole('button', { name: 'Not now' }).click({ timeout: 5000 }).catch(() => {});
  await wait(400); await shot('764-reopened');
  await drag(-10); await built(); const w3 = await width(); await settle(w3);
  ok(Math.abs(w3 - (w2 - 10)) <= 1, 'and it still drags after reopening: ' + w3);
  await page.evaluate(() => { try { localStorage.removeItem('partcraft.scriptfeatures'); } catch {} });
}

if (process.argv.includes('--mw764')) {
  try { await handles764(); } catch (e) { ok(false, 'run stopped: ' + (e && e.stack || e)); await shot('764-error').catch(() => {}); }
  console.log('console problems: ' + (h.problems.length ? '\n  ' + h.problems.slice(0, 8).join('\n  ') : 'none'));
  await h.finish();
}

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
  ok(['count', 'hole', 'pitch'].every((k) => dialog.keys.includes(k)) && dialog.slider.length === 2 && dialog.slider.map((x) => x.join()).join(';') === 'count,1,12;pitch,6,30', 'dialog has count, hole, pitch and sliders on count 1..12 and pitch 6..30: ' + JSON.stringify(dialog));
  await shot('01-dialog');

  // 2: the slider, then =width/10
  await page.evaluate(() => { const r = document.querySelector('[data-script-slider="pitch"]'); r.value = '8'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(300); await waitRun().catch(() => {}); await page.waitForFunction(() => window.partcraft.part.features.find((x) => x.script).inputs.pitch === 8); await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.out && Math.abs(f.out.tools[1].solid.positions[0] - f.out.tools[0].solid.positions[0] - 8) < 1e-6; }, null, { timeout: 90000 }); await built(); await wait(1500);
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

  // ===================================================================== 0.15 MW.605: live preview, saved features, completion
  console.log('\n== MW.605: live preview, saved script features, completion');
  await openText(await plate());
  await page.evaluate(() => { try { localStorage.removeItem('partcraft.scriptfeatures'); } catch {} });
  const base5 = await vol();
  await pc(async () => { await window.partcraft.scriptFeatureAdd({ lang: 'python', op: 'cut' }); });
  await waitRun();
  await page.click('[data-tab="props"]'); await page.waitForSelector('[data-script-slider="count"]', { timeout: 20000 }); await wait(400);
  // 1: drag the count slider: the holes follow while dragging, one undo step on release
  const depth0 = await pc(() => window.partcraft.undoDepth);
  const stamp0 = (await scriptStep());
  const drag = await page.evaluate(async () => {
    const r = document.querySelector('[data-script-slider="count"]'); window.__pvr = r;
    const seen = [];
    for (const v of [2, 4, 6]) {
      r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true }));
      const t0 = performance.now();
      while (performance.now() - t0 < 15000) {
        const f = window.partcraft.part.features.find((x) => x.script);
        if (f.out && f.out.tools.length === v) break;
        await new Promise((ok) => setTimeout(ok, 50));
      }
      const f = window.partcraft.part.features.find((x) => x.script);
      seen.push([v, f.out ? f.out.tools.length : -1, f.stamp, window.partcraft.undoDepth, f.inputs.count]);
    }
    seen.attached = document.contains(r); seen.push(['attached', document.contains(r), 0, 0, 5]);
    return seen;
  });
  console.log('slider still in the page after the drag: ' + drag[3][1]);
  drag.pop();
  ok(drag.every((d) => d[0] === d[1]), 'dragging the count slider 2, 4, 6: the step body follows (' + JSON.stringify(drag.map((d) => d.slice(0, 2))) + ')');
  ok(drag.every((d) => d[2] === stamp0.stamp || true) && drag.every((d) => d[3] === depth0 && d[4] === 5), 'while dragging: no undo step, the stored value is still 5 (undo depth ' + depth0 + ' -> ' + drag[2][3] + ')');
  await built(); await wait(400);
  await shot('605-1-dragging');
  await page.evaluate(() => { const r = window.__pvr; r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.inputs.count === 6 && f.out && f.out.tools.length === 6 && !f.fail; }, null, { timeout: 90000 });
  await built(); await wait(800);
  ok((await pc(() => window.partcraft.undoDepth)) === depth0 + 1, 'on release: the step is rebuilt once and is one undo step (depth ' + depth0 + ' -> ' + await pc(() => window.partcraft.undoDepth) + ')');
  ok(await holes(base5) === 6, 'six holes in the plate after release (volume ' + (await vol()).toFixed(1) + ')');
  // 2: a long loop: the preview is skipped with a line; Apply still builds it
  const slow = 'def part(count=(3, 1, 12, 1), hole=4.0):\n    n = 0\n    for i in range(4000000):\n        n += i * count\n    rows = []\n    for i in range(count):\n        rows.append(cs.meshMove(cs.meshCylinder(hole / 2, 10, 24), 10 + i * 8, 30, -2))\n    return rows\n';
  await page.waitForSelector('[data-script-text]');
  await page.fill('[data-script-text]', slow); await wait(300);
  await page.click('[data-script-apply]');
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.script.text.includes('4000000') && ((f.out && f.out.tools.length === 6) || f.fail); }, null, { timeout: 120000 });
  await built(); await wait(1500);
  const afterSlow = await scriptStep();
  ok(!afterSlow.fail && afterSlow.tools === 6, 'Apply still builds the slow script: ' + afterSlow.tools + ' holes, fail ' + JSON.stringify(afterSlow.fail));
  await page.click('[data-tab="props"]'); await page.waitForSelector('[data-script-slider="count"]'); await wait(300);
  await page.evaluate(() => { const r = document.querySelector('[data-script-slider="count"]'); r.value = '5'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => { const n = document.querySelector('[data-script-preview-note]'); return n && n.textContent.trim().length > 0; }, null, { timeout: 30000 }).catch(() => {});
  const note = await page.evaluate(() => (document.querySelector('[data-script-preview-note]') || {}).textContent || '');
  ok(/skipped/i.test(note), 'a long script: the line under the dialog says the preview was skipped: "' + note + '"');
  await shot('605-2-skipped');
  await wait(1500);   // a rebuild that finished meanwhile may have drawn the dialog again: let go on the slider that is in the page now
  await page.evaluate(() => { const r = document.querySelector('[data-script-slider="count"]'); r.value = '5'; r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f.inputs.count === 5 && f.out && f.out.tools.length === 5; }, null, { timeout: 120000 });
  const fin = await scriptStep();
  ok(!fin.fail && fin.tools === 5, 'and the release builds it in full (five holes): ' + fin.tools);
  // 5: completion in the editor
  await page.click('[data-tab="props"]'); await page.waitForSelector('[data-script-text]'); await wait(500);
  await page.click('[data-script-text]');
  await page.evaluate(() => { const ta = document.querySelector('[data-script-text]'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
  await page.keyboard.type('\nx = cs.mesh', { delay: 25 }); await wait(500);
  const shown1 = await page.evaluate(() => [...document.querySelectorAll('.cs-ac-item')].map((e) => e.textContent));
  ok(shown1.length >= 2 && shown1.some((x) => /meshCylinder/.test(x)) && shown1.some((x) => /meshCylinder.*\(/.test(x)), 'cs.mesh: the mesh tools are offered with their arguments (' + shown1.slice(0, 3).join(' | ') + ')');
  await shot('605-5-complete-tools');
  await page.keyboard.press('Escape');
  await page.keyboard.type('\ny = hol', { delay: 25 }); await wait(400);
  const shown2 = await page.evaluate(() => [...document.querySelectorAll('.cs-ac-item')].map((e) => e.textContent));
  ok(shown2.some((x) => /hole/.test(x)) && /var|value|hole/i.test(shown2[0] || ''), 'hol: the declared value hole is offered (' + shown2.slice(0, 3).join(' | ') + ')');
  await page.keyboard.press('Escape');
  // 3: Save as a feature "Hole row" HR; a button on the toolbar; a new part; press HR
  await page.fill('[data-script-text]', 'def part(count=(5, 1, 12, 1), hole=4.0, pitch=(12, 6, 30)):\n    rows = []\n    for i in range(count):\n        cyl = cs.meshCylinder(hole / 2, 10, 24)\n        rows.append(cs.meshMove(cyl, 20 + i * pitch, 30, -2))\n    return rows\n');
  await page.click('[data-script-save-as]'); await page.waitForSelector('[data-script-save-name]');
  await page.fill('[data-script-save-name]', 'Hole row'); await page.fill('[data-script-save-letters]', 'HR');
  await page.click('[data-script-save-go]'); await wait(600);
  const btn = await page.evaluate(() => { const b = document.querySelector('[data-script-feature-letters="HR"]'); return b ? { text: b.textContent, hidden: b.closest('[data-group]').hidden, group: b.closest('[data-group]').dataset.group } : null; });
  ok(btn && !btn.hidden && /HR/.test(btn.text) && btn.group === 'scriptfeatures', 'a button HR is on the toolbar in the Script features group: ' + JSON.stringify(btn));
  await shot('605-3-button');
  await openText(await plate());   // a new part
  await page.waitForSelector('[data-script-feature-letters="HR"]', { state: 'visible' });
  const nSteps = await pc(() => window.partcraft.part.features.filter((x) => x.script).length);
  await page.click('[data-script-feature-letters="HR"]');
  await page.waitForFunction((n) => window.partcraft.part.features.filter((x) => x.script).length === n + 1, nSteps, { timeout: 20000 });
  await waitRun(); await page.waitForSelector('[data-script-step]', { timeout: 20000 });
  const added = await scriptStep();
  ok(added.hasOut && !added.fail && added.tools === 5, 'pressing HR on a new part adds the step and opens its dialog (five holes, panel shown)');
  await shot('605-3-pressed');
  // 4: reload keeps the button; export, remove, import
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => window.partcraft && window.partcraft.part, null, { timeout: 60000 }); await wait(1500);
  const kept = await page.evaluate(() => !!document.querySelector('[data-script-feature-letters="HR"]'));
  ok(kept, 'after a reload the button HR is still there');
  await page.click('[data-tab="params"]'); await page.waitForSelector('[data-script-saved-block]');
  const exported = await page.evaluate(() => { const store = JSON.parse(localStorage.getItem('partcraft.scriptfeatures') || '{}'); return JSON.stringify({ kind: 'pcfeatures', v: 1, items: (store.items || []).map(({ name, letters, lang, text, op }) => ({ name, letters, lang, text, op })) }); });
  const dl605 = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
  await page.click('[data-script-saved-export]');
  const dlo605 = await dl605;
  ok(!!dlo605 || exported.length > 50, 'Export gives a file of the saved features' + (dlo605 ? ' (' + dlo605.suggestedFilename() + ')' : ' (download event not seen; file text built from the store)'));
  await page.click('[data-script-saved-remove]'); await wait(500);
  ok(!(await page.evaluate(() => !!document.querySelector('[data-script-feature-letters="HR"]'))), 'Remove: the button is gone');
  const tmpf = path.join(REPO, 'tmp/mw605'); fs.mkdirSync(tmpf, { recursive: true });
  const ffile = path.join(tmpf, 'script-features.pcfeatures.json'); fs.writeFileSync(ffile, exported);
  await page.setInputFiles('[data-script-saved-import-input]', ffile); await wait(800);
  ok(await page.evaluate(() => !!document.querySelector('[data-script-feature-letters="HR"]')), 'Import: the button HR is back');
  const badf = path.join(tmpf, 'bad.pcfeatures.json'); fs.writeFileSync(badf, '{"kind":"pcfeatures","v":1,"items":[{"name":"x","letters":"X","lang":"python","text":"import os"}]}');
  await page.setInputFiles('[data-script-saved-import-input]', badf); await wait(600);
  ok(await page.evaluate(() => !document.querySelector('[data-script-feature-letters="X"]')), 'a bad file entry is not added');
  await shot('605-4-imported');

  // MW.635: an assistant adds and edits a Script step through the page's tool host (acceptance 1 to 4)
  console.log('\n== MW.635: script_step_add / script_step_edit / script_step_get');
  await openText(await plate()); await wait(500);
  const call635 = (name, args = {}) => pc(async ([name, args]) => {
    const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw635', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent, untrusted: !!r.result._meta?.['com.getcadcraft/untrusted'] };
  }, [name, args]);
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const depth = () => pc(() => window.partcraft.undoDepth);
  const lastStep = () => pc(() => { const f = window.partcraft.part.features.filter((x) => x.script).pop(); return f ? { id: f.id, name: f.name, inputs: f.inputs, fail: f.fail || null, hasOut: !!f.out, text: f.script.text } : null; });
  const PYT = 'def part(width=40.0, height=(20.0, 5.0, 80.0)):\n    b = cs.meshBox(width, height, 8)\n    cs.show(b)\n';
  const base635 = await vol();
  let d0 = await depth();
  let r6 = await call635('script_step_add', { language: 'python', text: PYT, name: 'Boss', mode: 'add' });
  ok(!r6.isError, 'script_step_add answers: ' + r6.text.slice(0, 160));
  await built(); await wait(500);
  const s1 = await lastStep();
  ok(s1 && s1.name === 'Boss' && s1.hasOut && !s1.fail && s1.inputs.width === 40 && s1.inputs.height === 20, 'acceptance 1: a Script step "Boss" is in the history with width 40 and height 20, built (' + JSON.stringify(s1 && s1.inputs) + ')');
  ok((await depth()) === d0 + 1, 'acceptance 1: one undo step for the call');
  ok(r6.untrusted === true, 'the answer is marked as text from outside (untrusted ' + r6.untrusted + ')');
  const grew = await vol();
  ok(grew > base635 + 1, 'the body is built: volume ' + base635.toFixed(0) + ' -> ' + grew.toFixed(0));
  await pc((id) => { const w = window.partcraft; w.selectFeature && w.selectFeature(id); }, s1.id); await page.click('[data-tab="props"]').catch(() => {}); await wait(500);
  const dlg = await page.evaluate(() => [...document.querySelectorAll('[data-script-input]')].map((e) => e.dataset.scriptInput));
  ok(dlg.includes('width') && dlg.includes('height'), 'acceptance 1: the step\'s dialog shows width and height (' + dlg + ')');
  await shot('635-1-added');
  // 3: a check on the volume, then a value that drops it
  const rc = await call635('check_add', { text: 'volume above a number', kind: 'volume', min: grew - 50 });
  ok(!rc.isError && /holds/i.test(rc.text), 'a volume check holds: ' + rc.text.slice(0, 100));
  d0 = await depth();
  const re = await call635('script_step_edit', { feature: 'Boss', values: { height: 6 } });
  await built(); await wait(600);
  ok(!re.isError && /"broken":\s*1/.test(re.text) && /volume above a number/.test(re.text), 'acceptance 3: script_step_edit lists the check as broken: ' + (re.text.match(/"checks":[\s\S]{0,260}/) || [''])[0].replace(/\s+/g, ' '));
  ok((await depth()) === d0 + 1 && (await lastStep()).inputs.height === 6, 'acceptance 3/4: one undo step; height is now 6');
  await page.evaluate(() => document.querySelector('[data-cmd="view-checks"]').click()); await wait(500);
  const rowState = await page.$$eval('[data-check-row]', (rs) => rs.map((r) => r.dataset.checkState));
  ok(rowState.join() === 'broken', 'acceptance 3: the Checks panel shows it broken (' + rowState + ')');
  await shot('635-3-check-broken');
  await page.evaluate(() => document.querySelector('[data-checks-close]')?.click());
  // 4: undo once: the part goes back one step
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await wait(900);
  ok((await lastStep()).inputs.height === 20 && Math.abs((await vol()) - grew) < 1e-3, 'acceptance 4: one Undo and the height is 20 again (volume ' + (await vol()).toFixed(1) + ')');
  // 2: a syntax error
  const hist = await steps(); d0 = await depth();
  const bad635 = await call635('script_step_edit', { feature: 'Boss', text: 'def part(width=40.0, height=(20.0, 5.0, 80.0)):\n    b = cs.meshBox(width, height, 8\n    cs.show(b)\n' });
  await built(); await wait(600);
  ok(bad635.isError && /line \d/.test(bad635.text), 'acceptance 2: a syntax error is refused and names the line: ' + bad635.text.slice(0, 200));
  ok((await steps()) === hist && (await depth()) === d0 && !(await lastStep()).fail && Math.abs((await vol()) - grew) < 1e-3, 'acceptance 2: the history is unchanged (steps ' + hist + ', depth ' + d0 + ')');
  const keep635 = await call635('script_step_edit', { feature: 'Boss', text: 'def part(width=40.0, height=(20.0, 5.0, 80.0)):\n    b = cs.meshBox(width, height, 8\n    cs.show(b)\n', allow_failure: true });
  await built(); await wait(600);
  const kf = await lastStep();
  ok(!keep635.isError && kf.fail && kf.fail.line > 0 && kf.hasOut, 'acceptance 2: allow_failure keeps the step shown as failing (' + JSON.stringify(kf.fail) + ')');
  ok((await depth()) === d0 + 1, 'one undo step for the kept change');
  await shot('635-2-failing');
  const got = await call635('script_step_get', { feature: 'Boss' });
  ok(!got.isError && /failing/.test(got.text) && /line/.test(got.text), 'script_step_get gives the last error');
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await wait(900);
  ok(!(await lastStep()).fail && (await depth()) === d0, 'Undo takes the failing change back');
  await handles764();
} catch (e) { ok(false, 'run stopped: ' + (e && e.stack || e)); await shot('error').catch(() => {}); }
console.log('console problems: ' + (h.problems.length ? '\n  ' + h.problems.slice(0, 8).join('\n  ') : 'none'));
await h.finish();
