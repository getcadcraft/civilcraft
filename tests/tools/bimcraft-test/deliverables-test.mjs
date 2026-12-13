/* SPDX-License-Identifier: Apache-2.0 */
/** `node bin/test-bimcraft.mjs --deliverables` (0.14 MW.339): the deliverables store (deliverables.js), no DOM. */
import fs from 'node:fs';
import path from 'node:path';

export async function deliverablesMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const D = await import(path.join(APP, 'deliverables.js'));
  const R = await import(path.join(APP, 'responsibilities.js'));
  const V = await import(path.join(APP, 'views-model.js'));
  const IS = await import(path.join(APP, 'issue-set.js'));
  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  const t = (k, v = {}) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (m, n) => v[n] ?? m);
  let bad = 0;
  const ok = (c, label, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); };
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return { eng, ed: new IfcEditor(WebIFC, eng) }; };
  const text = N.newBuilding({ name: 'Sample house', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-01T12:00:00Z') });
  let { ed } = await open(new TextEncoder().encode(text));
  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const save = (d, o) => ed.modelChange(D.saveOp(d, o), { label: 'Deliverables', verb: 'Saved' });
  const fill = (n) => ({ stages: [], deliverables: Array.from({ length: n }, (_, i) => ({ id: 'd' + (i + 1), title: 'Item ' + (i + 1), kind: 'document' })) });

  console.log('== Rows from the model');
  for (const s of V.readSheets(W())) ed.modelChange(V.deleteSheet(s.id));
  const sheet = (number, title) => ed.modelChange(V.saveSheet({ number, title, paper: 'a3', views: [] })).sheet;
  const ids = [sheet('A-101', 'Level 1 plan'), sheet('A-102', 'Level 2 plan'), sheet('A-201', 'Elevations')];
  const sheets = V.readSheets(W()).map((s) => ({ id: s.id, number: s.number, title: s.title }));
  const scheds = [{ key: 'doors', title: 'Doors' }, { key: 'windows', title: 'Windows' }];
  let r = D.addFromModel(D.emptyData(), { sheets, schedules: scheds });
  ok(r.added === 5 && r.data.deliverables.length === 5, 'a row per sheet (3) and schedule (2)', r.added);
  ok(r.data.deliverables[0].title === 'A-101 Level 1 plan' && r.data.deliverables[0].kind === 'sheet' && r.data.deliverables[0].ref === ids[0], 'a sheet row is tied by its id and named by number and title');
  const r2 = D.addFromModel(r.data, { sheets, schedules: scheds });
  ok(r2.added === 0 && r2.data.deliverables.length === 5, 'a second run adds nothing (no duplicates)');
  const r3 = D.addFromModel(r.data, { sheets: [...sheets, { id: 'sheet-99', number: 'A-301', title: 'Sections' }], schedules: scheds });
  ok(r3.added === 1, 'a new sheet adds one row');
  ok(D.liveOf(r.data.deliverables[0], { sheets: sheets.map((s) => (s.id === ids[0] ? { ...s, number: 'A-111', title: 'Ground plan' } : s)) }).label === 'A-111 Ground plan', 'a tied row shows the sheet as it is now (renamed)');
  const gone = D.liveOf(r.data.deliverables[0], { sheets: sheets.slice(1) });
  ok(gone.removed === true && gone.label === 'A-101 Level 1 plan', 'a deleted sheet leaves the row flagged "sheet removed"');
  ok(D.liveOf(r.data.deliverables[3], { sheets, schedules: [] }).removed === true && D.liveOf(r.data.deliverables[3], { sheets, schedules: scheds }).removed === false, 'a schedule row is flagged when the schedule is gone');

  console.log('== Clean (untrusted)');
  const c = D.cleanData({ stages: [{ id: 's1', name: ' Design ' }, { id: 's1', name: 'design' }, { name: '' }, 'x'], deliverables: [{ id: 'd1', title: 'A', kind: 'weird', stage: 's1', party: 'zz', due: '2026-02-30', status: 'done' }, { title: '' }, 7, { id: '../x', title: 'B<script>', status: 'issued', due: '2026-03-04', issue: { id: 'i1', name: 'Council', date: '2026-03-05' } }] }, new Set(['p1']));
  ok(c.data.stages.length === 1 && c.data.stages[0].name === 'Design', 'duplicate and blank stages dropped');
  ok(c.data.deliverables.length === 2 && c.data.deliverables[0].kind === 'document' && c.data.deliverables[0].party === '' && c.data.deliverables[0].due === '' && c.data.deliverables[0].status === 'not started', 'bad kind, party, date and status are cleaned');
  ok(c.data.deliverables[1].id === 'd2' && c.data.deliverables[1].issue.name === 'Council', 'hostile id replaced; issue kept');
  ok(c.errors.length >= 6, 'each said (' + c.errors.length + ')');
  ok(D.cleanData('{bad').errors[0].key === 'dlv.err.json', 'broken JSON said');
  let key = ''; try { D.saveOp('{bad'); } catch (e) { key = e.key; }
  ok(key === 'dlv.err.json', 'broken JSON refused by saveOp');

  console.log('== The late rule, with a set date');
  const dl = (o) => ({ id: 'd', title: 'x', kind: 'sheet', ref: '', party: '', stage: '', due: '', status: 'not started', issue: null, note: '', ...o });
  ok(D.isLate(dl({ due: '2026-12-10' }), '2026-12-11') && !D.isLate(dl({ due: '2026-12-11' }), '2026-12-11') && !D.isLate(dl({ due: '2026-12-12' }), '2026-12-11'), 'late only when due is before today');
  ok(!D.isLate(dl({ due: '2026-01-01', status: 'issued' }), '2026-12-11') && !D.isLate(dl({ due: '2026-01-01', status: 'accepted' }), '2026-12-11') && D.isLate(dl({ due: '2026-01-01', status: 'for review' }), '2026-12-11'), 'issued and accepted are never late');
  ok(!D.isLate(dl({}), '2026-12-11'), 'no due date is not late');
  D.setToday(() => '2026-06-15'); ok(D.today() === '2026-06-15' && D.isLate(dl({ due: '2026-06-14' })), 'the clock helper can be set'); D.setToday(null);

  console.log('== An issue: status issued, accepted kept');
  let data = r.data;
  data.deliverables[1].status = 'accepted';
  const a = D.applyIssue(data, { id: 'i1', code: 'A', name: 'Council', date: '2026-03-02', sheets: [{ id: ids[0] }, { id: ids[1] }, { id: ids[2] }] });
  ok(a.n === 2 && a.data.deliverables[0].status === 'issued' && a.data.deliverables[0].issue.name === 'Council' && a.data.deliverables[0].issue.date === '2026-03-02', 'two sheet rows become issued with the issue name and date');
  ok(a.data.deliverables[1].status === 'accepted' && a.data.deliverables[1].issue === null, 'an accepted row is kept as it was');
  ok(a.data.deliverables[3].status === 'not started', 'a schedule row is not touched');
  ok(D.applyIssue(data, { id: 'i2', code: 'B', name: '', date: '', sheets: [{ id: ids[0] }] }).data.deliverables[0].issue.name === 'B', 'an issue without a name uses its code');

  console.log('== Save, parties, stages, round trip, an older file');
  ok(D.readDeliverables(W()).deliverables.length === 0, 'a file with none reads empty');
  const parties = [{ id: 'p1', name: 'Architect', role: '' }, { id: 'p2', name: 'Structural engineer', role: '' }];
  data = { ...data, stages: [{ id: 's1', name: 'Design' }, { id: 's2', name: 'Permit', date: '2026-05-01' }] };
  data.deliverables.slice(0, 3).forEach((d) => { d.party = 'p1'; d.stage = 's1'; });
  data.deliverables.slice(3).forEach((d) => { d.party = 'p2'; d.stage = 's2'; });
  data.deliverables[0].due = '2026-01-10'; data.deliverables[3].due = '2026-01-12'; data.deliverables[4].due = '2027-01-01';
  save(data, { parties });
  ok(R.readResponsibilities(W()).parties.map((p) => p.name).join() === 'Architect,Structural engineer', 'the parties are written to the Responsibilities table');
  ok(D.readDeliverables(W()).deliverables.length === 5 && D.readDeliverables(W()).deliverables[0].party === 'p1', 'rows read back');
  save({ ...data, deliverables: [...data.deliverables, dl({ id: 'd6', title: 'Soil report', kind: 'document', party: 'p2', stage: 's1' })] }, { parties });
  ok(D.readDeliverables(W()).deliverables.length === 6, 'a document row added by hand');
  ed.undo();
  ok(D.readDeliverables(W()).deliverables.length === 5, 'one undo takes the last save back');
  ed.undo();
  ok(D.readDeliverables(W()).deliverables.length === 0 && R.readResponsibilities(W()).parties.length === 0, 'one undo takes the rows and the parties back together');
  ed.redo();
  const reopened = await open(ed.save()); ed = reopened.ed;
  const back = D.readDeliverables(W());
  ok(back.deliverables.length === 5 && back.stages.length === 2 && back.stages[1].date === '2026-05-01', 'save and reopen: rows and stages are there');
  const ps = ed.api.GetLineIDsWithType(ed.mid, WebIFC.IFCPROJECT).get(0);
  ok(W().readPset(ps, D.PSET)?.Format === D.FORMAT, 'the file has CadCraft_Deliverables with its format');
  ok(R.readResponsibilities(W()).parties.length === 2, 'the parties are still there');
  // a deleted party: its rows have none
  ed.modelChange(R.saveOp({ parties: [parties[0]], groups: [] }), { label: 'x', verb: 'x' });
  ok(D.readDeliverables(W()).deliverables.filter((d) => d.party === 'p2').length === 0, 'a party removed in Responsibilities leaves its rows with no party');

  console.log('== The issue code ties in the same undo step');
  const IM = { id: 'iX', code: 'A', purpose: 'information', name: 'Council', date: '2026-03-02', by: '', note: '', app: 'bimcraft', stage: '', sheets: ids.map((id) => ({ id, number: id, title: id, rev: 'A', state: 'first', hash: 'h' + id, def: 'd' })), elements: 0, snapshot: null };
  const before = ed.changes.length;
  ed.modelChange(IS.recordIssueOp(IM, null), { label: 'Issue', verb: 'Issued' });
  const afterIssue = D.readDeliverables(W());
  ok(afterIssue.deliverables.filter((d) => d.status === 'issued' && d.issue?.name === 'Council').length === 2 && afterIssue.deliverables.filter((d) => d.status === 'accepted').length === 1, 'two sheet rows are issued with the issue name; the accepted one is kept');
  ok(ed.changes.length === before + 1, 'one undo step for the issue and the rows');
  ed.undo();
  ok(D.readDeliverables(W()).deliverables.every((d) => d.status !== 'issued' || d.issue === null), 'undo takes the status back with the issue', D.readDeliverables(W()).deliverables.map((d) => d.status));
  ed.redo();

  console.log('== Matrix totals');
  let m = D.matrix(back, parties, { by: 'stage', group: 'kind', today: '2026-12-11' });
  ok(m.cols.length === 2 && m.total.n === 5, 'two stage columns, five rows');
  const done = back.deliverables.filter(D.isDone).length;
  ok(m.total.done === done && done === 1, 'the share done counts issued and accepted', [m.total.done, done]);
  ok(m.colTotals.s1.n === 3 && m.colTotals.s2.n === 2, 'column totals');
  ok(m.groups.map((g) => g.id).join() === 'sheet,schedule' && m.groups[0].total.n === 3, 'rows grouped by kind');
  ok(m.total.late === 1 || m.total.late === 2, 'late items counted (' + m.total.late + ')');
  const lateIds = m.groups.flatMap((g) => g.rows).filter((x) => x.late).map((x) => x.d.id);
  ok(JSON.stringify(lateIds) === JSON.stringify(['d1', 'd4']), 'only past due rows that are not issued or accepted are late', lateIds);
  ok(m.share(m.total) === 20, 'share done 20%');
  const mp = D.matrix(back, parties, { by: 'party', group: 'stage' });
  ok(mp.cols.length === 2 && mp.groups.length === 2, 'by party, grouped by stage');
  const mv = D.moveTo(back, 'd1', 'stage', 's2');
  ok(mv.deliverables[0].stage === 's2' && back.deliverables[0].stage === 's1', 'a click moves the row to the stage (a copy)');
  ok(D.moveTo(back, 'd1', 'party', 'p2').deliverables[0].party === 'p2', 'or to the party');
  const none = D.matrix({ stages: back.stages, deliverables: [dl({ id: 'dd', stage: 'zz' })] }, parties, {});
  ok(none.colTotals[''].n === 1, 'a row with no stage sits in the "none" column');

  console.log('== The tables for a sheet');
  const lt = D.listTable(back, parties, { t, today: '2026-12-11', sheets });
  ok(lt.rows.length === 5 && lt.head.length === 7 && lt.rows[0].every((x) => typeof x === 'string'), 'list table: five rows, seven columns');
  ok(lt.rows.some((r) => /Late/.test(r[5])), 'a late row says so');
  const mt = D.matrixTable(back, parties, { t, today: '2026-12-11', sheets });
  ok(mt.head.length === 3 && mt.rows.length === 5 && /60%/.test(mt.total[1] + mt.total[2]) === false, 'matrix table: a column per stage', mt.total);
  ok(!JSON.stringify([lt, mt]).includes('dlv.'), 'every word is in lang/en.json');
  ok(Object.keys(D.deliverableSchedules(W(), { t })).join() === 'deliverables,deliverablesmatrix', 'the schedules for the sheets exist when there are rows');

  console.log('== CSV, write and read');
  const csv = D.listCsv(back, parties);
  ok(csv.split('\r\n')[0] === 'Id,Title,Kind,Reference,Party,Stage,Due,Status,Issue,Note' && csv.trim().split('\r\n').length === 6, 'a header and five rows');
  const same = D.readCsv(csv, back, parties);
  ok(same.preview.changed === 0 && same.preview.added === 0 && same.preview.same === 5, 'reading it back changes nothing');
  const edited = csv.replace(/(d4,.*?),not started,/, '$1,in work,');
  const one = D.readCsv(edited, back, parties);
  ok(one.preview.changed === 1 && one.data.deliverables.find((d) => d.id === 'd4').status === 'in work', 'one status changed in a spreadsheet: the preview says one change');
  const withNew = csv + 'x1,Fire report,report,,Fire engineer,Handover,2027-02-01,in work,,\r\n,Bad kind,toy,,,,,,,\r\n,,document,,,,,,,\r\n,Bad date,document,,,,2027-13-40,,,\r\n';
  const nw = D.readCsv(withNew, back, parties);
  ok(nw.preview.added === 3 && nw.preview.newParties.join() === 'Fire engineer' && nw.preview.newStages.join() === 'Handover', 'new rows, parties and stages are counted before they are applied');
  ok(nw.errors.some((e) => e.key === 'dlv.err.csvtitle') && nw.errors.some((e) => e.key === 'dlv.err.csvkind') && nw.errors.some((e) => e.key === 'dlv.err.date'), 'bad rows are reported');
  ok(back.stages.length === 2 && parties.length === 2, 'reading did not touch what it was given');
  ok(D.readCsv('nothing here', back, parties).errors[0].key === 'dlv.err.csvhead', 'no header: said');
  ok(D.readCsv('Title\r\n=cmd', back, parties).data.deliverables.length === 6, 'a formula-like text is read as plain text');
  ok(D.listCsv({ stages: [], deliverables: [dl({ id: 'd1', title: '=SUM(A1)' })] }, []).includes("'=SUM(A1)"), 'a formula-like title is written with a leading mark');
  const rt = D.readCsv(D.listCsv({ stages: [], deliverables: [dl({ id: 'd1', title: '=SUM(A1)' })] }, []), { stages: [], deliverables: [dl({ id: 'd1', title: '=SUM(A1)' })] }, []);
  ok(rt.preview.same === 1, 'and read back as it was');
  save(nw.data, { parties: nw.parties });
  ok(R.readResponsibilities(W()).parties.some((p) => p.name === 'Fire engineer') && D.readDeliverables(W()).deliverables.length === 8, 'applied in one save: rows and the new party');

  console.log('== First fill');
  ok(D.firstStages(['Council', 'Council', 'Tender'], t).map((s) => s.name).join() === 'Council,Tender', 'stages from the names of the issues');
  ok(D.firstStages([], t).map((s) => s.name).join() === 'Concept,Design,Permit,Construction,Handover', 'the starter stages');
  ok(D.firstParties([], ['Architect', 'architect', 'Structural engineer']).length === 2 && D.firstParties(parties, ['X']).length === 2, 'parties from the roles only when there are none');
  const big = D.cleanData(fill(3100));
  ok(big.data.deliverables.length === 3000 && big.errors.some((e) => e.key === 'dlv.err.toomany'), 'at most 3000 rows');
  console.log(bad ? bad + ' FAILED' : 'all ok');
  return bad ? 1 : 0;
}
