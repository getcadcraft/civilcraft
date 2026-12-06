#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Build the hand-made sample bundle once (rule 13: kept, never rebuilt):
//   node tools/archicad-bundle/make-sample.mjs [--out <file>]
// → /var/www/CADCRAFT/testfiles/archicad-bundle/FZK-Haus.ccbundle.zip (skips when it exists).
// Sources: testfiles/samples/AC20-FZK-Haus.ifc (KIT, public), fixtures/pdf/kitchen-plan-sheet.pdf, fixtures/dwg/kitchen-equipment.dwg.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeZip, fzkManifest } from './test/bundle-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '../..');
const home = path.resolve(site, '..');
const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : path.join(home, 'testfiles/archicad-bundle/FZK-Haus.ccbundle.zip');
if (fs.existsSync(out)) { console.log('exists, kept:', out); process.exit(0); }
const ifc = path.join(home, 'testfiles/samples/AC20-FZK-Haus.ifc');
if (!fs.existsSync(ifc)) { console.error('missing', ifc); process.exit(2); }
const pdf = fs.readFileSync(path.join(site, 'fixtures/pdf/kitchen-plan-sheet.pdf'));
const dwg = fs.readFileSync(path.join(site, 'fixtures/dwg/kitchen-equipment.dwg'));
const zip = writeZip([
  { name: 'manifest.json', data: JSON.stringify(fzkManifest(), null, 2) },
  { name: 'model/AC20-FZK-Haus.ifc', data: fs.readFileSync(ifc) },
  { name: 'layouts/A-101.pdf', data: pdf, deflate: false },
  { name: 'layouts/A-101.dwg', data: dwg, deflate: false },
  { name: 'layouts/A-102.pdf', data: pdf, deflate: false },
]);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, zip);
console.log('wrote', out, zip.length, 'bytes');
