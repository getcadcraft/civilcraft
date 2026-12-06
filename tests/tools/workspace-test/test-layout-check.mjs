#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// The layout checker's reduction (layout-check.mjs reduce): what counts as a missing command, from a small made-up audit. No browser.
//   node tools/workspace-test/test-layout-check.mjs
import { reduce } from './layout-check.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const reg = [
  { id: 'draw.line', group: 'draw', text: 'Line', keyOnly: false }, { id: 'draw.arc', group: 'draw', text: 'Arc', keyOnly: false },
  { id: 'edit.nudge', group: 'edit', text: 'Nudge', keyOnly: true }, { id: 'view.fit', group: 'view', label: 'input.cmd.view.fit', keyOnly: false },
  { id: 'mesh.weld', group: 'mesh', text: 'Weld', keyOnly: false }, { id: 'file.save', group: 'file', text: 'Save', keyOnly: false }, { id: 'tools.dist', group: 'tools', text: '', keyOnly: false },
];
const audit = { format: 'cadcraft-tool-audit', area: 'lab', taken: '2026-12-03T05:00:00.000Z', apps: {
  cadcraft: { version: 'dev', reg, layouts: { 'file:my-one': { commands: [
    { id: 'draw.line', how: 'command' }, { id: 'draw.arc', how: 'missing' }, { id: 'edit.nudge', how: 'missing' }, { id: 'view.fit', how: 'missing' },
    { id: 'mesh.weld', how: 'missing' }, { id: 'file.save', how: 'name', at: 'Save' }, { id: 'tools.dist', how: 'own' }, { id: 'not.in.registry', how: 'missing' }],
    modes: { 'mesh.weld': 'mesh' } } } },
  bimcraft: { version: 'dev', reg, layouts: { 'file:my-one': { skipped: 'did not mount', notes: ['ribbon: this app has no ribbon'] } } },
  partcraft: { errors: ['run boom'], layouts: {} },
  civilcraft: { version: 'dev', reg, layouts: { 'pro-cad1': { commands: [] } } },
} };
const out = reduce(audit, 'file:my-one', (slug, k) => (k === 'input.cmd.view.fit' ? 'Zoom to fit' : ''));
const cad = out.apps.cadcraft;
ok(out.format === 'cadcraft-layout-check' && out.area === 'lab' && out.taken === audit.taken, 'the reading says where and when it was taken');
ok(cad.ok && cad.commands === 7, 'an app the layout opens in is measured against its whole registry');
ok(JSON.stringify(cad.missing.map((m) => m.id)) === '["draw.arc","view.fit"]', 'missing = no tool, no own control, no control of the same name, not keyboard-only, not in another workspace (' + cad.missing.map((m) => m.id) + ')');
ok(cad.in_mode === 1 && cad.by_name === 1, 'a command with a tool in another workspace, and one reached by name, are counted apart');
ok(cad.missing[1].name === 'Zoom to fit' && cad.missing[0].name === 'Arc' && cad.missing[0].group === 'draw', 'a missing command carries its name (a word key is read from the app\'s words) and group');
ok(!out.apps.bimcraft.ok && /does not open/.test(out.apps.bimcraft.why) && /no ribbon/.test(out.apps.bimcraft.why) && out.apps.bimcraft.missing.length === 0, 'an app the layout does not open in is said so, with why, and counts nothing');
ok(!out.apps.partcraft.ok && /did not open/.test(out.apps.partcraft.why), 'an app that did not open for the check is said so');
ok(!out.apps.civilcraft.ok, 'an app where this layout was not measured is not counted as passing');
console.log(`${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
