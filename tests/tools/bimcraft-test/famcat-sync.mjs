#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * famcat-sync.mjs — DC.123: the family category list is one JSON file (bimcraft/dev/family-categories.json). The app is plain ES modules
 * with no build step, so this script writes the same data as family-categories-data.js (what the app imports).
 *   node tools/bimcraft-test/famcat-sync.mjs           write family-categories-data.js
 *   node tools/bimcraft-test/famcat-sync.mjs --check   exit 1 when the .js is not the JSON's
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const json = JSON.parse(fs.readFileSync(path.join(APP, 'family-categories.json'), 'utf8'));
const text = '/* SPDX-License-Identifier: Apache-2.0 */\n/* Written by tools/bimcraft-test/famcat-sync.mjs from family-categories.json: edit the JSON, then run the script. */\nexport default ' + JSON.stringify(json, null, 1) + ';\n';
const out = path.join(APP, 'family-categories-data.js');
if (process.argv.includes('--check')) {
  const same = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === text;
  console.log(same ? 'family-categories-data.js is in step with the JSON' : 'DIFFERS: run node tools/bimcraft-test/famcat-sync.mjs');
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(out, text);
console.log('wrote ' + out + ' (' + json.categories.length + ' categories)');
