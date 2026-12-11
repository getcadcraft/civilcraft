#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs (MW.61): cadcraft/dev/plot-tile-grid.js (the page grid, registration marks, labels and check ruler of a template printed
 * at full size) is canonical; PartCraft carries a byte-identical copy. Run it after every change (nobody edits the copy).
 *
 *   node tools/plottiles/sync.mjs [--check] [target …]
 *   targets: partcraft (partcraft/dev/)
 *   --check   change nothing; exit 1 and list what differs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const SRC = path.join(APPS, 'cadcraft/dev/plot-tile-grid.js');
export const TARGETS = { partcraft: path.join(APPS, 'partcraft/dev/plot-tile-grid.js') };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const names = args.filter((a) => !a.startsWith('--'));
  const want = fs.readFileSync(SRC);
  let bad = 0;
  for (const name of names.length ? names : Object.keys(TARGETS)) {
    const dst = TARGETS[name];
    if (!dst) { console.error(name + ': not a target (' + Object.keys(TARGETS).join(', ') + ')'); bad++; continue; }
    if (fs.existsSync(dst) && Buffer.compare(want, fs.readFileSync(dst)) === 0) { console.log(name + ': ok (1 file)'); continue; }
    bad++;
    if (check) console.log(name + ': differs — plot-tile-grid.js');
    else { fs.writeFileSync(dst, want); console.log(name + ': updated — plot-tile-grid.js'); }
  }
  process.exit(bad && (check || names.some((n) => !TARGETS[n])) ? 1 : 0);
}
