#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fastener-check.mjs — 0.14 MW.569: fastener-check.js (preload, torque, thread engagement), DOM-free, no geometry.
 *   node tools/partcraft-test/test-fastener-check.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.resolve(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function runFastenerCheckTests({ ok, section }) {
  const I18N = await import(DEV + '/i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
  const C = await import(DEV + '/fastener-check.js'), PT = await import(DEV + '/shapes/parts.js'), MR = await import(DEV + '/mate-read.js');
  const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));
  const M = new Map(PT.partSizes('iso4017').map((z) => [z.size, z]));

  section('MW.569 classes and stress area');
  const c = C.classData('8.8');
  ok(c.tensile === 800 && c.yield === 640 && near(c.proof, 576), '8.8: tensile 800, yield 640, proof taken as 0.9 x yield = 576');
  ok(C.classData('4.6').yield === 240 && C.classData('10.9').yield === 900 && C.classData('12.9').yield === 1080, '4.6, 10.9, 12.9 yields from the number rule');
  const a2 = C.classData('A2-70'), a4 = C.classData('A4-80');
  ok(a2.tensile === 700 && a4.tensile === 800 && a2.proof === null && a4.yield === null, 'stainless: tensile in tens of MPa, no yield rule so no proof');
  ok(C.classData('9.9') === null && C.classData('nonsense') === null, 'unknown classes are refused');
  for (const [size, z] of M) {
    if (!['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', 'M16', 'M20', 'M24'].includes(size)) continue;
    ok(near(C.stressArea(z.d, z.P), Math.PI / 4 * (z.d - 0.9382 * z.P) ** 2), size + ' stress area from the formula: ' + C.stressArea(z.d, z.P).toFixed(2) + ' mm2');
  }
  ok(Math.abs(C.stressArea(8, 1.25) - 36.61) < 0.01 && Math.abs(C.stressArea(10, 1.5) - 57.99) < 0.02, 'M8 36.6 mm2, M10 58.0 mm2 (the textbook values)');

  section('MW.569 preload and torque');
  const m8 = M.get('M8');
  const r = C.checkScrew({ series: 'metric', d: m8.d, P: m8.P });
  ok(r.ok && r.cls === '8.8' && r.cond === 'dry' && r.share === 0.75, 'defaults: 8.8, dry, 0.75');
  ok(near(r.preload, 0.75 * 0.9 * 640 * C.stressArea(8, 1.25)) && Math.abs(r.preload - 15816) < 5, 'M8 8.8 preload about 15.8 kN: ' + r.preload.toFixed(0) + ' N');
  ok(near(r.torque, 0.2 * 8 * r.preload / 1000) && near(r.range[0], 0.75 * r.torque) && near(r.range[1], 1.25 * r.torque), 'torque = K d F, range +-25 %: ' + r.torque.toFixed(2) + ' N m');
  const o = C.checkScrew({ series: 'metric', d: 8, P: 1.25, cls: '12.9', cond: 'oiled', share: 0.9 });
  ok(near(o.preload, 0.9 * 0.9 * 1080 * C.stressArea(8, 1.25)) && near(o.torque, 0.15 * 8 * o.preload / 1000) && o.preload > r.preload, '12.9, oiled, share 0.9');
  ok(C.checkScrew({ d: 8, P: 1.25, cond: 'coated' }).K === 0.12, 'coated K 0.12');
  ok(C.checkScrew({ d: 8, P: 1.25, share: 0.95 }).share === 0.75 && C.checkScrew({ d: 8, P: 1.25, share: 0.4 }).share === 0.75, 'a share outside 0.5 to 0.9 falls back to 0.75');
  const ss = C.checkScrew({ series: 'metric', d: 8, P: 1.25, cls: 'A2-70' });
  ok(ss.preload === null && ss.torque === null && ss.notes.includes('fcheck.note.no_proof'), 'stainless: no preload or torque is invented');
  ok(C.checkScrew({ series: 'metric', d: 8, P: 1.25, cls: 'sae5' }).cls === '8.8', 'an inch grade on a metric screw is ignored');

  section('MW.569 inch');
  const i = PT.partSizes('asme-hex-bolt').find((z) => z.tpi);
  const ri = C.checkScrew({ series: 'inch', d: i.d, P: i.P });
  ok(ri.cls === 'sae5' && near(ri.proof, 85 * 6.894757) && near(ri.preload, 0.75 * 85 * 6.894757 * C.stressArea(i.d, i.P)) && ri.notes.includes('fcheck.note.inch'), 'SAE 5: proof 85 ksi, marked "check against your standard"');
  ok(near(C.checkScrew({ series: 'inch', d: i.d, P: i.P, cls: 'sae8' }).tensile, 150 * 6.894757), 'SAE 8 tensile 150 ksi');

  section('MW.569 thread engagement');
  const m10 = M.get('M10');
  const eng = (q) => C.checkScrew({ series: 'metric', d: m10.d, P: m10.P, tapped: true, ...q }).engagement;
  const steel = eng({ engaged: 10, tapYield: 250 });
  const As = C.stressArea(10, 1.5);
  ok(near(steel.internal, 800 * As / (0.6 * 250 * 0.5 * Math.PI * 10)) && near(steel.external, As / (0.6 * 0.5 * Math.PI * (10 - 0.64952 * 1.5))), 'steel: both lengths from the shear areas');
  ok(steel.needed === Math.max(steel.internal, steel.external, 8) && steel.state === 'short' && near(steel.short, steel.needed - 10), 'steel tapped, 10 mm there: short by the difference: needs ' + steel.needed.toFixed(2));
  const al = eng({ engaged: 30, tapYield: 276 });
  ok(al.state === 'ok' && al.internal > al.external, 'aluminium, 30 mm there: ok, the internal thread decides');
  const hard = eng({ engaged: 30, tapYield: 1e5 });
  ok(near(hard.needed, 8), 'never less than 0.8 d: ' + hard.needed);
  ok(eng({ engaged: 10, tapYield: 40 }).needed > steel.needed, 'a plastic needs more thread than steel');
  ok(eng({ engaged: 10, tapYield: null }).state === 'unknown', 'no material: unknown');
  const thr = C.checkScrew({ series: 'metric', d: 8, P: 1.25 });
  ok(thr.engagement.state === 'none' && thr.preload !== null, 'a through hole with a nut: no engagement, preload and torque shown');
  ok(C.tapYield('steel').yield === 250 && C.tapYield('aluminium').yield === 276 && C.tapYield('plastic').yield === 40 && C.tapYield('wood') === null, 'the three rows come from materials.js');

  section('MW.569 file form');
  const sp = MR.readStdPart({ family: 'iso4017', size: 'M8', length: 30, check: { cls: '12.9', cond: 'oiled', share: 0.8, tap: 'plastic', junk: 1 } });
  ok(JSON.stringify(sp.check) === JSON.stringify({ cls: '12.9', cond: 'oiled', share: 0.8, tap: 'plastic' }), 'one optional field, junk dropped');
  ok(MR.readStdPart({ family: 'iso4017', size: 'M8', length: 30 }).check === undefined && MR.readStdPart({ family: 'iso4017', size: 'M8', check: { cls: '99.9', cond: 'wet', share: 3 } }).check === undefined, 'absent or bad: no field (8.8, dry)');
  return {};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const verbose = process.argv.includes('--verbose');
  await runFastenerCheckTests({ ok: (c, m) => { if (c) { pass++; if (verbose) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } }, section: (s) => console.log('\n== ' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
