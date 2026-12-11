/* SPDX-License-Identifier: Apache-2.0 */
/** own-psets-test.mjs: property sets of your own (MW.497, lane 1), DOM-free:  node bin/test-bimcraft.mjs --ownpsets  or run this file directly. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function ownPsetsMode({ APP }) {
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
  console.log(bad ? bad + ' FAILED' : 'all ok');
  return bad ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
  process.exit(await ownPsetsMode({ APP }));
}
