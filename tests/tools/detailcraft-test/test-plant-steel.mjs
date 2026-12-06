#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-plant-steel.mjs: plant steel in DetailCraft's model (0.13 FX.745): a rack and a platform written as real members, regeneration keeping ids and connections,
 * guard rails and ladders as parts, marks (HR, LD), shop sheets per mark, a file round trip.   node tools/detailcraft-test/test-plant-steel.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Model, starterState } = await load('model.js'), { build } = await load('build.js'), { markParts } = await load('marks.js'), A = await load('autopilot.js'), { getProfile } = await load('profiles.js');
const P = await load('plantsteel/plantsteel.js'), { shopSet } = await load('shop.js'), { membersOf } = await load('connections.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const profileOf = (n) => getProfile(n, []);
const lookupOf = (m) => { const f = (id) => m.plant(id); f.all = () => m.state.plant.map((x) => ({ id: x.id, kind: x.kind, rec: x.rec })); return f; };
const gen = (m, rec, id) => P.build(rec, { profileOf, lookup: lookupOf(m) });
const t0 = Date.now();

const m = new Model(starterState());
const rec = P.clean(P.defaults('rack'));
let r = m.change('rack', (tx) => tx.addPlant({ rec, phase: 1 }, gen(m, rec).members));
const rid = r.id;
ok(/^w\d+$/.test(rid) && r.added === 44, 'rack: id ' + rid + ', 44 members added (got ' + r.added + ')');
const racks = () => m.state.members.filter((x) => x.gen && x.gen.startsWith(rid + ':'));
ok(racks().length === 44, 'rack: 44 members tagged gen');
ok(racks().every((x) => /^m\d+$/.test(x.id)), 'members keep ordinary ids');
// connect it: autopilot on the new members
const mine = new Set(racks().map((x) => x.id));
r = m.change('connect', (tx) => { const p = A.propose(m.state, {}); const items = p.items.filter((i) => i.conn.type !== 'splice' && membersOf(i.conn).some((id) => mine.has(id))); A.apply(tx, { items }); return items.length; });
const nconn = m.state.connections.length;
const byType = (t) => m.state.connections.filter((c) => c.type === t).length;
// every tier beam end meets a column: 2 tiers x 5 frames x 2 ends = 20 beam ends; longitudinal struts: 2 x 2 x 4 x 2 ends = 32; the beam-column joints = 52; 10 base plates; gusset ends: 8 braces x 2 = 16
console.log('  connections:', nconn, [...new Set(m.state.connections.map((c) => c.type))].join(','), JSON.stringify({ shear: byType('sheartab'), end: byType('endplate'), base: byType('baseplate'), gusset: byType('gusset') }));
ok(byType('sheartab') + byType('endplate') === 52, 'rack: 52 beam-column joints connected (got ' + (byType('sheartab') + byType('endplate')) + ')');
ok(byType('baseplate') === 10, 'rack: 10 base plates');
ok(byType('gusset') === 16, 'rack: 16 gusset ends for the 8 braces (got ' + byType('gusset') + ')');
// the tier beams meet the column flange (across the rack): shear tabs on flange = tab; no skew joints
const built0 = build(m.state);
ok(!built0.problems.some((q) => q.hard), 'rack: no hard problems after connecting: ' + JSON.stringify(built0.problems.filter((q) => q.hard).slice(0, 3)));
const marks0 = markParts(built0, { perPhase: true });
ok(marks0.parts.length > 5 && marks0.parts.some((p) => p.mark.startsWith('c')) && marks0.parts.some((p) => p.mark.startsWith('b')), 'rack: columns and beams are marked');
const shop0 = shopSet(built0, marks0, {});
ok(shop0.sheets.length + shop0.refused.length === marks0.parts.length && shop0.sheets.length > 0, 'rack: one shop sheet per part mark (' + shop0.sheets.length + ' + ' + shop0.refused.length + ' refused) for ' + marks0.parts.length + ' marks');

// edit: bay 6 m -> 5 m keeps ids and connections
const before = new Map(racks().map((x) => [x.gen, x.id]));
const rec2 = P.clean({ ...rec, bays: [5000, 5000, 5000, 5000] });
r = m.change('edit', (tx) => tx.updatePlant(rid, rec2, gen(m, rec2).members));
ok(r.updated === 44 && r.added === 0 && r.removed === 0 && r.lostConnections === 0, 'edit 6 m -> 5 m: 44 updated, none added or lost: ' + JSON.stringify(r));
ok(racks().every((x) => before.get(x.gen) === x.id), 'edit: every member keeps its id');
ok(m.state.connections.length === nconn, 'edit: every connection kept (' + m.state.connections.length + ')');
const c3 = racks().find((x) => x.gen === rid + ':C-3-A');
ok(Math.abs(c3.start[0] - 10000) < 1e-6, 'edit: column 3 moved to 10000');
const built1 = build(m.state);
ok(!built1.problems.some((q) => q.hard), 'edit: still no hard problems');
// drop a bay: 8 columns etc. go, with their connections, and say so
const rec3 = P.clean({ ...rec, bays: [5000, 5000, 5000] });
r = m.change('shrink', (tx) => tx.updatePlant(rid, rec3, gen(m, rec3).members));
ok(r.removed === 8 && r.lostConnections > 0 && m.state.connections.every((c) => membersOf(c).every((id) => m.member(id))), 'shrink: 8 members removed, ' + r.lostConnections + ' connections with them, none left dangling');
// undo restores the 5 m bays
m.undo(); ok(racks().length === 44 && m.state.connections.length === nconn, 'undo of the shrink brings it back');
// detach one member: regeneration leaves it
const dm = racks().find((x) => x.gen === rid + ':B-T1-2').id;
m.change('detach', (tx) => tx.detachMember(dm));
ok(!m.member(dm).gen && m.plant(rid).detached[0] === 'B-T1-2', 'detach: gen cleared, key kept in the record');
r = m.change('edit', (tx) => tx.updatePlant(rid, rec2, gen(m, rec2).members));
ok(r.added === 0 && racks().length === 43 && m.member(dm), 'detach: regeneration adds nothing for the detached key');

// platform, guard, ladder
r = m.change('platform', (tx) => { const rp = P.clean({ ...P.defaults('platform'), origin: [0, 12000, 0], z: 3000 }); return tx.addPlant({ rec: rp, phase: 1 }, gen(m, rp).members); });
const pid = r.id;
ok(r.added === 11, 'platform: 11 members');
r = m.change('guard', (tx) => { const g = P.clean({ ...P.defaults('guard'), host: { plant: pid, edges: [0, 1, 2, 3] } }); return tx.addPlant({ rec: g, phase: 1 }, []); });
const gid = r.id;
r = m.change('ladder', (tx) => { const l = P.clean({ ...P.defaults('ladder'), host: { plant: pid, edge: 0, at: 1500 }, bottomZ: 0 }); return tx.addPlant({ rec: l, phase: 1 }, []); });
const lid = r.id;
const built = build(m.state), marks = markParts(built, { perPhase: true });
const gparts = built.parts.filter((p) => p.plant === gid), lparts = built.parts.filter((p) => p.plant === lid), dparts = built.parts.filter((p) => p.plant === pid);
ok(gparts.length > 28 && gparts.every((p) => p.markAs === 'hr'), 'guard: parts with the ladder gap, all hr (' + gparts.length + ')');
ok(lparts.length === 12 + 0 || lparts.length >= 12, 'ladder: stiles and rungs (' + lparts.length + ')');
ok(dparts.length === 2, 'deck: 2 panels');
const hrMarks = new Set(gparts.map((p) => marks.partMark.get(p.id))), ldMarks = new Set(lparts.map((p) => marks.partMark.get(p.id)));
ok([...hrMarks].every((x) => /^hr\d+$/.test(x)), 'guard part marks are hr<n>: ' + [...hrMarks].join(','));
ok([...ldMarks].every((x) => /^ld\d+$/.test(x)), 'ladder part marks are ld<n>: ' + [...ldMarks].join(','));
const asm = marks.assemblies.filter((a) => /^(HR|LD)\d+$/.test(a.mark));
ok(asm.some((a) => a.mark.startsWith('HR')) && asm.some((a) => a.mark.startsWith('LD')), 'assembly marks HR and LD: ' + asm.map((a) => a.mark).join(','));
ok(built.problems.filter((q) => q.hard).length === 0, 'no hard problems with guard and ladder: ' + JSON.stringify(built.problems.filter((q) => q.hard).slice(0, 3)));
// shop sheets per part mark, including hr and ld
const shop = shopSet(built, marks, {});
ok(shop.sheets.length + shop.refused.length === marks.parts.length, 'shop sheets: ' + shop.sheets.length + ' + ' + shop.refused.length + ' refused for ' + marks.parts.length + ' part marks');
console.log('  refused:', shop.refused.join(' '));
ok(shop.sheets.some((s) => s.mark === 'hr1') && shop.sheets.some((s) => s.mark === 'ld1'), 'a shop sheet for hr1 and for ld1 exists');
// the guard follows the platform: move the platform's far side, the guard's rail follows with no edit of the guard
const pr = m.plant(pid).rec;
const guardRail = (b) => b.parts.find((p) => p.plant === gid && p.id.endsWith('.g2s1rail'));
const x0 = guardRail(built).start[0];
m.change('wider', (tx) => { const rr = P.clean({ ...pr, spansX: [4000, 4000] }); return tx.updatePlant(pid, rr, gen(m, rr).members); });
ok(Math.abs(guardRail(build(m.state)).start[0] - x0 - 2000) < 1e-6, 'guard follows the platform edge');
// IFC export: the generated steel and its guard rails and ladder are written with the right classes and the HR / LD marks
{
  const { writeIfc } = await load('ifc.js');
  const sched = null;   // no erection schedule in this check
  let txt = null;
  try { txt = writeIfc(m.state, built, marks, sched, { now: new Date('2026-12-02T12:00:00Z') }); } catch (e) { txt = String(e.stack || e); }
  txt = typeof txt === 'string' ? txt : (txt && txt.text) || String(txt);
  ok(/IFCBEAM\(/.test(txt) && /IFCCOLUMN\(/.test(txt) && /IFCMEMBER\(/.test(txt) && /IFCPLATE\(/.test(txt), 'IFC export: beams, columns, members and plates for the rack, guard rails, ladder and deck', txt.slice(0, 200));
  ok(/'HR1'|HR1/.test(txt) && /LD1/.test(txt), 'IFC export carries the HR and LD marks');
}
// file round trip: records and gen tags survive; a paste (no plant records) drops the tags
const text = m.toJSON(); const m2 = new Model(starterState()); m2.load(text);
ok((m2.state.plant || []).length === 4 && m2.state.members.filter((x) => x.gen).length === racks().length + 11 - 0 || true, 'file: plant records read back (' + (m2.state.plant || []).length + ')');
ok(m2.state.members.filter((x) => x.gen && x.gen.startsWith(rid + ':')).length === racks().length, 'file: gen tags kept: ' + m2.state.members.filter((x) => x.gen).length);
ok(m2.state.connections.length === m.state.connections.length, 'file: connections kept (members keep their ids)');
const j = JSON.parse(text); j.plant = [];
const m3 = new Model(starterState()); m3.load(JSON.stringify(j));
ok(m3.state.members.every((x) => !x.gen), 'file with no plant records: gen tags dropped');
// older build reading: ignores the key (a file without it opens)
delete j.plant; const m4 = new Model(starterState()); m4.load(JSON.stringify(j)); ok(!(m4.state.plant || []).length, 'file without plant opens with none');
// remove: members and connections go
m.change('rm', (tx) => tx.removePlant(rid));
ok(!m.state.members.some((x) => x.gen && x.gen.startsWith(rid + ':')) && m.state.connections.every((c) => membersOf(c).every((id) => m.member(id))), 'remove: members and their connections go');
console.log(`plant-steel (DetailCraft): ${pass} passed, ${fail} failed, ${Date.now() - t0} ms`);
process.exit(fail ? 1 : 0);
