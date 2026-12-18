#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.953: the toleranced dimensions Inventor and Creo parts store (dev/native-pmi/), against the numbers of the same NIST test parts.
//   node tools/partcraft-test/test-native-pmi.mjs
import fs from 'node:fs';
import { readCreoPmi } from '../../public_html/assets/apps/partcraft/dev/native-pmi/creo.js';
import { readInventorPmi, parseRuns } from '../../public_html/assets/apps/partcraft/dev/native-pmi/inventor.js';

const dir = new URL('../../testfiles/pmi-native/', import.meta.url);
const bytes = (n) => new Uint8Array(fs.readFileSync(new URL(n, dir)));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d ? ' - ' + d : '')); } };
const sig = (d) => `${d.type} ${d.value} ${d.upper !== undefined ? `[${d.lower},${d.upper}]` : `+${d.plus}/${d.minus}`}`;
const same = (got, want, m) => ok(JSON.stringify(got.map(sig).sort()) === JSON.stringify(want.slice().sort()), m, got.map(sig).sort().join(' | '));

// CTC-01: the eight toleranced dimensions of the NIST drawing
const ctc01 = ['diameter 35 [34.8,35.2]', 'diameter 25 +0.15/-0.15', 'diameter 35 +0.2/0', 'diameter 35 +0/-0.2', 'diameter 20 +0.05/-0.1', 'diameter 20 +0.1/-0.05', 'angle 60 +0.5/-0.5'];
const creo = readCreoPmi(bytes('nist_ctc_01_creo10.prt'));
ok(creo.unit === 'mm' && creo.unread === 0, 'Creo CTC-01: millimeters, nothing unread', JSON.stringify([creo.unit, creo.unread]));
same(creo.dims, [...ctc01, 'diameter 35 [34.8,35.2]'], 'Creo CTC-01 dimensions');
const inv = await readInventorPmi(bytes('INV_nist_ctc_01_asme1_2021.ipt'));
ok(inv.unit === 'mm' && inv.gtol === 4 && inv.datums === 2, 'Inventor CTC-01: units and the frames and datums it names', JSON.stringify([inv.unit, inv.gtol, inv.datums]));
same(inv.dims, ctc01, 'Inventor CTC-01 dimensions');   // the file draws the limit dimension once

const creo10 = readCreoPmi(bytes('nist_ftc_10_creo10.prt'));
ok(creo10.dims.length === 20 && creo10.unread === 0 && creo10.dims.some((d) => d.value === 2.5 && d.plus === 0.15), 'Creo FTC-10', String(creo10.dims.length));
const inv10 = await readInventorPmi(bytes('INV_nist_ftc_10_asme1_2021.ipt'));
ok(inv10.dims.length === 20 && inv10.dims.some((d) => sig(d) === 'diameter 2.5 +0.15/-0.15'), 'Inventor FTC-10', String(inv10.dims.length));

// drawn text forms, inches, radius
const p = parseRuns(['.50', 'R', '`', '.02', 'n', '1.000', '-', '.001', '.003', '+', '(', 'n', '1.000)', '150', 'n', '34.8 - 35.2', ' ', '35.2', 'n', '34.8']);
ok(p.dims.length === 3 && p.dims[0].type === 'radius' && p.dims[0].plus === 0.02 && p.dims[1].type === 'diameter' && p.dims[1].plus === 0.003 && p.dims[1].minus === -0.001 && p.dims[2].upper === 35.2, 'drawn text forms', JSON.stringify(p.dims));

// a file is untrusted: cut off and scrambled bytes are answered, not thrown
ok(readCreoPmi(new Uint8Array([1, 2, 3])) === null && (await readInventorPmi(new Uint8Array(600))) === null, 'not such a file → null');
for (const cut of [100, 5000, 200000]) { readCreoPmi(bytes('nist_ctc_01_creo10.prt').subarray(0, cut)); await readInventorPmi(bytes('INV_nist_ctc_01_asme1_2021.ipt').subarray(0, cut)); }
ok(true, 'cut files');
console.log(`test-native-pmi: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
