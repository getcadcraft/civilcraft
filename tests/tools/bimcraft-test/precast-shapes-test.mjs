/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.1081: precast shapes from typed sizes (precast-shapes.js): areas by hand for all six kinds, every refusal,
 * validateProfile ok on every start shape.   timeout 60 node tools/bimcraft-test/precast-shapes-test.mjs */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const PS = await import(path.join(APP, 'precast-shapes.js')), PR = await import(path.join(APP, 'profiles.js'));
let bad = 0;
const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 300) + ')' : '')); };
const rel = (a, b) => Math.abs(a - b) / b;
const mk = (kind, over = {}) => ({ ...PS.precastStart(kind), ...over });
const prof = (kind, over) => PR.cleanProfile(PS.precastProfile(kind, mk(kind, over), 'T ' + kind));

console.log('== kinds and fields');
ok(PS.PRECAST_KINDS.join() === 'doubletee,singletee,hollowcore,invertedtee,ledger,igirder', 'six kinds');
ok(PS.PRECAST_KINDS.every((k) => PS.precastFields(k).length >= 4 && PS.precastFields(k).every((f) => f.min <= f.start && f.start <= f.max)), 'every field has min <= start <= max');

console.log('== every start shape: valid, counter-clockwise, centered, hanging from the top');
for (const k of PS.PRECAST_KINDS) {
  const p = prof(k), v = PR.validateProfile(p), b = p && PR.profileBounds(p);
  ok(p && v.ok, k + ': validateProfile ok', v);
  ok(p.face === 'top' && p.insert[0] === 0 && p.insert[1] === 0 && /^\w+:/.test(p.note), k + ': face top, insert 0 0, note has the sizes', p.note);
  ok(PR.loopArea(PR.flattenLoop(p.loops[0])) > 0, k + ': outline counter-clockwise');
  ok(Math.abs(b.y1) < 1e-6 && b.y0 < 0 && Math.abs(b.x1) <= 2000, k + ': y = 0 at the top, shape below', b);
  if (k !== 'ledger') ok(Math.abs(b.x0 + b.x1) < 1e-6, k + ': centered on x = 0', b);
}

console.log('== areas by hand');
const hand = {
  doubletee: 2400 * 50 + 2 * ((120 + 200) / 2) * 550,
  singletee: 1200 * 50 + ((120 + 200) / 2) * 550,
  hollowcore: 1200 * 200 - 6 * Math.PI * 75 * 75,
  invertedtee: (300 + 300) * 200 + 300 * 400,
  ledger: (300 + 150) * 200 + 300 * 400,
  igirder: 600 * 150 + 700 * 200 + 180 * (1200 - 150 - 200 - 80 - 150) + (180 + 600) / 2 * 80 + (180 + 700) / 2 * 150,
};
for (const k of PS.PRECAST_KINDS) { const a = PR.profileArea(prof(k)); ok(rel(a, hand[k]) < (k === 'hollowcore' ? 0.0005 : 1e-9), `${k}: area ${a.toFixed(1)} vs hand ${hand[k].toFixed(1)}`); ok(rel(PS.precastArea(k, mk(k)), hand[k]) < 1e-9, k + ': precastArea is the hand sum'); }
ok(doubleTeeSums(), 'double tee: flange 120000 + two stems 176000 = 296000');
function doubleTeeSums() { return Math.abs(PR.profileArea(prof('doubletee')) - 296000) < 1e-6; }
const hc = PS.precastLoops('hollowcore', mk('hollowcore'));
ok(hc.loops.length === 7 && hc.loops.flat().length <= PR.MAX_POINTS, 'hollow core: outline and six core holes within the point limit', hc.loops.length);
const hk = prof('hollowcore', { key: 10, core: 100 });
ok(PR.validateProfile(hk).ok && rel(PR.profileArea(hk), 1200 * 200 - 2 * 100 - 6 * Math.PI * 2500) < 0.0005, 'hollow core with a side key: area less the two grooves');
ok(PR.profileArea(prof('igirder', { tophaunch: 0, bothaunch: 0 })) > 0 && PR.validateProfile(prof('igirder', { tophaunch: 0, bothaunch: 0 })).ok, 'girder with no haunches is valid');

console.log('== refusals');
const why = (k, over) => PS.precastLoops(k, mk(k, over)).errors[0];
ok(why('doubletee', { width: 4200 }) === 'size', 'double tee 4200 wide: size');
ok(why('doubletee', { stemtop: 800, spacing: 700 }) === 'stems' && why('doubletee', { spacing: 2300 }) === 'stems' && why('doubletee', { stemfoot: 300, stemtop: 200 }) === 'stems', 'stems: wider than the spacing, spacing too wide for the width, narrower at the top');
ok(why('doubletee', { flange: 300, depth: 300 }) === 'depth', 'flange as thick as the depth: depth');
ok(why('singletee', { width: 700, stemtop: 800 }) === 'stems', 'single tee stem wider than the flange: stems');
ok(why('hollowcore', { cores: 6, core: 180 }) === 'cores', 'cores 20 mm apart: cores');
ok(why('hollowcore', { core: 160 }) === 'cores', 'cores nearer the faces than 25 mm: cores');
ok(why('hollowcore', { depth: 190, core: 150 }) === 'cores', 'core too close to the top and bottom: cores');
ok(why('hollowcore', { cores: 20, width: 4000, core: 100 }) === 'points' || PS.precastLoops('hollowcore', mk('hollowcore', { cores: 20, width: 4000, core: 100 })).errors.length === 0, 'twenty cores: within the points or refused');
ok(why('hollowcore', { cores: 2.5 }) === 'range' && why('hollowcore', { width: 'x' }) === 'range' && why('hollowcore', { depth: 99 }) === 'range', 'not whole, not a number, out of range: range');
ok(why('invertedtee', { ledged: 600 }) === 'ledge' && why('ledger', { ledged: 560 }) === 'ledge', 'ledge deeper than the beam: ledge');
ok(why('igirder', { depth: 500, topt: 150, bott: 200, tophaunch: 80, bothaunch: 150 }) === 'depth', 'girder with no web left: depth');
ok(why('igirder', { web: 650 }) === 'range' && why('igirder', { web: 600, topw: 500 }) === 'web', 'flange narrower than the web: web');
ok(PS.precastProfile('doubletee', mk('doubletee', { width: 4200 }), 'x') === null && PS.precastLoops('nope', {}).errors[0] === 'range', 'a refused shape gives no profile; an unknown kind is range');
ok(Object.keys(JSON.parse(await (await import('node:fs/promises')).readFile(path.join(APP, 'lang/en.json'), 'utf8'))).filter((k) => k.startsWith('sweep.precast.err.')).length === 8, 'a worded reason in en.json for every refusal code (8)');
console.log(bad ? 'FAILED ' + bad : 'all ok');
process.exit(bad ? 1 : 0);
