#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw159-screw-sizes.mjs — holes sized by their screw (0.14 MW.159): the tables (rising columns, close < normal < loose,
 * counterbore wider than the head), the model through the file with and without `screw`, typed-over sizes, equations,
 * CraftScript text, a part without `screw` written back byte for byte, and the nut pocket's volume against the prism.
 *   node tools/partcraft-test/test-mw159-screw-sizes.mjs [--verbose]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');   // the English words
const [P, S, K, Z, PP, SC, D] = await Promise.all(['part.js', 'sketch.js', 'kernel.js', 'screw-sizes.js', 'params-part.js', 'script.js', 'drawing.js'].map((f) => import(DEV + f)));
const mod = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await mod.default(); M.setup();
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ---- the tables
const rises = (vals) => vals.every((v, i) => i === 0 || v > vals[i - 1]);
const col = (table, i) => Z.SCREW_SIZES.filter((s) => table[s] !== undefined).map((s) => (i === null ? table[s] : table[s][i]));
for (const i of [0, 1, 2]) ok(rises(col(Z.CLEARANCE, i)), 'clearance column ' + i + ' rises');
for (const i of [0, 1]) { ok(rises(col(Z.CAP_HEAD, i)), 'cap head column rises'); ok(rises(col(Z.HEX_NUT, i)), 'nut column rises'); }
ok(rises(col(Z.FLAT_HEAD, null)), 'flat head rises');
ok(Z.SCREW_SIZES.every((s) => Z.CLEARANCE[s] && Z.CAP_HEAD[s] && Z.HEX_NUT[s]), 'every size has clearance, cap head and nut');
ok(Z.SCREW_SIZES.filter((s) => !Z.FLAT_HEAD[s]).join() === 'M2,M2.5,M24', 'flat head: every size but M2, M2.5, M24');
ok(Z.SCREW_SIZES.every((s) => { const [a, b, c] = Z.CLEARANCE[s], n = Z.nominalOf(s); return n < a && a < b && b < c; }), 'nominal < close < normal < loose');
ok(Z.SCREW_SIZES.every((s) => Z.screwValues({ kind: 'cbore', screw: s }).cboreD > Z.CAP_HEAD[s][0] && Z.screwValues({ kind: 'cbore', screw: s, fit: 'loose' }).cboreD > Z.CLEARANCE[s][2]), 'counterbore wider than the head and the loose hole');
ok(Z.SCREW_SIZES.filter((s) => Z.insertHole(s)).join() === 'M2,M2.5,M3,M4,M5,M6,M8' && Z.SCREW_SIZES.filter((s) => Z.selfTapHole(s) !== null).length === 7, 'starting values M2 to M8 only');
ok(rises(Z.SCREW_SIZES.filter((s) => Z.insertHole(s)).map((s) => Z.insertHole(s)[0])), 'insert holes rise');
ok(JSON.stringify(Z.screwValues({ kind: 'cbore', screw: 'M4' })) === '{"d":4.5,"cboreD":7.5,"cboreDepth":4.4}', 'M4 counterbore 4.5 / 7.5 / 4.4');
ok(Z.screwValues({ kind: 'csink', screw: 'M4' }).csinkD === 8.96 && Z.screwValues({ kind: 'csink', screw: 'M2' }) === null, 'M4 countersink 8.96; M2 has no table');
ok(JSON.stringify(Z.screwValues({ kind: 'nut', screw: 'M3', gap: 0.2 })) === '{"d":3.4,"nutAF":5.9,"nutDepth":2.6}', 'M3 nut pocket 3.4 / 5.9 / 2.6');
ok(JSON.stringify(Z.screwValues({ kind: 'insert', screw: 'M3' })) === '{"d":4,"depth":5.5}' && Z.screwValues({ kind: 'selftap', screw: 'M4' }).d === 3.4, 'M3 insert 4 × 5.5; M4 into plastic 3.4');

// ---- a 40 × 40 × 10 block with three points on top
function block(props = {}) {
  const part = P.newPart('Block');
  const r = S.newSketch(); S.addRect(r, [-20, -20], [20, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
  const pts = S.newSketch(); for (const x of [-12, 0, 12]) S.addPoint(pts, x, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, ...props });
  return { part, hole };
}
const holeOf = (part) => part.features.find((f) => f.type === 'hole');
const reread = (part) => P.readPart(P.toJSON(part));

// without a screw: exactly as before, byte for byte
for (const kind of ['simple', 'cbore']) {
  const { part } = block({ kind });
  const a = P.toJSON(reread(part)), b = P.toJSON(P.readPart(a));
  const h = JSON.parse(a).features.find((f) => f.type === 'hole');
  ok(a === b && Object.keys(h).join() === 'id,type,name,sketch,kind,d,depth,through,cboreD,cboreDepth,reverse' && JSON.parse(a).version < 14, kind + ' hole without a screw: nothing new written, same bytes again');
}
// with a screw: sizes from the table, typed ones kept
{
  const { part, hole } = block({ kind: 'cbore' });
  Z.setScrew(hole, 'M4');
  ok(hole.d === 4.5 && hole.cboreD === 7.5 && hole.cboreDepth === 4.4, 'picking M4 fills the three');
  hole.fit = 'loose'; Z.applyScrew(hole); ok(hole.d === 4.8, 'loose 4.8');
  hole.cboreD = 9; Z.typeOver(hole, 'cboreD');
  let back = holeOf(reread(part));
  ok(back.screw === 'M4' && back.fit === 'loose' && back.cboreD === 9 && back.typed.join() === 'cboreD' && back.d === 4.8, 'typed 9 survives the file, marked');
  Z.backToTable(back, 'cboreD'); ok(back.cboreD === 7.5 && back.typed === undefined, 'Back to table');
  const j = JSON.parse(P.toJSON(part)); j.features.find((f) => f.type === 'hole').d = 99;
  ok(holeOf(P.readPart(j)).d === 4.8, 'a size not typed over is read from the table');
  Z.setScrew(hole, null); ok(!('screw' in hole) && !('fit' in hole) && !('typed' in hole) && hole.cboreD === 9, 'None: the numbers stay, the screw goes');
}
// M2 countersink keeps what was there
{
  const { hole } = block({ kind: 'simple', d: 6, csinkD: 12, csinkAngle: 90, size: 'M6', threadDepth: null });
  Z.setScrew(hole, 'M4'); Z.setHoleKind(hole, 'csink'); ok(hole.csinkD === 8.96 && hole.csinkAngle === 90 && hole.d === 4.5, 'M4 countersink');
  Z.setScrew(hole, 'M2'); ok(hole.csinkD === 8.96 && hole.d === 4.5 && Z.screwValues(hole) === null, 'M2: no table, values kept');
}
// bad fields are refused in words
for (const [k, v, re] of [['screw', 'M7', /screw size is bad/], ['fit', 'tight', /fit is bad/], ['typed', ['name'], /typed-over sizes is bad/], ['gap', -1, /gap round the nut is bad/], ['turn', 'x', /turn is bad/], ['nutAF', 0, /width is bad/], ['nutDepth', 0, /depth is bad/]]) {
  const { part } = block(); const j = JSON.parse(P.toJSON(part)); holeOf(j)[k] = v;
  let msg = ''; try { P.readPart(j); } catch (e) { msg = e.message; }
  ok(re.test(msg), `bad ${k} refused ("${msg}")`);
}
// the new kinds
{
  const { part, hole } = block();
  Z.setHoleKind(hole, 'insert'); ok(hole.screw === 'M3' && hole.d === 4 && hole.depth === 5.5 && hole.through === false, 'Insert starts at M3, blind');
  ok(P.fileVersion(part) === 14 && holeOf(reread(part)).kind === 'insert', 'a new hole type says file version 14 and reads back');
  const r = K.regenerate(part, M); ok(r.results.get(hole.id).status === 'ok', 'insert holes build');
}
// nut pocket volume: block − 3 × (hexagon prism + the hole below it, a faceted circle)
for (const turn of [0, 17]) {
  const { part, hole } = block();
  Z.setHoleKind(hole, 'nut'); hole.turn = turn;
  const r = K.regenerate(part, M);
  const n = Math.round((2 * Math.PI) / (2 * Math.PI / part.resolution));
  const plain = block({ d: 3.4 }); const rp = K.regenerate(plain.part, M);
  const circle = (16000 - rp.stats.volume) / 3 / 10;   // the faceted circle's area as the kernel cuts it
  const hex = (Math.sqrt(3) / 2) * 5.9 * 5.9;
  const want = 16000 - 3 * (hex * 2.6 + circle * (10 - 2.6));
  ok(r.results.get(hole.id).status === 'ok' && near(r.stats.volume, want, 1e-3) && n > 0, `nut pocket turn ${turn}: volume ${r.stats.volume.toFixed(4)} vs ${want.toFixed(4)}`);
  const flats = r.faces.filter((f) => f.name.startsWith(hole.id + '.nut:'));
  ok(flats.length === 18, 'six flats named at each of three points (' + flats.length + ')');
  const one = flats.filter((f) => f.name.startsWith(flats[0].name.replace(/_\d$/, '_'))), a = one[0];
  const opp = one.find((f) => f.n && a.n && f.n[0] * a.n[0] + f.n[1] * a.n[1] + f.n[2] * a.n[2] < -0.999);
  ok(!!opp && near(Math.abs((opp.o[0] - a.o[0]) * a.n[0] + (opp.o[1] - a.o[1]) * a.n[1] + (opp.o[2] - a.o[2]) * a.n[2]), 5.9, 1e-5), 'opposite flats 5.9 apart');
  const hs = D.partHoles(part, r);
  ok(hs.length === 3 && hs.every((h) => h.callout === 'Ø3.4 THRU, for M3, normal fit, NUT POCKET 5.9 A/F × 2.6'), 'nut callout: ' + hs[0]?.callout);
}
{
  const { part, hole } = block();
  Z.setHoleKind(hole, 'nut'); hole.nutAF = 3; Z.typeOver(hole, 'nutAF');
  ok(/wider across its flats/.test(K.regenerate(part, M).results.get(hole.id).message || ''), 'a pocket narrower than the hole is refused');
}
// an equation's number is kept
{
  const { part, hole } = block(); Z.setScrew(hole, 'M4');
  part.params = { vars: [{ name: 'dia', expr: '5' }], links: [{ target: hole.id + '.d', expr: 'dia' }] };
  const p2 = reread(part); PP.applyPartParams(p2);
  ok(holeOf(p2).d === 5 && Z.isTyped(holeOf(p2), 'd') && holeOf(reread(p2)).d === 5, 'an equation on the diameter wins over the table');
}
// CraftScript text
{
  const { part, hole } = block({ kind: 'cbore' }); Z.setScrew(hole, 'M5'); hole.cboreD = 12; Z.typeOver(hole, 'cboreD');
  const txt = SC.partToScript(part).text;
  ok(/\n  screw M5\n/.test(txt) && /\n  cboreD 12\n/.test(txt) && !/\n  d 5\.5\n/.test(txt), 'the script writes the screw and what is typed, not the table sizes');
  const edited = txt.replace('screw M5', 'screw M6');
  const back = holeOf(SC.scriptToPart(edited).part);
  ok(back.d === 6.6 && back.cboreD === 12 && back.cboreDepth === 6.4, 'changing the screw in the script changes the table sizes only');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
