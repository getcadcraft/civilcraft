#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.488: the rules for a name typed at a section, elevation or callout marker (marker-names.js), no browser.
 *   node tools/bimcraft-test/marker-names-test.mjs */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const M = await import(pathToFileURL(path.join(DEV, 'marker-names.js')).href);
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' ' + JSON.stringify(d) : '')); } };
const secs = [{ id: 'g1', name: 'A' }, { id: 'g2', name: 'B' }];
ok(M.markerNameCheck('section', secs, 'g1', 'C').name === 'C', 'a free name is kept');
ok(M.markerNameCheck('section', secs, 'g1', 'A').name === 'A' && !M.markerNameCheck('section', secs, 'g1', 'A').key, 'its own name again is not a clash');
ok(M.markerNameCheck('section', secs, 'g1', ' b ').key === 'model.err.mk.dup.section', 'another section has it (blanks and case ignored)');
ok(M.markerNameCheck('elevation', [{ id: 'e1', name: '1' }, { id: 'e2', name: '2' }], 'e1', '2').key === 'model.err.mk.dup.elevation', 'an elevation clash says elevation');
ok(M.markerNameCheck('callout', [{ id: 'callout-1', name: 'Kitchen' }], 'callout-2', 'kitchen').key === 'model.err.mk.dup.callout', 'a callout clash says callout');
ok(M.markerNameCheck('section', secs, 'g1', '   ').key === 'model.err.mk.empty', 'empty is refused');
ok(M.markerNameCheck('section', secs, 'g1', 'Lobby east wing').name === 'Lobby ea', 'a section name is cut to 8 letters');
ok(M.cleanMarkerName('callout', 'x'.repeat(100)).length === 60, 'a callout name is cut to 60');
ok(M.cleanMarkerName('callout', 'a\u0000\n  b\t c') === 'a b c', 'controls and runs of blanks become one blank');
ok(M.cleanMarkerName('section', '\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}').length === 16, 'cut by letters, not halves of a pair (8 symbols)');
for (const k of ['model.mk.label', 'model.mk.renamed', 'model.err.mk.empty', 'model.err.mk.dup.section', 'model.err.mk.dup.elevation', 'model.err.mk.dup.callout']) {
  const en = JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8'));
  ok(typeof en[k] === 'string', 'lang key ' + k);
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
