#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-editpoints-rollback.mjs: an error thrown during Project.editPoints leaves nothing half done: not the state the
 * callback changed, not the surface TIN (kept outside the undo snapshots), not the point table. DOM-free, in Node.
 * The idea of the rollback is from getcadcraft/civilcraft PR #24 by dronov-dmitry.
 *   node bin/test-civilcraft-editpoints-rollback.mjs [--build dev] [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const { Project } = await mod('project.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const TIN = { pts: [[0, 0, 1], [10, 0, 2], [0, 10, 3]], tris: [[0, 1, 2]] };
function world() {
  const p = new Project();
  p.setPoints([1, 2, 3, 4].map((k) => ({ n: String(k), x: k * 10, y: (k % 2) * 10, z: 100 + k, d: 'GND' })), 'four');
  p.change('name it', (s) => { s.name = 'Site'; });
  return p;
}
const names = (p) => p.points.map((q) => q.n).join(',');
const threw = (f) => { try { f(); } catch { return true; } return false; };
const boom = () => { throw new Error('boom'); };

console.log('\n== the callback throws after it changed the state');
{
  const p = world(), steps = p.undoStack.length;
  ok(threw(() => p.editPoints('x', (_, s) => { s.name = 'Half done'; boom(); })), 'the error reaches the caller');
  ok(p.state.name === 'Site', 'the state is put back (' + p.state.name + ')');
  ok(p.undoStack.length === steps && names(p) === '1,2,3,4', 'no step, the points unchanged');
  p.editPoints('rename point', (pts) => pts.map((q, i) => (i ? q : { ...q, n: '1a' })));
  p.undo();
  ok(p.state.name === 'Site' && names(p) === '1,2,3,4', 'the next edit and its undo carry nothing of the failed one (' + p.state.name + ')');
}
console.log('\n== a surface TIN taken out by the callback (what a JobXML import does) comes back');
for (const [how, end] of [['throws', boom], ['returns nothing', () => null]]) {
  const p = world();
  p.state.surface.tin = TIN;
  threw(() => p.editPoints('x', (_, s) => { s.surface.tin = null; return end(); }));
  ok(p.state.surface.tin === TIN, 'the callback ' + how + ': the TIN is still there');
}
console.log('\n== the error comes after the rows were being replaced');
{
  const p = world(), steps = p.undoStack.length;
  const bad = { n: '9', x: 1, y: 1, z: 1, get d() { return boom(); } };
  ok(threw(() => p.editPoints('x', (pts, s) => { s.name = 'Half done'; return [bad]; })), 'the error reaches the caller');
  ok(names(p) === '1,2,3,4', 'the point table is whole again (' + names(p) + ')');
  ok(p.state.name === 'Site' && p.undoStack.length === steps, 'the state too, and no step');
}
console.log('\n== an edit that succeeds is one step, as before');
{
  const p = world(), steps = p.undoStack.length;
  ok(p.editPoints('x', (pts, s) => { s.name = 'New'; return pts.slice(1); }) === true && p.undoStack.length === steps + 1, 'one step');
  p.undo();
  ok(p.state.name === 'Site' && names(p) === '1,2,3,4', 'undo puts it back');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
