#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs — lib/walls/ (the wall tool's recipes and the Hold block, 0.9 WT.2-WT.7, session walls-09) is canonical; each host carries a
 * byte-identical copy in <app>/dev/walls/ (nobody edits a copy). Run it after every change to lib/walls. Name the host:
 *   node tools/walls/sync.mjs [--check] bimcraft          (cadcraft: walls-plan-09; SuperCad Studio: its owner)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LIB = path.join(ROOT, 'lib/walls');
const HOSTS = ['bimcraft', 'cadcraft'];
// files only some hosts take: straight.js (chords) is for hosts with straight walls only; reline.js (walls-plan-10, FX.63) is CadCraft's so far.
// joins.js (the join record's rules) and square.js (the solver) go to every host since walls-join-10 (FX.60): BimCraft's wall-joins.js and wall-square.js
// only re-export its copies, so there is one set of rules and one solver
const ONLY = { 'straight.js': ['cadcraft'], 'curve-fit.js': ['bimcraft'] };   // curve-fit.js (MW.264) needs curved walls: BimCraft only. reline.js (FX.63: an end drag keeps the joined walls' direction) goes to every host
const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter((a) => !a.startsWith('--'));
if (!names.length) { console.error('Name the host: node tools/walls/sync.mjs [--check] bimcraft'); process.exit(1); }
let diff = 0;
for (const name of names) {
  if (!HOSTS.includes(name)) { console.error(name + ': not a host (' + HOSTS.join(', ') + ')'); diff++; continue; }
  const dir = path.join(ROOT, 'public_html/assets/apps', name, 'dev/walls');
  if (!check) fs.mkdirSync(dir, { recursive: true });
  const want = fs.readdirSync(LIB).filter((f) => f.endsWith('.js') && (!ONLY[f] || ONLY[f].includes(name)));
  for (const n of want) {
    const src = fs.readFileSync(path.join(LIB, n)), to = path.join(dir, n);
    if (fs.existsSync(to) && fs.readFileSync(to).equals(src)) continue;
    diff++;
    console.log((check ? 'differs: ' : 'copied: ') + name + '/dev/walls/' + n);
    if (!check) fs.writeFileSync(to, src);
  }
  if (fs.existsSync(dir)) for (const n of fs.readdirSync(dir)) if (n.endsWith('.js') && !want.includes(n)) { diff++; console.log((check ? 'stale: ' : 'removed: ') + name + '/dev/walls/' + n); if (!check) fs.rmSync(path.join(dir, n)); }
}
console.log(diff ? (check ? diff + ' differ' : diff + ' changed') : 'in sync');
process.exit(check && diff ? 1 : 0);
