/* SPDX-License-Identifier: Apache-2.0 */
/**
 * issue-package-test.mjs: the issue package (MW.888), DOM-free:
 *   node bin/test-bimcraft.mjs --issuepackage
 * A small real model pair: issue A, then a wall moved, a door deleted and a window added. The file list, the element rows, the
 * quantities, the changes, a first issue, no sheets, and the kept copies of the model.
 */
import path from 'node:path';

export async function issuePackageMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const P = await import(path.join(APP, 'issue-package.js'));
  const OPS = { ...(await import(path.join(APP, 'model-ops.js'))) };
  const MOD = await import(path.join(APP, 'model-modify.js'));
  const { propertyIndex } = await import(path.join(APP, 'ifc-props.js'));
  const { totals } = await import(path.join(APP, 'ifc-qto.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { zip, unzip } = await import(path.join(APP, 'bcf.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const text = (b) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); const model = await quiet((b) => eng.load(b))(bytes); const ed = new IfcEditor(WebIFC, eng); return { ed, model, ix: propertyIndex(WebIFC, ed.api, ed.mid, model), matrix: null, bytes }; };
  const bytesOf = (S) => { const o = S.ed.save(); return typeof o === 'string' ? new TextEncoder().encode(o) : o; };

  console.log('== the model of issue A: three walls, a door');
  let S = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Pack house', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'pack.ifc', now: new Date('2026-12-15T00:00:00Z') })));
  const L1 = OPS.snapshotModel(S.ed).levels[0];
  S.ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [0, 4000], b: [6000, 4000] }, { a: [0, 8000], b: [6000, 8000] }], typeKey: 'ext-2x6', height: 2700 }));
  let walls = OPS.snapshotModel(S.ed).walls;
  const wallA = walls.find((w) => Math.abs(w.a[1]) < 1), wallB = walls.find((w) => Math.abs(w.a[1] - 4000) < 1), wallC = walls.find((w) => Math.abs(w.a[1] - 8000) < 1);
  S.ed.modelChange(OPS.placeOpening({ wall: wallA.guid, typeKey: 'door-single', offset: 1000, face: 'left' }));
  const A = await boot(bytesOf(S));

  const words = { cls: 'Class', name: 'Name', type: 'Type', level: 'Level', count: 'Count', total: 'Total', leftOut: (h) => h + ' (left out)', elements: 'Elements', changes: 'Changes', counts: (c) => c.added + '/' + c.removed + '/' + c.changed, first: 'No issue before.', notKept: (c) => 'Model of ' + c + ' not kept.', head: (a, b) => a + ' to ' + b,
    say: { added: (v) => v.name + ' added', removed: (v) => v.name + ' removed', moved: (v) => v.name + ' moved ' + v.d, reshaped: (v) => v.name + ' reshaped', prop: (v) => v.name + ' ' + v.field }, csv: { added: 'Added', removed: 'Removed', moved: 'Moved', changed: 'Changed', change: 'Change' } };
  const cover = { title: 'Issue package', rows: [['Project', 'Pack house'], ['Revision', 'A'], ['To', 'Council']], sheetsTitle: 'Sheets', sheets: ['A-101 Plan'], notes: [] };
  const kinds = P.quantityKinds(A.ed.api, A.ed.mid);
  const first = await P.buildIssuePackage({ ifc: A.bytes, pdf: new TextEncoder().encode('%PDF-1.4 x'), side: A, code: 'A', cover, words, kinds, units: { length: 'mm', area: 'm²', volume: 'm³' } });
  ok(first.files.map((f) => f.name).join() === '00-cover.txt,01-model.ifc,02-sheets.pdf,03-elements.csv,04-quantities.csv,05-changes.csv,05-changes.txt', 'seven files', first.files.map((f) => f.name));
  const file = (r, n) => r.files.find((f) => f.name === n);
  const rows = (b) => text(b).replace(/^﻿/, '').trim().split('\r\n');
  const el = rows(file(first, '03-elements.csv').data);
  ok(el.length - 1 === A.ix.ids.length && first.elements === A.ix.ids.length, 'an element row for each element of the model', [el.length, A.ix.ids.length]);
  ok(/^GlobalId,Class,Name,Type,Level,/.test(el[0]) && el.some((r) => r.includes('IfcDoor') && r.includes('Level 1')), 'element columns, the door on its level', el);
  ok(/\((mm|m²|m³)\)/.test(el[0]), 'units in the header', el[0]);
  ok(text(file(first, '03-elements.csv').data).startsWith('﻿') && text(file(first, '04-quantities.csv').data).startsWith('﻿'), 'CSV files start with a byte order mark');
  const g = P.defaultGrouping(A.ix), res = totals(A.ix, g), q = rows(file(first, '04-quantities.csv').data);
  ok(q.length === res.rows.length + 2 && q.at(-1).startsWith('Total,' + res.total.count + ',') && res.total.sums.every((v) => q.at(-1).includes(String(v))), 'quantity totals as the panel adds them up', q);
  ok(text(file(first, '05-changes.txt').data) === 'No issue before.\n' && text(file(first, '05-changes.csv').data).includes('No issue before.'), 'a first issue says there is none before');
  ok(text(file(first, '00-cover.txt').data).includes('Elements: ' + A.ix.ids.length) && text(file(first, '00-cover.txt').data).includes('To: Council'), 'the cover counts and names who it goes to');

  console.log('== issue B: a wall moved, the door deleted, a window added');
  S = await boot(A.bytes);
  S.ed.modelChange(OPS.removeOpenings([OPS.snapshotModel(S.ed).openings[0].guid]));
  S.ed.modelChange(OPS.placeOpening({ wall: wallB.guid, typeKey: 'win-casement', offset: 2000, face: 'left' }));
  S.ed.modelChange(MOD.moveElements([{ guid: wallC.guid, dx: 0, dy: 500 }]));
  const B = await boot(bytesOf(S));
  const second = await P.buildIssuePackage({ ifc: B.bytes, side: B, prev: A, prevCode: 'A', code: 'B', cover: { ...cover, sheets: [], notes: ['No sheets.'] }, words, kinds });
  ok(second.files.map((f) => f.name).join() === '00-cover.txt,01-model.ifc,03-elements.csv,04-quantities.csv,05-changes.csv,05-changes.txt', 'no sheets: no 02', second.files.map((f) => f.name));
  ok(text(file(second, '00-cover.txt').data).includes('No sheets.'), 'and the cover says so');
  ok(JSON.stringify(second.counts) === JSON.stringify({ added: 1, removed: 1, changed: 3 }), 'one added, one removed; changed = the moved wall and the two walls whose openings changed', second.counts);
  const ch = rows(file(second, '05-changes.csv').data).slice(1).map((r) => r.split(','));
  const of = (kind) => ch.filter((r) => r[0] === kind);
  ok(of('Added').length === 1 && /window/i.test(of('Added')[0][2]) && of('Removed').length === 1 && /door/i.test(of('Removed')[0][2]) && of('Moved').length === 1 && of('Moved')[0][1] === wallC.guid && of('Moved')[0][5] === '0.5', 'the CSV names the window added, the door removed, the wall moved 0.5 m', ch);
  ok(of('Changed').concat(of('Shape changed')).every((r) => [wallA.guid, wallB.guid].includes(r[1])), 'nothing else but the two walls that host them', ch);
  const said = text(file(second, '05-changes.txt').data).trim().split('\n');
  ok(said.filter((l) => / added$/.test(l)).length === 1 && said.filter((l) => / removed$/.test(l)).length === 1 && said.filter((l) => / moved /.test(l)).length === 1 && said.length === ch.length + 1, 'the text file says the same, a line a change', said);
  const lost = await P.buildIssuePackage({ ifc: B.bytes, side: B, prevCode: 'A', code: 'B', cover, words });
  ok(text(file(lost, '05-changes.txt').data) === 'Model of A not kept.\n', 'an issue before whose model was not kept is said so');

  console.log('== the zip and the kept copies');
  const back = await unzip(zip(first.files));
  ok([...(back.keys?.() ? back.keys() : Object.keys(back))].length === 7, 'the zip holds the seven files');
  const kept = await P.packKept(A.bytes);
  ok(kept.startsWith(P.KEEP_MARK) && kept.length < A.bytes.length / 2, 'the kept copy is compressed', [kept.length, A.bytes.length]);
  const again = await P.unpackKept(kept);
  ok(again.length === A.bytes.length && again.every((v, i) => v === A.bytes[i]), 'and comes back byte for byte');
  ok((await P.unpackKept('')) === null && (await P.unpackKept(P.KEEP_MARK + 'AAAA')) === null, 'nothing or damage reads as not kept');
  const holds = new TextEncoder().encode("#1=X('" + kept + "',IFCTEXT('" + kept + "'));\nrest");
  ok(text(P.stripKept(holds)) === "#1=X('',IFCTEXT(''));\nrest" && P.stripKept(A.bytes) === A.bytes, 'kept copies are emptied out of an IFC, so they never nest');

  console.log('== removing an issue removes its kept copy');
  const IS = await import(path.join(APP, 'issue-set.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  S = await boot(A.bytes);
  const wr = () => new ModelWriter(WebIFC, S.ed.api, S.ed.mid), pj = () => S.ed.api.GetLineIDsWithType(S.ed.mid, WebIFC.IFCPROJECT).get(0);
  const issue = IS.planFor(wr(), null, { id: 'iA', date: '2026-12-15', allowEmpty: true });
  S.ed.modelChange(IS.recordIssueOp(issue));
  ok(issue.sheets.length === 0 && IS.readIssues(wr()).issues.length === 1, 'an issue without sheets is recorded when the package asks for it');
  S.ed.modelChange(OPS.op((w) => { w.upsertPset(pj(), IS.ISSUES_PSET, [['Model_iA', 'IFCTEXT', kept], ['Pack_iA', 'IFCTEXT', '{}']]); return { id: pj(), ids: [] }; }));
  ok((await P.unpackKept(wr().readPset(pj(), IS.ISSUES_PSET).Model_iA))?.length === A.bytes.length, 'the kept copy reads back out of the model');
  S.ed.modelChange(IS.setHistoryOp({ ...IS.readIssues(wr()), issues: [] }, { dropPrints: ['iA'] }));
  ok(!wr().readPset(pj(), IS.ISSUES_PSET).Model_iA && !text(bytesOf(S)).includes(P.KEEP_MARK), 'and is gone from the file when the issue is removed');

  console.log('\n' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}
