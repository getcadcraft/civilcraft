#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-export-on-save.mjs: MW.590 Export on every save: the file form round trip, the name pattern, a failing exporter does not stop the rest. node tools/partcraft-test/test-export-on-save.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const E = await import(DEV + '/export-on-save.js'), P = await import(DEV + '/part.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// the setting: cleaned, formats once each in order, a pattern with no {name} falls back
const c = E.cleanExportOnSave({ on: true, formats: ['pdf', 'step', 'step', 'x', 'dxf'], pattern: 'a/b' });
ok(c.on && c.formats.join() === 'step,pdf,dxf' && c.pattern === '{name}', 'clean: order, no repeats, unknown dropped, bad pattern -> {name}: ' + JSON.stringify(c));
ok(E.cleanExportOnSave({ on: true, formats: [] }).on === false, 'on with no format is off');
ok(E.cleanExportOnSave(null) === null && E.cleanExportOnSave([]) === null, 'not an object -> null');

// the name pattern
ok(E.fileNameFor('{name}', { name: 'Bracket' }, 'step') === 'Bracket.step', 'name only');
ok(E.fileNameFor('{name}-{sheet}', { name: 'Bracket', sheet: 'Sheet1' }, 'pdf') === 'Bracket-Sheet1.pdf', 'name and sheet');
ok(E.fileNameFor('{name}-{sheet}', { name: 'Bracket' }, 'stl') === 'Bracket.stl', 'empty sheet leaves no dangling dash');
ok(!/[\\/:]/.test(E.fileNameFor('{name}', { name: 'a/b:c\\d' }, 'step')), 'no path characters from the part name');

// the file form: round trip, version 54 only when on
const base = P.newPart('Block');
ok(!('exportOnSave' in JSON.parse(P.toJSON(base))) && JSON.parse(P.toJSON(base)).version < 54, 'unset: nothing written, version below 54');
const withIt = P.newPart('Block'); withIt.exportOnSave = { on: true, formats: ['step', 'pdf'], pattern: '{name}-{sheet}' };
const text = P.toJSON(withIt), j = JSON.parse(text);
ok(j.version === 54 && P.VERSION >= 54 && j.exportOnSave.formats.join() === 'step,pdf', 'on: version 54 and the setting in the file');
const back = P.readPart(text);
ok(back.exportOnSave && back.exportOnSave.on && back.exportOnSave.pattern === '{name}-{sheet}' && P.toJSON(back) === text, 'reopen: the same setting, same bytes');
const off = JSON.parse(text); off.exportOnSave.on = false;
ok(!P.readPart(JSON.stringify(off)).exportOnSave, 'a file with it off opens with none');
const junk = JSON.parse(text); junk.exportOnSave = 'x';
ok(!P.readPart(JSON.stringify(junk)).exportOnSave, 'a damaged setting is left out, the part opens');
let refused = false; try { const n = JSON.parse(text); n.version = P.VERSION + 1; P.readPart(JSON.stringify(n)); } catch { refused = true; }
ok(refused, 'a newer file is refused by its version');

// a failing exporter does not stop the others; the run never throws
const wrote = [];
const res = await E.runExportOnSave({ on: true, formats: ['step', 'stl', 'pdf', 'dxf'], pattern: '{name}-{sheet}' }, {
  name: 'Block',
  produce: async (f) => { if (f === 'stl') throw new Error('mesh broke'); if (f === 'dxf') return null; return { bytes: new Uint8Array([1, 2, 3]), sheet: f === 'pdf' ? 'Sheet1' : '' }; },
  write: async (file, bytes) => { if (/pdf$/.test(file)) throw new Error('disk full'); wrote.push(file + ':' + bytes.length); },
});
ok(wrote.join() === 'Block.step:3', 'only the step was written: ' + wrote);
ok(res.wrote === 1 && res.failed === 3 && res.files.find((f) => f.format === 'stl').error === 'mesh broke' && res.files.find((f) => f.format === 'pdf').error === 'disk full', 'each failure says why: ' + JSON.stringify(res.files));
ok((await E.runExportOnSave({ on: false, formats: ['step'] }, { produce: () => { throw new Error('no'); }, write: () => {} })).files.length === 0, 'off: nothing runs');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
