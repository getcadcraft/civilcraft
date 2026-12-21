#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-ts-part.mjs — MW.1096, `part` in a TypeScript script adds steps to the history, in the lab (/lab/partcraft, mesh kernel).
 * The Goal script on an empty part: a sketch, Plate, a hole, a pattern and a fillet, each an ordinary step; one Undo takes all
 * away, Redo brings them back; a refused third call (a hole off the plate) adds nothing and the console names the message and the
 * line; a misspelled option is stopped by the check; show(meshBox) still shows; a Script step with the same text adds no steps;
 * the saved partcraft.d.ts lists the calls.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1096 --lab --with public_html/assets/apps/partcraft/dev --timeout 600 -- tools/partcraft-test/browser-script-ts-part.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw1096/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot } = h;
const wait = (ms = 300) => page.waitForTimeout(ms);
const TA = '[data-cs-editor]';
const consoleText = () => pc(() => document.querySelector('[data-cs-console]').textContent);
const runIt = async () => {
  const n = (await consoleText()).length;
  await page.focus(TA); await page.keyboard.press('F5');
  await page.waitForFunction((n) => { const t = document.querySelector('[data-cs-console]').textContent.slice(n); return /Done in|line \d|Line \d|Added|Nothing was added/i.test(t) && !document.querySelector('[data-cs-panel]')?.classList.contains('is-busy'); }, n, { timeout: 90000 });
  await wait(1200); await built(); await wait(500);
  return (await consoleText()).slice(n);
};
const feats = () => pc(() => window.partcraft.part.features.map((f) => ({ id: f.id, type: f.type, name: f.name, fail: f.fail || null })));
const GOAL = "const s = part.sketch('top');\ns.rect(0, 0, 60, 40);\nconst plate = part.extrude(s, 6, { name: 'Plate' });\nconst h = part.hole({ on: plate, face: 'end', at: [10, 10], diameter: 5 });\npart.pattern(h, { kind: 'linear', count: 3, step: [20, 0] });\npart.fillet({ where: 'vertical', radius: 3 });\n";

console.log('\n== 1: the Goal script on an empty part');
await page.selectOption('[data-ws-select]', 'script').catch(async () => { await pc(() => window.partcraft.setWorkspace('script')); });
await page.waitForSelector('[data-cs-panel]', { timeout: 30000 });
await page.selectOption('[data-cs-lang]', 'ts');
await wait(9000);
const f0 = (await feats()).length, d0 = await pc(() => window.partcraft.undoDepth);
await page.fill(TA, GOAL);
let out = await runIt();
let fl = await feats();
console.log('  console:', out.replace(/\s+/g, ' ').slice(0, 300));
console.log('  features:', JSON.stringify(fl.map((f) => f.type + ':' + f.name)));
ok(/Added 6 steps/.test(out), 'the console says six steps were added');
ok(fl.length === f0 + 6 && ['sketch', 'extrude', 'sketch', 'hole', 'lpattern', 'fillet'].every((t, i) => fl[f0 + i]?.type === t), 'the history lists sketch, extrude, sketch, hole, pattern, fillet');
ok(fl.some((f) => f.name === 'Plate' && f.type === 'extrude'), 'the extrude is named Plate');
ok(fl.every((f) => !f.fail), 'no step fails');
// the editor's own save of the script text into the part is one step ("Edit script"); the six steps are ONE more
ok((await pc(() => window.partcraft.undoDepth)) === d0 + 2, 'the six steps are ONE undo step (depth ' + d0 + ' -> ' + await pc(() => window.partcraft.undoDepth) + ', one of them the script text saved)');
const solid = () => pc(() => { const m = window.partcraft.regen.mesh; if (!m) return null; const p = m.positions, ix = m.indices; let v = 0; for (let i = 0; i < ix.length; i += 3) { const A = ix[i] * 3, B = ix[i + 1] * 3, C = ix[i + 2] * 3; v += (p[A] * (p[B + 1] * p[C + 2] - p[B + 2] * p[C + 1]) - p[A + 1] * (p[B] * p[C + 2] - p[B + 2] * p[C]) + p[A + 2] * (p[B] * p[C + 1] - p[B + 1] * p[C])) / 6; } return Math.abs(v); });
const vol = await solid();
console.log('  volume', vol);
// 60 x 40 x 6 = 14400; three holes d5 through = -353.4; four rounded corners r3 = -4 * (1 - pi/4) * 9 * 6 = -46.4 (about 14000)
ok(vol && Math.abs(vol - (14400 - 3 * Math.PI * 6.25 * 6 - 4 * (1 - Math.PI / 4) * 9 * 6)) < 60, 'the part is a plate with three holes and rounded upright edges: ' + (vol && vol.toFixed(1)) + ' mm3');
await pc(() => window.partcraft.setWorkspace('design')); await wait(1500);
await shot('1-design');

console.log('\n== 2: each step opens in its own editor with the values of the script');
const vals = await pc(() => { const P = window.partcraft.part; const g = (t) => P.features.filter((f) => f.type === t); return { depth: g('extrude')[0].depth, d: g('hole')[0].d, count: g('lpattern')[0].count, spacing: g('lpattern')[0].spacing, r: g('fillet')[0].r, rule: g('fillet')[0].edgeRule, rect: g('sketch')[0].sketch.entities.length }; });
console.log('  values', JSON.stringify(vals));
ok(vals.depth === 6 && vals.d === 5 && vals.count === 3 && vals.spacing === 20 && vals.r === 3 && vals.rule === 'vertical', 'the steps hold the values of the script');
const rowOf = (type) => pc((t) => window.partcraft.part.features.find((f) => f.type === t)?.id, type);
const sid = await rowOf('sketch');
await page.dblclick('[data-id="' + sid + '"]');
await wait(900);
ok(await pc(() => window.partcraft.mode) === 'sketch', 'a double click on the sketch opens the sketch editor');
await pc(() => window.partcraft.exitSketch()); await wait(800); await built();
for (const type of ['hole', 'lpattern', 'fillet']) {
  const id = await rowOf(type);
  await page.click('[data-id="' + id + '"]'); await wait(500);
  await page.dblclick('[data-id="' + id + '"]'); await wait(500);
  const text = await pc(() => document.body.innerText);
  ok(await pc(() => window.partcraft.sel?.id) === id, type + ' opens in its own panel (selected ' + id + ')');
  await page.keyboard.press('Escape'); await wait(200);
}
await shot('2-props');

console.log('\n== 3: one Undo, one Redo');
const n1 = (await feats()).length;
await pc(() => document.activeElement?.blur());
await page.keyboard.press('Control+z'); await built(); await wait(800);
ok((await feats()).length === f0, 'one Undo leaves the part as it was (' + (await feats()).length + ' steps, was ' + f0 + ')');
await page.keyboard.press('Control+y'); await built(); await wait(800);
if ((await feats()).length !== n1) { await page.keyboard.press('Control+Shift+Z'); await built(); await wait(800); }
ok((await feats()).length === n1, 'Redo brings all the steps back (' + (await feats()).length + ')');
await page.keyboard.press('Control+z'); await built(); await wait(600);

console.log('\n== 4: a refused call adds nothing and names its line');
await pc(() => window.partcraft.setWorkspace('script')); await page.waitForSelector('[data-cs-panel]'); await wait(800);
const REFUSED = "const s = part.sketch('top');\ns.rect(0, 0, 60, 40);\nconst plate = part.extrude(s, 6, { name: 'Plate' });\nconst h = part.hole({ on: plate, face: 'end', at: [10, 10], diameter: 5 });\npart.fillet({ where: 'vertical', radius: 300 });\n";
const dBefore = await pc(() => window.partcraft.undoDepth), fBefore = (await feats()).length;
await page.fill(TA, REFUSED);
out = await runIt();
console.log('  console:', out.replace(/\s+/g, ' ').slice(0, 400));
ok(/Nothing was added/.test(out) && /line 5/i.test(out), 'the console names the refusal and line 5');
ok((await feats()).length === fBefore && await pc(() => window.partcraft.undoDepth) <= dBefore + 1, 'no step was added (' + (await feats()).length + ' steps; undo depth ' + await pc(() => window.partcraft.undoDepth) + ')');
ok(await pc(() => document.querySelector('.cs-ed').csEditor.errorLine) === 5, 'line 5 is marked in the editor');
await shot('4-refused');

console.log('\n== 5: a misspelled option is stopped by the check');
await page.fill(TA, "const s = part.sketch('top');\ns.rect(0, 0, 60, 40);\nconst plate = part.extrude(s, 6);\npart.hole({ on: plate, face: 'end', at: [10, 10], diametre: 5 });\n");
out = await runIt();
console.log('  console:', out.replace(/\s+/g, ' ').slice(0, 300));
ok(/diametre/.test(out) && /4/.test(out) && (await feats()).length === fBefore, 'the check names diametre at line 4 and nothing runs');

console.log('\n== 6: show(meshBox) still shows, a script without part is unchanged');
await page.fill(TA, "show(meshBox(10, 20, 5));\nconst s = part.sketch('top');\ns.rect(0, 0, 20, 20);\npart.extrude(s, 4, { name: 'Block' });\n");
out = await runIt();
ok(/Added 2 steps/.test(out) && await pc(() => document.body.innerText.includes('Shown')), 'the mesh is shown and the steps are added: ' + out.replace(/\s+/g, ' ').slice(0, 120));
await page.keyboard.press('Control+z'); await built(); await wait(500);
await page.fill(TA, 'const x = 6 * 7;\nprint(x);\n');
out = await runIt();
ok(/42/.test(out) && !/Added/.test(out), 'a script that never names part runs as before');

console.log('\n== 7: the same text as a Script step adds no steps');
const before = (await feats()).length;
await pc(() => { window.__notes = []; const el = document.querySelector('[data-status]'); new MutationObserver(() => { const m = el.textContent; if (m && window.__notes[window.__notes.length - 1] !== m) window.__notes.push(m); }).observe(el, { subtree: true, childList: true, characterData: true }); });
await page.fill(TA, GOAL);
await wait(300);
await page.click('[data-cs-use-feature]');
await page.waitForFunction(() => window.partcraft.part.features.some((x) => x.script), null, { timeout: 60000 });
await wait(6000); await built();
const after = await feats();
ok(after.length === before + 1 && after.filter((f) => ['hole', 'lpattern', 'fillet'].includes(f.type)).length === 0, 'the Script step is one step; no sketch, hole, pattern or fillet appeared (' + after.map((f) => f.type).join(',') + ')');
const allNoted = await pc(() => window.__notes);
console.log('  status lines:', JSON.stringify(allNoted).slice(0, 600));
const noted = allNoted.filter((x) => /only when it runs in the Script workspace/.test(x));
console.log('  step:', JSON.stringify(await pc(() => { const f = window.partcraft.part.features.find((x) => x.script); return f ? { fail: f.fail || null, out: !!f.out, lang: f.script.lang } : null; })));
ok(noted.length > 0, 'the one line says why: ' + (noted[0] || '').slice(0, 140));
await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await wait(500);

console.log('\n== 8: the type file');
await pc(() => window.partcraft.setWorkspace('script')); await page.waitForSelector('[data-cs-panel]'); await wait(800);
await page.click('[data-cs-pane="lib"]').catch(async () => { await page.getByRole('tab', { name: 'Library' }).click(); });
await page.waitForSelector('[data-cs-types-save]', { timeout: 30000 });
const [dts] = await Promise.all([page.waitForEvent('download'), page.click('[data-cs-types-save]')]);
const dpath = path.join(h.OUT, dts.suggestedFilename());
await dts.saveAs(dpath);
const d = fs.readFileSync(dpath, 'utf8');
ok(['sketch(plane', 'extrude(sketch', 'hole(options', 'pattern(seed', 'fillet(options'].every((x) => d.includes(x)), 'partcraft.d.ts lists part.sketch, extrude, hole, pattern, fillet');
ok(h.problems.length === 0, 'no console or page errors ' + h.problems.slice(0, 4).join(' | '));
await h.finish();
