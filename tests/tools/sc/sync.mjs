#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs — copies cc-sc (lib/sc/, 0.12 ORS4.46), the reader of .sc design files, into the apps that open them.
 * Every byte is the library's. Its STEP writer imports cc-nurbs's number and string writers from ../nurbs/, which tools/nurbs/sync.mjs copies.
 * `--check` fails (exit 1) when a copy differs.   node tools/sc/sync.mjs [--check] [app…]   apps: partcraft, modelcraft (no step.js: the exact-STEP writer needs cc-nurbs, which ModelCraft's reader does not use)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LIB = path.join(ROOT, 'lib/sc');
export const TARGETS = { partcraft: path.join(ROOT, 'public_html/assets/apps/partcraft/dev/sc'), modelcraft: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev/io/sc') };
export const SKIP = { modelcraft: ['step.js'] };
export const FILES = ['binary.js', 'body.js', 'build.js', 'cdt.js', 'eval.js', 'measure.js', 'predicates.js', 'read.js', 'step.js', 'tess.js'];

export const expected = () => new Map(FILES.map((f) => [f, fs.readFileSync(path.join(LIB, f), 'utf8')]));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), check = args.includes('--check');
  const names = args.filter((a) => !a.startsWith('--'));
  let bad = 0;
  for (const name of names.length ? names : Object.keys(TARGETS)) {
    const dir = TARGETS[name];
    if (!dir) { console.error(name + ': not a target (' + Object.keys(TARGETS).join(', ') + ')'); bad++; continue; }
    const changed = [];
    for (const [f, text] of expected()) {
      if ((SKIP[name] || []).includes(f)) continue;
      const dst = path.join(dir, f);
      if (fs.existsSync(dst) && fs.readFileSync(dst, 'utf8') === text) continue;
      changed.push(f);
      if (!check) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dst, text); }
    }
    if (changed.length && check) bad++;
    console.log(`${name}: ${changed.length ? (check ? 'DIFFERS' : 'updated') + ' — ' + changed.join(', ') : 'ok'} (${FILES.length - (SKIP[name] || []).length} files)`);
  }
  if (bad) process.exit(1);
}
