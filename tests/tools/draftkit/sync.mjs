#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs (0.12 ORS4.13): CadCraft's text, table and hatch code, shared with other apps. The canonical files are CadCraft's own
 * (public_html/assets/apps/cadcraft/dev/): hatch.js (patterns, line clipping, the closed area round a point), tables.js and its
 * formula parser expr.js, mtext.js and dxf-decode.js. Each host carries byte-identical copies in <app>/dev/draftkit/ (nobody
 * edits a copy), plus two small shims (tools/draftkit/shims/) that stand for CadCraft's geom.js and i18n.js. The check also
 * fails when a canonical file starts to import something that is not shared. MW.658: BimCraft carries the pattern files only (patfile.js, hatch-lib.js, hatch-real.js with hatch.js). Run after a change to one of these files:
 *   node tools/draftkit/sync.mjs [--check] [--only=a.js,b.js] partcraft bimcraft
 * MW.655: font-list.js and font-picker.js too (the font dropdown, for PartCraft's sketch text), with shims for CadCraft's font.js and
 * pdf-textfont.js. --only copies just the named files (the import check still covers them all).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const FILES = ['hatch.js', 'tables.js', 'expr.js', 'mtext.js', 'dxf-decode.js', 'font-list.js', 'font-picker.js', 'patfile.js', 'hatch-lib.js', 'hatch-real.js'];
const SHIMS = ['geom.js', 'i18n.js', 'font.js', 'pdf-textfont.js'];
// Which of them each host carries. MW.658: BimCraft takes only the hatch pattern code (.pat files), not tables or fonts.
const WANTS = {
  partcraft: ['hatch.js', 'tables.js', 'expr.js', 'mtext.js', 'dxf-decode.js', 'font-list.js', 'font-picker.js', ...SHIMS],
  bimcraft: ['hatch.js', 'patfile.js', 'hatch-lib.js', 'hatch-real.js', 'geom.js'],
};
const HOSTS = Object.keys(WANTS);

const only = process.argv.slice(2).find((a) => a.startsWith('--only='))?.slice(7).split(',');
const args = process.argv.slice(2), check = args.includes('--check'), names = args.filter((a) => !a.startsWith('--'));
if (!names.length) { console.error('Name the host: node tools/draftkit/sync.mjs [--check] ' + HOSTS.join(' ')); process.exit(1); }
const sources = new Map([...FILES.map((f) => [f, path.join(APPS, 'cadcraft/dev', f)]), ...SHIMS.map((f) => [f, path.join(ROOT, 'tools/draftkit/shims', f)])]);
let diff = 0, bad = 0;
const exportsOf = (src) => new Set([...src.matchAll(/^export\s+(?:async\s+)?(?:const|function|class|let)\s+([A-Za-z0-9_]+)/gm)].map((m) => m[1])
  .concat([...src.matchAll(/^export\s*\{([^}]*)\}/gm)].flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()))));
for (const f of FILES) {
  const src = fs.readFileSync(sources.get(f), 'utf8');
  for (const m of src.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([^']+)'/gm)) {
    if (!sources.has(m[2])) { console.log('not shared: ' + f + ' imports ' + m[2]); bad++; continue; }
    const have = exportsOf(fs.readFileSync(sources.get(m[2]), 'utf8'));
    for (const n of m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) if (!have.has(n)) { console.log('missing: ' + f + ' wants ' + n + ' from ' + m[2]); bad++; }
  }
}
if (bad) process.exit(1);
for (const name of names) {
  if (!HOSTS.includes(name)) { console.error(name + ': not a host (' + HOSTS.join(', ') + ')'); process.exit(1); }
  const dir = path.join(APPS, name, 'dev/draftkit');
  if (!check) fs.mkdirSync(dir, { recursive: true });
  for (const [n, from] of sources) {
    if (!WANTS[name].includes(n) || (only && !only.includes(n))) continue;
    const want = fs.readFileSync(from), to = path.join(dir, n);
    if (fs.existsSync(to) && fs.readFileSync(to).equals(want)) continue;
    diff++;
    console.log((check ? 'differs: ' : 'copied: ') + name + '/dev/draftkit/' + n);
    if (!check) fs.writeFileSync(to, want);
  }
}
console.log(diff ? (check ? diff + ' differ' : diff + ' changed') : 'in sync');
process.exit(check && diff ? 1 : 0);
