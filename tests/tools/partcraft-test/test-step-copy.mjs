#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-step-copy.mjs — 0.14 MW.324: a past step of a part as a part of its own (step-copy.js) and `partcraft save-step`.
 *   node tools/partcraft-test/test-step-copy.mjs [--verbose]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const CLI = path.join(HERE, '../partcraft-cli/partcraft.mjs');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const I18N = await import(DEV + 'i18n.js');
const en = JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8'));
I18N.init({ locale: 'en', strings: en });
const P = await import(DEV + 'part.js');
const SC = await import(DEV + 'step-copy.js');

// six steps: sketch, extrude (depth = h), sketch, extrude (uses late), a hole-less pad, a last extrude (uses only "late")
const mk = () => {
  const p = P.newPart('Block');
  const add = (type, props) => P.addFeature(p, type, props);
  const s1 = add('sketch', {}), e1 = add('extrude', { sketch: s1.id, depth: 10 }), s2 = add('sketch', {}), e2 = add('extrude', { sketch: s2.id, depth: 5 }), s3 = add('sketch', {}), e3 = add('extrude', { sketch: s3.id, depth: 2 });
  void e1; void e2; void e3;
  p.material = { name: 'PLA', density: 1.24 };
  p.params = { vars: [{ name: 'h', expr: '10' }, { name: 'w', expr: '4' }, { name: 'late', expr: '2' }, { name: 'free', expr: '1' }, { name: 'twice', expr: 'late * 2' }],
    links: [{ target: 'f2.depth', expr: 'h' }, { target: 'f4.depth', expr: 'w' }, { target: 'f6.depth', expr: 'twice' }] };
  p.folders = [{ id: 'd1', name: 'Tail', first: 'f4', last: 'f6', open: true }];
  p.rollback = 5;
  return p;
};
const src = mk(), before = JSON.stringify(src);
const r = SC.stepCopy(src, 'f4');
ok(r.ok && r.part.features.map((f) => f.id).join() === 'f1,f2,f3,f4', 'steps up to and including the fourth');
ok(r.part.rollback === null, 'rollback cleared');
ok(r.name === 'Block at Extrude2' && r.part.name === r.name, 'name "<name> at <step>"');
ok(r.part.material?.name === 'PLA' && r.part.units === 'mm', 'material and units kept');
ok(r.part.features.some((f) => f.id === 'f3'), 'the sketch a kept step uses is kept');
ok(r.part.params.links.map((l) => l.target).join() === 'f2.depth,f4.depth', 'equations of dropped steps go');
const names = r.part.params.vars.map((v) => v.name).sort().join();
ok(names === 'free,h,w', 'late (read only by a later step, and twice) dropped; free (never read) kept; h, w kept: ' + names);
ok(JSON.stringify(src) === before, 'the source object is unchanged');
ok(r.part.folders?.length === 1 && r.part.folders[0].last === 'f4', 'a folder cut by the step ends at it');
ok(r.part.features !== src.features && r.part.features[1] !== src.features[1], 'a deep copy');
const back = P.readPart(JSON.parse(P.toJSON(r.part)));
ok(back.features.length === 4, 'the copy reads back as a part with four steps');
ok(SC.stepCopy(src, 3).ok && SC.stepCopy(src, '3').part.features.length === 3, 'by number: "3" is the third step');
ok(SC.stepCopy(src, 'Sketch3').part.features.length === 5, 'by name');
ok(!SC.stepCopy(src, 'nope').ok && SC.stepCopy(src, 'nope').reason === 'stepcopy.no_step', 'an unknown step is refused');
const bad = SC.stepCopy(src, 'f2', { refuse: (f) => f.id === 'f2' });
ok(!bad.ok && bad.reason === 'stepcopy.failed' && bad.vars.name === 'Extrude1', 'a failed step is refused and named');
ok(SC.stepCopy({ format: 'partcraft-assembly', features: [] }, 0).reason === 'stepcopy.no_assembly', 'an assembly is refused');
const odd = mk(); odd.params.vars.push({ name: 'bad', expr: '1 +' });
ok(SC.stepCopy(odd, 'f4').part.params.vars.some((v) => v.name === 'late'), 'an expression that cannot be read: every variable stays');
for (const k of ['stepcopy.no_step', 'stepcopy.failed', 'stepcopy.no_assembly']) ok(typeof en[k] === 'string', k + ' is in en.json');

// command line
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-step-'));
const f = path.join(dir, 'part.json'), o = path.join(dir, 'new.json');
fs.writeFileSync(f, P.toJSON(src));
const bytes = fs.readFileSync(f, 'utf8');
const run = (...a) => spawnSync('node', [CLI, ...a], { encoding: 'utf8', timeout: 60000 });
const refused = run('save-step', f, '--step', 'Extrude2', '--out', o);
ok(refused.status === 1 && /did not build/.test(refused.stdout) && !fs.existsSync(o), 'a step that failed to build (empty sketch) is refused, exit 1, nothing written');
const c = run('save-step', f, '--step', 'Extrude2', '--out', o, '--no-build');
ok(c.status === 0, 'save-step exits 0: ' + (c.stdout + c.stderr).slice(0, 200));
const w = JSON.parse(fs.existsSync(o) ? fs.readFileSync(o, 'utf8') : '{}');
ok(w.features?.length === 4 && w.name === 'Block at Extrude2' && w.rollback === null, 'the written file has the four steps');
ok(fs.readFileSync(f, 'utf8') === bytes, 'the source file is byte for byte the same');
ok(run('save-step', f, '--step', 'zzz', '--out', o).status === 2, 'unknown step: usage error (2)');
ok(run('save-step', f, '--step', '2').status === 2, 'no --out: usage error (2)');
fs.rmSync(dir, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
