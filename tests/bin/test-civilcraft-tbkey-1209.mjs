#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// s-2593 (2026-12-09): a packed page translates aria-label in place, so no code may find a toolbar group by its aria-label.
// Every group is keyed by data-tb-key; every command selector and group lookup uses it.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const D = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public_html/assets/apps/civilcraft/dev');
const rd = (f) => fs.readFileSync(path.join(D, f), 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const inp = rd('input-civilcraft.js');
ok(/const T = \(grp, cmd\) => `\.cv-tools \[data-tb-key="\$\{grp\}"\] \[data-cmd="\$\{cmd\}"\]`/.test(inp), 'T() finds a toolbar button by its group key');
ok(!/\[aria-label=/.test(inp.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\*/.test(l)).join('\n').replace(/\/\/.*$/gm, '')), 'input-civilcraft.js has no selector on aria-label');
ok(/<div class="cv-tool-group" role="group" aria-label="<\?= e\(\$__group\) \?>" data-tb-key="<\?= e\(\$__group\) \?>">/.test(rd('ui.inc')), 'ui.inc: every printed group carries data-tb-key = its key');
for (const [f, keys] of [['landscape/landscape-ui.js', ['Workspace', 'Landscape']], ['powerline/powerline-ui.js', ['Power lines']]]) {
  const s = rd(f);
  for (const k of keys) ok(new RegExp("'aria-label': '" + k + "', dataset: \\{[^}]*tbKey: '" + k + "'").test(s), f + ': group ' + k + ' has tbKey');
  ok(!/getAttribute\('aria-label'\)\s*(===|\))/.test(s.replace(/HIDE_IN_\w+\.includes\(g\.getAttribute\('aria-label'\)\)/g, 'X')) || !/\.cv-tool-group.*getAttribute\('aria-label'\)/.test(s), f + ': no group lookup by aria-label');
}
ok(!/HIDE_IN_\w+\.includes\(g\.getAttribute\('aria-label'\)\)/.test(rd('landscape/landscape-ui.js') + rd('powerline/powerline-ui.js')), 'HIDE_IN lists read tbKey');
ok(/groupNamed = .*dataset\.tbKey === key/.test(rd('landscape/landscape-ui.js')), 'groupNamed reads tbKey');
// every group key printed by ui.inc is one a selector can name, and no T() names a group that does not exist
const uiKeys = new Set([...rd('ui.inc').matchAll(/^\s+'(\w[\w ]*)' => \[/gm)].map((m) => m[1])); for (const k of ['File', 'Edit', 'View']) uiKeys.add(k); uiKeys.add('Landscape'); uiKeys.add('Power lines');
// (T('input.…') further down the file is a translated text, a local function of the same name)
const used = new Set([...inp.matchAll(/\bT\('(?!input\.)([^']+)'/g)].map((m) => m[1]));
ok([...used].every((g) => uiKeys.has(g)), 'every group named by T(): ' + [...used].join(', '));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
