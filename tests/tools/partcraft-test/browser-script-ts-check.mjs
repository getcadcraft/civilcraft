#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-ts-check.mjs — MW.932, TypeScript scripts checked before they run, in the lab (/lab/partcraft, mesh kernel).
 * An open triangle is underlined "profile is open" and Run refuses it; with .close() it runs and makes the prism; a typo in
 * an option name is underlined before running; a 200-line script checks in under 3 s after the first load; the compiler is
 * fetched only once a TypeScript script is there (other languages load nothing new).
 *   tools/gpu-remote/run.sh --session mw932 --lab -- tools/partcraft-test/browser-script-ts-check.mjs
 *   (the harness reads the build: add --with for public_html/assets/apps/partcraft/dev without help/, lang/ (but lang/en.json) and addons/)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw932/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ctx, ok, pc, shot } = h;
const wait = (ms = 300) => page.waitForTimeout(ms);
const asked = [];
ctx.on('request', (r) => asked.push(r.url()));
const vendor = () => asked.filter((u) => /\/vendor\/(typescript|manifold-3d)\//.test(u)).map((u) => u.replace(/.*\/vendor\//, ''));
const TA = '[data-cs-editor]';
const consoleText = () => pc(() => document.querySelector('[data-cs-console]').textContent);
const findings = () => pc(() => ({ list: document.querySelector('[data-cs-diags]:not([hidden])')?.textContent || '', squigs: [...document.querySelectorAll('[data-cs-squig]')].map((e) => ({ line: +e.dataset.csSquig, w: e.getBoundingClientRect().width, title: e.title })) }));
const runIt = async () => {
  const n = (await consoleText()).length;
  await page.focus(TA); await page.keyboard.press('F5');
  await page.waitForFunction((n) => /Done in|line \d/i.test(document.querySelector('[data-cs-console]').textContent.slice(n)), n, { timeout: 60000 });
  await wait(700);
  return (await consoleText()).slice(n);
};
await h.open();
await page.selectOption('[data-ws-select]', 'script').catch(async () => { await pc(() => window.partcraft.setWorkspace('script')); });
await page.waitForSelector(TA, { timeout: 30000 });
await wait(3000);

console.log('\n== other languages load nothing new');
await page.selectOption('[data-cs-lang]', 'craft');
await page.fill(TA, 'x = 1 + 1\n');
let out = await runIt();
ok(/Done in/.test(out) && !vendor().some((u) => /typescript/.test(u)), 'CraftScript runs and asks for no compiler (the app\'s own solid engine aside): ' + JSON.stringify(vendor()));

console.log('\n== 1: an open triangle is underlined and refused; closed it makes the prism');
await page.selectOption('[data-cs-lang]', 'ts');
const OPEN = 'const p = draw([0, 0]).lineTo([30, 0]).lineTo([15, 20]).lineTo([0, 0]);\nshow(extrude(p, 10));\n';
const t0 = Date.now();
await page.fill(TA, OPEN);
await page.waitForSelector('[data-cs-squig]', { timeout: 60000 });
console.log('  first check with the compiler loading: ' + (Date.now() - t0) + ' ms');
let f = await findings();
ok(f.squigs.length === 1 && f.squigs[0].line === 2 && f.squigs[0].w > 3 && /^profile is open/.test(f.squigs[0].title) && /Line 2: profile is open/.test(f.list), 'the profile is underlined while typing: ' + JSON.stringify(f));
ok(vendor().some((u) => /typescript.*typescript\.mjs/.test(u)), 'the compiler loaded for TypeScript: ' + JSON.stringify(vendor()));
await shot('1-open');
out = await runIt();
ok(/profile is open/.test(out) && !/Done in/.test(out), 'Run refuses: ' + out.replace(/\s+/g, ' ').slice(0, 160));
ok((await findings()).squigs.length === 1, 'the underline stays after the refused run');
ok(await pc(() => !/Shown/.test(document.querySelector('[data-cs-console]').textContent)), 'nothing was built');
await page.fill(TA, OPEN.replace(';\nshow', '.close();\nshow'));
await page.waitForFunction(() => !document.querySelector('[data-cs-squig]'), null, { timeout: 20000 });
out = await runIt();
ok(/Done in/.test(out) && !(await findings()).list, 'with .close() it runs: ' + out.replace(/\s+/g, ' ').slice(0, 120));
await wait(800);
await shot('2-prism');

console.log('\n== 2: a typo in an option name is underlined before running');
const before = (await consoleText()).length;
await page.fill(TA, 'show(extrude(rect(10, 10), { heigth: 5 }));\n');
await page.waitForSelector('[data-cs-squig]', { timeout: 20000 });
f = await findings();
ok(f.squigs.length === 1 && /heigth/.test(f.list) && /height/.test(f.list) && (await consoleText()).length === before, 'the typo is underlined, nothing ran: ' + f.list.slice(0, 220));
await shot('3-typo');

console.log('\n== 3: 200 lines');
const long = Array.from({ length: 50 }, (_, i) => `const w${i}: number = ${i + 1};\nconst p${i} = draw([0, 0]).lineTo([w${i}, 0]).lineTo([1, 1]).close();\nconst m${i} = extrude(p${i}, 2);\nshow(m${i});\n`).join('');
await page.fill(TA, '');
await wait(1500);
const t1 = Date.now();
await page.fill(TA, long + 'exturde(p0, 1);\n');
await page.waitForSelector('[data-cs-diags]:not([hidden])', { timeout: 20000 });
const ms = Date.now() - t1;
ok(ms < 3000 && /Line 201/.test((await findings()).list), `201 lines checked ${ms} ms after typing stopped (includes the 700 ms pause)`);
await page.fill(TA, long);
const t2 = Date.now();
out = await runIt();
ok(/Done in/.test(out), `the 200 lines check and run: ${Date.now() - t2} ms ` + out.replace(/\s+/g, ' ').slice(-80));

console.log('\n== cut and revolve in the worker');
await page.fill(TA, 'const b = extrude(rect(20, 20), 10);\nshow(cut(b, circle(4, [10, 10])));\nshow(revolve(rect(2, 5, [30, 0]), { angle: 270 }));\n');
await wait(1500);
out = await runIt();
ok(/Done in/.test(out) && vendor().some((u) => /manifold/.test(u)), 'cut() and revolve() run in the page: ' + out.replace(/\s+/g, ' ').slice(0, 160));
await wait(800);
await shot('4-cut-revolve');
ok(h.problems.length === 0, 'no console or page errors ' + h.problems.slice(0, 4).join(' | '));
await h.finish();
