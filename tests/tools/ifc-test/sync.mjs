#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sync.mjs — copies cc-ifc (lib/ifc/*.js) byte for byte into each app that uses it: public_html/assets/apps/<app>/dev/ifc/.
 * Files that are no longer in lib/ifc are removed from the copies. Run it after every change to lib/ifc (session `ifc`
 * owns the library and the copies; the apps' own code never edits a copy).
 *
 *   node tools/ifc-test/sync.mjs [--check] [app …]      default apps: bimcraft detailcraft civilcraft
 *   (civilcraft since 0.7.1 71.24: its IFC import reads alignments, TINs and reference elements through cc-ifc)
 *   (partcraft cadcraft, and modelcraft until it opened IFC files in 0.16, since 0.11 IFC43.2: they only WRITE IFC4 and move it to IFC 4.3 with convert.js when the person picks that, so they
 *   carry the LIGHT set below (schema tables, the STEP reader, upgrade/convert, export-schema.js: 0.5 MB, loaded on first use), not the geometry code)
 *   --check   change nothing; exit 1 and list what differs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LIB = path.join(ROOT, 'lib/ifc');
const args = process.argv.slice(2);
const check = args.includes('--check');
const apps = args.filter((a) => !a.startsWith('--'));
export const LIGHT = ['partcraft', 'cadcraft'];
export const LIGHT_FILES = ['schema.js', 'schema-ifc2x3.js', 'schema-ifc4.js', 'schema-ifc4x3.js', 'step.js', 'model.js', 'upgrade.js', 'upgrade23.js', 'conform.js', 'convert.js', 'export-schema.js'];
const targets = apps.length ? apps : ['bimcraft', 'detailcraft', 'civilcraft', 'takeoffcraft', 'modelcraft', ...LIGHT];   // modelcraft has the full set: it opens IFC files (io/ifc-import.js)
// takeoffcraft since 0.8 SU.882 (ifc_PART_4): an IFC file's 4.3 infrastructure quantities, read through ifc43.js on first use

const allFiles = fs.readdirSync(LIB).filter((n) => n.endsWith('.js')).sort();
let diff = 0;
for (const app of targets) {
  const files = LIGHT.includes(app) ? allFiles.filter((n) => LIGHT_FILES.includes(n)) : allFiles;
  const dir = path.join(ROOT, 'public_html/assets/apps', app, 'dev/ifc');
  if (!fs.existsSync(path.dirname(dir))) { console.error(app + ': no dev build'); diff++; continue; }
  if (!check) fs.mkdirSync(dir, { recursive: true });
  const have = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.js')) : [];
  const changed = [];
  for (const n of files) {
    const src = fs.readFileSync(path.join(LIB, n));
    const dst = path.join(dir, n);
    if (fs.existsSync(dst) && Buffer.compare(src, fs.readFileSync(dst)) === 0) continue;
    changed.push(n);
    if (!check) fs.writeFileSync(dst, src);
  }
  const stale = have.filter((n) => !files.includes(n));
  for (const n of stale) if (!check) fs.unlinkSync(path.join(dir, n));
  if (changed.length || stale.length) {
    diff++;
    console.log(app + ': ' + (check ? 'differs' : 'updated') + (changed.length ? ' — ' + changed.join(', ') : '') + (stale.length ? (check ? ' — stale: ' : ' — removed: ') + stale.join(', ') : ''));
  } else console.log(app + ': ok (' + files.length + ' files)');
}
process.exit(check && diff ? 1 : 0);
