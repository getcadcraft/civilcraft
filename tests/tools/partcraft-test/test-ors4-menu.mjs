#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** 0.12 ORS4 menu order (lane menu): the toolbars' order in the dev builds, the Simple layouts, and that the shared engine's new opt-in
 *  fields reach no released build. The browser checks are browser-ors4-menu.mjs (PartCraft) and browser-ors4-menu-apps.mjs (all eight). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(REPO, 'public_html/assets/apps');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// ---- PartCraft's toolbar
const ui = read('public_html/assets/apps/partcraft/dev/ui.inc');
const keys = [...ui.slice(ui.indexOf('$__tools = ['), ui.indexOf('];\n?>')).matchAll(/^    '(\w+)' => \[/gm)].map((m) => m[1]);
ok(JSON.stringify(keys) === JSON.stringify(['File', 'Edit', 'View', 'Sketch', 'Features', 'Drawing', 'Assembly']), 'ui.inc group order: ' + keys.join(', '));
const sw = ui.indexOf('class="pc-tool-group pc-ws"'), loop = ui.indexOf('foreach ($__tools');
ok(sw > loop && ui.lastIndexOf("$__group === 'Sketch'", sw) > loop, 'the workspace switcher is drawn before the Sketch group, after File, Edit and View');
ok(!/pc-menu-right/.test(ui), 'no menu near the left end opens leftward');
ok(read('public_html/assets/apps/partcraft/dev/workspaces-ui.js').includes("querySelector(':scope > input[data-file]')"), "a workspace's groups go after Design's");
const ad = read('public_html/assets/apps/partcraft/dev/workspace-partcraft.js');
for (const w of ['away: true', 'start: true', 'ribbonKey:', "'pcws:'", "'pcbtn:'"]) ok(ad.includes(w), 'the dev adapter has ' + w);

// ---- the other apps' classic toolbars: one line puts File, Edit and View first, each group keeping its key
for (const [app, order] of [['cadcraft', "['File', 'Edit', 'View']"], ['modelcraft', "['File', 'Edit', 'Camera']"], ['markupcraft', "['File', 'Edit']"], ['takeoffcraft', "['File', 'Edit', 'View']"], ['civilcraft', "['File', 'Edit', 'View']"], ['detailcraft', "['file', 'edit']"]]) {
  const s = read(`public_html/assets/apps/${app}/dev/ui.inc`), line = `$__tools = array_merge(array_flip(${order}), $__tools);`;
  ok(s.includes(line) && s.indexOf(line) < s.indexOf('foreach ($__tools as'), `${app}: ui.inc draws ${order} first`);
}
const bim = read('public_html/assets/apps/bimcraft/dev/ui.inc');
const bimOrder = [...bim.slice(bim.indexOf('data-toolbar hidden>'), bim.indexOf('data-modelbar')).matchAll(/data-tb-key="(\w+)"/g)].map((m) => m[1]).slice(0, 4);
ok(JSON.stringify(bimOrder) === '["File","Edit","Model","View"]', 'bimcraft classic toolbar: ' + bimOrder.join(', '));
// the ids saved docks and own layouts name are kept by each adapter that numbers groups by place
ok(read('public_html/assets/apps/cadcraft/dev/workspace-cadcraft.js').includes("WAS = ['File', 'Draw', 'Modify', 'Walls', 'Annotate', 'Parametric', 'Blocks', 'Sheets', 'Edit', 'View']"), 'cadcraft keeps tb0 … tb9');
ok(read('public_html/assets/apps/markupcraft/dev/workspace-markupcraft.js').includes("WAS = ['File', 'Select', 'Draw', 'Revise', 'Annotate', 'Measure', 'Edit']"), 'markupcraft keeps tb0 … tb6');
ok(read('public_html/assets/apps/modelcraft/dev/workspace-modelcraft.js').includes("WAS = ['ws', 'File', 'Draw', 'Modify', 'Organize', 'Edit', 'Camera']"), 'modelcraft keeps g1 … g6');
for (const a of ['bimcraft', 'takeoffcraft', 'detailcraft']) {
  const s = read(`public_html/assets/apps/${a}/dev/workspace-${a}.js`), at = (k) => s.indexOf(`['${k}', [`);
  ok(at('file') > 0 && at('file') < at('edit') && at('edit') < at('view'), `${a}: the layouts' groups start File, Edit, View`);
}

// ---- the Simple layouts: File first
const F = await import(pathToFileURL(path.join(REPO, 'public_html/assets/scripts/app-workspace-format.js')).href);
const T = await import(pathToFileURL(path.join(REPO, 'public_html/assets/scripts/app-workspace-tools.js')).href);
// Simple is one file for every app since 2026-12-03: a tool list per app under toolbox.tools.byApp
{ const byApp = F.importLayout(read('public_html/assets/layouts/simple.ccworkspace.json')).layout.blocks.find((b) => b.block === 'toolbox').tools.byApp;
  ok(Object.keys(byApp).length === 8, 'simple: a tool list for each of the eight apps');
  for (const [a, list] of Object.entries(byApp)) {
    const g = list.groups[0];
    ok(g.id === 'file' && g.tools[0] === 'file.new' && g.tools.includes('file.save') && g.tools.some((t) => /^file\.open/.test(t)), `simple (${a}): File (New, Open, Save) is first`);
  }
}

// ---- the engine's opt-in fields
const spec = { groups: [{ id: 'a', tools: ['x'] }, { id: 'b', tools: ['y'] }] };
const base = [{ id: 'a', tools: ['x'] }, { id: 'ws', tools: ['w'] }, { id: 'b', tools: ['y'] }, { id: 'own', tools: ['z'] }];
ok(T.shapeToolbox(base, spec).map((g) => g.id).join() === 'a,b', 'without follow a layout holds its own groups only, as before');
const followed = base.map((g) => (g.id === 'ws' ? { ...g, follow: 'a' } : g.id === 'own' ? { ...g, follow: true } : g));
ok(T.shapeToolbox(followed, spec).map((g) => g.id).join() === 'a,ws,b,own', 'follow: after the group it names, else at the end');
const eng = read('public_html/assets/scripts/app-workspace.js');
ok(/toolboxData\('toolbox'\)\.filter\(\(g\) => !g\.away\)/.test(eng) && /toolboxData\('toolrows'\)\.filter\(\(g\) => !g\.away\)/.test(eng), 'toolbox and tool rows leave away groups out');
// released builds share the engine: none of their adapters may set a new field, so the engine does for them what it did before
let n = 0;
for (const app of fs.readdirSync(APPS)) {
  if (!fs.statSync(path.join(APPS, app)).isDirectory()) continue;
  // pretest-12: 0.12 is the release that carries these fields and the Simple layouts (frozen 2026-11-29): only the releases before it must have none
  const before012 = (d) => { const [a, b] = d.split('.').map(Number); return a === 0 && b < 12; };
  for (const v of fs.readdirSync(path.join(APPS, app)).filter((d) => /^\d+(\.\d+)+$/.test(d) && before012(d))) {
    for (const f of fs.readdirSync(path.join(APPS, app, v)).filter((x) => /^workspace-.*\.js$/.test(x))) {
      n++;
      const s = fs.readFileSync(path.join(APPS, app, v, f), 'utf8');
      ok(!/\baway:\s*true|\{\s*away\s*\}|\bstart:\s*true|\bribbonKey\b|\bfollow:/.test(s), `${app}/${v}/${f} sets none of away, start, ribbonKey, follow`);
    }
    const mf = path.join(APPS, app, v, 'manifest.json');
    if (fs.existsSync(mf)) ok(!fs.readFileSync(mf, 'utf8').includes('"simple-'), `${app}/${v}: offers no Simple layout (their files changed)`);
  }
}
ok(n > 10, 'released adapters read: ' + n);
console.log(`ors4-menu: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
