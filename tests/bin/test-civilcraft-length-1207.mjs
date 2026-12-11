#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-length-1207.mjs — FX.881: the numbers of the example "civil-alignment-length" (three PIs, radius 100 at PI 2), DOM-free,
 * and the model's reply to each edit (the read-out Properties shows is this value). Hand check: tangent 212.132 each, turn 90 deg,
 * T = R = 100, arc = pi/2 * 100 = 157.080; L = 2 * (212.132 - 100) + 157.080 = 381.34.
 *   node bin/test-civilcraft-length-1207.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const { formatStation } = await imp('units.js');
let pass = 0, fail = 0;
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

console.log('\nThe example numbers, one edit at a time (each edit is one undo step)');
const p = new Project();
p.change('add', (s) => { s.alignments.push({ id: 'a1', name: 'Alignment 1', start: 0, pis: [{ x: 6150000, y: 2080000, r: 0 }, { x: 6150150, y: 2080150, r: 0 }, { x: 6150300, y: 2080000, r: 0 }], pvis: [] }); });
const al = () => p.alignment(p.state.alignments[0]);
ok(near(al().length, 2 * Math.hypot(150, 150), 1e-6), 'three PIs, no curve: 424.26 (two tangents of 212.13)', al().length);
const set = (fn) => p.change('edit', (s) => fn(s.alignments[0]));
set((a) => { a.pis[0].x = 6150050; a.pis[0].y = 2080050; });
const stale = al().length;
set((a) => { a.pis[1].x = 6150200; a.pis[1].y = 2080200; });
set((a) => { a.pis[2].x = 6150350; a.pis[2].y = 2080050; });
ok(near(al().length, 2 * Math.hypot(150, 150), 1e-6), 'typed points, no radius yet: 424.26', al().length);
set((a) => { a.pis[1].r = 100; });
const L = 2 * (Math.hypot(150, 150) - 100) + Math.PI / 2 * 100;
ok(near(al().length, L, 1e-6) && near(al().length, 381.34, 0.005), 'radius 100 at PI 2: 381.34 ft', al().length);
ok(formatStation(al().end, 'ft') === '3+81.34', 'End station 3+81.34', formatStation(al().end, 'ft'));
ok(al().curves.length === 1 && near(al().curves[0].Lc, Math.PI / 2 * 100, 1e-6), 'one curve, arc length 157.08', al().curves.map((c) => c.Lc));
ok(!near(stale, al().length, 0.1), 'the length before the last edit is a different number (so a stale read-out is detectable)', stale);
p.undo(); ok(near(al().length, 424.26, 0.005), 'undo: back to 424.26 (no radius)', al().length);
p.redo(); ok(near(al().length, 381.34, 0.005), 'redo: 381.34', al().length);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
