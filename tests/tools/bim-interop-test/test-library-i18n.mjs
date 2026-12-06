#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// 0.6 WL.7 (session bim-interop): library items in other languages — libitem.js (both apps' copies), the PHP twin
// LibraryItemFormat agreeing with it (validation + hash), localized()/localizedItem(), the library repo's translations.
//   node tools/bim-interop-test/test-library-i18n.mjs        (runs `sudo -u www-data php` for the PHP side when root)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const REPO = path.resolve(ROOT, '../repos/library');
const L = await import(pathToFileURL(path.join(APPS, 'bimcraft/dev/libitem.js')).href);
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) pass++; else { fail++; console.log('  FAIL', what, extra === undefined ? '' : JSON.stringify(extra)); } };

console.log('== the copies');
ok(fs.readFileSync(path.join(APPS, 'bimcraft/dev/libitem.js')).equals(fs.readFileSync(path.join(APPS, 'cadcraft/dev/libitem.js'))), 'cadcraft/dev/libitem.js is byte-identical');

console.log('== validation');
const base = { format: 'cadcraft-library-item', format_version: 1, name: 'Sink', kind: 'fixture', category: 'plumbing/fixtures', description: 'A sink',
  plan: { layers: [], entities: [] }, body: null, params: { width: 600, elec: { volts: '120' } } };
const good = { ...base, i18n: { es: { name: 'Fregadero', params: { width: 'Ancho' } }, 'es-MX': { name: 'Tarja', description: 'Una tarja', type: 'Mueble sanitario', params: { 'elec.volts': 'Volts', 'attr:KCL-MFR': 'Fabricante' } }, 'zh-Hant-TW': { name: '水槽' }, 'es-419': {} } };
const cases = [
  ['good', good, true],
  ['no i18n', base, true],
  ['bad tag', { ...base, i18n: { Spanish: { name: 'x' } } }, false],
  ['bad tag case', { ...base, i18n: { 'es-mx': { name: 'x' } } }, false],
  ['unknown field', { ...base, i18n: { es: { title: 'x' } } }, false],
  ['not a string', { ...base, i18n: { es: { name: 5 } } }, false],
  ['too long', { ...base, i18n: { es: { name: 'x'.repeat(501) } } }, false],
  ['bad label key', { ...base, i18n: { es: { params: { 'a b': 'x' } } } }, false],
  ['list not object', { ...base, i18n: ['es'] }, false],   // an EMPTY list is {} to PHP, as for every object field
  ['41 languages', { ...base, i18n: Object.fromEntries(Array.from({ length: 41 }, (_, i) => ['x' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)), {}])) }, false],
];
for (const [label, doc, want] of cases) ok(L.validateItem(doc, { partial: true }).ok === want, 'JS ' + label + ' → ' + (want ? 'ok' : 'refused'), L.validateItem(doc, { partial: true }).errors);

console.log('== the PHP twin');
let php = null;
try {
  const out = execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/bim-interop-test/i18n-php.php')], { input: JSON.stringify(cases.map(([label, doc]) => ({ label, doc, partial: true }))), encoding: 'utf8' });
  php = JSON.parse(out.trim().split('\n').pop());
} catch (e) { console.log('  (PHP side skipped: ' + e.message.split('\n')[0] + ')'); }
if (php) {
  for (const [i, [label, , want]] of cases.entries()) ok(php[i].ok === want, 'PHP ' + label + ' → ' + (want ? 'ok' : 'refused'), php[i].errors);
  for (const [i, [label, doc, want]] of cases.entries()) if (want && label !== 'list not object') ok(php[i].hash === await L.itemHash(doc), 'same hash in JS and PHP: ' + label);
}

console.log('== localized()');
const es = L.localized(good, 'es-MX');
ok(es.name === 'Tarja' && es.description === 'Una tarja' && es.type === 'Mueble sanitario' && es.locale === 'es-MX', 'es-MX: its own words');
ok(es.label('width') === 'Ancho' && es.label('elec.volts') === 'Volts' && es.label('depth', 'Depth') === 'Depth', 'labels fall back tag by tag, then to the default');
const es2 = L.localized(good, 'es-AR');
ok(es2.name === 'Fregadero' && es2.description === 'A sink' && es2.type === null, 'es-AR → es, each field on its own');
ok(L.localized(good, 'zh-Hant-TW').name === '水槽' && L.localized(good, 'zh-Hant').name === 'Sink', 'longer tags only reach shorter ones, never the other way');
ok(L.localized(good, 'fr').translated === false && L.localized(good, 'fr').name === 'Sink', 'no translation: the item\'s own text');
ok(L.localized({ ...base, i18n: 'junk' }, 'es').name === 'Sink' && L.localized(null, 'es').name === '', 'junk i18n and no item do not throw');
const put = L.localizedItem(good, 'es-MX');
ok(put.name === 'Tarja' && put.description === 'Una tarja' && put.i18n === good.i18n && put.params === good.params && good.name === 'Sink', 'localizedItem: a copy with name and description, the original untouched');
ok(L.localizedItem(good, 'fr') === good, 'nothing translated: the same object');

console.log('== the apps');
const lv = fs.readFileSync(path.join(APPS, 'bimcraft/dev/library-view.js'), 'utf8'), lp = fs.readFileSync(path.join(APPS, 'cadcraft/dev/libpanel.js'), 'utf8');
ok(/L\.localizedItem\(it, locale\(\)\)/.test(lv) && /this\.host\.place\(\{ item: put/.test(lv) && /data-lib-original/.test(lv), 'BimCraft: detail in the page\'s language, places the localized item');
ok(/Li\.localizedItem\(item, locale\(\)\)/.test(lp) && /slug: slug \|\| String\(item\.name/.test(lp), 'CadCraft: places the localized item, the block named after the original');
for (const app of ['bimcraft', 'cadcraft']) {
  const en = JSON.parse(fs.readFileSync(path.join(APPS, app, 'dev/lang/en.json'), 'utf8')), esj = JSON.parse(fs.readFileSync(path.join(APPS, app, 'dev/lang/es-MX.json'), 'utf8'));
  ok(['libitem.v.locale', 'libitem.v.locales', 'libitem.v.label_key'].every((k) => k in en && k in esj), app + ': the new messages in en + es-MX');
}

console.log('== the library repo');
if (!fs.existsSync(REPO)) console.log('  (skipped: no library repo beside the site)');
else {
  const tr = JSON.parse(fs.readFileSync(path.join(REPO, 'translations/es-MX.json'), 'utf8'));
  let n = 0, bad = 0, missing = 0;
  for (const key of Object.keys(tr.items)) {
    const f = path.join(REPO, 'items', key, 'item.json');
    if (!fs.existsSync(f)) { missing++; continue; }
    const o = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (o.i18n?.['es-MX']?.name === tr.items[key].name) n++;
    if (!L.validateItem(o, { partial: true }).ok) bad++;
  }
  ok(missing === 0, 'every translated key names an item');
  ok(n === Object.keys(tr.items).length && bad === 0, n + ' items carry their es-MX names and validate');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
