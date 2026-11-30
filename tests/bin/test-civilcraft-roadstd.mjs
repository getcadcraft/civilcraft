#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-roadstd.mjs: 0.12 FX.367 (civilcraft#3 part 2). French road standards as cited data (lib/roadstd) and the check on made-up
 * alignments. DOM-free.   node bin/test-civilcraft-roadstd.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
const EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
I18N.init({ strings: EN });
const LIB = await import(pathToFileURL(path.join(REPO, 'lib/roadstd/roadstd.js')).href);
const CHK = await mod('roadstd-check.js');
const PJ = await mod('project.js');
const PR = await mod('problems-civilcraft.js');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) pass++; else { fail++; console.log('FAIL ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// ---- the copy in civilcraft/dev is the lib byte for byte
for (const f of ['roadstd.js', 'data-fr.js']) ok(fs.readFileSync(path.join(REPO, 'lib/roadstd', f)).equals(fs.readFileSync(path.join(APP, 'roadstd', f))), 'synced copy ' + f);

// ---- the data: every value has document, page and table or section; categories complete or explicit
const ids = LIB.STANDARDS.map((s) => s.id);
ok(ids.join() === 'ictaal-2015,ictavru-2009,arp-1994', 'three standards listed', ids);
const arp = LIB.standardById('arp-1994');
ok(arp.status === 'not-entered' && arp.categories.length === 0 && LIB.listValues(arp).length === 0 && arp.notEntered.length > 0, 'ARP 1994: no value, said why');
const counts = {};
for (const s of LIB.STANDARDS.filter((x) => x.status === 'entered')) {
  ok(/^\d{4}-\d{2}-\d{2}$/.test(s.entered) && s.url.startsWith('https://') && s.publisher && s.edition && s.title, s.id + ' has date, url, publisher, edition, title');
  const rows = LIB.listValues(s); counts[s.id] = rows.length;
  ok(rows.length > 0, s.id + ' has values');
  for (const r of rows) {
    const bad = !r.cite || !r.cite.doc || !Number.isInteger(r.cite.page) || !Number.isInteger(r.cite.pdf) || !(r.cite.table || r.cite.section) || !Number.isFinite(r.v);
    if (bad) ok(false, s.id + ' value without full citation', r);
  }
  ok(rows.every((r) => r.cite && r.cite.page > 0), s.id + ' every value cited with a page');
  ok(s.notEntered.length > 0, s.id + ' lists what is not entered');
  for (const c of s.categories) {
    ok(LIB.valueCitation(s, c.rm) && LIB.valueCitation(s, c.rn) && c.crest?.min && c.sag?.min && c.grade, s.id + ' ' + c.id + ' has rm, rn, crest, sag, grade');
    for (const key of ['rm', 'rn']) ok(c[key].v > 0, s.id + ' ' + c.id + ' ' + key + ' positive');
    ok(c.rm.v < c.rn.v, s.id + ' ' + c.id + ' Rm below the normal radius');
  }
}
ok(LIB.standardById('ictaal-2015').categories.map((c) => c.id).join() === 'L1,L2,B110,B90-2-branch,B90-2-ramp,B90-1-branch,B90-1-ramp,B70-branch,B70-ramp,R70', 'ICTAAL categories as the tables name them');
ok(LIB.standardById('ictavru-2009').categories.map((c) => c.id).join() === 'A80,A100,U60,U80', 'ICTAVRU categories');
// spot values against the printed tables (read on 2026-11-25; the HAND page lists all of them)
const IA = LIB.standardById('ictaal-2015'), IV = LIB.standardById('ictavru-2009'), L1 = LIB.categoryOf(IA, 'L1'), L2 = LIB.categoryOf(IA, 'L2');
ok(L1.rm.v === 600 && L1.rn.v === 1000 && L2.rm.v === 400 && L2.rn.v === 650, 'ICTAAL Tableau 3-1');
ok(L1.grade.v === 5 && L1.crest.min.v === 9200 && L1.sag.min.v === 4200 && L2.grade.v === 6 && L2.crest.min.v === 5200 && L2.sag.min.v === 3000, 'ICTAAL Tableau 3-2');
ok(LIB.valueCitation(IA, L1.rm).page === 16 && LIB.valueCitation(IA, L1.rm).table === 'Tableau 3-1' && LIB.valueCitation(IA, L1.crest.min).page === 17, 'ICTAAL citations');
const A80 = LIB.categoryOf(IV, 'A80'), A100 = LIB.categoryOf(IV, 'A100');
ok(A80.rn.v === 400 && A80.rdm.v === 300 && A80.rm.v === 240 && A100.rn.v === 800 && A100.rdm.v === 500 && A100.rm.v === 425, 'ICTAVRU section 2.1 table');
ok(LIB.categoryOf(IV, 'U60').rn.v === 200 && LIB.categoryOf(IV, 'U60').rm.v === 120 && LIB.categoryOf(IV, 'U80').rn.v === 400 && LIB.categoryOf(IV, 'U80').rm.v === 240, 'ICTAVRU section 2.2 table');
ok(A100.grade.v === 5 && A80.grade.v === 6 && LIB.categoryOf(IV, 'U60').grade.v === 6, 'ICTAVRU 3.1');
ok(A100.crest.min.v === 6000 && A100.crest.normal.v === 10000 && A100.sag.min.v === 1500 && A100.sag.normal.v === 3000 && LIB.categoryOf(IV, 'U60').crest.min.v === 1500 && LIB.categoryOf(IV, 'U60').sag.normal.v === 1500, 'ICTAVRU 3.2');
const B = (id) => LIB.categoryOf(IA, id);
ok(B('B110').rm.v === 400 && B('B110').rn.v === 650 && B('B90-2-ramp').rm.v === 240 && B('B90-2-ramp').rn.v === 370 && B('B70-ramp').rm.v === 125 && B('R70').rm.v === 40 && B('R70').rn.v === 300, 'ICTAAL Tableau 5-1');
ok(B('B110').crest.min.v === 5200 && B('B110').sag.min.v === 3000 && B('B90-1-ramp').crest.min.v === 2700 && B('B70-branch').sag.min.v === 1200 && B('R70').crest.min.v === 1100 && B('R70').sag.min.v === 800 && B('R70').grade.v === 6, 'ICTAAL Tableau 5-2');

// ---- cross-fall law and transition length (hand-worked)
ok(near(LIB.crossfall(IA, L1, 1000), -2.5) && near(LIB.crossfall(IA, L1, 5000), -2.5), 'ICTAAL: normal cross-fall from Rdn up');
ok(near(LIB.crossfall(IA, L1, 600), 7) && near(LIB.crossfall(IA, L1, 300), 7), 'ICTAAL: 7 % at Rm and below');
ok(near(LIB.crossfall(IA, L1, 800), 2.5 + 4.5 * ((1 / 800 - 1 / 1000) / (1 / 600 - 1 / 1000))), 'ICTAAL: linear in 1/R between Rdn and Rm');
ok(near(LIB.crossfall(IA, B('R70'), 125), 7) && near(LIB.crossfall(IA, B('R70'), 40), 7) && near(LIB.crossfall(IA, B('R70'), 300), -2.5), 'ICTAAL 5.2.6: 7 % from 125 m down, 2.5 at 300 m');
ok(near(LIB.crossfall(IV, A80, 300), 2.5) && near(LIB.crossfall(IV, A80, 350), 2.5) && near(LIB.crossfall(IV, A80, 400), -2.5) && near(LIB.crossfall(IV, A80, 240), 5) && near(LIB.crossfall(IV, A80, 270), 3.75), 'ICTAVRU A 80 cross-fall law');
ok(LIB.crossfall(IV, LIB.categoryOf(IV, 'U60'), 150) === null, 'ICTAVRU type U: no cross-fall law entered');
const d800 = Math.abs(LIB.crossfall(IA, L1, 800) + 2.5);
ok(near(LIB.minTransitionLength(IA, L1, 800), Math.max(14 * d800, 800 / 9)), 'ICTAAL transition length max(14 d, R/9)');
ok(near(LIB.minTransitionLength(IA, L1, 1400), 1400 / 9), 'ICTAAL transition length when d = 0 is R/9');
const one = B('B70-ramp'), dd = Math.abs(LIB.crossfall(IA, one, 200) + 2.5);
ok(near(LIB.minTransitionLength(IA, one, 200), Math.max(7 * dd, 6 * Math.pow(200, 0.4))), 'ICTAAL one-lane ramp: max(6 R^0.4, 7 d)');
ok(LIB.minTransitionLength(IV, LIB.categoryOf(IV, 'U80'), 300) === null, 'ICTAVRU type U: no transition rule entered');

// ---- the checker on made-up alignments (metres)
const rules = (f) => f.map((x) => x.code.replace('rdstd.', '')).sort().join();
const run = (std, cat, pis, pvis, unit = 'm') => CHK.roadStdFindings({ id: 'a1', name: 'A', pis, start: 0, pvis, roadStd: { id: std, cat } }, unit, I18N.t);
const P = (x, y, r, ls) => ({ x, y, ...(r ? { r } : {}), ...(ls ? { ls } : {}) });
// one curve, turn 30 degrees
const turn = (r, ls) => [P(0, 0), P(2000, 0, r, ls), P(2000 + 2000 * Math.cos(Math.PI / 6), 2000 * Math.sin(Math.PI / 6))];
ok(run('ictaal-2015', 'L2', turn(1100), null).length === 0, 'pass: R 1100 (above 1.5 Rdn = 975) needs no transition');
ok(rules(run('ictaal-2015', 'L2', turn(300), null)).includes('rmin'), 'fail: R 300 under Rm 400 (L2)');
ok(!rules(run('ictaal-2015', 'L2', turn(450, 140), null)).includes('rmin'), 'pass: R 450 is not under Rm 400');
ok(rules(run('ictaal-2015', 'L2', turn(500), null)) === 'nospiral', 'fail: R 500 with no transition');
const short = run('ictaal-2015', 'L2', turn(500, 50), null);
ok(rules(short) === 'spirallen,spirallen', 'fail: transitions of 50 m too short at R 500', rules(short));
ok(short[0].found.value > 49 && short[0].found.value < 51 && near(short[0].req.value, Math.max(14 * Math.abs(LIB.crossfall(IA, L2, 500) + 2.5), 500 / 9), 1e-6), 'finding names the length and the number it needs');
ok(run('ictaal-2015', 'L2', turn(500, 140), null).length === 0, 'pass: R 500 with 140 m transitions');
ok(run('ictaal-2015', 'L1', turn(500, 140), null).some((f) => f.code === 'rdstd.rmin'), 'same curve under L1 (Rm 600): fails the minimum');
ok(run('ictavru-2009', 'A80', turn(350), null).some((f) => f.code === 'rdstd.nospiral'), 'ICTAVRU A 80: R 350 under the non-deflected radius 400 needs transitions');
ok(!run('ictavru-2009', 'A80', turn(450), null).length, 'ICTAVRU A 80: R 450 passes');
ok(run('ictavru-2009', 'U80', turn(200), null).some((f) => f.code === 'rdstd.rmin'), 'ICTAVRU U 80: R 200 under Rm 240');
ok(run('ictavru-2009', 'U80', turn(300), null).length === 0, 'ICTAVRU U 80: R 300 passes (no transition rule entered for type U)');
// feet: the same alignment in US survey feet is the same finding
const ft = 3937 / 1200;
const feetPis = turn(300).map((p) => ({ ...p, x: p.x * ft, y: p.y * ft, ...(p.r ? { r: p.r * ft } : {}) }));
ok(rules(run('ictaal-2015', 'L2', feetPis, null, 'ft')) === 'nospiral,rmin' && run('ictaal-2015', 'L2', feetPis, null, 'ft').find((f) => f.code === 'rdstd.rmin').found.value > 299.9 && run('ictaal-2015', 'L2', feetPis, null, 'ft').find((f) => f.code === 'rdstd.rmin').found.value < 300.1, 'project in feet: radius converted to metres');
// two curves in the same direction: chaining (turn 20 degrees at each PI, d metres between the PIs)
const d2r = Math.PI / 180;
const chain = (r1, r2, d, ls = 100) => { const p2 = P(1500 + d * Math.cos(20 * d2r), d * Math.sin(20 * d2r), r2, ls); return [P(0, 0), P(1500, 0, r1, ls), p2, P(p2.x + 1500 * Math.cos(40 * d2r), p2.y + 1500 * Math.sin(40 * d2r))]; };
const ch1 = run('ictaal-2015', 'L2', chain(900, 500, 700), null);
ok(ch1.some((f) => f.code === 'rdstd.ratio'), 'fail: radius 900 then 500 breaks R1 <= 1.5 R2', rules(ch1));
const ch2 = run('ictaal-2015', 'L2', chain(700, 600, 430), null);
ok(!ch2.some((f) => f.code === 'rdstd.ratio') && ch2.some((f) => f.code === 'rdstd.straight'), 'pass ratio 700 then 600; fail the straight under 200 m', rules(ch2));
const sf = ch2.find((f) => f.code === 'rdstd.straight');
ok(sf && sf.found.value > 90 && sf.found.value < 110 && sf.req.value === 200, 'the straight finding names 200 m and the length found', sf && sf.found);
const ch3 = run('ictaal-2015', 'L2', chain(700, 600, 700), null);
ok(ch3.length === 0, 'pass: radii 700 then 600 with a straight over 200 m', rules(ch3));
const ch4 = run('ictaal-2015', 'L2', chain(1200, 1200, 430), null);
ok(ch4.length === 0, 'pass: curves at or above 1.5 Rdn are not held to the ratio or the straight');
const rp = run('ictaal-2015', 'B70-ramp', [P(0, 0), P(300, 0, 150, 20), P(300 + 300 * Math.cos(Math.PI / 3), 300 * Math.sin(Math.PI / 3))], null);
const need = Math.max(7 * Math.abs(LIB.crossfall(IA, LIB.categoryOf(IA, 'B70-ramp'), 150) + 2.5), 6 * Math.pow(150, 0.4));
ok(rules(rp) === 'spirallen,spirallen' && near(rp[0].req.value, need, 1e-6) && need > 57 && need < 58, 'one-lane ramp: 20 m transitions under max(6 R^0.4, 7 d)', rp.map((f) => f.req));
ok(run('ictaal-2015', 'B70-ramp', [P(0, 0), P(300, 0, 150, 60), P(300 + 300 * Math.cos(Math.PI / 3), 300 * Math.sin(Math.PI / 3))], null).length === 0, 'one-lane ramp: 60 m transitions pass');
// profile
const pv = (g1, g2, L, Rcirc) => [{ sta: 0, z: 0 }, { sta: 600, z: 600 * g1, L, ...(Rcirc ? { R: Rcirc } : {}) }, { sta: 1200, z: 600 * g1 + 600 * g2 }];
const flat = [P(0, 0), P(3000, 0)];
ok(run('ictaal-2015', 'L2', flat, pv(0.07, 0.0, 300)).some((f) => f.code === 'rdstd.grade'), 'fail: 7 % grade over L2 maximum 6 %');
ok(!run('ictaal-2015', 'L2', flat, pv(0.06, 0.06, 0)).some((f) => f.code === 'rdstd.grade'), 'pass: 6 % grade is the maximum (L2)');
ok(run('ictaal-2015', 'L1', flat, pv(0.06, 0.06, 0)).some((f) => f.code === 'rdstd.grade'), 'fail: 6 % over L1 maximum 5 %');
const crest = (R) => run('ictaal-2015', 'L2', flat, pv(0.02, -0.02, R * 0.04));
ok(crest(4000).some((f) => f.code === 'rdstd.crest'), 'fail: crest radius 4000 under 5200 (L2)');
ok(!crest(6000).some((f) => f.code === 'rdstd.crest'), 'pass: crest radius 6000 over 5200 (L2)');
ok(run('ictaal-2015', 'L1', flat, pv(0.02, -0.02, 6000 * 0.04)).some((f) => f.code === 'rdstd.crest'), 'fail: crest radius 6000 under L1 9200');
const sag = (R) => run('ictaal-2015', 'L2', flat, pv(-0.02, 0.02, R * 0.04));
ok(sag(2000).some((f) => f.code === 'rdstd.sag') && !sag(3500).some((f) => f.code === 'rdstd.sag'), 'sag radius 2000 fails, 3500 passes (L2 min 3000)');
const circ = run('ictaal-2015', 'L2', flat, pv(0.02, -0.02, 0, 4000));
ok(circ.some((f) => f.code === 'rdstd.crest' && Math.abs(f.found.value - 4000) < 1e-6), 'a circular vertical curve (radius R) is read by its own R');
const norm = run('ictavru-2009', 'A100', flat, pv(0.02, -0.02, 8000 * 0.04));
ok(norm.some((f) => f.code === 'rdstd.crestn' && f.severity === 'note') && !norm.some((f) => f.code === 'rdstd.crest'), 'ICTAVRU: radius between minimum and normal is a note');
// every finding names its value and its citation
for (const f of [...short, ...ch1, ...norm]) ok(f.text.includes(f.cite) && /p\. \d+/.test(f.cite) && /ICTA/.test(f.cite) && f.about[0].id === 'a1' && f.where, 'finding has citation, subject and place: ' + f.code);
ok(!run('arp-1994', 'X', turn(100), null).length && !run('ictaal-2015', 'ZZ', turn(100), null).length, 'unknown category and not-entered standard: no findings, no invented ones');
// ---- project + problems plumbing
ok(PJ.cleanRoadStd({ id: 'ictaal-2015', cat: 'L1' }).cat === 'L1' && PJ.cleanRoadStd({ id: 'arp-1994', cat: 'X' }) === null && PJ.cleanRoadStd({ id: 'ictaal-2015', cat: 'nope' }) === null && PJ.cleanRoadStd('x') === null, 'project cleans the choice');
const prob = PR.civilProblems({ alignments: [{ id: 'a1', name: 'A', pis: turn(300), pvis: [], roadStd: { id: 'ictaal-2015', cat: 'L2' } }] }, { t: I18N.t, unit: 'm' });
ok(prob.some((p) => p.code === 'rdstd.rmin' && p.about[0].id === 'a1' && /Tableau 3-1/.test(p.text)), 'Problems list the finding with its citation', prob.map((p) => p.code));
ok(!PR.civilProblems({ alignments: [{ id: 'a1', name: 'A', pis: turn(300), pvis: [] }] }, { t: I18N.t, unit: 'm' }).some((p) => /^rdstd/.test(p.code)), 'no standard chosen: no findings');
// ---- the words
for (const k of Object.keys(EN).filter((x) => x.startsWith('rdstd.'))) ok(typeof EN[k] === 'string' && EN[k].length > 3, 'en key ' + k);
ok(/not yet checked by a road engineer/i.test(EN['rdstd.status.entered']) && /registered professional decides/.test(EN['rdstd.status.entered']), 'status line says unchecked and who decides');
console.log('values per standard:', JSON.stringify(counts));
console.log('roadstd: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
