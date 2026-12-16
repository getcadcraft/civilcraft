/* SPDX-License-Identifier: Apache-2.0 */
/** own-psets-test.mjs: property sets of your own (MW.497, lane 1), DOM-free:  node bin/test-bimcraft.mjs --ownpsets  or run this file directly. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function ownPsetsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (c, label, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const P = await import(path.join(APP, 'own-psets.js'));
  const G = Array.from({ length: 10 }, (_, i) => 'door' + i);
  const A = (p, ...x) => { const r = P.addSet(p, ...x); if (!r.ok) throw new Error(r.error); return r.project; };

  console.log('== the list and its refusals');
  ok(P.nameProblem('Pset_Mine').code === 'standard' && P.nameProblem('qto_x').code === 'quantity' && P.nameProblem('  ').code === 'empty' && P.nameProblem('Handover') === null, 'Pset_ and Qto_ names are refused with the reason');
  ok(!P.addSet(P.emptyProject(), 'Pset_X').ok && !P.addSet(A(P.emptyProject(), 'H'), 'h').ok, 'a standard or repeated name is refused');
  ok(!P.addSet(P.emptyProject(), 'S', [{ name: 'c', kind: 'choice', list: [] }]).ok && !P.addSet(P.emptyProject(), 'S', [{ name: 'a', kind: 'text' }, { name: 'A', kind: 'text' }]).ok, 'an empty choice and two same-named fields are refused');
  let p = A(P.emptyProject(), 'Handover', [{ name: 'Installer', kind: 'text' }, { name: 'Warranty years', kind: 'number', start: 2 }, { name: 'Checked', kind: 'yesno' }]);

  console.log('== put on, fill, add, rename');
  let r = P.putSet(p, 'Handover', G, []);
  let hs = P.applyToHolders([], r.changes);
  ok(r.changes.length === 30 && hs.length === 10 && hs[0].sets.Handover.Installer === '' && hs[0].sets.Handover['Warranty years'] === 2 && hs[0].sets.Handover.Checked === false, 'ten doors get the set with start values');
  ok(P.putSet(p, 'Handover', G, hs).changes.length === 0, 'putting it on again changes nothing');
  r = P.setValue(p, 'Handover', 'Installer', 'Ana', G, hs);
  const hs2 = P.applyToHolders(hs, r.changes);
  ok(r.changes.length === 10 && hs2.every((h) => h.sets.Handover.Installer === 'Ana') && hs.every((h) => h.sets.Handover.Installer === ''), 'one edit fills all ten; the old state is untouched (one undo = the old state)');
  ok(!P.setValue(p, 'Handover', 'Warranty years', 'abc', G, hs).ok && P.setValue(p, 'Handover', 'Warranty years', '2,5', G, hs).changes[0].value === 2.5 && P.setValue(p, 'Handover', 'Checked', 'yes', G, hs).changes[0].value === true, 'numbers and yes/no are checked');
  const lp = A(P.emptyProject(), 'Size', [{ name: 'Gap', kind: 'length' }]);
  ok(Math.abs(P.setValue(lp, 'Size', 'Gap', 1.5, ['d'], [{ guid: 'd', sets: { Size: { Gap: 0 } } }], { displayMm: 25.4, fileMm: 1 }).changes[0].value - 38.1) < 1e-12, 'a length typed in inches is stored in the file units');
  const cp = A(P.emptyProject(), 'C', [{ name: 'Pick', kind: 'choice', list: ['a', 'b'], start: 'b' }]);
  ok(P.startValue(cp.sets[0].fields[0]) === 'b' && !P.setValue(cp, 'C', 'Pick', 'z', ['d'], [{ guid: 'd', sets: { C: { Pick: 'b' } } }]).ok, 'a choice starts on its start value and refuses what is not listed');
  r = P.addField(p, 'Handover', { name: 'Serial', kind: 'text', start: 'n/a' }, hs2);
  let hs3 = P.applyToHolders(hs2, r.changes);
  ok(hs3.every((h) => h.sets.Handover.Serial === 'n/a' && h.sets.Handover.Installer === 'Ana') && r.project.sets[0].fields.length === 4, 'a new field shows on all ten, values kept');
  ok(!P.addField(r.project, 'Handover', { name: 'serial', kind: 'text' }, hs3).ok, 'a repeated field name is refused');
  p = r.project;
  r = P.renameField(p, 'Handover', 'Serial', 'Serial no', hs3);
  hs3 = P.applyToHolders(hs3, r.changes); p = r.project;
  ok(hs3.every((h) => h.sets.Handover['Serial no'] === 'n/a' && !('Serial' in h.sets.Handover)) && !P.renameField(p, 'Handover', 'Serial no', 'installer', hs3).ok, 'a renamed field is followed on all; a clash is refused');

  console.log('== split and merge');
  const s = P.splitSet(p, 'Handover', ['Checked'], 'Check', hs3);
  const hs4 = P.applyToHolders(hs3, s.changes);
  ok(s.ok && s.project.sets.length === 2 && hs4.every((h) => 'Checked' in h.sets.Check && !('Checked' in h.sets.Handover) && h.sets.Handover.Installer === 'Ana'), 'Checked moves to a new set on every element');
  ok(!P.splitSet(p, 'Handover', ['Nope'], 'X', hs3).ok && P.splitSet(p, 'Handover', ['Nope'], 'X', hs3).field === 'Nope' && !P.splitSet(p, 'Handover', p.sets[0].fields.map((f) => f.name), 'X', hs3).ok && !P.splitSet(p, 'Handover', ['Checked'], 'Qto_X', hs3).ok, 'split refuses an unknown field, all fields and a standard name');
  const m = P.mergeSets(s.project, 'Handover', 'Check', hs4);
  const hs5 = P.applyToHolders(hs4, m.changes);
  ok(m.ok && m.project.sets.length === 1 && m.project.sets[0].fields.length === 4 && hs5.every((h) => !h.sets.Check && h.sets.Handover.Checked === false && h.sets.Handover.Installer === 'Ana'), 'merge puts it back');
  const clash = A(A(P.emptyProject(), 'X', [{ name: 'F', kind: 'text' }]), 'Y', [{ name: 'f', kind: 'number' }]);
  const mc = P.mergeSets(clash, 'X', 'Y', []);
  ok(!mc.ok && mc.field === 'f', 'merge with a field of another kind is refused with the field named');
  const part = A(A(P.emptyProject(), 'X', [{ name: 'F', kind: 'text' }]), 'Y', [{ name: 'G', kind: 'text' }]);
  const mp = P.mergeSets(part, 'X', 'Y', [{ guid: 'a', sets: { X: { F: 'k' } } }, { guid: 'b', sets: { Y: { G: 'v' } } }]);
  const hp = P.applyToHolders([{ guid: 'a', sets: { X: { F: 'k' } } }, { guid: 'b', sets: { Y: { G: 'v' } } }], mp.changes);
  ok(hp[0].sets.X.F === 'k' && hp[0].sets.X.G === '' && hp[1].sets.X.F === '' && hp[1].sets.X.G === 'v' && !hp[1].sets.Y, 'merge fills the missing fields of each element with start values');

  console.log('== take off, remove, rename a set, read');
  const t = P.takeOff(p, 'Handover', G.slice(0, 3), hs3);
  ok(P.applyToHolders(hs3, t.changes).filter((h) => h.sets.Handover).length === 7, 'take off from three');
  const rs = P.renameSet(p, 'Handover', 'Handover 2', hs3), hr = P.applyToHolders(hs3, rs.changes);
  ok(hr.every((h) => h.sets['Handover 2'].Installer === 'Ana' && !h.sets.Handover) && !P.renameSet(p, 'Handover', 'Pset_Z', hs3).ok, 'a renamed set is followed; a standard name refused');
  ok(P.applyToHolders(hs3, P.removeSet(p, 'Handover', hs3).changes).every((h) => !h.sets.Handover) && P.removeField(p, 'Handover', 'Installer', hs3).changes.length === 10, 'remove a set and a field everywhere');
  ok(P.isOwn(p, 'handover') && !P.isOwn(p, 'Pset_WallCommon') && P.fits(p, 'Handover', { Installer: 1 }) && !P.fits(p, 'Handover', { Other: 1 }), 'ours when the list names it; a foreign set fits only when its fields do');
  ok(P.columns(p).map((c) => c.name).join() === 'Handover.Installer,Handover.Warranty years,Handover.Checked,Handover.Serial no', 'fields are listed as columns');
  ok(P.KINDS.every((k) => P.IFC_TYPE[k]), 'every kind has an IFC type');

  console.log('== a file of sets, carried to another project (MW.791)');
  {
    const F = await import(path.join(APP, 'own-psets-file.js'));
    const src = A(P.emptyProject(), 'Handover', [{ name: 'Installer', kind: 'text', start: 'n/a' }, { name: 'Warranty years', kind: 'number', start: 2 }, { name: 'Clearance', kind: 'length', start: 1200 }, { name: 'State', kind: 'choice', list: ['open', 'closed'], start: 'closed' }, { name: 'Checked', kind: 'yesno', start: true }]);
    const two = A(src, 'Other', [{ name: 'Note', kind: 'text' }]);
    const text = F.writeSets(two, ['Handover']);
    const rd = F.readSets(text);
    ok(rd.ok && rd.sets.length === 1 && JSON.stringify(rd.sets) === JSON.stringify(src.sets), 'write then read gives the same sets (only the ticked one)', rd);
    ok(!/guid/i.test(text) && JSON.parse(text).version === 1 && F.readSets(F.writeSets(two)).sets.length === 2, 'the file has a kind, a version and no ids; all sets when none are named');
    const feet = F.writeSets(src, null, 304.8);
    ok(JSON.parse(feet).sets[0].fields[2].start === 1200 * 304.8, 'a project in feet writes millimetres');
    const b = F.bringSets(P.emptyProject(), F.readSets(F.writeSets(src, null, 1)).sets, [{ name: 'Handover' }], [], 304.8);
    ok(b.ok && b.added.join() === 'Handover' && b.project.sets[0].fields[2].start * 304.8 === 1200, 'and reads back as the same real length', b.project?.sets[0].fields[2]);
    ok(F.planBring(src, rd.sets)[0].there && !F.planBring(P.emptyProject(), rd.sets)[0].there && F.planBring(A(P.emptyProject(), 'HANDOVER'), rd.sets)[0].missing.length === 5, 'a set the project has by name is marked');
    let own = P.removeField(src, 'Handover', 'Clearance').project;
    own = P.addField(own, 'Handover', { name: 'Local', kind: 'text', start: 'x' }).project;
    const held = P.applyToHolders([], P.putSet(own, 'Handover', ['w'], []).changes);
    held[0].sets.Handover.Installer = 'Ana'; held[0].sets.Handover.State = 'open';
    const skip = F.bringSets(own, rd.sets, [{ name: 'Handover' }], held);
    ok(skip.ok && !skip.changes.length && !skip.updated.length && !skip.added.length && skip.project === own, 'skip (the default) changes nothing');
    const miss = F.bringSets(own, rd.sets, [{ name: 'Handover', mode: 'missing' }], held);
    const hm = P.applyToHolders(held, miss.changes)[0].sets.Handover;
    ok(miss.ok && miss.updated.join() === 'Handover' && miss.changes.length === 1 && hm.Clearance === 1200 && hm.Installer === 'Ana' && hm.Local === 'x', 'add the missing fields: the field is back on the element, values kept', hm);
    ok(F.bringSets(src, rd.sets, [{ name: 'Handover', mode: 'missing' }]).same.join() === 'Handover', 'nothing missing: nothing changes');
    const narrow = F.readSets(F.writeSets(A(P.emptyProject(), 'Handover', [{ name: 'State', kind: 'choice', list: ['new', 'done'], start: 'done' }, { name: 'installer', kind: 'text' }]))).sets;
    const rep = F.bringSets(own, narrow, [{ name: 'Handover', mode: 'replace' }], held);
    const hr2 = P.applyToHolders(held, rep.changes)[0].sets.Handover;
    ok(rep.ok && rep.project.sets[0].fields.map((f) => f.name).join() === 'State,Installer' && JSON.stringify(Object.keys(hr2).sort()) === '["Installer","State"]' && hr2.Installer === 'Ana' && hr2.State === 'done', 'replace: the set is the file\'s, kept values stay, a value no longer listed goes back to the start', hr2);
    const none = F.bringSets(own, [{ name: 'Handover', fields: [] }], [{ name: 'Handover', mode: 'replace' }], held);
    ok(none.ok && !P.applyToHolders(held, none.changes)[0].sets.Handover, 'replace with a set of no fields takes the set off (no empty set in the model)');
    const other = A(P.emptyProject(), 'Handover', [{ name: 'Installer', kind: 'number' }]);
    const cl = F.bringSets(other, rd.sets, [{ name: 'Handover', mode: 'replace' }]);
    ok(cl.ok && cl.skipped[0].fields.join() === 'Installer' && !cl.changes.length && cl.project === other, 'a field of another kind: the set is skipped and the field named', cl.skipped);
    const bad = (o) => F.readSets(typeof o === 'string' ? o : JSON.stringify({ kind: F.FILE_KIND, version: 1, sets: [], ...o }));
    ok(bad('{"a":1}').error === 'notours' && bad('not json').error === 'notours' && bad('[]').error === 'notours' && bad({ kind: 'x' }).error === 'notours', 'a file that is not ours is refused');
    ok(bad({ version: 2 }).error === 'newer', 'a newer version is refused');
    ok(bad({ sets: [{ name: 'Pset_X', fields: [] }] }).error === 'badname' && bad({ sets: [{ name: 'S', fields: [{ name: 'Qto_a', kind: 'text' }] }] }).name === 'Qto_a' && bad({ sets: [{ name: ' ', fields: [] }] }).error === 'badname', 'a set or field name the editor refuses is refused');
    ok(bad({ sets: [{ name: 'S', fields: [{ name: 'a', kind: 'blob' }] }] }).error === 'damaged' && bad({ sets: [{ name: 'S', fields: [] }, { name: 's', fields: [] }] }).error === 'damaged' && bad({ sets: [null] }).error === 'damaged' && bad('x'.repeat(F.MAX_BYTES + 1)).error === 'toobig', 'damaged and oversized files are refused');
  }

  if (WebIFC && IfcModel) {
    console.log('== the IFC writer: ten doors, write, undo, save, reopen');
    const N = await import(path.join(APP, 'new-model.js')), OPS = await import(path.join(APP, 'model-ops.js'));
    const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js')), { ModelWriter } = await import(path.join(APP, 'model-write.js'));
    const W = await import(path.join(APP, 'own-psets-ifc.js'));
    const text = N.newBuilding({ name: 'Own sets', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'o.ifc', now: new Date('2026-12-11T12:00:00Z') });
    const load = async (bytes) => { const m = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => m.load(b))(bytes); return m; };
    const ed = new IfcEditor(WebIFC, await load(new TextEncoder().encode(text)));
    const L1 = OPS.snapshotModel(ed).levels[0].guid;
    ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [12000, 0] }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
    const wall = OPS.snapshotModel(ed).walls[0];
    for (let i = 0; i < 10; i++) ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'door-single', offset: 500 + i * 1100, face: 'left' }));
    p = A(P.emptyProject(), 'Handover', [{ name: 'Installer', kind: 'text' }, { name: 'Warranty years', kind: 'number', start: 2 }, { name: 'Checked', kind: 'yesno' }]);
    const w = () => new ModelWriter(ed.W, ed.api, ed.mid);
    const doors = OPS.snapshotModel(ed).openings?.map((o) => o.guid) || [];
    ok(doors.length === 10, 'ten doors drawn', doors.length);
    const run = (changes, proj) => ed.modelChange((e) => { const mw = new ModelWriter(e.W, e.api, e.mid); return mw.run((x) => { if (proj) W.writeList(x, proj); W.applyChanges(x, changes); }); }, { label: 'own sets' });
    const holders = () => W.readHolders(w(), p);
    const n0 = ed.changes.length;
    run(P.putSet(p, 'Handover', doors, []).changes, p);
    let h = holders();
    ok(h.length === 10 && h.every((x) => x.sets.Handover.Installer === '' && x.sets.Handover['Warranty years'] === 2 && x.sets.Handover.Checked === false), 'put on ten: each reads back the set with start values', h[0]);
    ok(W.readList(w()).sets[0].name === 'Handover', 'the list is kept in the file');
    run(P.setValue(p, 'Handover', 'Installer', 'Ana', doors, h).changes);
    h = holders();
    ok(h.every((x) => x.sets.Handover.Installer === 'Ana'), 'one fill sets all ten');
    ok(ed.changes.length === n0 + 2, 'each bulk write is one undo step', ed.changes.length - n0);
    ed.undo(); h = holders();
    ok(h.every((x) => x.sets.Handover.Installer === ''), 'one undo takes the fill back');
    ed.redo(); h = holders();
    run(P.addField(p, 'Handover', { name: 'Serial', kind: 'text', start: 'n/a' }, h).changes, (p = P.addField(p, 'Handover', { name: 'Serial', kind: 'text', start: 'n/a' }, h).project));
    h = holders(); ok(h.every((x) => x.sets.Handover.Serial === 'n/a'), 'a new field shows on all ten');
    const rn = P.renameField(p, 'Handover', 'Serial', 'Serial no', h); p = rn.project; run(rn.changes, p); h = holders();
    ok(h.every((x) => x.sets.Handover['Serial no'] === 'n/a' && !('Serial' in x.sets.Handover)), 'a renamed field is followed on all');
    const sp = P.splitSet(p, 'Handover', ['Checked'], 'Check', h); p = sp.project; run(sp.changes, p); h = holders();
    ok(h.every((x) => x.sets.Check.Checked === false && !('Checked' in x.sets.Handover)), 'split: Checked is in its own set');
    const mg = P.mergeSets(p, 'Handover', 'Check', h); p = mg.project; run(mg.changes, p); h = holders();
    ok(h.every((x) => x.sets.Handover.Checked === false && !x.sets.Check), 'merge puts it back');
    // a door of another program: a set shared by several elements is copied before a change
    const mw = w(), idsD = doors.map((g) => mw.productByGuid(g));
    ed.modelChange((e) => new ModelWriter(e.W, e.api, e.mid).run((x) => { const ps = x.pset('Shared', [['K', 'IFCTEXT', 'v']]); x.relateDef(idsD[0], ps); x.relateDef(idsD[1], ps); }), { label: 'shared' });
    const sh = { sets: [{ name: 'Shared', fields: [{ name: 'K', kind: 'text' }] }] };
    run(P.setValue(sh, 'Shared', 'K', 'new', [doors[0]], W.readHolders(w(), sh)).changes);
    const hv = Object.fromEntries(W.readHolders(w(), sh).map((x) => [x.guid, x.sets.Shared.K]));
    ok(hv[doors[0]] === 'new' && hv[doors[1]] === 'v', 'a set shared with another element is copied: only the picked one changes', hv);
    run(P.takeOff(p, 'Handover', doors.slice(0, 3), holders()).changes);
    ok(holders().length === 7, 'take off from three');
    run(P.putSet(p, 'Handover', doors.slice(0, 3), holders()).changes);
    run(P.setValue(p, 'Handover', 'Installer', 'Ana', doors, holders()).changes);
    const bytes = ed.save();
    const re = await load(bytes);
    const w2 = new ModelWriter(WebIFC, re.api || ed.api, re.modelID ?? ed.mid);
    ok(true, 'saved ' + bytes.length + ' bytes');
    const txt = new TextDecoder().decode(bytes);
    ok(/IFCPROPERTYSET\([^;]*'Handover'/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Installer',\$,IFCTEXT\('Ana'\)/.test(txt) && /IFCPROPERTYSINGLEVALUE\('Warranty years',\$,IFCREAL\(2\.?\)/.test(txt) && /IFCBOOLEAN\(\.F\.\)/.test(txt), 'the IFC text holds ordinary property sets, text, real and boolean values');
    const ed2 = new IfcEditor(WebIFC, re);
    const wr = new ModelWriter(ed2.W, ed2.api, ed2.mid);
    const list = W.readList(wr);
    const back = W.readHolders(wr, list);
    ok(list.sets.length === 1 && list.sets[0].fields.length === 4 && back.filter((x) => x.sets.Handover).length === 10 && back.every((x) => !x.sets.Handover || x.sets.Handover.Installer === 'Ana'), 'reopened: sets, fields and values are there', { n: back.length, list: list.sets.length });
  }
  console.log(bad ? bad + ' FAILED' : 'all ok');
  return bad ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
  process.exit(await ownPsetsMode({ APP }));
}
