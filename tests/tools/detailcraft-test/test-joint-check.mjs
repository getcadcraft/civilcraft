#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-joint-check.mjs — DetailCraft's EN 1993-1-8 connection check on a real model (0.13 FX.745, lane plant-joints): the adapter joint-check.js (P1),
 * and every connection of a solved frame with its worst strength combination (P3). The JRC numbers themselves are bin/test-frame-joint-jrc.mjs.
 *   node tools/detailcraft-test/test-joint-check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Model, starterState } = await load('model.js'), { build } = await load('build.js'), J = await load('joint-check.js'), AN = await load('analysis.js');
const { generateCombos } = await load('frame/frame-combos.js'), { cleanDesign } = await load('frame/frame-design.js'), A = await load('autopilot.js'), P = await load('problems-detailcraft.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- P1: the JRC 2.2.8 fin plate, IPE 200 to HEB 200, built the way the lab check builds it (JRC pp. 105-108)
const m = new Model(starterState());
const col = m.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [0, 0, 0], end: [0, 0, 3000] }));
const beam = m.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE200', material: 'S235', start: [0, 0, 3000], end: [4000, 0, 3000] }));
const fin = { tp: 10, width: 90, rows: 2, pitch: 60, edge: 40, ev: 0, gap: 10, eh: 50, boltD: 20, hole: 22, weld: 5.7, boltClass: '5.6', plateGrade: 'S235' };
const cid = m.change('j', (tx) => tx.addConnection({ type: 'sheartab', beam, end: 'start', column: col, params: fin }));
const conn = () => m.state.connections.find((c) => c.id === cid);
let built = build(m.state);
let r = J.checkOne(m.state, conn(), built, { VEd: 30 });
ok(r.checked && near(r.VRd / 1000, 106.2, 0.05), 'fin plate VRd = 106.2 kN (' + (r.VRd / 1000) + ')');
ok(r.ok && r.rows.length >= 8 && r.rows.every((x) => x.clause && x.page), 'passes at 30 kN; every row has its clause and JRC page (' + r.rows.length + ' rows)');
ok(near(r.rows.find((x) => x.id === 'bendingPlate').Ed, 1.5, 1e-9), 'MEd = 30 kN × e 0.05 m = 1.5 kNm');
ok(near(r.rows.find((x) => x.id === 'bendingPlate').Rd, 7.7, 0.05) && near(r.rows.find((x) => x.id === 'shearPlate').Rd, 189.9, 0.05), 'Mel,Rd 7.7 kNm and Vpl,Rd 189.9 kN');
ok(near(r.rows.find((x) => x.id === 'blockPlate').Rd, 132.7, 0.05), 'plate block tearing 132.7 kN');
ok(r.rows.some((x) => x.id === 'weldCombined') && r.weld.vonMises > 0, 'weld stress row');
ok(J.checkOne(m.state, conn(), built, { VEd: 120 }).ok === false, '120 kN: over 1');
const over = J.checkOne(m.state, conn(), built, { VEd: 120 });
const probs = P.jointProblems(conn(), over, { t: null });
ok(probs.length >= 1 && probs.every((p) => p.severity === 'error' && p.about[0].id === cid && p.id.startsWith('joint:')), 'Problems for the rows over 1: ' + probs.length);
ok(P.jointProblems(conn(), r).length === 0, 'no Problem at 30 kN');

// ---- US grades are never converted
m.change('us', (tx) => tx.updateConnection(cid, { plateGrade: 'A36' }));
r = J.checkOne(m.state, conn(), built, { VEd: 30 });
ok(!r.checked && r.needsEN && r.why === 'plateGrade', 'A36 plate: "EN check needs an EN bolt class and plate grade"');
m.change('us', (tx) => tx.updateConnection(cid, { plateGrade: 'S235', boltClass: '' }));
ok(J.checkOne(m.state, conn(), built, { VEd: 30 }).why === 'boltClass', 'no bolt class and a project that is not EN: needs a class');
const en = J.enValues(m.state);
ok(en.boltClass === '8.8' && en.plateGrade === 'S355', 'Use EN values: 8.8 and S355');
m.change('en', (tx) => { tx.s.analysis = { ...(tx.s.analysis || AN.ANALYSIS_DEFAULTS()), design: cleanDesign({ code: 'en', grade: 'S235' }) }; });
r = J.checkOne(m.state, conn(), built, { VEd: 30 });
ok(r.checked && r.notes.includes('info.boltClassFromProject'), 'an EN project: the empty class reads 8.8, and says so');
m.change('us', (tx) => tx.updateConnection(cid, { boltClass: '5.6' }));

// ---- P3: a frame of two columns and a beam, 20 kN/m on the beam, shear tabs at both ends, base plates
const m2 = new Model(starterState());
const cA = m2.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [0, 0, 0], end: [0, 0, 3000] }));
const cB = m2.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S235', start: [5000, 0, 0], end: [5000, 0, 3000] }));
const bm = m2.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE300', material: 'S235', start: [0, 0, 3000], end: [5000, 0, 3000] }));
const ids = [];
m2.change('p', (tx) => {
  const prop = A.propose(tx.s, {});
  ids.push(...A.apply(tx, prop));
});
m2.change('en', (tx) => {
  const a0 = tx.s.analysis || AN.ANALYSIS_DEFAULTS();
  const cases = a0.cases.map((c) => (c.kind === 'live' ? { ...c, loads: [{ type: 'udl', member: bm, dir: 'Z', w: -20 }] } : c));
  const design = cleanDesign({ code: 'en', grade: 'S235' });
  tx.s.analysis = { ...a0, cases, design, combos: generateCombos('en', cases.map((c) => ({ id: c.id, name: c.name, kind: c.kind })), {}).combos };
});
const en1 = J.enValues(m2.state);
m2.change('en', (tx) => { for (const c of tx.s.connections) tx.updateConnection(c.id, { ...en1, concrete: 'C25/30' }); });
const built2 = build(m2.state);
const res = AN.analyse(m2.state, m2.state.analysis);
ok(res.sol.ok, 'the frame solves');
const rows = J.checkAll(m2.state, built2, res.frame, res.sol);
ok(rows.length === m2.state.connections.length && rows.length === 4, 'every connection has a row (' + rows.length + ')');
const tabs = rows.filter((x) => x.type === 'sheartab');
ok(tabs.length === 2 && tabs.every((x) => x.status === 'ok' && x.util > 0 && x.combo), 'both shear tabs checked with a governing combination (' + tabs.map((x) => x.util?.toFixed(3) + ' ' + x.comboName).join(' / ') + ')');
const w = 20 * 5 / 2, wantMin = 1.5 * w;            // the live share alone (EN 1990 6.10: 1.5 Q) is the least the worst combination can carry: 150 kN > 0 so the force is positive
ok(tabs.every((x) => x.forces.VEd >= wantMin - 1), 'the worst combination carries at least 1.5 × 50 kN (' + tabs.map((x) => x.forces.VEd.toFixed(1)).join(', ') + ')');
const bases = rows.filter((x) => x.type === 'baseplate');
ok(bases.length === 2 && bases.every((x) => x.status === 'ok' || x.status === 'fail'), 'the base plates are checked too (' + bases.map((x) => x.status + ' ' + (x.util?.toFixed(3))).join(' / ') + ')');
ok(bases.every((x) => x.result.rows.some((q) => q.id === 'concreteBearing' || q.id === 'baseMoment' || q.id === 'anchorTension')), 'a base plate row from the axial force');
// a splice and a moment end plate are not checked
m2.change('x', (tx) => tx.updateConnection(tabs[0].conn, {}));
// a heavy beam load makes a tab fail and a Problem appears
m2.change('en', (tx) => { const a = tx.s.analysis; tx.s.analysis = { ...a, cases: a.cases.map((c) => (c.kind === 'live' ? { ...c, loads: [{ type: 'udl', member: bm, dir: 'Z', w: -300 }] } : c)) }; });
const res2 = AN.analyse(m2.state, m2.state.analysis);
const rows2 = J.checkAll(m2.state, build(m2.state), res2.frame, res2.sol);
ok(rows2.filter((x) => x.type === 'sheartab').every((x) => x.status === 'fail' && x.util > 1), '300 kN/m: both shear tabs are over 1 (' + rows2.filter((x) => x.type === 'sheartab').map((x) => x.util.toFixed(2)).join(', ') + ')');
const prob = P.jointProblems(m2.state.connections.find((c) => c.id === rows2.find((x) => x.type === 'sheartab').conn), rows2.find((x) => x.type === 'sheartab').result);
ok(prob.length > 0, 'Problems for the failing tab');
// not in the analysis: no row of forces
const empty = J.checkAll(m2.state, built2, { ...res.frame, parts: new Map() }, res.sol);
ok(empty.every((x) => x.status === 'not-checked' || x.status === 'needs-en') && empty.every((x) => x.notes.includes('notInAnalysis')), 'a connection that is not in the analysis says so');

if (process.argv.includes('--show')) for (const r of rows) console.log(r.conn, r.type, r.status, r.util?.toFixed(3), r.comboName, JSON.stringify(r.forces), r.result?.governing?.id);
// ---- the autopilot's EN option (P3): the bolt count from EN 1993-1-8 Table 3.4, and the connections it adds are ones the check can read
{
  const m3 = new Model(starterState());
  const c1 = m3.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEB200', material: 'S355', start: [0, 0, 0], end: [0, 0, 3000] }));
  const b1 = m3.change('b', (tx) => tx.addMember({ type: 'beam', profile: 'IPE400', material: 'S355', start: [0, 0, 3000], end: [5000, 0, 3000] }));
  const us = A.propose(m3.state, { reactionKN: 150 }), eu = A.propose(m3.state, { reactionKN: 150, code: 'en' });
  const tabUs = us.items.find((i) => i.conn.type === 'sheartab'), tabEn = eu.items.find((i) => i.conn.type === 'sheartab');
  ok(tabEn.conn.params.boltClass === '8.8' && tabEn.conn.params.plateGrade === 'S355' && tabEn.conn.params.grade === '8.8', 'the EN option gives class 8.8 and S355 plates');
  ok(!tabUs.conn.params.boltClass, 'the AISC proposal is unchanged: no EN values');
  const per = A.boltEnKN(tabEn.conn.params.boltD, { cls: '8.8', t: 8.6, steel: 'S355', edge: tabEn.conn.params.edge, pitch: tabEn.conn.params.pitch, hole: tabEn.conn.params.hole });
  ok(tabEn.conn.params.rows === Math.max(2, Math.ceil(150 / per)) && per > 0, 'EN bolt count: ceil(150 / ' + per.toFixed(1) + ') = ' + tabEn.conn.params.rows);
  ok(near(A.boltEnKN(20, { cls: '8.8' }), 94.08, 0.01), 'M20 8.8 single shear = 0.6 × 800 × 245 / 1.25 = 94.08 kN (' + A.boltEnKN(20, { cls: '8.8' }) + ')');
  ok(!A.propose(m3.state, { reactionKN: 150 }).items[0].conn.params.boltClass, 'no code named and no design code in the project: the AISC proposal');
  m3.change('d', (tx) => { tx.s.analysis = { ...(tx.s.analysis || AN.ANALYSIS_DEFAULTS()), design: cleanDesign({ code: 'en', grade: 'S355' }) }; });
  ok(A.propose(m3.state, { reactionKN: 150 }).items.every((i) => i.conn.params.boltClass === '8.8' && i.conn.params.plateGrade === 'S355'), 'a project that designs to EN: the proposal carries EN values with no option set');
  m3.change('ap', (tx) => { A.apply(tx, eu); });
  const b3 = build(m3.state);
  const tab = m3.state.connections.find((c) => c.type === 'sheartab');
  const r3 = J.checkOne(m3.state, tab, b3, { VEd: 150 });
  ok(r3.checked && r3.VRd / 1000 >= 140, 'the proposed tab is read by the check; bolt group resistance ' + (r3.VRd / 1000).toFixed(1) + ' kN for 150 kN (the default 6 mm weld is over 1 at 150 kN: the autopilot sizes bolts, not welds, and the check says so)');
}

// ---- a tube brace on a gusset (the rack's braces are SHS): the knife plate rows, so nothing but moment end plates, splices and mitres is "not checked"
{
  const m4 = new Model(starterState());
  const c4 = m4.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEA200', material: 'S355', start: [0, 0, 0], end: [0, 0, 3000] }));
  const c5 = m4.change('c', (tx) => tx.addMember({ type: 'column', profile: 'HEA200', material: 'S355', start: [3000, 0, 0], end: [3000, 0, 3000] }));
  const br = m4.change('b', (tx) => tx.addMember({ type: 'brace', profile: 'SHS80x80x5.0', material: 'S355', start: [0, 0, 0], end: [3000, 0, 3000] }));
  m4.change('en', (tx) => { tx.s.analysis = { ...(tx.s.analysis || AN.ANALYSIS_DEFAULTS()), design: cleanDesign({ code: 'en', grade: 'S355' }) }; });
  const pr = A.propose(m4.state, {});
  m4.change('ap', (tx) => { A.apply(tx, pr); });
  const g = m4.state.connections.find((c) => c.type === 'gusset');
  const b4 = build(m4.state);
  ok(!!g, 'a gusset is proposed for the tube brace');
  if (g) {
    const r4 = J.checkOne(m4.state, g, b4, { NEd: 100 });
    ok(r4.checked && r4.rows.some((x) => x.id === 'weldKnife') && r4.rows.some((x) => x.id === 'grossSection') && r4.rows.some((x) => x.id === 'netSection'), 'a tube on a gusset: knife weld, gross and net section rows (' + r4.rows.map((x) => x.id + ' ' + x.ratio.toFixed(2)).join(', ') + ')');
    ok(r4.notes.includes('gussetTubeSlot'), 'the slot assumption is stated');
    ok(J.checkOne(m4.state, g, b4, { NEd: 100000 }).ok === false, 'a very large force fails');
  }
}

// ---- FX.1101: the bolt class shown in Properties is never an empty box: own class, else the project's 8.8 under EN, else '' (said as "not set")
{
  const st = starterState();
  ok(J.effectiveBoltClass(st, { boltClass: '10.9' }) === '10.9', 'FX.1101: own bolt class wins');
  ok(J.effectiveBoltClass(st, { boltClass: '' }) === '', 'FX.1101: no EN design code and no class = none');
  const en = { ...st, analysis: { ...(st.analysis || {}), design: { code: 'en', grade: 'S355' } } };
  ok(J.effectiveBoltClass(en, { boltClass: '' }) === '8.8', 'FX.1101: EN design code = project default 8.8 (' + J.effectiveBoltClass(en, {}) + ')');
  const L = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  ok(L['conn.param.bolt-class-project'].includes('{cls}') && L['conn.param.bolt-class-none'], 'FX.1101: the two words exist');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
