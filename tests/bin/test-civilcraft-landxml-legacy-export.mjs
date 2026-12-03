#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// A LandXML file written by an earlier CivilCraft (six printed decimals) on a long, shallow curve is not exact to the
// printed precision. It must still open, with the "adjusted" note; a real conflict in the same file must still be refused.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public_html');
const app = path.join(root, 'assets/apps/civilcraft/dev');
const { imports } = JSON.parse(fs.readFileSync(path.join(app, 'manifest.json'), 'utf8'));
registerHooks({
  resolve(specifier, context, next) {
    const mapped = imports[specifier];
    if (mapped) return { url: pathToFileURL(path.join(root, mapped)).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const load = (file) => import(pathToFileURL(path.join(app, file)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(app, 'lang/en.json'), 'utf8')) });
const { readLandXml } = await load('landxml.js');

const legacy = fs.readFileSync(new URL('../fixtures/formats/civilcraft/landxml/legacy-six-decimal-r7000.landxml', import.meta.url), 'utf8');

test('an older CivilCraft export on an R 7000 m curve opens with the adjusted note', () => {
  const r = readLandXml(legacy);
  assert.equal(r.alignments.length, 1);
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /adjusted within the file's coordinate precision/);
});

test('the same file under another application name is still refused at the six-decimal bound', () => {
  const r = readLandXml(legacy.replace('name="CivilCraft" manufacturer="CadCraft"', 'name="Other" manufacturer="Other"'));
  assert.equal(r.alignments.length, 0);
  assert.match(r.notes[0], /skipped because its geometry or measured stations conflict/);
});

test('a CivilCraft file with a conflict above 5 mm is still refused', () => {
  const moved = legacy.replace('<PI>4950699.809177 648286.078289</PI>', '<PI>4950699.809177 648286.178289</PI>');
  assert.notEqual(moved, legacy);
  const r = readLandXml(moved);
  assert.equal(r.alignments.length, 0);
});
