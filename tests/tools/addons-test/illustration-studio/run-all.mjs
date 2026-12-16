/* SPDX-License-Identifier: Apache-2.0 */
// Runs the Node tests of the Illustration Studio add-on: node tools/addons-test/illustration-studio/run-all.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
for (const f of ['test-pure.mjs', 'test-commands.mjs', 'test-tools.mjs', 'test-tools2.mjs', 'test-appearance.mjs', 'test-artboards.mjs', 'test-formats.mjs', 'test-integration.mjs', 'test-polish.mjs', 'test-final.mjs']) {
  const r = spawnSync('node', [path.join(dir, f)], { encoding: 'utf8' });
  process.stdout.write(r.stdout + r.stderr);
  const m = /(\d+) passed, (\d+) failed/.exec(r.stdout);
  if (m) { pass += +m[1]; fail += +m[2]; } else fail++;
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
