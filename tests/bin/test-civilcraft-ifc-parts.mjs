#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-ifc-parts.mjs: PERF.79 (0.13). Save of a project past 2,000,000 points writes the IFC in parts and fingerprints and reads it in parts.
 *   1. entityNumbers() (ifc-native.js): the [sum, count] of the numbers of an entity read off the file's bytes is the value the parsed-parameters walk gets,
 *      to the last bit, on reals of every written shape (digits, a point alone, exponents, signs, more than 15 digits) and on a reference inside the list;
 *   2. productHashes() with the bytes path forced (bigBytes 1) = the parsed path, on a real IFC written by writePair;
 *   3. writePair in parts (bigFrom low, partsFrom 0) writes the same IFC text, the same fingerprint and the same project file as the one-string Save, byte for byte,
 *      on a terrain of 12,000 points, and the file reads back (readNative) with the same fingerprint, the embedded copy absent as in every parts Save;
 *   4. a file whose surface lists are over BIG_BYTES (a 40,000-point terrain: list entities of about 1.4 MB) takes the bytes path by itself and the fingerprint is
 *      the same as with the path forced off;
 *   5. what a changed coordinate does: one number of the TIN edited in the bytes changes the fingerprint (a hash of nothing would not).
 *   node bin/test-civilcraft-ifc-parts.mjs [--build dev|x.y]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await mod('project.js'), NA = await mod('ifc-native.js'), MD = await mod('ifc/model.js'), ST = await mod('ifc/step.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' -> ' + JSON.stringify(x).slice(0, 300) : '')); } };
const enc = (s) => new TextEncoder().encode(s);
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// 1. entityNumbers against the parsed walk
{
  const nums = ['0.', '1.', '-1.', '12.5', '-0.000001', '123456.789012', '-98765.4321', '0.1', '7', '-7', '+3.25', '1.5E3', '-2.5e-3', '1.E2', '12345678901234567.', '0.123456789012345678', '1234567890.123456', '1e22'.replace('e', 'E') + '.'.slice(0, 0)];
  for (let i = 0; i < 4000; i++) nums.push((rnd() < 0.5 ? '-' : '') + Math.floor(rnd() * 1e7) + '.' + String(Math.floor(rnd() * 1e6)).padStart(6, '0').replace(/0+$/, ''));
  const fix = nums.map((s) => (s.endsWith('.') && s.length > 1 ? s : s));
  const body = '(' + fix.map((s) => '(' + s + ',' + s + ')').join(',') + ')';
  const text = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('x'),'2;1');\nFILE_NAME('x.ifc','2026-01-01T00:00:00',(''),(''),'x','x','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n#1=IFCCARTESIANPOINT((1.5,2.25,-3.));\n#2=IFCCARTESIANPOINTLIST3D(" + body.replace(/\),\(/g, '),(') + ");\n#3=IFCTRIANGULATEDIRREGULARNETWORK(#2,$,.F.,((1,2,3),(4,5,6)),$,(0,0));\nENDSEC;\nEND-ISO-10303-21;\n";
  const bytes = enc(text), f = MD.IfcFile.open(bytes);
  // the parsed way, as productHashes' walk does it
  const walk = (id, memo = new Map()) => { if (memo.has(id)) return memo.get(id); let sum = 0, n = 0; const visit = (v) => { if (typeof v === 'number') { sum += v; n++; } else if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') { if ('ref' in v) { const [a, b] = walk(v.ref, memo); sum += a; n += b; } else if ('typed' in v) visit(v.value); } }; for (const v of f.params(id)) visit(v); memo.set(id, [sum, n]); return [sum, n]; };
  for (const id of [1, 2, 3]) {
    const r = f.rec(id), want = walk(id), got = NA.entityNumbers(bytes, f.ix.starts[r], f.ix.ends[r], (rid) => walk(rid));
    ok(got[0] === want[0] && got[1] === want[1], 'entityNumbers #' + id + ' = the parsed walk, to the last bit (' + want[1] + ' numbers)', [got, want]);
  }
  ok(Object.is(NA.entityNumbers(enc('(-0.0)'), 0, 6, () => [0, 0])[0] + 0, 0), 'a negative zero adds nothing');
  const odd = "('a''1.5',.T.,#9,IFCLENGTHMEASURE(2.),\"AB12\",*,$)";
  ok(NA.entityNumbers(enc(odd), 0, odd.length, () => [10, 3]).join() === '12,4', 'strings (with a doubled quote), enumerations, binary, references and typed values read as the walk does');
}

// the project: a terrain of N points on a grid with relief, a few figures kept
const projObj = (n) => ({ format: 'civilcraft-project', version: 1, name: 'ifc parts ' + n, units: 'ft', seq: 5, pointsFile: 'pts.csv',
  points: Array.from({ length: n }, (_, i) => { const x = 1000 + (i % 200) * 3 + rnd(), y = 2000 + Math.floor(i / 200) * 3 + rnd(); return [String(i + 1), x, y, 100 + Math.sin(x / 50) * 5 + Math.cos(y / 70) * 4, 'G']; }),
  surface: { descKeys: [], lineCodes: { on: false, begin: [], end: [], close: [] } }, display: { interval: 2, smooth: 'light' } });
const T = new Date('2026-12-04T10:00:00Z');

// 2 and 3: a 12,000-point terrain, written both ways
{
  const p = PJ.Project.fromJSON(projObj(12000)).project;
  const one = await NA.writePair(p, { stem: 'pp', now: T });
  NA.writePair.partsFrom = 0; NA.writePair.bigFrom = 500;
  let two, why = '';
  try { two = await NA.writePair(p, { stem: 'pp', now: T }); } catch (e) { why = e.stack; } finally { delete NA.writePair.partsFrom; delete NA.writePair.bigFrom; }
  const ifc2 = two && (typeof two.ifcText === 'string' ? two.ifcText : await two.ifcText.text());
  ok(two && /IFCTRIANGULATEDIRREGULARNETWORK/.test(ifc2) && one.ifcText.length > 400000, 'the terrain is a TIN of 12,000 points (' + one.ifcText.length + ' characters)', why);
  ok(two && two.entityHash === one.entityHash, 'the same element fingerprint as the one-string Save', [two?.entityHash, one.entityHash]);
  // the same Save in parts with the surface written as one string (bigFrom never reached): the file must be the same bytes as the one with the lists written in pieces
  NA.writePair.partsFrom = 0; NA.writePair.bigFrom = Infinity;
  let three; try { three = await NA.writePair(p, { stem: 'pp', now: T }); } finally { delete NA.writePair.partsFrom; delete NA.writePair.bigFrom; }
  const ifc3 = typeof three.ifcText === 'string' ? three.ifcText : await three.ifcText.text();
  ok(ifc2 === ifc3 && ifc2.length > 400000, 'the lists written in pieces make the same file, byte for byte, as the lists written as strings (' + ifc2.length + ' characters)', [ifc2.length, ifc3.length]);
  // and it is the one-string Save's file apart from the embedded copy (one property line, so the ids after it move by one): the TIN lines are the same
  const tin = (s) => s.split('\n').filter((l) => /IFCCARTESIANPOINTLIST3D|IFCTRIANGULATEDIRREGULARNETWORK/.test(l));
  ok(tin(one.ifcText).length === 2 && tin(one.ifcText).join('\n') === tin(ifc2).join('\n'), 'the coordinate list and the TIN lines are the same as the one-string Save\'s, byte for byte');
  const r = await NA.readNative(enc(ifc2));
  ok(r.native && r.native.jsonHash === two.jsonHash && r.native.entityHash === two.entityHash && r.current.all === two.entityHash && !r.native.jsonText, 'the parts file reads back: the same fingerprint, names the JSON by its hash, no embedded copy');
  // the bytes path forced = the parsed path, on this real file
  const f = MD.IfcFile.open(enc(ifc2));
  const viaBytes = NA.productHashes(f, { bigBytes: 1 }), viaParse = NA.productHashes(MD.IfcFile.open(enc(ifc2)), { bigBytes: Infinity });
  ok(viaBytes.all === viaParse.all && Object.keys(viaBytes.items).length === Object.keys(viaParse.items).length, 'productHashes: the bytes path and the parsed path give the same fingerprint on the real file', [viaBytes.all, viaParse.all]);
  ok(Object.keys(viaBytes.items).every((k) => viaBytes.items[k] === viaParse.items[k]), 'and the same fingerprint for each element');
  // the decision: both files, matching, no warning
  const dec = NA.decide({ ifc: { name: 'pp.ifc', native: r.native, current: r.current }, json: { name: 'pp.civilcraft', text: typeof two.jsonText === 'string' ? two.jsonText : await two.jsonText.text() } });
  ok(dec.open === 'json' && !dec.warnings.length, 'both files of the parts Save: the pair matches, the project opens, no warning', dec.warnings.map((w) => w.msg.key));
}

// 4 and 5: a 40,000-point terrain: its lists are over BIG_BYTES, the bytes path is taken by itself
{
  const p = PJ.Project.fromJSON(projObj(40000)).project;
  NA.writePair.partsFrom = 0;
  let two; try { two = await NA.writePair(p, { stem: 'big', now: T }); } finally { delete NA.writePair.partsFrom; }
  const ifc = typeof two.ifcText === 'string' ? two.ifcText : await two.ifcText.text();
  const bytes = enc(ifc), f = MD.IfcFile.open(bytes);
  const big = f.ix.ends.reduce((m, e, i) => Math.max(m, e - f.ix.starts[i]), 0);
  ok(big >= NA.BIG_BYTES, 'the largest entity of the 40,000-point file is ' + big + ' bytes (over BIG_BYTES ' + NA.BIG_BYTES + ')');
  const auto = NA.productHashes(f), off = NA.productHashes(MD.IfcFile.open(bytes), { bigBytes: Infinity });
  ok(auto.all === off.all && auto.all === two.entityHash, 'the fingerprint taken by the bytes path is the parsed one and the one Save wrote', [auto.all, off.all, two.entityHash]);
  // change one coordinate of the TIN in the bytes: the fingerprint moves
  const at = ifc.indexOf('IFCCARTESIANPOINTLIST3D((') + 30, s2 = ifc.slice(0, at) + (ifc[at] === '5' ? '6' : '5') + ifc.slice(at + 1);
  const moved = NA.productHashes(MD.IfcFile.open(enc(s2)));
  ok(moved.all !== auto.all, 'one digit changed inside the TIN list changes the fingerprint');
}
console.log(`test-civilcraft-ifc-parts: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
