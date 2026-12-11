#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs — the DOM-free DXF reader as a shared library (0.12 DC.125, session cmp-partcraft).
 *
 * CadCraft's reader is the one copy of the logic. The smallest DOM-free entry that gives a DXF's entities is three files of
 * cadcraft/dev: dxf-decode.js (bytes -> text, code pages), dxf-binary.js (binary DXF -> text) and dxf-model.js (text -> the model:
 * blocks and their entities). None of them imports anything. This script COPIES them (never edits them):
 *   cadcraft/dev/<file>  ->  lib/dxfread/<file>  ->  each host's dev folder, dxfread/<file>
 * so every host runs byte-identical code; nobody edits a copy. (dxf-open.js stays in CadCraft: it pulls in i18n.js, textin.js and
 * the CBOR reader; a host that needs those wraps these three as partcraft/dev/dxf-sketch.js does.) When the owner of the
 * `dxf` lane moves the files into lib/dxfread for good, drop step 1 and keep step 2.
 *
 *   node tools/dxfread/sync.mjs [--check] [host …]        hosts: partcraft (default)
 *   --check   change nothing; exit 1 and list what differs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const SRC = path.join(APPS, 'cadcraft/dev');
const LIB = path.join(ROOT, 'lib/dxfread');
export const FILES = ['dxf-decode.js', 'dxf-binary.js', 'dxf-model.js'];
export const TARGETS = { partcraft: path.join(APPS, 'partcraft/dev/dxfread') };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), check = args.includes('--check');
  const hosts = args.filter((a) => !a.startsWith('--'));
  if (!hosts.length) hosts.push('partcraft');
  let diff = 0;
  const copy = (from, to, label) => {
    const src = fs.readFileSync(from);
    if (fs.existsSync(to) && Buffer.compare(src, fs.readFileSync(to)) === 0) return false;
    diff++; console.log(label + ': ' + (check ? 'differs' : 'updated'));
    if (!check) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, src); }
    return true;
  };
  for (const f of FILES) copy(path.join(SRC, f), path.join(LIB, f), 'lib/dxfread/' + f);
  for (const h of hosts) {
    if (!TARGETS[h]) { console.error(h + ': not a host (' + Object.keys(TARGETS).join(', ') + ')'); diff++; continue; }
    for (const f of FILES) copy(path.join(check ? SRC : LIB, f), path.join(TARGETS[h], f), h + '/dev/dxfread/' + f);
  }
  if (!diff) console.log('ok: ' + FILES.length + ' files, hosts ' + hosts.join(', '));
  if (check && diff) process.exit(1);
}
