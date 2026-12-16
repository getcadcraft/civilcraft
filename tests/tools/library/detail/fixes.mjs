/* SPDX-License-Identifier: Apache-2.0 */
/** fixes.mjs - real 3D and plan for older Library items that were published as plain boxes (2026-12-16). fx-<slice>.mjs files default-export [[regex, (a, name) => {...}], ...] like com-*.mjs; only names listed in fx-names.json are touched. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Acc } from './com-core.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAMES = new Set(JSON.parse(fs.readFileSync(path.join(HERE, 'fx-names.json'), 'utf8')));
const TABLES = [];   // [{ slice, table }]
const SLICE_OF = new Map();   // name -> slice (fx-lists/<slice>.json): a name is built only by its own slice's fx file, so a broad regex in one file cannot take another slice's names
for (const f of fs.readdirSync(path.join(HERE, 'fx-lists'))) for (const n of JSON.parse(fs.readFileSync(path.join(HERE, 'fx-lists', f), 'utf8'))) SLICE_OF.set(n, f.replace(/\.json$/, ''));
for (const f of fs.readdirSync(HERE).filter((x) => /^fx-.+\.mjs$/.test(x)).sort()) {
  try { const m = await import(pathToFileURL(path.join(HERE, f)).href); TABLES.push({ slice: f.replace(/^fx-|\.mjs$/g, ''), table: m.default || [] }); }
  catch (e) { console.error(`fixes: ${f} skipped: ${String(e.message).split('\n')[0]}`); }
}
export function fixDetail(base) {
  if (!NAMES.has(base.name)) return null;
  const own = SLICE_OF.get(base.name);
  for (const { slice, table } of TABLES) for (const [re, fn] of table) {
    if (own && slice !== own) continue;
    if (!re.test(base.name)) continue;
    const a = new Acc(base.body);
    fn(a, base.name);
    if (a.t.length < 12) continue;
    return a.out();
  }
  return null;
}
