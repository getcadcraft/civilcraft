#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-ts.mjs — MW.582, TypeScript scripts, in the lab (https://getcadcraft.com/lab/partcraft, mesh kernel).
 * The help page's bracket typed into the Script workspace (the arguments of extrude shown while typing) and run; a wrong
 * type that runs and a syntax error at its line; a TypeScript Script feature whose declared value is changed in the dialog;
 * save as .ts and open it again; partcraft.d.ts downloaded.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-script-ts.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw582/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot } = h;
const wait = (ms = 300) => page.waitForTimeout(ms);
const help = fs.readFileSync(path.join(REPO, 'public_html/assets/apps/partcraft/dev/help/craftscript-typescript.md'), 'utf8');
const BRACKET = /```\n([\s\S]*?)```/.exec(help)[1];
const TA = '[data-cs-editor]';
const consoleText = () => pc(() => document.querySelector('[data-cs-console]').textContent);
const volumeOfStep = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.script); if (!f?.out) return null; let v = 0; for (const tl of f.out.tools) { const p = tl.solid.positions, ix = tl.solid.indices; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; } } return v; });
const runIt = async () => {
  const n = (await consoleText()).length;
  await page.focus(TA); await page.keyboard.press('F5');
  await page.waitForFunction((n) => { const t = document.querySelector('[data-cs-console]').textContent.slice(n); return /Done in|line \d|Line \d/i.test(t) && !document.querySelector('[data-cs-panel]')?.classList.contains('is-busy'); }, n, { timeout: 60000 });
  await wait(500);
  return (await consoleText()).slice(n);
};

console.log('\n== 1: the bracket in the Script workspace');
await page.selectOption('[data-ws-select]', 'script').catch(async () => { await pc(() => window.partcraft.setWorkspace('script')); });
await page.waitForSelector('[data-cs-panel]', { timeout: 30000 });
await page.selectOption('[data-cs-lang]', 'ts');
await wait(9000);
await page.fill(TA, '');
await page.click(TA);
await page.keyboard.type('show(extr', { delay: 40 });
await wait(400);
const ac = await pc(() => document.querySelector('.cs-ac:not([hidden])')?.textContent || '');
ok(/extrude/.test(ac) && /profile, height, holes/.test(ac), 'typing "extr" offers extrude with its arguments: ' + ac.slice(0, 120));
await page.keyboard.press('Enter');
await page.keyboard.type('(outline, ', { delay: 40 });
await wait(500);
const sig = await pc(() => document.querySelector('.cs-sig:not([hidden])')?.textContent || '');
ok(/extrude\(profile, height, holes\)/.test(sig), 'inside extrude( the arguments stay on screen: ' + sig.slice(0, 140));
await shot('1-hint');
await page.fill(TA, BRACKET);
let out = await runIt();
ok(/Done in/.test(out) && !/error/i.test(out), 'the help page bracket runs: ' + out.replace(/\s+/g, ' ').slice(0, 160));
const shownText = await pc(() => document.body.textContent.includes('Shown'));
ok(shownText, 'the view lists what is shown');
await shot('1-bracket');

console.log('\n== 2: a wrong type is refused (MW.932); a syntax error names its line');
await page.fill(TA, "const n: number = 'six';\nprint(n + 1);\n");
out = await runIt();
ok(!/six1/.test(out) && /not assignable/.test(out), 'a string where a number is declared is refused: ' + out.replace(/\s+/g, ' ').slice(0, 160));
await page.fill(TA, 'const a = 1;\nconst b = 2;\nconst c = (a + ;\n');
out = await runIt();
ok(/3/.test(out) && /not expected/.test(out), 'the syntax error is said with its line: ' + out.replace(/\s+/g, ' ').slice(0, 160));
ok(await pc(() => document.querySelector('.cs-ed').csEditor.errorLine) === 3, 'line 3 is marked in the editor');
await shot('2-error');

console.log('\n== 4: save as .ts and open it again');
await page.fill(TA, BRACKET);
await wait(300);
const [dl] = await Promise.all([page.waitForEvent('download'), pc(() => window.partcraft.run?.('script-save')).then(async () => {}).catch(() => {}), (async () => { await wait(100); })()]).catch(() => [null]);
let file = dl;
if (!file) { [file] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="script-save"]').click())]); }
const name = file.suggestedFilename(), saved = path.join(h.OUT, name);
await file.saveAs(saved);
ok(/\.ts$/.test(name) && fs.readFileSync(saved, 'utf8') === BRACKET, 'Save writes ' + name + ' with the same text');
// the command's button can sit off screen in a ribbon layout: it is pressed where it is
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), pc(() => document.querySelector('[data-cmd="script-open"]').click())]);
await chooser.setFiles(saved);
await wait(800);
ok(await page.inputValue('[data-cs-lang]') === 'ts' && await page.inputValue(TA) === BRACKET, 'opened again: the same text, language TypeScript');

console.log('\n== the type file');
await page.click('[data-cs-pane="lib"]').catch(async () => { await page.getByRole('tab', { name: 'Library' }).click(); });
await page.waitForSelector('[data-cs-types-save]', { timeout: 30000 });
const [dts] = await Promise.all([page.waitForEvent('download'), page.click('[data-cs-types-save]')]);
const dpath = path.join(h.OUT, dts.suggestedFilename());
await dts.saveAs(dpath);
const d = fs.readFileSync(dpath, 'utf8');
ok(dts.suggestedFilename() === 'partcraft.d.ts' && d.includes('declare function extrude(profile: ClosedOutline, height: number') && d.includes('declare function meshBox('), 'partcraft.d.ts downloads (' + d.split('\n').length + ' lines)');
await page.click('[data-cs-pane="editor"]').catch(async () => { await page.getByRole('tab', { name: 'Editor' }).click().catch(() => {}); });

console.log('\n== 3: a Script feature in TypeScript');
const FEATURE = '// input thickness = 6 in 2..20 step 1\ndeclare const thickness: number;\nconst outline = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]];\nshow(extrude(outline, thickness));\n';
await page.fill(TA, FEATURE);
await wait(300);
await page.click('[data-cs-use-feature]');
await page.waitForFunction(() => { const f = window.partcraft.part.features.find((x) => x.script); return f && (f.out || f.fail); }, null, { timeout: 60000 });
await built(); await wait(500);
const step = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.script); return f ? { lang: f.script.lang, inputs: f.inputs, fail: f.fail || null, op: f.script.op } : null; });
let s = await step();
ok(s && s.lang === 'ts' && !s.fail && Math.abs((await volumeOfStep()) - 12000) < 1e-6, 'the step is TypeScript and builds 2000 x 6 = 12000 mm3 ' + JSON.stringify(s));
await page.click('[data-tab="props"]').catch(() => {});
await page.selectOption('select[data-script-op]', 'new').catch(async () => { await page.getByLabel(/Result/).selectOption('new').catch(() => {}); });
await built(); await wait(800);
const box = 'input[data-script-input="thickness"]:not([type="range"])';
await page.fill(box, '10'); await page.press(box, 'Enter');
await page.waitForFunction(() => window.partcraft.part.features.find((x) => x.script)?.inputs.thickness === 10, null, { timeout: 20000 });
await wait(2500); await built();
ok(Math.abs((await volumeOfStep()) - 20000) < 1e-6, 'thickness 10 in the dialog rebuilds: ' + await volumeOfStep() + ' mm3');
const mesh = await pc(() => { const m = window.partcraft.regen.mesh; if (!m) return null; const p = m.positions; let z = 0; for (let i = 2; i < p.length; i += 3) z = Math.max(z, p[i]); return { z, tris: m.indices.length / 3 }; });
ok(mesh && Math.abs(mesh.z - 10) < 1e-6, 'the body in the view is 10 mm thick ' + JSON.stringify(mesh));
ok(await pc(() => document.querySelector('[data-script-lang="ts"]')?.textContent) === 'TypeScript', 'the dialog says TypeScript');
await pc(() => window.partcraft.view.fit?.()); await wait(800);
await shot('3-feature');
ok(h.problems.length === 0, 'no console or page errors ' + h.problems.slice(0, 4).join(' | '));
await h.finish();
