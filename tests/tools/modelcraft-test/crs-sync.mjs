#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * crs-sync.mjs — ModelCraft's copy of CivilCraft's coordinate systems (0.16 MW.1382: named systems in the add-on location calls).
 * CivilCraft's `crs.js` and its catalog `crs-db.json` are canonical; ModelCraft ships byte-identical copies. Never edit the copies.
 * The words crs.js shows come from ModelCraft's own language file, so every `crs.*` key crs.js uses is copied into
 * modelcraft/dev/lang/en.json (with its translator note) when it is missing there. The Point clouds add-on's copy under
 * modelcraft/dev/addons/ is another file, written by its own sync; this script never touches it.
 *   node tools/modelcraft-test/crs-sync.mjs           copy (files and missing keys)
 *   node tools/modelcraft-test/crs-sync.mjs --check   exit 1 when a copy differs or a key is missing (addon-location.mjs runs it)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FROM = path.join(REPO, 'public_html/assets/apps/civilcraft/dev'), TO = path.join(REPO, 'public_html/assets/apps/modelcraft/dev');
const check = process.argv.includes('--check');
const problems = [];

for (const f of ['crs.js', 'crs-db.json']) {
  const a = fs.readFileSync(path.join(FROM, f)), dst = path.join(TO, f);
  if (fs.existsSync(dst) && Buffer.compare(a, fs.readFileSync(dst)) === 0) continue;
  if (check) problems.push(f + ' differs from civilcraft/dev/' + f);
  else { fs.writeFileSync(dst, a); console.log('copied ' + f); }
}

const keys = [...new Set([...fs.readFileSync(path.join(FROM, 'crs.js'), 'utf8').matchAll(/\bt\('([A-Za-z0-9._]+)'/g)].map((m) => m[1]))];
const civ = JSON.parse(fs.readFileSync(path.join(FROM, 'lang/en.json'), 'utf8'));
const file = path.join(TO, 'lang/en.json');
let text = fs.readFileSync(file, 'utf8');
const own = JSON.parse(text);
const missing = keys.filter((k) => !(k in own) && k in civ);
if (missing.length) {
  if (check) problems.push('modelcraft lang/en.json lacks ' + missing.join(', '));
  else {
    // notes go at the head of "@context", words before the closing brace: the file's own layout stays
    const notes = missing.filter((k) => civ['@context']?.[k] && !own['@context']?.[k]).map((k) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(civ['@context'][k]) + ',\n').join('');
    text = text.replace(/("@context": \{\n)/, (m) => m + notes);
    const add = missing.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(civ[k])).join(',\n');
    text = text.replace(/\n\}\s*$/, () => ',\n' + add + '\n}\n');
    JSON.parse(text);
    fs.writeFileSync(file, text);
    console.log('added ' + missing.length + ' key(s) to modelcraft lang/en.json');
  }
}
if (check) {
  if (problems.length) { for (const p of problems) console.log('  FAIL ' + p); process.exit(1); }
  console.log('crs copies in step');
}
